import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import type { PatientOption } from '../hooks/useLookups';
import { useDoctors, usePatientSearch } from '../hooks/useLookups';
import { Button, Field, Input, Modal, Select, Textarea } from './ui';
import { PatientFormModal } from './PatientFormModal';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { apiPost, getErrorMessage } from '../lib/api';
import { toDateTimeInputValue } from '../lib/format';

export function AppointmentFormModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();
  const doctors = useDoctors(open);

  const [patient, setPatient] = useState<PatientOption | null>(null);
  const [patientTerm, setPatientTerm] = useState('');
  const [newPatientOpen, setNewPatientOpen] = useState(false);
  const [doctorId, setDoctorId] = useState('');
  const [scheduledAt, setScheduledAt] = useState(toDateTimeInputValue(new Date()));
  const [durationMinutes, setDurationMinutes] = useState('15');
  const [reason, setReason] = useState('');
  const [isEmergency, setIsEmergency] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patientSearch = usePatientSearch(patientTerm, open && !patient);

  const mutation = useMutation({
    mutationFn: () =>
      apiPost('/appointments', {
        patientId: patient?.id,
        doctorId: doctorId || undefined,
        scheduledAt: new Date(scheduledAt).toISOString(),
        durationMinutes: Number(durationMinutes),
        reason: reason.trim() || undefined,
        isEmergency,
      }),
    onSuccess: () => {
      toast.success(t('appointments.created'));
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      resetAndClose();
    },
    onError: (err) => setError(getErrorMessage(err)),
  });

  function resetAndClose() {
    setPatient(null);
    setPatientTerm('');
    setDoctorId('');
    setScheduledAt(toDateTimeInputValue(new Date()));
    setDurationMinutes('15');
    setReason('');
    setIsEmergency(false);
    setError(null);
    onClose();
  }

  function submit() {
    setError(null);
    if (!patient) {
      setError(t('appointments.patient') + ' — ' + t('common.required'));
      return;
    }
    mutation.mutate();
  }

  return (
    <>
      <Modal
        open={open}
        onClose={resetAndClose}
        title={t('appointments.new')}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={resetAndClose} disabled={mutation.isPending}>
              {t('action.cancel')}
            </Button>
            <Button onClick={submit} loading={mutation.isPending}>
              {t('action.save')}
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
                {patientSearch.data && patientSearch.data.items.length > 0 && patientTerm.length >= 2 ? (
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
            <Field label={t('appointments.scheduledAt')} required>
              <Input type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} />
            </Field>
            <Field label={t('appointments.duration')}>
              <Input type="number" min={5} max={240} value={durationMinutes} onChange={(event) => setDurationMinutes(event.target.value)} />
            </Field>
            <Field label={t('appointments.emergency')}>
              <label className="flex items-center gap-2 pt-2 text-sm text-slate-700">
                <input type="checkbox" checked={isEmergency} onChange={(event) => setIsEmergency(event.target.checked)} />
                {t('appointments.emergency')}
              </label>
            </Field>
          </div>

          <Field label={t('appointments.reason')}>
            <Textarea value={reason} onChange={(event) => setReason(event.target.value)} />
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
