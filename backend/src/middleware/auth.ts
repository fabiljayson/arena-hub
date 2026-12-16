import type { Request, Response, NextFunction } from 'express';
import { unauthorized, forbidden } from '../utils/httpError.js';
import { verifyAccessToken, type AccessTokenPayload } from '../utils/tokens.js';
import { queryOne } from '../database/pool.js';

export interface AuthUser extends AccessTokenPayload {
  id: number;
  email: string;
  displayName: string;
  status: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw unauthorized();

    const payload = verifyAccessToken(token);
    const user = await queryOne<{
      id: number; email: string; username: string; display_name: string; status: string;
    }>(
      'SELECT id, email, username, display_name, status FROM users WHERE id = ? AND deleted_at IS NULL',
      [payload.sub],
    );
    if (!user) throw unauthorized('Compte introuvable');
    if (user.status === 'suspended' || user.status === 'banned') {
      throw forbidden('Compte suspendu ou banni');
    }

    const roleRows = await queryOne<{ roles: string }>(
      `SELECT GROUP_CONCAT(r.name) AS roles
       FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?`,
      [user.id],
    );

    req.user = {
      id: user.id,
      sub: user.id,
      username: user.username,
      email: user.email,
      displayName: user.display_name,
      status: user.status,
      roles: roleRows?.roles ? roleRows.roles.split(',') : [],
    };
    next();
  } catch (err) {
    next(err instanceof Error && 'status' in err ? err : unauthorized('Jeton invalide ou expiré'));
  }
}

/** Authentifie si un Bearer token est présent, sinon continue sans user. */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next();
  try {
    await authenticate(req, _res, next);
  } catch {
    req.user = undefined;
    next();
  }
}

/** Exige au moins un des rôles donnés. */
export function requireRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthorized());
    if (!roles.some((r) => req.user!.roles.includes(r))) return next(forbidden());
    next();
  };
}

/** Exige une permission (via jointure roles → permissions). */
export function requirePermission(code: string) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.user) throw unauthorized();
      const row = await queryOne<{ ok: number }>(
        `SELECT 1 AS ok
         FROM user_roles ur
         JOIN role_permissions rp ON rp.role_id = ur.role_id
         JOIN permissions p ON p.id = rp.permission_id
         WHERE ur.user_id = ? AND p.code = ?
         LIMIT 1`,
        [req.user.id, code],
      );
      if (!row) throw forbidden(`Permission requise : ${code}`);
      next();
    } catch (err) {
      next(err);
    }
  };
}
