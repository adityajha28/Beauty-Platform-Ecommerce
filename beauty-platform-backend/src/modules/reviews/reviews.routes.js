const router = require('express').Router();
const contentController = require('../content/content.controller');

router.post('/', require('../../middleware/auth.middleware').verifyToken, require('../../utils/http').customerOnly, require('../../middleware/rateLimit').reviewLimiter, contentController.submitReview);
router.get('/service/:id', require('../../utils/http').asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ reviews: await require('./reviews.service').approved('service', req.params.id) });
}));
router.get('/product/:id', require('../products/productStore').storefront, require('../../utils/http').asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ reviews: await require('./reviews.service').approved('product', req.params.id) });
}));

module.exports = router;
