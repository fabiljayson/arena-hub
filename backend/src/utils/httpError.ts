export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, details?: unknown) => new HttpError(400, 'BAD_REQUEST', msg, details);
export const unauthorized = (msg = 'Authentification requise') => new HttpError(401, 'UNAUTHORIZED', msg);
export const forbidden = (msg = 'Accès refusé') => new HttpError(403, 'FORBIDDEN', msg);
export const notFound = (msg = 'Ressource introuvable') => new HttpError(404, 'NOT_FOUND', msg);
export const conflict = (msg: string) => new HttpError(409, 'CONFLICT', msg);
export const unprocessable = (msg: string, details?: unknown) => new HttpError(422, 'UNPROCESSABLE', msg, details);
