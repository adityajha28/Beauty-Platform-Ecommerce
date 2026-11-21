const env = require('../src/config/env');
const config = require('../src/config/database');
if (!/^http:\/\/(localhost|127\.0\.0\.1):8000\/?$/.test(config.endpoint || '')) throw new Error('This verification script only targets DynamoDB Local');
async function main() {
  const auth = require('../src/modules/auth/auth.service');
  const result = await auth.adminLoginService(env.adminSeedEmail, env.adminSeedPassword);
  if (result.user.role !== 'admin') throw new Error('Expected admin role');
  await auth.logoutService(result.refreshToken);
  const store = require('../src/database/store');
  const TABLES = require('../src/database/tables');
  const [services, products] = await Promise.all([store.list(TABLES.SERVICES), store.list(TABLES.PRODUCTS)]);
  console.log(`Verified admin login/logout: ${result.user.email}; services: ${services.length}; products: ${products.length}`);
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
