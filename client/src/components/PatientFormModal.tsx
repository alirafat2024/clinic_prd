import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { patientCreateSchema, type PatientCreateInput, GENDERS, AGE_UNITS } from '@clinic/shared';
import { Button, Field, Input, Modal, Select, Textarea } from './ui';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { apiPost, getErrorMessage } from '../lib/api';

export interface CreatedPatient {
  id: string;
  mrn: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
}

export function PatientFormModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (patient: CreatedPatient) => void;
}) {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<PatientCreateInput>({
    resolver: zodResolver(patientCreateSchema),
    defaultValues: { gender: 'UNKNOWN', ageUnit: 'YEARS' },
  });

  const mutation = useMutation({
    mutationFn: (values: PatientCreateInput) => apiPost<CreatedPatient>('/patients', values),
    onSuccess: (patient) => {
      toast.success(t('patients.created'));
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      reset({ gender: 'UNKNOWN', ageUnit: 'YEARS' });
      onCreated?.(patient);
      onClose();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  function handleClose() {
    if (mutation.isPending) return;
    reset({ gender: 'UNKNOWN', ageUnit: 'YEARS' });
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={t('patients.new')}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={mutation.isPending}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" form="patient-form" loading={mutation.isPending}>
            {t('action.save')}
          </Button>
        </>
      }
    >
      <form id="patient-form" onSubmit={handleSubmit((values) => mutation.mutate(values))} className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
        <Field label={t('patients.firstName')} htmlFor="firstName" error={errors.firstName?.message} required>
          <Input id="firstName" invalid={Boolean(errors.firstName)} {...register('firstName')} />
        </Field>
        <Field label={t('patients.lastName')} htmlFor="lastName" error={errors.lastName?.message} required>
          <Input id="lastName" invalid={Boolean(errors.lastName)} {...register('lastName')} />
        </Field>
        <Field label={t('patients.fatherName')} htmlFor="fatherName">
          <Input id="fatherName" {...register('fatherName')} />
        </Field>
        <Field label={t('patients.gender')} htmlFor="gender">
          <Select id="gender" {...register('gender')}>
            {GENDERS.map((gender) => (
              <option key={gender} value={gender}>
                {t(`patients.gender.${gender}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('patients.dateOfBirth')} htmlFor="dateOfBirth" hint={t('common.optional')}>
          <Input id="dateOfBirth" type="date" {...register('dateOfBirth')} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('patients.approximateAge')} htmlFor="approximateAge">
            <Input id="approximateAge" type="number" min={0} max={150} {...register('approximateAge')} />
          </Field>
          <Field label={t('patients.ageUnit')} htmlFor="ageUnit">
            <Select id="ageUnit" {...register('ageUnit')}>
              {AGE_UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {t(`patients.ageUnit.${unit}`)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label={t('patients.phone')} htmlFor="phone" error={errors.phone?.message} required>
          <Input id="phone" invalid={Boolean(errors.phone)} {...register('phone')} />
        </Field>
        <Field label={t('patients.emergencyContact')} htmlFor="emergencyContactPhone">
          <Input id="emergencyContactPhone" {...register('emergencyContactPhone')} />
        </Field>
        <Field label={t('patients.address')} htmlFor="address" className="sm:col-span-2">
          <Input id="address" {...register('address')} />
        </Field>
        <Field label={t('patients.notes')} htmlFor="notes" className="sm:col-span-2">
          <Textarea id="notes" {...register('notes')} />
        </Field>
        <p className="text-xs text-slate-400 sm:col-span-2">{t('patients.identityRequired')}</p>
      </form>
    </Modal>
  );
}
