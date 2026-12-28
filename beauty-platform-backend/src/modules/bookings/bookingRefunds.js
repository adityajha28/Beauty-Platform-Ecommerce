const { QueryCommand } = require('@aws-sdk/lib-dynamodb');
const client = require('../../config/dynamoDoc');
const TABLES = require('../../database/tables');
const repo = require('./bookings.repository');
const gateway = require('./razorpay');
const { save, REFUND_JOBS } = require('./bookingLifecycle');

// The cancellation and its refund jobs commit together. The same provider key is reused
// after a timeout, a process restart, or concurrent execution on another API instance.
async function processJob(job) {
  const b = await repo.getById(job.bookingId);
  const p = b?.payments.find((payment) => payment.id === job.id);
  if (!p?.refundPaise) throw new Error('Refund job is missing its payment');
  const path = '/payments/' + encodeURIComponent(p.id) + '/refund';
  const result = p.refundId
    ? await gateway.request('/refunds/' + encodeURIComponent(p.refundId))
    : await gateway.request(path, { amount: p.refundPaise, speed: 'normal' }, { 'X-Refund-Idempotency': 'booking-' + p.id });
  if (!result.id || result.amount !== p.refundPaise || result.payment_id !== p.id) throw new Error('Refund response did not match its payment');
  const status = result.status;
  if (!['pending', 'processed', 'failed'].includes(status)) throw new Error('Unrecognized refund status');
  if (p.refundStatus === status && p.refundId === result.id) return;
  const writes = status === 'pending' ? [] : [{ Delete: { TableName: TABLES.CONTENT_ITEMS, Key: { collection: REFUND_JOBS, id: job.id } } }];
  writes.push({ Update: { TableName: TABLES.REFUNDS, Key: { id: 'booking-' + p.id },
    UpdateExpression: 'SET #s = :s, refundId = :id', ExpressionAttributeNames: { '#s': 'status' },
    ExpressionAttributeValues: { ':s': status, ':id': result.id } } });
  await save(b, { payments: b.payments.map((payment) => payment.id === p.id ? { ...p, refundStatus: status, refundId: result.id } : payment) }, writes);
}
async function runPage(cursor, signal) {
  const result = await client.send(new QueryCommand({ TableName: TABLES.CONTENT_ITEMS, KeyConditionExpression: '#c = :c',
    ExpressionAttributeNames: { '#c': 'collection' }, ExpressionAttributeValues: { ':c': REFUND_JOBS }, Limit: 20, ExclusiveStartKey: cursor }));
  for (const job of result.Items || []) {
    if (signal.aborted) break;
    try { await processJob(job); } catch (err) { console.error('Booking refund retry pending', job.id, err.name); }
  }
  return result.LastEvaluatedKey;
}
function startWorker() {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) return () => {};
  let cursor;
  return require('../../utils/poll')(async signal => {
    cursor = await runPage(cursor, signal);
  }, 30000, 'Booking refund queue unavailable');
}
async function recordManualRefund(b, paymentId, reference, adminId) {
  const p = b.payments?.find((entry) => entry.id === paymentId);
  const legacy = b.cancellation?.manualRefund && paymentId === 'legacy';
  const cash = b.cancellation?.cashRefundStatus === 'manual_required' && paymentId === 'cash';
  if (!cash && !legacy && !['failed', 'manual_required'].includes(p?.refundStatus)) throw new (require('../../utils/appError'))('This refund does not require manual settlement', 409);
  if (typeof reference !== 'string' || reference.trim().length < 3 || reference.length > 100) throw new (require('../../utils/appError'))('Enter the actual refund transaction reference', 400);
  const audit = { manualReference: reference.trim(), recordedBy: adminId, recordedAt: new Date().toISOString() };
  const changes = cash ? { cancellation: { ...b.cancellation, cashRefundStatus: 'processed', cashReturn: audit } } : legacy ? { cancellation: { ...b.cancellation, manualRefund: false, ...audit } } : {
    payments: b.payments.map((entry) => entry.id === p.id ? { ...entry, refundStatus: 'processed', ...audit } : entry),
  };
  return save(b, changes, [{ Update: { TableName: TABLES.REFUNDS, Key: { id: cash ? 'cash-return-' + b.id : legacy ? 'cancel-' + b.id : 'booking-' + p.id },
    UpdateExpression: 'SET #s = :s, manualReference = :ref', ConditionExpression: 'attribute_exists(id)', ExpressionAttributeNames: { '#s': 'status' },
    ExpressionAttributeValues: { ':s': 'processed', ':ref': audit.manualReference } } }]);
}
module.exports = { processJob, startWorker, recordManualRefund };

