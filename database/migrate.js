#!/usr/bin/env node
// Exécute les migrations SQL dans database/migrations par ordre alphabétique.
// Usage : node database/migrate.js [--down [n]]
//   --down [n]  annule les n dernières migrations appliquées (défaut : 1)
//               via database/migrations/down/<même nom>.sql
import 'dotenv/config';
import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, 'migrations');
const DOWN_DIR = path.join(MIGRATIONS_DIR, 'down');

const args = process.argv.slice(2);
const downIdx = args.indexOf('--down');
const rollbackCount = downIdx === -1 ? 0
  : Math.max(1, Number(args[downIdx + 1]) || 1);

const conn = await mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'arena',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'arena_hub',
  multipleStatements: true,
});

await conn.query(`
  CREATE TABLE IF NOT EXISTS schema_migrations (
    id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    filename   VARCHAR(190) NOT NULL UNIQUE,
    checksum   CHAR(64) NOT NULL,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB
`);

if (downIdx !== -1) {
  const [applied] = await conn.query(
    'SELECT filename FROM schema_migrations ORDER BY id DESC LIMIT ?', [rollbackCount]);
  if (!applied.length) { console.log('Aucune migration à annuler.'); await conn.end(); process.exit(0); }
  for (const { filename } of applied) {
    const downFile = path.join(DOWN_DIR, filename);
    let sql;
    try { sql = await readFile(downFile, 'utf8'); }
    catch { console.error(`✗ ${filename} : aucun fichier down (${filename} dans migrations/down/)`); await conn.end(); process.exit(1); }
    console.log(`↩ ${filename} …`);
    await conn.query(sql);
    await conn.query('DELETE FROM schema_migrations WHERE filename = ?', [filename]);
    console.log(`  ✓ ${filename} annulée`);
  }
  await conn.end();
  console.log('Rollback terminé.');
  process.exit(0);
}

const [applied] = await conn.query('SELECT filename FROM schema_migrations');
const appliedSet = new Set(applied.map((r) => r.filename));

const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();

for (const file of files) {
  if (appliedSet.has(file)) {
    console.log(`↷ ${file} (déjà appliquée)`);
    continue;
  }
  const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
  const checksum = createHash('sha256').update(sql).digest('hex');
  console.log(`→ ${file} …`);
  await conn.query(sql);
  await conn.query('INSERT INTO schema_migrations (filename, checksum) VALUES (?, ?)', [file, checksum]);
  console.log(`  ✓ ${file}`);
}

await conn.end();
console.log('Migrations terminées.');
