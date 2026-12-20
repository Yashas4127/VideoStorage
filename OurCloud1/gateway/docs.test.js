import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePageContent } from './routes/docs.js';
import { isPlatformAdmin } from './platformAdmin.js';

const validContent = {
  title: 'Quick Start',
  description: 'Get started with OurCloud.',
  group: 'Documentation',
  keywords: ['install'],
  sections: [{
    id: 'installation',
    title: 'Installation',
    blocks: [{ type: 'paragraph', text: 'Install the Node.js SDK.' }],
  }],
};

test('accepts supported, structured documentation content', () => {
  assert.equal(validatePageContent(validContent), null);
});

test('rejects unsupported blocks and malformed section identifiers', () => {
  assert.match(validatePageContent({ ...validContent, id: 'outside-the-allowlist' }), /unsupported field/);
  assert.match(validatePageContent({
    ...validContent,
    sections: [{ ...validContent.sections[0], blocks: [{ type: 'html', value: '<script>alert(1)</script>' }] }],
  }), /unsupported or invalid/);
  assert.match(validatePageContent({
    ...validContent,
    sections: [{ ...validContent.sections[0], id: '../admin' }],
  }), /valid id/);
});

test('rejects oversized text content before persistence', () => {
  assert.match(validatePageContent({
    ...validContent,
    sections: [{ ...validContent.sections[0], blocks: [{ type: 'code', language: 'text', code: 'x'.repeat(20001) }] }],
  }), /unsupported or invalid/);
});

test('matches platform administrators against a normalized email allowlist', () => {
  const previous = process.env.PLATFORM_ADMIN_EMAILS;
  process.env.PLATFORM_ADMIN_EMAILS = ' owner@example.com, ADMIN@example.com ';
  try {
    assert.equal(isPlatformAdmin('admin@example.com'), true);
    assert.equal(isPlatformAdmin('other@example.com'), false);
  } finally {
    if (previous === undefined) delete process.env.PLATFORM_ADMIN_EMAILS;
    else process.env.PLATFORM_ADMIN_EMAILS = previous;
  }
});
