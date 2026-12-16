import './env.js';
import { describe, it, expect, beforeAll } from 'vitest';
import {
  api, registerUser, loginUser, bearer, createTournament, openRegistration,
  transition, getCatalogIds, type TestUser,
} from './helpers.js';

describe('tournaments, registrations & player passes', () => {
  let organizer: TestUser;
  let playerA: TestUser;
  let playerB: TestUser;
  let playerC: TestUser;
  let gameId: number;
  let platformId: number;

  beforeAll(async () => {
    organizer = await loginUser('organizer@arena-hub.local', 'ArenaHub!2026').then(r => ({
      id: r.user.id as number, email: '', username: '', accessToken: r.accessToken,
    }));
    playerA = await registerUser();
    playerB = await registerUser();
    playerC = await registerUser();
    ({ gameId, platformId } = await getCatalogIds());
  });

  it('organizer creates a tournament (draft) and publishes it', async () => {
    const t = await createTournament(organizer.accessToken, {
      title: 'Coupe Inscription Test', gameId, platformId, maxParticipants: 10,
    });
    expect(t.status).toBe('draft');

    const bad = await transition(organizer.accessToken, t.id, 'in_progress');
    expect(bad.status).toBe(422);

    await openRegistration(organizer.accessToken, t.id);
    const detail = await api().get(`/api/v1/tournaments/${t.slug}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.status).toBe('registration_open');
  });

  it('player without organizer role cannot create tournaments', async () => {
    const res = await api().post('/api/v1/tournaments').set(bearer(playerA.accessToken)).send({
      title: 'Interdite', gameId, platformId, maxParticipants: 8,
    });
    expect([401, 403]).toContain(res.status);
  });

  it('non-owner cannot manage another organizer tournament', async () => {
    const t = await createTournament(organizer.accessToken, { title: 'Privé', gameId, platformId });
    const res = await api().get(`/api/v1/tournaments/${t.id}/manage`).set(bearer(playerA.accessToken));
    expect(res.status).toBe(403);
  });

  it('player registers and receives a Player Pass', async () => {
    const t = await createTournament(organizer.accessToken, { title: 'Open Cup', gameId, platformId });
    await openRegistration(organizer.accessToken, t.id);

    const res = await api().post(`/api/v1/tournaments/${t.id}/register`)
      .set(bearer(playerA.accessToken)).send({ playerTag: 'PA', contact: 'pa@test.local' });
    expect(res.status).toBe(201);
    expect(res.body.data.passCode).toMatch(/^AH-[A-Z0-9]{6}$/);

    const verify = await api().get(`/api/v1/player-passes/verify?code=${res.body.data.passCode}`);
    expect(verify.status).toBe(200);
    expect(verify.body.data.valid).toBe(true);

    const dup = await api().post(`/api/v1/tournaments/${t.id}/register`)
      .set(bearer(playerA.accessToken)).send({});
    expect(dup.status).toBe(409);

    const mine = await api().get('/api/v1/registrations/mine').set(bearer(playerA.accessToken));
    expect(mine.status).toBe(200);
    expect(mine.body.data.length).toBeGreaterThan(0);
  });

  it('cannot register before registration opens', async () => {
    const t = await createTournament(organizer.accessToken, { title: 'Still Draft', gameId, platformId });
    const res = await api().post(`/api/v1/tournaments/${t.id}/register`)
      .set(bearer(playerB.accessToken)).send({});
    expect(res.status).toBe(422);
  });

  it('capacity is enforced: third registration on max=2 tournament → 409', async () => {
    const t = await createTournament(organizer.accessToken, {
      title: 'Mini Cup', gameId, platformId, maxParticipants: 2, minParticipants: 2,
    });
    await openRegistration(organizer.accessToken, t.id);

    for (const p of [playerA, playerB]) {
      const r = await api().post(`/api/v1/tournaments/${t.id}/register`)
        .set(bearer(p.accessToken)).send({});
      expect(r.status).toBe(201);
    }
    const third = await api().post(`/api/v1/tournaments/${t.id}/register`)
      .set(bearer(playerC.accessToken)).send({});
    expect(third.status).toBe(409);
    expect(third.body.error.message).toBe('TOURNAMENT_FULL');
  });

  it('cancel revokes the pass; re-register reactivates same pass', async () => {
    const t = await createTournament(organizer.accessToken, { title: 'Cancel Cup', gameId, platformId });
    await openRegistration(organizer.accessToken, t.id);

    const reg = await api().post(`/api/v1/tournaments/${t.id}/register`)
      .set(bearer(playerA.accessToken)).send({});
    const code = reg.body.data.passCode as string;

    const mine = await api().get('/api/v1/registrations/mine').set(bearer(playerA.accessToken));
    const regId = mine.body.data.find((r: { tournamentId: number }) => r.tournamentId === t.id).id as number;

    const cancel = await api().delete(`/api/v1/registrations/${regId}`).set(bearer(playerA.accessToken));
    expect(cancel.status).toBe(200);

    const verify = await api().get(`/api/v1/player-passes/verify?code=${code}`);
    expect(verify.body.data.valid).toBe(false);

    const again = await api().post(`/api/v1/tournaments/${t.id}/register`)
      .set(bearer(playerA.accessToken)).send({});
    expect(again.status).toBe(201);
    expect(again.body.data.reactivated).toBe(true);
    expect(again.body.data.passCode).toBe(code);
    const verify2 = await api().get(`/api/v1/player-passes/verify?code=${code}`);
    expect(verify2.body.data.valid).toBe(true);
  });

  it('organizer check-in requires ownership and valid status', async () => {
    const t = await createTournament(organizer.accessToken, { title: 'Checkin Cup', gameId, platformId });
    await openRegistration(organizer.accessToken, t.id);
    const reg = await api().post(`/api/v1/tournaments/${t.id}/register`)
      .set(bearer(playerA.accessToken)).send({});
    const mine = await api().get('/api/v1/registrations/mine').set(bearer(playerA.accessToken));
    const regId = mine.body.data.find((r: { tournamentId: number }) => r.tournamentId === t.id).id as number;

    const forbiddenCheck = await api().post(`/api/v1/organizer/registrations/${regId}/check-in`)
      .set(bearer(playerB.accessToken)).send({});
    expect(forbiddenCheck.status).toBe(403);

    // check-in exige le statut check_in ou in_progress
    const early = await api().post(`/api/v1/organizer/registrations/${regId}/check-in`)
      .set(bearer(organizer.accessToken)).send({});
    expect(early.status).toBe(422);
  });
});
