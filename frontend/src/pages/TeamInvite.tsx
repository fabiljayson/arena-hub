import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { ErrorBox, Spinner } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';

interface Preview {
  team: { id: number; name: string; tag: string };
  status: string;
  inviteeEmail: string | null;
}

const STATUS_LABELS: Record<string, string> = {
  pending: 'En attente', accepted: 'Déjà acceptée', declined: 'Déjà refusée', expired: 'Expirée', cancelled: 'Annulée',
};

export default function TeamInvite() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<'accepted' | 'declined' | null>(null);

  const load = useCallback(() => {
    if (!token) { setError(new Error('Lien invalide')); return; }
    api<Preview>(`/teams/invitations/preview?token=${encodeURIComponent(token)}`, { auth: false })
      .then(setPreview)
      .catch(setError);
  }, [token]);

  useEffect(() => { load(); }, [load]);

  async function respond(accept: boolean) {
    setBusy(true); setError(null);
    try {
      await api(`/teams/invitations/${encodeURIComponent(token)}/respond`, {
        method: 'POST', body: { accept },
      });
      setDone(accept ? 'accepted' : 'declined');
    } catch (e) { setError(e); } finally { setBusy(false); }
  }

  if (loading) return <div className="py-20"><Spinner /></div>;

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="rounded-2xl border border-white/10 bg-arena-card/70 p-8 text-center">
        {!user ? (
          <>
            <h1 className="font-display text-2xl font-extrabold text-white">Invitation d'équipe</h1>
            <p className="mt-2 text-sm text-slate-400">Connectez-vous pour répondre à cette invitation.</p>
            <Link to={`/connexion?redirect=${encodeURIComponent(`/teams/invite?token=${token}`)}`}
              className="mt-6 inline-block bg-indigo-600 hover:bg-indigo-500 text-white font-semibold px-6 py-3 rounded-xl transition-colors">
              Se connecter
            </Link>
          </>
        ) : done ? (
          <>
            <h1 className="font-display text-2xl font-extrabold text-white">
              {done === 'accepted' ? 'Invitation acceptée' : 'Invitation refusée'}
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              {done === 'accepted' ? `Vous avez rejoint ${preview?.team.name ?? 'l\'équipe'}.` : 'Aucun changement effectué.'}
            </p>
            <button onClick={() => navigate('/tableau-de-bord')} className="mt-6 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold px-6 py-3 rounded-xl transition-colors">
              Tableau de bord
            </button>
          </>
        ) : error && !preview ? (
          <>
            <h1 className="font-display text-2xl font-extrabold text-white">Invitation introuvable</h1>
            <div className="mt-4 text-left"><ErrorBox error={error} /></div>
          </>
        ) : !preview ? (
          <Spinner />
        ) : (
          <>
            <h1 className="font-display text-2xl font-extrabold text-white">Invitation d'équipe</h1>
            <p className="mt-3 text-slate-300">
              <span className="font-semibold text-white">{preview.team.name}</span>
              <span className="ml-2 text-indigo-400 font-mono text-sm">[{preview.team.tag}]</span>
            </p>
            {preview.inviteeEmail && (
              <p className="mt-1 text-xs text-slate-500">Envoyée à {preview.inviteeEmail}</p>
            )}
            {preview.status !== 'pending' ? (
              <p className="mt-6 text-sm text-amber-300">Cette invitation est {STATUS_LABELS[preview.status]?.toLowerCase() ?? preview.status}.</p>
            ) : (
              <div className="mt-6 flex gap-3">
                <button onClick={() => respond(true)} disabled={busy}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold py-3 rounded-xl transition-colors">
                  Rejoindre
                </button>
                <button onClick={() => respond(false)} disabled={busy}
                  className="flex-1 border border-white/15 hover:bg-white/5 disabled:opacity-50 text-slate-200 font-semibold py-3 rounded-xl transition-colors">
                  Refuser
                </button>
              </div>
            )}
            {Boolean(error) && <div className="mt-4 text-left"><ErrorBox error={error} /></div>}
          </>
        )}
      </div>
    </div>
  );
}
