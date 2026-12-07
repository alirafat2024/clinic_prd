import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { Download, FileText, Plus, Trash2, Upload } from 'lucide-react';
import { ALLERGY_SEVERITIES } from '@clinic/shared';
import { PageHeader } from '../components/PageHeader';
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, LoadingBlock, Modal, Select } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { api, apiDelete, apiGet, apiPost, getErrorMessage } from '../lib/api';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '../lib/format';
import { cn } from '../lib/utils';

interface PatientDetail {
  id: string;
  mrn: string;
  firstName: string;
  lastName: string;
  fatherName: string | null;
  gender: string;
  dateOfBirth: string | null;
  computedAge: number | null;
  computedAgeUnit: string;
  phone: string | null;
  alternatePhone: string | null;
  address: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  lastVisitAt: string | null;
  allergies: Array<{ id: string; allergen: string; reaction: string | null; severity: string }>;
  counts: { visits: number; prescriptions: number; labRequests: number; bills: number; documents: number };
}

interface PatientHistory {
  visits: Array<{ id: string; visitNumber: string; status: string; checkedInAt: string; doctor: { fullName: string } | null; _count: { examinations: number; prescriptions: number; labRequests: number } }>;
  prescriptions: Array<{ id: string; prescriptionNumber: string; status: string; createdAt: string; doctor: { fullName: string } | null; items: Array<{ id: string; medicineName: string }> }>;
  labRequests: Array<{ id: string; requestNumber: string; status: string; createdAt: string; items: Array<{ id: string; labTest: { name: string } | null }> }>;
  bills: Array<{ id: string; invoiceNumber: string; status: string; totalAmount: string; paidAmount: string; createdAt: string; currency: string }>;
}

interface DocumentRow {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  uploadedBy: { fullName: string } | null;
}

type Tab = 'overview' | 'history' | 'documents';

export default function PatientDetailPage() {
  const { id = '' } = useParams();
  const { t } = useLanguage();
  const { can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('overview');
  const [allergyOpen, setAllergyOpen] = useState(false);

  const patientQuery = useQuery({
    queryKey: ['patients', id],
    queryFn: () => apiGet<PatientDetail>(`/patients/${id}`),
  });

  const historyQuery = useQuery({
    queryKey: ['patients', id, 'history'],
    enabled: tab === 'history',
    queryFn: () => apiGet<PatientHistory>(`/patients/${id}/history`),
  });

  const documentsQuery = useQuery({
    queryKey: ['patients', id, 'documents'],
    enabled: tab === 'documents' && can('documents.view'),
    queryFn: () => apiGet<DocumentRow[]>(`/patients/${id}/documents`),
  });

  const addAllergy = useMutation({
    mutationFn: (payload: { allergen: string; reaction?: string; severity: string }) =>
      apiPost(`/patients/${id}/allergies`, payload),
    onSuccess: () => {
      toast.success(t('patients.updated'));
      queryClient.invalidateQueries({ queryKey: ['patients', id] });
      setAllergyOpen(false);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const removeAllergy = useMutation({
    mutationFn: (allergyId: string) => apiDelete(`/patients/${id}/allergies/${allergyId}`),
    onSuccess: () => {
      toast.success(t('patients.updated'));
      queryClient.invalidateQueries({ queryKey: ['patients', id] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const uploadDocument = useMutation({
    mutationFn: (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return api.post(`/patients/${id}/documents`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    },
    onSuccess: () => {
      toast.success(t('patients.updated'));
      queryClient.invalidateQueries({ queryKey: ['patients', id, 'documents'] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const deleteDocument = useMutation({
    mutationFn: (documentId: string) => apiDelete(`/patients/${id}/documents/${documentId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['patients', id, 'documents'] }),
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  if (patientQuery.isLoading) return <LoadingBlock label={t('common.loading')} />;
  if (patientQuery.error || !patientQuery.data) {
    return <div className="card p-6 text-center text-sm text-danger-700">{getErrorMessage(patientQuery.error)}</div>;
  }

  const patient = patientQuery.data;

  return (
    <div>
      <PageHeader
        title={`${patient.firstName} ${patient.lastName}`}
        subtitle={`${t('patients.mrn')}: ${patient.mrn}`}
        actions={
          <Link to="/patients" className="btn-secondary">
            {t('action.back')}
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {(['overview', 'history', 'documents'] as Tab[]).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            className={cn(
              'rounded-xl px-4 py-2 text-sm font-medium',
              tab === value ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100',
            )}
          >
            {value === 'overview' ? t('patients.detail') : value === 'history' ? t('patients.history') : t('patients.documents')}
          </button>
        ))}
      </div>

      {tab === 'overview' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title={t('patients.detail')} />
            <dl className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
              <Info label={t('patients.fatherName')} value={patient.fatherName} />
              <Info label={t('patients.gender')} value={t(`patients.gender.${patient.gender}`)} />
              <Info label={t('patients.dateOfBirth')} value={formatDate(patient.dateOfBirth)} />
              <Info
                label={t('patients.age')}
                value={patient.computedAge === null ? '—' : `${formatNumber(patient.computedAge)} ${t(`patients.ageUnit.${patient.computedAgeUnit}`)}`}
              />
              <Info label={t('patients.phone')} value={patient.phone} />
              <Info label={t('patients.emergencyContact')} value={patient.emergencyContactPhone} />
              <Info label={t('patients.address')} value={patient.address} />
              <Info label={t('patients.createdAt')} value={formatDate(patient.createdAt)} />
              <Info label={t('patients.notes')} value={patient.notes} className="sm:col-span-2" />
            </dl>
          </Card>

          <Card>
            <CardHeader
              title={t('patients.allergies')}
              action={
                can('patients.edit') ? (
                  <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setAllergyOpen(true)}>
                    {t('action.new')}
                  </Button>
                ) : null
              }
            />
            {patient.allergies.length === 0 ? (
              <EmptyState title={t('common.empty')} />
            ) : (
              <ul className="divide-y divide-surface-border">
                {patient.allergies.map((allergy) => (
                  <li key={allergy.id} className="flex items-center justify-between px-4 py-3">
                    <div>
                      <p className="text-sm font-medium text-slate-800">{allergy.allergen}</p>
                      {allergy.reaction ? <p className="text-xs text-slate-500">{allergy.reaction}</p> : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={allergy.severity === 'SEVERE' ? 'danger' : 'warning'}>{allergy.severity}</Badge>
                      {can('patients.edit') ? (
                        <button
                          type="button"
                          className="rounded-lg p-1 text-slate-400 hover:bg-danger-50 hover:text-danger-600"
                          onClick={() => removeAllergy.mutate(allergy.id)}
                          aria-label={t('action.delete')}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      ) : null}

      {tab === 'history' ? (
        <div className="space-y-4">
          {historyQuery.isLoading ? (
            <LoadingBlock label={t('common.loading')} />
          ) : historyQuery.error ? (
            <div className="card p-6 text-center text-sm text-danger-700">{getErrorMessage(historyQuery.error)}</div>
          ) : (
            <>
              <Card>
                <CardHeader title={t('patients.history')} subtitle={`${patient.counts.visits}`} />
                {historyQuery.data?.visits.length === 0 ? (
                  <EmptyState title={t('common.empty')} />
                ) : (
                  <ul className="divide-y divide-surface-border">
                    {historyQuery.data?.visits.map((visit) => (
                      <li key={visit.id} className="flex items-center justify-between px-4 py-3">
                        <div>
                          <p className="text-sm font-medium text-slate-800">{visit.visitNumber}</p>
                          <p className="text-xs text-slate-500">
                            {visit.doctor?.fullName ?? '—'} · {formatDateTime(visit.checkedInAt)}
                          </p>
                        </div>
                        <Badge tone="brand">{t(`appointments.status.${visit.status}`, visit.status)}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader title={t('patients.prescriptions')} subtitle={`${t('common.total')}: ${patient.counts.prescriptions}`} />
                  {historyQuery.data?.prescriptions.length === 0 ? (
                    <EmptyState title={t('common.empty')} />
                  ) : (
                    <ul className="divide-y divide-surface-border">
                      {historyQuery.data?.prescriptions.map((prescription) => (
                        <li key={prescription.id} className="px-4 py-3">
                          <p className="text-sm font-medium text-slate-800">{prescription.prescriptionNumber}</p>
                          <p className="text-xs text-slate-500">
                            {prescription.items.map((item) => item.medicineName).join(', ') || '—'}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>

                <Card>
                  <CardHeader title={t('dashboard.pendingLabs')} subtitle={`${t('common.total')}: ${patient.counts.labRequests}`} />
                  {historyQuery.data?.labRequests.length === 0 ? (
                    <EmptyState title={t('common.empty')} />
                  ) : (
                    <ul className="divide-y divide-surface-border">
                      {historyQuery.data?.labRequests.map((request) => (
                        <li key={request.id} className="flex items-center justify-between px-4 py-3">
                          <div>
                            <p className="text-sm font-medium text-slate-800">{request.requestNumber}</p>
                            <p className="text-xs text-slate-500">
                              {request.items.map((item) => item.labTest?.name).filter(Boolean).join(', ') || '—'}
                            </p>
                          </div>
                          <Badge tone="info">{t(`laboratory.requestStatus.${request.status}`, request.status)}</Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>

              <Card>
                <CardHeader title={t('patients.bills')} subtitle={`${t('common.total')}: ${patient.counts.bills}`} />
                {historyQuery.data?.bills.length === 0 ? (
                  <EmptyState title={t('common.empty')} />
                ) : (
                  <ul className="divide-y divide-surface-border">
                    {historyQuery.data?.bills.map((bill) => (
                      <li key={bill.id} className="flex items-center justify-between px-4 py-3">
                        <div>
                          <p className="text-sm font-medium text-slate-800">{bill.invoiceNumber}</p>
                          <p className="text-xs text-slate-500">{formatDateTime(bill.createdAt)}</p>
                        </div>
                        <span className="text-sm">
                          <span className="font-medium text-slate-800">{formatCurrency(bill.totalAmount, bill.currency)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </>
          )}
        </div>
      ) : null}

      {tab === 'documents' ? (
        <Card>
          <CardHeader
            title={t('patients.documents')}
            action={
              can('documents.create') ? (
                <label className="btn-secondary btn-sm cursor-pointer">
                  <Upload className="h-4 w-4" />
                  {t('action.create')}
                  <input
                    type="file"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) uploadDocument.mutate(file);
                      event.target.value = '';
                    }}
                  />
                </label>
              ) : null
            }
          />
          {documentsQuery.isLoading ? (
            <LoadingBlock label={t('common.loading')} />
          ) : documentsQuery.data?.length === 0 ? (
            <EmptyState icon={<FileText className="h-8 w-8" />} title={t('common.empty')} />
          ) : (
            <ul className="divide-y divide-surface-border">
              {documentsQuery.data?.map((document) => (
                <li key={document.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800">{document.fileName}</p>
                    <p className="text-xs text-slate-500">
                      {document.uploadedBy?.fullName ?? '—'} · {formatDateTime(document.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <a
                      href={`/api/patients/${id}/documents/${document.id}/download`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                      aria-label={t('action.print')}
                    >
                      <Download className="h-4 w-4" />
                    </a>
                    {can('documents.cancel') ? (
                      <button
                        type="button"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-danger-50 hover:text-danger-600"
                        onClick={() => deleteDocument.mutate(document.id)}
                        aria-label={t('action.delete')}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      <AddAllergyModal open={allergyOpen} onClose={() => setAllergyOpen(false)} onSubmit={(values) => addAllergy.mutate(values)} loading={addAllergy.isPending} />
    </div>
  );
}

function Info({ label, value, className }: { label: string; value?: string | null; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-xs text-slate-400">{label}</dt>
      <dd className="text-sm text-slate-800">{value || '—'}</dd>
    </div>
  );
}

function AddAllergyModal({
  open,
  onClose,
  onSubmit,
  loading,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (values: { allergen: string; reaction?: string; severity: string }) => void;
  loading: boolean;
}) {
  const { t } = useLanguage();
  const [allergen, setAllergen] = useState('');
  const [reaction, setReaction] = useState('');
  const [severity, setSeverity] = useState<string>('UNKNOWN');

  function submit() {
    if (!allergen.trim()) return;
    onSubmit({ allergen: allergen.trim(), reaction: reaction.trim() || undefined, severity });
    setAllergen('');
    setReaction('');
    setSeverity('UNKNOWN');
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('patients.allergies')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            {t('action.cancel')}
          </Button>
          <Button onClick={submit} loading={loading}>
            {t('action.save')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={t('patients.allergies')} htmlFor="allergen" required>
          <Input id="allergen" value={allergen} onChange={(event) => setAllergen(event.target.value)} />
        </Field>
        <Field label={t('dashboard.medicine')} htmlFor="reaction">
          <Input id="reaction" value={reaction} onChange={(event) => setReaction(event.target.value)} />
        </Field>
        <Field label={t('common.status')} htmlFor="severity">
          <Select id="severity" value={severity} onChange={(event) => setSeverity(event.target.value)}>
            {ALLERGY_SEVERITIES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}
