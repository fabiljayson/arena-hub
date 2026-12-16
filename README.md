# ARENA HUB

Plateforme de gestion de tournois et compétitions esportives — vitrine publique, inscriptions, Player Pass, gestion organisateur et administration.

> Le prototype statique d'origine est conservé dans [`legacy/`](legacy/) comme référence de design et de fonctionnalité.

## Stack

| Couche | Technologies |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router, Lucide |
| Backend | Node.js, Express, TypeScript, JWT, bcryptjs, Zod |
| Base de données | MySQL 8+ / MariaDB (`mysql2`, migrations SQL + seed) |
| Infra | Docker Compose (app + MySQL + nginx), CI GitHub Actions |

## Structure

```
arena-hub/
├── frontend/          Application React (Vite + TS + Tailwind)
│   └── src/pages/     Landing, catalogue, détail tournoi, auth, dashboards
├── backend/           API REST Express (TypeScript)
│   └── src/modules/   auth, users, legal, catalog, tournaments,
│                      registrations, player-passes, teams, matches,
│                      notifications, organizer, admin, reports
├── database/          migrations/ + seeds/ + migrate.js + seed.js
├── docs/openapi.yaml  Spécification OpenAPI de l'API
├── docker/            Dockerfiles + nginx.conf + certificats dev
├── legacy/            Prototype HTML/CSS d'origine (référence)
├── docker-compose.yml
└── .env.example
```

## Fonctionnalités (v1)

- **Public** : catalogue filtrable, page tournoi (règles, prix, horaires, places), pages légales FR/EN, FAQ, contact.
- **Joueur** : inscription avec Player Pass `AH-XXXXXX` vérifiable, gestion des inscriptions (annulation/réactivation), équipes (création, invitations, membership), notifications, profil.
- **Organisateur** : cycle de vie complet du tournoi (draft → archived), CRUD, inscriptions + check-in, gestion des matchs et scores, classements, publication des résultats officiels, candidatures au rôle.
- **Admin** : utilisateurs (suspendre/rôles), file de modération des tournois, revue des candidatures organisateur, signalements, journal d'audit, analytics.
- **Paiements** : schéma prêt (`entry_fee_cents`, `payments_required`, table `payments`) — les tournois payants renvoient 402 en attendant l'intégration.

## Démarrage (développement)

Prérequis : Node.js 22+, MySQL 8+ ou MariaDB.

```bash
cp .env.example .env          # ajuster les secrets (JWT_SECRET !) et DB_*
npm install                   # installe frontend + backend (workspaces)
npm run db:migrate && npm run db:seed
npm run dev                   # backend :4000 + frontend :5173
```

- Frontend : http://localhost:5173 (proxy `/api` → backend)
- API : http://localhost:4000/api/v1/health
- Docker complet (nginx + TLS auto-signé) : `npm run docker:up` → https://localhost

### Comptes de démonstration

Mot de passe : `ArenaHub!2026` — `admin@`, `organizer@`, `player@`, `nova@`, `valk@`, `shadow@arena-hub.local`.

## Tests

```bash
# Base de test dédiée (à créer une fois) :
#   mysql -u root -e "CREATE DATABASE arena_hub_test"
DB_NAME=arena_hub_test npm run db:migrate && DB_NAME=arena_hub_test npm run db:seed

npm test                   # Vitest + Supertest (25 tests : auth, inscriptions,
                           # capacité, doublons, Player Pass, équipes)
npm run build              # tsc backend + vite frontend
```

Les tests tournent **toujours** sur `arena_hub_test` (forcé dans `backend/tests/env.ts`) — jamais sur la base de dev.

## API

REST versionnée sous `/api/v1`. Réponses enveloppées : `{ data }` / `{ error: { code, message } }`.

Documentation complète : [`docs/openapi.yaml`](docs/openapi.yaml) (62 chemins).

Points clés :
- Auth : JWT Bearer (mémoire) + refresh token en cookie httpOnly avec rotation.
- Inscriptions : transaction `SELECT … FOR UPDATE`, `UNIQUE(tournament_id, user_id)` / `(tournament_id, team_id)`, réactivation des inscriptions annulées avec le même Player Pass.
- Cycle de vie tournoi : machine à états côté serveur, transitions invalides → 422.
- Tournois payants : 402 `PAYMENT_REQUIRED` tant que le paiement en ligne n'est pas intégré.

## Variables d'environnement

Voir [`.env.example`](.env.example). Points clés :

- `JWT_SECRET` — **à remplacer obligatoirement en production** (min. 16 caractères).
- `EMAIL_PROVIDER=log` — les liens de vérification / reset / invitation équipe sont écrits dans les logs console du backend en dev. Configurer `SMTP_*` pour un vrai envoi.
- `DB_*` — connexion MySQL (`DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`).
- `CORS_ORIGIN`, `FRONTEND_URL` — origines autorisées et base des liens email.

## Base de données

- 7 migrations SQL ordonnées dans `database/migrations/`, exécutées par `database/migrate.js` (checksum, idempotent).
- Données de démonstration via `database/seed.js` (rôles, catalogue, 4 tournois du prototype, utilisateurs, équipes).
- 30 tables : utilisateurs/rôles, tournois (cycle de vie complet), inscriptions transactionnelles, Player Pass, équipes/invitations, matchs/participants/résultats/classements, check-ins, notifications, candidatures organisateur, signalements, audit logs, documents légaux (EN/FR) + acceptations, paiements (futur).

## Sécurité

Helmet, CORS restreint, rate limiting global + renforcé sur `/auth/*`, JWT + bcrypt, validation Zod côté serveur sur toutes les entrées, requêtes SQL paramétrées, tokens opaçants stockés en sha256, refresh token en cookie httpOnly (path-scoped `/api/v1/auth`), cycle de vie et propriété vérifiés côté serveur, journal d'audit pour les actions sensibles.

## Licence

Propriétaire — tous droits réservés.
