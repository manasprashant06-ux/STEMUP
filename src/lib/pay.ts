import { api } from './auth';
import { ADMIN_PHONE } from './data';

export interface BookingSeatInfo {
  id: number;
  seat_code: string;
  row_label?: string;
  col_number?: number;
}

export interface BookingFoodOrderItem {
  foodItemId: string;
  name: string;
  quantity: number;
  unitPriceInr: number;
  lineTotalInr: number;
  servingTime?: string;
}

export interface BookingFoodOrder {
  id: string;
  serving_time: string;
  status: string;
  total_inr: number;
  notes?: string | null;
  items: BookingFoodOrderItem[];
}

export interface BookingServiceOrderItem {
  serviceItemId: string;
  name: string;
  category?: string;
  unitLabel?: string;
  quantity: number;
  unitPriceInr: number;
  lineTotalInr: number;
}

export interface BookingServiceOrder {
  id: string;
  status: string;
  total_inr: number;
  notes?: string | null;
  items: BookingServiceOrderItem[];
}

export interface BookingPaymentInfo {
  id: string;
  invoice_number?: string | null;
  gateway_order_id?: string | null;
  gateway_payment_id?: string | null;
  method: string;
  amount_inr: number;
  status: string;
  paid_at?: string | null;
  created_at?: string | null;
}

export interface Booking {
  id: string;
  booking_code: string;
  duration_type?: string | null;
  seat_count: number;
  seat_codes?: string[];
  seats?: BookingSeatInfo[];
  start_at: string;
  end_at: string;
  room_subtotal_inr?: number;
  food_subtotal_inr?: number;
  services_subtotal_inr?: number;
  total_price_inr: number;
  deposit_required_inr: number;
  payment_status: string;
  status?: string;
  hold_expires_at: string | null;
  qr_pass_code?: string;
  user_name?: string;
  user_email?: string | null;
  user_phone?: string | null;
  foodOrders?: BookingFoodOrder[];
  serviceOrders?: BookingServiceOrder[];
  payments?: BookingPaymentInfo[];
}
interface Initiated {
  gateway_order_id: string;
  amountPaise: number;
  currency: string;
  provider: 'razorpay' | 'test' | 'disabled';
  keyId: string | null;
}
interface Settled {
  booking: Booking;
}
export type Method = 'upi' | 'card' | 'netbanking';

declare global {
  interface Window {
    Razorpay?: new (o: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: unknown) => void) => void };
  }
}

/** crypto.randomUUID only exists on https / localhost, so fall back for phone previews over the local network. */
export function uid(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return 'k' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => res();
    s.onerror = () => rej(new Error("Couldn't open the payment window. Check your connection and try again."));
    document.body.appendChild(s);
  });
}

export class PaymentCancelled extends Error {}

/** Starts a payment and resolves with the settled booking. Throws PaymentCancelled if the person closed the window. */
export async function pay(booking: Booking, method: Method, key: string, simulateDecline = false): Promise<Booking> {
  const depositOnly = booking.payment_status !== 'deposit_paid' && booking.deposit_required_inr > 0;
  const order = await api<Initiated>('/payments/initiate', { bookingId: booking.id, method, idempotencyKey: key, payDepositOnly: depositOnly });
  const fail = (id: string, reason: string) => api('/payments/failed', { gatewayOrderId: id, reason }).catch(() => undefined);
  const verify = (b: { gatewayOrderId: string; gatewayPaymentId: string; signature: string }) => api<Settled>('/payments/verify', b);

  if (order.provider === 'test') {
    const gw = await api<{ gatewayOrderId: string; gatewayPaymentId?: string; signature?: string }>('/payments/sandbox/checkout', {
      gatewayOrderId: order.gateway_order_id,
      outcome: simulateDecline ? 'failure' : 'success',
    });
    if (simulateDecline || !gw.gatewayPaymentId || !gw.signature) {
      await fail(order.gateway_order_id, 'Sandbox: payment declined');
      throw new Error('Payment declined. Your seats are still held for a few minutes, so you can try again.');
    }
    return (await verify({ gatewayOrderId: gw.gatewayOrderId, gatewayPaymentId: gw.gatewayPaymentId, signature: gw.signature })).booking;
  }

  if (order.provider === 'razorpay') {
    await loadRazorpay();
    return new Promise<Booking>((resolve, reject) => {
      const rzp = new window.Razorpay!({
        key: order.keyId,
        order_id: order.gateway_order_id,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'LocalHost Jayanagar',
        description: `Booking ${booking.booking_code}`,
        prefill: { email: booking.user_email ?? undefined, contact: booking.user_phone ?? undefined, method },
        theme: { color: '#ffb020' },
        handler: async (r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            resolve((await verify({ gatewayOrderId: r.razorpay_order_id, gatewayPaymentId: r.razorpay_payment_id, signature: r.razorpay_signature })).booking);
          } catch (e) {
            reject(e instanceof Error ? e : new Error('We could not confirm your payment.'));
          }
        },
        modal: { ondismiss: () => reject(new PaymentCancelled()) },
      });
      rzp.on('payment.failed', (r) => {
        const reason = (r as { error?: { description?: string } }).error?.description ?? 'Payment failed';
        void fail(order.gateway_order_id, reason);
        reject(new Error(`${reason}. Your seats are still held for a few minutes, so you can try again.`));
      });
      rzp.open();
    });
  }
  throw new Error('Online payments are not switched on yet.');
}

export function bookingSeatCodes(b: Pick<Booking, 'seat_codes' | 'seats'>, fallback = ''): string {
  if (b.seat_codes && b.seat_codes.length > 0) return b.seat_codes.join(', ');
  if (b.seats && b.seats.length > 0) return b.seats.map((s) => s.seat_code).join(', ');
  return fallback;
}

export function latestPaidPayment(b: Pick<Booking, 'payments'>): BookingPaymentInfo | null {
  const list = b.payments ?? [];
  return list.find((p) => p.status === 'paid') ?? list[0] ?? null;
}

export function paymentMethodLabel(method?: string | null): string {
  if (!method) return 'Online payment';
  const m = method.toLowerCase();
  if (m === 'upi') return 'UPI';
  if (m === 'card') return 'Card';
  if (m === 'netbanking') return 'Netbanking';
  if (m === 'institutional_invoice') return 'Institutional invoice';
  return method.toUpperCase();
}

export function paymentStatusLabel(status?: string | null): string {
  if (status === 'paid') return 'Paid';
  if (status === 'deposit_paid') return 'Deposit paid';
  if (status === 'refunded') return 'Refunded';
  return 'Unpaid';
}

export function itemServingTime(
  order: Pick<BookingFoodOrder, 'serving_time' | 'notes'>,
  item: Pick<BookingFoodOrderItem, 'name' | 'servingTime'>,
): string {
  if (item.servingTime) return item.servingTime;
  if (order.notes) {
    const escaped = item.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = order.notes.match(new RegExp(`${escaped}[^()\\n]*\\(([^)]+)\\)`, 'i'));
    if (m?.[1]) return m[1].trim();
    const isLunch = /veg\s*lunch|mudde|sambar|bisi|rotti|puliyogare|meal/i.test(item.name);
    const isTea = /hi-?tea|chai|coffee/i.test(item.name);
    if (isLunch) {
      const lm = order.notes.match(/Veg lunch[^()\n]*\(([^)]+)\)/i);
      if (lm?.[1]) return lm[1].trim();
    }
    if (isTea) {
      const tm = order.notes.match(/Hi-tea[^()\n]*\(([^)]+)\)/i);
      if (tm?.[1]) return tm[1].trim();
    }
  }
  return new Date(order.serving_time)
    .toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true })
    .replace(':00', '')
    .toUpperCase();
}

export function receiptText(b: Booking, seats: string, durLabel: string): string {
  const payInfo = latestPaidPayment(b);
  const foodCharges = b.food_subtotal_inr ?? 0;
  const serviceCharges = b.services_subtotal_inr ?? 0;
  const seatCharges = b.room_subtotal_inr ?? Math.max(0, b.total_price_inr - foodCharges - serviceCharges);
  const tz = 'Asia/Kolkata';
  const day = new Date(b.start_at).toLocaleDateString('en-IN', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const t1 = new Date(b.start_at).toLocaleTimeString('en-IN', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true });
  const t2 = new Date(b.end_at).toLocaleTimeString('en-IN', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true });
  const lines = [
    'LOCALHOST WORKSPACE — BOOKING RECEIPT',
    '2nd Floor, Achyuta Nilaya, 705, 34th Cross Rd, 4th Block, Jayanagar, Bengaluru 560011',
    '------------------------------------------------------------',
    `Booking Code : ${b.booking_code}`,
    `Pass Code    : ${b.qr_pass_code ?? `PASS-${b.booking_code}`}`,
    `Guest        : ${b.user_name ?? 'Guest'}${b.user_email ? ` (${b.user_email})` : ''}`,
    `Date         : ${day}`,
    `Time         : ${t1} to ${t2} IST (${durLabel})`,
    `Seats        : ${seats || `${b.seat_count}`}`,
    '------------------------------------------------------------',
    `Room / Seat  : INR ${seatCharges.toLocaleString('en-IN')}`,
  ];
  if (foodCharges > 0) {
    lines.push(`Food charges : INR ${foodCharges.toLocaleString('en-IN')}`);
    for (const order of b.foodOrders ?? []) {
      for (const item of order.items) {
        const st = itemServingTime(order, item);
        lines.push(`  - ${item.name} x ${item.quantity} (${st}) : INR ${item.lineTotalInr.toLocaleString('en-IN')}`);
      }
    }
  }
  if (serviceCharges > 0) {
    lines.push(`Room add-ons : INR ${serviceCharges.toLocaleString('en-IN')}`);
    for (const order of b.serviceOrders ?? []) {
      for (const item of order.items) {
        lines.push(`  - ${item.name} x ${item.quantity} : INR ${item.lineTotalInr.toLocaleString('en-IN')}`);
      }
    }
  }
  lines.push(
    '------------------------------------------------------------',
    `Total Amount : INR ${b.total_price_inr.toLocaleString('en-IN')}`,
    `Payment Status: ${paymentStatusLabel(b.payment_status)}`,
  );
  if (payInfo?.invoice_number) lines.push(`Invoice No.  : ${payInfo.invoice_number}`);
  if (payInfo?.gateway_payment_id) lines.push(`Payment ID   : ${payInfo.gateway_payment_id}`);
  if (payInfo?.method) lines.push(`Method       : ${paymentMethodLabel(payInfo.method)}`);
  lines.push(
    '------------------------------------------------------------',
    `Admin Contact: ${ADMIN_PHONE}`,
    'Cancellation Policy: Free cancellation up to 4 hours before start time.',
  );
  return lines.join('\r\n');
}

export function calendarFile(b: Booking, seats: string): string {
  const f = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LocalHost//Booking//EN',
    'BEGIN:VEVENT',
    `UID:${b.booking_code}@stemup`,
    `DTSTAMP:${f(new Date().toISOString())}`,
    `DTSTART:${f(b.start_at)}`,
    `DTEND:${f(b.end_at)}`,
    `SUMMARY:LocalHost desk ${seats}`,
    'LOCATION:LocalHost\\, 34th Cross Road\\, 4th Block\\, Jayanagar\\, Bengaluru',
    `DESCRIPTION:Booking ${b.booking_code} | Admin help: ${ADMIN_PHONE}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}
