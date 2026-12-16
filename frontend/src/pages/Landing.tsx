import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck, Ticket, Users, CalendarClock } from 'lucide-react';
import { api } from '../lib/api';
import type { Game, Paginated, Platform, TournamentSummary } from '../types';
import { TournamentCard } from '../components/chrome';
import { Spinner, ErrorBox } from '../components/ui';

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
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.15),transparent_60%)]" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-12 text-center">
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-full px-4 py-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Plateforme de tournois esport
          </p>
          <h1 className="mt-6 font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold text-white tracking-tight leading-[1.08]">
            La scène des <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-emerald-400">compétitions</span>
          </h1>
          <p className="mt-5 text-lg text-slate-400 max-w-2xl mx-auto">
            Inscrivez-vous aux plus grands tournois, formez votre équipe et décrochez votre Player Pass.
            Tout est vérifié, transparent et centralisé.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link to="/tournois" className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold px-6 py-3 rounded-xl transition-colors">
              Explorer les tournois <ArrowRight size={18} />
            </Link>
            <Link to="/faq" className="inline-flex items-center gap-2 border border-white/15 hover:border-white/30 text-slate-200 px-6 py-3 rounded-xl transition-colors">
              Comment ça marche ?
            </Link>
          </div>
        </div>
      </section>

      {/* Spotlight */}
      {loading && <Spinner label="Chargement des tournois…" />}
      {Boolean(error) && <div className="max-w-7xl mx-auto px-4"><ErrorBox error={error} /></div>}
      {!loading && spotlight && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-8">
          <Link to={`/tournois/${spotlight.slug}`} className="group relative block rounded-3xl overflow-hidden border border-white/10">
            <div className="absolute inset-0 bg-gradient-to-r from-indigo-950/80 via-arena-card/60 to-transparent" />
            <div className="relative p-8 sm:p-12">
              <p className="text-xs font-semibold uppercase tracking-widest text-gold-400">Tournoi à la une</p>
              <h2 className="mt-3 font-display text-3xl sm:text-4xl font-extrabold text-white group-hover:text-indigo-200 transition-colors">
                {spotlight.title}
              </h2>
              {spotlight.subtitle && <p className="mt-3 text-slate-300 max-w-xl">{spotlight.subtitle}</p>}
              <div className="mt-5 flex flex-wrap gap-4 text-sm text-slate-300">
                <span className="flex items-center gap-1.5"><CalendarClock size={15} className="text-indigo-400" />
                  {spotlight.startsAt ? new Date(spotlight.startsAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Date à définir'}</span>
                <span className="flex items-center gap-1.5"><Users size={15} className="text-emerald-400" /> {spotlight.spotsTaken}/{spotlight.maxParticipants} participants</span>
              </div>
              <span className="mt-6 inline-flex items-center gap-2 bg-white/10 group-hover:bg-indigo-600 text-white font-semibold px-5 py-2.5 rounded-lg transition-colors">
                Voir le tournoi <ArrowRight size={16} />
              </span>
            </div>
          </Link>
        </section>
      )}

      {/* Steps */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-white text-center">Transparence totale en 3 étapes</h2>
        <div className="mt-10 grid sm:grid-cols-3 gap-5">
          {[
            { icon: Users, title: 'Inscrivez-vous', desc: 'Choisissez un tournoi, renseignez votre pseudo en jeu et validez. Les places sont garanties par notre système transactionnel.' },
            { icon: Ticket, title: 'Recevez votre Player Pass', desc: 'Chaque inscription confirmée génère un Pass unique (AH-XXXXXX), vérifiable par les organisateurs le jour J.' },
            { icon: ShieldCheck, title: 'Jouez & suivez', desc: 'Check-in, matchs en direct, classements et résultats publiés. Zéro fraude, zéro approximations.' },
          ].map((s) => (
            <div key={s.title} className="rounded-2xl border border-white/10 bg-arena-card/60 p-6">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/15 flex items-center justify-center">
                <s.icon size={20} className="text-indigo-400" />
              </div>
              <h3 className="mt-4 font-display font-bold text-white">{s.title}</h3>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Featured grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-10">
        <div className="flex items-center justify-between mb-6">
          <h2 className="font-display text-2xl font-bold text-white">Tournois à la une</h2>
          <Link to="/tournois" className="text-sm font-semibold text-indigo-400 hover:text-indigo-300">Tout voir →</Link>
        </div>
        {loading ? <Spinner /> : featured.length === 0 ? (
          <p className="text-slate-400 text-center py-10">Aucun tournoi à la une pour le moment.</p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {featured.slice(0, 6).map((t) => <TournamentCard key={t.id} t={t} />)}
          </div>
        )}
        <div className="mt-8 rounded-2xl border border-white/10 bg-arena-card/60 p-6 text-center">
          <p className="text-slate-300">
            <span className="font-semibold text-white">{games.length}</span> jeux · <span className="font-semibold text-white">{platforms.length}</span> plateformes · inscriptions 100% vérifiées
          </p>
        </div>
      </section>
    </div>
  );
}
