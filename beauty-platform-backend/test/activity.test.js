const { test } = require('node:test');
const assert = require('node:assert/strict');
process.env.JWT_SECRET = 'activity-test-access-secret-'.repeat(3);
process.env.JWT_REFRESH_SECRET = 'activity-test-refresh-secret-'.repeat(3);
test('activity details are owner-only and order fulfillment changes require an admin', async () => {
  const store = require('../src/database/store');
  const repo = require('../src/modules/bookings/bookings.repository');
  const client = require('../src/config/dynamoDoc');
  const saved = { get: store.get, byId: repo.getById, send: client.send };
  const record = { id: 'record-1', bookingReference: 'ORA-20261127-0001', userId: 'customer-1', status: 'pending', total: 500, paymentStatus: 'pending_cod', address: { line1: 'Private address' } };
  store.get = async (_, key) => key.id === record.id ? record : null;
  repo.getById = async (id) => id === record.id ? record : null;
  client.send = async (command) => ({ Attributes: { ...record, status: command.input.ExpressionAttributeValues[':status'] } });
  const server = require('../src/app').listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const jwt = require('jsonwebtoken');
  const headers = (userId, role = 'customer') => ({ Authorization: `Bearer ${jwt.sign({ userId, role }, process.env.JWT_SECRET)}`, 'Content-Type': 'application/json' });
  try {
    for (const path of ['orders', 'bookings']) {
      assert.equal((await fetch(`${base}/${path}/record-1`)).status, 401);
      assert.equal((await fetch(`${base}/${path}/record-1`, { headers: headers('customer-2') })).status, 404);
      const response = await fetch(`${base}/${path}/record-1`, { headers: headers('customer-1') });
      assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal((await response.json())[path === 'orders' ? 'order' : 'booking'].id, record.id);
    }
    const update = (status, role = 'admin') => fetch(`${base}/admin/orders/record-1/status`, { method: 'PATCH', headers: headers(role === 'admin' ? 'admin-1' : 'customer-1', role), body: JSON.stringify({ status }) });
    assert.equal((await update('shipped', 'customer')).status, 403);
    assert.equal((await update('invalid')).status, 400);
    const shipped = await update('shipped'); assert.equal(shipped.status, 200); assert.equal((await shipped.json()).order.status, 'shipped');
    record.status = 'delivered'; assert.equal((await update('pending')).status, 409);
  } finally { store.get = saved.get; repo.getById = saved.byId; client.send = saved.send; await new Promise((resolve) => server.close(resolve)); }
});
