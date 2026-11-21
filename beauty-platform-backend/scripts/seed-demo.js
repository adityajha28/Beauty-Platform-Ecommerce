// Add examples only to empty catalogs. Preserve existing admin-managed catalogs.
const store = require('../src/database/store');
const TABLES = require('../src/database/tables');
const now = new Date().toISOString();
async function main() {
  for (const [table, categoryTable, category, items] of [
    [TABLES.SERVICES, TABLES.SERVICE_CATEGORIES, { id: 'demo-facial', name: 'Facials', slug: 'facials' }, [
      { id: 'demo-gold-facial', name: 'Gold Facial', price: 1999, duration: 60, isPopular: true },
      { id: 'demo-cleanup', name: 'Glow Cleanup', price: 799, duration: 30 },
      { id: 'demo-hydra', name: 'Hydra Facial', price: 2499, duration: 60 },
    ]],
    [TABLES.PRODUCTS, TABLES.PRODUCT_CATEGORIES, { id: 'demo-skincare', name: 'Skincare', slug: 'skincare' }, [
      { id: 'demo-serum', name: 'Vitamin C Serum', price: 899, stock: 50 },
      { id: 'demo-cleanser', name: 'Gentle Cleanser', price: 399, stock: 50 },
      { id: 'demo-sunscreen', name: 'Daily Sunscreen', price: 599, stock: 50 },
    ]],
  ]) {
    const existing = await store.list(table);
    if (existing.length) { console.log(`${table}: preserved ${existing.length} existing items`); continue; }
    await store.put(categoryTable, { ...category, sortOrder: 1, isActive: true, createdAt: now, updatedAt: now });
    for (const item of items) await store.put(table, { ...item, categoryId: category.id, image: '', isActive: true, createdAt: now, updatedAt: now });
    console.log(`${table}: seeded ${items.length} demo items`);
  }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
