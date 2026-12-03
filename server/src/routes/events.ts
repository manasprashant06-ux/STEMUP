import { Router } from 'express';
import { z } from 'zod';
import { DbAdapter } from '../db/client.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import {
  createWeekendEventRequest,
  listPublishedEvents,
  registerForPublishedEvent,
} from '../services/events.js';

export function createEventsRouter(db: DbAdapter) {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const events = await listPublishedEvents(db);
      res.json({ events });
    } catch (err) {
      next(err);
    }
  });

  router.get('/my-requests', requireAuth, async (req, res, next) => {
    try {
      const rows = await db.query(
        `SELECT b.*, ed.*
         FROM bookings b
         JOIN event_details ed ON ed.booking_id = b.id
         WHERE b.user_id = $1 AND b.booking_type = 'weekend_event'
         ORDER BY b.created_at DESC`,
        [req.user!.id]
      );
      res.json({ requests: rows.rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/requests', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({
          eventName: z.string().min(3),
          category: z.string().min(2),
          description: z.string().min(10),
          organizerName: z.string().min(2),
          organizerPhone: z.string().min(8),
          organizerEmail: z.string().email(),
          expectedAudience: z.number().int().min(1).max(48),
          startAt: z.string(),
          endAt: z.string(),
          seatingRequirements: z.string().optional(),
          technicalRequirements: z.string().optional(),
          foodRequirements: z.string().optional(),
          ticketPriceInr: z.number().int().min(0).optional(),
        })
        .parse(req.body);

      const booking = await createWeekendEventRequest(db, {
        userId: req.user!.id,
        ...body,
      });
      res.status(201).json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:bookingId/register', optionalAuth, async (req, res, next) => {
    try {
      const body = z
        .object({
          attendeeName: z.string().min(2),
          attendeeEmail: z.string().email(),
          attendeePhone: z.string().min(8),
        })
        .parse(req.body);

      const reg = await registerForPublishedEvent(db, {
        eventBookingId: String(req.params.bookingId),
        userId: req.user?.id ?? null,
        ...body,
      });
      res.status(201).json(reg);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
