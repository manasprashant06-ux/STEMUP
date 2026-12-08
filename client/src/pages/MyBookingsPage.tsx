import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CreditCard, Package, QrCode, Receipt, UtensilsCrossed, XCircle } from 'lucide-react';
import { PaymentModal } from '../components/PaymentModal';
import { useAuth } from '../context/AuthContext';
import { apiFetch, formatIstDateTime, formatIstTime } from '../lib/api';
import { BookingDetail } from '../types';

const STATUS_BADGES: Record<string, string> = {
  confirmed: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  awaiting_payment: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  pending_approval: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  cancelled: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  rejected: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  expired: 'bg-stone-500/20 text-stone-400 border-stone-500/30',
};

export function MyBookingsPage() {
  const { user, quickDemoLogin, authConfig } = useAuth();
  const [bookings, setBookings] = useState<BookingDetail[]>([]);
  const [loading, setLoading] = useState(false);
  const [payingBooking, setPayingBooking] = useState<BookingDetail | null>(null);

  const loadBookings = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ bookings: BookingDetail[] }>('/bookings/my');
      setBookings(res.bookings);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBookings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleCancel = async (id: string) => {
    await apiFetch(`/bookings/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Cancelled by user from My Bookings' }),
    });
    await loadBookings();
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="font-display text-3xl font-bold text-stone-100">My Bookings & Invoices</h1>
        <p className="mt-2 text-sm text-stone-400">Sign in to view your seat reservations, institutional quotes, and digital passes.</p>
        <div className="mt-6 flex justify-center gap-3">
          {authConfig?.demoMode && (
            <button
              onClick={() => quickDemoLogin('student').catch(() => undefined)}
              className="rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-charcoal-950"
            >
              Demo Student Login
            </button>
          )}
          <Link to="/profile" className="rounded-xl border border-white/15 px-5 py-2.5 text-sm font-semibold text-stone-200">
            OTP / Email Login
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold text-stone-100">My Bookings & Passes</h1>
          <p className="text-sm text-stone-400">Signed in as {user.fullName} ({user.role})</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/book-seat"
            className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-charcoal-950 hover:bg-amber-400"
          >
            + Book a Seat
          </Link>
          <Link
            to="/book-room"
            className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-stone-200 hover:bg-white/10"
          >
            + Book the Room
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="text-sm text-stone-400">Loading reservations...</div>
      ) : bookings.length === 0 ? (
        <div className="rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-10 text-center text-sm text-stone-400">
          No bookings yet. Reserve a weekday seat or request the room!
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((b) => {
            const badge = STATUS_BADGES[b.status] ?? 'bg-white/10 text-stone-300 border-white/10';
            const paidInvoice = b.payments?.find((p) => p.status === 'paid')?.invoice_number;

            return (
              <div key={b.id} className="rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-wood-300">{b.booking_code}</span>
                      <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase ${badge}`}>
                        {b.status.replace('_', ' ')}
                      </span>
                      <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-[11px] text-stone-300">
                        {b.booking_type.replace('_', ' ')}
                      </span>
                    </div>
                    <h2 className="mt-2 font-display text-lg font-bold text-stone-100">
                      {b.eventDetails?.event_name ?? b.purpose ?? 'LocalHost Room Reservation'}
                    </h2>
                    <p className="text-xs text-stone-400">
                      {formatIstDateTime(b.start_at)} – {formatIstTime(b.end_at)} IST · {b.seat_count} seat(s)
                      {b.seats && b.seats.length > 0 && b.seats.length <= 12
                        ? ` (${b.seats.map((s) => s.seat_code).join(', ')})`
                        : b.is_full_room
                          ? ' (Full 48-Seat Room)'
                          : ''}
                    </p>
                  </div>

                  <div className="text-right">
                    <div className="flex items-baseline justify-end gap-2">
                      {b.original_total_price_inr != null && b.original_total_price_inr !== b.total_price_inr && (
                        <span className="font-mono text-sm text-stone-500 line-through">
                          ₹{b.original_total_price_inr}
                        </span>
                      )}
                      <span className="font-display text-2xl font-bold text-amber-300">₹{b.total_price_inr}</span>
                    </div>
                    <div className="text-[11px] text-stone-400 uppercase">Payment: {b.payment_status}</div>
                  </div>
                </div>

                {b.foodOrders && b.foodOrders.length > 0 && (
                  <div className="rounded-xl border border-white/5 bg-[#131415] p-3 text-xs text-stone-300">
                    <div className="flex items-center gap-1.5 font-semibold text-emerald-300 mb-1">
                      <UtensilsCrossed className="h-3.5 w-3.5" /> Veg Lunch &amp; Hi-Tea Orders
                    </div>
                    {b.foodOrders.map((fo) => (
                      <div key={fo.id} className="flex flex-wrap justify-between gap-2 text-stone-300">
                        <span>
                          {fo.items?.map((i) => `${i.quantity}× ${i.name}`).join(', ')} (Serve: {formatIstTime(fo.serving_time)})
                        </span>
                        <span className="font-mono text-amber-300">₹{fo.total_inr} · {fo.status}</span>
                      </div>
                    ))}
                  </div>
                )}

                {b.serviceOrders && b.serviceOrders.length > 0 && (
                  <div className="rounded-xl border border-white/5 bg-[#131415] p-3 text-xs text-stone-300">
                    <div className="flex items-center gap-1.5 font-semibold text-amber-300 mb-1">
                      <Package className="h-3.5 w-3.5" /> Event Services
                    </div>
                    {b.serviceOrders.map((so) => (
                      <div key={so.id} className="flex flex-wrap justify-between gap-2 text-stone-300">
                        <span>
                          {so.items?.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                        </span>
                        <span className="font-mono text-amber-300">₹{so.total_inr} · {so.status}</span>
                      </div>
                    ))}
                  </div>
                )}

                {(b.custom_requirements || b.quote_reason) && (
                  <div className="rounded-xl border border-white/5 bg-[#131415] p-3 text-xs text-stone-300 space-y-1">
                    {b.custom_requirements && (
                      <div><strong className="text-stone-400">Your Requirements:</strong> {b.custom_requirements}</div>
                    )}
                    {b.quote_reason && (
                      <div className="text-amber-300">
                        {b.original_total_price_inr != null && b.original_total_price_inr !== b.total_price_inr && (
                          <span className="mr-2 font-mono">
                            Quote: <span className="line-through text-stone-500">₹{b.original_total_price_inr}</span> → ₹{b.total_price_inr} ·
                          </span>
                        )}
                        <strong>Admin Quote Note:</strong> {b.quote_reason}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3 text-xs">
                  <div className="flex flex-wrap items-center gap-4 text-stone-400">
                    <span className="flex items-center gap-1 font-mono text-stone-200">
                      <QrCode className="h-3.5 w-3.5 text-amber-400" /> {b.qr_pass_code}
                    </span>
                    {paidInvoice && (
                      <span className="flex items-center gap-1 font-mono text-emerald-300">
                        <Receipt className="h-3.5 w-3.5" /> {paidInvoice}
                      </span>
                    )}
                    {b.refund_amount_inr > 0 && (
                      <span className="text-emerald-300">Refund issued: ₹{b.refund_amount_inr}</span>
                    )}
                  </div>

                  <div className="flex gap-2">
                    {b.status === 'awaiting_payment' && (
                      <button
                        onClick={() => setPayingBooking(b)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 font-semibold text-charcoal-950 hover:bg-amber-400"
                      >
                        <CreditCard className="h-3.5 w-3.5" /> Complete Payment
                      </button>
                    )}
                    {!['cancelled', 'rejected', 'expired', 'completed'].includes(b.status) && (
                      <button
                        onClick={() => handleCancel(b.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 font-medium text-rose-200 hover:bg-rose-500/20"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Cancel Booking
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {payingBooking && (
        <PaymentModal
          booking={payingBooking}
          onClose={() => setPayingBooking(null)}
          onSuccess={() => {
            setPayingBooking(null);
            loadBookings();
          }}
        />
      )}
    </div>
  );
}
