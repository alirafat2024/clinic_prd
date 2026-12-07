import { Router } from 'express';
import { z } from 'zod';
import {
  billCancelSchema,
  billCreateSchema,
  billListQuerySchema,
  cashDrawerCreateSchema,
  cashDrawerSessionCloseSchema,
  cashDrawerSessionOpenSchema,
  ledgerQuerySchema,
  paymentCreateSchema,
  paymentListQuerySchema,
  type BillCreateInput,
  type BillListQuery,
  type CashDrawerCreateInput,
  type CashDrawerSessionCloseInput,
  type CashDrawerSessionOpenInput,
  type LedgerQuery,
  type PaymentCreateInput,
  type PaymentListQuery,
} from '@clinic/shared';
import { asyncHandler, sendCreated, sendOk } from '../../lib/http';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import * as billingService from './billing.service';

export const billingRouter = Router();
billingRouter.use(authenticate);

const idParams = z.object({ id: z.string().min(1) });
const sessionIdParams = z.object({ sessionId: z.string().min(1) });

// --- Bills ---

billingRouter.get(
  '/bills',
  requirePermission('billing.view'),
  validateQuery(billListQuerySchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await billingService.listBills(req.query as unknown as BillListQuery));
  }),
);

billingRouter.post(
  '/bills',
  requirePermission('billing.create'),
  validateBody(billCreateSchema),
  asyncHandler(async (req, res) => {
    sendCreated(res, await billingService.createBill(req.body as BillCreateInput, req.user!.id));
  }),
);

billingRouter.get(
  '/bills/:id',
  requirePermission('billing.view'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await billingService.getBill(req.params.id as string));
  }),
);

billingRouter.post(
  '/bills/:id/cancel',
  requirePermission('billing.cancel'),
  validateParams(idParams),
  validateBody(billCancelSchema),
  asyncHandler(async (req, res) => {
    const { reason } = req.body as { reason: string };
    sendOk(res, await billingService.cancelBill(req.params.id as string, reason, req.user!.id));
  }),
);

// --- Payments ---

billingRouter.get(
  '/payments',
  requirePermission('payments.view'),
  validateQuery(paymentListQuerySchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await billingService.listPayments(req.query as unknown as PaymentListQuery));
  }),
);

billingRouter.post(
  '/bills/:id/payments',
  requirePermission('payments.create'),
  validateParams(idParams),
  validateBody(paymentCreateSchema),
  asyncHandler(async (req, res) => {
    sendCreated(res, await billingService.createPayment(req.params.id as string, req.body as PaymentCreateInput, req.user!.id));
  }),
);

// --- Cash drawers ---

billingRouter.get(
  '/cash-drawers',
  requirePermission('cash.view'),
  asyncHandler(async (_req, res) => {
    sendOk(res, await billingService.listCashDrawers());
  }),
);

billingRouter.post(
  '/cash-drawers',
  requirePermission('cash.create'),
  validateBody(cashDrawerCreateSchema),
  asyncHandler(async (req, res) => {
    sendCreated(res, await billingService.createCashDrawer(req.body as CashDrawerCreateInput, req.user!.id));
  }),
);

billingRouter.post(
  '/cash-drawers/sessions',
  requirePermission('cash.create'),
  validateBody(cashDrawerSessionOpenSchema),
  asyncHandler(async (req, res) => {
    sendCreated(res, await billingService.openDrawerSession(req.body as CashDrawerSessionOpenInput, req.user!.id));
  }),
);

billingRouter.post(
  '/cash-drawers/sessions/:sessionId/close',
  requirePermission('cash.edit'),
  validateParams(sessionIdParams),
  validateBody(cashDrawerSessionCloseSchema),
  asyncHandler(async (req, res) => {
    sendOk(
      res,
      await billingService.closeDrawerSession(
        req.params.sessionId as string,
        req.body as CashDrawerSessionCloseInput,
        req.user!.id,
      ),
    );
  }),
);

// --- Ledger ---

billingRouter.get(
  '/ledger',
  requirePermission('reports.view'),
  validateQuery(ledgerQuerySchema),
  asyncHandler(async (req, res) => {
    const { from, to } = req.query as unknown as LedgerQuery;
    sendOk(res, await billingService.getLedgerSummary(from, to));
  }),
);
