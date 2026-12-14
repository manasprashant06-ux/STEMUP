import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, useAuth } from '../lib/auth';
import { ADMIN_PHONE, ADMIN_TEL, inr } from '../lib/data';
import { fmtRange } from '../lib/format';
import { usePage } from '../lib/usePage';
import { Panel } from '../ui/Panel';
import type { MockBooking } from '../lib/mock';

interface Food {
  id: string;
  name: string;
  category: string;
  description: string;
  price_inr: number;
  is_vegetarian: boolean;
  daily_remaining: number;
  is_available: boolean;
}
interface Svc {
  id: string;
  name: string;
  category: string;
  description: string;
  price_inr: number;
  unit_label: string;
  max_quantity: number;
  is_available: boolean;
}

function buildBookingServingSlots(booking?: MockBooking): { iso: string; label: string }[] {
  if (!booking) return [];
  const now = Date.now();
  const s = new Date(booking.start_at).getTime();
  const e = new Date(booking.end_at).getTime();
  const out: { iso: string; label: string }[] = [];
  if (s <= now + 30 * 60_000 && e > now) {
    out.push({ iso: 'now', label: 'Serve now (~15 mins · On spot)' });
  }
  const last = Math.max(s, e - 30 * 60_000);
  for (let t = Math.max(s, now); t <= last; t += 30 * 60_000) {
    const d = new Date(t);
    const label = d
      .toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true })
      .replace(':00', '')
      .toUpperCase();
    out.push({ iso: d.toISOString(), label });
  }
  return out.length > 0 ? out : [{ iso: booking.start_at, label: 'Start of session' }];
}

export function Services() {
  const user = useAuth((s) => s.user);
  const nav = useNavigate();
  usePage({ page: 'services', chapter: 1, shiftX: 0.28, shiftY: 0.12 });

  const [tab, setTab] = useState<'food' | 'addons'>('food');
  const [food, setFood] = useState<Food[]>([]);
  const [svc, setSvc] = useState<Svc[]>([]);
  const [cat, setCat] = useState('All');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [bookings, setBookings] = useState<MockBooking[]>([]);
  const [target, setTarget] = useState('');
  const [servingTime, setServingTime] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');

  useEffect(() => {
    api<{ shamianaItems: Svc[]; foodItems: Food[] }>('/services/catalog')
      .then((r) => {
        setFood(r.foodItems ?? []);
        setSvc(r.shamianaItems ?? []);
      })
      .catch((e) => setErr(e.message));
  }, []);

  useEffect(() => {
    if (!user) return;
    api<{ bookings: MockBooking[] }>('/bookings/my')
      .then((r) => {
        const up = r.bookings.filter((b) => ['confirmed', 'pending', 'awaiting_payment'].includes(b.status) && new Date(b.end_at) > new Date());
        setBookings(up);
        setTarget((t) => t || up[0]?.id || '');
      })
      .catch(() => undefined);
  }, [user]);

  const targetBooking = useMemo(() => bookings.find((b) => b.id === target), [bookings, target]);
  const servingSlots = useMemo(() => buildBookingServingSlots(targetBooking), [targetBooking]);

  useEffect(() => {
    if (servingSlots.length > 0 && !servingSlots.some((s) => s.iso === servingTime)) {
      setServingTime(servingSlots[0].iso);
    }
  }, [servingSlots, servingTime]);

  const cats = useMemo(() => ['All', ...Array.from(new Set(food.map((f) => f.category)))], [food]);
  const shownFood = food.filter((f) => cat === 'All' || f.category === cat);
  const foodIds = useMemo(() => new Set(food.map((f) => f.id)), [food]);
  const svcIds = useMemo(() => new Set(svc.map((s) => s.id)), [svc]);

  const targetHours = useMemo(() => {
    if (!targetBooking) return 1;
    return Math.max(1, Math.round((new Date(targetBooking.end_at).getTime() - new Date(targetBooking.start_at).getTime()) / 3600000));
  }, [targetBooking]);

  const price = (id: string) => {
    const f = food.find((x) => x.id === id);
    if (f) return f.price_inr;
    const s = svc.find((x) => x.id === id);
    if (!s) return 0;
    return s.unit_label === 'per hour' ? s.price_inr * targetHours : s.price_inr;
  };
  const count = Object.values(cart).reduce((a, b) => a + b, 0);
  const foodItemsInCart = Object.entries(cart).filter(([id, q]) => q > 0 && foodIds.has(id));
  const svcItemsInCart = Object.entries(cart).filter(([id, q]) => q > 0 && svcIds.has(id));
  const total = Object.entries(cart).reduce((a, [id, q]) => a + price(id) * q, 0);
  const set = (id: string, q: number) => setCart((c) => ({ ...c, [id]: Math.max(0, q) }));

  const attach = async () => {
    setErr('');
    if (!user) return nav(`/login?next=${encodeURIComponent('/services')}`);
    if (!target) return setErr('You need an upcoming booking to attach this to. Book a seat or room first.');
    setBusy(true);
    try {
      if (foodItemsInCart.length > 0) {
        if (servingTime === 'now') {
          await api('/venue/orders', {
            bookingId: target,
            serveMode: 'now',
            notes: notes.trim() || undefined,
            foodItems: foodItemsInCart.map(([foodItemId, quantity]) => ({ foodItemId, quantity })),
          });
        } else {
          await api('/food/orders', {
            bookingId: target,
            servingTime: servingTime || targetBooking?.start_at || new Date().toISOString(),
            notes: notes.trim() || undefined,
            items: foodItemsInCart.map(([foodItemId, quantity]) => ({ foodItemId, quantity })),
          });
        }
      }
      if (svcItemsInCart.length > 0) {
        await api('/services/shamiana-orders', {
          bookingId: target,
          notes: notes.trim() || undefined,
          items: svcItemsInCart.map(([serviceItemId, quantity]) => ({ serviceItemId, quantity })),
        });
      }
      setDone(targetBooking ? `${targetBooking.booking_code} · ${fmtRange(targetBooking.start_at, targetBooking.end_at)}` : 'your booking');
      setCart({});
      setNotes('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not add that. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Panel>
        <div className="ticket" aria-live="polite">
          <span className="pill ok" style={{ marginBottom: 10 }}>Order added</span>
          <h1 id="pg-h">On its way.</h1>
          <p className="sub">Added to {done}. View updated totals and serving details anytime in My Bookings.</p>
          <div className="row">
            <Link className="btn btn-amber" to="/bookings">
              My Bookings
            </Link>
            <button className="btn btn-ghost" onClick={() => setDone('')}>
              Order more
            </button>
          </div>
        </div>
      </Panel>
    );
  }

  return (
    <Panel>
      <h1 id="pg-h">Add ons.</h1>
      <p className="sub">
        Homemade Karnataka veg meals, hi-tea, or room equipment attached straight to your booking. At the venue now?{' '}
        <Link to="/venue?tab=issue" className="linkish">
          Report an issue
        </Link>{' '}
        or call <a href={ADMIN_TEL} className="num">{ADMIN_PHONE}</a>.
      </p>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'food'} onClick={() => setTab('food')}>
          Food and drinks
        </button>
        <button role="tab" aria-selected={tab === 'addons'} onClick={() => setTab('addons')}>
          Room add-ons
        </button>
      </div>

      {tab === 'food' && (
        <div className="chips" role="group" aria-label="Category" style={{ marginBottom: 12 }}>
          {cats.map((c) => (
            <button key={c} type="button" className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>
              {c}
            </button>
          ))}
        </div>
      )}

      <ul className="list">
        {(tab === 'food' ? shownFood : svc).map((it) => {
          const f = it as Food & Svc;
          const off = tab === 'food' ? !f.is_available || f.daily_remaining <= 0 : !f.is_available;
          const max = tab === 'food' ? Math.min(20, f.daily_remaining) : f.max_quantity;
          const q = cart[it.id] ?? 0;
          return (
            <li key={it.id} className="item" style={off ? { opacity: 0.6 } : undefined}>
              <div className="top">
                <h3>{it.name}</h3>
                <strong className="num">
                  {inr(it.price_inr)}
                  {tab === 'addons' ? ` ${f.unit_label}` : ''}
                </strong>
              </div>
              <p>{it.description}</p>
              <div className="acts">
                {tab === 'food' && <span className={`pill ${f.is_vegetarian ? 'ok' : 'bad'}`}>{f.is_vegetarian ? 'Veg' : 'Non-veg'}</span>}
                {tab === 'food' && !off && f.daily_remaining <= 10 && <span className="pill wait">{f.daily_remaining} left today</span>}
                {off && <span className="pill dim">Not available today</span>}
                <span style={{ flex: 1 }} />
                {!off && (
                  <div className="step" role="group" aria-label={`${it.name} quantity`}>
                    <button type="button" aria-label={`Less ${it.name}`} disabled={q <= 0} onClick={() => set(it.id, q - 1)}>
                      −
                    </button>
                    <output aria-live="polite">{q}</output>
                    <button type="button" aria-label={`More ${it.name}`} disabled={q >= max} onClick={() => set(it.id, q + 1)}>
                      +
                    </button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {user && bookings.length > 0 && count > 0 && (
        <>
          <label htmlFor="tg">Add to booking</label>
          <div className="field">
            <select id="tg" value={target} onChange={(e) => setTarget(e.target.value)}>
              {bookings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.booking_code} · {fmtRange(b.start_at, b.end_at)}
                </option>
              ))}
            </select>
          </div>
          {foodItemsInCart.length > 0 && servingSlots.length > 0 && (
            <>
              <label htmlFor="st-srv">Serving time</label>
              <div className="field">
                <select id="st-srv" value={servingTime} onChange={(e) => setServingTime(e.target.value)}>
                  {servingSlots.map((s) => (
                    <option key={s.iso} value={s.iso}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
          <label htmlFor="srv-notes">
            Notes <span className="fine-d">(optional)</span>
          </label>
          <div className="field">
            <input id="srv-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Less sugar, serve at desk C3…" />
          </div>
        </>
      )}
      {user && bookings.length === 0 && count > 0 && (
        <p className="note">
          You have no upcoming booking yet.{' '}
          <Link to="/book" className="linkish">
            Book a seat
          </Link>{' '}
          first.
        </p>
      )}
      <p className="err" role="alert">
        {err}
      </p>
      <div className="sticky">
        <span>
          <strong className="num">{inr(total)}</strong>
          <br />
          <span className="fine-d">
            {count} {count === 1 ? 'item' : 'items'}
          </span>
        </span>
        <button className="btn btn-amber btn-lg" disabled={busy || count === 0} onClick={attach}>
          {busy ? 'Adding…' : count === 0 ? 'Pick something' : 'Add to booking'}
        </button>
      </div>
    </Panel>
  );
}
