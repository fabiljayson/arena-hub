# Landing Redesign (Match `ai_studio_code.html`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rework the React landing page (`frontend/src/pages/Landing.tsx`) so its structure, copy, and interactions match the reference prototype `~/Downloads/ai_studio_code.html`, wired to the live API.

**Architecture:** `Landing.tsx` stays the data-owning page (existing 4-query load + one non-blocking featured-detail fetch). All new section components and countdown components live in a new `frontend/src/components/landing.tsx`; all pure logic (filters, tab counts, countdown math, money formatting) lives in a new testable `frontend/src/lib/landing.ts`. Shared chrome (`chrome.tsx`) is untouched.

**Tech Stack:** React 18, TypeScript (strict), Tailwind, React Router, lucide-react, Vite. Tests via Node 26 native `node --experimental-strip-types --test` (no new dependencies).

**Spec:** `docs/superpowers/specs/2026-12-17-landing-redesign-design.md`

## Global Constraints

- **Files in scope:** create `frontend/src/lib/landing.ts`, `frontend/src/lib/landing.test.ts`, `frontend/src/components/landing.tsx`; modify `frontend/src/pages/Landing.tsx`. Nothing else — no `chrome.tsx`, no `Catalogue.tsx`, no other pages, no `legacy/`, no backend, no `package.json`.
- **Never run `npm install`**: `frontend/node_modules` is a symlink to `~/Projects/CineHD-main/node_modules`; installing would write into another project.
- **No new dependencies.** `npm test` (vitest) is declared but vitest is not installed — do not use or fix it; tests use `node --test` explicitly.
- **No CSS hue gradients** (`bg-gradient-to-*` ramps, gradient text) — commit `d6060ee` removed them platform-wide. Allowed: functional alpha masks (`mask-image` fades), solid-color halos (`bg-indigo-600/20 blur-[…]`), solid tints (`bg-indigo-500/15`), solid bars (`bg-indigo-500`). The reference's `theme-*` gradient card headers and indigo→emerald gauge ramps are replaced by `GameArt` imagery and solid `bg-indigo-500`.
- **Testable files:** `landing.ts` and its test must be JSX-free, use `import type` for type-only imports, and import local modules with explicit `.ts` extensions (Node ESM). `tsc -b` typechecks the test file too (strict, `noUnusedLocals`).
- **Build gate every task:** `cd frontend && npm run build` must pass.
- **Dev servers already running:** Vite `http://localhost:5173`, API `http://localhost:4000` (Vite proxies `/api`). Live data: 5 tournaments (2 `registration_open`, 1 `in_progress`, 1 `completed`, 1 `published`); featured = CHAMPIONS CUP (`registrationClosesAt` 2026-12-19); "Test Cup Solo" has **null dates**; detail prizes sum to 50 000 000 cents; `anticheatPolicy` is null.
- **Language fr**; copy strings pinned per task are verbatim from the reference file (line ranges cited).
- **Comment style (AGENTS.md):** no comments on the first two lines of a file; concise section headings like `// ── Countdown ──`.
- **Commits:** Conventional Commits (`feat(landing): …`), one per task.
- Reference structure/copy source: `~/Downloads/ai_studio_code.html`.

## Review Focus

1. **Featured detail fetch can fail** (verified: `GET /api/v1/tournaments/no-such-slug` → 404) → hero must still render: dotation cell falls back to "À découvrir", anti-cheat row absent, no unhandled rejection. Pinned in Task 2 via Task 1's `prizeTotalLabel` null tests, the `detail: TournamentDetail | null` prop (tsc forces the null branch), and a grep step confirming `.catch` on the fetch.
2. **Missing dates** (`registrationClosesAt`/`startsAt` null — live example "Test Cup Solo") → hero timer block hidden, card row shows "Date à définir"; expired target → boxes show "Échéance atteinte / En cours", inline shows "Clôturé". Pinned in Task 1 (`countdownTarget`, `countdownParts` tests) and Task 3 browser check on the Test Cup Solo card.
3. **Combined filters yield 0 matches** → "Aucun concours trouvé" empty state; tab counts recompute. Pinned in Task 1 (`filterExplorer`, `tabCounts` tests) and Task 3 browser steps.
4. **Empty catalogue (0 tournaments)** → hero empty state + explorer empty state, no crash. Pinned in Task 1 (empty-input tests) and Task 5 grep for both empty-state branches (browser forcing is impossible: available browser tools have no route interception).
5. **Countdown timers** tick once per second, clamp at zero, interval cleaned up on unmount (no doubled speed after route changes). Pinned in Task 1 (`countdownParts` clamp test) and Task 5 browser observation + console check.

---

### Task 1: Pure helpers module (TDD)

**Files:**
- Create: `frontend/src/lib/landing.ts`
- Create: `frontend/src/lib/landing.test.ts`

**Interfaces:**
- Consumes: types from `frontend/src/types` (`TournamentStatus`, `TournamentSummary`) — type-only imports.
- Produces (exact signatures; later tasks import these names):
  ```ts
  export type ExplorerTab = 'all' | 'active' | 'upcoming' | 'finished';
  export function matchesTab(status: TournamentStatus, tab: ExplorerTab): boolean;
  export function tabCounts(items: TournamentSummary[]): Record<ExplorerTab, number>;
  export function filterExplorer(items: TournamentSummary[], opts: { search: string; platform: string; tab: ExplorerTab }): TournamentSummary[];
  export function countdownTarget(t: Pick<TournamentSummary, 'registrationClosesAt' | 'startsAt'>): string | null;
  export function countdownParts(targetMs: number, nowMs: number): { days: number; hours: number; minutes: number; seconds: number };
  export function fmtMoney(cents: number, currency: string): string;
  export function prizeTotalLabel(prizes: { amountCents?: number | null; currency?: string | null }[] | undefined, fallbackCurrency: string): string | null;
  export function spotsFillPct(t: Pick<TournamentSummary, 'spotsTaken' | 'maxParticipants'>): number;
  ```

**Behavior pins:**
- `matchesTab`: `'all'` → always true; `'active'` → `status === 'in_progress'`; `'upcoming'` → `registration_open | registration_closed | check_in | published`; `'finished'` → `completed`; `draft`/`archived` match only `'all'`.
- `filterExplorer`: trim + lowercase `search`, substring match against `title`, `gameName`, `platformName`; `platform === 'all'` or exact `platformName` equality; then `matchesTab`; original order preserved; empty search matches everything.
- `countdownTarget`: `registrationClosesAt ?? startsAt ?? null`.
- `countdownParts`: `diff = Math.max(0, targetMs - nowMs)`; `days = floor(diff/86400000)`, `hours = floor(diff/3600000) % 24`, `minutes = floor(diff/60000) % 60`, `seconds = floor(diff/1000) % 60` (reference formula, `ai_studio_code.html:1487-1491`).
- `fmtMoney`: `cents === 0` → `'Gratuit'`; else `` `${(cents / 100).toLocaleString('fr-FR')} ${currency}` `` (identical to `TournamentDetail.tsx:23-26`).
- `prizeTotalLabel`: no prizes or sum of non-null `amountCents` is 0 → `null`; else `fmtMoney(sum, firstNonEmptyPrizeCurrency ?? fallbackCurrency)`.
- `spotsFillPct`: `maxParticipants <= 0` → `0`; else `Math.min(100, Math.round((spotsTaken / maxParticipants) * 100))`.

- [ ] **Step 1: Write the failing test**

Create `frontend/src/lib/landing.test.ts` using `node:test` + `node:assert/strict`, importing `./landing.ts` (with extension). Include a fixture helper `make(overrides: Partial<TournamentSummary>): TournamentSummary` with defaults `{ id: 1, slug: 's', title: 'T', status: 'registration_open', format: 'single_elimination', teamSize: 1, maxParticipants: 64, entryFeeCents: 0, currency: 'XOF', isFeatured: 0, gameName: 'EA Sports FC 26', gameSlug: 'ea-sports-fc-26', platformName: 'PC', spotsTaken: 0, organizerName: 'o' }` (cast `as TournamentSummary` for omitted optional fields). Tests and exact assertions:

1. `matchesTab maps every status` — for `make({status:'registration_open'})`: `matchesTab(s,'all')===true`, `('active')===false`, `('upcoming')===true`, `('finished')===false`; `in_progress` → active true; `completed` → finished true; `published` → upcoming true; `draft` → only `'all'` true.
2. `tabCounts counts the four tabs` — items `[registration_open, in_progress, completed, published, draft]` → `{ all: 5, active: 1, upcoming: 2, finished: 1 }` (deep equal).
3. `filterExplorer matches search across title, game and platform` — `filterExplorer([make({title:'CHAMPIONS CUP'}), make({gameName:'EA Sports FC 26'})], {search:'fc', platform:'all', tab:'all'})` → length 1 (the gameName one); search `'zzz'` → `[]`.
4. `filterExplorer combines platform and tab` — items: PC+registration_open, PC+in_progress, Console+registration_open; `{search:'', platform:'PC', tab:'active'}` → length 1 (the PC in_progress).
5. `countdownTarget prefers close date, falls back to start, then null` — both set → close value; only `startsAt` → start value; both null → `null`.
6. `countdownParts splits and clamps` — `(90_061_000, 0)` → `{days:1, hours:1, minutes:1, seconds:1}`; `(0, 1000)` → all zeros; `(1000, 0)` → `{0,0,0,1}`.
7. `fmtMoney formats or says Gratuit` — `fmtMoney(0,'XOF') === 'Gratuit'`; `assert.match(fmtMoney(50_000_000,'XOF'), /^500[\s\u202F\u00A0]000 XOF$/)`.
8. `prizeTotalLabel sums prizes or returns null` — `undefined` → `null`; `[]` → `null`; `[{amountCents:null}]` → `null`; `[{amountCents:30_000_000,currency:null},{amountCents:15_000_000,currency:null},{amountCents:5_000_000,currency:null}]` with fallback `'XOF'` → `/^500[\s\u202F\u00A0]000 XOF$/`; `[{amountCents:100,currency:'XOF'}]` with fallback `'EUR'` → matches `/1[\s\u202F\u00A0]00 XOF$/`.
9. `spotsFillPct computes and caps` — `{spotsTaken:5,maxParticipants:64}` → `8`; `{64,64}` → `100`; `{70,64}` → `100`; `{5,0}` → `0`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && node --experimental-strip-types --test src/lib/landing.test.ts`
Expected: FAIL — module `./landing.ts` not found.

- [ ] **Step 3: Implement `frontend/src/lib/landing.ts`**

First two lines are imports (no comments). Section headings like `// ── Explorer filters ──`. Implement exactly the signatures and behavior pins above. No JSX, no value imports (type-only).

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && node --experimental-strip-types --test src/lib/landing.test.ts`
Expected: PASS — 9/9 tests.

- [ ] **Step 5: Build gate**

Run: `cd frontend && npm run build`
Expected: passes (tsc typechecks the test file too).

- [ ] **Step 6: Commit**

```bash
git add frontend/src/lib/landing.ts frontend/src/lib/landing.test.ts docs/superpowers
git commit -m "feat(landing): pure helpers for explorer filters and countdowns (TDD)"
```

---

### Task 2: Hero spotlight section

**Files:**
- Create: `frontend/src/components/landing.tsx`
- Modify: `frontend/src/pages/Landing.tsx` (old hero section lines 40-89 and old spotlight section lines 91-144 are removed)

**Interfaces:**
- Consumes: Task 1 helpers (`countdownTarget`, `countdownParts`, `fmtMoney`, `prizeTotalLabel`, `spotsFillPct`); `StatusBadge` from `components/chrome`; `GameArt` from `lib/gameAssets`; `Reveal`, `SkeletonCard` from `components/primitives`; `ErrorBox` from `components/ui`; `api` from `lib/api`; types `TournamentSummary`, `TournamentDetail`.
- Produces:
  ```tsx
  export function CountdownBoxes({ target }: { target: string });
  export function HeroSpotlight({ featured, detail }: { featured?: TournamentSummary; detail: TournamentDetail | null });
  ```
  `Landing.tsx` gains: `const [detail, setDetail] = useState<TournamentDetail | null>(null);` and a non-blocking effect (shape below).

- [ ] **Step 1: Add the featured-detail fetch to `Landing.tsx`**

```tsx
const [detail, setDetail] = useState<TournamentDetail | null>(null);
useEffect(() => {
  if (!spotlight) return;
  let cancelled = false;
  api<TournamentDetail>(`/tournaments/${spotlight.slug}`)
    .then((d) => { if (!cancelled) setDetail(d); })
    .catch(() => { if (!cancelled) setDetail(null); });
  return () => { cancelled = true; };
}, [spotlight]);
```
(Review Focus 1: `.catch` keeps the hero alive when detail 404s.)

- [ ] **Step 2: Implement `CountdownBoxes` in `frontend/src/components/landing.tsx`**

State `now` initialized `Date.now()`, `setInterval` 1s with `clearInterval` cleanup in `useEffect`. `const targetMs = new Date(target).getTime()`; if `Number.isNaN(targetMs) || targetMs - now <= 0` → single `col-span-4 py-3 rounded-xl bg-white/5 text-xs font-bold text-slate-400 uppercase tracking-wider` cell: `Échéance atteinte / En cours`. Else `countdownParts(targetMs, now)` into `grid grid-cols-4 gap-2.5 text-center`: boxes 1-3 `p-2.5 rounded-xl bg-white/5 border border-white/10` with `font-display text-xl sm:text-2xl font-extrabold text-white` value (`String(n).padStart(2,'0')`) and `text-[10px] text-slate-400 uppercase` labels `Jours` / `Heures` / `Min`; box 4 (Sec) `p-2.5 rounded-xl bg-indigo-500/15 border border-indigo-500/30` with value `text-indigo-300` and label `text-indigo-300` — reference `ai_studio_code.html:1502-1505`.

- [ ] **Step 3: Implement `HeroSpotlight` in the same file**

Structure from reference `ai_studio_code.html:738-830` with these deviations pinned:
- Wrapper: `relative rounded-3xl overflow-hidden border border-white/15 bg-arena-card shadow-2xl`.
- Background: **no theme gradient** — decorative halo `absolute -top-24 -right-24 w-96 h-96 rounded-full bg-indigo-600/25 blur-[90px]` + `GameArt` (`variant="banner"`, `slug={featured.gameSlug}`) at `absolute inset-y-0 right-0 w-full sm:w-3/5 opacity-30 sm:opacity-40 [mask-image:linear-gradient(to_right,transparent,black_35%)]` (pattern from current `Landing.tsx:107-109`).
- Content grid `relative z-10 p-6 sm:p-10 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center`:
  - **Left `lg:col-span-7 space-y-5`:**
    - Badge row: indigo pill `px-3 py-1 rounded-full text-xs font-bold bg-indigo-500 text-white shadow-lg shadow-indigo-500/30 inline-flex items-center gap-1.5` with `Sparkles` icon + `CONCOURS À LA UNE`; `<StatusBadge status={featured.status} />`; chip `px-3 py-1 rounded-full text-xs font-semibold bg-white/10 text-slate-200 border border-white/10` = `` `${featured.gameName} • ${featured.platformName}` ``.
    - `h1` `font-display text-3xl sm:text-5xl lg:text-6xl font-extrabold text-white tracking-tight leading-[1.08]` = `featured.title`.
    - `p` `text-slate-300 text-base sm:text-lg max-w-2xl leading-relaxed` = `featured.subtitle` (render only if present).
    - Bento `grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2`; cells `p-3.5 rounded-2xl bg-white/5 border border-white/10`, label `text-[11px] uppercase tracking-wider text-slate-400 font-semibold`:
      1. `Dotation Totale` → value `font-display text-lg sm:text-xl font-bold text-amber-400 mt-0.5 truncate` = `prizeTotalLabel(detail?.prizes, detail?.currency ?? featured.currency) ?? 'À découvrir'`.
      2. `Format & Mode` → value `font-display text-base sm:text-lg font-bold text-white mt-0.5 truncate` = `` `${featured.format.replace(/_/g, ' ')} • ${featured.teamSize > 1 ? `Équipes ×${featured.teamSize}` : 'Solo'}` ``.
      3. `Participation` (col-span-2 sm:col-span-1) → value `… font-bold text-emerald-400` = `fmtMoney(featured.entryFeeCents, featured.currency)`.
    - CTAs `flex flex-wrap items-center gap-3.5 pt-2`:
      - `<Link to={`/tournois/${featured.slug}`}>` `px-6 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm sm:text-base shadow-xl shadow-emerald-500/20 transition inline-flex items-center gap-2` + `Zap` icon + `Rejoindre le concours`.
      - `<a href="#concours">` `px-6 py-3.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-sm sm:text-base transition inline-flex items-center gap-2` + `SlidersHorizontal` icon + `Explorer les concours` (spec: replaces the reference's duplicate modal button).
  - **Right `lg:col-span-5`:** card `p-6 rounded-3xl glass border border-white/15 space-y-6 animate-float`:
    - **If `countdownTarget(featured)` is null → omit the timer header and boxes entirely** (spec: whole timer block hidden). Else: header row `flex items-center justify-between` with `text-xs font-bold uppercase tracking-wider text-slate-400` = `Clôture / Coup d'envoi` + `Timer` icon `w-5 h-5 text-indigo-400`, then `<CountdownBoxes target={…} />`.
    - Gauge `space-y-2 pt-2 border-t border-white/10`: row `text-xs font-semibold` — left `text-slate-300` `` `${spotsTaken} / ${maxParticipants} inscrits` ``; right `` `${spotsLeft} places restantes` `` with `text-rose-400` when `spotsLeft <= 5` else `text-emerald-400`. Bar `w-full h-2.5 rounded-full bg-slate-800 overflow-hidden` + fill `h-full rounded-full bg-indigo-500 transition-all duration-500` width `${spotsFillPct(featured)}%` (**solid** — reference's indigo→emerald ramp forbidden by Global Constraints).
    - **If `detail?.anticheatPolicy`** → row `flex items-center gap-2 text-xs text-slate-400` + `ShieldCheck` `w-4 h-4 text-emerald-400 shrink-0` + policy text. (Live data: null → row hidden; expected.)
- **Empty state** when `featured` undefined: `p-10 rounded-3xl bg-arena-card border border-white/10 text-center text-slate-400` with `Aucun concours disponible pour le moment.` `<br/>` `Explorez le catalogue pour voir les prochaines compétitions.` and `<Link to="/tournois" className="btn btn-primary btn-sm mt-4">Voir le catalogue</Link>` (adapted from reference line 731 per spec).

- [ ] **Step 4: Rewire `Landing.tsx`**

- Remove the old hero (lines 40-89) and old spotlight (91-144).
- Keep the loading skeleton (`<SkeletonCard className="h-56" />`, line 94) and the `ErrorBox` line unchanged.
- Replace with: `<section id="spotlight" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12"><Reveal><HeroSpotlight featured={spotlight} detail={detail} /></Reveal></section>` (reference section wrapper, line 128).
- Fix imports: drop icons no longer referenced (`noUnusedLocals` will flag them); keep `ArrowRight` if still used later (it is not — remove; Task 3 re-adds what it needs).

- [ ] **Step 5: Build gate**

Run: `cd frontend && npm run build`
Expected: passes.

- [ ] **Step 6: Browser verification**

Open `http://localhost:5173/` (Playwright). Expected:
- Hero card: badge `CONCOURS À LA UNE`, h1 `CHAMPIONS CUP — EA FC 26`, bento shows `500 000 XOF` (dotation), `single elimination • Solo`, `Gratuit`.
- Countdown boxes ticking (Sec box decrements between two observations ≥1s apart); gauge `5 / 64 inscrits`, `59 places restantes`; no anti-cheat row.
- Buttons: `Rejoindre le concours` → navigates to `/tournois/champions-cup-ea-fc-26`; `Explorer les concours` → scrolls to `#concours`.
- Run `grep -n "catch" frontend/src/pages/Landing.tsx frontend/src/components/landing.tsx` → detail fetch has `.catch`.
- `browser_network_requests` filtered `/api/v1/tournaments/` → detail request present with 200.
- Screenshot the hero.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/pages/Landing.tsx frontend/src/components/landing.tsx
git commit -m "feat(landing): dynamic hero spotlight with countdown and bento stats"
```

---

### Task 3: Explorer section (search, filters, status tabs, cards)

**Files:**
- Modify: `frontend/src/components/landing.tsx` (add `CountdownInline`, `ExplorerSection`, module-private `ExplorerCard`)
- Modify: `frontend/src/pages/Landing.tsx` (replace "Étapes" section lines 146-172 and "Grille featured" section lines 174-216 with `<ExplorerSection>`; delete the `STEPS` const lines 11-15)

**Interfaces:**
- Consumes: Task 1 (`filterExplorer`, `tabCounts`, `countdownTarget`, `countdownParts`, `fmtMoney`, `spotsFillPct`, `ExplorerTab`); `StatusBadge`, `GameArt`, `SkeletonCard`, `Link`, types `Platform`.
- Produces:
  ```tsx
  export function CountdownInline({ target }: { target: string }); // "2j 04h 12m" | "04:12:33" | "Clôturé"
  export function ExplorerSection({ items, platforms, loading }: { items: TournamentSummary[]; platforms: Platform[]; loading: boolean });
  ```

- [ ] **Step 1: Implement `CountdownInline`**

Same 1s interval + cleanup pattern as `CountdownBoxes`. Expired/invalid → text `Clôturé`. Else `countdownParts`: `days > 0` → `` `${days}j ${pad(hours)}h ${pad(minutes)}m` `` else `` `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` `` (reference line 1511).

- [ ] **Step 2: Implement `ExplorerSection`**

State: `search`, `platform` (default `'all'`), `tab` (default `'all'` as `ExplorerTab`). `const filtered = filterExplorer(items, { search, platform, tab })`; `const counts = tabCounts(items)`.

Section: `<section id="concours" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">` (reference line 135).

- **Header** `flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8`:
  - Left: chip `inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-semibold mb-3` + `Gamepad2` icon + `CATALOGUE DES ARÈNES`; `h2` `font-display text-3xl sm:text-4xl font-bold text-white` = `Explorez les concours`; `p` `text-slate-400 mt-1 text-sm sm:text-base` = `Cliquez sur n'importe quel concours pour consulter l'ensemble de ses paramètres, lots et règlements.` (verbatim, reference line 142).
  - Right column (`flex flex-col sm:flex-row gap-3 w-full lg:w-auto` + link row):
    - Search: wrapper `relative flex-1 sm:w-64`, `Search` icon `w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2`, input `w-full pl-10 pr-4 py-2.5 rounded-xl bg-arena-card border border-white/10 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 transition`, placeholder `Rechercher un jeu, concours...`, `aria-label="Rechercher un concours"`.
    - Platform select `px-4 py-2.5 rounded-xl bg-arena-card border border-white/10 text-sm text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer`: first option `value="all"` `Toutes plateformes`, then `platforms.map(p => <option key={p.id} value={p.name}>{p.name}</option>)`.
    - Link `<Link to="/tournois" className="hidden sm:inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-400 hover:text-indigo-300 transition">Tout voir <ArrowRight size={15} /></Link>` (spec: keeps catalogue discoverability; reference has no such link).
- **Tabs row** `flex flex-wrap items-center gap-2 mb-8`: 4 buttons; active `px-4 py-2 rounded-xl text-sm font-semibold transition bg-white text-slate-950 shadow-md`, inactive `px-4 py-2 rounded-xl text-sm font-semibold transition bg-arena-card text-slate-300 border border-white/10 hover:bg-white/10`; `aria-pressed={tab === key}`. Labels in order: `Tous` + `counts.all`; dot `inline-block w-2 h-2 rounded-full bg-emerald-400 mr-1.5 animate-pulse` + `En cours` + `counts.active`; dot `inline-block w-2 h-2 rounded-full bg-amber-400 mr-1.5` + `À venir` + `counts.upcoming`; `Terminés` + `counts.finished` (reference lines 166-177).
- **Body:**
  - `loading` → `grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6` of 6 `<SkeletonCard />`.
  - `!loading && filtered.length === 0` → `col-span-full py-16 text-center rounded-3xl bg-arena-card/50 border border-white/10` + `SearchX` `w-12 h-12 text-slate-500 mx-auto mb-3` + `h3` `font-display text-xl font-bold text-white` = `Aucun concours trouvé` + `p` `text-slate-400 text-sm mt-1` = `Essayez de modifier vos filtres ou votre recherche.` (reference lines 884-893).
  - else → `grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6` of `<ExplorerCard key={t.id} t={t} />`.

- [ ] **Step 3: Implement module-private `ExplorerCard`**

`<Link to={`/tournois/${t.slug}`}>` root `group rounded-3xl bg-arena-card border border-white/10 hover:border-indigo-500/50 transition-all duration-300 flex flex-col overflow-hidden shadow-lg hover:shadow-indigo-500/10 hover:-translate-y-1` (reference line 881). Anatomy (reference lines 878-955, deviations pinned):
- **Art header** `relative h-36 p-5 flex flex-col justify-between`: `t.bannerUrl ? <img src={t.bannerUrl} …object-cover> : <GameArt slug={t.gameSlug} name={t.gameName} variant="banner" …>` filling `absolute inset-0 w-full h-full object-cover` — **no gradient scrim** (Global Constraints); readability comes from chip backgrounds. Top row `relative z-10 flex items-center justify-between gap-2`: `<StatusBadge status={t.status} />` + platform chip `px-2.5 py-1 rounded-lg bg-black/50 backdrop-blur-md text-[11px] font-bold text-white border border-white/10`. Bottom row `relative z-10 flex items-center justify-between`: game chip `text-xs font-bold uppercase tracking-wider text-indigo-200 bg-black/40 px-2.5 py-1 rounded-lg backdrop-blur-sm` = `t.gameName`.
- **Body** `p-5 flex-1 flex flex-col justify-between space-y-4`:
  - `h3` `font-display text-xl font-bold text-white group-hover:text-indigo-300 transition line-clamp-1` = title; `p` `text-slate-400 text-sm mt-1.5 line-clamp-2 leading-relaxed` = subtitle (only if present).
  - `const spotsLeft = t.maxParticipants - t.spotsTaken;` (top of the card component).
  - Bento `grid grid-cols-2 gap-2.5 pt-1`, cells `p-2.5 rounded-xl bg-white/5 border border-white/5`, labels `text-[10px] uppercase text-slate-400 font-semibold`:
    1. `Début` → `text-sm font-bold text-white truncate mt-0.5`: if `t.registrationOpensAt ?? t.startsAt` is non-null, `new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })`, else the literal `Date à définir`. (**Spec call:** replaces the reference's `Récompense` cell, which would need per-card detail fetches.)
    2. `Format / Entrée` → `` `${t.format.replace(/_/g, ' ')} • ${fmtMoney(t.entryFeeCents, t.currency)}` ``.
  - Gauge `space-y-2`: row `flex items-center justify-between text-xs` — left `text-slate-400 flex items-center gap-1` + `Clock` `w-3.5 h-3.5 text-indigo-400` + (`countdownTarget(t)` ? `<CountdownInline target={…} />` : `Date à définir`); right `font-semibold text-slate-300` = `` `${t.spotsTaken}/${t.maxParticipants}` ``. Bar `w-full h-1.5 rounded-full bg-slate-800 overflow-hidden` + fill `h-full rounded-full ${t.status === 'completed' ? 'bg-slate-500' : 'bg-indigo-500'}` width `${spotsFillPct(t)}%` (reference already solid).
  - Buttons `pt-2 flex items-center gap-2.5`: ghost `flex-1 py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-semibold text-white transition` = `Paramètres`; when `t.status !== 'completed' && spotsLeft > 0`: `py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-bold text-white transition inline-flex items-center gap-1.5` = `Participer` + `ArrowRight` `w-3.5 h-3.5`; else `py-2.5 px-4 rounded-xl bg-slate-800 text-sm font-semibold text-slate-400` = `t.status === 'completed' ? 'Palmarès' : 'Complet'`. Both buttons navigate to the detail page (spec call: the reference's two modal tabs are one React page). No `Inscrit` badge (needs per-user registration data; not in spec).

- [ ] **Step 4: Rewire `Landing.tsx`**

Replace the Étapes + Grille sections with `<ExplorerSection items={all} platforms={platforms} loading={loading} />`; delete `STEPS`; remove now-unused imports (`Users`, `Ticket`, `ShieldCheck`, `Swords`, `CalendarClock` etc. — `tsc` will flag; `ShieldCheck` may now live in `landing.tsx` instead).

- [ ] **Step 5: Build gate**

Run: `cd frontend && npm run build`
Expected: passes.

- [ ] **Step 6: Browser verification**

On `http://localhost:5173/`:
- Explorer shows 5 cards; tabs read `Tous 5`, `En cours 1`, `À venir 3`, `Terminés 1` (Review Focus 3: counts recompute).
- Click `En cours` → only `Test Cup Solo`; its gauge-left row reads `Date à définir` (null dates — Review Focus 2 card path).
- Click `Tous`, type `zzz` in search → `Aucun concours trouvé` empty state (Review Focus 3).
- Select platform `Console` → only Console tournaments; clear search first.
- Screenshot the section.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/pages/Landing.tsx frontend/src/components/landing.tsx
git commit -m "feat(landing): explorer with search, platform filter and status tabs"
```

---

### Task 4: "Comment ça marche" section

**Files:**
- Modify: `frontend/src/components/landing.tsx` (add `HowItWorks`)
- Modify: `frontend/src/pages/Landing.tsx` (render `<HowItWorks />` after `<ExplorerSection />`)

**Interfaces:**
- Consumes: `Reveal` from `components/primitives`.
- Produces: `export function HowItWorks();`

- [ ] **Step 1: Implement `HowItWorks`**

Verbatim from reference `ai_studio_code.html:187-210`:
- Section `max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 border-t border-white/10`.
- Header (inside `<Reveal>`) `text-center max-w-2xl mx-auto mb-12`: `h2` `font-display text-3xl font-bold text-white` = `Transparence totale en 3 étapes`; `p` `text-slate-400 mt-2 text-sm sm:text-base` = `Une expérience fluide pensée pour les joueurs exigeants : aucun paramètre caché, des règles claires et une validation instantanée.`
- Grid `grid grid-cols-1 md:grid-cols-3 gap-6`; each card inside `<Reveal delay={i}>` (`i` as `0|1|2`), card `p-6 rounded-2xl bg-arena-card border border-white/10 transition` + hover border per index: `hover:border-indigo-500/40` / `hover:border-emerald-500/40` / `hover:border-amber-500/40`. Number box `w-12 h-12 rounded-xl flex items-center justify-center mb-4 font-display font-bold text-xl` with per-index `bg-indigo-500/15 text-indigo-400` / `bg-emerald-500/15 text-emerald-400` / `bg-amber-500/15 text-amber-400`, content `1` / `2` / `3`. `h3` `font-display text-xl font-bold text-white mb-2`; `p` `text-sm text-slate-400 leading-relaxed`. Exact copy:
  1. `Inspectez les paramètres` — `Consultez d'un coup d'œil la dotation exacte, le format (Solo, Duo, Squad), les plateformes éligibles, le système anti-triche et le calendrier complet.`
  2. `Obtenez votre Pass Joueur` — `Remplissez votre pseudo en jeu et votre contact en moins de 20 secondes. Votre ticket unique est généré immédiatement et sauvegardé dans votre espace.`
  3. `Jouez & Remportez les lots` — `Présentez-vous à l'heure du check-in indiqué dans la timeline du concours, affrontez vos adversaires sous arbitrage officiel et recevez vos récompenses.`

- [ ] **Step 2: Render it in `Landing.tsx`**

`<HowItWorks />` immediately after `<ExplorerSection … />` (order: hero → explorer → how-it-works → footer).

- [ ] **Step 3: Build gate**

Run: `cd frontend && npm run build`
Expected: passes.

- [ ] **Step 4: Browser verification**

Scroll the landing page: three numbered cards in order with the exact copy above, section separated by top border; stats banner from the old page is gone (spec: removed). Screenshot.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/pages/Landing.tsx frontend/src/components/landing.tsx
git commit -m "feat(landing): how-it-works section matching reference copy"
```

---

### Task 5: Final verification & cleanup

**Files:**
- Modify (only if fixes needed): `frontend/src/pages/Landing.tsx`, `frontend/src/components/landing.tsx`, `docs/superpowers/specs/2026-12-17-landing-redesign-design.md` (flip `Status:` to `approved — implemented`)

- [ ] **Step 1: Full build**

Run: `cd frontend && npm run build`
Expected: passes.

- [ ] **Step 2: Constraint greps**

Run:
```bash
grep -n "bg-gradient-to-" frontend/src/pages/Landing.tsx frontend/src/components/landing.tsx
grep -n "Aucun concours disponible\|Aucun concours trouvé" frontend/src/components/landing.tsx
```
Expected: first command → no matches (no hue gradients); second → both empty-state branches present (Review Focus 4 pin).

- [ ] **Step 3: Full browser pass** (`http://localhost:5173/`)

- Section order matches the reference: hero spotlight → explorer → how-it-works → footer.
- Hero Sec box ticks exactly once per second (two snapshots ≥1s apart differ by 1).
- Re-run Task 3 filter checks (tabs, search, platform, empty state).
- Navigate `/` → `/tournois` → `/`: no console errors (`browser_console_messages` level `error` → empty), hero countdown still ticks normally (not double-speed — interval cleanup, Review Focus 5).
- `browser_network_requests` filter `/api/v1` → all 200 (no 404/500).
- Side-by-side screenshot vs the reference file structure (hero, explorer, how-it-works).
- Fix any visual deviations found; re-run Step 1 after fixes.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat(landing): final pass matching reference prototype"
```
(If nothing changed, skip the commit and say so.)
