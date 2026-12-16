import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { auditLog } from '../../services/audit.service.js';
import { queryOne } from '../../database/pool.js';
import { forbidden, notFound, unprocessable } from '../../utils/httpError.js';
import * as svc from './registrations.service.js';
import { registerSchema } from '../tournaments/tournaments.validators.js';

export const registrationsRouter = Router();

// ── Joueur ──────────────────────────────────────────────────────────
registrationsRouter.post('/tournaments/:tournamentId/register', authenticate,
  validate(registerSchema), async (req, res, next) => {
    try {
      const tournamentId = Number(req.params.tournamentId);
      if (!Number.isInteger(tournamentId)) throw notFound('Tournoi introuvable');
      const input = req.validatedBody as { playerTag?: string; contact?: string; teamId?: number };
      const result = await svc.registerForTournament(req.user!.id, tournamentId, input, req);
      res.status(201).json({ data: result });
    } catch (e) { next(e); }
  });

registrationsRouter.get('/registrations/mine', authenticate, async (req, res, next) => {
  try {
    res.json({ data: await svc.listMine(req.user!.id) });
  } catch (e) { next(e); }
});

registrationsRouter.delete('/registrations/:id', authenticate, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw notFound('Inscription introuvable');
    res.json({ data: await svc.cancelRegistration(req.user!.id, id, req) });
  } catch (e) { next(e); }
});

// ── Organisateur ────────────────────────────────────────────────────
async function assertOrganizerOfRegistration(req: import('express').Request, regId: number) {
  const reg = await queryOne<{ tournament_id: number; organizer_id: number }>(
    `SELECT r.tournament_id, t.organizer_id FROM registrations r
     JOIN tournaments t ON t.id = r.tournament_id WHERE r.id = ?`, [regId]);
  if (!reg) throw notFound('Inscription introuvable');
  const isAdmin = req.user!.roles.includes('admin');
  if (!isAdmin && reg.organizer_id !== req.user!.id) throw forbidden('Tournoi non autorisé');
  return reg;
}

const checkInSchema = z.object({ method: z.enum(['manual', 'qr', 'code']).default('manual') });
const regStatusSchema = z.object({
  status: z.enum(['registered', 'waitlisted', 'rejected', 'cancelled']),
});

registrationsRouter.get('/organizer/tournaments/:id/registrations', authenticate, async (req, res, next) => {
  try {
    const tid = Number(req.params.id);
    const t = await queryOne<{ organizer_id: number }>(
      'SELECT organizer_id FROM tournaments WHERE id = ? AND deleted_at IS NULL', [tid]);
    if (!t) throw notFound('Tournoi introuvable');
    if (!req.user!.roles.includes('admin') && t.organizer_id !== req.user!.id) throw forbidden();
    res.json({ data: await svc.listForOrganizer(tid) });
  } catch (e) { next(e); }
});

registrationsRouter.post('/organizer/registrations/:id/check-in', authenticate,
  validate(checkInSchema), async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) throw notFound('Inscription introuvable');
      await assertOrganizerOfRegistration(req, id);
      const { method } = req.validatedBody as { method: 'manual' | 'qr' | 'code' };
      res.json({ data: await svc.checkIn(id, req.user!.id, method, req) });
    } catch (e) { next(e); }
  });

registrationsRouter.patch('/organizer/registrations/:id/status', authenticate,
  validate(regStatusSchema), async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) throw notFound('Inscription introuvable');
      await assertOrganizerOfRegistration(req, id);
      const { status } = req.validatedBody as { status: string };
      res.json({ data: await svc.setRegistrationStatus(id, status, req.user!.id, req) });
    } catch (e) { next(e); }
  });
