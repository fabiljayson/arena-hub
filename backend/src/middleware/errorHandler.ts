import type { Request, Response, NextFunction } from 'express';
import { HttpError } from '../utils/httpError.js';
import { isProd } from '../config/env.js';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
    });
  }
  // Erreurs mysql2 connues
  const e = err as { code?: string; errno?: number; sqlMessage?: string };
  if (e?.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ error: { code: 'CONFLICT', message: 'Une ressource avec cette valeur existe déjà' } });
  }
  if (typeof e?.code === 'string' && e.code.startsWith('LIMIT_')) {
    return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Fichier trop volumineux' } });
  }
  console.error('[error]', err);
  res.status(500).json({
    error: { code: 'INTERNAL', message: isProd ? 'Erreur interne du serveur' : String(err) },
  });
}

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route introuvable' } });
}
