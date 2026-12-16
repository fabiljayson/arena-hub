import { Router } from 'express';
import { authRouter } from '../modules/auth/auth.routes.js';
import { usersRouter } from '../modules/users/users.routes.js';
import { legalRouter } from '../modules/legal/legal.routes.js';
import { catalogRouter } from '../modules/catalog/catalog.routes.js';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ data: { status: 'ok', uptime: process.uptime() } });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/legal', legalRouter);
apiRouter.use('/catalog', catalogRouter);
