# 🎂 생일부르밍 (saengil-bureuming) v0.7.3 — B안

> **그 사람만을 위해 부르는, 세상에 하나뿐인 AI 생일 노래.**
> 완성곡 샘플 3곡을 로그인·결제 없이 먼저 듣고, 카톡 링크 하나로 열리는 생일 노래 + 케이크 카드 (100% 정적 웹앱 · 백엔드 없음)

**라이브**: https://angelsanho-cpu.github.io/saengil-bureuming/

---


## v0.7.3 · Round5 리뷰 반영 (confirm·cancel 레이스 방지 · 같은 페이지 취소 pending 정리 · canceled 주문 재결제 안내 · 취소 판별 범위 축소)

- **confirm·cancel 레이스 방지 (P1)** — `payments` Edge Function `markPaid()`가 토스 승인 성공 시 `pending`뿐 아니라 `canceled`도 `paid`로 올리도록 `.in('status', ['pending', 'canceled'])`로 바꿔, 승인 직전/도중 `cancel`이 먼저 들어가도 돈만 빠지고 `canceled`로 남지 않게 했다. `action:'cancel'`은 `email`을 필수로 받는다(비었거나 형식 오류 400 `bad_email`, 주문의 `buyer_email`과 불일치 403 `forbidden` — create와 같은 이메일 검증). `app.js`는 `payOrder`에 `email`을 함께 보관하고(sessionStorage 포함) `?pay=fail` 복귀 때 저장된 주문 이메일로 `cancel`을 호출한다.
- **같은 페이지 내 취소 시 pending 정리 (P2)** — `startTossPayment()` 바깥 catch에서 `resetPayFlow(true)`를 부르기 전에 `payOrder.orderId`·`payOrder.email`을 지역 변수로 먼저 복사해 두고, 취소·결제창 이탈 reject일 때도 `cancel` API를 best-effort로 호출한다.
- **canceled 주문 confirm 시 재결제 안내 (P3)** — `describeConfirmFailure()`에서 `not_pending` + `status:'canceled'`면 **"취소된 주문이에요. 처음부터 다시 결제해 주세요."** 안내와 **처음부터 다시 결제하기** 버튼(restart)을 노출한다.
- **`isUserCancelError` 범위 축소 (nit)** — `code === 'USER_CANCEL'` / `code === 'PAY_PROCESS_CANCELED'` 중심으로 판별하고 메시지는 `사용자…취소`인 경우만 인정해, "카드사 승인 취소" 같은 비사용자 취소를 사용자 취소로 보지 않는다.
- `app.js?v=24`.

---


## v0.7.2 · Round4 리뷰 반영 (DIRECT 결제창 취소 처리 · `?pay=fail` pending 주문 정리 · 약관/개인정보 정정)

- **토스페이·카카오페이 DIRECT 결제창 취소(`USER_CANCEL`) 시 통합결제창 재오픈 방지** — 자체창(`flowMode:'DIRECT'`)에서 사용자가 직접 취소하면(`code === 'USER_CANCEL'` 또는 메시지에 `USER_CANCEL`·`취소`) 통합결제창(`payment.requestPayment`)을 다시 열지 않고 그대로 바깥 catch로 넘겨 **"결제를 취소했어요."** 안내 후 결제 폼으로 돌아간다. 파라미터·계약 사유 등 시스템 오류일 때만 기존처럼 통합결제창으로 대체한다.
- **`?pay=fail` 복귀 시 `pending` 주문 `canceled` 정리** — `payments` Edge Function에 `action:'cancel'`를 추가했다. `orderId`(선택 `email` — 있으면 주문의 `buyer_email`과 일치할 때만)를 받아 해당 주문이 `pending`일 때만 `status:'canceled'`로 바꿔 `{ ok:true, status:'canceled' }`를 돌려주고, 이미 `paid`/`failed`/`canceled` 등이면 바꾸지 않고 `{ ok:true, status, skipped:true }`(멱등)를 돌려준다. 주문 상태 check 제약에 `canceled`를 추가하는 `supabase/migrations/20261220_v072_orders_canceled.sql` 포함. `app.js` `handlePayReturn()`은 `pay=fail`로 돌아오고 `orderId`가 있으면 `cancel`을 best-effort로 호출한다(실패해도 화면 안내·URL 정리는 정상 동작).
- **약관·개인정보 처리방침 정정** — 이용약관 제4조 제목 `회원의 의무` → `이용자의 의무`. 보관 기간 문구를 실제 동작과 맞게 `카드·사연·사진: 생성일로부터 90일 보관 (기존 1년 보관 정책이 적용된 카드는 1년)`으로 정리했다. 개인정보 처리방침 수집 항목에 `요청 횟수 제한용 IP 해시(2일 보관)`, `카드 삭제 토큰(서버에는 해시로 저장)`, `브라우저 저장 토스 customerKey(결제창 고객 식별용)`를 추가하고, `5. 개인정보 처리 위탁`에 `Supabase Inc. — 서버 운영 및 데이터 저장`, `6. 개인정보 보호책임자` 항목을 넣었다.
- `app.js?v=23`.

---


## v0.7.1 · 리뷰 반영 6건 (중복 문구 정리 · 토스 한국어 안내 · not_pending 분기 · pay_mismatch · rate_limited 4초 쿨다운)

- **"잠시 뒤" 중복 문구 정리** — confirm 재시도 화면에서 `payErrText(...)` 끝의 "잠시 뒤 다시 시도해 주세요."와 안내 뒷문장 "잠시 뒤 다시 확인하기를 눌러 주세요."가 겹치지 않도록 기본 문장과 뒷문장을 분리했다(예: "결제사 확인이 지연되고 있어요. 잠시 뒤 다시 확인하기를 눌러 주세요.").
- **`pay_failed` 토스 한국어 안내** — 서버 `payments` confirm이 토스 승인 거절 응답의 `message`를 `tossMessage`로 함께 돌려주고, `app.js`는 `tossMessage`를 우선 표시한 뒤 원본 `code`를 괄호 안에 작게 덧붙인다(예: `한도 초과로 결제에 실패했습니다. (EXCEED_MAX_AMOUNT)`). 코드·마침표가 겹치면 자동으로 정리한다.
- **`not_pending` status 분기** — 서버 confirm 409 `{ error:'not_pending', status }`의 `status`로 화면을 가른다.
  - `status === 'failed'` → "승인되지 않은 주문이에요. 처음부터 다시 결제해 주세요." + **처음부터 다시 결제하기** 버튼.
  - 그 밖의 상태(`paid`/`refunded`/`canceled` 등) → "이미 처리된 주문이에요. 내 주문 찾기에서 상태를 확인해 주세요." + 내 주문 찾기 패널을 열어 주문번호를 채워 주고, 재결제 버튼은 숨긴다.
- **`pay_mismatch` 분리** — 토스가 `ALREADY_PROCESSED_PAYMENT`를 돌려주었으나 `GET /v1/payments/{paymentKey}` 조회가 주문(`orderId`·`totalAmount`)과 일치하지 않는 경로를 `pay_failed` 대신 **409 `pay_mismatch`**로 분리했다. 클라이언트는 재결제 버튼을 숨기고 "결제 확인 중 주문 정보가 일치하지 않아요. 이중 결제를 막기 위해 다시 결제하지 마시고, 주문번호를 복사해 고객센터(032-831-7579 / angelsanho@gmail.com)로 문의해 주세요."를 안내한다.
- **`rate_limited` 4초 쿨다운** — confirm에서 429 `rate_limited`가 오면 "다시 확인하기" 버튼을 4초 동안 비활성화하고 `다시 확인하기 (4초)` → `(3초)` … 카운트다운 뒤 다시 연다.
- **미사용 코드 정리** — `isConfirmRetryable`에서 서버가 보내지 않는 `toss_network`·`network` 문자열을 제거했다(실제 네트워크 예외 `status === 0` 분기는 유지).
- `app.js?v=22`, `style.css?v=17`.

---


## v0.7.0 · PG 가맹 심사 대응 — 사업자 정보 푸터 · 약관/개인정보/환불 모달 · 결제수단 선택(카드·토스페이·카카오페이)

- **사업자 정보 푸터** — 홈페이지(`index.html` 만들기 화면 하단 `.footer`)에 상호명·대표자명·사업자등록번호(`452-02-03691`)·사업장 주소·고객센터 전화·이메일을 표시하고 **[이용약관] · [개인정보 처리방침] · [제공·환불 안내]** 버튼을 배치했다. 미니앱 호환을 위해 외부 `.html` 링크 대신 같은 페이지 안 모달(`#modal-legal`)로 열며, 탭으로 세 문서를 전환한다. 모달을 열면 주소 해시도 `#terms` · `#privacy` · `#refund`로 맞춰지고, **`https://angelsanho-cpu.github.io/saengil-bureuming/#terms` · `#privacy` · `#refund` 처럼 해시 URL로 바로 접속해도 해당 문서 모달이 자동으로 열린다**(PG 심사 담당자 환불정책 URL 확인용, `hashchange` 대응). 닫으면 해시를 지운다.
- **이용약관** — 서비스 내용(AI 맞춤 생일 노래·축하 웹카드), 티어·가격(라이트 2,900원 · 스탠다드 4,900원 · 프리미엄 9,900원, 부가세 포함), 이용자의 의무, 면책, 사업자 및 문의처(`032-831-7579` / `angelsanho@gmail.com`).
- **개인정보 처리방침** — ① 수집 항목: 주문 확인·곡 전달용 이메일, 결제·주문 기록(`orderId`·`paymentKey`·결제 수단/금액), 카드 제작 시 입력한 받는 사람 이름·생일(월·일)·사연·사진 ② 이용 목적: 주문 확인·곡 전달·내 주문 찾기·CS/환불 처리·카드 링크 열람 ③ 보관 기간: 카드·사연·사진은 기본 90일 보관(서버 저장 연동 시 자동 삭제), 주문·결제 및 소비자 불만 기록은 「전자상거래 등에서의 소비자보호에 관한 법률」에 따라 5년(분쟁 처리 3년) 보관 ④ 문의·삭제 요청: `032-831-7579`, `angelsanho@gmail.com`.
- **제공·환불 안내** — 비실물 디지털 맞춤 콘텐츠, 결제 완료 후 약 30~90초 이내 제공(정식 오픈 후 즉시 생성·전달), 생성 실패 시 100% 자동 전액 환불, 이름 발음 오류·가사 누락 시 1회 무료 재생성, 완성·전달 후 단순 변심 청약철회·환불 제한(전자상거래법 제17조 제2항 제5호 고지).
- **결제수단 선택** — 결제 모달(`#pay-modal` = `#modal-upgrade`)에 **신용·체크카드 / 토스페이 / 카카오페이** 3개 선택 버튼(`#pay-method-pick`, 기본 `신용·체크카드`).

  | 선택 | 토스페이먼츠 v2 SDK `payment.requestPayment(...)` 파라미터 |
  |---|---|
  | 신용·체크카드 | `method: 'CARD'` (통합결제창) |
  | 토스페이 | `method: 'CARD'`, `card: { flowMode: 'DIRECT', easyPay: 'TOSSPAY' }` |
  | 카카오페이 | `method: 'CARD'`, `card: { flowMode: 'DIRECT', easyPay: 'KAKAOPAY' }` |

  테스트 키 실브라우저에서 자체창(DIRECT)이 정상 열림을 확인했고, 자체창을 열지 못하면 통합결제창(`method: 'CARD'`)으로 자동 대체한다. 테스트 모드 버튼 라벨은 선택한 수단을 따라 `💳 신용·체크카드 테스트 결제하기` / `💙 토스페이 테스트 결제하기` / `💛 카카오페이 테스트 결제하기`로 바뀐다.
- **보안 점검(`tests/security/static_check.py`) 조정** — 사업자 정보 표시(상호명·대표자명)는 전자상거래법·PG 심사에 따라 `index.html`에만 허용하고, README·docs·app.js 등 다른 파일에 새면 실패로 잡는다.
- `app.js?v=21`, `style.css?v=17`.

---


## v0.6.3 · 리뷰 반영 4건 (보관 문구 정리 · live 승인 실패 재시도/재결제 분기 · testMode 판정 정리 · 완료 후 중복 UI 갱신 제거)

- **이메일 안내 문구 정리** — 개인정보 안내 페이지가 아직 없어 빈 약속이던 "주문 확인용으로만 쓰고, 보관 기간은 개인정보 안내를 따라요"를 "결제 뒤 **주문번호+이메일**로 내 주문 찾기에서 다시 확인할 수 있어요. 입력한 이메일은 주문 확인과 곡 전달에만 써요."로 바꿨다(`index.html` `#hint-pay-email` · `app.js` `PAY_EMAIL_HINT`). "90일"·"개인정보 안내" 문구 제거.
- **live 승인 실패 분기** — 서버 `confirm` 응답의 `error`/HTTP 상태로 일시적 실패(네트워크 오류, 5xx, `pg_unreachable`(502), `toss_network`, `save_failed`, `read_failed`, `rate_limited`)와 확정적 실패(`invalid_amount`, `not_pending`, `not_found`, `bad_request`, `missing_payment_key`, `pay_failed`(카드 거절 등))를 갈랐다. 일시적 실패는 "다시 확인하기" 버튼(재시도), 확정적 실패는 "처음부터 다시 결제하기" 버튼(누르면 `resetPayFlow()`로 결제 선택 단계 복귀).
- **testMode 판정** — `confirmPay()` 완료 처리에서 `r.data.testMode === true || isTestKey()` 혼합을 없애고 서버 `confirm` 응답의 `r.data.testMode === true`만 기준으로 완료 화면을 그린다.
- **중복 UI 갱신 제거** — 승인 성공으로 완료 화면에 넘어간 뒤 `finally`에서 `applyConfirmUi()`를 다시 부르지 않는다.
- `style.css?v=16` 유지, `app.js?v=19`.

---


## v0.6.2 · 리뷰 반영 6건 (이메일 서버 검증 · `.req` 분리 · paid mode · 완료 카피 · live 자동 승인 UI · 보관 문구)

- **서버 이메일 필수** — `create`에서 `buyerEmail`이 비었거나 형식(`EMAIL_RE`, 120자)이 틀리면 `400 { ok:false, error:'bad_email' }`. 프론트 `app.js`와 같은 기준.
- **`.req` 중복 CSS 분리** — 결제 이메일 필수 배지는 `.pay-req`(보라색), 제작 화면 「받는 사람 이름 *필수*」 `.req`는 분홍색 유지.
- **paid 재confirm mode** — 이미 `paid`인 주문에 `confirm`이 다시 들어오면 `testMode`를 환경 키가 아니라 `order.mode === 'test'`로 반환.
- **완료 화면 카피** — "곡 생성은 정식 오픈 때 열려요. 주문번호를 복사해 두세요."
- **live 자동 승인 동선** — 토스 결제창 복귀 시 자동 승인 중에는 확인 버튼을 숨기고 확인 중 안내만 표시, 승인에 실패했을 때만 "다시 확인하기" 버튼 노출. 테스트 모드는 기존 수동 승인 버튼 유지.
- **보관 기간 문구** — 주문 정보 "90일 뒤 자동 삭제" 안내를 "주문 확인용으로만 쓰고, 보관 기간은 개인정보 안내를 따라요"로 임시 정리(90일 자동 삭제 작업·보존 기간 결정 전).
- `style.css?v=16`, `app.js?v=18`.

---


## v0.6.1 · 결제 보안 P0 · 이메일 필수 · 모드별 테스트 문구

- **키 없는 테스트 모드 차단** — `TOSS_SECRET_KEY`가 없으면 `create`·`confirm`이 `503 pay_unavailable`. 키 없이 돈 안 받고 `paid`가 되던 경로는 `PAY_TEST_MODE=1` 시크릿을 명시했을 때만 연다(지금은 `test_sk_…` 테스트 키가 있어 `test` 모드로 동작하며 `PAY_TEST_MODE`는 넣지 않음).
- **주문 결제 모드 컬럼** — `orders.mode`(`test`/`live`, default `test`) 추가(`supabase/migrations/20261220_v061_orders_mode.sql`). `create`/`confirm`이 시크릿 키가 `test_sk_`로 시작하면 `test`, 아니면 `live`로 기록하고 응답 `order.mode`·`lookup`에 포함.
- **이미 처리된 결제 복구** — 토스 승인 응답이 `ALREADY_PROCESSED_PAYMENT`(또는 "이미 처리" 메시지)이면 `GET /v1/payments/{paymentKey}`로 실제 결제를 조회해 `status === 'DONE'`·`orderId`·`totalAmount(또는 amount)`가 주문과 일치할 때만 `paid`로 저장. 토스 fetch에 8초 타임아웃(`AbortSignal.timeout`) — 타임아웃·네트워크 오류는 `failed`로 덮지 않는다.
- **시도 제한** — `confirm`·`status`에도 `rate_check` RPC 기반 시도 제한 추가(`pay_confirm`·`pay_status`).
- **이메일 필수** — 결제 전 이메일을 필수 입력(형식 검증, 주문 확인·곡 전달·내 주문 찾기에 쓰이며 주문 정보 90일 보관 안내). 완료 화면·안내 문구도 "주문번호와 이메일로 내 주문 찾기에서 확인"으로 통일.
- **모드별 문구** — 테스트 키일 때만 "테스트 결제·실제 청구 없음" 문구가 보이고, live 키로 바꾸면 티어 안내·확인/완료 배지·버튼·modal-fine까지 실결제 문구로 바뀐다(`renderPayMode`·`setPayModeTexts`).
- **완료 화면** — "곡 생성은 정식 오픈 때 열려요. 주문번호와 이메일을 꼭 남겨 주세요." 안내 추가, 상태 표시는 한국어만(`결제 완료`), `paid` 같은 내부 코드는 노출하지 않음.
- **토스 복귀 상품명** — `create` 응답을 `sessionStorage(sb_pay_order)`에 저장해 `?pay=success` 복귀 시 확인 중 화면 상품명·금액이 틀리지 않게 함.
- `app.js?v=17` (init 때도 `renderPayMode()`를 불러 랜딩 티어 안내까지 모드에 맞게 맞춤).

---

## v0.6.0 · 결제 E2E(테스트 결제) · 90일 보관 · 내 주문 찾기

- **결제 흐름 (테스트 결제 기본)** — 티어 모달 → `테스트 결제 진행하기` → Edge Function `payments`의 `create`로 주문 생성(`orders`, status `pending`) → **🧪 테스트 결제 · 실제 청구되지 않아요** 확인 단계 → `confirm`으로 서버 금액 재검증 후 승인(테스트 모드, `payment_key`는 `test_…`) → 완료 화면에 주문번호·상품·금액·상태 표시. 실제 카드 청구는 없음.
- **토스페이 테스트 결제창 경로(기본)** — `app.js`의 `PAY_CONFIG.tossClientKey`에 토스페이먼츠 **테스트 클라이언트 키(공개값)** 등록. 토스 SDK v2(`https://js.tosspayments.com/v2/standard`) 결제창 → `?pay=success` 리다이렉트 → 서버 `confirm`이 토스 승인 API(`/v1/payments/confirm`, 시크릿 `TOSS_SECRET_KEY`는 Supabase 시크릿에만) 호출. 테스트 키라 실제 청구는 없고 화면에는 "테스트 결제" 표시 유지. `tossClientKey`를 비우면 서버 테스트 모드(외부 스크립트 미로드)로 폴백. 결제 전 작성 상태는 `sessionStorage`에 저장하고 돌아오면 복원.
- **내 주문 찾기** — 모달 하단 `🔎 내 주문 찾기`(주문번호 + 결제 때 적은 이메일) → `payments` `lookup`(소문자 비교, 시도 횟수 제한). v0.6.1부터 결제 때 이메일은 필수.
- **보관 기간 90일** — 서버 `cards.expires_at` 기본값을 `now() + 90 days`로 변경(기존 카드는 유지), 안내 문구 7곳 이상 "90일 뒤 자동 삭제"로 일괄 정정.
- **서버** — `supabase/functions/payments/index.ts` (verify_jwt=false), `orders` 테이블(RLS 켜고 정책 없음 → service role만 접근).
- **CSP** — 토스 SDK 대비 `script-src https://js.tosspayments.com`, `frame-src https://*.tosspayments.com`, `connect-src https://*.tosspayments.com` 최소 추가.

---

## v0.4.2 (산두-웹앱 라운드)

- **CSP 메타 태그** — `default-src 'self'` 기준(스크립트·스타일·폰트·미디어 모두 같은 출처, 사진은 `data:`/`blob:` 허용). 마지막 인라인 스타일(클립보드 임시 textarea)도 CSS 클래스로 옮김
- **「← 이전」 버튼** — 제작 화면 상단(같은 사이트에서 넘어왔을 때만), 받는 사람 봉투 화면(`← 처음 화면으로`, 데모면 `← 샘플 고르기로 돌아가기`), 축하 화면 왼쪽 위(깔끔 보기에서는 숨김). 터치 영역 44px
- **마이크 권한 제거** — 촛불은 `🕯️ 탭해서 촛불 끄기` 한 번으로 꺼짐. 카톡에서 열 때 마이크 팝업이 뜨지 않음
- **샘플 안내** — `누르면 바로 보컬부터 시작돼요 · 전곡 50초`
- **결제 전 안내** — 만드는 시간 30~90초, 이름 발음 오류·가사 누락 시 1회 무료 재생성, 생성 실패 시 100% 자동 환불, 완성 후 단순 변심 환불 불가
- **알림 신청 문구 정정** — 이메일이 브라우저에만 저장되고 메일은 아직 가지 않는다는 사실대로 표기 (1,000원 쿠폰 발송 약속은 메일을 보낼 수단이 생긴 뒤에 붙임)
- **`CLAUDE.md` 개인정보 중립화** — 공개 주소로 열리는 파일이라 실명·계정명·블로그명 제거
- **서버 설계안** — 단축 링크·고화질 사진·결제 테스트 E2E·내 주문 찾기·iOS 검증 범위: [`docs/backend-plan.md`](docs/backend-plan.md)


## v0.4.1 · 샘플별 데모 카드 · 진행바 시크 · 전체 가사 펼치기

- **샘플별 데모 카드 매칭** — 랜딩 샘플 카드의 `🎬 이 곡으로 카드 보기 →`는 고른 곡에 맞는 예시 카드로 열립니다.
  | 샘플 곡 | 받는 사람(호칭) | 보내는 사람 | 사연 | 테마 |
  |---|---|---|---|---|
  | 💕 연인 `lover` | 민준 (`민준아, 생일 축하해!`) | 수아 | 민준아, 오늘 하루는 네가 제일 빛나! | 루비 파티 `ruby` |
  | 🎉 찐친 `friend` | 지민 (`지민아, 생일 축하해!`) | 수아 | 오늘 하루는 네가 제일 주인공이야! 🎉 | 포근 케이크 `cake` |
  | 🧡 부모님·가족 `parents` | 엄마 (`엄마, 생일 축하해!`) | 딸 | 엄마, 늘 감사하고 사랑해요. 건강하세요! | 포근 크림 `cream` |
  만들기 화면의 `🎬 샘플 곡으로 카드 미리보기`는 폼에 적은 이름·보내는 사람·사연이 있으면 그 값을, 비어 있으면 그 곡의 샘플 프리셋을 쓰고, 고른 카드 테마를 이어갑니다.
- **진행바 시크(클릭·드래그)** — 랜딩 샘플 3곡 플레이어와 수신자 화면 플레이어 모두에서 진행바를 클릭하거나 드래그하면 `audio.currentTime`이 그 위치로 이동합니다. 일시정지 중에도 시크되고(그 자리에서 멈춤), 재생 중이면 그 위치부터 이어서 재생돼요. 아직 안 고른 샘플 곡 막대를 누르면 그 곡을 불러와 그 위치부터 바로 재생합니다. 키보드(←/→ ±5초, Home/End)도 지원합니다.
- **전체 가사 펼치기/접기** — 수신자 화면의 한 줄 싱크 가사를 탭하면 전체 가사 8줄이 펼쳐지고(현재 줄 강조), 다시 탭하면 한 줄 가사로 접힙니다. `전체 가사 보기 ▾` 토글 버튼(터치 영역 44px)으로도 조작할 수 있어요. 스토리 9:16 모드에서는 접힌 상태의 토글을 가사 오른쪽 44px 버튼으로 띄워 높이를 유지하고, 펼치면 케이크·사연을 잠시 숨겨 프레임 안에 전체 가사가 들어옵니다.

---

## v0.4.0 · B안(샘플 미리듣기 + 유료 AI 맞춤곡 전용)

무료로 이름을 TTS·클립으로 끼워 넣던 구조(Web Audio 이름 믹서·이름 클립 사전 캐싱)는 보류하고, **처음부터 끝까지 자연스러운 완성곡 샘플을 미리듣기로 보여준 뒤 유료 AI 맞춤곡으로 판매**하는 구조로 바꿨습니다.

- **🎧 랜딩 샘플 미리듣기 (로그인·결제 없이 무료)** — 완성곡 샘플 3곡을 첫 화면에서 바로 재생합니다. 한 곡이 끝나거나 다른 곡을 누르면 자연스럽게 전환돼요.
  | 샘플 | 분위기 | 대표 가사 | 파일 |
  |---|---|---|---|
  | 💕 연인 | 달콤한 어쿠스틱 인디 팝 | “민준아 생일 축하해” | `audio/samples/sample-lover.mp3` (50.18초, 1.21MB) |
  | 🎉 찐친 | 경쾌한 밴드 시티팝 | “지민아 오늘 네 날이야” | `audio/samples/sample-friend.mp3` (50.33초, 1.22MB) |
  | 🧡 부모님·가족 | 따뜻한 피아노 발라드 | “엄마 늘 감사하고 사랑해요” | `audio/samples/sample-parents.mp3` (50.26초, 1.21MB) |
  세 곡 모두 생성형 AI가 만들고 부른 한국어 곡이며, 무음이 아닙니다(평균 음량 약 -16.7dB). 샘플 카드의 `🎬 이 곡으로 카드 보기 →` 를 누르면 그 곡으로 받는 사람 화면을 바로 체험해요.
- **제작 폼** — 받는 사람 이름(`vocative.js` 호칭 자동 표기: `지민아`, `수아야`, `상현오빠`, `태형아`), 보내는 사람 이름, 생일(월·일), 사연(1~3줄, 최대 180자), 노래 분위기(샘플 3곡), 카드 테마 5종(`루비 파티`·`포근 크림`·`미드나잇 골드`·`🧸 포근 케이크`·`🏎️ 미드나잇 드리프트`), 사진 1장(Canvas로 180px 이하 WebP/JPEG 자동 압축), 파티 스티커.
- **유료 티어 & 간편결제 플로우**
  | 티어 | 가격 | 포함 |
  |---|---|---|
  | 라이트 | 2,900원 | AI 맞춤곡 1곡 + 사연 1줄 |
  | 스탠다드 ⭐추천 | 4,900원 | AI 2안 중 택1 + 사연 3줄 + 사진 |
  | 프리미엄 | 9,900원 | 재생성 3회 + MP3 다운로드 + 영구 보관 |
  티어를 누르면 **간편결제 모달**(카카오페이·토스페이, PG 연동 준비 중)이 뜹니다. 지금은 실제 결제 없이 **사전 오픈 알림 신청**(이메일 → 이 브라우저 localStorage에만 저장)과 **🎬 샘플 곡으로 카드 미리보기**(봉투 열기 → 케이크 촛불 끄기 → 올해의 생일 포춘 → 축하 팡팡)를 제공합니다. 결제 버튼은 `준비 중` 안내를 보여줍니다.
- **수신자 화면(무료 감상)** — 카톡 링크(`?card=…`)로 받는 사람은 1탭으로 봉투를 열어 노래·케이크·편지를 무료로 감상하고, 하단 **`🎂 나도 만들어 보내기`** 버튼으로 이어집니다. 촛불 끄기·포춘 카드·축하 팡팡·사진 연출·스토리 9:16·깔끔 보기는 그대로 유지합니다.
- **지금 카드에 흐르는 곡** — 유료 AI 맞춤곡 생성 연동 전까지는 고른 분위기의 **샘플 곡**이 재생되며, 화면 아래 안내가 `지금 흐르는 곡은 샘플 곡이에요. 유료 AI 맞춤곡에서는 “OO” 이름과 사연이 가사에 들어가요`라고 알려줍니다.
- **구버전 링크 호환** — v0.1~v0.3의 `?card=…`(템플릿 곡 `acoustic`·`musicbox`) 링크는 그대로 열립니다. 템플릿 MP3 2종은 호환용으로만 남겼고 새 UI에는 노출하지 않습니다.

---

## 파일 구조

```
index.html            화면 (랜딩 샘플 플레이어 / 만들기 / 받는 사람 / 간편결제 모달)
style.css             모바일 퍼스트(390px 기준) 스타일 · 테마 변수(5종) · v0.4 샘플·티어 UI
vocative.js           호칭·받침 판별 (브라우저·Node 공용)
tests/vocative.test.js  호칭 판별 테스트 (node tests/vocative.test.js)
app.js                라우팅 · 샘플 플레이어 · 폼 · 사진 압축 · 링크 인코딩 · 오디오 엔진 · 티어 모달 · 시네마틱 · 촛불/포춘/축하 팡팡
audio/samples/        샘플 곡 3종 (연인·찐친·부모님, 약 50초)
audio/                구버전 호환 템플릿 곡 2종 (template-acoustic / template-musicbox)
fonts/pretendard/     Pretendard Variable (SIL OFL 1.1)
fonts/nanumpen/       Nanum Pen Script — 손글씨 제목·포토 캡션 (SIL OFL 1.1)
fonts/pacifico/       Pacifico — 영문 손글씨 보조 (SIL OFL 1.1)
og.png                OG 배너 이미지 1200×630
icon-192/512.png      앱 아이콘
manifest.webmanifest  PWA 매니페스트
```

## 링크 형식

```
https://angelsanho-cpu.github.io/saengil-bureuming/?card=<base64url(JSON)>
JSON: {"v":1,"id":"…","to":"지민","from":"수아","msg":"올해도 건강하고 매일 웃자!\n지난 한 해 정말 고마웠어","song":"lover","theme":"cake","birth":"05-15","photo":"data:image/webp;base64,…","photoStyle":"polaroid","tag":"#오늘의주인공","d":"20261220"}
```

- `?demo=<base64url(JSON)>` — 샘플 카드 미리보기 모드(봉투에 `🎬 샘플 카드 미리보기` 칩과 `← 만들기로 돌아가기` 링크 표시). 랜딩 샘플 카드에서 열면 곡별 프리셋(민준/지민/엄마)이 payload에 담깁니다
- `?to=지민&from=수아&msg=...&song=friend&theme=gold` 형식도 지원
- `song`: `lover | friend | parents` (구버전 `acoustic | musicbox` 호환), `theme`: `ruby | cream | gold | drift | cake`, `photoStyle`: `polaroid | driftbw`, `birth`: `MM-DD`(구버전 `YYYY-MM-DD` 호환)
- 사연 `msg`는 줄바꿈을 포함해 최대 3줄·180자

## 오디오 방식

| 구분 | 방식 |
|---|---|
| 샘플 곡 | 생성형 AI로 새로 만든 한국어 보컬 완성곡 3종 (`audio/samples/`, 각 약 50초, 48kHz 스테레오 MP3 192kbps) |
| 받는 사람 재생 | 봉투 열기 1탭(사용자 제스처) 안에서 재생 시작 → 처음부터 끝까지 연속 재생, 가사 3줄 윈도우 표시 |
| 이름 | 노래 보컬에는 아직 들어가지 않음(샘플 곡). 화면 제목·배지·사연·공유 문구에는 호칭(`vocative.js`)이 적용됨 |
| 폴백 | MP3 로드 실패 시 Web Audio API로 '생일 축하' 멜로디(뮤직박스 음색) 합성 재생 |
| 효과음 | '축하 팡팡!' Web Audio '팡!' 사운드 |

## 데이터·프라이버시

- 카드 payload(`to, from, msg, song, theme, birth, photo, photoStyle, tag, d, id`)는 **URL 쿼리(`?card=`, Base64URL)** 에만 담깁니다. 서버·DB·로그가 없습니다. 생일은 연도 없이 `MM-DD`(월·일)만 담깁니다.
- 업로드 사진은 브라우저 Canvas에서 최대 180px·수 KB(WebP/JPEG)로 자동 압축되어 링크 안에만 담기며, 링크가 길어지면 안내 문구를 보여줍니다.
- 사전 오픈 알림 이메일은 서버로 보내지 않고 이 브라우저 `localStorage`에만 기억합니다(안내 문구에 명시).
- 받는 사람 화면은 `robots: noindex` 로 검색 노출을 막습니다.
- 유료 결제·AI 곡 생성은 아직 PG 심사 전 베타로, 실제 결제·생성은 이뤄지지 않습니다(모달에 안내).

## 로컬 실행

```bash
python3 -m http.server 8080
# http://localhost:8080/
```

---

*© 2026 생일부르밍 · 노래와 가사는 생성형 AI로 만들었으며 AI 생성 콘텐츠임을 안내합니다.*

## v0.5.0 — 짧은 링크 서버 (1단계)
- 카드를 만들면 `?c=8자` 짧은 링크로 바뀐다. 서버가 안 되면 기존 `?card=` 긴 링크를 그대로 쓴다(옛 링크도 계속 열림).
- 서버: 생일부르밍 전용 Supabase 프로젝트(약국 프로젝트와 분리). Edge Function 소스는 `supabase/functions/cards/index.ts`.
  - 표 `cards`: RLS 켜짐·정책 없음 → 브라우저는 표에 직접 못 닿고 함수만 통한다.
  - 사진은 비공개 버킷 `card-photos`, 열 때마다 1시간짜리 서명 주소로만 보인다.
  - 1년 뒤 자동 삭제(매일 pg_cron + 함수가 만료 사진 정리). 수정하면 이전 짧은 링크는 삭제 토큰으로 지운다.
- CSP `connect-src`·`img-src`에 서버 주소 추가, 개인정보 안내 문구를 "서버에 저장, 1년 뒤 자동 삭제, 링크 가진 사람만"으로 정정.

## v0.5.1 — 요청 횟수 제한 · 고화질 사진 · 공유 1줄
- 서버 요청 횟수 제한: 같은 IP(해시로만 저장, 2일 뒤 삭제) 10분 10회·하루 30회, 전체 하루 3000회. 넘으면 429 → 앱은 긴 링크로 자동 대체.
- 사진: 미리보기·긴 링크용 180px는 그대로, 짧은 링크용으로 최대 1080px 고화질(≈280KB 이하)을 따로 만들어 서버에 저장.
- 카톡 공유: 사연 첫 줄만(40자) + 짧은 링크. 짧은 링크가 만들어지는 중이면 최대 4초 기다렸다 공유.
- 보관 기간 1년 유지(사용자 확정 → 2026-12-20 v0.6.0에서 신규 카드부터 **90일**로 변경).
