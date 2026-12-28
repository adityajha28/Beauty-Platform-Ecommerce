const { randomUUID } = require('node:crypto');
const { TransactWriteCommand } = require('@aws-sdk/lib-dynamodb');
const client = require('../../config/dynamoDoc');
const store = require('../../database/store');
const TABLES = require('../../database/tables');
const repo = require('../content/content.repository');
const { getCustomerById } = require('../users/users.service');
const AppError = require('../../utils/appError');

async function approved(type, targetId) {
  const items = await repo.list('reviews');
  return items.filter((item) => item.status === 'approved' && item.isActive === true &&
    (!type || item.targetType === type) && (!targetId || item.targetId === targetId))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map(({ id, name, rating, text, targetType, targetId, targetName, createdAt }) =>
      ({ id, name, rating, text, targetType, targetId, targetName, createdAt, status: 'approved', isActive: true }));
}
async function submit(body, userId) {
  if (!userId) throw new AppError('Please sign in to write a review', 401);
  const { targetType, targetId, rating, text } = body;
  if (!['service', 'product'].includes(targetType) || typeof targetId !== 'string' || !targetId || targetId.length > 150 ||
      !Number.isInteger(rating) || rating < 1 || rating > 5 || typeof text !== 'string' || !text.trim() || text.trim().length > 2000) {
    throw new AppError('Choose an item, a rating from 1 to 5, and feedback up to 2000 characters', 400);
  }
  const [user, item] = await Promise.all([
    getCustomerById(userId),
    store.get(targetType === 'service' ? TABLES.SERVICES : TABLES.PRODUCTS, { id: targetId }),
  ]);
  if (!user) throw new AppError('Customer account required', 403);
  if (!item || item.isActive === false) throw new AppError('This item is no longer listed', 404);
  const now = new Date().toISOString();
  const review = { collection: 'reviews', id: `rev_${randomUUID()}`, userId,
    customerReference: user.customerReference,
    name: user.name?.trim() || 'Customer', email: user.email || '', phone: user.phone || '',
    targetType, targetId, targetName: item.name, rating, text: text.trim(), status: 'pending', isActive: false, createdAt: now, updatedAt: now };
  await client.send(new TransactWriteCommand({ TransactItems: [
    { Put: { TableName: TABLES.CONTENT_ITEMS, Item: review, ConditionExpression: 'attribute_not_exists(id)' } },
    { Put: { TableName: TABLES.NOTIFICATIONS, Item: { id: `ntf_${randomUUID()}`, type: 'review', title: 'New review pending approval', message: `${review.name} reviewed ${item.name}`, payload: { id: review.id }, read: false, createdAt: now } } },
  ] }));
  return { id: review.id, status: 'pending' };
}
async function moderate(id, body, adminId) {
  if (!['pending', 'approved', 'rejected'].includes(body.status)) throw new AppError('Invalid review status', 400);
  const existing = await store.get(TABLES.CONTENT_ITEMS, { collection: 'reviews', id });
  if (!existing) throw new AppError('Review not found', 404);
  return repo.upsert('reviews', { ...existing, status: body.status, isActive: body.status === 'approved',
    reviewedBy: adminId || '', reviewedAt: new Date().toISOString() });
}
module.exports = { approved, submit, moderate };
