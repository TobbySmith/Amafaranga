import { db } from '../database/db';
import type { BudgetCategory, ExpenseRecord, MonthlyBudgetOverride } from '../types/finance';
import { generateId } from '../utils/formatters';
import { notifyLocalSync } from '../utils/syncChannel';
import { queueCloudDelete } from './supabaseSyncService';

export async function createBudgetCategory(input: {
  name: string;
  monthlyLimit: number;
  color: string;
}): Promise<BudgetCategory> {
  const trimmed = input.name.trim();
  if (!trimmed) throw new Error('Category name is required.');
  if (!Number.isFinite(input.monthlyLimit) || input.monthlyLimit < 0) {
    throw new Error('Monthly limit cannot be negative.');
  }

  const all = await db.budgetCategories.toArray();
  const duplicate = all.find(
    (c) => c.name.toLowerCase() === trimmed.toLowerCase()
  );
  if (duplicate) {
    throw new Error(`Category "${trimmed}" already exists.`);
  }

  const maxSort = all.reduce((max, c) => Math.max(max, c.sortOrder), 0);
  const now = new Date().toISOString();
  const cat: BudgetCategory = {
    id: generateId('cat'),
    name: trimmed,
    monthlyLimit: input.monthlyLimit,
    color: input.color || '#D4AF37',
    isDefault: false,
    sortOrder: maxSort + 1,
    createdAt: now,
    updatedAt: now,
  };

  await db.budgetCategories.add(cat);
  notifyLocalSync('finance');
  return cat;
}

export async function renameBudgetCategory(
  categoryId: string,
  newName: string
): Promise<void> {
  const trimmed = newName.trim();
  if (!trimmed) throw new Error('Category name is required.');

  const existing = await db.budgetCategories.get(categoryId);
  if (!existing) throw new Error('Budget category not found.');

  const all = await db.budgetCategories.toArray();
  const collision = all.find(
    (c) => c.id !== categoryId && c.name.toLowerCase() === trimmed.toLowerCase()
  );
  if (collision) {
    throw new Error(`Another category named "${trimmed}" already exists.`);
  }

  const oldName = existing.name;
  const now = new Date().toISOString();
  let updatedExpenses: ExpenseRecord[] = [];

  await db.transaction(
    'rw',
    [db.budgetCategories, db.expenseTransactions],
    async () => {
      await db.budgetCategories.update(categoryId, {
        name: trimmed,
        updatedAt: now,
      });

      // Keep existing expense transactions aligned with the renamed category
      if (oldName !== trimmed) {
        const affected = await db.expenseTransactions
          .where('category')
          .equals(oldName)
          .toArray();
        updatedExpenses = affected.map((exp) => ({
          ...exp,
          category: trimmed,
          updatedAt: now,
        }));
        for (const exp of affected) {
          await db.expenseTransactions.update(exp.id, {
            category: trimmed,
            updatedAt: now,
          });
        }
      }
    }
  );
  void updatedExpenses;
  notifyLocalSync('finance');
}

export async function updateBudgetCategoryColor(
  categoryId: string,
  color: string
): Promise<void> {
  await db.budgetCategories.update(categoryId, {
    color,
    updatedAt: new Date().toISOString(),
  });
  notifyLocalSync('finance');
}

export async function setMonthlyCategoryLimit(params: {
  categoryId: string;
  monthKey: string;
  limitAmount: number;
  applyAsDefault?: boolean;
}): Promise<void> {
  if (!Number.isFinite(params.limitAmount) || params.limitAmount < 0) {
    throw new Error('Budget limit cannot be negative.');
  }

  const now = new Date().toISOString();
  let savedOverride: MonthlyBudgetOverride | null = null;

  await db.transaction(
    'rw',
    [db.budgetCategories, db.monthlyBudgets],
    async () => {
      if (params.applyAsDefault) {
        await db.budgetCategories.update(params.categoryId, {
          monthlyLimit: params.limitAmount,
          updatedAt: now,
        });
      }

      const existingOverride = await db.monthlyBudgets
        .where('[monthKey+categoryId]')
        .equals([params.monthKey, params.categoryId])
        .first();

      if (existingOverride) {
        savedOverride = {
          ...existingOverride,
          limitAmount: params.limitAmount,
          updatedAt: now,
        };
        await db.monthlyBudgets.update(existingOverride.id, {
          limitAmount: params.limitAmount,
          updatedAt: now,
        });
      } else {
        savedOverride = {
          id: generateId('mbud'),
          monthKey: params.monthKey,
          categoryId: params.categoryId,
          limitAmount: params.limitAmount,
          updatedAt: now,
        };
        await db.monthlyBudgets.add(savedOverride);
      }
    }
  );
  void savedOverride;
  notifyLocalSync('finance');
}

export async function deleteBudgetCategory(categoryId: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.budgetCategories, db.monthlyBudgets],
    async () => {
      await db.monthlyBudgets.where('categoryId').equals(categoryId).delete();
      await db.budgetCategories.delete(categoryId);
    }
  );
  queueCloudDelete('budget_categories', categoryId);
  notifyLocalSync('finance');
}

export async function saveMonthlyBudgetBatch(params: {
  monthKey: string;
  entries: Array<{ categoryId: string; limitAmount: number }>;
  applyAsDefault?: boolean;
  applyToRemainingYear?: boolean;
}): Promise<void> {
  if (!/^\d{4}-\d{2}$/.test(params.monthKey)) {
    throw new Error('Invalid month format.');
  }

  for (const entry of params.entries) {
    if (!Number.isFinite(entry.limitAmount) || entry.limitAmount < 0) {
      throw new Error('Budget limits cannot be negative.');
    }
  }

  const targetMonths: string[] = [params.monthKey];
  if (params.applyToRemainingYear) {
    const year = params.monthKey.slice(0, 4);
    const startMonth = Number(params.monthKey.slice(5, 7));
    for (let m = startMonth + 1; m <= 12; m++) {
      targetMonths.push(`${year}-${String(m).padStart(2, '0')}`);
    }
  }

  const now = new Date().toISOString();

  await db.transaction(
    'rw',
    [db.budgetCategories, db.monthlyBudgets],
    async () => {
      for (const entry of params.entries) {
        if (params.applyAsDefault) {
          await db.budgetCategories.update(entry.categoryId, {
            monthlyLimit: entry.limitAmount,
            updatedAt: now,
          });
        }

        for (const mk of targetMonths) {
          const existingOverride = await db.monthlyBudgets
            .where('[monthKey+categoryId]')
            .equals([mk, entry.categoryId])
            .first();

          if (existingOverride) {
            await db.monthlyBudgets.update(existingOverride.id, {
              limitAmount: entry.limitAmount,
              updatedAt: now,
            });
          } else {
            await db.monthlyBudgets.add({
              id: generateId('mbud'),
              monthKey: mk,
              categoryId: entry.categoryId,
              limitAmount: entry.limitAmount,
              updatedAt: now,
            });
          }
        }
      }
    }
  );

  notifyLocalSync('finance');
}

