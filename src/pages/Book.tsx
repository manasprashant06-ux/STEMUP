import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { ApiError, api, useAuth } from '../lib/auth';
import { ADMIN_PHONE, ADMIN_TEL, CANCELLATION_POLICY, DURATIONS, durationKeyForHours, inr, nextWeekday, priceForHours } from '../lib/data';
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
import { LoadingButton } from '../ui/LoadingButton';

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
  if (hours === 5 && key === 'half_day') return '5 hours (Half day)';
  if (hours === 10 && key === 'full_day') return '10 hours (Full day)';
  if (hours === 4 && key === 'half_day') return '4 hours (Half-day pass rate)';
  if (hours >= 6 && hours !== 10 && key === 'full_day') return `${hours} hours (Full-day pass rate)`;
  return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

const codeOfIndex = (i: number) => `${'ABCDEFGH'[Math.floor(i / 6)]}${(i % 6) + 1}`;

export function Book() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const user = useAuth((s) => s.user);
  const authReady = useAuth((s) => s.ready);
  const loc = useLocation();
  const selected = useStore((s) => s.selected);
  const hovered = useStore((s) => s.hovered);
  const durKey = useStore((s) => s.durKey);
  const setDur = useStore((s) => s.setDur);

  const initialHours = useMemo(() => {
    const h = Number(params.get('hours'));
    if (Number.isInteger(h) && h >= 1 && h <= 12) return h;
    const d = params.get('dur');
    const matched = DURATIONS.find((x) => x.key === d);
    if (matched) return matched.hours;
    return DURATIONS.find((x) => x.key === durKey)?.hours ?? 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [date, setDate] = useState(params.get('date') || nextWeekday().value);
  const [start, setStart] = useState(STARTS.includes(params.get('start') ?? '') ? params.get('start')! : '10:00');
  const [hours, setHours] = useState<number>(initialHours);
  const [avail, setAvail] = useState<Availability | null>(null);
  const [checking, setChecking] = useState(true);
  const [checkedKey, setCheckedKey] = useState('');
  const [clashedCodes, setClashedCodes] = useState<string[]>([]);
  const [showGrid, setShowGrid] = useState(false);
  const [stage, setStage] = useState<Stage>('pick');
  const [booking, setBooking] = useState<Booking | null>(null);
  const [paidSeats, setPaidSeats] = useState('');
  const [paidMethod, setPaidMethod] = useState<Method>('upi');
  const [qrUrl, setQrUrl] = useState('');
  const [method, setMethod] = useState<Method>('upi');
  const [open, setOpen] = useState(() => !window.matchMedia('(max-width: 1024px)').matches);
  const [isCompact, setIsCompact] = useState(() => window.matchMedia('(max-width: 1024px)').matches);
  const [mobileStep, setMobileStep] = useState<'room' | 'details'>('details');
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

  const starts = useMemo(() => STARTS.filter((t) => Number(t.slice(0, 2)) + 1 <= 22), []);
  const activeStart = starts.includes(start) ? start : starts[0];
  const startHour = Number(activeStart.slice(0, 2));
  const maxHours = Math.max(1, Math.min(12, 22 - startHour));
  const activeHours = Math.max(1, Math.min(hours, maxHours));
  const effectiveDurKey = durationKeyForHours(activeHours);
  const end = endOf(activeStart, activeHours);
  const unit = avail?.pricing.unitSeatPriceInr ?? priceForHours(activeHours);
  const n = selected.length;
  const seatSubtotal = n * unit;
  const isWeekend = useMemo(() => {
    if (!date) return false;
    const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
    return dow === 0 || dow === 6;
  }, [date]);
  const windowKey = `${date}|${activeStart}|${activeHours}`;

  useEffect(() => {
    setDur(effectiveDurKey);
  }, [effectiveDurKey, setDur]);

  const slots = useMemo(() => buildServingSlots(activeStart, end), [activeStart, end]);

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

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1024px)');
    const onChange = () => setIsCompact(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    live.mobileRoomFocus = isCompact && stage === 'pick' && mobileStep === 'room' && !showGrid;
  }, [isCompact, stage, mobileStep, showGrid]);

  // Page setup: camera looks down on the whole room, panel sits opposite.
  useEffect(() => {
    const d = params.get('dur');
    if (d && DURATIONS.some((x) => x.key === d)) setDur(d);
    window.scrollTo(0, 0);
    window.dispatchEvent(new Event('resize'));
    live.page = 'book';
    live.chapter = 2;
    live.shiftX = 0.21;
    live.shiftY = 0.25;
    live.zoom = 1;
    return () => {
      live.page = 'home';
      live.shiftX = 0;
      live.shiftY = 0;
      live.zoom = 1;
      live.mobileRoomFocus = false;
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
    if (user) setParams({ date, start: activeStart, hours: String(activeHours), dur: effectiveDurKey }, { replace: true });
  }, [date, activeStart, activeHours, effectiveDurKey, setParams, user]);

  // Availability & clash check: scans the room, flags clashes, and updates taken desks.
  const seq = useRef(0);
  const load = useCallback(async () => {
    const my = ++seq.current;
    setErr('');
    setClashedCodes([]);
    if (isWeekend) {
      setChecking(false);
      setCheckedKey('');
      setTaken(Array.from({ length: 48 }, (_, i) => i));
      useStore.getState().clear();
      setAvail(null);
      setErr('Saturdays and Sundays are dedicated to weekend events. Pick a weekday (Mon–Fri) for single desks, or use Events / Classes & room.');
      setPhase('idle');
      return;
    }
    setChecking(true);
    setPhase('loading');
    try {
      const q = `startAt=${encodeURIComponent(iso(date, activeStart))}&endAt=${encodeURIComponent(iso(date, end))}&durationType=${effectiveDurKey}`;
      const [res] = await Promise.all([api<Availability>(`/room/availability?${q}`), new Promise((r) => setTimeout(r, live.reduced ? 0 : 600))]);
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
      setCheckedKey(windowKey);
      const st = useStore.getState();
      const clashed = st.selected.filter((i) => taken.includes(i));
      const keep = st.selected.filter((i) => !taken.includes(i));
      if (clashed.length > 0) {
        const codes = clashed.map(codeOfIndex);
        setClashedCodes(codes);
        useStore.setState({ selected: keep });
        if (!res.isFullRoomBlocked && (res.availableCount ?? 48) > 0) {
          setErr(`Clash detected: ${codes.join(', ')} ${codes.length === 1 ? 'is' : 'are'} already booked during ${ampm(activeStart)} – ${ampm(end)}. Pick open desks or adjust hours.`);
        }
      }
      if (res.isFullRoomBlocked) setErr(res.blockReason ?? 'The room is closed for this time.');
      else if (res.availableCount === 0) setErr(res.pendingHoldNotice ?? 'All 48 seats are already booked for this time.');
    } catch (e) {
      if (my === seq.current) {
        setCheckedKey('');
        setErr(e instanceof Error ? e.message : "Couldn't check the room. Try again.");
      }
    } finally {
      if (my === seq.current) {
        setChecking(false);
        if (live.fx.phase === 'loading') setPhase('idle');
      }
    }
  }, [date, activeStart, end, effectiveDurKey, isWeekend, windowKey]);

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
    if (isWeekend) return setErr('Saturdays and Sundays are dedicated to weekend events. Pick a weekday (Mon–Fri) for single desks.');
    if (checking || checkedKey !== windowKey) return setErr('Check for clashes first.');
    if (avail?.isFullRoomBlocked) return setErr(avail.blockReason ?? 'The room is closed for this time.');
    if (avail?.availableCount === 0) return setErr(avail.pendingHoldNotice ?? 'All 48 seats are already booked for this time.');
    if (n === 0) return setErr('Tap at least one desk in the room (or in the A1–H6 seat grid).');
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
        durationType: effectiveDurKey,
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
    const blob = new Blob([receiptText(booking, paidSeats, durationText(effectiveDurKey, activeHours))], { type: 'text/plain;charset=utf-8' });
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

  const mobileRoomOnly = isCompact && stage === 'pick' && mobileStep === 'room';
  const showSeatGrid = (
    <div className="seat-grid" role="group" aria-label="48-seat classroom grid A1 to H6">
      <div className="seat-grid-head">Front screen · A (front) → H (last row)</div>
      {['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((row, rIdx) => (
        <div key={row} className="seat-grid-row">
          <span className="seat-row-lbl num">{row}</span>
          {[0, 1, 2].map((c) => {
            const idx = rIdx * 6 + c;
            const seatInfo = avail?.seats.find((s) => seatIndex(s.rowLabel, s.colNumber) === idx);
            const isTaken = isWeekend || !!avail?.isFullRoomBlocked || (seatInfo ? seatInfo.status !== 'available' : false);
            const isSel = selected.includes(idx);
            return (
              <button
                key={idx}
                type="button"
                disabled={isTaken}
                aria-pressed={isSel}
                className={`seat-cell num ${isSel ? 'on' : ''}`}
                onClick={() => useStore.getState().toggle(idx)}
              >
                {row}
                {c + 1}
              </button>
            );
          })}
          <span className="seat-aisle" aria-hidden />
          {[3, 4, 5].map((c) => {
            const idx = rIdx * 6 + c;
            const seatInfo = avail?.seats.find((s) => seatIndex(s.rowLabel, s.colNumber) === idx);
            const isTaken = isWeekend || !!avail?.isFullRoomBlocked || (seatInfo ? seatInfo.status !== 'available' : false);
            const isSel = selected.includes(idx);
            return (
              <button
                key={idx}
                type="button"
                disabled={isTaken}
                aria-pressed={isSel}
                className={`seat-cell num ${isSel ? 'on' : ''}`}
                onClick={() => useStore.getState().toggle(idx)}
              >
                {row}
                {c + 1}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );

  if (mobileRoomOnly) {
    const blocked = isWeekend || !!avail?.isFullRoomBlocked || avail?.availableCount === 0;
    const noticeMsg = err || (!isWeekend && !avail?.isFullRoomBlocked ? avail?.pendingHoldNotice : '') || '';
    return (
      <div className="mob-room-hud" aria-label="Pick seats in the 3D room">
        <div className="mob-top-bar">
          <div className="mob-top-meta">
            <strong>
              {dayLabel} · {ampm(activeStart)} · {activeHours}h
            </strong>
            <span className={`pill ${checking ? 'wait' : blocked ? 'bad' : 'ok'}`}>
              {checking ? 'Checking…' : isWeekend ? 'Weekends: Events' : blocked ? 'Unavailable' : `${avail?.availableCount ?? 48} free`}
            </span>
          </div>
          <div className="mob-top-acts">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMobileStep('details')}>
              Edit time
            </button>
            <button type="button" className="btn btn-ghost btn-sm" aria-pressed={showGrid} onClick={() => setShowGrid((v) => !v)}>
              {showGrid ? '3D room' : 'A1–H6 grid'}
            </button>
          </div>
        </div>

        {showGrid && (
          <div className="mob-grid-wrap">
            <div className="mob-grid-card">{showSeatGrid}</div>
          </div>
        )}

        <div className="mob-bottom-stack">
          {noticeMsg && (
            <p className={`note ${err ? 'bad' : ''}`} role="status" style={{ margin: 0 }}>
              {noticeMsg}
            </p>
          )}
          <div className="mob-bottom-bar">
            <div className="mob-bottom-info">
              {n > 0 ? (
                <>
                  <strong className="num">{selectedSeatCodes.join(', ')}</strong>
                  <span>
                    {n} {n === 1 ? 'seat' : 'seats'} · <b className="num">{inr(seatSubtotal)}</b>
                    <button type="button" className="linkish inline-edit" onClick={() => useStore.getState().clear()}>
                      Clear
                    </button>
                  </span>
                </>
              ) : (
                <>
                  <strong>Tap an available desk above</strong>
                  <span>
                    {hovered !== null ? `Hovering ${codeOfIndex(hovered)}` : `${avail?.availableCount ?? 48} available · dark seats are taken`}
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              className="btn btn-amber"
              disabled={checking || blocked || checkedKey !== windowKey || n === 0}
              onClick={() => {
                setShowGrid(false);
                continueFromPick();
              }}
            >
              {n === 0 ? 'Select a desk' : `Continue · ${inr(seatSubtotal)} →`}
            </button>
          </div>
        </div>
      </div>
    );
  }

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
                if (isCompact) setMobileStep('details');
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
            {isCompact && (
              <div className="top-line" style={{ marginBottom: 8 }}>
                <span className="pill">Step 1 · Slot</span>
                <span className="fine-d num" style={{ margin: 0 }}>
                  {n > 0 ? `${n} selected (${selectedSeatCodes.join(', ')})` : `${avail?.availableCount ?? 48} free`}
                </span>
              </div>
            )}
            <h1 id="b-h">{isCompact ? 'When are you coming?' : 'Pick your desks.'}</h1>
            <p className="sub" aria-live="polite">
              {checking
                ? 'Checking seat availability for your slot…'
                : isCompact
                  ? <>Book a <mark className="hl-light">peaceful study &amp; workstation</mark> slot first, then select available desks.</>
                  : hovered !== null
                    ? `Hovering Desk ${codeOfIndex(hovered)}${hovered >= 36 ? ' (back row)' : hovered < 18 ? ' (front row)' : ''}`
                    : <>Set your day, time, and hours for a <mark className="hl-light">peaceful study &amp; workstation</mark> desk — then tap seats in the room.</>}
            </p>
            {!isCompact && (
              <button type="button" className="set-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
                <span>
                  {dayLabel} · {ampm(activeStart)} · {activeHours}h
                </span>
                <span aria-hidden>{open ? 'Hide' : 'Change'}</span>
              </button>
            )}
            <div className={`fields ${isCompact || open ? 'open' : ''}`}>
              <div className="two">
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
              </div>

              <div className="top-line" style={{ marginTop: 12 }}>
                <label htmlFor="bh" style={{ margin: 0 }}>
                  Number of hours
                </label>
                <span className="fine-d" style={{ margin: 0 }}>
                  {ampm(activeStart)} – {ampm(end)}
                </span>
              </div>
              <div className="hours-row">
                <div className="step" role="group" aria-label="Number of hours">
                  <button
                    type="button"
                    aria-label="Fewer hours"
                    disabled={activeHours <= 1}
                    onClick={() => setHours(Math.max(1, activeHours - 1))}
                  >
                    −
                  </button>
                  <output id="bh" aria-live="polite" style={{ minWidth: 56 }}>
                    {activeHours} {activeHours === 1 ? 'hr' : 'hrs'}
                  </output>
                  <button
                    type="button"
                    aria-label="More hours"
                    disabled={activeHours >= maxHours}
                    onClick={() => setHours(Math.min(maxHours, activeHours + 1))}
                  >
                    +
                  </button>
                </div>
                <span className="fine-d num" style={{ margin: 0 }}>
                  {inr(unit)} / seat
                </span>
              </div>
            </div>

            {!isWeekend && checking && (
              <p className="note" role="status" style={{ marginTop: 10 }}>
                Checking for clashes across {activeHours} {activeHours === 1 ? 'hour' : 'hours'}…
              </p>
            )}
            {!isWeekend && checkedKey === windowKey && !checking && avail && !avail.isFullRoomBlocked && (avail.availableCount ?? 48) > 0 && clashedCodes.length === 0 && (
              <p className="note ok-note" role="status" style={{ marginTop: 10 }}>
                No clashes for {activeHours} {activeHours === 1 ? 'hour' : 'hours'} ({ampm(activeStart)} – {ampm(end)}) ·{' '}
                {n > 0 ? `${selectedSeatCodes.join(', ')} ready to book.` : `${avail.availableCount ?? 48} of 48 seats available.`}
              </p>
            )}

            <div className="top-line" style={{ marginTop: 10 }}>
              <button type="button" className="linkish inline-edit" style={{ marginLeft: 0 }} onClick={() => setShowGrid((v) => !v)}>
                {showGrid ? 'Hide A1–H6 seat grid' : 'Pick from A1–H6 seat grid'}
              </button>
              {n > 0 && (
                <button type="button" className="linkish inline-edit" onClick={() => useStore.getState().clear()}>
                  Clear seats ({n})
                </button>
              )}
            </div>

            {showGrid && showSeatGrid}
            <div className="sum">
              <span>
                {n > 0 ? (
                  <>
                    <strong className="num">{selectedSeatCodes.join(', ')}</strong> · {dayLabel}, {ampm(activeStart)} to {ampm(end)} ({activeHours}h)
                  </>
                ) : (
                  <>
                    <strong className="num">0</strong> desks · {dayLabel}, {ampm(activeStart)} to {ampm(end)} ({activeHours}h)
                  </>
                )}
              </span>
              <strong className="num">{inr(seatSubtotal)}</strong>
            </div>
            {!isWeekend && !avail?.isFullRoomBlocked && (avail?.availableCount ?? 48) > 0 && avail?.pendingHoldNotice && (
              <p className="note" role="status" style={{ marginTop: 10 }}>
                {avail.pendingHoldNotice}
              </p>
            )}
            <p className="err" role="alert">
              {err}
            </p>
            {isCompact && n === 0 ? (
              <button
                type="button"
                className="btn btn-amber btn-lg wide"
                disabled={busy || checking || isWeekend || checkedKey !== windowKey || !!avail?.isFullRoomBlocked || avail?.availableCount === 0}
                onClick={() => {
                  setShowGrid(false);
                  setMobileStep('room');
                }}
              >
                {checking ? 'Checking availability…' : 'Choose seats in 3D room →'}
              </button>
            ) : isCompact ? (
              <div style={{ display: 'grid', gap: 10 }}>
                <button
                  className="btn btn-amber btn-lg wide"
                  disabled={busy || checking || isWeekend || checkedKey !== windowKey || n === 0 || !!avail?.isFullRoomBlocked || avail?.availableCount === 0}
                  onClick={continueFromPick}
                >
                  {checking ? 'Checking clashes…' : `Continue to meals · ${inr(seatSubtotal)}`}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost wide"
                  disabled={busy || checking || isWeekend || !!avail?.isFullRoomBlocked || avail?.availableCount === 0}
                  onClick={() => {
                    setShowGrid(false);
                    setMobileStep('room');
                  }}
                >
                  Change seats in 3D room ({selectedSeatCodes.join(', ')})
                </button>
              </div>
            ) : (
              <button
                className="btn btn-amber btn-lg wide"
                disabled={busy || checking || isWeekend || checkedKey !== windowKey || n === 0 || !!avail?.isFullRoomBlocked || avail?.availableCount === 0}
                onClick={continueFromPick}
              >
                {checking ? 'Checking clashes…' : n === 0 ? 'Tap a desk to start' : `Continue · ${inr(seatSubtotal)}`}
              </button>
            )}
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
                <strong>{durationText(effectiveDurKey, activeHours)}</strong>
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
            <LoadingButton loading={busy} loadingLabel="Locking seats & opening payment…" onClick={() => reserveAndPay(false)}>
              {`Reserve & Pay · ${inr(reviewTotal)}`}
            </LoadingButton>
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
            <LoadingButton loading={stage === 'paying'} loadingLabel="Confirming payment…" onClick={() => settlePayment(booking)}>
              {`Reserve & Pay · ${inr(payable)}`}
            </LoadingButton>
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
