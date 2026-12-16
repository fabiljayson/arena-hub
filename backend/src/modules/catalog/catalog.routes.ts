import { Router } from 'express';
import { query } from '../../database/pool.js';

export const catalogRouter = Router();

catalogRouter.get('/games', async (_req, res, next) => {
  try {
    const games = await query('SELECT id, name, slug, description, image_url AS imageUrl FROM games WHERE active = 1 ORDER BY name');
    res.json({ data: games });
  } catch (e) { next(e); }
});

catalogRouter.get('/platforms', async (_req, res, next) => {
  try {
    const platforms = await query('SELECT id, name, slug FROM platforms ORDER BY name');
    res.json({ data: platforms });
  } catch (e) { next(e); }
});
