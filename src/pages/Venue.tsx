import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, useAuth } from '../lib/auth';
import { ADMIN_PHONE, ADMIN_TEL, inr } from '../lib/data';
import { fmtRange, todayIST } from '../lib/format';
import { usePage } from '../lib/usePage';
import { Panel } from '../ui/Panel';
import type { MockBooking, SpotOrder, VenueIssue } from '../lib/mock';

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

interface SvcItem {
  id: string;
  name: string;
  category: string;
  description: string;
  price_inr: number;
  unit_label: string;
  max_quantity: number;
  is_available: boolean;
}

type VenueTab = 'food' | 'issue';
type RoleCtx = 'working' | 'hosting' | 'teaching' | 'attending';
type IssueCat = VenueIssue['category'];

const ROLES: { key: RoleCtx; label: string; spotHint: string }[] = [
  { key: 'working', label: 'Working', spotHint: 'Desk C1' },
  { key: 'teaching', label: 'Teaching', spotHint: 'Front Podium / Smart Board' },
  { key: 'hosting', label: 'Hosting', spotHint: 'Stage / Event Hall' },
  { key: 'attending', label: 'Attending', spotHint: 'Audience / Batch seat' },
];

const ISSUE_CATS: { key: IssueCat; label: string; placeholder: string }[] = [
  { key: 'wifi', label: 'Wi-Fi / Ethernet', placeholder: 'e.g. Ethernet port at Desk C1 has no link, or Wi-Fi dropping…' },
  { key: 'power_desk', label: 'Power / Desk / AC', placeholder: 'e.g. Power strip under desk not working, AC cooling too low/high…' },
  { key: 'av_board', label: 'Smart Board / AV / Mic', placeholder: 'e.g. Smart Board stylus missing, HDMI casting issue, mic battery low…' },
  { key: 'cleanliness', label: 'Washroom / Cleaning', placeholder: 'e.g. Desk cleanup needed, washroom refills…' },
  { key: 'food_order', label: 'Food / Beverage', placeholder: 'e.g. Water dispenser empty, order delayed, missing spoon…' },
  { key: 'other', label: 'Other / Urgent', placeholder: 'Tell us what you need at your spot…' },
];

const ISSUE_TONE: Record<VenueIssue['status'], [string, string]> = {
  open: ['Open', 'wait'],
  in_progress: ['In progress', 'ok'],
  resolved: ['Resolved', 'dim'],
};

const ORDER_TONE: Record<SpotOrder['status'], [string, string]> = {
  received: ['Sent to kitchen', 'wait'],
  preparing: ['Preparing', 'wait'],
  delivered: ['Delivered', 'ok'],
};

function bookingSpotLabel(b: MockBooking): string {
  if (b.booking_type === 'event' || (b.booking_type as string) === 'weekend_event') return 'Stage & Event Hall';
  if (b.is_full_room) return 'Whole room (48 seats)';
  const codes = b.seat_codes?.length ? b.seat_codes.join(', ') : b.seats?.map((s) => s.seat_code).join(', ') ?? '';
  return codes ? `Desk ${codes}` : `${b.seat_count} desk(s)`;
}

function defaultRoleForBooking(b?: MockBooking): RoleCtx {
  if (!b) return 'working';
  if (b.booking_type === 'event' || (b.booking_type as string) === 'weekend_event') return 'hosting';
  if (b.booking_type.startsWith('institutional')) return 'teaching';
  return 'working';
}

function buildTodaySlots(booking?: MockBooking): { iso: string; label: string }[] {
  const now = Date.now();
  const baseStart = booking ? Math.max(now, new Date(booking.start_at).getTime()) : now;
  const day = todayIST();
  const closing = new Date(`${day}T21:30:00+05:30`).getTime();
  const limit = booking ? Math.min(new Date(booking.end_at).getTime() - 15 * 60_000, closing) : closing;
  const startRounded = Math.ceil(baseStart / (30 * 60_000)) * (30 * 60_000);
  const out: { iso: string; label: string }[] = [];
  for (let t = startRounded; t <= limit && out.length < 18; t += 30 * 60_000) {
    const d = new Date(t);
    const label = d
      .toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true })
      .replace(':00', '')
      .toUpperCase();
    out.push({ iso: d.toISOString(), label });
  }
  return out;
}

export function Venue() {
  const [sp, setSp] = useSearchParams();
  const user = useAuth((s) => s.user);
  usePage({ page: 'venue', chapter: 1, shiftX: 0.22, shiftY: 0.14, lit: true });

  const initialTab: VenueTab = sp.get('tab') === 'issue' ? 'issue' : 'food';
  const [tab, setTab] = useState<VenueTab>(initialTab);
  useEffect(() => {
    const t = sp.get('tab');
    if (t === 'issue' || t === 'food') setTab(t);
  }, [sp]);

  const [food, setFood] = useState<FoodItem[]>([]);
  const [svc, setSvc] = useState<SvcItem[]>([]);
  const [bookings, setBookings] = useState<MockBooking[]>([]);
  const [issues, setIssues] = useState<VenueIssue[]>([]);
  const [spotOrders, setSpotOrders] = useState<SpotOrder[]>([]);

  // Session context
  const [bookingId, setBookingId] = useState(sp.get('booking') ?? '');
  const [roleCtx, setRoleCtx] = useState<RoleCtx>('working');
  const [spot, setSpot] = useState('Desk C1');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');

  // On-spot order state
  const [cat, setCat] = useState('All');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [serveMode, setServeMode] = useState<'now' | 'scheduled'>('now');
  const [servingTime, setServingTime] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderErr, setOrderErr] = useState('');
  const [placedOrder, setPlacedOrder] = useState<SpotOrder | null>(null);

  // Issue state
  const [issueCat, setIssueCat] = useState<IssueCat>('wifi');
  const [urgency, setUrgency] = useState<'normal' | 'urgent'>('normal');
  const [issueDesc, setIssueDesc] = useState('');
  const [issueBusy, setIssueBusy] = useState(false);
  const [issueErr, setIssueErr] = useState('');
  const [loggedIssue, setLoggedIssue] = useState<VenueIssue | null>(null);

  const loadCatalogAndVenue = () => {
    api<{ foodItems: FoodItem[]; shamianaItems: SvcItem[] }>('/services/catalog')
      .then((r) => {
        setFood(r.foodItems ?? []);
        setSvc(r.shamianaItems ?? []);
      })
      .catch(() => undefined);
    api<{ issues: VenueIssue[]; spotOrders: SpotOrder[] }>('/venue/state')
      .then((r) => {
        setIssues(r.issues ?? []);
        setSpotOrders(r.spotOrders ?? []);
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    loadCatalogAndVenue();
  }, []);

  useEffect(() => {
    if (!user) {
      setBookings([]);
      return;
    }
    setGuestName((v) => v || user.fullName || '');
    setGuestPhone((v) => v || user.phone || '');
    api<{ bookings: MockBooking[] }>('/bookings/my')
      .then((r) => {
        const nowMs = Date.now();
        const activeOrToday = r.bookings
          .filter((b) => ['confirmed', 'awaiting_payment', 'pending'].includes(b.status) && new Date(b.end_at).getTime() > nowMs)
          .sort((a, b) => {
            const aLive = new Date(a.start_at).getTime() <= nowMs ? 0 : 1;
            const bLive = new Date(b.start_at).getTime() <= nowMs ? 0 : 1;
            return aLive - bLive || a.start_at.localeCompare(b.start_at);
          });
        setBookings(activeOrToday);
        const requestedId = sp.get('booking');
        const chosen =
          (requestedId && activeOrToday.find((x) => x.id === requestedId)) ||
          activeOrToday.find((x) => x.status === 'confirmed' && new Date(x.start_at).getTime() <= nowMs) ||
          activeOrToday[0];
        if (chosen) {
          setBookingId(chosen.id);
          setRoleCtx(defaultRoleForBooking(chosen));
          setSpot(bookingSpotLabel(chosen));
        }
      })
      .catch(() => undefined);
  }, [user, sp]);

  const activeBooking = useMemo(() => bookings.find((b) => b.id === bookingId), [bookings, bookingId]);
  const isLiveBooking = useMemo(() => {
    if (!activeBooking) return false;
    const n = Date.now();
    return activeBooking.status === 'confirmed' && new Date(activeBooking.start_at).getTime() <= n && new Date(activeBooking.end_at).getTime() >= n;
  }, [activeBooking]);

  const onSelectBooking = (nextId: string) => {
    setBookingId(nextId);
    const bk = bookings.find((b) => b.id === nextId);
    if (bk) {
      setRoleCtx(defaultRoleForBooking(bk));
      setSpot(bookingSpotLabel(bk));
    } else {
      setSpot(ROLES.find((r) => r.key === roleCtx)?.spotHint ?? 'LocalHost workspace');
    }
  };

  const slots = useMemo(() => buildTodaySlots(activeBooking), [activeBooking]);
  useEffect(() => {
    if (slots.length > 0 && !slots.some((s) => s.iso === servingTime)) {
      setServingTime(slots[0].iso);
    }
  }, [slots, servingTime]);

  const foodCats = useMemo(() => ['All', ...Array.from(new Set(food.map((f) => f.category))), 'Room gear'], [food]);
  const foodIds = useMemo(() => new Set(food.map((f) => f.id)), [food]);
  const svcIds = useMemo(() => new Set(svc.map((s) => s.id)), [svc]);

  const activeHours = useMemo(() => {
    if (!activeBooking) return 1;
    return Math.max(1, Math.round((new Date(activeBooking.end_at).getTime() - new Date(activeBooking.start_at).getTime()) / 3600_000));
  }, [activeBooking]);

  const itemUnitPrice = (id: string) => {
    const f = food.find((x) => x.id === id);
    if (f) return f.price_inr;
    const s = svc.find((x) => x.id === id);
    if (!s) return 0;
    return s.unit_label === 'per hour' ? s.price_inr * activeHours : s.price_inr;
  };

  const shownItems = useMemo(() => {
    if (cat === 'Room gear') return svc.map((s) => ({ kind: 'service' as const, data: s }));
    return food
      .filter((f) => cat === 'All' || f.category === cat)
      .map((f) => ({ kind: 'food' as const, data: f }));
  }, [cat, food, svc]);

  const itemCount = Object.values(cart).reduce((a, b) => a + b, 0);
  const cartTotal = Object.entries(cart).reduce((a, [id, q]) => a + itemUnitPrice(id) * q, 0);
  const setQty = (id: string, q: number) => setCart((prev) => ({ ...prev, [id]: Math.max(0, q) }));

  const placeSpotOrder = async () => {
    setOrderErr('');
    if (!spot.trim()) return setOrderErr('Tell us your desk or area (e.g. Desk C1 or Podium) so we know where to bring it.');
    if (!user && guestName.trim().length < 2) return setOrderErr('Enter your name so our team can deliver to you.');
    const foodItems = Object.entries(cart)
      .filter(([id, q]) => q > 0 && foodIds.has(id))
      .map(([foodItemId, quantity]) => ({ foodItemId, quantity }));
    const serviceItems = Object.entries(cart)
      .filter(([id, q]) => q > 0 && svcIds.has(id))
      .map(([serviceItemId, quantity]) => ({ serviceItemId, quantity }));
    if (foodItems.length === 0 && serviceItems.length === 0) return setOrderErr('Pick at least one item first.');

    setOrderBusy(true);
    try {
      const ord = await api<SpotOrder>('/venue/orders', {
        bookingId: activeBooking?.id ?? null,
        spot: spot.trim(),
        roleContext: roleCtx,
        serveMode,
        servingTime: serveMode === 'scheduled' ? servingTime : undefined,
        notes: orderNotes.trim() || undefined,
        customerName: guestName.trim() || undefined,
        foodItems,
        serviceItems,
      });
      setPlacedOrder(ord);
      setCart({});
      setOrderNotes('');
      loadCatalogAndVenue();
    } catch (e) {
      setOrderErr(e instanceof Error ? e.message : 'Could not place on-spot order.');
    } finally {
      setOrderBusy(false);
    }
  };

  const submitIssue = async () => {
    setIssueErr('');
    if (!spot.trim()) return setIssueErr('Add your desk or room area so our team knows where to come.');
    if (issueDesc.trim().length < 5) return setIssueErr('Describe the issue briefly (at least 5 characters).');
    setIssueBusy(true);
    try {
      const iss = await api<VenueIssue>('/venue/issues', {
        bookingId: activeBooking?.id ?? null,
        spot: spot.trim(),
        roleContext: roleCtx,
        category: issueCat,
        urgency,
        description: issueDesc.trim(),
        contactName: guestName.trim() || undefined,
        contactPhone: guestPhone.trim() || undefined,
      });
      setLoggedIssue(iss);
      setIssueDesc('');
      setUrgency('normal');
      loadCatalogAndVenue();
    } catch (e) {
      setIssueErr(e instanceof Error ? e.message : 'Could not report issue.');
    } finally {
      setIssueBusy(false);
    }
  };

  const switchTab = (next: VenueTab) => {
    setTab(next);
    setSp((prev) => {
      const n = new URLSearchParams(prev);
      n.set('tab', next);
      return n;
    });
  };

  const selectedCatMeta = ISSUE_CATS.find((c) => c.key === issueCat) ?? ISSUE_CATS[0];

  return (
    <Panel cls="wide">
      <h1 id="pg-h">At the venue.</h1>
      <p className="sub">Already working, teaching, or hosting at LocalHost? Order food right to your spot or report any issue.</p>

      <div className="hotline-bar">
        <div>
          <span className="fine-d" style={{ margin: 0, display: 'block', fontWeight: 700 }}>
            Admin &amp; front desk support
          </span>
          <span style={{ fontSize: 14 }}>Need immediate help at the workspace? Call or WhatsApp admin directly.</span>
        </div>
        <a className="btn btn-amber btn-sm num" href={ADMIN_TEL}>
          {ADMIN_PHONE}
        </a>
      </div>

      {/* Active session / location context */}
      <div className="bulk-row" style={{ marginBottom: 14 }}>
        {user && bookings.length > 0 && (
          <>
            <label htmlFor="vn-bk" style={{ marginTop: 0 }}>
              Active or upcoming booking
            </label>
            <div className="field" style={{ marginBottom: 10 }}>
              <select id="vn-bk" value={bookingId} onChange={(e) => onSelectBooking(e.target.value)}>
                {bookings.map((b) => {
                  const liveNow = b.status === 'confirmed' && new Date(b.start_at).getTime() <= Date.now() && new Date(b.end_at).getTime() >= Date.now();
                  return (
                    <option key={b.id} value={b.id}>
                      {liveNow ? 'LIVE NOW · ' : ''}
                      {b.booking_code} · {bookingSpotLabel(b)} · {fmtRange(b.start_at, b.end_at)}
                    </option>
                  );
                })}
                <option value="">At the venue without linking a booking (walk-in / attendee)</option>
              </select>
            </div>
          </>
        )}

        <div className="two" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div>
            <label htmlFor="vn-spot" style={{ marginTop: 0 }}>
              Your spot / desk
            </label>
            <div className="field">
              <input id="vn-spot" value={spot} onChange={(e) => setSpot(e.target.value)} placeholder="Desk C1, Podium, Event Hall…" />
            </div>
          </div>
          <div>
            <label style={{ marginTop: 0 }}>What are you doing?</label>
            <div className="chips" role="radiogroup" aria-label="Activity at venue" style={{ gap: 6 }}>
              {ROLES.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  role="radio"
                  aria-checked={roleCtx === r.key}
                  aria-pressed={roleCtx === r.key}
                  className="chip"
                  style={{ minHeight: 34, padding: '0 10px', fontSize: 13 }}
                  onClick={() => {
                    setRoleCtx(r.key);
                    if (!activeBooking) setSpot(r.spotHint);
                  }}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {!user && (
          <div className="two" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 10 }}>
            <div>
              <label htmlFor="vn-gn" style={{ marginTop: 0 }}>
                Your name
              </label>
              <div className="field">
                <input id="vn-gn" value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder="Ananya R" />
              </div>
            </div>
            <div>
              <label htmlFor="vn-gp" style={{ marginTop: 0 }}>
                Phone <span className="fine-d">(optional)</span>
              </label>
              <div className="field">
                <input id="vn-gp" inputMode="tel" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} placeholder="98450 12345" />
              </div>
            </div>
          </div>
        )}

        {isLiveBooking && activeBooking && (
          <p className="note ok-note" style={{ marginTop: 10 }}>
            Live session active (<strong className="num">{activeBooking.booking_code}</strong> · {bookingSpotLabel(activeBooking)}). Orders add straight to your booking tab.
          </p>
        )}
      </div>

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'food'} onClick={() => switchTab('food')}>
          Order food on spot
        </button>
        <button role="tab" aria-selected={tab === 'issue'} onClick={() => switchTab('issue')}>
          Report an issue{issues.filter((i) => i.status !== 'resolved').length > 0 ? ` (${issues.filter((i) => i.status !== 'resolved').length})` : ''}
        </button>
      </div>

      {tab === 'food' && (
        <>
          {placedOrder ? (
            <div className="ticket" aria-live="polite" style={{ marginBottom: 16 }}>
              <div className="conf-pills">
                <span className="pill ok">Order received</span>
                <span className="pill wait">{placedOrder.serving_time}</span>
              </div>
              <h2 style={{ fontFamily: 'var(--display)', margin: '0 0 6px' }}>Kitchen notified.</h2>
              <p className="sub">We're preparing your items for {placedOrder.spot}.</p>
              <div className="stub">
                <div>
                  <span className="k">Order code</span>
                  <strong className="num">{placedOrder.order_code}</strong>
                </div>
                <div>
                  <span className="k">Deliver to</span>
                  <strong>{placedOrder.spot}</strong>
                </div>
                <div>
                  <span className="k">Serving</span>
                  <strong>{placedOrder.serving_time}</strong>
                </div>
                <div>
                  <span className="k">Total &amp; billing</span>
                  <strong className="num">
                    {inr(placedOrder.total_inr)} · {placedOrder.payment_mode === 'booking_tab' ? `Added to ${placedOrder.booking_code}` : 'Pay at desk / UPI'}
                  </strong>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <span className="k">Items</span>
                  <strong>{placedOrder.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}</strong>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <span className="k">Admin contact</span>
                  <a href={ADMIN_TEL} className="num" style={{ fontWeight: 700 }}>
                    {ADMIN_PHONE}
                  </a>
                </div>
              </div>
              <div className="row">
                <button type="button" className="btn btn-amber" onClick={() => setPlacedOrder(null)}>
                  Order more
                </button>
                {user && (
                  <Link className="btn btn-ghost" to="/bookings">
                    My Bookings
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="seg" role="radiogroup" aria-label="Delivery timing" style={{ marginBottom: 12 }}>
                <button type="button" role="radio" aria-checked={serveMode === 'now'} className={serveMode === 'now' ? 'on' : ''} onClick={() => setServeMode('now')}>
                  Serve now (~15 mins)
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={serveMode === 'scheduled'}
                  className={serveMode === 'scheduled' ? 'on' : ''}
                  disabled={slots.length === 0}
                  onClick={() => setServeMode('scheduled')}
                >
                  Schedule a time today
                </button>
              </div>

              {serveMode === 'scheduled' && slots.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  <label htmlFor="vn-st" style={{ marginTop: 0 }}>
                    Serving time today
                  </label>
                  <div className="field">
                    <select id="vn-st" value={servingTime} onChange={(e) => setServingTime(e.target.value)}>
                      {slots.map((s) => (
                        <option key={s.iso} value={s.iso}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="chips" role="group" aria-label="Menu filter" style={{ marginBottom: 12 }}>
                {foodCats.map((c) => (
                  <button key={c} type="button" className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>
                    {c}
                  </button>
                ))}
              </div>

              <ul className="list">
                {shownItems.map(({ kind, data }) => {
                  const f = data as FoodItem;
                  const s = data as SvcItem;
                  const off = kind === 'food' ? !f.is_available || f.daily_remaining <= 0 : !s.is_available;
                  const max = kind === 'food' ? Math.min(20, f.daily_remaining) : s.max_quantity;
                  const q = cart[data.id] ?? 0;
                  return (
                    <li key={data.id} className="item" style={off ? { opacity: 0.6 } : undefined}>
                      <div className="top">
                        <h3>{data.name}</h3>
                        <strong className="num">
                          {inr(data.price_inr)}
                          {kind === 'service' ? ` ${s.unit_label}` : ''}
                        </strong>
                      </div>
                      <p>{data.description}</p>
                      <div className="acts">
                        {kind === 'food' ? (
                          <>
                            <span className={`pill ${f.is_vegetarian ? 'ok' : 'bad'}`}>{f.is_vegetarian ? 'Veg' : 'Non-veg'}</span>
                            {!off && f.daily_remaining <= 10 && <span className="pill wait">{f.daily_remaining} left today</span>}
                          </>
                        ) : (
                          <span className="pill">{s.category.replace('_', ' ')}</span>
                        )}
                        {off && <span className="pill dim">Not available today</span>}
                        <span style={{ flex: 1 }} />
                        {!off && (
                          <div className="step" role="group" aria-label={`${data.name} quantity`}>
                            <button type="button" aria-label={`Less ${data.name}`} disabled={q <= 0} onClick={() => setQty(data.id, q - 1)}>
                              −
                            </button>
                            <output aria-live="polite">{q}</output>
                            <button type="button" aria-label={`More ${data.name}`} disabled={q >= max} onClick={() => setQty(data.id, q + 1)}>
                              +
                            </button>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {itemCount > 0 && (
                <>
                  <label htmlFor="vn-notes">
                    Notes for kitchen / front desk <span className="fine-d">(optional)</span>
                  </label>
                  <div className="field">
                    <input id="vn-notes" value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} placeholder="Less sugar, extra chutney, bring quietly…" />
                  </div>
                </>
              )}

              <p className="err" role="alert">
                {orderErr}
              </p>

              <div className="sticky">
                <span>
                  <strong className="num">{inr(cartTotal)}</strong>
                  <br />
                  <span className="fine-d">
                    {itemCount} {itemCount === 1 ? 'item' : 'items'} · {activeBooking ? `To ${activeBooking.booking_code}` : 'Pay at desk'}
                  </span>
                </span>
                <button type="button" className="btn btn-amber btn-lg" disabled={orderBusy || itemCount === 0} onClick={placeSpotOrder}>
                  {orderBusy ? 'Sending…' : itemCount === 0 ? 'Pick items' : serveMode === 'now' ? 'Order now' : 'Place order'}
                </button>
              </div>
            </>
          )}

          {spotOrders.length > 0 && (
            <div style={{ marginTop: 22 }}>
              <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '0 0 10px' }}>Your on-spot orders</h2>
              <ul className="list">
                {spotOrders.map((o) => {
                  const [lbl, tone] = ORDER_TONE[o.status] ?? [o.status, 'wait'];
                  return (
                    <li key={o.id} className="item">
                      <div className="top">
                        <div>
                          <h3 style={{ fontSize: 18 }}>
                            {o.order_code} · {o.spot}
                          </h3>
                          <span className="fine-d" style={{ margin: 0 }}>
                            {o.serving_time} · {o.items.map((x) => `${x.name} × ${x.quantity}`).join(', ')}
                          </span>
                        </div>
                        <div className="pill-row">
                          <span className={`pill ${tone}`}>{lbl}</span>
                          <span className="pill num">{inr(o.total_inr)}</span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}

      {tab === 'issue' && (
        <>
          {loggedIssue && (
            <div className="note ok-note" role="status" style={{ marginBottom: 14 }}>
              <strong>Issue {loggedIssue.issue_code} sent to admin desk</strong> for {loggedIssue.spot}. Call{' '}
              <a href={ADMIN_TEL} className="num" style={{ fontWeight: 700 }}>
                {ADMIN_PHONE}
              </a>{' '}
              if you need someone immediately.
            </div>
          )}

          <label style={{ marginTop: 0 }}>What needs fixing?</label>
          <div className="chips" role="radiogroup" aria-label="Issue category" style={{ marginBottom: 12 }}>
            {ISSUE_CATS.map((c) => (
              <button
                key={c.key}
                type="button"
                role="radio"
                aria-checked={issueCat === c.key}
                aria-pressed={issueCat === c.key}
                className="chip"
                onClick={() => {
                  setIssueCat(c.key);
                  setIssueErr('');
                }}
              >
                {c.label}
              </button>
            ))}
          </div>

          <label>Urgency</label>
          <div className="seg" role="radiogroup" aria-label="Issue urgency">
            <button type="button" role="radio" aria-checked={urgency === 'normal'} className={urgency === 'normal' ? 'on' : ''} onClick={() => setUrgency('normal')}>
              Standard
            </button>
            <button type="button" role="radio" aria-checked={urgency === 'urgent'} className={urgency === 'urgent' ? 'on' : ''} onClick={() => setUrgency('urgent')}>
              Urgent · happening now
            </button>
          </div>

          <label htmlFor="iss-desc">Details</label>
          <div className="field">
            <textarea
              id="iss-desc"
              value={issueDesc}
              onChange={(e) => {
                setIssueDesc(e.target.value);
                setIssueErr('');
              }}
              placeholder={selectedCatMeta.placeholder}
            />
          </div>

          {user && (
            <>
              <label htmlFor="iss-ph">
                Phone for quick callback <span className="fine-d">(optional)</span>
              </label>
              <div className="field">
                <input id="iss-ph" inputMode="tel" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} placeholder="98450 12345" />
              </div>
            </>
          )}

          <p className="err" role="alert">
            {issueErr}
          </p>

          <div className="row">
            <button type="button" className="btn btn-amber btn-lg" disabled={issueBusy} onClick={submitIssue}>
              {issueBusy ? 'Sending…' : 'Send issue to admin'}
            </button>
            <a className="btn btn-ghost btn-lg" href={ADMIN_TEL}>
              Call {ADMIN_PHONE}
            </a>
          </div>

          {issues.length > 0 && (
            <div style={{ marginTop: 22 }}>
              <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '0 0 10px' }}>Your reported issues</h2>
              <ul className="list">
                {issues.map((iss) => {
                  const [lbl, tone] = ISSUE_TONE[iss.status] ?? [iss.status, 'wait'];
                  return (
                    <li key={iss.id} className="item">
                      <div className="top">
                        <div>
                          <h3 style={{ fontSize: 18 }}>
                            {ISSUE_CATS.find((c) => c.key === iss.category)?.label ?? iss.category} · {iss.spot}
                          </h3>
                          <span className="fine-d" style={{ margin: 0 }}>
                            <strong className="num">{iss.issue_code}</strong> · {iss.role_context}
                          </span>
                        </div>
                        <div className="pill-row">
                          {iss.urgency === 'urgent' && <span className="pill bad">Urgent</span>}
                          <span className={`pill ${tone}`}>{lbl}</span>
                        </div>
                      </div>
                      <p>{iss.description}</p>
                      {iss.admin_note && (
                        <p className="note" style={{ marginTop: 2 }}>
                          <strong>Admin:</strong> {iss.admin_note}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
