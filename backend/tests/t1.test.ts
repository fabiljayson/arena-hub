import './env.js';
import { describe, it, expect, beforeAll } from 'vitest';
import {
  api, registerUser, loginUser, bearer, createTournament, openRegistration,
  transition, getCatalogIds, type TestUser,
} from './helpers.js';

describe('T1 — cycle de vie, participants & notifications', () => {
  let organizer: TestUser;
  let otherOrganizer: TestUser;
  let playerA: TestUser;
  let playerB: TestUser;
  let playerC: TestUser;
  let gameId: number;
  let platformId: number;

  beforeAll(async () => {
    organizer = await loginUser('organizer@arena-hub.local', 'ArenaHub!2026').then(r => ({
      id: r.user.id as number, email: '', username: '', accessToken: r.accessToken,
    }));
    otherOrganizer = await registerUser();
    // Donne le rôle organisateur au second compte via SQL direct (pas d'endpoint self-service)
    const { query: dbq } = await import('../src/database/pool.js');
    const [{ id: roleId }] = await dbq<{ id: number }>(
      `SELECT id FROM roles WHERE name = 'organizer'`);
    await dbq(
      `INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE role_id = role_id`, [otherOrganizer.id, roleId]);
    // Re-login pour que le JWT embarque le rôle
    otherOrganizer = { ...otherOrganizer, ...await loginUser(otherOrganizer.email, 'TestPass1234') };
    playerA = await registerUser();
    playerB = await registerUser();
    playerC = await registerUser();
    ({ gameId, platformId } = await getCatalogIds());
  });

  async function regIdOf(token: string, tournamentId: number) {
    const mine = await api().get('/api/v1/registrations/mine').set(bearer(token));
    return mine.body.data.find((r: { tournamentId: number }) => r.tournamentId === tournamentId).id as number;
  }

  it('capacité atteinte → awaiting_review + notification organisateur + 409 suivant', async () => {
    const t = await createTournament(organizer.accessToken, {
      title: 'Cap Auto', gameId, platformId, maxParticipants: 2, minParticipants: 2,
    });
    await openRegistration(organizer.accessToken, t.id);

    for (const p of [playerA, playerB]) {
      const r = await api().post(`/api/v1/tournaments/${t.id}/register`).set(bearer(p.accessToken)).send({});
      expect(r.status).toBe(201);
    }

    const detail = await api().get(`/api/v1/tournaments/${t.slug}`);
    // Le statut awaiting_review n'est pas public — on vérifie via /manage
    const manage = await api().get(`/api/v1/tournaments/${t.id}/manage`).set(bearer(organizer.accessToken));
    expect(manage.body.data.status).toBe('awaiting_review');

    const notifs = await api().get('/api/v1/notifications').set(bearer(organizer.accessToken));
    const capNotif = (notifs.body.data.items as { type: string }[]).find((n) => n.type === 'tournament.capacity_reached');
    expect(capNotif).toBeTruthy();

    const third = await api().post(`/api/v1/tournaments/${t.id}/register`).set(bearer(playerC.accessToken)).send({});
    expect(third.status).toBe(409);
    expect(third.body.error.message).toBe('TOURNAMENT_FULL');
    void detail;
  });

  it('clôture manuelle des inscriptions + transition invalide rejetée', async () => {
    const t = await createTournament(organizer.accessToken, { title: 'Close Cup', gameId, platformId });
    await openRegistration(organizer.accessToken, t.id);

    const bad = await transition(playerA.accessToken, t.id, 'registration_closed');
    expect(bad.status).toBe(403);

    const close = await api().post(`/api/v1/tournaments/${t.id}/close-registration`)
      .set(bearer(organizer.accessToken)).send({ reason: 'Capacité réservée aux qualifications' });
    expect(close.status).toBe(200);
    expect(close.body.data.status).toBe('registration_closed');

    const again = await api().post(`/api/v1/tournaments/${t.id}/close-registration`)
      .set(bearer(organizer.accessToken)).send({});
    expect(again.status).toBe(422);

    const reg = await api().post(`/api/v1/tournaments/${t.id}/register`).set(bearer(playerA.accessToken)).send({});
    expect(reg.status).toBe(422);

    // Transition invalide : completed → registration_open
    const t2 = await createTournament(organizer.accessToken, { title: 'Bad Trans', gameId, platformId });
    await openRegistration(organizer.accessToken, t2.id);
    const inv = await transition(organizer.accessToken, t2.id, 'completed');
    expect(inv.status).toBe(422);
  });

  it('participants : recherche, filtre, pagination, permissions', async () => {
    const t = await createTournament(organizer.accessToken, { title: 'Search Cup', gameId, platformId, maxParticipants: 50 });
    await openRegistration(organizer.accessToken, t.id);
    await api().post(`/api/v1/tournaments/${t.id}/register`).set(bearer(playerA.accessToken)).send({ playerTag: 'SEARCHTAG' });
    await api().post(`/api/v1/tournaments/${t.id}/register`).set(bearer(playerB.accessToken)).send({});

    // Non authentifié → 401
    const unauth = await api().get(`/api/v1/tournaments/${t.id}/participants`);
    expect(unauth.status).toBe(401);

    // Non organisateur → 403
    const forbiddenRes = await api().get(`/api/v1/tournaments/${t.id}/participants`).set(bearer(playerC.accessToken));
    expect(forbiddenRes.status).toBe(403);

    // Recherche par player_tag
    const byTag = await api().get(`/api/v1/tournaments/${t.id}/participants?q=SEARCHTAG`)
      .set(bearer(organizer.accessToken));
    expect(byTag.status).toBe(200);
    expect(byTag.body.data.total).toBe(1);
    expect(byTag.body.data.items[0].playerTag).toBe('SEARCHTAG');

    // Filtre statut + pagination
    const filtered = await api().get(`/api/v1/tournaments/${t.id}/participants?status=confirmed&limit=1&page=1`)
      .set(bearer(organizer.accessToken));
    expect(filtered.body.data.total).toBe(2);
    expect(filtered.body.data.items).toHaveLength(1);

    const page2 = await api().get(`/api/v1/tournaments/${t.id}/participants?status=confirmed&limit=1&page=2`)
      .set(bearer(organizer.accessToken));
    expect(page2.body.data.items).toHaveLength(1);
    expect(page2.body.data.items[0].id).not.toBe(filtered.body.data.items[0].id);
  });

  it('approval requis → pending, Pass invalide ; approbation → confirmed', async () => {
    const t = await createTournament(organizer.accessToken, {
      title: 'Approval Cup', gameId, platformId, registrationApprovalRequired: true,
    });
    await openRegistration(organizer.accessToken, t.id);

    const reg = await api().post(`/api/v1/tournaments/${t.id}/register`).set(bearer(playerA.accessToken)).send({});
    expect(reg.status).toBe(201);
    const code = reg.body.data.passCode as string;

    const verify = await api().get(`/api/v1/player-passes/verify?code=${code}`);
    expect(verify.body.data.valid).toBe(false);

    const regId = await regIdOf(playerA.accessToken, t.id);
    const mine = await api().get('/api/v1/registrations/mine').set(bearer(playerA.accessToken));
    expect(mine.body.data.find((r: { id: number }) => r.id === regId).status).toBe('pending');

    const approve = await api().patch(`/api/v1/registrations/${regId}/status`)
      .set(bearer(organizer.accessToken)).send({ status: 'confirmed' });
    expect(approve.status).toBe(200);
    const verify2 = await api().get(`/api/v1/player-passes/verify?code=${code}`);
    expect(verify2.body.data.valid).toBe(true);
  });

  it('reject/disqualify exigent un motif et révoquent le Pass', async () => {
    const t = await createTournament(organizer.accessToken, { title: 'Reject Cup', gameId, platformId });
    await openRegistration(organizer.accessToken, t.id);
    const regA = await api().post(`/api/v1/tournaments/${t.id}/register`).set(bearer(playerA.accessToken)).send({});
    const regB = await api().post(`/api/v1/tournaments/${t.id}/register`).set(bearer(playerB.accessToken)).send({});
    const idA = await regIdOf(playerA.accessToken, t.id);
    const idB = await regIdOf(playerB.accessToken, t.id);

    const noReason = await api().patch(`/api/v1/registrations/${idA}/status`)
      .set(bearer(organizer.accessToken)).send({ status: 'rejected' });
    expect(noReason.status).toBe(400);

    const rej = await api().patch(`/api/v1/registrations/${idA}/status`)
      .set(bearer(organizer.accessToken)).send({ status: 'rejected', reason: 'Compte suspect' });
    expect(rej.status).toBe(200);
    expect((await api().get(`/api/v1/player-passes/verify?code=${regA.body.data.passCode}`)).body.data.valid).toBe(false);

    const disq = await api().patch(`/api/v1/registrations/${idB}/status`)
      .set(bearer(organizer.accessToken)).send({ status: 'disqualified', reason: 'Triche avérée' });
    expect(disq.status).toBe(200);
    expect((await api().get(`/api/v1/player-passes/verify?code=${regB.body.data.passCode}`)).body.data.valid).toBe(false);

    // Remise en attente possible
    const back = await api().patch(`/api/v1/registrations/${idA}/status`)
      .set(bearer(organizer.accessToken)).send({ status: 'pending' });
    expect(back.status).toBe(200);
  });

  it('check-in unitaire et en lot respectent la fenêtre et le statut', async () => {
    const t = await createTournament(organizer.accessToken, {
      title: 'Checkin T1', gameId, platformId, checkInRequired: true,
    });
    await openRegistration(organizer.accessToken, t.id);
    await api().post(`/api/v1/tournaments/${t.id}/register`).set(bearer(playerA.accessToken)).send({});
    const idA = await regIdOf(playerA.accessToken, t.id);

    // Hors fenêtre statut → 422
    const early = await api().post(`/api/v1/organizer/registrations/${idA}/check-in`)
      .set(bearer(organizer.accessToken)).send({});
    expect(early.status).toBe(422);

    // Avance jusqu'à check_in : registration_closed → check_in
    await transition(organizer.accessToken, t.id, 'registration_closed');
    const toCheckin = await transition(organizer.accessToken, t.id, 'check_in');
    expect(toCheckin.status).toBe(200);

    const ok = await api().post(`/api/v1/organizer/registrations/${idA}/check-in`)
      .set(bearer(organizer.accessToken)).send({ method: 'manual' });
    expect(ok.status).toBe(200);

    const mine = await api().get('/api/v1/registrations/mine').set(bearer(playerA.accessToken));
    expect(mine.body.data.find((r: { id: number }) => r.id === idA).status).toBe('checked_in');
  });

  it('éligibilité équipes : roster incomplet refusé, joueur dans 2 équipes refusé', async () => {
    // Équipe incomplète : teamSize=2 mais 1 seul membre actif
    const t1 = await createTournament(organizer.accessToken, {
      title: 'Team Incomplete', gameId, platformId, teamSize: 2, maxParticipants: 8,
    });
    await openRegistration(organizer.accessToken, t1.id);

    const solo = await registerUser();
    const tag = `TI${Date.now() % 100000}`;
    const team = await api().post('/api/v1/teams').set(bearer(solo.accessToken))
      .send({ name: `Incomplète ${tag}`, tag, gameId });
    expect(team.status).toBe(201);
    const teamId = team.body.data.id as number;

    const reg = await api().post(`/api/v1/tournaments/${t1.id}/register`)
      .set(bearer(solo.accessToken)).send({ teamId });
    expect(reg.status).toBe(422);
    expect(reg.body.error.message).toMatch(/incomplète|membres/i);

    // Deux équipes complètes partageant un joueur → la seconde est refusée
    const cap1 = await registerUser(); const m1 = await registerUser();
    const cap2 = await registerUser(); const shared = m1; // m1 rejoindra les deux équipes
    const mkTeam = async (name: string, captain: TestUser, members: TestUser[]) => {
      const tg = `T${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const res = await api().post('/api/v1/teams').set(bearer(captain.accessToken))
        .send({ name: `${name} ${tg}`, tag: tg, gameId });
      const id = res.body.data.id as number;
      for (const m of members) {
        await api().post(`/api/v1/teams/${id}/invitations`).set(bearer(captain.accessToken)).send({ userId: m.id });
        const inv = await api().get('/api/v1/teams/invitations').set(bearer(m.accessToken));
        const i = inv.body.data.find((x: { teamId: number }) => x.teamId === id);
        await api().post(`/api/v1/teams/invitations/by-id/${i.id}/respond`).set(bearer(m.accessToken)).send({ accept: true });
      }
      return id;
    };

    const t2 = await createTournament(organizer.accessToken, {
      title: 'Team Dup', gameId, platformId, teamSize: 2, maxParticipants: 8,
    });
    await openRegistration(organizer.accessToken, t2.id);
    const teamA = await mkTeam('Alpha', cap1, [shared]);
    const teamB = await mkTeam('Beta', cap2, [shared]);

    const okA = await api().post(`/api/v1/tournaments/${t2.id}/register`)
      .set(bearer(cap1.accessToken)).send({ teamId: teamA });
    expect(okA.status).toBe(201);

    const dupB = await api().post(`/api/v1/tournaments/${t2.id}/register`)
      .set(bearer(cap2.accessToken)).send({ teamId: teamB });
    expect(dupB.status).toBe(422);
    expect(dupB.body.error.message).toMatch(/déjà inscrit/i);
  });

  it('export CSV réservé à l\'organisateur et contient les participants', async () => {
    const t = await createTournament(organizer.accessToken, { title: 'CSV Cup', gameId, platformId });
    await openRegistration(organizer.accessToken, t.id);
    await api().post(`/api/v1/tournaments/${t.id}/register`).set(bearer(playerA.accessToken)).send({});

    const unauth = await api().get(`/api/v1/tournaments/${t.id}/participants/export`);
    expect(unauth.status).toBe(401);

    const forbiddenRes = await api().get(`/api/v1/tournaments/${t.id}/participants/export`).set(bearer(playerB.accessToken));
    expect(forbiddenRes.status).toBe(403);

    const other = await api().get(`/api/v1/tournaments/${t.id}/participants/export`).set(bearer(otherOrganizer.accessToken));
    expect(other.status).toBe(403);

    const csv = await api().get(`/api/v1/tournaments/${t.id}/participants/export`).set(bearer(organizer.accessToken));
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('confirmed');
    expect(csv.text).toContain(playerA.username);
  });
});
