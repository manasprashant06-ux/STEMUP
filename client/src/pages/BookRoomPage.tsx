import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, CalendarCheck, CheckCircle2, AlertTriangle, Users, Repeat, Sparkles, UtensilsCrossed, Package, Clock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, getNextWeekdayDateStr } from '../lib/api';
import { FoodItem, ServiceItem } from '../types';

const WEEKDAYS = [
  { dow: 1, label: 'Mon' },
  { dow: 2, label: 'Tue' },
  { dow: 3, label: 'Wed' },
  { dow: 4, label: 'Thu' },
  { dow: 5, label: 'Fri' },
];

interface ConflictReport {
  totalOccurrences: number;
  availableOccurrences: number;
  conflictingOccurrences: number;
  occurrences: Array<{
    date: string;
    available: boolean;
    availableSeats: number;
    conflictReason: string | null;
  }>;
}

export function BookRoomPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const defaultStart = getNextWeekdayDateStr();

  const [organizationName, setOrganizationName] = useState('Koders Academy Jayanagar');
  const [title, setTitle] = useState('Full-Stack TypeScript Cohort');
  const [isFullRoom, setIsFullRoom] = useState(false);
  const [seatCount, setSeatCount] = useState(20);
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(defaultStart);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('12:00');
  const [notes, setNotes] = useState('Need front presentation screen + wired Ethernet for instructor.');
  const [skipConflicts, setSkipConflicts] = useState(false);

  // Additional Add-Ons: event services (lighting, chairs, flowers, smart board) + veg lunch & hi-tea
  const [addonTab, setAddonTab] = useState<'shamiana' | 'food'>('shamiana');
  const [shamianaItems, setShamianaItems] = useState<ServiceItem[]>([]);
  const [foodMenu, setFoodMenu] = useState<FoodItem[]>([]);
  const [shamianaQty, setShamianaQty] = useState<Record<string, number>>({});
  const [foodQty, setFoodQty] = useState<Record<string, number>>({});
  const [servingTime, setServingTime] = useState('12:30');

  const [report, setReport] = useState<ConflictReport | null>(null);
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ shamianaItems: ServiceItem[]; foodItems: FoodItem[] }>('/services/catalog')
      .then((res) => {
        setShamianaItems(res.shamianaItems);
        setFoodMenu(res.foodItems);
      })
      .catch(console.error);
  }, []);

  const shamianaTotalInr = shamianaItems.reduce(
    (acc, item) => acc + (shamianaQty[item.id] ?? 0) * item.price_inr,
    0
  );
  const foodTotalInr = foodMenu.reduce((acc, item) => acc + (foodQty[item.id] ?? 0) * item.price_inr, 0);
  const addonsTotalInr = shamianaTotalInr + foodTotalInr;

  const toggleDay = (dow: number) => {
    setDaysOfWeek((prev) => (prev.includes(dow) ? prev.filter((d) => d !== dow) : [...prev, dow].sort()));
  };

  const handleCheckConflicts = async () => {
    setChecking(true);
    setError(null);
    try {
      const res = await apiFetch<ConflictReport>('/institutional/check-conflicts', {
        method: 'POST',
        body: JSON.stringify({
          startDate,
          endDate,
          startTime,
          endTime,
          daysOfWeek: startDate === endDate ? [new Date(`${startDate}T10:00:00+05:30`).getDay()] : daysOfWeek,
          seatCount: isFullRoom ? 48 : seatCount,
          isFullRoom,
        }),
      });
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conflict check failed');
    } finally {
      setChecking(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      if (!user) {
        setError('Please sign in (or create an institution account) to submit a booking request.');
        navigate('/profile');
        return;
      }
      const effectiveDays =
        startDate === endDate ? [new Date(`${startDate}T10:00:00+05:30`).getDay()] : daysOfWeek;

      const selectedShamiana = Object.entries(shamianaQty)
        .filter(([, q]) => q > 0)
        .map(([serviceItemId, quantity]) => ({ serviceItemId, quantity }));
      const selectedFood = Object.entries(foodQty)
        .filter(([, q]) => q > 0)
        .map(([foodItemId, quantity]) => ({ foodItemId, quantity }));

      const res = await apiFetch<{ occurrencesCount: number; estimatedTotalInr: number }>('/institutional/requests', {
        method: 'POST',
        body: JSON.stringify({
          organizationName,
          title,
          startDate,
          endDate,
          startTime,
          endTime,
          daysOfWeek: effectiveDays,
          seatCount: isFullRoom ? 48 : seatCount,
          isFullRoom,
          notes,
          skipConflictingDates: skipConflicts,
          ...(selectedShamiana.length > 0 ? { shamianaOrder: { items: selectedShamiana, notes } } : {}),
          ...(selectedFood.length > 0 ? { foodOrder: { servingTime, items: selectedFood, notes } } : {}),
        }),
      });
      setSuccessMsg(
        `Submitted ${res.occurrencesCount} session(s) for Admin review & quotation (Estimated ₹${res.estimatedTotalInr}). Check My Bookings for approval status.`
      );
      setShamianaQty({});
      setFoodQty({});
      setReport(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-8">
        <span className="text-xs font-semibold uppercase tracking-widest text-sky-400">
          Events, Workshops, Seminars & Classes
        </span>
        <h1 className="mt-1 font-display text-3xl font-bold text-stone-100">
          Book the Room for Your Event
        </h1>
        <p className="mt-1 text-sm text-stone-400">
          Take the whole 48-seat room for a workshop, seminar, training, or meetup, or reserve a block of seats. Book a single session or recurring weekly classes (e.g., Mon/Wed/Fri 9–12 for 4 weeks), and add lighting, special chairs, flowers, veg lunch, and hi-tea below.
        </p>
      </div>

      {successMsg && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-sm text-emerald-200">
          <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
          <div>{successMsg}</div>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        <form onSubmit={handleSubmit} className="min-w-0 space-y-6 rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-6 lg:col-span-7">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-stone-400">
                <Building2 className="h-3.5 w-3.5 text-sky-400" /> Institution / Tutor Name
              </label>
              <input
                required
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-stone-400">Course / Batch Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              />
            </div>
          </div>

          {/* Bulk vs Full Room Toggle */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setIsFullRoom(false)}
              className={`rounded-xl border p-4 text-left transition ${
                !isFullRoom
                  ? 'border-sky-400 bg-sky-500/15 text-sky-100'
                  : 'border-white/10 bg-[#101112] text-stone-300'
              }`}
            >
              <Users className="h-5 w-5 text-sky-400" />
              <div className="mt-2 font-display text-sm font-bold">Bulk Seat Block</div>
              <div className="text-xs text-stone-400">Reserve 2–47 seats; remaining seats stay open</div>
            </button>

            <button
              type="button"
              onClick={() => setIsFullRoom(true)}
              className={`rounded-xl border p-4 text-left transition ${
                isFullRoom
                  ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                  : 'border-white/10 bg-[#101112] text-stone-300'
              }`}
            >
              <Building2 className="h-5 w-5 text-amber-400" />
              <div className="mt-2 font-display text-sm font-bold">Full 48-Seat Room</div>
              <div className="text-xs text-stone-400">Exclusive privacy; blocks all 48 seats</div>
            </button>
          </div>

          {!isFullRoom && (
            <div>
              <label className="text-xs font-medium text-stone-400">
                Required Seats: <strong className="text-sky-300">{seatCount} / 48</strong>
              </label>
              <input
                type="range"
                min={2}
                max={47}
                value={seatCount}
                onChange={(e) => setSeatCount(Number(e.target.value))}
                className="mt-2 w-full accent-sky-400"
              />
            </div>
          )}

          {/* Date Range & Recurrence */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-stone-400">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (e.target.value > endDate) setEndDate(e.target.value);
                }}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-stone-400">End Date (same day for single booking)</label>
              <input
                type="date"
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              />
            </div>
          </div>

          {endDate > startDate && (
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-stone-400">
                <Repeat className="h-3.5 w-3.5 text-sky-400" /> Recurring Days (Mon–Fri)
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                {WEEKDAYS.map((d) => (
                  <button
                    key={d.dow}
                    type="button"
                    onClick={() => toggleDay(d.dow)}
                    className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold ${
                      daysOfWeek.includes(d.dow)
                        ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                        : 'border-white/10 bg-[#101112] text-stone-400'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-stone-400">Start Time (IST)</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-stone-400">End Time (IST)</label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              />
            </div>
          </div>

          {/* Additional Add-Ons: event services (lighting, chairs, flowers, smart board) + veg lunch & hi-tea */}
          <div className="rounded-2xl border border-white/10 bg-[#101112] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-amber-400" />
                <div>
                  <div className="text-sm font-semibold text-stone-100">Additional Add-Ons (Optional)</div>
                  <div className="text-[11px] text-stone-400">
                    Lighting, special chairs, flowers, a smart board, pure veg lunch &amp; hi-tea for your event
                  </div>
                </div>
              </div>
              {addonsTotalInr > 0 && (
                <span className="rounded-full bg-amber-500/20 px-3 py-1 font-mono text-xs font-bold text-amber-300">
                  Add-Ons: ₹{addonsTotalInr}/session
                </span>
              )}
            </div>

            <div className="inline-flex rounded-xl border border-white/10 bg-[#171819] p-1">
              <button
                type="button"
                onClick={() => setAddonTab('shamiana')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  addonTab === 'shamiana'
                    ? 'bg-amber-500 text-charcoal-950'
                    : 'text-stone-300 hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Event Services ({shamianaItems.length})
              </button>
              <button
                type="button"
                onClick={() => setAddonTab('food')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  addonTab === 'food'
                    ? 'bg-emerald-500 text-charcoal-950'
                    : 'text-stone-300 hover:text-white'
                }`}
              >
                <UtensilsCrossed className="h-3.5 w-3.5" />
                Veg Lunch &amp; Hi-Tea ({foodMenu.length})
              </button>
            </div>

            <div className="grid max-h-72 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {addonTab === 'shamiana'
                ? shamianaItems.map((item) => {
                    const qty = shamianaQty[item.id] ?? 0;
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border p-3 ${
                          qty > 0
                            ? 'border-amber-500/50 bg-amber-500/10'
                            : 'border-white/10 bg-[#171819]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-stone-100">{item.name}</div>
                          <div className="text-[11px] text-amber-300 font-mono">
                            ₹{item.price_inr} <span className="text-stone-400">({item.unit_label})</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setShamianaQty((p) => ({ ...p, [item.id]: Math.max(0, (p[item.id] ?? 0) - 1) }))
                            }
                            className="h-7 w-7 rounded-lg border border-white/15 bg-white/5 text-xs hover:bg-white/10"
                          >
                            -
                          </button>
                          <span className="w-5 text-center font-mono text-xs">{qty}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setShamianaQty((p) => ({
                                ...p,
                                [item.id]: Math.min(item.max_quantity, (p[item.id] ?? 0) + 1),
                              }))
                            }
                            className="h-7 w-7 rounded-lg border border-white/15 bg-white/5 text-xs hover:bg-white/10"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })
                : foodMenu.map((item) => {
                    const qty = foodQty[item.id] ?? 0;
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border p-3 ${
                          qty > 0
                            ? 'border-emerald-500/50 bg-emerald-500/10'
                            : 'border-white/10 bg-[#171819]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-stone-100">{item.name}</div>
                          <div className="text-[11px] text-emerald-300 font-mono">
                            ₹{item.price_inr} <span className="text-stone-400">({item.daily_remaining} left)</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setFoodQty((p) => ({ ...p, [item.id]: Math.max(0, (p[item.id] ?? 0) - 1) }))
                            }
                            className="h-7 w-7 rounded-lg border border-white/15 bg-white/5 text-xs hover:bg-white/10"
                          >
                            -
                          </button>
                          <span className="w-5 text-center font-mono text-xs">{qty}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setFoodQty((p) => ({
                                ...p,
                                [item.id]: Math.min(item.daily_remaining, (p[item.id] ?? 0) + 1),
                              }))
                            }
                            className="h-7 w-7 rounded-lg border border-white/15 bg-white/5 text-xs hover:bg-white/10"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
            </div>

            {foodTotalInr > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3 text-xs">
                <label className="flex items-center gap-1.5 text-stone-300">
                  <Clock className="h-3.5 w-3.5 text-emerald-400" /> Preferred Lunch / Hi-Tea Serving Time (IST):
                </label>
                <input
                  type="time"
                  value={servingTime}
                  onChange={(e) => setServingTime(e.target.value)}
                  className="rounded-lg border border-white/10 bg-[#171819] px-2.5 py-1 text-xs text-stone-100"
                />
              </div>
            )}
          </div>

          <div>
            <label className="text-xs font-medium text-stone-400">Custom Requirements / Pricing Notes</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleCheckConflicts}
              disabled={checking}
              className="rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-stone-200 hover:bg-white/10"
            >
              {checking ? 'Checking Dates...' : 'Check Per-Date Availability'}
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-xl bg-amber-500 px-5 py-3 text-sm font-semibold text-charcoal-950 shadow-cta hover:bg-amber-400 transition"
            >
              {submitting ? 'Submitting...' : 'Submit for Admin Quotation & Approval'}
            </button>
          </div>
        </form>

        {/* Per-Date Conflict Checker Panel */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-6">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-stone-100">
              <CalendarCheck className="h-5 w-5 text-sky-400" />
              Recurring Schedule Conflict Preview
            </h2>
            <p className="mt-1 text-xs text-stone-400">
              Every occurrence date is validated against the 48-seat room calendar and admin blackouts before submission.
            </p>

            {!report ? (
              <div className="mt-6 rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-stone-400">
                Click <strong>Check Per-Date Availability</strong> to inspect each date in your schedule.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-emerald-300">{report.availableOccurrences} clear</span>
                  <span className="text-rose-300">{report.conflictingOccurrences} conflict(s)</span>
                </div>

                {report.conflictingOccurrences > 0 && (
                  <label className="flex items-center gap-2 rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-200">
                    <input
                      type="checkbox"
                      checked={skipConflicts}
                      onChange={(e) => setSkipConflicts(e.target.checked)}
                    />
                    Skip conflicting dates and submit only available sessions
                  </label>
                )}

                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {report.occurrences.map((occ) => (
                    <div
                      key={occ.date}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                        occ.available
                          ? 'border-emerald-500/25 bg-emerald-500/5 text-emerald-200'
                          : 'border-rose-500/25 bg-rose-500/5 text-rose-200'
                      }`}
                    >
                      <span className="font-mono">{occ.date}</span>
                      <span>{occ.available ? `${occ.availableSeats} seats open` : occ.conflictReason}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
