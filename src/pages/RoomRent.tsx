import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useAuth } from '../lib/auth';
import { ADMIN_PHONE, ADMIN_TEL, BULK_SEAT_HOURLY, CANCELLATION_POLICY, ROOM_HOURLY, SMART_BOARD_HOURLY, inr } from '../lib/data';
import { ampm, fmtDay, hhmm, todayIST } from '../lib/format';
import { usePage } from '../lib/usePage';
import { live, useStore } from '../lib/store';
import { Panel } from '../ui/Panel';
import { LoadingButton } from '../ui/LoadingButton';
import type { Booking } from '../lib/pay';

type Stage = 'setup' | 'addons' | 'review' | 'sent';
type Scope = 'full' | 'bulk';
type ScheduleMode = 'single' | 'recurring';
type AddonTab = 'meals' | 'gear';
type MealKey = 'lunch' | 'hitea';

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

interface ServiceItem {
  id: string;
  name: string;
  category: string;
  description: string;
  price_inr: number;
  unit_label: string;
  max_quantity: number;
  is_available: boolean;
}

interface ConflictOccurrence {
  date: string;
  startAt: string;
  endAt: string;
  available: boolean;
  availableSeats: number;
  conflictReason: string | null;
}

interface ConflictReport {
  totalOccurrences: number;
  availableOccurrences: number;
  conflictingOccurrences: number;
  occurrences: ConflictOccurrence[];
}

interface InstitutionalResponse {
  seriesId?: string | null;
  occurrencesCount: number;
  estimatedTotalInr: number;
  bookings?: Booking[];
  booking_code?: string;
}

const TITLE_PRESETS = ['Tuition / Coaching Batch', 'Coding Class', 'Exam Prep', 'Workshop', 'Team Offsite'];
const BATCH_PRESETS: { label: string; days: number[] }[] = [
  { label: 'Mon · Wed · Fri', days: [1, 3, 5] },
  { label: 'Tue · Thu · Sat', days: [2, 4, 6] },
  { label: 'Mon–Fri (Weekdays)', days: [1, 2, 3, 4, 5] },
  { label: 'Sat–Sun (Weekends)', days: [6, 0] },
];
const DAYS: [number, string][] = [
  [1, 'Mon'],
  [2, 'Tue'],
  [3, 'Wed'],
  [4, 'Thu'],
  [5, 'Fri'],
  [6, 'Sat'],
  [0, 'Sun'],
];

const addDays = (isoDate: string, days: number) => {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const dayOfWeekIST = (isoDate: string) => new Date(`${isoDate}T12:00:00Z`).getUTCDay();

const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5) || 0);
const fromMinutes = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const fmtSlot = (t: string) => {
  const h = Number(t.slice(0, 2));
  const m = Number(t.slice(3, 5) || 0);
  return m ? `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` : `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
};

function buildServingSlots(start: string, end: string): string[] {
  const s = toMinutes(start);
  const e = toMinutes(end);
  const last = Math.max(s, e - 30);
  const out: string[] = [];
  for (let m = s; m <= last; m += 30) out.push(fromMinutes(m));
  return out;
}

function nearestSlot(slots: string[], targetMin: number): string {
  if (slots.length === 0) return '12:00';
  return slots.reduce((best, cur) =>
    Math.abs(toMinutes(cur) - targetMin) < Math.abs(toMinutes(best) - targetMin) ? cur : best,
  );
}

const seatCode = (i: number) => `${'ABCDEFGH'[Math.floor(i / 6)]}${(i % 6) + 1}`;

export function RoomRent() {
  const user = useAuth((s) => s.user);
  usePage({ page: 'room', chapter: 2, shiftX: 0.26, shiftY: 0.25, zoom: 1.12, lit: true });

  const [stage, setStage] = useState<Stage>('setup');
  const [scope, setScope] = useState<Scope>('full');
  const [seatCount, setSeatCount] = useState(15);
  const [customSeats, setCustomSeats] = useState(false);
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('single');

  const defaultDate = useMemo(() => addDays(todayIST(), 3), []);
  const [startDate, setStartDate] = useState(defaultDate);
  const [endDate, setEndDate] = useState(() => addDays(defaultDate, 21));
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [startHour, setStartHour] = useState(10);
  const [hours, setHours] = useState(3);

  const [org, setOrg] = useState(user?.organizationName ?? '');
  const [title, setTitle] = useState('Tuition / Coaching Batch');
  const [notes, setNotes] = useState('');
  const smartBoard = useStore((s) => s.smartBoard);
  const setSmartBoard = useStore((s) => s.setSmartBoard);

  useEffect(() => {
    setSmartBoard(false);
    return () => {
      setSmartBoard(true);
      useStore.getState().clear();
    };
  }, [setSmartBoard]);

  // Conflict check
  const [report, setReport] = useState<ConflictReport | null>(null);
  const [checking, setChecking] = useState(false);
  const [skipConflicts, setSkipConflicts] = useState(false);
  const [showDates, setShowDates] = useState(false);

  // Add-ons catalog & selection
  const [addonTab, setAddonTab] = useState<AddonTab>('meals');
  const [foodMenu, setFoodMenu] = useState<FoodItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [mealQty, setMealQty] = useState<Record<MealKey, number>>({ lunch: 0, hitea: 0 });
  const [mealTime, setMealTime] = useState<Record<MealKey, string>>({ lunch: '13:00', hitea: '16:30' });
  const [svcQty, setSvcQty] = useState<Record<string, number>>({});

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState<InstitutionalResponse | null>(null);
  const [isCompact, setIsCompact] = useState(() => window.matchMedia('(max-width: 1024px)').matches);
  const [mobilePickingSeats, setMobilePickingSeats] = useState(false);

  const selected = useStore((s) => s.selected);
  const syncingRef = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1024px)');
    const onChange = () => setIsCompact(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    live.mobileRoomFocus = isCompact && scope === 'bulk' && stage === 'setup' && mobilePickingSeats;
    return () => {
      live.mobileRoomFocus = false;
    };
  }, [isCompact, scope, stage, mobilePickingSeats]);

  const endHour = Math.min(22, startHour + hours);
  const startTime = hhmm(startHour);
  const endTime = hhmm(endHour);
  const effectiveEndDate = scheduleMode === 'single' ? startDate : endDate < startDate ? startDate : endDate;
  const effectiveDays = useMemo(
    () => (scheduleMode === 'single' ? [dayOfWeekIST(startDate)] : daysOfWeek),
    [scheduleMode, startDate, daysOfWeek],
  );
  const effectiveSeats = scope === 'full' ? 48 : seatCount;

  // Scroll the panel back to top whenever the user moves between stages.
  useEffect(() => {
    document.querySelector('.login .card')?.scrollTo({ top: 0 });
  }, [stage]);

  // Sync 3D desks with Full Room vs Bulk Seats.
  useEffect(() => {
    syncingRef.current = true;
    if (scope === 'full') {
      useStore.setState({ selected: Array.from({ length: 48 }, (_, i) => i) });
    } else if (!customSeats) {
      useStore.setState({ selected: Array.from({ length: seatCount }, (_, i) => i) });
    }
    const id = requestAnimationFrame(() => {
      syncingRef.current = false;
    });
    return () => cancelAnimationFrame(id);
  }, [scope, seatCount, customSeats]);

  // Allow direct desk picking in the 3D room when in Bulk Seats mode on Stage 1.
  useEffect(() => {
    if (syncingRef.current || scope !== 'bulk' || stage !== 'setup') return;
    if (selected.length >= 2 && selected.length <= 47) {
      setCustomSeats(true);
      setSeatCount(selected.length);
    }
  }, [selected, scope, stage]);

  // Load food & room service catalog.
  useEffect(() => {
    api<{ shamianaItems: ServiceItem[]; foodItems: FoodItem[] }>('/services/catalog')
      .then((r) => {
        setFoodMenu(r.foodItems ?? []);
        setServices((r.shamianaItems ?? []).filter((s) => s.is_available));
      })
      .catch(() => undefined);
  }, []);

  const slots = useMemo(() => buildServingSlots(startTime, endTime), [startTime, endTime]);
  useEffect(() => {
    setMealTime((prev) => ({
      lunch: slots.includes(prev.lunch) ? prev.lunch : nearestSlot(slots, 13 * 60),
      hitea: slots.includes(prev.hitea) ? prev.hitea : nearestSlot(slots, 16 * 60 + 30),
    }));
  }, [slots]);

  const mealOptions = useMemo(() => {
    const lunch =
      foodMenu.find((f) => f.name.toLowerCase().includes('veg lunch')) ??
      foodMenu.find((f) => f.is_vegetarian && ['meal', 'meals'].includes(f.category.toLowerCase())) ??
      foodMenu.find((f) => f.is_vegetarian && f.name.toLowerCase().includes('sambar')) ??
      null;
    const hitea =
      foodMenu.find((f) => f.name.toLowerCase().includes('hi-tea') || f.name.toLowerCase().includes('hi tea')) ??
      null;
    return { lunch, hitea };
  }, [foodMenu]);

  // Live per-date conflict check.
  useEffect(() => {
    if (stage !== 'setup' || effectiveDays.length === 0) return;
    let dead = false;
    setChecking(true);
    const t = setTimeout(async () => {
      try {
        const res = await api<ConflictReport>('/institutional/check-conflicts', {
          startDate,
          endDate: effectiveEndDate,
          startTime,
          endTime,
          daysOfWeek: effectiveDays,
          seatCount: effectiveSeats,
          isFullRoom: scope === 'full',
          ...(scope === 'bulk' && customSeats ? { seatIds: selected.map((i) => i + 1) } : {}),
        });
        if (!dead) setReport(res);
      } catch {
        if (!dead) setReport(null);
      } finally {
        if (!dead) setChecking(false);
      }
    }, 300);
    return () => {
      dead = true;
      clearTimeout(t);
    };
  }, [stage, startDate, effectiveEndDate, startTime, endTime, effectiveDays, effectiveSeats, scope, customSeats, selected]);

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

  const smartBoardItem = useMemo(
    () => services.find((s) => s.id === 's1' || s.name.toLowerCase().includes('smart board')) ?? null,
    [services],
  );
  const otherServices = useMemo(
    () => services.filter((s) => s.id !== smartBoardItem?.id && !s.name.toLowerCase().includes('smart board')),
    [services, smartBoardItem],
  );

  const selectedServices = useMemo(
    () =>
      otherServices
        .filter((s) => (svcQty[s.id] ?? 0) > 0)
        .map((s) => ({ item: s, qty: svcQty[s.id], lineTotal: s.price_inr * svcQty[s.id] })),
    [otherServices, svcQty],
  );

  const sessionCount = useMemo(() => {
    if (!report) return 1;
    if (skipConflicts && report.availableOccurrences > 0) return report.availableOccurrences;
    return Math.max(1, report.totalOccurrences);
  }, [report, skipConflicts]);

  const actualHours = Math.max(1, endHour - startHour);
  const spacePerSession = scope === 'full' ? ROOM_HOURLY * actualHours : BULK_SEAT_HOURLY * effectiveSeats * actualHours;
  const smartBoardRate = smartBoardItem?.unit_label === 'per hour' ? smartBoardItem.price_inr : SMART_BOARD_HOURLY;
  const smartBoardPerSession = smartBoard ? smartBoardRate * actualHours : 0;
  const foodPerSession = selectedMeals.reduce((a, m) => a + m.lineTotal, 0);
  const svcPerSession = selectedServices.reduce((a, s) => a + s.lineTotal, 0);
  const totalSpace = spacePerSession * sessionCount;
  const totalSmartBoard = smartBoardPerSession * sessionCount;
  const totalFood = foodPerSession * sessionCount;
  const totalSvc = svcPerSession * sessionCount;
  const grandTotal = totalSpace + totalSmartBoard + totalFood + totalSvc;
  const addonsTotal = totalFood + totalSvc;
  const addonsPerSessionCount = selectedMeals.reduce((a, m) => a + m.qty, 0) + selectedServices.reduce((a, s) => a + s.qty, 0);

  const starts = useMemo(() => Array.from({ length: 15 }, (_, i) => 7 + i), []);
  const maxHours = Math.max(1, 22 - startHour);

  useEffect(() => {
    if (hours > maxHours) setHours(maxHours);
  }, [hours, maxHours]);

  const toggleDay = (dow: number) => {
    setDaysOfWeek((prev) => (prev.includes(dow) ? (prev.length > 1 ? prev.filter((d) => d !== dow) : prev) : [...prev, dow]));
  };

  const updateMealQty = (key: MealKey, nextQty: number) => {
    const clamped = Math.max(0, Math.min(50, nextQty));
    setMealQty((prev) => {
      if (prev[key] === 0 && clamped > 0) {
        const def = nearestSlot(slots, key === 'lunch' ? 13 * 60 : 16 * 60 + 30);
        setMealTime((t) => ({ ...t, [key]: slots.includes(t[key]) ? t[key] : def }));
      }
      return { ...prev, [key]: clamped };
    });
  };

  const continueFromSetup = () => {
    setErr('');
    if (org.trim().length < 2) return setErr('Add your organisation or group name.');
    if (title.trim().length < 2) return setErr('Add a session or event title.');
    if (scheduleMode === 'recurring' && effectiveEndDate < startDate) return setErr('End date must be on or after start date.');
    if (report && report.conflictingOccurrences > 0 && !skipConflicts) {
      if (report.availableOccurrences === 0) return setErr('All selected dates have conflicts. Pick another date or time.');
      return setErr('Some dates have conflicts. Enable "Skip conflicting dates" or adjust your schedule.');
    }
    setStage('addons');
  };

  const skipAddons = () => {
    setMealQty({ lunch: 0, hitea: 0 });
    setSvcQty({});
    setErr('');
    setStage('review');
  };

  const submitRequest = async () => {
    setErr('');
    setBusy(true);
    try {
      const foodOrder =
        selectedMeals.length > 0
          ? {
              servingTime: selectedMeals[0].servingTime,
              notes: selectedMeals.map((m) => `${m.label} × ${m.qty} (${fmtSlot(m.servingTime)})`).join(' · '),
              items: selectedMeals.map((m) => ({ foodItemId: m.item.id, quantity: m.qty })),
            }
          : undefined;
      const serviceItems = [
        ...(smartBoard ? [{ serviceItemId: smartBoardItem?.id ?? 's1', quantity: 1 }] : []),
        ...selectedServices.map((s) => ({ serviceItemId: s.item.id, quantity: s.qty })),
      ];
      const shamianaOrder =
        serviceItems.length > 0
          ? {
              notes: smartBoard ? `Smart Board (${actualHours}h @ ₹${smartBoardRate}/hr)` : undefined,
              items: serviceItems,
            }
          : undefined;

      const res = await api<InstitutionalResponse>('/institutional/requests', {
        organizationName: org.trim(),
        title: title.trim(),
        startDate,
        endDate: effectiveEndDate,
        startTime,
        endTime,
        daysOfWeek: effectiveDays,
        seatCount: effectiveSeats,
        isFullRoom: scope === 'full',
        ...(scope === 'bulk' && customSeats ? { seatIds: selected.map((i) => i + 1) } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(skipConflicts ? { skipConflictingDates: true } : {}),
        ...(foodOrder ? { foodOrder } : {}),
        ...(shamianaOrder ? { shamianaOrder } : {}),
      });
      setSent(res);
      setStage('sent');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not send the request. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const resetAll = () => {
    setSent(null);
    setStage('setup');
    setErr('');
  };

  const selectedDayNames = DAYS.filter(([d]) => effectiveDays.includes(d))
    .map(([, l]) => l)
    .join(', ');

  if (isCompact && scope === 'bulk' && stage === 'setup' && mobilePickingSeats) {
    const pickedCodes = [...selected].sort((a, b) => a - b).map(seatCode);
    return (
      <div className="mob-room-hud" aria-label="Pick batch seats in 3D room">
        <div className="mob-top-bar">
          <div className="mob-top-meta">
            <strong>Tap batch seats (2–47)</strong>
            <span className="pill ok">{effectiveSeats} selected</span>
          </div>
          <div className="mob-top-acts">
            {customSeats && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCustomSeats(false)}>
                Reset
              </button>
            )}
          </div>
        </div>
        <div className="mob-bottom-stack">
          <div className="mob-bottom-bar">
            <div className="mob-bottom-info">
              <strong className="num">{customSeats ? pickedCodes.slice(0, 6).join(', ') + (pickedCodes.length > 6 ? ` +${pickedCodes.length - 6}` : '') : `${effectiveSeats} batch seats`}</strong>
              <span>
                <b className="num">{inr(spacePerSession)}</b> / session ({actualHours}h)
              </span>
            </div>
            <button type="button" className="btn btn-amber" onClick={() => setMobilePickingSeats(false)}>
              Done →
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (stage === 'sent' && sent) {
    const codes = sent.bookings?.map((b) => b.booking_code).filter(Boolean) ?? (sent.booking_code ? [sent.booking_code] : []);
    return (
      <Panel cls="wide">
        <div className="ticket" aria-live="polite">
          <div className="conf-pills">
            <span className="pill wait">Pending approval</span>
            <span className="pill">Pay after approval</span>
          </div>
          <h1 id="pg-h">Request sent.</h1>
          <p className="sub">We review your schedule and send a quote within a day. Pay via My Bookings once approved.</p>

          <div className="stub">
            <div>
              <span className="k">{codes.length > 1 ? 'Sessions & codes' : 'Request code'}</span>
              <strong className="num">
                {codes.length > 1 ? `${sent.occurrencesCount}× (${codes.slice(0, 2).join(', ')}${codes.length > 2 ? '…' : ''})` : codes[0] || 'Submitted'}
              </strong>
            </div>
            <div>
              <span className="k">Organisation</span>
              <strong>{org}</strong>
            </div>
            <div>
              <span className="k">Space</span>
              <strong>{scope === 'full' ? 'Full room (48 seats)' : `Bulk (${effectiveSeats} seats)`}</strong>
            </div>
            <div>
              <span className="k">Schedule</span>
              <strong>
                {scheduleMode === 'single' ? fmtDay(`${startDate}T12:00:00Z`) : `${fmtDay(`${startDate}T12:00:00Z`)} – ${fmtDay(`${effectiveEndDate}T12:00:00Z`)}`} ·{' '}
                {fmtSlot(startTime)} – {fmtSlot(endTime)}
              </strong>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <span className="k">Estimated total</span>
              <strong className="num">{inr(sent.estimatedTotalInr)}</strong>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <span className="k">Admin contact</span>
              <strong>
                <a href={ADMIN_TEL} className="num">
                  {ADMIN_PHONE}
                </a>{' '}
                <span className="fine-d" style={{ margin: 0, fontWeight: 400 }}>
                  (call or WhatsApp admin for batch setup, smart board help, or on-spot needs)
                </span>
              </strong>
            </div>
          </div>

          <div className="row">
            <Link className="btn btn-amber" to="/bookings">
              My Bookings
            </Link>
            <button type="button" className="btn btn-ghost" onClick={resetAll}>
              New request
            </button>
            <Link className="btn btn-ghost" to="/">
              Done
            </Link>
          </div>
        </div>
      </Panel>
    );
  }

  return (
    <Panel cls="wide">
      <nav className="steps" aria-label="Room booking steps">
        <button
          type="button"
          className={`step-pill ${stage === 'setup' ? 'on' : 'done'}`}
          aria-current={stage === 'setup' ? 'step' : undefined}
          onClick={() => {
            setErr('');
            setStage('setup');
          }}
        >
          1. Space &amp; dates
        </button>
        <button
          type="button"
          className={`step-pill ${stage === 'addons' ? 'on' : stage === 'review' ? 'done' : ''}`}
          aria-current={stage === 'addons' ? 'step' : undefined}
          onClick={() => stage !== 'setup' && setStage('addons')}
          disabled={stage === 'setup'}
        >
          2. Add-ons
        </button>
        <button
          type="button"
          className={`step-pill ${stage === 'review' ? 'on' : ''}`}
          aria-current={stage === 'review' ? 'step' : undefined}
          disabled={stage !== 'review'}
        >
          3. Review
        </button>
      </nav>

      {stage === 'setup' && (
        <>
          <h1 id="pg-h">Book classroom or batch.</h1>
          <p className="sub">For <mark className="hl-light">teaching, coaching batches, and workshops</mark>. Take all 48 seats or 2–47 batch seats, with an optional Smart Board.</p>

          <label>Booking scope</label>
          <div className="seg" role="radiogroup" aria-label="Booking scope">
            <button
              type="button"
              role="radio"
              aria-checked={scope === 'full'}
              className={scope === 'full' ? 'on' : ''}
              onClick={() => {
                setScope('full');
                setCustomSeats(false);
              }}
            >
              Full room (48) · {inr(ROOM_HOURLY)}/hr
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={scope === 'bulk'}
              className={scope === 'bulk' ? 'on' : ''}
              onClick={() => setScope('bulk')}
            >
              Bulk seats (2–47) · {inr(BULK_SEAT_HOURLY)}/seat/hr
            </button>
          </div>

          {scope === 'bulk' && (
            <div className="bulk-row">
              <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <label style={{ margin: 0 }}>Seats needed</label>
                  <p className="fine-d" style={{ margin: 0 }}>
                    {customSeats
                      ? `Custom desks: ${[...selected].sort((a, b) => a - b).map(seatCode).join(', ')}`
                      : 'Use stepper or tap specific desks in the 3D room'}
                  </p>
                </div>
                <div className="step" role="group" aria-label="Seat count">
                  <button
                    type="button"
                    aria-label="Fewer seats"
                    disabled={seatCount <= 2}
                    onClick={() => {
                      setCustomSeats(false);
                      setSeatCount((c) => Math.max(2, c - 1));
                    }}
                  >
                    −
                  </button>
                  <output aria-live="polite">{seatCount}</output>
                  <button
                    type="button"
                    aria-label="More seats"
                    disabled={seatCount >= 47}
                    onClick={() => {
                      setCustomSeats(false);
                      setSeatCount((c) => Math.min(47, c + 1));
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
              {isCompact && (
                <button type="button" className="btn btn-ghost btn-sm wide" style={{ marginTop: 10 }} onClick={() => setMobilePickingSeats(true)}>
                  Tap desks in full-screen 3D room
                </button>
              )}
              {customSeats && (
                <button type="button" className="linkish" style={{ marginTop: 4, fontSize: 13 }} onClick={() => setCustomSeats(false)}>
                  Reset custom desk picks
                </button>
              )}
            </div>
          )}

          <label>Schedule</label>
          <div className="seg" role="radiogroup" aria-label="Schedule mode">
            <button type="button" role="radio" aria-checked={scheduleMode === 'single'} className={scheduleMode === 'single' ? 'on' : ''} onClick={() => setScheduleMode('single')}>
              Single date
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={scheduleMode === 'recurring'}
              className={scheduleMode === 'recurring' ? 'on' : ''}
              onClick={() => setScheduleMode('recurring')}
            >
              Recurring weekly
            </button>
          </div>

          {scheduleMode === 'single' ? (
            <div className="two">
              <div>
                <label htmlFor="rd">Date</label>
                <div className="field">
                  <input id="rd" type="date" min={todayIST()} value={startDate} onChange={(e) => e.target.value && setStartDate(e.target.value)} />
                </div>
              </div>
              <div>
                <label htmlFor="rs">Start</label>
                <div className="field">
                  <select id="rs" value={startHour} onChange={(e) => setStartHour(Number(e.target.value))}>
                    {starts.slice(0, -1).map((h) => (
                      <option key={h} value={h}>
                        {fmtSlot(hhmm(h))}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="two" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <div>
                  <label htmlFor="rsd">Start date</label>
                  <div className="field">
                    <input id="rsd" type="date" min={todayIST()} value={startDate} onChange={(e) => e.target.value && setStartDate(e.target.value)} />
                  </div>
                </div>
                <div>
                  <label htmlFor="red">End date</label>
                  <div className="field">
                    <input id="red" type="date" min={startDate} value={effectiveEndDate} onChange={(e) => e.target.value && setEndDate(e.target.value)} />
                  </div>
                </div>
              </div>
              <label>Days of week</label>
              <div className="chips" role="group" aria-label="Quick batch schedules" style={{ marginBottom: 8 }}>
                {BATCH_PRESETS.map((bp) => {
                  const active = bp.days.length === daysOfWeek.length && bp.days.every((d) => daysOfWeek.includes(d));
                  return (
                    <button
                      key={bp.label}
                      type="button"
                      className="chip"
                      aria-pressed={active}
                      onClick={() => setDaysOfWeek(bp.days)}
                    >
                      {bp.label}
                    </button>
                  );
                })}
              </div>
              <div className="chips" role="group" aria-label="Days of week">
                {DAYS.map(([dow, lbl]) => (
                  <button key={dow} type="button" className="chip" aria-pressed={daysOfWeek.includes(dow)} onClick={() => toggleDay(dow)}>
                    {lbl}
                  </button>
                ))}
              </div>
              <label htmlFor="rs-rec">Start time</label>
              <div className="field">
                <select id="rs-rec" value={startHour} onChange={(e) => setStartHour(Number(e.target.value))}>
                  {starts.slice(0, -1).map((h) => (
                    <option key={h} value={h}>
                      {fmtSlot(hhmm(h))}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          <label>Duration per session</label>
          <div className="row" style={{ alignItems: 'center' }}>
            <div className="step" role="group" aria-label="Hours">
              <button type="button" aria-label="One hour less" disabled={hours <= 1} onClick={() => setHours((h) => h - 1)}>
                −
              </button>
              <output aria-live="polite">{actualHours}h</output>
              <button type="button" aria-label="One hour more" disabled={actualHours >= maxHours} onClick={() => setHours((h) => h + 1)}>
                +
              </button>
            </div>
            <span className="fine-d" style={{ margin: 0 }}>
              {fmtSlot(startTime)} to {fmtSlot(endTime)} IST
            </span>
          </div>

          <label>Interactive Smart Board <span className="fine-d">(optional · {inr(smartBoardRate)}/hr)</span></label>
          <div className="seg" role="radiogroup" aria-label="Interactive Smart Board">
            <button type="button" role="radio" aria-checked={!smartBoard} className={!smartBoard ? 'on' : ''} onClick={() => setSmartBoard(false)}>
              No smart board · {inr(0)}
            </button>
            <button type="button" role="radio" aria-checked={smartBoard} className={smartBoard ? 'on' : ''} onClick={() => setSmartBoard(true)}>
              Add Smart Board · +{inr(smartBoardRate * actualHours)}/session
            </button>
          </div>
          <p className="fine-d">4K touch display with stylus &amp; wireless casting. Watch it light up at the front of the room.</p>

          {report && (
            <div className={`note ${report.conflictingOccurrences > 0 ? 'bad' : 'ok-note'}`} style={{ marginTop: 12 }}>
              <div className="top-line">
                <strong>
                  {checking
                    ? 'Checking availability…'
                    : report.conflictingOccurrences === 0
                      ? `All ${report.totalOccurrences} session${report.totalOccurrences > 1 ? 's' : ''} available`
                      : `${report.availableOccurrences} of ${report.totalOccurrences} available (${report.conflictingOccurrences} conflict${report.conflictingOccurrences > 1 ? 's' : ''})`}
                </strong>
                {report.totalOccurrences > 1 && (
                  <button type="button" className="linkish" style={{ fontSize: 13 }} onClick={() => setShowDates(!showDates)}>
                    {showDates ? 'Hide dates' : 'View dates'}
                  </button>
                )}
              </div>
              {report.conflictingOccurrences > 0 && report.totalOccurrences === 1 && (
                <p style={{ margin: '4px 0 0' }}>{report.occurrences[0]?.conflictReason}</p>
              )}
              {(showDates || (report.conflictingOccurrences > 0 && report.totalOccurrences > 1)) && (
                <ul className="occ-list">
                  {report.occurrences.map((o) => (
                    <li key={o.date}>
                      <span>{fmtDay(`${o.date}T12:00:00Z`)}</span>
                      <span className={o.available ? 'ok-txt' : 'bad-txt'}>
                        {o.available ? `Open (${o.availableSeats} seats)` : o.conflictReason}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {report.conflictingOccurrences > 0 && report.availableOccurrences > 0 && (
                <label className="check-row">
                  <input type="checkbox" checked={skipConflicts} onChange={(e) => setSkipConflicts(e.target.checked)} />
                  <span>Skip conflicting dates and submit {report.availableOccurrences} available session(s)</span>
                </label>
              )}
            </div>
          )}

          <label htmlFor="og">Organisation or group</label>
          <div className="field">
            <input
              id="og"
              value={org}
              onChange={(e) => {
                setOrg(e.target.value);
                setErr('');
              }}
              placeholder="Koders Club"
              autoComplete="organization"
            />
          </div>

          <label htmlFor="stitle">Session title</label>
          <div className="field">
            <input
              id="stitle"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setErr('');
              }}
              placeholder="Full-Stack Bootcamp"
            />
          </div>
          <div className="chips" role="group" aria-label="Preset session titles" style={{ marginTop: 8 }}>
            {TITLE_PRESETS.map((p) => (
              <button key={p} type="button" className="chip" aria-pressed={title === p} onClick={() => setTitle(p)}>
                {p}
              </button>
            ))}
          </div>

          <label htmlFor="nt">
            Notes <span className="fine-d">(optional)</span>
          </label>
          <div className="field">
            <textarea id="nt" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Seating arrangement, early setup access…" />
          </div>

          <div className="sum">
            <span>
              {scope === 'full' ? 'Full room' : `${effectiveSeats} seats`} · {actualHours}h × {sessionCount} {sessionCount === 1 ? 'session' : 'sessions'}
              {smartBoard ? ' + Smart Board' : ''}
            </span>
            <strong className="num">{inr(totalSpace + totalSmartBoard)}</strong>
          </div>

          <p className="err" role="alert">
            {err}
          </p>
          <button type="button" className="btn btn-amber btn-lg wide" disabled={checking} onClick={continueFromSetup}>
            Continue to add-ons · {inr(totalSpace + totalSmartBoard)}
          </button>
        </>
      )}

      {stage === 'addons' && (
        <>
          <h1 id="pg-h">Add meals &amp; setup?</h1>
          <p className="sub">
            Optional per-session catering and room add-ons ({sessionCount} {sessionCount === 1 ? 'session' : 'sessions'}). Skip if you only need the space.
          </p>

          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={addonTab === 'meals'} onClick={() => setAddonTab('meals')}>
              Veg lunch &amp; Hi-tea
            </button>
            <button role="tab" aria-selected={addonTab === 'gear'} onClick={() => setAddonTab('gear')}>
              Room add-ons ({otherServices.length})
            </button>
          </div>

          {addonTab === 'meals' && (
            <ul className="list" style={{ marginBottom: 14 }}>
              {(
                [
                  { key: 'lunch' as MealKey, title: 'Veg lunch', item: mealOptions.lunch },
                  { key: 'hitea' as MealKey, title: 'Hi-tea', item: mealOptions.hitea },
                ] as const
              ).map(({ key, title: mTitle, item }) => {
                const qty = mealQty[key];
                const unavailable = !item || !item.is_available;
                return (
                  <li key={key} className="item meal-card" style={unavailable ? { opacity: 0.6 } : undefined}>
                    <div className="top">
                      <h3>{mTitle}</h3>
                      <strong className="num">{item ? inr(item.price_inr) : '—'}</strong>
                    </div>
                    <p>{item?.description ?? 'Freshly prepared pure-veg option from our kitchen.'}</p>
                    <div className="acts">
                      <span className="pill ok">Veg</span>
                      <span className="fine-d" style={{ margin: 0 }}>
                        Per serving / session
                      </span>
                      <span style={{ flex: 1 }} />
                      {!unavailable && (
                        <div className="step" role="group" aria-label={`${mTitle} quantity`}>
                          <button type="button" aria-label={`Less ${mTitle}`} disabled={qty <= 0} onClick={() => updateMealQty(key, qty - 1)}>
                            −
                          </button>
                          <output aria-live="polite">{qty}</output>
                          <button type="button" aria-label={`More ${mTitle}`} disabled={qty >= 50} onClick={() => updateMealQty(key, qty + 1)}>
                            +
                          </button>
                        </div>
                      )}
                    </div>
                    {qty > 0 && (
                      <div className="meal-time">
                        <label htmlFor={`rmt-${key}`}>Serving time</label>
                        <div className="field">
                          <select
                            id={`rmt-${key}`}
                            value={mealTime[key]}
                            onChange={(e) => setMealTime((t) => ({ ...t, [key]: e.target.value }))}
                          >
                            {slots.map((s) => (
                              <option key={s} value={s}>
                                {fmtSlot(s)}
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
          )}

          {addonTab === 'gear' && (
            <>
              <p className={`note ${smartBoard ? 'ok-note' : ''}`} style={{ margin: '0 0 10px' }}>
                Interactive Smart Board ({inr(smartBoardRate)}/hr):{' '}
                <strong>{smartBoard ? `Included (+${inr(smartBoardPerSession)}/session)` : 'Not selected'}</strong>{' '}
                <button type="button" className="linkish inline-edit" onClick={() => setStage('setup')}>
                  Change
                </button>
              </p>
              <ul className="list" style={{ marginBottom: 14 }}>
                {otherServices.map((s) => {
                const q = svcQty[s.id] ?? 0;
                return (
                  <li key={s.id} className="item">
                    <div className="top">
                      <h3>{s.name}</h3>
                      <strong className="num">
                        {inr(s.price_inr)} <span className="fine-d" style={{ margin: 0 }}>{s.unit_label}</span>
                      </strong>
                    </div>
                    <p>{s.description}</p>
                    <div className="acts">
                      <span className="pill">{s.category.replace('_', ' ')}</span>
                      <span style={{ flex: 1 }} />
                      <div className="step" role="group" aria-label={`${s.name} quantity`}>
                        <button
                          type="button"
                          aria-label={`Less ${s.name}`}
                          disabled={q <= 0}
                          onClick={() => setSvcQty((prev) => ({ ...prev, [s.id]: Math.max(0, q - 1) }))}
                        >
                          −
                        </button>
                        <output aria-live="polite">{q}</output>
                        <button
                          type="button"
                          aria-label={`More ${s.name}`}
                          disabled={q >= s.max_quantity}
                          onClick={() => setSvcQty((prev) => ({ ...prev, [s.id]: Math.min(s.max_quantity, q + 1) }))}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
              </ul>
            </>
          )}

          <div className="sum">
            <span>
              Space ({inr(totalSpace)}){totalSmartBoard > 0 ? ` + Smart Board (${inr(totalSmartBoard)})` : ''}{addonsTotal > 0 ? ` + Add-ons (${inr(addonsTotal)})` : ''}
            </span>
            <strong className="num">{inr(grandTotal)}</strong>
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
            {addonsPerSessionCount > 0 ? `Review request · ${inr(grandTotal)}` : 'Skip & review request'}
          </button>
          <div className="row split">
            <button type="button" className="linkish" onClick={() => setStage('setup')}>
              ← Back to schedule
            </button>
            {addonsPerSessionCount > 0 && (
              <button type="button" className="linkish" onClick={skipAddons}>
                Skip all add-ons
              </button>
            )}
          </div>
        </>
      )}

      {stage === 'review' && (
        <>
          <h1 id="pg-h">Review request.</h1>
          <p className="sub">Confirm your scope, dates, and estimated quote before submitting for approval.</p>

          <div className="review-box">
            <div className="review-row">
              <span>Scope</span>
              <strong>
                {scope === 'full'
                  ? 'Full room (48 seats)'
                  : `Bulk (${effectiveSeats} seats${customSeats ? `: ${[...selected].sort((a, b) => a - b).map(seatCode).join(', ')}` : ''})`}
              </strong>
            </div>
            <div className="review-row">
              <span>Organisation</span>
              <strong>{org.trim()}</strong>
            </div>
            <div className="review-row">
              <span>Session title</span>
              <strong>{title.trim()}</strong>
            </div>
            <div className="review-row">
              <span>Schedule</span>
              <strong>
                {scheduleMode === 'single'
                  ? fmtDay(`${startDate}T12:00:00Z`)
                  : `${fmtDay(`${startDate}T12:00:00Z`)} – ${fmtDay(`${effectiveEndDate}T12:00:00Z`)} (${selectedDayNames})`}
              </strong>
            </div>
            <div className="review-row">
              <span>Time &amp; sessions</span>
              <strong className="num">
                {fmtSlot(startTime)} – {fmtSlot(endTime)} IST · {sessionCount}×
              </strong>
            </div>

            <div className="review-sep" />

            <div className="review-row">
              <span>
                Space charges ({scope === 'full' ? `${inr(ROOM_HOURLY)}/hr` : `${effectiveSeats} × ${inr(BULK_SEAT_HOURLY)}/hr`} × {actualHours}h × {sessionCount})
              </span>
              <strong className="num">{inr(totalSpace)}</strong>
            </div>

            {smartBoard ? (
              <div className="review-row">
                <span>
                  Interactive Smart Board ({inr(smartBoardRate)}/hr × {actualHours}h × {sessionCount})
                </span>
                <strong className="num">{inr(totalSmartBoard)}</strong>
              </div>
            ) : (
              <div className="review-row muted-row">
                <span>
                  Interactive Smart Board{' '}
                  <button type="button" className="linkish inline-edit" onClick={() => setStage('setup')}>
                    Add ({inr(smartBoardRate)}/hr)
                  </button>
                </span>
                <span>Not selected</span>
              </div>
            )}

            {selectedMeals.length > 0 ? (
              <>
                {selectedMeals.map((m) => (
                  <div key={m.key} className="review-row">
                    <span>
                      {m.label} × {m.qty} ({fmtSlot(m.servingTime)}) × {sessionCount}
                    </span>
                    <strong className="num">{inr(m.lineTotal * sessionCount)}</strong>
                  </div>
                ))}
              </>
            ) : null}

            {selectedServices.length > 0 ? (
              <>
                {selectedServices.map((s) => (
                  <div key={s.item.id} className="review-row">
                    <span>
                      {s.item.name} × {s.qty} × {sessionCount}
                    </span>
                    <strong className="num">{inr(s.lineTotal * sessionCount)}</strong>
                  </div>
                ))}
              </>
            ) : null}

            {addonsPerSessionCount === 0 && (
              <div className="review-row muted-row">
                <span>
                  Add-ons{' '}
                  <button type="button" className="linkish inline-edit" onClick={() => setStage('addons')}>
                    Add
                  </button>
                </span>
                <span>None selected</span>
              </div>
            )}

            <div className="review-sep" />

            <div className="review-row review-total">
              <span>Estimated total</span>
              <strong className="num">{inr(grandTotal)}</strong>
            </div>
          </div>

          <div className="policy-box">
            <strong>Approval &amp; cancellation policy</strong>
            <p>
              We review availability and confirm your quote within 1 day. No payment is charged now — once approved, pay via My Bookings. {CANCELLATION_POLICY}
            </p>
          </div>

          <p className="err" role="alert">
            {err}
          </p>
          <LoadingButton loading={busy} loadingLabel="Sending request…" onClick={submitRequest}>
            {`Submit request · ${inr(grandTotal)}`}
          </LoadingButton>
          <div className="row split">
            <button type="button" className="linkish" disabled={busy} onClick={() => setStage('addons')}>
              ← Back to add-ons
            </button>
          </div>
        </>
      )}
    </Panel>
  );
}
