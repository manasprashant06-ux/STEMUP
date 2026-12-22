import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { DbAdapter } from '../db/client.js';
import { requireAdmin } from '../middleware/auth.js';
import { createNotification, writeAuditLog } from '../services/audit.js';
import { expireStaleHolds, getRoomAvailability, getSystemSettings } from '../services/availability.js';
import { cancelBooking, getBookingById } from '../services/booking.js';
import { listOverdueAndNoShowBookings, resolveOverdueBooking, sweepBookingLifecycle } from '../services/bookingLifecycle.js';
import { listFoodMenu } from '../services/catering.js';
import { approveBookingRequest, rejectBookingRequest } from '../services/institutional.js';
import { AppError } from '../utils/errors.js';
import { getIstDateParts, parseIstDateTime } from '../utils/time.js';

export function createAdminRouter(db: DbAdapter) {
  const router = Router();
  router.use(requireAdmin);

  router.get('/overview', async (_req, res, next) => {
    try {
      await expireStaleHolds(db);
      await sweepBookingLifecycle(db);
      const todayStr = getIstDateParts(new Date()).dateStr;
      const todayStart = parseIstDateTime(todayStr, '00:00');
      const todayEnd = parseIstDateTime(todayStr, '23:59');

      const avail = await getRoomAvailability(db, new Date(), new Date(Date.now() + 3600000));

      const statsRes = await db.query<{
        total_bookings: number;
        confirmed_bookings: number;
        pending_approvals: number;
        today_bookings: number;
        overdue_bookings: number;
        active_checkins: number;
        total_revenue: number;
        food_revenue: number;
        services_revenue: number;
      }>(
        `SELECT
           COUNT(*)::int AS total_bookings,
           COUNT(*) FILTER (WHERE status = 'confirmed')::int AS confirmed_bookings,
           COUNT(*) FILTER (WHERE status IN ('pending_approval', 'requested'))::int AS pending_approvals,
           COUNT(*) FILTER (WHERE start_at >= $1 AND start_at <= $2 AND status IN ('confirmed', 'awaiting_payment'))::int AS today_bookings,
           COUNT(*) FILTER (WHERE booking_status = 'overdue' AND resolved_at IS NULL)::int AS overdue_bookings,
           COUNT(*) FILTER (WHERE booking_status = 'active')::int AS active_checkins,
           COALESCE(SUM(total_price_inr) FILTER (WHERE payment_status IN ('paid', 'deposit_paid')), 0)::int AS total_revenue,
           COALESCE(SUM(food_subtotal_inr) FILTER (WHERE payment_status IN ('paid', 'deposit_paid')), 0)::int AS food_revenue,
           COALESCE(SUM(services_subtotal_inr) FILTER (WHERE payment_status IN ('paid', 'deposit_paid')), 0)::int AS services_revenue
         FROM bookings`,
        [todayStart.toISOString(), todayEnd.toISOString()]
      );

      const upcomingEventsRes = await db.query(
        `SELECT b.id, b.booking_code, b.start_at, b.end_at, b.status, ed.event_name, ed.is_published, ed.expected_audience, ed.event_type
         FROM bookings b
         JOIN event_details ed ON ed.booking_id = b.id
         WHERE b.booking_type = 'weekend_event'
         ORDER BY b.start_at ASC LIMIT 10`
      );

      const foodOrdersCount = await db.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM food_orders WHERE status <> 'cancelled'`
      );

      res.json({
        kpis: {
          ...statsRes.rows[0],
          currentAvailableSeats: avail.availableCount,
          currentOccupiedSeats: avail.occupiedCount,
          activeFoodOrders: foodOrdersCount.rows[0]?.cnt ?? 0,
        },
        upcomingEvents: upcomingEventsRes.rows,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/bookings', async (req, res, next) => {
    try {
      await expireStaleHolds(db);
      const statusFilter = typeof req.query.status === 'string' ? req.query.status : null;
      const typeFilter = typeof req.query.bookingType === 'string' ? req.query.bookingType : null;

      const rows = await db.query<Record<string, unknown>>(
        `SELECT b.*, u.full_name AS user_name, u.phone AS user_phone, u.email AS user_email, u.organization_name,
                ed.event_name, ed.category AS event_category, ed.description AS event_description,
                ed.is_published AS event_is_published, ed.event_type, ed.organizer_name, ed.organizer_phone, ed.organizer_email,
                ed.expected_audience, ed.seating_requirements, ed.technical_requirements, ed.food_requirements
         FROM bookings b
         JOIN users u ON u.id = b.user_id
         LEFT JOIN event_details ed ON ed.booking_id = b.id
         WHERE ($1::text IS NULL OR b.status = $1)
           AND ($2::text IS NULL OR b.booking_type = $2)
         ORDER BY b.created_at DESC
         LIMIT 200`,
        [statusFilter, typeFilter]
      );

      const bookingIds = rows.rows.map((r) => String(r.id));
      const foodByBooking = new Map<string, Array<Record<string, unknown>>>();
      const serviceByBooking = new Map<string, Array<Record<string, unknown>>>();
      const seatsByBooking = new Map<string, Array<Record<string, unknown>>>();

      if (bookingIds.length > 0) {
        const seatsRes = await db.query<Record<string, unknown>>(
          `SELECT bs.booking_id, s.id, s.seat_code, s.row_label, s.col_number, s.zone
           FROM booking_seats bs
           JOIN seats s ON s.id = bs.seat_id
           WHERE bs.booking_id = ANY($1::uuid[])
           ORDER BY s.id ASC`,
          [bookingIds]
        );
        for (const st of seatsRes.rows) {
          const bid = String(st.booking_id);
          seatsByBooking.set(bid, [...(seatsByBooking.get(bid) ?? []), st]);
        }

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
           WHERE fo.booking_id = ANY($1::uuid[])
           GROUP BY fo.id
           ORDER BY fo.created_at ASC`,
          [bookingIds]
        );
        for (const fo of foodRes.rows) {
          const bid = String(fo.booking_id);
          foodByBooking.set(bid, [...(foodByBooking.get(bid) ?? []), fo]);
        }

        const svcRes = await db.query<Record<string, unknown>>(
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
           WHERE so.booking_id = ANY($1::uuid[])
           GROUP BY so.id
           ORDER BY so.created_at ASC`,
          [bookingIds]
        );
        for (const so of svcRes.rows) {
          const bid = String(so.booking_id);
          serviceByBooking.set(bid, [...(serviceByBooking.get(bid) ?? []), so]);
        }
      }

      const enriched = rows.rows.map((r) => ({
        ...r,
        seats: seatsByBooking.get(String(r.id)) ?? [],
        foodOrders: foodByBooking.get(String(r.id)) ?? [],
        serviceOrders: serviceByBooking.get(String(r.id)) ?? [],
      }));

      res.json({ bookings: enriched });
    } catch (err) {
      next(err);
    }
  });

  router.post('/bookings/:id/approve', async (req, res, next) => {
    try {
      const body = z
        .object({
          quotedPriceInr: z.number().int().min(0).optional(),
          quoteReason: z.string().max(500).optional(),
          depositRequiredInr: z.number().int().min(0).optional(),
          adminNotes: z.string().max(500).optional(),
          seatIds: z.array(z.number().int().min(1).max(48)).optional(),
        })
        .parse(req.body ?? {});

      const booking = await approveBookingRequest(db, {
        bookingId: req.params.id,
        adminUserId: req.user!.id,
        ...body,
      });
      res.json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/bookings/:id/reject', async (req, res, next) => {
    try {
      const body = z.object({ reason: z.string().min(2).max(500) }).parse(req.body);
      const booking = await rejectBookingRequest(db, {
        bookingId: req.params.id,
        adminUserId: req.user!.id,
        reason: body.reason,
      });
      res.json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/bookings/:id/cancel', async (req, res, next) => {
    try {
      const body = z.object({ reason: z.string().max(500).optional() }).parse(req.body ?? {});
      const booking = await cancelBooking(db, {
        bookingId: req.params.id,
        actorUserId: req.user!.id,
        isAdmin: true,
        reason: body.reason ?? 'Cancelled by StemUp Admin',
      });
      res.json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.get('/overdue', async (_req, res, next) => {
    try {
      const bookings = await listOverdueAndNoShowBookings(db);
      res.json({ bookings, serverNow: new Date().toISOString() });
    } catch (err) {
      next(err);
    }
  });

  router.post('/bookings/:id/resolve', async (req, res, next) => {
    try {
      const body = z
        .object({
          resolution: z.enum(['complete_checkout', 'release_no_show', 'keep_active']),
          notes: z.string().max(500).optional(),
        })
        .parse(req.body ?? {});
      const booking = await resolveOverdueBooking(db, {
        bookingId: req.params.id,
        adminUserId: req.user!.id,
        resolution: body.resolution,
        notes: body.notes,
      });
      res.json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/events/:bookingId/publish', async (req, res, next) => {
    try {
      const { isPublished } = z.object({ isPublished: z.boolean() }).parse(req.body);
      const evRes = await db.query(`SELECT booking_id FROM event_details WHERE booking_id = $1`, [
        req.params.bookingId,
      ]);
      if (evRes.rowCount === 0) {
        throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
      }
      await db.query(`UPDATE event_details SET is_published = $1 WHERE booking_id = $2`, [
        isPublished,
        req.params.bookingId,
      ]);
      await writeAuditLog(db, {
        actorUserId: req.user!.id,
        entityType: 'weekend_event',
        entityId: req.params.bookingId,
        action: isPublished ? 'event_published' : 'event_unpublished',
        newState: { isPublished },
      });
      res.json(await getBookingById(db, req.params.bookingId));
    } catch (err) {
      next(err);
    }
  });

  router.get('/blackouts', async (_req, res, next) => {
    try {
      const rows = await db.query(`SELECT * FROM blackout_slots ORDER BY start_at ASC`);
      res.json({ blackouts: rows.rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/blackouts', async (req, res, next) => {
    try {
      const body = z
        .object({
          title: z.string().min(2),
          reason: z.string().optional(),
          startAt: z.string(),
          endAt: z.string(),
        })
        .parse(req.body);

      const startAt = new Date(body.startAt);
      const endAt = new Date(body.endAt);
      if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
        throw new AppError(400, 'INVALID_BLACKOUT_RANGE', 'End time must be after start time');
      }

      const id = uuidv4();
      await db.query(
        `INSERT INTO blackout_slots (id, room_id, title, reason, start_at, end_at, created_by)
         VALUES ($1, 1, $2, $3, $4, $5, $6)`,
        [id, body.title, body.reason ?? null, startAt.toISOString(), endAt.toISOString(), req.user!.id]
      );
      await writeAuditLog(db, {
        actorUserId: req.user!.id,
        entityType: 'blackout',
        entityId: id,
        action: 'blackout_created',
        newState: body,
      });
      const created = await db.query(`SELECT * FROM blackout_slots WHERE id = $1`, [id]);
      res.status(201).json(created.rows[0]);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/blackouts/:id', async (req, res, next) => {
    try {
      await db.query(`DELETE FROM blackout_slots WHERE id = $1`, [req.params.id]);
      await writeAuditLog(db, {
        actorUserId: req.user!.id,
        entityType: 'blackout',
        entityId: req.params.id,
        action: 'blackout_deleted',
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.put('/pricing', async (req, res, next) => {
    try {
      const body = z
        .object({
          rules: z.array(
            z.object({
              ruleKey: z.string(),
              priceInr: z.number().int().min(0),
              discountPercent: z.number().int().min(0).max(100).optional(),
              isActive: z.boolean().optional(),
            })
          ),
        })
        .parse(req.body);

      for (const r of body.rules) {
        await db.query(
          `UPDATE pricing_rules
           SET price_inr = $1,
               discount_percent = COALESCE($2, discount_percent),
               is_active = COALESCE($3, is_active)
           WHERE rule_key = $4`,
          [r.priceInr, r.discountPercent ?? null, r.isActive ?? null, r.ruleKey]
        );
      }

      await writeAuditLog(db, {
        actorUserId: req.user!.id,
        entityType: 'pricing',
        entityId: 'room-1',
        action: 'pricing_updated',
        newState: body.rules,
      });

      const updated = await db.query(`SELECT * FROM pricing_rules ORDER BY id ASC`);
      res.json({ pricingRules: updated.rows });
    } catch (err) {
      next(err);
    }
  });

  router.put('/settings', async (req, res, next) => {
    try {
      const body = z
        .object({
          min_booking_minutes: z.number().int().min(30).optional(),
          max_booking_minutes: z.number().int().max(1440).optional(),
          buffer_minutes: z.number().int().min(0).max(120).optional(),
          cancellation_cutoff_hours: z.number().int().min(0).max(168).optional(),
          hold_expiry_minutes: z.number().int().min(1).max(120).optional(),
          hold_pending_approval: z.boolean().optional(),
          check_in_window_before_minutes: z.number().int().min(0).max(120).optional(),
          check_in_grace_minutes: z.number().int().min(5).max(180).optional(),
          operatingHours: z
            .array(
              z.object({
                dayOfWeek: z.number().int().min(0).max(6),
                openTime: z.string(),
                closeTime: z.string(),
                isOpen: z.boolean(),
                weekendEventOnly: z.boolean(),
              })
            )
            .optional(),
        })
        .parse(req.body);

      const settingKeys = [
        'min_booking_minutes',
        'max_booking_minutes',
        'buffer_minutes',
        'cancellation_cutoff_hours',
        'hold_expiry_minutes',
        'hold_pending_approval',
        'check_in_window_before_minutes',
        'check_in_grace_minutes',
      ] as const;

      for (const k of settingKeys) {
        if (body[k] !== undefined) {
          await db.query(
            `INSERT INTO system_settings (key, value, updated_at)
             VALUES ($1, $2::jsonb, NOW())
             ON CONFLICT (key) DO UPDATE SET value = $2::jsonb, updated_at = NOW()`,
            [k, JSON.stringify(body[k])]
          );
        }
      }

      if (body.operatingHours) {
        for (const oh of body.operatingHours) {
          await db.query(
            `UPDATE operating_hours
             SET open_time = $1, close_time = $2, is_open = $3, weekend_event_only = $4
             WHERE day_of_week = $5`,
            [oh.openTime, oh.closeTime, oh.isOpen, oh.weekendEventOnly, oh.dayOfWeek]
          );
        }
      }

      await writeAuditLog(db, {
        actorUserId: req.user!.id,
        entityType: 'system_settings',
        entityId: 'room-1',
        action: 'settings_updated',
        newState: body,
      });

      res.json({
        settings: await getSystemSettings(db),
        operatingHours: (await db.query(`SELECT * FROM operating_hours ORDER BY day_of_week ASC`)).rows,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/food', async (req, res, next) => {
    try {
      const body = z
        .object({
          name: z.string().min(2),
          category: z.enum(['staple', 'meal', 'rice_dish', 'curry_palya', 'snack', 'beverage']),
          description: z.string().min(5),
          priceInr: z.number().int().min(1),
          dailyQuota: z.number().int().min(1).default(30),
        })
        .parse(req.body);

      const id = uuidv4();
      await db.query(
        `INSERT INTO food_items (id, name, category, description, price_inr, daily_quota, daily_remaining, is_available, image_url)
         VALUES ($1, $2, $3, $4, $5, $6, $6, TRUE, '/images/karnataka-food.svg')`,
        [id, body.name, body.category, body.description, body.priceInr, body.dailyQuota]
      );
      const created = await db.query(`SELECT * FROM food_items WHERE id = $1`, [id]);
      res.status(201).json(created.rows[0]);
    } catch (err) {
      next(err);
    }
  });

  router.get('/food', async (_req, res, next) => {
    try {
      const items = await listFoodMenu(db, true);
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/food/:id', async (req, res, next) => {
    try {
      const body = z
        .object({
          priceInr: z.number().int().min(1).optional(),
          dailyQuota: z.number().int().min(0).optional(),
          dailyRemaining: z.number().int().min(0).optional(),
          isAvailable: z.boolean().optional(),
        })
        .parse(req.body);

      await db.query(
        `UPDATE food_items
         SET price_inr = COALESCE($1, price_inr),
             daily_quota = COALESCE($2, daily_quota),
             daily_remaining = COALESCE($3, daily_remaining),
             is_available = COALESCE($4, is_available)
         WHERE id = $5`,
        [
          body.priceInr ?? null,
          body.dailyQuota ?? null,
          body.dailyRemaining ?? null,
          body.isAvailable ?? null,
          req.params.id,
        ]
      );
      const updated = await db.query(`SELECT * FROM food_items WHERE id = $1`, [req.params.id]);
      res.json(updated.rows[0]);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/food/:id', async (req, res, next) => {
    try {
      const itemRes = await db.query<{ id: string; name: string }>(
        `SELECT id, name FROM food_items WHERE id = $1`,
        [req.params.id]
      );
      if (itemRes.rowCount === 0) {
        throw new AppError(404, 'FOOD_ITEM_NOT_FOUND', 'Food item not found');
      }
      const refRes = await db.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM food_order_items WHERE food_item_id = $1`,
        [req.params.id]
      );
      if ((refRes.rows[0]?.cnt ?? 0) > 0) {
        await db.query(
          `UPDATE food_items SET is_deleted = TRUE, is_available = FALSE WHERE id = $1`,
          [req.params.id]
        );
      } else {
        await db.query(`DELETE FROM food_items WHERE id = $1`, [req.params.id]);
      }
      await writeAuditLog(db, {
        actorUserId: req.user!.id,
        entityType: 'food_item',
        entityId: req.params.id,
        action: 'food_deleted',
        previousState: { name: itemRes.rows[0].name },
      });
      res.json({ ok: true, id: req.params.id });
    } catch (err) {
      next(err);
    }
  });

  router.get('/food/orders', async (_req, res, next) => {
    try {
      const rows = await db.query(
        `SELECT fo.*, b.booking_code, u.full_name AS customer_name,
           json_agg(
             json_build_object('name', fi.name, 'quantity', foi.quantity, 'lineTotalInr', foi.line_total_inr)
           ) AS items
         FROM food_orders fo
         JOIN bookings b ON b.id = fo.booking_id
         JOIN users u ON u.id = fo.user_id
         JOIN food_order_items foi ON foi.food_order_id = fo.id
         JOIN food_items fi ON fi.id = foi.food_item_id
         GROUP BY fo.id, b.booking_code, u.full_name
         ORDER BY fo.serving_time ASC`
      );
      res.json({ orders: rows.rows });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/food/orders/:id', async (req, res, next) => {
    try {
      const { status } = z
        .object({ status: z.enum(['pending', 'confirmed', 'preparing', 'served', 'cancelled']) })
        .parse(req.body);
      await db.query(`UPDATE food_orders SET status = $1 WHERE id = $2`, [status, req.params.id]);
      const row = await db.query<{
        id: string;
        booking_id: string;
        user_id: string;
        booking_code: string;
        status: string;
      }>(
        `SELECT fo.*, b.booking_code
         FROM food_orders fo
         JOIN bookings b ON b.id = fo.booking_id
         WHERE fo.id = $1`,
        [req.params.id]
      );
      const ord = row.rows[0];
      if (ord && ['preparing', 'served'].includes(status)) {
        await createNotification(db, {
          userId: ord.user_id,
          bookingId: ord.booking_id,
          title: `Kitchen Update: ${ord.booking_code}`,
          message:
            status === 'preparing'
              ? 'Our kitchen has started preparing your pre-scheduled meal.'
              : 'Your pre-scheduled meal order has been marked served.',
        });
      }
      res.json(ord);
    } catch (err) {
      next(err);
    }
  });

  router.get('/reports', async (_req, res, next) => {
    try {
      const byCategory = await db.query(
        `SELECT booking_type,
                COUNT(*)::int AS bookings_count,
                COALESCE(SUM(seat_count), 0)::int AS total_seats_reserved,
                COALESCE(SUM(room_subtotal_inr) FILTER (WHERE payment_status IN ('paid','deposit_paid')), 0)::int AS room_revenue_inr,
                COALESCE(SUM(food_subtotal_inr) FILTER (WHERE payment_status IN ('paid','deposit_paid')), 0)::int AS food_revenue_inr
         FROM bookings
         WHERE status NOT IN ('cancelled', 'rejected', 'expired')
         GROUP BY booking_type`
      );

      const popularSlots = await db.query(
        `SELECT TO_CHAR(start_at AT TIME ZONE 'Asia/Kolkata', 'HH24:00') AS hour_slot,
                COUNT(*)::int AS count
         FROM bookings
         WHERE status IN ('confirmed', 'completed')
         GROUP BY hour_slot
         ORDER BY count DESC
         LIMIT 8`
      );

      const topDishes = await db.query(
        `SELECT fi.name, COALESCE(SUM(foi.quantity), 0)::int AS qty_sold, COALESCE(SUM(foi.line_total_inr), 0)::int AS revenue_inr
         FROM food_order_items foi
         JOIN food_items fi ON fi.id = foi.food_item_id
         JOIN food_orders fo ON fo.id = foi.food_order_id
         WHERE fo.status <> 'cancelled'
         GROUP BY fi.name
         ORDER BY qty_sold DESC`
      );

      res.json({
        byCategory: byCategory.rows,
        popularSlots: popularSlots.rows,
        topDishes: topDishes.rows,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/audit-logs', async (_req, res, next) => {
    try {
      const rows = await db.query(
        `SELECT al.*, u.full_name AS actor_name
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.actor_user_id
         ORDER BY al.created_at DESC
         LIMIT 100`
      );
      res.json({ logs: rows.rows });
    } catch (err) {
      next(err);
    }
  });

  router.get('/venue', async (_req, res, next) => {
    try {
      const issuesRes = await db.query(`SELECT * FROM venue_issues ORDER BY created_at DESC LIMIT 100`);
      const ordersRes = await db.query(`SELECT * FROM spot_orders ORDER BY created_at DESC LIMIT 100`);
      res.json({ issues: issuesRes.rows, spotOrders: ordersRes.rows });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/issues/:id', async (req, res, next) => {
    try {
      const body = z
        .object({
          status: z.enum(['open', 'in_progress', 'resolved']).optional(),
          admin_note: z.string().max(500).optional(),
        })
        .parse(req.body ?? {});

      await db.query(
        `UPDATE venue_issues
         SET status = COALESCE($1, status),
             admin_note = COALESCE($2, admin_note),
             updated_at = NOW()
         WHERE id = $3`,
        [body.status ?? null, body.admin_note ?? null, req.params.id]
      );
      const updated = await db.query(`SELECT * FROM venue_issues WHERE id = $1`, [req.params.id]);
      if (updated.rowCount > 0) {
        await writeAuditLog(db, {
          actorUserId: req.user!.id,
          entityType: 'venue_issue',
          entityId: String(updated.rows[0].issue_code ?? req.params.id),
          action: `issue_${updated.rows[0].status}`,
          notes: body.admin_note,
        });
      }
      res.json(updated.rows[0] ?? null);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/spot-orders/:id', async (req, res, next) => {
    try {
      const { status } = z.object({ status: z.enum(['received', 'preparing', 'delivered']) }).parse(req.body ?? {});
      await db.query(`UPDATE spot_orders SET status = $1 WHERE id = $2`, [status, req.params.id]);
      const updated = await db.query(`SELECT * FROM spot_orders WHERE id = $1`, [req.params.id]);
      if (updated.rowCount > 0) {
        await writeAuditLog(db, {
          actorUserId: req.user!.id,
          entityType: 'spot_order',
          entityId: String(updated.rows[0].order_code ?? req.params.id),
          action: `spot_order_${status}`,
        });
      }
      res.json(updated.rows[0] ?? null);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
