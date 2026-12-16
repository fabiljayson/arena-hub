import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { query, queryOne } from '../../database/pool.js';
import { notFound } from '../../utils/httpError.js';

export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

notificationsRouter.get('/', async (req, res, next) => {
  try {
    const unreadOnly = req.query.unread === '1';
    const rows = await query(
      `SELECT id, type, title, body, data, read_at AS readAt, created_at AS createdAt
       FROM notifications WHERE user_id = ? ${unreadOnly ? 'AND read_at IS NULL' : ''}
       ORDER BY id DESC LIMIT 100`, [req.user!.id]);
    const [{ n }] = await query<{ n: number }>(
      'SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user!.id]);
    res.json({ data: { items: rows, unread: n } });
  } catch (e) { next(e); }
});

notificationsRouter.post('/:id/read', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const n = await queryOne<{ id: number }>(
      'SELECT id FROM notifications WHERE id = ? AND user_id = ?', [id, req.user!.id]);
    if (!n) throw notFound('Notification introuvable');
    await query('UPDATE notifications SET read_at = NOW() WHERE id = ?', [id]);
    res.json({ data: { read: true } });
  } catch (e) { next(e); }
});

notificationsRouter.post('/read-all', async (req, res, next) => {
  try {
    await query('UPDATE notifications SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL', [req.user!.id]);
    res.json({ data: { readAll: true } });
  } catch (e) { next(e); }
});
