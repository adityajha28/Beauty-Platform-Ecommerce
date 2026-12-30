const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function publicSettings(json) {
  let settings;
  try {
    settings = JSON.parse(json);
  } catch {
    throw new Error('Invalid frontend secret JSON');
  }
  const api = settings?.REACT_APP_API_URL;
  if (typeof api !== 'string' || !URL.canParse(api) ||
      new URL(api).protocol !== 'https:' || api !== new URL(api).origin + '/api') {
    throw new Error('Expected a public HTTPS API URL ending in /api');
  }
  for (const [key, value] of Object.entries(settings)) {
    if (!/^(REACT_APP_API_URL|REACT_APP_PUBLIC_[A-Z0-9_]+)$/.test(key) ||
        typeof value !== 'string' || value.includes('\0')) {
      throw new Error('Only public frontend settings are allowed');
    }
  }
  return settings;
}

function build(run = spawnSync, nginx = process.argv.includes('--nginx')) {
  const root = path.resolve(__dirname, '..');
  for (const file of ['.env', '.env.local', '.env.production', '.env.production.local']) {
    if (fs.existsSync(path.join(root, file))) {
      throw new Error('Use a clean frontend checkout without dotenv files for build:aws');
    }
  }
  const userCli = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Amazon', 'AWSCLIV2', 'aws.exe');
  const aws = process.platform === 'win32' && fs.existsSync(userCli) ? userCli : 'aws';
  const result = run(aws, ['secretsmanager', 'get-secret-value',
    '--profile', 'oraya', '--region', 'ap-south-1', '--secret-id', 'oraya/prod/frontend',
    '--query', 'SecretString', '--output', 'text', '--no-cli-pager'], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error('Cannot read frontend settings. Check AWS CLI, oraya login and permissions.');
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(REACT_APP_|PUBLIC_URL$|ORAYA_CONFIG$|AWS_)/i.test(key)) delete env[key];
  }
  Object.assign(env, publicSettings(result.stdout));
  if (nginx) {
    if (env.REACT_APP_API_URL !== 'https://api.orayabeauty.in/api') {
      throw new Error('Verify the production API address before packaging Nginx');
    }
    env.BUILD_PATH = 'build-nginx';
    env.GENERATE_SOURCEMAP = 'false';
  }
  const child = run(process.execPath, [require.resolve('react-scripts/scripts/build')], {
    cwd: root, env, stdio: 'inherit',
  });
  process.exitCode = child.status ?? 1;
}

if (require.main === module) build();
module.exports = { publicSettings, build };
