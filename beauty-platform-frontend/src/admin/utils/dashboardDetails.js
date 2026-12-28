import { balanceReceipt } from '../../services/bookingPayment';

export const fullAddress = (address) => typeof address === 'string' ? address : address ?
  [address.line1, address.line2, address.landmark && `Landmark: ${address.landmark}`, address.city, address.state, address.pincode].filter(Boolean).join(', ') : '';

export const mapUrl = (address) => fullAddress(address) ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress(address))}` : '';
export const itemSummary = (record) => record.items?.length ? record.items.map((item) => {
  const names = item.selectedServices?.map((service) => service.name || service).join(', ');
  return `${item.name || item.id}${names ? ` [${names}]` : ''} x ${item.quantity || 1}`;
}).join('; ') : record.serviceName || '';
export const fulfillmentOf = (record) => record.fulfillment || {
  address: record.address, recipientName: record.address?.recipientName || record.customer?.name,
  phone: record.address?.phone || record.customer?.phone, alternatePhone: record.address?.alternatePhone,
  addressSource: record.address ? 'checkout' : 'missing', needsConfirmation: !record.address,
};

const column = (label, value, text = false) => ({ label, value, text });
const addressColumns = (getAddress) => [
  column('Address label', (row) => getAddress(row)?.label),
  column('Full address', (row) => fullAddress(getAddress(row))),
  ...[['House / flat / building', 'line1'], ['Street / area', 'line2'], ['Landmark', 'landmark'], ['City', 'city'], ['State', 'state'], ['Pincode', 'pincode'], ['Directions / access instructions', 'instructions']]
    .map(([label, key]) => column(label, (row) => getAddress(row)?.[key], key === 'pincode')),
  column('Map search link', (row) => mapUrl(getAddress(row))),
];

export const userRows = (users) => users.flatMap((user) => (user.addresses?.length ? user.addresses : [null]).map((address) => ({ ...user, address })));
export const userReference = user => user.customerReference || user.userId || user.id;
export const userColumns = [
  column('User ID', userReference), column('Full name', (row) => row.name),
  column('Account phone', (row) => row.phone, true), column('Email', (row) => row.email),
  column('Registered at', (row) => row.createdAt), column('Updated at', (row) => row.updatedAt),
  column('Product orders', (row) => row.orderCount), column('Service bookings', (row) => row.bookingCount),
  column('Recipient', (row) => row.address?.recipientName || row.name),
  column('Contact number', (row) => row.address?.phone || row.phone, true),
  column('Alternate contact number', (row) => row.address?.alternatePhone, true),
  column('Default address', (row) => row.address ? row.address.isDefault ? 'Yes' : 'No' : ''),
  ...addressColumns((row) => row.address),
];

export const transactionColumns = (type) => [
  column(type === 'booking' ? 'Booking reference' : 'Order ID', (row) => type === 'booking' ? row.bookingReference || row.id : row.id), column('User ID', (row) => row.customer?.customerReference || row.userId),
  column('Created at', (row) => row.createdAt), column('Customer name', (row) => row.customer?.name),
  column('Account phone', (row) => row.customer?.phone, true), column('Email', (row) => row.customer?.email),
  column('Recipient / person to contact', (row) => fulfillmentOf(row).recipientName),
  column('Contact number', (row) => fulfillmentOf(row).phone, true),
  column('Alternate contact number', (row) => fulfillmentOf(row).alternatePhone, true),
  ...addressColumns((row) => fulfillmentOf(row).address),
  column('Address source', (row) => fulfillmentOf(row).addressSource),
  column('Confirm address before dispatch', (row) => fulfillmentOf(row).needsConfirmation ? 'Yes' : 'No'),
  column('Items / services and quantities', itemSummary),
  ...(type === 'booking' ? [column('Appointment date', (row) => row.date || row.bookingDate), column('Time slot', (row) => row.slot)] : []),
  column('Subtotal (INR)', (row) => row.subtotal), column('Discount (INR)', (row) => row.discount),
  type === 'booking'
    ? column('Convenience charge (INR)', (row) => (row.convenienceChargePaise ?? 0) / 100)
    : column('Delivery fee (INR)', (row) => row.deliveryFee || 0),
  column('Total (INR)', (row) => row.total ?? row.amount),
  column('Payment method', (row) => row.paymentMethod), column('Payment status', (row) => row.prepaymentPlan ? balanceReceipt(row) : row.paymentStatus),
  ...(type === 'booking' ? [['Online paid (INR)', 'paidOnlinePaise'], ['Cash received (INR)', 'paidCashPaise'], ['Balance (INR)', 'balancePaise']].map(([label, field]) => column(label, (row) => row[field] === undefined ? '' : row.status === 'expired' && field === 'balancePaise' ? 0 : row[field] / 100)) : []),
  column('Payment reference', (row) => row.payments?.map((payment) => payment.id).join(', ') || row.paymentId), column('Status', (row) => row.status), column('Notes', (row) => row.notes),
  ...(type === 'booking' ? [
    column('Cancelled by', row => row.cancellation?.actorRole),
    column('Cancellation reason', row => row.cancellation?.reason),
    column('Cancellation fee (INR)', row => row.cancellation?.cancellationFeePaise == null ? '' : row.cancellation.cancellationFeePaise / 100),
    column('Total refund (INR)', row => row.cancellation ? (row.cancellation.refundPaise + (row.cancellation.cashRefundPaise || 0)) / 100 : ''),
  ] : []),
];
