-- Amafaranga Personal Salary & Budget Manager
-- Supabase PostgreSQL Schema with Unified 3-Split Savings, RLS, and Realtime Sync

create extension if not exists "pgcrypto";

-- 1. User Preferences (synced across devices)
create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme text not null default 'light' check (theme in ('light', 'dark')),
  currency text not null default 'RWF' check (currency in ('RWF', 'USD', 'EUR')),
  budget_warning_threshold integer not null default 80 check (budget_warning_threshold between 50 and 99),
  budget_alerts_enabled boolean not null default true,
  budget_exceed_alerts_enabled boolean not null default true,
  split_personal_pct numeric(5,2) not null default 50,
  split_emergency_pct numeric(5,2) not null default 30,
  split_entertainment_pct numeric(5,2) not null default 20,
  updated_at timestamptz not null default now()
);

-- 2. Monthly Expected Salary Configurations
create table if not exists public.salary_configs (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  month_key text not null check (month_key ~ '^\d{4}-\d{2}$'),
  expected_salary numeric(14,2) not null default 0 check (expected_salary >= 0),
  pay_day integer not null default 25 check (pay_day between 1 and 31),
  notes text not null default '',
  updated_at timestamptz not null default now(),
  unique (user_id, month_key)
);

-- 3. Income Transactions
create table if not exists public.income_transactions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  transaction_code text not null,
  description text not null,
  amount numeric(14,2) not null check (amount > 0),
  category text not null check (category in ('Salary', 'Bonus', 'Additional Income', 'Freelance', 'Other Income')),
  date date not null,
  payment_method text not null check (payment_method in ('Cash', 'MTN MoMo', 'Airtel Money', 'Bank', 'Card', 'Other')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Budget Categories
create table if not exists public.budget_categories (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  monthly_limit numeric(14,2) not null default 0 check (monthly_limit >= 0),
  color text not null default '#D4AF37',
  is_default boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);

-- 5. Expense Transactions
create table if not exists public.expense_transactions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  transaction_code text not null,
  description text not null,
  amount numeric(14,2) not null check (amount > 0),
  category text not null,
  date date not null,
  payment_method text not null check (payment_method in ('Cash', 'MTN MoMo', 'Airtel Money', 'Bank', 'Card', 'Other')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Monthly Budget Overrides
create table if not exists public.monthly_budgets (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  month_key text not null check (month_key ~ '^\d{4}-\d{2}$'),
  category_id text not null references public.budget_categories(id) on delete cascade,
  limit_amount numeric(14,2) not null default 0 check (limit_amount >= 0),
  updated_at timestamptz not null default now(),
  unique (user_id, month_key, category_id)
);

-- 7. Unified Savings Pool Split Into 3 Buckets (Personal, Emergency Fund, Entertainment)
create table if not exists public.savings_goals (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  bucket_key text not null check (bucket_key in ('personal', 'emergency_fund', 'entertainment')),
  name text not null check (name in ('Personal', 'Emergency Fund', 'Entertainment')),
  target_amount numeric(14,2) not null default 0 check (target_amount >= 0),
  planned_monthly_contribution numeric(14,2) not null default 0 check (planned_monthly_contribution >= 0),
  contribution_type text not null default 'fixed' check (contribution_type in ('fixed', 'flexible')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, bucket_key)
);

-- 8. Unified Savings Transactions
create table if not exists public.savings_transactions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  transaction_code text not null,
  goal_id text not null references public.savings_goals(id) on delete cascade,
  type text not null check (type in ('contribution', 'withdrawal')),
  amount numeric(14,2) not null check (amount > 0),
  date date not null,
  payment_method text not null check (payment_method in ('Cash', 'MTN MoMo', 'Airtel Money', 'Bank', 'Card', 'Other')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 9. Creditors
create table if not exists public.creditors (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  creditor_code text not null,
  name text not null,
  category text not null check (category in ('Bank Loan', 'Mobile Loan', 'Personal', 'Supplier', 'Rent & Utilities', 'Card & Credit', 'Other')),
  contact text not null default '',
  original_amount numeric(14,2) not null check (original_amount >= 0),
  interest_rate numeric(6,2) not null default 0 check (interest_rate >= 0),
  due_date text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. Creditor Transactions (Repayments & Additional Borrowings)
create table if not exists public.creditor_transactions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  transaction_code text not null,
  creditor_id text not null references public.creditors(id) on delete cascade,
  type text not null check (type in ('repayment', 'borrowing')),
  amount numeric(14,2) not null check (amount > 0),
  date date not null,
  payment_method text not null check (payment_method in ('Cash', 'MTN MoMo', 'Airtel Money', 'Bank', 'Card', 'Other')),
  linked_expense_id text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes for fast monthly queries
create index if not exists idx_income_user_date on public.income_transactions (user_id, date desc);
create index if not exists idx_expense_user_date on public.expense_transactions (user_id, date desc);
create index if not exists idx_savings_user_date on public.savings_transactions (user_id, date desc);
create index if not exists idx_creditors_user_due on public.creditors (user_id, due_date);
create index if not exists idx_creditor_tx_user_date on public.creditor_transactions (user_id, date desc);

-- Auto-seed the 3 savings buckets when a new user signs up
create or replace function public.handle_new_amafaranga_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.user_preferences (user_id) values (new.id)
  on conflict (user_id) do nothing;

  insert into public.savings_goals (id, user_id, bucket_key, name, contribution_type, notes)
  values
    (new.id::text || '_personal', new.id, 'personal', 'Personal', 'fixed', 'General personal savings'),
    (new.id::text || '_emergency', new.id, 'emergency_fund', 'Emergency Fund', 'fixed', 'Safety reserve'),
    (new.id::text || '_entertainment', new.id, 'entertainment', 'Entertainment', 'flexible', 'Leisure and lifestyle')
  on conflict (user_id, bucket_key) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_amafaranga on auth.users;
create trigger on_auth_user_created_amafaranga
  after insert on auth.users
  for each row execute procedure public.handle_new_amafaranga_user();

-- Enable Row Level Security (RLS) on all tables
alter table public.user_preferences enable row level security;
alter table public.salary_configs enable row level security;
alter table public.income_transactions enable row level security;
alter table public.budget_categories enable row level security;
alter table public.expense_transactions enable row level security;
alter table public.monthly_budgets enable row level security;
alter table public.savings_goals enable row level security;
alter table public.savings_transactions enable row level security;
alter table public.creditors enable row level security;
alter table public.creditor_transactions enable row level security;

-- Owner-only policies
create policy "Users manage own preferences" on public.user_preferences
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage own salary_configs" on public.salary_configs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage own income" on public.income_transactions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage own budget_categories" on public.budget_categories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage own expenses" on public.expense_transactions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage own monthly_budgets" on public.monthly_budgets
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage own savings_goals" on public.savings_goals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage own savings_transactions" on public.savings_transactions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage own creditors" on public.creditors
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage own creditor_transactions" on public.creditor_transactions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Enable Realtime replication across devices
alter publication supabase_realtime add table
  public.user_preferences,
  public.salary_configs,
  public.income_transactions,
  public.budget_categories,
  public.expense_transactions,
  public.monthly_budgets,
  public.savings_goals,
  public.savings_transactions,
  public.creditors,
  public.creditor_transactions;
