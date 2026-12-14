import { Router } from 'express';
import { z } from 'zod';
import { DbAdapter } from '../db/client.js';
import { requireCustomer } from '../middleware/auth.js';
import { listFoodMenu } from '../services/catering.js';
import { addServiceOrderToBooking, listServiceItems } from '../services/services.js';

export function createServicesRouter(db: DbAdapter) {
  const router = Router();

  router.get('/catalog', async (_req, res, next) => {
    try {
      const [shamianaItems, foodItems] = await Promise.all([
        listServiceItems(db, false),
        listFoodMenu(db, false),
      ]);
      res.json({ shamianaItems, foodItems });
    } catch (err) {
      next(err);
    }
  });

  router.post('/shamiana-orders', requireCustomer, async (req, res, next) => {
    try {
      const body = z
        .object({
          bookingId: z.string().uuid(),
          notes: z.string().max(300).optional(),
          items: z
            .array(
              z.object({
                serviceItemId: z.string().uuid(),
                quantity: z.number().int().min(1).max(20),
              })
            )
            .min(1),
        })
        .parse(req.body);

      const order = await addServiceOrderToBooking(db, {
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
