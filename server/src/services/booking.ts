import { v4 as uuidv4 } from 'uuid';
import { DbAdapter, DbClient } from '../db/client.js';
import { AppError } from '../utils/errors.js';
import { createNotification, notifyAdmins, writeAuditLog } from './audit.js';
import {
  assertSeatsAvailableInTx,
  calculateIndividualSeatPrice,
  expireStaleHolds,
  getSystemSettings,
  validateWindowAgainstRoomRules,
} from './availability.js';
import { createFoodOrderInTx } from './catering.js';

export function generateBookingCode(): string {
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `SU-2026-${rand}`;
}

export async function createIndividualBooking(
  db: DbAdapter,
  params: {
    userId: string;
    startAt: string;
    endAt: string;
    durationType?: string;
    seatIds: number[];
    purpose?: string;
    foodOrder?: {
      servingTime: string;
      notes?: string;
      items: Array<{ foodItemId: string; quantity: number }>;
    };
  }
) {
  if (!params.seatIds || params.seatIds.length === 0) {
    throw new AppError(400, 'SEATS_REQUIRED', 'Please select at least 1 seat');
  }
  if (params.seatIds.length > 48) {
    throw new AppError(400, 'MAX_SEATS_EXCEEDED', 'Room capacity is strictly 48 seats');
  }

  const startDate = new Date(params.startAt);
  const endDate = new Date(params.endAt);

  return db.withTransaction(async (tx) => {
    await expireStaleHolds(tx);
    const settings = await getSystemSettings(tx);
    await validateWindowAgainstRoomRules(tx, startDate, endDate, 'individual_seat', settings);

    const lockedSeatIds = await assertSeatsAvailableInTx(tx, {
      startAt: startDate,
      endAt: endDate,
      seatIds: params.seatIds,
      seatCount: params.seatIds.length,
      isFullRoom: false,
    });

    const durationMinutes = Math.round((endDate.getTime() - startDate.getTime()) / 60000);
    const { unitSeatPriceInr, durationType } = await calculateIndividualSeatPrice(
      tx,
      durationMinutes,
      params.durationType
    );

    const roomSubtotalInr = unitSeatPriceInr * lockedSeatIds.length;
    const bookingId = uuidv4();
    const bookingCode = generateBookingCode();
    const holdExpiresAt = new Date(Date.now() + settings.hold_expiry_minutes * 60 * 1000);

    await tx.query(
      `INSERT INTO bookings (
        id, booking_code, user_id, room_id, booking_type, duration_type, is_full_room, seat_count,
        start_at, end_at, buffer_minutes, status, approval_status, payment_status,
        room_subtotal_inr, food_subtotal_inr, discount_inr, total_price_inr, hold_expires_at,
        purpose, qr_pass_code
      ) VALUES (
        $1, $2, $3, 1, 'individual_seat', $4, FALSE, $5,
        $6, $7, $8, 'awaiting_payment', 'not_required', 'unpaid',
        $9, 0, 0, $9, $10, $11, $12
      )`,
      [
        bookingId,
        bookingCode,
        params.userId,
        durationType,
        lockedSeatIds.length,
        startDate.toISOString(),
        endDate.toISOString(),
        settings.buffer_minutes,
        roomSubtotalInr,
        holdExpiresAt.toISOString(),
        params.purpose ?? 'Individual Study / Work Session',
        `PASS-${bookingCode}`,
      ]
    );

    for (const sid of lockedSeatIds) {
      await tx.query(`INSERT INTO booking_seats (booking_id, seat_id) VALUES ($1, $2)`, [bookingId, sid]);
    }

    let foodSubtotalInr = 0;
    if (params.foodOrder && params.foodOrder.items.length > 0) {
      const order = await createFoodOrderInTx(tx, {
        bookingId,
        userId: params.userId,
        servingTime: params.foodOrder.servingTime,
        items: params.foodOrder.items,
        notes: params.foodOrder.notes,
      });
      foodSubtotalInr = order.totalInr;
      await tx.query(
        `UPDATE bookings SET food_subtotal_inr = $1, total_price_inr = room_subtotal_inr + $1, updated_at = NOW() WHERE id = $2`,
        [foodSubtotalInr, bookingId]
      );
    }

    await writeAuditLog(tx, {
      actorUserId: params.userId,
      entityType: 'booking',
      entityId: bookingId,
      action: 'individual_booking_created',
      newState: { bookingCode, seatIds: lockedSeatIds, roomSubtotalInr, foodSubtotalInr },
    });

    await notifyAdmins(tx, {
      bookingId,
      title: `New Desk Booking: ${bookingCode}`,
      message: `${lockedSeatIds.length} desk(s) reserved${foodSubtotalInr > 0 ? ` + ₹${foodSubtotalInr} meal pre-order` : ''}.`,
    });

    return getBookingById(tx, bookingId);
  });
}

export interface BookingRecord {
  id: string;
  booking_code: string;
  user_id: string;
  room_id: number;
  series_id: string | null;
  booking_type: string;
  duration_type: string | null;
  is_full_room: boolean;
  seat_count: number;
  start_at: string;
  end_at: string;
  buffer_minutes: number;
  status: string;
  approval_status: string;
  payment_status: string;
  room_subtotal_inr: number;
  food_subtotal_inr: number;
  discount_inr: number;
  total_price_inr: number;
  deposit_required_inr: number;
  hold_expires_at: string | null;
  cancellation_reason: string | null;
  refund_amount_inr: number;
  admin_notes: string | null;
  purpose: string | null;
  qr_pass_code: string;
  check_in_time?: string | null;
  check_out_time?: string | null;
  booking_status?: string;
  actual_usage_minutes?: number | null;
  reminder_10_sent?: boolean;
  reminder_5_sent?: boolean;
  reminder_expiry_sent?: boolean;
  extended_count?: number;
  last_extended_at?: string | null;
  resolved_at?: string | null;
  resolution_notes?: string | null;
  created_at: string;
  updated_at: string;
  user_name?: string;
  user_phone?: string | null;
  user_email?: string | null;
  organization_name?: string | null;
}

export async function getBookingById(db: DbClient, bookingId: string) {
  const bRes = await db.query<BookingRecord>(
    `SELECT b.*, u.full_name AS user_name, u.phone AS user_phone, u.email AS user_email, u.organization_name
     FROM bookings b
     JOIN users u ON u.id = b.user_id
     WHERE b.id = $1`,
    [bookingId]
  );
  if (bRes.rowCount === 0) {
    throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
  }
  const booking = bRes.rows[0];

  const seatsRes = await db.query<{ id: number; seat_code: string; row_label: string; col_number: number; zone: string }>(
    `SELECT s.id, s.seat_code, s.row_label, s.col_number, s.zone
     FROM booking_seats bs
     JOIN seats s ON s.id = bs.seat_id
     WHERE bs.booking_id = $1
     ORDER BY s.id ASC`,
    [bookingId]
  );

  const foodRes = await db.query<Record<string, unknown>>(
    `SELECT fo.*, json_agg(
       json_build_object(
         'foodItemId', foi.food_item_id,
         'name', fi.name,
         'quantity', foi.quantity,
         'unitPriceInr', foi.unit_price_inr,
         'lineTotalInr', foi.line_total_inr
       )
     ) AS items
     FROM food_orders fo
     JOIN food_order_items foi ON foi.food_order_id = fo.id
     JOIN food_items fi ON fi.id = foi.food_item_id
     WHERE fo.booking_id = $1
     GROUP BY fo.id`,
    [bookingId]
  );

  const payRes = await db.query<Record<string, unknown>>(
    `SELECT * FROM payments WHERE booking_id = $1 ORDER BY created_at DESC`,
    [bookingId]
  );

  const serviceRes = await db.query<Record<string, unknown>>(
    `SELECT so.*, json_agg(
       json_build_object(
         'serviceItemId', soi.service_item_id,
         'name', si.name,
         'category', si.category,
         'unitLabel', si.unit_label,
         'quantity', soi.quantity,
         'unitPriceInr', soi.unit_price_inr,
         'lineTotalInr', soi.line_total_inr
       )
     ) AS items
     FROM service_orders so
     JOIN service_order_items soi ON soi.service_order_id = so.id
     JOIN service_items si ON si.id = soi.service_item_id
     WHERE so.booking_id = $1
     GROUP BY so.id`,
    [bookingId]
  );

  const evRes = await db.query<Record<string, unknown>>(
    `SELECT * FROM event_details WHERE booking_id = $1`,
    [bookingId]
  );

  return {
    ...booking,
    seats: seatsRes.rows,
    foodOrders: foodRes.rows,
    serviceOrders: serviceRes.rows,
    payments: payRes.rows,
    eventDetails: evRes.rows[0] ?? null,
  };
}

export async function listUserBookings(db: DbClient, userId: string) {
  await expireStaleHolds(db);
  const res = await db.query<{ id: string }>(
    `SELECT id FROM bookings WHERE user_id = $1 ORDER BY created_at DESC`,
    [userId]
  );
  const items = [];
  for (const row of res.rows) {
    items.push(await getBookingById(db, row.id));
  }
  return items;
}

export async function cancelBooking(
  db: DbAdapter,
  params: { bookingId: string; actorUserId: string; isAdmin: boolean; reason?: string }
) {
  return db.withTransaction(async (tx) => {
    const bRes = await tx.query<{
      id: string;
      booking_code: string;
      user_id: string;
      start_at: string;
      status: string;
      payment_status: string;
      total_price_inr: number;
    }>(`SELECT id, booking_code, user_id, start_at, status, payment_status, total_price_inr FROM bookings WHERE id = $1`, [
      params.bookingId,
    ]);

    if (bRes.rowCount === 0) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    }
    const booking = bRes.rows[0];
    if (!params.isAdmin && booking.user_id !== params.actorUserId) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot cancel another user’s booking');
    }
    if (booking.status === 'cancelled' || booking.status === 'rejected' || booking.status === 'expired') {
      throw new AppError(400, 'ALREADY_INACTIVE', `Booking is already ${booking.status}`);
    }

    const settings = await getSystemSettings(tx);
    const hoursUntilStart = (new Date(booking.start_at).getTime() - Date.now()) / 3600000;
    let refundAmount = 0;
    let newPaymentStatus = booking.payment_status;

    if (booking.payment_status === 'paid' || booking.payment_status === 'deposit_paid') {
      if (params.isAdmin || hoursUntilStart >= settings.cancellation_cutoff_hours) {
        refundAmount = booking.total_price_inr;
        newPaymentStatus = 'refunded';
      } else {
        // Late cancellation within cutoff: 50% refund policy
        refundAmount = Math.floor(booking.total_price_inr * 0.5);
        newPaymentStatus = 'partially_refunded';
      }
    }

    // Release any pending food order stock
    const foodItemsToRestore = await tx.query<{ food_item_id: string; quantity: number }>(
      `SELECT foi.food_item_id, foi.quantity
       FROM food_orders fo
       JOIN food_order_items foi ON foi.food_order_id = fo.id
       WHERE fo.booking_id = $1 AND fo.status <> 'cancelled'`,
      [booking.id]
    );
    for (const fi of foodItemsToRestore.rows) {
      await tx.query(
        `UPDATE food_items SET daily_remaining = LEAST(daily_quota, daily_remaining + $1) WHERE id = $2`,
        [fi.quantity, fi.food_item_id]
      );
    }
    await tx.query(`UPDATE food_orders SET status = 'cancelled' WHERE booking_id = $1`, [booking.id]);
    await tx.query(`UPDATE service_orders SET status = 'cancelled' WHERE booking_id = $1`, [booking.id]);

    await tx.query(
      `UPDATE bookings
       SET status = 'cancelled',
           booking_status = 'cancelled',
           payment_status = $1,
           refund_amount_inr = $2,
           cancellation_reason = $3,
           updated_at = NOW()
       WHERE id = $4`,
      [newPaymentStatus, refundAmount, params.reason ?? 'Cancelled by user', booking.id]
    );

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      entityType: 'booking',
      entityId: booking.id,
      action: 'booking_cancelled',
      previousState: { status: booking.status, paymentStatus: booking.payment_status },
      newState: { status: 'cancelled', paymentStatus: newPaymentStatus, refundAmount },
      notes: params.reason,
    });

    const reasonNote = params.isAdmin && params.reason ? ` Reason: ${params.reason}` : '';
    await createNotification(tx, {
      userId: booking.user_id,
      bookingId: booking.id,
      title: `Booking Cancelled: ${booking.booking_code}`,
      message:
        refundAmount > 0
          ? `Your booking has been cancelled and seats released. Refund of ₹${refundAmount} initiated.${reasonNote}`
          : `Your booking has been cancelled and seats released.${reasonNote}`,
    });

    if (!params.isAdmin) {
      await notifyAdmins(tx, {
        bookingId: booking.id,
        title: `Booking Cancelled: ${booking.booking_code}`,
        message: `Customer cancelled their booking.${params.reason ? ` Reason: ${params.reason}` : ''}`,
      });
    }

    return getBookingById(tx, booking.id);
  });
}
