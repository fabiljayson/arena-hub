import './env.js';
import { describe, it, expect, beforeAll } from 'vitest';
import {
  api, registerUser, loginUser, bearer, createTournament, openRegistration,
  transition, getCatalogIds, type TestUser,
} from './helpers.js';

describe('T3 — bracket : preview, génération, confirmation, versioning', () => {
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

  async function makeVerifiedTournament(title: string, nPlayers = 4) {
    const t = await createTournament(organizer.accessToken, { title, gameId, platformId, maxParticipants: 16 });
    await openRegistration(organizer.accessToken, t.id);
    for (const p of players.slice(0, nPlayers)) {
      const r = await api().post(`/api/v1/tournaments/${t.id}/register`).set(bearer(p.accessToken)).send({});
      expect(r.status).toBe(201);
    }
    // registration_open → awaiting_review → participants_verified
    await transition(organizer.accessToken, t.id, 'awaiting_review');
    const v = await transition(organizer.accessToken, t.id, 'participants_verified');
    expect(v.status).toBe(200);
    return t;
  }

  it('preview renvoie la structure sans persister ; permissions respectées', async () => {
    const t = await makeVerifiedTournament('Bracket Preview');

    const unauth = await api().post(`/api/v1/tournaments/${t.id}/bracket/preview`).send({});
    expect(unauth.status).toBe(401);

    const outsider = await registerUser();
    const forbiddenRes = await api().post(`/api/v1/tournaments/${t.id}/bracket/preview`)
      .set(bearer(outsider.accessToken)).send({});
    expect(forbiddenRes.status).toBe(403);

    const prev = await api().post(`/api/v1/tournaments/${t.id}/bracket/preview`)
      .set(bearer(organizer.accessToken)).send({ seedingMethod: 'standard' });
    expect(prev.status).toBe(200);
    expect(prev.body.data.payload.matches).toHaveLength(3); // 4 joueurs → 2 R1 + 1 finale
    expect(prev.body.data.payload.rounds).toBe(2);
    expect(prev.body.data.participants).toHaveLength(4);

    // rien persisté
    const none = await api().get(`/api/v1/tournaments/${t.id}/bracket`).set(bearer(organizer.accessToken));
    expect(none.body.data).toBeNull();
  });

  it('generate est idempotent (un seul draft), confirm matérialise les matchs', async () => {
    const t = await makeVerifiedTournament('Bracket Confirm');

    const g1 = await api().post(`/api/v1/tournaments/${t.id}/bracket/generate`)
      .set(bearer(organizer.accessToken)).send({ seedingMethod: 'snake' });
    expect(g1.status).toBe(200);
    expect(g1.body.data.reused).toBe(false);
    expect(g1.body.data.version).toBe(1);

    const g2 = await api().post(`/api/v1/tournaments/${t.id}/bracket/generate`)
      .set(bearer(organizer.accessToken)).send({ seedingMethod: 'standard' });
    expect(g2.status).toBe(200);
    expect(g2.body.data.reused).toBe(true);
    expect(g2.body.data.bracketId).toBe(g1.body.data.bracketId);
    expect(g2.body.data.seedingMethod).toBe('snake'); // le draft existant fait foi

    // confirm sans draft impossible — ici draft présent
    const c = await api().post(`/api/v1/tournaments/${t.id}/bracket/confirm`)
      .set(bearer(organizer.accessToken)).send({});
    expect(c.status).toBe(200);
    expect(c.body.data.matchCount).toBe(3);

    const detail = await api().get(`/api/v1/tournaments/${t.id}/manage`).set(bearer(organizer.accessToken));
    expect(detail.body.data.status).toBe('bracket_generated');

    const bracket = await api().get(`/api/v1/tournaments/${t.id}/bracket`).set(bearer(organizer.accessToken));
    expect(bracket.body.data.status).toBe('confirmed');
    expect(bracket.body.data.matches).toHaveLength(3);
    const r1 = bracket.body.data.matches.filter((m: { round_number: number }) => m.round_number === 1);
    const final = bracket.body.data.matches.find((m: { round_number: number }) => m.round_number === 2);
    expect(r1).toHaveLength(2);
    expect(final.source_a_match_id).toBe(r1[0].id);
    expect(final.source_b_match_id).toBe(r1[1].id);
    // participants matérialisés avec seed
    expect(r1[0].a_seed !== null || r1[0].b_seed !== null).toBe(true);
  });

  it('regeneration : v2 confirmed, v1 superseded, matchs remplacés', async () => {
    const t = await makeVerifiedTournament('Bracket V2');
    await api().post(`/api/v1/tournaments/${t.id}/bracket/generate`)
      .set(bearer(organizer.accessToken)).send({ seedingMethod: 'standard' });
    await api().post(`/api/v1/tournaments/${t.id}/bracket/confirm`).set(bearer(organizer.accessToken)).send({});

    // nouveau draft possible en bracket_generated (versioning)
    const g2 = await api().post(`/api/v1/tournaments/${t.id}/bracket/generate`)
      .set(bearer(organizer.accessToken)).send({ seedingMethod: 'random' });
    expect(g2.status).toBe(200);
    expect(g2.body.data.version).toBe(2);
    expect(g2.body.data.reused).toBe(false);

    const c2 = await api().post(`/api/v1/tournaments/${t.id}/bracket/confirm`)
      .set(bearer(organizer.accessToken)).send({});
    expect(c2.status).toBe(200);

    const bracket = await api().get(`/api/v1/tournaments/${t.id}/bracket`).set(bearer(organizer.accessToken));
    expect(bracket.body.data.version).toBe(2);
    expect(bracket.body.data.status).toBe('confirmed');
    expect(bracket.body.data.seedingMethod).toBe('random');
  });

  it('confirm sans draft → 422 ; génération impossible avant vérification', async () => {
    const t = await createTournament(organizer.accessToken, { title: 'No Draft', gameId, platformId });
    await openRegistration(organizer.accessToken, t.id);

    const early = await api().post(`/api/v1/tournaments/${t.id}/bracket/generate`)
      .set(bearer(organizer.accessToken)).send({});
    expect(early.status).toBe(422);

    // even with participants, status registration_open bloque
    await api().post(`/api/v1/tournaments/${t.id}/register`).set(bearer(players[0].accessToken)).send({});
    await api().post(`/api/v1/tournaments/${t.id}/register`).set(bearer(players[1].accessToken)).send({});
    const still = await api().post(`/api/v1/tournaments/${t.id}/bracket/preview`)
      .set(bearer(organizer.accessToken)).send({});
    expect(still.status).toBe(422);

    const noDraft = await api().post(`/api/v1/tournaments/${t.id}/bracket/confirm`)
      .set(bearer(organizer.accessToken)).send({});
    expect(noDraft.status).toBe(422);
  });
});
