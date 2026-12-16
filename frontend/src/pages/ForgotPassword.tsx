import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { ErrorBox, Field, inputCls } from '../components/ui';
import { Button } from '../components/primitives';
import { AuthShell } from '../components/AuthShell';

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
    <AuthShell title="Mot de passe oublié" subtitle="Nous vous enverrons un lien de réinitialisation">
      {sent ? (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center">
          <p className="text-emerald-200">Si un compte existe pour <span className="font-semibold">{email}</span>, un email de réinitialisation a été envoyé.</p>
          <Button variant="ghost" className="mt-4" onClick={() => { window.location.href = '/connexion'; }}>
            Retour à la connexion
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {Boolean(error) && <ErrorBox error={error} />}
          <Field label="Email">
            <input className={inputCls} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </Field>
          <Button type="submit" disabled={busy} className="w-full !py-3">
            {busy ? 'Envoi…' : 'Envoyer le lien'}
          </Button>
          <p className="text-center text-xs text-slate-400 pt-1">
            <Link to="/connexion" className="text-indigo-400 hover:underline">Retour à la connexion</Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
