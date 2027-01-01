import React from 'react';
import { motion } from 'motion/react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  PiggyBank,
  Receipt,
  Wallet,
} from 'lucide-react';
import type { PeriodSummary } from '../../services/calculations';
import type { CurrencyCode } from '../../types/finance';
import { formatCurrency } from '../../utils/formatters';

export interface SavingsBucketSummary {
  id: string;
  name: string;
  amount: number;
}

interface OverviewCardsProps {
  summary: PeriodSummary;
  comparisons: {
    salary: number | null;
    income: number | null;
    expenses: number | null;
    savings: number | null;
    balance: number | null;
  };
  currency: CurrencyCode;
  showComparisons: boolean;
  totalBudgeted?: number;
  totalBudgetSpent?: number;
  savingsBreakdown?: SavingsBucketSummary[];
  onOpenBudget?: () => void;
  onOpenSavings?: () => void;
}

function DeltaLabel({
  change,
}: {
  change: number | null;
}) {
  if (change === null) return null;
  const isPositive = change > 0;
  const isZero = Math.abs(change) < 0.05;

  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-medium tabular-nums ${
        isZero
          ? 'text-neutral-400 dark:text-neutral-500'
          : 'text-[#96771B] dark:text-[#D4AF37]'
      }`}
    >
      {!isZero &&
        (isPositive ? (
          <ArrowUpRight className="w-3 h-3" />
        ) : (
          <ArrowDownRight className="w-3 h-3" />
        ))}
      {change > 0 ? '+' : ''}
      {change.toFixed(1)}%
    </span>
  );
}

export const OverviewCards: React.FC<OverviewCardsProps> = ({
  summary,
  comparisons,
  currency,
  showComparisons,
  totalBudgeted = 0,
  totalBudgetSpent = 0,
  savingsBreakdown = [],
  onOpenBudget,
  onOpenSavings,
}) => {
  const totalOutflow = summary.totalExpenses + Math.max(0, summary.netSavings);
  const allocationBase = Math.max(summary.totalIncome, totalOutflow, 1);

  const hasBudget = totalBudgeted > 0;
  const remainingBudget = totalBudgeted - totalBudgetSpent;
  const incomeBaseForPlan =
    summary.totalIncome > 0 ? summary.totalIncome : summary.expectedSalary;
  const usingFixedSalaryBase = summary.totalIncome <= 0 && summary.expectedSalary > 0;
  const totalSavingsOfThree =
    savingsBreakdown.length > 0
      ? savingsBreakdown.reduce((sum, b) => sum + b.amount, 0)
      : summary.netSavings;
  const deductedSavings = Math.max(0, totalSavingsOfThree);
  const remainingAfterPlan = hasBudget
    ? incomeBaseForPlan - totalBudgeted - deductedSavings
    : incomeBaseForPlan - summary.totalExpenses - deductedSavings;
  const showLiveBreakdownStrip =
    hasBudget ||
    totalSavingsOfThree !== 0 ||
    summary.totalExpenses > 0 ||
    incomeBaseForPlan > 0;

  const expPct = Math.min(100, (summary.totalExpenses / allocationBase) * 100);
  const savPct = Math.min(
    100 - expPct,
    (Math.max(0, summary.netSavings) / allocationBase) * 100
  );

  const secondaryMetrics = [
    {
      label: 'Monthly Salary',
      amount: summary.monthlySalary,
      change: showComparisons ? comparisons.salary : null,
      sub:
        summary.expectedSalary > 0
          ? `Target ${formatCurrency(summary.expectedSalary, currency)}`
          : 'Salary payout',
      icon: Banknote,
    },
    {
      label: 'Total Income',
      amount: summary.totalIncome,
      change: showComparisons ? comparisons.income : null,
      sub: 'All inflows',
      icon: Wallet,
    },
    {
      label: 'Total Expenses',
      amount: summary.totalExpenses,
      change: showComparisons ? comparisons.expenses : null,
      sub: 'Direct spending',
      icon: Receipt,
    },
    {
      label: 'Total Savings',
      amount: totalSavingsOfThree,
      change: showComparisons ? comparisons.savings : null,
      sub: 'Personal + Emergency + Ent.',
      icon: PiggyBank,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Hero Remaining Balance Card — Signature Black & Gold */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="rounded-3xl bg-black dark:bg-[#0D0B06] border border-[#D4AF37]/45 shadow-[0_6px_24px_rgba(0,0,0,0.08)] p-6 md:p-7 text-white relative overflow-hidden"
      >
        <div
          className="pointer-events-none absolute -right-16 -top-16 w-64 h-64 rounded-full bg-[#D4AF37]/15 blur-2xl"
          aria-hidden="true"
        />
        <div className="relative flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <div className="flex items-center gap-2.5 text-xs">
              <span className="font-semibold text-[#D4AF37]">
                Remaining Balance
              </span>
              {showComparisons && comparisons.balance !== null && (
                <>
                  <span className="text-neutral-600" aria-hidden="true">·</span>
                  <DeltaLabel change={comparisons.balance} />
                </>
              )}
            </div>
            <p className="mt-2 text-3xl sm:text-4xl font-bold font-mono tabular-nums tracking-tight text-white">
              {formatCurrency(
                hasBudget || usingFixedSalaryBase
                  ? remainingAfterPlan
                  : summary.remainingBalance,
                currency
              )}
            </p>
            <p className="mt-1.5 text-xs text-neutral-300">
              {hasBudget
                ? usingFixedSalaryBase
                  ? 'Fixed salary minus planned budget & total savings (3 accounts)'
                  : 'Income minus planned budget & total savings (3 accounts)'
                : usingFixedSalaryBase
                ? 'Fixed salary minus expenses & total savings (3 accounts)'
                : 'Available after expenses and total savings (3 accounts)'}
            </p>
          </div>

          {/* Clean Income Allocation Bar */}
          <div className="w-full md:max-w-sm space-y-2.5">
            <div className="flex items-center justify-between text-[11px] text-neutral-300">
              <span>Income Allocation</span>
              <span className="font-mono tabular-nums text-[#D4AF37] font-semibold">
                {summary.totalIncome > 0
                  ? `${Math.round((totalOutflow / summary.totalIncome) * 100)}% allocated`
                  : 'No inflows yet'}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden flex">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                className="h-full bg-white origin-left"
                style={{ width: `${expPct}%` }}
                title="Expenses"
              />
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.75, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
                className="h-full bg-[#D4AF37] origin-left"
                style={{ width: `${savPct}%` }}
                title="Savings"
              />
            </div>
            <div className="flex items-center gap-4 text-[11px] text-neutral-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-white" />
                Expenses
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-[#D4AF37]" />
                Savings
              </span>
            </div>
          </div>
        </div>

        {/* Real-Time Total Savings (Sum of 3) + Budget + Remaining Balance Strip */}
        {showLiveBreakdownStrip && (
          <div className="relative mt-5 pt-4 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-medium text-neutral-400">
                  Total Savings (3 Accounts)
                </p>
                <p className="mt-0.5 text-base font-bold font-mono tabular-nums text-[#F3D675]">
                  {formatCurrency(totalSavingsOfThree, currency)}
                </p>
                <p className="text-[10px] font-mono tabular-nums text-neutral-400">
                  {savingsBreakdown.length > 0
                    ? savingsBreakdown
                        .map(
                          (b) =>
                            `${b.name === 'Emergency Fund' ? 'Emerg.' : b.name === 'Entertainment' ? 'Ent.' : b.name}: ${formatCurrency(b.amount, currency, true).replace(`${currency} `, '')}`
                        )
                        .join(' · ')
                    : 'Personal + Emergency + Entertainment'}
                </p>
              </div>
              {onOpenSavings && (
                <button
                  type="button"
                  onClick={onOpenSavings}
                  className="text-[11px] font-semibold text-[#D4AF37] hover:underline whitespace-nowrap cursor-pointer shrink-0 pt-0.5"
                >
                  Savings →
                </button>
              )}
            </div>

            <div>
              <p className="text-[11px] font-medium text-neutral-400">
                {hasBudget ? 'Planned Budget' : 'Total Expenses'}
              </p>
              <p className="mt-0.5 text-base font-bold font-mono tabular-nums text-white">
                {formatCurrency(hasBudget ? totalBudgeted : summary.totalExpenses, currency)}
              </p>
              <p className="text-[10px] font-mono tabular-nums text-neutral-400">
                {hasBudget ? (
                  <>
                    Spent: {formatCurrency(totalBudgetSpent, currency)} · Left:{' '}
                    <span className={remainingBudget < 0 ? 'text-red-400' : 'text-[#F3D675]'}>
                      {formatCurrency(remainingBudget, currency)}
                    </span>
                  </>
                ) : (
                  'Direct spending this period'
                )}
              </p>
            </div>

            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-medium text-neutral-400">
                  Remaining Balance
                </p>
                <p
                  className={`mt-0.5 text-base font-bold font-mono tabular-nums ${
                    remainingAfterPlan < 0 ? 'text-red-400' : 'text-[#D4AF37]'
                  }`}
                >
                  {formatCurrency(remainingAfterPlan, currency)}
                </p>
                <p className="text-[10px] text-neutral-400">
                  {incomeBaseForPlan > 0
                    ? `After ${hasBudget ? 'budget' : 'expenses'} & all 3 savings`
                    : 'Set salary or log income'}
                </p>
              </div>
              {onOpenBudget && (
                <button
                  type="button"
                  onClick={onOpenBudget}
                  className="text-[11px] font-semibold text-[#D4AF37] hover:underline whitespace-nowrap cursor-pointer shrink-0 pt-0.5"
                >
                  {hasBudget ? 'Edit Budget →' : 'Set Budget →'}
                </button>
              )}
            </div>
          </div>
        )}
      </motion.div>

      {/* 4 Clean Secondary Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {secondaryMetrics.map((m, idx) => {
          const Icon = m.icon;
          return (
            <motion.div
              key={m.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.35,
                delay: 0.06 + idx * 0.05,
                ease: [0.16, 1, 0.3, 1],
              }}
              whileHover={{ y: -2 }}
              className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] shadow-[0_1px_3px_rgba(0,0,0,0.03)] p-4 flex flex-col justify-between gap-2.5 transition-shadow hover:shadow-md"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-neutral-600 dark:text-neutral-300 truncate">
                  {m.label}
                </span>
                <span className="w-7 h-7 rounded-lg bg-[#FFF4C3] dark:bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center shrink-0">
                  <Icon className="w-3.5 h-3.5 text-[#96771B] dark:text-[#D4AF37]" />
                </span>
              </div>

              <div>
                <p className="text-lg font-bold font-mono tabular-nums tracking-tight truncate text-[#111111] dark:text-white">
                  {formatCurrency(m.amount, currency)}
                </p>
                <div className="mt-1 flex items-center justify-between gap-2 min-h-[16px]">
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                    {m.sub}
                  </span>
                  <DeltaLabel change={m.change} />
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};
