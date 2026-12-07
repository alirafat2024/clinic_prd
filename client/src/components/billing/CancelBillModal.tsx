import { useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, Field, Modal, Textarea } from '../ui';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { apiPost, getErrorMessage } from '../../lib/api';

const cancelFormSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

type CancelFormValues = z.infer<typeof cancelFormSchema>;

export interface CancelableBill {
  id: string;
  invoiceNumber: string;
}

export function CancelBillModal({
  open,
  onClose,
  bill,
}: {
  open: boolean;
  onClose: () => void;
  bill: CancelableBill | null;
}) {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CancelFormValues>({ resolver: zodResolver(cancelFormSchema), defaultValues: { reason: '' } });

  useEffect(() => {
    if (open) reset({ reason: '' });
  }, [open, reset]);

  const mutation = useMutation({
    mutationFn: (values: CancelFormValues) => apiPost(`/billing/bills/${bill?.id}/cancel`, values),
    onSuccess: () => {
      toast.success(t('billing.cancelled'));
      queryClient.invalidateQueries({ queryKey: ['billing'] });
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
      title={t('billing.cancelTitle')}
      description={bill ? `${t('billing.invoiceNumber')}: ${bill.invoiceNumber}` : undefined}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={mutation.isPending}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" form="cancel-bill-form" variant="danger" loading={mutation.isPending}>
            {t('action.confirm')}
          </Button>
        </>
      }
    >
      <form id="cancel-bill-form" onSubmit={handleSubmit((values) => mutation.mutate(values))} className="space-y-4" noValidate>
        <Field label={t('billing.cancelReason')} htmlFor="cancel-reason" error={errors.reason?.message} required>
          <Textarea id="cancel-reason" {...register('reason')} />
        </Field>
      </form>
    </Modal>
  );
}
