const { v4: uuidv4 } = require('uuid');
const repo = require('./services.repository');
const packages = require('./specialPackages');
const { toSlug } = require('../../utils/slug');
const AppError = require('../../utils/appError');

function mapServiceForPublic(service, category) {
  return {
    id: service.id,
    isAvailable: service.isAvailable !== false,
    name: service.name,
    price: service.price,
    originalPrice: service.originalPrice || Math.round(service.price * 1.25),
    duration: service.duration ? `${service.duration} mins` : service.durationLabel || '45 mins',
    rating: service.rating || '4.8',
    reviews: service.reviews ?? 120,
    image: service.image,
    description: service.description || '',
    details: service.details || '', included: service.included || '', preparation: service.preparation || '',
    itemType: 'service',
    category: category?.name || service.categoryName || '',
    categoryId: service.categoryId,
    isPopular: !!service.isPopular,
  };
}

exports.getPublicCategories = packages.publicCategories;

exports.getPublicServices = () => repo.listServices({ activeOnly: true });

exports.getServicesByCategoryParam = async (categoryParam) => {
  if (!categoryParam) return [];

  const category = await repo.findCategoryBySlugOrName(categoryParam);
  if (!category || packages.isPackageCategory(category)) return [];

  const services = await repo.listServices({
    activeOnly: true,
    categoryId: category.id,
  });

  return services.map((s) => mapServiceForPublic(s, category));
};

exports.searchServices = async (query) => {
  const q = String(query || '').trim().toLowerCase();
  if (!q || q.length < 2) return [];

  const [services, categories] = await Promise.all([
    repo.listServices({ activeOnly: true }),
    repo.listCategories({ activeOnly: true }),
  ]);

  const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));

  return services
    .filter((s) => {
      const catName = catMap[s.categoryId]?.name?.toLowerCase() || '';
      return (
        s.name?.toLowerCase().includes(q) ||
        s.description?.toLowerCase().includes(q) ||
        catName.includes(q)
      );
    })
    .map((s) => mapServiceForPublic(s, catMap[s.categoryId]));
};

exports.getPopularServices = async (limit = 6) => {
  const [services, categories] = await Promise.all([
    repo.listServices({ activeOnly: true }),
    repo.listCategories({ activeOnly: true }),
  ]);
  const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));
  const popular = services.filter((s) => s.isPopular);
  const list = (popular.length ? popular : services).slice(0, limit);
  return list.map((s) => mapServiceForPublic(s, catMap[s.categoryId]));
};

exports.getPackageSettings = packages.getSettings;
exports.savePackageSettings = packages.saveSettings;

exports.getPackages = async () => {
  const services = await repo.listServices({ activeOnly: true });
  return {
    items: services.filter(s => s.isPackage).map(s => mapServiceForPublic(s, null)),
    customPackage: await packages.catalog(services),
  };
};

exports.getOperations = async () => {
  const stored = await repo.getOperations();
  return {
    revision: 0,
    servicesOpen: true,
    productsOpen: true,
    serviceMessage: 'Service bookings are temporarily paused. Please check back soon.',
    productMessage: 'Product orders are temporarily paused. Please check back soon.',
    globalBanner: '',
    ...stored,
    productStoreEnabled: stored?.productStoreEnabled === true,
  };
};

/* ── Admin ── */

exports.adminListCategories = async () => packages.adminCategories(await repo.listCategories());
exports.adminListServices = () => repo.listServices();

exports.adminSaveCategory = async (body) => {
  if (!body.name?.trim()) throw new AppError('Category name is required', 400);
  const id = body.id || `cat_${uuidv4().slice(0, 8)}`;
  if (body.isActive !== undefined && typeof body.isActive !== 'boolean') throw new AppError('Invalid category status', 400);
  const category = await packages.categoryToSave({ ...body, id, name: body.name.trim() });
  return repo.upsertCategory({ ...category, slug: category.slug || toSlug(category.name) });
};

exports.adminDeleteCategory = async (id) => {
  if (packages.isPackageCategory(await repo.getCategoryById(id)) || packages.isPackageCategory({ id })) {
    throw new AppError('Special Packages is protected. Disable the category instead.', 409);
  }
  const services = await repo.listServices({ categoryId: id });
  if (services.length) {
    throw new AppError('Remove or reassign services in this category first', 409);
  }
  await repo.deleteCategory(id);
};

exports.adminSaveService = async (body) => {
  for (const key of ['details', 'included', 'preparation']) {
    if (body[key] !== undefined && (typeof body[key] !== 'string' || body[key].length > 5000)) throw new AppError(`Invalid ${key}: maximum 5000 characters`, 400);
  }
  for (const field of ['details', 'included', 'preparation']) {
    if (body[field] !== undefined && (typeof body[field] !== 'string' || body[field].length > 4000)) throw new AppError(`Invalid ${field} (maximum 4000 characters)`, 400);
  }
  if (body.isAvailable !== undefined && typeof body.isAvailable !== 'boolean') throw new AppError('Invalid availability', 400);
  if (!body.name?.trim()) throw new AppError('Service name is required', 400);
  if (!body.categoryId) throw new AppError('Category is required', 400);

  const category = await repo.getCategoryById(body.categoryId);
  if (!category) throw new AppError('Category not found', 404);
  if (packages.isPackageCategory(category)) {
    throw new AppError('Choose a regular category, then manage package eligibility under Special Packages.', 400);
  }

  const id = body.id || `svc_${uuidv4().slice(0, 8)}`;
  return repo.upsertService({
    ...body,
    id,
    name: body.name.trim(),
    categoryName: category.name,
  });
};

exports.adminDeleteService = (id) => repo.deleteService(id);

exports.adminGetOperations = () => exports.getOperations();

exports.adminUpdateOperations = async (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AppError('Invalid operations settings', 400);
  const current = await exports.getOperations();
  if (body.revision !== undefined && body.revision !== current.revision) {
    throw new AppError('Operations changed in another session. Reload before saving.', 409);
  }
  const next = { ...current };
  for (const key of ['servicesOpen', 'productsOpen', 'productStoreEnabled', 'serviceMessage', 'productMessage', 'globalBanner']) {
    if (!Object.hasOwn(body, key)) continue;
    if (typeof body[key] !== typeof current[key]) throw new AppError('Invalid setting for ' + key, 400);
    next[key] = body[key];
  }
  return repo.setOperations(next);
};

async function resolvePackage(item, config) {
  const ids = item.packageServiceIds;
  if (!Array.isArray(ids) || !packages.sizes.includes(ids.length) || new Set(ids).size !== ids.length ||
      ids.some((id) => typeof id !== 'string' || !id.trim() || id.length > 200)) {
    throw new AppError('Choose exactly 4 or 5 different services for the special package.', 400);
  }
  if (!config.enabled[ids.length]) throw new AppError(`Premium ${ids.length} is currently disabled.`, 400);
  if (ids.some(id => !config.serviceIdsBySize[ids.length].includes(id))) {
    throw new AppError('The package selection has changed. Rebuild your package with the listed services.', 400);
  }
  const selected = await Promise.all(ids.map((id) => repo.getServiceById(id)));
  if (selected.some((service) => !service || service.isActive === false || service.isAvailable === false || service.isPackage)) {
    throw new AppError('A selected package service is unavailable. Rebuild the package and try again.', 400);
  }
  return {
    id: item.id,
    name: `Premium ${ids.length} (${ids.length} services)`,
    price: config.prices[ids.length],
    duration: selected.reduce((total, service) => total + (Number(service.duration) || 0), 0),
    quantity: item.quantity,
    packageServiceIds: ids,
    selectedServices: selected.map((service) => ({ id: service.id, name: service.name })),
  };
}

exports.resolveServicesFromCartItems = async (items = []) => {
  const resolved = [];
  let subtotal = 0;
  let packageSettings;

  for (const item of items) {
    if (item.id === 'special-pkg' || item.id.startsWith('special-pkg:')) {
      if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 100) throw new AppError('Invalid package quantity', 400);
      if (!packageSettings) packageSettings = await packages.checkoutConfig();
      const packageItem = await resolvePackage(item, packageSettings.config);
      resolved.push(packageItem);
      subtotal += packageItem.price * packageItem.quantity;
      continue;
    }
    const dbService = await repo.getServiceById(item.id);
    if (!dbService || dbService.isActive === false || dbService.isAvailable === false) {
      throw new AppError(`Service unavailable: ${item.name || item.id}`, 400);
    }

    const qty = item.quantity;
    if (!Number.isInteger(qty) || qty < 1 || qty > 100 || !Number.isFinite(dbService.price) || dbService.price < 0) throw new AppError('Invalid service price or quantity', 400);
    const lineTotal = dbService.price * qty;
    subtotal += lineTotal;
    resolved.push({
      ...item,
      id: dbService.id,
      name: dbService.name,
      price: dbService.price,
      duration: dbService.duration,
      image: dbService.image,
      quantity: qty,
      resolvedPrice: dbService.price,
    });
  }

  return { resolved, subtotal, packageSettings };
};
