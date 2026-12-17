import { useEffect, useState } from 'react';
import { api, uploadImage } from '../lib/api';
import type { Game, Platform, TournamentDetail } from '../types';
import { Field, inputCls, ErrorBox } from './ui';
import { Button } from './primitives';
import { GameArt } from '../lib/gameAssets';

export interface TournamentFormValue {
  title: string; gameId: string; platformId: string; subtitle: string; description: string;
  format: string; teamSize: string; maxParticipants: string; minParticipants: string;
  entryFee: string; currency: string; paymentsRequired: boolean;
  registrationOpensAt: string; registrationClosesAt: string; startsAt: string; endsAt: string;
  timezone: string; venue: string; streamUrl: string; eligibility: string; anticheatPolicy: string;
  rules: string; prizes: string; schedule: string; isFeatured: boolean;
  registrationApprovalRequired: boolean; checkInRequired: boolean;
  checkInOpensAt: string; checkInClosesAt: string;
  bannerUrl: string;
}

export const EMPTY_FORM: TournamentFormValue = {
  title: '', gameId: '', platformId: '', subtitle: '', description: '',
  format: 'single_elimination', teamSize: '1', maxParticipants: '16', minParticipants: '2',
  entryFee: '0', currency: 'XOF', paymentsRequired: false,
  registrationOpensAt: '', registrationClosesAt: '', startsAt: '', endsAt: '',
  timezone: 'Africa/Lagos', venue: '', streamUrl: '', eligibility: '', anticheatPolicy: '',
  rules: '', prizes: '', schedule: '', isFeatured: false,
  registrationApprovalRequired: false, checkInRequired: false,
  checkInOpensAt: '', checkInClosesAt: '',
  bannerUrl: '',
};

const FORMATS = [
  ['single_elimination', 'Élimination simple'],
  ['double_elimination', 'Élimination double'],
  ['round_robin', 'Round-robin'],
  ['group_stage', 'Phase de groupes'],
  ['custom', 'Personnalisé'],
] as const;

function toLocalInput(d?: string | null) {
  if (!d) return '';
  const dt = new Date(d);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function detailToForm(t: TournamentDetail): TournamentFormValue {
  return {
    ...EMPTY_FORM,
    title: t.title, subtitle: t.subtitle ?? '', description: t.description ?? '',
    gameId: String(t.gameId ?? ''), platformId: String(t.platformId ?? ''),
    format: t.format, teamSize: String(t.teamSize), maxParticipants: String(t.maxParticipants),
    minParticipants: String(t.minParticipants), entryFee: String((t.entryFeeCents ?? 0) / 100),
    currency: t.currency, paymentsRequired: t.paymentsRequired ?? false,
    registrationOpensAt: toLocalInput(t.registrationOpensAt), registrationClosesAt: toLocalInput(t.registrationClosesAt),
    startsAt: toLocalInput(t.startsAt), endsAt: toLocalInput(t.endsAt),
    timezone: t.timezone, venue: t.venue ?? '', streamUrl: t.streamUrl ?? '',
    eligibility: t.eligibility ?? '', anticheatPolicy: t.anticheatPolicy ?? '',
    isFeatured: t.isFeatured,
    registrationApprovalRequired: t.registrationApprovalRequired ?? false,
    checkInRequired: t.checkInRequired ?? false,
    checkInOpensAt: toLocalInput(t.checkInOpensAt), checkInClosesAt: toLocalInput(t.checkInClosesAt),
    bannerUrl: t.bannerUrl ?? '',
    rules: (t.rules ?? []).map((r) => r.content).join('\n'),
    prizes: (t.prizes ?? []).map((p) => `${p.position}|${p.label}|${p.amountCents != null ? p.amountCents / 100 : ''}|${p.currency ?? ''}`).join('\n'),
    schedule: (t.schedule ?? []).map((s) => `${s.label}|${s.detail ?? ''}|${toLocalInput(s.startsAt)}`).join('\n'),
  };
}

export function formToBody(f: TournamentFormValue) {
  const dt = (v: string) => (v ? new Date(v).toISOString() : null);
  return {
    title: f.title, subtitle: f.subtitle || undefined, description: f.description || undefined,
    gameId: Number(f.gameId), platformId: Number(f.platformId),
    format: f.format, teamSize: Number(f.teamSize),
    maxParticipants: Number(f.maxParticipants), minParticipants: Number(f.minParticipants),
    entryFeeCents: Math.round(parseFloat(f.entryFee || '0') * 100), currency: f.currency,
    paymentsRequired: f.paymentsRequired,
    registrationOpensAt: dt(f.registrationOpensAt), registrationClosesAt: dt(f.registrationClosesAt),
    startsAt: dt(f.startsAt), endsAt: dt(f.endsAt),
    timezone: f.timezone, venue: f.venue || undefined, streamUrl: f.streamUrl || undefined,
    eligibility: f.eligibility || undefined, anticheatPolicy: f.anticheatPolicy || undefined,
    isFeatured: f.isFeatured,
    registrationApprovalRequired: f.registrationApprovalRequired,
    checkInRequired: f.checkInRequired,
    checkInOpensAt: dt(f.checkInOpensAt), checkInClosesAt: dt(f.checkInClosesAt),
    bannerUrl: f.bannerUrl || null,
    rules: f.rules.split('\n').map((s) => s.trim()).filter(Boolean),
    prizes: f.prizes.split('\n').map((s) => s.trim()).filter(Boolean).map((line) => {
      const [position, label, amount, currency] = line.split('|').map((x) => x.trim());
      return { position: Number(position), label, amountCents: amount ? Math.round(parseFloat(amount) * 100) : undefined, currency: currency || undefined };
    }).filter((p) => p.position > 0 && p.label),
    schedule: f.schedule.split('\n').map((s) => s.trim()).filter(Boolean).map((line) => {
      const [label, detail, startsAt] = line.split('|').map((x) => x.trim());
      return { label, detail: detail || undefined, startsAt: startsAt ? new Date(startsAt).toISOString() : undefined };
    }).filter((s) => s.label),
  };
}

export function TournamentForm({
  initial, tournamentId, onSaved, onCancel,
}: {
  initial?: TournamentFormValue;
  tournamentId?: number;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const [games, setGames] = useState<Game[]>([]);
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [form, setForm] = useState<TournamentFormValue>(initial ?? EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<unknown>(null);

  async function onBannerPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true); setUploadError(null);
    try {
      const url = await uploadImage(file);
      setForm((prev) => ({ ...prev, bannerUrl: url }));
    } catch (err) { setUploadError(err); } finally { setUploading(false); }
  }
  const set = (k: keyof TournamentFormValue) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value });

  useEffect(() => {
    Promise.all([api<Game[]>('/catalog/games'), api<Platform[]>('/catalog/platforms')])
      .then(([g, p]) => { setGames(g); setPlatforms(p); })
      .catch(() => {});
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const body = formToBody(form);
      if (tournamentId) await api(`/tournaments/${tournamentId}`, { method: 'PATCH', body });
      else await api('/tournaments', { method: 'POST', body });
      onSaved();
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  const sel = 'rounded-lg border border-white/15 bg-arena-elevated/60 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500';
  return (
    <form onSubmit={submit} className="space-y-6">
      {Boolean(error) && <ErrorBox error={error} />}
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2"><Field label="Titre"><input className={inputCls} required minLength={3} value={form.title} onChange={set('title')} /></Field></div>
        <Field label="Sous-titre"><input className={inputCls} value={form.subtitle} onChange={set('subtitle')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Jeu">
            <select className={`${sel} w-full`} required value={form.gameId} onChange={set('gameId')}>
              <option value="">—</option>{games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            {(() => {
              const g = games.find((x) => String(x.id) === form.gameId);
              return g ? (
                <GameArt slug={g.slug} name={g.name} variant="thumb" className="mt-2 h-16 w-16 rounded-lg border border-white/10" imgClassName="object-cover" />
              ) : null;
            })()}
          </Field>
          <Field label="Plateforme">
            <select className={`${sel} w-full`} required value={form.platformId} onChange={set('platformId')}>
              <option value="">—</option>{platforms.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Format">
          <select className={`${sel} w-full`} value={form.format} onChange={set('format')}>
            {FORMATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Taille équipe"><input className={inputCls} type="number" min={1} max={10} value={form.teamSize} onChange={set('teamSize')} /></Field>
          <Field label="Min."><input className={inputCls} type="number" min={1} value={form.minParticipants} onChange={set('minParticipants')} /></Field>
          <Field label="Max."><input className={inputCls} type="number" min={2} value={form.maxParticipants} onChange={set('maxParticipants')} /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Frais (unité)"><input className={inputCls} type="number" min={0} step="0.01" value={form.entryFee} onChange={set('entryFee')} /></Field>
          <Field label="Devise"><input className={inputCls} maxLength={3} value={form.currency} onChange={set('currency')} /></Field>
          <Field label="Paiement requis">
            <label className="flex items-center gap-2 pt-2.5 text-sm text-slate-300">
              <input type="checkbox" checked={form.paymentsRequired} onChange={set('paymentsRequired')} className="accent-indigo-500" /> Oui
            </label>
          </Field>
        </div>
        <Field label="Fuseau"><input className={inputCls} value={form.timezone} onChange={set('timezone')} /></Field>
        <Field label="Lieu"><input className={inputCls} value={form.venue} onChange={set('venue')} placeholder="En ligne / Arène…" /></Field>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Ouverture inscriptions"><input className={inputCls} type="datetime-local" value={form.registrationOpensAt} onChange={set('registrationOpensAt')} /></Field>
        <Field label="Clôture inscriptions"><input className={inputCls} type="datetime-local" value={form.registrationClosesAt} onChange={set('registrationClosesAt')} /></Field>
        <Field label="Ouverture check-in"><input className={inputCls} type="datetime-local" value={form.checkInOpensAt} onChange={set('checkInOpensAt')} disabled={!form.checkInRequired} /></Field>
        <Field label="Clôture check-in"><input className={inputCls} type="datetime-local" value={form.checkInClosesAt} onChange={set('checkInClosesAt')} disabled={!form.checkInRequired} /></Field>
        <Field label="Début du tournoi"><input className={inputCls} type="datetime-local" value={form.startsAt} onChange={set('startsAt')} /></Field>
        <Field label="Fin du tournoi"><input className={inputCls} type="datetime-local" value={form.endsAt} onChange={set('endsAt')} /></Field>
        <Field label="URL du direct"><input className={inputCls} type="url" value={form.streamUrl} onChange={set('streamUrl')} placeholder="https://twitch.tv/…" /></Field>
        <Field label="Éligibilité"><input className={inputCls} value={form.eligibility} onChange={set('eligibility')} placeholder="Âge, rang, région…" /></Field>
      </div>
      <Field label="Description"><textarea className={`${inputCls} min-h-24`} value={form.description} onChange={set('description')} /></Field>
      <div className="grid sm:grid-cols-3 gap-4">
        <Field label="Règles" hint="Une règle par ligne">
          <textarea className={`${inputCls} min-h-28 font-mono text-xs`} value={form.rules} onChange={set('rules')} placeholder={'Interdiction de triche\nTenue correcte requise'} />
        </Field>
        <Field label="Prix" hint="position|libellé|montant|devise — 1 par ligne">
          <textarea className={`${inputCls} min-h-28 font-mono text-xs`} value={form.prizes} onChange={set('prizes')} placeholder={'1|Champion|50000|XOF\n2|Finaliste|20000|XOF'} />
        </Field>
        <Field label="Horaires" hint="libellé|détail|date — 1 par ligne">
          <textarea className={`${inputCls} min-h-28 font-mono text-xs`} value={form.schedule} onChange={set('schedule')} placeholder={'Inscription|Jusqu\'à minuit|2026-03-01T23:59'} />
        </Field>
      </div>
      <Field label="Bannière" hint="JPG, PNG ou WebP — 5 Mo max.">
        <div className="flex flex-wrap items-start gap-4">
          {form.bannerUrl ? (
            <img src={form.bannerUrl} alt="Bannière" className="h-24 w-40 rounded-lg border border-white/10 object-cover" />
          ) : (
            <div className="h-24 w-40 rounded-lg border border-dashed border-white/15 bg-white/5 flex items-center justify-center text-xs text-slate-500">Aucune bannière</div>
          )}
          <div className="flex flex-col gap-2">
            <label className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-arena-elevated/60 px-3 py-2 text-sm text-slate-200 cursor-pointer hover:border-indigo-500/60">
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onBannerPick} disabled={uploading} />
              {uploading ? 'Envoi…' : 'Choisir une image'}
            </label>
            {form.bannerUrl && (
              <button type="button" onClick={() => setForm({ ...form, bannerUrl: '' })} className="text-xs text-slate-400 hover:text-rose-300 text-left">Retirer la bannière</button>
            )}
          </div>
        </div>
        {Boolean(uploadError) && <ErrorBox error={uploadError} />}
      </Field>
      <Field label="Politique anti-triche"><input className={inputCls} value={form.anticheatPolicy} onChange={set('anticheatPolicy')} /></Field>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="flex items-center gap-2 text-sm text-slate-300 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
          <input type="checkbox" checked={form.registrationApprovalRequired} onChange={set('registrationApprovalRequired')} className="accent-indigo-500" />
          Validation manuelle des inscriptions (statut « en attente » jusqu'à approbation)
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-300 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
          <input type="checkbox" checked={form.checkInRequired} onChange={set('checkInRequired')} className="accent-indigo-500" />
          Check-in obligatoire (fenêtre configurable ci-dessus)
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-300">
        <input type="checkbox" checked={form.isFeatured} onChange={set('isFeatured')} className="accent-indigo-500" /> Mettre à la une
      </label>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? 'Enregistrement…' : tournamentId ? 'Enregistrer les modifications' : 'Créer le tournoi'}
        </Button>
        {onCancel && <Button variant="ghost" onClick={onCancel}>Annuler</Button>}
      </div>
    </form>
  );
}
