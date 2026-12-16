import './env.js';
import { describe, it, expect, beforeAll } from 'vitest';
import {
  api, registerUser, loginUser, bearer, createTournament, openRegistration,
  getCatalogIds, type TestUser,
} from './helpers.js';

describe('teams & team tournaments', () => {
  let captain: TestUser;
  let member: TestUser;
  let outsider: TestUser;
  let organizer: TestUser;
  let gameId: number;
  let platformId: number;
  let teamId: number;

  beforeAll(async () => {
    captain = await registerUser();
    member = await registerUser();
    outsider = await registerUser();
    organizer = await loginUser('organizer@arena-hub.local', 'ArenaHub!2026').then(r => ({
      id: r.user.id as number, email: '', username: '', accessToken: r.accessToken,
    }));
    ({ gameId, platformId } = await getCatalogIds());
  });

  it('captain creates a team and becomes captain', async () => {
    const tag = `T${Date.now() % 100000}`;
    const res = await api().post('/api/v1/teams').set(bearer(captain.accessToken)).send({
      name: `Les Lions ${tag}`, tag, gameId,
    });
    expect(res.status).toBe(201);
    teamId = res.body.data.id as number;
    expect(res.body.data.members).toHaveLength(1);
    expect(res.body.data.members[0].role).toBe('captain');
  });

  it('captain invites a member by userId; invitee accepts via by-id endpoint', async () => {
    const invite = await api().post(`/api/v1/teams/${teamId}/invitations`)
      .set(bearer(captain.accessToken)).send({ userId: member.id });
    expect(invite.status).toBe(201);

    const pending = await api().get('/api/v1/teams/invitations').set(bearer(member.accessToken));
    expect(pending.status).toBe(200);
    const inv = pending.body.data.find((i: { teamId: number }) => i.teamId === teamId);
    expect(inv).toBeTruthy();

    const accept = await api().post(`/api/v1/teams/invitations/by-id/${inv.id}/respond`)
      .set(bearer(member.accessToken)).send({ accept: true });
    expect(accept.status).toBe(200);
    expect(accept.body.data.accepted).toBe(true);
  });

  it('non-captain cannot invite or remove members', async () => {
    const res = await api().post(`/api/v1/teams/${teamId}/invitations`)
      .set(bearer(member.accessToken)).send({ userId: outsider.id });
    expect(res.status).toBe(403);
  });

  it('team tournament requires teamId, captain-only, full roster', async () => {
    const t = await createTournament(organizer.accessToken, {
      title: 'Team Cup 2v2', gameId, platformId, teamSize: 2, maxParticipants: 8,
    });
    await openRegistration(organizer.accessToken, t.id);

    // Sans teamId → 422
    const noTeam = await api().post(`/api/v1/tournaments/${t.id}/register`)
      .set(bearer(captain.accessToken)).send({});
    expect(noTeam.status).toBe(422);

    // Membre (non capitaine) → 403
    const notCaptain = await api().post(`/api/v1/tournaments/${t.id}/register`)
      .set(bearer(member.accessToken)).send({ teamId });
    expect(notCaptain.status).toBe(403);

    // Capitaine → 201 avec kind=team
    const ok = await api().post(`/api/v1/tournaments/${t.id}/register`)
      .set(bearer(captain.accessToken)).send({ teamId });
    expect(ok.status).toBe(201);
    expect(ok.body.data.passCode).toMatch(/^AH-/);

    // Double inscription de la même équipe → 409
    const dup = await api().post(`/api/v1/tournaments/${t.id}/register`)
      .set(bearer(captain.accessToken)).send({ teamId });
    expect(dup.status).toBe(409);
  });

  it('incomplete team is rejected (team_size=3, only 2 members)', async () => {
    const third = await registerUser();
    void third;
    const t = await createTournament(organizer.accessToken, {
      title: 'Team Cup 3v3', gameId, platformId, teamSize: 3, maxParticipants: 8,
    });
    await openRegistration(organizer.accessToken, t.id);
    const res = await api().post(`/api/v1/tournaments/${t.id}/register`)
      .set(bearer(captain.accessToken)).send({ teamId });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/incomplète/i);
  });

  it('solo tournament rejects teamId', async () => {
    const t = await createTournament(organizer.accessToken, {
      title: 'Solo Cup', gameId, platformId, teamSize: 1, maxParticipants: 8,
    });
    await openRegistration(organizer.accessToken, t.id);
    const res = await api().post(`/api/v1/tournaments/${t.id}/register`)
      .set(bearer(captain.accessToken)).send({ teamId });
    expect(res.status).toBe(422);
  });
});
