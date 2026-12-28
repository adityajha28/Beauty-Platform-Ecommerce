const router = require('express').Router();
const { randomUUID } = require('node:crypto');
const { UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const client = require('../../config/dynamoDoc');
const TABLES = require('../../database/tables');
const { getCustomerById } = require('./users.service');
const { verifyToken } = require('../../middleware/auth.middleware');
const { asyncRoute, customerOnly } = require('../../utils/http');
const AppError = require('../../utils/appError');

function cleanAddress(body) {
  const result = {};
  for (const field of ['id', 'label', 'line1', 'line2', 'landmark', 'city', 'state', 'pincode', 'recipientName', 'phone', 'alternatePhone', 'instructions']) {
    if (body[field] !== undefined && typeof body[field] !== 'string') throw new AppError(`Invalid ${field}`, 400);
    result[field] = (body[field] || '').trim();
    if (result[field].length > 500) throw new AppError(`${field} is too long`, 400);
  }
  if (!result.line1 || !/^\d{6}$/.test(result.pincode)) throw new AppError('Address line and 6-digit pincode are required', 400);
  if (result.city.toLowerCase() !== 'nagpur' || result.state.toLowerCase() !== 'maharashtra') throw new AppError('We currently serve Nagpur, Maharashtra only', 400);
  for (const field of ['phone', 'alternatePhone']) {
    if (result[field] && !/^\+?[\d ()-]{10,18}$/.test(result[field])) throw new AppError(`Invalid ${field}`, 400);
  }
  result.id ||= `addr_${randomUUID()}`;
  result.isDefault = body.isDefault === true;
  return result;
}
async function load(userId) {
  const user = await getCustomerById(userId);
  if (!user) throw new AppError('User not found', 404);
  return user;
}
router.use(verifyToken, customerOnly);
const preferences = require('../whatsapp/preferences');
router.get('/me/whatsapp', asyncRoute(async (req, res) => {
  const user = await preferences.getUser(req.user.userId);
  res.set('Cache-Control', 'no-store').json({ enabled: user.whatsappMarketing?.enabled === true && user.whatsappMarketing.phone === user.phone });
}));
router.put('/me/whatsapp', asyncRoute(async (req, res) => {
  const user = await preferences.getUser(req.user.userId);
  const choice = await preferences.update(user, req.body.enabled, 'profile');
  res.json({ enabled: choice.enabled });
}));
router.get('/me', asyncRoute(async (req, res) => res.json({ user: await load(req.user.userId) })));
router.put('/me', asyncRoute(async (req, res) => {
  await load(req.user.userId);
  const { name, email = '' } = req.body;
  if (typeof name !== 'string' || !name.trim() || name.length > 100 || typeof email !== 'string' || email.length > 254 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw new AppError('Invalid name or email', 400);
  await client.send(new UpdateCommand({ TableName: TABLES.USERS, Key: { userId: req.user.userId },
    UpdateExpression: 'SET #name = :name, email = :email, updatedAt = :now',
    ConditionExpression: 'attribute_exists(userId)', ExpressionAttributeNames: { '#name': 'name' },
    ExpressionAttributeValues: { ':name': name.trim(), ':email': email.trim(), ':now': new Date().toISOString() } }));
  res.json({ user: await load(req.user.userId) });
}));
router.get('/addresses', asyncRoute(async (req, res) => {
  const user = await load(req.user.userId);
  res.json({ userId: user.userId, phone: user.phone, addresses: user.addresses });
}));
router.post('/addresses', asyncRoute(async (req, res) => {
  const user = await load(req.user.userId);
  const address = cleanAddress(req.body);
  const addresses = user.addresses.filter((item) => item.id !== address.id);
  if (addresses.length >= 20) throw new AppError('Maximum 20 addresses', 400);
  address.isDefault ||= addresses.length === 0;
  const updated = [...addresses.map((item) => address.isDefault ? { ...item, isDefault: false } : item), address];
  await client.send(new UpdateCommand({ TableName: TABLES.USERS, Key: { userId: user.userId },
    UpdateExpression: 'SET addresses = :addresses, updatedAt = :now',
    ConditionExpression: 'attribute_exists(userId) AND (attribute_not_exists(updatedAt) OR updatedAt = :previous)',
    ExpressionAttributeValues: { ':addresses': updated, ':now': new Date().toISOString(), ':previous': user.updatedAt } }));
  res.json({ address, addresses: updated });
}));
module.exports = router;
module.exports.cleanAddress = cleanAddress;
