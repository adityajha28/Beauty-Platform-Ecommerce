const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const processMode = require('../src/config/processMode');
const poll = require('../src/utils/poll');

const config = {
  nodeEnv: 'production', otpDevMode: false,
  whatsappPhoneNumberId: 'fixture', whatsappAccessToken: 'fixture',
  whatsapp: { mode: 'test', testSender: 'fixture', booking: true, account: 'test', secret: 'test', verifyToken: 'test' },
};
const vars = {
  S3_PUBLIC_BASE_URL: 'https://cdn.example.com', S3_BUCKET: 'test',
  RAZORPAY_KEY_ID: 'test', RAZORPAY_KEY_SECRET: 'test', RAZORPAY_WEBHOOK_SECRET: 'test',
};

test('process roles preserve combined startup and allow independent API and workers', () => {
  assert.deepEqual(processMode(config, vars), { api: true, refund: true, notifications: true });
  assert.deepEqual(processMode(config, { ...vars, PROCESS_MODE: 'api' }),
    { api: true, refund: false, notifications: false });
  assert.deepEqual(processMode(config, { PROCESS_MODE: 'worker', BOOKING_REFUND_WORKER: 'false' }),
    { api: false, refund: false, notifications: true });
  assert.throws(() => processMode(config, { PROCESS_MODE: 'typo' }), /PROCESS_MODE/);
  assert.throws(() => processMode({ ...config, otpDevMode: true }, { PROCESS_MODE: 'worker' }), /No workers/);
});

test('production API rejects unusable storage, payment and port configuration', () => {
  for (const invalid of [{ S3_BUCKET: '' }, { MEDIA_STORAGE: 'local' },
    { S3_PUBLIC_BASE_URL: 'https://cdn.example.com/media' }, { S3_PUBLIC_BASE_URL: 'http://example.com' }]) {
    assert.throws(() => processMode(config, { ...vars, ...invalid }), /S3_BUCKET/);
  }
  assert.throws(() => processMode(config, { ...vars, RAZORPAY_WEBHOOK_SECRET: '' }), /Razorpay/);
  assert.throws(() => processMode(config, { ...vars, PORT: '0' }), /PORT/);
  assert.throws(() => processMode({ ...config, whatsapp: { ...config.whatsapp, mode: 'production' } }, vars), /sender/);
  assert.throws(() => processMode({ ...config, whatsapp: { ...config.whatsapp, secret: '' } },
    { ...vars, PROCESS_MODE: 'api' }), /webhook verify token/);
});

test('production accepts explicit HTTPS origins and rejects wildcard, HTTP and local region', () => {
  const check = extra => spawnSync(process.execPath, ['-e',
    "require('dotenv').config = () => ({}); require('./src/config/env')"], {
    cwd: require('node:path').resolve(__dirname, '..'), encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'production', DYNAMODB_ENDPOINT: '', DYNAMODB_REGION: 'ap-south-1',
      JWT_SECRET: 'a'.repeat(40), JWT_REFRESH_SECRET: 'b'.repeat(40), WHATSAPP_ACCESS_TOKEN: 'test',
      WHATSAPP_PHONE_NUMBER_ID: 'test', OTP_DEV_MODE: 'false', CORS_ORIGINS: 'https://example.com, https://www.example.com',
      ...extra },
  });
  assert.equal(check({}).status, 0);
  for (const origin of ['*', 'http://example.com', 'https://example.com/path']) {
    assert.match(check({ CORS_ORIGINS: origin }).stderr, /CORS_ORIGINS/);
  }
  assert.match(check({ DYNAMODB_REGION: 'local' }).stderr, /managed AWS region/);
});

test('worker stop waits for the active job and prevents another poll', async () => {
  let finish, activeSignal;
  let calls = 0;
  const stop = poll(async signal => {
    calls++;
    activeSignal = signal;
    await new Promise(resolve => { finish = resolve; });
  }, 1, 'unexpected poll failure');
  const pending = stop();
  assert.ok(activeSignal.aborted);
  finish();
  await pending;
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(calls, 1);
});

test('readiness coalesces reads, times out, hides internal errors and recovers', async t => {
  const app = require('../src/app');
  const client = require('../src/config/dynamoDoc');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  let aborted = false;
  const send = t.mock.method(client, 'send', (command, { abortSignal }) =>
    new Promise(() => abortSignal.addEventListener('abort', () => { aborted = true; })));
  const ready = () => fetch(base + '/ready');
  const responses = await Promise.all([ready(), ready()]);
  assert.equal(send.mock.callCount(), 1);
  assert.ok(aborted);
  assert.ok(responses.every(r => r.status === 503));
  assert.equal((await fetch(base + '/health')).status, 200);
  await new Promise(resolve => setTimeout(resolve, 1050));
  send.mock.mockImplementation(async () => { throw new Error('private table info'); });
  const failed = await ready();
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { status: 'unavailable' });
  await new Promise(resolve => setTimeout(resolve, 1050));
  send.mock.mockImplementation(async () => ({}));
  assert.equal((await ready()).status, 200);
});
