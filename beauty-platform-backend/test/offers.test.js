const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const store = require('../src/database/store');
const TABLES = require('../src/database/tables');
const commerce = require('../src/modules/commerce/commerce.service');
const content = require('../src/modules/content/content.service');
const settings = require('../src/modules/settings/settings.service');
const original = { get: store.get, list: store.list };
let rules, promotions, user;
beforeEach(() => {
  rules = { service: { isActive: true, code: 'FIRST15', discountPercent: 15, maxUses: 3 }, product: { isActive: true, code: 'FIRST10', discountPercent: 10, maxUses: 3 } };
  promotions = [{ id: 'festive', title: 'Festive offer', collection: 'offers', code: 'FESTIVE20', discountPercent: 20, link: '/products', isActive: true }];
  user = { userId: 'fixture', role: 'customer', serviceCheckoutCount: 0, productCheckoutCount: 0 };
  store.get = async (table, key) => key.settingKey === 'firstUserOffers' ? { value: rules } : table === TABLES.USERS ? user : undefined;
  store.list = async (table) => table === TABLES.CONTENT_ITEMS ? promotions : [];
});
afterEach(() => Object.assign(store, original));

test('customer feed combines welcome and promotional offers with stable unique IDs', async () => {
  const offers = await commerce.coupons('fixture');
  assert.equal(offers.length, 3);
  assert.equal(new Set(offers.map((offer) => offer.id)).size, 3);
  assert.equal(offers[2].kind, 'promotion');
  assert.equal(offers[2].type, 'product');
  assert.equal(offers[2].nextCode, 'FESTIVE20');
  assert.ok(offers.every((offer) => !offer.guard));
});

test('both coupon types return the subtotal required to retain the frontend discount', async () => {
  for (const [type, code, amount] of [['service', 'first15', 150], ['product', ' festive20 ', 200]]) {
    const quote = await commerce.discountFor('fixture', type, code, 1000);
    assert.equal(quote.valid, true);
    assert.equal(quote.subtotal, 1000);
    assert.equal(quote.discountAmount, amount);
    assert.ok(quote.message);
  }
  await assert.rejects(commerce.discountFor('fixture', 'service', 'FESTIVE20', 1000), { statusCode: 400 });
});

test('legacy usage stays consumed, disabled codes disappear, and promotions remain available', async () => {
  user.productCheckoutCount = 3;
  rules.service.isActive = false;
  const offers = await commerce.coupons('fixture');
  assert.equal(offers[0].nextCode, null);
  assert.equal(offers[1].used, 3);
  assert.equal(offers[1].nextCode, null);
  await assert.rejects(commerce.discountFor('fixture', 'product', 'FIRST10', 1000));
  assert.equal((await commerce.discountFor('fixture', 'product', 'FESTIVE20', 1000)).discountAmount, 200);
});

test('disabled, deleted, duplicate and display-only promotions cannot grant discounts', async () => {
  promotions[0].isActive = false;
  assert.equal((await commerce.coupons('fixture')).length, 2);
  await assert.rejects(commerce.discountFor('fixture', 'product', 'FESTIVE20', 1000));
  promotions[0].isActive = true;
  promotions.push({ ...promotions[0], id: 'duplicate' });
  await assert.rejects(commerce.discountFor('fixture', 'product', 'FESTIVE20', 1000));
  promotions = [{ ...promotions[0], code: '', discountPercent: undefined }];
  assert.equal((await commerce.coupons('fixture'))[2].nextCode, null);
  promotions = [];
  await assert.rejects(commerce.discountFor('fixture', 'product', 'FESTIVE20', 1000));
});

test('missing legacy codes acquire defaults without overwriting percentages or limits', async () => {
  delete rules.service.code;
  rules.service.discountPercent = 22;
  rules.service.maxUses = 5;
  const migrated = await settings.getOffers();
  assert.equal(migrated.service.code, 'ORAYA-SVC');
  assert.equal(migrated.service.discountPercent, 22);
  assert.equal(migrated.service.maxUses, 5);
});

test('admin rejects duplicate codes, invalid discounts and unsupported destinations', async () => {
  for (const patch of [{ code: 'FIRST15', discountPercent: 10 }, { code: 'festive20', discountPercent: 10 }, { code: 'INVALID', discountPercent: 200 }, { code: 'INVALID' }, { link: 'https://example.com' }]) {
    await assert.rejects(content.adminSave('offers', { title: 'Test', link: '/products', ...patch }), { statusCode: 400 });
  }
});

test('incomplete transaction addresses are flagged for confirmation', () => {
  assert.equal(commerce.enrich({ address: {} }, user).fulfillment.needsConfirmation, true);
});

test('footer rejects invalid contact details and non-image logo protocols', () => {
  const defaults = require('../src/modules/settings/footer.defaults.json');
  for (const patch of [{ email: 'invalid' }, { phone: 'abc' }, { logoUrl: 'mailto:test@example.com' }, { ctaLink: 'https://user:password@example.com' }]) {
    assert.throws(() => settings.validateFooter({ ...defaults, ...patch }), { statusCode: 400 });
  }
});
