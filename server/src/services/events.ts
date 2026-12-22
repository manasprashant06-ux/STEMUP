import { v4 as uuidv4 } from 'uuid';
import { DbAdapter, DbClient } from '../db/client.js';
import { AppError } from '../utils/errors.js';
import { getIstDateParts } from '../utils/time.js';
import { createNotification, notifyAdmins, writeAuditLog } from './audit.js';
import {
  assertSeatsAvailableInTx,
  expireStaleHolds,
  getSystemSettings,
  validateWindowAgainstRoomRules,
} from './availability.js';
import { generateBookingCode, getBookingById } from './booking.js';

export async function createWeekendEventRequest(
  db: DbAdapter,
  params: {
    userId: string;
    eventName: string;
    category: string;
    description: string;
    organizerName: string;
    organizerPhone: string;
    organizerEmail: string;
    expectedAudience: number;
    startAt: string;
    endAt: string;
    seatingRequirements?: string;
    technicalRequirements?: string;
    foodRequirements?: string;
    ticketPriceInr?: number;
    isPublished?: boolean;
    autoConfirm?: boolean;
  }
) {
  if (params.expectedAudience < 1 || params.expectedAudience > 48) {
    throw new AppError(400, 'INVALID_AUDIENCE', 'Room maximum capacity is 48 attendees');
  }

  const startAt = new Date(params.startAt);
  const endAt = new Date(params.endAt);
  const istParts = getIstDateParts(startAt);
  if (istParts.dayOfWeek !== 0 && istParts.dayOfWeek !== 6) {
    throw new AppError(
      400,
      'WEEKEND_REQUIRED',
      'Weekend events are scheduled on Saturdays and Sundays. For weekday sessions, use Institutional / Room Booking.'
    );
  }

  return db.withTransaction(async (tx) => {
    await expireStaleHolds(tx);
    const settings = await getSystemSettings(tx);
    await validateWindowAgainstRoomRules(tx, startAt, endAt, 'weekend_event', settings);

    // Check full-room availability immediately so conflicting event requests are caught early
    const assignedSeatIds = await assertSeatsAvailableInTx(tx, {
      startAt,
      endAt,
      seatCount: 48,
      isFullRoom: true,
    });

    const durationHours = (endAt.getTime() - startAt.getTime()) / 3600000;
    const pricingRes = await tx.query<{ duration_type: string; price_inr: number }>(
      `SELECT duration_type, price_inr FROM pricing_rules WHERE booking_category = 'event' AND is_active = TRUE`
    );
    const ruleMap = new Map(pricingRes.rows.map((r) => [r.duration_type, r.price_inr]));
    const estimatedPrice =
      durationHours <= 4
        ? ruleMap.get('event_half_day') ?? 12000
        : ruleMap.get('event_full_day') ?? 22000;

    const bookingId = uuidv4();
    const bookingCode = generateBookingCode();

    const isAuto = Boolean(params.autoConfirm);
    const bookingPrice = isAuto ? 0 : estimatedPrice;
    const depositPrice = isAuto ? 0 : Math.round(estimatedPrice * 0.3);

    await tx.query(
      `INSERT INTO bookings (
        id, booking_code, user_id, room_id, booking_type, is_full_room, seat_count,
        start_at, end_at, buffer_minutes, status, approval_status, payment_status,
        room_subtotal_inr, total_price_inr, deposit_required_inr, purpose, qr_pass_code
      ) VALUES (
        $1, $2, $3, 1, 'weekend_event', TRUE, 48,
        $4, $5, $6, $11, $12, $13,
        $7, $7, $8, $9, $10
      )`,
      [
        bookingId,
        bookingCode,
        params.userId,
        startAt.toISOString(),
        endAt.toISOString(),
        settings.buffer_minutes,
        bookingPrice,
        depositPrice,
        params.eventName,
        `PASS-${bookingCode}`,
        isAuto ? 'confirmed' : 'pending_approval',
        isAuto ? 'approved' : 'pending',
        isAuto ? 'paid' : 'unpaid',
      ]
    );

    if (isAuto || settings.hold_pending_approval) {
      for (const sid of assignedSeatIds) {
        await tx.query(`INSERT INTO booking_seats (booking_id, seat_id) VALUES ($1, $2)`, [bookingId, sid]);
      }
    }

    await tx.query(
      `INSERT INTO event_details (
        booking_id, event_name, category, description, organizer_name, organizer_phone, organizer_email,
        expected_audience, seating_requirements, technical_requirements, food_requirements,
        is_published, ticket_price_inr, public_capacity
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $8)`,
      [
        bookingId,
        params.eventName,
        params.category,
        params.description,
        params.organizerName,
        params.organizerPhone,
        params.organizerEmail,
        params.expectedAudience,
        params.seatingRequirements ?? '48-seat classroom / seminar setup',
        params.technicalRequirements ?? 'Presentation display & Wi-Fi',
        params.foodRequirements ?? null,
        Boolean(params.isPublished),
        params.ticketPriceInr ?? 0,
      ]
    );

    await writeAuditLog(tx, {
      actorUserId: params.userId,
      entityType: 'weekend_event',
      entityId: bookingId,
      action: 'weekend_event_requested',
      newState: { eventName: params.eventName, category: params.category, estimatedPrice },
    });

    if (isAuto) {
      await createNotification(tx, {
        userId: params.userId,
        bookingId,
        audience: 'admin',
        title: `Event Published: ${params.eventName}`,
        message: `Weekend event "${params.eventName}" (${bookingCode}) is confirmed and ready.`,
      });
    } else {
      await createNotification(tx, {
        userId: params.userId,
        bookingId,
        title: `Event Request Received: ${params.eventName}`,
        message: `Your weekend event request (${bookingCode}) is under admin review.`,
      });

      await notifyAdmins(tx, {
        bookingId,
        title: `New Event Request: ${params.eventName}`,
        message: `${params.organizerName} requested weekend event "${params.eventName}" (${bookingCode}).`,
      });
    }

    return getBookingById(tx, bookingId);
  });
}

export async function listPublishedEvents(db: DbClient) {
  const res = await db.query<Record<string, unknown>>(
    `SELECT
       b.id AS booking_id, b.booking_code, b.start_at, b.end_at, b.status,
       ed.event_name, ed.category, ed.description, ed.organizer_name,
       ed.expected_audience, ed.seating_requirements, ed.technical_requirements,
       ed.food_requirements, ed.ticket_price_inr, ed.public_capacity, ed.event_type,
       hd.banner_url, hd.theme_category, hd.mode AS hackathon_mode, hd.prize_pool,
       hd.registration_deadline, hd.max_teams, hd.max_team_size, hd.min_team_size,
       hd.registration_mode, hd.external_registration_url, hd.results_published,
       hd.timer_status, hd.venue_details,
       COALESCE(SUM(er.quantity) FILTER (WHERE er.status <> 'cancelled'), 0)::int AS registered_count,
       (SELECT COUNT(*)::int FROM hackathon_teams ht WHERE ht.hackathon_booking_id = b.id AND ht.status IN ('pending', 'approved')) AS registered_teams_count
     FROM bookings b
     JOIN event_details ed ON ed.booking_id = b.id
     LEFT JOIN hackathon_details hd ON hd.booking_id = b.id
     LEFT JOIN event_registrations er ON er.event_booking_id = b.id
     WHERE ed.is_published = TRUE AND b.status = 'confirmed'
     GROUP BY b.id, ed.booking_id, hd.booking_id
     ORDER BY b.start_at ASC`
  );
  return res.rows;
}

export async function registerForPublishedEvent(
  db: DbAdapter,
  params: {
    eventBookingId: string;
    userId?: string | null;
    attendeeName: string;
    attendeeEmail: string;
    attendeePhone: string;
    quantity?: number;
  }
) {
  const qty = Math.max(1, Math.min(10, Number(params.quantity ?? 1)));
  return db.withTransaction(async (tx) => {
    const evRes = await tx.query<{
      booking_id: string;
      event_name: string;
      is_published: boolean;
      public_capacity: number;
      status: string;
    }>(
      `SELECT ed.booking_id, ed.event_name, ed.is_published, ed.public_capacity, b.status
       FROM event_details ed
       JOIN bookings b ON b.id = ed.booking_id
       WHERE ed.booking_id = $1`,
      [params.eventBookingId]
    );

    if (evRes.rowCount === 0) {
      throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
    }
    const ev = evRes.rows[0];
    if (!ev.is_published || ev.status !== 'confirmed') {
      throw new AppError(400, 'EVENT_NOT_OPEN', 'Event is not open for public registration');
    }

    const countRes = await tx.query<{ cnt: number }>(
      `SELECT COALESCE(SUM(quantity), 0)::int AS cnt FROM event_registrations WHERE event_booking_id = $1 AND status <> 'cancelled'`,
      [ev.booking_id]
    );
    if (countRes.rows[0].cnt + qty > ev.public_capacity) {
      throw new AppError(409, 'EVENT_FULL', 'This event has reached full capacity');
    }

    const regId = uuidv4();
    const ticketCode = `EVT-${Math.floor(100000 + Math.random() * 900000)}`;

    await tx.query(
      `INSERT INTO event_registrations (id, event_booking_id, user_id, attendee_name, attendee_email, attendee_phone, ticket_code, quantity)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [regId, ev.booking_id, params.userId ?? null, params.attendeeName, params.attendeeEmail, params.attendeePhone, ticketCode, qty]
    );

    if (params.userId) {
      await createNotification(tx, {
        userId: params.userId,
        bookingId: ev.booking_id,
        title: `Event Pass Issued: ${ev.event_name}`,
        message: `Ticket ${ticketCode} confirmed for StemUp Jayanagar.`,
      });
    }

    return {
      registrationId: regId,
      eventBookingId: ev.booking_id,
      eventName: ev.event_name,
      ticketCode,
      attendeeName: params.attendeeName,
      attendeeEmail: params.attendeeEmail,
    };
  });
}
