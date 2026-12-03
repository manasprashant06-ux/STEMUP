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
    title: string;
    message: string;
  }
): Promise<void> {
  await db.query(
    `INSERT INTO notifications (id, user_id, booking_id, channel, title, message)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [uuidv4(), params.userId, params.bookingId ?? null, params.channel ?? 'in_app', params.title, params.message]
  );
}
