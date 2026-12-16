// Chargé en premier par chaque fichier de test : charge le .env à la racine
// du monorepo (cwd = backend/), puis force la base de test.
import { config } from 'dotenv';
import { resolve } from 'node:path';

config({ path: resolve(process.cwd(), '../.env') });
config(); // .env local éventuel dans backend/

process.env.NODE_ENV = 'test';
process.env.DB_NAME = 'arena_hub_test';
process.env.EMAIL_PROVIDER = 'log';
