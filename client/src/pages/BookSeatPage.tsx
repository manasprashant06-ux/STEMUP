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
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-widest text-amber-400">Weekday Seat Booking (Mon–Fri) · For Students &amp; Professionals</span>
          <h1 className="mt-1 font-display text-3xl font-bold text-stone-100">A Quiet Desk to Work, Study &amp; Build</h1>
          <p className="mt-1 max-w-2xl text-sm text-stone-400">
            Work on your project, attend an online class or interview, or sit together with your hackathon team. Cafés aren't made for long hours; our desks come with power, Ethernet, Wi-Fi, and A/C from ₹99/hr. Pick your date, duration, and exact seat, and add a veg lunch or hi-tea if you like.
          </p>
        </div>
        {availability && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-sm text-emerald-200">
            <strong>{availability.availableCount}</strong> of <strong>48</strong> seats available for this slot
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

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {/* Date, Time & Duration Controls */}
          <div className="rounded-2xl border border-white/10 bg-[#171638] p-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-stone-400">
                  <Calendar className="h-3.5 w-3.5 text-amber-400" /> Date (IST)
                </label>
                <input
                  type="date"
                  value={dateStr}
                  onChange={(e) => setDateStr(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#11112B] px-3 py-2 text-sm text-stone-100 outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-stone-400">
                  <Clock className="h-3.5 w-3.5 text-amber-400" /> Start Time (07:00–21:00)
                </label>
                <select
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#11112B] px-3 py-2 text-sm text-stone-100 outline-none focus:border-amber-400"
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
                <div className="mt-1.5 rounded-xl border border-white/10 bg-[#11112B] px-3 py-2 font-mono text-sm text-wood-300">
                  {endTime} IST
                </div>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-stone-400">Booking Duration</label>
              <div className="mt-2 flex flex-wrap gap-2">
                {DURATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setDurationKey(opt.key)}
                    className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                      durationKey === opt.key
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-white/10 bg-[#11112B] text-stone-300 hover:border-white/25'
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
            <div className="rounded-2xl border border-white/10 bg-[#171638] p-12 text-center text-sm text-stone-400">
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
          <div className="rounded-2xl border border-white/10 bg-[#171638] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-stone-100">
                  <UtensilsCrossed className="h-4 w-4 text-wood-400" />
                  Optional Veg Lunch &amp; Hi-Tea Pre-Order
                </h3>
                <p className="text-xs text-stone-400">Pure veg, home-style food served at your chosen time.</p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-stone-400">Serve at:</span>
                <input
                  type="time"
                  value={servingTime}
                  onChange={(e) => setServingTime(e.target.value)}
                  className="rounded-lg border border-white/10 bg-[#11112B] px-2.5 py-1 text-stone-200"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {foodMenu.map((item) => {
                const qty = foodQuantities[item.id] ?? 0;
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#14132F] p-3"
                  >
                    <div>
                      <div className="text-sm font-medium text-stone-100">{item.name}</div>
                      <div className="text-xs text-stone-400">
                        <span className="font-mono text-amber-300">₹{item.price_inr}</span> · {item.daily_remaining} left today
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setFoodQuantities((prev) => ({ ...prev, [item.id]: Math.max(0, (prev[item.id] ?? 0) - 1) }))
                        }
                        className="h-7 w-7 rounded-lg border border-white/15 bg-white/5 text-sm hover:bg-white/10"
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
                        className="h-7 w-7 rounded-lg border border-white/15 bg-white/5 text-sm hover:bg-white/10"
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
          <div className="sticky top-28 rounded-2xl border border-white/10 bg-[#171638] p-6 space-y-5">
            <h2 className="font-display text-xl font-bold text-stone-100">Reservation Summary</h2>

            <div className="space-y-2.5 text-sm border-b border-white/10 pb-4">
              <div className="flex justify-between text-stone-300">
                <span>Date & Slot</span>
                <span className="font-mono text-xs text-stone-100">
                  {dateStr} · {startTime}–{endTime}
                </span>
              </div>
              <div className="flex justify-between text-stone-300">
                <span>Selected Seats ({selectedSeatIds.length})</span>
                <span className="font-mono text-xs text-amber-300 text-right max-w-[160px]">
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
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#11112B] px-3 py-2 text-sm text-stone-100 outline-none focus:border-amber-400"
              />
            </div>

            <div className="space-y-2 rounded-xl bg-[#11112B] p-4 text-sm">
              <div className="flex justify-between text-stone-300">
                <span>Seat Subtotal</span>
                <span>₹{roomTotal}</span>
              </div>
              <div className="flex justify-between text-stone-300">
                <span>Veg Lunch &amp; Hi-Tea Add-on</span>
                <span>₹{foodTotal}</span>
              </div>
              <div className="flex justify-between border-t border-white/10 pt-2 font-display text-lg font-bold text-amber-300">
                <span>Total Payable</span>
                <span>₹{grandTotal}</span>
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
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3.5 text-sm font-semibold text-charcoal-950 hover:bg-amber-400 disabled:opacity-50 transition"
            >
              <Sparkles className="h-4 w-4" />
              {submitting
                ? 'Locking Seats...'
                : user
                  ? `Lock Seats & Pay ₹${grandTotal}`
                  : `Quick Sign-In & Pay ₹${grandTotal}`}
            </button>

            <p className="flex items-start gap-1.5 text-[11px] text-stone-400 leading-relaxed">
              <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-wood-400" />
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
