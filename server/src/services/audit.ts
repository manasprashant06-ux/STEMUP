import { v4 as uuidv4 } from 'uuid';
import { DbClient } from '../db/client.js';

export async function writeAuditLog(
  db: DbClient,
  params: {
    actorUserId?: string | null;
    entityType: string;
    entityId: string;
    action: string;
    previousState?: unknown;
    newState?: unknown;
    notes?: string;
  }
): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs (id, actor_user_id, entity_type, entity_id, action, previous_state, new_state, notes)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)`,
    [
      uuidv4(),
      params.actorUserId ?? null,
      params.entityType,
      params.entityId,
      params.action,
      params.previousState ? JSON.stringify(params.previousState) : null,
      params.newState ? JSON.stringify(params.newState) : null,
      params.notes ?? null,
    ]
  );
}

export async function createNotification(
  db: DbClient,
  params: {
    userId: string;
    bookingId?: string | null;
    channel?: 'in_app' | 'email' | 'sms' | 'push';
    audience?: 'customer' | 'admin';
    title: string;
    message: string;
  }
): Promise<void> {
  await db.query(
    `INSERT INTO notifications (id, user_id, booking_id, channel, audience, title, message)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      uuidv4(),
      params.userId,
      params.bookingId ?? null,
      params.channel ?? 'in_app',
      params.audience ?? 'customer',
      params.title,
      params.message,
    ]
  );
}

export async function notifyAdmins(
  db: DbClient,
  params: { bookingId?: string | null; title: string; message: string }
): Promise<void> {
  const admins = await db.query<{ id: string }>(`SELECT id FROM users WHERE role = 'admin'`);
  for (const a of admins.rows) {
    await createNotification(db, {
      userId: a.id,
      bookingId: params.bookingId ?? null,
      audience: 'admin',
      title: params.title,
      message: params.message,
    });
  }
}
