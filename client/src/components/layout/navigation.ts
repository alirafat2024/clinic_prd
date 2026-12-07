import {
  CalendarDays,
  LayoutDashboard,
  ListOrdered,
  Pill,
  Receipt,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  Stethoscope,
  HeartPulse,
  FlaskConical,
  ClipboardPlus,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  labelKey: string;
  icon: LucideIcon;
  /** Any one of these permissions unlocks the item. */
  permissions: string[];
  /** Only exact/prefix matches highlight this item as active. */
  end?: boolean;
}

export interface NavSection {
  labelKey: string;
  items: NavItem[];
}

/** Phase 1 navigation. Items are hidden unless the user holds a matching permission. */
export const NAV_SECTIONS: NavSection[] = [
  {
    labelKey: 'nav.section.clinic',
    items: [
      { to: '/', labelKey: 'nav.dashboard', icon: LayoutDashboard, permissions: ['dashboard.view'], end: true },
      { to: '/patients', labelKey: 'nav.patients', icon: Users, permissions: ['patients.view'] },
      { to: '/appointments', labelKey: 'nav.appointments', icon: CalendarDays, permissions: ['appointments.view'] },
      { to: '/reception', labelKey: 'nav.reception', icon: ListOrdered, permissions: ['visits.view', 'visits.create'] },
      { to: '/doctor', labelKey: 'nav.doctor', icon: Stethoscope, permissions: ['examinations.view', 'examinations.create'] },
      { to: '/nurse', labelKey: 'nav.nurse', icon: HeartPulse, permissions: ['nursing.view', 'nursing.create'] },
      { to: '/laboratory', labelKey: 'nav.laboratory', icon: FlaskConical, permissions: ['laboratory.view'] },
      { to: '/diagnostics', labelKey: 'nav.diagnostics', icon: ClipboardPlus, permissions: ['diagnostics.view'] },
    ],
  },
  {
    labelKey: 'nav.section.finance',
    items: [
      {
        to: '/pharmacy',
        labelKey: 'nav.pharmacy',
        icon: Pill,
        permissions: ['medicines.view', 'inventory.view', 'prescriptions.dispense'],
      },
      {
        to: '/billing',
        labelKey: 'nav.billing',
        icon: Receipt,
        permissions: ['billing.view', 'payments.view', 'cash.view'],
      },
    ],
  },
  {
    labelKey: 'nav.section.administration',
    items: [
      { to: '/users', labelKey: 'nav.users', icon: UserCog, permissions: ['users.view'] },
      { to: '/roles', labelKey: 'nav.roles', icon: ShieldCheck, permissions: ['roles.view'] },
      { to: '/settings', labelKey: 'nav.settings', icon: Settings, permissions: ['settings.view'] },
    ],
  },
];
