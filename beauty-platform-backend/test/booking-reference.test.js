const test = require('node:test');
const assert = require('node:assert/strict');
const client = require('../src/config/dynamoDoc');
const store = require('../src/database/store');
const references = require('../src/modules/bookings/bookingReference');

test('references use the creation date in IST and an atomic daily sequence', async (t) => {
  const counters = new Map();
  t.mock.method(client, 'send', async ({ input }) => {
    assert.equal(input.UpdateExpression, 'ADD #sequence :one');
    assert.equal(input.ReturnValues, 'UPDATED_NEW');
    const key = input.Key.settingKey;
    const sequence = (counters.get(key) || 0) + 1;
    counters.set(key, sequence);
    return { Attributes: { sequence } };
  });
  const results = await Promise.all(Array.from({ length: 20 }, () => references.allocate('2026-11-26T18:30:00Z')));
  assert.equal(results[0], 'ORA-20261127-0001');
  assert.equal(results[19], 'ORA-20261127-0020');
  assert.equal(new Set(results).size, 20);
  assert.equal(await references.allocate('2026-11-27T18:30:00Z'), 'ORA-20261128-0001');
});

test('legacy reference persists and concurrent backfills return the winning reference', async (t) => {
  const original = { id: 'bkg_legacy', createdAt: '2026-11-27T10:00:00Z', status: 'confirmed', version: 4 };
  let saved;
  let sequence = 0;
  t.mock.method(client, 'send', async ({ input }) => {
    if (input.UpdateExpression) return { Attributes: { sequence: ++sequence } };
    const write = input.TransactItems[0].Put;
    assert.equal(write.ExpressionAttributeValues[':v'], original.version);
    if (saved) throw Object.assign(new Error('conflict'), { name: 'TransactionCanceledException' });
    saved = write.Item;
    return {};
  });
  t.mock.method(store, 'get', async () => saved);
  const [first, second] = await Promise.all([references.ensure(original), references.ensure(original)]);
  assert.equal(first.bookingReference, 'ORA-20261127-0001');
  assert.equal(second.bookingReference, first.bookingReference);
  assert.equal(first.id, original.id);
  assert.equal(saved.version, 5);
  assert.equal((await references.ensure({ ...saved, date: '2026-12-01' })).bookingReference, first.bookingReference);
  assert.equal(sequence, 2, 'a saved reference needs no further counter allocation');
});

test('allocation failures never produce duplicate or malformed references', async (t) => {
  t.mock.method(client, 'send', async () => ({}));
  await assert.rejects(references.allocate('2026-11-27'), { statusCode: 503 });
  client.send.mock.mockImplementation(async () => { throw new Error('database unavailable'); });
  await assert.rejects(references.allocate('2026-11-27'), /database unavailable/);
});

test('backfill retries preserve a concurrent payment update', async (t) => {
  const original = { id: 'legacy', status: 'awaiting_payment', version: 2, createdAt: '2026-11-27T10:00:00Z' };
  const paid = { ...original, status: 'awaiting_approval', version: 3, paidOnlinePaise: 25000 };
  let attempts = 0;
  t.mock.method(client, 'send', async ({ input }) => {
    if (input.UpdateExpression) return { Attributes: { sequence: 5 } };
    if (++attempts === 1) throw Object.assign(new Error('conflict'), { name: 'TransactionCanceledException' });
    const write = input.TransactItems[0].Put;
    assert.equal(write.ExpressionAttributeValues[':v'], 3);
    assert.equal(write.Item.paidOnlinePaise, 25000);
    assert.equal(write.Item.status, 'awaiting_approval');
    return {};
  });
  t.mock.method(store, 'get', async () => paid);
  const result = await references.ensure(original);
  assert.equal(result.bookingReference, 'ORA-20261127-0005');
  assert.equal(result.version, 4);
  assert.equal(result.paidOnlinePaise, 25000);
});
