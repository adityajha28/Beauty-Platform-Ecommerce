const router = require('express').Router();
const { randomUUID } = require('node:crypto');
const { TransactWriteCommand } = require('@aws-sdk/lib-dynamodb');
const client = require('../../config/dynamoDoc');
const service = require('./commerce.service');
const store = require('../../database/store');
const TABLES = require('../../database/tables');
const { verifyToken } = require('../../middleware/auth.middleware');
const { asyncRoute, customerOnly } = require('../../utils/http');
const AppError = require('../../utils/appError');
router.use(verifyToken, customerOnly);
router.get('/orders/user', asyncRoute(async (req, res) => res.json({ orders: await store.list(TABLES.ORDERS, service.byUser(req.user.userId)) })));
router.post('/orders', asyncRoute(async (req, res) => res.status(201).json({ order: await service.checkout('product', req.body, req.user.userId) })));
router.get('/coupons/active', asyncRoute(async (req, res) => res.json({ coupons: await service.coupons(req.user.userId) })));
router.post('/coupons/validate', asyncRoute(async (req, res) => {
  try { res.json(await service.discountFor(req.user.userId, req.body.type, req.body.code, req.body.subtotal)); }
  catch (error) { if (error.statusCode !== 400) throw error; res.json({ valid: false, message: error.message }); }
}));
router.post('/payments/create', asyncRoute(async (req, res) => {
  if (req.body.method !== 'COD') throw new AppError('Online payments are not configured. Please select cash payment.', 503);
  res.json({ success: true, status: 'pending_cod' });
}));
router.get('/refunds/user', asyncRoute(async (req, res) => res.json({ refunds: await store.list(TABLES.REFUNDS, service.byUser(req.user.userId)) })));
router.post('/refunds/request', asyncRoute(async (req, res) => {
  const { type, reason } = req.body;
  if (!['order', 'booking'].includes(type) || typeof reason !== 'string' || !reason.trim() || reason.length > 1000) throw new AppError('Invalid refund request', 400);
  const table = type === 'order' ? TABLES.ORDERS : TABLES.BOOKINGS;
  const id = type === 'order' ? req.body.orderId : req.body.bookingId;
  if (typeof id !== 'string') throw new AppError('Record ID required', 400);
  const record = await store.get(table, { id });
  if (!record || record.userId !== req.user.userId) throw new AppError('Record not found', 404);
  if (record.paymentStatus !== 'completed' || ['refund_pending', 'refunded'].includes(record.status)) throw new AppError('This record is not eligible for a refund', 409);
  const refund = { id: `ref_${randomUUID()}`, userId: req.user.userId, type, [type === 'order' ? 'orderId' : 'bookingId']: id, reason: reason.trim(), amount: record.total, status: 'pending', createdAt: new Date().toISOString() };
  await client.send(new TransactWriteCommand({ TransactItems: [
    { Put: { TableName: TABLES.REFUNDS, Item: refund } },
    { Update: { TableName: table, Key: { id }, UpdateExpression: 'SET #status = :pending', ConditionExpression: '#status = :old AND paymentStatus = :paid', ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':pending': 'refund_pending', ':old': record.status, ':paid': 'completed' } } },
  ] }));
  res.status(201).json({ refund });
}));
module.exports = router;
