import type { TournamentStatus, TournamentSummary } from '../types/index.ts';

export type ExplorerTab = 'all' | 'active' | 'upcoming' | 'finished';

// ── Explorer filters ──
export function matchesTab(status: TournamentStatus, tab: ExplorerTab): boolean {
  if (tab === 'all') return true;
  if (tab === 'active') return status === 'in_progress';
  if (tab === 'finished') return status === 'completed';
  return ['registration_open', 'registration_closed', 'check_in', 'published'].includes(status);
}

export function tabCounts(items: TournamentSummary[]): Record<ExplorerTab, number> {
  return items.reduce<Record<ExplorerTab, number>>((counts, item) => {
    counts.all += 1;
    if (matchesTab(item.status, 'active')) counts.active += 1;
    if (matchesTab(item.status, 'upcoming')) counts.upcoming += 1;
    if (matchesTab(item.status, 'finished')) counts.finished += 1;
    return counts;
  }, { all: 0, active: 0, upcoming: 0, finished: 0 });
}

export function filterExplorer(
  items: TournamentSummary[],
  opts: { search: string; platform: string; tab: ExplorerTab },
): TournamentSummary[] {
  const search = opts.search.trim().toLowerCase();
  return items.filter((item) => {
    const matchesSearch = !search
      || item.title.toLowerCase().includes(search)
      || item.gameName.toLowerCase().includes(search)
      || item.platformName.toLowerCase().includes(search);
    const matchesPlatform = opts.platform === 'all' || item.platformName === opts.platform;
    return matchesSearch && matchesPlatform && matchesTab(item.status, opts.tab);
  });
}

// ── Countdown ──
export function countdownTarget(t: Pick<TournamentSummary, 'registrationClosesAt' | 'startsAt'>): string | null {
  return t.registrationClosesAt ?? t.startsAt ?? null;
}

export function countdownParts(targetMs: number, nowMs: number): { days: number; hours: number; minutes: number; seconds: number } {
  const diff = Math.max(0, targetMs - nowMs);
  return {
    days: Math.floor(diff / 86_400_000),
    hours: Math.floor(diff / 3_600_000) % 24,
    minutes: Math.floor(diff / 60_000) % 60,
    seconds: Math.floor(diff / 1_000) % 60,
  };
}

// ── Display helpers ──
export function fmtMoney(cents: number, currency: string): string {
  if (cents === 0) return 'Gratuit';
  return `${(cents / 100).toLocaleString('fr-FR')} ${currency}`;
}

export function prizeTotalLabel(
  prizes: { amountCents?: number | null; currency?: string | null }[] | undefined,
  fallbackCurrency: string,
): string | null {
  if (!prizes?.length) return null;
  const total = prizes.reduce((sum, prize) => sum + (prize.amountCents ?? 0), 0);
  if (total === 0) return null;
  const currency = prizes.find((prize) => prize.currency)?.currency || fallbackCurrency;
  return fmtMoney(total, currency);
}

export function spotsFillPct(t: Pick<TournamentSummary, 'spotsTaken' | 'maxParticipants'>): number {
  if (t.maxParticipants <= 0) return 0;
  return Math.min(100, Math.round((t.spotsTaken / t.maxParticipants) * 100));
}
