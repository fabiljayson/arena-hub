import test from 'node:test';
import assert from 'node:assert/strict';
import type { TournamentSummary } from '../types/index.ts';
import {
  countdownParts,
  countdownTarget,
  filterExplorer,
  fmtMoney,
  matchesTab,
  prizeTotalLabel,
  spotsFillPct,
  tabCounts,
} from './landing.ts';

function make(overrides: Partial<TournamentSummary>): TournamentSummary {
  return {
    id: 1,
    slug: 's',
    title: 'T',
    status: 'registration_open',
    format: 'single_elimination',
    teamSize: 1,
    maxParticipants: 64,
    entryFeeCents: 0,
    currency: 'XOF',
    isFeatured: false,
    gameName: 'EA Sports FC 26',
    gameSlug: 'ea-sports-fc-26',
    platformName: 'PC',
    spotsTaken: 0,
    organizerName: 'o',
    ...overrides,
  };
}

test('matchesTab maps every status', () => {
  const open = make({ status: 'registration_open' });
  assert.equal(matchesTab(open.status, 'all'), true);
  assert.equal(matchesTab(open.status, 'active'), false);
  assert.equal(matchesTab(open.status, 'upcoming'), true);
  assert.equal(matchesTab(open.status, 'finished'), false);

  assert.equal(matchesTab('in_progress', 'active'), true);
  assert.equal(matchesTab('completed', 'finished'), true);
  assert.equal(matchesTab('published', 'upcoming'), true);
  assert.equal(matchesTab('draft', 'all'), true);
  assert.equal(matchesTab('draft', 'active'), false);
  assert.equal(matchesTab('draft', 'upcoming'), false);
  assert.equal(matchesTab('draft', 'finished'), false);
});

test('tabCounts counts the four tabs', () => {
  const items = [
    make({ status: 'registration_open' }),
    make({ status: 'in_progress' }),
    make({ status: 'completed' }),
    make({ status: 'published' }),
    make({ status: 'draft' }),
  ];
  assert.deepEqual(tabCounts(items), { all: 5, active: 1, upcoming: 2, finished: 1 });
});

test('filterExplorer matches search across title, game and platform', () => {
  const byTitle = make({ title: 'CHAMPIONS CUP', gameName: 'Rocket League' });
  const byGame = make({ gameName: 'EA Sports FC 26', platformName: 'Mobile' });
  assert.equal(filterExplorer([byTitle, byGame], { search: 'fc', platform: 'all', tab: 'all' }).length, 1);
  assert.equal(filterExplorer([byTitle, byGame], { search: 'zzz', platform: 'all', tab: 'all' }).length, 0);
});

test('filterExplorer combines platform and tab', () => {
  const items = [
    make({ platformName: 'PC', status: 'registration_open' }),
    make({ platformName: 'PC', status: 'in_progress' }),
    make({ platformName: 'Console', status: 'registration_open' }),
  ];
  const result = filterExplorer(items, { search: '', platform: 'PC', tab: 'active' });
  assert.equal(result.length, 1);
  assert.equal(result[0]?.status, 'in_progress');
});

test('countdownTarget prefers close date, falls back to start, then null', () => {
  assert.equal(
    countdownTarget({ registrationClosesAt: '2026-12-19T10:00:00Z', startsAt: '2026-12-20T10:00:00Z' }),
    '2026-12-19T10:00:00Z',
  );
  assert.equal(countdownTarget({ startsAt: '2026-12-20T10:00:00Z' }), '2026-12-20T10:00:00Z');
  assert.equal(countdownTarget({ registrationClosesAt: null, startsAt: null }), null);
});

test('countdownParts splits and clamps', () => {
  assert.deepEqual(countdownParts(90_061_000, 0), { days: 1, hours: 1, minutes: 1, seconds: 1 });
  assert.deepEqual(countdownParts(0, 1000), { days: 0, hours: 0, minutes: 0, seconds: 0 });
  assert.deepEqual(countdownParts(1000, 0), { days: 0, hours: 0, minutes: 0, seconds: 1 });
});

test('fmtMoney formats or says Gratuit', () => {
  assert.equal(fmtMoney(0, 'XOF'), 'Gratuit');
  assert.match(fmtMoney(50_000_000, 'XOF'), /^500[\s\u202F\u00A0]000 XOF$/);
});

test('prizeTotalLabel sums prizes or returns null', () => {
  assert.equal(prizeTotalLabel(undefined, 'XOF'), null);
  assert.equal(prizeTotalLabel([], 'XOF'), null);
  assert.equal(prizeTotalLabel([{ amountCents: null, currency: null }], 'XOF'), null);
  assert.match(
    prizeTotalLabel(
      [
        { amountCents: 30_000_000, currency: null },
        { amountCents: 15_000_000, currency: null },
        { amountCents: 5_000_000, currency: null },
      ],
      'XOF',
    ) ?? '',
    /^500[\s\u202F\u00A0]000 XOF$/,
  );
  assert.match(
    prizeTotalLabel([{ amountCents: 10_000, currency: 'XOF' }], 'EUR') ?? '',
    /^100 XOF$/,
  );
});

test('spotsFillPct computes and caps', () => {
  assert.equal(spotsFillPct({ spotsTaken: 5, maxParticipants: 64 }), 8);
  assert.equal(spotsFillPct({ spotsTaken: 64, maxParticipants: 64 }), 100);
  assert.equal(spotsFillPct({ spotsTaken: 70, maxParticipants: 64 }), 100);
  assert.equal(spotsFillPct({ spotsTaken: 5, maxParticipants: 0 }), 0);
});
