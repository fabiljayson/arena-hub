import { Router } from 'express';
import { authRouter } from '../modules/auth/auth.routes.js';
import { usersRouter } from '../modules/users/users.routes.js';
import { legalRouter } from '../modules/legal/legal.routes.js';
import { catalogRouter } from '../modules/catalog/catalog.routes.js';
import { tournamentsRouter } from '../modules/tournaments/tournaments.routes.js';
import { registrationsRouter } from '../modules/registrations/registrations.routes.js';
import { playerPassesRouter } from '../modules/player-passes/playerPasses.routes.js';
import { teamsRouter } from '../modules/teams/teams.routes.js';
import { organizerRouter } from '../modules/organizer/organizer.routes.js';
import { adminRouter } from '../modules/admin/admin.routes.js';
import { notificationsRouter } from '../modules/notifications/notifications.routes.js';
import { reportsRouter } from '../modules/reports/reports.routes.js';
import { uploadsRouter } from '../modules/uploads/uploads.routes.js';
import { tournamentMatchesRouter, matchesRouter } from '../modules/matches/matches.routes.js';
import { bracketsRouter } from '../modules/brackets/brackets.routes.js';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ data: { status: 'ok', uptime: process.uptime() } });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/legal', legalRouter);
apiRouter.use('/catalog', catalogRouter);
apiRouter.use('/tournaments', tournamentsRouter);
apiRouter.use('/tournaments', tournamentMatchesRouter);
apiRouter.use('/', bracketsRouter);
apiRouter.use('/matches', matchesRouter);
apiRouter.use('/', registrationsRouter);
apiRouter.use('/player-passes', playerPassesRouter);
apiRouter.use('/teams', teamsRouter);
apiRouter.use('/organizer', organizerRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/notifications', notificationsRouter);
apiRouter.use('/reports', reportsRouter);
apiRouter.use('/uploads', uploadsRouter);
