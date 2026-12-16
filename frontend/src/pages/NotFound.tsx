import { Link } from 'react-router-dom';
import { PageHeader } from '../components/ui';
import { useBodyClass } from '../components/primitives';

export default function NotFound() {
  useBodyClass('bg-solid');
  return (
    <div className="max-w-3xl mx-auto px-4 py-24 text-center">
      <PageHeader title="404 — Page introuvable" subtitle="La page que vous cherchez n'existe pas ou a été déplacée." />
      <Link to="/" className="text-indigo-400 hover:text-indigo-300 font-semibold">← Retour à l'accueil</Link>
    </div>
  );
}
