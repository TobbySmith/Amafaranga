import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CustomChartTooltip } from '../components/charts/ChartTooltip';
import { useApp } from '../hooks/useAppContext';
import {
  buildMonthlySeries,
  calculateAnnualPlanSummary,
  calculateBudgetUtilization,
  calculatePeriodSummary,
  filterByDateRange,
} from '../services/calculations';
import {
  exportAllFinancialDataCsv,
  exportMonthlyAllTransactionsCsv,
  exportMonthlyBudgetCsv,
  exportMonthlyExpensesCsv,
  exportMonthlyFinancialReportCsv,
  exportMonthlyIncomeCsv,
  exportMonthlySavingsCsv,
} from '../services/exportService';
import {
  exportActiveTabReportPdf,
  exportFullMonthlyReportPdf,
} from '../services/pdfReportService';
import { getChartTheme } from '../styles/chartTheme';
import {
  formatCurrency,
  formatDateDisplay,
  formatMonthLabel,
  getMonthDateBounds,
} from '../utils/formatters';

type ReportTab =
  | 'summary'
  | 'income'
  | 'expenses'
  | 'savings'
  | 'budget'
  | 'annual';

export const Reports: React.FC = () => {
  const { finance, preferences, updatePreferences, notify } = useApp();
  const isDark = preferences.theme === 'dark';
  const chartTheme = getChartTheme(isDark);

  const [activeTab, setActiveTab] = useState<ReportTab>('summary');
  const [reportMonth, setReportMonth] = useState(preferences.selectedMonth);
  const selectedYear = reportMonth.slice(0, 4);

  const bounds = getMonthDateBounds(reportMonth);

  const summary = useMemo(
    () =>
      calculatePeriodSummary({
        ...bounds,
        monthKeyForSalary: reportMonth,
        incomeTransactions: finance.incomeTransactions,
        expenseTransactions: finance.expenseTransactions,
        savingsTransactions: finance.savingsTransactions,
        salaryConfigs: finance.salaryConfigs,
      }),
    [bounds, reportMonth, finance]
  );

  const monthIncome = useMemo(
    () =>
      filterByDateRange(finance.incomeTransactions, bounds.start, bounds.end).sort(
        (a, b) => b.date.localeCompare(a.date)
      ),
    [finance.incomeTransactions, bounds]
  );

  const monthExpenses = useMemo(
    () =>
      filterByDateRange(
        finance.expenseTransactions,
        bounds.start,
        bounds.end
      ).sort((a, b) => b.date.localeCompare(a.date)),
    [finance.expenseTransactions, bounds]
  );

  const monthSavings = useMemo(
    () =>
      filterByDateRange(
        finance.savingsTransactions,
        bounds.start,
        bounds.end
      ).sort((a, b) => b.date.localeCompare(a.date)),
    [finance.savingsTransactions, bounds]
  );

  const budgetRows = useMemo(
    () =>
      calculateBudgetUtilization({
        monthKey: reportMonth,
        categories: finance.budgetCategories,
        overrides: finance.monthlyBudgets,
        expenseTransactions: finance.expenseTransactions,
        warningThreshold: preferences.budgetWarningThreshold,
      }),
    [reportMonth, finance, preferences.budgetWarningThreshold]
  );

  const annualSeries = useMemo(
    () =>
      buildMonthlySeries({
        start: `${selectedYear}-01-01`,
        end: `${selectedYear}-12-31`,
        incomeTransactions: finance.incomeTransactions,
        expenseTransactions: finance.expenseTransactions,
        savingsTransactions: finance.savingsTransactions,
      }),
    [selectedYear, finance]
  );

  const annualTotals = useMemo(
    () =>
      annualSeries.reduce(
        (acc, m) => ({
          income: acc.income + m.income,
          expenses: acc.expenses + m.expenses,
          savings: acc.savings + m.savings,
          balance: acc.balance + m.balance,
        }),
        { income: 0, expenses: 0, savings: 0, balance: 0 }
      ),
    [annualSeries]
  );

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

  const goalMap = useMemo(
    () => new Map(finance.savingsGoals.map((g) => [g.id, g.name])),
    [finance.savingsGoals]
  );

  const handleMonthChange = (val: string) => {
    if (!val) return;
    setReportMonth(val);
    updatePreferences({ selectedMonth: val });
  };

  const monthLabel = formatMonthLabel(reportMonth);

  const tabMeta: Record<ReportTab, string> = {
    summary: 'Monthly Summary',
    income: 'Income Report',
    expenses: 'Expense & Category',
    savings: 'Savings Report',
    budget: 'Budget Performance',
    annual: `Annual (${selectedYear})`,
  };

  const handleDownloadFullPdf = () => {
    exportFullMonthlyReportPdf({
      monthKey: reportMonth,
      currency: preferences.currency,
      summary,
      monthIncome,
      monthExpenses,
      monthSavings,
      allSavings: finance.savingsTransactions,
      savingsGoals: finance.savingsGoals,
      budgetRows,
    });
    notify('success', `Downloaded full PDF report for ${monthLabel}.`);
  };

  const handleDownloadTabPdf = (tab: ReportTab = activeTab) => {
    exportActiveTabReportPdf({
      tab,
      monthKey: reportMonth,
      selectedYear,
      currency: preferences.currency,
      summary,
      monthIncome,
      monthExpenses,
      monthSavings,
      allSavings: finance.savingsTransactions,
      savingsGoals: finance.savingsGoals,
      budgetRows,
      annualSeries,
      annualTotals,
    });
    notify('success', `Downloaded ${tabMeta[tab]} PDF.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <span className="text-[#111111] dark:text-white">Financial Reports &amp; </span>
            <span className="text-[#D4AF37]">PDF / CSV Export</span>
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-0.5">
            Inspect detailed monthly and annual statements for {monthLabel} and download branded PDF or Excel-compatible CSV reports offline.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
            Report Month:
          </label>
          <input
            type="month"
            value={reportMonth}
            onChange={(e) => handleMonthChange(e.target.value)}
            className="rounded-xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 px-3.5 py-2 text-sm font-medium text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
          />
        </div>
      </div>

      {/* Offline PDF Report Download Bar */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
          <h2 className="text-sm font-semibold text-[#111111] dark:text-white">
            Download {monthLabel} PDF Reports
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleDownloadFullPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs font-semibold cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Full Monthly Statement (PDF)</span>
          </button>

          <button
            type="button"
            onClick={() => handleDownloadTabPdf(activeTab)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4AF37]/50 bg-[#FFF8E1]/60 dark:bg-[#17140A] text-[#111111] dark:text-[#F3D675] text-xs font-semibold hover:bg-[#FFF4C3] dark:hover:bg-[#221D0E] cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{tabMeta[activeTab]} (PDF)</span>
          </button>

          <button
            type="button"
            onClick={() => handleDownloadTabPdf('budget')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white text-xs font-medium hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Budget Report (PDF)</span>
          </button>

          <button
            type="button"
            onClick={() => handleDownloadTabPdf('savings')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white text-xs font-medium hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Savings 3-Split (PDF)</span>
          </button>

          <button
            type="button"
            onClick={() => handleDownloadTabPdf('annual')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white text-xs font-medium hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Annual {selectedYear} (PDF)</span>
          </button>
        </div>
      </section>

      {/* Offline CSV Export Bar */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
          <h2 className="text-sm font-semibold text-[#111111] dark:text-white">
            Export {monthLabel} CSV Statements
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              exportMonthlyFinancialReportCsv({
                monthKey: reportMonth,
                income: finance.incomeTransactions,
                expenses: finance.expenseTransactions,
                savings: finance.savingsTransactions,
                categories: finance.budgetCategories,
                overrides: finance.monthlyBudgets,
                salaryConfigs: finance.salaryConfigs,
                warningThreshold: preferences.budgetWarningThreshold,
                currency: preferences.currency,
              });
              notify('success', `Downloaded Monthly_Financial_Report for ${monthLabel}.`);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs font-semibold cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Monthly Financial Report</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const n = exportMonthlyAllTransactionsCsv({
                monthKey: reportMonth,
                expenses: finance.expenseTransactions,
                income: finance.incomeTransactions,
                savings: finance.savingsTransactions,
                savingsGoals: finance.savingsGoals,
                currency: preferences.currency,
              });
              notify('success', `Exported ${n} monthly transactions to CSV.`);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white text-xs font-medium hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>All Month Transactions</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const n = exportMonthlyBudgetCsv(
                reportMonth,
                budgetRows,
                preferences.currency
              );
              notify('success', `Exported ${n} budget categories to CSV.`);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white text-xs font-medium hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Monthly Budget</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const n = exportMonthlyExpensesCsv(
                reportMonth,
                finance.expenseTransactions,
                preferences.currency
              );
              notify('success', `Exported ${n} expenses to CSV.`);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white text-xs font-medium hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Monthly Expenses</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const n = exportMonthlyIncomeCsv(
                reportMonth,
                finance.incomeTransactions,
                preferences.currency
              );
              notify('success', `Exported ${n} income entries to CSV.`);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white text-xs font-medium hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Monthly Income</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const n = exportMonthlySavingsCsv(
                reportMonth,
                finance.savingsTransactions,
                finance.savingsGoals,
                preferences.currency
              );
              notify('success', `Exported ${n} savings entries to CSV.`);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white text-xs font-medium hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Monthly Savings</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const n = exportAllFinancialDataCsv({
                income: finance.incomeTransactions,
                expenses: finance.expenseTransactions,
                savings: finance.savingsTransactions,
                savingsGoals: finance.savingsGoals,
                currency: preferences.currency,
              });
              notify('success', `Exported all ${n} financial records to CSV.`);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white text-xs font-medium hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>All-Time Ledger CSV</span>
          </button>
        </div>
      </section>

      {/* Report Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#F5EFE0] dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25">
        {(
          [
            ['summary', 'Monthly Summary'],
            ['income', 'Income Report'],
            ['expenses', 'Expense & Category'],
            ['savings', 'Savings Report'],
            ['budget', 'Budget Performance'],
            ['annual', `Annual (${selectedYear})`],
          ] as Array<[ReportTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`px-3.5 py-2 rounded-lg text-xs transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === id
                ? 'bg-[#D4AF37] text-black font-semibold shadow-xs'
                : 'font-medium text-neutral-700 dark:text-neutral-400 hover:text-black dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Report Body */}
      {activeTab === 'summary' && (
        <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
              Monthly Financial Summary — {monthLabel}
            </h2>
            <button
              type="button"
              onClick={() => handleDownloadTabPdf('summary')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-xs font-medium text-[#111111] dark:text-white hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-[#96771B] dark:text-[#D4AF37]" />
              <span>Download PDF</span>
            </button>
          </div>
          <div className="divide-y divide-[#F2ECDC] dark:divide-[#1A1A1A] text-sm">
            {[
              ['Expected Monthly Salary', summary.expectedSalary, false],
              ['Actual Salary Received', summary.monthlySalary, true],
              ['Total Monthly Income', summary.totalIncome, true],
              ['Total Monthly Expenses', summary.totalExpenses, false],
              ['Net Savings Allocations', summary.netSavings, true],
              ['Remaining Monthly Balance', summary.remainingBalance, summary.remainingBalance >= 0],
            ].map(([label, val, accent]) => (
              <div
                key={String(label)}
                className="py-3 flex items-center justify-between gap-4"
              >
                <span className="text-neutral-700 dark:text-neutral-300 font-medium">
                  {label}
                </span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    accent
                      ? 'text-[#96771B] dark:text-[#D4AF37]'
                      : 'text-[#111111] dark:text-white'
                  }`}
                >
                  {formatCurrency(Number(val), preferences.currency)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeTab === 'income' && (
        <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
              Monthly Income Report — {monthLabel}
            </h2>
            <button
              type="button"
              onClick={() => handleDownloadTabPdf('income')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-xs font-medium text-[#111111] dark:text-white hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-[#96771B] dark:text-[#D4AF37]" />
              <span>Download PDF</span>
            </button>
          </div>
          {monthIncome.length === 0 ? (
            <p className="py-8 text-center text-sm text-neutral-500">
              No income recorded in {monthLabel}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#EAE4D3] dark:border-[#D4AF37]/25 bg-[#FFF8E1]/70 dark:bg-[#17140A] text-xs text-[#96771B] dark:text-[#D4AF37]">
                    <th className="py-2.5 pl-3 pr-4 font-semibold rounded-l-lg">Date</th>
                    <th className="py-2.5 pr-4 font-semibold">Description</th>
                    <th className="py-2.5 pr-4 font-semibold">Category</th>
                    <th className="py-2.5 pr-4 font-semibold">Method</th>
                    <th className="py-2.5 pr-3 text-right font-semibold rounded-r-lg">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2ECDC] dark:divide-[#1A1A1A]">
                  {monthIncome.map((i) => (
                    <tr key={i.id} className="hover:bg-[#FFF8E1]/60 dark:hover:bg-white/[0.03]">
                      <td className="py-2.5 pr-4 font-mono text-xs text-neutral-500 dark:text-neutral-400">
                        {formatDateDisplay(i.date)}
                      </td>
                      <td className="py-2.5 pr-4 font-medium text-[#111111] dark:text-white">{i.description}</td>
                      <td className="py-2.5 pr-4 text-xs text-neutral-600 dark:text-neutral-300">{i.category}</td>
                      <td className="py-2.5 pr-4 text-xs text-neutral-500">
                        {i.paymentMethod}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#96771B] dark:text-[#D4AF37]">
                        +{formatCurrency(i.amount, preferences.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'expenses' && (
        <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
              Monthly Expense &amp; Category Spending Report — {monthLabel}
            </h2>
            <button
              type="button"
              onClick={() => handleDownloadTabPdf('expenses')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-xs font-medium text-[#111111] dark:text-white hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-[#96771B] dark:text-[#D4AF37]" />
              <span>Download PDF</span>
            </button>
          </div>
          {monthExpenses.length === 0 ? (
            <p className="py-8 text-center text-sm text-neutral-500">
              No expenses recorded in {monthLabel}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#EAE4D3] dark:border-[#D4AF37]/25 bg-[#FFF8E1]/70 dark:bg-[#17140A] text-xs text-[#96771B] dark:text-[#D4AF37]">
                    <th className="py-2.5 pl-3 pr-4 font-semibold rounded-l-lg">Date</th>
                    <th className="py-2.5 pr-4 font-semibold">Description</th>
                    <th className="py-2.5 pr-4 font-semibold">Category</th>
                    <th className="py-2.5 pr-4 font-semibold">Method</th>
                    <th className="py-2.5 pr-3 text-right font-semibold rounded-r-lg">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2ECDC] dark:divide-[#1A1A1A]">
                  {monthExpenses.map((e) => (
                    <tr key={e.id} className="hover:bg-[#FFF8E1]/60 dark:hover:bg-white/[0.03]">
                      <td className="py-2.5 pr-4 font-mono text-xs text-neutral-500 dark:text-neutral-400">
                        {formatDateDisplay(e.date)}
                      </td>
                      <td className="py-2.5 pr-4 font-medium text-[#111111] dark:text-white">{e.description}</td>
                      <td className="py-2.5 pr-4 text-xs text-neutral-600 dark:text-neutral-300">{e.category}</td>
                      <td className="py-2.5 pr-4 text-xs text-neutral-500">
                        {e.paymentMethod}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                        -{formatCurrency(e.amount, preferences.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'savings' && (
        <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
              Monthly Savings Report — {monthLabel}
            </h2>
            <button
              type="button"
              onClick={() => handleDownloadTabPdf('savings')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-xs font-medium text-[#111111] dark:text-white hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-[#96771B] dark:text-[#D4AF37]" />
              <span>Download PDF</span>
            </button>
          </div>
          {monthSavings.length === 0 ? (
            <p className="py-8 text-center text-sm text-neutral-500">
              No savings transactions recorded in {monthLabel}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#EAE4D3] dark:border-[#D4AF37]/25 bg-[#FFF8E1]/70 dark:bg-[#17140A] text-xs text-[#96771B] dark:text-[#D4AF37]">
                    <th className="py-2.5 pl-3 pr-4 font-semibold rounded-l-lg">Date</th>
                    <th className="py-2.5 pr-4 font-semibold">Savings Account</th>
                    <th className="py-2.5 pr-4 font-semibold">Type</th>
                    <th className="py-2.5 pr-3 text-right font-semibold rounded-r-lg">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2ECDC] dark:divide-[#1A1A1A]">
                  {monthSavings.map((s) => (
                    <tr key={s.id} className="hover:bg-[#FFF8E1]/60 dark:hover:bg-white/[0.03]">
                      <td className="py-2.5 pr-4 font-mono text-xs text-neutral-500 dark:text-neutral-400">
                        {formatDateDisplay(s.date)}
                      </td>
                      <td className="py-2.5 pr-4 font-medium text-[#111111] dark:text-white">
                        {goalMap.get(s.goalId) || 'Savings'}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-neutral-600 dark:text-neutral-300">
                        {s.type === 'contribution'
                          ? 'Contribution'
                          : 'Withdrawal'}
                      </td>
                      <td
                        className={`py-2.5 text-right font-mono tabular-nums ${
                          s.type === 'contribution'
                            ? 'text-[#96771B] dark:text-[#D4AF37] font-semibold'
                            : 'text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        {s.type === 'contribution' ? '+' : '-'}
                        {formatCurrency(s.amount, preferences.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'budget' && (
        <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
              Budget Performance Report — {monthLabel}
            </h2>
            <button
              type="button"
              onClick={() => handleDownloadTabPdf('budget')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-xs font-medium text-[#111111] dark:text-white hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-[#96771B] dark:text-[#D4AF37]" />
              <span>Download PDF</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#EAE4D3] dark:border-[#D4AF37]/25 bg-[#FFF8E1]/70 dark:bg-[#17140A] text-xs text-[#96771B] dark:text-[#D4AF37]">
                  <th className="py-2.5 pl-3 pr-4 font-semibold rounded-l-lg">Category</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Limit</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Actual Spent</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Remaining</th>
                  <th className="py-2.5 pr-3 text-right font-semibold rounded-r-lg">Utilization</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2ECDC] dark:divide-[#1A1A1A]">
                {budgetRows.map((b) => (
                  <tr key={b.categoryId} className="hover:bg-[#FFF8E1]/60 dark:hover:bg-white/[0.03]">
                    <td className="py-2.5 pr-4 font-medium text-[#111111] dark:text-white">{b.name}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                      {formatCurrency(b.limit, preferences.currency)}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                      {formatCurrency(b.spent, preferences.currency)}
                    </td>
                    <td
                      className={`py-2.5 pr-4 text-right font-mono tabular-nums ${
                        b.remaining >= 0
                          ? 'text-[#96771B] dark:text-[#D4AF37] font-medium'
                          : 'text-neutral-500 dark:text-neutral-400'
                      }`}
                    >
                      {formatCurrency(b.remaining, preferences.currency)}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-xs">
                      {b.limit > 0 ? `${b.utilizationPct.toFixed(1)}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeTab === 'annual' && (
        <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
                Annual Financial Summary — {selectedYear}
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Income: {formatCurrency(annualTotals.income, preferences.currency)} · Expenses:{' '}
                {formatCurrency(annualTotals.expenses, preferences.currency)} · Net Savings:{' '}
                {formatCurrency(annualTotals.savings, preferences.currency)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleDownloadTabPdf('annual')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-xs font-medium text-[#111111] dark:text-white hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] cursor-pointer transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-[#96771B] dark:text-[#D4AF37]" />
              <span>Download PDF</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="rounded-2xl bg-[#FFFDF7] dark:bg-black border border-[#EAE4D3] dark:border-[#242424] p-4">
              <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                Planned Annual Income (Earned)
              </p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[#96771B] dark:text-[#D4AF37]">
                {formatCurrency(annualPlan.plannedAnnualIncomeEarned, preferences.currency)}
              </p>
              <p className="mt-0.5 text-[11px] text-neutral-500 font-mono tabular-nums">
                {formatCurrency(annualPlan.avgMonthlyEarned, preferences.currency)}/mo avg ({annualPlan.monthsWithIncome} mo)
              </p>
            </div>
            <div className="rounded-2xl bg-[#FFFDF7] dark:bg-black border border-[#EAE4D3] dark:border-[#242424] p-4">
              <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                Planned Annual Budget
              </p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[#111111] dark:text-white">
                {formatCurrency(annualPlan.plannedAnnualBudget, preferences.currency)}
              </p>
              <p className="mt-0.5 text-[11px] text-neutral-500 font-mono tabular-nums">
                {formatCurrency(annualPlan.avgMonthlyPlannedBudget, preferences.currency)}/mo avg · Spent:{' '}
                {formatCurrency(annualPlan.actualExpensesYtd, preferences.currency)}
              </p>
            </div>
            <div className="rounded-2xl bg-[#FFFDF7] dark:bg-black border border-[#EAE4D3] dark:border-[#242424] p-4">
              <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                Projected Annual Balance
              </p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[#111111] dark:text-white">
                {formatCurrency(annualPlan.plannedAnnualBalanceEarned, preferences.currency)}
              </p>
              <p className="mt-0.5 text-[11px] text-neutral-500">
                Earned annual projection minus budget
              </p>
            </div>
          </div>

          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={annualSeries}>
                <defs>
                  <linearGradient id="annualIncGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F3D675" />
                    <stop offset="100%" stopColor="#D4AF37" />
                  </linearGradient>
                  <linearGradient id="annualExpGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={isDark ? '#737373' : '#333333'} />
                    <stop offset="100%" stopColor={isDark ? '#3A3A3A' : '#111111'} />
                  </linearGradient>
                  <linearGradient id="annualSavGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={isDark ? '#FFFFFF' : '#B8962E'} />
                    <stop offset="100%" stopColor={isDark ? '#D4D4D4' : '#96771B'} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke={chartTheme.axisStroke}
                  tick={{ fill: chartTheme.tickFill, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  stroke={chartTheme.axisStroke}
                  tick={{ fill: chartTheme.tickFill, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCurrency(Number(v), preferences.currency, true)}
                  width={76}
                />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(212,175,55,0.08)' : 'rgba(212,175,55,0.1)' }}
                  content={({ active, payload, label }) => (
                    <CustomChartTooltip
                      active={active}
                      payload={payload}
                      label={label}
                      currency={preferences.currency}
                      isDark={isDark}
                    />
                  )}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="income"
                  name="Income"
                  fill="url(#annualIncGrad)"
                  radius={[6, 6, 0, 0]}
                  animationDuration={850}
                  animationEasing="ease-out"
                />
                <Bar
                  dataKey="expenses"
                  name="Expenses"
                  fill="url(#annualExpGrad)"
                  radius={[6, 6, 0, 0]}
                  animationDuration={950}
                  animationBegin={100}
                  animationEasing="ease-out"
                />
                <Bar
                  dataKey="savings"
                  name="Savings"
                  fill="url(#annualSavGrad)"
                  radius={[6, 6, 0, 0]}
                  animationDuration={1050}
                  animationBegin={200}
                  animationEasing="ease-out"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
};
