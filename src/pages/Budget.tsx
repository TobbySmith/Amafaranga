import React, { useEffect, useMemo, useState } from 'react';
import { addMonths, format, parseISO, subMonths } from 'date-fns';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit2,
  Plus,
  Receipt,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../hooks/useAppContext';
import {
  createBudgetCategory,
  deleteBudgetCategory,
  renameBudgetCategory,
  saveMonthlyBudgetBatch,
  setMonthlyCategoryLimit,
} from '../services/budgetService';
import { calculateBudgetUtilization } from '../services/calculations';
import {
  formatCurrency,
  formatMonthLabel,
  getPreviousMonthKey,
} from '../utils/formatters';

const PRESET_COLORS = [
  '#D4AF37',
  '#96771B',
  '#E8C966',
  '#111111',
  '#525252',
  '#B8962E',
];

function parseNonNegNumber(raw: string): number {
  const cleaned = raw.replace(/,/g, '').trim();
  if (cleaned === '') return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

export const Budget: React.FC = () => {
  const {
    finance,
    preferences,
    updatePreferences,
    notify,
    confirmAction,
    setQuickAddExpenseOpen,
  } = useApp();

  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatLimit, setNewCatLimit] = useState('');
  const [newCatColor, setNewCatColor] = useState('#D4AF37');
  const [addingCat, setAddingCat] = useState(false);

  // Live single-card editing
  const [editingLimitId, setEditingLimitId] = useState<string | null>(null);
  const [limitInput, setLimitInput] = useState('');
  const [applyAsDefault, setApplyAsDefault] = useState(true);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameInput, setRenameInput] = useState('');

  // Full Monthly Budget Builder mode
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderTarget, setBuilderTarget] = useState('');
  const [builderDrafts, setBuilderDrafts] = useState<Record<string, string>>({});
  const [builderApplyDefault, setBuilderApplyDefault] = useState(true);
  const [builderApplyYear, setBuilderApplyYear] = useState(false);
  const [savingBuilder, setSavingBuilder] = useState(false);

  const selectedMonth = preferences.selectedMonth;
  const prevMonthKey = useMemo(
    () => getPreviousMonthKey(selectedMonth),
    [selectedMonth]
  );

  const shiftMonth = (delta: number) => {
    const base = parseISO(`${selectedMonth}-01`);
    const next = delta > 0 ? addMonths(base, 1) : subMonths(base, 1);
    updatePreferences({ selectedMonth: format(next, 'yyyy-MM') });
    setEditingLimitId(null);
  };

  // Base stored utilization for selected month
  const baseUtilization = useMemo(
    () =>
      calculateBudgetUtilization({
        monthKey: selectedMonth,
        categories: finance.budgetCategories,
        overrides: finance.monthlyBudgets,
        expenseTransactions: finance.expenseTransactions,
        warningThreshold: preferences.budgetWarningThreshold,
      }),
    [
      selectedMonth,
      finance.budgetCategories,
      finance.monthlyBudgets,
      finance.expenseTransactions,
      preferences.budgetWarningThreshold,
    ]
  );

  // Previous month limits lookup for Copy Previous Month
  const prevMonthLimits = useMemo(() => {
    const map = new Map<string, number>();
    for (const ov of finance.monthlyBudgets) {
      if (ov.monthKey === prevMonthKey) {
        map.set(ov.categoryId, ov.limitAmount);
      }
    }
    return map;
  }, [finance.monthlyBudgets, prevMonthKey]);

  const expectedSalary = useMemo(
    () =>
      finance.salaryConfigs.find((s) => s.monthKey === selectedMonth)
        ?.expectedSalary ?? 0,
    [finance.salaryConfigs, selectedMonth]
  );

  const avgEarnedMonthly = useMemo(() => {
    const yearPrefix = selectedMonth.slice(0, 4) + '-';
    const yearInc = finance.incomeTransactions.filter((i) =>
      i.date.startsWith(yearPrefix)
    );
    const months = new Set(
      yearInc.filter((i) => i.amount > 0).map((i) => i.date.slice(0, 7))
    );
    if (months.size === 0) return 0;
    const total = yearInc.reduce((s, i) => s + i.amount, 0);
    return total / months.size;
  }, [finance.incomeTransactions, selectedMonth]);

  // Seed builder drafts whenever opened or month changes
  useEffect(() => {
    if (!builderOpen) return;
    const initialDrafts: Record<string, string> = {};
    for (const item of baseUtilization) {
      initialDrafts[item.categoryId] = item.limit > 0 ? String(item.limit) : '';
    }
    setBuilderDrafts(initialDrafts);
    const defaultTarget =
      expectedSalary > 0
        ? expectedSalary
        : avgEarnedMonthly > 0
        ? Math.round(avgEarnedMonthly)
        : baseUtilization.reduce((s, i) => s + i.limit, 0);
    setBuilderTarget(defaultTarget > 0 ? String(defaultTarget) : '');
    // Only re-seed when builder opens or month switches
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [builderOpen, selectedMonth]);

  // Live overlay utilization so typing in EITHER the builder OR a card updates ALL KPIs instantly!
  const liveUtilization = useMemo(() => {
    return baseUtilization.map((item) => {
      let liveLimit = item.limit;
      if (builderOpen && builderDrafts[item.categoryId] !== undefined) {
        liveLimit = parseNonNegNumber(builderDrafts[item.categoryId]);
      } else if (!builderOpen && editingLimitId === item.categoryId) {
        liveLimit = parseNonNegNumber(limitInput);
      }
      const remaining = liveLimit - item.spent;
      const utilizationPct = liveLimit > 0 ? (item.spent / liveLimit) * 100 : 0;
      let status: typeof item.status = 'normal';
      if (liveLimit <= 0) {
        status = item.spent > 0 ? 'exceeded' : 'unbudgeted';
      } else if (item.spent > liveLimit) {
        status = 'exceeded';
      } else if (utilizationPct >= preferences.budgetWarningThreshold) {
        status = 'warning';
      }
      return {
        ...item,
        limit: liveLimit,
        remaining,
        utilizationPct,
        status,
      };
    });
  }, [
    baseUtilization,
    builderOpen,
    builderDrafts,
    editingLimitId,
    limitInput,
    preferences.budgetWarningThreshold,
  ]);

  const totals = useMemo(() => {
    const totalBudgeted = liveUtilization.reduce((s, i) => s + i.limit, 0);
    const totalSpent = liveUtilization.reduce((s, i) => s + i.spent, 0);
    const targetRef = builderOpen
      ? parseNonNegNumber(builderTarget) || expectedSalary
      : expectedSalary;
    const exceededCount = liveUtilization.filter(
      (i) => i.limit > 0 && i.status === 'exceeded'
    ).length;
    const warningCount = liveUtilization.filter(
      (i) => i.limit > 0 && i.status === 'warning'
    ).length;
    return {
      totalBudgeted,
      totalSpent,
      totalRemaining: totalBudgeted - totalSpent,
      targetRef,
      unallocated: targetRef - totalBudgeted,
      exceededCount,
      warningCount,
    };
  }, [liveUtilization, builderOpen, builderTarget, expectedSalary]);

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) {
      notify('error', 'Category name is required.');
      return;
    }
    const limit = parseNonNegNumber(newCatLimit);
    setAddingCat(true);
    try {
      const created = await createBudgetCategory({
        name: newCatName,
        monthlyLimit: limit,
        color: newCatColor,
      });
      if (builderOpen) {
        setBuilderDrafts((prev) => ({
          ...prev,
          [created.id]: limit > 0 ? String(limit) : '',
        }));
      }
      setNewCatName('');
      setNewCatLimit('');
      setNewModalOpen(false);
      notify('success', 'Budget category created.');
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to create category.'
      );
    } finally {
      setAddingCat(false);
    }
  };

  const handleSaveLimit = async (categoryId: string) => {
    const val = parseNonNegNumber(limitInput);
    try {
      await setMonthlyCategoryLimit({
        categoryId,
        monthKey: selectedMonth,
        limitAmount: val,
        applyAsDefault,
      });
      setEditingLimitId(null);
      notify('success', 'Budget allocation updated.');
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to update budget.'
      );
    }
  };

  const handleSaveRename = async (categoryId: string) => {
    try {
      await renameBudgetCategory(categoryId, renameInput);
      setRenamingId(null);
      notify('success', 'Category renamed.');
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to rename category.'
      );
    }
  };

  const handleCopyPreviousIntoBuilder = () => {
    const next: Record<string, string> = {};
    let copiedTotal = 0;
    for (const cat of finance.budgetCategories) {
      const amt = prevMonthLimits.has(cat.id)
        ? prevMonthLimits.get(cat.id)!
        : cat.monthlyLimit;
      next[cat.id] = amt > 0 ? String(amt) : '';
      copiedTotal += amt;
    }
    setBuilderDrafts(next);
    if (copiedTotal > 0 && !builderTarget) {
      setBuilderTarget(String(copiedTotal));
    }
    notify('info', `Loaded ${formatMonthLabel(prevMonthKey)} allocations live.`);
  };

  const handleCopyPreviousDirectly = async () => {
    const entries = finance.budgetCategories.map((cat) => ({
      categoryId: cat.id,
      limitAmount: prevMonthLimits.has(cat.id)
        ? prevMonthLimits.get(cat.id)!
        : cat.monthlyLimit,
    }));
    const total = entries.reduce((s, e) => s + e.limitAmount, 0);
    if (total <= 0) {
      notify('info', `No budget found for ${formatMonthLabel(prevMonthKey)}. Use Build Monthly Budget to create one.`);
      return;
    }
    try {
      await saveMonthlyBudgetBatch({
        monthKey: selectedMonth,
        entries,
        applyAsDefault: false,
        applyToRemainingYear: false,
      });
      notify('success', `Copied ${formatMonthLabel(prevMonthKey)} budget to ${formatMonthLabel(selectedMonth)}.`);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Could not copy previous budget.'
      );
    }
  };

  const handleSplitEqually = () => {
    const target = parseNonNegNumber(builderTarget);
    if (target <= 0 || finance.budgetCategories.length === 0) {
      notify('info', 'Enter a positive monthly budget target first.');
      return;
    }
    const perCat = Math.floor(target / finance.budgetCategories.length);
    let rem = target - perCat * finance.budgetCategories.length;
    const next: Record<string, string> = {};
    finance.budgetCategories.forEach((cat, idx) => {
      const val = idx === 0 ? perCat + rem : perCat;
      next[cat.id] = val > 0 ? String(val) : '';
      if (idx === 0) rem = 0;
    });
    setBuilderDrafts(next);
  };

  const handleClearDrafts = () => {
    const next: Record<string, string> = {};
    for (const cat of finance.budgetCategories) {
      next[cat.id] = '';
    }
    setBuilderDrafts(next);
  };

  const handleSaveBuilder = async () => {
    const entries = finance.budgetCategories.map((cat) => ({
      categoryId: cat.id,
      limitAmount: parseNonNegNumber(builderDrafts[cat.id] ?? String(cat.monthlyLimit)),
    }));
    setSavingBuilder(true);
    try {
      await saveMonthlyBudgetBatch({
        monthKey: selectedMonth,
        entries,
        applyAsDefault: builderApplyDefault,
        applyToRemainingYear: builderApplyYear,
      });
      setBuilderOpen(false);
      notify(
        'success',
        builderApplyYear
          ? `Saved budget for ${formatMonthLabel(selectedMonth)} through Dec.`
          : `Monthly budget saved for ${formatMonthLabel(selectedMonth)}.`
      );
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to save monthly budget.'
      );
    } finally {
      setSavingBuilder(false);
    }
  };

  const allocationPct =
    totals.targetRef > 0
      ? Math.min(100, (totals.totalBudgeted / totals.targetRef) * 100)
      : 0;

  return (
    <div className="space-y-7">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <span className="text-[#111111] dark:text-white">Monthly </span>
            <span className="text-[#D4AF37]">Budget</span>
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-0.5">
            {formatMonthLabel(selectedMonth)} · Build and adjust limits with live totals
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Month Switcher */}
          <div className="inline-flex items-center rounded-xl border border-[#EAE4D3] dark:border-[#2A2A2A] bg-white dark:bg-[#0D0B06] px-1 py-0.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-2 rounded-lg text-neutral-600 dark:text-neutral-300 hover:text-[#96771B] dark:hover:text-[#D4AF37] cursor-pointer"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs sm:text-sm font-semibold text-[#111111] dark:text-white whitespace-nowrap">
              {formatMonthLabel(selectedMonth)}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-2 rounded-lg text-neutral-600 dark:text-neutral-300 hover:text-[#96771B] dark:hover:text-[#D4AF37] cursor-pointer"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyPreviousDirectly()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] bg-white dark:bg-[#0D0B06] text-xs font-medium text-[#111111] dark:text-white hover:border-[#D4AF37] cursor-pointer min-h-[38px]"
          >
            <Copy className="w-3.5 h-3.5 text-[#96771B] dark:text-[#D4AF37]" />
            <span>Copy Last Month</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingLimitId(null);
              setBuilderOpen((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer min-h-[38px] transition-colors ${
              builderOpen
                ? 'bg-black text-[#D4AF37] dark:bg-white dark:text-black'
                : 'bg-[#D4AF37] hover:bg-[#C19F33] text-black'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{builderOpen ? 'Close Builder' : 'Build Monthly Budget'}</span>
          </button>

          <button
            type="button"
            onClick={() => setNewModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4AF37]/50 bg-[#FFF8E1]/60 dark:bg-[#17140A] text-[#111111] dark:text-[#F3D675] text-xs font-semibold hover:bg-[#FFF4C3] dark:hover:bg-[#221D0E] cursor-pointer min-h-[38px]"
          >
            <Plus className="w-4 h-4" />
            <span>New Category</span>
          </button>
        </div>
      </div>

      {/* Live Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-black dark:bg-[#0D0B06] border border-[#D4AF37]/45 p-5 text-white">
          <p className="text-xs font-medium text-[#D4AF37]">
            {builderOpen ? 'Allocated (Live Preview)' : 'Allocated'}
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-white">
            {formatCurrency(totals.totalBudgeted, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-300 font-mono tabular-nums">
            {totals.targetRef > 0
              ? totals.unallocated >= 0
                ? `Unallocated: ${formatCurrency(totals.unallocated, preferences.currency)}`
                : `Over target by ${formatCurrency(Math.abs(totals.unallocated), preferences.currency)}`
              : 'Set a target in Build Monthly Budget'}
          </p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[#F3D675]">
            Annual plan: {formatCurrency(totals.totalBudgeted * 12, preferences.currency)}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Spent
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#111111] dark:text-white">
            {formatCurrency(totals.totalSpent, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500 font-mono tabular-nums">
            {totals.totalBudgeted > 0
              ? `${((totals.totalSpent / totals.totalBudgeted) * 100).toFixed(1)}% utilized`
              : 'No limits set'}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Remaining
          </p>
          <p
            className={`mt-1.5 text-xl font-bold font-mono tabular-nums ${
              totals.totalRemaining >= 0
                ? 'text-[#96771B] dark:text-[#D4AF37]'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            {formatCurrency(totals.totalRemaining, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500">Across all limits</p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 border-t-2 border-t-[#D4AF37] p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Status
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#111111] dark:text-white">
            {totals.exceededCount} Over · {totals.warningCount} Near
          </p>
          <p className="mt-1 text-[11px] text-neutral-500">
            Alert at {preferences.budgetWarningThreshold}%
          </p>
        </div>
      </div>

      {/* Real-Time Monthly Budget Builder Panel */}
      {builderOpen && (
        <section className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#D4AF37]/50 p-5 space-y-5">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-[#EAE4D3] dark:border-[#242424]">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[#111111] dark:text-white">
                Build {formatMonthLabel(selectedMonth)} Budget
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Every edit updates all totals and category cards instantaneously — click Save Budget when ready.
              </p>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-1">
                  Monthly Target / Income ({preferences.currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={builderTarget}
                  onChange={(e) => setBuilderTarget(e.target.value)}
                  placeholder="e.g. 800000"
                  className="w-44 rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3 py-2 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>

              <button
                type="button"
                onClick={handleCopyPreviousIntoBuilder}
                className="px-3 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-xs font-medium text-[#111111] dark:text-white hover:border-[#D4AF37] cursor-pointer"
              >
                Use {formatMonthLabel(prevMonthKey).split(' ')[0]}
              </button>
              <button
                type="button"
                onClick={handleSplitEqually}
                className="px-3 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-xs font-medium text-[#111111] dark:text-white hover:border-[#D4AF37] cursor-pointer"
              >
                Split Equally
              </button>
              <button
                type="button"
                onClick={handleClearDrafts}
                className="px-3 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-xs font-medium text-neutral-500 hover:text-[#111111] dark:hover:text-white cursor-pointer"
              >
                Clear All
              </button>
            </div>
          </div>

          {/* Live Allocation Bar */}
          {totals.targetRef > 0 && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <span className="text-neutral-600 dark:text-neutral-300">
                  Allocated: <strong className="text-[#111111] dark:text-white">{formatCurrency(totals.totalBudgeted, preferences.currency)}</strong> / {formatCurrency(totals.targetRef, preferences.currency)}
                </span>
                <span
                  className={
                    totals.unallocated >= 0
                      ? 'text-[#96771B] dark:text-[#D4AF37] font-semibold'
                      : 'text-black dark:text-white font-semibold'
                  }
                >
                  {totals.unallocated >= 0
                    ? `${formatCurrency(totals.unallocated, preferences.currency)} left to assign`
                    : `${formatCurrency(Math.abs(totals.unallocated), preferences.currency)} over target`}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[#F5EFE0] dark:bg-[#1A1A1A] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${
                    totals.unallocated < 0 ? 'bg-black dark:bg-white' : 'bg-[#D4AF37]'
                  }`}
                  style={{ width: `${allocationPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Editable Category Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#EAE4D3] dark:border-[#D4AF37]/25 bg-[#FFF8E1]/70 dark:bg-[#17140A] text-xs text-[#96771B] dark:text-[#D4AF37]">
                  <th className="py-2.5 pl-3 pr-4 font-semibold rounded-l-lg">Category</th>
                  <th className="py-2.5 pr-4 font-semibold w-44">Monthly Limit ({preferences.currency})</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Share</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Spent</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Remaining</th>
                  <th className="py-2.5 pr-3 text-right font-semibold rounded-r-lg">Annual (×12)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2ECDC] dark:divide-[#1A1A1A]">
                {liveUtilization.map((item) => {
                  const sharePct =
                    totals.totalBudgeted > 0
                      ? (item.limit / totals.totalBudgeted) * 100
                      : 0;
                  return (
                    <tr key={item.categoryId} className="hover:bg-[#FFFBF0]/50 dark:hover:bg-white/[0.02]">
                      <td className="py-2.5 pl-3 pr-4 font-medium text-[#111111] dark:text-white whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: item.color || '#D4AF37' }}
                          />
                          {item.name}
                        </span>
                      </td>
                      <td className="py-2 pr-4">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={builderDrafts[item.categoryId] ?? ''}
                          onChange={(e) =>
                            setBuilderDrafts((prev) => ({
                              ...prev,
                              [item.categoryId]: e.target.value,
                            }))
                          }
                          placeholder="0"
                          aria-label={`${item.name} monthly limit`}
                          className="w-full rounded-lg bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-2.5 py-1.5 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                        />
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs text-neutral-500">
                        {sharePct.toFixed(0)}%
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs text-neutral-600 dark:text-neutral-300">
                        {formatCurrency(item.spent, preferences.currency)}
                      </td>
                      <td
                        className={`py-2.5 pr-4 text-right font-mono tabular-nums text-xs font-medium ${
                          item.remaining >= 0
                            ? 'text-[#96771B] dark:text-[#D4AF37]'
                            : 'text-black dark:text-white font-semibold'
                        }`}
                      >
                        {formatCurrency(item.remaining, preferences.currency)}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-xs text-neutral-500">
                        {formatCurrency(item.limit * 12, preferences.currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Save Options */}
          <div className="pt-3 border-t border-[#EAE4D3] dark:border-[#242424] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-600 dark:text-neutral-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={builderApplyDefault}
                  onChange={(e) => setBuilderApplyDefault(e.target.checked)}
                  className="rounded border-[#E5DEC9] accent-[#D4AF37]"
                />
                <span>Save as default for future months</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={builderApplyYear}
                  onChange={(e) => setBuilderApplyYear(e.target.checked)}
                  className="rounded border-[#E5DEC9] accent-[#D4AF37]"
                />
                <span>Apply to remaining months of {selectedMonth.slice(0, 4)}</span>
              </label>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setBuilderOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingBuilder}
                onClick={() => void handleSaveBuilder()}
                className="px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingBuilder ? 'Saving...' : `Save ${formatMonthLabel(selectedMonth)} Budget`}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Clean Categories Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {liveUtilization.map((item) => {
          const isEditingLimit = !builderOpen && editingLimitId === item.categoryId;
          const isRenaming = renamingId === item.categoryId;
          const clampedPct = Math.min(100, item.utilizationPct);

          const progressColor =
            item.status === 'exceeded'
              ? 'bg-black dark:bg-white'
              : item.status === 'warning'
              ? 'bg-[#96771B] dark:bg-[#E8C966]'
              : 'bg-[#D4AF37]';

          return (
            <div
              key={item.categoryId}
              className="rounded-2xl bg-white dark:bg-[#0D0B06] border border-[#EAE4D3] dark:border-[#D4AF37]/25 p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.color || '#D4AF37' }}
                  />
                  {isRenaming ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={renameInput}
                        onChange={(e) => setRenameInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleSaveRename(item.categoryId);
                          if (e.key === 'Escape') setRenamingId(null);
                        }}
                        className="rounded-lg bg-[#FFFDF7] dark:bg-black border border-[#D4AF37] px-2.5 py-1 text-sm text-[#111111] dark:text-white focus:outline-none w-36"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveRename(item.categoryId)}
                        className="p-1 text-[#96771B] dark:text-[#D4AF37] cursor-pointer"
                        aria-label="Confirm rename"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        className="p-1 text-neutral-400 cursor-pointer"
                        aria-label="Cancel rename"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <h3 className="text-[15px] font-semibold text-[#111111] dark:text-white truncate">
                      {item.name}
                    </h3>
                  )}
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingId(item.categoryId);
                      setRenameInput(item.name);
                    }}
                    className="p-1.5 rounded-lg text-neutral-400 hover:text-[#96771B] dark:hover:text-[#D4AF37] cursor-pointer"
                    aria-label={`Rename ${item.name}`}
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      confirmAction({
                        title: 'Delete Category',
                        message: `Delete "${item.name}"? Existing expenses stay in your history.`,
                        confirmLabel: 'Delete',
                        danger: true,
                        onConfirm: async () => {
                          await deleteBudgetCategory(item.categoryId);
                          notify('success', `Deleted "${item.name}".`);
                        },
                      })
                    }
                    className="p-1.5 rounded-lg text-neutral-400 hover:text-black dark:hover:text-white cursor-pointer"
                    aria-label={`Delete ${item.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-mono tabular-nums font-semibold text-[#111111] dark:text-white">
                    {formatCurrency(item.spent, preferences.currency)}
                  </span>
                  <span className="font-mono tabular-nums text-neutral-400">
                    {item.limit > 0
                      ? `of ${formatCurrency(item.limit, preferences.currency)}`
                      : 'No limit'}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#F5EFE0] dark:bg-[#1A1A1A] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-150 ${progressColor}`}
                    style={{
                      width: `${
                        item.limit > 0 ? clampedPct : item.spent > 0 ? 100 : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  {item.limit > 0 && item.status === 'exceeded' && (
                    <span className="inline-flex items-center gap-1 text-black dark:text-white font-semibold">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Over by{' '}
                      {formatCurrency(
                        Math.abs(item.remaining),
                        preferences.currency
                      )}
                    </span>
                  )}
                  {item.limit > 0 && item.status === 'warning' && (
                    <span className="inline-flex items-center gap-1 text-[#96771B] dark:text-[#D4AF37] font-medium">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {formatCurrency(item.remaining, preferences.currency)} left
                    </span>
                  )}
                  {item.limit > 0 && item.status === 'normal' && (
                    <span className="text-neutral-600 dark:text-neutral-400 font-medium">
                      {formatCurrency(item.remaining, preferences.currency)} left
                    </span>
                  )}
                  {item.limit <= 0 && (
                    <span className="text-neutral-400">Unbudgeted</span>
                  )}
                </div>

                {!isEditingLimit ? (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setQuickAddExpenseOpen(true)}
                      className="inline-flex items-center gap-1 text-neutral-500 hover:text-[#111111] dark:hover:text-white font-medium cursor-pointer"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>Log</span>
                    </button>
                    {!builderOpen && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLimitId(item.categoryId);
                          setLimitInput(String(item.limit || ''));
                        }}
                        className="text-[#96771B] dark:text-[#D4AF37] font-semibold hover:underline cursor-pointer"
                      >
                        {item.limit > 0 ? 'Edit Limit' : 'Set Limit'}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="w-full pt-2 space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={limitInput}
                        onChange={(e) => setLimitInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleSaveLimit(item.categoryId);
                          if (e.key === 'Escape') setEditingLimitId(null);
                        }}
                        placeholder="Limit"
                        autoFocus
                        className="flex-1 rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3 py-1.5 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveLimit(item.categoryId)}
                        className="px-3 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs font-semibold cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingLimitId(null)}
                        className="px-2.5 py-1.5 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                    <label className="inline-flex items-center gap-2 text-[11px] text-neutral-500 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={applyAsDefault}
                        onChange={(e) => setApplyAsDefault(e.target.checked)}
                        className="rounded border-[#E5DEC9] accent-[#D4AF37]"
                      />
                      <span>Apply as default for future months</span>
                    </label>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* New Category Modal */}
      {newModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAE4D3] dark:border-[#242424]">
              <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
                New Budget Category
              </h2>
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-black dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateCategory} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                  Category Name *
                </label>
                <input
                  type="text"
                  required
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="e.g., Childcare or Gym"
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                  Monthly Limit ({preferences.currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={newCatLimit}
                  onChange={(e) => setNewCatLimit(e.target.value)}
                  placeholder="50000"
                  className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-2">
                  Category Accent
                </label>
                <div className="flex items-center gap-2.5">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewCatColor(c)}
                      className={`w-7 h-7 rounded-full cursor-pointer transition-transform border border-[#EAE4D3] dark:border-[#242424] ${
                        newCatColor === c
                          ? 'ring-2 ring-offset-2 ring-[#D4AF37] scale-110'
                          : ''
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`Color ${c}`}
                    />
                  ))}
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setNewModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#EAE4D3] dark:border-[#242424] text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingCat}
                  className="px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-sm font-semibold cursor-pointer"
                >
                  {addingCat ? 'Creating...' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
