import { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Trash2 } from 'lucide-react';
import { z } from 'zod';
import { BILL_ITEM_TYPES, CURRENCIES, type BillCreateInput, type PaginatedResult } from '@clinic/shared';
import { Button, Field, Input, Modal, Select, Textarea } from '../ui';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { usePatientSearch, type PatientOption } from '../../hooks/useLookups';
import { apiGet, apiPost, getErrorMessage } from '../../lib/api';
import { formatCurrency } from '../../lib/format';

const lineSchema = z.object({
  itemType: z.enum(BILL_ITEM_TYPES),
  description: z.string().trim().min(1).max(200),
  quantity: z.coerce.number().min(0.01).max(100_000),
  unitPrice: z.coerce.number().min(0).max(10_000_000),
  discount: z.coerce.number().min(0).max(10_000_000),
  diagnosticServiceRequestId: z.string().optional(),
});

const formSchema = z.object({
  patientId: z.string().min(1),
  visitId: z.string().optional(),
  currency: z.enum(CURRENCIES),
  discountAmount: z.coerce.number().min(0),
  isEmergency: z.boolean(),
  notes: z.string().max(1000).optional(),
  items: z.array(lineSchema).min(1),
});

type FormValues = z.infer<typeof formSchema>;

function makeEmpty(): FormValues {
  return {
    patientId: '',
    visitId: '',
    currency: 'AFN',
    discountAmount: 0,
    isEmergency: false,
    notes: '',
    items: [{ itemType: 'CONSULTATION', description: '', quantity: 1, unitPrice: 0, discount: 0 }],
  };
}

interface BillableDiagnosticRequest {
  id: string;
  serviceName: string;
  fee: string;
  currency: 'AFN' | 'USD';
  status: string;
  visit: { id: string; visitNumber: string };
  billItem: { id: string } | null;
}

function lineTotal(item?: { quantity?: unknown; unitPrice?: unknown; discount?: unknown }): number {
  const qty = Number(item?.quantity) || 0;
  const price = Number(item?.unitPrice) || 0;
  const disc = Number(item?.discount) || 0;
  return Math.max(0, qty * price - disc);
}

function PatientPicker({ onSelect, error }: { onSelect: (patient: PatientOption) => void; error?: string }) {
  const { t } = useLanguage();
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const { data, isFetching } = usePatientSearch(term, open);

  return (
    <Field label={t('billing.patient')} error={error} required>
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input
          value={term}
          className="ps-9"
          placeholder={t('billing.selectPatient')}
          onChange={(event) => {
            setTerm(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
        />
        {open && term.trim().length >= 2 ? (
          <div className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-surface-border bg-white shadow-pop">
            {isFetching ? <p className="p-3 text-xs text-slate-400">{t('common.loading')}</p> : null}
            {!isFetching && (data?.items.length ?? 0) === 0 ? (
              <p className="p-3 text-xs text-slate-400">{t('common.noResults')}</p>
            ) : null}
            {data?.items.map((patient) => (
              <button
                key={patient.id}
                type="button"
                className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-start text-sm hover:bg-surface-muted"
                onClick={() => {
                  onSelect(patient);
                  setTerm(`${patient.firstName} ${patient.lastName} · ${patient.mrn}`);
                  setOpen(false);
                }}
              >
                <span className="font-medium text-slate-700">
                  {patient.firstName} {patient.lastName}
                </span>
                <span className="text-xs text-slate-400">
                  {patient.mrn}
                  {patient.phone ? ` · ${patient.phone}` : ''}
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </Field>
  );
}

export function BillFormModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (billId: string) => void;
}) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: makeEmpty() });

  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const patientId = watch('patientId');
  const visitId = watch('visitId');
  const currency = watch('currency');
  const items = watch('items');

  const diagnosticRequests = useQuery({
    queryKey: ['diagnostics', 'billable', patientId],
    enabled: open && Boolean(patientId) && can('diagnostics.view'),
    queryFn: () =>
      apiGet<PaginatedResult<BillableDiagnosticRequest>>('/diagnostics/requests', {
        params: { page: 1, pageSize: 100, patientId, status: 'COMPLETED' },
      }),
  });

  useEffect(() => {
    if (open) reset(makeEmpty());
  }, [open, reset]);

  const mutation = useMutation({
    mutationFn: (values: FormValues) => {
      const selectedDiagnosticRequests = values.items
        .map((item) => item.diagnosticServiceRequestId)
        .filter((id): id is string => Boolean(id));
      const invalidDiagnostic = (diagnosticRequests.data?.items ?? []).find(
        (request) => selectedDiagnosticRequests.includes(request.id) && request.currency !== values.currency,
      );
      if (invalidDiagnostic) {
        throw new Error(t('billing.changeCurrency').replace('{currency}', invalidDiagnostic.currency));
      }
      const payload: BillCreateInput = {
        patientId: values.patientId,
        visitId: values.visitId || undefined,
        currency: values.currency,
        discountAmount: values.discountAmount,
        isEmergency: values.isEmergency,
        notes: values.notes?.trim() ? values.notes.trim() : undefined,
        items: values.items.map((item) => ({
          itemType: item.itemType,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          discount: item.discount,
          diagnosticServiceRequestId: item.diagnosticServiceRequestId || undefined,
        })),
      };
      return apiPost<{ id: string }>('/billing/bills', payload);
    },
    onSuccess: (bill) => {
      toast.success(t('billing.created'));
      queryClient.invalidateQueries({ queryKey: ['billing'] });
      onCreated?.(bill.id);
      onClose();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  function handleClose() {
    if (mutation.isPending) return;
    onClose();
  }

  const subtotal = (items ?? []).reduce((sum, item) => sum + lineTotal(item), 0);
  const total = Math.max(0, subtotal - (Number(watch('discountAmount')) || 0));

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={t('billing.new')}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={mutation.isPending}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" form="bill-form" loading={mutation.isPending}>
            {t('action.create')}
          </Button>
        </>
      }
    >
      <form id="bill-form" onSubmit={handleSubmit((values) => mutation.mutate(values))} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <PatientPicker
            onSelect={(patient) => {
              if (patient.id !== patientId) {
                setValue('visitId', '');
                setValue('items', [{ itemType: 'CONSULTATION', description: '', quantity: 1, unitPrice: 0, discount: 0 }]);
              }
              setValue('patientId', patient.id, { shouldValidate: true });
            }}
            error={errors.patientId?.message}
          />
          <Field label={t('billing.currency')} htmlFor="bill-currency">
            <Select id="bill-currency" {...register('currency')}>
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field label={t('billing.notes')} htmlFor="bill-notes">
          <Textarea id="bill-notes" {...register('notes')} />
        </Field>

        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" className="h-4 w-4 rounded border-slate-300" {...register('isEmergency')} />
          {t('billing.isEmergency')}
        </label>

        {can('diagnostics.view') && patientId ? (
          <section className="rounded-lg border border-surface-border p-3">
            <h3 className="text-sm font-semibold text-slate-700">{t('billing.completedDiagnosticServices')}</h3>
            <p className="mb-2 text-xs text-slate-500">{t('billing.diagnosticServiceHelp')}</p>
            {diagnosticRequests.isLoading ? <p className="text-xs text-slate-500">{t('common.loading')}</p> : null}
            {diagnosticRequests.error ? <p className="text-xs text-danger-700">{getErrorMessage(diagnosticRequests.error)}</p> : null}
            {(diagnosticRequests.data?.items ?? []).filter((request) => !request.billItem).length === 0 && !diagnosticRequests.isLoading
              ? <p className="text-xs text-slate-500">{t('billing.noBillableService')}</p>
              : null}
            <div className="mt-2 space-y-2">
              {(diagnosticRequests.data?.items ?? []).filter((request) => !request.billItem).map((request) => {
                const itemIndex = (items ?? []).findIndex((item) => item.diagnosticServiceRequestId === request.id);
                const checked = itemIndex >= 0;
                const incompatible = (visitId && visitId !== request.visit.id) || currency !== request.currency;
                return (
                  <label key={request.id} className={`flex items-center justify-between gap-3 rounded border p-2 text-sm ${incompatible && !checked ? 'opacity-50' : ''}`}>
                    <span>
                      {request.serviceName} · {request.visit.visitNumber} · {formatCurrency(request.fee, request.currency)}
                      {request.currency !== currency ? <span className="ms-2 text-amber-700">{t('billing.changeCurrency').replace('{currency}', request.currency)}</span> : null}
                    </span>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={Boolean(incompatible && !checked)}
                      onChange={(event) => {
                        if (event.target.checked) {
                          setValue('visitId', request.visit.id);
                          setValue('currency', request.currency);
                          append({
                            itemType: 'DIAGNOSTIC',
                            description: request.serviceName,
                            quantity: 1,
                            unitPrice: Number(request.fee),
                            discount: 0,
                            diagnosticServiceRequestId: request.id,
                          });
                        } else if (itemIndex >= 0) {
                          remove(itemIndex);
                          if (!(items ?? []).some((item, index) => index !== itemIndex && item.diagnosticServiceRequestId)) {
                            setValue('visitId', '');
                          }
                        }
                      }}
                    />
                  </label>
                );
              })}
            </div>
          </section>
        ) : null}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-700">{t('billing.items')}</h3>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => append({ itemType: 'OTHER', description: '', quantity: 1, unitPrice: 0, discount: 0 })}
            >
              {t('action.addItem')}
            </Button>
          </div>

          <div className="space-y-3">
            {fields.map((field, index) => (
              <div key={field.id} className="rounded-lg border border-surface-border p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={t('billing.description')} error={errors.items?.[index]?.description?.message} required>
                    <Input readOnly={Boolean(items?.[index]?.diagnosticServiceRequestId)} {...register(`items.${index}.description`)} />
                  </Field>
                  <Field label={t('billing.itemType')}>
                    <Select {...register(`items.${index}.itemType`)}>
                      {BILL_ITEM_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {t(`billing.itemType.${type}`)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Field label={t('billing.quantity')} error={errors.items?.[index]?.quantity?.message}>
                    <Input type="number" step="0.01" readOnly={Boolean(items?.[index]?.diagnosticServiceRequestId)} {...register(`items.${index}.quantity`)} />
                  </Field>
                  <Field label={t('billing.unitPrice')} error={errors.items?.[index]?.unitPrice?.message}>
                    <Input type="number" step="0.01" readOnly={Boolean(items?.[index]?.diagnosticServiceRequestId)} {...register(`items.${index}.unitPrice`)} />
                  </Field>
                  <Field label={t('billing.lineDiscount')}>
                    <Input type="number" step="0.01" {...register(`items.${index}.discount`)} />
                  </Field>
                  <div className="flex items-end justify-between gap-2">
                    <div className="w-full">
                      <span className="label">{t('billing.lineTotal')}</span>
                      <p className="text-sm font-medium text-slate-700">{formatCurrency(lineTotal(items?.[index]), currency)}</p>
                    </div>
                    {fields.length > 1 ? (
                      <Button type="button" variant="ghost" size="sm" onClick={() => remove(index)} aria-label={t('billing.remove')}>
                        <Trash2 className="h-4 w-4 text-danger-600" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="ms-auto w-full max-w-xs space-y-2 border-t border-surface-border pt-3 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-500">{t('billing.subtotal')}</span>
            <span className="font-medium text-slate-700">{formatCurrency(subtotal, currency)}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">{t('billing.discount')}</span>
            <Input type="number" step="0.01" className="max-w-[130px]" {...register('discountAmount')} />
          </div>
          <div className="flex justify-between font-semibold text-slate-800">
            <span>{t('billing.total')}</span>
            <span>{formatCurrency(total, currency)}</span>
          </div>
        </div>
      </form>
    </Modal>
  );
}
