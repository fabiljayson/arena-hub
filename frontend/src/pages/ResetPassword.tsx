import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { ErrorBox, Field, inputCls } from '../components/ui';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) { setError(new Error('Les mots de passe ne correspondent pas')); return; }
    setBusy(true);
    try {
      await api('/auth/reset-password', { method: 'POST', auth: false, body: { token, password } });
      setDone(true);
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="text-center mb-8">
        <h1 className="font-display text-2xl font-extrabold text-white">Nouveau mot de passe</h1>
      </div>
      {!token ? (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-center">
          <p className="text-red-200">Lien invalide — demandez un nouveau lien de réinitialisation.</p>
          <Link to="/mot-de-passe-oublie" className="mt-4 inline-block text-indigo-400 hover:underline text-sm">Réinitialiser</Link>
        </div>
      ) : done ? (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center">
          <p className="text-emerald-200">Mot de passe mis à jour.</p>
          <Link to="/connexion" className="mt-4 inline-block bg-indigo-600 hover:bg-indigo-500 text-white font-semibold px-6 py-3 rounded-xl transition-colors">Se connecter</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="rounded-2xl border border-white/10 bg-arena-card/70 p-6 space-y-4">
          {Boolean(error) && <ErrorBox error={error} />}
          <Field label="Nouveau mot de passe" hint="10 caractères min., avec lettre et chiffre">
            <input className={inputCls} type="password" required minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Field label="Confirmer">
            <input className={inputCls} type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
          <button disabled={busy} className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold py-3 rounded-xl transition-colors">
            {busy ? 'Mise à jour…' : 'Mettre à jour'}
          </button>
        </form>
      )}
    </div>
  );
}
