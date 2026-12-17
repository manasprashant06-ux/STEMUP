import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/auth';
import { inr } from '../lib/data';
import { fmtDay, fmtRange, todayIST } from '../lib/format';
import { usePage } from '../lib/usePage';
import { BookingDetailsModal, isPendingBooking } from '../ui/BookingDetailsModal';
import { Panel } from '../ui/Panel';
import type { MockBooking, SpotOrder, VenueIssue } from '../lib/mock';

interface Note {
  id: string;
  booking_id?: string | null;
  title: string;
  body: string;
  created_at: string;
  is_read: boolean;
}

const istDateOf = (iso?: string) =>
  iso ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(iso)) : '';

export function Updates() {
  usePage({ page: 'updates', chapter: 2, shiftX: 0, shiftY: 0, zoom: 1.15, lit: false });
  const [notes, setNotes] = useState<Note[]>([]);
  const [bookings, setBookings] = useState<MockBooking[]>([]);
  const [detailBookingId, setDetailBookingId] = useState<string | null>(null);
  const [openIssues, setOpenIssues] = useState(0);
  const [openOrders, setOpenOrders] = useState(0);
  const [err, setErr] = useState('');

  const load = () => {
    setErr('');
    api<{ notifications: Note[] }>('/notifications')
      .then((r) => setNotes(r.notifications ?? []))
      .catch((e) => setErr(e.message));
    api<{ bookings: MockBooking[] }>('/admin/bookings')
      .then((r) => setBookings(r.bookings ?? []))
      .catch((e) => setErr(e.message));
    api<{ issues: VenueIssue[]; spotOrders: SpotOrder[] }>('/admin/venue')
      .then((r) => {
        setOpenIssues((r.issues ?? []).filter((i) => i.status !== 'resolved').length);
        setOpenOrders((r.spotOrders ?? []).filter((o) => o.status !== 'delivered').length);
      })
      .catch(() => undefined);
  };

  useEffect(load, []);

  const read = async (n: Note) => {
    if (!n.is_read) {
      setNotes((l) => l.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      await api(`/notifications/${n.id}/read`, {}).catch(() => undefined);
    }
    if (n.booking_id && bookings.some((b) => b.id === n.booking_id)) {
      setDetailBookingId(n.booking_id);
    }
  };

  const markAllRead = async () => {
    const unread = notes.filter((n) => !n.is_read);
    if (unread.length === 0) return;
    setNotes((l) => l.map((x) => ({ ...x, is_read: true })));
    await Promise.all(unread.map((n) => api(`/notifications/${n.id}/read`, {}).catch(() => undefined)));
  };

  const today = todayIST();
  const todaysBookings = useMemo(() => {
    return bookings
      .filter((b) => {
        const created = (b as MockBooking & { created_at?: string }).created_at;
        return istDateOf(b.start_at) === today || istDateOf(created) === today;
      })
      .sort((a, b) => a.start_at.localeCompare(b.start_at));
  }, [bookings, today]);

  const pendingCount = bookings.filter((b) => isPendingBooking(b)).length;
  const unreadCount = notes.filter((n) => !n.is_read).length;

  return (
    <Panel cls="wide admin">
      <div className="top-line" style={{ marginBottom: 6 }}>
        <div>
          <h1 id="pg-h" style={{ margin: 0 }}>Updates.</h1>
          <p className="sub" style={{ margin: '4px 0 0' }}>
            Today&apos;s bookings, food &amp; add-on requirements, and live activity.
          </p>
        </div>
        <div className="acts">
          {unreadCount > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={markAllRead}>
              Mark all read
            </button>
          )}
          <button type="button" className="btn btn-amber btn-sm" onClick={load}>
            Refresh
          </button>
        </div>
      </div>

      {err && (
        <p className="note bad" role="alert" style={{ marginBottom: 12 }}>
          {err}
        </p>
      )}

      <div className="tiles" style={{ marginTop: 14 }}>
        <div className="tile">
          <b>{todaysBookings.length}</b>
          <span>Bookings today</span>
        </div>
        <Link to="/admin" className="tile" style={{ textDecoration: 'none' }}>
          <b>{pendingCount}</b>
          <span>Pending approvals</span>
        </Link>
        <Link to="/admin" className="tile" style={{ textDecoration: 'none' }}>
          <b>{openIssues}</b>
          <span>Open venue issues</span>
        </Link>
        <Link to="/admin" className="tile" style={{ textDecoration: 'none' }}>
          <b>{openOrders}</b>
          <span>Active on-spot orders</span>
        </Link>
      </div>

      <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '10px 0 10px' }}>Today&apos;s bookings</h2>
      {todaysBookings.length === 0 ? (
        <div className="empty" style={{ marginBottom: 18 }}>
          No bookings scheduled or created today ({today}).
        </div>
      ) : (
        <ul className="list" style={{ marginBottom: 20 }}>
          {todaysBookings.map((b) => {
            const foodItems = (b.foodOrders ?? []).flatMap((fo) => fo.items.map((it) => `${it.name} × ${it.quantity}`));
            const svcItems = (b.serviceOrders ?? []).flatMap((so) => so.items.map((it) => `${it.name} × ${it.quantity}`));
            return (
              <li
                key={b.id}
                className="item pick"
                role="button"
                tabIndex={0}
                onClick={() => setDetailBookingId(b.id)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setDetailBookingId(b.id)}
              >
                <div className="top">
                  <div>
                    <h3 style={{ fontSize: 17 }}>
                      <span className="num">{b.booking_code}</span> · {b.event_name ?? (b.organization_name || b.user_name)}
                    </h3>
                    <span className="fine-d" style={{ margin: 0 }}>
                      {fmtRange(b.start_at, b.end_at)} · {b.is_full_room ? 'All 48 seats' : `${b.seat_count} desk(s)`}
                    </span>
                  </div>
                  <div className="pill-row">
                    <span className={`pill ${b.status === 'confirmed' ? 'ok' : b.status === 'cancelled' || b.status === 'rejected' ? 'bad' : 'wait'}`}>
                      {b.status.replace('_', ' ')}
                    </span>
                    <span className="pill num">{inr(b.total_price_inr)}</span>
                  </div>
                </div>
                {(foodItems.length > 0 || svcItems.length > 0) && (
                  <p className="fine-d" style={{ margin: 0 }}>
                    {foodItems.length > 0 && <>Food: {foodItems.join(', ')}</>}
                    {foodItems.length > 0 && svcItems.length > 0 && ' · '}
                    {svcItems.length > 0 && <>Add-ons: {svcItems.join(', ')}</>}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '10px 0 10px' }}>Recent activity</h2>
      {notes.length === 0 ? (
        <div className="empty">No notifications yet. New bookings, approvals, issues, and on-spot orders appear here.</div>
      ) : (
        <ul className="list">
          {notes.map((n) => (
            <li
              key={n.id}
              className="item pick"
              role="button"
              tabIndex={0}
              onClick={() => read(n)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && read(n)}
            >
              <div className="top">
                <h3 style={{ fontSize: 17 }}>
                  {!n.is_read && <span className="dot" aria-label="Unread" />}
                  {n.title}
                </h3>
                <span className="fine-d" style={{ margin: 0 }}>
                  {fmtDay(n.created_at)}
                </span>
              </div>
              <p>{n.body}</p>
            </li>
          ))}
        </ul>
      )}

      <BookingDetailsModal
        booking={bookings.find((b) => b.id === detailBookingId) ?? null}
        onClose={() => setDetailBookingId(null)}
      />
    </Panel>
  );
}
