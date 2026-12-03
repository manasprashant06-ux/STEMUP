import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.js';
import { DbAdapter, DbClient } from '../db/client.js';
import { AppError } from '../utils/errors.js';
import { createNotification, writeAuditLog } from './audit.js';
import { expireStaleHolds } from './availability.js';
import { getBookingById } from './booking.js';

/**
 * Payment flow (server-verified — the browser can never declare a payment successful):
 *
 *   1. POST /payments/initiate   → server computes the amount and creates a gateway order
 *   2. Customer pays in Razorpay Checkout (or the local sandbox gateway in development)
 *   3. POST /payments/verify     → server checks the gateway HMAC signature, then confirms
 *      POST /payments/webhook    → Razorpay server-to-server confirmation (same settlement path)
 *
 * Settlement is idempotent: replays of the same gateway payment return the stored result.
 */

export type PaymentMethod = 'upi' | 'card' | 'netbanking' | 'institutional_invoice';

const PAYABLE_STATUSES = new Set(['awaiting_payment', 'approved']);

interface BookingPaymentRow {
  id: string;
  booking_code: string;
  user_id: string;
  status: string;
  payment_status: string;
  total_price_inr: number;
  deposit_required_inr: number;
}

interface PaymentRow {
  id: string;
  booking_id: string;
  user_id: string;
  idempotency_key: string;
  gateway_order_id: string;
  gateway_payment_id: string | null;
  method: PaymentMethod;
  amount_inr: number;
  status: 'initiated' | 'paid' | 'failed' | 'refunded';
  invoice_number: string | null;
  metadata: Record<string, unknown>;
}

export function getPaymentProviderInfo() {
  return {
    provider: env.payments.provider,
    keyId: env.payments.provider === 'razorpay' ? env.payments.razorpayKeyId : null,
    isSandbox: env.payments.provider === 'test',
  };
}

async function sumPaidInr(tx: DbClient, bookingId: string): Promise<number> {
  const res = await tx.query<{ total: number | string | null }>(
    `SELECT COALESCE(SUM(amount_inr), 0) AS total FROM payments WHERE booking_id = $1 AND status = 'paid'`,
    [bookingId]
  );
  return Number(res.rows[0]?.total ?? 0);
}

function computeAmountDue(b: BookingPaymentRow, paidSoFar: number, payDepositOnly?: boolean): number {
  const outstanding = Math.max(0, b.total_price_inr - paidSoFar);
  if (payDepositOnly && paidSoFar === 0 && b.deposit_required_inr > 0 && b.deposit_required_inr < b.total_price_inr) {
    return b.deposit_required_inr;
  }
  return outstanding;
}

async function createRazorpayOrder(params: { amountInr: number; receipt: string; notes: Record<string, string> }) {
  const auth = Buffer.from(`${env.payments.razorpayKeyId}:${env.payments.razorpayKeySecret}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amount: params.amountInr * 100, // Razorpay expects paise
      currency: 'INR',
      receipt: params.receipt.slice(0, 40),
      notes: params.notes,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    console.error('[Razorpay] order creation failed', res.status, text.slice(0, 300));
    throw new AppError(502, 'PAYMENT_GATEWAY_ERROR', 'Could not start the payment. Please try again.');
  }
  const data = (await res.json()) as { id: string };
  return data.id;
}

function signatureSecret(): string {
  return env.payments.provider === 'razorpay' ? env.payments.razorpayKeySecret : env.payments.testGatewaySecret;
}

/** Razorpay Checkout signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export function computeCheckoutSignature(orderId: string, paymentId: string, secret = signatureSecret()): string {
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export function verifyWebhookSignature(rawBody: Buffer, signature: string | undefined): boolean {
  if (!env.payments.razorpayWebhookSecret || !signature) return false;
  const expected = crypto.createHmac('sha256', env.payments.razorpayWebhookSecret).update(rawBody).digest('hex');
  return safeEqualHex(expected, signature);
}

export async function initiatePayment(
  db: DbAdapter,
  params: {
    bookingId: string;
    userId: string;
    method: PaymentMethod;
    idempotencyKey: string;
    payDepositOnly?: boolean;
  }
) {
  if (env.payments.provider === 'disabled') {
    throw new AppError(503, 'PAYMENTS_NOT_CONFIGURED', 'Online payments are not configured on this server yet.');
  }

  // Phase 1: validate and compute the amount inside a transaction.
  const prepared = await db.withTransaction(async (tx) => {
    await expireStaleHolds(tx);
    const existing = await tx.query<PaymentRow>(`SELECT * FROM payments WHERE idempotency_key = $1`, [
      params.idempotencyKey,
    ]);
    if (existing.rowCount > 0) {
      if (existing.rows[0].user_id !== params.userId) {
        throw new AppError(409, 'IDEMPOTENCY_KEY_CONFLICT', 'Payment key already used');
      }
      return { existing: existing.rows[0] };
    }

    const bRes = await tx.query<BookingPaymentRow>(
      `SELECT id, booking_code, user_id, status, payment_status, total_price_inr, deposit_required_inr
       FROM bookings WHERE id = $1`,
      [params.bookingId]
    );
    if (bRes.rowCount === 0) throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    const b = bRes.rows[0];
    if (b.user_id !== params.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only pay for your own bookings');
    }
    if (b.status === 'expired') {
      throw new AppError(409, 'HOLD_EXPIRED', 'Your reservation hold has expired. Please re-select seats.');
    }
    const isBalancePayment = b.status === 'confirmed' && b.payment_status === 'deposit_paid';
    if (!PAYABLE_STATUSES.has(b.status) && !isBalancePayment) {
      throw new AppError(400, 'NOT_PAYABLE', `A booking in status "${b.status}" cannot be paid`);
    }
    const paidSoFar = await sumPaidInr(tx, b.id);
    const amount = computeAmountDue(b, paidSoFar, params.payDepositOnly);
    if (amount <= 0) {
      throw new AppError(400, 'NOTHING_DUE', 'This booking has no outstanding amount');
    }
    return { booking: b, amount };
  });

  if ('existing' in prepared && prepared.existing) {
    return formatInitiateResponse(prepared.existing);
  }
  const { booking, amount } = prepared as { booking: BookingPaymentRow; amount: number };

  // Phase 2: create the gateway order outside the DB transaction (network call).
  const gatewayOrderId =
    env.payments.provider === 'razorpay'
      ? await createRazorpayOrder({
          amountInr: amount,
          receipt: booking.booking_code,
          notes: { bookingId: booking.id, bookingCode: booking.booking_code },
        })
      : `order_sandbox_${crypto.randomBytes(8).toString('hex')}`;

  const paymentId = uuidv4();
  await db.query(
    `INSERT INTO payments (id, booking_id, user_id, idempotency_key, gateway_order_id, method, amount_inr, status, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'initiated', $8::jsonb)
     ON CONFLICT (idempotency_key) DO NOTHING`,
    [
      paymentId,
      booking.id,
      params.userId,
      params.idempotencyKey,
      gatewayOrderId,
      params.method,
      amount,
      JSON.stringify({ provider: env.payments.provider }),
    ]
  );
  const stored = await db.query<PaymentRow>(`SELECT * FROM payments WHERE idempotency_key = $1`, [
    params.idempotencyKey,
  ]);
  return formatInitiateResponse(stored.rows[0]);
}

function formatInitiateResponse(p: PaymentRow) {
  return {
    ...p,
    provider: env.payments.provider,
    keyId: env.payments.provider === 'razorpay' ? env.payments.razorpayKeyId : null,
    amountPaise: p.amount_inr * 100,
    currency: 'INR',
  };
}

/**
 * Settles a payment after its gateway signature has been verified. Shared by the
 * customer verify endpoint, the Razorpay webhook and the local sandbox gateway.
 */
async function settleVerifiedPayment(
  db: DbAdapter,
  params: { gatewayOrderId: string; gatewayPaymentId: string; actorUserId: string | null; source: string }
) {
  const result = await settleVerifiedPaymentTx(db, params);
  if ('latePaymentForStatus' in result) {
    throw new AppError(
      409,
      'BOOKING_NO_LONGER_PAYABLE',
      `Payment received but the booking is ${result.latePaymentForStatus}. A full refund will be issued.`
    );
  }
  return result;
}

async function settleVerifiedPaymentTx(
  db: DbAdapter,
  params: { gatewayOrderId: string; gatewayPaymentId: string; actorUserId: string | null; source: string }
) {
  return db.withTransaction(async (tx) => {
    // Expire overdue holds first: a payment for a lapsed hold must never confirm seats
    // that the availability engine may already have released to someone else.
    await expireStaleHolds(tx);
    const pRes = await tx.query<PaymentRow>(`SELECT * FROM payments WHERE gateway_order_id = $1 FOR UPDATE`, [
      params.gatewayOrderId,
    ]);
    if (pRes.rowCount === 0) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment order not found');
    const payment = pRes.rows[0];

    if (payment.status === 'paid') {
      return {
        idempotentReplay: true,
        payment,
        booking: await getBookingById(tx, payment.booking_id),
      };
    }

    const bRes = await tx.query<BookingPaymentRow>(
      `SELECT id, booking_code, user_id, status, payment_status, total_price_inr, deposit_required_inr
       FROM bookings WHERE id = $1 FOR UPDATE`,
      [payment.booking_id]
    );
    const b = bRes.rows[0];
    const invoiceNumber = `INV-${b.booking_code}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    await tx.query(
      `UPDATE payments
       SET status = 'paid', gateway_payment_id = $1, invoice_number = $2, failure_reason = NULL,
           metadata = metadata || $3::jsonb
       WHERE id = $4`,
      [params.gatewayPaymentId, invoiceNumber, JSON.stringify({ settledVia: params.source }), payment.id]
    );

    const isBalancePayment = b.status === 'confirmed' && b.payment_status === 'deposit_paid';
    if (!PAYABLE_STATUSES.has(b.status) && !isBalancePayment) {
      // Money arrived after the hold expired or the booking was cancelled: record it and flag for refund.
      await writeAuditLog(tx, {
        actorUserId: params.actorUserId,
        entityType: 'payment',
        entityId: payment.id,
        action: 'late_payment_requires_refund',
        newState: { bookingStatus: b.status, amount: payment.amount_inr },
      });
      await createNotification(tx, {
        userId: b.user_id,
        bookingId: b.id,
        title: `Payment received for ${b.booking_code}`,
        message: `We received ₹${payment.amount_inr}, but the booking is ${b.status}. A full refund will be issued.`,
      });
      return { latePaymentForStatus: b.status };
    }

    const paidSoFar = await sumPaidInr(tx, b.id);
    const newPaymentStatus = paidSoFar >= b.total_price_inr ? 'paid' : 'deposit_paid';

    await tx.query(
      `UPDATE bookings
       SET status = 'confirmed', payment_status = $1, hold_expires_at = NULL, updated_at = NOW()
       WHERE id = $2`,
      [newPaymentStatus, b.id]
    );

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      entityType: 'payment',
      entityId: b.id,
      action: 'payment_confirmed',
      newState: {
        invoiceNumber,
        amount: payment.amount_inr,
        method: payment.method,
        paymentStatus: newPaymentStatus,
        source: params.source,
      },
    });

    await createNotification(tx, {
      userId: b.user_id,
      bookingId: b.id,
      title: `Payment & Booking Confirmed: ${b.booking_code}`,
      message: `₹${payment.amount_inr} received via ${payment.method.toUpperCase()}. Invoice ${invoiceNumber} issued.`,
    });

    const updated = await tx.query<PaymentRow>(`SELECT * FROM payments WHERE id = $1`, [payment.id]);
    return {
      idempotentReplay: false,
      payment: updated.rows[0],
      booking: await getBookingById(tx, b.id),
    };
  });
}

async function loadOwnedPayment(db: DbClient, gatewayOrderId: string, userId: string): Promise<PaymentRow> {
  const res = await db.query<PaymentRow>(`SELECT * FROM payments WHERE gateway_order_id = $1`, [gatewayOrderId]);
  if (res.rowCount === 0) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment order not found');
  if (res.rows[0].user_id !== userId) throw new AppError(403, 'FORBIDDEN', 'Not your payment');
  return res.rows[0];
}

/** Customer-side confirmation after Razorpay Checkout returns. Requires a valid gateway signature. */
export async function verifyCheckoutPayment(
  db: DbAdapter,
  params: { userId: string; gatewayOrderId: string; gatewayPaymentId: string; signature: string }
) {
  await loadOwnedPayment(db, params.gatewayOrderId, params.userId);
  const expected = computeCheckoutSignature(params.gatewayOrderId, params.gatewayPaymentId);
  if (!safeEqualHex(expected, params.signature)) {
    await writeAuditLog(db, {
      actorUserId: params.userId,
      entityType: 'payment',
      entityId: params.gatewayOrderId,
      action: 'payment_signature_rejected',
    });
    throw new AppError(400, 'INVALID_PAYMENT_SIGNATURE', 'Payment could not be verified');
  }
  return settleVerifiedPayment(db, {
    gatewayOrderId: params.gatewayOrderId,
    gatewayPaymentId: params.gatewayPaymentId,
    actorUserId: params.userId,
    source: 'checkout_signature',
  });
}

/** Records a failed/abandoned attempt reported by the checkout. Can never confirm a booking. */
export async function recordPaymentFailure(
  db: DbAdapter,
  params: { userId: string; gatewayOrderId: string; reason?: string }
) {
  const payment = await loadOwnedPayment(db, params.gatewayOrderId, params.userId);
  return db.withTransaction(async (tx) => {
    if (payment.status === 'initiated') {
      await tx.query(`UPDATE payments SET status = 'failed', failure_reason = $1 WHERE id = $2`, [
        params.reason?.slice(0, 240) ?? 'Payment was not completed',
        payment.id,
      ]);
      await tx.query(
        `UPDATE bookings SET payment_status = 'failed', updated_at = NOW()
         WHERE id = $1 AND payment_status IN ('unpaid', 'failed')`,
        [payment.booking_id]
      );
      await writeAuditLog(tx, {
        actorUserId: params.userId,
        entityType: 'payment',
        entityId: payment.booking_id,
        action: 'payment_failed',
        newState: { reason: params.reason ?? 'Payment was not completed' },
      });
    }
    const updated = await tx.query<PaymentRow>(`SELECT * FROM payments WHERE id = $1`, [payment.id]);
    return { idempotentReplay: false, payment: updated.rows[0], booking: await getBookingById(tx, payment.booking_id) };
  });
}

/** Razorpay webhook (payment.captured / order.paid / payment.failed). Signature checked by the router. */
export async function handleRazorpayWebhook(
  db: DbAdapter,
  event: {
    event?: string;
    payload?: { payment?: { entity?: { id?: string; order_id?: string; error_description?: string } } };
  }
) {
  const entity = event.payload?.payment?.entity;
  if (!entity?.order_id || !entity.id) return { handled: false };
  const exists = await db.query(`SELECT id FROM payments WHERE gateway_order_id = $1`, [entity.order_id]);
  if (exists.rowCount === 0) return { handled: false };

  if (event.event === 'payment.captured' || event.event === 'order.paid') {
    try {
      await settleVerifiedPayment(db, {
        gatewayOrderId: entity.order_id,
        gatewayPaymentId: entity.id,
        actorUserId: null,
        source: `webhook:${event.event}`,
      });
    } catch (err) {
      if (!(err instanceof AppError && err.code === 'BOOKING_NO_LONGER_PAYABLE')) throw err;
    }
    return { handled: true };
  }
  if (event.event === 'payment.failed') {
    await db.query(
      `UPDATE payments SET status = 'failed', failure_reason = $1 WHERE gateway_order_id = $2 AND status = 'initiated'`,
      [entity.error_description ?? 'Payment failed', entity.order_id]
    );
    return { handled: true };
  }
  return { handled: false };
}

/**
 * LOCAL SANDBOX GATEWAY — development and automated tests only. Disabled when
 * PAYMENT_PROVIDER is razorpay and refused at boot in production. It mimics Razorpay by
 * issuing a signed gateway response, which then goes through the normal verification path.
 */
export async function sandboxGatewayCheckout(
  db: DbClient,
  params: { userId: string; gatewayOrderId: string; outcome: 'success' | 'failure' }
) {
  if (env.payments.provider !== 'test') {
    throw new AppError(404, 'NOT_FOUND', 'Sandbox gateway is not enabled');
  }
  await loadOwnedPayment(db, params.gatewayOrderId, params.userId);
  if (params.outcome === 'failure') {
    return { gatewayOrderId: params.gatewayOrderId, outcome: 'failure' as const };
  }
  const gatewayPaymentId = `pay_sandbox_${crypto.randomBytes(8).toString('hex')}`;
  return {
    gatewayOrderId: params.gatewayOrderId,
    gatewayPaymentId,
    signature: computeCheckoutSignature(params.gatewayOrderId, gatewayPaymentId),
    outcome: 'success' as const,
  };
}

export async function listUserPayments(db: DbClient, userId: string) {
  const res = await db.query<Record<string, unknown>>(
    `SELECT p.*, b.booking_code, b.booking_type, b.start_at, b.end_at
     FROM payments p
     JOIN bookings b ON b.id = p.booking_id
     WHERE p.user_id = $1
     ORDER BY p.created_at DESC`,
    [userId]
  );
  return res.rows;
}
