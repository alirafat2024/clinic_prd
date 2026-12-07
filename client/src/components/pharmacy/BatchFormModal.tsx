import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { medicineBatchCreateSchema, type MedicineBatchCreateInput, type PaginatedResult } from '@clinic/shared';
import { Button, Field, Input, Modal, Textarea } from '../ui';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { apiGet, apiPost, getErrorMessage } from '../../lib/api';

interface MedicineOption {
  id: string;
  code: string;
  genericName: string;
  brandName: string | null;
  purchasePrice: string;
  salePrice: string;
}

const EMPTY_VALUES: MedicineBatchCreateInput = {
  medicineId: '',
  batchNumber: '',
  quantity: 1,
  purchasePrice: 0,
  salePrice: undefined,
  expirationDate: undefined,
  notes: undefined,
};

/** Searchable medicine selector used by the batch/purchase forms. */
function MedicinePicker({
  label,
  onChange,
  error,
}: {
  label: string;
  onChange: (medicine: MedicineOption) => void;
  error?: string;
}) {
  const { t } = useLanguage();
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);

  const { data, isFetching } = useQuery({
    queryKey: ['pharmacy', 'medicine-lookup', term],
    enabled: term.trim().length >= 2,
    staleTime: 60_000,
    queryFn: () =>
      apiGet<PaginatedResult<MedicineOption>>('/pharmacy/medicines', {
        params: { search: term.trim(), page: 1, pageSize: 8 },
      }),
  });

  return (
    <Field label={label} error={error} required>
      <div className="relative">
        <Input
          value={term}
          placeholder={t('action.searchPlaceholder')}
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
            {data?.items.map((medicine) => (
              <button
                key={medicine.id}
                type="button"
                className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-start text-sm hover:bg-surface-muted"
                onClick={() => {
                  onChange(medicine);
                  setTerm(`${medicine.genericName}${medicine.brandName ? ` (${medicine.brandName})` : ''}`);
                  setOpen(false);
                }}
              >
                <span className="font-medium text-slate-700">{medicine.genericName}</span>
                <span className="text-xs text-slate-400">
                  {medicine.code}
                  {medicine.brandName ? ` · ${medicine.brandName}` : ''}
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </Field>
  );
}

export function BatchFormModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<MedicineBatchCreateInput>({
    resolver: zodResolver(medicineBatchCreateSchema),
    defaultValues: EMPTY_VALUES,
  });

  useEffect(() => {
    if (open) reset(EMPTY_VALUES);
  }, [open, reset]);

  const mutation = useMutation({
    mutationFn: (values: MedicineBatchCreateInput) =>
      apiPost('/pharmacy/batches', {
        ...values,
        salePrice: values.salePrice || undefined,
        expirationDate: values.expirationDate || undefined,
      }),
    onSuccess: () => {
      toast.success(t('inventory.batchReceived'));
      queryClient.invalidateQueries({ queryKey: ['pharmacy'] });
      onClose();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  function handleClose() {
    if (mutation.isPending) return;
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={t('inventory.receiveBatch')}
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={mutation.isPending}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" form="batch-form" loading={mutation.isPending}>
            {t('action.save')}
          </Button>
        </>
      }
    >
      <form id="batch-form" onSubmit={handleSubmit((values) => mutation.mutate(values))} className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2">
          <MedicinePicker
            label={t('dashboard.medicine')}
            error={errors.medicineId?.message}
            onChange={(medicine) => {
              setValue('medicineId', medicine.id, { shouldValidate: true });
              setValue('purchasePrice', Number(medicine.purchasePrice));
              if (medicine.salePrice) setValue('salePrice', Number(medicine.salePrice));
            }}
          />
        </div>
        <Field label={t('inventory.batchNumber')} htmlFor="batchNumber" error={errors.batchNumber?.message} required>
          <Input id="batchNumber" invalid={Boolean(errors.batchNumber)} {...register('batchNumber')} />
        </Field>
        <Field label={t('inventory.quantity')} htmlFor="quantity" error={errors.quantity?.message} required>
          <Input id="quantity" type="number" min={1} invalid={Boolean(errors.quantity)} {...register('quantity')} />
        </Field>
        <Field label={t('medicines.purchasePrice')} htmlFor="purchasePrice" error={errors.purchasePrice?.message} required>
          <Input id="purchasePrice" type="number" step="0.01" min={0} invalid={Boolean(errors.purchasePrice)} {...register('purchasePrice')} />
        </Field>
        <Field label={t('medicines.salePrice')} htmlFor="salePrice">
          <Input id="salePrice" type="number" step="0.01" min={0} {...register('salePrice')} />
        </Field>
        <Field label={t('inventory.expirationDate')} htmlFor="expirationDate">
          <Input id="expirationDate" type="date" {...register('expirationDate')} />
        </Field>
        <Field label={t('billing.notes')} htmlFor="notes" className="sm:col-span-2">
          <Textarea id="notes" {...register('notes')} />
        </Field>
      </form>
    </Modal>
  );
}
