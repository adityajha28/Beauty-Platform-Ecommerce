const router = require('express').Router();
const multer = require('multer');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { adminAuth } = require('../../middleware/adminAuth.middleware');
const { asyncRoute } = require('../../utils/http');
const AppError = require('../../utils/appError');
const directory = path.resolve(__dirname, '../../../uploads');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 } });
router.post('/media', adminAuth, upload.single('image'), asyncRoute(async (req, res) => {
  const buffer = req.file?.buffer;
  let extension;
  if (buffer?.length > 12) {
    if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) extension = 'png';
    else if (buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) extension = 'jpg';
    else if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') extension = 'webp';
    else if (['GIF87a', 'GIF89a'].includes(buffer.toString('ascii', 0, 6))) extension = 'gif';
  }
  if (!extension) throw new AppError('Upload a PNG, JPEG, GIF or WebP image (maximum 5 MB)', 400);
  const name = `${randomUUID()}.${extension}`;
  const storage = process.env.MEDIA_STORAGE || (process.env.S3_BUCKET ? 's3' : 'local');
  if (!['local', 's3'].includes(storage)) throw new AppError('Invalid media storage configuration', 503);
  if (storage === 's3') {
    const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
    if (!process.env.S3_BUCKET || !process.env.S3_PUBLIC_BASE_URL) throw new AppError('S3_BUCKET and S3_PUBLIC_BASE_URL are required for media delivery', 503);
    const s3 = new S3Client({ region: process.env.S3_REGION || process.env.AWS_REGION || process.env.DYNAMODB_REGION });
    const key = `media/${name}`;
    try {
      await s3.send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, Body: buffer,
        ContentType: { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' }[extension],
        CacheControl: 'public, max-age=31536000, immutable' }));
    } finally { s3.destroy(); }
    return res.status(201).json({ image: { url: `${process.env.S3_PUBLIC_BASE_URL.replace(/\/$/, '')}/${key}` } });
  }
  if (process.env.NODE_ENV === 'production') throw new AppError('Configure S3 media storage before uploading images', 503);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, name), buffer, { flag: 'wx' });
  const base = (process.env.MEDIA_PUBLIC_BASE_URL || `${process.env.PUBLIC_API_ORIGIN || `${req.protocol}://${req.get('host')}`}/media`).replace(/\/$/, '');
  res.status(201).json({ image: { url: `${base}/${name}` } });
}));
module.exports = { router, directory };
