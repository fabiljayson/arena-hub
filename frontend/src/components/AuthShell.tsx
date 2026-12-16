import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="max-w-md mx-auto px-4 py-14 sm:py-20">
      <div className="text-center mb-8">
        <Link to="/" className="inline-block">
          <img src="/logo.webp" alt="Arena Hub" className="w-16 h-16 rounded-2xl object-cover mx-auto shadow-[0_12px_32px_-8px_rgba(99,102,241,0.5)]" />
        </Link>
        <h1 className="mt-5 font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">{title}</h1>
        {subtitle && <p className="mt-2 text-sm text-slate-400">{subtitle}</p>}
      </div>
      <div className="rounded-2xl border border-white/10 bg-arena-card/70 backdrop-blur p-6 sm:p-7 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.7)]">
        {children}
      </div>
    </div>
  );
}
