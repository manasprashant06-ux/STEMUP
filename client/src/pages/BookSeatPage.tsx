import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, CheckCircle2, Clock, Info, UtensilsCrossed, AlertCircle, Sparkles } from 'lucide-react';
import { PaymentModal } from '../components/PaymentModal';
import { SeatMap48 } from '../components/SeatMap48';
import { useAuth } from '../context/AuthContext';
import { apiFetch, getNextWeekdayDateStr, istInputToIso } from '../lib/api';
import { AvailabilityResponse, BookingDetail, FoodItem } from '../types';

const DURATION_OPTIONS = [
  { key: '1h', label: '1 Hour', hours: 1 },
  { key: '2h', label: '2 Hours', hours: 2 },
  { key: '3h', label: '3 Hours', hours: 3 },
  { key: 'half_day', label: 'Half-Day (5 hrs)', hours: 5 },
  { key: 'full_day', label: 'Full-Day (10 hrs)', hours: 10 },
];

function computeEndTime(startTime: string, hours: number): string {
  const [h, m] = startTime.split(':').map(Number);
  const totalMin = Math.min(22 * 60, h * 60 + m + hours * 60);
  const eh = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const em = String(totalMin % 60).padStart(2, '0');
  return `${eh}:${em}`;
}

/** Small steaming-cup mark for the food add-on card (decorative). */
function TeaMark() {
  return (
    <svg viewBox="0 0 56 56" className="hidden h-12 w-12 shrink-0 sm:block" aria-hidden="true">
      <path d="M19 14c-3 3 3 5 0 9M28 12c-3 3 3 5 0 9" fill="none" stroke="#E9E5DC" strokeOpacity="0.45" strokeWidth="2" strokeLinecap="round" />
      <path d="M10 28h30v6a12 12 0 0 1-12 12h-6A12 12 0 0 1 10 34z" fill="#242628" stroke="#FFD000" strokeWidth="2" strokeLinejoin="round" />
      <path d="M40 30h3a5 5 0 0 1 0 10h-4" fill="none" stroke="#FFD000" strokeWidth="2" strokeLinecap="round" />
      <path d="M13 34h24" stroke="#FFD000" strokeOpacity="0.35" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function BookSeatPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [dateStr, setDateStr] = useState(() => getNextWeekdayDateStr());
  const [startTime, setStartTime] = useState('10:00');
  const [durationKey, setDurationKey] = useState('2h');
  const [purpose, setPurpose] = useState('Exam Prep & Deep Focus');

  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [selectedSeatIds, setSelectedSeatIds] = useState<number[]>([]);
  const [foodMenu, setFoodMenu] = useState<FoodItem[]>([]);
  const [foodQuantities, setFoodQuantities] = useState<Record<string, number>>({});
  const [servingTime, setServingTime] = useState('12:00');

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingBooking, setPendingBooking] = useState<BookingDetail | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<BookingDetail | null>(null);

  const selectedDuration = DURATION_OPTIONS.find((d) => d.key === durationKey) ?? DURATION_OPTIONS[1];
  const endTime = computeEndTime(startTime, selectedDuration.hours);

  const loadAvailability = async () => {
    setLoading(true);
    setError(null);
    try {
      const startAt = istInputToIso(dateStr, startTime);
      const endAt = istInputToIso(dateStr, endTime);
      const res = await apiFetch<AvailabilityResponse>(
        `/room/availability?startAt=${encodeURIComponent(startAt)}&endAt=${encodeURIComponent(endAt)}&durationType=${durationKey}`
      );
      setAvailability(res);
      setSelectedSeatIds((prev) =>
        prev.filter((id) => res.seats.find((s) => s.id === id)?.status === 'available')
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch availability');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAvailability();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateStr, startTime, durationKey]);

  useEffect(() => {
    apiFetch<{ items: FoodItem[] }>('/food/menu')
      .then((res) => setFoodMenu(res.items))
      .catch(console.error);
  }, []);

  const toggleSeat = (seatId: number) => {
    setSelectedSeatIds((prev) =>
      prev.includes(seatId) ? prev.filter((id) => id !== seatId) : [...prev, seatId]
    );
  };

  const foodTotal = foodMenu.reduce((sum, item) => sum + (foodQuantities[item.id] ?? 0) * item.price_inr, 0);
  const unitPrice = availability?.pricing.unitSeatPriceInr ?? 179;
  const roomTotal = selectedSeatIds.length * unitPrice;
  const grandTotal = roomTotal + foodTotal;

  const handleReserve = async () => {
    setError(null);
    if (!user) {
      setError('Please sign in to reserve seats.');
      navigate('/profile');
      return;
    }
    if (selectedSeatIds.length === 0) {
      setError('Please select at least 1 available seat from the 48-seat map.');
      return;
    }

    setSubmitting(true);
    try {
      const foodItems = Object.entries(foodQuantities)
        .filter(([, qty]) => qty > 0)
        .map(([foodItemId, quantity]) => ({ foodItemId, quantity }));

      const created = await apiFetch<BookingDetail>('/bookings/individual', {
        method: 'POST',
        body: JSON.stringify({
          startAt: istInputToIso(dateStr, startTime),
          endAt: istInputToIso(dateStr, endTime),
          durationType: durationKey,
          seatIds: selectedSeatIds,
          purpose,
          foodOrder:
            foodItems.length > 0
              ? {
                  servingTime: istInputToIso(dateStr, servingTime),
                  items: foodItems,
                }
              : undefined,
        }),
      });
      setPendingBooking(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Booking failed');
      await loadAvailability();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-500">Weekday Seat Booking (Mon–Fri) · For Students &amp; Professionals</span>
          <h1 className="mt-2 font-display text-[30px] font-semibold leading-tight text-stone-50 sm:text-[34px]">A Quiet Desk to Work, Study &amp; Build</h1>
          <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-stone-400">
            Work on your project, attend an online class or interview, or sit together with your hackathon team. Cafés aren't made for long hours; our desks come with power, Ethernet, Wi-Fi, and A/C from ₹99/hr. Pick your date, duration, and exact seat, and add a veg lunch or hi-tea if you like.
          </p>
        </div>
        {availability && (
          <div className="flex items-center gap-2.5 rounded-full border border-emerald-400/30 bg-emerald-400/[0.08] px-4 py-2 text-sm text-emerald-100">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,0.18)]" aria-hidden="true" />
            <span><strong>{availability.availableCount}</strong> of <strong>48</strong> seats available for this slot</span>
          </div>
        )}
      </div>

      {confirmedBooking && (
        <div className="mb-8 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-6 w-6 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-xl font-bold text-emerald-200">
                  Booking Confirmed! Code: {confirmedBooking.booking_code}
                </h2>
                <p className="mt-1 text-sm text-stone-200">
                  Seats: {confirmedBooking.seats?.map((s) => s.seat_code).join(', ')} · Pass:{' '}
                  <span className="font-mono text-amber-300">{confirmedBooking.qr_pass_code}</span> · Paid ₹
                  {confirmedBooking.total_price_inr}
                </p>
              </div>
            </div>
            <button
              onClick={() => navigate('/my-bookings')}
              className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-charcoal-950 hover:bg-emerald-400"
            >
              View Digital Pass & Invoice
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-7">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {/* Date, Time & Duration Controls */}
          <div className="space-y-5 rounded-card border border-white/[0.08] bg-gradient-to-b from-[#1A1B1D] to-[#151617] p-5 shadow-card sm:p-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-stone-400">
                  <Calendar className="h-3.5 w-3.5 text-amber-500" /> Date (IST)
                </label>
                <input
                  type="date"
                  value={dateStr}
                  onChange={(e) => setDateStr(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-white/10 bg-[#101112] px-3.5 py-2.5 text-sm text-stone-100 outline-none hover:border-white/20 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-stone-400">
                  <Clock className="h-3.5 w-3.5 text-amber-500" /> Start Time (07:00–21:00)
                </label>
                <select
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-white/10 bg-[#101112] px-3.5 py-2.5 text-sm text-stone-100 outline-none hover:border-white/20 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                >
                  {['07:00', '08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00'].map(
                    (t) => (
                      <option key={t} value={t}>
                        {t} IST
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-stone-400">Session Ends</label>
                <div className="mt-2 rounded-xl border border-amber-500/20 bg-amber-500/[0.05] px-3.5 py-2.5 font-mono text-sm text-amber-300">
                  {endTime} IST
                </div>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-stone-400">Booking Duration</label>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {DURATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setDurationKey(opt.key)}
                    aria-pressed={durationKey === opt.key}
                    className={`rounded-full border px-4 py-2 text-xs font-semibold ${
                      durationKey === opt.key
                        ? 'border-amber-500 bg-amber-500 text-charcoal-950 shadow-cta'
                        : 'border-white/10 bg-[#101112] text-stone-300 hover:border-white/25 hover:text-stone-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 48-Seat Interactive Map */}
          {loading || !availability ? (
            <div className="rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-12 text-center text-sm text-stone-400">
              Loading real-time 48-seat availability...
            </div>
          ) : (
            <SeatMap48
              seats={availability.seats}
              selectedSeatIds={selectedSeatIds}
              onToggleSeat={toggleSeat}
              isFullRoomBlocked={availability.isFullRoomBlocked}
              blockReason={availability.blockReason}
            />
          )}

          {/* Optional veg lunch & hi-tea add-on */}
          <div className="relative overflow-hidden rounded-card border border-white/[0.08] bg-gradient-to-br from-[#1E1F21] via-[#171819] to-[#151617] p-5 shadow-card sm:p-6">
            <div className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-amber-500/[0.07] blur-3xl" aria-hidden="true" />
            <div className="relative mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4">
                <TeaMark />
                <div>
                  <h3 className="flex items-center gap-2 font-display text-[17px] font-semibold text-stone-50">
                    <UtensilsCrossed className="h-4 w-4 text-amber-500" />
                    Optional Veg Lunch &amp; Hi-Tea Pre-Order
                  </h3>
                  <p className="mt-0.5 text-xs text-stone-400">Pure veg, home-style food served at your chosen time.</p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-stone-400">Serve at:</span>
                <input
                  type="time"
                  value={servingTime}
                  onChange={(e) => setServingTime(e.target.value)}
                  className="rounded-lg border border-white/10 bg-[#101112] px-2.5 py-1.5 text-stone-200 outline-none hover:border-white/20 focus:border-amber-500"
                />
              </div>
            </div>

            <div className="relative grid gap-3 sm:grid-cols-2">
              {foodMenu.map((item) => {
                const qty = foodQuantities[item.id] ?? 0;
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 ${
                      qty > 0 ? 'border-amber-500/50 bg-amber-500/[0.06]' : 'border-white/10 bg-[#131415] hover:border-white/20'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-medium text-stone-100">{item.name}</div>
                      <div className="text-xs text-stone-400">
                        <span className="font-mono text-amber-400">₹{item.price_inr}</span> · {item.daily_remaining} left today
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setFoodQuantities((prev) => ({ ...prev, [item.id]: Math.max(0, (prev[item.id] ?? 0) - 1) }))
                        }
                        className="h-8 w-8 rounded-lg border border-white/15 bg-white/5 text-sm hover:border-amber-500/60 hover:bg-amber-500/10"
                      >
                        -
                      </button>
                      <span className="w-5 text-center font-mono text-xs">{qty}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setFoodQuantities((prev) => ({
                            ...prev,
                            [item.id]: Math.min(item.daily_remaining, (prev[item.id] ?? 0) + 1),
                          }))
                        }
                        className="h-8 w-8 rounded-lg border border-white/15 bg-white/5 text-sm hover:border-amber-500/60 hover:bg-amber-500/10"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sticky Checkout Summary */}
        <div className="min-w-0 lg:col-span-4">
          <div className="sticky top-24 space-y-5 rounded-card border border-white/[0.08] bg-gradient-to-b from-[#1C1D1F] to-[#161718] p-6 shadow-card">
            <h2 className="flex items-center gap-2.5 font-display text-xl font-semibold text-stone-50">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500"><Calendar className="h-4 w-4" /></span>
              Reservation Summary
            </h2>

            <div className="space-y-3 border-b border-dashed border-white/10 pb-5 text-[13px]">
              <div className="flex justify-between text-stone-300">
                <span>Date & Slot</span>
                <span className="font-mono text-xs text-stone-50">
                  {dateStr} · {startTime}–{endTime}
                </span>
              </div>
              <div className="flex justify-between text-stone-300">
                <span>Selected Seats ({selectedSeatIds.length})</span>
                <span className="font-mono text-xs font-semibold text-amber-400 text-right max-w-[160px]">
                  {selectedSeatIds.length === 0
                    ? 'None'
                    : selectedSeatIds
                        .map((id) => availability?.seats.find((s) => s.id === id)?.seatCode)
                        .filter(Boolean)
                        .join(', ')}
                </span>
              </div>
              <div className="flex justify-between text-stone-300">
                <span>Seat Rate ({selectedDuration.label})</span>
                <span>₹{unitPrice} / seat</span>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-stone-400">Session Purpose (optional)</label>
              <input
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className="mt-2 w-full rounded-xl border border-white/10 bg-[#101112] px-3.5 py-2.5 text-sm text-stone-100 outline-none hover:border-white/20 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
              />
            </div>

            <div className="space-y-2.5 text-[13px]">
              <div className="flex justify-between text-stone-300">
                <span>Seat Subtotal</span>
                <span>₹{roomTotal}</span>
              </div>
              <div className="flex justify-between text-stone-300">
                <span>Veg Lunch &amp; Hi-Tea Add-on</span>
                <span>₹{foodTotal}</span>
              </div>
              <div className="!mt-4 flex items-center justify-between rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/[0.14] to-amber-500/[0.04] px-4 py-3.5">
                <span className="font-display text-[15px] font-semibold text-amber-300">Total Payable</span>
                <span className="font-display text-[28px] font-bold leading-none tracking-tight text-amber-500">₹{grandTotal}</span>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              disabled={submitting || selectedSeatIds.length === 0}
              onClick={handleReserve}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 px-4 py-4 text-[15px] font-semibold text-charcoal-950 shadow-cta hover:-translate-y-px hover:bg-amber-400 disabled:translate-y-0 disabled:bg-stone-700 disabled:text-stone-400 disabled:shadow-none"
            >
              <Sparkles className="h-4 w-4" />
              {submitting
                ? 'Locking Seats...'
                : user
                  ? `Lock Seats & Pay ₹${grandTotal}`
                  : `Quick Sign-In & Pay ₹${grandTotal}`}
            </button>

            <p className="flex items-start gap-1.5 text-[11.5px] leading-relaxed text-stone-500">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
              Seats are held transactionally for 15 minutes during payment. Free cancellation up to 4 hours before start.
            </p>
          </div>
        </div>
      </div>

      {pendingBooking && (
        <PaymentModal
          booking={pendingBooking}
          onClose={() => setPendingBooking(null)}
          onSuccess={(updated) => {
            setPendingBooking(null);
            setConfirmedBooking(updated);
            setSelectedSeatIds([]);
            setFoodQuantities({});
            loadAvailability();
          }}
        />
      )}
    </div>
  );
}
