import type { Prisma } from '@prisma/client';

type TxClient = Prisma.TransactionClient;

/**
 * Atomically issues the next document number for a sequence key.
 *
 * Must be called inside a transaction. The row-level update serialises
 * concurrent callers so two invoices can never share a number.
 */
export async function nextSequenceNumber(
  tx: TxClient,
  key: string,
  fallbackPrefix: string,
  padding = 6,
): Promise<string> {
  const sequence = await tx.numberingSequence.upsert({
    where: { key },
    create: { key, prefix: fallbackPrefix, padding, nextValue: 2 },
    update: { nextValue: { increment: 1 } },
  });
  const issued = sequence.nextValue - 1;
  return `${sequence.prefix}${String(issued).padStart(sequence.padding, '0')}`;
}

export const SEQUENCE_KEYS = {
  patient: 'patient.mrn',
  visit: 'visit.number',
  invoice: 'invoice.number',
  receipt: 'payment.receipt',
  prescription: 'prescription.number',
  labRequest: 'lab.request',
  labSample: 'lab.sample',
  purchase: 'purchase.number',
  purchaseReturn: 'purchase.return',
  expense: 'expense.number',
  payroll: 'payroll.number',
  employee: 'employee.code',
  medicine: 'medicine.code',
} as const;

export type SequenceKey = (typeof SEQUENCE_KEYS)[keyof typeof SEQUENCE_KEYS];
