import { Router } from 'express';
import { z } from 'zod';
import { DbAdapter } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { initiatePayment, listUserPayments, processPaymentCallback } from '../services/payment.js';

export function createPaymentsRouter(db: DbAdapter) {
  const router = Router();

  router.get('/my', requireAuth, async (req, res, next) => {
    try {
      const payments = await listUserPayments(db, req.user!.id);
      res.json({ payments });
    } catch (err) {
      next(err);
    }
  });

  router.post('/initiate', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({
          bookingId: z.string().uuid(),
          method: z.enum(['upi', 'card', 'netbanking', 'institutional_invoice']),
          idempotencyKey: z.string().min(4),
          payDepositOnly: z.boolean().optional(),
        })
        .parse(req.body);

      const payment = await initiatePayment(db, {
        userId: req.user!.id,
        ...body,
      });
      res.status(201).json(payment);
    } catch (err) {
      next(err);
    }
  });

  router.post('/callback', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({
          bookingId: z.string().uuid(),
          method: z.enum(['upi', 'card', 'netbanking', 'institutional_invoice']).default('upi'),
          idempotencyKey: z.string().min(4),
          gatewayOrderId: z.string().optional(),
          gatewayPaymentId: z.string().optional(),
          outcome: z.enum(['success', 'failure']),
          failureReason: z.string().optional(),
          payDepositOnly: z.boolean().optional(),
        })
        .parse(req.body);

      const result = await processPaymentCallback(db, {
        userId: req.user!.id,
        ...body,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
