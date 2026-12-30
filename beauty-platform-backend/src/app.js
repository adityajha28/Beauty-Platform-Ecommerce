const express = require('express');
const cors = require('cors');

const authRoutes = require('./modules/auth/auth.routes');
const adminRoutes = require('./modules/admin/admin.routes');
const servicesRoutes = require('./modules/services/services.routes');
const cmsRoutes = require('./modules/services/cms.routes');
const bookingsRoutes = require('./modules/bookings/bookings.routes');
const productsRoutes = require('./modules/products/products.routes');
const reviewsRoutes = require('./modules/reviews/reviews.routes');
const errorMiddleware = require('./middleware/error.middleware');
const { getWhatsAppStatus } = require('./services/whatsapp.service');

const app = express();
const env = require('./config/env');
const settingsRoutes = require('./modules/settings/settings.routes');

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'no-referrer');
  next();
});
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY === '1' ? 1 : process.env.TRUST_PROXY);
const origins = (process.env.CORS_ORIGINS || 'http://localhost:3000').split(',').map((value) => value.trim());
app.use(cors({ origin: origins }));
app.post('/api/payments/razorpay/webhook', express.raw({ type: 'application/json' }), require('./utils/http').asyncRoute(async (req, res) => {
  const gateway = require('./modules/bookings/razorpay');
  if (!Buffer.isBuffer(req.body) || !gateway.validSignature(req.body, req.get('x-razorpay-signature'), process.env.RAZORPAY_WEBHOOK_SECRET)) {
    return res.status(400).json({ message: 'Invalid webhook signature' });
  }
  const event = JSON.parse(req.body.toString('utf8'));
  if (event.event === 'payment.captured') await require('./modules/bookings/bookingLifecycle').capture(event.payload?.payment?.entity);
  res.sendStatus(200);
}));
app.use('/api/webhooks/whatsapp', require('./modules/whatsapp/webhook'));
app.use(express.json());
const media = require('./modules/media/media.routes');
app.use('/api/admin', media.router);
if ((process.env.MEDIA_STORAGE || (process.env.S3_BUCKET ? 's3' : 'local')) === 's3') {
  app.get('/media/:name', require('./modules/media/catalogImage').catalogImage());
} else {
  app.use('/media', express.static(media.directory, { dotfiles: 'deny', setHeaders: (res) => res.set('X-Content-Type-Options', 'nosniff') }));
}

app.get('/', (req, res) => {
  res.send('API is running...');
});

app.get('/api/health', (req, res) => {
  const whatsapp = getWhatsAppStatus();
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    auth: {
      whatsappOtp: whatsapp.configured ? 'configured' : whatsapp.devMode ? 'dev_console' : 'not_configured',
    },
  });
});

app.get('/api/ready', require('./services/readiness'));

app.use('/api/auth', authRoutes);
app.use('/api/users', require('./modules/users/users.routes'));
app.use('/api/availability', require('./modules/availability/availability.routes'));
app.use('/api/cms', settingsRoutes.publicRouter);
app.use('/api/admin', settingsRoutes.adminRouter);
app.use('/api', (req, res, next) => /^\/(orders|coupons|payments|refunds)(\/|$)/.test(req.path)
  ? require('./modules/commerce/commerce.routes')(req, res, next) : next());
app.use('/api/admin', adminRoutes);
app.use('/api/services', servicesRoutes);
app.use('/api/cms', cmsRoutes);
app.use('/api/bookings', bookingsRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/reviews', reviewsRoutes);

app.use((req, res) => res.status(404).json({ message: 'Route not found' }));
app.use(errorMiddleware);

module.exports = app;
