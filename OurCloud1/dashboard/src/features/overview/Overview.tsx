import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ArrowUpRight, CircleCheck, CircleHelp, HardDrive, KeyRound, Video } from 'lucide-react';
import { Link } from 'react-router';
import { api } from '../../api';
import type { ApiKeyRow, Me, VideoRow } from '../../api';
import { useAuth } from '../../auth';
import { formatBytes, formatDate, formatDuration } from '../../format';
import { Button, ErrorText, LoadingState, PageHeader, StatusBadge } from '../../components/ui';

type OverviewData = { me: Me; keys: ApiKeyRow[]; videos: VideoRow[] };
const EMPTY_VIDEOS: VideoRow[] = [];

export function Overview() {
  const { session, logoutEverywhere } = useAuth();
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setRefreshing(true);
    try {
      const [me, keys, videos] = await Promise.all([
        api<Me>('/accounts/me'),
        api<ApiKeyRow[]>('/keys'),
        api<VideoRow[]>('/videos'),
      ]);
      setData({ me, keys, videos });
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const timer = window.setInterval(() => { void load(); }, 30000);
    return () => window.clearInterval(timer);
  }, [load]);
  const videos = data?.videos ?? EMPTY_VIDEOS;
  const recent = videos.slice(0, 5);
  const ready = videos.filter((video) => video.status === 'READY').length;
  const active = videos.filter((video) => ['UPLOADING', 'UPLOADED', 'PROCESSING'].includes(video.status)).length;
  const activeKeys = data?.keys.filter((key) => key.status === 'active').length ?? 0;
  const uploadedBytes = videos.reduce((total, video) => total + (video.size ?? 0), 0);
  const states = useMemo(() => [
    { label: 'Ready', count: videos.filter((video) => video.status === 'READY').length, color: 'var(--success)' },
    { label: 'Processing', count: videos.filter((video) => video.status === 'PROCESSING').length, color: 'var(--accent)' },
    { label: 'Uploading', count: videos.filter((video) => video.status === 'UPLOADING' || video.status === 'UPLOADED').length, color: 'var(--warning)' },
    { label: 'Failed', count: videos.filter((video) => video.status === 'FAILED').length, color: 'var(--danger)' },
  ], [videos]);
  const maxState = Math.max(1, ...states.map((item) => item.count));

  async function onLogoutEverywhere() {
    if (!window.confirm('Log out on every device? API keys will keep working.')) return;
    try { await logoutEverywhere(); } catch (requestError) { setError((requestError as Error).message); }
  }

  return (
    <>
      <PageHeader
        title="Overview"
        description={`Your cloud at a glance${data?.me.email ? ` · ${data.me.email}` : ''}`}
        action={<Button variant="secondary" onClick={() => void load()} disabled={refreshing}><Activity size={15} className={refreshing ? 'spin' : ''} />Refresh</Button>}
      />
      <ErrorText message={error} />

      <div className="welcome-strip">
        <div><span className="welcome-eyebrow">WORKSPACE</span><strong>{session?.cloudName}</strong><span>Video storage and delivery</span></div>
        <div className="welcome-detail"><span>Account session</span><strong>{data?.me.email ?? 'Loading account…'}</strong></div>
        <Link to="/settings" className="welcome-link" aria-label="Open account settings"><ArrowUpRight size={17} /></Link>
      </div>

      <section className="metric-grid" aria-label="Account metrics">
        <MetricCard label="Total videos" value={data ? videos.length : '—'} icon={<Video size={18} />} tone="blue" detail={`${ready} ready to stream`} />
        <MetricCard label="Source data" value={data ? formatBytes(uploadedBytes) : '—'} icon={<HardDrive size={18} />} tone="violet" detail="Sum of original upload sizes" />
        <MetricCard label="Active jobs" value={data ? active : '—'} icon={<Activity size={18} />} tone="amber" detail="Uploading, queued, or processing" />
        <MetricCard label="Active API keys" value={data ? activeKeys : '—'} icon={<KeyRound size={18} />} tone="green" detail="Credentials with access" />
      </section>

      <div className="dashboard-grid">
        <section className="surface-card chart-card">
          <div className="section-heading">
            <div><span className="eyebrow">VIDEO PIPELINE</span><h2>Processing status</h2></div>
            <Link to="/processing" className="text-link">View jobs <ArrowUpRight size={14} /></Link>
          </div>
          {!data && !error ? <LoadingState label="Loading video metrics" /> : (
            <div className="status-chart" aria-label="Video counts by processing status">
              <div className="chart-total"><strong>{videos.length}</strong><span>videos</span></div>
              <div className="status-bars">
                {states.map((item) => (
                  <div className="status-bar-row" key={item.label}>
                    <span>{item.label}</span>
                    <div className="bar-track"><span style={{ width: `${Math.max(0, (item.count / maxState) * 100)}%`, background: item.color }} /></div>
                    <strong>{item.count}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="surface-card health-card">
          <div className="section-heading">
            <div><span className="eyebrow">PLATFORM</span><h2>Infrastructure health</h2></div>
            <Link to="/monitoring" className="text-link" aria-label="View monitoring"><ArrowUpRight size={15} /></Link>
          </div>
          <div className="health-unavailable">
            <span className="health-question"><CircleHelp size={20} /></span>
            <strong>Live health is unavailable</strong>
            <p>Node and service telemetry is not exposed by the current backend.</p>
          </div>
          <div className="health-meta"><span>Storage nodes</span><strong>Unknown</strong></div>
          <div className="health-meta"><span>Capacity utilization</span><strong>Unknown</strong></div>
          <Link to="/storage" className="health-link">View configured topology <ArrowUpRight size={14} /></Link>
        </section>
      </div>

      <div className="dashboard-grid dashboard-grid-lower">
        <section className="surface-card recent-card">
          <div className="section-heading">
            <div><span className="eyebrow">LATEST ACTIVITY</span><h2>Recent uploads</h2></div>
            <Link to="/videos" className="text-link">All videos <ArrowUpRight size={14} /></Link>
          </div>
          {!data && !error ? <LoadingState label="Loading recent uploads" /> : recent.length === 0 ? (
            <div className="compact-empty"><CircleCheck size={18} /><span>No uploads yet. Your new videos will appear here.</span></div>
          ) : (
            <div className="recent-list">
              {recent.map((video) => (
                <Link to="/videos" className="recent-row" key={video.publicId}>
                  <span className="recent-video-icon"><Video size={17} /></span>
                  <span className="recent-copy"><strong>{video.publicId}</strong><span>{formatDate(video.createdAt)} · {formatDuration(video.duration)}</span></span>
                  <StatusBadge status={video.status} />
                </Link>
              ))}
            </div>
          )}
        </section>
        <section className="surface-card events-card">
          <div className="section-heading">
            <div><span className="eyebrow">SYSTEM EVENTS</span><h2>Important events</h2></div>
          </div>
          <div className="compact-empty compact-empty-muted">
            <CircleHelp size={18} /><span>An event feed is not available from the current backend.</span>
          </div>
          <div className="data-footnote">Internal worker logs are intentionally not shown here.</div>
        </section>
      </div>

      <div className="overview-footer">
        <span>Storage capacity, node health, and zone-level distribution are not reported by the current API.</span>
        <Button variant="quiet" onClick={() => void onLogoutEverywhere()}>Log out everywhere</Button>
      </div>
    </>
  );
}

function MetricCard({ label, value, icon, tone, detail }: { label: string; value: string | number; icon: React.ReactNode; tone: string; detail: string }) {
  return (
    <article className="metric-card">
      <span className={`metric-icon metric-${tone}`}>{icon}</span>
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value}</strong>
      <span className="metric-detail">{detail}</span>
    </article>
  );
}
