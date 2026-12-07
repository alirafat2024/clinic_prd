/**
 * Shared enum values and TypeScript unions used by both the API and the web app.
 * These mirror the Prisma enums so both sides stay in sync.
 */

function values<T extends readonly string[]>(items: T): T {
  return items;
}

export const GENDERS = values(['MALE', 'FEMALE', 'OTHER', 'UNKNOWN'] as const);
export type Gender = (typeof GENDERS)[number];

export const AGE_UNITS = values(['YEARS', 'MONTHS'] as const);
export type AgeUnit = (typeof AGE_UNITS)[number];

export const APPOINTMENT_STATUSES = values([
  'BOOKED',
  'ARRIVED',
  'WAITING',
  'IN_EXAMINATION',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
] as const);
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const VISIT_TYPES = values(['APPOINTMENT', 'WALK_IN', 'EMERGENCY'] as const);
export type VisitType = (typeof VISIT_TYPES)[number];

export const VISIT_STATUSES = values([
  'CHECKED_IN',
  'WAITING',
  'IN_EXAMINATION',
  'COMPLETED',
  'CANCELLED',
] as const);
export type VisitStatus = (typeof VISIT_STATUSES)[number];

export const VISIT_PRIORITIES = values(['NORMAL', 'URGENT', 'EMERGENCY'] as const);
export type VisitPriority = (typeof VISIT_PRIORITIES)[number];

export const EXAMINATION_STATUSES = values(['DRAFT', 'FINALIZED', 'AMENDED'] as const);
export type ExaminationStatus = (typeof EXAMINATION_STATUSES)[number];

export const DIAGNOSIS_TYPES = values(['PRIMARY', 'SECONDARY', 'DIFFERENTIAL'] as const);
export type DiagnosisType = (typeof DIAGNOSIS_TYPES)[number];

export const ALLERGY_SEVERITIES = values(['MILD', 'MODERATE', 'SEVERE', 'UNKNOWN'] as const);
export type AllergySeverity = (typeof ALLERGY_SEVERITIES)[number];

export const MEDICINE_FORMS = values([
  'TABLET',
  'CAPSULE',
  'SYRUP',
  'SUSPENSION',
  'INJECTION',
  'CREAM',
  'OINTMENT',
  'DROPS',
  'INHALER',
  'SUPPOSITORY',
  'PATCH',
  'OTHER',
] as const);
export type MedicineForm = (typeof MEDICINE_FORMS)[number];

export const PRESCRIPTION_STATUSES = values([
  'PENDING',
  'PARTIALLY_DISPENSED',
  'DISPENSED',
  'CANCELLED',
] as const);
export type PrescriptionStatus = (typeof PRESCRIPTION_STATUSES)[number];

export const PRESCRIPTION_ITEM_STATUSES = values([
  'PENDING',
  'PARTIALLY_DISPENSED',
  'DISPENSED',
  'CANCELLED',
] as const);
export type PrescriptionItemStatus = (typeof PRESCRIPTION_ITEM_STATUSES)[number];

export const LAB_PRIORITIES = values(['ROUTINE', 'URGENT', 'STAT'] as const);
export type LabPriority = (typeof LAB_PRIORITIES)[number];

export const LAB_REQUEST_STATUSES = values([
  'PENDING',
  'PARTIALLY_COMPLETED',
  'COMPLETED',
  'CANCELLED',
] as const);
export type LabRequestStatus = (typeof LAB_REQUEST_STATUSES)[number];

export const LAB_ITEM_STATUSES = values([
  'PENDING',
  'COLLECTED',
  'IN_PROGRESS',
  'COMPLETED',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
] as const);
export type LabItemStatus = (typeof LAB_ITEM_STATUSES)[number];

export const DIAGNOSTIC_SERVICE_STATUSES = values([
  'REQUESTED',
  'SCHEDULED',
  'IN_PROGRESS',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
] as const);
export type DiagnosticServiceStatus = (typeof DIAGNOSTIC_SERVICE_STATUSES)[number];

export const BILL_STATUSES = values([
  'DRAFT',
  'UNPAID',
  'PARTIAL',
  'PAID',
  'CANCELLED',
  'REFUNDED',
] as const);
export type BillStatus = (typeof BILL_STATUSES)[number];

export const BILL_ITEM_TYPES = values([
  'CONSULTATION',
  'LABORATORY',
  'DIAGNOSTIC',
  'MEDICINE',
  'PROCEDURE',
  'OTHER',
] as const);
export type BillItemType = (typeof BILL_ITEM_TYPES)[number];

export const PAYMENT_METHODS = values(['CASH', 'CARD', 'TRANSFER', 'CREDIT', 'MOBILE'] as const);
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const CURRENCIES = values(['AFN', 'USD'] as const);
export type Currency = (typeof CURRENCIES)[number];

export const INVENTORY_MOVEMENT_TYPES = values([
  'PURCHASE',
  'SALE',
  'DISPENSE',
  'ADJUSTMENT',
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'RETURN_IN',
  'RETURN_OUT',
  'EXPIRY_WRITE_OFF',
] as const);
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number];

export const FINANCIAL_TX_TYPES = values([
  'SERVICE_REVENUE',
  'PAYMENT',
  'REFUND',
  'EXPENSE',
  'INVENTORY_PURCHASE',
  'COST_OF_GOODS_SOLD',
  'SALARY',
  'ADVANCE',
  'OPENING_BALANCE',
  'OTHER',
] as const);
export type FinancialTxType = (typeof FINANCIAL_TX_TYPES)[number];

export const TX_DIRECTIONS = values(['DEBIT', 'CREDIT'] as const);
export type TxDirection = (typeof TX_DIRECTIONS)[number];

export const EMPLOYEE_STATUSES = values(['ACTIVE', 'INACTIVE', 'TERMINATED'] as const);
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const COMMISSION_TYPES = values(['NONE', 'FIXED', 'PERCENTAGE'] as const);
export type CommissionType = (typeof COMMISSION_TYPES)[number];

export const COMMISSION_BASES = values([
  'NONE',
  'SERVICES_PERFORMED',
  'PAYMENTS_COLLECTED',
] as const);
export type CommissionBasis = (typeof COMMISSION_BASES)[number];

export const NOTIFICATION_TYPES = values(['INFO', 'WARNING', 'ALERT', 'SUCCESS'] as const);
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** UI display order for the appointment/reception workflow. */
export const APPOINTMENT_FLOW: AppointmentStatus[] = [
  'BOOKED',
  'ARRIVED',
  'WAITING',
  'IN_EXAMINATION',
  'COMPLETED',
];
