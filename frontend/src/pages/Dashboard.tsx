import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ticket, ArrowRight } from 'lucide-react';
import { api } from '../lib/api';
import type { Registration } from '../types';
import { PageHeader, Spinner, ErrorBox, EmptyState } from '../components/ui';
import { StatusBadge } from '../components/chrome';

export default function Dashboard() {
  const [regs, setRegs] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api<Registration[]>('/registrations/mine')
      .then(setRegs).catch(setError).finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <PageHeader title="Mon espace" subtitle="Vos inscriptions et Player Pass" />
      {loading ? <Spinner /> : error ? <ErrorBox error={error} /> : regs.length === 0 ? (
        <EmptyState title="Aucune inscription" hint="Parcourez les tournois et rejoignez votre première compétition."
          >
          <Link to="/tournois" className="mt-4 inline-flex items-center gap-2 text-indigo-400 hover:text-indigo-300 text-sm font-semibold">
            Explorer les tournois <ArrowRight size={15} />
          </Link>
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {regs.map((r) => (
            <div key={r.id} className="rounded-xl border border-white/10 bg-arena-card/60 p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-semibold text-white truncate">{r.tournamentTitle ?? `Tournoi #${r.tournamentId}`}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {r.kind === 'team' ? 'Équipe' : 'Solo'} · inscrite le {r.registeredAt ? new Date(r.registeredAt).toLocaleDateString('fr-FR') : '—'}
                </p>
              </div>
              <div className="flex items-center gap-4">
                <StatusBadge status={r.status} />
                {r.passCode && (
                  <span className="flex items-center gap-1.5 font-mono text-sm font-bold text-gold-300 bg-gold-500/10 border border-gold-500/30 rounded-lg px-3 py-1.5">
                    <Ticket size={14} /> {r.passCode}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
