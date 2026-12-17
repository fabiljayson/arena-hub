import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LogOut, Pencil, Plus, Settings2, SlidersHorizontal, Trash2 } from 'lucide-react';
import { api, ApiRequestError } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import type { OrgApplication, TournamentDetail, TournamentSummary } from '../../types';
import { ErrorBox, EmptyState, Field, inputCls } from '../../components/ui';
import { StatusBadge } from '../../components/chrome';
import { Button, ConfirmDialog, SkeletonTable, useToast, useBodyClass } from '../../components/primitives';
import { TournamentForm, detailToForm, type TournamentFormValue } from '../../components/TournamentForm';
import { GameArt } from '../../lib/gameAssets';

interface MineItem extends TournamentSummary {
  createdAt?: string;
}

const NEXT_ACTIONS: Record<string, { to: string; label: string }[]> = {
  draft: [{ to: 'published', label: 'Publier' }],
  published: [{ to: 'registration_open', label: 'Ouvrir les inscriptions' }],
  registration_open: [
    { to: 'registration_closed', label: 'Clôturer les inscriptions' },
    { to: 'awaiting_review', label: 'Passer en revue' },
  ],
  awaiting_review: [{ to: 'participants_verified', label: 'Valider les participants' }],
  registration_closed: [
    { to: 'check_in', label: 'Ouvrir le check-in' },
    { to: 'awaiting_review', label: 'Passer en revue' },
  ],
  participants_verified: [{ to: 'ready_for_bracket', label: 'Prêt pour le tableau' }],
  ready_for_bracket: [
    { to: 'bracket_generated', label: 'Tableau généré' },
    { to: 'check_in', label: 'Ouvrir le check-in' },
  ],
  bracket_generated: [
    { to: 'check_in', label: 'Ouvrir le check-in' },
    { to: 'in_progress', label: 'Démarrer le tournoi' },
  ],
  check_in: [{ to: 'in_progress', label: 'Démarrer le tournoi' }],
  in_progress: [{ to: 'completed', label: 'Terminer' }],
  completed: [{ to: 'archived', label: 'Archiver' }],
  archived: [],
  cancelled: [],
};

const EDITABLE_STATUSES = ['draft', 'published', 'registration_open', 'registration_closed'];
const DELETABLE_STATUSES = ['draft', 'published'];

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
    <form onSubmit={submit} className="rounded-2xl border border-white/10 bg-arena-card/60 p-5 card-hover space-y-4">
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

function ContestListItem({
  t, onEdit, onDelete,
}: {
  t: MineItem;
  onEdit: (t: MineItem) => void;
  onDelete: (t: MineItem) => void;
}) {
  const editable = EDITABLE_STATUSES.includes(t.status);
  const deletable = DELETABLE_STATUSES.includes(t.status);
  return (
    <div className="p-3.5 rounded-2xl bg-arena-card border border-white/10 hover:border-indigo-500/40 transition flex items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {t.isFeatured && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">UNE</span>}
          <StatusBadge status={t.status} />
        </div>
        <Link to={`/organisateur/tournois/${t.id}`}
          className="block font-display font-bold text-sm text-white truncate mt-1 hover:text-indigo-200 transition-colors">
          {t.title}
        </Link>
        <p className="text-xs text-slate-400 truncate mt-0.5">{t.gameName} • {t.spotsTaken}/{t.maxParticipants} inscrits</p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {editable && (
          <button onClick={() => onEdit(t)} title="Modifier les paramètres"
            className="p-2 rounded-lg bg-white/5 hover:bg-indigo-500/20 text-slate-300 hover:text-indigo-300 transition">
            <Pencil size={15} />
          </button>
        )}
        {deletable && (
          <button onClick={() => onDelete(t)} title="Supprimer"
            className="p-2 rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400 transition">
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </div>
  );
}

export default function OrganizerDashboard() {
  useBodyClass('bg-solid');
  const { logout } = useAuth();
  const [items, setItems] = useState<MineItem[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [mode, setMode] = useState<'idle' | 'create' | 'edit'>('create');
  const [editId, setEditId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<TournamentFormValue | null>(null);
  const [editLoading, setEditLoading] = useState(false);
  const [deleting, setDeleting] = useState<MineItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const toast = useToast();

  const load = useCallback(() => {
    api<MineItem[]>('/tournaments/mine/list').then(setItems).catch(setError);
  }, []);
  useEffect(load, [load]);

  function afterSave() {
    load();
    setMode('create');
    setEditId(null);
    setEditForm(null);
  }

  async function transition(t: MineItem, status: string) {
    try {
      await api(`/tournaments/${t.id}/status`, { method: 'POST', body: { status } });
      toast('success', `« ${t.title} » → ${status}`);
      load();
    } catch (e) { toast('error', msg(e)); }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api(`/tournaments/${deleting.id}`, { method: 'DELETE' });
      toast('success', 'Tournoi supprimé.');
      if (editId === deleting.id) { setMode('create'); setEditId(null); setEditForm(null); }
      setDeleting(null); load();
    } catch (e) { toast('error', msg(e)); }
    finally { setDeleteBusy(false); }
  }

  async function startEdit(t: MineItem) {
    setEditId(t.id); setEditLoading(true); setMode('edit');
    try {
      const detail = await api<TournamentDetail>(`/tournaments/${t.id}/manage`);
      setEditForm(detailToForm(detail));
    } catch (e) {
      toast('error', msg(e)); setMode('create'); setEditId(null);
    } finally { setEditLoading(false); }
  }

  const selected = items?.find((t) => t.id === editId) ?? null;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="rounded-3xl border border-indigo-500/30 bg-arena-card/80 backdrop-blur overflow-hidden shadow-2xl">
        {/* En-tête du studio */}
        <div className="p-5 sm:p-6 border-b border-white/10 bg-indigo-950/30 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-600/30">
              <SlidersHorizontal size={20} />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-white">Studio Organisateur</h1>
              <p className="text-xs text-indigo-300">Créez, paramétrez et publiez vos concours en direct</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/tableau-de-bord"
              className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 transition">
              ← Espace joueur
            </Link>
            <button onClick={logout}
              className="px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-xs font-semibold text-rose-300 transition flex items-center gap-1.5">
              <LogOut size={14} /> Déconnexion
            </button>
          </div>
        </div>

        {/* Corps du studio : liste à gauche / éditeur à droite */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-white/10 p-5 space-y-4 bg-arena-bg/40">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-sm uppercase tracking-wider text-slate-400">
                Vos Concours ({items?.length ?? '…'})
              </h2>
              <button onClick={() => { setMode('create'); setEditId(null); setEditForm(null); }}
                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1 transition">
                <Plus size={13} /> Nouveau
              </button>
            </div>
            <div className="space-y-2.5 max-h-[45vh] lg:max-h-[60vh] overflow-y-auto pr-1">
              {items === null ? (
                error ? <ErrorBox error={error} onRetry={load} /> : <SkeletonTable />
              ) : items.length === 0 ? (
                <p className="text-sm text-slate-500 px-1">Aucun concours pour le moment.</p>
              ) : (
                items.map((t) => (
                  <ContestListItem key={t.id} t={t} onEdit={startEdit} onDelete={setDeleting} />
                ))
              )}
            </div>
            {items?.length === 0 && <ApplyCard />}
          </div>

          <div className="lg:col-span-7 p-5 sm:p-6">
            <div key={mode + String(editId)} className="page-enter">
              {mode === 'create' && (
                <>
                  <h3 className="font-display text-lg font-bold text-white mb-4 flex items-center gap-2">
                    <Plus size={18} className="text-indigo-400" /> Créer un nouveau jeu concours
                  </h3>
                  <TournamentForm onSaved={afterSave} onCancel={() => setMode('idle')} />
                </>
              )}

              {mode === 'edit' && selected && (
                <>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 p-3.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <GameArt slug={selected.gameSlug} name={selected.gameName} variant="thumb"
                        className="w-10 h-10 rounded-lg border border-white/10 shrink-0 hidden sm:block" imgClassName="object-cover" />
                      <div className="min-w-0">
                        <p className="font-semibold text-white truncate">{selected.title}</p>
                        <p className="text-xs text-slate-500">{selected.gameName} · {selected.spotsTaken}/{selected.maxParticipants} inscrits</p>
                      </div>
                      <StatusBadge status={selected.status} />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link to={`/organisateur/tournois/${selected.id}`}
                        className="flex items-center gap-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-lg transition-colors">
                        <Settings2 size={13} /> Gérer
                      </Link>
                      {(NEXT_ACTIONS[selected.status] ?? []).map((a) => (
                        <button key={a.to} onClick={() => transition(selected, a.to)}
                          className="text-xs font-semibold border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10 px-3 py-1.5 rounded-lg transition-colors">
                          → {a.label}
                        </button>
                      ))}
                      {DELETABLE_STATUSES.includes(selected.status) && (
                        <button onClick={() => setDeleting(selected)}
                          className="flex items-center gap-1 text-xs text-rose-300 hover:text-rose-200 px-2 py-1.5 transition-colors">
                          <Trash2 size={13} /> Supprimer
                        </button>
                      )}
                    </div>
                  </div>
                  <h3 className="font-display text-lg font-bold text-white mb-4 flex items-center gap-2">
                    <Settings2 size={18} className="text-indigo-400" /> Modifier le concours
                  </h3>
                  {editLoading || !editForm ? <SkeletonTable /> : (
                    <TournamentForm key={editId} initial={editForm} tournamentId={editId ?? undefined}
                      onSaved={afterSave} onCancel={() => setMode('idle')} />
                  )}
                </>
              )}

              {mode === 'edit' && !selected && <SkeletonTable />}

              {mode === 'idle' && (
                <EmptyState title="Studio Organisateur"
                  hint="Sélectionnez un concours dans la liste pour modifier ses paramètres, ou créez-en un nouveau." />
              )}
            </div>
          </div>
        </div>
      </div>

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
