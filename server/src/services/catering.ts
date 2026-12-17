import { v4 as uuidv4 } from 'uuid';
import { DbAdapter, DbClient } from '../db/client.js';
import { AppError } from '../utils/errors.js';
import { createNotification, writeAuditLog } from './audit.js';

export async function listFoodMenu(db: DbClient, includeUnavailable = false) {
  const res = await db.query<Record<string, unknown>>(
    `SELECT * FROM food_items
     WHERE COALESCE(is_deleted, FALSE) = FALSE
     ${includeUnavailable ? '' : 'AND is_available = TRUE'}
     ORDER BY category ASC, name ASC`
  );
  return res.rows;
}

export async function createFoodOrderInTx(
  tx: DbClient,
  params: {
    bookingId: string;
    userId: string;
    servingTime: string;
    items: Array<{ foodItemId: string; quantity: number }>;
    notes?: string;
  }
): Promise<{ orderId: string; totalInr: number }> {
  if (!params.items || params.items.length === 0) {
    throw new AppError(400, 'EMPTY_FOOD_ORDER', 'Select at least one veg lunch or hi-tea item');
  }

  const servingAt = new Date(params.servingTime);
  if (Number.isNaN(servingAt.getTime())) {
    throw new AppError(400, 'INVALID_SERVING_TIME', 'Invalid serving time');
  }

  const orderId = uuidv4();
  let totalInr = 0;

  await tx.query(
    `INSERT INTO food_orders (id, booking_id, user_id, serving_time, status, total_inr, notes)
     VALUES ($1, $2, $3, $4, 'confirmed', 0, $5)`,
    [orderId, params.bookingId, params.userId, servingAt.toISOString(), params.notes ?? null]
  );

  for (const line of params.items) {
    if (line.quantity <= 0) {
      throw new AppError(400, 'INVALID_QUANTITY', 'Food quantity must be at least 1');
    }

    const itemRes = await tx.query<{
      id: string;
      name: string;
      price_inr: number;
      daily_remaining: number;
      is_available: boolean;
    }>(`SELECT id, name, price_inr, daily_remaining, is_available FROM food_items WHERE id = $1`, [
      line.foodItemId,
    ]);

    if (itemRes.rowCount === 0) {
      throw new AppError(404, 'FOOD_ITEM_NOT_FOUND', `Food item ${line.foodItemId} not found`);
    }
    const item = itemRes.rows[0];
    if (!item.is_available) {
      throw new AppError(400, 'FOOD_ITEM_UNAVAILABLE', `${item.name} is currently unavailable`);
    }
    if (item.daily_remaining < line.quantity) {
      throw new AppError(
        409,
        'FOOD_STOCK_EXCEEDED',
        `Only ${item.daily_remaining} serving(s) of ${item.name} remaining today`
      );
    }

    const lineTotal = item.price_inr * line.quantity;
    totalInr += lineTotal;

    await tx.query(`UPDATE food_items SET daily_remaining = daily_remaining - $1 WHERE id = $2`, [
      line.quantity,
      item.id,
    ]);

    await tx.query(
      `INSERT INTO food_order_items (id, food_order_id, food_item_id, quantity, unit_price_inr, line_total_inr)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [uuidv4(), orderId, item.id, line.quantity, item.price_inr, lineTotal]
    );
  }

  await tx.query(`UPDATE food_orders SET total_inr = $1 WHERE id = $2`, [totalInr, orderId]);
  return { orderId, totalInr };
}

export async function addFoodOrderToBooking(
  db: DbAdapter,
  params: {
    bookingId: string;
    userId: string;
    servingTime: string;
    items: Array<{ foodItemId: string; quantity: number }>;
    notes?: string;
  }
) {
  return db.withTransaction(async (tx) => {
    const bRes = await tx.query<{
      id: string;
      booking_code: string;
      user_id: string;
      status: string;
      start_at: string;
      end_at: string;
    }>(`SELECT id, booking_code, user_id, status, start_at, end_at FROM bookings WHERE id = $1`, [
      params.bookingId,
    ]);
    if (bRes.rowCount === 0) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    }
    const booking = bRes.rows[0];
    if (booking.user_id !== params.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only attach food orders to your own bookings');
    }
    if (['cancelled', 'rejected', 'expired'].includes(booking.status)) {
      throw new AppError(400, 'BOOKING_INACTIVE', `Cannot attach food order to a ${booking.status} booking`);
    }

    const { orderId, totalInr } = await createFoodOrderInTx(tx, {
      bookingId: booking.id,
      userId: params.userId,
      servingTime: params.servingTime,
      items: params.items,
      notes: params.notes,
    });

    await tx.query(
      `UPDATE bookings
       SET food_subtotal_inr = food_subtotal_inr + $1,
           total_price_inr = total_price_inr + $1,
           updated_at = NOW()
       WHERE id = $2`,
      [totalInr, booking.id]
    );

    await writeAuditLog(tx, {
      actorUserId: params.userId,
      entityType: 'food_order',
      entityId: orderId,
      action: 'food_order_added',
      newState: { bookingId: booking.id, totalInr },
    });

    await createNotification(tx, {
      userId: params.userId,
      bookingId: booking.id,
      title: `Karnataka Meal Added to ${booking.booking_code}`,
      message: `Veg lunch / hi-tea pre-order (₹${totalInr}) scheduled for your session.`,
    });

    const orderRes = await tx.query<Record<string, unknown>>(
      `SELECT fo.*, b.booking_code
       FROM food_orders fo
       JOIN bookings b ON b.id = fo.booking_id
       WHERE fo.id = $1`,
      [orderId]
    );
    return orderRes.rows[0];
  });
}

export async function listUserFoodOrders(db: DbClient, userId: string) {
  const res = await db.query<Record<string, unknown>>(
    `SELECT fo.*, b.booking_code, b.start_at AS booking_start_at,
       json_agg(
         json_build_object(
           'foodItemId', foi.food_item_id,
           'name', fi.name,
           'quantity', foi.quantity,
           'unitPriceInr', foi.unit_price_inr,
           'lineTotalInr', foi.line_total_inr
         )
       ) AS items
     FROM food_orders fo
     JOIN bookings b ON b.id = fo.booking_id
     JOIN food_order_items foi ON foi.food_order_id = fo.id
     JOIN food_items fi ON fi.id = foi.food_item_id
     WHERE fo.user_id = $1
     GROUP BY fo.id, b.booking_code, b.start_at
     ORDER BY fo.created_at DESC`,
    [userId]
  );
  return res.rows;
}
