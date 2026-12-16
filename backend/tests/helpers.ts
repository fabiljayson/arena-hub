import request from 'supertest';
import { app } from '../src/index.js';
import { pool } from '../src/database/pool.js';

export const api = () => request(app);

let seq = 0;
export function uniq(prefix: string) {
  seq += 1;
  return `${prefix}-${Date.now()}-${seq}`;
}

export interface TestUser {
  id: number;
  email: string;
  username: string;
  accessToken: string;
}

export function bearer(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// Enregistre un utilisateur puis le marque actif (l'email de vérification
// est testé séparément — les tests métier n'ont pas besoin du flux email).
export async function registerUser(overrides: Partial<{
  email: string; username: string; password: string; displayName: string;
}> = {}): Promise<TestUser> {
  const email = overrides.email ?? `${uniq('user')}@test.local`;
  const username = overrides.username ?? uniq('user').replace(/[^a-z0-9]/g, '');
  const password = overrides.password ?? 'TestPass1234';
  const res = await api().post('/api/v1/auth/register').send({
    email, username, password, displayName: overrides.displayName ?? `Test ${username}`,
  });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  const id = res.body.data.user.id as number;
  await pool.query(
    `UPDATE users SET status='active', email_verified_at=NOW() WHERE id=?`, [id]);
  const login = await loginUser(email, password);
  return { id, email, username, accessToken: login.accessToken };
}

export async function loginUser(identifier: string, password: string) {
  const res = await api().post('/api/v1/auth/login').send({ identifier, password });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { accessToken: res.body.data.accessToken as string, user: res.body.data.user };
}

export async function getCatalogIds() {
  const games = await api().get('/api/v1/catalog/games');
  const platforms = await api().get('/api/v1/catalog/platforms');
  return {
    gameId: games.body.data[0].id as number,
    platformId: platforms.body.data[0].id as number,
  };
}

export interface TournamentInput {
  title?: string;
  gameId: number;
  platformId: number;
  format?: string;
  teamSize?: number;
  maxParticipants?: number;
  minParticipants?: number;
  registrationOpensAt?: string;
  registrationClosesAt?: string;
  [k: string]: unknown;
}

export async function createTournament(token: string, input: TournamentInput) {
  const res = await api().post('/api/v1/tournaments')
    .set(bearer(token))
    .send({
      title: input.title ?? uniq('Coupe test'),
      gameId: input.gameId,
      platformId: input.platformId,
      maxParticipants: input.maxParticipants ?? 16,
      minParticipants: input.minParticipants ?? 2,
      ...input,
    });
  if (res.status !== 201 && res.status !== 200) {
    throw new Error(`createTournament failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body.data as { id: number; slug: string; status: string };
}

export async function transition(token: string, tournamentId: number, status: string) {
  const res = await api().post(`/api/v1/tournaments/${tournamentId}/status`)
    .set(bearer(token)).send({ status });
  return res;
}

export async function openRegistration(token: string, tournamentId: number) {
  await transition(token, tournamentId, 'published');
  const res = await transition(token, tournamentId, 'registration_open');
  if (res.status !== 200) throw new Error(`open failed: ${res.status} ${JSON.stringify(res.body)}`);
}
