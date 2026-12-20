import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { KeyRound, Search, ShieldCheck, UserRound, Users } from 'lucide-react';
import { api } from '../../api';
import type { ApiKeyRow, Role } from '../../api';
import { Button, EmptyState, ErrorText, LoadingState, PageHeader } from '../../components/ui';
import { formatBytes, formatDate, timeAgo } from '../../format';
import './adminUsers.css';

type ManagedUser = {
  cloudName: string;
  email: string;
  status: 'active' | 'suspended';
  isPlatformAdmin: boolean;
  uploadQuotaBytes: number | null;
  uploadBytesUsed: number;
  activeApiKeys: number;
  createdAt: string;
};
type UserList = { users: ManagedUser[]; total: number; page: number; limit: number };

function bytesText(bytes: number) {
  return bytes === 0 ? '0 B' : formatBytes(bytes);
}

export function AdminUsers() {
  const [users, setUsers] = useState<UserList | null>(null);
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedCloud, setSelectedCloud] = useState('');
  const [keys, setKeys] = useState<ApiKeyRow[] | null>(null);
  const [keysRevision, setKeysRevision] = useState(0);
  const [quotaText, setQuotaText] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const loadUsers = useCallback(async () => {
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: '25' });
      if (search) params.set('q', search);
      setUsers(await api<UserList>(`/admin/users?${params.toString()}`));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load customer accounts.');
    }
  }, [page, search]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: '25' });
    if (search) params.set('q', search);
    api<UserList>(`/admin/users?${params.toString()}`)
      .then((result) => { if (active) setUsers(result); })
      .catch((requestError: Error) => { if (active) setError(requestError.message); });
    return () => { active = false; };
  }, [page, search]);

  useEffect(() => {
    if (!selectedCloud) return;
    let active = true;
    api<ApiKeyRow[]>(`/admin/users/${encodeURIComponent(selectedCloud)}/keys`)
      .then((result) => { if (active) setKeys(result); })
      .catch((requestError: Error) => { if (active) setError(requestError.message); });
    return () => { active = false; };
  }, [selectedCloud, keysRevision]);

  const selectedUser = users?.users.find((user) => user.cloudName === selectedCloud);
  const pageCount = users ? Math.max(1, Math.ceil(users.total / users.limit)) : 1;

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const nextSearch = searchText.trim();
    if (nextSearch === search && page === 1) return;
    setUsers(null);
    setSelectedCloud('');
    setKeys(null);
    setPage(1);
    setSearch(nextSearch);
  }

  function selectUser(user: ManagedUser) {
    setSelectedCloud(user.cloudName);
    setKeys(null);
    setKeysRevision((current) => current + 1);
    setQuotaText(user.uploadQuotaBytes === null ? '' : String(user.uploadQuotaBytes));
    setError('');
    setNotice('');
  }

  async function changeStatus(user: ManagedUser) {
    const status = user.status === 'active' ? 'suspended' : 'active';
    if (!window.confirm(`${status === 'suspended' ? 'Suspend' : 'Reactivate'} ${user.email}?`)) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await api(`/admin/users/${encodeURIComponent(user.cloudName)}/status`, {
        method: 'PATCH',
        body: { status },
      });
      setUsers((current) => current && ({
        ...current,
        users: current.users.map((item) => item.cloudName === user.cloudName ? { ...item, status } : item),
      }));
      setNotice(status === 'suspended'
        ? 'Account suspended. Existing browser sessions and API-key requests are blocked.'
        : 'Account reactivated. The customer must sign in again; API keys remain active.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not update account status.');
    } finally {
      setBusy(false);
    }
  }

  async function saveQuota() {
    if (!selectedUser) return;
    const quotaBytes = quotaText.trim() === '' ? null : Number(quotaText);
    if (quotaBytes !== null && (!Number.isSafeInteger(quotaBytes) || quotaBytes < 0)) {
      setError('Enter a non-negative whole number of bytes, or leave the field empty for unlimited.');
      return;
    }
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const result = await api<{ uploadQuotaBytes: number | null; uploadBytesUsed: number }>(
        `/admin/users/${encodeURIComponent(selectedUser.cloudName)}/quota`,
        { method: 'PATCH', body: { uploadQuotaBytes: quotaBytes } },
      );
      setUsers((current) => current && ({
        ...current,
        users: current.users.map((item) => item.cloudName === selectedUser.cloudName
          ? { ...item, uploadQuotaBytes: result.uploadQuotaBytes, uploadBytesUsed: result.uploadBytesUsed }
          : item),
      }));
      setNotice('Upload quota saved. Existing usage is retained.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save this quota.');
    } finally {
      setBusy(false);
    }
  }

  async function changeKeyRole(key: ApiKeyRow, role: Role) {
    if (!selectedUser || key.status !== 'active') return;
    setError('');
    setNotice('');
    try {
      const updated = await api<ApiKeyRow>(
        `/admin/users/${encodeURIComponent(selectedUser.cloudName)}/keys/${encodeURIComponent(key.apiKey)}`,
        { method: 'PATCH', body: { role } },
      );
      setKeys((current) => current?.map((item) => item.apiKey === key.apiKey ? updated : item) ?? null);
      setNotice(`API-key role updated to ${role}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not change this API-key role.');
    }
  }

  async function revokeKey(key: ApiKeyRow) {
    if (!selectedUser || key.status !== 'active') return;
    if (!window.confirm(`Revoke ${key.apiKey}? Requests using it will stop working immediately.`)) return;
    setError('');
    setNotice('');
    try {
      await api(`/admin/users/${encodeURIComponent(selectedUser.cloudName)}/keys/${encodeURIComponent(key.apiKey)}`, { method: 'DELETE' });
      setKeysRevision((current) => current + 1);
      setNotice('API key revoked.');
      await loadUsers();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not revoke this API key.');
    }
  }

  return (
    <>
      <PageHeader title="User management" description="Search customer clouds, manage upload limits, suspend access, and administer API-key credentials." />
      <div className="admin-users-note">
        <ShieldCheck size={16} />
        <span>Platform-admin access is controlled only by <code>PLATFORM_ADMIN_EMAILS</code>. Customer roles below apply to API keys.</span>
      </div>
      <ErrorText message={error} />
      {notice && <p className="admin-users-notice" role="status">{notice}</p>}

      <section className="admin-users-list surface-card">
        <div className="admin-users-list-heading">
          <div><h2><Users size={16} /> Customer accounts</h2><p>{users ? `${users.total} total accounts` : 'Search by account email or cloud name.'}</p></div>
          <form className="admin-users-search" onSubmit={submitSearch}>
            <label>
              <span className="sr-only">Search customers</span>
              <Search size={15} />
              <input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search email or cloud" maxLength={100} />
            </label>
            <Button type="submit" variant="secondary">Search</Button>
          </form>
        </div>
        {users === null && !error && <LoadingState label="Loading customer accounts" />}
        {users?.users.length === 0 && <EmptyState title="No customer accounts found" icon={<UserRound size={22} />}>Try another email address or cloud name.</EmptyState>}
        {users && users.users.length > 0 && (
          <>
            <div className="data-table-wrap">
              <table className="data-table admin-users-table">
                <thead><tr><th>Cloud / email</th><th>Status</th><th>Upload usage</th><th>API keys</th><th>Created</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{users.users.map((user) => (
                  <tr key={user.cloudName}>
                    <td><strong>{user.cloudName}</strong><span className="admin-user-email">{user.email}{user.isPlatformAdmin && <em>Platform admin</em>}</span></td>
                    <td><span className={`admin-user-status admin-user-status-${user.status}`}>{user.status}</span></td>
                    <td>{bytesText(user.uploadBytesUsed)} / {user.uploadQuotaBytes === null ? 'Unlimited' : formatBytes(user.uploadQuotaBytes)}</td>
                    <td>{user.activeApiKeys}</td>
                    <td>{formatDate(user.createdAt)}</td>
                    <td><Button variant="quiet" onClick={() => selectUser(user)}>Manage</Button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="admin-users-pagination">
              <span>Page {users.page} of {pageCount}</span>
              <div>
                <Button variant="secondary" disabled={page <= 1} onClick={() => {
                  setUsers(null);
                  setSelectedCloud('');
                  setKeys(null);
                  setPage((current) => current - 1);
                }}>Previous</Button>
                <Button variant="secondary" disabled={page >= pageCount} onClick={() => {
                  setUsers(null);
                  setSelectedCloud('');
                  setKeys(null);
                  setPage((current) => current + 1);
                }}>Next</Button>
              </div>
            </div>
          </>
        )}
      </section>

      {selectedCloud && (
        <section className="admin-user-details surface-card">
          <div className="admin-users-list-heading">
            <div><h2><UserRound size={16} /> {selectedUser?.cloudName ?? selectedCloud}</h2><p>{selectedUser?.email ?? 'Customer details'}</p></div>
            {selectedUser && (
              <Button
                variant={selectedUser.status === 'active' ? 'danger' : 'secondary'}
                onClick={() => void changeStatus(selectedUser)}
                disabled={busy || (selectedUser.isPlatformAdmin && selectedUser.status === 'active')}
              >
                {selectedUser.status === 'active' ? 'Suspend account' : 'Reactivate account'}
              </Button>
            )}
          </div>
          {selectedUser?.isPlatformAdmin && <p className="admin-users-protected">This email is allowlisted as a platform administrator and cannot be suspended here.</p>}
          {selectedUser && (
            <div className="admin-user-quota">
              <div><strong>Source upload usage</strong><span>{bytesText(selectedUser.uploadBytesUsed)} used · {selectedUser.uploadQuotaBytes === null ? 'unlimited quota' : `quota ${formatBytes(selectedUser.uploadQuotaBytes)}`}</span></div>
              <label>
                <span>Upload quota in bytes (empty means unlimited)</span>
                <input type="number" min="0" step="1" value={quotaText} onChange={(event) => setQuotaText(event.target.value)} aria-label="Upload quota in bytes" />
              </label>
              <Button variant="secondary" onClick={() => void saveQuota()} disabled={busy}>Save quota</Button>
            </div>
          )}
          <div className="admin-user-keys-heading"><h3><KeyRound size={15} /> API keys</h3><p>Secrets are never shown. Changing a role affects subsequent requests.</p></div>
          {keys === null && !error && <LoadingState label="Loading customer API keys" />}
          {keys?.length === 0 && <p className="admin-user-keys-empty">This account has no API keys.</p>}
          {keys && keys.length > 0 && (
            <div className="data-table-wrap">
              <table className="data-table admin-user-keys-table">
                <thead><tr><th>Key</th><th>Role</th><th>Status</th><th>Last used</th><th>Created</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{keys.map((key) => (
                  <tr key={key.apiKey} className={key.status === 'revoked' ? 'row-revoked' : ''}>
                    <td><code>{key.apiKey}</code></td>
                    <td>
                      <select
                        aria-label={`Role for ${key.apiKey}`}
                        value={key.role}
                        disabled={key.status !== 'active' || busy}
                        onChange={(event) => void changeKeyRole(key, event.target.value as Role)}
                      >
                        <option value="upload">upload</option>
                        <option value="read">read</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td>{key.status}</td><td>{timeAgo(key.lastUsedAt)}</td><td>{formatDate(key.createdAt)}</td>
                    <td>{key.status === 'active' && <Button variant="quiet" onClick={() => void revokeKey(key)} disabled={busy}>Revoke</Button>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  );
}
