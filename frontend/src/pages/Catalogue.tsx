import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Game, Paginated, Platform, TournamentStatus, TournamentSummary } from '../types';
import { TournamentCard } from '../components/chrome';
import { EmptyState, ErrorBox, PageHeader, inputCls, selectCls } from '../components/ui';
import { SkeletonCard } from '../components/primitives';

const STATUS_OPTIONS: { value: TournamentStatus | ''; label: string }[] = [
  { value: '', label: 'Tous les statuts' },
  { value: 'registration_open', label: 'Inscriptions ouvertes' },
  { value: 'in_progress', label: 'En cours' },
  { value: 'completed', label: 'Terminés' },
  { value: 'published', label: 'Publiés' },
];

export default function Catalogue() {
  const [games, setGames] = useState<Game[]>([]);
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [data, setData] = useState<Paginated<TournamentSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [filters, setFilters] = useState({ status: '' as TournamentStatus | '', gameId: '', platformId: '', teamSize: '' });
  const [page, setPage] = useState(1);

  useEffect(() => {
    const h = setTimeout(() => setDebounced(search), 350);
    return () => clearTimeout(h);
  }, [search]);

  useEffect(() => {
    Promise.all([api<Game[]>('/catalog/games'), api<Platform[]>('/catalog/platforms')])
      .then(([g, p]) => { setGames(g); setPlatforms(p); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: '12' });
    if (debounced) params.set('search', debounced);
    if (filters.status) params.set('status', filters.status);
    if (filters.gameId) params.set('gameId', filters.gameId);
    if (filters.platformId) params.set('platformId', filters.platformId);
    if (filters.teamSize) params.set('teamSize', filters.teamSize);
    api<Paginated<TournamentSummary>>(`/tournaments?${params}`)
      .then(setData).catch(setError).finally(() => setLoading(false));
  }, [debounced, filters, page]);

  const totalPages = data ? Math.ceil(data.total / data.limit) : 0;
  const hasFilters = Boolean(debounced || filters.status || filters.gameId || filters.platformId || filters.teamSize);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <PageHeader title="Explorer les concours" subtitle="Trouvez votre prochaine compétition : filtrez par jeu, plateforme, format et statut.">
        <div className="relative max-w-xl">
          <input
            type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Rechercher un tournoi, un jeu…"
            className={`${inputCls} !py-3 !rounded-xl`}
            aria-label="Rechercher un tournoi"
          />
        </div>
      </PageHeader>

      {/* Barre de filtres */}
      <div className="flex flex-wrap items-center gap-2.5 mb-8 rounded-2xl border border-white/10 bg-arena-card/50 backdrop-blur px-4 py-3">
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider mr-1">Filtres</span>
        <select value={filters.status} onChange={(e) => { setFilters({ ...filters, status: e.target.value as TournamentStatus | '' }); setPage(1); }}
          className={selectCls} aria-label="Filtrer par statut">
          {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select value={filters.gameId} onChange={(e) => { setFilters({ ...filters, gameId: e.target.value }); setPage(1); }}
          className={selectCls} aria-label="Filtrer par jeu">
          <option value="">Tous les jeux</option>
          {games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <select value={filters.platformId} onChange={(e) => { setFilters({ ...filters, platformId: e.target.value }); setPage(1); }}
          className={selectCls} aria-label="Filtrer par plateforme">
          <option value="">Toutes les plateformes</option>
          {platforms.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select value={filters.teamSize} onChange={(e) => { setFilters({ ...filters, teamSize: e.target.value }); setPage(1); }}
          className={selectCls} aria-label="Filtrer par format">
          <option value="">Solo & équipes</option>
          <option value="1">Solo</option>
          <option value="2">Équipes (2+)</option>
        </select>
        {hasFilters && (
          <button
            onClick={() => { setSearch(''); setDebounced(''); setFilters({ status: '', gameId: '', platformId: '', teamSize: '' }); setPage(1); }}
            className="ml-auto text-xs font-semibold text-indigo-400 hover:text-indigo-300 transition-colors"
          >
            Réinitialiser
          </button>
        )}
      </div>

      {/* Résultats */}
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 9 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      ) : Boolean(error) ? (
        <ErrorBox error={error} />
      ) : (
        <>
          {data && (
            <p className="mb-4 text-xs text-slate-500" aria-live="polite">
              {data.total} tournoi{data.total > 1 ? 's' : ''} trouvé{data.total > 1 ? 's' : ''}
            </p>
          )}
          {data && data.items.length === 0 ? (
            <EmptyState title="Aucun tournoi ne correspond" hint="Essayez d'élargir vos filtres ou votre recherche." />
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {data?.items.map((t) => <TournamentCard key={t.id} t={t} />)}
            </div>
          )}
          {totalPages > 1 && (
            <div className="mt-10 flex items-center justify-center gap-3">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="btn btn-ghost btn-sm" aria-label="Page précédente">
                ← Précédent
              </button>
              <span className="text-sm text-slate-400 tabular-nums">Page {page} / {totalPages}</span>
              <button disabled={page >= totalPages} onClick={() => setPage(page + 1)} className="btn btn-ghost btn-sm" aria-label="Page suivante">
                Suivant →
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
