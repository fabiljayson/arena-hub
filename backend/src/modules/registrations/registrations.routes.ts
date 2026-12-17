import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { queryOne } from '../../database/pool.js';
import { forbidden, notFound } from '../../utils/httpError.js';
import * as svc from './registrations.service.js';
import { registerSchema } from '../tournaments/tournaments.validators.js';
import { REGISTRATION_STATUSES } from '../tournaments/tournaments.validators.js';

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

async function assertOrganizerOfTournament(req: import('express').Request, tournamentId: number) {
  const t = await queryOne<{ organizer_id: number }>(
    'SELECT organizer_id FROM tournaments WHERE id = ? AND deleted_at IS NULL', [tournamentId]);
  if (!t) throw notFound('Tournoi introuvable');
  if (!req.user!.roles.includes('admin') && t.organizer_id !== req.user!.id) throw forbidden('Tournoi non autorisé');
  return t;
}

const checkInSchema = z.object({ method: z.enum(['manual', 'qr', 'code']).default('manual') });
const regStatusSchema = z.object({
  status: z.enum(REGISTRATION_STATUSES),
  reason: z.string().max(500).optional(),
}).refine(
  (v) => !['rejected', 'disqualified'].includes(v.status) || Boolean(v.reason?.trim()),
  { message: 'Un motif est requis pour rejeter ou disqualifier', path: ['reason'] },
);
const batchCheckInSchema = z.object({
  registrationIds: z.array(z.number().int().positive()).min(1).max(500),
  method: z.enum(['manual', 'qr', 'code']).default('manual'),
});
const participantsQuerySchema = z.object({
  q: z.string().max(120).optional(),
  status: z.enum(REGISTRATION_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

registrationsRouter.get('/organizer/tournaments/:id/registrations', authenticate, async (req, res, next) => {
  try {
    const tid = Number(req.params.id);
    await assertOrganizerOfTournament(req, tid);
    res.json({ data: await svc.listForOrganizer(tid) });
  } catch (e) { next(e); }
});

// Liste participants paginée + recherche (organisateur/admin)
registrationsRouter.get('/tournaments/:id/participants', authenticate,
  validate(participantsQuerySchema, 'query'), async (req, res, next) => {
    try {
      const tid = Number(req.params.id);
      if (!Number.isInteger(tid)) throw notFound('Tournoi introuvable');
      await assertOrganizerOfTournament(req, tid);
      res.json({ data: await svc.listParticipants(tid, req.validatedQuery as svc.ParticipantQuery) });
    } catch (e) { next(e); }
  });

// Export CSV des participants (organisateur/admin)
registrationsRouter.get('/tournaments/:id/participants/export', authenticate, async (req, res, next) => {
  try {
    const tid = Number(req.params.id);
    if (!Number.isInteger(tid)) throw notFound('Tournoi introuvable');
    await assertOrganizerOfTournament(req, tid);
    const csv = await svc.exportParticipantsCsv(tid);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="participants-${tid}.csv"`);
    res.send('﻿' + csv);
  } catch (e) { next(e); }
});

// Check-in unitaire (existant)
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

// Check-in en lot pour un tournoi
registrationsRouter.post('/tournaments/:id/check-in', authenticate,
  validate(batchCheckInSchema), async (req, res, next) => {
    try {
      const tid = Number(req.params.id);
      if (!Number.isInteger(tid)) throw notFound('Tournoi introuvable');
      await assertOrganizerOfTournament(req, tid);
      const { registrationIds, method } = req.validatedBody as { registrationIds: number[]; method: 'manual' | 'qr' | 'code' };
      res.json({ data: await svc.batchCheckIn(tid, registrationIds, req.user!.id, method, req) });
    } catch (e) { next(e); }
  });

// Changement de statut (approbation, rejet+motif, annulation, disqualification)
// Chemins alias : /organizer/registrations/:id/status (legacy) et /registrations/:id/status
async function handleSetStatus(req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw notFound('Inscription introuvable');
    await assertOrganizerOfRegistration(req, id);
    const { status, reason } = req.validatedBody as { status: string; reason?: string };
    res.json({ data: await svc.setRegistrationStatus(id, status, reason, req.user!.id, req) });
  } catch (e) { next(e); }
}

registrationsRouter.patch('/organizer/registrations/:id/status', authenticate,
  validate(regStatusSchema), handleSetStatus);
registrationsRouter.patch('/registrations/:id/status', authenticate,
  validate(regStatusSchema), handleSetStatus);
