import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search, Users } from 'lucide-react';
import { GENDERS, type PaginatedResult } from '@clinic/shared';
import { DataTable, TablePagination, type DataTableColumn } from '../components/DataTable';
import { PageHeader } from '../components/PageHeader';
import { PatientFormModal } from '../components/PatientFormModal';
import { Badge, Button, Input, Select } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiGet, getErrorMessage } from '../lib/api';
import { formatDate, formatNumber, initials } from '../lib/format';

interface PatientRow {
  id: string;
  mrn: string;
  firstName: string;
  lastName: string;
  gender: string;
  computedAge: number | null;
  computedAgeUnit: string;
  phone: string | null;
  isActive: boolean;
  lastVisitAt: string | null;
}

export default function PatientsPage() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [formOpen, setFormOpen] = useState(false);

  const page = Number(params.get('page') ?? 1);
  const search = params.get('search') ?? '';
  const gender = params.get('gender') ?? '';
  const sortBy = params.get('sortBy') ?? 'createdAt';
  const sortDir = (params.get('sortDir') ?? 'desc') as 'asc' | 'desc';

  function updateParam(key: string, value: string | null, resetPage = true) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (resetPage) next.set('page', '1');
    setParams(next, { replace: true });
  }

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['patients', { page, search, gender, sortBy, sortDir }],
    queryFn: () =>
      apiGet<PaginatedResult<PatientRow>>('/patients', {
        params: { page, pageSize: 20, search: search || undefined, gender: gender || undefined, sortBy, sortDir },
      }),
  });

  const columns: Array<DataTableColumn<PatientRow>> = [
    { key: 'mrn', header: t('patients.mrn'), sortKey: 'mrn', render: (row) => <span className="font-mono text-xs">{row.mrn}</span> },
    {
      key: 'name',
      header: t('patients.firstName'),
      sortKey: 'firstName',
      render: (row) => (
        <span className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">
            {initials(`${row.firstName} ${row.lastName}`)}
          </span>
          <span className="font-medium text-slate-800">
            {row.firstName} {row.lastName}
          </span>
        </span>
      ),
    },
    { key: 'gender', header: t('patients.gender'), render: (row) => t(`patients.gender.${row.gender}`) },
    {
      key: 'age',
      header: t('patients.age'),
      render: (row) =>
        row.computedAge === null ? '—' : `${formatNumber(row.computedAge)} ${t(`patients.ageUnit.${row.computedAgeUnit}`)}`,
    },
    { key: 'phone', header: t('patients.phone'), render: (row) => row.phone ?? '—' },
    { key: 'lastVisit', header: t('patients.lastVisit'), render: (row) => formatDate(row.lastVisitAt) },
    {
      key: 'status',
      header: t('common.status'),
      render: (row) =>
        row.isActive ? <Badge tone="success">{t('users.active')}</Badge> : <Badge tone="neutral">—</Badge>,
    },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (row) => (
        <Button size="sm" variant="secondary" onClick={() => navigate(`/patients/${row.id}`)}>
          {t('action.view')}
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={t('patients.title')}
        actions={
          can('patients.create') ? (
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => setFormOpen(true)}>
              {t('patients.new')}
            </Button>
          ) : null
        }
      />

      <div className="card mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            defaultValue={search}
            placeholder={t('action.searchPlaceholder')}
            className="ps-9"
            onChange={(event) => updateParam('search', event.target.value)}
          />
        </div>
        <Select value={gender} onChange={(event) => updateParam('gender', event.target.value)} className="max-w-[180px]">
          <option value="">{t('common.all')}</option>
          {GENDERS.map((option) => (
            <option key={option} value={option}>
              {t(`patients.gender.${option}`)}
            </option>
          ))}
        </Select>
      </div>

      <DataTable
        columns={columns}
        rows={data?.items ?? []}
        rowKey={(row) => row.id}
        loading={isLoading}
        error={error ? getErrorMessage(error) : null}
        onRetry={() => refetch()}
        emptyTitle={t('patients.noPatients')}
        emptyAction={<Users className="h-8 w-8" />}
        sortBy={sortBy}
        sortDir={sortDir}
        onSortChange={(key, dir) => {
          const next = new URLSearchParams(params);
          next.set('sortBy', key);
          next.set('sortDir', dir);
          setParams(next, { replace: true });
        }}
        footer={
          data ? (
            <TablePagination
              page={data.page}
              totalPages={data.totalPages}
              total={data.total}
              onPageChange={(nextPage) => updateParam('page', String(nextPage), false)}
            />
          ) : null
        }
      />

      <PatientFormModal open={formOpen} onClose={() => setFormOpen(false)} />
    </div>
  );
}
