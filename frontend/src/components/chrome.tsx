import { Link } from 'react-router-dom';
import { useState } from 'react';
import { Menu, X, Trophy, LayoutDashboard, LogOut, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { GameArt } from '../lib/gameAssets';

const STATUS_LABELS: Record<string, string> = {
  draft: 'Brouillon', published: 'Publié', registration_open: 'Inscriptions ouvertes',
  registration_closed: 'Inscriptions closes', check_in: 'Check-in', in_progress: 'En cours',
  completed: 'Terminé', archived: 'Archivé',
};

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    registration_open: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    in_progress: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30 animate-pulse',
    check_in: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    completed: 'bg-gold-500/15 text-gold-300 border-gold-500/30',
    published: 'bg-white/10 text-slate-300 border-white/15',
    registration_closed: 'bg-white/5 text-slate-400 border-white/10',
    draft: 'bg-white/5 text-slate-500 border-white/10',
    archived: 'bg-white/5 text-slate-500 border-white/10',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${styles[status] ?? styles.published}`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

export function TournamentCard({ t }: { t: import('../types').TournamentSummary }) {
  const spotsLeft = t.maxParticipants - t.spotsTaken;
  return (
    <Link
      to={`/tournois/${t.slug}`}
      className="group block rounded-2xl border border-white/10 bg-arena-card/80 backdrop-blur overflow-hidden card-hover hover:border-indigo-500/40"
    >
      <GameArt slug={t.gameSlug} name={t.gameName} variant="banner" alt={`${t.gameName} — ${t.title}`}
        className="h-36 sm:h-40" imgClassName="transition-transform duration-500 group-hover:scale-105" />
      <div className="p-5 pt-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300/80">{t.gameName}</p>
          <h3 className="mt-1 font-display font-bold text-white text-lg leading-snug group-hover:text-indigo-200 transition-colors truncate">
            {t.title}
          </h3>
        </div>
        {t.isFeatured && <Trophy size={16} className="text-gold-400 shrink-0 mt-1" />}
      </div>
      {t.subtitle && <p className="mt-1 text-sm text-slate-400 line-clamp-2">{t.subtitle}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-400">
        <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10">{t.platformName}</span>
        <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10">
          {t.teamSize > 1 ? `Équipes ×${t.teamSize}` : 'Solo'}
        </span>
        <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10">
          {t.format.replace(/_/g, ' ')}
        </span>
      </div>
      <div className="mt-4 flex items-center justify-between">
        <StatusBadge status={t.status} />
        <span className={`text-xs font-semibold ${spotsLeft <= 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
          {spotsLeft <= 0 ? 'Complet' : `${spotsLeft} place${spotsLeft > 1 ? 's' : ''}`}
        </span>
      </div>
      </div>
    </Link>
  );
}

export function Navbar() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const links = [
    { to: '/tournois', label: 'Tournois' },
    { to: '/faq', label: 'FAQ' },
    { to: '/contact', label: 'Contact' },
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-arena-bg/80 backdrop-blur-md">
      <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 font-display font-extrabold text-white text-lg tracking-tight">
          <img src="/logo.webp" alt="Arena Hub" className="w-8 h-8 rounded-lg object-cover" />
          ARENA<span className="text-indigo-400">HUB</span>
        </Link>
        <div className="hidden md:flex items-center gap-6 text-sm text-slate-300">
          {links.map((l) => (
            <Link key={l.to} to={l.to} className="hover:text-white transition-colors">{l.label}</Link>
          ))}
        </div>
        <div className="hidden md:flex items-center gap-3">
          {user ? (
            <>
              <Link to="/tableau-de-bord" className="flex items-center gap-2 text-sm text-slate-200 hover:text-white px-3 py-1.5 rounded-lg hover:bg-white/5">
                <LayoutDashboard size={15} /> {user.displayName}
              </Link>
              <button onClick={logout} className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5" title="Déconnexion">
                <LogOut size={16} />
              </button>
            </>
          ) : (
            <>
              <Link to="/connexion" className="text-sm text-slate-300 hover:text-white px-3 py-1.5">Connexion</Link>
              <Link to="/inscription" className="text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-500 px-4 py-2 rounded-lg transition-colors">
                Rejoindre
              </Link>
            </>
          )}
        </div>
        <button className="md:hidden p-2 text-slate-300" onClick={() => setOpen(!open)} aria-label="Menu">
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </nav>
      {open && (
        <div className="md:hidden border-t border-white/10 bg-arena-bg px-4 py-3 space-y-2">
          {links.map((l) => (
            <Link key={l.to} to={l.to} onClick={() => setOpen(false)} className="block py-2 text-slate-200">{l.label}</Link>
          ))}
          {user ? (
            <>
              <Link to="/tableau-de-bord" onClick={() => setOpen(false)} className="flex items-center gap-2 py-2 text-slate-200"><User size={15} /> {user.displayName}</Link>
              <button onClick={() => { setOpen(false); logout(); }} className="flex items-center gap-2 py-2 text-rose-300 w-full text-left"><LogOut size={15} /> Déconnexion</button>
            </>
          ) : (
            <div className="flex gap-3 pt-2">
              <Link to="/connexion" onClick={() => setOpen(false)} className="flex-1 text-center py-2 border border-white/15 rounded-lg">Connexion</Link>
              <Link to="/inscription" onClick={() => setOpen(false)} className="flex-1 text-center py-2 bg-indigo-600 rounded-lg font-semibold">Rejoindre</Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-white/10 mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid gap-8 md:grid-cols-3 text-sm">
        <div>
          <p className="flex items-center gap-2 font-display font-extrabold text-white text-lg">
            <img src="/logo.webp" alt="" className="w-7 h-7 rounded-lg object-cover" />
            ARENA<span className="text-indigo-400">HUB</span>
          </p>
          <p className="mt-2 text-slate-400">La vitrine officielle des jeux concours et tournois esport.</p>
        </div>
        <div>
          <p className="font-semibold text-slate-200 mb-2">Plateforme</p>
          <ul className="space-y-1.5 text-slate-400">
            <li><Link to="/tournois" className="hover:text-white">Tournois</Link></li>
            <li><Link to="/faq" className="hover:text-white">FAQ</Link></li>
            <li><Link to="/contact" className="hover:text-white">Contact</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-semibold text-slate-200 mb-2">Légal</p>
          <ul className="space-y-1.5 text-slate-400">
            <li><Link to="/legal/terms" className="hover:text-white">Conditions d'utilisation</Link></li>
            <li><Link to="/legal/privacy" className="hover:text-white">Politique de confidentialité</Link></li>
            <li><Link to="/legal/confidentiality" className="hover:text-white">Politique de confidentialité des données</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} ARENA HUB — Tous droits réservés.
      </div>
    </footer>
  );
}
