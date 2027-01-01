# v1.1.9 — 500점 평가 P1(초안 복구·답장 URL 이름 제거·환불 문구) + UX 1순위(1분 간편 모드) 회귀 검증
# Playwright(Python) 390x844 / 875x970 / 1280x800
# 실행(저장소 루트): LD_LIBRARY_PATH=<브라우저 라이브러리> SHOTS=<스크린샷 폴더> python3 tests/e2e/v119_e2e.py
# 검사:
#   1) 첫 만들기 진입 = 1분 간편 모드(이름+사연만 보이고 상세 옵션은 접힘) · 390/1280 레이아웃 정상 · 44px·대비·라벨·가로 넘침 0
#   2) 간편 모드에서 이름+3줄 사연 → [🎬 1분 미리보기] → 확인 → 미리보기 (주소 ?preview=<무작위 코드>만)
#   3) P1① 미리보기 → ← 이전 / 브라우저 뒤로 / 새로고침 / 직접 연 미리보기 뒤에도 입력 3개(받는이·보내는이·사연)+설정 복원
#        · 초안은 sessionStorage 에만 · [입력 지우고 새로 만들기]로만 비워짐
#   4) P1② 답장 링크에 발신인 이름 없음(?reply=<무작위 코드>) · 세션에서 이름 복원 · 다른 브라우저에서는 이름이 안 보이고 안내
#        · 옛 ?prefill= 주소는 이름을 채우지 않고 주소에서 정리
#   5) P1③ 환불·하자 문구 내부 통일 (단순 변심은 제한 · 하자는 받은 날부터 3개월 이내)
#   6) 상세 옵션 ↔ 간편 모드 전환 · 간편 모드에서 유료 주문 시 생일이 없으면 상세 옵션을 펼침 · 초안 비우기
import importlib.util, json, os, re, subprocess, sys, time, urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.environ.get('SHOTS', '/tmp/v119_shots')
PORT = int(os.environ.get('PORT', '8769'))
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


REPLY_PAYLOAD = {'v': 1, 'id': 'reply1', 'to': '박서준', 'call': '서준님', 'from': '하은', 'msg': '생일 정말 축하해요!',
                 'song': 'buddy', 'theme': 'ruby', 'birth': '07-03', 'd': '20270102'}


def route_mocks(ctx):
    def cards_route(route):
        req = route.request
        if req.method == 'GET' and 'c=REPLY001' in req.url:
            return route.fulfill(status=200, content_type='application/json',
                                 body=json.dumps({'payload': REPLY_PAYLOAD, 'photoUrl': None, 'tier': 'light'}))
        if req.method == 'POST':
            return route.fulfill(status=201, content_type='application/json',
                                 body=json.dumps({'id': 'Abcd1234', 'deleteToken': 'tok'}))
        return route.fulfill(status=200, content_type='application/json', body='{}')

    ctx.route('**/functions/v1/cards**', cards_route)
    ctx.route('**/functions/v1/order-intake**', lambda r: r.fulfill(status=200, content_type='application/json',
                                                                     body=json.dumps({'ok': True, 'status': 'pending', 'progress': 'received'})))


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


def sess(page, key):
    return page.evaluate("(k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } }", key)


def fill_quick(page, to='테스트', msg='첫째 줄이야\n둘째 줄이야\n셋째 줄이야'):
    page.fill('#in-to', to); page.wait_for_timeout(120)
    page.fill('#in-msg', msg); page.wait_for_timeout(120)


def run(browser):
    os.makedirs(OUT, exist_ok=True)

    # ═══════════ 1) 첫 진입 = 1분 간편 모드 (390×844) ═══════════
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}); route_mocks(ctx)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(BASE + '#create'); page.wait_for_timeout(500)
    ok(page.locator('.foot-ver').inner_text().strip() == '생일부르밍 v1.1.10', 'footer v1.1.9')
    ok('?v=47' in page.locator('body script[src^="app.js"]').get_attribute('src'), 'app.js?v=47')
    ok('?v=36' in page.locator('link[href^="style.css"]').get_attribute('href'), 'style.css?v=36')
    ok(page.evaluate("document.body.dataset.createUi") == 'simple', '첫 진입: 간편 모드(simple)')
    ok(page.locator('#quick-panel').is_visible(), '간편 모드: 핵심 패널 보임')
    ok(page.locator('#detail-options').is_hidden(), '간편 모드: 상세 옵션 접힘')
    ok(page.locator('#in-to').is_visible() and page.locator('#in-msg').is_visible(), '간편 모드: 이름·사연 입력 보임')
    ok(page.locator('#in-birth-month').is_hidden() and page.locator('#theme-row').is_hidden() and page.locator('#song-list').is_hidden() and page.locator('#in-photo').is_hidden(), '간편 모드: 생일·테마·노래·사진은 접힘')
    ok(page.locator('#btn-ui-simple').get_attribute('aria-pressed') == 'true' and page.locator('#btn-ui-detail').get_attribute('aria-pressed') == 'false', '전환 버튼 상태: 간편 모드')
    ok(page.locator('#btn-quick-preview').is_visible() and page.locator('#btn-open-detail').is_visible(), '간편 모드: 1분 미리보기·상세 옵션 펼치기 버튼 보임')
    ok(page.locator('#btn-clear-draft').is_visible(), '초안 비우기 버튼 보임')
    page.evaluate("document.querySelector('#quick-panel').scrollIntoView({block:'start'})"); page.wait_for_timeout(300)
    page.screenshot(path=OUT + '/390-simple-quick.png')
    audit(page, '390-simple')
    # 이름 없이 1분 미리보기 → 이름 칸 안내 (대화상자 열지 않음)
    page.click('#btn-quick-preview'); page.wait_for_timeout(300)
    ok(page.locator('#modal-demo-consent').is_hidden() and '이름을 먼저' in page.locator('#toast').inner_text(), '이름 없이 1분 미리보기 → 이름칸 안내')
    ok(page.locator('#err-to').is_visible(), '이름 오류 안내 표시')

    # ═══════════ 2) 이름 + 3줄 사연 → 1분 미리보기 ═══════════
    fill_quick(page)
    ok(page.locator('#msg-lines').inner_text().strip() == '3', '사연 3줄 카운터')
    page.screenshot(path=OUT + '/390-simple-filled.png')
    page.click('#btn-quick-preview'); page.wait_for_timeout(350)
    ok(page.locator('#modal-demo-consent').is_visible(), '1분 미리보기 → 내 기기 미리보기 확인 대화상자')
    what = page.locator('#demo-consent-what').inner_text()
    ok('테스트' in what and '사연' in what, '확인 대화상자: 미리 볼 내용(이름·사연): ' + what)
    page.click('#btn-demo-consent-go'); page.wait_for_selector('#view-receive:not([hidden])'); page.wait_for_timeout(500)
    url = page.url
    ok(re.search(r'[?&]preview=[a-z0-9]{8,12}$', url) is not None and '테스트' not in url and not re.search(r'[가-힣]', url), '미리보기 주소는 무작위 코드만: ' + url)
    ok(page.locator('#env-to').inner_text().strip() == '테스트야', '미리보기 봉투 이름(자동 호칭): ' + page.locator('#env-to').inner_text())
    ok(page.locator('#env-demo-chip').is_visible(), '미리보기 칩 표시')
    page.screenshot(path=OUT + '/390-simple-preview-envelope.png')
    draft = json.loads(sess(page, 'sb_draft_v1') or '{}')
    ok(draft.get('to') == '테스트' and draft.get('msg') == '첫째 줄이야\n둘째 줄이야\n셋째 줄이야', '초안이 sessionStorage(sb_draft_v1)에 저장됨')
    ls = page.evaluate("() => { try { return JSON.stringify(localStorage); } catch (e) { return ''; } }")
    ok('테스트' not in ls and '첫째 줄이야' not in ls, '초안은 localStorage 에 없음(세션 한정)')
    page.click('#btn-open'); page.wait_for_timeout(1500)
    ok(page.locator('#cel-title').inner_text().replace('\n', ' ') == '테스트야, 생일 축하해!', '축하 화면 제목: ' + page.locator('#cel-title').inner_text())
    ok(page.locator('#cel-msg').inner_text().strip() == '첫째 줄이야\n둘째 줄이야\n셋째 줄이야', '축하 화면 사연 3줄')

    # ═══════════ 3) P1① 미리보기 → 이전 복귀 시 입력 복원 ═══════════
    page.click('#cel-back'); page.wait_for_timeout(600)
    ok(page.locator('#view-create').is_visible() and page.locator('#view-receive').is_hidden(), '← 이전 → 만들기 화면 복귀(같은 문서)')
    ok(page.evaluate("document.body.dataset.tab") == 'create', '복귀 후 카드 만들기 탭 유지')
    ok('?preview=' not in page.url and page.url.endswith('#create'), '복귀 주소 정리: ' + page.url)
    ok(page.input_value('#in-to') == '테스트', '복귀 후 받는 사람 이름 유지')
    ok(page.input_value('#in-msg') == '첫째 줄이야\n둘째 줄이야\n셋째 줄이야', '복귀 후 사연 유지')
    ok(page.evaluate("document.body.dataset.createUi") == 'simple', '복귀 후 간편 모드 유지')

    # 상세 옵션을 펼쳐 보내는이·호칭·생일·테마·분위기까지 채우고 다시 미리보기 왕복
    page.click('#btn-open-detail'); page.wait_for_timeout(500)
    ok(page.locator('#detail-options').is_visible(), '상세 옵션 펼치기 버튼 → 상세 옵션 보임')
    ok(page.locator('#btn-open-detail').is_hidden(), '상세 모드에서는 펼치기 버튼 숨김')
    page.fill('#in-from', '수아'); page.wait_for_timeout(100)
    page.click('#call-chips [data-call="테스트님"]'); page.wait_for_timeout(100)
    page.select_option('#in-birth-month', '05'); page.select_option('#in-birth-day', '15'); page.wait_for_timeout(100)
    page.click('#theme-row [data-theme="cake"]'); page.wait_for_timeout(100)
    page.click('#mood-list [data-mood-pick="cafe"]'); page.wait_for_timeout(100)
    page.screenshot(path=OUT + '/390-detail.png')
    audit(page, '390-detail')
    page.click('#btn-quick-preview'); page.wait_for_timeout(350)
    page.click('#btn-demo-consent-go'); page.wait_for_selector('#view-receive:not([hidden])'); page.wait_for_timeout(450)
    prev_url2 = page.url
    ok(page.locator('#env-to').inner_text().strip() == '테스트님', '상세 옵션 반영: 봉투 이름 테스트님')
    ok(page.locator('#env-from').inner_text().strip() == '수아가 보낸 생일 선물', '상세 옵션 반영: 보내는 사람 수아')
    ok(page.locator('#env-days').is_visible() and '5월 15일' in page.locator('#env-days').inner_text(), '상세 옵션 반영: 생일 배지')
    page.click('#btn-open'); page.wait_for_timeout(1500)
    ok(page.locator('#cel-from').inner_text().strip() == '— 수아가', '축하 화면 보내는 사람 유지: ' + page.locator('#cel-from').inner_text())
    page.click('#cel-back'); page.wait_for_timeout(600)
    ok(page.input_value('#in-to') == '테스트' and page.input_value('#in-from') == '수아' and page.input_value('#in-msg') == '첫째 줄이야\n둘째 줄이야\n셋째 줄이야', '미리보기 왕복 후 이름·보내는이·사연 3개 모두 유지')
    ok(page.input_value('#in-birth-month') == '05' and page.input_value('#in-birth-day') == '15', '미리보기 왕복 후 생일 유지')
    ok(page.evaluate("document.querySelector('#theme-row .theme-opt.is-on').dataset.theme") == 'cake' and page.evaluate("document.querySelector('#mood-list .mood-row.is-on').dataset.mood") == 'cafe', '미리보기 왕복 후 테마·분위기 유지')
    ok('테스트님' in page.locator('#call-chips .call-chip.is-on').inner_text(), '미리보기 왕복 후 호칭 유지')

    # 브라우저 뒤로/앞으로 (popstate) 왕복
    page.go_forward(); page.wait_for_timeout(500)
    ok(page.locator('#view-receive').is_visible(), '앞으로가기 → 미리보기 복원')
    page.go_back(); page.wait_for_timeout(500)
    ok(page.locator('#view-create').is_visible() and page.input_value('#in-to') == '테스트' and page.input_value('#in-from') == '수아', '브라우저 뒤로가기 후에도 입력 유지')

    # 새로고침 후 복원 (초안)
    page.reload(); page.wait_for_timeout(600)
    ok(page.evaluate("document.body.dataset.tab") == 'create', '새로고침 후 만들기 탭 유지')
    ok(page.input_value('#in-to') == '테스트' and page.input_value('#in-from') == '수아' and page.input_value('#in-msg') == '첫째 줄이야\n둘째 줄이야\n셋째 줄이야', '새로고침 후 이름·보내는이·사연 복원')
    ok(page.input_value('#in-birth-month') == '05' and page.input_value('#in-birth-day') == '15', '새로고침 후 생일 복원')
    ok(page.evaluate("document.body.dataset.createUi") == 'detail' and page.locator('#detail-options').is_visible(), '새로고침 후 상세 옵션 모드 유지')

    # 직접 연 미리보기 주소 → ← 이전 (history.state 없는 경우) → 초안 복원
    page.goto(prev_url2); page.wait_for_selector('#view-receive:not([hidden])'); page.wait_for_timeout(400)
    ok(page.locator('#env-to').inner_text().strip() == '테스트님', '미리보기 주소 새로 열기: 내용 복원(세션)')
    page.click('#btn-open'); page.wait_for_timeout(1500)
    page.click('#cel-back'); page.wait_for_timeout(650)
    ok(page.locator('#view-create').is_visible() and page.input_value('#in-to') == '테스트' and page.input_value('#in-from') == '수아' and page.input_value('#in-msg').startswith('첫째 줄이야'), '직접 연 미리보기에서 ← 이전 → 초안 복원')
    ok(page.url.endswith('#create') and '?preview=' not in page.url, '직접 연 미리보기 ← 이전 주소: ' + page.url)

    # 봉투 화면의 「← 샘플 고르기로 돌아가기」도 초안 유지
    page.click('#btn-quick-preview'); page.wait_for_timeout(350); page.click('#btn-demo-consent-go'); page.wait_for_selector('#view-receive:not([hidden])'); page.wait_for_timeout(450)
    ok(page.locator('#env-back').is_visible(), '미리보기 봉투에 돌아가기 링크 표시')
    page.click('#env-back'); page.wait_for_timeout(600)
    ok(page.locator('#view-create').is_visible() and page.input_value('#in-to') == '테스트' and page.input_value('#in-from') == '수아', '봉투 돌아가기 → 입력 유지')

    # ═══════════ 6a) 간편 모드 ↔ 상세 옵션 전환 · 값 유지 ═══════════
    page.click('#btn-ui-simple'); page.wait_for_timeout(250)
    ok(page.locator('#detail-options').is_hidden() and page.evaluate("document.body.dataset.createUi") == 'simple', '간편 모드로 접기')
    ok(page.locator('#btn-open-detail').is_visible(), '간편 모드: 펼치기 버튼 다시 보임')
    page.click('#btn-ui-detail'); page.wait_for_timeout(400)
    ok(page.locator('#detail-options').is_visible() and page.input_value('#in-from') == '수아' and page.input_value('#in-birth-month') == '05', '상세 옵션 다시 펼침 — 값 유지')

    # ═══════════ 초안 비우기 (명시적 초기화) ═══════════
    page.click('#btn-ui-simple'); page.wait_for_timeout(200)
    page.once('dialog', lambda d: d.accept())
    page.click('#btn-clear-draft'); page.wait_for_timeout(450)
    ok(page.input_value('#in-to') == '' and page.input_value('#in-msg') == '' and page.input_value('#in-from') == '', '초안 비우기 → 입력 3개 비움')
    ok('지웠어요' in page.locator('#toast').inner_text(), '초안 비우기 토스트: ' + page.locator('#toast').inner_text())
    d2 = json.loads(sess(page, 'sb_draft_v1') or '{}')
    ok(d2.get('to') == '' and d2.get('msg') == '', '초안 비우기 → 저장된 초안도 빈 값')
    page.reload(); page.wait_for_timeout(500)
    ok(page.input_value('#in-to') == '' and page.input_value('#in-msg') == '' and page.evaluate("document.querySelector('#theme-row .theme-opt.is-on').dataset.theme") == 'ruby', '초안 비우기 뒤 새로고침해도 빈 상태 유지')

    # ═══════════ 6b) 간편 모드에서 유료 주문 → 생일 없으면 상세 옵션 펼침 ═══════════
    fill_quick(page, '민지', '생일 축하해!')
    page.click('#btn-open-upgrade'); page.wait_for_selector('#modal-upgrade:not([hidden])'); page.wait_for_timeout(250)
    page.click('#chk-pay-consent'); page.wait_for_timeout(150)
    page.click('#btn-order-memo'); page.wait_for_timeout(500)
    ok(page.locator('#modal-upgrade').is_hidden(), '생일 없이 유료 주문 → 모달 닫힘')
    ok(page.locator('#detail-options').is_visible(), '생일 없이 유료 주문 → 상세 옵션 자동 펼침')
    ok('생일' in page.locator('#toast').inner_text(), '생일 안내 토스트: ' + page.locator('#toast').inner_text())

    # ═══════════ 3b) P1③ 환불·하자 문구 (앱 내부 일관성) ═══════════
    idx = open(os.path.join(REPO, 'index.html'), encoding='utf-8').read()
    ok('단순 변심 환불 불가' not in idx and '3개월 안에' not in idx, 'index.html: 옛 환불·하자 표현 제거')
    ok(idx.count('단순 변심에 의한 청약철회·환불') >= 4 and idx.count('받은 날부터 3개월 이내') >= 5 and '하자는 받은 날부터 3개월 이내' in idx, 'index.html: 환불·하자 문구 통일 (FAQ·JSON-LD·결제 전 안내·약관·환불 안내)')
    faq = page.locator('#faq .faq-item').nth(3).text_content()
    ok('제작 시작(가사 확인 요청 시점)' in faq and '받은 날부터 3개월 이내' in faq and '청약철회·환불이 제한' in faq, 'FAQ 환불 답변 문구: ' + faq.replace('\n', ' ')[:110])
    js_ld = page.locator('script[type="application/ld+json"]').nth(1).inner_text()
    ok('제작 시작(가사 확인 요청 시점)' in js_ld and '받은 날부터 3개월 이내' in js_ld and '단순 변심에 의한 청약철회·환불이 제한' in js_ld, 'FAQ JSON-LD 문구 일치')
    page.click('[data-legal="refund"]'); page.wait_for_timeout(300)
    lr = page.locator('#legal-refund').inner_text()
    ok('가사 확인을 요청드리는 시점' in lr and '받은 날부터 3개월 이내' in lr and '단순 변심에 의한 청약철회·환불이 제한' in lr, '제공·환불 안내 문구')
    page.keyboard.press('Escape'); page.wait_for_timeout(200)
    page.click('#btn-open-upgrade'); page.wait_for_selector('#modal-upgrade:not([hidden])'); page.wait_for_timeout(200)
    pol = page.locator('#pay-policy').inner_text()
    ok('제작 시작(가사 확인 요청 시점)' in pol and '단순 변심에 의한 청약철회·환불 제한' in pol and '3개월 이내에 교환·환불' in pol, '결제 모달 주문 전 안내 문구')
    page.keyboard.press('Escape'); page.wait_for_timeout(200)
    ok(len(errs) == 0, '390 페이지 오류 0: ' + ' | '.join(errs[:3]))
    page.close(); ctx.close()

    # ═══════════ 4) P1② 답장 링크 — 주소에 발신인 이름 없음 ═══════════
    ctx2 = browser.new_context(viewport={'width': 390, 'height': 844}); route_mocks(ctx2)
    p = ctx2.new_page(); e2 = []
    p.on('pageerror', lambda e: e2.append(str(e)))
    p.goto(BASE + '?c=REPLY001'); p.wait_for_selector('#stage-envelope:not([hidden])', timeout=6000); p.wait_for_timeout(400)
    p.click('#btn-open'); p.wait_for_timeout(1500)
    ok(p.locator('#cel-cta-reply').is_visible() and '하은' in p.locator('#cel-cta-reply').inner_text(), '답장 버튼 문구에는 발신인 이름 표시(화면)')
    hrefs = {}
    for sel in ['#cel-cta-reply', '#btn-reply']:
        h = p.locator(sel).get_attribute('href') or ''
        hrefs[sel] = h
        ok(re.search(r'^\./\?reply=[a-z0-9]{8,12}&song=buddy&ref=card_reply001#create$', h) is not None, f'{sel} 답장 링크 형식(?reply=코드): ' + h)
        ok('하은' not in h and '%ED%95%98%EC%9D%80' not in h.upper() and 'prefill' not in h, f'{sel} 답장 링크에 발신인 이름 없음: ' + h)
    ok(hrefs['#cel-cta-reply'] == hrefs['#btn-reply'], '답장 링크 두 곳이 같은 코드 공유')
    p.click('#btn-blow'); p.wait_for_timeout(1200)
    if p.locator('#fortune-modal').is_visible():
        fh = p.locator('#btn-fortune-reply').get_attribute('href') or ''
        ok(re.search(r'^\./\?reply=[a-z0-9]{8,12}&song=buddy&ref=card_reply001#create$', fh) is not None and '하은' not in fh and '%ED%95%98%EC%9D%80' not in fh.upper(), '포춘 답장 링크에도 이름 없음: ' + fh)
        p.click('#btn-fortune-close'); p.wait_for_timeout(200)
    else:
        ok(False, '포춘 모달이 열려야 함')
    code = re.search(r'reply=([a-z0-9]+)', hrefs['#cel-cta-reply']).group(1)
    rk = sess(p, 'sb_reply_' + code)
    ok(rk is not None and json.loads(rk).get('from') == '하은', '답장 이름은 sessionStorage(sb_reply_<코드>)에만 저장')
    ls2 = p.evaluate("() => { try { return JSON.stringify(localStorage); } catch (e) { return ''; } }")
    ok('하은' not in ls2, 'localStorage 에는 답장 이름 없음')
    p.screenshot(path=OUT + '/390-reply-celebrate.png')
    p.click('#cel-cta-reply'); p.wait_for_timeout(800)
    ok(p.locator('#view-create').is_visible() and p.evaluate("document.body.dataset.tab") == 'create', '답장 링크 → 카드 만들기 화면')
    ok(p.input_value('#in-to') == '하은', '답장 링크 → 받는 사람 이름 미리 채움(세션에서 복원): ' + p.input_value('#in-to'))
    ok('하은' not in p.url and 'reply=' not in p.url and 'prefill' not in p.url and p.url.endswith('#create'), '답장 진입 뒤 주소에 이름·reply 코드 없음: ' + p.url)
    ok(p.evaluate("document.body.dataset.createUi") == 'simple', '답장으로 들어오면 간편 모드')
    # 이름을 고치고 새로고침해도 초안이 유지된다 (reply 코드로 덮어쓰지 않음)
    p.fill('#in-to', '서연'); p.wait_for_timeout(200)
    p.reload(); p.wait_for_timeout(600)
    ok(p.input_value('#in-to') == '서연', '답장 진입 후 수정한 이름이 새로고침해도 유지')
    p.close()
    # 다른 브라우저(빈 세션)에서 같은 답장 주소 → 이름 없음 + 안내
    ctx3 = browser.new_context(viewport={'width': 390, 'height': 844}); route_mocks(ctx3)
    p2 = ctx3.new_page(); e3 = []
    p2.on('pageerror', lambda e: e3.append(str(e)))
    p2.goto(BASE + '?reply=' + code + '&song=buddy#create'); p2.wait_for_timeout(800)
    ok(p2.locator('#view-create').is_visible() and p2.input_value('#in-to') == '', '다른 브라우저: 답장 이름은 비어 있음')
    ok('이 브라우저에서만' in p2.locator('#toast').inner_text(), '다른 브라우저: 답장 이름 안내 토스트: ' + p2.locator('#toast').inner_text())
    ok('하은' not in p2.locator('body').inner_text(), '다른 브라우저: 발신인 이름 안 보임')
    ok('reply=' not in p2.url, '다른 브라우저: 주소에서 reply 코드 정리: ' + p2.url)
    ok(len(e3) == 0, '다른 브라우저: 페이지 오류 0')
    p2.close(); ctx3.close()
    # 옛 ?prefill= 주소: 이름을 채우지 않고 주소에서 정리
    ctx4 = browser.new_context(viewport={'width': 390, 'height': 844}); route_mocks(ctx4)
    p3 = ctx4.new_page()
    p3.goto(BASE + '?song=buddy&prefill=%ED%95%98%EC%9D%80#create'); p3.wait_for_timeout(700)
    ok(p3.input_value('#in-to') == '', '옛 ?prefill= 링크: 이름을 채우지 않음')
    ok('prefill' not in p3.url and '하은' not in p3.url and '%ED%95%98%EC%9D%80' not in p3.url.upper(), '옛 ?prefill= 주소 정리: ' + p3.url)
    p3.close(); ctx4.close()
    ok(len(e2) == 0, '답장 흐름 페이지 오류 0: ' + ' | '.join(e2[:3]))
    ctx2.close()

    # ═══════════ 5) 펼친 화면 2열(875×970 · 1280×800) 에서도 간편 모드 정상 ═══════════
    for w, h in [(875, 970), (1280, 800)]:
        c = browser.new_context(viewport={'width': w, 'height': h}); route_mocks(c)
        pg = c.new_page(); e4 = []
        pg.on('pageerror', lambda e: e4.append(str(e)))
        pg.goto(BASE + '#create'); pg.wait_for_timeout(500)
        lay = pg.evaluate("""() => { const cs = getComputedStyle(document.querySelector('.create-grid')); return {d: cs.display, cols: cs.gridTemplateColumns, mainW: document.querySelector('.create-main').getBoundingClientRect().width}; }""")
        ok(lay['d'] == 'grid' and len(lay['cols'].split()) == 2 and lay['mainW'] >= 780, f'{w}: 간편 모드에서도 2열 레이아웃 유지')
        ok(pg.locator('#detail-options').is_hidden() and pg.locator('#quick-panel').is_visible(), f'{w}: 간편 모드(상세 옵션 접힘)')
        pg.evaluate("document.querySelector('#quick-panel').scrollIntoView({block:'start'})"); pg.wait_for_timeout(350)
        audit(pg, f'{w}-simple')
        pg.screenshot(path=OUT + f'/{w}-simple.png')
        pg.click('#btn-ui-detail'); pg.wait_for_timeout(450)
        ok(pg.locator('#detail-options').is_visible(), f'{w}: 상세 옵션 펼침')
        audit(pg, f'{w}-detail')
        ok(len(e4) == 0, f'{w}: 페이지 오류 0: ' + ' | '.join(e4[:2]))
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
