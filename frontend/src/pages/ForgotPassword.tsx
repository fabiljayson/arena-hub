import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { ErrorBox, Field, inputCls } from '../components/ui';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await api('/auth/forgot-password', { method: 'POST', auth: false, body: { email } });
      setSent(true);
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="text-center mb-8">
        <h1 className="font-display text-2xl font-extrabold text-white">Mot de passe oublié</h1>
        <p className="mt-1 text-sm text-slate-400">Nous vous enverrons un lien de réinitialisation</p>
      </div>
      {sent ? (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center">
          <p className="text-emerald-200">Si un compte existe pour <span className="font-semibold">{email}</span>, un email de réinitialisation a été envoyé.</p>
          <Link to="/connexion" className="mt-4 inline-block text-indigo-400 hover:underline text-sm">Retour à la connexion</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="rounded-2xl border border-white/10 bg-arena-card/70 p-6 space-y-4">
          {Boolean(error) && <ErrorBox error={error} />}
          <Field label="Email">
            <input className={inputCls} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <button disabled={busy} className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold py-3 rounded-xl transition-colors">
            {busy ? 'Envoi…' : 'Envoyer le lien'}
          </button>
          <p className="text-center text-xs text-slate-400"><Link to="/connexion" className="text-indigo-400 hover:underline">Retour à la connexion</Link></p>
        </form>
      )}
    </div>
  );
}
