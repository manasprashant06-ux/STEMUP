/** Real facts from the StemUp booking app (prices in INR, IST). */
export const BOOKING_URL: string = (import.meta.env.VITE_BOOKING_URL as string | undefined) ?? '';

export const DURATIONS = [
  { key: '1h', label: '1h', hours: 1, price: 99 },
  { key: '2h', label: '2h', hours: 2, price: 179 },
  { key: '3h', label: '3h', hours: 3, price: 249 },
  { key: 'half_day', label: '5h', hours: 5, price: 349 },
  { key: 'full_day', label: '10h', hours: 10, price: 599 },
] as const;

export function durationKeyForHours(hours: number): string {
  if (hours <= 1) return '1h';
  if (hours <= 2) return '2h';
  if (hours <= 3) return '3h';
  if (hours <= 5) return 'half_day';
  return 'full_day';
}

export function priceForHours(hours: number): number {
  const key = durationKeyForHours(hours);
  return DURATIONS.find((d) => d.key === key)?.price ?? Math.max(1, hours) * 99;
}

export const ROOM_HOURLY = 2900;
export const BULK_SEAT_HOURLY = 75;
export const SMART_BOARD_HOURLY = 50;
export const EVENT_HALF = 12000;
export const EVENT_FULL = 22000;
export const SEAT_COUNT = 48;
export const CANCELLATION_CUTOFF_HOURS = 4;
export const CANCELLATION_POLICY =
  'Free cancellation and 100% refund up to 4 hours before your start time. Cancellations within 4 hours of start time are non-refundable.';

export const ADDRESS = '2nd Floor, Achyuta Nilaya, 705, 34th Cross Road, 4th Block, Jayanagar, Bengaluru 560011';
export const ADMIN_PHONE = '+91 9900853535';
export const ADMIN_TEL = 'tel:+919900853535';
export const MAPS_URL = 'https://maps.google.com/?q=705+34th+Cross+Rd+4th+Block+Jayanagar+Bengaluru+560011';

export const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/** Next Mon–Fri date (tomorrow onward) as YYYY-MM-DD plus a short label. */
export function nextWeekday(): { value: string; label: string } {
  const d = new Date();
  for (let i = 1; i < 8; i++) {
    const n = new Date(d.getTime() + i * 86_400_000);
    const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(n);
    const dow = new Date(`${iso}T12:00:00Z`).getUTCDay();
    if (dow !== 0 && dow !== 6) {
      const label = new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
      return { value: iso, label };
    }
  }
  return { value: '', label: 'Tomorrow' };
}

export function bookingHref(kind: 'seat' | 'room' | 'event', opts: { date?: string; dur?: string; seats?: number } = {}): string {
  const q = new URLSearchParams();
  if (opts.date) q.set('date', opts.date);
  if (kind === 'seat') {
    q.set('start', '10:00');
    if (opts.dur) q.set('dur', opts.dur);
    if (opts.seats) q.set('seats', String(opts.seats));
    return `/book?${q}`;
  }
  if (kind === 'room') return '/room';
  return '/events?tab=host';
}
