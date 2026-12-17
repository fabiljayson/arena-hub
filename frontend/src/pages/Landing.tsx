import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck, Ticket, Users, Swords } from 'lucide-react';
import { api } from '../lib/api';
import type { Game, Paginated, Platform, TournamentDetail, TournamentSummary } from '../types';
import { TournamentCard } from '../components/chrome';
import { ErrorBox } from '../components/ui';
import { Reveal, SkeletonCard } from '../components/primitives';
import { HeroSpotlight } from '../components/landing';

const STEPS = [
  { icon: Users, title: 'Inscrivez-vous', desc: 'Choisissez un tournoi, renseignez votre pseudo en jeu et validez. Les places sont garanties par notre système transactionnel.' },
  { icon: Ticket, title: 'Recevez votre Player Pass', desc: 'Chaque inscription confirmée génère un Pass unique (AH-XXXXXX), vérifiable par les organisateurs le jour J.' },
  { icon: ShieldCheck, title: 'Jouez & suivez', desc: 'Check-in, matchs en direct, classements et résultats publiés. Zéro fraude, zéro approximations.' },
];

export default function Landing() {
  const [featured, setFeatured] = useState<TournamentSummary[]>([]);
  const [all, setAll] = useState<TournamentSummary[]>([]);
  const [games, setGames] = useState<Game[]>([]);
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [detail, setDetail] = useState<TournamentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    Promise.all([
      api<Paginated<TournamentSummary>>('/tournaments?featured=true&limit=1'),
      api<Paginated<TournamentSummary>>('/tournaments?limit=12'),
      api<Game[]>('/catalog/games'),
      api<Platform[]>('/catalog/platforms'),
    ]).then(([f, t, g, p]) => {
      setFeatured(f.items); setAll(t.items); setGames(g); setPlatforms(p);
    }).catch(setError).finally(() => setLoading(false));
  }, []);

  const spotlight = featured[0];

  useEffect(() => {
    if (!spotlight) return;
    let cancelled = false;
    api<TournamentDetail>(`/tournaments/${spotlight.slug}`)
      .then((d) => { if (!cancelled) setDetail(d); })
      .catch(() => { if (!cancelled) setDetail(null); });
    return () => { cancelled = true; };
  }, [spotlight]);

  return (
    <div>
      {loading && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12">
          <SkeletonCard className="h-56" />
        </section>
      )}
      {Boolean(error) && <div className="max-w-7xl mx-auto px-4"><ErrorBox error={error} /></div>}
      {!loading && !error && (
        <section id="spotlight" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12">
          <Reveal>
            <HeroSpotlight featured={spotlight} detail={detail} />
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
                <div className="w-11 h-11 rounded-xl bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center group-hover:border-indigo-400/40 transition-colors">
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
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">Tous les tournois</h2>
              <p className="mt-1 text-sm text-slate-500">{all.length > 0 ? `${all.length}${all.length >= 12 ? '+' : ''} compétition${all.length > 1 ? 's' : ''} ouvertes sur la plateforme` : 'Les prochaines compétitions'}</p>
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
        ) : all.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 py-16 text-center">
            <Swords size={32} className="mx-auto text-slate-600 mb-3" />
            <p className="text-slate-300 font-semibold">Aucun tournoi pour le moment</p>
            <p className="mt-1 text-sm text-slate-500">Les prochains événements arrivent bientôt.</p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {all.map((t, i) => (
              <Reveal key={t.id} delay={(i % 3) as 0 | 1 | 2}>
                <TournamentCard t={t} />
              </Reveal>
            ))}
          </div>
        )}
        <Reveal>
          <div className="mt-10 rounded-2xl border border-white/10 bg-arena-card p-6 sm:p-8 text-center">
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
