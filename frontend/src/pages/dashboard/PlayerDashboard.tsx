import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ticket, Users, Bell, User as UserIcon, LogOut, Check, X, Copy, ShieldCheck } from 'lucide-react';
import { api, ApiRequestError } from '../../../lib/api';
import { useAuth } from '../../../contexts/AuthContext';
import type {
  Game, Notification, PlayerPass, Registration, Team, TeamDetail, TeamInvitation,
} from '../../../types';
import { PageHeader, Spinner, ErrorBox, EmptyState, Field, inputCls } from '../../../components/ui';
import { StatusBadge } from '../../../components/chrome';

function useTab<T>(fetcher: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const reload = useCallback(() => {
    setLoading(true); setError(null);
    fetcher().then(setData).catch(setError).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(reload, [reload]);
  return { data, loading, error, reload };
}

function msg(e: unknown): string {
  return e instanceof ApiRequestError ? e.apiError.message : 'Une erreur est survenue';
}

// ── Inscriptions ────────────────────────────────────────────────────
function RegistrationsTab() {
  const { data, loading, error, reload } = useTab(() => api<Registration[]>('/registrations/mine'));
  const [busy, setBusy] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function cancel(id: number) {
    setBusy(id); setNotice(null);
    try { await api(`/registrations/${id}`, { method: 'DELETE' }); setNotice('Inscription annulée.'); reload(); }
    catch (e) { setNotice(msg(e)); }
    finally { setBusy(null); }
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data?.length) return <EmptyState title="Aucune inscription" hint="Explorez les tournois pour vous inscrire." />;
  return (
    <div className="space-y-3">
      {notice && <p className="text-sm text-emerald-300">{notice}</p>}
      {data.map((r) => (
        <div key={r.id} className="rounded-xl border border-white/10 bg-arena-card/60 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-white">{r.tournamentTitle ?? `Tournoi #${r.tournamentId}`}</p>
            <p className="text-xs text-slate-500">{r.kind === 'team' ? 'Équipe' : 'Solo'} · {r.registeredAt ? new Date(r.registeredAt).toLocaleDateString('fr-FR') : ''}</p>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge status={r.status} />
            {r.status === 'registered' && (
              <button onClick={() => cancel(r.id)} disabled={busy === r.id}
                className="text-xs font-semibold text-rose-300 hover:text-rose-200 border border-rose-500/30 rounded-lg px-3 py-1.5 hover:bg-rose-500/10 disabled:opacity-50">
                {busy === r.id ? '…' : 'Annuler'}
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Player Pass ─────────────────────────────────────────────────────
function PassTab() {
  const { data, loading, error, reload } = useTab(() => api<PlayerPass[]>('/player-passes/mine'));
  const [code, setCode] = useState('');
  const [verify, setVerify] = useState<{ valid: boolean; tournament?: { title: string }; holder?: string } | null>(null);
  const [vErr, setVErr] = useState<string | null>(null);

  async function doVerify(e: React.FormEvent) {
    e.preventDefault(); setVErr(null); setVerify(null);
    try { setVerify(await api(`/player-passes/verify?code=${encodeURIComponent(code)}`)); }
    catch (err) { setVErr(msg(err)); }
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  return (
    <div className="space-y-6">
      <form onSubmit={doVerify} className="rounded-xl border border-white/10 bg-arena-card/60 p-4 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-48">
          <Field label="Vérifier un code Player Pass">
            <input className={inputCls} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="AH-XXXXXX" />
          </Field>
        </div>
        <button className="bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold px-5 py-2.5 rounded-lg">Vérifier</button>
      </form>
      {vErr && <p className="text-sm text-rose-300">{vErr}</p>}
      {verify && (
        <div className={`rounded-xl border p-4 text-sm ${verify.valid ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : 'border-rose-500/30 bg-rose-500/10 text-rose-200'}`}>
          {verify.valid
            ? <>Pass valide — <span className="font-semibold">{verify.tournament?.title}</span>{verify.holder ? ` · ${verify.holder}` : ''}</>
            : 'Pass invalide ou révoqué.'}
        </div>
      )}
      {!data?.length ? <EmptyState title="Aucun Player Pass" hint="Vos passes apparaissent ici après chaque inscription confirmée." /> : (
        <div className="grid sm:grid-cols-2 gap-4">
          {data.map((p) => (
            <div key={p.code} className="rounded-xl border border-gold-500/25 bg-gradient-to-br from-arena-elevated to-arena-card p-5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-gold-400">Player Pass</span>
                <button onClick={() => navigator.clipboard.writeText(p.code)} className="text-slate-500 hover:text-white" title="Copier"><Copy size={14} /></button>
              </div>
              <p className="mt-2 font-mono text-xl font-extrabold text-white tracking-widest">{p.code}</p>
              <p className="mt-2 text-sm text-slate-300 truncate">{p.tournamentTitle}</p>
              <p className="text-xs text-slate-500 mt-0.5">{p.gameName}{p.teamName ? ` · ${p.teamName}` : ''}</p>
              <div className="mt-3 flex items-center gap-2">
                {p.revokedAt ? <span className="text-xs text-rose-400">Révoqué</span> : <StatusBadge status={p.tournamentStatus} />}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Équipes ─────────────────────────────────────────────────────────
function TeamsTab() {
  const { data, loading, error, reload } = useTab(() => api<Team[]>('/teams/mine'));
  const { data: games } = useTab(() => api<Game[]>('/catalog/games'), []);
  const [openId, setOpenId] = useState<number | null>(null);
  const [detail, setDetail] = useState<TeamDetail | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: '', tag: '', gameId: '' });
  const [notice, setNotice] = useState<string | null>(null);

  async function loadDetail(id: number) {
    setOpenId(id);
    try { setDetail(await api<TeamDetail>(`/teams/${id}`)); } catch { setDetail(null); }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault(); setNotice(null);
    try {
      await api('/teams', { method: 'POST', body: { name: form.name, tag: form.tag, gameId: form.gameId ? Number(form.gameId) : null } });
      setCreating(false); setForm({ name: '', tag: '', gameId: '' }); setNotice('Équipe créée.'); reload();
    } catch (err) { setNotice(msg(err)); }
  }

  async function invite(teamId: number) {
    setNotice(null);
    try {
      await api(`/teams/${teamId}/invitations`, { method: 'POST', body: { email: inviteEmail } });
      setInviteEmail(''); setNotice('Invitation envoyée par email.'); loadDetail(teamId);
    } catch (err) { setNotice(msg(err)); }
  }

  async function removeMember(teamId: number, userId: number) {
    try { await api(`/teams/${teamId}/members/${userId}`, { method: 'DELETE' }); loadDetail(teamId); reload(); }
    catch (err) { setNotice(msg(err)); }
  }

  async function leave(teamId: number) {
    try { await api(`/teams/${teamId}/leave`, { method: 'POST' }); setOpenId(null); reload(); }
    catch (err) { setNotice(msg(err)); }
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  return (
    <div className="space-y-4">
      {notice && <p className="text-sm text-emerald-300">{notice}</p>}
      <div className="flex justify-end">
        <button onClick={() => setCreating(!creating)} className="text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg">
          {creating ? 'Annuler' : '+ Nouvelle équipe'}
        </button>
      </div>
      {creating && (
        <form onSubmit={create} className="rounded-xl border border-white/10 bg-arena-card/60 p-4 grid sm:grid-cols-4 gap-3 items-end">
          <Field label="Nom"><input className={inputCls} required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Tag"><input className={inputCls} required minLength={2} maxLength={16} value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value.toUpperCase() })} /></Field>
          <Field label="Jeu (optionnel)">
            <select className={inputCls} value={form.gameId} onChange={(e) => setForm({ ...form, gameId: e.target.value })}>
              <option value="">—</option>
              {games?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </Field>
          <button className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2.5 rounded-lg">Créer</button>
        </form>
      )}
      {!data?.length ? <EmptyState title="Aucune équipe" hint="Créez une équipe pour participer aux tournois par équipe." /> : (
        <div className="space-y-3">
          {data.map((t) => (
            <div key={t.id} className="rounded-xl border border-white/10 bg-arena-card/60">
              <button onClick={() => openId === t.id ? setOpenId(null) : loadDetail(t.id)}
                className="w-full p-4 flex items-center justify-between text-left">
                <div>
                  <p className="font-semibold text-white">{t.name} {t.tag && <span className="text-indigo-300 font-mono text-sm">[{t.tag}]</span>}</p>
                  <p className="text-xs text-slate-500">{t.memberCount ?? 0} membre(s)</p>
                </div>
                <span className="text-xs text-slate-500">{openId === t.id ? '▲' : '▼'}</span>
              </button>
              {openId === t.id && detail?.id === t.id && (
                <div className="border-t border-white/10 p-4 space-y-3">
                  <ul className="space-y-1.5">
                    {detail.members.map((m) => (
                      <li key={m.userId} className="flex items-center justify-between text-sm">
                        <span className="text-slate-200">{m.displayName} <span className="text-slate-500">@{m.username}</span>
                          {m.role === 'captain' && <span className="ml-2 text-[10px] font-bold text-gold-400 uppercase">Capitaine</span>}</span>
                        {m.role !== 'captain' && (
                          <button onClick={() => removeMember(t.id, m.userId)} className="text-xs text-rose-300 hover:underline">Retirer</button>
                        )}
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-2">
                    <input className={`${inputCls} flex-1`} placeholder="email@exemple.com" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} />
                    <button onClick={() => invite(t.id)} className="text-sm font-semibold bg-white/10 hover:bg-white/15 px-4 py-2 rounded-lg">Inviter</button>
                  </div>
                  <button onClick={() => leave(t.id)} className="text-xs text-rose-300 hover:underline">Quitter l'équipe</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Invitations ─────────────────────────────────────────────────────
function InvitationsTab() {
  const { data, loading, error, reload } = useTab(() => api<TeamInvitation[]>('/teams/invitations'));
  const [busy, setBusy] = useState<number | null>(null);

  async function respond(id: number, accept: boolean) {
    setBusy(id);
    try { await api(`/teams/invitations/by-id/${id}/respond`, { method: 'POST', body: { accept } }); reload(); }
    catch (e) { alert(msg(e)); }
    finally { setBusy(null); }
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data?.length) return <EmptyState title="Aucune invitation" hint="Les invitations d'équipe apparaîtront ici." />;
  return (
    <div className="space-y-3">
      {data.map((i) => (
        <div key={i.id} className="rounded-xl border border-white/10 bg-arena-card/60 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-white">{i.teamName} {i.teamTag && <span className="text-indigo-300 font-mono text-sm">[{i.teamTag}]</span>}</p>
            <p className="text-xs text-slate-500">Invité par {i.inviterName ?? 'un membre'} · expire le {new Date(i.expiresAt).toLocaleDateString('fr-FR')}</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => respond(i.id, true)} disabled={busy === i.id}
              className="flex items-center gap-1 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg disabled:opacity-50">
              <Check size={13} /> Accepter
            </button>
            <button onClick={() => respond(i.id, false)} disabled={busy === i.id}
              className="flex items-center gap-1 text-xs font-semibold border border-white/15 hover:bg-white/5 px-3 py-1.5 rounded-lg disabled:opacity-50">
              <X size={13} /> Refuser
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Notifications ───────────────────────────────────────────────────
function NotificationsTab() {
  const { data, loading, error, reload } = useTab(() => api<{ items: Notification[]; unread: number }>('/notifications'));
  const [busy, setBusy] = useState(false);

  async function markAll() {
    setBusy(true);
    try { await api('/notifications/read-all', { method: 'POST' }); reload(); } finally { setBusy(false); }
  }
  async function markOne(id: number) {
    await api(`/notifications/${id}/read`, { method: 'POST' }).catch(() => {});
    reload();
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button onClick={markAll} disabled={busy || !data?.unread}
          className="text-xs font-semibold text-indigo-300 hover:text-indigo-200 disabled:opacity-40">
          Tout marquer comme lu
        </button>
      </div>
      {!data?.items.length ? <EmptyState title="Aucune notification" /> : data.items.map((n) => (
        <button key={n.id} onClick={() => !n.readAt && markOne(n.id)}
          className={`w-full text-left rounded-xl border p-4 transition-colors ${n.readAt ? 'border-white/5 bg-arena-card/40 opacity-70' : 'border-indigo-500/30 bg-indigo-500/5 hover:bg-indigo-500/10'}`}>
          <div className="flex items-center justify-between gap-3">
            <p className="font-semibold text-white text-sm">{n.title}</p>
            <span className="text-[11px] text-slate-500 whitespace-nowrap">{new Date(n.createdAt).toLocaleString('fr-FR')}</span>
          </div>
          {n.body && <p className="mt-1 text-sm text-slate-400">{n.body}</p>}
        </button>
      ))}
    </div>
  );
}

// ── Profil ──────────────────────────────────────────────────────────
function ProfileTab() {
  const { user, refreshUser } = useAuth();
  const [form, setForm] = useState({ displayName: user?.displayName ?? '', username: user?.username ?? '', avatarUrl: user?.avatarUrl ?? '' });
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: legal } = useTab(() => api<unknown[]>('/users/me/legal-status').catch(() => []), []);

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setNotice(null);
    try {
      await api('/users/me', { method: 'PATCH', body: { displayName: form.displayName, username: form.username, avatarUrl: form.avatarUrl || null } });
      await refreshUser();
      setNotice({ ok: true, text: 'Profil mis à jour.' });
    } catch (err) { setNotice({ ok: false, text: msg(err) }); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={save} className="rounded-xl border border-white/10 bg-arena-card/60 p-6 max-w-lg space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-full bg-indigo-600/30 flex items-center justify-center font-display font-bold text-indigo-200">
          {(user?.displayName ?? '?').slice(0, 2).toUpperCase()}
        </div>
        <div>
          <p className="font-semibold text-white">{user?.displayName}</p>
          <p className="text-xs text-slate-500">@{user?.username} · {user?.email}</p>
        </div>
      </div>
      {notice && <p className={`text-sm ${notice.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{notice.text}</p>}
      <Field label="Nom affiché"><input className={inputCls} required minLength={2} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></Field>
      <Field label="Pseudo"><input className={inputCls} required minLength={3} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></Field>
      <Field label="Avatar (URL)"><input className={inputCls} type="url" value={form.avatarUrl} onChange={(e) => setForm({ ...form, avatarUrl: e.target.value })} placeholder="https://…" /></Field>
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <ShieldCheck size={14} className="text-emerald-400" />
        Statut email : {user?.emailVerifiedAt ? 'vérifié' : 'non vérifié'}
        {legal && legal.length > 0 && ' · documents légaux acceptés'}
      </div>
      <button disabled={busy} className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold px-6 py-2.5 rounded-lg">
        {busy ? 'Enregistrement…' : 'Enregistrer'}
      </button>
    </form>
  );
}

// ── Page ────────────────────────────────────────────────────────────
const TABS = [
  { id: 'inscriptions', label: 'Inscriptions', icon: Ticket },
  { id: 'pass', label: 'Player Pass', icon: Ticket },
  { id: 'equipes', label: 'Équipes', icon: Users },
  { id: 'invitations', label: 'Invitations', icon: Users },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profil', label: 'Profil', icon: UserIcon },
] as const;

export default function PlayerDashboard() {
  const { user, logout } = useAuth();
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('inscriptions');

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <PageHeader title={`Bonjour, ${user?.displayName ?? 'joueur'}`} subtitle="Votre espace joueur">
        <div className="flex gap-2">
          {user?.roles.includes('organizer') && (
            <Link to="/organisateur" className="text-sm font-semibold border border-indigo-500/40 text-indigo-300 px-4 py-2 rounded-lg hover:bg-indigo-500/10">Espace organisateur →</Link>
          )}
          {user?.roles.includes('admin') && (
            <Link to="/admin" className="text-sm font-semibold border border-gold-500/40 text-gold-300 px-4 py-2 rounded-lg hover:bg-gold-500/10">Administration →</Link>
          )}
          <button onClick={logout} className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-rose-300 px-3 py-2">
            <LogOut size={14} /> Déconnexion
          </button>
        </div>
      </PageHeader>
      <div className="flex gap-1 border-b border-white/10 overflow-x-auto mb-6">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${tab === t.id ? 'border-indigo-500 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'}`}>
            <t.icon size={14} /> {t.label}
          </button>
        ))}
      </div>
      {tab === 'inscriptions' && <RegistrationsTab />}
      {tab === 'pass' && <PassTab />}
      {tab === 'equipes' && <TeamsTab />}
      {tab === 'invitations' && <InvitationsTab />}
      {tab === 'notifications' && <NotificationsTab />}
      {tab === 'profil' && <ProfileTab />}
    </div>
  );
}
