const contentService = require('./content.service');
const { publicItems, requireStore } = require('../products/productStore');

const sendItems = (res, items) => res.json({ items });

exports.listOffers = async (req, res, next) => {
  try {
    sendItems(res, await publicItems(await contentService.getPublicOffers()));
  } catch (e) {
    next(e);
  }
};

exports.listHeroSlides = async (req, res, next) => {
  try {
    sendItems(res, await publicItems(await contentService.getPublicHeroSlides()));
  } catch (e) {
    next(e);
  }
};

exports.listMakeupBanners = async (req, res, next) => {
  try {
    sendItems(res, await publicItems(await contentService.getPublicMakeupBanners()));
  } catch (e) {
    next(e);
  }
};

exports.listReviews = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    sendItems(res, await publicItems(await contentService.getApprovedReviews()));
  } catch (e) {
    next(e);
  }
};

exports.submitReview = async (req, res, next) => {
  try {
    if (req.body.targetType === 'product') await requireStore();
    const review = await require('../reviews/reviews.service').submit(req.body, req.user.userId);
    res.status(201).json({ message: 'Review submitted for approval', review });
  } catch (e) {
    next(e);
  }
};

/* Admin */
exports.adminList = (collection) => async (req, res, next) => {
  try {
    if (collection === 'reviews') res.set('Cache-Control', 'no-store');
    sendItems(res, await contentService.adminList(collection));
  } catch (e) {
    next(e);
  }
};

exports.adminSave = (collection) => async (req, res, next) => {
  try {
    const item = collection === 'reviews'
      ? await require('../reviews/reviews.service').moderate(req.params.id, req.body, req.user.userId)
      : await contentService.adminSave(collection, { ...req.body, ...(req.params.id ? { id: req.params.id } : {}) });
    res.json({ item });
  } catch (e) {
    next(e);
  }
};

exports.adminDelete = (collection) => async (req, res, next) => {
  try {
    await contentService.adminDelete(collection, req.params.id);
    res.json({ message: 'Deleted' });
  } catch (e) {
    next(e);
  }
};
