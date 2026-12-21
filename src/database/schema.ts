import type { BudgetCategory, SavingsGoal } from '../types/finance';

export const DEFAULT_BUDGET_CATEGORIES: Array<{
  name: string;
  color: string;
}> = [
  { name: 'Food', color: '#D4AF37' },
  { name: 'Transport', color: '#111111' },
  { name: 'Rent', color: '#96771B' },
  { name: 'Electricity', color: '#E8C966' },
  { name: 'Internet', color: '#404040' },
  { name: 'Airtime', color: '#B8962E' },
  { name: 'Education', color: '#F3D675' },
  { name: 'Family Support', color: '#737373' },
  { name: 'Healthcare', color: '#C19F33' },
  { name: 'Personal Expenses', color: '#262626' },
  { name: 'Entertainment', color: '#DFBD52' },
  { name: 'Shopping', color: '#525252' },
  { name: 'Emergency Fund', color: '#A68523' },
  { name: 'Savings', color: '#D4AF37' },
  { name: 'Other Expenses', color: '#8C8C8C' },
  { name: 'Debt Repayment', color: '#B8962E' },
];

export const UNIFIED_SAVINGS_BUCKETS = [
  {
    id: 'goal_default_personal',
    name: 'Personal',
    category: 'Personal',
    contributionType: 'fixed' as const,
    defaultSplitPct: 50,
    description: 'General personal savings & future plans',
  },
  {
    id: 'goal_default_emergency',
    name: 'Emergency Fund',
    category: 'Emergency Fund',
    contributionType: 'fixed' as const,
    defaultSplitPct: 30,
    description: 'Safety reserve for unexpected events',
  },
  {
    id: 'goal_default_entertainment',
    name: 'Entertainment',
    category: 'Entertainment',
    contributionType: 'flexible' as const,
    defaultSplitPct: 20,
    description: 'Leisure, travel, outings & lifestyle fun',
  },
] as const;

export const DEFAULT_SAVINGS_CATEGORIES = [
  'Personal',
  'Emergency Fund',
  'Entertainment',
] as const;

export const PAYMENT_METHODS = [
  'Cash',
  'MTN MoMo',
  'Airtel Money',
  'Bank',
  'Card',
  'Other',
] as const;

export const INCOME_CATEGORIES = [
  'Salary',
  'Bonus',
  'Additional Income',
  'Freelance',
  'Other Income',
] as const;

export const CREDITOR_CATEGORIES = [
  'Bank Loan',
  'Mobile Loan',
  'Personal',
  'Supplier',
  'Rent & Utilities',
  'Card & Credit',
  'Other',
] as const;

export function buildDefaultBudgetCategories(now: string): BudgetCategory[] {
  return DEFAULT_BUDGET_CATEGORIES.map((item, idx) => ({
    id: `cat_default_${idx + 1}`,
    name: item.name,
    monthlyLimit: 0,
    color: item.color,
    isDefault: true,
    sortOrder: idx + 1,
    createdAt: now,
    updatedAt: now,
  }));
}

export function buildDefaultSavingsGoals(now: string): SavingsGoal[] {
  return UNIFIED_SAVINGS_BUCKETS.map((bucket) => ({
    id: bucket.id,
    name: bucket.name,
    category: bucket.category,
    targetAmount: 0,
    plannedMonthlyContribution: 0,
    contributionType: bucket.contributionType,
    isDefault: true,
    notes: bucket.description,
    createdAt: now,
    updatedAt: now,
  }));
}
