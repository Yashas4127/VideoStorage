import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import {
  Activity, BookOpen, Box, ChevronLeft, ChevronRight, CircleHelp, Cloud, Gauge,
  HardDrive, KeyRound, Menu, Moon, Sun, Users, Video, Wrench, X, Clapperboard,
} from 'lucide-react';
import { useAuth } from '../auth';
import { useTheme } from '../hooks/useTheme';
import { Logo } from './ui';

const navigation = [
  { to: '/', label: 'Overview', icon: Gauge, end: true, group: 'Workspace' },
  { to: '/videos', label: 'Videos', icon: Video, group: 'Workspace' },
  { to: '/processing', label: 'Processing', icon: Activity, group: 'Workspace' },
  { to: '/storage', label: 'Storage', icon: HardDrive, group: 'Infrastructure' },
  { to: '/maintenance', label: 'Data integrity', icon: Wrench, group: 'Infrastructure' },
  { to: '/monitoring', label: 'Monitoring', icon: Cloud, group: 'Infrastructure' },
  { to: '/keys', label: 'API keys', icon: KeyRound, group: 'Manage' },
  { to: '/settings', label: 'Settings', icon: CircleHelp, group: 'Manage' },
  { to: '/docs', label: 'Documentation', icon: BookOpen, group: 'Manage' },
  { to: '/admin/docs', label: 'Docs admin', icon: BookOpen, group: 'Manage' },
  { to: '/admin/users', label: 'User management', icon: Users, group: 'Manage' },
  { to: '/admin/media', label: 'Media administration', icon: Clapperboard, group: 'Manage' },
];

export function Layout() {
  const { session, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const isPlatformAdmin = session?.isPlatformAdmin === true;
  const activePage = location.pathname.startsWith('/admin/docs')
    ? 'Docs admin'
    : location.pathname.startsWith('/admin/users')
      ? 'User management'
      : location.pathname.startsWith('/admin/media')
        ? 'Media administration'
    : navigation.find((item) => item.to === location.pathname)?.label ?? 'Overview';

  function closeMobile() {
    setMobileOpen(false);
  }

  return (
    <div className={`app-shell${collapsed ? ' sidebar-collapsed' : ''}`}>
      {mobileOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={closeMobile} />}
      <aside className={`sidebar${mobileOpen ? ' sidebar-open' : ''}`} aria-label="Main navigation">
        <div className="sidebar-brand">
          <Logo />
          <button className="icon-button mobile-close" onClick={closeMobile} aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>
        <div className="workspace-switcher">
          <span className="workspace-mark"><Box size={17} /></span>
          <span className="workspace-copy">
            <span className="workspace-label">Workspace</span>
            <span className="workspace-name" title={session?.cloudName}>{session?.cloudName}</span>
          </span>
          <ChevronRight className="workspace-chevron" size={15} />
        </div>
        <nav className="sidebar-nav">
          {['Workspace', 'Infrastructure', 'Manage'].map((group) => (
            <div className="nav-group" key={group}>
              <p className="nav-group-label">{group}</p>
              {navigation.filter((item) => item.group === group && (!item.to.startsWith('/admin/') || isPlatformAdmin)).map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  title={collapsed ? label : undefined}
                  onClick={closeMobile}
                  className={({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`}
                >
                  <Icon size={18} strokeWidth={1.8} />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-system-note">
            <span className="status-dot status-dot-muted" />
            <span>Service telemetry unavailable</span>
          </div>
          <button className="sidebar-account" onClick={logout} title="Sign out">
            <span className="avatar">{(session?.cloudName?.[0] ?? 'O').toUpperCase()}</span>
            <span className="account-copy">
              <span className="account-name">{session?.cloudName}</span>
              <span className="account-meta">Sign out</span>
            </span>
            <ChevronLeft className="account-arrow" size={16} />
          </button>
        </div>
        <button
          className="sidebar-collapse icon-button"
          onClick={() => setCollapsed((value) => !value)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
        </button>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
              <Menu size={19} />
            </button>
            <div className="breadcrumbs"><span>OurCloud</span><span className="breadcrumb-divider">/</span><strong>{activePage}</strong></div>
          </div>
          <div className="topbar-actions">
            <span className="topbar-cloud"><span className="status-dot status-dot-muted" />{session?.cloudName}</span>
            <button className="icon-button" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </header>
        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
