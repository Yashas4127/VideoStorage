import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import type { ReactNode } from 'react';
import { useAuth } from './auth';
import { Layout } from './components/Layout';

const Login = lazy(() => import('./pages/Login').then((module) => ({ default: module.Login })));
const Signup = lazy(() => import('./pages/Signup').then((module) => ({ default: module.Signup })));
const Overview = lazy(() => import('./features/overview/Overview').then((module) => ({ default: module.Overview })));
const Videos = lazy(() => import('./features/videos/Videos').then((module) => ({ default: module.Videos })));
const Keys = lazy(() => import('./features/keys/Keys').then((module) => ({ default: module.Keys })));
const Storage = lazy(() => import('./features/storage/Storage').then((module) => ({ default: module.Storage })));
const Processing = lazy(() => import('./features/processing/Processing').then((module) => ({ default: module.Processing })));
const Maintenance = lazy(() => import('./features/maintenance/Maintenance').then((module) => ({ default: module.Maintenance })));
const Monitoring = lazy(() => import('./features/monitoring/Monitoring').then((module) => ({ default: module.Monitoring })));
const Settings = lazy(() => import('./features/settings/Settings').then((module) => ({ default: module.Settings })));
const DeveloperDocs = lazy(() => import('./features/docs/DeveloperDocs').then((module) => ({ default: module.DeveloperDocs })));
const AdminDocs = lazy(() => import('./features/docs/AdminDocs').then((module) => ({ default: module.AdminDocs })));
const AdminUsers = lazy(() => import('./features/users/AdminUsers').then((module) => ({ default: module.AdminUsers })));
const AdminMedia = lazy(() => import('./features/media/AdminMedia').then((module) => ({ default: module.AdminMedia })));

// Pages for logged-in people only
function RequireLogin({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  return session ? <>{children}</> : <Navigate to="/login" replace />;
}

// Login/Signup: if already logged in, go to the dashboard
function GuestOnly({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  return session ? <Navigate to="/" replace /> : <>{children}</>;
}

export function App() {
  return (
    <Suspense fallback={<div className="route-loading" role="status">Loading OurCloud…</div>}>
      <Routes>
        <Route path="/docs" element={<DeveloperDocs />} />
        <Route path="/docs/:pageId" element={<DeveloperDocs />} />
        <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/signup" element={<GuestOnly><Signup /></GuestOnly>} />

        <Route element={<RequireLogin><Layout /></RequireLogin>}>
          <Route path="/" element={<Overview />} />
          <Route path="/videos" element={<Videos />} />
          <Route path="/processing" element={<Processing />} />
          <Route path="/storage" element={<Storage />} />
          <Route path="/maintenance" element={<Maintenance />} />
          <Route path="/monitoring" element={<Monitoring />} />
          <Route path="/keys" element={<Keys />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/admin/docs" element={<AdminDocs />} />
          <Route path="/admin/users" element={<AdminUsers />} />
          <Route path="/admin/media" element={<AdminMedia />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}