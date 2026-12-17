// ── Moteur de tableau (single elimination) — pur, sans DB ──────────
// Entrée : une liste de participants (opaque, référencés par index).
// Sortie : structure de matchs où chaque côté est soit un participant,
// soit la référence à un match antérieur, soit 'empty' (BYE).

export type SeedingMethod = 'standard' | 'random' | 'snake';

export interface BracketSide {
  type: 'participant' | 'match' | 'empty';
  /** index dans le tableau `participants` d'entrée (type=participant) */
  participantIndex?: number;
  /** id du match source (type=match) */
  matchId?: string;
}

export interface BracketMatch {
  id: string;          // ex: "r1m0"
  round: number;       // 1 = premier tour
  position: number;    // index dans son tour
  a: BracketSide;
  b: BracketSide;
  /** BYE statique (premier tour) : côté automatiquement vainqueur */
  bye?: 'a' | 'b' | null;
}

export interface Bracket {
  size: number;               // taille du tableau (puissance de 2)
  participantCount: number;
  rounds: number;
  byes: number;               // cases vides au premier tour
  matches: BracketMatch[];    // ordre : tour par tour
}

const EMPTY: BracketSide = { type: 'empty' };
const participant = (index: number): BracketSide => ({ type: 'participant', participantIndex: index });
const matchRef = (matchId: string): BracketSide => ({ type: 'match', matchId });

function nextPow2(n: number): number {
  let s = 1;
  while (s < n) s *= 2;
  return s;
}

/**
 * Ordre de seeding standard : récursive interleave.
 * order(2)=[1,2] ; order(S) = entrelacement de order(S/2) et son miroir.
 * Résultat pour S=8 : [1,8,4,5,3,6,2,7] → paires (1,8),(4,5),(3,6),(2,7).
 */
function standardOrder(size: number): number[] {
  if (size === 2) return [1, 2];
  const half = size / 2;
  const h = standardOrder(half);
  const out: number[] = [];
  for (let i = 0; i < half; i++) {
    out.push(h[i]);
    out.push(size + 1 - h[i]);
  }
  return out;
}

/**
 * Snake : les seeds sont distribués en serpentin sur les "cellules"
 * (paire, côté). Évite les rencontresprécoces entre têtes de série
 * tout en restant différent du standard.
 */
function snakeOrder(size: number): number[] {
  const pairs = size / 2;
  // ordre de visite des cellules : (paire i, côté A) puis (paire P-1-i, côté B)
  const cells: { pair: number; side: 0 | 1 }[] = [];
  for (let i = 0; i < pairs; i++) {
    cells.push({ pair: i, side: 0 });
    cells.push({ pair: pairs - 1 - i, side: 1 });
  }
  const arrangement = new Array<number>(size).fill(0);
  cells.forEach((c, seedIdx) => {
    arrangement[c.pair * 2 + c.side] = seedIdx + 1; // seed = position dans cells + 1
  });
  return arrangement;
}

/**
 * Génère un tableau single-elimination.
 * @param participantCount nombre de participants (ordre = seeding pour 'standard')
 * @param method 'standard' | 'snake' | 'random' (random : shuffle déterministe? non — Math.random)
 * @param seed optionnel pour rendre 'random' reproductible (mulberry32)
 */
export function generateBracket(
  participantCount: number,
  method: SeedingMethod = 'standard',
  seed?: number,
): Bracket {
  if (participantCount <= 0) {
    return { size: 0, participantCount: 0, rounds: 0, byes: 0, matches: [] };
  }

  const size = Math.max(2, nextPow2(participantCount));
  const rounds = Math.log2(size);

  // arrangement[slot] = seed number (1..size) ; les seeds > participantCount sont des BYE
  const arrangement = method === 'snake' ? snakeOrder(size) : standardOrder(size);

  // seed → participantIndex. Standard/snake : seed s → participants[s-1].
  // Random : seeds 1..n mélangés (seed reproductible via `seed`).
  let indexForSeed: (seed: number) => number | null;
  if (method === 'random') {
    const rng = mulberry32(seed ?? Date.now());
    const perm = Array.from({ length: participantCount }, (_, i) => i);
    for (let i = perm.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }
    indexForSeed = (s) => (s <= participantCount ? perm[s - 1] : null);
  } else {
    indexForSeed = (s) => (s <= participantCount ? s - 1 : null);
  }

  const matches: BracketMatch[] = [];
  const round1: BracketMatch[] = [];

  for (let i = 0; i < size / 2; i++) {
    const idxA = indexForSeed(arrangement[2 * i]);
    const idxB = indexForSeed(arrangement[2 * i + 1]);
    const side = (idx: number | null): BracketSide => (idx === null ? EMPTY : participant(idx));
    const a = side(idxA);
    const b = side(idxB);
    const m: BracketMatch = {
      id: `r1m${i}`, round: 1, position: i, a, b,
      bye: a.type === 'empty' ? 'b' : b.type === 'empty' ? 'a' : null,
    };
    round1.push(m);
    matches.push(m);
  }

  // Tours suivants : appariement des gagnants deux par deux
  let prev = round1;
  for (let r = 2; r <= rounds; r++) {
    const cur: BracketMatch[] = [];
    for (let i = 0; i < prev.length / 2; i++) {
      const m: BracketMatch = {
        id: `r${r}m${i}`, round: r, position: i,
        a: matchRef(prev[2 * i].id),
        b: matchRef(prev[2 * i + 1].id),
        bye: null,
      };
      cur.push(m);
      matches.push(m);
    }
    prev = cur;
  }

  const byes = arrangement.filter((s) => s > participantCount).length;
  return { size, participantCount, rounds, byes, matches };
}

/** RNG déterministe (mulberry32) pour les tests. */
function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Résout le vainqueur d'un match BYE du premier tour (practice/preview). */
export function byeWinner(match: BracketMatch): BracketSide | null {
  if (match.bye === 'a') return match.a;
  if (match.bye === 'b') return match.b;
  return null;
}
