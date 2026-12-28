const usersService = require('./users.service');
const counted = (b) => !b.prepaymentPlan || Boolean(b.submittedAt || b.confirmedAt);
const store = require('../../database/store');
const TABLES = require('../../database/tables');
const { byUser } = require('../commerce/commerce.service');

function countsByCustomer(records) {
  const counts = new Map();
  for (const { userId } of records) counts.set(userId, (counts.get(userId) || 0) + 1);
  return counts;
}

exports.listUsers = async (req, res, next) => {
  try {
    const [users, orders, bookings] = await Promise.all([usersService.listCustomers(), store.list(TABLES.ORDERS), store.list(TABLES.BOOKINGS)]);
    const submitted = bookings.filter(counted);
    const orderCounts = countsByCustomer(orders);
    const bookingCounts = countsByCustomer(submitted);
    res.json({ users: users.map(user => ({ ...user,
      orderCount: orderCounts.get(user.userId) || 0, bookingCount: bookingCounts.get(user.userId) || 0 })),
      total: users.length, summary: { users: users.length, orders: orders.length, bookings: submitted.length } });
  } catch (err) {
    next(err);
  }
};

exports.getUser = async (req, res, next) => {
  try {
    const user = await usersService.getCustomerById(req.params.id, { adminLookup: true });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    const query = byUser(user.userId);
    const [orders, bookings] = await Promise.all([
      store.list(TABLES.ORDERS, { ...query, ProjectionExpression: 'id' }),
      store.list(TABLES.BOOKINGS, { ...query, ProjectionExpression: 'id, prepaymentPlan, submittedAt, confirmedAt' }),
    ]);
    res.json({ user: { ...user, orderCount: orders.length, bookingCount: bookings.filter(counted).length } });
  } catch (err) {
    next(err);
  }
};

exports.dashboardStats = async (req, res, next) => {
  try {
    const users = await usersService.listCustomers();
    const [bookings, orders] = await Promise.all([store.list(TABLES.BOOKINGS), store.list(TABLES.ORDERS)]);

    const revenue = [...bookings, ...orders].reduce((sum, item) => {
      if (item.prepaymentPlan) {
        const retained = item.payments.reduce((value, payment) => value + payment.amount - (payment.refundStatus === 'processed' ? payment.refundPaise : 0), 0);
        const returnedCash = item.cancellation?.cashRefundStatus === 'processed' ? item.cancellation.cashRefundPaise : 0;
        return sum + (retained + item.paidCashPaise - returnedCash) / 100;
      }
      return sum + (item.paymentStatus === 'completed' && item.status !== 'refunded' ? Number(item.total) || 0 : 0);
    }, 0);

    res.json({
      users: users.length,
      bookings: bookings.filter(counted).length,
      orders: orders.length,
      revenue,
    });
  } catch (err) {
    next(err);
  }
};
