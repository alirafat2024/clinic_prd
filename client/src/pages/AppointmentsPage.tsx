import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, CalendarPlus, CheckCircle2 } from 'lucide-react';
import { APPOINTMENT_STATUSES, type PaginatedResult } from '@clinic/shared';
import { AppointmentFormModal } from '../components/AppointmentFormModal';
import { DataTable, TablePagination, type DataTableColumn } from '../components/DataTable';
import { PageHeader } from '../components/PageHeader';
import { Badge, Button, Field, Input, Modal, Select, Textarea, type BadgeTone } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { useDoctors } from '../hooks/useLookups';
import { apiGet, apiPost, getErrorMessage } from '../lib/api';
import { formatDateTime, toDateInputValue } from '../lib/format';

interface AppointmentRow {
  id: string;
  scheduledAt: string;
  durationMinutes: number;
  status: string;
  isEmergency: boolean;
  reason: string | null;
  patient: { id: string; mrn: string; firstName: string; lastName: string; phone: string | null };
  doctor: { id: string; fullName: string } | null;
}

const STATUS_TONES: Record<string, BadgeTone> = {
  BOOKED: 'info',
  ARRIVED: 'brand',
  WAITING: 'warning',
  IN_EXAMINATION: 'brand',
  COMPLETED: 'success',
  CANCELLED: 'neutral',
  NO_SHOW: 'danger',
};

export default function AppointmentsPage() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const doctors = useDoctors();

  const [date, setDate] = useState(toDateInputValue(new Date()));
  const [status, setStatus] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<AppointmentRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['appointments', { date, status, doctorId, page }],
    queryFn: () =>
      apiGet<PaginatedResult<AppointmentRow>>('/appointments', {
        params: { page, pageSize: 20, date: date || undefined, status: status || undefined, doctorId: doctorId || undefined },
      }),
  });

  const cancelMutation = useMutation({
    mutationFn: () => apiPost(`/appointments/${cancelTarget?.id}/cancel`, { reason: cancelReason.trim() }),
    onSuccess: () => {
      toast.success(t('appointments.cancelled'));
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      setCancelTarget(null);
      setCancelReason('');
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const checkInMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/appointments/${id}/check-in`),
    onSuccess: () => {
      toast.success(t('reception.checkedIn'));
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      queryClient.invalidateQueries({ queryKey: ['visits'] });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const columns: Array<DataTableColumn<AppointmentRow>> = [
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
    { key: 'scheduledAt', header: t('appointments.scheduledAt'), render: (row) => formatDateTime(row.scheduledAt) },
    {
      key: 'status',
      header: t('common.status'),
      render: (row) => (
        <div className="flex items-center gap-2">
          <Badge tone={STATUS_TONES[row.status] ?? 'neutral'}>{t(`appointments.status.${row.status}`, row.status)}</Badge>
          {row.isEmergency ? <Badge tone="danger">{t('appointments.emergency')}</Badge> : null}
        </div>
      ),
    },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (row) => (
        <div className="flex items-center gap-1">
          {can('visits.create') && ['BOOKED', 'ARRIVED'].includes(row.status) ? (
            <Button size="sm" variant="secondary" icon={<CheckCircle2 className="h-3.5 w-3.5" />} onClick={() => checkInMutation.mutate(row.id)}>
              {t('action.checkIn')}
            </Button>
          ) : null}
          {can('appointments.cancel') && ['BOOKED', 'ARRIVED', 'WAITING'].includes(row.status) ? (
            <Button size="sm" variant="ghost" onClick={() => setCancelTarget(row)}>
              {t('action.cancel')}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={t('appointments.title')}
        actions={
          can('appointments.create') ? (
            <Button icon={<CalendarPlus className="h-4 w-4" />} onClick={() => setFormOpen(true)}>
              {t('appointments.new')}
            </Button>
          ) : null
        }
      />

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-3">
        <Field label={t('common.date')} className="max-w-[180px]">
          <Input type="date" value={date} onChange={(event) => { setDate(event.target.value); setPage(1); }} />
        </Field>
        <Field label={t('common.status')} className="max-w-[200px]">
          <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
            <option value="">{t('common.all')}</option>
            {APPOINTMENT_STATUSES.map((option) => (
              <option key={option} value={option}>
                {t(`appointments.status.${option}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('appointments.doctor')} className="max-w-[220px]">
          <Select value={doctorId} onChange={(event) => { setDoctorId(event.target.value); setPage(1); }}>
            <option value="">{t('common.all')}</option>
            {doctors.data?.map((doctor) => (
              <option key={doctor.id} value={doctor.id}>
                {doctor.fullName}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <DataTable
        columns={columns}
        rows={data?.items ?? []}
        rowKey={(row) => row.id}
        loading={isLoading}
        error={error ? getErrorMessage(error) : null}
        onRetry={() => refetch()}
        emptyTitle={t('appointments.noAppointments')}
        emptyAction={<CalendarDays className="h-8 w-8" />}
        footer={
          data ? (
            <TablePagination page={data.page} totalPages={data.totalPages} total={data.total} onPageChange={setPage} />
          ) : null
        }
      />

      <AppointmentFormModal open={formOpen} onClose={() => setFormOpen(false)} />

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={t('appointments.cancelTitle')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelTarget(null)} disabled={cancelMutation.isPending}>
              {t('action.close')}
            </Button>
            <Button variant="danger" onClick={() => cancelMutation.mutate()} loading={cancelMutation.isPending} disabled={cancelReason.trim().length < 3}>
              {t('action.confirm')}
            </Button>
          </>
        }
      >
        <Field label={t('appointments.cancelReason')} required>
          <Textarea value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} />
        </Field>
      </Modal>
    </div>
  );
}
