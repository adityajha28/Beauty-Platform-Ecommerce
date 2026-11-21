const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const target = path.join(root, '.env');
if (fs.existsSync(target)) {
  console.log('Existing .env preserved.');
} else {
  const template = fs.readFileSync(path.join(root, '.env.example'), 'utf8')
    .replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${randomBytes(48).toString('hex')}`)
    .replace(/^JWT_REFRESH_SECRET=.*$/m, `JWT_REFRESH_SECRET=${randomBytes(48).toString('hex')}`)
    .replace(/^ADMIN_SEED_EMAIL=.*$/m, 'ADMIN_SEED_EMAIL=admin.local@orayabeauty.in')
    .replace(/^ADMIN_SEED_PASSWORD=.*$/m, `ADMIN_SEED_PASSWORD=${randomBytes(18).toString('base64url')}aA1!`);
  fs.writeFileSync(target, template, { flag: 'wx', mode: 0o600 });
  console.log('Created local .env with random secrets and an admin seed password. Open .env locally to view it.');
}
