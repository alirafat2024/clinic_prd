/** Shapes returned by GET /api/dashboard/overview. */

export interface CashBalanceLine {
  currency: string;
  balance: number;
}

export interface TopServiceLine {
  serviceId: string | null;
  name: string;
  count: number;
  amount: number;
}

export interface StockAlertLine {
  medicineId: string;
  name: string;
  code: string;
  stock: number;
  minStock: number;
}

export interface ExpiryAlertLine {
  medicineId: string;
  name: string;
  code: string;
  batchNumber: string;
  quantity: number;
  expirationDate: string | null;
}

export interface DashboardOverview {
  generatedAt: string;
  clinicDate: string;
  /** Which sensitive sections the requesting role is allowed to see. */
  can: {
    finance: boolean;
    inventory: boolean;
    laboratory: boolean;
  };
  patientsToday: number;
  newPatientsToday: number;
  appointmentsToday: number;
  waitingPatients: number;
  completedConsultationsToday: number;
  revenueToday: number | null;
  outstandingDebt: number | null;
  expensesToday: number | null;
  cashBalances: CashBalanceLine[] | null;
  topServices: TopServiceLine[];
  lowStockMedicines: StockAlertLine[] | null;
  expiringMedicines: ExpiryAlertLine[] | null;
  pendingLabTests: number | null;
}
