import API from './api';

let checkoutScript;
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (!checkoutScript) checkoutScript = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = resolve;
    script.onerror = () => {
      checkoutScript = null;
      script.remove();
      reject(new Error('Could not load Razorpay. Check your connection and retry.'));
    };
    document.head.appendChild(script);
  });
  return checkoutScript;
}
export async function bookingAction(id, action, body = {}) {
  const { data } = await API.post('/bookings/' + encodeURIComponent(id) + '/' + action, body);
  return data;
}
export async function payBooking(b) {
  await loadCheckout();
  const order = await bookingAction(b.id, 'payment-order');
  const result = await new Promise((resolve, reject) => {
    const checkout = new window.Razorpay({
      key: order.key, order_id: order.orderId, amount: order.amount, currency: order.currency,
      name: 'Oraya Beauty', description: order.kind === 'balance' ? 'Appointment balance' : 'Appointment prepayment',
      prefill: { name: b.customer?.name, contact: b.customer?.phone, email: b.customer?.email },
      theme: { color: '#873852' }, handler: resolve,
      modal: { ondismiss: () => reject(new Error('Payment window closed. You can resume from your booking.')) },
    });
    checkout.open();
  });
  const { booking } = await bookingAction(b.id, 'verify-payment', result);
  return booking;
}
export const inr = (paise) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format((paise || 0) / 100);


export function balanceReceipt(b) {
  if (b.status === 'cancelled') {
    const refunds = (b.payments || []).filter((p) => p.refundPaise > 0).map((p) => p.refundStatus);
    if (b.cancellation?.cashRefundStatus) refunds.push(b.cancellation.cashRefundStatus);
    if (refunds.some((status) => ['failed', 'manual_required'].includes(status))) return 'Refund needs attention';
    if (refunds.length) return refunds.every((status) => status === 'processed') ? 'Refund processed' : 'Refund pending';
    return 'Booking cancelled';
  }
  if (b.paidCashPaise > 0) return 'Payment received in cash';
  if (b.payments?.some((p) => p.kind === 'balance' && !p.unapplied)) return 'Payment received online';
  if (['expired', 'awaiting_payment'].includes(b.status)) return 'Prepayment outstanding';
  if (!b.balancePaise) return b.totalPaise === 0 ? 'No payment required' : 'Paid in full at checkout';
  return b.balancePaymentPreference === 'cash' ? 'Awaiting cash payment' : 'Balance outstanding';
}

