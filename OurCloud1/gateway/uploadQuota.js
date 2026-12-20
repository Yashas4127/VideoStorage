import { Account } from './db.js';

export async function reserveUploadBytes(cloudName, bytes) {
  const account = await Account.findOneAndUpdate(
    {
      cloudName,
      status: { $ne: 'suspended' },
      $or: [
        { uploadQuotaBytes: null },
        {
          $expr: {
            $lte: [
              { $add: [{ $ifNull: ['$uploadBytesUsed', 0] }, bytes] },
              '$uploadQuotaBytes',
            ],
          },
        },
      ],
    },
    { $inc: { uploadBytesUsed: bytes } },
    { new: true, projection: 'uploadQuotaBytes uploadBytesUsed' },
  ).lean();

  if (account) return { ok: true };

  const current = await Account.findOne({ cloudName }).select('status uploadQuotaBytes uploadBytesUsed').lean();
  if (!current || current.status === 'suspended') {
    return { ok: false, status: 403, error: 'This account cannot upload files' };
  }
  return {
    ok: false,
    status: 413,
    error: `Upload quota exceeded (${current.uploadBytesUsed ?? 0} of ${current.uploadQuotaBytes} bytes used)`,
  };
}

export async function releaseUploadBytes(cloudName, bytes) {
  const result = await Account.updateOne(
    { cloudName, uploadBytesUsed: { $gte: bytes } },
    { $inc: { uploadBytesUsed: -bytes } },
  );
  if (result.matchedCount === 0) throw new Error('Could not release the reserved upload quota');
}
