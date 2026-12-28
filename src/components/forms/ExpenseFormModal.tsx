import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { PAYMENT_METHODS } from '../../database/schema';
import { useApp } from '../../hooks/useAppContext';
import { createBudgetCategory } from '../../services/budgetService';
import { addExpense, updateExpense } from '../../services/transactionService';
import type { ExpenseRecord, PaymentMethod } from '../../types/finance';
import { getTodayDateString } from '../../utils/formatters';

interface ExpenseFormModalProps {
  open: boolean;
  onClose: () => void;
  editing?: ExpenseRecord | null;
}

export const ExpenseFormModal: React.FC<ExpenseFormModalProps> = ({
  open,
  onClose,
  editing,
}) => {
  const { finance, notify, preferences } = useApp();
  const categories = finance.budgetCategories;

  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Food');
  const [date, setDate] = useState(getTodayDateString());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('MTN MoMo');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);

  const initKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      initKeyRef.current = null;
      return;
    }

    const nextKey = editing ? `edit:${editing.id}` : 'new';
    if (initKeyRef.current === nextKey) {
      return;
    }
    initKeyRef.current = nextKey;

    if (editing) {
      setDescription(editing.description);
      setAmount(String(editing.amount));
      setCategory(editing.category);
      setDate(editing.date);
      setPaymentMethod(editing.paymentMethod);
      setNotes(editing.notes || '');
    } else {
      setDescription('');
      setAmount('');
      setCategory(categories[0]?.name || 'Food');
      setDate(getTodayDateString());
      setPaymentMethod('MTN MoMo');
      setNotes('');
    }
    setAddingCategory(false);
    setNewCategoryName('');
    setError('');
  }, [open, editing, categories]);

  const categoryOptions = useMemo(() => {
    const names = new Set(categories.map((c) => c.name));
    const list = categories.map((c) => ({ id: c.id, name: c.name }));
    if (category && !names.has(category)) {
      list.unshift({ id: `current_${category}`, name: category });
    }
    return list;
  }, [categories, category]);

  if (!open) return null;

  const handleCreateCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      setError('Enter a category name.');
      return;
    }
    const existing = categories.find(
      (c) => c.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      setCategory(existing.name);
      setNewCategoryName('');
      setAddingCategory(false);
      setError('');
      return;
    }

    setCreatingCategory(true);
    setError('');
    try {
      const created = await createBudgetCategory({
        name: trimmed,
        monthlyLimit: 0,
        color: '#D4AF37',
      });
      setCategory(created.name);
      setNewCategoryName('');
      setAddingCategory(false);
      notify('success', `Category "${created.name}" created and selected.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to create category.'
      );
    } finally {
      setCreatingCategory(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!description.trim()) {
      setError('Description is required.');
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Amount must be greater than zero.');
      return;
    }
    if (!category.trim()) {
      setError('Select a category.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      if (editing) {
        await updateExpense(editing.id, {
          description,
          amount: numericAmount,
          category: category.trim(),
          date,
          paymentMethod,
          notes,
        });
        notify('success', 'Expense updated.');
      } else {
        await addExpense({
          description,
          amount: numericAmount,
          category: category.trim(),
          date,
          paymentMethod,
          notes,
        });
        notify('success', 'Expense recorded.');
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0B0B0B] border border-[#EAE4D3] dark:border-[#242424] p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-[#EAE4D3] dark:border-[#242424]">
          <h2 className="text-lg font-semibold text-[#111111] dark:text-white">
            {editing ? 'Edit Expense' : 'Record New Expense'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-neutral-500 hover:text-black dark:hover:text-white min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
              Description *
            </label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Weekly groceries at Kimironko"
              className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Amount ({preferences.currency}) *
              </label>
              <input
                type="number"
                min="1"
                step="any"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="25000"
                className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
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
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                  Category *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setAddingCategory((prev) => !prev);
                    setError('');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#96771B] dark:text-[#D4AF37] hover:underline cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{addingCategory ? 'Cancel' : 'New category'}</span>
                </button>
              </div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                aria-label="Category"
                className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2.5 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
              >
                {categoryOptions.map((cat) => (
                  <option key={cat.id} value={cat.name}>
                    {cat.name}
                  </option>
                ))}
              </select>

              {addingCategory && (
                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleCreateCategory();
                      }
                    }}
                    placeholder="New category name"
                    autoFocus
                    className="flex-1 min-w-0 rounded-lg bg-[#FFFDF7] dark:bg-black border border-[#D4AF37]/60 px-3 py-1.5 text-xs text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  />
                  <button
                    type="button"
                    disabled={creatingCategory}
                    onClick={() => void handleCreateCategory()}
                    className="px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#C19F33] text-black text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-60"
                  >
                    {creatingCategory ? 'Adding...' : 'Add'}
                  </button>
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Payment Method *
              </label>
              <select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(e.target.value as PaymentMethod)
                }
                aria-label="Payment Method"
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
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
              Optional Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Receipt reference, merchant, or memo"
              className="w-full rounded-xl bg-[#FFFDF7] dark:bg-black border border-[#E5DEC9] dark:border-[#242424] px-3.5 py-2 text-sm text-[#111111] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            />
          </div>

          {error && (
            <p className="text-sm font-medium text-[#96771B] dark:text-[#F3D675]">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-sm font-medium border border-[#EAE4D3] dark:border-[#242424] text-neutral-700 dark:text-neutral-300 hover:bg-[#FFF8E1] dark:hover:bg-[#161616] min-h-[42px] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#D4AF37] hover:bg-[#C19F33] text-black transition-colors min-h-[42px] cursor-pointer"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
