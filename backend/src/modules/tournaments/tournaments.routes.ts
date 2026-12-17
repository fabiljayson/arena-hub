import { Router } from 'express';
import { authenticate, requirePermission, optionalAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { auditLog } from '../../services/audit.service.js';
import { queryOne } from '../../database/pool.js';
import { notFound, unprocessable } from '../../utils/httpError.js';
import * as svc from './tournaments.service.js';
import { listForOrganizer } from '../registrations/registrations.service.js';
import {
  listQuerySchema, tournamentCreateSchema, tournamentUpdateSchema, statusTransitionSchema,
  closeRegistrationSchema,
} from './tournaments.validators.js';

export const tournamentsRouter = Router();

// ── Public ──────────────────────────────────────────────────────────
tournamentsRouter.get('/', validate(listQuerySchema, 'query'), async (req, res, next) => {
  try {
    const f = req.validatedQuery as Parameters<typeof svc.listTournaments>[0];
    res.json({ data: await svc.listTournaments(f) });
  } catch (e) { next(e); }
});

tournamentsRouter.get('/:idOrSlug', optionalAuth, async (req, res, next) => {
  try {
    res.json({ data: await svc.getTournamentDetail(req.params.idOrSlug, req.user?.id) });
  } catch (e) { next(e); }
});

// ── Organisateur ────────────────────────────────────────────────────
tournamentsRouter.post('/', authenticate, requirePermission('tournament.create'),
  validate(tournamentCreateSchema), async (req, res, next) => {
    try {
      const data = await svc.createTournament(req.user!.id, req.validatedBody as Record<string, unknown>);
      await auditLog(req, req.user!.id, 'tournament.create', 'tournament', (data as unknown as {id:number}).id);
      res.status(201).json({ data });
    } catch (e) { next(e); }
  });

tournamentsRouter.get('/mine/list', authenticate, requirePermission('tournament.manage'), async (req, res, next) => {
  try {
    res.json({ data: await svc.listMine(req.user!.id, req.user!.roles.includes('admin')) });
  } catch (e) { next(e); }
});

// Gère un tournoi possédé (owner ou admin)
async function ownedId(req: import('express').Request, isAdmin: boolean): Promise<number> {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw notFound('Tournoi introuvable');
  await svc.getOwnedTournament(req.user!.id, id, isAdmin);
  return id;
}

tournamentsRouter.get('/:id/manage', authenticate, async (req, res, next) => {
  try {
    const isAdmin = req.user!.roles.includes('admin');
    const id = await ownedId(req, isAdmin);
    const detail = await svc.getTournamentDetail(String(id));
    const registrations = await listForOrganizer(id);
    res.json({ data: { ...detail, registrations } });
  } catch (e) { next(e); }
});

tournamentsRouter.patch('/:id', authenticate, validate(tournamentUpdateSchema), async (req, res, next) => {
  try {
    const isAdmin = req.user!.roles.includes('admin');
    const id = await ownedId(req, isAdmin);
    const data = await svc.updateTournament(req.user!.id, id, req.validatedBody as Record<string, unknown>, isAdmin);
    await auditLog(req, req.user!.id, 'tournament.update', 'tournament', id);
    res.json({ data });
  } catch (e) { next(e); }
});

tournamentsRouter.post('/:id/status', authenticate, validate(statusTransitionSchema), async (req, res, next) => {
  try {
    const isAdmin = req.user!.roles.includes('admin');
    const id = await ownedId(req, isAdmin);
    const { status, reason } = req.validatedBody as { status: string; reason?: string };
    res.json({ data: await svc.transitionStatus(req.user!.id, id, status, isAdmin, req, reason) });
  } catch (e) { next(e); }
});

// Clôture manuelle des inscriptions
tournamentsRouter.post('/:id/close-registration', authenticate,
  validate(closeRegistrationSchema), async (req, res, next) => {
    try {
      const isAdmin = req.user!.roles.includes('admin');
      const id = await ownedId(req, isAdmin);
      const { reason } = req.validatedBody as { reason?: string };
      res.json({ data: await svc.closeRegistration(req.user!.id, id, isAdmin, req, reason) });
    } catch (e) { next(e); }
  });

tournamentsRouter.delete('/:id', authenticate, async (req, res, next) => {
  try {
    const isAdmin = req.user!.roles.includes('admin');
    const id = await ownedId(req, isAdmin);
    const t = await svc.getOwnedTournament(req.user!.id, id, isAdmin);
    if (!['draft', 'published'].includes(t.status)) {
      throw unprocessable('Seuls les tournois draft/published peuvent être supprimés');
    }
    await queryOne('UPDATE tournaments SET deleted_at = NOW() WHERE id = ?', [id]);
    await auditLog(req, req.user!.id, 'tournament.delete', 'tournament', id);
    res.json({ data: { deleted: true } });
  } catch (e) { next(e); }
});
