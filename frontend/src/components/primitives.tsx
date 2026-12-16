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

// ── DashTabs (barre d'onglets animée) ───────────────────────────────
export function DashTabs<T extends string>({
  tabs, active, onChange, accent = 'indigo',
}: {
  tabs: readonly { id: T; label: string; icon?: typeof CheckCircle2; badge?: number }[];
  active: T;
  onChange: (id: T) => void;
  accent?: 'indigo' | 'gold';
}) {
  const bar = accent === 'gold' ? 'from-gold-500 to-amber-500' : 'from-indigo-500 to-emerald-500';
  return (
    <div className="flex gap-1 border-b border-white/10 overflow-x-auto mb-6" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={active === t.id} onClick={() => onChange(t.id)}
          className={`relative flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${active === t.id ? 'text-white' : 'text-slate-400 hover:text-slate-200'}`}>
          {t.icon && <t.icon size={14} />}
          {t.label}
          {t.badge != null && t.badge > 0 && (
            <span className="ml-1 inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full bg-rose-500/90 text-white text-[10px] font-bold">{t.badge}</span>
          )}
          {active === t.id && <span className={`absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-gradient-to-r ${bar}`} />}
        </button>
      ))}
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
