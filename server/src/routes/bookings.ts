import { Router } from 'express';
import { z } from 'zod';
import { DbAdapter } from '../db/client.js';
import { requireAuth, requireCustomer } from '../middleware/auth.js';
import { cancelBooking, createIndividualBooking, getBookingById, listUserBookings } from '../services/booking.js';
import {
  checkInBooking,
  checkOutBooking,
  extendBooking,
  listActiveUserBookings,
  sweepBookingLifecycle,
} from '../services/bookingLifecycle.js';
import { getSystemSettings } from '../services/availability.js';
import { AppError } from '../utils/errors.js';

export function createBookingsRouter(db: DbAdapter) {
  const router = Router();

  router.get('/my', requireAuth, async (req, res, next) => {
    try {
      await sweepBookingLifecycle(db);
      const [bookings, settings] = await Promise.all([
        listUserBookings(db, req.user!.id),
        getSystemSettings(db),
      ]);
      res.json({
        bookings,
        serverNow: new Date().toISOString(),
        checkInWindowBeforeMinutes: settings.check_in_window_before_minutes,
        checkInGraceMinutes: settings.check_in_grace_minutes,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/active', requireAuth, async (req, res, next) => {
    try {
      const data = await listActiveUserBookings(db, req.user!.id);
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', requireAuth, async (req, res, next) => {
    try {
      const booking = await getBookingById(db, String(req.params.id));
      if (req.user!.role !== 'admin' && booking.user_id !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this booking');
      }
      res.json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/individual', requireCustomer, async (req, res, next) => {
    try {
      const body = z
        .object({
          startAt: z.string(),
          endAt: z.string(),
          durationType: z.string().optional(),
          seatIds: z.array(z.number().int().min(1).max(48)).min(1).max(48),
          purpose: z.string().max(240).optional(),
          foodOrder: z
            .object({
              servingTime: z.string(),
              notes: z.string().max(240).optional(),
              items: z.array(
                z.object({
                  foodItemId: z.string().uuid(),
                  quantity: z.number().int().min(1).max(50),
                })
              ),
            })
            .optional(),
        })
        .parse(req.body);

      const booking = await createIndividualBooking(db, {
        userId: req.user!.id,
        ...body,
      });
      res.status(201).json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/check-in', requireAuth, async (req, res, next) => {
    try {
      const booking = await checkInBooking(db, {
        bookingId: String(req.params.id),
        actorUserId: req.user!.id,
        isAdmin: req.user!.role === 'admin',
      });
      res.json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/check-out', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({ notes: z.string().max(240).optional() })
        .parse(req.body ?? {});
      const booking = await checkOutBooking(db, {
        bookingId: String(req.params.id),
        actorUserId: req.user!.id,
        isAdmin: req.user!.role === 'admin',
        resolutionNotes: body.notes,
      });
      res.json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/extend', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({
          additionalMinutes: z.number().int().min(15).max(360).optional(),
          newEndAt: z.string().optional(),
        })
        .refine((v) => v.additionalMinutes !== undefined || v.newEndAt !== undefined, {
          message: 'Provide additionalMinutes or newEndAt',
        })
        .parse(req.body ?? {});
      const booking = await extendBooking(db, {
        bookingId: String(req.params.id),
        actorUserId: req.user!.id,
        isAdmin: req.user!.role === 'admin',
        additionalMinutes: body.additionalMinutes,
        newEndAt: body.newEndAt,
      });
      res.json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/cancel', requireAuth, async (req, res, next) => {
    try {
      const body = z.object({ reason: z.string().max(240).optional() }).parse(req.body ?? {});
      const booking = await cancelBooking(db, {
        bookingId: String(req.params.id),
        actorUserId: req.user!.id,
        isAdmin: req.user!.role === 'admin',
        reason: body.reason,
      });
      res.json(booking);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
