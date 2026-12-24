-- v1.1.0 (2026-12-24): 유료 맞춤곡 연결(cards.song_url) + 스마트스토어 주문 접수(orders 확장)
-- 적용: Supabase 대시보드 → SQL Editor 에서 이 파일 전체 실행
-- 적용 전에도 앱은 그대로 동작한다:
--   · cards 함수는 song_url 컬럼이 없으면 예전 select로 폴백한다.
--   · order-intake 함수는 not_migrated(503)를 돌려주고, 앱은 주문코드만 메모에 남기고 계속 진행한다.

-- 1) 카드에 맞춤곡 연결 — card-songs 버킷 안의 경로(예: AbCdEfGh.mp3) 또는 Supabase storage URL
alter table public.cards add column if not exists song_url text;
comment on column public.cards.song_url is '유료 AI 맞춤곡 위치: card-songs 버킷 안의 경로 또는 storage URL. cards Edge Function 이 1시간 서명 URL로 바꿔 songUrl 로 내려준다.';

-- 2) 맞춤곡 보관용 비공개 버킷 (사진 버킷 card-photos 와 같은 방식 · 공개 아님 · Edge Function 서비스 롤만 접근)
insert into storage.buckets (id, name, public)
values ('card-songs', 'card-songs', false)
on conflict (id) do nothing;

-- 3) 스마트스토어 수동 주문 접수용 컬럼 (기존 토스 결제 주문은 source='toss' 로 남는다)
alter table public.orders add column if not exists source text not null default 'toss';
alter table public.orders drop constraint if exists orders_source_check;
alter table public.orders add constraint orders_source_check check (source in ('toss','smartstore'));

alter table public.orders add column if not exists order_code text;
create unique index if not exists orders_order_code_uidx on public.orders (order_code) where order_code is not null;

alter table public.orders add column if not exists song text;
alter table public.orders add column if not exists mood text;
alter table public.orders add column if not exists recipient_name text;
alter table public.orders add column if not exists call_name text;
alter table public.orders add column if not exists sender_name text;
alter table public.orders add column if not exists birth_md text;
alter table public.orders add column if not exists message text;
alter table public.orders add column if not exists deliver_channel text;
alter table public.orders add column if not exists keep_label text;
alter table public.orders add column if not exists ref text;
alter table public.orders add column if not exists extra_year boolean not null default false;
alter table public.orders add column if not exists progress text not null default 'received';
alter table public.orders drop constraint if exists orders_progress_check;
alter table public.orders add constraint orders_progress_check check (progress in ('received','lyrics','producing','review','delivered'));
create index if not exists orders_card_id_idx on public.orders (card_id);

-- 확인용:
-- select source, status, progress, count(*) from public.orders group by 1,2,3;

-- ── 운영 절차 메모 (SQL 아님 · 주석) ─────────────────────────────────────
-- [맞춤곡 붙이기]
--   1. Supabase Storage → card-songs 버킷에 "카드ID.mp3" 이름으로 업로드 (카드ID = 주문 메모의 카드 링크 ?c=XXXXXXXX)
--   2. update public.cards set song_url = 'XXXXXXXX.mp3' where id = 'XXXXXXXX';
--   → 받는 분이 같은 ?c= 링크를 다시 열면 샘플 대신 맞춤곡이 흐르고, 1시간이 지나면 앱이 새 서명 URL로 다시 불러온다.
-- [주문 진행 단계] progress: received(접수) → lyrics(가사) → producing(제작) → review(검수) → delivered(전달)
--   · 결제 확인: update public.orders set status='paid', paid_at=now(), updated_at=now() where order_code='SB-1224-7K3Q';
--   · 단계 이동: update public.orders set progress='producing', updated_at=now() where order_code='SB-1224-7K3Q';
