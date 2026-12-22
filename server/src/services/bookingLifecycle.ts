import { DbAdapter, DbClient } from '../db/client.js';
import { AppError } from '../utils/errors.js';
import { getIstDateParts, timeStringToMinutes } from '../utils/time.js';
import { createNotification, notifyAdmins, writeAuditLog } from './audit.js';
import {
  assertSeatsAvailableInTx,
  calculateIndividualSeatPrice,
  getSystemSettings,
} from './availability.js';
import { getBookingById } from './booking.js';

export interface LifecycleSweepResult {
  reminded10: number;
  reminded5: number;
  markedOverdue: number;
  markedNoShow: number;
}

interface BookingRowForLifecycle {
  id: string;
  booking_code: string;
  user_id: string;
  booking_type: string;
  is_full_room: boolean;
  seat_count: number;
  start_at: string;
  end_at: string;
  status: string;
  booking_status: string;
  check_in_time: string | null;
  check_out_time: string | null;
  room_subtotal_inr: number;
  total_price_inr: number;
  reminder_10_sent: boolean;
  reminder_5_sent: boolean;
  reminder_expiry_sent: boolean;
  extended_count: number;
}

/**
 * Checks in a user to their confirmed booking.
 * - Strictly enforces ownership (unless admin).
 * - Enforces check-in window: [start_at - check_in_window_before_minutes, end_at).
 * - Prevents duplicate check-ins.
 * - Never extends end_at for late check-ins.
 */
export async function checkInBooking(
  db: DbAdapter,
  params: { bookingId: string; actorUserId: string; isAdmin: boolean; now?: Date }
) {
  const now = params.now ?? new Date();
  return db.withTransaction(async (tx) => {
    const res = await tx.query<BookingRowForLifecycle>(
      `SELECT id, booking_code, user_id, booking_type, is_full_room, seat_count,
              start_at, end_at, status, booking_status, check_in_time, check_out_time,
              room_subtotal_inr, total_price_inr, reminder_10_sent, reminder_5_sent,
              reminder_expiry_sent, extended_count
       FROM bookings WHERE id = $1 FOR UPDATE`,
      [params.bookingId]
    );

    if (res.rowCount === 0) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    }
    const b = res.rows[0];

    if (!params.isAdmin && b.user_id !== params.actorUserId) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot check in to another user’s booking');
    }
    if (b.check_in_time || b.booking_status === 'active') {
      throw new AppError(409, 'ALREADY_CHECKED_IN', 'You have already checked in to this booking');
    }
    if (b.check_out_time || b.booking_status === 'completed' || b.status === 'completed') {
      throw new AppError(400, 'BOOKING_COMPLETED', 'This booking has already been completed');
    }
    if (b.status !== 'confirmed') {
      throw new AppError(
        400,
        'BOOKING_NOT_CONFIRMED',
        `Only confirmed bookings can be checked in (current status: ${b.status})`
      );
    }
    if (b.booking_status === 'no_show') {
      throw new AppError(
        400,
        'BOOKING_NO_SHOW',
        'This booking was marked as no-show because the check-in grace period expired'
      );
    }
    if (b.booking_status === 'cancelled') {
      throw new AppError(400, 'BOOKING_CANCELLED', 'This booking is cancelled');
    }

    const settings = await getSystemSettings(tx);
    const startMs = new Date(b.start_at).getTime();
    const endMs = new Date(b.end_at).getTime();
    const nowMs = now.getTime();
    const windowOpenMs = startMs - settings.check_in_window_before_minutes * 60_000;

    if (nowMs < windowOpenMs) {
      throw new AppError(
        400,
        'CHECK_IN_WINDOW_NOT_OPEN',
        `Check-in opens ${settings.check_in_window_before_minutes} minutes before your scheduled start time`
      );
    }
    if (nowMs >= endMs) {
      throw new AppError(400, 'BOOKING_ENDED', 'This booking has already ended and cannot be checked in');
    }

    // Late check-ins retain original end_at. Pre-mark reminder flags if already inside threshold
    // so an immediate double-notification burst doesn't happen awkwardly unless applicable.
    const remainingMin = (endMs - nowMs) / 60_000;
    const preMark10 = remainingMin <= 5;

    await tx.query(
      `UPDATE bookings
       SET check_in_time = $1,
           booking_status = 'active',
           reminder_10_sent = CASE WHEN $2 THEN TRUE ELSE reminder_10_sent END,
           updated_at = NOW()
       WHERE id = $3`,
      [now.toISOString(), preMark10, b.id]
    );

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      entityType: 'booking',
      entityId: b.id,
      action: 'booking_checked_in',
      previousState: { bookingStatus: b.booking_status, checkInTime: b.check_in_time },
      newState: { bookingStatus: 'active', checkInTime: now.toISOString(), endAt: b.end_at },
    });

    await createNotification(tx, {
      userId: b.user_id,
      bookingId: b.id,
      title: `Checked in: ${b.booking_code}`,
      message: `Your session is now Active. Timer counts down to your scheduled end time.`,
    });

    const updated = await getBookingById(tx, b.id);
    return { ...updated, serverNow: new Date().toISOString() };
  });
}

/**
 * Checks out a user from an active or overdue booking.
 * Records actual check-out timestamp, actual usage minutes, and marks status = 'completed'
 * which automatically fires the existing seat-release trigger.
 */
export async function checkOutBooking(
  db: DbAdapter,
  params: { bookingId: string; actorUserId: string; isAdmin: boolean; now?: Date; resolutionNotes?: string }
) {
  const now = params.now ?? new Date();
  return db.withTransaction(async (tx) => {
    const res = await tx.query<BookingRowForLifecycle>(
      `SELECT id, booking_code, user_id, booking_type, is_full_room, seat_count,
              start_at, end_at, status, booking_status, check_in_time, check_out_time,
              room_subtotal_inr, total_price_inr, reminder_10_sent, reminder_5_sent,
              reminder_expiry_sent, extended_count
       FROM bookings WHERE id = $1 FOR UPDATE`,
      [params.bookingId]
    );

    if (res.rowCount === 0) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    }
    const b = res.rows[0];

    if (!params.isAdmin && b.user_id !== params.actorUserId) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot check out of another user’s booking');
    }
    if (b.check_out_time || b.booking_status === 'completed') {
      throw new AppError(409, 'ALREADY_CHECKED_OUT', 'This booking has already been checked out');
    }
    if (!b.check_in_time && b.booking_status !== 'overdue') {
      throw new AppError(400, 'NOT_CHECKED_IN', 'You must check in before checking out');
    }

    const checkInMs = b.check_in_time ? new Date(b.check_in_time).getTime() : new Date(b.start_at).getTime();
    const usageMinutes = Math.max(0, Math.round((now.getTime() - checkInMs) / 60_000));
    const isEarly = now.getTime() < new Date(b.end_at).getTime();

    await tx.query(
      `UPDATE bookings
       SET check_out_time = $1,
           actual_usage_minutes = $2,
           booking_status = 'completed',
           status = 'completed',
           resolved_by = CASE WHEN $3 THEN $4::uuid ELSE resolved_by END,
           resolved_at = CASE WHEN $3 THEN $1 ELSE resolved_at END,
           resolution_notes = COALESCE($5, resolution_notes),
           updated_at = NOW()
       WHERE id = $6`,
      [
        now.toISOString(),
        usageMinutes,
        params.isAdmin && b.booking_status === 'overdue',
        params.actorUserId,
        params.resolutionNotes ?? null,
        b.id,
      ]
    );

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      entityType: 'booking',
      entityId: b.id,
      action: isEarly ? 'booking_checked_out_early' : 'booking_checked_out',
      previousState: { status: b.status, bookingStatus: b.booking_status },
      newState: {
        status: 'completed',
        bookingStatus: 'completed',
        checkOutTime: now.toISOString(),
        actualUsageMinutes: usageMinutes,
        earlyCheckout: isEarly,
      },
      notes: params.resolutionNotes,
    });

    await createNotification(tx, {
      userId: b.user_id,
      bookingId: b.id,
      title: `Checked out: ${b.booking_code}`,
      message: `Session completed. Actual usage recorded: ${usageMinutes} min${isEarly ? ' (early checkout)' : ''}.`,
    });

    const updated = await getBookingById(tx, b.id);
    return { ...updated, serverNow: new Date().toISOString() };
  });
}

/**
 * Extends an existing confirmed / active / overdue booking's end_at timestamp.
 * Re-validates seat availability (excluding this booking) and resets reminder flags
 * so notifications fire at the updated schedule without duplicates or stale triggers.
 */
export async function extendBooking(
  db: DbAdapter,
  params: {
    bookingId: string;
    actorUserId: string;
    isAdmin: boolean;
    additionalMinutes?: number;
    newEndAt?: string;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  return db.withTransaction(async (tx) => {
    const res = await tx.query<BookingRowForLifecycle>(
      `SELECT id, booking_code, user_id, booking_type, is_full_room, seat_count,
              start_at, end_at, status, booking_status, check_in_time, check_out_time,
              room_subtotal_inr, total_price_inr, reminder_10_sent, reminder_5_sent,
              reminder_expiry_sent, extended_count
       FROM bookings WHERE id = $1 FOR UPDATE`,
      [params.bookingId]
    );

    if (res.rowCount === 0) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    }
    const b = res.rows[0];

    if (!params.isAdmin && b.user_id !== params.actorUserId) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot extend another user’s booking');
    }
    if (b.status !== 'confirmed' || b.booking_status === 'completed' || b.booking_status === 'cancelled') {
      throw new AppError(400, 'NOT_EXTENDABLE', `Cannot extend a booking in status ${b.status}/${b.booking_status}`);
    }

    const oldEnd = new Date(b.end_at);
    let targetEnd: Date;
    if (params.newEndAt) {
      targetEnd = new Date(params.newEndAt);
    } else {
      const addMin = Number(params.additionalMinutes ?? 0);
      if (!Number.isFinite(addMin) || addMin < 15 || addMin > 360) {
        throw new AppError(400, 'INVALID_EXTENSION', 'Extension must be between 15 and 360 minutes');
      }
      targetEnd = new Date(oldEnd.getTime() + addMin * 60_000);
    }

    if (Number.isNaN(targetEnd.getTime()) || targetEnd <= oldEnd) {
      throw new AppError(400, 'INVALID_EXTENSION', 'New end time must be after the current scheduled end time');
    }
    if (targetEnd <= now) {
      throw new AppError(400, 'INVALID_EXTENSION', 'New end time must be in the future');
    }

    const settings = await getSystemSettings(tx);
    const totalDurationMin = Math.round((targetEnd.getTime() - new Date(b.start_at).getTime()) / 60_000);
    if (totalDurationMin > Math.max(settings.max_booking_minutes, 1440)) {
      throw new AppError(
        400,
        'MAX_DURATION_VIOLATION',
        `Extended duration (${totalDurationMin} min) exceeds maximum allowed`
      );
    }

    // Check operating hours close time on that IST day
    const startParts = getIstDateParts(new Date(b.start_at));
    const endParts = getIstDateParts(targetEnd);
    if (startParts.dateStr !== endParts.dateStr && b.booking_type !== 'weekend_event') {
      throw new AppError(400, 'MULTI_DAY_NOT_ALLOWED', 'Extended booking must end on the same IST calendar day');
    }
    const ohRes = await tx.query<{ close_time: string; day_name: string }>(
      `SELECT close_time, day_name FROM operating_hours WHERE day_of_week = $1`,
      [endParts.dayOfWeek]
    );
    if (ohRes.rowCount > 0 && endParts.minutesOfDay > timeStringToMinutes(ohRes.rows[0].close_time)) {
      throw new AppError(
        400,
        'OUTSIDE_OPERATING_HOURS',
        `Cannot extend past closing time (${ohRes.rows[0].close_time} IST on ${ohRes.rows[0].day_name})`
      );
    }

    // Check seat availability for the extended window (excluding this booking!)
    const seatsRes = await tx.query<{ seat_id: number }>(
      `SELECT seat_id FROM booking_seats WHERE booking_id = $1`,
      [b.id]
    );
    const seatIds = seatsRes.rows.map((r) => r.seat_id);

    await assertSeatsAvailableInTx(tx, {
      startAt: oldEnd,
      endAt: targetEnd,
      seatIds: b.is_full_room ? undefined : seatIds.length > 0 ? seatIds : undefined,
      seatCount: b.seat_count,
      isFullRoom: b.is_full_room,
      excludeBookingId: b.id,
    });

    // Compute incremental extension charge (reuses existing pricing rules)
    const addedMin = Math.round((targetEnd.getTime() - oldEnd.getTime()) / 60_000);
    let extraInr = 0;
    if (b.booking_type === 'individual_seat') {
      const hourly = await calculateIndividualSeatPrice(tx, 60, '1h');
      extraInr = Math.ceil((addedMin / 60) * hourly.unitSeatPriceInr) * b.seat_count;
    } else if (b.booking_type === 'institutional_bulk') {
      const rule = await tx.query<{ price_inr: number }>(
        `SELECT price_inr FROM pricing_rules WHERE duration_type = 'seat_hour' AND is_active = TRUE`
      );
      extraInr = Math.round((addedMin / 60) * (rule.rows[0]?.price_inr ?? 75) * b.seat_count);
    } else if (b.booking_type === 'institutional_full_room') {
      const rule = await tx.query<{ price_inr: number }>(
        `SELECT price_inr FROM pricing_rules WHERE duration_type = 'full_room_hour' AND is_active = TRUE`
      );
      extraInr = Math.round((addedMin / 60) * (rule.rows[0]?.price_inr ?? 2900));
    }

    // Reset reminder flags accurately based on new remaining time so reminders adjust
    // cleanly without re-sending an outdated alert if still inside a window.
    const newRemainingMin = (targetEnd.getTime() - now.getTime()) / 60_000;
    const resetReminder10 = newRemainingMin > 10 ? false : newRemainingMin <= 5 ? true : b.reminder_10_sent;
    const resetReminder5 = newRemainingMin > 5 ? false : b.reminder_5_sent;
    const nextBookingStatus = b.booking_status === 'overdue' ? 'active' : b.booking_status;

    await tx.query(
      `UPDATE bookings
       SET end_at = $1,
           booking_status = $2,
           reminder_10_sent = $3,
           reminder_5_sent = $4,
           reminder_expiry_sent = FALSE,
           extended_count = COALESCE(extended_count, 0) + 1,
           last_extended_at = $5,
           room_subtotal_inr = room_subtotal_inr + $6,
           total_price_inr = total_price_inr + $6,
           updated_at = NOW()
       WHERE id = $7`,
      [
        targetEnd.toISOString(),
        nextBookingStatus,
        resetReminder10,
        resetReminder5,
        now.toISOString(),
        extraInr,
        b.id,
      ]
    );

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      entityType: 'booking',
      entityId: b.id,
      action: 'booking_extended',
      previousState: { endAt: b.end_at, bookingStatus: b.booking_status },
      newState: {
        endAt: targetEnd.toISOString(),
        addedMinutes: addedMin,
        extraInr,
        bookingStatus: nextBookingStatus,
      },
    });

    await createNotification(tx, {
      userId: b.user_id,
      bookingId: b.id,
      title: `Booking Extended: ${b.booking_code}`,
      message: `Your session has been extended by ${addedMin} minutes. Your timer and reminders have been updated.`,
    });

    await notifyAdmins(tx, {
      bookingId: b.id,
      title: `Booking Extended: ${b.booking_code}`,
      message: `Extended by ${addedMin} min (+₹${extraInr}).`,
    });

    const updated = await getBookingById(tx, b.id);
    return { ...updated, addedMinutes: addedMin, extraInr, serverNow: new Date().toISOString() };
  });
}

/**
 * Returns the authenticated user's currently active or overdue bookings with authoritative server timestamp.
 */
export async function listActiveUserBookings(db: DbClient, userId: string) {
  await sweepBookingLifecycle(db);
  const res = await db.query<{ id: string }>(
    `SELECT id FROM bookings
     WHERE user_id = $1
       AND status = 'confirmed'
       AND booking_status IN ('active', 'overdue')
     ORDER BY end_at ASC`,
    [userId]
  );
  const bookings = [];
  for (const row of res.rows) {
    bookings.push(await getBookingById(db, row.id));
  }
  return { serverNow: new Date().toISOString(), bookings };
}

/**
 * Returns overdue and no-show bookings for admin review and resolution.
 */
export async function listOverdueAndNoShowBookings(db: DbClient) {
  await sweepBookingLifecycle(db);
  const res = await db.query<Record<string, unknown>>(
    `SELECT b.*, u.full_name AS user_name, u.phone AS user_phone, u.email AS user_email, u.organization_name,
            ed.event_name
     FROM bookings b
     JOIN users u ON u.id = b.user_id
     LEFT JOIN event_details ed ON ed.booking_id = b.id
     WHERE b.booking_status IN ('overdue', 'no_show')
       AND b.resolved_at IS NULL
     ORDER BY
       CASE WHEN b.booking_status = 'overdue' THEN 0 ELSE 1 END,
       b.end_at ASC
     LIMIT 100`
  );

  const ids = res.rows.map((r) => String(r.id));
  const seatsByBooking = new Map<string, Array<{ id: number; seat_code: string }>>();
  if (ids.length > 0) {
    const seatsRes = await db.query<{ booking_id: string; id: number; seat_code: string }>(
      `SELECT bs.booking_id, s.id, s.seat_code
       FROM booking_seats bs
       JOIN seats s ON s.id = bs.seat_id
       WHERE bs.booking_id = ANY($1::uuid[])
       ORDER BY s.id ASC`,
      [ids]
    );
    for (const s of seatsRes.rows) {
      const list = seatsByBooking.get(s.booking_id) ?? [];
      list.push({ id: s.id, seat_code: s.seat_code });
      seatsByBooking.set(s.booking_id, list);
    }
  }

  return res.rows.map((r) => ({
    ...r,
    seats: seatsByBooking.get(String(r.id)) ?? [],
  }));
}

/**
 * Admin resolution of an overdue or no-show booking.
 * Only authorized administrators can resolve overdue sessions and release the room/seat.
 */
export async function resolveOverdueBooking(
  db: DbAdapter,
  params: {
    bookingId: string;
    adminUserId: string;
    resolution: 'complete_checkout' | 'release_no_show' | 'keep_active';
    notes?: string;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  return db.withTransaction(async (tx) => {
    const res = await tx.query<BookingRowForLifecycle>(
      `SELECT id, booking_code, user_id, booking_type, is_full_room, seat_count,
              start_at, end_at, status, booking_status, check_in_time, check_out_time,
              room_subtotal_inr, total_price_inr, reminder_10_sent, reminder_5_sent,
              reminder_expiry_sent, extended_count
       FROM bookings WHERE id = $1 FOR UPDATE`,
      [params.bookingId]
    );

    if (res.rowCount === 0) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    }
    const b = res.rows[0];
    if (b.booking_status !== 'overdue' && b.booking_status !== 'no_show') {
      throw new AppError(400, 'NOT_OVERDUE_OR_NO_SHOW', 'Only overdue or no-show bookings can be resolved here');
    }

    if (params.resolution === 'complete_checkout') {
      const checkInMs = b.check_in_time ? new Date(b.check_in_time).getTime() : new Date(b.start_at).getTime();
      const usageMinutes = Math.max(0, Math.round((now.getTime() - checkInMs) / 60_000));
      await tx.query(
        `UPDATE bookings
         SET status = 'completed',
             booking_status = 'completed',
             check_out_time = $1,
             actual_usage_minutes = $2,
             resolved_by = $3,
             resolved_at = $1,
             resolution_notes = $4,
             updated_at = NOW()
         WHERE id = $5`,
        [now.toISOString(), usageMinutes, params.adminUserId, params.notes ?? 'Resolved by admin', b.id]
      );
      await createNotification(tx, {
        userId: b.user_id,
        bookingId: b.id,
        title: `Overdue Session Closed: ${b.booking_code}`,
        message: `Admin closed your overdue session and released the seat/room.${params.notes ? ` Note: ${params.notes}` : ''}`,
      });
    } else if (params.resolution === 'release_no_show') {
      await tx.query(
        `UPDATE bookings
         SET status = 'cancelled',
             booking_status = 'no_show',
             cancellation_reason = $1,
             resolved_by = $2,
             resolved_at = $3,
             resolution_notes = $1,
             updated_at = NOW()
         WHERE id = $4`,
        [params.notes ?? 'No-show released by admin', params.adminUserId, now.toISOString(), b.id]
      );
      await createNotification(tx, {
        userId: b.user_id,
        bookingId: b.id,
        title: `No-Show Released: ${b.booking_code}`,
        message: `Your un-checked-in booking was released by admin.${params.notes ? ` Note: ${params.notes}` : ''}`,
      });
    } else {
      await tx.query(
        `UPDATE bookings
         SET booking_status = 'active',
             resolved_by = NULL,
             resolved_at = NULL,
             resolution_notes = $1,
             updated_at = NOW()
         WHERE id = $2`,
        [params.notes ?? 'Re-opened by admin', b.id]
      );
    }

    await writeAuditLog(tx, {
      actorUserId: params.adminUserId,
      entityType: 'booking',
      entityId: b.id,
      action: `admin_resolved_${params.resolution}`,
      previousState: { status: b.status, bookingStatus: b.booking_status },
      newState: { resolution: params.resolution },
      notes: params.notes,
    });

    return getBookingById(tx, b.id);
  });
}

/**
 * Authoritative background sweep for:
 * - 10-minute remaining reminder (once)
 * - 5-minute remaining reminder (once)
 * - Expiry -> overdue (keeps booking.status = 'confirmed' so seat isn't assumed vacant!)
 * - Missed check-in -> no_show after configured grace period (once)
 */
export async function sweepBookingLifecycle(db: DbClient, nowInput?: Date): Promise<LifecycleSweepResult> {
  const now = nowInput ?? new Date();
  const nowIso = now.toISOString();
  const settings = await getSystemSettings(db);

  // 1) 10-minute warning (atomic claim via reminder_10_sent = FALSE)
  const r10 = await db.query<{ id: string; user_id: string; booking_code: string }>(
    `UPDATE bookings
     SET reminder_10_sent = TRUE, updated_at = NOW()
     WHERE status = 'confirmed'
       AND booking_status = 'active'
       AND reminder_10_sent = FALSE
       AND end_at > $1::timestamptz
       AND end_at <= ($1::timestamptz + INTERVAL '10 minutes')
       AND end_at > ($1::timestamptz + INTERVAL '5 minutes')
     RETURNING id, user_id, booking_code`,
    [nowIso]
  );
  for (const row of r10.rows) {
    await createNotification(db, {
      userId: row.user_id,
      bookingId: row.id,
      title: `10 Minutes Left: ${row.booking_code}`,
      message: 'Your booking ends in 10 minutes.',
    });
  }

  // 2) 5-minute warning (atomic claim via reminder_5_sent = FALSE)
  const r5 = await db.query<{ id: string; user_id: string; booking_code: string }>(
    `UPDATE bookings
     SET reminder_5_sent = TRUE, updated_at = NOW()
     WHERE status = 'confirmed'
       AND booking_status = 'active'
       AND reminder_5_sent = FALSE
       AND end_at > $1::timestamptz
       AND end_at <= ($1::timestamptz + INTERVAL '5 minutes')
     RETURNING id, user_id, booking_code`,
    [nowIso]
  );
  for (const row of r5.rows) {
    await createNotification(db, {
      userId: row.user_id,
      bookingId: row.id,
      title: `5 Minutes Left: ${row.booking_code}`,
      message: 'Your booking ends in 5 minutes.',
    });
  }

  // 3) Expired active sessions -> mark overdue (do NOT release seat automatically!)
  const exp = await db.query<{ id: string; user_id: string; booking_code: string }>(
    `UPDATE bookings
     SET booking_status = 'overdue',
         reminder_expiry_sent = TRUE,
         updated_at = NOW()
     WHERE status = 'confirmed'
       AND booking_status = 'active'
       AND reminder_expiry_sent = FALSE
       AND end_at <= $1::timestamptz
     RETURNING id, user_id, booking_code`,
    [nowIso]
  );
  for (const row of exp.rows) {
    await createNotification(db, {
      userId: row.user_id,
      bookingId: row.id,
      title: `Booking Ended: ${row.booking_code}`,
      message: 'Your booking time has ended. Please check out.',
    });
    await notifyAdmins(db, {
      bookingId: row.id,
      title: `Overdue Booking: ${row.booking_code}`,
      message: `Session time ended without check-out. Seat/room remains held until checked out or resolved by admin.`,
    });
  }

  // 4) Missed check-in -> no_show after configurable grace period
  const graceMs = Math.max(1, settings.check_in_grace_minutes) * 60_000;
  const noShowCutoffIso = new Date(now.getTime() - graceMs).toISOString();
  const ns = await db.query<{ id: string; user_id: string; booking_code: string }>(
    `UPDATE bookings
     SET booking_status = 'no_show',
         no_show_notified = TRUE,
         updated_at = NOW()
     WHERE status = 'confirmed'
       AND booking_status = 'upcoming'
       AND check_in_time IS NULL
       AND no_show_notified = FALSE
       AND booking_type IN ('individual_seat', 'institutional_bulk', 'institutional_full_room')
       AND start_at <= $1::timestamptz
     RETURNING id, user_id, booking_code`,
    [noShowCutoffIso]
  );
  for (const row of ns.rows) {
    await createNotification(db, {
      userId: row.user_id,
      bookingId: row.id,
      title: `Missed Check-in: ${row.booking_code}`,
      message: `You did not check in within the ${settings.check_in_grace_minutes}-minute grace period. Your booking has been marked as no-show.`,
    });
    await notifyAdmins(db, {
      bookingId: row.id,
      title: `No-Show Booking: ${row.booking_code}`,
      message: `Customer did not check in within ${settings.check_in_grace_minutes} min of start time.`,
    });
  }

  return {
    reminded10: r10.rowCount,
    reminded5: r5.rowCount,
    markedOverdue: exp.rowCount,
    markedNoShow: ns.rowCount,
  };
}
