import { useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, Field, Input, Modal, Textarea } from '../ui';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { apiPost, getErrorMessage } from '../../lib/api';
import { formatNumber } from '../../lib/format';

const adjustFormSchema = z.object({
  quantity: z.coerce
    .number()
    .int()
    .min(-1_000_000)
    .max(1_000_000)
    .refine((value) => value !== 0, { message: 'Quantity must not be zero' }),
  reason: z.string().trim().min(3).max(300),
});

type AdjustFormValues = z.infer<typeof adjustFormSchema>;

export interface AdjustableBatch {
  id: string;
  batchNumber: string;
  quantity: number;
  medicine: { genericName: string; brandName: string | null } | null;
}

export function StockAdjustModal({
  open,
  onClose,
  batch,
}: {
  open: boolean;
  onClose: () => void;
  batch: AdjustableBatch | null;
}) {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AdjustFormValues>({ resolver: zodResolver(adjustFormSchema), defaultValues: { quantity: 0, reason: '' } });

  useEffect(() => {
    if (open) reset({ quantity: 0, reason: '' });
  }, [open, reset]);

  const mutation = useMutation({
    mutationFn: (values: AdjustFormValues) => apiPost('/pharmacy/adjust', { ...values, batchId: batch?.id }),
    onSuccess: () => {
      toast.success(t('inventory.adjusted'));
      queryClient.invalidateQueries({ queryKey: ['pharmacy'] });
      onClose();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  function handleClose() {
    if (mutation.isPending) return;
    onClose();
  }

  const medicineName = batch?.medicine
    ? `${batch.medicine.genericName}${batch.medicine.brandName ? ` (${batch.medicine.brandName})` : ''}`
    : '';

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={t('inventory.adjustStock')}
      description={batch ? `${medicineName} · ${batch.batchNumber}` : undefined}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={mutation.isPending}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" form="adjust-form" loading={mutation.isPending}>
            {t('action.save')}
          </Button>
        </>
      }
    >
      <form id="adjust-form" onSubmit={handleSubmit((values) => mutation.mutate(values))} className="space-y-4" noValidate>
        <p className="text-sm text-slate-500">
          {t('inventory.currentStock')}: <strong className="text-slate-700">{formatNumber(batch?.quantity ?? 0)}</strong>
        </p>
        <Field label={t('inventory.adjustedQuantity')} htmlFor="quantity" error={errors.quantity?.message} required>
          <Input id="quantity" type="number" invalid={Boolean(errors.quantity)} {...register('quantity')} />
        </Field>
        <Field label={t('inventory.reason')} htmlFor="reason" error={errors.reason?.message} required>
          <Textarea id="reason" {...register('reason')} />
        </Field>
      </form>
    </Modal>
  );
}
