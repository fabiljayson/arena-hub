#!/usr/bin/env node
// Données de démonstration : rôles, permissions, jeux, plateformes,
// utilisateurs, documents légaux et les 4 tournois du prototype legacy.
// Usage : node database/seed.js   (idempotent — utilise INSERT ... ON DUPLICATE / IGNORE)
import 'dotenv/config';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';

const conn = await mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'arena',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'arena_hub',
});

const q = (sql, params = []) => conn.query(sql, params);
const one = async (sql, params = []) => (await conn.query(sql, params))[0][0];
const addDays = (d, h = 18) => {
  const dt = new Date();
  dt.setDate(dt.getDate() + d);
  dt.setHours(h, 0, 0, 0);
  return dt;
};
const fmt = (d) => d.toISOString().slice(0, 19).replace('T', ' ');

// ── Rôles & permissions ──────────────────────────────────────────────
await q(`INSERT INTO roles (name, description) VALUES
  ('player','Joueur participant'),('organizer','Organisateur de tournois'),('admin','Administrateur plateforme')
  ON DUPLICATE KEY UPDATE description=VALUES(description)`);

const PERMS = [
  ['tournament.create','Créer un tournoi'], ['tournament.manage','Gérer ses tournois'],
  ['tournament.moderate','Modérer les tournois'], ['registration.manage','Gérer les inscriptions'],
  ['match.manage','Gérer matchs et résultats'], ['team.manage','Gérer équipes'],
  ['user.manage','Gérer les utilisateurs'], ['report.manage','Traiter les signalements'],
  ['audit.view','Consulter les logs d\'audit'], ['settings.manage','Paramètres plateforme'],
];
for (const [code, desc] of PERMS) {
  await q(`INSERT INTO permissions (code, description) VALUES (?,?) ON DUPLICATE KEY UPDATE description=VALUES(description)`, [code, desc]);
}
const roleId = async (name) => (await one('SELECT id FROM roles WHERE name=?', [name])).id;
const permId = async (code) => (await one('SELECT id FROM permissions WHERE code=?', [code])).id;
const grant = async (role, codes) => {
  for (const c of codes) {
    await q(`INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?,?)`, [await roleId(role), await permId(c)]);
  }
};
await grant('player', []);
await grant('organizer', ['tournament.create','tournament.manage','registration.manage','match.manage','team.manage']);
await grant('admin', PERMS.map(([c]) => c));

// ── Utilisateurs de démo ────────────────────────────────────────────
const DEV_PASSWORD = 'ArenaHub!2026';
const hash = await bcrypt.hash(DEV_PASSWORD, 10);
const mkUser = async (email, username, display, role) => {
  await q(`INSERT INTO users (email, username, password_hash, display_name, status, email_verified_at)
           VALUES (?,?,?,?, 'active', NOW())
           ON DUPLICATE KEY UPDATE display_name=VALUES(display_name)`, [email, username, hash, display]);
  const u = await one('SELECT id FROM users WHERE email=?', [email]);
  const rid = await roleId(role);
  await q(`INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (?,?)`, [u.id, rid]);
  return u.id;
};
const adminId    = await mkUser('admin@arena-hub.local',    'admin',    'Arena Admin',    'admin');
const orgId      = await mkUser('organizer@arena-hub.local','organizer','Studio Officiel','organizer');
const player1Id  = await mkUser('player@arena-hub.local',   'player1',  'Striker_237',    'player');
const novaId     = await mkUser('nova@arena-hub.local',     'teamnova', 'Team Nova Captain', 'player');
const valkId     = await mkUser('valk@arena-hub.local',     'valkyrie', 'Valkyrie Esport',   'player');

// ── Documents légaux (brouillons EN/FR — à faire valider) ───────────
const LEGAL = [
  ['privacy','1.0','en','Privacy Policy','Draft — Arena Hub collects account data (email, username, display name), registration data and usage logs to operate the platform. Data is never sold. Contact privacy@arena-hub.local for rights requests.'],
  ['privacy','1.0','fr','Politique de confidentialité','Brouillon — Arena Hub collecte les données de compte (email, pseudo, nom affiché), les inscriptions et les journaux d\'usage pour exploiter la plateforme. Aucune revente. Contact : privacy@arena-hub.local.'],
  ['terms','1.0','en','Terms of Service','Draft — By using Arena Hub you agree to fair play rules, accurate registration info, and organizer-defined tournament rules. The platform may suspend accounts for cheating or abuse.'],
  ['terms','1.0','fr','Conditions d\'utilisation','Brouillon — En utilisant Arena Hub vous acceptez les règles de fair-play, des informations d\'inscription exactes et les règlements définis par les organisateurs. La plateforme peut suspendre les comptes pour triche ou abus.'],
  ['confidentiality','1.0','en','Confidentiality Policy','Draft — Organizer and admin access to participant data is limited to tournament operations. Staff must not disclose personal data outside platform operations.'],
  ['confidentiality','1.0','fr','Politique de confidentialité interne','Brouillon — L\'accès des organisateurs et admins aux données participants est limité aux opérations de tournoi. Le personnel ne doit pas divulguer les données personnelles.'],
];
for (const [type, version, locale, title, body] of LEGAL) {
  await q(`INSERT INTO legal_documents (type, version, locale, title, body) VALUES (?,?,?,?,?)
           ON DUPLICATE KEY UPDATE title=VALUES(title), body=VALUES(body)`, [type, version, locale, title, body]);
}

// ── Catalogue ───────────────────────────────────────────────────────
const GAMES = [
  ['EA Sports FC 26','ea-sports-fc-26'], ['PUBG Mobile','pubg-mobile'], ['Call of Duty Mobile','cod-mobile'],
  ['Tekken 8','tekken-8'], ['Valorant','valorant'], ['League of Legends','league-of-legends'],
  ['Rocket League','rocket-league'], ['FIFA / eFootball','efootball'],
];
for (const [name, slug] of GAMES) {
  await q(`INSERT INTO games (name, slug) VALUES (?,?) ON DUPLICATE KEY UPDATE name=VALUES(name)`, [name, slug]);
}
const PLATFORMS = [['PC','pc'],['Console','console'],['Mobile','mobile'],['Crossplay','crossplay']];
for (const [name, slug] of PLATFORMS) {
  await q(`INSERT INTO platforms (name, slug) VALUES (?,?) ON DUPLICATE KEY UPDATE name=VALUES(name)`, [name, slug]);
}
const gameId = async (slug) => (await one('SELECT id FROM games WHERE slug=?', [slug])).id;
const platId = async (slug) => (await one('SELECT id FROM platforms WHERE slug=?', [slug])).id;

// ── Tournois (portés depuis le prototype legacy) ────────────────────
const mkTournament = async (t) => {
  await q(`INSERT INTO tournaments
    (slug, organizer_id, game_id, platform_id, title, subtitle, description, format, team_size,
     max_participants, entry_fee_cents, currency, payments_required, status,
     registration_opens_at, registration_closes_at, starts_at, ends_at, timezone,
     eligibility, anticheat_policy, is_featured, moderation_status, published_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NOW())
    ON DUPLICATE KEY UPDATE title=VALUES(title), status=VALUES(status),
      registration_closes_at=VALUES(registration_closes_at), starts_at=VALUES(starts_at)`,
    [t.slug, t.organizer, t.game, t.platform, t.title, t.subtitle, t.description, t.format, t.teamSize,
     t.max, t.fee, t.currency || 'XOF', t.fee > 0 ? 1 : 0, t.status,
     fmt(addDays(-10)), fmt(addDays(t.status === 'completed' ? -5 : t.status === 'draft' ? 5 : Math.max(t.days - 1, 1), 12)),
     fmt(addDays(t.days)), fmt(addDays(t.days, 23)), 'Africa/Lagos',
     t.eligibility, t.anticheat, t.featured ? 1 : 0, 'approved']);
  const row = await one('SELECT id FROM tournaments WHERE slug=?', [t.slug]);
  // règles / lots / calendrier (remplacement idempotent)
  await q('DELETE FROM tournament_rules WHERE tournament_id=?', [row.id]);
  for (const [i, r] of (t.rules || []).entries()) {
    await q('INSERT INTO tournament_rules (tournament_id, position, content) VALUES (?,?,?)', [row.id, i + 1, r]);
  }
  await q('DELETE FROM tournament_prizes WHERE tournament_id=?', [row.id]);
  for (const [i, p] of (t.prizes || []).entries()) {
    await q('INSERT INTO tournament_prizes (tournament_id, position, label, amount_cents) VALUES (?,?,?,?)',
      [row.id, i + 1, p.label, p.cents ?? null]);
  }
  await q('DELETE FROM tournament_schedules WHERE tournament_id=?', [row.id]);
  for (const [i, s] of (t.schedule || []).entries()) {
    await q('INSERT INTO tournament_schedules (tournament_id, position, label, detail) VALUES (?,?,?,?)',
      [row.id, i + 1, s.label, s.detail]);
  }
  return row.id;
};

const tournaments = [
  {
    slug: 'champions-cup-ea-fc-26', organizer: orgId, game: await gameId('ea-sports-fc-26'),
    platform: await platId('console'), title: 'CHAMPIONS CUP — EA FC 26',
    subtitle: 'Le plus grand tournoi communautaire 1v1. Prouvez votre maîtrise tactique et décrochez le titre suprême.',
    description: 'Tournoi 1v1 sur EA Sports FC 26. Élimination directe, BO3 en finale.',
    format: 'single_elimination', teamSize: 1, max: 64, fee: 0, currency: 'XOF',
    status: 'registration_open', days: 4, featured: true,
    eligibility: 'Ouvert à tous • 16 ans min. • Connexion filaire recommandée',
    anticheat: 'Capture d\'écran de fin de match + Arbitrage live Discord',
    prizes: [
      { label: '300 000 FCFA + PlayStation 5 Slim', cents: 30000000 },
      { label: '150 000 FCFA + Manette DualSense Edge', cents: 15000000 },
      { label: '50 000 FCFA + 3 mois PS Plus', cents: 5000000 },
    ],
    rules: [
      'Matchs de 6 minutes par mi-temps, vitesse normale, commandes libres.',
      'Check-in obligatoire sur la plateforme 30 minutes avant le lancement du bracket.',
      'En cas de score nul : prolongations puis tirs au but.',
      'Tout joueur absent après 10 minutes d\'attente est déclaré forfait.',
    ],
    schedule: [
      { label: 'Ouverture des inscriptions', detail: 'En cours (places limitées)' },
      { label: 'Clôture & Tirage du bracket', detail: 'J-1 à 20h00' },
      { label: 'Check-in & Phases qualificatives', detail: 'Jour J • 14h00 - 18h00' },
      { label: 'Demi-finales & Grande Finale Live', detail: 'Jour J • 20h00' },
    ],
  },
  {
    slug: 'mobile-royale-series', organizer: orgId, game: await gameId('pubg-mobile'),
    platform: await platId('mobile'), title: 'MOBILE ROYALE SERIES',
    subtitle: '4 escouades, 1 seule survivante. Préparez votre squad pour une soirée Battle Royale intense.',
    description: 'Battle Royale par squads de 4 — PUBG Mobile / CoD Mobile.',
    format: 'custom', teamSize: 4, max: 25, fee: 0, currency: 'XOF',
    status: 'registration_open', days: 2,
    eligibility: 'Joueurs sur smartphone/tablette uniquement (Émulateurs PC bannis)',
    anticheat: 'Vérification ID joueur + Spectateur officiel dans le lobby',
    prizes: [
      { label: '150 000 FCFA (par Squad)', cents: 15000000 },
      { label: '70 000 FCFA (par Squad)', cents: 7000000 },
      { label: '30 000 FCFA + Skins exclusifs', cents: 3000000 },
    ],
    rules: [
      'Les émulateurs PC et manettes externes non autorisées entraînent un bannissement immédiat.',
      'Barème : Top 1 = 15 pts, Top 2 = 12 pts, Top 3 = 10 pts + 1 pt par élimination.',
      'Le capitaine s\'inscrit avec le nom de la Squad et reçoit le mot de passe du salon privé.',
    ],
    schedule: [
      { label: 'Inscriptions des Squads', detail: 'Ouvert jusqu\'à épuisement' },
      { label: 'Envoi des accès Lobby privé', detail: 'Jour J • 18h30' },
      { label: 'Lancement des 4 manches', detail: 'Jour J • 19h00' },
    ],
  },
  {
    slug: 'iron-fist-showdown', organizer: orgId, game: await gameId('tekken-8'),
    platform: await platId('crossplay'), title: 'IRON FIST SHOWDOWN',
    subtitle: 'Tournoi Crossplay haute précision. Sélectionnez votre combattant et grimpez jusqu\'au podium.',
    description: 'Tekken 8 en double élimination, crossplay PC/PS5/Xbox.',
    format: 'double_elimination', teamSize: 1, max: 32, fee: 200000, currency: 'XOF',
    status: 'published', days: 9,
    eligibility: 'Crossplay PC / PS5 / Xbox Series activé',
    anticheat: 'Lobby privé surveillé • Câble Ethernet recommandé',
    prizes: [
      { label: '200 000 FCFA + Stick Arcade Pro', cents: 20000000 },
      { label: '75 000 FCFA', cents: 7500000 },
      { label: '25 000 FCFA', cents: 2500000 },
    ],
    rules: [
      'Le gagnant d\'un match doit conserver son personnage ; le perdant peut changer.',
      'Sélection de l\'arène aléatoire pour la première manche.',
      'En cas de lag sévère confirmé par l\'arbitre, un test de ping est effectué.',
    ],
    schedule: [
      { label: 'Pré-inscriptions prioritaires', detail: 'Ouvertes' },
      { label: 'Publication de l\'arbre officiel', detail: 'Dans 8 jours' },
      { label: 'Tournoi complet', detail: 'Dans 9 jours • 17h00' },
    ],
  },
  {
    slug: 'winter-tactical-cup', organizer: orgId, game: await gameId('valorant'),
    platform: await platId('pc'), title: 'WINTER TACTICAL CUP',
    subtitle: 'Édition hivernale 5v5 terminée avec brio. Consultez le palmarès et les paramètres de cette édition.',
    description: 'Valorant 5v5 — arbre 16 équipes, BO1 puis BO3. Terminée.',
    format: 'single_elimination', teamSize: 5, max: 16, fee: 0, currency: 'XOF',
    status: 'completed', days: -3,
    eligibility: 'Compte niveau 20 minimum',
    anticheat: 'Vanguard actif + Arbitrage temps réel',
    prizes: [
      { label: 'Team Nova (250 000 FCFA)', cents: 25000000 },
      { label: 'Valkyrie Esport (100 000 FCFA)', cents: 10000000 },
      { label: 'Shadow Five (50 000 FCFA)', cents: 5000000 },
    ],
    rules: [
      'Map Veto effectué 15 minutes avant chaque match.',
      '2 pauses tactiques de 60 secondes autorisées par équipe et par carte.',
    ],
    schedule: [
      { label: 'Qualifications', detail: 'Terminées' },
      { label: 'Grande Finale', detail: 'Terminée (Score 2-1 pour Team Nova)' },
    ],
  },
];

const tIds = {};
for (const t of tournaments) tIds[t.slug] = await mkTournament(t);

// Équipes de démo + résultats du tournoi Valorant terminé
const mkTeam = async (name, tag, captainId, game) => {
  await q(`INSERT INTO teams (name, tag, captain_id, game_id) VALUES (?,?,?,?)
           ON DUPLICATE KEY UPDATE name=name`, [name, tag, captainId, game]);
  const t = await one('SELECT id FROM teams WHERE tag=?', [tag]);
  await q(`INSERT IGNORE INTO team_members (team_id, user_id, role) VALUES (?,?,'captain')`, [t.id, captainId]);
  return t.id;
};
const valkGame = await gameId('valorant');
const novaTeam = await mkTeam('Team Nova', 'NOVA', novaId, valkGame);
const valkTeam = await mkTeam('Valkyrie Esport', 'VALK', valkId, valkGame);
const shadowCap = await mkUser('shadow@arena-hub.local', 'shadow5', 'Shadow Five Captain', 'player');
const shadowTeam = await mkTeam('Shadow Five', 'SHDW', shadowCap, valkGame);

const winterT = tIds['winter-tactical-cup'];
await q('DELETE FROM results WHERE tournament_id=?', [winterT]);
await q(`INSERT INTO results (tournament_id, entity_type, entity_id, team_id, placement, points, prize_label, published_at) VALUES
  (?,'team',?, ?,1,9,'250 000 FCFA',NOW()),
  (?,'team',?, ?,2,7,'100 000 FCFA',NOW()),
  (?,'team',?, ?,3,5,'50 000 FCFA',NOW())`,
  [winterT, novaTeam, novaTeam, winterT, valkTeam, valkTeam, winterT, shadowTeam, shadowTeam]);

// Quelques inscriptions de démo sur le tournoi EA FC
const eafcT = tIds['champions-cup-ea-fc-26'];
const demoRegs = [
  [player1Id, 'Striker_237#991', '@striker237'],
  [novaId, 'NovaStrike', '@novastrike'],
  [valkId, 'ValkQueen', '@valkqueen'],
];
for (const [uid, tag, contact] of demoRegs) {
  await q(`INSERT IGNORE INTO registrations (tournament_id, user_id, kind, player_tag, contact)
           VALUES (?,?,'individual',?,?)`, [eafcT, uid, tag, contact]);
  const reg = await one('SELECT id FROM registrations WHERE tournament_id=? AND user_id=?', [eafcT, uid]);
  await q(`INSERT IGNORE INTO player_passes (code, registration_id, user_id, tournament_id)
           VALUES (?,?,?,?)`, [`AH-${Math.random().toString(36).slice(2,8).toUpperCase()}`, reg.id, uid, eafcT]);
}

await conn.end();
console.log('Seed terminé.');
console.log(`Mot de passe des comptes de démo : ${DEV_PASSWORD}`);
