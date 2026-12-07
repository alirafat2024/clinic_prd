import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import type { PaginatedResult } from '@clinic/shared';
import { DataTable, type DataTableColumn } from '../components/DataTable';
import { PageHeader } from '../components/PageHeader';
import { Badge, Button, Field, Input, Modal, Select, Textarea, type BadgeTone } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { apiGet, apiPatch, apiPost, getErrorMessage } from '../lib/api';
import { formatCurrency, formatDateTime } from '../lib/format';

interface LabItem {
  id: string;
  status: string;
  labTest: { id: string; name: string; unit: string | null; referenceRange: string | null } | null;
  sampleNumber: string | null;
  resultValue: string | null;
  resultUnit: string | null;
  resultNotes: string | null;
  referenceRange: string | null;
  isAbnormal: boolean;
  rejectionReason: string | null;
}

interface LabRequest {
  id: string;
  requestNumber: string;
  status: string;
  priority: string;
  createdAt: string;
  patient: { id: string; mrn: string; firstName: string; lastName: string } | null;
  doctor: { id: string; fullName: string } | null;
  items: LabItem[];
}

interface LabTest {
  id: string;
  code: string;
  name: string;
  category: string | null;
  price: string;
  unit: string | null;
  referenceRange: string | null;
  specimenType: string | null;
  turnaroundHours: number | null;
  isActive: boolean;
}

interface LabTestForm {
  code: string;
  name: string;
  category: string;
  price: string;
  unit: string;
  referenceRange: string;
  specimenType: string;
  turnaroundHours: string;
  isActive: boolean;
}

const EMPTY_TEST: LabTestForm = {
  code: '',
  name: '',
  category: '',
  price: '',
  unit: '',
  referenceRange: '',
  specimenType: '',
  turnaroundHours: '',
  isActive: true,
};

const priorityTones: Record<string, BadgeTone> = { ROUTINE: 'neutral', URGENT: 'warning', STAT: 'danger' };

export default function LaboratoryPage() {
  const { can } = useAuth();
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [selectedItem, setSelectedItem] = useState<LabItem | null>(null);
  const [action, setAction] = useState<'collect' | 'result' | 'reject'>('collect');
  const [sampleNumber, setSampleNumber] = useState('');
  const [resultValue, setResultValue] = useState('');
  const [resultUnit, setResultUnit] = useState('');
  const [resultNotes, setResultNotes] = useState('');
  const [isAbnormal, setIsAbnormal] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [editingTestId, setEditingTestId] = useState<string | null>(null);
  const [testForm, setTestForm] = useState<LabTestForm>({ ...EMPTY_TEST });

  const requests = useQuery({
    queryKey: ['laboratory', 'requests'],
    queryFn: () => apiGet<PaginatedResult<LabRequest>>('/laboratory/requests', { params: { page: 1, pageSize: 50 } }),
    refetchInterval: 30_000,
  });
  const tests = useQuery({
    queryKey: ['laboratory', 'tests', 'catalog'],
    queryFn: () => apiGet<PaginatedResult<LabTest>>('/laboratory/tests', { params: { page: 1, pageSize: 100 } }),
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['laboratory', 'requests'] });
    queryClient.invalidateQueries({ queryKey: ['laboratory', 'tests'] });
  };
  const collect = useMutation({
    mutationFn: (itemId: string) => apiPost(`/laboratory/items/collect`, { itemIds: [itemId], sampleNumber: sampleNumber || undefined }),
    onSuccess: () => {
      toast.success(t('laboratory.toast.sampleCollected'));
      refresh();
      closeItemModal();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const start = useMutation({
    mutationFn: (itemId: string) => apiPost(`/laboratory/items/${itemId}/start`, {}),
    onSuccess: () => { toast.success(t('laboratory.toast.testStarted')); refresh(); },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const result = useMutation({
    mutationFn: (itemId: string) => apiPost(`/laboratory/items/${itemId}/result`, {
      resultValue,
      resultUnit: resultUnit || undefined,
      resultNotes: resultNotes || undefined,
      isAbnormal,
    }),
    onSuccess: () => {
      toast.success(t('laboratory.toast.resultSaved'));
      refresh();
      closeItemModal();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const reject = useMutation({
    mutationFn: (itemId: string) => apiPost(`/laboratory/items/${itemId}/reject`, { reason: rejectionReason }),
    onSuccess: () => {
      toast.success(t('laboratory.toast.sampleRejected'));
      refresh();
      closeItemModal();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const approve = useMutation({
    mutationFn: (itemId: string) => apiPost(`/laboratory/items/${itemId}/approve`, {}),
    onSuccess: () => { toast.success(t('laboratory.toast.resultApproved')); refresh(); },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const saveTest = useMutation({
    mutationFn: () => {
      const payload = {
        ...testForm,
        category: testForm.category || undefined,
        price: Number(testForm.price),
        unit: testForm.unit || undefined,
        referenceRange: testForm.referenceRange || undefined,
        specimenType: testForm.specimenType || undefined,
        turnaroundHours: testForm.turnaroundHours ? Number(testForm.turnaroundHours) : undefined,
      };
      return editingTestId
        ? apiPatch(`/laboratory/tests/${editingTestId}`, payload)
        : apiPost('/laboratory/tests', payload);
    },
    onSuccess: () => {
      toast.success(t(editingTestId ? 'laboratory.toast.testUpdated' : 'laboratory.toast.testAdded'));
      setCatalogOpen(false);
      setEditingTestId(null);
      setTestForm({ ...EMPTY_TEST });
      refresh();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  function closeItemModal() {
    setSelectedItem(null);
    setSampleNumber('');
    setResultValue('');
    setResultUnit('');
    setResultNotes('');
    setIsAbnormal(false);
    setRejectionReason('');
  }
  function openItemModal(item: LabItem, nextAction: 'collect' | 'result' | 'reject') {
    setSelectedItem(item);
    setAction(nextAction);
    setSampleNumber('');
    setResultValue(item.resultValue ?? '');
    setResultUnit(item.resultUnit ?? item.labTest?.unit ?? '');
    setResultNotes(item.resultNotes ?? '');
    setIsAbnormal(item.isAbnormal);
    setRejectionReason('');
  }
  function editTest(test: LabTest) {
    setEditingTestId(test.id);
    setTestForm({
      code: test.code,
      name: test.name,
      category: test.category ?? '',
      price: test.price,
      unit: test.unit ?? '',
      referenceRange: test.referenceRange ?? '',
      specimenType: test.specimenType ?? '',
      turnaroundHours: test.turnaroundHours?.toString() ?? '',
      isActive: test.isActive,
    });
    setCatalogOpen(true);
  }

  const columns: Array<DataTableColumn<LabRequest>> = [
    { key: 'number', header: t('laboratory.requestNumber'), render: (row) => <span className="font-mono text-xs">{row.requestNumber}</span> },
    { key: 'patient', header: t('clinical.patient'), render: (row) => row.patient ? <div><p className="font-medium">{row.patient.firstName} {row.patient.lastName}</p><p className="font-mono text-xs text-slate-400">{row.patient.mrn}</p></div> : '—' },
    { key: 'doctor', header: t('laboratory.doctor'), render: (row) => row.doctor?.fullName ?? '—' },
    { key: 'priority', header: t('laboratory.priority'), render: (row) => <Badge tone={priorityTones[row.priority] ?? 'neutral'}>{t(`laboratory.priority.${row.priority}`, row.priority)}</Badge> },
    { key: 'status', header: t('clinical.status'), render: (row) => <Badge tone="brand">{t(`laboratory.requestStatus.${row.status}`, row.status)}</Badge> },
    { key: 'created', header: t('laboratory.date'), render: (row) => formatDateTime(row.createdAt) },
  ];
  const rows = requests.data?.items ?? [];

  return (
    <div>
      <PageHeader
        title={t('laboratory.title')}
        subtitle={t('laboratory.subtitle')}
        actions={can('laboratory.edit') ? <Button onClick={() => { setEditingTestId(null); setTestForm({ ...EMPTY_TEST }); setCatalogOpen(true); }}>{t('laboratory.addTest')}</Button> : undefined}
      />
      <DataTable columns={columns} rows={rows} rowKey={(row) => row.id} loading={requests.isLoading} error={requests.error ? getErrorMessage(requests.error) : null} onRetry={() => requests.refetch()} emptyTitle={t('laboratory.empty')} emptyAction={<FlaskConical className="h-8 w-8" />} />

      {rows.map((request) => (
        <div key={request.id} className="mt-4 rounded-xl border border-surface-border bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{request.requestNumber} — {request.patient?.firstName} {request.patient?.lastName}</p>
            {can('laboratory.print') ? <Button size="sm" variant="secondary" onClick={() => window.open(`/laboratory/requests/${request.id}/print`, '_blank', 'noopener')}>{t('clinical.printReport')}</Button> : null}
          </div>
          <div className="space-y-2">
            {request.items.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3">
                <div>
                  <p className="text-sm font-medium">{item.labTest?.name ?? t('laboratory.analyte')} · {t(`laboratory.itemStatus.${item.status}`, item.status)}</p>
                  <p className="text-xs text-slate-500">
                    {item.sampleNumber ? `${t('laboratory.sample')} ${item.sampleNumber} · ` : ''}
                    {item.resultValue ? `${t('laboratory.result')} ${item.resultValue} ${item.resultUnit ?? ''} · ${t('laboratory.reference')} ${item.referenceRange ?? item.labTest?.referenceRange ?? '—'}` : ''}
                    {item.rejectionReason ? `${t('laboratory.rejectionReason')}: ${item.rejectionReason}` : ''}
                    {item.isAbnormal ? ` · ${t('laboratory.abnormal')}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {can('laboratory.edit') && item.status === 'PENDING' ? <Button size="sm" variant="secondary" onClick={() => openItemModal(item, 'collect')}>{t('laboratory.collectSample')}</Button> : null}
                  {can('laboratory.edit') && item.status === 'COLLECTED' ? <Button size="sm" variant="secondary" loading={start.isPending} onClick={() => start.mutate(item.id)}>{t('laboratory.startTest')}</Button> : null}
                  {can('laboratory.edit') && ['COLLECTED', 'IN_PROGRESS'].includes(item.status) ? <Button size="sm" variant="secondary" onClick={() => openItemModal(item, 'result')}>{t('laboratory.enterResult')}</Button> : null}
                  {can('laboratory.edit') && ['PENDING', 'COLLECTED', 'IN_PROGRESS'].includes(item.status) ? <Button size="sm" variant="danger" onClick={() => openItemModal(item, 'reject')}>{t('laboratory.rejectSample')}</Button> : null}
                  {can('laboratory.approve') && item.status === 'COMPLETED' ? <Button size="sm" loading={approve.isPending} onClick={() => approve.mutate(item.id)}>{t('laboratory.approveResult')}</Button> : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      {can('laboratory.edit') ? (
        <section className="mt-8 rounded-xl border border-surface-border bg-white p-4">
          <h2 className="mb-3 text-lg font-semibold">{t('laboratory.testsAndPrices')}</h2>
          {tests.isLoading ? <p className="text-sm text-slate-500">{t('laboratory.loading')}</p> : null}
          {tests.error ? <p className="text-sm text-danger-700">{getErrorMessage(tests.error)}</p> : null}
          <div className="divide-y">
            {(tests.data?.items ?? []).map((test) => (
              <div key={test.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div><p className="font-medium">{test.name} · {test.code} {test.isActive ? '' : `· ${t('laboratory.inactive')}`}</p><p className="text-slate-500">{formatCurrency(Number(test.price))} · {test.unit ?? t('laboratory.noUnit')} · {t('laboratory.reference')} {test.referenceRange ?? '—'}</p></div>
                <Button size="sm" variant="secondary" onClick={() => editTest(test)}>{t('laboratory.edit')}</Button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <Modal open={Boolean(selectedItem)} onClose={closeItemModal} title={action === 'collect' ? t('laboratory.collectSample') : action === 'result' ? t('laboratory.enterResult') : t('laboratory.rejectSample')}>
        {action === 'collect' ? (
          <Field label={t('laboratory.optionalSamplePrefix')}><Input value={sampleNumber} onChange={(event) => setSampleNumber(event.target.value)} /></Field>
        ) : null}
        {action === 'result' ? (
          <div className="space-y-4">
            <Field label={t('laboratory.result')} required><Input value={resultValue} onChange={(event) => setResultValue(event.target.value)} /></Field>
            <Field label={t('laboratory.measurementUnit')}><Input value={resultUnit} onChange={(event) => setResultUnit(event.target.value)} /></Field>
            <Field label={t('laboratory.notes')}><Textarea value={resultNotes} onChange={(event) => setResultNotes(event.target.value)} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isAbnormal} onChange={(event) => setIsAbnormal(event.target.checked)} />{t('laboratory.outOfRange')}</label>
          </div>
        ) : null}
        {action === 'reject' ? <Field label={t('laboratory.rejectionReason')} required><Textarea value={rejectionReason} onChange={(event) => setRejectionReason(event.target.value)} /></Field> : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={closeItemModal}>{t('laboratory.cancel')}</Button>
          {action === 'collect' ? <Button loading={collect.isPending} onClick={() => selectedItem && collect.mutate(selectedItem.id)}>{t('laboratory.recordSample')}</Button> : null}
          {action === 'result' ? <Button disabled={!resultValue.trim()} loading={result.isPending} onClick={() => selectedItem && result.mutate(selectedItem.id)}>{t('laboratory.saveResult')}</Button> : null}
          {action === 'reject' ? <Button variant="danger" disabled={rejectionReason.trim().length < 3} loading={reject.isPending} onClick={() => selectedItem && reject.mutate(selectedItem.id)}>{t('laboratory.rejectSample')}</Button> : null}
        </div>
      </Modal>

      <Modal
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        title={editingTestId ? t('laboratory.editTitle') : t('laboratory.createTitle')}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('laboratory.code')} required><Input value={testForm.code} onChange={(event) => setTestForm((form) => ({ ...form, code: event.target.value }))} /></Field>
          <Field label={t('laboratory.name')} required><Input value={testForm.name} onChange={(event) => setTestForm((form) => ({ ...form, name: event.target.value }))} /></Field>
          <Field label={t('laboratory.category')}><Input value={testForm.category} onChange={(event) => setTestForm((form) => ({ ...form, category: event.target.value }))} /></Field>
          <Field label={t('laboratory.price')} required><Input type="number" min="0" value={testForm.price} onChange={(event) => setTestForm((form) => ({ ...form, price: event.target.value }))} /></Field>
          <Field label={t('laboratory.unit')}><Input value={testForm.unit} onChange={(event) => setTestForm((form) => ({ ...form, unit: event.target.value }))} /></Field>
          <Field label={t('laboratory.referenceRange')}><Input value={testForm.referenceRange} onChange={(event) => setTestForm((form) => ({ ...form, referenceRange: event.target.value }))} /></Field>
          <Field label={t('laboratory.specimenType')}><Input value={testForm.specimenType} onChange={(event) => setTestForm((form) => ({ ...form, specimenType: event.target.value }))} /></Field>
          <Field label={t('laboratory.turnaroundHours')}><Input type="number" min="1" value={testForm.turnaroundHours} onChange={(event) => setTestForm((form) => ({ ...form, turnaroundHours: event.target.value }))} /></Field>
          <Field label={t('laboratory.active')}>
            <Select value={String(testForm.isActive)} onChange={(event) => setTestForm((form) => ({ ...form, isActive: event.target.value === 'true' }))}>
              <option value="true">{t('laboratory.active')}</option><option value="false">{t('laboratory.inactive')}</option>
            </Select>
          </Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setCatalogOpen(false)}>{t('laboratory.cancel')}</Button>
          <Button disabled={!testForm.code.trim() || !testForm.name.trim() || testForm.price === '' || Number(testForm.price) < 0} loading={saveTest.isPending} onClick={() => saveTest.mutate()}>{t('laboratory.save')}</Button>
        </div>
      </Modal>
    </div>
  );
}
