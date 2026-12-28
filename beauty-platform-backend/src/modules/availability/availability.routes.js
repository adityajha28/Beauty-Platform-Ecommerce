const router = require('express').Router();
const store = require('../../database/store');
const TABLES = require('../../database/tables');
const { verifyToken } = require('../../middleware/auth.middleware');
const { asyncRoute, customerOnly } = require('../../utils/http');
const AppError = require('../../utils/appError');
const available = (item, type) => item?.isActive !== false && item?.isAvailable !== false && (type !== 'product' || Number(item?.stock) > 0);
async function itemFor(type, id) {
  if (!['product', 'service'].includes(type) || typeof id !== 'string' || !id || id.length > 150) throw new AppError('Invalid item', 400);
  const item = await store.get(type === 'product' ? TABLES.PRODUCTS : TABLES.SERVICES, { id });
  if (!item || item.isActive === false) throw new AppError('Item not found', 404);
  return item;
}
router.use(verifyToken, customerOnly);
router.post('/subscribe', asyncRoute(async (req, res) => {
  const { type, itemId } = req.body;
  if (type === 'product') await require('../products/productStore').requireStore();
  const item = await itemFor(type, itemId);
  if (available(item, type)) throw new AppError('This item is already available', 409);
  await store.put(TABLES.CONTENT_ITEMS, { collection: `availability:${req.user.userId}`, id: `${type}:${itemId}`, type, itemId, name: item.name, acknowledged: false, createdAt: new Date().toISOString() });
  res.json({ message: 'Saved. We will notify you in the app when this item is available.' });
}));
router.get('/notifications', asyncRoute(async (req, res) => {
  const subscriptions = await store.list(TABLES.CONTENT_ITEMS, { KeyConditionExpression: '#collection = :collection', ExpressionAttributeNames: { '#collection': 'collection' }, ExpressionAttributeValues: { ':collection': `availability:${req.user.userId}` } });
  const notifications = [];
  const pending = await require('../products/productStore').publicItems(subscriptions.filter(entry => !entry.acknowledged));
  for (const entry of pending) {
    const item = await store.get(entry.type === 'product' ? TABLES.PRODUCTS : TABLES.SERVICES, { id: entry.itemId });
    if (item && available(item, entry.type)) notifications.push({ id: entry.id, name: item.name, type: entry.type, itemId: entry.itemId });
  }
  res.json({ notifications });
}));
router.post('/acknowledge', asyncRoute(async (req, res) => {
  if (typeof req.body.id !== 'string') throw new AppError('Notification ID required', 400);
  const key = { collection: `availability:${req.user.userId}`, id: req.body.id };
  const entry = await store.get(TABLES.CONTENT_ITEMS, key);
  if (!entry) throw new AppError('Notification not found', 404);
  await store.put(TABLES.CONTENT_ITEMS, { ...entry, acknowledged: true });
  res.json({ success: true });
}));
module.exports = router;
