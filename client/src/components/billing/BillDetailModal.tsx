import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Modal, Spinner } from '../ui';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { apiGet } from '../../lib/api';
import { formatCurrency, formatDate } from '../../lib/format';

interface BillDetail {
  id: string;
  invoiceNumber: string;
  status: string;
  currency: string;
  subtotal: string;
  discountAmount: string;
  totalAmount: string;
  paidAmount: string;
  balance: string;
  isEmergency: boolean;
  notes: string | null;
  createdAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  patient: { id: string; mrn: string; firstName: string; lastName: string; phone: string | null } | null;
  createdBy: { id: string; fullName: string } | null;
  items: Array<{
    id: string;
    itemType: string;
    description: string;
    quantity: string;
    unitPrice: string;
    discount: string;
    lineTotal: string;
  }>;
  payments: Array<{
    id: string;
    receiptNumber: string;
    amount: string;
    currency: string;
    method: string;
    paidAt: string;
    cashDrawer: { id: string; name: string; currency: string } | null;
  }>;
}

const STATUS_TONES: Record<string, 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info'> = {
  DRAFT: 'neutral',
  UNPAID: 'warning',
  PARTIAL: 'info',
  PAID: 'success',
  CANCELLED: 'danger',
  REFUNDED: 'neutral',
};

export function BillDetailModal({
  open,
  onClose,
  billId,
  onRecordPayment,
  onCancel,
}: {
  open: boolean;
  onClose: () => void;
  billId: string | null;
  onRecordPayment: (bill: BillDetail) => void;
  onCancel: (bill: BillDetail) => void;
}) {
  const { t } = useLanguage();
  const { can } = useAuth();

  const { data: bill, isLoading } = useQuery({
    queryKey: ['billing', 'bill', billId],
    enabled: Boolean(open && billId),
    queryFn: () => apiGet<BillDetail>(`/billing/bills/${billId}`),
  });

  const canPay = Boolean(bill && Number(bill.balance) > 0 && bill.status !== 'CANCELLED' && can('payments.create'));
  const canCancel = Boolean(bill && bill.status !== 'CANCELLED' && Number(bill.paidAmount) === 0 && can('billing.cancel'));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={bill ? `${t('billing.detail')} · ${bill.invoiceNumber}` : t('billing.detail')}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('action.close')}
          </Button>
          {canCancel ? (
            <Button variant="danger" onClick={() => bill && onCancel(bill)}>
              {t('action.cancel')}
            </Button>
          ) : null}
          {canPay ? (
            <Button onClick={() => bill && onRecordPayment(bill)}>{t('billing.recordPayment')}</Button>
          ) : null}
        </>
      }
    >
      {isLoading || !bill ? (
        <div className="flex justify-center py-10">
          <Spinner className="h-6 w-6" />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="text-sm">
              <p className="text-slate-500">{t('billing.patient')}</p>
              <p className="font-medium text-slate-800">
                {bill.patient ? `${bill.patient.firstName} ${bill.patient.lastName}` : '—'}
                {bill.patient ? <span className="ms-2 font-mono text-xs text-slate-400">{bill.patient.mrn}</span> : null}
              </p>
            </div>
            <div className="flex flex-col items-start text-sm sm:items-end">
              <p className="text-slate-500">{t('common.status')}</p>
              <span className="mt-0.5 flex items-center gap-2">
                <Badge tone={STATUS_TONES[bill.status] ?? 'neutral'}>{t(`billing.status.${bill.status}`)}</Badge>
                {bill.isEmergency ? <Badge tone="danger">{t('billing.isEmergency')}</Badge> : null}
              </span>
            </div>
            <div className="text-sm">
              <p className="text-slate-500">{t('common.date')}</p>
              <p className="text-slate-700">{formatDate(bill.createdAt)}</p>
            </div>
            <div className="text-sm sm:text-end">
              <p className="text-slate-500">{t('billing.currency')}</p>
              <p className="font-medium text-slate-700">{bill.currency}</p>
            </div>
          </div>

          {bill.cancelReason ? (
            <div className="rounded-lg border border-danger-500/30 bg-danger-50 p-3 text-sm text-danger-700">
              <span className="font-medium">{t('billing.cancelReason')}: </span>
              {bill.cancelReason}
            </div>
          ) : null}

          <div className="overflow-x-auto rounded-lg border border-surface-border">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-surface-border bg-surface-muted/60 text-slate-500">
                  <th className="px-3 py-2 text-start font-medium">{t('billing.description')}</th>
                  <th className="px-3 py-2 text-start font-medium">{t('billing.itemType')}</th>
                  <th className="px-3 py-2 text-end font-medium">{t('billing.quantity')}</th>
                  <th className="px-3 py-2 text-end font-medium">{t('billing.unitPrice')}</th>
                  <th className="px-3 py-2 text-end font-medium">{t('billing.lineTotal')}</th>
                </tr>
              </thead>
              <tbody>
                {bill.items.map((item) => (
                  <tr key={item.id} className="border-b border-surface-border last:border-0">
                    <td className="px-3 py-2 text-slate-700">{item.description}</td>
                    <td className="px-3 py-2 text-slate-500">{t(`billing.itemType.${item.itemType}`)}</td>
                    <td className="px-3 py-2 text-end">{item.quantity}</td>
                    <td className="px-3 py-2 text-end">{formatCurrency(item.unitPrice, bill.currency)}</td>
                    <td className="px-3 py-2 text-end font-medium text-slate-800">
                      {formatCurrency(item.lineTotal, bill.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="ms-auto w-full max-w-xs space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">{t('billing.subtotal')}</span>
              <span className="text-slate-700">{formatCurrency(bill.subtotal, bill.currency)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">{t('billing.discount')}</span>
              <span className="text-slate-700">{formatCurrency(bill.discountAmount, bill.currency)}</span>
            </div>
            <div className="flex justify-between font-semibold text-slate-800">
              <span>{t('billing.total')}</span>
              <span>{formatCurrency(bill.totalAmount, bill.currency)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">{t('billing.paidAmount')}</span>
              <span className="text-success-700">{formatCurrency(bill.paidAmount, bill.currency)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span className="text-slate-500">{t('billing.balance')}</span>
              <span className="text-danger-700">{formatCurrency(bill.balance, bill.currency)}</span>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-700">{t('billing.payments')}</h3>
            {bill.payments.length === 0 ? (
              <p className="rounded-lg border border-surface-border p-3 text-sm text-slate-500">{t('billing.noPayments')}</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-surface-border">
                <table className="w-full min-w-[560px] text-sm">
                  <thead>
                    <tr className="border-b border-surface-border bg-surface-muted/60 text-slate-500">
                      <th className="px-3 py-2 text-start font-medium">{t('billing.receiptNumber')}</th>
                      <th className="px-3 py-2 text-start font-medium">{t('billing.amount')}</th>
                      <th className="px-3 py-2 text-start font-medium">{t('billing.paymentMethod')}</th>
                      <th className="px-3 py-2 text-start font-medium">{t('billing.cashDrawer')}</th>
                      <th className="px-3 py-2 text-start font-medium">{t('billing.paidAt')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bill.payments.map((payment) => (
                      <tr key={payment.id} className="border-b border-surface-border last:border-0">
                        <td className="px-3 py-2 font-mono text-xs">{payment.receiptNumber}</td>
                        <td className="px-3 py-2 font-medium text-slate-800">
                          {formatCurrency(payment.amount, payment.currency)}
                        </td>
                        <td className="px-3 py-2">{t(`billing.method.${payment.method}`)}</td>
                        <td className="px-3 py-2 text-slate-500">{payment.cashDrawer?.name ?? '—'}</td>
                        <td className="px-3 py-2 text-slate-500">{formatDate(payment.paidAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {bill.notes ? (
            <div className="text-sm">
              <p className="text-slate-500">{t('billing.notes')}</p>
              <p className="text-slate-700">{bill.notes}</p>
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
