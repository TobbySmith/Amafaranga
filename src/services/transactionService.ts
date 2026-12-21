import { db } from '../database/db';
import type {
  CreditorCategory,
  CreditorRecord,
  CreditorTransaction,
  ExpenseRecord,
  IncomeCategory,
  IncomeRecord,
  PaymentMethod,
  SalaryConfig,
  SavingsGoal,
  SavingsTransaction,
} from '../types/finance';
import {
  generateId,
  generateTransactionCode,
  isValidDateString,
} from '../utils/formatters';
import { notifyLocalSync } from '../utils/syncChannel';
import {
  deleteCreditorFromCloud,
  deleteCreditorTransactionFromCloud,
  deleteExpenseFromCloud,
  deleteIncomeFromCloud,
  deleteSavingsTransactionFromCloud,
  pushCreditorToCloud,
  pushCreditorTransactionToCloud,
  pushExpenseToCloud,
  pushIncomeToCloud,
  pushSalaryConfigToCloud,
  pushSavingsGoalToCloud,
  pushSavingsTransactionsToCloud,
} from './supabaseSyncService';

function assertPositiveAmount(amount: number, label = 'Amount'): void {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error(`${label} must be greater than zero.`);
  }
}

function assertValidDate(date: string): void {
  if (!isValidDateString(date)) {
    throw new Error('Please enter a valid date (YYYY-MM-DD).');
  }
}

function assertRequiredText(value: string, label: string): void {
  if (!value || !value.trim()) {
    throw new Error(`${label} is required.`);
  }
}

// --- Salary Config ---
export async function upsertSalaryConfig(input: {
  monthKey: string;
  expectedSalary: number;
  payDay: number;
  notes?: string;
}): Promise<SalaryConfig> {
  if (!/^\d{4}-\d{2}$/.test(input.monthKey)) {
    throw new Error('Invalid month format.');
  }
  if (!Number.isFinite(input.expectedSalary) || input.expectedSalary < 0) {
    throw new Error('Expected salary cannot be negative.');
  }
  const payDay = Math.min(31, Math.max(1, Math.round(input.payDay || 25)));
  const now = new Date().toISOString();

  const existing = await db.salaryConfigs
    .where('monthKey')
    .equals(input.monthKey)
    .first();

  if (existing) {
    const updated: SalaryConfig = {
      ...existing,
      expectedSalary: input.expectedSalary,
      payDay,
      notes: input.notes?.trim() || '',
      updatedAt: now,
    };
    await db.salaryConfigs.put(updated);
    notifyLocalSync('finance');
    void pushSalaryConfigToCloud(updated).catch((err) =>
      console.warn('Cloud salary sync skipped:', err)
    );
    return updated;
  }

  const created: SalaryConfig = {
    id: generateId('salcfg'),
    monthKey: input.monthKey,
    expectedSalary: input.expectedSalary,
    payDay,
    notes: input.notes?.trim() || '',
    updatedAt: now,
  };
  await db.salaryConfigs.add(created);
  notifyLocalSync('finance');
  void pushSalaryConfigToCloud(created).catch((err) =>
    console.warn('Cloud salary sync skipped:', err)
  );
  return created;
}

// --- Income Transactions ---
export async function addIncome(input: {
  description: string;
  amount: number;
  category: IncomeCategory;
  date: string;
  paymentMethod: PaymentMethod;
  notes?: string;
}): Promise<IncomeRecord> {
  assertRequiredText(input.description, 'Description');
  assertRequiredText(input.category, 'Category');
  assertPositiveAmount(input.amount);
  assertValidDate(input.date);

  const now = new Date().toISOString();
  const record: IncomeRecord = {
    id: generateId('inc'),
    transactionCode: generateTransactionCode('INC'),
    description: input.description.trim(),
    amount: input.amount,
    category: input.category,
    date: input.date,
    paymentMethod: input.paymentMethod,
    notes: input.notes?.trim() || '',
    createdAt: now,
    updatedAt: now,
  };
  await db.incomeTransactions.add(record);
  notifyLocalSync('finance');
  void pushIncomeToCloud(record).catch((err) =>
    console.warn('Cloud income sync skipped:', err)
  );
  return record;
}

export async function updateIncome(
  id: string,
  input: Partial<Omit<IncomeRecord, 'id' | 'transactionCode' | 'createdAt'>>
): Promise<void> {
  const existing = await db.incomeTransactions.get(id);
  if (!existing) throw new Error('Income record not found.');

  const next = {
    ...existing,
    ...input,
    description: (input.description ?? existing.description).trim(),
    notes: (input.notes ?? existing.notes ?? '').trim(),
    updatedAt: new Date().toISOString(),
  };

  assertRequiredText(next.description, 'Description');
  assertRequiredText(next.category, 'Category');
  assertPositiveAmount(next.amount);
  assertValidDate(next.date);

  await db.incomeTransactions.put(next);
  notifyLocalSync('finance');
  void pushIncomeToCloud(next).catch((err) =>
    console.warn('Cloud income update sync skipped:', err)
  );
}

export async function deleteIncome(id: string): Promise<void> {
  await db.incomeTransactions.delete(id);
  notifyLocalSync('finance');
  void deleteIncomeFromCloud(id).catch((err) =>
    console.warn('Cloud income delete sync skipped:', err)
  );
}

// --- Expense Transactions ---
export async function addExpense(input: {
  description: string;
  amount: number;
  category: string;
  date: string;
  paymentMethod: PaymentMethod;
  notes?: string;
}): Promise<ExpenseRecord> {
  assertRequiredText(input.description, 'Description');
  assertRequiredText(input.category, 'Category');
  assertPositiveAmount(input.amount);
  assertValidDate(input.date);

  const now = new Date().toISOString();
  const record: ExpenseRecord = {
    id: generateId('exp'),
    transactionCode: generateTransactionCode('EXP'),
    description: input.description.trim(),
    amount: input.amount,
    category: input.category.trim(),
    date: input.date,
    paymentMethod: input.paymentMethod,
    notes: input.notes?.trim() || '',
    createdAt: now,
    updatedAt: now,
  };
  await db.expenseTransactions.add(record);
  notifyLocalSync('finance');
  void pushExpenseToCloud(record).catch((err) =>
    console.warn('Cloud expense sync skipped:', err)
  );
  return record;
}

export async function updateExpense(
  id: string,
  input: Partial<Omit<ExpenseRecord, 'id' | 'transactionCode' | 'createdAt'>>
): Promise<void> {
  const existing = await db.expenseTransactions.get(id);
  if (!existing) throw new Error('Expense record not found.');

  const next = {
    ...existing,
    ...input,
    description: (input.description ?? existing.description).trim(),
    category: (input.category ?? existing.category).trim(),
    notes: (input.notes ?? existing.notes ?? '').trim(),
    updatedAt: new Date().toISOString(),
  };

  assertRequiredText(next.description, 'Description');
  assertRequiredText(next.category, 'Category');
  assertPositiveAmount(next.amount);
  assertValidDate(next.date);

  await db.expenseTransactions.put(next);
  notifyLocalSync('finance');
  void pushExpenseToCloud(next).catch((err) =>
    console.warn('Cloud expense update sync skipped:', err)
  );
}

export async function deleteExpense(id: string): Promise<void> {
  await db.expenseTransactions.delete(id);
  notifyLocalSync('finance');
  void deleteExpenseFromCloud(id).catch((err) =>
    console.warn('Cloud expense delete sync skipped:', err)
  );
}

// --- Unified Savings & 3-Split Transactions ---
export async function updateSavingsGoal(
  id: string,
  input: Partial<Omit<SavingsGoal, 'id' | 'createdAt'>>
): Promise<void> {
  const existing = await db.savingsGoals.get(id);
  if (!existing) throw new Error('Savings split not found.');

  const next: SavingsGoal = {
    ...existing,
    ...input,
    name: (input.name ?? existing.name).trim(),
    notes: (input.notes ?? existing.notes ?? '').trim(),
    updatedAt: new Date().toISOString(),
  };

  assertRequiredText(next.name, 'Savings split name');
  if (next.targetAmount < 0 || next.plannedMonthlyContribution < 0) {
    throw new Error('Amounts cannot be negative.');
  }
  await db.savingsGoals.put(next);
  notifyLocalSync('finance');
  void pushSavingsGoalToCloud(next).catch((err) =>
    console.warn('Cloud savings goal sync skipped:', err)
  );
}

export async function addSavingsTransaction(input: {
  goalId: string;
  type: 'contribution' | 'withdrawal';
  amount: number;
  date: string;
  paymentMethod: PaymentMethod;
  notes?: string;
}): Promise<SavingsTransaction> {
  assertRequiredText(input.goalId, 'Savings split');
  assertPositiveAmount(input.amount);
  assertValidDate(input.date);

  if (input.type === 'withdrawal') {
    const existingTxs = await db.savingsTransactions
      .where('goalId')
      .equals(input.goalId)
      .toArray();
    const balance = existingTxs.reduce(
      (sum, t) => sum + (t.type === 'contribution' ? t.amount : -t.amount),
      0
    );
    if (input.amount > balance) {
      throw new Error('Withdrawal exceeds available balance in this savings split.');
    }
  }

  const now = new Date().toISOString();
  const tx: SavingsTransaction = {
    id: generateId('sav'),
    transactionCode: generateTransactionCode('SAV'),
    goalId: input.goalId,
    type: input.type,
    amount: input.amount,
    date: input.date,
    paymentMethod: input.paymentMethod,
    notes: input.notes?.trim() || '',
    createdAt: now,
    updatedAt: now,
  };
  await db.savingsTransactions.add(tx);
  notifyLocalSync('finance');
  void pushSavingsTransactionsToCloud([tx]).catch((err) =>
    console.warn('Cloud savings tx sync skipped:', err)
  );
  return tx;
}

export async function addSplitSavingsContribution(input: {
  totalAmount: number;
  splits: Array<{ goalId: string; percentage: number }>;
  date: string;
  paymentMethod: PaymentMethod;
  notes?: string;
}): Promise<SavingsTransaction[]> {
  assertPositiveAmount(input.totalAmount, 'Deposit amount');
  assertValidDate(input.date);

  const activeSplits = input.splits.filter((s) => s.percentage > 0);
  if (activeSplits.length === 0) {
    throw new Error('At least one split must have a percentage above 0%.');
  }
  const pctSum = activeSplits.reduce((sum, s) => sum + s.percentage, 0);
  if (Math.abs(pctSum - 100) > 0.01) {
    throw new Error('Split percentages across the three buckets must total 100%.');
  }

  const now = new Date().toISOString();
  const created: SavingsTransaction[] = [];
  let allocated = 0;

  activeSplits.forEach((split, idx) => {
    const isLast = idx === activeSplits.length - 1;
    const portion = isLast
      ? Number((input.totalAmount - allocated).toFixed(2))
      : Math.round((input.totalAmount * (split.percentage / 100)) * 100) / 100;
    allocated += portion;

    if (portion > 0) {
      created.push({
        id: generateId('sav'),
        transactionCode: generateTransactionCode('SAV'),
        goalId: split.goalId,
        type: 'contribution',
        amount: portion,
        date: input.date,
        paymentMethod: input.paymentMethod,
        notes: input.notes?.trim()
          ? `${input.notes.trim()} (${split.percentage}% split)`
          : `${split.percentage}% unified savings split`,
        createdAt: now,
        updatedAt: now,
      });
    }
  });

  if (created.length === 0) {
    throw new Error('Deposit amount is too small to allocate across splits.');
  }

  await db.savingsTransactions.bulkAdd(created);
  notifyLocalSync('finance');
  void pushSavingsTransactionsToCloud(created).catch((err) =>
    console.warn('Cloud split savings sync skipped:', err)
  );
  return created;
}

export async function updateSavingsTransaction(
  id: string,
  input: Partial<Omit<SavingsTransaction, 'id' | 'transactionCode' | 'createdAt'>>
): Promise<void> {
  const existing = await db.savingsTransactions.get(id);
  if (!existing) throw new Error('Savings transaction not found.');

  const next: SavingsTransaction = {
    ...existing,
    ...input,
    notes: (input.notes ?? existing.notes ?? '').trim(),
    updatedAt: new Date().toISOString(),
  };

  assertPositiveAmount(next.amount);
  assertValidDate(next.date);
  await db.savingsTransactions.put(next);
  notifyLocalSync('finance');
  void pushSavingsTransactionsToCloud([next]).catch((err) =>
    console.warn('Cloud savings update sync skipped:', err)
  );
}

export async function deleteSavingsTransaction(id: string): Promise<void> {
  await db.savingsTransactions.delete(id);
  notifyLocalSync('finance');
  void deleteSavingsTransactionFromCloud(id).catch((err) =>
    console.warn('Cloud savings delete sync skipped:', err)
  );
}

// --- Creditors & Debt Management ---
export async function addCreditor(input: {
  name: string;
  category: CreditorCategory;
  contact?: string;
  originalAmount: number;
  interestRate?: number;
  dueDate?: string;
  notes?: string;
}): Promise<CreditorRecord> {
  assertRequiredText(input.name, 'Creditor name');
  assertRequiredText(input.category, 'Category');
  if (!Number.isFinite(input.originalAmount) || input.originalAmount < 0) {
    throw new Error('Amount owed cannot be negative.');
  }
  const interestRate = Number(input.interestRate ?? 0);
  if (!Number.isFinite(interestRate) || interestRate < 0) {
    throw new Error('Interest rate cannot be negative.');
  }
  const dueDate = input.dueDate?.trim() || '';
  if (dueDate) {
    assertValidDate(dueDate);
  }

  const now = new Date().toISOString();
  const record: CreditorRecord = {
    id: generateId('crd'),
    creditorCode: generateTransactionCode('CRD'),
    name: input.name.trim(),
    category: input.category,
    contact: input.contact?.trim() || '',
    originalAmount: input.originalAmount,
    interestRate,
    dueDate,
    notes: input.notes?.trim() || '',
    createdAt: now,
    updatedAt: now,
  };

  await db.creditors.add(record);
  notifyLocalSync('finance');
  void pushCreditorToCloud(record).catch((err) =>
    console.warn('Cloud creditor sync skipped:', err)
  );
  return record;
}

export async function updateCreditor(
  id: string,
  input: Partial<Omit<CreditorRecord, 'id' | 'creditorCode' | 'createdAt'>>
): Promise<void> {
  const existing = await db.creditors.get(id);
  if (!existing) throw new Error('Creditor not found.');

  const next: CreditorRecord = {
    ...existing,
    ...input,
    name: (input.name ?? existing.name).trim(),
    contact: (input.contact ?? existing.contact ?? '').trim(),
    dueDate: (input.dueDate ?? existing.dueDate ?? '').trim(),
    notes: (input.notes ?? existing.notes ?? '').trim(),
    updatedAt: new Date().toISOString(),
  };

  assertRequiredText(next.name, 'Creditor name');
  assertRequiredText(next.category, 'Category');
  if (!Number.isFinite(next.originalAmount) || next.originalAmount < 0) {
    throw new Error('Amount owed cannot be negative.');
  }
  if (!Number.isFinite(next.interestRate) || next.interestRate < 0) {
    throw new Error('Interest rate cannot be negative.');
  }
  if (next.dueDate) {
    assertValidDate(next.dueDate);
  }

  await db.creditors.put(next);
  notifyLocalSync('finance');
  void pushCreditorToCloud(next).catch((err) =>
    console.warn('Cloud creditor update sync skipped:', err)
  );
}

export async function deleteCreditor(id: string): Promise<void> {
  const linkedTxs = await db.creditorTransactions
    .where('creditorId')
    .equals(id)
    .toArray();

  await db.transaction('rw', [db.creditors, db.creditorTransactions], async () => {
    for (const tx of linkedTxs) {
      await db.creditorTransactions.delete(tx.id);
    }
    await db.creditors.delete(id);
  });

  notifyLocalSync('finance');
  for (const tx of linkedTxs) {
    void deleteCreditorTransactionFromCloud(tx.id).catch((err) =>
      console.warn('Cloud creditor tx delete sync skipped:', err)
    );
  }
  void deleteCreditorFromCloud(id).catch((err) =>
    console.warn('Cloud creditor delete sync skipped:', err)
  );
}

export async function addCreditorTransaction(input: {
  creditorId: string;
  type: 'repayment' | 'borrowing';
  amount: number;
  date: string;
  paymentMethod: PaymentMethod;
  notes?: string;
  recordAsExpense?: boolean;
  expenseCategory?: string;
}): Promise<CreditorTransaction> {
  assertRequiredText(input.creditorId, 'Creditor');
  assertPositiveAmount(input.amount);
  assertValidDate(input.date);

  const creditor = await db.creditors.get(input.creditorId);
  if (!creditor) throw new Error('Creditor not found.');

  let linkedExpenseId: string | undefined;
  if (input.type === 'repayment' && input.recordAsExpense) {
    const exp = await addExpense({
      description: `Debt repayment — ${creditor.name}`,
      amount: input.amount,
      category: input.expenseCategory?.trim() || 'Debt Repayment',
      date: input.date,
      paymentMethod: input.paymentMethod,
      notes: input.notes?.trim()
        ? `${input.notes.trim()} (${creditor.creditorCode})`
        : `Creditor ${creditor.creditorCode}`,
    });
    linkedExpenseId = exp.id;
  }

  const now = new Date().toISOString();
  const record: CreditorTransaction = {
    id: generateId('crp'),
    transactionCode: generateTransactionCode('CRP'),
    creditorId: input.creditorId,
    type: input.type,
    amount: input.amount,
    date: input.date,
    paymentMethod: input.paymentMethod,
    linkedExpenseId,
    notes: input.notes?.trim() || '',
    createdAt: now,
    updatedAt: now,
  };

  await db.creditorTransactions.add(record);
  notifyLocalSync('finance');
  void pushCreditorTransactionToCloud(record).catch((err) =>
    console.warn('Cloud creditor tx sync skipped:', err)
  );
  return record;
}

export async function deleteCreditorTransaction(id: string): Promise<void> {
  const existing = await db.creditorTransactions.get(id);
  if (!existing) return;

  await db.creditorTransactions.delete(id);
  notifyLocalSync('finance');
  void deleteCreditorTransactionFromCloud(id).catch((err) =>
    console.warn('Cloud creditor tx delete sync skipped:', err)
  );

  if (existing.linkedExpenseId) {
    await deleteExpense(existing.linkedExpenseId);
  }
}
