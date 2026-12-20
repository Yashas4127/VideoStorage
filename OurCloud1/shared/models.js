// All MongoDB models in ONE place. Each service passes in its own mongoose,
// so this folder needs no packages of its own.
export function defineModels(mongoose) {
  const { Schema } = mongoose;

  const Account = mongoose.models.Account || mongoose.model('Account', new Schema({
    cloudName: { type: String, required: true, unique: true },
    email: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true },
    tokenVersion: { type: Number, default: 0 },
    status: { type: String, enum: ['active', 'suspended'], default: 'active' },
    uploadQuotaBytes: { type: Number, default: null },
    uploadBytesUsed: { type: Number, default: 0 },
  }, { timestamps: true }));

  const ApiKey = mongoose.models.ApiKey || mongoose.model('ApiKey', new Schema({
    apiKey: { type: String, required: true, unique: true },
    secretEncrypted: { type: String, required: true },
    cloudName: { type: String, required: true },
    role: { type: String, enum: ['admin', 'upload', 'read'], required: true },
    status: { type: String, enum: ['active', 'revoked'], default: 'active' },
    lastUsedAt: Date,
  }, { timestamps: true }));

  const videoSchema = new Schema({
    cloudName: { type: String, required: true },
    publicId: { type: String, required: true },
    status: { type: String, enum: ['UPLOADING', 'UPLOADED', 'PROCESSING', 'READY', 'FAILED', 'QUARANTINED', 'DELETING'], default: 'UPLOADING' },
    totalSize: Number,
    chunkSize: Number,
    totalChunks: Number,
    uploadTokenHash: String,
    chunks: [{ n: Number, size: Number, sha256: String, _id: false }],   // which chunks arrived
    lastActivityAt: Date,
    activeUploadCount: { type: Number, default: 0 },
    source: Object,
    renditions: Array,
    error: String,
    readyAt: Date,
    processingWorkerId: String,
    processingHeartbeatAt: Date,
    quarantinedFromStatus: String,
    quarantineReason: String,
    quarantinedAt: Date,
  }, { timestamps: true });
  videoSchema.index({ cloudName: 1, publicId: 1 }, { unique: true });
  const Video = mongoose.models.Video || mongoose.model('Video', videoSchema);

  // NEW (Modules 8–11): WHERE every stored thing lives. Our "location table".
  //   kind  chunk → an upload chunk         (replica: 3 copies)
  //         file  → playlist / thumbnail     (replica: 3 copies)
  //         part  → a group of HLS segments  (replica in Module 8, erasure coded in Module 10)
  const blobSchema = new Schema({
    key: { type: String, required: true, unique: true },   // e.g. aman-app/vid_1/hls/720p/part_0
    cloudName: String,
    publicId: String,
    kind: { type: String, enum: ['chunk', 'file', 'part'] },
    scheme: { type: String, enum: ['replica', 'ec'] },
    size: Number,
    sha256: String,                    // replica: fingerprint of the whole file
    nodes: [String],                   // replica: nodes holding a VERIFIED copy
    pieceSize: Number,                 // ec: every piece has this size (padded)
    pieces: [{ index: Number, node: String, sha256: String, _id: false }],   // ec: node null = missing
    segments: [{                       // part: where each segment sits
      name: String, piece: Number, offset: Number, length: Number, sha256: String, _id: false,
    }],
    lastCheckedAt: Date,               // last full check by repair/scrubber
  }, { timestamps: true });
  blobSchema.index({ nodes: 1 });
  blobSchema.index({ 'pieces.node': 1 });
  blobSchema.index({ lastCheckedAt: 1 });
  const Blob = mongoose.models.Blob || mongoose.model('Blob', blobSchema);

  const documentationPageSchema = new Schema({
    slug: { type: String, enum: ['introduction', 'quick-start', 'sdk-installation'], required: true, unique: true },
    draft: Schema.Types.Mixed,
    published: Schema.Types.Mixed,
    draftRevisionId: Schema.Types.ObjectId,
    publishedRevisionId: Schema.Types.ObjectId,
    updatedBy: String,
    publishedAt: Date,
  }, { timestamps: true });
  const DocumentationPage = mongoose.models.DocumentationPage || mongoose.model('DocumentationPage', documentationPageSchema);

  const documentationRevisionSchema = new Schema({
    slug: { type: String, enum: ['introduction', 'quick-start', 'sdk-installation'], required: true },
    content: { type: Schema.Types.Mixed, required: true },
    action: { type: String, enum: ['draft', 'publish', 'restore'], required: true },
    actorEmail: { type: String, required: true },
  }, { timestamps: true });
  documentationRevisionSchema.index({ slug: 1, createdAt: -1 });
  const DocumentationRevision = mongoose.models.DocumentationRevision
    || mongoose.model('DocumentationRevision', documentationRevisionSchema);

  return { Account, ApiKey, Video, Blob, DocumentationPage, DocumentationRevision };
}