import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { inr } from '../lib/data';
import { fmtDay, fmtRange, fmtTime } from '../lib/format';
import { bookingSeatCodes, itemServingTime, paymentStatusLabel, type Booking } from '../lib/pay';
import type { MockBooking } from '../lib/mock';

export const isPendingBooking = (b: Pick<MockBooking, 'status' | 'approval_status'>) =>
  !['cancelled', 'rejected', 'expired', 'completed'].includes(b.status) &&
  (b.approval_status === 'pending' || b.status === 'pending' || (b.status as string) === 'pending_approval');

export const isCancellableBooking = (b: Pick<MockBooking, 'status'>) =>
  ['confirmed', 'awaiting_payment', 'pending', 'pending_approval'].includes(b.status);

const TONE: Record<string, string> = {
  confirmed: 'ok',
  pending: 'wait',
  pending_approval: 'wait',
  awaiting_payment: 'wait',
  completed: 'dim',
  cancelled: 'bad',
  rejected: 'bad',
  expired: 'dim',
};

const KITCHEN_TONE: Record<string, [string, string]> = {
  confirmed: ['Confirmed', 'wait'],
  preparing: ['Preparing', 'wait'],
  served: ['Served', 'ok'],
  cancelled: ['Cancelled', 'bad'],
  pending: ['Pending', 'dim'],
};

const TYPE_LABEL: Record<string, string> = {
  individual: 'Single seats',
  individual_seat: 'Single seats',
  institutional: 'Classroom / Batch',
  institutional_bulk: 'Classroom / Batch',
  institutional_full: 'Whole room',
  event: 'Weekend Event',
  weekend_event: 'Weekend Event',
};

function durationLabel(b: MockBooking): string {
  if (b.duration_type === 'half_day') return '5 hours (Half day)';
  if (b.duration_type === 'full_day') return '10 hours (Full day)';
  const hrs = Math.max(1, Math.round((new Date(b.end_at).getTime() - new Date(b.start_at).getTime()) / 3600000));
  return `${hrs} ${hrs === 1 ? 'hour' : 'hours'}`;
}

export function BookingDetailsModal({
  booking,
  onClose,
  onApprove,
  onDecline,
  onTogglePublish,
  onCancel,
}: {
  booking: MockBooking | null;
  onClose: () => void;
  onApprove?: (b: MockBooking) => void;
  onDecline?: (b: MockBooking) => void;
  onTogglePublish?: (b: MockBooking) => void;
  onCancel?: (b: MockBooking, reason: string) => void | Promise<void>;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelErr, setCancelErr] = useState('');

  useEffect(() => {
    setCancelling(false);
    setCancelReason('');
    setCancelErr('');
  }, [booking?.id]);

  useEffect(() => {
    if (!booking) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [booking, onClose]);

  if (!booking) return null;

  const isEv = booking.booking_type === 'event' || (booking.booking_type as string) === 'weekend_event';
  const canApprove = isPendingBooking(booking);
  const canCancel = isCancellableBooking(booking);
  const seatsStr = booking.is_full_room ? 'All 48 seats (Full room)' : bookingSeatCodes(booking as unknown as Booking, `${booking.seat_count} desk(s)`);
  const foodOrders = booking.foodOrders ?? [];
  const serviceOrders = booking.serviceOrders ?? [];
  const servicesSubtotal = booking.services_subtotal_inr ?? serviceOrders.reduce((sum, o) => sum + (o.total_inr ?? 0), 0);
  const createdAt = (booking as MockBooking & { created_at?: string }).created_at;

  return createPortal(
    <div className="scrim-full" role="dialog" aria-modal="true" aria-labelledby="bk-modal-title" onClick={onClose}>
      <div className="card modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="top-line" style={{ alignItems: 'flex-start', marginBottom: 10 }}>
          <div>
            <span className="fine-d num" style={{ margin: 0 }}>{booking.booking_code}</span>
            <h2 id="bk-modal-title" style={{ fontFamily: 'var(--display)', fontSize: 24, margin: '2px 0 4px', lineHeight: 1.1 }}>
              {booking.event_name ?? (booking.organization_name || booking.user_name)}
            </h2>
            <div className="pill-row" style={{ justifyContent: 'flex-start' }}>
              <span className={`pill ${TONE[booking.status] ?? ''}`}>{booking.status.replace('_', ' ')}</span>
              <span className={`pill ${booking.payment_status === 'paid' ? 'ok' : booking.payment_status === 'refunded' ? 'bad' : 'wait'}`}>
                {paymentStatusLabel(booking.payment_status)}
              </span>
              <span className="pill dim">{TYPE_LABEL[booking.booking_type] ?? booking.booking_type}</span>
              {isEv && (
                <span className={`pill ${booking.event_is_published ? 'ok' : 'dim'}`}>
                  {booking.event_is_published ? 'Public event' : 'Private event'}
                </span>
              )}
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" aria-label="Close booking details" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="modal-section">
          <h3>Customer &amp; Contact</h3>
          <div className="review-box" style={{ marginBottom: 0 }}>
            <div className="review-row"><span>Name</span><strong>{booking.user_name}</strong></div>
            {booking.organization_name && (
              <div className="review-row"><span>Organisation</span><strong>{booking.organization_name}</strong></div>
            )}
            {booking.user_email && (
              <div className="review-row"><span>Email</span><strong className="num">{booking.user_email}</strong></div>
            )}
            {booking.user_phone && (
              <div className="review-row">
                <span>Phone</span>
                <strong><a href={`tel:${booking.user_phone}`} className="num">{booking.user_phone}</a></strong>
              </div>
            )}
            {isEv && booking.expected_audience ? (
              <div className="review-row"><span>Expected audience</span><strong className="num">{booking.expected_audience} people</strong></div>
            ) : null}
            {createdAt && (
              <div className="review-row"><span>Booked on</span><strong className="num">{fmtDay(createdAt)}</strong></div>
            )}
          </div>
        </div>

        <div className="modal-section">
          <h3>Schedule &amp; Seats</h3>
          <div className="review-box" style={{ marginBottom: 0 }}>
            <div className="review-row"><span>Date &amp; time</span><strong>{fmtRange(booking.start_at, booking.end_at)}</strong></div>
            <div className="review-row"><span>Duration</span><strong>{durationLabel(booking)}</strong></div>
            <div className="review-row"><span>Assigned seats</span><strong className="num">{seatsStr}</strong></div>
            {booking.booking_status && (
              <div className="review-row">
                <span>Session status</span>
                <strong style={{ textTransform: 'capitalize' }}>{booking.booking_status.replace('_', ' ')}</strong>
              </div>
            )}
            {booking.check_in_time && (
              <div className="review-row"><span>Checked in</span><strong className="num">{fmtTime(booking.check_in_time)}</strong></div>
            )}
            {booking.check_out_time && (
              <div className="review-row"><span>Checked out</span><strong className="num">{fmtTime(booking.check_out_time)}</strong></div>
            )}
            {booking.actual_usage_minutes != null && (
              <div className="review-row"><span>Actual usage</span><strong className="num">{booking.actual_usage_minutes} min</strong></div>
            )}
            {booking.resolution_notes && (
              <div className="review-row"><span>Resolution note</span><strong>{booking.resolution_notes}</strong></div>
            )}
            {booking.purpose && (
              <div className="review-row"><span>Purpose</span><strong>{booking.purpose}</strong></div>
            )}
            {booking.quote_reason && (
              <div className="review-row"><span>Admin quote note</span><strong>{booking.quote_reason}</strong></div>
            )}
            {booking.cancellation_reason && (
              <div className="review-row"><span>Cancellation note</span><strong>{booking.cancellation_reason}</strong></div>
            )}
          </div>
        </div>

        <div className="modal-section">
          <h3>Food &amp; Kitchen Pre-orders</h3>
          {foodOrders.length === 0 ? (
            <div className="review-box" style={{ marginBottom: 0 }}>
              <div className="review-row muted-row"><span>Meals</span><span>None pre-ordered</span></div>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {foodOrders.map((fo) => {
                const [kLbl, kTone] = KITCHEN_TONE[fo.status] ?? [fo.status, 'dim'];
                return (
                  <div key={fo.id} className="review-box" style={{ marginBottom: 0 }}>
                    <div className="top-line" style={{ marginBottom: 2 }}>
                      <span className={`pill ${kTone}`}>{kLbl}</span>
                      <span className="fine-d num" style={{ margin: 0 }}>{inr(fo.total_inr)}</span>
                    </div>
                    {fo.items.map((it, idx) => (
                      <div key={idx} className="review-row">
                        <span>{it.name} × {it.quantity} ({itemServingTime(fo, it)})</span>
                        <strong className="num">{inr(it.lineTotalInr)}</strong>
                      </div>
                    ))}
                    {fo.notes && (
                      <p className="fine-d" style={{ margin: '2px 0 0' }}>Note: {fo.notes}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="modal-section">
          <h3>Add-ons &amp; Setup Requirements</h3>
          <div className="review-box" style={{ marginBottom: 0 }}>
            {serviceOrders.length === 0 && !booking.seating_requirements && !booking.technical_requirements && !booking.food_requirements ? (
              <div className="review-row muted-row"><span>Add-ons / Gear</span><span>None requested</span></div>
            ) : (
              <>
                {serviceOrders.flatMap((so) =>
                  so.items.map((it, idx) => (
                    <div key={`${so.id}-${idx}`} className="review-row">
                      <span>{it.name} × {it.quantity}</span>
                      <strong className="num">{inr(it.lineTotalInr)}</strong>
                    </div>
                  )),
                )}
                {booking.seating_requirements && (
                  <div className="review-row"><span>Seating setup</span><strong>{booking.seating_requirements}</strong></div>
                )}
                {booking.technical_requirements && (
                  <div className="review-row"><span>Tech / AV</span><strong>{booking.technical_requirements}</strong></div>
                )}
                {booking.food_requirements && (
                  <div className="review-row"><span>Catering note</span><strong>{booking.food_requirements}</strong></div>
                )}
              </>
            )}
          </div>
        </div>

        <div className="modal-section">
          <h3>Billing Breakdown</h3>
          <div className="review-box" style={{ marginBottom: 0 }}>
            <div className="review-row"><span>Room / seats subtotal</span><strong className="num">{inr(booking.room_subtotal_inr)}</strong></div>
            <div className="review-row"><span>Food subtotal</span><strong className="num">{inr(booking.food_subtotal_inr)}</strong></div>
            {servicesSubtotal > 0 && (
              <div className="review-row"><span>Add-ons subtotal</span><strong className="num">{inr(servicesSubtotal)}</strong></div>
            )}
            {booking.deposit_required_inr > 0 && (
              <div className="review-row"><span>Deposit required</span><strong className="num">{inr(booking.deposit_required_inr)}</strong></div>
            )}
            <div className="review-sep" />
            <div className="review-row review-total"><span>Total</span><strong className="num">{inr(booking.total_price_inr)}</strong></div>
            {booking.refund_amount_inr > 0 && (
              <div className="review-row"><span>Refunded</span><strong className="num">{inr(booking.refund_amount_inr)}</strong></div>
            )}
          </div>
        </div>

        {(onApprove || onDecline || onTogglePublish || onCancel) && !cancelling && (
          <div className="acts" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
            {canApprove && onApprove && (
              <button type="button" className="btn btn-amber btn-sm" onClick={() => { onApprove(booking); onClose(); }}>
                Approve / Quote
              </button>
            )}
            {canApprove && onDecline && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onDecline(booking); onClose(); }}>
                Decline
              </button>
            )}
            {isEv && onTogglePublish && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onTogglePublish(booking)}>
                {booking.event_is_published ? 'Make private' : 'Publish'}
              </button>
            )}
            {canCancel && onCancel && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setCancelling(true);
                  setCancelReason('');
                  setCancelErr('');
                }}
              >
                Cancel booking
              </button>
            )}
          </div>
        )}

        {cancelling && onCancel && (
          <div className="reg-box" style={{ marginTop: 14 }}>
            <label htmlFor="modal-cancel-r">Reason for cancelling (shown to user)</label>
            <div className="field">
              <input
                id="modal-cancel-r"
                value={cancelReason}
                onChange={(e) => { setCancelReason(e.target.value); setCancelErr(''); }}
                placeholder="Maintenance / customer request / conflicting slot…"
                autoFocus
              />
            </div>
            {cancelErr && <p className="err" role="alert" style={{ margin: '6px 0 0', minHeight: 0 }}>{cancelErr}</p>}
            <div className="acts" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn btn-amber btn-sm"
                onClick={async () => {
                  const r = cancelReason.trim();
                  if (r.length < 2) return setCancelErr('Enter a short reason for the user.');
                  await onCancel(booking, r);
                  onClose();
                }}
              >
                Confirm cancel
              </button>
              <button type="button" className="linkish" onClick={() => setCancelling(false)}>
                Keep booking
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
