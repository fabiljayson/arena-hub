# ARENA HUB

Plateforme de gestion de tournois et compétitions esportives — vitrine publique, inscriptions, Player Pass, gestion organisateur et administration.

> **Statut :** en développement (Phase 0 — fondations). Le prototype statique d'origine est conservé dans [`legacy/`](legacy/) comme référence de design et de fonctionnalité.

## Stack

| Couche | Technologies |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router, Lucide |
| Backend | Node.js, Express, TypeScript, JWT, bcryptjs, Zod |
| Base de données | MySQL 8+ (`mysql2`, migrations SQL + seed) |
| Infra | Docker Compose (app + MySQL + nginx), CI GitHub Actions |

## Structure

```
arena-hub/
├── frontend/          Application React (Vite + TS + Tailwind)
├── backend/           API REST Express (TypeScript)
├── database/          migrations/ + seeds/ (SQL)
├── docker/            Dockerfiles + nginx.conf + certificats dev
├── docs/              Documentation (OpenAPI, guides)
├── legacy/            Prototype HTML/CSS d'origine (référence)
├── docker-compose.yml
└── .env.example
```

## Démarrage (développement)

Prérequis : Node.js 22+, Docker.

```bash
cp .env.example .env          # ajuster les secrets
npm install                   # installe frontend + backend (workspaces)
npm run docker:up             # MySQL 8 + services (optionnel en dev local)
npm run db:migrate && npm run db:seed
npm run dev                   # backend :4000 + frontend :5173
```

- Frontend : http://localhost:5173 (proxy `/api` → `:4000`)
- API : http://localhost:4000/api/v1/health
- Docker complet (nginx + TLS auto-signé) : https://localhost

## Variables d'environnement

Voir [`.env.example`](.env.example). Points clés :

- `JWT_SECRET` — à remplacer obligatoirement en production.
- `EMAIL_PROVIDER=log` — les liens de vérification / reset sont écrits dans les logs console du backend en dev. Configurer `SMTP_*` pour un vrai envoi.
- `DB_*` — connexion MySQL.

## Base de données

- Migrations SQL ordonnées dans `database/migrations/`, exécutées par `database/migrate.js`.
- Données de démonstration (les 4 concours du prototype + utilisateurs) via `database/seed.js`.
- Schéma : utilisateurs/rôles, tournois (cycle de vie complet), inscriptions transactionnelles, Player Pass, équipes, matchs/résultats/classements, notifications, candidatures organisateur, signalements, audit logs, documents légaux (EN/FR) et acceptations.

## API

REST versionnée sous `/api/v1` — auth, users, games, platforms, tournaments, registrations, player-passes, teams, matches, results, rankings, notifications, organizer, admin. Documentation OpenAPI : `docs/openapi.yaml` (servie à `/api/docs` en phase ultérieure).

## Tests

```bash
npm test          # backend (Vitest + Supertest)
npm run build     # build backend (tsc) + frontend (vite)
```

Couverture cible : authentification, autorisation, inscriptions (doublons, capacité, concurrence), cycle de vie des tournois, Player Pass.

## Sécurité

Helmet, CORS restreint, rate limiting, JWT + bcrypt, validation Zod côté serveur, requêtes paramétrées, uploads validés, journal d'audit admin. Voir `docs/` pour le détail.

## Licence

Propriétaire — tous droits réservés.
