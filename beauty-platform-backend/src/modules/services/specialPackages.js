const { toSlug } = require('../../utils/slug');
const AppError = require('../../utils/appError');
const repo = require('./services.repository');
const settings = require('../settings/settings.service');

const sizes = [4, 5];
const settingKey = 'customPackage';
const categoryId = 'cat_packages';
const slug = 'special-packages';

function isPackageCategory(category) {
  return category?.id === categoryId || toSlug(category?.slug) === slug || toSlug(category?.name) === slug;
}

// Keep installations that created the category with a different ID working.
function findCategory(categories) {
  return categories.find(c => c.id === categoryId) || categories.find(isPackageCategory);
}

function adminCategories(categories) {
  const existing = findCategory(categories);
  if (!existing) {
    // A previously deleted category stays hidden until explicitly enabled.
    return [{ id: categoryId, slug, name: 'Special Packages', isActive: false }, ...categories];
  }
  return categories.map(c => isPackageCategory(c) ? { ...c, slug } : c);
}

async function categoryToSave(body) {
  const categories = await repo.listCategories();
  const existing = findCategory(categories);
  if (body.id === (existing?.id || categoryId)) {
    if (body.slug !== undefined && body.slug !== slug) {
      throw new AppError('The Special Packages slug is protected.', 400);
    }
    return { ...existing, ...body, slug, isActive: body.isActive ?? existing?.isActive ?? false };
  }
  if (isPackageCategory(body) || categories.some(c => c.id === body.id && isPackageCategory(c))) {
    throw new AppError('Special Packages is reserved. Edit the existing system category.', 409);
  }
  return body;
}

const readSettings = () => settings.get(settingKey, { prices: { 4: 999, 5: 999 }, serviceIds: [] });

// Expand the original shared selection on read. Checkout compares the raw
// DynamoDB value so a booking still works before the first admin save.
function normalize(config) {
  const shared = config.serviceIds || [];
  return {
    revision: config.revision ?? 0,
    prices: config.prices,
    enabled: config.enabled || { 4: true, 5: true },
    serviceIdsBySize: config.serviceIdsBySize || { 4: shared, 5: shared },
  };
}

async function getSettings() {
  return normalize(await readSettings());
}

async function saveSettings(body) {
  const config = Array.isArray(body?.serviceIds) ? normalize(body) : body;
  const revision = config?.revision ?? 0;
  if (!Number.isSafeInteger(revision) || revision < 0) throw new AppError('Invalid package revision.', 400);
  const next = { prices: {}, enabled: {}, serviceIdsBySize: {} };
  const choices = await repo.listServices();
  const allowed = new Set(choices.filter(s => !s.isPackage).map(s => s.id));
  for (const size of sizes) {
    const price = config?.prices?.[size];
    if (!Number.isFinite(price) || price < 1 || !Number.isSafeInteger(Math.round(price * 100)) ||
        Math.round(price * 100) / 100 !== price) {
      throw new AppError(`Enter a valid Premium ${size} price of at least ₹1 with up to two decimal places.`, 400);
    }
    const enabled = config.enabled?.[size];
    const ids = config.serviceIdsBySize?.[size];
    if (typeof enabled !== 'boolean' || !Array.isArray(ids) || new Set(ids).size !== ids.length ||
        ids.some(id => !allowed.has(id))) {
      throw new AppError(`Invalid Premium ${size} settings. Reload and choose distinct services.`, 400);
    }
    next.prices[size] = price;
    next.enabled[size] = enabled;
    next.serviceIdsBySize[size] = ids;
  }
  return repo.savePackageSettings(settingKey, next, revision);
}

async function publicCategories() {
  const categories = await repo.listCategories();
  const category = findCategory(categories);
  const show = category && category.isActive !== false && Object.values((await getSettings()).enabled).some(Boolean);
  return categories.filter(c => c.isActive !== false && (!isPackageCategory(c) || (show && c === category)))
    .map(c => c === category ? { ...c, slug } : c);
}

async function catalog(services) {
  const [categories, config] = await Promise.all([repo.listCategories(), getSettings()]);
  const category = findCategory(categories);
  const active = sizes.filter(size => category && category.isActive !== false && config.enabled[size]);
  const servicesBySize = {};
  for (const size of active) {
    const selected = new Set(config.serviceIdsBySize[size]);
    servicesBySize[size] = services.filter(s => !s.isPackage && selected.has(s.id))
      .map(({ id, name, price, duration, image, isAvailable }) => ({ id, name, price, duration, image, isAvailable }));
  }
  // Older storefronts can only display a single list shared by all visible tiers.
  const common = (servicesBySize[active[0]] || []).filter(s =>
    active.every(size => config.serviceIdsBySize[size].includes(s.id)));
  return { sizes: active, prices: config.prices, servicesBySize, services: common };
}

async function checkoutConfig() {
  const [categories, raw] = await Promise.all([repo.listCategories(), readSettings()]);
  const category = findCategory(categories);
  if (!category || category.isActive === false) throw new AppError('Special packages are currently unavailable.', 400);
  return { categoryId: category.id, raw, config: normalize(raw) };
}

module.exports = {
  sizes, isPackageCategory, findCategory, adminCategories, categoryToSave,
  getSettings, saveSettings, publicCategories, catalog, checkoutConfig,
};
