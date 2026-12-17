import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiRequestError } from '../../lib/api';
import {
  BarChart3, Flag, History, LogOut, ShieldCheck, Trophy, UserCheck, Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import type {
  AdminTournament, AdminUser, Analytics, AuditLog, OrgApplication, Paginated, Report,
} from '../../types';
import { ErrorBox, EmptyState, inputCls, selectCls } from '../../components/ui';
import { StatusBadge } from '../../components/chrome';
import { Button, SkeletonTable, StatCard, useToast, useBodyClass } from '../../components/primitives';
import { GameArt } from '../../lib/gameAssets';

function msg(e: unknown) {
  return e instanceof ApiRequestError ? e.apiError.message : 'Une erreur est survenue';
}

// ── Vue d'ensemble ──────────────────────────────────────────────────
function OverviewTab() {
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => { api<Analytics>('/admin/analytics').then(setData).catch(setError); }, []);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <SkeletonTable />;
  const cards = [
    { label: 'Utilisateurs', value: data.users.total, sub: `${data.users.active} actifs · ${data.users.organizers} organisateurs` },
    { label: 'Inscriptions', value: data.registrations, sub: `${data.playerPasses} Player Pass` },
    { label: 'Signalements ouverts', value: data.openReports, sub: 'à traiter' },
  ];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((c) => <StatCard key={c.label} label={c.label} value={c.value} sub={c.sub} />)}
      </div>
      <div className="rounded-xl border border-white/10 bg-arena-card/60 p-5">
        <p className="text-sm font-semibold text-white mb-3">Tournois par statut</p>
        <div className="flex flex-wrap gap-2">
          {Object.entries(data.tournamentsByStatus).map(([s, n]) => (
            <span key={s} className="text-xs px-3 py-1.5 rounded-full border border-white/15 bg-white/5 text-slate-300">
              <StatusBadge status={s} /> <span className="ml-1 font-bold">{n}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Utilisateurs ────────────────────────────────────────────────────
function UsersTab() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paginated<AdminUser> | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const toast = useToast();

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: String(page), limit: '20' });
    if (q) params.set('q', q);
    if (status) params.set('status', status);
    api<Paginated<AdminUser>>(`/admin/users?${params}`).then(setData).catch(setError);
  }, [q, status, page]);
  useEffect(() => {
    const h = setTimeout(load, 300);
    return () => clearTimeout(h);
  }, [load]);

  async function setUserStatus(id: number, s: string) {
    setBusy(id);
    try { await api(`/admin/users/${id}/status`, { method: 'PATCH', body: { status: s } }); toast('success', `Statut → ${s}`); load(); }
    catch (e) { toast('error', msg(e)); } finally { setBusy(null); }
  }

  if (error) return <ErrorBox error={error} onRetry={load} />;
  if (!data) return <SkeletonTable />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-center rounded-2xl border border-white/10 bg-arena-card/50 backdrop-blur px-4 py-3">
        <input className={`${inputCls} max-w-xs`} placeholder="Rechercher (email, pseudo, nom)…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Rechercher un utilisateur" />
        <select className={selectCls} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Filtrer par statut">
          <option value="">Tous les statuts</option>
          {['pending', 'active', 'suspended', 'banned'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <div className="rounded-xl border border-white/10 overflow-x-auto">
        <table className="w-full text-sm min-w-[720px]">
          <thead className="bg-white/5 text-slate-400 text-xs uppercase">
            <tr><th className="text-left px-4 py-2.5">Utilisateur</th><th className="text-left px-4 py-2.5">Rôles</th><th className="text-left px-4 py-2.5">Statut</th><th className="text-left px-4 py-2.5">Dernière connexion</th><th className="text-left px-4 py-2.5">Actions</th></tr>
          </thead>
          <tbody>
            {data.items.map((u) => (
              <tr key={u.id} className="border-t border-white/5">
                <td className="px-4 py-2.5">
                  <p className="text-slate-200 font-medium">{u.displayName} <span className="text-slate-500">@{u.username}</span></p>
                  <p className="text-xs text-slate-500">{u.email}</p>
                </td>
                <td className="px-4 py-2.5 text-xs text-indigo-300">{u.roles ?? '—'}</td>
                <td className="px-4 py-2.5"><StatusBadge status={u.status} /></td>
                <td className="px-4 py-2.5 text-xs text-slate-500">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString('fr-FR') : '—'}</td>
                <td className="px-4 py-2.5">
                  {u.status === 'active' ? (
                    <button onClick={() => setUserStatus(u.id, 'suspended')} disabled={busy === u.id}
                      className="text-xs font-semibold text-amber-300 hover:text-amber-200 border border-amber-500/40 px-2 py-1 rounded disabled:opacity-50">Suspendre</button>
                  ) : u.status !== 'banned' ? (
                    <button onClick={() => setUserStatus(u.id, 'active')} disabled={busy === u.id}
                      className="text-xs font-semibold text-emerald-300 hover:text-emerald-200 border border-emerald-500/40 px-2 py-1 rounded disabled:opacity-50">Réactiver</button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.total > data.limit && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1.5 border border-white/15 rounded-lg disabled:opacity-40">←</button>
          <span className="text-slate-400">{page} / {Math.ceil(data.total / data.limit)}</span>
          <button disabled={page >= Math.ceil(data.total / data.limit)} onClick={() => setPage(page + 1)} className="px-3 py-1.5 border border-white/15 rounded-lg disabled:opacity-40">→</button>
        </div>
      )}
    </div>
  );
}

// ── Candidatures organisateur ───────────────────────────────────────
function ApplicationsTab() {
  const [items, setItems] = useState<OrgApplication[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const toast = useToast();

  const load = useCallback(() => {
    api<OrgApplication[]>('/admin/organizer-applications').then(setItems).catch(setError);
  }, []);
  useEffect(load, [load]);

  async function review(id: number, action: 'approve' | 'reject') {
    setBusy(id);
    try { await api(`/admin/organizer-applications/${id}/review`, { method: 'POST', body: { action, note: notes[id] || undefined } }); toast('success', action === 'approve' ? 'Candidature approuvée.' : 'Candidature rejetée.'); load(); }
    catch (e) { toast('error', msg(e)); } finally { setBusy(null); }
  }

  if (error) return <ErrorBox error={error} onRetry={load} />;
  if (!items) return <SkeletonTable />;
  if (!items.length) return <EmptyState title="Aucune candidature" />;
  return (
    <div className="space-y-3">
      {items.map((a) => (
        <div key={a.id} className="rounded-xl border border-white/10 bg-arena-card/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-white">{a.orgName}</p>
              <p className="text-xs text-slate-500">{a.displayName} (@{a.username}) · {a.email} · {new Date(a.createdAt).toLocaleDateString('fr-FR')}</p>
            </div>
            <StatusBadge status={a.status} />
          </div>
          {a.description && <p className="mt-2 text-sm text-slate-400">{a.description}</p>}
          {a.status === 'pending' && (
            <div className="mt-3 flex flex-wrap gap-2 items-center">
              <input className={`${inputCls} max-w-xs`} placeholder="Note (optionnel)" value={notes[a.id] ?? ''} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} />
              <Button size="sm" className="!bg-emerald-600 hover:!bg-emerald-500" onClick={() => review(a.id, 'approve')} disabled={busy === a.id}>Approuver</Button>
              <Button variant="danger" size="sm" onClick={() => review(a.id, 'reject')} disabled={busy === a.id}>Rejeter</Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ── Tournois : modération ───────────────────────────────────────────
function TournamentsTab() {
  const [items, setItems] = useState<AdminTournament[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const toast = useToast();

  const load = useCallback(() => {
    api<AdminTournament[]>('/admin/tournaments').then(setItems).catch(setError);
  }, []);
  useEffect(load, [load]);

  async function moderate(id: number, action: 'approve' | 'reject' | 'reset') {
    const note = action === 'reject' ? prompt('Motif du rejet (optionnel)') ?? undefined : undefined;
    setBusy(id);
    try { await api(`/admin/tournaments/${id}/moderation`, { method: 'POST', body: { action, note } }); toast('success', 'Modération mise à jour.'); load(); }
    catch (e) { toast('error', msg(e)); } finally { setBusy(null); }
  }

  if (error) return <ErrorBox error={error} onRetry={load} />;
  if (!items) return <SkeletonTable />;
  return (
    <div className="rounded-xl border border-white/10 overflow-x-auto">
      <table className="w-full text-sm min-w-[680px]">
        <thead className="bg-white/5 text-slate-400 text-xs uppercase">
          <tr><th className="text-left px-4 py-2.5">Tournoi</th><th className="text-left px-4 py-2.5">Organisateur</th><th className="text-left px-4 py-2.5">Statut</th><th className="text-left px-4 py-2.5">Modération</th><th className="text-left px-4 py-2.5">Actions</th></tr>
        </thead>
        <tbody>
          {items.map((t) => (
            <tr key={t.id} className="border-t border-white/5">
              <td className="px-4 py-2.5">
                <div className="flex items-center gap-2.5">
                  <GameArt slug={t.gameSlug} name={t.gameName} variant="thumb" className="w-9 h-9 rounded-md border border-white/10 shrink-0" imgClassName="object-cover" />
                  <div>
                    <p className="text-slate-200 font-medium">{t.title}</p>
                    <p className="text-xs text-slate-500">{t.gameName}</p>
                  </div>
                </div>
              </td>
              <td className="px-4 py-2.5 text-slate-300">{t.organizerName}</td>
              <td className="px-4 py-2.5"><StatusBadge status={t.status} /></td>
              <td className="px-4 py-2.5">
                <span className={`text-xs font-semibold ${t.moderationStatus === 'approved' ? 'text-emerald-300' : t.moderationStatus === 'rejected' ? 'text-rose-300' : 'text-slate-400'}`}>
                  {t.moderationStatus}
                </span>
              </td>
              <td className="px-4 py-2.5">
                <div className="flex gap-1.5">
                  {t.moderationStatus !== 'approved' && (
                    <button onClick={() => moderate(t.id, 'approve')} disabled={busy === t.id} className="text-xs text-emerald-300 border border-emerald-500/40 px-2 py-1 rounded disabled:opacity-50">Approuver</button>
                  )}
                  {t.moderationStatus !== 'rejected' && (
                    <button onClick={() => moderate(t.id, 'reject')} disabled={busy === t.id} className="text-xs text-rose-300 border border-rose-500/40 px-2 py-1 rounded disabled:opacity-50">Rejeter</button>
                  )}
                  {t.moderationStatus !== 'none' && (
                    <button onClick={() => moderate(t.id, 'reset')} disabled={busy === t.id} className="text-xs text-slate-400 border border-white/15 px-2 py-1 rounded disabled:opacity-50">Reset</button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Signalements ────────────────────────────────────────────────────
function ReportsTab() {
  const [status, setStatus] = useState('open');
  const [items, setItems] = useState<Report[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const toast = useToast();

  const load = useCallback(() => {
    api<Report[]>(`/admin/reports?status=${status}`).then(setItems).catch(setError);
  }, [status]);
  useEffect(load, [load]);

  async function resolve(id: number, s: string) {
    const resolution = s === 'resolved' ? prompt('Résolution') ?? '' : undefined;
    setBusy(id);
    try { await api(`/admin/reports/${id}`, { method: 'PATCH', body: { status: s, resolution } }); toast('success', 'Signalement mis à jour.'); load(); }
    catch (e) { toast('error', msg(e)); } finally { setBusy(null); }
  }

  if (error) return <ErrorBox error={error} onRetry={load} />;
  if (!items) return <SkeletonTable />;
  return (
    <div className="space-y-4">
      <select className={selectCls} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filtrer par statut">
        {['open', 'reviewing', 'resolved', 'dismissed'].map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      {!items.length ? <EmptyState title="Aucun signalement" /> : items.map((r) => (
        <div key={r.id} className="rounded-xl border border-white/10 bg-arena-card/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-white text-sm capitalize">{r.reason} — {r.targetType} #{r.targetId}</p>
            <StatusBadge status={r.status} />
          </div>
          {r.details && <p className="mt-2 text-sm text-slate-400">{r.details}</p>}
          <p className="mt-1 text-xs text-slate-500">par {r.reporterName ?? 'inconnu'} · {new Date(r.createdAt).toLocaleString('fr-FR')}</p>
          {r.status === 'open' && (
            <div className="mt-3 flex gap-2">
              <button onClick={() => resolve(r.id, 'reviewing')} disabled={busy === r.id}
                className="text-xs font-semibold border border-sky-500/40 text-sky-300 px-3 py-1.5 rounded-lg disabled:opacity-50">En cours</button>
              <button onClick={() => resolve(r.id, 'resolved')} disabled={busy === r.id}
                className="text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg disabled:opacity-50">Résoudre</button>
              <button onClick={() => resolve(r.id, 'dismissed')} disabled={busy === r.id}
                className="text-xs font-semibold border border-white/15 px-3 py-1.5 rounded-lg disabled:opacity-50">Rejeter</button>
            </div>
          )}
          {r.resolution && <p className="mt-2 text-xs text-slate-500">Résolution : {r.resolution}</p>}
        </div>
      ))}
    </div>
  );
}

// ── Journal d'audit ─────────────────────────────────────────────────
function AuditTab() {
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<AuditLog[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(() => {
    api<AuditLog[]>(`/admin/audit-logs?page=${page}&limit=50`).then(setItems).catch(setError);
  }, [page]);
  useEffect(load, [load]);
  if (error) return <ErrorBox error={error} onRetry={load} />;
  if (!items) return <SkeletonTable />;
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-white/10 overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead className="bg-white/5 text-slate-400 text-xs uppercase">
            <tr><th className="text-left px-4 py-2.5">Date</th><th className="text-left px-4 py-2.5">Acteur</th><th className="text-left px-4 py-2.5">Action</th><th className="text-left px-4 py-2.5">Cible</th><th className="text-left px-4 py-2.5">IP</th></tr>
          </thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.id} className="border-t border-white/5">
                <td className="px-4 py-2 text-xs text-slate-500 whitespace-nowrap">{new Date(a.createdAt).toLocaleString('fr-FR')}</td>
                <td className="px-4 py-2 text-slate-300">{a.actorName ?? '—'}</td>
                <td className="px-4 py-2 font-mono text-xs text-indigo-300">{a.action}</td>
                <td className="px-4 py-2 text-xs text-slate-400">{a.entityType ?? ''}{a.entityId ? ` #${a.entityId}` : ''}</td>
                <td className="px-4 py-2 text-xs text-slate-600">{a.ip ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex justify-center gap-3 text-sm">
        <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1.5 border border-white/15 rounded-lg disabled:opacity-40">←</button>
        <span className="text-slate-400 py-1.5">Page {page}</span>
        <button disabled={items.length < 50} onClick={() => setPage(page + 1)} className="px-3 py-1.5 border border-white/15 rounded-lg disabled:opacity-40">→</button>
      </div>
    </div>
  );
}

// ── Page ────────────────────────────────────────────────────────────
const TABS = [
  { id: 'overview', label: 'Vue d\'ensemble', desc: 'Analytics plateforme', icon: BarChart3 },
  { id: 'users', label: 'Utilisateurs', desc: 'Comptes & statuts', icon: Users },
  { id: 'applications', label: 'Candidatures', desc: 'Demandes organisateur', icon: UserCheck },
  { id: 'tournaments', label: 'Tournois', desc: 'Modération des concours', icon: Trophy },
  { id: 'reports', label: 'Signalements', desc: 'Signalements joueurs', icon: Flag },
  { id: 'audit', label: 'Journal d\'audit', desc: 'Traçabilité admin', icon: History },
] as const;

export default function AdminDashboard() {
  useBodyClass('bg-solid');
  const { logout } = useAuth();
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('overview');
  const active = TABS.find((t) => t.id === tab) ?? TABS[0];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="rounded-3xl border border-gold-500/30 bg-arena-card/80 backdrop-blur overflow-hidden shadow-2xl">
        {/* En-tête du studio admin */}
        <div className="p-5 sm:p-6 border-b border-white/10 bg-gold-500/[0.06] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gold-500 text-arena-bg flex items-center justify-center shadow-lg shadow-gold-500/25">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-white">Administration</h1>
              <p className="text-xs text-gold-300">Modération, utilisateurs et analytics plateforme</p>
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

        {/* Corps : modules à gauche / panneau actif à droite */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/10 p-5 space-y-4 bg-arena-bg/40">
            <h2 className="font-display font-bold text-sm uppercase tracking-wider text-slate-400">Modules</h2>
            <div className="space-y-2.5">
              {TABS.map((t) => {
                const Icon = t.icon;
                const isActive = t.id === tab;
                return (
                  <button key={t.id} onClick={() => setTab(t.id)}
                    className={`w-full p-3.5 rounded-2xl border text-left transition flex items-center gap-3 ${
                      isActive
                        ? 'border-gold-500/50 bg-gold-500/10'
                        : 'border-white/10 bg-arena-card hover:border-gold-500/30'
                    }`}>
                    <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${isActive ? 'bg-gold-500/20 text-gold-300' : 'bg-white/5 text-slate-400'}`}>
                      <Icon size={16} />
                    </span>
                    <span className="min-w-0">
                      <span className={`block font-display font-bold text-sm truncate ${isActive ? 'text-white' : 'text-slate-300'}`}>{t.label}</span>
                      <span className="block text-xs text-slate-500 truncate">{t.desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-8 p-5 sm:p-6">
            <div key={tab} className="page-enter">
              <div className="mb-5">
                <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <active.icon size={18} className="text-gold-400" /> {active.label}
                </h3>
                <p className="text-xs text-slate-500 mt-1">{active.desc}</p>
              </div>
              {tab === 'overview' && <OverviewTab />}
              {tab === 'users' && <UsersTab />}
              {tab === 'applications' && <ApplicationsTab />}
              {tab === 'tournaments' && <TournamentsTab />}
              {tab === 'reports' && <ReportsTab />}
              {tab === 'audit' && <AuditTab />}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
