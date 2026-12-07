import { useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CURRENCIES } from '@clinic/shared';
import { Button, Field, Input, Modal, Select, Textarea } from '../ui';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { apiPost, getErrorMessage } from '../../lib/api';
import { formatCurrency } from '../../lib/format';

export interface CashDrawerSessionRow {
  id: string;
  openingBalance: string;
  closingBalance: string | null;
  expectedBalance: string | null;
  difference: string | null;
  notes: string | null;
  openedAt: string;
  closedAt: string | null;
  openedBy: { id: string; fullName: string } | null;
  closedBy: { id: string; fullName: string } | null;
}

export interface CashDrawerRow {
  id: string;
  name: string;
  currency: string;
  openingBalance: string;
  currentBalance: string;
  isActive: boolean;
  sessions: CashDrawerSessionRow[];
}

const drawerFormSchema = z.object({
  name: z.string().trim().min(1).max(80),
  currency: z.enum(CURRENCIES),
  openingBalance: z.number().min(0),
});

type DrawerFormValues = z.infer<typeof drawerFormSchema>;

export function NewDrawerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<DrawerFormValues>({
    resolver: zodResolver(drawerFormSchema),
    defaultValues: { name: '', currency: 'AFN', openingBalance: 0 },
  });

  useEffect(() => {
    if (open) reset({ name: '', currency: 'AFN', openingBalance: 0 });
  }, [open, reset]);

  const mutation = useMutation({
    mutationFn: (values: DrawerFormValues) => apiPost('/billing/cash-drawers', values),
    onSuccess: () => {
      toast.success(t('cash.created'));
      queryClient.invalidateQueries({ queryKey: ['billing', 'cash-drawers'] });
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
      title={t('cash.newDrawer')}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={mutation.isPending}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" form="drawer-form" loading={mutation.isPending}>
            {t('action.create')}
          </Button>
        </>
      }
    >
      <form id="drawer-form" onSubmit={handleSubmit((values) => mutation.mutate(values))} className="space-y-4" noValidate>
        <Field label={t('cash.name')} htmlFor="drawer-name" error={errors.name?.message} required>
          <Input id="drawer-name" {...register('name')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('cash.currency')} htmlFor="drawer-currency">
            <Select id="drawer-currency" {...register('currency')}>
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('cash.openingBalance')} htmlFor="drawer-opening" error={errors.openingBalance?.message}>
            <Input id="drawer-opening" type="number" step="0.01" {...register('openingBalance', { valueAsNumber: true })} />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

const sessionOpenSchema = z.object({
  openingBalance: z.number().min(0),
  notes: z.string().max(500).optional(),
});

type SessionOpenValues = z.infer<typeof sessionOpenSchema>;

export function OpenSessionModal({
  open,
  onClose,
  drawer,
}: {
  open: boolean;
  onClose: () => void;
  drawer: CashDrawerRow | null;
}) {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SessionOpenValues>({ resolver: zodResolver(sessionOpenSchema), defaultValues: { openingBalance: 0, notes: '' } });

  useEffect(() => {
    if (open && drawer) reset({ openingBalance: Number(drawer.currentBalance), notes: '' });
  }, [open, drawer, reset]);

  const mutation = useMutation({
    mutationFn: (values: SessionOpenValues) =>
      apiPost('/billing/cash-drawers/sessions', {
        cashDrawerId: drawer?.id,
        openingBalance: values.openingBalance,
        notes: values.notes?.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success(t('cash.sessionOpened'));
      queryClient.invalidateQueries({ queryKey: ['billing', 'cash-drawers'] });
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
      title={t('cash.openSession')}
      description={drawer ? `${drawer.name} · ${formatCurrency(drawer.currentBalance, drawer.currency)}` : undefined}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={mutation.isPending}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" form="session-open-form" loading={mutation.isPending}>
            {t('action.open')}
          </Button>
        </>
      }
    >
      <form id="session-open-form" onSubmit={handleSubmit((values) => mutation.mutate(values))} className="space-y-4" noValidate>
        <Field label={t('cash.openingBalance')} htmlFor="session-open-balance" error={errors.openingBalance?.message} required>
          <Input id="session-open-balance" type="number" step="0.01" {...register('openingBalance', { valueAsNumber: true })} />
        </Field>
        <Field label={t('billing.notes')} htmlFor="session-open-notes">
          <Textarea id="session-open-notes" {...register('notes')} />
        </Field>
      </form>
    </Modal>
  );
}

const sessionCloseSchema = z.object({
  closingBalance: z.number().min(0),
  notes: z.string().max(500).optional(),
});

type SessionCloseValues = z.infer<typeof sessionCloseSchema>;

export function CloseSessionModal({
  open,
  onClose,
  drawer,
  session,
}: {
  open: boolean;
  onClose: () => void;
  drawer: CashDrawerRow | null;
  session: CashDrawerSessionRow | null;
}) {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SessionCloseValues>({ resolver: zodResolver(sessionCloseSchema), defaultValues: { closingBalance: 0, notes: '' } });

  useEffect(() => {
    if (open && drawer) reset({ closingBalance: Number(drawer.currentBalance), notes: '' });
  }, [open, drawer, reset]);

  const mutation = useMutation({
    mutationFn: (values: SessionCloseValues) =>
      apiPost(`/billing/cash-drawers/sessions/${session?.id}/close`, {
        closingBalance: values.closingBalance,
        notes: values.notes?.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success(t('cash.sessionClosedOk'));
      queryClient.invalidateQueries({ queryKey: ['billing', 'cash-drawers'] });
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
      title={t('cash.closeSession')}
      description={drawer ? drawer.name : undefined}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={mutation.isPending}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" form="session-close-form" loading={mutation.isPending}>
            {t('action.close2')}
          </Button>
        </>
      }
    >
      <form id="session-close-form" onSubmit={handleSubmit((values) => mutation.mutate(values))} className="space-y-4" noValidate>
        {drawer ? (
          <p className="rounded-lg bg-surface-muted/60 px-3 py-2 text-sm text-slate-600">
            {t('cash.expectedBalance')}: <strong>{formatCurrency(drawer.currentBalance, drawer.currency)}</strong>
          </p>
        ) : null}
        <Field label={t('cash.closingBalance')} htmlFor="session-close-balance" error={errors.closingBalance?.message} required>
          <Input id="session-close-balance" type="number" step="0.01" {...register('closingBalance', { valueAsNumber: true })} />
        </Field>
        <Field label={t('billing.notes')} htmlFor="session-close-notes">
          <Textarea id="session-close-notes" {...register('notes')} />
        </Field>
      </form>
    </Modal>
  );
}
