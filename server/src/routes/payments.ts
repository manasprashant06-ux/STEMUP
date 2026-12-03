import express, { Router } from 'express';
import { z } from 'zod';
import { DbAdapter } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import {
  getPaymentProviderInfo,
  handleRazorpayWebhook,
  initiatePayment,
  listUserPayments,
  recordPaymentFailure,
  sandboxGatewayCheckout,
  verifyCheckoutPayment,
  verifyWebhookSignature,
} from '../services/payment.js';
import { AppError } from '../utils/errors.js';

const methodSchema = z.enum(['upi', 'card', 'netbanking', 'institutional_invoice']);

/** Mounted BEFORE express.json() so the webhook signature is checked against the exact raw bytes. */
export function createPaymentWebhookRouter(db: DbAdapter) {
  const router = Router();
  router.post('/', express.raw({ type: '*/*', limit: '1mb' }), async (req, res, next) => {
    try {
      const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
      const signature = req.header('x-razorpay-signature');
      if (!verifyWebhookSignature(raw, signature)) {
        throw new AppError(400, 'INVALID_WEBHOOK_SIGNATURE', 'Webhook signature verification failed');
      }
      const event = JSON.parse(raw.toString('utf8'));
      const result = await handleRazorpayWebhook(db, event);
      res.json({ ok: true, ...result });
    } catch (err) {
      next(err);
    }
  });
  return router;
}

export function createPaymentsRouter(db: DbAdapter) {
  const router = Router();

  router.get('/config', (_req, res) => {
    res.json(getPaymentProviderInfo());
  });

  router.get('/my', requireAuth, async (req, res, next) => {
    try {
      res.json({ payments: await listUserPayments(db, req.user!.id) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/initiate', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({
          bookingId: z.string().uuid(),
          method: methodSchema,
          idempotencyKey: z.string().min(8).max(100),
          payDepositOnly: z.boolean().optional(),
        })
        .parse(req.body);
      const payment = await initiatePayment(db, { userId: req.user!.id, ...body });
      res.status(201).json(payment);
    } catch (err) {
      next(err);
    }
  });

  router.post('/verify', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({
          gatewayOrderId: z.string().min(6),
          gatewayPaymentId: z.string().min(6),
          signature: z.string().min(16),
        })
        .parse(req.body);
      res.json(await verifyCheckoutPayment(db, { userId: req.user!.id, ...body }));
    } catch (err) {
      next(err);
    }
  });

  router.post('/failed', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({ gatewayOrderId: z.string().min(6), reason: z.string().max(240).optional() })
        .parse(req.body);
      res.json(await recordPaymentFailure(db, { userId: req.user!.id, ...body }));
    } catch (err) {
      next(err);
    }
  });

  // Local sandbox gateway (development/tests only — returns 404 unless PAYMENT_PROVIDER=test).
  router.post('/sandbox/checkout', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({ gatewayOrderId: z.string().min(6), outcome: z.enum(['success', 'failure']) })
        .parse(req.body);
      res.json(await sandboxGatewayCheckout(db, { userId: req.user!.id, ...body }));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
