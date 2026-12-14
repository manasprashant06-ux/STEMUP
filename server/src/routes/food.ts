import { Router } from 'express';
import { z } from 'zod';
import { DbAdapter } from '../db/client.js';
import { requireAuth, requireCustomer } from '../middleware/auth.js';
import { addFoodOrderToBooking, listFoodMenu, listUserFoodOrders } from '../services/catering.js';

export function createFoodRouter(db: DbAdapter) {
  const router = Router();

  router.get('/menu', async (_req, res, next) => {
    try {
      const items = await listFoodMenu(db, false);
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.get('/my-orders', requireAuth, async (req, res, next) => {
    try {
      const orders = await listUserFoodOrders(db, req.user!.id);
      res.json({ orders });
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders', requireCustomer, async (req, res, next) => {
    try {
      const body = z
        .object({
          bookingId: z.string().uuid(),
          servingTime: z.string(),
          notes: z.string().max(240).optional(),
          items: z
            .array(
              z.object({
                foodItemId: z.string().uuid(),
                quantity: z.number().int().min(1).max(50),
              })
            )
            .min(1),
        })
        .parse(req.body);

      const order = await addFoodOrderToBooking(db, {
        userId: req.user!.id,
        ...body,
      });
      res.status(201).json(order);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
