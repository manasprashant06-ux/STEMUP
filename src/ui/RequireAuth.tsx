import { ReactNode, useEffect } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { Panel } from './Panel';

/** Redirects signed-in admins straight to /admin so they only see Admin / Login / Profile. */
export function CustomerOnly({ children }: { children: ReactNode }) {
  const user = useAuth((s) => s.user);
  if (user?.role === 'admin') return <Navigate to="/admin" replace />;
  return <>{children}</>;
}

/** Sends logged-out visitors to /login and brings them straight back. */
export function RequireAuth({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  const { user, ready } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  useEffect(() => {
    if (ready && !user) nav(`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`, { replace: true });
  }, [ready, user, nav, loc.pathname, loc.search]);
  if (!ready || !user) return null;
  if (admin && user.role !== 'admin') {
    return (
      <Panel>
        <h1 id="pg-h">Staff only.</h1>
        <p className="sub">This page is for LocalHost admins. Log in with an admin account to see it.</p>
        <button type="button" className="btn btn-amber" onClick={() => nav('/')}>Back to the room</button>
      </Panel>
    );
  }
  return <>{children}</>;
}
