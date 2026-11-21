const usersService = require('./users.service');
const bookingsRepository = require('../bookings/bookings.repository');
const store = require('../../database/store');
const TABLES = require('../../database/tables');

exports.listUsers = async (req, res, next) => {
  try {
    const [users, orders, bookings] = await Promise.all([usersService.listCustomers(), store.list(TABLES.ORDERS), store.list(TABLES.BOOKINGS)]);
    res.json({ users: users.map((user) => ({ ...user,
      orderCount: orders.filter((item) => item.userId === user.userId).length,
      bookingCount: bookings.filter((item) => item.userId === user.userId).length })),
      total: users.length, summary: { users: users.length, orders: orders.length, bookings: bookings.length } });
  } catch (err) {
    next(err);
  }
};

exports.getUser = async (req, res, next) => {
  try {
    const user = await usersService.getCustomerById(req.params.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.json({ user });
  } catch (err) {
    next(err);
  }
};

exports.dashboardStats = async (req, res, next) => {
  try {
    const users = await usersService.listCustomers();
    const [bookings, orders] = await Promise.all([store.list(TABLES.BOOKINGS), store.list(TABLES.ORDERS)]);

    const revenue = [...bookings, ...orders].filter((item) => item.paymentStatus === 'completed' && item.status !== 'refunded').reduce((sum, item) => sum + (Number(item.total) || 0), 0);

    res.json({
      users: users.length,
      bookings: bookings.length,
      orders: orders.length,
      revenue,
    });
  } catch (err) {
    next(err);
  }
};
