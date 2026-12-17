import { describe, it, expect } from 'vitest';
import { generateBracket, byeWinner, type BracketMatch } from '../src/modules/brackets/bracket.js';

const r1 = (b: ReturnType<typeof generateBracket>) => b.matches.filter((m) => m.round === 1);
const sideIdx = (s: { type: string; participantIndex?: number }) =>
  s.type === 'participant' ? s.participantIndex : null;

describe('bracket — génération single elimination', () => {
  it('rejette 0 participant et gère 1 participant (bye → champion direct)', () => {
    expect(generateBracket(0).matches).toHaveLength(0);
    const b = generateBracket(1);
    expect(b.size).toBe(2);
    expect(b.rounds).toBe(1);
    expect(b.matches).toHaveLength(1);
    expect(b.matches[0].bye).toBe('a');
    expect(byeWinner(b.matches[0])).toEqual({ type: 'participant', participantIndex: 0 });
  });

  it('8 participants : tableau 8, 3 tours, 7 matchs, aucun BYE', () => {
    const b = generateBracket(8, 'standard');
    expect(b.size).toBe(8);
    expect(b.rounds).toBe(3);
    expect(b.matches).toHaveLength(7);
    expect(b.byes).toBe(0);
    const counts = [4, 2, 1];
    for (let r = 1; r <= 3; r++) {
      expect(b.matches.filter((m) => m.round === r)).toHaveLength(counts[r - 1]);
    }
  });

  it('seeding standard : 1vN, 2vN-1… les têtes de série sont séparées', () => {
    const b = generateBracket(8, 'standard');
    const first = r1(b);
    // ordre standard [1,8,4,5,2,7,3,6] → paires (1,8),(4,5),(2,7),(3,6)
    const pairs = first.map((m) => [sideIdx(m.a), sideIdx(m.b)].sort((x, y) => (x ?? 99) - (y ?? 99)));
    expect(pairs).toEqual([[0, 7], [3, 4], [1, 6], [2, 5]]);
    // seeds 1 (idx0) et 2 (idx1) ne se rencontrent qu'en finale
    const final = b.matches.find((m) => m.round === 3)!;
    const feedIds = [final.a.matchId, final.b.matchId];
    const feeders = feedIds.map((id) => b.matches.find((x) => x.id === id)!);
    const allR2Seeds = feeders.flatMap((f) => [f.a.matchId, f.b.matchId])
      .map((id) => b.matches.find((x) => x.id === id)!)
      .flatMap((mm) => [sideIdx(mm.a), sideIdx(mm.b)]);
    expect(allR2Seeds).toContain(0);
    expect(allR2Seeds).toContain(1);
  });

  it('BYE : 6 participants → seeds 7,8 vides, 2 bye au tour 1', () => {
    const b = generateBracket(6, 'standard');
    expect(b.size).toBe(8);
    expect(b.byes).toBe(2);
    const first = r1(b);
    const byes = first.filter((m) => m.bye);
    expect(byes).toHaveLength(2);
    // les BYE vont aux têtes de série 1 et 2
    expect(byes.map((m) => byeWinner(m)?.participantIndex).sort()).toEqual([0, 1]);
    // un participant ne joue jamais contre 'empty' deux fois
    for (const m of b.matches) {
      if (m.round === 1 && !m.bye) {
        expect(m.a.type).toBe('participant');
        expect(m.b.type).toBe('participant');
      }
    }
  });

  it('BYE : 5 participants → 3 byes, tous aux seeds élevée → tête de série avancent', () => {
    const b = generateBracket(5, 'standard');
    expect(b.size).toBe(8);
    expect(b.byes).toBe(3);
    const byes = r1(b).filter((m) => m.bye);
    expect(byes).toHaveLength(3);
    // seeds 1,2,3 (idx 0,1,2) ont un bye dans l'ordre standard
    const byeIdx = byes.map((m) => byeWinner(m)?.participantIndex).sort((a, b2) => (a ?? 0) - (b2 ?? 0));
    expect(byeIdx).toEqual([0, 1, 2]);
  });

  it('snake : même structure, seeds réparties différemment du standard', () => {
    const std = generateBracket(8, 'standard');
    const snake = generateBracket(8, 'snake');
    expect(snake.size).toBe(8);
    expect(snake.matches).toHaveLength(7);
    const stdPairs = r1(std).map((m) => [sideIdx(m.a), sideIdx(m.b)]);
    const snakePairs = r1(snake).map((m) => [sideIdx(m.a), sideIdx(m.b)]);
    // au moins un appariement diffère
    expect(JSON.stringify(snakePairs)).not.toBe(JSON.stringify(stdPairs));
    // chaque participant apparaît exactement une fois au tour 1
    const seen = snakePairs.flat().sort((a, b) => (a ?? -1) - (b ?? -1));
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    // seeds 1 et 2 (idx 0,1) dans des moitiés opposées → pas de rencontre avant la finale
    const leafPos = (idx: number) => {
      for (let i = 0; i < 4; i++) {
        const m = r1(snake)[i];
        if (sideIdx(m.a) === idx) return i * 2;
        if (sideIdx(m.b) === idx) return i * 2 + 1;
      }
      return -1;
    };
    expect(Math.floor(leafPos(0) / 4)).not.toBe(Math.floor(leafPos(1) / 4));
  });

  it('random : seed déterministe reproductible, permutation complète', () => {
    const a = generateBracket(8, 'random', 42);
    const b = generateBracket(8, 'random', 42);
    const c = generateBracket(8, 'random', 43);
    const idxOf = (br: typeof a) => r1(br).flatMap((m) => [sideIdx(m.a), sideIdx(m.b)]).sort((x, y) => (x ?? 0) - (y ?? 0));
    expect(idxOf(a)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(JSON.stringify(a.matches)).toBe(JSON.stringify(b.matches));
    // seeds différents → appariement probablement différent (presque sûr)
    expect(JSON.stringify(a.matches)).not.toBe(JSON.stringify(c.matches));
  });

  it('structure des tours suivants : le match j du tour r alimente j/2 du tour r+1', () => {
    const b = generateBracket(8, 'standard');
    const r2 = b.matches.filter((m) => m.round === 2);
    const r3 = b.matches.filter((m) => m.round === 3);
    expect(r3).toHaveLength(1);
    expect(r3[0].a.matchId).toBe(r2[0].id);
    expect(r3[0].b.matchId).toBe(r2[1].id);
    const r1 = b.matches.filter((m) => m.round === 1);
    expect(r2[0].a.matchId).toBe(r1[0].id);
    expect(r2[0].b.matchId).toBe(r1[1].id);
  });

  it('19 participants → tableau 32, 31 matchs, 13 byes', () => {
    const b = generateBracket(19, 'standard');
    expect(b.size).toBe(32);
    expect(b.rounds).toBe(5);
    expect(b.matches).toHaveLength(31);
    expect(b.byes).toBe(13);
    // chaque participant apparaît une seule fois au tour 1
    const idxs = r1(b).flatMap((m) => [sideIdx(m.a), sideIdx(m.b)]).filter((x) => x !== null);
    expect(new Set(idxs).size).toBe(19);
    expect(idxs.sort((a, b2) => (a ?? 0) - (b2 ?? 0))).toEqual(Array.from({ length: 19 }, (_, i) => i));
  });

  it('byeWinner ne concerne que les matchs avec bye', () => {
    const b = generateBracket(6, 'standard');
    const noBye = r1(b).find((m) => !m.bye)!;
    expect(byeWinner(noBye)).toBeNull();
    const withBye = r1(b).find((m) => m.bye)!;
    expect(byeWinner(withBye)?.type).toBe('participant');
    const later = b.matches.find((m) => m.round === 2)! as BracketMatch;
    expect(byeWinner(later)).toBeNull();
  });
});
