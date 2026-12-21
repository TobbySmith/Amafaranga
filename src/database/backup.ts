import { format } from 'date-fns';
import {
  db,
  ensureDefaultsSeeded,
  reconcileUnifiedSavingsGoals,
} from '../database/db';
import {
  clearAllCloudData,
  syncCurrentUserIfSignedIn,
} from '../services/supabaseSyncService';
import type { BackupPayload } from '../types/finance';
import { isValidDateString } from '../utils/formatters';
import { notifyLocalSync } from '../utils/syncChannel';

const CURRENT_SCHEMA_VERSION = 4;

export async function exportBackupJson(): Promise<void> {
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
    db.budgetCategories.toArray(),
    db.monthlyBudgets.toArray(),
    db.savingsGoals.toArray(),
    db.savingsTransactions.toArray(),
    db.creditors.toArray(),
    db.creditorTransactions.toArray(),
  ]);

  const payload: BackupPayload = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    appName: 'Amafaranga',
    exportedAt: new Date().toISOString(),
    data: {
      salaryConfigs,
      incomeTransactions,
      expenseTransactions,
      budgetCategories,
      monthlyBudgets,
      savingsGoals,
      savingsTransactions,
      creditors,
      creditorTransactions,
    },
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute(
    'download',
    `Amafaranga_Backup_${format(new Date(), 'yyyy-MM-dd_HHmm')}.json`
  );
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function isObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function validateBackupPayload(raw: unknown): BackupPayload {
  if (!isObject(raw)) {
    throw new Error('Backup file is not a valid JSON object.');
  }
  if (raw.appName !== 'Amafaranga' || typeof raw.schemaVersion !== 'number') {
    throw new Error('Unrecognized backup file format.');
  }
  if (!isObject(raw.data)) {
    throw new Error('Backup file is missing financial data.');
  }

  const requiredArrays = [
    'salaryConfigs',
    'incomeTransactions',
    'expenseTransactions',
    'budgetCategories',
    'monthlyBudgets',
    'savingsGoals',
    'savingsTransactions',
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(raw.data[key])) {
      throw new Error(`Backup data is corrupted: "${key}" must be a list.`);
    }
  }

  const data = raw.data as unknown as BackupPayload['data'];

  for (const inc of data.incomeTransactions) {
    if (
      typeof inc.id !== 'string' ||
      typeof inc.amount !== 'number' ||
      inc.amount <= 0 ||
      !isValidDateString(inc.date)
    ) {
      throw new Error('Backup contains an invalid income transaction.');
    }
  }
  for (const exp of data.expenseTransactions) {
    if (
      typeof exp.id !== 'string' ||
      typeof exp.amount !== 'number' ||
      exp.amount <= 0 ||
      !isValidDateString(exp.date)
    ) {
      throw new Error('Backup contains an invalid expense transaction.');
    }
  }
  for (const sav of data.savingsTransactions) {
    if (
      typeof sav.id !== 'string' ||
      typeof sav.amount !== 'number' ||
      sav.amount <= 0 ||
      !isValidDateString(sav.date)
    ) {
      throw new Error('Backup contains an invalid savings transaction.');
    }
  }

  return raw as unknown as BackupPayload;
}

export interface RestoreResult {
  importedCount: number;
  skippedDuplicates: number;
}

export async function restoreBackupPayload(
  payload: BackupPayload,
  mode: 'merge' | 'replace'
): Promise<RestoreResult> {
  const { data } = payload;
  const backupCreditors = Array.isArray(data.creditors) ? data.creditors : [];
  const backupCreditorTxs = Array.isArray(data.creditorTransactions)
    ? data.creditorTransactions
    : [];
  let importedCount = 0;
  let skippedDuplicates = 0;

  await db.transaction(
    'rw',
    [
      db.salaryConfigs,
      db.incomeTransactions,
      db.expenseTransactions,
      db.budgetCategories,
      db.monthlyBudgets,
      db.savingsGoals,
      db.savingsTransactions,
      db.creditors,
      db.creditorTransactions,
    ],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          db.salaryConfigs.clear(),
          db.incomeTransactions.clear(),
          db.expenseTransactions.clear(),
          db.budgetCategories.clear(),
          db.monthlyBudgets.clear(),
          db.savingsGoals.clear(),
          db.savingsTransactions.clear(),
          db.creditors.clear(),
          db.creditorTransactions.clear(),
        ]);

        await db.salaryConfigs.bulkAdd(data.salaryConfigs);
        await db.incomeTransactions.bulkAdd(data.incomeTransactions);
        await db.expenseTransactions.bulkAdd(data.expenseTransactions);
        await db.budgetCategories.bulkAdd(data.budgetCategories);
        await db.monthlyBudgets.bulkAdd(data.monthlyBudgets);
        await db.savingsGoals.bulkAdd(data.savingsGoals);
        await db.savingsTransactions.bulkAdd(data.savingsTransactions);
        if (backupCreditors.length > 0) await db.creditors.bulkAdd(backupCreditors);
        if (backupCreditorTxs.length > 0) {
          await db.creditorTransactions.bulkAdd(backupCreditorTxs);
        }

        importedCount =
          data.salaryConfigs.length +
          data.incomeTransactions.length +
          data.expenseTransactions.length +
          data.budgetCategories.length +
          data.monthlyBudgets.length +
          data.savingsGoals.length +
          data.savingsTransactions.length +
          backupCreditors.length +
          backupCreditorTxs.length;
        return;
      }

      const [
        existingSalary,
        existingIncome,
        existingExpenses,
        existingCats,
        existingOverrides,
        existingGoals,
        existingSavings,
        existingCreditors,
        existingCreditorTxs,
      ] = await Promise.all([
        db.salaryConfigs.toArray(),
        db.incomeTransactions.toArray(),
        db.expenseTransactions.toArray(),
        db.budgetCategories.toArray(),
        db.monthlyBudgets.toArray(),
        db.savingsGoals.toArray(),
        db.savingsTransactions.toArray(),
        db.creditors.toArray(),
        db.creditorTransactions.toArray(),
      ]);

      const salIds = new Set(existingSalary.map((x) => x.id));
      const salMonths = new Set(existingSalary.map((x) => x.monthKey));
      for (const item of data.salaryConfigs) {
        if (salIds.has(item.id) || salMonths.has(item.monthKey)) {
          skippedDuplicates++;
        } else {
          await db.salaryConfigs.add(item);
          importedCount++;
        }
      }

      const incIds = new Set(existingIncome.map((x) => x.id));
      const incCodes = new Set(existingIncome.map((x) => x.transactionCode));
      for (const item of data.incomeTransactions) {
        if (incIds.has(item.id) || incCodes.has(item.transactionCode)) {
          skippedDuplicates++;
        } else {
          await db.incomeTransactions.add(item);
          importedCount++;
        }
      }

      const expIds = new Set(existingExpenses.map((x) => x.id));
      const expCodes = new Set(existingExpenses.map((x) => x.transactionCode));
      for (const item of data.expenseTransactions) {
        if (expIds.has(item.id) || expCodes.has(item.transactionCode)) {
          skippedDuplicates++;
        } else {
          await db.expenseTransactions.add(item);
          importedCount++;
        }
      }

      const catIds = new Set(existingCats.map((x) => x.id));
      const catNames = new Set(existingCats.map((x) => x.name.toLowerCase()));
      for (const item of data.budgetCategories) {
        if (catIds.has(item.id) || catNames.has(item.name.toLowerCase())) {
          skippedDuplicates++;
        } else {
          await db.budgetCategories.add(item);
          importedCount++;
        }
      }

      const ovIds = new Set(existingOverrides.map((x) => x.id));
      for (const item of data.monthlyBudgets) {
        if (ovIds.has(item.id)) {
          skippedDuplicates++;
        } else {
          await db.monthlyBudgets.add(item);
          importedCount++;
        }
      }

      const goalIds = new Set(existingGoals.map((x) => x.id));
      for (const item of data.savingsGoals) {
        if (goalIds.has(item.id)) {
          skippedDuplicates++;
        } else {
          await db.savingsGoals.add(item);
          importedCount++;
        }
      }

      const savIds = new Set(existingSavings.map((x) => x.id));
      const savCodes = new Set(existingSavings.map((x) => x.transactionCode));
      for (const item of data.savingsTransactions) {
        if (savIds.has(item.id) || savCodes.has(item.transactionCode)) {
          skippedDuplicates++;
        } else {
          await db.savingsTransactions.add(item);
          importedCount++;
        }
      }

      const crdIds = new Set(existingCreditors.map((x) => x.id));
      const crdCodes = new Set(existingCreditors.map((x) => x.creditorCode));
      for (const item of backupCreditors) {
        if (crdIds.has(item.id) || crdCodes.has(item.creditorCode)) {
          skippedDuplicates++;
        } else {
          await db.creditors.add(item);
          importedCount++;
        }
      }

      const crpIds = new Set(existingCreditorTxs.map((x) => x.id));
      const crpCodes = new Set(existingCreditorTxs.map((x) => x.transactionCode));
      for (const item of backupCreditorTxs) {
        if (crpIds.has(item.id) || crpCodes.has(item.transactionCode)) {
          skippedDuplicates++;
        } else {
          await db.creditorTransactions.add(item);
          importedCount++;
        }
      }
    }
  );

  await reconcileUnifiedSavingsGoals();
  notifyLocalSync('finance');

  void (async () => {
    if (mode === 'replace') {
      await clearAllCloudData();
    }
    await syncCurrentUserIfSignedIn();
  })().catch((err) => console.warn('Cloud backup sync skipped:', err));

  return { importedCount, skippedDuplicates };
}

export async function clearAllFinancialData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.salaryConfigs,
      db.incomeTransactions,
      db.expenseTransactions,
      db.budgetCategories,
      db.monthlyBudgets,
      db.savingsGoals,
      db.savingsTransactions,
      db.creditors,
      db.creditorTransactions,
    ],
    async () => {
      await Promise.all([
        db.salaryConfigs.clear(),
        db.incomeTransactions.clear(),
        db.expenseTransactions.clear(),
        db.budgetCategories.clear(),
        db.monthlyBudgets.clear(),
        db.savingsGoals.clear(),
        db.savingsTransactions.clear(),
        db.creditors.clear(),
        db.creditorTransactions.clear(),
      ]);
    }
  );
  await ensureDefaultsSeeded();
  notifyLocalSync('finance');
  void (async () => {
    await clearAllCloudData();
    await syncCurrentUserIfSignedIn();
  })().catch((err) => console.warn('Cloud clear sync skipped:', err));
}
