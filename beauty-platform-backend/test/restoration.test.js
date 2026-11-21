const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
process.env.JWT_SECRET = 'test-access-secret-'.repeat(3);
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-'.repeat(3);
const settings = require('../src/modules/settings/settings.service');
const { cleanAddress } = require('../src/modules/users/users.routes');
const { normalizeSlot } = require('../src/utils/bookingSlotUtils');

test('invalid booking times and unsafe footer links are rejected', () => {
  for (const value of ['13:30 PM', '00:00 AM', '09:60 AM']) assert.equal(normalizeSlot(value), null);
  assert.equal(normalizeSlot('9:30 am'), '09:30 AM');
  const footer = require('../src/modules/settings/footer.defaults.json');
  assert.throws(() => settings.validateFooter({ ...footer, ctaLink: 'javascript:alert(1)' }));
  assert.throws(() => settings.validateFooter({ ...footer, ctaLink: '//evil.example' }));
  assert.deepEqual(settings.validateFooter(footer), footer);
});
test('addresses retain fulfillment details while rejecting unrelated fields', () => {
  const address = cleanAddress({ line1: 'Flat 302', city: 'Nagpur', state: 'Maharashtra', pincode: '440001', recipientName: 'Recipient', alternatePhone: '+919999001234', instructions: 'East gate', role: 'admin' });
  assert.equal(address.instructions, 'East gate');
  assert.equal(address.recipientName, 'Recipient');
  assert.equal(address.role, undefined);
  assert.throws(() => cleanAddress({ line1: 'Flat', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' }));
});
test('welcome offer rules enforce bounds and distinct coupon codes', () => {
  const rules = { service: { isActive: true, code: 'SVC15', discountPercent: 15, maxUses: 3 }, product: { isActive: true, code: 'PROD10', discountPercent: 10, maxUses: 3 } };
  assert.deepEqual(settings.validateOffers(rules), rules);
  assert.throws(() => settings.validateOffers({ ...rules, service: { ...rules.service, discountPercent: -1 } }));
  assert.throws(() => settings.validateOffers({ ...rules, service: { ...rules.service, code: 'PROD10' } }));
});
test('production DynamoDB uses AWS credential chain and rejects local endpoints', () => {
  const database = path.resolve(__dirname, '../src/config/database.js');
  const run = (extra) => spawnSync(process.execPath, ['-e', `console.log(JSON.stringify(require(${JSON.stringify(database)})))`], { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production', AWS_REGION: 'ap-south-1', DYNAMODB_REGION: '', DYNAMODB_ENDPOINT: '', ...extra } });
  const result = run({});
  assert.equal(result.status, 0);
  const config = JSON.parse(result.stdout.trim());
  assert.equal(config.region, 'ap-south-1');
  assert.equal(config.endpoint, undefined);
  assert.equal(config.credentials, undefined);
  assert.notEqual(run({ DYNAMODB_ENDPOINT: 'http://localhost:8000' }).status, 0);
});
test('health, authorization and 404 responses work without database access', async () => {
  const app = require('../src/app');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/api/health`)).status, 200);
    assert.equal((await fetch(`${base}/api/users/me`)).status, 401);
    assert.equal((await fetch(`${base}/api/admin/orders`)).status, 401);
    assert.equal((await fetch(`${base}/api/not-found`)).status, 404);
    const jwt = require('jsonwebtoken');
    const token = jwt.sign({ userId: 'admin', role: 'admin' }, process.env.JWT_SECRET);
    assert.equal((await fetch(`${base}/api/users/me`, { headers: { Authorization: `Bearer ${token}` } })).status, 403);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test('admin media uploads enforce authorization, image signatures and S3 delivery', async () => {
  const app = require('../src/app');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/admin/media`;
  const jwt = require('jsonwebtoken');
  const customerToken = jwt.sign({ userId: 'customer', role: 'customer' }, process.env.JWT_SECRET);
  const adminToken = jwt.sign({ userId: 'admin', role: 'admin' }, process.env.JWT_SECRET);
  const { S3Client } = require('@aws-sdk/client-s3');
  const originalSend = S3Client.prototype.send;
  const originalBucket = process.env.S3_BUCKET;
  const originalUrl = process.env.S3_PUBLIC_BASE_URL;
  let uploaded;
  try {
    assert.equal((await fetch(url, { method: 'POST' })).status, 401);
    assert.equal((await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${customerToken}` } })).status, 403);
    const bad = new FormData();
    bad.append('image', new Blob(['<svg onload="alert(1)"/>'], { type: 'image/png' }), 'fake.png');
    assert.equal((await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${adminToken}` }, body: bad })).status, 400);
    process.env.S3_BUCKET = 'test-private-bucket';
    process.env.S3_PUBLIC_BASE_URL = 'https://cdn.example.com';
    S3Client.prototype.send = async function (command) { uploaded = command.input; return {}; };
    const data = new FormData();
    data.append('image', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jVh8AAAAASUVORK5CYII=', 'base64')], { type: 'image/png' }), 'photo.png');
    const response = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${adminToken}` }, body: data });
    assert.equal(response.status, 201);
    assert.match((await response.json()).image.url, /^https:\/\/cdn\.example\.com\/media\/[\w-]+\.png$/);
    assert.equal(uploaded.Bucket, 'test-private-bucket');
    assert.equal(uploaded.ContentType, 'image/png');
    assert.equal(uploaded.ACL, undefined);
    const gif = new FormData();
    gif.append('image', new Blob([Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')], { type: 'image/gif' }), 'photo.gif');
    const gifResponse = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${adminToken}` }, body: gif });
    assert.equal(gifResponse.status, 201);
    assert.match((await gifResponse.json()).image.url, /\.gif$/);
    assert.equal(uploaded.ContentType, 'image/gif');
  } finally {
    S3Client.prototype.send = originalSend;
    if (originalBucket === undefined) delete process.env.S3_BUCKET; else process.env.S3_BUCKET = originalBucket;
    if (originalUrl === undefined) delete process.env.S3_PUBLIC_BASE_URL; else process.env.S3_PUBLIC_BASE_URL = originalUrl;
    await new Promise((resolve) => server.close(resolve));
  }
});
