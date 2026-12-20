import { AlertTriangle, CheckCheck, RotateCw, ShieldCheck } from 'lucide-react';
import { PageHeader, Notice } from '../../components/ui';

export function Maintenance() {
  return (
    <>
      <PageHeader title="Data integrity" description="Understand the platform's repair and verification model." />
      <Notice title="Live integrity status and repair history are unavailable" tone="warning">
        The maintenance worker runs scrubbing and repair internally, but does not publish per-blob results or job history through a dashboard API.
      </Notice>
      <section className="integrity-summary">
        <div className="integrity-icon"><ShieldCheck size={23} /></div>
        <div><span className="eyebrow">PLATFORM DESIGN</span><h2>Integrity is checked before data is trusted</h2>
          <p>Stored replicas and erasure-coded pieces are verified against their recorded SHA-256 fingerprints during repair and scrubbing.</p>
        </div>
        <span className="data-availability"><span className="status-dot status-dot-muted" />Current status unknown</span>
      </section>
      <div className="integrity-grid">
        <article className="integrity-card">
          <span className="integrity-card-icon"><RotateCw size={18} /></span>
          <span className="eyebrow">RECOVERABLE</span>
          <h3>Repair can restore redundancy</h3>
          <p>When at least one healthy replica remains, or five healthy erasure-coded pieces are reachable, the worker can rebuild missing or corrupt copies.</p>
        </article>
        <article className="integrity-card integrity-risk">
          <span className="integrity-card-icon"><AlertTriangle size={18} /></span>
          <span className="eyebrow">PERMANENT DATA LOSS</span>
          <h3>Recovery threshold not met</h3>
          <p>A replicated blob with no healthy copy, or an erasure-coded blob with fewer than five healthy pieces, cannot be recovered by the configured scheme.</p>
        </article>
        <article className="integrity-card">
          <span className="integrity-card-icon"><CheckCheck size={18} /></span>
          <span className="eyebrow">SCRUBBING</span>
          <h3>Background fingerprint checks</h3>
          <p>The scrubber periodically queues blobs for verification. Run frequency is configured on the maintenance service and is not reported here.</p>
        </article>
      </div>
      <div className="data-footnote">These are recovery rules from the current backend implementation—not a live assessment of your cloud's data.</div>
    </>
  );
}
