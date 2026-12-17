import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Paginated, Platform, TournamentDetail, TournamentSummary } from '../types';
import { ErrorBox } from '../components/ui';
import { Reveal, SkeletonCard } from '../components/primitives';
import { ExplorerSection, HeroSpotlight, HowItWorks } from '../components/landing';

export default function Landing() {
  const [featured, setFeatured] = useState<TournamentSummary[]>([]);
  const [all, setAll] = useState<TournamentSummary[]>([]);
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [detail, setDetail] = useState<TournamentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    Promise.all([
      api<Paginated<TournamentSummary>>('/tournaments?featured=true&limit=1'),
      api<Paginated<TournamentSummary>>('/tournaments?limit=12'),
      api<unknown>('/catalog/games'),
      api<Platform[]>('/catalog/platforms'),
    ]).then(([f, t, , p]) => {
      setFeatured(f.items); setAll(t.items); setPlatforms(p);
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
      {!error && <ExplorerSection items={all} platforms={platforms} loading={loading} />}
      {!error && <HowItWorks />}
    </div>
  );
}
