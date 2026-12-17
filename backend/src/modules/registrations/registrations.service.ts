import type { Request } from 'express';
import { query, queryOne, transaction, txQuery, txQueryOne } from '../../database/pool.js';
import { conflict, forbidden, notFound, unprocessable, HttpError } from '../../utils/httpError.js';
import { generatePassCode } from '../../utils/tokens.js';
import { auditLog } from '../../services/audit.service.js';
import { notifyUser } from '../../services/notify.service.js';
import { enqueueEmail } from '../../services/jobQueue.service.js';
import { SPOT_STATUSES } from '../tournaments/tournaments.service.js';

const SPOT_IN = SPOT_STATUSES.map(() => '?').join(',');

interface TournamentLock {
  id: number; status: string; max_participants: number; team_size: number;
  entry_fee_cents: number; payments_required: number;
  registration_opens_at: Date | null; registration_closes_at: Date | null;
  organizer_id: number; registration_approval_required: number;
  check_in_required: number; check_in_opens_at: Date | null; check_in_closes_at: Date | null;
}

const INACTIVE = ['cancelled', 'rejected', 'disqualified'];
// Statuts pour lesquels un Pass est valide
const PASS_VALID = ['confirmed', 'checked_in'];

async function notify(userId: number, type: string, title: string, body: string | null, data?: unknown) {
  await notifyUser(userId, type, title, body, data);
}

async function notifyWithEmail(userId: number, email: { subject: string; text: string },
  type: string, title: string, body: string | null, data?: unknown) {
  await notify(userId, type, title, body, data);
  await enqueueEmail(userId, type, { subject: email.subject, text: email.text });
}

/**
 * Inscription transactionnelle : verrouille la ligne tournoi (FOR UPDATE),
 * vérifie statut/fenêtre/capacité/doublon/éligibilité, insère registration + player_pass.
 * Si approval requis → status 'pending' (Pass invalide jusqu'à approbation).
 * Si la dernière place est prise → le tournoi passe en awaiting_review dans
 * la même transaction ; l'organisateur est notifié APRÈS le commit.
 */
export async function registerForTournament(
  userId: number,
  tournamentId: number,
  input: { playerTag?: string; contact?: string; teamId?: number },
  req: Request,
) {
  const result = await transaction(async (conn) => {
    const tRows = await txQuery<TournamentLock>(conn,
      `SELECT id, status, max_participants, team_size, entry_fee_cents, payments_required,
              registration_opens_at, registration_closes_at, organizer_id,
              registration_approval_required, check_in_required, check_in_opens_at, check_in_closes_at
       FROM tournaments WHERE id = ? AND deleted_at IS NULL FOR UPDATE`,
      [tournamentId],
    );
    const t = tRows[0];
    if (!t) throw notFound('Tournoi introuvable');

    // Capacité déjà atteinte → 409 même si le tournoi a quitté registration_open
    const [{ full }] = await txQuery<{ full: number }>(conn,
      `SELECT (SELECT COUNT(*) FROM registrations
               WHERE tournament_id = ? AND status IN (${SPOT_IN})) >= ? AS full`,
      [tournamentId, ...SPOT_STATUSES, t.max_participants]);

    if (t.status !== 'registration_open') {
      // Tournoi auto-clôturé par la capacité → erreur capacité explicite
      if (t.status === 'awaiting_review' && full) {
        throw conflict('TOURNAMENT_FULL');
      }
      throw unprocessable(`Les inscriptions ne sont pas ouvertes (statut : ${t.status})`);
    }
    if (full) throw conflict('TOURNAMENT_FULL');

    const now = new Date();
    if (t.registration_opens_at && new Date(t.registration_opens_at) > now) {
      throw unprocessable('Les inscriptions n\'ont pas encore ouvert');
    }
    if (t.registration_closes_at && new Date(t.registration_closes_at) < now) {
      throw unprocessable('Les inscriptions sont closes');
    }
    if (t.payments_required && t.entry_fee_cents > 0) {
      // Les tournois payants en ligne ne peuvent pas encore être réglés.
      throw new HttpError(402, 'PAYMENT_REQUIRED',
        'Ce tournoi nécessite un paiement en ligne, bientôt disponible sur Arena Hub');
    }

    // Doublon éventuel (y compris annulé → on réactive)
    const existing = await txQuery<{ id: number; status: string; team_id: number | null }>(conn,
      'SELECT id, status, team_id FROM registrations WHERE tournament_id = ? AND user_id = ? FOR UPDATE',
      [tournamentId, userId],
    );
    const prev = existing[0];
    if (prev && !INACTIVE.includes(prev.status)) {
      throw conflict('Vous êtes déjà inscrit à ce tournoi');
    }

    // Capacité (verrouillée par le FOR UPDATE sur le tournoi)
    const spotsRow = await txQueryOne<{ n: number }>(conn,
      `SELECT COUNT(*) AS n FROM registrations
       WHERE tournament_id = ? AND status IN (${SPOT_IN})`,
      [tournamentId, ...SPOT_STATUSES]);
    const spots = spotsRow?.n ?? 0;
    const isReactivation = !!prev;
    if (!isReactivation && spots >= t.max_participants) {
      throw conflict('TOURNAMENT_FULL');
    }

    // Validation équipe + éligibilité (un joueur = une participation)
    let kind: 'individual' | 'team' = 'individual';
    let teamId: number | null = null;
    if (t.team_size > 1) {
      if (!input.teamId) throw unprocessable('Ce tournoi est par équipes — teamId requis');
      const teamRows = await txQuery<{ id: number; captain_id: number; name: string }>(conn,
        'SELECT id, captain_id, name FROM teams WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [input.teamId]);
      const team = teamRows[0];
      if (!team) throw notFound('Équipe introuvable');
      if (team.captain_id !== userId) throw forbidden('Seul le capitaine peut inscrire l\'équipe');
      const membersRow = await txQueryOne<{ members: number }>(conn,
        `SELECT COUNT(*) AS members FROM team_members WHERE team_id = ? AND status = 'active'`, [team.id]);
      const members = membersRow?.members ?? 0;
      if (members < t.team_size) {
        throw unprocessable(`Équipe incomplète : ${members}/${t.team_size} membres actifs requis`);
      }
      const teamReg = await txQuery<{ id: number }>(conn,
        `SELECT id FROM registrations WHERE tournament_id = ? AND team_id = ? AND status NOT IN ('cancelled','rejected','disqualified')`,
        [tournamentId, team.id]);
      if (teamReg[0]) throw conflict('Cette équipe est déjà inscrite à ce tournoi');

      // Un même joueur ne peut pas être dans deux équipes du même tournoi :
      // on cherche un membre de cette équipe qui appartient aussi à une équipe
      // déjà inscrite (la registration ne porte que le capitaine).
      const dup = await txQueryOne<{ user_id: number; username: string }>(conn,
        `SELECT u.id AS user_id, u.username
         FROM team_members tm
         JOIN users u ON u.id = tm.user_id
         WHERE tm.team_id = ? AND tm.status = 'active'
           AND EXISTS (
             SELECT 1 FROM registrations r
             JOIN team_members tm2 ON tm2.team_id = r.team_id
               AND tm2.user_id = tm.user_id AND tm2.status = 'active'
             WHERE r.tournament_id = ?
               AND r.status NOT IN ('cancelled','rejected','disqualified')
           )
         LIMIT 1`,
        [team.id, tournamentId]);
      if (dup) {
        throw unprocessable(`Le joueur @${dup.username} est déjà inscrit à ce tournoi (solo ou autre équipe)`);
      }
      kind = 'team';
      teamId = team.id;
    } else if (input.teamId) {
      throw unprocessable('Ce tournoi est individuel — teamId non applicable');
    }

    const initialStatus = t.registration_approval_required ? 'pending' : 'confirmed';

    // Insère ou réactive l'inscription
    let regId: number;
    if (prev) {
      await conn.query(
        `UPDATE registrations SET status=?, kind=?, team_id=?, player_tag=?, contact=?,
           registered_at=NOW(), cancelled_at=NULL, cancelled_by=NULL, notes=NULL,
           rejection_reason=NULL, status_changed_at=NOW()
         WHERE id = ?`,
        [initialStatus, kind, teamId, input.playerTag ?? null, input.contact ?? null, prev.id],
      );
      regId = prev.id;
    } else {
      const [res] = await conn.query(
        `INSERT INTO registrations (tournament_id, user_id, team_id, kind, player_tag, contact, status)
         VALUES (?,?,?,?,?,?,?)`,
        [tournamentId, userId, teamId, kind, input.playerTag ?? null, input.contact ?? null, initialStatus],
      );
      regId = (res as { insertId: number }).insertId;
    }

    // Player Pass — un pass par inscription ; on réactive l'existant ou on en crée un
    let passCode: string | null = null;
    const existingPass = await txQueryOne<{ code: string }>(conn,
      'SELECT code FROM player_passes WHERE registration_id = ? FOR UPDATE', [regId]);
    if (existingPass) {
      await conn.query('UPDATE player_passes SET revoked_at = NULL WHERE registration_id = ?', [regId]);
      passCode = existingPass.code;
    } else {
      for (let attempt = 0; attempt < 5 && !passCode; attempt++) {
        const code = generatePassCode();
        try {
          await conn.query(
            'INSERT INTO player_passes (code, registration_id, user_id, tournament_id) VALUES (?,?,?,?)',
            [code, regId, userId, tournamentId]);
          passCode = code;
        } catch (e) {
          if ((e as { code?: string }).code !== 'ER_DUP_ENTRY') throw e;
        }
      }
    }
    if (!passCode) throw new Error('Impossible de générer un Player Pass unique');

    const pending = initialStatus === 'pending';
    await notify(userId, pending ? 'registration.pending' : 'registration.confirmed',
      pending ? 'Inscription en attente' : 'Inscription confirmée',
      pending
        ? `Votre inscription au tournoi #${tournamentId} est en attente de validation par l'organisateur.`
        : `Votre inscription au tournoi #${tournamentId} est confirmée. Pass : ${passCode}`,
      { tournamentId, registrationId: regId, passCode });
    if (pending) {
      await enqueueEmail(userId, 'registration.pending', {
        subject: 'Arena Hub — Inscription en attente de validation',
        text: `Votre inscription au tournoi #${tournamentId} est en attente de validation par l'organisateur.`,
      });
    }

    // Dernière place prise → clôture automatique (awaiting_review) dans la tx
    const [{ nowFull }] = await txQuery<{ nowFull: number }>(conn,
      `SELECT COUNT(*) AS nowFull FROM registrations
       WHERE tournament_id = ? AND status IN (${SPOT_IN})`,
      [tournamentId, ...SPOT_STATUSES]);
    let capacityReached = false;
    if ((nowFull ?? 0) >= t.max_participants && t.status === 'registration_open') {
      await conn.query(
        `UPDATE tournaments SET status='awaiting_review', capacity_reached_at=NOW() WHERE id=?`,
        [tournamentId]);
      capacityReached = true;
    }

    return { registrationId: regId, passCode, reactivated: isReactivation, pending, capacityReached, organizerId: t.organizer_id };
  });

  // Notifications post-commit (jamais dans la transaction)
  if (result.capacityReached) {
    await notifyWithEmail(result.organizerId, {
      subject: 'Arena Hub — Capacité atteinte',
      text: `Le tournoi #${tournamentId} a atteint sa capacité maximale. Passage en "en revue" automatique.`,
    }, 'tournament.capacity_reached', 'Capacité atteinte',
      `Le tournoi #${tournamentId} a atteint sa capacité maximale (${result.registrationId ? 'dernière place pourvue' : ''}).`,
      { tournamentId });
  }
  await auditLog(req, userId, 'registration.create', 'tournament', tournamentId, result);
  return { registrationId: result.registrationId, passCode: result.passCode, reactivated: result.reactivated };
}

export async function cancelRegistration(userId: number, registrationId: number, req: Request, actorIsOrganizer = false) {
  const reg = await queryOne<{
    id: number; user_id: number; tournament_id: number; status: string; team_id: number | null;
  }>(
    `SELECT r.id, r.user_id, r.tournament_id, r.status, r.team_id
     FROM registrations r JOIN tournaments t ON t.id = r.tournament_id
     WHERE r.id = ? AND t.deleted_at IS NULL`, [registrationId]);
  if (!reg) throw notFound('Inscription introuvable');
  if (!actorIsOrganizer && reg.user_id !== userId) throw forbidden('Inscription non autorisée');
  if (INACTIVE.includes(reg.status) || reg.status === 'checked_in') {
    throw unprocessable('Inscription déjà inactive ou check-in effectué');
  }

  const t = await queryOne<{ status: string; organizer_id: number }>(
    'SELECT status, organizer_id FROM tournaments WHERE id = ?', [reg.tournament_id]);
  if (!t) throw notFound('Tournoi introuvable');
  if (!actorIsOrganizer && t.organizer_id !== userId && !['published', 'registration_open', 'registration_closed'].includes(t.status)) {
    throw unprocessable('Annulation impossible à ce stade du tournoi');
  }

  await transaction(async (conn) => {
    await conn.query(
      `UPDATE registrations SET status='cancelled', cancelled_at=NOW(), cancelled_by=?,
         status_changed_at=NOW(), status_changed_by=? WHERE id = ?`,
      [userId, userId, registrationId]);
    await conn.query('UPDATE player_passes SET revoked_at = NOW() WHERE registration_id = ?', [registrationId]);
  });
  await notify(reg.user_id, 'registration.cancelled', 'Inscription annulée',
    `Votre inscription au tournoi #${reg.tournament_id} a été annulée.`, { tournamentId: reg.tournament_id });
  await auditLog(req, userId, 'registration.cancel', 'registration', registrationId);
  return { cancelled: true };
}

export async function listMine(userId: number) {
  return query(
    `SELECT r.id, r.status, r.kind, r.player_tag AS playerTag, r.contact, r.registered_at AS registeredAt,
            r.cancelled_at AS cancelledAt, t.id AS tournamentId, t.slug AS tournamentSlug, t.title AS tournamentTitle,
            t.status AS tournamentStatus, t.starts_at AS startsAt, g.name AS gameName, g.slug AS gameSlug,
            pp.code AS passCode, pp.revoked_at AS passRevokedAt,
            tm.name AS teamName, tm.tag AS teamTag
     FROM registrations r
     JOIN tournaments t ON t.id = r.tournament_id
     JOIN games g ON g.id = t.game_id
     LEFT JOIN player_passes pp ON pp.registration_id = r.id
     LEFT JOIN teams tm ON tm.id = r.team_id
     WHERE r.user_id = ? AND t.deleted_at IS NULL
     ORDER BY r.registered_at DESC`, [userId]);
}

export async function verifyPass(code: string) {
  const pass = await queryOne<{
    code: string; revoked_at: Date | null; issued_at: Date;
    tournament_id: number; tournament_title: string; tournament_status: string;
    player_tag: string | null; team_name: string | null; display_name: string;
    registration_status: string;
  }>(
    `SELECT pp.code, pp.revoked_at, pp.issued_at,
            t.id AS tournament_id, t.title AS tournament_title, t.status AS tournament_status,
            r.player_tag, r.status AS registration_status, tm.name AS team_name, u.display_name
     FROM player_passes pp
     JOIN registrations r ON r.id = pp.registration_id
     JOIN tournaments t ON t.id = pp.tournament_id
     JOIN users u ON u.id = pp.user_id
     LEFT JOIN teams tm ON tm.id = r.team_id
     WHERE pp.code = ?`, [code.toUpperCase()]);
  if (!pass) return { valid: false };
  const valid = !pass.revoked_at && PASS_VALID.includes(pass.registration_status);
  return {
    valid,
    code: pass.code,
    tournament: { id: pass.tournament_id, title: pass.tournament_title, status: pass.tournament_status },
    holder: pass.team_name ?? pass.player_tag ?? pass.display_name,
    issuedAt: pass.issued_at,
  };
}

// ── Côté organisateur ───────────────────────────────────────────────
export async function listForOrganizer(tournamentId: number) {
  return query(
    `SELECT r.id, r.status, r.kind, r.player_tag AS playerTag, r.contact, r.registered_at AS registeredAt,
            r.cancelled_at AS cancelledAt, r.rejection_reason AS rejectionReason,
            u.id AS userId, u.username, u.display_name AS displayName, u.email,
            r.team_id AS teamId, tm.name AS teamName, tm.tag AS teamTag,
            pp.code AS passCode,
            (SELECT COUNT(*) FROM check_ins ci WHERE ci.registration_id = r.id) AS checkInCount
     FROM registrations r
     JOIN users u ON u.id = r.user_id
     LEFT JOIN teams tm ON tm.id = r.team_id
     LEFT JOIN player_passes pp ON pp.registration_id = r.id
     WHERE r.tournament_id = ?
     ORDER BY r.registered_at`, [tournamentId]);
}

export interface ParticipantQuery {
  q?: string; status?: string; page: number; limit: number;
}

export async function listParticipants(tournamentId: number, f: ParticipantQuery) {
  const where: string[] = ['r.tournament_id = ?'];
  const params: unknown[] = [tournamentId];
  if (f.status) { where.push('r.status = ?'); params.push(f.status); }
  if (f.q) {
    where.push(`(u.username LIKE ? OR u.display_name LIKE ? OR r.player_tag LIKE ?
      OR r.contact LIKE ? OR tm.name LIKE ? OR pp.code LIKE ?)`);
    const like = `%${f.q}%`;
    params.push(like, like, like, like, like, like);
  }
  const whereSql = where.join(' AND ');
  const [{ total }] = await query<{ total: number }>(
    `SELECT COUNT(*) AS total FROM registrations r
     JOIN users u ON u.id = r.user_id
     LEFT JOIN teams tm ON tm.id = r.team_id
     LEFT JOIN player_passes pp ON pp.registration_id = r.id
     WHERE ${whereSql}`, params);
  const items = await query(
    `SELECT r.id, r.status, r.kind, r.player_tag AS playerTag, r.contact,
            r.registered_at AS registeredAt, r.rejection_reason AS rejectionReason,
            r.status_changed_at AS statusChangedAt,
            u.id AS userId, u.username, u.display_name AS displayName, u.email,
            r.team_id AS teamId, tm.name AS teamName, tm.tag AS teamTag,
            pp.code AS passCode,
            (SELECT COUNT(*) FROM check_ins ci WHERE ci.registration_id = r.id) AS checkInCount
     FROM registrations r
     JOIN users u ON u.id = r.user_id
     LEFT JOIN teams tm ON tm.id = r.team_id
     LEFT JOIN player_passes pp ON pp.registration_id = r.id
     WHERE ${whereSql}
     ORDER BY r.registered_at DESC
     LIMIT ? OFFSET ?`,
    [...params, f.limit, (f.page - 1) * f.limit]);
  return { items, total, page: f.page, limit: f.limit };
}

export async function exportParticipantsCsv(tournamentId: number) {
  const rows = await query<{
    id: number; status: string; kind: string; displayName: string; username: string;
    email: string; teamName: string | null; teamTag: string | null; playerTag: string | null;
    passCode: string | null; checkInCount: number; registeredAt: string | Date | null;
    rejectionReason?: string | null;
  }>(
    `SELECT r.id, r.status, r.kind, r.player_tag AS playerTag, r.registered_at AS registeredAt,
            r.rejection_reason AS rejectionReason,
            u.username, u.display_name AS displayName, u.email,
            tm.name AS teamName, tm.tag AS teamTag,
            pp.code AS passCode,
            (SELECT COUNT(*) FROM check_ins ci WHERE ci.registration_id = r.id) AS checkInCount
     FROM registrations r
     JOIN users u ON u.id = r.user_id
     LEFT JOIN teams tm ON tm.id = r.team_id
     LEFT JOIN player_passes pp ON pp.registration_id = r.id
     WHERE r.tournament_id = ?
     ORDER BY r.registered_at`, [tournamentId]);
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ['id', 'statut', 'type', 'joueur', 'pseudo', 'email',
    'equipe', 'tag_equipe', 'player_tag', 'pass', 'checkins', 'inscrit_le', 'motif'];
  const lines = rows.map((r) => [
    r.id, r.status, r.kind, r.displayName, r.username, r.email,
    r.teamName ?? '', r.teamTag ?? '', r.playerTag ?? '', r.passCode ?? '',
    r.checkInCount, r.registeredAt ? new Date(r.registeredAt).toISOString() : '',
    (r as { rejectionReason?: string }).rejectionReason ?? '',
  ].map(esc).join(','));
  return [header.join(','), ...lines].join('\n');
}

export async function checkIn(registrationId: number, actorId: number, method: 'manual' | 'qr' | 'code', req: Request) {
  const reg = await queryOne<{
    id: number; status: string; tournament_id: number; user_id: number;
  }>(
    'SELECT id, status, tournament_id, user_id FROM registrations WHERE id = ?', [registrationId]);
  if (!reg) throw notFound('Inscription introuvable');
  if (!PASS_VALID.includes(reg.status)) {
    throw unprocessable(`Check-in impossible (statut : ${reg.status})`);
  }
  const t = await queryOne<{
    status: string; check_in_opens_at: Date | null; check_in_closes_at: Date | null;
  }>(
    'SELECT status, check_in_opens_at, check_in_closes_at FROM tournaments WHERE id = ?', [reg.tournament_id]);
  if (t?.status !== 'check_in' && t?.status !== 'in_progress') {
    throw unprocessable('Le check-in n\'est ouvert que pendant les statuts check_in / in_progress');
  }
  const now = new Date();
  if (t.check_in_opens_at && new Date(t.check_in_opens_at) > now) {
    throw unprocessable('La fenêtre de check-in n\'est pas encore ouverte');
  }
  if (t.check_in_closes_at && new Date(t.check_in_closes_at) < now) {
    throw unprocessable('La fenêtre de check-in est clôturée');
  }
  await transaction(async (conn) => {
    await conn.query(
      `INSERT INTO check_ins (registration_id, checked_in_by, method) VALUES (?,?,?)`,
      [registrationId, actorId, method]);
    await conn.query(
      `UPDATE registrations SET status='checked_in', status_changed_at=NOW(), status_changed_by=?
       WHERE id = ? AND status='confirmed'`, [actorId, registrationId]);
  });
  await notify(reg.user_id, 'checkin.confirmed', 'Check-in confirmé',
    `Votre check-in pour le tournoi #${reg.tournament_id} est confirmé.`, { tournamentId: reg.tournament_id });
  await auditLog(req, actorId, 'registration.checkin', 'registration', registrationId);
  return { checkedIn: true };
}

/** Check-in en lot pour un tournoi (organisateur). */
export async function batchCheckIn(tournamentId: number, registrationIds: number[], actorId: number, method: 'manual' | 'qr' | 'code', req: Request) {
  const results: { id: number; ok: boolean; error?: string }[] = [];
  for (const id of registrationIds) {
    try {
      await checkIn(id, actorId, method, req);
      results.push({ id, ok: true });
    } catch (e) {
      results.push({ id, ok: false, error: e instanceof HttpError || e instanceof Error ? (e as Error).message : 'Erreur' });
    }
  }
  return { results, checkedIn: results.filter((r) => r.ok).length };
}

/**
 * Changement de statut par l'organisateur.
 * confirmed (approbation), rejected (motif requis), cancelled, disqualified (motif requis),
 * waitlisted (compat), pending (remise en attente).
 */
export async function setRegistrationStatus(
  registrationId: number, status: string, reason: string | undefined,
  actorId: number, req: Request,
) {
  const reg = await queryOne<{
    id: number; status: string; user_id: number; tournament_id: number;
  }>(
    'SELECT id, status, user_id, tournament_id FROM registrations WHERE id = ?', [registrationId]);
  if (!reg) throw notFound('Inscription introuvable');
  const allowed = ['pending', 'confirmed', 'waitlisted', 'rejected', 'cancelled', 'disqualified'];
  if (!allowed.includes(status)) throw unprocessable('Statut invalide');
  if (['rejected', 'disqualified'].includes(status) && !reason?.trim()) {
    throw unprocessable('Un motif est requis pour rejeter ou disqualifier');
  }
  if (reg.status === status) throw unprocessable('Statut inchangé');

  const deactivating = ['rejected', 'cancelled', 'disqualified'].includes(status);
  await transaction(async (conn) => {
    await conn.query(
      `UPDATE registrations SET status=?, rejection_reason=?, cancelled_at=IF(?='cancelled',NOW(),cancelled_at),
         cancelled_by=IF(?='cancelled',?,cancelled_by),
         status_changed_at=NOW(), status_changed_by=? WHERE id=?`,
      [status, reason ?? null, status, status, actorId, actorId, registrationId]);
    if (deactivating) {
      await conn.query('UPDATE player_passes SET revoked_at = NOW() WHERE registration_id = ?', [registrationId]);
    }
  });

  const labels: Record<string, string> = {
    pending: 'en attente de validation', confirmed: 'confirmée',
    rejected: 'rejetée', cancelled: 'annulée', disqualified: 'disqualifiée',
    waitlisted: 'en liste d\'attente',
  };
  await notifyWithEmail(reg.user_id, {
    subject: `Arena Hub — Inscription ${labels[status] ?? status}`,
    text: `Votre inscription au tournoi #${reg.tournament_id} est désormais : ${labels[status] ?? status}.${reason ? ` Motif : ${reason}` : ''}`,
  }, `registration.${status}`, 'Statut d\'inscription mis à jour',
    `Votre inscription au tournoi #${reg.tournament_id} est désormais : ${labels[status] ?? status}.${reason ? ` Motif : ${reason}` : ''}`,
    { tournamentId: reg.tournament_id, reason });
  await auditLog(req, actorId, `registration.status.${status}`, 'registration', registrationId, { reason });
  return { id: registrationId, status, reason: reason ?? null };
}
