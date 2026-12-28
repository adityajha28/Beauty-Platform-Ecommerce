export function cartSavings(items) {
  return items.reduce((sum, item) => {
    const original = item.originalPrice || item.original || item.price;
    return sum + Math.max(0, original - item.price) * item.quantity;
  }, 0);
}
