import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Edit2,
  PiggyBank,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { SavingsGrowthChart } from '../components/charts/SavingsGrowthChart';
import {
  SavingsSplitChart,
  type SavingsSplitSlice,
} from '../components/charts/SavingsSplitChart';
import {
  PAYMENT_METHODS,
  UNIFIED_SAVINGS_BUCKETS,
} from '../database/schema';
import { useApp } from '../hooks/useAppContext';
import {
  buildMonthlySeries,
  calculateSavingsGoalMetrics,
} from '../services/calculations';
import { exportMonthlySavingsCsv } from '../services/exportService';
import {
  addSavingsTransaction,
  addSplitSavingsContribution,
  deleteSavingsTransaction,
  updateSavingsGoal,
  updateSavingsTransaction,
} from '../services/transactionService';
import type {
  PaymentMethod,
  SavingsGoal,
  SavingsTransaction,
} from '../types/finance';
import {
  formatCurrency,
  formatDateDisplay,
  formatMonthLabel,
  getDateRangeFromPreset,
  getTodayDateString,
} from '../utils/formatters';

const SPLIT_RATIOS_STORAGE_KEY = 'amafaranga_savings_split_ratios_v1';

type SplitRatios = Record<string, number>;

function loadSavedSplitRatios(): SplitRatios {
  const defaults: SplitRatios = Object.fromEntries(
    UNIFIED_SAVINGS_BUCKETS.map((b) => [b.id, b.defaultSplitPct])
  );
  try {
    const raw = localStorage.getItem(SPLIT_RATIOS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const merged: SplitRatios = { ...defaults };
    for (const bucket of UNIFIED_SAVINGS_BUCKETS) {
      const val = Number(parsed[bucket.id]);
      if (Number.isFinite(val) && val >= 0 && val <= 100) {
        merged[bucket.id] = val;
      }
    }
    const sum = Object.values(merged).reduce((a, b) => a + b, 0);
    return Math.abs(sum - 100) < 0.01 ? merged : defaults;
  } catch {
    return defaults;
  }
}

export const Savings: React.FC = () => {
  const { finance, preferences, notify, confirmAction, setRoute } = useApp();
  const isDark = preferences.theme === 'dark';

  // Edit split settings modal
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [goalTarget, setGoalTarget] = useState('');
  const [goalPlanned, setGoalPlanned] = useState('');
  const [goalType, setGoalType] = useState<'fixed' | 'flexible'>('fixed');
  const [goalNotes, setGoalNotes] = useState('');

  // Unified transaction modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<SavingsTransaction | null>(null);
  const [depositMode, setDepositMode] = useState<'auto_split' | 'single'>(
    'single'
  );
  const [splitRatios, setSplitRatios] = useState<SplitRatios>(() =>
    loadSavedSplitRatios()
  );
  const [txGoalId, setTxGoalId] = useState<string>(
    UNIFIED_SAVINGS_BUCKETS[0].id
  );
  const [txType, setTxType] = useState<'contribution' | 'withdrawal'>(
    'contribution'
  );
  const [txAmount, setTxAmount] = useState('');
  const [txDate, setTxDate] = useState(getTodayDateString());
  const [txMethod, setTxMethod] = useState<PaymentMethod>('MTN MoMo');
  const [txNotes, setTxNotes] = useState('');
  const [savingTx, setSavingTx] = useState(false);

  // History filter
  const [historyFilter, setHistoryFilter] = useState<string>('ALL');

  useEffect(() => {
    try {
      localStorage.setItem(
        SPLIT_RATIOS_STORAGE_KEY,
        JSON.stringify(splitRatios)
      );
    } catch {
      // Ignore storage failures
    }
  }, [splitRatios]);

  const orderedGoals = useMemo(() => {
    const order = new Map<string, number>(
      UNIFIED_SAVINGS_BUCKETS.map((b, i) => [b.id, i])
    );
    return finance.savingsGoals
      .slice()
      .sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
  }, [finance.savingsGoals]);

  const metrics = useMemo(
    () =>
      calculateSavingsGoalMetrics(orderedGoals, finance.savingsTransactions),
    [orderedGoals, finance.savingsTransactions]
  );

  const totalSavingsBalance = metrics.reduce(
    (sum, m) => sum + m.currentBalance,
    0
  );
  const totalTarget = metrics.reduce((sum, m) => sum + m.goal.targetAmount, 0);
  const totalPlannedMonthly = metrics.reduce(
    (sum, m) => sum + m.goal.plannedMonthlyContribution,
    0
  );
  const unifiedCompletionPct =
    totalTarget > 0 ? Math.min(100, (totalSavingsBalance / totalTarget) * 100) : 0;

  // Real-time net total savings for the currently selected month (synced straight into Year Planner)
  const monthlySavingsSummary = useMemo(() => {
    const mk = preferences.selectedMonth;
    const byGoal = new Map<string, number>();
    let total = 0;
    let txCount = 0;
    for (const tx of finance.savingsTransactions) {
      if (!tx.date.startsWith(`${mk}-`)) continue;
      const delta = tx.type === 'contribution' ? tx.amount : -tx.amount;
      byGoal.set(tx.goalId, (byGoal.get(tx.goalId) ?? 0) + delta);
      total += delta;
      txCount += 1;
    }
    return { mk, total, byGoal, txCount };
  }, [finance.savingsTransactions, preferences.selectedMonth]);

  const splitSlices: SavingsSplitSlice[] = useMemo(
    () =>
      metrics.map((m) => ({
        id: m.goal.id,
        name: m.goal.name,
        value: m.currentBalance,
        target: m.goal.targetAmount,
      })),
    [metrics]
  );

  const growthRange = useMemo(
    () =>
      getDateRangeFromPreset(
        'last_6_months',
        preferences.selectedMonth,
        preferences.customStartDate,
        preferences.customEndDate
      ),
    [
      preferences.selectedMonth,
      preferences.customStartDate,
      preferences.customEndDate,
    ]
  );

  const growthSeries = useMemo(
    () =>
      buildMonthlySeries({
        start: growthRange.start,
        end: growthRange.end,
        incomeTransactions: finance.incomeTransactions,
        expenseTransactions: finance.expenseTransactions,
        savingsTransactions: finance.savingsTransactions,
      }),
    [growthRange, finance]
  );

  const sortedHistory = useMemo(
    () =>
      finance.savingsTransactions
        .filter((tx) =>
          historyFilter === 'ALL' ? true : tx.goalId === historyFilter
        )
        .slice()
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) ||
            (b.createdAt || '').localeCompare(a.createdAt || '')
        ),
    [finance.savingsTransactions, historyFilter]
  );

  const goalMap = useMemo(
    () => new Map(orderedGoals.map((g) => [g.id, g.name])),
    [orderedGoals]
  );

  const openGoalModal = (goal: SavingsGoal) => {
    setEditingGoal(goal);
    setGoalTarget(String(goal.targetAmount || ''));
    setGoalPlanned(String(goal.plannedMonthlyContribution || ''));
    setGoalType(goal.contributionType);
    setGoalNotes(goal.notes || '');
    setGoalModalOpen(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGoal) return;
    const target = Number(goalTarget || 0);
    const planned = Number(goalPlanned || 0);
    if (!Number.isFinite(target) || !Number.isFinite(planned) || target < 0 || planned < 0) {
      notify('error', 'Target and planned amounts must be non-negative numbers.');
      return;
    }
    try {
      await updateSavingsGoal(editingGoal.id, {
        targetAmount: target,
        plannedMonthlyContribution: planned,
        contributionType: goalType,
        notes: goalNotes,
      });
      notify('success', `${editingGoal.name} split updated.`);
      setGoalModalOpen(false);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to update savings split.'
      );
    }
  };

  const openTxModal = (
    goalId?: string,
    type: 'contribution' | 'withdrawal' = 'contribution',
    tx?: SavingsTransaction
  ) => {
    if (tx) {
      setEditingTx(tx);
      setDepositMode('single');
      setTxGoalId(tx.goalId);
      setTxType(tx.type);
      setTxAmount(String(tx.amount));
      setTxDate(tx.date);
      setTxMethod(tx.paymentMethod);
      setTxNotes(tx.notes || '');
    } else {
      const today = getTodayDateString();
      const defaultDate = today.startsWith(`${preferences.selectedMonth}-`)
        ? today
        : `${preferences.selectedMonth}-01`;
      const resolvedGoalId =
        goalId && orderedGoals.some((g) => g.id === goalId)
          ? goalId
          : orderedGoals[0]?.id || UNIFIED_SAVINGS_BUCKETS[0].id;
      setEditingTx(null);
      setDepositMode('single');
      setTxGoalId(resolvedGoalId);
      setTxType(type);
      setTxAmount('');
      setTxDate(defaultDate);
      setTxMethod('MTN MoMo');
      setTxNotes('');
    }
    setTxModalOpen(true);
  };

  const splitRatioTotal = UNIFIED_SAVINGS_BUCKETS.reduce(
    (sum, b) => sum + (Number(splitRatios[b.id]) || 0),
    0
  );

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingTx) return;
    const numeric = Number(txAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      notify('error', 'Enter a valid positive amount.');
      return;
    }

    setSavingTx(true);
    try {
      if (editingTx) {
        await updateSavingsTransaction(editingTx.id, {
          goalId: txGoalId,
          type: txType,
          amount: numeric,
          date: txDate,
          paymentMethod: txMethod,
          notes: txNotes,
        });
        notify('success', 'Savings transaction updated — Year Planner synced.');
      } else if (txType === 'contribution' && depositMode === 'auto_split') {
        if (Math.abs(splitRatioTotal - 100) > 0.01) {
          notify('error', 'Split percentages across the three buckets must equal 100%.');
          return;
        }
        await addSplitSavingsContribution({
          totalAmount: numeric,
          splits: UNIFIED_SAVINGS_BUCKETS.map((b) => ({
            goalId: b.id,
            percentage: Number(splitRatios[b.id]) || 0,
          })),
          date: txDate,
          paymentMethod: txMethod,
          notes: txNotes,
        });
        notify(
          'success',
          `${formatCurrency(numeric, preferences.currency)} split across Personal, Emergency Fund, and Entertainment — Year Planner updated.`
        );
      } else {
        const resolvedId =
          txGoalId || orderedGoals[0]?.id || UNIFIED_SAVINGS_BUCKETS[0].id;
        if (!resolvedId) {
          notify('error', 'Select which split to update.');
          return;
        }
        await addSavingsTransaction({
          goalId: resolvedId,
          type: txType,
          amount: numeric,
          date: txDate,
          paymentMethod: txMethod,
          notes: txNotes,
        });
        const splitName = goalMap.get(resolvedId) || 'Personal';
        notify(
          'success',
          txType === 'contribution'
            ? `Saved ${formatCurrency(numeric, preferences.currency)} to ${splitName} — Year Planner updated.`
            : `Withdrew ${formatCurrency(numeric, preferences.currency)} from ${splitName} — Year Planner updated.`
        );
      }
      setTxModalOpen(false);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to save savings transaction.'
      );
    } finally {
      setSavingTx(false);
    }
  };

  const splitPalette = isDark
    ? ['#D4AF37', '#FFFFFF', '#E8C966']
    : ['#D4AF37', '#111111', '#96771B'];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <span className="text-[#111111] dark:text-white">Unified </span>
            <span className="text-[#D4AF37]">Savings</span>
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-0.5">
            One unified savings pool split into three allocations: Personal, Emergency Fund, and Entertainment.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              const count = exportMonthlySavingsCsv(
                preferences.selectedMonth,
                finance.savingsTransactions,
                orderedGoals,
                preferences.currency
              );
              notify(
                'success',
                `Exported ${count} savings record${count === 1 ? '' : 's'} for ${formatMonthLabel(
                  preferences.selectedMonth
                )}.`
              );
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] text-xs md:text-sm font-medium cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => openTxModal(orderedGoals[0]?.id, 'withdrawal')}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0B0B0B] text-[#111111] dark:text-white hover:border-[#D4AF37] hover:bg-[#FFF8E1] dark:hover:bg-[#161616] text-xs md:text-sm font-medium cursor-pointer transition-colors"
          >
            <ArrowDownLeft className="w-4 h-4 text-[#96771B] dark:text-[#D4AF37]" />
            <span>Withdraw</span>
          </button>
          <button
            type="button"
            onClick={() => openTxModal(undefined, 'contribution')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs md:text-sm font-semibold cursor-pointer transition-colors"
          >
            <PiggyBank className="w-4 h-4" />
            <span>Deposit to Savings</span>
          </button>
        </div>
      </div>

      {/* Unified Single Savings Hero Summary */}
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
              Total Unified Savings Balance
            </p>
            <p className="text-3xl sm:text-4xl font-bold font-mono tabular-nums tracking-tight text-white">
              {formatCurrency(totalSavingsBalance, preferences.currency)}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-300">
              <span>
                Target:{' '}
                <strong className="font-mono tabular-nums text-white">
                  {totalTarget > 0
                    ? formatCurrency(totalTarget, preferences.currency)
                    : 'Not set'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Monthly Plan:{' '}
                <strong className="font-mono tabular-nums text-[#D4AF37]">
                  {formatCurrency(totalPlannedMonthly, preferences.currency)}
                </strong>
              </span>
            </div>
            <div className="pt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
              <span className="text-neutral-300">
                {formatMonthLabel(monthlySavingsSummary.mk)} total:{' '}
                <strong className="font-mono tabular-nums text-[#F3D675]">
                  {monthlySavingsSummary.total > 0 ? '+' : ''}
                  {formatCurrency(monthlySavingsSummary.total, preferences.currency)}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setRoute('year-planner')}
                className="text-[11px] font-semibold text-[#D4AF37] hover:underline cursor-pointer"
              >
                Synced live to Year Planner →
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between text-xs text-neutral-300">
              <span>Three-Way Split Allocation</span>
              <span className="font-mono tabular-nums text-[#D4AF37] font-semibold">
                {totalTarget > 0
                  ? `${unifiedCompletionPct.toFixed(1)}% of unified target`
                  : 'Personal · Emergency Fund · Entertainment'}
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-white/15 overflow-hidden flex">
              {metrics.map((m, idx) => {
                const share =
                  totalSavingsBalance > 0
                    ? (m.currentBalance / totalSavingsBalance) * 100
                    : 0;
                const colors = ['#D4AF37', '#FFFFFF', '#96771B'];
                return (
                  <motion.div
                    key={m.goal.id}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{
                      duration: 0.75,
                      delay: idx * 0.1,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    style={{
                      width: `${share}%`,
                      backgroundColor: colors[idx % colors.length],
                    }}
                    className="h-full origin-left"
                    title={`${m.goal.name}: ${share.toFixed(1)}%`}
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-neutral-300">
              {metrics.map((m, idx) => {
                const share =
                  totalSavingsBalance > 0
                    ? (m.currentBalance / totalSavingsBalance) * 100
                    : 0;
                const colors = ['#D4AF37', '#FFFFFF', '#96771B'];
                return (
                  <span
                    key={m.goal.id}
                    className="inline-flex items-center gap-1.5 font-mono tabular-nums"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: colors[idx % colors.length] }}
                    />
                    <span className="font-sans text-neutral-200">
                      {m.goal.name}:
                    </span>
                    <span className="text-white font-semibold">
                      {share.toFixed(0)}%
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </motion.section>

      {/* Animated Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
          <h2 className="text-sm font-semibold text-[#111111] dark:text-white mb-4">
            Savings Split Breakdown
          </h2>
          <SavingsSplitChart
            slices={splitSlices}
            currency={preferences.currency}
            isDark={isDark}
          />
        </section>

        <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-6">
          <h2 className="text-sm font-semibold text-[#111111] dark:text-white mb-4">
            Savings Growth Over Time
          </h2>
          <SavingsGrowthChart
            data={growthSeries}
            currency={preferences.currency}
            isDark={isDark}
          />
        </section>
      </div>

      {/* The 3 Splits Inside Unified Savings */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {metrics.map((m, idx) => {
          const g = m.goal;
          const sharePct =
            totalSavingsBalance > 0
              ? (m.currentBalance / totalSavingsBalance) * 100
              : 0;
          const accentColor = splitPalette[idx % splitPalette.length];

          return (
            <motion.div
              key={g.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.35,
                delay: 0.06 + idx * 0.06,
                ease: [0.16, 1, 0.3, 1],
              }}
              whileHover={{ y: -2 }}
              className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-5 flex flex-col justify-between gap-4 transition-shadow hover:shadow-md"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0 border border-[#EAE4D3] dark:border-[#242424]"
                        style={{ backgroundColor: accentColor }}
                      />
                      <h3 className="text-base font-semibold text-[#111111] dark:text-white">
                        {g.name}
                      </h3>
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      {sharePct.toFixed(1)}% of unified savings
                      {g.plannedMonthlyContribution > 0
                        ? ` · Plan: ${formatCurrency(
                            g.plannedMonthlyContribution,
                            preferences.currency
                          )}/mo`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openGoalModal(g)}
                    className="p-1.5 rounded-lg text-neutral-500 hover:text-[#96771B] dark:hover:text-[#D4AF37] cursor-pointer"
                    aria-label={`Configure ${g.name} target`}
                    title={`Configure ${g.name} target`}
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                </div>

                <div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Allocated Balance
                  </p>
                  <p className="text-xl font-bold font-mono tabular-nums text-[#111111] dark:text-white">
                    {formatCurrency(m.currentBalance, preferences.currency)}
                  </p>
                  <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[#96771B] dark:text-[#D4AF37]">
                    {formatMonthLabel(monthlySavingsSummary.mk)}:{' '}
                    {(monthlySavingsSummary.byGoal.get(g.id) ?? 0) > 0 ? '+' : ''}
                    {formatCurrency(
                      monthlySavingsSummary.byGoal.get(g.id) ?? 0,
                      preferences.currency
                    )}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
                    <span>
                      Target:{' '}
                      <span className="font-mono tabular-nums text-[#111111] dark:text-white">
                        {g.targetAmount > 0
                          ? formatCurrency(g.targetAmount, preferences.currency)
                          : 'No target'}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#96771B] dark:text-[#D4AF37]">
                      {g.targetAmount > 0 ? `${m.completionPct.toFixed(1)}%` : '—'}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#F5EFE0] dark:bg-[#1A1A1A] overflow-hidden">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{
                        scaleX: g.targetAmount > 0 ? m.completionPct / 100 : 0,
                      }}
                      transition={{
                        duration: 0.8,
                        delay: 0.1 + idx * 0.08,
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      className="h-full w-full origin-left rounded-full bg-[#D4AF37]"
                    />
                  </div>
                  {m.estimatedMonthsToTarget !== null && (
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {m.estimatedMonthsToTarget === 0
                        ? 'Target reached'
                        : `Est. ${m.estimatedMonthsToTarget} month${
                            m.estimatedMonthsToTarget === 1 ? '' : 's'
                          } to reach target`}
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-[#EAE4D3] dark:border-[#242424] flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openTxModal(g.id, 'contribution')}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#D4AF37] text-black hover:bg-[#C19F33] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>Deposit</span>
                </button>
                <button
                  type="button"
                  onClick={() => openTxModal(g.id, 'withdrawal')}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-[#111111] dark:text-neutral-300 hover:bg-[#FFF8E1] dark:hover:bg-[#161616] text-xs font-medium transition-colors cursor-pointer"
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  <span>Withdraw</span>
                </button>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Savings History */}
      <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#111111] dark:text-white">
            Savings History
          </h2>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#F5EFE0] dark:bg-black border border-[#EAE4D3] dark:border-[#242424] self-start">
            <button
              type="button"
              onClick={() => setHistoryFilter('ALL')}
              className={`px-3 py-1 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap ${
                historyFilter === 'ALL'
                  ? 'bg-[#D4AF37] text-black font-semibold'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white font-medium'
              }`}
            >
              All Splits
            </button>
            {orderedGoals.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setHistoryFilter(g.id)}
                className={`px-3 py-1 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap ${
                  historyFilter === g.id
                    ? 'bg-[#D4AF37] text-black font-semibold'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white font-medium'
                }`}
              >
                {g.name}
              </button>
            ))}
          </div>
        </div>

        {sortedHistory.length === 0 ? (
          <p className="py-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
            No savings contributions or withdrawals recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EAE4D3] dark:border-[#D4AF37]/25 bg-[#FFF8E1]/70 dark:bg-[#17140A] text-xs text-[#96771B] dark:text-[#D4AF37]">
                  <th className="py-2.5 pl-3 pr-4 font-semibold rounded-l-lg">ID</th>
                  <th className="py-2.5 pr-4 font-semibold">Date</th>
                  <th className="py-2.5 pr-4 font-semibold">Split</th>
                  <th className="py-2.5 pr-4 font-semibold">Type</th>
                  <th className="py-2.5 pr-4 font-semibold">Method</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Amount</th>
                  <th className="py-2.5 pr-3 text-right font-semibold rounded-r-lg">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2ECDC] dark:divide-[#1A1A1A] text-sm">
                {sortedHistory.map((tx) => (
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
                      {goalMap.get(tx.goalId) || 'Personal'}
                    </td>
                    <td className="py-3 pr-4 text-xs text-neutral-600 dark:text-neutral-300">
                      {tx.type === 'contribution' ? 'Deposit' : 'Withdrawal'}
                    </td>
                    <td className="py-3 pr-4 text-xs text-neutral-500">
                      {tx.paymentMethod}
                    </td>
                    <td
                      className={`py-3 pr-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                        tx.type === 'contribution'
                          ? 'text-[#96771B] dark:text-[#D4AF37] font-semibold'
                          : 'text-neutral-500 dark:text-neutral-400'
                      }`}
                    >
                      {tx.type === 'contribution' ? '+' : '-'}
                      {formatCurrency(tx.amount, preferences.currency)}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openTxModal(tx.goalId, tx.type, tx)}
                        className="p-1.5 rounded-lg text-neutral-500 hover:text-[#96771B] dark:hover:text-[#D4AF37] cursor-pointer"
                        aria-label="Edit transaction"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          confirmAction({
                            title: 'Delete Savings Transaction',
                            message: `Delete this ${tx.type} of ${formatCurrency(
                              tx.amount,
                              preferences.currency
                            )}?`,
                            confirmLabel: 'Delete',
                            danger: true,
                            onConfirm: async () => {
                              await deleteSavingsTransaction(tx.id);
                              notify('success', 'Savings transaction deleted.');
                            },
                          })
                        }
                        className="p-1.5 rounded-lg text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer ml-1"
                        aria-label="Delete transaction"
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

      {/* Edit Split Target Modal */}
      {goalModalOpen && editingGoal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAE4D3] dark:border-[#242424]">
              <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
                Configure {editingGoal.name} Split
              </h2>
              <button
                type="button"
                onClick={() => setGoalModalOpen(false)}
                className="p-2 rounded-lg text-neutral-500 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveGoal} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Target Amount ({preferences.currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(e.target.value)}
                    placeholder="2000000"
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Planned Monthly ({preferences.currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={goalPlanned}
                    onChange={(e) => setGoalPlanned(e.target.value)}
                    placeholder="150000"
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Contribution Mode
                </label>
                <select
                  value={goalType}
                  onChange={(e) =>
                    setGoalType(e.target.value as 'fixed' | 'flexible')
                  }
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                >
                  <option value="fixed">Fixed monthly plan</option>
                  <option value="flexible">
                    Flexible (based on available money)
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={goalNotes}
                  onChange={(e) => setGoalNotes(e.target.value)}
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setGoalModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-sm font-semibold cursor-pointer"
                >
                  Save Split Settings
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Savings Transaction Modal */}
      {txModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAE4D3] dark:border-[#242424]">
              <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
                {editingTx
                  ? 'Edit Savings Transaction'
                  : txType === 'contribution'
                  ? 'Deposit to Unified Savings'
                  : 'Withdraw from Savings'}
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
              {!editingTx && (
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F5EFE0] dark:bg-black border border-[#EAE4D3] dark:border-[#242424]">
                  <button
                    type="button"
                    onClick={() => {
                      setTxType('contribution');
                    }}
                    className={`py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                      txType === 'contribution'
                        ? 'bg-[#D4AF37] text-black font-semibold'
                        : 'text-neutral-600 dark:text-neutral-400 font-medium'
                    }`}
                  >
                    Deposit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTxType('withdrawal');
                      setDepositMode('single');
                    }}
                    className={`py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                      txType === 'withdrawal'
                        ? 'bg-black dark:bg-white text-white dark:text-black font-semibold'
                        : 'text-neutral-600 dark:text-neutral-400 font-medium'
                    }`}
                  >
                    Withdrawal
                  </button>
                </div>
              )}

              {!editingTx && txType === 'contribution' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400 inline-flex items-center gap-1.5">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-[#96771B] dark:text-[#D4AF37]" />
                      Allocation Mode
                    </span>
                    <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#F5EFE0] dark:bg-black border border-[#EAE4D3] dark:border-[#242424]">
                      <button
                        type="button"
                        onClick={() => setDepositMode('single')}
                        className={`px-2.5 py-1 rounded-md text-[11px] cursor-pointer ${
                          depositMode === 'single'
                            ? 'bg-[#D4AF37] text-black font-semibold'
                            : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        Exact Amount
                      </button>
                      <button
                        type="button"
                        onClick={() => setDepositMode('auto_split')}
                        className={`px-2.5 py-1 rounded-md text-[11px] cursor-pointer ${
                          depositMode === 'auto_split'
                            ? 'bg-[#D4AF37] text-black font-semibold'
                            : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        Split All 3
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {(!editingTx && txType === 'contribution' && depositMode === 'auto_split') ? (
                <div className="rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-[#FFFDF7] dark:bg-black/60 p-3.5 space-y-3">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-[#111111] dark:text-white">
                      Three-Way Split Percentages
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSplitRatios(
                            Object.fromEntries(
                              UNIFIED_SAVINGS_BUCKETS.map((b) => [b.id, b.defaultSplitPct])
                            )
                          )
                        }
                        className="text-[11px] font-medium text-neutral-500 hover:text-[#96771B] dark:hover:text-[#D4AF37] cursor-pointer"
                      >
                        Reset 50/30/20
                      </button>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          Math.abs(splitRatioTotal - 100) < 0.01
                            ? 'text-[#96771B] dark:text-[#D4AF37]'
                            : 'text-red-500'
                        }`}
                      >
                        Total: {splitRatioTotal}%
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {UNIFIED_SAVINGS_BUCKETS.map((bucket) => {
                      const pct = Number(splitRatios[bucket.id]) || 0;
                      const previewAmount =
                        Number(txAmount) > 0
                          ? (Number(txAmount) * pct) / 100
                          : 0;
                      return (
                        <div key={bucket.id} className="space-y-1">
                          <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 truncate">
                            {bucket.name} (%)
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="1"
                            value={
                              splitRatios[bucket.id] === 0
                                ? '0'
                                : String(splitRatios[bucket.id] ?? '')
                            }
                            onChange={(e) => {
                              const raw = e.target.value;
                              const parsed = raw === '' ? 0 : Number(raw);
                              if (!Number.isFinite(parsed)) return;
                              setSplitRatios((prev) => ({
                                ...prev,
                                [bucket.id]: Math.max(0, Math.min(100, parsed)),
                              }));
                            }}
                            className="w-full rounded-lg bg-white dark:bg-[#0B0B0B] border border-[#E5DEC9] dark:border-[#242424] px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                          />
                          <p className="text-[10px] font-mono tabular-nums text-neutral-500 truncate">
                            {formatCurrency(previewAmount, preferences.currency, true)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Savings Split *
                  </label>
                  <select
                    value={txGoalId}
                    onChange={(e) => setTxGoalId(e.target.value)}
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  >
                    {orderedGoals.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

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
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                  {(editingTx || depositMode === 'single') && Number(txAmount) > 0 && (
                    <p className="mt-1 text-[11px] font-mono tabular-nums text-[#96771B] dark:text-[#D4AF37]">
                      Records exactly {formatCurrency(Number(txAmount), preferences.currency)} into{' '}
                      {goalMap.get(txGoalId) || 'Personal'}
                    </p>
                  )}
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
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={txNotes}
                  onChange={(e) => setTxNotes(e.target.value)}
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
                  disabled={savingTx}
                  className="px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] disabled:opacity-50 text-black text-sm font-semibold cursor-pointer"
                >
                  {savingTx
                    ? 'Saving...'
                    : editingTx
                    ? 'Save Changes'
                    : 'Confirm Transaction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
