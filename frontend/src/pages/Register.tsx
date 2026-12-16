import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ErrorBox, Field, inputCls } from '../components/ui';
import { Button } from '../components/primitives';
import { AuthShell } from '../components/AuthShell';

export default function Register() {
  const { register } = useAuth();
  const [form, setForm] = useState({ email: '', username: '', displayName: '', password: '' });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await register(form);
      setDone(true);
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  if (done) {
    return (
      <AuthShell title="Compte créé !">
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center">
          <p className="text-slate-300">
            Un email de vérification a été envoyé à <span className="text-white font-semibold">{form.email}</span>.
            Vérifiez votre boîte mail (et les spams) pour activer votre compte.
          </p>
          <Button className="mt-5 w-full" onClick={() => { window.location.href = '/connexion'; }}>
            Aller à la connexion
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Créer un compte" subtitle="Rejoignez la scène ARENA HUB">
      <form onSubmit={submit} className="space-y-4">
        {Boolean(error) && <ErrorBox error={error} />}
        <Field label="Nom affiché">
          <input className={inputCls} required minLength={2} maxLength={80} value={form.displayName}
            onChange={(e) => setForm({ ...form, displayName: e.target.value })} autoComplete="name" />
        </Field>
        <Field label="Pseudo" hint="Lettres, chiffres, _ . - (3-32 caractères)">
          <input className={inputCls} required minLength={3} maxLength={32} pattern="[a-zA-Z0-9_.\-]+" value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })} autoComplete="username" />
        </Field>
        <Field label="Email">
          <input className={inputCls} type="email" required maxLength={190} value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" />
        </Field>
        <Field label="Mot de passe" hint="10+ caractères, au moins une lettre et un chiffre">
          <input className={inputCls} type="password" required minLength={10} value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
        </Field>
        <Button type="submit" disabled={busy} className="w-full !py-3">
          {busy ? 'Création…' : 'Créer mon compte'}
        </Button>
        <p className="text-xs text-center text-slate-500">
          En créant un compte, vous acceptez les <Link to="/legal/terms" className="text-indigo-400 hover:underline">CGU</Link> et la{' '}
          <Link to="/legal/privacy" className="text-indigo-400 hover:underline">politique de confidentialité</Link>.
        </p>
        <p className="text-center text-xs text-slate-400">
          Déjà inscrit ? <Link to="/connexion" className="text-indigo-400 hover:text-indigo-300">Connexion</Link>
        </p>
      </form>
    </AuthShell>
  );
}
