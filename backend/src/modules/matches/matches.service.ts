import type mysql from 'mysql2/promise';
import { query, queryOne, transaction, txQuery } from '../../database/pool.js';
import { notFound, unprocessable } from '../../utils/httpError.js';
import { getOwnedTournament } from '../tournaments/tournaments.service.js';
import { auditLog } from '../../services/audit.service.js';

// Statuts où l'organisateur peut gérer bracket/matchs
const BRACKET_STATUSES = ['registration_closed', 'check_in', 'in_progress'];
const RESULT_STATUSES = ['in_progress'];
const PUBLISH_STATUSES = ['in_progress', 'completed'];
const POINTS = { win: 3, draw: 1, loss: 0 };

interface ParticipantInput {
  side: 1 | 2;
  participantType: 'user' | 'team';
  userId?: number;
  teamId?: number;
}

async function getTournamentForMatches(tournamentId: number) {
  const t = await queryOne<{ id: number; status: string; format: string; team_size: number }>(
    'SELECT id, status, format, team_size FROM tournaments WHERE id = ? AND deleted_at IS NULL',
    [tournamentId],
  );
  if (!t) throw notFound('Tournoi introuvable');
  return t;
}

function assertBracketEditable(t: { status: string }) {
  if (!BRACKET_STATUSES.includes(t.status)) {
    throw unprocessable(`Gestion des matchs impossible au statut « ${t.status} »`);
  }
}

// Valide qu'un participant est bien inscrit (et_checked_in) au tournoi.
async function assertRegistered(
  conn: mysql.PoolConnection,
  tournamentId: number,
  p: ParticipantInput,
) {
  if (p.participantType === 'user') {
    const reg = await txQuery<{ id: number }>(
      conn,
      `SELECT id FROM registrations WHERE tournament_id = ? AND user_id = ?
       AND status IN ('pending','confirmed','checked_in') LIMIT 1`,
      [tournamentId, p.userId],
    );
    if (!reg.length) throw unprocessable(`Le joueur #${p.userId} n'est pas inscrit à ce tournoi`);
    return;
  }
  const reg = await txQuery<{ id: number }>(
    conn,
    `SELECT id FROM registrations WHERE tournament_id = ? AND team_id = ?
     AND status IN ('pending','confirmed','checked_in') LIMIT 1`,
    [tournamentId, p.teamId],
  );
  if (!reg.length) throw unprocessable(`L'équipe #${p.teamId} n'est pas inscrite à ce tournoi`);
}

// ── Lectures ────────────────────────────────────────────────────────
export async function listMatches(tournamentId: number) {
  const t = await getTournamentForMatches(tournamentId);
  if (t.status === 'draft') throw notFound('Tournoi introuvable');
  const matches = await query(
    `SELECT id, round_number AS roundNumber, position, label, status,
            scheduled_at AS scheduledAt, best_of AS bestOf, stream_url AS streamUrl,
            created_at AS createdAt
     FROM matches WHERE tournament_id = ? ORDER BY round_number, position, id`,
    [tournamentId],
  );
  if (!matches.length) return [];
  const parts = await query(
    `SELECT mp.match_id AS matchId, mp.side, mp.participant_type AS participantType,
            mp.user_id AS userId, mp.team_id AS teamId, mp.seed, mp.score, mp.result,
            u.username AS userName, u.display_name AS userDisplayName,
            tm.name AS teamName, tm.tag AS teamTag
     FROM match_participants mp
     LEFT JOIN users u ON u.id = mp.user_id
     LEFT JOIN teams tm ON tm.id = mp.team_id
     WHERE mp.match_id IN (${matches.map(() => '?').join(',')})
     ORDER BY mp.match_id, mp.side`,
    matches.map((m) => (m as { id: number }).id),
  );
  const byMatch = new Map<number, unknown[]>();
  for (const p of parts as { matchId: number }[]) {
    const arr = byMatch.get(p.matchId) ?? [];
    arr.push(p);
    byMatch.set(p.matchId, arr);
  }
  return (matches as { id: number }[]).map((m) => ({ ...m, participants: byMatch.get(m.id) ?? [] }));
}

export async function listRankings(tournamentId: number) {
  const t = await getTournamentForMatches(tournamentId);
  if (['draft', 'published', 'registration_open'].includes(t.status)) {
    return { items: [], total: 0 };
  }
  const rows = await query(
    `SELECT r.entity_type AS entityType, r.entity_id AS entityId,
            r.points, r.wins, r.losses, r.updated_at AS updatedAt,
            u.username AS userName, u.display_name AS userDisplayName,
            tm.name AS teamName, tm.tag AS teamTag
     FROM rankings r
     LEFT JOIN users u ON r.entity_type = 'user' AND u.id = r.entity_id
     LEFT JOIN teams tm ON r.entity_type = 'team' AND tm.id = r.entity_id
     WHERE r.tournament_id = ?
     ORDER BY r.points DESC, r.wins DESC, r.losses ASC, r.entity_id`,
    [tournamentId],
  );
  return { items: rows, total: rows.length };
}

// ── Gestion organisateur ────────────────────────────────────────────
export async function createMatch(organizerId: number, tournamentId: number, input: {
  roundNumber: number; position?: number; label?: string; scheduledAt?: string | null;
  bestOf?: number | null; streamUrl?: string | null; participants: ParticipantInput[];
}, isAdmin: boolean, req: import('express').Request) {
  const t = await getTournamentForMatches(tournamentId);
  await getOwnedTournament(organizerId, tournamentId, isAdmin);
  assertBracketEditable(t);
  const sides = input.participants.map((p) => p.side).sort();
  if (sides[0] !== 1 || sides[1] !== 2) throw unprocessable('Exactement deux participants (côtés 1 et 2) requis');

  const matchId = await transaction(async (conn) => {
    for (const p of input.participants) await assertRegistered(conn, tournamentId, p);
    const position = input.position ?? await nextPosition(conn, tournamentId, input.roundNumber);
    const [res] = await conn.query(
      `INSERT INTO matches (tournament_id, round_number, position, label, scheduled_at, best_of, stream_url, created_by)
       VALUES (?,?,?,?,?,?,?,?)`,
      [tournamentId, input.roundNumber, position, input.label ?? null,
       input.scheduledAt ?? null, input.bestOf ?? null, input.streamUrl ?? null, organizerId],
    );
    const id = (res as { insertId: number }).insertId;
    for (const p of input.participants) {
      await conn.query(
        `INSERT INTO match_participants (match_id, side, participant_type, user_id, team_id)
         VALUES (?,?,?,?,?)`,
        [id, p.side, p.participantType, p.userId ?? null, p.teamId ?? null],
      );
    }
    return id;
  });
  await auditLog(req, organizerId, 'match.create', 'match', matchId, { tournamentId });
  return { id: matchId };
}

async function nextPosition(
  conn: mysql.PoolConnection,
  tournamentId: number, roundNumber: number,
): Promise<number> {
  const rows = await txQuery<{ pos: number }>(conn,
    'SELECT COALESCE(MAX(position),0)+1 AS pos FROM matches WHERE tournament_id=? AND round_number=?',
    [tournamentId, roundNumber]);
  return rows[0]?.pos ?? 1;
}

export async function getMatchForOrganizer(userId: number, matchId: number, isAdmin: boolean) {
  const m = await queryOne<{ id: number; tournament_id: number; status: string }>(
    'SELECT id, tournament_id, status FROM matches WHERE id = ?', [matchId]);
  if (!m) throw notFound('Match introuvable');
  await getOwnedTournament(userId, m.tournament_id, isAdmin);
  const t = await getTournamentForMatches(m.tournament_id);
  return { ...m, tournament: t };
}

export async function updateMatch(userId: number, matchId: number, input: Record<string, unknown>, isAdmin: boolean, req: import('express').Request) {
  const m = await getMatchForOrganizer(userId, matchId, isAdmin);
  assertBracketEditable(m.tournament);
  const map: Record<string, string> = {
    roundNumber: 'round_number', position: 'position', label: 'label',
    scheduledAt: 'scheduled_at', bestOf: 'best_of', streamUrl: 'stream_url', status: 'status',
  };
  const fields: string[] = [];
  const params: unknown[] = [];
  for (const [k, col] of Object.entries(map)) {
    if (input[k] !== undefined) { fields.push(`${col} = ?`); params.push(input[k] ?? null); }
  }
  if (!fields.length) return { id: matchId };

  await transaction(async (conn) => {
    await txQuery(conn, `UPDATE matches SET ${fields.join(', ')} WHERE id = ?`, [...params, matchId]);
    // Passage à 'void' : efface les résultats et recalcule le classement
    if (input.status === 'void' && m.status === 'completed') {
      await txQuery(conn,
        'UPDATE match_participants SET score = NULL, result = NULL WHERE match_id = ?', [matchId]);
      await recomputeRankings(conn, m.tournament_id);
    }
  });
  await auditLog(req, userId, 'match.update', 'match', matchId);
  return { id: matchId };
}

export async function deleteMatch(userId: number, matchId: number, isAdmin: boolean, req: import('express').Request) {
  const m = await getMatchForOrganizer(userId, matchId, isAdmin);
  assertBracketEditable(m.tournament);
  if (['completed', 'void'].includes(m.status)) {
    throw unprocessable('Un match terminé ou annulé ne peut pas être supprimé');
  }
  await query('DELETE FROM matches WHERE id = ?', [matchId]);
  await auditLog(req, userId, 'match.delete', 'match', matchId);
  return { deleted: true };
}

// ── Résultats ───────────────────────────────────────────────────────
export async function submitResult(
  userId: number, matchId: number,
  input: { scoreSide1: number; scoreSide2: number; note?: string },
  isAdmin: boolean, req: import('express').Request,
) {
  const m = await getMatchForOrganizer(userId, matchId, isAdmin);
  const t = m.tournament;
  if (!RESULT_STATUSES.includes(t.status)) {
    throw unprocessable(`Résultats saisissables uniquement pendant « in_progress » (actuel : ${t.status})`);
  }
  if (m.status === 'void') throw unprocessable('Match annulé');

  const { notified } = await transaction(async (conn) => {
    const locked = await txQuery<{ status: string }>(
      conn, 'SELECT status FROM matches WHERE id = ? FOR UPDATE', [matchId]);
    if (!locked.length) throw notFound('Match introuvable');

    const parts = await txQuery<{
      side: number; participant_type: 'user' | 'team'; user_id: number | null; team_id: number | null;
    }>(conn,
      'SELECT side, participant_type, user_id, team_id FROM match_participants WHERE match_id = ? ORDER BY side',
      [matchId]);
    if (parts.length !== 2) throw unprocessable('Le match doit avoir exactement deux participants');

    const s1 = parts.find((p) => p.side === 1)!;
    const s2 = parts.find((p) => p.side === 2)!;
    const drawsAllowed = ['round_robin', 'group_stage'].includes(t.format);
    let r1: 'win' | 'loss' | 'draw';
    let r2: 'win' | 'loss' | 'draw';
    if (input.scoreSide1 === input.scoreSide2) {
      if (!drawsAllowed) throw unprocessable('Égalité impossible dans ce format (pas de match nul)');
      r1 = r2 = 'draw';
    } else if (input.scoreSide1 > input.scoreSide2) {
      r1 = 'win'; r2 = 'loss';
    } else {
      r1 = 'loss'; r2 = 'win';
    }

    for (const [p, score, result] of [[s1, input.scoreSide1, r1], [s2, input.scoreSide2, r2]] as const) {
      await txQuery(conn,
        'UPDATE match_participants SET score = ?, result = ? WHERE match_id = ? AND side = ?',
        [score, result, matchId, p.side]);
    }
    await txQuery(conn, `UPDATE matches SET status = 'completed' WHERE id = ?`, [matchId]);
    await recomputeRankings(conn, m.tournament_id);

    // Notifications aux participants (joueurs ou membres d'équipe)
    const notified: number[] = [];
    for (const p of [s1, s2]) {
      const uids = p.participant_type === 'user'
        ? [p.user_id!]
        : (await txQuery<{ user_id: number }>(conn,
            `SELECT user_id FROM team_members WHERE team_id = ? AND status = 'active'`, [p.team_id])).map((r) => r.user_id);
      const label = p.participant_type === 'user' ? `#${p.user_id}` : `équipe #${p.team_id}`;
      for (const uid of uids) {
        await txQuery(conn,
          `INSERT INTO notifications (user_id, type, title, body, data) VALUES (?,?,?,?,?)`,
          [uid, 'match.result', 'Résultat de match',
           `${label} — ${input.scoreSide1} vs ${input.scoreSide2}`,
           JSON.stringify({ matchId, tournamentId: m.tournament_id })]);
        notified.push(uid);
      }
    }
    return { notified };
  });

  await auditLog(req, userId, 'match.result', 'match', matchId,
    { scoreSide1: input.scoreSide1, scoreSide2: input.scoreSide2 });
  return { id: matchId, status: 'completed', notified: notified.length };
}

// Reclassement complet à partir des matchs terminés (idempotent).
async function recomputeRankings(
  conn: mysql.PoolConnection,
  tournamentId: number,
) {
  await txQuery(conn, 'DELETE FROM rankings WHERE tournament_id = ?', [tournamentId]);
  await txQuery(conn,
    `INSERT INTO rankings (tournament_id, entity_type, entity_id, user_id, team_id, points, wins, losses)
     SELECT m.tournament_id, mp.participant_type, COALESCE(mp.user_id, mp.team_id),
            CASE WHEN mp.participant_type = 'user' THEN mp.user_id END,
            CASE WHEN mp.participant_type = 'team' THEN mp.team_id END,
            SUM(CASE mp.result WHEN 'win' THEN 3 WHEN 'draw' THEN 1 ELSE 0 END),
            SUM(mp.result = 'win'),
            SUM(mp.result = 'loss')
     FROM match_participants mp
     JOIN matches m ON m.id = mp.match_id AND m.status = 'completed'
     WHERE m.tournament_id = ?
     GROUP BY mp.participant_type, COALESCE(mp.user_id, mp.team_id)`,
    [tournamentId]);
}

// ── Résultats officiels (podium) ────────────────────────────────────
export async function publishResults(
  userId: number, tournamentId: number,
  results: { placement: number; entityType: 'user' | 'team'; entityId: number; points: number; prizeLabel?: string }[],
  isAdmin: boolean, req: import('express').Request,
) {
  const t = await getTournamentForMatches(tournamentId);
  if (!PUBLISH_STATUSES.includes(t.status)) {
    throw unprocessable(`Publication des résultats impossible au statut « ${t.status} »`);
  }
  await getOwnedTournament(userId, tournamentId, isAdmin);

  const placements = results.map((r) => r.placement);
  if (new Set(placements).size !== placements.length) {
    throw unprocessable('Les placements doivent être uniques');
  }

  await transaction(async (conn) => {
    await txQuery(conn, 'DELETE FROM results WHERE tournament_id = ?', [tournamentId]);
    for (const r of results) {
      await txQuery(conn,
        `INSERT INTO results (tournament_id, entity_type, entity_id, user_id, team_id, placement, points, prize_label, published_at)
         VALUES (?,?,?,?,?,?,?,?,NOW())`,
        [tournamentId, r.entityType, r.entityId,
         r.entityType === 'user' ? r.entityId : null,
         r.entityType === 'team' ? r.entityId : null,
         r.placement, r.points, r.prizeLabel ?? null]);
    }
  });
  await auditLog(req, userId, 'tournament.results.publish', 'tournament', tournamentId,
    { count: results.length });
  return { published: results.length };
}
