import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Field, Input, Modal, Textarea } from '../ui';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { apiPost, getErrorMessage } from '../../lib/api';

export interface DispensableItem {
  id: string;
  medicineId: string | null;
  customMedicineName: string | null;
  dose: string;
  frequency: string;
  quantity: number;
  dispensedQuantity: number;
  status: string;
  medicine: { genericName: string; brandName: string | null; strength: string | null } | null;
}

export interface DispensablePrescription {
  id: string;
  prescriptionNumber: string;
  patient: { firstName: string; lastName: string; mrn: string } | null;
  items: DispensableItem[];
}

export function DispenseModal({
  open,
  onClose,
  prescription,
}: {
  open: boolean;
  onClose: () => void;
  prescription: DispensablePrescription | null;
}) {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState('');

  const dispensable = useMemo(
    () =>
      (prescription?.items ?? []).filter(
        (item) => item.medicineId && item.status !== 'DISPENSED' && item.status !== 'CANCELLED',
      ),
    [prescription],
  );

  useEffect(() => {
    if (!open) return;
    const initial: Record<string, number> = {};
    for (const item of dispensable) {
      initial[item.id] = Math.max(0, item.quantity - item.dispensedQuantity);
    }
    setQuantities(initial);
    setNotes('');
  }, [open, dispensable]);

  const mutation = useMutation({
    mutationFn: () =>
      apiPost('/pharmacy/dispense', {
        prescriptionId: prescription?.id,
        items: dispensable
          .map((item) => ({ prescriptionItemId: item.id, quantity: quantities[item.id] ?? 0 }))
          .filter((line) => line.quantity > 0),
        notes: notes || undefined,
      }),
    onSuccess: () => {
      toast.success(t('dispense.done'));
      queryClient.invalidateQueries({ queryKey: ['pharmacy'] });
      queryClient.invalidateQueries({ queryKey: ['prescriptions'] });
      onClose();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  function handleClose() {
    if (mutation.isPending) return;
    onClose();
  }

  const hasLines = dispensable.some((item) => (quantities[item.id] ?? 0) > 0);

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={t('dispense.title')}
      description={
        prescription
          ? `${prescription.prescriptionNumber}${
              prescription.patient ? ` · ${prescription.patient.firstName} ${prescription.patient.lastName}` : ''
            }`
          : undefined
      }
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={mutation.isPending}>
            {t('action.cancel')}
          </Button>
          <Button onClick={() => mutation.mutate()} loading={mutation.isPending} disabled={!hasLines}>
            {t('dispense.confirm')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="rounded-lg bg-brand-50 p-3 text-xs text-brand-800">{t('dispense.batchHint')}</p>

        {dispensable.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">{t('dispense.noPending')}</p>
        ) : (
          <div className="space-y-3">
            {dispensable.map((item) => {
              const remaining = item.quantity - item.dispensedQuantity;
              const name = item.medicine?.genericName || item.customMedicineName || '—';
              return (
                <div key={item.id} className="rounded-lg border border-surface-border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-700">
                        {name}
                        {item.medicine?.strength ? ` · ${item.medicine.strength}` : ''}
                      </p>
                      <p className="text-xs text-slate-400">
                        {item.dose} · {item.frequency}
                      </p>
                    </div>
                    <div className="text-end text-xs text-slate-500">
                      <p>
                        {t('dispense.prescribed')}: <strong>{item.quantity}</strong>
                      </p>
                      <p>
                        {t('dispense.alreadyDispensed')}: <strong>{item.dispensedQuantity}</strong>
                      </p>
                      <p className="text-brand-700">
                        {t('dispense.remaining')}: <strong>{remaining}</strong>
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 max-w-[160px]">
                    <Field label={t('dispense.toDispense')} htmlFor={`qty-${item.id}`}>
                      <Input
                        id={`qty-${item.id}`}
                        type="number"
                        min={0}
                        max={remaining}
                        value={quantities[item.id] ?? 0}
                        onChange={(event) =>
                          setQuantities((current) => ({
                            ...current,
                            [item.id]: Math.max(0, Math.min(remaining, Number(event.target.value) || 0)),
                          }))
                        }
                      />
                    </Field>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <Field label={t('billing.notes')} htmlFor="dispense-notes">
          <Textarea id="dispense-notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
