import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { auditLog } from '../../services/audit.service.js';
import { isProd } from '../../config/env.js';
import * as auth from './auth.service.js';
import {
  registerSchema, loginSchema, forgotPasswordSchema, resetPasswordSchema, verifyEmailSchema,
} from './auth.validators.js';

export const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Trop de tentatives, réessayez dans une minute' } },
});

const REFRESH_COOKIE = 'ah_refresh';
const cookieBase = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: isProd,
  path: '/api/v1/auth',
};

function setRefreshCookie(res: import('express').Response, token: string, expires: Date) {
  res.cookie(REFRESH_COOKIE, token, { ...cookieBase, expires });
}
function clearRefreshCookie(res: import('express').Response) {
  res.clearCookie(REFRESH_COOKIE, cookieBase);
}

function ok(res: import('express').Response, data: unknown, status = 200) {
  return res.status(status).json({ data });
}

authRouter.post('/register', authLimiter, validate(registerSchema), async (req, res, next) => {
  try {
    const body = req.validatedBody as Parameters<typeof auth.register>[0];
    const result = await auth.register(body, req);
    await auditLog(req, result.user.id, 'auth.register', 'user', result.user.id);
    ok(res, result, 201);
  } catch (e) { next(e); }
});

authRouter.post('/login', authLimiter, validate(loginSchema), async (req, res, next) => {
  try {
    const { identifier, password } = req.validatedBody as { identifier: string; password: string };
    const result = await auth.login(identifier, password);
    setRefreshCookie(res, result.refreshToken, result.refreshExpires);
    await auditLog(req, result.user.id, 'auth.login', 'user', result.user.id);
    ok(res, { accessToken: result.accessToken, user: result.user });
  } catch (e) { next(e); }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const result = await auth.refresh(req.cookies?.[REFRESH_COOKIE]);
    setRefreshCookie(res, result.refreshToken, result.refreshExpires);
    ok(res, { accessToken: result.accessToken, user: result.user });
  } catch (e) { next(e); }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    await auth.logout(req.cookies?.[REFRESH_COOKIE]);
    clearRefreshCookie(res);
    ok(res, { loggedOut: true });
  } catch (e) { next(e); }
});

authRouter.post('/verify-email', authLimiter, validate(verifyEmailSchema), async (req, res, next) => {
  try {
    const { token } = req.validatedBody as { token: string };
    ok(res, await auth.verifyEmail(token));
  } catch (e) { next(e); }
});

authRouter.post('/resend-verification', authenticate, authLimiter, async (req, res, next) => {
  try {
    ok(res, await auth.resendVerification(req.user!.id));
  } catch (e) { next(e); }
});

authRouter.post('/forgot-password', authLimiter, validate(forgotPasswordSchema), async (req, res, next) => {
  try {
    const { email } = req.validatedBody as { email: string };
    ok(res, await auth.forgotPassword(email));
  } catch (e) { next(e); }
});

authRouter.post('/reset-password', authLimiter, validate(resetPasswordSchema), async (req, res, next) => {
  try {
    const { token, password } = req.validatedBody as { token: string; password: string };
    ok(res, await auth.resetPassword(token, password));
  } catch (e) { next(e); }
});
