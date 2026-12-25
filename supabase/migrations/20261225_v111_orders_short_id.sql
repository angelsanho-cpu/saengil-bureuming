-- v1.1.1 (2026-12-25): 주문에 짧은 링크 id(?c=) 를 함께 저장 — 맞춤곡을 붙일 카드를 주문에서 바로 찾고, 주문 걸린 카드 삭제를 막는다
alter table public.orders add column if not exists short_id text;
create index if not exists orders_short_id_idx on public.orders (short_id) where short_id is not null;
comment on column public.orders.short_id is '주문에 연결된 cards.id (?c= 8자). cards DELETE 는 이 값이 걸린 카드를 지우지 않는다(409 has_order).';
