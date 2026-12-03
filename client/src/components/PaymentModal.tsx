import { useState } from 'react';
import { CheckCircle2, CreditCard, Landmark, QrCode, Smartphone, X, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { BookingDetail } from '../types';

interface PaymentModalProps {
  booking: BookingDetail;
  onClose: () => void;
  onSuccess: (updatedBooking: BookingDetail) => void;
}

export function PaymentModal({ booking, onClose, onSuccess }: PaymentModalProps) {
  const [method, setMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [upiId, setUpiId] = useState('ananya@okhdfcbank');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey] = useState(() => `pay_${booking.id}_${Date.now()}`);

  const payableAmount =
    booking.deposit_required_inr > 0 && booking.payment_status === 'unpaid'
      ? booking.deposit_required_inr
      : booking.total_price_inr;

  const handlePay = async (outcome: 'success' | 'failure') => {
    setLoading(true);
    setError(null);
    try {
      await apiFetch('/payments/initiate', {
        method: 'POST',
        body: JSON.stringify({
          bookingId: booking.id,
          method,
          idempotencyKey,
          payDepositOnly: booking.deposit_required_inr > 0,
        }),
      });

      const res = await apiFetch<{ booking: BookingDetail; payment: { status: string; failure_reason?: string } }>(
        '/payments/callback',
        {
          method: 'POST',
          body: JSON.stringify({
            bookingId: booking.id,
            method,
            idempotencyKey,
            outcome,
            failureReason: outcome === 'failure' ? 'Simulated UPI/Card decline by user' : undefined,
            payDepositOnly: booking.deposit_required_inr > 0,
          }),
        }
      );

      if (outcome === 'failure') {
        setError('Payment declined by gateway. Your seats remain temporarily held — please retry.');
        return;
      }

      onSuccess(res.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#181A1E] p-6 shadow-2xl">
        <div className="flex items-start justify-between border-b border-white/10 pb-4">
          <div>
            <span className="font-mono text-xs text-wood-300">{booking.booking_code}</span>
            <h3 className="font-display text-xl font-bold text-stone-100">Complete StemUp Payment</h3>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-stone-400 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-white/10 bg-[#121417] p-4 space-y-2 text-sm">
          <div className="flex justify-between text-stone-300">
            <span>Room / Seat Charges ({booking.seat_count} seat{booking.seat_count > 1 ? 's' : ''})</span>
            <span>₹{booking.room_subtotal_inr}</span>
          </div>
          {booking.food_subtotal_inr > 0 && (
            <div className="flex justify-between text-stone-300">
              <span>Karnataka Homemade Food Add-on</span>
              <span>₹{booking.food_subtotal_inr}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-white/10 pt-2 font-display text-base font-bold text-amber-300">
            <span>{booking.deposit_required_inr > 0 ? 'Deposit Due Now' : 'Total Payable'}</span>
            <span>₹{payableAmount}</span>
          </div>
        </div>

        <div className="mt-5">
          <label className="text-xs font-semibold uppercase tracking-wider text-stone-400">Payment Method</label>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {[
              { id: 'upi', label: 'UPI / QR', icon: Smartphone },
              { id: 'card', label: 'Card', icon: CreditCard },
              { id: 'netbanking', label: 'NetBanking', icon: Landmark },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setMethod(id as 'upi' | 'card' | 'netbanking')}
                className={`flex flex-col items-center gap-1.5 rounded-xl border p-3 text-xs font-medium transition ${
                  method === id
                    ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                    : 'border-white/10 bg-white/5 text-stone-300 hover:bg-white/10'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {method === 'upi' && (
          <div className="mt-4 rounded-xl border border-white/10 bg-[#121417] p-3 flex items-center gap-3">
            <QrCode className="h-10 w-10 text-amber-300 shrink-0" />
            <div className="flex-1">
              <label className="text-[11px] text-stone-400">UPI ID (GPay / PhonePe / BHIM)</label>
              <input
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#1B1E24] px-3 py-1.5 text-sm text-stone-100 outline-none focus:border-amber-400"
              />
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            disabled={loading}
            onClick={() => handlePay('success')}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-charcoal-950 hover:bg-amber-400 disabled:opacity-60 transition"
          >
            <CheckCircle2 className="h-4 w-4" />
            {loading ? 'Verifying Payment...' : `Pay ₹${payableAmount} Now`}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => handlePay('failure')}
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
          >
            Simulate Decline
          </button>
        </div>
      </div>
    </div>
  );
}
