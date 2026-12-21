import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Download, Search, Trash2 } from 'lucide-react';
import { useApp } from '../hooks/useAppContext';
import { buildUnifiedTransactions } from '../services/calculations';
import { exportMonthlyAllTransactionsCsv } from '../services/exportService';
import {
  deleteExpense,
  deleteIncome,
  deleteSavingsTransaction,
} from '../services/transactionService';
import type { UnifiedTransaction } from '../types/finance';
import {
  formatCurrency,
  formatDateDisplay,
  formatMonthLabel,
  getMonthDateBounds,
} from '../utils/formatters';

export const Transactions: React.FC = () => {
  const { finance, preferences, notify, confirmAction } = useApp();

  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState('ALL');
  const [monthOnly, setMonthOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'date_desc' | 'amount_desc'>('date_desc');

  const monthBounds = getMonthDateBounds(preferences.selectedMonth);

  const allTransactions = useMemo(
    () =>
      buildUnifiedTransactions({
        expenses: finance.expenseTransactions,
        income: finance.incomeTransactions,
        savings: finance.savingsTransactions,
        savingsGoals: finance.savingsGoals,
      }),
    [finance]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allTransactions
      .filter((tx) => {
        if (
          monthOnly &&
          (tx.date < monthBounds.start || tx.date > monthBounds.end)
        ) {
          return false;
        }
        if (kindFilter !== 'ALL' && tx.sourceTable !== kindFilter) return false;
        if (q) {
          const hay = `${tx.transactionCode} ${tx.description} ${tx.category} ${tx.paymentMethod} ${tx.notes || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        sortBy === 'amount_desc'
          ? b.amount - a.amount
          : b.date.localeCompare(a.date)
      );
  }, [allTransactions, monthOnly, monthBounds, kindFilter, search, sortBy]);

  const handleDelete = (tx: UnifiedTransaction) => {
    confirmAction({
      title: 'Delete Transaction',
      message: `Permanently delete ${tx.transactionCode} (${tx.description})?`,
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: async () => {
        if (tx.sourceTable === 'expenses') await deleteExpense(tx.id);
        else if (tx.sourceTable === 'income') await deleteIncome(tx.id);
        else if (tx.sourceTable === 'savings')
          await deleteSavingsTransaction(tx.id);
        notify('success', 'Transaction deleted.');
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <span className="text-[#111111] dark:text-white">All </span>
            <span className="text-[#D4AF37]">Transactions</span>
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-0.5">
            Unified audit trail across Expenses, Income, and Savings.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            const count = exportMonthlyAllTransactionsCsv({
              monthKey: preferences.selectedMonth,
              expenses: finance.expenseTransactions,
              income: finance.incomeTransactions,
              savings: finance.savingsTransactions,
              savingsGoals: finance.savingsGoals,
              currency: preferences.currency,
            });
            notify(
              'success',
              `Exported ${count} transactions for ${formatMonthLabel(
                preferences.selectedMonth
              )}.`
            );
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] text-xs md:text-sm font-medium shrink-0 cursor-pointer transition-colors"
        >
          <Download className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
          <span>Export Month CSV</span>
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ID, description, category, or notes..."
            className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] pl-9 pr-3.5 py-2 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
          />
        </div>

        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value)}
          className="rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3 py-2 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
        >
          <option value="ALL">All Types</option>
          <option value="expenses">Expenses</option>
          <option value="income">Income</option>
          <option value="savings">Savings</option>
        </select>

        <div className="flex items-center gap-2">
          <ArrowUpDown className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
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
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer">
          <input
            type="checkbox"
            checked={monthOnly}
            onChange={(e) => setMonthOnly(e.target.checked)}
            className="rounded border-[#E5DEC9] accent-[#D4AF37]"
          />
          <span>{formatMonthLabel(preferences.selectedMonth)} only</span>
        </label>
      </div>

      {/* Table */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-5">
        {filtered.length === 0 ? (
          <p className="py-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
            No transactions recorded yet matching your filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EAE4D3] dark:border-[#D4AF37]/25 bg-[#FFF8E1]/70 dark:bg-[#17140A] text-xs text-[#96771B] dark:text-[#D4AF37]">
                  <th className="py-2.5 pl-3 pr-4 font-semibold rounded-l-lg">ID</th>
                  <th className="py-2.5 pr-4 font-semibold">Date</th>
                  <th className="py-2.5 pr-4 font-semibold">Ledger</th>
                  <th className="py-2.5 pr-4 font-semibold">Description</th>
                  <th className="py-2.5 pr-4 font-semibold">Category</th>
                  <th className="py-2.5 pr-4 font-semibold">Method</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Amount</th>
                  <th className="py-2.5 pr-3 text-right font-semibold rounded-r-lg">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2ECDC] dark:divide-[#1A1A1A] text-sm">
                {filtered.map((tx) => {
                  const isExpense = tx.kind === 'expense';
                  return (
                    <tr
                      key={tx.id}
                      className="hover:bg-[#FFF8E1]/60 dark:hover:bg-white/[0.03]"
                    >
                      <td className="py-3 pr-4 font-mono text-xs text-neutral-500 whitespace-nowrap">
                        {tx.transactionCode}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                        {formatDateDisplay(tx.date)}
                      </td>
                      <td className="py-3 pr-4 text-xs capitalize text-neutral-600 dark:text-neutral-300">
                        {tx.sourceTable}
                      </td>
                      <td className="py-3 pr-4 font-medium text-[#111111] dark:text-white">
                        {tx.description}
                      </td>
                      <td className="py-3 pr-4 text-xs text-neutral-600 dark:text-neutral-400">
                        {tx.category}
                      </td>
                      <td className="py-3 pr-4 text-xs text-neutral-500">
                        {tx.paymentMethod}
                      </td>
                      <td
                        className={`py-3 pr-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          isExpense
                            ? 'text-neutral-600 dark:text-neutral-300'
                            : 'text-[#96771B] dark:text-[#D4AF37] font-semibold'
                        }`}
                      >
                        {isExpense ? '-' : '+'}
                        {formatCurrency(tx.amount, preferences.currency)}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(tx)}
                          className="p-1.5 rounded-lg text-neutral-400 hover:text-[#111111] dark:hover:text-[#D4AF37] cursor-pointer"
                          aria-label="Delete transaction"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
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
