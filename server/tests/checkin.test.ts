import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../src/app.js';
import { createDbAdapter, DbAdapter, runMigrations } from '../src/db/client.js';
import { DEMO_USERS, seedDatabase } from '../src/db/seed.js';
import { signAuthToken } from '../src/middleware/auth.js';
import { sweepBookingLifecycle } from '../src/services/bookingLifecycle.js';
import { getUpcomingIstDate, parseIstDateTime } from '../src/utils/time.js';

describe('Smart Booking Check-in / Check-out & Lifecycle Timer', () => {
  let db: DbAdapter;
  let app: ReturnType<typeof createApp>;
  let studentToken: string;
  let proToken: string;
  let adminToken: string;

  beforeEach(async () => {
    db = await createDbAdapter({ pgliteDir: 'memory://' });
    await runMigrations(db);
    await seedDatabase(db, { minimal: true });
    app = createApp(db);

    studentToken = signAuthToken({ id: DEMO_USERS.student, role: 'student', fullName: 'Ananya Rao' });
    proToken = signAuthToken({ id: DEMO_USERS.professional, role: 'professional', fullName: 'Rohan Kulkarni' });
    adminToken = signAuthToken({ id: DEMO_USERS.admin, role: 'admin', fullName: 'StemUp Admin' });
  });

  afterEach(async () => {
    await db.close();
  });

  async function seedConfirmedBooking(params: {
    userId: string;
    startAt: Date;
    endAt: Date;
    seatId?: number;
    isFullRoom?: boolean;
    bookingType?: 'individual_seat' | 'institutional_full_room';
  }) {
    const id = uuidv4();
    const code = `SU-TEST-${Math.floor(100000 + Math.random() * 900000)}`;
    const seatCount = params.isFullRoom ? 48 : 1;
    await db.query(
      `INSERT INTO bookings (
        id, booking_code, user_id, room_id, booking_type, duration_type, is_full_room, seat_count,
        start_at, end_at, buffer_minutes, status, booking_status, approval_status, payment_status,
        room_subtotal_inr, total_price_inr, qr_pass_code
      ) VALUES ($1, $2, $3, 1, $4, '1h', $5, $6, $7, $8, 0, 'confirmed', 'upcoming', 'not_required', 'paid', 99, 99, $9)`,
      [
        id,
        code,
        params.userId,
        params.bookingType ?? 'individual_seat',
        Boolean(params.isFullRoom),
        seatCount,
        params.startAt.toISOString(),
        params.endAt.toISOString(),
        `PASS-${code}`,
      ]
    );
    await db.query(`INSERT INTO booking_seats (booking_id, seat_id) VALUES ($1, $2)`, [id, params.seatId ?? 5]);
    return { id, code };
  }

  it('checks in within window for a seat booking, prevents duplicate check-in, and persists active timer', async () => {
    const start = new Date(Date.now() - 5 * 60_000);
    const end = new Date(Date.now() + 55 * 60_000);
    const b = await seedConfirmedBooking({ userId: DEMO_USERS.student, startAt: start, endAt: end, seatId: 6 });

    const res = await request(app)
      .post(`/api/bookings/${b.id}/check-in`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    expect(res.body.booking_status).toBe('active');
    expect(res.body.check_in_time).toBeTruthy();
    // Late check-in must NOT extend end_at
    expect(new Date(res.body.end_at).getTime()).toBeCloseTo(end.getTime(), -2);

    // Duplicate check-in blocked
    const dup = await request(app)
      .post(`/api/bookings/${b.id}/check-in`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('ALREADY_CHECKED_IN');

    // Active timer endpoint persists across refresh/device fetches
    const active = await request(app)
      .get('/api/bookings/active')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(active.status).toBe(200);
    expect(active.body.serverNow).toBeTruthy();
    expect(active.body.bookings.some((x: { id: string }) => x.id === b.id)).toBe(true);
  });

  it('rejects check-in outside window and rejects unauthorized user check-in/out', async () => {
    const farStart = new Date(Date.now() + 3 * 3600_000);
    const farEnd = new Date(Date.now() + 4 * 3600_000);
    const future = await seedConfirmedBooking({ userId: DEMO_USERS.student, startAt: farStart, endAt: farEnd, seatId: 7 });

    const earlyRes = await request(app)
      .post(`/api/bookings/${future.id}/check-in`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(earlyRes.status).toBe(400);
    expect(earlyRes.body.error.code).toBe('CHECK_IN_WINDOW_NOT_OPEN');

    const nowStart = new Date(Date.now() - 2 * 60_000);
    const nowEnd = new Date(Date.now() + 58 * 60_000);
    const live = await seedConfirmedBooking({ userId: DEMO_USERS.student, startAt: nowStart, endAt: nowEnd, seatId: 8 });

    // Other user cannot check in
    const wrongUserIn = await request(app)
      .post(`/api/bookings/${live.id}/check-in`)
      .set('Authorization', `Bearer ${proToken}`);
    expect(wrongUserIn.status).toBe(403);

    await request(app).post(`/api/bookings/${live.id}/check-in`).set('Authorization', `Bearer ${studentToken}`);

    // Other user cannot check out
    const wrongUserOut = await request(app)
      .post(`/api/bookings/${live.id}/check-out`)
      .set('Authorization', `Bearer ${proToken}`);
    expect(wrongUserOut.status).toBe(403);
  });

  it('supports room booking check-in and early checkout recording usage duration', async () => {
    const start = new Date(Date.now() - 20 * 60_000);
    const end = new Date(Date.now() + 40 * 60_000);
    const room = await seedConfirmedBooking({
      userId: DEMO_USERS.student,
      startAt: start,
      endAt: end,
      seatId: 10,
      isFullRoom: true,
      bookingType: 'institutional_full_room',
    });

    const ci = await request(app)
      .post(`/api/bookings/${room.id}/check-in`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(ci.status).toBe(200);
    expect(ci.body.booking_status).toBe('active');

    const co = await request(app)
      .post(`/api/bookings/${room.id}/check-out`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(co.status).toBe(200);
    expect(co.body.booking_status).toBe('completed');
    expect(co.body.status).toBe('completed');
    expect(co.body.check_out_time).toBeTruthy();
    expect(typeof co.body.actual_usage_minutes).toBe('number');
  });

  it('triggers 10m, 5m, and expiry notifications once each, marks overdue without auto-releasing seat, and lets admin resolve', async () => {
    const start = new Date(Date.now() - 5 * 60_000);
    const end = new Date(Date.now() + 55 * 60_000);
    const b = await seedConfirmedBooking({ userId: DEMO_USERS.student, startAt: start, endAt: end, seatId: 11 });

    await request(app).post(`/api/bookings/${b.id}/check-in`).set('Authorization', `Bearer ${studentToken}`);

    // At 9 minutes remaining -> 10m reminder once
    const s1 = await sweepBookingLifecycle(db, new Date(end.getTime() - 9 * 60_000));
    expect(s1.reminded10).toBe(1);
    const s1Dup = await sweepBookingLifecycle(db, new Date(end.getTime() - 8 * 60_000));
    expect(s1Dup.reminded10).toBe(0);

    // At 4 minutes remaining -> 5m reminder once
    const s2 = await sweepBookingLifecycle(db, new Date(end.getTime() - 4 * 60_000));
    expect(s2.reminded5).toBe(1);
    const s2Dup = await sweepBookingLifecycle(db, new Date(end.getTime() - 2 * 60_000));
    expect(s2Dup.reminded5).toBe(0);

    // At expiry -> overdue (status stays 'confirmed' so seat isn't assumed vacant!)
    const s3 = await sweepBookingLifecycle(db, new Date(end.getTime() + 60_000));
    expect(s3.markedOverdue).toBe(1);
    const checkRow = await db.query<{ status: string; booking_status: string }>(
      `SELECT status, booking_status FROM bookings WHERE id = $1`,
      [b.id]
    );
    expect(checkRow.rows[0].status).toBe('confirmed');
    expect(checkRow.rows[0].booking_status).toBe('overdue');

    // Admin sees overdue session and resolves it
    const overdueRes = await request(app)
      .get('/api/admin/overdue')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(overdueRes.status).toBe(200);
    expect(overdueRes.body.bookings.some((x: { id: string }) => x.id === b.id)).toBe(true);

    const resolveRes = await request(app)
      .post(`/api/admin/bookings/${b.id}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ resolution: 'complete_checkout', notes: 'Desk vacated and verified' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.status).toBe('completed');
    expect(resolveRes.body.booking_status).toBe('completed');
  });

  it('extends an active booking, updates end_at, and resets reminder flags', async () => {
    const mon = getUpcomingIstDate(7, 1);
    const start = parseIstDateTime(mon, '10:00');
    const end = parseIstDateTime(mon, '11:00');
    const b = await seedConfirmedBooking({ userId: DEMO_USERS.student, startAt: start, endAt: end, seatId: 12 });

    await db.query(
      `UPDATE bookings SET booking_status = 'active', check_in_time = $1, reminder_10_sent = TRUE, reminder_5_sent = TRUE WHERE id = $2`,
      [start.toISOString(), b.id]
    );

    const ext = await request(app)
      .post(`/api/bookings/${b.id}/extend`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ additionalMinutes: 60 });

    expect(ext.status).toBe(200);
    expect(new Date(ext.body.end_at).getTime()).toBe(end.getTime() + 60 * 60_000);
    expect(ext.body.reminder_10_sent).toBe(false);
    expect(ext.body.reminder_5_sent).toBe(false);
    expect(ext.body.extended_count).toBe(1);
  });

  it('marks un-checked-in booking as no_show after grace period', async () => {
    const start = new Date(Date.now() - 45 * 60_000);
    const end = new Date(Date.now() + 15 * 60_000);
    const b = await seedConfirmedBooking({ userId: DEMO_USERS.student, startAt: start, endAt: end, seatId: 13 });

    const sweep = await sweepBookingLifecycle(db, new Date());
    expect(sweep.markedNoShow).toBeGreaterThanOrEqual(1);

    const row = await db.query<{ booking_status: string }>(`SELECT booking_status FROM bookings WHERE id = $1`, [b.id]);
    expect(row.rows[0].booking_status).toBe('no_show');
  });
});
