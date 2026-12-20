import express from 'express';
import { Account, Blob, Video } from '../db.js';
import { requireLogin } from '../session.js';
import { requirePlatformAdmin } from '../platformAdmin.js';
import { publish } from '../kafka.js';
import { NODES } from '../../shared/cluster.js';
import { WORKER_LEASE_MS } from '../../shared/settings.js';

const adminMediaRouter = express.Router();
const MEDIA_STATUSES = ['UPLOADING', 'UPLOADED', 'PROCESSING', 'READY', 'FAILED', 'QUARANTINED', 'DELETING'];
const INTERNAL_TOKEN = process.env.INTERNAL_TOKEN;

adminMediaRouter.use(express.json({ limit: '16kb' }), requireLogin, requirePlatformAdmin);

function physicalBytes(blob) {
  if (blob.scheme === 'ec') {
    const storedPieces = (blob.pieces ?? []).filter((piece) => piece.node).length;
    return (blob.pieceSize ?? 0) * storedPieces;
  }
  return (blob.size ?? 0) * (blob.nodes ?? []).length;
}

function summarizeBlob(blob) {
  const storedCopies = blob.scheme === 'ec'
    ? (blob.pieces ?? []).filter((piece) => piece.node).length
    : (blob.nodes ?? []).length;
  return {
    key: blob.key,
    kind: blob.kind,
    scheme: blob.scheme,
    size: blob.size ?? 0,
    storedCopies,
    expectedCopies: blob.scheme === 'ec' ? (blob.pieces ?? []).length : 3,
    physicalBytes: physicalBytes(blob),
    segmentCount: (blob.segments ?? []).length,
    nodes: blob.scheme === 'ec'
      ? (blob.pieces ?? []).filter((piece) => piece.node).map((piece) => ({ index: piece.index, node: piece.node }))
      : blob.nodes ?? [],
    lastCheckedAt: blob.lastCheckedAt ?? null,
  };
}

function videoSummary(video, blobRows = []) {
  const blobs = blobRows.map(summarizeBlob);
  return {
    cloudName: video.cloudName,
    publicId: video.publicId,
    status: video.status,
    totalSize: video.totalSize ?? 0,
    duration: video.source?.duration ?? null,
    qualities: (video.renditions ?? []).map((rendition) => rendition.name),
    error: video.error ?? null,
    quarantinedAt: video.quarantinedAt ?? null,
    quarantineReason: video.quarantineReason ?? null,
    createdAt: video.createdAt,
    storage: {
      blobCount: blobs.length,
      physicalBytes: blobs.reduce((total, blob) => total + blob.physicalBytes, 0),
      blobs,
    },
  };
}

async function findVideo(cloudName, publicId) {
  return Video.findOne({ cloudName, publicId }).lean();
}

async function loadBlobs(cloudName, publicId) {
  return Blob.find({ cloudName, publicId }).sort({ kind: 1, key: 1 }).lean();
}

async function deleteStoredObject(nodeId, key) {
  const node = NODES.find((item) => item.id === nodeId);
  if (!node) throw new Error(`Unknown storage node ${nodeId}`);
  const url = `${node.url}/pieces/${key.split('/').map(encodeURIComponent).join('/')}`;
  const response = await fetch(url, {
    method: 'DELETE',
    headers: { 'x-internal-token': INTERNAL_TOKEN },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.ok || response.status === 404) return;
  throw new Error(`Storage node ${nodeId} returned ${response.status}`);
}

function storageObjects(blobs) {
  const objects = new Map();
  for (const blob of blobs) {
    if (blob.scheme === 'ec') {
      for (const piece of blob.pieces ?? []) {
        if (piece.node) objects.set(`${piece.node}:${blob.key}/p${piece.index}`, { node: piece.node, key: `${blob.key}/p${piece.index}` });
      }
    } else {
      for (const node of blob.nodes ?? []) objects.set(`${node}:${blob.key}`, { node, key: blob.key });
    }
  }
  return [...objects.values()];
}

async function deleteObjects(objects) {
  const failures = [];
  let index = 0;
  const workers = Array.from({ length: Math.min(8, objects.length) }, async () => {
    while (index < objects.length) {
      const current = objects[index];
      index += 1;
      try {
        await deleteStoredObject(current.node, current.key);
      } catch (error) {
        failures.push({
          node: current.node,
          key: current.key,
          error: error instanceof Error ? error.message : 'Storage deletion failed',
        });
      }
    }
  });
  await Promise.all(workers);
  return failures;
}

adminMediaRouter.get('/', async (req, res) => {
  const query = req.query.q ?? '';
  const status = req.query.status ?? '';
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 25);
  if (typeof query !== 'string' || query.length > 100) {
    return res.status(400).json({ error: 'Search query must be at most 100 characters' });
  }
  if (status && (typeof status !== 'string' || !MEDIA_STATUSES.includes(status))) {
    return res.status(400).json({ error: 'Unknown media status filter' });
  }
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) {
    return res.status(400).json({ error: 'page must be an integer between 1 and 10000' });
  }
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    return res.status(400).json({ error: 'limit must be an integer between 1 and 100' });
  }

  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = {
    ...(status ? { status } : {}),
    ...(escaped ? { $or: [{ cloudName: new RegExp(escaped, 'i') }, { publicId: new RegExp(escaped, 'i') }] } : {}),
  };
  const [videos, total] = await Promise.all([
    Video.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('cloudName publicId status totalSize source.duration renditions.name error quarantinedAt quarantineReason createdAt -_id')
      .lean(),
    Video.countDocuments(filter),
  ]);
  const pairs = videos.map((video) => ({ cloudName: video.cloudName, publicId: video.publicId }));
  const blobRows = pairs.length ? await Blob.find({ $or: pairs }).select('cloudName publicId key kind scheme size nodes pieceSize pieces segments lastCheckedAt').lean() : [];
  const blobsByVideo = new Map();
  for (const blob of blobRows) {
    const id = `${blob.cloudName}/${blob.publicId}`;
    const blobs = blobsByVideo.get(id) ?? [];
    blobs.push(blob);
    blobsByVideo.set(id, blobs);
  }

  res.json({
    videos: videos.map((video) => {
      const summary = videoSummary(video, blobsByVideo.get(`${video.cloudName}/${video.publicId}`) ?? []);
      return { ...summary, storage: { blobCount: summary.storage.blobCount, physicalBytes: summary.storage.physicalBytes } };
    }),
    total,
    page,
    limit,
  });
});

adminMediaRouter.get('/:cloudName/:publicId', async (req, res) => {
  const video = await findVideo(req.params.cloudName, req.params.publicId);
  if (!video) return res.status(404).json({ error: 'Video not found' });
  res.json(videoSummary(video, await loadBlobs(video.cloudName, video.publicId)));
});

adminMediaRouter.post('/:cloudName/:publicId/retry', async (req, res) => {
  const video = await Video.findOne({
    cloudName: req.params.cloudName,
    publicId: req.params.publicId,
    status: 'FAILED',
  }).lean();
  if (!video) {
    const existing = await findVideo(req.params.cloudName, req.params.publicId);
    if (!existing) return res.status(404).json({ error: 'Video not found' });
    return res.status(409).json({ error: 'Only failed videos can be retried' });
  }
  const chunkCount = await Blob.countDocuments({
    cloudName: video.cloudName,
    publicId: video.publicId,
    kind: 'chunk',
  });
  if (chunkCount < video.totalChunks) {
    return res.status(409).json({ error: 'Original upload chunks are incomplete; this video cannot be retried safely' });
  }
  const updated = await Video.updateOne(
    { _id: video._id, status: 'FAILED' },
    { $set: { status: 'UPLOADED' }, $unset: { error: 1 } },
  );
  if (!updated.modifiedCount) return res.status(409).json({ error: 'Video status changed; refresh and try again' });
  try {
    await publish('video.uploaded', video.publicId, { cloudName: video.cloudName, publicId: video.publicId });
  } catch {
    await Video.updateOne(
      { _id: video._id, status: 'UPLOADED' },
      { $set: { status: 'FAILED', error: 'Retry could not be queued; please try again' } },
    );
    return res.status(503).json({ error: 'Could not queue processing retry' });
  }
  res.status(202).json({ cloudName: video.cloudName, publicId: video.publicId, status: 'UPLOADED' });
});

adminMediaRouter.post('/:cloudName/:publicId/quarantine', async (req, res) => {
  const reason = req.body?.reason;
  if (typeof reason !== 'string' || !reason.trim() || reason.length > 500) {
    return res.status(400).json({ error: 'A quarantine reason of at most 500 characters is required' });
  }
  const video = await findVideo(req.params.cloudName, req.params.publicId);
  if (!video) return res.status(404).json({ error: 'Video not found' });
  if (video.status === 'QUARANTINED') {
    return res.json({ cloudName: video.cloudName, publicId: video.publicId, status: 'QUARANTINED' });
  }
  const updated = await Video.updateOne(
    {
      _id: video._id,
      status: video.status,
      $or: [{ activeUploadCount: 0 }, { activeUploadCount: { $exists: false } }],
    },
    {
      $set: {
        status: 'QUARANTINED',
        quarantinedFromStatus: video.status,
        quarantineReason: reason.trim(),
        quarantinedAt: new Date(),
      },
    },
  );
  if (!updated.modifiedCount) return res.status(409).json({ error: 'An upload is still active or the video status changed; retry after it finishes' });
  res.json({ cloudName: video.cloudName, publicId: video.publicId, status: 'QUARANTINED' });
});

adminMediaRouter.post('/:cloudName/:publicId/restore', async (req, res) => {
  const video = await Video.findOne({
    cloudName: req.params.cloudName,
    publicId: req.params.publicId,
    status: 'QUARANTINED',
  }).lean();
  if (!video) {
    const existing = await findVideo(req.params.cloudName, req.params.publicId);
    if (!existing) return res.status(404).json({ error: 'Video not found' });
    return res.status(409).json({ error: 'Video is not quarantined' });
  }
  if (video.processingHeartbeatAt && Date.now() - new Date(video.processingHeartbeatAt).getTime() < WORKER_LEASE_MS) {
    return res.status(409).json({ error: 'Processing worker is still stopping; retry after it releases its lease' });
  }
  const restoredStatus = video.quarantinedFromStatus === 'PROCESSING' ? 'UPLOADED' : (video.quarantinedFromStatus ?? 'FAILED');
  const updated = await Video.updateOne(
    { _id: video._id, status: 'QUARANTINED' },
    {
      $set: { status: restoredStatus },
      $unset: { quarantinedFromStatus: 1, quarantineReason: 1, quarantinedAt: 1, processingWorkerId: 1, processingHeartbeatAt: 1 },
    },
  );
  if (!updated.modifiedCount) return res.status(409).json({ error: 'Video status changed; refresh and try again' });
  if (restoredStatus === 'UPLOADED') {
    try {
      await publish('video.uploaded', video.publicId, { cloudName: video.cloudName, publicId: video.publicId });
    } catch {
      await Video.updateOne(
        { _id: video._id, status: 'UPLOADED' },
        { $set: { status: 'FAILED', error: 'Restore could not be queued; please retry processing' } },
      );
      return res.status(503).json({ error: 'Could not queue restored video processing' });
    }
  }
  res.json({ cloudName: video.cloudName, publicId: video.publicId, status: restoredStatus });
});

adminMediaRouter.delete('/:cloudName/:publicId', async (req, res) => {
  const video = await findVideo(req.params.cloudName, req.params.publicId);
  if (!video) return res.status(404).json({ error: 'Video not found' });
  if (!['QUARANTINED', 'DELETING'].includes(video.status)) {
    return res.status(409).json({ error: 'Quarantine the video before deleting it' });
  }
  if (video.processingHeartbeatAt && Date.now() - new Date(video.processingHeartbeatAt).getTime() < WORKER_LEASE_MS) {
    return res.status(409).json({ error: 'Processing worker is still stopping; retry after it releases its lease' });
  }
  if (video.status === 'QUARANTINED') {
    const claimed = await Video.updateOne(
      { _id: video._id, status: 'QUARANTINED' },
      { $set: { status: 'DELETING' } },
    );
    if (!claimed.modifiedCount) return res.status(409).json({ error: 'Video status changed; refresh and try again' });
  }

  const blobs = await loadBlobs(video.cloudName, video.publicId);
  const objects = storageObjects(blobs);
  const failures = await deleteObjects(objects);
  if (failures.length) {
    return res.status(502).json({
      error: 'Some stored objects could not be deleted; retry after storage is healthy',
      failedObjectCount: failures.length,
      failures: failures.slice(0, 5),
    });
  }

  const account = await Account.findOne({ cloudName: video.cloudName }).select('cloudName').lean();
  await Blob.deleteMany({ cloudName: video.cloudName, publicId: video.publicId });
  const removed = await Video.deleteOne({ _id: video._id, status: 'DELETING' });
  if (!removed.deletedCount) return res.status(409).json({ error: 'Video metadata changed; retry deletion' });
  if (account) {
    await Account.updateOne(
      { cloudName: video.cloudName, uploadBytesUsed: { $gte: video.totalSize ?? 0 } },
      { $inc: { uploadBytesUsed: -(video.totalSize ?? 0) } },
    );
  }
  res.json({ cloudName: video.cloudName, publicId: video.publicId, deleted: true, removedObjectCount: objects.length });
});

export { adminMediaRouter };
