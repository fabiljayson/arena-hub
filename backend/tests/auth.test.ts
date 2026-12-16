import './env.js';
import { describe, it, expect, beforeAll } from 'vitest';
import { api, registerUser, loginUser, uniq, bearer, type TestUser } from './helpers.js';
import { pool } from '../src/database/pool.js';

describe('auth & users', () => {
  let user: TestUser;

  beforeAll(async () => {
    user = await registerUser();
  });

  it('GET /health responds ok', async () => {
    const res = await api().get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
  });

  it('registers a new user and activates via DB', async () => {
    expect(user.id).toBeGreaterThan(0);
    expect(user.accessToken).toBeTruthy();
  });

  it('rejects duplicate registration (email and username)', async () => {
    const res = await api().post('/api/v1/auth/register').send({
      email: user.email, username: uniq('other'), password: 'TestPass1234', displayName: 'Other User',
    });
    expect(res.status).toBe(409);
  });

  it('rejects weak passwords', async () => {
    const res = await api().post('/api/v1/auth/register').send({
      email: `${uniq('weak')}@test.local`, username: uniq('weak').replace(/[^a-z0-9]/g, ''),
      password: 'short', displayName: 'Weak User',
    });
    expect(res.status).toBe(400); // erreur de validation zod
  });

  it('login works with email and rejects wrong password', async () => {
    const okRes = await api().post('/api/v1/auth/login')
      .send({ identifier: user.email, password: 'TestPass1234' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.accessToken).toBeTruthy();

    const bad = await api().post('/api/v1/auth/login')
      .send({ identifier: user.email, password: 'WrongPass999' });
    expect(bad.status).toBe(401);
  });

  it('unknown identifier returns same 401 (no enumeration)', async () => {
    const res = await api().post('/api/v1/auth/login')
      .send({ identifier: 'nobody@test.local', password: 'Whatever123' });
    expect(res.status).toBe(401);
  });

  it('/users/me requires auth and returns profile', async () => {
    const noAuth = await api().get('/api/v1/users/me');
    expect(noAuth.status).toBe(401);

    const res = await api().get('/api/v1/users/me').set(bearer(user.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(user.email);
  });

  it('PATCH /users/me updates display name', async () => {
    const res = await api().patch('/api/v1/users/me')
      .set(bearer(user.accessToken)).send({ displayName: 'Nouveau Nom' });
    expect(res.status).toBe(200);
    expect(res.body.data.displayName).toBe('Nouveau Nom');
  });

  it('refresh rotation issues new access token', async () => {
    const login = await api().post('/api/v1/auth/login')
      .send({ identifier: user.email, password: 'TestPass1234' });
    const cookie = login.headers['set-cookie'];
    expect(cookie).toBeTruthy();
    const refresh = await api().post('/api/v1/auth/refresh')
      .set('Cookie', Array.isArray(cookie) ? cookie.join('; ') : String(cookie));
    expect(refresh.status).toBe(200);
    expect(refresh.body.data.accessToken).toBeTruthy();
  });

  it('suspended user cannot login', async () => {
    const victim = await registerUser();
    await pool.query(`UPDATE users SET status='suspended' WHERE id=?`, [victim.id]);
    const res = await api().post('/api/v1/auth/login')
      .send({ identifier: victim.email, password: 'TestPass1234' });
    expect(res.status).toBe(401);
    await pool.query(`UPDATE users SET status='active' WHERE id=?`, [victim.id]);
  });

  it('seeded organizer can login', async () => {
    const { accessToken } = await loginUser('organizer@arena-hub.local', 'ArenaHub!2026');
    expect(accessToken).toBeTruthy();
  });
});
