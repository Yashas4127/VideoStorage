import { useState } from 'react';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { AlertCircle, Check, CircleHelp, Copy, LoaderCircle } from 'lucide-react';
import type { VideoStatus } from '../api';

export function Logo() {
  return (
    <div className="brand-lockup" aria-label="OurCloud">
      <span className="brand-glyph"><span /></span>
      <span>ourcloud</span>
    </div>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'quiet' | 'danger' };

export function Button({ variant = 'primary', className = '', ...props }: ButtonProps) {
  return <button className={`button button-${variant} ${className}`} {...props} />;
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode };

export function Input({ label, hint, ...props }: InputProps) {
  return (
    <label className="field-label">
      <span>{label}</span>
      <input className="text-input" {...props} />
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`surface-card ${className}`}>{children}</section>;
}

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="page-heading-action">{action}</div>}
    </div>
  );
}

export function ErrorText({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div className="feedback feedback-error" role="alert">
      <AlertCircle size={17} />
      <span>{message}</span>
    </div>
  );
}

export function Notice({ title, children, tone = 'info' }: { title: string; children: ReactNode; tone?: 'info' | 'warning' }) {
  return (
    <div className={`notice notice-${tone}`}>
      {tone === 'warning' ? <AlertCircle size={18} /> : <CircleHelp size={18} />}
      <div><strong>{title}</strong><p>{children}</p></div>
    </div>
  );
}

export function LoadingState({ label = 'Loading data' }: { label?: string }) {
  return (
    <div className="loading-state" role="status" aria-label={label}>
      <LoaderCircle className="spin" size={18} />
      <span>{label}…</span>
    </div>
  );
}

export function EmptyState({ title, children, icon }: { title: string; children: ReactNode; icon?: ReactNode }) {
  return (
    <div className="empty-state">
      <span className="empty-icon">{icon ?? <CircleHelp size={22} />}</span>
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
  );
}

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  return (
    <span className="copy-control">
      <button
        type="button"
        className="copy-button"
        aria-label={copied ? 'Copied to clipboard' : 'Copy to clipboard'}
        onClick={async () => {
          setError('');
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1600);
          } catch {
            setError('Clipboard access was denied by your browser.');
          }
        }}
      >
        {copied ? <Check size={15} /> : <Copy size={15} />}
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </button>
      {error && <span className="copy-error" role="status">{error}</span>}
    </span>
  );
}

export function SecretLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="secret-line">
      <p className="eyebrow">{label}</p>
      <div className="secret-value"><code>{value}</code><CopyButton text={value} /></div>
    </div>
  );
}

export function CodeBlock({ code }: { code: string }) {
  return (
    <div className="code-block">
      <div className="code-action"><CopyButton text={code} /></div>
      <pre>{code}</pre>
    </div>
  );
}

export function StatusBadge({ status }: { status: VideoStatus }) {
  const styles: Record<VideoStatus, string> = {
    READY: 'badge-success',
    PROCESSING: 'badge-progress',
    UPLOADED: 'badge-pending',
    UPLOADING: 'badge-progress',
    FAILED: 'badge-danger',
    QUARANTINED: 'badge-danger',
    DELETING: 'badge-danger',
  };
  return (
    <span className={`status-badge ${styles[status]}`}>
      <span className="status-dot" />
      {status.toLowerCase()}
    </span>
  );
}

export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="auth-page">
      <aside className="auth-aside">
        <Logo />
        <div className="auth-pitch">
          <span className="eyebrow">VIDEO INFRASTRUCTURE, SIMPLIFIED</span>
          <h1>One cloud for every frame.</h1>
          <p>Reliable video storage and adaptive streaming, across a resilient multi-zone platform.</p>
        </div>
        <p className="auth-footnote">Private by design. Built for your workflow.</p>
      </aside>
      <main className="auth-main">
        <div className="auth-form-wrap">
          <div className="auth-mobile-brand"><Logo /></div>
          <span className="eyebrow">OURCLOUD CONSOLE</span>
          <h2>{title}</h2>
          {children}
        </div>
      </main>
    </div>
  );
}
