import { Link } from 'react-router-dom';
import { PageHeader } from '../components/ui';
import { useBodyClass } from '../components/primitives';

const FAQS = [
  {
    q: 'Comment s\'inscrire à un tournoi ?',
    a: 'Créez un compte, vérifiez votre email, puis ouvrez la page du tournoi et cliquez sur « Confirmer mon inscription ». Pour les tournois par équipe, sélectionnez l\'une de vos équipes (vous devez en être capitaine ou membre actif).',
  },
  {
    q: 'Qu\'est-ce qu\'un Player Pass ?',
    a: 'C\'est votre badge unique (format AH-XXXXXX) généré par le serveur à chaque inscription confirmée. Présentez-le au check-in. Il est personnel et ne peut pas être transféré.',
  },
  {
    q: 'Que se passe-t-il si le tournoi est complet ?',
    a: 'Les places restantes sont attribuées par ordre d\'inscription. Si le tournoi est complet, l\'inscription est refusée — vous pouvez activer les notifications pour être prévenu des prochaines dates.',
  },
  {
    q: 'Puis-je annuler mon inscription ?',
    a: 'Oui, tant que le tournoi n\'a pas atteint le check-in, depuis votre tableau de bord → Mes inscriptions → Annuler. Votre Player Pass est alors révoqué.',
  },
  {
    q: 'Les tournois payants sont-ils disponibles ?',
    a: 'Les inscriptions payantes seront activées prochainement avec un prestataire de paiement. En attendant, les tournois gratuits sont pleinement fonctionnels.',
  },
  {
    q: 'Comment devenir organisateur ?',
    a: 'Depuis votre tableau de bord, soumettez une candidature organisateur. Notre équipe l\'examine et vous notifie de la décision.',
  },
];

export default function Faq() {
  useBodyClass('bg-solid');
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <PageHeader title="Questions fréquentes" subtitle="Tout ce qu'il faut savoir pour participer ou organiser." />
      <div className="space-y-3">
        {FAQS.map((f) => (
          <details key={f.q} className="group rounded-xl border border-white/10 bg-arena-card/60 open:border-indigo-500/40 transition-colors">
            <summary className="cursor-pointer px-5 py-4 font-semibold text-white list-none flex items-center justify-between">
              {f.q}
              <span className="text-slate-500 group-open:rotate-45 transition-transform text-xl leading-none">+</span>
            </summary>
            <p className="px-5 pb-5 text-sm text-slate-400 leading-relaxed">{f.a}</p>
          </details>
        ))}
      </div>
      <div className="mt-8 text-center text-sm text-slate-400">
        Une autre question ? <Link to="/contact" className="text-indigo-400 hover:underline">Contactez-nous</Link>
      </div>
    </div>
  );
}
