import express from 'express';
import crypto from 'node:crypto';
import { requireValidSignature } from '../signature.js';
import { Blob, Video } from '../db.js';
import { cluster } from '../cluster.js';
import { publish, requestCheck } from '../kafka.js';
import { waitForQuorum } from '../../shared/cluster.js';
import { pickReplicaNodes } from '../../shared/placement.js';
import { WRITE_QUORUM } from '../../shared/settings.js';
import { releaseUploadBytes, reserveUploadBytes } from '../uploadQuota.js';

export const signedUploadRouter = express.Router();

// CORS: the Browser runs on Aman's website (another origin), and uploads to us.
// Browsers block that unless WE say it's allowed.
function allowBrowsers(req, res, next) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Checksum-SHA256');
  if (req.method === 'OPTIONS') return res.status(204).end(); // the browser's "may I?" question
  next();
}

signedUploadRouter.use('/signed-upload', allowBrowsers);

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

// START: Aman's demo sends POST to the signed URL.
signedUploadRouter.post('/signed-upload', requireValidSignature, express.json(), async (req, res) => {
  const totalSize = Number(req.body?.totalSize);
  if (!Number.isSafeInteger(totalSize) || totalSize < 1) {
    return res.status(400).json({ error: 'totalSize is required' });
  }
  if (totalSize > Number(req.query.max_bytes)) {
    return res.status(413).json({ error: `File is ${totalSize} bytes, this URL allows at most ${req.query.max_bytes}` });
  }

  const reservation = await reserveUploadBytes(req.query.cloud, totalSize);
  if (!reservation.ok) return res.status(reservation.status).json({ error: reservation.error });
  const uploadToken = crypto.randomBytes(32).toString('base64url');

  try {
    await Video.create({
      cloudName: req.query.cloud,
      publicId: req.query.public_id,
      totalSize,
      chunkSize: totalSize,
      totalChunks: 1,
      uploadTokenHash: sha256(uploadToken),
      lastActivityAt: new Date(),
    });
  } catch (error) {
    await releaseUploadBytes(req.query.cloud, totalSize);
    if (error.code === 11000) return res.status(409).json({ error: 'This upload was already started' });
    throw error;
  }

  res.status(201).json({
    cloudName: req.query.cloud,
    publicId: req.query.public_id,
    uploadToken,
    chunkSize: totalSize,
    totalChunks: 1,
  });
});

// Store one signed upload as chunk_0 so the existing worker can process it.
signedUploadRouter.put('/signed-upload', requireValidSignature, async (req, res) => {
  const size = Number(req.headers['content-length']);
  const video = await Video.findOne({ cloudName: req.cloudName, publicId: req.publicId });
  if (!video) return res.status(404).json({ error: 'Upload has not been started' });
  if (video.status !== 'UPLOADING') return res.status(409).json({ error: 'This upload is already complete' });
  if (size !== video.totalSize) {
    return res.status(400).json({ error: `File must be ${video.totalSize} bytes, got ${size}` });
  }

  const checksum = req.headers['x-checksum-sha256'];
  if (checksum && !/^[a-f0-9]{64}$/i.test(checksum)) {
    return res.status(400).json({ error: 'X-Checksum-SHA256 must be a SHA-256 hex digest' });
  }

  const acquired = await Video.updateOne(
    { _id: video._id, status: 'UPLOADING' },
    { $inc: { activeUploadCount: 1 } },
  );
  if (!acquired.matchedCount) return res.status(409).json({ error: 'This upload is no longer active' });
  try {
    const targets = pickReplicaNodes(await cluster.aliveNodes());
    if (targets.length < WRITE_QUORUM) {
      return res.status(503).json({ error: 'Not enough storage nodes are alive' });
    }

    const hash = crypto.createHash('sha256');
    const bodyDigest = new Promise((resolve, reject) => {
      req.on('data', (chunk) => hash.update(chunk));
      req.once('end', () => resolve(hash.digest('hex')));
      req.once('error', reject);
    });
    const key = `${video.cloudName}/${video.publicId}/chunk_0`;
    const writes = cluster.streamToNodes(targets.map((target) => target.id), key, req, size, checksum);
    const { ok, errors, all } = await waitForQuorum(writes, WRITE_QUORUM);

    if (ok.length < WRITE_QUORUM) {
      await all;
      await bodyDigest.catch(() => {});
      const rejected = errors.find((error) => error.status === 400);
      return res.status(rejected ? 400 : 502).json({
        error: rejected ? rejected.message : 'Could not store enough copies',
      });
    }

    const digest = await bodyDigest;
    await Blob.updateOne(
      { key },
      {
        $set: { cloudName: video.cloudName, publicId: video.publicId, kind: 'chunk', scheme: 'replica', size, sha256: digest },
        $addToSet: { nodes: { $each: ok } },
      },
      { upsert: true },
    );

    const updated = await Video.updateOne(
      { _id: video._id, status: 'UPLOADING' },
      {
        $set: {
          status: 'UPLOADED',
          chunks: [{ n: 0, size, sha256: digest }],
          lastActivityAt: new Date(),
        },
      },
    );
    if (updated.matchedCount === 0) {
      return res.status(409).json({ error: 'This upload was completed by another request' });
    }

    all.then(async (results) => {
      const late = results
        .filter((result) => result.status === 'fulfilled' && !ok.includes(result.value))
        .map((result) => result.value);
      if (late.length) await Blob.updateOne({ key }, { $addToSet: { nodes: { $each: late } } });
      if (results.some((result) => result.status === 'rejected') || targets.length < 3) await requestCheck(key);
    }).catch(() => {});

    await publish('video.uploaded', video.publicId, { cloudName: video.cloudName, publicId: video.publicId });
    res.status(201).json({
      publicId: video.publicId,
      node: ok[0],
      nodes: ok,
      size,
      sha256: digest,
      status: 'UPLOADED',
    });
  } finally {
    await Video.updateOne({ _id: video._id }, { $inc: { activeUploadCount: -1 } });
  }
});