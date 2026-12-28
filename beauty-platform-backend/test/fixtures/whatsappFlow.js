const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const lifecycle = require('../../src/modules/bookings/bookingLifecycle');
const { dispatch, runPage } = require('../../src/modules/whatsapp/worker');
const { queue } = require('../../src/modules/whatsapp/events');

module.exports = async function whatsappFlow({ base, headers, adminHeaders, store, TABLES }) {
  const sent = [];
  const original = global.fetch;
  global.fetch = async (url, options) => {
    if (url.startsWith(base)) return original(url, options);
    const body = JSON.parse(options.body);
    sent.push(body);
    return Response.json({ messages: [{ id: 'mock-' + sent.length }] });
  };
  const jobs = () => store.list(TABLES.CONTENT_ITEMS, {
    KeyConditionExpression: '#c = :c', ExpressionAttributeNames: { '#c': 'collection' },
    ExpressionAttributeValues: { ':c': queue }, ConsistentRead: true,
  });
  const webhook = async (value, valid = true) => {
    const body = JSON.stringify({ entry: [{ id: 'account', changes: [{ value }] }] });
    const signature = createHmac('sha256', 'test-webhook').update(body).digest('hex');
    return fetch(base + '/webhooks/whatsapp', { method: 'POST', body, headers: {
      'Content-Type': 'application/json', 'X-Hub-Signature-256': valid ? 'sha256=' + signature : 'invalid',
    } });
  };
  try {
    const booking = { id: 'wa-test', userId: 'customer-1', status: 'awaiting_approval', version: 1,
      bookingReference: 'ORA-123', serviceName: 'Facial', prepaymentPlan: true, whatsappUpdates: true,
      bookingDate: '2099-01-02', slot: '02:00 PM', totalPaise: 125000, paidOnlinePaise: 50000, paidCashPaise: 0, balancePaise: 75000 };
    await store.put(TABLES.BOOKINGS, booking);
    const confirmed = await lifecycle.adminStatus(booking, 'confirmed', 'admin');
    const [immediate, reminder] = await jobs();
    assert.equal(reminder.kind, 'reminder');
    assert.equal(Number(reminder.id.split('#')[0]), Date.parse('2099-01-02T12:00:00+05:30'));
    await Promise.all([dispatch(immediate), dispatch(immediate)]);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, '919999001234');
    assert.deepEqual(sent[0].template.components[0].parameters.slice(-3).map(p => p.text), ['1250.00','500.00','750.00']);
    const moved = await lifecycle.save(confirmed, { slot: '04:00 PM', rescheduledAt: new Date().toISOString() });
    await dispatch(reminder);
    await runPage();
    assert.equal(sent.length, 2);
    assert.equal(sent[1].template.name, 'rescheduled');
    await lifecycle.save(moved, { payments: [{ id: 'pay_123', refundPaise: 34567, refundStatus: 'processed', refundId: 'ref_123' }] });
    await runPage();
    assert.deepEqual(sent[2].template.components[0].parameters.slice(3,5).map(p => p.text), ['345.67','ref_123']);

    const consent = () => fetch(base + '/users/me/whatsapp', { method: 'PUT', headers, body: JSON.stringify({ enabled: true }) });
    assert.equal((await consent()).status, 200);
    await store.put(TABLES.CONTENT_ITEMS, { collection: 'offers', id: 'promo', title: 'Winter', code: 'WIN', discountPercent: 10 });
    const path = base + '/admin/whatsapp/offer/promo';
    const preview = await (await fetch(path + '/preview', { headers: adminHeaders })).json();
    assert.equal(preview.count, 1);
    const send = () => fetch(path + '/send', { headers: adminHeaders, method: 'POST', body: JSON.stringify({ version: preview.version }) });
    assert.equal((await send()).status, 202);
    assert.equal((await send()).status, 202);
    await runPage();
    assert.equal(sent.length, 4);
    const status = { statuses: [{ status: 'delivered', id: 'mock-4', biz_opaque_callback_data: sent[3].biz_opaque_callback_data }] };
    assert.equal((await webhook(status, false)).status, 403);
    assert.equal((await webhook(status)).status, 200);
    assert.equal((await webhook(status)).status, 200);
    const report = await (await fetch(base + '/admin/whatsapp/campaigns/' + preview.id, { headers: adminHeaders })).json();
    assert.equal(report.counts.delivered, 1);
    await store.put(TABLES.SERVICES, { id: 'new-facial', price: 50, name: 'Facial', description: 'Winter treatment' });
    const servicePath = base + '/admin/whatsapp/service/new-facial';
    const service = await (await fetch(servicePath + '/preview', { headers: adminHeaders })).json();
    assert.equal((await fetch(servicePath + '/send', { headers: adminHeaders, method: 'POST', body: JSON.stringify({ version: service.version }) })).status, 202);
    assert.equal((await webhook({ messages: [{ from: sent[0].to, text: { body: 'STOP' } }] })).status, 200);
    await runPage();
    assert.equal(sent.length, 4);
    const serviceBooking = { ...booking, id: 'wa-next', status: 'awaiting_payment' };
    await store.put(TABLES.BOOKINGS, serviceBooking);
    const received = await lifecycle.save(serviceBooking, { status: 'awaiting_approval' });
    await runPage();
    const cancelled = await lifecycle.save(received, { status: 'cancelled' });
    await runPage();
    const payment = { id: 'pay_next', refundPaise: 25000, refundStatus: 'pending', refundId: 'ref_next' };
    const pending = await lifecycle.save(cancelled, { payments: [payment] });
    await runPage();
    await lifecycle.save(pending, { payments: [{ ...payment, refundStatus: 'failed' }] });
    await runPage();
    const reminderJob = (await jobs()).find(job => job.bookingId === moved.id);
    await dispatch(reminderJob);
    const latest = await store.get(TABLES.BOOKINGS, { id: moved.id });
    await lifecycle.save(latest, { status: 'completed', paidCashPaise: 75000, balancePaise: 0 });
    await runPage();
    assert.equal((await consent()).status, 200);
    await store.put(TABLES.SERVICES, { id: 'hair', price: 500, name: 'Hair spa', description: 'Deep conditioning' });
    const hair = base + '/admin/whatsapp/service/hair';
    const { version } = await (await fetch(hair + '/preview', { headers: adminHeaders })).json();
    assert.equal((await fetch(hair + '/send', { headers: adminHeaders, method: 'POST', body: JSON.stringify({ version }) })).status, 202);
    await runPage();
    await require('../../src/services/whatsapp.service').sendOtpViaWhatsApp('+919999001234', '012345');
    assert.deepEqual(sent.map(m => [m.template.name, m.template.components[0].parameters.length]), [
      ['confirmed', 8], ['rescheduled', 7], ['processed', 6], ['offer', 4], ['received', 5], ['cancelled', 5],
      ['initiated', 5], ['issue', 4], ['reminder', 5], ['completed', 5], ['service', 4], ['authentication', 1],
    ]);
    assert.ok(sent.every(m => m.template.language.code === 'en_IN'));
    assert.equal(sent.at(-1).template.components[1].parameters[0].text, '012345');
  } finally {
    global.fetch = original;
  }
};
