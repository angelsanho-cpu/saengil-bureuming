# v1.1.8 — 내 기기 미리보기(?preview=) 개인정보 최소화 · 펼친 화면 2열 · 고정 헤더/하단 바 겹침 정리 검증
# Playwright(Python) 390x844 / 875x970(Fold 7 펼침≈) / 900x800 / 1280x800 / 800x900
# 실행(저장소 루트): LD_LIBRARY_PATH=<브라우저 라이브러리> SHOTS=<스크린샷 폴더> python3 tests/e2e/v118_e2e.py
# 검사: 미리보기 URL 에 이름·사연·생일 평문 없음(?preview=<무작위 8~12자>만) · 내용은 sessionStorage 에만 ·
#      새로고침 복원 · 다른 브라우저(빈 세션)에서는 내용 없이 안내 · 뒤로가기/앞으로가기 · 예전 ?demo= 링크 호환 ·
#      펼친 화면 2열(미리보기 sticky + 입력) · 좁은 화면 1열 · 고정 상세 헤더가 탭 바를 덮지 않음 ·
#      scroll-margin-top 으로 고정 헤더 아래 숨지 않음 · 하단 고정 CTA 가 마지막 안내를 가리지 않음 ·
#      가로 넘침 0 · 터치 44px · 대비 4.5:1 · 이름(라벨) 없는 조작 요소 0 · 페이지 오류 0
import base64, importlib.util, json, os, re, subprocess, sys, time, urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.environ.get('SHOTS', '/tmp/v118_shots')
PORT = 8768
BASE = f'http://127.0.0.1:{PORT}/'

# v117 검증 스크립트의 대비·터치·라벨 점검식을 그대로 빌려 쓴다(같은 기준 유지)
sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location('v117_base', os.path.join(REPO, 'tests', 'e2e', 'v117_e2e.py'))
v117 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(v117)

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


def b64url_encode(obj):
    s = json.dumps(obj, ensure_ascii=False).encode('utf-8')
    return base64.urlsafe_b64encode(s).decode('ascii').rstrip('=')


def wait_server():
    for _ in range(50):
        try:
            urllib.request.urlopen(BASE + 'index.html', timeout=1).read(10)
            return
        except Exception:
            time.sleep(0.1)
    raise RuntimeError('server not up')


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


def audit_state(page, tag, scope=None):
    # 가로 넘침
    ow = page.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
    ok(ow['sw'] <= ow['iw'], f'{tag}: 가로 넘침 0 (scrollWidth {ow["sw"]} ≤ {ow["iw"]})')
    # 터치 44px
    targets = page.evaluate(v117.JS_TARGETS, scope)
    small = [t for t in targets if not t['inlineLink'] and (t['w'] < 44 or t['h'] < 44)]
    ok(not small, f'{tag}: 조작 요소 44px 이상 ({len(targets)}개 중 작은 것 {len(small)}: {str(small[:3])})')
    # 라벨 없는 조작 요소 0
    unnamed = page.evaluate(v117.JS_NAMES, scope)
    ok(not unnamed, f'{tag}: 이름(라벨) 없는 조작 요소 0 ({unnamed[:3]})')
    # 단색 배경 글씨 대비
    solid = page.evaluate(v117.JS_SOLID_CONTRAST, scope)
    ok(not solid, f'{tag}: 단색 배경 글씨 대비 4.5:1 이상 ({solid[:4]})')
    # 그라데이션 주요 글씨 대비
    cur = page.evaluate(v117.JS_CURATED_CONTRAST, v117.CURATED)
    ok(not cur, f'{tag}: 그라데이션 주요 글씨 대비 4.5:1 이상 ({cur[:4]})')


def rect(page, sel):
    return page.evaluate("""(s) => { const e = document.querySelector(s); if (!e) return null;
      const b = e.getBoundingClientRect(); return {l:b.left, t:b.top, r:b.right, b:b.bottom, w:b.width, h:b.height}; }""", sel)


def preview_payload(page):
    q = page.evaluate('location.search')
    m = re.search(r'[?&]preview=([a-z0-9]+)', q)
    if not m:
        return {}
    raw = page.evaluate("(k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } }", 'sb_preview_' + m.group(1))
    return json.loads(raw) if raw else {}


def fill_card(page):
    page.fill('#in-to', '테스트'); page.wait_for_timeout(180)
    page.click('#call-chips [data-call="테스트님"]'); page.wait_for_timeout(120)
    page.fill('#in-from', '수아'); page.wait_for_timeout(100)
    page.fill('#in-msg', '생일 정말 축하해요!\n올해도 건강하자'); page.wait_for_timeout(100)
    page.select_option('#in-birth-month', '05'); page.select_option('#in-birth-day', '15'); page.wait_for_timeout(120)


def run(browser):
    os.makedirs(OUT, exist_ok=True)

    # ═══════════ 1) 390×844 — 미리보기 개인정보 + 접은 화면 겹침 ═══════════
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}); ctx.add_init_script("try { sessionStorage.setItem('sb_create_ui', 'detail'); } catch (e) {}")  # v1.1.9: 이 흐름은 상세 옵션 모드로 검증
    route_mocks(ctx)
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
    ok(page.evaluate("getComputedStyle(document.querySelector('.create-grid')).display") == 'block', '390: 1열 블록 레이아웃')

    fill_card(page)
    audit_state(page, '390-create')
    page.screenshot(path=OUT + '/390-create.png')

    # ── 펼친 화면 아님: 미리보기 안내 대화상자 ──
    page.click('#btn-demo-card'); page.wait_for_timeout(350)
    ok(page.locator('#modal-demo-consent').is_visible(), '미리보기 안내 대화상자 표시')
    sheet = page.locator('#modal-demo-consent .modal-sheet').inner_text()
    ok('내 기기 미리보기' in sheet and '이 기기에서 미리보기를 열까요?' in sheet, '안내 제목: ' + sheet[:60].replace('\n', ' '))
    what = page.locator('#demo-consent-what').inner_text()
    ok('테스트' in what and '생일(월·일)' in what and '수아' in what, '미리 볼 내용 목록: ' + what)
    ok('세션에만' in sheet and '주소에는 무작위 코드' in sheet and '다른 기기·다른 사람에게는 열리지 않아요' in sheet, '안내: 세션 보관·무작위 코드·다른 기기 불가')
    ok('실제 선물 공유 링크가 아니에요' in sheet and '짧은 링크(?c=)' in sheet and '긴 링크(?card=)' in sheet and '암호화 아님' in sheet, '안내: 실제 선물 공유 링크와 구분·암호화 아님')
    ok('?preview=' not in page.url and '?demo=' not in page.url, '확인 전: 주소에 ?preview=/?demo= 없음')
    audit_state(page, '390-consent', '#modal-demo-consent')
    page.screenshot(path=OUT + '/390-consent.png')
    page.click('#btn-demo-consent-cancel'); page.wait_for_timeout(250)
    ok(page.locator('#modal-demo-consent').is_hidden() and page.locator('#view-receive').is_hidden(), '취소 → 만들기 화면 유지')
    ok('?preview=' not in page.url and '?demo=' not in page.url, '취소 → 주소 그대로')

    # ── 확인 → 내 기기 미리보기 ──
    page.click('#btn-demo-card'); page.wait_for_timeout(300)
    page.click('#btn-demo-consent-go'); page.wait_for_selector('#view-receive:not([hidden])'); page.wait_for_timeout(400)
    url = page.url
    ok(re.search(r'[?&]preview=[a-z0-9]{8,12}$', url) is not None, '미리보기 주소는 ?preview=<무작위 코드> 만: ' + url)
    ok('테스트' not in url and '수아' not in url and '생일' not in url and 'demo=' not in url and 'card=' not in url,
       '미리보기 주소에 이름·사연·생일 평문 없음: ' + url)
    ok(not re.search(r'[가-힣]', urllib.request.unquote(url.split('?', 1)[-1])), '주소 쿼리에 한글(인코딩) 없음')
    pl = preview_payload(page)
    ok(pl.get('to') == '테스트' and pl.get('call') == '테스트님' and pl.get('from') == '수아', 'sessionStorage 에만 이름·호칭·보내는 사람: ' + str(sorted(pl.keys())))
    ok(pl.get('birth') == '05-15' and '생일 정말 축하해요!' in pl.get('msg', ''), 'sessionStorage 에 생일·사연 보관')
    idx = page.evaluate("() => { try { return sessionStorage.getItem('sb_preview_index'); } catch (e) { return null; } }")
    pid = re.search(r'[?&]preview=([a-z0-9]+)$', url).group(1)
    ok(idx and pid in json.loads(idx), 'sb_preview_index 에 방금 코드 기록')
    ok(page.evaluate("() => Object.keys(sessionStorage).filter(k => k.indexOf('sb_preview_') === 0).length") >= 1, '세션 저장소에만 미리보기 저장(로컬 저장소 아님)')
    ls = page.evaluate("() => { try { return JSON.stringify(localStorage); } catch (e) { return ''; } }")
    ok('테스트님' not in ls and '생일 정말' not in ls, 'localStorage 에는 미리보기 내용 없음(세션 한정)')

    ok(page.locator('#env-to').inner_text().strip() == '테스트님', '봉투 TO 테스트님')
    ok(page.locator('#env-from').inner_text().strip() == '수아가 보낸 생일 선물', '봉투 FROM 수아가: ' + page.locator('#env-from').inner_text())
    ok(page.locator('#env-days').is_visible() and '5월 15일' in page.locator('#env-days').inner_text(), '생일 배지 5월 15일')
    chip = page.locator('#env-demo-chip')
    ok(chip.is_visible() and '내 기기 미리보기' in chip.inner_text() and '주소에 이름·사연 없음' in chip.inner_text(), '미리보기 칩 문구: ' + chip.inner_text())
    ok(page.locator('meta[name="robots"]').get_attribute('content') == 'noindex,nofollow', '미리보기는 robots noindex,nofollow')
    page.screenshot(path=OUT + '/390-preview-envelope.png')
    audit_state(page, '390-preview-envelope')

    page.click('#btn-open'); page.wait_for_timeout(1700)
    ok(page.locator('#cel-title').inner_text().replace('\n', ' ') == '테스트님, 생일 축하해요!', '축하 화면 제목: ' + page.locator('#cel-title').inner_text())
    ok(page.locator('#cel-msg').inner_text().strip() == '생일 정말 축하해요!\n올해도 건강하자', '축하 화면 사연')
    ok(page.locator('#track-title').inner_text().strip() == 'To. 테스트님', '트랙 To. 테스트님')
    ok(page.title() == '테스트님, 생일 축하해요! 🎂', '문서 제목 존칭: ' + page.title())
    ok('?preview=' in page.url and '테스트' not in page.url, '축하 화면에서도 주소에는 이름 없음')
    page.screenshot(path=OUT + '/390-preview-celebrate.png')
    audit_state(page, '390-preview-celebrate')
    page.click('#btn-blow'); page.wait_for_timeout(1300)
    ok(page.locator('#fortune-modal').is_visible(), '촛불 끄면 포춘 모달 열림')
    if page.locator('#fortune-modal').is_visible():
        page.click('#btn-fortune-close'); page.wait_for_timeout(200)

    # ── 뒤로가기 → 만들기 화면(입력 유지) · 앞으로가기 → 미리보기 복원 ──
    page.go_back(); page.wait_for_timeout(500)
    ok(page.locator('#view-create').is_visible() and page.locator('#view-receive').is_hidden(), '뒤로가기 → 만들기 화면')
    ok(page.evaluate("document.body.dataset.tab") == 'create', '뒤로가기 → 카드 만들기 탭 유지')
    ok(page.locator('#in-to').input_value() == '테스트', '뒤로가기 → 입력값 유지')
    page.go_forward(); page.wait_for_timeout(500)
    ok(page.locator('#view-receive').is_visible() and page.locator('#env-to').inner_text().strip() == '테스트님', '앞으로가기 → 미리보기 복원(세션 저장소)')

    # ── 새로고침: 주소(?preview=코드)만으로 세션 저장소에서 복원 ──
    url = page.url
    page.goto(url); page.wait_for_selector('#view-receive:not([hidden])'); page.wait_for_timeout(400)
    ok(page.locator('#env-to').inner_text().strip() == '테스트님', '새로고침 유지: 봉투 이름')
    ok(page.locator('#env-days').is_visible() and '5월 15일' in page.locator('#env-days').inner_text(), '새로고침 유지: 생일 배지')
    page.click('#btn-open'); page.wait_for_timeout(1400)
    ok(page.locator('#track-title').inner_text().strip() == 'To. 테스트님', '새로고침 유지: 트랙 To. 테스트님')
    ok(page.locator('#cel-msg').inner_text().strip() == '생일 정말 축하해요!\n올해도 건강하자', '새로고침 유지: 사연')
    page.close()

    # ── 다른 브라우저(빈 세션)에서 같은 주소 → 내용 0, 안내만 ──
    ctx2 = browser.new_context(viewport={'width': 390, 'height': 844}); route_mocks(ctx2)
    p2 = ctx2.new_page(); errs2 = []
    p2.on('pageerror', lambda e: errs2.append(str(e)))
    p2.goto(url); p2.wait_for_timeout(700)
    ok(p2.locator('#view-receive').is_hidden() and p2.locator('#view-create').is_visible(), '다른 기기: 미리보기 대신 만들기 화면')
    ok(p2.evaluate("document.body.dataset.tab") == 'create', '다른 기기: 카드 만들기 탭으로 안내')
    body2 = p2.locator('body').inner_text()
    ok('테스트님' not in body2 and '생일 정말 축하해요' not in body2 and '수아' not in body2, '다른 기기: 미리보기 내용(이름·사연) 안 보임')
    ok('만든 브라우저에서만' in p2.locator('#toast').inner_text(), '다른 기기: 안내 토스트: ' + p2.locator('#toast').inner_text())
    ok('?preview=' not in p2.url and p2.url.endswith('#create'), '다른 기기: 주소 정리(?preview= 제거, #create): ' + p2.url)
    p2.screenshot(path=OUT + '/390-preview-missing.png')
    ok(len(errs2) == 0, '다른 기기: 페이지 오류 0')
    p2.close()

    # ── 예전 ?demo= 링크 호환 (v1.1.6 방식: 내용이 주소에 있음) ──
    legacy = {'v': 1, 'id': 'demoabc123', 'to': '지민', 'call': '지민아', 'from': '수아', 'msg': '생일 축하해!', 'song': 'universal', 'theme': 'ruby', 'birth': '05-15'}
    p3 = ctx2.new_page(); errs3 = []
    p3.on('pageerror', lambda e: errs3.append(str(e)))
    p3.goto(BASE + '?demo=' + b64url_encode(legacy)); p3.wait_for_timeout(800)
    ok(p3.locator('#view-receive').is_visible(), '예전 ?demo= 링크: 그대로 열림')
    ok(p3.locator('#env-to').inner_text().strip() == '지민아', '예전 ?demo= 링크: 봉투 이름 지민아')
    ok(p3.locator('#env-days').is_visible() and '5월 15일' in p3.locator('#env-days').inner_text(), '예전 ?demo= 링크: 생일 배지')
    ok(p3.locator('#env-demo-chip').is_visible(), '예전 ?demo= 링크: 미리보기 칩')
    ok(len(errs3) == 0, '예전 ?demo= 링크: 페이지 오류 0')
    p3.close()

    # ── 예전 v1.1.7 ?demo= 링크(생일은 sessionStorage 에만) 호환 ──
    legacy7 = {'v': 1, 'id': 'demoold777', 'to': '민수', 'from': '수아', 'msg': '생일 축하해!', 'song': 'universal', 'theme': 'ruby'}
    ctx3 = browser.new_context(viewport={'width': 390, 'height': 844}); route_mocks(ctx3)
    ctx3.add_init_script("try { sessionStorage.setItem('sb_demo_local_demoold777', JSON.stringify({birth:'12-16', photo:'', photoStyle:''})); } catch (e) {}")
    p4 = ctx3.new_page()
    p4.goto(BASE + '?demo=' + b64url_encode(legacy7)); p4.wait_for_timeout(800)
    ok(p4.locator('#view-receive').is_visible() and p4.locator('#env-to').inner_text().strip() == '민수야', '예전 v1.1.7 ?demo= 링크: 이름 복원')
    ok(p4.locator('#env-days').is_visible() and '12월 16일' in p4.locator('#env-days').inner_text(), '예전 v1.1.7 ?demo= 링크: 세션의 생일 배지 복원')
    p4.close(); ctx3.close()
    ctx2.close()

    # ── 같은 390 화면에서 다시: 고정 헤더·탭·CTA 겹침 ──
    page = ctx.new_page()
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(BASE + '#create'); page.wait_for_timeout(500)
    fill_card(page)
    # 상단바는 불투명, 탭 바는 그 바로 아래(겹치지 않음)
    tb = page.evaluate("() => { const cs = getComputedStyle(document.querySelector('.topbar')); return {bg: cs.backgroundColor, img: cs.backgroundImage, pos: cs.position}; }")
    ok(tb['bg'] == 'rgb(255, 247, 239)' and tb['img'] == 'none', '상단바 불투명 배경: ' + tb['bg'] + ' / ' + tb['img'])
    mt = page.evaluate("() => { const cs = getComputedStyle(document.querySelector('.main-tabs')); return {bg: cs.backgroundColor, top: cs.top, pos: cs.position}; }")
    ok(mt['bg'] == 'rgb(255, 250, 245)' and mt['pos'] == 'sticky', '탭 바 불투명·sticky: ' + mt['bg'] + ' top ' + mt['top'])
    page.evaluate("window.scrollTo(0, 1500)"); page.wait_for_timeout(350)
    tbr = rect(page, '.topbar'); mtr = rect(page, '.main-tabs')
    ok(abs(tbr['b'] - 66) < 1 and abs(mtr['t'] - 66) < 1, f'스크롤: 상단바 아래(66)에 탭 바가 정확히 붙음 (topbar.b={tbr["b"]:.1f}, tabs.t={mtr["t"]:.1f})')
    ok(mtr['t'] >= tbr['b'] - 0.5, '탭 바가 상단바에 가리지 않음(겹침 0)')
    # scroll-margin-top: 고정 헤더(66+58=124) 보다 크게
    sm = page.evaluate("() => parseFloat(getComputedStyle(document.querySelector('#tab-create .create-grid .panel')).scrollMarginTop)")
    ok(sm >= 124, f'scroll-margin-top {sm}px ≥ 고정 헤더 124px')
    page.evaluate("document.querySelector('.stage').scrollIntoView({block:'start'})"); page.wait_for_timeout(300)
    st = rect(page, '.stage'); mtr2 = rect(page, '.main-tabs')
    ok(st['t'] >= mtr2['b'] - 1 and st['t'] <= mtr2['b'] + 40, f'stage 로 스크롤 → 탭 바 아래에 멈춤 (stage.t={st["t"]:.1f}, tabs.b={mtr2["b"]:.1f})')
    page.screenshot(path=OUT + '/390-stage-scroll.png')
    page.evaluate("document.querySelector('#in-msg').scrollIntoView({block:'start'})"); page.wait_for_timeout(300)
    im = rect(page, '#in-msg'); mtr3 = rect(page, '.main-tabs')
    ok(im['t'] >= mtr3['b'] - 1, f'입력칸으로 스크롤 → 탭 바 아래에 멈춤 (input.t={im["t"]:.1f}, tabs.b={mtr3["b"]:.1f})')
    # 하단 고정 CTA 가 마지막 안내·푸터를 가리지 않음
    page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)"); page.wait_for_timeout(400)
    ab = rect(page, '.action-bar'); fc = rect(page, '.foot-copy'); fp = rect(page, '.foot-privacy')
    ok(ab['t'] - fc['b'] >= 16, f'하단 CTA 가 마지막 푸터 글씨를 가리지 않음 (CTA top={ab["t"]:.0f}, footer bottom={fc["b"]:.0f}, 여백 {ab["t"] - fc["b"]:.0f}px)')
    ok(ab['t'] - fp['b'] >= 16, f'하단 CTA 가 개인정보 안내문을 가리지 않음 (여백 {ab["t"] - fp["b"]:.0f}px)')
    overlap_last = page.evaluate("""() => {
      const ab = document.querySelector('.action-bar').getBoundingClientRect();
      const els = Array.from(document.querySelectorAll('#tab-create .panel, #tab-create .stage, .faq-panel, .footer > *'));
      let worst = null;
      for (const el of els) {
        const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const covered = Math.min(r.bottom, ab.bottom) - Math.max(r.top, ab.top);
        if (covered > 1 && r.top < ab.top && r.bottom > ab.top) worst = (el.className || el.tagName).toString().slice(0, 30) + ' covered ' + Math.round(covered);
      }
      return worst;
    }""")
    ok(overlap_last is None, '맨 아래에서 어떤 안내 패널도 하단 CTA 에 가려지지 않음: ' + str(overlap_last))
    page.screenshot(path=OUT + '/390-create-bottom.png')
    ok(len(errs) == 0, '390 페이지 오류 0: ' + ' | '.join(errs[:3]))
    page.close()
    ctx.close()

    # ═══════════ 2) 펼친 화면 — 2열(미리보기 sticky + 입력) ═══════════
    for w, h in [(1280, 800), (900, 800), (875, 970)]:
        c = browser.new_context(viewport={'width': w, 'height': h}); c.add_init_script("try { sessionStorage.setItem('sb_create_ui', 'detail'); } catch (e) {}")  # v1.1.9: 이 흐름은 상세 옵션 모드로 검증
        route_mocks(c)
        pg = c.new_page(); e = []
        pg.on('pageerror', lambda x: e.append(str(x)))
        # 다른 탭은 예전처럼 좁은 중앙 컬럼 유지
        pg.goto(BASE); pg.wait_for_timeout(450)
        ok(pg.locator('.create-main').bounding_box()['width'] <= 461, f'{w}: 샘플 듣기 탭은 좁은 중앙 컬럼 유지')
        pg.goto(BASE + '#create'); pg.wait_for_timeout(500)
        fill_card(pg)
        pg.evaluate("window.scrollTo(0, 0)"); pg.wait_for_timeout(250)
        lay = pg.evaluate("""() => { const cs = getComputedStyle(document.querySelector('.create-grid')); return {d: cs.display, cols: cs.gridTemplateColumns, mainW: document.querySelector('.create-main').getBoundingClientRect().width}; }""")
        ok(lay['d'] == 'grid' and len(lay['cols'].split()) == 2, f'{w}: create-grid 2열 grid ({lay["cols"]})')
        r_side = rect(pg, '.create-side'); r_fields = rect(pg, '.create-fields'); r_stage = rect(pg, '.stage'); r_grid = rect(pg, '.create-grid')
        ok(r_stage['r'] <= r_fields['l'] + 1, f'{w}: 미리보기(왼쪽)와 입력 폼(오른쪽)이 나란히 (stage.r={r_stage["r"]:.0f} ≤ fields.l={r_fields["l"]:.0f})')
        ok(abs(r_stage['t'] - r_fields['t']) <= 3, f'{w}: 두 열이 같은 높이에서 시작 (stage.t={r_stage["t"]:.0f}, fields.t={r_fields["t"]:.0f})')
        ok(r_stage['w'] >= 300 and r_fields['w'] >= 330, f'{w}: 열 너비 (미리보기 {r_stage["w"]:.0f}, 입력 {r_fields["w"]:.0f})')
        ok(lay['mainW'] >= 780, f'{w}: 펼친 화면에서 본문 폭 확장 ({lay["mainW"]:.0f}px)')
        ok(pg.evaluate("getComputedStyle(document.querySelector('.create-side')).position") == 'sticky', f'{w}: 미리보기 열 sticky')
        pg.screenshot(path=OUT + f'/{w}-create-2col-top.png')
        audit_state(pg, f'{w}-create')
        # 스크롤해도 미리보기가 고정 헤더 아래에 붙어 따라옴
        pg.evaluate("window.scrollTo(0, 1100)"); pg.wait_for_timeout(400)
        s2 = rect(pg, '.create-side'); t2 = rect(pg, '.main-tabs'); f2 = rect(pg, '.create-fields')
        ok(s2['t'] >= t2['b'] - 1 and s2['t'] <= t2['b'] + 26, f'{w}: 스크롤 후 미리보기 sticky 위치 (side.t={s2["t"]:.0f}, tabs.b={t2["b"]:.0f})')
        ok(s2['b'] <= h and s2['b'] - s2['t'] >= 200, f'{w}: 스크롤 후에도 미리보기가 화면 안에 보임 (top={s2["t"]:.0f}, bottom={s2["b"]:.0f})')
        ok(f2['t'] < t2['b'], f'{w}: 스크롤 후 입력 폼이 탭 바 아래로 지나감 (정상)')
        audit_state(pg, f'{w}-create-scrolled')
        pg.screenshot(path=OUT + f'/{w}-create-2col-scrolled.png')
        ok(len(e) == 0, f'{w}: 페이지 오류 0: ' + ' | '.join(e[:2]))
        pg.close(); c.close()

    # ═══════════ 3) 좁은 화면(800, 390 · 가로 폰 844×390)에서는 1열 ═══════════
    for w, h in [(800, 900), (390, 844), (844, 390)]:
        c = browser.new_context(viewport={'width': w, 'height': h}); route_mocks(c)
        pg = c.new_page(); pg.goto(BASE + '#create'); pg.wait_for_timeout(500)
        d = pg.evaluate("getComputedStyle(document.querySelector('.create-grid')).display")
        r_stage = rect(pg, '.stage'); r_fields = rect(pg, '.create-fields')
        ok(d == 'block', f'{w}: 1열(block) 레이아웃')
        ok(r_stage['b'] <= r_fields['t'] + 1 and abs(r_stage['w'] - r_fields['w']) <= 1, f'{w}: 미리보기 위·입력 아래 1열 (stage.b={r_stage["b"]:.0f} ≤ fields.t={r_fields["t"]:.0f})')
        pg.close(); c.close()

    # ═══════════ 4) 1280 에서 미리보기 흐름 한 번 더(넓은 화면 URL·모달) ═══════════
    c = browser.new_context(viewport={'width': 1280, 'height': 800}); c.add_init_script("try { sessionStorage.setItem('sb_create_ui', 'detail'); } catch (e) {}")  # v1.1.9: 이 흐름은 상세 옵션 모드로 검증
    route_mocks(c)
    pg = c.new_page(); e = []
    pg.on('pageerror', lambda x: e.append(str(x)))
    pg.goto(BASE + '#create'); pg.wait_for_timeout(450)
    fill_card(pg)
    pg.click('#btn-demo-card'); pg.wait_for_timeout(300)
    ok(pg.locator('#modal-demo-consent').is_visible(), '1280: 미리보기 안내 대화상자')
    audit_state(pg, '1280-consent', '#modal-demo-consent')
    pg.click('#btn-demo-consent-go'); pg.wait_for_selector('#view-receive:not([hidden])'); pg.wait_for_timeout(400)
    ok(re.search(r'[?&]preview=[a-z0-9]{8,12}$', pg.url) is not None and '테스트' not in pg.url, '1280: 주소에는 ?preview=코드만')
    ok(pg.locator('#env-to').inner_text().strip() == '테스트님', '1280: 봉투 이름')
    ok(len(e) == 0, '1280: 페이지 오류 0: ' + ' | '.join(e[:2]))
    pg.close(); c.close()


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
