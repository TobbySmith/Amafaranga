import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Calendar,
  Edit2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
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
import { INCOME_CATEGORIES, PAYMENT_METHODS } from '../database/schema';
import { useApp } from '../hooks/useAppContext';
import { calculateAnnualPlanSummary } from '../services/calculations';
import {
  addIncome,
  deleteIncome,
  updateIncome,
  upsertSalaryConfig,
} from '../services/transactionService';
import { getChartTheme } from '../styles/chartTheme';
import type { IncomeCategory, IncomeRecord, PaymentMethod } from '../types/finance';
import {
  formatCurrency,
  formatDateDisplay,
  formatMonthLabel,
  formatMonthShort,
  getMonthDateBounds,
  getTodayDateString,
} from '../utils/formatters';

export const Salary: React.FC = () => {
  const { finance, preferences, notify, confirmAction } = useApp();
  const isDark = preferences.theme === 'dark';
  const chartTheme = getChartTheme(isDark);
  const selectedYear = preferences.selectedMonth.slice(0, 4);

  const currentConfig = useMemo(
    () =>
      finance.salaryConfigs.find(
        (c) => c.monthKey === preferences.selectedMonth
      ),
    [finance.salaryConfigs, preferences.selectedMonth]
  );

  // Modals
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [expectedInput, setExpectedInput] = useState('');
  const [payDayInput, setPayDayInput] = useState('25');
  const [configNotes, setConfigNotes] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<IncomeRecord | null>(null);
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<IncomeCategory>('Salary');
  const [date, setDate] = useState(getTodayDateString());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Bank');
  const [notes, setNotes] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);

  useEffect(() => {
    setExpectedInput(
      currentConfig ? String(currentConfig.expectedSalary) : ''
    );
    setPayDayInput(currentConfig ? String(currentConfig.payDay) : '25');
    setConfigNotes(currentConfig?.notes || '');
  }, [currentConfig, preferences.selectedMonth]);

  const openEntryModal = (item?: IncomeRecord) => {
    if (item) {
      setEditingRecord(item);
      setDesc(item.description);
      setAmount(String(item.amount));
      setCategory(item.category);
      setDate(item.date);
      setPaymentMethod(item.paymentMethod);
      setNotes(item.notes || '');
    } else {
      setEditingRecord(null);
      setDesc('');
      setAmount('');
      setCategory('Salary');
      setDate(getTodayDateString());
      setPaymentMethod('Bank');
      setNotes('');
    }
    setEntryModalOpen(true);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(expectedInput || 0);
    if (!Number.isFinite(numeric) || numeric < 0) {
      notify('error', 'Expected monthly salary cannot be negative.');
      return;
    }
    setSavingConfig(true);
    try {
      await upsertSalaryConfig({
        monthKey: preferences.selectedMonth,
        expectedSalary: numeric,
        payDay: Number(payDayInput) || 25,
        notes: configNotes,
      });
      setConfigModalOpen(false);
      notify(
        'success',
        `Expected salary saved for ${formatMonthLabel(preferences.selectedMonth)}.`
      );
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to save salary expectation.'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!desc.trim() || !Number.isFinite(numeric) || numeric <= 0) {
      notify('error', 'Enter a valid description and positive amount.');
      return;
    }
    setSavingEntry(true);
    try {
      if (editingRecord) {
        await updateIncome(editingRecord.id, {
          description: desc,
          amount: numeric,
          category,
          date,
          paymentMethod,
          notes,
        });
        notify('success', 'Salary / income entry updated.');
      } else {
        await addIncome({
          description: desc,
          amount: numeric,
          category,
          date,
          paymentMethod,
          notes,
        });
        notify('success', 'Payment recorded.');
      }
      setEntryModalOpen(false);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to save entry.'
      );
    } finally {
      setSavingEntry(false);
    }
  };

  const monthBounds = getMonthDateBounds(preferences.selectedMonth);
  const monthIncome = useMemo(
    () =>
      finance.incomeTransactions
        .filter((i) => i.date >= monthBounds.start && i.date <= monthBounds.end)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [finance.incomeTransactions, monthBounds.start, monthBounds.end]
  );

  const monthSalaryReceived = monthIncome
    .filter((i) => i.category === 'Salary')
    .reduce((sum, i) => sum + i.amount, 0);
  const monthExtrasReceived = monthIncome
    .filter((i) => i.category !== 'Salary')
    .reduce((sum, i) => sum + i.amount, 0);

  const yearlyStats = useMemo(() => {
    const yearEntries = finance.incomeTransactions.filter((i) =>
      i.date.startsWith(`${selectedYear}-`)
    );
    const totalAnnual = yearEntries.reduce((sum, i) => sum + i.amount, 0);
    const annualSalary = yearEntries
      .filter((i) => i.category === 'Salary')
      .reduce((sum, i) => sum + i.amount, 0);
    const annualBonusAndOther = totalAnnual - annualSalary;
    const monthsWithIncome = new Set(yearEntries.map((i) => i.date.slice(0, 7)));
    const avgMonthly =
      monthsWithIncome.size > 0 ? totalAnnual / monthsWithIncome.size : 0;

    const monthlyBreakdown = Array.from({ length: 12 }, (_, idx) => {
      const m = String(idx + 1).padStart(2, '0');
      const mk = `${selectedYear}-${m}`;
      const rows = yearEntries.filter((i) => i.date.startsWith(mk));
      return {
        month: formatMonthShort(mk),
        salary: rows
          .filter((r) => r.category === 'Salary')
          .reduce((s, r) => s + r.amount, 0),
        extras: rows
          .filter((r) => r.category !== 'Salary')
          .reduce((s, r) => s + r.amount, 0),
      };
    });

    return {
      totalAnnual,
      annualSalary,
      annualBonusAndOther,
      avgMonthly,
      monthlyBreakdown,
    };
  }, [finance.incomeTransactions, selectedYear]);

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

  const salaryHistory = useMemo(
    () =>
      finance.incomeTransactions
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date)),
    [finance.incomeTransactions]
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <span className="text-[#111111] dark:text-white">Salary &amp; </span>
            <span className="text-[#D4AF37]">Compensation</span>
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-0.5">
            {formatMonthLabel(preferences.selectedMonth)} · Expected &amp; received pay
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setConfigModalOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] text-xs md:text-sm font-medium cursor-pointer transition-colors"
          >
            <Calendar className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
            <span>Set Expected Salary</span>
          </button>
          <button
            type="button"
            onClick={() => openEntryModal()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs md:text-sm font-semibold cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Record Payment</span>
          </button>
        </div>
      </div>

      {/* Clean KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Expected ({formatMonthShort(preferences.selectedMonth)})
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#111111] dark:text-white">
            {formatCurrency(
              currentConfig?.expectedSalary ?? 0,
              preferences.currency
            )}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500">
            Payday: Day {currentConfig?.payDay ?? 25}
          </p>
        </div>

        <div className="rounded-2xl bg-black dark:bg-[#0D0B06] border border-[#D4AF37]/45 p-5 text-white">
          <p className="text-xs font-medium text-[#D4AF37]">
            Actual Paid
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-white">
            {formatCurrency(monthSalaryReceived, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-300">
            {currentConfig && currentConfig.expectedSalary > 0
              ? `${((monthSalaryReceived / currentConfig.expectedSalary) * 100).toFixed(0)}% received`
              : 'Not configured'}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Bonuses &amp; Extras
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#111111] dark:text-white">
            {formatCurrency(monthExtrasReceived, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500">Non-salary inflows</p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            {selectedYear} Annual Total
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#96771B] dark:text-[#D4AF37]">
            {formatCurrency(yearlyStats.totalAnnual, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500">
            Avg {formatCurrency(yearlyStats.avgMonthly, preferences.currency)}/mo
          </p>
        </div>
      </div>

      {/* Planned Annual Income & Budget Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Planned Annual Income (Earned)
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#96771B] dark:text-[#D4AF37]">
            {formatCurrency(annualPlan.plannedAnnualIncomeEarned, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500 font-mono tabular-nums">
            Based on {annualPlan.monthsWithIncome} month{annualPlan.monthsWithIncome === 1 ? '' : 's'} earned
            {annualPlan.plannedAnnualSalary > 0
              ? ` · Salary plan: ${formatCurrency(annualPlan.plannedAnnualSalary, preferences.currency)}`
              : ''}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Planned Annual Budget
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#111111] dark:text-white">
            {formatCurrency(annualPlan.plannedAnnualBudget, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500 font-mono tabular-nums">
            {formatCurrency(annualPlan.avgMonthlyPlannedBudget, preferences.currency)}/mo avg planned across categories
          </p>
        </div>
      </div>

      {/* Annual Chart */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <h2 className="text-base font-semibold text-[#111111] dark:text-white">
            {selectedYear} Earnings Overview
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
            Salary {formatCurrency(yearlyStats.annualSalary, preferences.currency)} · Extras {formatCurrency(yearlyStats.annualBonusAndOther, preferences.currency)}
          </p>
        </div>
        <div className="h-[250px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={yearlyStats.monthlyBreakdown}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke={chartTheme.gridStroke}
                vertical={false}
              />
              <XAxis
                dataKey="month"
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
                tickFormatter={(v) =>
                  formatCurrency(Number(v), preferences.currency, true)
                }
                width={76}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: chartTheme.tooltipBg,
                  borderColor: chartTheme.tooltipBorder,
                  borderRadius: '12px',
                  color: chartTheme.tooltipText,
                  fontSize: '12px',
                }}
                formatter={(value) =>
                  formatCurrency(Number(value ?? 0), preferences.currency)
                }
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="salary" name="Salary" stackId="inc" fill={chartTheme.incomeColor} />
              <Bar
                dataKey="extras"
                name="Bonuses & Extras"
                stackId="inc"
                fill={chartTheme.expenseColor}
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* History */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
        <h2 className="text-base font-semibold text-[#111111] dark:text-white mb-4">
          Compensation History
        </h2>
        {salaryHistory.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <Banknote className="w-8 h-8 text-[#D4AF37]/60 mx-auto" />
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              No salary or bonus payments recorded yet.
            </p>
            <button
              type="button"
              onClick={() => openEntryModal()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Record First Payment</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EAE4D3] dark:border-[#D4AF37]/25 bg-[#FFF8E1]/70 dark:bg-[#17140A] text-xs text-[#96771B] dark:text-[#D4AF37]">
                  <th className="py-2.5 pl-3 pr-4 font-semibold rounded-l-lg">Date</th>
                  <th className="py-2.5 pr-4 font-semibold">Description</th>
                  <th className="py-2.5 pr-4 font-semibold">Type</th>
                  <th className="py-2.5 pr-4 font-semibold">Method</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Amount</th>
                  <th className="py-2.5 pr-3 text-right font-semibold rounded-r-lg">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2ECDC] dark:divide-[#1A1A1A] text-sm">
                {salaryHistory.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-[#FFF8E1]/60 dark:hover:bg-white/[0.03]"
                  >
                    <td className="py-3.5 pr-4 font-mono text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {formatDateDisplay(item.date)}
                    </td>
                    <td className="py-3.5 pr-4 font-medium text-[#111111] dark:text-white">
                      {item.description}
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {item.category}
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-neutral-400 whitespace-nowrap">
                      {item.paymentMethod}
                    </td>
                    <td className="py-3.5 pr-4 text-right font-mono tabular-nums font-semibold text-[#96771B] dark:text-[#D4AF37] whitespace-nowrap">
                      +{formatCurrency(item.amount, preferences.currency)}
                    </td>
                    <td className="py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEntryModal(item)}
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-[#96771B] dark:hover:text-[#D4AF37] cursor-pointer"
                        aria-label="Edit entry"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          confirmAction({
                            title: 'Delete Payment Record',
                            message: `Delete "${item.description}" (${formatCurrency(
                              item.amount,
                              preferences.currency
                            )})?`,
                            confirmLabel: 'Delete',
                            danger: true,
                            onConfirm: async () => {
                              await deleteIncome(item.id);
                              notify('success', 'Entry deleted.');
                            },
                          })
                        }
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-black dark:hover:text-white cursor-pointer ml-1"
                        aria-label="Delete entry"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Expected Salary Modal */}
      {configModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAE4D3] dark:border-[#242424]">
              <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
                Expected Salary — {formatMonthLabel(preferences.selectedMonth)}
              </h2>
              <button
                type="button"
                onClick={() => setConfigModalOpen(false)}
                className="p-1.5 rounded-lg text-neutral-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveConfig} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                  Expected Amount ({preferences.currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={expectedInput}
                  onChange={(e) => setExpectedInput(e.target.value)}
                  placeholder="850000"
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                  Expected Payday (Day of Month)
                </label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={payDayInput}
                  onChange={(e) => setPayDayInput(e.target.value)}
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={configNotes}
                  onChange={(e) => setConfigNotes(e.target.value)}
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfigModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-sm font-semibold cursor-pointer"
                >
                  {savingConfig ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {entryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAE4D3] dark:border-[#242424]">
              <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
                {editingRecord ? 'Edit Payment' : 'Record Salary or Bonus'}
              </h2>
              <button
                type="button"
                onClick={() => setEntryModalOpen(false)}
                className="p-1.5 rounded-lg text-neutral-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEntry} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                    Type *
                  </label>
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as IncomeCategory)
                    }
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  >
                    {INCOME_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                    Payment Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                    Description *
                  </label>
                  <input
                    type="text"
                    required
                    value={desc}
                    onChange={(e) => setDesc(e.target.value)}
                    placeholder="e.g., December Salary"
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                    Amount ({preferences.currency}) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                    Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as PaymentMethod)
                    }
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                    Notes
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEntryModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEntry}
                  className="px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-sm font-semibold cursor-pointer"
                >
                  {savingEntry ? 'Saving...' : 'Save Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
