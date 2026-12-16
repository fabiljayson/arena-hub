import type { ReactNode } from 'react';
import { Loader2, Inbox, AlertTriangle } from 'lucide-react';
import { ApiRequestError } from '../lib/api';

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-3">
      <Loader2 className="animate-spin text-indigo-400" size={28} />
      {label && <p className="text-sm">{label}</p>}
    </div>
  );
}

export function EmptyState({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <Inbox size={36} className="text-slate-600 mb-3" />
      <p className="font-semibold text-slate-300">{title}</p>
      {hint && <p className="mt-1 text-sm text-slate-500 max-w-sm">{hint}</p>}
      {children}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof ApiRequestError
    ? error.apiError.message
    : error instanceof Error ? error.message : 'Une erreur est survenue';
  return (
    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-start gap-3">
      <AlertTriangle size={18} className="text-rose-400 mt-0.5 shrink-0" />
      <div className="flex-1">
        <p className="text-sm text-rose-200">{message}</p>
        {onRetry && (
          <button onClick={onRetry} className="mt-2 text-xs font-semibold text-rose-300 underline">Réessayer</button>
        )}
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight">{title}</h1>
      {subtitle && <p className="mt-2 text-slate-400 max-w-2xl">{subtitle}</p>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-slate-300 mb-1.5">{label}</span>
      {children}
      {hint && <span className="block mt-1 text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'w-full rounded-lg border border-white/15 bg-arena-elevated/60 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/50 transition';

export const selectCls =
  'rounded-lg border border-white/15 bg-arena-elevated/80 px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500 transition cursor-pointer';
