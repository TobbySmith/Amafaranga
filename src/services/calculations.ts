import { eachMonthOfInterval, format, parseISO } from 'date-fns';
import type {
  BudgetCategory,
  CreditorRecord,
  CreditorTransaction,
  ExpenseRecord,
  IncomeRecord,
  MonthlyBudgetOverride,
  SalaryConfig,
  SavingsGoal,
  SavingsTransaction,
  UnifiedTransaction,
} from '../types/finance';
import { formatMonthShort, getMonthDateBounds, getPreviousMonthKey } from '../utils/formatters';

export interface PeriodSummary {
  monthlySalary: number;
  expectedSalary: number;
  totalIncome: number;
  totalExpenses: number;
  savingsContributions: number;
  savingsWithdrawals: number;
  netSavings: number;
  remainingBalance: number;
}

export function filterByDateRange<T extends { date: string }>(
  items: T[],
  start: string,
  end: string
): T[] {
  return items.filter((item) => item.date >= start && item.date <= end);
}

export function calculatePeriodSummary(params: {
  start: string;
  end: string;
  monthKeyForSalary?: string;
  incomeTransactions: IncomeRecord[];
  expenseTransactions: ExpenseRecord[];
  savingsTransactions: SavingsTransaction[];
  salaryConfigs: SalaryConfig[];
}): PeriodSummary {
  const inc = filterByDateRange(params.incomeTransactions, params.start, params.end);
  const exp = filterByDateRange(params.expenseTransactions, params.start, params.end);
  const sav = filterByDateRange(params.savingsTransactions, params.start, params.end);

  const monthlySalary = inc
    .filter((i) => i.category === 'Salary')
    .reduce((sum, i) => sum + i.amount, 0);

  const expectedSalary = params.monthKeyForSalary
    ? params.salaryConfigs.find((s) => s.monthKey === params.monthKeyForSalary)?.expectedSalary ?? 0
    : 0;

  const totalIncome = inc.reduce((sum, i) => sum + i.amount, 0);
  const totalExpenses = exp.reduce((sum, e) => sum + e.amount, 0);

  const savingsContributions = sav
    .filter((s) => s.type === 'contribution')
    .reduce((sum, s) => sum + s.amount, 0);
  const savingsWithdrawals = sav
    .filter((s) => s.type === 'withdrawal')
    .reduce((sum, s) => sum + s.amount, 0);
  const netSavings = savingsContributions - savingsWithdrawals;

  const remainingBalance = totalIncome - totalExpenses - netSavings;

  return {
    monthlySalary,
    expectedSalary,
    totalIncome,
    totalExpenses,
    savingsContributions,
    savingsWithdrawals,
    netSavings,
    remainingBalance,
  };
}

export function computePercentChange(
  current: number,
  previous: number,
  hasPriorRecords: boolean
): number | null {
  if (!hasPriorRecords || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function calculateMonthComparisons(params: {
  selectedMonth: string;
  incomeTransactions: IncomeRecord[];
  expenseTransactions: ExpenseRecord[];
  savingsTransactions: SavingsTransaction[];
  salaryConfigs: SalaryConfig[];
}) {
  const prevMonth = getPreviousMonthKey(params.selectedMonth);
  const currBounds = getMonthDateBounds(params.selectedMonth);
  const prevBounds = getMonthDateBounds(prevMonth);

  const current = calculatePeriodSummary({
    ...currBounds,
    monthKeyForSalary: params.selectedMonth,
    incomeTransactions: params.incomeTransactions,
    expenseTransactions: params.expenseTransactions,
    savingsTransactions: params.savingsTransactions,
    salaryConfigs: params.salaryConfigs,
  });

  const previous = calculatePeriodSummary({
    ...prevBounds,
    monthKeyForSalary: prevMonth,
    incomeTransactions: params.incomeTransactions,
    expenseTransactions: params.expenseTransactions,
    savingsTransactions: params.savingsTransactions,
    salaryConfigs: params.salaryConfigs,
  });

  const hasPriorInc = filterByDateRange(params.incomeTransactions, prevBounds.start, prevBounds.end).length > 0;
  const hasPriorExp = filterByDateRange(params.expenseTransactions, prevBounds.start, prevBounds.end).length > 0;
  const hasPriorSav = filterByDateRange(params.savingsTransactions, prevBounds.start, prevBounds.end).length > 0;
  const hasPriorAny = hasPriorInc || hasPriorExp || hasPriorSav;

  return {
    salary: computePercentChange(current.monthlySalary, previous.monthlySalary, hasPriorInc),
    income: computePercentChange(current.totalIncome, previous.totalIncome, hasPriorInc),
    expenses: computePercentChange(current.totalExpenses, previous.totalExpenses, hasPriorExp),
    savings: computePercentChange(current.netSavings, previous.netSavings, hasPriorSav),
    balance: computePercentChange(current.remainingBalance, previous.remainingBalance, hasPriorAny),
  };
}

export interface MonthlyChartPoint {
  monthKey: string;
  label: string;
  income: number;
  expenses: number;
  savings: number;
  balance: number;
  cumulativeSavings: number;
}

export function buildMonthlySeries(params: {
  start: string;
  end: string;
  incomeTransactions: IncomeRecord[];
  expenseTransactions: ExpenseRecord[];
  savingsTransactions: SavingsTransaction[];
}): MonthlyChartPoint[] {
  const startDate = parseISO(params.start);
  const endDate = parseISO(params.end);
  const months = eachMonthOfInterval({
    start: startDate <= endDate ? startDate : endDate,
    end: startDate <= endDate ? endDate : startDate,
  });

  let runningSavings = params.savingsTransactions
    .filter((s) => s.date < params.start)
    .reduce((sum, s) => sum + (s.type === 'contribution' ? s.amount : -s.amount), 0);

  return months.map((dateObj) => {
    const mk = format(dateObj, 'yyyy-MM');
    const bounds = getMonthDateBounds(mk);
    const inc = filterByDateRange(params.incomeTransactions, bounds.start, bounds.end).reduce(
      (sum, i) => sum + i.amount,
      0
    );
    const exp = filterByDateRange(params.expenseTransactions, bounds.start, bounds.end).reduce(
      (sum, e) => sum + e.amount,
      0
    );
    const sav = filterByDateRange(params.savingsTransactions, bounds.start, bounds.end).reduce(
      (sum, s) => sum + (s.type === 'contribution' ? s.amount : -s.amount),
      0
    );

    runningSavings += sav;

    return {
      monthKey: mk,
      label: formatMonthShort(mk),
      income: inc,
      expenses: exp,
      savings: sav,
      balance: inc - exp - sav,
      cumulativeSavings: Math.max(0, runningSavings),
    };
  });
}

export interface CategorySpendItem {
  categoryId: string;
  name: string;
  color: string;
  spent: number;
  limit: number;
  remaining: number;
  utilizationPct: number;
  status: 'normal' | 'warning' | 'exceeded' | 'unbudgeted';
}

export function calculateBudgetUtilization(params: {
  monthKey: string;
  start?: string;
  end?: string;
  categories: BudgetCategory[];
  overrides: MonthlyBudgetOverride[];
  expenseTransactions: ExpenseRecord[];
  warningThreshold: number;
}): CategorySpendItem[] {
  const bounds =
    params.start && params.end
      ? { start: params.start, end: params.end }
      : getMonthDateBounds(params.monthKey);

  const expenses = filterByDateRange(params.expenseTransactions, bounds.start, bounds.end);
  const overrideMap = new Map<string, number>();
  for (const ov of params.overrides) {
    if (ov.monthKey === params.monthKey) {
      overrideMap.set(ov.categoryId, ov.limitAmount);
    }
  }

  return params.categories
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((cat) => {
      const limit = overrideMap.has(cat.id)
        ? overrideMap.get(cat.id)!
        : cat.monthlyLimit;
      const spent = expenses
        .filter((e) => e.category.toLowerCase() === cat.name.toLowerCase())
        .reduce((sum, e) => sum + e.amount, 0);
      const remaining = limit - spent;
      const utilizationPct = limit > 0 ? (spent / limit) * 100 : 0;

      let status: CategorySpendItem['status'] = 'normal';
      if (limit <= 0) {
        status = spent > 0 ? 'exceeded' : 'unbudgeted';
      } else if (spent > limit) {
        status = 'exceeded';
      } else if (utilizationPct >= params.warningThreshold) {
        status = 'warning';
      }

      return {
        categoryId: cat.id,
        name: cat.name,
        color: cat.color,
        spent,
        limit,
        remaining,
        utilizationPct,
        status,
      };
    });
}

export interface SavingsGoalMetrics {
  goal: SavingsGoal;
  totalSaved: number;
  totalWithdrawn: number;
  currentBalance: number;
  completionPct: number;
  estimatedMonthsToTarget: number | null;
}

export function calculateSavingsGoalMetrics(
  goals: SavingsGoal[],
  transactions: SavingsTransaction[]
): SavingsGoalMetrics[] {
  return goals.map((goal) => {
    const goalTxs = transactions.filter((t) => t.goalId === goal.id);
    const totalSaved = goalTxs
      .filter((t) => t.type === 'contribution')
      .reduce((sum, t) => sum + t.amount, 0);
    const totalWithdrawn = goalTxs
      .filter((t) => t.type === 'withdrawal')
      .reduce((sum, t) => sum + t.amount, 0);
    const currentBalance = totalSaved - totalWithdrawn;
    const completionPct =
      goal.targetAmount > 0
        ? Math.max(0, Math.min(100, (currentBalance / goal.targetAmount) * 100))
        : 0;

    let estimatedMonthsToTarget: number | null = null;
    if (goal.targetAmount > currentBalance && goal.plannedMonthlyContribution > 0) {
      estimatedMonthsToTarget = Math.ceil(
        (goal.targetAmount - currentBalance) / goal.plannedMonthlyContribution
      );
    } else if (goal.targetAmount > 0 && currentBalance >= goal.targetAmount) {
      estimatedMonthsToTarget = 0;
    }

    return {
      goal,
      totalSaved,
      totalWithdrawn,
      currentBalance,
      completionPct,
      estimatedMonthsToTarget,
    };
  });
}

export function buildUnifiedTransactions(params: {
  expenses: ExpenseRecord[];
  income: IncomeRecord[];
  savings: SavingsTransaction[];
  savingsGoals: SavingsGoal[];
}): UnifiedTransaction[] {
  const goalNameMap = new Map(params.savingsGoals.map((g) => [g.id, g.name]));

  const list: UnifiedTransaction[] = [
    ...params.expenses.map((e) => ({
      id: e.id,
      transactionCode: e.transactionCode,
      kind: 'expense' as const,
      description: e.description,
      category: e.category,
      amount: e.amount,
      date: e.date,
      paymentMethod: e.paymentMethod,
      notes: e.notes,
      sourceTable: 'expenses' as const,
    })),
    ...params.income.map((i) => ({
      id: i.id,
      transactionCode: i.transactionCode,
      kind: 'income' as const,
      description: i.description,
      category: i.category,
      amount: i.amount,
      date: i.date,
      paymentMethod: i.paymentMethod,
      notes: i.notes,
      sourceTable: 'income' as const,
    })),
    ...params.savings.map((s) => ({
      id: s.id,
      transactionCode: s.transactionCode,
      kind:
        s.type === 'contribution'
          ? ('savings_contribution' as const)
          : ('savings_withdrawal' as const),
      description: `${s.type === 'contribution' ? 'Deposit to' : 'Withdrawal from'} ${
        goalNameMap.get(s.goalId) || 'Savings'
      }`,
      category: goalNameMap.get(s.goalId) || 'Savings',
      amount: s.amount,
      date: s.date,
      paymentMethod: s.paymentMethod,
      notes: s.notes,
      sourceTable: 'savings' as const,
    })),
  ];

  return list.sort((a, b) => b.date.localeCompare(a.date));
}

export type CreditorStatus = 'paid' | 'overdue' | 'due_soon' | 'active';

export interface CreditorMetrics {
  creditor: CreditorRecord;
  totalBorrowed: number;
  totalRepaid: number;
  remainingBalance: number;
  progressPct: number;
  status: CreditorStatus;
  daysUntilDue: number | null;
  transactionCount: number;
  lastPaymentDate: string | null;
}

export interface CreditorsSummary {
  totalBorrowed: number;
  totalRepaid: number;
  totalRemaining: number;
  overallProgressPct: number;
  activeCount: number;
  overdueCount: number;
  dueSoonCount: number;
  paidCount: number;
}

export function calculateCreditorMetrics(
  creditors: CreditorRecord[],
  transactions: CreditorTransaction[],
  todayDateStr: string
): CreditorMetrics[] {
  const todayMs = Date.parse(`${todayDateStr}T00:00:00Z`);

  return creditors.map((creditor) => {
    const txs = transactions.filter((t) => t.creditorId === creditor.id);
    const additionalBorrowed = txs
      .filter((t) => t.type === 'borrowing')
      .reduce((sum, t) => sum + t.amount, 0);
    const totalRepaid = txs
      .filter((t) => t.type === 'repayment')
      .reduce((sum, t) => sum + t.amount, 0);

    const totalBorrowed = Math.max(0, creditor.originalAmount + additionalBorrowed);
    const remainingBalance = Math.max(0, totalBorrowed - totalRepaid);
    const progressPct =
      totalBorrowed > 0
        ? Math.min(100, (totalRepaid / totalBorrowed) * 100)
        : 100;

    let daysUntilDue: number | null = null;
    if (creditor.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(creditor.dueDate)) {
      const dueMs = Date.parse(`${creditor.dueDate}T00:00:00Z`);
      if (Number.isFinite(dueMs) && Number.isFinite(todayMs)) {
        daysUntilDue = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
      }
    }

    let status: CreditorStatus = 'active';
    if (remainingBalance <= 0.01) {
      status = 'paid';
    } else if (daysUntilDue !== null && daysUntilDue < 0) {
      status = 'overdue';
    } else if (daysUntilDue !== null && daysUntilDue <= 7) {
      status = 'due_soon';
    }

    const repayments = txs
      .filter((t) => t.type === 'repayment')
      .sort((a, b) => b.date.localeCompare(a.date));

    return {
      creditor,
      totalBorrowed,
      totalRepaid,
      remainingBalance,
      progressPct,
      status,
      daysUntilDue,
      transactionCount: txs.length,
      lastPaymentDate: repayments[0]?.date ?? null,
    };
  });
}

export function calculateCreditorsSummary(
  metrics: CreditorMetrics[]
): CreditorsSummary {
  const totalBorrowed = metrics.reduce((sum, m) => sum + m.totalBorrowed, 0);
  const totalRepaid = metrics.reduce((sum, m) => sum + m.totalRepaid, 0);
  const totalRemaining = metrics.reduce((sum, m) => sum + m.remainingBalance, 0);
  const overallProgressPct =
    totalBorrowed > 0
      ? Math.min(100, (totalRepaid / totalBorrowed) * 100)
      : 0;

  return {
    totalBorrowed,
    totalRepaid,
    totalRemaining,
    overallProgressPct,
    activeCount: metrics.filter((m) => m.status !== 'paid').length,
    overdueCount: metrics.filter((m) => m.status === 'overdue').length,
    dueSoonCount: metrics.filter((m) => m.status === 'due_soon').length,
    paidCount: metrics.filter((m) => m.status === 'paid').length,
  };
}

export interface AnnualPlanSummary {
  year: string;
  actualIncomeYtd: number;
  monthsWithIncome: number;
  avgMonthlyEarned: number;
  plannedAnnualIncomeEarned: number;
  plannedAnnualSalary: number;
  plannedMonthlyBudgetDefault: number;
  plannedAnnualBudget: number;
  avgMonthlyPlannedBudget: number;
  actualExpensesYtd: number;
  budgetUtilizationPct: number;
  plannedAnnualBalanceEarned: number;
}

export function calculateAnnualPlanSummary(params: {
  year: string | number;
  salaryConfigs: SalaryConfig[];
  budgetCategories: BudgetCategory[];
  monthlyBudgets: MonthlyBudgetOverride[];
  incomeTransactions: IncomeRecord[];
  expenseTransactions: ExpenseRecord[];
}): AnnualPlanSummary {
  const yearStr = String(params.year);
  const yearPrefix = `${yearStr}-`;
  const monthKeys = Array.from(
    { length: 12 },
    (_, idx) => `${yearStr}-${String(idx + 1).padStart(2, '0')}`
  );

  // Actual income earned in year -> monthly average × 12
  const yearIncome = params.incomeTransactions.filter((i) =>
    i.date.startsWith(yearPrefix)
  );
  const actualIncomeYtd = yearIncome.reduce((sum, i) => sum + i.amount, 0);
  const incomeMonths = new Set(
    yearIncome.filter((i) => i.amount > 0).map((i) => i.date.slice(0, 7))
  );
  const monthsWithIncome = incomeMonths.size;
  const avgMonthlyEarned =
    monthsWithIncome > 0 ? actualIncomeYtd / monthsWithIncome : 0;
  const plannedAnnualIncomeEarned = avgMonthlyEarned * 12;

  // Configured expected salary across 12 months
  const salaryByMonth = new Map(
    params.salaryConfigs.map((cfg) => [cfg.monthKey, cfg.expectedSalary])
  );
  const plannedAnnualSalary = monthKeys.reduce(
    (sum, mk) => sum + (salaryByMonth.get(mk) ?? 0),
    0
  );

  // Planned annual budget across all 12 months & categories (respecting monthly overrides)
  const overrideMap = new Map<string, number>();
  for (const ov of params.monthlyBudgets) {
    if (ov.monthKey.startsWith(yearPrefix)) {
      overrideMap.set(`${ov.monthKey}::${ov.categoryId}`, ov.limitAmount);
    }
  }
  const plannedMonthlyBudgetDefault = params.budgetCategories.reduce(
    (sum, cat) => sum + cat.monthlyLimit,
    0
  );
  let plannedAnnualBudget = 0;
  for (const mk of monthKeys) {
    for (const cat of params.budgetCategories) {
      const key = `${mk}::${cat.id}`;
      plannedAnnualBudget += overrideMap.has(key)
        ? overrideMap.get(key)!
        : cat.monthlyLimit;
    }
  }
  const avgMonthlyPlannedBudget = plannedAnnualBudget / 12;

  // Actual expenses spent YTD
  const actualExpensesYtd = params.expenseTransactions
    .filter((e) => e.date.startsWith(yearPrefix))
    .reduce((sum, e) => sum + e.amount, 0);

  const budgetUtilizationPct =
    plannedAnnualBudget > 0
      ? (actualExpensesYtd / plannedAnnualBudget) * 100
      : 0;

  return {
    year: yearStr,
    actualIncomeYtd,
    monthsWithIncome,
    avgMonthlyEarned,
    plannedAnnualIncomeEarned,
    plannedAnnualSalary,
    plannedMonthlyBudgetDefault,
    plannedAnnualBudget,
    avgMonthlyPlannedBudget,
    actualExpensesYtd,
    budgetUtilizationPct,
    plannedAnnualBalanceEarned: plannedAnnualIncomeEarned - plannedAnnualBudget,
  };
}

