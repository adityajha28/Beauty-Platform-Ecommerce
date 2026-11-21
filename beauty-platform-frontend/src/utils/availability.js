export function isUnavailable(item, type = 'service') {
  return item?.isAvailable === false || item?.isActive === false || (type === 'product' && item?.stock != null && Number(item.stock) <= 0);
}
