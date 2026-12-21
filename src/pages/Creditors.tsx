import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Download,
  Edit2,
  HandCoins,
  Phone,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { CreditorsBalanceChart } from '../components/charts/CreditorsBalanceChart';
import { CREDITOR_CATEGORIES, PAYMENT_METHODS } from '../database/schema';
import { useApp } from '../hooks/useAppContext';
import {
  calculateCreditorMetrics,
  calculateCreditorsSummary,
  type CreditorMetrics,
} from '../services/calculations';
import { exportCreditorsCsv } from '../services/exportService';
import {
  addCreditor,
  addCreditorTransaction,
  deleteCreditor,
  deleteCreditorTransaction,
  updateCreditor,
} from '../services/transactionService';
import type {
  CreditorCategory,
  CreditorRecord,
  PaymentMethod,
} from '../types/finance';
import {
  formatCurrency,
  formatDateDisplay,
  getTodayDateString,
} from '../utils/formatters';

type StatusFilter = 'all' | 'active' | 'attention' | 'paid';

export const Creditors: React.FC = () => {
  const { finance, preferences, notify, confirmAction } = useApp();
  const isDark = preferences.theme === 'dark';
  const todayStr = getTodayDateString();

  // Filter & Search
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [historyCreditorFilter, setHistoryCreditorFilter] = useState<string>('ALL');

  // Creditor Add/Edit Modal
  const [creditorModalOpen, setCreditorModalOpen] = useState(false);
  const [editingCreditor, setEditingCreditor] = useState<CreditorRecord | null>(
    null
  );
  const [crdName, setCrdName] = useState('');
  const [crdCategory, setCrdCategory] = useState<CreditorCategory>('Bank Loan');
  const [crdContact, setCrdContact] = useState('');
  const [crdOriginalAmount, setCrdOriginalAmount] = useState('');
  const [crdInterestRate, setCrdInterestRate] = useState('');
  const [crdDueDate, setCrdDueDate] = useState('');
  const [crdNotes, setCrdNotes] = useState('');

  // Repayment / Additional Borrowing Modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txCreditorId, setTxCreditorId] = useState('');
  const [txType, setTxType] = useState<'repayment' | 'borrowing'>('repayment');
  const [txAmount, setTxAmount] = useState('');
  const [txDate, setTxDate] = useState(todayStr);
  const [txMethod, setTxMethod] = useState<PaymentMethod>('MTN MoMo');
  const [txNotes, setTxNotes] = useState('');
  const [recordAsExpense, setRecordAsExpense] = useState(true);
  const [expenseCategory, setExpenseCategory] = useState('Debt Repayment');

  const metrics = useMemo(
    () =>
      calculateCreditorMetrics(
        finance.creditors,
        finance.creditorTransactions,
        todayStr
      ).sort((a, b) => {
        // Overdue & due soon first, then active by remaining desc, paid off last
        const rank = (m: CreditorMetrics) => {
          if (m.status === 'overdue') return 0;
          if (m.status === 'due_soon') return 1;
          if (m.status === 'active') return 2;
          return 3;
        };
        const rDiff = rank(a) - rank(b);
        if (rDiff !== 0) return rDiff;
        return b.remainingBalance - a.remainingBalance;
      }),
    [finance.creditors, finance.creditorTransactions, todayStr]
  );

  const summary = useMemo(() => calculateCreditorsSummary(metrics), [metrics]);

  const filteredMetrics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return metrics.filter((m) => {
      if (statusFilter === 'active' && m.status === 'paid') return false;
      if (
        statusFilter === 'attention' &&
        m.status !== 'overdue' &&
        m.status !== 'due_soon'
      ) {
        return false;
      }
      if (statusFilter === 'paid' && m.status !== 'paid') return false;
      if (
        categoryFilter !== 'ALL' &&
        m.creditor.category !== categoryFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${m.creditor.name} ${m.creditor.creditorCode} ${m.creditor.category} ${m.creditor.contact} ${m.creditor.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [metrics, statusFilter, categoryFilter, searchQuery]);

  const creditorMap = useMemo(
    () => new Map(finance.creditors.map((c) => [c.id, c])),
    [finance.creditors]
  );

  const metricsMap = useMemo(
    () => new Map(metrics.map((m) => [m.creditor.id, m])),
    [metrics]
  );

  const sortedHistory = useMemo(
    () =>
      finance.creditorTransactions
        .filter((tx) =>
          historyCreditorFilter === 'ALL'
            ? true
            : tx.creditorId === historyCreditorFilter
        )
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date)),
    [finance.creditorTransactions, historyCreditorFilter]
  );

  const availableExpenseCategories = useMemo(() => {
    const names = finance.budgetCategories.map((c) => c.name);
    if (!names.some((n) => n.toLowerCase() === 'debt repayment')) {
      return ['Debt Repayment', ...names];
    }
    return names;
  }, [finance.budgetCategories]);

  const openCreditorModal = (creditor?: CreditorRecord) => {
    if (creditor) {
      setEditingCreditor(creditor);
      setCrdName(creditor.name);
      setCrdCategory(creditor.category);
      setCrdContact(creditor.contact || '');
      setCrdOriginalAmount(String(creditor.originalAmount));
      setCrdInterestRate(
        creditor.interestRate > 0 ? String(creditor.interestRate) : ''
      );
      setCrdDueDate(creditor.dueDate || '');
      setCrdNotes(creditor.notes || '');
    } else {
      setEditingCreditor(null);
      setCrdName('');
      setCrdCategory('Bank Loan');
      setCrdContact('');
      setCrdOriginalAmount('');
      setCrdInterestRate('');
      setCrdDueDate('');
      setCrdNotes('');
    }
    setCreditorModalOpen(true);
  };

  const handleSaveCreditor = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(crdOriginalAmount || 0);
    const numericRate = Number(crdInterestRate || 0);
    if (!Number.isFinite(numericAmount) || numericAmount < 0) {
      notify('error', 'Enter a valid non-negative initial debt amount.');
      return;
    }

    try {
      if (editingCreditor) {
        await updateCreditor(editingCreditor.id, {
          name: crdName,
          category: crdCategory,
          contact: crdContact,
          originalAmount: numericAmount,
          interestRate: numericRate,
          dueDate: crdDueDate,
          notes: crdNotes,
        });
        notify('success', `${crdName.trim()} updated.`);
      } else {
        await addCreditor({
          name: crdName,
          category: crdCategory,
          contact: crdContact,
          originalAmount: numericAmount,
          interestRate: numericRate,
          dueDate: crdDueDate,
          notes: crdNotes,
        });
        notify('success', `${crdName.trim()} added to creditors.`);
      }
      setCreditorModalOpen(false);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to save creditor.'
      );
    }
  };

  const openTxModal = (
    creditorId?: string,
    type: 'repayment' | 'borrowing' = 'repayment'
  ) => {
    const fallbackCreditor =
      creditorId ||
      metrics.find((m) => m.remainingBalance > 0)?.creditor.id ||
      finance.creditors[0]?.id ||
      '';
    setTxCreditorId(fallbackCreditor);
    setTxType(type);
    setTxAmount('');
    setTxDate(getTodayDateString());
    setTxMethod('MTN MoMo');
    setTxNotes('');
    setRecordAsExpense(type === 'repayment');
    setExpenseCategory('Debt Repayment');
    setTxModalOpen(true);
  };

  const selectedTxCreditorMetrics = txCreditorId
    ? metricsMap.get(txCreditorId)
    : undefined;

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(txAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      notify('error', 'Enter a valid positive amount.');
      return;
    }
    if (!txCreditorId) {
      notify('error', 'Please select a creditor.');
      return;
    }

    try {
      await addCreditorTransaction({
        creditorId: txCreditorId,
        type: txType,
        amount: numeric,
        date: txDate,
        paymentMethod: txMethod,
        notes: txNotes,
        recordAsExpense: txType === 'repayment' && recordAsExpense,
        expenseCategory,
      });
      notify(
        'success',
        txType === 'repayment'
          ? recordAsExpense
            ? 'Repayment recorded & added to monthly expenses.'
            : 'Repayment recorded.'
          : 'Additional borrowing added to creditor balance.'
      );
      setTxModalOpen(false);
    } catch (err) {
      notify(
        'error',
        err instanceof Error
          ? err.message
          : 'Failed to record creditor transaction.'
      );
    }
  };

  const getStatusBadge = (m: CreditorMetrics) => {
    if (m.status === 'paid') {
      return {
        label: 'Paid Off',
        icon: CheckCircle2,
        cls: 'bg-[#FFF4C3] dark:bg-[#D4AF37]/15 text-[#96771B] dark:text-[#D4AF37] border-[#D4AF37]/35',
      };
    }
    if (m.status === 'overdue') {
      const days = Math.abs(m.daysUntilDue ?? 0);
      return {
        label: days > 0 ? `Overdue ${days}d` : 'Overdue',
        icon: AlertCircle,
        cls: 'bg-black text-[#F3D675] dark:bg-[#2A1C05] border-[#D4AF37]',
      };
    }
    if (m.status === 'due_soon') {
      return {
        label:
          m.daysUntilDue === 0
            ? 'Due Today'
            : `Due in ${m.daysUntilDue}d`,
        icon: CalendarClock,
        cls: 'bg-[#FFF8E1] dark:bg-[#1C1606] text-[#96771B] dark:text-[#F3D675] border-[#D4AF37]/50',
      };
    }
    return {
      label: 'Active',
      icon: HandCoins,
      cls: 'bg-neutral-100 dark:bg-[#161616] text-neutral-700 dark:text-neutral-300 border-[#EAE4D3] dark:border-[#242424]',
    };
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <span className="text-[#111111] dark:text-white">Creditors & </span>
            <span className="text-[#D4AF37]">Debt Management</span>
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-0.5">
            Track lenders, loans, due dates, and repayments synced with your expenses.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {metrics.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const count = exportCreditorsCsv(metrics, preferences.currency);
                notify(
                  'success',
                  `Exported ${count} creditor record${count === 1 ? '' : 's'} to CSV.`
                );
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] text-xs md:text-sm font-medium cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
              <span>Export CSV</span>
            </button>
          )}
          {finance.creditors.length > 0 && (
            <button
              type="button"
              onClick={() => openTxModal(undefined, 'repayment')}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] text-xs md:text-sm font-medium cursor-pointer transition-colors"
            >
              <ArrowUpRight className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
              <span>Record Payment</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openCreditorModal()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs md:text-sm font-semibold cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Creditor</span>
          </button>
        </div>
      </div>

      {/* Hero Debt Summary Card — Black & Gold */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="rounded-3xl bg-black dark:bg-[#0D0B06] border border-[#D4AF37]/45 p-6 md:p-7 text-white relative overflow-hidden"
      >
        <div
          className="pointer-events-none absolute -right-16 -top-16 w-64 h-64 rounded-full bg-[#D4AF37]/15 blur-2xl"
          aria-hidden="true"
        />
        <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
          <div className="lg:col-span-5 space-y-2">
            <p className="text-xs font-semibold text-[#D4AF37]">
              Total Remaining Debt Owed
            </p>
            <p className="text-3xl sm:text-4xl font-bold font-mono tabular-nums tracking-tight text-white">
              {formatCurrency(summary.totalRemaining, preferences.currency)}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-300">
              <span>
                Total Borrowed:{' '}
                <strong className="font-mono tabular-nums text-white">
                  {formatCurrency(summary.totalBorrowed, preferences.currency)}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Total Repaid:{' '}
                <strong className="font-mono tabular-nums text-[#D4AF37]">
                  {formatCurrency(summary.totalRepaid, preferences.currency)}
                </strong>
              </span>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between text-xs text-neutral-300">
              <span>Overall Debt Payoff Progress</span>
              <span className="font-mono tabular-nums text-[#D4AF37] font-semibold">
                {summary.totalBorrowed > 0
                  ? `${summary.overallProgressPct.toFixed(1)}% repaid`
                  : 'No active debts'}
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-white/15 overflow-hidden">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: summary.overallProgressPct / 100 }}
                transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                className="h-full w-full bg-[#D4AF37] origin-left rounded-full"
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
              <div className="rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2">
                <span className="text-neutral-400 block text-[11px]">Active</span>
                <span className="font-mono font-bold text-white">
                  {summary.activeCount}
                </span>
              </div>
              <div className="rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2">
                <span className="text-neutral-400 block text-[11px]">Overdue</span>
                <span className="font-mono font-bold text-[#F3D675]">
                  {summary.overdueCount}
                </span>
              </div>
              <div className="rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2">
                <span className="text-neutral-400 block text-[11px]">Due Soon</span>
                <span className="font-mono font-bold text-[#D4AF37]">
                  {summary.dueSoonCount}
                </span>
              </div>
              <div className="rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2">
                <span className="text-neutral-400 block text-[11px]">Cleared</span>
                <span className="font-mono font-bold text-white">
                  {summary.paidCount}
                </span>
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* Visual Balance Chart */}
      {metrics.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#111111] dark:text-white">
                Debt Breakdown by Creditor
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Repaid vs remaining balance across your top creditors
              </p>
            </div>
          </div>
          <CreditorsBalanceChart
            metrics={metrics}
            currency={preferences.currency}
            isDark={isDark}
          />
        </section>
      )}

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#F5EFE0] dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 self-start">
          {(
            [
              ['all', 'All'],
              ['active', 'Active'],
              ['attention', 'Overdue & Due Soon'],
              ['paid', 'Paid Off'],
            ] as Array<[StatusFilter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatusFilter(id)}
              className={`px-3 py-1.5 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === id
                  ? 'bg-[#D4AF37] text-black font-semibold shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white font-medium'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search creditor..."
              className="pl-8 pr-3 py-2 rounded-xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] text-xs text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37] w-48 sm:w-56"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by creditor category"
            className="rounded-xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] px-3 py-2 text-xs text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
          >
            <option value="ALL">All Categories</option>
            {CREDITOR_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Creditor Cards Grid */}
      {filteredMetrics.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-10 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[#FFF4C3] dark:bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center mx-auto">
            <HandCoins className="w-5 h-5 text-[#96771B] dark:text-[#D4AF37]" />
          </div>
          <h3 className="text-base font-semibold text-[#111111] dark:text-white">
            {finance.creditors.length === 0
              ? 'No creditors added yet'
              : 'No creditors match your filters'}
          </h3>
          <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
            {finance.creditors.length === 0
              ? 'Add banks, mobile loans, suppliers, or personal lenders you owe to track balances, due dates, and repayments.'
              : 'Try switching the status tab or clearing your search filter.'}
          </p>
          {finance.creditors.length === 0 && (
            <button
              type="button"
              onClick={() => openCreditorModal()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add First Creditor</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMetrics.map((m, idx) => {
            const c = m.creditor;
            const badge = getStatusBadge(m);
            const StatusIcon = badge.icon;

            return (
              <motion.div
                key={c.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.35,
                  delay: Math.min(idx * 0.04, 0.24),
                  ease: [0.16, 1, 0.3, 1],
                }}
                whileHover={{ y: -2 }}
                className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-5 flex flex-col justify-between gap-4 transition-shadow hover:shadow-md"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <span className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400">
                          {c.creditorCode}
                        </span>
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-[#F5EFE0] dark:bg-[#17140A] text-[#96771B] dark:text-[#D4AF37] border border-[#EAE4D3] dark:border-[#D4AF37]/25">
                          {c.category}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-[#111111] dark:text-white truncate">
                        {c.name}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openCreditorModal(c)}
                        className="p-1.5 rounded-lg text-neutral-500 hover:text-[#96771B] dark:hover:text-[#D4AF37] cursor-pointer"
                        aria-label={`Edit ${c.name}`}
                        title="Edit creditor"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          confirmAction({
                            title: 'Delete Creditor',
                            message: `Remove ${c.name} and its ${m.transactionCount} recorded transaction${
                              m.transactionCount === 1 ? '' : 's'
                            }? Linked monthly expenses will remain in your expense history.`,
                            confirmLabel: 'Delete',
                            danger: true,
                            onConfirm: async () => {
                              await deleteCreditor(c.id);
                              notify('success', `${c.name} removed.`);
                            },
                          })
                        }
                        className="p-1.5 rounded-lg text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer"
                        aria-label={`Delete ${c.name}`}
                        title="Delete creditor"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Balance + Status Badge */}
                  <div className="flex items-end justify-between gap-2">
                    <div>
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        Remaining Balance
                      </p>
                      <p className="text-xl font-bold font-mono tabular-nums text-[#111111] dark:text-white">
                        {formatCurrency(m.remainingBalance, preferences.currency)}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border shrink-0 ${badge.cls}`}
                    >
                      <StatusIcon className="w-3 h-3" />
                      {badge.label}
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
                      <span>
                        Paid:{' '}
                        <span className="font-mono tabular-nums text-[#111111] dark:text-white">
                          {formatCurrency(m.totalRepaid, preferences.currency)}
                        </span>{' '}
                        / {formatCurrency(m.totalBorrowed, preferences.currency)}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#96771B] dark:text-[#D4AF37]">
                        {m.progressPct.toFixed(0)}%
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#F5EFE0] dark:bg-[#1A1A1A] overflow-hidden">
                      <motion.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: m.progressPct / 100 }}
                        transition={{
                          duration: 0.75,
                          delay: 0.08 + Math.min(idx * 0.05, 0.2),
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className="h-full w-full origin-left rounded-full bg-[#D4AF37]"
                      />
                    </div>
                  </div>

                  {/* Details Row */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                    {c.dueDate && (
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="w-3 h-3 text-[#96771B] dark:text-[#D4AF37]" />
                        Due {formatDateDisplay(c.dueDate)}
                      </span>
                    )}
                    {c.interestRate > 0 && (
                      <span className="font-mono">{c.interestRate}% APR</span>
                    )}
                    {c.contact && (
                      <span className="inline-flex items-center gap-1 truncate">
                        <Phone className="w-3 h-3" />
                        {c.contact}
                      </span>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="pt-3 border-t border-[#EAE4D3] dark:border-[#242424] flex items-center gap-2">
                  <button
                    type="button"
                    disabled={m.remainingBalance <= 0}
                    onClick={() => openTxModal(c.id, 'repayment')}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#D4AF37] text-black hover:bg-[#C19F33] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>{m.remainingBalance <= 0 ? 'Settled' : 'Pay Debt'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openTxModal(c.id, 'borrowing')}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-[#111111] dark:text-neutral-300 hover:bg-[#FFF8E1] dark:hover:bg-[#161616] text-xs font-medium transition-colors cursor-pointer"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    <span>Add Debt</span>
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Creditor Repayment & Borrowing Ledger */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#111111] dark:text-white">
            Repayment & Borrowing Ledger
          </h2>
          {finance.creditors.length > 0 && (
            <select
              value={historyCreditorFilter}
              onChange={(e) => setHistoryCreditorFilter(e.target.value)}
              aria-label="Filter history by creditor"
              className="rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#EAE4D3] dark:border-[#242424] px-3 py-1.5 text-xs text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37] self-start sm:self-auto"
            >
              <option value="ALL">All Creditors</option>
              {finance.creditors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {sortedHistory.length === 0 ? (
          <p className="py-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
            No repayments or additional borrowings recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EAE4D3] dark:border-[#D4AF37]/25 bg-[#FFF8E1]/70 dark:bg-[#17140A] text-xs text-[#96771B] dark:text-[#D4AF37]">
                  <th className="py-2.5 pl-3 pr-4 font-semibold rounded-l-lg">ID</th>
                  <th className="py-2.5 pr-4 font-semibold">Date</th>
                  <th className="py-2.5 pr-4 font-semibold">Creditor</th>
                  <th className="py-2.5 pr-4 font-semibold">Type</th>
                  <th className="py-2.5 pr-4 font-semibold">Method</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Amount</th>
                  <th className="py-2.5 pr-3 text-right font-semibold rounded-r-lg">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2ECDC] dark:divide-[#1A1A1A] text-sm">
                {sortedHistory.map((tx) => {
                  const creditor = creditorMap.get(tx.creditorId);
                  const isRepayment = tx.type === 'repayment';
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
                      <td className="py-3 pr-4 font-medium text-[#111111] dark:text-white">
                        <span>{creditor?.name || 'Creditor'}</span>
                        {tx.linkedExpenseId && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-[#FFF4C3] dark:bg-[#D4AF37]/15 text-[#96771B] dark:text-[#D4AF37] border border-[#D4AF37]/25">
                            In Expenses
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-xs text-neutral-600 dark:text-neutral-300">
                        {isRepayment ? 'Repayment' : 'Added Debt'}
                      </td>
                      <td className="py-3 pr-4 text-xs text-neutral-500">
                        {tx.paymentMethod}
                      </td>
                      <td
                        className={`py-3 pr-4 text-right font-mono tabular-nums whitespace-nowrap ${
                          isRepayment
                            ? 'text-[#96771B] dark:text-[#D4AF37] font-semibold'
                            : 'text-[#111111] dark:text-white font-medium'
                        }`}
                      >
                        {isRepayment ? '-' : '+'}
                        {formatCurrency(tx.amount, preferences.currency)}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            confirmAction({
                              title: 'Delete Creditor Transaction',
                              message: `Delete this ${
                                isRepayment ? 'repayment' : 'borrowing'
                              } of ${formatCurrency(
                                tx.amount,
                                preferences.currency
                              )}?${
                                tx.linkedExpenseId
                                  ? ' Its linked expense entry will also be removed.'
                                  : ''
                              }`,
                              confirmLabel: 'Delete',
                              danger: true,
                              onConfirm: async () => {
                                await deleteCreditorTransaction(tx.id);
                                notify('success', 'Creditor transaction deleted.');
                              },
                            })
                          }
                          className="p-1.5 rounded-lg text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer"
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

      {/* Add / Edit Creditor Modal */}
      {creditorModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAE4D3] dark:border-[#242424]">
              <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
                {editingCreditor ? 'Edit Creditor' : 'Add New Creditor'}
              </h2>
              <button
                type="button"
                onClick={() => setCreditorModalOpen(false)}
                className="p-2 rounded-lg text-neutral-500 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCreditor} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Creditor Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={crdName}
                    onChange={(e) => setCrdName(e.target.value)}
                    placeholder="e.g., Bank of Kigali / MoKash"
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Category *
                  </label>
                  <select
                    value={crdCategory}
                    onChange={(e) =>
                      setCrdCategory(e.target.value as CreditorCategory)
                    }
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  >
                    {CREDITOR_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Initial Amount Owed ({preferences.currency}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={crdOriginalAmount}
                    onChange={(e) => setCrdOriginalAmount(e.target.value)}
                    placeholder="500000"
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Interest Rate (% APR)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={crdInterestRate}
                    onChange={(e) => setCrdInterestRate(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={crdDueDate}
                    onChange={(e) => setCrdDueDate(e.target.value)}
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Contact (Phone / Account)
                  </label>
                  <input
                    type="text"
                    value={crdContact}
                    onChange={(e) => setCrdContact(e.target.value)}
                    placeholder="078... or account ref"
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={crdNotes}
                  onChange={(e) => setCrdNotes(e.target.value)}
                  placeholder="Installment terms, collateral, or agreement notes"
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setCreditorModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-sm font-semibold cursor-pointer"
                >
                  {editingCreditor ? 'Save Changes' : 'Add Creditor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Repayment / Additional Borrowing Modal */}
      {txModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAE4D3] dark:border-[#242424]">
              <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
                {txType === 'repayment'
                  ? 'Record Debt Repayment'
                  : 'Add Borrowing to Creditor'}
              </h2>
              <button
                type="button"
                onClick={() => setTxModalOpen(false)}
                className="p-2 rounded-lg text-neutral-500 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveTx} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F5EFE0] dark:bg-black border border-[#EAE4D3] dark:border-[#242424]">
                <button
                  type="button"
                  onClick={() => {
                    setTxType('repayment');
                    setRecordAsExpense(true);
                  }}
                  className={`py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                    txType === 'repayment'
                      ? 'bg-[#D4AF37] text-black font-semibold'
                      : 'text-neutral-600 dark:text-neutral-400 font-medium'
                  }`}
                >
                  Repayment (-)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTxType('borrowing');
                    setRecordAsExpense(false);
                  }}
                  className={`py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                    txType === 'borrowing'
                      ? 'bg-black dark:bg-white text-white dark:text-black font-semibold'
                      : 'text-neutral-600 dark:text-neutral-400 font-medium'
                  }`}
                >
                  Add Debt (+)
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Creditor *
                </label>
                <select
                  value={txCreditorId}
                  onChange={(e) => setTxCreditorId(e.target.value)}
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                >
                  {finance.creditors.map((c) => {
                    const m = metricsMap.get(c.id);
                    return (
                      <option key={c.id} value={c.id}>
                        {c.name} (Owed:{' '}
                        {formatCurrency(
                          m?.remainingBalance ?? c.originalAmount,
                          preferences.currency
                        )}
                        )
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                      Amount ({preferences.currency}) *
                    </label>
                    {txType === 'repayment' &&
                      selectedTxCreditorMetrics &&
                      selectedTxCreditorMetrics.remainingBalance > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setTxAmount(
                              String(selectedTxCreditorMetrics.remainingBalance)
                            )
                          }
                          className="text-[11px] font-semibold text-[#96771B] dark:text-[#D4AF37] hover:underline cursor-pointer"
                        >
                          Pay Full
                        </button>
                      )}
                  </div>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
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
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Payment Method
                </label>
                <select
                  value={txMethod}
                  onChange={(e) => setTxMethod(e.target.value as PaymentMethod)}
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>

              {txType === 'repayment' && (
                <div className="rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-[#FFFDF7] dark:bg-black/60 p-3.5 space-y-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recordAsExpense}
                      onChange={(e) => setRecordAsExpense(e.target.checked)}
                      className="mt-0.5 rounded border-[#D4AF37] text-[#D4AF37] focus:ring-[#D4AF37]"
                    />
                    <span className="text-xs text-[#111111] dark:text-neutral-200 leading-relaxed">
                      <strong>Also log as a Monthly Expense</strong> so your remaining balance & budgets reflect this payment.
                    </span>
                  </label>
                  {recordAsExpense && (
                    <div>
                      <label className="block text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-1">
                        Expense Category
                      </label>
                      <select
                        value={expenseCategory}
                        onChange={(e) => setExpenseCategory(e.target.value)}
                        className="w-full rounded-lg bg-white dark:bg-[#0B0B0B] border border-[#E5DEC9] dark:border-[#242424] px-3 py-1.5 text-xs text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                      >
                        {availableExpenseCategories.map((catName) => (
                          <option key={catName} value={catName}>
                            {catName}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={txNotes}
                  onChange={(e) => setTxNotes(e.target.value)}
                  placeholder="Optional reference or receipt number"
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setTxModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-sm font-semibold cursor-pointer"
                >
                  {txType === 'repayment'
                    ? 'Confirm Repayment'
                    : 'Confirm Addition'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
