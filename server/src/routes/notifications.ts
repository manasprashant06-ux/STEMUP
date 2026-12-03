import { Router } from 'express';
import { DbAdapter } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';

export function createNotificationsRouter(db: DbAdapter) {
  const router = Router();

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const rows = await db.query(
        `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 40`,
        [req.user!.id]
      );
      res.json({ notifications: rows.rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/read', requireAuth, async (req, res, next) => {
    try {
      await db.query(`UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2`, [
        req.params.id,
        req.user!.id,
      ]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
