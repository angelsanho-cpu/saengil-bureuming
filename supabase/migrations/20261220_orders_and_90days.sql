-- v0.6.0 (2026-12-20): 결제 주문 테이블 + 카드 보관 90일 전환 (신규 카드부터, 기존 카드 유지)
create table if not exists public.orders (
  order_id text primary key,
  tier text not null check (tier in ('light','standard','premium')),
  amount integer not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending','paid','failed','refunded')),
  payment_key text,
  buyer_email text,
  card_id text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists orders_created_at_idx on public.orders (created_at desc);
alter table public.orders enable row level security;
-- 정책 없음: service role(Edge Function)만 접근
revoke all on public.orders from anon, authenticated;

alter table public.cards alter column expires_at set default (now() + interval '90 days');
