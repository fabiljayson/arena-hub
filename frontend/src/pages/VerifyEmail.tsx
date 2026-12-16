import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import { ErrorBox } from '../components/ui';
import { Button } from '../components/primitives';
import { AuthShell } from '../components/AuthShell';

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!token) { setState('error'); setError(new Error('Lien invalide ou expiré')); return; }
    api('/auth/verify-email', { method: 'POST', auth: false, body: { token } })
      .then(() => setState('ok'))
      .catch((e) => { setState('error'); setError(e); });
  }, [token]);

  return (
    <AuthShell title={state === 'ok' ? 'Email vérifié' : state === 'loading' ? 'Vérification…' : 'Lien invalide'}>
      {state === 'loading' && (
        <div className="flex justify-center py-8">
          <div className="h-10 w-10 rounded-full border-2 border-indigo-500/30 border-t-indigo-500 animate-spin" aria-label="Chargement" />
        </div>
      )}
      {state === 'ok' && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center">
          <CheckCircle2 className="mx-auto text-emerald-400" size={36} />
          <p className="mt-3 text-slate-300">Votre adresse email est confirmée. Vous pouvez dès maintenant vous connecter.</p>
          <Button className="mt-5 w-full" onClick={() => { window.location.href = '/connexion'; }}>
            Se connecter
          </Button>
        </div>
      )}
      {state === 'error' && (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6">
          <div className="flex items-center gap-2 text-red-300 font-semibold"><XCircle size={18} /> Ce lien ne fonctionne plus</div>
          <div className="mt-3"><ErrorBox error={error} /></div>
          <Button variant="ghost" className="mt-4" onClick={() => { window.location.href = '/connexion'; }}>
            Retour à la connexion
          </Button>
        </div>
      )}
    </AuthShell>
  );
}
