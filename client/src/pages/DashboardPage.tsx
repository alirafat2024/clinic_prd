import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Banknote,
  CalendarCheck,
  CircleDollarSign,
  ClipboardList,
  FlaskConical,
  PackageX,
  Timer,
  TrendingDown,
  UserPlus,
  Users,
} from 'lucide-react';
import type { DashboardOverview } from '@clinic/shared';
import { PageHeader } from '../components/PageHeader';
import { Card, CardHeader, EmptyState, LoadingBlock, StatCard } from '../components/ui';
import { useLanguage } from '../context/LanguageContext';
import { apiGet, getErrorMessage } from '../lib/api';
import { formatCurrency, formatDate, formatNumber } from '../lib/format';

export default function DashboardPage() {
  const { t } = useLanguage();

  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', 'overview'],
    queryFn: () => apiGet<DashboardOverview>('/dashboard/overview'),
    refetchInterval: 60_000,
  });

  if (isLoading) return <LoadingBlock label={t('common.loading')} />;

  if (error || !data) {
    return (
      <div className="card p-6 text-center text-sm text-danger-700">{getErrorMessage(error)}</div>
    );
  }

  return (
    <div>
      <PageHeader
        title={t('dashboard.title')}
        subtitle={`${t('dashboard.subtitle')} — ${formatDate(data.clinicDate)}`}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t('dashboard.patientsToday')} value={formatNumber(data.patientsToday)} icon={<Users className="h-5 w-5" />} tone="brand" />
        <StatCard label={t('dashboard.newPatients')} value={formatNumber(data.newPatientsToday)} icon={<UserPlus className="h-5 w-5" />} tone="info" />
        <StatCard label={t('dashboard.appointmentsToday')} value={formatNumber(data.appointmentsToday)} icon={<CalendarCheck className="h-5 w-5" />} tone="brand" />
        <StatCard label={t('dashboard.waitingPatients')} value={formatNumber(data.waitingPatients)} icon={<Timer className="h-5 w-5" />} tone="warning" />
        <StatCard label={t('dashboard.completedConsultations')} value={formatNumber(data.completedConsultationsToday)} icon={<Activity className="h-5 w-5" />} tone="success" />

        {data.can.finance ? (
          <>
            <StatCard
              label={t('dashboard.revenueToday')}
              value={data.revenueToday === null ? '—' : formatCurrency(data.revenueToday)}
              icon={<CircleDollarSign className="h-5 w-5" />}
              tone="success"
            />
            <StatCard
              label={t('dashboard.outstandingDebt')}
              value={data.outstandingDebt === null ? '—' : formatCurrency(data.outstandingDebt)}
              icon={<TrendingDown className="h-5 w-5" />}
              tone="danger"
            />
            <StatCard
              label={t('dashboard.expensesToday')}
              value={data.expensesToday === null ? '—' : formatCurrency(data.expensesToday)}
              icon={<Banknote className="h-5 w-5" />}
              tone="warning"
            />
          </>
        ) : null}

        {data.can.laboratory ? (
          <StatCard
            label={t('dashboard.pendingLabs')}
            value={data.pendingLabTests === null ? '—' : formatNumber(data.pendingLabTests)}
            icon={<FlaskConical className="h-5 w-5" />}
            tone="info"
          />
        ) : null}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Cash balances */}
        {data.can.finance && data.cashBalances ? (
          <Card>
            <CardHeader title={t('dashboard.cashBalance')} />
            <ul className="divide-y divide-surface-border">
              {data.cashBalances.map((line) => (
                <li key={line.currency} className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm font-medium text-slate-600">{line.currency}</span>
                  <span className="text-sm font-semibold text-slate-800">{formatCurrency(line.balance, line.currency)}</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        {/* Top services */}
        <Card>
          <CardHeader title={t('dashboard.topServices')} />
          {data.topServices.length === 0 ? (
            <EmptyState icon={<ClipboardList className="h-8 w-8" />} title={t('common.empty')} />
          ) : (
            <ul className="divide-y divide-surface-border">
              {data.topServices.map((service) => (
                <li key={service.serviceId ?? service.name} className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm text-slate-700">{service.name}</span>
                  <span className="flex items-center gap-4 text-sm">
                    <span className="text-slate-500">
                      {t('dashboard.count')}: {formatNumber(service.count)}
                    </span>
                    <span className="font-medium text-slate-800">{formatCurrency(service.amount)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Low stock */}
        {data.can.inventory && data.lowStockMedicines ? (
          <Card>
            <CardHeader title={t('dashboard.lowStock')} />
            {data.lowStockMedicines.length === 0 ? (
              <EmptyState icon={<PackageX className="h-8 w-8" />} title={t('common.empty')} />
            ) : (
              <ul className="divide-y divide-surface-border">
                {data.lowStockMedicines.map((item) => (
                  <li key={item.medicineId} className="flex items-center justify-between px-4 py-3">
                    <span className="text-sm text-slate-700">
                      {item.name} <span className="text-xs text-slate-400">({item.code})</span>
                    </span>
                    <span className="text-sm">
                      <span className="font-medium text-danger-600">{formatNumber(item.stock)}</span>
                      <span className="text-slate-400"> / {formatNumber(item.minStock)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : null}

        {/* Expiring */}
        {data.can.inventory && data.expiringMedicines ? (
          <Card>
            <CardHeader title={t('dashboard.expiring')} />
            {data.expiringMedicines.length === 0 ? (
              <EmptyState icon={<PackageX className="h-8 w-8" />} title={t('common.empty')} />
            ) : (
              <ul className="divide-y divide-surface-border">
                {data.expiringMedicines.map((item, index) => (
                  <li key={`${item.medicineId}-${item.batchNumber}-${index}`} className="flex items-center justify-between px-4 py-3">
                    <span className="text-sm text-slate-700">
                      {item.name} <span className="text-xs text-slate-400">({item.batchNumber})</span>
                    </span>
                    <span className="text-sm text-warning-700">
                      {item.expirationDate ? formatDate(item.expirationDate) : '—'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : null}
      </div>
    </div>
  );
}
