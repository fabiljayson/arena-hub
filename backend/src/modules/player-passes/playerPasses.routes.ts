import { Router } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { authenticate, optionalAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { query } from '../../database/pool.js';
import { verifyPass } from '../registrations/registrations.service.js';

export const playerPassesRouter = Router();

const verifySchema = z.object({ code: z.string().min(4).max(20) });

// Anti-énumération : le Pass est à deviner, on bride fortement la vérification
const verifyLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Trop de tentatives, réessayez dans une minute' } },
});

// Vérification publique d'un Pass (ne révèle que le nécessaire)
playerPassesRouter.get('/verify', verifyLimiter, validate(verifySchema, 'query'), async (req, res, next) => {
  try {
    const { code } = req.validatedQuery as { code: string };
    res.json({ data: await verifyPass(code) });
  } catch (e) { next(e); }
});

// Pass de l'utilisateur connecté
playerPassesRouter.get('/mine', authenticate, async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT pp.code, pp.issued_at AS issuedAt, pp.revoked_at AS revokedAt,
              r.id AS registrationId, r.status AS registrationStatus,
              t.id AS tournamentId, t.slug AS tournamentSlug, t.title AS tournamentTitle,
              t.status AS tournamentStatus, t.starts_at AS startsAt, g.name AS gameName, g.slug AS gameSlug,
              tm.name AS teamName, tm.tag AS teamTag
       FROM player_passes pp
       JOIN registrations r ON r.id = pp.registration_id
       JOIN tournaments t ON t.id = pp.tournament_id
       JOIN games g ON g.id = t.game_id
       LEFT JOIN teams tm ON tm.id = r.team_id
       WHERE pp.user_id = ? AND t.deleted_at IS NULL
       ORDER BY pp.issued_at DESC`, [req.user!.id]);
    res.json({ data: rows });
  } catch (e) { next(e); }
});
