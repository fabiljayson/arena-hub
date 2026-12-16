// Vérifie la cohérence assets de jeux :
//  - chaque slug du seed a un dossier + cover/banner/thumb
//  - gameAssets.ts référence uniquement des fichiers existants
//  - le manifeste couvre tous les slugs
// Usage : node scripts/verify-game-assets.mjs
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'public');
const gamesDir = join(publicDir, 'assets/games');

const SEED_GAMES = [
  'ea-sports-fc-26', 'pubg-mobile', 'cod-mobile', 'tekken-8',
  'valorant', 'league-of-legends', 'rocket-league', 'efootball',
];

let fail = 0;
const err = (m) => { console.error('FAIL:', m); fail++; };
const ok = (m) => console.log(' ok :', m);

// 1. seed ↔ manifest ↔ disque
const manifest = JSON.parse(readFileSync(join(gamesDir, 'assets-manifest.json'), 'utf8'));
const manifestSlugs = new Set(manifest.games.map((g) => g.slug));
for (const slug of SEED_GAMES) {
  if (!manifestSlugs.has(slug)) err(`slug seed "${slug}" absent du manifeste`);
  for (const v of ['cover', 'banner', 'thumb']) {
    const p = join(gamesDir, slug, `${v}.webp`);
    if (!existsSync(p)) err(`fichier manquant: ${slug}/${v}.webp`);
  }
}
for (const slug of manifestSlugs) {
  if (!SEED_GAMES.includes(slug)) err(`slug manifeste inconnu du seed: ${slug}`);
}
ok(`${SEED_GAMES.length} jeux vérifiés (seed = manifeste = disque)`);

// 2. gameAssets.ts ne référence que des chemins existants
const src = readFileSync(join(root, 'src/lib/gameAssets.tsx'), 'utf8');
const refs = [...src.matchAll(/`\$\{BASE\}\/([a-z0-9-]+)\/(cover|banner|thumb)\.webp`/g)];
if (refs.length === 0) err('aucune référence d\'asset trouvée dans gameAssets.tsx');
for (const [, slug, variant] of refs) {
  const p = join(gamesDir, slug, `${variant}.webp`);
  if (!existsSync(p)) err(`gameAssets.tsx référence un fichier absent: ${slug}/${variant}.webp`);
}
ok(`${refs.length} chemins vérifiés dans gameAssets.tsx`);

// 3. fallback présent
if (!existsSync(join(gamesDir, '_fallback.webp'))) err('fallback _fallback.webp manquant');

if (fail > 0) { console.error(`\n${fail} erreur(s)`); process.exit(1); }
console.log('\nTous les assets de jeux sont cohérents.');
