const { ScanCommand, GetCommand, PutCommand, DeleteCommand, QueryCommand } = require('@aws-sdk/lib-dynamodb');
const docClient = require('../../config/dynamoDoc');
const TABLES = require('../../database/tables');
const { toSlug } = require('../../utils/slug');
const AppError = require('../../utils/appError');

async function savePackageSettings(settingKey, value, expectedRevision) {
  const next = { ...value, revision: expectedRevision + 1 };
  try {
    await docClient.send(new PutCommand({
      TableName: TABLES.PLATFORM_SETTINGS,
      Item: { settingKey, value: next, updatedAt: new Date().toISOString() },
      ConditionExpression: expectedRevision === 0
        ? 'attribute_not_exists(#value.#revision)'
        : '#value.#revision = :expected',
      ExpressionAttributeNames: { '#value': 'value', '#revision': 'revision' },
      ExpressionAttributeValues: expectedRevision ? { ':expected': expectedRevision } : undefined,
    }));
    return next;
  } catch (err) {
    if (err.name !== 'ConditionalCheckFailedException') throw err;
    throw new AppError('Package settings changed in another session. Reopen the tab and review the latest settings.', 409);
  }
}

async function listCategories({ activeOnly = false } = {}) {
  let items = await require('../../database/store').list(TABLES.SERVICE_CATEGORIES);
  items.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  if (activeOnly) items = items.filter((c) => c.isActive !== false);
  return items;
}

async function getCategoryById(id) {
  const result = await docClient.send(
    new GetCommand({ TableName: TABLES.SERVICE_CATEGORIES, Key: { id }, ConsistentRead: true })
  );
  return result.Item || null;
}

async function findCategoryBySlugOrName(value) {
  const needle = toSlug(value);
  const categories = await listCategories();
  return (
    categories.find((c) => toSlug(c.slug) === needle || toSlug(c.name) === needle) ||
    categories.find((c) => c.name?.toLowerCase() === String(value).toLowerCase()) ||
    null
  );
}

async function upsertCategory(item) {
  const now = new Date().toISOString();
  const record = {
    ...item,
    slug: item.slug || toSlug(item.name),
    sortOrder: Number(item.sortOrder) || 0,
    isActive: item.isActive !== false,
    updatedAt: now,
    createdAt: item.createdAt || now,
  };
  await docClient.send(
    new PutCommand({ TableName: TABLES.SERVICE_CATEGORIES, Item: record })
  );
  return record;
}

async function deleteCategory(id) {
  await docClient.send(
    new DeleteCommand({ TableName: TABLES.SERVICE_CATEGORIES, Key: { id } })
  );
}

async function listServices({ activeOnly = false, categoryId = null } = {}) {
  if (categoryId) {
    let items = await require('../../database/store').list(TABLES.SERVICES, {
        IndexName: 'categoryId-index',
        KeyConditionExpression: 'categoryId = :cid',
        ExpressionAttributeValues: { ':cid': categoryId },
      });
    if (activeOnly) items = items.filter((s) => s.isActive !== false);
    return items;
  }

  let items = await require('../../database/store').list(TABLES.SERVICES);
  if (activeOnly) items = items.filter((s) => s.isActive !== false);
  return items;
}

async function getServiceById(id) {
  const result = await docClient.send(
    new GetCommand({ TableName: TABLES.SERVICES, Key: { id } })
  );
  return result.Item || null;
}

async function upsertService(item) {
  const now = new Date().toISOString();
  const record = {
    ...item,
    price: Number(item.price) || 0,
    duration: Number(item.duration) || 0,
    isActive: item.isActive !== false,
    isPopular: !!item.isPopular,
    updatedAt: now,
    createdAt: item.createdAt || now,
  };
  await docClient.send(new PutCommand({ TableName: TABLES.SERVICES, Item: record }));
  return record;
}

async function deleteService(id) {
  await docClient.send(new DeleteCommand({ TableName: TABLES.SERVICES, Key: { id } }));
}

async function getOperations() {
  const result = await docClient.send(
    new GetCommand({
      TableName: TABLES.PLATFORM_SETTINGS,
      Key: { settingKey: 'operations' },
      ConsistentRead: true,
    })
  );
  return result.Item?.value || null;
}

async function setOperations(value) {
  const record = {
    settingKey: 'operations',
    value: {
      servicesOpen: value.servicesOpen !== false,
      productStoreEnabled: value.productStoreEnabled === true,
      revision: (value.revision ?? 0) + 1,
      productsOpen: value.productsOpen !== false,
      serviceMessage:
        value.serviceMessage ||
        'Service bookings are temporarily paused. Please check back soon.',
      productMessage:
        value.productMessage ||
        'Product orders are temporarily paused. Please check back soon.',
      globalBanner: value.globalBanner || '',
      updatedAt: new Date().toISOString(),
    },
    updatedAt: new Date().toISOString(),
  };
  try {
    await docClient.send(new PutCommand({
      TableName: TABLES.PLATFORM_SETTINGS, Item: record,
      ConditionExpression: value.revision ? '#v.#r = :revision' : 'attribute_not_exists(#v.#r)',
      ExpressionAttributeNames: { '#v': 'value', '#r': 'revision' },
      ExpressionAttributeValues: value.revision ? { ':revision': value.revision } : undefined,
    }));
  } catch (err) {
    if (err.name !== 'ConditionalCheckFailedException') throw err;
    throw new AppError('Operations changed in another session. Reload before saving.', 409);
  }
  return record.value;
}

module.exports = {
  savePackageSettings,
  listCategories,
  getCategoryById,
  findCategoryBySlugOrName,
  upsertCategory,
  deleteCategory,
  listServices,
  getServiceById,
  upsertService,
  deleteService,
  getOperations,
  setOperations,
};
