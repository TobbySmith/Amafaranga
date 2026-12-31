export type NavRoute =
  | 'dashboard'
  | 'year-planner'
  | 'salary'
  | 'budget'
  | 'expenses'
  | 'income'
  | 'savings'
  | 'creditors'
  | 'reports'
  | 'transactions'
  | 'settings';

export type PaymentMethod =
  | 'Cash'
  | 'MTN MoMo'
  | 'Airtel Money'
  | 'Bank'
  | 'Card'
  | 'Other';

export type IncomeCategory =
  | 'Salary'
  | 'Bonus'
  | 'Additional Income'
  | 'Freelance'
  | 'Other Income';

export type CurrencyCode = 'RWF' | 'USD' | 'EUR';

export type DateFilterPreset =
  | 'this_month'
  | 'last_month'
  | 'last_3_months'
  | 'last_6_months'
  | 'this_year'
  | 'custom';

export interface SalaryConfig {
  id: string;
  monthKey: string; // YYYY-MM
  expectedSalary: number;
  payDay: number; // 1-31
  notes?: string;
  updatedAt: string;
}

export interface IncomeRecord {
  id: string;
  transactionCode: string;
  description: string;
  amount: number;
  category: IncomeCategory;
  date: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseRecord {
  id: string;
  transactionCode: string;
  description: string;
  amount: number;
  category: string; // Matches BudgetCategory.name
  date: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetCategory {
  id: string;
  name: string;
  monthlyLimit: number;
  color: string;
  isDefault: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyBudgetOverride {
  id: string;
  monthKey: string; // YYYY-MM
  categoryId: string;
  limitAmount: number;
  updatedAt: string;
}

export interface SavingsGoal {
  id: string;
  name: string;
  category: string;
  targetAmount: number;
  plannedMonthlyContribution: number;
  contributionType: 'fixed' | 'flexible';
  isDefault: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavingsTransaction {
  id: string;
  transactionCode: string;
  goalId: string;
  type: 'contribution' | 'withdrawal';
  amount: number;
  date: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type CreditorCategory =
  | 'Bank Loan'
  | 'Mobile Loan'
  | 'Personal'
  | 'Supplier'
  | 'Rent & Utilities'
  | 'Card & Credit'
  | 'Other';

export interface CreditorRecord {
  id: string;
  creditorCode: string;
  name: string;
  category: CreditorCategory;
  contact: string;
  originalAmount: number;
  interestRate: number;
  dueDate: string; // YYYY-MM-DD or ''
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreditorTransaction {
  id: string;
  transactionCode: string;
  creditorId: string;
  type: 'repayment' | 'borrowing';
  amount: number;
  date: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  linkedExpenseId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type UnifiedTransactionKind =
  | 'expense'
  | 'income'
  | 'savings_contribution'
  | 'savings_withdrawal';

export interface UnifiedTransaction {
  id: string;
  transactionCode: string;
  kind: UnifiedTransactionKind;
  description: string;
  category: string;
  amount: number;
  date: string;
  paymentMethod: string;
  notes?: string;
  sourceTable: 'expenses' | 'income' | 'savings';
}

export interface AppPreferences {
  theme: 'dark' | 'light';
  currency: CurrencyCode;
  selectedMonth: string; // YYYY-MM
  datePreset: DateFilterPreset;
  customStartDate: string;
  customEndDate: string;
  budgetWarningThreshold: number; // e.g., 80 (%)
  budgetAlertsEnabled: boolean;
  budgetExceedAlertsEnabled: boolean;
  sidebarCollapsed: boolean;
  pinEnabled: boolean;
  pinHash: string;
  biometricEnabled: boolean;
  biometricCredentialId: string;
}

export interface BackupPayload {
  schemaVersion: number;
  appName: string;
  exportedAt: string;
  data: {
    salaryConfigs: SalaryConfig[];
    incomeTransactions: IncomeRecord[];
    expenseTransactions: ExpenseRecord[];
    budgetCategories: BudgetCategory[];
    monthlyBudgets: MonthlyBudgetOverride[];
    savingsGoals: SavingsGoal[];
    savingsTransactions: SavingsTransaction[];
    creditors?: CreditorRecord[];
    creditorTransactions?: CreditorTransaction[];
  };
  preferences?: Partial<AppPreferences>;
}
