import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/auth';
import { fmtDay } from '../lib/format';
import { usePage } from '../lib/usePage';
import { Panel } from '../ui/Panel';
import type { MockBooking, SpotOrder, VenueIssue } from '../lib/mock';

interface Note {
  id: string;
  title: string;
  body: string;
  created_at: string;
  is_read: boolean;
}

export function Updates() {
  usePage({ page: 'updates', chapter: 2, shiftX: 0, shiftY: 0, zoom: 1.15, lit: false });
  const [notes, setNotes] = useState<Note[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [openIssues, setOpenIssues] = useState(0);
  const [openOrders, setOpenOrders] = useState(0);
  const [err, setErr] = useState('');

  const load = () => {
    setErr('');
    api<{ notifications: Note[] }>('/notifications')
      .then((r) => setNotes(r.notifications ?? []))
      .catch((e) => setErr(e.message));
    api<{ bookings: MockBooking[] }>('/admin/bookings')
      .then((r) => setPendingCount((r.bookings ?? []).filter((b) => b.approval_status === 'pending' || b.status === 'pending').length))
      .catch(() => undefined);
    api<{ issues: VenueIssue[]; spotOrders: SpotOrder[] }>('/admin/venue')
      .then((r) => {
        setOpenIssues((r.issues ?? []).filter((i) => i.status !== 'resolved').length);
        setOpenOrders((r.spotOrders ?? []).filter((o) => o.status !== 'delivered').length);
      })
      .catch(() => undefined);
  };

  useEffect(load, []);

  const read = async (n: Note) => {
    if (n.is_read) return;
    setNotes((l) => l.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
    await api(`/notifications/${n.id}/read`, {}).catch(() => undefined);
  };

  const markAllRead = async () => {
    const unread = notes.filter((n) => !n.is_read);
    if (unread.length === 0) return;
    setNotes((l) => l.map((x) => ({ ...x, is_read: true })));
    await Promise.all(unread.map((n) => api(`/notifications/${n.id}/read`, {}).catch(() => undefined)));
  };

  const unreadCount = notes.filter((n) => !n.is_read).length;

  return (
    <Panel cls="wide admin">
      <div className="top-line" style={{ marginBottom: 6 }}>
        <div>
          <h1 id="pg-h" style={{ margin: 0 }}>Updates.</h1>
          <p className="sub" style={{ margin: '4px 0 0' }}>
            Live activity across booking requests, venue issues, and on-spot kitchen orders.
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
        <div className="tile">
          <b>{unreadCount}</b>
          <span>Unread updates</span>
        </div>
      </div>

      <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '10px 0 10px' }}>Recent updates</h2>
      {notes.length === 0 ? (
        <div className="empty">No updates yet. New bookings, approvals, issues, and on-spot orders appear here.</div>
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
    </Panel>
  );
}
