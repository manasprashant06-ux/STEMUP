import { Router } from 'express';
import { z } from 'zod';
import { DbAdapter } from '../db/client.js';
import { requireAuth, requireCustomer } from '../middleware/auth.js';
import { checkInstitutionalConflicts, createInstitutionalRequest } from '../services/institutional.js';

export function createInstitutionalRouter(db: DbAdapter) {
  const router = Router();

  router.post('/check-conflicts', async (req, res, next) => {
    try {
      const body = z
        .object({
          startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          startTime: z.string().regex(/^\d{2}:\d{2}$/),
          endTime: z.string().regex(/^\d{2}:\d{2}$/),
          daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1),
          seatCount: z.number().int().min(1).max(48),
          isFullRoom: z.boolean().default(false),
          seatIds: z.array(z.number().int().min(1).max(48)).optional(),
        })
        .parse(req.body);

      const report = await checkInstitutionalConflicts(db, body);
      res.json(report);
    } catch (err) {
      next(err);
    }
  });

  router.post('/requests', requireCustomer, async (req, res, next) => {
    try {
      const body = z
        .object({
          organizationName: z.string().min(2),
          title: z.string().min(2),
          startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          startTime: z.string().regex(/^\d{2}:\d{2}$/),
          endTime: z.string().regex(/^\d{2}:\d{2}$/),
          daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1),
          seatCount: z.number().int().min(1).max(48),
          isFullRoom: z.boolean().default(false),
          seatIds: z.array(z.number().int().min(1).max(48)).optional(),
          notes: z.string().max(500).optional(),
          skipConflictingDates: z.boolean().optional(),
          foodOrder: z
            .object({
              servingTime: z.string().regex(/^\d{2}:\d{2}$/),
              notes: z.string().max(240).optional(),
              items: z.array(
                z.object({
                  foodItemId: z.string().uuid(),
                  quantity: z.number().int().min(1).max(50),
                })
              ),
            })
            .optional(),
          shamianaOrder: z
            .object({
              notes: z.string().max(300).optional(),
              items: z.array(
                z.object({
                  serviceItemId: z.string().uuid(),
                  quantity: z.number().int().min(1).max(20),
                })
              ),
            })
            .optional(),
        })
        .parse(req.body);

      const result = await createInstitutionalRequest(db, {
        userId: req.user!.id,
        ...body,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/my', requireAuth, async (req, res, next) => {
    try {
      const seriesRes = await db.query(
        `SELECT * FROM recurring_series WHERE user_id = $1 ORDER BY created_at DESC`,
        [req.user!.id]
      );
      const bookingsRes = await db.query(
        `SELECT * FROM bookings WHERE user_id = $1 AND booking_type IN ('institutional_bulk', 'institutional_full_room') ORDER BY start_at ASC`,
        [req.user!.id]
      );
      res.json({ series: seriesRes.rows, bookings: bookingsRes.rows });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
