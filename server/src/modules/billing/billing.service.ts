import { Prisma } from '@prisma/client';
import type {
  BillCreateInput,
  BillListQuery,
  CashDrawerCreateInput,
  CashDrawerSessionCloseInput,
  CashDrawerSessionOpenInput,
  PaymentCreateInput,
  PaymentListQuery,
} from '@clinic/shared';
import { writeAudit } from '../../lib/audit';
import { BadRequestError, ConflictError, NotFoundError } from '../../lib/errors';
import { buildOrderBy, paginate, skipTake } from '../../lib/pagination';
import { nextSequenceNumber, SEQUENCE_KEYS } from '../../lib/numbers';
import { prisma } from '../../lib/prisma';
import { getClinicSettings } from '../../lib/settings';
import { parseClinicDate } from '../../lib/time';

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

const billDetailInclude = {
  patient: { select: { id: true, mrn: true, firstName: true, lastName: true, phone: true } },
  visit: { select: { id: true, visitNumber: true, status: true } },
  createdBy: { select: { id: true, fullName: true } },
  cancelledBy: { select: { id: true, fullName: true } },
  items: { orderBy: { createdAt: 'asc' }, include: { service: { select: { id: true, code: true, name: true } } } },
  payments: { orderBy: { paidAt: 'desc' }, include: { cashDrawer: { select: { id: true, name: true, currency: true } } } },
} satisfies Prisma.BillInclude;

function toRange(from?: string, to?: string) {
  const range: { gte?: Date; lte?: Date } = {};
  if (from) range.gte = parseClinicDate(from);
  if (to) range.lte = new Date(parseClinicDate(to).getTime() + 24 * 60 * 60_000 - 1);
  return Object.keys(range).length > 0 ? range : undefined;
}

// ---------------------------------------------------------------------------
// Bills
// ---------------------------------------------------------------------------

export async function listBills(query: BillListQuery) {
  const where: Prisma.BillWhereInput = {};
  if (query.status) where.status = query.status;
  if (query.patientId) where.patientId = query.patientId;
  if (query.currency) where.currency = query.currency;
  if (query.unpaidOnly) {
    where.status = { in: ['UNPAID', 'PARTIAL'] };
  }
  const createdAt = query.date ? toRange(query.date, query.date) : undefined;
  if (createdAt) where.createdAt = createdAt;

  if (query.search) {
    where.OR = [
      { invoiceNumber: { contains: query.search, mode: 'insensitive' } },
      { patient: { mrn: { contains: query.search, mode: 'insensitive' } } },
      { patient: { firstName: { contains: query.search, mode: 'insensitive' } } },
      { patient: { lastName: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const orderBy = buildOrderBy(
    query.sortBy,
    query.sortDir,
    { createdAt: 'createdAt', totalAmount: 'totalAmount', balance: 'balance' },
    { createdAt: 'desc' },
  );

  const [rows, total] = await prisma.$transaction([
    prisma.bill.findMany({
      where,
      orderBy,
      ...skipTake(query.page, query.pageSize),
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
        _count: { select: { items: true, payments: true } },
      },
    }),
    prisma.bill.count({ where }),
  ]);

  return paginate(rows, total, query.page, query.pageSize);
}

export async function getBill(id: string) {
  const bill = await prisma.bill.findUnique({ where: { id }, include: billDetailInclude });
  if (!bill) throw new NotFoundError('Bill not found');
  return bill;
}

export async function createBill(payload: BillCreateInput, actorId: string) {
  const patient = await prisma.patient.findUnique({ where: { id: payload.patientId } });
  if (!patient) throw new NotFoundError('Patient not found');

  if (payload.visitId) {
    const visit = await prisma.visit.findUnique({ where: { id: payload.visitId } });
    if (!visit) throw new NotFoundError('Visit not found');
    if (visit.patientId !== payload.patientId) {
      throw new BadRequestError('The visit does not belong to the selected patient');
    }
  }

  const lines = payload.items.map((item) => {
    const lineTotal = round2(item.quantity * item.unitPrice - item.discount);
    if (lineTotal < 0) {
      throw new BadRequestError(`Discount exceeds the line amount for "${item.description}"`);
    }
    return { ...item, lineTotal };
  });

  const diagnosticRequestIds = lines
    .map((line) => line.diagnosticServiceRequestId)
    .filter((id): id is string => Boolean(id));
  if (new Set(diagnosticRequestIds).size !== diagnosticRequestIds.length) {
    throw new BadRequestError('A diagnostic service can only appear once on a bill');
  }
  if (diagnosticRequestIds.length > 0) {
    const requests = await prisma.diagnosticServiceRequest.findMany({
      where: { id: { in: diagnosticRequestIds } },
      select: {
        id: true,
        patientId: true,
        visitId: true,
        serviceName: true,
        fee: true,
        currency: true,
        status: true,
        billItem: { select: { id: true } },
      },
    });
    if (requests.length !== diagnosticRequestIds.length) {
      throw new NotFoundError('One or more diagnostic service requests were not found');
    }
    for (const request of requests) {
      if (request.patientId !== payload.patientId || request.visitId !== payload.visitId) {
        throw new BadRequestError('Diagnostic service and bill must belong to the same patient and visit');
      }
      if (request.status !== 'COMPLETED') {
        throw new BadRequestError(`Complete "${request.serviceName}" before billing it`);
      }
      if (request.billItem) throw new ConflictError(`"${request.serviceName}" has already been billed`);
      const line = lines.find((item) => item.diagnosticServiceRequestId === request.id);
      if (!line || Number(line.unitPrice) !== Number(request.fee) || payload.currency !== request.currency) {
        throw new BadRequestError('Diagnostic service price and currency must match the configured service fee');
      }
    }
  }

  const subtotal = round2(lines.reduce((sum, line) => sum + line.lineTotal, 0));
  if (payload.discountAmount > subtotal) {
    throw new BadRequestError('The bill discount cannot exceed the subtotal');
  }
  const totalAmount = round2(subtotal - payload.discountAmount);
  const status: Prisma.BillCreateInput['status'] = totalAmount <= 0 ? 'PAID' : 'UNPAID';

  const settings = await getClinicSettings();

  let billId: string;
  try {
    billId = await prisma.$transaction(async (tx) => {
    const invoiceNumber = await nextSequenceNumber(tx, SEQUENCE_KEYS.invoice, settings.invoicePrefix || 'INV');

    const bill = await tx.bill.create({
      data: {
        invoiceNumber,
        patientId: payload.patientId,
        visitId: payload.visitId ?? null,
        status,
        currency: payload.currency,
        subtotal,
        discountAmount: payload.discountAmount,
        totalAmount,
        paidAmount: 0,
        balance: totalAmount,
        isEmergency: payload.isEmergency,
        notes: payload.notes ?? null,
        createdById: actorId,
        items: {
          create: lines.map((line) => ({
            serviceId: line.serviceId ?? null,
            itemType: line.itemType,
            description: line.description,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            discount: line.discount,
            lineTotal: line.lineTotal,
            referenceId: line.referenceId ?? null,
            diagnosticServiceRequestId: line.diagnosticServiceRequestId ?? null,
          })),
        },
      },
    });

    // Revenue is recognised when the invoice is raised (accrual), independent of
    // whether cash has been collected yet.
    await tx.financialTransaction.create({
      data: {
        type: 'SERVICE_REVENUE',
        direction: 'CREDIT',
        amount: totalAmount,
        currency: payload.currency,
        description: `Invoice ${invoiceNumber}`,
        billId: bill.id,
        createdById: actorId,
      },
    });

      return bill.id;
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002' &&
      Array.isArray(error.meta?.target) &&
      error.meta.target.includes('diagnosticServiceRequestId')
    ) {
      throw new ConflictError('This diagnostic service has already been billed');
    }
    throw error;
  }

  await writeAudit({
    userId: actorId,
    action: 'billing.bill.create',
    entity: 'Bill',
    entityId: billId,
    summary: `Created bill with ${lines.length} item(s)`,
    after: { totalAmount, currency: payload.currency },
  });

  return getBill(billId);
}

export async function cancelBill(id: string, reason: string, actorId: string) {
  const bill = await prisma.bill.findUnique({ where: { id } });
  if (!bill) throw new NotFoundError('Bill not found');
  if (bill.status === 'CANCELLED') throw new BadRequestError('This bill is already cancelled');
  if (Number(bill.paidAmount) > 0) {
    throw new BadRequestError('This bill has recorded payments; refund them before cancelling');
  }

  await prisma.$transaction(async (tx) => {
    await tx.bill.update({
      where: { id },
      data: { status: 'CANCELLED', cancelledAt: new Date(), cancelledById: actorId, cancelReason: reason },
    });
    // Reverse the recognised revenue.
    await tx.financialTransaction.create({
      data: {
        type: 'SERVICE_REVENUE',
        direction: 'DEBIT',
        amount: bill.totalAmount,
        currency: bill.currency,
        description: `Invoice ${bill.invoiceNumber} cancelled`,
        billId: id,
        createdById: actorId,
      },
    });
  });

  await writeAudit({
    userId: actorId,
    action: 'billing.bill.cancel',
    entity: 'Bill',
    entityId: id,
    summary: 'Cancelled bill',
    after: { reason },
  });

  return getBill(id);
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

export async function listPayments(query: PaymentListQuery) {
  const where: Prisma.PaymentWhereInput = {};
  if (query.patientId) where.patientId = query.patientId;
  if (query.billId) where.billId = query.billId;
  if (query.currency) where.currency = query.currency;
  const paidAt = toRange(query.from, query.to);
  if (paidAt) where.paidAt = paidAt;

  const [rows, total] = await prisma.$transaction([
    prisma.payment.findMany({
      where,
      orderBy: { paidAt: 'desc' },
      ...skipTake(query.page, query.pageSize),
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
        bill: { select: { id: true, invoiceNumber: true, currency: true } },
        cashDrawer: { select: { id: true, name: true, currency: true } },
        receivedBy: { select: { id: true, fullName: true } },
      },
    }),
    prisma.payment.count({ where }),
  ]);

  return paginate(rows, total, query.page, query.pageSize);
}

export async function createPayment(billId: string, payload: PaymentCreateInput, actorId: string) {
  const bill = await prisma.bill.findUnique({ where: { id: billId } });
  if (!bill) throw new NotFoundError('Bill not found');
  if (bill.status === 'CANCELLED') throw new BadRequestError('Cannot record a payment against a cancelled bill');

  const payCurrency = payload.currency ?? bill.currency;
  if (payCurrency !== bill.currency && !payload.exchangeRate) {
    throw new BadRequestError('An exchange rate is required when the payment currency differs from the bill currency');
  }
  const exchangeRate = payCurrency === bill.currency ? 1 : payload.exchangeRate!;
  // Value of the tendered amount expressed in the bill's currency.
  const converted = round2(payload.amount * exchangeRate);

  const drawer = payload.cashDrawerId
    ? await prisma.cashDrawer.findUnique({ where: { id: payload.cashDrawerId } })
    : null;
  if (payload.cashDrawerId && !drawer) throw new NotFoundError('Cash drawer not found');
  if (drawer && !drawer.isActive) throw new BadRequestError('The selected cash drawer is inactive');
  if (drawer && drawer.currency !== payCurrency) {
    throw new BadRequestError(`The cash drawer operates in ${drawer.currency} and cannot accept a ${payCurrency} payment`);
  }

  const settings = await getClinicSettings();

  const paymentId = await prisma.$transaction(async (tx) => {
    const current = await tx.bill.findUnique({
      where: { id: billId },
      select: { paidAmount: true, totalAmount: true, balance: true, status: true },
    });
    if (!current) throw new NotFoundError('Bill not found');
    if (current.status === 'CANCELLED') throw new BadRequestError('Cannot record a payment against a cancelled bill');

    const currentBalance = Number(current.balance);
    if (converted > round2(currentBalance) + 0.005) {
      throw new BadRequestError(`Payment exceeds the outstanding balance of ${currentBalance.toFixed(2)} ${bill.currency}`);
    }

    const receiptNumber = await nextSequenceNumber(tx, SEQUENCE_KEYS.receipt, settings.receiptPrefix || 'RCP');

    const payment = await tx.payment.create({
      data: {
        receiptNumber,
        billId,
        patientId: bill.patientId,
        amount: payload.amount,
        currency: payCurrency,
        method: payload.method,
        exchangeRate: payCurrency === bill.currency ? null : exchangeRate,
        cashDrawerId: payload.cashDrawerId ?? null,
        reference: payload.reference ?? null,
        notes: payload.notes ?? null,
        receivedById: actorId,
      },
    });

    const newPaid = round2(Number(current.paidAmount) + converted);
    const newBalance = round2(Number(current.totalAmount) - newPaid);
    // Optimistic lock on paidAmount prevents two concurrent payments over-collecting.
    const guard = await tx.bill.updateMany({
      where: { id: billId, status: { not: 'CANCELLED' }, paidAmount: current.paidAmount },
      data: {
        paidAmount: newPaid,
        balance: newBalance,
        status: newBalance <= 0 ? 'PAID' : 'PARTIAL',
      },
    });
    if (guard.count === 0) throw new ConflictError('The bill changed while recording the payment; please retry');

    if (drawer) {
      await tx.cashDrawer.update({
        where: { id: drawer.id },
        data: { currentBalance: { increment: payload.amount } },
      });
    }

    await tx.financialTransaction.create({
      data: {
        type: 'PAYMENT',
        direction: 'CREDIT',
        amount: converted,
        currency: bill.currency,
        exchangeRate: payCurrency === bill.currency ? null : exchangeRate,
        description: `Receipt ${receiptNumber}`,
        billId,
        paymentId: payment.id,
        cashDrawerId: drawer?.id ?? null,
        createdById: actorId,
      },
    });

    return payment.id;
  });

  await writeAudit({
    userId: actorId,
    action: 'billing.payment.create',
    entity: 'Payment',
    entityId: paymentId,
    summary: `Recorded a ${payload.amount} ${payCurrency} payment`,
    after: { billId, method: payload.method },
  });

  return prisma.payment.findUnique({
    where: { id: paymentId },
    include: {
      bill: { select: { id: true, invoiceNumber: true, totalAmount: true, paidAmount: true, balance: true, status: true } },
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      cashDrawer: { select: { id: true, name: true, currency: true } },
    },
  });
}

// ---------------------------------------------------------------------------
// Cash drawers
// ---------------------------------------------------------------------------

export async function listCashDrawers() {
  return prisma.cashDrawer.findMany({
    orderBy: [{ currency: 'asc' }, { name: 'asc' }],
    include: {
      sessions: {
        orderBy: { openedAt: 'desc' },
        take: 10,
        include: {
          openedBy: { select: { id: true, fullName: true } },
          closedBy: { select: { id: true, fullName: true } },
        },
      },
    },
  });
}

export async function createCashDrawer(payload: CashDrawerCreateInput, actorId: string) {
  const drawerId = await prisma.$transaction(async (tx) => {
    const drawer = await tx.cashDrawer.create({
      data: {
        name: payload.name,
        currency: payload.currency,
        openingBalance: payload.openingBalance,
        currentBalance: payload.openingBalance,
      },
    });
    if (payload.openingBalance > 0) {
      await tx.financialTransaction.create({
        data: {
          type: 'OPENING_BALANCE',
          direction: 'CREDIT',
          amount: payload.openingBalance,
          currency: payload.currency,
          description: `Opening balance for ${drawer.name}`,
          cashDrawerId: drawer.id,
          createdById: actorId,
        },
      });
    }
    return drawer.id;
  });

  await writeAudit({
    userId: actorId,
    action: 'cash.drawer.create',
    entity: 'CashDrawer',
    entityId: drawerId,
    summary: `Created ${payload.currency} cash drawer`,
  });

  return prisma.cashDrawer.findUnique({ where: { id: drawerId } });
}

export async function openDrawerSession(payload: CashDrawerSessionOpenInput, actorId: string) {
  const drawer = await prisma.cashDrawer.findUnique({ where: { id: payload.cashDrawerId } });
  if (!drawer) throw new NotFoundError('Cash drawer not found');
  if (!drawer.isActive) throw new BadRequestError('This cash drawer is inactive');

  const openSession = await prisma.cashDrawerSession.findFirst({
    where: { cashDrawerId: drawer.id, closedAt: null },
  });
  if (openSession) throw new ConflictError('This cash drawer already has an open session');

  const session = await prisma.cashDrawerSession.create({
    data: {
      cashDrawerId: drawer.id,
      openingBalance: payload.openingBalance,
      notes: payload.notes ?? null,
      openedById: actorId,
    },
  });

  await writeAudit({
    userId: actorId,
    action: 'cash.session.open',
    entity: 'CashDrawerSession',
    entityId: session.id,
    summary: `Opened session for ${drawer.name}`,
  });

  return session;
}

export async function closeDrawerSession(sessionId: string, payload: CashDrawerSessionCloseInput, actorId: string) {
  const session = await prisma.cashDrawerSession.findUnique({
    where: { id: sessionId },
    include: { cashDrawer: true },
  });
  if (!session) throw new NotFoundError('Cash drawer session not found');
  if (session.closedAt) throw new BadRequestError('This session is already closed');

  const expectedBalance = Number(session.cashDrawer.currentBalance);
  const difference = round2(payload.closingBalance - expectedBalance);

  await prisma.$transaction(async (tx) => {
    await tx.cashDrawerSession.update({
      where: { id: sessionId },
      data: {
        closingBalance: payload.closingBalance,
        expectedBalance,
        difference,
        notes: payload.notes ?? session.notes,
        closedById: actorId,
        closedAt: new Date(),
      },
    });
    // Reconcile the drawer to the physically counted amount.
    await tx.cashDrawer.update({
      where: { id: session.cashDrawerId },
      data: { currentBalance: payload.closingBalance },
    });
  });

  await writeAudit({
    userId: actorId,
    action: 'cash.session.close',
    entity: 'CashDrawerSession',
    entityId: sessionId,
    summary: `Closed session with a difference of ${difference}`,
    after: { expectedBalance, closingBalance: payload.closingBalance, difference },
  });

  return prisma.cashDrawerSession.findUnique({ where: { id: sessionId } });
}

// ---------------------------------------------------------------------------
// Ledger / accounting overview
// ---------------------------------------------------------------------------

export interface LedgerSummary {
  revenueEarned: Array<{ currency: string; amount: number }>;
  cashCollected: Array<{ currency: string; amount: number }>;
  outstanding: Array<{ currency: string; amount: number }>;
}

/**
 * Distinguishes the three figures the clinic cares about:
 *  - revenue earned: billed (accrued) value of non-cancelled invoices
 *  - cash collected: payments actually received
 *  - outstanding debt: unpaid balance still owed by patients
 */
export async function getLedgerSummary(from?: string, to?: string): Promise<LedgerSummary> {
  const range = toRange(from, to);

  const [revenue, collected, outstanding] = await Promise.all([
    prisma.bill.groupBy({
      by: ['currency'],
      where: { status: { not: 'CANCELLED' }, ...(range ? { createdAt: range } : {}) },
      _sum: { totalAmount: true },
    }),
    prisma.payment.groupBy({
      by: ['currency'],
      where: range ? { paidAt: range } : {},
      _sum: { amount: true },
    }),
    prisma.bill.groupBy({
      by: ['currency'],
      where: { status: { in: ['UNPAID', 'PARTIAL'] } },
      _sum: { balance: true },
    }),
  ]);

  const map = (rows: Array<{ currency: string; _sum: { [key: string]: unknown } }>, field: string) =>
    rows
      .map((row) => ({ currency: row.currency, amount: round2(Number(row._sum[field] ?? 0)) }))
      .sort((a, b) => a.currency.localeCompare(b.currency));

  return {
    revenueEarned: map(revenue as never, 'totalAmount'),
    cashCollected: map(collected as never, 'amount'),
    outstanding: map(outstanding as never, 'balance'),
  };
}
