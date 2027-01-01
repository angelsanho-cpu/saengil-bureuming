# v1.1.7(→v1.1.8 미리보기 ?preview= 반영) — 3축(접근성·성능·안전) 보강 검증 · Playwright(Python) 390x844 / 1280x800
# 실행(저장소 루트): LD_LIBRARY_PATH=<브라우저 라이브러리> SHOTS=<스크린샷 폴더> python3 tests/e2e/v117_e2e.py
# 검사: 존칭 문장/조사(테스트님·엄마·지민·민수·서준님·서준이·테스트야) · ?demo= 개인정보 최소화+확인 대화상자 ·
#      390/1280 가로 넘침 0 · 보이는 조작 요소 44px 이상 · 텍스트 대비 4.5:1(단색 배경 자동 + 그라데이션 주요 요소 명시) ·
#      :focus-visible 아웃라인 · privacy.html 문구 일치 · 노출(라벨) 없는 조작 요소 0
import base64, json, os, re, subprocess, sys, time, urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.environ.get('SHOTS', '/tmp/v117_shots')
PORT = 8766
BASE = f'http://127.0.0.1:{PORT}/'

pass_n = 0
fail_n = 0
fails = []

def ok(cond, label):
    global pass_n, fail_n
    if cond:
        pass_n += 1
    else:
        fail_n += 1
        fails.append(label)
        print('FAIL', label)

def b64url_decode(s):
    s = s + '=' * (-len(s) % 4)
    return base64.urlsafe_b64decode(s.encode()).decode('utf-8')

def wait_server():
    for _ in range(50):
        try:
            urllib.request.urlopen(BASE + 'index.html', timeout=1).read(10)
            return
        except Exception:
            time.sleep(0.1)
    raise RuntimeError('server not up')

def new_ctx(browser, w, h):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, permissions=['clipboard-read', 'clipboard-write'])
    ctx.add_init_script("try { sessionStorage.setItem('sb_create_ui', 'detail'); } catch (e) {}")  # v1.1.9: 기존 흐름은 상세 옵션 모드로 검증
    return ctx

def route_mocks(ctx):
    posts = {'cards': 0}
    def cards_route(route):
        req = route.request
        if req.method == 'POST':
            posts['cards'] += 1
            n = posts['cards']
            return route.fulfill(status=201, content_type='application/json',
                                 body=json.dumps({'id': ('Gd%dxxxxx' % n)[:8], 'deleteToken': 'tok'}))
        return route.fulfill(status=200, content_type='application/json', body='{}')
    ctx.route('**/functions/v1/cards**', cards_route)
    ctx.route('**/functions/v1/order-intake**', lambda r: r.fulfill(status=200, content_type='application/json',
                                                                     body=json.dumps({'ok': True, 'status': 'pending', 'progress': 'received'})))

# ── 브라우저 안 점검 스크립트 ───────────────────────────────────────────
JS_TARGETS = r"""
(scopeSel) => {
  const root = scopeSel ? document.querySelector(scopeSel) : document;
  if (!root) return [];
  const sel = 'button, a[href], input, select, textarea, summary, [role="button"], [role="tab"], [role="slider"], [role="checkbox"], [role="radio"], [role="switch"], [tabindex="0"], [data-tier-open], [data-tab-go], [data-legal], [data-call], [data-tmpl]';
  const out = [];
  for (const el of root.querySelectorAll(sel)) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    let a = el, hid = false;
    while (a) { if (a.hidden) { hid = true; break; } a = a.parentElement; }
    if (hid) continue;
    if (parseFloat(cs.opacity) === 0) continue;
    let r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    // 체크박스는 감싸는 <label> 이 실제 터치 영역 — 라벨 크기로 잰다
    let measured = 'self';
    if (el.tagName === 'INPUT' && el.type === 'checkbox' && el.closest('label')) {
      r = el.closest('label').getBoundingClientRect();
      measured = 'label';
    }
    // 본문 속 인라인 링크는 제외(버튼·탭·칩은 모두 포함)
    const inlineLink = el.tagName === 'A' && cs.display === 'inline';
    const label = (el.getAttribute('aria-label') || el.innerText || el.value || el.getAttribute('placeholder') || el.title || '').trim().replace(/\s+/g, ' ').slice(0, 36);
    out.push({ tag: el.tagName, id: el.id || '', cls: (el.className || '').toString().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height), inlineLink, measured, label });
  }
  return out;
}
"""

JS_NAMES = r"""
(scopeSel) => {
  const root = scopeSel ? document.querySelector(scopeSel) : document.body;
  if (!root) return [];
  const els = root.querySelectorAll('button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="tab"], [role="slider"]');
  const bad = [];
  for (const el of els) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('[hidden]')) continue;
    const r = el.getBoundingClientRect(); if (!r.width && !r.height) continue;
    let name = el.getAttribute('aria-label') || '';
    if (!name && el.id) { const lb = document.querySelector('label[for="' + el.id + '"]'); if (lb) name = lb.innerText; }
    if (!name) { const lb = el.closest('label'); if (lb) name = lb.innerText; }
    if (!name && el.getAttribute('aria-labelledby')) { const t = document.getElementById(el.getAttribute('aria-labelledby')); if (t) name = t.innerText; }
    if (!name) name = el.innerText || el.value || el.getAttribute('placeholder') || el.title || '';
    if (!name.trim()) bad.push(el.tagName + '#' + el.id + '.' + (el.className || '').toString().slice(0, 24));
  }
  return bad;
}
"""

JS_SOLID_CONTRAST = r"""
(scopeSel) => {
  function parse(c) { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(',').map(x => parseFloat(x)); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
  function lum(rgb) { const a = rgb.slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; }
  function blend(top, bot) { const a = top[3]; return [top[0] * a + bot[0] * (1 - a), top[1] * a + bot[1] * (1 - a), top[2] * a + bot[2] * (1 - a), 1]; }
  function effBg(el) {
    const layers = []; let e = el, ops = 1;
    while (e && e.nodeType === 1) {
      const cs = getComputedStyle(e);
      ops *= parseFloat(cs.opacity);
      const bg = parse(cs.backgroundColor);
      if (bg && bg[3] > 0) layers.push(bg);
      if (cs.backgroundImage && cs.backgroundImage !== 'none' && (!bg || bg[3] === 0)) return null; // 그라데이션 배경은 명시 검사로 따로
      e = e.parentElement;
    }
    if (ops < 0.999) return null;
    let base = [255, 255, 255, 1];
    for (let i = layers.length - 1; i >= 0; i--) base = blend(layers[i], base);
    return base;
  }
  const root = scopeSel ? document.querySelector(scopeSel) : document.body;
  if (!root) return [];
  const out = []; const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n; const seen = new Set();
  while ((n = walker.nextNode())) {
    const t = n.textContent.trim(); if (!t) continue;
    const el = n.parentElement; if (!el || el.closest('svg') || el.closest('[aria-hidden="true"]')) continue;
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'OPTION'].includes(el.tagName)) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    let a = el, hid = false; while (a) { if (a.hidden) { hid = true; break; } a = a.parentElement; } if (hid) continue;
    const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue;
    const fg = parse(cs.color); if (!fg || fg[3] === 0) continue; // 그라데이션 글씨는 CSS 정지점 검사로 따로
    const bg = effBg(el); if (!bg) continue;
    const comp = blend(fg, bg);
    const L1 = lum(comp), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const fs = parseFloat(cs.fontSize); const fw = parseInt(cs.fontWeight) || 400;
    const need = (fs >= 24 || (fs >= 18.66 && fw >= 700)) ? 3 : 4.5;
    if (ratio < need) {
      const key = el.className + '|' + t.slice(0, 20);
      if (!seen.has(key)) { seen.add(key); out.push({ text: t.slice(0, 30), cls: (el.className || '').toString().slice(0, 40), ratio: +ratio.toFixed(2), need }); }
    }
  }
  return out;
}
"""

JS_CURATED_CONTRAST = r"""
(pairs) => {
  function parse(c) { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(',').map(x => parseFloat(x)); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
  function lum(rgb) { const a = rgb.slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; }
  function hex(h) { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
  function blend(top, bot) { const a = top[3]; return [top[0] * a + bot[0] * (1 - a), top[1] * a + bot[1] * (1 - a), top[2] * a + bot[2] * (1 - a), 1]; }
  const out = [];
  for (const [sel, bgHex, need] of pairs) {
    const els = Array.from(document.querySelectorAll(sel));
    let found = false;
    for (const el of els) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      let a = el, hid = false; while (a) { if (a.hidden) { hid = true; break; } a = a.parentElement; } if (hid) continue;
      const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue;
      const fg = parse(cs.color); if (!fg) continue;
      // 조상 opacity 곱
      let op = 1, e = el; while (e && e.nodeType === 1) { op *= parseFloat(getComputedStyle(e).opacity); e = e.parentElement; }
      const bg = hex(bgHex);
      const comp = blend([fg[0], fg[1], fg[2], fg[3] * op], bg);
      const L1 = lum(comp), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      found = true;
      if (ratio < need) out.push({ sel, ratio: +ratio.toFixed(2), need, text: (el.innerText || '').slice(0, 24) });
      break;
    }
    if (!found) continue;
  }
  return out;
}
"""

# 그라데이션/사진 배경 위 주요 글씨 — 가장 불리한 배경색을 보수적으로 잡았다
CURATED = [
    ['.foot-ver', '#fff7ef', 4.5], ['.compare-list li.no', '#fffaf7', 4.5], ['.preview-status', '#fff7ef', 4.5],
    ['.call-chip-edit', '#fffaf7', 4.5], ['.legal-note', '#fffaf7', 4.5], ['.pay-tier-hint', '#fffaf7', 4.5],
    ['.pay-method-hint', '#fffaf7', 4.5], ['.pay-store-hint', '#fffaf7', 4.5], ['.pay-addon-txt small', '#fffdf6', 4.5],
    ['.demo-url-note', '#fff4e2', 4.5], ['.faq-item p', '#fffaf7', 4.5], ['.pay-fine', '#fffaf7', 4.5],
    ['.tiers-hint', '#b42d40', 4.5], ['.tiers-total', '#b42d40', 4.5], ['.tiers-lede', '#b42d40', 4.5], ['.tier-pick-desc', '#bb4051', 4.5],
    ['.tier-pick-go', '#bb4051', 4.5], ['.tier-pick-price', '#bb4051', 4.5],
    ['.btn-primary', '#c93a12', 4.5], ['.main-tab.is-on', '#c2184a', 4.5], ['.btn-tab-next.btn-tab-go', '#c2184a', 4.5],
    ['.btn-demo', '#5e2030', 4.5], ['.btn-smartstore[aria-disabled="false"]', '#007a42', 4.5], ['.btn-smartstore.is-disabled', '#e7e2dd', 4.5],
    ['.pay-total-k', '#2a1512', 4.5], ['.pay-total-detail', '#2a1512', 4.5],
    ['.create-mode-paid b', '#fff8ec', 4.5], ['.create-mode-paid span', '#fff8ec', 4.5],
    ['.hero-sub', '#ffe3d9', 4.5], ['.sample-quote', '#fffaf7', 4.5], ['.mood-panel .hint', '#fffaf7', 4.5],
    ['.sample-limit', '#fffaf7', 4.5], ['.storycard-opt small', '#fff3ea', 4.5], ['.fortune-message', '#fffaf7', 4.5],
]

def audit_state(page, tag, scope=None):
    ow = page.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
    ok(ow['sw'] <= ow['iw'], f'{tag}: 가로 넘침 0 (scrollWidth {ow["sw"]} ≤ {ow["iw"]})')
    targets = page.evaluate(JS_TARGETS, scope)
    small = [t for t in targets if not t['inlineLink'] and (t['w'] < 44 or t['h'] < 44)]
    ok(not small, f'{tag}: 조작 요소 44px 이상 ({len(targets)}개 중 작은 것 {len(small)}: {str(small[:3])})')
    unnamed = page.evaluate(JS_NAMES, scope)
    ok(not unnamed, f'{tag}: 이름(라벨) 없는 조작 요소 0 ({unnamed[:3]})')
    solid = page.evaluate(JS_SOLID_CONTRAST, scope)
    ok(not solid, f'{tag}: 단색 배경 글씨 대비 4.5:1 이상 ({solid[:4]})')
    cur = page.evaluate(JS_CURATED_CONTRAST, CURATED)
    ok(not cur, f'{tag}: 그라데이션 주요 글씨 대비 4.5:1 이상 ({cur[:4]})')

def preview_payload(page):
    # v1.1.8: 미리보기 내용은 주소가 아니라 sessionStorage(sb_preview_<id>)에만 있다
    q = page.evaluate("location.search")
    m = re.search(r'[?&]preview=([a-z0-9]+)', q)
    if not m:
        return {}
    raw = page.evaluate("(k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } }", 'sb_preview_' + m.group(1))
    return json.loads(raw) if raw else {}

def open_demo(page, btn='#btn-demo-card', confirm=True):
    page.click(btn)
    page.wait_for_timeout(350)
    if confirm:
        if page.locator('#modal-demo-consent').is_visible():
            page.click('#btn-demo-consent-go')
    page.wait_for_selector('#view-receive:not([hidden])')
    page.wait_for_timeout(350)

def run(browser):
    os.makedirs(OUT, exist_ok=True)
    # ═══════════ 1) 390×844 — 상태별 점검 ═══════════
    ctx = new_ctx(browser, 390, 844); route_mocks(ctx)
    page = ctx.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(BASE + '#create'); page.wait_for_timeout(500)
    ok(page.title().startswith('생일부르밍'), '문서 제목')
    ok(page.locator('meta[name="referrer"]').get_attribute('content') == 'no-referrer', 'referrer no-referrer 메타')
    ok(page.locator('.foot-ver').inner_text().strip() == '생일부르밍 v1.1.10', 'footer v1.1.9')
    ok('?v=47' in page.locator('body script[src^="app.js"]').get_attribute('src'), 'app.js?v=47')
    ok('?v=36' in page.locator('link[href^="style.css"]').get_attribute('href'), 'style.css?v=36')
    ok('?v=17' in page.locator('body script[src^="vocative.js"]').get_attribute('src'), 'vocative.js?v=17')
    ok(page.locator('body script[src*="kakao"]').count() == 0, '카카오 SDK 는 첫 화면에서 바로 받지 않음')

    # ── 상태: hear / compare / create
    page.goto(BASE); page.wait_for_timeout(500); audit_state(page, '390-hear')
    page.goto(BASE + '#compare'); page.wait_for_timeout(500); audit_state(page, '390-compare')
    page.goto(BASE + '#create'); page.wait_for_timeout(500)
    page.fill('#in-to', '테스트'); page.wait_for_timeout(200)
    audit_state(page, '390-create')

    # 유료 전용 분위기 패널 표시
    mood_title = page.locator('#mood-panel .sec-title').inner_text()
    ok('유료 전용' in mood_title and '무료 카드에는 쓰이지 않아요' in mood_title, 'mood panel paid-only label: ' + mood_title)
    page.click('#mood-list [data-mood-pick="cafe"]'); page.wait_for_timeout(200)
    ok('(유료 주문 반영)' in page.locator('#gc-note').inner_text(), 'preview note marks paid mood: ' + page.locator('#gc-note').inner_text())
    ok('무료 카드에는 쓰이지 않아요' in page.locator('#mood-hint').inner_text(), 'mood hint paid-only')
    page.click('#mood-list [data-mood-pick="cafe"]'); page.wait_for_timeout(100)

    # ── 존칭 1: 테스트 + 테스트님 ──
    chips = page.locator('#call-chips [data-call]').all_inner_texts()
    ok('테스트님' in chips and '테스트야' in chips, 'call chips: ' + str(chips))
    page.click('#call-chips [data-call="테스트님"]'); page.wait_for_timeout(150)
    ok(page.locator('#gc-title').inner_text().strip() == '테스트님, 생일 축하해요!', 'preview polite title: ' + page.locator('#gc-title').inner_text())
    hint_to = page.locator('#hint-to').inner_text()
    ok('“테스트님”이 크게' in hint_to and '님가' not in hint_to and '”가' not in hint_to, 'hint particle 이: ' + hint_to)
    page.fill('#in-from', '테스트님'); page.wait_for_timeout(120)
    ok(page.locator('#gc-from').inner_text().strip() == '— 테스트님이', 'from josa 테스트님이: ' + page.locator('#gc-from').inner_text())
    page.select_option('#in-birth-month', '05'); page.select_option('#in-birth-day', '15'); page.wait_for_timeout(120)
    ok('5월 15일' in page.locator('#hint-birth').inner_text(), 'birth hint')

    # ── 미리보기 확인 대화상자: 취소하면 주소에 아무것도 담기지 않는다 ──
    page.click('#btn-demo-card'); page.wait_for_timeout(350)
    ok(page.locator('#modal-demo-consent').is_visible(), 'consent modal visible')
    what = page.locator('#demo-consent-what').inner_text()
    ok('테스트' in what and '생일(월·일)' in what, 'consent lists personal fields: ' + what)
    ok('?preview=' not in page.url and '?demo=' not in page.url, 'consent step: no ?preview= before confirm')
    page.click('#btn-demo-consent-cancel'); page.wait_for_timeout(250)
    ok(page.locator('#modal-demo-consent').is_hidden() and page.locator('#view-receive').is_hidden(), 'cancel → stays on create')
    ok('?preview=' not in page.url and '?demo=' not in page.url, 'cancel → URL not changed')
    # 다시 눌러 확인 → 미리보기
    page.click('#btn-demo-card'); page.wait_for_timeout(300); page.click('#btn-demo-consent-go')
    page.wait_for_selector('#view-receive:not([hidden])'); page.wait_for_timeout(400)
    ok(re.search(r'[?&]preview=[a-z0-9]{8,12}$', page.url) is not None, 'preview URL is only ?preview=<random id>: ' + page.url)
    ok('테스트' not in page.url and '데모' not in page.url and '?demo=' not in page.url, 'preview URL has no name/story plaintext')
    pl = preview_payload(page)
    ok(pl.get('call') == '테스트님' and pl.get('to') == '테스트', 'preview payload call/to: ' + str(pl.get('call')))
    ok(pl.get('birth') == '05-15' and pl.get('msg', '').startswith('오늘 하루는 테스트님이'), 'preview payload keeps birth/msg in sessionStorage: ' + str(sorted(pl.keys())))
    ok('msg' in pl and '테스트님이 제일 빛나는 날이에요' in pl.get('msg', '') and not re.search(r'[너네]가|너를|너에게', pl.get('msg', '')), 'polite default msg in preview store: ' + pl.get('msg', ''))
    ok(page.locator('#env-to').inner_text().strip() == '테스트님', 'envelope TO 테스트님')
    ok(page.locator('#env-from').inner_text().strip() == '테스트님이 보낸 생일 선물', 'envelope FROM 테스트님이: ' + page.locator('#env-from').inner_text())
    ok(page.locator('#env-days').is_visible() and '5월 15일' in page.locator('#env-days').inner_text(), 'birth badge restored from session (not URL)')
    ok(page.locator('#env-demo-chip').is_visible(), 'demo chip visible')
    ok(page.locator('meta[name="robots"]').get_attribute('content') == 'noindex,nofollow', 'demo sets robots noindex,nofollow')
    page.screenshot(path=OUT + '/390-demo-envelope.png')
    audit_state(page, '390-demo-envelope')
    page.click('#btn-open'); page.wait_for_timeout(1700)
    cel = page.locator('#cel-title').inner_text().replace('\n', ' ')
    ok(cel == '테스트님, 생일 축하해요!', 'celebrate polite title: ' + cel)
    ok(page.locator('#cel-msg').inner_text().strip() == '오늘 하루는 테스트님이 제일 빛나는 날이에요! 🎂', 'celebrate polite body: ' + page.locator('#cel-msg').inner_text())
    ok('너' not in page.locator('#cel-msg').inner_text(), 'celebrate body has no 너')
    ok(page.locator('#track-title').inner_text().strip() == 'To. 테스트님', 'track To. 테스트님')
    ok(page.title() == '테스트님, 생일 축하해요! 🎂', 'document.title polite: ' + page.title())
    ok(page.locator('meta[property="og:title"]').get_attribute('content') == '테스트님, 생일 축하해요! 🎂', 'og:title polite')
    page.screenshot(path=OUT + '/390-demo-celebrate.png')
    audit_state(page, '390-demo-celebrate')
    # 포춘 본문도 존댓말
    page.click('#btn-blow'); page.wait_for_timeout(1300)
    if page.locator('#fortune-modal').is_visible():
        audit_state(page, '390-fortune', '#fortune-modal')
        fm = page.locator('#fortune-message').inner_text()
        ok(not re.search(r'[너네]가|너를|너에게|네 ', fm), 'fortune message polite: ' + fm)
        page.click('#btn-fortune-close'); page.wait_for_timeout(200)
    else:
        ok(False, 'fortune modal did not open after blow')
    # 새로고침(= ?preview= 재진입) — 주소에 내용 없이도 세션 저장소에서 복원
    url = page.url
    page.goto(url); page.wait_for_selector('#view-receive:not([hidden])'); page.wait_for_timeout(400)
    ok('?preview=' in url and 'birth=' not in url and 'photo' not in url and '테스트' not in url, 'reload URL has only ?preview= id')
    ok(page.locator('#env-to').inner_text().strip() == '테스트님', 'reload ?preview= keeps 테스트님')
    ok(page.locator('#env-days').is_visible() and '5월 15일' in page.locator('#env-days').inner_text(), 'reload restores birth badge from sessionStorage')
    page.click('#btn-open'); page.wait_for_timeout(1300)
    ok(page.locator('#track-title').inner_text().strip() == 'To. 테스트님', 'reload track To. 테스트님')
    ok(page.locator('#cel-title').inner_text().replace('\n', ' ') == '테스트님, 생일 축하해요!', 'reload celebrate polite')
    page.close()

    # ── 존칭 2: 여러 이름·호칭 케이스 ──
    cases = [
        # name, chip(None=자동), preview title, celebrate title, track, default msg substring
        ('엄마', None, '엄마, 생일 축하해요!', '엄마, 생일 축하해요!', 'To. 엄마에게', '오늘 하루는 엄마가 제일 빛나는 날이에요! 🎂'),
        ('지민', None, '생일 축하해, 지민아!', '지민아, 생일 축하해!', 'To. 지민아', '오늘 하루는 네가 제일 빛나는 날이야! 🎂'),
        ('민수', None, '생일 축하해, 민수야!', '민수야, 생일 축하해!', 'To. 민수야', '오늘 하루는 네가 제일 빛나는 날이야! 🎂'),
        ('테스트', None, '생일 축하해, 테스트야!', '테스트야, 생일 축하해!', 'To. 테스트야', '오늘 하루는 네가 제일 빛나는 날이야! 🎂'),
        ('김서준', '서준님', '서준님, 생일 축하해요!', '서준님, 생일 축하해요!', 'To. 서준님', '오늘 하루는 서준님이 제일 빛나는 날이에요! 🎂'),
        ('김서준', '서준이', '생일 축하해, 서준이!', '서준이, 생일 축하해!', 'To. 서준이에게', '오늘 하루는 네가 제일 빛나는 날이야! 🎂'),
    ]
    for name, chip, want_prev, want_cel, want_track, want_msg in cases:
        p = ctx.new_page()
        p.on('pageerror', lambda e: errs.append(str(e)))
        p.goto(BASE + '#create'); p.wait_for_timeout(400)
        p.fill('#in-to', name); p.wait_for_timeout(150)
        if chip:
            p.click('#call-chips [data-call="%s"]' % chip); p.wait_for_timeout(120)
        prev = p.locator('#gc-title').inner_text().strip()
        ok(prev == want_prev, f'{name}/{chip}: preview "{prev}" == "{want_prev}"')
        open_demo(p, confirm=True)
        p.click('#btn-open'); p.wait_for_timeout(1200)
        cel2 = p.locator('#cel-title').inner_text().replace('\n', ' ')
        ok(cel2 == want_cel, f'{name}/{chip}: celebrate "{cel2}" == "{want_cel}"')
        ok(p.locator('#track-title').inner_text().strip() == want_track, f'{name}/{chip}: track {p.locator("#track-title").inner_text().strip()} == {want_track}')
        msg2 = p.locator('#cel-msg').inner_text().strip()
        ok(msg2 == want_msg, f'{name}/{chip}: default msg "{msg2}"')
        if chip and chip.endswith(('님', '씨')):
            ok('께' in p.locator('#btn-reply').inner_text() or p.locator('#btn-reply').is_hidden(), f'{name}/{chip}: reply dative 께')
        p.close()

    # ── 데모 확인 대화상자: 입력이 없으면(샘플 카드 보기) 바로 열림 ──
    p = ctx.new_page(); p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(BASE); p.wait_for_timeout(400)
    p.click('[data-sample-preview="friend"]'); p.wait_for_timeout(300)
    ok(p.locator('#view-receive').is_visible() and p.locator('#modal-demo-consent').is_hidden(), 'sample card preview opens without consent (preset only)')
    ok(preview_payload(p).get('to') == '지민' and '지민' not in p.url, 'sample preset preview payload 지민 (URL 에 없음)')
    p.close()

    # ── 모달 상태 점검 (390) ──
    p = ctx.new_page(); p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(BASE + '#create'); p.wait_for_timeout(400)
    p.fill('#in-to', '테스트'); p.wait_for_timeout(120)
    p.click('#btn-open-upgrade'); p.wait_for_selector('#modal-upgrade:not([hidden])'); p.wait_for_timeout(350)
    audit_state(p, '390-modal', '#modal-upgrade')
    ok(p.locator('#btn-smartstore').get_attribute('aria-disabled') == 'true', 'smartstore locked before consent')
    p.check('#chk-pay-consent'); p.wait_for_timeout(200)
    audit_state(p, '390-modal-checked', '#modal-upgrade')
    ok(p.locator('#btn-smartstore').get_attribute('aria-disabled') == 'false', 'smartstore unlocked after consent')
    p.click('#btn-demo-modal'); p.wait_for_timeout(350)
    ok(p.locator('#modal-demo-consent').is_visible(), 'modal demo button → consent')
    audit_state(p, '390-consent-over-modal', '#modal-demo-consent')
    p.keyboard.press('Escape'); p.wait_for_timeout(250)
    ok(p.locator('#modal-demo-consent').is_hidden() and p.locator('#modal-upgrade').is_visible(), 'Escape closes consent first, keeps upgrade modal')
    p.click('#modal-upgrade .modal-close'); p.wait_for_timeout(200)
    p.click('.foot-legal-btn[data-legal="privacy"]'); p.wait_for_selector('#modal-legal:not([hidden])'); p.wait_for_timeout(350)
    audit_state(p, '390-legal', '#modal-legal')
    priv = p.locator('#legal-privacy').inner_text()
    ok('세션 저장소에만' in priv and '확인을 받습니다' in priv, 'privacy modal ?preview= text updated')
    ok('주소에는 무작위 코드만 들어갑니다' in priv and '?preview=' in priv, 'privacy modal says preview URL has only random code')
    p.close()

    # ── 미리보기 고지 · privacy.html 일치 ──
    p = ctx.new_page(); p.goto(BASE + '#create'); p.wait_for_timeout(400)
    note = p.locator('#demo-panel .demo-url-note').inner_text()
    ok('내 기기 미리보기(주소에 이름·사연 없음)' in note and '실제 선물 공유 링크' in note and '암호화 아님' in note, 'demo note (create): ' + note)
    ok('미리보기(?preview=)는 주소에 이름·사연 없이 무작위 코드만' in p.locator('.foot-privacy').inner_text(), 'footer privacy note updated')
    p.click('.foot-legal-btn[data-legal="privacy"]'); p.wait_for_selector('#modal-legal:not([hidden])'); p.wait_for_timeout(250)
    modal_text = re.sub(r'\s+', ' ', p.locator('#legal-privacy').inner_text()).strip()
    p.goto(BASE + 'privacy.html'); p.wait_for_timeout(400)
    ok(p.title() == '개인정보 처리방침 · 생일부르밍', 'privacy.html title')
    pg_text = re.sub(r'\s+', ' ', p.locator('#legal-privacy').inner_text()).strip()
    ok(modal_text == pg_text, 'privacy.html text == modal privacy text (100% same)')
    ok(p.locator('meta[name="robots"]').count() == 0, 'privacy.html indexable')
    p.close()

    # ── 키보드 포커스 표시 (Tab) ──
    p = ctx.new_page(); p.goto(BASE + '#create'); p.wait_for_timeout(450)
    no_outline = []
    for _ in range(12):
        p.keyboard.press('Tab'); p.wait_for_timeout(25)
        info = p.evaluate("() => { const a = document.activeElement; if (!a || a === document.body) return null; const cs = getComputedStyle(a); return { tag: a.tagName, id: a.id, style: cs.outlineStyle, width: cs.outlineWidth }; }")
        if info and (info['style'] == 'none' or info['width'] == '0px'):
            no_outline.append(info)
    ok(not no_outline, 'Tab focus-visible outline on create screen: ' + str(no_outline[:3]))
    p.close()

    ok(len(errs) == 0, '390 no page errors: ' + ' | '.join(errs[:3]))
    ctx.close()

    # ═══════════ 2) 1280×800 — 상태별 점검 ═══════════
    ctx2 = new_ctx(browser, 1280, 800); route_mocks(ctx2)
    errs2 = []
    pg = ctx2.new_page(); pg.on('pageerror', lambda e: errs2.append(str(e)))
    pg.goto(BASE); pg.wait_for_timeout(450); audit_state(pg, '1280-hear')
    pg.screenshot(path=OUT + '/1280-home.png')
    pg.goto(BASE + '#compare'); pg.wait_for_timeout(450); audit_state(pg, '1280-compare')
    pg.screenshot(path=OUT + '/1280-compare.png')
    pg.goto(BASE + '#create'); pg.wait_for_timeout(450)
    pg.fill('#in-to', '테스트'); pg.wait_for_timeout(150); pg.click('#call-chips [data-call="테스트님"]'); pg.wait_for_timeout(150)
    audit_state(pg, '1280-create')
    pg.screenshot(path=OUT + '/1280-create.png')
    pg.click('#btn-open-upgrade'); pg.wait_for_selector('#modal-upgrade:not([hidden])'); pg.wait_for_timeout(350)
    audit_state(pg, '1280-modal', '#modal-upgrade')
    pg.click('#modal-upgrade .modal-close'); pg.wait_for_timeout(200)
    pg.goto(BASE + '#create'); pg.wait_for_timeout(400); pg.fill('#in-to', '테스트'); pg.wait_for_timeout(120); pg.click('#call-chips [data-call="테스트님"]')
    pg.click('#btn-demo-card'); pg.wait_for_timeout(300)
    audit_state(pg, '1280-consent', '#modal-demo-consent')
    pg.click('#btn-demo-consent-go'); pg.wait_for_selector('#view-receive:not([hidden])'); pg.wait_for_timeout(350)
    audit_state(pg, '1280-demo-envelope')
    pg.click('#btn-open'); pg.wait_for_timeout(1600)
    audit_state(pg, '1280-demo-celebrate')
    ok(pg.locator('#track-title').inner_text().strip() == 'To. 테스트님', '1280 track To. 테스트님')
    ok(pg.locator('#cel-title').inner_text().replace('\n', ' ') == '테스트님, 생일 축하해요!', '1280 celebrate polite')
    pg.screenshot(path=OUT + '/1280-demo-celebrate.png')
    ok(len(errs2) == 0, '1280 no page errors: ' + ' | '.join(errs2[:3]))
    ctx2.close()

def main():
    os.makedirs(OUT, exist_ok=True)
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'],
                           cwd=REPO, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        wait_server()
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            browser = p.chromium.launch()
            run(browser)
            browser.close()
    finally:
        srv.terminate()
    print(f'{pass_n}/{pass_n + fail_n} PASS')
    if fail_n:
        print('FAILED:', fails)
    sys.exit(1 if fail_n else 0)

if __name__ == '__main__':
    main()
