import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { ErrorBox, Field, inputCls } from '../components/ui';
import { Button } from '../components/primitives';
import { AuthShell } from '../components/AuthShell';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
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
    <AuthShell title="Nouveau mot de passe">
      {!token ? (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-center">
          <p className="text-red-200">Lien invalide — demandez un nouveau lien de réinitialisation.</p>
          <Button variant="danger" className="mt-4" onClick={() => navigate('/mot-de-passe-oublie')}>
            Réinitialiser
          </Button>
        </div>
      ) : done ? (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center">
          <p className="text-emerald-200">Mot de passe mis à jour. Vous pouvez vous connecter.</p>
          <Button className="mt-5 w-full" onClick={() => navigate('/connexion')}>
            Se connecter
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {Boolean(error) && <ErrorBox error={error} />}
          <Field label="Nouveau mot de passe" hint="10 caractères min., avec lettre et chiffre">
            <input className={inputCls} type="password" required minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </Field>
          <Field label="Confirmer">
            <input className={inputCls} type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
          </Field>
          <Button type="submit" disabled={busy} className="w-full !py-3">
            {busy ? 'Mise à jour…' : 'Mettre à jour'}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
