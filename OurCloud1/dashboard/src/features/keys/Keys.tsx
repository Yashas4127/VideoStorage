import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Plus, Shield, Upload, Eye, ShieldCheck } from 'lucide-react';
import { api } from '../../api';
import type { ApiKeyRow, NewKey, Role } from '../../api';
import { useAuth } from '../../auth';
import { formatDate, timeAgo } from '../../format';
import { Button, Card, CodeBlock, CopyButton, EmptyState, ErrorText, LoadingState, PageHeader, SecretLine } from '../../components/ui';

const ROLES: { role: Role; title: string; text: string; icon: typeof Upload }[] = [
  { role: 'upload', title: 'Upload', text: 'Sign upload URLs for your application.', icon: Upload },
  { role: 'read', title: 'Read', text: 'Read-only access to your video files.', icon: Eye },
  { role: 'admin', title: 'Admin', text: 'Upload and read access. Use with care.', icon: ShieldCheck },
];

export function Keys() {
  const { session } = useAuth();
  const [keys, setKeys] = useState<ApiKeyRow[] | null>(null);
  const [role, setRole] = useState<Role>('upload');
  const [created, setCreated] = useState<NewKey | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setKeys(await api<ApiKeyRow[]>('/keys')); }
    catch (requestError) { setError((requestError as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function createKey() {
    setError('');
    setBusy(true);
    try {
      setCreated(await api<NewKey>('/keys', { method: 'POST', body: { role } }));
      await load();
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally { setBusy(false); }
  }

  async function revoke(apiKey: string) {
    if (!window.confirm(`Revoke ${apiKey}? Any server using it will stop working immediately.`)) return;
    setError('');
    try {
      await api(`/keys/${apiKey}`, { method: 'DELETE' });
      await load();
    } catch (requestError) {
      setError((requestError as Error).message);
    }
  }

  const sorted = [...(keys ?? [])].sort(
    (a, b) => Number(a.status === 'revoked') - Number(b.status === 'revoked') || b.createdAt.localeCompare(a.createdAt),
  );

  return (
    <>
      <PageHeader title="API keys" description="Create and manage credentials for trusted application servers." />
      <NoticeLine />
      <ErrorText message={error} />

      {created && (
        <div className="secret-panel">
          <div className="secret-panel-heading"><span className="secret-alert-icon"><Shield size={20} /></span><div><h2>Save this secret now</h2><p>The API secret is shown once and cannot be retrieved later.</p></div></div>
          <div className="secret-panel-fields">
            <SecretLine label="API key" value={created.apiKey} />
            <SecretLine label="API secret" value={created.apiSecret} />
            <CodeBlock code={`CLOUD_NAME=${session?.cloudName}\nAPI_KEY=${created.apiKey}\nAPI_SECRET=${created.apiSecret}`} />
          </div>
          <Button className="secret-done" onClick={() => setCreated(null)}>I've saved it</Button>
        </div>
      )}

      <Card className="create-key-card">
        <div className="section-heading"><div><span className="eyebrow">CREDENTIALS</span><h2>Create a key</h2></div><span className="section-action-icon"><Plus size={17} /></span></div>
        <div className="role-picker" role="group" aria-label="API key permission">
          {ROLES.map(({ role: keyRole, title, text, icon: Icon }) => (
            <button key={keyRole} type="button" onClick={() => setRole(keyRole)} aria-pressed={role === keyRole} className={`role-option${role === keyRole ? ' role-option-selected' : ''}`}>
              <span className="role-option-icon"><Icon size={17} /></span><strong>{title}</strong><span>{text}</span>
            </button>
          ))}
        </div>
        <div className="create-key-footer"><p>API secrets belong on your server—never embed them in browser code.</p><Button onClick={() => void createKey()} disabled={busy}><Plus size={15} />{busy ? 'Creating…' : `Create ${role} key`}</Button></div>
      </Card>

      <section className="surface-card section-block key-table-card">
        <div className="section-heading table-heading"><div><h2>Existing keys</h2><p>Secrets are never returned by the list endpoint.</p></div><span className="table-count">{keys?.length ?? '—'} total</span></div>
        {keys === null && !error && <LoadingState label="Loading API keys" />}
        {keys?.length === 0 && <EmptyState title="No API keys yet" icon={<KeyRound size={22} />}>Create a key above to connect an application server.</EmptyState>}
        {keys && keys.length > 0 && (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead><tr><th>Key</th><th>Permission</th><th>Status</th><th>Last used</th><th>Created</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{sorted.map((key) => (
                <tr key={key.apiKey} className={key.status === 'revoked' ? 'row-revoked' : ''}>
                  <td><div className="key-cell"><code>{key.apiKey}</code>{key.status === 'active' && <CopyButton text={key.apiKey} />}</div></td>
                  <td><span className="role-chip">{key.role}</span></td>
                  <td><span className={`key-state ${key.status === 'active' ? 'key-state-active' : ''}`}><span className="status-dot" />{key.status}</span></td>
                  <td>{timeAgo(key.lastUsedAt)}</td><td>{formatDate(key.createdAt)}</td>
                  <td>{key.status === 'active' && <button className="revoke-button" onClick={() => void revoke(key.apiKey)}>Revoke</button>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function NoticeLine() {
  return <div className="key-security-note"><ShieldCheck size={17} /><span>Use least-privilege keys. Revoking a key immediately disables requests made with it.</span></div>;
}
