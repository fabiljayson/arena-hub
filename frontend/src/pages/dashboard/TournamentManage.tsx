import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ClipboardList, Download, Dices, GitBranch, LogOut, Plus, Search, Swords, Trophy, X } from 'lucide-react';
import { api, ApiRequestError, getAccessToken } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import type {
  Match, MatchDispute, MatchParticipant, OrganizerRegistration, ParticipantPage, RankingEntry, TournamentDetail,
} from '../../types';
import { PageHeader, ErrorBox, EmptyState, Field, inputCls } from '../../components/ui';
import { RegistrationStatusBadge, StatusBadge } from '../../components/chrome';
import { BracketBoard, apiMatchesToGroups, payloadToGroups, RoundNames, type ApiBracketMatch, type PreviewPayload } from '../../components/bracket';
import { Button, ConfirmDialog, DashShell, SkeletonTable, useToast, useBodyClass } from '../../components/primitives';

function msg(e: unknown) {
  return e instanceof ApiRequestError ? e.apiError.message : 'Une erreur est survenue';
}

function partLabel(p: MatchParticipant) {
  return p.participantType === 'team'
    ? `${p.teamName ?? 'Équipe'}${p.teamTag ? ` (${p.teamTag})` : ''}`
    : (p.userDisplayName ?? p.userName ?? `Joueur #${p.userId}`);
}

// ── Participants / check-in ─────────────────────────────────────────
const SPOT_STATUSES = ['pending', 'confirmed', 'checked_in'];
const REG_FILTERS = [
  ['', 'Tous les statuts'], ['pending', 'En attente'], ['confirmed', 'Confirmés'],
  ['checked_in', 'Check-in fait'], ['waitlisted', "Liste d'attente"],
  ['rejected', 'Rejetés'], ['disqualified', 'Disqualifiés'], ['cancelled', 'Annulés'],
] as const;

async function downloadCsv(tournamentId: number) {
  const res = await fetch(`/api/v1/tournaments/${tournamentId}/participants/export`, {
    credentials: 'include',
    headers: getAccessToken() ? { Authorization: `Bearer ${getAccessToken()}` } : {},
  });
  if (!res.ok) throw new ApiRequestError(res.status, { code: 'EXPORT_FAILED', message: `Export impossible (${res.status})` });
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `participants-${tournamentId}.csv`; a.click();
  URL.revokeObjectURL(url);
}

function ParticipantsPanel({ tournamentId, status }: { tournamentId: number; status: string }) {
  const [page, setPage] = useState<ParticipantPage | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [qApplied, setQApplied] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [pageNum, setPageNum] = useState(1);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [reasonFor, setReasonFor] = useState<{ id: number; action: 'rejected' | 'disqualified' } | null>(null);
  const [reason, setReason] = useState('');
  const [exporting, setExporting] = useState(false);
  const toast = useToast();
  const limit = 15;
  const debounce = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: String(pageNum), limit: String(limit) });
    if (qApplied) params.set('q', qApplied);
    if (statusFilter) params.set('status', statusFilter);
    api<ParticipantPage>(`/tournaments/${tournamentId}/participants?${params}`)
      .then(setPage).catch(setError);
  }, [tournamentId, pageNum, qApplied, statusFilter, limit]);
  useEffect(load, [load]);

  // Compteurs par statut (requêtes légères limit=1)
  useEffect(() => {
    let alive = true;
    (async () => {
      const next: Record<string, number> = {};
      await Promise.all(['', 'pending', 'confirmed', 'rejected', 'disqualified'].map(async (s) => {
        const p = new URLSearchParams({ page: '1', limit: '1' });
        if (s) p.set('status', s);
        try {
          const r = await api<ParticipantPage>(`/tournaments/${tournamentId}/participants?${p}`);
          next[s || 'all'] = r.total;
        } catch { /* ignore */ }
      }));
      if (alive) setCounts(next);
    })();
    return () => { alive = false; };
  }, [tournamentId, page?.total]);

  function onSearch(v: string) {
    setQ(v);
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => { setQApplied(v.trim()); setPageNum(1); }, 350);
  }

  async function act(regId: number, action: 'confirmed' | 'rejected' | 'cancelled' | 'disqualified' | 'pending' | 'waitlisted', reasonText?: string) {
    setBusy(regId);
    try {
      await api(`/registrations/${regId}/status`, { method: 'PATCH', body: { status: action, reason: reasonText } });
      toast('success', 'Statut mis à jour.');
      setReasonFor(null); setReason('');
      load();
    } catch (e) { toast('error', msg(e)); } finally { setBusy(null); }
  }

  async function checkIn(regId: number) {
    setBusy(regId);
    try { await api(`/organizer/registrations/${regId}/check-in`, { method: 'POST' }); toast('success', 'Check-in enregistré.'); load(); }
    catch (e) { toast('error', msg(e)); } finally { setBusy(null); }
  }

  async function batchCheckIn() {
    const ids = (page?.items ?? []).filter((r) => r.status === 'confirmed').map((r) => r.id);
    if (!ids.length) { toast('error', 'Aucun participant confirmé à checker.'); return; }
    setBusy(-1);
    try {
      const res = await api<{ checkedIn: number; results: { id: number; ok: boolean; error?: string }[] }>(
        `/tournaments/${tournamentId}/check-in`, { method: 'POST', body: { registrationIds: ids } });
      toast('success', `${res.checkedIn}/${ids.length} check-in(s) enregistré(s).`);
      load();
    } catch (e) { toast('error', msg(e)); } finally { setBusy(null); }
  }

  async function onExport() {
    setExporting(true);
    try { await downloadCsv(tournamentId); } catch (e) { toast('error', msg(e)); } finally { setExporting(false); }
  }

  if (page === null) return error ? <ErrorBox error={error} onRetry={load} /> : <SkeletonTable />;
  const canCheckIn = ['check_in', 'in_progress'].includes(status);
  const totalPages = Math.max(1, Math.ceil(page.total / limit));
  const statCards = [
    ['Total', counts.all ?? page.total], ['En attente', counts.pending ?? 0],
    ['Confirmés', counts.confirmed ?? 0], ['Rejetés', (counts.rejected ?? 0) + (counts.disqualified ?? 0)],
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {statCards.map(([label, n]) => (
          <div key={label} className="rounded-xl border border-white/10 bg-arena-card/60 px-4 py-3">
            <p className="text-2xl font-display font-bold text-white">{n}</p>
            <p className="text-xs text-slate-500">{label}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-52">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input className={`${inputCls} !pl-9`} placeholder="Pseudo, nom, Pass, équipe…"
            value={q} onChange={(e) => onSearch(e.target.value)} />
        </div>
        <select className={`${inputCls} w-auto`} value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPageNum(1); }}>
          {REG_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <Button variant="ghost" size="sm" onClick={onExport} disabled={exporting}>
          <Download size={13} /> {exporting ? 'Export…' : 'CSV'}
        </Button>
        {canCheckIn && (
          <Button size="sm" variant="ghost" className="!border-emerald-500/40 !text-emerald-300" onClick={batchCheckIn} disabled={busy === -1}>
            Check-in page
          </Button>
        )}
      </div>

      {!page.items.length ? <EmptyState title="Aucun participant" hint="Ajustez la recherche ou les filtres." /> : (
        <div className="rounded-xl border border-white/10 overflow-x-auto">
          <table className="w-full text-sm min-w-[760px]">
            <thead className="bg-white/5 text-slate-400 text-xs uppercase tracking-wide">
              <tr>
                <th className="text-left px-4 py-3">Participant</th><th className="text-left px-4 py-3">Type</th>
                <th className="text-left px-4 py-3">Pass</th><th className="text-left px-4 py-3">Statut</th>
                <th className="text-left px-4 py-3">Inscrit le</th><th className="text-left px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((r) => (
                <tr key={r.id} className="border-t border-white/5">
                  <td className="px-4 py-3">
                    <p className="text-slate-200 font-medium">{r.teamName ?? r.displayName}</p>
                    <p className="text-xs text-slate-500">{r.teamName ? r.teamTag : `@${r.username}`}{r.playerTag ? ` · ${r.playerTag}` : ''}</p>
                    {r.rejectionReason && <p className="text-xs text-rose-300/80 mt-0.5">Motif : {r.rejectionReason}</p>}
                  </td>
                  <td className="px-4 py-3 text-slate-400">{r.kind === 'team' ? 'Équipe' : 'Solo'}</td>
                  <td className="px-4 py-3 font-mono text-xs text-gold-300">{r.passCode ?? '—'}</td>
                  <td className="px-4 py-3"><RegistrationStatusBadge status={r.status} /></td>
                  <td className="px-4 py-3 text-slate-500 text-xs">{r.registeredAt ? new Date(r.registeredAt).toLocaleDateString('fr-FR') : '—'}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {r.status === 'pending' && (
                        <>
                          <Button size="sm" className="!bg-emerald-600 hover:!bg-emerald-500" onClick={() => act(r.id, 'confirmed')} disabled={busy === r.id}>Approuver</Button>
                          <Button size="sm" variant="ghost" className="!border-rose-500/40 !text-rose-300" onClick={() => { setReasonFor({ id: r.id, action: 'rejected' }); setReason(''); }} disabled={busy === r.id}>Rejeter</Button>
                        </>
                      )}
                      {r.status === 'confirmed' && canCheckIn && (
                        <Button size="sm" className="!bg-emerald-600 hover:!bg-emerald-500" onClick={() => checkIn(r.id)} disabled={busy === r.id}>Check-in</Button>
                      )}
                      {SPOT_STATUSES.includes(r.status) && r.status !== 'checked_in' && (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => act(r.id, 'waitlisted')} disabled={busy === r.id}>Waitlist</Button>
                          <Button size="sm" variant="ghost" className="!border-amber-500/40 !text-amber-300" onClick={() => act(r.id, 'cancelled')} disabled={busy === r.id}>Annuler</Button>
                          <Button size="sm" variant="ghost" className="!border-rose-500/40 !text-rose-300" onClick={() => { setReasonFor({ id: r.id, action: 'disqualified' }); setReason(''); }} disabled={busy === r.id}>Disqualifier</Button>
                        </>
                      )}
                      {!SPOT_STATUSES.includes(r.status) && !['rejected', 'disqualified'].includes(r.status) && (
                        <Button size="sm" variant="ghost" onClick={() => act(r.id, 'pending')} disabled={busy === r.id}>Remettre en attente</Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-slate-400">
          <span>Page {page.page} / {totalPages} — {page.total} participant(s)</span>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" disabled={pageNum <= 1} onClick={() => setPageNum(pageNum - 1)}>← Préc.</Button>
            <Button size="sm" variant="ghost" disabled={pageNum >= totalPages} onClick={() => setPageNum(pageNum + 1)}>Suiv. →</Button>
          </div>
        </div>
      )}

      {reasonFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setReasonFor(null)}>
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-arena-elevated p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-white">{reasonFor.action === 'rejected' ? 'Rejeter l\'inscription' : 'Disqualifier le participant'}</h3>
              <button onClick={() => setReasonFor(null)} className="text-slate-400 hover:text-white"><X size={18} /></button>
            </div>
            <Field label="Motif (obligatoire)">
              <textarea className={`${inputCls} min-h-20`} value={reason} onChange={(e) => setReason(e.target.value)}
                placeholder="Expliquez la raison…" />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setReasonFor(null)}>Annuler</Button>
              <Button className="!bg-rose-600 hover:!bg-rose-500" disabled={!reason.trim() || busy === reasonFor.id}
                onClick={() => act(reasonFor.id, reasonFor.action, reason.trim())}>
                {busy === reasonFor.id ? '…' : 'Confirmer'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Litiges de match ────────────────────────────────────────────────
// Liste + résolution organisateur (uphold/overturn)
function MatchDisputes({ matchId, onResolved }: { matchId: number; onResolved: () => void }) {
  const [items, setItems] = useState<MatchDispute[] | null>(null);
  const [note, setNote] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const toast = useToast();

  const load = useCallback(() => {
    api<MatchDispute[]>(`/matches/${matchId}/disputes`).then(setItems).catch(() => setItems([]));
  }, [matchId]);
  useEffect(load, [load]);

  async function resolve(id: number, decision: 'uphold' | 'overturn') {
    setBusyId(id);
    try {
      await api(`/matches/disputes/${id}/resolve`, { method: 'POST', body: { decision, note: note || undefined } });
      toast('success', decision === 'uphold' ? 'Résultat confirmé.' : 'Match rouvert — les scores ont été effacés.');
      load(); onResolved();
    } catch (e) { toast('error', msg(e)); } finally { setBusyId(null); }
  }

  if (!items?.length) return null;
  return (
    <div className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/5 p-3 space-y-2">
      {items.map((d) => (
        <div key={d.id} className="text-xs">
          <p className="text-rose-200">
            <span className="font-semibold">Litige #{d.id}</span> — {d.openedByName ?? `#${d.openedBy}`} : {d.reason}
            <span className="ml-2 text-slate-500">{new Date(d.createdAt).toLocaleString('fr-FR')}</span>
          </p>
          {d.status !== 'open' ? (
            <p className="text-slate-400 mt-0.5">
              {d.status === 'upheld' ? 'Rejeté (résultat maintenu)' : 'Accepté (match rouvert)'}
              {d.resolutionNote ? ` — ${d.resolutionNote}` : ''}
            </p>
          ) : (
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <input className={`${inputCls} !py-1 text-xs flex-1 min-w-[180px]`} placeholder="Note de résolution (optionnel)"
                value={note} onChange={(e) => setNote(e.target.value)} />
              <Button size="sm" variant="ghost" className="!border-emerald-500/40 !text-emerald-300" disabled={busyId === d.id}
                onClick={() => resolve(d.id, 'uphold')}>Maintenir</Button>
              <Button size="sm" variant="ghost" className="!border-rose-500/40 !text-rose-300" disabled={busyId === d.id}
                onClick={() => resolve(d.id, 'overturn')}>Annuler le résultat</Button>
            </div>
          )}
        </div>
      ))}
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
  const [woFor, setWoFor] = useState<number | null>(null);
  const [form, setForm] = useState({ roundNumber: '1', label: '', bestOf: '1', scheduledAt: '', p1: '', p2: '' });
  const toast = useToast();
  const [deletingMatch, setDeletingMatch] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const tid = tournament.id;
  const editable = ['registration_closed', 'check_in', 'in_progress'].includes(tournament.status);
  const canResult = tournament.status === 'in_progress';
  const canWalkover = ['check_in', 'in_progress'].includes(tournament.status);

  const load = useCallback(() => {
    Promise.all([
      api<Match[]>(`/tournaments/${tid}/matches`),
      api<{ items: RankingEntry[] }>(`/tournaments/${tid}/rankings`),
    ]).then(([m, r]) => { setMatches(m); setRankings(r.items); }).catch(setError);
  }, [tid]);
  useEffect(load, [load]);

  const participants = regs.filter((r) => ['pending', 'confirmed', 'checked_in'].includes(r.status));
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

  async function submitWalkover(matchId: number, winnerSide: 1 | 2) {
    setBusy(matchId);
    try {
      await api(`/matches/${matchId}/walkover`, { method: 'POST', body: { winnerSide } });
      setWoFor(null); toast('success', 'Forfait enregistré.'); load();
    } catch (e) { toast('error', msg(e)); } finally { setBusy(null); }
  }

  async function validateMatch(matchId: number) {
    setBusy(matchId);
    try { await api(`/matches/${matchId}/validate`, { method: 'POST' }); toast('success', 'Résultat validé.'); load(); }
    catch (e) { toast('error', msg(e)); } finally { setBusy(null); }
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
                <div className="flex items-center gap-2">
                  {(m.openDisputes ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-rose-500/15 text-rose-300 border-rose-500/30">
                      <Swords size={11} /> {m.openDisputes} litige{(m.openDisputes ?? 0) > 1 ? 's' : ''}
                    </span>
                  )}
                  {m.validatedAt && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-emerald-500/10 text-emerald-300/80 border-emerald-500/20">
                      <Trophy size={11} /> validé
                    </span>
                  )}
                  <StatusBadge status={m.status} />
                </div>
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
                {canWalkover && ['scheduled', 'live'].includes(m.status) && m.participants.length === 2 && (
                  <Button size="sm" variant="ghost" className="!border-amber-500/40 !text-amber-300 hover:!bg-amber-500/10"
                    onClick={() => setWoFor(woFor === m.id ? null : m.id)}>
                    Forfait
                  </Button>
                )}
                {(m.status === 'completed' || m.status === 'walkover') && !m.validatedAt && (
                  <Button size="sm" variant="ghost" className="!border-sky-500/40 !text-sky-300 hover:!bg-sky-500/10"
                    onClick={() => validateMatch(m.id)} disabled={busy === m.id}>
                    Valider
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
              {woFor === m.id && (
                <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-amber-200">Le vainqueur par forfait est :</span>
                  {([1, 2] as const).map((side) => {
                    const p = m.participants.find((x) => x.side === side);
                    return (
                      <Button key={side} size="sm" variant="ghost" className="!border-amber-500/40 !text-amber-300"
                        disabled={busy === m.id || !p} onClick={() => submitWalkover(m.id, side)}>
                        {p ? partLabel(p) : `Côté ${side}`}
                      </Button>
                    );
                  })}
                  <button onClick={() => setWoFor(null)} className="text-xs text-slate-500 hover:text-slate-300 px-1">Annuler</button>
                </div>
              )}
              {(m.openDisputes ?? 0) > 0 && <MatchDisputes matchId={m.id} onResolved={load} />}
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
  const entities = regs.filter((r) => ['pending', 'confirmed', 'checked_in'].includes(r.status));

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

// ── Tableau (bracket) ───────────────────────────────────────────────
interface BracketData {
  id: number; version: number; status: string; seedingMethod: string;
  participantCount: number; bracketSize: number; rounds: number;
  payload: PreviewPayload; confirmedAt: string | null;
  matches: ApiBracketMatch[];
}

const SEEDING_METHODS = [
  ['standard', 'Standard (têtes de série)'],
  ['snake', 'Serpentin'],
  ['random', 'Aléatoire'],
] as const;

function BracketPanel({ tournamentId, status }: { tournamentId: number; status: string }) {
  const [bracket, setBracket] = useState<BracketData | null | undefined>(undefined);
  const [preview, setPreview] = useState<PreviewPayload | null>(null);
  const [method, setMethod] = useState<'standard' | 'snake' | 'random'>('standard');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const toast = useToast();

  const load = useCallback(() => {
    api<BracketData | null>(`/tournaments/${tournamentId}/bracket`)
      .then(setBracket).catch(setError);
  }, [tournamentId]);
  useEffect(load, [load]);

  async function act(kind: 'preview' | 'generate' | 'confirm') {
    setBusy(kind); setError(null);
    try {
      if (kind === 'preview') {
        const res = await api<{ payload: PreviewPayload }>(`/tournaments/${tournamentId}/bracket/preview`,
          { method: 'POST', body: { seedingMethod: method } });
        setPreview(res.payload);
      } else if (kind === 'generate') {
        const res = await api<{ payload: PreviewPayload; version: number }>(`/tournaments/${tournamentId}/bracket/generate`,
          { method: 'POST', body: { seedingMethod: method } });
        setPreview(res.payload);
        toast('success', `Draft v${res.version} généré.`);
        load();
      } else {
        await api(`/tournaments/${tournamentId}/bracket/confirm`, { method: 'POST' });
        toast('success', 'Bracket confirmé — matchs générés.');
        setPreview(null);
        load();
      }
    } catch (e) { setError(e); toast('error', msg(e)); } finally { setBusy(null); }
  }

  if (bracket === undefined) return error ? <ErrorBox error={error} onRetry={load} /> : <SkeletonTable />;

  const canGenerate = ['participants_verified', 'ready_for_bracket', 'bracket_generated'].includes(status);

  // Bracket confirmé → visualisation des matchs matérialisés
  if (bracket && bracket.status === 'confirmed') {
    const groups = apiMatchesToGroups(bracket.matches);
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-400">
          <GitBranch size={15} className="text-indigo-300" />
          <span>Version {bracket.version} · {bracket.seedingMethod} · {bracket.participantCount} participants</span>
          {bracket.confirmedAt && <span>· confirmé le {new Date(bracket.confirmedAt).toLocaleDateString('fr-FR')}</span>}
        </div>
        <BracketBoard groups={groups} />
        {canGenerate && (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 flex flex-wrap items-center gap-3">
            <p className="text-sm text-slate-400">Régénérer une nouvelle version (l'ancienne sera remplacée) :</p>
            <select className={`${inputCls} w-auto`} value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
              {SEEDING_METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <Button size="sm" variant="ghost" onClick={() => act('generate')} disabled={busy !== null}>
              {busy === 'generate' ? '…' : 'Nouveau draft'}
            </Button>
          </div>
        )}
      </div>
    );
  }

  // Draft existant ou aperçu → preview + confirmation
  const shownPayload = preview ?? bracket?.payload ?? null;
  return (
    <div className="space-y-4">
      {error ? <ErrorBox error={error} /> : null}
      {!canGenerate ? (
        <EmptyState title="Bracket non disponible"
          hint="Le bracket peut être généré une fois les participants vérifiés (statut « participants vérifiés » ou « prêt pour le tableau »)." />
      ) : (
        <>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 flex flex-wrap items-center gap-3">
            <label className="text-sm text-slate-400">Méthode de seeding :</label>
            <select className={`${inputCls} w-auto`} value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
              {SEEDING_METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <Button size="sm" variant="ghost" onClick={() => act('preview')} disabled={busy !== null}>
              <Dices size={13} /> {busy === 'preview' ? '…' : 'Aperçu'}
            </Button>
            <Button size="sm" onClick={() => act('generate')} disabled={busy !== null}>
              {busy === 'generate' ? '…' : bracket?.status === 'draft' ? 'Recharger le draft' : 'Générer le draft'}
            </Button>
            {bracket?.status === 'draft' && (
              <Button size="sm" className="!bg-emerald-600 hover:!bg-emerald-500" onClick={() => act('confirm')} disabled={busy !== null}>
                {busy === 'confirm' ? '…' : 'Confirmer et générer les matchs'}
              </Button>
            )}
            {bracket?.status === 'draft' && (
              <span className="text-xs text-amber-300">Draft v{bracket.version} en attente de confirmation</span>
            )}
          </div>
          {shownPayload && (
            <>
              <p className="text-sm text-slate-400">
                {bracket?.participantCount ?? ''} participants · tableau de {shownPayload.size} · {shownPayload.byes} bye(s)
              </p>
              <BracketBoard groups={payloadToGroups(shownPayload, RoundNames(shownPayload.rounds))} />
            </>
          )}
        </>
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
  const [tab, setTab] = useState<'inscriptions' | 'tableau' | 'matchs' | 'resultats'>('inscriptions');
  const toast = useToast();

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
    { id: 'tableau', label: 'Tableau', icon: GitBranch },
    { id: 'matchs', label: 'Matchs & classements', icon: Swords },
    { id: 'resultats', label: `Résultats (${t.results.length})`, icon: Trophy },
  ] as const;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <Link to="/organisateur" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white mb-4">
        <ArrowLeft size={15} /> Espace organisateur
      </Link>
      <PageHeader title={t.title} subtitle={`${t.gameName} · ${t.platformName}`}>
        <div className="flex items-center gap-2">
          <StatusBadge status={t.status} />
          {t.status === 'registration_open' && (
            <Button size="sm" variant="ghost" className="!border-amber-500/40 !text-amber-300"
              onClick={async () => {
                try { await api(`/tournaments/${tid}/close-registration`, { method: 'POST', body: {} }); toast('success', 'Inscriptions clôturées.'); load(); }
                catch (e) { toast('error', msg(e)); }
              }}>
              Clôturer les inscriptions
            </Button>
          )}
        </div>
      </PageHeader>
      <DashShell tabs={tabs} active={tab} onChange={setTab} footer={(
        <button onClick={logout} className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-rose-300 hover:bg-rose-500/[0.06] transition-colors w-full text-left">
          <LogOut size={15} /> Déconnexion
        </button>
      )}>
        <div key={tab} className="page-enter">
          {tab === 'inscriptions' && <ParticipantsPanel tournamentId={tid} status={t.status} />}
          {tab === 'tableau' && <BracketPanel tournamentId={tid} status={t.status} />}
          {tab === 'matchs' && <MatchesPanel tournament={t} regs={regs} />}
          {tab === 'resultats' && <ResultsPanel tournament={t} regs={regs} />}
        </div>
      </DashShell>
    </div>
  );
}
