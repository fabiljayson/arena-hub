import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { ErrorBox, Spinner } from '../components/ui';

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!token) { setState('error'); setError(new Error('Lien invalide')); return; }
    api('/auth/verify-email', { method: 'POST', auth: false, body: { token } })
      .then(() => setState('ok'))
      .catch((e) => { setState('error'); setError(e); });
  }, [token]);

  return (
    <div className="max-w-md mx-auto px-4 py-16 text-center">
      {state === 'loading' && <Spinner />}
      {state === 'ok' && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-8">
          <h1 className="font-display text-2xl font-extrabold text-white">Email vérifié</h1>
          <p className="mt-2 text-sm text-slate-300">Votre adresse email est confirmée. Vous pouvez dès maintenant vous connecter.</p>
          <Link to="/connexion" className="mt-6 inline-block bg-indigo-600 hover:bg-indigo-500 text-white font-semibold px-6 py-3 rounded-xl transition-colors">Se connecter</Link>
        </div>
      )}
      {state === 'error' && (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-8">
          <h1 className="font-display text-2xl font-extrabold text-white">Lien invalide</h1>
          <div className="mt-4 text-left"><ErrorBox error={error} /></div>
          <Link to="/connexion" className="mt-6 inline-block text-indigo-400 hover:underline text-sm">Retour à la connexion</Link>
        </div>
      )}
    </div>
  );
}
