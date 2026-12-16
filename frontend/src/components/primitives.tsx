import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

// ── Button ──────────────────────────────────────────────────────────
type ButtonVariant = 'primary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

const sizeCls: Record<ButtonSize, string> = { sm: 'btn-sm', md: 'btn-md', lg: 'btn-lg' };

export function Button({
  variant = 'primary', size = 'md', className = '', type = 'button', ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return (
    <button
      type={type}
      className={`btn btn-${variant} ${sizeCls[size]} ${className}`}
      {...props}
    />
  );
}

// ── Skeleton ────────────────────────────────────────────────────────
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}

export function SkeletonCard({ className = '' }: { className?: string }) {
  return (
    <div className={`rounded-2xl border border-white/10 bg-arena-card/60 p-5 space-y-3 ${className}`}>
      <Skeleton className="h-3 w-1/3" />
      <Skeleton className="h-5 w-3/4" />
      <Skeleton className="h-3 w-1/2" />
      <div className="flex gap-2 pt-2">
        <Skeleton className="h-5 w-16 rounded-md" />
        <Skeleton className="h-5 w-16 rounded-md" />
        <Skeleton className="h-5 w-16 rounded-md" />
      </div>
    </div>
  );
}

export function SkeletonTable({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-arena-card/60 p-4 space-y-3">
      <Skeleton className="h-4 w-1/4" />
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-8 w-full" />
      ))}
    </div>
  );
}

// ── Reveal (apparition au scroll) ───────────────────────────────────
export function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: 0 | 1 | 2 | 3; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className={`reveal ${visible ? 'is-visible' : ''} ${delay ? `reveal-delay-${delay}` : ''} ${className}`}>
      {children}
    </div>
  );
}

// ── DashShell (navigation latérale des dashboards) ──────────────────
// Sidebar verticale sur desktop, rangée de pilules scrollable sur mobile.
export function DashShell<T extends string>({
  tabs, active, onChange, accent = 'indigo', footer, children,
}: {
  tabs: readonly { id: T; label: string; icon?: typeof CheckCircle2; badge?: number }[];
  active: T;
  onChange: (id: T) => void;
  accent?: 'indigo' | 'gold';
  footer?: ReactNode;
  children: ReactNode;
}) {
  const accentText = accent === 'gold' ? 'text-gold-300' : 'text-indigo-300';
  const accentBar = accent === 'gold' ? 'bg-gold-500' : 'bg-indigo-500';
  const accentBg = accent === 'gold' ? 'bg-gold-500/10 border-gold-500/30' : 'bg-indigo-500/10 border-indigo-500/30';
  const Badge = ({ n }: { n?: number }) =>
    n != null && n > 0 ? (
      <span className="ml-auto inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full bg-rose-500/90 text-white text-[10px] font-bold">{n}</span>
    ) : null;

  return (
    <div className="flex flex-col md:flex-row md:items-start gap-5">
      {/* Mobile : pilules horizontales */}
      <div className="md:hidden flex gap-1.5 overflow-x-auto -mx-4 px-4 pb-1" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={active === t.id} onClick={() => onChange(t.id)}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors ${
              active === t.id ? `${accentBg} ${accentText}` : 'border-white/10 text-slate-400 hover:text-slate-200 bg-white/[0.03]'
            }`}>
            {t.icon && <t.icon size={13} />}
            {t.label}
            {t.badge != null && t.badge > 0 && (
              <span className="inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-rose-500/90 text-white text-[9px] font-bold">{t.badge}</span>
            )}
          </button>
        ))}
      </div>

      {/* Desktop : sidebar */}
      <nav className="hidden md:flex md:w-56 shrink-0 flex-col gap-1 rounded-2xl border border-white/10 bg-arena-card/50 p-2 backdrop-blur self-start md:sticky md:top-20" aria-label="Sections du tableau de bord">
        {tabs.map((t) => {
          const isActive = active === t.id;
          return (
            <button key={t.id} role="tab" aria-selected={isActive} onClick={() => onChange(t.id)}
              className={`relative flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium text-left transition-colors ${
                isActive ? 'bg-white/[0.07] text-white' : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
              }`}>
              {isActive && <span className={`absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 rounded-r-full ${accentBar}`} />}
              {t.icon && <t.icon size={15} className={isActive ? accentText : ''} />}
              <span className="truncate">{t.label}</span>
              <Badge n={t.badge} />
            </button>
          );
        })}
        {footer && <div className="mt-2 border-t border-white/10 pt-2">{footer}</div>}
      </nav>

      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}

// ── ConfirmDialog ───────────────────────────────────────────────────
export function ConfirmDialog({
  open, title, message, confirmLabel = 'Confirmer', cancelLabel = 'Annuler',
  danger = false, busy = false, onConfirm, onCancel,
}: {
  open: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
      <button className="absolute inset-0 bg-arena-bg/70 backdrop-blur-sm" onClick={() => !busy && onCancel()} aria-label="Fermer" tabIndex={-1} />
      <div className="page-enter relative w-full max-w-sm rounded-2xl border border-white/15 bg-arena-elevated p-6 shadow-2xl">
        <h2 id="confirm-title" className="font-display font-bold text-white">{title}</h2>
        {message && <p className="mt-2 text-sm text-slate-400 leading-relaxed">{message}</p>}
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>{cancelLabel}</Button>
          <Button variant={danger ? 'danger' : 'primary'} size="sm" onClick={onConfirm} disabled={busy}>
            {busy ? '…' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── StatCard ────────────────────────────────────────────────────────
export function StatCard({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-arena-card/60 p-5 card-hover">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</p>
      <p className="mt-1.5 font-display text-3xl font-extrabold text-white tabular-nums">{value}</p>
      {sub && <p className="mt-1.5 text-xs text-slate-400">{sub}</p>}
    </div>
  );
}

// ── Toasts ──────────────────────────────────────────────────────────
type ToastKind = 'success' | 'error' | 'info';
interface ToastItem { id: number; kind: ToastKind; message: string }

const ToastContext = createContext<(kind: ToastKind, message: string) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

// Applique une classe utilitaire sur <body> le temps du montage (ex. 'bg-solid' pour les écrans denses)
export function useBodyClass(className: string) {
  useEffect(() => {
    document.body.classList.add(className);
    return () => document.body.classList.remove(className);
  }, [className]);
}

const TOAST_ICONS: Record<ToastKind, typeof CheckCircle2> = {
  success: CheckCircle2, error: AlertTriangle, info: Info,
};
const TOAST_STYLES: Record<ToastKind, string> = {
  success: 'border-emerald-500/40 text-emerald-200',
  error: 'border-rose-500/40 text-rose-200',
  info: 'border-indigo-500/40 text-indigo-200',
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const idRef = useRef(0);

  const push = useCallback((kind: ToastKind, message: string) => {
    const id = ++idRef.current;
    setToasts((t) => [...t.slice(-3), { id, kind, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const dismiss = (id: number) => setToasts((t) => t.filter((x) => x.id !== id));

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm" role="status" aria-live="polite">
        {toasts.map((t) => {
          const Icon = TOAST_ICONS[t.kind];
          return (
            <div key={t.id}
              className={`page-enter flex items-start gap-3 rounded-xl border bg-arena-elevated/95 backdrop-blur px-4 py-3 shadow-2xl ${TOAST_STYLES[t.kind]}`}>
              <Icon size={17} className="mt-0.5 shrink-0" />
              <p className="flex-1 text-sm">{t.message}</p>
              <button onClick={() => dismiss(t.id)} className="text-slate-500 hover:text-white" aria-label="Fermer">
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
