const { test } = require('node:test');
const assert = require('node:assert/strict');

test('DynamoDB checkout, profiles, coupon limits, booking locks and token rotation', { skip: process.env.RUN_DYNAMODB_TESTS !== 'true', timeout: 180000 }, async () => {
  process.env.NODE_ENV = 'test';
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
    const token = jwt.sign({ userId: 'customer-1', role: 'customer', userType: 'customer' }, process.env.JWT_SECRET);
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const response = await fetch(`${base}/users/me`, { headers });
    assert.equal((await response.json()).user.addresses[0].instructions, 'East gate');
    const saved = await fetch(`${base}/users/addresses`, { method: 'POST', headers, body: JSON.stringify({ id: 'office', line1: 'Office 9', city: 'Nagpur', state: 'Maharashtra', pincode: '440001', isDefault: true }) });
    assert.equal(saved.status, 200);
    const payload = { id: 'order-1', items: [{ id: 'product-1', quantity: 2, price: 1 }], paymentMethod: 'COD', paymentStatus: 'completed', total: 1, discount: 9999, address: { id: 'home' }, couponCode: 'ORAYA-PROD' };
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
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    await store.put(TABLES.CONTENT_ITEMS, { ...promotion, id: 'service-promotion', code: 'SALON25', discountPercent: 25, link: '/services' });
    const slot = (await bookings.getConfiguredSlots())[0];
    const booking = { id: 'booking-1', date: tomorrow, slot, items: [{ id: 'service-1', quantity: 1 }], address: { id: 'home' }, paymentMethod: 'COD', couponCode: 'SALON25', discount: 9999 };
    const results = await Promise.allSettled(['booking-1', 'booking-2'].map((id) => bookings.checkoutBooking({ ...booking, id }, 'customer-1')));
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    const winner = results.find((result) => result.status === 'fulfilled').value;
    assert.equal(winner.total, 375);
    assert.equal(winner.discount, 125);
    assert.equal((await bookings.checkoutBooking({ ...booking, id: winner.id }, 'customer-1')).id, winner.id);
    await bookings.updateBookingStatus(winner.id, 'cancelled');
    await bookings.checkoutBooking({ ...booking, id: 'booking-3' }, 'customer-1');
    const packageConfig = await (await fetch(`${base}/services/packages`)).json();
    assert.deepEqual(packageConfig.customPackage.sizes, [4, 5]);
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
    for (const invalid of [[], packageIds.slice(0, 3), [...packageIds.slice(0, 3), 'missing'], [packageIds[0], ...packageIds.slice(0, 3)]]) {
      const result = await sendBooking('checkout', { ...packageBody, items: [{ ...packageLine, packageServiceIds: invalid }] });
      assert.equal(result.status, 400, JSON.stringify(await result.json()));
    }
    const result = await sendBooking('checkout', packageBody);
    assert.equal(result.status, 201);
    const { booking: packageBooking } = await result.json();
    assert.equal(packageBooking.items[0].selectedServices.length, 4);
    assert.equal(packageBooking.items[0].duration, 135);
    assert.equal(packageBooking.subtotal, packageConfig.customPackage.price);
    assert.equal(packageBooking.discount, 249.75);
    assert.equal(packageBooking.total, 749.25);
    assert.equal((await sendBooking('checkout', packageBody)).status, 201);
    assert.equal((await sendBooking('checkout', { ...packageBody, id: 'package-conflict' })).status, 409);
    const premium = await sendBooking('checkout', { ...packageBody, id: 'package-5', slot: secondSlot, items: [
      { ...packageLine, packageServiceIds: packageIds, quantity: 2 },
      { id: 'service-1', quantity: 1 },
    ] });
    assert.equal(premium.status, 201);
    const { booking: premiumBooking } = await premium.json();
    assert.equal(premiumBooking.items[0].selectedServices.length, 5);
    assert.equal(premiumBooking.subtotal, 2498);
    assert.equal(premiumBooking.address.line1, 'Flat 302');
    const userBookings = await (await fetch(`${base}/bookings/user`, { headers })).json();
    assert.ok(userBookings.bookings.some(({ id }) => id === 'package-5'));
    const adminToken = jwt.sign({ userId: 'admin-fixture', role: 'admin', userType: 'admin' }, process.env.JWT_SECRET);
    const adminHeaders = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };
    const adminBookings = await (await fetch(`${base}/admin/bookings`, { headers: adminHeaders })).json();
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
    assert.equal(pendingReview.status, 'pending');
    assert.ok(pendingReview.phone);
    const moderate = (id, status) => fetch(`${base}/admin/reviews/${id}`, { method: 'PUT', headers: adminHeaders, body: JSON.stringify({ status, text: 'FORGED EDIT', name: 'FORGED AUTHOR' }) });
    assert.equal((await moderate(reviewId, 'approved')).status, 200);
    const publicReview = (await feed()).find((review) => review.id === reviewId);
    assert.equal(publicReview.text, 'A thoughtful service.');
    for (const field of ['email', 'phone', 'userId', 'reviewedBy', 'collection']) assert.equal(publicReview[field], undefined);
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
