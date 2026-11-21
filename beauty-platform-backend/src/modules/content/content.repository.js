const {
  QueryCommand,
  GetCommand,
  PutCommand,
  DeleteCommand,
} = require('@aws-sdk/lib-dynamodb');
const docClient = require('../../config/dynamoDoc');
const TABLES = require('../../database/tables');
const { sanitizeItem } = require('../../utils/sanitizeItem');

async function list(collection, { activeOnly = false } = {}) {
  const items = await require('../../database/store').list(TABLES.CONTENT_ITEMS, {
      ConsistentRead: true,
      KeyConditionExpression: '#col = :c',
      ExpressionAttributeNames: { '#col': 'collection' },
      ExpressionAttributeValues: { ':c': collection },
    });
  items.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  return activeOnly ? items.filter((x) => x.isActive !== false) : items;
}

async function upsert(collection, item) {
  const now = new Date().toISOString();
  const record = sanitizeItem({
    ...item,
    collection,
    sortOrder: Number(item.sortOrder) || 0,
    isActive: item.isActive !== false,
    updatedAt: now,
    createdAt: item.createdAt || now,
  });
  await docClient.send(new PutCommand({ TableName: TABLES.CONTENT_ITEMS, Item: record }));
  return record;
}

async function remove(collection, id) {
  await docClient.send(
    new DeleteCommand({
      TableName: TABLES.CONTENT_ITEMS,
      Key: { collection, id },
    })
  );
}

module.exports = { list, upsert, remove };
