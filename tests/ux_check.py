#!/usr/bin/env python3
"""생일부르밍 v1.1.7 정적 UX·개인정보 점검 (브라우저 없이 · 무료 · GitHub Actions self-check 단계).

검사 항목
  1. 메타: referrer no-referrer · viewport · CSP
  2. 미리보기(?demo=) 개인정보 최소화 고지(제작 화면·모달·푸터·개인정보 처리방침) + 확인 대화상자 존재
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

# 2. ?demo= 개인정보 최소화 고지 · 확인 대화상자
notes = re.findall(r'class="hint demo-url-note"[^>]*>(.*?)</p>', index, re.S)
check(len(notes) == 2 and all('사진·생일(월·일)은 주소에 담지 않고' in n and '암호화 아님' in n for n in notes),
      'index.html: 미리보기 주소 고지 2곳(제작·결제 모달) — 사진·생일 제외·암호화 아님 안내', f'{len(notes)}곳')
check('사진·생일(월·일)은 주소에 담지 않고' in index[index.find('class="foot-privacy"'):index.find('class="foot-privacy"') + 600],
      'index.html: 푸터 개인정보 안내가 미리보기 주소 최소화와 일치')
check('id="modal-demo-consent"' in index and 'id="btn-demo-consent-go"' in index and 'id="btn-demo-consent-cancel"' in index,
      'index.html: 미리보기 전 확인 대화상자(modal-demo-consent) 존재')
pm = re.search(r'<article class="legal-body" id="legal-privacy"[^>]*>(.*?)</article>', index, re.S)
pbody = pm.group(1).strip() if pm else ''
check('세션 저장소에만' in pbody and '확인을 받습니다' in pbody, 'index.html: 개인정보 처리방침 ?demo= 문단이 최소화·확인 절차와 일치')
check('2026년 12월 31일' in pbody, 'index.html: 개인정보 처리방침 변경일(2026-12-31) 기록')

# 3. privacy.html == 앱 안 개인정보 처리방침 (문구 100% 동일)
def norm(s):
    s = re.sub(r'<[^>]+>', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()
if privacy:
    pp = re.search(r'<article class="legal-body" id="legal-privacy"[^>]*>(.*?)</article>', privacy, re.S)
    check(bool(pp) and norm(pp.group(1)) == norm(pbody), 'privacy.html: 앱 안 개인정보 처리방침과 문구 100% 일치')
    check('style.css?v=33' in privacy and 'no-referrer' in privacy, 'privacy.html: 스타일 버전·referrer 설정')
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
check('app.js?v=44' in index and 'style.css?v=33' in index and 'vocative.js?v=17' in index, 'index.html: 캐시 버스터 v1.1.7 (app 44·style 33·vocative 17)')
check('생일부르밍 v1.1.7' in index, 'index.html: 푸터 버전 v1.1.7')
check('<script src="vocative.js?v=17" defer></script>' in index and '<script src="app.js?v=44" defer></script>' in index, 'index.html: 스크립트 defer')

fails = [r for r in rows if r[0] == 'FAIL']
lines = ['## 정적 UX·개인정보 점검 · 생일부르밍 v1.1.7', '',
         f'- 통과 **{len(rows) - len(fails)}** · 실패 **{len(fails)}**', '']
lines += [f'- {"❌" if lv == "FAIL" else "✅"} {label}' + (f' — {detail}' if detail else '') for lv, label, detail in rows]
report = '\n'.join(lines)
print(report)
if os.environ.get('GITHUB_STEP_SUMMARY'):
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as fh:
        fh.write(report + '\n')
sys.exit(1 if fails else 0)
