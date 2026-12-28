const {
  PutCommand,
  GetCommand,
  QueryCommand,
  ScanCommand,
  UpdateCommand,
  TransactWriteCommand,
} = require('@aws-sdk/lib-dynamodb');
const { sanitizeSlotList } = require('../../utils/bookingSlotUtils');
const docClient = require('../../config/dynamoDoc');
const TABLES = require('../../database/tables');
const { sanitizeItem } = require('../../utils/sanitizeItem');

async function create(booking) {
  const item = sanitizeItem(booking);
  item.slot = require('../../utils/bookingSlotUtils').normalizeSlot(item.slot);
  await docClient.send(new TransactWriteCommand({ TransactItems: [
    { Put: { TableName: TABLES.BOOKINGS, Item: item, ConditionExpression: 'attribute_not_exists(id)' } },
    { Put: { TableName: TABLES.BOOKING_LOCKS, Item: { slotKey: `${item.bookingDate}#${item.slot}`, bookingId: item.id }, ConditionExpression: 'attribute_not_exists(slotKey)' } },
  ] }));
  return item;
}

async function getById(id) {
  const result = await docClient.send(
    new GetCommand({ TableName: TABLES.BOOKINGS, Key: { id }, ConsistentRead: true })
  );
  return result.Item || null;
}

async function listByUserId(userId) {
  const items = await require('../../database/store').list(TABLES.BOOKINGS, {
      TableName: TABLES.BOOKINGS,
      IndexName: 'userId-index',
      KeyConditionExpression: 'userId = :uid',
      ExpressionAttributeValues: { ':uid': userId },
    });
  return items.sort(
    (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
  );
}

async function listByDate(bookingDate) {
  return require('../../database/store').list(TABLES.BOOKINGS, {
      TableName: TABLES.BOOKINGS,
      IndexName: 'bookingDate-index',
      KeyConditionExpression: 'bookingDate = :d',
      ExpressionAttributeValues: { ':d': bookingDate },
    });
}

async function listAll() {
  return (await require('../../database/store').list(TABLES.BOOKINGS)).sort(
    (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
  );
}

async function updateStatus(id, status, extra = {}) {
  const existing = await getById(id);
  if (!existing) throw new (require('../../utils/appError'))('Booking not found', 404);
  if (existing.prepaymentPlan || (existing.cancellation && status !== 'cancelled')) throw new (require('../../utils/appError'))('This booking requires its managed workflow', 409);
  const inactive = new Set(['cancelled', 'refund_pending', 'refunded']);
  const lock = { slotKey: `${existing.bookingDate}#${require('../../utils/bookingSlotUtils').normalizeSlot(existing.slot)}` };
  const booking = { ...existing, ...extra, status, updatedAt: new Date().toISOString() };
  const writes = [{ Put: { TableName: TABLES.BOOKINGS, Item: booking, ConditionExpression: '#status = :old AND ' + (existing.version ? '#v = :v' : 'attribute_not_exists(#v)'), ExpressionAttributeNames: { '#status': 'status', '#v': 'version' }, ExpressionAttributeValues: { ':old': existing.status, ...(existing.version ? { ':v': existing.version } : {}) } } }];
  if (!inactive.has(existing.status) && inactive.has(status)) writes.push({ Delete: { TableName: TABLES.BOOKING_LOCKS, Key: lock, ConditionExpression: 'attribute_not_exists(slotKey) OR bookingId = :id', ExpressionAttributeValues: { ':id': id } } });
  if (inactive.has(existing.status) && !inactive.has(status)) writes.push({ Put: { TableName: TABLES.BOOKING_LOCKS, Item: { ...lock, bookingId: id }, ConditionExpression: 'attribute_not_exists(slotKey)' } });
  writes.push(...require('../whatsapp/events').bookingWrites(existing, booking));
  await docClient.send(new TransactWriteCommand({ TransactItems: writes }));
  return booking;
}

async function createNotification(notification) {
  const item = sanitizeItem(notification);
  await docClient.send(
    new PutCommand({ TableName: TABLES.NOTIFICATIONS, Item: item })
  );
  return item;
}

async function getBookingSlotSettings() {
  const result = await docClient.send(
    new GetCommand({
      TableName: TABLES.PLATFORM_SETTINGS,
      Key: { settingKey: 'bookingSlots' },
    })
  );
  return result.Item?.value || null;
}

async function setBookingSlotSettings(slots) {
  const cleaned = sanitizeSlotList(slots);
  const record = {
    settingKey: 'bookingSlots',
    value: {
      slots: cleaned,
      updatedAt: new Date().toISOString(),
    },
    updatedAt: new Date().toISOString(),
  };
  await docClient.send(
    new PutCommand({ TableName: TABLES.PLATFORM_SETTINGS, Item: record })
  );
  return record.value;
}

module.exports = {
  create,
  getById,
  listByUserId,
  listByDate,
  listAll,
  updateStatus,
  createNotification,
  getBookingSlotSettings,
  setBookingSlotSettings,
};
