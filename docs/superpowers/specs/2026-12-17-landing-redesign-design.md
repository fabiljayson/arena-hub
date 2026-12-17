# Landing Redesign — Match `ai_studio_code.html`

**Date:** 2026-12-17
**Status:** approved — implemented
**Scope:** `frontend/src/pages/Landing.tsx` only

## Intent

Make the live React landing page structurally and visually match the reference
prototype `~/Downloads/ai_studio_code.html` (which is byte-identical to
`legacy/index.html` except for inlined CSS). The reference's design language
(fonts, palette) already matches the app; the gap is section structure and
interactivity.

## Goals

- Hero becomes a dynamic featured-contest card (badges, title, bento stats,
  countdown, spots gauge, CTAs) instead of the generic marketing hero.
- "Explorez les concours" explorer section: search input, platform select,
  status tabs with live counts, reference-styled cards.
- "Transparence totale en 3 étapes" matches the reference's numbered-card
  version (copy verbatim from the reference).
- Section order matches the reference: Hero → Explorer → Comment ça marche →
  footer.

## Non-goals / Anti-goals

- No changes to shared components (`chrome.tsx` Navbar, Footer,
  `TournamentCard`, `StatusBadge`) — they serve other pages.
- No prototype-only features: modals, admin studio, localStorage tickets
  (the app already has these as real pages).
- No backend/API changes, no new dependencies, no changes to `legacy/`,
  `Catalogue.tsx`, or any other page.

## Approaches considered

1. **Full structural port, landing only** — rework `Landing.tsx` sections to
   mirror the reference; wire to real API data. ✅ **Chosen (user picked
   "landing only").**
2. **Landing + shared chrome** — also restyle Navbar/Footer to match the
   reference. ❌ Rejected: would change every page.
3. **Visual-only restyle** — keep current section order, just re-skin. ❌
   Rejected: doesn't match the reference's structure or interactivity.

## Design

All work is in `frontend/src/pages/Landing.tsx` (plus one new local component
file if needed). Existing data flow (4 parallel API queries) is kept and
extended with one non-blocking fetch.

### 1. Hero spotlight (replaces current hero + spotlight sections)

- Featured tournament: existing `/tournaments?featured=true&limit=1` query,
  fallback to first item of the list. If list is empty → reference's empty
  state ("Aucun concours disponible pour le moment…", adapted to link to
  catalogue instead of admin studio).
- **Left column (`lg:col-span-7`):**
  - Badge row: "✨ CONCOURS À LA UNE" (indigo pill) + `StatusBadge` +
    `gameName • platformName` chip.
  - `h1` = tournament title (font-display, extrabold, tracking-tight).
  - Subtitle paragraph.
  - Bento — 3 cells:
    - **Dotation Totale** (amber): sum of `prizes[].amountCents` from the
      featured tournament's **detail** (`GET /tournaments/:slug`), formatted
      with `currency`; fallback "À découvrir" if fetch fails or no prizes.
    - **Format & Mode** (white): `format` + `teamSize > 1 ? Équipes ×N : Solo`
      (from summary).
    - **Participation** (emerald): `entryFeeCents === 0 ? 'Gratuit' :` amount +
      `currency`.
  - CTAs: primary emerald **"Rejoindre le concours"** → `/tournois/:slug`;
    ghost **"Explorer les concours"** → scrolls to `#concours`.
    *(Call: the reference's second button opens a parameters modal; the React
    equivalent of both buttons is the detail page, so a duplicate destination
    was avoided by making it a scroll link.)*
- **Right column (`lg:col-span-5`):** glass card (`animate-float`):
  - "Clôture / Coup d'envoi" header + timer icon.
  - Countdown in 4 boxes (Jours / Heures / Min / Sec), 1s `setInterval` with
    cleanup, target = `registrationClosesAt ?? startsAt`; whole block hidden
    if no date.
  - Spots gauge: `spotsTaken/maxParticipants`, gradient fill bar
    (indigo→emerald), "X places restantes" (rose ≤5 else emerald).
  - Anti-cheat line: `anticheatPolicy` from detail with shield icon; hidden
    if unavailable.
- Featured **detail fetch** (`/tournaments/:slug`): non-blocking; on failure
  the hero still renders with fallbacks.

### 2. Explorer `#concours`

- Header: chip "🎮 CATALOGUE DES ARÈNES", `h2` "Explorez les concours",
  reference subtitle; right side keeps a small "Tout voir →" link to
  `/tournois` *(call: the reference has no such link because it shows all
  local data; the landing only loads 12, so catalogue discoverability is
  preserved).*
- Controls (all **client-side** filtering over the loaded list):
  - Search input with search icon — matches title, gameName, platformName.
  - Platform `<select>` — options from the existing platforms query +
    "Toutes plateformes".
  - Status tabs with counts computed from the loaded array:
    - **Tous** = everything loaded
    - **En cours** (emerald pulse dot) = `in_progress`
    - **À venir** (amber dot) = `registration_open`, `registration_closed`,
      `check_in`, `published`
    - **Terminés** = `completed`
    - Active tab = white pill (`bg-white text-slate-950`), inactive =
      `bg-arena-card border border-white/10`, per reference.
- Grid cards: **new landing-local card** (reference style) — shared
  `TournamentCard` stays untouched for the Catalogue page. Card anatomy:
  - Art header (`GameArt` / banner, 144px) with gradient scrim, `StatusBadge`
    + platform chip on top, game chip bottom-left.
  - Title (`line-clamp-1`) + subtitle (`line-clamp-2`).
  - Bento cells: **Début** (date, amber-ish label) + **Format / Entrée**.
    *(Call: the reference's "Récompense" cell needs per-card detail data —
    rejected as N+1 fetching; "Début" uses summary data.)*
  - Inline countdown (same target rule as hero) + spots gauge bar.
  - Buttons: ghost "Paramètres" → `/tournois/:slug`; primary "Participer" →
    `/tournois/:slug` when `registration_open`-ish and spots left, else
    "Complet" (disabled look) or "Palmarès" for `completed`.
- Empty state: reference's "Aucun concours trouvé" block with `search-x`
  icon when filters match nothing.

### 3. Comment ça marche `#comment-ca-marche`

- Verbatim reference copy: heading "Transparence totale en 3 étapes", its
  subtitle, and the 3 numbered cards (1 indigo / 2 emerald / 3 amber:
  "Inspectez les paramètres", "Obtenez votre Pass Joueur", "Jouez & Remportez
  les lots") with `border-t border-white/10` section separator.
- Replaces the current icon-card STEPS block (its copy is dropped).

### 4. Removed

- The bottom stats banner (games · platforms · inscriptions) — the reference
  doesn't have it; footer follows the how-it-works section.

### Kept as-is

- Navbar, Footer, routing, auth, skeletons, `ErrorBox`, `Reveal` animations,
  existing 4-query load, 12-item limit.

## Verification

1. `npm run build` in `frontend/` (runs `tsc -b && vite build`) must pass.
2. `npm run dev` + Playwright screenshot of `/`: compare section-by-section
   against the reference file opened side by side.
3. Filters/tabs/search exercised in the browser; countdown ticks; no console
   errors.
