import crypto from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { createDbAdapter, DbAdapter, runMigrations } from '../src/db/client.js';
import { DEMO_USERS, seedDatabase } from '../src/db/seed.js';
import { signAuthToken } from '../src/middleware/auth.js';
import { getUpcomingIstDate, parseIstDateTime } from '../src/utils/time.js';

/**
 * Regression tests for the security defects found in the December 2026 audit (PROJECT_AUDIT.md §6).
 */
describe('Security regressions (audit S1–S8)', () => {
  let db: DbAdapter;
  let app: ReturnType<typeof createApp>;
  const tokens = {
    student: signAuthToken({ id: DEMO_USERS.student, role: 'student', fullName: 'Ananya Rao' }),
    pro: signAuthToken({ id: DEMO_USERS.professional, role: 'professional', fullName: 'Rohan Kulkarni' }),
    institution: signAuthToken({ id: DEMO_USERS.institution, role: 'institution', fullName: 'Dr. Kavitha Hegde' }),
    organizer: signAuthToken({ id: DEMO_USERS.organizer, role: 'organizer', fullName: 'Vikramaditya Joshi' }),
    admin: signAuthToken({ id: DEMO_USERS.admin, role: 'admin', fullName: 'Admin' }),
  };
  const monDate = getUpcomingIstDate(7, 1);
  const satDate = getUpcomingIstDate(6, 6);
  const at = (d: string, t: string) => parseIstDateTime(d, t).toISOString();
  const saved = { ...env, payments: { ...env.payments }, rateLimits: { ...env.rateLimits } };

  beforeEach(async () => {
    db = await createDbAdapter({ pgliteDir: 'memory://' });
    await runMigrations(db);
    await seedDatabase(db, { minimal: true });
    app = createApp(db);
  });

  afterEach(async () => {
    Object.assign(env, { ...saved, payments: { ...saved.payments }, rateLimits: { ...saved.rateLimits } });
    await db.close();
  });

  async function createSeatBooking(token: string, seat: number, start = '10:00', end = '12:00') {
    const res = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${token}`)
      .send({ startAt: at(monDate, start), endAt: at(monDate, end), seatIds: [seat] });
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  async function initiate(token: string, bookingId: string, key: string, extra: object = {}) {
    return request(app)
      .post('/api/payments/initiate')
      .set('Authorization', `Bearer ${token}`)
      .send({ bookingId, method: 'upi', idempotencyKey: key, ...extra });
  }

  async function sandboxPay(token: string, orderId: string) {
    const gw = await request(app)
      .post('/api/payments/sandbox/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ gatewayOrderId: orderId, outcome: 'success' });
    return request(app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ gatewayOrderId: orderId, gatewayPaymentId: gw.body.gatewayPaymentId, signature: gw.body.signature });
  }

  it('SEC-01: the old client-asserted /payments/callback endpoint no longer exists', async () => {
    const bookingId = await createSeatBooking(tokens.student, 5);
    const res = await request(app)
      .post('/api/payments/callback')
      .set('Authorization', `Bearer ${tokens.student}`)
      .send({ bookingId, idempotencyKey: 'legacy-1234', outcome: 'success' });
    expect(res.status).toBe(404);
  });

  it('SEC-02: a user cannot pay for, verify or sandbox-confirm another user’s booking', async () => {
    const bookingId = await createSeatBooking(tokens.student, 6);
    expect((await initiate(tokens.pro, bookingId, 'cross-user-1')).status).toBe(403);

    const own = await initiate(tokens.student, bookingId, 'own-key-0001');
    const orderId = own.body.gateway_order_id;
    const gw = await request(app)
      .post('/api/payments/sandbox/checkout')
      .set('Authorization', `Bearer ${tokens.pro}`)
      .send({ gatewayOrderId: orderId, outcome: 'success' });
    expect(gw.status).toBe(403);

    const forgedSig = crypto.createHmac('sha256', env.payments.testGatewaySecret).update(`${orderId}|pay_x123456`).digest('hex');
    const verify = await request(app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${tokens.pro}`)
      .send({ gatewayOrderId: orderId, gatewayPaymentId: 'pay_x123456', signature: forgedSig });
    expect(verify.status).toBe(403);
  });

  it('SEC-03: a forged or tampered gateway signature never confirms a booking', async () => {
    const bookingId = await createSeatBooking(tokens.student, 7);
    const init = await initiate(tokens.student, bookingId, 'forge-key-01');
    const res = await request(app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${tokens.student}`)
      .send({ gatewayOrderId: init.body.gateway_order_id, gatewayPaymentId: 'pay_fake_123', signature: 'a'.repeat(64) });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_PAYMENT_SIGNATURE');
    const b = await db.query<{ status: string }>(`SELECT status FROM bookings WHERE id = $1`, [bookingId]);
    expect(b.rows[0].status).toBe('awaiting_payment');
  });

  it('SEC-04: a request still pending admin approval cannot be paid (no approval bypass)', async () => {
    const req = await request(app)
      .post('/api/institutional/requests')
      .set('Authorization', `Bearer ${tokens.institution}`)
      .send({
        organizationName: 'Koders Academy',
        title: 'Python Batch',
        startDate: monDate,
        endDate: monDate,
        startTime: '13:00',
        endTime: '15:00',
        daysOfWeek: [1],
        seatCount: 10,
        isFullRoom: false,
      });
    expect(req.status).toBe(201);
    const bookingId = req.body.bookings[0].id;
    const res = await initiate(tokens.institution, bookingId, 'bypass-key-1');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('NOT_PAYABLE');
  });

  it('SEC-05: demo OTP and demo Google sign-in can never produce an administrator session', async () => {
    const otpReq = await request(app).post('/api/auth/otp/request').send({ phone: '+919845099999' });
    const otp = await request(app)
      .post('/api/auth/otp/verify')
      .send({ phone: '+919845099999', otp: otpReq.body.demoOtp });
    expect(otp.status).toBe(403);
    expect(otp.body.error.code).toBe('ADMIN_PASSWORD_REQUIRED');

    env.googleClientId = '';
    env.allowDemoGoogle = true;
    const g = await request(app)
      .post('/api/auth/google')
      .send({ demoProfile: { email: 'admin@stemup.in', fullName: 'Not The Admin' } });
    expect(g.status).toBe(403);
  });

  it('SEC-06: with demo mode off and no SMS provider, OTP requests are refused instead of silently succeeding', async () => {
    env.allowDemoOtp = false;
    env.smsProvider = '';
    const res = await request(app).post('/api/auth/otp/request').send({ phone: '9845012345' });
    expect(res.status).toBe(503);
    expect(res.body.demoOtp).toBeUndefined();
  });

  it('SEC-07: bookings cannot start in the past', async () => {
    const res = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${tokens.student}`)
      .send({ startAt: '2025-01-06T04:30:00.000Z', endAt: '2025-01-06T06:30:00.000Z', seatIds: [8] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('START_IN_PAST');
  });

  it('SEC-08: OTP requests are rate limited', async () => {
    env.rateLimits.enabled = true;
    const limitedApp = createApp(db);
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      const r = await request(limitedApp).post('/api/auth/otp/request').send({ phone: '+919800000001' });
      statuses.push(r.status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 200)).toBe(true);
    expect(statuses[6]).toBe(429);
  });

  it('SEC-09: Razorpay webhook requires a valid signature and settles idempotently', async () => {
    env.payments.razorpayWebhookSecret = 'whsec_test_123';
    const bookingId = await createSeatBooking(tokens.student, 9);
    const init = await initiate(tokens.student, bookingId, 'webhook-key1');
    const payload = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_webhook_0001', order_id: init.body.gateway_order_id } } },
    });

    const bad = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'deadbeef')
      .send(payload);
    expect(bad.status).toBe(400);

    const sig = crypto.createHmac('sha256', 'whsec_test_123').update(payload).digest('hex');
    for (let i = 0; i < 2; i++) {
      const ok = await request(app)
        .post('/api/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', sig)
        .send(payload);
      expect(ok.status).toBe(200);
    }
    const b = await db.query<{ status: string; payment_status: string }>(
      `SELECT status, payment_status FROM bookings WHERE id = $1`,
      [bookingId]
    );
    expect(b.rows[0]).toEqual({ status: 'confirmed', payment_status: 'paid' });
    const paid = await db.query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM payments WHERE booking_id = $1 AND status = 'paid'`,
      [bookingId]
    );
    expect(paid.rows[0].c).toBe(1);
  });

  it('SEC-10: event deposit confirms the booking and the remaining balance can then be paid', async () => {
    const ev = await request(app)
      .post('/api/events/requests')
      .set('Authorization', `Bearer ${tokens.organizer}`)
      .send({
        eventName: 'Deposit Flow Meetup',
        category: 'Technology Talk',
        description: 'Testing milestone payments for weekend rentals.',
        organizerName: 'Bengaluru Tech Circle',
        organizerPhone: '+919845044444',
        organizerEmail: 'events@blrcircle.org',
        expectedAudience: 30,
        startAt: at(satDate, '10:00'),
        endAt: at(satDate, '14:00'),
      });
    expect(ev.status).toBe(201);
    await request(app)
      .post(`/api/admin/bookings/${ev.body.id}/approve`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ quotedPriceInr: 12000, depositRequiredInr: 4000 });

    const dep = await initiate(tokens.organizer, ev.body.id, 'deposit-key1', { payDepositOnly: true });
    expect(dep.body.amount_inr).toBe(4000);
    const depPaid = await sandboxPay(tokens.organizer, dep.body.gateway_order_id);
    expect(depPaid.body.booking.status).toBe('confirmed');
    expect(depPaid.body.booking.payment_status).toBe('deposit_paid');

    const bal = await initiate(tokens.organizer, ev.body.id, 'balance-key1');
    expect(bal.body.amount_inr).toBe(8000);
    const balPaid = await sandboxPay(tokens.organizer, bal.body.gateway_order_id);
    expect(balPaid.body.booking.payment_status).toBe('paid');

    const nothing = await initiate(tokens.organizer, ev.body.id, 'balance-key2');
    expect(nothing.status).toBe(400);
  });

  it('SEC-11: money arriving after the hold expired is recorded for refund and does not resurrect the booking', async () => {
    const bookingId = await createSeatBooking(tokens.student, 10);
    const init = await initiate(tokens.student, bookingId, 'late-key-001');
    await db.query(`UPDATE bookings SET hold_expires_at = NOW() - INTERVAL '1 minute' WHERE id = $1`, [bookingId]);
    const res = await sandboxPay(tokens.student, init.body.gateway_order_id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('BOOKING_NO_LONGER_PAYABLE');
    const b = await db.query<{ status: string }>(`SELECT status FROM bookings WHERE id = $1`, [bookingId]);
    expect(b.rows[0].status).toBe('expired');
    const audit = await db.query(`SELECT id FROM audit_logs WHERE action = 'late_payment_requires_refund'`);
    expect(audit.rowCount).toBe(1);
  });

  it('SEC-12: a fresh database has no demo accounts unless requested; admin comes from env', async () => {
    const fresh = await createDbAdapter({ pgliteDir: 'memory://' });
    await runMigrations(fresh);
    env.adminBootstrap = { email: 'ops@stemup.in', password: 'a-long-random-passphrase', phone: '', fullName: 'Ops' };
    await seedDatabase(fresh, { demoData: false });
    const users = await fresh.query<{ email: string; role: string }>(`SELECT email, role FROM users`);
    expect(users.rows).toEqual([{ email: 'ops@stemup.in', role: 'admin' }]);
    const seats = await fresh.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM seats`);
    expect(seats.rows[0].c).toBe(48);
    await fresh.close();
  });

  it('SEC-13: the database itself refuses overlapping active reservations of the same seat', async () => {
    const first = await createSeatBooking(tokens.student, 11, '10:00', '12:00');
    // Bypass the application engine entirely and try to write a clashing reservation.
    const rogueId = crypto.randomUUID();
    await db.query(
      `INSERT INTO bookings (id, booking_code, user_id, booking_type, seat_count, start_at, end_at, status,
         approval_status, payment_status, qr_pass_code)
       VALUES ($1, 'SU-ROGUE-1', $2, 'individual_seat', 1, $3, $4, 'confirmed', 'not_required', 'paid', 'PASS-ROGUE')`,
      [rogueId, DEMO_USERS.professional, at(monDate, '11:00'), at(monDate, '13:00')]
    );
    await expect(
      db.query(`INSERT INTO booking_seats (booking_id, seat_id) VALUES ($1, 11)`, [rogueId])
    ).rejects.toMatchObject({ code: '23P01' });

    // Back-to-back (half-open ranges) is allowed; cancelling releases the seat at DB level too.
    await request(app)
      .post(`/api/bookings/${first}/cancel`)
      .set('Authorization', `Bearer ${tokens.student}`)
      .send({ reason: 'test' });
    await db.query(`INSERT INTO booking_seats (booking_id, seat_id) VALUES ($1, 11)`, [rogueId]);
    const active = await db.query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM booking_seats WHERE seat_id = 11 AND is_active`
    );
    expect(active.rows[0].c).toBe(1);
  });
});
