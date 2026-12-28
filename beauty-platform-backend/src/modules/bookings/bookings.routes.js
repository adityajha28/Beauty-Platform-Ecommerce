const router = require('express').Router();
const controller = require('./bookings.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { bookingLimiter } = require('../../middleware/rateLimit');
const { customerOnly } = require('../../utils/http');

const rateLimit = require('express-rate-limit');
const actionLimiter = rateLimit({ windowMs: 15 * 60000, max: 90, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => req.user.userId, message: { message: 'Too many booking actions. Please try again later.' } });
const lifecycle = require('./bookingLifecycle');
const { asyncRoute } = require('../../utils/http');
const { present } = require('./bookingPolicy');
function customerAction(path, action) {
  router.post('/:id/' + path, verifyToken, customerOnly, actionLimiter, asyncRoute(async (req, res) => {
    const booking = await lifecycle.owned(req.params.id, req.user.userId);
    const result = await action(booking, req.body);
    res.set('Cache-Control', 'no-store').json(path === 'payment-order' ? result : { booking: present(result) });
  }));
}
customerAction('payment-order', lifecycle.paymentOrder);
customerAction('choose-cash', lifecycle.chooseCash);
customerAction('verify-payment', lifecycle.verify);
customerAction('check-payment', lifecycle.reconcile);
customerAction('cancel', (b, body) => lifecycle.cancel(b, b.userId, false, body || {}));
customerAction('reschedule', lifecycle.reschedule);

router.get('/slots', controller.getSlots);

router.post('/', verifyToken, customerOnly, bookingLimiter, controller.checkout);
router.post('/custom-package', verifyToken, customerOnly, bookingLimiter, controller.createCustomPackage);

router.get('/user', verifyToken, customerOnly, controller.getUserBookings);
router.post('/checkout', verifyToken, customerOnly, bookingLimiter, controller.checkout);
router.get('/:id', verifyToken, customerOnly, require('../../utils/http').asyncRoute(async (req, res) => {
  const booking = await require('./bookings.repository').getById(req.params.id);
  if (!booking || booking.userId !== req.user.userId) return res.status(404).json({ message: 'Booking not found' });
  res.set('Cache-Control', 'no-store');
  res.json({ booking: require('./bookingPolicy').present(await require('./bookingReference').ensure(booking)) });
}));

module.exports = router;
