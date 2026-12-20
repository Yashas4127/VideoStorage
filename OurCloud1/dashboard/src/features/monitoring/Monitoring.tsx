import { Activity, CircleOff, Database, Radio, Server, Workflow } from 'lucide-react';
import { PageHeader, Notice } from '../../components/ui';

const services = [
  { name: 'Gateway', detail: 'Authentication and API requests', icon: Server },
  { name: 'MongoDB', detail: 'Accounts, videos, and blob metadata', icon: Database },
  { name: 'Redis', detail: 'Node heartbeats and coordination', icon: Workflow },
  { name: 'Kafka', detail: 'Video processing and repair queues', icon: Radio },
  { name: 'Processing workers', detail: 'FFmpeg and HLS rendition pipeline', icon: Activity },
  { name: 'Maintenance worker', detail: 'Storage monitoring and repair', icon: CircleOff },
];

export function Monitoring() {
  return (
    <>
      <PageHeader title="Monitoring" description="Service visibility for your OurCloud deployment." />
      <Notice title="Health checks and service metrics are not exposed by the gateway" tone="warning">
        The dashboard cannot verify connectivity or worker status. A successful account API response confirms only that this request reached the gateway.
      </Notice>
      <section className="surface-card section-block">
        <div className="section-heading table-heading">
          <div><h2>Connected services</h2><p>Configured backend dependencies, with no live status signal.</p></div>
          <span className="data-availability"><span className="status-dot status-dot-muted" />Unknown</span>
        </div>
        <div className="service-list">
          {services.map(({ name, detail, icon: Icon }) => (
            <div className="service-row" key={name}>
              <span className="service-icon"><Icon size={18} /></span>
              <div className="service-copy"><strong>{name}</strong><span>{detail}</span></div>
              <span className="service-status">No health signal</span>
            </div>
          ))}
        </div>
      </section>
      <div className="section-block alert-empty">
        <span className="alert-empty-icon"><Activity size={19} /></span>
        <div><strong>No live alert feed</strong><p>System alerts are not available through a user-facing endpoint.</p></div>
      </div>
    </>
  );
}
