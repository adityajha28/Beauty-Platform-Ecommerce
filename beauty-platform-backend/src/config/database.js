const path = require('node:path');
if (!require('./applicationSecret')(process.env)) {
  require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });
}

const production = process.env.NODE_ENV === 'production';
const endpoint = process.env.DYNAMODB_ENDPOINT?.trim() || undefined;
const region = process.env.DYNAMODB_REGION || process.env.AWS_REGION || (production ? undefined : 'local');
if (production && (!region?.trim() || region.trim() === 'local')) throw new Error('Set a managed AWS region in production');
if (production && endpoint) throw new Error('Remove DYNAMODB_ENDPOINT when using managed DynamoDB in production');

// Managed AWS uses the SDK credential chain (including IAM roles and session tokens).
const local = !production && (!endpoint || /^https?:\/\/(localhost|127\.0\.0\.1|dynamodb)(:\d+)?\/?$/.test(endpoint));
module.exports = {
  region,
  ...(local || endpoint ? { endpoint: endpoint || 'http://localhost:8000' } : {}),
  ...(local ? { credentials: { accessKeyId: 'local', secretAccessKey: 'local' } } : {}),
};
