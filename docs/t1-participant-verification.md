# T1 — Vérification des participants & cycle de vie étendu

Migration : `database/migrations/008_t1_participant_verification.sql`
(rollback : `database/migrations/down/008_t1_participant_verification.sql`,
`npm run db:rollback`).

## Tables / colonnes

### `tournaments`
- `status` étendu : `draft, published, registration_open, awaiting_review,
  registration_closed, participants_verified, ready_for_bracket,
  bracket_generated, check_in, in_progress, completed, archived, cancelled`
- `cancelled_reason`, `cancelled_at`, `cancelled_by`
- `registration_approval_required` (bool) — inscriptions en `pending` jusqu'à approbation
- `check_in_required`, `check_in_opens_at`, `check_in_closes_at`
- `capacity_reached_at`

### `registrations`
- `status` : `pending, confirmed, checked_in, waitlisted, cancelled, rejected, disqualified`
  (`registered` legacy → migré vers `confirmed`)
- `rejection_reason`, `status_changed_at`, `status_changed_by`
- index `idx_reg_t_status (tournament_id, status, user_id)`
- Les statuts occupant une place : `pending, confirmed, checked_in`

### `notification_jobs` (outbox)
- `user_id, kind, payload (JSON), attempts, next_attempt_at, status
  (pending|done|failed), last_error`
- Worker in-process `startNotificationWorker()` (backend/src/services/jobQueue.service.ts),
  polling 15 s, 5 tentatives max, backoff exponentiel. Emails via `enqueueEmail()`.
  Ne jamais enqueue dans une transaction — toujours après commit.

## Endpoints

| Méthode | Chemin | Accès |
|---|---|---|
| POST | `/tournaments/:id/close-registration` | organisateur/admin |
| GET | `/tournaments/:id/participants?q&status&page&limit` | organisateur/admin |
| GET | `/tournaments/:id/participants/export` | organisateur/admin → CSV |
| POST | `/tournaments/:id/check-in` | organisateur/admin — lot `{registrationIds, method}` |
| PATCH | `/registrations/:id/status` (alias `/organizer/registrations/:id/status`) | organisateur/admin — `{status, reason?}` |

## Règles métier

- **Capacité** : quand la dernière place est prise, le tournoi passe
  `registration_open → awaiting_review` dans la même transaction ; la
  notification organisateur (`tournament.capacity_reached`) est émise après
  commit. Toute inscription suivante → `409 TOURNAMENT_FULL`.
- **Approval** : `registration_approval_required=1` → nouvelle inscription en
  `pending`, Player Pass invalide tant que non `confirmed`.
- **Pass valide** uniquement pour `confirmed` / `checked_in`.
- **Rejet / disqualification** : `reason` obligatoire (400 sinon), motif stocké
  dans `rejection_reason`, pass révoqué, joueur notifié + email en file.
- **Check-in** : statuts tournoi `check_in` / `in_progress` + fenêtre
  `check_in_opens_at/closes_at` si configurée ; unitaire ou en lot.
- **Éligibilité équipes** : roster actif ≥ `team_size`, capitaine uniquement,
  un joueur ne peut appartenir qu'à une seule équipe inscrite par tournoi
  (détecté via `team_members` partagés).
- **Cycle de vie** : voir `ALLOWED_TRANSITIONS` dans
  `backend/src/modules/tournaments/tournaments.service.ts`. `cancelled`
  exige `reason` et notifie les participants.
- **Notifications** : `registration.pending|confirmed|cancelled|rejected|
  disqualified|waitlisted`, `checkin.confirmed`, `tournament.capacity_reached`,
  `tournament.registration_closed`.

---

# T3 — Bracket : preview, génération, confirmation, versioning

Migration : `database/migrations/009_t3_brackets.sql`
(rollback : `database/migrations/down/009_t3_brackets.sql`).

## Tables / colonnes

### `tournament_brackets`
- `tournament_id`, `version` (unique par tournoi), `status`
  (`draft` → `confirmed` → `superseded`), `seeding_method`
  (`standard|snake|random`), `participant_count`, `bracket_size`, `rounds`,
  `payload` JSON (structure complète avec participants résolus),
  `created_by`, `confirmed_at`.

### `matches` (colonnes ajoutées)
- `bracket_id` → `tournament_brackets.id`
- `source_a_match_id`, `source_b_match_id` → self-FK `matches.id`
  (alimentation depuis le tour précédent ; NULL pour le premier tour)

## Algorithme (`backend/src/modules/brackets/bracket.ts`, pur)

- `generateBracket(n, method)` → taille = prochaine puissance de 2, BYE
  automatiques pour les seeds > n, `bye` flag par match du tour 1.
- Seeds : `standard` (interleave récursif 1vN, 2vN-1…), `snake` (serpentin
  sur les cellules paire/côté), `random` (Fisher-Yates, seed reproductible).
- Structure : `matches[]` avec sides `participant|match|empty`.

## Endpoints

| Méthode | Chemin | Rôle |
|---|---|---|
| POST | `/tournaments/:id/bracket/preview` | aperçu sans persistance |
| POST | `/tournaments/:id/bracket/generate` | crée/réutilise le draft (idempotent) |
| POST | `/tournaments/:id/bracket/confirm` | matérialise les matchs + `bracket_generated` |
| GET | `/tournaments/:id/bracket` | dernier bracket + matchs (visu) |

## Règles

- Génération autorisée aux statuts `participants_verified`,
  `ready_for_bracket`, `bracket_generated` (re-génération = nouvelle version).
- Un seul `draft` actif : `generate` le renvoie tel quel (`reused: true`).
- `confirm` est transactionnel + `FOR UPDATE` sur le tournoi : supprime les
  matchs existants, insère round/position/label/sources, passe les anciens
  confirmed en `superseded`. Sans draft → 422.
- Participants = inscriptions `confirmed`/`checked_in`, seed = ordre
  d'inscription (`registered_at`).
- Matchs BYE matérialisés avec un seul participant (auto-avancée en T4).
- Labels de tours : Finale, Demi-finales, Quarts, Huitièmes, etc.
- Frontend : onglet « Tableau » dans TournamentManage (aperçu, draft,
  confirmation, régénération, `BracketBoard` par colonnes).

---

# Phase T4 — Workflow des matchs

## Tables / colonnes (migration 010)

### `match_disputes`
- `match_id`, `tournament_id`, `opened_by`, `reason` (5–500),
  `status` (`open|upheld|overturned`), `resolved_by/at`, `resolution_note`.

### `matches` (colonnes ajoutées)
- `validated_at`, `validated_by` — validation officielle du résultat.
- `status` enum étendu avec `disputed` (réservé ; les litiges ouverts sont
  suivis via `match_disputes`, le statut du match reste `completed`/`walkover`).

## Progression automatique (`ensureBracketProgress`)

Appelée avant chaque lecture de matchs (`GET /tournaments/:id/matches`,
`GET /tournaments/:id/bracket`) et après chaque résultat — idempotente :

- **BYE** : match bracket sans sources (`source_a/b_match_id IS NULL`) avec
  exactement 1 participant → `completed` automatiquement, son seul
  participant marqué `win`, vainqueur injecté dans le match en aval.
- Match bracket sans sources et 0 participant → `void`.
- Un match des tours suivants avec 1 participant et des sources non nulles
  n'est **pas** un BYE : il attend son second qualifié.

## Avancement

- `submitResult` et `submitWalkover` appellent `advanceWinner` dans la même
  transaction : le participant `result='win'` est inséré (ou mis à jour)
  dans `match_participants` du match dont `source_a/b_match_id` pointe sur
  le match courant, côté correspondant (a→1, b→2). `seed` propagé.
- `revertAdvancement` retire ce participant si le match aval est encore
  `scheduled` (annulation void, litige overturn).
- `recomputeRankings` compte `completed` + `walkover`.

## Endpoints

| Méthode | Chemin | Rôle |
|---|---|---|
| POST | `/matches/:id/walkover` | forfait, `{winnerSide: 1\|2}` (organisateur, check_in/in_progress) |
| POST | `/matches/:id/validate` | validation officielle (organisateur, match terminé) |
| POST | `/matches/:id/dispute` | ouvrir un litige (participant, match terminé, 1 max ouvert) |
| GET | `/matches/:id/disputes` | liste des litiges du match |
| POST | `/matches/disputes/:disputeId/resolve` | `{decision: uphold\|overturn, note?}` (organisateur) |

## Règles litiges

- `uphold` : résultat maintenu, dispute clos, notification au demandeur.
- `overturn` : match → `scheduled`, scores/résultats effacés,
  `validated_*` remis à NULL, avancement rétracté si le match aval n'a pas
  commencé, classement recalculé.
- BYE (1 participant) non contestable ; un seul litige `open` par match.
- Notifications : ouverture → organisateur, résolution → demandeur.
- `listMatches` expose `openDisputes` (compteur) et `validatedAt/By`.

## Frontend

- MatchesPanel : bouton « Forfait » (choix du côté), « Valider »,
  badge litiges + panneau `MatchDisputes` (résolution avec note),
  badge « validé », statuts match (Programmé/En direct/Forfait/Annulé).

---

# Phase T5 — Vue joueur

## Endpoint

| Méthode | Chemin | Rôle |
|---|---|---|
| GET | `/matches/me` | matchs du participant courant (direct ou via équipe) : tournoi, tour, adversaire (nom/tag/score/résultat), mon score/résultat, `openDisputes`, `validatedAt` |

- Appelle `ensureBracketProgress` sur chaque tournoi concerné avant lecture.
- `GET /tournaments/:id/bracket` est désormais **public** pour les brackets
  `confirmed`/`superseded` (`optionalAuth`) ; un `draft` retourne 403 sauf
  pour l'organisateur/admin.

## Frontend

- `PlayerDashboard` : nouvel onglet « Matchs » (premier) — groupes
  « À venir » / « Résultats », adversaire, score, badges litige/statut,
  bouton « Contester ce résultat » (formulaire motif → `POST /matches/:id/dispute`).
- `TournamentDetail` : onglet « Tableau » affichant le `BracketBoard`
  public dès que le bracket est confirmé.

---

# Phase T6 — Fin de tournoi, standings, notifications email

## Auto-complétion

`ensureBracketProgress` (déjà appelé avant chaque lecture de matchs et après
chaque résultat/walkover) détecte : tournoi `in_progress` + au moins un match
bracket + aucun match `scheduled`/`live` → `UPDATE tournaments SET
status='completed'` dans la même transaction, puis :

- notification `tournament.completed` (avec nom du champion = vainqueur du
  dernier tour) à tous les inscrits `pending`/`confirmed`/`checked_in`
  (user_id capitaine pour les équipes) + organisateur ;
- emails via `notification_jobs` **post-commit** (`enqueueEmail`).

Un litige `overturn` sur un match rouvert repasse le tournoi
`completed` → `in_progress`.

## Emails (outbox `notification_jobs`)

Branchés sur : transitions `bracket_generated`/`in_progress`/`completed`/
`cancelled` (participants + organisateur), `bracket.confirm` (participants),
`match.result`, `match.walkover`, `match.dispute` (→ organisateur),
`match.dispute.resolved` (→ demandeur), inscriptions (déjà en place :
pending/approved/rejected). Tous les emails passent par
`enqueueEmail(userId, kind, {subject, text})` — jamais dans une transaction.

## Standings

- `GET /tournaments/:id/rankings` (existant) = pointsV/D depuis les matchs
  `completed`/`walkover` — affiché dans MatchesPanel et désormais dans
  TournamentDetail > Résultats (fallback quand aucun podium officiel).
- Podium officiel : `PUT /tournaments/:id/results` (existant).
