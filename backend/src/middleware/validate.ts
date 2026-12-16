import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { badRequest } from '../utils/httpError.js';

/** Valide req.body (ou req.query si source='query') avec un schéma Zod. */
export function validate<T extends z.ZodTypeAny>(schema: T, source: 'body' | 'query' | 'params' = 'body') {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      return next(badRequest('Données invalides', result.error.flatten()));
    }
    (req as unknown as Record<string, unknown>)[source === 'body' ? 'validatedBody' : source === 'query' ? 'validatedQuery' : 'validatedParams'] = result.data;
    next();
  };
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      validatedBody?: unknown;
      validatedQuery?: unknown;
      validatedParams?: unknown;
    }
  }
}
