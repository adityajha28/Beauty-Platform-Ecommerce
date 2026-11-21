import API from "./api";
import cmsStorage, {
  getPublished,
  getOperationsStatus,
  setOperationsStatus,
  KEYS,
} from "./cmsStorage";

async function fetchOrLocal(apiCall, storageKey, publishedOnly = true) {
  try {
    const { data } = await apiCall();
    const list = data?.items ?? data ?? [];
    if (Array.isArray(list) && list.length) {
      cmsStorage.set(storageKey, list);
      return publishedOnly ? list.filter((x) => x.isActive !== false) : list;
    }
  } catch {
    /* fallback */
  }
  return publishedOnly ? getPublished(storageKey) : cmsStorage.get(storageKey);
}

export const getServiceCategories = () =>
  fetchOrLocal(() => API.get("/cms/service-categories"), KEYS.serviceCategories);

export const getServices = () =>
  fetchOrLocal(() => API.get("/cms/services"), KEYS.services);

export const getProductCategories = () =>
  fetchOrLocal(() => API.get("/cms/product-categories"), KEYS.productCategories);

export const getProducts = () =>
  fetchOrLocal(() => API.get("/cms/products"), KEYS.products);

export const getOffers = () =>
  fetchOrLocal(() => API.get("/cms/offers"), KEYS.offers);

// Marketing must reflect admin changes, including an intentionally empty feed.
export const getHeroOffers = async () => {
  const { data } = await API.get('/cms/hero-offers');
  return Array.isArray(data?.items) ? data.items : [];
};

export const getFooterSettings = async () => (await API.get('/cms/footer')).data.footer;

export const getHeroSlides = () =>
  fetchOrLocal(() => API.get("/cms/hero-slides"), KEYS.heroSlides);

export const getMakeupBanners = () =>
  fetchOrLocal(() => API.get("/cms/makeup-banners"), KEYS.makeupBanners);

export async function getOperations() {
  try {
    const { data } = await API.get("/cms/operations");
    const status = data?.operations ?? data;
    if (status && typeof status === "object") {
      setOperationsStatus(status);
    }
  } catch {
    /* fallback to local cache */
  }
  return getOperationsStatus();
}

export const getApprovedReviews = async () => {
  const { data } = await API.get('/cms/reviews', { skipAuthRedirect: true });
  return (data.items || []).filter((review) => review.status === 'approved' && review.isActive === true);
};

export async function submitReview(payload) {
  const { data } = await API.post('/reviews', payload, { authRole: 'customer' });
  return data.review;
}
