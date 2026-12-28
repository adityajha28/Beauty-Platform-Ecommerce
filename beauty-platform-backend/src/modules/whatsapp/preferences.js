const { UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const client = require('../../config/dynamoDoc');
const store = require('../../database/store');
const TABLES = require('../../database/tables');
const AppError = require('../../utils/appError');

function preference(phone, enabled, source) {
  return { phone, enabled, source, at: new Date().toISOString(), version: 1 };
}

async function getUser(userId) {
  const user = await store.get(TABLES.USERS, { userId });
  if (!user || (user.role && user.role !== 'customer')) throw new AppError('Customer not found', 404);
  return user;
}

async function update(user, enabled, source, timestamp) {
  if (typeof enabled !== 'boolean') throw new AppError('Choose whether to receive WhatsApp offers', 400);
  const current = user.whatsappMarketing;
  const next = preference(user.phone, enabled, source);
  if (source === 'whatsapp' && (!current?.enabled || Number(timestamp) < Math.floor(Date.parse(current.at) / 1000))) return;
  await client.send(new UpdateCommand({
    TableName: TABLES.USERS, Key: { userId: user.userId },
    UpdateExpression: 'SET whatsappMarketing = :next',
    ConditionExpression: 'phone = :phone' + (source === 'whatsapp' ? ' AND whatsappMarketing = :old' : ''),
    ExpressionAttributeValues: { ':phone': user.phone, ':next': next, ...(source === 'whatsapp' ? { ':old': current } : {}) },
  }));
  return next;
}

module.exports = { getUser, preference, update };
