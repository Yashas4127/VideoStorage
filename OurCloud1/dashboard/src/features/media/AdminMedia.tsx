import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertTriangle, Clapperboard, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { api } from '../../api';
import type { VideoStatus } from '../../api';
import { Button, EmptyState, ErrorText, LoadingState, PageHeader } from '../../components/ui';
import { formatBytes, formatDate } from '../../format';
import './adminMedia.css';

type MediaRow = {
  cloudName: string;
  publicId: string;
  status: VideoStatus;
  totalSize: number;
  duration: number | null;
  qualities: string[];
  error: string | null;
  quarantinedAt: string | null;
  quarantineReason: string | null;
  createdAt: string;
  storage: { blobCount: number; physicalBytes: number };
};
type MediaList = { videos: MediaRow[]; total: number; page: number; limit: number };
type BlobSummary = {
  key: string;
  kind: string;
  scheme: string;
  size: number;
  storedCopies: number;
  expectedCopies: number;
  physicalBytes: number;
  segmentCount: number;
  nodes: Array<string | { index: number; node: string }>;
  lastCheckedAt: string | null;
};
type MediaDetail = MediaRow & {
  storage: { blobCount: number; physicalBytes: number; blobs: BlobSummary[] };
};
type PageResponse = { cloudName: string; publicId: string; status: VideoStatus };

const statuses: VideoStatus[] = ['UPLOADING', 'UPLOADED', 'PROCESSING', 'READY', 'FAILED', 'QUARANTINED', 'DELETING'];

export function AdminMedia() {
  const [result, setResult] = useState<MediaList | null>(null);
  const [detail, setDetail] = useState<MediaDetail | null>(null);
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const pageCount = result ? Math.max(1, Math.ceil(result.total / result.limit)) : 1;

  async function loadMedia() {
    setError('');
    const params = new URLSearchParams({ page: String(page), limit: '25' });
    if (search) params.set('q', search);
    if (status) params.set('status', status);
    try {
      setResult(await api<MediaList>(`/admin/media?${params.toString()}`));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load media inventory.');
      setResult(null);
    }
  }

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: '25' });
    if (search) params.set('q', search);
    if (status) params.set('status', status);
    api<MediaList>(`/admin/media?${params.toString()}`)
      .then((response) => { if (active) setResult(response); })
      .catch((requestError: Error) => { if (active) { setError(requestError.message); setResult(null); } });
    return () => { active = false; };
  }, [page, search, status]);

  async function openDetail(video: MediaRow) {
    setDetail(null);
    setError('');
    try {
      setDetail(await api<MediaDetail>(`/admin/media/${encodeURIComponent(video.cloudName)}/${encodeURIComponent(video.publicId)}`));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load media details.');
    }
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDetail(null);
    setPage(1);
    setSearch(searchText.trim());
  }

  async function performAction(action: 'retry' | 'quarantine' | 'restore' | 'delete', video: MediaRow | MediaDetail) {
    let body: { reason: string } | undefined;
    if (action === 'quarantine') {
      const reason = window.prompt(`Why are you quarantining ${video.publicId}?`);
      if (reason === null) return;
      body = { reason };
    }
    if (action === 'delete' && !window.confirm(`Permanently delete ${video.cloudName}/${video.publicId} and all tracked storage objects?`)) return;
    if (action === 'restore' && !window.confirm(`Restore ${video.publicId} from quarantine?`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    const path = `/admin/media/${encodeURIComponent(video.cloudName)}/${encodeURIComponent(video.publicId)}`;
    try {
      if (action === 'delete') {
        await api(`${path}`, { method: 'DELETE' });
        setDetail(null);
        setNotice('Media and tracked storage objects deleted.');
      } else {
        await api<PageResponse>(`${path}/${action}`, { method: 'POST', body });
        setNotice(action === 'retry' ? 'Processing retry queued.' : `Media ${action === 'quarantine' ? 'quarantined' : 'restored'}.`);
        if (detail?.publicId === video.publicId) await openDetail(video);
      }
      await loadMedia();
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : `Could not ${action} this media item.`;
      await loadMedia();
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Media administration" description="Inspect storage inventory, retry failed processing, quarantine playback, and safely delete media." />
      <div className="admin-media-warning"><ShieldAlert size={17} /><span>Quarantining immediately blocks playback. Deletion is permanent and removes every storage object recorded for the video.</span></div>
      <ErrorText message={error} />
      {notice && <p className="admin-media-notice" role="status">{notice}</p>}

      <section className="admin-media-list surface-card">
        <div className="admin-media-heading">
          <div><h2><Clapperboard size={17} /> Media inventory</h2><p>{result ? `${result.total} videos across all customer clouds` : 'Search by cloud or public ID.'}</p></div>
          <div className="admin-media-filters">
            <form className="admin-media-search" onSubmit={submitSearch}>
              <label>
                <span className="sr-only">Search media</span><Search size={15} />
                <input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Cloud or public ID" maxLength={100} />
              </label>
              <Button type="submit" variant="secondary">Search</Button>
            </form>
            <label className="admin-media-status-filter">
              <span className="sr-only">Filter by status</span>
              <select value={status} onChange={(event) => { setPage(1); setDetail(null); setStatus(event.target.value); }}>
                <option value="">All statuses</option>
                {statuses.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
          </div>
        </div>

        {result === null && !error && <LoadingState label="Loading media inventory" />}
        {result?.videos.length === 0 && <EmptyState title="No media found" icon={<Clapperboard size={22} />}>Try a different search or status filter.</EmptyState>}
        {result && result.videos.length > 0 && (
          <>
            <div className="data-table-wrap">
              <table className="data-table admin-media-table">
                <thead><tr><th>Cloud / public ID</th><th>Status</th><th>Source size</th><th>Stored data</th><th>Created</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{result.videos.map((video) => (
                  <tr key={`${video.cloudName}/${video.publicId}`}>
                    <td><strong>{video.cloudName}</strong><span className="admin-media-id">{video.publicId}</span></td>
                    <td><span className={`admin-media-status admin-media-status-${video.status.toLowerCase()}`}>{video.status}</span></td>
                    <td>{formatBytes(video.totalSize)}{video.duration !== null && <span className="admin-media-meta">{video.duration.toFixed(1)} sec</span>}</td>
                    <td>{video.storage.blobCount} blobs<span className="admin-media-meta">{formatBytes(video.storage.physicalBytes)} physical</span></td>
                    <td>{formatDate(video.createdAt)}</td>
                    <td><Button variant="quiet" onClick={() => void openDetail(video)}>Inspect</Button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="admin-media-pagination">
              <span>Page {result.page} of {pageCount}</span>
              <div>
                <Button variant="secondary" disabled={page <= 1} onClick={() => { setResult(null); setPage((value) => value - 1); }}>Previous</Button>
                <Button variant="secondary" disabled={page >= pageCount} onClick={() => { setResult(null); setPage((value) => value + 1); }}>Next</Button>
              </div>
            </div>
          </>
        )}
      </section>

      {detail && (
        <section className="admin-media-detail surface-card">
          <div className="admin-media-heading">
            <div><h2>{detail.cloudName} / {detail.publicId}</h2><p>{detail.status} · {formatBytes(detail.totalSize)} source · {detail.qualities.join(', ') || 'No renditions'}</p></div>
            <div className="admin-media-actions">
              {detail.status === 'FAILED' && <Button variant="secondary" disabled={busy} onClick={() => void performAction('retry', detail)}><RefreshCw size={15} /> Retry processing</Button>}
              {detail.status === 'QUARANTINED' && <Button variant="secondary" disabled={busy} onClick={() => void performAction('restore', detail)}>Restore</Button>}
              {detail.status !== 'QUARANTINED' && detail.status !== 'DELETING' && <Button variant="danger" disabled={busy} onClick={() => void performAction('quarantine', detail)}><AlertTriangle size={15} /> Quarantine</Button>}
              {(detail.status === 'QUARANTINED' || detail.status === 'DELETING') && <Button variant="danger" disabled={busy} onClick={() => void performAction('delete', detail)}>{detail.status === 'DELETING' ? 'Retry deletion' : 'Delete permanently'}</Button>}
            </div>
          </div>
          {detail.error && <p className="admin-media-error"><strong>Processing error:</strong> {detail.error}</p>}
          {detail.quarantineReason && <p className="admin-media-quarantine"><strong>Quarantine reason:</strong> {detail.quarantineReason}{detail.quarantinedAt && ` · ${formatDate(detail.quarantinedAt)}`}</p>}
          <p className="admin-media-storage-total">{detail.storage.blobCount} tracked blobs · {formatBytes(detail.storage.physicalBytes)} estimated physical storage</p>
          {detail.storage.blobs.length > 0 ? (
            <div className="data-table-wrap">
              <table className="data-table admin-media-blobs">
                <thead><tr><th>Object key</th><th>Kind / scheme</th><th>Size</th><th>Copies / pieces</th><th>Nodes</th><th>Last checked</th></tr></thead>
                <tbody>{detail.storage.blobs.map((blob) => (
                  <tr key={blob.key}>
                    <td><code>{blob.key}</code>{blob.segmentCount > 0 && <span className="admin-media-meta">{blob.segmentCount} segments</span>}</td>
                    <td>{blob.kind} / {blob.scheme}</td><td>{formatBytes(blob.size)}<span className="admin-media-meta">{formatBytes(blob.physicalBytes)} physical</span></td>
                    <td>{blob.storedCopies} / {blob.expectedCopies}</td>
                    <td>{blob.nodes.map((node) => typeof node === 'string' ? node : `${node.node} (p${node.index})`).join(', ') || 'None'}</td>
                    <td>{blob.lastCheckedAt ? formatDate(blob.lastCheckedAt) : 'Not checked'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="admin-media-empty">No storage metadata is recorded for this video.</p>}
        </section>
      )}
    </>
  );
}
