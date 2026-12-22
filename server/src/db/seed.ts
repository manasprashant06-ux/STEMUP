import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.js';
import { DbAdapter } from './client.js';
import { getUpcomingIstDate, parseIstDateTime } from '../utils/time.js';

export const DEMO_USERS = {
  student: '11111111-1111-4111-8111-111111111111',
  professional: '22222222-2222-4222-8222-222222222222',
  institution: '33333333-3333-4333-8333-333333333333',
  organizer: '44444444-4444-4444-8444-444444444444',
  admin: '55555555-5555-4555-8555-555555555555',
};

/**
 * Seeds core reference data (room, 48 seats, hours, pricing, settings, menu) on an empty database.
 * Demo accounts and sample bookings are only created when demo data is requested
 * (SEED_DEMO_DATA=true / DEMO_MODE=true, or tests). The production administrator is created
 * from ADMIN_EMAIL + ADMIN_PASSWORD instead of a hard-coded password.
 */
export async function seedDatabase(
  db: DbAdapter,
  options?: { minimal?: boolean; demoData?: boolean }
): Promise<void> {
  const withDemoData = options?.demoData ?? (options?.minimal ? true : env.seedDemoData);
  const existingRoomRes = await db.query<{ id: number }>('SELECT id FROM rooms WHERE id = 1');
  if (existingRoomRes.rowCount === 0) {
    await seedCoreData(db);
  } else {
    await refreshLegacyRoomPhotos(db);
  }
  await syncEventServiceCatalog(db);
  await bootstrapAdminFromEnv(db);

  if (!withDemoData) return;
  const demoExists = await db.query('SELECT id FROM users WHERE id = $1', [DEMO_USERS.student]);
  if (demoExists.rowCount > 0) return;
  await seedDemoData(db, { minimal: options?.minimal ?? env.seedMinimal });
}

async function bootstrapAdminFromEnv(db: DbAdapter): Promise<void> {
  const { email, password, phone, fullName } = env.adminBootstrap;
  if (!email || !password) return;
  if (password.length < 12) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters long.');
  }
  const cleanEmail = email.trim().toLowerCase();
  const existing = await db.query<{ id: string }>('SELECT id FROM users WHERE LOWER(email) = $1', [cleanEmail]);
  if (existing.rowCount > 0) return;
  const hash = await bcrypt.hash(password, 12);
  await db.query(
    `INSERT INTO users (id, full_name, phone, email, password_hash, auth_provider, phone_verified, email_verified, role, organization_name)
     VALUES ($1, $2, $3, $4, $5, 'email', FALSE, TRUE, 'admin', 'StemUp Jayanagar')`,
    [uuidv4(), fullName, phone || null, cleanEmail, hash]
  );
  console.log(`[StemUp] Administrator account created for ${cleanEmail}`);
}

const ROOM_PHOTOS = [
  {
    url: '/images/room-hero.jpg',
    title: 'Main 48-Seat Event & Seminar Room',
    caption: 'Actual photo: warm wood desks, ergonomic chairs, A/C, and front presentation display in our single bookable Jayanagar room.',
  },
  {
    url: '/images/room-workstations.svg',
    title: 'Individual Study Desks with Power & Ethernet',
    caption: 'Dedicated laptop connectivity and quiet study ergonomics at every seat.',
  },
  {
    url: '/images/karnataka-food.svg',
    title: 'Pure Veg Lunch & Hi-Tea',
    caption: 'Home-style Karnataka veg lunch and hi-tea served to your schedule.',
  },
];

async function refreshLegacyRoomPhotos(db: DbAdapter): Promise<void> {
  const existingRoom = await db.query<{ photos?: Array<{ url?: string }> }>('SELECT photos FROM rooms WHERE id = 1');
  const firstUrl = existingRoom.rows[0]?.photos?.[0]?.url;
  if (firstUrl === '/images/room-hero.svg') {
    await db.query(`UPDATE rooms SET photos = $1::jsonb WHERE id = 1`, [JSON.stringify(ROOM_PHOTOS)]);
  }
}

async function seedCoreData(db: DbAdapter): Promise<void> {
  const roomPhotos = ROOM_PHOTOS;

  await db.query(
    `INSERT INTO rooms (id, name, tagline, description, address, capacity, timezone, amenities, photos)
     VALUES (1, $1, $2, $3, $4, 48, 'Asia/Kolkata', $5::jsonb, $6::jsonb)`,
    [
      'StemUp Learning & Event Space',
      'Your Space to Learn, Collaborate & Connect',
      'One dedicated, fully air-conditioned 48-seat technology-enabled classroom and seminar room inside StemUp Jayanagar. Equipped with individual wooden desks, ergonomic chairs, dedicated power & Ethernet ports, high-speed Wi-Fi, and a front-facing presentation display.',
      '2nd Floor, Achyuta Nilaya, 705, 34th Cross Road, 4th Block, Jayanagar, Bengaluru, Karnataka – 560011',
      JSON.stringify([
        { key: 'seats', label: '48 Individual Seats & Desks', detail: '8 rows of desks, 3 seats either side of a centre aisle' },
        { key: 'power', label: 'Laptop Power at Every Desk', detail: 'Universal AC + USB charging outlets' },
        { key: 'ethernet', label: 'Wired Ethernet + Fiber Wi-Fi', detail: 'Gigabit dual-ISP redundancy' },
        { key: 'ac', label: 'Central Air Conditioning', detail: 'Climate controlled quiet study environment' },
        { key: 'display', label: 'Front Presentation Display', detail: '4K projection / smart display + HDMI/wireless cast' },
        { key: 'food', label: 'Veg Lunch & Hi-Tea Add-on', detail: 'Pure veg Karnataka lunch, hi-tea, filter coffee & snacks' },
      ]),
      JSON.stringify(roomPhotos),
    ]
  );

  // Seed 48 individual seats matching the physical room: 8 rows (A-H) of desks,
  // 3 seats left of the centre aisle (1-3) and 3 seats right of it (4-6).
  const rows = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  let seatId = 1;
  for (const row of rows) {
    const zone = 'ABC'.includes(row) ? 'front_focus' : 'DEF'.includes(row) ? 'center_collaborative' : 'rear_quiet';
    for (let col = 1; col <= 6; col++) {
      await db.query(
        `INSERT INTO seats (id, room_id, seat_code, row_label, col_number, zone, has_ethernet, has_power_outlet, is_active)
         VALUES ($1, 1, $2, $3, $4, $5, TRUE, TRUE, TRUE)`,
        [seatId, `${row}${col}`, row, col, zone]
      );
      seatId++;
    }
  }

  // Operating hours (0 = Sun .. 6 = Sat)
  const hours = [
    { dow: 0, name: 'Sunday', open: '08:00', close: '22:00', weekendOnly: true },
    { dow: 1, name: 'Monday', open: '07:00', close: '22:00', weekendOnly: false },
    { dow: 2, name: 'Tuesday', open: '07:00', close: '22:00', weekendOnly: false },
    { dow: 3, name: 'Wednesday', open: '07:00', close: '22:00', weekendOnly: false },
    { dow: 4, name: 'Thursday', open: '07:00', close: '22:00', weekendOnly: false },
    { dow: 5, name: 'Friday', open: '07:00', close: '22:00', weekendOnly: false },
    { dow: 6, name: 'Saturday', open: '08:00', close: '22:00', weekendOnly: true },
  ];
  for (const h of hours) {
    await db.query(
      `INSERT INTO operating_hours (day_of_week, day_name, open_time, close_time, is_open, weekend_event_only)
       VALUES ($1, $2, $3, $4, TRUE, $5)`,
      [h.dow, h.name, h.open, h.close, h.weekendOnly]
    );
  }

  // Pricing rules
  const rules = [
    ['individual_1h', '1 Hour Seat Pass', 'individual', '1h', 99, 0, 'Single seat for 1 hour (Wi-Fi, Ethernet, AC)'],
    ['individual_2h', '2 Hours Seat Pass', 'individual', '2h', 179, 10, 'Single seat for 2 hours'],
    ['individual_3h', '3 Hours Seat Pass', 'individual', '3h', 249, 16, 'Single seat for 3 hours'],
    ['individual_half_day', 'Half-Day Pass (5 hrs)', 'individual', 'half_day', 349, 29, 'Focused 5-hour study or work block'],
    ['individual_full_day', 'Full-Day Pass (10 hrs)', 'individual', 'full_day', 599, 39, 'Full-day access with dedicated desk'],
    ['institutional_seat_hour', 'Institutional Bulk Seat / Hr', 'institutional', 'seat_hour', 75, 24, 'Base per-seat hourly rate for institutions & tutors'],
    ['institutional_full_room_hour', 'Full 48-Seat Room / Hr', 'institutional', 'full_room_hour', 2900, 38, 'Exclusive 48-seat classroom rental per hour'],
    ['weekend_event_half', 'Weekend Event Half-Day (4 hrs)', 'event', 'event_half_day', 12000, 0, 'Exclusive Saturday/Sunday 48-seat event space (4 hrs)'],
    ['weekend_event_full', 'Weekend Event Full-Day (8 hrs)', 'event', 'event_full_day', 22000, 8, 'Exclusive Saturday/Sunday 48-seat event space (8 hrs)'],
  ] as const;

  for (const r of rules) {
    await db.query(
      `INSERT INTO pricing_rules (rule_key, label, booking_category, duration_type, price_inr, discount_percent, description, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)`,
      [...r]
    );
  }

  // System settings
  const settings: Array<[string, unknown]> = [
    ['min_booking_minutes', 60],
    ['max_booking_minutes', 720],
    ['buffer_minutes', 0],
    ['cancellation_cutoff_hours', 4],
    ['hold_expiry_minutes', 15],
    ['hold_pending_approval', true],
    ['check_in_window_before_minutes', 15],
    ['check_in_grace_minutes', 30],
  ];
  for (const [k, v] of settings) {
    await db.query(`INSERT INTO system_settings (key, value) VALUES ($1, $2::jsonb)`, [k, JSON.stringify(v)]);
  }

  // Karnataka-Style Homemade Food Menu
  const menuItems = [
    {
      name: 'Ragi Mudde & Soppu Saaru Meal',
      category: 'meal',
      description: 'Two traditional hand-rolled Ragi Mudde with homely greens saaru, steamed rice, and crisp sandige.',
      price: 140,
      quota: 35,
    },
    {
      name: 'Anna & Karnataka Vegetable Sambar',
      category: 'staple',
      description: 'Hot steamed sona masoori rice with aromatic Bengaluru-style drumstick sambar, beans palya, and papad.',
      price: 110,
      quota: 45,
    },
    {
      name: 'Bisi Bele Bath with Khara Boondi',
      category: 'rice_dish',
      description: 'Slow-cooked lentils, tamarind, vegetables, and homemade bisi bele bath powder topped with ghee & boondi.',
      price: 120,
      quota: 40,
    },
    {
      name: 'Akki Rotti & Kempu Chutney (2 pcs)',
      category: 'staple',
      description: 'Crisp rice-flour flatbreads studded with dill, onion, and cumin served with spicy red coconut chutney.',
      price: 95,
      quota: 35,
    },
    {
      name: 'Puliyogare & Mosaranna (Curd Rice) Box',
      category: 'rice_dish',
      description: 'Tangy tempered tamarind rice paired with cool pomegranate-tempered curd rice and pickle.',
      price: 115,
      quota: 30,
    },
    {
      name: 'Maddur Vada & South Indian Filter Coffee',
      category: 'snack',
      description: 'Two crunchy onion-semolina Maddur Vadas with freshly brewed brass-filter coffee.',
      price: 75,
      quota: 50,
    },
    {
      name: 'Neer Majjige (Spiced Buttermilk)',
      category: 'beverage',
      description: 'Chilled homemade churned buttermilk tempered with ginger, curry leaves, and coriander.',
      price: 35,
      quota: 60,
    },
  ];
  for (const item of menuItems) {
    const id = uuidv4();
    await db.query(
      `INSERT INTO food_items (id, name, category, description, price_inr, is_vegetarian, daily_quota, daily_remaining, is_available, image_url)
       VALUES ($1, $2, $3, $4, $5, TRUE, $6, $6, TRUE, '/images/karnataka-food.svg')`,
      [id, item.name, item.category, item.description, item.price, item.quota]
    );
  }

}

// Event services offered with room and event bookings: lighting, special chairs, flowers and
// a smart board for rent.
// (Veg lunch and hi-tea live in food_items.) Synced by name on every start so existing
// databases pick up new items, and items that are no longer offered are switched off.
const EVENT_SERVICE_ITEMS = [
  {
    name: 'Stage & Ambient LED Lighting Kit',
    category: 'lighting',
    description: 'Warm LED par cans and adjustable stage spotlights for talks, workshops, and photography.',
    price: 2200,
    unit: 'per event',
    maxQty: 4,
  },
  {
    name: 'Backdrop Fairy & Spot Lights',
    category: 'lighting',
    description: 'Soft decorative lighting strip and accent spots for stage banners and photo corners.',
    price: 1100,
    unit: 'per event',
    maxQty: 4,
  },
  {
    name: 'Extra Guest Chair for Podium',
    category: 'seating',
    description: 'Cushioned guest chair placed beside the front speaker podium for panelists or speakers.',
    price: 150,
    unit: 'per chair',
    maxQty: 12,
  },
  {
    name: 'Chief Guest Executive Chair',
    category: 'seating',
    description: 'High-back executive chair on the dais for chief guests, judges, or dignitaries.',
    price: 400,
    unit: 'per chair',
    maxQty: 6,
  },
  {
    name: 'Event Chair Covers with Satin Sashes',
    category: 'seating',
    description: 'Fitted white covers with coloured satin sashes to dress the audience chairs for formal events.',
    price: 40,
    unit: 'per chair',
    maxQty: 48,
  },
  {
    name: 'Podium & Stage Flower Decoration',
    category: 'decor',
    description: 'Fresh floral arrangement along the speaker podium, front table, and dais.',
    price: 1800,
    unit: 'per setup',
    maxQty: 4,
  },
  {
    name: 'Marigold Entrance Garland & Vase Pack',
    category: 'decor',
    description: 'Traditional welcome garlands and fresh flower vases at the 2nd floor room entrance.',
    price: 950,
    unit: 'per setup',
    maxQty: 4,
  },
  {
    name: 'Welcome Bouquet for Guests',
    category: 'decor',
    description: 'Fresh hand-tied bouquet to welcome or felicitate a chief guest or speaker.',
    price: 350,
    unit: 'per bouquet',
    maxQty: 10,
  },
  {
    name: 'Interactive Smart Board',
    category: 'audio_visual',
    description: 'Touch-screen 4K smart board on a rolling stand with stylus, HDMI, and wireless screen casting.',
    price: 50,
    unit: 'per hour',
    maxQty: 1,
  },
] as const;

// Items from the earlier catalog that are no longer offered (kept for past orders, hidden from sale).
const RETIRED_SERVICE_ITEMS = [
  'Interactive Smart Board (Rent)',
  'Cordless Podium Mic & Speaker Upgrade',
  'Shamiana Canopy & Welcome Arch',
  'Draped Registration & Buffet Tables',
  'VIP Chair Covers & Red Carpet Runner',
  'Tea/Coffee Flask & Water Station (25 Guests)',
];

// Hi-tea items added to the pure veg food menu.
const HI_TEA_FOOD_ITEMS = [
  {
    name: 'Hi-Tea Platter (Per Guest)',
    category: 'snack',
    description: 'Masala chai or filter coffee with Maddur vada, Mangalore bun, and kodubale, served at your chosen time.',
    price: 120,
    quota: 60,
  },
  {
    name: 'Masala Chai / Filter Coffee & Biscuits',
    category: 'beverage',
    description: 'Freshly brewed masala chai or South Indian filter coffee with Marie biscuits.',
    price: 40,
    quota: 80,
  },
] as const;

async function syncEventServiceCatalog(db: DbAdapter): Promise<void> {
  for (const item of EVENT_SERVICE_ITEMS) {
    const existing = await db.query<{ id: string }>(`SELECT id FROM service_items WHERE name = $1`, [item.name]);
    if (existing.rowCount === 0) {
      await db.query(
        `INSERT INTO service_items (id, name, category, description, price_inr, unit_label, max_quantity, is_available)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)`,
        [uuidv4(), item.name, item.category, item.description, item.price, item.unit, item.maxQty]
      );
    }
  }
  await db.query(`UPDATE service_items SET is_available = FALSE WHERE name = ANY($1::text[])`, [RETIRED_SERVICE_ITEMS]);

  for (const item of HI_TEA_FOOD_ITEMS) {
    const existing = await db.query<{ id: string }>(`SELECT id FROM food_items WHERE name = $1`, [item.name]);
    if (existing.rowCount === 0) {
      await db.query(
        `INSERT INTO food_items (id, name, category, description, price_inr, is_vegetarian, daily_quota, daily_remaining, is_available, image_url)
         VALUES ($1, $2, $3, $4, $5, TRUE, $6, $6, TRUE, '/images/karnataka-food.svg')`,
        [uuidv4(), item.name, item.category, item.description, item.price, item.quota]
      );
    }
  }
}

async function seedDemoData(db: DbAdapter, options: { minimal: boolean }): Promise<void> {
  const foodIdsRes = await db.query<{ id: string }>(`SELECT id FROM food_items ORDER BY created_at ASC, name ASC`);
  const foodIds = foodIdsRes.rows.map((r) => r.id);

  // Demo users (DEMO DATA ONLY — never seeded unless demo data is explicitly enabled)
  const demoPassHash = await bcrypt.hash('StemUp@2026', 8);
  const users = [
    [DEMO_USERS.student, 'Ananya Rao', '+919845011111', 'ananya@student.in', 'student', 'BMS College of Engineering'],
    [DEMO_USERS.professional, 'Rohan Kulkarni', '+919845022222', 'rohan@dev.in', 'professional', 'Independent Product Engineer'],
    [DEMO_USERS.institution, 'Dr. Kavitha Hegde', '+919845033333', 'coordinator@koders.edu', 'institution', 'Koders Academy Jayanagar'],
    [DEMO_USERS.organizer, 'Vikramaditya Joshi', '+919845044444', 'events@blrcircle.org', 'organizer', 'Bengaluru Tech Circle'],
    [DEMO_USERS.admin, 'StemUp Operations Lead', '+919845099999', 'admin@stemup.in', 'admin', 'StemUp Jayanagar'],
  ] as const;

  for (const [id, name, phone, email, role, org] of users) {
    await db.query(
      `INSERT INTO users (id, full_name, phone, email, password_hash, auth_provider, phone_verified, email_verified, role, organization_name)
       VALUES ($1, $2, $3, $4, $5, 'email', TRUE, TRUE, $6, $7)`,
      [id, name, phone, email, demoPassHash, role, org]
    );
  }

  if (options.minimal) {
    return;
  }

  // Seed realistic sample bookings & upcoming published weekend events
  // 1. Confirmed Weekday Individual Booking (tomorrow or next Monday)
  const weekdayDate = getUpcomingIstDate(1, 2); // next Tuesday
  const indStart = parseIstDateTime(weekdayDate, '10:00');
  const indEnd = parseIstDateTime(weekdayDate, '13:00');
  const b1Id = uuidv4();
  await db.query(
    `INSERT INTO bookings (
      id, booking_code, user_id, room_id, booking_type, duration_type, is_full_room, seat_count,
      start_at, end_at, status, approval_status, payment_status,
      room_subtotal_inr, food_subtotal_inr, total_price_inr, purpose, qr_pass_code
    ) VALUES ($1, 'SU-2026-1001', $2, 1, 'individual_seat', '3h', FALSE, 2, $3, $4, 'confirmed', 'not_required', 'paid', 498, 140, 638, 'GATE Exam Deep Focus Session', 'PASS-SU-1001')`,
    [b1Id, DEMO_USERS.student, indStart.toISOString(), indEnd.toISOString()]
  );
  await db.query(`INSERT INTO booking_seats (booking_id, seat_id) VALUES ($1, 3), ($1, 4)`, [b1Id]);

  const fo1Id = uuidv4();
  await db.query(
    `INSERT INTO food_orders (id, booking_id, user_id, serving_time, status, total_inr, notes)
     VALUES ($1, $2, $3, $4, 'confirmed', 140, 'Less spicy sambar please')`,
    [fo1Id, b1Id, DEMO_USERS.student, parseIstDateTime(weekdayDate, '12:30').toISOString()]
  );
  await db.query(
    `INSERT INTO food_order_items (id, food_order_id, food_item_id, quantity, unit_price_inr, line_total_inr)
     VALUES ($1, $2, $3, 1, 140, 140)`,
    [uuidv4(), fo1Id, foodIds[0]]
  );
  await db.query(
    `INSERT INTO payments (id, booking_id, user_id, idempotency_key, gateway_order_id, gateway_payment_id, method, amount_inr, status, invoice_number)
     VALUES ($1, $2, $3, 'seed-pay-1001', 'order_seed_1001', 'pay_seed_1001', 'upi', 638, 'paid', 'INV-SU-2026-1001')`,
    [uuidv4(), b1Id, DEMO_USERS.student]
  );

  // 2. Confirmed Institutional Bulk Seat Booking (12 seats on same Tuesday 14:00-17:00)
  const instStart = parseIstDateTime(weekdayDate, '14:00');
  const instEnd = parseIstDateTime(weekdayDate, '17:00');
  const b2Id = uuidv4();
  await db.query(
    `INSERT INTO bookings (
      id, booking_code, user_id, room_id, booking_type, is_full_room, seat_count,
      start_at, end_at, status, approval_status, payment_status,
      room_subtotal_inr, total_price_inr, purpose, qr_pass_code
    ) VALUES ($1, 'SU-2026-1002', $2, 1, 'institutional_bulk', FALSE, 12, $3, $4, 'confirmed', 'approved', 'paid', 2700, 2700, 'Python & Data Structures Bootcamp Cohort', 'PASS-SU-1002')`,
    [b2Id, DEMO_USERS.institution, instStart.toISOString(), instEnd.toISOString()]
  );
  for (let s = 17; s <= 28; s++) {
    await db.query(`INSERT INTO booking_seats (booking_id, seat_id) VALUES ($1, $2)`, [b2Id, s]);
  }

  // 3. Pending Institutional Request awaiting Admin Review
  const thuDate = getUpcomingIstDate(2, 4);
  const b3Id = uuidv4();
  await db.query(
    `INSERT INTO bookings (
      id, booking_code, user_id, room_id, booking_type, is_full_room, seat_count,
      start_at, end_at, status, approval_status, payment_status,
      room_subtotal_inr, total_price_inr, purpose, qr_pass_code
    ) VALUES ($1, 'SU-2026-1003', $2, 1, 'institutional_bulk', FALSE, 20, $3, $4, 'pending_approval', 'pending', 'unpaid', 4500, 4500, 'UI/UX Design Critique Workshop (20 students)', 'PASS-SU-1003')`,
    [b3Id, DEMO_USERS.institution, parseIstDateTime(thuDate, '09:00').toISOString(), parseIstDateTime(thuDate, '12:00').toISOString()]
  );

  // 4. Published Confirmed Weekend Event #1 (Saturday)
  const satDate = getUpcomingIstDate(1, 6);
  const ev1Id = uuidv4();
  await db.query(
    `INSERT INTO bookings (
      id, booking_code, user_id, room_id, booking_type, is_full_room, seat_count,
      start_at, end_at, status, approval_status, payment_status,
      room_subtotal_inr, total_price_inr, purpose, qr_pass_code
    ) VALUES ($1, 'SU-2026-1004', $2, 1, 'weekend_event', TRUE, 48, $3, $4, 'confirmed', 'approved', 'paid', 12000, 12000, 'Bengaluru Gen-AI Builders Meetup', 'PASS-SU-1004')`,
    [ev1Id, DEMO_USERS.organizer, parseIstDateTime(satDate, '10:00').toISOString(), parseIstDateTime(satDate, '14:00').toISOString()]
  );
  for (let s = 1; s <= 48; s++) {
    await db.query(`INSERT INTO booking_seats (booking_id, seat_id) VALUES ($1, $2)`, [ev1Id, s]);
  }
  await db.query(
    `INSERT INTO event_details (
      booking_id, event_name, category, description, organizer_name, organizer_phone, organizer_email,
      expected_audience, seating_requirements, technical_requirements, food_requirements, is_published, ticket_price_inr, public_capacity
    ) VALUES ($1, 'Jayanagar Gen-AI & Systems Builders Meetup', 'Technology Talk', 'Lightning talks and live architecture demos on practical AI agents, local databases, and student engineering projects in South Bengaluru.', 'Bengaluru Tech Circle', '+919845044444', 'events@blrcircle.org', 45, 'Full 48-seat classroom layout', '4K HDMI screen + 2 wireless handheld mics + podium Ethernet', 'Maddur Vada & Filter Coffee break for 45 guests', TRUE, 0, 48)`,
    [ev1Id]
  );

  // 5. Published Confirmed Weekend Event #2 (Sunday)
  const sunDate = getUpcomingIstDate(2, 0);
  const ev2Id = uuidv4();
  await db.query(
    `INSERT INTO bookings (
      id, booking_code, user_id, room_id, booking_type, is_full_room, seat_count,
      start_at, end_at, status, approval_status, payment_status,
      room_subtotal_inr, total_price_inr, purpose, qr_pass_code
    ) VALUES ($1, 'SU-2026-1005', $2, 1, 'weekend_event', TRUE, 48, $3, $4, 'confirmed', 'approved', 'paid', 12000, 12000, 'Campus to Founding Engineer Career Seminar', 'PASS-SU-1005')`,
    [ev2Id, DEMO_USERS.organizer, parseIstDateTime(sunDate, '15:00').toISOString(), parseIstDateTime(sunDate, '19:00').toISOString()]
  );
  for (let s = 1; s <= 48; s++) {
    await db.query(`INSERT INTO booking_seats (booking_id, seat_id) VALUES ($1, $2)`, [ev2Id, s]);
  }
  await db.query(
    `INSERT INTO event_details (
      booking_id, event_name, category, description, organizer_name, organizer_phone, organizer_email,
      expected_audience, seating_requirements, technical_requirements, food_requirements, is_published, ticket_price_inr, public_capacity
    ) VALUES ($1, 'Campus to Startup: Product Engineering Workshop', 'Career Guidance & Workshop', 'Hands-on portfolio review, backend architecture clinic, and Q&A with Bengaluru startup founders for final-year students.', 'Bengaluru Tech Circle', '+919845044444', 'events@blrcircle.org', 48, '48 seats classroom style', 'Front display + Wi-Fi for 48 laptops', 'Evening snacks & Neer Majjige', TRUE, 199, 48)`,
    [ev2Id]
  );

  // Sample notification
  await db.query(
    `INSERT INTO notifications (id, user_id, booking_id, channel, title, message)
     VALUES ($1, $2, $3, 'in_app', 'Booking Confirmed: SU-2026-1001', 'Your 2 seats (A3, A4) and Ragi Mudde lunch pre-order are confirmed for Jayanagar Room #1.')`,
    [uuidv4(), DEMO_USERS.student, b1Id]
  );
}
