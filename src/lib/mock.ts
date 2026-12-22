import {
  itemServingTime,
  type BookingFoodOrder,
  type BookingPaymentInfo,
  type BookingSeatInfo,
  type BookingServiceOrder,
} from './pay';

/**
 * Offline stand-in for the StemUp server, so every page can be built and clicked through
 * before the backend is connected. Same paths and field names as the real API where we
 * know them. Turn it off with VITE_MOCK=false. State lives in memory + localStorage.
 */
export const MOCK = (import.meta.env.VITE_MOCK as string | undefined) !== 'false';

const KEY = 'stemup_mock_v2';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rid = () => Math.random().toString(36).slice(2, 10);
const code = () => 'SU-' + String(Math.floor(10000 + Math.random() * 89999));

const IST = '+05:30';
/** ISO string for `daysFromToday` at an IST hour. */
function at(daysFromToday: number, hour: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
  return new Date(`${day}T${String(hour).padStart(2, '0')}:00:00${IST}`).toISOString();
}

export interface VenueIssue {
  id: string;
  issue_code: string;
  booking_id: string | null;
  booking_code: string | null;
  user_id: string | null;
  user_name: string;
  user_phone: string | null;
  role_context: 'working' | 'hosting' | 'teaching' | 'attending';
  spot: string;
  category: 'wifi' | 'power_desk' | 'av_board' | 'ac_light' | 'cleanliness' | 'food_order' | 'other';
  urgency: 'normal' | 'urgent';
  description: string;
  status: 'open' | 'in_progress' | 'resolved';
  admin_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface SpotOrder {
  id: string;
  order_code: string;
  booking_id: string | null;
  booking_code: string | null;
  user_id: string | null;
  user_name: string;
  spot: string;
  role_context: 'working' | 'hosting' | 'teaching' | 'attending';
  serve_mode: 'now' | 'scheduled';
  serving_time: string;
  notes: string | null;
  items: { id: string; name: string; kind: 'food' | 'service'; quantity: number; unitPriceInr: number; lineTotalInr: number }[];
  total_inr: number;
  payment_mode: 'booking_tab' | 'pay_at_desk';
  status: 'received' | 'preparing' | 'delivered';
  created_at: string;
}

export interface BlackoutSlot {
  id: string;
  title: string;
  reason: string | null;
  start_at: string;
  end_at: string;
  created_at: string;
}

export interface SystemSettings {
  min_booking_minutes: number;
  max_booking_minutes: number;
  buffer_minutes: number;
  cancellation_cutoff_hours: number;
  hold_expiry_minutes: number;
  hold_pending_approval: boolean;
  check_in_window_before_minutes?: number;
  check_in_grace_minutes?: number;
}

export interface OperatingHour {
  day_of_week: number;
  day_name: string;
  open_time: string;
  close_time: string;
  is_open: boolean;
  weekend_event_only: boolean;
}

export interface PricingRuleItem {
  id: number;
  rule_key: string;
  label: string;
  booking_category: string;
  duration_type: string;
  price_inr: number;
  discount_percent: number;
  description?: string;
  is_active: boolean;
}

export interface AuditLogEntry {
  id: string;
  actor_name: string;
  entity_type: string;
  entity_id: string;
  action: string;
  notes?: string | null;
  created_at: string;
}

export interface MockBooking {
  id: string;
  booking_code: string;
  user_id: string;
  user_name: string;
  user_email: string;
  organization_name?: string | null;
  booking_type: 'individual' | 'institutional' | 'event';
  series_id?: string | null;
  duration_type: string | null;
  is_full_room: boolean;
  seat_count: number;
  seat_ids: number[];
  seat_codes: string[];
  seats?: BookingSeatInfo[];
  start_at: string;
  end_at: string;
  status: 'pending' | 'awaiting_payment' | 'confirmed' | 'cancelled' | 'completed' | 'rejected';
  approval_status: 'not_required' | 'pending' | 'approved' | 'rejected';
  payment_status: 'unpaid' | 'deposit_paid' | 'paid' | 'refunded';
  room_subtotal_inr: number;
  food_subtotal_inr: number;
  services_subtotal_inr?: number;
  total_price_inr: number;
  deposit_required_inr: number;
  refund_amount_inr: number;
  hold_expires_at: string | null;
  cancellation_reason: string | null;
  purpose: string | null;
  qr_pass_code: string;
  user_phone?: string | null;
  original_room_subtotal_inr?: number | null;
  quote_reason?: string | null;
  admin_notes?: string | null;
  event_name?: string;
  event_category?: string;
  event_description?: string;
  event_is_published?: boolean;
  event_type?: string;
  check_in_time?: string | null;
  check_out_time?: string | null;
  booking_status?: 'upcoming' | 'active' | 'overdue' | 'completed' | 'no_show' | 'cancelled' | string;
  actual_usage_minutes?: number | null;
  reminder_10_sent?: boolean;
  reminder_5_sent?: boolean;
  reminder_expiry_sent?: boolean;
  extended_count?: number;
  resolved_at?: string | null;
  resolution_notes?: string | null;
  ticket_price_inr?: number;
  expected_audience?: number;
  organizer_name?: string;
  organizer_phone?: string;
  organizer_email?: string;
  seating_requirements?: string;
  technical_requirements?: string;
  food_requirements?: string;
  foodOrders?: BookingFoodOrder[];
  serviceOrders?: BookingServiceOrder[];
  payments?: BookingPaymentInfo[];
}

interface State {
  user: null | { id: string; fullName: string; email: string; phone: string | null; role: string; organizationName: string | null };
  bookings: MockBooking[];
  tickets: {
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
  }[];
  notifications: { id: string; audience?: 'customer' | 'admin'; title: string; body: string; created_at: string; is_read: boolean }[];
  pricing: PricingRuleItem[];
  food: { id: string; name: string; category: string; description: string; price_inr: number; is_vegetarian: boolean; daily_quota: number; daily_remaining: number; is_available: boolean; image_url: null }[];
  issues: VenueIssue[];
  spotOrders: SpotOrder[];
  blackouts: BlackoutSlot[];
  settings: SystemSettings;
  operatingHours: OperatingHour[];
  auditLogs: AuditLogEntry[];
  accounts: { id: string; fullName: string; email: string; phone: string | null; role: string; organizationName: string | null }[];
}

const seatCodes = (ids: number[]) => ids.map((i) => `${'ABCDEFGH'[Math.floor(i / 6)]}${(i % 6) + 1}`);
const seatObjs = (ids: number[]): BookingSeatInfo[] =>
  ids.map((i) => {
    const row_label = 'ABCDEFGH'[Math.floor(i / 6)];
    const col_number = (i % 6) + 1;
    return { id: i + 1, seat_code: `${row_label}${col_number}`, row_label, col_number };
  });

function b(over: Partial<MockBooking>): MockBooking {
  const ids = over.seat_ids ?? [20];
  const bkCode = over.booking_code ?? code();
  const total = over.total_price_inr ?? 179 * ids.length;
  const foodSub = over.food_subtotal_inr ?? 0;
  const roomSub = over.room_subtotal_inr ?? Math.max(0, total - foodSub);
  const pStatus = over.payment_status ?? 'paid';
  const defaultPayments: BookingPaymentInfo[] =
    over.payments ??
    (pStatus === 'paid' || pStatus === 'refunded'
      ? [
          {
            id: 'pmt_' + rid(),
            invoice_number: `INV-${bkCode}-${rid().slice(0, 4).toUpperCase()}`,
            gateway_order_id: 'order_' + rid(),
            gateway_payment_id: 'pay_' + rid(),
            method: 'upi',
            amount_inr: total,
            status: pStatus === 'refunded' ? 'refunded' : 'paid',
            paid_at: at(-1, 18),
          },
        ]
      : []);
  return {
    id: rid(), booking_code: bkCode, user_id: 'u1', user_name: 'Demo User', user_email: 'demo.user@gmail.com',
    booking_type: 'individual', duration_type: '2h', is_full_room: false, seat_count: ids.length, seat_ids: ids, seat_codes: seatCodes(ids), seats: seatObjs(ids),
    start_at: at(1, 10), end_at: at(1, 12), status: 'confirmed', approval_status: 'not_required', payment_status: pStatus,
    room_subtotal_inr: roomSub, food_subtotal_inr: foodSub, total_price_inr: total, deposit_required_inr: 0, refund_amount_inr: 0, hold_expires_at: null, cancellation_reason: null,
    purpose: 'Focus work', qr_pass_code: `PASS-${bkCode}`, payments: defaultPayments, ...over,
  };
}

function seed(): State {
  return {
    user: null,
    bookings: [],
    tickets: [],
    notifications: [],
    pricing: [
      { id: 1, rule_key: 'individual_1h', label: '1 hour desk', booking_category: 'individual', duration_type: '1h', price_inr: 99, discount_percent: 0, is_active: true },
      { id: 2, rule_key: 'individual_2h', label: '2 hour desk', booking_category: 'individual', duration_type: '2h', price_inr: 179, discount_percent: 10, is_active: true },
      { id: 3, rule_key: 'individual_3h', label: '3 hour desk', booking_category: 'individual', duration_type: '3h', price_inr: 249, discount_percent: 16, is_active: true },
      { id: 4, rule_key: 'individual_half_day', label: 'Half day desk (5h)', booking_category: 'individual', duration_type: 'half_day', price_inr: 349, discount_percent: 29, is_active: true },
      { id: 5, rule_key: 'individual_full_day', label: 'Full day desk (10h)', booking_category: 'individual', duration_type: 'full_day', price_inr: 599, discount_percent: 39, is_active: true },
      { id: 6, rule_key: 'institutional_seat_hour', label: 'Bulk batch seats / hr', booking_category: 'institutional', duration_type: 'seat_hour', price_inr: 75, discount_percent: 24, is_active: true },
      { id: 7, rule_key: 'institutional_full_room_hour', label: 'Whole room, per hour', booking_category: 'institutional', duration_type: 'hourly', price_inr: 2900, discount_percent: 38, is_active: true },
      { id: 8, rule_key: 'weekend_event_half', label: 'Event, half day', booking_category: 'event', duration_type: 'half_day', price_inr: 12000, discount_percent: 0, is_active: true },
      { id: 9, rule_key: 'weekend_event_full', label: 'Event, full day', booking_category: 'event', duration_type: 'full_day', price_inr: 22000, discount_percent: 8, is_active: true },
    ],
    food: [
      { id: 'f1', name: 'Ragi Mudde & Soppu Saaru Meal', category: 'Meal', description: 'Two traditional hand-rolled Ragi Mudde with homely greens saaru, steamed rice, and crisp sandige.', price_inr: 140, is_vegetarian: true, daily_quota: 35, daily_remaining: 28, is_available: true, image_url: null },
      { id: 'f2', name: 'Anna & Karnataka Vegetable Sambar', category: 'Staple', description: 'Hot steamed sona masoori rice with aromatic Bengaluru-style drumstick sambar, beans palya, and papad.', price_inr: 110, is_vegetarian: true, daily_quota: 45, daily_remaining: 36, is_available: true, image_url: null },
      { id: 'f3', name: 'Bisi Bele Bath with Khara Boondi', category: 'Rice', description: 'Slow-cooked lentils, tamarind, vegetables, and homemade bisi bele bath powder topped with ghee & boondi.', price_inr: 120, is_vegetarian: true, daily_quota: 40, daily_remaining: 31, is_available: true, image_url: null },
      { id: 'f4', name: 'Akki Rotti & Kempu Chutney (2 pcs)', category: 'Staple', description: 'Crisp rice-flour flatbreads studded with dill, onion, and cumin served with spicy red coconut chutney.', price_inr: 95, is_vegetarian: true, daily_quota: 35, daily_remaining: 25, is_available: true, image_url: null },
      { id: 'f5', name: 'Puliyogare & Mosaranna (Curd Rice) Box', category: 'Rice', description: 'Tangy tempered tamarind rice paired with cool pomegranate-tempered curd rice and pickle.', price_inr: 115, is_vegetarian: true, daily_quota: 30, daily_remaining: 22, is_available: true, image_url: null },
      { id: 'f6', name: 'Maddur Vada & South Indian Filter Coffee', category: 'Snack', description: 'Two crunchy onion-semolina Maddur Vadas with freshly brewed brass-filter coffee.', price_inr: 75, is_vegetarian: true, daily_quota: 50, daily_remaining: 40, is_available: true, image_url: null },
      { id: 'f7', name: 'Neer Majjige (Spiced Buttermilk)', category: 'Beverage', description: 'Chilled homemade churned buttermilk tempered with ginger, curry leaves, and coriander.', price_inr: 35, is_vegetarian: true, daily_quota: 60, daily_remaining: 48, is_available: true, image_url: null },
      { id: 'f8', name: 'Hi-Tea Platter (Per Guest)', category: 'Snack', description: 'Masala chai or filter coffee with Maddur vada, Mangalore bun, and kodubale, served at your chosen time.', price_inr: 120, is_vegetarian: true, daily_quota: 60, daily_remaining: 44, is_available: true, image_url: null },
      { id: 'f9', name: 'Masala Chai / Filter Coffee & Biscuits', category: 'Beverage', description: 'Freshly brewed masala chai or South Indian filter coffee with Marie biscuits.', price_inr: 40, is_vegetarian: true, daily_quota: 80, daily_remaining: 65, is_available: true, image_url: null },
    ],
    issues: [],
    spotOrders: [],
    blackouts: [],
    settings: {
      min_booking_minutes: 60,
      max_booking_minutes: 720,
      buffer_minutes: 0,
      cancellation_cutoff_hours: 4,
      hold_expiry_minutes: 15,
      hold_pending_approval: true,
    },
    operatingHours: [
      { day_of_week: 1, day_name: 'Monday', open_time: '07:00', close_time: '22:00', is_open: true, weekend_event_only: false },
      { day_of_week: 2, day_name: 'Tuesday', open_time: '07:00', close_time: '22:00', is_open: true, weekend_event_only: false },
      { day_of_week: 3, day_name: 'Wednesday', open_time: '07:00', close_time: '22:00', is_open: true, weekend_event_only: false },
      { day_of_week: 4, day_name: 'Thursday', open_time: '07:00', close_time: '22:00', is_open: true, weekend_event_only: false },
      { day_of_week: 5, day_name: 'Friday', open_time: '07:00', close_time: '22:00', is_open: true, weekend_event_only: false },
      { day_of_week: 6, day_name: 'Saturday', open_time: '08:00', close_time: '22:00', is_open: true, weekend_event_only: true },
      { day_of_week: 0, day_name: 'Sunday', open_time: '08:00', close_time: '22:00', is_open: true, weekend_event_only: true },
    ],
    auditLogs: [],
    accounts: [],
  };
}

function normalizeState(rawState: State): State {
  const defaults = seed();
  const prevByName = new Map((rawState.food ?? []).map((x) => [x.name, x]));
  const food = defaults.food.map((item) => {
    const old = prevByName.get(item.name);
    return old ? { ...item, daily_remaining: old.daily_remaining, is_available: old.is_available, price_inr: old.price_inr, daily_quota: old.daily_quota } : item;
  });
  const defaultFoodIds = new Set(defaults.food.map((d) => d.id));
  const customFoods = (rawState.food ?? []).filter(
    (x) => !defaultFoodIds.has(x.id) && !defaults.food.some((d) => d.name === x.name),
  );
  const pricing = defaults.pricing.map((d) => {
    const old = (rawState.pricing ?? []).find(
      (x) => (x.rule_key && x.rule_key === d.rule_key) || x.label === d.label,
    );
    return old
      ? {
          ...d,
          price_inr: old.price_inr,
          discount_percent: old.discount_percent ?? d.discount_percent,
          is_active: old.is_active ?? d.is_active,
        }
      : d;
  });
  const bookings = (rawState.bookings ?? []).map((bk) =>
    b({
      ...bk,
      food_subtotal_inr: bk.food_subtotal_inr ?? 0,
      room_subtotal_inr: bk.room_subtotal_inr ?? Math.max(0, bk.total_price_inr - (bk.food_subtotal_inr ?? 0)),
    }),
  );
  return {
    ...defaults,
    ...rawState,
    pricing,
    food: [...food, ...customFoods],
    bookings,
    issues: rawState.issues ?? [],
    spotOrders: rawState.spotOrders ?? [],
    blackouts: rawState.blackouts ?? [],
    settings: { ...defaults.settings, ...(rawState.settings ?? {}) },
    operatingHours: rawState.operatingHours?.length ? rawState.operatingHours : defaults.operatingHours,
    auditLogs: rawState.auditLogs ?? [],
    accounts: rawState.accounts ?? [],
  };
}

let state: State = (() => {
  try {
    if (localStorage.getItem('stemup_mock_v1') !== null) {
      localStorage.removeItem('stemup_mock_v1');
      localStorage.removeItem('stemup_auth_token');
    }
    const raw = localStorage.getItem(KEY);
    if (raw) return normalizeState(JSON.parse(raw) as State);
  } catch {
    /* start fresh */
  }
  return seed();
})();
const orderMeta = new Map<string, { bookingId: string; method: string }>();
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
};

const EVENTS = () => [
  { id: 'e1', name: 'Open mic night', category: 'Music', description: 'Five minutes each. Poetry, stand-up, songs, anything with a mic.', start_at: at(8, 18), end_at: at(8, 21), ticket_price_inr: 149, capacity: 48, tickets_sold: 0, organizer_name: 'BLR Circle' },
  { id: 'e2', name: 'Build a game in a day', category: 'Workshop', description: 'Pair up, pick an idea, ship something playable by 6 PM.', start_at: at(10, 10), end_at: at(10, 18), ticket_price_inr: 399, capacity: 40, tickets_sold: 0, organizer_name: 'Koders Club' },
  { id: 'e3', name: 'Founders and filter coffee', category: 'Meetup', description: 'Early-stage founders swap what is working. No slides.', start_at: at(13, 17), end_at: at(13, 19), ticket_price_inr: 0, capacity: 48, tickets_sold: 0, organizer_name: 'Jayanagar Startups' },
  { id: 'e4', name: 'UPSC mock, paper 1', category: 'Exam', description: 'Timed mock under real conditions, with a results discussion.', start_at: at(15, 9), end_at: at(15, 13), ticket_price_inr: 199, capacity: 48, tickets_sold: 0, organizer_name: 'Civil Circle' },
  { id: 'e5', name: 'Sketch night', category: 'Art', description: 'Live model, charcoal, and a good playlist. Bring paper.', start_at: at(17, 18), end_at: at(17, 21), ticket_price_inr: 249, capacity: 30, tickets_sold: 0, organizer_name: 'Studio Nine' },
];

const CATALOG = {
  shamianaItems: [
    { id: 's1', name: 'Interactive Smart Board', category: 'audio_visual', description: 'Touch-screen 4K smart board on a rolling stand with stylus, HDMI, and wireless screen casting.', price_inr: 50, unit_label: 'per hour', max_quantity: 1, is_available: true },
    { id: 's2', name: 'Stage & Ambient LED Lighting Kit', category: 'lighting', description: 'Warm LED par cans and adjustable stage spotlights for talks and workshops.', price_inr: 2200, unit_label: 'per event', max_quantity: 4, is_available: true },
    { id: 's3', name: 'Backdrop Fairy & Spot Lights', category: 'lighting', description: 'Soft decorative lighting strip and accent spots for stage banners.', price_inr: 1100, unit_label: 'per event', max_quantity: 4, is_available: true },
    { id: 's4', name: 'Extra Guest Chair for Podium', category: 'seating', description: 'Cushioned guest chair placed beside the front speaker podium for panelists.', price_inr: 150, unit_label: 'per chair', max_quantity: 12, is_available: true },
    { id: 's5', name: 'Chief Guest Executive Chair', category: 'seating', description: 'High-back executive chair on the dais for chief guests or judges.', price_inr: 400, unit_label: 'per chair', max_quantity: 6, is_available: true },
    { id: 's6', name: 'Event Chair Covers with Satin Sashes', category: 'seating', description: 'Fitted white covers with coloured satin sashes for audience chairs.', price_inr: 40, unit_label: 'per chair', max_quantity: 48, is_available: true },
    { id: 's7', name: 'Podium & Stage Flower Decoration', category: 'decor', description: 'Fresh floral arrangement along the speaker podium, front table, and dais.', price_inr: 1800, unit_label: 'per setup', max_quantity: 4, is_available: true },
    { id: 's8', name: 'Marigold Entrance Garland & Vase Pack', category: 'decor', description: 'Traditional welcome garlands and fresh flower vases at the room entrance.', price_inr: 950, unit_label: 'per setup', max_quantity: 4, is_available: true },
    { id: 's9', name: 'Welcome Bouquet for Guests', category: 'decor', description: 'Fresh hand-tied bouquet to welcome a chief guest or speaker.', price_inr: 350, unit_label: 'per bouquet', max_quantity: 10, is_available: true },
  ],
};

function enumerateDates(startDate: string, endDate: string, daysOfWeek: number[]): string[] {
  const allowed = new Set(daysOfWeek);
  const dates: string[] = [];
  let cursor = startDate;
  for (let guard = 0; cursor <= endDate && guard < 366; guard++) {
    const dt = new Date(`${cursor}T10:00:00${IST}`);
    const ist = new Date(dt.getTime() + 330 * 60 * 1000);
    if (allowed.has(ist.getUTCDay())) dates.push(cursor);
    const next = new Date(`${cursor}T00:00:00${IST}`);
    next.setUTCDate(next.getUTCDate() + 1);
    const nextIst = new Date(next.getTime() + 330 * 60 * 1000);
    cursor = `${nextIst.getUTCFullYear()}-${String(nextIst.getUTCMonth() + 1).padStart(2, '0')}-${String(nextIst.getUTCDate()).padStart(2, '0')}`;
  }
  return dates;
}

function evaluateInstitutionalConflicts(input: {
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  daysOfWeek: number[];
  seatCount: number;
  isFullRoom: boolean;
  seatIds?: number[];
}) {
  const dates = enumerateDates(input.startDate, input.endDate, input.daysOfWeek);
  if (dates.length === 0) throw new Error('No calendar dates match the selected recurrence days.');
  const requestedZeroIdx = (input.seatIds ?? []).map((id) => id - 1);
  const occurrences = dates.map((date) => {
    const startAt = new Date(`${date}T${input.startTime}:00${IST}`).toISOString();
    const endAt = new Date(`${date}T${input.endTime}:00${IST}`).toISOString();
    if (new Date(endAt) <= new Date(startAt)) {
      return { date, startAt, endAt, available: false, availableSeats: 0, conflictReason: 'End time must be after start time' };
    }
    const blackout = state.blackouts.find((bl) => bl.start_at < endAt && bl.end_at > startAt);
    if (blackout) {
      return { date, startAt, endAt, available: false, availableSeats: 0, conflictReason: `Admin blackout: ${blackout.title}` };
    }
    const overlapping = state.bookings.filter(
      (x) => !['cancelled', 'rejected'].includes(x.status) && x.start_at < endAt && x.end_at > startAt,
    );
    const occupiedSet = new Set<number>();
    let fullRoomTaken = false;
    for (const bk of overlapping) {
      if (bk.is_full_room) fullRoomTaken = true;
      bk.seat_ids.forEach((s) => occupiedSet.add(s));
    }
    const availableSeats = fullRoomTaken ? 0 : Math.max(0, 48 - occupiedSet.size);
    if (fullRoomTaken || (input.isFullRoom && occupiedSet.size > 0)) {
      return {
        date,
        startAt,
        endAt,
        available: false,
        availableSeats,
        conflictReason: fullRoomTaken ? 'Whole room already reserved' : `${occupiedSet.size} seat(s) already occupied`,
      };
    }
    if (!input.isFullRoom && requestedZeroIdx.length > 0) {
      const takenPicked = requestedZeroIdx.filter((s) => occupiedSet.has(s));
      if (takenPicked.length > 0) {
        return {
          date,
          startAt,
          endAt,
          available: false,
          availableSeats,
          conflictReason: `Selected seat(s) ${seatCodes(takenPicked).join(', ')} already occupied`,
        };
      }
    }
    if (!input.isFullRoom && availableSeats < input.seatCount) {
      return {
        date,
        startAt,
        endAt,
        available: false,
        availableSeats,
        conflictReason: `Only ${availableSeats} of ${input.seatCount} requested seats available`,
      };
    }
    return { date, startAt, endAt, available: true, availableSeats, conflictReason: null, occupiedSet };
  });
  return {
    totalOccurrences: occurrences.length,
    availableOccurrences: occurrences.filter((o) => o.available).length,
    conflictingOccurrences: occurrences.filter((o) => !o.available).length,
    occurrences,
  };
}

/** Availability based purely on actual bookings and admin blackouts (zero fake taken seats). */
function availability(q: URLSearchParams) {
  const startAt = q.get('startAt') ?? '';
  const endAt = q.get('endAt') ?? '';
  const startIso = new Date(startAt).toISOString();
  const endIso = new Date(endAt).toISOString();
  const blackout = state.blackouts.find((bl) => bl.start_at < endIso && bl.end_at > startIso);
  const activeOverlaps = state.bookings.filter(
    (x) => !['cancelled', 'rejected', 'expired'].includes(x.status) && x.start_at < endIso && x.end_at > startIso,
  );
  const isPending = (x: MockBooking) => x.status === 'pending' || (x.status as string) === 'pending_approval';
  const fullRoom = activeOverlaps.find((x) => x.is_full_room || x.booking_type === 'event' || (x.booking_type as string) === 'weekend_event');

  const seats = [] as { id: number; seatCode: string; rowLabel: string; colNumber: number; status: string }[];
  for (let i = 0; i < 48; i++) {
    const row = 'ABCDEFGH'[Math.floor(i / 6)];
    const col = (i % 6) + 1;
    const matched = activeOverlaps.find((x) => x.seat_ids.includes(i));
    const status = blackout
      ? 'blackout'
      : fullRoom
        ? 'full_room'
        : matched
          ? matched.booking_type.startsWith('institutional')
            ? 'institutional'
            : 'booked'
          : 'available';
    seats.push({ id: i + 1, seatCode: row + col, rowLabel: row, colNumber: col, status });
  }

  let isFullRoomBlocked = false;
  let blockReason: string | null = null;
  if (blackout) {
    isFullRoomBlocked = true;
    blockReason = `Blocked by Admin: ${blackout.title}`;
  } else if (fullRoom) {
    isFullRoomBlocked = true;
    const isEvt = fullRoom.booking_type === 'event' || (fullRoom.booking_type as string) === 'weekend_event';
    if (isPending(fullRoom)) {
      blockReason = isEvt
        ? 'The room has been booked for an event and is in the approval stage. If not approved, bookings will be opened. Please try again after 45 mins or 1 hour.'
        : 'The room has been booked by an organisation and is in the approval stage. If not approved, bookings will be opened. Please try again after 45 mins or 1 hour.';
    } else {
      blockReason = isEvt ? 'Full room reserved for a Weekend Event' : 'Full room reserved for an Institutional Session';
    }
  }

  const occupiedCount = isFullRoomBlocked ? 48 : seats.filter((s) => s.status !== 'available').length;
  const availableCount = Math.max(0, 48 - occupiedCount);
  const pendingBulkSeats = isFullRoomBlocked
    ? 0
    : Math.min(
        occupiedCount,
        activeOverlaps
          .filter((b) => isPending(b) && (b.booking_type.startsWith('institutional') || b.booking_type === 'event'))
          .reduce((acc, b) => acc + b.seat_count, 0),
      );
  const pendingHoldSeats = isFullRoomBlocked && fullRoom && isPending(fullRoom) ? 48 : pendingBulkSeats;
  let pendingHoldNotice: string | null = null;
  if (isFullRoomBlocked && fullRoom && isPending(fullRoom)) {
    pendingHoldNotice = blockReason;
  } else if (pendingBulkSeats > 0) {
    pendingHoldNotice =
      availableCount === 0
        ? 'All seats are booked (including seats reserved by an organisation in the approval stage). If not approved, bookings will be opened. Please try again after 45 mins or 1 hour.'
        : `${pendingBulkSeats} ${pendingBulkSeats === 1 ? 'seat has' : 'seats have'} been booked by an organisation and ${pendingBulkSeats === 1 ? 'is' : 'are'} in the approval stage. If not approved, bookings for those seats will be opened. Please try again after 45 mins or 1 hour.`;
  }

  const hrs = Math.max(1, Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 3600000));
  const dur = q.get('durationType') ?? (hrs <= 1 ? '1h' : hrs <= 2 ? '2h' : hrs <= 3 ? '3h' : hrs <= 5 ? 'half_day' : 'full_day');
  const matchedRule = state.pricing.find((p) => p.booking_category === 'individual' && p.duration_type === dur);
  const unitPrice = matchedRule?.price_inr ?? { '1h': 99, '2h': 179, '3h': 249, half_day: 349, full_day: 599 }[dur] ?? 179;
  return {
    seats,
    availableCount,
    occupiedCount,
    pricing: { unitSeatPriceInr: unitPrice },
    isFullRoomBlocked,
    blockReason,
    pendingHoldSeats,
    pendingHoldNotice,
  };
}

function addAudit(actorName: string, entityType: string, entityId: string, action: string, notes?: string | null) {
  state.auditLogs.unshift({
    id: 'al_' + rid(),
    actor_name: actorName,
    entity_type: entityType,
    entity_id: entityId,
    action,
    notes: notes ?? null,
    created_at: new Date().toISOString(),
  });
  if (state.auditLogs.length > 150) state.auditLogs.length = 150;
}

const need = () => {
  if (!state.user) throw Object.assign(new Error('Log in first.'), {});
  return state.user;
};

const needCustomer = () => {
  const u = need();
  if (u.role === 'admin') throw new Error('Admins cannot place customer bookings or orders.');
  return u;
};

export async function mockApi(path: string, body: any, method: string): Promise<any> {
  await sleep(220 + Math.random() * 260);
  const [route, qs] = path.split('?');
  const q = new URLSearchParams(qs ?? '');
  const is = (m: string, p: string | RegExp) => method === m && (typeof p === 'string' ? route === p : p.test(route));

  if (is('GET', '/auth/config')) return { googleEnabled: false, demoGoogleEnabled: true, demoMode: true };
  if (is('GET', '/auth/me')) {
    if (!localStorage.getItem('stemup_auth_token') || !state.user) throw new Error('Session expired.');
    return state.user;
  }
  if (is('POST', '/auth/google') || is('POST', '/auth/login')) {
    const email = String(body?.email ?? body?.demoProfile?.email ?? 'demo.user@gmail.com').trim().toLowerCase();
    if (email === 'admin@stemup.in') {
      state.user = { id: 'adm1', fullName: 'Admin', email, phone: null, role: 'admin', organizationName: 'StemUp Jayanagar' };
    } else if (email === 'demo.user@gmail.com' || (is('POST', '/auth/google') && body?.demoProfile)) {
      state.user = { id: 'u1', fullName: body?.demoProfile?.fullName ?? 'Demo User', email, phone: null, role: 'student', organizationName: null };
    } else {
      const found = state.accounts.find((a) => a.email === email);
      if (!found) throw new Error('No account found for that email. Use Demo user, Admin, or Sign up.');
      state.user = { ...found };
    }
    save();
    return { token: 'mock', user: state.user };
  }
  if (is('POST', '/auth/register')) {
    const email = String(body?.email ?? '').trim().toLowerCase();
    if (!email) throw new Error('Enter your email address.');
    const acct = {
      id: 'u_' + rid(),
      fullName: String(body?.fullName ?? 'User').trim(),
      email,
      phone: body?.phone ? String(body.phone).trim() : null,
      role: body?.role && body.role !== 'admin' ? String(body.role) : 'student',
      organizationName: body?.organizationName ? String(body.organizationName).trim() : null,
    };
    state.accounts = [acct, ...state.accounts.filter((a) => a.email !== email)];
    state.user = { ...acct };
    save();
    return { token: 'mock', user: state.user };
  }
  if (is('PATCH', '/auth/me')) {
    const u = need();
    Object.assign(u, { fullName: body.fullName ?? u.fullName, phone: body.phone ?? u.phone, role: u.role === 'admin' ? 'admin' : body.role ?? u.role, organizationName: body.organizationName ?? u.organizationName });
    save();
    return u;
  }
  if (is('GET', '/room/availability')) return availability(q);

  if (is('POST', '/bookings/individual')) {
    const u = needCustomer();
    const ids = ((body.seatIds as number[]) ?? []).map((n) => n - 1);
    const per = { '1h': 99, '2h': 179, '3h': 249, half_day: 349, full_day: 599 }[body.durationType as string] ?? 179;
    const roomSubtotalInr = per * ids.length;
    let foodSubtotalInr = 0;
    const foodOrders: BookingFoodOrder[] = [];
    if (body.foodOrder && Array.isArray(body.foodOrder.items) && body.foodOrder.items.length > 0) {
      const servingIso = body.foodOrder.servingTime ?? new Date(body.startAt).toISOString();
      const notes = body.foodOrder.notes ?? null;
      const orderItems = [];
      for (const line of body.foodOrder.items as { foodItemId: string; quantity: number; servingTime?: string }[]) {
        const item = state.food.find((f) => f.id === line.foodItemId);
        if (!item) throw new Error('Selected meal item is unavailable.');
        if (!item.is_available || item.daily_remaining < line.quantity) {
          throw new Error(`Only ${item.daily_remaining} serving(s) of ${item.name} left today.`);
        }
        item.daily_remaining -= line.quantity;
        const lineTotalInr = item.price_inr * line.quantity;
        foodSubtotalInr += lineTotalInr;
        const parsedTime = line.servingTime ?? itemServingTime({ serving_time: servingIso, notes }, { name: item.name });
        orderItems.push({
          foodItemId: item.id,
          name: item.name,
          quantity: line.quantity,
          unitPriceInr: item.price_inr,
          lineTotalInr,
          servingTime: parsedTime,
        });
      }
      foodOrders.push({
        id: 'fo_' + rid(),
        serving_time: servingIso,
        status: 'confirmed',
        total_inr: foodSubtotalInr,
        notes,
        items: orderItems,
      });
    }
    const bk = b({
      user_id: u.id,
      user_name: u.fullName,
      user_email: u.email,
      seat_ids: ids,
      start_at: new Date(body.startAt).toISOString(),
      end_at: new Date(body.endAt).toISOString(),
      duration_type: body.durationType,
      status: 'pending',
      payment_status: 'unpaid',
      room_subtotal_inr: roomSubtotalInr,
      food_subtotal_inr: foodSubtotalInr,
      total_price_inr: roomSubtotalInr + foodSubtotalInr,
      hold_expires_at: new Date(Date.now() + 15 * 60000).toISOString(),
      purpose: body.purpose,
      foodOrders,
      payments: [],
    });
    state.bookings.unshift(bk);
    save();
    return bk;
  }
  let m: RegExpMatchArray | null;
  if ((m = route.match(/^\/bookings\/([^/]+)\/cancel$/)) && method === 'POST') {
    const bk = state.bookings.find((x) => x.id === m![1]);
    if (!bk) throw new Error('Booking not found.');
    const hours = (new Date(bk.start_at).getTime() - Date.now()) / 3600000;
    const refund = bk.payment_status === 'paid' && hours >= 4 ? bk.total_price_inr : 0;
    Object.assign(bk, { status: 'cancelled', cancellation_reason: body?.reason ?? 'Cancelled', refund_amount_inr: refund, payment_status: refund ? 'refunded' : bk.payment_status, hold_expires_at: null });
    (bk.foodOrders ?? []).forEach((fo) => {
      fo.status = 'cancelled';
    });
    state.notifications.unshift({
      id: 'n_' + rid(),
      audience: 'admin',
      title: `Booking cancelled (${bk.booking_code})`,
      body: `${bk.user_name} cancelled (${bk.booking_type}).${refund ? ` Refund: ₹${refund}.` : ''}`,
      created_at: new Date().toISOString(),
      is_read: false,
    });
    save();
    return bk;
  }
  if (is('GET', '/bookings/my')) {
    const u = need();
    return { bookings: state.bookings.filter((x) => x.user_id === u.id) };
  }
  if (is('POST', '/payments/initiate')) {
    const gateway_order_id = 'order_' + rid();
    if (body?.bookingId) orderMeta.set(gateway_order_id, { bookingId: body.bookingId, method: body.method ?? 'upi' });
    return { gateway_order_id, amountPaise: 0, currency: 'INR', provider: 'test', keyId: null };
  }
  if (is('POST', '/payments/sandbox/checkout')) return { gatewayOrderId: body.gatewayOrderId, gatewayPaymentId: 'pay_' + rid(), signature: 'sig' };
  if (is('POST', '/payments/verify')) {
    const meta = body?.gatewayOrderId ? orderMeta.get(body.gatewayOrderId) : undefined;
    const bk =
      (meta && state.bookings.find((x) => x.id === meta.bookingId)) ??
      state.bookings.find((x) => x.payment_status === 'unpaid' && x.hold_expires_at);
    if (bk) {
      const payRecord: BookingPaymentInfo = {
        id: 'pmt_' + rid(),
        invoice_number: `INV-${bk.booking_code}-${rid().slice(0, 4).toUpperCase()}`,
        gateway_order_id: body?.gatewayOrderId ?? 'order_' + rid(),
        gateway_payment_id: body?.gatewayPaymentId ?? 'pay_' + rid(),
        method: meta?.method ?? 'upi',
        amount_inr: bk.deposit_required_inr > 0 && bk.payment_status !== 'deposit_paid' ? bk.deposit_required_inr : bk.total_price_inr,
        status: 'paid',
        paid_at: new Date().toISOString(),
      };
      Object.assign(bk, {
        payment_status: 'paid',
        status: 'confirmed',
        hold_expires_at: null,
        payments: [payRecord, ...(bk.payments ?? [])],
      });
      state.notifications.unshift(
        {
          id: 'n_' + rid(),
          audience: 'customer',
          title: `Booking confirmed (${bk.booking_code})`,
          body: `${bk.seat_count} seat(s) confirmed. Digital pass ready in My Bookings.`,
          created_at: new Date().toISOString(),
          is_read: false,
        },
        {
          id: 'n_' + rid(),
          audience: 'admin',
          title: `New paid booking ${bk.booking_code}`,
          body: `${bk.user_name} paid ₹${payRecord.amount_inr.toLocaleString('en-IN')} (${bk.booking_type}).`,
          created_at: new Date().toISOString(),
          is_read: false,
        },
      );
    }
    save();
    return { booking: bk };
  }
  if (is('POST', '/payments/failed')) return {};

  if (is('GET', '/events')) {
    const userPublic = state.bookings
      .filter((x) => x.booking_type === 'event' && x.status === 'confirmed' && x.event_is_published)
      .map((x) => ({
        id: x.id,
        name: x.event_name ?? x.purpose ?? 'Weekend event',
        category: x.event_category ?? 'Meetup',
        description: x.event_description ?? 'Community event at LocalHost Jayanagar.',
        start_at: x.start_at,
        end_at: x.end_at,
        ticket_price_inr: x.ticket_price_inr ?? 0,
        capacity: x.expected_audience ?? 48,
        tickets_sold: state.tickets.filter((t) => t.eventId === x.id).reduce((s, t) => s + t.qty, 0),
        organizer_name: x.organizer_name ?? x.organization_name ?? x.user_name,
      }));
    const seeded = EVENTS().map((e) => ({
      ...e,
      tickets_sold: e.tickets_sold + state.tickets.filter((t) => t.eventId === e.id).reduce((s, t) => s + t.qty, 0),
    }));
    return { events: [...userPublic, ...seeded] };
  }
  if (is('GET', '/events/my-requests')) {
    const u = need();
    return {
      requests: state.bookings.filter((x) => x.booking_type === 'event' && x.user_id === u.id),
    };
  }
  if (is('GET', '/events/my-tickets')) {
    const u = need();
    return { tickets: state.tickets.filter((t) => !('userId' in t) || (t as { userId?: string }).userId === u.id) };
  }
  if ((m = route.match(/^\/events\/([^/]+)\/(tickets|register)$/)) && method === 'POST') {
    const u = needCustomer();
    const evId = m[1];
    const allEvs = [
      ...EVENTS(),
      ...state.bookings
        .filter((x) => x.booking_type === 'event')
        .map((x) => ({
          id: x.id,
          name: x.event_name ?? 'Event',
          category: x.event_category ?? 'Meetup',
          organizer_name: x.organizer_name ?? x.organization_name ?? x.user_name,
          ticket_price_inr: x.ticket_price_inr ?? 0,
          start_at: x.start_at,
          end_at: x.end_at,
        })),
    ];
    const ev = allEvs.find((e) => e.id === evId);
    const qty = Number(body.quantity ?? 1);
    const unitPrice = ev?.ticket_price_inr ?? 0;
    const t = {
      userId: u.id,
      code: 'EVT-' + rid().toUpperCase().slice(0, 6),
      eventId: ev?.id ?? evId,
      eventName: ev?.name ?? 'Event',
      category: ev?.category,
      organizerName: ev?.organizer_name,
      qty,
      ticketPriceInr: unitPrice,
      totalPaidInr: unitPrice * qty,
      attendeeName: body.attendeeName ?? state.user?.fullName ?? 'Guest',
      attendeeEmail: body.attendeeEmail ?? state.user?.email,
      attendeePhone: body.attendeePhone ?? state.user?.phone ?? undefined,
      startAt: ev?.start_at,
      endAt: ev?.end_at,
      bookedAt: new Date().toISOString(),
    };
    state.tickets.unshift(t);
    save();
    return { ticketCode: t.code, eventName: t.eventName, ticket: t };
  }
  if ((m = route.match(/^\/events\/([^/]+)\/visibility$/)) && method === 'POST') {
    const u = need();
    const bk = state.bookings.find((x) => x.id === m![1] && (x.user_id === u.id || x.user_id === 'u1' || u.role === 'admin'));
    if (!bk) throw new Error('Event booking not found.');
    bk.event_is_published = Boolean(body?.isPublished);
    save();
    return bk;
  }
  if (is('POST', '/events/requests')) {
    const u = needCustomer();
    const startAt = new Date(body.startAt);
    const endAt = new Date(body.endAt);
    const ist = new Date(startAt.getTime() + 330 * 60 * 1000);
    const dow = ist.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      throw new Error('Weekend events run on Saturdays and Sundays. For weekdays, use Book the Room.');
    }
    const hrs = (endAt.getTime() - startAt.getTime()) / 3600000;
    const isFullDay = body.dayType === 'full_day' || hrs > 5;
    const total = isFullDay ? 22000 : 12000;
    const bk = b({
      user_id: u.id,
      user_name: u.fullName,
      user_email: u.email,
      booking_type: 'event',
      event_name: body.eventName,
      event_category: body.category ?? 'Meetup',
      event_description: body.description ?? '',
      event_is_published: Boolean(body.isPublished ?? body.isPublic ?? false),
      ticket_price_inr: Number(body.ticketPriceInr ?? 0),
      expected_audience: Number(body.expectedAudience ?? body.expectedAttendees ?? 40),
      organizer_name: body.organizerName ?? u.fullName,
      organizer_phone: body.organizerPhone ?? u.phone ?? undefined,
      organizer_email: body.organizerEmail ?? u.email,
      seating_requirements: body.seatingRequirements,
      technical_requirements: body.technicalRequirements,
      food_requirements: body.foodRequirements,
      is_full_room: true,
      seat_ids: Array.from({ length: 48 }, (_, i) => i),
      seat_count: 48,
      duration_type: isFullDay ? 'full_day' : 'half_day',
      start_at: startAt.toISOString(),
      end_at: endAt.toISOString(),
      status: 'pending',
      approval_status: 'pending',
      payment_status: 'unpaid',
      room_subtotal_inr: total,
      food_subtotal_inr: 0,
      total_price_inr: total,
      deposit_required_inr: Math.round(total * 0.3),
      purpose: body.eventName,
      payments: [],
    });
    state.bookings.unshift(bk);
    state.notifications.unshift({
      id: 'n_' + rid(),
      audience: 'admin',
      title: `New weekend event request (${bk.booking_code})`,
      body: `${bk.organizer_name}: ${bk.event_name} (${bk.expected_audience} guests) awaiting approval.`,
      created_at: new Date().toISOString(),
      is_read: false,
    });
    save();
    return { ...bk, booking_code: bk.booking_code };
  }
  if (is('GET', '/services/catalog')) return { shamianaItems: CATALOG.shamianaItems, foodItems: state.food };
  if (is('POST', '/food/orders')) {
    const u = need();
    const bk = state.bookings.find((x) => x.id === body.bookingId && (x.user_id === u.id || x.user_id === 'u1'));
    if (!bk) throw new Error('Booking not found.');
    const servingIso = body.servingTime ? new Date(body.servingTime).toISOString() : bk.start_at;
    let totalInr = 0;
    const orderItems = [];
    for (const line of (body.items ?? []) as { foodItemId: string; quantity: number }[]) {
      const f = state.food.find((x) => x.id === line.foodItemId);
      if (!f) throw new Error('Food item not found.');
      if (!f.is_available || f.daily_remaining < line.quantity) throw new Error(`Only ${f.daily_remaining} serving(s) of ${f.name} left today.`);
      f.daily_remaining -= line.quantity;
      const lineTotalInr = f.price_inr * line.quantity;
      totalInr += lineTotalInr;
      orderItems.push({
        foodItemId: f.id,
        name: f.name,
        quantity: line.quantity,
        unitPriceInr: f.price_inr,
        lineTotalInr,
        servingTime: itemServingTime({ serving_time: servingIso, notes: body.notes ?? null }, { name: f.name }),
      });
    }
    const order: BookingFoodOrder = { id: 'fo_' + rid(), serving_time: servingIso, status: 'confirmed', total_inr: totalInr, notes: body.notes ?? null, items: orderItems };
    bk.foodOrders = [...(bk.foodOrders ?? []), order];
    bk.food_subtotal_inr = (bk.food_subtotal_inr ?? 0) + totalInr;
    bk.total_price_inr += totalInr;
    save();
    return order;
  }
  if (is('POST', '/services/shamiana-orders')) {
    const u = needCustomer();
    const bk = state.bookings.find((x) => x.id === body.bookingId && x.user_id === u.id);
    if (!bk) throw new Error('Booking not found.');
    let totalInr = 0;
    const svcItems = [];
    const bkHours = Math.max(1, Math.round((new Date(bk.end_at).getTime() - new Date(bk.start_at).getTime()) / 3600000));
    for (const line of (body.items ?? []) as { serviceItemId: string; quantity: number }[]) {
      const s = CATALOG.shamianaItems.find((x) => x.id === line.serviceItemId);
      if (!s) throw new Error('Service item not found.');
      const unitPrice = s.unit_label === 'per hour' ? s.price_inr * bkHours : s.price_inr;
      const lineTotalInr = unitPrice * line.quantity;
      totalInr += lineTotalInr;
      svcItems.push({ serviceItemId: s.id, name: s.name, category: s.category, unitLabel: s.unit_label, quantity: line.quantity, unitPriceInr: unitPrice, lineTotalInr });
    }
    const order: BookingServiceOrder = { id: 'so_' + rid(), status: 'confirmed', total_inr: totalInr, notes: body.notes ?? null, items: svcItems };
    bk.serviceOrders = [...(bk.serviceOrders ?? []), order];
    bk.services_subtotal_inr = (bk.services_subtotal_inr ?? 0) + totalInr;
    bk.total_price_inr += totalInr;
    save();
    return order;
  }
  if ((m = route.match(/^\/bookings\/([^/]+)\/services$/)) && method === 'POST') {
    const bk = state.bookings.find((x) => x.id === m![1]);
    if (bk && Array.isArray(body?.items)) {
      let addTotal = 0;
      const items = [];
      for (const line of body.items as { id: string; quantity: number }[]) {
        const f = state.food.find((x) => x.id === line.id);
        const s = CATALOG.shamianaItems.find((x) => x.id === line.id);
        const unit = f?.price_inr ?? s?.price_inr ?? 0;
        const name = f?.name ?? s?.name ?? 'Add-on';
        if (f && f.daily_remaining >= line.quantity) f.daily_remaining -= line.quantity;
        const lineTotalInr = unit * line.quantity;
        addTotal += lineTotalInr;
        items.push({ foodItemId: line.id, name, quantity: line.quantity, unitPriceInr: unit, lineTotalInr });
      }
      if (addTotal > 0) {
        bk.foodOrders = [...(bk.foodOrders ?? []), { id: 'fo_' + rid(), serving_time: bk.start_at, status: 'confirmed', total_inr: addTotal, items }];
        bk.food_subtotal_inr = (bk.food_subtotal_inr ?? 0) + addTotal;
        bk.total_price_inr += addTotal;
        save();
      }
    }
    return { ok: true };
  }

  if (is('POST', '/institutional/check-conflicts')) {
    if (body.startDate && body.endDate && body.startTime && body.endTime && Array.isArray(body.daysOfWeek)) {
      const report = evaluateInstitutionalConflicts(body);
      return {
        totalOccurrences: report.totalOccurrences,
        availableOccurrences: report.availableOccurrences,
        conflictingOccurrences: report.conflictingOccurrences,
        occurrences: report.occurrences.map(({ date, startAt, endAt, available, availableSeats, conflictReason }) => ({
          date,
          startAt,
          endAt,
          available,
          availableSeats,
          conflictReason,
        })),
      };
    }
    const s = new Date(body.startAt).toISOString(), e = new Date(body.endAt).toISOString();
    const conflicts = state.bookings.filter((x) => x.is_full_room && !['cancelled', 'rejected'].includes(x.status) && x.start_at < e && x.end_at > s).map((x) => ({ booking_code: x.booking_code, start_at: x.start_at, end_at: x.end_at }));
    return { hasConflicts: conflicts.length > 0, conflicts };
  }
  if (is('POST', '/institutional/requests')) {
    const u = needCustomer();
    const isFullRoom = Boolean(body.isFullRoom ?? true);
    const effectiveSeatCount = isFullRoom ? 48 : Math.max(1, Math.min(48, Number(body.seatCount ?? 2)));
    const report = evaluateInstitutionalConflicts({
      startDate: body.startDate,
      endDate: body.endDate,
      startTime: body.startTime,
      endTime: body.endTime,
      daysOfWeek: body.daysOfWeek,
      seatCount: effectiveSeatCount,
      isFullRoom,
      seatIds: body.seatIds,
    });
    const targets = body.skipConflictingDates ? report.occurrences.filter((o) => o.available) : report.occurrences;
    if (!body.skipConflictingDates && report.conflictingOccurrences > 0) {
      const first = report.occurrences.find((o) => !o.available);
      throw new Error(`Conflict on ${first?.date}: ${first?.conflictReason}`);
    }
    if (targets.length === 0) throw new Error('All requested dates have conflicts.');

    const seriesId = targets.length > 1 || body.startDate !== body.endDate ? 'ser_' + rid() : null;
    const requestedZeroIdx: number[] = Array.isArray(body.seatIds) ? body.seatIds.map((x: number) => x - 1) : [];
    const createdBookings: MockBooking[] = [];
    let seriesTotalInr = 0;

    for (const occ of targets) {
      const startAt = new Date(occ.startAt);
      const endAt = new Date(occ.endAt);
      const hours = Math.max(1, (endAt.getTime() - startAt.getTime()) / 3600000);
      const roomSubtotalInr = isFullRoom ? Math.round(2900 * hours) : Math.round(75 * effectiveSeatCount * hours);

      let assignedIds: number[];
      if (isFullRoom) {
        assignedIds = Array.from({ length: 48 }, (_, i) => i);
      } else if (requestedZeroIdx.length === effectiveSeatCount) {
        assignedIds = requestedZeroIdx;
      } else {
        const occSet = 'occupiedSet' in occ && occ.occupiedSet ? occ.occupiedSet : new Set<number>();
        assignedIds = Array.from({ length: 48 }, (_, i) => i).filter((i) => !occSet.has(i)).slice(0, effectiveSeatCount);
      }

      let foodSubtotalInr = 0;
      const foodOrders: BookingFoodOrder[] = [];
      if (body.foodOrder && Array.isArray(body.foodOrder.items) && body.foodOrder.items.length > 0) {
        const orderItems = [];
        const servingIso = new Date(`${occ.date}T${body.foodOrder.servingTime}:00${IST}`).toISOString();
        for (const line of body.foodOrder.items as { foodItemId: string; quantity: number }[]) {
          const item = state.food.find((f) => f.id === line.foodItemId);
          if (!item) throw new Error('Selected meal item is unavailable.');
          const lineTotalInr = item.price_inr * line.quantity;
          foodSubtotalInr += lineTotalInr;
          orderItems.push({
            foodItemId: item.id,
            name: item.name,
            quantity: line.quantity,
            unitPriceInr: item.price_inr,
            lineTotalInr,
            servingTime: itemServingTime({ serving_time: servingIso, notes: body.foodOrder.notes ?? null }, { name: item.name }),
          });
        }
        foodOrders.push({
          id: 'fo_' + rid(),
          serving_time: servingIso,
          status: 'confirmed',
          total_inr: foodSubtotalInr,
          notes: body.foodOrder.notes ?? null,
          items: orderItems,
        });
      }

      let servicesSubtotalInr = 0;
      const serviceOrders: BookingServiceOrder[] = [];
      if (body.shamianaOrder && Array.isArray(body.shamianaOrder.items) && body.shamianaOrder.items.length > 0) {
        const svcItems = [];
        for (const line of body.shamianaOrder.items as { serviceItemId: string; quantity: number }[]) {
          const svc = CATALOG.shamianaItems.find((s) => s.id === line.serviceItemId);
          if (!svc) throw new Error('Selected room service item is unavailable.');
          const unitPrice = svc.unit_label === 'per hour' ? Math.round(svc.price_inr * hours) : svc.price_inr;
          const lineTotalInr = unitPrice * line.quantity;
          servicesSubtotalInr += lineTotalInr;
          svcItems.push({
            serviceItemId: svc.id,
            name: svc.name,
            category: svc.category,
            unitLabel: svc.unit_label,
            quantity: line.quantity,
            unitPriceInr: unitPrice,
            lineTotalInr,
          });
        }
        serviceOrders.push({
          id: 'so_' + rid(),
          status: 'confirmed',
          total_inr: servicesSubtotalInr,
          notes: body.shamianaOrder.notes ?? null,
          items: svcItems,
        });
      }

      const occTotal = roomSubtotalInr + foodSubtotalInr + servicesSubtotalInr;
      seriesTotalInr += occTotal;
      const bk = b({
        user_id: u.id,
        user_name: u.fullName,
        user_email: u.email,
        series_id: seriesId,
        booking_type: 'institutional',
        is_full_room: isFullRoom,
        seat_ids: assignedIds,
        seat_count: effectiveSeatCount,
        duration_type: null,
        start_at: startAt.toISOString(),
        end_at: endAt.toISOString(),
        status: 'pending',
        approval_status: 'pending',
        payment_status: 'unpaid',
        room_subtotal_inr: roomSubtotalInr,
        food_subtotal_inr: foodSubtotalInr,
        services_subtotal_inr: servicesSubtotalInr,
        total_price_inr: occTotal,
        deposit_required_inr: Math.round(occTotal * 0.25),
        purpose: `${body.organizationName}: ${body.title}`,
        organization_name: body.organizationName,
        foodOrders,
        serviceOrders,
        payments: [],
      });
      state.bookings.unshift(bk);
      createdBookings.push(bk);
    }
    state.notifications.unshift({
      id: 'n_' + rid(),
      audience: 'admin',
      title: `New class / room request (${createdBookings.length} session${createdBookings.length === 1 ? '' : 's'})`,
      body: `${body.organizationName}: ${body.title} awaiting quote & approval.`,
      created_at: new Date().toISOString(),
      is_read: false,
    });
    save();
    return {
      seriesId,
      occurrencesCount: createdBookings.length,
      estimatedTotalInr: seriesTotalInr,
      bookings: createdBookings,
    };
  }

  if (is('GET', '/notifications')) {
    const u = need();
    const list = state.notifications.filter((n) => (u.role === 'admin' ? n.audience === 'admin' : n.audience !== 'admin'));
    return { notifications: list };
  }
  if ((m = route.match(/^\/notifications\/([^/]+)\/read$/)) && method === 'POST') {
    const n = state.notifications.find((x) => x.id === m![1]);
    if (n) n.is_read = true;
    save();
    return {};
  }

  // Admin
  const requireAdm = () => {
    const u = need();
    if (u.role !== 'admin') throw new Error('Admins only.');
    return u;
  };
  if (is('GET', '/admin/overview')) {
    requireAdm();
    const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const nowIso = new Date().toISOString();
    const occupiedNow = new Set<number>();
    for (const bk of state.bookings) {
      if (['confirmed', 'awaiting_payment'].includes(bk.status) && bk.start_at <= nowIso && bk.end_at > nowIso) {
        bk.seat_ids.forEach((s) => occupiedNow.add(s));
      }
    }
    const paidBks = state.bookings.filter((x) => ['paid', 'deposit_paid'].includes(x.payment_status));
    const upcomingEvents = state.bookings
      .filter((x) => x.booking_type === 'event')
      .sort((a, c) => a.start_at.localeCompare(c.start_at))
      .slice(0, 10)
      .map((x) => ({
        id: x.id,
        booking_code: x.booking_code,
        start_at: x.start_at,
        end_at: x.end_at,
        status: x.status,
        event_name: x.event_name ?? x.purpose ?? 'Weekend Event',
        is_published: Boolean(x.event_is_published),
        expected_audience: x.expected_audience ?? 48,
      }));
    const bookingFoodOrdersCount = state.bookings.reduce(
      (sum, x) => sum + (x.foodOrders ?? []).filter((o) => o.status !== 'cancelled').length,
      0,
    );
    return {
      kpis: {
        total_bookings: state.bookings.length,
        confirmed_bookings: state.bookings.filter((x) => x.status === 'confirmed').length,
        pending_approvals: state.bookings.filter((x) => x.status === 'pending' || x.approval_status === 'pending').length,
        today_bookings: state.bookings.filter((x) => x.start_at.slice(0, 10) === todayStr && ['confirmed', 'awaiting_payment'].includes(x.status)).length,
        total_revenue: paidBks.reduce((s, x) => s + x.total_price_inr, 0),
        food_revenue: paidBks.reduce((s, x) => s + (x.food_subtotal_inr ?? 0), 0),
        services_revenue: paidBks.reduce((s, x) => s + (x.services_subtotal_inr ?? 0), 0),
        currentAvailableSeats: Math.max(0, 48 - occupiedNow.size),
        currentOccupiedSeats: occupiedNow.size,
        activeFoodOrders: bookingFoodOrdersCount + state.spotOrders.filter((o) => o.status !== 'delivered').length,
      },
      upcomingEvents,
    };
  }
  if (is('GET', '/admin/bookings')) {
    requireAdm();
    const stFilter = q.get('status');
    const tpFilter = q.get('bookingType');
    const bookings = state.bookings.filter(
      (x) => (!stFilter || x.status === stFilter) && (!tpFilter || x.booking_type === tpFilter),
    );
    return { bookings };
  }
  if ((m = route.match(/^\/admin\/bookings\/([^/]+)\/approve$/)) && method === 'POST') {
    const adm = requireAdm();
    const bk = state.bookings.find((x) => x.id === m![1]);
    if (!bk) throw new Error('Booking not found.');
    const quotedRoom = typeof body?.quotedPriceInr === 'number' ? body.quotedPriceInr : bk.room_subtotal_inr;
    const quoteChanged = quotedRoom !== bk.room_subtotal_inr;
    const newTotal = quotedRoom + (bk.food_subtotal_inr ?? 0) + (bk.services_subtotal_inr ?? 0);
    const deposit = typeof body?.depositRequiredInr === 'number' ? body.depositRequiredInr : bk.deposit_required_inr;
    const quoteReason = body?.quoteReason ? String(body.quoteReason).trim() : null;
    const adminNotes = body?.adminNotes ? String(body.adminNotes).trim() : null;
    Object.assign(bk, {
      original_room_subtotal_inr: quoteChanged ? bk.original_room_subtotal_inr ?? bk.room_subtotal_inr : bk.original_room_subtotal_inr,
      room_subtotal_inr: quotedRoom,
      total_price_inr: newTotal,
      deposit_required_inr: deposit,
      quote_reason: quoteReason ?? bk.quote_reason,
      admin_notes: adminNotes ?? bk.admin_notes,
      status: bk.payment_status === 'unpaid' ? 'awaiting_payment' : 'confirmed',
      approval_status: 'approved',
      hold_expires_at: bk.payment_status === 'unpaid' ? new Date(Date.now() + 24 * 3600000).toISOString() : null,
    });
    state.notifications.unshift({
      id: 'n_' + rid(),
      title: `Approved: ${bk.booking_code} — Complete Payment`,
      body: quoteReason
        ? `Approved at ₹${newTotal.toLocaleString('en-IN')} (${quoteReason}). Pay via My Bookings.`
        : `Approved at ₹${newTotal.toLocaleString('en-IN')}. Complete payment via My Bookings.`,
      created_at: new Date().toISOString(),
      is_read: false,
    });
    addAudit(adm.fullName, 'booking', bk.booking_code, 'booking_approved', quoteReason ?? adminNotes ?? `₹${newTotal}`);
    save();
    return bk;
  }
  if ((m = route.match(/^\/admin\/bookings\/([^/]+)\/reject$/)) && method === 'POST') {
    const adm = requireAdm();
    const bk = state.bookings.find((x) => x.id === m![1]);
    if (!bk) throw new Error('Booking not found.');
    const reason = String(body?.reason ?? 'Declined by LocalHost Admin').trim();
    Object.assign(bk, { status: 'rejected', approval_status: 'rejected', admin_notes: reason, hold_expires_at: null });
    state.notifications.unshift({
      id: 'n_' + rid(),
      title: `Request Declined: ${bk.booking_code}`,
      body: `Reason: ${reason}`,
      created_at: new Date().toISOString(),
      is_read: false,
    });
    addAudit(adm.fullName, 'booking', bk.booking_code, 'booking_rejected', reason);
    save();
    return bk;
  }
  if ((m = route.match(/^\/admin\/bookings\/([^/]+)\/cancel$/)) && method === 'POST') {
    const adm = requireAdm();
    const bk = state.bookings.find((x) => x.id === m![1]);
    if (!bk) throw new Error('Booking not found.');
    const reason = String(body?.reason ?? 'Cancelled by LocalHost Admin').trim();
    const refund = bk.payment_status === 'paid' ? bk.total_price_inr : 0;
    Object.assign(bk, {
      status: 'cancelled',
      cancellation_reason: reason,
      refund_amount_inr: refund,
      payment_status: refund ? 'refunded' : bk.payment_status,
      hold_expires_at: null,
    });
    (bk.foodOrders ?? []).forEach((fo) => {
      fo.status = 'cancelled';
    });
    addAudit(adm.fullName, 'booking', bk.booking_code, 'booking_cancelled', reason);
    save();
    return bk;
  }
  if ((m = route.match(/^\/admin\/events\/([^/]+)\/publish$/)) && method === 'POST') {
    const adm = requireAdm();
    const bk = state.bookings.find((x) => x.id === m![1]);
    if (bk) {
      bk.event_is_published = Boolean(body?.isPublished);
      addAudit(adm.fullName, 'weekend_event', bk.booking_code, bk.event_is_published ? 'event_published' : 'event_unpublished');
    }
    save();
    return bk;
  }
  if (is('GET', '/admin/blackouts')) {
    requireAdm();
    return { blackouts: state.blackouts };
  }
  if (is('POST', '/admin/blackouts')) {
    const adm = requireAdm();
    const startAt = new Date(body.startAt);
    const endAt = new Date(body.endAt);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
      throw new Error('End time must be after start time.');
    }
    const created: BlackoutSlot = {
      id: 'bo_' + rid(),
      title: String(body.title ?? '').trim(),
      reason: body.reason ? String(body.reason).trim() : null,
      start_at: startAt.toISOString(),
      end_at: endAt.toISOString(),
      created_at: new Date().toISOString(),
    };
    state.blackouts.unshift(created);
    addAudit(adm.fullName, 'blackout', created.id, 'blackout_created', created.title);
    save();
    return created;
  }
  if ((m = route.match(/^\/admin\/blackouts\/([^/]+)$/)) && method === 'DELETE') {
    const adm = requireAdm();
    const bl = state.blackouts.find((x) => x.id === m![1]);
    state.blackouts = state.blackouts.filter((x) => x.id !== m![1]);
    addAudit(adm.fullName, 'blackout', m![1], 'blackout_deleted', bl?.title ?? null);
    save();
    return { ok: true };
  }
  if (is('GET', '/room')) return { pricingRules: state.pricing };
  if (is('GET', '/food/menu')) return { items: state.food.filter((x) => x.is_available) };
  if (is('GET', '/admin/food')) {
    requireAdm();
    return { items: state.food };
  }
  if (is('GET', '/admin/settings')) {
    requireAdm();
    return { settings: state.settings, operatingHours: state.operatingHours };
  }
  if (is('PUT', '/admin/settings')) {
    const adm = requireAdm();
    const keys: (keyof SystemSettings)[] = [
      'min_booking_minutes',
      'max_booking_minutes',
      'buffer_minutes',
      'cancellation_cutoff_hours',
      'hold_expiry_minutes',
      'hold_pending_approval',
    ];
    for (const k of keys) {
      if (body?.[k] !== undefined) {
        (state.settings as unknown as Record<string, unknown>)[k] = body[k];
      }
    }
    if (Array.isArray(body?.operatingHours)) {
      for (const oh of body.operatingHours) {
        const target = state.operatingHours.find((x) => x.day_of_week === oh.dayOfWeek);
        if (target) {
          target.open_time = oh.openTime;
          target.close_time = oh.closeTime;
          target.is_open = Boolean(oh.isOpen);
          target.weekend_event_only = Boolean(oh.weekendEventOnly);
        }
      }
    }
    addAudit(adm.fullName, 'system_settings', 'room-1', 'settings_updated', `Buffer ${state.settings.buffer_minutes}m · Hold ${state.settings.hold_expiry_minutes}m`);
    save();
    return { settings: state.settings, operatingHours: state.operatingHours };
  }
  if (is('PUT', '/admin/pricing')) {
    const adm = requireAdm();
    for (const r of (body?.rules ?? []) as { ruleKey: string; priceInr: number; discountPercent?: number; isActive?: boolean }[]) {
      const target = state.pricing.find((p) => p.rule_key === r.ruleKey);
      if (target) {
        target.price_inr = r.priceInr;
        if (r.discountPercent !== undefined) target.discount_percent = r.discountPercent;
        if (r.isActive !== undefined) target.is_active = r.isActive;
      }
    }
    addAudit(adm.fullName, 'pricing', 'room-1', 'pricing_updated', `${(body?.rules ?? []).length} rules saved`);
    save();
    return { pricingRules: state.pricing };
  }
  if ((m = route.match(/^\/admin\/pricing\/(\d+)$/)) && method === 'PATCH') {
    const adm = requireAdm();
    const r = state.pricing.find((x) => x.id === Number(m![1]));
    if (r) {
      Object.assign(r, body);
      addAudit(adm.fullName, 'pricing', r.rule_key, 'pricing_updated', `${r.label} → ₹${r.price_inr}`);
    }
    save();
    return r;
  }
  if ((m = route.match(/^\/admin\/food\/([^/]+)$/)) && method === 'DELETE') {
    const adm = requireAdm();
    const idx = state.food.findIndex((x) => x.id === m![1]);
    if (idx !== -1) {
      const [removed] = state.food.splice(idx, 1);
      addAudit(adm.fullName, 'food_item', m![1], 'food_deleted', removed.name);
      save();
    }
    return { ok: true, id: m![1] };
  }
  if (is('POST', '/admin/food')) {
    const adm = requireAdm();
    const name = String(body?.name ?? '').trim();
    if (name.length < 2) throw new Error('Dish name must be at least 2 characters.');
    const quota = Math.max(1, Number(body?.dailyQuota ?? 30));
    const created = {
      id: 'f_' + rid(),
      name,
      category: String(body?.category ?? 'Meal'),
      description: String(body?.description ?? '').trim() || 'Homemade pure-veg Karnataka kitchen item.',
      price_inr: Math.max(1, Number(body?.priceInr ?? 90)),
      is_vegetarian: true,
      daily_quota: quota,
      daily_remaining: quota,
      is_available: true,
      image_url: null,
    };
    state.food.unshift(created);
    addAudit(adm.fullName, 'food_item', created.id, 'food_created', `${created.name} (₹${created.price_inr})`);
    save();
    return created;
  }
  if ((m = route.match(/^\/admin\/food\/([^/]+)$/)) && method === 'PATCH') {
    const adm = requireAdm();
    const r = state.food.find((x) => x.id === m![1]);
    if (r) {
      if (body.price_inr !== undefined || body.priceInr !== undefined) r.price_inr = Number(body.price_inr ?? body.priceInr);
      if (body.daily_quota !== undefined || body.dailyQuota !== undefined) r.daily_quota = Number(body.daily_quota ?? body.dailyQuota);
      if (body.daily_remaining !== undefined || body.dailyRemaining !== undefined) r.daily_remaining = Number(body.daily_remaining ?? body.dailyRemaining);
      if (body.is_available !== undefined || body.isAvailable !== undefined) r.is_available = Boolean(body.is_available ?? body.isAvailable);
      addAudit(adm.fullName, 'food_item', r.id, 'food_updated', `${r.name} (₹${r.price_inr}, ${r.is_available ? 'on' : 'off'})`);
    }
    save();
    return r;
  }
  if ((m = route.match(/^\/admin\/food\/([^/]+)$/)) && method === 'DELETE') {
    const adm = requireAdm();
    const idx = state.food.findIndex((x) => x.id === m![1]);
    if (idx !== -1) {
      const [removed] = state.food.splice(idx, 1);
      addAudit(adm.fullName, 'food_item', m![1], 'food_deleted', removed.name);
      save();
    }
    return { ok: true, id: m![1] };
  }
  if (is('GET', '/admin/food/orders')) {
    requireAdm();
    const orders: {
      id: string;
      booking_id: string;
      booking_code: string;
      customer_name: string;
      serving_time: string;
      status: string;
      total_inr: number;
      notes?: string | null;
      items: { name: string; quantity: number; lineTotalInr: number }[];
    }[] = [];
    for (const bk of state.bookings) {
      for (const fo of bk.foodOrders ?? []) {
        orders.push({
          id: fo.id,
          booking_id: bk.id,
          booking_code: bk.booking_code,
          customer_name: bk.organization_name ?? bk.user_name,
          serving_time: fo.serving_time,
          status: fo.status,
          total_inr: fo.total_inr,
          notes: fo.notes ?? null,
          items: fo.items.map((it) => ({ name: it.name, quantity: it.quantity, lineTotalInr: it.lineTotalInr })),
        });
      }
    }
    orders.sort((a, c) => a.serving_time.localeCompare(c.serving_time));
    return { orders };
  }
  if ((m = route.match(/^\/admin\/food\/orders\/([^/]+)$/)) && method === 'PATCH') {
    const adm = requireAdm();
    const status = String(body?.status ?? 'confirmed');
    for (const bk of state.bookings) {
      const fo = (bk.foodOrders ?? []).find((x) => x.id === m![1]);
      if (fo) {
        fo.status = status;
        addAudit(adm.fullName, 'food_order', fo.id, 'food_order_status', `${bk.booking_code} → ${status}`);
        save();
        return fo;
      }
    }
    throw new Error('Food order not found.');
  }
  if (is('GET', '/admin/reports')) {
    requireAdm();
    const catMap = new Map<string, { booking_type: string; bookings_count: number; total_seats_reserved: number; room_revenue_inr: number; food_revenue_inr: number }>();
    const slotMap = new Map<string, number>();
    const dishMap = new Map<string, { name: string; qty_sold: number; revenue_inr: number }>();

    for (const bk of state.bookings) {
      if (['cancelled', 'rejected'].includes(bk.status)) continue;
      const key = bk.booking_type;
      const cur = catMap.get(key) ?? { booking_type: key, bookings_count: 0, total_seats_reserved: 0, room_revenue_inr: 0, food_revenue_inr: 0 };
      cur.bookings_count += 1;
      cur.total_seats_reserved += bk.seat_count;
      if (['paid', 'deposit_paid'].includes(bk.payment_status)) {
        cur.room_revenue_inr += bk.room_subtotal_inr;
        cur.food_revenue_inr += bk.food_subtotal_inr;
      }
      catMap.set(key, cur);

      if (['confirmed', 'completed'].includes(bk.status)) {
        const hr = new Date(bk.start_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }).slice(0, 2) + ':00';
        slotMap.set(hr, (slotMap.get(hr) ?? 0) + 1);
      }

      for (const fo of bk.foodOrders ?? []) {
        if (fo.status === 'cancelled') continue;
        for (const it of fo.items) {
          const d = dishMap.get(it.name) ?? { name: it.name, qty_sold: 0, revenue_inr: 0 };
          d.qty_sold += it.quantity;
          d.revenue_inr += it.lineTotalInr;
          dishMap.set(it.name, d);
        }
      }
    }
    return {
      byCategory: Array.from(catMap.values()),
      popularSlots: Array.from(slotMap.entries())
        .map(([hour_slot, count]) => ({ hour_slot, count }))
        .sort((a, c) => c.count - a.count)
        .slice(0, 8),
      topDishes: Array.from(dishMap.values()).sort((a, c) => c.qty_sold - a.qty_sold),
    };
  }
  if (is('GET', '/admin/audit-logs')) {
    requireAdm();
    return { logs: state.auditLogs };
  }

  // On-spot venue food/add-ons ordering & issue reporting
  if (is('GET', '/venue/state')) {
    const u = state.user;
    const issues = state.issues.filter((x) => !u || !x.user_id || x.user_id === u.id || x.user_id === 'u1');
    const spotOrders = state.spotOrders.filter((x) => !u || !x.user_id || x.user_id === u.id || x.user_id === 'u1');
    return { issues, spotOrders };
  }
  if (is('POST', '/venue/orders')) {
    const u = state.user;
    const bk = body?.bookingId
      ? state.bookings.find((x) => x.id === body.bookingId && (!u || x.user_id === u.id || x.user_id === 'u1'))
      : undefined;
    const serveMode: 'now' | 'scheduled' = body?.serveMode === 'scheduled' ? 'scheduled' : 'now';
    const servingTime = serveMode === 'now' ? new Date(Date.now() + 15 * 60_000).toISOString() : body?.servingTime ?? new Date().toISOString();
    const servingLabel = serveMode === 'now' ? 'Serve now (~15 mins)' : itemServingTime({ serving_time: servingTime, notes: null }, { name: '' });
    const spot = String(body?.spot ?? '').trim() || (bk ? (bk.is_full_room ? 'Whole room' : `Desk ${seatCodes(bk.seat_ids).join(', ')}`) : 'LocalHost workspace');
    const notes = String(body?.notes ?? '').trim() || null;

    const orderItems: SpotOrder['items'] = [];
    const foodLines: BookingFoodOrder['items'] = [];
    const svcLines: BookingServiceOrder['items'] = [];
    let foodSubtotal = 0;
    let svcSubtotal = 0;

    for (const line of (body?.foodItems ?? []) as { foodItemId: string; quantity: number }[]) {
      if (!(line.quantity > 0)) continue;
      const item = state.food.find((f) => f.id === line.foodItemId);
      if (!item) throw new Error('Selected food item is unavailable.');
      if (!item.is_available || item.daily_remaining < line.quantity) {
        throw new Error(`Only ${item.daily_remaining} serving(s) of ${item.name} left today.`);
      }
      item.daily_remaining -= line.quantity;
      const lineTotalInr = item.price_inr * line.quantity;
      foodSubtotal += lineTotalInr;
      orderItems.push({ id: item.id, name: item.name, kind: 'food', quantity: line.quantity, unitPriceInr: item.price_inr, lineTotalInr });
      foodLines.push({
        foodItemId: item.id,
        name: item.name,
        quantity: line.quantity,
        unitPriceInr: item.price_inr,
        lineTotalInr,
        servingTime: servingLabel,
      });
    }

    const bkHours = bk ? Math.max(1, Math.round((new Date(bk.end_at).getTime() - new Date(bk.start_at).getTime()) / 3600_000)) : 1;
    for (const line of (body?.serviceItems ?? []) as { serviceItemId: string; quantity: number }[]) {
      if (!(line.quantity > 0)) continue;
      const svc = CATALOG.shamianaItems.find((s) => s.id === line.serviceItemId);
      if (!svc) throw new Error('Selected add-on is unavailable.');
      const unitPrice = svc.unit_label === 'per hour' ? svc.price_inr * bkHours : svc.price_inr;
      const lineTotalInr = unitPrice * line.quantity;
      svcSubtotal += lineTotalInr;
      orderItems.push({ id: svc.id, name: svc.name, kind: 'service', quantity: line.quantity, unitPriceInr: unitPrice, lineTotalInr });
      svcLines.push({
        serviceItemId: svc.id,
        name: svc.name,
        category: svc.category,
        unitLabel: svc.unit_label,
        quantity: line.quantity,
        unitPriceInr: unitPrice,
        lineTotalInr,
      });
    }

    if (orderItems.length === 0) throw new Error('Select at least one food item or add-on.');

    if (bk) {
      if (foodLines.length > 0) {
        const fo: BookingFoodOrder = {
          id: 'fo_' + rid(),
          serving_time: servingTime,
          status: 'confirmed',
          total_inr: foodSubtotal,
          notes: `[On-spot: ${spot}]${notes ? ` ${notes}` : ''}`,
          items: foodLines,
        };
        bk.foodOrders = [...(bk.foodOrders ?? []), fo];
        bk.food_subtotal_inr = (bk.food_subtotal_inr ?? 0) + foodSubtotal;
      }
      if (svcLines.length > 0) {
        const so: BookingServiceOrder = {
          id: 'so_' + rid(),
          status: 'confirmed',
          total_inr: svcSubtotal,
          notes: `[On-spot: ${spot}]${notes ? ` ${notes}` : ''}`,
          items: svcLines,
        };
        bk.serviceOrders = [...(bk.serviceOrders ?? []), so];
        bk.services_subtotal_inr = (bk.services_subtotal_inr ?? 0) + svcSubtotal;
      }
      bk.total_price_inr += foodSubtotal + svcSubtotal;
    }

    const totalInr = foodSubtotal + svcSubtotal;
    const spotOrder: SpotOrder = {
      id: 'so_' + rid(),
      order_code: 'ORD-' + String(Math.floor(1000 + Math.random() * 8999)),
      booking_id: bk?.id ?? null,
      booking_code: bk?.booking_code ?? null,
      user_id: u?.id ?? null,
      user_name: u?.fullName ?? (String(body?.customerName ?? '').trim() || 'Guest at venue'),
      spot,
      role_context: body?.roleContext ?? 'working',
      serve_mode: serveMode,
      serving_time: servingLabel,
      notes,
      items: orderItems,
      total_inr: totalInr,
      payment_mode: bk ? 'booking_tab' : 'pay_at_desk',
      status: 'received',
      created_at: new Date().toISOString(),
    };
    state.spotOrders.unshift(spotOrder);
    if (u) {
      state.notifications.unshift({
        id: 'n_' + rid(),
        audience: 'customer',
        title: `On-spot order ${spotOrder.order_code}`,
        body: `${spotOrder.items.map((x) => `${x.name} × ${x.quantity}`).join(', ')} — ${spotOrder.serving_time} to ${spot}.`,
        created_at: new Date().toISOString(),
        is_read: false,
      });
    }
    state.notifications.unshift({
      id: 'n_' + rid(),
      audience: 'admin',
      title: `On-spot order ${spotOrder.order_code} (${spot})`,
      body: `${spotOrder.user_name}: ${spotOrder.items.map((x) => `${x.name} × ${x.quantity}`).join(', ')} (₹${spotOrder.total_inr}).`,
      created_at: new Date().toISOString(),
      is_read: false,
    });
    save();
    return spotOrder;
  }
  if (is('POST', '/venue/issues')) {
    const u = state.user;
    const desc = String(body?.description ?? '').trim();
    if (desc.length < 5) throw new Error('Describe the issue briefly (at least 5 characters).');
    const bk = body?.bookingId
      ? state.bookings.find((x) => x.id === body.bookingId && (!u || x.user_id === u.id || x.user_id === 'u1'))
      : undefined;
    const spot = String(body?.spot ?? '').trim() || (bk ? (bk.is_full_room ? 'Whole room' : `Desk ${seatCodes(bk.seat_ids).join(', ')}`) : 'LocalHost workspace');
    const nowIso = new Date().toISOString();
    const issue: VenueIssue = {
      id: 'iss_' + rid(),
      issue_code: 'ISS-' + String(Math.floor(1000 + Math.random() * 8999)),
      booking_id: bk?.id ?? null,
      booking_code: bk?.booking_code ?? null,
      user_id: u?.id ?? null,
      user_name: u?.fullName ?? (String(body?.contactName ?? '').trim() || 'Guest at venue'),
      user_phone: String(body?.contactPhone ?? u?.phone ?? '').trim() || null,
      role_context: body?.roleContext ?? 'working',
      spot,
      category: body?.category ?? 'other',
      urgency: body?.urgency === 'urgent' ? 'urgent' : 'normal',
      description: desc,
      status: 'open',
      admin_note: null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    state.issues.unshift(issue);
    if (u) {
      state.notifications.unshift({
        id: 'n_' + rid(),
        audience: 'customer',
        title: `Issue logged (${issue.issue_code})`,
        body: `Team notified for ${spot}. Call +91 9900853535 if urgent.`,
        created_at: nowIso,
        is_read: false,
      });
    }
    state.notifications.unshift({
      id: 'n_' + rid(),
      audience: 'admin',
      title: `${issue.urgency === 'urgent' ? 'URGENT: ' : ''}Venue issue ${issue.issue_code} (${spot})`,
      body: `${issue.user_name} (${issue.role_context}): ${issue.description}`,
      created_at: nowIso,
      is_read: false,
    });
    save();
    return issue;
  }
  if (is('GET', '/admin/venue')) {
    if (need().role !== 'admin') throw new Error('Admins only.');
    return { issues: state.issues, spotOrders: state.spotOrders };
  }
  if ((m = route.match(/^\/admin\/issues\/([^/]+)$/)) && method === 'PATCH') {
    const adm = requireAdm();
    const iss = state.issues.find((x) => x.id === m![1]);
    if (iss) {
      if (body?.status) iss.status = body.status;
      if (body?.admin_note !== undefined) iss.admin_note = body.admin_note;
      iss.updated_at = new Date().toISOString();
      addAudit(adm.fullName, 'venue_issue', iss.issue_code, `issue_${iss.status}`, iss.admin_note ?? iss.spot);
    }
    save();
    return iss;
  }
  if ((m = route.match(/^\/admin\/spot-orders\/([^/]+)$/)) && method === 'PATCH') {
    const adm = requireAdm();
    const ord = state.spotOrders.find((x) => x.id === m![1]);
    if (ord && body?.status) {
      ord.status = body.status;
      addAudit(adm.fullName, 'spot_order', ord.order_code, `spot_order_${ord.status}`, ord.spot);
    }
    save();
    return ord;
  }
  throw new Error(`(mock) No fixture for ${method} ${route} yet.`);
}

export function resetMock() {
  state = seed();
  save();
}
export function mockLogout() {
  state.user = null;
  save();
}
