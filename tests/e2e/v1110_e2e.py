# v1.1.10 — 500점 후속 2차 수정 4건 회귀 검증 (Playwright Python · 390x844)
#   1) 빈 href 정리 — #btn-open-link · #link-song-dl 은 주소가 준비됐을 때만 href 를 갖고 보임
#   2) 최근 만든 카드 — '이 브라우저에만 저장돼요' 표시 + 지우기 버튼(저장/복원 흐름 유지)
#   3) 티어+1년 연장 조합 총액 한 줄 — 코드(TIERS·EXTRA_YEAR_PRICE) 값으로 표시 · 스마트스토어 옵션 표 일치 · 결제 합계 회귀 없음
#   4) 최종 개정일 기준 날짜 표기 — 약관·방침(앱 안 = privacy.html) 일관
# 실행(저장소 루트): LD_LIBRARY_PATH=<브라우저 라이브러리> SHOTS=<스크린샷 폴더> python3 tests/e2e/v1110_e2e.py
import importlib.util, json, os, re, subprocess, sys, time, urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.environ.get('SHOTS', '/tmp/v1110_shots')
PORT = int(os.environ.get('PORT', '8771'))
BASE = f'http://127.0.0.1:{PORT}/'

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


def wait_server():
    for _ in range(50):
        try:
            body = urllib.request.urlopen(BASE + 'index.html', timeout=1).read().decode('utf-8', 'ignore')
            if '생일부르밍' in body:
                return
        except Exception:
            pass
        time.sleep(0.1)
    raise RuntimeError('server not up / wrong app on port')


SONG_URL = 'https://mxeximgvzodeconahsyr.supabase.co/storage/v1/object/sign/card-songs/card1234.mp3?token=ok'


def mk(**kw):
    base = {'v': 1, 'id': 'card01', 'to': '박서준', 'call': '서준님', 'from': '하은', 'msg': '올해도 고맙습니다',
            'song': 'buddy', 'theme': 'cake', 'birth': '07-03', 'd': '20270102'}
    base.update(kw)
    return base


FIX = {
    'PREMIUM1': {'payload': mk(id='premium1'), 'songUrl': SONG_URL, 'tier': 'premium', 'expiresAt': '2027-03-26T02:00:00.000Z'},
    'LIGHT001': {'payload': mk(id='light001'), 'songUrl': SONG_URL, 'tier': 'light', 'expiresAt': '2027-03-26T02:00:00.000Z'},
}


def route_mocks(ctx):
    def cards_route(route):
        req = route.request
        url = req.url
        if req.method == 'POST':
            return route.fulfill(status=201, content_type='application/json',
                                 body=json.dumps({'id': 'Abcd1234', 'deleteToken': 'tok'}))
        if req.method == 'PATCH':
            return route.fulfill(status=200, content_type='application/json',
                                 body=json.dumps({'id': 'Abcd1234', 'updated': True}))
        if req.method == 'DELETE':
            return route.fulfill(status=200, content_type='application/json', body='{"deleted":true}')
        for k, v in FIX.items():
            if 'c=' + k in url:
                return route.fulfill(status=200, content_type='application/json', body=json.dumps(v))
        return route.fulfill(status=404, content_type='application/json', body='{"error":"not_found"}')

    ctx.route('**/functions/v1/cards**', cards_route)
    ctx.route('**/functions/v1/order-intake**', lambda r: r.fulfill(status=200, content_type='application/json',
                                                                     body=json.dumps({'ok': True, 'status': 'pending', 'progress': 'received'})))
    mp3 = open(os.path.join(REPO, 'audio', 'samples', 'sample-buddy.mp3'), 'rb').read()
    ctx.route('**/storage/v1/object/sign/card-songs/**', lambda r: r.fulfill(
        status=200, content_type='audio/mpeg', headers={'Accept-Ranges': 'bytes', 'Content-Length': str(len(mp3))}, body=mp3))
    ctx.route('https://smartstore.naver.com/**', lambda r: r.fulfill(status=200, content_type='text/html', body='<html>store</html>'))


def audit(page, tag, scope=None):
    ow = page.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
    ok(ow['sw'] <= ow['iw'], f'{tag}: 가로 넘침 0 (scrollWidth {ow["sw"]} ≤ {ow["iw"]})')
    targets = page.evaluate(v117.JS_TARGETS, scope)
    small = [t for t in targets if not t['inlineLink'] and (t['w'] < 44 or t['h'] < 44)]
    ok(not small, f'{tag}: 조작 요소 44px 이상 (작은 것 {len(small)}: {str(small[:3])})')
    unnamed = page.evaluate(v117.JS_NAMES, scope)
    ok(not unnamed, f'{tag}: 이름(라벨) 없는 조작 요소 0 ({unnamed[:3]})')
    solid = page.evaluate(v117.JS_SOLID_CONTRAST, scope)
    ok(not solid, f'{tag}: 단색 배경 글씨 대비 4.5:1 이상 ({solid[:4]})')
    cur = page.evaluate(v117.JS_CURATED_CONTRAST, v117.CURATED)
    ok(not cur, f'{tag}: 그라데이션 주요 글씨 대비 4.5:1 이상 ({cur[:4]})')


def run(browser):
    os.makedirs(OUT, exist_ok=True)

    # ═══════════ 1) 390 첫 화면: 빈 href 없음 · 약관/방침 날짜 · 티어 총액 한 줄 ═══════════
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}); route_mocks(ctx)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(BASE); page.wait_for_timeout(600)
    ok(page.locator('.foot-ver').inner_text().strip() == '생일부르밍 v1.1.10', 'footer v1.1.10')
    ok('?v=47' in page.locator('body script[src^="app.js"]').get_attribute('src'), 'app.js?v=47')
    ok('?v=36' in page.locator('link[href^="style.css"]').get_attribute('href'), 'style.css?v=36')
    ok(page.locator('a[href="#"]').count() == 0, '첫 화면에 href="#" 앵커 0')
    ok(page.locator('#btn-open-link').is_hidden(), '첫 화면: 받는 사람 화면 미리보기 숨김')
    ok(page.locator('#btn-open-link').get_attribute('href') is None, '첫 화면: btn-open-link 에 href 없음')
    ok(page.locator('#link-song-dl').is_hidden(), '첫 화면: MP3 저장 링크 숨김')
    ok(page.locator('#link-song-dl').get_attribute('href') is None, '첫 화면: link-song-dl 에 href 없음')

    # 비교 탭 — 티어+연장 조합 총액 한 줄
    page.click('#tabbtn-compare'); page.wait_for_timeout(450)
    total_txt = page.locator('#tiers-total').inner_text().strip()
    expected_total = ('가격 한눈에: 라이트 2,900원 · 스탠다드 4,900원 · 프리미엄 9,900원(영구 보관) · '
                      '1년 연장 +2,900원 → 라이트+연장 5,800원 · 스탠다드+연장 7,800원')
    ok(total_txt == expected_total, '티어+연장 총액 한 줄 문구: ' + total_txt)
    ok(page.locator('#tiers-total').is_visible(), '티어 패널에 총액 한 줄 보임')
    rows = page.locator('#pay-opt-table tbody tr').evaluate_all("els => els.map(e => e.textContent.replace(/\\s+/g,''))")
    ok(rows == ['라이트2,900원90일', '라이트+1년5,800원1년', '스탠다드4,900원90일', '스탠다드+1년7,800원1년', '프리미엄9,900원영구'], '스마트스토어 옵션 표(코드 계산)=기존 값: ' + str(rows))
    page.evaluate("document.querySelector('#tiers').scrollIntoView({block:'start'})"); page.wait_for_timeout(300)
    page.screenshot(path=OUT + '/390-compare-total.png')
    audit(page, '390-compare')

    # 결제 모달 합계 회귀 없음 (라이트 2,900 → +연장 5,800 · 스탠다드 4,900 → +연장 7,800 · 프리미엄 9,900)
    page.click('#tier-pick-list .tier-pick[data-tier="light"]'); page.wait_for_timeout(350)
    ok(page.locator('#pay-total-amount').inner_text().strip() == '2,900원', '모달: 라이트 2,900원')
    page.check('#chk-extra-year'); page.wait_for_timeout(200)
    ok(page.locator('#pay-total-amount').inner_text().strip() == '5,800원', '모달: 라이트+연장 5,800원')
    ok('라이트 2,900원 + 1년 보관 연장 2,900원' in page.locator('#pay-total-detail').inner_text(), '모달: 라이트+연장 상세')
    page.click('.pay-tier-tab[data-tier="standard"]'); page.wait_for_timeout(250)
    ok(page.locator('#pay-total-amount').inner_text().strip() == '7,800원', '모달: 스탠다드+연장 7,800원')
    page.click('.pay-tier-tab[data-tier="premium"]'); page.wait_for_timeout(250)
    ok(page.locator('#pay-total-amount').inner_text().strip() == '9,900원' and '영구 보관' in page.locator('#pay-total-detail').inner_text(), '모달: 프리미엄 9,900원(영구 보관)')
    page.click('#modal-upgrade .modal-close'); page.wait_for_timeout(300)

    # 약관·방침 최종 개정일 표기
    page.evaluate("window.scrollTo(0, document.body.scrollHeight)"); page.wait_for_timeout(200)
    page.click('.foot-legal-btn[data-legal="terms"]'); page.wait_for_timeout(400)
    ok(page.locator('#modal-legal').is_visible(), '약관 모달 열림')
    terms_note = page.locator('#legal-terms .legal-note').inner_text()
    ok(terms_note.startswith('최종 개정일·시행일: 2027년 1월 2일'), '약관 최종 개정일·시행일 2027-01-02: ' + terms_note[:60])
    ok('2026년 12월 27일 시행' in terms_note and '시행일: 2026년 12월 27일</p>' not in page.locator('#legal-terms').inner_html(), '약관 변경 이력에 2026-12-27 시행 기록 · 옛 시행일 단독 표기 없음')
    page.click('.legal-tab[data-legal-tab="privacy"]'); page.wait_for_timeout(300)
    priv_note = page.locator('#legal-privacy .legal-note').inner_text()
    priv_txt = page.locator('#legal-privacy').inner_text()
    ok(priv_note.startswith('최종 개정일·시행일: 2027년 1월 2일'), '방침 최종 개정일·시행일 2027-01-02: ' + priv_note[:60])
    ok('2026년 12월 31일' in priv_note and '2026년 12월 30일' in priv_note and '시행일: 2026년 12월 27일 · 변경 내용' not in priv_note, '방침 변경 이력 날짜 일관(12/27 시행·12/30·12/31·1/2)')
    ok('최근 만든 카드' in priv_txt and '지우기' in priv_txt and '로컬 저장소' in priv_txt, '방침에 최근 만든 카드 로컬 저장·지우기 안내')
    page.click('#modal-legal .modal-close'); page.wait_for_timeout(250)
    pv = urllib.request.urlopen(BASE + 'privacy.html', timeout=5).read().decode('utf-8')
    ok('최종 개정일·시행일: 2027년 1월 2일' in pv and '최근 만든 카드의 브라우저 저장·지우기 안내' in pv and '시행일: 2026년 12월 27일 · 변경 내용' not in pv, 'privacy.html 도 같은 최종 개정일 표기')
    ok(len(errs) == 0, '첫 화면·비교 탭 페이지 오류 0: ' + ' | '.join(errs[:2]))

    # ═══════════ 2) 카드 만들기 → 링크 준비 뒤에만 btn-open-link 노출 · 최근 카드 표시/지우기 ═══════════
    page.click('#tabbtn-create'); page.wait_for_timeout(400)
    page.fill('#in-to', '테스트'); page.wait_for_timeout(120)
    page.fill('#in-msg', '생일 축하해!'); page.wait_for_timeout(120)
    page.click('#btn-primary'); page.wait_for_timeout(1200)
    ok(page.locator('#share-panel').is_visible(), '카드 만든 뒤 공유 패널 보임')
    ok(page.locator('#btn-open-link').is_visible(), '링크 준비 뒤 btn-open-link 보임')
    open_href = page.locator('#btn-open-link').get_attribute('href') or ''
    ok(open_href.endswith('?c=Abcd1234') and open_href != '#', 'btn-open-link href = 짧은 링크(실제 값): ' + open_href)
    ok(page.locator('a[href="#"]').count() == 0, '카드 만든 뒤에도 href="#" 앵커 0')
    ok(page.locator('#link-song-dl').is_hidden(), '무료 카드: MP3 링크 숨김')
    ok(page.locator('.recent-card').is_visible(), '최근 만든 카드 블록 보임')
    recent_txt = page.locator('.recent-card').inner_text()
    ok('이 브라우저에만 저장돼요' in recent_txt, '최근 카드: 이 브라우저에만 저장 표시')
    ok(page.locator('#btn-recent-clear').is_visible() and page.locator('#btn-recent-clear').inner_text().strip() == '지우기', '최근 카드: 지우기 버튼 보임')
    ok(page.evaluate("!!localStorage.getItem('sb_recent_card')"), '최근 카드: localStorage sb_recent_card 저장됨')
    page.evaluate("window.scrollTo(0, 0)"); page.wait_for_timeout(250)
    page.screenshot(path=OUT + '/390-create-recent.png')
    audit(page, '390-create-recent')

    # 새로고침 — 최근 카드 유지 + 이어서 보기 동작
    page.reload(); page.wait_for_timeout(700)
    ok(page.locator('.recent-card').is_visible() and '이 브라우저에만 저장돼요' in page.locator('.recent-card').inner_text(), '새로고침 뒤 최근 카드 유지')
    page.click('#btn-recent-edit'); page.wait_for_timeout(500)
    ok(page.locator('#view-create').is_visible() and page.input_value('#in-to') == '테스트', '이어서 보기 → 받는 분 이름 복원')
    ok(page.locator('.recent-card').is_visible(), '이어서 본 뒤에도 최근 카드 블록 유지')

    # 지우기 — 이 브라우저 기록만 삭제, 현재 화면의 링크·입력은 유지
    page.click('#btn-recent-clear'); page.wait_for_timeout(350)
    ok(page.locator('.recent-card').is_hidden(), '지우기 → 최근 카드 블록 숨김')
    ok(page.evaluate("localStorage.getItem('sb_recent_card')") is None, '지우기 → localStorage 에서 제거')
    ok('지웠어요' in page.locator('#toast').inner_text(), '지우기 → 토스트 안내: ' + page.locator('#toast').inner_text())
    ok(page.input_value('#in-to') == '테스트' and page.locator('#view-create').is_visible(), '지우기 뒤 현재 입력·화면은 유지')
    page.reload(); page.wait_for_timeout(700)
    ok(page.locator('.recent-card').is_hidden(), '지운 뒤 새로고침해도 최근 카드 안 보임')
    ok(len(errs) == 0, '카드 만들기·최근 카드 페이지 오류 0: ' + ' | '.join(errs[:2]))
    page.close(); ctx.close()

    # ═══════════ 3) 유료 받는 화면 — 프리미엄만 MP3 앵커에 실제 href ═══════════
    ctx2 = browser.new_context(viewport={'width': 390, 'height': 844}); route_mocks(ctx2)
    p = ctx2.new_page(); e2 = []
    p.on('pageerror', lambda e: e2.append(str(e)))
    p.goto(BASE + '?c=PREMIUM1'); p.wait_for_selector('#stage-envelope:not([hidden])', timeout=6000); p.wait_for_timeout(400)
    ok(not p.locator('#link-song-dl').is_visible(), '봉투 단계: MP3 링크는 아직 화면에 안 보임')
    p.click('#btn-open'); p.wait_for_timeout(1300)
    dl = p.locator('#link-song-dl')
    ok(dl.is_visible(), '프리미엄: MP3 저장 링크 보임')
    ok(dl.get_attribute('href') == SONG_URL, '프리미엄: MP3 href = 서명 URL')
    ok(dl.get_attribute('download') == '박서준에게_생일부르밍.mp3', '프리미엄: download 파일명')
    ok(p.locator('a[href="#"]').count() == 0, '받는 화면에 href="#" 앵커 0')
    p.screenshot(path=OUT + '/390-receive-premium.png')
    p.close()
    p2 = ctx2.new_page()
    p2.goto(BASE + '?c=LIGHT001'); p2.wait_for_selector('#stage-envelope:not([hidden])', timeout=6000); p2.wait_for_timeout(400)
    p2.click('#btn-open'); p2.wait_for_timeout(1200)
    ok(p2.locator('#link-song-dl').is_hidden() and p2.locator('#link-song-dl').get_attribute('href') is None and p2.locator('#link-song-dl').get_attribute('download') is None, '라이트: MP3 링크 숨김·href 다운로드 속성 없음')
    ok(len(e2) == 0, '받는 화면 페이지 오류 0: ' + ' | '.join(e2[:2]))
    p2.close(); ctx2.close()


def main():
    os.makedirs(OUT, exist_ok=True)
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'],
                           cwd=REPO, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        wait_server()
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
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
