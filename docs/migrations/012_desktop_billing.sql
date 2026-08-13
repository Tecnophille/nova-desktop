-- Nova Desktop — Stripe billing (same Pro entitlement as RevenueCat)
-- Apply in Supabase SQL editor after 011_desktop_companion.sql

create table if not exists public.billing_customers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text not null unique,
  updated_at timestamptz not null default now()
);

alter table public.billing_customers enable row level security;

drop policy if exists "own billing customer" on public.billing_customers;
create policy "own billing customer"
  on public.billing_customers for select
  using (auth.uid() = user_id);

-- Stripe desktop rows don't have a RevenueCat app user id.
alter table public.subscriptions
  alter column rc_app_user_id drop not null;

alter table public.subscriptions
  add column if not exists provider text;

alter table public.subscriptions
  add column if not exists stripe_subscription_id text;

create index if not exists billing_customers_stripe_idx
  on public.billing_customers (stripe_customer_id);
