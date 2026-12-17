import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { env } from './config/env.js';
import { apiRouter } from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { pool } from './database/pool.js';
import { startNotificationWorker } from './services/jobQueue.service.js';

const app = express();
const API_PREFIX = env.API_PREFIX;

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({
  origin: env.CORS_ORIGIN.split(','),
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

const limiter = rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false });
app.use(limiter);

// Fichiers uploadés (hors préfixe API : /uploads/<fichier>)
app.use('/uploads', express.static(resolve(env.UPLOAD_DIR), { maxAge: '7d', immutable: true }));

app.use(API_PREFIX, apiRouter);

app.use(notFoundHandler);
app.use(errorHandler);

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

let server: ReturnType<typeof app.listen> | undefined;
if (isMain) {
  server = app.listen(env.PORT, () => {
    console.log(`[arena-hub] API listening on http://localhost:${env.PORT}${API_PREFIX}`);
  });
  startNotificationWorker();
}

async function shutdown(signal: string) {
  console.log(`[arena-hub] ${signal} reçu — arrêt…`);
  if (server) {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  } else {
    await pool.end();
    process.exit(0);
  }
}
if (isMain) {
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => void shutdown(sig));
  }
}

export { app };
