/**
 * Central permission catalog and role templates.
 *
 * Permissions are enforced on the backend. The frontend uses the same catalog
 * only to hide/disable controls — never as the source of truth.
 */

export const PERMISSION_ACTIONS = [
  'view',
  'create',
  'edit',
  'cancel',
  'print',
  'export',
  'approve',
  'dispense',
  'adjust',
] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export const PERMISSION_MODULES = [
  'dashboard',
  'services',
  'diagnostics',
  'nursing',
  'patients',
  'documents',
  'appointments',
  'visits',
  'examinations',
  'prescriptions',
  'laboratory',
  'medicines',
  'inventory',
  'suppliers',
  'purchases',
  'billing',
  'payments',
  'expenses',
  'cash',
  'reports',
  'employees',
  'payroll',
  'commissions',
  'users',
  'roles',
  'settings',
  'audit',
  'notifications',
] as const;
export type PermissionModule = (typeof PERMISSION_MODULES)[number];

export type PermissionKey = `${PermissionModule}.${PermissionAction}`;

/** Which actions make sense for each module. */
export const MODULE_ACTIONS: Record<PermissionModule, PermissionAction[]> = {
  dashboard: ['view'],
  services: ['view', 'create', 'edit'],
  diagnostics: ['view', 'create', 'edit', 'approve', 'print'],
  nursing: ['view', 'create', 'edit'],
  patients: ['view', 'create', 'edit', 'cancel', 'print', 'export', 'approve'],
  documents: ['view', 'create', 'edit', 'cancel'],
  appointments: ['view', 'create', 'edit', 'cancel', 'print', 'export'],
  visits: ['view', 'create', 'edit', 'cancel', 'print'],
  examinations: ['view', 'create', 'edit', 'approve', 'print', 'export'],
  prescriptions: ['view', 'create', 'edit', 'cancel', 'print', 'dispense'],
  laboratory: ['view', 'create', 'edit', 'approve', 'print', 'export'],
  medicines: ['view', 'create', 'edit', 'cancel', 'export'],
  inventory: ['view', 'create', 'edit', 'adjust', 'export'],
  suppliers: ['view', 'create', 'edit', 'cancel'],
  purchases: ['view', 'create', 'edit', 'cancel', 'approve', 'print', 'export'],
  billing: ['view', 'create', 'edit', 'cancel', 'print', 'export'],
  payments: ['view', 'create', 'cancel', 'print', 'export'],
  expenses: ['view', 'create', 'edit', 'cancel', 'approve', 'export'],
  cash: ['view', 'create', 'edit', 'adjust', 'export'],
  reports: ['view', 'print', 'export'],
  employees: ['view', 'create', 'edit', 'cancel'],
  payroll: ['view', 'create', 'edit', 'approve', 'print', 'export'],
  commissions: ['view', 'create', 'edit', 'approve', 'export'],
  users: ['view', 'create', 'edit', 'cancel'],
  roles: ['view', 'create', 'edit', 'cancel'],
  settings: ['view', 'edit'],
  audit: ['view', 'export'],
  notifications: ['view', 'create', 'edit', 'cancel'],
};

export interface PermissionDescriptor {
  key: PermissionKey;
  module: PermissionModule;
  action: PermissionAction;
  description: string;
}

export const ALL_PERMISSIONS: PermissionDescriptor[] = PERMISSION_MODULES.flatMap((module) =>
  MODULE_ACTIONS[module].map((action) => ({
    key: `${module}.${action}` as PermissionKey,
    module,
    action,
    description: `${action} ${module}`,
  })),
);

export const ALL_PERMISSION_KEYS: PermissionKey[] = ALL_PERMISSIONS.map((p) => p.key);

export const SYSTEM_ROLE_NAMES = [
  'SYSTEM_ADMIN',
  'RECEPTIONIST',
  'DOCTOR',
  'NURSE',
  'LABORATORY_STAFF',
  'PHARMACIST',
  'ACCOUNTANT',
  'CLINIC_MANAGER',
] as const;
export type SystemRoleName = (typeof SYSTEM_ROLE_NAMES)[number];

export interface RoleTemplate {
  name: SystemRoleName;
  label: string;
  description: string;
  /** '*' grants every permission in the catalog. */
  permissions: PermissionKey[] | '*';
}

const viewAll: PermissionKey[] = ['dashboard.view'];

export const ROLE_TEMPLATES: RoleTemplate[] = [
  {
    name: 'SYSTEM_ADMIN',
    label: 'مدیر سیستم',
    description: 'Full access to every module and setting.',
    permissions: '*',
  },
  {
    name: 'CLINIC_MANAGER',
    label: 'مدیر کلینیک',
    description: 'Oversight of operations, finance and reporting without system administration.',
    permissions: [
      ...viewAll,
      'patients.view',
      'patients.export',
      'patients.approve',
      'appointments.view',
      'appointments.create',
      'appointments.edit',
      'appointments.cancel',
      'appointments.export',
      'visits.view',
      'examinations.view',
      'prescriptions.view',
      'laboratory.view',
      'services.view',
      'diagnostics.view',
      'diagnostics.approve',
      'medicines.view',
      'inventory.view',
      'inventory.export',
      'suppliers.view',
      'purchases.view',
      'purchases.approve',
      'billing.view',
      'billing.export',
      'payments.view',
      'payments.export',
      'expenses.view',
      'expenses.approve',
      'expenses.export',
      'cash.view',
      'cash.export',
      'reports.view',
      'reports.print',
      'reports.export',
      'employees.view',
      'employees.create',
      'employees.edit',
      'payroll.view',
      'payroll.approve',
      'payroll.export',
      'commissions.view',
      'commissions.approve',
      'commissions.export',
      'users.view',
      'roles.view',
      'settings.view',
      'audit.view',
      'notifications.view',
      'notifications.create',
    ],
  },
  {
    name: 'RECEPTIONIST',
    label: 'مسؤول پذیرش',
    description: 'Patient registration, appointments and reception queue management.',
    permissions: [
      ...viewAll,
      'patients.view',
      'patients.create',
      'patients.edit',
      'patients.print',
      'documents.view',
      'documents.create',
      'appointments.view',
      'appointments.create',
      'appointments.edit',
      'appointments.cancel',
      'appointments.print',
      'visits.view',
      'visits.create',
      'visits.edit',
      'visits.print',
      'laboratory.view',
      'laboratory.create',
      'diagnostics.view',
      'diagnostics.create',
      'services.view',
      'billing.view',
      'billing.create',
      'billing.print',
      'payments.view',
      'payments.create',
      'payments.print',
      'notifications.view',
    ],
  },
  {
    name: 'DOCTOR',
    label: 'داکتر',
    description: 'Clinical workspace: examinations, prescriptions and lab requests.',
    permissions: [
      ...viewAll,
      'patients.view',
      'patients.edit',
      'patients.print',
      'documents.view',
      'documents.create',
      'appointments.view',
      'nursing.view',
      'nursing.create',
      'nursing.edit',
      'appointments.edit',
      'visits.view',
      'visits.edit',
      'examinations.view',
      'examinations.create',
      'examinations.edit',
      'examinations.approve',
      'examinations.print',
      'prescriptions.view',
      'prescriptions.create',
      'prescriptions.edit',
      'prescriptions.cancel',
      'prescriptions.print',
      'laboratory.view',
      'laboratory.create',
      'diagnostics.view',
      'diagnostics.create',
      'services.view',
      'medicines.view',
      'laboratory.print',
      'notifications.view',
    ],
  },
  {
    name: 'NURSE',
    label: 'نرس',
    description: 'Vitals, triage and queue support.',
    permissions: [
      ...viewAll,
      'patients.view',
      'appointments.view',
      'appointments.edit',
      'visits.view',
      'visits.create',
      'visits.edit',
      'nursing.view',
      'nursing.create',
      'nursing.edit',
      'diagnostics.view',
      'diagnostics.create',
      'diagnostics.edit',
      'services.view',
      'examinations.view',
      'laboratory.view',
      'notifications.view',
    ],
  },
  {
    name: 'LABORATORY_STAFF',
    label: 'کارمند لابراتوار',
    description: 'Sample collection, results entry and approval.',
    permissions: [
      ...viewAll,
      'patients.view',
      'visits.view',
      'laboratory.view',
      'laboratory.create',
      'laboratory.edit',
      'laboratory.approve',
      'laboratory.print',
      'laboratory.export',
      'diagnostics.view',
      'notifications.view',
    ],
  },
  {
    name: 'PHARMACIST',
    label: 'دواپز',
    description: 'Medicine catalog, inventory and prescription dispensing.',
    permissions: [
      ...viewAll,
      'patients.view',
      'prescriptions.view',
      'prescriptions.dispense',
      'prescriptions.print',
      'medicines.view',
      'medicines.create',
      'medicines.edit',
      'medicines.export',
      'inventory.view',
      'inventory.create',
      'inventory.edit',
      'inventory.adjust',
      'inventory.export',
      'suppliers.view',
      'suppliers.create',
      'suppliers.edit',
      'purchases.view',
      'purchases.create',
      'purchases.edit',
      'purchases.print',
      'billing.view',
      'billing.create',
      'payments.view',
      'notifications.view',
    ],
  },
  {
    name: 'ACCOUNTANT',
    label: 'حسابدار',
    description: 'Billing, payments, expenses, cash drawers and financial reports.',
    permissions: [
      ...viewAll,
      'patients.view',
      'diagnostics.view',
      'services.view',
      'billing.view',
      'billing.create',
      'billing.edit',
      'billing.cancel',
      'billing.print',
      'billing.export',
      'payments.view',
      'payments.create',
      'payments.cancel',
      'payments.print',
      'payments.export',
      'expenses.view',
      'expenses.create',
      'expenses.edit',
      'expenses.approve',
      'expenses.export',
      'cash.view',
      'cash.create',
      'cash.edit',
      'cash.adjust',
      'cash.export',
      'purchases.view',
      'suppliers.view',
      'reports.view',
      'reports.print',
      'reports.export',
      'payroll.view',
      'payroll.export',
      'commissions.view',
      'commissions.export',
      'notifications.view',
    ],
  },
];

export const ROLE_TEMPLATES_BY_NAME: Record<SystemRoleName, RoleTemplate> = ROLE_TEMPLATES.reduce(
  (acc, template) => {
    acc[template.name] = template;
    return acc;
  },
  {} as Record<SystemRoleName, RoleTemplate>,
);

export function permissionKey(module: PermissionModule, action: PermissionAction): PermissionKey {
  return `${module}.${action}`;
}

/** Returns true when the granted set satisfies the required permission. */
export function grants(granted: readonly string[], required: PermissionKey): boolean {
  return granted.includes(required) || granted.includes('*');
}

export function grantsAny(granted: readonly string[], required: readonly PermissionKey[]): boolean {
  return required.some((key) => grants(granted, key));
}
