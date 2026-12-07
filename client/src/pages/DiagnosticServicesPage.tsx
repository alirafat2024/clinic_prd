import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PaginatedResult } from '@clinic/shared';
import { ClipboardPlus, Plus, Upload } from 'lucide-react';
import { DataTable, type DataTableColumn } from '../components/DataTable';
import { PageHeader } from '../components/PageHeader';
import { Badge, Button, Field, Input, Modal, Select, Textarea } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { api, apiGet, apiPatch, apiPost, getErrorMessage } from '../lib/api';
import { formatCurrency, formatDateTime } from '../lib/format';

interface CatalogService {
  id: string;
  code: string;
  name: string;
  category: string;
  price: string;
  currency: string;
}

interface StaffOption {
  user: { id: string; fullName: string };
  employeeCode: string;
  position: string;
}

interface DiagnosticRequest {
  id: string;
  serviceName: string;
  description: string | null;
  fee: string;
  currency: string;
  status: string;
  scheduledAt: string | null;
  completedAt: string | null;
  result: string | null;
  clinicalNotes: string | null;
  rejectionReason: string | null;
  patient: { id: string; mrn: string; firstName: string; lastName: string };
  visit: { id: string; visitNumber: string; status: string };
  assignedTo: { id: string; fullName: string } | null;
  documents: Array<{ id: string; fileName: string; mimeType: string; sizeBytes: number }>;
  billItem: { id: string; bill: { id: string; invoiceNumber: string; status: string } } | null;
}

interface QueueVisit {
  id: string;
  visitNumber: string;
  patient: { id: string; mrn: string; firstName: string; lastName: string };
}

const STATUS_TONE: Record<string, 'neutral' | 'brand' | 'success' | 'warning' | 'danger'> = {
  REQUESTED: 'warning',
  SCHEDULED: 'info' as 'brand',
  IN_PROGRESS: 'brand',
  COMPLETED: 'success',
  REJECTED: 'danger',
  CANCELLED: 'neutral',
};

export default function DiagnosticServicesPage() {
  const { can } = useAuth();
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [requestOpen, setRequestOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [visitId, setVisitId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [assignedToId, setAssignedToId] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [description, setDescription] = useState('');
  const [statusTarget, setStatusTarget] = useState<DiagnosticRequest | null>(null);
  const [result, setResult] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [catalog, setCatalog] = useState({ code: '', name: '', category: 'DIAGNOSTIC', price: '', currency: 'AFN' });

  const requests = useQuery({
    queryKey: ['diagnostics', 'requests'],
    queryFn: () => apiGet<PaginatedResult<DiagnosticRequest>>('/diagnostics/requests', { params: { page: 1, pageSize: 50 } }),
    refetchInterval: 30_000,
  });
  const services = useQuery({
    queryKey: ['diagnostics', 'catalog'],
    queryFn: () => apiGet<CatalogService[]>('/diagnostics/catalog'),
  });
  const staff = useQuery({
    queryKey: ['diagnostics', 'assignees'],
    queryFn: () => apiGet<StaffOption[]>('/diagnostics/assignees'),
  });
  const queue = useQuery({
    queryKey: ['visits', 'queue'],
    enabled: requestOpen,
    queryFn: () => apiGet<QueueVisit[]>('/visits/queue'),
  });

  const createRequest = useMutation({
    mutationFn: () =>
      apiPost('/diagnostics/requests', {
        visitId,
        serviceId,
        assignedToId: assignedToId || undefined,
        scheduledAt: scheduledAt || undefined,
        description: description.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success(t('diagnostics.toast.requestCreated'));
      queryClient.invalidateQueries({ queryKey: ['diagnostics'] });
      setRequestOpen(false);
      setVisitId('');
      setServiceId('');
      setAssignedToId('');
      setScheduledAt('');
      setDescription('');
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const updateStatus = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: string }) =>
      apiPatch(`/diagnostics/requests/${id}/status`, {
        status: nextStatus,
        result: nextStatus === 'COMPLETED' ? result : undefined,
        clinicalNotes: clinicalNotes || undefined,
      }),
    onSuccess: () => {
      toast.success(t('diagnostics.toast.statusUpdated'));
      queryClient.invalidateQueries({ queryKey: ['diagnostics'] });
      setStatusTarget(null);
      setResult('');
      setClinicalNotes('');
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const createCatalog = useMutation({
    mutationFn: () =>
      apiPost('/diagnostics/catalog', {
        ...catalog,
        price: Number(catalog.price),
        isActive: true,
      }),
    onSuccess: () => {
      toast.success(t('diagnostics.toast.catalogCreated'));
      queryClient.invalidateQueries({ queryKey: ['diagnostics', 'catalog'] });
      setCatalogOpen(false);
      setCatalog({ code: '', name: '', category: 'DIAGNOSTIC', price: '', currency: 'AFN' });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  async function uploadAttachment(request: DiagnosticRequest, file: File) {
    const form = new FormData();
    form.append('file', file);
    try {
      await api.post(`/diagnostics/requests/${request.id}/documents`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success(t('diagnostics.toast.attachmentUploaded'));
      queryClient.invalidateQueries({ queryKey: ['diagnostics', 'requests'] });
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  async function downloadAttachment(requestId: string, documentId: string, fileName: string) {
    try {
      const response = await api.get(`/diagnostics/requests/${requestId}/documents/${documentId}/download`, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(response.data as Blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  const nextStatus: Record<string, string> = { REQUESTED: 'IN_PROGRESS', SCHEDULED: 'IN_PROGRESS', IN_PROGRESS: 'COMPLETED' };
  const columns: Array<DataTableColumn<DiagnosticRequest>> = [
    { key: 'service', header: t('diagnostics.service'), render: (row) => <div><p className="font-medium">{row.serviceName}</p><p className="text-xs text-slate-500">{row.visit.visitNumber}</p></div> },
    { key: 'patient', header: t('diagnostics.patient'), render: (row) => <div><p>{row.patient.firstName} {row.patient.lastName}</p><p className="font-mono text-xs text-slate-400">{row.patient.mrn}</p></div> },
    { key: 'status', header: t('diagnostics.status'), render: (row) => <Badge tone={STATUS_TONE[row.status] ?? 'neutral'}>{t(`diagnostics.status.${row.status}`, row.status)}</Badge> },
    { key: 'fee', header: t('diagnostics.fee'), render: (row) => formatCurrency(Number(row.fee), row.currency) },
    { key: 'assigned', header: t('diagnostics.assignee'), render: (row) => row.assignedTo?.fullName ?? '—' },
    { key: 'scheduled', header: t('diagnostics.scheduled'), render: (row) => formatDateTime(row.scheduledAt ?? row.completedAt) },
    {
      key: 'actions',
      header: t('diagnostics.actions'),
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          {nextStatus[row.status] && can('diagnostics.edit') ? (
            <Button
              size="sm"
              onClick={() => {
                setStatusTarget(row);
                setResult(row.result ?? '');
                setClinicalNotes(row.clinicalNotes ?? '');
              }}
            >
              {nextStatus[row.status] === 'COMPLETED' ? t('diagnostics.complete') : t('diagnostics.start')}
            </Button>
          ) : null}
          {can('diagnostics.edit') ? (
            <label className="btn-secondary btn-sm inline-flex cursor-pointer items-center gap-1">
              <Upload className="h-3.5 w-3.5" />
              {t('diagnostics.attachment')}
              <input type="file" className="sr-only" onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void uploadAttachment(row, file);
                event.currentTarget.value = '';
              }} />
            </label>
          ) : null}
        </div>
      ),
    },
  ];

  const rows = requests.data?.items ?? [];
  return (
    <div>
      <PageHeader
        title={t('diagnostics.title')}
        subtitle={t('diagnostics.subtitle')}
        actions={
          <div className="flex gap-2">
            {can('services.create') ? <Button variant="secondary" onClick={() => setCatalogOpen(true)} icon={<Plus className="h-4 w-4" />}>{t('diagnostics.defineService')}</Button> : null}
            {can('diagnostics.create') ? <Button onClick={() => setRequestOpen(true)} icon={<ClipboardPlus className="h-4 w-4" />}>{t('diagnostics.requestService')}</Button> : null}
          </div>
        }
      />
      {rows.map((request) => request.documents.length ? (
        <div key={`${request.id}-files`} className="mb-2 flex flex-wrap gap-2 text-xs">
          {request.documents.map((document) => (
            <button key={document.id} className="text-brand-700 underline" onClick={() => void downloadAttachment(request.id, document.id, document.fileName)}>
              {document.fileName}
            </button>
          ))}
        </div>
      ) : null)}
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        loading={requests.isLoading}
        error={requests.error ? getErrorMessage(requests.error) : null}
        onRetry={() => requests.refetch()}
        emptyTitle={t('diagnostics.empty')}
        emptyAction={<ClipboardPlus className="h-8 w-8" />}
      />

      <Modal open={requestOpen} onClose={() => setRequestOpen(false)} title={t('diagnostics.requestTitle')} size="lg" footer={<><Button variant="secondary" onClick={() => setRequestOpen(false)}>{t('diagnostics.close')}</Button><Button loading={createRequest.isPending} disabled={!visitId || !serviceId} onClick={() => createRequest.mutate()}>{t('diagnostics.submitRequest')}</Button></>}>
        <div className="space-y-4">
          <Field label={t('diagnostics.visit')} required>
            <Select value={visitId} onChange={(event) => setVisitId(event.target.value)}>
              <option value="">{t('diagnostics.selectVisit')}</option>
              {(queue.data ?? []).map((visit) => <option key={visit.id} value={visit.id}>{visit.visitNumber} — {visit.patient.firstName} {visit.patient.lastName}</option>)}
            </Select>
          </Field>
          <Field label={t('diagnostics.serviceType')} required>
            <Select value={serviceId} onChange={(event) => setServiceId(event.target.value)}>
              <option value="">{t('diagnostics.selectService')}</option>
              {(services.data ?? []).map((service) => <option key={service.id} value={service.id}>{service.name} — {formatCurrency(Number(service.price), service.currency)}</option>)}
            </Select>
          </Field>
          <Field label={t('diagnostics.assigneeField')}>
            <Select value={assignedToId} onChange={(event) => setAssignedToId(event.target.value)}>
              <option value="">{t('diagnostics.unassigned')}</option>
              {(staff.data ?? []).map((person) => person.user ? <option key={person.user.id} value={person.user.id}>{person.user.fullName} — {person.position}</option> : null)}
            </Select>
          </Field>
          <Field label={t('diagnostics.schedule')}><Input type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} /></Field>
          <Field label={t('diagnostics.description')}><Textarea value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
        </div>
      </Modal>

      <Modal open={Boolean(statusTarget)} onClose={() => setStatusTarget(null)} title={statusTarget?.status === 'IN_PROGRESS' ? t('diagnostics.resultTitle') : t('diagnostics.updateTitle')}>
        {statusTarget?.status === 'IN_PROGRESS' ? (
          <div className="space-y-4">
            <Field label={t('diagnostics.result')}><Textarea value={result} onChange={(event) => setResult(event.target.value)} /></Field>
            <Field label={t('diagnostics.clinicalNotes')}><Textarea value={clinicalNotes} onChange={(event) => setClinicalNotes(event.target.value)} /></Field>
          </div>
        ) : <p className="text-sm text-slate-600">{t('diagnostics.nextStatus').replace('{status}', t(`diagnostics.status.${nextStatus[statusTarget?.status ?? '']}`, nextStatus[statusTarget?.status ?? ''] ?? ''))}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setStatusTarget(null)}>{t('diagnostics.cancel')}</Button>
          <Button loading={updateStatus.isPending} onClick={() => {
            if (statusTarget) updateStatus.mutate({ id: statusTarget.id, nextStatus: nextStatus[statusTarget.status] ?? statusTarget.status });
          }}>{t('diagnostics.confirm')}</Button>
        </div>
      </Modal>

      <Modal open={catalogOpen} onClose={() => setCatalogOpen(false)} title={t('diagnostics.catalogTitle')}>
        <div className="space-y-4">
          <Field label={t('diagnostics.code')}><Input value={catalog.code} onChange={(event) => setCatalog({ ...catalog, code: event.target.value })} /></Field>
          <Field label={t('diagnostics.name')}><Input value={catalog.name} onChange={(event) => setCatalog({ ...catalog, name: event.target.value })} /></Field>
          <Field label={t('diagnostics.category')}><Select value={catalog.category} onChange={(event) => setCatalog({ ...catalog, category: event.target.value })}><option value="DIAGNOSTIC">{t('diagnostics.category.DIAGNOSTIC')}</option><option value="PROCEDURE">{t('diagnostics.category.PROCEDURE')}</option><option value="NURSING">{t('diagnostics.category.NURSING')}</option></Select></Field>
          <Field label={t('diagnostics.price')}><Input type="number" min="0" value={catalog.price} onChange={(event) => setCatalog({ ...catalog, price: event.target.value })} /></Field>
        </div>
        <div className="mt-4 flex justify-end gap-2"><Button variant="secondary" onClick={() => setCatalogOpen(false)}>{t('diagnostics.cancelCatalog')}</Button><Button loading={createCatalog.isPending} onClick={() => createCatalog.mutate()}>{t('diagnostics.saveCatalog')}</Button></div>
      </Modal>
    </div>
  );
}
