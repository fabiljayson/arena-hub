import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ErrorBox, Field, inputCls } from '../components/ui';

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
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="text-center mb-8">
        <div className="inline-flex w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-emerald-500 items-center justify-center mb-4">
          <Trophy className="text-white" size={22} />
        </div>
        <h1 className="font-display text-2xl font-extrabold text-white">Connexion</h1>
        <p className="mt-1 text-sm text-slate-400">Retrouvez vos tournois et Player Pass</p>
      </div>
      <form onSubmit={submit} className="rounded-2xl border border-white/10 bg-arena-card/70 p-6 space-y-4">
        {Boolean(error) && <ErrorBox error={error} />}
        <Field label="Email ou pseudo">
          <input className={inputCls} required value={form.identifier}
            onChange={(e) => setForm({ ...form, identifier: e.target.value })} autoComplete="username" />
        </Field>
        <Field label="Mot de passe">
          <input className={inputCls} type="password" required value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="current-password" />
        </Field>
        <button disabled={busy} className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold py-3 rounded-xl transition-colors">
          {busy ? 'Connexion…' : 'Se connecter'}
        </button>
        <div className="flex items-center justify-between text-xs text-slate-400">
          <Link to="/mot-de-passe-oublie" className="hover:text-white">Mot de passe oublié ?</Link>
          <Link to="/inscription" className="text-indigo-400 hover:text-indigo-300">Créer un compte</Link>
        </div>
      </form>
    </div>
  );
}
