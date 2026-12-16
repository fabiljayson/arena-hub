import { useState } from 'react';
import { Mail, ShieldAlert, HelpCircle } from 'lucide-react';
import { PageHeader, inputCls, Field } from '../components/ui';
import { useBodyClass } from '../components/primitives';

export default function Contact() {
  useBodyClass('bg-solid');
  const [sent, setSent] = useState(false);
  const [form, setForm] = useState({ subject: '', message: '' });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    // Pas de backend contact en V1 — on prépare le mailto.
    const body = encodeURIComponent(form.message);
    window.location.href = `mailto:support@arena-hub.local?subject=${encodeURIComponent(form.subject)}&body=${body}`;
    setSent(true);
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <PageHeader title="Contact & support" subtitle="Une question, un problème de pass, un signalement ? Nous sommes là." />
      <div className="grid sm:grid-cols-3 gap-4 mb-8">
        {[
          { icon: Mail, title: 'Support', desc: 'support@arena-hub.local' },
          { icon: HelpCircle, title: 'FAQ', desc: 'Réponses aux questions fréquentes' },
          { icon: ShieldAlert, title: 'Signalement', desc: 'Signalez un abus via le formulaire dédié' },
        ].map((c) => (
          <div key={c.title} className="rounded-xl border border-white/10 bg-arena-card/60 p-4 text-center">
            <c.icon size={20} className="mx-auto text-indigo-400" />
            <p className="mt-2 font-semibold text-white text-sm">{c.title}</p>
            <p className="mt-1 text-xs text-slate-400">{c.desc}</p>
          </div>
        ))}
      </div>
      <form onSubmit={submit} className="rounded-2xl border border-white/10 bg-arena-card/60 p-6 space-y-4">
        <Field label="Sujet">
          <input className={inputCls} required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Ex : problème de Player Pass" />
        </Field>
        <Field label="Message">
          <textarea className={`${inputCls} min-h-32`} required value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
        </Field>
        <button className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold px-6 py-2.5 rounded-lg transition-colors">
          Ouvrir ma messagerie
        </button>
        {sent && <p className="text-sm text-emerald-300">Votre messagerie s'est ouverte avec le message pré-rempli.</p>}
      </form>
    </div>
  );
}
