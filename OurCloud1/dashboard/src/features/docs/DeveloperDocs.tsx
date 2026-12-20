import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, ChevronRight, CircleHelp,
  ExternalLink, FileCode2, Menu, Moon, Search, ShieldCheck, Sun, X,
} from 'lucide-react';
import { useAuth } from '../../auth';
import { api } from '../../api';
import { useTheme } from '../../hooks/useTheme';
import { Logo } from '../../components/ui';
import { docsPages, docsPageById } from './docsContent';
import type { DocBlock, DocPage } from './docsContent';
import { CodeBlock } from './CodeBlock';
import { InstallationTabs } from './InstallationTabs';
import './docs.css';

function DocBlockView({ block }: { block: DocBlock }) {
  if (block.type === 'paragraph') return <p className="docs-paragraph">{block.text}</p>;
  if (block.type === 'list') {
    return <ul className="docs-list">{block.items.map((item) => <li key={item}>{item}</li>)}</ul>;
  }
  if (block.type === 'code') return <CodeBlock code={block.code} language={block.language} label={block.label} />;
  if (block.type === 'callout') {
    const Icon = block.tone === 'warning' ? CircleHelp : block.tone === 'success' ? Check : ShieldCheck;
    return (
      <aside className={`docs-callout docs-callout-${block.tone}`}>
        <Icon size={17} />
        <div><strong>{block.title}</strong><p>{block.text}</p></div>
      </aside>
    );
  }
  if (block.type === 'endpoints') {
    return (
      <div className="docs-endpoints">
        {block.items.map((item) => (
          <article className="docs-endpoint" key={`${item.method}-${item.path}`}>
            <div className="docs-endpoint-heading">
              <span className={`docs-method docs-method-${item.method.toLowerCase()}`}>{item.method}</span>
              <code>{item.path}</code>
            </div>
            <p>{item.description}</p>
            <span className="docs-auth-label">Auth: {item.auth}</span>
          </article>
        ))}
      </div>
    );
  }
  return null;
}

function PageSection({ page, section }: { page: DocPage; section: DocPage['sections'][number] }) {
  return (
    <section className="docs-content-section" id={section.id}>
      <h2>{section.title}</h2>
      {section.blocks.map((block, index) => <DocBlockView block={block} key={`${section.id}-${index}`} />)}
      {page.id === 'sdk-installation' && section.id === 'install' && <InstallationTabs />}
    </section>
  );
}

export function DeveloperDocs() {
  const { pageId } = useParams();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { session } = useAuth();
  const [query, setQuery] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [publishedPages, setPublishedPages] = useState<DocPage[]>([]);
  const [publishedDocsError, setPublishedDocsError] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);

  const pages = useMemo(() => {
    const publishedById = new Map(publishedPages.map((item) => [item.id, item]));
    return docsPages.map((item) => ({ ...item, ...publishedById.get(item.id) }));
  }, [publishedPages]);
  const pageById = useMemo(() => new Map(pages.map((item) => [item.id, item])), [pages]);
  const page = pageById.get(pageId ?? 'introduction') ?? pages[0];
  const currentIndex = pages.findIndex((item) => item.id === page.id);
  const previousPage = pages[currentIndex - 1];
  const nextPage = pages[currentIndex + 1];
  const groups = useMemo(() => [...new Set(pages.map((item) => item.group))], [pages]);
  const filteredPages = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return pages.filter((item) => !normalized || JSON.stringify(item).toLowerCase().includes(normalized));
  }, [pages, query]);

  useEffect(() => {
    if (pageId && !docsPageById.has(pageId)) navigate('/docs/introduction', { replace: true });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pageId, navigate]);

  useEffect(() => {
    let active = true;
    api<{ pages: DocPage[] }>('/docs/published')
      .then(({ pages: published }) => {
        if (active) setPublishedPages(published);
      })
      .catch((error: Error) => {
        if (active) setPublishedDocsError(error.message);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInput.current?.focus();
      }
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  const activeSection = page.sections;

  function toggleGroup(group: string) {
    setOpenGroups((current) => ({ ...current, [group]: !(current[group] ?? true) }));
  }

  function selectPage(id: string) {
    navigate(`/docs/${id}`);
    setMobileOpen(false);
  }

  return (
    <div className="docs-shell">
      {mobileOpen && <button className="docs-backdrop" onClick={() => setMobileOpen(false)} aria-label="Close documentation menu" />}
      <header className="docs-topbar">
        <div className="docs-topbar-brand">
          <button className="docs-mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open documentation menu">
            <Menu size={19} />
          </button>
          <Link to="/docs/introduction" className="docs-logo-link"><Logo /></Link>
          <span className="docs-product-pill">Developer docs</span>
        </div>
        <div className="docs-topbar-actions">
          <button className="docs-theme-button" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          {session
            ? <Link to="/" className="docs-dashboard-link">Dashboard <ArrowRight size={15} /></Link>
            : <><Link to="/login" className="docs-login-link">Log in</Link><Link to="/signup" className="docs-get-started">Get started <ArrowRight size={15} /></Link></>}
        </div>
      </header>

      <div className="docs-layout">
        <aside className={`docs-sidebar${mobileOpen ? ' docs-sidebar-open' : ''}`} aria-label="Documentation navigation">
          <div className="docs-sidebar-mobile-head">
            <span>Documentation</span>
            <button onClick={() => setMobileOpen(false)} aria-label="Close documentation menu"><X size={18} /></button>
          </div>
          <label className="docs-search">
            <Search size={16} />
            <input
              type="search"
              ref={searchInput}
              placeholder="Search documentation"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search documentation"
              aria-keyshortcuts="Control+K Meta+K"
            />
            <kbd>Ctrl / ⌘ K</kbd>
          </label>
          <nav className="docs-nav">
            {groups.map((group) => {
              const pages = filteredPages.filter((item) => item.group === group);
              if (!pages.length) return null;
              const isOpen = openGroups[group] ?? true;
              return (
                <section className="docs-nav-group" key={group}>
                  <button className="docs-nav-group-toggle" onClick={() => toggleGroup(group)} aria-expanded={isOpen}>
                    <span>{group}</span>{isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>
                  {isOpen && <div className="docs-nav-items">
                    {pages.map((item) => (
                      <button
                        key={item.id}
                        className={`docs-nav-link${page.id === item.id ? ' docs-nav-link-active' : ''}`}
                        onClick={() => selectPage(item.id)}
                        aria-current={page.id === item.id ? 'page' : undefined}
                      >
                        <span className="docs-nav-indicator" />{item.title}
                      </button>
                    ))}
                  </div>}
                </section>
              );
            })}
            {filteredPages.length === 0 && <p className="docs-no-results">No pages match “{query}”.</p>}
          </nav>
          <div className="docs-sidebar-footer">
            <span className="docs-footer-mark"><BookOpen size={15} /></span>
            <span><strong>OurCloud Docs</strong><small>SDK source v1.0.0</small></span>
          </div>
        </aside>

        <main className="docs-main">
          <div className="docs-breadcrumbs">
            <span>Documentation</span><ChevronRight size={13} /><span>{page.group}</span><ChevronRight size={13} /><strong>{page.title}</strong>
          </div>
          <article className="docs-article">
            <div className="docs-page-intro">
              <div className="docs-page-kicker"><FileCode2 size={15} /> OURCLOUD DEVELOPER GUIDE</div>
              <h1>{page.title}</h1>
              <p>{page.description}</p>
            </div>
            {publishedDocsError && (
              <p className="docs-published-warning" role="status">
                Published updates are unavailable ({publishedDocsError}); showing the bundled reference.
              </p>
            )}
            <div className="docs-sections">
              {page.sections.map((section) => <PageSection page={page} section={section} key={section.id} />)}
            </div>
            <div className="docs-page-pagination">
              {previousPage
                ? <button className="docs-page-pager docs-pager-previous" onClick={() => selectPage(previousPage.id)}><ArrowLeft size={15} /><span><small>Previous</small><strong>{previousPage.title}</strong></span></button>
                : <span />}
              {nextPage
                ? <button className="docs-page-pager docs-pager-next" onClick={() => selectPage(nextPage.id)}><span><small>Next</small><strong>{nextPage.title}</strong></span><ArrowRight size={15} /></button>
                : <Link to={session ? '/' : '/signup'} className="docs-page-pager docs-pager-next"><span><small>Next step</small><strong>{session ? 'Open dashboard' : 'Create an account'}</strong></span><ExternalLink size={15} /></Link>}
            </div>
            <footer className="docs-article-footer">Built for developers, with implementation details verified against the current OurCloud source.</footer>
          </article>
        </main>

        <aside className="docs-toc" aria-label="On this page">
          <div className="docs-toc-sticky">
            <h2>On this page</h2>
            <nav>
              {activeSection.map((section) => (
                <a key={section.id} href={`#${section.id}`}>{section.title}</a>
              ))}
            </nav>
            <div className="docs-toc-help">
              <span><CircleHelp size={15} /></span>
              <div><strong>Need a hand?</strong><p>Browse troubleshooting or check the API reference.</p></div>
              <button onClick={() => selectPage('troubleshooting')}>Troubleshooting <ArrowRight size={13} /></button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
