const { test } = require('node:test');
const assert = require('node:assert/strict');

test('DynamoDB checkout, profiles, coupon limits, booking locks and token rotation', { skip: process.env.RUN_DYNAMODB_TESTS !== 'true', timeout: 180000 }, async () => {
  process.env.NODE_ENV = 'test';
  Object.assign(process.env, {
    WHATSAPP_MODE: 'test', WHATSAPP_PHONE_NUMBER_ID: 'fixture', WHATSAPP_TEST_PHONE_NUMBER_ID: 'fixture',
    WHATSAPP_ACCESS_TOKEN: 'fixture', WHATSAPP_TEST_RECIPIENTS: '', WHATSAPP_BUSINESS_ACCOUNT_ID: 'account',
    WHATSAPP_APP_SECRET: 'test-webhook', WHATSAPP_LANGUAGE_CODE: 'en_IN', OTP_DEV_MODE: 'false',
    WHATSAPP_BOOKING_ENABLED: 'true', WHATSAPP_REFUND_ENABLED: 'true', WHATSAPP_MARKETING_ENABLED: 'true',
    WHATSAPP_REMINDER_ENABLED: 'true', WHATSAPP_REMINDER_HOURS_BEFORE: '2',
    WHATSAPP_BOOKING_CONFIRMED_TEMPLATE: 'confirmed', WHATSAPP_BOOKING_RESCHEDULED_TEMPLATE: 'rescheduled',
    WHATSAPP_OFFER_TEMPLATE: 'offer', WHATSAPP_REFUND_PROCESSED_TEMPLATE: 'processed',
    WHATSAPP_OTP_TEMPLATE_NAME: 'authentication', WHATSAPP_NEW_SERVICE_TEMPLATE: 'service',
    WHATSAPP_BOOKING_RECEIVED_TEMPLATE: 'received', WHATSAPP_BOOKING_CANCELLED_TEMPLATE: 'cancelled',
    WHATSAPP_BOOKING_COMPLETED_TEMPLATE: 'completed', WHATSAPP_REMINDER_TEMPLATE: 'reminder',
    WHATSAPP_REFUND_INITIATED_TEMPLATE: 'initiated', WHATSAPP_REFUND_ISSUE_TEMPLATE: 'issue',
  });
  process.env.RAZORPAY_KEY_ID = 'rzp_test_fixture';
  process.env.RAZORPAY_KEY_SECRET = 'fixture-secret';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'fixture-webhook-secret';
  process.env.DYNAMODB_ENDPOINT = 'http://localhost:8000';
  process.env.DYNAMODB_REGION = 'local';
  process.env.DYNAMODB_TABLE_PREFIX = `restore_test_${Date.now()}_`;
  process.env.JWT_SECRET = 'integration-access-secret-'.repeat(3);
  process.env.JWT_REFRESH_SECRET = 'integration-refresh-secret-'.repeat(3);
  const { tableDefinitions, main } = require('../scripts/setup-database');
  const client = require('../src/config/dynamoClient');
  const { DeleteTableCommand } = require('@aws-sdk/client-dynamodb');
  const store = require('../src/database/store');
  const TABLES = require('../src/database/tables');
  const commerce = require('../src/modules/commerce/commerce.service');
  const bookings = require('../src/modules/bookings/bookings.service');
  const auth = require('../src/modules/auth/auth.service');
  const jwt = require('jsonwebtoken');
  const app = require('../src/app');
  let server;
  try {
    await main();
    // A second setup checks that reruns preserve existing schemas/data.
    await main();
    await store.put(TABLES.USERS, { userId: 'customer-1', role: 'customer', name: 'Test Customer', phone: '+919999001234', updatedAt: 'initial', addresses: [{ id: 'home', line1: 'Flat 302', city: 'Nagpur', state: 'Maharashtra', pincode: '440001', recipientName: 'Recipient', alternatePhone: '+919999001235', instructions: 'East gate' }] });
    await store.put(TABLES.PRODUCTS, { id: 'product-1', name: 'Serum', price: 100, stock: 10, isActive: true });
    await store.put(TABLES.SERVICES, { id: 'service-1', name: 'Facial', price: 500, duration: 45, isActive: true });
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    assert.equal((await fetch(base + '/ready')).status, 200);
    const token = jwt.sign({ userId: 'customer-1', role: 'customer', userType: 'customer' }, process.env.JWT_SECRET);
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const { getCustomerById } = require('../src/modules/users/users.service');
    const legacyReads = await Promise.all(Array.from({ length: 4 }, () => getCustomerById('customer-1')));
    const reference = legacyReads[0].customerReference;
    assert.match(reference, /^USR-[A-HJ-NP-Z2-9]{8}$/);
    assert.ok(legacyReads.every(user => user.customerReference === reference && user.updatedAt === 'initial'));
    const { hashOtp, otpExpiresAtMs } = require('../src/utils/otp');
    const signupPhone = '+919999001236';
    const originalFetch = global.fetch;
    try {
      global.fetch = async () => Response.json({ messages: [{ id: 'mock-otp' }] });
      await auth.sendOtpService(signupPhone, 'signup');
      const saved = await store.get(TABLES.OTPS, { phone: signupPhone });
      assert.ok(saved.expiresAt > Date.now());
      assert.equal(saved.ttl, Math.floor(saved.expiresAt / 1000));
    } finally {
      global.fetch = originalFetch;
    }
    await store.put(TABLES.OTPS, { phone: signupPhone, otpHash: hashOtp('123456', signupPhone), expiresAt: otpExpiresAtMs(), mode: 'signup' });
    const signup = await auth.verifyOtpService(signupPhone, '123456');
    assert.match(signup.user.customerReference, /^USR-[A-HJ-NP-Z2-9]{8}$/);
    assert.notEqual(signup.user.customerReference, reference);
    const registered = await auth.registerCustomerService(signup.user.userId, 'New Customer', '');
    assert.equal(registered.user.customerReference, signup.user.customerReference);
    const response = await fetch(`${base}/users/me`, { headers });
    assert.equal((await response.json()).user.addresses[0].instructions, 'East gate');
    const saved = await fetch(`${base}/users/addresses`, { method: 'POST', headers, body: JSON.stringify({ id: 'office', line1: 'Office 9', city: 'Nagpur', state: 'Maharashtra', pincode: '440001', isDefault: true }) });
    assert.equal(saved.status, 200);
    const payload = { id: 'order-1', items: [{ id: 'product-1', quantity: 2, price: 1 }], paymentMethod: 'COD', paymentStatus: 'completed', total: 1, discount: 9999, address: { id: 'home' }, couponCode: 'ORAYA-PROD' };
    const adminToken = jwt.sign({ userId: 'admin-fixture', role: 'admin', userType: 'admin' }, process.env.JWT_SECRET);
    const adminHeaders = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };
    const updateOps = (patch, auth = adminHeaders) => fetch(base + '/admin/operations', {
      method: 'PUT', headers: auth, body: JSON.stringify(patch),
    });
    const readOps = async () => (await (await fetch(base + '/cms/operations')).json()).operations;
    assert.equal((await readOps()).productStoreEnabled, false);
    await store.put(TABLES.PLATFORM_SETTINGS, { settingKey: 'operations', value: { servicesOpen: true, productsOpen: true } });
    assert.equal((await readOps()).productStoreEnabled, false);
    assert.equal((await updateOps({ productStoreEnabled: true }, headers)).status, 403);
    assert.equal((await updateOps({ productStoreEnabled: 'true' })).status, 400);
    for (const path of ['/products', '/products/search?q=test', '/products/categories', '/cms/products', '/cms/product-categories']) {
      assert.equal((await fetch(base + path)).status, 403);
    }
    for (const [path, body] of [['/orders', payload], ['/payments/create', { method: 'COD' }], ['/coupons/validate', { type: 'product' }]]) {
      assert.equal((await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) })).status, 403);
    }
    assert.equal((await fetch(base + '/admin/products', { headers: adminHeaders })).status, 200);
    assert.equal((await store.get(TABLES.PRODUCTS, { id: 'product-1' })).stock, 10);
    const offers = await (await fetch(base + '/cms/hero-offers')).json();
    assert.ok(offers.items.every(item => item.link !== '/products'));
    assert.equal((await updateOps({ productStoreEnabled: true, productsOpen: false, revision: 0 })).status, 200);
    assert.equal((await readOps()).productStoreEnabled, true);
    assert.equal((await fetch(base + '/products')).status, 200);
    await assert.rejects(commerce.checkout('product', payload, 'customer-1'), { statusCode: 403 });
    assert.equal((await updateOps({ revision: 0, productStoreEnabled: false })).status, 409);
    assert.equal((await updateOps({ productsOpen: true })).status, 200);
    const order = await commerce.checkout('product', payload, 'customer-1');
    assert.equal(order.subtotal, 200);
    assert.equal(order.discount, 20);
    assert.equal(order.total, 229);
    assert.equal(order.paymentStatus, 'pending_cod');
    await commerce.checkout('product', payload, 'customer-1');
    assert.equal((await store.get(TABLES.PRODUCTS, { id: 'product-1' })).stock, 8);
    await assert.rejects(commerce.checkout('product', { ...payload, id: 'online', paymentMethod: 'ONLINE' }, 'customer-1'));
    await assert.rejects(commerce.checkout('product', { ...payload, id: 'negative', items: [{ id: 'product-1', quantity: -2 }] }, 'customer-1'));
    await assert.rejects(commerce.checkout('product', { ...payload, id: 'bad-address', address: { id: 'not-mine' } }, 'customer-1'));
    const outcomes = await Promise.allSettled([2, 3].map((n) => commerce.checkout('product', { ...payload, id: `parallel-${n}` }, 'customer-1')));
    assert.ok(outcomes.some((result) => result.status === 'fulfilled'));
    for (const n of [2, 3]) {
      if (!(await store.get(TABLES.ORDERS, { id: `parallel-${n}` }))) await commerce.checkout('product', { ...payload, id: `parallel-${n}` }, 'customer-1');
    }
    await assert.rejects(commerce.discountFor('customer-1', 'product', 'ORAYA-PROD', 100));
    // A customer who has exhausted welcome discounts can still redeem promotions.
    const promotion = { collection: 'offers', id: 'test-promotion', title: 'Shop promotion', code: 'SHOP20', discountPercent: 20, link: '/products', isActive: true };
    await store.put(TABLES.CONTENT_ITEMS, promotion);
    const available = await fetch(`${base}/coupons/active`, { headers });
    assert.ok((await available.json()).coupons.some((item) => item.kind === 'promotion' && item.nextCode === 'SHOP20'));
    const quote = await fetch(`${base}/coupons/validate`, { method: 'POST', headers, body: JSON.stringify({ type: 'product', code: ' shop20 ', subtotal: 100 }) });
    const quoted = await quote.json();
    assert.equal(quoted.subtotal, 100);
    assert.equal(quoted.discountAmount, 20);
    const promoPayload = { ...payload, id: 'promo-order', items: [{ id: 'product-1', quantity: 1 }], couponCode: 'SHOP20' };
    const promoOrder = await commerce.checkout('product', promoPayload, 'customer-1');
    assert.equal(promoOrder.discount, 20);
    assert.equal(promoOrder.total, 129);
    await commerce.checkout('product', promoPayload, 'customer-1');
    const beforeStock = (await store.get(TABLES.PRODUCTS, { id: 'product-1' })).stock;
    // Disable after quoting but before commit: neither stock nor order may change.
    const documentClient = require('../src/config/dynamoDoc');
    const send = documentClient.send;
    documentClient.send = async function (command) {
      if (command.constructor.name === 'TransactWriteCommand') {
        documentClient.send = send;
        await store.put(TABLES.CONTENT_ITEMS, { ...promotion, isActive: false });
      }
      return send.call(this, command);
    };
    try { await assert.rejects(commerce.checkout('product', { ...promoPayload, id: 'stale-promotion' }, 'customer-1'), { statusCode: 409 }); }
    finally { documentClient.send = send; }
    assert.equal((await store.get(TABLES.PRODUCTS, { id: 'product-1' })).stock, beforeStock);
    assert.equal(await store.get(TABLES.ORDERS, { id: 'stale-promotion' }), undefined);
    await assert.rejects(commerce.discountFor('customer-1', 'product', 'SHOP20', 100));
    // The store may close between checkout validation and the stock transaction.
    documentClient.send = async function (command) {
      if (command.constructor.name === 'TransactWriteCommand') {
        documentClient.send = send;
        assert.equal((await updateOps({ productStoreEnabled: false })).status, 200);
      }
      return send.call(this, command);
    };
    try {
      await assert.rejects(commerce.checkout('product', { ...payload, id: 'store-closed', couponCode: '' }, 'customer-1'), { statusCode: 409 });
    } finally { documentClient.send = send; }
    assert.equal(await store.get(TABLES.ORDERS, { id: 'store-closed' }), undefined);
    assert.equal((await store.get(TABLES.PRODUCTS, { id: 'product-1' })).stock, beforeStock);
    const hiddenOffers = await (await fetch(base + '/coupons/active', { headers })).json();
    assert.ok(hiddenOffers.coupons.length && hiddenOffers.coupons.every(c => c.type === 'service'));
    assert.equal((await updateOps({ servicesOpen: true, productsOpen: true })).status, 200);
    assert.equal((await readOps()).productStoreEnabled, false);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    await store.put(TABLES.CONTENT_ITEMS, { ...promotion, id: 'service-promotion', code: 'SALON25', discountPercent: 25, link: '/services' });
    const slot = (await bookings.getConfiguredSlots())[0];
    const booking = { id: 'booking-1', date: tomorrow, slot, items: [{ id: 'service-1', quantity: 1 }], address: { id: 'home' }, paymentMethod: 'RAZORPAY', prepayPercent: 25, couponCode: 'SALON25', discount: 9999 };
    const results = await Promise.allSettled(['booking-1', 'booking-2'].map((id) => bookings.checkoutBooking({ ...booking, id }, 'customer-1')));
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    const winner = results.find((result) => result.status === 'fulfilled').value;
    assert.equal(winner.total, 375);
    assert.equal(winner.convenienceChargePaise, 0);
    assert.equal(winner.discount, 125);
    assert.equal((await bookings.checkoutBooking({ ...booking, id: winner.id }, 'customer-1')).id, winner.id);
    await require('./fixtures/bookingPaymentFlow')(winner, { bookings, store, TABLES, base, headers, jwt });

    await bookings.checkoutBooking({ ...booking, id: 'booking-3' }, 'customer-1');
    await store.put(TABLES.SERVICE_CATEGORIES, { id: 'cat_packages', name: 'Special Packages', slug: 'special-packages', isActive: true });
    const packageConfig = await (await fetch(`${base}/services/packages`)).json();
    assert.deepEqual(packageConfig.customPackage.sizes, [4, 5]);
    assert.deepEqual(packageConfig.customPackage.servicesBySize, { 4: [], 5: [] });
    const packageIds = ['service-1', 'service-2', 'service-3', 'service-4', 'service-5'];
    for (const id of packageIds.slice(1)) {
      await store.put(TABLES.SERVICES, { id, name: `Service ${id}`, price: 600, duration: 30, isActive: true });
    }
    const sendBooking = (path, body, options = headers) => fetch(`${base}/bookings/${path}`, {
      method: 'POST', headers: options, body: JSON.stringify(body),
    });
    const packageDate = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const [firstSlot, secondSlot] = await bookings.getConfiguredSlots();
    const packageLine = { id: 'special-pkg:test', quantity: 1, packageServiceIds: packageIds.slice(0, 4), price: 1 };
    const packageBody = { ...booking, id: 'package-4', date: packageDate, slot: firstSlot, items: [packageLine], subtotal: 1, couponCode: 'SALON25' };
    assert.equal((await updateOps({ productStoreEnabled: true })).status, 200);
    const prices = { 4: 899, 5: 1299 };
    const packageSettings = async () => (await fetch(`${base}/admin/special-packages`, { headers: adminHeaders })).json();
    const configure = async (serviceIds, values = prices, auth = adminHeaders, overrides = {}) => {
      const { revision } = await packageSettings();
      return fetch(`${base}/admin/special-packages`, {
        method: 'PUT', headers: auth, body: JSON.stringify({
          revision, prices: values, enabled: { 4: true, 5: true }, serviceIdsBySize: { 4: serviceIds, 5: packageIds }, ...overrides,
        }),
      });
    };
    const adminPost = (path, body) => fetch(`${base}/admin/${path}`, {
      method: 'POST', headers: adminHeaders, body: JSON.stringify(body),
    });
    const system = { id: 'cat_packages', slug: 'special-packages', name: 'Salon bundles' };
    const publicCategories = async () => (await (await fetch(`${base}/services/categories`)).json()).items;
    const packagesVisible = async () => (await publicCategories()).some(c => c.slug === system.slug);
    assert.equal((await adminPost('service-categories', { ...system, slug: 'renamed' })).status, 400);
    assert.equal((await adminPost('service-categories', { ...system, id: 'duplicate' })).status, 409);
    assert.equal((await adminPost('service-categories', { name: 'Special Packages', slug: 'different' })).status, 409);
    assert.equal((await adminPost('service-categories', system)).status, 200);
    assert.equal((await adminPost('services', { name: 'Forbidden', categoryId: system.id })).status, 400);
    assert.equal((await fetch(`${base}/admin/service-categories/cat_packages`, { method: 'DELETE', headers: adminHeaders })).status, 409);
    await store.put(TABLES.PLATFORM_SETTINGS, { settingKey: 'customPackage', value: { prices, serviceIds: packageIds } });
    const migrated = await packageSettings();
    assert.deepEqual(migrated.serviceIdsBySize, { 4: packageIds, 5: packageIds });
    assert.deepEqual(migrated.prices, prices);
    assert.equal((await adminPost('service-categories', { ...system, isActive: false })).status, 200);
    assert.equal(await packagesVisible(), false);
    assert.equal((await sendBooking('checkout', packageBody)).status, 400);
    assert.equal((await adminPost('service-categories', { ...system, isActive: true })).status, 200);
    assert.equal(await packagesVisible(), true);
    assert.equal((await configure(packageIds, prices, headers)).status, 403);
    assert.equal((await configure(packageIds, { 4: 0, 5: 1200 })).status, 400);
    assert.equal((await configure(['missing'])).status, 400);
    assert.equal((await configure(packageIds, prices, adminHeaders, { enabled: { 4: false, 5: false } })).status, 200);
    assert.equal((await configure(packageIds, prices, adminHeaders, migrated)).status, 409);
    assert.equal(await packagesVisible(), false);
    assert.equal((await configure(packageIds, prices, adminHeaders, { enabled: { 4: false, 5: true } })).status, 200);
    assert.equal(await packagesVisible(), true);
    assert.equal((await sendBooking('checkout', packageBody)).status, 400);
    const onlyFive = await (await fetch(`${base}/services/packages`)).json();
    assert.deepEqual(onlyFive.customPackage.sizes, [5]);
    assert.equal(onlyFive.customPackage.servicesBySize[4], undefined);
    assert.equal((await configure(packageIds.slice(1))).status, 200);
    assert.equal((await sendBooking('checkout', packageBody)).status, 400);
    const listed = await (await fetch(`${base}/services/packages`)).json();
    assert.deepEqual(listed.customPackage.servicesBySize[4].map(s => s.id).sort(), packageIds.slice(1));
    assert.deepEqual(listed.customPackage.servicesBySize[5].map(s => s.id).sort(), packageIds);
    assert.deepEqual(listed.customPackage.prices, prices);
    // Older shared-list records must also pass the transaction's price/eligibility guard.
    await store.put(TABLES.PLATFORM_SETTINGS, { settingKey: 'customPackage', value: { prices, serviceIds: packageIds } });
    for (const invalid of [[], packageIds.slice(0, 3), [...packageIds.slice(0, 3), 'missing'], [packageIds[0], ...packageIds.slice(0, 3)]]) {
      const result = await sendBooking('checkout', { ...packageBody, items: [{ ...packageLine, packageServiceIds: invalid }] });
      assert.equal(result.status, 400, JSON.stringify(await result.json()));
    }
    const result = await sendBooking('checkout', packageBody);
    assert.equal(result.status, 201);
    const { booking: packageBooking } = await result.json();
    assert.equal(packageBooking.items[0].selectedServices.length, 4);
    assert.equal(packageBooking.items[0].duration, 135);
    assert.equal(packageBooking.subtotal, prices[4]);
    assert.equal(packageBooking.discount, 224.75);
    assert.equal(packageBooking.total, 674.25);
    assert.equal((await sendBooking('checkout', packageBody)).status, 201);
    assert.equal((await sendBooking('checkout', { ...packageBody, id: 'package-conflict' })).status, 409);
    assert.equal((await configure(packageIds.slice(1))).status, 200);
    const setCharge = (amountPaise, auth = adminHeaders) => fetch(`${base}/admin/booking-charge`, {
      method: 'PUT', headers: auth, body: JSON.stringify({ amountPaise }),
    });
    const publicCharge = async () => (await (await fetch(`${base}/cms/booking-charge`)).json()).amountPaise;
    assert.equal(await publicCharge(), 0);
    assert.equal((await setCharge(100, headers)).status, 403);
    for (const invalid of [-1, 1.5, '500', null]) assert.equal((await setCharge(invalid)).status, 400);
    assert.equal((await setCharge(4925)).status, 200);
    assert.equal(await publicCharge(), 4925);
    const premiumBody = { ...packageBody, id: 'package-5', slot: secondSlot, convenienceChargePaise: 0, items: [
      { ...packageLine, packageServiceIds: packageIds, quantity: 2 },
      { id: 'service-1', quantity: 1 },
    ] };
    assert.equal((await sendBooking('checkout', { ...premiumBody, expectedChargePaise: 0 })).status, 409);
    const premium = await sendBooking('checkout', { ...premiumBody, expectedChargePaise: 4925, expectedTotalPaise: 237275 });
    assert.equal(premium.status, 201);
    const { booking: premiumBooking } = await premium.json();
    assert.equal(premiumBooking.items[0].selectedServices.length, 5);
    assert.equal(premiumBooking.subtotal, 3098);
    assert.equal(premiumBooking.discount, 774.5);
    assert.equal(premiumBooking.convenienceChargePaise, 4925);
    assert.equal(premiumBooking.totalPaise, 237275);
    assert.equal(premiumBooking.advancePaise, 59319);
    assert.equal((await setCharge(0)).status, 200);
    assert.equal(await publicCharge(), 0);
    assert.equal((await store.get(TABLES.BOOKINGS, { id: premiumBooking.id })).convenienceChargePaise, 4925);
    assert.equal(premiumBooking.address.line1, 'Flat 302');
    const userBookings = await (await fetch(`${base}/bookings/user`, { headers })).json();
    assert.ok(userBookings.bookings.some(({ id }) => id === 'package-5'));
    const adminBookings = await (await fetch(`${base}/admin/bookings`, { headers: adminHeaders })).json();
    assert.equal(adminBookings.bookings[0].customer.customerReference, reference);
    const customerUrl = base + '/admin/users/';
    const getDetail = (id, authHeaders = adminHeaders) => fetch(customerUrl + id, { headers: authHeaders });
    assert.equal((await getDetail(reference, headers)).status, 403);
    assert.equal((await getDetail('USR-NOTFOUND')).status, 404);
    const dashboard = await (await fetch(customerUrl, { headers: adminHeaders })).json();
    const account = dashboard.users.find(user => user.userId === 'customer-1');
    assert.equal(account.customerReference, reference);
    assert.equal(account.addresses.length, 2);
    assert.ok(account.orderCount > 0);
    for (const id of [reference, reference.toLowerCase(), account.userId]) {
      const detail = await getDetail(id);
      assert.equal(detail.status, 200);
      assert.deepEqual((await detail.json()).user, account);
    }
    assert.equal(adminBookings.bookings.find(({ id }) => id === 'package-4').items[0].selectedServices.length, 4);
    assert.equal((await sendBooking('custom-package', {}, { 'Content-Type': 'application/json' })).status, 401);
    assert.equal((await sendBooking('checkout', packageBody, adminHeaders)).status, 403);
    for (const path of ['users', 'orders', 'stats', 'offers', 'first-user-offers', 'footer', 'booking-slots', 'operations', 'notifications', 'services', 'service-categories', 'products', 'product-categories', 'hero-slides', 'makeup-banners', 'reviews']) {
      assert.equal((await fetch(`${base}/admin/${path}`, { headers: adminHeaders })).status, 200, path);
    }
    const list = await commerce.enrichedList(TABLES.ORDERS);
    assert.equal(list[0].fulfillment.addressSource, 'checkout');
    assert.equal(list[0].fulfillment.recipientName, 'Recipient');
    const old = require('../src/utils/jwt').generateRefreshToken({ userId: 'customer-1', role: 'customer', userType: 'customer' });
    await store.put(TABLES.SESSIONS, { tokenId: 'session-1', refreshToken: old, userId: 'customer-1', userType: 'customer' });
    const refreshed = await auth.refreshTokenService(old);
    assert.notEqual(refreshed.refreshToken, old);
    await assert.rejects(auth.refreshTokenService(old));
    await auth.refreshTokenService(refreshed.refreshToken);
    // Availability is independent of publication and enforced for stale carts.
    const serviceItem = { id: 'availability-service', name: 'Unavailable Facial', price: 400, duration: 30, categoryId: 'availability-category', isActive: true, isAvailable: false };
    const productItem = { id: 'availability-product', name: 'Unavailable Serum', price: 200, stock: 8, categoryId: 'availability-category', isActive: true, isAvailable: false };
    await store.put(TABLES.SERVICES, serviceItem);
    await store.put(TABLES.PRODUCTS, productItem);
    await store.put(TABLES.SERVICE_CATEGORIES, { id: 'availability-category', name: 'Availability', isActive: true });
    await store.put(TABLES.PRODUCT_CATEGORIES, { id: 'availability-category', name: 'Availability', isActive: true });
    const catalog = await (await fetch(`${base}/products`)).json();
    assert.equal(catalog.items.find((item) => item.id === productItem.id).isAvailable, false);
    const serviceCatalog = await (await fetch(`${base}/cms/services`)).json();
    assert.ok(serviceCatalog.items.some((item) => item.id === serviceItem.id));
    await assert.rejects(commerce.checkout('product', { id: 'unavailable-order', items: [{ id: productItem.id, quantity: 1 }], address: { id: 'home' }, paymentMethod: 'COD' }, 'customer-1'));
    await assert.rejects(require('../src/modules/services/services.service').resolveServicesFromCartItems([{ id: serviceItem.id, quantity: 1 }]));
    const subscribe = (type, itemId, requestHeaders = headers) => fetch(`${base}/availability/subscribe`, { method: 'POST', headers: requestHeaders, body: JSON.stringify({ type, itemId }) });
    assert.equal((await subscribe('product', productItem.id, adminHeaders)).status, 403);
    assert.equal((await subscribe('product', productItem.id)).status, 200);
    assert.equal((await subscribe('product', productItem.id)).status, 200);
    assert.equal((await subscribe('service', serviceItem.id)).status, 200);
    const alerts = async (requestHeaders = headers) => (await (await fetch(`${base}/availability/notifications`, { headers: requestHeaders })).json()).notifications;
    assert.equal((await alerts()).length, 0);
    for (const [path, item] of [['products', productItem], ['services', serviceItem]]) {
      const update = await fetch(`${base}/admin/${path}`, { method: 'POST', headers: adminHeaders, body: JSON.stringify({ ...item, isAvailable: true }) });
      assert.equal(update.status, 200);
    }
    const ready = await alerts();
    assert.equal(ready.length, 2);
    const otherToken = jwt.sign({ userId: 'other-customer', role: 'customer' }, process.env.JWT_SECRET);
    assert.equal((await alerts({ Authorization: `Bearer ${otherToken}` })).length, 0);
    assert.equal((await subscribe('product', productItem.id)).status, 409);
    for (const notification of ready) {
      assert.equal((await fetch(`${base}/availability/acknowledge`, { method: 'POST', headers, body: JSON.stringify({ id: notification.id }) })).status, 200);
    }
    assert.equal((await alerts()).length, 0);
    await store.put(TABLES.PRODUCTS, { ...productItem, isAvailable: true, stock: 0 });
    assert.equal((await (await fetch(`${base}/products`)).json()).items.find((item) => item.id === productItem.id).isAvailable, false);
    // Dedicated customer tracking reads only owned records and reflects admin fulfillment updates.
    const detailResponse = await fetch(`${base}/orders/order-1`, { headers });
    assert.equal(detailResponse.status, 200);
    assert.equal((await detailResponse.json()).order.userId, 'customer-1');
    assert.equal((await fetch(`${base}/orders/order-1`, { headers: { Authorization: `Bearer ${otherToken}` } })).status, 404);
    const trackedBooking = (await store.list(TABLES.BOOKINGS)).find((booking) => booking.userId === 'customer-1');
    assert.equal((await fetch(`${base}/bookings/${trackedBooking.id}`, { headers })).status, 200);
    assert.equal((await fetch(`${base}/bookings/${trackedBooking.id}`, { headers: { Authorization: `Bearer ${otherToken}` } })).status, 404);
    const shippedOrder = await fetch(`${base}/admin/orders/order-1/status`, { method: 'PATCH', headers: adminHeaders, body: JSON.stringify({ status: 'shipped' }) });
    assert.equal(shippedOrder.status, 200);
    assert.equal((await (await fetch(`${base}/orders/order-1`, { headers })).json()).order.status, 'shipped');
    // Reviews are authenticated, moderated, and public responses never expose contact details.
    const submitReview = (body, requestHeaders = headers) => fetch(`${base}/reviews`, { method: 'POST', headers: requestHeaders, body: JSON.stringify(body) });
    const reviewPayload = { targetType: 'service', targetId: serviceItem.id, rating: 5, text: 'A thoughtful service.', name: 'Spoofed author', status: 'approved', isActive: true };
    assert.equal((await submitReview(reviewPayload, { 'Content-Type': 'application/json' })).status, 401);
    assert.equal((await submitReview(reviewPayload, adminHeaders)).status, 403);
    assert.equal((await submitReview({ ...reviewPayload, rating: 6 })).status, 400);
    assert.equal((await submitReview({ ...reviewPayload, text: ' ' })).status, 400);
    const created = await submitReview(reviewPayload);
    assert.equal(created.status, 201);
    const reviewId = (await created.json()).review.id;
    const feed = async () => (await (await fetch(`${base}/cms/reviews`)).json()).items;
    assert.ok(!(await feed()).some((review) => review.id === reviewId));
    const adminReviews = (await (await fetch(`${base}/admin/reviews`, { headers: adminHeaders })).json()).items;
    const pendingReview = adminReviews.find((review) => review.id === reviewId);
    assert.equal(pendingReview.name, 'Test Customer');
    assert.equal(pendingReview.userId, 'customer-1');
    assert.equal(pendingReview.customerReference, reference);
    assert.equal(pendingReview.status, 'pending');
    assert.ok(pendingReview.phone);
    // Old ID-only notifications resolve against live records, with private read state per admin.
    const inbox = base + '/admin/notifications';
    const otherAdmin = { Authorization: 'Bearer ' + jwt.sign({ userId: 'another-admin', role: 'admin', userType: 'admin' }, process.env.JWT_SECRET) };
    const readInbox = async (query = '', auth = adminHeaders) => {
      const res = await fetch(inbox + query, { headers: auth });
      assert.equal(res.status, 200);
      return res.json();
    };
    const toggle = (id, read, auth = adminHeaders) => fetch(inbox + '/' + id + '/read', {
      method: 'PATCH', headers: auth, body: JSON.stringify({ read }),
    });
    await store.put(TABLES.NOTIFICATIONS, { id: 'old-booking', type: 'booking', payload: { id: premiumBooking.id }, read: true, createdAt: '2020-01-01' });
    assert.equal((await fetch(inbox, { headers })).status, 403);
    assert.equal((await toggle('old-booking', false, headers)).status, 403);
    const initialInbox = await readInbox();
    const oldBooking = initialInbox.notifications.find(n => n.id === 'old-booking');
    assert.equal(oldBooking.details.bookingReference, premiumBooking.bookingReference);
    assert.equal(oldBooking.details.slot, premiumBooking.slot);
    assert.equal(oldBooking.details.address, undefined);
    assert.equal(initialInbox.notifications.find(n => n.payload.id === 'order-1').details.status, 'shipped');
    const reviewAlert = initialInbox.notifications.find(n => n.payload.id === reviewId);
    assert.equal(reviewAlert.details.rating, 5);
    assert.equal(reviewAlert.details.feedback, reviewPayload.text);
    assert.equal(reviewAlert.details.phone, undefined);
    assert.equal((await readInbox('?limit=1')).hasMore, true);
    assert.equal((await toggle('missing', false)).status, 404);
    assert.equal((await toggle('old-booking', 'false')).status, 400);
    assert.equal((await toggle('old-booking', false)).status, 200);
    assert.deepEqual(await readInbox('?summary=true'), { unreadCount: initialInbox.unreadCount + 1 });
    assert.deepEqual(await readInbox('?summary=true', otherAdmin), { unreadCount: initialInbox.unreadCount });
    assert.equal((await toggle(reviewAlert.id, true)).status, 200);
    assert.equal((await readInbox('?filter=read')).notifications.some(n => n.id === reviewAlert.id), true);
    assert.equal((await readInbox('?filter=unread')).notifications.some(n => n.id === reviewAlert.id), false);
    assert.equal((await toggle(reviewAlert.id, false)).status, 200);
    assert.equal((await readInbox('?filter=unread')).notifications.some(n => n.id === reviewAlert.id), true);
    const moderate = (id, status) => fetch(`${base}/admin/reviews/${id}`, { method: 'PUT', headers: adminHeaders, body: JSON.stringify({ status, text: 'FORGED EDIT', name: 'FORGED AUTHOR' }) });
    assert.equal((await moderate(reviewId, 'approved')).status, 200);
    const publicReview = (await feed()).find((review) => review.id === reviewId);
    assert.equal(publicReview.text, 'A thoughtful service.');
    for (const field of ['email', 'phone', 'userId', 'customerReference', 'reviewedBy', 'collection']) assert.equal(publicReview[field], undefined);
    assert.ok((await (await fetch(`${base}/reviews/service/${serviceItem.id}`)).json()).reviews.some((review) => review.id === reviewId));
    const productReview = await submitReview({ targetType: 'product', targetId: productItem.id, rating: 4, text: 'Great product.' });
    assert.equal(productReview.status, 201);
    const productReviewId = (await productReview.json()).review.id;
    await moderate(productReviewId, 'approved');
    assert.ok((await feed()).some((review) => review.id === productReviewId));
    assert.ok((await (await fetch(`${base}/reviews/product/${productItem.id}`)).json()).reviews.every((review) => review.targetType === 'product'));
    await moderate(reviewId, 'rejected');
    assert.ok(!(await feed()).some((review) => review.id === reviewId));
    assert.equal((await fetch(`${base}/admin/reviews/${productReviewId}`, { method: 'DELETE', headers: adminHeaders })).status, 200);
    assert.ok(!(await feed()).some((review) => review.id === productReviewId));
    await require('./fixtures/whatsappFlow')({ base, headers, adminHeaders, store, TABLES });
    // Isolated, already-arrived appointments exercise late cancellations without a gateway call.
    const payoutRequest = (id, action, expectedVersion, auth = adminHeaders, reference) =>
      fetch(base + '/admin/bookings/' + id + '/compensation', { method: 'POST', headers: auth,
        body: JSON.stringify({ action, expectedVersion, reference, amountPaise: 999999 }) });
    for (const id of ['late-a', 'late-b']) {
      await store.put(TABLES.BOOKINGS, { id, bookingReference: id, userId: 'customer-1', status: 'arrived',
        bookingDate: '2020-01-01', slot: '10:00 AM', prepaymentPlan: true, version: 1,
        paidOnlinePaise: 25000, payments: [{ id: 'payment-' + id, amount: 25000 }] });
      const cancelVisit = () => fetch(base + '/admin/bookings/' + id + '/status', { method: 'PATCH', headers: adminHeaders,
        body: JSON.stringify({ status: 'cancelled', expectedVersion: 1, expectedQuote: { refundPaise: 25000, cashRefundPaise: 0, compensationPaise: 10000 } }) });
      const cancelled = (await (await cancelVisit()).json()).booking;
      assert.deepEqual(cancelled.compensation, { status: 'pending', amountPaise: 10000 });
      assert.equal(cancelled.payments[0].refundPaise, 25000);
      assert.equal((await (await cancelVisit()).json()).booking.version, 2);
      assert.equal((await payoutRequest(id, 'claim', 2, headers)).status, 403);
      const attempts = await Promise.all([payoutRequest(id, 'claim', 2), payoutRequest(id, 'claim', 2)]);
      assert.deepEqual(attempts.map(r => r.status).sort(), [200, 409]);
      const settle = () => payoutRequest(id, 'settle', 3, adminHeaders, 'utr123456');
      if (id === 'late-b') {
        assert.equal((await settle()).status, 409);
        assert.equal((await store.get(TABLES.BOOKINGS, { id })).compensation.status, 'claimed');
      } else {
        assert.equal((await settle()).status, 200);
        assert.equal((await (await settle()).json()).booking.version, 4);
        const customerView = (await (await fetch(base + '/bookings/' + id, { headers })).json()).booking;
        assert.equal(customerView.compensation.status, 'paid');
        assert.equal(customerView.compensation.reference, undefined);
        assert.equal(customerView.compensation.claimedBy, undefined);
      }
    }
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    // Only this test's unique prefixed tables are eligible for cleanup.
    for (const { TableName } of tableDefinitions) {
      assert.ok(TableName.startsWith(process.env.DYNAMODB_TABLE_PREFIX));
      await client.send(new DeleteTableCommand({ TableName })).catch((error) => { if (error.name !== 'ResourceNotFoundException') throw error; });
    }
    client.destroy();
  }
});
