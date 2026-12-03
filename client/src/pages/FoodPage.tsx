import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, UtensilsCrossed, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, formatIstDateTime } from '../lib/api';
import { BookingDetail, FoodItem } from '../types';

export function FoodPage() {
  const { user, quickDemoLogin, authConfig, loading: authLoading } = useAuth();
  const [bookingsLoaded, setBookingsLoaded] = useState(false);
  const [menu, setMenu] = useState<FoodItem[]>([]);
  const [bookings, setBookings] = useState<BookingDetail[]>([]);
  const [selectedBookingId, setSelectedBookingId] = useState('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [servingTime, setServingTime] = useState('12:30');
  const [notes, setNotes] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const mRes = await apiFetch<{ items: FoodItem[] }>('/food/menu');
    setMenu(mRes.items);
    if (user) {
      setBookingsLoaded(false);
      const bRes = await apiFetch<{ bookings: BookingDetail[] }>('/bookings/my');
      const eligible = bRes.bookings.filter((b) => ['confirmed', 'awaiting_payment', 'approved'].includes(b.status));
      setBookings(eligible);
      if (eligible.length > 0 && !selectedBookingId) {
        setSelectedBookingId(eligible[0].id);
      }
      setBookingsLoaded(true);
    }
  };

  useEffect(() => {
    load()
      .catch(console.error)
      .finally(() => setBookingsLoaded(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const totalInr = menu.reduce((acc, item) => acc + (quantities[item.id] ?? 0) * item.price_inr, 0);

  const handleOrder = async () => {
    setError(null);
    setStatusMsg(null);
    if (!user) {
      setError('Please sign in first to attach food to your booking.');
      return;
    }
    const items = Object.entries(quantities)
      .filter(([, q]) => q > 0)
      .map(([foodItemId, quantity]) => ({ foodItemId, quantity }));
    if (items.length === 0) {
      setError('Select at least one dish to pre-order.');
      return;
    }
    const targetBooking = bookings.find((b) => b.id === selectedBookingId);
    if (!targetBooking) {
      setError('Select an active room or seat booking to attach your food order.');
      return;
    }

    try {
      const dateStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(targetBooking.start_at));

      await apiFetch('/food/orders', {
        method: 'POST',
        body: JSON.stringify({
          bookingId: targetBooking.id,
          servingTime: `${dateStr}T${servingTime}:00+05:30`,
          notes,
          items,
        }),
      });
      setStatusMsg(`Added ₹${totalInr} Karnataka homemade meal pre-order to booking ${targetBooking.booking_code}!`);
      setQuantities({});
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place food order');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="grid gap-8 lg:grid-cols-12 mb-10 items-center">
        <div className="lg:col-span-7 space-y-3">
          <span className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Optional Homely Meal Service
          </span>
          <h1 className="font-display text-3xl font-bold text-stone-100 sm:text-4xl">
            Karnataka-Style Homemade Food Pre-Ordering
          </h1>
          <p className="text-sm text-stone-300 leading-relaxed max-w-2xl">
            Simple, freshly cooked Karnataka home food—Ragi Mudde, Anna-Sambar, Bisi Bele Bath, Akki Rotti, and snacks—served warm during your study or event session. Does not affect room seating capacity.
          </p>
        </div>
        <div className="lg:col-span-5 overflow-hidden rounded-2xl border border-white/10">
          <img src="/images/karnataka-food.svg" alt="Karnataka Homemade Meal" className="h-52 w-full object-cover" />
        </div>
      </div>

      {statusMsg && (
        <div className="mb-6 flex items-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
          {menu.map((item) => {
            const qty = quantities[item.id] ?? 0;
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#17191D] p-5"
              >
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-medium text-emerald-300 capitalize">
                      {item.category.replace('_', ' ')} · Pure Veg
                    </span>
                    <span className="font-mono text-stone-400">{item.daily_remaining} left</span>
                  </div>
                  <h3 className="mt-3 font-display text-lg font-bold text-stone-100">{item.name}</h3>
                  <p className="mt-1 text-xs text-stone-400 leading-relaxed">{item.description}</p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-3">
                  <span className="font-mono text-lg font-bold text-amber-300">₹{item.price_inr}</span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        setQuantities((p) => ({ ...p, [item.id]: Math.max(0, (p[item.id] ?? 0) - 1) }))
                      }
                      className="h-8 w-8 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10"
                    >
                      -
                    </button>
                    <span className="w-6 text-center font-mono text-sm">{qty}</span>
                    <button
                      onClick={() =>
                        setQuantities((p) => ({
                          ...p,
                          [item.id]: Math.min(item.daily_remaining, (p[item.id] ?? 0) + 1),
                        }))
                      }
                      className="h-8 w-8 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="lg:col-span-4">
          <div className="sticky top-28 rounded-2xl border border-white/10 bg-[#17191D] p-6 space-y-4">
            <h2 className="flex items-center gap-2 font-display text-xl font-bold text-stone-100">
              <UtensilsCrossed className="h-5 w-5 text-wood-400" />
              Attach Meal to Booking
            </h2>

            {authLoading || (user && !bookingsLoaded) ? (
              <div className="space-y-2" aria-busy="true" aria-label="Loading your bookings">
                <div className="h-4 w-2/3 animate-pulse rounded bg-white/10" />
                <div className="h-9 w-full animate-pulse rounded-xl bg-white/5" />
              </div>
            ) : !user ? (
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-xs text-stone-300 space-y-2">
                <p>Sign in or book a seat first to attach homemade food to your session.</p>
                {authConfig?.demoMode ? (
                  <button
                    onClick={() => quickDemoLogin('student').catch(() => undefined)}
                    className="rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-charcoal-950"
                  >
                    Demo sign-in as student
                  </button>
                ) : (
                  <Link to="/profile" className="inline-block rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-charcoal-950">
                    Sign in
                  </Link>
                )}
              </div>
            ) : bookings.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#111214] p-4 text-xs text-stone-400 space-y-2">
                <p>No active bookings found for your account.</p>
                <Link to="/book-seat" className="inline-block font-semibold text-amber-300 hover:underline">
                  Book a seat first →
                </Link>
              </div>
            ) : (
              <div>
                <label className="text-xs text-stone-400">Select Active Booking</label>
                <select
                  value={selectedBookingId}
                  onChange={(e) => setSelectedBookingId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-xs text-stone-100"
                >
                  {bookings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.booking_code} · {formatIstDateTime(b.start_at)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="flex items-center gap-1.5 text-xs text-stone-400">
                <Clock className="h-3.5 w-3.5 text-amber-400" /> Preferred Serving Time (IST)
              </label>
              <input
                type="time"
                value={servingTime}
                onChange={(e) => setServingTime(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
              />
            </div>

            <div>
              <label className="text-xs text-stone-400">Homely Spice / Dietary Notes</label>
              <input
                placeholder="e.g. Less spicy sambar, extra ghee"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
              />
            </div>

            <div className="flex justify-between border-t border-white/10 pt-3 font-display text-lg font-bold text-amber-300">
              <span>Meal Total</span>
              <span>₹{totalInr}</span>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              onClick={handleOrder}
              className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-semibold text-charcoal-950 hover:bg-emerald-400 transition"
            >
              Add Pre-Order to Booking
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
