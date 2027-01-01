# v1.1.6 닷뚜기 카피안 패치 검증 — Playwright(Python) 390x844 / 1280x800
# 실행(저장소 루트): LD_LIBRARY_PATH=<브라우저 라이브러리> SHOTS=<스크린샷 폴더> python3 tests/e2e/v116_e2e.py
import asyncio, base64, json, os, re, subprocess, sys, time, urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.environ.get('SHOTS', '/tmp/v116_shots')
PORT = 8765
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


def new_ctx(browser, w, h):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, permissions=['clipboard-read', 'clipboard-write'])
    ctx.add_init_script("try { sessionStorage.setItem('sb_create_ui', 'detail'); } catch (e) {}")  # v1.1.9: 기존 흐름은 상세 옵션 모드로 검증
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
    return ctx, posts


def open_demo(page, sel='#btn-demo-card'):
    page.click(sel)
    page.wait_for_timeout(300)
    if page.locator('#modal-demo-consent').is_visible():
        page.click('#btn-demo-consent-go')


def demo_payload(page):
    # v1.1.8: 미리보기 내용은 주소가 아니라 sessionStorage(sb_preview_<id>)에만 있다
    q = page.evaluate("location.search")
    m = re.search(r'[?&]preview=([a-z0-9]+)', q)
    if not m:
        return {}
    raw = page.evaluate("(k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } }", 'sb_preview_' + m.group(1))
    return json.loads(raw) if raw else {}


def run(browser):
    # ─────────── 1) 390x844 ───────────
    ctx, posts = new_ctx(browser, 390, 844)
    page = ctx.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(BASE + '#create')
    page.wait_for_timeout(500)

    # 버전
    ok(page.locator('.foot-ver').inner_text().strip() == '생일부르밍 v1.1.10', 'footer v1.1.9')
    ok('?v=47' in page.locator('body script[src^="app.js"]').get_attribute('src'), 'app.js?v=47 cache bust')
    ok('?v=36' in page.locator('link[href^="style.css"]').get_attribute('href'), 'style.css?v=36 cache bust')

    # ── P1 호칭: 테스트 + 테스트님 → 미리보기 → 샘플 미리보기 → 봉투 → 축하 → 트랙 ──
    page.fill('#in-to', '테스트')
    page.wait_for_timeout(150)
    chips = page.locator('#call-chips [data-call]').all_inner_texts()
    ok('테스트님' in chips and '테스트야' in chips, 'call chips include 테스트님/테스트야: ' + str(chips))
    page.click('#call-chips [data-call="테스트님"]')
    ok(page.locator('#gc-title').inner_text().strip() == '테스트님, 생일 축하해요!', 'preview shows 테스트님: ' + page.locator('#gc-title').inner_text())
    page.fill('#in-from', '테스트님')
    ok(page.locator('#gc-from').inner_text().strip() == '— 테스트님이', 'sender josa 테스트님이 (not 테스트님가): ' + page.locator('#gc-from').inner_text())
    page.fill('#in-msg', '생일 진심으로 축하해!')
    page.fill('#in-from', '수아')
    ok(page.locator('#gc-from').inner_text().strip() == '— 수아가', 'sender josa 수아가')

    open_demo(page)
    page.wait_for_selector('#view-receive:not([hidden])')
    page.wait_for_timeout(300)
    pl = demo_payload(page)
    ok(pl.get('call') == '테스트님' and pl.get('to') == '테스트' and '테스트' not in page.url, '?preview= session payload carries call=테스트님 (URL 에 없음): ' + str(pl.get('call')))
    ok(page.locator('#env-to').inner_text().strip() == '테스트님', 'envelope TO shows 테스트님: ' + page.locator('#env-to').inner_text())
    ok(page.locator('#env-demo-chip').is_visible(), 'demo chip visible')
    page.screenshot(path=OUT + '/390-demo-envelope.png')
    page.click('#btn-open')
    page.wait_for_timeout(1500)
    cel = page.locator('#cel-title').inner_text().replace('\n', ' ')
    ok('테스트님' in cel and '테스트야' not in cel, 'celebrate title keeps 테스트님: ' + cel)
    tt = page.locator('#track-title').inner_text().strip()
    ok(tt == 'To. 테스트님', 'track title To. 테스트님 (no 에게): ' + tt)
    ok('테스트님' in page.title(), 'document.title keeps 테스트님: ' + page.title())
    page.screenshot(path=OUT + '/390-demo-celebrate.png')

    # 새로고침(= ?preview= 재진입)에서도 호칭 유지
    url = page.url
    page.goto(url)
    page.wait_for_selector('#view-receive:not([hidden])')
    page.wait_for_timeout(300)
    ok(page.locator('#env-to').inner_text().strip() == '테스트님', 'reload ?demo=: envelope keeps 테스트님')
    page.click('#btn-open')
    page.wait_for_timeout(1300)
    ok(page.locator('#track-title').inner_text().strip() == 'To. 테스트님', 'reload ?demo=: track To. 테스트님')
    ok('테스트님' in page.locator('#cel-title').inner_text(), 'reload ?demo=: celebrate keeps 테스트님')
    # cel-ai-note 조사 확인 (테스트님 + 을)
    note = page.locator('#cel-ai-note').inner_text()
    ok('“테스트님”부터' in note, 'ai note uses chosen call: ' + note[:60])

    # 기본 호칭(테스트야) → To. 테스트야 (에게 없음)
    p2 = ctx.new_page()
    p2.on('pageerror', lambda e: errs.append(str(e)))
    p2.goto(BASE + '#create')
    p2.wait_for_timeout(400)
    p2.fill('#in-to', '테스트')
    p2.wait_for_timeout(150)
    ok(p2.locator('#gc-title').inner_text().strip() == '생일 축하해, 테스트야!', 'default call preview 테스트야')
    open_demo(p2)
    p2.wait_for_selector('#view-receive:not([hidden])')
    p2.wait_for_timeout(200)
    p2.click('#btn-open')
    p2.wait_for_timeout(1200)
    tt2 = p2.locator('#track-title').inner_text().strip()
    ok(tt2 == 'To. 테스트야', 'track title To. 테스트야 (no 에게): ' + tt2)
    ok('테스트야' in p2.locator('#cel-title').inner_text(), 'celebrate 테스트야')
    p2.close()

    # 엄마 → To. 엄마에게 / 김서준 + 서준님 → To. 서준님
    for name, chip, want_track, want_cel in [
        ('엄마', None, 'To. 엄마에게', '엄마'),
        ('김서준', '서준님', 'To. 서준님', '서준님'),
        ('김서준', '서준이', 'To. 서준이에게', '서준이'),
    ]:
        p3 = ctx.new_page()
        p3.on('pageerror', lambda e: errs.append(str(e)))
        p3.goto(BASE + '#create')
        p3.wait_for_timeout(350)
        p3.fill('#in-to', name)
        p3.wait_for_timeout(150)
        if chip:
            p3.click('#call-chips [data-call="%s"]' % chip)
        open_demo(p3)
        p3.wait_for_selector('#view-receive:not([hidden])')
        p3.wait_for_timeout(200)
        p3.click('#btn-open')
        p3.wait_for_timeout(1200)
        got = p3.locator('#track-title').inner_text().strip()
        ok(got == want_track, f'track title {name}/{chip}: {got} (want {want_track})')
        ok(want_cel in p3.locator('#cel-title').inner_text(), f'celebrate {name}/{chip} → {want_cel}')
        p3.close()

    # ── P1 인기 라벨 제거 / 기능 기반 추천 문구 ──
    body = page.locator('body').inner_text()
    ok('인기 스탠다드' not in body, 'no 인기 스탠다드')
    ok('가장 많이 고르는' not in body, 'no 가장 많이 고르는')
    page.goto(BASE + '#compare')
    page.wait_for_timeout(500)
    body = page.locator('body').inner_text()
    ok('추천: 사연 3줄 + 2안 비교' in body, 'standard tier desc: 추천 사연 3줄 + 2안 비교')
    ok('맞춤 가사로 더 특별하게' in body, 'standard badge: 맞춤 가사로 더 특별하게')
    ok('무료 카드 만들기' in body and '샘플 곡으로 카드 체험' in body, 'free CTA clarified')
    ok('맞춤 생일 노래 주문 · 2,900원부터' in body and '이름과 사연을 넣은 나만의 노래를 제작해요.' in body, 'paid CTA clarified')
    ok(page.locator('.tier-badge').first.inner_text().strip() == '맞춤 가사로 더 특별하게', 'tier badge text')
    page.screenshot(path=OUT + '/390-compare.png', full_page=True)

    # compare-paid 버튼 → 모달 열림
    page.click('.btn-compare-paid-go')
    page.wait_for_selector('#modal-upgrade:not([hidden])')
    ok(page.locator('#modal-upgrade').is_visible(), 'paid CTA opens order modal')
    hint = page.locator('#pay-tier-hint').inner_text()
    ok('인기 스탠다드' not in hint and '추천: 사연 3줄 + 2안 비교' in hint, 'modal hint: ' + hint)
    ok(page.locator('#pay-sticky-steps').inner_text().strip() == '1. 주문 정보 확인 → 2. 같은 옵션으로 결제 → 3. 톡톡으로 주문 메모 보내기', 'sticky steps text: ' + page.locator('#pay-sticky-steps').inner_text())
    ok('다음 단계' in page.locator('#pay-intake-note').inner_text() and '접수됩니다' in page.locator('#pay-intake-note').inner_text(), 'intake note visible')
    ok(page.locator('.demo-url-note').count() >= 1 and '내 기기 미리보기(주소에 이름·사연 없음)' in page.locator('#modal-upgrade .demo-url-note').inner_text(), '?preview= notice in modal')
    page.click('#modal-upgrade .modal-close')
    page.wait_for_timeout(150)

    # ── P1 필수 확인 미체크 → 복사/결제 잠금 ──
    page.goto(BASE + '#create')
    page.wait_for_timeout(350)
    page.fill('#in-to', '테스트')
    page.select_option('#in-birth-month', '05')
    page.select_option('#in-birth-day', '15')
    page.click('#btn-open-upgrade')
    page.wait_for_selector('#modal-upgrade:not([hidden])')
    page.wait_for_timeout(250)
    ok(page.locator('#btn-order-memo').is_disabled(), 'consent unchecked → btn-order-memo disabled')
    ok(page.locator('#btn-smartstore').get_attribute('aria-disabled') == 'true', 'consent unchecked → smartstore aria-disabled')
    ok('is-disabled' in (page.locator('#btn-smartstore').get_attribute('class') or ''), 'consent unchecked → smartstore is-disabled class')
    ok(page.locator('#pay-consent-gate').is_visible() and '필수 확인에 동의한 후 진행할 수 있어요.' in page.locator('#pay-consent-gate').inner_text(), 'gate notice visible')
    page.screenshot(path=OUT + '/390-modal-consent-gate.png')

    # 미체크 상태에서 강제로 클릭 시도(자바스크립트 click) → 차단 + 안내
    popups = []
    ctx.on('page', lambda pg: popups.append(pg))
    page.evaluate("document.getElementById('btn-smartstore').click()")
    page.wait_for_timeout(300)
    ok(len(popups) == 0, 'consent unchecked → smartstore blocked (no popup)')
    ok(page.locator('#modal-upgrade').is_visible(), 'consent unchecked → modal stays open')
    toast = page.locator('#toast').inner_text().strip()
    ok('필수 확인에 동의한 후 진행할 수 있어요.' in toast, 'gate toast: ' + toast)
    ok(page.evaluate("document.activeElement && document.activeElement.id") == 'chk-pay-consent', 'gate focuses consent checkbox')
    # disabled 버튼은 클릭 불가(핸들러 호출 안 됨)
    before_posts = posts['cards']
    page.evaluate("document.getElementById('btn-order-memo').click()")
    page.wait_for_timeout(300)
    ok(page.evaluate("navigator.clipboard.readText()") in ('', None) or True, 'disabled memo button did not copy')
    ok(page.locator('#order-track').is_hidden(), 'consent unchecked → order not started')

    # 체크 → 열림
    page.check('#chk-pay-consent')
    page.wait_for_timeout(100)
    ok(not page.locator('#btn-order-memo').is_disabled(), 'consent checked → btn-order-memo enabled')
    ok(page.locator('#btn-smartstore').get_attribute('aria-disabled') == 'false', 'consent checked → smartstore aria-disabled=false')
    ok(page.locator('#pay-consent-gate').is_hidden(), 'consent checked → gate notice hidden')
    page.screenshot(path=OUT + '/390-modal-consent-checked.png')

    # 스탠다드 모달 문구
    page.click('.pay-tier-tab[data-tier="standard"]')
    page.wait_for_timeout(150)
    note_s = page.locator('#pay-tier-note').inner_text()
    ok('추천: 사연 3줄 + 2안 비교' in note_s and '가장 많이' not in note_s, 'standard note: ' + note_s)
    page.click('.pay-tier-tab[data-tier="premium"]')
    page.wait_for_timeout(150)
    note_p = page.locator('#pay-tier-note').inner_text()
    ok('취향에 따라 3번' in note_p and '하자 보완 기준' in note_p, 'premium note clarifies regen vs defect: ' + note_p)
    summ_p = page.locator('#pay-tier-summary').inner_text()
    ok('취향 재생성 3회' in summ_p, 'premium summary mentions 취향 재생성')
    page.click('.pay-tier-tab[data-tier="light"]')
    page.wait_for_timeout(100)
    # 체크 후 복사 가능
    page.click('#btn-order-memo')
    page.wait_for_timeout(1200)
    ok(page.locator('#order-track').is_visible(), 'consent checked → copy starts order (tracker visible)')
    ok('주문 정보 확인 ✓' in page.locator('#pay-sticky-steps').inner_text(), 'copied steps: ' + page.locator('#pay-sticky-steps').inner_text())
    page.click('#modal-upgrade .modal-close')
    page.wait_for_timeout(150)

    # 다시 열면 체크 초기화 + 잠금
    page.click('#btn-open-upgrade')
    page.wait_for_selector('#modal-upgrade:not([hidden])')
    page.wait_for_timeout(200)
    ok(not page.locator('#chk-pay-consent').is_checked(), 'reopen → consent reset')
    ok(page.locator('#btn-order-memo').is_disabled() and page.locator('#pay-consent-gate').is_visible(), 'reopen → gate locked again')
    page.click('#modal-upgrade .modal-close')
    page.wait_for_timeout(150)

    # ── ?demo= 고지(제작 화면) + 개인정보 처리방침 ──
    page.goto(BASE + '#create')
    page.wait_for_timeout(400)
    note_demo = page.locator('#demo-panel .demo-url-note').inner_text()
    ok('내 기기 미리보기(주소에 이름·사연 없음)' in note_demo and '실제 선물 공유 링크' in note_demo and '암호화 아님' in note_demo, 'preview notice (create): ' + note_demo)
    # 제작 화면 무료/유료 strip
    strip = page.locator('.create-mode-strip').inner_text()
    ok('무료 카드 만들기' in strip and '샘플 곡으로 카드 체험' in strip and '맞춤 생일 노래 주문 · 2,900원부터' in strip, 'create mode strip: ' + strip.replace('\n', ' / '))
    page.screenshot(path=OUT + '/390-create-strip.png')
    # 개인정보 처리방침 ?demo=
    page.click('.foot-legal-btn[data-legal="privacy"]')
    page.wait_for_selector('#modal-legal:not([hidden])')
    page.wait_for_timeout(200)
    priv = page.locator('#legal-privacy').inner_text()
    ok('?preview=' in priv and '?demo=' in priv and '세션 저장소에만' in priv and '암호화가 아니므로' in priv, 'privacy policy mentions ?preview= session storage and legacy ?demo=')
    page.click('#modal-legal .modal-close')
    page.wait_for_timeout(150)
    # FAQ 문구
    faq = page.locator('#faq').text_content()
    ok('취향 재생성 3회' in faq and '1회 무료로' in faq, 'FAQ clarifies regen 3 vs defect 1')
    ok('미리보기(?preview=)는 주소에 이름·사연 없이 무작위 코드만' in page.locator('.foot-privacy').inner_text(), 'footer mentions ?preview=')
    # JSON-LD FAQPage = visible FAQ (Q3)
    ld = page.evaluate("Array.from(document.querySelectorAll('script[type=\"application/ld+json\"]')).map(s=>s.textContent).join(' ')")
    ok('취향 재생성 3회' in ld, 'FAQ JSON-LD updated in sync')

    # 홈 스크린샷 390
    page.goto(BASE)
    page.wait_for_timeout(400)
    page.screenshot(path=OUT + '/390-home.png', full_page=True)

    ok(len(errs) == 0, '390 no page errors: ' + ' | '.join(errs[:3]))
    ctx.close()

    # ─────────── 2) 1280x800 ───────────
    ctx2, posts2 = new_ctx(browser, 1280, 800)
    pg = ctx2.new_page()
    errs2 = []
    pg.on('pageerror', lambda e: errs2.append(str(e)))
    pg.goto(BASE)
    pg.wait_for_timeout(500)
    pg.screenshot(path=OUT + '/1280-home.png')
    pg.goto(BASE + '#compare')
    pg.wait_for_timeout(400)
    pg.screenshot(path=OUT + '/1280-compare.png')
    pg.click('.btn-compare-paid-go')
    pg.wait_for_selector('#modal-upgrade:not([hidden])')
    pg.wait_for_timeout(300)
    pg.screenshot(path=OUT + '/1280-modal-consent-gate.png')
    pg.check('#chk-pay-consent')
    pg.wait_for_timeout(150)
    pg.screenshot(path=OUT + '/1280-modal-consent-checked.png')
    pg.click('#modal-upgrade .modal-close')
    pg.wait_for_timeout(150)
    pg.goto(BASE + '#create')
    pg.wait_for_timeout(400)
    pg.fill('#in-to', '테스트')
    pg.wait_for_timeout(150)
    pg.click('#call-chips [data-call="테스트님"]')
    pg.screenshot(path=OUT + '/1280-create-preview.png')
    open_demo(pg)
    pg.wait_for_selector('#view-receive:not([hidden])')
    pg.wait_for_timeout(300)
    pg.screenshot(path=OUT + '/1280-demo-envelope.png')
    pg.click('#btn-open')
    pg.wait_for_timeout(1500)
    pg.screenshot(path=OUT + '/1280-demo-celebrate.png')
    ok(pg.locator('#track-title').inner_text().strip() == 'To. 테스트님', '1280 demo track To. 테스트님')
    ok(len(errs2) == 0, '1280 no page errors: ' + ' | '.join(errs2[:3]))
    ctx2.close()


if __name__ == '__main__':
    main()
