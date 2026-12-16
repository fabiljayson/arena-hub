import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { query, queryOne, transaction } from '../../database/pool.js';
import { conflict, forbidden, notFound, unprocessable } from '../../utils/httpError.js';
import { auditLog } from '../../services/audit.service.js';
import { notifyUser } from '../../services/notify.service.js';

export const adminRouter = Router();
adminRouter.use(authenticate, requirePermission('user.manage'));

// ── Utilisateurs ────────────────────────────────────────────────────
const userListSchema = z.object({
  q: z.string().max(120).optional(),
  status: z.enum(['pending', 'active', 'suspended', 'banned']).optional(),
  role: z.enum(['player', 'organizer', 'admin']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

adminRouter.get('/users', validate(userListSchema, 'query'), async (req, res, next) => {
  try {
    const f = req.validatedQuery as { q?: string; status?: string; role?: string; page: number; limit: number };
    const where: string[] = ['u.deleted_at IS NULL'];
    const params: unknown[] = [];
    if (f.q) {
      where.push('(u.email LIKE ? OR u.username LIKE ? OR u.display_name LIKE ?)');
      const like = `%${f.q}%`; params.push(like, like, like);
    }
    if (f.status) { where.push('u.status = ?'); params.push(f.status); }
    if (f.role) { where.push('EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.name=?)'); params.push(f.role); }
    const whereSql = where.join(' AND ');
    const [{ total }] = await query<{ total: number }>(`SELECT COUNT(*) AS total FROM users u WHERE ${whereSql}`, params);
    const rows = await query(
      `SELECT u.id, u.email, u.username, u.display_name AS displayName, u.status,
              u.email_verified_at AS emailVerifiedAt, u.created_at AS createdAt, u.last_login_at AS lastLoginAt,
              (SELECT GROUP_CONCAT(r.name) FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id) AS roles
       FROM users u WHERE ${whereSql} ORDER BY u.id DESC LIMIT ? OFFSET ?`,
      [...params, f.limit, (f.page - 1) * f.limit]);
    res.json({ data: { items: rows, total, page: f.page, limit: f.limit } });
  } catch (e) { next(e); }
});

const userStatusSchema = z.object({
  status: z.enum(['active', 'suspended', 'banned']),
  reason: z.string().max(300).optional(),
});

adminRouter.patch('/users/:id/status', validate(userStatusSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { status, reason } = req.validatedBody as { status: string; reason?: string };
    if (id === req.user!.id) throw forbidden('Vous ne pouvez pas modifier votre propre compte');
    const target = await queryOne<{ id: number; status: string }>('SELECT id, status FROM users WHERE id = ? AND deleted_at IS NULL', [id]);
    if (!target) throw notFound('Utilisateur introuvable');
    await query('UPDATE users SET status = ? WHERE id = ?', [status, id]);
    if (status !== 'active') {
      await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [id]);
    }
    await notifyUser(id, 'account.status', 'Statut de compte mis à jour',
      reason ?? `Votre compte est désormais : ${status}.`, {});
    await auditLog(req, req.user!.id, `admin.user.${status}`, 'user', id, { reason });
    res.json({ data: { id, status } });
  } catch (e) { next(e); }
});

// Rôles d'un utilisateur (admin only)
const rolesSchema = z.object({ roles: z.array(z.enum(['player', 'organizer', 'admin'])).max(3) });
adminRouter.put('/users/:id/roles', requirePermission('settings.manage'), validate(rolesSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { roles } = req.validatedBody as { roles: string[] };
    if (id === req.user!.id && !roles.includes('admin')) throw forbidden('Impossible de retirer votre propre rôle admin');
    const target = await queryOne('SELECT id FROM users WHERE id = ? AND deleted_at IS NULL', [id]);
    if (!target) throw notFound('Utilisateur introuvable');
    await transaction(async (conn) => {
      await conn.query('DELETE FROM user_roles WHERE user_id = ?', [id]);
      for (const r of roles) {
        const [role] = await conn.query('SELECT id FROM roles WHERE name=?', [r]);
        if ((role as { id: number }[])[0]) {
          await conn.query('INSERT INTO user_roles (user_id, role_id) VALUES (?,?)', [id, (role as { id: number }[])[0].id]);
        }
      }
    });
    await auditLog(req, req.user!.id, 'admin.user.roles', 'user', id, { roles });
    res.json({ data: { id, roles } });
  } catch (e) { next(e); }
});

// ── Tournois : modération ───────────────────────────────────────────
adminRouter.get('/tournaments', async (req, res, next) => {
  try {
    const status = req.query.status as string | undefined;
    const moderation = req.query.moderation as string | undefined;
    const where: string[] = ['t.deleted_at IS NULL'];
    const params: unknown[] = [];
    if (status) { where.push('t.status = ?'); params.push(status); }
    if (moderation) { where.push('t.moderation_status = ?'); params.push(moderation); }
    const rows = await query(
      `SELECT t.id, t.slug, t.title, t.status, t.moderation_status AS moderationStatus,
              t.is_featured AS isFeatured, t.created_at AS createdAt,
              u.display_name AS organizerName, g.name AS gameName, g.slug AS gameSlug
       FROM tournaments t JOIN users u ON u.id=t.organizer_id JOIN games g ON g.id=t.game_id
       WHERE ${where.join(' AND ')} ORDER BY t.id DESC LIMIT 200`, params);
    res.json({ data: rows });
  } catch (e) { next(e); }
});

const moderationSchema = z.object({
  action: z.enum(['approve', 'reject', 'reset']),
  note: z.string().max(500).optional(),
});

adminRouter.post('/tournaments/:id/moderation', requirePermission('tournament.moderate'),
  validate(moderationSchema), async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const { action, note } = req.validatedBody as { action: string; note?: string };
      const t = await queryOne<{ id: number; status: string }>(
        'SELECT id, status FROM tournaments WHERE id = ? AND deleted_at IS NULL', [id]);
      if (!t) throw notFound('Tournoi introuvable');
      if (action === 'reset') {
        await query(`UPDATE tournaments SET moderation_status='none', moderation_note=NULL WHERE id=?`, [id]);
      } else {
        const ms = action === 'approve' ? 'approved' : 'rejected';
        await query(`UPDATE tournaments SET moderation_status=?, moderation_note=? WHERE id=?`, [ms, note ?? null, id]);
        if (ms === 'rejected' && ['published', 'registration_open'].includes(t.status)) {
          await query(`UPDATE tournaments SET status='draft' WHERE id=?`, [id]);
        }
      }
      await auditLog(req, req.user!.id, `admin.tournament.moderation.${action}`, 'tournament', id, { note });
      res.json({ data: { id, moderation: action } });
    } catch (e) { next(e); }
  });

// ── Signalements ────────────────────────────────────────────────────
adminRouter.get('/reports', requirePermission('report.manage'), async (req, res, next) => {
  try {
    const status = req.query.status as string | undefined;
    const where = status ? 'WHERE r.status = ?' : '';
    const params = status ? [status] : [];
    const rows = await query(
      `SELECT r.id, r.target_type AS targetType, r.target_id AS targetId, r.reason, r.details,
              r.status, r.created_at AS createdAt, r.resolved_at AS resolvedAt, r.resolution,
              u.username AS reporterName, ru.display_name AS resolverName
       FROM reports r
       LEFT JOIN users u ON u.id = r.reporter_id
       LEFT JOIN users ru ON ru.id = r.resolved_by
       ${where} ORDER BY r.status='open' DESC, r.id DESC LIMIT 200`, params);
    res.json({ data: rows });
  } catch (e) { next(e); }
});

const reportSchema = z.object({
  status: z.enum(['reviewing', 'resolved', 'dismissed']),
  resolution: z.string().max(500).optional(),
});

adminRouter.patch('/reports/:id', requirePermission('report.manage'), validate(reportSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { status, resolution } = req.validatedBody as { status: string; resolution?: string };
    const rep = await queryOne('SELECT id FROM reports WHERE id = ?', [id]);
    if (!rep) throw notFound('Signalement introuvable');
    await query(
      `UPDATE reports SET status=?, resolved_by=?, resolved_at=NOW(), resolution=? WHERE id=?`,
      [status, req.user!.id, resolution ?? null, id]);
    await auditLog(req, req.user!.id, `admin.report.${status}`, 'report', id);
    res.json({ data: { id, status } });
  } catch (e) { next(e); }
});

// ── Journal d'audit ─────────────────────────────────────────────────
adminRouter.get('/audit-logs', requirePermission('audit.view'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const actor = req.query.actorId ? Number(req.query.actorId) : null;
    const where = actor ? 'WHERE a.actor_id = ?' : '';
    const params = actor ? [actor] : [];
    const rows = await query(
      `SELECT a.id, a.action, a.entity_type AS entityType, a.entity_id AS entityId,
              a.metadata, a.ip, a.created_at AS createdAt, u.username AS actorName
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
       ${where} ORDER BY a.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit]);
    res.json({ data: rows });
  } catch (e) { next(e); }
});

// ── Candidatures organisateur ───────────────────────────────────────
adminRouter.get('/organizer-applications', requirePermission('user.manage'), async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT oa.id, oa.org_name AS orgName, oa.description, oa.status, oa.review_note AS reviewNote,
              oa.created_at AS createdAt, oa.reviewed_at AS reviewedAt,
              u.id AS userId, u.username, u.display_name AS displayName, u.email
       FROM organizer_applications oa JOIN users u ON u.id = oa.user_id
       ORDER BY oa.status='pending' DESC, oa.id DESC LIMIT 200`);
    res.json({ data: rows });
  } catch (e) { next(e); }
});

const orgReviewSchema = z.object({
  action: z.enum(['approve', 'reject']),
  note: z.string().max(500).optional(),
});

adminRouter.post('/organizer-applications/:id/review', requirePermission('user.manage'),
  validate(orgReviewSchema), async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const { action, note } = req.validatedBody as { action: 'approve' | 'reject'; note?: string };
      const app = await queryOne<{ id: number; user_id: number; status: string }>(
        'SELECT id, user_id, status FROM organizer_applications WHERE id = ?', [id]);
      if (!app) throw notFound('Candidature introuvable');
      if (app.status !== 'pending') throw unprocessable('Candidature déjà traitée');

      await transaction(async (conn) => {
        const status = action === 'approve' ? 'approved' : 'rejected';
        await conn.query(
          `UPDATE organizer_applications SET status=?, reviewed_by=?, reviewed_at=NOW(), review_note=? WHERE id=?`,
          [status, req.user!.id, note ?? null, id]);
        if (action === 'approve') {
          const [role] = await conn.query('SELECT id FROM roles WHERE name=?', ['organizer']);
          await conn.query(
            'INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (?,?)',
            [app.user_id, (role as { id: number }[])[0].id]);
        }
      });
      await notifyUser(app.user_id,
        action === 'approve' ? 'organizer.approved' : 'organizer.rejected',
        action === 'approve' ? 'Candidature organisateur approuvée' : 'Candidature organisateur refusée',
        note ?? null, { applicationId: id });
      await auditLog(req, req.user!.id, `organizer.application.${action}`, 'organizer_application', id);
      res.json({ data: { status: action === 'approve' ? 'approved' : 'rejected' } });
    } catch (e) { next(e); }
  });

// ── Analytics plateforme ────────────────────────────────────────────
adminRouter.get('/analytics', async (_req, res, next) => {
  try {
    const [u] = await query<{ total: number; active: number; organizers: number }>(
      `SELECT COUNT(*) AS total,
              SUM(status='active') AS active,
              (SELECT COUNT(DISTINCT ur.user_id) FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE r.name='organizer') AS organizers
       FROM users WHERE deleted_at IS NULL`);
    const t = await query<{ status: string; n: number }>(
      'SELECT status, COUNT(*) AS n FROM tournaments WHERE deleted_at IS NULL GROUP BY status');
    const [r] = await query<{ regs: number; passes: number }>(
      `SELECT (SELECT COUNT(*) FROM registrations) AS regs, (SELECT COUNT(*) FROM player_passes) AS passes`);
    const [p] = await query<{ reports: number }>('SELECT COUNT(*) AS reports FROM reports WHERE status = \'open\'');
    res.json({
      data: {
        users: u, tournamentsByStatus: Object.fromEntries(t.map((x) => [x.status, x.n])),
        registrations: r.regs, playerPasses: r.passes, openReports: p.reports,
      },
    });
  } catch (e) { next(e); }
});
