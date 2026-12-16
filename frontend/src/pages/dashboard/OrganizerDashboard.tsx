import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LogOut, Plus, Settings2, Trash2, Trophy } from 'lucide-react';
import { api, ApiRequestError } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import type { OrgApplication, TournamentDetail, TournamentSummary } from '../../types';
import { PageHeader, ErrorBox, EmptyState, Field, inputCls } from '../../components/ui';
import { StatusBadge } from '../../components/chrome';
import { Button, ConfirmDialog, DashShell, SkeletonTable, useToast, useBodyClass } from '../../components/primitives';
import { TournamentForm, detailToForm, type TournamentFormValue } from '../../components/TournamentForm';
import { GameArt } from '../../lib/gameAssets';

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

  if (app === undefined) return <SkeletonTable />;
  if (app) {
    return (
      <div className="rounded-2xl border border-white/10 bg-arena-card/60 p-5 card-hover">
        <p className="font-semibold text-white">Candidature organisateur — {app.orgName}</p>
        <p className="mt-1 text-sm text-slate-400">Statut : <span className="font-semibold text-indigo-300">{app.status}</span>
          {app.reviewNote ? ` — ${app.reviewNote}` : ''}</p>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="rounded-2xl border border-white/10 bg-arena-card/60 p-5 card-hover space-y-4 max-w-xl">
      <div>
        <p className="font-semibold text-white">Devenir organisateur</p>
        <p className="text-sm text-slate-400 mt-1">Soumettez une candidature — notre équipe l'examine sous 48–72h.</p>
      </div>
      {Boolean(error) && <ErrorBox error={error} />}
      <Field label="Nom de l'organisation"><input className={inputCls} required minLength={2} value={form.orgName} onChange={(e) => setForm({ ...form, orgName: e.target.value })} /></Field>
      <Field label="Description"><textarea className={`${inputCls} min-h-20`} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
      <Button type="submit" disabled={busy} className="!bg-indigo-600 hover:!bg-indigo-500">
        {busy ? 'Envoi…' : 'Soumettre la candidature'}
      </Button>
    </form>
  );
}

export default function OrganizerDashboard() {
  useBodyClass('bg-solid');
  const { logout } = useAuth();
  const [items, setItems] = useState<MineItem[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [mode, setMode] = useState<'list' | 'create' | 'edit'>('list');
  const [editId, setEditId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<TournamentFormValue | null>(null);
  const [editLoading, setEditLoading] = useState(false);
  const toast = useToast();

  const load = useCallback(() => {
    api<MineItem[]>('/tournaments/mine/list').then(setItems).catch(setError);
  }, []);
  useEffect(load, [load]);

  async function transition(t: MineItem, status: string) {
    try {
      await api(`/tournaments/${t.id}/status`, { method: 'POST', body: { status } });
      toast('success', `« ${t.title} » → ${status}`);
      load();
    } catch (e) { toast('error', msg(e)); }
  }

  const [deleting, setDeleting] = useState<MineItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try { await api(`/tournaments/${deleting.id}`, { method: 'DELETE' }); toast('success', 'Tournoi supprimé.'); setDeleting(null); load(); }
    catch (e) { toast('error', msg(e)); }
    finally { setDeleteBusy(false); }
  }

  async function startEdit(id: number) {
    setEditId(id); setEditLoading(true); setMode('edit');
    try {
      const detail = await api<TournamentDetail>(`/tournaments/${id}/manage`);
      setEditForm(detailToForm(detail));
    } catch (e) { toast('error', msg(e)); setMode('list'); }
    finally { setEditLoading(false); }
  }

  const nav = [
    { id: 'list' as const, label: 'Mes tournois', icon: Trophy },
    { id: 'create' as const, label: 'Nouveau tournoi', icon: Plus },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <PageHeader title="Espace organisateur" subtitle="Gérez vos compétitions de bout en bout.">
        <Link to="/tableau-de-bord" className="text-sm font-semibold text-slate-400 hover:text-white">← Mon espace joueur</Link>
      </PageHeader>
      <DashShell tabs={nav} active={mode === 'create' ? 'create' : 'list'} onChange={(m) => setMode(m === 'create' ? 'create' : 'list')} footer={(
        <button onClick={logout} className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-rose-300 hover:bg-rose-500/[0.06] transition-colors w-full text-left">
          <LogOut size={15} /> Déconnexion
        </button>
      )}>
        <div key={mode + String(editId)} className="page-enter">
          {mode === 'create' && (
            <>
              <h2 className="font-display font-bold text-white text-lg mb-1">Nouvelle compétition</h2>
              <p className="text-sm text-slate-500 mb-5">Créez un tournoi — il démarre en brouillon.</p>
              <div className="rounded-2xl border border-white/10 bg-arena-card/60 p-6">
                <TournamentForm onSaved={() => { setMode('list'); load(); }} onCancel={() => setMode('list')} />
              </div>
            </>
          )}
          {mode === 'edit' && (
            <>
              <h2 className="font-display font-bold text-white text-lg mb-1">Modifier la compétition</h2>
              <p className="text-sm text-slate-500 mb-5">Modifications impossibles une fois le tournoi lancé.</p>
              {editLoading || !editForm ? <SkeletonTable /> : (
                <div className="rounded-2xl border border-white/10 bg-arena-card/60 p-6">
                  <TournamentForm initial={editForm} tournamentId={editId ?? undefined}
                    onSaved={() => { setMode('list'); load(); }} onCancel={() => setMode('list')} />
                </div>
              )}
            </>
          )}
          {mode === 'list' && (
            items === null ? (error ? <ErrorBox error={error} onRetry={load} /> : <SkeletonTable />) : items.length === 0 ? (
              <EmptyState title="Aucun tournoi" hint="Créez votre première compétition pour commencer.">
                <ApplyCard />
              </EmptyState>
            ) : (
              <div className="space-y-3">
                {items.map((t) => (
                  <div key={t.id} className="rounded-2xl border border-white/10 bg-arena-card/60 p-5 card-hover">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <GameArt slug={t.gameSlug} name={t.gameName} variant="thumb" className="w-12 h-12 rounded-lg border border-white/10 shrink-0 hidden sm:block" imgClassName="object-cover" />
                        <div className="min-w-0">
                          <Link to={`/organisateur/tournois/${t.id}`} className="font-semibold text-white hover:text-indigo-200">
                            {t.title}
                          </Link>
                          <p className="text-xs text-slate-500 mt-0.5">{t.gameName} · {t.spotsTaken}/{t.maxParticipants} inscrits</p>
                        </div>
                      </div>
                      <StatusBadge status={t.status} />
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Link to={`/organisateur/tournois/${t.id}`}
                        className="flex items-center gap-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-lg transition-colors">
                        <Settings2 size={13} /> Gérer
                      </Link>
                      {['draft', 'published', 'registration_open', 'registration_closed'].includes(t.status) && (
                        <button onClick={() => startEdit(t.id)} className="text-xs font-semibold border border-white/15 hover:bg-white/5 px-3 py-1.5 rounded-lg transition-colors">Modifier</button>
                      )}
                      {(NEXT_ACTIONS[t.status] ?? []).map((a) => (
                        <button key={a.to} onClick={() => transition(t, a.to)}
                          className="text-xs font-semibold border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10 px-3 py-1.5 rounded-lg transition-colors">
                          → {a.label}
                        </button>
                      ))}
                      {['draft', 'published'].includes(t.status) && (
                        <button onClick={() => setDeleting(t)} className="flex items-center gap-1 text-xs text-rose-300 hover:text-rose-200 px-2 py-1.5 transition-colors">
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      </DashShell>
      <ConfirmDialog
        open={deleting !== null}
        title="Supprimer le tournoi ?"
        message={deleting ? `« ${deleting.title} » sera définitivement supprimé.` : undefined}
        confirmLabel="Supprimer" danger busy={deleteBusy}
        onConfirm={confirmDelete} onCancel={() => setDeleting(null)}
      />
    </div>
  );
}