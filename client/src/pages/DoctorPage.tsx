import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PaginatedResult } from '@clinic/shared';
import { MEDICINE_FORMS, type MedicineForm } from '@clinic/shared';
import { Stethoscope } from 'lucide-react';
import { DataTable, type DataTableColumn } from '../components/DataTable';
import { PageHeader } from '../components/PageHeader';
import { Badge, Button, Card, CardHeader, Field, Input, Select, Textarea, type BadgeTone } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { apiGet, apiPatch, apiPost, getErrorMessage } from '../lib/api';
import { formatCurrency, formatDateTime } from '../lib/format';

interface QueueVisit {
  id: string;
  visitNumber: string;
  status: string;
  priority: string;
  checkedInAt: string;
  patient: { id: string; mrn: string; firstName: string; lastName: string };
  doctor: { id: string; fullName: string } | null;
}

interface Examination {
  id: string;
  status: string;
  updatedAt: string;
  complaints: string | null;
  medicalHistory: string | null;
  findings: string | null;
  assessment: string | null;
  treatmentPlan: string | null;
  followUpAt: string | null;
  followUpInstructions: string | null;
  optionalFields: Record<string, string> | null;
  diagnoses: Array<{ id: string; description: string; type: string }>;
  addenda: Array<{ id: string; content: string; reason: string | null; createdAt: string }>;
}

interface VitalSign {
  id: string;
  bloodPressure: string | null;
  pulse: number | null;
  temperatureC: string | null;
  weightKg: string | null;
  heightCm: string | null;
  respiratoryRate: number | null;
  oxygenSaturation: number | null;
  painScore: number | null;
  recordedAt: string;
}

interface PrescriptionItem {
  id: string;
  status: string;
  medicineId: string | null;
  customMedicineName: string | null;
  form: MedicineForm | null;
  strength: string | null;
  dose: string;
  route: string | null;
  frequency: string;
  durationDays: number | null;
  quantity: number;
  instructions: string | null;
  medicine: { genericName: string; brandName: string | null; form: MedicineForm; strength: string | null } | null;
}

interface VisitDetail extends QueueVisit {
  chiefComplaint: string | null;
  patient: QueueVisit['patient'] & {
    notes: string | null;
    allergies: Array<{ id: string; allergen: string; reaction: string | null; severity: string }>;
  };
  examinations: Examination[];
  vitalSigns: VitalSign[];
  prescriptions: Array<{
    id: string;
    prescriptionNumber: string;
    status: string;
    createdAt: string;
    notes: string | null;
    items: PrescriptionItem[];
    amendments: Array<{ id: string; version: number; reason: string; createdAt: string; author: { fullName: string } }>;
  }>;
  labRequests: Array<{ id: string; requestNumber: string; status: string; items: Array<{ id: string; status: string; labTest: { name: string } }> }>;
  diagnosticServices: Array<{ id: string; serviceName: string; status: string; result: string | null }>;
}

interface MedicineOption {
  id: string;
  genericName: string;
  brandName: string | null;
  strength: string | null;
  form: MedicineForm;
  salePrice: string;
}

interface LabTestOption {
  id: string;
  code: string;
  name: string;
  price: string;
  unit: string | null;
  referenceRange: string | null;
}

interface ExaminationFieldOption {
  key: string;
  label: string;
}

interface PrescriptionDraftItem {
  medicineId: string;
  customMedicineName: string;
  form: MedicineForm;
  strength: string;
  dose: string;
  route: string;
  frequency: string;
  durationDays: string;
  quantity: string;
  instructions: string;
}

const EMPTY_RX_ITEM: PrescriptionDraftItem = {
  medicineId: '',
  customMedicineName: '',
  form: 'TABLET',
  strength: '',
  dose: '',
  route: '',
  frequency: '',
  durationDays: '',
  quantity: '1',
  instructions: '',
};

const priorityTones: Record<string, BadgeTone> = { NORMAL: 'neutral', URGENT: 'warning', EMERGENCY: 'danger' };

function localDateTime(value: string | null | undefined) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function displayMeasurement(value: string | null | undefined, factor: number, offset = 0) {
  if (value === null || value === undefined) return '—';
  return (Number(value) * factor + offset).toFixed(1);
}

export default function DoctorPage() {
  const { can, user } = useAuth();
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState('');
  const [complaints, setComplaints] = useState('');
  const [medicalHistory, setMedicalHistory] = useState('');
  const [findings, setFindings] = useState('');
  const [assessment, setAssessment] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [treatmentPlan, setTreatmentPlan] = useState('');
  const [followUpAt, setFollowUpAt] = useState('');
  const [followUpInstructions, setFollowUpInstructions] = useState('');
  const [optionalFieldValues, setOptionalFieldValues] = useState<Record<string, string>>({});
  const [acknowledgePending, setAcknowledgePending] = useState(false);
  const [addendumContent, setAddendumContent] = useState('');
  const [rxItems, setRxItems] = useState<PrescriptionDraftItem[]>([{ ...EMPTY_RX_ITEM }]);
  const [rxNotes, setRxNotes] = useState('');
  const [allergyAcknowledged, setAllergyAcknowledged] = useState(false);
  const [amendTarget, setAmendTarget] = useState<string | null>(null);
  const [amendReason, setAmendReason] = useState('');
  const [selectedLabTests, setSelectedLabTests] = useState<string[]>([]);

  const queue = useQuery({
    queryKey: ['visits', 'queue', 'doctor', user?.id],
    queryFn: () => apiGet<QueueVisit[]>('/visits/queue'),
    refetchInterval: 30_000,
  });
  const visitQuery = useQuery({
    queryKey: ['visits', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => apiGet<VisitDetail>(`/visits/${selectedId}`),
  });
  const medicineQuery = useQuery({
    queryKey: ['medicines', 'prescription-catalog'],
    enabled: can('medicines.view'),
    queryFn: () => apiGet<PaginatedResult<MedicineOption>>('/pharmacy/medicines', { params: { page: 1, pageSize: 100, isActive: true } }),
  });
  const labTestQuery = useQuery({
    queryKey: ['laboratory', 'tests', 'active'],
    enabled: can('laboratory.create'),
    queryFn: () => apiGet<PaginatedResult<LabTestOption>>('/laboratory/tests', { params: { page: 1, pageSize: 100, isActive: true } }),
  });
  const unitsQuery = useQuery({
    queryKey: ['settings', 'clinicalUnits'],
    queryFn: () => apiGet<{ temperature: 'C' | 'F'; weight: 'kg' | 'lb'; height: 'cm' | 'in' }>('/settings/clinical-units'),
  });
  const examinationFieldsQuery = useQuery({
    queryKey: ['settings', 'clinicalExaminationFields'],
    queryFn: () => apiGet<ExaminationFieldOption[]>('/settings/clinical-examination-fields'),
  });

  const visit = visitQuery.data;
  const draft = visit?.examinations.find((exam) => exam.status === 'DRAFT');
  const finalizedExam = visit?.examinations.find((exam) => exam.status === 'FINALIZED' || exam.status === 'AMENDED');
  const activeExam = draft ?? finalizedExam;
  const pendingLabCount = visit?.labRequests.reduce(
    (sum, request) => sum + request.items.filter((item) => item.status !== 'APPROVED' && item.status !== 'CANCELLED').length,
    0,
  ) ?? 0;
  const pendingDiagnosticCount = visit?.diagnosticServices.filter((service) =>
    ['REQUESTED', 'SCHEDULED', 'IN_PROGRESS'].includes(service.status),
  ).length ?? 0;
  const hasPending = pendingLabCount + pendingDiagnosticCount > 0;
  const clinicalUnits = unitsQuery.data ?? { temperature: 'C' as const, weight: 'kg' as const, height: 'cm' as const };
  const latestVitals = visit?.vitalSigns[0];
  const displayedTemperature = latestVitals?.temperatureC === null || latestVitals?.temperatureC === undefined
    ? '—'
    : displayMeasurement(latestVitals.temperatureC, clinicalUnits.temperature === 'F' ? 9 / 5 : 1, clinicalUnits.temperature === 'F' ? 32 : 0);
  const displayedWeight = displayMeasurement(latestVitals?.weightKg, clinicalUnits.weight === 'lb' ? 2.20462 : 1);
  const displayedHeight = displayMeasurement(latestVitals?.heightCm, clinicalUnits.height === 'in' ? 1 / 2.54 : 1);

  useEffect(() => {
    if (!visit) return;
    setComplaints(activeExam?.complaints ?? visit.chiefComplaint ?? '');
    setMedicalHistory(activeExam?.medicalHistory ?? visit.patient.notes ?? '');
    setFindings(activeExam?.findings ?? '');
    setAssessment(activeExam?.assessment ?? '');
    setDiagnosis(activeExam?.diagnoses.map((item) => item.description).join('; ') ?? '');
    setTreatmentPlan(activeExam?.treatmentPlan ?? '');
    setFollowUpAt(localDateTime(activeExam?.followUpAt));
    setFollowUpInstructions(activeExam?.followUpInstructions ?? '');
    setOptionalFieldValues(activeExam?.optionalFields ?? {});
  }, [visit?.id, activeExam?.id, activeExam?.updatedAt]);

  const refreshClinical = () => {
    queryClient.invalidateQueries({ queryKey: ['visits'] });
    queryClient.invalidateQueries({ queryKey: ['patients'] });
  };
  const saveExamination = useMutation({
    mutationFn: () => {
      const payload = {
        complaints: complaints || undefined,
        medicalHistory: medicalHistory || undefined,
        findings: findings || undefined,
        assessment: assessment || undefined,
        diagnoses: diagnosis.split(/[;\n]/).map((value) => value.trim()).filter(Boolean).map((description, index) => ({
          description,
          type: index === 0 ? 'PRIMARY' as const : 'SECONDARY' as const,
        })),
        treatmentPlan: treatmentPlan || undefined,
        followUpAt: followUpAt ? new Date(followUpAt).toISOString() : draft ? null : undefined,
        followUpInstructions: followUpInstructions || undefined,
        optionalFields: optionalFieldValues,
      };
      return draft
        ? apiPatch(`/examinations/${draft.id}`, payload)
        : apiPost('/examinations', { ...payload, visitId: selectedId });
    },
    onSuccess: () => {
      toast.success(t('clinical.toast.examSaved'));
      refreshClinical();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const finalizeExam = useMutation({
    mutationFn: () => apiPost(`/examinations/${draft!.id}/finalize`, {}),
    onSuccess: () => {
      toast.success(t('clinical.toast.examFinalized'));
      refreshClinical();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const appendAddendum = useMutation({
    mutationFn: () => apiPost(`/examinations/${finalizedExam!.id}/addenda`, { content: addendumContent.trim(), reason: t('clinical.addendumReason') }),
    onSuccess: () => {
      toast.success(t('clinical.toast.addendumAdded'));
      setAddendumContent('');
      refreshClinical();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const createPrescription = useMutation({
    mutationFn: () => {
      const items = rxItems.map((item) => ({
        ...(item.medicineId ? { medicineId: item.medicineId } : { customMedicineName: item.customMedicineName.trim(), form: item.form, strength: item.strength || undefined }),
        dose: item.dose.trim(),
        route: item.route || undefined,
        frequency: item.frequency.trim(),
        durationDays: item.durationDays ? Number(item.durationDays) : undefined,
        quantity: Number(item.quantity),
        instructions: item.instructions || undefined,
      }));
      if (amendTarget) {
        return apiPost(`/prescriptions/${amendTarget}/amend`, {
          reason: amendReason,
          notes: rxNotes || undefined,
          acknowledgeAllergies: allergyAcknowledged,
          items,
        });
      }
      return apiPost('/prescriptions', {
        visitId: selectedId,
        notes: rxNotes || undefined,
        acknowledgeAllergies: allergyAcknowledged,
        items,
      });
    },
    onSuccess: () => {
      toast.success(t(amendTarget ? 'clinical.toast.prescriptionAmended' : 'clinical.toast.prescriptionCreated'));
      setAmendTarget(null);
      setAmendReason('');
      setRxItems([{ ...EMPTY_RX_ITEM }]);
      setRxNotes('');
      setAllergyAcknowledged(false);
      refreshClinical();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const createLabRequest = useMutation({
    mutationFn: () => {
      if (!visit) throw new Error(t('clinical.visitNotSelected'));
      return apiPost('/laboratory/requests', {
        patientId: visit.patient.id,
        visitId: visit.id,
        priority: 'ROUTINE',
        items: selectedLabTests.map((labTestId) => ({ labTestId })),
      });
    },
    onSuccess: () => {
      toast.success(t('clinical.toast.labRequestCreated'));
      setSelectedLabTests([]);
      refreshClinical();
      queryClient.invalidateQueries({ queryKey: ['laboratory', 'requests'] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const completeVisit = useMutation({
    mutationFn: () =>
      apiPost(`/visits/${selectedId}/complete`, { acknowledgePendingServices: acknowledgePending }),
    onSuccess: () => {
      toast.success(t('clinical.toast.visitCompleted'));
      setSelectedId('');
      setAcknowledgePending(false);
      refreshClinical();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  function startAmendment(prescription: VisitDetail['prescriptions'][number]) {
    setAmendTarget(prescription.id);
    setAmendReason('');
    setRxNotes(prescription.notes ?? '');
    setAllergyAcknowledged(false);
    setRxItems(
      prescription.items
        .filter((item) => item.status !== 'CANCELLED')
        .map((item) => ({
          medicineId: item.medicineId ?? '',
          customMedicineName: item.customMedicineName ?? '',
          form: item.form ?? item.medicine?.form ?? 'TABLET',
          strength: item.strength ?? item.medicine?.strength ?? '',
          dose: item.dose,
          route: item.route ?? '',
          frequency: item.frequency,
          durationDays: item.durationDays?.toString() ?? '',
          quantity: item.quantity.toString(),
          instructions: item.instructions ?? '',
        })),
    );
  }

  const columns: Array<DataTableColumn<QueueVisit>> = [
    { key: 'visit', header: t('clinical.visit'), render: (row) => <span className="font-mono text-xs">{row.visitNumber}</span> },
    { key: 'patient', header: t('clinical.patient'), render: (row) => <div><p className="font-medium">{row.patient.firstName} {row.patient.lastName}</p><p className="font-mono text-xs text-slate-400">{row.patient.mrn}</p></div> },
    { key: 'priority', header: t('clinical.priority'), render: (row) => <Badge tone={priorityTones[row.priority] ?? 'neutral'}>{t(`reception.priority.${row.priority}`, row.priority)}</Badge> },
    { key: 'status', header: t('clinical.status'), render: (row) => <Badge tone="brand">{t(`appointments.status.${row.status}`, row.status)}</Badge> },
    { key: 'time', header: t('clinical.time'), render: (row) => formatDateTime(row.checkedInAt) },
    { key: 'action', header: t('clinical.operations'), render: (row) => <Button size="sm" variant="secondary" onClick={() => setSelectedId(row.id)}>{t('clinical.openVisit')}</Button> },
  ];

  return (
    <div>
      <PageHeader title={t('clinical.doctorDashboard')} subtitle={t('clinical.doctorSubtitle')} />
      <DataTable columns={columns} rows={queue.data ?? []} rowKey={(row) => row.id} loading={queue.isLoading} error={queue.error ? getErrorMessage(queue.error) : null} onRetry={() => queue.refetch()} emptyTitle={t('clinical.queueEmpty')} emptyAction={<Stethoscope className="h-8 w-8" />} />

      {selectedId && visitQuery.isLoading ? <p className="py-6 text-center text-slate-500">{t('clinical.loadingRecord')}</p> : null}
      {selectedId && visitQuery.error ? <p className="py-6 text-center text-danger-700">{getErrorMessage(visitQuery.error)}</p> : null}
      {visit ? (
        <div className="mt-6 space-y-4">
          <Card>
            <CardHeader
              title={`${visit.patient.firstName} ${visit.patient.lastName} — ${visit.patient.mrn}`}
              subtitle={`${t('clinical.visit')} ${visit.visitNumber} · ${t(`appointments.status.${visit.status}`, visit.status)}`}
              action={<Button variant="secondary" size="sm" onClick={() => setSelectedId('')}>{t('action.close')}</Button>}
            />
            <div className="grid gap-4 p-4 md:grid-cols-2">
              <section>
                <h3 className="mb-2 font-semibold">{t('clinical.allergiesTitle')}</h3>
                {visit.patient.allergies.length ? visit.patient.allergies.map((allergy) => (
                  <p key={allergy.id} className="mb-1 rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    {allergy.allergen} · {allergy.severity}{allergy.reaction ? ` · ${allergy.reaction}` : ''}
                  </p>
                )) : <p className="text-sm text-slate-500">{t('clinical.noAllergies')}</p>}
              </section>
              <section>
                <h3 className="mb-2 font-semibold">{t('clinical.recentVitals')}</h3>
                {unitsQuery.error ? <p className="mb-2 text-sm text-danger-700">{getErrorMessage(unitsQuery.error)}</p> : null}
                {visit.vitalSigns[0] ? (
                  <p className="text-sm leading-7 text-slate-700">
                    {t('clinical.bloodPressure')}: {visit.vitalSigns[0].bloodPressure ?? '—'} · {t('clinical.pulse')}: {visit.vitalSigns[0].pulse ?? '—'} ·
                    {t('clinical.temperature')}: {displayedTemperature}°{clinicalUnits.temperature} · {t('clinical.weight')}: {displayedWeight}{clinicalUnits.weight} ·
                    {t('clinical.height')}: {displayedHeight}{clinicalUnits.height} · {t('clinical.oxygen')}: {latestVitals?.oxygenSaturation ?? '—'}% ·
                    {t('clinical.recorded')}: {formatDateTime(latestVitals?.recordedAt)}
                  </p>
                ) : <p className="text-sm text-slate-500">{t('clinical.vitalsNotRecorded')}</p>}
              </section>
            </div>
          </Card>

          <Card>
            <CardHeader title={t('clinical.examTitle')} subtitle={draft ? t('clinical.examDraft').replace('{id}', draft.id) : finalizedExam ? t('clinical.examFinalized') : t('clinical.examNew')} />
            <div className="grid gap-4 p-4 md:grid-cols-2">
              <Field label={t('clinical.complaint')}><Textarea disabled={Boolean(finalizedExam)} value={complaints} onChange={(event) => setComplaints(event.target.value)} /></Field>
              <Field label={t('clinical.medicalHistory')}><Textarea disabled={Boolean(finalizedExam)} value={medicalHistory} onChange={(event) => setMedicalHistory(event.target.value)} /></Field>
              <Field label={t('clinical.findings')}><Textarea disabled={Boolean(finalizedExam)} value={findings} onChange={(event) => setFindings(event.target.value)} /></Field>
              <Field label={t('clinical.diagnosis')}><Input disabled={Boolean(finalizedExam)} value={diagnosis} onChange={(event) => setDiagnosis(event.target.value)} /></Field>
              <Field label={t('clinical.assessment')}><Textarea disabled={Boolean(finalizedExam)} value={assessment} onChange={(event) => setAssessment(event.target.value)} /></Field>
              <Field label={t('clinical.treatmentPlan')}><Textarea disabled={Boolean(finalizedExam)} value={treatmentPlan} onChange={(event) => setTreatmentPlan(event.target.value)} /></Field>
              <Field label={t('clinical.followUpTime')}><Input disabled={Boolean(finalizedExam)} type="datetime-local" value={followUpAt} onChange={(event) => setFollowUpAt(event.target.value)} /></Field>
              <Field label={t('clinical.followUpInstructions')}><Textarea disabled={Boolean(finalizedExam)} value={followUpInstructions} onChange={(event) => setFollowUpInstructions(event.target.value)} /></Field>
              {(examinationFieldsQuery.data ?? []).map((field) => (
                <Field key={field.key} label={field.label}>
                  <Textarea
                    disabled={Boolean(finalizedExam)}
                    value={optionalFieldValues[field.key] ?? ''}
                    onChange={(event) => setOptionalFieldValues((current) => ({ ...current, [field.key]: event.target.value }))}
                  />
                </Field>
              ))}
              {examinationFieldsQuery.error ? <p className="text-sm text-danger-700">{getErrorMessage(examinationFieldsQuery.error)}</p> : null}
            </div>
            <div className="flex flex-wrap gap-2 px-4 pb-4">
              {!finalizedExam ? <Button loading={saveExamination.isPending} onClick={() => saveExamination.mutate()}>{draft ? t('clinical.saveChanges') : t('clinical.saveDraft')}</Button> : null}
              {draft && can('examinations.approve') ? <Button variant="secondary" loading={finalizeExam.isPending} onClick={() => finalizeExam.mutate()}>{t('clinical.finalizeExam')}</Button> : null}
              {finalizedExam && can('examinations.edit') ? (
                <div className="flex w-full flex-col gap-2 sm:flex-row">
                  <Field label={t('clinical.addendum')}><Textarea value={addendumContent} onChange={(event) => setAddendumContent(event.target.value)} /></Field>
                  <Button variant="secondary" disabled={!addendumContent.trim()} loading={appendAddendum.isPending} onClick={() => appendAddendum.mutate()}>{t('clinical.addToAddendum')}</Button>
                </div>
              ) : null}
            </div>
            {finalizedExam?.addenda.length ? <div className="border-t p-4"><h4 className="mb-2 font-semibold">{t('clinical.addendaHistory')}</h4>{finalizedExam.addenda.map((item) => <p key={item.id} className="text-sm">{item.content} — {formatDateTime(item.createdAt)}</p>)}</div> : null}
          </Card>

          <Card>
            <CardHeader title={t('clinical.prescriptions')} subtitle={t('clinical.prescriptionsSubtitle')} />
            <div className="space-y-3 p-4">
              {visit.prescriptions.map((prescription) => (
                <div key={prescription.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
                  <div>
                    <p className="font-medium">{prescription.prescriptionNumber} · {t(`dispense.status.${prescription.status}`, prescription.status)}</p>
                    <p className="text-xs text-slate-500">{prescription.items.filter((item) => item.status !== 'CANCELLED').map((item) => item.medicine?.brandName ?? item.medicine?.genericName ?? item.customMedicineName).filter(Boolean).join('، ')}</p>
                    {prescription.amendments.map((amendment) => <p key={amendment.id} className="text-xs text-slate-500">{t('clinical.amendment').replace('{version}', String(amendment.version)).replace('{reason}', amendment.reason).replace('{author}', amendment.author.fullName)}</p>)}
                  </div>
                  <div className="flex gap-2">
                    {can('prescriptions.print') ? <Button size="sm" variant="secondary" onClick={() => window.open(`/prescriptions/${prescription.id}/print`, '_blank', 'noopener')}>{t('action.print')}</Button> : null}
                    {can('prescriptions.edit') && !['DISPENSED', 'CANCELLED'].includes(prescription.status) ? <Button size="sm" variant="secondary" onClick={() => startAmendment(prescription)}>{t('clinical.amendPrescription')}</Button> : null}
                  </div>
                </div>
              ))}
              {can('prescriptions.create') ? (
                <div className="space-y-4 rounded-lg border border-brand-200 bg-brand-50/40 p-4">
                  <h4 className="font-semibold">{amendTarget ? t('clinical.saveAmendment') : t('clinical.newPrescription')}</h4>
                  {amendTarget ? <Field label={t('clinical.amendReason')} required><Input value={amendReason} onChange={(event) => setAmendReason(event.target.value)} /></Field> : null}
                  {rxItems.map((item, index) => (
                    <div key={index} className="grid gap-3 rounded bg-white p-3 md:grid-cols-3">
                      <Field label={t('clinical.medicineFromCatalog')}>
                        <Select value={item.medicineId} onChange={(event) => setRxItems((current) => current.map((row, i) => i === index ? { ...row, medicineId: event.target.value, customMedicineName: '' } : row))}>
                          <option value="">{t('clinical.manualEntry')}</option>
                          {(medicineQuery.data?.items ?? []).map((medicine) => <option key={medicine.id} value={medicine.id}>{medicine.brandName ?? medicine.genericName} {medicine.strength ?? ''}</option>)}
                        </Select>
                      </Field>
                      {index === 0 && medicineQuery.error ? <p className="text-sm text-danger-700">{getErrorMessage(medicineQuery.error)}</p> : null}
                      {!item.medicineId ? <Field label={t('clinical.medicineName')} required><Input value={item.customMedicineName} onChange={(event) => setRxItems((current) => current.map((row, i) => i === index ? { ...row, customMedicineName: event.target.value } : row))} /></Field> : null}
                      {!item.medicineId ? (
                        <>
                          <Field label={t('clinical.medicineForm')} required>
                            <Select value={item.form} onChange={(event) => setRxItems((current) => current.map((row, i) => i === index ? { ...row, form: event.target.value as MedicineForm } : row))}>
                              {MEDICINE_FORMS.map((form) => <option key={form} value={form}>{t(`medicines.form.${form}`, form)}</option>)}
                            </Select>
                          </Field>
                          <Field label={t('clinical.medicineStrength')}><Input value={item.strength} onChange={(event) => setRxItems((current) => current.map((row, i) => i === index ? { ...row, strength: event.target.value } : row))} /></Field>
                        </>
                      ) : null}
                      <Field label={t('clinical.dose')} required><Input value={item.dose} onChange={(event) => setRxItems((current) => current.map((row, i) => i === index ? { ...row, dose: event.target.value } : row))} /></Field>
                      <Field label={t('clinical.route')}><Input value={item.route} placeholder={t('clinical.routeOral')} onChange={(event) => setRxItems((current) => current.map((row, i) => i === index ? { ...row, route: event.target.value } : row))} /></Field>
                      <Field label={t('clinical.frequency')} required><Input value={item.frequency} onChange={(event) => setRxItems((current) => current.map((row, i) => i === index ? { ...row, frequency: event.target.value } : row))} placeholder={t('clinical.frequencyPlaceholder')} /></Field>
                      <Field label={t('clinical.durationDays')}><Input type="number" min="1" value={item.durationDays} onChange={(event) => setRxItems((current) => current.map((row, i) => i === index ? { ...row, durationDays: event.target.value } : row))} /></Field>
                      <Field label={t('clinical.quantity')} required><Input type="number" min="1" value={item.quantity} onChange={(event) => setRxItems((current) => current.map((row, i) => i === index ? { ...row, quantity: event.target.value } : row))} /></Field>
                      <Field label={t('clinical.instructions')}><Input value={item.instructions} onChange={(event) => setRxItems((current) => current.map((row, i) => i === index ? { ...row, instructions: event.target.value } : row))} /></Field>
                      {rxItems.length > 1 ? <Button size="sm" variant="ghost" onClick={() => setRxItems((current) => current.filter((_, i) => i !== index))}>{t('clinical.removeItem')}</Button> : null}
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setRxItems((current) => [...current, { ...EMPTY_RX_ITEM }])}>{t('clinical.addMedicine')}</Button>
                    <Field label={t('clinical.prescriptionNotes')}><Input value={rxNotes} onChange={(event) => setRxNotes(event.target.value)} /></Field>
                  </div>
                  {visit.patient.allergies.length ? (
                    <label className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                      <input type="checkbox" checked={allergyAcknowledged} onChange={(event) => setAllergyAcknowledged(event.target.checked)} />
                      {t('clinical.allergyAcknowledgement').replace('{allergies}', visit.patient.allergies.map((item) => item.allergen).join('، '))}
                    </label>
                  ) : null}
                  <Button
                    loading={createPrescription.isPending}
                    disabled={rxItems.some((item) => (!item.medicineId && !item.customMedicineName.trim()) || !item.dose.trim() || !item.frequency.trim() || Number(item.quantity) < 1 || (amendTarget && !amendReason.trim()))}
                    onClick={() => createPrescription.mutate()}
                  >
                    {amendTarget ? t('clinical.saveAmendment') : t('clinical.createPrescription')}
                  </Button>
                  {amendTarget ? <Button variant="ghost" onClick={() => { setAmendTarget(null); setRxItems([{ ...EMPTY_RX_ITEM }]); setAmendReason(''); }}>{t('clinical.cancelAmendment')}</Button> : null}
                </div>
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader title={t('clinical.labRequests')} />
            <div className="space-y-3 p-4">
              {visit.labRequests.map((request) => (
                <div key={request.id} className="rounded border p-3">
                  <p className="font-medium">{request.requestNumber} · {t(`laboratory.requestStatus.${request.status}`, request.status)}</p>
                  {request.items.map((item) => <p key={item.id} className="text-sm text-slate-600">{item.labTest.name} — {t(`laboratory.itemStatus.${item.status}`, item.status)}</p>)}
                  {can('laboratory.print') ? <Button size="sm" variant="secondary" onClick={() => window.open(`/laboratory/requests/${request.id}/print`, '_blank', 'noopener')}>{t('clinical.printReport')}</Button> : null}
                </div>
              ))}
              {can('laboratory.create') ? (
                <div className="rounded-lg border border-surface-border p-3">
                  <p className="mb-2 font-semibold">{t('clinical.newLabTest')}</p>
                  {labTestQuery.error ? <p className="text-sm text-danger-700">{getErrorMessage(labTestQuery.error)}</p> : null}
                  {(labTestQuery.data?.items ?? []).map((test) => (
                    <label key={test.id} className="flex items-center justify-between border-b py-2 text-sm">
                      <span>{test.name} · {formatCurrency(Number(test.price))}</span>
                      <input type="checkbox" checked={selectedLabTests.includes(test.id)} onChange={(event) => setSelectedLabTests((current) => event.target.checked ? [...current, test.id] : current.filter((id) => id !== test.id))} />
                    </label>
                  ))}
                  <Button className="mt-3" size="sm" disabled={selectedLabTests.length === 0} loading={createLabRequest.isPending} onClick={() => createLabRequest.mutate()}>{t('clinical.submitLabRequest')}</Button>
                </div>
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader title={t('clinical.diagnosticServices')} action={<Link className="btn-secondary btn-sm" to="/diagnostics">{t('clinical.manageServices')}</Link>} />
            <div className="space-y-2 p-4">
              {visit.diagnosticServices.map((service) => <p key={service.id} className="text-sm">{service.serviceName} · {t(`diagnostics.status.${service.status}`, service.status)}{service.result ? ` · ${service.result}` : ''}</p>)}
              {visit.diagnosticServices.length === 0 ? <p className="text-sm text-slate-500">{t('clinical.noServiceRecorded')}</p> : null}
            </div>
          </Card>

          <Card>
            <CardHeader title={t('clinical.completeVisit')} subtitle={t('clinical.pendingServicesSubtitle')} />
            <div className="space-y-3 p-4">
              {hasPending ? (
                <div className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                  {t('clinical.pendingServices').replace('{labs}', String(pendingLabCount)).replace('{services}', String(pendingDiagnosticCount))}
                  <label className="mt-2 flex items-center gap-2">
                    <input type="checkbox" checked={acknowledgePending} onChange={(event) => setAcknowledgePending(event.target.checked)} />
                    {t('clinical.acknowledgePending')}
                  </label>
                </div>
              ) : <p className="text-sm text-slate-600">{t('clinical.noPendingServices')}</p>}
              {can('examinations.approve') ? <Button disabled={!finalizedExam || (hasPending && !acknowledgePending)} loading={completeVisit.isPending} onClick={() => completeVisit.mutate()}>{t('clinical.completeVisit')}</Button> : null}
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
