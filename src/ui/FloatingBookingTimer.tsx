import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { formatCountdown, useBookingTimer } from '../lib/bookingTimer';
import { fmtTime } from '../lib/format';
import { bookingSeatCodes, type Booking } from '../lib/pay';

/** Small inline clock SVG to avoid adding icon dependencies. */
function ClockIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

/**
 * Compact persistent floating booking timer widget.
 * Renders a small corner pill (`[Clock] 00:42:18 | Active`) that never obscures
 * navigation or page controls, expands on click to show booking details & Check-out,
 * and displays lightweight toast reminders (10m, 5m, expiry).
 */
export function FloatingBookingTimer() {
  const user = useAuth((s) => s.user);
  const activeBookings = useBookingTimer((s) => s.activeBookings);
  const clockOffsetMs = useBookingTimer((s) => s.clockOffsetMs);
  const expanded = useBookingTimer((s) => s.expanded);
  const loading = useBookingTimer((s) => s.loading);
  const toasts = useBookingTimer((s) => s.toasts);
  const toggleExpanded = useBookingTimer((s) => s.toggleExpanded);
  const setExpanded = useBookingTimer((s) => s.setExpanded);
  const dismissToast = useBookingTimer((s) => s.dismissToast);
  const sync = useBookingTimer((s) => s.sync);
  const checkOut = useBookingTimer((s) => s.checkOut);
  const extend = useBookingTimer((s) => s.extend);
  const evaluateThresholds = useBookingTimer((s) => s.evaluateThresholds);
  const clear = useBookingTimer((s) => s.clear);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [actionErr, setActionErr] = useState('');
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );

  // Sync active bookings from backend when logged in (and clear on logout)
  useEffect(() => {
    if (!user || user.role === 'admin') {
      clear();
      return;
    }
    void sync();
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') void sync();
    }, 30_000);
    return () => clearInterval(poll);
  }, [user, sync, clear]);

  // 1-second authoritative tick derived from backend timestamps + clock offset
  useEffect(() => {
    if (activeBookings.length === 0) return;
    const t = setInterval(() => {
      const cur = Date.now();
      setNowMs(cur);
      evaluateThresholds(cur);
    }, 1000);
    return () => clearInterval(t);
  }, [activeBookings.length, evaluateThresholds]);

  if (!user || user.role === 'admin' || (activeBookings.length === 0 && toasts.length === 0)) {
    return null;
  }

  const primary = activeBookings[0];
  const remainingMs = primary ? new Date(primary.end_at).getTime() - (nowMs + clockOffsetMs) : 0;
  const isOverdue = primary ? primary.booking_status === 'overdue' || remainingMs <= 0 : false;
  const isWarn = !isOverdue && remainingMs <= 10 * 60_000;
  const pillState = isOverdue ? 'overdue' : isWarn ? 'warn' : 'active';

  const handleCheckout = async (id: string) => {
    setActionErr('');
    try {
      await checkOut(id);
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : 'Check-out failed');
    }
  };

  const handleExtend = async (id: string, mins: number) => {
    setActionErr('');
    try {
      await extend(id, mins);
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : 'Could not extend booking');
    }
  };

  const enableBrowserNotifs = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const res = await Notification.requestPermission().catch(() => 'denied');
    setNotifPerm(res);
  };

  return (
    <div className="floating-timer-root" aria-live="polite">
      {toasts.length > 0 && (
        <div className="timer-toasts">
          {toasts.map((t) => (
            <div key={t.id} className={`timer-toast ${t.tone}`} role="status">
              <div>
                <strong>{t.title}</strong>
                <p>{t.message}</p>
              </div>
              <button type="button" aria-label="Dismiss notification" onClick={() => dismissToast(t.id)}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {primary && expanded && (
        <div className="timer-popover" role="dialog" aria-label="Active booking timer details">
          <div className="timer-pop-head">
            <div>
              <span className="timer-code num">{primary.booking_code}</span>
              <span className={`pill ${isOverdue ? 'bad' : isWarn ? 'wait' : 'ok'}`}>
                {isOverdue ? 'Overdue' : 'Active'}
              </span>
            </div>
            <button type="button" className="timer-close" aria-label="Collapse timer" onClick={() => setExpanded(false)}>
              ×
            </button>
          </div>

          <div className="timer-big num">
            {formatCountdown(remainingMs)}
          </div>
          <p className="timer-sub">
            {primary.is_full_room
              ? 'Whole room (48 seats)'
              : bookingSeatCodes(primary as unknown as Booking, `${primary.seat_count} desk(s)`)}
            {' · '}
            Ends {fmtTime(primary.end_at)}
          </p>

          {primary.check_in_time && (
            <p className="timer-meta">Checked in at {fmtTime(primary.check_in_time)}</p>
          )}

          {actionErr && (
            <p className="err" role="alert" style={{ minHeight: 0, margin: '4px 0' }}>
              {actionErr}
            </p>
          )}

          <div className="timer-ext-row">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={loading}
              onClick={() => void handleExtend(primary.id, 30)}
            >
              +30m
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={loading}
              onClick={() => void handleExtend(primary.id, 60)}
            >
              +1h
            </button>
            <button
              type="button"
              className="btn btn-amber btn-sm"
              disabled={loading}
              onClick={() => void handleCheckout(primary.id)}
            >
              {loading ? 'Saving…' : 'Check out'}
            </button>
          </div>

          <div className="timer-pop-foot">
            <Link to="/bookings" className="linkish" onClick={() => setExpanded(false)}>
              My bookings
            </Link>
            {notifPerm === 'default' && (
              <button type="button" className="linkish" onClick={() => void enableBrowserNotifs()}>
                Enable alerts
              </button>
            )}
          </div>
        </div>
      )}

      {primary && (
        <button
          type="button"
          className={`timer-pill ${pillState}`}
          aria-expanded={expanded}
          onClick={toggleExpanded}
          title="Click to view active booking details and check out"
        >
          <ClockIcon size={13} />
          <span className="num">{formatCountdown(remainingMs)}</span>
          <span className="timer-sep" aria-hidden>|</span>
          <span className="timer-state">
            <i className="timer-dot" aria-hidden />
            {isOverdue ? 'Overdue' : 'Active'}
          </span>
        </button>
      )}
    </div>
  );
}
