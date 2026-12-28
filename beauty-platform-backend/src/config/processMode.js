// Validate server requirements separately so schema and seed scripts stay independent.
module.exports = function processMode(env, vars = process.env) {
  const mode = vars.PROCESS_MODE || 'combined';
  if (!['api', 'worker', 'combined'].includes(mode)) {
    throw new Error('PROCESS_MODE must be api, worker or combined');
  }
  const api = mode !== 'worker';
  const refund = mode !== 'api' && vars.BOOKING_REFUND_WORKER !== 'false' &&
    Boolean(vars.RAZORPAY_KEY_ID?.trim() && vars.RAZORPAY_KEY_SECRET?.trim());
  const wa = env.whatsapp;
  const messaging = Boolean(wa.booking || wa.reminder || wa.marketing || wa.refund);
  const notifications = mode !== 'api' && messaging && !env.otpDevMode &&
    Boolean(env.whatsappPhoneNumberId && env.whatsappAccessToken);
  if (!api && !refund && !notifications) throw new Error('No workers enabled for PROCESS_MODE=worker');

  if (env.nodeEnv === 'production') {
    if (api) {
      if (vars.PORT && (!Number.isInteger(+vars.PORT) || +vars.PORT < 1 || +vars.PORT > 65535)) {
        throw new Error('Invalid PORT');
      }
      const url = vars.S3_PUBLIC_BASE_URL;
      if ((vars.MEDIA_STORAGE || 's3') !== 's3' || !vars.S3_BUCKET?.trim() ||
          !URL.canParse(url) || new URL(url).protocol !== 'https:' ||
          new URL(url).origin !== url.replace(/\/$/, '')) {
        throw new Error('Configure S3_BUCKET and an HTTPS S3_PUBLIC_BASE_URL without a media path');
      }
      if (!vars.RAZORPAY_KEY_ID?.trim() || !vars.RAZORPAY_KEY_SECRET?.trim() || !vars.RAZORPAY_WEBHOOK_SECRET?.trim()) {
        throw new Error('Configure Razorpay key ID, key secret and webhook secret for service payments');
      }
    }
    if (api && messaging && (!wa.account || !wa.secret || !wa.verifyToken)) {
      throw new Error('Configure WhatsApp business account, app secret and webhook verify token for notifications');
    }
    if (messaging && (wa.mode === 'test') !== (wa.testSender === env.whatsappPhoneNumberId)) {
      throw new Error('WhatsApp notification sender does not match WHATSAPP_MODE');
    }
  }
  return { api, refund, notifications };
};
