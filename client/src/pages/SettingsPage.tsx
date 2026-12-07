import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Save, Trash2 } from 'lucide-react';
import type { ClinicSettingsDto } from '@clinic/shared';
import { PageHeader } from '../components/PageHeader';
import { Button, Card, CardHeader, Field, Input, LoadingBlock } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { apiGet, apiPatch, getErrorMessage } from '../lib/api';

type EditableSettings = {
  clinicName: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  licenseNumber: string;
  defaultCurrency: string;
  secondaryCurrency: string;
  defaultExchangeRate: string;
  timezone: string;
  defaultLanguage: string;
  vitalUnits: ClinicSettingsDto['vitalUnits'];
  examinationFields: ClinicSettingsDto['examinationFields'];
  patientPrefix: string;
  invoicePrefix: string;
  visitPrefix: string;
  receiptPrefix: string;
  prescriptionPrefix: string;
  labPrefix: string;
  purchasePrefix: string;
  payrollPrefix: string;
};

const EMPTY: EditableSettings = {
  clinicName: '',
  address: '',
  phone: '',
  email: '',
  website: '',
  licenseNumber: '',
  defaultCurrency: 'AFN',
  secondaryCurrency: 'USD',
  defaultExchangeRate: '1',
  timezone: 'Asia/Kabul',
  defaultLanguage: 'fa-AF',
  vitalUnits: { temperature: 'C', weight: 'kg', height: 'cm' },
  examinationFields: [],
  patientPrefix: 'MRN',
  invoicePrefix: 'INV',
  visitPrefix: 'VST',
  receiptPrefix: 'RCP',
  prescriptionPrefix: 'RX',
  labPrefix: 'LAB',
  purchasePrefix: 'PO',
  payrollPrefix: 'PAY',
};

function toEditable(settings: ClinicSettingsDto): EditableSettings {
  return {
    clinicName: settings.clinicName,
    address: settings.address ?? '',
    phone: settings.phone ?? '',
    email: settings.email ?? '',
    website: settings.website ?? '',
    licenseNumber: settings.licenseNumber ?? '',
    defaultCurrency: settings.defaultCurrency,
    secondaryCurrency: settings.secondaryCurrency,
    defaultExchangeRate: settings.defaultExchangeRate,
    timezone: settings.timezone,
    defaultLanguage: settings.defaultLanguage,
    vitalUnits: settings.vitalUnits,
    examinationFields: settings.examinationFields,
    patientPrefix: settings.patientPrefix,
    invoicePrefix: settings.invoicePrefix,
    visitPrefix: settings.visitPrefix,
    receiptPrefix: settings.receiptPrefix,
    prescriptionPrefix: settings.prescriptionPrefix,
    labPrefix: settings.labPrefix,
    purchasePrefix: settings.purchasePrefix,
    payrollPrefix: settings.payrollPrefix,
  };
}

export default function SettingsPage() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<EditableSettings>(EMPTY);

  const settingsQuery = useQuery({ queryKey: ['settings'], queryFn: () => apiGet<ClinicSettingsDto>('/settings') });

  useEffect(() => {
    if (settingsQuery.data) setForm(toEditable(settingsQuery.data));
  }, [settingsQuery.data]);

  const mutation = useMutation({
    mutationFn: () =>
      apiPatch<ClinicSettingsDto>('/settings', {
        ...form,
        defaultExchangeRate: Number(form.defaultExchangeRate) || 1,
      }),
    onSuccess: (updated) => {
      toast.success(t('settings.saved'));
      queryClient.setQueryData(['settings'], updated);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  if (settingsQuery.isLoading) return <LoadingBlock label={t('common.loading')} />;
  if (settingsQuery.error) {
    return <div className="card p-6 text-center text-sm text-danger-700">{getErrorMessage(settingsQuery.error)}</div>;
  }

  const editable = can('settings.edit');

  function update<K extends keyof EditableSettings>(key: K, value: EditableSettings[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div>
      <PageHeader
        title={t('settings.title')}
        actions={
          editable ? (
            <Button icon={<Save className="h-4 w-4" />} loading={mutation.isPending} onClick={() => mutation.mutate()}>
              {t('action.save')}
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={t('settings.clinic')} />
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
            <Field label={t('settings.clinicName')} className="sm:col-span-2">
              <Input disabled={!editable} value={form.clinicName} onChange={(event) => update('clinicName', event.target.value)} />
            </Field>
            <Field label={t('settings.address')} className="sm:col-span-2">
              <Input disabled={!editable} value={form.address} onChange={(event) => update('address', event.target.value)} />
            </Field>
            <Field label={t('settings.phone')}>
              <Input disabled={!editable} value={form.phone} onChange={(event) => update('phone', event.target.value)} />
            </Field>
            <Field label={t('settings.email')}>
              <Input disabled={!editable} value={form.email} onChange={(event) => update('email', event.target.value)} />
            </Field>
            <Field label={t('settings.website')}>
              <Input disabled={!editable} value={form.website} onChange={(event) => update('website', event.target.value)} />
            </Field>
            <Field label={t('settings.licenseNumber')}>
              <Input disabled={!editable} value={form.licenseNumber} onChange={(event) => update('licenseNumber', event.target.value)} />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title={t('settings.finance')} />
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
            <Field label={t('settings.defaultCurrency')}>
              <select disabled={!editable} className="input" value={form.defaultCurrency} onChange={(event) => update('defaultCurrency', event.target.value)}>
                <option value="AFN">AFN</option>
                <option value="USD">USD</option>
              </select>
            </Field>
            <Field label={t('settings.secondaryCurrency')}>
              <select disabled={!editable} className="input" value={form.secondaryCurrency} onChange={(event) => update('secondaryCurrency', event.target.value)}>
                <option value="AFN">AFN</option>
                <option value="USD">USD</option>
              </select>
            </Field>
            <Field label={t('settings.exchangeRate')}>
              <Input disabled={!editable} type="number" min="0" step="0.0001" value={form.defaultExchangeRate} onChange={(event) => update('defaultExchangeRate', event.target.value)} />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title={t('settings.localization')} />
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
            <Field label={t('settings.timezone')}>
              <Input disabled={!editable} value={form.timezone} onChange={(event) => update('timezone', event.target.value)} />
            </Field>
            <Field label={t('settings.defaultLanguage')}>
              <select disabled={!editable} className="input" value={form.defaultLanguage} onChange={(event) => update('defaultLanguage', event.target.value)}>
                <option value="fa-AF">{t('language.fa')}</option>
                <option value="ps-AF">{t('language.ps')}</option>
                <option value="en">{t('language.en')}</option>
              </select>
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title={t('settings.vitalUnits')} />
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-3">
            <Field label={t('settings.temperature')}>
              <select disabled={!editable} className="input" value={form.vitalUnits.temperature} onChange={(event) => update('vitalUnits', { ...form.vitalUnits, temperature: event.target.value as 'C' | 'F' })}>
                <option value="C">°C</option><option value="F">°F</option>
              </select>
            </Field>
            <Field label={t('settings.weight')}>
              <select disabled={!editable} className="input" value={form.vitalUnits.weight} onChange={(event) => update('vitalUnits', { ...form.vitalUnits, weight: event.target.value as 'kg' | 'lb' })}>
                <option value="kg">kg</option><option value="lb">lb</option>
              </select>
            </Field>
            <Field label={t('settings.height')}>
              <select disabled={!editable} className="input" value={form.vitalUnits.height} onChange={(event) => update('vitalUnits', { ...form.vitalUnits, height: event.target.value as 'cm' | 'in' })}>
                <option value="cm">cm</option><option value="in">in</option>
              </select>
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader
            title={t('settings.examinationFields')}
            subtitle={t('settings.examinationFieldsSubtitle')}
            action={editable ? (
              <Button
                size="sm"
                variant="secondary"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => update('examinationFields', [...form.examinationFields, { key: '', label: '' }])}
                disabled={form.examinationFields.length >= 20}
              >
                {t('settings.addField')}
              </Button>
            ) : null}
          />
          <div className="space-y-3 p-4">
            {form.examinationFields.map((field, index) => (
              <div key={`${field.key}-${index}`} className="flex items-end gap-2">
                <Field label={t('settings.fieldIdentifier')} className="flex-1">
                  <Input
                    disabled={!editable}
                    value={field.key}
                    onChange={(event) => update('examinationFields', form.examinationFields.map((item, i) => i === index ? { ...item, key: event.target.value } : item))}
                  />
                </Field>
                <Field label={t('settings.displayLabel')} className="flex-1">
                  <Input
                    disabled={!editable}
                    value={field.label}
                    onChange={(event) => update('examinationFields', form.examinationFields.map((item, i) => i === index ? { ...item, label: event.target.value } : item))}
                  />
                </Field>
                {editable ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t('settings.removeField')}
                    onClick={() => update('examinationFields', form.examinationFields.filter((_, i) => i !== index))}
                  >
                    <Trash2 className="h-4 w-4 text-danger-600" />
                  </Button>
                ) : null}
              </div>
            ))}
            {form.examinationFields.length === 0 ? <p className="text-sm text-slate-500">{t('settings.noExtraFields')}</p> : null}
          </div>
        </Card>

        <Card>
          <CardHeader title={t('settings.numbering')} />
          <div className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
            <Field label={t('patients.mrn')}>
              <Input disabled={!editable} value={form.patientPrefix} onChange={(event) => update('patientPrefix', event.target.value)} />
            </Field>
            <Field label={t('billing.invoice', 'Invoice')}>
              <Input disabled={!editable} value={form.invoicePrefix} onChange={(event) => update('invoicePrefix', event.target.value)} />
            </Field>
            <Field label={t('reception.title')}>
              <Input disabled={!editable} value={form.visitPrefix} onChange={(event) => update('visitPrefix', event.target.value)} />
            </Field>
            <Field label={t('billing.receipt', 'Receipt')}>
              <Input disabled={!editable} value={form.receiptPrefix} onChange={(event) => update('receiptPrefix', event.target.value)} />
            </Field>
            <Field label={t('prescriptions.title', 'Prescription')}>
              <Input disabled={!editable} value={form.prescriptionPrefix} onChange={(event) => update('prescriptionPrefix', event.target.value)} />
            </Field>
            <Field label={t('laboratory.title', 'Laboratory')}>
              <Input disabled={!editable} value={form.labPrefix} onChange={(event) => update('labPrefix', event.target.value)} />
            </Field>
            <Field label={t('purchases.title', 'Purchase')}>
              <Input disabled={!editable} value={form.purchasePrefix} onChange={(event) => update('purchasePrefix', event.target.value)} />
            </Field>
            <Field label={t('payroll.title', 'Payroll')}>
              <Input disabled={!editable} value={form.payrollPrefix} onChange={(event) => update('payrollPrefix', event.target.value)} />
            </Field>
          </div>
        </Card>
      </div>
    </div>
  );
}
