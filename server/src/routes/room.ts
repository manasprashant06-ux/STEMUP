import { Router } from 'express';
import { z } from 'zod';
import { DbAdapter } from '../db/client.js';
import { getRoomAvailability, getSystemSettings } from '../services/availability.js';
import { AppError } from '../utils/errors.js';
import { parseIstDateTime } from '../utils/time.js';

export function createRoomRouter(db: DbAdapter) {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const roomRes = await db.query(`SELECT * FROM rooms WHERE id = 1`);
      const hoursRes = await db.query(`SELECT * FROM operating_hours ORDER BY day_of_week ASC`);
      const pricingRes = await db.query(`SELECT * FROM pricing_rules WHERE is_active = TRUE ORDER BY id ASC`);
      const seatsRes = await db.query(`SELECT * FROM seats WHERE room_id = 1 ORDER BY id ASC`);
      const settings = await getSystemSettings(db);

      res.json({
        room: roomRes.rows[0],
        operatingHours: hoursRes.rows,
        pricingRules: pricingRes.rows,
        seats: seatsRes.rows,
        settings,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/availability', async (req, res, next) => {
    try {
      const query = z
        .object({
          startAt: z.string(),
          endAt: z.string(),
          durationType: z.string().optional(),
        })
        .parse(req.query);

      const startAt = new Date(query.startAt);
      const endAt = new Date(query.endAt);
      if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
        throw new AppError(400, 'INVALID_RANGE', 'Provide valid startAt and endAt timestamps');
      }

      const availability = await getRoomAvailability(db, startAt, endAt, {
        durationType: query.durationType,
      });
      res.json(availability);
    } catch (err) {
      next(err);
    }
  });

  router.get('/schedule', async (req, res, next) => {
    try {
      const dateStr = typeof req.query.date === 'string' ? req.query.date : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        throw new AppError(400, 'INVALID_DATE', 'Provide date in YYYY-MM-DD format');
      }
      const dayStart = parseIstDateTime(dateStr, '00:00');
      const dayEnd = parseIstDateTime(dateStr, '23:59');

      const bookingsRes = await db.query(
        `SELECT id, booking_code, booking_type, is_full_room, seat_count, start_at, end_at, status, purpose
         FROM bookings
         WHERE start_at < $2 AND end_at > $1
           AND status IN ('confirmed', 'approved', 'awaiting_payment', 'pending_approval')
         ORDER BY start_at ASC`,
        [dayStart.toISOString(), dayEnd.toISOString()]
      );

      const blackoutsRes = await db.query(
        `SELECT id, title, reason, start_at, end_at
         FROM blackout_slots
         WHERE start_at < $2 AND end_at > $1
         ORDER BY start_at ASC`,
        [dayStart.toISOString(), dayEnd.toISOString()]
      );

      res.json({
        date: dateStr,
        timezone: 'Asia/Kolkata',
        bookings: bookingsRes.rows,
        blackouts: blackoutsRes.rows,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
