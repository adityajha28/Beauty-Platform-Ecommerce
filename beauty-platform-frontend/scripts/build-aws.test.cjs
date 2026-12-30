const { test } = require('node:test');
const assert = require('node:assert/strict');
const { publicSettings, build } = require('./build-aws.cjs');
const config = { REACT_APP_API_URL: 'https://api.example.com/api', REACT_APP_PUBLIC_NEW_FLAG: 'false' };

test('AWS build supports public settings and rejects server-only variables', () => {
  assert.deepEqual(publicSettings(JSON.stringify(config)), config);
  for (const key of ['JWT_SECRET', 'REACT_APP_ACCESS_TOKEN', 'AWS_SECRET_ACCESS_KEY', 'NODE_OPTIONS']) {
    assert.throws(() => publicSettings(JSON.stringify({ ...config, [key]: 'private' })), /Only public/);
  }
});

test('invalid secret text and unsafe API addresses are rejected without echoing them', () => {
  for (const raw of ['private', 'null', '{}', ...['http://example.org/api', 'https://private@example.org/api',
    'https://example.org/api?token=private'].map(REACT_APP_API_URL => JSON.stringify({ REACT_APP_API_URL }))]) {
    assert.throws(() => publicSettings(raw), error => !error.message.includes('private'));
  }
});

test('AWS build reads only the public entry and stops if retrieval fails', () => {
  assert.throws(() => build((command, args) => {
    assert.equal(args[args.indexOf('--secret-id') + 1], 'oraya/prod/frontend');
    return { status: 1 };
  }), /Cannot read frontend/);
});

test('Nginx packaging isolates the production bundle, with source maps disabled', () => {
  const run = api => (command, args, options) => {
    if (args[0] === 'secretsmanager') return { status: 0, stdout: JSON.stringify({ REACT_APP_API_URL: api }) };
    assert.equal(options.env.BUILD_PATH, 'build-nginx');
    assert.equal(options.env.GENERATE_SOURCEMAP, 'false');
    assert.equal(options.env.REACT_APP_API_URL, api);
    return { status: 0 };
  };
  assert.throws(() => build(run('https://example.org/api'), true), /production API/);
  build(run('https://api.orayabeauty.in/api'), true);
});
