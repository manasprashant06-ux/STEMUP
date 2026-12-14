import { v4 as uuidv4 } from 'uuid';
import { DbAdapter, DbClient } from '../db/client.js';
import { AppError } from '../utils/errors.js';
import { createNotification, writeAuditLog } from './audit.js';

export async function listServiceItems(db: DbClient, includeUnavailable = false) {
  const res = await db.query<Record<string, unknown>>(
    `SELECT * FROM service_items
     ${includeUnavailable ? '' : 'WHERE is_available = TRUE'}
     ORDER BY CASE category WHEN 'lighting' THEN 1 WHEN 'seating' THEN 2 WHEN 'decor' THEN 3 WHEN 'audio_visual' THEN 4 ELSE 5 END,
              price_inr ASC, name ASC`
  );
  return res.rows;
}

export async function createServiceOrderInTx(
  tx: DbClient,
  params: {
    bookingId: string;
    userId: string;
    items: Array<{ serviceItemId: string; quantity: number }>;
    notes?: string;
  }
): Promise<{ orderId: string; totalInr: number }> {
  if (!params.items || params.items.length === 0) {
    throw new AppError(400, 'EMPTY_SERVICE_ORDER', 'Select at least one event service add-on (lighting, chairs or flowers)');
  }

  const orderId = uuidv4();
  let totalInr = 0;

  await tx.query(
    `INSERT INTO service_orders (id, booking_id, user_id, status, total_inr, notes)
     VALUES ($1, $2, $3, 'confirmed', 0, $4)`,
    [orderId, params.bookingId, params.userId, params.notes ?? null]
  );

  for (const line of params.items) {
    if (line.quantity <= 0) {
      throw new AppError(400, 'INVALID_QUANTITY', 'Service item quantity must be at least 1');
    }

    const itemRes = await tx.query<{
      id: string;
      name: string;
      price_inr: number;
      unit_label: string;
      max_quantity: number;
      is_available: boolean;
    }>(`SELECT id, name, price_inr, unit_label, max_quantity, is_available FROM service_items WHERE id = $1`, [
      line.serviceItemId,
    ]);

    if (itemRes.rowCount === 0) {
      throw new AppError(404, 'SERVICE_ITEM_NOT_FOUND', `Service item ${line.serviceItemId} not found`);
    }
    const item = itemRes.rows[0];
    if (!item.is_available) {
      throw new AppError(400, 'SERVICE_ITEM_UNAVAILABLE', `${item.name} is currently unavailable`);
    }
    if (line.quantity > item.max_quantity) {
      throw new AppError(
        400,
        'SERVICE_MAX_EXCEEDED',
        `Maximum ${item.max_quantity} unit(s) allowed for ${item.name}`
      );
    }

    let unitPrice = item.price_inr;
    if (item.unit_label === 'per hour') {
      const bTime = await tx.query<{ start_at: string; end_at: string }>(
        `SELECT start_at, end_at FROM bookings WHERE id = $1`,
        [params.bookingId]
      );
      if (bTime.rowCount > 0) {
        const hrs = Math.max(
          1,
          Math.round((new Date(bTime.rows[0].end_at).getTime() - new Date(bTime.rows[0].start_at).getTime()) / 3600000)
        );
        unitPrice = item.price_inr * hrs;
      }
    }

    const lineTotal = unitPrice * line.quantity;
    totalInr += lineTotal;

    await tx.query(
      `INSERT INTO service_order_items (id, service_order_id, service_item_id, quantity, unit_price_inr, line_total_inr)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [uuidv4(), orderId, item.id, line.quantity, unitPrice, lineTotal]
    );
  }

  await tx.query(`UPDATE service_orders SET total_inr = $1 WHERE id = $2`, [totalInr, orderId]);
  return { orderId, totalInr };
}

export async function addServiceOrderToBooking(
  db: DbAdapter,
  params: {
    bookingId: string;
    userId: string;
    items: Array<{ serviceItemId: string; quantity: number }>;
    notes?: string;
  }
) {
  return db.withTransaction(async (tx) => {
    const bRes = await tx.query<{
      id: string;
      booking_code: string;
      user_id: string;
      booking_type: string;
      status: string;
    }>(`SELECT id, booking_code, user_id, booking_type, status FROM bookings WHERE id = $1`, [params.bookingId]);

    if (bRes.rowCount === 0) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    }
    const booking = bRes.rows[0];
    if (booking.user_id !== params.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only attach services to your own bookings');
    }
    if (booking.booking_type === 'individual_seat') {
      throw new AppError(
        400,
        'SHAMIANA_NOT_ALLOWED_FOR_SEAT',
        'Lighting, special chairs, flowers and the smart board are only available for Room and Event bookings. Individual seat bookings support veg lunch and hi-tea add-ons only.'
      );
    }
    if (['cancelled', 'rejected', 'expired'].includes(booking.status)) {
      throw new AppError(400, 'BOOKING_INACTIVE', `Cannot attach services to a ${booking.status} booking`);
    }

    const { orderId, totalInr } = await createServiceOrderInTx(tx, {
      bookingId: booking.id,
      userId: params.userId,
      items: params.items,
      notes: params.notes,
    });

    await tx.query(
      `UPDATE bookings
       SET services_subtotal_inr = services_subtotal_inr + $1,
           total_price_inr = total_price_inr + $1,
           updated_at = NOW()
       WHERE id = $2`,
      [totalInr, booking.id]
    );

    await writeAuditLog(tx, {
      actorUserId: params.userId,
      entityType: 'service_order',
      entityId: orderId,
      action: 'service_order_added',
      newState: { bookingId: booking.id, totalInr },
    });

    await createNotification(tx, {
      userId: params.userId,
      bookingId: booking.id,
      title: `Event Services Added to ${booking.booking_code}`,
      message: `Event add-ons (₹${totalInr}) attached to your room booking.`,
    });

    const orderRes = await tx.query<Record<string, unknown>>(
      `SELECT so.*, b.booking_code
       FROM service_orders so
       JOIN bookings b ON b.id = so.booking_id
       WHERE so.id = $1`,
      [orderId]
    );
    return orderRes.rows[0];
  });
}
