import './env.js';
import { describe, it, expect, beforeAll } from 'vitest';
import {
  api, registerUser, loginUser, bearer, createTournament, openRegistration,
  transition, getCatalogIds, type TestUser,
} from './helpers.js';

describe('T5 — vue joueur : mes matchs, bracket public', () => {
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

  it('/matches/me : adversaire, score, statut ; bracket public après confirmation', async () => {
    const t = await createTournament(organizer.accessToken, { title: 'T5 Player View', gameId, platformId, maxParticipants: 16 });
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

    // /matches/me avant tout résultat : chaque joueur a 1 match programmé
    const mine = await api().get('/api/v1/matches/me').set(bearer(players[0].accessToken));
    expect(mine.status).toBe(200);
    const myMatch = mine.body.data.find((m: { tournamentId: number }) => m.tournamentId === t.id);
    expect(myMatch).toBeTruthy();
    expect(myMatch.status).toBe('scheduled');
    expect(myMatch.opponent).toBeTruthy();
    expect(myMatch.opponent.name).toBeTruthy();

    // bracket public : accessible sans auth une fois confirmé
    const pub = await api().get(`/api/v1/tournaments/${t.id}/bracket`);
    expect(pub.status).toBe(200);
    expect(pub.body.data.status).toBe('confirmed');
    expect(pub.body.data.matches.length).toBe(3);

    // draft non confirmé → invisible publiquement
    const t2 = await createTournament(organizer.accessToken, { title: 'T5 Draft Hidden', gameId, platformId, maxParticipants: 16 });
    await openRegistration(organizer.accessToken, t2.id);
    for (const p of players.slice(0, 2)) {
      await api().post(`/api/v1/tournaments/${t2.id}/register`).set(bearer(p.accessToken)).send({});
    }
    await transition(organizer.accessToken, t2.id, 'awaiting_review');
    await transition(organizer.accessToken, t2.id, 'participants_verified');
    await api().post(`/api/v1/tournaments/${t2.id}/bracket/generate`)
      .set(bearer(organizer.accessToken)).send({});
    const draftPub = await api().get(`/api/v1/tournaments/${t2.id}/bracket`);
    expect(draftPub.status).toBe(403);
    // …mais visible par l'organisateur
    const draftOrg = await api().get(`/api/v1/tournaments/${t2.id}/bracket`).set(bearer(organizer.accessToken));
    expect(draftOrg.status).toBe(200);
    expect(draftOrg.body.data.status).toBe('draft');

    // après résultat : /matches/me reflète score + adversaire + avancement
    await api().post(`/api/v1/matches/${myMatch.matchId}/result`)
      .set(bearer(organizer.accessToken)).send({ scoreSide1: 2, scoreSide2: 0 });

    const mine2 = await api().get('/api/v1/matches/me').set(bearer(players[0].accessToken));
    const done = mine2.body.data.find((m: { matchId: number }) => m.matchId === myMatch.matchId);
    expect(done).toBeTruthy();
    expect(done.status).toBe('completed');
    expect(done.myScore).not.toBeNull();
    expect(done.myResult === 'win' || done.myResult === 'loss').toBe(true);
    // le vainqueur apparaît au tour suivant
    const next = mine2.body.data.find((m: { tournamentId: number; roundNumber: number }) =>
      m.tournamentId === t.id && m.roundNumber === 2);
    if (done.myResult === 'win') expect(next).toBeTruthy();
    else expect(next === undefined || next.status === 'scheduled').toBe(true);
  });
});
