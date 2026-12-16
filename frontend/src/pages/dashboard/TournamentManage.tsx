import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ClipboardList, LogOut, Plus, Swords, Trophy } from 'lucide-react';
import { api, ApiRequestError } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import type {
  Match, MatchParticipant, OrganizerRegistration, RankingEntry, TournamentDetail,
} from '../../types';
import { PageHeader, ErrorBox, EmptyState, Field, inputCls } from '../../components/ui';
import { StatusBadge } from '../../components/chrome';
import { Button, ConfirmDialog, DashShell, SkeletonTable, useToast, useBodyClass } from '../../components/primitives';

function msg(e: unknown) {
  return e instanceof ApiRequestError ? e.apiError.message : 'Une erreur est survenue';
}

function partLabel(p: MatchParticipant) {
  return p.participantType === 'team'
    ? `${p.teamName ?? 'Équipe'}${p.teamTag ? ` (${p.teamTag})` : ''}`
    : (p.userDisplayName ?? p.userName ?? `Joueur #${p.userId}`);
}

// ── Inscriptions / check-in ─────────────────────────────────────────
function RegistrationsPanel({ tournamentId, status }: { tournamentId: number; status: string }) {
  const [regs, setRegs] = useState<OrganizerRegistration[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const toast = useToast();

  const load = useCallback(() => {
    api<OrganizerRegistration[]>(`/organizer/tournaments/${tournamentId}/registrations`)
      .then(setRegs).catch(setError);
  }, [tournamentId]);
  useEffect(load, [load]);

  async function checkIn(regId: number) {
    setBusy(regId);
    try { await api(`/organizer/registrations/${regId}/check-in`, { method: 'POST' }); toast('success', 'Check-in enregistré.'); load(); }
    catch (e) { toast('error', msg(e)); } finally { setBusy(null); }
  }

  async function setStatus(regId: number, s: string) {
    setBusy(regId);
    try { await api(`/organizer/registrations/${regId}/status`, { method: 'PATCH', body: { status: s } }); load(); }
    catch (e) { toast('error', msg(e)); } finally { setBusy(null); }
  }

  if (regs === null) return error ? <ErrorBox error={error} onRetry={load} /> : <SkeletonTable />;
  const active = regs.filter((r) => !['cancelled', 'rejected'].includes(r.status));
  if (!active.length) return <EmptyState title="Aucun inscrit" />;
  const canCheckIn = ['check_in', 'in_progress'].includes(status);

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-white/10 overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead className="bg-white/5 text-slate-400 text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-4 py-3">Participant</th><th className="text-left px-4 py-3">Type</th>
              <th className="text-left px-4 py-3">Pass</th><th className="text-left px-4 py-3">Statut</th>
              <th className="text-left px-4 py-3">Check-in</th><th className="text-left px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {active.map((r) => (
              <tr key={r.id} className="border-t border-white/5">
                <td className="px-4 py-3">
                  <p className="text-slate-200 font-medium">{r.teamName ?? r.displayName}</p>
                  <p className="text-xs text-slate-500">{r.teamName ? r.teamTag : `@${r.username}`}{r.playerTag ? ` · ${r.playerTag}` : ''}</p>
                </td>
                <td className="px-4 py-3 text-slate-400">{r.kind === 'team' ? 'Équipe' : 'Solo'}</td>
                <td className="px-4 py-3 font-mono text-xs text-gold-300">{r.passCode ?? '—'}</td>
                <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                <td className="px-4 py-3 text-slate-400">{r.checkInCount > 0 ? '✓' : '—'}</td>
                <td className="px-4 py-3">
                  <div className="flex gap-2">
                    {canCheckIn && r.status === 'registered' && (
                      <Button size="sm" className="!bg-emerald-600 hover:!bg-emerald-500" onClick={() => checkIn(r.id)} disabled={busy === r.id}>Check-in</Button>
                    )}
                    <select value={r.status} disabled={busy === r.id}
                      onChange={(e) => setStatus(r.id, e.target.value)}
                      className="text-xs rounded border border-white/15 bg-arena-elevated px-2 py-1 text-slate-300">
                      {['registered', 'checked_in', 'waitlisted', 'rejected'].map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Matchs / bracket ────────────────────────────────────────────────
function MatchesPanel({ tournament, regs }: { tournament: TournamentDetail; regs: OrganizerRegistration[] }) {
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [rankings, setRankings] = useState<RankingEntry[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [resultFor, setResultFor] = useState<number | null>(null);
  const [scores, setScores] = useState({ s1: '', s2: '' });
  const [form, setForm] = useState({ roundNumber: '1', label: '', bestOf: '1', scheduledAt: '', p1: '', p2: '' });
  const toast = useToast();
  const [deletingMatch, setDeletingMatch] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const tid = tournament.id;
  const editable = ['registration_closed', 'check_in', 'in_progress'].includes(tournament.status);
  const canResult = tournament.status === 'in_progress';

  const load = useCallback(() => {
    Promise.all([
      api<Match[]>(`/tournaments/${tid}/matches`),
      api<{ items: RankingEntry[] }>(`/tournaments/${tid}/rankings`),
    ]).then(([m, r]) => { setMatches(m); setRankings(r.items); }).catch(setError);
  }, [tid]);
  useEffect(load, [load]);

  const participants = regs.filter((r) => ['registered', 'checked_in'].includes(r.status));
  const optLabel = (r: OrganizerRegistration) =>
    `${r.teamName ? `${r.teamName} (${r.teamTag})` : r.displayName} — ${r.kind === 'team' ? 'équipe' : 'solo'}`;

  async function createMatch(e: React.FormEvent) {
    e.preventDefault();
    const [a, b] = [form.p1, form.p2];
    if (!a || !b || a === b) { toast('error', 'Choisissez deux participants différents.'); return; }
    const parse = (v: string) => {
      const [type, id] = v.split(':');
      return { side: 0 as 1 | 2, participantType: type as 'user' | 'team', ...(type === 'user' ? { userId: Number(id) } : { teamId: Number(id) }) };
    };
    try {
      await api(`/tournaments/${tid}/matches`, {
        method: 'POST',
        body: {
          roundNumber: Number(form.roundNumber), label: form.label || undefined,
          bestOf: form.bestOf ? Number(form.bestOf) : undefined,
          scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : undefined,
          participants: [{ ...parse(a), side: 1 }, { ...parse(b), side: 2 }],
        },
      });
      setShowForm(false); setForm({ ...form, p1: '', p2: '', label: '' }); toast('success', 'Match créé.'); load();
    } catch (err) { toast('error', msg(err)); }
  }

  async function act(matchId: number, action: 'live' | 'void' | 'scheduled') {
    setBusy(matchId);
    try { await api(`/matches/${matchId}`, { method: 'PATCH', body: { status: action } }); load(); }
    catch (e) { toast('error', msg(e)); } finally { setBusy(null); }
  }

  async function submitResult(matchId: number) {
    setBusy(matchId);
    try {
      await api(`/matches/${matchId}/result`, { method: 'POST', body: { scoreSide1: Number(scores.s1), scoreSide2: Number(scores.s2) } });
      setResultFor(null); setScores({ s1: '', s2: '' }); toast('success', 'Résultat enregistré.'); load();
    } catch (e) { toast('error', msg(e)); } finally { setBusy(null); }
  }

  async function confirmDeleteMatch() {
    if (deletingMatch === null) return;
    setDeleteBusy(true);
    try { await api(`/matches/${deletingMatch}`, { method: 'DELETE' }); setDeletingMatch(null); load(); }
    catch (e) { toast('error', msg(e)); }
    finally { setDeleteBusy(false); }
  }

  if (matches === null) return error ? <ErrorBox error={error} onRetry={load} /> : <SkeletonTable />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="font-display font-bold text-white">Matchs ({matches.length})</h3>
        {editable && (
          <Button size="sm" variant={showForm ? 'ghost' : 'primary'} onClick={() => setShowForm(!showForm)}>
            <Plus size={13} /> {showForm ? 'Fermer' : 'Ajouter un match'}
          </Button>
        )}
      </div>

      {showForm && (
        <form onSubmit={createMatch} className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-4 grid sm:grid-cols-3 gap-3">
          <Field label="Manche"><input className={inputCls} type="number" min={1} value={form.roundNumber} onChange={(e) => setForm({ ...form, roundNumber: e.target.value })} /></Field>
          <Field label="Libellé"><input className={inputCls} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Quarts de finale…" /></Field>
          <Field label="Best of"><select className={inputCls} value={form.bestOf} onChange={(e) => setForm({ ...form, bestOf: e.target.value })}>
            {[1, 3, 5, 7].map((n) => <option key={n} value={n}>BO{n}</option>)}
          </select></Field>
          <Field label="Date/heure"><input className={inputCls} type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} /></Field>
          <Field label="Côté 1">
            <select className={inputCls} required value={form.p1} onChange={(e) => setForm({ ...form, p1: e.target.value })}>
              <option value="">—</option>
              {participants.map((r) => {
                const v = `${r.kind === 'team' ? 'team' : 'user'}:${r.teamId ?? r.userId}`;
                return <option key={v} value={v}>{optLabel(r)}</option>;
              })}
            </select>
          </Field>
          <Field label="Côté 2">
            <select className={inputCls} required value={form.p2} onChange={(e) => setForm({ ...form, p2: e.target.value })}>
              <option value="">—</option>
              {participants.map((r) => {
                const v = `${r.kind === 'team' ? 'team' : 'user'}:${r.teamId ?? r.userId}`;
                return <option key={v} value={v}>{optLabel(r)}</option>;
              })}
            </select>
          </Field>
          <div className="sm:col-span-3">
            <Button type="submit" size="md">Créer le match</Button>
          </div>
        </form>
      )}

      {!matches.length ? <EmptyState title="Aucun match" hint={editable ? 'Créez le premier match du bracket.' : 'Le bracket n\'a pas encore été publié.'} /> : (
        <div className="space-y-3">
          {matches.map((m) => (
            <div key={m.id} className="rounded-xl border border-white/10 bg-arena-card/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-white text-sm">
                    {m.label ?? `Manche ${m.roundNumber} · Match ${m.position}`}
                    {m.bestOf ? <span className="ml-2 text-xs text-slate-500 font-normal">BO{m.bestOf}</span> : null}
                  </p>
                  {m.scheduledAt && <p className="text-xs text-slate-500">{new Date(m.scheduledAt).toLocaleString('fr-FR')}</p>}
                </div>
                <StatusBadge status={m.status} />
              </div>
              <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm">
                {([1, 2] as const).map((side) => {
                  const p = m.participants.find((x) => x.side === side);
                  return (
                    <div key={side} className={side === 2 ? 'text-right' : ''} style={{ gridColumn: side === 1 ? 1 : 3 }}>
                      <p className={p?.result === 'win' ? 'text-emerald-300 font-semibold' : 'text-slate-200'}>
                        {p ? partLabel(p) : '—'}
                      </p>
                      {p?.score != null && <p className="text-xs text-slate-500">score {p.score}</p>}
                    </div>
                  );
                })}
                <span className="text-slate-600 font-bold text-xs" style={{ gridColumn: 2 }}>VS</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {editable && m.status === 'scheduled' && (
                  <Button size="sm" onClick={() => act(m.id, 'live')} disabled={busy === m.id}>Passer en live</Button>
                )}
                {canResult && ['scheduled', 'live'].includes(m.status) && (
                  <Button size="sm" variant="ghost" className="!border-emerald-500/40 !text-emerald-300 hover:!bg-emerald-500/10"
                    onClick={() => { setResultFor(resultFor === m.id ? null : m.id); setScores({ s1: '', s2: '' }); }}>
                    Saisir résultat
                  </Button>
                )}
                {editable && m.status !== 'completed' && m.status !== 'void' && (
                  <>
                    {m.status === 'live' && <Button size="sm" variant="ghost" onClick={() => act(m.id, 'scheduled')}>Reprogrammer</Button>}
                    <Button size="sm" variant="ghost" className="!border-amber-500/40 !text-amber-300 hover:!bg-amber-500/10" onClick={() => act(m.id, 'void')}>Annuler (void)</Button>
                    <button onClick={() => setDeletingMatch(m.id)} className="text-xs text-rose-300 hover:text-rose-200 px-2 py-1 transition-colors">Supprimer</button>
                  </>
                )}
              </div>
              {resultFor === m.id && (
                <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 flex flex-wrap items-end gap-3">
                  <Field label="Score côté 1">
                    <input className={`${inputCls} w-20`} type="number" min={0} value={scores.s1} onChange={(e) => setScores({ ...scores, s1: e.target.value })} />
                  </Field>
                  <span className="pb-2 text-slate-500 font-bold">—</span>
                  <Field label="Score côté 2">
                    <input className={`${inputCls} w-20`} type="number" min={0} value={scores.s2} onChange={(e) => setScores({ ...scores, s2: e.target.value })} />
                  </Field>
                  <Button size="sm" className="!bg-emerald-600 hover:!bg-emerald-500" onClick={() => submitResult(m.id)} disabled={busy === m.id || scores.s1 === '' || scores.s2 === ''}>
                    Valider
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {rankings.length > 0 && (
        <div>
          <h3 className="font-display font-bold text-white mb-3 flex items-center gap-2"><Trophy size={16} className="text-gold-400" /> Classement</h3>
          <div className="rounded-xl border border-white/10 overflow-x-auto">
            <table className="w-full text-sm min-w-[560px]">
              <thead className="bg-white/5 text-slate-400 text-xs uppercase tracking-wide">
                <tr><th className="text-left px-4 py-2.5">#</th><th className="text-left px-4 py-2.5">Participant</th><th className="text-left px-4 py-2.5">Pts</th><th className="text-left px-4 py-2.5">V</th><th className="text-left px-4 py-2.5">D</th></tr>
              </thead>
              <tbody>
                {rankings.map((r, i) => (
                  <tr key={`${r.entityType}-${r.entityId}`} className="border-t border-white/5">
                    <td className="px-4 py-2.5 text-slate-400">{i + 1}</td>
                    <td className="px-4 py-2.5 text-slate-200">{r.entityType === 'team' ? `${r.teamName} (${r.teamTag})` : (r.userDisplayName ?? r.userName)}</td>
                    <td className="px-4 py-2.5 font-semibold text-gold-300">{r.points}</td>
                    <td className="px-4 py-2.5 text-emerald-300">{r.wins}</td>
                    <td className="px-4 py-2.5 text-rose-300">{r.losses}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={deletingMatch !== null}
        title="Supprimer le match ?"
        message="Le match et son résultat éventuel seront définitivement supprimés."
        confirmLabel="Supprimer" danger busy={deleteBusy}
        onConfirm={confirmDeleteMatch} onCancel={() => setDeletingMatch(null)}
      />
    </div>
  );
}

// ── Résultats officiels ─────────────────────────────────────────────
function ResultsPanel({ tournament, regs }: { tournament: TournamentDetail; regs: OrganizerRegistration[] }) {
  const [rows, setRows] = useState<{ placement: string; entity: string; points: string; prize: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const editable = ['in_progress', 'completed'].includes(tournament.status);
  const entities = regs.filter((r) => ['registered', 'checked_in'].includes(r.status));

  function addRow() { setRows([...rows, { placement: String(rows.length + 1), entity: '', points: '0', prize: '' }]); }
  function setRow(i: number, k: string, v: string) {
    setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  }

  async function publish() {
    setBusy(true);
    try {
      const results = rows.filter((r) => r.entity).map((r) => {
        const [type, id] = r.entity.split(':');
        return { placement: Number(r.placement), entityType: type as 'user' | 'team', entityId: Number(id), points: Number(r.points), prizeLabel: r.prize || undefined };
      });
      await api(`/tournaments/${tournament.id}/results`, { method: 'PUT', body: { results } });
      toast('success', `${results.length} résultat(s) publié(s).`);
    } catch (e) { toast('error', msg(e)); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      {tournament.results.length > 0 && (
        <div className="rounded-xl border border-white/10 overflow-x-auto">
          <table className="w-full text-sm min-w-[520px]">
            <thead className="bg-white/5 text-slate-400 text-xs uppercase"><tr><th className="text-left px-4 py-2">Rang</th><th className="text-left px-4 py-2">Participant</th><th className="text-left px-4 py-2">Pts</th><th className="text-left px-4 py-2">Prix</th></tr></thead>
            <tbody>
              {tournament.results.map((r) => (
                <tr key={r.placement} className="border-t border-white/5">
                  <td className="px-4 py-2 font-bold text-gold-300">#{r.placement}</td>
                  <td className="px-4 py-2 text-slate-200">{r.entityType === 'team' ? `${r.teamName} (${r.teamTag})` : r.userName}</td>
                  <td className="px-4 py-2 text-slate-300">{r.points}</td>
                  <td className="px-4 py-2 text-slate-400">{r.prizeLabel ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editable ? (
        <div className="space-y-3">
          <p className="text-sm text-slate-400">Composer le podium officiel (remplace les résultats existants).</p>
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[70px_1fr_90px_1fr_auto] gap-2 items-center">
              <input className={inputCls} type="number" min={1} value={r.placement} onChange={(e) => setRow(i, 'placement', e.target.value)} />
              <select className={inputCls} value={r.entity} onChange={(e) => setRow(i, 'entity', e.target.value)}>
                <option value="">Participant…</option>
                {entities.map((x) => {
                  const v = `${x.kind === 'team' ? 'team' : 'user'}:${x.teamId ?? x.userId}`;
                  return <option key={v} value={v}>{x.teamName ? `${x.teamName} (${x.teamTag})` : x.displayName}</option>;
                })}
              </select>
              <input className={inputCls} type="number" min={0} value={r.points} onChange={(e) => setRow(i, 'points', e.target.value)} />
              <input className={inputCls} value={r.prize} onChange={(e) => setRow(i, 'prize', e.target.value)} placeholder="Prix" />
              <button onClick={() => setRows(rows.filter((_, j) => j !== i))} className="text-rose-300 text-sm px-2">✕</button>
            </div>
          ))}
          <div className="flex gap-3">
            <Button variant="ghost" size="sm" onClick={addRow}>+ Ligne</Button>
            <Button size="sm" className="!bg-gold-500 hover:!bg-gold-400 !text-arena-bg !font-bold" onClick={publish} disabled={busy || !rows.some((r) => r.entity)}>
              {busy ? 'Publication…' : 'Publier les résultats'}
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-slate-500">La publication des résultats est possible une fois le tournoi en cours ou terminé.</p>
      )}
    </div>
  );
}

// ── Page ────────────────────────────────────────────────────────────
export default function TournamentManage() {
  useBodyClass('bg-solid');
  const { logout } = useAuth();
  const { id } = useParams<{ id: string }>();
  const tid = Number(id);
  const [t, setT] = useState<TournamentDetail | null>(null);
  const [regs, setRegs] = useState<OrganizerRegistration[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [tab, setTab] = useState<'inscriptions' | 'matchs' | 'resultats'>('inscriptions');

  const load = useCallback(() => {
    Promise.all([
      api<TournamentDetail>(`/tournaments/${tid}/manage`),
    ]).then(([detail]) => {
      setT(detail as TournamentDetail);
      // /manage retourne detail + registrations fusionnés
      setRegs((detail as unknown as { registrations: OrganizerRegistration[] }).registrations ?? []);
    }).catch(setError);
  }, [tid]);
  useEffect(load, [load]);

  if (error) return <div className="max-w-5xl mx-auto px-4 py-16"><ErrorBox error={error} /></div>;
  if (!t) return <div className="max-w-5xl mx-auto px-4 py-16"><SkeletonTable rows={6} /></div>;

  const tabs = [
    { id: 'inscriptions', label: `Inscriptions (${regs.length})`, icon: ClipboardList },
    { id: 'matchs', label: 'Matchs & classements', icon: Swords },
    { id: 'resultats', label: `Résultats (${t.results.length})`, icon: Trophy },
  ] as const;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <Link to="/organisateur" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white mb-4">
        <ArrowLeft size={15} /> Espace organisateur
      </Link>
      <PageHeader title={t.title} subtitle={`${t.gameName} · ${t.platformName}`}>
        <StatusBadge status={t.status} />
      </PageHeader>
      <DashShell tabs={tabs} active={tab} onChange={setTab} footer={(
        <button onClick={logout} className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-rose-300 hover:bg-rose-500/[0.06] transition-colors w-full text-left">
          <LogOut size={15} /> Déconnexion
        </button>
      )}>
        <div key={tab} className="page-enter">
          {tab === 'inscriptions' && <RegistrationsPanel tournamentId={tid} status={t.status} />}
          {tab === 'matchs' && <MatchesPanel tournament={t} regs={regs} />}
          {tab === 'resultats' && <ResultsPanel tournament={t} regs={regs} />}
        </div>
      </DashShell>
    </div>
  );
}
