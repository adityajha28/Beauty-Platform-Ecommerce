const { S3Client, GetObjectCommand, HeadObjectCommand } = require('@aws-sdk/client-s3');
const { pipeline } = require('node:stream/promises');
const { asyncRoute } = require('../../utils/http');

// Only serve the random filenames created by the admin image uploader.
const filename = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(png|jpg|webp|gif)$/;
const types = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };

function catalogImage({
  bucket = process.env.S3_BUCKET,
  client = new S3Client({ region: process.env.S3_REGION || process.env.AWS_REGION || process.env.DYNAMODB_REGION }),
} = {}) {
  return asyncRoute(async (req, res) => {
    const name = req.params.name;
    const match = filename.exec(name);
    res.set('Cache-Control', 'no-store');
    if (!match) return res.sendStatus(404);
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    const Command = req.method === 'HEAD' ? HeadObjectCommand : GetObjectCommand;
    const params = { Bucket: bucket, Key: 'media/' + name };
    let object;
    try {
      object = await client.send(new Command(params), {
        abortSignal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      });
    } catch (error) {
      if (res.destroyed) return;
      // Without ListBucket, S3 also uses 403 for absent keys.
      if ([403, 404].includes(error.$metadata?.httpStatusCode)) return res.sendStatus(404);
      console.error('Catalog image read failed', error.$metadata?.httpStatusCode);
      return res.sendStatus(502);
    }
    if (object.ContentType !== types[match[1]] || !object.ContentLength || object.ContentLength > 5 * 1024 * 1024) {
      object.Body?.destroy();
      return res.sendStatus(404);
    }
    res.set({
      'Content-Type': object.ContentType,
      'Content-Length': String(object.ContentLength),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
    if (object.ETag) res.set('ETag', object.ETag);
    if (req.fresh || req.method === 'HEAD') {
      object.Body?.destroy();
      return res.status(req.fresh ? 304 : 200).end();
    }
    await pipeline(object.Body, res);
  });
}

module.exports = { catalogImage };
