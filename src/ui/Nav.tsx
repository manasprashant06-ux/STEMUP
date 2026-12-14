import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { bookingHref, nextWeekday } from '../lib/data';
import { useAuth } from '../lib/auth';
import { SmartLink } from './SmartLink';

const LINKS = [
  { to: '/book', label: 'Seats' },
  { to: '/room', label: 'Classes & room' },
  { to: '/events', label: 'Events' },
  { to: '/services', label: 'Add ons' },
  { to: '/venue', label: 'At venue' },
  { to: '/tour', label: 'Tour' },
];

const ADMIN_LINKS = [
  { to: '/admin', label: 'Dashboard' },
  { to: '/updates', label: 'Updates' },
  { to: '/profile', label: 'Profile' },
];

export function Nav() {
  const d = nextWeekday();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  const isAdmin = user?.role === 'admin';
  const first = user?.fullName?.trim().split(/\s+/)[0];
  const cta = bookingHref('seat', { date: d.value, dur: '2h' });

  const handleLogout = () => {
    logout();
    if (isAdmin) nav('/login', { replace: true });
  };

  return (
    <header className="nav">
      <Link to={isAdmin ? '/admin' : '/'} className="wordmark" aria-label={isAdmin ? 'LocalHost admin dashboard' : 'LocalHost home'}>
        LocalHost
        <span className="tag">{isAdmin ? 'admin' : 'jayanagar'}</span>
      </Link>

      <nav aria-label="Primary" className="nav-links">
        {(isAdmin ? ADMIN_LINKS : LINKS).map((l) => (
          <NavLink key={l.to} to={l.to} className={({ isActive }) => (isActive ? 'on' : '')}>
            {l.label}
          </NavLink>
        ))}
      </nav>

      <div className="nav-end">
        {user ? (
          isAdmin ? (
            <>
              <NavLink className="who" to="/profile">{first ?? 'Admin'}</NavLink>
              <button type="button" className="btn btn-ghost nav-login" onClick={handleLogout}>
                Log out
              </button>
            </>
          ) : (
            <>
              <NavLink className="linkish hide-sm" to="/bookings">My bookings</NavLink>
              <NavLink className="who" to="/profile">{first ?? 'You'}</NavLink>
            </>
          )
        ) : (
          pathname !== '/login' && <Link className="btn btn-ghost nav-login" to="/login">Log in</Link>
        )}
        {!isAdmin && <SmartLink className="btn btn-amber nav-cta" href={cta}>Book a seat</SmartLink>}
        <button type="button" className="burger" aria-expanded={open} aria-controls="menu" aria-label="Menu" onClick={() => setOpen(!open)}>
          <span /><span />
        </button>
      </div>

      <div id="menu" className={`sheet ${open ? 'open' : ''}`} hidden={!open}>
        {isAdmin ? (
          <>
            <NavLink to="/admin">Dashboard</NavLink>
            <NavLink to="/updates">Updates</NavLink>
            <NavLink to="/profile">Profile</NavLink>
            <button type="button" onClick={handleLogout}>Log out</button>
          </>
        ) : (
          <>
            {[{ to: '/', label: 'Home' }, ...LINKS].map((l) => (
              <NavLink key={l.to} to={l.to} end={l.to === '/'}>{l.label}</NavLink>
            ))}
            {user ? (
              <>
                <NavLink to="/bookings">My bookings</NavLink>
                <NavLink to="/profile">Profile</NavLink>
                <button type="button" onClick={handleLogout}>Log out</button>
              </>
            ) : (
              <NavLink to="/login">Log in</NavLink>
            )}
          </>
        )}
      </div>
    </header>
  );
}
