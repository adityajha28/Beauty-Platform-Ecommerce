const env = require('../config/env');
const AppError = require('../utils/appError');

function isConfigured() {
  return Boolean(
    env.whatsappAccessToken &&
      env.whatsappPhoneNumberId &&
      !env.otpDevMode
  );
}

function bodyComponent(values) {
  return { type: 'body', parameters: values.map(value => ({ type: 'text', text: String(value) })) };
}

async function sendTemplate(phone, name, values, { copyCode, trackingId } = {}) {
  if (!isConfigured()) throw new AppError('WhatsApp is not configured on the server', 503);
  if (!name || !/^\+\d{10,15}$/.test(phone)) throw new AppError('Invalid message configuration', 400);
  const components = [bodyComponent(values)];
  if (copyCode) components.push({
    type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: copyCode }],
  });
  const response = await fetch(env.whatsappApiUrl.replace(/\/$/, '') + '/' + env.whatsappPhoneNumberId + '/messages', {
    method: 'POST',
    signal: AbortSignal.timeout(env.whatsapp.timeout),
    headers: { Authorization: 'Bearer ' + env.whatsappAccessToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', recipient_type: 'individual', to: phone.slice(1), type: 'template',
      template: { name, language: { code: env.whatsappLanguageCode }, components },
      biz_opaque_callback_data: trackingId,
    }),
  });
  const data = await response.json().catch(() => ({}));
  const messageId = data.messages?.[0]?.id;
  if (!response.ok || !messageId) {
    const error = new AppError('WhatsApp could not accept the message. Please try again later.', 502);
    error.providerCode = data.error?.code || response.status;
    error.retryable = response.status === 429 || Boolean(data.error?.is_transient);
    error.uncertain = response.ok || (response.status >= 500 && !data.error);
    console.error('[WhatsApp] Request failed', error.providerCode);
    throw error;
  }
  return { dev: false, accepted: true, delivered: false, messageId, recipientId: data.contacts?.[0]?.user_id };
}

async function sendOtpViaWhatsApp(phone, otpCode) {
  if (env.otpDevMode) {
    console.log('Development OTP (console only):', otpCode);
    return { dev: true, delivered: false };
  }
  return sendTemplate(phone, env.whatsappOtpTemplateName, [otpCode], { copyCode: otpCode });
}

function getWhatsAppStatus() {
  return {
    configured: isConfigured(),
    devMode: env.otpDevMode,
    templateName: env.whatsappOtpTemplateName,
    templateType: env.whatsappTemplateType,
    languageCode: env.whatsappLanguageCode,
    phoneNumberIdSet: Boolean(env.whatsappPhoneNumberId),
  };
}

module.exports = {
  sendTemplate,
  sendOtpViaWhatsApp,
  isConfigured,
  getWhatsAppStatus,
};
