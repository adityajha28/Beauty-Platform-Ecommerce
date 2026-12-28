const { randomUUID } = require('node:crypto');
const { TransactWriteCommand } = require('@aws-sdk/lib-dynamodb');
const client = require('../../config/dynamoDoc');
const store = require('../../database/store');
const TABLES = require('../../database/tables');
const settings = require('../settings/settings.service');
const { getCustomerById, listCustomers } = require('../users/users.service');
const products = require('../products/products.repository');
const services = require('../services/services.service');
const content = require('../content/content.repository');
const AppError = require('../../utils/appError');
const money = (amount) => Math.round(amount * 100) / 100;
const byUser = (userId) => ({ IndexName: 'userId-index', KeyConditionExpression: 'userId = :uid', ExpressionAttributeValues: { ':uid': userId } });
const tableFor = (type) => type === 'service' ? TABLES.BOOKINGS : TABLES.ORDERS;

async function activity(userId, type) {
  const settingKey = `activity:${userId}:${type}`;
  const record = await store.get(TABLES.PLATFORM_SETTINGS, { settingKey });
  let count = record?.value;
  if (count === undefined) {
    const [history, user] = await Promise.all([store.list(tableFor(type), byUser(userId)), store.get(TABLES.USERS, { userId })]);
    const legacy = user?.[type === 'service' ? 'serviceCheckoutCount' : 'productCheckoutCount'];
    count = Math.max(history.filter((item) => !item.prepaymentPlan || item.submittedAt || item.confirmedAt).length, Number.isInteger(legacy) ? legacy : 0);
  }
  return { settingKey, record, count };
}
async function offerEntries(userId, knownActivity, types = ['service', 'product']) {
  const [ruleRecord, promotions] = await Promise.all([
    store.get(TABLES.PLATFORM_SETTINGS, { settingKey: 'firstUserOffers' }), content.list('offers', { activeOnly: true }),
  ]);
  const rules = settings.offersFrom(ruleRecord?.value);
  const welcome = await Promise.all(types.map(async (type) => {
    const { count: used } = knownActivity?.type === type ? knownActivity : await activity(userId, type);
    return { ...rules[type], id: `welcome-${type}`, kind: 'welcome', type, used,
      remaining: Math.max(0, rules[type].maxUses - used),
      nextCode: rules[type].isActive && used < rules[type].maxUses ? rules[type].code : null,
      label: `First ${rules[type].maxUses} ${type === 'service' ? 'service bookings' : 'product orders'}`,
      link: type === 'service' ? '/services' : '/products',
      guard: { TableName: TABLES.PLATFORM_SETTINGS, Key: { settingKey: 'firstUserOffers' },
        ConditionExpression: ruleRecord ? '#value = :rules' : 'attribute_not_exists(settingKey)',
        ...(ruleRecord ? { ExpressionAttributeNames: { '#value': 'value' }, ExpressionAttributeValues: { ':rules': ruleRecord.value } } : {}) },
    };
  }));
  const promotional = promotions.map((item) => {
    const type = /^\/products(?:\?|$)/.test(item.link) ? 'product' : 'service';
    const code = typeof item.code === 'string' ? item.code.trim().toUpperCase() : '';
    const percent = Number(item.discountPercent);
    const redeemable = /^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code) && percent > 0 && percent <= 100;
    // Check the exact eligibility fields read here again inside the checkout transaction.
    const names = {}, values = {}, conditions = ['attribute_exists(id)'];
    ['code', 'discountPercent', 'link', 'isActive'].forEach((field, index) => {
      names[`#f${index}`] = field;
      if (item[field] === undefined) conditions.push(`attribute_not_exists(#f${index})`);
      else { values[`:v${index}`] = item[field]; conditions.push(`#f${index} = :v${index}`); }
    });
    return { id: `promotion-${item.id}`, kind: 'promotion', type, isActive: true,
      label: item.title, description: item.description || '', image: item.image || '', link: item.link || '/services',
      code, discountPercent: redeemable ? percent : null, nextCode: redeemable ? code : null,
      guard: { TableName: TABLES.CONTENT_ITEMS, Key: { collection: 'offers', id: item.id },
        ConditionExpression: conditions.join(' AND '), ExpressionAttributeNames: names,
        ...(Object.keys(values).length ? { ExpressionAttributeValues: values } : {}) },
    };
  });
  return [...welcome, ...promotional.filter(offer => types.includes(offer.type))];
}
async function coupons(userId, types) {
  return (await offerEntries(userId, undefined, types)).map(({ guard, ...offer }) => offer);
}
async function resolveDiscount(userId, type, code, subtotal, knownActivity) {
  if (!['service', 'product'].includes(type) || !Number.isFinite(subtotal) || subtotal <= 0) throw new AppError('Invalid coupon type or subtotal', 400);
  const matches = (await offerEntries(userId, knownActivity, [type])).filter((offer) => offer.code === String(code || '').trim().toUpperCase());
  if (matches.length !== 1 || !matches[0].nextCode) throw new AppError('Offer is invalid, paused, ambiguous or no longer eligible for this checkout.', 400);
  const rule = matches[0];
  return { guard: rule.guard, quote: { valid: true, code: rule.code, subtotal, type, offerId: rule.id,
    isFirstUserOffer: rule.kind === 'welcome', discountPercent: rule.discountPercent,
    maxUses: rule.maxUses, discountAmount: money(subtotal * rule.discountPercent / 100), message: `${rule.discountPercent}% off applied!` } };
}
async function discountFor(userId, type, code, subtotal) {
  return (await resolveDiscount(userId, type, code, subtotal)).quote;
}
async function customer(userId) {
  const user = await getCustomerById(userId);
  if (!user) throw new AppError('Customer not found', 404);
  return user;
}
function enrich(record, user) {
  const address = record.address || user?.addresses?.find((a) => a.isDefault) || user?.addresses?.[0] || null;
  return { ...record, customer: { name: user?.name || '', phone: user?.phone || '', email: user?.email || '', ...record.customer, customerReference: user?.customerReference },
    fulfillment: { address, addressSource: record.address ? 'checkout' : address ? 'profile' : 'missing',
      needsConfirmation: !record.address || !address?.line1 || !address?.city || !address?.state || !/^\d{6}$/.test(address?.pincode || ''), recipientName: address?.recipientName || record.customer?.name || user?.name || '',
      phone: address?.phone || record.customer?.phone || user?.phone || '', alternatePhone: address?.alternatePhone || '' } };
}
async function enrichedList(table) {
  const [records, users] = await Promise.all([store.list(table), listCustomers()]);
  const map = new Map(users.map(user => [user.userId, user]));
  const referenced = table === TABLES.BOOKINGS ? await Promise.all(records.map(require('../bookings/bookingReference').ensure)) : records;
  return referenced.filter(Boolean).map((record) => enrich(record, map.get(record.userId))).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
async function checkout(type, body, userId, extras = {}) {
  if (type === 'product') await require('../products/productStore').requireStore({ ordering: true });
  if (type === 'service' && body.paymentMethod !== 'RAZORPAY') throw new AppError('Service bookings require online prepayment', 400);
  if (type === 'product' && body.paymentMethod !== 'COD') throw new AppError('Online payments are not configured. Please select cash payment.', 503);
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 40) throw new AppError('Provide 1–40 cart items', 400);
  const id = body.id || `${type === 'service' ? 'bkg' : 'ord'}_${randomUUID()}`;
  if (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id)) throw new AppError('Invalid checkout ID', 400);
  const table = tableFor(type);
  const existing = await store.get(table, { id });
  if (existing) {
    if (existing.userId !== userId) throw new AppError('Checkout ID already exists', 409);
    return type === 'service' ? require('../bookings/bookingReference').ensure(require('../bookings/bookingPolicy').sameCheckout(existing, body)) : existing;
  }
  const chargePaise = type === 'service' ? await settings.getBookingCharge() : 0;
  const user = await customer(userId);
  // Use a saved address owned by this account, never an arbitrary client snapshot.
  const address = user.addresses.find((entry) => entry.id === body.address?.id);
  if (!address) throw new AppError('Select a saved address for this account', 400);
  const cartLines = new Map();
  for (const item of body.items) {
    if (!item || typeof item.id !== 'string' || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 100) throw new AppError('Invalid item or quantity', 400);
    const packageIds = type === 'service' && (item.id === 'special-pkg' || item.id.startsWith('special-pkg:')) ? item.packageServiceIds : undefined;
    const existingLine = cartLines.get(item.id);
    if (existingLine && JSON.stringify(existingLine.packageServiceIds) !== JSON.stringify(packageIds)) {
      throw new AppError('Cart contains conflicting package selections. Rebuild the package and try again.', 400);
    }
    const quantity = (existingLine?.quantity || 0) + item.quantity;
    if (quantity > 100) throw new AppError('Maximum quantity is 100 per item.', 400);
    cartLines.set(item.id, { id: item.id, quantity, ...(packageIds !== undefined ? { packageServiceIds: packageIds } : {}) });
  }
  const items = [];
  let subtotal = 0;
  const stockWrites = [];
  if (type === 'product') {
    for (const { id: productId, quantity } of cartLines.values()) {
      const product = await products.getProductById(productId);
      if (!product || product.isActive === false || product.isAvailable === false || !Number.isFinite(product.price) || product.price < 0 || !Number.isInteger(product.stock) || product.stock < quantity) throw new AppError('Product unavailable or insufficient stock', 409);
      items.push({ id: productId, name: product.name, price: product.price, quantity, image: product.image || '' });
      subtotal += product.price * quantity;
      stockWrites.push({ Update: { TableName: TABLES.PRODUCTS, Key: { id: productId },
        UpdateExpression: 'SET stock = stock - :qty',
        ConditionExpression: 'stock >= :qty AND price = :price AND (attribute_not_exists(isActive) OR isActive = :active) AND (attribute_not_exists(isAvailable) OR isAvailable = :active)',
        ExpressionAttributeValues: { ':qty': quantity, ':price': product.price, ':active': true } } });
    }
  } else {
    if (body.expectedChargePaise !== undefined && body.expectedChargePaise !== chargePaise) {
      throw new AppError('The convenience charge changed. Review the updated total before paying.', 409);
    }
    stockWrites.push({ ConditionCheck: settings.bookingChargeGuard(chargePaise) });
    const resolved = await services.resolveServicesFromCartItems([...cartLines.values()]);
    items.push(...resolved.resolved); subtotal = resolved.subtotal;
    if (resolved.packageSettings) {
      const { raw, categoryId } = resolved.packageSettings;
      stockWrites.push({ ConditionCheck: {
        TableName: TABLES.PLATFORM_SETTINGS, Key: { settingKey: 'customPackage' },
        ConditionExpression: '#value = :settings',
        ExpressionAttributeNames: { '#value': 'value' },
        ExpressionAttributeValues: { ':settings': raw },
      } }, { ConditionCheck: {
        TableName: TABLES.SERVICE_CATEGORIES, Key: { id: categoryId },
        ConditionExpression: 'attribute_exists(id) AND (attribute_not_exists(isActive) OR isActive = :yes)',
        ExpressionAttributeValues: { ':yes': true },
      } });
    }
    const ids = new Set(items.flatMap((item) => item.packageServiceIds || [item.id]));
    for (const id of ids) stockWrites.push({ ConditionCheck: {
      TableName: TABLES.SERVICES, Key: { id },
      ConditionExpression: 'attribute_exists(id) AND (attribute_not_exists(isActive) OR isActive = :yes) AND (attribute_not_exists(isAvailable) OR isAvailable = :yes)',
      ExpressionAttributeValues: { ':yes': true },
    } });
  }
  subtotal = money(subtotal);
  const activityState = await activity(userId, type);
  const appliedOffer = body.couponCode ? await resolveDiscount(userId, type, body.couponCode, subtotal, { ...activityState, type }) : null;
  const discount = appliedOffer?.quote.discountAmount || 0;
  const deliveryFee = type === 'product' && subtotal < 499 ? 49 : 0;
  const total = money(subtotal - discount + deliveryFee + chargePaise / 100);
  const now = new Date().toISOString();
  const record = { id, userId, type, items, subtotal, discount, deliveryFee, total, amount: total,
    ...(type === 'service' ? {
      serviceName: items.length === 1 ? items[0].name : 'Service booking',
      convenienceChargePaise: chargePaise,
    } : {}),
    ...(body.couponCode ? { couponCode: body.couponCode.trim().toUpperCase() } : {}),
    paymentMethod: 'COD', paymentStatus: 'pending_cod', status: 'pending',
    address, customer: { name: user.name, phone: user.phone, email: user.email },
    ...extras, createdAt: now, updatedAt: now };
  if (type === 'service') {
    const policy = require('../bookings/bookingPolicy');
    const totalPaise = Math.round(total * 100);
    if (!Number.isSafeInteger(totalPaise * 100)) throw new AppError('This booking amount is too large.', 400);
    const advancePaise = policy.deposit(totalPaise, body.prepayPercent);
    if (body.expectedTotalPaise !== undefined && body.expectedTotalPaise !== totalPaise) throw new AppError('The booking price changed. Refresh the cart and review the new total.', 409);
    if (totalPaise && (advancePaise < 100 || (totalPaise > advancePaise && totalPaise - advancePaise < 100))) throw new AppError('Each online instalment must be at least ₹1. Choose another percentage or pay in full.', 400);
    if (totalPaise) require('../bookings/razorpay').credentials();
    Object.assign(record, { prepaymentPlan: true, version: 1, checkoutFingerprint: policy.checkoutFingerprint(body), paymentMethod: 'RAZORPAY', totalPaise, advancePaise,
      paidOnlinePaise: 0, paidCashPaise: 0, payments: [], balancePaise: totalPaise,
      paymentStatus: totalPaise ? 'unpaid' : 'completed', status: totalPaise ? 'awaiting_payment' : 'awaiting_approval',
      ...(totalPaise ? { holdUntil: Math.min(Date.now() + 10 * 60 * 1000, policy.appointment(extras.date, extras.slot) - policy.HOUR) } : { submittedAt: now }),
      ...(appliedOffer?.quote.isFirstUserOffer ? { welcomeLimit: appliedOffer.quote.maxUses } : {}) });
    record.bookingReference = await require('../bookings/bookingReference').allocate(now);
    record.whatsappUpdates = body.whatsappUpdates === true;
  }
  const counterWrite = { Put: { TableName: TABLES.PLATFORM_SETTINGS,
    Item: { settingKey: activityState.settingKey, value: activityState.count + 1 },
    ConditionExpression: activityState.record ? '#value = :old' : 'attribute_not_exists(settingKey)',
    ...(activityState.record ? { ExpressionAttributeNames: { '#value': 'value' }, ExpressionAttributeValues: { ':old': activityState.count } } : {}) } };
  const writes = [{ Put: { TableName: table, Item: record, ConditionExpression: 'attribute_not_exists(id)' } }, ...(!record.holdUntil ? [counterWrite] : []), ...stockWrites];
  if (type === 'service') writes.push(...require('../whatsapp/events').bookingWrites(null, record));
  if (appliedOffer) writes.push({ ConditionCheck: appliedOffer.guard });
  // Reject a checkout if the store was hidden or paused while prices were being calculated.
  if (type === 'product') writes.push({ ConditionCheck: {
    TableName: TABLES.PLATFORM_SETTINGS, Key: { settingKey: 'operations' },
    ConditionExpression: '#v.productStoreEnabled = :on AND #v.productsOpen = :on',
    ExpressionAttributeNames: { '#v': 'value' }, ExpressionAttributeValues: { ':on': true },
  } });
  if (type === 'service') writes.push(require('../bookings/bookingPolicy').slotLock(extras.date, extras.slot, id, record.holdUntil));
  if (!record.holdUntil) writes.push({ Put: { TableName: TABLES.NOTIFICATIONS, Item: { id: `ntf_${randomUUID()}`, type: type === 'service' ? 'booking' : 'order', title: type === 'service' ? 'New service booking' : 'New product order', message: `${user.name} - INR ${total}`, payload: { id, bookingReference: record.bookingReference }, read: false, createdAt: now } } });
  if (writes.length > 100) throw new AppError('Too many distinct services in this checkout. Please split your booking.', 400);
  try { await client.send(new TransactWriteCommand({ TransactItems: writes })); }
  catch (err) {
    if (err.name !== 'TransactionCanceledException') throw err;
    const saved = await store.get(table, { id });
    if (saved?.userId === userId) return type === 'service' ? require('../bookings/bookingReference').ensure(require('../bookings/bookingPolicy').sameCheckout(saved, body)) : saved;
    throw new AppError('Checkout changed or slot/stock unavailable. Refresh and retry.', 409);
  }
  return record;
}
module.exports = { activity, coupons, discountFor, checkout, customer, enrich, enrichedList, byUser };
