# Moteur de tournoi — T2 à T6

Complète `t1-participant-verification.md`. Couvre le bracket, le workflow des
matchs et les notifications automatiques.

## T2 — Algorithme de bracket

`backend/src/modules/brackets/bracket.ts` — module pur, sans DB.

- `generateBracket(count, method, seed)` → `{ size, rounds, matches }`.
- Élimination simple ; taille = prochaine puissance de 2 (min 2).
- Seeds > `count` → `BYE` (pas de participant, source NULL).
- Seedings : `standard` (interleave récursif), `snake`, `random`
  (mulberry32 — reproductible pour un même `seed`).
- BYE flaggé `bye: 'a' | 'b'` sur les matchs R1 uniquement.

## T3 — Bracket persisté

Tables : `tournament_brackets` (statut `draft|confirmed|superseded`,
`payload` JSON, `version`), colonnes `matches.bracket_id`,
`source_a_match_id`, `source_b_match_id`.

Endpoints (organisateur/admin) :

- `POST /tournaments/:id/bracket/preview` — aperçu sans persistance.
- `POST /tournaments/:id/bracket/generate` — draft idempotent
  (`reused: true` si un draft existe ; `version` incrémentée sinon).
- `POST /tournaments/:id/bracket/confirm` — transactionnel : matérialise
  les matchs, ancien confirmed → `superseded`, draft → `confirmed`,
  tournoi → `bracket_generated`. Notifie les participants post-commit.
- `GET /tournaments/:id/bracket` — public si confirmed, sinon organisateur.

Règle BYE : un match R1 avec `bye` a exactement 1 participant et sources
NULL. Les matchs d' rounds ultérieurs à 1 participant ne sont PAS des BYEs.

## T4 — Workflow des matchs

Table `match_disputes` ; colonnes `matches.validated_at/validated_by`.

- `POST /matches/:id/result` — scores + vainqueur ; match doit être
  `scheduled|live`, tournoi `in_progress` (T7 : statut revérifié sous
  `FOR UPDATE`).
- `advanceWinner` / `revertAdvancement` — propagation via
  `source_a_match_id` / `source_b_match_id` (upsert `ON DUPLICATE KEY`).
- `ensureBracketProgress` — idempotent, appelé en lecture
  (`listMatches`, `getBracket`) et après résultats :
  - auto-résout les BYEs (le participant R1 avance sans match joué) ;
  - annule (`void`) les matchs sans source et sans participant ;
  - recalcule les rankings ;
  - si plus aucun match `scheduled|live` → tournoi `completed`, champion
    = vainqueur du match au round max, notifications + emails.
- `POST /matches/:id/walkover` — `{ winnerSide: 'a'|'b' }`, statut
  `walkover`, scores effacés.
- `POST /matches/:id/validate` — validation officielle du résultat.
- `POST /matches/:id/dispute` — participants uniquement, match
  `completed|walkover`, un litige ouvert max, notifie l'organisateur.
- `POST /matches/disputes/:disputeId/resolve` — `uphold` garde le
  résultat ; `overturn` → match `scheduled`, scores effacés, avancement
  annulé, tournoi repasse `in_progress` si besoin.
- `recomputeRankings` compte `completed` + `walkover`.
- `walkover` non supprimable via DELETE /matches.

## T5 — Vues joueur

- `GET /matches/me` — matchs de l'utilisateur connecté (public : `{}` si
  anonyme → liste vide) avec adversaire et score.
- `GET /tournaments/:id/bracket` public pour les brackets confirmés.
- Frontend : onglet "Matchs" du dashboard joueur, onglet "Tableau" public
  sur TournamentDetail.

## T6 — Notifications et emails

- `notifyUser` → table `notifications` (in-app, in-transaction OK).
- `enqueueEmail` → `notification_jobs` (outbox, worker in-process,
  5 retries backoff) — jamais dans une transaction.
- Déclencheurs :
  - `transitionStatus` : cancel → organisateur ; `bracket_generated`,
    `in_progress`, `completed`, `cancelled` → participants + emails.
  - `confirmBracket` : notification participants (bypass transitionStatus).
  - `submitResult` → `match.result` ; `submitWalkover` → `match.walkover` ;
    `submitDispute` → `match.dispute` (organisateur) ;
    `resolveDispute` → `match.dispute.resolved` (auteur du litige).
  - Auto-complétion : champion notifié + email `tournament.completed`.
- `RankingsBlock` (TournamentDetail) : classements live quand pas de
  résultats officiels et statut `in_progress|completed`.

## Intégrité / sécurité (T7)

- `submitResult` refuse tout statut hors `scheduled|live` (avant ET sous
  lock `FOR UPDATE`) — pas de double résultat.
- `GET /player-passes/verify` : rate limit 20/min (anti-énumération).
- Rate limit global 300/min + limiter auth 30/min (existant).

## Tests

`backend/tests/` : `bracket.test.ts` (10 purs), `t1.test.ts`,
`t3.test.ts`, `t4.test.ts`, `t5.test.ts`, `t6.test.ts` — 55 tests au total
sur `arena_hub_test`.
