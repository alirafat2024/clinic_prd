import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { LoadingBlock } from './ui';

/**
 * Route guard. Redirects unauthenticated users to the login screen and blocks
 * users without the required permission. The backend enforces the same rules —
 * this only prevents dead-end navigation in the UI.
 */
export function ProtectedRoute({ permissions, any }: { permissions?: string[]; any?: boolean }) {
  const { status, can, canAny } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <LoadingBlock label={t('common.loading')} />
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (permissions && permissions.length > 0) {
    const allowed = any ? canAny(permissions) : permissions.every((permission) => can(permission));
    if (!allowed) return <ForbiddenScreen />;
  }

  return <Outlet />;
}

export function ForbiddenScreen() {
  const { t } = useLanguage();
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <ShieldAlert className="h-12 w-12 text-danger-500" />
      <h2 className="text-lg font-semibold text-slate-800">{t('error.forbidden')}</h2>
      <p className="text-sm text-slate-500">{t('error.forbidden')}</p>
    </div>
  );
}
