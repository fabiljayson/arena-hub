import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { query, queryOne } from '../../database/pool.js';
import { notFound } from '../../utils/httpError.js';

export const legalRouter = Router();

const listSchema = z.object({
  type: z.enum(['privacy', 'terms', 'confidentiality']).optional(),
  locale: z.enum(['en', 'fr']).default('fr'),
});

// Dernières versions des documents légaux (public)
legalRouter.get('/documents', validate(listSchema, 'query'), async (req, res, next) => {
  try {
    const { type, locale } = req.validatedQuery as { type?: string; locale: string };
    const rows = await query(
      `SELECT d.id, d.type, d.version, d.locale, d.title, d.body, d.published_at AS publishedAt
       FROM legal_documents d
       JOIN (SELECT type, locale, MAX(id) AS mid FROM legal_documents
             WHERE locale = ? ${type ? 'AND type = ?' : ''} GROUP BY type, locale) latest
         ON latest.mid = d.id
       ORDER BY d.type`,
      type ? [locale, type] : [locale],
    );
    res.json({ data: rows });
  } catch (e) { next(e); }
});

legalRouter.get('/documents/:id', async (req, res, next) => {
  try {
    const doc = await queryOne(
      'SELECT id, type, version, locale, title, body, published_at AS publishedAt FROM legal_documents WHERE id = ?',
      [req.params.id],
    );
    if (!doc) throw notFound('Document introuvable');
    res.json({ data: doc });
  } catch (e) { next(e); }
});
