import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { createDbAdapter, DbAdapter, runMigrations } from '../src/db/client.js';
import { DEMO_USERS, seedDatabase } from '../src/db/seed.js';
import { signAuthToken } from '../src/middleware/auth.js';
import { getUpcomingIstDate, parseIstDateTime } from '../src/utils/time.js';

describe('Services (Shamiana Store + Food) & Room Add-Ons', () => {
  let db: DbAdapter;
  let app: ReturnType<typeof createApp>;
  let instToken: string;

  beforeEach(async () => {
    db = await createDbAdapter({ pgliteDir: 'memory://' });
    await runMigrations(db);
    await seedDatabase(db, { minimal: true });
    app = createApp(db);
    instToken = signAuthToken({ id: DEMO_USERS.institution, role: 'institution', fullName: 'Dr. Kavitha Hegde' });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await db.close();
  });

  it('SVC-01: GET /api/services/catalog returns both Shamiana store items and Karnataka food menu', async () => {
    const res = await request(app).get('/api/services/catalog');
    expect(res.status).toBe(200);
    expect(res.body.shamianaItems.length).toBeGreaterThanOrEqual(8);
    expect(res.body.foodItems.length).toBeGreaterThanOrEqual(5);
    expect(res.body.shamianaItems.some((i: { name: string }) => /podium/i.test(i.name))).toBe(true);
  });

  it('SVC-02: POST /api/institutional/requests attaches Shamiana + Food add-ons and updates totals', async () => {
    const cat = await request(app).get('/api/services/catalog');
    const chair = cat.body.shamianaItems.find((i: { name: string }) => /chair/i.test(i.name));
    const meal = cat.body.foodItems[0];
    const monDate = getUpcomingIstDate(7, 1);

    const res = await request(app)
      .post('/api/institutional/requests')
      .set('Authorization', `Bearer ${instToken}`)
      .send({
        organizationName: 'Test College',
        title: 'Convocation Seminar',
        startDate: monDate,
        endDate: monDate,
        startTime: '10:00',
        endTime: '12:00',
        daysOfWeek: [1],
        seatCount: 48,
        isFullRoom: true,
        notes: 'Setup podium near display',
        shamianaOrder: {
          notes: 'Place chairs facing audience',
          items: [{ serviceItemId: chair.id, quantity: 3 }],
        },
        foodOrder: {
          servingTime: '11:30',
          notes: 'Serve warm',
          items: [{ foodItemId: meal.id, quantity: 2 }],
        },
      });

    expect(res.status).toBe(201);
    const created = res.body.bookings[0];
    expect(created.services_subtotal_inr).toBe(chair.price_inr * 3);
    expect(created.food_subtotal_inr).toBe(meal.price_inr * 2);
    expect(created.total_price_inr).toBe(created.room_subtotal_inr + chair.price_inr * 3 + meal.price_inr * 2);
    expect(created.serviceOrders.length).toBe(1);
    expect(created.foodOrders.length).toBe(1);
  });

  it('SVC-03: Admin bookings list includes add-ons + custom requirements and approval persists quoteReason', async () => {
    const cat = await request(app).get('/api/services/catalog');
    const chair = cat.body.shamianaItems.find((i: { name: string }) => /chair/i.test(i.name));
    const monDate = getUpcomingIstDate(7, 1);

    const createdRes = await request(app)
      .post('/api/institutional/requests')
      .set('Authorization', `Bearer ${instToken}`)
      .send({
        organizationName: 'Quote Test Institute',
        title: 'Faculty Workshop',
        startDate: monDate,
        endDate: monDate,
        startTime: '10:00',
        endTime: '12:00',
        daysOfWeek: [1],
        seatCount: 48,
        isFullRoom: true,
        notes: 'Need extra whiteboard markers and stage flowers',
        shamianaOrder: {
          items: [{ serviceItemId: chair.id, quantity: 2 }],
        },
      });
    expect(createdRes.status).toBe(201);
    const bookingId = createdRes.body.bookings[0].id;

    const adminToken = signAuthToken({ id: DEMO_USERS.admin, role: 'admin', fullName: 'Admin' });
    const listRes = await request(app)
      .get('/api/admin/bookings')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    const item = listRes.body.bookings.find((b: { id: string }) => b.id === bookingId);
    expect(item.custom_requirements).toBe('Need extra whiteboard markers and stage flowers');
    expect(item.serviceOrders.length).toBe(1);

    const approveRes = await request(app)
      .post(`/api/admin/bookings/${bookingId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ quotedPriceInr: 5000, quoteReason: 'Academic partner discount applied' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.quote_reason).toBe('Academic partner discount applied');
    expect(approveRes.body.original_room_subtotal_inr).toBe(5800);
    expect(approveRes.body.original_total_price_inr).toBe(5800 + chair.price_inr * 2);
    expect(approveRes.body.total_price_inr).toBe(5000 + chair.price_inr * 2);
  });

  it('SVC-04: Single-seat bookings reject Shamiana store add-ons (Food add-ons only)', async () => {
    const cat = await request(app).get('/api/services/catalog');
    const chair = cat.body.shamianaItems[0];
    const monDate = getUpcomingIstDate(7, 1);

    const seatBooking = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${instToken}`)
      .send({
        startAt: new Date(`${monDate}T10:00:00+05:30`).toISOString(),
        endAt: new Date(`${monDate}T12:00:00+05:30`).toISOString(),
        seatIds: [1],
      });
    expect(seatBooking.status).toBe(201);

    const shamianaRes = await request(app)
      .post('/api/services/shamiana-orders')
      .set('Authorization', `Bearer ${instToken}`)
      .send({
        bookingId: seatBooking.body.id,
        items: [{ serviceItemId: chair.id, quantity: 1 }],
      });
    expect(shamianaRes.status).toBe(400);
    expect(shamianaRes.body.error.code).toBe('SHAMIANA_NOT_ALLOWED_FOR_SEAT');
  });

  it('CHAT-01: POST /api/chat uses local grounded fallback when GEMINI_API_KEY is unset', async () => {
    const prevKey = env.gemini.apiKey;
    env.gemini.apiKey = '';
    try {
      const statusRes = await request(app).get('/api/chat/status');
      expect(statusRes.status).toBe(200);
      expect(statusRes.body.geminiConfigured).toBe(false);

      const chatRes = await request(app).post('/api/chat').send({ message: 'Do you have flowers?' });
      expect(chatRes.status).toBe(200);
      expect(chatRes.body.provider).toBe('local');
      expect(chatRes.body.items.length).toBeGreaterThan(0);
    } finally {
      env.gemini.apiKey = prevKey;
    }
  });

  it('CHAT-02: POST /api/chat calls Gemini API with x-goog-api-key and filters invalid routes', async () => {
    const prevKey = env.gemini.apiKey;
    env.gemini.apiKey = 'test-gemini-key-123';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      reply: 'We offer Extra Guest Chairs for the podium at ₹150 each.',
                      items: [{ title: 'Extra Guest Chair for Podium', detail: 'per chair', price: '₹150' }],
                      actions: [
                        { label: 'Services Store', to: '/services' },
                        { label: 'Bad Route', to: '/evil' },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    try {
      const chatRes = await request(app).post('/api/chat').send({ message: 'Need extra chairs for podium' });
      expect(chatRes.status).toBe(200);
      expect(chatRes.body.provider).toBe('gemini');
      expect(chatRes.body.items[0].title).toBe('Extra Guest Chair for Podium');
      expect(chatRes.body.actions).toEqual([{ label: 'Services Store', to: '/services' }]);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [, init] = fetchSpy.mock.calls[0];
      expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe('test-gemini-key-123');
    } finally {
      env.gemini.apiKey = prevKey;
    }
  });

  it('SVC-05: catalog offers lighting, special chairs, flowers, a smart board, veg lunch and hi-tea only', async () => {
    const res = await request(app).get('/api/services/catalog');
    const categories = new Set(res.body.shamianaItems.map((i: { category: string }) => i.category));
    expect([...categories].sort()).toEqual(['audio_visual', 'decor', 'lighting', 'seating']);
    expect(res.body.shamianaItems.some((i: { name: string }) => /smart board/i.test(i.name))).toBe(true);
    expect(res.body.shamianaItems.some((i: { name: string }) => /canopy|mic|red carpet/i.test(i.name))).toBe(false);
    expect(res.body.foodItems.every((f: { is_vegetarian: boolean }) => f.is_vegetarian)).toBe(true);
    expect(res.body.foodItems.some((f: { name: string }) => /hi-tea/i.test(f.name))).toBe(true);
  });

  it('LAYOUT-01: room has 8 rows (A-H) of 3 + 3 seats around a centre aisle', async () => {
    const seats = await db.query<{ id: number; seat_code: string; row_label: string; col_number: number }>(
      `SELECT id, seat_code, row_label, col_number FROM seats ORDER BY id`
    );
    expect(seats.rowCount).toBe(48);
    expect(new Set(seats.rows.map((s) => s.row_label))).toEqual(new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']));
    expect(Math.max(...seats.rows.map((s) => s.col_number))).toBe(6);
    expect(seats.rows[0].seat_code).toBe('A1');
    expect(seats.rows[47].seat_code).toBe('H6');
  });

  it('LAYOUT-02: a database on the old 6 x 8 grid is renumbered to 8 rows of 3 + 3 on migration', async () => {
    await db.query(`UPDATE seats SET seat_code = 'OLD-' || id::text`);
    await db.query(
      `UPDATE seats
          SET row_label = chr(65 + (id - 1) / 8),
              col_number = ((id - 1) % 8) + 1,
              seat_code = chr(65 + (id - 1) / 8) || (((id - 1) % 8) + 1)::text`
    );
    const before = await db.query<{ seat_code: string }>(`SELECT seat_code FROM seats WHERE id = 48`);
    expect(before.rows[0].seat_code).toBe('F8');

    await runMigrations(db);

    const after = await db.query<{ id: number; seat_code: string; col_number: number }>(
      `SELECT id, seat_code, col_number FROM seats ORDER BY id`
    );
    expect(after.rows[6].seat_code).toBe('B1');
    expect(after.rows[47].seat_code).toBe('H6');
    expect(Math.max(...after.rows.map((s) => s.col_number))).toBe(6);
  });

  it('ADM-FOOD-01: admin Off toggle hides dish from customer menu while keeping it in /admin/food, and DELETE removes it completely', async () => {
    const adminToken = signAuthToken({ id: DEMO_USERS.admin, role: 'admin', fullName: 'StemUp Admin' });
    const created = await request(app)
      .post('/api/admin/food')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Special Maddur Vada', category: 'snack', description: 'Crisp snack', priceInr: 65, dailyQuota: 20 });
    expect(created.status).toBe(201);
    const id = created.body.id;

    // Toggle Off -> hidden from customer /api/food/menu, still listed in /api/admin/food
    const offRes = await request(app)
      .patch(`/api/admin/food/${id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isAvailable: false });
    expect(offRes.status).toBe(200);
    expect(offRes.body.is_available).toBe(false);

    const custMenu = await request(app).get('/api/food/menu');
    expect(custMenu.body.items.some((x: { id: string }) => x.id === id)).toBe(false);

    const admMenu = await request(app).get('/api/admin/food').set('Authorization', `Bearer ${adminToken}`);
    expect(admMenu.status).toBe(200);
    expect(admMenu.body.items.some((x: { id: string; is_available: boolean }) => x.id === id && !x.is_available)).toBe(true);

    // Delete completely -> gone from /api/admin/food as well
    const delRes = await request(app).delete(`/api/admin/food/${id}`).set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);

    const admAfter = await request(app).get('/api/admin/food').set('Authorization', `Bearer ${adminToken}`);
    expect(admAfter.body.items.some((x: { id: string }) => x.id === id)).toBe(false);
  });

  it('ADM-KITCHEN-02: new booking notifies admin, kitchen status updates flow to user, and cancel marks food cancelled', async () => {
    const adminToken = signAuthToken({ id: DEMO_USERS.admin, role: 'admin', fullName: 'StemUp Admin' });
    const studentToken = signAuthToken({ id: DEMO_USERS.student, role: 'student', fullName: 'Ananya Rao' });
    const menu = await request(app).get('/api/food/menu');
    const lunch = menu.body.items[0];
    const d = getUpcomingIstDate(7, 1);

    const bkRes = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        startAt: parseIstDateTime(d, '10:00').toISOString(),
        endAt: parseIstDateTime(d, '12:00').toISOString(),
        durationType: '2h',
        seatIds: [1],
        foodOrder: { servingTime: parseIstDateTime(d, '11:30').toISOString(), items: [{ foodItemId: lunch.id, quantity: 1 }] },
      });
    expect(bkRes.status).toBe(201);
    const bkId = bkRes.body.id;
    const foodOrderId = bkRes.body.foodOrders[0].id;

    // Admin notifications include the new booking
    const admNotes = await request(app).get('/api/notifications').set('Authorization', `Bearer ${adminToken}`);
    expect(admNotes.status).toBe(200);
    expect(admNotes.body.notifications.some((n: { booking_id: string }) => n.booking_id === bkId)).toBe(true);

    // Kitchen status update -> visible on customer /bookings/my
    const prep = await request(app)
      .patch(`/api/admin/food/orders/${foodOrderId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'preparing' });
    expect(prep.status).toBe(200);

    const myBks = await request(app).get('/api/bookings/my').set('Authorization', `Bearer ${studentToken}`);
    expect(myBks.body.bookings.find((b: { id: string }) => b.id === bkId).foodOrders[0].status).toBe('preparing');

    // User cancels -> kitchen order auto-marked cancelled
    const cancelRes = await request(app)
      .post(`/api/bookings/${bkId}/cancel`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ reason: 'Changed plans' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.foodOrders[0].status).toBe('cancelled');
  });
});
