const { test } = require('node:test');
const assert = require('node:assert/strict');
process.env.JWT_SECRET = 'identity-test-access-secret-'.repeat(3);
process.env.JWT_REFRESH_SECRET = 'identity-test-refresh-secret-'.repeat(3);

test('admin identity returns only the current account public fields and rejects customer access', async () => {
  const repo = require('../src/modules/admin/admin.repository');
  const originalGet = repo.getById;
  repo.getById = async (id) => id === 'admin-1' ? { adminId: id, name: 'Aditya Jha', email: 'aditya@example.com', role: 'admin', password: 'SECRET-HASH' } : null;
  const server = require('../src/app').listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/admin/me`;
  const jwt = require('jsonwebtoken');
  const headers = (userId, role) => ({ Authorization: `Bearer ${jwt.sign({ userId, role }, process.env.JWT_SECRET)}` });
  try {
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { headers: headers('customer-1', 'customer') })).status, 403);
    const response = await fetch(url, { headers: headers('admin-1', 'admin') });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual((await response.json()).user, { userId: 'admin-1', name: 'Aditya Jha', email: 'aditya@example.com', role: 'admin' });
    assert.equal((await fetch(url, { headers: headers('missing', 'admin') })).status, 401);
  } finally {
    repo.getById = originalGet;
    await new Promise((resolve) => server.close(resolve));
  }
});
