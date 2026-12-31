import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Edit2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../hooks/useAppContext';
import {
  createBudgetCategory,
  deleteBudgetCategory,
  renameBudgetCategory,
  setMonthlyCategoryLimit,
} from '../services/budgetService';
import { calculateBudgetUtilization } from '../services/calculations';
import { formatCurrency, formatMonthLabel } from '../utils/formatters';

const PRESET_COLORS = [
  '#D4AF37',
  '#96771B',
  '#E8C966',
  '#111111',
  '#525252',
  '#B8962E',
];

export const Budget: React.FC = () => {
  const { finance, preferences, notify, confirmAction } = useApp();

  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatLimit, setNewCatLimit] = useState('');
  const [newCatColor, setNewCatColor] = useState('#D4AF37');
  const [addingCat, setAddingCat] = useState(false);

  const [editingLimitId, setEditingLimitId] = useState<string | null>(null);
  const [limitInput, setLimitInput] = useState('');
  const [applyAsDefault, setApplyAsDefault] = useState(true);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameInput, setRenameInput] = useState('');

  const utilization = useMemo(
    () =>
      calculateBudgetUtilization({
        monthKey: preferences.selectedMonth,
        categories: finance.budgetCategories,
        overrides: finance.monthlyBudgets,
        expenseTransactions: finance.expenseTransactions,
        warningThreshold: preferences.budgetWarningThreshold,
      }),
    [
      preferences.selectedMonth,
      finance.budgetCategories,
      finance.monthlyBudgets,
      finance.expenseTransactions,
      preferences.budgetWarningThreshold,
    ]
  );

  const totals = useMemo(() => {
    const totalBudgeted = utilization.reduce((s, i) => s + i.limit, 0);
    const totalSpent = utilization.reduce((s, i) => s + i.spent, 0);
    const expectedSalary =
      finance.salaryConfigs.find((s) => s.monthKey === preferences.selectedMonth)
        ?.expectedSalary ?? 0;
    const exceededCount = utilization.filter(
      (i) => i.limit > 0 && i.status === 'exceeded'
    ).length;
    const warningCount = utilization.filter(
      (i) => i.limit > 0 && i.status === 'warning'
    ).length;
    return {
      totalBudgeted,
      totalSpent,
      totalRemaining: totalBudgeted - totalSpent,
      expectedSalary,
      unallocatedSalary: expectedSalary - totalBudgeted,
      exceededCount,
      warningCount,
    };
  }, [utilization, finance.salaryConfigs, preferences.selectedMonth]);

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) {
      notify('error', 'Category name is required.');
      return;
    }
    const limit = Number(newCatLimit || 0);
    if (!Number.isFinite(limit) || limit < 0) {
      notify('error', 'Limit cannot be negative.');
      return;
    }
    setAddingCat(true);
    try {
      await createBudgetCategory({
        name: newCatName,
        monthlyLimit: limit,
        color: newCatColor,
      });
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
    const val = Number(limitInput || 0);
    if (!Number.isFinite(val) || val < 0) {
      notify('error', 'Budget limit cannot be negative.');
      return;
    }
    try {
      await setMonthlyCategoryLimit({
        categoryId,
        monthKey: preferences.selectedMonth,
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

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <span className="text-[#111111] dark:text-white">Monthly </span>
            <span className="text-[#D4AF37]">Budget</span>
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-0.5">
            {formatMonthLabel(preferences.selectedMonth)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setNewModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs md:text-sm font-semibold transition-colors cursor-pointer self-start"
        >
          <Plus className="w-4 h-4" />
          <span>New Category</span>
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-black dark:bg-[#0D0B06] border border-[#D4AF37]/45 p-5 text-white">
          <p className="text-xs font-medium text-[#D4AF37]">
            Allocated
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-white">
            {formatCurrency(totals.totalBudgeted, preferences.currency)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-300">
            {totals.expectedSalary > 0
              ? `Unallocated: ${formatCurrency(
                  totals.unallocatedSalary,
                  preferences.currency
                )}`
              : 'Set expected salary in Salary'}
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
          <p className="mt-1 text-[11px] text-neutral-500">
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

      {/* Clean Categories Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {utilization.map((item) => {
          const isEditingLimit = editingLimitId === item.categoryId;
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
                        className="rounded-lg bg-[#FFFDF7] dark:bg-black border border-[#D4AF37] px-2.5 py-1 text-sm text-[#111111] dark:text-white focus:outline-none w-36"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveRename(item.categoryId)}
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
                    className={`h-full rounded-full transition-all duration-300 ${progressColor}`}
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
                ) : (
                  <div className="w-full pt-2 space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={limitInput}
                        onChange={(e) => setLimitInput(e.target.value)}
                        placeholder="Limit"
                        autoFocus
                        className="flex-1 rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3 py-1.5 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveLimit(item.categoryId)}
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
