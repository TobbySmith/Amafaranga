import { db } from '../database/db';
import type { BudgetCategory, ExpenseRecord, MonthlyBudgetOverride } from '../types/finance';
import { generateId } from '../utils/formatters';
import { notifyLocalSync } from '../utils/syncChannel';
import {
  deleteBudgetCategoryFromCloud,
  pushBudgetCategoryToCloud,
  pushExpenseBatchToCloud,
  pushMonthlyBudgetToCloud,
} from './supabaseSyncService';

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
  void pushBudgetCategoryToCloud(cat).catch((err) =>
    console.warn('Cloud category create sync skipped:', err)
  );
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
  notifyLocalSync('finance');
  const updatedCat = await db.budgetCategories.get(categoryId);
  if (updatedCat) {
    void pushBudgetCategoryToCloud(updatedCat).catch((err) =>
      console.warn('Cloud category rename sync skipped:', err)
    );
  }
  if (updatedExpenses.length > 0) {
    void pushExpenseBatchToCloud(updatedExpenses).catch((err) =>
      console.warn('Cloud renamed expenses sync skipped:', err)
    );
  }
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
  const updatedCat = await db.budgetCategories.get(categoryId);
  if (updatedCat) {
    void pushBudgetCategoryToCloud(updatedCat).catch((err) =>
      console.warn('Cloud category color sync skipped:', err)
    );
  }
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
  notifyLocalSync('finance');

  void (async () => {
    if (params.applyAsDefault) {
      const cat = await db.budgetCategories.get(params.categoryId);
      if (cat) {
        await pushBudgetCategoryToCloud(cat);
      }
    }
    if (savedOverride) {
      await pushMonthlyBudgetToCloud(savedOverride);
    }
  })().catch((err) => console.warn('Cloud budget limit sync skipped:', err));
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
  notifyLocalSync('finance');
  void deleteBudgetCategoryFromCloud(categoryId).catch((err) =>
    console.warn('Cloud category delete sync skipped:', err)
  );
}
