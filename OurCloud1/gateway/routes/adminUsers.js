import express from 'express';
import { Account, ApiKey, Video } from '../db.js';
import { requireLogin } from '../session.js';
import { isPlatformAdmin, requirePlatformAdmin } from '../platformAdmin.js';

const adminUsersRouter = express.Router();
const PAGE_SIZE_MAX = 100;

adminUsersRouter.use(express.json({ limit: '32kb' }), requireLogin, requirePlatformAdmin);

adminUsersRouter.get('/', async (req, res) => {
  const search = req.query.q ?? '';
  const page = Number(req.query.page ?? 1);
  const pageSize = Number(req.query.limit ?? 25);
  if (typeof search !== 'string' || search.length > 100) {
    return res.status(400).json({ error: 'Search query must be at most 100 characters' });
  }
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) {
    return res.status(400).json({ error: 'page must be an integer between 1 and 10000' });
  }
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > PAGE_SIZE_MAX) {
    return res.status(400).json({ error: `limit must be an integer between 1 and ${PAGE_SIZE_MAX}` });
  }

  const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = escapedSearch
    ? { $or: [{ email: new RegExp(escapedSearch, 'i') }, { cloudName: new RegExp(escapedSearch, 'i') }] }
    : {};
  const [accounts, total] = await Promise.all([
    Account.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .select('cloudName email status uploadQuotaBytes uploadBytesUsed createdAt -_id')
      .lean(),
    Account.countDocuments(filter),
  ]);
  const cloudNames = accounts.map((account) => account.cloudName);
  const [videoUsage, activeKeys] = await Promise.all([
    Video.aggregate([
      { $match: { cloudName: { $in: cloudNames } } },
      { $group: { _id: '$cloudName', used: { $sum: { $ifNull: ['$totalSize', 0] } } } },
    ]),
    ApiKey.aggregate([
      { $match: { cloudName: { $in: cloudNames }, status: 'active' } },
      { $group: { _id: '$cloudName', count: { $sum: 1 } } },
    ]),
  ]);
  const usageByCloud = new Map(videoUsage.map((item) => [item._id, item.used]));
  const keysByCloud = new Map(activeKeys.map((item) => [item._id, item.count]));

  res.json({
    users: accounts.map((account) => ({
      cloudName: account.cloudName,
      email: account.email,
      status: account.status ?? 'active',
      isPlatformAdmin: isPlatformAdmin(account.email),
      uploadQuotaBytes: account.uploadQuotaBytes ?? null,
      uploadBytesUsed: Math.max(account.uploadBytesUsed ?? 0, usageByCloud.get(account.cloudName) ?? 0),
      activeApiKeys: keysByCloud.get(account.cloudName) ?? 0,
      createdAt: account.createdAt,
    })),
    total,
    page,
    limit: pageSize,
  });
});

adminUsersRouter.get('/:cloudName/keys', async (req, res) => {
  const account = await Account.findOne({ cloudName: req.params.cloudName }).select('_id').lean();
  if (!account) return res.status(404).json({ error: 'Account not found' });
  const keys = await ApiKey.find({ cloudName: req.params.cloudName })
    .sort({ createdAt: -1 })
    .select('apiKey role status lastUsedAt createdAt -_id')
    .lean();
  res.json(keys);
});

adminUsersRouter.patch('/:cloudName/status', async (req, res) => {
  const status = req.body?.status;
  if (!['active', 'suspended'].includes(status)) {
    return res.status(400).json({ error: 'status must be active or suspended' });
  }
  const existing = await Account.findOne({ cloudName: req.params.cloudName }).select('email').lean();
  if (!existing) return res.status(404).json({ error: 'Account not found' });
  if (status === 'suspended' && isPlatformAdmin(existing.email)) {
    return res.status(409).json({ error: 'Remove this email from PLATFORM_ADMIN_EMAILS before suspending it' });
  }
  const update = { $set: { status } };
  if (status === 'suspended') update.$inc = { tokenVersion: 1 };
  const account = await Account.findOneAndUpdate(
    { cloudName: req.params.cloudName },
    update,
    { new: true },
  ).select('cloudName status -_id');
  if (!account) return res.status(404).json({ error: 'Account not found' });
  res.json({ cloudName: account.cloudName, status: account.status });
});

adminUsersRouter.patch('/:cloudName/quota', async (req, res) => {
  const quotaBytes = req.body?.uploadQuotaBytes;
  if (quotaBytes !== null && (!Number.isSafeInteger(quotaBytes) || quotaBytes < 0)) {
    return res.status(400).json({ error: 'uploadQuotaBytes must be null or a non-negative safe integer' });
  }
  const account = await Account.findOne({ cloudName: req.params.cloudName }).select('uploadBytesUsed').lean();
  if (!account) return res.status(404).json({ error: 'Account not found' });
  const [usage] = await Video.aggregate([
    { $match: { cloudName: req.params.cloudName } },
    { $group: { _id: null, used: { $sum: { $ifNull: ['$totalSize', 0] } } } },
  ]);
  const uploadBytesUsed = Math.max(account.uploadBytesUsed ?? 0, usage?.used ?? 0);
  await Account.updateOne(
    { cloudName: req.params.cloudName },
    { $set: { uploadQuotaBytes: quotaBytes, uploadBytesUsed } },
  );
  res.json({ cloudName: req.params.cloudName, uploadQuotaBytes: quotaBytes, uploadBytesUsed });
});

adminUsersRouter.patch('/:cloudName/keys/:apiKey', async (req, res) => {
  const role = req.body?.role;
  if (!['admin', 'upload', 'read'].includes(role)) {
    return res.status(400).json({ error: 'role must be admin, upload or read' });
  }
  const key = await ApiKey.findOneAndUpdate(
    { apiKey: req.params.apiKey, cloudName: req.params.cloudName, status: 'active' },
    { $set: { role } },
    { new: true },
  ).select('apiKey role status -_id');
  if (key) return res.json(key);
  const existing = await ApiKey.findOne({
    apiKey: req.params.apiKey,
    cloudName: req.params.cloudName,
  }).select('status -_id').lean();
  if (!existing) return res.status(404).json({ error: 'API key not found for this account' });
  res.status(409).json({ error: 'A revoked API key cannot be changed' });
});

adminUsersRouter.delete('/:cloudName/keys/:apiKey', async (req, res) => {
  const result = await ApiKey.updateOne(
    { apiKey: req.params.apiKey, cloudName: req.params.cloudName, status: 'active' },
    { $set: { status: 'revoked' } },
  );
  if (result.matchedCount) return res.json({ apiKey: req.params.apiKey, status: 'revoked' });
  const existing = await ApiKey.findOne({
    apiKey: req.params.apiKey,
    cloudName: req.params.cloudName,
  }).select('status -_id').lean();
  if (!existing) return res.status(404).json({ error: 'API key not found for this account' });
  res.json({ apiKey: req.params.apiKey, status: 'revoked' });
});

export { adminUsersRouter };
