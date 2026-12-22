import { v4 as uuidv4 } from 'uuid';
import { DbAdapter, DbClient } from '../db/client.js';
import { AppError } from '../utils/errors.js';
import { enumerateRecurringDates, parseIstDateTime } from '../utils/time.js';
import { createNotification, notifyAdmins, writeAuditLog } from './audit.js';
import {
  assertSeatsAvailableInTx,
  expireStaleHolds,
  getRoomAvailability,
  getSystemSettings,
  validateWindowAgainstRoomRules,
} from './availability.js';
import { generateBookingCode, getBookingById } from './booking.js';
import { createFoodOrderInTx } from './catering.js';
import { createServiceOrderInTx } from './services.js';

export interface InstitutionalConflictCheckInput {
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  daysOfWeek: number[]; // e.g. [1,3,5] for Mon/Wed/Fri
  seatCount: number;
  isFullRoom: boolean;
  seatIds?: number[];
}

export async function checkInstitutionalConflicts(
  db: DbClient,
  input: InstitutionalConflictCheckInput
) {
  await expireStaleHolds(db);
  const dates = enumerateRecurringDates(input.startDate, input.endDate, input.daysOfWeek);
  if (dates.length === 0) {
    throw new AppError(400, 'NO_MATCHING_DATES', 'No calendar dates match the selected recurrence days');
  }

  const settings = await getSystemSettings(db);
  const results: Array<{
    date: string;
    startAt: string;
    endAt: string;
    available: boolean;
    availableSeats: number;
    conflictReason: string | null;
  }> = [];

  for (const dateStr of dates) {
    const startAt = parseIstDateTime(dateStr, input.startTime);
    const endAt = parseIstDateTime(dateStr, input.endTime);
    const bookingType = input.isFullRoom ? 'institutional_full_room' : 'institutional_bulk';

    try {
      await validateWindowAgainstRoomRules(db, startAt, endAt, bookingType, settings);
      const avail = await getRoomAvailability(db, startAt, endAt);
      if (avail.blackouts.length > 0) {
        results.push({
          date: dateStr,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          available: false,
          availableSeats: 0,
          conflictReason: `Admin blackout: ${avail.blackouts[0].title}`,
        });
      } else if (input.isFullRoom && avail.occupiedCount > 0) {
        results.push({
          date: dateStr,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          available: false,
          availableSeats: avail.availableCount,
          conflictReason: `${avail.occupiedCount} seat(s) already occupied`,
        });
      } else if (!input.isFullRoom && avail.availableCount < input.seatCount) {
        results.push({
          date: dateStr,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          available: false,
          availableSeats: avail.availableCount,
          conflictReason: `Only ${avail.availableCount} of ${input.seatCount} requested seats available`,
        });
      } else {
        results.push({
          date: dateStr,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          available: true,
          availableSeats: avail.availableCount,
          conflictReason: null,
        });
      }
    } catch (err: unknown) {
      results.push({
        date: dateStr,
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        available: false,
        availableSeats: 0,
        conflictReason: err instanceof Error ? err.message : 'Rule violation',
      });
    }
  }

  return {
    totalOccurrences: results.length,
    availableOccurrences: results.filter((r) => r.available).length,
    conflictingOccurrences: results.filter((r) => !r.available).length,
    occurrences: results,
  };
}

export async function createInstitutionalRequest(
  db: DbAdapter,
  params: {
    userId: string;
    organizationName: string;
    title: string;
    startDate: string;
    endDate: string;
    startTime: string;
    endTime: string;
    daysOfWeek: number[];
    seatCount: number;
    isFullRoom: boolean;
    seatIds?: number[];
    notes?: string;
    skipConflictingDates?: boolean;
    foodOrder?: {
      servingTime: string;
      notes?: string;
      items: Array<{ foodItemId: string; quantity: number }>;
    };
    shamianaOrder?: {
      notes?: string;
      items: Array<{ serviceItemId: string; quantity: number }>;
    };
  }
) {
  const effectiveSeatCount = params.isFullRoom ? 48 : params.seatCount;
  if (effectiveSeatCount < 1 || effectiveSeatCount > 48) {
    throw new AppError(400, 'INVALID_SEAT_COUNT', 'Seat count must be between 1 and 48');
  }

  return db.withTransaction(async (tx) => {
    await expireStaleHolds(tx);
    const settings = await getSystemSettings(tx);
    const conflictReport = await checkInstitutionalConflicts(tx, {
      startDate: params.startDate,
      endDate: params.endDate,
      startTime: params.startTime,
      endTime: params.endTime,
      daysOfWeek: params.daysOfWeek,
      seatCount: effectiveSeatCount,
      isFullRoom: params.isFullRoom,
      seatIds: params.seatIds,
    });

    const targetOccurrences = params.skipConflictingDates
      ? conflictReport.occurrences.filter((o) => o.available)
      : conflictReport.occurrences;

    if (!params.skipConflictingDates && conflictReport.conflictingOccurrences > 0) {
      const firstConflict = conflictReport.occurrences.find((o) => !o.available);
      throw new AppError(
        409,
        'RECURRING_CONFLICT',
        `Conflict on ${firstConflict?.date}: ${firstConflict?.conflictReason}`,
        conflictReport
      );
    }

    if (targetOccurrences.length === 0) {
      throw new AppError(409, 'NO_AVAILABLE_OCCURRENCES', 'All requested dates have conflicts', conflictReport);
    }

    // Load base institutional pricing
    const pricingRes = await tx.query<{ duration_type: string; price_inr: number }>(
      `SELECT duration_type, price_inr FROM pricing_rules WHERE booking_category = 'institutional' AND is_active = TRUE`
    );
    const priceMap = new Map(pricingRes.rows.map((r) => [r.duration_type, r.price_inr]));
    const seatHourPrice = priceMap.get('seat_hour') ?? 75;
    const fullRoomHourPrice = priceMap.get('full_room_hour') ?? 2900;

    const bookingType = params.isFullRoom ? 'institutional_full_room' : 'institutional_bulk';
    const isSeries = targetOccurrences.length > 1 || params.startDate !== params.endDate;
    const seriesId = isSeries ? uuidv4() : null;

    let seriesTotalInr = 0;
    const createdBookings = [];

    if (seriesId) {
      await tx.query(
        `INSERT INTO recurring_series (
          id, user_id, organization_name, title, booking_type, seat_count,
          days_of_week, start_date, end_date, start_time, end_time, status, quoted_total_inr, notes
        ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, 'pending_approval', 0, $12)`,
        [
          seriesId,
          params.userId,
          params.organizationName,
          params.title,
          bookingType,
          effectiveSeatCount,
          JSON.stringify(params.daysOfWeek),
          params.startDate,
          params.endDate,
          params.startTime,
          params.endTime,
          params.notes ?? null,
        ]
      );
    }

    for (const occ of targetOccurrences) {
      const startAt = new Date(occ.startAt);
      const endAt = new Date(occ.endAt);
      const hours = Math.max(1, (endAt.getTime() - startAt.getTime()) / 3600000);
      const estimatedPrice = params.isFullRoom
        ? Math.round(fullRoomHourPrice * hours)
        : Math.round(seatHourPrice * effectiveSeatCount * hours);
      seriesTotalInr += estimatedPrice;

      // Verify seats availability (and hold if policy dictates)
      await assertSeatsAvailableInTx(tx, {
        startAt,
        endAt,
        seatIds: params.isFullRoom ? undefined : params.seatIds,
        seatCount: effectiveSeatCount,
        isFullRoom: params.isFullRoom,
      });

      const bookingId = uuidv4();
      const bookingCode = generateBookingCode();
      await tx.query(
        `INSERT INTO bookings (
          id, booking_code, user_id, room_id, series_id, booking_type, is_full_room, seat_count,
          start_at, end_at, buffer_minutes, status, approval_status, payment_status,
          room_subtotal_inr, total_price_inr, purpose, qr_pass_code, custom_requirements
        ) VALUES (
          $1, $2, $3, 1, $4, $5, $6, $7,
          $8, $9, $10, 'pending_approval', 'pending', 'unpaid',
          $11, $11, $12, $13, $14
        )`,
        [
          bookingId,
          bookingCode,
          params.userId,
          seriesId,
          bookingType,
          params.isFullRoom,
          effectiveSeatCount,
          startAt.toISOString(),
          endAt.toISOString(),
          settings.buffer_minutes,
          estimatedPrice,
          `${params.organizationName}: ${params.title}`,
          `PASS-${bookingCode}`,
          params.notes ?? null,
        ]
      );

      // If hold_pending_approval is enabled, lock seats immediately; otherwise seats are assigned & locked at approval
      if (settings.hold_pending_approval) {
        const seatIds = await assertSeatsAvailableInTx(tx, {
          startAt,
          endAt,
          seatIds: params.isFullRoom ? undefined : params.seatIds,
          seatCount: effectiveSeatCount,
          isFullRoom: params.isFullRoom,
          excludeBookingId: bookingId,
        });
        for (const sid of seatIds) {
          await tx.query(`INSERT INTO booking_seats (booking_id, seat_id) VALUES ($1, $2)`, [bookingId, sid]);
        }
      }

      let foodSubtotalInr = 0;
      if (params.foodOrder && params.foodOrder.items.length > 0) {
        const order = await createFoodOrderInTx(tx, {
          bookingId,
          userId: params.userId,
          servingTime: parseIstDateTime(occ.date, params.foodOrder.servingTime).toISOString(),
          items: params.foodOrder.items,
          notes: params.foodOrder.notes,
        });
        foodSubtotalInr = order.totalInr;
      }

      let servicesSubtotalInr = 0;
      if (params.shamianaOrder && params.shamianaOrder.items.length > 0) {
        const svcOrder = await createServiceOrderInTx(tx, {
          bookingId,
          userId: params.userId,
          items: params.shamianaOrder.items,
          notes: params.shamianaOrder.notes,
        });
        servicesSubtotalInr = svcOrder.totalInr;
      }

      if (foodSubtotalInr > 0 || servicesSubtotalInr > 0) {
        const occTotal = estimatedPrice + foodSubtotalInr + servicesSubtotalInr;
        seriesTotalInr += foodSubtotalInr + servicesSubtotalInr;
        await tx.query(
          `UPDATE bookings
           SET food_subtotal_inr = $1,
               services_subtotal_inr = $2,
               total_price_inr = $3,
               updated_at = NOW()
           WHERE id = $4`,
          [foodSubtotalInr, servicesSubtotalInr, occTotal, bookingId]
        );
      }

      createdBookings.push(await getBookingById(tx, bookingId));
    }

    if (seriesId) {
      await tx.query(`UPDATE recurring_series SET quoted_total_inr = $1 WHERE id = $2`, [seriesTotalInr, seriesId]);
    }

    await writeAuditLog(tx, {
      actorUserId: params.userId,
      entityType: seriesId ? 'recurring_series' : 'booking',
      entityId: seriesId ?? String(createdBookings[0]?.id ?? ''),
      action: 'institutional_request_submitted',
      newState: {
        organizationName: params.organizationName,
        occurrences: createdBookings.length,
        seatCount: effectiveSeatCount,
        isFullRoom: params.isFullRoom,
      },
    });

    await createNotification(tx, {
      userId: params.userId,
      bookingId: String(createdBookings[0]?.id ?? ''),
      title: `Institutional Request Submitted (${createdBookings.length} session${createdBookings.length > 1 ? 's' : ''})`,
      message: `Your request for "${params.title}" is pending admin review and custom quotation.`,
    });

    await notifyAdmins(tx, {
      bookingId: String(createdBookings[0]?.id ?? ''),
      title: `New Classroom / Room Request`,
      message: `${params.organizationName}: "${params.title}" (${createdBookings.length} session${createdBookings.length > 1 ? 's' : ''}) awaiting review.`,
    });

    return {
      seriesId,
      occurrencesCount: createdBookings.length,
      estimatedTotalInr: seriesTotalInr,
      bookings: createdBookings,
    };
  });
}

export async function approveBookingRequest(
  db: DbAdapter,
  params: {
    bookingId: string;
    adminUserId: string;
    quotedPriceInr?: number;
    quoteReason?: string;
    depositRequiredInr?: number;
    adminNotes?: string;
    seatIds?: number[];
  }
) {
  return db.withTransaction(async (tx) => {
    await expireStaleHolds(tx);
    const settings = await getSystemSettings(tx);
    const bRes = await tx.query<{
      id: string;
      booking_code: string;
      user_id: string;
      booking_type: string;
      is_full_room: boolean;
      seat_count: number;
      start_at: string;
      end_at: string;
      status: string;
      room_subtotal_inr: number;
      food_subtotal_inr: number;
      services_subtotal_inr: number;
      total_price_inr: number;
      original_room_subtotal_inr: number | null;
    }>(
      `SELECT id, booking_code, user_id, booking_type, is_full_room, seat_count, start_at, end_at, status,
              room_subtotal_inr, food_subtotal_inr, services_subtotal_inr, total_price_inr, original_room_subtotal_inr
       FROM bookings WHERE id = $1`,
      [params.bookingId]
    );

    if (bRes.rowCount === 0) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    }
    const booking = bRes.rows[0];
    if (!['requested', 'pending_approval', 'approved'].includes(booking.status)) {
      throw new AppError(400, 'INVALID_APPROVAL_STATE', `Cannot approve booking in status ${booking.status}`);
    }

    const startAt = new Date(booking.start_at);
    const endAt = new Date(booking.end_at);

    // Check if this booking is an online hackathon (does not occupy physical room seats)
    const hackRes = await tx.query<{ mode: string }>(
      `SELECT mode FROM hackathon_details WHERE booking_id = $1`,
      [booking.id]
    );
    const isOnlineHackathon = hackRes.rowCount > 0 && hackRes.rows[0].mode === 'online';

    // Clear any previously provisional seats and re-lock atomically (unless online hackathon)
    await tx.query(`DELETE FROM booking_seats WHERE booking_id = $1`, [booking.id]);
    let assignedSeatIds: number[] = [];
    if (!isOnlineHackathon) {
      assignedSeatIds = await assertSeatsAvailableInTx(tx, {
        startAt,
        endAt,
        seatIds: params.seatIds,
        seatCount: booking.seat_count,
        isFullRoom: booking.is_full_room || booking.booking_type === 'weekend_event',
        excludeBookingId: booking.id,
      });

      for (const sid of assignedSeatIds) {
        await tx.query(`INSERT INTO booking_seats (booking_id, seat_id) VALUES ($1, $2)`, [booking.id, sid]);
      }
    }

    const newRoomPrice = params.quotedPriceInr ?? booking.room_subtotal_inr;
    const newTotal = newRoomPrice + booking.food_subtotal_inr + (booking.services_subtotal_inr ?? 0);
    const deposit = newTotal === 0 ? 0 : (params.depositRequiredInr ?? 0);
    const cleanQuoteReason = params.quoteReason?.trim() || null;
    const quoteChanged = newRoomPrice !== booking.room_subtotal_inr;
    const nextStatus = newTotal === 0 ? 'confirmed' : 'awaiting_payment';
    const nextPaymentStatus = newTotal === 0 ? 'paid' : 'unpaid';
    // Give institutional / event bookings 24 hours (or configured) once approved to pay
    const holdExpiresAt =
      newTotal === 0
        ? null
        : new Date(Date.now() + Math.max(settings.hold_expiry_minutes, 60 * 24) * 60 * 1000).toISOString();

    await tx.query(
      `UPDATE bookings
       SET status = $8,
           payment_status = CASE WHEN $8 = 'confirmed' THEN $9 ELSE payment_status END,
           approval_status = 'approved',
           original_room_subtotal_inr = CASE
             WHEN $7::boolean THEN COALESCE(original_room_subtotal_inr, room_subtotal_inr)
             ELSE original_room_subtotal_inr
           END,
           original_total_price_inr = CASE
             WHEN $7::boolean THEN COALESCE(original_total_price_inr, total_price_inr)
             ELSE original_total_price_inr
           END,
           room_subtotal_inr = $1,
           total_price_inr = $2,
           deposit_required_inr = $3,
           hold_expires_at = $4,
           admin_notes = COALESCE($5, admin_notes),
           quote_reason = COALESCE($6, quote_reason),
           updated_at = NOW()
       WHERE id = $10`,
      [
        newRoomPrice,
        newTotal,
        deposit,
        holdExpiresAt,
        params.adminNotes ?? null,
        cleanQuoteReason,
        quoteChanged,
        nextStatus,
        nextPaymentStatus,
        booking.id,
      ]
    );

    await writeAuditLog(tx, {
      actorUserId: params.adminUserId,
      entityType: 'booking',
      entityId: booking.id,
      action: 'booking_approved',
      previousState: { status: booking.status, roomSubtotalInr: booking.room_subtotal_inr },
      newState: {
        status: nextStatus,
        quotedPriceInr: newRoomPrice,
        quoteReason: cleanQuoteReason,
        depositRequiredInr: deposit,
        assignedSeatsCount: assignedSeatIds.length,
      },
      notes: cleanQuoteReason ?? params.adminNotes,
    });

    await createNotification(tx, {
      userId: booking.user_id,
      bookingId: booking.id,
      title: newTotal === 0 ? `Approved & Confirmed: ${booking.booking_code}` : `Approved: ${booking.booking_code} — Complete Payment`,
      message:
        newTotal === 0
          ? `Your request has been approved and confirmed (no fee due).`
          : cleanQuoteReason
            ? `Your request has been approved at ₹${newTotal} (Quote note: ${cleanQuoteReason}). Complete payment to confirm.`
            : `Your request has been approved at ₹${newTotal}. Complete payment to confirm your seats.`,
    });

    return getBookingById(tx, booking.id);
  });
}

export async function rejectBookingRequest(
  db: DbAdapter,
  params: { bookingId: string; adminUserId: string; reason: string }
) {
  return db.withTransaction(async (tx) => {
    const bRes = await tx.query<{ id: string; booking_code: string; user_id: string; status: string }>(
      `SELECT id, booking_code, user_id, status FROM bookings WHERE id = $1`,
      [params.bookingId]
    );
    if (bRes.rowCount === 0) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    }
    const booking = bRes.rows[0];
    await tx.query(`DELETE FROM booking_seats WHERE booking_id = $1`, [booking.id]);
    await tx.query(
      `UPDATE bookings
       SET status = 'rejected',
           booking_status = 'cancelled',
           approval_status = 'rejected',
           admin_notes = $1,
           updated_at = NOW()
       WHERE id = $2`,
      [params.reason, booking.id]
    );

    await writeAuditLog(tx, {
      actorUserId: params.adminUserId,
      entityType: 'booking',
      entityId: booking.id,
      action: 'booking_rejected',
      previousState: { status: booking.status },
      newState: { status: 'rejected', reason: params.reason },
      notes: params.reason,
    });

    await createNotification(tx, {
      userId: booking.user_id,
      bookingId: booking.id,
      title: `Request Declined: ${booking.booking_code}`,
      message: `Reason: ${params.reason}`,
    });

    return getBookingById(tx, booking.id);
  });
}
