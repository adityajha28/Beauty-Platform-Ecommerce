const { createHmac, timingSafeEqual } = require('node:crypto');
const AppError = require('../../utils/appError');

function credentials() {
  const key = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key || !secret) throw new AppError('Service payments are unavailable. Configure Razorpay on the server.', 503);
  return { key, secret };
}
function validSignature(payload, signature, secret) {
  if (!secret || typeof signature !== 'string' || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(payload).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
async function request(path, body, headers = {}) {
  const { key, secret } = credentials();
  const res = await fetch('https://api.razorpay.com/v1' + path, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(10000),
    headers: { Authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64'), 'Content-Type': 'application/json', ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new AppError('Razorpay could not complete the request (' + res.status + '). Retry or check the payment dashboard.', 502);
  return res.json();
}
module.exports = { credentials, validSignature, request };

