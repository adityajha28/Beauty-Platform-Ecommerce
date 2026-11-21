const { v4: uuidv4 } = require('uuid');
const repo = require('./content.repository');
const AppError = require('../../utils/appError');

const COLLECTIONS = {
  offers: 'offers',
  heroSlides: 'hero-slides',
  makeupBanners: 'makeup-banners',
  reviews: 'reviews',
};

exports.getPublicOffers = () => repo.list(COLLECTIONS.offers, { activeOnly: true });
exports.getPublicHeroSlides = () => repo.list(COLLECTIONS.heroSlides, { activeOnly: true });
exports.getPublicMakeupBanners = () => repo.list(COLLECTIONS.makeupBanners, { activeOnly: true });
exports.getApprovedReviews = async () => {
  return require('../reviews/reviews.service').approved();
};

exports.adminList = (collection) => repo.list(collection);
exports.adminSave = async (collection, body) => {
  if (collection === COLLECTIONS.offers) {
    const link = body.link || '/services';
    if (typeof link !== 'string' || !/^\/(services|products)(\?[^#]*)?$/.test(link)) throw new AppError('Choose Services or Products as the offer destination.', 400);
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    const discountPercent = body.discountPercent === '' || body.discountPercent == null ? undefined : Number(body.discountPercent);
    if ((code && !/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code)) ||
        ((code || discountPercent !== undefined) && (!Number.isInteger(discountPercent) || discountPercent < 1 || discountPercent > 100))) {
      throw new AppError('A coupon needs a 3–32 character code and a discount from 1–100%.', 400);
    }
    if (code) {
      const [existing, rules] = await Promise.all([repo.list(COLLECTIONS.offers), require('../settings/settings.service').getOffers()]);
      if (existing.some((item) => item.id !== body.id && item.code?.trim().toUpperCase() === code) || Object.values(rules).some((rule) => rule.code === code)) {
        throw new AppError('This coupon code is already used by another offer. Choose a unique code.', 400);
      }
    }
    body = { ...body, code, discountPercent, link };
  }
  if (!body.id && !body.title && !body.name && !body.text) {
    throw new AppError('Invalid content payload', 400);
  }
  const id = body.id || `${collection.slice(0, 3)}_${uuidv4().slice(0, 8)}`;
  return repo.upsert(collection, { ...body, id });
};
exports.adminDelete = (collection, id) => repo.remove(collection, id);

exports.submitReview = (body, userId) => require('../reviews/reviews.service').submit(body, userId);

exports.COLLECTIONS = COLLECTIONS;
