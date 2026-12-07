import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { CURRENCIES, PAYMENT_METHODS, type Currency } from '@clinic/shared';
import { Button, Field, Input, Modal, Select, Textarea } from '../ui';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { apiGet, apiPost, getErrorMessage } from '../../lib/api';
import { formatCurrency } from '../../lib/format';

export interface PaymentBillTarget {
  id: string;
  invoiceNumber: string;
  currency: string;
  totalAmount: string | number;
  paidAmount: string | number;
  balance: string | number;
}

interface DrawerOption {
  id: string;
  name: string;
  currency: string;
  isActive: boolean;
  currentBalance: string;
}

const paymentFormSchema = z.object({
  amount: z.number().positive(),
  currency: z.enum(CURRENCIES),
  method: z.enum(PAYMENT_METHODS),
  exchangeRate: z.number().positive().optional(),
  cashDrawerId: z.string().optional(),
  reference: z.string().max(120).optional(),
  notes: z.string().max(500).optional(),
});

type PaymentFormValues = z.infer<typeof paymentFormSchema>;

const toOptionalNumber = (value: unknown) =>
  value === '' || value === null || value === undefined ? undefined : Number(value);

export function PaymentModal({
  open,
  onClose,
  bill,
}: {
  open: boolean;
  onClose: () => void;
  bill: PaymentBillTarget | null;
}) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canUseDrawers = can('cash.view');

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<PaymentFormValues>({ resolver: zodResolver(paymentFormSchema) });

  const { data: drawers } = useQuery({
    queryKey: ['billing', 'cash-drawers'],
    enabled: open && canUseDrawers,
    queryFn: () => apiGet<DrawerOption[]>('/billing/cash-drawers'),
  });

  useEffect(() => {
    if (open && bill) {
      reset({
        amount: Number(bill.balance),
        currency: bill.currency as Currency,
        method: 'CASH',
        exchangeRate: undefined,
        cashDrawerId: '',
        reference: '',
        notes: '',
      });
    }
  }, [open, bill, reset]);

  const mutation = useMutation({
    mutationFn: (values: PaymentFormValues) => {
      if (!bill) throw new Error('No bill selected');
      const needsRate = values.currency !== bill.currency;
      return apiPost(`/billing/bills/${bill.id}/payments`, {
        amount: values.amount,
        currency: values.currency,
        method: values.method,
        exchangeRate: needsRate ? values.exchangeRate : undefined,
        cashDrawerId: values.cashDrawerId || undefined,
        reference: values.reference?.trim() || undefined,
        notes: values.notes?.trim() || undefined,
      });
    },
    onSuccess: () => {
      toast.success(t('billing.paymentRecorded'));
      queryClient.invalidateQueries({ queryKey: ['billing'] });
      onClose();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  function handleClose() {
    if (mutation.isPending) return;
    onClose();
  }

  const currency = watch('currency') ?? bill?.currency;
  const needsRate = Boolean(bill && currency !== bill.currency);
  const matchingDrawers = (drawers ?? []).filter((drawer) => drawer.isActive && drawer.currency === currency);

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={t('billing.recordPayment')}
      description={bill ? `${t('billing.invoiceNumber')}: ${bill.invoiceNumber}` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={mutation.isPending}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" form="payment-form" loading={mutation.isPending}>
            {t('action.pay')}
          </Button>
        </>
      }
    >
      {bill ? (
        <form id="payment-form" onSubmit={handleSubmit((values) => mutation.mutate(values))} className="space-y-4" noValidate>
          <div className="flex justify-between rounded-lg bg-surface-muted/60 px-3 py-2 text-sm">
            <span className="text-slate-500">{t('billing.balance')}</span>
            <span className="font-semibold text-slate-800">{formatCurrency(bill.balance, bill.currency)}</span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('billing.amount')} htmlFor="payment-amount" error={errors.amount?.message} required>
              <Input id="payment-amount" type="number" step="0.01" {...register('amount', { valueAsNumber: true })} />
            </Field>
            <Field label={t('billing.currency')} htmlFor="payment-currency">
              <Select id="payment-currency" {...register('currency')}>
                {CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {needsRate ? (
            <Field label={t('billing.exchangeRate')} htmlFor="payment-rate" hint={t('billing.exchangeRateHint')}>
              <Input
                id="payment-rate"
                type="number"
                step="0.0001"
                {...register('exchangeRate', { setValueAs: toOptionalNumber })}
              />
            </Field>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('billing.paymentMethod')} htmlFor="payment-method">
              <Select id="payment-method" {...register('method')}>
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {t(`billing.method.${method}`)}
                  </option>
                ))}
              </Select>
            </Field>
            {canUseDrawers ? (
              <Field label={t('billing.cashDrawer')} htmlFor="payment-drawer">
                <Select id="payment-drawer" {...register('cashDrawerId')} disabled={matchingDrawers.length === 0}>
                  <option value="">{t('billing.noDrawer')}</option>
                  {matchingDrawers.map((drawer) => (
                    <option key={drawer.id} value={drawer.id}>
                      {drawer.name} · {formatCurrency(drawer.currentBalance, drawer.currency)}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
          </div>

          <Field label={t('billing.reference')} htmlFor="payment-reference">
            <Input id="payment-reference" {...register('reference')} />
          </Field>
          <Field label={t('billing.notes')} htmlFor="payment-notes">
            <Textarea id="payment-notes" {...register('notes')} />
          </Field>
        </form>
      ) : null}
    </Modal>
  );
}
