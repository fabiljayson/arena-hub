import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Users } from 'lucide-react';
import { api } from '../lib/api';
import { ErrorBox } from '../components/ui';
import { Button } from '../components/primitives';
import { AuthShell } from '../components/AuthShell';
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

  if (loading) {
    return (
      <AuthShell title="Invitation d'équipe">
        <div className="flex justify-center py-8">
          <div className="h-10 w-10 rounded-full border-2 border-indigo-500/30 border-t-indigo-500 animate-spin" aria-label="Chargement" />
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Invitation d'équipe" subtitle="Rejoignez une équipe ARENA HUB">
      {!user ? (
        <div className="text-center space-y-4">
          <Users className="mx-auto text-indigo-400" size={36} />
          <p className="text-sm text-slate-400">Connectez-vous pour répondre à cette invitation.</p>
          <Button className="w-full" onClick={() => navigate(`/connexion?redirect=${encodeURIComponent(`/teams/invite?token=${token}`)}`)}>
            Se connecter
          </Button>
        </div>
      ) : done ? (
        <div className="text-center space-y-4">
          <div className={`mx-auto w-14 h-14 rounded-2xl flex items-center justify-center ${done === 'accepted' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-white/5 text-slate-400'}`}>
            <Users size={26} />
          </div>
          <h2 className="font-display text-xl font-extrabold text-white">
            {done === 'accepted' ? 'Invitation acceptée' : 'Invitation refusée'}
          </h2>
          <p className="text-sm text-slate-400">
            {done === 'accepted' ? `Vous avez rejoint ${preview?.team.name ?? 'l\'équipe'}.` : 'Aucun changement effectué.'}
          </p>
          <Button className="w-full" onClick={() => navigate('/tableau-de-bord')}>
            Tableau de bord
          </Button>
        </div>
      ) : error && !preview ? (
        <div>
          <h2 className="font-display text-xl font-extrabold text-white mb-4">Invitation introuvable</h2>
          <ErrorBox error={error} />
        </div>
      ) : !preview ? (
        <div className="flex justify-center py-8">
          <div className="h-10 w-10 rounded-full border-2 border-indigo-500/30 border-t-indigo-500 animate-spin" aria-label="Chargement" />
        </div>
      ) : (
        <div className="text-center">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center">
            <Users size={26} />
          </div>
          <p className="mt-4 text-slate-300">
            <span className="font-semibold text-white">{preview.team.name}</span>
            <span className="ml-2 text-indigo-400 font-mono text-sm">[{preview.team.tag}]</span>
          </p>
          {preview.inviteeEmail && (
            <p className="mt-1 text-xs text-slate-500">Envoyée à {preview.inviteeEmail}</p>
          )}
          {preview.status !== 'pending' ? (
            <p className="mt-6 text-sm text-amber-300">Cette invitation est {STATUS_LABELS[preview.status]?.toLowerCase() ?? preview.status}.</p>
          ) : (
            <div className="mt-6 grid grid-cols-2 gap-3">
              <Button variant="primary" className="!bg-emerald-600 hover:!bg-emerald-500" disabled={busy} onClick={() => respond(true)}>
                Rejoindre
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => respond(false)}>
                Refuser
              </Button>
            </div>
          )}
          {Boolean(error) && <div className="mt-4 text-left"><ErrorBox error={error} /></div>}
        </div>
      )}
    </AuthShell>
  );
}
