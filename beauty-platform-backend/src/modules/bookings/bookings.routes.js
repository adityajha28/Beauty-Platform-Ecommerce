const router = require('express').Router();
const controller = require('./bookings.controller');
const { verifyToken } = require('../../middleware/auth.middleware');
const { bookingLimiter } = require('../../middleware/rateLimit');
const { customerOnly } = require('../../utils/http');

router.get('/slots', controller.getSlots);

router.post('/', bookingLimiter, controller.createBooking);
router.post('/custom-package', verifyToken, customerOnly, bookingLimiter, controller.createCustomPackage);

router.get('/user', verifyToken, customerOnly, controller.getUserBookings);
router.post('/checkout', verifyToken, customerOnly, bookingLimiter, controller.checkout);

module.exports = router;
