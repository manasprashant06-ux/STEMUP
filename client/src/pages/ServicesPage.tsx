import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Flower2,
  LampCeiling,
  Mic,
  Package,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, formatIstDateTime } from '../lib/api';
import { BookingDetail, FoodItem, ServiceItem } from '../types';

type ServiceTab = 'shamiana' | 'food';

const SHAMIANA_CATEGORY_LABELS: Record<string, string> = {
  seating: 'Podium & Guest Seating',
  decor: 'Flowers & Decor',
  lighting: 'Stage & Event Lighting',
  audio_visual: 'Audio & Mics',
  shamiana: 'Shamiana & Tables',
  hospitality: 'Beverage Station',
};

export function ServicesPage() {
  const { user, quickDemoLogin, authConfig, loading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<ServiceTab>('shamiana');
  const [shamianaFilter, setShamianaFilter] = useState<string>('all');
  const [shamianaItems, setShamianaItems] = useState<ServiceItem[]>([]);
  const [foodMenu, setFoodMenu] = useState<FoodItem[]>([]);
  const [bookings, setBookings] = useState<BookingDetail[]>([]);
  const [bookingsLoaded, setBookingsLoaded] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState('');

  const [shamianaQty, setShamianaQty] = useState<Record<string, number>>({});
  const [foodQty, setFoodQty] = useState<Record<string, number>>({});
  const [servingTime, setServingTime] = useState('12:30');
  const [notes, setNotes] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    const catalog = await apiFetch<{ shamianaItems: ServiceItem[]; foodItems: FoodItem[] }>('/services/catalog');
    setShamianaItems(catalog.shamianaItems);
    setFoodMenu(catalog.foodItems);

    if (user) {
      setBookingsLoaded(false);
      const bRes = await apiFetch<{ bookings: BookingDetail[] }>('/bookings/my');
      const eligible = bRes.bookings.filter((b) =>
        ['confirmed', 'awaiting_payment', 'approved', 'pending_approval'].includes(b.status)
      );
      setBookings(eligible);
      if (eligible.length > 0 && !selectedBookingId) {
        setSelectedBookingId(eligible[0].id);
      }
      setBookingsLoaded(true);
    } else {
      setBookings([]);
      setBookingsLoaded(false);
    }
  };

  useEffect(() => {
    load()
      .catch(console.error)
      .finally(() => setBookingsLoaded(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const selectedBooking = bookings.find((b) => b.id === selectedBookingId) ?? null;
  const isSingleSeatSelected = selectedBooking?.booking_type === 'individual_seat';

  const shamianaTotalInr = isSingleSeatSelected
    ? 0
    : shamianaItems.reduce((acc, item) => acc + (shamianaQty[item.id] ?? 0) * item.price_inr, 0);
  const foodTotalInr = foodMenu.reduce((acc, item) => acc + (foodQty[item.id] ?? 0) * item.price_inr, 0);
  const grandTotalInr = shamianaTotalInr + foodTotalInr;

  const filteredShamiana =
    shamianaFilter === 'all'
      ? shamianaItems
      : shamianaItems.filter((item) => item.category === shamianaFilter);

  const handleAttachServices = async () => {
    setError(null);
    setStatusMsg(null);
    if (!user) {
      setError('Please sign in first to attach services to your booking.');
      return;
    }

    const targetBooking = bookings.find((b) => b.id === selectedBookingId);
    if (!targetBooking) {
      setError('Select an active seat or room booking to attach these services.');
      return;
    }

    const selectedShamiana =
      targetBooking.booking_type === 'individual_seat'
        ? []
        : Object.entries(shamianaQty)
            .filter(([, q]) => q > 0)
            .map(([serviceItemId, quantity]) => ({ serviceItemId, quantity }));
    const selectedFood = Object.entries(foodQty)
      .filter(([, q]) => q > 0)
      .map(([foodItemId, quantity]) => ({ foodItemId, quantity }));

    if (selectedShamiana.length === 0 && selectedFood.length === 0) {
      setError(
        targetBooking.booking_type === 'individual_seat'
          ? 'Single-seat bookings only support Karnataka Food add-ons. Select at least one dish.'
          : 'Select at least one Shamiana store item or homemade meal to attach.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (selectedShamiana.length > 0) {
        await apiFetch('/services/shamiana-orders', {
          method: 'POST',
          body: JSON.stringify({
            bookingId: targetBooking.id,
            notes,
            items: selectedShamiana,
          }),
        });
      }

      if (selectedFood.length > 0) {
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
            items: selectedFood,
          }),
        });
      }

      setStatusMsg(`Attached ₹${grandTotalInr} in Services & Meals to booking ${targetBooking.booking_code}!`);
      setShamianaQty({});
      setFoodQty({});
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach services');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="grid gap-8 lg:grid-cols-12 mb-8 items-center">
        <div className="lg:col-span-7 space-y-3">
          <span className="text-xs font-semibold uppercase tracking-widest text-amber-400">
            Shamiana Store & Homely Catering
          </span>
          <h1 className="font-display text-3xl font-bold text-stone-100 sm:text-4xl">
            Event Services, Setup & Food Add-Ons
          </h1>
          <p className="text-sm text-stone-300 leading-relaxed max-w-2xl">
            Customize your 48-seat room booking with Shamiana store essentials — extra podium guest chairs, fresh floral arrangements, stage lighting, wireless mics, canopies, and freshly prepared Karnataka homemade meals.
          </p>
        </div>
        <div className="lg:col-span-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-amber-500/20 bg-[#17191D] p-4 space-y-1.5">
            <Flower2 className="h-5 w-5 text-amber-400" />
            <div className="font-display text-sm font-bold text-stone-100">Shamiana Store</div>
            <p className="text-xs text-stone-400">Podium chairs, flowers, LED lighting, mics & draped tables.</p>
          </div>
          <div className="rounded-2xl border border-emerald-500/20 bg-[#17191D] p-4 space-y-1.5">
            <UtensilsCrossed className="h-5 w-5 text-emerald-400" />
            <div className="font-display text-sm font-bold text-stone-100">Karnataka Food</div>
            <p className="text-xs text-stone-400">Homely Ragi Mudde, Bisi Bele Bath & snacks served warm.</p>
          </div>
        </div>
      </div>

      {/* Category Switcher */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex rounded-2xl border border-white/10 bg-[#15171B] p-1">
          <button
            onClick={() => setActiveTab('shamiana')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'shamiana'
                ? 'bg-amber-500 text-charcoal-950'
                : 'text-stone-300 hover:text-white'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            Shamiana & Event Store ({shamianaItems.length})
          </button>
          <button
            onClick={() => setActiveTab('food')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'food'
                ? 'bg-emerald-500 text-charcoal-950'
                : 'text-stone-300 hover:text-white'
            }`}
          >
            <UtensilsCrossed className="h-4 w-4" />
            Karnataka Homemade Food ({foodMenu.length})
          </button>
        </div>

        {activeTab === 'shamiana' && (
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: 'All Items' },
              { id: 'seating', label: 'Podium Chairs' },
              { id: 'decor', label: 'Flowers' },
              { id: 'lighting', label: 'Lighting' },
              { id: 'audio_visual', label: 'Audio/Mic' },
              { id: 'shamiana', label: 'Shamiana & Tables' },
            ].map((chip) => (
              <button
                key={chip.id}
                onClick={() => setShamianaFilter(chip.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  shamianaFilter === chip.id
                    ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                    : 'bg-white/5 text-stone-400 hover:bg-white/10'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {statusMsg && (
        <div className="mb-6 flex items-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Catalog Grid */}
        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
          {activeTab === 'shamiana'
            ? filteredShamiana.map((item) => {
                const qty = shamianaQty[item.id] ?? 0;
                return (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#17191D] p-5"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-medium text-amber-300">
                          {SHAMIANA_CATEGORY_LABELS[item.category] ?? item.category}
                        </span>
                        <span className="font-mono text-stone-400">Max {item.max_quantity}</span>
                      </div>
                      <h3 className="mt-3 font-display text-lg font-bold text-stone-100">{item.name}</h3>
                      <p className="mt-1 text-xs text-stone-400 leading-relaxed">{item.description}</p>
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-3">
                      <div>
                        <span className="font-mono text-lg font-bold text-amber-300">₹{item.price_inr}</span>
                        <span className="ml-1.5 text-[11px] text-stone-400">{item.unit_label}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() =>
                            setShamianaQty((p) => ({ ...p, [item.id]: Math.max(0, (p[item.id] ?? 0) - 1) }))
                          }
                          className="h-8 w-8 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10"
                        >
                          -
                        </button>
                        <span className="w-6 text-center font-mono text-sm">{qty}</span>
                        <button
                          onClick={() =>
                            setShamianaQty((p) => ({
                              ...p,
                              [item.id]: Math.min(item.max_quantity, (p[item.id] ?? 0) + 1),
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
              })
            : foodMenu.map((item) => {
                const qty = foodQty[item.id] ?? 0;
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
                            setFoodQty((p) => ({ ...p, [item.id]: Math.max(0, (p[item.id] ?? 0) - 1) }))
                          }
                          className="h-8 w-8 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10"
                        >
                          -
                        </button>
                        <span className="w-6 text-center font-mono text-sm">{qty}</span>
                        <button
                          onClick={() =>
                            setFoodQty((p) => ({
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

        {/* Sticky Order Sidebar */}
        <div className="lg:col-span-4">
          <div className="sticky top-28 rounded-2xl border border-white/10 bg-[#17191D] p-6 space-y-4">
            <h2 className="flex items-center gap-2 font-display text-xl font-bold text-stone-100">
              <Package className="h-5 w-5 text-amber-400" />
              Attach Services to Booking
            </h2>

            {authLoading || (user && !bookingsLoaded) ? (
              <div className="space-y-2" aria-busy="true" aria-label="Loading your bookings">
                <div className="h-4 w-2/3 animate-pulse rounded bg-white/10" />
                <div className="h-9 w-full animate-pulse rounded-xl bg-white/5" />
              </div>
            ) : !user ? (
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-xs text-stone-300 space-y-2">
                <p>Sign in or book the room first to attach Shamiana store items and meals.</p>
                {authConfig?.demoMode ? (
                  <button
                    onClick={() => quickDemoLogin('institution').catch(() => undefined)}
                    className="rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-charcoal-950"
                  >
                    Demo sign-in as institution
                  </button>
                ) : (
                  <Link to="/profile" className="inline-block rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-charcoal-950">
                    Sign in
                  </Link>
                )}
              </div>
            ) : bookings.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#111214] p-4 text-xs text-stone-400 space-y-2">
                <p>No active seat or room bookings found for your account.</p>
                <div className="flex flex-wrap gap-3">
                  <Link to="/book-seat" className="inline-block font-semibold text-amber-300 hover:underline">
                    Book a seat →
                  </Link>
                  <Link to="/book-room" className="inline-block font-semibold text-sky-300 hover:underline">
                    Book the room →
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-xs text-stone-400">Select Active Booking</label>
                <select
                  value={selectedBookingId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedBookingId(nextId);
                    const nextBooking = bookings.find((b) => b.id === nextId);
                    if (nextBooking?.booking_type === 'individual_seat') {
                      setActiveTab('food');
                    }
                  }}
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-xs text-stone-100"
                >
                  {bookings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.booking_code} · {b.booking_type === 'individual_seat' ? 'Seat' : 'Room'} · {formatIstDateTime(b.start_at)}
                    </option>
                  ))}
                </select>
                {isSingleSeatSelected && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                    Single-seat bookings support <strong>Karnataka Food add-ons only</strong>. Select a Room/Event booking for Shamiana Store items.
                  </div>
                )}
              </div>
            )}

            {foodTotalInr > 0 && (
              <div>
                <label className="flex items-center gap-1.5 text-xs text-stone-400">
                  <Clock className="h-3.5 w-3.5 text-amber-400" /> Preferred Meal Serving Time (IST)
                </label>
                <input
                  type="time"
                  value={servingTime}
                  onChange={(e) => setServingTime(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
                />
              </div>
            )}

            <div>
              <label className="text-xs text-stone-400">Setup / Flower / Dietary Notes</label>
              <input
                placeholder="e.g. White & marigold podium flowers, less spicy sambar"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
              />
            </div>

            <div className="space-y-1.5 border-t border-white/10 pt-3 text-xs text-stone-300">
              <div className="flex justify-between">
                <span className="flex items-center gap-1.5"><LampCeiling className="h-3.5 w-3.5 text-amber-400" /> Shamiana Store</span>
                <span className="font-mono">₹{shamianaTotalInr}</span>
              </div>
              <div className="flex justify-between">
                <span className="flex items-center gap-1.5"><Mic className="h-3.5 w-3.5 text-emerald-400" /> Karnataka Food</span>
                <span className="font-mono">₹{foodTotalInr}</span>
              </div>
              <div className="flex justify-between pt-2 font-display text-lg font-bold text-amber-300">
                <span>Services Total</span>
                <span>₹{grandTotalInr}</span>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              onClick={handleAttachServices}
              disabled={submitting}
              className="w-full rounded-xl bg-amber-500 py-3 text-sm font-semibold text-charcoal-950 hover:bg-amber-400 transition disabled:opacity-60"
            >
              {submitting ? 'Attaching Services...' : 'Attach Selected Services to Booking'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
