import Papa from 'papaparse';
import { format, parseISO } from 'date-fns';
import type {
  BudgetCategory,
  CurrencyCode,
  ExpenseRecord,
  IncomeRecord,
  MonthlyBudgetOverride,
  SalaryConfig,
  SavingsGoal,
  SavingsTransaction,
} from '../types/finance';
import {
  calculateBudgetUtilization,
  calculatePeriodSummary,
  filterByDateRange,
  type CategorySpendItem,
  type CreditorMetrics,
} from './calculations';
import { getMonthDateBounds } from '../utils/formatters';

function formatMonthForFilename(monthKey: string): string {
  const parsed = parseISO(`${monthKey}-01`);
  return format(parsed, 'MMMM_yyyy');
}

function downloadCsv(csvContent: string, filename: string): void {
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvContent], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportMonthlyExpensesCsv(
  monthKey: string,
  expenses: ExpenseRecord[],
  currency: CurrencyCode
): number {
  const { start, end } = getMonthDateBounds(monthKey);
  const rows = filterByDateRange(expenses, start, end)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => ({
      'Transaction ID': e.transactionCode,
      Date: e.date,
      Description: e.description,
      Category: e.category,
      'Payment Method': e.paymentMethod,
      Currency: currency,
      Amount: e.amount,
      Notes: e.notes || '',
    }));

  const csv = Papa.unparse(rows, {
    columns: [
      'Transaction ID',
      'Date',
      'Description',
      'Category',
      'Payment Method',
      'Currency',
      'Amount',
      'Notes',
    ],
  });
  downloadCsv(csv, `Monthly_Expenses_${formatMonthForFilename(monthKey)}.csv`);
  return rows.length;
}

export function exportMonthlyIncomeCsv(
  monthKey: string,
  income: IncomeRecord[],
  currency: CurrencyCode
): number {
  const { start, end } = getMonthDateBounds(monthKey);
  const rows = filterByDateRange(income, start, end)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((i) => ({
      'Transaction ID': i.transactionCode,
      Date: i.date,
      Description: i.description,
      Category: i.category,
      'Payment Method': i.paymentMethod,
      Currency: currency,
      Amount: i.amount,
      Notes: i.notes || '',
    }));

  const csv = Papa.unparse(rows, {
    columns: [
      'Transaction ID',
      'Date',
      'Description',
      'Category',
      'Payment Method',
      'Currency',
      'Amount',
      'Notes',
    ],
  });
  downloadCsv(csv, `Monthly_Income_${formatMonthForFilename(monthKey)}.csv`);
  return rows.length;
}

export function exportMonthlySavingsCsv(
  monthKey: string,
  savings: SavingsTransaction[],
  goals: SavingsGoal[],
  currency: CurrencyCode
): number {
  const { start, end } = getMonthDateBounds(monthKey);
  const goalMap = new Map(goals.map((g) => [g.id, g.name]));
  const rows = filterByDateRange(savings, start, end)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((s) => ({
      'Transaction ID': s.transactionCode,
      Date: s.date,
      'Savings Account': goalMap.get(s.goalId) || 'Savings',
      Type: s.type === 'contribution' ? 'Contribution' : 'Withdrawal',
      'Payment Method': s.paymentMethod,
      Currency: currency,
      Amount: s.amount,
      Notes: s.notes || '',
    }));

  const csv = Papa.unparse(rows, {
    columns: [
      'Transaction ID',
      'Date',
      'Savings Account',
      'Type',
      'Payment Method',
      'Currency',
      'Amount',
      'Notes',
    ],
  });
  downloadCsv(csv, `Monthly_Savings_${formatMonthForFilename(monthKey)}.csv`);
  return rows.length;
}

export function exportMonthlyBudgetCsv(
  monthKey: string,
  budgetItems: CategorySpendItem[],
  currency: CurrencyCode
): number {
  const rows = budgetItems.map((item) => ({
    Month: monthKey,
    Category: item.name,
    Currency: currency,
    'Budget Limit': item.limit,
    'Actual Spent': item.spent,
    Remaining: item.remaining,
    'Utilization (%)': Number(item.utilizationPct.toFixed(2)),
    Status: item.status.toUpperCase(),
  }));

  const csv = Papa.unparse(rows, {
    columns: [
      'Month',
      'Category',
      'Currency',
      'Budget Limit',
      'Actual Spent',
      'Remaining',
      'Utilization (%)',
      'Status',
    ],
  });
  downloadCsv(csv, `Monthly_Budget_${formatMonthForFilename(monthKey)}.csv`);
  return rows.length;
}

export function exportMonthlyAllTransactionsCsv(params: {
  monthKey: string;
  expenses: ExpenseRecord[];
  income: IncomeRecord[];
  savings: SavingsTransaction[];
  savingsGoals: SavingsGoal[];
  currency: CurrencyCode;
}): number {
  const { start, end } = getMonthDateBounds(params.monthKey);
  const goalMap = new Map(params.savingsGoals.map((g) => [g.id, g.name]));

  const rows = [
    ...filterByDateRange(params.income, start, end).map((i) => ({
      'Transaction ID': i.transactionCode,
      Date: i.date,
      Type: 'Income',
      Category: i.category,
      Description: i.description,
      'Payment Method': i.paymentMethod,
      Currency: params.currency,
      Amount: i.amount,
      Notes: i.notes || '',
    })),
    ...filterByDateRange(params.expenses, start, end).map((e) => ({
      'Transaction ID': e.transactionCode,
      Date: e.date,
      Type: 'Expense',
      Category: e.category,
      Description: e.description,
      'Payment Method': e.paymentMethod,
      Currency: params.currency,
      Amount: e.amount,
      Notes: e.notes || '',
    })),
    ...filterByDateRange(params.savings, start, end).map((s) => ({
      'Transaction ID': s.transactionCode,
      Date: s.date,
      Type:
        s.type === 'contribution'
          ? 'Savings Contribution'
          : 'Savings Withdrawal',
      Category: goalMap.get(s.goalId) || 'Savings',
      Description: `${s.type === 'contribution' ? 'Deposit' : 'Withdrawal'} - ${
        goalMap.get(s.goalId) || 'Savings'
      }`,
      'Payment Method': s.paymentMethod,
      Currency: params.currency,
      Amount: s.amount,
      Notes: s.notes || '',
    })),
  ].sort((a, b) => a.Date.localeCompare(b.Date));

  const csv = Papa.unparse(rows, {
    columns: [
      'Transaction ID',
      'Date',
      'Type',
      'Category',
      'Description',
      'Payment Method',
      'Currency',
      'Amount',
      'Notes',
    ],
  });
  downloadCsv(
    csv,
    `Monthly_Transactions_${formatMonthForFilename(params.monthKey)}.csv`
  );
  return rows.length;
}

export function exportMonthlyFinancialReportCsv(params: {
  monthKey: string;
  income: IncomeRecord[];
  expenses: ExpenseRecord[];
  savings: SavingsTransaction[];
  categories: BudgetCategory[];
  overrides: MonthlyBudgetOverride[];
  salaryConfigs: SalaryConfig[];
  warningThreshold: number;
  currency: CurrencyCode;
}): void {
  const { start, end } = getMonthDateBounds(params.monthKey);
  const summary = calculatePeriodSummary({
    start,
    end,
    monthKeyForSalary: params.monthKey,
    incomeTransactions: params.income,
    expenseTransactions: params.expenses,
    savingsTransactions: params.savings,
    salaryConfigs: params.salaryConfigs,
  });

  const budgetRows = calculateBudgetUtilization({
    monthKey: params.monthKey,
    categories: params.categories,
    overrides: params.overrides,
    expenseTransactions: params.expenses,
    warningThreshold: params.warningThreshold,
  });

  const rows: Array<Record<string, string | number>> = [
    {
      Section: 'Summary',
      Item: 'Expected Monthly Salary',
      Category: 'Salary',
      Currency: params.currency,
      Amount: summary.expectedSalary,
      Detail: params.monthKey,
    },
    {
      Section: 'Summary',
      Item: 'Actual Monthly Salary Received',
      Category: 'Salary',
      Currency: params.currency,
      Amount: summary.monthlySalary,
      Detail: params.monthKey,
    },
    {
      Section: 'Summary',
      Item: 'Total Income',
      Category: 'Income',
      Currency: params.currency,
      Amount: summary.totalIncome,
      Detail: params.monthKey,
    },
    {
      Section: 'Summary',
      Item: 'Total Expenses',
      Category: 'Expenses',
      Currency: params.currency,
      Amount: summary.totalExpenses,
      Detail: params.monthKey,
    },
    {
      Section: 'Summary',
      Item: 'Savings Contributions',
      Category: 'Savings',
      Currency: params.currency,
      Amount: summary.savingsContributions,
      Detail: `Withdrawals: ${summary.savingsWithdrawals}`,
    },
    {
      Section: 'Summary',
      Item: 'Remaining Monthly Balance',
      Category: 'Balance',
      Currency: params.currency,
      Amount: summary.remainingBalance,
      Detail: 'Income - Expenses - Net Savings',
    },
    ...budgetRows.map((b) => ({
      Section: 'Budget Breakdown',
      Item: b.name,
      Category: b.status.toUpperCase(),
      Currency: params.currency,
      Amount: b.spent,
      Detail: `Limit: ${b.limit} | Remaining: ${b.remaining} | Utilization: ${b.utilizationPct.toFixed(1)}%`,
    })),
  ];

  const csv = Papa.unparse(rows, {
    columns: ['Section', 'Item', 'Category', 'Currency', 'Amount', 'Detail'],
  });
  downloadCsv(
    csv,
    `Monthly_Financial_Report_${formatMonthForFilename(params.monthKey)}.csv`
  );
}

export function exportAllFinancialDataCsv(params: {
  income: IncomeRecord[];
  expenses: ExpenseRecord[];
  savings: SavingsTransaction[];
  savingsGoals: SavingsGoal[];
  currency: CurrencyCode;
}): number {
  const goalMap = new Map(params.savingsGoals.map((g) => [g.id, g.name]));

  const rows = [
    ...params.income.map((i) => ({
      'Transaction ID': i.transactionCode,
      Date: i.date,
      Type: 'Income',
      Category: i.category,
      Description: i.description,
      'Payment Method': i.paymentMethod,
      Currency: params.currency,
      Amount: i.amount,
      Notes: i.notes || '',
    })),
    ...params.expenses.map((e) => ({
      'Transaction ID': e.transactionCode,
      Date: e.date,
      Type: 'Expense',
      Category: e.category,
      Description: e.description,
      'Payment Method': e.paymentMethod,
      Currency: params.currency,
      Amount: e.amount,
      Notes: e.notes || '',
    })),
    ...params.savings.map((s) => ({
      'Transaction ID': s.transactionCode,
      Date: s.date,
      Type:
        s.type === 'contribution'
          ? 'Savings Contribution'
          : 'Savings Withdrawal',
      Category: goalMap.get(s.goalId) || 'Savings',
      Description: `${s.type === 'contribution' ? 'Deposit' : 'Withdrawal'} - ${
        goalMap.get(s.goalId) || 'Savings'
      }`,
      'Payment Method': s.paymentMethod,
      Currency: params.currency,
      Amount: s.amount,
      Notes: s.notes || '',
    })),
  ].sort((a, b) => a.Date.localeCompare(b.Date));

  const csv = Papa.unparse(rows, {
    columns: [
      'Transaction ID',
      'Date',
      'Type',
      'Category',
      'Description',
      'Payment Method',
      'Currency',
      'Amount',
      'Notes',
    ],
  });
  const stamp = format(new Date(), 'yyyy-MM-dd');
  downloadCsv(csv, `All_Financial_Data_${stamp}.csv`);
  return rows.length;
}

export function exportCreditorsCsv(
  metrics: CreditorMetrics[],
  currency: CurrencyCode
): number {
  const rows = metrics.map((m) => ({
    'Creditor ID': m.creditor.creditorCode,
    Name: m.creditor.name,
    Category: m.creditor.category,
    Contact: m.creditor.contact || '',
    Currency: currency,
    'Total Borrowed': m.totalBorrowed,
    'Total Repaid': m.totalRepaid,
    'Remaining Balance': m.remainingBalance,
    'Interest (%)': m.creditor.interestRate,
    'Due Date': m.creditor.dueDate || '',
    Status: m.status.toUpperCase(),
    Notes: m.creditor.notes || '',
  }));

  const csv = Papa.unparse(rows, {
    columns: [
      'Creditor ID',
      'Name',
      'Category',
      'Contact',
      'Currency',
      'Total Borrowed',
      'Total Repaid',
      'Remaining Balance',
      'Interest (%)',
      'Due Date',
      'Status',
      'Notes',
    ],
  });
  const stamp = format(new Date(), 'yyyy-MM-dd');
  downloadCsv(csv, `Creditors_${stamp}.csv`);
  return rows.length;
}
