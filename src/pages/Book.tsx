import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { ApiError, api, useAuth } from '../lib/auth';
import { ADMIN_PHONE, ADMIN_TEL, CANCELLATION_POLICY, DURATIONS, inr, nextWeekday } from '../lib/data';
import { live, useStore } from '../lib/store';
import {
  Booking,
  Method,
  PaymentCancelled,
  bookingSeatCodes,
  calendarFile,
  latestPaidPayment,
  pay,
  paymentMethodLabel,
  paymentStatusLabel,
  receiptText,
  uid,
} from '../lib/pay';
import { resetTaken, seatIndex, setTaken } from '../scene/layouts';

interface Seat {
  id: number;
  seatCode: string;
  rowLabel: string;
  colNumber: number;
  status: string;
}
interface Availability {
  seats: Seat[];
  pricing: { unitSeatPriceInr: number };
  availableCount?: number;
  occupiedCount?: number;
  isFullRoomBlocked: boolean;
  blockReason: string | null;
  pendingHoldSeats?: number;
  pendingHoldNotice?: string | null;
}
interface FoodItem {
  id: string;
  name: string;
  category: string;
  description: string;
  price_inr: number;
  is_vegetarian: boolean;
  daily_remaining: number;
  is_available: boolean;
}
type MealKey = 'lunch' | 'hitea';
type Stage = 'pick' | 'food' | 'review' | 'hold' | 'paying' | 'paid';

const STARTS = Array.from({ length: 15 }, (_, i) => `${String(7 + i).padStart(2, '0')}:00`);
const endOf = (start: string, hours: number) => {
  const m = Math.min(22 * 60, Number(start.slice(0, 2)) * 60 + hours * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const durationTypeFor = (minutes: number) =>
  minutes <= 60 ? '1h' : minutes <= 120 ? '2h' : minutes <= 180 ? '3h' : minutes <= 300 ? 'half_day' : 'full_day';
const iso = (d: string, t: string) => `${d}T${t}:00+05:30`;
const ampm = (t: string) => {
  const h = Number(t.slice(0, 2));
  const m = Number(t.slice(3, 5) || 0);
  return m ? `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` : `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
};
const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5) || 0);
const fromMinutes = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function buildServingSlots(start: string, end: string): string[] {
  const s = toMinutes(start);
  const e = toMinutes(end);
  const last = Math.max(s, e - 30);
  const slots: string[] = [];
  for (let m = s; m <= last; m += 30) slots.push(fromMinutes(m));
  return slots;
}

function nearestSlot(slots: string[], targetMin: number): string {
  if (slots.length === 0) return '12:00';
  return slots.reduce((best, cur) =>
    Math.abs(toMinutes(cur) - targetMin) < Math.abs(toMinutes(best) - targetMin) ? cur : best,
  );
}

function durationText(key: string, hours: number): string {
  if (key === 'half_day' && hours === 5) return '5 hours (Half day)';
  if (key === 'full_day' && hours === 10) return '10 hours (Full day)';
  const rounded = Math.round(hours * 2) / 2;
  return `${rounded} ${rounded === 1 ? 'hour' : 'hours'}`;
}

export function Book() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const user = useAuth((s) => s.user);
  const authReady = useAuth((s) => s.ready);
  const loc = useLocation();
  const selected = useStore((s) => s.selected);
  const toggleSeat = useStore((s) => s.toggle);
  const durKey = useStore((s) => s.durKey);
  const setDur = useStore((s) => s.setDur);

  const initialDuration = DURATIONS.find((d) => d.key === params.get('dur')) ?? DURATIONS.find((d) => d.key === durKey) ?? DURATIONS[1];
  const initialStart = STARTS.includes(params.get('start') ?? '') ? params.get('start')! : '10:00';
  const [date, setDate] = useState(params.get('date') || nextWeekday().value);
  const [start, setStart] = useState(initialStart);
  const [endTime, setEndTime] = useState(() => {
    const requestedEnd = params.get('end');
    const defaultEnd = endOf(initialStart, initialDuration.hours);
    return requestedEnd && /^\d{2}:\d{2}$/.test(requestedEnd) && toMinutes(requestedEnd) > toMinutes(initialStart) && toMinutes(requestedEnd) <= Math.min(22 * 60, toMinutes(initialStart) + 12 * 60)
      ? requestedEnd
      : defaultEnd;
  });
  const [avail, setAvail] = useState<Availability | null>(null);
  const [checking, setChecking] = useState(true);
  const [stage, setStage] = useState<Stage>('pick');
  const [booking, setBooking] = useState<Booking | null>(null);
  const [paidSeats, setPaidSeats] = useState('');
  const [paidMethod, setPaidMethod] = useState<Method>('upi');
  const [qrUrl, setQrUrl] = useState('');
  const [method, setMethod] = useState<Method>('upi');
  const [open, setOpen] = useState(() => !window.matchMedia('(max-width: 899px)').matches);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(0);

  // Optional meal add-ons (Veg lunch + Hi-tea)
  const [menu, setMenu] = useState<FoodItem[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [mealQty, setMealQty] = useState<Record<MealKey, number>>({ lunch: 0, hitea: 0 });
  const [mealTime, setMealTime] = useState<Record<MealKey, string>>({ lunch: '13:00', hitea: '16:30' });

  const idKey = useRef(uid());
  const seatIds = useRef<Map<number, number>>(new Map()); // desk index to server seat id

  const activeStart = STARTS.includes(start) ? start : STARTS[0];
  const maxEndMinutes = Math.min(22 * 60, toMinutes(activeStart) + 12 * 60);
  const endOptions = useMemo(() => Array.from({ length: Math.max(0, Math.floor((maxEndMinutes - toMinutes(activeStart)) / 30) - 1) }, (_, i) => fromMinutes(toMinutes(activeStart) + (i + 2) * 30)), [activeStart, maxEndMinutes]);
  const end = endOptions.includes(endTime) ? endTime : endOptions[endOptions.length - 1];
  const durationMinutes = toMinutes(end) - toMinutes(activeStart);
  const durationHours = durationMinutes / 60;
  const activeDurKey = durationTypeFor(durationMinutes);
  const dur = DURATIONS.find((d) => d.key === activeDurKey) ?? DURATIONS[1];
  const unit = avail?.pricing.unitSeatPriceInr ?? dur.price;
  const n = selected.length;
  const seatSubtotal = n * unit;

  const slots = useMemo(() => buildServingSlots(activeStart, end), [activeStart, end]);

  useEffect(() => {
    if (end !== endTime) setEndTime(end);
  }, [end, endTime]);

  useEffect(() => {
    if (durKey !== activeDurKey) setDur(activeDurKey);
  }, [activeDurKey, durKey, setDur]);

  // Keep serving times inside the selected booking window.
  useEffect(() => {
    setMealTime((prev) => ({
      lunch: slots.includes(prev.lunch) ? prev.lunch : nearestSlot(slots, 13 * 60),
      hitea: slots.includes(prev.hitea) ? prev.hitea : nearestSlot(slots, 16 * 60 + 30),
    }));
  }, [slots]);

  const setPhase = (p: typeof live.fx.phase) => {
    live.fx.phase = p;
    live.fx.t0 = performance.now();
  };

  // Scroll the panel back to top whenever the user moves between stages.
  useEffect(() => {
    document.querySelector('.login .card')?.scrollTo({ top: 0 });
  }, [stage]);

  // Booking needs an account: send people to log in, then bring them straight back here.
  useEffect(() => {
    if (authReady && !user) nav(`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`, { replace: true });
  }, [authReady, user, nav, loc.pathname, loc.search]);

  // Page setup: camera looks down on the whole room, panel sits opposite.
  useEffect(() => {
    const d = params.get('dur');
    if (d && DURATIONS.some((x) => x.key === d)) setDur(d);
    window.scrollTo(0, 0);
    window.dispatchEvent(new Event('resize'));
    live.page = 'book';
    live.chapter = 2;
    live.shiftX = 0.2;
    live.shiftY = 0.2;
    live.zoom = 1.5;
    return () => {
      live.page = 'home';
      live.shiftX = 0;
      live.shiftY = 0;
      live.zoom = 1;
      live.fx.phase = 'idle';
      resetTaken();
      useStore.getState().clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load menu once authenticated so Veg lunch and Hi-tea show real prices and stock.
  useEffect(() => {
    if (!user) return;
    setMenuLoading(true);
    api<{ items: FoodItem[] }>('/food/menu')
      .then((r) => setMenu(r.items ?? []))
      .catch(() => setMenu([]))
      .finally(() => setMenuLoading(false));
  }, [user]);

  const mealOptions = useMemo(() => {
    const lunch =
      menu.find((f) => f.name.toLowerCase().includes('veg lunch')) ??
      menu.find((f) => f.is_vegetarian && ['meal', 'meals'].includes(f.category.toLowerCase())) ??
      menu.find((f) => f.is_vegetarian && f.name.toLowerCase().includes('sambar')) ??
      null;
    const hitea =
      menu.find((f) => f.name.toLowerCase().includes('hi-tea') || f.name.toLowerCase().includes('hi tea')) ??
      null;
    return { lunch, hitea };
  }, [menu]);

  const selectedMeals = useMemo(() => {
    const list: { key: MealKey; label: string; item: FoodItem; qty: number; servingTime: string; lineTotal: number }[] = [];
    if (mealOptions.lunch && mealQty.lunch > 0) {
      list.push({
        key: 'lunch',
        label: 'Veg lunch',
        item: mealOptions.lunch,
        qty: mealQty.lunch,
        servingTime: mealTime.lunch,
        lineTotal: mealOptions.lunch.price_inr * mealQty.lunch,
      });
    }
    if (mealOptions.hitea && mealQty.hitea > 0) {
      list.push({
        key: 'hitea',
        label: 'Hi-tea',
        item: mealOptions.hitea,
        qty: mealQty.hitea,
        servingTime: mealTime.hitea,
        lineTotal: mealOptions.hitea.price_inr * mealQty.hitea,
      });
    }
    return list;
  }, [mealOptions, mealQty, mealTime]);

  const foodSubtotal = selectedMeals.reduce((sum, m) => sum + m.lineTotal, 0);
  const foodCount = selectedMeals.reduce((sum, m) => sum + m.qty, 0);
  const reviewTotal = seatSubtotal + foodSubtotal;

  // Keep the link shareable.
  useEffect(() => {
    if (user) setParams({ date, start: activeStart, end, dur: activeDurKey }, { replace: true });
  }, [date, activeStart, end, activeDurKey, setParams, user]);

  // Availability: the room scans while it loads, then desks go grey where taken.
  const seq = useRef(0);
  const load = useCallback(async () => {
    const my = ++seq.current;
    setChecking(true);
    setErr('');
    setPhase('loading');
    try {
      const q = `startAt=${encodeURIComponent(iso(date, activeStart))}&endAt=${encodeURIComponent(iso(date, end))}&durationType=${activeDurKey}`;
      const [res] = await Promise.all([api<Availability>(`/room/availability?${q}`), new Promise((r) => setTimeout(r, live.reduced ? 0 : 900))]);
      if (my !== seq.current) return;
      const map = new Map<number, number>();
      const taken: number[] = [];
      for (const s of res.seats) {
        const i = seatIndex(s.rowLabel, s.colNumber);
        map.set(i, s.id);
        if (s.status !== 'available') taken.push(i);
      }
      seatIds.current = map;
      setTaken(taken);
      setAvail(res);
      const st = useStore.getState();
      const keep = st.selected.filter((i) => !taken.includes(i));
      if (keep.length !== st.selected.length) useStore.setState({ selected: keep });
      if (res.isFullRoomBlocked) setErr(res.blockReason ?? 'The room is closed for this time.');
      else if (res.availableCount === 0) setErr(res.pendingHoldNotice ?? 'All 48 seats are already booked for this time.');
    } catch (e) {
      if (my === seq.current) setErr(e instanceof Error ? e.message : "Couldn't check the room. Try again.");
    } finally {
      if (my === seq.current) {
        setChecking(false);
        if (live.fx.phase === 'loading') setPhase('idle');
      }
    }
  }, [date, activeStart, end, activeDurKey]);

  useEffect(() => {
    if (stage === 'pick' && user) void load();
  }, [load, stage, user]);

  // Hold countdown.
  useEffect(() => {
    if (stage !== 'hold' || !booking?.hold_expires_at) return;
    const tick = () => {
      const s = Math.max(0, Math.round((new Date(booking.hold_expires_at!).getTime() - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        setStage('pick');
        setBooking(null);
        setPhase('idle');
        setErr('Your hold ran out. Pick your desks again.');
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [stage, booking]);

  const selectedSeatCodes = useMemo(() => {
    return [...selected]
      .sort((a, b) => a - b)
      .map((i) => {
        const found = avail?.seats.find((s) => seatIndex(s.rowLabel, s.colNumber) === i)?.seatCode;
        if (found) return found;
        return `${'ABCDEFGH'[Math.floor(i / 6)]}${(i % 6) + 1}`;
      });
  }, [selected, avail]);
  const seatsByIndex = useMemo(
    () => new Map((avail?.seats ?? []).map((seat) => [seatIndex(seat.rowLabel, seat.colNumber), seat])),
    [avail],
  );

  const updateMealQty = (key: MealKey, nextQty: number, max: number) => {
    const clamped = Math.max(0, Math.min(max, nextQty));
    setMealQty((prev) => {
      if (prev[key] === 0 && clamped > 0) {
        const defaultTime = nearestSlot(slots, key === 'lunch' ? 13 * 60 : 16 * 60 + 30);
        setMealTime((t) => ({ ...t, [key]: slots.includes(t[key]) ? t[key] : defaultTime }));
      }
      return { ...prev, [key]: clamped };
    });
  };

  const skipMeals = () => {
    setMealQty({ lunch: 0, hitea: 0 });
    setErr('');
    setStage('review');
  };

  const continueFromPick = () => {
    setErr('');
    if (n === 0) return setErr('Tap at least one desk in the room.');
    if (avail?.isFullRoomBlocked) return setErr(avail.blockReason ?? 'The room is closed for this time.');
    setStage('food');
  };

  const settlePayment = async (targetBooking: Booking, decline = false) => {
    setStage('paying');
    setPhase('paying');
    try {
      const done = await pay(targetBooking, method, idKey.current, decline);
      const seatCodeStr = bookingSeatCodes(done, selectedSeatCodes.join(', '));
      setPaidSeats(seatCodeStr);
      setPaidMethod(method);
      const passCode = done.qr_pass_code ?? `PASS-${done.booking_code}`;
      const qr = await QRCode.toDataURL(passCode, { margin: 1, width: 260 }).catch(() => '');
      setQrUrl(qr);
      setBooking(done);
      setStage('paid');
      setPhase('paid');
    } catch (e) {
      setStage('hold');
      if (e instanceof PaymentCancelled) {
        setPhase('hold');
        return;
      }
      setPhase('failed');
      live.shake = 1;
      setTimeout(() => live.fx.phase === 'failed' && setPhase('hold'), 1600);
      idKey.current = uid();
      setErr(e instanceof Error ? e.message : 'Payment failed. Try again.');
    }
  };

  const reserveAndPay = async (decline = false) => {
    setErr('');
    if (n === 0) return setErr('Tap at least one desk in the room.');
    const ids = selected.map((i) => seatIds.current.get(i)).filter((x): x is number => x !== undefined);
    if (ids.length === 0) return setErr('Could not match your selected desks. Try again.');
    setBusy(true);
    try {
      const foodOrder =
        selectedMeals.length > 0
          ? {
              servingTime: iso(date, selectedMeals[0].servingTime),
              notes: selectedMeals.map((m) => `${m.label} × ${m.qty} (${ampm(m.servingTime)})`).join(' · '),
              items: selectedMeals.map((m) => ({ foodItemId: m.item.id, quantity: m.qty })),
            }
          : undefined;
      const b = await api<Booking>('/bookings/individual', {
        startAt: iso(date, activeStart),
        endAt: iso(date, end),
        durationType: activeDurKey,
        seatIds: ids,
        purpose: 'Focus work',
        ...(foodOrder ? { foodOrder } : {}),
      });
      setBooking(b);
      setBusy(false);
      await settlePayment(b, decline);
    } catch (e) {
      setBusy(false);
      // Refresh first so a seat won by another customer is removed from this selection.
      // load() clears the current message, so surface the conflict after it completes.
      await load();
      if (e instanceof ApiError && e.status === 409) {
        setErr(
          /try again|another seat/i.test(e.message)
            ? e.message
            : `${e.message} Please choose another seat or try again.`
        );
      } else {
        setErr(e instanceof Error ? e.message : 'Booking failed. Try again.');
      }
    }
  };

  const release = async () => {
    if (booking) await api(`/bookings/${booking.id}/cancel`, { reason: 'Changed seats' }).catch(() => undefined);
    setBooking(null);
    idKey.current = uid();
    setStage('pick');
    setPhase('idle');
  };

  const downloadIcs = () => {
    if (!booking) return;
    const blob = new Blob([calendarFile(booking, paidSeats)], { type: 'text/calendar' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `localhost-${booking.booking_code}.ics`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const downloadReceipt = () => {
    if (!booking) return;
    const blob = new Blob([receiptText(booking, paidSeats, durationText(dur.key, durationHours))], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `localhost-receipt-${booking.booking_code}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const today = useMemo(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()), []);
  const dayLabel = new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const fullDayLabel = new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const payable = booking
    ? booking.deposit_required_inr > 0 && booking.payment_status !== 'deposit_paid'
      ? booking.deposit_required_inr
      : booking.total_price_inr
    : 0;

  if (!authReady || !user) return null;

  const showStepper = stage === 'pick' || stage === 'food' || stage === 'review';
  const paidPayment = booking ? latestPaidPayment(booking) : null;
  const bookingSeatCharge = booking ? booking.room_subtotal_inr ?? booking.total_price_inr - (booking.food_subtotal_inr ?? 0) : seatSubtotal;
  const bookingFoodCharge = booking ? booking.food_subtotal_inr ?? 0 : foodSubtotal;

  return (
    <main className="login book">
      <section className="card" aria-labelledby="b-h">
        {showStepper && (
          <nav className="steps" aria-label="Booking steps">
            <button
              type="button"
              className={`step-pill ${stage === 'pick' ? 'on' : 'done'}`}
              aria-current={stage === 'pick' ? 'step' : undefined}
              onClick={() => {
                setErr('');
                setStage('pick');
              }}
            >
              1. Desks
            </button>
            <button
              type="button"
              className={`step-pill ${stage === 'food' ? 'on' : stage === 'review' ? 'done' : ''}`}
              aria-current={stage === 'food' ? 'step' : undefined}
              disabled={n === 0}
              onClick={() => {
                if (n > 0) {
                  setErr('');
                  setStage('food');
                }
              }}
            >
              2. Meals
            </button>
            <button
              type="button"
              className={`step-pill ${stage === 'review' ? 'on' : ''}`}
              aria-current={stage === 'review' ? 'step' : undefined}
              disabled={n === 0}
              onClick={() => {
                if (n > 0) {
                  setErr('');
                  setStage('review');
                }
              }}
            >
              3. Review
            </button>
          </nav>
        )}

        {stage === 'pick' && (
          <>
            <h1 id="b-h">Pick your desks.</h1>
            <p className="sub" aria-live="polite">
              {checking ? 'Checking the room…' : 'Tap desks in the room. Dark ones are taken.'}
            </p>
            <button type="button" className="set-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
              <span>
                {dayLabel} · {ampm(activeStart)}–{ampm(end)}
              </span>
              <span aria-hidden>{open ? 'Hide' : 'Change'}</span>
            </button>
            <div className={`fields ${open ? 'open' : ''}`}>
              <div className="two booking-times">
                <div>
                  <label htmlFor="bd">Day</label>
                  <div className="field">
                    <input id="bd" type="date" min={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
                  </div>
                </div>
                <div>
                  <label htmlFor="bs">Start</label>
                  <div className="field">
                    <select id="bs" value={activeStart} onChange={(e) => setStart(e.target.value)}>
                      {STARTS.map((t) => (
                        <option key={t} value={t}>
                          {ampm(t)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="be">End</label>
                  <div className="field">
                    <select id="be" value={end} onChange={(e) => setEndTime(e.target.value)}>
                      {endOptions.map((t) => <option key={t} value={t}>{ampm(t)}</option>)}
                    </select>
                  </div>
                </div>
              </div>
              <p className="time-help">Seats are checked for the full time range. Choose between 1 and 12 hours.</p>
              <label>How long</label>
              <div className="seg five" role="radiogroup" aria-label="How long">
                {DURATIONS.map((d) => (
                  <button key={d.key} type="button" role="radio" aria-checked={d.key === activeDurKey && durationHours === d.hours} className={d.key === activeDurKey && durationHours === d.hours ? 'on' : ''} onClick={() => { setDur(d.key); setEndTime(endOf(activeStart, d.hours)); }}>
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
            <section className="seat-map" aria-labelledby="seat-map-title">
              <div className="seat-map-head">
                <div>
                  <h2 id="seat-map-title">Choose from the seat map</h2>
                  <p>Select a desk here or in the room. Scroll inside for the last rows.</p>
                </div>
                <div className="seat-map-legend" aria-label="Seat status">
                  <span><i className="available" />Available</span>
                  <span><i className="chosen" />Selected</span>
                  <span><i className="taken" />Taken</span>
                </div>
              </div>
              <div className="seat-map-scroll" role="group" aria-label="Seats A1 to H6">
                {Array.from({ length: 8 }, (_, rowIndex) => {
                  const rowLabel = 'ABCDEFGH'[rowIndex];
                  const renderSeat = (column: number) => {
                    const index = seatIndex(rowLabel, column);
                    const seat = seatsByIndex.get(index);
                    const isSelected = selected.includes(index);
                    const isTaken = !!seat && seat.status !== 'available';
                    const statusText = isSelected ? 'selected' : isTaken ? 'taken' : checking ? 'checking availability' : 'available';
                    return (
                      <button
                        key={`${rowLabel}${column}`}
                        type="button"
                        className={`seat-map-seat${isSelected ? ' selected' : ''}${isTaken ? ' taken' : ''}`}
                        aria-label={`Desk ${seat?.seatCode ?? `${rowLabel}${column}`}, ${statusText}`}
                        aria-pressed={isSelected}
                        disabled={checking || !seat || isTaken || !!avail?.isFullRoomBlocked}
                        onClick={() => toggleSeat(index)}
                      >
                        {seat?.seatCode ?? `${rowLabel}${column}`}
                      </button>
                    );
                  };
                  return (
                    <div className="seat-map-row" key={rowLabel}>
                      <span className="seat-map-row-label" aria-hidden>{rowLabel}</span>
                      <div className="seat-map-side">{[1, 2, 3].map(renderSeat)}</div>
                      <span className="seat-map-aisle" aria-hidden />
                      <div className="seat-map-side">{[4, 5, 6].map(renderSeat)}</div>
                    </div>
                  );
                })}
              </div>
            </section>
            <div className="sum">
              <span>
                {n > 0 ? (
                  <>
                    <strong className="num">{selectedSeatCodes.join(', ')}</strong> · {dayLabel}, {ampm(activeStart)} to {ampm(end)}
                  </>
                ) : (
                  <>
                    <strong className="num">0</strong> desks · {dayLabel}, {ampm(activeStart)} to {ampm(end)}
                  </>
                )}
              </span>
              <strong className="num">{inr(seatSubtotal)}</strong>
            </div>
            {!avail?.isFullRoomBlocked && (avail?.availableCount ?? 48) > 0 && avail?.pendingHoldNotice && (
              <p className="note" role="status" style={{ marginTop: 10 }}>
                {avail.pendingHoldNotice}
              </p>
            )}
            <p className="err" role="alert">
              {err}
            </p>
            <button className="btn btn-amber btn-lg wide" disabled={busy || checking || n === 0 || !!avail?.isFullRoomBlocked || avail?.availableCount === 0} onClick={continueFromPick}>
              {n === 0 ? 'Tap a desk to start' : `Continue · ${inr(seatSubtotal)}`}
            </button>
          </>
        )}

        {stage === 'food' && (
          <>
            <h1 id="b-h">Add meals?</h1>
            <p className="sub">Optional pure-veg add-ons served to your desk. Skip if you only need the seat.</p>

            {menuLoading && <p className="sub">Loading menu…</p>}

            <ul className="list" style={{ marginBottom: 14 }}>
              {(
                [
                  { key: 'lunch' as MealKey, title: 'Veg lunch', item: mealOptions.lunch },
                  { key: 'hitea' as MealKey, title: 'Hi-tea', item: mealOptions.hitea },
                ] as const
              ).map(({ key, title, item }) => {
                const qty = mealQty[key];
                const unavailable = !item || !item.is_available || item.daily_remaining <= 0;
                const max = item ? Math.min(20, item.daily_remaining) : 0;
                return (
                  <li key={key} className="item meal-card" style={unavailable ? { opacity: 0.6 } : undefined}>
                    <div className="top">
                      <div>
                        <h3>{title}</h3>
                        {item && item.name.toLowerCase() !== title.toLowerCase() && (
                          <span className="fine-d" style={{ margin: 0, display: 'block' }}>
                            {item.name}
                          </span>
                        )}
                      </div>
                      <strong className="num">{item ? inr(item.price_inr) : '—'}</strong>
                    </div>
                    <p>{item?.description ?? 'Freshly prepared pure-veg option from our kitchen.'}</p>
                    <div className="acts">
                      <span className="pill ok">Veg</span>
                      {item && !unavailable && item.daily_remaining <= 10 && <span className="pill wait">{item.daily_remaining} left today</span>}
                      {unavailable && <span className="pill dim">Unavailable today</span>}
                      <span style={{ flex: 1 }} />
                      {!unavailable && (
                        <div className="step" role="group" aria-label={`${title} quantity`}>
                          <button type="button" aria-label={`Less ${title}`} disabled={qty <= 0} onClick={() => updateMealQty(key, qty - 1, max)}>
                            −
                          </button>
                          <output aria-live="polite">{qty}</output>
                          <button type="button" aria-label={`More ${title}`} disabled={qty >= max} onClick={() => updateMealQty(key, qty + 1, max)}>
                            +
                          </button>
                        </div>
                      )}
                    </div>
                    {qty > 0 && (
                      <div className="meal-time">
                        <label htmlFor={`mt-${key}`}>Serving time</label>
                        <div className="field">
                          <select
                            id={`mt-${key}`}
                            value={mealTime[key]}
                            onChange={(e) => setMealTime((t) => ({ ...t, [key]: e.target.value }))}
                          >
                            {slots.map((s) => (
                              <option key={s} value={s}>
                                {ampm(s)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="sum">
              <span>
                Desks ({inr(seatSubtotal)}){foodCount > 0 ? ` + Meals (${inr(foodSubtotal)})` : ''}
              </span>
              <strong className="num">{inr(reviewTotal)}</strong>
            </div>

            <p className="err" role="alert">
              {err}
            </p>
            <button
              type="button"
              className="btn btn-amber btn-lg wide"
              onClick={() => {
                setErr('');
                setStage('review');
              }}
            >
              {foodCount > 0 ? `Review booking · ${inr(reviewTotal)}` : 'Skip & review booking'}
            </button>
            <div className="row split">
              <button
                type="button"
                className="linkish"
                onClick={() => {
                  setErr('');
                  setStage('pick');
                }}
              >
                ← Change desks
              </button>
              {foodCount > 0 && (
                <button type="button" className="linkish" onClick={skipMeals}>
                  Skip meals
                </button>
              )}
            </div>
          </>
        )}

        {stage === 'review' && (
          <>
            <h1 id="b-h">Review booking.</h1>
            <p className="sub">Confirm your slot, seat, and pricing before you reserve &amp; pay.</p>

            <div className="review-box">
              <div className="review-row">
                <span>Date</span>
                <strong>{fullDayLabel}</strong>
              </div>
              <div className="review-row">
                <span>Start &amp; end time</span>
                <strong className="num">
                  {ampm(activeStart)} – {ampm(end)} IST
                </strong>
              </div>
              <div className="review-row">
                <span>Duration</span>
                <strong>{durationText(dur.key, durationHours)}</strong>
              </div>
              <div className="review-row">
                <span>
                  Selected {n === 1 ? 'seat' : 'seats'}{' '}
                  <button type="button" className="linkish inline-edit" onClick={() => setStage('pick')}>
                    Edit
                  </button>
                </span>
                <strong className="num">{selectedSeatCodes.join(', ')}</strong>
              </div>

              <div className="review-sep" />

              <div className="review-row">
                <span>
                  Seat charges ({n} × {inr(unit)})
                </span>
                <strong className="num">{inr(seatSubtotal)}</strong>
              </div>

              {selectedMeals.length > 0 ? (
                <>
                  {selectedMeals.map((m) => (
                    <div key={m.key} className="review-row">
                      <span>
                        {m.label} × {m.qty} ({ampm(m.servingTime)})
                      </span>
                      <strong className="num">{inr(m.lineTotal)}</strong>
                    </div>
                  ))}
                  <div className="review-row">
                    <span>
                      Food charges{' '}
                      <button type="button" className="linkish inline-edit" onClick={() => setStage('food')}>
                        Edit
                      </button>
                    </span>
                    <strong className="num">{inr(foodSubtotal)}</strong>
                  </div>
                </>
              ) : (
                <div className="review-row muted-row">
                  <span>
                    Meals{' '}
                    <button type="button" className="linkish inline-edit" onClick={() => setStage('food')}>
                      Add
                    </button>
                  </span>
                  <span>Skipped</span>
                </div>
              )}

              <div className="review-sep" />

              <div className="review-row review-total">
                <span>Total payable amount</span>
                <strong className="num">{inr(reviewTotal)}</strong>
              </div>
            </div>

            <div className="policy-box">
              <strong>Cancellation policy</strong>
              <p>{CANCELLATION_POLICY}</p>
            </div>

            <label>Pay with</label>
            <div className="seg three" role="radiogroup" aria-label="Pay with">
              {(
                [
                  ['upi', 'UPI'],
                  ['card', 'Card'],
                  ['netbanking', 'Netbanking'],
                ] as [Method, string][]
              ).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={method === k} className={method === k ? 'on' : ''} disabled={busy} onClick={() => setMethod(k)}>
                  {l}
                </button>
              ))}
            </div>

            <p className="err" role="alert">
              {err}
            </p>
            <button type="button" className="btn btn-amber btn-lg wide" disabled={busy} onClick={() => reserveAndPay(false)}>
              {busy ? 'Locking seats & opening payment…' : `Reserve & Pay · ${inr(reviewTotal)}`}
            </button>
            <div className="row split">
              <button type="button" className="linkish" disabled={busy} onClick={() => setStage('food')}>
                ← Back to meals
              </button>
              {import.meta.env.DEV && (
                <button type="button" className="linkish" disabled={busy} onClick={() => reserveAndPay(true)}>
                  Test a decline
                </button>
              )}
            </div>
          </>
        )}

        {(stage === 'hold' || stage === 'paying') && booking && (
          <>
            <h1 id="b-h">{stage === 'paying' ? 'Paying…' : 'Desks held.'}</h1>
            <p className="sub">
              {dayLabel}, {ampm(activeStart)} to {ampm(end)} · {selectedSeatCodes.join(', ') || `${booking.seat_count} ${booking.seat_count === 1 ? 'desk' : 'desks'}`}
            </p>
            <div className="hold" aria-live="off">
              <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden>
                <circle cx="22" cy="22" r="19" fill="none" stroke="#e6d9c2" strokeWidth="4" />
                <circle
                  cx="22"
                  cy="22"
                  r="19"
                  fill="none"
                  stroke="#0d0b09"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray="119.4"
                  strokeDashoffset={119.4 * (1 - Math.min(1, left / 900))}
                  transform="rotate(-90 22 22)"
                  style={{ transition: 'stroke-dashoffset 1s linear' }}
                />
              </svg>
              <span>
                Held for <strong className="num">{mmss(left)}</strong>
              </span>
            </div>
            <div className="review-box" style={{ marginTop: 10 }}>
              <div className="review-row">
                <span>Seat charges</span>
                <strong className="num">{inr(bookingSeatCharge)}</strong>
              </div>
              {bookingFoodCharge > 0 && (
                <div className="review-row">
                  <span>Food charges</span>
                  <strong className="num">{inr(bookingFoodCharge)}</strong>
                </div>
              )}
              <div className="review-row review-total">
                <span>Total payable</span>
                <strong className="num">{inr(payable)}</strong>
              </div>
            </div>
            <label>Pay with</label>
            <div className="seg three" role="radiogroup" aria-label="Pay with">
              {(
                [
                  ['upi', 'UPI'],
                  ['card', 'Card'],
                  ['netbanking', 'Netbanking'],
                ] as [Method, string][]
              ).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={method === k} className={method === k ? 'on' : ''} disabled={stage === 'paying'} onClick={() => setMethod(k)}>
                  {l}
                </button>
              ))}
            </div>
            <p className="err" role="alert">
              {err}
            </p>
            <button className="btn btn-amber btn-lg wide" disabled={stage === 'paying'} onClick={() => settlePayment(booking)}>
              {stage === 'paying' ? 'Confirming payment…' : `Reserve & Pay · ${inr(payable)}`}
            </button>
            {booking.deposit_required_inr > 0 && booking.payment_status !== 'deposit_paid' && <p className="fine-d">Deposit now. The rest is due before you start.</p>}
            {stage === 'hold' && (
              <div className="row split">
                <button type="button" className="linkish" onClick={release}>
                  Release hold &amp; edit
                </button>
                {import.meta.env.DEV && (
                  <button type="button" className="linkish" onClick={() => settlePayment(booking, true)}>
                    Test a decline
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {stage === 'paid' && booking && (
          <div className="ticket" aria-live="polite">
            <div className="conf-pills">
              <span className="pill ok">Confirmed</span>
              <span className="pill ok">Payment: {paymentStatusLabel(booking.payment_status)}</span>
            </div>
            <h1 id="b-h">You're booked.</h1>

            <div className="stub">
              <div>
                <span className="k">Booking ID</span>
                <strong className="num">{booking.booking_code}</strong>
              </div>
              <div>
                <span className="k">Seat number</span>
                <strong className="num">{paidSeats || `${booking.seat_count}`}</strong>
              </div>
              <div>
                <span className="k">Date &amp; time</span>
                <strong>
                  {fullDayLabel} · {ampm(activeStart)} – {ampm(end)}
                </strong>
              </div>
              <div>
                <span className="k">Payment status</span>
                <strong>
                  {paymentStatusLabel(booking.payment_status)} · {paymentMethodLabel(paidPayment?.method ?? paidMethod)}
                </strong>
              </div>
              {selectedMeals.length > 0 && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <span className="k">Meals scheduled</span>
                  <strong>{selectedMeals.map((m) => `${m.label} × ${m.qty} (${ampm(m.servingTime)})`).join(', ')}</strong>
                </div>
              )}
              <div style={{ gridColumn: '1 / -1' }}>
                <span className="k">Admin contact</span>
                <strong>
                  <a href={ADMIN_TEL} className="num">
                    {ADMIN_PHONE}
                  </a>{' '}
                  <span className="fine-d" style={{ margin: 0, fontWeight: 400 }}>
                    (for arrival help, food on spot, or desk support)
                  </span>
                </strong>
              </div>
            </div>

            <div className="receipt-box">
              <div className="top-line">
                <strong>Invoice &amp; receipt</strong>
                <button type="button" className="linkish" onClick={downloadReceipt}>
                  Download receipt
                </button>
              </div>
              <div className="review-row">
                <span>Invoice no.</span>
                <span className="num">{paidPayment?.invoice_number ?? `INV-${booking.booking_code}`}</span>
              </div>
              {paidPayment?.gateway_payment_id && (
                <div className="review-row">
                  <span>Payment ID</span>
                  <span className="num">{paidPayment.gateway_payment_id}</span>
                </div>
              )}
              <div className="review-row">
                <span>Seat charges</span>
                <span className="num">{inr(bookingSeatCharge)}</span>
              </div>
              {bookingFoodCharge > 0 && (
                <div className="review-row">
                  <span>Food charges</span>
                  <span className="num">{inr(bookingFoodCharge)}</span>
                </div>
              )}
              <div className="review-row review-total">
                <span>Total paid</span>
                <strong className="num">{inr(booking.total_price_inr)}</strong>
              </div>
            </div>

            <div className="pass-box">
              <div className="pass-head">
                <div>
                  <span className="k">Digital booking pass</span>
                  <strong className="num">{booking.qr_pass_code ?? `PASS-${booking.booking_code}`}</strong>
                </div>
                <span className="pill ok">Seat {paidSeats || `${booking.seat_count}`}</span>
              </div>
              {qrUrl && (
                <div className="qr" style={{ padding: 12 }}>
                  <img src={qrUrl} alt={`Digital booking pass QR code for ${booking.booking_code}`} />
                </div>
              )}
              <p className="fine-d" style={{ margin: 0, textAlign: 'center' }}>
                Show this QR pass at the LocalHost reception desk. Access it anytime in My Bookings.
              </p>
            </div>

            <div className="row" style={{ marginTop: 14 }}>
              <Link className="btn btn-amber" to="/bookings" onClick={() => useStore.getState().clear()}>
                My Bookings
              </Link>
              <Link className="btn btn-ghost" to={`/venue?booking=${booking.id}`} onClick={() => useStore.getState().clear()}>
                At venue (food / help)
              </Link>
              <button type="button" className="btn btn-ghost" onClick={downloadIcs}>
                Add to calendar
              </button>
              <Link className="btn btn-ghost" to="/" onClick={() => useStore.getState().clear()}>
                Done
              </Link>
            </div>
            <p className="fine-d">{CANCELLATION_POLICY} Bring a charger, we have the Ethernet.</p>
          </div>
        )}
      </section>
    </main>
  );
}
