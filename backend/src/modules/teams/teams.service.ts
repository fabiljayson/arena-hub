import type { Request } from 'express';
import { query, queryOne, transaction, txQuery, txQueryOne } from '../../database/pool.js';
import { conflict, forbidden, notFound, unprocessable } from '../../utils/httpError.js';
import { generateOpaqueToken, sha256 } from '../../utils/tokens.js';
import { env } from '../../config/env.js';
import { sendMail } from '../../services/email.service.js';
import { auditLog } from '../../services/audit.service.js';

async function getTeamOr404(id: number) {
  const team = await queryOne<{ id: number; captain_id: number; name: string; tag: string; deleted_at: Date | null }>(
    'SELECT id, captain_id, name, tag, deleted_at FROM teams WHERE id = ?', [id]);
  if (!team || team.deleted_at) throw notFound('Équipe introuvable');
  return team;
}

async function requireCaptain(teamId: number, userId: number, isAdmin = false) {
  const team = await getTeamOr404(teamId);
  const member = await queryOne<{ role: string }>(
    `SELECT role FROM team_members WHERE team_id = ? AND user_id = ? AND status = 'active'`, [teamId, userId]);
  if (!member) throw forbidden('Vous ne faites pas partie de cette équipe');
  if (!isAdmin && team.captain_id !== userId) throw forbidden('Capitaine requis');
  return { team, member };
}

export async function createTeam(userId: number, input: { name: string; tag: string; gameId?: number | null }) {
  try {
    const res = await query(
      'INSERT INTO teams (name, tag, captain_id, game_id) VALUES (?,?,?,?)',
      [input.name.trim(), input.tag.toUpperCase(), userId, input.gameId ?? null]) as unknown as { insertId: number };
    const id = res.insertId;
    await query(`INSERT INTO team_members (team_id, user_id, role) VALUES (?,?,'captain')`, [id, userId]);
    return getTeamDetail(id);
  } catch (e) {
    if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw conflict('Nom ou tag déjà utilisé');
    throw e;
  }
}

export async function getTeamDetail(id: number) {
  const team = await queryOne<Record<string, unknown>>(
    `SELECT t.id, t.name, t.tag, t.logo_url AS logoUrl, t.created_at AS createdAt,
            t.captain_id AS captainId, u.display_name AS captainName, g.name AS gameName
     FROM teams t JOIN users u ON u.id = t.captain_id LEFT JOIN games g ON g.id = t.game_id
     WHERE t.id = ? AND t.deleted_at IS NULL`, [id]);
  if (!team) throw notFound('Équipe introuvable');
  const members = await query(
    `SELECT tm.user_id AS userId, tm.role, tm.joined_at AS joinedAt,
            u.username, u.display_name AS displayName
     FROM team_members tm JOIN users u ON u.id = tm.user_id
     WHERE tm.team_id = ? AND tm.status = 'active' ORDER BY tm.role='captain' DESC, tm.joined_at`, [id]);
  return { ...team, members };
}

export async function listMine(userId: number) {
  return query(
    `SELECT t.id, t.name, t.tag, t.logo_url AS logoUrl,
            (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = t.id AND tm.status='active') AS memberCount,
            t.captain_id AS captainId
     FROM teams t
     JOIN team_members mine ON mine.team_id = t.id AND mine.user_id = ? AND mine.status='active'
     WHERE t.deleted_at IS NULL ORDER BY t.id DESC`, [userId]);
}

export async function updateTeam(userId: number, teamId: number, input: Record<string, unknown>, isAdmin = false) {
  await requireCaptain(teamId, userId, isAdmin);
  const fields: string[] = [];
  const params: unknown[] = [];
  const map: Record<string, string> = { name: 'name', tag: 'tag', logoUrl: 'logo_url', gameId: 'game_id' };
  for (const [k, col] of Object.entries(map)) {
    if (input[k] !== undefined) { fields.push(`${col} = ?`); params.push(input[k] === null ? null : input[k]); }
  }
  if (input.tag !== undefined && typeof input.tag === 'string') params[params.length - 1] = input.tag.toUpperCase();
  if (fields.length) {
    try {
      await query(`UPDATE teams SET ${fields.join(', ')} WHERE id = ?`, [...params, teamId]);
    } catch (e) {
      if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw conflict('Nom ou tag déjà utilisé');
      throw e;
    }
  }
  return getTeamDetail(teamId);
}

export async function deleteTeam(userId: number, teamId: number, isAdmin = false) {
  const { team } = await requireCaptain(teamId, userId, isAdmin);
  const active = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM registrations WHERE team_id = ? AND status IN ('pending','confirmed','checked_in')`, [teamId]);
  if ((active?.n ?? 0) > 0) throw unprocessable('Équipe inscrite à un tournoi actif — annulez d\'abord les inscriptions');
  await query('UPDATE teams SET deleted_at = NOW() WHERE id = ?', [teamId]);
  await query(`UPDATE team_members SET status='removed' WHERE team_id = ? AND status='active'`, [teamId]);
  return { deleted: true };
}

// ── Invitations ─────────────────────────────────────────────────────
export async function invite(userId: number, teamId: number, input: { email?: string; userId?: number }, req: Request) {
  await requireCaptain(teamId, userId);
  const team = await getTeamOr404(teamId);

  let inviteeEmail: string | null = null;
  let inviteeId: number | null = null;
  if (input.userId) {
    const u = await queryOne<{ id: number; email: string }>('SELECT id, email FROM users WHERE id = ? AND deleted_at IS NULL', [input.userId]);
    if (!u) throw notFound('Utilisateur introuvable');
    inviteeId = u.id; inviteeEmail = u.email;
  } else if (input.email) {
    inviteeEmail = input.email.toLowerCase();
    const u = await queryOne<{ id: number }>('SELECT id FROM users WHERE email = ?', [inviteeEmail]);
    inviteeId = u?.id ?? null;
  }

  const already = await queryOne(
    `SELECT id FROM team_members WHERE team_id = ? AND user_id = ? AND status = 'active'`, [teamId, inviteeId ?? -1]);
  if (already) throw conflict('Cet utilisateur est déjà membre');

  const pending = await queryOne(
    `SELECT id FROM team_invitations WHERE team_id = ? AND status = 'pending'
       AND (invitee_id = ? OR invitee_email = ?)`, [teamId, inviteeId ?? -1, inviteeEmail ?? '']);
  if (pending) throw conflict('Une invitation est déjà en attente pour cette personne');

  const { raw, hash } = generateOpaqueToken();
  const expires = new Date(Date.now() + 7 * 864e5);
  await query(
    `INSERT INTO team_invitations (team_id, inviter_id, invitee_id, invitee_email, token_hash, expires_at)
     VALUES (?,?,?,?,?,?)`, [teamId, userId, inviteeId, inviteeEmail, hash, expires]);

  const link = `${env.FRONTEND_URL}/teams/invite?token=${raw}`;
  await sendMail({
    to: inviteeEmail!,
    subject: `Arena Hub — Invitation à rejoindre ${team.name}`,
    text: `Vous êtes invité à rejoindre l'équipe ${team.name} (${team.tag}) sur Arena Hub.\n\nAcceptez ici : ${link}\n\nCe lien expire dans 7 jours.`,
  });
  await auditLog(req, userId, 'team.invite', 'team', teamId, { inviteeEmail });
  return { invited: true, email: inviteeEmail };
}

async function findInvitationByToken(rawToken: string) {
  const inv = await queryOne<{
    id: number; team_id: number; status: string; expires_at: Date; invitee_id: number | null; invitee_email: string | null;
    team_name: string; team_tag: string;
  }>(
    `SELECT ti.id, ti.team_id, ti.status, ti.expires_at, ti.invitee_id, ti.invitee_email,
            t.name AS team_name, t.tag AS team_tag
     FROM team_invitations ti JOIN teams t ON t.id = ti.team_id
     WHERE ti.token_hash = ? AND t.deleted_at IS NULL`, [sha256(rawToken)]);
  if (!inv) throw notFound('Invitation introuvable');
  return inv;
}

export async function previewInvitation(rawToken: string) {
  const inv = await findInvitationByToken(rawToken);
  const expired = new Date(inv.expires_at) < new Date();
  return {
    team: { id: inv.team_id, name: inv.team_name, tag: inv.team_tag },
    status: expired && inv.status === 'pending' ? 'expired' : inv.status,
    inviteeEmail: inv.invitee_email,
  };
}

export async function respondInvitation(rawToken: string, userId: number, accept: boolean, req: Request) {
  const inv = await findInvitationByToken(rawToken);
  if (inv.status !== 'pending') throw unprocessable(`Invitation déjà ${inv.status}`);
  if (new Date(inv.expires_at) < new Date()) {
    await query(`UPDATE team_invitations SET status='expired' WHERE id = ?`, [inv.id]);
    throw unprocessable('Invitation expirée');
  }
  // L'invité doit correspondre : userId si connu, sinon email du compte
  const user = await queryOne<{ id: number; email: string }>('SELECT id, email FROM users WHERE id = ?', [userId]);
  if (!user) throw notFound('Utilisateur introuvable');
  if (inv.invitee_id && inv.invitee_id !== user.id) throw forbidden('Invitation destinée à un autre compte');
  if (!inv.invitee_id && inv.invitee_email && inv.invitee_email !== user.email.toLowerCase()) {
    throw forbidden('Invitation destinée à une autre adresse email');
  }

  if (!accept) {
    await query(`UPDATE team_invitations SET status='declined', resolved_at=NOW() WHERE id = ?`, [inv.id]);
    return { accepted: false };
  }

  await transaction(async (conn) => {
    const existing = await txQueryOne<{ id: number; status: string }>(conn,
      'SELECT id, status FROM team_members WHERE team_id = ? AND user_id = ?', [inv.team_id, user.id]);
    if (existing?.status === 'active') throw conflict('Déjà membre de l\'équipe');
    if (existing) {
      await conn.query(`UPDATE team_members SET status='active', role='member', joined_at=NOW() WHERE id = ?`, [existing.id]);
    } else {
      await conn.query(`INSERT INTO team_members (team_id, user_id, role) VALUES (?,?,'member')`, [inv.team_id, user.id]);
    }
    await conn.query(`UPDATE team_invitations SET status='accepted', resolved_at=NOW() WHERE id = ?`, [inv.id]);
  });
  await auditLog(req, user.id, 'team.invite.accept', 'team', inv.team_id);
  return { accepted: true, teamId: inv.team_id };
}

// Réponse à une invitation depuis la liste "mes invitations" (par id, sans token email)
export async function respondInvitationById(invitationId: number, userId: number, accept: boolean, req: Request) {
  const inv = await queryOne<{
    id: number; team_id: number; status: string; expires_at: Date; invitee_id: number | null; invitee_email: string | null;
  }>(
    `SELECT id, team_id, status, expires_at, invitee_id, invitee_email
     FROM team_invitations WHERE id = ?`, [invitationId]);
  if (!inv) throw notFound('Invitation introuvable');
  const user = await queryOne<{ id: number; email: string }>('SELECT id, email FROM users WHERE id = ?', [userId]);
  if (!user) throw notFound('Utilisateur introuvable');
  const isInvitee = (inv.invitee_id && inv.invitee_id === user.id)
    || (!inv.invitee_id && inv.invitee_email && inv.invitee_email === user.email.toLowerCase());
  if (!isInvitee) throw forbidden('Invitation destinée à un autre compte');
  if (inv.status !== 'pending') throw unprocessable(`Invitation déjà ${inv.status}`);
  if (new Date(inv.expires_at) < new Date()) {
    await query(`UPDATE team_invitations SET status='expired' WHERE id = ?`, [inv.id]);
    throw unprocessable('Invitation expirée');
  }
  if (!accept) {
    await query(`UPDATE team_invitations SET status='declined', resolved_at=NOW() WHERE id = ?`, [inv.id]);
    return { accepted: false };
  }
  await transaction(async (conn) => {
    const existing = await txQueryOne<{ id: number; status: string }>(conn,
      'SELECT id, status FROM team_members WHERE team_id = ? AND user_id = ?', [inv.team_id, user.id]);
    if (existing?.status === 'active') throw conflict('Déjà membre de l\'équipe');
    if (existing) {
      await conn.query(`UPDATE team_members SET status='active', role='member', joined_at=NOW() WHERE id = ?`, [existing.id]);
    } else {
      await conn.query(`INSERT INTO team_members (team_id, user_id, role) VALUES (?,?,'member')`, [inv.team_id, user.id]);
    }
    await conn.query(`UPDATE team_invitations SET status='accepted', resolved_at=NOW() WHERE id = ?`, [inv.id]);
  });
  await auditLog(req, user.id, 'team.invite.accept', 'team', inv.team_id);
  return { accepted: true, teamId: inv.team_id };
}

export async function listInvitations(userId: number) {
  return query(
    `SELECT ti.id, ti.status, ti.expires_at AS expiresAt, ti.created_at AS createdAt,
            t.id AS teamId, t.name AS teamName, t.tag AS teamTag, u.display_name AS inviterName
     FROM team_invitations ti
     JOIN teams t ON t.id = ti.team_id
     JOIN users u ON u.id = ti.inviter_id
     WHERE ti.status = 'pending' AND (ti.invitee_id = ? OR ti.invitee_email = (SELECT email FROM users WHERE id = ?))
       AND t.deleted_at IS NULL`, [userId, userId]);
}

// ── Membres ─────────────────────────────────────────────────────────
export async function removeMember(userId: number, teamId: number, targetUserId: number, isAdmin = false, req?: Request) {
  await requireCaptain(teamId, userId, isAdmin);
  const team = await getTeamOr404(teamId);
  if (team.captain_id === targetUserId) throw unprocessable('Le capitaine ne peut pas être retiré — transférez d\'abord le capitanat');
  const member = await queryOne<{ id: number; role: string }>(
    `SELECT id, role FROM team_members WHERE team_id = ? AND user_id = ? AND status='active'`, [teamId, targetUserId]);
  if (!member) throw notFound('Membre introuvable');
  await query(`UPDATE team_members SET status='removed' WHERE id = ?`, [member.id]);
  if (req) await auditLog(req, userId, 'team.member.remove', 'team', teamId, { targetUserId });
  return { removed: true };
}

export async function leaveTeam(userId: number, teamId: number, req: Request) {
  const team = await getTeamOr404(teamId);
  const member = await queryOne<{ id: number; role: string }>(
    `SELECT id, role FROM team_members WHERE team_id = ? AND user_id = ? AND status='active'`, [teamId, userId]);
  if (!member) throw forbidden('Vous ne faites pas partie de cette équipe');
  if (team.captain_id === userId) {
    const [{ n }] = await query<{ n: number }>(
      `SELECT COUNT(*) AS n FROM team_members WHERE team_id = ? AND status='active' AND user_id <> ?`, [teamId, userId]);
    if (n > 0) throw unprocessable('Le capitaine doit transférer le capitanat ou dissoudre l\'équipe avant de partir');
  }
  await query(`UPDATE team_members SET status='left' WHERE id = ?`, [member.id]);
  await auditLog(req, userId, 'team.member.leave', 'team', teamId);
  return { left: true };
}

export async function transferCaptain(userId: number, teamId: number, newCaptainId: number, req: Request) {
  await requireCaptain(teamId, userId);
  const target = await queryOne<{ id: number }>(
    `SELECT id FROM team_members WHERE team_id = ? AND user_id = ? AND status='active'`, [teamId, newCaptainId]);
  if (!target) throw unprocessable('Le nouveau capitaine doit être membre actif de l\'équipe');
  await transaction(async (conn) => {
    await conn.query(`UPDATE team_members SET role='member' WHERE team_id = ? AND user_id = ?`, [teamId, userId]);
    await conn.query(`UPDATE team_members SET role='captain' WHERE team_id = ? AND user_id = ?`, [teamId, newCaptainId]);
    await conn.query(`UPDATE teams SET captain_id = ? WHERE id = ?`, [newCaptainId, teamId]);
  });
  await auditLog(req, userId, 'team.captain.transfer', 'team', teamId, { newCaptainId });
  return { transferred: true };
}
