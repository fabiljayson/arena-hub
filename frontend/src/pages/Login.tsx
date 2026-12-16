import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ErrorBox, Field, inputCls } from '../components/ui';
import { Button } from '../components/primitives';
import { AuthShell } from '../components/AuthShell';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const redirect = params.get('redirect');
  const safeRedirect = redirect && redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : '/tableau-de-bord';
  const [form, setForm] = useState({ identifier: '', password: '' });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await login(form.identifier, form.password);
      navigate(safeRedirect);
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  return (
    <AuthShell title="Connexion" subtitle="Retrouvez vos tournois et Player Pass">
      <form onSubmit={submit} className="space-y-4">
        {Boolean(error) && <ErrorBox error={error} />}
        <Field label="Email ou pseudo">
          <input className={inputCls} required value={form.identifier}
            onChange={(e) => setForm({ ...form, identifier: e.target.value })} autoComplete="username" />
        </Field>
        <Field label="Mot de passe">
          <input className={inputCls} type="password" required value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="current-password" />
        </Field>
        <Button type="submit" disabled={busy} className="w-full !py-3">
          {busy ? 'Connexion…' : 'Se connecter'}
        </Button>
        <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
          <Link to="/mot-de-passe-oublie" className="hover:text-white transition-colors">Mot de passe oublié ?</Link>
          <Link to="/inscription" className="text-indigo-400 hover:text-indigo-300 transition-colors">Créer un compte</Link>
        </div>
      </form>
    </AuthShell>
  );
}
