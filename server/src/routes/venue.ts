import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { DbAdapter } from '../db/client.js';
import { optionalAuth } from '../middleware/auth.js';
import { AppError } from '../utils/errors.js';
import { createNotification, notifyAdmins, writeAuditLog } from '../services/audit.js';
import { createFoodOrderInTx } from '../services/catering.js';
import { createServiceOrderInTx } from '../services/services.js';

export function createVenueRouter(db: DbAdapter) {
  const router = Router();

  router.get('/state', optionalAuth, async (req, res, next) => {
    try {
      if (!req.user) {
        res.json({ issues: [], spotOrders: [] });
        return;
      }
      const issuesRes = await db.query(
        `SELECT * FROM venue_issues WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
        [req.user.id]
      );
      const ordersRes = await db.query(
        `SELECT * FROM spot_orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
        [req.user.id]
      );
      res.json({ issues: issuesRes.rows, spotOrders: ordersRes.rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders', optionalAuth, async (req, res, next) => {
    try {
      if (req.user?.role === 'admin') {
        throw new AppError(403, 'ADMIN_CANNOT_BOOK', 'Administrator accounts cannot place customer orders.');
      }
      const body = z
        .object({
          bookingId: z.string().uuid().nullable().optional(),
          spot: z.string().max(120).optional(),
          roleContext: z.enum(['working', 'hosting', 'teaching', 'attending']).default('working'),
          serveMode: z.enum(['now', 'scheduled']).default('now'),
          servingTime: z.string().optional(),
          notes: z.string().max(300).optional(),
          customerName: z.string().max(120).optional(),
          foodItems: z
            .array(z.object({ foodItemId: z.string().uuid(), quantity: z.number().int().min(1).max(20) }))
            .optional(),
          serviceItems: z
            .array(z.object({ serviceItemId: z.string().uuid(), quantity: z.number().int().min(1).max(20) }))
            .optional(),
        })
        .parse(req.body ?? {});

      const foodLines = body.foodItems ?? [];
      const svcLines = body.serviceItems ?? [];
      if (foodLines.length === 0 && svcLines.length === 0) {
        throw new AppError(400, 'EMPTY_ORDER', 'Select at least one food item or add-on.');
      }

      const spotOrder = await db.withTransaction(async (tx) => {
        let bookingId: string | null = null;
        let bookingCode: string | null = null;
        let userName = req.user?.fullName ?? (body.customerName?.trim() || 'Guest at venue');

        if (body.bookingId) {
          if (!req.user) throw new AppError(401, 'UNAUTHORIZED', 'Log in to attach an order to your booking.');
          const bRes = await tx.query<{ id: string; booking_code: string; user_id: string; status: string }>(
            `SELECT id, booking_code, user_id, status FROM bookings WHERE id = $1`,
            [body.bookingId]
          );
          if (bRes.rowCount === 0) throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
          const bk = bRes.rows[0];
          if (bk.user_id !== req.user.id) throw new AppError(403, 'FORBIDDEN', 'You can only attach orders to your own booking.');
          bookingId = bk.id;
          bookingCode = bk.booking_code;
        }

        const servingIso =
          body.serveMode === 'now'
            ? new Date(Date.now() + 15 * 60_000).toISOString()
            : body.servingTime ?? new Date().toISOString();
        const servingLabel =
          body.serveMode === 'now'
            ? 'Serve now (~15 mins)'
            : new Date(servingIso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true });
        const spot = body.spot?.trim() || 'StemUp workspace';

        const recordedItems: Array<{
          id: string;
          name: string;
          kind: 'food' | 'service';
          quantity: number;
          unitPriceInr: number;
          lineTotalInr: number;
        }> = [];
        let foodTotal = 0;
        let svcTotal = 0;

        if (foodLines.length > 0) {
          if (bookingId && req.user) {
            const fo = await createFoodOrderInTx(tx, {
              bookingId,
              userId: req.user.id,
              servingTime: servingIso,
              items: foodLines,
              notes: `[On-spot: ${spot}]${body.notes ? ` ${body.notes}` : ''}`,
            });
            foodTotal = fo.totalInr;
          } else {
            for (const line of foodLines) {
              const itemRes = await tx.query<{ id: string; name: string; price_inr: number; daily_remaining: number; is_available: boolean }>(
                `SELECT id, name, price_inr, daily_remaining, is_available FROM food_items WHERE id = $1`,
                [line.foodItemId]
              );
              if (itemRes.rowCount === 0) throw new AppError(404, 'FOOD_ITEM_NOT_FOUND', 'Food item not found');
              const item = itemRes.rows[0];
              if (!item.is_available || item.daily_remaining < line.quantity) {
                throw new AppError(409, 'FOOD_STOCK_EXCEEDED', `Only ${item.daily_remaining} serving(s) of ${item.name} left today.`);
              }
              await tx.query(`UPDATE food_items SET daily_remaining = daily_remaining - $1 WHERE id = $2`, [
                line.quantity,
                item.id,
              ]);
              const lineTotal = item.price_inr * line.quantity;
              foodTotal += lineTotal;
              recordedItems.push({ id: item.id, name: item.name, kind: 'food', quantity: line.quantity, unitPriceInr: item.price_inr, lineTotalInr: lineTotal });
            }
          }
          if (recordedItems.filter((x) => x.kind === 'food').length === 0) {
            for (const line of foodLines) {
              const r = await tx.query<{ id: string; name: string; price_inr: number }>(`SELECT id, name, price_inr FROM food_items WHERE id = $1`, [line.foodItemId]);
              if (r.rowCount > 0) {
                const it = r.rows[0];
                recordedItems.push({ id: it.id, name: it.name, kind: 'food', quantity: line.quantity, unitPriceInr: it.price_inr, lineTotalInr: it.price_inr * line.quantity });
              }
            }
          }
        }

        if (svcLines.length > 0) {
          if (bookingId && req.user) {
            const so = await createServiceOrderInTx(tx, {
              bookingId,
              userId: req.user.id,
              items: svcLines,
              notes: `[On-spot: ${spot}]${body.notes ? ` ${body.notes}` : ''}`,
            });
            svcTotal = so.totalInr;
          } else {
            for (const line of svcLines) {
              const r = await tx.query<{ id: string; name: string; price_inr: number; is_available: boolean }>(
                `SELECT id, name, price_inr, is_available FROM service_items WHERE id = $1`,
                [line.serviceItemId]
              );
              if (r.rowCount === 0 || !r.rows[0].is_available) throw new AppError(400, 'SERVICE_ITEM_UNAVAILABLE', 'Selected add-on unavailable');
              const s = r.rows[0];
              const lt = s.price_inr * line.quantity;
              svcTotal += lt;
              recordedItems.push({ id: s.id, name: s.name, kind: 'service', quantity: line.quantity, unitPriceInr: s.price_inr, lineTotalInr: lt });
            }
          }
          if (recordedItems.filter((x) => x.kind === 'service').length === 0) {
            for (const line of svcLines) {
              const r = await tx.query<{ id: string; name: string; price_inr: number }>(`SELECT id, name, price_inr FROM service_items WHERE id = $1`, [line.serviceItemId]);
              if (r.rowCount > 0) {
                const it = r.rows[0];
                recordedItems.push({ id: it.id, name: it.name, kind: 'service', quantity: line.quantity, unitPriceInr: it.price_inr, lineTotalInr: it.price_inr * line.quantity });
              }
            }
          }
        }

        if (bookingId) {
          await tx.query(
            `UPDATE bookings
             SET food_subtotal_inr = food_subtotal_inr + $1,
                 services_subtotal_inr = services_subtotal_inr + $2,
                 total_price_inr = total_price_inr + $1 + $2,
                 updated_at = NOW()
             WHERE id = $3`,
            [foodTotal, svcTotal, bookingId]
          );
        }

        const totalInr = foodTotal + svcTotal;
        const id = uuidv4();
        const orderCode = `ORD-${Math.floor(1000 + Math.random() * 8999)}`;
        await tx.query(
          `INSERT INTO spot_orders (id, order_code, booking_id, booking_code, user_id, user_name, spot, role_context, serve_mode, serving_time, notes, items, total_inr, payment_mode, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14, 'received')`,
          [
            id,
            orderCode,
            bookingId,
            bookingCode,
            req.user?.id ?? null,
            userName,
            spot,
            body.roleContext,
            body.serveMode,
            servingLabel,
            body.notes?.trim() ?? null,
            JSON.stringify(recordedItems),
            totalInr,
            bookingId ? 'booking_tab' : 'pay_at_desk',
          ]
        );

        await notifyAdmins(tx, {
          bookingId,
          title: `On-spot order ${orderCode} (${spot})`,
          message: `${userName}: ${recordedItems.map((x) => `${x.name} × ${x.quantity}`).join(', ')} (₹${totalInr}).`,
        });

        const resRow = await tx.query(`SELECT * FROM spot_orders WHERE id = $1`, [id]);
        return resRow.rows[0];
      });

      res.status(201).json(spotOrder);
    } catch (err) {
      next(err);
    }
  });

  router.post('/issues', optionalAuth, async (req, res, next) => {
    try {
      const body = z
        .object({
          bookingId: z.string().uuid().nullable().optional(),
          spot: z.string().max(120).optional(),
          roleContext: z.enum(['working', 'hosting', 'teaching', 'attending']).default('working'),
          category: z.enum(['wifi', 'power_desk', 'av_board', 'ac_light', 'cleanliness', 'food_order', 'other']).default('other'),
          urgency: z.enum(['normal', 'urgent']).default('normal'),
          description: z.string().trim().min(5).max(800),
          contactName: z.string().max(120).optional(),
          contactPhone: z.string().max(30).optional(),
        })
        .parse(req.body ?? {});

      const issue = await db.withTransaction(async (tx) => {
        let bookingId: string | null = null;
        let bookingCode: string | null = null;
        if (body.bookingId && req.user) {
          const bRes = await tx.query<{ id: string; booking_code: string }>(
            `SELECT id, booking_code FROM bookings WHERE id = $1 AND user_id = $2`,
            [body.bookingId, req.user.id]
          );
          if (bRes.rowCount > 0) {
            bookingId = bRes.rows[0].id;
            bookingCode = bRes.rows[0].booking_code;
          }
        }

        const id = uuidv4();
        const issueCode = `ISS-${Math.floor(1000 + Math.random() * 8999)}`;
        const spot = body.spot?.trim() || 'StemUp workspace';
        const userName = req.user?.fullName ?? (body.contactName?.trim() || 'Guest at venue');
        const userPhone = body.contactPhone?.trim() || req.user?.phone || null;

        await tx.query(
          `INSERT INTO venue_issues (id, issue_code, booking_id, booking_code, user_id, user_name, user_phone, role_context, spot, category, urgency, description, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'open')`,
          [id, issueCode, bookingId, bookingCode, req.user?.id ?? null, userName, userPhone, body.roleContext, spot, body.category, body.urgency, body.description]
        );

        if (req.user) {
          await createNotification(tx, {
            userId: req.user.id,
            bookingId,
            audience: 'customer',
            title: `Issue logged (${issueCode})`,
            message: `Team notified for ${spot}. Call +91 9900853535 if urgent.`,
          });
        }
        await notifyAdmins(tx, {
          bookingId,
          title: `${body.urgency === 'urgent' ? 'URGENT: ' : ''}Venue issue ${issueCode} (${spot})`,
          message: `${userName} (${body.roleContext}): ${body.description}`,
        });
        await writeAuditLog(tx, {
          actorUserId: req.user?.id ?? null,
          entityType: 'venue_issue',
          entityId: issueCode,
          action: 'issue_reported',
          notes: `${spot}: ${body.description}`,
        });

        const row = await tx.query(`SELECT * FROM venue_issues WHERE id = $1`, [id]);
        return row.rows[0];
      });

      res.status(201).json(issue);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
