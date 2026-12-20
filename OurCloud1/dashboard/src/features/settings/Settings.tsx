import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Bell, KeyRound, LogOut, Moon, Sun, UserRound } from 'lucide-react';
import { api } from '../../api';
import type { Me } from '../../api';
import { useAuth } from '../../auth';
import { useTheme } from '../../hooks/useTheme';
import { Button, ErrorText, LoadingState, PageHeader } from '../../components/ui';
import { formatDate } from '../../format';

export function Settings() {
  const { session, logoutEverywhere } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [account, setAccount] = useState<Me | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Me>('/accounts/me').then(setAccount).catch((requestError) => setError(requestError.message));
  }, []);

  async function endAllSessions() {
    if (!window.confirm('End all login sessions for this account? API keys will continue to work.')) return;
    setError('');
    setBusy(true);
    try {
      await logoutEverywhere();
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Settings" description="Manage your account and console preferences." />
      <ErrorText message={error} />
      <section className="settings-section">
        <div className="settings-section-title"><span className="settings-title-icon"><UserRound size={17} /></span><div><h2>Account</h2><p>Identity and active cloud workspace.</p></div></div>
        <div className="settings-list">
          {!account && !error && <LoadingState label="Loading account" />}
          <SettingRow label="Email address" detail={account?.email ?? (error ? 'Unavailable' : 'Loading…')} />
          <SettingRow label="Cloud name" detail={session?.cloudName ?? '—'} />
          <SettingRow label="Current session expires" detail={formatDate(session?.expiresAt)} />
        </div>
      </section>
      <section className="settings-section">
        <div className="settings-section-title"><span className="settings-title-icon">{theme === 'dark' ? <Moon size={17} /> : <Sun size={17} />}</span><div><h2>Appearance</h2><p>Choose the console color theme for this browser.</p></div></div>
        <div className="settings-row">
          <div className="setting-copy"><strong>Color theme</strong><span>Saved locally and applied across the console.</span></div>
          <div className="theme-options" role="group" aria-label="Color theme">
            <button type="button" className={`theme-option${theme === 'light' ? ' selected' : ''}`} onClick={() => theme !== 'light' && toggleTheme()} aria-pressed={theme === 'light'}><Sun size={15} />Light</button>
            <button type="button" className={`theme-option${theme === 'dark' ? ' selected' : ''}`} onClick={() => theme !== 'dark' && toggleTheme()} aria-pressed={theme === 'dark'}><Moon size={15} />Dark</button>
          </div>
        </div>
      </section>
      <section className="settings-section">
        <div className="settings-section-title"><span className="settings-title-icon"><Bell size={17} /></span><div><h2>Notifications</h2><p>Notification preferences are not supported by the current backend.</p></div></div>
        <div className="settings-row"><div className="setting-copy"><strong>Service alerts</strong><span>No notification delivery or preferences endpoint is configured.</span></div><span className="availability-pill">Unavailable</span></div>
      </section>
      <section className="settings-section">
        <div className="settings-section-title"><span className="settings-title-icon"><KeyRound size={17} /></span><div><h2>Access</h2><p>Credentials used by your application servers.</p></div></div>
        <div className="settings-row"><div className="setting-copy"><strong>API keys</strong><span>Create, review, and revoke account keys.</span></div><Link to="/keys" className="text-link">Manage keys <span aria-hidden="true">→</span></Link></div>
      </section>
      <section className="settings-section settings-danger">
        <div className="settings-section-title"><span className="settings-title-icon"><LogOut size={17} /></span><div><h2>Sessions</h2><p>Sign out from every device. API keys are not affected.</p></div></div>
        <div className="settings-row"><div className="setting-copy"><strong>End all sessions</strong><span>This action invalidates all existing login tokens.</span></div><Button variant="danger" onClick={() => void endAllSessions()} disabled={busy}>{busy ? 'Signing out…' : 'Log out everywhere'}</Button></div>
      </section>
    </>
  );
}

function SettingRow({ label, detail }: { label: string; detail: string }) {
  return <div className="settings-row"><span className="setting-label">{label}</span><strong className="setting-value">{detail}</strong></div>;
}
