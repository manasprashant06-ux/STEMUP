import { Router } from 'express';
import { DbAdapter } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';

export function createNotificationsRouter(db: DbAdapter) {
  const router = Router();

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const rows =
        req.user!.role === 'admin'
          ? await db.query(
              `SELECT id, user_id, booking_id, channel, audience, title, message, message AS body, is_read, created_at
               FROM notifications
               WHERE user_id = $1 OR audience = 'admin'
               ORDER BY created_at DESC LIMIT 60`,
              [req.user!.id]
            )
          : await db.query(
              `SELECT id, user_id, booking_id, channel, audience, title, message, message AS body, is_read, created_at
               FROM notifications
               WHERE user_id = $1 AND COALESCE(audience, 'customer') <> 'admin'
               ORDER BY created_at DESC LIMIT 40`,
              [req.user!.id]
            );
      res.json({ notifications: rows.rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/read', requireAuth, async (req, res, next) => {
    try {
      if (req.user!.role === 'admin') {
        await db.query(
          `UPDATE notifications SET is_read = TRUE WHERE id = $1 AND (user_id = $2 OR audience = 'admin')`,
          [req.params.id, req.user!.id]
        );
      } else {
        await db.query(`UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2`, [
          req.params.id,
          req.user!.id,
        ]);
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
