import { Router } from 'express';
import { z } from 'zod';
import { DbAdapter } from '../db/client.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { writeAuditLog } from '../services/audit.js';
import { getBookingById } from '../services/booking.js';
import {
  createWeekendEventRequest,
  listPublishedEvents,
  registerForPublishedEvent,
} from '../services/events.js';
import { AppError } from '../utils/errors.js';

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
        `SELECT b.*, ed.*, ed.is_published AS event_is_published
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

  router.get('/my-tickets', requireAuth, async (req, res, next) => {
    try {
      const rows = await db.query<{
        code: string;
        eventId: string;
        eventName: string;
        category: string;
        organizerName: string;
        qty: number;
        ticketPriceInr: number;
        attendeeName: string;
        attendeeEmail: string;
        attendeePhone: string;
        startAt: string;
        endAt: string;
        bookedAt: string;
      }>(
        `SELECT
           er.ticket_code AS code,
           er.event_booking_id AS "eventId",
           ed.event_name AS "eventName",
           ed.category,
           ed.organizer_name AS "organizerName",
           er.quantity AS qty,
           ed.ticket_price_inr AS "ticketPriceInr",
           er.attendee_name AS "attendeeName",
           er.attendee_email AS "attendeeEmail",
           er.attendee_phone AS "attendeePhone",
           b.start_at AS "startAt",
           b.end_at AS "endAt",
           er.created_at AS "bookedAt"
         FROM event_registrations er
         JOIN bookings b ON b.id = er.event_booking_id
         JOIN event_details ed ON ed.booking_id = er.event_booking_id
         WHERE er.user_id = $1 AND er.status <> 'cancelled'
         ORDER BY er.created_at DESC`,
        [req.user!.id]
      );
      const tickets = rows.rows.map((t) => ({
        ...t,
        totalPaidInr: (t.ticketPriceInr ?? 0) * (t.qty ?? 1),
      }));
      res.json({ tickets });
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
          isPublished: z.boolean().optional(),
          isPublic: z.boolean().optional(),
        })
        .parse(req.body);

      const booking = await createWeekendEventRequest(db, {
        userId: req.user!.id,
        autoConfirm: req.user!.role === 'admin',
        ...body,
        isPublished: body.isPublished ?? body.isPublic,
      });
      res.status(201).json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:bookingId/visibility', requireAuth, async (req, res, next) => {
    try {
      const { isPublished } = z.object({ isPublished: z.boolean() }).parse(req.body);
      const resBk = await db.query<{ user_id: string }>(`SELECT user_id FROM bookings WHERE id = $1`, [
        req.params.bookingId,
      ]);
      if (resBk.rowCount === 0) throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
      if (req.user!.role !== 'admin' && resBk.rows[0].user_id !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'Only the organizer or admin can change visibility');
      }
      await db.query(`UPDATE event_details SET is_published = $1 WHERE booking_id = $2`, [
        isPublished,
        req.params.bookingId,
      ]);
      await writeAuditLog(db, {
        actorUserId: req.user!.id,
        entityType: 'weekend_event',
        entityId: String(req.params.bookingId),
        action: isPublished ? 'event_published' : 'event_unpublished',
        newState: { isPublished },
      });
      res.json(await getBookingById(db, String(req.params.bookingId)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/:bookingId/register', optionalAuth, async (req, res, next) => {
    try {
      if (req.user?.role === 'admin') {
        throw new AppError(403, 'ADMIN_CANNOT_BOOK', 'Administrator accounts cannot register for event tickets.');
      }
      const body = z
        .object({
          attendeeName: z.string().min(2),
          attendeeEmail: z.string().email(),
          attendeePhone: z.string().min(8),
          quantity: z.number().int().min(1).max(10).optional(),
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
