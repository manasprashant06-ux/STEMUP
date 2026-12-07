import { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, Landmark, Smartphone, X, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { BookingDetail } from '../types';

interface PaymentModalProps {
  booking: BookingDetail;
  onClose: () => void;
  onSuccess: (updatedBooking: BookingDetail) => void;
}

interface InitiatedPayment {
  gateway_order_id: string;
  amount_inr: number;
  amountPaise: number;
  currency: string;
  provider: 'razorpay' | 'test' | 'disabled';
  keyId: string | null;
}

interface SettlementResult {
  booking: BookingDetail;
  payment: { status: string; failure_reason?: string };
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: unknown) => void) => void };
  }
}

function loadRazorpayCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load the payment window. Check your connection and retry.'));
    document.body.appendChild(script);
  });
}

export function PaymentModal({ booking, onClose, onSuccess }: PaymentModalProps) {
  const [method, setMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [provider, setProvider] = useState<'razorpay' | 'test' | 'disabled' | null>(null);
  // One idempotency key per modal session so double-clicks never create two charges.
  const [idempotencyKey] = useState(() => `pay_${booking.id}_${crypto.randomUUID()}`);

  useEffect(() => {
    apiFetch<{ provider: 'razorpay' | 'test' | 'disabled' }>('/payments/config')
      .then((c) => setProvider(c.provider))
      .catch(() => setProvider('disabled'));
  }, []);

  const isBalance = booking.payment_status === 'deposit_paid';
  const payDepositOnly = !isBalance && booking.deposit_required_inr > 0;
  const payableAmount = payDepositOnly ? booking.deposit_required_inr : booking.total_price_inr;

  const initiate = () =>
    apiFetch<InitiatedPayment>('/payments/initiate', {
      method: 'POST',
      body: JSON.stringify({ bookingId: booking.id, method, idempotencyKey, payDepositOnly }),
    });

  const verify = (body: { gatewayOrderId: string; gatewayPaymentId: string; signature: string }) =>
    apiFetch<SettlementResult>('/payments/verify', { method: 'POST', body: JSON.stringify(body) });

  const reportFailure = (gatewayOrderId: string, reason: string) =>
    apiFetch<SettlementResult>('/payments/failed', {
      method: 'POST',
      body: JSON.stringify({ gatewayOrderId, reason }),
    }).catch(() => undefined);

  const payWithRazorpay = async (order: InitiatedPayment) => {
    await loadRazorpayCheckout();
    await new Promise<void>((resolve) => {
      const rzp = new window.Razorpay!({
        key: order.keyId,
        order_id: order.gateway_order_id,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'LOCAL HOST Jayanagar',
        description: `Booking ${booking.booking_code}`,
        prefill: { email: booking.user_email ?? undefined, contact: booking.user_phone ?? undefined, method },
        theme: { color: '#6C3DF4' },
        handler: async (resp: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            const res = await verify({
              gatewayOrderId: resp.razorpay_order_id,
              gatewayPaymentId: resp.razorpay_payment_id,
              signature: resp.razorpay_signature,
            });
            onSuccess(res.booking);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Payment could not be verified');
          }
          resolve();
        },
        modal: { ondismiss: () => resolve() },
      });
      rzp.on('payment.failed', (r) => {
        const reason = (r as { error?: { description?: string } }).error?.description ?? 'Payment failed';
        void reportFailure(order.gateway_order_id, reason);
        setError(`${reason}. Your seats remain held for a few minutes — you can retry.`);
      });
      rzp.open();
    });
  };

  /** Local sandbox gateway (development only): the server signs a simulated gateway response. */
  const payWithSandbox = async (order: InitiatedPayment, outcome: 'success' | 'failure') => {
    const gw = await apiFetch<{ gatewayOrderId: string; gatewayPaymentId?: string; signature?: string }>(
      '/payments/sandbox/checkout',
      { method: 'POST', body: JSON.stringify({ gatewayOrderId: order.gateway_order_id, outcome }) }
    );
    if (outcome === 'failure' || !gw.gatewayPaymentId || !gw.signature) {
      await reportFailure(order.gateway_order_id, 'Sandbox: payment declined');
      setError('Payment declined. Your seats remain held for a few minutes — please retry.');
      return;
    }
    const res = await verify({
      gatewayOrderId: gw.gatewayOrderId,
      gatewayPaymentId: gw.gatewayPaymentId,
      signature: gw.signature,
    });
    onSuccess(res.booking);
  };

  const handlePay = async (sandboxOutcome: 'success' | 'failure' = 'success') => {
    setLoading(true);
    setError(null);
    try {
      const order = await initiate();
      if (order.provider === 'razorpay') await payWithRazorpay(order);
      else if (order.provider === 'test') await payWithSandbox(order, sandboxOutcome);
      else throw new Error('Online payments are not available yet.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#18173A] p-6 shadow-2xl">
        <div className="flex items-start justify-between border-b border-white/10 pb-4">
          <div>
            <span className="font-mono text-xs text-wood-300">{booking.booking_code}</span>
            <h3 className="font-display text-xl font-bold text-stone-100">Complete LOCAL HOST Payment</h3>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-stone-400 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-white/10 bg-[#14132F] p-4 space-y-2 text-sm">
          <div className="flex justify-between text-stone-300">
            <span>Room / Seat Charges ({booking.seat_count} seat{booking.seat_count > 1 ? 's' : ''})</span>
            <span>₹{booking.room_subtotal_inr}</span>
          </div>
          {booking.food_subtotal_inr > 0 && (
            <div className="flex justify-between text-stone-300">
              <span>Veg Lunch &amp; Hi-Tea Add-on</span>
              <span>₹{booking.food_subtotal_inr}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-white/10 pt-2 font-display text-base font-bold text-amber-300">
            <span>{isBalance ? 'Balance Due' : payDepositOnly ? 'Deposit Due Now' : 'Total Payable'}</span>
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

        {provider === 'test' && (
          <div className="mt-4 rounded-xl border border-sky-400/30 bg-sky-500/10 p-3 text-xs text-sky-100">
            <strong>Sandbox payments (development server).</strong> No real money moves. On the live site this
            button opens Razorpay for UPI, cards and netbanking.
          </div>
        )}
        {provider === 'disabled' && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-100">
            Online payment is not configured on this server yet. Your seats stay held until the hold expires.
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
            disabled={loading || provider === null || provider === 'disabled'}
            onClick={() => handlePay('success')}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-charcoal-950 hover:bg-amber-400 disabled:opacity-60 transition"
          >
            <CheckCircle2 className="h-4 w-4" />
            {loading ? 'Processing…' : `Pay ₹${payableAmount}`}
          </button>
{provider === 'test' && (
            <button
              type="button"
              disabled={loading}
              onClick={() => handlePay('failure')}
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
            >
              Sandbox: simulate decline
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
