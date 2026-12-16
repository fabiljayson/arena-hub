import jwt from 'jsonwebtoken';
import { createHash, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';

export interface AccessTokenPayload {
  sub: number;
  username: string;
  roles: string[];
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN } as jwt.SignOptions);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  return jwt.verify(token, env.JWT_SECRET) as unknown as AccessTokenPayload;
}

/** Token aléatoire opaque (email verification, reset, invitations). Retourne {raw, hash}. */
export function generateOpaqueToken(bytes = 32): { raw: string; hash: string } {
  const raw = randomBytes(bytes).toString('base64url');
  return { raw, hash: sha256(raw) };
}

export function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

/** Code Player Pass lisible : AH-XXXXXX (hors ambiguïté 0/O/1/I). */
const PASS_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function generatePassCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) code += PASS_ALPHABET[Math.floor(Math.random() * PASS_ALPHABET.length)];
  return `AH-${code}`;
}
