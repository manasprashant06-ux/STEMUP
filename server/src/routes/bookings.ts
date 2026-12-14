import { Router } from 'express';
import { z } from 'zod';
import { DbAdapter } from '../db/client.js';
import { requireAuth, requireCustomer } from '../middleware/auth.js';
import { cancelBooking, createIndividualBooking, getBookingById, listUserBookings } from '../services/booking.js';
import { AppError } from '../utils/errors.js';

export function createBookingsRouter(db: DbAdapter) {
  const router = Router();

  router.get('/my', requireAuth, async (req, res, next) => {
    try {
      const bookings = await listUserBookings(db, req.user!.id);
      res.json({ bookings });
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
