import React, { useMemo, useState } from 'react';
import {
  Download,
  Edit2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { INCOME_CATEGORIES, PAYMENT_METHODS } from '../database/schema';
import { useApp } from '../hooks/useAppContext';
import { calculateAnnualPlanSummary } from '../services/calculations';
import { exportMonthlyIncomeCsv } from '../services/exportService';
import {
  addIncome,
  deleteIncome,
  updateIncome,
} from '../services/transactionService';
import type { IncomeCategory, IncomeRecord, PaymentMethod } from '../types/finance';
import {
  formatCurrency,
  formatDateDisplay,
  formatMonthLabel,
  getMonthDateBounds,
  getTodayDateString,
} from '../utils/formatters';

export const Income: React.FC = () => {
  const { finance, preferences, notify, confirmAction, setRoute } = useApp();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<IncomeRecord | null>(null);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<IncomeCategory>('Additional Income');
  const [date, setDate] = useState(getTodayDateString());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Bank');
  const [notes, setNotes] = useState('');

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [monthOnly, setMonthOnly] = useState(true);
  const [sortBy, setSortBy] = useState<'date_desc' | 'amount_desc'>('date_desc');

  const monthBounds = getMonthDateBounds(preferences.selectedMonth);

  const openModal = (item?: IncomeRecord) => {
    if (item) {
      setEditing(item);
      setDescription(item.description);
      setAmount(String(item.amount));
      setCategory(item.category);
      setDate(item.date);
      setPaymentMethod(item.paymentMethod);
      setNotes(item.notes || '');
    } else {
      setEditing(null);
      setDescription('');
      setAmount('');
      setCategory('Additional Income');
      setDate(getTodayDateString());
      setPaymentMethod('Bank');
      setNotes('');
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!description.trim() || !Number.isFinite(numeric) || numeric <= 0) {
      notify('error', 'Enter a valid description and positive amount.');
      return;
    }
    try {
      if (editing) {
        await updateIncome(editing.id, {
          description,
          amount: numeric,
          category,
          date,
          paymentMethod,
          notes,
        });
        notify('success', 'Income record updated.');
      } else {
        await addIncome({
          description,
          amount: numeric,
          category,
          date,
          paymentMethod,
          notes,
        });
        notify(
          'success',
          category !== 'Salary'
            ? 'Additional income recorded — now visible in your Year Planner.'
            : 'Income recorded.'
        );
      }
      setModalOpen(false);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to save income.'
      );
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return finance.incomeTransactions
      .filter((item) => {
        if (
          monthOnly &&
          (item.date < monthBounds.start || item.date > monthBounds.end)
        ) {
          return false;
        }
        if (catFilter !== 'ALL' && item.category !== catFilter) return false;
        if (q) {
          const hay = `${item.transactionCode} ${item.description} ${item.category} ${item.notes || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        sortBy === 'amount_desc'
          ? b.amount - a.amount
          : b.date.localeCompare(a.date)
      );
  }, [
    finance.incomeTransactions,
    monthOnly,
    monthBounds.start,
    monthBounds.end,
    catFilter,
    search,
    sortBy,
  ]);

  const totalFiltered = filtered.reduce((sum, i) => sum + i.amount, 0);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <span className="text-[#111111] dark:text-white">Income </span>
            <span className="text-[#D4AF37]">Ledger</span>
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-0.5">
            Track salaries, bonuses, freelance revenue, and all other inflows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setRoute('year-planner')}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] text-xs md:text-sm font-medium cursor-pointer transition-colors"
          >
            <span>Year Planner</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const count = exportMonthlyIncomeCsv(
                preferences.selectedMonth,
                finance.incomeTransactions,
                preferences.currency
              );
              notify(
                'success',
                `Exported ${count} income record${count === 1 ? '' : 's'}.`
              );
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] text-xs md:text-sm font-medium cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => openModal()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs md:text-sm font-semibold cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Income</span>
          </button>
        </div>
      </div>

      {/* Annual Income Projection Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Earned YTD ({selectedYear})
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#111111] dark:text-white">
            {formatCurrency(annualPlan.actualIncomeYtd, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500">
            {annualPlan.monthsWithIncome} month{annualPlan.monthsWithIncome === 1 ? '' : 's'} with logged income
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Monthly Avg Earned
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#111111] dark:text-white">
            {formatCurrency(annualPlan.avgMonthlyEarned, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500">
            Average across active months
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRoute('year-planner')}
          className="text-left rounded-2xl bg-black dark:bg-[#0D0B06] border border-[#D4AF37]/45 hover:border-[#D4AF37] p-5 text-white cursor-pointer transition-colors"
        >
          <p className="text-xs font-medium text-[#D4AF37]">
            Planned Annual Income ({selectedYear})
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-white">
            {formatCurrency(annualPlan.plannedAnnualIncomeEarned, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-300">
            View in Year Planner →
          </p>
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search income..."
              className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] pl-9 pr-3.5 py-2 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3 py-2 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
          >
            <option value="ALL">All Categories</option>
            {INCOME_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'date_desc' | 'amount_desc')
            }
            className="rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3 py-2 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
          >
            <option value="date_desc">Newest First</option>
            <option value="amount_desc">Highest Amount</option>
          </select>
          <label className="inline-flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300 cursor-pointer">
            <input
              type="checkbox"
              checked={monthOnly}
              onChange={(e) => setMonthOnly(e.target.checked)}
              className="rounded border-[#E5DEC9] accent-[#D4AF37]"
            />
            <span>{formatMonthLabel(preferences.selectedMonth)} only</span>
          </label>
        </div>

        <div className="text-xs font-mono tabular-nums text-neutral-700 dark:text-neutral-300 shrink-0">
          Total:{' '}
          <span className="font-bold text-[#96771B] dark:text-[#D4AF37]">
            +{formatCurrency(totalFiltered, preferences.currency)}
          </span>
        </div>
      </div>

      {/* Table */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-5">
        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              No income entries found for the selected filter.
            </p>
            <button
              type="button"
              onClick={() => openModal()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Record Income</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EAE4D3] dark:border-[#D4AF37]/25 bg-[#FFF8E1]/70 dark:bg-[#17140A] text-xs text-[#96771B] dark:text-[#D4AF37]">
                  <th className="py-2.5 pl-3 pr-4 font-semibold rounded-l-lg">Transaction ID</th>
                  <th className="py-2.5 pr-4 font-semibold">Date</th>
                  <th className="py-2.5 pr-4 font-semibold">Description</th>
                  <th className="py-2.5 pr-4 font-semibold">Category</th>
                  <th className="py-2.5 pr-4 font-semibold">Method</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Amount</th>
                  <th className="py-2.5 pr-3 text-right font-semibold rounded-r-lg">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2ECDC] dark:divide-[#1A1A1A] text-sm">
                {filtered.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-[#FFF8E1]/60 dark:hover:bg-white/[0.03]"
                  >
                    <td className="py-3 pr-4 font-mono text-xs text-neutral-500 whitespace-nowrap">
                      {item.transactionCode}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {formatDateDisplay(item.date)}
                    </td>
                    <td className="py-3 pr-4 font-medium text-[#111111] dark:text-white">
                      {item.description}
                    </td>
                    <td className="py-3 pr-4 text-xs text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                      {item.category}
                    </td>
                    <td className="py-3 pr-4 text-xs text-neutral-500 whitespace-nowrap">
                      {item.paymentMethod}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums font-semibold text-[#96771B] dark:text-[#D4AF37] whitespace-nowrap">
                      +{formatCurrency(item.amount, preferences.currency)}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openModal(item)}
                        className="p-1.5 rounded-lg text-neutral-500 hover:text-[#96771B] dark:hover:text-[#D4AF37] cursor-pointer"
                        aria-label="Edit income"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          confirmAction({
                            title: 'Delete Income Entry',
                            message: `Delete "${item.description}"?`,
                            confirmLabel: 'Delete',
                            danger: true,
                            onConfirm: async () => {
                              await deleteIncome(item.id);
                              notify('success', 'Income entry deleted.');
                            },
                          })
                        }
                        className="p-1.5 rounded-lg text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer ml-1"
                        aria-label="Delete income"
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

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAE4D3] dark:border-[#242424]">
              <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
                {editing ? 'Edit Income' : 'Record Income'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg text-neutral-500 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Description *
                </label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g., Consulting fee"
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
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
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Date *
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
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Category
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
                  {category !== 'Salary' && (
                    <p className="mt-1 text-[11px] text-[#96771B] dark:text-[#D4AF37]">
                      Syncs immediately to Additional Income in Year Planner.
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Payment Method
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
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-sm font-semibold cursor-pointer"
                >
                  {editing ? 'Save Changes' : 'Save Income'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
