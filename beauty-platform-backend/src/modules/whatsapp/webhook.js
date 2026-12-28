const express = require('express');
const { createHmac, timingSafeEqual } = require('node:crypto');
const { UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const env = require('../../config/env');
const client = require('../../config/dynamoDoc');
const TABLES = require('../../database/tables');
const store = require('../../database/store');
const { asyncRoute } = require('../../utils/http');
const { history } = require('./events');
const preferences = require('./preferences');

const router = express.Router();
const config = env.whatsapp;
const ranks = { sent: 1, failed: 2, delivered: 3, read: 4 };

async function recordStatus(status) {
  const match = /^(booking|[a-f0-9]{64}):(\d{13}#[a-f0-9-]{36})$/.exec(status.biz_opaque_callback_data || '');
  const rank = ranks[status.status];
  if (!match || !rank) return;
  const collection = match[1] === 'booking' ? history : history + '-' + match[1];
  try {
    await client.send(new UpdateCommand({
      TableName: TABLES.CONTENT_ITEMS, Key: { collection, id: match[2] },
      UpdateExpression: 'SET #s = :s, deliveryRank = :rank, messageId = :mid, providerCode = :code',
      ConditionExpression: 'attribute_exists(id) AND (attribute_not_exists(deliveryRank) OR deliveryRank < :rank)',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':s': status.status, ':rank': rank, ':mid': status.id, ':code': status.errors?.[0]?.code || null },
    }));
  } catch (error) {
    if (error.name !== 'ConditionalCheckFailedException') throw error;
  }
}

async function optOut(event) {
  const phone = String(event.from || event.wa_id || '').replace(/^\+/, '');
  const recipient = event.from_user_id || event.user_id;
  if (phone) {
    const users = await store.list(TABLES.USERS, {
      IndexName: 'phone-index', KeyConditionExpression: 'phone = :p', ExpressionAttributeValues: { ':p': '+' + phone },
    });
    for (const user of users) {
      const fresh = await preferences.getUser(user.userId);
      if (fresh.phone === '+' + phone) await preferences.update(fresh, false, 'whatsapp', event.timestamp);
    }
  } else if (recipient) {
    const mapping = await store.get(TABLES.CONTENT_ITEMS, { collection: 'wa-recipient-' + config.mode, id: recipient });
    if (mapping) await preferences.update(await preferences.getUser(mapping.userId), false, 'whatsapp', event.timestamp);
  }
}

router.get('/', (req, res) => {
  if (!config.verifyToken || req.query['hub.mode'] !== 'subscribe' || req.query['hub.verify_token'] !== config.verifyToken ||
      typeof req.query['hub.challenge'] !== 'string') return res.sendStatus(403);
  res.type('text/plain').send(req.query['hub.challenge']);
});

router.post('/', express.raw({ type: 'application/json', limit: '3mb' }), asyncRoute(async (req, res) => {
  if (!config.secret || !Buffer.isBuffer(req.body)) return res.sendStatus(403);
  const expected = Buffer.from('sha256=' + createHmac('sha256', config.secret).update(req.body).digest('hex'));
  const actual = Buffer.from(req.get('x-hub-signature-256') || '');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return res.sendStatus(403);
  const data = JSON.parse(req.body.toString('utf8'));
  for (const entry of data.entry || []) {
    if (entry.id !== config.account) continue;
    for (const { value } of entry.changes || []) {
      if (value.metadata?.phone_number_id && value.metadata.phone_number_id !== env.whatsappPhoneNumberId) continue;
      for (const status of value.statuses || []) await recordStatus(status);
      for (const message of value.messages || []) {
        const reply = message.text?.body || message.button?.text || message.interactive?.button_reply?.id || '';
        if (/^(stop|unsubscribe|stop promotions|stop marketing)$/i.test(reply.trim())) await optOut(message);
      }
      for (const change of value.user_preferences || []) {
        if (change.category === 'marketing_messages' && change.value === 'stop') await optOut(change);
      }
    }
  }
  res.sendStatus(200);
}));

module.exports = router;
