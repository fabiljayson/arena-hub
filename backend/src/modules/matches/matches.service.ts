import type mysql from 'mysql2/promise';
import { query, queryOne, transaction, txQuery, txQueryOne } from '../../database/pool.js';
import { forbidden, notFound, unprocessable } from '../../utils/httpError.js';
import { getOwnedTournament } from '../tournaments/tournaments.service.js';
import { auditLog } from '../../services/audit.service.js';
import { enqueueEmail } from '../../services/jobQueue.service.js';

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
  await ensureBracketProgress(tournamentId);
  const matches = await query(
    `SELECT id, round_number AS roundNumber, position, label, status,
            scheduled_at AS scheduledAt, best_of AS bestOf, stream_url AS streamUrl,
            bracket_id AS bracketId,
            validated_at AS validatedAt, validated_by AS validatedBy,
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
  const ids = matches.map((m) => (m as { id: number }).id);
  const disputes = await query<{ matchId: number; c: number }>(
    `SELECT match_id AS matchId, COUNT(*) AS c FROM match_disputes
     WHERE match_id IN (${ids.map(() => '?').join(',')}) AND status = 'open'
     GROUP BY match_id`, ids);
  const disputeCount = new Map(disputes.map((d) => [Number(d.matchId), Number(d.c)]));
  return (matches as { id: number }[]).map((m) => ({
    ...m,
    participants: byMatch.get(m.id) ?? [],
    openDisputes: disputeCount.get(m.id) ?? 0,
  }));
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
    // Passage à 'void' : efface les résultats, rétracte l'avancement bracket
    // et recalcule le classement
    if (input.status === 'void' && ['completed', 'walkover'].includes(m.status)) {
      await txQuery(conn,
        'UPDATE match_participants SET score = NULL, result = NULL WHERE match_id = ?', [matchId]);
      await revertAdvancement(conn, matchId);
      await recomputeRankings(conn, m.tournament_id);
    }
  });
  await auditLog(req, userId, 'match.update', 'match', matchId);
  return { id: matchId };
}

export async function deleteMatch(userId: number, matchId: number, isAdmin: boolean, req: import('express').Request) {
  const m = await getMatchForOrganizer(userId, matchId, isAdmin);
  assertBracketEditable(m.tournament);
  if (['completed', 'walkover', 'void'].includes(m.status)) {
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
  if (!['scheduled', 'live'].includes(m.status)) {
    throw unprocessable(`Résultat impossible sur un match « ${m.status} »`);
  }

  const { participantIds } = await transaction(async (conn) => {
    const locked = await txQuery<{ status: string }>(
      conn, 'SELECT status FROM matches WHERE id = ? FOR UPDATE', [matchId]);
    if (!locked.length) throw notFound('Match introuvable');
    if (!['scheduled', 'live'].includes(locked[0].status)) {
      throw unprocessable(`Résultat impossible sur un match « ${locked[0].status} »`);
    }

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
    await advanceWinner(conn, matchId);
    await recomputeRankings(conn, m.tournament_id);

    // Notifications aux participants (joueurs ou membres d'équipe)
    const participantIds: number[] = [];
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
        participantIds.push(uid);
      }
    }
    return { participantIds };
  });

  // Auto-complétion si c'était le dernier match en cours
  await ensureBracketProgress(m.tournament_id);

  // Emails via outbox (post-commit)
  for (const uid of participantIds) {
    await enqueueEmail(uid, 'match.result', {
      subject: 'Arena Hub — Résultat de match',
      text: `Match #${matchId} : score ${input.scoreSide1} – ${input.scoreSide2}. Consultez votre espace joueur.`,
    });
  }

  await auditLog(req, userId, 'match.result', 'match', matchId,
    { scoreSide1: input.scoreSide1, scoreSide2: input.scoreSide2 });
  return { id: matchId, status: 'completed', notified: participantIds.length };
}

// Reclassement complet à partir des matchs terminés (idempotent).
async function recomputeRankings(
  conn: mysql.PoolConnection,
  tournamentId: number,
) {
  await txQuery(conn, 'DELETE FROM rankings WHERE tournament_id = ?', [tournamentId]);
  await txQuery(conn,
    `INSERT INTO rankings (tournament_id, entity_type, entity_id, user_id, team_id, points, wins, losses)
     SELECT MAX(m.tournament_id), mp.participant_type, COALESCE(mp.user_id, mp.team_id),
            MAX(CASE WHEN mp.participant_type = 'user' THEN mp.user_id END),
            MAX(CASE WHEN mp.participant_type = 'team' THEN mp.team_id END),
            SUM(CASE mp.result WHEN 'win' THEN 3 WHEN 'draw' THEN 1 ELSE 0 END),
            SUM(mp.result = 'win'),
            SUM(mp.result = 'loss')
     FROM match_participants mp
     JOIN matches m ON m.id = mp.match_id AND m.status IN ('completed','walkover')
     WHERE m.tournament_id = ?
     GROUP BY mp.participant_type, COALESCE(mp.user_id, mp.team_id)`,
    [tournamentId]);
}

// ── "Mes matchs" (vue joueur, T5) ───────────────────────────────────
export async function listMyMatches(userId: number) {
  // Résout d'abord les BYE/avancements en attente sur les tournois concernés
  const tids = await query<{ tournament_id: number }>(
    `SELECT DISTINCT m.tournament_id FROM match_participants mp
     JOIN matches m ON m.id = mp.match_id
     WHERE (mp.participant_type = 'user' AND mp.user_id = ?)
        OR (mp.participant_type = 'team' AND mp.team_id IN (
             SELECT team_id FROM team_members WHERE user_id = ? AND status = 'active'))`,
    [userId, userId]);
  for (const t of tids) await ensureBracketProgress(Number(t.tournament_id));

  const rows = await query<{
    matchId: number; tournamentId: number; tournamentTitle: string; tournamentStatus: string;
    roundNumber: number; position: number; label: string | null; status: string;
    scheduledAt: string | null; validatedAt: string | null;
    mySide: number; myScore: number | null; myResult: string | null;
    oppSide: number | null; oppType: string | null; oppUserId: number | null; oppTeamId: number | null;
    oppUserName: string | null; oppTeamName: string | null; oppTeamTag: string | null;
    oppScore: number | null; oppResult: string | null;
    openDisputes: number;
  }>(
    `SELECT m.id AS matchId, m.tournament_id AS tournamentId, t.title AS tournamentTitle,
            t.status AS tournamentStatus,
            m.round_number AS roundNumber, m.position, m.label, m.status,
            m.scheduled_at AS scheduledAt, m.validated_at AS validatedAt,
            mp.side AS mySide, mp.score AS myScore, mp.result AS myResult,
            opp.side AS oppSide, opp.participant_type AS oppType,
            opp.user_id AS oppUserId, opp.team_id AS oppTeamId,
            COALESCE(ou.display_name, ou.username) AS oppUserName,
            ot.name AS oppTeamName, ot.tag AS oppTeamTag,
            opp.score AS oppScore, opp.result AS oppResult,
            (SELECT COUNT(*) FROM match_disputes d
             WHERE d.match_id = m.id AND d.status = 'open') AS openDisputes
     FROM match_participants mp
     JOIN matches m ON m.id = mp.match_id
     JOIN tournaments t ON t.id = m.tournament_id AND t.deleted_at IS NULL
     LEFT JOIN match_participants opp ON opp.match_id = m.id AND opp.side <> mp.side
     LEFT JOIN users ou ON ou.id = opp.user_id
     LEFT JOIN teams ot ON ot.id = opp.team_id
     WHERE (mp.participant_type = 'user' AND mp.user_id = ?)
        OR (mp.participant_type = 'team' AND mp.team_id IN (
             SELECT team_id FROM team_members WHERE user_id = ? AND status = 'active'))
     ORDER BY m.scheduled_at IS NULL, m.scheduled_at, m.id`,
    [userId, userId]);

  return rows.map((r) => ({
    matchId: Number(r.matchId), tournamentId: Number(r.tournamentId),
    tournamentTitle: r.tournamentTitle, tournamentStatus: r.tournamentStatus,
    roundNumber: Number(r.roundNumber), position: Number(r.position),
    label: r.label, status: r.status,
    scheduledAt: r.scheduledAt, validatedAt: r.validatedAt,
    mySide: Number(r.mySide), myScore: r.myScore == null ? null : Number(r.myScore),
    myResult: r.myResult,
    opponent: r.oppSide == null ? null : {
      side: Number(r.oppSide),
      type: r.oppType,
      userId: r.oppUserId == null ? null : Number(r.oppUserId),
      teamId: r.oppTeamId == null ? null : Number(r.oppTeamId),
      name: r.oppType === 'team' ? (r.oppTeamName ?? `Équipe #${r.oppTeamId}`) : (r.oppUserName ?? `Joueur #${r.oppUserId}`),
      tag: r.oppTeamTag,
      score: r.oppScore == null ? null : Number(r.oppScore),
      result: r.oppResult,
    },
    openDisputes: Number(r.openDisputes),
  }));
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

// ── Progression automatique du bracket (T4) ─────────────────────────
// Règles :
//  - Un match bracket « bye » = 1 seul participant matérialisé, sans sources
//    (round 1 uniquement). Il est automatiquement complété et son vainqueur
//    est injecté dans le match suivant via source_a/b_match_id.
//  - Après chaque résultat/walkover, le vainqueur (result='win') avance.
//  - Un match des tours suivants avec 1 participant et des sources non nulles
//    N'EST PAS un bye : il attend son second qualifié.

interface MpRow {
  side: number; participant_type: 'user' | 'team';
  user_id: number | null; team_id: number | null;
  seed: number | null; result: string | null; score: number | null;
}

async function findDownstream(
  conn: mysql.PoolConnection, matchId: number,
): Promise<{ id: number; side: 1 | 2 } | null> {
  const next = await txQueryOne<{ id: number; source_a_match_id: number | null; source_b_match_id: number | null }>(conn,
    `SELECT id, source_a_match_id, source_b_match_id FROM matches
     WHERE (source_a_match_id = ? OR source_b_match_id = ?) LIMIT 1`, [matchId, matchId]);
  if (!next) return null;
  return { id: next.id, side: next.source_a_match_id === matchId ? 1 : 2 };
}

/** Injecte le vainqueur d'un match dans le match en aval (côté correspondant). */
async function advanceWinner(conn: mysql.PoolConnection, matchId: number) {
  const win = await txQueryOne<MpRow>(conn,
    `SELECT side, participant_type, user_id, team_id, seed, result, score
     FROM match_participants WHERE match_id = ? AND result = 'win' LIMIT 1`, [matchId]);
  if (!win) return; // nul ou non joué
  const next = await findDownstream(conn, matchId);
  if (!next) return; // finale
  const existing = await txQuery<{ id: number }>(conn,
    'SELECT id FROM match_participants WHERE match_id = ? AND side = ?', [next.id, next.side]);
  if (existing.length) {
    await txQuery(conn,
      `UPDATE match_participants SET participant_type=?, user_id=?, team_id=?, seed=?
       WHERE match_id=? AND side=?`,
      [win.participant_type, win.user_id, win.team_id, win.seed, next.id, next.side]);
  } else {
    await txQuery(conn,
      `INSERT INTO match_participants (match_id, side, participant_type, user_id, team_id, seed)
       VALUES (?,?,?,?,?,?)`,
      [next.id, next.side, win.participant_type, win.user_id, win.team_id, win.seed]);
  }
}

/** Retire le participant injecté en aval (annulation de match / litige débouté). */
async function revertAdvancement(conn: mysql.PoolConnection, matchId: number) {
  const next = await findDownstream(conn, matchId);
  if (!next) return;
  const dn = await txQueryOne<{ status: string }>(conn,
    'SELECT status FROM matches WHERE id = ?', [next.id]);
  if (dn?.status !== 'scheduled') return; // trop tard, le match aval a commencé
  await txQuery(conn,
    'DELETE FROM match_participants WHERE match_id = ? AND side = ?', [next.id, next.side]);
}

/**
 * Résout les BYE du bracket : matchs du 1er tour sans sources et avec
 * exactement 1 participant → complétés automatiquement, gagnant propagé.
 * Idempotent ; appelé avant chaque lecture de matchs et après résultats.
 */
export async function ensureBracketProgress(tournamentId: number) {
  const completionRef: { value: { title: string; body: string; userIds: number[] } | null } = { value: null };
  await transaction(async (conn) => {
    for (let i = 0; i < 64; i++) {
      const byes = await txQuery<{ id: number }>(conn,
        `SELECT m.id FROM matches m
         JOIN match_participants mp ON mp.match_id = m.id
         WHERE m.tournament_id = ? AND m.bracket_id IS NOT NULL
           AND m.status = 'scheduled'
           AND m.source_a_match_id IS NULL AND m.source_b_match_id IS NULL
         GROUP BY m.id HAVING COUNT(*) = 1`, [tournamentId]);
      if (!byes.length) break;
      for (const b of byes) {
        await txQuery(conn,
          `UPDATE match_participants SET result = 'win', score = NULL WHERE match_id = ?`, [b.id]);
        await txQuery(conn, `UPDATE matches SET status = 'completed' WHERE id = ?`, [b.id]);
        await advanceWinner(conn, b.id);
      }
    }
    // Match bracket vide (aucun participant, aucun source) → annulé
    await txQuery(conn,
      `UPDATE matches m SET status = 'void'
       WHERE m.tournament_id = ? AND m.bracket_id IS NOT NULL AND m.status = 'scheduled'
         AND m.source_a_match_id IS NULL AND m.source_b_match_id IS NULL
         AND NOT EXISTS (SELECT 1 FROM match_participants mp WHERE mp.match_id = m.id)`,
      [tournamentId]);

    // Auto-complétion (T6) : bracket confirmé et plus aucun match en cours
    // → le tournoi passe à 'completed', champion annoncé, emails en file.
    const t = await txQueryOne<{ status: string; title: string; organizer_id: number }>(conn,
      'SELECT status, title, organizer_id FROM tournaments WHERE id = ?', [tournamentId]);
    if (t?.status === 'in_progress') {
      const hasBracket = await txQueryOne<{ x: number }>(conn,
        'SELECT 1 AS x FROM matches WHERE tournament_id = ? AND bracket_id IS NOT NULL LIMIT 1',
        [tournamentId]);
      const open = await txQueryOne<{ c: number }>(conn,
        `SELECT COUNT(*) AS c FROM matches WHERE tournament_id = ? AND status IN ('scheduled','live')`,
        [tournamentId]);
      if (hasBracket && Number(open?.c ?? 1) === 0) {
        await txQuery(conn, `UPDATE tournaments SET status = 'completed' WHERE id = ?`, [tournamentId]);
        const final = await txQueryOne<{
          participant_type: string; name: string | null; tag: string | null;
        }>(conn,
          `SELECT mp.participant_type,
                  COALESCE(u.display_name, u.username, tm.name) AS name, tm.tag
           FROM matches m
           JOIN match_participants mp ON mp.match_id = m.id AND mp.result = 'win'
           LEFT JOIN users u ON u.id = mp.user_id
           LEFT JOIN teams tm ON tm.id = mp.team_id
           WHERE m.tournament_id = ? AND m.bracket_id IS NOT NULL
             AND m.round_number = (SELECT MAX(round_number) FROM matches
                                   WHERE tournament_id = ? AND bracket_id IS NOT NULL)
           ORDER BY m.id DESC LIMIT 1`, [tournamentId, tournamentId]);
        const champ = final?.name ? `${final.name}${final.tag ? ` (${final.tag})` : ''}` : null;
        const body = `Le tournoi « ${t.title} » est terminé.${champ ? ` Vainqueur : ${champ}.` : ''}`;
        const parts = await txQuery<{ user_id: number }>(conn,
          `SELECT DISTINCT user_id FROM registrations
           WHERE tournament_id = ? AND status IN ('pending','confirmed','checked_in')
             AND user_id IS NOT NULL`, [tournamentId]);
        const uids = new Set<number>(parts.map((p) => Number(p.user_id)));
        uids.add(Number(t.organizer_id));
        for (const uid of uids) {
          await txQuery(conn,
            `INSERT INTO notifications (user_id, type, title, body, data) VALUES (?,?,?,?,?)`,
            [uid, 'tournament.completed', t.title, body, JSON.stringify({ tournamentId })]);
        }
        completionRef.value = { title: t.title, body, userIds: [...uids] };
      }
    }
    await recomputeRankings(conn, tournamentId);
  });
  // Emails post-commit via l'outbox (jamais dans la transaction)
  const completion = completionRef.value;
  if (completion) {
    for (const uid of completion.userIds) {
      await enqueueEmail(uid, 'tournament.completed', {
        subject: `Arena Hub — ${completion.title} terminé`, text: completion.body,
      });
    }
  }
}

// ── Walkover ────────────────────────────────────────────────────────
export async function submitWalkover(
  userId: number, matchId: number, winnerSide: 1 | 2,
  isAdmin: boolean, req: import('express').Request,
) {
  const m = await getMatchForOrganizer(userId, matchId, isAdmin);
  if (!['check_in', 'in_progress'].includes(m.tournament.status)) {
    throw unprocessable(`Walkover impossible au statut « ${m.tournament.status} »`);
  }
  if (!['scheduled', 'live'].includes(m.status)) {
    throw unprocessable(`Walkover impossible sur un match « ${m.status} »`);
  }

  const { participantIds } = await transaction(async (conn) => {
    const parts = await txQuery<MpRow>(conn,
      `SELECT side, participant_type, user_id, team_id, seed, result, score
       FROM match_participants WHERE match_id = ?`, [matchId]);
    if (parts.length !== 2) throw unprocessable('Le match doit avoir deux participants');
    const winner = parts.find((p) => p.side === winnerSide)!;
    const loser = parts.find((p) => p.side !== winnerSide)!;
    for (const [p, result] of [[winner, 'win'], [loser, 'loss']] as const) {
      await txQuery(conn,
        'UPDATE match_participants SET score = NULL, result = ? WHERE match_id = ? AND side = ?',
        [result, matchId, p.side]);
    }
    await txQuery(conn, `UPDATE matches SET status = 'walkover' WHERE id = ?`, [matchId]);
    await advanceWinner(conn, matchId);
    await recomputeRankings(conn, m.tournament_id);

    // Notifie les deux camps
    const participantIds: number[] = [];
    for (const p of [winner, loser]) {
      const uids = p.participant_type === 'user'
        ? [p.user_id!]
        : (await txQuery<{ user_id: number }>(conn,
            `SELECT user_id FROM team_members WHERE team_id = ? AND status = 'active'`, [p.team_id])).map((r) => r.user_id);
      for (const uid of uids) {
        await txQuery(conn,
          `INSERT INTO notifications (user_id, type, title, body, data) VALUES (?,?,?,?,?)`,
          [uid, 'match.walkover', 'Walkover',
           `Match #${matchId} — ${p.side === winnerSide ? 'vous gagnez' : 'vous perdez'} par forfait`,
           JSON.stringify({ matchId, tournamentId: m.tournament_id })]);
        participantIds.push(uid);
      }
    }
    return { participantIds };
  });
  await ensureBracketProgress(m.tournament_id);
  for (const uid of participantIds) {
    await enqueueEmail(uid, 'match.walkover', {
      subject: 'Arena Hub — Forfait',
      text: `Match #${matchId} : un forfait a été déclaré. Consultez votre espace joueur.`,
    });
  }
  await auditLog(req, userId, 'match.walkover', 'match', matchId, { winnerSide });
  return { id: matchId, status: 'walkover' };
}

// ── Litiges ─────────────────────────────────────────────────────────
export async function submitDispute(
  userId: number, matchId: number, reason: string, req: import('express').Request,
) {
  const m = await queryOne<{ id: number; tournament_id: number; status: string }>(
    'SELECT id, tournament_id, status FROM matches WHERE id = ?', [matchId]);
  if (!m) throw notFound('Match introuvable');
  if (!['completed', 'walkover'].includes(m.status)) {
    throw unprocessable('Seul un match terminé peut être contesté');
  }

  const parts = await query<MpRow>(
    `SELECT side, participant_type, user_id, team_id, seed, result, score
     FROM match_participants WHERE match_id = ?`, [matchId]);
  if (parts.length !== 2) throw unprocessable('Match BYE non contestable');

  // L'utilisateur doit être participant (directement ou membre actif d'une équipe engagée)
  const directOk = parts.some((p) => p.participant_type === 'user' && p.user_id === userId);
  const teamOk = !directOk && parts.some((p) => p.participant_type === 'team' && p.team_id !== null)
    ? !!(await queryOne<{ id: number }>(
        `SELECT tm.id FROM team_members tm
         JOIN match_participants mp ON mp.match_id = ? AND mp.participant_type = 'team'
           AND mp.team_id = tm.team_id
         WHERE tm.user_id = ? AND tm.status = 'active' LIMIT 1`, [matchId, userId]))
    : false;
  if (!directOk && !teamOk) throw forbidden('Vous ne participez pas à ce match');

  const open = await queryOne<{ id: number }>(
    `SELECT id FROM match_disputes WHERE match_id = ? AND status = 'open' LIMIT 1`, [matchId]);
  if (open) throw unprocessable('Un litige est déjà ouvert sur ce match');

  const t = await queryOne<{ organizer_id: number; title: string }>(
    'SELECT organizer_id, title FROM tournaments WHERE id = ?', [m.tournament_id]);
  const disputeId = await transaction(async (conn) => {
    const [res] = await conn.query(
      `INSERT INTO match_disputes (match_id, tournament_id, opened_by, reason)
       VALUES (?,?,?,?)`, [matchId, m.tournament_id, userId, reason]);
    const id = (res as { insertId: number }).insertId;
    if (t?.organizer_id && t.organizer_id !== userId) {
      await txQuery(conn,
        `INSERT INTO notifications (user_id, type, title, body, data) VALUES (?,?,?,?,?)`,
        [t.organizer_id, 'match.dispute', 'Litige sur un match',
         `Le match #${matchId} est contesté : ${reason.slice(0, 120)}`,
         JSON.stringify({ matchId, disputeId: id, tournamentId: m.tournament_id })]);
    }
    return id;
  });
  if (t?.organizer_id && t.organizer_id !== userId) {
    await enqueueEmail(t.organizer_id, 'match.dispute', {
      subject: `Arena Hub — Litige : ${t.title}`,
      text: `Le match #${matchId} du tournoi « ${t.title} » est contesté : ${reason}`,
    });
  }
  await auditLog(req, userId, 'match.dispute.open', 'match', matchId, { disputeId });
  return { id: disputeId, matchId, status: 'open' };
}

export async function listMatchDisputes(matchId: number) {
  return query(
    `SELECT d.id, d.match_id AS matchId, d.tournament_id AS tournamentId,
            d.opened_by AS openedBy, u.username AS openedByName,
            d.reason, d.status, d.resolution_note AS resolutionNote,
            d.resolved_by AS resolvedBy, d.resolved_at AS resolvedAt, d.created_at AS createdAt
     FROM match_disputes d
     LEFT JOIN users u ON u.id = d.opened_by
     WHERE d.match_id = ? ORDER BY d.id DESC`, [matchId]);
}

/** Résolution par l'organisateur : 'uphold' garde le résultat, 'overturn' rouvre le match. */
export async function resolveDispute(
  userId: number, disputeId: number,
  decision: 'uphold' | 'overturn', note: string | undefined,
  isAdmin: boolean, req: import('express').Request,
) {
  const d = await queryOne<{
    id: number; match_id: number; tournament_id: number; status: string; opened_by: number;
  }>('SELECT id, match_id, tournament_id, status, opened_by FROM match_disputes WHERE id = ?', [disputeId]);
  if (!d) throw notFound('Litige introuvable');
  await getOwnedTournament(userId, d.tournament_id, isAdmin);
  if (d.status !== 'open') throw unprocessable('Ce litige est déjà résolu');

  await transaction(async (conn) => {
    if (decision === 'overturn') {
      await txQuery(conn,
        `UPDATE matches SET status = 'scheduled', validated_at = NULL, validated_by = NULL WHERE id = ?`,
        [d.match_id]);
      await txQuery(conn,
        'UPDATE match_participants SET score = NULL, result = NULL WHERE match_id = ?', [d.match_id]);
      await revertAdvancement(conn, d.match_id);
      // Un match rouvert après auto-complétion → le tournoi repart en cours
      await txQuery(conn,
        `UPDATE tournaments SET status='in_progress' WHERE id=? AND status='completed'`,
        [d.tournament_id]);
      await txQuery(conn,
        `UPDATE match_disputes SET status='overturned', resolved_by=?, resolved_at=NOW(), resolution_note=? WHERE id=?`,
        [userId, note ?? null, disputeId]);
      const t = await txQueryOne<{ tournament_id: number }>(conn,
        'SELECT tournament_id FROM matches WHERE id = ?', [d.match_id]);
      await recomputeRankings(conn, t!.tournament_id);
    } else {
      await txQuery(conn,
        `UPDATE match_disputes SET status='upheld', resolved_by=?, resolved_at=NOW(), resolution_note=? WHERE id=?`,
        [userId, note ?? null, disputeId]);
    }
    if (d.opened_by !== userId) {
      await txQuery(conn,
        `INSERT INTO notifications (user_id, type, title, body, data) VALUES (?,?,?,?,?)`,
        [d.opened_by, 'match.dispute.resolved', 'Litige résolu',
         `Votre contestation du match #${d.match_id} a été ${decision === 'uphold' ? 'rejetée' : 'acceptée'}`,
         JSON.stringify({ matchId: d.match_id, disputeId, tournamentId: d.tournament_id })]);
    }
  });
  if (d.opened_by !== userId) {
    await enqueueEmail(d.opened_by, 'match.dispute.resolved', {
      subject: 'Arena Hub — Litige résolu',
      text: `Votre contestation du match #${d.match_id} a été ${decision === 'uphold' ? 'rejetée' : 'acceptée'}.`,
    });
  }
  await auditLog(req, userId, `match.dispute.${decision}`, 'match', d.match_id, { disputeId });
  return { id: disputeId, status: decision === 'uphold' ? 'upheld' : 'overturned' };
}

// ── Validation officielle ───────────────────────────────────────────
export async function validateResult(
  userId: number, matchId: number, isAdmin: boolean, req: import('express').Request,
) {
  const m = await getMatchForOrganizer(userId, matchId, isAdmin);
  if (!['completed', 'walkover'].includes(m.status)) {
    throw unprocessable('Seul un match terminé peut être validé');
  }
  await query(
    'UPDATE matches SET validated_at = NOW(), validated_by = ? WHERE id = ?', [userId, matchId]);
  await auditLog(req, userId, 'match.validate', 'match', matchId);
  return { id: matchId, validated: true };
}
