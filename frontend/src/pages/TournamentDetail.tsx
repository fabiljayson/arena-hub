import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarClock, MapPin, MonitorPlay, Ticket, Users, Wallet, ArrowLeft } from 'lucide-react';
import { api, ApiRequestError } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import type { RankingEntry, Team, TournamentDetail as TD } from '../types';
import { StatusBadge } from '../components/chrome';
import { ErrorBox, EmptyState, inputCls, Field, selectCls } from '../components/ui';
import { Button, Reveal, SkeletonTable, useToast } from '../components/primitives';
import { GameArt } from '../lib/gameAssets';
import { BracketBoard, apiMatchesToGroups, type ApiBracketMatch } from '../components/bracket';

const FORMAT_LABELS: Record<string, string> = {
  single_elimination: 'Élimination simple',
  double_elimination: 'Élimination double',
  round_robin: 'Round-robin',
  group_stage: 'Phase de groupes',
  custom: 'Format personnalisé',
};

function fmtDate(d?: string | null) {
  return d ? new Date(d).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : '—';
}
function fmtMoney(cents: number, currency: string) {
  if (cents === 0) return 'Gratuit';
  return `${(cents / 100).toLocaleString('fr-FR')} ${currency}`;
}

function DetailSkeleton() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="rounded-3xl border border-white/10 bg-arena-card/70 p-8 space-y-4">
        <div className="skeleton h-6 w-32" />
        <div className="skeleton h-10 w-2/3" />
        <div className="skeleton h-4 w-1/2" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-20" />)}
        </div>
      </div>
      <SkeletonTable rows={4} />
    </div>
  );
}

// ── Tableau public (bracket confirmé) ───────────────────────────────
interface BracketResponse {
  status: string;
  version: number;
  matches: ApiBracketMatch[];
}

function BracketTab({ tournamentId }: { tournamentId: number }) {
  const [data, setData] = useState<BracketResponse | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api<BracketResponse>(`/tournaments/${tournamentId}/bracket`)
      .then(setData).catch(() => setData(null)).finally(() => setLoading(false));
  }, [tournamentId]);
  if (loading) return <SkeletonTable />;
  if (!data || data.status !== 'confirmed' || !data.matches?.length) {
    return <EmptyState title="Tableau pas encore publié" hint="Le tableau apparaîtra ici une fois généré par l'organisateur." />;
  }
  return (
    <div className="rounded-2xl border border-white/10 bg-arena-card/60 p-5">
      <BracketBoard groups={apiMatchesToGroups(data.matches)} compact />
    </div>
  );
}

// ── Classement live (standings) ─────────────────────────────────────
function RankingsBlock({ tournamentId }: { tournamentId: number }) {
  const [rows, setRows] = useState<RankingEntry[] | null>(null);
  useEffect(() => {
    api<{ items: RankingEntry[] }>(`/tournaments/${tournamentId}/rankings`)
      .then((r) => setRows(r.items)).catch(() => setRows([]));
  }, [tournamentId]);
  if (!rows?.length) return null;
  return (
    <div className="rounded-2xl border border-white/10 overflow-hidden">
      <div className="px-4 py-3 bg-white/5">
        <h3 className="font-display font-bold text-white text-sm">Classement</h3>
      </div>
      <table className="w-full text-sm">
        <thead className="text-slate-400 text-[11px] uppercase tracking-[0.12em]">
          <tr><th className="text-left px-4 py-2.5 font-semibold">#</th><th className="text-left px-4 py-2.5 font-semibold">Participant</th><th className="text-left px-4 py-2.5 font-semibold">Pts</th><th className="text-left px-4 py-2.5 font-semibold">V</th><th className="text-left px-4 py-2.5 font-semibold">D</th></tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.entityType}-${r.entityId}`} className="border-t border-white/5">
              <td className="px-4 py-2.5 text-slate-400">{i + 1}</td>
              <td className="px-4 py-2.5 text-slate-200">{r.entityType === 'team' ? `${r.teamName} ${r.teamTag ? `(${r.teamTag})` : ''}` : (r.userDisplayName ?? r.userName)}</td>
              <td className="px-4 py-2.5 font-semibold text-gold-300 tabular-nums">{r.points}</td>
              <td className="px-4 py-2.5 text-emerald-300 tabular-nums">{r.wins}</td>
              <td className="px-4 py-2.5 text-rose-300 tabular-nums">{r.losses}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function TournamentDetail() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const toast = useToast();
  const [t, setT] = useState<TD | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [tab, setTab] = useState<'apercu' | 'regles' | 'horaires' | 'tableau' | 'resultats'>('apercu');
  const [myTeams, setMyTeams] = useState<Team[]>([]);
  const [reg, setReg] = useState({ playerTag: '', contact: '', teamId: '' });
  const [regBusy, setRegBusy] = useState(false);

  const load = () => {
    setLoading(true);
    api<TD>(`/tournaments/${slug}`)
      .then(setT).catch(setError).finally(() => setLoading(false));
  };
  useEffect(load, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (user) api<Team[]>('/teams/mine').then(setMyTeams).catch(() => setMyTeams([]));
  }, [user]);

  if (loading) return <DetailSkeleton />;
  if (error || !t) return <div className="max-w-5xl mx-auto px-4 py-16"><ErrorBox error={error ?? new Error('Introuvable')} /></div>;

  const canRegister = t.status === 'registration_open' && !t.myRegistration
    && t.spotsLeft > 0 && !(t.entryFeeCents > 0);
  const myReg = t.myRegistration;
  const spotsPct = Math.min(100, Math.round((t.spotsTaken / t.maxParticipants) * 100));

  async function submitRegistration(e: React.FormEvent) {
    e.preventDefault();
    setRegBusy(true);
    try {
      const res = await api<{ passCode?: string; status: string }>(`/tournaments/${t!.id}/register`, {
        method: 'POST',
        body: {
          playerTag: reg.playerTag || undefined,
          contact: reg.contact || undefined,
          teamId: reg.teamId ? Number(reg.teamId) : undefined,
        },
      });
      toast('success', `Inscription confirmée !${res.passCode ? ` Votre Player Pass : ${res.passCode}` : ''}`);
      load();
    } catch (err) {
      toast('error', err instanceof ApiRequestError ? err.apiError.message : 'Erreur lors de l\'inscription');
    } finally { setRegBusy(false); }
  }

  const tabs = [
    { id: 'apercu', label: 'Aperçu' },
    { id: 'regles', label: `Règles (${t.rules.length})` },
    { id: 'horaires', label: `Horaires (${t.schedule.length})` },
    { id: 'tableau', label: 'Tableau' },
    { id: 'resultats', label: `Résultats (${t.results.length})` },
  ] as const;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <Link to="/tournois" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white transition-colors mb-5">
        <ArrowLeft size={15} /> Tous les tournois
      </Link>

      {/* Hero */}
      <Reveal>
        <div className="relative rounded-3xl border border-white/10 bg-arena-card/70 overflow-hidden">
          {t.bannerUrl ? (
            <img src={t.bannerUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-25" />
          ) : (
            <GameArt slug={t.gameSlug} name={t.gameName} variant="banner" alt="" className="absolute inset-0 opacity-25" imgClassName="object-cover" />
          )}
          <div className="absolute inset-0 bg-arena-card/75" aria-hidden="true" />
          <div className="absolute -top-28 -right-28 w-96 h-96 rounded-full bg-indigo-600/20 blur-[100px] pointer-events-none" aria-hidden="true" />
          <div className="h-1.5 bg-gold-500" />
          <div className="relative p-6 sm:p-10">
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusBadge status={t.status} />
              {t.isFeatured && <span className="text-[11px] font-semibold text-gold-300 bg-gold-500/10 border border-gold-500/30 rounded-full px-2.5 py-0.5">À la une</span>}
              <span className="text-xs text-slate-500">{t.gameName} · {t.platformName}</span>
            </div>
            <h1 className="mt-4 font-display text-3xl sm:text-5xl font-extrabold text-white tracking-tight leading-tight">{t.title}</h1>
            {t.subtitle && <p className="mt-3 text-lg text-slate-300 max-w-2xl">{t.subtitle}</p>}
            <p className="mt-2 text-sm text-slate-500">
              {FORMAT_LABELS[t.format] ?? t.format} · {t.teamSize > 1 ? `Équipes de ${t.teamSize}` : 'Individuel'} · Organisateur : <span className="text-slate-300">{t.organizerName}</span>
              {t.streamUrl && <> · <a href={t.streamUrl} target="_blank" rel="noreferrer" className="text-indigo-400 hover:underline inline-flex items-center gap-1"><MonitorPlay size={12} /> Direct</a></>}
            </p>

            <div className="mt-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { icon: Users, label: 'Places', value: `${t.spotsTaken}/${t.maxParticipants}` },
                { icon: Wallet, label: 'Participation', value: fmtMoney(t.entryFeeCents, t.currency) },
                { icon: CalendarClock, label: 'Début', value: fmtDate(t.startsAt) },
                { icon: MapPin, label: 'Lieu', value: t.venue ?? 'En ligne' },
              ].map((s) => (
                <div key={s.label} className="rounded-xl border border-white/10 bg-arena-elevated/50 p-3.5 card-hover">
                  <s.icon size={15} className="text-indigo-400" />
                  <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">{s.label}</p>
                  <p className="text-sm font-semibold text-white truncate">{s.value}</p>
                </div>
              ))}
            </div>

            {/* Jauge de remplissage */}
            <div className="mt-5">
              <div className="flex justify-between text-[11px] text-slate-500 mb-1.5">
                <span>{t.spotsTaken} inscrit{t.spotsTaken > 1 ? 's' : ''}</span>
                <span>{t.spotsLeft > 0 ? `${t.spotsLeft} place${t.spotsLeft > 1 ? 's' : ''} restante${t.spotsLeft > 1 ? 's' : ''}` : 'Complet'}</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${spotsPct >= 100 ? 'bg-rose-500' : spotsPct >= 80 ? 'bg-gold-500' : 'bg-indigo-500'}`}
                  style={{ width: `${spotsPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </Reveal>

      {/* Registration card */}
      <Reveal delay={1}>
        <div className="mt-6 rounded-2xl border border-white/10 bg-arena-card/70 p-6 sm:p-7">
          <h2 className="font-display font-bold text-white flex items-center gap-2"><Ticket size={18} className="text-indigo-400" /> Inscription</h2>
          {myReg ? (
            <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
              <p className="text-emerald-300 font-semibold text-sm">
                Inscription {myReg.status === 'checked_in' ? 'validée — check-in effectué' : `confirmée (${myReg.status})`}
              </p>
              {myReg.passCode && (
                <div className="mt-3 inline-flex items-center gap-3 rounded-xl border border-dashed border-emerald-400/40 bg-arena-bg/60 px-5 py-3">
                  <span className="text-[10px] font-semibold uppercase tracking-widest text-emerald-400/80">Player Pass</span>
                  <span className="font-mono text-xl font-extrabold text-white tracking-[0.2em]">{myReg.passCode}</span>
                </div>
              )}
              <p className="mt-3 text-xs text-slate-400">Présentez ce code au check-in. Ne le partagez pas.</p>
            </div>
          ) : t.entryFeeCents > 0 ? (
            <p className="mt-3 text-sm text-slate-400 leading-relaxed">
              Ce tournoi est payant ({fmtMoney(t.entryFeeCents, t.currency)}). Le paiement en ligne arrive prochainement —
              les inscriptions payantes sont temporairement indisponibles.
            </p>
          ) : !user ? (
            <p className="mt-3 text-sm text-slate-400">
              <Link to="/connexion" className="text-indigo-400 hover:underline font-medium">Connectez-vous</Link> pour vous inscrire.
            </p>
          ) : canRegister ? (
            <form onSubmit={submitRegistration} className="mt-5 grid sm:grid-cols-3 gap-4">
              <Field label="Pseudo en jeu">
                <input className={inputCls} value={reg.playerTag} onChange={(e) => setReg({ ...reg, playerTag: e.target.value })} placeholder="Ex : Striker_237" maxLength={64} />
              </Field>
              <Field label="Contact (optionnel)">
                <input className={inputCls} value={reg.contact} onChange={(e) => setReg({ ...reg, contact: e.target.value })} placeholder="@pseudo ou email" maxLength={190} />
              </Field>
              {t.teamSize > 1 && (
                <Field label="Équipe">
                  <select className={selectCls} value={reg.teamId} onChange={(e) => setReg({ ...reg, teamId: e.target.value })} required>
                    <option value="">Choisir…</option>
                    {myTeams.map((tm) => <option key={tm.id} value={tm.id}>{tm.name} {tm.tag ? `(${tm.tag})` : ''}</option>)}
                  </select>
                </Field>
              )}
              <div className="sm:col-span-3 flex flex-wrap items-center gap-4">
                <Button type="submit" disabled={regBusy}>
                  {regBusy ? 'Inscription…' : 'Confirmer mon inscription'}
                </Button>
                {t.teamSize > 1 && myTeams.length === 0 && (
                  <p className="text-xs text-amber-300">Aucune équipe — créez-en une depuis votre tableau de bord.</p>
                )}
              </div>
            </form>
          ) : (
            <p className="mt-3 text-sm text-slate-400">
              {t.spotsLeft <= 0 ? 'Tournoi complet — une liste d\'attente pourra être proposée par l\'organisateur.' : t.status !== 'registration_open' ? 'Les inscriptions ne sont pas ouvertes pour le moment.' : ''}
            </p>
          )}
        </div>
      </Reveal>

      {/* Tabs */}
      <div className="mt-10 border-b border-white/10 flex gap-1 overflow-x-auto" role="tablist">
        {tabs.map((tb) => (
          <button key={tb.id} role="tab" aria-selected={tab === tb.id} onClick={() => setTab(tb.id)}
            className={`relative px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${tab === tb.id ? 'text-white' : 'text-slate-400 hover:text-slate-200'}`}>
            {tb.label}
            {tab === tb.id && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-indigo-500" />}
          </button>
        ))}
      </div>

      <div key={tab} className="page-enter mt-6">
        {tab === 'apercu' && (
          <div className="rounded-2xl border border-white/10 bg-arena-card/60 p-6 sm:p-7 space-y-5">
            {t.description ? <p className="text-slate-300 whitespace-pre-line leading-relaxed">{t.description}</p> : <p className="text-slate-500">Aucune description.</p>}
            <div className="grid sm:grid-cols-2 gap-4 text-sm">
              <div className="rounded-xl border border-white/10 bg-arena-elevated/40 p-4"><p className="text-slate-500 text-[11px] font-semibold uppercase tracking-wide">Ouverture inscriptions</p><p className="text-slate-200 mt-1">{fmtDate(t.registrationOpensAt)}</p></div>
              <div className="rounded-xl border border-white/10 bg-arena-elevated/40 p-4"><p className="text-slate-500 text-[11px] font-semibold uppercase tracking-wide">Clôture inscriptions</p><p className="text-slate-200 mt-1">{fmtDate(t.registrationClosesAt)}</p></div>
              <div className="rounded-xl border border-white/10 bg-arena-elevated/40 p-4"><p className="text-slate-500 text-[11px] font-semibold uppercase tracking-wide">Participants min.</p><p className="text-slate-200 mt-1">{t.minParticipants}</p></div>
              <div className="rounded-xl border border-white/10 bg-arena-elevated/40 p-4"><p className="text-slate-500 text-[11px] font-semibold uppercase tracking-wide">Fuseau</p><p className="text-slate-200 mt-1">{t.timezone}</p></div>
            </div>
            {t.eligibility && <div><p className="text-slate-500 text-[11px] font-semibold uppercase tracking-wide mb-1.5">Éligibilité</p><p className="text-slate-300">{t.eligibility}</p></div>}
            {t.anticheatPolicy && <div><p className="text-slate-500 text-[11px] font-semibold uppercase tracking-wide mb-1.5">Anti-triche</p><p className="text-slate-300">{t.anticheatPolicy}</p></div>}
          </div>
        )}
        {tab === 'regles' && (
          t.rules.length ? (
            <ol className="space-y-3">
              {t.rules.map((r, i) => (
                <li key={i} className="rounded-xl border border-white/10 bg-arena-card/60 p-4 flex gap-3.5 card-hover">
                  <span className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/25 text-indigo-300 font-bold text-sm flex items-center justify-center shrink-0">{i + 1}</span>
                  <p className="text-slate-300 whitespace-pre-line leading-relaxed">{r.content}</p>
                </li>
              ))}
            </ol>
          ) : <EmptyState title="Aucune règle publiée" />
        )}
        {tab === 'horaires' && (
          t.schedule.length ? (
            <div className="space-y-3">
              {t.schedule.map((s) => (
                <div key={s.position} className="rounded-xl border border-white/10 bg-arena-card/60 p-4 flex items-center justify-between gap-4 card-hover">
                  <div>
                    <p className="font-semibold text-white">{s.label}</p>
                    {s.detail && <p className="text-sm text-slate-400 mt-0.5">{s.detail}</p>}
                  </div>
                  {s.startsAt && <span className="text-sm text-indigo-300 whitespace-nowrap font-medium">{fmtDate(s.startsAt)}</span>}
                </div>
              ))}
            </div>
          ) : <EmptyState title="Aucun horaire publié" />
        )}
        {tab === 'tableau' && <BracketTab tournamentId={t.id} />}
        {tab === 'resultats' && (
          <div className="space-y-6">
          {t.results.length ? (
            <div className="rounded-2xl border border-white/10 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-white/5 text-slate-400 text-[11px] uppercase tracking-[0.12em]">
                    <tr><th className="text-left px-4 py-3 font-semibold">Rang</th><th className="text-left px-4 py-3 font-semibold">Participant</th><th className="text-left px-4 py-3 font-semibold">Points</th><th className="text-left px-4 py-3 font-semibold">Prix</th></tr>
                  </thead>
                  <tbody>
                    {t.results.map((r) => (
                      <tr key={`${r.entityType}-${r.entityId}-${r.placement}`} className="border-t border-white/5 hover:bg-white/[0.03] transition-colors">
                        <td className="px-4 py-3">
                          <span className={`inline-flex w-8 h-8 items-center justify-center rounded-lg font-bold text-sm ${
                            r.placement === 1 ? 'bg-gold-500/15 text-gold-400 border border-gold-500/30'
                            : r.placement === 2 ? 'bg-slate-400/10 text-slate-300 border border-slate-400/20'
                            : r.placement === 3 ? 'bg-amber-700/10 text-amber-500 border border-amber-700/20'
                            : 'text-slate-500'}`}>
                            {r.placement}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-200 font-medium">
                          {r.entityType === 'team' ? `${r.teamName} ${r.teamTag ? `(${r.teamTag})` : ''}` : r.userName}
                        </td>
                        <td className="px-4 py-3 text-slate-300 tabular-nums">{r.points}</td>
                        <td className="px-4 py-3 text-slate-400">{r.prizeLabel ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : <EmptyState title="Résultats pas encore publiés" hint="Ils le seront à la fin du tournoi." />}
          {!t.results.length && ['in_progress', 'completed'].includes(t.status) && (
            <RankingsBlock tournamentId={t.id} />
          )}
          </div>
        )}
      </div>
    </div>
  );
}
