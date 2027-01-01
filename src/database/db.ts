import Dexie, { type Table } from 'dexie';
import type {
  BudgetCategory,
  CreditorRecord,
  CreditorTransaction,
  ExpenseRecord,
  IncomeRecord,
  MonthlyBudgetOverride,
  SalaryConfig,
  SavingsGoal,
  SavingsTransaction,
} from '../types/finance';
import {
  UNIFIED_SAVINGS_BUCKETS,
  buildDefaultBudgetCategories,
  buildDefaultSavingsGoals,
} from './schema';

export class AmafarangaDatabase extends Dexie {
  salaryConfigs!: Table<SalaryConfig, string>;
  incomeTransactions!: Table<IncomeRecord, string>;
  expenseTransactions!: Table<ExpenseRecord, string>;
  budgetCategories!: Table<BudgetCategory, string>;
  monthlyBudgets!: Table<MonthlyBudgetOverride, string>;
  savingsGoals!: Table<SavingsGoal, string>;
  savingsTransactions!: Table<SavingsTransaction, string>;
  creditors!: Table<CreditorRecord, string>;
  creditorTransactions!: Table<CreditorTransaction, string>;

  constructor() {
    super('AmafarangaFinanceDB');
    this.version(1).stores({
      salaryConfigs: 'id, monthKey, updatedAt',
      incomeTransactions: 'id, transactionCode, category, date, paymentMethod, createdAt',
      expenseTransactions: 'id, transactionCode, category, date, paymentMethod, createdAt',
      budgetCategories: 'id, name, sortOrder, isDefault',
      monthlyBudgets: 'id, [monthKey+categoryId], monthKey, categoryId',
      savingsGoals: 'id, name, category, contributionType, isDefault',
      savingsTransactions: 'id, transactionCode, goalId, type, date, createdAt',
      investments: 'id, name, type, isDefault',
      investmentTransactions: 'id, transactionCode, investmentId, type, date, createdAt',
    });
    this.version(2).stores({
      salaryConfigs: 'id, monthKey, updatedAt',
      incomeTransactions: 'id, transactionCode, category, date, paymentMethod, createdAt',
      expenseTransactions: 'id, transactionCode, category, date, paymentMethod, createdAt',
      budgetCategories: 'id, name, sortOrder, isDefault',
      monthlyBudgets: 'id, [monthKey+categoryId], monthKey, categoryId',
      savingsGoals: 'id, name, category, contributionType, isDefault',
      savingsTransactions: 'id, transactionCode, goalId, type, date, createdAt',
      investments: null,
      investmentTransactions: null,
    });
    this.version(3).stores({
      salaryConfigs: 'id, monthKey, updatedAt',
      incomeTransactions: 'id, transactionCode, category, date, paymentMethod, createdAt',
      expenseTransactions: 'id, transactionCode, category, date, paymentMethod, createdAt',
      budgetCategories: 'id, name, sortOrder, isDefault',
      monthlyBudgets: 'id, [monthKey+categoryId], monthKey, categoryId',
      savingsGoals: 'id, name, category, contributionType, isDefault',
      savingsTransactions: 'id, transactionCode, goalId, type, date, createdAt',
    });
    this.version(4).stores({
      salaryConfigs: 'id, monthKey, updatedAt',
      incomeTransactions: 'id, transactionCode, category, date, paymentMethod, createdAt',
      expenseTransactions: 'id, transactionCode, category, date, paymentMethod, createdAt',
      budgetCategories: 'id, name, sortOrder, isDefault',
      monthlyBudgets: 'id, [monthKey+categoryId], monthKey, categoryId',
      savingsGoals: 'id, name, category, contributionType, isDefault',
      savingsTransactions: 'id, transactionCode, goalId, type, date, createdAt',
      creditors: 'id, creditorCode, category, dueDate, createdAt',
      creditorTransactions: 'id, transactionCode, creditorId, type, date, createdAt',
    });
    this.version(5).stores({
      salaryConfigs: 'id, monthKey, updatedAt',
      incomeTransactions: 'id, transactionCode, category, date, paymentMethod, createdAt',
      expenseTransactions: 'id, transactionCode, category, date, paymentMethod, createdAt',
      budgetCategories: 'id, name, sortOrder, isDefault',
      monthlyBudgets: 'id, [monthKey+categoryId], monthKey, categoryId',
      savingsGoals: 'id, name, category, contributionType, isDefault',
      savingsTransactions: 'id, transactionCode, goalId, type, date, createdAt',
      creditors: 'id, creditorCode, category, dueDate, createdAt',
      creditorTransactions: 'id, transactionCode, creditorId, type, date, createdAt',
      plannerTasks: 'id, year, monthKey, status, sortOrder, updatedAt',
    });
    this.version(6).stores({
      salaryConfigs: 'id, monthKey, updatedAt',
      incomeTransactions: 'id, transactionCode, category, date, paymentMethod, createdAt',
      expenseTransactions: 'id, transactionCode, category, date, paymentMethod, createdAt',
      budgetCategories: 'id, name, sortOrder, isDefault',
      monthlyBudgets: 'id, [monthKey+categoryId], monthKey, categoryId',
      savingsGoals: 'id, name, category, contributionType, isDefault',
      savingsTransactions: 'id, transactionCode, goalId, type, date, createdAt',
      creditors: 'id, creditorCode, category, dueDate, createdAt',
      creditorTransactions: 'id, transactionCode, creditorId, type, date, createdAt',
      plannerTasks: null,
    });
  }
}

export const db = new AmafarangaDatabase();

let seedingPromise: Promise<void> | null = null;

function mapLegacyGoalToBucketId(goal: SavingsGoal): string {
  const lower = `${goal.id} ${goal.name} ${goal.category}`.toLowerCase();
  if (lower.includes('emergency')) return 'goal_default_emergency';
  if (lower.includes('entertain')) return 'goal_default_entertainment';
  return 'goal_default_personal';
}

export async function reconcileUnifiedSavingsGoals(): Promise<void> {
  const now = new Date().toISOString();
  const targetIds = new Set<string>(UNIFIED_SAVINGS_BUCKETS.map((b) => b.id));

  await db.transaction(
    'rw',
    [db.savingsGoals, db.savingsTransactions],
    async () => {
      const existingGoals = await db.savingsGoals.toArray();
      const defaults = buildDefaultSavingsGoals(now);

      const alreadyUnified =
        existingGoals.length === 3 &&
        existingGoals.every((g) => targetIds.has(g.id));
      if (alreadyUnified) {
        return;
      }

      if (existingGoals.length === 0) {
        await db.savingsGoals.bulkAdd(defaults);
        return;
      }

      const goalById = new Map(existingGoals.map((g) => [g.id, g]));
      const legacyIdToBucket = new Map<string, string>();
      for (const g of existingGoals) {
        legacyIdToBucket.set(g.id, targetIds.has(g.id) ? g.id : mapLegacyGoalToBucketId(g));
      }

      // Accumulate targets/planned contributions from legacy buckets into the 3 unified splits
      const aggregatedTarget = new Map<string, number>();
      const aggregatedPlanned = new Map<string, number>();
      for (const g of existingGoals) {
        const destId = legacyIdToBucket.get(g.id) ?? 'goal_default_personal';
        aggregatedTarget.set(destId, (aggregatedTarget.get(destId) ?? 0) + (g.targetAmount || 0));
        aggregatedPlanned.set(
          destId,
          (aggregatedPlanned.get(destId) ?? 0) + (g.plannedMonthlyContribution || 0)
        );
      }

      // Remap any savings transactions pointing to removed/legacy goals
      const allTxs = await db.savingsTransactions.toArray();
      for (const tx of allTxs) {
        if (!targetIds.has(tx.goalId)) {
          const mappedGoalId = legacyIdToBucket.get(tx.goalId) ?? 'goal_default_personal';
          await db.savingsTransactions.update(tx.id, {
            goalId: mappedGoalId,
            updatedAt: now,
          });
        }
      }

      // Replace savingsGoals with the clean 3-bucket unified model
      await db.savingsGoals.clear();
      const unifiedGoals: SavingsGoal[] = defaults.map((def) => {
        const existingMatch = goalById.get(def.id);
        return {
          ...def,
          targetAmount: existingMatch
            ? existingMatch.targetAmount
            : aggregatedTarget.get(def.id) ?? 0,
          plannedMonthlyContribution: existingMatch
            ? existingMatch.plannedMonthlyContribution
            : aggregatedPlanned.get(def.id) ?? 0,
          contributionType: existingMatch?.contributionType ?? def.contributionType,
          notes: existingMatch?.notes || def.notes,
          createdAt: existingMatch?.createdAt || now,
          updatedAt: now,
        };
      });
      await db.savingsGoals.bulkAdd(unifiedGoals);
    }
  );
}

export async function ensureDefaultsSeeded(): Promise<void> {
  if (seedingPromise) return seedingPromise;

  seedingPromise = (async () => {
    const now = new Date().toISOString();

    await db.transaction('rw', [db.budgetCategories], async () => {
      const catCount = await db.budgetCategories.count();
      if (catCount === 0) {
        await db.budgetCategories.bulkAdd(buildDefaultBudgetCategories(now));
      }
    });

    await reconcileUnifiedSavingsGoals();
  })();

  try {
    await seedingPromise;
  } finally {
    seedingPromise = null;
  }
}
