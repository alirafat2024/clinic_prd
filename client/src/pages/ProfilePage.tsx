import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Globe, KeyRound, Laptop } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { Badge, Card, CardHeader, EmptyState, LoadingBlock } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiGet, getErrorMessage } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { Languages } from '../i18n/messages';

interface SessionRow {
  id: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  lastActivityAt: string;
  expiresAt: string;
}

export default function ProfilePage() {
  const { user } = useAuth();
  const { t, language, setLanguage, availableLanguages } = useLanguage();

  const sessionsQuery = useQuery({
    queryKey: ['auth', 'sessions'],
    queryFn: () => apiGet<SessionRow[]>('/auth/sessions'),
  });

  return (
    <div>
      <PageHeader title={t('profile.title')} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={t('profile.account')} />
          <div className="space-y-3 p-4">
            <Row label={t('users.fullName')} value={user?.fullName} />
            <Row label={t('users.username')} value={`@${user?.username}`} />
            <Row label={t('users.email')} value={user?.email} />
            <Row label={t('users.role')} value={user?.role.label} />
            <Row
              label={t('roles.permissions')}
              value={<Badge tone="brand">{user?.permissions.includes('*') ? t('common.all') : String(user?.permissions.length ?? 0)}</Badge>}
            />
            <div className="pt-2">
              <Link to="/change-password" className="btn-secondary btn-sm">
                <KeyRound className="h-4 w-4" />
                {t('action.changePassword')}
              </Link>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <Globe className="h-4 w-4" />
                {t('profile.language')}
              </span>
            }
          />
          <div className="flex flex-wrap gap-2 p-4">
            {availableLanguages.map((option) => (
              <button
                key={option.code}
                type="button"
                onClick={() => setLanguage(option.code as Languages)}
                className={
                  language === option.code
                    ? 'rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white'
                    : 'rounded-xl bg-slate-100 px-4 py-2 text-sm text-slate-600 hover:bg-slate-200'
                }
              >
                {option.label}
              </button>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title={t('profile.sessions')} />
          {sessionsQuery.isLoading ? (
            <LoadingBlock label={t('common.loading')} />
          ) : sessionsQuery.error ? (
            <div className="p-4 text-sm text-danger-700">{getErrorMessage(sessionsQuery.error)}</div>
          ) : sessionsQuery.data?.length === 0 ? (
            <EmptyState icon={<Laptop className="h-8 w-8" />} title={t('common.empty')} />
          ) : (
            <ul className="divide-y divide-surface-border">
              {sessionsQuery.data?.map((session) => (
                <li key={session.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-slate-700">{session.userAgent ?? '—'}</p>
                    <p className="text-xs text-slate-400">
                      {session.ip ?? '—'} · {formatDateTime(session.lastActivityAt)}
                    </p>
                  </div>
                  <Badge tone="success">Active</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-slate-400">{label}</span>
      <span className="text-sm font-medium text-slate-800">{value || '—'}</span>
    </div>
  );
}
