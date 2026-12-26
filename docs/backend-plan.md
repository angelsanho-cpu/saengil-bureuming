# 생일부르밍 서버 설계안 (단축 링크 · 고화질 사진 · 결제 테스트 E2E · 내 주문 찾기)

> 상태: 1단계(단축 링크·고화질 사진)와 2·3단계 결제 테스트 E2E·내 주문 찾기는 v0.6.0에서, 보안 보강(키 없는 테스트 모드 차단·orders.mode·ALREADY_PROCESSED 조회·confirm/status 시도 제한·이메일 필수)은 v0.6.1에서, 리뷰 반영(서버 이메일 필수 검증·paid 재confirm mode·live 자동 승인 UI·보관 문구 사실화)은 v0.6.2에서, 리뷰 반영(보관 문구 정리·live 승인 실패 재시도/재결제 분기·confirm testMode 판정·완료 후 중복 UI 갱신 제거)은 v0.6.3에서, PG 가맹 심사용 사업자 정보 푸터·약관/개인정보/제공·환불 모달·결제수단 선택(카드·토스페이·카카오페이)은 v0.7.0에서, 리뷰 반영(토스 한국어 안내 tossMessage·not_pending status 분기·pay_mismatch 409 분리·rate_limited 4초 쿨다운·중복 문구 정리)은 v0.7.1에서, 리뷰 반영(DIRECT 결제창 USER_CANCEL 처리·`?pay=fail` 복귀 시 pending 주문 cancel·약관/개인정보 정정)은 v0.7.2에서, 리뷰 반영(confirm·cancel 레이스 방지·같은 페이지 취소 pending 정리·canceled 주문 재결제 안내·isUserCancelError 범위 축소)은 v0.7.3에서 구현됨. v0.8.0부터 **프론트 결제는 토스페이먼츠 직접 호출을 내리고 네이버 스마트스토어 결제 링크로 전환**했으며(모달의 `SMARTSTORE_PRODUCT_URL` 한 곳만 교체), `payments` Edge Function은 백엔드 보존 + 방어 2건을 반영했다. 이 파일은 공개 주소에서 열리므로 키·계정·개인정보를 적지 않아요.

## 0. 먼저 정할 것: 생일부르밍 전용 Supabase 프로젝트

- 지금 연결된 Supabase 프로젝트는 약국용 하나뿐이에요. 생일부르밍 카드·사진·주문을 거기에 넣으면 **브랜드 분리 원칙**이 깨지고, 약국 데이터와 같은 곳에 고객 사진이 쌓여요.
- 그래서 **생일부르밍 전용 프로젝트를 새로 만든 뒤** 아래를 진행해요. 새 프로젝트는 조직 요금제에 따라 비용이 붙을 수 있어서, 만드는 것은 사람이 확인하고 진행해요.

## 1. 단축 링크 + 고화질 사진 (1단계, 결제와 무관하게 먼저)

**왜:** 지금은 카드 전체(사진 포함)가 `?card=` 안에 들어가 링크가 수천 자예요. 카톡에서 URL이 수십 줄로 보이고, 사진도 150~180px로 줄여야 해서 드리프트 필름 프레임에서 깨져요.

| 항목 | 설계 |
|---|---|
| 링크 | `?c=8자리ID` (영문 대소문자+숫자 62진수 8자리 ≈ 2.1×10¹⁴ 경우의 수, 추측 불가) |
| 저장 | `cards` 테이블: `id`, `payload jsonb`(이름·사연·곡·테마·생일 월일), `photo_path`, `created_at`, `expires_at` |
| 사진 | Storage 비공개 버킷, 긴 변 1080px WebP. 카드 열 때 서명 URL(1시간)로만 보여줌 |
| 쓰기 | Edge Function `create-card` 하나로만 (입력 검증·크기 제한·욕설 필터·속도 제한). 테이블 직접 insert는 막음(RLS) |
| 읽기 | Edge Function `get-card?c=` → payload + 사진 서명 URL. 목록 조회 API는 만들지 않음 |
| 보관 | **기본 90일 뒤 자동 삭제**(`expires_at`, 매일 정리 작업 · 2026-12-20 v0.6.0에서 1년→90일). 만든 사람이 지울 수 있게 삭제용 비밀 토큰을 만들 때 한 번 보여줌 |
| 실패 시 | 서버가 안 되면 지금 방식(`?card=`)으로 자동 폴백 — 링크는 길어도 카드는 열림 |
| 구버전 | 기존 `?card=` · `?to=` 링크는 계속 열림 |

**바꿔야 하는 안내 문구 (서버 저장으로 바뀌는 순간 거짓이 됨):**
- 지금: 「사진과 생년월일은 서버에 저장되지 않아요.」
- 바꿀 문구: 「사진과 사연은 카드를 열기 위해 서버에 저장되고, 90일 뒤 자동으로 지워져요. 링크를 가진 사람만 볼 수 있어요.」
- 개인정보 처리방침 페이지(수집 항목·보관 기간·삭제 방법·문의처)를 같이 올려야 해요.

## 2. 결제 테스트 키 E2E (2단계)

앵뚜기·산뚜기 합의대로 **테스트 키로 끝까지 먼저 붙이고, 실제 돈은 PG 정식 심사 뒤 키만 교체**해요. 쿠폰코드 병행은 하지 않아요.

```
결제창(테스트 클라이언트 키) → 성공 리다이렉트(paymentKey, orderId, amount)
 → Edge Function confirm-payment: 서버에서 금액 재검증 + PG 승인 API(시크릿 키는 Supabase 비밀값에만)
 → orders 테이블 status=paid → 생성 작업 큐 → AI 곡 생성(30~90초)
 → 완료 시 cards 에 곡 URL 저장, 실패 시 자동 전액 환불 API 호출 → status=refunded
```

- `orders`: `order_id`, `tier`, `amount`, `status`(pending/paid/failed/refunded/canceled), `mode`(`test`/`live`, default `test`), `payment_key`, `buyer_email`(필수 — 주문 확인·곡 전달·내 주문 찾기, 소문자 정규화), `card_id`, `created_at`, `paid_at`, `updated_at`; `regen_left`(기본 1)는 곡 생성 붙일 때
- **결제 모드 가드(v0.6.1)**: `TOSS_SECRET_KEY`가 없으면 `create`·`confirm`은 `503 pay_unavailable`. 키 없이 검증만 하는 서버 테스트 모드는 `PAY_TEST_MODE=1` 시크릿을 명시했을 때만 동작.
- **승인 후 저장 실패 복구(v0.6.1)**: 토스가 `ALREADY_PROCESSED_PAYMENT`(이미 처리됨)를 돌려주면 `GET /v1/payments/{paymentKey}`로 조회해 `status=DONE` + `orderId`·`totalAmount` 일치 시 `paid`로 마무리. 토스 호출 타임아웃 8초.
- **시도 제한(v0.6.1)**: `create`·`confirm`·`status`·`lookup` 모두 `rate_check` RPC.
- **이메일 필수 서버 검증(v0.6.2)**: `create`는 `buyerEmail`이 비었거나 형식이 틀리면 `400 { ok:false, error:'bad_email' }`. 이미 `paid`인 주문의 재confirm `testMode`는 환경 키가 아니라 `order.mode === 'test'`로 판단. 주문 정보 보관 기간은 개인정보 처리방침 확정 전까지 안내하지 않고, v0.6.3부터 이메일 안내를 "입력한 이메일은 주문 확인과 곡 전달에만 써요."로 정리(주문 자동 삭제 작업은 아직 없음).
- **live 승인 실패 분기(v0.6.3)**: `confirm` 실패 시 `app.js`가 `error`/HTTP 상태로 일시적(네트워크·5xx·`pg_unreachable`·`toss_network`·`save_failed`·`read_failed`·`rate_limited` → "다시 확인하기")과 확정적(`invalid_amount`·`not_pending`·`not_found`·`bad_request`·`missing_payment_key`·`pay_failed` → "처음부터 다시 결제하기")을 갈라 안내한다. 완료 화면의 `testMode`는 서버 `confirm` 응답값만 사용.
- **승인 실패 세분화(v0.7.1)**: 토스 승인 거절 응답의 `message`(한국어 안내)를 `tossMessage`로 함께 반환하고 클라이언트가 우선 표시한다(원본 `code`는 괄호에 작게). 토스가 `ALREADY_PROCESSED_PAYMENT`를 돌려줬으나 `GET /v1/payments/{paymentKey}` 조회가 주문(`orderId`·`totalAmount`)과 일치하지 않으면 `409 pay_mismatch`로 분리한다(재결제 버튼 숨김, 주문번호 복사·고객센터 문의 안내). `not_pending`(409)은 현재 주문 `status`를 함께 내려 `failed`면 "처음부터 다시 결제하기", 그 밖의 상태(`paid`/`refunded`/`canceled` 등)면 "이미 처리된 주문이에요" 안내 + 내 주문 찾기 유도(재결제 버튼 숨김)로 가른다. `rate_limited`(429)는 4초 쿨다운 카운트다운 뒤 다시 연다. `isConfirmRetryable`에서 서버가 보내지 않는 `toss_network`·`network` 문자열은 제거(실제 네트워크 예외 `status === 0` 분기는 유지).
- **결제 취소·pending 주문 정리(v0.7.2)**: 토스페이·카카오페이 DIRECT 자체창에서 사용자가 직접 취소(`USER_CANCEL` 또는 메시지에 `USER_CANCEL`·`취소`)하면 통합결제창으로 다시 열지 않고 “결제를 취소했어요.” 안내 후 결제 폼으로 돌아간다(파라미터·계약 사유 등 시스템 오류만 통합결제창 대체). `payments`에 `action:'cancel'`을 추가해 `orderId`(선택 `email` — 있으면 `buyer_email`과 일치할 때만)로 `pending` 주문만 `canceled`로 바꾸고, 그 밖의 상태는 바꾸지 않고 `{ ok:true, status, skipped:true }`를 돌려준다(멱등, 호출 제한 `pay_cancel`). `orders.status` check 제약에 `canceled`를 더하는 마이그레이션 `supabase/migrations/20261220_v072_orders_canceled.sql`을 적용한다. `app.js` `handlePayReturn()`은 `?pay=fail` 복귀 시 `cancel`을 best-effort로 호출한다(실패해도 화면 안내·URL 정리는 정상). `orderStatusKo`에 `canceled`(결제 취소) 표시를 추가했다.
- **confirm·cancel 레이스 방지·취소 정리(v0.7.3)**: `markPaid()`는 토스 승인 성공 시 `.in('status', ['pending','canceled'])`로 `paid`로 올려 승인 직전/도중 `cancel`이 먼저 들어가도 `canceled`로 남지 않는다. `action:'cancel'`은 `email` 필수(없거나 형식 오류 400 `bad_email`, 주문의 `buyer_email`과 불일치 403 `forbidden`). `app.js`는 `payOrder`에 `email`을 함께 보관·sessionStorage에 저장하고, `startTossPayment()` 바깥 catch에서는 `resetPayFlow(true)` 전에 `orderId`·`email`을 지역 변수로 복사해 best-effort로 `cancel`을 호출한다(같은 페이지 내 취소·결제창 이탈 포함). `describeConfirmFailure()`는 `not_pending` + `status:'canceled'`를 `restart`로 분류해 "취소된 주문이에요. 처음부터 다시 결제해 주세요." + 처음부터 다시 결제하기 버튼을 노출한다. `isUserCancelError()`는 `USER_CANCEL`·`PAY_PROCESS_CANCELED` 코드와 `사용자…취소` 메시지만 사용자 취소로 인정한다.
- **약관·개인정보 정정(v0.7.2)**: 이용약관 제4조 `이용자의 의무`로 제목 정정. 보관 기간은 “카드·사연·사진: 생성일로부터 90일 보관 (기존 1년 보관 정책이 적용된 카드는 1년)”(실제 `cards.expires_at` 기본값과 일치). 개인정보 처리방침 수집 항목에 `요청 횟수 제한용 IP 해시(2일 보관)`·`카드 삭제 토큰(서버에는 해시로 저장)`·`브라우저 저장 토스 customerKey`를 추가, `개인정보 처리 위탁`에 `Supabase Inc. (서버 운영 및 데이터 저장)`, `개인정보 보호책임자` 항목을 명시했다.
- **결제수단 선택(v0.7.0)**: 결제 모달에서 신용·체크카드(`method:'CARD'` 통합결제창) / 토스페이(`method:'CARD'`, `card:{ flowMode:'DIRECT', easyPay:'TOSSPAY' }`) / 카카오페이(`card:{ flowMode:'DIRECT', easyPay:'KAKAOPAY' }`)를 고른다. 토스페이먼츠 v2 SDK 테스트 키 실브라우저에서 자체창(DIRECT)이 정상 열림(토스페이 `pay.toss.im`, 카카오페이 `online-payment.kakaopay.com`)을 확인했고, 자체창을 열지 못하면 통합결제창(`method:'CARD'`)으로 자동 대체한다. 서버 `confirm` 승인 흐름은 결제수단과 무관하게 동일.
- **사업자 정보·약관(v0.7.0)**: `index.html` 하단 푸터에 상호명·대표자명·사업자등록번호·사업장 주소·고객센터를 표시하고, 같은 페이지 모달 `#modal-legal`로 이용약관·개인정보 처리방침·제공·환불 안내를 연다(외부 `.html` 이동 없음 — 미니앱 호환). 사업자 정보 표시(전자상거래법·PG 심사)는 `index.html`에만 두고, `tests/security/static_check.py`가 다른 파일에 새면 실패로 잡는다. 모달은 URL 해시 `#terms` · `#privacy` · `#refund`로 바로 열리고(`hashchange` 대응, 닫으면 해시를 지운다), 탭을 바꾸면 해시도 같이 바뀐다.
- 카드 연결(`card_id`)은 곡 생성 기능이 붙을 때 연결한다(아직 미연결).
- 금액은 **클라이언트 값을 믿지 않고** 서버의 티어 표에서 다시 계산
- 재생성 1회: 「이름 발음 오류·가사 누락」 신고 버튼 → `regen_left` 1 차감 후 재생성
- 필요한 것: PG사 테스트 키(클라이언트·시크릿), 생성형 음악 API 키 — 모두 Supabase 비밀값에만 저장, 저장소에는 절대 커밋하지 않음

## 3. 내 주문 찾기 · 로그인 (2단계와 함께)

| 방식 | 내용 |
|---|---|
| 비회원 | 결제 완료 화면·메일에 **주문번호**를 보여주고, 「이메일 + 주문번호」로 내 주문 찾기 (틀린 시도 속도 제한) |
| 매직링크 | Supabase Auth 이메일 매직링크 — 추가 심사 없이 바로 가능, 기기 바꿔도 같은 이메일로 다시 찾기 |
| 카카오 로그인 | 카카오 디벨로퍼스 앱 등록·비즈 앱 전환이 필요해서 3단계로. Supabase Auth 카카오 공급자로 붙이면 코드 변경은 작음 |

## 4. 마이크 제거 (완료, v0.4.2)

카톡에서 카드를 열 때 마이크 권한 팝업이 뜨지 않도록 `getUserMedia` 호출을 없애고, 촛불은 **탭 한 번**으로 끄게 바꿨어요.

## 5. iOS Safari · 카톡 인앱 브라우저 검증 범위

원격 환경에는 실제 아이폰이 없어요. **코드·에뮬레이터로 확인할 수 있는 것**과 **실기기로만 확인되는 것**을 나눠요.

| 확인 항목 | 원격(코드·WebKit 엔진·에뮬레이터) | 실기기 필요 |
|---|---|---|
| 첫 탭 안에서 재생 시작(자동재생 정책) | ✅ 봉투 탭 핸들러 안에서 `play()` 호출하는지 코드 확인 | 카톡 인앱에서 실제로 소리 나는지 |
| 무음 스위치 | ❌ 시뮬레이션 불가 | ✅ `<audio>`는 무음 스위치를 무시하는 게 보통이지만 iOS 버전·인앱마다 달라 꼭 확인 |
| safe-area(노치·홈바) | ✅ `env(safe-area-inset-*)` 적용 코드 확인, 390×844 화면 | 실제 노치 위치·홈바 겹침 |
| 공유 시트(`navigator.share`) | ✅ 지원 여부 분기·취소(AbortError) 처리 코드 | 카톡 인앱에서 공유 시트가 뜨는지, 완료 판정 |
| 클립보드 복사 | ✅ `navigator.clipboard` + 임시 textarea 폴백 코드 | 인앱 브라우저 권한 동작 |
| 사진 업로드·압축 | ✅ Canvas WebP/JPEG 폴백 코드, 용량 | HEIC 사진 선택, 메모리 |
| CSP | ✅ Chromium에서 위반 0건 확인 | Safari에서 위반 없는지 |
| 진행바 드래그·탭 | ✅ 포인터·터치 이벤트 코드 | 실제 스크롤과 충돌 없는지 |

**실기기 30분 점검표 (사람이 직접):** ① 무음 스위치 켜고 카톡으로 받은 링크 열기 → 봉투 탭 → 소리 ② 카톡 인앱·사파리 각각 공유하기 → 취소·완료 ③ 사진 첨부(HEIC) → 카드 확인 ④ 깔끔 보기 진입·탈출 ⑤ 「← 이전」 버튼 ⑥ 촛불 탭 → 포춘 카드 → 공유·답장

## 6. v0.8.0 — 스마트스토어 결제 연결 · 1년 보관 연장 · `payments` 보존 · `generate-song` 연동 규격

### 6-1. 프론트 결제 경로 (스마트스토어)

- `app.js` 맨 위 `SMARTSTORE_PRODUCT_URL` 하나로 스마트스토어 상품 링크를 관리한다. **상품 등록 후 이 한 줄만 교체**하면 모달의 `🛒 스마트스토어에서 결제하기 →` 버튼이 그 상품 페이지로 연결된다(기본값은 스마트스토어 가게 주소).
- 결제 모달(`#modal-upgrade`)은 티어 탭(라이트 2,900 · 스탠다드 4,900 · 프리미엄 9,900) · 포함 내역 · **1년 보관 연장 `+2,900원` 체크박스** · 합계 금액 자동 계산 · 전달 안내 문구("스마트스토어 결제 후 24시간 이내로 전달해 드려요. 급하시면 네이버 톡톡으로 문의 시 평균 1시간 이내로 받아보실 수 있어요!")만 둔다. 프리미엄은 영구 보관 기본 포함이므로 체크박스가 비활성·기본 체크로 표시되고 합계는 9,900원이다.
- 금액 규칙: 라이트 2,900 / 스탠다드 4,900 / 프리미엄 9,900 / 1년 보관 연장 +2,900(라이트·스탠다드만, 프리미엄은 영구 보관 포함). 합계 = 티어 + (연장 선택 시 2,900).
- 보관 기간: 카드 기본 90일(`cards.expires_at` 기본값). 1년 보관 연장·프리미엄(영구 보관)은 **스마트스토어 주문 확인 후 운영자가 해당 카드의 만료일을 연장/제거**하는 수동 처리로 시작한다(자동 연장은 스마트스토어 주문 연동 전까지 미구현 — 남은 일).
- 클라이언트의 토스페이먼츠 SDK 로드·테스트 키·결제수단 선택·주문 조회 UI는 제거했고, CSP에서 `js.tosspayments.com`·`*.tosspayments.com`도 뺐다.

### 6-2. `payments` Edge Function (백엔드 보존 + 방어 2건)

프론트는 더 이상 호출하지 않지만 코드·테이블은 삭제하지 않고 유지한다. v0.8.0 반영:

1. `confirm` — 주문이 `canceled`여도 `paymentKey`가 있고 `amount === order.amount`이면 `tossPaidMatches(orderId, amount, paymentKey)`로 실제 결제를 조회해 `DONE`·금액 일치 시 `markPaid()`로 `paid` 복구(`restored:true`). 조회 실패(타임아웃·네트워크)는 502 `pg_unreachable`, 일치하지 않으면 기존처럼 409 `not_pending`.
2. `cancel` — 이메일 불일치 시 `403 forbidden` 대신 `lookup`과 동일하게 `404 not_found`(주문·이메일 존재 여부 비노출).

### 6-3. 생성형 음악 API 연동 규격 (`supabase/functions/generate-song/index.ts` 스텁)

- **시크릿(저장소 금지)**: `MUSIC_API_KEY`(필수), `MUSIC_API_URL`(선택), `MUSIC_MODEL`(선택), `MUSIC_TIMEOUT_MS`(기본 120000).
- **요청** `POST /generate-song` (verify_jwt=false): `{ orderId, tier:'light'|'standard'|'premium', song:'lover'|'friend'|'parents'|'helium', name, callName?, msg, extraYear? }`.
- **응답**: 키 없음 → `503 { ok:false, error:'music_not_configured' }`, 키 있음·제공자 호출부 미연결 → `501 { ok:false, error:'provider_not_wired' }`. 연결 후에는 `200 { ok:true, jobId, status:'queued', orderId, tier, song, amount, addon1y }`.
- **서버 검증·금액**: `tier`·`song` 목록 검증, `name` 12자·`msg` 180자/3줄 제한, 금액은 서버 표로 재계산(프리미엄은 `addon1y=false`).
- **제공자 어댑터**: `requestProvider(input)` 한 곳만 제공자 규격에 맞춰 채우면 된다. 요청 프롬프트는 `buildPrompt()`에 분리(분위기·호칭·사연·이름을 첫 소절/후렴에).
- **생성 후 흐름(구현 예정)**: `queued` → 제공자 요청(타임아웃 120초) → 오디오를 비공개 버킷에 저장 → 카드 `song_url` 갱신 → 상태 `done` → 사용자 링크 안내. 실패 시 오류 코드 기록 + 환불/재생성 안내.
- **헬륨가스 버전**: `song:'helium'`도 같은 파이프라인으로 요청하며, 라이트부터 전 유료 티어에서 선택 가능(무료 미리듣기는 18.17초 `audio/samples/sample-helium.mp3`만 제공 — v0.8.1에서 보컬이 바로 시작하는 10.02~29.10초 하이라이트 구간을 피치 1.55·템포 1.05 A안으로 교체).

## 7. v1.1.0 — `cards.song_url` · 주문 접수(`order-intake`) · 진행 상태

### 7-1. 적용 순서 (Supabase 대시보드)

1. **SQL**: `supabase/migrations/20261224_v110_song_url_and_order_intake.sql` 전체 실행
   — `cards.song_url` 컬럼, 비공개 버킷 `card-songs`, `orders`에 `source`·`order_code`·`song`·`mood`·`recipient_name`·`call_name`·`sender_name`·`birth_md`·`message`·`deliver_channel`·`keep_label`·`ref`·`extra_year`·`progress` 컬럼과 제약.
2. **Edge Function `cards` 재배포** (`supabase/functions/cards/index.ts`)
   — GET 응답에 `songUrl` 추가(1시간 서명 URL), payload `call` 허용. 컬럼이 없으면 예전 select로 폴백하므로 순서가 바뀌어도 앱은 안 깨진다.
3. **Edge Function `order-intake` 새로 배포** (`supabase/functions/order-intake/index.ts`, `verify_jwt=false`)
   — 배포 전에는 앱이 POST에서 404를 받아도 조용히 「주문코드가 메모에 들어 있어요」 상태로 남고 주문 메모·주문코드는 그대로 동작한다.

### 7-2. 맞춤곡 붙이기 (수동 파이프라인)

- 받는 사람 카드의 `?c=XXXXXXXX`가 카드ID다(주문 메모 첫 줄 `카드:` 링크).
- ① Supabase Storage → `card-songs`(비공개) 버킷에 `XXXXXXXX.mp3` 업로드
- ② `update public.cards set song_url = 'XXXXXXXX.mp3' where id = 'XXXXXXXX';`
- 받는 분이 같은 링크를 다시 열면 샘플 대신 맞춤곡이 흐르고, 서명 URL(1시간)이 만료돼 실패하면 앱이 「다시 불러오기」로 카드를 다시 불러 새 서명 URL을 받는다. `song_url`은 `card-songs` 경로 또는 `https://mxeximgvzodeconahsyr.supabase.co/storage/v1/object/...` URL만 허용(CSP `media-src`와 동일).

### 7-3. 주문 접수 · 진행 단계 (스마트스토어 수동 주문)

- 앱 `order-intake` **POST** `{ code:'SB-MMDD-XXXX', cardId, tier, extraYear, song, mood, to, call, from, birth, msg, channel, email, keep, ref }` → `orders`에 `order_id=order_code=code`, `source='smartstore'`, `status='pending'`, `progress='received'`, `mode='live'`. 금액은 서버 표로 재계산(라이트 2,900 / 스탠다드 4,900 / 프리미엄 9,900 / 1년 연장 +2,900).
- 앱 `order-intake` **GET** `?code=SB-…&card=<카드ID>` → `{ status, progress }` (둘 다 맞아야 응답, 요청 제한 `order_get`).
- 운영 SQL 예:
  - 결제 확인: `update public.orders set status='paid', paid_at=now(), updated_at=now() where order_code='SB-1224-7K3Q';`
  - 단계 이동: `update public.orders set progress='producing', updated_at=now() where order_code='SB-1224-7K3Q';`
  - 단계: `received`(접수) → `lyrics`(가사) → `producing`(제작) → `review`(검수) → `delivered`(전달)
- 앱의 진행 트래커(결제 모달) 「진행 확인」 버튼이 이 GET을 호출해 5칸 상태 바를 갱신한다.

## 8. v1.1.1 · v1.1.2 변경 요약 (Edge Function · DB)

### 8-1. v1.1.1 (2026-12-25, `main 28d7c66`) — 이미 배포됨

- SQL `supabase/migrations/20261225_v111_orders_short_id.sql`: `orders.short_id text`(NULL 허용) + 부분 인덱스 `orders_short_id_idx`.
- `cards`: `PATCH /cards?c=&t=`(같은 id 내용만 수정, 수정 토큰 검증) · CORS에 PATCH 추가 · `DELETE`는 `song_url`이 있거나 `orders.short_id`가 걸린 카드면 `409 has_order`.
- `order-intake`: `shortId`(8자 alnum · 카드 존재 · 만료 전) 검증 `400 bad_short`, `orders.short_id` 저장, `paid` 또는 `progress≠received`면 `409 locked`.
- 앱: 수정은 PATCH(같은 링크 유지), 주문 접수에 `shortId`, 사진 카드 새로고침 복원, 티어·1년 연장 변경 시 주문 메모 다시 복사.

### 8-2. v1.1.2 (2026-12-26, 브랜치 `v1.1.2-p0`) — P0 패치

**DB 마이그레이션 없음.** Edge Function은 `cards` 하나만 바뀐다(GET 응답에 `expiresAt`·`tier` 추가).

- `cards` GET `?c=XXXXXXXX` 응답(v1.1.2):
  - `expiresAt`: `cards.expires_at` 원본(ISO). 받는 화면의 「이 카드는 YYYY년 M월 D일까지 보관돼요」 표시용.
  - `tier`: 이 카드에 연결된 주문(`orders.short_id = ?c=` 최신 1건)의 `tier`(light·standard·premium). 받는 화면의 `⬇ 맞춤곡 MP3 저장` 링크를 **프리미엄에만** 보이게 하는 게이트. 주문이 없거나 조회 실패면 `null`.
  - 앱은 `expiresAt`이 없으면 만료일 줄을 숨기고, `tier`가 없거나 premium이 아니면 MP3 링크를 숨긴다(안전 폴백 — 함수를 먼저 올리지 않아도 크래시 없음).
  - **배포 순서**: ① `cards` 함수 재배포 → ② 프런트(`main` 머지). 반대로 하면 프런트가 먼저 올라간 짧은 구간에 MP3 링크가 모든 맞춤곡 카드에서 숨겨진다(듣기·결제·주문에는 영향 없음).
- 응답 예: `{ payload, photoUrl, songUrl, expiresAt: "2027-03-26T02:00:00+00:00", tier: "premium" }`.
- 운영 메모: 프리미엄 「영구 보관」은 기존처럼 운영자가 `update public.cards set expires_at = '2099-12-31' where id='XXXXXXXX';` 처럼 연장한다(만료일이 20년 넘게 남으면 앱은 「영구 보관으로 열려 있어요」로 표시).
- 앱 쪽 변경(같은 버전): 첫 화면 무료(범용곡)·유료(이름·사연 맞춤) 병기, 헤더 `라이트 2,900원~` + 결제 모달 시작 티어 라이트(2,900원) + 티어 탭에 가격 표시(가격 자체는 불변), 받는 화면 답장·나도 만들기 CTA와 만료일, 결제 전 이름·생일·카드 게이트(이름·생일·카드가 없으면 스마트스토어 이동을 막고 그 자리에서 카드·주문 메모를 준비), 결제 모달·약관 모달·스토리 카드 모달 포커스 트랩과 배경 `inert`, 개인정보 처리방침에 주문 접수 항목·자동 전송 시점·시행일(2026-12-26) 반영, 템플릿 토스트 오타 수정.
- 캐시 버스팅: `app.js?v=39`, `style.css?v=28`, `vocative.js?v=16`. 서비스 워커(`sw.js`) 없음.

### 8-3. v1.1.3 (2026-12-26, 브랜치 `v1.1.3-patch`) — 추가 사용성 패치

**DB 마이그레이션 없음 · Edge Function 변경 없음(`cards`·`order-intake` 재배포 불필요).** 프런트(`index.html`·`app.js`·`style.css`)만 바뀐다.

- 받는 화면 오디오: `<audio id="player" preload="none">` + `Engine.setSong`이 `src`만 지정(`audio.load()` 제거) → 봉투 열기 전 곡 다운로드 0. 재생은 「봉투 열기」 탭의 `audio.play()`가 시작한다.
- `?ref=` 값: 받는 화면의 「나도 만들기·답장」 링크가 `&ref=card_<짧은 링크 id 소문자>`를 붙인다(13자, `REF_RE` 통과). `order-intake`의 `txt(body.ref,16)`·주문 메모 `유입:` 그대로 수용 — 서버 변경 없음. 앱은 `localStorage.sb_ref_ls`에 30일 보관.
- `?c=` 카드 불러오기 오류 구분: 400·404만 「보관 기간(90일) 지났거나 지워진 카드」, 429·5xx·네트워크·시간초과는 「연결이 잠시 원활하지 않아요」 + `↻ 다시 불러오기`(같은 `?c=`로 `GET /cards` 재시도).
- 짧은 링크 생성 실패 시 앱이 결제를 멈춘다(주문 메모 미복사, `order-intake` POST 없음, 스마트스토어 이동 차단). 긴 `?card=` 링크만 있는 카드도 결제 전에 짧은 링크를 다시 시도.
- 결제 모달 고정 바에 3단계 안내 줄(`#pay-sticky-steps`)과 번호 버튼(`① 주문 메모 복사`·`② 결제하기`). 주문 메모 `곡:` → `카드 기본곡:` / `곡 제작: AI` → `맞춤곡 제작: AI`. 주문 트래커(`#order-track`)를 모달 맨 위(`#pay-tier-hint` 아래)로 옮겨 주문이 있으면 스크롤 없이 보인다.
- 받는 화면: 인라인 `#cel-cta`가 뷰포트에 들어오면 `.viral-bar`를 hidden(IntersectionObserver, 스토리·깔끔 모드는 예외).
- 캐시 버스팅: `app.js?v=40`, `style.css?v=29`, `vocative.js?v=16`. 서비스 워커(`sw.js`) 없음.
