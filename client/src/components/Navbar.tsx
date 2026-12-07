import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Calendar, Compass, CreditCard, Eye, Home, Menu, Package, ShieldCheck, User as UserIcon, Users, X, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/book-room', label: 'Book the Room', icon: Users },
  { to: '/events', label: 'Events', icon: Sparkles },
  { to: '/services', label: 'Services', icon: Package },
  { to: '/book-seat', label: 'Book a Seat', icon: Calendar },
  { to: '/virtual-tour', label: 'Virtual Tour', icon: Eye },
  { to: '/my-bookings', label: 'My Bookings', icon: CreditCard },
  { to: '/profile', label: 'Profile', icon: UserIcon },
];

// Administrators only see what they need to run the room; the customer booking pages stay
// reachable through "View Website".
const ADMIN_NAV_ITEMS = [
  { to: '/admin', label: 'Admin Dashboard', icon: ShieldCheck },
  { to: '/', label: 'View Website', icon: Home },
];

export function Navbar() {
  const { user, quickDemoLogin, authConfig } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const isAdmin = user?.role === 'admin';
  const navItems = isAdmin ? ADMIN_NAV_ITEMS : NAV_ITEMS;

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#11112B]/90 backdrop-blur-xl">
      {/* Single designated room clarity strip */}
      <div className="border-b border-white/5 bg-[#151433] px-4 py-1.5 text-xs text-stone-400">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
            <span>
              <strong className="text-stone-200">1 Designated Room · 48 Seats</strong> · 2nd Floor, Achyuta Nilaya, 4th Block, Jayanagar, Bengaluru
            </span>
          </div>
          {authConfig?.demoMode && (
          <div className="hidden items-center gap-2 sm:flex">
            <span className="text-stone-500">Demo accounts:</span>
            {(['student', 'institution', 'organizer'] as const).map((role) => (
              <button
                key={role}
                onClick={() => quickDemoLogin(role)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize transition ${
                  user?.role === role
                    ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                    : 'bg-white/5 text-stone-300 hover:bg-white/10'
                }`}
              >
                {role}
              </button>
            ))}
          </div>
          )}
        </div>
      </div>

      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <Link to={isAdmin ? '/admin' : '/'} className="flex shrink-0 items-center gap-3" aria-label="LOCAL HOST home">
          <span className="flex items-center rounded-xl bg-white px-2.5 py-1 shadow-lg shadow-violet-900/30 ring-1 ring-white/20">
            <img src="/stemup-logo-wordmark.png" alt="LOCAL HOST logo" className="h-9 w-auto" />
          </span>
          <span className="font-display text-base font-extrabold tracking-wide text-white">
            LOCAL <span className="text-violet-300">HOST</span>
          </span>
          <span className="hidden sm:block text-[10px] uppercase leading-tight tracking-[0.18em] text-stone-400">
            Smart Room
            <br />
            48 Seats
          </span>
        </Link>

        <nav className="hidden lg:flex items-center gap-1">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30'
                    : 'text-stone-300 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {user ? (
            <Link
              to="/profile"
              className="hidden sm:flex items-center gap-2 rounded-xl border border-white/10 bg-[#1B1A3E] px-3 py-1.5 text-xs hover:border-wood-400/50 transition"
            >
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              <span className="font-medium text-stone-200 max-w-[120px] truncate">{user.fullName}</span>
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase text-stone-300">{user.role}</span>
            </Link>
          ) : (
            <Link
              to="/profile"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-charcoal-950 hover:bg-amber-400 transition"
            >
              <Compass className="h-3.5 w-3.5" />
              Sign Up / Sign In
            </Link>
          )}

          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="rounded-lg border border-white/10 p-2 text-stone-300 lg:hidden"
            aria-label="Toggle menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#151433] px-4 py-3 lg:hidden">
          <div className="grid grid-cols-2 gap-2">
            {navItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium ${
                    isActive ? 'bg-amber-500/15 text-amber-300' : 'bg-white/5 text-stone-300'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}
