import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, SlidersHorizontal, Sparkles, Timer, Zap } from 'lucide-react';
import { countdownParts, countdownTarget, fmtMoney, prizeTotalLabel, spotsFillPct } from '../lib/landing';
import type { TournamentDetail, TournamentSummary } from '../types';
import { StatusBadge } from './chrome';
import { GameArt } from '../lib/gameAssets';

// ── Countdown ──
export function CountdownBoxes({ target }: { target: string }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const targetMs = new Date(target).getTime();
  if (Number.isNaN(targetMs) || targetMs - now <= 0) {
    return (
      <div className="grid grid-cols-4 gap-2.5 text-center">
        <div className="col-span-4 py-3 rounded-xl bg-white/5 text-xs font-bold text-slate-400 uppercase tracking-wider">
          Échéance atteinte / En cours
        </div>
      </div>
    );
  }

  const { days, hours, minutes, seconds } = countdownParts(targetMs, now);
  const boxes = [
    { value: days, label: 'Jours', className: 'text-white' },
    { value: hours, label: 'Heures', className: 'text-white' },
    { value: minutes, label: 'Min', className: 'text-white' },
    { value: seconds, label: 'Sec', className: 'text-indigo-300', highlighted: true },
  ];

  return (
    <div className="grid grid-cols-4 gap-2.5 text-center">
      {boxes.map((box) => (
        <div
          key={box.label}
          className={box.highlighted
            ? 'p-2.5 rounded-xl bg-indigo-500/15 border border-indigo-500/30'
            : 'p-2.5 rounded-xl bg-white/5 border border-white/10'}
        >
          <div className={`font-display text-xl sm:text-2xl font-extrabold ${box.className}`}>
            {String(box.value).padStart(2, '0')}
          </div>
          <div className={`text-[10px] uppercase ${box.highlighted ? 'text-indigo-300' : 'text-slate-400'}`}>
            {box.label}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Hero spotlight ──
export function HeroSpotlight({ featured, detail }: { featured?: TournamentSummary; detail: TournamentDetail | null }) {
  if (!featured) {
    return (
      <div className="p-10 rounded-3xl bg-arena-card border border-white/10 text-center text-slate-400">
        Aucun concours disponible pour le moment.<br />
        Explorez le catalogue pour voir les prochaines compétitions.
        <Link to="/tournois" className="btn btn-primary btn-sm mt-4">Voir le catalogue</Link>
      </div>
    );
  }

  const target = countdownTarget(featured);
  const spotsLeft = Math.max(0, featured.maxParticipants - featured.spotsTaken);
  const prizeTotal = prizeTotalLabel(detail?.prizes, detail?.currency ?? featured.currency) ?? 'À découvrir';

  return (
    <div className="relative rounded-3xl overflow-hidden border border-white/15 bg-arena-card shadow-2xl">
      <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-indigo-600/25 blur-[90px]" aria-hidden="true" />
      <GameArt
        slug={featured.gameSlug}
        name={featured.gameName}
        variant="banner"
        className="absolute inset-y-0 right-0 w-full sm:w-3/5 opacity-30 sm:opacity-40 [mask-image:linear-gradient(to_right,transparent,black_35%)]"
        imgClassName="object-cover object-right"
      />

      <div className="relative z-10 p-6 sm:p-10 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-500 text-white shadow-lg shadow-indigo-500/30 inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> CONCOURS À LA UNE
            </span>
            <StatusBadge status={featured.status} />
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-white/10 text-slate-200 border border-white/10">
              {featured.gameName} • {featured.platformName}
            </span>
          </div>

          <h1 className="font-display text-3xl sm:text-5xl lg:text-6xl font-extrabold text-white tracking-tight leading-[1.08]">
            {featured.title}
          </h1>
          {featured.subtitle && (
            <p className="text-slate-300 text-base sm:text-lg max-w-2xl leading-relaxed">
              {featured.subtitle}
            </p>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
            <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Dotation Totale</div>
              <div className="font-display text-lg sm:text-xl font-bold text-amber-400 mt-0.5 truncate">{prizeTotal}</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Format & Mode</div>
              <div className="font-display text-base sm:text-lg font-bold text-white mt-0.5 truncate">
                {featured.format.replace(/_/g, ' ')} • {featured.teamSize > 1 ? `Équipes ×${featured.teamSize}` : 'Solo'}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1 p-3.5 rounded-2xl bg-white/5 border border-white/10">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Participation</div>
              <div className="font-display text-lg sm:text-xl font-bold text-emerald-400 mt-0.5 truncate">
                {fmtMoney(featured.entryFeeCents, featured.currency)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3.5 pt-2">
            <Link
              to={`/tournois/${featured.slug}`}
              className="px-6 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm sm:text-base shadow-xl shadow-emerald-500/20 transition inline-flex items-center gap-2"
            >
              <Zap className="w-5 h-5" /> Rejoindre le concours
            </Link>
            <a
              href="#concours"
              className="px-6 py-3.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-sm sm:text-base transition inline-flex items-center gap-2"
            >
              <SlidersHorizontal className="w-4 h-4" /> Explorer les concours
            </a>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="p-6 rounded-3xl glass border border-white/15 space-y-6 animate-[float-slow_9s_ease-in-out_infinite]">
            {target && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Clôture / Coup d'envoi</span>
                  <Timer className="w-5 h-5 text-indigo-400" />
                </div>
                <CountdownBoxes target={target} />
              </>
            )}

            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-300">{featured.spotsTaken} / {featured.maxParticipants} inscrits</span>
                <span className={spotsLeft <= 5 ? 'text-rose-400' : 'text-emerald-400'}>
                  {spotsLeft} places restantes
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all duration-500"
                  style={{ width: `${spotsFillPct(featured)}%` }}
                />
              </div>
            </div>

            {detail?.anticheatPolicy && (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{detail.anticheatPolicy}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
