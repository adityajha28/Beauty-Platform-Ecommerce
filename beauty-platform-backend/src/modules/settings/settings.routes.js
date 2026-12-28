const publicRouter = require('express').Router();
const adminRouter = require('express').Router();
const { UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const client = require('../../config/dynamoDoc');
const settings = require('./settings.service');
const services = require('../services/services.service');
const store = require('../../database/store');
const TABLES = require('../../database/tables');
const content = require('../content/content.service');
const commerce = require('../commerce/commerce.service');
const notifications = require('../admin/notifications');
const { adminAuth } = require('../../middleware/adminAuth.middleware');
const { asyncRoute } = require('../../utils/http');
const showBookingCharge = asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store').json({ amountPaise: await settings.getBookingCharge() });
});
publicRouter.get('/booking-charge', showBookingCharge);
publicRouter.get('/footer', asyncRoute(async (req, res) => res.json({ footer: await settings.getFooter() })));
publicRouter.get('/hero-offers', asyncRoute(async (req, res) => {
  const [offers, rules] = await Promise.all([content.getPublicOffers(), settings.getOffers()]);
  const items = [...offers, ...Object.entries(rules).filter(([, rule]) => rule.isActive).map(([type, rule]) => ({
    id: `welcome-${type}`, title: `${rule.discountPercent}% off your first ${rule.maxUses} ${type === 'service' ? 'bookings' : 'orders'}`,
    code: rule.code, discountPercent: rule.discountPercent, isActive: true, badge: 'WELCOME', link: type === 'service' ? '/services' : '/products',
  }))];
  res.json({ items: await require('../products/productStore').publicItems(items) });
}));
adminRouter.use(adminAuth);
adminRouter.get('/booking-charge', showBookingCharge);
adminRouter.put('/booking-charge', asyncRoute(async (req, res) => {
  res.json({ amountPaise: await settings.saveBookingCharge(req.body?.amountPaise) });
}));
adminRouter.get('/special-packages', asyncRoute(async (req, res) => res.json(await services.getPackageSettings())));
adminRouter.put('/special-packages', asyncRoute(async (req, res) => res.json(await services.savePackageSettings(req.body))));
adminRouter.get('/footer', asyncRoute(async (req, res) => res.json({ footer: await settings.getFooter() })));
adminRouter.put('/footer', asyncRoute(async (req, res) => res.json({ footer: await settings.save('footer', settings.validateFooter(req.body.footer)) })));
adminRouter.get('/first-user-offers', asyncRoute(async (req, res) => res.json({ offers: await settings.getOffers() })));
adminRouter.put('/first-user-offers', asyncRoute(async (req, res) => {
  const offers = settings.validateOffers(req.body.offers);
  const promotions = await content.adminList('offers');
  if (promotions.some((item) => Object.values(offers).some((rule) => item.code?.trim().toUpperCase() === rule.code))) {
    return res.status(400).json({ message: 'A welcome code is already used by a promotional offer. Choose a unique code.' });
  }
  res.json({ offers: await settings.save('firstUserOffers', offers) });
}));
adminRouter.get('/orders', asyncRoute(async (req, res) => res.json({ orders: await commerce.enrichedList(TABLES.ORDERS) })));
adminRouter.patch('/orders/:id/status', asyncRoute(async (req, res) => {
  const status = req.body.status;
  if (!['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'].includes(status)) return res.status(400).json({ message: 'Invalid order status' });
  const existing = await store.get(TABLES.ORDERS, { id: req.params.id });
  if (!existing) return res.status(404).json({ message: 'Order not found' });
  if (['refunded', 'refund_pending'].includes(existing.status)) return res.status(409).json({ message: 'Resolve the refund before changing fulfillment status' });
  if (['delivered', 'cancelled'].includes(existing.status) && status !== existing.status) return res.status(409).json({ message: 'This order is already closed' });
  const result = await client.send(new UpdateCommand({ TableName: TABLES.ORDERS, Key: { id: req.params.id },
    UpdateExpression: 'SET #status = :status, updatedAt = :now', ConditionExpression: '#status = :previous',
    ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':status': status, ':previous': existing.status, ':now': new Date().toISOString() }, ReturnValues: 'ALL_NEW' }));
  res.json({ order: result.Attributes });
}));
adminRouter.get('/notifications', asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store').json(await notifications.list(req.user.userId, req.query));
}));
adminRouter.patch('/notifications/:id/read', asyncRoute(async (req, res) => {
  const read = req.body?.read === undefined ? true : req.body.read;
  res.json(await notifications.mark(req.user.userId, req.params.id, read));
}));
module.exports = { publicRouter, adminRouter };
