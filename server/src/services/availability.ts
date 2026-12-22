import { DbClient } from '../db/client.js';
import { AppError } from '../utils/errors.js';
import { getIstDateParts, timeStringToMinutes } from '../utils/time.js';

export interface SystemSettings {
  min_booking_minutes: number;
  max_booking_minutes: number;
  buffer_minutes: number;
  cancellation_cutoff_hours: number;
  hold_expiry_minutes: number;
  hold_pending_approval: boolean;
  check_in_window_before_minutes: number;
  check_in_grace_minutes: number;
}

export interface SeatAvailabilityItem {
  id: number;
  seatCode: string;
  rowLabel: string;
  colNumber: number;
  zone: string;
  hasEthernet: boolean;
  hasPowerOutlet: boolean;
  status: 'available' | 'booked' | 'institutional' | 'full_room' | 'blackout';
  occupiedByType?: string;
}

export interface AvailabilityResult {
  roomCapacity: 48;
  startAt: string;
  endAt: string;
  availableCount: number;
  occupiedCount: number;
  isFullRoomBlocked: boolean;
  blockReason: string | null;
  pendingHoldSeats: number;
  pendingHoldNotice: string | null;
  blackouts: Array<{ id: string; title: string; reason: string | null; startAt: string; endAt: string }>;
  seats: SeatAvailabilityItem[];
  pricing: {
    unitSeatPriceInr: number;
    durationType: string;
    durationMinutes: number;
  };
}

export async function getSystemSettings(db: DbClient): Promise<SystemSettings> {
  const res = await db.query<{ key: string; value: unknown }>('SELECT key, value FROM system_settings');
  const map = new Map<string, unknown>();
  for (const row of res.rows) {
    map.set(row.key, row.value);
  }
  return {
    min_booking_minutes: Number(map.get('min_booking_minutes') ?? 60),
    max_booking_minutes: Number(map.get('max_booking_minutes') ?? 720),
    buffer_minutes: Number(map.get('buffer_minutes') ?? 0),
    cancellation_cutoff_hours: Number(map.get('cancellation_cutoff_hours') ?? 4),
    hold_expiry_minutes: Number(map.get('hold_expiry_minutes') ?? 15),
    hold_pending_approval: map.has('hold_pending_approval') ? Boolean(map.get('hold_pending_approval')) : true,
    check_in_window_before_minutes: Number(map.get('check_in_window_before_minutes') ?? 15),
    check_in_grace_minutes: Number(map.get('check_in_grace_minutes') ?? 30),
  };
}

export async function expireStaleHolds(db: DbClient): Promise<number> {
  const res = await db.query<{ id: string }>(
    `UPDATE bookings
     SET status = 'expired', booking_status = 'cancelled', updated_at = NOW()
     WHERE status = 'awaiting_payment'
       AND hold_expires_at IS NOT NULL
       AND hold_expires_at < NOW()
     RETURNING id`
  );
  return res.rowCount;
}

export function getActiveHoldingStatuses(settings: SystemSettings): string[] {
  const statuses = ['confirmed', 'approved', 'awaiting_payment'];
  if (settings.hold_pending_approval) {
    statuses.push('requested', 'pending_approval');
  }
  return statuses;
}

export async function validateWindowAgainstRoomRules(
  db: DbClient,
  startAt: Date,
  endAt: Date,
  bookingType: 'individual_seat' | 'institutional_bulk' | 'institutional_full_room' | 'weekend_event',
  settings: SystemSettings
): Promise<void> {
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    throw new AppError(400, 'INVALID_DATETIME', 'Invalid start or end timestamp');
  }
  if (endAt <= startAt) {
    throw new AppError(400, 'INVALID_BOOKING_WINDOW', 'End time must be after start time');
  }
  // Allow a short grace period so a slot that started a few minutes ago can still be booked.
  if (startAt.getTime() < Date.now() - 15 * 60 * 1000) {
    throw new AppError(400, 'START_IN_PAST', 'Bookings cannot start in the past');
  }
  const durationMinutes = Math.round((endAt.getTime() - startAt.getTime()) / 60000);
  if (durationMinutes < settings.min_booking_minutes) {
    throw new AppError(
      400,
      'MIN_DURATION_VIOLATION',
      `Minimum booking duration is ${settings.min_booking_minutes} minutes`
    );
  }
  if (durationMinutes > settings.max_booking_minutes) {
    throw new AppError(
      400,
      'MAX_DURATION_VIOLATION',
      `Maximum booking duration is ${settings.max_booking_minutes} minutes`
    );
  }

  const startParts = getIstDateParts(startAt);
  const endParts = getIstDateParts(endAt);

  if (startParts.dateStr !== endParts.dateStr) {
    throw new AppError(400, 'MULTI_DAY_NOT_ALLOWED', 'Each booking slot must start and end on the same IST calendar day');
  }

  const ohRes = await db.query<{
    day_name: string;
    open_time: string;
    close_time: string;
    is_open: boolean;
    weekend_event_only: boolean;
  }>('SELECT day_name, open_time, close_time, is_open, weekend_event_only FROM operating_hours WHERE day_of_week = $1', [
    startParts.dayOfWeek,
  ]);

  if (ohRes.rowCount === 0 || !ohRes.rows[0].is_open) {
    throw new AppError(400, 'ROOM_CLOSED', 'The room is closed on the selected day');
  }

  const oh = ohRes.rows[0];
  const openMin = timeStringToMinutes(oh.open_time);
  const closeMin = timeStringToMinutes(oh.close_time);

  if (startParts.minutesOfDay < openMin || endParts.minutesOfDay > closeMin) {
    throw new AppError(
      400,
      'OUTSIDE_OPERATING_HOURS',
      `Operating hours on ${oh.day_name} are ${oh.open_time} to ${oh.close_time} IST`
    );
  }

  if (oh.weekend_event_only && bookingType === 'individual_seat') {
    throw new AppError(
      400,
      'WEEKEND_EVENTS_ONLY',
      `${oh.day_name}s are dedicated to weekend events & workshops. Individual seat bookings operate Monday to Friday.`
    );
  }
}

export async function calculateIndividualSeatPrice(
  db: DbClient,
  durationMinutes: number,
  requestedDurationType?: string
): Promise<{ unitSeatPriceInr: number; durationType: string }> {
  const rulesRes = await db.query<{ duration_type: string; price_inr: number }>(
    `SELECT duration_type, price_inr FROM pricing_rules WHERE booking_category = 'individual' AND is_active = TRUE`
  );
  const byType = new Map<string, number>();
  for (const r of rulesRes.rows) {
    byType.set(r.duration_type, r.price_inr);
  }

  const hours = durationMinutes / 60;
  let inferredType = requestedDurationType;
  if (!inferredType) {
    if (hours <= 1) inferredType = '1h';
    else if (hours <= 2) inferredType = '2h';
    else if (hours <= 3) inferredType = '3h';
    else if (hours <= 5) inferredType = 'half_day';
    else inferredType = 'full_day';
  }

  if (byType.has(inferredType)) {
    return { unitSeatPriceInr: byType.get(inferredType)!, durationType: inferredType };
  }
  const hourly = byType.get('1h') ?? 99;
  return { unitSeatPriceInr: Math.ceil(hours) * hourly, durationType: inferredType };
}

export async function getRoomAvailability(
  db: DbClient,
  startAt: Date,
  endAt: Date,
  options?: { excludeBookingId?: string; durationType?: string }
): Promise<AvailabilityResult> {
  await expireStaleHolds(db);
  const settings = await getSystemSettings(db);
  const bufferMs = settings.buffer_minutes * 60 * 1000;
  const checkStart = new Date(startAt.getTime() - bufferMs);
  const checkEnd = new Date(endAt.getTime() + bufferMs);

  // Check blackouts
  const blackoutsRes = await db.query<{
    id: string;
    title: string;
    reason: string | null;
    start_at: string;
    end_at: string;
  }>(
    `SELECT id, title, reason, start_at, end_at
     FROM blackout_slots
     WHERE start_at < $2 AND end_at > $1`,
    [startAt.toISOString(), endAt.toISOString()]
  );

  // Fetch all 48 seats
  const seatsRes = await db.query<{
    id: number;
    seat_code: string;
    row_label: string;
    col_number: number;
    zone: string;
    has_ethernet: boolean;
    has_power_outlet: boolean;
  }>(
    `SELECT id, seat_code, row_label, col_number, zone, has_ethernet, has_power_outlet
     FROM seats
     WHERE room_id = 1 AND is_active = TRUE
     ORDER BY id ASC`
  );

  const activeStatuses = getActiveHoldingStatuses(settings);
  const overlapBookingsRes = await db.query<{
    id: string;
    booking_type: string;
    is_full_room: boolean;
    seat_count: number;
    status: string;
    purpose: string | null;
  }>(
    `SELECT id, booking_type, is_full_room, seat_count, status, purpose
     FROM bookings
     WHERE room_id = 1
       AND status = ANY($1::text[])
       AND start_at < $3
       AND end_at > $2
       AND ($4::uuid IS NULL OR id <> $4::uuid)`,
    [activeStatuses, checkStart.toISOString(), checkEnd.toISOString(), options?.excludeBookingId ?? null]
  );

  const overlappingIds = overlapBookingsRes.rows.map((b) => b.id);
  const fullRoomBooking = overlapBookingsRes.rows.find((b) => b.is_full_room || b.booking_type === 'weekend_event');

  const seatBookingMap = new Map<number, string>();
  if (overlappingIds.length > 0) {
    const bsRes = await db.query<{ seat_id: number; booking_type: string }>(
      `SELECT bs.seat_id, b.booking_type
       FROM booking_seats bs
       JOIN bookings b ON b.id = bs.booking_id
       WHERE bs.booking_id = ANY($1::uuid[])`,
      [overlappingIds]
    );
    for (const row of bsRes.rows) {
      seatBookingMap.set(row.seat_id, row.booking_type);
    }
  }

  let blockReason: string | null = null;
  let isFullRoomBlocked = false;
  const isPendingStatus = (status: string) => status === 'pending_approval' || status === 'requested';

  if (blackoutsRes.rowCount > 0) {
    isFullRoomBlocked = true;
    blockReason = `Blocked by Admin: ${blackoutsRes.rows[0].title}`;
  } else if (fullRoomBooking) {
    isFullRoomBlocked = true;
    if (isPendingStatus(fullRoomBooking.status)) {
      blockReason =
        fullRoomBooking.booking_type === 'weekend_event'
          ? 'The room has been booked for an event and is in the approval stage. If not approved, bookings will be opened. Please try again after 45 mins or 1 hour.'
          : 'The room has been booked by an organisation and is in the approval stage. If not approved, bookings will be opened. Please try again after 45 mins or 1 hour.';
    } else {
      blockReason =
        fullRoomBooking.booking_type === 'weekend_event'
          ? 'Full room reserved for a Weekend Event'
          : 'Full room reserved for an Institutional Session';
    }
  }

  const seats: SeatAvailabilityItem[] = seatsRes.rows.map((s) => {
    if (blackoutsRes.rowCount > 0) {
      return {
        id: s.id,
        seatCode: s.seat_code,
        rowLabel: s.row_label,
        colNumber: s.col_number,
        zone: s.zone,
        hasEthernet: s.has_ethernet,
        hasPowerOutlet: s.has_power_outlet,
        status: 'blackout',
      };
    }
    if (fullRoomBooking) {
      return {
        id: s.id,
        seatCode: s.seat_code,
        rowLabel: s.row_label,
        colNumber: s.col_number,
        zone: s.zone,
        hasEthernet: s.has_ethernet,
        hasPowerOutlet: s.has_power_outlet,
        status: 'full_room',
        occupiedByType: fullRoomBooking.booking_type,
      };
    }
    const bType = seatBookingMap.get(s.id);
    if (bType) {
      return {
        id: s.id,
        seatCode: s.seat_code,
        rowLabel: s.row_label,
        colNumber: s.col_number,
        zone: s.zone,
        hasEthernet: s.has_ethernet,
        hasPowerOutlet: s.has_power_outlet,
        status: bType.startsWith('institutional') ? 'institutional' : 'booked',
        occupiedByType: bType,
      };
    }
    return {
      id: s.id,
      seatCode: s.seat_code,
      rowLabel: s.row_label,
      colNumber: s.col_number,
      zone: s.zone,
      hasEthernet: s.has_ethernet,
      hasPowerOutlet: s.has_power_outlet,
      status: 'available',
    };
  });

  // Also check unseated capacity-holding bookings (if any institutional request holds seat_count without specific seat_ids)
  const seatedCount = seats.filter((s) => s.status !== 'available').length;
  const unseatedReserved = overlapBookingsRes.rows
    .filter((b) => !b.is_full_room && b.booking_type !== 'weekend_event')
    .reduce((acc, b) => acc + b.seat_count, 0);
  const occupiedCount = isFullRoomBlocked ? 48 : Math.min(48, Math.max(seatedCount, unseatedReserved));
  const availableCount = Math.max(0, 48 - occupiedCount);

  const pendingBulkSeats = isFullRoomBlocked
    ? 0
    : Math.min(
        occupiedCount,
        overlapBookingsRes.rows
          .filter((b) => isPendingStatus(b.status) && (b.booking_type.startsWith('institutional') || b.booking_type === 'weekend_event'))
          .reduce((acc, b) => acc + b.seat_count, 0)
      );
  const pendingHoldSeats = isFullRoomBlocked && fullRoomBooking && isPendingStatus(fullRoomBooking.status) ? 48 : pendingBulkSeats;
  let pendingHoldNotice: string | null = null;
  if (isFullRoomBlocked && fullRoomBooking && isPendingStatus(fullRoomBooking.status)) {
    pendingHoldNotice = blockReason;
  } else if (pendingBulkSeats > 0) {
    pendingHoldNotice =
      availableCount === 0
        ? 'All seats are booked (including seats reserved by an organisation in the approval stage). If not approved, bookings will be opened. Please try again after 45 mins or 1 hour.'
        : `${pendingBulkSeats} ${pendingBulkSeats === 1 ? 'seat has' : 'seats have'} been booked by an organisation and ${pendingBulkSeats === 1 ? 'is' : 'are'} in the approval stage. If not approved, bookings for those seats will be opened. Please try again after 45 mins or 1 hour.`;
  }

  const durationMinutes = Math.max(60, Math.round((endAt.getTime() - startAt.getTime()) / 60000));
  const pricing = await calculateIndividualSeatPrice(db, durationMinutes, options?.durationType);

  return {
    roomCapacity: 48,
    startAt: startAt.toISOString(),
    endAt: endAt.toISOString(),
    availableCount,
    occupiedCount,
    isFullRoomBlocked,
    blockReason,
    pendingHoldSeats,
    pendingHoldNotice,
    blackouts: blackoutsRes.rows.map((b) => ({
      id: b.id,
      title: b.title,
      reason: b.reason,
      startAt: b.start_at,
      endAt: b.end_at,
    })),
    seats,
    pricing: {
      ...pricing,
      durationMinutes,
    },
  };
}

export async function assertSeatsAvailableInTx(
  tx: DbClient,
  params: {
    startAt: Date;
    endAt: Date;
    seatIds?: number[];
    seatCount: number;
    isFullRoom: boolean;
    excludeBookingId?: string;
  }
): Promise<number[]> {
  const availability = await getRoomAvailability(tx, params.startAt, params.endAt, {
    excludeBookingId: params.excludeBookingId,
  });

  if (availability.blackouts.length > 0) {
    throw new AppError(409, 'BLACKOUT_CONFLICT', `Slot is blocked: ${availability.blackouts[0].title}`);
  }

  if (params.isFullRoom) {
    if (availability.occupiedCount > 0) {
      throw new AppError(
        409,
        'FULL_ROOM_CONFLICT',
        `Cannot reserve full room: ${availability.occupiedCount} seat(s) are already occupied in this window`
      );
    }
    return availability.seats.map((s) => s.id);
  }

  if (availability.isFullRoomBlocked) {
    throw new AppError(409, 'FULL_ROOM_CONFLICT', availability.blockReason ?? 'Full room is unavailable');
  }

  if (availability.availableCount < params.seatCount) {
    throw new AppError(
      409,
      'CAPACITY_EXCEEDED',
      availability.availableCount === 0
        ? 'This time slot just filled up — someone else booked the last seat. Please choose another time or try again.'
        : `Only ${availability.availableCount} seat(s) remaining out of 48 for this window. Please choose another seat or try again.`
    );
  }

  if (params.seatIds && params.seatIds.length > 0) {
    const uniqueIds = Array.from(new Set(params.seatIds));
    if (uniqueIds.length !== params.seatCount) {
      throw new AppError(400, 'SEAT_COUNT_MISMATCH', 'Selected seat count does not match unique seat IDs');
    }
    const seatById = new Map(availability.seats.map((s) => [s.id, s]));
    for (const sid of uniqueIds) {
      const seat = seatById.get(sid);
      if (!seat) {
        throw new AppError(400, 'INVALID_SEAT_ID', `Seat ID ${sid} does not exist in this 48-seat room`);
      }
      if (seat.status !== 'available') {
        throw new AppError(
          409,
          'SEAT_ALREADY_BOOKED',
          seat.status === 'institutional'
            ? `Seat ${seat.seatCode} is booked by an organisation. Please choose another seat or try again.`
            : `Seat ${seat.seatCode} was just taken by someone else. Please choose another seat or try again.`
        );
      }
    }
    return uniqueIds;
  }

  // Auto-assign first N available seats if seatIds weren't explicitly chosen (e.g. institutional bulk request)
  const autoSeats = availability.seats.filter((s) => s.status === 'available').slice(0, params.seatCount);
  if (autoSeats.length < params.seatCount) {
    throw new AppError(409, 'CAPACITY_EXCEEDED', 'Insufficient contiguous or available seats remaining');
  }
  return autoSeats.map((s) => s.id);
}
