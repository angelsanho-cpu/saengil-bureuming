#!/usr/bin/env python3
"""생일부르밍 v1.1.10 정적 UX·개인정보 점검 (브라우저 없이 · 무료 · GitHub Actions self-check 단계).

검사 항목
  1. 메타: referrer no-referrer · viewport · CSP
  2. 내 기기 미리보기(?preview=) 개인정보 최소화 고지(제작 화면·모달·푸터·개인정보 처리방침) + 확인 대화상자·세션 저장 코드
  2b. 펼친 화면 2열 레이아웃 · 고정 헤더 높이 · scroll-margin-top 규칙(정적)
  3. privacy.html 이 앱 안 개인정보 처리방침(#legal-privacy) 문구와 100% 같은지
  4. 대비 4.5:1: 밝은 배경의 옅은 회색 글씨 색이 남아 있지 않은지 · 히어로 그라데이션 글씨 대비
  5. 44px 터치 영역 규칙(진행바·호칭 칩·템플릿 칩·뒤로가기 등) · :focus-visible 규칙
  6. 존칭 문장 일관성 코드(정적): app.js 가 vocative.js 도우미를 쓰고, 옛 반말/조사 패턴이 없는지
  7. 카카오 SDK 지연 로드(첫 화면에서 88KB 를 바로 받지 않음) · 캐시 버스터 버전
"""
import os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
index = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
css = open(os.path.join(ROOT, 'style.css'), encoding='utf-8').read()
js = open(os.path.join(ROOT, 'app.js'), encoding='utf-8').read()
priv_path = os.path.join(ROOT, 'privacy.html')
privacy = open(priv_path, encoding='utf-8').read() if os.path.exists(priv_path) else ''

rows = []
def check(ok, label, detail=''):
    rows.append(('PASS' if ok else 'FAIL', label, detail))

def lum(rgb):
    a = [v / 255 for v in rgb[:3]]
    a = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in a]
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]
def ratio(a, b):
    la, lb = lum(a), lum(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
def hexrgb(h):
    h = h.lstrip('#')
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    return [int(h[i:i + 2], 16) for i in (0, 2, 4)]

# 1. 메타
check('<meta name="referrer" content="no-referrer">' in index, 'index.html: referrer no-referrer 메타')
check('name="viewport"' in index and 'http-equiv="Content-Security-Policy"' in index, 'index.html: viewport · CSP 메타')
check('<meta name="referrer" content="no-referrer">' in privacy, 'privacy.html: referrer no-referrer 메타')

# 2. 내 기기 미리보기(?preview=) 개인정보 최소화 고지 · 확인 대화상자 · 저장 코드
notes = re.findall(r'class="hint demo-url-note"[^>]*>(.*?)</p>', index, re.S)
check(len(notes) == 2 and all('내 기기 미리보기(주소에 이름·사연 없음)' in n and '실제 선물 공유 링크' in n and '?preview=' in n and '암호화 아님' in n for n in notes),
      'index.html: 미리보기 고지 2곳(제작·결제 모달) — 내 기기 미리보기와 실제 선물 공유 링크 구분·암호화 아님 안내', f'{len(notes)}곳')
foot_at = index.find('class="foot-privacy"')
check('미리보기(?preview=)는 주소에 이름·사연 없이 무작위 코드만' in index[foot_at:foot_at + 1000],
      'index.html: 푸터 개인정보 안내가 미리보기 주소 최소화와 일치')
check('id="modal-demo-consent"' in index and 'id="btn-demo-consent-go"' in index and 'id="btn-demo-consent-cancel"' in index,
      'index.html: 미리보기 전 안내 대화상자(modal-demo-consent) 존재')
check('이 기기에서 미리보기를 열까요?' in index and '세션에만' in index, 'index.html: 미리보기 안내 대화상자 문구(?preview=·세션 보관)')
pm = re.search(r'<article class="legal-body" id="legal-privacy"[^>]*>(.*?)</article>', index, re.S)
pbody = pm.group(1).strip() if pm else ''
check('세션 저장소에만' in pbody and '확인을 받습니다' in pbody and '?preview=' in pbody and '?demo=' in pbody,
      'index.html: 개인정보 처리방침 미리보기 문단이 ?preview= 보관·확인 절차·예전 ?demo= 안내와 일치')
check('2026년 12월 31일' in pbody, 'index.html: 개인정보 처리방침 변경일(2026-12-31) 기록')
check('function storePreview(payload)' in js and "location.pathname + '?preview=' + previewId" in js and "q.get('preview')" in js,
      'app.js: 미리보기 내용은 세션 저장소에만 저장하고 주소에는 무작위 코드(?preview=)만')
check("mode: 'preview_missing'" in js and "const demo = q.get('demo')" in js, 'app.js: 저장 없는 미리보기 안내 + 예전 ?demo= 링크 호환 유지')

# 2b. 펼친 화면 2열 · 고정 헤더 · 스크롤 여백 (정적)
check('--sb-topbar-h:66px' in css and '--sb-sticky-h:calc(var(--sb-topbar-h) + var(--sb-tabs-h))' in css and '.main-tabs{top:var(--sb-topbar-h);background:#fffaf5}' in css,
      'style.css: 고정 상단바 높이·탭 sticky 위치·불투명 배경')
check('@media (min-width:840px) and (min-height:600px)' in css and 'body[data-tab="create"] .create-grid{display:grid' in css,
      'style.css: 펼친 화면(≥840px) 카드 미리보기+입력 2열')
check('body[data-tab="create"] .create-side{position:sticky' in css, 'style.css: 2열 미리보기 sticky')
check('scroll-margin-top:calc(var(--sb-sticky-h) + 12px)' in css, 'style.css: 고정 헤더 아래 숨지 않게 scroll-margin-top')
check('#view-create{padding-bottom:calc(128px + env(safe-area-inset-bottom))}' in css, 'style.css: 하단 고정 CTA 여유 패딩')
check('class="create-grid"' in index and 'class="create-side"' in index and 'class="create-fields"' in index, 'index.html: 2열 래퍼(create-grid/create-side/create-fields)')

# 3. privacy.html == 앱 안 개인정보 처리방침 (문구 100% 동일)
def norm(s):
    s = re.sub(r'<[^>]+>', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()
if privacy:
    pp = re.search(r'<article class="legal-body" id="legal-privacy"[^>]*>(.*?)</article>', privacy, re.S)
    check(bool(pp) and norm(pp.group(1)) == norm(pbody), 'privacy.html: 앱 안 개인정보 처리방침과 문구 100% 일치')
    check('style.css?v=36' in privacy and 'no-referrer' in privacy, 'privacy.html: 스타일 버전·referrer 설정')
else:
    check(False, 'privacy.html 존재')

# 4. 대비
bad_colors = ['#937b74', '#a38a82', '#8a7a74', '#8a716a', '#9a8079', '#9a827a', '#8a736c', '#6b7a64']
left = [c for c in bad_colors if c in css.lower()]
check(not left, 'style.css: 4.5:1 미만 옅은 회색 글씨 색 제거', ', '.join(left))
# 히어로 그라데이션 글씨 — 모든 색 정지점이 가장 밝은 배경(#ffe3d9)에서 4.5:1 이상
g = re.search(r'\.hero \.txt-grad\{background:linear-gradient\(100deg,([^)]+)\)', css)
stops = re.findall(r'#[0-9a-fA-F]{3,6}', g.group(1)) if g else []
cr = [ratio(hexrgb(s), hexrgb('#ffe3d9')) for s in stops]
check(bool(stops) and min(cr) >= 4.5, 'style.css: 히어로 그라데이션 글씨 최소 대비 ≥ 4.5', ', '.join(f'{s} {r:.2f}' for s, r in zip(stops, cr)))
# 흰 글씨가 얹히는 분홍 버튼 그라데이션 끝색(#c93a12) 대비
check(ratio([255, 255, 255], hexrgb('#c93a12')) >= 4.5, 'style.css: 주요 버튼 흰 글씨 대비 ≥ 4.5 (#c93a12)')
# 스마트스토어 버튼 초록
check('.btn-smartstore{background:#007a42}' in css and ratio([255, 255, 255], hexrgb('#007a42')) >= 4.5,
      'style.css: 스마트스토어 버튼 흰 글씨 대비 ≥ 4.5 (#007a42)')
# 티어 패널 티어 가격·안내 글씨 밝은 색으로 통일
check('.tier-pick-go,.tier-pick.is-hot .tier-pick-price{color:#fff4e8}' in css, 'style.css: 티어 패널 노란 글씨 → 밝은 흰색(#fff4e8) 대비 확보')

# 5. 44px 터치 · 포커스
for rule in ['.sample-prog{height:44px', '.call-chip,.tmpl-chip,.btn-ics,.sample-card-preview,.demo-back,.tag-opt,.recent-btn{min-height:44px}',
             'body.receive:not(.story-mode) .btn-replay,body.receive:not(.story-mode) .tool-chip{min-height:44px}',
             '.pay-addon{min-height:56px}', '.storycard-opt{min-height:44px}']:
    check(rule in css, 'style.css 44px 규칙: ' + rule[:52])
check('a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,summary:focus-visible,[tabindex]:focus-visible{' in css,
      'style.css: 전역 :focus-visible 아웃라인')

# 6. 존칭 문장 일관성 (정적)
for token in ['V.greetingPreview(call)', 'V.greetingTitle(R.call)', 'V.greetingShare(spokenTo())', 'V.defaultMessage(demoCall)',
              'dative(payload.from)', 'dative(payload.to)', 'FORTUNE.messagesPolite']:
    check(token in js, 'app.js 존칭 처리: ' + token)
check("'생일 축하해, ' + call + '!'" not in js and "”가 크게 들어가요" not in js, 'app.js: 옛 반말/조사 패턴 제거 (…님가 · 생일 축하해, 님!)')
check("' + payload.from + '에게" not in js and "' + payload.to + '에게" not in js, 'app.js: …님에게 → 께/에게 조사 처리 통일')

# 7. 성능 · 버전
check('vendor/kakao-2.8.5.min.js' not in index, 'index.html: 카카오 SDK 를 첫 화면에서 바로 받지 않음(지연 로드)')
check("s.src = 'vendor/kakao-2.8.5.min.js'" in js and 'ensureKakaoSdk' in js, 'app.js: 카카오 SDK 지연 로더(ensureKakaoSdk)')
check('app.js?v=47' in index and 'style.css?v=36' in index and 'vocative.js?v=17' in index, 'index.html: 캐시 버스터 v1.1.10 (app 47·style 36·vocative 17)')
check('생일부르밍 v1.1.10' in index, 'index.html: 푸터 버전 v1.1.10')
check('<script src="vocative.js?v=17" defer></script>' in index and '<script src="app.js?v=47" defer></script>' in index, 'index.html: 스크립트 defer')

# 8. v1.1.9 — 입력 초안 복원 · 답장 링크 비식별 · 1분 간편 모드 · 환불 문구 통일
check("const DRAFT_KEY = 'sb_draft_v1'" in js and 'function saveDraft()' in js and 'function restoreDraftOnce()' in js and 'saveDraft();' in js,
      'app.js: 입력 초안을 세션 저장소에 남기고 복원(restoreDraftOnce) — 미리보기·뒤로가기·새로고침 뒤 유지')
check("const REPLY_PREFIX = 'sb_reply_'" in js and "readReplyName(reply)" in js and "&prefill=" not in js and "q.get('prefill')" not in js,
      'app.js: 답장 링크는 ?reply=<무작위 코드>만 쓰고 발신인 이름은 세션 저장소에서 찾는다 (주소에 이름 없음)')
check('id="btn-ui-simple"' in index and 'id="btn-ui-detail"' in index and 'id="detail-options"' in index and 'id="quick-panel"' in index and 'id="btn-quick-preview"' in index and 'id="btn-clear-draft"' in index,
      'index.html: 1분 간편 모드(이름+사연) · 상세 옵션 접기 · 1분 미리보기 · 초안 비우기')
check('.create-ui-switch{' in css and '.ui-switch-btn{' in css and '.quick-clear-btn{min-height:44px' in css,
      'style.css: 간편 모드 전환 버튼 · 초안 비우기 44px 터치 영역')
check("createUiMode = 'simple'" in js and "setCreateUiMode(readCreateUiMode()" in js and "createUiMode !== 'detail') setCreateUiMode('detail'" in js,
      'app.js: 첫 진입은 간편 모드, 유료 주문에 생일이 필요하면 상세 옵션을 펼친다')
check('단순 변심에 의한 청약철회·환불 제한' in index and '단순 변심 환불 불가' not in index and '3개월 안에' not in index and '받은 날부터 3개월 이내' in index,
      'index.html: 환불·하자 문구 내부 통일 (제작 시작=가사 확인 요청 시점 · 하자는 받은 날부터 3개월 이내 · 단순 변심은 제한)')
check('초안(받는 사람 이름' in pbody and '?reply=' in pbody and '2027년 1월 2일' in pbody,
      'index.html: 개인정보 처리방침에 초안·답장 미리 채우기 세션 보관 안내 추가')

# 9. v1.1.10 — 빈 href 정리 · 최근 카드 저장 표시/지우기 · 티어+연장 총액 한 줄 · 최종 개정일 정리
check('id="btn-open-link" href="#"' not in index and 'id="btn-open-link" hidden' in index,
      'index.html: 받는 사람 화면 미리보기 앵커에 빈 href="#" 없음(준비 전 hidden)')
dl_at = index.find('id="link-song-dl"')
dl_snip = index[dl_at - 160:dl_at + 120] if dl_at >= 0 else ''
check('<a class="track-dl" id="link-song-dl" hidden>' in index and 'href="#"' not in dl_snip and 'href=' not in dl_snip,
      'index.html: MP3 저장 앵커는 주소 준비 전 hidden·href 없음')
check('function setLinkAnchor(' in js and 'setLinkAnchor(btnOpenLink, S.link)' in js and 'setLinkAnchor(dl, R.customSong.src)' in js and "setLinkAnchor(dl, '')" in js,
      'app.js: 링크 앵커는 실제 주소가 있을 때만 href 를 설정하고 없으면 숨긴다')
check('id="btn-recent-clear"' in index and '이 브라우저에만 저장돼요' in index and 'function clearRecentCard()' in js and "localStorage.removeItem(RECENT_KEY)" in js,
      'index.html·app.js: 최근 만든 카드 이 브라우저에만 저장 표시 + 지우기 버튼')
check('id="tiers-total"' in index and 'function renderTierTotals()' in js and 'renderTierTotals();' in js and 'light.price + EXTRA_YEAR_PRICE' in js and 'std.price + EXTRA_YEAR_PRICE' in js,
      'index.html·app.js: 티어+1년 연장 조합 총액 한 줄 — 코드의 TIERS·EXTRA_YEAR_PRICE 로 계산')
terms_m = re.search(r'<article class="legal-body" id="legal-terms"[^>]*>(.*?)</article>', index, re.S)
tbody_txt = terms_m.group(1) if terms_m else ''
check('최종 개정일·시행일: 2027년 1월 2일' in tbody_txt and '시행일: 2026년 12월 27일</p>' not in tbody_txt,
      'index.html: 이용약관 최종 개정일·시행일 표기 일관')
check('최종 개정일·시행일: 2027년 1월 2일' in pbody and '시행일: 2026년 12월 27일 · 변경 내용' not in pbody and '최근 만든 카드' in pbody,
      'index.html: 개인정보 처리방침 최종 개정일·시행일 표기 일관 + 최근 만든 카드 로컬 저장·지우기 안내')

fails = [r for r in rows if r[0] == 'FAIL']
lines = ['## 정적 UX·개인정보 점검 · 생일부르밍 v1.1.10', '',
         f'- 통과 **{len(rows) - len(fails)}** · 실패 **{len(fails)}**', '']
lines += [f'- {"❌" if lv == "FAIL" else "✅"} {label}' + (f' — {detail}' if detail else '') for lv, label, detail in rows]
report = '\n'.join(lines)
print(report)
if os.environ.get('GITHUB_STEP_SUMMARY'):
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as fh:
        fh.write(report + '\n')
sys.exit(1 if fails else 0)
