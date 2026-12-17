import type { Request } from 'express';
import { pool, query, queryOne, transaction, txQuery } from '../../database/pool.js';
import { conflict, forbidden, notFound, unprocessable } from '../../utils/httpError.js';
import { generatePassCode } from '../../utils/tokens.js';
import { auditLog } from '../../services/audit.service.js';
import { notifyUser } from '../../services/notify.service.js';
import { enqueueEmail } from '../../services/jobQueue.service.js';

// Statuts d'inscription qui occupent une place (pending réservable jusqu'au rejet)
export const SPOT_STATUSES = ['pending', 'confirmed', 'checked_in'];
const SPOT_IN = SPOT_STATUSES.map(() => '?').join(',');

// ── Cycle de vie ────────────────────────────────────────────────────
export const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  draft:                  ['published', 'archived', 'cancelled'],
  published:              ['registration_open', 'archived', 'cancelled'],
  registration_open:      ['registration_closed', 'awaiting_review', 'published', 'cancelled'],
  awaiting_review:        ['participants_verified', 'registration_closed', 'cancelled'],
  registration_closed:    ['check_in', 'registration_open', 'awaiting_review', 'cancelled'],
  participants_verified:  ['ready_for_bracket', 'awaiting_review', 'cancelled'],
  ready_for_bracket:      ['bracket_generated', 'check_in', 'cancelled'],
  bracket_generated:      ['check_in', 'in_progress', 'cancelled'],
  check_in:               ['in_progress', 'cancelled'],
  in_progress:            ['completed', 'cancelled'],
  completed:              ['archived'],
  archived:               [],
  cancelled:              [],
};

const PUBLIC_STATUSES = ['published', 'registration_open', 'registration_closed', 'check_in', 'in_progress', 'completed'];
const EDITABLE_STATUSES = ['draft', 'published', 'registration_open', 'registration_closed'];

// ── Notifications participants (T6) ─────────────────────────────────
const PARTICIPANT_NOTIFY_STATUSES = ['pending', 'confirmed', 'checked_in'];

/** Notifie (et email via outbox) tous les inscrits d'un tournoi. Post-commit. */
export async function notifyTournamentParticipants(
  tournamentId: number, type: string, title: string, body: string,
  data?: unknown, emailText?: string,
) {
  const rows = await query<{ user_id: number }>(
    `SELECT DISTINCT user_id FROM registrations
     WHERE tournament_id = ? AND status IN (${PARTICIPANT_NOTIFY_STATUSES.map(() => '?').join(',')})
       AND user_id IS NOT NULL`,
    [tournamentId, ...PARTICIPANT_NOTIFY_STATUSES]);
  for (const r of rows) {
    await notifyUser(Number(r.user_id), type, title, body, data);
    if (emailText) {
      await enqueueEmail(Number(r.user_id), type, {
        subject: `Arena Hub — ${title}`, text: emailText,
      });
    }
  }
}

function slugify(text: string): string {
  return text.toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140) || 'tournoi';
}

async function uniqueSlug(base: string): Promise<string> {
  let slug = base;
  for (let i = 2; ; i++) {
    const existing = await queryOne('SELECT id FROM tournaments WHERE slug = ?', [slug]);
    if (!existing) return slug;
    slug = `${base}-${i}`;
  }
}

// ── Lectures publiques ──────────────────────────────────────────────
export async function listTournaments(f: {
  status?: string; gameId?: number; platformId?: number; search?: string;
  featured?: boolean; teamSize?: number; page: number; limit: number;
}) {
  const where: string[] = ['t.deleted_at IS NULL', 't.moderation_status != \'rejected\''];
  const params: unknown[] = [];
  if (f.status) { where.push('t.status = ?'); params.push(f.status); }
  else { where.push(`t.status IN (${PUBLIC_STATUSES.map(() => '?').join(',')})`); params.push(...PUBLIC_STATUSES); }
  if (f.gameId) { where.push('t.game_id = ?'); params.push(f.gameId); }
  if (f.platformId) { where.push('t.platform_id = ?'); params.push(f.platformId); }
  if (f.featured) where.push('t.is_featured = 1');
  if (f.teamSize) {
    // teamSize=1 → solo strict ; >1 → "au moins N" (couvre toutes les tailles d'équipe)
    where.push(f.teamSize > 1 ? 't.team_size >= ?' : 't.team_size = ?');
    params.push(f.teamSize);
  }
  if (f.search) {
    where.push('(t.title LIKE ? OR t.subtitle LIKE ? OR g.name LIKE ?)');
    const like = `%${f.search}%`;
    params.push(like, like, like);
  }
  const whereSql = where.join(' AND ');

  const [{ total }] = await query<{ total: number }>(
    `SELECT COUNT(*) AS total FROM tournaments t JOIN games g ON g.id = t.game_id WHERE ${whereSql}`, params);

  const rows = await query(
    `SELECT t.id, t.slug, t.title, t.subtitle, t.status, t.format, t.team_size AS teamSize,
            t.max_participants AS maxParticipants, t.entry_fee_cents AS entryFeeCents, t.currency,
            t.is_featured AS isFeatured, t.registration_closes_at AS registrationClosesAt,
            t.starts_at AS startsAt, t.ends_at AS endsAt, t.banner_url AS bannerUrl,
            g.name AS gameName, g.slug AS gameSlug, p.name AS platformName,
            (SELECT COUNT(*) FROM registrations r WHERE r.tournament_id = t.id
              AND r.status IN (${SPOT_IN})) AS spotsTaken,
            u.display_name AS organizerName
     FROM tournaments t
     JOIN games g ON g.id = t.game_id
     JOIN platforms p ON p.id = t.platform_id
     JOIN users u ON u.id = t.organizer_id
     WHERE ${whereSql}
     ORDER BY t.is_featured DESC, t.starts_at ASC, t.id DESC
     LIMIT ? OFFSET ?`,
    [...SPOT_STATUSES, ...params, f.limit, (f.page - 1) * f.limit],
  );
  return { items: rows, total, page: f.page, limit: f.limit };
}

export async function getTournamentDetail(idOrSlug: string, userId?: number) {
  const isNumeric = /^\d+$/.test(idOrSlug);
  const t = await queryOne<Record<string, unknown>>(
    `SELECT t.*, g.name AS gameName, g.slug AS gameSlug, p.name AS platformName,
            u.display_name AS organizerName, u.username AS organizerUsername
     FROM tournaments t
     JOIN games g ON g.id = t.game_id
     JOIN platforms p ON p.id = t.platform_id
     JOIN users u ON u.id = t.organizer_id
     WHERE t.deleted_at IS NULL AND ${isNumeric ? 't.id = ?' : 't.slug = ?'}`,
    [idOrSlug],
  );
  if (!t) throw notFound('Tournoi introuvable');

  const tid = t.id as number;
  const [rules, prizes, schedule, spots, registration, results] = await Promise.all([
    query('SELECT position, content FROM tournament_rules WHERE tournament_id = ? ORDER BY position', [tid]),
    query('SELECT position, label, amount_cents AS amountCents, currency FROM tournament_prizes WHERE tournament_id = ? ORDER BY position', [tid]),
    query('SELECT position, label, detail, starts_at AS startsAt FROM tournament_schedules WHERE tournament_id = ? ORDER BY position', [tid]),
    queryOne<{ n: number }>(
      `SELECT COUNT(*) AS n FROM registrations WHERE tournament_id = ? AND status IN (${SPOT_IN})`,
      [tid, ...SPOT_STATUSES]),
    userId
      ? queryOne(
          `SELECT r.id, r.status, r.kind, r.player_tag AS playerTag, pp.code AS passCode
           FROM registrations r LEFT JOIN player_passes pp ON pp.registration_id = r.id
           WHERE r.tournament_id = ? AND r.user_id = ?`, [tid, userId])
      : Promise.resolve(null),
    query(
      `SELECT rs.placement, rs.points, rs.prize_label AS prizeLabel,
              rs.entity_type AS entityType, rs.entity_id AS entityId,
              tm.name AS teamName, tm.tag AS teamTag, u.display_name AS userName
       FROM results rs
       LEFT JOIN teams tm ON tm.id = rs.team_id
       LEFT JOIN users u ON u.id = rs.user_id
       WHERE rs.tournament_id = ? ORDER BY rs.placement`, [tid]),
  ]);

  const { password_hash, ...safe } = t as Record<string, unknown> & { password_hash?: string };
  void password_hash;
  return {
    ...safe,
    spotsTaken: spots?.n ?? 0,
    spotsLeft: (t.max_participants as number) - (spots?.n ?? 0),
    rules, prizes, schedule,
    myRegistration: registration ?? null,
    results,
  };
}

// ── Création / édition (organisateur) ───────────────────────────────
export async function createTournament(organizerId: number, input: Record<string, unknown>) {
  const slug = await uniqueSlug(slugify(String(input.title)));
  const tid = await transaction(async (conn) => {
    const [res] = await conn.query(
      `INSERT INTO tournaments
       (slug, organizer_id, game_id, platform_id, title, subtitle, description, format, team_size,
        max_participants, min_participants, entry_fee_cents, currency, payments_required, status,
        registration_opens_at, registration_closes_at, starts_at, ends_at, timezone, venue,
        stream_url, banner_url, eligibility, anticheat_policy, is_featured, moderation_status,
        registration_approval_required, check_in_required, check_in_opens_at, check_in_closes_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'draft', ?,?,?,?,?,?,?,?,?,?,?,?, ?,?,?,?)`,
      [
        slug, organizerId, input.gameId, input.platformId, input.title, input.subtitle ?? null,
        input.description ?? null, input.format, input.teamSize, input.maxParticipants,
        input.minParticipants, input.entryFeeCents, input.currency, input.paymentsRequired ? 1 : 0,
        input.registrationOpensAt ?? null, input.registrationClosesAt ?? null,
        input.startsAt ?? null, input.endsAt ?? null, input.timezone, input.venue ?? null,
        input.streamUrl ?? null, input.bannerUrl ?? null, input.eligibility ?? null,
        input.anticheatPolicy ?? null, input.isFeatured ? 1 : 0, 'none',
        input.registrationApprovalRequired ? 1 : 0, input.checkInRequired ? 1 : 0,
        input.checkInOpensAt ?? null, input.checkInClosesAt ?? null,
      ],
    );
    const id = (res as { insertId: number }).insertId;
    await replaceChildren(conn, id, input);
    return id;
  });
  return getTournamentDetail(String(tid));
}

async function replaceChildren(
  conn: import('mysql2/promise').PoolConnection,
  tournamentId: number,
  input: Record<string, unknown>,
) {
  await conn.query('DELETE FROM tournament_rules WHERE tournament_id = ?', [tournamentId]);
  const rules = (input.rules as string[] | undefined) ?? [];
  for (const [i, content] of rules.entries()) {
    await conn.query('INSERT INTO tournament_rules (tournament_id, position, content) VALUES (?,?,?)',
      [tournamentId, i + 1, content]);
  }
  await conn.query('DELETE FROM tournament_prizes WHERE tournament_id = ?', [tournamentId]);
  const prizes = (input.prizes as { position: number; label: string; amountCents?: number; currency?: string }[] | undefined) ?? [];
  for (const p of prizes) {
    await conn.query('INSERT INTO tournament_prizes (tournament_id, position, label, amount_cents, currency) VALUES (?,?,?,?,?)',
      [tournamentId, p.position, p.label, p.amountCents ?? null, p.currency ?? null]);
  }
  await conn.query('DELETE FROM tournament_schedules WHERE tournament_id = ?', [tournamentId]);
  const schedule = (input.schedule as { label: string; detail?: string; startsAt?: string | null }[] | undefined) ?? [];
  for (const [i, s] of schedule.entries()) {
    await conn.query('INSERT INTO tournament_schedules (tournament_id, position, label, detail, starts_at) VALUES (?,?,?,?,?)',
      [tournamentId, i + 1, s.label, s.detail ?? null, s.startsAt ?? null]);
  }
}

export async function getOwnedTournament(userId: number, id: number, isAdmin = false) {
  const t = await queryOne<{ id: number; organizer_id: number; status: string }>(
    'SELECT id, organizer_id, status FROM tournaments WHERE id = ? AND deleted_at IS NULL', [id]);
  if (!t) throw notFound('Tournoi introuvable');
  if (!isAdmin && t.organizer_id !== userId) throw forbidden('Ce tournoi ne vous appartient pas');
  return t;
}

export async function updateTournament(userId: number, id: number, input: Record<string, unknown>, isAdmin = false) {
  const t = await getOwnedTournament(userId, id, isAdmin);
  if (!EDITABLE_STATUSES.includes(t.status)) {
    throw unprocessable(`Tournoi non modifiable au statut « ${t.status} »`);
  }
  const fields: string[] = [];
  const params: unknown[] = [];
  const map: Record<string, string> = {
    title: 'title', subtitle: 'subtitle', description: 'description', format: 'format',
    teamSize: 'team_size', maxParticipants: 'max_participants', minParticipants: 'min_participants',
    entryFeeCents: 'entry_fee_cents', currency: 'currency', paymentsRequired: 'payments_required',
    registrationOpensAt: 'registration_opens_at', registrationClosesAt: 'registration_closes_at',
    startsAt: 'starts_at', endsAt: 'ends_at', timezone: 'timezone', venue: 'venue',
    streamUrl: 'stream_url', bannerUrl: 'banner_url', eligibility: 'eligibility',
    anticheatPolicy: 'anticheat_policy', isFeatured: 'is_featured', gameId: 'game_id', platformId: 'platform_id',
    registrationApprovalRequired: 'registration_approval_required',
    checkInRequired: 'check_in_required',
    checkInOpensAt: 'check_in_opens_at', checkInClosesAt: 'check_in_closes_at',
  };
  for (const [key, col] of Object.entries(map)) {
    if (input[key] !== undefined) {
      fields.push(`${col} = ?`);
      const v = input[key];
      params.push(typeof v === 'boolean' ? (v ? 1 : 0) : v ?? null);
    }
  }
  await transaction(async (conn) => {
    if (fields.length) {
      await conn.query(`UPDATE tournaments SET ${fields.join(', ')} WHERE id = ?`, [...params, id]);
    }
    if (input.rules !== undefined || input.prizes !== undefined || input.schedule !== undefined) {
      const merged = { rules: input.rules, prizes: input.prizes, schedule: input.schedule };
      // replaceChildren attend toutes les clés — on recharge l'existant pour les absentes
      if (input.rules === undefined) merged.rules = (await txQuery<{content:string}>(conn,'SELECT content FROM tournament_rules WHERE tournament_id=? ORDER BY position', [id])).map((r)=>r.content);
      if (input.prizes === undefined) merged.prizes = await txQuery(conn,'SELECT position,label,amount_cents AS amountCents,currency FROM tournament_prizes WHERE tournament_id=? ORDER BY position', [id]);
      if (input.schedule === undefined) merged.schedule = await txQuery(conn,'SELECT label,detail,starts_at AS startsAt FROM tournament_schedules WHERE tournament_id=? ORDER BY position', [id]);
      await replaceChildren(conn, id, merged);
    }
  });
  return getTournamentDetail(String(id));
}

export async function transitionStatus(userId: number, id: number, target: string, isAdmin: boolean, req: Request, reason?: string) {
  const t = await getOwnedTournament(userId, id, isAdmin);
  const allowed = ALLOWED_TRANSITIONS[t.status] ?? [];
  if (!allowed.includes(target)) {
    throw unprocessable(`Transition impossible : ${t.status} → ${target}`);
  }
  const sets = ['status = ?'];
  const params: unknown[] = [target];
  if (target === 'published' || target === 'registration_open') {
    sets.push('published_at = COALESCE(published_at, NOW())');
  }
  if (target === 'cancelled') {
    sets.push('cancelled_at = NOW()', 'cancelled_by = ?', 'cancelled_reason = ?');
    params.push(userId, reason ?? null);
  }
  if (target === 'registration_open') {
    const t2 = await queryOne<{ registration_opens_at: Date | null; registration_closes_at: Date | null }>(
      'SELECT registration_opens_at, registration_closes_at FROM tournaments WHERE id = ?', [id]);
    const now = new Date();
    if (t2?.registration_opens_at && new Date(t2.registration_opens_at) > now) {
      throw unprocessable('La fenêtre d\'inscription n\'est pas encore ouverte');
    }
    if (t2?.registration_closes_at && new Date(t2.registration_closes_at) < now) {
      throw unprocessable('La fenêtre d\'inscription est déjà clôturée');
    }
  }
  await query(`UPDATE tournaments SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
  await auditLog(req, userId, `tournament.status.${target}`, 'tournament', id, { from: t.status, reason });

  const tt = await queryOne<{ title: string }>('SELECT title FROM tournaments WHERE id = ?', [id]);
  const title = tt?.title ?? `Tournoi #${id}`;

  if (target === 'cancelled') {
    await notifyUser(t.organizer_id, 'tournament.cancelled', 'Tournoi annulé',
      `Le tournoi #${id} a été annulé${reason ? ` : ${reason}` : ''}.`, { tournamentId: id });
    await enqueueEmail(t.organizer_id, 'tournament.cancelled', {
      subject: `Arena Hub — ${title} annulé`,
      text: `Le tournoi « ${title} » a été annulé${reason ? ` : ${reason}` : ''}.`,
    });
  }

  // Notifications + emails aux participants sur les étapes clés (T6)
  const PARTICIPANT_EVENTS: Record<string, string> = {
    bracket_generated: 'Le tableau est généré — consultez votre prochain match.',
    in_progress: 'Le tournoi est lancé — les matchs vont commencer.',
    completed: 'Le tournoi est terminé — consultez les résultats et le classement.',
    cancelled: `Le tournoi a été annulé${reason ? ` : ${reason}` : ''}.`,
  };
  const evt = PARTICIPANT_EVENTS[target];
  if (evt) {
    await notifyTournamentParticipants(id, `tournament.${target}`, title, evt,
      { tournamentId: id }, `« ${title} »\n\n${evt}`);
  }
  return getTournamentDetail(String(id));
}

/** Clôture manuelle des inscriptions → registration_closed. */
export async function closeRegistration(userId: number, id: number, isAdmin: boolean, req: Request, reason?: string) {
  const t = await getOwnedTournament(userId, id, isAdmin);
  if (t.status !== 'registration_open') {
    throw unprocessable(`Clôture impossible au statut « ${t.status} »`);
  }
  await query(`UPDATE tournaments SET status='registration_closed' WHERE id=?`, [id]);
  await notifyUser(t.organizer_id, 'tournament.registration_closed', 'Inscriptions clôturées',
    `Les inscriptions du tournoi #${id} ont été clôturées${reason ? ` : ${reason}` : ''}.`,
    { tournamentId: id });
  await auditLog(req, userId, 'tournament.close_registration', 'tournament', id, { reason });
  return getTournamentDetail(String(id));
}

export async function listMine(userId: number, isAdmin: boolean) {
  const rows = await query(
    `SELECT t.id, t.slug, t.title, t.status, t.team_size AS teamSize, t.max_participants AS maxParticipants,
            t.is_featured AS isFeatured, t.created_at AS createdAt,
            (SELECT COUNT(*) FROM registrations r WHERE r.tournament_id = t.id AND r.status IN (${SPOT_IN})) AS spotsTaken,
            g.name AS gameName, g.slug AS gameSlug, p.name AS platformName
     FROM tournaments t JOIN games g ON g.id=t.game_id JOIN platforms p ON p.id=t.platform_id
     WHERE t.deleted_at IS NULL ${isAdmin ? '' : 'AND t.organizer_id = ?'}
     ORDER BY t.id DESC`,
    isAdmin ? [...SPOT_STATUSES] : [...SPOT_STATUSES, userId],
  );
  return rows;
}
