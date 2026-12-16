import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { query, queryOne } from '../../database/pool.js';
import { conflict, notFound } from '../../utils/httpError.js';

export const usersRouter = Router();
usersRouter.use(authenticate);

const updateMeSchema = z.object({
  displayName: z.string().min(2).max(80).optional(),
  avatarUrl: z.string().url().max(500).optional().nullable(),
  username: z.string().min(3).max(32).regex(/^[a-zA-Z0-9_.-]+$/).optional(),
});

usersRouter.get('/me', async (req, res, next) => {
  try {
    const user = await queryOne<Record<string, unknown>>(
      `SELECT id, email, username, display_name AS displayName, avatar_url AS avatarUrl,
              status, email_verified_at AS emailVerifiedAt, created_at AS createdAt
       FROM users WHERE id = ?`, [req.user!.id],
    );
    res.json({ data: { ...user, roles: req.user!.roles } });
  } catch (e) { next(e); }
});

usersRouter.patch('/me', validate(updateMeSchema), async (req, res, next) => {
  try {
    const body = req.validatedBody as { displayName?: string; avatarUrl?: string | null; username?: string };
    if (body.username) {
      const taken = await queryOne('SELECT id FROM users WHERE username = ? AND id <> ?', [body.username, req.user!.id]);
      if (taken) throw conflict('Pseudo déjà utilisé');
    }
    await query(
      `UPDATE users SET
         display_name = COALESCE(?, display_name),
         avatar_url   = COALESCE(?, avatar_url),
         username     = COALESCE(?, username)
       WHERE id = ?`,
      [body.displayName ?? null, body.avatarUrl === undefined ? null : body.avatarUrl, body.username ?? null, req.user!.id],
    );
    // COALESCE empêche de mettre avatar à NULL — gestion explicite si besoin
    const user = await queryOne(
      `SELECT id, email, username, display_name AS displayName, avatar_url AS avatarUrl,
              status, email_verified_at AS emailVerifiedAt
       FROM users WHERE id = ?`, [req.user!.id],
    );
    res.json({ data: user });
  } catch (e) { next(e); }
});

const acceptSchema = z.object({
  type: z.enum(['privacy', 'terms', 'confidentiality']),
  locale: z.enum(['en', 'fr']).default('fr'),
});

// Accepte la dernière version publiée d'un document légal
usersRouter.post('/me/legal-acceptances', validate(acceptSchema), async (req, res, next) => {
  try {
    const { type, locale } = req.validatedBody as { type: string; locale: string };
    const doc = await queryOne<{ id: number; version: string }>(
      `SELECT id, version FROM legal_documents
       WHERE type = ? AND locale = ? ORDER BY published_at DESC, id DESC LIMIT 1`,
      [type, locale],
    );
    if (!doc) throw notFound('Document légal introuvable');
    await query(
      `INSERT IGNORE INTO legal_acceptances (user_id, document_id, ip, user_agent) VALUES (?,?,?,?)`,
      [req.user!.id, doc.id, req.ip ?? null, req.headers['user-agent']?.slice(0, 300) ?? null],
    );
    res.status(201).json({ data: { accepted: true, documentId: doc.id, version: doc.version } });
  } catch (e) { next(e); }
});

// Statut des acceptations légales de l'utilisateur
usersRouter.get('/me/legal-status', async (req, res, next) => {
  try {
    const rows = await query<{ type: string; version: string; locale: string; accepted_at: Date }>(
      `SELECT d.type, d.version, d.locale, la.accepted_at
       FROM legal_documents d
       JOIN legal_acceptances la ON la.document_id = d.id AND la.user_id = ?
       WHERE (d.type, d.locale, d.version) IN (
         SELECT type, locale, MAX(version) FROM legal_documents GROUP BY type, locale
       )`,
      [req.user!.id],
    );
    res.json({ data: rows });
  } catch (e) { next(e); }
});
