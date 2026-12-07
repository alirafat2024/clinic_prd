import { Link, useNavigate } from 'react-router-dom';
import { Stethoscope } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export default function NotFoundPage() {
  const { t } = useLanguage();
  const navigate = useNavigate();

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <Stethoscope className="h-10 w-10 text-brand-500" />
      <p className="text-5xl font-bold text-brand-600">404</p>
      <h2 className="text-lg font-semibold text-slate-800">{t('error.notFound')}</h2>
      <div className="flex gap-2">
        <button type="button" className="btn-secondary" onClick={() => navigate(-1)}>
          {t('action.back')}
        </button>
        <Link to="/" className="btn-primary">
          {t('nav.dashboard')}
        </Link>
      </div>
    </div>
  );
}
