import type { Request } from 'express';
import type mysql from 'mysql2/promise';
import { pool, query, queryOne, transaction } from '../../database/pool.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';
import { generateOpaqueToken, sha256, signAccessToken } from '../../utils/tokens.js';
import { conflict, unauthorized, unprocessable, notFound } from '../../utils/httpError.js';
import { env } from '../../config/env.js';
import { sendMail } from '../../services/email.service.js';

interface UserRow {
  id: number; email: string; username: string; display_name: string; status: string;
}

async function roleNames(userId: number): Promise<string[]> {
  const row = await queryOne<{ roles: string | null }>(
    `SELECT GROUP_CONCAT(r.name) AS roles FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?`,
    [userId],
  );
  return row?.roles ? row.roles.split(',') : [];
}

function publicUser(u: UserRow, roles: string[]) {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    displayName: u.display_name,
    status: u.status,
    roles,
  };
}

async function issueRefreshToken(conn: mysql.PoolConnection, userId: number) {
  const { raw, hash } = generateOpaqueToken();
  const expires = new Date(Date.now() + parseDurationMs(env.JWT_REFRESH_EXPIRES_IN));
  await conn.query('INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?,?,?)',
    [userId, hash, expires]);
  return { raw, expires };
}

/** "7d"/"30d"/"12h" → millisecondes (formats simples). */
function parseDurationMs(dur: string): number {
  const m = /^(\d+)([smhd])$/.exec(dur);
  if (!m) return 30 * 24 * 3600 * 1000;
  const n = Number(m[1]);
  return n * { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[m[2] as 's' | 'm' | 'h' | 'd'];
}

async function createAuthToken(userId: number, type: 'email_verification' | 'password_reset', ttlHours: number) {
  const { raw, hash } = generateOpaqueToken();
  const expires = new Date(Date.now() + ttlHours * 3600 * 1000);
  await query(
    'INSERT INTO auth_tokens (user_id, type, token_hash, expires_at) VALUES (?,?,?,?)',
    [userId, type, hash, expires],
  );
  return raw;
}

async function recordLegalAcceptances(conn: mysql.PoolConnection, userId: number, req: Request) {
  const docs = await conn.query(
    `SELECT d.id FROM legal_documents d
     JOIN (SELECT type, MAX(version) AS v FROM legal_documents GROUP BY type) latest
       ON latest.type = d.type
     WHERE d.version = latest.v`,
  );
  // NOTE: MAX(version) texte — acceptable pour "1.0" ; à revoir si versions composées
  const docIds = (docs[0] as { id: number }[]).map((d) => d.id);
  for (const docId of docIds) {
    await conn.query(
      `INSERT IGNORE INTO legal_acceptances (user_id, document_id, ip, user_agent) VALUES (?,?,?,?)`,
      [userId, docId, req.ip ?? null, req.headers['user-agent']?.slice(0, 300) ?? null],
    );
  }
}

// ── Inscription ─────────────────────────────────────────────────────
export async function register(
  input: { email: string; username: string; password: string; displayName: string },
  req: Request,
) {
  const email = input.email.toLowerCase().trim();
  const username = input.username.trim();

  const existing = await queryOne<{ id: number }>(
    'SELECT id FROM users WHERE email = ? OR username = ?', [email, username],
  );
  if (existing) throw conflict('Email ou pseudo déjà utilisé');

  const passwordHash = await hashPassword(input.password);
  const userId = await transaction(async (conn) => {
    const [res] = await conn.query(
      `INSERT INTO users (email, username, password_hash, display_name, status) VALUES (?,?,?,?,'pending')`,
      [email, username, passwordHash, input.displayName.trim()],
    );
    const id = (res as { insertId: number }).insertId;
    const [role] = await conn.query('SELECT id FROM roles WHERE name = ?', ['player']);
    await conn.query('INSERT INTO user_roles (user_id, role_id) VALUES (?,?)', [id, (role as { id: number }[])[0].id]);
    await recordLegalAcceptances(conn, id, req);
    return id;
  });

  const verifyToken = await createAuthToken(userId, 'email_verification', 24);
  const link = `${env.FRONTEND_URL}/verify-email?token=${verifyToken}`;
  await sendMail({
    to: email,
    subject: 'Arena Hub — Vérifiez votre adresse email',
    text: `Bienvenue sur Arena Hub !\n\nConfirmez votre adresse email :\n${link}\n\nCe lien expire dans 24h.`,
  });

  const user = await queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [userId]);
  return { user: publicUser(user!, await roleNames(userId)), verifyEmailSent: true };
}

// ── Connexion ───────────────────────────────────────────────────────
export async function login(identifier: string, password: string) {
  const id = identifier.trim();
  const user = await queryOne<UserRow & { password_hash: string }>(
    `SELECT id, email, username, display_name, status, password_hash FROM users
     WHERE (email = ? OR username = ?) AND deleted_at IS NULL`,
    [id.toLowerCase(), id],
  );
  // Même message pour email inconnu / mauvais mot de passe (anti-énumération)
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    throw unauthorized('Identifiants invalides');
  }
  if (user.status === 'suspended' || user.status === 'banned') {
    throw unauthorized('Compte suspendu ou banni');
  }

  await query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);
  const roles = await roleNames(user.id);

  const accessToken = signAccessToken({ sub: user.id, username: user.username, roles });
  const conn = await pool.getConnection();
  let refreshToken: string;
  let refreshExpires: Date;
  try {
    ({ raw: refreshToken, expires: refreshExpires } = await issueRefreshToken(conn, user.id));
  } finally {
    conn.release();
  }

  return { accessToken, refreshToken, refreshExpires, user: publicUser(user, roles) };
}

// ── Refresh / logout ────────────────────────────────────────────────
export async function refresh(rawToken: string | undefined) {
  if (!rawToken) throw unauthorized('Refresh token absent');
  const hash = sha256(rawToken);
  const token = await queryOne<{ id: number; user_id: number; expires_at: Date; revoked_at: Date | null }>(
    'SELECT id, user_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = ?', [hash],
  );
  if (!token || token.revoked_at || new Date(token.expires_at) < new Date()) {
    throw unauthorized('Refresh token invalide ou expiré');
  }
  const user = await queryOne<UserRow>(
    'SELECT id, email, username, display_name, status FROM users WHERE id = ? AND deleted_at IS NULL',
    [token.user_id],
  );
  if (!user || user.status === 'suspended' || user.status === 'banned') throw unauthorized();

  const roles = await roleNames(user.id);
  const accessToken = signAccessToken({ sub: user.id, username: user.username, roles });

  // Rotation : révoque l'ancien, émet le nouveau
  const conn = await pool.getConnection();
  let newRaw: string; let newExpires: Date;
  try {
    await conn.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = ?', [token.id]);
    ({ raw: newRaw, expires: newExpires } = await issueRefreshToken(conn, user.id));
  } finally {
    conn.release();
  }
  return { accessToken, refreshToken: newRaw, refreshExpires: newExpires, user: publicUser(user, roles) };
}

export async function logout(rawToken: string | undefined) {
  if (!rawToken) return;
  await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = ? AND revoked_at IS NULL',
    [sha256(rawToken)]);
}

// ── Email verification / password reset ─────────────────────────────
export async function verifyEmail(rawToken: string) {
  const hash = sha256(rawToken);
  const token = await queryOne<{ id: number; user_id: number; expires_at: Date; used_at: Date | null }>(
    `SELECT id, user_id, expires_at, used_at FROM auth_tokens
     WHERE token_hash = ? AND type = 'email_verification'`, [hash],
  );
  if (!token || token.used_at || new Date(token.expires_at) < new Date()) {
    throw unprocessable('Lien de vérification invalide ou expiré');
  }
  await transaction(async (conn) => {
    await conn.query('UPDATE auth_tokens SET used_at = NOW() WHERE id = ?', [token.id]);
    await conn.query(`UPDATE users SET email_verified_at = NOW(), status = 'active' WHERE id = ?`, [token.user_id]);
  });
  return { verified: true };
}

export async function forgotPassword(email: string) {
  const user = await queryOne<{ id: number }>(
    'SELECT id FROM users WHERE email = ? AND deleted_at IS NULL', [email.toLowerCase()],
  );
  if (user) {
    const raw = await createAuthToken(user.id, 'password_reset', 1);
    const link = `${env.FRONTEND_URL}/reset-password?token=${raw}`;
    await sendMail({
      to: email,
      subject: 'Arena Hub — Réinitialisation du mot de passe',
      text: `Réinitialisez votre mot de passe :\n${link}\n\nCe lien expire dans 1h. Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.`,
    });
  }
  return { sent: true }; // toujours OK — anti-énumération
}

export async function resetPassword(rawToken: string, newPassword: string) {
  const hash = sha256(rawToken);
  const token = await queryOne<{ id: number; user_id: number; expires_at: Date; used_at: Date | null }>(
    `SELECT id, user_id, expires_at, used_at FROM auth_tokens
     WHERE token_hash = ? AND type = 'password_reset'`, [hash],
  );
  if (!token || token.used_at || new Date(token.expires_at) < new Date()) {
    throw unprocessable('Lien de réinitialisation invalide ou expiré');
  }
  const passwordHash = await hashPassword(newPassword);
  await transaction(async (conn) => {
    await conn.query('UPDATE auth_tokens SET used_at = NOW() WHERE id = ?', [token.id]);
    await conn.query('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, token.user_id]);
    await conn.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [token.user_id]);
  });
  return { reset: true };
}

export async function resendVerification(userId: number) {
  const user = await queryOne<{ email: string; email_verified_at: Date | null }>(
    'SELECT email, email_verified_at FROM users WHERE id = ?', [userId],
  );
  if (!user) throw notFound('Utilisateur introuvable');
  if (user.email_verified_at) return { sent: false, reason: 'already_verified' };
  const raw = await createAuthToken(userId, 'email_verification', 24);
  const link = `${env.FRONTEND_URL}/verify-email?token=${raw}`;
  await sendMail({
    to: user.email,
    subject: 'Arena Hub — Vérifiez votre adresse email',
    text: `Confirmez votre adresse email :\n${link}\n\nCe lien expire dans 24h.`,
  });
  return { sent: true };
}
