// Run against a local Docker image, with no dependency on the backend or AWS.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();

test('read-only Nginx container serves the production build and emits sanitized access metrics', async t => {
  const id = docker('run', '--detach', '--read-only', '--cap-drop=ALL',
    '--security-opt=no-new-privileges', '--tmpfs', '/tmp:rw,noexec,nosuid,size=16m',
    '-p', '127.0.0.1::8080', process.env.FRONTEND_IMAGE || 'oraya-frontend:nginx-check');
  t.after(() => docker('rm', '--force', id));
  const base = 'http://' + docker('port', id, '8080/tcp');
  const get = (uri, opts) => fetch(base + uri, { signal: AbortSignal.timeout(5000), ...opts });
  for (let i = 0; i < 30; i++) {
    if (await get('/healthz', { method: 'HEAD' }).then(r => r.ok, () => false)) break;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  assert.equal(docker('exec', id, 'id', '-u'), '101');
  assert.match(docker('exec', id, 'wget', '-qO-', 'http://127.0.0.1:8081/nginx_status'), /Active connections/);
  const page = await get('/');
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'no-cache');
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  const html = await page.text();
  assert.match(html, /<div id="root"/);
  for (const uri of ['/admin/login', '/bookings/test-booking?code=private-marker', '/services/']) {
    assert.equal(await (await get(uri)).text(), html);
  }
  for (const ext of ['js', 'css']) {
    const uri = html.match(new RegExp('/static/' + ext + '/main\\.[a-f0-9]+\\.' + ext))[0];
    const asset = await get(uri, { headers: { 'accept-encoding': 'gzip' } });
    assert.equal(asset.status, 200);
    assert.equal(asset.headers.get('content-encoding'), 'gzip');
    assert.match(asset.headers.get('vary'), /Accept-Encoding/i);
    assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    const text = await asset.text();
    if (ext === 'js') assert.ok(text.includes('https://api.orayabeauty.in/api'));
    const plain = await get(uri, { headers: { 'accept-encoding': 'identity' } });
    assert.equal(await plain.text(), text);
    assert.ok(Number(asset.headers.get('content-length')) < Number(plain.headers.get('content-length')));
    const cached = await get(uri, { headers: { 'accept-encoding': 'identity', 'if-none-match': plain.headers.get('etag') } });
    assert.equal(cached.status, 304);
  }
  const image = await get('/images/oraya-hero-portrait.jpeg', { method: 'HEAD' });
  assert.match(image.headers.get('cache-control'), /max-age=3600/);
  for (const uri of ['/api/auth', '/media/a.jpg', '/nginx_status', '/.env', '/static/js/missing.12345678.js', '/no.map']) {
    const missing = await get(uri);
    assert.equal(missing.status, 404, uri);
    assert.equal(missing.headers.get('cache-control'), 'no-store');
  }
  assert.equal((await get('/checkout', { method: 'POST' })).status, 405);
  const logs = docker('logs', id);
  assert.doesNotMatch(logs, /private-marker|test-booking/);
  const metrics = logs.split('\n').filter(line => line.startsWith('{')).map(JSON.parse);
  assert.ok(metrics.some(m => m.category === 'versioned' && m.encoding === 'gzip' && m.bytes > 0));
  assert.ok(metrics.some(m => m.status === 404 && Number.isFinite(m.seconds)));
});
