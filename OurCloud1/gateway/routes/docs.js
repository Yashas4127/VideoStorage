import express from 'express';
import { DocumentationPage, DocumentationRevision } from '../db.js';
import { requireLogin } from '../session.js';
import { requirePlatformAdmin } from '../platformAdmin.js';

const PAGE_SLUGS = new Set(['introduction', 'quick-start', 'sdk-installation']);
const DOCS_PATH = '/docs/:slug';
const publicDocsRouter = express.Router();
const adminDocsRouter = express.Router();

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isText(value, maxLength, allowEmpty = false) {
  return typeof value === 'string' && value.length <= maxLength && (allowEmpty || value.trim().length > 0);
}

function validateBlock(block) {
  if (!isRecord(block)) return false;
  if (block.type === 'paragraph') return isText(block.text, 10000);
  if (block.type === 'list') {
    return Array.isArray(block.items) && block.items.length <= 50 && block.items.every((item) => isText(item, 2000));
  }
  if (block.type === 'code') {
    return isText(block.language, 40) && isText(block.code, 20000, true)
      && (block.label === undefined || isText(block.label, 120, true));
  }
  if (block.type === 'callout') {
    return ['info', 'warning', 'success'].includes(block.tone)
      && isText(block.title, 120) && isText(block.text, 4000);
  }
  if (block.type === 'endpoints') {
    return Array.isArray(block.items) && block.items.length <= 50 && block.items.every((item) => (
      isRecord(item)
      && isText(item.method, 10)
      && /^[A-Z]+$/.test(item.method)
      && isText(item.path, 300)
      && isText(item.auth, 120)
      && isText(item.description, 2000)
    ));
  }
  return false;
}

function validatePageContent(content) {
  if (!isRecord(content)) return 'Content must be a JSON object';
  if (Object.keys(content).some((key) => !['title', 'description', 'group', 'keywords', 'sections'].includes(key))) {
    return 'Content contains an unsupported field';
  }
  if (!isText(content.title, 120)) return 'title must be a non-empty string of at most 120 characters';
  if (!isText(content.description, 600)) return 'description must be a non-empty string of at most 600 characters';
  if (!isText(content.group, 80)) return 'group must be a non-empty string of at most 80 characters';
  if (content.keywords !== undefined
    && (!Array.isArray(content.keywords) || content.keywords.length > 40 || !content.keywords.every((item) => isText(item, 100)))) {
    return 'keywords must contain at most 40 strings of up to 100 characters';
  }
  if (!Array.isArray(content.sections) || content.sections.length < 1 || content.sections.length > 30) {
    return 'sections must contain between 1 and 30 entries';
  }
  for (const section of content.sections) {
    if (!isRecord(section) || !/^[a-z0-9-]{1,60}$/.test(section.id ?? '')
      || !isText(section.title, 120) || !Array.isArray(section.blocks) || section.blocks.length > 100) {
      return 'Each section must have a valid id, title, and up to 100 content blocks';
    }
    if (!section.blocks.every(validateBlock)) {
      return `Section "${section.id}" contains an unsupported or invalid content block`;
    }
  }
  return null;
}

function readPageContent(req, res, next) {
  if (!PAGE_SLUGS.has(req.params.slug)) return res.status(404).json({ error: 'Documentation page not found' });
  next();
}

async function writeRevision(slug, content, action, actorEmail) {
  const [revision] = await DocumentationRevision.create([{
    slug,
    content,
    action,
    actorEmail,
  }]);
  return revision;
}

publicDocsRouter.get('/docs/published', async (_req, res) => {
  const pages = await DocumentationPage.find({ published: { $ne: null } })
    .select('slug published -_id')
    .lean();
  res.json({ pages: pages.map(({ slug, published }) => ({ ...published, id: slug })) });
});

adminDocsRouter.use(express.json({ limit: '256kb' }));
adminDocsRouter.use(requireLogin, requirePlatformAdmin);

adminDocsRouter.get('/docs', async (_req, res) => {
  const pages = await DocumentationPage.find({})
    .select('slug draft.title published.title draftRevisionId publishedRevisionId publishedAt updatedAt -_id')
    .lean();
  res.json(pages.map((page) => ({
    id: page.slug,
    draftTitle: page.draft?.title ?? null,
    publishedTitle: page.published?.title ?? null,
    draftRevisionId: page.draftRevisionId ?? null,
    publishedRevisionId: page.publishedRevisionId ?? null,
    publishedAt: page.publishedAt ?? null,
    updatedAt: page.updatedAt,
  })));
});

adminDocsRouter.get(DOCS_PATH, readPageContent, async (req, res) => {
  const page = await DocumentationPage.findOne({ slug: req.params.slug }).lean();
  res.json({
    id: req.params.slug,
    draft: page?.draft ?? null,
    published: page?.published ?? null,
    draftRevisionId: page?.draftRevisionId ?? null,
    publishedRevisionId: page?.publishedRevisionId ?? null,
  });
});

adminDocsRouter.put(`${DOCS_PATH}/draft`, readPageContent, async (req, res) => {
  const error = validatePageContent(req.body?.content);
  if (error) return res.status(400).json({ error });
  const content = structuredClone(req.body.content);
  const revision = await writeRevision(req.params.slug, content, 'draft', req.account.email);
  await DocumentationPage.updateOne(
    { slug: req.params.slug },
    { $set: { draft: content, draftRevisionId: revision._id, updatedBy: req.account.email } },
    { upsert: true },
  );
  res.json({ saved: true, revisionId: revision._id });
});

adminDocsRouter.post(`${DOCS_PATH}/publish`, readPageContent, async (req, res) => {
  const page = await DocumentationPage.findOne({ slug: req.params.slug }).lean();
  if (!page?.draft) return res.status(409).json({ error: 'Save a valid draft before publishing' });
  const content = structuredClone(page.draft);
  const revision = await writeRevision(req.params.slug, content, 'publish', req.account.email);
  await DocumentationPage.updateOne(
    { slug: req.params.slug },
    {
      $set: {
        published: content,
        publishedRevisionId: revision._id,
        publishedAt: new Date(),
        updatedBy: req.account.email,
      },
    },
  );
  res.json({ published: true, revisionId: revision._id });
});

adminDocsRouter.get(`${DOCS_PATH}/history`, readPageContent, async (req, res) => {
  const revisions = await DocumentationRevision.find({ slug: req.params.slug })
    .sort({ createdAt: -1 })
    .limit(50)
    .select('content action actorEmail createdAt')
    .lean();
  res.json(revisions);
});

adminDocsRouter.post(`${DOCS_PATH}/restore/:revisionId`, readPageContent, async (req, res) => {
  const revision = await DocumentationRevision.findOne({
    _id: req.params.revisionId,
    slug: req.params.slug,
  }).lean();
  if (!revision) return res.status(404).json({ error: 'Documentation revision not found' });
  const error = validatePageContent(revision.content);
  if (error) return res.status(409).json({ error: 'The saved revision is no longer valid' });
  const content = structuredClone(revision.content);
  const restored = await writeRevision(req.params.slug, content, 'restore', req.account.email);
  await DocumentationPage.updateOne(
    { slug: req.params.slug },
    { $set: { draft: content, draftRevisionId: restored._id, updatedBy: req.account.email } },
    { upsert: true },
  );
  res.json({ restored: true, revisionId: restored._id });
});

export { adminDocsRouter, publicDocsRouter, validatePageContent };
