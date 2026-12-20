import { useEffect, useState } from 'react';
import { BookOpen, Clock3, RotateCcw, Save, Send } from 'lucide-react';
import { api } from '../../api';
import { docsPages } from './docsContent';
import type { DocPage } from './docsContent';
import { Button, ErrorText, LoadingState, PageHeader } from '../../components/ui';
import './adminDocs.css';

type PageContent = Omit<DocPage, 'id'>;
type AdminPage = {
  id: string;
  draft: PageContent | null;
  published: PageContent | null;
  draftRevisionId: string | null;
  publishedRevisionId: string | null;
};
type Revision = {
  _id: string;
  content: PageContent;
  action: 'draft' | 'publish' | 'restore';
  actorEmail: string;
  createdAt: string;
};

function contentToJson(content: PageContent) {
  const pageContent = { ...content };
  Reflect.deleteProperty(pageContent, 'id');
  return JSON.stringify(pageContent, null, 2);
}

export function AdminDocs() {
  const [slug, setSlug] = useState(docsPages[0].id);
  const [contentText, setContentText] = useState(contentToJson(docsPages[0]));
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      api<AdminPage>(`/admin/docs/${slug}`),
      api<Revision[]>(`/admin/docs/${slug}/history`),
    ]).then(([page, history]) => {
      if (!active) return;
      const fallback = docsPages.find((item) => item.id === slug) ?? docsPages[0];
      setContentText(contentToJson(page.draft ?? page.published ?? fallback));
      setRevisions(history);
    }).catch((requestError: Error) => {
      if (active) setError(requestError.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [slug]);

  async function refreshHistory() {
    setRevisions(await api<Revision[]>(`/admin/docs/${slug}/history`));
  }

  async function saveDraft() {
    setError('');
    setNotice('');
    let content: unknown;
    try {
      content = JSON.parse(contentText);
    } catch {
      setError('The editor must contain valid JSON before it can be saved.');
      return;
    }
    setBusy(true);
    try {
      await api(`/admin/docs/${slug}/draft`, { method: 'PUT', body: { content } });
      await refreshHistory();
      setNotice('Draft saved. It is not public until you publish it.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save this draft.');
    } finally {
      setBusy(false);
    }
  }

  async function publishDraft() {
    if (!window.confirm('Publish the currently saved draft to public documentation?')) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await api(`/admin/docs/${slug}/publish`, { method: 'POST' });
      await refreshHistory();
      setNotice('Published documentation is now available to visitors.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not publish this draft.');
    } finally {
      setBusy(false);
    }
  }

  async function restoreRevision(revision: Revision) {
    if (!window.confirm('Restore this revision as a new draft? It will not be published automatically.')) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await api(`/admin/docs/${slug}/restore/${revision._id}`, { method: 'POST' });
      setContentText(contentToJson(revision.content));
      await refreshHistory();
      setNotice('Revision restored as a draft. Publish it when ready.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not restore this revision.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Documentation administration"
        description="Edit structured drafts, publish public updates, and restore earlier revisions."
      />
      <ErrorText message={error} />
      {notice && <p className="admin-docs-notice" role="status">{notice}</p>}
      <div className="admin-docs-toolbar">
        <label className="admin-docs-page-select">
          <span>Documentation page</span>
          <select value={slug} onChange={(event) => {
            const nextSlug = event.target.value;
            const fallback = docsPages.find((page) => page.id === nextSlug) ?? docsPages[0];
            setError('');
            setNotice('');
            setLoading(true);
            setContentText(contentToJson(fallback));
            setRevisions([]);
            setSlug(nextSlug);
          }} disabled={busy}>
            {docsPages.map((page) => <option value={page.id} key={page.id}>{page.title}</option>)}
          </select>
        </label>
        <a className="text-link" href={`/docs/${slug}`} target="_blank" rel="noreferrer">View public page ↗</a>
      </div>

      <section className="admin-docs-editor">
        <div className="admin-docs-section-heading">
          <div><h2><BookOpen size={16} /> Structured page content</h2><p>Only supported text, lists, callouts, endpoints, and code blocks are accepted.</p></div>
          <div className="admin-docs-actions">
            <Button variant="secondary" onClick={() => void saveDraft()} disabled={busy || loading}><Save size={15} /> Save draft</Button>
            <Button onClick={() => void publishDraft()} disabled={busy || loading}><Send size={15} /> Publish saved draft</Button>
          </div>
        </div>
        {loading
          ? <LoadingState label="Loading documentation" />
          : <textarea
              className="admin-docs-textarea"
              aria-label="Documentation content JSON"
              spellCheck={false}
              value={contentText}
              onChange={(event) => setContentText(event.target.value)}
              disabled={busy}
            />}
      </section>

      <section className="admin-docs-history">
        <div className="admin-docs-section-heading">
          <div><h2><Clock3 size={16} /> Revision history</h2><p>Up to 50 recent saved, published, and restored revisions.</p></div>
        </div>
        {revisions.length === 0
          ? <p className="admin-docs-empty">No revisions have been saved for this page.</p>
          : <ol className="admin-docs-revision-list">
              {revisions.map((revision) => (
                <li key={revision._id}>
                  <div>
                    <strong>{revision.action}</strong>
                    <span>{new Date(revision.createdAt).toLocaleString()} · {revision.actorEmail}</span>
                  </div>
                  <Button variant="quiet" onClick={() => void restoreRevision(revision)} disabled={busy}>
                    <RotateCcw size={14} /> Restore as draft
                  </Button>
                </li>
              ))}
            </ol>}
      </section>
    </>
  );
}
