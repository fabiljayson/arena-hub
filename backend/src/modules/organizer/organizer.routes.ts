import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { query, queryOne } from '../../database/pool.js';
import { conflict, unprocessable } from '../../utils/httpError.js';
import { auditLog } from '../../services/audit.service.js';

export const organizerRouter = Router();

const applySchema = z.object({
  orgName: z.string().min(2).max(120),
  description: z.string().max(2000).optional(),
});

// Candidature organisateur (joueur authentifié)
organizerRouter.post('/apply', authenticate, validate(applySchema), async (req, res, next) => {
  try {
    const { orgName, description } = req.validatedBody as { orgName: string; description?: string };
    const existing = await queryOne<{ status: string }>(
      'SELECT status FROM organizer_applications WHERE user_id = ?', [req.user!.id]);
    if (existing && existing.status === 'pending') throw conflict('Candidature déjà en attente');
    if (existing && existing.status === 'approved') throw unprocessable('Vous êtes déjà organisateur');
    if (existing) {
      await query(
        `UPDATE organizer_applications SET org_name=?, description=?, status='pending',
           reviewed_by=NULL, reviewed_at=NULL, review_note=NULL WHERE user_id=?`,
        [orgName, description ?? null, req.user!.id]);
    } else {
      await query(
        'INSERT INTO organizer_applications (user_id, org_name, description) VALUES (?,?,?)',
        [req.user!.id, orgName, description ?? null]);
    }
    await auditLog(req, req.user!.id, 'organizer.apply', 'organizer_application', req.user!.id);
    res.status(201).json({ data: { status: 'pending' } });
  } catch (e) { next(e); }
});

organizerRouter.get('/application', authenticate, async (req, res, next) => {
  try {
    const app = await queryOne(
      `SELECT id, org_name AS orgName, description, status, review_note AS reviewNote,
              created_at AS createdAt, reviewed_at AS reviewedAt
       FROM organizer_applications WHERE user_id = ?`, [req.user!.id]);
    res.json({ data: app ?? null });
  } catch (e) { next(e); }
});
