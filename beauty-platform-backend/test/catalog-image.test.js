const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { once } = require('node:events');
const express = require('express');
const { catalogImage } = require('../src/modules/media/catalogImage');

const name = '96fc56bd-32e6-4902-9764-e64747945f8b.jpg';
async function setup(t, send) {
  const app = express();
  app.get('/media/:name', catalogImage({ bucket: 'fixture', client: { send } }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return (path, opts) => fetch('http://127.0.0.1:' + server.address().port + '/media/' + path, opts);
}

test('catalog serves immutable images from the private prefix and supports HEAD and 304', async t => {
  const get = await setup(t, async cmd => {
    assert.deepEqual(cmd.input, { Bucket: 'fixture', Key: 'media/' + name });
    return { Body: cmd.constructor.name === 'HeadObjectCommand' ? undefined : Readable.from(['bytes']),
      ContentType: 'image/jpeg', ContentLength: 5, ETag: '"version"' };
  });
  const r = await get(name);
  assert.equal(await r.text(), 'bytes');
  assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.match(r.headers.get('cache-control'), /immutable/);
  assert.equal((await get(name, { method: 'HEAD' })).headers.get('content-length'), '5');
  // Node fetch adds no-cache to conditional requests unless a cache policy is supplied.
  const headers = { 'If-None-Match': '"version"', 'Cache-Control': 'max-age=0' };
  assert.equal((await get(name, { headers })).status, 304);
});

test('unrecognized names never reach S3 and failed reads cannot be cached', async t => {
  let reads = 0;
  const get = await setup(t, async () => {
    reads++;
    if (reads === 1) throw Object.assign(new Error('private details'), { $metadata: { httpStatusCode: 403 } });
    return { Body: Readable.from(['text']), ContentType: 'text/html', ContentLength: 4 };
  });
  for (const bad of ['private.txt', name + '.html', 'folder%2F' + name]) assert.equal((await get(bad)).status, 404);
  assert.equal(reads, 0);
  for (let i = 0; i < 2; i++) {
    const r = await get(name);
    assert.equal(r.status, 404);
    assert.doesNotMatch(await r.text(), /private details/);
    assert.equal(r.headers.get('cache-control'), 'no-store');
  }
});
