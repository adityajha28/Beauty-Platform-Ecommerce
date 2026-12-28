const { BatchGetCommand, ScanCommand, UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const client = require('../../config/dynamoDoc');
const TABLES = require('../../database/tables');
const AppError = require('../../utils/appError');
const bookingReference = require('../bookings/bookingReference');

// Each admin overrides the original shared flag independently, including for
// legacy alerts. The attribute name is derived only from the verified session.
const readField = adminId => 'read:' + adminId;

async function scanAlerts(adminId, countOnly) {
  const rows = [];
  let count = 0;
  let cursor;
  do {
    const page = await client.send(new ScanCommand({
      TableName: TABLES.NOTIFICATIONS, ExclusiveStartKey: cursor, ConsistentRead: true,
      ...(countOnly && {
        Select: 'COUNT',
        FilterExpression: '#mine = :no OR (attribute_not_exists(#mine) AND (attribute_not_exists(#old) OR #old = :no))',
        ExpressionAttributeNames: { '#mine': readField(adminId), '#old': 'read' },
        ExpressionAttributeValues: { ':no': false },
      }),
    }));
    count += page.Count;
    if (!countOnly) rows.push(...page.Items);
    cursor = page.LastEvaluatedKey;
  } while (cursor);
  return countOnly ? { unreadCount: count } : rows;
}

async function mark(adminId, id, read) {
  if (typeof read !== 'boolean') throw new AppError('Read status must be true or false', 400);
  try {
    await client.send(new UpdateCommand({
      TableName: TABLES.NOTIFICATIONS, Key: { id }, ConditionExpression: 'attribute_exists(id)',
      UpdateExpression: 'SET #mine = :read', ExpressionAttributeNames: { '#mine': readField(adminId) },
      ExpressionAttributeValues: { ':read': read },
    }));
    return { success: true, id, read };
  } catch (err) {
    if (err.name === 'ConditionalCheckFailedException') throw new AppError('Notification not found', 404);
    throw err;
  }
}

// Fetch only the linked records on this page. Old alerts contain just an ID.
// Use current appointment times and statuses, and never send the full record.
async function linkedRecords(rows, type, table) {
  const ids = [...new Set(rows.filter(row => row.type === type).map(row => row.payload?.id)
    .filter(id => typeof id === 'string' && id.length))];
  const records = new Map();
  for (let offset = 0; offset < ids.length; offset += 100) {
    const Keys = ids.slice(offset, offset + 100).map(id => type === 'review' ? { collection: 'reviews', id } : { id });
    let request = { [table]: { Keys, ConsistentRead: true } };
    for (let attempt = 0; attempt < 4; attempt++) {
      const result = await client.send(new BatchGetCommand({ RequestItems: request }));
      for (const record of result.Responses?.[table] || []) {
        records.set(record.id, type === 'booking' ? await bookingReference.ensure(record) : record);
      }
      if (!result.UnprocessedKeys?.[table]?.Keys?.length) break;
      if (attempt === 3) throw new AppError('Notification details are temporarily unavailable. Please retry.', 503);
      request = result.UnprocessedKeys;
      await new Promise(resolve => setTimeout(resolve, 40 * 2 ** attempt));
    }
  }
  return records;
}

function details(type, record) {
  if (!record) return null;
  if (type === 'review') return {
    name: record.name, targetName: record.targetName, targetType: record.targetType,
    rating: record.rating, feedback: record.text?.slice(0, 160), status: record.status,
  };
  return {
    name: record.customer?.name || record.address?.recipientName, status: record.status,
    total: record.total ?? record.amount, paymentStatus: record.paymentStatus, paymentMethod: record.paymentMethod,
    items: Array.isArray(record.items) ? record.items.map(({ name, quantity }) => ({ name, quantity })) : [],
    ...(type === 'booking' && {
      bookingReference: record.bookingReference, serviceName: record.serviceName,
      date: record.bookingDate || record.date, slot: record.slot,
    }),
  };
}

async function list(adminId, { summary, filter = 'all', limit }) {
  if (summary === 'true') return scanAlerts(adminId, true);
  if (!['all', 'unread', 'read'].includes(filter)) throw new AppError('Invalid notification filter', 400);
  if (limit !== undefined && (!Number.isSafeInteger(Number(limit)) || Number(limit) < 1)) throw new AppError('Invalid notification limit', 400);
  const field = readField(adminId);
  const rows = (await scanAlerts(adminId, false)).map(row => ({
    id: row.id, title: row.title, message: row.message, type: row.type, createdAt: row.createdAt,
    read: row[field] ?? row.read ?? false, payload: { id: row.payload?.id, bookingReference: row.payload?.bookingReference },
  }));
  const matching = rows.filter(row => filter === 'all' || row.read === (filter === 'read'))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || b.id.localeCompare(a.id));
  const page = matching.slice(0, limit === undefined ? matching.length : Number(limit));
  const [booking, order, review] = await Promise.all([
    linkedRecords(page, 'booking', TABLES.BOOKINGS), linkedRecords(page, 'order', TABLES.ORDERS),
    linkedRecords(page, 'review', TABLES.CONTENT_ITEMS),
  ]);
  const sources = new Map([['booking', booking], ['order', order], ['review', review]]);
  const notifications = page.map(row => ({
    ...row, details: details(row.type, sources.get(row.type)?.get(row.payload.id)),
  }));
  return { notifications, unreadCount: rows.filter(row => !row.read).length, total: rows.length, hasMore: matching.length > page.length };
}

module.exports = { list, mark };
