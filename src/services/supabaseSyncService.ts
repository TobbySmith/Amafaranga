import type { RealtimeChannel } from '@supabase/supabase-js';
import { db, reconcileUnifiedSavingsGoals } from '../database/db';
import { UNIFIED_SAVINGS_BUCKETS } from '../database/schema';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  AppPreferences,
  BudgetCategory,
  CreditorCategory,
  CreditorRecord,
  CreditorTransaction,
  CurrencyCode,
  ExpenseRecord,
  IncomeCategory,
  IncomeRecord,
  MonthlyBudgetOverride,
  PaymentMethod,
  SalaryConfig,
  SavingsGoal,
  SavingsTransaction,
} from '../types/finance';
import { loadPreferences, savePreferences } from '../utils/preferences';
import { notifyLocalSync } from '../utils/syncChannel';

const BUCKET_LOCAL_TO_KEY: Record<string, 'personal' | 'emergency_fund' | 'entertainment'> = {
  goal_default_personal: 'personal',
  goal_default_emergency: 'emergency_fund',
  goal_default_entertainment: 'entertainment',
};

const BUCKET_KEY_TO_LOCAL: Record<string, string> = {
  personal: 'goal_default_personal',
  emergency_fund: 'goal_default_emergency',
  entertainment: 'goal_default_entertainment',
};

function toRemoteSavingsGoalId(userId: string, localGoalId: string): string {
  const key = BUCKET_LOCAL_TO_KEY[localGoalId] ?? 'personal';
  const suffix = key === 'emergency_fund' ? 'emergency' : key;
  return `${userId}_${suffix}`;
}

function toLocalSavingsGoalId(remoteGoalId: string, bucketKey?: string): string {
  if (bucketKey && BUCKET_KEY_TO_LOCAL[bucketKey]) {
    return BUCKET_KEY_TO_LOCAL[bucketKey];
  }
  if (remoteGoalId.endsWith('_emergency')) return 'goal_default_emergency';
  if (remoteGoalId.endsWith('_entertainment')) return 'goal_default_entertainment';
  if (remoteGoalId.endsWith('_personal')) return 'goal_default_personal';
  return BUCKET_LOCAL_TO_KEY[remoteGoalId] ? remoteGoalId : 'goal_default_personal';
}

function toRemoteId(userId: string, localId: string): string {
  const prefix = `${userId}::`;
  return localId.startsWith(prefix) ? localId : `${prefix}${localId}`;
}

function toLocalId(userId: string, remoteId: string): string {
  const prefix = `${userId}::`;
  return remoteId.startsWith(prefix) ? remoteId.slice(prefix.length) : remoteId;
}

export type CloudMutationEvent =
  | { state: 'syncing' }
  | { state: 'synced'; at: string }
  | { state: 'error'; message: string };

type CloudStatusListener = (event: CloudMutationEvent) => void;
const cloudStatusListeners = new Set<CloudStatusListener>();

export function subscribeCloudSyncStatus(
  listener: CloudStatusListener
): () => void {
  cloudStatusListeners.add(listener);
  return () => {
    cloudStatusListeners.delete(listener);
  };
}

function emitCloudStatus(event: CloudMutationEvent): void {
  for (const listener of cloudStatusListeners) {
    try {
      listener(event);
    } catch {
      // Ignore listener errors
    }
  }
}

const CLIENT_INSTANCE_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `cli_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

let activeBroadcastChannel: RealtimeChannel | null = null;
let broadcastSubscribed = false;

const PENDING_DELETES_KEY = 'amafaranga_pending_deletes_v1';
const PREFS_DIRTY_KEY = 'amafaranga_prefs_dirty_v1';

interface PendingCloudDelete {
  table:
    | 'salary_configs'
    | 'income_transactions'
    | 'expense_transactions'
    | 'budget_categories'
    | 'monthly_budgets'
    | 'savings_transactions'
    | 'creditors'
    | 'creditor_transactions';
  id: string;
}

function readPendingDeletes(): PendingCloudDelete[] {
  try {
    const raw = window.localStorage.getItem(PENDING_DELETES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePendingDeletes(items: PendingCloudDelete[]): void {
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(PENDING_DELETES_KEY);
    } else {
      window.localStorage.setItem(PENDING_DELETES_KEY, JSON.stringify(items));
    }
  } catch {
    // Ignore storage errors
  }
}

export function queueCloudDelete(
  table: PendingCloudDelete['table'],
  localId: string
): void {
  const existing = readPendingDeletes();
  if (existing.some((item) => item.table === table && item.id === localId)) {
    return;
  }
  existing.push({ table, id: localId });
  writePendingDeletes(existing);
}

export function markPreferencesDirty(dirty = true): void {
  try {
    if (dirty) {
      window.localStorage.setItem(PREFS_DIRTY_KEY, '1');
    } else {
      window.localStorage.removeItem(PREFS_DIRTY_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function isPreferencesDirty(): boolean {
  try {
    return window.localStorage.getItem(PREFS_DIRTY_KEY) === '1';
  } catch {
    return false;
  }
}

async function flushPendingCloudDeletes(userId: string): Promise<void> {
  if (!supabase) return;
  const pending = readPendingDeletes();
  if (pending.length === 0) return;

  const remaining: PendingCloudDelete[] = [];
  for (const item of pending) {
    try {
      const remoteId = toRemoteId(userId, item.id);
      if (item.table === 'budget_categories') {
        await supabase
          .from('monthly_budgets')
          .delete()
          .eq('user_id', userId)
          .eq('category_id', remoteId);
      }
      const { error } = await supabase
        .from(item.table)
        .delete()
        .eq('user_id', userId)
        .eq('id', remoteId);
      if (error) {
        remaining.push(item);
      }
    } catch {
      remaining.push(item);
    }
  }
  writePendingDeletes(remaining);
}

async function runCloudMutation(
  _table: string,
  op: (userId: string) => PromiseLike<{ error: { message: string } | null }>
): Promise<void> {
  const userId = await getAuthenticatedUserId();
  if (!userId || !supabase) return;
  const { error } = await op(userId);
  if (error) {
    emitCloudStatus({ state: 'error', message: error.message });
    throw new Error(error.message);
  }
  emitCloudStatus({ state: 'synced', at: new Date().toISOString() });
}

async function getAuthenticatedUserId(): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

// --- Row Mappers ---
function mapRemoteSalary(userId: string, row: Record<string, unknown>): SalaryConfig {
  return {
    id: toLocalId(userId, String(row.id)),
    monthKey: String(row.month_key),
    expectedSalary: Number(row.expected_salary ?? 0),
    payDay: Number(row.pay_day ?? 25),
    notes: String(row.notes ?? ''),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapLocalSalary(userId: string, item: SalaryConfig) {
  return {
    id: toRemoteId(userId, item.id),
    user_id: userId,
    month_key: item.monthKey,
    expected_salary: item.expectedSalary,
    pay_day: item.payDay,
    notes: item.notes ?? '',
    updated_at: item.updatedAt,
  };
}

function mapRemoteIncome(userId: string, row: Record<string, unknown>): IncomeRecord {
  return {
    id: toLocalId(userId, String(row.id)),
    transactionCode: String(row.transaction_code),
    description: String(row.description),
    amount: Number(row.amount),
    category: String(row.category) as IncomeCategory,
    date: String(row.date),
    paymentMethod: String(row.payment_method) as PaymentMethod,
    notes: String(row.notes ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapLocalIncome(userId: string, item: IncomeRecord) {
  return {
    id: toRemoteId(userId, item.id),
    user_id: userId,
    transaction_code: item.transactionCode,
    description: item.description,
    amount: item.amount,
    category: item.category,
    date: item.date,
    payment_method: item.paymentMethod,
    notes: item.notes ?? '',
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  };
}

function mapRemoteCategory(userId: string, row: Record<string, unknown>): BudgetCategory {
  return {
    id: toLocalId(userId, String(row.id)),
    name: String(row.name),
    monthlyLimit: Number(row.monthly_limit ?? 0),
    color: String(row.color ?? '#D4AF37'),
    isDefault: Boolean(row.is_default),
    sortOrder: Number(row.sort_order ?? 0),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapLocalCategory(userId: string, item: BudgetCategory) {
  return {
    id: toRemoteId(userId, item.id),
    user_id: userId,
    name: item.name,
    monthly_limit: item.monthlyLimit,
    color: item.color,
    is_default: item.isDefault,
    sort_order: item.sortOrder,
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  };
}

function mapRemoteExpense(userId: string, row: Record<string, unknown>): ExpenseRecord {
  return {
    id: toLocalId(userId, String(row.id)),
    transactionCode: String(row.transaction_code),
    description: String(row.description),
    amount: Number(row.amount),
    category: String(row.category),
    date: String(row.date),
    paymentMethod: String(row.payment_method) as PaymentMethod,
    notes: String(row.notes ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapLocalExpense(userId: string, item: ExpenseRecord) {
  return {
    id: toRemoteId(userId, item.id),
    user_id: userId,
    transaction_code: item.transactionCode,
    description: item.description,
    amount: item.amount,
    category: item.category,
    date: item.date,
    payment_method: item.paymentMethod,
    notes: item.notes ?? '',
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  };
}

function mapRemoteMonthlyBudget(
  userId: string,
  row: Record<string, unknown>
): MonthlyBudgetOverride {
  return {
    id: toLocalId(userId, String(row.id)),
    monthKey: String(row.month_key),
    categoryId: toLocalId(userId, String(row.category_id)),
    limitAmount: Number(row.limit_amount ?? 0),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapLocalMonthlyBudget(userId: string, item: MonthlyBudgetOverride) {
  return {
    id: toRemoteId(userId, item.id),
    user_id: userId,
    month_key: item.monthKey,
    category_id: toRemoteId(userId, item.categoryId),
    limit_amount: item.limitAmount,
    updated_at: item.updatedAt,
  };
}

function mapRemoteSavingsGoal(row: Record<string, unknown>): SavingsGoal {
  const bucketKey = String(row.bucket_key ?? 'personal');
  const localId = toLocalSavingsGoalId(String(row.id), bucketKey);
  const bucketMeta =
    UNIFIED_SAVINGS_BUCKETS.find((b) => b.id === localId) ??
    UNIFIED_SAVINGS_BUCKETS[0];
  return {
    id: localId,
    name: bucketMeta.name,
    category: bucketMeta.category,
    targetAmount: Number(row.target_amount ?? 0),
    plannedMonthlyContribution: Number(row.planned_monthly_contribution ?? 0),
    contributionType:
      row.contribution_type === 'flexible' ? 'flexible' : 'fixed',
    isDefault: true,
    notes: String(row.notes ?? bucketMeta.description),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapLocalSavingsGoal(userId: string, item: SavingsGoal) {
  const bucketKey = BUCKET_LOCAL_TO_KEY[item.id] ?? 'personal';
  const bucketMeta =
    UNIFIED_SAVINGS_BUCKETS.find((b) => b.id === item.id) ??
    UNIFIED_SAVINGS_BUCKETS[0];
  return {
    id: toRemoteSavingsGoalId(userId, item.id),
    user_id: userId,
    bucket_key: bucketKey,
    name: bucketMeta.name,
    target_amount: item.targetAmount,
    planned_monthly_contribution: item.plannedMonthlyContribution,
    contribution_type: item.contributionType,
    notes: item.notes ?? '',
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  };
}

function mapRemoteSavingsTx(
  userId: string,
  row: Record<string, unknown>
): SavingsTransaction {
  return {
    id: toLocalId(userId, String(row.id)),
    transactionCode: String(row.transaction_code),
    goalId: toLocalSavingsGoalId(String(row.goal_id)),
    type: row.type === 'withdrawal' ? 'withdrawal' : 'contribution',
    amount: Number(row.amount),
    date: String(row.date),
    paymentMethod: String(row.payment_method) as PaymentMethod,
    notes: String(row.notes ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapLocalSavingsTx(userId: string, item: SavingsTransaction) {
  return {
    id: toRemoteId(userId, item.id),
    user_id: userId,
    transaction_code: item.transactionCode,
    goal_id: toRemoteSavingsGoalId(userId, item.goalId),
    type: item.type,
    amount: item.amount,
    date: item.date,
    payment_method: item.paymentMethod,
    notes: item.notes ?? '',
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  };
}

function mapRemoteCreditor(
  userId: string,
  row: Record<string, unknown>
): CreditorRecord {
  return {
    id: toLocalId(userId, String(row.id)),
    creditorCode: String(row.creditor_code ?? ''),
    name: String(row.name ?? ''),
    category: String(row.category ?? 'Other') as CreditorCategory,
    contact: String(row.contact ?? ''),
    originalAmount: Number(row.original_amount ?? 0),
    interestRate: Number(row.interest_rate ?? 0),
    dueDate: String(row.due_date ?? ''),
    notes: String(row.notes ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapLocalCreditor(userId: string, item: CreditorRecord) {
  return {
    id: toRemoteId(userId, item.id),
    user_id: userId,
    creditor_code: item.creditorCode,
    name: item.name,
    category: item.category,
    contact: item.contact ?? '',
    original_amount: item.originalAmount,
    interest_rate: item.interestRate ?? 0,
    due_date: item.dueDate ?? '',
    notes: item.notes ?? '',
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  };
}

function mapRemoteCreditorTx(
  userId: string,
  row: Record<string, unknown>
): CreditorTransaction {
  const linked = String(row.linked_expense_id ?? '');
  return {
    id: toLocalId(userId, String(row.id)),
    transactionCode: String(row.transaction_code ?? ''),
    creditorId: toLocalId(userId, String(row.creditor_id ?? '')),
    type: row.type === 'borrowing' ? 'borrowing' : 'repayment',
    amount: Number(row.amount ?? 0),
    date: String(row.date),
    paymentMethod: String(row.payment_method ?? 'Other') as PaymentMethod,
    linkedExpenseId: linked ? toLocalId(userId, linked) : undefined,
    notes: String(row.notes ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapLocalCreditorTx(userId: string, item: CreditorTransaction) {
  return {
    id: toRemoteId(userId, item.id),
    user_id: userId,
    transaction_code: item.transactionCode,
    creditor_id: toRemoteId(userId, item.creditorId),
    type: item.type,
    amount: item.amount,
    date: item.date,
    payment_method: item.paymentMethod,
    linked_expense_id: item.linkedExpenseId
      ? toRemoteId(userId, item.linkedExpenseId)
      : '',
    notes: item.notes ?? '',
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  };
}

// --- Outbound Push Helpers (local Dexie already committed; errors surface to sync status) ---
export async function pushSalaryConfigToCloud(item: SalaryConfig): Promise<void> {
  await runCloudMutation('salary_configs', async (userId) => {
    const existingRes = await supabase!
      .from('salary_configs')
      .select('id')
      .eq('user_id', userId)
      .eq('month_key', item.monthKey)
      .maybeSingle();
    if (existingRes.error) return existingRes;

    const payload = mapLocalSalary(userId, item);
    if (existingRes.data?.id) {
      const { id: _ignoreId, user_id: _ignoreUid, ...patch } = payload;
      return supabase!
        .from('salary_configs')
        .update(patch)
        .eq('id', existingRes.data.id)
        .eq('user_id', userId);
    }
    return supabase!
      .from('salary_configs')
      .upsert(payload, { onConflict: 'user_id,month_key' });
  });
}

export async function pushIncomeToCloud(item: IncomeRecord): Promise<void> {
  await runCloudMutation('income_transactions', (userId) =>
    supabase!.from('income_transactions').upsert(mapLocalIncome(userId, item))
  );
}

export async function deleteIncomeFromCloud(localId: string): Promise<void> {
  await runCloudMutation('income_transactions', (userId) =>
    supabase!
      .from('income_transactions')
      .delete()
      .eq('user_id', userId)
      .eq('id', toRemoteId(userId, localId))
  );
}

export async function pushExpenseToCloud(item: ExpenseRecord): Promise<void> {
  await runCloudMutation('expense_transactions', (userId) =>
    supabase!.from('expense_transactions').upsert(mapLocalExpense(userId, item))
  );
}

export async function pushExpenseBatchToCloud(
  items: ExpenseRecord[]
): Promise<void> {
  if (items.length === 0) return;
  await runCloudMutation('expense_transactions', (userId) =>
    supabase!
      .from('expense_transactions')
      .upsert(items.map((item) => mapLocalExpense(userId, item)))
  );
}

export async function deleteExpenseFromCloud(localId: string): Promise<void> {
  await runCloudMutation('expense_transactions', (userId) =>
    supabase!
      .from('expense_transactions')
      .delete()
      .eq('user_id', userId)
      .eq('id', toRemoteId(userId, localId))
  );
}

export async function pushBudgetCategoryToCloud(item: BudgetCategory): Promise<void> {
  await runCloudMutation('budget_categories', async (userId) => {
    const existingRes = await supabase!
      .from('budget_categories')
      .select('id')
      .eq('user_id', userId)
      .eq('id', toRemoteId(userId, item.id))
      .maybeSingle();
    if (existingRes.error) return existingRes;

    const payload = mapLocalCategory(userId, item);
    if (existingRes.data?.id) {
      const { id: _ignoreId, user_id: _ignoreUid, ...patch } = payload;
      return supabase!
        .from('budget_categories')
        .update(patch)
        .eq('id', existingRes.data.id)
        .eq('user_id', userId);
    }

    const byNameRes = await supabase!
      .from('budget_categories')
      .select('id')
      .eq('user_id', userId)
      .ilike('name', item.name)
      .maybeSingle();
    if (byNameRes.error) return byNameRes;
    if (byNameRes.data?.id) {
      const { id: _ignoreId, user_id: _ignoreUid, ...patch } = payload;
      return supabase!
        .from('budget_categories')
        .update(patch)
        .eq('id', byNameRes.data.id)
        .eq('user_id', userId);
    }

    return supabase!
      .from('budget_categories')
      .upsert(payload, { onConflict: 'user_id,name' });
  });
}

export async function deleteBudgetCategoryFromCloud(localId: string): Promise<void> {
  await runCloudMutation('budget_categories', (userId) =>
    supabase!
      .from('budget_categories')
      .delete()
      .eq('user_id', userId)
      .eq('id', toRemoteId(userId, localId))
  );
}

export async function pushMonthlyBudgetToCloud(
  item: MonthlyBudgetOverride
): Promise<void> {
  await runCloudMutation('monthly_budgets', async (userId) => {
    const localCat = await db.budgetCategories.get(item.categoryId);
    let remoteCategoryId = toRemoteId(userId, item.categoryId);

    // Ensure remote category exists and resolve its canonical remote ID so FK never fails
    if (localCat) {
      const catById = await supabase!
        .from('budget_categories')
        .select('id')
        .eq('user_id', userId)
        .eq('id', remoteCategoryId)
        .maybeSingle();
      if (catById.error) return catById;

      if (catById.data?.id) {
        remoteCategoryId = String(catById.data.id);
      } else {
        const catByName = await supabase!
          .from('budget_categories')
          .select('id')
          .eq('user_id', userId)
          .ilike('name', localCat.name)
          .maybeSingle();
        if (catByName.error) return catByName;

        if (catByName.data?.id) {
          remoteCategoryId = String(catByName.data.id);
        } else {
          const createdCat = await supabase!
            .from('budget_categories')
            .upsert(mapLocalCategory(userId, localCat), {
              onConflict: 'user_id,name',
            })
            .select('id')
            .maybeSingle();
          if (createdCat.error) return createdCat;
          if (createdCat.data?.id) {
            remoteCategoryId = String(createdCat.data.id);
          }
        }
      }
    }

    const existingOverride = await supabase!
      .from('monthly_budgets')
      .select('id')
      .eq('user_id', userId)
      .eq('month_key', item.monthKey)
      .eq('category_id', remoteCategoryId)
      .maybeSingle();
    if (existingOverride.error) return existingOverride;

    const payload = {
      ...mapLocalMonthlyBudget(userId, item),
      category_id: remoteCategoryId,
    };

    if (existingOverride.data?.id) {
      return supabase!
        .from('monthly_budgets')
        .update({
          limit_amount: payload.limit_amount,
          updated_at: payload.updated_at,
        })
        .eq('id', existingOverride.data.id)
        .eq('user_id', userId);
    }

    return supabase!
      .from('monthly_budgets')
      .upsert(payload, { onConflict: 'user_id,month_key,category_id' });
  });
}

export async function pushSavingsGoalToCloud(item: SavingsGoal): Promise<void> {
  await runCloudMutation('savings_goals', (userId) =>
    supabase!
      .from('savings_goals')
      .upsert(mapLocalSavingsGoal(userId, item), { onConflict: 'user_id,bucket_key' })
  );
}

export async function pushSavingsTransactionsToCloud(
  items: SavingsTransaction[]
): Promise<void> {
  if (items.length === 0) return;
  await runCloudMutation('savings_transactions', (userId) =>
    supabase!
      .from('savings_transactions')
      .upsert(items.map((item) => mapLocalSavingsTx(userId, item)))
  );
}

export async function deleteSavingsTransactionFromCloud(
  localId: string
): Promise<void> {
  await runCloudMutation('savings_transactions', (userId) =>
    supabase!
      .from('savings_transactions')
      .delete()
      .eq('user_id', userId)
      .eq('id', toRemoteId(userId, localId))
  );
}

export async function pushCreditorToCloud(item: CreditorRecord): Promise<void> {
  await runCloudMutation('creditors', (userId) =>
    supabase!.from('creditors').upsert(mapLocalCreditor(userId, item))
  );
}

export async function deleteCreditorFromCloud(localId: string): Promise<void> {
  await runCloudMutation('creditors', (userId) =>
    supabase!
      .from('creditors')
      .delete()
      .eq('user_id', userId)
      .eq('id', toRemoteId(userId, localId))
  );
}

export async function pushCreditorTransactionToCloud(
  item: CreditorTransaction
): Promise<void> {
  await runCloudMutation('creditor_transactions', (userId) =>
    supabase!
      .from('creditor_transactions')
      .upsert(mapLocalCreditorTx(userId, item))
  );
}

export async function deleteCreditorTransactionFromCloud(
  localId: string
): Promise<void> {
  await runCloudMutation('creditor_transactions', (userId) =>
    supabase!
      .from('creditor_transactions')
      .delete()
      .eq('user_id', userId)
      .eq('id', toRemoteId(userId, localId))
  );
}

export async function pushPreferencesToCloud(prefs: AppPreferences): Promise<void> {
  await runCloudMutation('user_preferences', (userId) =>
    supabase!.from('user_preferences').upsert(
      {
        user_id: userId,
        theme: prefs.theme,
        currency: prefs.currency,
        budget_warning_threshold: prefs.budgetWarningThreshold,
        budget_alerts_enabled: prefs.budgetAlertsEnabled,
        budget_exceed_alerts_enabled: prefs.budgetExceedAlertsEnabled,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    )
  );
}

export async function clearAllCloudData(): Promise<void> {
  const userId = await getAuthenticatedUserId();
  if (!userId || !supabase) return;
  await Promise.allSettled([
    supabase.from('creditor_transactions').delete().eq('user_id', userId),
    supabase.from('creditors').delete().eq('user_id', userId),
    supabase.from('savings_transactions').delete().eq('user_id', userId),
    supabase.from('monthly_budgets').delete().eq('user_id', userId),
    supabase.from('expense_transactions').delete().eq('user_id', userId),
    supabase.from('income_transactions').delete().eq('user_id', userId),
    supabase.from('salary_configs').delete().eq('user_id', userId),
    supabase.from('budget_categories').delete().eq('user_id', userId),
  ]);
}

// --- Full Bidirectional Merge & Initial Sync ---
export async function syncAllWithSupabase(userId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;

  await reconcileUnifiedSavingsGoals();
  await flushPendingCloudDeletes(userId);

  const [
    salRes,
    incRes,
    catRes,
    expRes,
    budRes,
    goalRes,
    savRes,
    prefRes,
  ] = await Promise.all([
    supabase.from('salary_configs').select('*').eq('user_id', userId),
    supabase.from('income_transactions').select('*').eq('user_id', userId),
    supabase.from('budget_categories').select('*').eq('user_id', userId),
    supabase.from('expense_transactions').select('*').eq('user_id', userId),
    supabase.from('monthly_budgets').select('*').eq('user_id', userId),
    supabase.from('savings_goals').select('*').eq('user_id', userId),
    supabase.from('savings_transactions').select('*').eq('user_id', userId),
    supabase.from('user_preferences').select('*').eq('user_id', userId).maybeSingle(),
  ]);

  const firstErr =
    salRes.error ||
    incRes.error ||
    catRes.error ||
    expRes.error ||
    budRes.error ||
    goalRes.error ||
    savRes.error ||
    prefRes.error;
  if (firstErr) {
    throw new Error(firstErr.message);
  }

  const remoteSalaries = (salRes.data ?? []).map((r) => mapRemoteSalary(userId, r));
  const remoteIncome = (incRes.data ?? []).map((r) => mapRemoteIncome(userId, r));
  const remoteCats = (catRes.data ?? []).map((r) => mapRemoteCategory(userId, r));
  const remoteExpenses = (expRes.data ?? []).map((r) => mapRemoteExpense(userId, r));
  const remoteBudgets = (budRes.data ?? []).map((r) =>
    mapRemoteMonthlyBudget(userId, r)
  );
  const remoteGoals = (goalRes.data ?? []).map((r) => mapRemoteSavingsGoal(r));
  const remoteSavings = (savRes.data ?? []).map((r) =>
    mapRemoteSavingsTx(userId, r)
  );

  const [
    localSalaries,
    localIncome,
    localCats,
    localExpenses,
    localBudgets,
    localGoals,
    localSavings,
  ] = await Promise.all([
    db.salaryConfigs.toArray(),
    db.incomeTransactions.toArray(),
    db.budgetCategories.toArray(),
    db.expenseTransactions.toArray(),
    db.monthlyBudgets.toArray(),
    db.savingsGoals.toArray(),
    db.savingsTransactions.toArray(),
  ]);

  // 1. Merge Savings Goals first (so FK goal_id exists remotely before pushing savings_transactions)
  const localGoalMap = new Map(localGoals.map((g) => [g.id, g]));
  const remoteGoalMap = new Map(remoteGoals.map((g) => [g.id, g]));
  const goalsToPush: SavingsGoal[] = [];
  const goalsToLocal: SavingsGoal[] = [];

  for (const bucket of UNIFIED_SAVINGS_BUCKETS) {
    const loc = localGoalMap.get(bucket.id);
    const rem = remoteGoalMap.get(bucket.id);
    if (rem && loc) {
      if (rem.updatedAt > loc.updatedAt) {
        goalsToLocal.push(rem);
      } else if (
        loc.updatedAt > rem.updatedAt &&
        (loc.targetAmount > 0 || loc.plannedMonthlyContribution > 0)
      ) {
        goalsToPush.push(loc);
      }
    } else if (rem && !loc) {
      goalsToLocal.push(rem);
    } else if (loc && !rem) {
      goalsToPush.push(loc);
    }
  }
  if (goalsToLocal.length > 0) await db.savingsGoals.bulkPut(goalsToLocal);
  if (goalsToPush.length > 0) {
    const { error } = await supabase
      .from('savings_goals')
      .upsert(goalsToPush.map((g) => mapLocalSavingsGoal(userId, g)), {
        onConflict: 'user_id,bucket_key',
      });
    if (error) throw new Error(error.message);
  }

  let pushedAnything = false;

  // 2. Merge Budget Categories by lowercase name (keeping canonical remote IDs so FKs stay valid)
  const catsToLocal: BudgetCategory[] = [];
  const catsToPush: BudgetCategory[] = [];
  const catIdsToDeleteLocally: string[] = [];
  const localCatIdRemap = new Map<string, string>();
  const localCatByName = new Map(
    localCats.map((c) => [c.name.toLowerCase(), c])
  );
  const remoteCatByName = new Map(
    remoteCats.map((c) => [c.name.toLowerCase(), c])
  );

  for (const rem of remoteCats) {
    const loc = localCatByName.get(rem.name.toLowerCase());
    if (loc && loc.id !== rem.id) {
      localCatIdRemap.set(loc.id, rem.id);
      catIdsToDeleteLocally.push(loc.id);
    }
    if (!loc || rem.updatedAt > loc.updatedAt) {
      catsToLocal.push(rem);
    }
  }
  for (const loc of localCats) {
    const rem = remoteCatByName.get(loc.name.toLowerCase());
    if (!rem) {
      catsToPush.push(loc);
    } else if (loc.updatedAt > rem.updatedAt) {
      // Preserve remote primary key ID to prevent monthly_budgets FK collisions
      catsToPush.push({ ...loc, id: rem.id });
    }
  }
  if (catIdsToDeleteLocally.length > 0) {
    await db.budgetCategories.bulkDelete(catIdsToDeleteLocally);
  }
  if (catsToLocal.length > 0) await db.budgetCategories.bulkPut(catsToLocal);
  if (catsToPush.length > 0) {
    const { error } = await supabase
      .from('budget_categories')
      .upsert(catsToPush.map((c) => mapLocalCategory(userId, c)), {
        onConflict: 'user_id,name',
      });
    if (error) throw new Error(error.message);
    pushedAnything = true;
  }

  // Normalize any local monthly_budgets pointing to a remapped category ID
  let normalizedLocalBudgets = localBudgets;
  if (localCatIdRemap.size > 0) {
    const remappedRows: MonthlyBudgetOverride[] = [];
    normalizedLocalBudgets = localBudgets.map((b) => {
      const nextCatId = localCatIdRemap.get(b.categoryId);
      if (!nextCatId) return b;
      const updated = { ...b, categoryId: nextCatId };
      remappedRows.push(updated);
      return updated;
    });
    if (remappedRows.length > 0) {
      await db.monthlyBudgets.bulkPut(remappedRows);
    }
  }

  // Helper for LWW merge by ID
  async function mergeTable<T extends { id: string; updatedAt: string }>(
    localRows: T[],
    remoteRows: T[],
    putLocal: (rows: T[]) => Promise<unknown>,
    pushRemote: (rows: T[]) => Promise<{ error: { message: string } | null }>
  ) {
    const localMap = new Map(localRows.map((r) => [r.id, r]));
    const remoteMap = new Map(remoteRows.map((r) => [r.id, r]));
    const toLocal: T[] = [];
    const toPush: T[] = [];

    for (const rem of remoteRows) {
      const loc = localMap.get(rem.id);
      if (!loc || rem.updatedAt > loc.updatedAt) {
        toLocal.push(rem);
      }
    }
    for (const loc of localRows) {
      const rem = remoteMap.get(loc.id);
      if (!rem || loc.updatedAt > rem.updatedAt) {
        toPush.push(loc);
      }
    }

    if (toLocal.length > 0) await putLocal(toLocal);
    if (toPush.length > 0) {
      const { error } = await pushRemote(toPush);
      if (error) throw new Error(error.message);
      pushedAnything = true;
    }
  }

  // 3. Merge salary_configs by natural unique key (monthKey) and deduplicate stale local duplicates
  const mergeSalaryConfigs = async () => {
    const localByMonth = new Map<string, SalaryConfig>();
    const duplicateLocalIds: string[] = [];
    for (const loc of localSalaries) {
      const prev = localByMonth.get(loc.monthKey);
      if (!prev) {
        localByMonth.set(loc.monthKey, loc);
      } else if (loc.updatedAt >= prev.updatedAt) {
        duplicateLocalIds.push(prev.id);
        localByMonth.set(loc.monthKey, loc);
      } else {
        duplicateLocalIds.push(loc.id);
      }
    }
    const remoteByMonth = new Map(remoteSalaries.map((r) => [r.monthKey, r]));
    const toLocal: SalaryConfig[] = [];
    const toPush: SalaryConfig[] = [];

    for (const rem of remoteSalaries) {
      const loc = localByMonth.get(rem.monthKey);
      if (!loc || rem.updatedAt > loc.updatedAt) {
        if (loc && loc.id !== rem.id) duplicateLocalIds.push(loc.id);
        toLocal.push(rem);
      }
    }
    for (const loc of localByMonth.values()) {
      const rem = remoteByMonth.get(loc.monthKey);
      if (!rem) {
        toPush.push(loc);
      } else if (loc.updatedAt > rem.updatedAt) {
        // Keep remote ID to avoid primary-key conflict on unique (user_id, month_key)
        if (loc.id !== rem.id) duplicateLocalIds.push(loc.id);
        const canonical: SalaryConfig = { ...loc, id: rem.id };
        toLocal.push(canonical);
        toPush.push(canonical);
      }
    }
    if (duplicateLocalIds.length > 0) {
      await db.salaryConfigs.bulkDelete(Array.from(new Set(duplicateLocalIds)));
    }
    if (toLocal.length > 0) await db.salaryConfigs.bulkPut(toLocal);
    if (toPush.length > 0) {
      const { error } = await supabase!
        .from('salary_configs')
        .upsert(toPush.map((r) => mapLocalSalary(userId, r)), {
          onConflict: 'user_id,month_key',
        });
      if (error) throw new Error(error.message);
      pushedAnything = true;
    }
  };

  // 4. Merge monthly_budgets by natural unique key (monthKey + categoryId) and deduplicate
  const mergeMonthlyBudgets = async () => {
    const keyOf = (b: MonthlyBudgetOverride) => `${b.monthKey}::${b.categoryId}`;
    const localByKey = new Map<string, MonthlyBudgetOverride>();
    const duplicateLocalIds: string[] = [];
    for (const loc of normalizedLocalBudgets) {
      const k = keyOf(loc);
      const prev = localByKey.get(k);
      if (!prev) {
        localByKey.set(k, loc);
      } else if (loc.updatedAt >= prev.updatedAt) {
        duplicateLocalIds.push(prev.id);
        localByKey.set(k, loc);
      } else {
        duplicateLocalIds.push(loc.id);
      }
    }
    const remoteByKey = new Map(remoteBudgets.map((r) => [keyOf(r), r]));
    const toLocal: MonthlyBudgetOverride[] = [];
    const toPush: MonthlyBudgetOverride[] = [];

    for (const rem of remoteBudgets) {
      const loc = localByKey.get(keyOf(rem));
      if (!loc || rem.updatedAt > loc.updatedAt) {
        if (loc && loc.id !== rem.id) duplicateLocalIds.push(loc.id);
        toLocal.push(rem);
      }
    }
    for (const loc of localByKey.values()) {
      const rem = remoteByKey.get(keyOf(loc));
      if (!rem) {
        toPush.push(loc);
      } else if (loc.updatedAt > rem.updatedAt) {
        if (loc.id !== rem.id) duplicateLocalIds.push(loc.id);
        const canonical: MonthlyBudgetOverride = { ...loc, id: rem.id };
        toLocal.push(canonical);
        toPush.push(canonical);
      }
    }
    if (duplicateLocalIds.length > 0) {
      await db.monthlyBudgets.bulkDelete(Array.from(new Set(duplicateLocalIds)));
    }
    if (toLocal.length > 0) await db.monthlyBudgets.bulkPut(toLocal);
    if (toPush.length > 0) {
      const { error } = await supabase!
        .from('monthly_budgets')
        .upsert(toPush.map((r) => mapLocalMonthlyBudget(userId, r)), {
          onConflict: 'user_id,month_key,category_id',
        });
      if (error) throw new Error(error.message);
      pushedAnything = true;
    }
  };

  await Promise.all([
    mergeSalaryConfigs(),
    mergeTable(
      localIncome,
      remoteIncome,
      (rows) => db.incomeTransactions.bulkPut(rows),
      async (rows) =>
        await supabase!
          .from('income_transactions')
          .upsert(rows.map((r) => mapLocalIncome(userId, r)))
    ),
    mergeTable(
      localExpenses,
      remoteExpenses,
      (rows) => db.expenseTransactions.bulkPut(rows),
      async (rows) =>
        await supabase!
          .from('expense_transactions')
          .upsert(rows.map((r) => mapLocalExpense(userId, r)))
    ),
    mergeMonthlyBudgets(),
    mergeTable(
      localSavings,
      remoteSavings,
      (rows) => db.savingsTransactions.bulkPut(rows),
      async (rows) =>
        await supabase!
          .from('savings_transactions')
          .upsert(rows.map((r) => mapLocalSavingsTx(userId, r)))
    ),
  ]);

  // Sync Creditors & Creditor Transactions cleanly (graceful if user hasn't run SQL migration yet)
  try {
    const [crdRes, crpRes] = await Promise.all([
      supabase.from('creditors').select('*').eq('user_id', userId),
      supabase.from('creditor_transactions').select('*').eq('user_id', userId),
    ]);
    if (!crdRes.error && !crpRes.error) {
      const remoteCreditors = (crdRes.data ?? []).map((r) =>
        mapRemoteCreditor(userId, r)
      );
      const remoteCreditorTxs = (crpRes.data ?? []).map((r) =>
        mapRemoteCreditorTx(userId, r)
      );
      const [localCreditors, localCreditorTxs] = await Promise.all([
        db.creditors.toArray(),
        db.creditorTransactions.toArray(),
      ]);

      await mergeTable(
        localCreditors,
        remoteCreditors,
        (rows) => db.creditors.bulkPut(rows),
        async (rows) =>
          await supabase!
            .from('creditors')
            .upsert(rows.map((r) => mapLocalCreditor(userId, r)))
      );
      await mergeTable(
        localCreditorTxs,
        remoteCreditorTxs,
        (rows) => db.creditorTransactions.bulkPut(rows),
        async (rows) =>
          await supabase!
            .from('creditor_transactions')
            .upsert(rows.map((r) => mapLocalCreditorTx(userId, r)))
      );
    }
  } catch {
    // Skip creditor cloud sync if remote tables are not yet provisioned
  }

  if (isPreferencesDirty()) {
    const current = loadPreferences();
    const { error: prefPushErr } = await supabase
      .from('user_preferences')
      .upsert(
        {
          user_id: userId,
          theme: current.theme,
          currency: current.currency,
          budget_warning_threshold: current.budgetWarningThreshold,
          budget_alerts_enabled: current.budgetAlertsEnabled,
          budget_exceed_alerts_enabled: current.budgetExceedAlertsEnabled,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
    if (!prefPushErr) {
      markPreferencesDirty(false);
    }
  } else if (prefRes.data) {
    const current = loadPreferences();
    const merged: AppPreferences = {
      ...current,
      theme: prefRes.data.theme === 'dark' ? 'dark' : 'light',
      currency:
        prefRes.data.currency === 'USD' ||
        prefRes.data.currency === 'EUR' ||
        prefRes.data.currency === 'RWF'
          ? (prefRes.data.currency as CurrencyCode)
          : current.currency,
      budgetWarningThreshold: Number(
        prefRes.data.budget_warning_threshold ?? current.budgetWarningThreshold
      ),
      budgetAlertsEnabled: Boolean(
        prefRes.data.budget_alerts_enabled ?? current.budgetAlertsEnabled
      ),
      budgetExceedAlertsEnabled: Boolean(
        prefRes.data.budget_exceed_alerts_enabled ??
          current.budgetExceedAlertsEnabled
      ),
    };
    savePreferences(merged);
    notifyLocalSync('preferences', 'remote');
  }

  void pushedAnything;
  notifyLocalSync('finance', 'remote');
}

export async function syncCurrentUserIfSignedIn(): Promise<void> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return;
  await syncAllWithSupabase(userId);
}

// --- Real-Time Broadcast + Postgres Changes Subscription ---
export function subscribeSupabaseRealtime(
  userId: string,
  onSyncEvent?: () => void,
  onRemoteBroadcast?: () => void
): () => void {
  if (!isSupabaseConfigured || !supabase) return () => {};

  const client = supabase;

  // Ensure the Realtime WebSocket uses the current live access token
  void client.auth.getSession().then(({ data }) => {
    if (data.session?.access_token) {
      client.realtime.setAuth(data.session.access_token);
    }
  });

  const handleChange = async (
    table: string,
    eventType: string,
    newRow: Record<string, unknown>,
    oldRow: Record<string, unknown>
  ) => {
    try {
      if (eventType !== 'DELETE' && newRow.user_id && String(newRow.user_id) !== userId) {
        return;
      }
      if (eventType === 'DELETE') {
        const rawId = String(oldRow.id ?? '');
        if (!rawId) return;
        const localId = toLocalId(userId, rawId);
        if (table === 'salary_configs') await db.salaryConfigs.delete(localId);
        else if (table === 'income_transactions')
          await db.incomeTransactions.delete(localId);
        else if (table === 'expense_transactions')
          await db.expenseTransactions.delete(localId);
        else if (table === 'budget_categories')
          await db.budgetCategories.delete(localId);
        else if (table === 'monthly_budgets')
          await db.monthlyBudgets.delete(localId);
        else if (table === 'savings_transactions')
          await db.savingsTransactions.delete(localId);
        else if (table === 'creditors') await db.creditors.delete(localId);
        else if (table === 'creditor_transactions')
          await db.creditorTransactions.delete(localId);
      } else {
        if (table === 'salary_configs') {
          const mapped = mapRemoteSalary(userId, newRow);
          const dupes = await db.salaryConfigs
            .where('monthKey')
            .equals(mapped.monthKey)
            .toArray();
          const staleIds = dupes
            .filter((d) => d.id !== mapped.id)
            .map((d) => d.id);
          if (staleIds.length > 0) await db.salaryConfigs.bulkDelete(staleIds);
          await db.salaryConfigs.put(mapped);
        } else if (table === 'income_transactions') {
          await db.incomeTransactions.put(mapRemoteIncome(userId, newRow));
        } else if (table === 'expense_transactions') {
          await db.expenseTransactions.put(mapRemoteExpense(userId, newRow));
        } else if (table === 'budget_categories') {
          const mapped = mapRemoteCategory(userId, newRow);
          const existing = await db.budgetCategories.toArray();
          const stale = existing.filter(
            (c) =>
              c.id !== mapped.id &&
              c.name.toLowerCase() === mapped.name.toLowerCase()
          );
          if (stale.length > 0) {
            await db.budgetCategories.bulkDelete(stale.map((c) => c.id));
          }
          await db.budgetCategories.put(mapped);
        } else if (table === 'monthly_budgets') {
          const mapped = mapRemoteMonthlyBudget(userId, newRow);
          const dupes = await db.monthlyBudgets
            .where('[monthKey+categoryId]')
            .equals([mapped.monthKey, mapped.categoryId])
            .toArray();
          const staleIds = dupes
            .filter((d) => d.id !== mapped.id)
            .map((d) => d.id);
          if (staleIds.length > 0) await db.monthlyBudgets.bulkDelete(staleIds);
          await db.monthlyBudgets.put(mapped);
        } else if (table === 'savings_goals') {
          await db.savingsGoals.put(mapRemoteSavingsGoal(newRow));
        } else if (table === 'savings_transactions') {
          await db.savingsTransactions.put(mapRemoteSavingsTx(userId, newRow));
        } else if (table === 'creditors') {
          await db.creditors.put(mapRemoteCreditor(userId, newRow));
        } else if (table === 'creditor_transactions') {
          await db.creditorTransactions.put(mapRemoteCreditorTx(userId, newRow));
        } else if (table === 'user_preferences') {
          const current = loadPreferences();
          savePreferences({
            ...current,
            theme: newRow.theme === 'dark' ? 'dark' : 'light',
            currency:
              newRow.currency === 'USD' ||
              newRow.currency === 'EUR' ||
              newRow.currency === 'RWF'
                ? (newRow.currency as CurrencyCode)
                : current.currency,
            budgetWarningThreshold: Number(
              newRow.budget_warning_threshold ?? current.budgetWarningThreshold
            ),
            budgetAlertsEnabled: Boolean(
              newRow.budget_alerts_enabled ?? current.budgetAlertsEnabled
            ),
            budgetExceedAlertsEnabled: Boolean(
              newRow.budget_exceed_alerts_enabled ??
                current.budgetExceedAlertsEnabled
            ),
          });
          notifyLocalSync('preferences', 'remote');
        }
      }
      notifyLocalSync('finance', 'remote');
      onSyncEvent?.();
    } catch (err) {
      console.error('Realtime sync apply error:', err);
    }
  };

  // Dedicated Broadcast channel (instant cross-device fan-out, independent of publication config)
  const broadcastCh = client.channel(`amafaranga-rt-${userId}`, {
    config: { broadcast: { self: false, ack: false } },
  });
  broadcastCh.on('broadcast', { event: 'data-changed' }, ({ payload }) => {
    const sender = (payload as { clientId?: string } | null)?.clientId;
    if (sender && sender === CLIENT_INSTANCE_ID) return;
    onRemoteBroadcast?.();
  });
  broadcastCh.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      activeBroadcastChannel = broadcastCh;
      broadcastSubscribed = true;
      emitCloudStatus({ state: 'synced', at: new Date().toISOString() });
    } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      if (activeBroadcastChannel === broadcastCh) {
        activeBroadcastChannel = null;
        broadcastSubscribed = false;
      }
    }
  });

  // Postgres Changes channel (catches edits from Supabase SQL Editor, Android, or other clients)
  const tables = [
    'salary_configs',
    'income_transactions',
    'budget_categories',
    'expense_transactions',
    'monthly_budgets',
    'savings_goals',
    'savings_transactions',
    'creditors',
    'creditor_transactions',
    'user_preferences',
  ];

  let pgChannel: RealtimeChannel = client.channel(`amafaranga-pg-${userId}`);
  for (const table of tables) {
    pgChannel = pgChannel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table,
      },
      (payload) => {
        void handleChange(
          table,
          payload.eventType,
          (payload.new ?? {}) as Record<string, unknown>,
          (payload.old ?? {}) as Record<string, unknown>
        );
      }
    );
  }

  pgChannel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      emitCloudStatus({ state: 'synced', at: new Date().toISOString() });
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      console.warn('Supabase postgres_changes channel status:', status);
    }
  });

  return () => {
    if (activeBroadcastChannel === broadcastCh) {
      activeBroadcastChannel = null;
      broadcastSubscribed = false;
    }
    void client.removeChannel(broadcastCh);
    void client.removeChannel(pgChannel);
  };
}
