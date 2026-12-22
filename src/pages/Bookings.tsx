import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { api } from '../lib/auth';
import { useBookingTimer } from '../lib/bookingTimer';
import { ADMIN_PHONE, ADMIN_TEL, CANCELLATION_CUTOFF_HOURS, inr } from '../lib/data';
import { fmtRange, fmtTime } from '../lib/format';
import { useStore } from '../lib/store';
import { usePage } from '../lib/usePage';
import {
  bookingSeatCodes,
  calendarFile,
  itemServingTime,
  latestPaidPayment,
  pay,
  paymentMethodLabel,
  paymentStatusLabel,
  receiptText,
  uid,
  type Booking,
  type Method,
} from '../lib/pay';
import { Panel } from '../ui/Panel';
import type { MockBooking } from '../lib/mock';

const STATUS: Record<string, [string, string]> = {
  confirmed: ['Confirmed', 'ok'],
  pending: ['Waiting for approval', 'wait'],
  pending_approval: ['Waiting for approval', 'wait'],
  awaiting_payment: ['Awaiting payment', 'wait'],
  completed: ['Done', 'dim'],
  cancelled: ['Cancelled', 'bad'],
  rejected: ['Declined', 'bad'],
  expired: ['Expired', 'dim'],
};

const PAY_TONE: Record<string, string> = {
  paid: 'ok',
  deposit_paid: 'wait',
  refunded: 'dim',
  unpaid: 'wait',
};

function seatIdsOf(b: MockBooking): number[] {
  if (Array.isArray(b.seat_ids) && b.seat_ids.length > 0) return b.seat_ids;
  if (Array.isArray(b.seats) && b.seats.length > 0) return b.seats.map((s) => s.id - 1);
  return [];
}

function durationLabel(b: MockBooking): string {
  if (b.duration_type === 'half_day') return '5 hours (Half day)';
  if (b.duration_type === 'full_day') return '10 hours (Full day)';
  const hrs = Math.max(1, Math.round((new Date(b.end_at).getTime() - new Date(b.start_at).getTime()) / 3600000));
  return `${hrs} ${hrs === 1 ? 'hour' : 'hours'}`;
}

const KITCHEN_STATUS: Record<string, [string, string]> = {
  confirmed: ['Confirmed', 'dim'],
  preparing: ['Preparing', 'wait'],
  served: ['Served', 'ok'],
  cancelled: ['Cancelled', 'bad'],
  pending: ['Pending', 'dim'],
};

function mealSummary(b: MockBooking): string {
  const orders = b.foodOrders ?? [];
  if (orders.length === 0) return '';
  return orders
    .flatMap((o) => o.items.map((it) => `${it.name} × ${it.quantity} (${itemServingTime(o, it)})`))
    .join(', ');
}

function serviceSummary(b: MockBooking): string {
  const orders = b.serviceOrders ?? [];
  if (orders.length === 0) return '';
  return orders.flatMap((o) => o.items.map((it) => `${it.name} × ${it.quantity}`)).join(', ');
}

export function Bookings() {
  usePage({ page: 'bookings', chapter: 2, shiftX: 0.26, shiftY: 0.25, zoom: 1.12, lit: false });
  const [all, setAll] = useState<MockBooking[] | null>(null);
  const [checkInWindowMin, setCheckInWindowMin] = useState(15);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [extending, setExtending] = useState<MockBooking | null>(null);
  const [extendMins, setExtendMins] = useState(60);
  const [extendErr, setExtendErr] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [tab, setTab] = useState<'up' | 'past'>('up');
  const [sel, setSel] = useState<string | null>(null);
  const [pass, setPass] = useState<{ b: MockBooking; qr: string } | null>(null);
  const [receipt, setReceipt] = useState<MockBooking | null>(null);
  const [paying, setPaying] = useState<MockBooking | null>(null);
  const [payMethod, setPayMethod] = useState<Method>('upi');
  const [payBusy, setPayBusy] = useState(false);
  const [payErr, setPayErr] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timerStore = useBookingTimer();

  const load = () =>
    api<{
      bookings: MockBooking[];
      serverNow?: string;
      checkInWindowBeforeMinutes?: number;
    }>('/bookings/my')
      .then((r) => {
        setAll(r.bookings);
        if (typeof r.checkInWindowBeforeMinutes === 'number') setCheckInWindowMin(r.checkInWindowBeforeMinutes);
        if (r.serverNow) setClockOffsetMs(new Date(r.serverNow).getTime() - Date.now());
      })
      .catch((e) => setErr(e.message));
  useEffect(() => {
    void load();
  }, []);

  const flash = (text: string) => {
    setMsg(text);
    setTimeout(() => setMsg((cur) => (cur === text ? '' : cur)), 4000);
  };

  const handleCheckIn = async (b: MockBooking) => {
    setErr('');
    setActionBusyId(b.id);
    try {
      await timerStore.checkIn(b.id);
      flash(`Checked in to ${b.booking_code}. Your booking timer is now active.`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not check in.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCheckOut = async (b: MockBooking) => {
    setErr('');
    setActionBusyId(b.id);
    try {
      const done = await timerStore.checkOut(b.id);
      flash(
        done.actual_usage_minutes != null
          ? `Checked out from ${b.booking_code}. Actual usage: ${done.actual_usage_minutes} min.`
          : `Checked out from ${b.booking_code}.`,
      );
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not check out.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleExtend = async () => {
    if (!extending) return;
    setExtendErr('');
    setActionBusyId(extending.id);
    try {
      await timerStore.extend(extending.id, extendMins);
      flash(`Extended ${extending.booking_code} by ${extendMins} minutes.`);
      setExtending(null);
      await load();
    } catch (e) {
      setExtendErr(e instanceof Error ? e.message : 'Could not extend booking.');
    } finally {
      setActionBusyId(null);
    }
  };

  // Poll every 15s while open if any upcoming booking has an active kitchen prep order
  useEffect(() => {
    const hasActivePrep = (all ?? []).some((b) =>
      (b.foodOrders ?? []).some((fo) => fo.status === 'confirmed' || fo.status === 'preparing'),
    );
    if (!hasActivePrep) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 15000);
    return () => clearInterval(t);
  }, [all]);

  useEffect(() => {
    if (!pass && !receipt && !paying) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPass(null);
        setReceipt(null);
        if (!payBusy) setPaying(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pass, receipt, paying, payBusy]);

  const toggleEventVisibility = async (b: MockBooking) => {
    const nextPub = !b.event_is_published;
    try {
      await api(`/events/${b.id}/visibility`, { isPublished: nextPub });
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update event visibility.');
    }
  };

  const now = Date.now() + clockOffsetMs;
  const isUp = (b: MockBooking) =>
    b.booking_status === 'active' ||
    b.booking_status === 'overdue' ||
    (['confirmed', 'pending', 'pending_approval', 'awaiting_payment'].includes(b.status) &&
      b.booking_status !== 'no_show' &&
      b.booking_status !== 'completed' &&
      new Date(b.end_at).getTime() > now);
  const list = (all ?? [])
    .filter((b) => (tab === 'up' ? isUp(b) : !isUp(b)))
    .sort((a, b) => (tab === 'up' ? a.start_at.localeCompare(b.start_at) : b.start_at.localeCompare(a.start_at)));

  const show = (b: MockBooking) => {
    setSel(b.id);
    useStore.setState({ selected: seatIdsOf(b) });
  };
  const openPass = async (b: MockBooking) => {
    const code = b.qr_pass_code || `PASS-${b.booking_code}`;
    setPass({ b, qr: await QRCode.toDataURL(code, { margin: 1, width: 280 }) });
  };
  const cancel = async (b: MockBooking) => {
    setBusy(true);
    try {
      await api(`/bookings/${b.id}/cancel`, { reason: 'Cancelled by customer' });
      setAsking(null);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not cancel. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const ics = (b: MockBooking) => {
    const seats = bookingSeatCodes(b as unknown as Booking, `${b.seat_count}`);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([calendarFile(b as unknown as Booking, seats)], { type: 'text/calendar' }));
    a.download = `localhost-${b.booking_code}.ics`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const downloadReceipt = (b: MockBooking) => {
    const seats = bookingSeatCodes(b as unknown as Booking, `${b.seat_count}`);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([receiptText(b as unknown as Booking, seats, durationLabel(b))], { type: 'text/plain;charset=utf-8' }));
    a.download = `localhost-receipt-${b.booking_code}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Panel cls="wide">
      <div className="top-line">
        <h1 id="pg-h">Your bookings.</h1>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load()}>
          Refresh
        </button>
      </div>
      <p className="sub">Tap one to see its desks light up in the room.</p>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'up'} onClick={() => setTab('up')}>
          Coming up
        </button>
        <button role="tab" aria-selected={tab === 'past'} onClick={() => setTab('past')}>
          Past
        </button>
      </div>
      {err && (
        <p className="note bad" role="alert">
          {err}
        </p>
      )}
      {msg && (
        <p className="note ok-note" role="status">
          {msg}
        </p>
      )}
      {!all && !err && <p className="sub">Loading…</p>}
      {all && list.length === 0 && (
        <div className="empty">
          {tab === 'up' ? (
            <>
              Nothing booked.{' '}
              <Link to="/book" className="linkish">
                Pick a desk
              </Link>
              .
            </>
          ) : (
            'No past bookings yet.'
          )}
        </div>
      )}
      <ul className="list">
        {list.map((b) => {
          const [label, tone] = STATUS[b.status] ?? [b.status, ''];
          const payTone = PAY_TONE[b.payment_status] ?? 'dim';
          const cancellable = isUp(b);
          const hours = (new Date(b.start_at).getTime() - now) / 3600000;
          const seatsStr = bookingSeatCodes(b as unknown as Booking);
          const foodOrders = b.foodOrders ?? [];
          const svcs = serviceSummary(b);
          const hasReceipt = ['paid', 'deposit_paid', 'refunded'].includes(b.payment_status);
          const needsPay = cancellable && (b.status === 'awaiting_payment' || (b.approval_status === 'approved' && ['unpaid', 'deposit_paid'].includes(b.payment_status)));
          const dueAmount = b.deposit_required_inr > 0 && b.payment_status === 'unpaid' ? b.deposit_required_inr : b.total_price_inr;
          const bStatus = b.booking_status ?? 'upcoming';
          const isActiveSession = bStatus === 'active';
          const isOverdueSession = bStatus === 'overdue';
          const isNoShow = bStatus === 'no_show';
          const startMs = new Date(b.start_at).getTime();
          const endMs = new Date(b.end_at).getTime();
          const checkInOpensMs = startMs - checkInWindowMin * 60_000;
          const canCheckIn =
            b.status === 'confirmed' &&
            !b.check_in_time &&
            !isNoShow &&
            bStatus !== 'completed' &&
            bStatus !== 'cancelled' &&
            now >= checkInOpensMs &&
            now < endMs;
          const checkInUpcoming =
            b.status === 'confirmed' &&
            !b.check_in_time &&
            !isNoShow &&
            now < checkInOpensMs;
          const canCheckOut = isActiveSession || isOverdueSession;
          const canExtend = b.status === 'confirmed' && (isActiveSession || isOverdueSession || endMs > now);
          const isLive = isActiveSession || (b.status === 'confirmed' && !isNoShow && startMs <= now && endMs >= now);

          return (
            <li
              key={b.id}
              className="item pick"
              aria-pressed={sel === b.id}
              role="button"
              tabIndex={0}
              onClick={() => show(b)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && show(b)}
            >
              <div className="top">
                <h3>{b.event_name ?? (b.is_full_room ? 'Whole room' : `${b.seat_count} ${b.seat_count === 1 ? 'desk' : 'desks'}`)}</h3>
                <div className="pill-row">
                  {isActiveSession && <span className="pill ok">Active · Checked in</span>}
                  {isOverdueSession && <span className="pill bad">Overdue</span>}
                  {isNoShow && <span className="pill bad">No-show</span>}
                  {!isActiveSession && !isOverdueSession && isLive && <span className="pill ok">Live now</span>}
                  {(b.booking_type === 'event' || (b.booking_type as string) === 'weekend_event') && (
                    <span className={`pill ${b.event_is_published ? 'ok' : 'dim'}`}>
                      {b.event_is_published ? 'Public' : 'Private'}
                    </span>
                  )}
                  <span className={`pill ${tone}`}>{label}</span>
                  <span className={`pill ${payTone}`}>{paymentStatusLabel(b.payment_status)}</span>
                </div>
              </div>
              <div className="meta">
                <span>{fmtRange(b.start_at, b.end_at)}</span>
                <span className="num">{b.booking_code}</span>
              </div>
              <div className="meta">
                {!b.is_full_room && seatsStr && <span>Seats {seatsStr}</span>}
                <span className="num">{inr(b.total_price_inr)}</span>
                {b.refund_amount_inr > 0 && <span>Refunded {inr(b.refund_amount_inr)}</span>}
              </div>
              {(b.check_in_time || b.check_out_time) && (
                <p className="fine-d" style={{ margin: 0 }}>
                  {b.check_in_time && <>In: <strong className="num">{fmtTime(b.check_in_time)}</strong></>}
                  {b.check_out_time && <> · Out: <strong className="num">{fmtTime(b.check_out_time)}</strong></>}
                  {b.actual_usage_minutes != null && <> · Usage: <strong className="num">{b.actual_usage_minutes} min</strong></>}
                </p>
              )}
              {checkInUpcoming && (
                <p className="fine-d" style={{ margin: 0 }}>
                  Check-in opens {checkInWindowMin} min before start ({fmtTime(new Date(checkInOpensMs).toISOString())}).
                </p>
              )}
              {isOverdueSession && (
                <p className="note bad" style={{ margin: 0 }}>
                  Your booking time has ended. Please check out to release your seat/room.
                </p>
              )}
              {foodOrders.length > 0 && (
                <div className="kitchen-lines">
                  {foodOrders.map((fo) => {
                    const [kLabel, kTone] = KITCHEN_STATUS[fo.status] ?? [fo.status, 'dim'];
                    return (
                      <div key={fo.id} className="kitchen-line">
                        <span className="fine-d" style={{ margin: 0 }}>
                          Meals: {fo.items.map((it) => `${it.name} × ${it.quantity} (${itemServingTime(fo, it)})`).join(', ')}
                        </span>
                        <span className={`pill ${kTone}`}>{kLabel}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              {svcs && (
                <p className="fine-d" style={{ margin: 0 }}>
                  Add-ons: {svcs}
                </p>
              )}
              {b.status === 'cancelled' && b.cancellation_reason && (
                <p className="note bad" style={{ margin: 0 }}>
                  Reason: {b.cancellation_reason}
                </p>
              )}

              {(cancellable || hasReceipt) && (
                <div className="acts" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                  {needsPay && (
                    <button
                      className="btn btn-amber btn-sm"
                      onClick={() => {
                        setPayErr('');
                        setPaying(b);
                      }}
                    >
                      Pay {inr(dueAmount)}
                    </button>
                  )}
                  {b.status === 'confirmed' && (
                    <>
                      {canCheckIn && (
                        <button
                          className="btn btn-amber btn-sm"
                          disabled={actionBusyId === b.id}
                          onClick={() => void handleCheckIn(b)}
                        >
                          {actionBusyId === b.id ? 'Checking in…' : 'Check in'}
                        </button>
                      )}
                      {canCheckOut && (
                        <button
                          className="btn btn-amber btn-sm"
                          disabled={actionBusyId === b.id}
                          onClick={() => void handleCheckOut(b)}
                        >
                          {actionBusyId === b.id ? 'Checking out…' : 'Check out'}
                        </button>
                      )}
                      {canExtend && (
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            setExtendErr('');
                            setExtendMins(60);
                            setExtending(b);
                          }}
                        >
                          Extend
                        </button>
                      )}
                      <button className={canCheckIn || canCheckOut ? 'btn btn-ghost btn-sm' : 'btn btn-amber btn-sm'} onClick={() => openPass(b)}>
                        Show pass
                      </button>
                      {cancellable && (
                        <>
                          <Link className="btn btn-ghost btn-sm" to={`/venue?tab=food&booking=${b.id}`}>
                            Order food
                          </Link>
                          <Link className="btn btn-ghost btn-sm" to={`/venue?tab=issue&booking=${b.id}`}>
                            Report issue
                          </Link>
                        </>
                      )}
                    </>
                  )}
                  {hasReceipt && (
                    <button className="btn btn-ghost btn-sm" onClick={() => setReceipt(b)}>
                      Receipt
                    </button>
                  )}
                  {cancellable && (
                    <>
                      {(b.booking_type === 'event' || (b.booking_type as string) === 'weekend_event') && (
                        <button className="btn btn-ghost btn-sm" onClick={() => toggleEventVisibility(b)}>
                          {b.event_is_published ? 'Make private' : 'Make public'}
                        </button>
                      )}
                      <button className="btn btn-ghost btn-sm" onClick={() => ics(b)}>
                        Add to calendar
                      </button>
                      <button className="linkish" onClick={() => setAsking(asking === b.id ? null : b.id)}>
                        Cancel
                      </button>
                    </>
                  )}
                </div>
              )}

              {asking === b.id && (
                <div className="note bad" onClick={(e) => e.stopPropagation()}>
                  {b.payment_status === 'paid'
                    ? hours >= CANCELLATION_CUTOFF_HOURS
                      ? `You get all ${inr(b.total_price_inr)} back.`
                      : `It starts in under ${CANCELLATION_CUTOFF_HOURS} hours, so no refund.`
                    : 'Nothing was charged.'}
                  <div className="acts" style={{ marginTop: 8 }}>
                    <button className="btn btn-sm btn-amber" disabled={busy} onClick={() => cancel(b)}>
                      {busy ? 'Cancelling…' : 'Yes, cancel it'}
                    </button>
                    <button className="linkish" onClick={() => setAsking(null)}>
                      Keep it
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {pass &&
        createPortal(
          <div className="scrim-full" role="dialog" aria-modal="true" aria-label="Digital booking pass" onClick={() => setPass(null)}>
            <div className="card pass-modal" onClick={(e) => e.stopPropagation()}>
              <div className="pass-head" style={{ marginBottom: 8 }}>
                <span className="pill ok">Confirmed</span>
                <span className="pill ok">{paymentStatusLabel(pass.b.payment_status)}</span>
              </div>
              <h2 style={{ fontFamily: 'var(--display)', margin: '0 0 4px' }}>{pass.b.booking_code}</h2>
              <p className="fine-d" style={{ margin: '0 0 12px' }}>
                {fmtRange(pass.b.start_at, pass.b.end_at)}
              </p>
              <div className="stub" style={{ textAlign: 'left', marginBottom: 12 }}>
                <div>
                  <span className="k">Seat</span>
                  <strong className="num">{pass.b.is_full_room ? 'Whole room (48)' : bookingSeatCodes(pass.b as unknown as Booking, `${pass.b.seat_count}`)}</strong>
                </div>
                <div>
                  <span className="k">Pass code</span>
                  <strong className="num">{pass.b.qr_pass_code}</strong>
                </div>
                {mealSummary(pass.b) && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <span className="k">Meals</span>
                    <strong>{mealSummary(pass.b)}</strong>
                  </div>
                )}
                <div style={{ gridColumn: '1 / -1' }}>
                  <span className="k">Admin contact</span>
                  <strong>
                    <a href={ADMIN_TEL} className="num">
                      {ADMIN_PHONE}
                    </a>
                  </strong>
                </div>
              </div>
              <div className="qr">
                <img src={pass.qr} alt={`Entry QR code for ${pass.b.booking_code}`} />
              </div>
              <div className="row" style={{ marginTop: 12 }}>
                <Link className="btn btn-ghost" to={`/venue?tab=food&booking=${pass.b.id}`} onClick={() => setPass(null)}>
                  At venue? Order / Issue
                </Link>
                <button className="btn btn-amber" autoFocus onClick={() => setPass(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {receipt &&
        (() => {
          const payInfo = latestPaidPayment(receipt as unknown as Booking);
          const foodSub = receipt.food_subtotal_inr ?? 0;
          const svcSub = receipt.services_subtotal_inr ?? 0;
          const seatSub = receipt.room_subtotal_inr ?? Math.max(0, receipt.total_price_inr - foodSub - svcSub);
          const seatsStr = receipt.is_full_room ? 'Whole room (48)' : bookingSeatCodes(receipt as unknown as Booking, `${receipt.seat_count}`);
          return createPortal(
            <div className="scrim-full" role="dialog" aria-modal="true" aria-label="Invoice and receipt" onClick={() => setReceipt(null)}>
              <div className="card pass-modal" style={{ textAlign: 'left' }} onClick={(e) => e.stopPropagation()}>
                <div className="pass-head" style={{ marginBottom: 6 }}>
                  <h2 style={{ fontFamily: 'var(--display)', margin: 0 }}>Receipt</h2>
                  <span className={`pill ${PAY_TONE[receipt.payment_status] ?? 'ok'}`}>{paymentStatusLabel(receipt.payment_status)}</span>
                </div>
                <p className="fine-d" style={{ margin: '0 0 12px' }}>
                  {fmtRange(receipt.start_at, receipt.end_at)} · Seats {seatsStr}
                </p>

                <div className="receipt-box">
                  <div className="review-row">
                    <span>Booking ID</span>
                    <strong className="num">{receipt.booking_code}</strong>
                  </div>
                  <div className="review-row">
                    <span>Invoice no.</span>
                    <span className="num">{payInfo?.invoice_number ?? `INV-${receipt.booking_code}`}</span>
                  </div>
                  {payInfo?.gateway_payment_id && (
                    <div className="review-row">
                      <span>Payment ID</span>
                      <span className="num">{payInfo.gateway_payment_id}</span>
                    </div>
                  )}
                  {payInfo?.method && (
                    <div className="review-row">
                      <span>Method</span>
                      <span>{paymentMethodLabel(payInfo.method)}</span>
                    </div>
                  )}
                  <div className="review-sep" />
                  <div className="review-row">
                    <span>Room / Seat charges</span>
                    <strong className="num">{inr(seatSub)}</strong>
                  </div>
                  {foodSub > 0 && (
                    <div className="review-row">
                      <span>Food charges</span>
                      <strong className="num">{inr(foodSub)}</strong>
                    </div>
                  )}
                  {(receipt.foodOrders ?? []).flatMap((o) =>
                    o.items.map((it, idx) => (
                      <div key={`${o.id}-${idx}`} className="review-row muted-row">
                        <span>
                          {it.name} × {it.quantity} ({itemServingTime(o, it)})
                        </span>
                        <span className="num">{inr(it.lineTotalInr)}</span>
                      </div>
                    )),
                  )}
                  {svcSub > 0 && (
                    <div className="review-row">
                      <span>Room add-ons</span>
                      <strong className="num">{inr(svcSub)}</strong>
                    </div>
                  )}
                  {(receipt.serviceOrders ?? []).flatMap((o) =>
                    o.items.map((it, idx) => (
                      <div key={`${o.id}-svc-${idx}`} className="review-row muted-row">
                        <span>
                          {it.name} × {it.quantity}
                        </span>
                        <span className="num">{inr(it.lineTotalInr)}</span>
                      </div>
                    )),
                  )}
                  <div className="review-sep" />
                  <div className="review-row review-total">
                    <span>Total paid</span>
                    <strong className="num">{inr(receipt.total_price_inr)}</strong>
                  </div>
                  {receipt.refund_amount_inr > 0 && (
                    <div className="review-row">
                      <span>Refunded</span>
                      <strong className="num">{inr(receipt.refund_amount_inr)}</strong>
                    </div>
                  )}
                  <div className="review-row">
                    <span>Admin contact</span>
                    <a href={ADMIN_TEL} className="num" style={{ fontWeight: 700 }}>
                      {ADMIN_PHONE}
                    </a>
                  </div>
                </div>

                <div className="row" style={{ marginTop: 14 }}>
                  <button className="btn btn-amber" onClick={() => downloadReceipt(receipt)}>
                    Download receipt
                  </button>
                  <button className="btn btn-ghost" autoFocus onClick={() => setReceipt(null)}>
                    Close
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          );
        })()}

      {paying &&
        (() => {
          const due = paying.deposit_required_inr > 0 && paying.payment_status === 'unpaid' ? paying.deposit_required_inr : paying.total_price_inr;
          const settle = async () => {
            setPayErr('');
            setPayBusy(true);
            try {
              await pay(paying as unknown as Booking, payMethod, uid());
              setPaying(null);
              await load();
            } catch (e) {
              setPayErr(e instanceof Error ? e.message : 'Payment failed. Try again.');
            } finally {
              setPayBusy(false);
            }
          };
          return createPortal(
            <div className="scrim-full" role="dialog" aria-modal="true" aria-label="Complete booking payment" onClick={() => !payBusy && setPaying(null)}>
              <div className="card pass-modal" style={{ textAlign: 'left' }} onClick={(e) => e.stopPropagation()}>
                <div className="pass-head" style={{ marginBottom: 6 }}>
                  <h2 style={{ fontFamily: 'var(--display)', margin: 0 }}>Complete payment</h2>
                  <span className="pill wait">{paying.booking_code}</span>
                </div>
                <p className="fine-d" style={{ margin: '0 0 12px' }}>
                  {fmtRange(paying.start_at, paying.end_at)}
                </p>
                <div className="receipt-box">
                  <div className="review-row">
                    <span>Total booking</span>
                    <strong className="num">{inr(paying.total_price_inr)}</strong>
                  </div>
                  <div className="review-row review-total">
                    <span>{paying.deposit_required_inr > 0 && paying.payment_status === 'unpaid' ? 'Deposit due now' : 'Amount payable'}</span>
                    <strong className="num">{inr(due)}</strong>
                  </div>
                </div>
                <label style={{ display: 'block', fontWeight: 700, fontSize: 14, margin: '8px 0 6px' }}>Pay with</label>
                <div className="seg three" role="radiogroup" aria-label="Pay with">
                  {([['upi', 'UPI'], ['card', 'Card'], ['netbanking', 'Netbanking']] as [Method, string][]).map(([k, l]) => (
                    <button key={k} type="button" role="radio" aria-checked={payMethod === k} className={payMethod === k ? 'on' : ''} disabled={payBusy} onClick={() => setPayMethod(k)}>
                      {l}
                    </button>
                  ))}
                </div>
                <p className="err" role="alert">{payErr}</p>
                <div className="row" style={{ marginTop: 8 }}>
                  <button className="btn btn-amber" disabled={payBusy} onClick={settle}>
                    {payBusy ? 'Confirming…' : `Pay ${inr(due)}`}
                  </button>
                  <button className="btn btn-ghost" disabled={payBusy} onClick={() => setPaying(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          );
        })()}
      {extending &&
        createPortal(
          <div className="scrim-full" role="dialog" aria-modal="true" aria-label="Extend booking" onClick={() => !actionBusyId && setExtending(null)}>
            <div className="card pass-modal" style={{ textAlign: 'left' }} onClick={(e) => e.stopPropagation()}>
              <div className="pass-head" style={{ marginBottom: 6 }}>
                <h2 style={{ fontFamily: 'var(--display)', margin: 0 }}>Extend booking</h2>
                <span className="pill">{extending.booking_code}</span>
              </div>
              <p className="fine-d" style={{ margin: '0 0 12px' }}>
                Current window: {fmtRange(extending.start_at, extending.end_at)}
              </p>
              <label style={{ display: 'block', fontWeight: 700, fontSize: 14, margin: '8px 0 6px' }}>Add time</label>
              <div className="seg three" role="radiogroup" aria-label="Extension duration">
                {([30, 60, 120] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={extendMins === m}
                    className={extendMins === m ? 'on' : ''}
                    onClick={() => setExtendMins(m)}
                  >
                    +{m >= 60 ? `${m / 60}h` : `${m}m`}
                  </button>
                ))}
              </div>
              <p className="fine-d" style={{ marginTop: 8 }}>
                Your countdown timer and 10m / 5m reminder notifications will update automatically.
              </p>
              {extendErr && <p className="err" role="alert" style={{ minHeight: 0, margin: '6px 0' }}>{extendErr}</p>}
              <div className="row" style={{ marginTop: 12 }}>
                <button className="btn btn-amber" disabled={actionBusyId === extending.id} onClick={() => void handleExtend()}>
                  {actionBusyId === extending.id ? 'Extending…' : `Extend +${extendMins >= 60 ? `${extendMins / 60}h` : `${extendMins}m`}`}
                </button>
                <button className="btn btn-ghost" disabled={actionBusyId === extending.id} onClick={() => setExtending(null)}>
                  Cancel
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </Panel>
  );
}
