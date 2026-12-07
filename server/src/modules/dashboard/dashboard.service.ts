import { addDays } from 'date-fns';
import { grants, type DashboardOverview, type SessionUser } from '@clinic/shared';
import { prisma } from '../../lib/prisma';
import { clinicDayRange, formatClinicDate, toIso } from '../../lib/time';

function toNumber(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Number(value) || 0;
  // Prisma.Decimal
  const maybe = value as { toNumber?: () => number };
  return typeof maybe.toNumber === 'function' ? maybe.toNumber() : Number(value) || 0;
}

/**
 * Aggregates the daily clinical, financial and inventory overview for the
 * dashboard. Sensitive sections are only computed when the requesting role is
 * allowed to view them.
 */
export async function getOverview(user: SessionUser): Promise<DashboardOverview> {
  const { start, end } = clinicDayRange();
  const canFinance = grants(user.permissions, 'billing.view') || grants(user.permissions, 'cash.view');
  const canInventory = grants(user.permissions, 'inventory.view');
  const canLaboratory = grants(user.permissions, 'laboratory.view');

  const [
    distinctPatients,
    newPatientsToday,
    appointmentsToday,
    waitingPatients,
    completedConsultationsToday,
    revenueAgg,
    refundAgg,
    debtAgg,
    expensesAgg,
    drawers,
    topServices,
    lowStockSource,
    expiringBatches,
    pendingLabTests,
  ] = await Promise.all([
    prisma.visit.findMany({
      where: { checkedInAt: { gte: start, lte: end } },
      select: { patientId: true },
      distinct: ['patientId'],
    }),
    prisma.patient.count({ where: { createdAt: { gte: start, lte: end } } }),
    prisma.appointment.count({
      where: { scheduledAt: { gte: start, lte: end }, status: { not: 'CANCELLED' } },
    }),
    prisma.visit.count({
      where: { checkedInAt: { gte: start, lte: end }, status: { in: ['CHECKED_IN', 'WAITING'] } },
    }),
    prisma.visit.count({
      where: { checkedInAt: { gte: start, lte: end }, status: 'COMPLETED' },
    }),
    canFinance
      ? prisma.payment.aggregate({
          _sum: { amount: true },
          where: { paidAt: { gte: start, lte: end }, isRefund: false },
        })
      : Promise.resolve(null),
    canFinance
      ? prisma.payment.aggregate({
          _sum: { amount: true },
          where: { paidAt: { gte: start, lte: end }, isRefund: true },
        })
      : Promise.resolve(null),
    canFinance
      ? prisma.bill.aggregate({
          _sum: { balance: true },
          where: { status: { in: ['UNPAID', 'PARTIAL'] } },
        })
      : Promise.resolve(null),
    canFinance
      ? prisma.expense.aggregate({
          _sum: { amount: true },
          where: { expenseDate: { gte: start, lte: end } },
        })
      : Promise.resolve(null),
    canFinance
      ? prisma.cashDrawer.findMany({
          where: { isActive: true },
          select: { currency: true, currentBalance: true },
          orderBy: { currency: 'asc' },
        })
      : Promise.resolve(null),
    prisma.billItem.groupBy({
      by: ['serviceId', 'description'],
      where: { bill: { createdAt: { gte: start, lte: end }, status: { not: 'CANCELLED' } } },
      _count: { _all: true },
      _sum: { lineTotal: true },
      orderBy: { _count: { serviceId: 'desc' } },
      take: 5,
    }),
    canInventory
      ? prisma.medicine.findMany({
          where: { isActive: true },
          select: {
            id: true,
            code: true,
            genericName: true,
            brandName: true,
            minStockLevel: true,
            batches: { select: { quantity: true } },
          },
        })
      : Promise.resolve(null),
    canInventory
      ? prisma.medicineBatch.findMany({
          where: { quantity: { gt: 0 }, expirationDate: { not: null, lte: addDays(new Date(), 90) } },
          select: {
            batchNumber: true,
            quantity: true,
            expirationDate: true,
            medicine: { select: { id: true, code: true, genericName: true, brandName: true } },
          },
          orderBy: { expirationDate: 'asc' },
          take: 10,
        })
      : Promise.resolve(null),
    canLaboratory
      ? prisma.labRequestItem.count({
          where: { status: { in: ['PENDING', 'COLLECTED', 'IN_PROGRESS'] } },
        })
      : Promise.resolve(null),
  ]);

  const lowStockMedicines = lowStockSource
    ? lowStockSource
        .map((medicine) => ({
          medicineId: medicine.id,
          code: medicine.code,
          name: medicine.brandName ?? medicine.genericName,
          stock: medicine.batches.reduce((sum, batch) => sum + batch.quantity, 0),
          minStock: medicine.minStockLevel,
        }))
        .filter((line) => line.stock <= line.minStock)
        .sort((a, b) => a.stock - b.stock)
        .slice(0, 10)
    : null;

  return {
    generatedAt: new Date().toISOString(),
    clinicDate: formatClinicDate(new Date(), 'yyyy-MM-dd'),
    can: { finance: canFinance, inventory: canInventory, laboratory: canLaboratory },
    patientsToday: distinctPatients.length,
    newPatientsToday,
    appointmentsToday,
    waitingPatients,
    completedConsultationsToday,
    revenueToday: canFinance ? toNumber(revenueAgg?._sum.amount) - toNumber(refundAgg?._sum.amount) : null,
    outstandingDebt: canFinance ? toNumber(debtAgg?._sum.balance) : null,
    expensesToday: canFinance ? toNumber(expensesAgg?._sum.amount) : null,
    cashBalances: drawers
      ? drawers.map((drawer) => ({ currency: drawer.currency, balance: toNumber(drawer.currentBalance) }))
      : null,
    topServices: topServices.map((row) => ({
      serviceId: row.serviceId,
      name: row.description,
      count: row._count._all,
      amount: toNumber(row._sum.lineTotal),
    })),
    lowStockMedicines,
    expiringMedicines: expiringBatches
      ? expiringBatches.map((batch) => ({
          medicineId: batch.medicine.id,
          code: batch.medicine.code,
          name: batch.medicine.brandName ?? batch.medicine.genericName,
          batchNumber: batch.batchNumber,
          quantity: batch.quantity,
          expirationDate: toIso(batch.expirationDate),
        }))
      : null,
    pendingLabTests,
  };
}
