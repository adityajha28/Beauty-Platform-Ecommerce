const { QueryCommand, TransactWriteCommand, UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const env = require('../../config/env');
const client = require('../../config/dynamoDoc');
const TABLES = require('../../database/tables');
const store = require('../../database/store');
const sender = require('../../services/whatsapp.service');
const { permitted, sourceValues } = require('./campaigns');
const { queue, history, clean, enabled, bookingValues, jobWrite } = require('./events');

const TableName = TABLES.CONTENT_ITEMS;
const config = env.whatsapp;

async function prepare(job) {
  if (!enabled(job.kind) || job.sender !== env.whatsappPhoneNumberId) return null;
  const user = await store.get(TABLES.USERS, { userId: job.userId });
  if (!user || (user.role && user.role !== 'customer') || !permitted(user.phone)) return null;
  const name = clean(user.name).slice(0, 80) || 'there';
  let values;
  if (job.campaignId) {
    const consent = user.whatsappMarketing;
    if (!consent?.enabled || consent.phone !== user.phone || consent.at !== job.consentAt) return null;
    const current = await sourceValues(job.kind, job.sourceId);
    if (!current || JSON.stringify(current) !== JSON.stringify(job.values)) return null;
    values = [name, ...current];
  } else {
    const booking = await store.get(TABLES.BOOKINGS, { id: job.bookingId });
    if (booking?.customer?.phone && booking.customer.phone !== user.phone) return null;
    values = bookingValues(job, booking, name);
  }
  if (!values) return null;
  return { phone: user.phone, values: values.map(clean) };
}

async function dispatch(job) {
  const payload = await prepare(job);
  const key = { collection: job.campaignId ? history + '-' + job.campaignId : history, id: job.id };
  // Only the winner may call Meta. A timeout can mean Meta already accepted the
  // message, so never replay ambiguous sends automatically.
  const entry = { ...key, kind: job.kind, userId: job.userId, bookingId: job.bookingId,
    status: payload ? 'sending' : 'skipped', at: Date.now(), attempts: (job.attempts || 0) + 1 };
  try {
    await client.send(new TransactWriteCommand({ TransactItems: [
      { Delete: { TableName, Key: { collection: queue, id: job.id }, ConditionExpression: 'attribute_exists(id)' } },
      { Put: { TableName, Item: entry, ConditionExpression: 'attribute_not_exists(id)' } },
    ] }));
  } catch (error) {
    if (error.name === 'TransactionCanceledException' && !await store.get(TableName, { collection: queue, id: job.id })) return;
    throw error;
  }
  if (!payload) return;
  const trackingId = [job.campaignId || 'booking', job.id].join(':');
  let result;
  try {
    result = await sender.sendTemplate(payload.phone, config.templates[job.kind], payload.values, { trackingId });
  } catch (error) {
    if (error.retryable && !error.uncertain && entry.attempts <= config.retries) {
      const { collection, id, ...retry } = job;
      const time = Date.now() + Math.min(300000, 10000 * 2 ** entry.attempts);
      await client.send(new TransactWriteCommand({ TransactItems: [
        { Delete: { TableName, Key: key } },
        jobWrite({ ...retry, attempts: entry.attempts }, time),
      ] }));
      return;
    }
    entry.status = error.uncertain || !error.providerCode ? 'unknown' : 'failed';
    entry.providerCode = error.providerCode || error.name;
    console.error('[WhatsApp]', job.kind, entry.status, entry.providerCode);
  }
  if (result) {
    entry.status = 'accepted';
    entry.messageId = result.messageId;
    if (result.recipientId) await store.put(TableName, {
      collection: 'wa-recipient-' + config.mode, id: result.recipientId, userId: job.userId,
    });
  }
  // An early webhook may already have progressed this record to delivered/read.
  await client.send(new UpdateCommand({
    TableName, Key: key, UpdateExpression: 'SET #s = :next, messageId = :mid, providerCode = :code',
    ConditionExpression: '#s = :sending', ExpressionAttributeNames: { '#s': 'status' },
    ExpressionAttributeValues: { ':sending': 'sending', ':next': entry.status, ':mid': entry.messageId || null, ':code': entry.providerCode || null },
  })).catch(error => { if (error.name !== 'ConditionalCheckFailedException') throw error; });
}

async function runPage(cursor, signal) {
  const page = await client.send(new QueryCommand({
    TableName, KeyConditionExpression: '#c = :c AND id <= :now', ExpressionAttributeNames: { '#c': 'collection' },
    ExpressionAttributeValues: { ':c': queue, ':now': Date.now() + '~' }, Limit: config.batch, ExclusiveStartKey: cursor,
  }));
  for (const job of page.Items || []) {
    if (signal?.aborted) break;
    try { await dispatch(job); }
    catch (error) { console.error('[WhatsApp] Job error', job.kind, error.name); }
  }
  return page.LastEvaluatedKey;
}

function startWorker() {
  if (!sender.isConfigured() || ![config.booking, config.reminder, config.marketing, config.refund].some(Boolean)) return () => {};
  return require('../../utils/poll')(async signal => {
    let cursor;
    do { cursor = await runPage(cursor, signal); } while (cursor && !signal.aborted);
  }, config.interval, '[WhatsApp] Queue unavailable');
}

module.exports = { startWorker, runPage, dispatch, prepare };
