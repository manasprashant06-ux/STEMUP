import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/auth';
import { inr } from '../lib/data';
import { ampm, fmtDay, fmtRange, hhmm, istIso, todayIST } from '../lib/format';
import { setTaken, resetTaken } from '../scene/layouts';
import { useStore } from '../lib/store';
import { usePage } from '../lib/usePage';
import { Panel } from '../ui/Panel';
import { BookingDetailsModal, isCancellableBooking, isPendingBooking } from '../ui/BookingDetailsModal';
import { HoldDeleteButton, SquashToggle } from '../ui/FoodMenuControls';
import { HackathonCreateForm } from '../components/HackathonCreateForm';
import type {
  AuditLogEntry,
  BlackoutSlot,
  MockBooking,
  OperatingHour,
  PricingRuleItem,
  SpotOrder,
  SystemSettings,
  VenueIssue,
} from '../lib/mock';

interface OverviewResponse {
  kpis: {
    total_bookings: number;
    confirmed_bookings: number;
    pending_approvals: number;
    today_bookings: number;
    total_revenue: number;
    food_revenue: number;
    services_revenue: number;
    currentAvailableSeats: number;
    currentOccupiedSeats: number;
    activeFoodOrders: number;
  };
  upcomingEvents: {
    id: string;
    booking_code: string;
    start_at: string;
    end_at: string;
    status: string;
    event_name: string;
    event_type?: string;
    is_published: boolean;
    expected_audience: number;
  }[];
}

interface FoodItem {
  id: string;
  name: string;
  category: string;
  description?: string;
  price_inr: number;
  daily_quota: number;
  daily_remaining: number;
  is_available: boolean;
}

interface AdminFoodOrder {
  id: string;
  booking_id: string;
  booking_code: string;
  customer_name: string;
  serving_time: string;
  status: string;
  total_inr: number;
  notes?: string | null;
  items: { name: string; quantity: number; lineTotalInr: number }[];
}

interface ReportsResponse {
  byCategory: { booking_type: string; bookings_count: number; total_seats_reserved: number; room_revenue_inr: number; food_revenue_inr: number }[];
  popularSlots: { hour_slot: string; count: number }[];
  topDishes: { name: string; qty_sold: number; revenue_inr: number }[];
}

const TABS = [
  ['over', 'Overview'],
  ['host', 'Host event'],
  ['book', 'Bookings'],
  ['spot', 'On-spot'],
  ['food', 'Food & Kitchen'],
  ['blackouts', 'Blackouts'],
  ['rules', 'Rules & Pricing'],
  ['reports', 'Reports & Audit'],
] as const;

type TabKey = (typeof TABS)[number][0];

const TONE: Record<string, string> = {
  confirmed: 'ok',
  pending: 'wait',
  pending_approval: 'wait',
  awaiting_payment: 'wait',
  completed: 'dim',
  cancelled: 'bad',
  rejected: 'bad',
};

const DISH_CATS: [string, string][] = [
  ['meal', 'Meal'],
  ['staple', 'Staple'],
  ['rice_dish', 'Rice'],
  ['snack', 'Snack'],
  ['beverage', 'Beverage'],
];

const isEventType = (t: string) => t === 'event' || t === 'weekend_event';
const matchesType = (bType: string, filter: string) => {
  if (filter === 'all') return true;
  if (filter === 'individual') return bType === 'individual' || bType === 'individual_seat';
  if (filter === 'institutional') return bType.startsWith('institutional');
  if (filter === 'event') return isEventType(bType);
  return bType === filter;
};
// isPendingBooking & isCancellableBooking imported from BookingDetailsModal

export function Admin() {
  usePage({ page: 'admin', chapter: 2, shiftX: 0, shiftY: 0, zoom: 1.15, lit: false });
  const [tab, setTab] = useState<TabKey>('over');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [bookings, setBookings] = useState<MockBooking[]>([]);
  const [rules, setRules] = useState<PricingRuleItem[]>([]);
  const [food, setFood] = useState<FoodItem[]>([]);
  const [foodOrders, setFoodOrders] = useState<AdminFoodOrder[]>([]);
  const [issues, setIssues] = useState<VenueIssue[]>([]);
  const [spotOrders, setSpotOrders] = useState<SpotOrder[]>([]);
  const [blackouts, setBlackouts] = useState<BlackoutSlot[]>([]);
  const [settings, setSettings] = useState<SystemSettings>({
    min_booking_minutes: 60,
    max_booking_minutes: 720,
    buffer_minutes: 0,
    cancellation_cutoff_hours: 4,
    hold_expiry_minutes: 15,
    hold_pending_approval: true,
    check_in_window_before_minutes: 15,
    check_in_grace_minutes: 30,
  });
  const [overdueBookings, setOverdueBookings] = useState<MockBooking[]>([]);
  const [resolveNotes, setResolveNotes] = useState<Record<string, string>>({});
  const [hours, setHours] = useState<OperatingHour[]>([]);
  const [reports, setReports] = useState<ReportsResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  // Overview occupancy preview
  const [day, setDay] = useState(todayIST());
  const [hour, setHour] = useState(10);

  // Bookings tab filters, popup detail & quote/reject forms
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [detailBookingId, setDetailBookingId] = useState<string | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [quoteRoom, setQuoteRoom] = useState('');
  const [quoteDeposit, setQuoteDeposit] = useState('');
  const [quoteReason, setQuoteReason] = useState('');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Venue issue reply notes
  const [issueNotes, setIssueNotes] = useState<Record<string, string>>({});

  // Host event tab state (Admin only)
  const [hostType, setHostType] = useState<'hackathon' | 'event'>('hackathon');
  const [evName, setEvName] = useState('');
  const [evCat, setEvCat] = useState('Workshop');
  const [evDate, setEvDate] = useState(() => {
    const base = new Date(`${todayIST()}T12:00:00Z`);
    for (let i = 1; i <= 14; i++) {
      const n = new Date(base.getTime() + i * 86_400_000);
      if (n.getUTCDay() === 6 || n.getUTCDay() === 0) return n.toISOString().slice(0, 10);
    }
    return todayIST();
  });
  const [evDay, setEvDay] = useState<'half_day' | 'full_day'>('half_day');
  const [evPeople, setEvPeople] = useState(40);
  const [evPublic, setEvPublic] = useState(true);
  const [evPrice, setEvPrice] = useState(0);
  const [evDesc, setEvDesc] = useState('');
  const [evOrgName, setEvOrgName] = useState('StemUp Jayanagar');
  const [evOrgPhone, setEvOrgPhone] = useState('+919900853535');
  const [evOrgEmail, setEvOrgEmail] = useState('admin@stemup.in');
  const [evBusy, setEvBusy] = useState(false);

  // Food & Kitchen: add dish form
  const [newDishName, setNewDishName] = useState('');
  const [newDishCat, setNewDishCat] = useState('meal');
  const [newDishDesc, setNewDishDesc] = useState('');
  const [newDishPrice, setNewDishPrice] = useState('120');
  const [newDishQuota, setNewDishQuota] = useState('30');

  // Blackout form
  const [boTitle, setBoTitle] = useState('');
  const [boReason, setBoReason] = useState('');
  const [boDate, setBoDate] = useState(todayIST());
  const [boStart, setBoStart] = useState('10:00');
  const [boEnd, setBoEnd] = useState('14:00');

  const reload = () => {
    setErr('');
    api<OverviewResponse>('/admin/overview').then(setOverview).catch(() => undefined);
    api<{ bookings: MockBooking[] }>('/admin/bookings').then((r) => setBookings(r.bookings)).catch((e) => setErr(e.message));
    api<{ pricingRules: PricingRuleItem[]; operatingHours?: OperatingHour[]; settings?: SystemSettings }>('/room')
      .then((r) => {
        setRules(r.pricingRules ?? []);
        if (r.settings) setSettings(r.settings);
        if (r.operatingHours) setHours(r.operatingHours);
      })
      .catch(() => undefined);
    api<{ items: FoodItem[] }>('/admin/food').then((r) => setFood(r.items ?? [])).catch(() => undefined);
    api<{ orders: AdminFoodOrder[] }>('/admin/food/orders').then((r) => setFoodOrders(r.orders ?? [])).catch(() => undefined);
    api<{ issues: VenueIssue[]; spotOrders: SpotOrder[] }>('/admin/venue')
      .then((r) => {
        setIssues(r.issues ?? []);
        setSpotOrders(r.spotOrders ?? []);
      })
      .catch(() => undefined);
    api<{ blackouts: BlackoutSlot[] }>('/admin/blackouts').then((r) => setBlackouts(r.blackouts ?? [])).catch(() => undefined);
    api<ReportsResponse>('/admin/reports').then(setReports).catch(() => undefined);
    api<{ logs: AuditLogEntry[] }>('/admin/audit-logs').then((r) => setAuditLogs(r.logs ?? [])).catch(() => undefined);
    api<{ bookings: MockBooking[] }>('/admin/overdue').then((r) => setOverdueBookings(r.bookings ?? [])).catch(() => undefined);
  };

  useEffect(reload, []);

  // Room 3D occupancy visualization
  useEffect(() => {
    const s = new Date(istIso(day, hhmm(hour))).toISOString();
    const taken = new Set<number>();
    for (const b of bookings) {
      if (['confirmed', 'pending', 'pending_approval', 'awaiting_payment'].includes(b.status) && b.start_at <= s && b.end_at > s) {
        const ids = Array.isArray(b.seat_ids) && b.seat_ids.length > 0 ? b.seat_ids : (b.seats ?? []).map((st) => st.id - 1);
        ids.forEach((i) => taken.add(i));
      }
    }
    setTaken(taken);
    return () => {
      resetTaken();
      useStore.setState({ selected: [] });
    };
  }, [bookings, day, hour]);

  const occupiedAtTime = useMemo(() => {
    const s = new Date(istIso(day, hhmm(hour))).toISOString();
    const t = new Set<number>();
    for (const b of bookings) {
      if (['confirmed', 'pending', 'pending_approval', 'awaiting_payment'].includes(b.status) && b.start_at <= s && b.end_at > s) {
        const ids = Array.isArray(b.seat_ids) && b.seat_ids.length > 0 ? b.seat_ids : (b.seats ?? []).map((st) => st.id - 1);
        ids.forEach((i) => t.add(i));
      }
    }
    return t.size;
  }, [bookings, day, hour]);

  const flash = (text: string) => {
    setMsg(text);
    setTimeout(() => setMsg((cur) => (cur === text ? '' : cur)), 3200);
  };

  const pendingCount = bookings.filter((b) => isPendingBooking(b)).length;
  const openSpotCount = issues.filter((i) => i.status !== 'resolved').length + spotOrders.filter((o) => o.status !== 'delivered').length;
  const paidRevenue = overview?.kpis.total_revenue ?? bookings.filter((b) => b.payment_status === 'paid').reduce((a, b) => a + b.total_price_inr, 0);
  const todayCount = overview?.kpis.today_bookings ?? bookings.filter((b) => b.start_at.slice(0, 10) === todayIST()).length;

  const startApprove = (b: MockBooking) => {
    setRejectingId(null);
    setApprovingId(b.id);
    setQuoteRoom(String(b.room_subtotal_inr));
    setQuoteDeposit(String(b.deposit_required_inr ?? 0));
    setQuoteReason(b.quote_reason ?? '');
  };

  const confirmApprove = async (b: MockBooking) => {
    setErr('');
    const quotedPriceInr = Math.max(0, Number(quoteRoom) || 0);
    const depositRequiredInr = Math.max(0, Number(quoteDeposit) || 0);
    try {
      await api(`/admin/bookings/${b.id}/approve`, {
        quotedPriceInr,
        depositRequiredInr,
        quoteReason: quoteReason.trim() || undefined,
      });
      setApprovingId(null);
      flash(`Approved ${b.booking_code} and notified customer.`);
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Approval failed.');
    }
  };

  const confirmReject = async (b: MockBooking) => {
    setErr('');
    if (rejectReason.trim().length < 2) return setErr('Enter a short reason for declining.');
    try {
      await api(`/admin/bookings/${b.id}/reject`, { reason: rejectReason.trim() });
      setRejectingId(null);
      setRejectReason('');
      flash(`Declined ${b.booking_code}.`);
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not decline booking.');
    }
  };

  const cancelBooking = async (b: MockBooking, reasonText?: string) => {
    setErr('');
    const reason = (reasonText ?? cancelReason).trim();
    if (reason.length < 2) return setErr('Enter a short reason for cancelling (shown to user).');
    try {
      await api(`/admin/bookings/${b.id}/cancel`, { reason });
      setCancellingId(null);
      setCancelReason('');
      flash(`Cancelled ${b.booking_code} with reason.`);
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not cancel booking.');
    }
  };

  const resolveOverdue = async (
    b: MockBooking,
    resolution: 'complete_checkout' | 'release_no_show' | 'keep_active',
  ) => {
    setErr('');
    try {
      await api(`/admin/bookings/${b.id}/resolve`, {
        resolution,
        notes: resolveNotes[b.id]?.trim() || undefined,
      });
      flash(`Resolved ${b.booking_code} (${resolution.replace(/_/g, ' ')}).`);
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not resolve session.');
    }
  };

  const createAdminWeekendEvent = async () => {
    setErr('');
    if (evName.trim().length < 3) return setErr('Enter an event name (at least 3 characters).');
    if (evDesc.trim().length < 10) return setErr('Add a short description (at least 10 characters).');
    if (!evDate) return setErr('Pick a Saturday or Sunday.');
    const dow = new Date(`${evDate}T12:00:00Z`).getUTCDay();
    if (dow !== 0 && dow !== 6) return setErr('Weekend events must be on Saturday or Sunday.');
    if (evOrgName.trim().length < 2 || evOrgPhone.trim().length < 8 || !evOrgEmail.includes('@')) {
      return setErr('Complete organizer name, phone (8+ digits), and valid email.');
    }
    const hrs = evDay === 'full_day' ? [9, 21] : [10, 15];
    setEvBusy(true);
    try {
      const r = await api<{ booking_code: string }>('/events/requests', {
        eventName: evName.trim(),
        category: evCat,
        description: evDesc.trim(),
        organizerName: evOrgName.trim(),
        organizerPhone: evOrgPhone.trim(),
        organizerEmail: evOrgEmail.trim(),
        expectedAudience: evPeople,
        startAt: istIso(evDate, hhmm(hrs[0])),
        endAt: istIso(evDate, hhmm(hrs[1])),
        isPublished: evPublic,
        isPublic: evPublic,
        ticketPriceInr: evPublic ? Math.max(0, evPrice) : 0,
      });
      flash(`Event "${evName.trim()}" (${r.booking_code}) published!`);
      setEvName('');
      setEvDesc('');
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not create event.');
    } finally {
      setEvBusy(false);
    }
  };

  const toggleEventPublish = async (bookingId: string, nextPub: boolean) => {
    try {
      await api(`/admin/events/${bookingId}/publish`, { isPublished: nextPub });
      flash(nextPub ? 'Event published to public calendar.' : 'Event set to private.');
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update event visibility.');
    }
  };

  const setIssueStatus = async (iss: VenueIssue, status: VenueIssue['status']) => {
    try {
      const note = issueNotes[iss.id]?.trim();
      await api(`/admin/issues/${iss.id}`, { status, ...(note ? { admin_note: note } : {}) }, 'PATCH');
      flash(`Issue ${iss.issue_code} marked ${status.replace('_', ' ')}.`);
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update issue.');
    }
  };

  const setSpotOrderStatus = async (ord: SpotOrder, status: SpotOrder['status']) => {
    try {
      await api(`/admin/spot-orders/${ord.id}`, { status }, 'PATCH');
      flash(`Order ${ord.order_code} marked ${status}.`);
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update on-spot order.');
    }
  };

  const setKitchenOrderStatus = async (id: string, status: string) => {
    try {
      await api(`/admin/food/orders/${id}`, { status }, 'PATCH');
      flash(`Kitchen order updated to ${status}.`);
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update kitchen order.');
    }
  };

  const saveDish = async (
    f: FoodItem,
    patch: Partial<{ priceInr: number; dailyQuota: number; dailyRemaining: number; isAvailable: boolean }>,
  ) => {
    try {
      await api(`/admin/food/${f.id}`, patch, 'PATCH');
      flash(`Updated ${f.name}.`);
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update food item.');
    }
  };

  const deleteDish = async (f: FoodItem) => {
    setErr('');
    try {
      await api(`/admin/food/${f.id}`, {}, 'DELETE');
      flash(`Deleted ${f.name} from menu.`);
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not delete food item.');
    }
  };

  const addDish = async () => {
    setErr('');
    if (newDishName.trim().length < 2) return setErr('Dish name must be at least 2 characters.');
    if (!(Number(newDishPrice) > 0)) return setErr('Enter a valid price in INR.');
    try {
      await api('/admin/food', {
        name: newDishName.trim(),
        category: newDishCat,
        description: newDishDesc.trim() || 'Homemade pure-veg dish from the LocalHost kitchen.',
        priceInr: Number(newDishPrice),
        dailyQuota: Math.max(1, Number(newDishQuota) || 30),
      });
      setNewDishName('');
      setNewDishDesc('');
      flash('New dish added to menu.');
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not create dish.');
    }
  };

  const addBlackout = async () => {
    setErr('');
    if (boTitle.trim().length < 2) return setErr('Enter a blackout title.');
    try {
      await api('/admin/blackouts', {
        title: boTitle.trim(),
        reason: boReason.trim() || undefined,
        startAt: new Date(`${boDate}T${boStart}:00+05:30`).toISOString(),
        endAt: new Date(`${boDate}T${boEnd}:00+05:30`).toISOString(),
      });
      setBoTitle('');
      setBoReason('');
      flash('Blackout slot added.');
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not add blackout.');
    }
  };

  const removeBlackout = async (id: string) => {
    try {
      await api(`/admin/blackouts/${id}`, {}, 'DELETE');
      flash('Blackout removed.');
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not remove blackout.');
    }
  };

  const saveAllPricing = async () => {
    setErr('');
    try {
      await api(
        '/admin/pricing',
        {
          rules: rules.map((r) => ({
            ruleKey: r.rule_key,
            priceInr: r.price_inr,
            discountPercent: r.discount_percent,
            isActive: r.is_active,
          })),
        },
        'PUT',
      );
      flash('Pricing rules saved.');
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save pricing rules.');
    }
  };

  const saveSettingsAndHours = async () => {
    setErr('');
    try {
      await api(
        '/admin/settings',
        {
          ...settings,
          operatingHours: hours.map((h) => ({
            dayOfWeek: h.day_of_week,
            openTime: h.open_time,
            closeTime: h.close_time,
            isOpen: h.is_open,
            weekendEventOnly: h.weekend_event_only,
          })),
        },
        'PUT',
      );
      flash('Room settings & operating hours saved.');
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save settings.');
    }
  };

  const exportCsv = () => {
    const header = ['Booking Code', 'Type', 'Customer / Org', 'Email', 'Start', 'End', 'Seats', 'Room INR', 'Food INR', 'Total INR', 'Status', 'Payment'];
    const lines = [
      header.join(','),
      ...bookings.map((b) =>
        [
          b.booking_code,
          b.booking_type,
          `"${(b.organization_name ?? b.user_name ?? '').replace(/"/g, '""')}"`,
          `"${b.user_email ?? ''}"`,
          b.start_at,
          b.end_at,
          b.is_full_room ? '48 (Full Room)' : String(b.seat_count),
          b.room_subtotal_inr,
          b.food_subtotal_inr,
          b.total_price_inr,
          b.status,
          b.payment_status,
        ].join(','),
      ),
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `localhost-bookings-${todayIST()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const shownBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings
      .filter((b) => {
        const statusOk =
          statusFilter === 'all' ||
          b.status === statusFilter ||
          (statusFilter === 'pending' && (b.status as string) === 'pending_approval');
        return statusOk && matchesType(b.booking_type, typeFilter);
      })
      .filter(
        (b) =>
          !q ||
          b.booking_code.toLowerCase().includes(q) ||
          b.user_name.toLowerCase().includes(q) ||
          (b.user_email ?? '').toLowerCase().includes(q) ||
          (b.organization_name ?? '').toLowerCase().includes(q) ||
          (b.event_name ?? '').toLowerCase().includes(q),
      )
      .sort((a, c) => c.start_at.localeCompare(a.start_at));
  }, [bookings, statusFilter, typeFilter, search]);

  return (
    <Panel cls="wide admin">
      <div className="top-line" style={{ marginBottom: 6 }}>
        <h1 id="pg-h" style={{ margin: 0 }}>Front desk.</h1>
        <button type="button" className="btn btn-ghost btn-sm" onClick={reload}>
          Refresh
        </button>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {l}
            {k === 'book' && pendingCount > 0 ? ` (${pendingCount})` : ''}
            {k === 'spot' && openSpotCount > 0 ? ` (${openSpotCount})` : ''}
          </button>
        ))}
      </div>

      {err && (
        <p className="note bad" role="alert" style={{ marginBottom: 12 }}>
          {err}
        </p>
      )}
      {msg && (
        <p className="note ok-note" role="status" style={{ marginBottom: 12 }}>
          {msg}
        </p>
      )}

      {tab === 'host' && (
        <>
          <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '0 0 6px' }}>Host an event or hackathon</h2>
          <p className="fine-d" style={{ marginTop: 0 }}>
            Events and hackathons created here are confirmed immediately — no separate organizer login required.
          </p>

          <div className="seg" role="radiogroup" aria-label="Event type" style={{ marginBottom: 14, maxWidth: 420 }}>
            <button
              type="button"
              role="radio"
              aria-checked={hostType === 'hackathon'}
              className={hostType === 'hackathon' ? 'on' : ''}
              onClick={() => setHostType('hackathon')}
            >
              Hackathon
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={hostType === 'event'}
              className={hostType === 'event' ? 'on' : ''}
              onClick={() => setHostType('event')}
            >
              Weekend Event
            </button>
          </div>

          {hostType === 'hackathon' ? (
            <HackathonCreateForm
              onCreated={() => {
                flash('Hackathon created and published!');
                reload();
              }}
            />
          ) : (
            <div style={{ display: 'grid', gap: 4, maxWidth: 680 }}>
              <label htmlFor="adm-en">Event name</label>
              <div className="field">
                <input id="adm-en" value={evName} onChange={(e) => setEvName(e.target.value)} placeholder="Open mic night" />
              </div>

              <label>Category</label>
              <div className="chips" role="radiogroup" aria-label="Category">
                {['Music', 'Workshop', 'Meetup', 'Exam', 'Art', 'Talk', 'Startup', 'Other'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={evCat === c}
                    aria-pressed={evCat === c}
                    className="chip"
                    onClick={() => setEvCat(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>

              <div className="two" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <div>
                  <label htmlFor="adm-ed">Weekend date (Sat / Sun)</label>
                  <div className="field">
                    <input id="adm-ed" type="date" min={todayIST()} value={evDate} onChange={(e) => setEvDate(e.target.value)} />
                  </div>
                </div>
                <div>
                  <label htmlFor="adm-ep">Audience (max 48)</label>
                  <div className="field">
                    <input
                      id="adm-ep"
                      type="number"
                      min={1}
                      max={48}
                      value={evPeople}
                      onChange={(e) => setEvPeople(Math.min(48, Math.max(1, Number(e.target.value) || 1)))}
                    />
                  </div>
                </div>
              </div>

              <label>Length</label>
              <div className="seg" role="radiogroup" aria-label="Length">
                <button type="button" role="radio" aria-checked={evDay === 'half_day'} className={evDay === 'half_day' ? 'on' : ''} onClick={() => setEvDay('half_day')}>
                  Half day (10 AM – 3 PM)
                </button>
                <button type="button" role="radio" aria-checked={evDay === 'full_day'} className={evDay === 'full_day' ? 'on' : ''} onClick={() => setEvDay('full_day')}>
                  Full day (9 AM – 9 PM)
                </button>
              </div>

              <label>Visibility</label>
              <div className="seg" role="radiogroup" aria-label="Visibility">
                <button type="button" role="radio" aria-checked={evPublic} className={evPublic ? 'on' : ''} onClick={() => setEvPublic(true)}>
                  Public event
                </button>
                <button type="button" role="radio" aria-checked={!evPublic} className={!evPublic ? 'on' : ''} onClick={() => setEvPublic(false)}>
                  Private event
                </button>
              </div>

              {evPublic && (
                <>
                  <label htmlFor="adm-tp">Ticket price (INR · 0 for free)</label>
                  <div className="field">
                    <input id="adm-tp" type="number" min={0} value={evPrice} onChange={(e) => setEvPrice(Math.max(0, Number(e.target.value) || 0))} />
                  </div>
                </>
              )}

              <label htmlFor="adm-desc">Description</label>
              <div className="field">
                <textarea id="adm-desc" value={evDesc} onChange={(e) => setEvDesc(e.target.value)} placeholder="Agenda, speakers, who should attend…" />
              </div>

              <div className="two" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <div>
                  <label htmlFor="adm-on">Organizer name</label>
                  <div className="field"><input id="adm-on" value={evOrgName} onChange={(e) => setEvOrgName(e.target.value)} /></div>
                </div>
                <div>
                  <label htmlFor="adm-op">Organizer phone</label>
                  <div className="field"><input id="adm-op" value={evOrgPhone} onChange={(e) => setEvOrgPhone(e.target.value)} /></div>
                </div>
              </div>
              <label htmlFor="adm-oe">Organizer email</label>
              <div className="field"><input id="adm-oe" type="email" value={evOrgEmail} onChange={(e) => setEvOrgEmail(e.target.value)} /></div>

              <button
                type="button"
                className="btn btn-amber btn-lg wide"
                style={{ marginTop: 12 }}
                disabled={evBusy}
                onClick={() => void createAdminWeekendEvent()}
              >
                {evBusy ? 'Publishing event…' : 'Create & publish weekend event'}
              </button>
            </div>
          )}

          {overview?.upcomingEvents && overview.upcomingEvents.length > 0 && (
            <div style={{ marginTop: 24 }}>
              <h3 style={{ fontFamily: 'var(--display)', fontSize: 19, margin: '0 0 8px' }}>Hosted events &amp; hackathons</h3>
              <ul className="list">
                {overview.upcomingEvents.map((ev) => (
                  <li key={ev.id} className="item">
                    <div className="top">
                      <div>
                        <h3 style={{ fontSize: 17 }}>{ev.event_name}</h3>
                        <span className="fine-d" style={{ margin: 0 }}>
                          <strong className="num">{ev.booking_code}</strong> · {fmtRange(ev.start_at, ev.end_at)}
                        </span>
                      </div>
                      <div className="pill-row">
                        {ev.event_type === 'hackathon' && <span className="pill wait">Hackathon</span>}
                        <span className={`pill ${ev.is_published ? 'ok' : 'dim'}`}>{ev.is_published ? 'Public' : 'Private'}</span>
                        <span className={`pill ${TONE[ev.status] ?? ''}`}>{ev.status.replace('_', ' ')}</span>
                      </div>
                    </div>
                    <div className="acts">
                      {ev.event_type === 'hackathon' && (
                        <>
                          <Link className="btn btn-amber btn-sm" to={`/hackathons/${ev.id}/manage`}>
                            Manage dashboard
                          </Link>
                          <Link className="btn btn-ghost btn-sm" to={`/hackathons/${ev.id}`}>
                            Public page
                          </Link>
                        </>
                      )}
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggleEventPublish(ev.id, !ev.is_published)}>
                        {ev.is_published ? 'Make private' : 'Publish'}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {tab === 'over' && (
        <>
          <div className="tiles">
            <div className="tile">
              <b>{todayCount}</b>
              <span>Bookings today</span>
            </div>
            <div className="tile" style={{ cursor: 'pointer' }} onClick={() => { setStatusFilter('pending'); setTab('book'); }}>
              <b>{pendingCount}</b>
              <span>Pending approvals →</span>
            </div>
            <div className="tile">
              <b>{inr(paidRevenue)}</b>
              <span>
                Paid total ({inr(overview?.kpis.food_revenue ?? 0)} food · {inr(overview?.kpis.services_revenue ?? 0)} gear)
              </span>
            </div>
            <div className="tile">
              <b>{Math.round((occupiedAtTime / 48) * 100)}%</b>
              <span>
                {occupiedAtTime}/48 taken at {ampm(hhmm(hour))}
              </span>
            </div>
          </div>

          <div className="two">
            <div>
              <label htmlFor="ad">Inspect day in 3D room</label>
              <div className="field">
                <input id="ad" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
              </div>
            </div>
            <div>
              <label htmlFor="ah">Time</label>
              <div className="field">
                <select id="ah" value={hour} onChange={(e) => setHour(Number(e.target.value))}>
                  {Array.from({ length: 15 }, (_, i) => 7 + i).map((h) => (
                    <option key={h} value={h}>
                      {ampm(hhmm(h))}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <p className="fine-d">Dark desks in the 3D room show seats taken at that hour.</p>

          {overdueBookings.length > 0 && (
            <div style={{ marginTop: 18 }}>
              <h2 style={{ fontFamily: 'var(--display)', fontSize: 20, margin: '0 0 8px' }}>
                Overdue &amp; no-show sessions ({overdueBookings.length})
              </h2>
              <p className="fine-d" style={{ marginTop: 0 }}>
                Expired sessions keep their seat/room held until checked out or resolved by an administrator.
              </p>
              <ul className="list">
                {overdueBookings.map((ob) => (
                  <li key={ob.id} className="item">
                    <div className="top">
                      <div>
                        <h3 style={{ fontSize: 17 }}>{ob.event_name ?? ob.user_name}</h3>
                        <span className="fine-d" style={{ margin: 0 }}>
                          <strong className="num">{ob.booking_code}</strong> · {fmtRange(ob.start_at, ob.end_at)} ·{' '}
                          {ob.is_full_room ? 'Whole room' : (ob.seats ?? []).map((s) => s.seat_code).join(', ') || `${ob.seat_count} seat(s)`}
                        </span>
                      </div>
                      <div className="pill-row">
                        <span className="pill bad">{ob.booking_status === 'no_show' ? 'No-show' : 'Overdue'}</span>
                      </div>
                    </div>
                    <div className="field" style={{ marginTop: 6 }}>
                      <input
                        placeholder="Resolution note (optional)…"
                        value={resolveNotes[ob.id] ?? ''}
                        onChange={(e) => setResolveNotes((m) => ({ ...m, [ob.id]: e.target.value }))}
                        style={{ minHeight: 38, fontSize: 14 }}
                      />
                    </div>
                    <div className="acts" style={{ marginTop: 6 }}>
                      {ob.booking_status === 'overdue' ? (
                        <>
                          <button type="button" className="btn btn-amber btn-sm" onClick={() => void resolveOverdue(ob, 'complete_checkout')}>
                            Complete check-out
                          </button>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void resolveOverdue(ob, 'keep_active')}>
                            Keep active
                          </button>
                        </>
                      ) : (
                        <button type="button" className="btn btn-amber btn-sm" onClick={() => void resolveOverdue(ob, 'release_no_show')}>
                          Release no-show slot
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {overview?.upcomingEvents && overview.upcomingEvents.length > 0 && (
            <div style={{ marginTop: 18 }}>
              <h2 style={{ fontFamily: 'var(--display)', fontSize: 20, margin: '0 0 8px' }}>Weekend events &amp; hackathons pipeline</h2>
              <ul className="list">
                {overview.upcomingEvents.map((ev) => (
                  <li
                    key={ev.id}
                    className="item pick"
                    role="button"
                    tabIndex={0}
                    onClick={() => bookings.some((x) => x.id === ev.id) && setDetailBookingId(ev.id)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && bookings.some((x) => x.id === ev.id) && setDetailBookingId(ev.id)}
                  >
                    <div className="top">
                      <div>
                        <h3 style={{ fontSize: 17 }}>{ev.event_name}</h3>
                        <span className="fine-d" style={{ margin: 0 }}>
                          <strong className="num">{ev.booking_code}</strong> · {fmtRange(ev.start_at, ev.end_at)} · {ev.expected_audience} ppl
                        </span>
                      </div>
                      <div className="pill-row">
                        {ev.event_type === 'hackathon' && <span className="pill wait">Hackathon</span>}
                        <span className={`pill ${ev.is_published ? 'ok' : 'dim'}`}>{ev.is_published ? 'Public' : 'Private'}</span>
                        <span className={`pill ${TONE[ev.status] ?? ''}`}>{ev.status.replace('_', ' ')}</span>
                      </div>
                    </div>
                    <div className="acts" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggleEventPublish(ev.id, !ev.is_published)}>
                        {ev.is_published ? 'Unpublish (Private)' : 'Publish (Public)'}
                      </button>
                      {ev.event_type === 'hackathon' && (
                        <Link className="btn btn-amber btn-sm" to={`/hackathons/${ev.id}/manage`}>
                          Manage hackathon
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {tab === 'book' && (
        <>
          <div className="field" style={{ marginBottom: 10 }}>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search code, customer, org, or event…" aria-label="Search bookings" />
          </div>
          <div className="chips" role="group" aria-label="Booking type" style={{ marginBottom: 6 }}>
            {[
              ['all', 'All types'],
              ['individual', 'Seats'],
              ['institutional', 'Classes / Room'],
              ['event', 'Events'],
            ].map(([k, l]) => (
              <button key={k} type="button" className="chip" style={{ marginTop: 0, minHeight: 34 }} aria-pressed={typeFilter === k} onClick={() => setTypeFilter(k)}>
                {l}
              </button>
            ))}
          </div>
          <div className="chips" role="group" aria-label="Status" style={{ marginBottom: 12 }}>
            {['all', 'pending', 'awaiting_payment', 'confirmed', 'completed', 'cancelled', 'rejected'].map((s) => (
              <button key={s} type="button" className="chip" style={{ marginTop: 0, minHeight: 34 }} aria-pressed={statusFilter === s} onClick={() => setStatusFilter(s)}>
                {s === 'all' ? 'All statuses' : s.replace('_', ' ')}
              </button>
            ))}
          </div>

          {shownBookings.length === 0 && <div className="empty">No matching bookings.</div>}
          <ul className="list">
            {shownBookings.map((b) => {
              const isApproving = approvingId === b.id;
              const isRejecting = rejectingId === b.id;
              const isCancelling = cancellingId === b.id;
              const canApprove = isPendingBooking(b);
              const canCancel = isCancellableBooking(b);
              const isEv = isEventType(b.booking_type);
              const seatIds = Array.isArray(b.seat_ids) && b.seat_ids.length > 0 ? b.seat_ids : (b.seats ?? []).map((s) => s.id - 1);
              return (
                <li
                  key={b.id}
                  className="item pick"
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    useStore.setState({ selected: seatIds });
                    setDetailBookingId(b.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      useStore.setState({ selected: seatIds });
                      setDetailBookingId(b.id);
                    }
                  }}
                >
                  <div className="top">
                    <div>
                      <h3 style={{ fontSize: 18 }}>
                        <span className="num">{b.booking_code}</span> · {b.event_name ?? (b.organization_name || b.user_name)}
                      </h3>
                      <span className="fine-d" style={{ margin: 0 }}>
                        {b.user_name} ({b.user_email}) · {b.booking_type} · {b.is_full_room ? 'All 48 seats' : `${b.seat_count} desk(s)`}
                      </span>
                    </div>
                    <div className="pill-row">
                      {isEv && (
                        <span className={`pill ${b.event_is_published ? 'ok' : 'dim'}`}>{b.event_is_published ? 'Public' : 'Private'}</span>
                      )}
                      <span className={`pill ${TONE[b.status] ?? ''}`}>{b.status.replace('_', ' ')}</span>
                      <span className="pill num">{inr(b.total_price_inr)}</span>
                    </div>
                  </div>
                  <div className="meta">
                    <span>{fmtRange(b.start_at, b.end_at)}</span>
                    {b.purpose && <span>Purpose: {b.purpose}</span>}
                    {b.quote_reason && <span>Quote: {b.quote_reason}</span>}
                  </div>
                  {(b.seating_requirements || b.technical_requirements || b.food_requirements) && (
                    <p className="fine-d" style={{ margin: 0 }}>
                      Req: {[b.seating_requirements, b.technical_requirements, b.food_requirements].filter(Boolean).join(' · ')}
                    </p>
                  )}

                  <div className="acts" onClick={(e) => e.stopPropagation()}>
                    {canApprove && !isApproving && !isRejecting && !isCancelling && (
                      <>
                        <button type="button" className="btn btn-amber btn-sm" onClick={() => { setCancellingId(null); startApprove(b); }}>
                          Approve / Quote
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setApprovingId(null); setCancellingId(null); setRejectingId(b.id); setRejectReason(''); }}>
                          Decline
                        </button>
                      </>
                    )}
                    {isEv && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggleEventPublish(b.id, !b.event_is_published)}>
                        {b.event_is_published ? 'Make private' : 'Publish'}
                      </button>
                    )}
                    {canCancel && !isCancelling && (
                      <button type="button" className="linkish" onClick={() => { setApprovingId(null); setRejectingId(null); setCancellingId(b.id); setCancelReason(''); }}>
                        Cancel booking
                      </button>
                    )}
                  </div>

                  {isApproving && (
                    <div className="reg-box" onClick={(e) => e.stopPropagation()}>
                      <div className="two" style={{ gridTemplateColumns: '1fr 1fr' }}>
                        <div>
                          <label htmlFor={`qr-${b.id}`}>Quoted room / space price (₹)</label>
                          <div className="field">
                            <input id={`qr-${b.id}`} type="number" min={0} value={quoteRoom} onChange={(e) => setQuoteRoom(e.target.value)} />
                          </div>
                        </div>
                        <div>
                          <label htmlFor={`qd-${b.id}`}>Deposit required (₹)</label>
                          <div className="field">
                            <input id={`qd-${b.id}`} type="number" min={0} value={quoteDeposit} onChange={(e) => setQuoteDeposit(e.target.value)} />
                          </div>
                        </div>
                      </div>
                      <label htmlFor={`qn-${b.id}`}>Quote reason / admin note</label>
                      <div className="field">
                        <input id={`qn-${b.id}`} value={quoteReason} onChange={(e) => setQuoteReason(e.target.value)} placeholder="e.g. Multi-week batch discount applied" />
                      </div>
                      <div className="acts" style={{ marginTop: 10 }}>
                        <button type="button" className="btn btn-amber btn-sm" onClick={() => confirmApprove(b)}>
                          Confirm &amp; send quote
                        </button>
                        <button type="button" className="linkish" onClick={() => setApprovingId(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {isRejecting && (
                    <div className="reg-box" onClick={(e) => e.stopPropagation()}>
                      <label htmlFor={`rr-${b.id}`}>Reason for declining</label>
                      <div className="field">
                        <input id={`rr-${b.id}`} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Maintenance scheduled / conflicting event…" />
                      </div>
                      <div className="acts" style={{ marginTop: 10 }}>
                        <button type="button" className="btn btn-amber btn-sm" onClick={() => confirmReject(b)}>
                          Confirm decline
                        </button>
                        <button type="button" className="linkish" onClick={() => setRejectingId(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {isCancelling && (
                    <div className="reg-box" onClick={(e) => e.stopPropagation()}>
                      <label htmlFor={`cr-${b.id}`}>Reason for cancelling (shown to user)</label>
                      <div className="field">
                        <input id={`cr-${b.id}`} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Maintenance / customer request / slot clash…" />
                      </div>
                      <div className="acts" style={{ marginTop: 10 }}>
                        <button type="button" className="btn btn-amber btn-sm" onClick={() => cancelBooking(b)}>
                          Confirm cancellation
                        </button>
                        <button type="button" className="linkish" onClick={() => setCancellingId(null)}>
                          Keep booking
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {tab === 'spot' && (
        <>
          <h2 style={{ fontFamily: 'var(--display)', fontSize: 20, margin: '4px 0 8px' }}>Reported venue issues</h2>
          {issues.length === 0 ? (
            <div className="empty" style={{ marginBottom: 14 }}>No venue issues reported yet.</div>
          ) : (
            <ul className="list" style={{ marginBottom: 16 }}>
              {issues.map((iss) => (
                <li key={iss.id} className="item">
                  <div className="top">
                    <div>
                      <h3 style={{ fontSize: 17 }}>
                        {iss.issue_code} · {iss.spot}
                      </h3>
                      <span className="fine-d" style={{ margin: 0 }}>
                        {iss.user_name}{iss.user_phone ? ` (${iss.user_phone})` : ''} · {iss.role_context} · {iss.category.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="pill-row">
                      {iss.urgency === 'urgent' && <span className="pill bad">Urgent</span>}
                      <span className={`pill ${iss.status === 'resolved' ? 'dim' : iss.status === 'in_progress' ? 'ok' : 'wait'}`}>{iss.status.replace('_', ' ')}</span>
                    </div>
                  </div>
                  <p>{iss.description}</p>
                  {iss.status !== 'resolved' && (
                    <div className="field" style={{ marginTop: 4 }}>
                      <input
                        value={issueNotes[iss.id] ?? ''}
                        onChange={(e) => setIssueNotes((m) => ({ ...m, [iss.id]: e.target.value }))}
                        placeholder="Add admin response note for user (optional)…"
                      />
                    </div>
                  )}
                  <div className="acts">
                    {iss.status === 'open' && (
                      <button type="button" className="btn btn-amber btn-sm" onClick={() => setIssueStatus(iss, 'in_progress')}>
                        Start working
                      </button>
                    )}
                    {iss.status !== 'resolved' && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setIssueStatus(iss, 'resolved')}>
                        Mark resolved
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <h2 style={{ fontFamily: 'var(--display)', fontSize: 20, margin: '4px 0 8px' }}>Live on-spot food &amp; add-on orders</h2>
          {spotOrders.length === 0 ? (
            <div className="empty">No on-spot orders yet.</div>
          ) : (
            <ul className="list">
              {spotOrders.map((ord) => (
                <li key={ord.id} className="item">
                  <div className="top">
                    <div>
                      <h3 style={{ fontSize: 17 }}>
                        {ord.order_code} · {ord.spot}
                      </h3>
                      <span className="fine-d" style={{ margin: 0 }}>
                        {ord.user_name} ({ord.role_context}) · {ord.serving_time}
                      </span>
                    </div>
                    <div className="pill-row">
                      <span className={`pill ${ord.status === 'delivered' ? 'ok' : 'wait'}`}>{ord.status}</span>
                      <span className="pill num">{inr(ord.total_inr)}</span>
                    </div>
                  </div>
                  <p>{ord.items.map((x) => `${x.name} × ${x.quantity}`).join(', ')}</p>
                  <div className="acts">
                    {ord.status === 'received' && (
                      <button type="button" className="btn btn-amber btn-sm" onClick={() => setSpotOrderStatus(ord, 'preparing')}>
                        Preparing
                      </button>
                    )}
                    {ord.status !== 'delivered' && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSpotOrderStatus(ord, 'delivered')}>
                        Mark delivered
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === 'food' && (
        <>
          <h2 style={{ fontFamily: 'var(--display)', fontSize: 20, margin: '4px 0 8px' }}>Kitchen prep queue</h2>
          {foodOrders.length === 0 ? (
            <div className="empty" style={{ marginBottom: 16 }}>No pre-scheduled food orders yet.</div>
          ) : (
            <ul className="list" style={{ marginBottom: 18 }}>
              {foodOrders.map((o) => (
                <li key={o.id} className="item">
                  <div className="top">
                    <div>
                      <h3 style={{ fontSize: 17 }}>
                        <span className="num">{o.booking_code}</span> · {o.customer_name}
                      </h3>
                      <span className="fine-d" style={{ margin: 0 }}>
                        {o.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}
                        {o.notes ? ` · "${o.notes}"` : ''}
                      </span>
                    </div>
                    <div className="pill-row">
                      <span className={`pill ${o.status === 'served' ? 'ok' : o.status === 'cancelled' ? 'bad' : 'wait'}`}>{o.status}</span>
                      <span className="pill num">{inr(o.total_inr)}</span>
                    </div>
                  </div>
                  <div className="acts">
                    <span className="fine-d" style={{ margin: 0 }}>Status:</span>
                    {o.status === 'cancelled' ? (
                      <span className="fine-d" style={{ margin: 0 }}>Auto-cancelled when booking cancelled</span>
                    ) : (
                      ['confirmed', 'preparing', 'served'].map((st) => (
                        <button
                          key={st}
                          type="button"
                          className="chip"
                          style={{ marginTop: 0, minHeight: 34, padding: '0 12px', fontSize: 13, textTransform: 'capitalize' }}
                          aria-pressed={o.status === st}
                          onClick={() => setKitchenOrderStatus(o.id, st)}
                        >
                          {st}
                        </button>
                      ))
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <h2 style={{ fontFamily: 'var(--display)', fontSize: 20, margin: '4px 0 8px' }}>Menu &amp; daily stock</h2>
          <p className="fine-d" style={{ margin: '0 0 10px' }}>
            Switch items On/Off to hide or restore them on the customer menu while keeping them here. Hold to delete permanently.
          </p>
          <ul className="menu-cards" style={{ marginBottom: 18 }}>
            {food.map((f) => (
              <li key={f.id} className={`item menu-card${!f.is_available ? ' off' : ''}`}>
                <div className="menu-card-head">
                  <div>
                    <h3 style={{ fontSize: 17 }}>{f.name}</h3>
                    <span className="fine-d" style={{ margin: 0, textTransform: 'capitalize' }}>{f.category.replace('_', ' ')}</span>
                  </div>
                  <span className={`pill ${f.is_available ? 'ok' : 'dim'}`}>
                    {f.is_available ? 'Active on menu' : 'Hidden from menu'}
                  </span>
                </div>
                <div className="menu-card-fields">
                  <div>
                    <label htmlFor={`fp-${f.id}`}>Price (₹)</label>
                    <div className="field">
                      <input
                        id={`fp-${f.id}`}
                        aria-label={`${f.name} price`}
                        type="number"
                        min={1}
                        defaultValue={f.price_inr}
                        onBlur={(e) => Number(e.target.value) !== f.price_inr && saveDish(f, { priceInr: Math.max(1, Number(e.target.value)) })}
                        style={{ minHeight: 38, fontSize: 15 }}
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor={`fr-${f.id}`}>Left / Quota ({f.daily_quota})</label>
                    <div className="field">
                      <input
                        id={`fr-${f.id}`}
                        aria-label={`${f.name} remaining`}
                        type="number"
                        min={0}
                        defaultValue={f.daily_remaining}
                        onBlur={(e) => Number(e.target.value) !== f.daily_remaining && saveDish(f, { dailyRemaining: Math.max(0, Number(e.target.value)) })}
                        style={{ minHeight: 38, fontSize: 15 }}
                      />
                    </div>
                  </div>
                </div>
                <div className="menu-card-acts">
                  <SquashToggle
                    checked={f.is_available}
                    label={`Toggle ${f.name} on customer menu`}
                    onToggle={() => saveDish(f, { isAvailable: !f.is_available })}
                  />
                  <HoldDeleteButton itemName={f.name} onConfirm={() => deleteDish(f)} />
                </div>
              </li>
            ))}
          </ul>

          <div className="bulk-row">
            <h3 style={{ fontFamily: 'var(--display)', fontSize: 18, margin: '0 0 8px' }}>Add new dish to menu</h3>
            <div className="two" style={{ gridTemplateColumns: '1.4fr 1fr' }}>
              <div>
                <label htmlFor="nd-n" style={{ marginTop: 0 }}>Dish name</label>
                <div className="field">
                  <input id="nd-n" value={newDishName} onChange={(e) => setNewDishName(e.target.value)} placeholder="Thatte Idli & Vada Combo" />
                </div>
              </div>
              <div>
                <label htmlFor="nd-c" style={{ marginTop: 0 }}>Category</label>
                <div className="field">
                  <select id="nd-c" value={newDishCat} onChange={(e) => setNewDishCat(e.target.value)}>
                    {DISH_CATS.map(([val, lbl]) => (
                      <option key={val} value={val}>{lbl}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            <label htmlFor="nd-d">Description</label>
            <div className="field">
              <input id="nd-d" value={newDishDesc} onChange={(e) => setNewDishDesc(e.target.value)} placeholder="Soft steamed plate idlis with chutney & sambar…" />
            </div>
            <div className="two" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 8 }}>
              <div>
                <label htmlFor="nd-p" style={{ marginTop: 0 }}>Price (₹)</label>
                <div className="field">
                  <input id="nd-p" type="number" min={1} value={newDishPrice} onChange={(e) => setNewDishPrice(e.target.value)} />
                </div>
              </div>
              <div>
                <label htmlFor="nd-q" style={{ marginTop: 0 }}>Daily quota</label>
                <div className="field">
                  <input id="nd-q" type="number" min={1} value={newDishQuota} onChange={(e) => setNewDishQuota(e.target.value)} />
                </div>
              </div>
            </div>
            <button type="button" className="btn btn-amber btn-sm" style={{ marginTop: 12 }} onClick={addDish}>
              Add dish
            </button>
          </div>
        </>
      )}

      {tab === 'blackouts' && (
        <>
          <div className="bulk-row" style={{ marginBottom: 16 }}>
            <h2 style={{ fontFamily: 'var(--display)', fontSize: 19, margin: '0 0 8px' }}>Create blackout slot</h2>
            <p className="fine-d" style={{ margin: '0 0 10px' }}>Blackouts immediately block all 48 seats and room requests during the chosen window.</p>
            <div className="two" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div>
                <label htmlFor="bo-t" style={{ marginTop: 0 }}>Title</label>
                <div className="field">
                  <input id="bo-t" value={boTitle} onChange={(e) => setBoTitle(e.target.value)} placeholder="Fiber Maintenance / Private Buyout" />
                </div>
              </div>
              <div>
                <label htmlFor="bo-d" style={{ marginTop: 0 }}>Date</label>
                <div className="field">
                  <input id="bo-d" type="date" value={boDate} onChange={(e) => setBoDate(e.target.value)} />
                </div>
              </div>
            </div>
            <div className="two" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 8 }}>
              <div>
                <label htmlFor="bo-s" style={{ marginTop: 0 }}>Start time (IST)</label>
                <div className="field">
                  <input id="bo-s" type="time" value={boStart} onChange={(e) => setBoStart(e.target.value)} />
                </div>
              </div>
              <div>
                <label htmlFor="bo-e" style={{ marginTop: 0 }}>End time (IST)</label>
                <div className="field">
                  <input id="bo-e" type="time" value={boEnd} onChange={(e) => setBoEnd(e.target.value)} />
                </div>
              </div>
            </div>
            <label htmlFor="bo-r">Reason <span className="fine-d">(optional)</span></label>
            <div className="field">
              <input id="bo-r" value={boReason} onChange={(e) => setBoReason(e.target.value)} placeholder="Internal note…" />
            </div>
            <button type="button" className="btn btn-amber btn-sm" style={{ marginTop: 12 }} onClick={addBlackout}>
              Block slot
            </button>
          </div>

          <h2 style={{ fontFamily: 'var(--display)', fontSize: 20, margin: '0 0 8px' }}>Active blackouts</h2>
          {blackouts.length === 0 ? (
            <div className="empty">No active blackouts scheduled.</div>
          ) : (
            <ul className="list">
              {blackouts.map((bl) => (
                <li key={bl.id} className="item">
                  <div className="top">
                    <div>
                      <h3 style={{ fontSize: 17 }}>{bl.title}</h3>
                      <span className="fine-d" style={{ margin: 0 }}>{fmtRange(bl.start_at, bl.end_at)}</span>
                    </div>
                    <button type="button" className="linkish" onClick={() => removeBlackout(bl.id)}>
                      Remove
                    </button>
                  </div>
                  {bl.reason && <p>{bl.reason}</p>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === 'rules' && (
        <>
          <h2 style={{ fontFamily: 'var(--display)', fontSize: 20, margin: '4px 0 8px' }}>Pricing rules</h2>
          <div className="tblwrap" style={{ marginBottom: 10 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Rule</th>
                  <th>Category</th>
                  <th>Price (₹)</th>
                  <th>Discount %</th>
                  <th>Active</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((r) => (
                  <tr key={r.id}>
                    <td>{r.label}</td>
                    <td>{r.booking_category}</td>
                    <td>
                      <div className="field" style={{ width: 96 }}>
                        <input
                          aria-label={`${r.label} price`}
                          type="number"
                          min={0}
                          value={r.price_inr}
                          onChange={(e) => setRules((l) => l.map((x) => (x.id === r.id ? { ...x, price_inr: Math.max(0, Number(e.target.value)) } : x)))}
                          style={{ minHeight: 38, fontSize: 15 }}
                        />
                      </div>
                    </td>
                    <td>
                      <div className="field" style={{ width: 72 }}>
                        <input
                          aria-label={`${r.label} discount`}
                          type="number"
                          min={0}
                          max={100}
                          value={r.discount_percent ?? 0}
                          onChange={(e) => setRules((l) => l.map((x) => (x.id === r.id ? { ...x, discount_percent: Math.min(100, Math.max(0, Number(e.target.value))) } : x)))}
                          style={{ minHeight: 38, fontSize: 15 }}
                        />
                      </div>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="chip"
                        style={{ marginTop: 0 }}
                        aria-pressed={r.is_active}
                        onClick={() => setRules((l) => l.map((x) => (x.id === r.id ? { ...x, is_active: !x.is_active } : x)))}
                      >
                        {r.is_active ? 'On' : 'Off'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="btn btn-amber btn-sm" style={{ marginBottom: 20 }} onClick={saveAllPricing}>
            Save pricing rules
          </button>

          <h2 style={{ fontFamily: 'var(--display)', fontSize: 20, margin: '4px 0 8px' }}>Booking rules &amp; operating hours</h2>
          <div className="bulk-row" style={{ marginBottom: 14 }}>
            <div className="two" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div>
                <label htmlFor="st-min" style={{ marginTop: 0 }}>Min duration (minutes)</label>
                <div className="field">
                  <input id="st-min" type="number" min={30} value={settings.min_booking_minutes} onChange={(e) => setSettings((s) => ({ ...s, min_booking_minutes: Number(e.target.value) || 60 }))} />
                </div>
              </div>
              <div>
                <label htmlFor="st-max" style={{ marginTop: 0 }}>Max duration (minutes)</label>
                <div className="field">
                  <input id="st-max" type="number" max={1440} value={settings.max_booking_minutes} onChange={(e) => setSettings((s) => ({ ...s, max_booking_minutes: Number(e.target.value) || 720 }))} />
                </div>
              </div>
              <div>
                <label htmlFor="st-buf" style={{ marginTop: 0 }}>Turnover buffer (minutes)</label>
                <div className="field">
                  <input id="st-buf" type="number" min={0} max={120} value={settings.buffer_minutes} onChange={(e) => setSettings((s) => ({ ...s, buffer_minutes: Number(e.target.value) || 0 }))} />
                </div>
              </div>
              <div>
                <label htmlFor="st-cut" style={{ marginTop: 0 }}>Cancellation cutoff (hours)</label>
                <div className="field">
                  <input id="st-cut" type="number" min={0} max={168} value={settings.cancellation_cutoff_hours} onChange={(e) => setSettings((s) => ({ ...s, cancellation_cutoff_hours: Number(e.target.value) || 4 }))} />
                </div>
              </div>
              <div>
                <label htmlFor="st-hold" style={{ marginTop: 0 }}>Hold expiry (minutes)</label>
                <div className="field">
                  <input id="st-hold" type="number" min={1} max={120} value={settings.hold_expiry_minutes} onChange={(e) => setSettings((s) => ({ ...s, hold_expiry_minutes: Number(e.target.value) || 15 }))} />
                </div>
              </div>
              <div>
                <label htmlFor="st-ci" style={{ marginTop: 0 }}>Check-in window before start (min)</label>
                <div className="field">
                  <input
                    id="st-ci"
                    type="number"
                    min={0}
                    max={120}
                    value={settings.check_in_window_before_minutes ?? 15}
                    onChange={(e) => setSettings((s) => ({ ...s, check_in_window_before_minutes: Math.max(0, Number(e.target.value) || 0) }))}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="st-ns" style={{ marginTop: 0 }}>No-show grace period (minutes)</label>
                <div className="field">
                  <input
                    id="st-ns"
                    type="number"
                    min={5}
                    max={180}
                    value={settings.check_in_grace_minutes ?? 30}
                    onChange={(e) => setSettings((s) => ({ ...s, check_in_grace_minutes: Math.max(5, Number(e.target.value) || 30) }))}
                  />
                </div>
              </div>
            </div>
            <label className="check-row">
              <input
                type="checkbox"
                checked={settings.hold_pending_approval}
                onChange={(e) => setSettings((s) => ({ ...s, hold_pending_approval: e.target.checked }))}
              />
              Hold seats provisionally while institutional / event requests are pending approval
            </label>
          </div>

          {hours.length > 0 && (
            <div className="tblwrap" style={{ marginBottom: 12 }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Opens</th>
                    <th>Closes</th>
                    <th>Status</th>
                    <th>Weekend events only</th>
                  </tr>
                </thead>
                <tbody>
                  {hours.map((h) => (
                    <tr key={h.day_of_week}>
                      <td>{h.day_name}</td>
                      <td>
                        <div className="field" style={{ width: 108 }}>
                          <input
                            type="time"
                            value={h.open_time}
                            onChange={(e) => setHours((l) => l.map((x) => (x.day_of_week === h.day_of_week ? { ...x, open_time: e.target.value } : x)))}
                            style={{ minHeight: 36, fontSize: 14 }}
                          />
                        </div>
                      </td>
                      <td>
                        <div className="field" style={{ width: 108 }}>
                          <input
                            type="time"
                            value={h.close_time}
                            onChange={(e) => setHours((l) => l.map((x) => (x.day_of_week === h.day_of_week ? { ...x, close_time: e.target.value } : x)))}
                            style={{ minHeight: 36, fontSize: 14 }}
                          />
                        </div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="chip"
                          style={{ marginTop: 0, minHeight: 32 }}
                          aria-pressed={h.is_open}
                          onClick={() => setHours((l) => l.map((x) => (x.day_of_week === h.day_of_week ? { ...x, is_open: !x.is_open } : x)))}
                        >
                          {h.is_open ? 'Open' : 'Closed'}
                        </button>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="chip"
                          style={{ marginTop: 0, minHeight: 32 }}
                          aria-pressed={h.weekend_event_only}
                          onClick={() => setHours((l) => l.map((x) => (x.day_of_week === h.day_of_week ? { ...x, weekend_event_only: !x.weekend_event_only } : x)))}
                        >
                          {h.weekend_event_only ? 'Events only' : 'All bookings'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <button type="button" className="btn btn-amber btn-sm" onClick={saveSettingsAndHours}>
            Save settings &amp; hours
          </button>
        </>
      )}

      {tab === 'reports' && (
        <>
          <div className="top-line" style={{ marginBottom: 12 }}>
            <h2 style={{ fontFamily: 'var(--display)', fontSize: 20, margin: 0 }}>Revenue &amp; utilisation reports</h2>
            <button type="button" className="btn btn-amber btn-sm" onClick={exportCsv}>
              Export bookings CSV
            </button>
          </div>

          {reports && (
            <>
              <div className="tblwrap" style={{ marginBottom: 16 }}>
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Bookings</th>
                      <th>Seats reserved</th>
                      <th>Room revenue</th>
                      <th>Food revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.byCategory.map((c) => (
                      <tr key={c.booking_type}>
                        <td style={{ textTransform: 'capitalize' }}>{c.booking_type}</td>
                        <td className="num">{c.bookings_count}</td>
                        <td className="num">{c.total_seats_reserved}</td>
                        <td className="num">{inr(c.room_revenue_inr)}</td>
                        <td className="num">{inr(c.food_revenue_inr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="two" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: 18 }}>
                <div className="bulk-row" style={{ marginTop: 0 }}>
                  <h3 style={{ fontFamily: 'var(--display)', fontSize: 17, margin: '0 0 8px' }}>Popular start hours (IST)</h3>
                  {reports.popularSlots.length === 0 ? (
                    <p className="fine-d">No completed slots yet.</p>
                  ) : (
                    <ul className="occ-list" style={{ maxHeight: 'none', borderTop: 0, paddingTop: 0, marginTop: 0 }}>
                      {reports.popularSlots.map((s) => (
                        <li key={s.hour_slot}>
                          <span className="num">{s.hour_slot}</span>
                          <strong className="num">{s.count} booking(s)</strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="bulk-row" style={{ marginTop: 0 }}>
                  <h3 style={{ fontFamily: 'var(--display)', fontSize: 17, margin: '0 0 8px' }}>Top selling dishes</h3>
                  {reports.topDishes.length === 0 ? (
                    <p className="fine-d">No food sales yet.</p>
                  ) : (
                    <ul className="occ-list" style={{ maxHeight: 'none', borderTop: 0, paddingTop: 0, marginTop: 0 }}>
                      {reports.topDishes.map((d) => (
                        <li key={d.name}>
                          <span>{d.name} ({d.qty_sold})</span>
                          <strong className="num">{inr(d.revenue_inr)}</strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </>
          )}

          <h2 style={{ fontFamily: 'var(--display)', fontSize: 20, margin: '0 0 8px' }}>Administrative audit log</h2>
          {auditLogs.length === 0 ? (
            <div className="empty">No audit entries yet.</div>
          ) : (
            <div className="tblwrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="num">{fmtDay(l.created_at)}</td>
                      <td>{l.actor_name}</td>
                      <td className="num">{l.action}</td>
                      <td className="num">{l.entity_id}</td>
                      <td>{l.notes ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <BookingDetailsModal
        booking={bookings.find((x) => x.id === detailBookingId) ?? null}
        onClose={() => setDetailBookingId(null)}
        onApprove={(b) => { setTab('book'); startApprove(b); }}
        onDecline={(b) => { setTab('book'); setApprovingId(null); setRejectingId(b.id); setRejectReason(''); }}
        onTogglePublish={(b) => toggleEventPublish(b.id, !b.event_is_published)}
        onCancel={(b, reason) => cancelBooking(b, reason)}
      />
    </Panel>
  );
}
