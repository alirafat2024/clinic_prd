import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { PackagePlus, Pill, Plus, Search, SlidersHorizontal } from 'lucide-react';
import type { PaginatedResult } from '@clinic/shared';
import { DataTable, TablePagination, type DataTableColumn } from '../components/DataTable';
import { PageHeader } from '../components/PageHeader';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select } from '../components/ui';
import { BatchFormModal } from '../components/pharmacy/BatchFormModal';
import { DispenseModal, type DispensablePrescription } from '../components/pharmacy/DispenseModal';
import { MedicineFormModal, type MedicineFormTarget } from '../components/pharmacy/MedicineFormModal';
import { StockAdjustModal, type AdjustableBatch } from '../components/pharmacy/StockAdjustModal';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { apiGet, apiPost, getErrorMessage } from '../lib/api';
import { formatCurrency, formatDate, formatNumber } from '../lib/format';
import { cn } from '../lib/utils';

type TabKey = 'medicines' | 'inventory' | 'dispense';

interface CategoryRow {
  id: string;
  name: string;
  _count: { medicines: number };
}

interface MedicineRow extends MedicineFormTarget {
  category: { id: string; name: string } | null;
  stock: number;
}

interface BatchRow {
  id: string;
  batchNumber: string;
  quantity: number;
  purchasePrice: string;
  salePrice: string | null;
  expirationDate: string | null;
  medicine: { id: string; code: string; genericName: string; brandName: string | null; saleUnit: string } | null;
  supplier: { id: string; name: string } | null;
}

interface MovementRow {
  id: string;
  type: string;
  quantity: number;
  balanceAfter: number | null;
  reference: string | null;
  createdAt: string;
  medicine: { id: string; code: string; genericName: string; brandName: string | null } | null;
}

interface PrescriptionRow {
  id: string;
  prescriptionNumber: string;
  status: string;
  createdAt: string;
  patient: { id: string; mrn: string; firstName: string; lastName: string } | null;
  doctor: { id: string; fullName: string } | null;
  _count: { items: number };
}

function Tabs({ value, onChange, tabs }: { value: TabKey; onChange: (key: TabKey) => void; tabs: Array<{ key: TabKey; label: string }> }) {
  return (
    <div className="mb-4 flex flex-wrap gap-1 rounded-xl border border-surface-border bg-white p-1">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          onClick={() => onChange(tab.key)}
          className={cn(
            'rounded-lg px-4 py-2 text-sm font-medium transition',
            value === tab.key ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-surface-muted',
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export default function PharmacyPage() {
  const { t } = useLanguage();
  const [tab, setTab] = useState<TabKey>('medicines');

  return (
    <div>
      <PageHeader title={t('nav.pharmacy')} subtitle={t('medicines.title')} />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'medicines', label: t('medicines.title') },
          { key: 'inventory', label: t('inventory.tab.batches') },
          { key: 'dispense', label: t('inventory.tab.dispense') },
        ]}
      />

      {tab === 'medicines' ? <MedicinesTab /> : null}
      {tab === 'inventory' ? <InventoryTab /> : null}
      {tab === 'dispense' ? <DispenseTab /> : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Medicines                                                                   */
/* -------------------------------------------------------------------------- */

function MedicinesTab() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MedicineFormTarget | null>(null);
  const [categoriesOpen, setCategoriesOpen] = useState(false);

  const page = Number(params.get('mPage') ?? 1);
  const search = params.get('mSearch') ?? '';
  const categoryId = params.get('mCategory') ?? '';
  const lowStock = params.get('mLow') === 'true';
  const sortBy = params.get('mSortBy') ?? 'genericName';
  const sortDir = (params.get('mSortDir') ?? 'asc') as 'asc' | 'desc';

  function updateParam(key: string, value: string | null, resetPage = true) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (resetPage) next.set('mPage', '1');
    setParams(next, { replace: true });
  }

  const { data: categories } = useQuery({
    queryKey: ['pharmacy', 'categories'],
    staleTime: 5 * 60_000,
    queryFn: () => apiGet<CategoryRow[]>('/pharmacy/categories'),
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['pharmacy', 'medicines', { page, search, categoryId, lowStock, sortBy, sortDir }],
    queryFn: () =>
      apiGet<PaginatedResult<MedicineRow>>('/pharmacy/medicines', {
        params: {
          page,
          pageSize: 20,
          search: search || undefined,
          categoryId: categoryId || undefined,
          lowStock: lowStock || undefined,
          sortBy,
          sortDir,
        },
      }),
  });

  const columns: Array<DataTableColumn<MedicineRow>> = [
    {
      key: 'name',
      header: t('medicines.genericName'),
      sortKey: 'genericName',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-800">{row.genericName}</p>
          <p className="text-xs text-slate-400">
            {row.code}
            {row.brandName ? ` · ${row.brandName}` : ''}
          </p>
        </div>
      ),
    },
    { key: 'category', header: t('medicines.category'), render: (row) => row.category?.name ?? '—' },
    { key: 'form', header: t('medicines.form'), render: (row) => t(`medicines.form.${row.form}`) },
    {
      key: 'stock',
      header: t('medicines.stock'),
      render: (row) => (
        <span className="flex items-center gap-2">
          <span className="font-medium">{formatNumber(row.stock)}</span>
          {row.stock <= row.minStockLevel ? <Badge tone="danger">{t('medicines.low')}</Badge> : null}
        </span>
      ),
    },
    { key: 'purchasePrice', header: t('medicines.purchasePrice'), render: (row) => formatCurrency(row.purchasePrice, 'AFN') },
    { key: 'salePrice', header: t('medicines.salePrice'), render: (row) => formatCurrency(row.salePrice, 'AFN') },
    {
      key: 'isActive',
      header: t('common.status'),
      render: (row) => (row.isActive ? <Badge tone="success">{t('medicines.isActive')}</Badge> : <Badge tone="neutral">—</Badge>),
    },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (row) =>
        can('medicines.edit') ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setEditing(row);
              setFormOpen(true);
            }}
          >
            {t('action.edit')}
          </Button>
        ) : null,
    },
  ];

  return (
    <div>
      <div className="card mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            defaultValue={search}
            placeholder={t('action.searchPlaceholder')}
            className="ps-9"
            onChange={(event) => updateParam('mSearch', event.target.value)}
          />
        </div>
        <Select value={categoryId} onChange={(event) => updateParam('mCategory', event.target.value)} className="max-w-[200px]">
          <option value="">{t('common.all')}</option>
          {categories?.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-slate-300"
            checked={lowStock}
            onChange={(event) => updateParam('mLow', event.target.checked ? 'true' : null)}
          />
          {t('medicines.lowStockOnly')}
        </label>
        <div className="flex-1" />
        {can('medicines.create') ? (
          <Button
            variant="secondary"
            icon={<SlidersHorizontal className="h-4 w-4" />}
            onClick={() => setCategoriesOpen(true)}
          >
            {t('medicines.categories')}
          </Button>
        ) : null}
        {can('medicines.create') ? (
          <Button
            icon={<Plus className="h-4 w-4" />}
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            {t('medicines.new')}
          </Button>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        rows={data?.items ?? []}
        rowKey={(row) => row.id}
        loading={isLoading}
        error={error ? getErrorMessage(error) : null}
        onRetry={() => refetch()}
        emptyTitle={t('medicines.noMedicines')}
        emptyAction={<Pill className="h-8 w-8" />}
        sortBy={sortBy}
        sortDir={sortDir}
        onSortChange={(key, dir) => {
          const next = new URLSearchParams(params);
          next.set('mSortBy', key);
          next.set('mSortDir', dir);
          setParams(next, { replace: true });
        }}
        footer={
          data ? (
            <TablePagination
              page={data.page}
              totalPages={data.totalPages}
              total={data.total}
              onPageChange={(nextPage) => updateParam('mPage', String(nextPage), false)}
            />
          ) : null
        }
      />

      <MedicineFormModal open={formOpen} onClose={() => setFormOpen(false)} medicine={editing} />
      <CategoriesModal open={categoriesOpen} onClose={() => setCategoriesOpen(false)} categories={categories ?? []} />
    </div>
  );
}

function CategoriesModal({
  open,
  onClose,
  categories,
}: {
  open: boolean;
  onClose: () => void;
  categories: CategoryRow[];
}) {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');

  const mutation = useMutation({
    mutationFn: () => apiPost('/pharmacy/categories', { name }),
    onSuccess: () => {
      toast.success(t('medicines.categoryCreated'));
      queryClient.invalidateQueries({ queryKey: ['pharmacy', 'categories'] });
      setName('');
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  return (
    <Modal open={open} onClose={onClose} title={t('medicines.categories')} size="sm">
      <div className="space-y-4">
        <div className="flex items-end gap-2">
          <Field label={t('medicines.categoryName')} htmlFor="category-name" className="flex-1">
            <Input id="category-name" value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Button onClick={() => mutation.mutate()} loading={mutation.isPending} disabled={name.trim().length === 0}>
            {t('action.create')}
          </Button>
        </div>
        <div className="divide-y divide-surface-border rounded-lg border border-surface-border">
          {categories.length === 0 ? (
            <p className="p-3 text-sm text-slate-500">{t('common.noResults')}</p>
          ) : (
            categories.map((category) => (
              <div key={category.id} className="flex items-center justify-between px-3 py-2 text-sm">
                <span className="text-slate-700">{category.name}</span>
                <span className="text-xs text-slate-400">{formatNumber(category._count.medicines)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* Inventory                                                                   */
/* -------------------------------------------------------------------------- */

function InventoryTab() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [batchOpen, setBatchOpen] = useState(false);
  const [adjusting, setAdjusting] = useState<AdjustableBatch | null>(null);

  const page = Number(params.get('bPage') ?? 1);
  const search = params.get('bSearch') ?? '';
  const hasStock = params.get('bStock') === 'true';
  const expiringSoon = params.get('bExpiring') === 'true';
  const sortBy = params.get('bSortBy') ?? 'expirationDate';
  const sortDir = (params.get('bSortDir') ?? 'asc') as 'asc' | 'desc';

  function updateParam(key: string, value: string | null, resetPage = true) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (resetPage) next.set('bPage', '1');
    setParams(next, { replace: true });
  }

  const expiringBefore = expiringSoon
    ? new Date(Date.now() + 30 * 24 * 60 * 60_000).toISOString().slice(0, 10)
    : undefined;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['pharmacy', 'batches', { page, search, hasStock, expiringBefore, sortBy, sortDir }],
    queryFn: () =>
      apiGet<PaginatedResult<BatchRow>>('/pharmacy/batches', {
        params: { page, pageSize: 20, search: search || undefined, hasStock: hasStock || undefined, expiringBefore, sortBy, sortDir },
      }),
  });

  const { data: movements } = useQuery({
    queryKey: ['pharmacy', 'movements'],
    queryFn: () => apiGet<PaginatedResult<MovementRow>>('/pharmacy/movements', { params: { page: 1, pageSize: 10 } }),
  });

  const columns: Array<DataTableColumn<BatchRow>> = [
    {
      key: 'medicine',
      header: t('dashboard.medicine'),
      render: (row) => (
        <div>
          <p className="font-medium text-slate-800">{row.medicine?.genericName ?? '—'}</p>
          <p className="text-xs text-slate-400">{row.medicine?.code ?? ''}</p>
        </div>
      ),
    },
    { key: 'batchNumber', header: t('inventory.batchNumber'), render: (row) => <span className="font-mono text-xs">{row.batchNumber}</span> },
    {
      key: 'quantity',
      header: t('inventory.quantity'),
      sortKey: 'quantity',
      render: (row) => (row.quantity > 0 ? formatNumber(row.quantity) : <Badge tone="danger">0</Badge>),
    },
    { key: 'cost', header: t('medicines.purchasePrice'), render: (row) => formatCurrency(row.purchasePrice, 'AFN') },
    { key: 'expiry', header: t('inventory.expirationDate'), sortKey: 'expirationDate', render: (row) => formatDate(row.expirationDate) },
    { key: 'supplier', header: t('inventory.supplier'), render: (row) => row.supplier?.name ?? '—' },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (row) =>
        can('inventory.adjust') ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setAdjusting({ id: row.id, batchNumber: row.batchNumber, quantity: row.quantity, medicine: row.medicine })}
          >
            {t('action.adjust')}
          </Button>
        ) : null,
    },
  ];

  return (
    <div>
      <div className="card mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            defaultValue={search}
            placeholder={t('action.searchPlaceholder')}
            className="ps-9"
            onChange={(event) => updateParam('bSearch', event.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-slate-300"
            checked={hasStock}
            onChange={(event) => updateParam('bStock', event.target.checked ? 'true' : null)}
          />
          {t('inventory.hasStockOnly')}
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-slate-300"
            checked={expiringSoon}
            onChange={(event) => updateParam('bExpiring', event.target.checked ? 'true' : null)}
          />
          {t('inventory.expiringSoon')}
        </label>
        <div className="flex-1" />
        {can('inventory.create') ? (
          <Button icon={<PackagePlus className="h-4 w-4" />} onClick={() => setBatchOpen(true)}>
            {t('inventory.receiveBatch')}
          </Button>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        rows={data?.items ?? []}
        rowKey={(row) => row.id}
        loading={isLoading}
        error={error ? getErrorMessage(error) : null}
        onRetry={() => refetch()}
        emptyTitle={t('inventory.noBatches')}
        sortBy={sortBy}
        sortDir={sortDir}
        onSortChange={(key, dir) => {
          const next = new URLSearchParams(params);
          next.set('bSortBy', key);
          next.set('bSortDir', dir);
          setParams(next, { replace: true });
        }}
        footer={
          data ? (
            <TablePagination
              page={data.page}
              totalPages={data.totalPages}
              total={data.total}
              onPageChange={(nextPage) => updateParam('bPage', String(nextPage), false)}
            />
          ) : null
        }
      />

      <Card className="mt-5">
        <div className="border-b border-surface-border p-4">
          <h3 className="text-base font-semibold text-slate-800">{t('inventory.tab.movements')}</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-surface-border bg-surface-muted/60 text-slate-500">
                <th className="px-4 py-2 text-start font-medium">{t('dashboard.medicine')}</th>
                <th className="px-4 py-2 text-start font-medium">{t('inventory.type')}</th>
                <th className="px-4 py-2 text-start font-medium">{t('inventory.quantity')}</th>
                <th className="px-4 py-2 text-start font-medium">{t('inventory.balanceAfter')}</th>
                <th className="px-4 py-2 text-start font-medium">{t('inventory.reference')}</th>
                <th className="px-4 py-2 text-start font-medium">{t('common.date')}</th>
              </tr>
            </thead>
            <tbody>
              {(movements?.items ?? []).map((movement) => (
                <tr key={movement.id} className="border-b border-surface-border last:border-0">
                  <td className="px-4 py-2 text-slate-700">{movement.medicine?.genericName ?? '—'}</td>
                  <td className="px-4 py-2">{t(`inventory.type.${movement.type}`)}</td>
                  <td className={cn('px-4 py-2 font-medium', movement.quantity < 0 ? 'text-danger-700' : 'text-success-700')}>
                    {movement.quantity > 0 ? `+${movement.quantity}` : movement.quantity}
                  </td>
                  <td className="px-4 py-2 text-slate-600">{movement.balanceAfter ?? '—'}</td>
                  <td className="px-4 py-2 text-xs text-slate-400">{movement.reference ?? '—'}</td>
                  <td className="px-4 py-2 text-slate-500">{formatDate(movement.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {(movements?.items.length ?? 0) === 0 ? <EmptyState title={t('inventory.noMovements')} /> : null}
      </Card>

      <BatchFormModal open={batchOpen} onClose={() => setBatchOpen(false)} />
      <StockAdjustModal open={Boolean(adjusting)} onClose={() => setAdjusting(null)} batch={adjusting} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Dispensing                                                                  */
/* -------------------------------------------------------------------------- */

function DispenseTab() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const [status, setStatus] = useState('PENDING');
  const [selected, setSelected] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['pharmacy', 'prescriptions', status],
    queryFn: () =>
      apiGet<PaginatedResult<PrescriptionRow>>('/prescriptions', {
        params: { status, page: 1, pageSize: 50 },
      }),
  });

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['prescriptions', selected],
    enabled: Boolean(selected),
    queryFn: () => apiGet<DispensablePrescription>(`/prescriptions/${selected}`),
  });

  const columns: Array<DataTableColumn<PrescriptionRow>> = [
    { key: 'number', header: t('dispense.prescription'), render: (row) => <span className="font-mono text-xs">{row.prescriptionNumber}</span> },
    {
      key: 'patient',
      header: t('billing.patient'),
      render: (row) => (row.patient ? `${row.patient.firstName} ${row.patient.lastName}` : '—'),
    },
    { key: 'doctor', header: t('appointments.doctor'), render: (row) => row.doctor?.fullName ?? '—' },
    { key: 'items', header: t('billing.items'), render: (row) => formatNumber(row._count.items) },
    { key: 'createdAt', header: t('common.date'), render: (row) => formatDate(row.createdAt) },
    {
      key: 'status',
      header: t('common.status'),
      render: (row) => <Badge tone={row.status === 'PENDING' ? 'warning' : 'brand'}>{t(`dispense.status.${row.status}`)}</Badge>,
    },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (row) =>
        can('prescriptions.dispense') ? (
          <Button size="sm" onClick={() => setSelected(row.id)}>
            {t('action.dispense')}
          </Button>
        ) : null,
    },
  ];

  return (
    <div>
      <div className="card mb-4 flex flex-wrap items-center gap-3 p-3">
        <Select value={status} onChange={(event) => setStatus(event.target.value)} className="max-w-[220px]">
          <option value="PENDING">{t('dispense.status.PENDING')}</option>
          <option value="PARTIALLY_DISPENSED">{t('dispense.status.PARTIALLY_DISPENSED')}</option>
          <option value="DISPENSED">{t('dispense.status.DISPENSED')}</option>
        </Select>
      </div>

      <DataTable
        columns={columns}
        rows={data?.items ?? []}
        rowKey={(row) => row.id}
        loading={isLoading}
        error={error ? getErrorMessage(error) : null}
        onRetry={() => refetch()}
        emptyTitle={t('dispense.noPending')}
      />

      <DispenseModal
        open={Boolean(selected) && !detailLoading}
        onClose={() => setSelected(null)}
        prescription={detail ?? null}
      />
    </div>
  );
}
