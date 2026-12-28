const services = require('../services/services.service');
const AppError = require('../../utils/appError');

// Store visibility and the temporary order pause are independent.
async function requireStore({ ordering = false } = {}) {
  const ops = await services.getOperations();
  if (ops.productStoreEnabled !== true) throw new AppError('Our product store is coming soon.', 403);
  if (ordering && ops.productsOpen === false) throw new AppError(ops.productMessage || 'Product orders are paused', 403);
}

function storefront(req, res, next) {
  res.set('Cache-Control', 'no-store');
  return requireStore().then(() => next(), next);
}

function isProduct(item) {
  return item.type === 'product' || item.targetType === 'product' ||
    /^\/(products|orders|wishlist)([/?#]|$)/i.test(item.link || item.ctaLink || item.url || '');
}

async function publicItems(items) {
  if (!items.some(isProduct) || (await services.getOperations()).productStoreEnabled) return items;
  return items.filter(item => !isProduct(item));
}

module.exports = { requireStore, storefront, publicItems };
