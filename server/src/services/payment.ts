import { v4 as uuidv4 } from 'uuid';
import { DbAdapter, DbClient } from '../db/client.js';
import { AppError } from '../utils/errors.js';
import { createNotification, writeAuditLog } from './audit.js';
import { expireStaleHolds } from './availability.js';
import { getBookingById } from './booking.js';

export async function initiatePayment(
  db: DbAdapter,
  params: {
    bookingId: string;
    userId: string;
    method: 'upi' | 'card' | 'netbanking' | 'institutional_invoice';
    idempotencyKey: string;
    payDepositOnly?: boolean;
  }
) {
  return db.withTransaction(async (tx) => {
    await expireStaleHolds(tx);
    // Check idempotency first
    const existing = await tx.query<Record<string, unknown>>(
      `SELECT * FROM payments WHERE idempotency_key = $1`,
      [params.idempotencyKey]
    );
    if (existing.rowCount > 0) {
      return existing.rows[0];
    }

    const bRes = await tx.query<{
      id: string;
      user_id: string;
      status: string;
      total_price_inr: number;
      deposit_required_inr: number;
      payment_status: string;
    }>(
      `SELECT id, user_id, status, total_price_inr, deposit_required_inr, payment_status FROM bookings WHERE id = $1`,
      [params.bookingId]
    );
    if (bRes.rowCount === 0) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    }
    const b = bRes.rows[0];
    if (b.user_id !== params.userId) {
      throw new AppError(403, 'FORBIDDEN', 'Unauthorized to pay for this booking');
    }
    if (b.status === 'expired') {
      throw new AppError(409, 'HOLD_EXPIRED', 'Your reservation hold has expired. Please re-select seats.');
    }
    if (b.status !== 'awaiting_payment' && b.status !== 'approved') {
      throw new AppError(400, 'NOT_PAYABLE', `Booking in status ${b.status} cannot be paid`);
    }

    const amount =
      params.payDepositOnly && b.deposit_required_inr > 0 ? b.deposit_required_inr : b.total_price_inr;
    const paymentId = uuidv4();
    const gatewayOrderId = `order_su_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

    await tx.query(
      `INSERT INTO payments (id, booking_id, user_id, idempotency_key, gateway_order_id, method, amount_inr, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'initiated')`,
      [paymentId, b.id, params.userId, params.idempotencyKey, gatewayOrderId, params.method, amount]
    );

    const res = await tx.query<Record<string, unknown>>(`SELECT * FROM payments WHERE id = $1`, [paymentId]);
    return res.rows[0];
  });
}

export async function processPaymentCallback(
  db: DbAdapter,
  params: {
    bookingId: string;
    userId: string;
    method: 'upi' | 'card' | 'netbanking' | 'institutional_invoice';
    idempotencyKey: string;
    gatewayOrderId?: string;
    gatewayPaymentId?: string;
    outcome: 'success' | 'failure';
    failureReason?: string;
    payDepositOnly?: boolean;
  }
) {
  return db.withTransaction(async (tx) => {
    await expireStaleHolds(tx);

    // Idempotent duplicate callback guard: if this key already settled (paid/failed), return existing result without mutating
    const existingRes = await tx.query<{
      id: string;
      status: string;
      booking_id: string;
      invoice_number: string | null;
    }>(`SELECT id, status, booking_id, invoice_number FROM payments WHERE idempotency_key = $1`, [
      params.idempotencyKey,
    ]);

    if (existingRes.rowCount > 0 && existingRes.rows[0].status !== 'initiated') {
      const booking = await getBookingById(tx, existingRes.rows[0].booking_id);
      const paymentRes = await tx.query<Record<string, unknown>>(`SELECT * FROM payments WHERE id = $1`, [
        existingRes.rows[0].id,
      ]);
      return {
        idempotentReplay: true,
        payment: paymentRes.rows[0],
        booking,
      };
    }

    const bRes = await tx.query<{
      id: string;
      booking_code: string;
      user_id: string;
      status: string;
      total_price_inr: number;
      deposit_required_inr: number;
    }>(
      `SELECT id, booking_code, user_id, status, total_price_inr, deposit_required_inr FROM bookings WHERE id = $1`,
      [params.bookingId]
    );
    if (bRes.rowCount === 0) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    }
    const b = bRes.rows[0];
    if (b.status === 'expired') {
      throw new AppError(409, 'HOLD_EXPIRED', 'Booking hold expired before payment completion');
    }
    if (b.status === 'cancelled' || b.status === 'rejected') {
      throw new AppError(409, 'BOOKING_INACTIVE', `Booking is ${b.status}`);
    }

    const amount =
      params.payDepositOnly && b.deposit_required_inr > 0 ? b.deposit_required_inr : b.total_price_inr;

    if (params.outcome === 'failure') {
      if (existingRes.rowCount > 0) {
        await tx.query(
          `UPDATE payments SET status = 'failed', failure_reason = $1 WHERE id = $2`,
          [params.failureReason ?? 'Payment declined by gateway', existingRes.rows[0].id]
        );
      } else {
        await tx.query(
          `INSERT INTO payments (id, booking_id, user_id, idempotency_key, gateway_order_id, method, amount_inr, status, failure_reason)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'failed', $8)`,
          [
            uuidv4(),
            b.id,
            params.userId,
            params.idempotencyKey,
            params.gatewayOrderId ?? `order_fail_${Date.now()}`,
            params.method,
            amount,
            params.failureReason ?? 'Payment declined by gateway',
          ]
        );
      }
      await tx.query(`UPDATE bookings SET payment_status = 'failed', updated_at = NOW() WHERE id = $1`, [b.id]);

      await writeAuditLog(tx, {
        actorUserId: params.userId,
        entityType: 'payment',
        entityId: b.id,
        action: 'payment_failed',
        newState: { reason: params.failureReason ?? 'Payment declined' },
      });

      const failedPayRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM payments WHERE idempotency_key = $1`,
        [params.idempotencyKey]
      );
      return {
        idempotentReplay: false,
        payment: failedPayRes.rows[0],
        booking: await getBookingById(tx, b.id),
      };
    }

    // Success path
    const invoiceNumber = `INV-${b.booking_code}-${Math.floor(100 + Math.random() * 900)}`;
    const gatewayPaymentId = params.gatewayPaymentId ?? `pay_su_${Date.now()}`;

    if (existingRes.rowCount > 0) {
      await tx.query(
        `UPDATE payments SET status = 'paid', gateway_payment_id = $1, invoice_number = $2 WHERE id = $3`,
        [gatewayPaymentId, invoiceNumber, existingRes.rows[0].id]
      );
    } else {
      await tx.query(
        `INSERT INTO payments (id, booking_id, user_id, idempotency_key, gateway_order_id, gateway_payment_id, method, amount_inr, status, invoice_number)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'paid', $9)`,
        [
          uuidv4(),
          b.id,
          params.userId,
          params.idempotencyKey,
          params.gatewayOrderId ?? `order_su_${Date.now()}`,
          gatewayPaymentId,
          params.method,
          amount,
          invoiceNumber,
        ]
      );
    }

    const newPaymentStatus =
      params.payDepositOnly && b.deposit_required_inr > 0 && b.deposit_required_inr < b.total_price_inr
        ? 'deposit_paid'
        : 'paid';

    await tx.query(
      `UPDATE bookings
       SET status = 'confirmed',
           payment_status = $1,
           hold_expires_at = NULL,
           updated_at = NOW()
       WHERE id = $2`,
      [newPaymentStatus, b.id]
    );

    await writeAuditLog(tx, {
      actorUserId: params.userId,
      entityType: 'payment',
      entityId: b.id,
      action: 'payment_confirmed',
      newState: { invoiceNumber, amount, method: params.method, paymentStatus: newPaymentStatus },
    });

    await createNotification(tx, {
      userId: b.user_id,
      bookingId: b.id,
      title: `Payment & Booking Confirmed: ${b.booking_code}`,
      message: `₹${amount} received via ${params.method.toUpperCase()}. Invoice ${invoiceNumber} issued.`,
    });

    const payRes = await tx.query<Record<string, unknown>>(
      `SELECT * FROM payments WHERE idempotency_key = $1`,
      [params.idempotencyKey]
    );

    return {
      idempotentReplay: false,
      payment: payRes.rows[0],
      booking: await getBookingById(tx, b.id),
    };
  });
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
