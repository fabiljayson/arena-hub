import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { query } from '../../database/pool.js';

export const reportsRouter = Router();

const createSchema = z.object({
  targetType: z.enum(['user', 'tournament', 'match', 'team', 'registration']),
  targetId: z.string().min(1).max(64),
  reason: z.enum(['cheating', 'toxicity', 'fraud', 'harassment', 'other']),
  details: z.string().max(2000).optional(),
});

reportsRouter.post('/', optionalAuth, validate(createSchema), async (req, res, next) => {
  try {
    const { targetType, targetId, reason, details } = req.validatedBody as {
      targetType: string; targetId: string; reason: string; details?: string;
    };
    const result = await query(
      'INSERT INTO reports (reporter_id, target_type, target_id, reason, details) VALUES (?,?,?,?,?)',
      [req.user?.id ?? null, targetType, targetId, reason, details ?? null]) as unknown as { insertId: number };
    res.status(201).json({ data: { id: result.insertId } });
  } catch (e) { next(e); }
});
