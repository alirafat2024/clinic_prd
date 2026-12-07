import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Landmark, Plus, Receipt, Search, Wallet } from 'lucide-react';
import { BILL_STATUSES, CURRENCIES, type PaginatedResult } from '@clinic/shared';
import { DataTable, TablePagination, type DataTableColumn } from '../components/DataTable';
import { PageHeader } from '../components/PageHeader';
import { Badge, Button, Card, EmptyState, Input, Select, StatCard } from '../components/ui';
import { BillFormModal } from '../components/billing/BillFormModal';
import { BillDetailModal } from '../components/billing/BillDetailModal';
import { PaymentModal, type PaymentBillTarget } from '../components/billing/PaymentModal';
import { CancelBillModal, type CancelableBill } from '../components/billing/CancelBillModal';
import {
  NewDrawerModal,
  OpenSessionModal,
  CloseSessionModal,
  type CashDrawerRow,
  type CashDrawerSessionRow,
} from '../components/billing/CashDrawerModals';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiGet, getErrorMessage } from '../lib/api';
import { formatCurrency, formatDate } from '../lib/format';
import { cn } from '../lib/utils';

type TabKey = 'bills' | 'payments' | 'drawers' | 'ledger';

const STATUS_TONES: Record<string, 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info'> = {
  DRAFT: 'neutral',
  UNPAID: 'warning',
  PARTIAL: 'info',
  PAID: 'success',
  CANCELLED: 'danger',
  REFUNDED: 'neutral',
};

interface BillRow {
  id: string;
  invoiceNumber: string;
  status: string;
  currency: string;
  totalAmount: string;
  paidAmount: string;
  balance: string;
  isEmergency: boolean;
  createdAt: string;
  patient: { id: string; mrn: string; firstName: string; lastName: string } | null;
  _count: { items: number; payments: number };
}

interface PaymentRow {
  id: string;
  receiptNumber: string;
  amount: string;
  currency: string;
  method: string;
  paidAt: string;
  patient: { id: string; mrn: string; firstName: string; lastName: string } | null;
  bill: { id: string; invoiceNumber: string; currency: string } | null;
  cashDrawer: { id: string; name: string; currency: string } | null;
}

interface LedgerSummary {
  revenueEarned: Array<{ currency: string; amount: number }>;
  cashCollected: Array<{ currency: string; amount: number }>;
  outstanding: Array<{ currency: string; amount: number }>;
}

function Tabs({
  value,
  onChange,
  tabs,
}: {
  value: TabKey;
  onChange: (key: TabKey) => void;
  tabs: Array<{ key: TabKey; label: string }>;
}) {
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

export default function BillingPage() {
  const { t } = useLanguage();
  const { can } = useAuth();

  const tabs = useMemo<Array<{ key: TabKey; label: string }>>(() => {
    const list: Array<{ key: TabKey; label: string }> = [];
    if (can('billing.view')) list.push({ key: 'bills', label: t('billing.title') });
    if (can('payments.view')) list.push({ key: 'payments', label: t('billing.payments') });
    if (can('cash.view')) list.push({ key: 'drawers', label: t('cash.tab.drawers') });
    if (can('reports.view')) list.push({ key: 'ledger', label: t('cash.tab.ledger') });
    return list;
  }, [can, t]);

  const [tab, setTab] = useState<TabKey>(() => tabs[0]?.key ?? 'bills');

  return (
    <div>
      <PageHeader title={t('nav.billing')} subtitle={t('billing.title')} />
      {tabs.length === 0 ? (
        <EmptyState title={t('error.forbidden')} icon={<Receipt className="h-8 w-8" />} />
      ) : (
        <>
          <Tabs value={tab} onChange={setTab} tabs={tabs} />
          {tab === 'bills' ? <BillsTab /> : null}
          {tab === 'payments' ? <PaymentsTab /> : null}
          {tab === 'drawers' ? <DrawersTab /> : null}
          {tab === 'ledger' ? <LedgerTab /> : null}
        </>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Bills                                                                       */
/* -------------------------------------------------------------------------- */

function BillsTab() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [formOpen, setFormOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [payTarget, setPayTarget] = useState<PaymentBillTarget | null>(null);
  const [cancelTarget, setCancelTarget] = useState<CancelableBill | null>(null);

  const page = Number(params.get('bPage') ?? 1);
  const search = params.get('bSearch') ?? '';
  const status = params.get('bStatus') ?? '';
  const currency = params.get('bCurrency') ?? '';
  const unpaid = params.get('bUnpaid') === 'true';
  const sortBy = params.get('bSortBy') ?? 'createdAt';
  const sortDir = (params.get('bSortDir') ?? 'desc') as 'asc' | 'desc';

  function updateParam(key: string, value: string | null, resetPage = true) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (resetPage) next.set('bPage', '1');
    setParams(next, { replace: true });
  }

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['billing', 'bills', { page, search, status, currency, unpaid, sortBy, sortDir }],
    queryFn: () =>
      apiGet<PaginatedResult<BillRow>>('/billing/bills', {
        params: {
          page,
          pageSize: 20,
          search: search || undefined,
          status: status || undefined,
          currency: currency || undefined,
          unpaidOnly: unpaid || undefined,
          sortBy,
          sortDir,
        },
      }),
  });

  const columns: Array<DataTableColumn<BillRow>> = [
    {
      key: 'invoiceNumber',
      header: t('billing.invoiceNumber'),
      render: (row) => (
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs">{row.invoiceNumber}</span>
          {row.isEmergency ? <Badge tone="danger">{t('billing.isEmergency')}</Badge> : null}
        </div>
      ),
    },
    {
      key: 'patient',
      header: t('billing.patient'),
      render: (row) => (row.patient ? `${row.patient.firstName} ${row.patient.lastName}` : '—'),
    },
    { key: 'currency', header: t('billing.currency'), render: (row) => <Badge tone="neutral">{row.currency}</Badge> },
    {
      key: 'total',
      header: t('billing.total'),
      sortKey: 'totalAmount',
      render: (row) => <span className="font-medium text-slate-800">{formatCurrency(row.totalAmount, row.currency)}</span>,
    },
    { key: 'paid', header: t('billing.paidAmount'), render: (row) => formatCurrency(row.paidAmount, row.currency) },
    {
      key: 'balance',
      header: t('billing.balance'),
      sortKey: 'balance',
      render: (row) => (
        <span className={cn(Number(row.balance) > 0 ? 'font-medium text-danger-700' : 'text-slate-500')}>
          {formatCurrency(row.balance, row.currency)}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('common.status'),
      render: (row) => <Badge tone={STATUS_TONES[row.status] ?? 'neutral'}>{t(`billing.status.${row.status}`)}</Badge>,
    },
    { key: 'createdAt', header: t('common.date'), sortKey: 'createdAt', render: (row) => formatDate(row.createdAt) },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => setDetailId(row.id)}>
            {t('action.view')}
          </Button>
          {can('payments.create') && Number(row.balance) > 0 && row.status !== 'CANCELLED' ? (
            <Button
              size="sm"
              onClick={() =>
                setPayTarget({
                  id: row.id,
                  invoiceNumber: row.invoiceNumber,
                  currency: row.currency,
                  totalAmount: row.totalAmount,
                  paidAmount: row.paidAmount,
                  balance: row.balance,
                })
              }
            >
              {t('action.pay')}
            </Button>
          ) : null}
          {can('billing.cancel') && row.status !== 'CANCELLED' && Number(row.paidAmount) === 0 ? (
            <Button
              size="sm"
              variant="danger"
              onClick={() => setCancelTarget({ id: row.id, invoiceNumber: row.invoiceNumber })}
            >
              {t('action.cancel')}
            </Button>
          ) : null}
        </div>
      ),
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
        <Select value={status} onChange={(event) => updateParam('bStatus', event.target.value)} className="max-w-[180px]">
          <option value="">{t('common.all')}</option>
          {BILL_STATUSES.map((value) => (
            <option key={value} value={value}>
              {t(`billing.status.${value}`)}
            </option>
          ))}
        </Select>
        <Select value={currency} onChange={(event) => updateParam('bCurrency', event.target.value)} className="max-w-[140px]">
          <option value="">{t('common.all')}</option>
          {CURRENCIES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-slate-300"
            checked={unpaid}
            onChange={(event) => updateParam('bUnpaid', event.target.checked ? 'true' : null)}
          />
          {t('billing.unpaidOnly')}
        </label>
        <div className="flex-1" />
        {can('billing.create') ? (
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setFormOpen(true)}>
            {t('billing.new')}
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
        emptyTitle={t('billing.noBills')}
        emptyAction={<Receipt className="h-8 w-8" />}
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

      <BillFormModal open={formOpen} onClose={() => setFormOpen(false)} onCreated={(billId) => setDetailId(billId)} />
      <BillDetailModal
        open={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        billId={detailId}
        onRecordPayment={(bill) => {
          setDetailId(null);
          setPayTarget({
            id: bill.id,
            invoiceNumber: bill.invoiceNumber,
            currency: bill.currency,
            totalAmount: bill.totalAmount,
            paidAmount: bill.paidAmount,
            balance: bill.balance,
          });
        }}
        onCancel={(bill) => {
          setDetailId(null);
          setCancelTarget({ id: bill.id, invoiceNumber: bill.invoiceNumber });
        }}
      />
      <PaymentModal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        bill={payTarget}
      />
      <CancelBillModal open={Boolean(cancelTarget)} onClose={() => setCancelTarget(null)} bill={cancelTarget} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Payments                                                                    */
/* -------------------------------------------------------------------------- */

function PaymentsTab() {
  const { t } = useLanguage();
  const [params, setParams] = useSearchParams();

  const page = Number(params.get('pPage') ?? 1);
  const currency = params.get('pCurrency') ?? '';
  const from = params.get('pFrom') ?? '';
  const to = params.get('pTo') ?? '';

  function updateParam(key: string, value: string | null, resetPage = true) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (resetPage) next.set('pPage', '1');
    setParams(next, { replace: true });
  }

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['billing', 'payments', { page, currency, from, to }],
    queryFn: () =>
      apiGet<PaginatedResult<PaymentRow>>('/billing/payments', {
        params: { page, pageSize: 20, currency: currency || undefined, from: from || undefined, to: to || undefined },
      }),
  });

  const columns: Array<DataTableColumn<PaymentRow>> = [
    { key: 'receiptNumber', header: t('billing.receiptNumber'), render: (row) => <span className="font-mono text-xs">{row.receiptNumber}</span> },
    {
      key: 'patient',
      header: t('billing.patient'),
      render: (row) => (row.patient ? `${row.patient.firstName} ${row.patient.lastName}` : '—'),
    },
    {
      key: 'bill',
      header: t('billing.invoiceNumber'),
      render: (row) => <span className="font-mono text-xs">{row.bill?.invoiceNumber ?? '—'}</span>,
    },
    {
      key: 'amount',
      header: t('billing.amount'),
      render: (row) => <span className="font-medium text-success-700">{formatCurrency(row.amount, row.currency)}</span>,
    },
    { key: 'method', header: t('billing.paymentMethod'), render: (row) => t(`billing.method.${row.method}`) },
    { key: 'cashDrawer', header: t('billing.cashDrawer'), render: (row) => row.cashDrawer?.name ?? '—' },
    { key: 'paidAt', header: t('billing.paidAt'), render: (row) => formatDate(row.paidAt) },
  ];

  return (
    <div>
      <div className="card mb-4 flex flex-wrap items-center gap-3 p-3">
        <Select value={currency} onChange={(event) => updateParam('pCurrency', event.target.value)} className="max-w-[150px]">
          <option value="">{t('common.all')}</option>
          {CURRENCIES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          {t('cash.fromDate')}
          <Input type="date" defaultValue={toDateValue(from)} onChange={(event) => updateParam('pFrom', event.target.value)} className="max-w-[160px]" />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          {t('cash.toDate')}
          <Input type="date" defaultValue={toDateValue(to)} onChange={(event) => updateParam('pTo', event.target.value)} className="max-w-[160px]" />
        </label>
      </div>

      <DataTable
        columns={columns}
        rows={data?.items ?? []}
        rowKey={(row) => row.id}
        loading={isLoading}
        error={error ? getErrorMessage(error) : null}
        onRetry={() => refetch()}
        emptyTitle={t('billing.noPayments')}
        footer={
          data ? (
            <TablePagination
              page={data.page}
              totalPages={data.totalPages}
              total={data.total}
              onPageChange={(nextPage) => updateParam('pPage', String(nextPage), false)}
            />
          ) : null
        }
      />
    </div>
  );
}

function toDateValue(value: string): string {
  return value ? value.slice(0, 10) : '';
}

/* -------------------------------------------------------------------------- */
/* Cash drawers                                                                */
/* -------------------------------------------------------------------------- */

function DrawersTab() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const [newDrawerOpen, setNewDrawerOpen] = useState(false);
  const [openingDrawer, setOpeningDrawer] = useState<CashDrawerRow | null>(null);
  const [closing, setClosing] = useState<{ drawer: CashDrawerRow; session: CashDrawerSessionRow } | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['billing', 'cash-drawers'],
    queryFn: () => apiGet<CashDrawerRow[]>('/billing/cash-drawers'),
  });

  const drawers = data ?? [];

  return (
    <div>
      <div className="mb-4 flex items-center justify-end">
        {can('cash.create') ? (
          <Button icon={<Wallet className="h-4 w-4" />} onClick={() => setNewDrawerOpen(true)}>
            {t('cash.newDrawer')}
          </Button>
        ) : null}
      </div>

      {isLoading ? (
        <div className="card p-8 text-center text-sm text-slate-500">{t('common.loading')}</div>
      ) : error ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-danger-700">{getErrorMessage(error)}</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => refetch()}>
            {t('action.retry')}
          </Button>
        </Card>
      ) : drawers.length === 0 ? (
        <Card>
          <EmptyState title={t('cash.noDrawers')} icon={<Wallet className="h-8 w-8" />} />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {drawers.map((drawer) => {
            const openSession = drawer.sessions.find((session) => !session.closedAt) ?? null;
            return (
              <Card key={drawer.id}>
                <div className="flex items-start justify-between gap-3 border-b border-surface-border p-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-800">{drawer.name}</h3>
                      <Badge tone="neutral">{drawer.currency}</Badge>
                      {drawer.isActive ? <Badge tone="success">{t('cash.active')}</Badge> : <Badge tone="danger">{t('cash.inactive')}</Badge>}
                    </div>
                    <p className="mt-1 text-sm text-slate-500">{t('cash.openingBalance')}: {formatCurrency(drawer.openingBalance, drawer.currency)}</p>
                  </div>
                  <div className="text-end">
                    <p className="text-xs text-slate-400">{t('cash.currentBalance')}</p>
                    <p className="text-lg font-bold text-slate-800">{formatCurrency(drawer.currentBalance, drawer.currency)}</p>
                  </div>
                </div>

                <div className="border-b border-surface-border p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-slate-700">{t('cash.sessions')}</h4>
                    {openSession && can('cash.edit') ? (
                      <Button size="sm" variant="secondary" onClick={() => setClosing({ drawer, session: openSession })}>
                        {t('action.close2')}
                      </Button>
                    ) : !openSession && can('cash.create') ? (
                      <Button size="sm" onClick={() => setOpeningDrawer(drawer)}>
                        {t('cash.openSession')}
                      </Button>
                    ) : null}
                  </div>

                  {drawer.sessions.length === 0 ? (
                    <p className="text-sm text-slate-500">{t('cash.noSessions')}</p>
                  ) : (
                    <div className="space-y-2">
                      {drawer.sessions.slice(0, 5).map((session) => (
                        <div key={session.id} className="flex items-center justify-between rounded-lg bg-surface-muted/50 px-3 py-2 text-sm">
                          <div>
                            <p className="text-slate-700">{formatDate(session.openedAt)}</p>
                            <p className="text-xs text-slate-400">
                              {session.openedBy?.fullName ?? '—'}
                              {session.closedBy ? ` → ${session.closedBy.fullName}` : ''}
                            </p>
                          </div>
                          <div className="text-end">
                            {session.closedAt ? (
                              <Badge tone="neutral">{t('cash.sessionClosed')}</Badge>
                            ) : (
                              <Badge tone="warning">{t('cash.sessionOpen')}</Badge>
                            )}
                            {session.closedAt ? (
                              <p
                                className={cn(
                                  'mt-1 text-xs',
                                  Number(session.difference) === 0 ? 'text-slate-400' : 'text-danger-700',
                                )}
                              >
                                {t('cash.difference')}: {formatCurrency(session.difference ?? 0, drawer.currency)}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <NewDrawerModal open={newDrawerOpen} onClose={() => setNewDrawerOpen(false)} />
      <OpenSessionModal open={Boolean(openingDrawer)} onClose={() => setOpeningDrawer(null)} drawer={openingDrawer} />
      <CloseSessionModal
        open={Boolean(closing)}
        onClose={() => setClosing(null)}
        drawer={closing?.drawer ?? null}
        session={closing?.session ?? null}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Ledger                                                                      */
/* -------------------------------------------------------------------------- */

function LedgerTab() {
  const { t } = useLanguage();
  const [params, setParams] = useSearchParams();

  const from = params.get('lFrom') ?? '';
  const to = params.get('lTo') ?? '';

  function updateParam(key: string, value: string | null) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['billing', 'ledger', { from, to }],
    queryFn: () =>
      apiGet<LedgerSummary>('/billing/ledger', { params: { from: from || undefined, to: to || undefined } }),
  });

  const groups = [
    { key: 'revenueEarned', label: t('cash.revenueEarned'), icon: <Receipt className="h-5 w-5" />, tone: 'brand' as const },
    { key: 'cashCollected', label: t('cash.cashCollected'), icon: <Wallet className="h-5 w-5" />, tone: 'success' as const },
    { key: 'outstanding', label: t('cash.outstanding'), icon: <Landmark className="h-5 w-5" />, tone: 'warning' as const },
  ];

  return (
    <div>
      <div className="card mb-4 flex flex-wrap items-center gap-3 p-3">
        <label className="flex items-center gap-2 text-sm text-slate-600">
          {t('cash.fromDate')}
          <Input type="date" defaultValue={toDateValue(from)} onChange={(event) => updateParam('lFrom', event.target.value)} className="max-w-[170px]" />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          {t('cash.toDate')}
          <Input type="date" defaultValue={toDateValue(to)} onChange={(event) => updateParam('lTo', event.target.value)} className="max-w-[170px]" />
        </label>
        <div className="flex-1" />
        <Button variant="secondary" onClick={() => refetch()}>
          {t('action.refresh')}
        </Button>
      </div>

      {isLoading ? (
        <div className="card p-8 text-center text-sm text-slate-500">{t('common.loading')}</div>
      ) : error ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-danger-700">{getErrorMessage(error)}</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => refetch()}>
            {t('action.retry')}
          </Button>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((group) => {
            const rows = data?.[group.key as keyof LedgerSummary] ?? [];
            return (
              <StatCard
                key={group.key}
                label={group.label}
                tone={group.tone}
                icon={group.icon}
                value={
                  rows.length === 0 ? (
                    <span className="text-base font-medium text-slate-400">{t('common.empty')}</span>
                  ) : (
                    <span className="flex flex-col gap-0.5">
                      {rows.map((row) => (
                        <span key={row.currency} className="text-lg">
                          {formatCurrency(row.amount, row.currency)}
                        </span>
                      ))}
                    </span>
                  )
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
