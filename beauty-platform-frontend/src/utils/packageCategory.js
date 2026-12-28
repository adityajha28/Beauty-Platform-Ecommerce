export const PACKAGES_SLUG = 'special-packages';

export function isPackagesCategory(category) {
  return category?.slug === PACKAGES_SLUG || category?.id === 'cat_packages' || category?.name === 'Special Packages';
}
