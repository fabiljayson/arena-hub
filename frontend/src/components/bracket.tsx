import type { ReactNode } from 'react';

// ── Visualisation de bracket (colonnes par tour) ────────────────────
export interface BracketSideView {
  text: string;
  sub?: string | null;
  seed?: number | null;
  winner?: boolean;
}

export interface BracketMatchView {
  id: string;
  round: number;
  position: number;
  label?: string | null;
  status?: string;
  a: BracketSideView | null;
  b: BracketSideView | null;
}

export interface BracketRoundGroup {
  round: number;
  label: string;
  matches: BracketMatchView[];
}

function Side({ side, align }: { side: BracketSideView | null; align: 'left' | 'right' }) {
  if (!side) {
    return <p className={`text-xs text-slate-600 ${align === 'right' ? 'text-right' : ''}`}>—</p>;
  }
  return (
    <div className={align === 'right' ? 'text-right' : ''}>
      <p className={`text-sm font-medium truncate ${side.winner ? 'text-emerald-300' : 'text-slate-200'}`}>
        {side.seed ? <span className="text-[10px] text-slate-500 mr-1">#{side.seed}</span> : null}
        {side.text}
      </p>
      {side.sub && <p className="text-[11px] text-slate-500 truncate">{side.sub}</p>}
    </div>
  );
}

export function BracketBoard({ groups, compact = false }: { groups: BracketRoundGroup[]; compact?: boolean }) {
  if (!groups.length) return null;
  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex gap-6 min-w-max items-stretch">
        {groups.map((g) => (
          <div key={g.round} className="flex flex-col">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2 text-center">
              {g.label}
            </p>
            <div className={`flex flex-col justify-around gap-3 ${compact ? 'min-w-40' : 'min-w-52'}`}>
              {g.matches.map((m) => (
                <div key={m.id}
                  className="rounded-lg border border-white/10 bg-arena-card/70 px-3 py-2.5 relative">
                  {g.round < groups[groups.length - 1].round && (
                    <span className="absolute -right-3 top-1/2 -translate-y-1/2 text-slate-600 text-xs">›</span>
                  )}
                  <Side side={m.a} align="left" />
                  <div className="my-1 flex items-center gap-2">
                    <span className="h-px flex-1 bg-white/10" />
                    <span className="text-[10px] font-bold text-slate-600">VS</span>
                    <span className="h-px flex-1 bg-white/10" />
                  </div>
                  <Side side={m.b} align="right" />
                  {m.status && m.status !== 'scheduled' && (
                    <p className="mt-1 text-[10px] text-slate-500 text-center">{m.status}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Helpers de résolution pour les deux sources de données ──────────

export interface PreviewPayloadMatch {
  id: string; round: number; position: number;
  a: { type: string; participant?: { label: string; sublabel?: string | null; seed: number } | null; matchId?: string };
  b: { type: string; participant?: { label: string; sublabel?: string | null; seed: number } | null; matchId?: string };
  bye: 'a' | 'b' | null;
}

export interface PreviewPayload {
  size: number; rounds: number; byes: number;
  matches: PreviewPayloadMatch[];
}

export function payloadToGroups(payload: PreviewPayload, roundNames: string[]): BracketRoundGroup[] {
  const byId = new Map(payload.matches.map((m) => [m.id, m]));
  const roundName = (r: number) => roundNames[r - 1] ?? `Tour ${r}`;
  const sideView = (s: PreviewPayloadMatch['a']): BracketSideView | null => {
    if (s.type === 'participant' && s.participant) {
      return { text: s.participant.label, sub: s.participant.sublabel, seed: s.participant.seed };
    }
    if (s.type === 'match' && s.matchId) {
      const src = byId.get(s.matchId);
      return {
        text: src ? `Vainqueur ${roundName(src.round)} ${src.position + 1}` : 'À déterminer',
        sub: src ? roundName(src.round) : null,
      };
    }
    return null;
  };
  const rounds = Array.from(new Set(payload.matches.map((m) => m.round))).sort((a, b) => a - b);
  return rounds.map((r) => ({
    round: r,
    label: roundName(r),
    matches: payload.matches.filter((m) => m.round === r)
      .sort((a, b) => a.position - b.position)
      .map((m) => ({
        id: m.id, round: m.round, position: m.position,
        label: roundName(r),
        a: sideView(m.a), b: sideView(m.b),
      })),
  }));
}

export interface ApiBracketMatch {
  id: number; round_number: number; position: number; label: string | null; status: string;
  source_a_match_id: number | null; source_b_match_id: number | null;
  a_name: string | null; a_tag: string | null; a_seed: number | null;
  b_name: string | null; b_tag: string | null; b_seed: number | null;
  score_a: number | null; score_b: number | null; result_a: string | null; result_b: string | null;
}

export function apiMatchesToGroups(matches: ApiBracketMatch[]): BracketRoundGroup[] {
  const byId = new Map(matches.map((m) => [m.id, m]));
  const nameCache = new Map<number, string>();
  const sideName = (matchId: number | null, fallback: string | null): string => {
    if (fallback) return fallback;
    if (matchId == null) return 'À déterminer';
    if (nameCache.has(matchId)) return nameCache.get(matchId)!;
    const src = byId.get(matchId);
    const n = src ? `Vainqueur ${src.label ?? `M${src.position}`}` : 'À déterminer';
    nameCache.set(matchId, n);
    return n;
  };
  const rounds = Array.from(new Set(matches.map((m) => m.round_number))).sort((a, b) => a - b);
  return rounds.map((r) => ({
    round: r,
    label: matches.find((m) => m.round_number === r)?.label ?? `Tour ${r}`,
    matches: matches.filter((m) => m.round_number === r)
      .sort((a, b) => a.position - b.position)
      .map((m) => ({
        id: String(m.id), round: m.round_number, position: m.position,
        label: m.label, status: m.status,
        a: {
          text: sideName(m.source_a_match_id, m.a_name),
          sub: m.a_tag ?? undefined, seed: m.a_seed,
          winner: m.result_a === 'win',
        },
        b: {
          text: sideName(m.source_b_match_id, m.b_name),
          sub: m.b_tag ?? undefined, seed: m.b_seed,
          winner: m.result_b === 'win',
        },
      })),
  }));
}

export function RoundNames(totalRounds: number): string[] {
  const names = ['Finale', 'Demi-finales', 'Quarts de finale', 'Huitièmes de finale',
    'Seizièmes de finale', 'Trente-deuxièmes', 'Soixante-quatrièmes'];
  const out: string[] = [];
  for (let r = 1; r <= totalRounds; r++) out.push(names[totalRounds - r] ?? `Tour ${r}`);
  return out;
}

export type { ReactNode };
