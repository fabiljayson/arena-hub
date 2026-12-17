import { Router } from 'express';
import { z } from 'zod';
import { authenticate, optionalAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { queryOne } from '../../database/pool.js';
import { forbidden, notFound } from '../../utils/httpError.js';
import * as svc from './brackets.service.js';

export const bracketsRouter = Router();

const seedingSchema = z.object({
  seedingMethod: z.enum(['standard', 'snake', 'random']).default('standard'),
});

async function assertOrganizer(req: import('express').Request, tournamentId: number) {
  const t = await queryOne<{ organizer_id: number }>(
    'SELECT organizer_id FROM tournaments WHERE id = ? AND deleted_at IS NULL', [tournamentId]);
  if (!t) throw notFound('Tournoi introuvable');
  if (!req.user!.roles.includes('admin') && t.organizer_id !== req.user!.id) throw forbidden('Tournoi non autorisé');
  return t;
}

// Aperçu sans persistance
bracketsRouter.post('/tournaments/:id/bracket/preview', authenticate,
  validate(seedingSchema), async (req, res, next) => {
    try {
      const tid = Number(req.params.id);
      if (!Number.isInteger(tid)) throw notFound('Tournoi introuvable');
      await assertOrganizer(req, tid);
      const { seedingMethod } = req.validatedBody as { seedingMethod: 'standard' | 'snake' | 'random' };
      res.json({ data: await svc.previewBracket(tid, seedingMethod) });
    } catch (e) { next(e); }
  });

// Génère le draft (idempotent : renvoie le draft existant)
bracketsRouter.post('/tournaments/:id/bracket/generate', authenticate,
  validate(seedingSchema), async (req, res, next) => {
    try {
      const tid = Number(req.params.id);
      if (!Number.isInteger(tid)) throw notFound('Tournoi introuvable');
      await assertOrganizer(req, tid);
      const { seedingMethod } = req.validatedBody as { seedingMethod: 'standard' | 'snake' | 'random' };
      res.json({ data: await svc.generateDraft(tid, seedingMethod, req.user!.id, req) });
    } catch (e) { next(e); }
  });

// Confirme : matérialise les matchs + passe le tournoi en bracket_generated
bracketsRouter.post('/tournaments/:id/bracket/confirm', authenticate, async (req, res, next) => {
  try {
    const tid = Number(req.params.id);
    if (!Number.isInteger(tid)) throw notFound('Tournoi introuvable');
    await assertOrganizer(req, tid);
    res.json({ data: await svc.confirmBracket(tid, req.user!.id, req) });
  } catch (e) { next(e); }
});

// Dernier bracket + matchs — public si confirmé, draft réservé à l'organisateur
bracketsRouter.get('/tournaments/:id/bracket', optionalAuth, async (req, res, next) => {
  try {
    const tid = Number(req.params.id);
    if (!Number.isInteger(tid)) throw notFound('Tournoi introuvable');
    const data = await svc.getBracket(tid, req.user ?? null);
    res.json({ data });
  } catch (e) { next(e); }
});
