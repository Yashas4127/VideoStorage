import { HardDrive, MapPin } from 'lucide-react';
import { PageHeader, Notice } from '../../components/ui';

const zones = [
  { name: 'Zone A', id: 'A', nodes: ['A1', 'A2', 'A3'] },
  { name: 'Zone B', id: 'B', nodes: ['B1', 'B2', 'B3'] },
  { name: 'Zone C', id: 'C', nodes: ['C1', 'C2', 'C3'] },
];

export function Storage() {
  return (
    <>
      <PageHeader title="Storage infrastructure" description="Nine configured storage nodes across three availability zones." />
      <Notice title="Live node telemetry is not available" tone="warning">
        The gateway does not expose heartbeat, capacity, or per-node health data to the dashboard. Node states and storage usage are intentionally not estimated.
      </Notice>

      <section className="topology-panel">
        <div className="section-heading">
          <div><span className="eyebrow">NODE TOPOLOGY</span><h2>Storage fleet</h2></div>
          <span className="data-availability"><span className="status-dot status-dot-muted" />Configuration only</span>
        </div>
        <div className="zone-grid">
          {zones.map((zone) => (
            <section className="zone-card" key={zone.id} aria-labelledby={`zone-${zone.id}`}>
              <div className="zone-header">
                <span className="zone-icon"><MapPin size={16} /></span>
                <div><h3 id={`zone-${zone.id}`}>{zone.name}</h3><span>3 configured nodes</span></div>
                <span className="zone-label">{zone.id}</span>
              </div>
              <div className="node-list">
                {zone.nodes.map((node) => (
                  <div className="node-row" key={node}>
                    <span className="node-icon"><HardDrive size={16} /></span>
                    <code>{node}</code>
                    <span className="node-status">Status unavailable</span>
                  </div>
                ))}
              </div>
              <div className="zone-capacity">
                <span>Capacity utilization</span><strong>Not reported</strong>
                <div className="capacity-track capacity-unknown"><span /></div>
              </div>
            </section>
          ))}
        </div>
      </section>

      <section className="section-block">
        <div className="section-heading">
          <div><span className="eyebrow">PLACEMENT MODEL</span><h2>Designed for resilience</h2></div>
        </div>
        <div className="info-grid">
          <article className="info-card">
            <span className="info-number">03</span><h3>Availability zones</h3>
            <p>Node inventory is configured across zones A, B, and C. Live zone health is not exposed.</p>
          </article>
          <article className="info-card">
            <span className="info-number">3×</span><h3>Replicated uploads</h3>
            <p>Incoming chunks are written to nodes in separate zones and acknowledged at a two-copy quorum.</p>
          </article>
          <article className="info-card">
            <span className="info-number">5 + 4</span><h3>Erasure-coded parts</h3>
            <p>Processing defaults HLS parts to five data pieces plus four parity pieces; the worker configuration can override this.</p>
          </article>
        </div>
      </section>
    </>
  );
}
