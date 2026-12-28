const read = key => process.env['WHATSAPP_' + key]?.trim() || '';
function integer(key, fallback, min, max) {
  const value = Number(read(key) || fallback);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error('Invalid WHATSAPP_' + key);
  return value;
}

const mode = read('MODE') || 'test';
if (!['test', 'production'].includes(mode)) throw new Error('Invalid WHATSAPP_MODE');
const testRecipients = read('TEST_RECIPIENTS').split(',').map(n => n.trim()).filter(Boolean);
const templates = {
  received: read('BOOKING_RECEIVED_TEMPLATE'),
  confirmed: read('BOOKING_CONFIRMED_TEMPLATE'),
  rescheduled: read('BOOKING_RESCHEDULED_TEMPLATE'),
  cancelled: read('BOOKING_CANCELLED_TEMPLATE'),
  completed: read('BOOKING_COMPLETED_TEMPLATE'),
  reminder: read('REMINDER_TEMPLATE'),
  initiated: read('REFUND_INITIATED_TEMPLATE'),
  processed: read('REFUND_PROCESSED_TEMPLATE'),
  issue: read('REFUND_ISSUE_TEMPLATE'),
  offer: read('OFFER_TEMPLATE'),
  service: read('NEW_SERVICE_TEMPLATE'),
};
module.exports = {
  mode, testRecipients, templates,
  testSender: read('TEST_PHONE_NUMBER_ID'),
  account: read('BUSINESS_ACCOUNT_ID'),
  secret: read('APP_SECRET'),
  verifyToken: read('WEBHOOK_VERIFY_TOKEN'),
  booking: read('BOOKING_ENABLED') === 'true',
  reminder: read('REMINDER_ENABLED') === 'true',
  refund: read('REFUND_ENABLED') === 'true',
  marketing: read('MARKETING_ENABLED') === 'true',
  reminderHours: integer('REMINDER_HOURS_BEFORE', 2, 1, 168),
  timeout: integer('REQUEST_TIMEOUT_MS', 10000, 1000, 60000),
  retries: integer('MAX_RETRIES', 3, 0, 10),
  interval: integer('WORKER_INTERVAL_MS', 10000, 1000, 300000),
  batch: integer('MARKETING_BATCH_SIZE', 20, 1, 90),
};
