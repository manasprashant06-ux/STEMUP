import { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Calendar, Compass, CreditCard, Eye, Home, MapPin, Menu, Package, ShieldCheck, User as UserIcon, Users, X, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PromoCard } from './PromoCard';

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

type NavItem = (typeof NAV_ITEMS)[number];

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-1" aria-label="Primary">
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to + label}
          to={to}
          end={to === '/'}
          onClick={onNavigate}
          className={({ isActive }) =>
            `group relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[14px] font-medium transition-colors ${
              isActive
                ? 'bg-amber-500/[0.10] text-stone-50'
                : 'text-stone-400 hover:bg-white/[0.04] hover:text-stone-100'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <span
                className={`absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-amber-500 transition-opacity ${
                  isActive ? 'opacity-100' : 'opacity-0'
                }`}
                aria-hidden="true"
              />
              <Icon
                className={`h-[18px] w-[18px] transition-colors ${
                  isActive ? 'text-amber-500' : 'text-stone-500 group-hover:text-stone-300'
                }`}
              />
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

function Brand({ isAdmin }: { isAdmin: boolean }) {
  return (
    <Link to={isAdmin ? '/admin' : '/'} className="flex items-center gap-3" aria-label="LocalHost home">
      <img src="/localhost-logo.svg" alt="" className="h-10 w-10 shrink-0" />
      <span className="font-display text-[19px] font-bold leading-none tracking-tight text-stone-50">
        LOCAL <span className="text-amber-500">HOST</span>
        <span className="mt-1.5 block whitespace-nowrap text-[9px] font-medium uppercase tracking-[0.12em] text-stone-500">Smart Room · 48 Seats</span>
      </span>
    </Link>
  );
}

export function Navbar() {
  const { user, quickDemoLogin, authConfig } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const isAdmin = user?.role === 'admin';
  const navItems = isAdmin ? ADMIN_NAV_ITEMS : NAV_ITEMS;
  const showPromo = !isAdmin && location.pathname !== '/book-room';

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col border-r border-white/[0.07] bg-gradient-to-b from-[#131415] to-[#0E0F10] px-4 pb-5 pt-6 lg:flex">
        <div className="px-1.5">
          <Brand isAdmin={isAdmin} />
        </div>

        <div className="mt-8 flex-1 overflow-y-auto">
          <NavList items={navItems} />
        </div>

        {showPromo && <PromoCard className="mt-5" />}
      </aside>

      {/* Top bar (all sizes) */}
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#101112]/90 backdrop-blur-md lg:pl-[248px]">
        <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="lg:hidden">
              <Brand isAdmin={isAdmin} />
            </div>
            <div className="hidden min-w-0 items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-xs text-stone-400 md:flex">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span className="truncate">
                <strong className="font-semibold text-stone-100">1 Designated Room · 48 Seats</strong> · 2nd Floor, Achyuta Nilaya, 4th Block, Jayanagar, Bengaluru
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {authConfig?.demoMode && (
              <div className="hidden items-center gap-1.5 xl:flex">
                <span className="text-[11px] text-stone-500">Demo accounts</span>
                {(['student', 'institution', 'organizer'] as const).map((role) => (
                  <button
                    key={role}
                    onClick={() => quickDemoLogin(role)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium capitalize ${
                      user?.role === role
                        ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40'
                        : 'bg-white/[0.05] text-stone-300 hover:bg-white/10'
                    }`}
                  >
                    {role}
                  </button>
                ))}
              </div>
            )}

            {user ? (
              <Link
                to="/profile"
                className="hidden items-center gap-2.5 rounded-full border border-white/10 bg-[#171819] py-1 pl-1 pr-3.5 text-xs hover:border-amber-500/40 sm:flex"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-500 text-[11px] font-bold text-charcoal-950">
                  {user.fullName?.trim().charAt(0).toUpperCase() || 'U'}
                </span>
                <span className="max-w-[120px] truncate font-medium text-stone-100">{user.fullName}</span>
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-stone-400">{user.role}</span>
              </Link>
            ) : (
              <Link
                to="/profile"
                className="hidden items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-charcoal-950 shadow-cta hover:bg-amber-400 sm:inline-flex"
              >
                <Compass className="h-3.5 w-3.5" />
                Sign Up / Sign In
              </Link>
            )}

            <button
              onClick={() => setMobileOpen((v) => !v)}
              className="rounded-lg border border-white/10 p-2 text-stone-300 hover:bg-white/5 lg:hidden"
              aria-label="Toggle menu"
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="max-h-[calc(100vh-64px)] overflow-y-auto border-t border-white/[0.07] bg-[#131415] px-4 py-4 lg:hidden">
            <NavList items={navItems} onNavigate={() => setMobileOpen(false)} />
            {showPromo && <PromoCard className="mt-4" onNavigate={() => setMobileOpen(false)} />}
            {!user && (
              <Link
                to="/profile"
                onClick={() => setMobileOpen(false)}
                className="mt-4 flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2.5 text-sm font-semibold text-charcoal-950"
              >
                <Compass className="h-4 w-4" />
                Sign Up / Sign In
              </Link>
            )}
          </div>
        )}
      </header>
    </>
  );
}
