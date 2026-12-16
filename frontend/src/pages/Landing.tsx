import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck, Ticket, Users, CalendarClock, Swords } from 'lucide-react';
import { api } from '../lib/api';
import type { Game, Paginated, Platform, TournamentSummary } from '../types';
import { TournamentCard, StatusBadge } from '../components/chrome';
import { ErrorBox } from '../components/ui';
import { Reveal, SkeletonCard } from '../components/primitives';
import { GameArt } from '../lib/gameAssets';

const STEPS = [
  { icon: Users, title: 'Inscrivez-vous', desc: 'Choisissez un tournoi, renseignez votre pseudo en jeu et validez. Les places sont garanties par notre système transactionnel.' },
  { icon: Ticket, title: 'Recevez votre Player Pass', desc: 'Chaque inscription confirmée génère un Pass unique (AH-XXXXXX), vérifiable par les organisateurs le jour J.' },
  { icon: ShieldCheck, title: 'Jouez & suivez', desc: 'Check-in, matchs en direct, classements et résultats publiés. Zéro fraude, zéro approximations.' },
];

export default function Landing() {
  const [featured, setFeatured] = useState<TournamentSummary[]>([]);
  const [games, setGames] = useState<Game[]>([]);
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    Promise.all([
      api<Paginated<TournamentSummary>>('/tournaments?featured=true&limit=6'),
      api<Game[]>('/catalog/games'),
      api<Platform[]>('/catalog/platforms'),
    ]).then(([t, g, p]) => {
      setFeatured(t.items); setGames(g); setPlatforms(p);
    }).catch(setError).finally(() => setLoading(false));
  }, []);

  const spotlight = featured[0];

  return (
    <div>
      {/* ── Hero ─────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        {/* Atmosphère d'arène : halos + grille dérivante */}
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[500px] rounded-full bg-indigo-600/20 blur-[120px]" />
          <div className="absolute top-20 -left-40 w-[420px] h-[420px] rounded-full bg-emerald-500/10 blur-[100px] animate-float-slow" />
          <div className="absolute top-32 -right-40 w-[420px] h-[420px] rounded-full bg-indigo-500/10 blur-[100px] animate-float-slow" style={{ animationDelay: '-4.5s' }} />
          <div
            className="absolute inset-0 opacity-[0.13] animate-grid-drift"
            style={{
              backgroundImage:
                'linear-gradient(rgba(148,163,184,0.35) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.35) 1px, transparent 1px)',
              backgroundSize: '48px 48px',
              maskImage: 'radial-gradient(ellipse 80% 60% at 50% 0%, black 30%, transparent 75%)',
              WebkitMaskImage: 'radial-gradient(ellipse 80% 60% at 50% 0%, black 30%, transparent 75%)',
            }}
          />
          <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-arena-bg to-transparent" />
        </div>

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-20 pb-16 text-center">
          <Reveal>
            <p className="inline-flex items-center gap-2.5 text-xs font-semibold tracking-wide text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-full px-4 py-1.5 backdrop-blur">
              <span className="live-dot"><span className="relative inline-flex w-2 h-2 rounded-full bg-emerald-400" /></span>
              Plateforme de tournois esport
            </p>
          </Reveal>
          <Reveal delay={1}>
            <h1 className="mt-7 font-display text-4xl sm:text-6xl lg:text-7xl font-extrabold text-white tracking-tight leading-[1.05]">
              La scène des<br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 via-indigo-300 to-emerald-400">
                compétitions
              </span>
            </h1>
          </Reveal>
          <Reveal delay={2}>
            <p className="mt-6 text-lg text-slate-400 max-w-2xl mx-auto leading-relaxed">
              Inscrivez-vous aux plus grands tournois, formez votre équipe et décrochez votre Player Pass.
              Tout est vérifié, transparent et centralisé.
            </p>
          </Reveal>
          <Reveal delay={3}>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
              <Link to="/tournois" className="btn btn-primary btn-lg">
                Explorer les tournois <ArrowRight size={18} />
              </Link>
              <Link to="/faq" className="btn btn-ghost btn-lg">
                Comment ça marche ?
              </Link>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ── Spotlight ────────────────────────────────────────────── */}
      {loading && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-8">
          <SkeletonCard className="h-56" />
        </section>
      )}
      {Boolean(error) && <div className="max-w-7xl mx-auto px-4"><ErrorBox error={error} /></div>}
      {!loading && spotlight && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-10">
          <Reveal>
            <Link
              to={`/tournois/${spotlight.slug}`}
              className="group relative block rounded-3xl overflow-hidden border border-white/10 bg-arena-card card-hover"
            >
              {/* halo décoratif */}
              <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-indigo-600/25 blur-[90px] group-hover:bg-indigo-500/35 transition-colors duration-500" aria-hidden="true" />
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_left,rgba(99,102,241,0.18),transparent_55%)]" aria-hidden="true" />
              <GameArt slug={spotlight.gameSlug} name={spotlight.gameName} variant="banner"
                className="absolute inset-y-0 right-0 w-full sm:w-3/5 opacity-30 sm:opacity-40 [mask-image:linear-gradient(to_right,transparent,black_35%)]"
                imgClassName="object-cover object-right transition-transform duration-700 group-hover:scale-105" />
              <div className="relative p-8 sm:p-12 lg:p-14">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-gold-400">
                    <Swords size={13} /> Tournoi à la une
                  </span>
                  <StatusBadge status={spotlight.status} />
                </div>
                <h2 className="mt-4 font-display text-3xl sm:text-5xl font-extrabold text-white group-hover:text-indigo-200 transition-colors leading-tight max-w-3xl">
                  {spotlight.title}
                </h2>
                {spotlight.subtitle && (
                  <p className="mt-4 text-slate-300/90 max-w-2xl text-base sm:text-lg leading-relaxed">{spotlight.subtitle}</p>
                )}
                <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-slate-300">
                  <span className="flex items-center gap-2">
                    <CalendarClock size={16} className="text-indigo-400" />
                    {spotlight.startsAt
                      ? new Date(spotlight.startsAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
                      : 'Date à définir'}
                  </span>
                  <span className="flex items-center gap-2">
                    <Users size={16} className="text-emerald-400" />
                    {spotlight.spotsTaken}/{spotlight.maxParticipants} participants
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-white/5 border border-white/10 text-xs">{spotlight.gameName}</span>
                  <span className="px-2.5 py-1 rounded-md bg-white/5 border border-white/10 text-xs">{spotlight.platformName}</span>
                </div>
                <span className="mt-8 inline-flex items-center gap-2 bg-indigo-600 group-hover:bg-indigo-500 text-white font-semibold px-6 py-3 rounded-xl transition-all duration-200 group-hover:shadow-[0_8px_24px_-8px_rgba(99,102,241,0.6)]">
                  Voir le tournoi <ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-0.5" />
                </span>
              </div>
            </Link>
          </Reveal>
        </section>
      )}

      {/* ── Étapes ───────────────────────────────────────────────── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <Reveal>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white text-center">
            Transparence totale en <span className="text-indigo-400">3 étapes</span>
          </h2>
          <p className="mt-3 text-slate-400 text-center max-w-xl mx-auto text-sm">
            Du clic à la victoire, chaque étape est vérifiée et tracée.
          </p>
        </Reveal>
        <div className="mt-10 grid sm:grid-cols-3 gap-5">
          {STEPS.map((s, i) => (
            <Reveal key={s.title} delay={i as 0 | 1 | 2}>
              <div className="group relative h-full rounded-2xl border border-white/10 bg-arena-card/60 p-6 card-hover overflow-hidden">
                <span className="absolute top-4 right-5 font-display text-4xl font-extrabold text-white/[0.06] select-none" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-500/20 to-emerald-500/10 border border-indigo-500/20 flex items-center justify-center group-hover:border-indigo-400/40 transition-colors">
                  <s.icon size={20} className="text-indigo-400" />
                </div>
                <h3 className="mt-4 font-display font-bold text-white">{s.title}</h3>
                <p className="mt-2 text-sm text-slate-400 leading-relaxed">{s.desc}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── Grille featured ──────────────────────────────────────── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <Reveal>
          <div className="flex items-center justify-between mb-7">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">Tournois à la une</h2>
              <p className="mt-1 text-sm text-slate-500">Sélectionnés par la communauté et les organisateurs</p>
            </div>
            <Link to="/tournois" className="hidden sm:inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-400 hover:text-indigo-300 transition-colors">
              Tout voir <ArrowRight size={15} />
            </Link>
          </div>
        </Reveal>
        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        ) : featured.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 py-16 text-center">
            <Swords size={32} className="mx-auto text-slate-600 mb-3" />
            <p className="text-slate-300 font-semibold">Aucun tournoi à la une pour le moment</p>
            <p className="mt-1 text-sm text-slate-500">Les prochains événements arrivent bientôt.</p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {featured.slice(0, 6).map((t, i) => (
              <Reveal key={t.id} delay={(i % 3) as 0 | 1 | 2}>
                <TournamentCard t={t} />
              </Reveal>
            ))}
          </div>
        )}
        <Reveal>
          <div className="mt-10 rounded-2xl border border-white/10 bg-gradient-to-r from-arena-card to-arena-elevated/40 p-6 sm:p-8 text-center">
            <p className="text-slate-300 text-sm sm:text-base">
              <span className="font-display font-extrabold text-white text-lg">{games.length}</span> jeux ·{' '}
              <span className="font-display font-extrabold text-white text-lg">{platforms.length}</span> plateformes ·{' '}
              <span className="text-emerald-400 font-semibold">inscriptions 100% vérifiées</span>
            </p>
            <Link to="/tournois" className="sm:hidden mt-4 inline-flex btn btn-ghost btn-sm">Voir tous les tournois</Link>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
