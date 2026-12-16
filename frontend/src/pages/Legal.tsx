import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api';
import type { LegalDocument } from '../types';
import { ErrorBox, EmptyState, PageHeader } from '../components/ui';
import { Skeleton, useBodyClass } from '../components/primitives';

const DOC_LABELS: Record<string, string> = {
  terms: 'Conditions Générales d\'Utilisation',
  privacy: 'Politique de Confidentialité',
  confidentiality: 'Politique de Confidentialité des Données',
};

export default function Legal() {
  useBodyClass('bg-solid');
  const { docType } = useParams<{ docType: string }>();
  const [docs, setDocs] = useState<LegalDocument[]>([]);
  const [locale, setLocale] = useState<'fr' | 'en'>('fr');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    setLoading(true);
    api<LegalDocument[]>(`/legal/documents?type=${docType}&locale=${locale}`)
      .then(setDocs).catch(setError).finally(() => setLoading(false));
  }, [docType, locale]);

  const doc = docs[0];

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <PageHeader title={DOC_LABELS[docType ?? ''] ?? docType ?? 'Document'} subtitle="Document officiel ARENA HUB">
        <div className="flex gap-2">
          {(['fr', 'en'] as const).map((l) => (
            <button key={l} onClick={() => setLocale(l)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${locale === l ? 'bg-indigo-600 border-indigo-500 text-white' : 'border-white/15 text-slate-400 hover:text-white'}`}>
              {l === 'fr' ? 'Français' : 'English'}
            </button>
          ))}
        </div>
      </PageHeader>
      {loading ? (
        <div className="rounded-2xl border border-white/10 bg-arena-card/60 p-8 space-y-3">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-4/6" />
          <Skeleton className="h-4 w-full" />
        </div>
      ) : error ? <ErrorBox error={error} /> : !doc ? (
        <EmptyState title="Document non disponible" hint="Ce document n'a pas encore été publié." />
      ) : (
        <article className="rounded-2xl border border-white/10 bg-arena-card/60 p-6 sm:p-8">
          <p className="text-xs text-slate-500 mb-4">Version {doc.version} · {doc.locale.toUpperCase()}</p>
          <div className="text-slate-300 whitespace-pre-line leading-relaxed">
            {doc.body}
          </div>
        </article>
      )}
    </div>
  );
}
