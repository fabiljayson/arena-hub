# AGENTS.md

## Project

Arena Hub — plateforme de tournois esport. Monorepo :

- `frontend/` — React 18 + TypeScript + Vite + Tailwind + React Router + Lucide.
- `backend/` — Express + TypeScript + Zod + mysql2/promise + JWT.
- `database/` — migrations SQL numérotées + runner.

Site language: fr (UI et messages d'erreur en français).

## Commands

```bash
npm run build -w backend     # tsc backend
npm run build -w frontend    # tsc + vite build
npm run test -w backend      # vitest + supertest sur arena_hub_test
npm run db:migrate           # alias node database/migrate.js
npm run db:rollback          # rollback via database/migrations/down/
node database/migrate.js     # applique les migrations en attente
DB_NAME=arena_hub_test node database/migrate.js   # idem sur la base de test
```

`node_modules` est un symlink vers `~/Projects/CineHD-main/node_modules` —
ne pas lancer `npm install`.

## Conventions

- Backend : modules par domaine dans `backend/src/modules/<domaine>/`
  (`*.routes.ts`, `*.service.ts`, `*.validators.ts` Zod), pool mysql2
  (`query`/`queryOne`/`transaction`/`txQuery`), erreurs via
  `utils/httpError.ts` (`notFound`, `unprocessable`, `forbidden`…).
- MySQL retourne `version`/`id` en string → caster avec `Number()`.
- Jamais d'email ni d'appel externe dans une transaction : utiliser
  `enqueueEmail` (outbox `notification_jobs`, worker in-process dans
  `services/jobQueue.service.ts`).
- Notifications in-app : `notifyUser` / insert direct `notifications`.
- Frontend : `api()` JSON (`lib/api.ts`), types dans `types/index.ts`,
  primitives dans `components/primitives.tsx`, badges dans `chrome.tsx`.
- Migrations : up dans `database/migrations/NNN_nom.sql`, rollback
  obligatoire dans `database/migrations/down/NNN_nom.sql`.

## Tests

- `backend/tests/*.test.ts` — Vitest + Supertest, base `arena_hub_test`
  (chargée via `tests/env.js`), `EMAIL_PROVIDER=log`.
- `tests/helpers.ts` : `registerUser`, `loginUser`, `createTournament`,
  `openRegistration`, `transition`, `getCatalogIds`, `bearer`, `api`.

## Moteur de tournoi (T1–T6)

- Cycle de vie : 13 statuts (`ALLOWED_TRANSITIONS` dans
  `tournaments.service.ts`), capacity auto-close → `awaiting_review`.
- Inscriptions : `pending/confirmed/checked_in/waitlisted/cancelled/
  rejected/disqualified`, approval par tournoi, Player Pass, check-in.
- Bracket : `modules/brackets/bracket.ts` (pur) + services ; preview,
  draft idempotent, confirm versionné (`tournament_brackets`),
  matérialisation dans `matches` + `match_participants`.
- Matchs : `matches.service.ts` — résultats, walkovers, litiges
  (`match_disputes`), validation, avancement auto (`advanceWinner`),
  BYE auto-résolus (`ensureBracketProgress`), auto-complétion du
  tournoi, rankings recalculés.
- Doc métier : `docs/t1-participant-verification.md` ; OpenAPI :
  `docs/openapi.yaml`.
