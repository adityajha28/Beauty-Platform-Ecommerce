const store = require('../../database/store');
const TABLES = require('../../database/tables');
const AppError = require('../../utils/appError');
const defaults = require('./footer.defaults.json');
const offerDefaults = {
  service: { isActive: true, code: 'ORAYA-SVC', discountPercent: 15, maxUses: 3 },
  product: { isActive: true, code: 'ORAYA-PROD', discountPercent: 10, maxUses: 3 },
};
const get = async (settingKey, fallback) => (await store.get(TABLES.PLATFORM_SETTINGS, { settingKey }))?.value ?? fallback;
const save = async (settingKey, value) => {
  await store.put(TABLES.PLATFORM_SETTINGS, { settingKey, value, updatedAt: new Date().toISOString() });
  return value;
};
const bookingChargeKey = 'bookingConvenienceChargePaise';
const getBookingCharge = () => get(bookingChargeKey, 0);

function saveBookingCharge(amountPaise) {
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 0 || !Number.isSafeInteger(amountPaise * 100)) {
    throw new AppError('Enter a non-negative convenience charge in whole paise.', 400);
  }
  return save(bookingChargeKey, amountPaise);
}

// A missing setting and an explicit zero both mean free travel.
function bookingChargeGuard(amountPaise) {
  return {
    TableName: TABLES.PLATFORM_SETTINGS,
    Key: { settingKey: bookingChargeKey },
    ConditionExpression: amountPaise === 0 ? 'attribute_not_exists(settingKey) OR #value = :fee' : '#value = :fee',
    ExpressionAttributeNames: { '#value': 'value' },
    ExpressionAttributeValues: { ':fee': amountPaise },
  };
}
function safeUrl(value, social = false) {
  if (typeof value !== 'string' || value.length > 1000 || /[\s\\\u0000-\u001f\u007f]/.test(value)) return false;
  if (!social && (/^\/(?!\/)/.test(value) || /^mailto:[^@\s:]+@[^@\s:]+\.[^@\s:]+$/i.test(value) || /^tel:\+?[0-9()-]{7,25}$/i.test(value))) return true;
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password; }
  catch { return false; }
}
function validateFooter(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AppError('Footer is required', 400);
  const value = {};
  for (const [key, fallback] of Object.entries(defaults)) {
    const input = body[key] ?? fallback;
    if (Array.isArray(fallback)) {
      if (!Array.isArray(input) || input.length > 12) throw new AppError(`Invalid ${key}`, 400);
      value[key] = input.map((link) => {
        if (!link || typeof link.label !== 'string' || !link.label.trim() || link.label.length > 80 || !safeUrl(link.url, key === 'socialLinks')) throw new AppError(`Invalid ${key} link`, 400);
        return { label: link.label.trim(), url: link.url, isActive: link.isActive !== false,
          ...(key === 'socialLinks' ? { icon: ['instagram', 'facebook', 'whatsapp', 'youtube', 'linkedin', 'x', 'link'].includes(link.icon) ? link.icon : 'link' } : {}) };
      });
    } else if (typeof fallback === 'boolean') {
      if (typeof input !== 'boolean') throw new AppError(`Invalid ${key}`, 400);
      value[key] = input;
    } else {
      if (typeof input !== 'string' || input.length > 1200) throw new AppError(`Invalid ${key}`, 400);
      value[key] = input.trim();
    }
  }
  if (value.logoUrl && (!safeUrl(value.logoUrl) || /^(mailto|tel):/i.test(value.logoUrl) || !value.logoAlt)) throw new AppError('Provide an image URL and alternative text for the logo', 400);
  if (value.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) throw new AppError('Invalid contact email', 400);
  if (value.phone && (!/^\+?[\d\s()-]+$/.test(value.phone) || !/^\d{7,15}$/.test(value.phone.replace(/\D/g, '')))) throw new AppError('Invalid contact phone', 400);
  if (value.ctaEnabled && (!value.ctaTitle || !value.ctaLabel || !safeUrl(value.ctaLink))) throw new AppError('Invalid call to action', 400);
  return value;
}
function validateOffers(body) {
  const offers = {};
  for (const type of ['service', 'product']) {
    const input = body?.[type];
    const rule = input && { ...input, code: typeof input.code === 'string' ? input.code.trim().toUpperCase() : input.code };
    if (!rule || typeof rule.isActive !== 'boolean' || !Number.isInteger(rule.discountPercent) || rule.discountPercent < 1 || rule.discountPercent > 100 || !Number.isInteger(rule.maxUses) || rule.maxUses < 1 || rule.maxUses > 20 || typeof rule.code !== 'string' || !/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(rule.code)) throw new AppError(`Invalid ${type} offer`, 400);
    offers[type] = { isActive: rule.isActive, code: rule.code, discountPercent: rule.discountPercent, maxUses: rule.maxUses };
  }
  if (offers.service.code === offers.product.code) throw new AppError('Use different service and product codes', 400);
  return offers;
}
function offersFrom(value) {
  return Object.fromEntries(['service', 'product'].map((type) => [type, {
    ...offerDefaults[type], ...value?.[type], code: value?.[type]?.code?.trim().toUpperCase() || offerDefaults[type].code,
  }]));
}
module.exports = { get, save, safeUrl, validateFooter, validateOffers,
  getBookingCharge, saveBookingCharge, bookingChargeGuard,
  offersFrom, getFooter: () => get('footer', defaults), getOffers: async () => offersFrom(await get('firstUserOffers', offerDefaults)) };
