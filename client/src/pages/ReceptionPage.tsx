import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ListOrdered, Plus, Search } from 'lucide-react';
import { VISIT_PRIORITIES } from '@clinic/shared';
import { DataTable, type DataTableColumn } from '../components/DataTable';
import { PageHeader } from '../components/PageHeader';
import { PatientFormModal } from '../components/PatientFormModal';
import { Badge, Button, Field, Input, Modal, Select, StatCard, Textarea, type BadgeTone } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { useDoctors, usePatientSearch, type PatientOption } from '../hooks/useLookups';
import { apiGet, apiPost, getErrorMessage } from '../lib/api';
import { formatDateTime, formatNumber } from '../lib/format';

interface QueueVisit {
  id: string;
  visitNumber: string;
  status: string;
  priority: string;
  visitType: string;
  checkedInAt: string;
  patient: { id: string; mrn: string; firstName: string; lastName: string; phone: string | null };
  doctor: { id: string; fullName: string } | null;
}

interface QueueSummary {
  CHECKED_IN: number;
  WAITING: number;
  IN_EXAMINATION: number;
  COMPLETED: number;
  CANCELLED: number;
  waitingTotal: number;
}

const PRIORITY_TONES: Record<string, BadgeTone> = { NORMAL: 'neutral', URGENT: 'warning', EMERGENCY: 'danger' };

export default function ReceptionPage() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [walkInOpen, setWalkInOpen] = useState(false);

  const queueQuery = useQuery({
    queryKey: ['visits', 'queue'],
    refetchInterval: 30_000,
    queryFn: () => apiGet<QueueVisit[]>('/visits/queue'),
  });

  const summaryQuery = useQuery({
    queryKey: ['visits', 'queue', 'summary'],
    refetchInterval: 30_000,
    queryFn: () => apiGet<QueueSummary>('/visits/queue/summary'),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => apiPost(`/visits/${id}/status`, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['visits'] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const nextAction: Record<string, { status: string; label: string }> = {
    CHECKED_IN: { status: 'WAITING', label: t('reception.summary.waiting') },
    WAITING: { status: 'IN_EXAMINATION', label: t('reception.summary.inExamination') },
    IN_EXAMINATION: { status: 'COMPLETED', label: t('reception.summary.completed') },
  };

  const columns: Array<DataTableColumn<QueueVisit>> = [
    { key: 'visit', header: t('common.total'), render: (row) => <span className="font-mono text-xs">{row.visitNumber}</span> },
    {
      key: 'patient',
      header: t('appointments.patient'),
      render: (row) => (
        <div>
          <p className="font-medium text-slate-800">
            {row.patient.firstName} {row.patient.lastName}
          </p>
          <p className="font-mono text-xs text-slate-400">{row.patient.mrn}</p>
        </div>
      ),
    },
    { key: 'doctor', header: t('appointments.doctor'), render: (row) => row.doctor?.fullName ?? '—' },
    {
      key: 'priority',
      header: t('reception.priority'),
      render: (row) => <Badge tone={PRIORITY_TONES[row.priority] ?? 'neutral'}>{t(`reception.priority.${row.priority}`)}</Badge>,
    },
    { key: 'status', header: t('common.status'), render: (row) => <Badge tone="brand">{t(`reception.visitStatus.${row.status}`, row.status)}</Badge> },
    { key: 'checkedInAt', header: t('common.date'), render: (row) => formatDateTime(row.checkedInAt) },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (row) =>
        can('visits.edit') && nextAction[row.status] ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => statusMutation.mutate({ id: row.id, status: nextAction[row.status]!.status })}
          >
            {nextAction[row.status]!.label}
          </Button>
        ) : null,
    },
  ];

  const summary = summaryQuery.data;

  return (
    <div>
      <PageHeader
        title={t('reception.title')}
        actions={
          can('visits.create') ? (
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => setWalkInOpen(true)}>
              {t('reception.walkIn')}
            </Button>
          ) : null
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label={t('reception.summary.waiting')} value={formatNumber(summary?.waitingTotal ?? 0)} tone="warning" />
        <StatCard label={t('reception.summary.inExamination')} value={formatNumber(summary?.IN_EXAMINATION ?? 0)} tone="brand" />
        <StatCard label={t('reception.summary.completed')} value={formatNumber(summary?.COMPLETED ?? 0)} tone="success" />
        <StatCard label={t('reception.queue')} value={formatNumber(queueQuery.data?.length ?? 0)} tone="info" />
      </div>

      <DataTable
        columns={columns}
        rows={queueQuery.data ?? []}
        rowKey={(row) => row.id}
        loading={queueQuery.isLoading}
        error={queueQuery.error ? getErrorMessage(queueQuery.error) : null}
        onRetry={() => queueQuery.refetch()}
        emptyTitle={t('reception.queueEmpty')}
        emptyAction={<ListOrdered className="h-8 w-8" />}
      />

      <WalkInModal open={walkInOpen} onClose={() => setWalkInOpen(false)} />
    </div>
  );
}

function WalkInModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();
  const doctors = useDoctors(open);

  const [patient, setPatient] = useState<PatientOption | null>(null);
  const [patientTerm, setPatientTerm] = useState('');
  const [newPatientOpen, setNewPatientOpen] = useState(false);
  const [doctorId, setDoctorId] = useState('');
  const [priority, setPriority] = useState('NORMAL');
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [error, setError] = useState<string | null>(null);

  const patientSearch = usePatientSearch(patientTerm, open && !patient);

  const mutation = useMutation({
    mutationFn: () =>
      apiPost('/appointments/walk-in', {
        patientId: patient?.id,
        doctorId: doctorId || undefined,
        priority,
        chiefComplaint: chiefComplaint.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success(t('reception.checkedIn'));
      queryClient.invalidateQueries({ queryKey: ['visits'] });
      setPatient(null);
      setPatientTerm('');
      setDoctorId('');
      setPriority('NORMAL');
      setChiefComplaint('');
      setError(null);
      onClose();
    },
    onError: (err) => setError(getErrorMessage(err)),
  });

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={t('reception.walkIn')}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
              {t('action.cancel')}
            </Button>
            <Button
              loading={mutation.isPending}
              onClick={() => {
                if (!patient) {
                  setError(t('appointments.patient') + ' — ' + t('common.required'));
                  return;
                }
                setError(null);
                mutation.mutate();
              }}
            >
              {t('reception.checkIn')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {error ? (
            <div className="rounded-xl border border-danger-500/30 bg-danger-50 px-3 py-2 text-sm text-danger-700">{error}</div>
          ) : null}

          <Field label={t('appointments.patient')} required>
            {patient ? (
              <div className="flex items-center justify-between rounded-xl border border-surface-border px-3 py-2">
                <span className="text-sm text-slate-800">
                  {patient.firstName} {patient.lastName} <span className="font-mono text-xs text-slate-400">{patient.mrn}</span>
                </span>
                <button type="button" className="text-xs text-brand-600 hover:underline" onClick={() => setPatient(null)}>
                  {t('action.edit')}
                </button>
              </div>
            ) : (
              <div>
                <div className="relative">
                  <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    className="ps-9"
                    placeholder={t('action.searchPlaceholder')}
                    value={patientTerm}
                    onChange={(event) => setPatientTerm(event.target.value)}
                  />
                </div>
                {patientSearch.data && patientTerm.length >= 2 ? (
                  <ul className="mt-1 max-h-40 overflow-y-auto rounded-xl border border-surface-border">
                    {patientSearch.data.items.map((option) => (
                      <li key={option.id}>
                        <button
                          type="button"
                          className="flex w-full items-center justify-between px-3 py-2 text-start text-sm hover:bg-slate-50"
                          onClick={() => {
                            setPatient(option);
                            setPatientTerm('');
                          }}
                        >
                          <span>
                            {option.firstName} {option.lastName}
                          </span>
                          <span className="font-mono text-xs text-slate-400">{option.mrn}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <button type="button" className="mt-1 text-xs text-brand-600 hover:underline" onClick={() => setNewPatientOpen(true)}>
                  + {t('patients.new')}
                </button>
              </div>
            )}
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('appointments.doctor')}>
              <Select value={doctorId} onChange={(event) => setDoctorId(event.target.value)}>
                <option value="">{t('common.optional')}</option>
                {doctors.data?.map((doctor) => (
                  <option key={doctor.id} value={doctor.id}>
                    {doctor.fullName}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('reception.priority')}>
              <Select value={priority} onChange={(event) => setPriority(event.target.value)}>
                {VISIT_PRIORITIES.map((option) => (
                  <option key={option} value={option}>
                    {t(`reception.priority.${option}`)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label={t('reception.chiefComplaint')}>
            <Textarea value={chiefComplaint} onChange={(event) => setChiefComplaint(event.target.value)} />
          </Field>
        </div>
      </Modal>

      <PatientFormModal
        open={newPatientOpen}
        onClose={() => setNewPatientOpen(false)}
        onCreated={(created) =>
          setPatient({ id: created.id, mrn: created.mrn, firstName: created.firstName, lastName: created.lastName, phone: created.phone ?? null })
        }
      />
    </>
  );
}
