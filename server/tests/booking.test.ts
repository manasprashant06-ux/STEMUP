import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createDbAdapter, DbAdapter, runMigrations } from '../src/db/client.js';
import { DEMO_USERS, seedDatabase } from '../src/db/seed.js';
import { signAuthToken } from '../src/middleware/auth.js';
import { getUpcomingIstDate, parseIstDateTime } from '../src/utils/time.js';


type TestApp = ReturnType<typeof createApp>;

/**
 * Pays through the real server flow: initiate (server-computed amount) → local sandbox
 * gateway (signed response) → /payments/verify (signature checked) or /payments/failed.
 */
async function payViaGateway(
  app: TestApp,
  token: string,
  body: { bookingId: string; method?: string; idempotencyKey: string; outcome: 'success' | 'failure'; failureReason?: string; payDepositOnly?: boolean }
) {
  const init = await request(app)
    .post('/api/payments/initiate')
    .set('Authorization', `Bearer ${token}`)
    .send({ bookingId: body.bookingId, method: body.method ?? 'upi', idempotencyKey: body.idempotencyKey, payDepositOnly: body.payDepositOnly });
  if (init.status !== 201) return init;
  const gw = await request(app)
    .post('/api/payments/sandbox/checkout')
    .set('Authorization', `Bearer ${token}`)
    .send({ gatewayOrderId: init.body.gateway_order_id, outcome: body.outcome });
  if (body.outcome === 'failure') {
    return request(app)
      .post('/api/payments/failed')
      .set('Authorization', `Bearer ${token}`)
      .send({ gatewayOrderId: init.body.gateway_order_id, reason: body.failureReason });
  }
  const verify = { gatewayOrderId: gw.body.gatewayOrderId, gatewayPaymentId: gw.body.gatewayPaymentId, signature: gw.body.signature };
  const res = await request(app).post('/api/payments/verify').set('Authorization', `Bearer ${token}`).send(verify);
  return Object.assign(res, { verifyBody: verify });
}

describe('StemUp Smart Room Booking Platform — 16 Mandatory Scenarios', () => {
  let db: DbAdapter;
  let app: ReturnType<typeof createApp>;
  let studentToken: string;
  let proToken: string;
  let institutionToken: string;
  let organizerToken: string;
  let adminToken: string;

  // Use deterministic future IST weekday & weekend dates far from minimal seed collisions
  const monDate = getUpcomingIstDate(7, 1); // Next Monday
  const wedDate = getUpcomingIstDate(9, 3); // Next Wednesday
  const friDate = getUpcomingIstDate(11, 5); // Next Friday
  const satDate = getUpcomingIstDate(6, 6); // Next Saturday

  const slotStart = parseIstDateTime(monDate, '10:00').toISOString();
  const slotEnd = parseIstDateTime(monDate, '12:00').toISOString();

  beforeEach(async () => {
    db = await createDbAdapter({ pgliteDir: 'memory://' });
    await runMigrations(db);
    await seedDatabase(db, { minimal: true });
    app = createApp(db);

    studentToken = signAuthToken({ id: DEMO_USERS.student, role: 'student', fullName: 'Ananya Rao' });
    proToken = signAuthToken({ id: DEMO_USERS.professional, role: 'professional', fullName: 'Rohan Kulkarni' });
    institutionToken = signAuthToken({ id: DEMO_USERS.institution, role: 'institution', fullName: 'Dr. Kavitha Hegde' });
    organizerToken = signAuthToken({ id: DEMO_USERS.organizer, role: 'organizer', fullName: 'Vikramaditya Joshi' });
    adminToken = signAuthToken({ id: DEMO_USERS.admin, role: 'admin', fullName: 'StemUp Admin' });
  });

  afterEach(async () => {
    await db.close();
  });

  it('TC-01: Individual booking for 1 seat reduces availability 48 -> 47 and confirms via UPI', async () => {
    const createRes = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: [1] });

    expect(createRes.status).toBe(201);
    expect(createRes.body.status).toBe('awaiting_payment');
    expect(createRes.body.seat_count).toBe(1);

    const payRes = await payViaGateway(app, studentToken, {
        bookingId: createRes.body.id,
        method: 'upi',
        idempotencyKey: 'tc01-pay-1',
        outcome: 'success',
      });
    expect(payRes.status).toBe(200);
    expect(payRes.body.booking.status).toBe('confirmed');

    const availRes = await request(app)
      .get('/api/room/availability')
      .query({ startAt: slotStart, endAt: slotEnd });
    expect(availRes.body.availableCount).toBe(47);
    expect(availRes.body.occupiedCount).toBe(1);
  });

  it('TC-02: Individual booking for multiple seats locks all chosen seats and calculates price', async () => {
    const res = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: [2, 3, 4] });

    expect(res.status).toBe(201);
    expect(res.body.seat_count).toBe(3);
    expect(res.body.room_subtotal_inr).toBe(179 * 3);

    const availRes = await request(app)
      .get('/api/room/availability')
      .query({ startAt: slotStart, endAt: slotEnd });
    expect(availRes.body.availableCount).toBe(45);
  });

  it('TC-03: Booking the final available seat (48th seat) fills room to 0 remaining', async () => {
    // Reserve seats 1..47 first
    const first47 = Array.from({ length: 47 }, (_, i) => i + 1);
    const bulkRes = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: first47 });
    expect(bulkRes.status).toBe(201);

    // Reserve the 48th seat
    const lastRes = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${proToken}`)
      .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: [48] });
    expect(lastRes.status).toBe(201);

    const availRes = await request(app)
      .get('/api/room/availability')
      .query({ startAt: slotStart, endAt: slotEnd });
    expect(availRes.body.availableCount).toBe(0);
    expect(availRes.body.occupiedCount).toBe(48);
  });

  it('TC-04: Two simultaneous attempts for the same final seat — exactly 1 succeeds and 1 returns 409', async () => {
    // Occupy seats 1..47
    const first47 = Array.from({ length: 47 }, (_, i) => i + 1);
    await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: first47 });

    // Fire two concurrent requests for seat 48
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/bookings/individual')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: [48] }),
      request(app)
        .post('/api/bookings/individual')
        .set('Authorization', `Bearer ${proToken}`)
        .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: [48] }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);

    // The loser gets a clear, actionable message instead of a raw database conflict.
    const loser = r1.status === 409 ? r1 : r2;
    expect(['SEAT_ALREADY_BOOKED', 'CAPACITY_EXCEEDED']).toContain(loser.body.error.code);
    expect(loser.body.error.message).toMatch(/try another|try again/i);
  });

  it('TC-05: Institutional booking for 20 seats locks 20 seats after approval, leaving 28 for individuals', async () => {
    const reqRes = await request(app)
      .post('/api/institutional/requests')
      .set('Authorization', `Bearer ${institutionToken}`)
      .send({
        organizationName: 'Koders Academy',
        title: 'Algorithms Bootcamp',
        startDate: monDate,
        endDate: monDate,
        startTime: '10:00',
        endTime: '12:00',
        daysOfWeek: [1],
        seatCount: 20,
        isFullRoom: false,
      });
    expect(reqRes.status).toBe(201);
    const bookingId = reqRes.body.bookings[0].id;

    const appRes = await request(app)
      .post(`/api/admin/bookings/${bookingId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ quotedPriceInr: 2500 });
    expect(appRes.status).toBe(200);
    expect(appRes.body.status).toBe('awaiting_payment');

    const availRes = await request(app)
      .get('/api/room/availability')
      .query({ startAt: slotStart, endAt: slotEnd });
    expect(availRes.body.occupiedCount).toBe(20);
    expect(availRes.body.availableCount).toBe(28);
  });

  it('TC-06: Recurring institutional bookings across Mon/Wed/Fri validate every occurrence individually', async () => {
    // Pre-book seat 1 on Wednesday so full-room recurring request detects conflict specifically on Wednesday
    await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        startAt: parseIstDateTime(wedDate, '09:00').toISOString(),
        endAt: parseIstDateTime(wedDate, '12:00').toISOString(),
        durationType: '3h',
        seatIds: [1],
      });

    const checkRes = await request(app)
      .post('/api/institutional/check-conflicts')
      .send({
        startDate: monDate,
        endDate: friDate,
        startTime: '09:00',
        endTime: '12:00',
        daysOfWeek: [1, 3, 5],
        seatCount: 48,
        isFullRoom: true,
      });

    expect(checkRes.status).toBe(200);
    expect(checkRes.body.totalOccurrences).toBe(3);
    expect(checkRes.body.availableOccurrences).toBe(2);
    expect(checkRes.body.conflictingOccurrences).toBe(1);

    // Submit with skipConflictingDates=true -> creates Mon & Fri bookings
    const submitRes = await request(app)
      .post('/api/institutional/requests')
      .set('Authorization', `Bearer ${institutionToken}`)
      .send({
        organizationName: 'Koders Academy',
        title: 'Python Cohort',
        startDate: monDate,
        endDate: friDate,
        startTime: '09:00',
        endTime: '12:00',
        daysOfWeek: [1, 3, 5],
        seatCount: 48,
        isFullRoom: true,
        skipConflictingDates: true,
      });

    expect(submitRes.status).toBe(201);
    expect(submitRes.body.occurrencesCount).toBe(2);
  });

  it('TC-07: Full-room booking locks all 48 seats and sets isFullRoomBlocked', async () => {
    const reqRes = await request(app)
      .post('/api/institutional/requests')
      .set('Authorization', `Bearer ${institutionToken}`)
      .send({
        organizationName: 'Jayanagar Prep',
        title: 'Mock Exam Hall',
        startDate: monDate,
        endDate: monDate,
        startTime: '10:00',
        endTime: '12:00',
        daysOfWeek: [1],
        seatCount: 48,
        isFullRoom: true,
      });
    const bookingId = reqRes.body.bookings[0].id;

    await request(app)
      .post(`/api/admin/bookings/${bookingId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ quotedPriceInr: 5000 });

    const availRes = await request(app)
      .get('/api/room/availability')
      .query({ startAt: slotStart, endAt: slotEnd });
    expect(availRes.body.availableCount).toBe(0);
    expect(availRes.body.isFullRoomBlocked).toBe(true);
  });

  it('TC-08: Weekend event rental -> Admin approve -> Pay -> Publish -> Public Attendee RSVP', async () => {
    const evStart = parseIstDateTime(satDate, '10:00').toISOString();
    const evEnd = parseIstDateTime(satDate, '14:00').toISOString();

    const createRes = await request(app)
      .post('/api/events/requests')
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({
        eventName: 'Bengaluru Systems Summit',
        category: 'Technology Talk',
        description: 'Deep dive into distributed databases and local-first apps.',
        organizerName: 'Bengaluru Tech Circle',
        organizerPhone: '+919845044444',
        organizerEmail: 'events@blrcircle.org',
        expectedAudience: 42,
        startAt: evStart,
        endAt: evEnd,
      });
    expect(createRes.status).toBe(201);
    const evId = createRes.body.id;

    await request(app)
      .post(`/api/admin/bookings/${evId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ quotedPriceInr: 12000, depositRequiredInr: 4000 });

    await payViaGateway(app, organizerToken, {
        bookingId: evId,
        method: 'upi',
        idempotencyKey: 'tc08-event-pay',
        outcome: 'success',
      });

    await request(app)
      .post(`/api/admin/events/${evId}/publish`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isPublished: true });

    const regRes = await request(app)
      .post(`/api/events/${evId}/register`)
      .send({
        attendeeName: 'Karthik Gowda',
        attendeeEmail: 'karthik@example.com',
        attendeePhone: '+919900011223',
      });
    expect(regRes.status).toBe(201);
    expect(regRes.body.ticketCode).toMatch(/^EVT-/);
  });

  it('TC-09: Full-room reservation conflicting with existing individual booking is rejected with 409', async () => {
    await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: [5] });

    const fullRoomRes = await request(app)
      .post('/api/institutional/requests')
      .set('Authorization', `Bearer ${institutionToken}`)
      .send({
        organizationName: 'Conflict Org',
        title: 'Exclusive Seminar',
        startDate: monDate,
        endDate: monDate,
        startTime: '10:00',
        endTime: '12:00',
        daysOfWeek: [1],
        seatCount: 48,
        isFullRoom: true,
      });

    expect(fullRoomRes.status).toBe(409);
  });

  it('TC-10: Individual booking conflicting with institutional seat reservation returns 409', async () => {
    const instRes = await request(app)
      .post('/api/institutional/requests')
      .set('Authorization', `Bearer ${institutionToken}`)
      .send({
        organizationName: 'Koders Academy',
        title: 'Java Batch',
        startDate: monDate,
        endDate: monDate,
        startTime: '10:00',
        endTime: '12:00',
        daysOfWeek: [1],
        seatCount: 10,
        isFullRoom: false,
        seatIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      });
    const instId = instRes.body.bookings[0].id;

    await request(app)
      .post(`/api/admin/bookings/${instId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ quotedPriceInr: 1500, seatIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] });

    const conflictIndRes = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: [3] });

    expect(conflictIndRes.status).toBe(409);
    expect(conflictIndRes.body.error.code).toBe('SEAT_ALREADY_BOOKED');
  });

  it('TC-11: Booking cancellation releases seats back to 48 available and records refund', async () => {
    const createRes = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: [11, 12] });
    const bookingId = createRes.body.id;

    await payViaGateway(app, studentToken, { bookingId, method: 'card', idempotencyKey: 'tc11-pay', outcome: 'success' });

    const cancelRes = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ reason: 'Schedule changed' });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.status).toBe('cancelled');
    expect(cancelRes.body.refund_amount_inr).toBe(179 * 2);

    const availRes = await request(app)
      .get('/api/room/availability')
      .query({ startAt: slotStart, endAt: slotEnd });
    expect(availRes.body.availableCount).toBe(48);
  });

  it('TC-12: Payment failure records failed payment and does NOT confirm booking', async () => {
    const createRes = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: [15] });
    const bookingId = createRes.body.id;

    const failRes = await payViaGateway(app, studentToken, {
        bookingId,
        method: 'upi',
        idempotencyKey: 'tc12-fail',
        outcome: 'failure',
        failureReason: 'Insufficient balance',
      });

    expect(failRes.status).toBe(200);
    expect(failRes.body.payment.status).toBe('failed');
    expect(failRes.body.booking.status).toBe('awaiting_payment');
    expect(failRes.body.booking.payment_status).toBe('failed');
  });

  it('TC-13: Duplicate payment callback with same idempotencyKey is safely replayed', async () => {
    const createRes = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: [16] });
    const bookingId = createRes.body.id;

    const first = await payViaGateway(app, studentToken, { bookingId, method: 'upi', idempotencyKey: 'tc13-idem-key', outcome: 'success' });

    // Replay the exact same gateway response (duplicate callback) — must not double-settle.
    const duplicate = await request(app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${studentToken}`)
      .send((first as unknown as { verifyBody: object }).verifyBody);
    // Re-submitting the same initiate key returns the same payment, not a new charge.
    const reinit = await request(app)
      .post('/api/payments/initiate')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ bookingId, method: 'upi', idempotencyKey: 'tc13-idem-key' });
    expect(reinit.body.id).toBe(first.body.payment.id);
    const paidCount = await db.query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM payments WHERE booking_id = $1 AND status = 'paid'`,
      [bookingId]
    );
    expect(paidCount.rows[0].c).toBe(1);

    expect(first.body.idempotentReplay).toBe(false);
    expect(duplicate.body.idempotentReplay).toBe(true);
    expect(duplicate.body.payment.invoice_number).toBe(first.body.payment.invoice_number);
  });

  it('TC-14: Hold expiry transitions overdue awaiting_payment bookings to expired and frees seats', async () => {
    const createRes = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: [20, 21] });
    const bookingId = createRes.body.id;

    // Backdate hold_expires_at in DB to simulate 15-min timeout elapsed
    await db.query(`UPDATE bookings SET hold_expires_at = NOW() - INTERVAL '5 minutes' WHERE id = $1`, [bookingId]);

    const availRes = await request(app)
      .get('/api/room/availability')
      .query({ startAt: slotStart, endAt: slotEnd });
    expect(availRes.body.availableCount).toBe(48);

    const bookingRes = await request(app)
      .get(`/api/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(bookingRes.body.status).toBe('expired');
  });

  it('TC-15: Karnataka food pre-ordering updates food subtotal & dish stock without impacting 48-seat capacity', async () => {
    const menuRes = await request(app).get('/api/food/menu');
    const ragiMudde = menuRes.body.items.find((i: { name: string }) => i.name.includes('Ragi Mudde'));
    const initialRemaining = ragiMudde.daily_remaining;

    const createRes = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        startAt: slotStart,
        endAt: slotEnd,
        durationType: '2h',
        seatIds: [25],
        foodOrder: {
          servingTime: parseIstDateTime(monDate, '11:30').toISOString(),
          items: [{ foodItemId: ragiMudde.id, quantity: 2 }],
        },
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.food_subtotal_inr).toBe(ragiMudde.price_inr * 2);
    expect(createRes.body.total_price_inr).toBe(179 + ragiMudde.price_inr * 2);

    const updatedMenu = await request(app).get('/api/food/menu');
    const updatedRagi = updatedMenu.body.items.find((i: { id: string }) => i.id === ragiMudde.id);
    expect(updatedRagi.daily_remaining).toBe(initialRemaining - 2);

    // Seat availability still only lost 1 seat (not affected by 2 food items)
    const availRes = await request(app)
      .get('/api/room/availability')
      .query({ startAt: slotStart, endAt: slotEnd });
    expect(availRes.body.availableCount).toBe(47);
  });

  it('TC-16: Administrative blackout blocks all bookings and deleting blackout restores availability', async () => {
    const blkRes = await request(app)
      .post('/api/admin/blackouts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'AC Maintenance',
        reason: 'Scheduled HVAC servicing',
        startAt: slotStart,
        endAt: slotEnd,
      });
    expect(blkRes.status).toBe(201);

    const blockedBookRes = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: [1] });
    expect(blockedBookRes.status).toBe(409);
    expect(blockedBookRes.body.error.code).toBe('BLACKOUT_CONFLICT');

    await request(app)
      .delete(`/api/admin/blackouts/${blkRes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    const restoredRes = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: [1] });
    expect(restoredRes.status).toBe(201);
  });

  it('TC-17: Pending institutional bulk request holds seats and exposes approval-stage notice', async () => {
    const reqRes = await request(app)
      .post('/api/institutional/requests')
      .set('Authorization', `Bearer ${institutionToken}`)
      .send({
        organizationName: 'Koders Academy',
        title: 'Pending Hold Batch',
        startDate: monDate,
        endDate: monDate,
        startTime: '10:00',
        endTime: '12:00',
        daysOfWeek: [1],
        seatCount: 15,
        isFullRoom: false,
      });
    expect(reqRes.status).toBe(201);

    const availRes = await request(app)
      .get('/api/room/availability')
      .query({ startAt: slotStart, endAt: slotEnd });
    expect(availRes.status).toBe(200);
    expect(availRes.body.availableCount).toBe(33);
    expect(availRes.body.isFullRoomBlocked).toBe(false);
    expect(availRes.body.pendingHoldSeats).toBe(15);
    expect(availRes.body.pendingHoldNotice).toMatch(/approval stage/i);
    expect(availRes.body.pendingHoldNotice).toMatch(/45 mins/i);

    // Seat 1 is provisionally held by the pending org booking
    const conflictRes = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: [1] });
    expect(conflictRes.status).toBe(409);

    // Seat 48 remains open for individual booking
    const okRes = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ startAt: slotStart, endAt: slotEnd, durationType: '2h', seatIds: [48] });
    expect(okRes.status).toBe(201);
  });

  it('TC-18: Pending full-room / event request blocks all 48 seats with retry message and reopens on rejection', async () => {
    const evStart = parseIstDateTime(satDate, '10:00').toISOString();
    const evEnd = parseIstDateTime(satDate, '14:00').toISOString();

    const evRes = await request(app)
      .post('/api/events/requests')
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({
        eventName: 'Pending Full Room Meetup',
        category: 'Meetup',
        description: 'Testing provisional full-room hold during approval stage.',
        organizerName: 'Bengaluru Tech Circle',
        organizerPhone: '+919845044444',
        organizerEmail: 'events@blrcircle.org',
        expectedAudience: 40,
        startAt: evStart,
        endAt: evEnd,
      });
    expect(evRes.status).toBe(201);

    const availPending = await request(app)
      .get('/api/room/availability')
      .query({ startAt: evStart, endAt: evEnd });
    expect(availPending.body.availableCount).toBe(0);
    expect(availPending.body.isFullRoomBlocked).toBe(true);
    expect(availPending.body.blockReason).toMatch(/approval stage/i);
    expect(availPending.body.blockReason).toMatch(/45 mins/i);

    await request(app)
      .post(`/api/admin/bookings/${evRes.body.id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Slot declined by admin' });

    const availAfterReject = await request(app)
      .get('/api/room/availability')
      .query({ startAt: evStart, endAt: evEnd });
    expect(availAfterReject.body.availableCount).toBe(48);
    expect(availAfterReject.body.isFullRoomBlocked).toBe(false);
  });
});
