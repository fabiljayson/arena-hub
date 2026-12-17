import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ticket, Users, Bell, User as UserIcon, LogOut, Check, X, Copy, ShieldCheck, Swords } from 'lucide-react';
import { api, ApiRequestError } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import type {
  Game, MyMatch, Notification, PlayerPass, Registration, Team, TeamDetail, TeamInvitation,
} from '../../types';
import { PageHeader, ErrorBox, EmptyState, Field, inputCls } from '../../components/ui';
import { RegistrationStatusBadge, StatusBadge } from '../../components/chrome';
import { Button, DashShell, SkeletonTable, useToast, useBodyClass } from '../../components/primitives';
import { GameArt } from '../../lib/gameAssets';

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
  const toast = useToast();

  async function cancel(id: number) {
    setBusy(id);
    try { await api(`/registrations/${id}`, { method: 'DELETE' }); toast('success', 'Inscription annulée.'); reload(); }
    catch (e) { toast('error', msg(e)); }
    finally { setBusy(null); }
  }

  if (loading) return <SkeletonTable />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data?.length) return <EmptyState title="Aucune inscription" hint="Explorez les tournois pour vous inscrire." />;
  return (
    <div className="space-y-3">
      {data.map((r) => (
        <div key={r.id} className="rounded-xl border border-white/10 bg-arena-card/60 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <GameArt slug={r.gameSlug} name={r.gameName} variant="thumb" className="w-11 h-11 rounded-lg border border-white/10 shrink-0 hidden sm:block" imgClassName="object-cover" />
            <div className="min-w-0">
              <p className="font-semibold text-white truncate">{r.tournamentTitle ?? `Tournoi #${r.tournamentId}`}</p>
              <p className="text-xs text-slate-500">{r.kind === 'team' ? 'Équipe' : 'Solo'} · {r.registeredAt ? new Date(r.registeredAt).toLocaleDateString('fr-FR') : ''}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <RegistrationStatusBadge status={r.status} />
            {['pending', 'confirmed', 'waitlisted'].includes(r.status) && (
              <Button variant="danger" size="sm" onClick={() => cancel(r.id)} disabled={busy === r.id}>
                {busy === r.id ? '…' : 'Annuler'}
              </Button>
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

  if (loading) return <SkeletonTable />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  return (
    <div className="space-y-6">
      <form onSubmit={doVerify} className="rounded-xl border border-white/10 bg-arena-card/60 p-4 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-48">
          <Field label="Vérifier un code Player Pass">
            <input className={`${inputCls} font-mono uppercase tracking-widest`} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="AH-XXXXXX" />
          </Field>
        </div>
        <Button type="submit" size="md">Vérifier</Button>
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
            <div key={p.code} className="rounded-2xl border border-gold-500/25 bg-arena-elevated p-5 card-hover relative overflow-hidden">
              <div className="absolute -top-10 -right-10 w-28 h-28 rounded-full bg-gold-500/10 blur-2xl" aria-hidden="true" />
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <GameArt slug={p.gameSlug} name={p.gameName} variant="thumb" className="w-11 h-11 rounded-lg border border-white/10 shrink-0" imgClassName="object-cover" />
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-gold-400">Player Pass</span>
                    <p className="text-sm font-semibold text-white truncate mt-0.5">{p.tournamentTitle}</p>
                  </div>
                </div>
                <button onClick={() => navigator.clipboard.writeText(p.code)} className="text-slate-500 hover:text-white" title="Copier"><Copy size={14} /></button>
              </div>
              <p className="mt-2 font-mono text-xl font-extrabold text-white tracking-widest">{p.code}</p>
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
  const toast = useToast();

  async function loadDetail(id: number) {
    setOpenId(id);
    try { setDetail(await api<TeamDetail>(`/teams/${id}`)); } catch { setDetail(null); }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/teams', { method: 'POST', body: { name: form.name, tag: form.tag, gameId: form.gameId ? Number(form.gameId) : null } });
      setCreating(false); setForm({ name: '', tag: '', gameId: '' }); toast('success', 'Équipe créée.'); reload();
    } catch (err) { toast('error', msg(err)); }
  }

  async function invite(teamId: number) {
    try {
      await api(`/teams/${teamId}/invitations`, { method: 'POST', body: { email: inviteEmail } });
      setInviteEmail(''); toast('success', 'Invitation envoyée par email.'); loadDetail(teamId);
    } catch (err) { toast('error', msg(err)); }
  }

  async function removeMember(teamId: number, userId: number) {
    try { await api(`/teams/${teamId}/members/${userId}`, { method: 'DELETE' }); loadDetail(teamId); reload(); }
    catch (err) { toast('error', msg(err)); }
  }

  async function leave(teamId: number) {
    try { await api(`/teams/${teamId}/leave`, { method: 'POST' }); setOpenId(null); reload(); }
    catch (err) { toast('error', msg(err)); }
  }

  if (loading) return <SkeletonTable />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant={creating ? 'ghost' : 'primary'} size="sm" onClick={() => setCreating(!creating)}>
          {creating ? 'Annuler' : '+ Nouvelle équipe'}
        </Button>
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
          <Button type="submit" size="md" className="!bg-emerald-600 hover:!bg-emerald-500">Créer</Button>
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
                    <Button variant="ghost" size="sm" onClick={() => invite(t.id)}>Inviter</Button>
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
  const toast = useToast();

  async function respond(id: number, accept: boolean) {
    setBusy(id);
    try { await api(`/teams/invitations/by-id/${id}/respond`, { method: 'POST', body: { accept } }); toast('success', accept ? 'Invitation acceptée.' : 'Invitation refusée.'); reload(); }
    catch (e) { toast('error', msg(e)); }
    finally { setBusy(null); }
  }

  if (loading) return <SkeletonTable />;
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
            <Button size="sm" className="!bg-emerald-600 hover:!bg-emerald-500" onClick={() => respond(i.id, true)} disabled={busy === i.id}>
              <Check size={13} /> Accepter
            </Button>
            <Button variant="ghost" size="sm" onClick={() => respond(i.id, false)} disabled={busy === i.id}>
              <X size={13} /> Refuser
            </Button>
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

  if (loading) return <SkeletonTable />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={markAll} disabled={busy || !data?.unread}>
          Tout marquer comme lu
        </Button>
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

// ── Mes matchs (T5) ─────────────────────────────────────────────────
function MatchCard({ m, onChanged }: { m: MyMatch; onChanged: () => void }) {
  const [disputing, setDisputing] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const done = ['completed', 'walkover'].includes(m.status);
  const oppScore = m.opponent?.score ?? null;
  const oppName = m.opponent ? `${m.opponent.name}${m.opponent.tag ? ` (${m.opponent.tag})` : ''}` : '—';

  async function submitDispute(e: React.FormEvent) {
    e.preventDefault();
    if (reason.trim().length < 5) { toast('error', 'Décrivez le problème (5 caractères min).'); return; }
    setBusy(true);
    try {
      await api(`/matches/${m.matchId}/dispute`, { method: 'POST', body: { reason: reason.trim() } });
      toast('success', 'Litige envoyé à l\'organisateur.');
      setDisputing(false); setReason(''); onChanged();
    } catch (err) { toast('error', msg(err)); }
    finally { setBusy(false); }
  }

  return (
    <div className="rounded-xl border border-white/10 bg-arena-card/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <Link to={`/tournois/${m.tournamentId}`} className="font-semibold text-white text-sm hover:text-indigo-300 transition-colors">
            {m.tournamentTitle}
          </Link>
          <p className="text-xs text-slate-500">
            {m.label ?? `Tour ${m.roundNumber} · Match ${m.position}`}
            {m.scheduledAt && !done ? ` · ${new Date(m.scheduledAt).toLocaleString('fr-FR')}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {m.openDisputes > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-rose-500/15 text-rose-300 border-rose-500/30">
              <Swords size={11} /> litige
            </span>
          )}
          <StatusBadge status={m.status} />
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-sm">
        <div className="min-w-0">
          <p className={`font-medium truncate ${m.myResult === 'win' ? 'text-emerald-300' : m.myResult === 'loss' ? 'text-rose-300' : 'text-slate-200'}`}>
            Vous <span className="text-slate-500">vs</span> {oppName}
            {m.opponent?.type === 'team' && <span className="ml-1.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-300/70">équipe</span>}
          </p>
        </div>
        {done && m.myScore != null && (
          <p className="font-mono font-bold text-white tabular-nums">
            {m.myScore} – {oppScore ?? '—'}
          </p>
        )}
      </div>
      {done && m.openDisputes === 0 && (
        <div className="mt-2">
          {disputing ? (
            <form onSubmit={submitDispute} className="flex flex-wrap gap-2">
              <input className={`${inputCls} flex-1 min-w-48 !py-1.5 text-sm`} placeholder="Motif de la contestation…"
                value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
              <Button type="submit" size="sm" variant="ghost" className="!border-rose-500/40 !text-rose-300" disabled={busy}>
                {busy ? '…' : 'Envoyer'}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setDisputing(false)}>Annuler</Button>
            </form>
          ) : (
            <button onClick={() => setDisputing(true)} className="text-xs text-slate-500 hover:text-rose-300 transition-colors">
              Contester ce résultat
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function MatchesTab() {
  const { data, loading, error, reload } = useTab(() => api<MyMatch[]>('/matches/me'));
  if (loading) return <SkeletonTable />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data?.length) return <EmptyState title="Aucun match" hint="Vos matchs apparaîtront ici une fois le tableau généré." />;
  const upcoming = data.filter((m) => ['scheduled', 'live'].includes(m.status));
  const done = data.filter((m) => !['scheduled', 'live'].includes(m.status));
  const group = (title: string, items: MyMatch[]) => items.length ? (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-2">{title} ({items.length})</h3>
      <div className="space-y-3">{items.map((m) => <MatchCard key={m.matchId} m={m} onChanged={reload} />)}</div>
    </div>
  ) : null;
  return <div className="space-y-6">{group('À venir', upcoming)}{group('Résultats', done)}</div>;
}

// ── Profil ──────────────────────────────────────────────────────────
function ProfileTab() {
  const { user, refreshUser } = useAuth();
  const [form, setForm] = useState({ displayName: user?.displayName ?? '', username: user?.username ?? '', avatarUrl: user?.avatarUrl ?? '' });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const { data: legal } = useTab(() => api<unknown[]>('/users/me/legal-status').catch(() => []), []);

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      await api('/users/me', { method: 'PATCH', body: { displayName: form.displayName, username: form.username, avatarUrl: form.avatarUrl || null } });
      await refreshUser();
      toast('success', 'Profil mis à jour.');
    } catch (err) { toast('error', msg(err)); }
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
      <Field label="Nom affiché"><input className={inputCls} required minLength={2} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></Field>
      <Field label="Pseudo"><input className={inputCls} required minLength={3} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></Field>
      <Field label="Avatar (URL)"><input className={inputCls} type="url" value={form.avatarUrl} onChange={(e) => setForm({ ...form, avatarUrl: e.target.value })} placeholder="https://…" /></Field>
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <ShieldCheck size={14} className="text-emerald-400" />
        Statut email : {user?.emailVerifiedAt ? 'vérifié' : 'non vérifié'}
        {legal && legal.length > 0 && ' · documents légaux acceptés'}
      </div>
      <Button type="submit" disabled={busy}>
        {busy ? 'Enregistrement…' : 'Enregistrer'}
      </Button>
    </form>
  );
}

// ── Page ────────────────────────────────────────────────────────────
const TABS = [
  { id: 'matchs', label: 'Matchs', icon: Swords },
  { id: 'inscriptions', label: 'Inscriptions', icon: Ticket },
  { id: 'pass', label: 'Player Pass', icon: Ticket },
  { id: 'equipes', label: 'Équipes', icon: Users },
  { id: 'invitations', label: 'Invitations', icon: Users },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profil', label: 'Profil', icon: UserIcon },
] as const;

export default function PlayerDashboard() {
  useBodyClass('bg-solid');
  const { user, logout } = useAuth();
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('matchs');

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <PageHeader title={`Bonjour, ${user?.displayName ?? 'joueur'}`} subtitle="Votre espace joueur" />
      <DashShell tabs={TABS} active={tab} onChange={setTab} footer={(
        <div className="flex flex-col gap-1">
          {user?.roles.includes('organizer') && (
            <Link to="/organisateur" className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-white/[0.04] transition-colors">
              <ShieldCheck size={15} /> Espace organisateur
            </Link>
          )}
          {user?.roles.includes('admin') && (
            <Link to="/admin" className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-gold-300/80 hover:text-gold-300 hover:bg-gold-500/[0.06] transition-colors">
              <ShieldCheck size={15} /> Administration
            </Link>
          )}
          <button onClick={logout} className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-rose-300 hover:bg-rose-500/[0.06] transition-colors text-left">
            <LogOut size={15} /> Déconnexion
          </button>
        </div>
      )}>
        <div key={tab} className="page-enter">
          {tab === 'matchs' && <MatchesTab />}
          {tab === 'inscriptions' && <RegistrationsTab />}
          {tab === 'pass' && <PassTab />}
          {tab === 'equipes' && <TeamsTab />}
          {tab === 'invitations' && <InvitationsTab />}
          {tab === 'notifications' && <NotificationsTab />}
          {tab === 'profil' && <ProfileTab />}
        </div>
      </DashShell>
    </div>
  );
}
