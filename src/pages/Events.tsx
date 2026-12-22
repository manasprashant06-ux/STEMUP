import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { api, useAuth } from '../lib/auth';
import { ADMIN_PHONE, ADMIN_TEL, CANCELLATION_POLICY, EVENT_FULL, EVENT_HALF, inr } from '../lib/data';
import { ampm, fmtDay, fmtRange, fmtTime, hhmm, istIso, todayIST } from '../lib/format';
import { usePage } from '../lib/usePage';
import { Panel } from '../ui/Panel';
import type { MockBooking } from '../lib/mock';

interface Ev {
  id: string;
  booking_id?: string;
  name?: string;
  event_name?: string;
  event_type?: string;
  category: string;
  description: string;
  start_at: string;
  end_at: string;
  ticket_price_inr: number;
  capacity?: number;
  public_capacity?: number;
  tickets_sold?: number;
  registered_count?: number;
  organizer_name: string;
  banner_url?: string | null;
  theme_category?: string | null;
  hackathon_mode?: string | null;
  prize_pool?: string | null;
  max_teams?: number | null;
  max_team_size?: number | null;
  registered_teams_count?: number | null;
}

interface MyHackathonItem {
  id: string;
  booking_code: string;
  event_name: string;
  theme_category: string;
  mode: string;
  status: string;
  is_published: boolean;
  start_at: string;
  end_at: string;
  max_teams: number;
  registered_teams_count: number;
}

interface MyHackathonTeamItem {
  team_id: string;
  hackathon_booking_id: string;
  team_name: string;
  team_status: string;
  event_name: string;
  theme_category: string;
  mode: string;
  team_size: number;
  start_at: string;
  end_at: string;
}

interface SavedTicket {
  code: string;
  eventId: string;
  eventName: string;
  category?: string;
  organizerName?: string;
  qty: number;
  ticketPriceInr?: number;
  totalPaidInr?: number;
  attendeeName?: string;
  attendeeEmail?: string;
  attendeePhone?: string;
  startAt?: string;
  endAt?: string;
  bookedAt?: string;
}

const CATS = ['Music', 'Workshop', 'Meetup', 'Exam', 'Art', 'Talk', 'Startup', 'Other'];

function nextWeekendDate(): string {
  const base = todayIST();
  const d = new Date(`${base}T12:00:00Z`);
  for (let i = 1; i <= 14; i++) {
    const n = new Date(d.getTime() + i * 86_400_000);
    const dow = n.getUTCDay();
    if (dow === 6 || dow === 0) return n.toISOString().slice(0, 10);
  }
  return base;
}

function isWeekendDate(isoDate: string): boolean {
  if (!isoDate) return false;
  const dow = new Date(`${isoDate}T12:00:00Z`).getUTCDay();
  return dow === 0 || dow === 6;
}

export function Events() {
  const [sp, setSp] = useSearchParams();
  const rawTab = sp.get('tab');
  const tab = rawTab === 'bookings' || rawTab === 'tickets' ? 'bookings' : 'go';
  const nav = useNavigate();
  const user = useAuth((s) => s.user);
  const authReady = useAuth((s) => s.ready);
  usePage({ page: 'events', chapter: 2, shiftX: 0.26, shiftY: 0.25, zoom: 1.12, lit: true });

  const [events, setEvents] = useState<Ev[] | null>(null);
  const [myPasses, setMyPasses] = useState<SavedTicket[]>([]);
  const [myHosted, setMyHosted] = useState<MockBooking[]>([]);
  const [myHackathons, setMyHackathons] = useState<MyHackathonItem[]>([]);
  const [myTeams, setMyTeams] = useState<MyHackathonTeamItem[]>([]);
  const [loadErr, setLoadErr] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [attName, setAttName] = useState(user?.fullName ?? '');
  const [attEmail, setAttEmail] = useState(user?.email ?? '');
  const [attPhone, setAttPhone] = useState(user?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ticket, setTicket] = useState<{ code: string; name: string; qty: number; qr: string; startAt?: string; endAt?: string; attendeeName?: string } | null>(null);

  // Initiate login immediately if a logged-out user opens "My Bookings".
  useEffect(() => {
    if (tab === 'bookings' && authReady && !user) {
      nav(`/login?next=${encodeURIComponent('/events?tab=bookings')}`, { replace: true });
    }
  }, [tab, authReady, user, nav]);

  useEffect(() => {
    if (user) {
      setAttName((v) => v || user.fullName || '');
      setAttEmail((v) => v || user.email || '');
      setAttPhone((v) => v || user.phone || '');
    }
  }, [user]);

  const loadEvents = () => {
    api<{ events: Ev[] }>('/events')
      .then((r) => setEvents(r.events))
      .catch((e) => setLoadErr(e.message));
  };

  const loadUserEventData = () => {
    if (!user) return;
    api<{ tickets: SavedTicket[] }>('/events/my-tickets')
      .then((r) => setMyPasses(r.tickets ?? []))
      .catch(() => undefined);
    api<{ requests: MockBooking[] }>('/events/my-requests')
      .then((r) => setMyHosted(r.requests ?? []))
      .catch(() => undefined);
    api<{ hostedHackathons: MyHackathonItem[]; registeredTeams: MyHackathonTeamItem[] }>('/hackathons/my')
      .then((r) => {
        setMyHackathons(r.hostedHackathons ?? []);
        setMyTeams(r.registeredTeams ?? []);
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    loadEvents();
  }, []);

  useEffect(() => {
    loadUserEventData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const openAuthTab = (target: 'bookings' | 'host') => {
    if (!user) {
      nav(`/login?next=${encodeURIComponent(`/events?tab=${target}`)}`);
      return;
    }
    setSp({ tab: target });
  };

  const toggleVisibility = async (bk: MockBooking) => {
    const nextPub = !bk.event_is_published;
    try {
      await api(`/events/${bk.id}/visibility`, { isPublished: nextPub });
      setMyHosted((list) => list.map((x) => (x.id === bk.id ? { ...x, event_is_published: nextPub } : x)));
      loadEvents();
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : 'Could not update visibility.');
    }
  };

  const buy = async (ev: Ev) => {
    const evId = ev.id ?? ev.booking_id ?? '';
    const evName = ev.name ?? ev.event_name ?? 'Event';
    if (!user) return nav(`/login?next=${encodeURIComponent('/events')}`);
    setErr('');
    if (attName.trim().length < 2) return setErr('Enter attendee name.');
    if (!attEmail.includes('@')) return setErr('Enter a valid email.');
    if (attPhone.trim().length < 8) return setErr('Enter an 8+ digit phone number.');
    setBusy(true);
    try {
      const r = await api<{ ticketCode: string; eventName: string }>(`/events/${evId}/register`, {
        attendeeName: attName.trim(),
        attendeeEmail: attEmail.trim(),
        attendeePhone: attPhone.trim(),
        quantity: qty,
      });
      setTicket({
        code: r.ticketCode,
        name: r.eventName || evName,
        qty,
        qr: await QRCode.toDataURL(r.ticketCode, { margin: 1, width: 240 }),
        startAt: ev.start_at,
        endAt: ev.end_at,
        attendeeName: attName.trim(),
      });
      setEvents((es) =>
        es &&
        es.map((x) =>
          (x.id ?? x.booking_id) === evId
            ? { ...x, tickets_sold: (x.tickets_sold ?? x.registered_count ?? 0) + qty }
            : x,
        ),
      );
      setOpen(null);
      loadUserEventData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not get the ticket. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const openSavedPass = async (t: SavedTicket) => {
    setTicket({
      code: t.code,
      name: t.eventName,
      qty: t.qty,
      qr: await QRCode.toDataURL(t.code, { margin: 1, width: 240 }),
      startAt: t.startAt,
      endAt: t.endAt,
      attendeeName: t.attendeeName,
    });
  };

  if (tab === 'bookings' && (!authReady || !user)) return null;

  return (
    <Panel cls="wide">
      <h1 id="pg-h">{tab === 'go' ? "What's on." : 'My event bookings.'}</h1>
      <p className="sub">
        {tab === 'go'
          ? <>Join a <mark className="hl-light">weekend event or hackathon</mark> and get a pass.</>
          : 'Your booked event tickets, hackathon team registrations, and entry QR passes.'}
      </p>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'go'} onClick={() => setSp({})}>
          What's on
        </button>
        <button role="tab" aria-selected={tab === 'bookings'} onClick={() => openAuthTab('bookings')}>
          My Bookings{user && (myPasses.length + myTeams.length) > 0 ? ` (${myPasses.length + myTeams.length})` : ''}
        </button>
      </div>

      {tab === 'go' && (
        <>
          {loadErr && (
            <p className="note bad" role="alert">
              {loadErr}
            </p>
          )}
          {!events && !loadErr && <p className="sub">Loading events…</p>}
          {events && events.length === 0 && <div className="empty">Nothing is scheduled yet. Host the first one.</div>}
          <ul className="list">
            {events?.map((ev) => {
              const evId = ev.id ?? ev.booking_id ?? '';
              const evName = ev.name ?? ev.event_name ?? 'Event';
              const isHackathon = ev.event_type === 'hackathon';
              const cap = ev.capacity ?? ev.public_capacity ?? 48;
              const sold = ev.tickets_sold ?? ev.registered_count ?? 0;
              const left = Math.max(0, cap - sold);
              const isOpen = open === evId;
              if (isHackathon) {
                const maxTeams = ev.max_teams ?? 12;
                const regTeams = ev.registered_teams_count ?? 0;
                const slotsLeft = Math.max(0, maxTeams - regTeams);
                return (
                  <li key={evId} className="item">
                    {ev.banner_url && (
                      <img src={ev.banner_url} alt={`${evName} banner`} className="hack-card-thumb" />
                    )}
                    <div className="top">
                      <h3>{evName}</h3>
                      <div className="pill-row">
                        <span className="pill wait">Hackathon</span>
                        <span className="pill">{ev.theme_category || ev.category}</span>
                        {ev.hackathon_mode && (
                          <span className="pill dim" style={{ textTransform: 'capitalize' }}>
                            {ev.hackathon_mode}
                          </span>
                        )}
                      </div>
                    </div>
                    <p>{ev.description}</p>
                    <div className="meta">
                      <span>
                        {fmtDay(ev.start_at)}, {fmtTime(ev.start_at)} to {fmtDay(ev.end_at)} {fmtTime(ev.end_at)}
                      </span>
                      <span>by {ev.organizer_name}</span>
                    </div>
                    <div className="bar" aria-hidden>
                      <i style={{ width: `${Math.min(100, (regTeams / Math.max(1, maxTeams)) * 100)}%` }} />
                    </div>
                    <div className="acts">
                      <span className="meta">
                        {ev.prize_pool ? `Prize: ${ev.prize_pool} · ` : ''}
                        {slotsLeft} of {maxTeams} team slots left
                      </span>
                      <span style={{ flex: 1 }} />
                      <Link className="btn btn-amber btn-sm" to={`/hackathons/${evId}`}>
                        View hackathon →
                      </Link>
                    </div>
                  </li>
                );
              }
              return (
                <li key={evId} className="item">
                  <div className="top">
                    <h3>{evName}</h3>
                    <span className="pill">{ev.category}</span>
                  </div>
                  <p>{ev.description}</p>
                  <div className="meta">
                    <span>
                      {fmtDay(ev.start_at)}, {fmtTime(ev.start_at)} to {fmtTime(ev.end_at)}
                    </span>
                    <span>by {ev.organizer_name}</span>
                  </div>
                  <div className="bar" aria-hidden>
                    <i style={{ width: `${Math.min(100, (sold / cap) * 100)}%` }} />
                  </div>
                  <div className="acts">
                    <span className="meta">{left > 0 ? `${left} of ${cap} left` : 'Sold out'}</span>
                    <span style={{ flex: 1 }} />
                    {!isOpen && (
                      <button
                        className="btn btn-amber btn-sm"
                        disabled={left <= 0}
                        onClick={() => {
                          if (!user) return nav(`/login?next=${encodeURIComponent('/events')}`);
                          setOpen(evId);
                          setQty(1);
                          setErr('');
                        }}
                      >
                        {left <= 0 ? 'Sold out' : ev.ticket_price_inr ? `Get ticket · ${inr(ev.ticket_price_inr)}` : 'Reserve free'}
                      </button>
                    )}
                  </div>
                  {isOpen && (
                    <div className="reg-box">
                      <div className="two" style={{ gridTemplateColumns: '1fr 1fr' }}>
                        <div>
                          <label htmlFor={`an-${evId}`}>Attendee name</label>
                          <div className="field">
                            <input id={`an-${evId}`} value={attName} onChange={(e) => setAttName(e.target.value)} placeholder="Your name" />
                          </div>
                        </div>
                        <div>
                          <label htmlFor={`ap-${evId}`}>Phone</label>
                          <div className="field">
                            <input id={`ap-${evId}`} inputMode="tel" value={attPhone} onChange={(e) => setAttPhone(e.target.value)} placeholder="98450 12345" />
                          </div>
                        </div>
                      </div>
                      <label htmlFor={`ae-${evId}`}>Email</label>
                      <div className="field">
                        <input id={`ae-${evId}`} type="email" value={attEmail} onChange={(e) => setAttEmail(e.target.value)} placeholder="you@example.com" />
                      </div>
                      <div className="acts" style={{ marginTop: 10 }}>
                        <div className="step" role="group" aria-label="Tickets">
                          <button type="button" aria-label="Fewer" disabled={qty <= 1} onClick={() => setQty(qty - 1)}>
                            −
                          </button>
                          <output aria-live="polite">{qty}</output>
                          <button type="button" aria-label="More" disabled={qty >= Math.min(4, left)} onClick={() => setQty(qty + 1)}>
                            +
                          </button>
                        </div>
                        <button className="btn btn-amber btn-sm" disabled={busy} onClick={() => buy(ev)}>
                          {busy ? 'Booking…' : ev.ticket_price_inr ? `Pay ${inr(ev.ticket_price_inr * qty)}` : 'Confirm pass'}
                        </button>
                        <button className="linkish" onClick={() => setOpen(null)}>
                          Cancel
                        </button>
                      </div>
                      {err && (
                        <p className="err" role="alert" style={{ minHeight: 0, margin: '6px 0 0' }}>
                          {err}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {user && myPasses.length > 0 && (
            <p className="note ok-note" style={{ marginTop: 16 }}>
              You have <strong className="num">{myPasses.length}</strong> booked event {myPasses.length === 1 ? 'ticket' : 'tickets'}.{' '}
              <button type="button" className="linkish inline-edit" onClick={() => openAuthTab('bookings')}>
                View in My Bookings →
              </button>
            </p>
          )}
        </>
      )}

      {tab === 'bookings' && (
        <>
          <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '4px 0 10px' }}>Booked tickets</h2>
          {myPasses.length === 0 ? (
            <div className="empty" style={{ marginBottom: 18 }}>
              <p style={{ margin: '0 0 10px' }}>No event tickets booked yet.</p>
              <button type="button" className="btn btn-amber btn-sm" onClick={() => setSp({})}>
                Browse events
              </button>
            </div>
          ) : (
            <ul className="list" style={{ marginBottom: 22 }}>
              {myPasses.map((t) => {
                const paidAmt = t.totalPaidInr ?? (t.ticketPriceInr !== undefined ? t.ticketPriceInr * t.qty : undefined);
                return (
                  <li key={t.code} className="item">
                    <div className="top">
                      <div>
                        <h3 style={{ fontSize: 18 }}>{t.eventName}</h3>
                        <span className="fine-d" style={{ margin: 0 }}>
                          {t.startAt && t.endAt ? `${fmtRange(t.startAt, t.endAt)}` : 'Weekend event'}
                          {t.organizerName ? ` · by ${t.organizerName}` : ''}
                        </span>
                      </div>
                      <div className="pill-row">
                        {t.category && <span className="pill">{t.category}</span>}
                        <span className="pill ok">Confirmed</span>
                        <span className="pill">
                          {t.qty} {t.qty === 1 ? 'ticket' : 'tickets'}
                        </span>
                      </div>
                    </div>
                    <div className="meta">
                      <span>
                        Ticket ID: <strong className="num">{t.code}</strong>
                      </span>
                      {t.attendeeName && <span>Attendee: {t.attendeeName}</span>}
                      {paidAmt !== undefined && <span className="num">{paidAmt > 0 ? inr(paidAmt) : 'Free pass'}</span>}
                    </div>
                    <div className="acts">
                      <button type="button" className="btn btn-amber btn-sm" onClick={() => openSavedPass(t)}>
                        Show QR pass
                      </button>
                      <Link className="btn btn-ghost btn-sm" to="/venue?tab=food">
                        At venue (food / help)
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {myTeams.length > 0 && (
            <div style={{ marginTop: 12, marginBottom: 16 }}>
              <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '0 0 10px' }}>Your hackathon teams</h2>
              <ul className="list">
                {myTeams.map((tm) => (
                  <li key={tm.team_id} className="item">
                    <div className="top">
                      <div>
                        <h3 style={{ fontSize: 18 }}>{tm.team_name}</h3>
                        <span className="fine-d" style={{ margin: 0 }}>
                          {tm.event_name} · {tm.team_size} member{tm.team_size === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div className="pill-row">
                        <span className="pill wait">Hackathon</span>
                        <span className={`pill ${tm.team_status === 'approved' ? 'ok' : 'wait'}`}>{tm.team_status}</span>
                      </div>
                    </div>
                    <div className="acts">
                      <Link className="btn btn-amber btn-sm" to={`/hackathons/${tm.hackathon_booking_id}`}>
                        Open hackathon page
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {myHackathons.length > 0 && (
            <div style={{ marginTop: 12, marginBottom: 16 }}>
              <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '0 0 10px' }}>Hackathons you host</h2>
              <ul className="list">
                {myHackathons.map((hk) => (
                  <li key={hk.id} className="item">
                    <div className="top">
                      <div>
                        <h3 style={{ fontSize: 18 }}>{hk.event_name}</h3>
                        <span className="fine-d" style={{ margin: 0 }}>
                          {fmtRange(hk.start_at, hk.end_at)} · <strong className="num">{hk.booking_code}</strong> · {hk.registered_teams_count}/{hk.max_teams} teams
                        </span>
                      </div>
                      <div className="pill-row">
                        <span className="pill wait">Hackathon</span>
                        <span className={`pill ${hk.status === 'confirmed' ? 'ok' : 'wait'}`}>{hk.status.replace('_', ' ')}</span>
                      </div>
                    </div>
                    <div className="acts">
                      <Link className="btn btn-amber btn-sm" to={`/hackathons/${hk.id}/manage`}>
                        Manage dashboard
                      </Link>
                      <Link className="btn btn-ghost btn-sm" to={`/hackathons/${hk.id}`}>
                        Public page
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {myHosted.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '0 0 10px' }}>Events you host</h2>
              <ul className="list">
                {myHosted.map((bk) => (
                  <li key={bk.id} className="item">
                    <div className="top">
                      <div>
                        <h3 style={{ fontSize: 18 }}>{bk.event_name ?? bk.purpose}</h3>
                        <span className="fine-d" style={{ margin: 0 }}>
                          {fmtRange(bk.start_at, bk.end_at)} · <strong className="num" style={{ whiteSpace: 'nowrap' }}>{bk.booking_code}</strong>
                        </span>
                      </div>
                      <div className="pill-row">
                        <span className={`pill ${bk.event_is_published ? 'ok' : 'dim'}`}>
                          {bk.event_is_published ? 'Public' : 'Private'}
                        </span>
                        <span className={`pill ${bk.status === 'confirmed' ? 'ok' : 'wait'}`}>{bk.status}</span>
                      </div>
                    </div>
                    <div className="acts">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggleVisibility(bk)}>
                        {bk.event_is_published ? 'Make private' : 'Make public'}
                      </button>
                      <Link className="linkish" to="/bookings">
                        Manage in Desk &amp; Room Bookings
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="fine-d" style={{ marginTop: 14 }}>
            Looking for desk or classroom bookings? Go to{' '}
            <Link to="/bookings" className="linkish">
              My Bookings (Desks &amp; Room)
            </Link>
            . Admin help: <a href={ADMIN_TEL} className="num">{ADMIN_PHONE}</a>.
          </p>
        </>
      )}

      {ticket &&
        createPortal(
          <div className="scrim-full" role="dialog" aria-modal="true" aria-label="Event pass" onClick={() => setTicket(null)}>
            <div className="card pass-modal" onClick={(e) => e.stopPropagation()}>
              <div className="pass-head" style={{ marginBottom: 8 }}>
                <span className="pill ok">Event pass</span>
                <span className="pill">{ticket.qty} {ticket.qty === 1 ? 'ticket' : 'tickets'}</span>
              </div>
              <h2 style={{ fontFamily: 'var(--display)', margin: '0 0 4px' }}>{ticket.name}</h2>
              <p className="fine-d" style={{ margin: '0 0 12px' }}>
                Pass code: <strong className="num">{ticket.code}</strong>
                {ticket.attendeeName ? ` · ${ticket.attendeeName}` : ''}
                {ticket.startAt && ticket.endAt ? ` · ${fmtRange(ticket.startAt, ticket.endAt)}` : ''}
              </p>
              <div className="qr">
                <img src={ticket.qr} alt={`QR code for ticket ${ticket.code}`} />
              </div>
              <p className="fine-d" style={{ marginTop: 10 }}>
                Admin help: <a href={ADMIN_TEL} className="num" style={{ fontWeight: 700 }}>{ADMIN_PHONE}</a> · <Link to="/venue" className="linkish" onClick={() => setTicket(null)}>Order on spot / Report issue</Link>
              </p>
              <div className="row" style={{ marginTop: 12 }}>
                {tab !== 'bookings' && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => {
                      setTicket(null);
                      openAuthTab('bookings');
                    }}
                  >
                    My Bookings
                  </button>
                )}
                <button className="btn btn-amber" autoFocus onClick={() => setTicket(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </Panel>
  );
}

function HostForm({ onHosted }: { onHosted: () => void }) {
  const user = useAuth((s) => s.user);
  const [step, setStep] = useState<'form' | 'review' | 'done'>('form');
  const [name, setName] = useState('');
  const [cat, setCat] = useState('Meetup');
  const [date, setDate] = useState(nextWeekendDate);
  const [day, setDay] = useState<'half_day' | 'full_day'>('half_day');
  const [people, setPeople] = useState(40);
  const [isPublic, setIsPublic] = useState(true);
  const [ticketPrice, setTicketPrice] = useState(0);
  const [orgName, setOrgName] = useState(user?.organizationName || user?.fullName || '');
  const [orgEmail, setOrgEmail] = useState(user?.email || '');
  const [orgPhone, setOrgPhone] = useState(user?.phone || '');
  const [desc, setDesc] = useState('');
  const [seatingReq, setSeatingReq] = useState('');
  const [techReq, setTechReq] = useState('');
  const [foodReq, setFoodReq] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [doneCode, setDoneCode] = useState('');

  const price = day === 'full_day' ? EVENT_FULL : EVENT_HALF;
  const deposit = Math.round(price * 0.3);
  const hrs = day === 'full_day' ? [9, 21] : [10, 15];
  const weekendOk = isWeekendDate(date);

  const goReview = () => {
    setErr('');
    if (name.trim().length < 3) return setErr('Give your event a name (at least 3 characters).');
    if (!date) return setErr('Pick a Saturday or Sunday.');
    if (!weekendOk) return setErr('Weekend events are only on Saturdays and Sundays. For weekdays, use Book the room.');
    if (desc.trim().length < 10) return setErr('Add a short description (at least 10 characters).');
    if (orgName.trim().length < 2) return setErr('Enter organizer or group name.');
    if (!orgEmail.includes('@')) return setErr('Enter a valid organizer email.');
    if (orgPhone.trim().length < 8) return setErr('Enter an 8+ digit organizer phone number.');
    setStep('review');
  };

  const submit = async () => {
    setErr('');
    setBusy(true);
    try {
      const r = await api<{ booking_code: string }>('/events/requests', {
        eventName: name.trim(),
        category: cat,
        description: desc.trim(),
        organizerName: orgName.trim(),
        organizerPhone: orgPhone.trim(),
        organizerEmail: orgEmail.trim(),
        expectedAudience: people,
        dayType: day,
        startAt: istIso(date, hhmm(hrs[0])),
        endAt: istIso(date, hhmm(hrs[1])),
        isPublished: isPublic,
        isPublic,
        ticketPriceInr: isPublic ? Math.max(0, ticketPrice) : 0,
        ...(seatingReq.trim() ? { seatingRequirements: seatingReq.trim() } : {}),
        ...(techReq.trim() ? { technicalRequirements: techReq.trim() } : {}),
        ...(foodReq.trim() ? { foodRequirements: foodReq.trim() } : {}),
      });
      setDoneCode(r.booking_code);
      setStep('done');
      onHosted();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not send the request. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (step === 'done') {
    return (
      <div className="ticket" aria-live="polite">
        <div className="conf-pills">
          <span className="pill wait">Pending approval</span>
          <span className={`pill ${isPublic ? 'ok' : 'dim'}`}>{isPublic ? 'Public event' : 'Private event'}</span>
        </div>
        <h2 style={{ fontFamily: 'var(--display)', margin: '0 0 8px' }}>Request sent.</h2>
        <p className="sub">We'll review your weekend slot within a day. Pay the deposit via My Bookings once approved.</p>
        <div className="stub">
          <div>
            <span className="k">Reference</span>
            <strong className="num">{doneCode}</strong>
          </div>
          <div>
            <span className="k">Visibility</span>
            <strong>{isPublic ? 'Public' : 'Private'}</strong>
          </div>
          <div>
            <span className="k">Date &amp; time</span>
            <strong>
              {fmtDay(`${date}T12:00:00Z`)} · {ampm(hhmm(hrs[0]))} – {ampm(hhmm(hrs[1]))}
            </strong>
          </div>
          <div>
            <span className="k">Estimate</span>
            <strong className="num">{inr(price)}</strong>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <span className="k">Admin contact</span>
            <strong>
              <a href={ADMIN_TEL} className="num">
                {ADMIN_PHONE}
              </a>{' '}
              <span className="fine-d" style={{ margin: 0, fontWeight: 400 }}>
                (stage / AV setup, food on spot, or urgent support)
              </span>
            </strong>
          </div>
        </div>
        <div className="row">
          <Link className="btn btn-amber" to="/bookings">
            My Bookings
          </Link>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setStep('form');
              setName('');
              setDesc('');
            }}
          >
            Host another
          </button>
        </div>
      </div>
    );
  }

  if (step === 'review') {
    return (
      <>
        <h2 style={{ fontFamily: 'var(--display)', margin: '0 0 6px' }}>Review event request.</h2>
        <p className="sub">Confirm your event details and pricing before sending for approval.</p>
        <div className="review-box">
          <div className="review-row">
            <span>Event</span>
            <strong>{name.trim()}</strong>
          </div>
          <div className="review-row">
            <span>Category</span>
            <strong>{cat}</strong>
          </div>
          <div className="review-row">
            <span>Date &amp; slot</span>
            <strong className="num">
              {fmtDay(`${date}T12:00:00Z`)} · {ampm(hhmm(hrs[0]))} – {ampm(hhmm(hrs[1]))}
            </strong>
          </div>
          <div className="review-row">
            <span>Expected audience</span>
            <strong className="num">{people} people (max 48)</strong>
          </div>
          <div className="review-row">
            <span>Visibility</span>
            <strong>
              {isPublic
                ? `Public (${ticketPrice > 0 ? `${inr(ticketPrice)} ticket` : 'Free pass'})`
                : 'Private (invite-only)'}
            </strong>
          </div>
          <div className="review-row">
            <span>Organizer</span>
            <strong>{orgName.trim()}</strong>
          </div>
          <div className="review-sep" />
          <div className="review-row">
            <span>Whole room ({day === 'full_day' ? 'Full day' : 'Half day'})</span>
            <strong className="num">{inr(price)}</strong>
          </div>
          <div className="review-row review-total">
            <span>30% deposit after approval</span>
            <strong className="num">{inr(deposit)}</strong>
          </div>
        </div>
        <div className="policy-box">
          <strong>Approval &amp; cancellation policy</strong>
          <p>
            No payment is charged now. Once approved, pay the deposit via My Bookings. {CANCELLATION_POLICY}
          </p>
        </div>
        <p className="err" role="alert">
          {err}
        </p>
        <button type="button" className="btn btn-amber btn-lg wide" disabled={busy} onClick={submit}>
          {busy ? 'Sending request…' : `Submit event request · ${inr(price)}`}
        </button>
        <div className="row split">
          <button type="button" className="linkish" disabled={busy} onClick={() => setStep('form')}>
            ← Edit details
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <label htmlFor="en">Event name</label>
      <div className="field">
        <input
          id="en"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setErr('');
          }}
          placeholder="Open mic night"
        />
      </div>

      <label>Category</label>
      <div className="chips" role="radiogroup" aria-label="Category">
        {CATS.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={cat === c} aria-pressed={cat === c} className="chip" onClick={() => setCat(c)}>
            {c}
          </button>
        ))}
      </div>

      <div className="two">
        <div>
          <label htmlFor="eh-d">Weekend date (Sat / Sun)</label>
          <div className="field">
            <input
              id="eh-d"
              type="date"
              min={todayIST()}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setErr('');
              }}
            />
          </div>
        </div>
        <div>
          <label htmlFor="eh-p">Audience (max 48)</label>
          <div className="field">
            <input
              id="eh-p"
              type="number"
              min={1}
              max={48}
              value={people}
              onChange={(e) => setPeople(Math.min(48, Math.max(1, Number(e.target.value) || 1)))}
            />
          </div>
        </div>
      </div>

      {date && !weekendOk && (
        <p className="note bad">
          That's a weekday. Weekend events run Sat &amp; Sun — for weekdays, use{' '}
          <Link to="/room" className="linkish">
            Book the room
          </Link>
          .
        </p>
      )}

      <label>Length</label>
      <div className="seg" role="radiogroup" aria-label="Length">
        <button type="button" role="radio" aria-checked={day === 'half_day'} className={day === 'half_day' ? 'on' : ''} onClick={() => setDay('half_day')}>
          Half day · {inr(EVENT_HALF)}
        </button>
        <button type="button" role="radio" aria-checked={day === 'full_day'} className={day === 'full_day' ? 'on' : ''} onClick={() => setDay('full_day')}>
          Full day · {inr(EVENT_FULL)}
        </button>
      </div>
      <p className="fine-d">
        {ampm(hhmm(hrs[0]))} to {ampm(hhmm(hrs[1]))}. 30% deposit ({inr(deposit)}) due only after approval.
      </p>

      <label>Event visibility</label>
      <div className="seg" role="radiogroup" aria-label="Event visibility">
        <button type="button" role="radio" aria-checked={isPublic} className={isPublic ? 'on' : ''} onClick={() => setIsPublic(true)}>
          Public event
        </button>
        <button type="button" role="radio" aria-checked={!isPublic} className={!isPublic ? 'on' : ''} onClick={() => setIsPublic(false)}>
          Private event
        </button>
      </div>
      <p className="fine-d">
        {isPublic
          ? 'Listed on the Events page so people can discover it and get passes.'
          : 'Invite-only. Hidden from public event listings.'}
      </p>

      {isPublic && (
        <>
          <label htmlFor="eh-tp">Ticket price (INR · 0 for free)</label>
          <div className="field">
            <input
              id="eh-tp"
              type="number"
              min={0}
              value={ticketPrice}
              onChange={(e) => setTicketPrice(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
        </>
      )}

      <label htmlFor="ed">Description</label>
      <div className="field">
        <textarea
          id="ed"
          value={desc}
          onChange={(e) => {
            setDesc(e.target.value);
            setErr('');
          }}
          placeholder="Who is it for, what happens, agenda or format…"
        />
      </div>

      <div className="two" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div>
          <label htmlFor="eon">Organizer name</label>
          <div className="field">
            <input id="eon" value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="Your name or club" />
          </div>
        </div>
        <div>
          <label htmlFor="eop">Organizer phone</label>
          <div className="field">
            <input id="eop" inputMode="tel" value={orgPhone} onChange={(e) => setOrgPhone(e.target.value)} placeholder="98450 12345" />
          </div>
        </div>
      </div>

      <label htmlFor="eoe">Organizer email</label>
      <div className="field">
        <input id="eoe" type="email" value={orgEmail} onChange={(e) => setOrgEmail(e.target.value)} placeholder="you@example.com" />
      </div>

      <label htmlFor="etech">
        Seating, AV or food notes <span className="fine-d">(optional)</span>
      </label>
      <div className="field">
        <input
          id="etech"
          value={techReq}
          onChange={(e) => {
            setTechReq(e.target.value);
            setSeatingReq(e.target.value);
            setFoodReq('');
          }}
          placeholder="Mic, projector, veg hi-tea, theater seating…"
        />
      </div>

      <p className="err" role="alert">
        {err}
      </p>
      <div className="sticky">
        <span>
          <strong className="num">{inr(price)}</strong>
          <br />
          <span className="fine-d">{isPublic ? 'Public' : 'Private'} · pay after approval</span>
        </span>
        <button type="button" className="btn btn-amber btn-lg" onClick={goReview}>
          Review request
        </button>
      </div>
    </>
  );
}
