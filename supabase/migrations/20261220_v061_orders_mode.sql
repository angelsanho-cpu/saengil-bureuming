-- v0.6.1 (2026-12-20): 주문에 결제 모드 표시 — 테스트 주문과 실주문이 섞이지 않게
-- 기존 행은 default 'test' 로 남는다. Edge Function payments 가 create/confirm 때
-- TOSS_SECRET_KEY 가 test_sk_… 면 'test', 아니면 'live' 로 기록한다.
alter table public.orders
  add column if not exists mode text not null default 'test' check (mode in ('test','live'));

-- 확인용: select mode, count(*) from public.orders group by mode;
