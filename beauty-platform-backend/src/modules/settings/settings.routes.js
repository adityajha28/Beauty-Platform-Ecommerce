const publicRouter = require('express').Router();
const adminRouter = require('express').Router();
const { UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const client = require('../../config/dynamoDoc');
const settings = require('./settings.service');
const store = require('../../database/store');
const TABLES = require('../../database/tables');
const content = require('../content/content.service');
const commerce = require('../commerce/commerce.service');
const { adminAuth } = require('../../middleware/adminAuth.middleware');
const { asyncRoute } = require('../../utils/http');
publicRouter.get('/footer', asyncRoute(async (req, res) => res.json({ footer: await settings.getFooter() })));
publicRouter.get('/hero-offers', asyncRoute(async (req, res) => {
  const [offers, rules] = await Promise.all([content.getPublicOffers(), settings.getOffers()]);
  res.json({ items: [...offers, ...Object.entries(rules).filter(([, rule]) => rule.isActive).map(([type, rule]) => ({
    id: `welcome-${type}`, title: `${rule.discountPercent}% off your first ${rule.maxUses} ${type === 'service' ? 'bookings' : 'orders'}`,
    code: rule.code, discountPercent: rule.discountPercent, isActive: true, badge: 'WELCOME', link: type === 'service' ? '/services' : '/products',
  }))] });
}));
adminRouter.use(adminAuth);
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
adminRouter.get('/notifications', asyncRoute(async (req, res) => res.json({ notifications: (await store.list(TABLES.NOTIFICATIONS)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) })));
adminRouter.patch('/notifications/:id/read', asyncRoute(async (req, res) => {
  await client.send(new UpdateCommand({ TableName: TABLES.NOTIFICATIONS, Key: { id: req.params.id },
    UpdateExpression: 'SET #read = :read', ConditionExpression: 'attribute_exists(id)', ExpressionAttributeNames: { '#read': 'read' }, ExpressionAttributeValues: { ':read': true } }));
  res.json({ success: true });
}));
module.exports = { publicRouter, adminRouter };
