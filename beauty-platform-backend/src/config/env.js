require('./database');

const required = ['JWT_SECRET', 'JWT_REFRESH_SECRET'];

for (const key of required) {
  if (!process.env[key]) {
    if (process.env.NODE_ENV === 'production') throw new Error(`${key} is required in production`);
    console.warn(`[env] Warning: ${key} is not set. Auth will fail until you configure .env`);
  }
}

const hasWhatsAppCreds =
  Boolean(process.env.WHATSAPP_ACCESS_TOKEN?.trim()) &&
  Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID?.trim());

const otpDevModeExplicit =
  process.env.OTP_DEV_MODE === 'true' || process.env.OTP_DEV_MODE === '1';
const otpDevModeOff =
  process.env.OTP_DEV_MODE === 'false' || process.env.OTP_DEV_MODE === '0';

const otpDevMode = otpDevModeOff
  ? false
  : otpDevModeExplicit
    ? true
    : !hasWhatsAppCreds;

if (process.env.NODE_ENV === 'production') {
  if (required.some((key) => process.env[key].trim().length < 32) || process.env.JWT_SECRET.trim() === process.env.JWT_REFRESH_SECRET.trim()) {
    throw new Error('Use different JWT secrets of at least 32 characters');
  }
  if (otpDevMode || !hasWhatsAppCreds) throw new Error('Configure live WhatsApp OTP and disable OTP_DEV_MODE in production');
  const origins = (process.env.CORS_ORIGINS || '').split(',').map(value => value.trim());
  if (!origins.every(value => URL.canParse(value) && new URL(value).protocol === 'https:' &&
      new URL(value).origin === value && !value.includes('*'))) {
    throw new Error('CORS_ORIGINS must contain exact HTTPS origins without paths or trailing slashes');
  }
}

module.exports = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',

  jwtSecret: process.env.JWT_SECRET,
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET,
  accessTokenExpiry: process.env.ACCESS_TOKEN_EXPIRY || '15m',
  refreshTokenExpiry: process.env.REFRESH_TOKEN_EXPIRY || '7d',

  dynamoEndpoint: require('./database').endpoint,
  dynamoRegion: require('./database').region,

  otpLength: Number(process.env.OTP_LENGTH) || 6,
  otpExpiryMinutes: Number(process.env.OTP_EXPIRY_MINUTES) || 5,
  otpMaxAttempts: Number(process.env.OTP_MAX_ATTEMPTS) || 3,
  otpPepper: process.env.OTP_PEPPER || process.env.JWT_SECRET || 'dev-otp-pepper-change-me',
  otpDevMode,

  whatsappApiUrl: process.env.WHATSAPP_API_URL || 'https://graph.facebook.com/v25.0',
  whatsappPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '',
  whatsappAccessToken: process.env.WHATSAPP_ACCESS_TOKEN?.trim() || '',
  whatsappOtpTemplateName: process.env.WHATSAPP_OTP_TEMPLATE_NAME || 'oraya_login_otp',
  whatsappTemplateType: process.env.WHATSAPP_TEMPLATE_TYPE || 'authentication',
  whatsappLanguageCode: process.env.WHATSAPP_LANGUAGE_CODE || 'en_IN',
  whatsapp: require('./whatsapp'),

  adminSeedEmail: process.env.ADMIN_SEED_EMAIL || 'admin@orayabeauty.in',
  adminSeedPassword: process.env.ADMIN_SEED_PASSWORD || '',
};
