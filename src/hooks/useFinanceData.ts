import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, ensureDefaultsSeeded } from '../database/db';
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
import { subscribeLocalSync } from '../utils/syncChannel';

export interface FinanceDataState {
  isReady: boolean;
  salaryConfigs: SalaryConfig[];
  incomeTransactions: IncomeRecord[];
  expenseTransactions: ExpenseRecord[];
  budgetCategories: BudgetCategory[];
  monthlyBudgets: MonthlyBudgetOverride[];
  savingsGoals: SavingsGoal[];
  savingsTransactions: SavingsTransaction[];
  creditors: CreditorRecord[];
  creditorTransactions: CreditorTransaction[];
}

export function useFinanceData(): FinanceDataState {
  const [seeded, setSeeded] = useState(false);
  const [syncVersion, setSyncVersion] = useState(0);

  useEffect(() => {
    let active = true;
    ensureDefaultsSeeded().then(() => {
      if (active) setSeeded(true);
    });
    const unsubscribe = subscribeLocalSync((topic) => {
      if (topic === 'finance' && active) {
        setSyncVersion((v) => v + 1);
      }
    });
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && active) {
        setSyncVersion((v) => v + 1);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      active = false;
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const data = useLiveQuery(async () => {
    const [
      salaryConfigs,
      incomeTransactions,
      expenseTransactions,
      budgetCategories,
      monthlyBudgets,
      savingsGoals,
      savingsTransactions,
      creditors,
      creditorTransactions,
    ] = await Promise.all([
      db.salaryConfigs.toArray(),
      db.incomeTransactions.toArray(),
      db.expenseTransactions.toArray(),
      db.budgetCategories.orderBy('sortOrder').toArray(),
      db.monthlyBudgets.toArray(),
      db.savingsGoals.toArray(),
      db.savingsTransactions.toArray(),
      db.creditors.toArray(),
      db.creditorTransactions.toArray(),
    ]);

    return {
      salaryConfigs,
      incomeTransactions,
      expenseTransactions,
      budgetCategories,
      monthlyBudgets,
      savingsGoals,
      savingsTransactions,
      creditors,
      creditorTransactions,
    };
  }, [seeded, syncVersion]);

  return {
    isReady: seeded && data !== undefined,
    salaryConfigs: data?.salaryConfigs ?? [],
    incomeTransactions: data?.incomeTransactions ?? [],
    expenseTransactions: data?.expenseTransactions ?? [],
    budgetCategories: data?.budgetCategories ?? [],
    monthlyBudgets: data?.monthlyBudgets ?? [],
    savingsGoals: data?.savingsGoals ?? [],
    savingsTransactions: data?.savingsTransactions ?? [],
    creditors: data?.creditors ?? [],
    creditorTransactions: data?.creditorTransactions ?? [],
  };
}
