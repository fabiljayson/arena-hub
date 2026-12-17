import './env.js';
import { describe, it, expect, beforeAll } from 'vitest';
import {
  api, registerUser, loginUser, bearer, createTournament, openRegistration,
  transition, getCatalogIds, type TestUser,
} from './helpers.js';

describe('T6 — fin de tournoi : auto-complétion, notifications, outbox email', () => {
  let organizer: TestUser;
  let players: TestUser[];
  let gameId: number;
  let platformId: number;

  beforeAll(async () => {
    organizer = await loginUser('organizer@arena-hub.local', 'ArenaHub!2026').then(r => ({
      id: r.user.id as number, email: '', username: '', accessToken: r.accessToken,
    }));
    players = await Promise.all([registerUser(), registerUser(), registerUser(), registerUser()]);
    ({ gameId, platformId } = await getCatalogIds());
  });

  it('dernier match joué → tournoi completed, champion notifié, emails en outbox', async () => {
    const t = await createTournament(organizer.accessToken, { title: 'T6 Finale', gameId, platformId, maxParticipants: 16 });
    await openRegistration(organizer.accessToken, t.id);
    for (const p of players.slice(0, 4)) {
      await api().post(`/api/v1/tournaments/${t.id}/register`).set(bearer(p.accessToken)).send({});
    }
    await transition(organizer.accessToken, t.id, 'awaiting_review');
    await transition(organizer.accessToken, t.id, 'participants_verified');
    await api().post(`/api/v1/tournaments/${t.id}/bracket/generate`)
      .set(bearer(organizer.accessToken)).send({ seedingMethod: 'standard' });
    await api().post(`/api/v1/tournaments/${t.id}/bracket/confirm`)
      .set(bearer(organizer.accessToken)).send({});
    await transition(organizer.accessToken, t.id, 'in_progress');

    // joue les 3 matchs du bracket (2 R1 + finale)
    const matches = (await api().get(`/api/v1/tournaments/${t.id}/matches`)).body.data;
    const r1 = matches.filter((m: { roundNumber: number }) => m.roundNumber === 1);
    for (const m of r1) {
      const r = await api().post(`/api/v1/matches/${m.id}/result`)
        .set(bearer(organizer.accessToken)).send({ scoreSide1: 2, scoreSide2: 1 });
      expect(r.status).toBe(200);
    }
    // statut encore en cours avant la finale
    let detail = await api().get(`/api/v1/tournaments/${t.id}`).then(r => r.body.data);
    expect(detail.status).toBe('in_progress');

    const after = (await api().get(`/api/v1/tournaments/${t.id}/matches`)).body.data;
    const final = after.find((m: { roundNumber: number }) => m.roundNumber === 2);
    expect(final.participants).toHaveLength(2);
    const fres = await api().post(`/api/v1/matches/${final.id}/result`)
      .set(bearer(organizer.accessToken)).send({ scoreSide1: 2, scoreSide2: 0 });
    expect(fres.status).toBe(200);

    // auto-complétion immédiate (ensureBracketProgress post-résultat)
    detail = await api().get(`/api/v1/tournaments/${t.id}`).then(r => r.body.data);
    expect(detail.status).toBe('completed');

    // notifications tournament.completed pour les participants
    const notifs = (await api().get('/api/v1/notifications').set(bearer(players[0].accessToken))).body.data.items;
    const done = notifs.find((n: { type: string }) => n.type === 'tournament.completed');
    expect(done).toBeTruthy();
    expect(done.body).toContain('Vainqueur');

    // emails en outbox (worker non démarré en test → status pending)
    const { query } = await import('../src/database/pool.js');
    const jobs = await query<{ c: number }>(
      `SELECT COUNT(*) AS c FROM notification_jobs WHERE status = 'pending'`, []);
    expect(Number(jobs[0].c)).toBeGreaterThan(0);
  });
});
