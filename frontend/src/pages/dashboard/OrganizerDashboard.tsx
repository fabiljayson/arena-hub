import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Settings2, Trash2 } from 'lucide-react';
import { api, ApiRequestError } from '../../lib/api';
import type { OrgApplication, TournamentDetail, TournamentSummary } from '../../types';
import { PageHeader, Spinner, ErrorBox, EmptyState, Field, inputCls } from '../../components/ui';
import { StatusBadge } from '../../components/chrome';
import { TournamentForm, detailToForm, type TournamentFormValue } from '../../components/TournamentForm';

interface MineItem extends TournamentSummary {
  createdAt?: string;
}

const NEXT_ACTIONS: Record<string, { to: string; label: string }[]> = {
  draft: [{ to: 'published', label: 'Publier' }],
  published: [{ to: 'registration_open', label: 'Ouvrir les inscriptions' }],
  registration_open: [{ to: 'registration_closed', label: 'Clôturer les inscriptions' }],
  registration_closed: [{ to: 'check_in', label: 'Ouvrir le check-in' }],
  check_in: [{ to: 'in_progress', label: 'Démarrer le tournoi' }],
  in_progress: [{ to: 'completed', label: 'Terminer' }],
  completed: [{ to: 'archived', label: 'Archiver' }],
  archived: [],
};

function msg(e: unknown) {
  return e instanceof ApiRequestError ? e.apiError.message : 'Une erreur est survenue';
}

function ApplyCard() {
  const [app, setApp] = useState<OrgApplication | null | undefined>(undefined);
  const [form, setForm] = useState({ orgName: '', description: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => {
    api<OrgApplication | null>('/organizer/application').then(setApp).catch(() => setApp(null));
  }, []);
  useEffect(load, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await api('/organizer/apply', { method: 'POST', body: form });
      load();
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  if (app === undefined) return <Spinner />;
  if (app) {
    return (
      <div className="rounded-xl border border-white/10 bg-arena-card/60 p-5">
        <p className="font-semibold text-white">Candidature organisateur — {app.orgName}</p>
        <p className="mt-1 text-sm text-slate-400">Statut : <span className="font-semibold text-indigo-300">{app.status}</span>
          {app.reviewNote ? ` — ${app.reviewNote}` : ''}</p>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="rounded-xl border border-white/10 bg-arena-card/60 p-5 space-y-4 max-w-xl">
      <div>
        <p className="font-semibold text-white">Devenir organisateur</p>
        <p className="text-sm text-slate-400 mt-1">Soumettez une candidature — notre équipe l'examine sous 48–72h.</p>
      </div>
      {Boolean(error) && <ErrorBox error={error} />}
      <Field label="Nom de l'organisation"><input className={inputCls} required minLength={2} value={form.orgName} onChange={(e) => setForm({ ...form, orgName: e.target.value })} /></Field>
      <Field label="Description"><textarea className={`${inputCls} min-h-20`} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
      <button disabled={busy} className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold px-5 py-2.5 rounded-lg">
        {busy ? 'Envoi…' : 'Soumettre la candidature'}
      </button>
    </form>
  );
}

export default function OrganizerDashboard() {
  const [items, setItems] = useState<MineItem[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [mode, setMode] = useState<'list' | 'create' | 'edit'>('list');
  const [editId, setEditId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<TournamentFormValue | null>(null);
  const [editLoading, setEditLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    api<MineItem[]>('/tournaments/mine/list').then(setItems).catch(setError);
  }, []);
  useEffect(load, [load]);

  async function transition(t: MineItem, status: string) {
    setNotice(null);
    try {
      await api(`/tournaments/${t.id}/status`, { method: 'POST', body: { status } });
      setNotice(`« ${t.title} » → ${status}`);
      load();
    } catch (e) { setNotice(msg(e)); }
  }

  async function remove(t: MineItem) {
    if (!confirm(`Supprimer « ${t.title} » ?`)) return;
    try { await api(`/tournaments/${t.id}`, { method: 'DELETE' }); load(); }
    catch (e) { setNotice(msg(e)); }
  }

  async function startEdit(id: number) {
    setEditId(id); setEditLoading(true); setMode('edit');
    try {
      const detail = await api<TournamentDetail>(`/tournaments/${id}/manage`);
      setEditForm(detailToForm(detail));
    } catch (e) { setNotice(msg(e)); setMode('list'); }
    finally { setEditLoading(false); }
  }

  if (mode === 'create') {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <PageHeader title="Nouvelle compétition" subtitle="Créez un tournoi — il démarre en brouillon." />
        <div className="rounded-2xl border border-white/10 bg-arena-card/60 p-6">
          <TournamentForm onSaved={() => { setMode('list'); load(); }} onCancel={() => setMode('list')} />
        </div>
      </div>
    );
  }
  if (mode === 'edit') {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <PageHeader title="Modifier la compétition" subtitle="Modifications impossibles une fois le tournoi lancé." />
        {editLoading || !editForm ? <Spinner /> : (
          <div className="rounded-2xl border border-white/10 bg-arena-card/60 p-6">
            <TournamentForm initial={editForm} tournamentId={editId ?? undefined}
              onSaved={() => { setMode('list'); load(); }} onCancel={() => setMode('list')} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <PageHeader title="Espace organisateur" subtitle="Gérez vos compétitions de bout en bout.">
        <button onClick={() => setMode('create')} className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold px-4 py-2.5 rounded-lg text-sm">
          <Plus size={16} /> Nouvelle compétition
        </button>
      </PageHeader>
      {notice && <p className="mb-4 text-sm text-indigo-300">{notice}</p>}
      {items === null ? (error ? <ErrorBox error={error} onRetry={load} /> : <Spinner />) : items.length === 0 ? (
        <EmptyState title="Aucun tournoi" hint="Créez votre première compétition pour commencer.">
          <ApplyCard />
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {items.map((t) => (
            <div key={t.id} className="rounded-xl border border-white/10 bg-arena-card/60 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <Link to={`/organisateur/tournois/${t.id}`} className="font-semibold text-white hover:text-indigo-200">
                    {t.title}
                  </Link>
                  <p className="text-xs text-slate-500 mt-0.5">{t.gameName} · {t.spotsTaken}/{t.maxParticipants} inscrits</p>
                </div>
                <StatusBadge status={t.status} />
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to={`/organisateur/tournois/${t.id}`}
                  className="flex items-center gap-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-lg">
                  <Settings2 size={13} /> Gérer
                </Link>
                {['draft', 'published', 'registration_open', 'registration_closed'].includes(t.status) && (
                  <button onClick={() => startEdit(t.id)} className="text-xs font-semibold border border-white/15 hover:bg-white/5 px-3 py-1.5 rounded-lg">Modifier</button>
                )}
                {(NEXT_ACTIONS[t.status] ?? []).map((a) => (
                  <button key={a.to} onClick={() => transition(t, a.to)}
                    className="text-xs font-semibold border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10 px-3 py-1.5 rounded-lg">
                    → {a.label}
                  </button>
                ))}
                {['draft', 'published'].includes(t.status) && (
                  <button onClick={() => remove(t)} className="flex items-center gap-1 text-xs text-rose-300 hover:text-rose-200 px-2 py-1.5">
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
