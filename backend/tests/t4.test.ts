import './env.js';
import { describe, it, expect, beforeAll } from 'vitest';
import {
  api, registerUser, loginUser, bearer, createTournament, openRegistration,
  transition, getCatalogIds, type TestUser,
} from './helpers.js';

type MatchRow = {
  id: number; roundNumber: number; status: string;
  participants: { side: number; userId?: number | null; result?: string | null; score?: number | null }[];
  openDisputes?: number; validatedAt?: string | null;
};

describe('T4 — matchs : BYE, avancement, walkover, litiges, validation', () => {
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

  async function makeLiveTournament(title: string, nPlayers: number) {
    const t = await createTournament(organizer.accessToken, { title, gameId, platformId, maxParticipants: 16 });
    await openRegistration(organizer.accessToken, t.id);
    for (const p of players.slice(0, nPlayers)) {
      const r = await api().post(`/api/v1/tournaments/${t.id}/register`).set(bearer(p.accessToken)).send({});
      expect(r.status).toBe(201);
    }
    await transition(organizer.accessToken, t.id, 'awaiting_review');
    await transition(organizer.accessToken, t.id, 'participants_verified');
    await api().post(`/api/v1/tournaments/${t.id}/bracket/generate`)
      .set(bearer(organizer.accessToken)).send({ seedingMethod: 'standard' });
    await api().post(`/api/v1/tournaments/${t.id}/bracket/confirm`)
      .set(bearer(organizer.accessToken)).send({});
    await transition(organizer.accessToken, t.id, 'in_progress');
    return t;
  }

  const listMatches = async (tid: number) =>
    (await api().get(`/api/v1/tournaments/${tid}/matches`)).body.data as MatchRow[];

  it('BYE : match à 1 participant auto-complété, vainqueur injecté au tour suivant', async () => {
    const t = await makeLiveTournament('T4 Bye', 3);
    const matches = await listMatches(t.id);
    expect(matches).toHaveLength(3); // 3 joueurs → size 4 : 2 R1 (1 bye) + finale

    const bye = matches.find((m) => m.roundNumber === 1 && m.participants.length === 1)!;
    expect(bye.status).toBe('completed');
    expect(bye.participants[0].result).toBe('win');

    const final = matches.find((m) => m.roundNumber === 2)!;
    expect(final.status).toBe('scheduled');
    expect(final.participants).toHaveLength(1);
    expect(final.participants[0].userId).toBe(bye.participants[0].userId);

    // idempotent : une seconde lecture ne change rien
    const again = await listMatches(t.id);
    expect(again.find((m) => m.id === bye.id)!.status).toBe('completed');
  });

  it('résultat → avancement automatique ; walkover → avancement ; finale → classement', async () => {
    const t = await makeLiveTournament('T4 Advance', 4);
    let matches = await listMatches(t.id);
    const r1 = matches.filter((m) => m.roundNumber === 1);
    expect(r1).toHaveLength(2);
    const final = () => matches.find((m) => m.roundNumber === 2)!;

    // Match R1 n°1 : victoire du côté 1 (2-0)
    const m1 = r1[0];
    const winner1 = m1.participants.find((p) => p.side === 1)!.userId!;
    const res = await api().post(`/api/v1/matches/${m1.id}/result`)
      .set(bearer(organizer.accessToken)).send({ scoreSide1: 2, scoreSide2: 0 });
    expect(res.status).toBe(200);

    matches = await listMatches(t.id);
    expect(final().participants).toHaveLength(1);
    expect(final().participants[0].userId).toBe(winner1);

    // Match R1 n°2 : walkover côté 2
    const m2 = r1[1];
    const winner2 = m2.participants.find((p) => p.side === 2)!.userId!;
    const wo = await api().post(`/api/v1/matches/${m2.id}/walkover`)
      .set(bearer(organizer.accessToken)).send({ winnerSide: 2 });
    expect(wo.status).toBe(200);
    expect(wo.body.data.status).toBe('walkover');

    matches = await listMatches(t.id);
    expect(final().participants).toHaveLength(2);
    expect(final().participants.map((p) => p.userId).sort()).toEqual([winner1, winner2].sort());

    // Finale : victoire côté 1
    const f = final();
    const champ = f.participants.find((p) => p.side === 1)!.userId!;
    const fres = await api().post(`/api/v1/matches/${f.id}/result`)
      .set(bearer(organizer.accessToken)).send({ scoreSide1: 2, scoreSide2: 1 });
    expect(fres.status).toBe(200);

    const rankings = (await api().get(`/api/v1/tournaments/${t.id}/rankings`)).body.data.items;
    const top = rankings.find((r: { entityId: number }) => r.entityId === champ);
    expect(top).toBeTruthy();
    expect(top.points).toBeGreaterThanOrEqual(6); // 2 victoires (R1 + finale)
  });

  it('litiges : ouverture par un participant, doublon refusé, non-participant 403, résolution', async () => {
    const t = await makeLiveTournament('T4 Dispute', 4);
    const matches = await listMatches(t.id);
    const m1 = matches.find((m) => m.roundNumber === 1)!;

    // non-participant → refusé (match pas encore terminé → 422 prioritaire)
    const outsider = await registerUser();
    const denied = await api().post(`/api/v1/matches/${m1.id}/dispute`)
      .set(bearer(outsider.accessToken)).send({ reason: 'Score erroné' });
    expect([403, 422]).toContain(denied.status);

    await api().post(`/api/v1/matches/${m1.id}/result`)
      .set(bearer(organizer.accessToken)).send({ scoreSide1: 2, scoreSide2: 1 });

    // le perdant (côté 2) conteste
    const side2User = m1.participants.find((p) => p.side === 2)!;
    const loser = players.find((u) => u.id === side2User.userId)!;

    const d1 = await api().post(`/api/v1/matches/${m1.id}/dispute`)
      .set(bearer(loser.accessToken)).send({ reason: 'Le score affiché est incorrect' });
    expect(d1.status).toBe(200);
    const disputeId = d1.body.data.id;

    // doublon → 422
    const dup = await api().post(`/api/v1/matches/${m1.id}/dispute`)
      .set(bearer(loser.accessToken)).send({ reason: 'Encore un problème' });
    expect(dup.status).toBe(422);

    // liste publique des litiges
    const list = await api().get(`/api/v1/matches/${m1.id}/disputes`);
    expect(list.status).toBe(200);
    expect(list.body.data[0].status).toBe('open');

    // un non-organisateur ne peut pas résoudre
    const notOrg = await api().post(`/api/v1/matches/disputes/${disputeId}/resolve`)
      .set(bearer(loser.accessToken)).send({ decision: 'uphold' });
    expect(notOrg.status).toBe(403);

    // uphold : résultat maintenu
    const up = await api().post(`/api/v1/matches/disputes/${disputeId}/resolve`)
      .set(bearer(organizer.accessToken)).send({ decision: 'uphold', note: 'Score vérifié' });
    expect(up.status).toBe(200);
    expect(up.body.data.status).toBe('upheld');

    const after = await listMatches(t.id);
    const mm = after.find((m) => m.id === m1.id)!;
    expect(mm.status).toBe('completed');
    expect(mm.participants.find((p) => p.side === 1)!.result).toBe('win');
  });

  it('litige overturn : match rouvert, scores effacés, avancement rétracté', async () => {
    const t = await makeLiveTournament('T4 Overturn', 4);
    let matches = await listMatches(t.id);
    const r1 = matches.filter((m) => m.roundNumber === 1);
    const m1 = r1[0];

    await api().post(`/api/v1/matches/${m1.id}/result`)
      .set(bearer(organizer.accessToken)).send({ scoreSide1: 2, scoreSide2: 0 });
    matches = await listMatches(t.id);
    const finalBefore = matches.find((m) => m.roundNumber === 2)!;
    expect(finalBefore.participants).toHaveLength(1);

    const side1 = m1.participants.find((p) => p.side === 1)!;
    const p1user = players.find((u) => u.id === side1.userId)!;
    const d = await api().post(`/api/v1/matches/${m1.id}/dispute`)
      .set(bearer(p1user.accessToken)).send({ reason: 'Match truqué' });
    expect(d.status).toBe(200);

    const ov = await api().post(`/api/v1/matches/disputes/${d.body.data.id}/resolve`)
      .set(bearer(organizer.accessToken)).send({ decision: 'overturn' });
    expect(ov.status).toBe(200);

    matches = await listMatches(t.id);
    const m1After = matches.find((m) => m.id === m1.id)!;
    expect(m1After.status).toBe('scheduled');
    expect(m1After.participants.every((p) => p.result == null && p.score == null)).toBe(true);
    // le participant injecté en finale a été retiré
    const finalAfter = matches.find((m) => m.roundNumber === 2)!;
    expect(finalAfter.participants).toHaveLength(0);
  });

  it('validation : seul l’organisateur, uniquement sur match terminé', async () => {
    const t = await makeLiveTournament('T4 Validate', 4);
    const matches = await listMatches(t.id);
    const m1 = matches.find((m) => m.roundNumber === 1)!;

    // scheduled → 422
    const early = await api().post(`/api/v1/matches/${m1.id}/validate`).set(bearer(organizer.accessToken));
    expect(early.status).toBe(422);

    await api().post(`/api/v1/matches/${m1.id}/result`)
      .set(bearer(organizer.accessToken)).send({ scoreSide1: 1, scoreSide2: 0 });

    // non-organisateur → 403
    const p = players.find((u) => u.id === m1.participants[0].userId)!;
    const denied = await api().post(`/api/v1/matches/${m1.id}/validate`).set(bearer(p.accessToken));
    expect(denied.status).toBe(403);

    const ok = await api().post(`/api/v1/matches/${m1.id}/validate`).set(bearer(organizer.accessToken));
    expect(ok.status).toBe(200);
    const after = await listMatches(t.id);
    expect(after.find((m) => m.id === m1.id)!.validatedAt).toBeTruthy();
  });

  it('walkover : permissions et statuts', async () => {
    const t = await makeLiveTournament('T4 WO perms', 4);
    const matches = await listMatches(t.id);
    const m1 = matches.find((m) => m.roundNumber === 1)!;

    // non-organisateur → 403
    const outsider = await registerUser();
    const denied = await api().post(`/api/v1/matches/${m1.id}/walkover`)
      .set(bearer(outsider.accessToken)).send({ winnerSide: 1 });
    expect(denied.status).toBe(403);

    const ok = await api().post(`/api/v1/matches/${m1.id}/walkover`)
      .set(bearer(organizer.accessToken)).send({ winnerSide: 1 });
    expect(ok.status).toBe(200);
    // second walkover → 422 (déjà terminé)
    const again = await api().post(`/api/v1/matches/${m1.id}/walkover`)
      .set(bearer(organizer.accessToken)).send({ winnerSide: 2 });
    expect(again.status).toBe(422);
  });
});
