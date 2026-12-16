import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Game, Paginated, Platform, TournamentStatus, TournamentSummary } from '../types';
import { TournamentCard } from '../components/chrome';
import { Spinner, EmptyState, ErrorBox, PageHeader } from '../components/ui';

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

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <PageHeader title="Explorer les concours" subtitle="Trouvez votre prochaine compétition : filtrez par jeu, plateforme, format et statut.">
        <input
          type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Rechercher un tournoi, un jeu…"
          className="w-full sm:w-96 rounded-xl border border-white/15 bg-arena-card/70 px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
        />
      </PageHeader>

      <div className="flex flex-wrap gap-3 mb-8">
        <select value={filters.status} onChange={(e) => { setFilters({ ...filters, status: e.target.value as TournamentStatus | '' }); setPage(1); }}
          className="rounded-lg border border-white/15 bg-arena-card px-3 py-2 text-sm text-slate-200">
          {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select value={filters.gameId} onChange={(e) => { setFilters({ ...filters, gameId: e.target.value }); setPage(1); }}
          className="rounded-lg border border-white/15 bg-arena-card px-3 py-2 text-sm text-slate-200">
          <option value="">Tous les jeux</option>
          {games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <select value={filters.platformId} onChange={(e) => { setFilters({ ...filters, platformId: e.target.value }); setPage(1); }}
          className="rounded-lg border border-white/15 bg-arena-card px-3 py-2 text-sm text-slate-200">
          <option value="">Toutes les plateformes</option>
          {platforms.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select value={filters.teamSize} onChange={(e) => { setFilters({ ...filters, teamSize: e.target.value }); setPage(1); }}
          className="rounded-lg border border-white/15 bg-arena-card px-3 py-2 text-sm text-slate-200">
          <option value="">Solo & équipes</option>
          <option value="1">Solo</option>
          <option value="2">Équipes (2+)</option>
        </select>
      </div>

      {loading ? <Spinner label="Recherche…" /> : error ? <ErrorBox error={error} onRetry={() => setPage((p) => p)} /> : (
        <>
          {data && data.items.length === 0 ? (
            <EmptyState title="Aucun tournoi ne correspond" hint="Essayez d'élargir vos filtres ou votre recherche." />
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {data?.items.map((t) => <TournamentCard key={t.id} t={t} />)}
            </div>
          )}
          {totalPages > 1 && (
            <div className="mt-10 flex items-center justify-center gap-3">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)}
                className="px-4 py-2 rounded-lg border border-white/15 text-sm disabled:opacity-40 hover:bg-white/5">← Précédent</button>
              <span className="text-sm text-slate-400">Page {page} / {totalPages}</span>
              <button disabled={page >= totalPages} onClick={() => setPage(page + 1)}
                className="px-4 py-2 rounded-lg border border-white/15 text-sm disabled:opacity-40 hover:bg-white/5">Suivant →</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
