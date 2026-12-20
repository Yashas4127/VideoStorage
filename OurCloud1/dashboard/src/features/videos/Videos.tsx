import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, Grid2X2, List, Play, RotateCw, Search, Video as VideoIcon, X } from 'lucide-react';
import { Link } from 'react-router';
import { api, playUrl } from '../../api';
import type { VideoRow, VideoStatus } from '../../api';
import { useAuth } from '../../auth';
import { formatBytes, formatDate, formatDuration } from '../../format';
import { Button, CopyButton, EmptyState, ErrorText, LoadingState, PageHeader, StatusBadge } from '../../components/ui';

type VideoView = 'grid' | 'table';
type VideoSort = 'newest' | 'oldest' | 'largest' | 'name';
const filters: Array<'ALL' | VideoStatus> = ['ALL', 'UPLOADING', 'UPLOADED', 'PROCESSING', 'READY', 'FAILED'];
const Player = lazy(() => import('../../components/Player').then((module) => ({ default: module.Player })));

export function Videos() {
  const { session } = useAuth();
  const cloud = session?.cloudName ?? '';
  const [videos, setVideos] = useState<VideoRow[] | null>(null);
  const [playing, setPlaying] = useState<VideoRow | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | VideoStatus>('ALL');
  const [sort, setSort] = useState<VideoSort>('newest');
  const [view, setView] = useState<VideoView>('table');
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setRefreshing(true);
    try { setVideos(await api<VideoRow[]>('/videos')); }
    catch (requestError) { setError((requestError as Error).message); }
    finally { setRefreshing(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  const isBusy = videos?.some((video) => !['READY', 'FAILED'].includes(video.status)) ?? false;
  useEffect(() => {
    if (!isBusy) return;
    const timer = window.setInterval(() => { void load(); }, 5000);
    return () => window.clearInterval(timer);
  }, [isBusy, load]);
  useEffect(() => {
    if (!playing) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setPlaying(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playing]);

  const filteredVideos = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...(videos ?? [])]
      .filter((video) => filter === 'ALL' || video.status === filter)
      .filter((video) => !query || video.publicId.toLowerCase().includes(query))
      .sort((a, b) => {
        if (sort === 'oldest') return a.createdAt.localeCompare(b.createdAt);
        if (sort === 'largest') return (b.size ?? 0) - (a.size ?? 0);
        if (sort === 'name') return a.publicId.localeCompare(b.publicId);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [filter, search, sort, videos]);
  const publicLink = (video: VideoRow) => `${window.location.origin}${playUrl(cloud, video.publicId, 'master.m3u8')}`;

  return (
    <>
      <PageHeader
        title="Videos"
        description="Browse your library, inspect processing status, and preview ready streams."
        action={<Button variant="secondary" onClick={() => void load()} disabled={refreshing}><RotateCw size={15} className={refreshing ? 'spin' : ''} />Refresh</Button>}
      />
      <ErrorText message={error} />

      <div className="video-toolbar">
        <label className="search-field">
          <Search size={17} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search videos" aria-label="Search videos by ID" />
          {search && <button className="search-clear" onClick={() => setSearch('')} aria-label="Clear search"><X size={15} /></button>}
        </label>
        <label className="select-field">
          <span className="sr-only">Filter by processing status</span>
          <select value={filter} onChange={(event) => setFilter(event.target.value as 'ALL' | VideoStatus)}>
            {filters.map((status) => <option value={status} key={status}>{status === 'ALL' ? 'All statuses' : status.toLowerCase()}</option>)}
          </select>
        </label>
        <label className="select-field sort-field">
          <ArrowDownUp size={15} />
          <span className="sr-only">Sort videos</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as VideoSort)}>
            <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
            <option value="largest">Largest first</option><option value="name">Name A–Z</option>
          </select>
        </label>
        <div className="view-switch" role="group" aria-label="Video display style">
          <button type="button" className={view === 'table' ? 'selected' : ''} onClick={() => setView('table')} aria-pressed={view === 'table'} aria-label="Table view"><List size={17} /></button>
          <button type="button" className={view === 'grid' ? 'selected' : ''} onClick={() => setView('grid')} aria-pressed={view === 'grid'} aria-label="Grid view"><Grid2X2 size={16} /></button>
        </div>
      </div>
      <div className="results-meta"><span>{videos ? `${filteredVideos.length} ${filteredVideos.length === 1 ? 'video' : 'videos'}` : 'Loading library'}</span><span>Polling every 5 seconds while processing</span></div>

      {videos === null && !error && <div className="surface-card"><LoadingState label="Loading your video library" /></div>}
      {videos && filteredVideos.length === 0 && (
        <div className="surface-card">
          <EmptyState title={videos.length === 0 ? 'Your library is empty' : 'No matching videos'} icon={<VideoIcon size={22} />}>
            {videos.length === 0
              ? <>Create an <Link to="/keys" className="inline-link">upload key</Link> and start uploads from your application using the existing SDK.</>
              : 'Try a different search or status filter.'}
          </EmptyState>
        </div>
      )}
      {videos && filteredVideos.length > 0 && view === 'table' && (
        <div className="surface-card data-table-wrap videos-table">
          <table className="data-table">
            <thead><tr><th>Video</th><th>Status</th><th>Size</th><th>Duration</th><th>Resolutions</th><th>Uploaded</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{filteredVideos.map((video) => (
              <tr key={video.publicId}>
                <td><button className="video-title-button" onClick={() => setPlaying(video)}><span className="table-video-icon"><VideoIcon size={16} /></span><code>{video.publicId}</code></button></td>
                <td><StatusBadge status={video.status} /></td>
                <td>{formatBytes(video.size)}</td><td>{formatDuration(video.duration)}</td>
                <td>{video.qualities.length ? <span className="quality-inline">{video.qualities.join(' · ')}</span> : '—'}</td>
                <td>{formatDate(video.createdAt)}</td>
                <td><button className="table-action" onClick={() => setPlaying(video)}>{video.status === 'READY' ? 'Preview' : 'Details'}</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {videos && filteredVideos.length > 0 && view === 'grid' && (
        <div className="video-grid">
          {filteredVideos.map((video) => (
            <article className="video-card" key={video.publicId}>
              <button className="video-thumbnail" onClick={() => setPlaying(video)} aria-label={`${video.status === 'READY' ? 'Preview' : 'View details for'} ${video.publicId}`}>
                {video.status === 'READY'
                  ? <img src={playUrl(cloud, video.publicId, 'thumb.jpg')} alt="" loading="lazy" />
                  : <span className="thumbnail-placeholder"><VideoIcon size={24} /></span>}
                <span className="thumbnail-action">{video.status === 'READY' ? <Play size={18} fill="currentColor" /> : <ArrowDownUp size={17} />}</span>
              </button>
              <div className="video-card-body">
                <div className="video-card-title"><code title={video.publicId}>{video.publicId}</code><StatusBadge status={video.status} /></div>
                <div className="video-card-meta"><span>{formatBytes(video.size)}</span><span>{formatDuration(video.duration)}</span><span>{formatDate(video.createdAt)}</span></div>
                <div className="video-card-foot"><span>{video.qualities.length ? video.qualities.join(' · ') : 'No renditions yet'}</span><button className="table-action" onClick={() => setPlaying(video)}>Details</button></div>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="video-capability-note">
        <span>Uploads are initiated by your app through the signed-upload SDK. The current API does not provide in-console upload or video deletion.</span>
        <Link to="/keys" className="text-link">Manage API keys <span aria-hidden="true">→</span></Link>
      </div>

      {playing && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPlaying(null); }}>
          <section className="video-modal" role="dialog" aria-modal="true" aria-labelledby="video-dialog-title">
            <header className="modal-header">
              <div><span className="eyebrow">VIDEO DETAILS</span><h2 id="video-dialog-title">{playing.publicId}</h2></div>
              <button className="icon-button" onClick={() => setPlaying(null)} aria-label="Close video details"><X size={19} /></button>
            </header>
            {playing.status === 'READY' ? (
              <div className="player-frame">
                <Suspense fallback={<div className="player-loading">Loading player…</div>}>
                  <Player src={playUrl(cloud, playing.publicId, 'master.m3u8')} />
                </Suspense>
              </div>
            ) : (
              <div className="preview-unavailable"><VideoIcon size={26} /><strong>Preview not available</strong><span>Video playback is available when processing is complete.</span></div>
            )}
            <div className="video-detail-grid">
              <Detail label="Status"><StatusBadge status={playing.status} /></Detail>
              <Detail label="File size">{formatBytes(playing.size)}</Detail>
              <Detail label="Duration">{formatDuration(playing.duration)}</Detail>
              <Detail label="Uploaded">{formatDate(playing.createdAt)}</Detail>
              <Detail label="Available resolutions">{playing.qualities.length ? playing.qualities.join(', ') : 'Not available'}</Detail>
              {playing.error && <Detail label="Processing error"><span className="error-detail">{playing.error}</span></Detail>}
            </div>
            {playing.status === 'READY' && <div className="modal-link-row"><span>HLS playback URL</span><code>{publicLink(playing)}</code><CopyButton text={publicLink(playing)} /></div>}
          </section>
        </div>
      )}
    </>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="video-detail"><span>{label}</span><strong>{children}</strong></div>;
}
