const { createHash } = require('node:crypto');
const { ScanCommand, TransactWriteCommand } = require('@aws-sdk/lib-dynamodb');
const client = require('../../config/dynamoDoc');
const env = require('../../config/env');
const store = require('../../database/store');
const TABLES = require('../../database/tables');
const AppError = require('../../utils/appError');
const { jobWrite, clean, history } = require('./events');
const { localDate } = require('../bookings/bookingPolicy');

const config = env.whatsapp;
const TableName = TABLES.CONTENT_ITEMS;
const campaigns = 'wa-campaigns-' + config.mode;
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function permitted(phone) {
  if (!/^\+91[6-9]\d{9}$/.test(phone)) return false;
  if (config.mode === 'production') return env.whatsappPhoneNumberId !== config.testSender;
  return config.testSender === env.whatsappPhoneNumberId &&
    (!config.testRecipients.length || config.testRecipients.includes(phone));
}

async function sourceValues(kind, id) {
  if (kind === 'offer') {
    const offer = await store.get(TableName, { collection: 'offers', id });
    if (!offer || offer.isActive === false || !/^\/services(?:\?|$)/.test(offer.link || '/services') ||
        !offer.code || !offer.title || !(offer.discountPercent > 0 && offer.discountPercent <= 100)) return null;
    return [clean(offer.title), String(offer.discountPercent), clean(offer.code)];
  }
  if (kind !== 'service') return null;
  const service = await store.get(TABLES.SERVICES, { id });
  if (!service || service.isActive === false || service.isAvailable === false || !service.name ||
      !clean(service.description) || !Number.isFinite(service.price) || service.price < 0) return null;
  if (service.categoryId) {
    const category = await store.get(TABLES.SERVICE_CATEGORIES, { id: service.categoryId });
    if (!category || category.isActive === false) return null;
  }
  return [clean(service.name), clean(service.description).slice(0, 240), service.price.toFixed(2)];
}

async function subscribers() {
  const recipients = new Map();
  let cursor;
  do {
    const page = await client.send(new ScanCommand({
      TableName: TABLES.USERS, ExclusiveStartKey: cursor, ConsistentRead: true,
      ProjectionExpression: 'userId, phone, #role, whatsappMarketing',
      ExpressionAttributeNames: { '#role': 'role' },
      FilterExpression: 'whatsappMarketing.enabled = :yes',
      ExpressionAttributeValues: { ':yes': true },
    }));
    for (const u of page.Items || []) {
      if ((!u.role || u.role === 'customer') && permitted(u.phone) && u.whatsappMarketing.phone === u.phone) {
        recipients.set(u.phone, { userId: u.userId, consentAt: u.whatsappMarketing.at });
      }
    }
    cursor = page.LastEvaluatedKey;
  } while (cursor);
  return [...recipients.values()].sort((a,b) => a.userId.localeCompare(b.userId));
}

async function preview(kind, sourceId) {
  if (!config.marketing || !require('../../services/whatsapp.service').isConfigured()) {
    throw new AppError('WhatsApp campaigns are disabled.', 503);
  }
  if (config.mode === 'production' && (!config.secret || !config.verifyToken)) {
    throw new AppError('Set up the WhatsApp unsubscribe webhook first.', 503);
  }
  const values = await sourceValues(kind, sourceId);
  if (!values) throw new AppError('Select an active service coupon or an available service with a description.', 400);
  const recipients = await subscribers();
  const id = digest([localDate(), kind, sourceId, values, env.whatsappPhoneNumberId]);
  const version = digest([id, recipients]);
  const existing = await store.get(TableName, { collection: campaigns, id });
  const summary = { id, version, values, count: recipients.length, mode: config.mode, started: !!existing };
  return { summary, recipients };
}

// Queue a bounded page and advance its cursor in the same transaction. Repeated
// requests can resume an interrupted launch without creating a second campaign.
async function launch(kind, sourceId, version, adminId) {
  const { summary, recipients } = await preview(kind, sourceId);
  if (summary.version !== version) throw new AppError('Campaign or audience changed. Preview again.', 409);
  if (!recipients.length) throw new AppError('No subscribed customers.', 409);
  const key = { collection: campaigns, id: summary.id };
  const existing = await store.get(TableName, key);
  if (existing && existing.version !== version) throw new AppError('This campaign was already started today.', 409);
  let offset = existing?.queued || 0;
  const createdAt = existing?.createdAt || Date.now();
  while (offset < recipients.length) {
    const page = recipients.slice(offset, offset + config.batch);
    const writes = page.map(recipient => jobWrite({
      ...recipient, kind, sourceId, campaignId: summary.id, values: summary.values,
    }));
    writes.push({ Put: {
      TableName, Item: { ...key, version, kind, sourceId, adminId, createdAt, count: recipients.length, queued: offset + page.length },
      ...(offset ? { ConditionExpression: 'queued = :offset AND version = :version',
        ExpressionAttributeValues: { ':offset': offset, ':version': version } } : { ConditionExpression: 'attribute_not_exists(id)' }),
    } });
    try {
      await client.send(new TransactWriteCommand({ TransactItems: writes }));
    } catch (error) {
      if (error.name === 'TransactionCanceledException') throw new AppError('Campaign changed. Refresh its status.', 409);
      throw error;
    }
    offset += page.length;
  }
  return { id: summary.id, queued: offset };
}

async function status(id) {
  const campaign = await store.get(TableName, { collection: campaigns, id });
  if (!campaign) throw new AppError('Campaign not found', 404);
  const jobs = await store.list(TableName, {
    KeyConditionExpression: '#c = :c', ExpressionAttributeNames: { '#c': 'collection', '#s': 'status' },
    ExpressionAttributeValues: { ':c': history + '-' + id }, ProjectionExpression: '#s', ConsistentRead: true,
  });
  const counts = { queued: campaign.queued - jobs.length };
  for (const job of jobs) counts[job.status] = (counts[job.status] || 0) + 1;
  return { counts, total: campaign.count, incomplete: campaign.queued < campaign.count };
}

module.exports = { preview, launch, status, permitted, sourceValues };
