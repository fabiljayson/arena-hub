import type { Request } from 'express';
import { query } from '../database/pool.js';

/** Journalise une action sensible (admin, modération, auth). Ne jamais y mettre de secrets. */
export async function auditLog(
  req: Request,
  actorId: number | null,
  action: string,
  entityType?: string,
  entityId?: string | number | null,
  metadata?: unknown,
) {
  try {
    await query(
      `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata, ip, user_agent)
       VALUES (?,?,?,?,?,?,?)`,
      [
        actorId,
        action,
        entityType ?? null,
        entityId != null ? String(entityId) : null,
        metadata ? JSON.stringify(metadata) : null,
        req.ip ?? null,
        req.headers['user-agent']?.slice(0, 300) ?? null,
      ],
    );
  } catch (err) {
    console.error('[audit] échec journalisation', err);
  }
}
