const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const load = require('../src/config/applicationSecret');

const minimal = { NODE_ENV: 'production', OTP_DEV_MODE: 'false' };
test('local development keeps dotenv and ECS fails closed without its secret', () => {
  assert.equal(load({}), false);
  assert.throws(() => load({ AWS_EXECUTION_ENV: 'AWS_ECS_EC2' }), /ORAYA_CONFIG/);
});

test('secrets are validated atomically and errors do not report secret values', () => {
  const marker = 'private-value-for-test';
  for (const bad of [
    marker, 'null', '[]', '{}', '{"NODE_ENV":"development"}',
    ...['AWS_ACCESS_KEY_ID', 'ECS_CONTAINER_METADATA_URI', 'DYNAMODB_ENDPOINT',
      'NODE_OPTIONS', 'OTP_DEV_MODE', 'PATH', 'ADMIN_SEED_PASSWORD', 'REACT_APP_TOKEN',
      'mixedCase'].map(key => JSON.stringify({ ...minimal, [key]: marker })),
    JSON.stringify({ ...minimal, INVALID: { value: marker } }),
  ]) {
    const env = { ORAYA_CONFIG: bad };
    assert.throws(() => load(env), error => /ORAYA_CONFIG/.test(error.message) && !error.message.includes(marker));
    assert.deepEqual(Object.keys(env), ['ORAYA_CONFIG']);
  }
});

test('ECS settings precede cached config, support new keys and never read a local dotenv file', () => {
  const code = `
    const assert = require('node:assert/strict');
    require('dotenv').config = () => { throw new Error('Unexpected dotenv access'); };
    const env = require('./src/config/env');
    assert.equal(env.port, 5000);
    assert.equal(env.whatsapp.mode, 'production');
    assert.equal(require('./src/database/tables').USERS, 'oraya_prod_Users');
    assert.equal(require('./src/config/database').endpoint, undefined);
    assert.equal(process.env.NEW_SETTING, 'value=with spaces');
    assert.equal(process.env.ORAYA_CONFIG, undefined);
    assert.equal(require('./src/config/processMode')(env).api, true);
  `;
  const secret = { ...minimal, PORT: '5000', NEW_SETTING: 'value=with spaces',
    CORS_ORIGINS: 'https://example.com', DYNAMODB_TABLE_PREFIX: 'oraya_prod_',
    JWT_SECRET: 'a'.repeat(40), JWT_REFRESH_SECRET: 'b'.repeat(40),
    WHATSAPP_ACCESS_TOKEN: 'fixture', WHATSAPP_PHONE_NUMBER_ID: 'fixture', WHATSAPP_MODE: 'production',
    RAZORPAY_KEY_ID: 'fixture', RAZORPAY_KEY_SECRET: 'fixture', RAZORPAY_WEBHOOK_SECRET: 'fixture',
    S3_BUCKET: 'fixture', S3_PUBLIC_BASE_URL: 'https://example.com' };
  const result = spawnSync(process.execPath, ['-e', code], {
    cwd: require('node:path').resolve(__dirname, '..'), encoding: 'utf8',
    env: { AWS_EXECUTION_ENV: 'AWS_ECS_EC2', AWS_REGION: 'ap-south-1', PORT: '3000',
      ORAYA_CONFIG: JSON.stringify(secret) },
  });
  assert.equal(result.status, 0, result.stderr);
});
