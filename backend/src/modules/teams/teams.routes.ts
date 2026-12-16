import { Router } from 'express';
import { z } from 'zod';
import { authenticate, optionalAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { auditLog } from '../../services/audit.service.js';
import { notFound } from '../../utils/httpError.js';
import * as svc from './teams.service.js';
import { teamCreateSchema, teamUpdateSchema, inviteSchema, transferSchema } from './teams.validators.js';

export const teamsRouter = Router();

// Public preview d'invitation (token = secret)
const tokenSchema = z.object({ token: z.string().min(10) });
teamsRouter.get('/invitations/preview', validate(tokenSchema, 'query'), async (req, res, next) => {
  try {
    const { token } = req.validatedQuery as { token: string };
    res.json({ data: await svc.previewInvitation(token) });
  } catch (e) { next(e); }
});

// ── Authentifié ─────────────────────────────────────────────────────
teamsRouter.post('/', authenticate, validate(teamCreateSchema), async (req, res, next) => {
  try {
    const data = await svc.createTeam(req.user!.id, req.validatedBody as { name: string; tag: string; gameId?: number | null });
    res.status(201).json({ data });
  } catch (e) { next(e); }
});

teamsRouter.get('/mine', authenticate, async (req, res, next) => {
  try { res.json({ data: await svc.listMine(req.user!.id) }); } catch (e) { next(e); }
});

teamsRouter.get('/invitations', authenticate, async (req, res, next) => {
  try { res.json({ data: await svc.listInvitations(req.user!.id) }); } catch (e) { next(e); }
});

teamsRouter.post('/invitations/:token/respond', authenticate, async (req, res, next) => {
  try {
    const { accept } = req.body as { accept?: boolean };
    res.json({ data: await svc.respondInvitation(req.params.token, req.user!.id, accept === true, req) });
  } catch (e) { next(e); }
});

// Réponse en-app sans token email (invitation visible dans "mes invitations")
teamsRouter.post('/invitations/by-id/:id/respond', authenticate, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw notFound('Invitation introuvable');
    const { accept } = req.body as { accept?: boolean };
    res.json({ data: await svc.respondInvitationById(id, req.user!.id, accept === true, req) });
  } catch (e) { next(e); }
});

teamsRouter.get('/:id', optionalAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw notFound('Équipe introuvable');
    res.json({ data: await svc.getTeamDetail(id) });
  } catch (e) { next(e); }
});

teamsRouter.patch('/:id', authenticate, validate(teamUpdateSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw notFound('Équipe introuvable');
    const isAdmin = req.user!.roles.includes('admin');
    res.json({ data: await svc.updateTeam(req.user!.id, id, req.validatedBody as Record<string, unknown>, isAdmin) });
  } catch (e) { next(e); }
});

teamsRouter.delete('/:id', authenticate, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw notFound('Équipe introuvable');
    res.json({ data: await svc.deleteTeam(req.user!.id, id, req.user!.roles.includes('admin')) });
  } catch (e) { next(e); }
});

teamsRouter.post('/:id/invitations', authenticate, validate(inviteSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw notFound('Équipe introuvable');
    res.status(201).json({ data: await svc.invite(req.user!.id, id, req.validatedBody as { email?: string; userId?: number }, req) });
  } catch (e) { next(e); }
});

teamsRouter.delete('/:id/members/:userId', authenticate, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const uid = Number(req.params.userId);
    if (!Number.isInteger(id) || !Number.isInteger(uid)) throw notFound('Introuvable');
    res.json({ data: await svc.removeMember(req.user!.id, id, uid, req.user!.roles.includes('admin'), req) });
  } catch (e) { next(e); }
});

teamsRouter.post('/:id/leave', authenticate, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw notFound('Équipe introuvable');
    res.json({ data: await svc.leaveTeam(req.user!.id, id, req) });
  } catch (e) { next(e); }
});

teamsRouter.post('/:id/transfer', authenticate, validate(transferSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw notFound('Équipe introuvable');
    const { newCaptainId } = req.validatedBody as { newCaptainId: number };
    res.json({ data: await svc.transferCaptain(req.user!.id, id, newCaptainId, req) });
  } catch (e) { next(e); }
});
