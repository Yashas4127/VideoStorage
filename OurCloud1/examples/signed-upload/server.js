import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createUploadUrl, newPublicId } from 'ourcloud-sdk';

const app = express();
app.use(express.json());

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const requiredEnvironment = [
  'OURCLOUD_GATEWAY_URL',
  'OURCLOUD_CLOUD_NAME',
  'OURCLOUD_API_KEY',
  'OURCLOUD_API_SECRET',
];
for (const name of requiredEnvironment) {
  if (!process.env[name]) throw new Error(`Missing required environment variable: ${name}`);
}

app.post('/api/signed-upload-url', (req, res) => {
  const maxBytes = Number(req.body?.maxBytes);
  const expiresInSeconds = req.body?.expiresInSeconds === undefined
    ? 3600
    : Number(req.body.expiresInSeconds);

  if (!Number.isInteger(maxBytes) || maxBytes < 1) {
    return res.status(400).json({ error: 'maxBytes must be a positive integer' });
  }
  if (!Number.isInteger(expiresInSeconds) || expiresInSeconds < 1) {
    return res.status(400).json({ error: 'expiresInSeconds must be a positive integer' });
  }

  const publicId = req.body?.publicId || newPublicId();
  const signedUploadUrl = createUploadUrl({
    gatewayUrl: process.env.OURCLOUD_GATEWAY_URL,
    cloudName: process.env.OURCLOUD_CLOUD_NAME,
    apiKey: process.env.OURCLOUD_API_KEY,
    apiSecret: process.env.OURCLOUD_API_SECRET,
    publicId,
    maxBytes,
    expiresInSeconds,
  });

  res.json({ publicId, signedUploadUrl, expiresInSeconds });
});

app.use(express.static(path.join(__dirname, 'public')));

const port = Number(process.env.PORT || 4000);
app.listen(port, () => {
  console.log(`Signed-upload example running at http://localhost:${port}`);
});
