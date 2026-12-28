// Product links may come from CMS promotions as well as the app router.
export function isProductDestination(url) {
  if (!url) return false;
  try {
    const { pathname, searchParams } = new URL(url, window.location.origin);
    const path = decodeURIComponent(pathname).toLowerCase().replace(/\/+$/, '');
    return /^\/(products|orders|wishlist)(\/|$)/.test(path) ||
      (path === '/checkout' && searchParams.get('type') === 'product') ||
      (path === '/checkout/success' && searchParams.get('type') !== 'booking') ||
      (path === '/profile' && searchParams.get('tab') === 'orders') ||
      (path === '/cart' && searchParams.get('tab') === 'products');
  } catch { return false; }
}

export function isProductContent(item) {
  return item.type === 'product' || item.targetType === 'product' ||
    isProductDestination(item.link || item.ctaLink || item.url);
}
