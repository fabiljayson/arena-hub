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
