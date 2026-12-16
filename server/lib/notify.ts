import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index';

export async function notify(userId: string, type: string, title: string, body?: string, link?: string) {
  await db.run('INSERT INTO notifications (id, user_id, type, title, body, link) VALUES (?, ?, ?, ?, ?, ?)', [uuidv4(), userId, type, title, body || null, link || null]);
}

export async function adminIds(): Promise<string[]> {
  return (await db.all<{ id: string }>("SELECT id FROM users WHERE role = 'admin' AND is_active = TRUE AND status = 'approved'")).map(r => r.id);
}

/** Never lets an audit failure break the request. */
export async function audit(userId: string | undefined, action: string, entityType: string, entityId?: string, details?: unknown, ip?: string) {
  try {
    await db.run('INSERT INTO audit_log (id, user_id, action, entity_type, entity_id, details, ip) VALUES (?, ?, ?, ?, ?, ?::jsonb, ?)',
      [uuidv4(), userId || null, action, entityType, entityId || null, details ? JSON.stringify(details) : null, ip || null]);
  } catch (e) { console.error('[audit]', (e as Error).message); }
}
