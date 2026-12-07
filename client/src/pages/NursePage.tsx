import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HeartPulse } from 'lucide-react';
import { DataTable, type DataTableColumn } from '../components/DataTable';
import { PageHeader } from '../components/PageHeader';
import { Badge, Button, Field, Input, Modal, type BadgeTone } from '../components/ui';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { apiGet, apiPost, getErrorMessage } from '../lib/api';
import { formatDateTime } from '../lib/format';

interface QueueVisit {
  id: string;
  visitNumber: string;
  status: string;
  priority: string;
  checkedInAt: string;
  patient: { id: string; mrn: string; firstName: string; lastName: string };
}

export default function NursePage() {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<QueueVisit | null>(null);
  const [bloodPressure, setBloodPressure] = useState('');
  const [pulse, setPulse] = useState('');
  const [temperatureC, setTemperatureC] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [oxygenSaturation, setOxygenSaturation] = useState('');
  const [height, setHeight] = useState('');

  const settings = useQuery({
    queryKey: ['settings', 'clinicalUnits'],
    queryFn: () => apiGet<{ temperature: 'C' | 'F'; weight: 'kg' | 'lb'; height: 'cm' | 'in' }>('/settings/clinical-units'),
    staleTime: 5 * 60_000,
  });

  const queue = useQuery({
    queryKey: ['visits', 'queue'],
    queryFn: () => apiGet<QueueVisit[]>('/visits/queue'),
    refetchInterval: 30_000,
  });

  const recordVitals = useMutation({
    mutationFn: () =>
      apiPost(`/visits/${selected!.id}/vitals`, {
        bloodPressure: bloodPressure || undefined,
        pulse: pulse ? Number(pulse) : undefined,
        temperatureC: temperatureC
          ? settings.data?.temperature === 'F'
            ? (Number(temperatureC) - 32) * (5 / 9)
            : Number(temperatureC)
          : undefined,
        weightKg: weightKg
          ? settings.data?.weight === 'lb'
            ? Number(weightKg) * 0.45359237
            : Number(weightKg)
          : undefined,
        heightCm: height
          ? settings.data?.height === 'in'
            ? Number(height) * 2.54
            : Number(height)
          : undefined,
        oxygenSaturation: oxygenSaturation ? Number(oxygenSaturation) : undefined,
      }),
    onSuccess: () => {
      toast.success(t('nurse.toast.vitalsSaved'));
      queryClient.invalidateQueries({ queryKey: ['visits'] });
      setSelected(null);
      setBloodPressure('');
      setPulse('');
      setTemperatureC('');
      setWeightKg('');
      setOxygenSaturation('');
      setHeight('');
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const priorityTones: Record<string, BadgeTone> = { NORMAL: 'neutral', URGENT: 'warning', EMERGENCY: 'danger' };
  const columns: Array<DataTableColumn<QueueVisit>> = [
    { key: 'visit', header: t('clinical.visit'), render: (row) => <span className="font-mono text-xs">{row.visitNumber}</span> },
    { key: 'patient', header: t('clinical.patient'), render: (row) => <div><p className="font-medium">{row.patient.firstName} {row.patient.lastName}</p><p className="font-mono text-xs text-slate-400">{row.patient.mrn}</p></div> },
    { key: 'priority', header: t('clinical.priority'), render: (row) => <Badge tone={priorityTones[row.priority] ?? 'neutral'}>{t(`reception.priority.${row.priority}`, row.priority)}</Badge> },
    { key: 'status', header: t('clinical.status'), render: (row) => <Badge tone="brand">{t(`appointments.status.${row.status}`, row.status)}</Badge> },
    { key: 'time', header: t('clinical.time'), render: (row) => formatDateTime(row.checkedInAt) },
    { key: 'action', header: t('clinical.operations'), render: (row) => <Button size="sm" variant="secondary" onClick={() => setSelected(row)}>{t('nurse.recordVitals')}</Button> },
  ];

  return (
    <div>
      <PageHeader title={t('nurse.title')} subtitle={t('nurse.subtitle')} />
      <DataTable columns={columns} rows={queue.data ?? []} rowKey={(row) => row.id} loading={queue.isLoading} error={queue.error ? getErrorMessage(queue.error) : null} emptyTitle={t('clinical.queueEmpty')} emptyAction={<HeartPulse className="h-8 w-8" />} />
      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={t('nurse.recordVitalsTitle')} footer={<><Button variant="secondary" onClick={() => setSelected(null)}>{t('action.close')}</Button><Button loading={recordVitals.isPending} onClick={() => recordVitals.mutate()}>{t('nurse.save')}</Button></>}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('clinical.bloodPressure')}><Input value={bloodPressure} onChange={(event) => setBloodPressure(event.target.value)} placeholder="120/80" /></Field>
          <Field label={t('clinical.pulse')}><Input type="number" value={pulse} onChange={(event) => setPulse(event.target.value)} /></Field>
          <Field label={`${t('clinical.temperature')} (°${settings.data?.temperature ?? 'C'})`}><Input type="number" step="0.1" value={temperatureC} onChange={(event) => setTemperatureC(event.target.value)} /></Field>
          <Field label={`${t('clinical.weight')} (${settings.data?.weight ?? 'kg'})`}><Input type="number" step="0.1" value={weightKg} onChange={(event) => setWeightKg(event.target.value)} /></Field>
          <Field label={`${t('clinical.height')} (${settings.data?.height ?? 'cm'})`}><Input type="number" step="0.1" value={height} onChange={(event) => setHeight(event.target.value)} /></Field>
          <Field label={`${t('clinical.oxygen')} (%)`}><Input type="number" value={oxygenSaturation} onChange={(event) => setOxygenSaturation(event.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  );
}
