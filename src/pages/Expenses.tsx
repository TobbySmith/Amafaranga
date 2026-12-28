import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Download,
  Edit2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { ExpenseFormModal } from '../components/forms/ExpenseFormModal';
import { PAYMENT_METHODS } from '../database/schema';
import { useApp } from '../hooks/useAppContext';
import { exportMonthlyExpensesCsv } from '../services/exportService';
import { deleteExpense, updateExpense } from '../services/transactionService';
import type { ExpenseRecord } from '../types/finance';
import {
  formatCurrency,
  formatDateDisplay,
  formatMonthLabel,
  getMonthDateBounds,
} from '../utils/formatters';

export const Expenses: React.FC = () => {
  const { finance, preferences, notify, confirmAction } = useApp();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [monthOnly, setMonthOnly] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'>(
    'date_desc'
  );

  const monthBounds = getMonthDateBounds(preferences.selectedMonth);

  const allCategoryNames = useMemo(() => {
    const names = new Set<string>(finance.budgetCategories.map((c) => c.name));
    for (const exp of finance.expenseTransactions) {
      if (exp.category) names.add(exp.category);
    }
    return Array.from(names);
  }, [finance.budgetCategories, finance.expenseTransactions]);

  const handleInlineCategoryChange = async (
    exp: ExpenseRecord,
    nextCategory: string
  ) => {
    if (!nextCategory || nextCategory === exp.category) return;
    try {
      await updateExpense(exp.id, { category: nextCategory });
      notify('success', `Category updated to ${nextCategory}.`);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to update category.'
      );
    }
  };

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return finance.expenseTransactions
      .filter((item) => {
        if (monthOnly) {
          if (item.date < monthBounds.start || item.date > monthBounds.end) {
            return false;
          }
        } else {
          if (startDate && item.date < startDate) return false;
          if (endDate && item.date > endDate) return false;
        }
        if (categoryFilter !== 'ALL' && item.category !== categoryFilter) {
          return false;
        }
        if (methodFilter !== 'ALL' && item.paymentMethod !== methodFilter) {
          return false;
        }
        if (q) {
          const hay = `${item.transactionCode} ${item.description} ${item.category} ${item.notes || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        switch (sortBy) {
          case 'date_asc':
            return a.date.localeCompare(b.date);
          case 'amount_desc':
            return b.amount - a.amount;
          case 'amount_asc':
            return a.amount - b.amount;
          case 'date_desc':
          default:
            return b.date.localeCompare(a.date);
        }
      });
  }, [
    finance.expenseTransactions,
    monthOnly,
    monthBounds.start,
    monthBounds.end,
    startDate,
    endDate,
    categoryFilter,
    methodFilter,
    search,
    sortBy,
  ]);

  const totalFiltered = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses]
  );

  const handleExportCsv = () => {
    const count = exportMonthlyExpensesCsv(
      preferences.selectedMonth,
      finance.expenseTransactions,
      preferences.currency
    );
    notify(
      'success',
      `Exported ${count} expense record${count === 1 ? '' : 's'} for ${formatMonthLabel(
        preferences.selectedMonth
      )}.`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <span className="text-[#111111] dark:text-white">Expense </span>
            <span className="text-[#D4AF37]">Tracking</span>
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-0.5">
            Track, search, and audit daily spending across Cash, MTN MoMo, Airtel Money, Bank, and Card.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] text-xs md:text-sm font-medium transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs md:text-sm font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Expense</span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          <div className="relative xl:col-span-2">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search description, ID, or notes..."
              className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] pl-9 pr-3.5 py-2 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3 py-2 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
          >
            <option value="ALL">All Categories</option>
            {allCategoryNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            aria-label="Filter by payment method"
            className="rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3 py-2 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
          >
            <option value="ALL">All Payment Methods</option>
            {PAYMENT_METHODS.map((pm) => (
              <option key={pm} value={pm}>
                {pm}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <ArrowUpDown className="w-4 h-4 text-neutral-400 shrink-0" />
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as
                    | 'date_desc'
                    | 'date_asc'
                    | 'amount_desc'
                    | 'amount_asc'
                )
              }
              aria-label="Sort expenses"
              className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3 py-2 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            >
              <option value="date_desc">Newest First</option>
              <option value="date_asc">Oldest First</option>
              <option value="amount_desc">Highest Amount</option>
              <option value="amount_asc">Lowest Amount</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EAE4D3] dark:border-[#242424] text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-neutral-600 dark:text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={monthOnly}
                onChange={(e) => setMonthOnly(e.target.checked)}
                className="rounded border-[#E5DEC9] accent-[#D4AF37]"
              />
              <span>
                Filter to {formatMonthLabel(preferences.selectedMonth)}
              </span>
            </label>

            {!monthOnly && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="rounded-lg bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-2.5 py-1 font-mono text-xs"
                />
                <span className="text-neutral-400">to</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="rounded-lg bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-2.5 py-1 font-mono text-xs"
                />
              </div>
            )}
          </div>

          <div className="font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
            Showing {filteredExpenses.length} item
            {filteredExpenses.length === 1 ? '' : 's'} · Total:{' '}
            <span className="font-bold text-[#111111] dark:text-[#D4AF37]">
              {formatCurrency(totalFiltered, preferences.currency)}
            </span>
          </div>
        </div>
      </div>

      {/* Expense Table */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-5">
        {filteredExpenses.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              No expense transactions match the current filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Log First Expense</span>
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
                {filteredExpenses.map((exp) => (
                  <tr
                    key={exp.id}
                    className="hover:bg-[#FFF8E1]/60 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-3 pr-4 font-mono text-xs text-neutral-500 whitespace-nowrap">
                      {exp.transactionCode}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {formatDateDisplay(exp.date)}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="font-medium text-[#111111] dark:text-white">
                        {exp.description}
                      </div>
                      {exp.notes && (
                        <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate max-w-xs">
                          {exp.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <select
                        value={exp.category}
                        onChange={(e) =>
                          void handleInlineCategoryChange(exp, e.target.value)
                        }
                        aria-label={`Change category for ${exp.description}`}
                        className="rounded-lg bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] hover:border-[#D4AF37] px-2.5 py-1 text-xs text-[#111111] dark:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-[#D4AF37] cursor-pointer transition-colors"
                      >
                        {allCategoryNames.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 pr-4 text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {exp.paymentMethod}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                      -{formatCurrency(exp.amount, preferences.currency)}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(exp);
                          setModalOpen(true);
                        }}
                        className="p-1.5 rounded-lg text-neutral-500 hover:text-[#96771B] dark:hover:text-[#D4AF37] cursor-pointer"
                        aria-label="Edit expense"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          confirmAction({
                            title: 'Delete Expense',
                            message: `Permanently delete "${exp.description}" (${formatCurrency(
                              exp.amount,
                              preferences.currency
                            )})?`,
                            confirmLabel: 'Delete',
                            danger: true,
                            onConfirm: async () => {
                              await deleteExpense(exp.id);
                              notify('success', 'Expense deleted.');
                            },
                          })
                        }
                        className="p-1.5 rounded-lg text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer ml-1"
                        aria-label="Delete expense"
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

      <ExpenseFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        editing={editing}
      />
    </div>
  );
};
