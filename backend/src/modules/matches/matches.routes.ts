import { Router } from 'express';
import type { Request } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { auditLog } from '../../services/audit.service.js';
import * as svc from './matches.service.js';
import {
  createMatchSchema, updateMatchSchema, resultSchema, publishResultsSchema,
  walkoverSchema, disputeSchema, resolveDisputeSchema,
} from './matches.validators.js';

function isAdmin(req: Request) {
  return req.user!.roles.includes('admin');
}

// ── Routes scopées tournoi (public + organisateur) ─────────────────
export const tournamentMatchesRouter = Router();

tournamentMatchesRouter.get('/:id/matches', async (req, res, next) => {
  try {
    res.json({ data: await svc.listMatches(Number(req.params.id)) });
  } catch (e) { next(e); }
});

tournamentMatchesRouter.get('/:id/rankings', async (req, res, next) => {
  try {
    res.json({ data: await svc.listRankings(Number(req.params.id)) });
  } catch (e) { next(e); }
});

tournamentMatchesRouter.post('/:id/matches', authenticate, validate(createMatchSchema), async (req, res, next) => {
  try {
    const data = await svc.createMatch(
      req.user!.id, Number(req.params.id),
      req.validatedBody as Parameters<typeof svc.createMatch>[2],
      isAdmin(req), req);
    res.status(201).json({ data });
  } catch (e) { next(e); }
});

tournamentMatchesRouter.put('/:id/results', authenticate, validate(publishResultsSchema), async (req, res, next) => {
  try {
    const { results } = req.validatedBody as { results: Parameters<typeof svc.publishResults>[2] };
    res.json({ data: await svc.publishResults(req.user!.id, Number(req.params.id), results, isAdmin(req), req) });
  } catch (e) { next(e); }
});

// ── Routes match individuel ────────────────────────────────────────
export const matchesRouter = Router();

matchesRouter.get('/me', authenticate, async (req, res, next) => {
  try {
    res.json({ data: await svc.listMyMatches(req.user!.id) });
  } catch (e) { next(e); }
});

matchesRouter.patch('/:id', authenticate, validate(updateMatchSchema), async (req, res, next) => {
  try {
    res.json({ data: await svc.updateMatch(
      req.user!.id, Number(req.params.id),
      req.validatedBody as Record<string, unknown>, isAdmin(req), req) });
  } catch (e) { next(e); }
});

matchesRouter.delete('/:id', authenticate, async (req, res, next) => {
  try {
    res.json({ data: await svc.deleteMatch(req.user!.id, Number(req.params.id), isAdmin(req), req) });
  } catch (e) { next(e); }
});

matchesRouter.post('/:id/result', authenticate, validate(resultSchema), async (req, res, next) => {
  try {
    res.json({ data: await svc.submitResult(
      req.user!.id, Number(req.params.id),
      req.validatedBody as { scoreSide1: number; scoreSide2: number; note?: string },
      isAdmin(req), req) });
  } catch (e) { next(e); }
});

matchesRouter.post('/:id/walkover', authenticate, validate(walkoverSchema), async (req, res, next) => {
  try {
    res.json({ data: await svc.submitWalkover(
      req.user!.id, Number(req.params.id),
      (req.validatedBody as { winnerSide: 1 | 2 }).winnerSide,
      isAdmin(req), req) });
  } catch (e) { next(e); }
});

matchesRouter.post('/:id/validate', authenticate, async (req, res, next) => {
  try {
    res.json({ data: await svc.validateResult(req.user!.id, Number(req.params.id), isAdmin(req), req) });
  } catch (e) { next(e); }
});

matchesRouter.post('/:id/dispute', authenticate, validate(disputeSchema), async (req, res, next) => {
  try {
    res.json({ data: await svc.submitDispute(
      req.user!.id, Number(req.params.id),
      (req.validatedBody as { reason: string }).reason, req) });
  } catch (e) { next(e); }
});

matchesRouter.get('/:id/disputes', async (req, res, next) => {
  try {
    res.json({ data: await svc.listMatchDisputes(Number(req.params.id)) });
  } catch (e) { next(e); }
});

matchesRouter.post('/disputes/:disputeId/resolve', authenticate, validate(resolveDisputeSchema), async (req, res, next) => {
  try {
    const body = req.validatedBody as { decision: 'uphold' | 'overturn'; note?: string };
    res.json({ data: await svc.resolveDispute(
      req.user!.id, Number(req.params.disputeId), body.decision, body.note, isAdmin(req), req) });
  } catch (e) { next(e); }
});
