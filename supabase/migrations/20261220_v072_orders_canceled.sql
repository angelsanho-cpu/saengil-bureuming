-- v0.7.2 (2026-12-20): 주문 상태에 canceled 추가 — ?pay=fail 복귀 시 pending 주문 정리용
-- 기존 orders_status_check(pending/paid/failed/refunded)를 canceled 포함으로 교체한다.
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders
  add constraint orders_status_check check (status in ('pending','paid','failed','refunded','canceled'));

-- 확인용: select status, count(*) from public.orders group by status;
