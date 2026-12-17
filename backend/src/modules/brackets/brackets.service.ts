import type { Request } from 'express';
import { query, queryOne, transaction, txQuery, txQueryOne } from '../../database/pool.js';
import { forbidden, notFound, unprocessable } from '../../utils/httpError.js';
import { auditLog } from '../../services/audit.service.js';
import { generateBracket, type Bracket, type BracketSide, type SeedingMethod } from './bracket.js';
import { ensureBracketProgress } from '../matches/matches.service.js';
import { notifyTournamentParticipants } from '../tournaments/tournaments.service.js';

// Statuts où un bracket peut être preview/généré/re-confirmé (versioning inclus)
const BRACKET_STATUSES = ['participants_verified', 'ready_for_bracket', 'bracket_generated'];

export interface BracketParticipant {
  kind: 'user' | 'team';
  id: number;
  label: string;
  sublabel?: string | null;
  seed: number;
}

interface RegRow {
  id: number; kind: string; userId: number; username: string; displayName: string;
  teamId: number | null; teamName: string | null; teamTag: string | null;
  registeredAt: string;
}

async function loadParticipants(tournamentId: number): Promise<BracketParticipant[]> {
  const rows = await query<RegRow>(
    `SELECT r.id, r.kind, r.user_id AS userId, u.username, u.display_name AS displayName,
            r.team_id AS teamId, tm.name AS teamName, tm.tag AS teamTag,
            r.registered_at AS registeredAt
     FROM registrations r
     JOIN users u ON u.id = r.user_id
     LEFT JOIN teams tm ON tm.id = r.team_id
     WHERE r.tournament_id = ? AND r.status IN ('confirmed','checked_in')
     ORDER BY r.registered_at ASC, r.id ASC`,
    [tournamentId]);
  return rows.map((r, i) => ({
    kind: r.kind === 'team' ? 'team' : 'user',
    id: r.kind === 'team' ? (r.teamId as number) : r.userId,
    label: r.kind === 'team' ? (r.teamName ?? `Équipe #${r.teamId}`) : (r.displayName ?? r.username),
    sublabel: r.kind === 'team' ? r.teamTag : `@${r.username}`,
    seed: i + 1,
  }));
}

interface PayloadSide {
  type: 'participant' | 'match' | 'empty';
  participant?: BracketParticipant;
  matchId?: string;
}

interface PayloadMatch {
  id: string; round: number; position: number;
  a: PayloadSide; b: PayloadSide; bye: 'a' | 'b' | null;
}

export interface BracketPayload {
  size: number; rounds: number; byes: number;
  matches: PayloadMatch[];
}

function toPayload(bracket: Bracket, participants: BracketParticipant[]): BracketPayload {
  const resolve = (s: BracketSide): PayloadSide => {
    if (s.type === 'participant') {
      return { type: 'participant', participant: participants[s.participantIndex as number] };
    }
    if (s.type === 'match') return { type: 'match', matchId: s.matchId };
    return { type: 'empty' };
  };
  return {
    size: bracket.size, rounds: bracket.rounds, byes: bracket.byes,
    matches: bracket.matches.map((m) => ({
      id: m.id, round: m.round, position: m.position,
      a: resolve(m.a), b: resolve(m.b), bye: m.bye ?? null,
    })),
  };
}

function parsePayload(raw: unknown): BracketPayload {
  return typeof raw === 'string' ? JSON.parse(raw) : (raw as BracketPayload);
}

async function assertBracketAllowed(tournamentId: number) {
  const t = await queryOne<{ id: number; status: string; organizer_id: number }>(
    'SELECT id, status, organizer_id FROM tournaments WHERE id = ? AND deleted_at IS NULL',
    [tournamentId]);
  if (!t) throw notFound('Tournoi introuvable');
  if (!BRACKET_STATUSES.includes(t.status)) {
    throw unprocessable(`Génération impossible au statut « ${t.status} » — vérifiez d'abord les participants`);
  }
  return t;
}

/** Aperçu : génère la structure sans rien persister. */
export async function previewBracket(tournamentId: number, method: SeedingMethod) {
  await assertBracketAllowed(tournamentId);
  const participants = await loadParticipants(tournamentId);
  if (participants.length < 2) throw unprocessable('Il faut au moins 2 participants confirmés');
  const bracket = generateBracket(participants.length, method);
  return { payload: toPayload(bracket, participants), participants };
}

/** Génère (ou réutilise) le draft — idempotent : un seul draft actif par tournoi. */
export async function generateDraft(tournamentId: number, method: SeedingMethod, userId: number, req: Request) {
  await assertBracketAllowed(tournamentId);
  const existing = await queryOne<{ id: number; version: number; seeding_method: string; payload: unknown }>(
    `SELECT id, version, seeding_method, payload FROM tournament_brackets
     WHERE tournament_id = ? AND status = 'draft' ORDER BY version DESC LIMIT 1`, [tournamentId]);
  if (existing) {
    return {
      bracketId: existing.id, version: Number(existing.version),
      seedingMethod: existing.seeding_method, payload: parsePayload(existing.payload), reused: true,
    };
  }

  const participants = await loadParticipants(tournamentId);
  if (participants.length < 2) throw unprocessable('Il faut au moins 2 participants confirmés');
  const bracket = generateBracket(participants.length, method);
  const payload = toPayload(bracket, participants);

  const vRow = await queryOne<{ v: number }>(
    'SELECT COALESCE(MAX(version),0)+1 AS v FROM tournament_brackets WHERE tournament_id = ?', [tournamentId]);
  const version = Number(vRow?.v ?? 1);
  await query(
    `INSERT INTO tournament_brackets
       (tournament_id, version, status, seeding_method, participant_count, bracket_size, rounds, payload, created_by)
     VALUES (?,?, 'draft', ?,?,?,?,?,?)`,
    [tournamentId, version, method, participants.length, bracket.size, bracket.rounds, JSON.stringify(payload), userId]);
  const bracketId = (await queryOne<{ id: number }>(
    'SELECT id FROM tournament_brackets WHERE tournament_id=? AND version=?',
    [tournamentId, version]))!.id;
  await auditLog(req, userId, 'bracket.generate', 'tournament', tournamentId, { bracketId, version, method });
  return { bracketId, version, seedingMethod: method, payload, reused: false };
}

function roundLabel(round: number, totalRounds: number): string {
  const fromEnd = totalRounds - round; // 0 = finale
  const names = ['Finale', 'Demi-finales', 'Quarts de finale', 'Huitièmes de finale',
    'Seizièmes de finale', 'Trente-deuxièmes', 'Soixante-quatrièmes'];
  return names[fromEnd] ?? `Tour ${round}`;
}

/**
 * Confirme le draft : matérialise les matchs (remplace les matchs existants),
 * lie les sources inter-tours, passe le bracket en 'confirmed', les versions
 * précédentes en 'superseded', et le tournoi en 'bracket_generated'.
 * Transactionnel + verrou ligne tournoi (idempotent : sans draft → 422).
 */
export async function confirmBracket(tournamentId: number, userId: number, req: Request) {
  const result = await transaction(async (conn) => {
    const tRows = await txQuery<{ id: number; status: string }>(conn,
      'SELECT id, status FROM tournaments WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [tournamentId]);
    const t = tRows[0];
    if (!t) throw notFound('Tournoi introuvable');

    const draft = await txQueryOne<{ id: number; version: number; payload: unknown }>(conn,
      `SELECT id, version, payload FROM tournament_brackets
       WHERE tournament_id = ? AND status = 'draft' ORDER BY version DESC LIMIT 1 FOR UPDATE`,
      [tournamentId]);
    if (!draft) throw unprocessable('Aucun draft de bracket à confirmer');
    if (!BRACKET_STATUSES.includes(t.status)) {
      throw unprocessable(`Confirmation impossible au statut « ${t.status} »`);
    }

    const payload = parsePayload(draft.payload);

    // Remplace les matchs existants (le bracket généré fait foi)
    await txQuery(conn, 'DELETE FROM matches WHERE tournament_id = ?', [tournamentId]);
    await txQuery(conn,
      `UPDATE tournament_brackets SET status='superseded' WHERE tournament_id = ? AND status='confirmed'`,
      [tournamentId]);

    // 1) Insert tous les matchs (sources renseignées ensuite)
    const idByMatchId = new Map<string, number>();
    for (const m of payload.matches) {
      const label = roundLabel(m.round, payload.rounds);
      const [res] = await conn.query(
        `INSERT INTO matches (tournament_id, bracket_id, round_number, position, label, status, created_by)
         VALUES (?,?,?,?,?, 'scheduled', ?)`,
        [tournamentId, draft.id, m.round, m.position + 1, label, userId]);
      idByMatchId.set(m.id, (res as { insertId: number }).insertId);
    }

    // 2) Sources + participants
    for (const m of payload.matches) {
      const dbId = idByMatchId.get(m.id)!;
      const srcA = m.a.type === 'match' ? idByMatchId.get(m.a.matchId ?? '') ?? null : null;
      const srcB = m.b.type === 'match' ? idByMatchId.get(m.b.matchId ?? '') ?? null : null;
      await txQuery(conn,
        'UPDATE matches SET source_a_match_id=?, source_b_match_id=? WHERE id=?',
        [srcA, srcB, dbId]);

      for (const [side, s] of [['a', m.a], ['b', m.b]] as const) {
        if (s.type !== 'participant' || !s.participant) continue;
        const p = s.participant;
        await txQuery(conn,
          `INSERT INTO match_participants (match_id, side, participant_type, user_id, team_id, seed)
           VALUES (?,?,?,?,?,?)`,
          [dbId, side === 'a' ? 1 : 2, p.kind, p.kind === 'user' ? p.id : null,
           p.kind === 'team' ? p.id : null, p.seed]);
      }
    }

    await txQuery(conn,
      `UPDATE tournament_brackets SET status='confirmed', confirmed_at=NOW() WHERE id=?`, [draft.id]);
    await txQuery(conn,
      `UPDATE tournaments SET status='bracket_generated' WHERE id=?`, [tournamentId]);

    return { bracketId: draft.id, version: draft.version, matchCount: payload.matches.length };
  });

  await auditLog(req, userId, 'bracket.confirm', 'tournament', tournamentId, result);
  // Le tournoi passe en bracket_generated sans passer par transitionStatus :
  // on notifie (et email) les participants ici, post-commit (T6).
  const tt = await queryOne<{ title: string }>(
    'SELECT title FROM tournaments WHERE id = ?', [tournamentId]);
  const title = tt?.title ?? `Tournoi #${tournamentId}`;
  await notifyTournamentParticipants(tournamentId, 'tournament.bracket_generated', title,
    'Le tableau est généré — consultez votre premier match.',
    { tournamentId }, `« ${title} »\n\nLe tableau est généré — consultez votre premier match.`);
  return result;
}

/**
 * Dernier bracket + matchs matérialisés pour visualisation.
 * Public pour les brackets confirmés/superseded ; un draft n'est visible
 * que par l'organisateur (ou un admin).
 */
export async function getBracket(
  tournamentId: number,
  viewer?: { id: number; roles: string[] } | null,
) {
  await ensureBracketProgress(tournamentId);
  const bracket = await queryOne<{
    id: number; version: number; status: string; seeding_method: string;
    participant_count: number; bracket_size: number; rounds: number;
    payload: unknown; confirmed_at: string | null; created_at: string;
    organizer_id: number;
  }>(
    `SELECT b.id, b.version, b.status, b.seeding_method, b.participant_count,
            b.bracket_size, b.rounds, b.payload, b.confirmed_at, b.created_at,
            t.organizer_id
     FROM tournament_brackets b
     JOIN tournaments t ON t.id = b.tournament_id
     WHERE b.tournament_id = ?
     ORDER BY (b.status='draft') DESC, b.version DESC LIMIT 1`, [tournamentId]);
  if (!bracket) return null;
  if (bracket.status === 'draft' &&
      (!viewer || (viewer.id !== bracket.organizer_id && !viewer.roles.includes('admin')))) {
    throw forbidden('Bracket non visible');
  }

  const matches = bracket.status === 'confirmed' || bracket.status === 'superseded'
    ? await query<{
        id: number; round_number: number; position: number; label: string | null;
        status: string; source_a_match_id: number | null; source_b_match_id: number | null;
        a_type: string | null; a_user: number | null; a_team: number | null; a_seed: number | null;
        a_name: string | null; a_tag: string | null;
        b_type: string | null; b_user: number | null; b_team: number | null; b_seed: number | null;
        b_name: string | null; b_tag: string | null;
        score_a: number | null; score_b: number | null; result_a: string | null; result_b: string | null;
      }>(
        `SELECT m.id, m.round_number, m.position, m.label, m.status,
                m.source_a_match_id, m.source_b_match_id,
                pa.participant_type AS a_type, pa.user_id AS a_user, pa.team_id AS a_team,
                pa.seed AS a_seed, COALESCE(u1.display_name, u1.username, tm1.name) AS a_name, tm1.tag AS a_tag,
                pb.participant_type AS b_type, pb.user_id AS b_user, pb.team_id AS b_team,
                pb.seed AS b_seed, COALESCE(u2.display_name, u2.username, tm2.name) AS b_name, tm2.tag AS b_tag,
                pa.score AS score_a, pb.score AS score_b, pa.result AS result_a, pb.result AS result_b
         FROM matches m
         LEFT JOIN match_participants pa ON pa.match_id = m.id AND pa.side = 1
         LEFT JOIN match_participants pb ON pb.match_id = m.id AND pb.side = 2
         LEFT JOIN users u1 ON u1.id = pa.user_id
         LEFT JOIN teams tm1 ON tm1.id = pa.team_id
         LEFT JOIN users u2 ON u2.id = pb.user_id
         LEFT JOIN teams tm2 ON tm2.id = pb.team_id
         WHERE m.bracket_id = ?
         ORDER BY m.round_number, m.position`, [bracket.id])
    : [];

  return {
    id: bracket.id, version: bracket.version, status: bracket.status,
    seedingMethod: bracket.seeding_method,
    participantCount: bracket.participant_count, bracketSize: bracket.bracket_size,
    rounds: bracket.rounds, payload: parsePayload(bracket.payload),
    confirmedAt: bracket.confirmed_at, createdAt: bracket.created_at,
    matches,
  };
}
