import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarClock, MapPin, MonitorPlay, Ticket, Users, Wallet } from 'lucide-react';
import { api, ApiRequestError } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import type { Team, TournamentDetail as TD } from '../types';
import { StatusBadge } from '../components/chrome';
import { Spinner, ErrorBox, EmptyState, inputCls, Field } from '../components/ui';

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

export default function TournamentDetail() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const [t, setT] = useState<TD | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [tab, setTab] = useState<'apercu' | 'regles' | 'horaires' | 'resultats'>('apercu');
  const [myTeams, setMyTeams] = useState<Team[]>([]);
  const [reg, setReg] = useState({ playerTag: '', contact: '', teamId: '' });
  const [regBusy, setRegBusy] = useState(false);
  const [regMsg, setRegMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = () => {
    setLoading(true);
    api<TD>(`/tournaments/${slug}`)
      .then(setT).catch(setError).finally(() => setLoading(false));
  };
  useEffect(load, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (user) api<Team[]>('/teams/mine').then(setMyTeams).catch(() => setMyTeams([]));
  }, [user]);

  if (loading) return <div className="max-w-5xl mx-auto px-4 py-16"><Spinner label="Chargement du tournoi…" /></div>;
  if (error || !t) return <div className="max-w-5xl mx-auto px-4 py-16"><ErrorBox error={error ?? new Error('Introuvable')} /></div>;

  const canRegister = t.status === 'registration_open' && !t.myRegistration
    && t.spotsLeft > 0 && !(t.entryFeeCents > 0);
  const myReg = t.myRegistration;

  async function submitRegistration(e: React.FormEvent) {
    e.preventDefault();
    setRegBusy(true); setRegMsg(null);
    try {
      const res = await api<{ passCode?: string; status: string }>(`/tournaments/${t!.id}/register`, {
        method: 'POST',
        body: {
          playerTag: reg.playerTag || undefined,
          contact: reg.contact || undefined,
          teamId: reg.teamId ? Number(reg.teamId) : undefined,
        },
      });
      setRegMsg({ ok: true, text: `Inscription confirmée !${res.passCode ? ` Votre Player Pass : ${res.passCode}` : ''}` });
      load();
    } catch (err) {
      setRegMsg({ ok: false, text: err instanceof ApiRequestError ? err.apiError.message : 'Erreur lors de l\'inscription' });
    } finally { setRegBusy(false); }
  }

  const tabs = [
    { id: 'apercu', label: 'Aperçu' },
    { id: 'regles', label: `Règles (${t.rules.length})` },
    { id: 'horaires', label: `Horaires (${t.schedule.length})` },
    { id: 'resultats', label: `Résultats (${t.results.length})` },
  ] as const;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Header */}
      <div className="rounded-3xl border border-white/10 bg-arena-card/70 overflow-hidden">
        <div className="h-2 bg-gradient-to-r from-indigo-500 via-emerald-500 to-gold-500" />
        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={t.status} />
            {t.isFeatured && <span className="text-[11px] font-semibold text-gold-300 bg-gold-500/10 border border-gold-500/30 rounded-full px-2.5 py-0.5">À la une</span>}
          </div>
          <h1 className="mt-4 font-display text-3xl sm:text-4xl font-extrabold text-white">{t.title}</h1>
          {t.subtitle && <p className="mt-2 text-lg text-slate-300">{t.subtitle}</p>}
          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-400">
            <span>{t.gameName}</span><span>·</span><span>{t.platformName}</span><span>·</span>
            <span>{FORMAT_LABELS[t.format] ?? t.format}</span><span>·</span>
            <span>{t.teamSize > 1 ? `Équipes de ${t.teamSize}` : 'Individuel'}</span>
          </div>
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { icon: Users, label: 'Places', value: `${t.spotsTaken}/${t.maxParticipants}` },
              { icon: Wallet, label: 'Participation', value: fmtMoney(t.entryFeeCents, t.currency) },
              { icon: CalendarClock, label: 'Début', value: fmtDate(t.startsAt) },
              { icon: MapPin, label: 'Lieu', value: t.venue ?? 'En ligne' },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border border-white/10 bg-arena-elevated/50 p-3">
                <s.icon size={15} className="text-indigo-400" />
                <p className="mt-1.5 text-[11px] uppercase tracking-wide text-slate-500">{s.label}</p>
                <p className="text-sm font-semibold text-white truncate">{s.value}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-slate-500">
            Organisateur : <span className="text-slate-300">{t.organizerName}</span>
            {t.streamUrl && <> · <a href={t.streamUrl} target="_blank" rel="noreferrer" className="text-indigo-400 hover:underline inline-flex items-center gap-1"><MonitorPlay size={12} /> Direct</a></>}
          </p>
        </div>
      </div>

      {/* Registration card */}
      <div className="mt-6 rounded-2xl border border-white/10 bg-arena-card/70 p-6">
        <h2 className="font-display font-bold text-white flex items-center gap-2"><Ticket size={18} className="text-indigo-400" /> Inscription</h2>
        {myReg ? (
          <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
            <p className="text-emerald-300 font-semibold text-sm">Inscription {myReg.status === 'checked_in' ? 'validée (check-in fait)' : myReg.status}</p>
            {myReg.passCode && (
              <p className="mt-2 font-mono text-lg font-bold text-white tracking-widest">{myReg.passCode}</p>
            )}
            <p className="mt-1 text-xs text-slate-400">Présentez ce Player Pass au check-in. Ne le partagez pas.</p>
          </div>
        ) : t.entryFeeCents > 0 ? (
          <p className="mt-3 text-sm text-slate-400">Ce tournoi est payant ({fmtMoney(t.entryFeeCents, t.currency)}). Le paiement en ligne arrive prochainement — les inscriptions payantes sont temporairement indisponibles.</p>
        ) : !user ? (
          <p className="mt-3 text-sm text-slate-400">
            <Link to="/connexion" className="text-indigo-400 hover:underline">Connectez-vous</Link> pour vous inscrire.
          </p>
        ) : canRegister ? (
          <form onSubmit={submitRegistration} className="mt-4 grid sm:grid-cols-3 gap-4">
            <Field label="Pseudo en jeu">
              <input className={inputCls} value={reg.playerTag} onChange={(e) => setReg({ ...reg, playerTag: e.target.value })} placeholder="Ex : Striker_237" maxLength={64} />
            </Field>
            <Field label="Contact (optionnel)">
              <input className={inputCls} value={reg.contact} onChange={(e) => setReg({ ...reg, contact: e.target.value })} placeholder="@pseudo ou email" maxLength={190} />
            </Field>
            {t.teamSize > 1 && (
              <Field label="Équipe">
                <select className={inputCls} value={reg.teamId} onChange={(e) => setReg({ ...reg, teamId: e.target.value })} required>
                  <option value="">Choisir…</option>
                  {myTeams.map((tm) => <option key={tm.id} value={tm.id}>{tm.name} {tm.tag ? `(${tm.tag})` : ''}</option>)}
                </select>
              </Field>
            )}
            <div className="sm:col-span-3 flex items-center gap-4">
              <button disabled={regBusy} className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold px-6 py-2.5 rounded-lg transition-colors">
                {regBusy ? 'Inscription…' : 'Confirmer mon inscription'}
              </button>
              {t.teamSize > 1 && myTeams.length === 0 && (
                <p className="text-xs text-amber-300">Aucune équipe — créez-en une depuis votre tableau de bord.</p>
              )}
            </div>
          </form>
        ) : (
          <p className="mt-3 text-sm text-slate-400">
            {t.spotsLeft <= 0 ? 'Tournoi complet.' : t.status !== 'registration_open' ? 'Les inscriptions ne sont pas ouvertes.' : ''}
          </p>
        )}
        {regMsg && (
          <p className={`mt-3 text-sm ${regMsg.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{regMsg.text}</p>
        )}
      </div>

      {/* Tabs */}
      <div className="mt-8 border-b border-white/10 flex gap-1 overflow-x-auto">
        {tabs.map((tb) => (
          <button key={tb.id} onClick={() => setTab(tb.id)}
            className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${tab === tb.id ? 'border-indigo-500 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'}`}>
            {tb.label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === 'apercu' && (
          <div className="rounded-2xl border border-white/10 bg-arena-card/60 p-6 space-y-4">
            {t.description ? <p className="text-slate-300 whitespace-pre-line">{t.description}</p> : <p className="text-slate-500">Aucune description.</p>}
            <div className="grid sm:grid-cols-2 gap-4 text-sm">
              <div><p className="text-slate-500 text-xs uppercase tracking-wide">Ouverture inscriptions</p><p className="text-slate-200">{fmtDate(t.registrationOpensAt)}</p></div>
              <div><p className="text-slate-500 text-xs uppercase tracking-wide">Clôture inscriptions</p><p className="text-slate-200">{fmtDate(t.registrationClosesAt)}</p></div>
              <div><p className="text-slate-500 text-xs uppercase tracking-wide">Participants min.</p><p className="text-slate-200">{t.minParticipants}</p></div>
              <div><p className="text-slate-500 text-xs uppercase tracking-wide">Fuseau</p><p className="text-slate-200">{t.timezone}</p></div>
            </div>
            {t.eligibility && <div><p className="text-slate-500 text-xs uppercase tracking-wide mb-1">Éligibilité</p><p className="text-slate-300">{t.eligibility}</p></div>}
            {t.anticheatPolicy && <div><p className="text-slate-500 text-xs uppercase tracking-wide mb-1">Anti-triche</p><p className="text-slate-300">{t.anticheatPolicy}</p></div>}
          </div>
        )}
        {tab === 'regles' && (
          t.rules.length ? (
            <ol className="space-y-3">
              {t.rules.map((r, i) => (
                <li key={i} className="rounded-xl border border-white/10 bg-arena-card/60 p-4 flex gap-3">
                  <span className="w-7 h-7 rounded-lg bg-indigo-500/15 text-indigo-300 font-bold text-sm flex items-center justify-center shrink-0">{i + 1}</span>
                  <p className="text-slate-300 whitespace-pre-line">{r.content}</p>
                </li>
              ))}
            </ol>
          ) : <EmptyState title="Aucune règle publiée" />
        )}
        {tab === 'horaires' && (
          t.schedule.length ? (
            <div className="space-y-3">
              {t.schedule.map((s) => (
                <div key={s.position} className="rounded-xl border border-white/10 bg-arena-card/60 p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-semibold text-white">{s.label}</p>
                    {s.detail && <p className="text-sm text-slate-400 mt-0.5">{s.detail}</p>}
                  </div>
                  {s.startsAt && <span className="text-sm text-indigo-300 whitespace-nowrap">{fmtDate(s.startsAt)}</span>}
                </div>
              ))}
            </div>
          ) : <EmptyState title="Aucun horaire publié" />
        )}
        {tab === 'resultats' && (
          t.results.length ? (
            <div className="rounded-2xl border border-white/10 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-white/5 text-slate-400 text-xs uppercase tracking-wide">
                  <tr><th className="text-left px-4 py-3">Rang</th><th className="text-left px-4 py-3">Participant</th><th className="text-left px-4 py-3">Points</th><th className="text-left px-4 py-3">Prix</th></tr>
                </thead>
                <tbody>
                  {t.results.map((r) => (
                    <tr key={`${r.entityType}-${r.entityId}-${r.placement}`} className="border-t border-white/5">
                      <td className="px-4 py-3">
                        <span className={`font-bold ${r.placement === 1 ? 'text-gold-400' : r.placement === 2 ? 'text-slate-300' : r.placement === 3 ? 'text-amber-600' : 'text-slate-500'}`}>
                          #{r.placement}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-200">
                        {r.entityType === 'team' ? `${r.teamName} ${r.teamTag ? `(${r.teamTag})` : ''}` : r.userName}
                      </td>
                      <td className="px-4 py-3 text-slate-300">{r.points}</td>
                      <td className="px-4 py-3 text-slate-400">{r.prizeLabel ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="Résultats pas encore publiés" hint="Ils le seront à la fin du tournoi." />
        )}
      </div>
    </div>
  );
}
