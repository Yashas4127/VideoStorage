import { Account, ApiKey } from './db.js';
import { decrypt, safeEqual } from './crypto.js';
import { createSignature } from 'ourcloud-sdk';

const SAFE_ID = /^[a-zA-Z0-9_-]{1,100}$/;

export async function checkUploadSignature(query) {
  const { cloud, public_id, api_key, max_bytes, expires, signature } = query;

  if (!cloud || !public_id || !api_key || !max_bytes || !expires || !signature) {
    return { ok: false, status: 400, error: 'This upload URL is incomplete' };
  }
  if (!SAFE_ID.test(public_id)) {
    return { ok: false, status: 400, error: 'Invalid public_id' };
  }
  const maxBytes = Number(max_bytes);
  const expiresAt = Number(expires);
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    return { ok: false, status: 400, error: 'Invalid max_bytes' };
  }
  if (!Number.isSafeInteger(expiresAt) || expiresAt < 1) {
    return { ok: false, status: 400, error: 'Invalid expires' };
  }
  if (Date.now() / 1000 > expiresAt) {
    return { ok: false, status: 401, error: 'This upload URL has expired' };
  }

  const key = await ApiKey.findOne({ apiKey: api_key });
  if (!key || key.status !== 'active' || key.cloudName !== cloud) {
    return { ok: false, status: 401, error: 'Invalid upload URL' };
  }
  const account = await Account.findOne({ cloudName: cloud }).select('status');
  if (!account || account.status === 'suspended') {
    return { ok: false, status: 403, error: 'This account is suspended or unavailable' };
  }
  if (!['admin', 'upload'].includes(key.role)) {
    return { ok: false, status: 403, error: `A "${key.role}" key cannot sign uploads` };
  }

  const expected = createSignature(
    { action: 'upload', cloud, public_id, api_key, max_bytes, expires },
    decrypt(key.secretEncrypted),
  );
  if (!safeEqual(signature, expected)) {
    return { ok: false, status: 401, error: 'Invalid signature: the URL was changed' };
  }

  return { ok: true, cloud, publicId: public_id };
}

// Checks a signed upload URL, step by step
export async function requireValidSignature(req, res, next) {
  const check = await checkUploadSignature(req.query);
  if (!check.ok) return res.status(check.status).json({ error: check.error });

  if (req.method === 'PUT') {
    const size = Number(req.headers['content-length']);
    if (!size) return res.status(411).json({ error: 'Content-Length header is required' });
    if (size > Number(req.query.max_bytes)) {
      return res.status(413).json({ error: `File is ${size} bytes, this URL allows at most ${req.query.max_bytes}` });
    }
  }

  req.cloudName = check.cloud;
  req.publicId = check.publicId;
  next();
}