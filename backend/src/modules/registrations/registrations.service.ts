import type { Request } from 'express';
import { query, queryOne, transaction, txQuery, txQueryOne } from '../../database/pool.js';
import { conflict, forbidden, notFound, unprocessable, HttpError } from '../../utils/httpError.js';
import { generatePassCode } from '../../utils/tokens.js';
import { auditLog } from '../../services/audit.service.js';

interface TournamentLock {
  id: number; status: string; max_participants: number; team_size: number;
  entry_fee_cents: number; payments_required: number;
  registration_opens_at: Date | null; registration_closes_at: Date | null;
  organizer_id: number;
}

const ACTIVE_REG_STATUSES = ['registered', 'checked_in'];

async function notify(userId: number, type: string, title: string, body: string | null, data?: unknown) {
  await query(
    'INSERT INTO notifications (user_id, type, title, body, data) VALUES (?,?,?,?,?)',
    [userId, type, title, body, data ? JSON.stringify(data) : null],
  );
}

/**
 * Inscription transactionnelle : verrouille la ligne tournoi (FOR UPDATE),
 * vérifie statut/fenêtre/capacité/doublon, insère registration + player_pass.
 */
export async function registerForTournament(
  userId: number,
  tournamentId: number,
  input: { playerTag?: string; contact?: string; teamId?: number },
  req: Request,
) {
  return transaction(async (conn) => {
    const tRows = await txQuery<TournamentLock>(conn,
      `SELECT id, status, max_participants, team_size, entry_fee_cents, payments_required,
              registration_opens_at, registration_closes_at, organizer_id
       FROM tournaments WHERE id = ? AND deleted_at IS NULL FOR UPDATE`,
      [tournamentId],
    );
    const t = tRows[0];
    if (!t) throw notFound('Tournoi introuvable');

    if (t.status !== 'registration_open') {
      throw unprocessable(`Les inscriptions ne sont pas ouvertes (statut : ${t.status})`);
    }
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
    if (prev && !['cancelled', 'rejected'].includes(prev.status)) {
      throw conflict('Vous êtes déjà inscrit à ce tournoi');
    }

    // Capacité (verrouillée par le FOR UPDATE sur le tournoi)
    const spotsRow = await txQueryOne<{ n: number }>(conn,
      `SELECT COUNT(*) AS n FROM registrations
       WHERE tournament_id = ? AND status IN ('registered','checked_in')`, [tournamentId]);
    const spots = spotsRow?.n ?? 0;
    const isReactivation = !!prev;
    if (!isReactivation && spots >= t.max_participants) {
      throw conflict('TOURNAMENT_FULL');
    }

    // Validation équipe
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
        `SELECT id FROM registrations WHERE tournament_id = ? AND team_id = ? AND status NOT IN ('cancelled','rejected')`,
        [tournamentId, team.id]);
      if (teamReg[0]) throw conflict('Cette équipe est déjà inscrite à ce tournoi');
      kind = 'team';
      teamId = team.id;
    } else if (input.teamId) {
      throw unprocessable('Ce tournoi est individuel — teamId non applicable');
    }

    // Insère ou réactive l'inscription
    let regId: number;
    if (prev) {
      await conn.query(
        `UPDATE registrations SET status='registered', kind=?, team_id=?, player_tag=?, contact=?,
           registered_at=NOW(), cancelled_at=NULL, cancelled_by=NULL, notes=NULL
         WHERE id = ?`,
        [kind, teamId, input.playerTag ?? null, input.contact ?? null, prev.id],
      );
      regId = prev.id;
    } else {
      const [res] = await conn.query(
        `INSERT INTO registrations (tournament_id, user_id, team_id, kind, player_tag, contact)
         VALUES (?,?,?,?,?,?)`,
        [tournamentId, userId, teamId, kind, input.playerTag ?? null, input.contact ?? null],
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

    await notify(userId, 'registration.confirmed', 'Inscription confirmée',
      `Votre inscription au tournoi #${tournamentId} est confirmée. Pass : ${passCode}`,
      { tournamentId, registrationId: regId, passCode });

    return { registrationId: regId, passCode, reactivated: isReactivation };
  }).then(async (result) => {
    await auditLog(req, userId, 'registration.create', 'tournament', tournamentId, result);
    return result;
  });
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
  if (['cancelled', 'rejected'].includes(reg.status)) throw unprocessable('Inscription déjà inactive');

  const t = await queryOne<{ status: string; organizer_id: number }>(
    'SELECT status, organizer_id FROM tournaments WHERE id = ?', [reg.tournament_id]);
  if (!t) throw notFound('Tournoi introuvable');
  if (!actorIsOrganizer && t.organizer_id !== userId && !['published', 'registration_open', 'registration_closed'].includes(t.status)) {
    throw unprocessable('Annulation impossible à ce stade du tournoi');
  }

  await transaction(async (conn) => {
    await conn.query(
      `UPDATE registrations SET status='cancelled', cancelled_at=NOW(), cancelled_by=? WHERE id = ?`,
      [userId, registrationId]);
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
  const valid = !pass.revoked_at && !['cancelled', 'rejected'].includes(pass.registration_status);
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
            r.cancelled_at AS cancelledAt,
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

export async function checkIn(registrationId: number, actorId: number, method: 'manual' | 'qr' | 'code', req: Request) {
  const reg = await queryOne<{ id: number; status: string; tournament_id: number; user_id: number }>(
    'SELECT id, status, tournament_id, user_id FROM registrations WHERE id = ?', [registrationId]);
  if (!reg) throw notFound('Inscription introuvable');
  if (!['registered', 'checked_in'].includes(reg.status)) {
    throw unprocessable(`Check-in impossible (statut : ${reg.status})`);
  }
  const t = await queryOne<{ status: string }>('SELECT status FROM tournaments WHERE id = ?', [reg.tournament_id]);
  if (t?.status !== 'check_in' && t?.status !== 'in_progress') {
    throw unprocessable('Le check-in n\'est ouvert que pendant les statuts check_in / in_progress');
  }
  await transaction(async (conn) => {
    await conn.query(
      `INSERT INTO check_ins (registration_id, checked_in_by, method) VALUES (?,?,?)`,
      [registrationId, actorId, method]);
    await conn.query(
      `UPDATE registrations SET status='checked_in' WHERE id = ? AND status='registered'`, [registrationId]);
  });
  await notify(reg.user_id, 'checkin.confirmed', 'Check-in confirmé',
    `Votre check-in pour le tournoi #${reg.tournament_id} est confirmé.`, { tournamentId: reg.tournament_id });
  await auditLog(req, actorId, 'registration.checkin', 'registration', registrationId);
  return { checkedIn: true };
}

export async function setRegistrationStatus(registrationId: number, status: string, actorId: number, req: Request) {
  const reg = await queryOne<{ id: number; status: string; user_id: number; tournament_id: number }>(
    'SELECT id, status, user_id, tournament_id FROM registrations WHERE id = ?', [registrationId]);
  if (!reg) throw notFound('Inscription introuvable');
  const allowed = ['registered', 'waitlisted', 'rejected', 'cancelled'];
  if (!allowed.includes(status)) throw unprocessable('Statut invalide');
  await query('UPDATE registrations SET status = ? WHERE id = ?', [status, registrationId]);
  if (status === 'cancelled' || status === 'rejected') {
    await query('UPDATE player_passes SET revoked_at = NOW() WHERE registration_id = ?', [registrationId]);
  }
  await notify(reg.user_id, `registration.${status}`, 'Statut d\'inscription mis à jour',
    `Votre inscription au tournoi #${reg.tournament_id} est désormais : ${status}.`, { tournamentId: reg.tournament_id });
  await auditLog(req, actorId, `registration.status.${status}`, 'registration', registrationId);
  return { id: registrationId, status };
}
