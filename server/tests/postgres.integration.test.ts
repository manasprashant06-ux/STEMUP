import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createDbAdapter, DbAdapter, runMigrations } from '../src/db/client.js';
import { DEMO_USERS, seedDatabase } from '../src/db/seed.js';
import { signAuthToken } from '../src/middleware/auth.js';
import { getUpcomingIstDate, parseIstDateTime } from '../src/utils/time.js';

/**
 * Runs the critical booking guarantees against a real PostgreSQL server (the production driver),
 * not the embedded PGlite used by the other suites. Skipped unless TEST_DATABASE_URL is set, e.g.
 *   TEST_DATABASE_URL=postgres://postgres@localhost:5432/stemup_test npm test
 * WARNING: the target database's public schema is dropped and recreated.
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('PostgreSQL (pg driver) integration', () => {
  let db: DbAdapter;
  let app: ReturnType<typeof createApp>;
  const monDate = getUpcomingIstDate(7, 1);
  const at = (t: string) => parseIstDateTime(monDate, t).toISOString();
  const tokenFor = (id: string) => signAuthToken({ id, role: 'student', fullName: 'Test' });

  beforeAll(async () => {
    db = await createDbAdapter({ databaseUrl: url });
    await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await runMigrations(db);
    await runMigrations(db); // migrations must be idempotent
    await seedDatabase(db, { minimal: true });
    app = createApp(db);
  });

  afterAll(async () => {
    await db?.close();
  });

  it('PG-01: 10 concurrent requests for the same seat → exactly one hold', async () => {
    const users = [DEMO_USERS.student, DEMO_USERS.professional, DEMO_USERS.institution, DEMO_USERS.organizer];
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        request(app)
          .post('/api/bookings/individual')
          .set('Authorization', `Bearer ${tokenFor(users[i % users.length])}`)
          .send({ startAt: at('10:00'), endAt: at('12:00'), seatIds: [1] })
      )
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(9);
  });

  it('PG-02: exclusion constraint is active on the real server', async () => {
    const con = await db.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint WHERE conname = 'booking_seats_no_overlap'`
    );
    expect(con.rowCount).toBe(1);
  });

  it('PG-03: full pay flow (initiate → sandbox gateway → verify) confirms the booking', async () => {
    const token = tokenFor(DEMO_USERS.professional);
    const b = await request(app)
      .post('/api/bookings/individual')
      .set('Authorization', `Bearer ${token}`)
      .send({ startAt: at('14:00'), endAt: at('16:00'), seatIds: [2, 3] });
    expect(b.status).toBe(201);
    const init = await request(app)
      .post('/api/payments/initiate')
      .set('Authorization', `Bearer ${token}`)
      .send({ bookingId: b.body.id, method: 'card', idempotencyKey: 'pg-03-pay-key' });
    const gw = await request(app)
      .post('/api/payments/sandbox/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ gatewayOrderId: init.body.gateway_order_id, outcome: 'success' });
    const v = await request(app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ gatewayOrderId: gw.body.gatewayOrderId, gatewayPaymentId: gw.body.gatewayPaymentId, signature: gw.body.signature });
    expect(v.status).toBe(200);
    expect(v.body.booking.status).toBe('confirmed');
  });
});
