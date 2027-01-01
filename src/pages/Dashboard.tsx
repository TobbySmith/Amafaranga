import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CalendarRange,
  HandCoins,
  Plus,
  Wallet,
} from 'lucide-react';
import { BudgetUtilizationChart } from '../components/charts/BudgetUtilizationChart';
import {
  ExpenseDistributionChart,
  type ExpensePieSlice,
} from '../components/charts/ExpenseDistributionChart';
import { FinancialPerformanceChart } from '../components/charts/FinancialPerformanceChart';
import { IncomeVsExpensesChart } from '../components/charts/IncomeVsExpensesChart';
import { SavingsGrowthChart } from '../components/charts/SavingsGrowthChart';
import {
  SavingsSplitChart,
  type SavingsSplitSlice,
} from '../components/charts/SavingsSplitChart';
import { SavingsVsExpensesChart } from '../components/charts/SavingsVsExpensesChart';
import { OverviewCards } from '../components/dashboard/OverviewCards';
import { RwandaInflationSection } from '../components/dashboard/RwandaInflationSection';
import { UNIFIED_SAVINGS_BUCKETS } from '../database/schema';
import { useApp } from '../hooks/useAppContext';
import {
  buildMonthlySeries,
  buildUnifiedTransactions,
  calculateAnnualPlanSummary,
  calculateBudgetUtilization,
  calculateCreditorMetrics,
  calculateCreditorsSummary,
  calculateMonthComparisons,
  calculatePeriodSummary,
  filterByDateRange,
} from '../services/calculations';
import type { DateFilterPreset } from '../types/finance';
import {
  formatCurrency,
  formatDateDisplay,
  getDateRangeFromPreset,
  getTodayDateString,
} from '../utils/formatters';

const DATE_PRESETS: Array<{ id: DateFilterPreset; label: string }> = [
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'last_3_months', label: '3 Months' },
  { id: 'last_6_months', label: '6 Months' },
  { id: 'this_year', label: 'This Year' },
  { id: 'custom', label: 'Custom' },
];

type ChartViewTab = 'cashflow' | 'savings' | 'budgets' | 'all';

export const Dashboard: React.FC = () => {
  const {
    finance,
    preferences,
    updatePreferences,
    setRoute,
    setQuickAddExpenseOpen,
  } = useApp();
  const isDark = preferences.theme === 'dark';
  const [chartTab, setChartTab] = useState<ChartViewTab>('cashflow');

  const range = useMemo(
    () =>
      getDateRangeFromPreset(
        preferences.datePreset,
        preferences.selectedMonth,
        preferences.customStartDate,
        preferences.customEndDate
      ),
    [
      preferences.datePreset,
      preferences.selectedMonth,
      preferences.customStartDate,
      preferences.customEndDate,
    ]
  );

  const summary = useMemo(
    () =>
      calculatePeriodSummary({
        start: range.start,
        end: range.end,
        monthKeyForSalary:
          preferences.datePreset === 'this_month'
            ? preferences.selectedMonth
            : undefined,
        incomeTransactions: finance.incomeTransactions,
        expenseTransactions: finance.expenseTransactions,
        savingsTransactions: finance.savingsTransactions,
        salaryConfigs: finance.salaryConfigs,
      }),
    [
      range.start,
      range.end,
      preferences.datePreset,
      preferences.selectedMonth,
      finance,
    ]
  );

  const comparisons = useMemo(
    () =>
      calculateMonthComparisons({
        selectedMonth: preferences.selectedMonth,
        incomeTransactions: finance.incomeTransactions,
        expenseTransactions: finance.expenseTransactions,
        savingsTransactions: finance.savingsTransactions,
        salaryConfigs: finance.salaryConfigs,
      }),
    [preferences.selectedMonth, finance]
  );

  const monthlySeries = useMemo(
    () =>
      buildMonthlySeries({
        start: range.start,
        end: range.end,
        incomeTransactions: finance.incomeTransactions,
        expenseTransactions: finance.expenseTransactions,
        savingsTransactions: finance.savingsTransactions,
      }),
    [range.start, range.end, finance]
  );

  const budgetUtilization = useMemo(
    () =>
      calculateBudgetUtilization({
        monthKey: preferences.selectedMonth,
        start:
          preferences.datePreset === 'this_month' ? undefined : range.start,
        end: preferences.datePreset === 'this_month' ? undefined : range.end,
        categories: finance.budgetCategories,
        overrides: finance.monthlyBudgets,
        expenseTransactions: finance.expenseTransactions,
        warningThreshold: preferences.budgetWarningThreshold,
      }),
    [
      preferences.selectedMonth,
      preferences.datePreset,
      range.start,
      range.end,
      finance,
      preferences.budgetWarningThreshold,
    ]
  );

  const expenseSlices: ExpensePieSlice[] = useMemo(() => {
    const filtered = filterByDateRange(
      finance.expenseTransactions,
      range.start,
      range.end
    );
    const colorMap = new Map(
      finance.budgetCategories.map((c) => [c.name.toLowerCase(), c.color])
    );
    const totals = new Map<string, number>();
    for (const exp of filtered) {
      totals.set(exp.category, (totals.get(exp.category) ?? 0) + exp.amount);
    }
    return Array.from(totals.entries())
      .map(([name, value]) => ({
        name,
        value,
        color: colorMap.get(name.toLowerCase()) || '#D4AF37',
      }))
      .sort((a, b) => b.value - a.value);
  }, [
    finance.expenseTransactions,
    finance.budgetCategories,
    range.start,
    range.end,
  ]);

  const savingsSplitSlices: SavingsSplitSlice[] = useMemo(() => {
    const filtered = filterByDateRange(
      finance.savingsTransactions,
      range.start,
      range.end
    );
    const byGoal = new Map<string, number>();
    for (const tx of filtered) {
      const delta = tx.type === 'contribution' ? tx.amount : -tx.amount;
      byGoal.set(tx.goalId, (byGoal.get(tx.goalId) ?? 0) + delta);
    }
    const goalMap = new Map(finance.savingsGoals.map((g) => [g.id, g]));
    return UNIFIED_SAVINGS_BUCKETS.map((b) => ({
      id: b.id,
      name: b.name,
      value: byGoal.get(b.id) ?? 0,
      target: goalMap.get(b.id)?.targetAmount ?? 0,
    }));
  }, [finance.savingsGoals, finance.savingsTransactions, range.start, range.end]);

  const periodSavingsBreakdown = useMemo(() => {
    const filtered = filterByDateRange(
      finance.savingsTransactions,
      range.start,
      range.end
    );
    const byGoal = new Map<string, number>();
    for (const tx of filtered) {
      const delta = tx.type === 'contribution' ? tx.amount : -tx.amount;
      byGoal.set(tx.goalId, (byGoal.get(tx.goalId) ?? 0) + delta);
    }
    return UNIFIED_SAVINGS_BUCKETS.map((b) => ({
      id: b.id,
      name: b.name,
      amount: byGoal.get(b.id) ?? 0,
    }));
  }, [finance.savingsTransactions, range.start, range.end]);

  const recentTransactions = useMemo(() => {
    return buildUnifiedTransactions({
      expenses: finance.expenseTransactions,
      income: finance.incomeTransactions,
      savings: finance.savingsTransactions,
      savingsGoals: finance.savingsGoals,
    })
      .filter((t) => t.date >= range.start && t.date <= range.end)
      .slice(0, 6);
  }, [finance, range.start, range.end]);

  const totalTxCount =
    finance.incomeTransactions.length +
    finance.expenseTransactions.length +
    finance.savingsTransactions.length;

  const exceededCats = budgetUtilization.filter(
    (b) => b.limit > 0 && b.status === 'exceeded'
  );
  const warningCats = budgetUtilization.filter(
    (b) => b.limit > 0 && b.status === 'warning'
  );
  const totalBudgeted = useMemo(
    () => budgetUtilization.reduce((sum, b) => sum + b.limit, 0),
    [budgetUtilization]
  );
  const totalBudgetSpent = useMemo(
    () => budgetUtilization.reduce((sum, b) => sum + b.spent, 0),
    [budgetUtilization]
  );

  const creditorSummary = useMemo(() => {
    const metrics = calculateCreditorMetrics(
      finance.creditors,
      finance.creditorTransactions,
      getTodayDateString()
    );
    return calculateCreditorsSummary(metrics);
  }, [finance.creditors, finance.creditorTransactions]);

  const selectedYear = preferences.selectedMonth.slice(0, 4);
  const annualPlan = useMemo(
    () =>
      calculateAnnualPlanSummary({
        year: selectedYear,
        salaryConfigs: finance.salaryConfigs,
        budgetCategories: finance.budgetCategories,
        monthlyBudgets: finance.monthlyBudgets,
        incomeTransactions: finance.incomeTransactions,
        expenseTransactions: finance.expenseTransactions,
      }),
    [
      selectedYear,
      finance.salaryConfigs,
      finance.budgetCategories,
      finance.monthlyBudgets,
      finance.incomeTransactions,
      finance.expenseTransactions,
    ]
  );

  if (!finance.isReady) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-36 rounded-3xl bg-[#EFE9D8] dark:bg-[#141414]" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 rounded-2xl bg-[#EFE9D8] dark:bg-[#141414]"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Clean Page Header & Date Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <span className="text-[#111111] dark:text-white">Financial </span>
            <span className="text-[#D4AF37]">Overview</span>
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-0.5">
            {range.label}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#F5EFE0] dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25">
            {DATE_PRESETS.map((preset) => {
              const active = preferences.datePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => updatePreferences({ datePreset: preset.id })}
                  className={`px-3 py-1.5 rounded-lg text-xs transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#D4AF37] text-black font-semibold shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white font-medium'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {preferences.datePreset === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={preferences.customStartDate}
                onChange={(e) =>
                  updatePreferences({ customStartDate: e.target.value })
                }
                aria-label="Custom start date"
                className="rounded-xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] px-3 py-1.5 text-xs font-mono text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
              />
              <span className="text-xs text-neutral-400">–</span>
              <input
                type="date"
                value={preferences.customEndDate}
                onChange={(e) =>
                  updatePreferences({ customEndDate: e.target.value })
                }
                aria-label="Custom end date"
                className="rounded-xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] px-3 py-1.5 text-xs font-mono text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
              />
            </div>
          )}
        </div>
      </div>

      {/* First-Run Calm Onboarding Strip */}
      {totalTxCount === 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <h2 className="text-base font-semibold text-[#111111] dark:text-white">
              Welcome to <span className="text-[#96771B] dark:text-[#D4AF37]">Amafaranga</span>
            </h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Start by recording your monthly salary, setting category limits, or logging your first expense. Everything stays private on your device.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setRoute('salary')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs font-semibold transition-colors cursor-pointer"
            >
              <Banknote className="w-4 h-4" />
              <span>Add Salary</span>
            </button>
            <button
              type="button"
              onClick={() => setRoute('budget')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-black hover:bg-neutral-800 text-white dark:bg-[#161616] dark:hover:bg-[#222222] border border-black dark:border-[#2A2A2A] text-xs font-medium transition-colors cursor-pointer"
            >
              <Wallet className="w-4 h-4 text-[#D4AF37]" />
              <span>Set Budget</span>
            </button>
            <button
              type="button"
              onClick={() => setQuickAddExpenseOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-[#111111] dark:text-neutral-200 hover:bg-[#FFF8E1] dark:hover:bg-[#161616] text-xs font-medium transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
              <span>Log Expense</span>
            </button>
          </div>
        </div>
      )}

      {/* Subtle Budget Alert */}
      {((preferences.budgetExceedAlertsEnabled && exceededCats.length > 0) ||
        (preferences.budgetAlertsEnabled && warningCats.length > 0)) && (
        <div className="rounded-2xl bg-[#FFF8E1] dark:bg-[#141105] border border-[#D4AF37]/45 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37] shrink-0" />
            <div className="text-xs sm:text-sm">
              {exceededCats.length > 0 && (
                <span className="font-semibold text-[#111111] dark:text-white mr-2">
                  Over budget: {exceededCats.map((c) => c.name).join(', ')}.
                </span>
              )}
              {warningCats.length > 0 && (
                <span className="text-[#96771B] dark:text-[#F3D675]">
                  Near limit: {warningCats.map((c) => c.name).join(', ')}.
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRoute('budget')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#96771B] dark:text-[#D4AF37] hover:underline shrink-0 cursor-pointer"
          >
            <span>Review</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Hero Balance + 4 Metrics */}
      <OverviewCards
        summary={summary}
        comparisons={comparisons}
        currency={preferences.currency}
        showComparisons={preferences.datePreset === 'this_month'}
        totalBudgeted={totalBudgeted}
        totalBudgetSpent={totalBudgetSpent}
        savingsBreakdown={periodSavingsBreakdown}
        onOpenBudget={() => setRoute('budget')}
        onOpenSavings={() => setRoute('savings')}
      />

      {/* Annual Plan Snapshot */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarRange className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
            <h2 className="text-sm font-semibold text-[#111111] dark:text-white">
              {selectedYear} Annual Plan
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setRoute('year-planner')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#96771B] dark:text-[#D4AF37] hover:underline cursor-pointer"
          >
            <span>Open Year Planner</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-5">
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Planned Annual Income (Earned)
            </p>
            <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#96771B] dark:text-[#D4AF37]">
              {formatCurrency(annualPlan.plannedAnnualIncomeEarned, preferences.currency)}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
              {annualPlan.monthsWithIncome > 0
                ? `${formatCurrency(annualPlan.avgMonthlyEarned, preferences.currency)}/mo avg · ${formatCurrency(annualPlan.actualIncomeYtd, preferences.currency)} earned YTD (${annualPlan.monthsWithIncome} mo)`
                : 'No income earned yet this year'}
              {annualPlan.plannedAnnualSalary > 0 && (
                <> · Salary plan: {formatCurrency(annualPlan.plannedAnnualSalary, preferences.currency)}</>
              )}
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-5">
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Planned Annual Budget
            </p>
            <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#111111] dark:text-white">
              {formatCurrency(annualPlan.plannedAnnualBudget, preferences.currency)}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
              {formatCurrency(annualPlan.avgMonthlyPlannedBudget, preferences.currency)}/mo avg · Spent YTD:{' '}
              {formatCurrency(annualPlan.actualExpensesYtd, preferences.currency)}
              {annualPlan.plannedAnnualBudget > 0 && (
                <> ({annualPlan.budgetUtilizationPct.toFixed(0)}%)</>
              )}
            </p>
          </div>
        </div>
      </section>

      {/* Creditors & Debt Snapshot */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#FFF4C3] dark:bg-[#D4AF37]/15 border border-[#D4AF37]/35 flex items-center justify-center shrink-0">
            <HandCoins className="w-5 h-5 text-[#96771B] dark:text-[#D4AF37]" />
          </div>
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-[#111111] dark:text-white">
                Creditors & Debt Overview
              </h2>
              {creditorSummary.overdueCount > 0 && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-black text-[#F3D675] border border-[#D4AF37]/50">
                  {creditorSummary.overdueCount} Overdue
                </span>
              )}
              {creditorSummary.overdueCount === 0 &&
                creditorSummary.dueSoonCount > 0 && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#FFF8E1] dark:bg-[#17140A] text-[#96771B] dark:text-[#D4AF37] border border-[#D4AF37]/40">
                    {creditorSummary.dueSoonCount} Due Soon
                  </span>
                )}
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
              {finance.creditors.length === 0 ? (
                <span className="font-sans">
                  No creditors tracked yet — record loans, due dates, and repayments.
                </span>
              ) : (
                <>
                  Remaining Owed:{' '}
                  <strong className="text-[#111111] dark:text-white">
                    {formatCurrency(
                      creditorSummary.totalRemaining,
                      preferences.currency
                    )}
                  </strong>
                  {' · '}Repaid:{' '}
                  <strong className="text-[#96771B] dark:text-[#D4AF37]">
                    {formatCurrency(
                      creditorSummary.totalRepaid,
                      preferences.currency
                    )}
                  </strong>
                  {' · '}
                  <span className="font-sans">
                    {creditorSummary.activeCount} active
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setRoute('creditors')}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-black hover:bg-neutral-800 dark:bg-[#D4AF37] dark:hover:bg-[#C19F33] text-white dark:text-black text-xs font-semibold transition-colors shrink-0 cursor-pointer"
        >
          <span>
            {finance.creditors.length === 0
              ? 'Add Creditors'
              : 'Manage Creditors'}
          </span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </section>

      {/* Live Rwanda Inflation Monitor */}
      <RwandaInflationSection
        monthlyExpenses={summary.totalExpenses}
        currency={preferences.currency}
        isDark={isDark}
      />

      {/* Focused Analytics Section */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#111111] dark:text-white">
            Analytics
          </h2>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#F5EFE0] dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 self-start">
            {(
              [
                ['cashflow', 'Cash Flow'],
                ['savings', 'Savings & Trend'],
                ['budgets', 'Budgets & Allocation'],
                ['all', 'All 6 Charts'],
              ] as Array<[ChartViewTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setChartTab(id)}
                className={`px-3 py-1.5 rounded-lg text-xs transition-all whitespace-nowrap cursor-pointer ${
                  chartTab === id
                    ? 'bg-[#D4AF37] text-black font-semibold shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white font-medium'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {(chartTab === 'cashflow' || chartTab === 'all') && (
            <>
              <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
                <h3 className="text-sm font-semibold text-[#111111] dark:text-white mb-4">
                  Income vs Expenses
                </h3>
                <IncomeVsExpensesChart
                  data={monthlySeries}
                  currency={preferences.currency}
                  isDark={isDark}
                />
              </section>

              <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
                <h3 className="text-sm font-semibold text-[#111111] dark:text-white mb-4">
                  Expense Distribution
                </h3>
                <ExpenseDistributionChart
                  slices={expenseSlices}
                  currency={preferences.currency}
                  isDark={isDark}
                />
              </section>
            </>
          )}

          {(chartTab === 'savings' || chartTab === 'all') && (
            <>
              <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
                <h3 className="text-sm font-semibold text-[#111111] dark:text-white mb-4">
                  Savings Growth Over Time
                </h3>
                <SavingsGrowthChart
                  data={monthlySeries}
                  currency={preferences.currency}
                  isDark={isDark}
                />
              </section>

              <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-semibold text-[#111111] dark:text-white">
                    Total Savings Breakdown
                  </h3>
                  <button
                    type="button"
                    onClick={() => setRoute('savings')}
                    className="text-xs font-semibold text-[#96771B] dark:text-[#D4AF37] hover:underline cursor-pointer"
                  >
                    Manage
                  </button>
                </div>
                <SavingsSplitChart
                  slices={savingsSplitSlices}
                  currency={preferences.currency}
                  isDark={isDark}
                />
              </section>

              <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
                <h3 className="text-sm font-semibold text-[#111111] dark:text-white mb-4">
                  Monthly Performance
                </h3>
                <FinancialPerformanceChart
                  data={monthlySeries}
                  currency={preferences.currency}
                  isDark={isDark}
                />
              </section>
            </>
          )}

          {(chartTab === 'budgets' || chartTab === 'all') && (
            <>
              <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-semibold text-[#111111] dark:text-white">
                    Budget Progress
                  </h3>
                  <button
                    type="button"
                    onClick={() => setRoute('budget')}
                    className="text-xs font-semibold text-[#96771B] dark:text-[#D4AF37] hover:underline cursor-pointer"
                  >
                    Manage
                  </button>
                </div>
                <BudgetUtilizationChart
                  items={budgetUtilization}
                  currency={preferences.currency}
                  onNavigateBudget={() => setRoute('budget')}
                />
              </section>

              <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
                <h3 className="text-sm font-semibold text-[#111111] dark:text-white mb-4">
                  Savings vs Expenses
                </h3>
                <SavingsVsExpensesChart
                  data={monthlySeries}
                  currency={preferences.currency}
                  isDark={isDark}
                />
              </section>
            </>
          )}
        </div>
      </div>

      {/* Clean Recent Activity List */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-semibold text-[#111111] dark:text-white">
            Recent Activity
          </h2>
          <button
            type="button"
            onClick={() => setRoute('transactions')}
            className="text-xs font-semibold text-[#96771B] dark:text-[#D4AF37] hover:underline whitespace-nowrap cursor-pointer"
          >
            View All
          </button>
        </div>

        {recentTransactions.length === 0 ? (
          <div className="py-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
            No transactions recorded during {range.label}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EAE4D3] dark:border-[#D4AF37]/25 bg-[#FFF8E1]/70 dark:bg-[#17140A] text-xs text-[#96771B] dark:text-[#D4AF37]">
                  <th className="py-2.5 pl-3 pr-4 font-semibold rounded-l-lg">Date</th>
                  <th className="py-2.5 pr-4 font-semibold">Description</th>
                  <th className="py-2.5 pr-4 font-semibold">Category</th>
                  <th className="py-2.5 pr-4 font-semibold">Method</th>
                  <th className="py-2.5 pr-3 text-right font-semibold rounded-r-lg">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2ECDC] dark:divide-[#1A1A1A] text-sm">
                {recentTransactions.map((tx) => {
                  const isExpense = tx.kind === 'expense';
                  return (
                    <tr
                      key={tx.id}
                      className="hover:bg-[#FFF8E1]/60 dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="py-3.5 pr-4 font-mono text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                        {formatDateDisplay(tx.date)}
                      </td>
                      <td className="py-3.5 pr-4 text-[#111111] dark:text-white font-medium">
                        {tx.description}
                      </td>
                      <td className="py-3.5 pr-4 text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                        {tx.category}
                      </td>
                      <td className="py-3.5 pr-4 text-xs text-neutral-400 whitespace-nowrap">
                        {tx.paymentMethod}
                      </td>
                      <td
                        className={`py-3.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          isExpense
                            ? 'text-neutral-600 dark:text-neutral-400'
                            : 'text-[#96771B] dark:text-[#D4AF37]'
                        }`}
                      >
                        {isExpense ? '-' : '+'}
                        {formatCurrency(tx.amount, preferences.currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
