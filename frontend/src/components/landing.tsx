import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, Gamepad2, Search, SearchX, ShieldCheck, SlidersHorizontal, Sparkles, Timer, Zap } from 'lucide-react';
import { countdownParts, countdownTarget, filterExplorer, fmtMoney, prizeTotalLabel, spotsFillPct, tabCounts, type ExplorerTab } from '../lib/landing';
import type { Platform, TournamentDetail, TournamentSummary } from '../types';
import { StatusBadge } from './chrome';
import { Reveal, SkeletonCard } from './primitives';
import { GameArt } from '../lib/gameAssets';

// ── Countdown ──
export function CountdownBoxes({ target }: { target: string }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const targetMs = new Date(target).getTime();
  if (Number.isNaN(targetMs) || targetMs - now <= 0) {
    return (
      <div className="grid grid-cols-4 gap-2.5 text-center">
        <div className="col-span-4 py-3 rounded-xl bg-white/5 text-xs font-bold text-slate-400 uppercase tracking-wider">
          Échéance atteinte / En cours
        </div>
      </div>
    );
  }

  const { days, hours, minutes, seconds } = countdownParts(targetMs, now);
  const boxes = [
    { value: days, label: 'Jours', className: 'text-white' },
    { value: hours, label: 'Heures', className: 'text-white' },
    { value: minutes, label: 'Min', className: 'text-white' },
    { value: seconds, label: 'Sec', className: 'text-indigo-300', highlighted: true },
  ];

  return (
    <div className="grid grid-cols-4 gap-2.5 text-center">
      {boxes.map((box) => (
        <div
          key={box.label}
          className={box.highlighted
            ? 'p-2.5 rounded-xl bg-indigo-500/15 border border-indigo-500/30'
            : 'p-2.5 rounded-xl bg-white/5 border border-white/10'}
        >
          <div className={`font-display text-xl sm:text-2xl font-extrabold ${box.className}`}>
            {String(box.value).padStart(2, '0')}
          </div>
          <div className={`text-[10px] uppercase ${box.highlighted ? 'text-indigo-300' : 'text-slate-400'}`}>
            {box.label}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Hero spotlight ──
export function HeroSpotlight({ featured, detail }: { featured?: TournamentSummary; detail: TournamentDetail | null }) {
  if (!featured) {
    return (
      <div className="p-10 rounded-3xl bg-arena-card border border-white/10 text-center text-slate-400">
        Aucun concours disponible pour le moment.<br />
        Explorez le catalogue pour voir les prochaines compétitions.
        <Link to="/tournois" className="btn btn-primary btn-sm mt-4">Voir le catalogue</Link>
      </div>
    );
  }

  const target = countdownTarget(featured);
  const spotsLeft = Math.max(0, featured.maxParticipants - featured.spotsTaken);
  const prizeTotal = prizeTotalLabel(detail?.prizes, detail?.currency ?? featured.currency) ?? 'À découvrir';

  return (
    <div className="relative rounded-3xl overflow-hidden border border-white/15 bg-arena-card shadow-2xl">
      <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-indigo-600/25 blur-[90px]" aria-hidden="true" />
      <GameArt
        slug={featured.gameSlug}
        name={featured.gameName}
        variant="banner"
        className="absolute inset-y-0 right-0 w-full sm:w-3/5 opacity-30 sm:opacity-40 [mask-image:linear-gradient(to_right,transparent,black_35%)]"
        imgClassName="object-cover object-right"
      />

      <div className="relative z-10 p-6 sm:p-10 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-500 text-white shadow-lg shadow-indigo-500/30 inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> CONCOURS À LA UNE
            </span>
            <StatusBadge status={featured.status} />
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-white/10 text-slate-200 border border-white/10">
              {featured.gameName} • {featured.platformName}
            </span>
          </div>

          <h1 className="font-display text-3xl sm:text-5xl lg:text-6xl font-extrabold text-white tracking-tight leading-[1.08]">
            {featured.title}
          </h1>
          {featured.subtitle && (
            <p className="text-slate-300 text-base sm:text-lg max-w-2xl leading-relaxed">
              {featured.subtitle}
            </p>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
            <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Dotation Totale</div>
              <div className="font-display text-lg sm:text-xl font-bold text-amber-400 mt-0.5 truncate">{prizeTotal}</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Format & Mode</div>
              <div className="font-display text-base sm:text-lg font-bold text-white mt-0.5 truncate">
                {featured.format.replace(/_/g, ' ')} • {featured.teamSize > 1 ? `Équipes ×${featured.teamSize}` : 'Solo'}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1 p-3.5 rounded-2xl bg-white/5 border border-white/10">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Participation</div>
              <div className="font-display text-lg sm:text-xl font-bold text-emerald-400 mt-0.5 truncate">
                {fmtMoney(featured.entryFeeCents, featured.currency)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3.5 pt-2">
            <Link
              to={`/tournois/${featured.slug}`}
              className="px-6 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm sm:text-base shadow-xl shadow-emerald-500/20 transition inline-flex items-center gap-2"
            >
              <Zap className="w-5 h-5" /> Rejoindre le concours
            </Link>
            <a
              href="#concours"
              className="px-6 py-3.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-sm sm:text-base transition inline-flex items-center gap-2"
            >
              <SlidersHorizontal className="w-4 h-4" /> Explorer les concours
            </a>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="p-6 rounded-3xl glass border border-white/15 space-y-6 animate-[float-slow_9s_ease-in-out_infinite]">
            {target && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Clôture / Coup d'envoi</span>
                  <Timer className="w-5 h-5 text-indigo-400" />
                </div>
                <CountdownBoxes target={target} />
              </>
            )}

            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-300">{featured.spotsTaken} / {featured.maxParticipants} inscrits</span>
                <span className={spotsLeft <= 5 ? 'text-rose-400' : 'text-emerald-400'}>
                  {spotsLeft} places restantes
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all duration-500"
                  style={{ width: `${spotsFillPct(featured)}%` }}
                />
              </div>
            </div>

            {detail?.anticheatPolicy && (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{detail.anticheatPolicy}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Explorer ──
export function CountdownInline({ target }: { target: string }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const targetMs = new Date(target).getTime();
  if (Number.isNaN(targetMs) || targetMs - now <= 0) {
    return <span className="text-slate-500">Clôturé</span>;
  }

  const { days, hours, minutes, seconds } = countdownParts(targetMs, now);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <span>
      {days > 0 ? `${days}j ${pad(hours)}h ${pad(minutes)}m` : `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`}
    </span>
  );
}

const EXPLORER_TABS: { id: ExplorerTab; label: string }[] = [
  { id: 'all', label: 'Tous' },
  { id: 'active', label: 'En cours' },
  { id: 'upcoming', label: 'À venir' },
  { id: 'finished', label: 'Terminés' },
];

export function ExplorerSection({ items, platforms, loading }: { items: TournamentSummary[]; platforms: Platform[]; loading: boolean }) {
  const [search, setSearch] = useState('');
  const [platform, setPlatform] = useState('all');
  const [tab, setTab] = useState<ExplorerTab>('all');
  const filtered = filterExplorer(items, { search, platform, tab });
  const counts = tabCounts(items);

  return (
    <section id="concours" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-semibold mb-3">
            <Gamepad2 className="w-3.5 h-3.5" /> CATALOGUE DES ARÈNES
          </div>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">Explorez les concours</h2>
          <p className="text-slate-400 mt-1 text-sm sm:text-base">
            Cliquez sur n'importe quel concours pour consulter l'ensemble de ses paramètres, lots et règlements.
          </p>
        </div>

        <div className="flex flex-col gap-3 w-full lg:w-auto">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un jeu, concours..."
                aria-label="Rechercher un concours"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-arena-card border border-white/10 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 transition"
              />
            </div>
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
              aria-label="Filtrer par plateforme"
              className="px-4 py-2.5 rounded-xl bg-arena-card border border-white/10 text-sm text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              <option value="all">Toutes plateformes</option>
              {platforms.map((p) => (
                <option key={p.id} value={p.name}>{p.name}</option>
              ))}
            </select>
          </div>
          <Link to="/tournois" className="hidden sm:inline-flex self-end items-center gap-1.5 text-sm font-semibold text-indigo-400 hover:text-indigo-300 transition">
            Tout voir <ArrowRight size={15} />
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-8">
        {EXPLORER_TABS.map(({ id, label }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => setTab(id)}
              className={active
                ? 'px-4 py-2 rounded-xl text-sm font-semibold transition bg-white text-slate-950 shadow-md'
                : 'px-4 py-2 rounded-xl text-sm font-semibold transition bg-arena-card text-slate-300 border border-white/10 hover:bg-white/10'}
            >
              {id === 'active' && <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 mr-1.5 animate-pulse" />}
              {id === 'upcoming' && <span className="inline-block w-2 h-2 rounded-full bg-amber-400 mr-1.5" />}
              {label} <span className="opacity-70 ml-1">{counts[id]}</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {loading ? (
          Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)
        ) : filtered.length === 0 ? (
          <div className="col-span-full py-16 text-center rounded-3xl bg-arena-card/50 border border-white/10">
            <SearchX className="w-12 h-12 text-slate-500 mx-auto mb-3" />
            <h3 className="font-display text-xl font-bold text-white">Aucun concours trouvé</h3>
            <p className="text-slate-400 text-sm mt-1">Essayez de modifier vos filtres ou votre recherche.</p>
          </div>
        ) : (
          filtered.map((t) => <ExplorerCard key={t.id} t={t} />)
        )}
      </div>
    </section>
  );
}

function ExplorerCard({ t }: { t: TournamentSummary }) {
  const spotsLeft = Math.max(0, t.maxParticipants - t.spotsTaken);
  const target = countdownTarget(t);
  const startDate = t.registrationOpensAt ?? t.startsAt;
  const startTime = startDate ? new Date(startDate).getTime() : Number.NaN;
  const startLabel = Number.isNaN(startTime)
    ? 'Date à définir'
    : new Date(startTime).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <Link
      to={`/tournois/${t.slug}`}
      className="group rounded-3xl bg-arena-card border border-white/10 hover:border-indigo-500/50 transition-all duration-300 flex flex-col overflow-hidden shadow-lg hover:shadow-indigo-500/10 hover:-translate-y-1"
    >
      <div className="relative h-36 p-5 flex flex-col justify-between">
        {t.bannerUrl ? (
          <img src={t.bannerUrl} alt={`${t.gameName} — ${t.title}`} loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
        ) : (
          <div className="absolute inset-0">
            <GameArt slug={t.gameSlug} name={t.gameName} variant="banner" className="w-full h-full" imgClassName="object-cover" />
          </div>
        )}
        <div className="relative z-10 flex items-center justify-between gap-2">
          <StatusBadge status={t.status} />
          <span className="px-2.5 py-1 rounded-lg bg-black/50 backdrop-blur-md text-[11px] font-bold text-white border border-white/10">
            {t.platformName}
          </span>
        </div>
        <div className="relative z-10 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-indigo-200 bg-black/40 px-2.5 py-1 rounded-lg backdrop-blur-sm">
            {t.gameName}
          </span>
        </div>
      </div>

      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
        <div>
          <h3 className="font-display text-xl font-bold text-white group-hover:text-indigo-300 transition line-clamp-1">{t.title}</h3>
          {t.subtitle && <p className="text-slate-400 text-sm mt-1.5 line-clamp-2 leading-relaxed">{t.subtitle}</p>}
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <div className="p-2.5 rounded-xl bg-white/5 border border-white/5">
            <div className="text-[10px] uppercase text-slate-400 font-semibold">Début</div>
            <div className="text-sm font-bold text-white truncate mt-0.5">{startLabel}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-white/5 border border-white/5">
            <div className="text-[10px] uppercase text-slate-400 font-semibold">Format / Entrée</div>
            <div className="text-sm font-bold text-white truncate mt-0.5">
              {t.format.replace(/_/g, ' ')} • {fmtMoney(t.entryFeeCents, t.currency)}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-indigo-400" />
              {target ? <CountdownInline target={target} /> : 'Date à définir'}
            </span>
            <span className="font-semibold text-slate-300">{t.spotsTaken}/{t.maxParticipants}</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full ${t.status === 'completed' ? 'bg-slate-500' : 'bg-indigo-500'}`}
              style={{ width: `${spotsFillPct(t)}%` }}
            />
          </div>
        </div>

        <div className="pt-2 flex items-center gap-2.5">
          <span className="flex-1 py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-semibold text-white transition text-center">
            Paramètres
          </span>
          {t.status !== 'completed' && spotsLeft > 0 ? (
            <span className="py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-bold text-white transition inline-flex items-center gap-1.5">
              Participer <ArrowRight className="w-3.5 h-3.5" />
            </span>
          ) : (
            <span className="py-2.5 px-4 rounded-xl bg-slate-800 text-sm font-semibold text-slate-400">
              {t.status === 'completed' ? 'Palmarès' : 'Complet'}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

// ── How it works ──
const HOW_STEPS = [
  {
    number: '1',
    title: 'Inspectez les paramètres',
    description: "Consultez d'un coup d'œil la dotation exacte, le format (Solo, Duo, Squad), les plateformes éligibles, le système anti-triche et le calendrier complet.",
    border: 'hover:border-indigo-500/40',
    badge: 'bg-indigo-500/15 text-indigo-400',
    delay: 0,
  },
  {
    number: '2',
    title: 'Obtenez votre Pass Joueur',
    description: 'Remplissez votre pseudo en jeu et votre contact en moins de 20 secondes. Votre ticket unique est généré immédiatement et sauvegardé dans votre espace.',
    border: 'hover:border-emerald-500/40',
    badge: 'bg-emerald-500/15 text-emerald-400',
    delay: 1,
  },
  {
    number: '3',
    title: 'Jouez & Remportez les lots',
    description: "Présentez-vous à l'heure du check-in indiqué dans la timeline du concours, affrontez vos adversaires sous arbitrage officiel et recevez vos récompenses.",
    border: 'hover:border-amber-500/40',
    badge: 'bg-amber-500/15 text-amber-400',
    delay: 2,
  },
] as const;

export function HowItWorks() {
  return (
    <section id="comment-ca-marche" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 border-t border-white/10">
      <Reveal>
        <div className="text-center max-w-2xl mx-auto mb-12">
          <h2 className="font-display text-3xl font-bold text-white">Transparence totale en 3 étapes</h2>
          <p className="text-slate-400 mt-2 text-sm sm:text-base">
            Une expérience fluide pensée pour les joueurs exigeants : aucun paramètre caché, des règles claires et une validation instantanée.
          </p>
        </div>
      </Reveal>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {HOW_STEPS.map((step) => (
          <Reveal key={step.title} delay={step.delay}>
            <div className={`p-6 rounded-2xl bg-arena-card border border-white/10 ${step.border} transition h-full`}>
              <div className={`w-12 h-12 rounded-xl ${step.badge} flex items-center justify-center mb-4 font-display font-bold text-xl`}>
                {step.number}
              </div>
              <h3 className="font-display text-xl font-bold text-white mb-2">{step.title}</h3>
              <p className="text-sm text-slate-400 leading-relaxed">{step.description}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
