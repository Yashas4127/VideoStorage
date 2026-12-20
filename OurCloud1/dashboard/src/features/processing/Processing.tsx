import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, CheckCircle2, Clock3, RotateCw, XCircle } from 'lucide-react';
import { api } from '../../api';
import type { VideoRow } from '../../api';
import { Button, EmptyState, ErrorText, LoadingState, Notice, PageHeader, StatusBadge } from '../../components/ui';
import { formatDate } from '../../format';

export function Processing() {
  const [videos, setVideos] = useState<VideoRow[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setRefreshing(true);
    try {
      setVideos(await api<VideoRow[]>('/videos'));
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  const busy = videos?.some((video) => ['UPLOADING', 'UPLOADED', 'PROCESSING'].includes(video.status)) ?? false;
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => { void load(); }, 5000);
    return () => window.clearInterval(timer);
  }, [busy, load]);

  const summary = useMemo(() => ({
    active: videos?.filter((video) => video.status === 'PROCESSING').length ?? 0,
    queued: videos?.filter((video) => video.status === 'UPLOADED').length ?? 0,
    completed: videos?.filter((video) => video.status === 'READY').length ?? 0,
    failed: videos?.filter((video) => video.status === 'FAILED').length ?? 0,
  }), [videos]);
  const jobs = (videos ?? []).filter((video) => ['UPLOADING', 'UPLOADED', 'PROCESSING', 'FAILED'].includes(video.status));

  return (
    <>
      <PageHeader
        title="Processing"
        description="Video state from the account API. Active items refresh automatically."
        action={<Button variant="secondary" onClick={() => void load()} disabled={refreshing}><RotateCw size={15} className={refreshing ? 'spin' : ''} />Refresh</Button>}
      />
      <ErrorText message={error} />
      <div className="metric-grid metric-grid-four">
        <Metric label="Processing" value={videos ? summary.active : '—'} icon={<Activity size={17} />} tone="blue" />
        <Metric label="Awaiting worker" value={videos ? summary.queued : '—'} icon={<Clock3 size={17} />} tone="amber" />
        <Metric label="Completed" value={videos ? summary.completed : '—'} icon={<CheckCircle2 size={17} />} tone="green" />
        <Metric label="Failed" value={videos ? summary.failed : '—'} icon={<XCircle size={17} />} tone="red" />
      </div>
      <section className="surface-card table-card section-block">
        <div className="section-heading table-heading">
          <div><h2>Recent jobs</h2><p>Job duration and retry controls are not provided by the current API.</p></div>
          <span className="table-count">{jobs.length} items</span>
        </div>
        {!videos && !error && <LoadingState label="Loading processing jobs" />}
        {videos && jobs.length === 0 && <EmptyState title="No active or failed jobs">Processing jobs will appear here as uploads enter the pipeline.</EmptyState>}
        {videos && jobs.length > 0 && (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead><tr><th>Video</th><th>State</th><th>Submitted</th><th>Resolution outputs</th></tr></thead>
              <tbody>{jobs.map((video) => (
                <tr key={video.publicId}>
                  <td><code>{video.publicId}</code>{video.error && <span className="row-detail error-detail">{video.error}</span>}</td>
                  <td><StatusBadge status={video.status} /></td>
                  <td>{formatDate(video.createdAt)}</td>
                  <td>{video.qualities.length ? video.qualities.join(', ') : 'Not available yet'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      <Notice title="Retry is not supported by the current API">
        Failed jobs can be inspected here, but retrying or cancelling a job requires a backend action endpoint that is not currently exposed.
      </Notice>
    </>
  );
}

function Metric({ label, value, icon, tone }: { label: string; value: string | number; icon: React.ReactNode; tone: string }) {
  return <article className="metric-card"><span className={`metric-icon metric-${tone}`}>{icon}</span><span className="metric-label">{label}</span><strong className="metric-value">{value}</strong></article>;
}
