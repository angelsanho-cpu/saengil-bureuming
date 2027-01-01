// 생일부르밍 v1.1.2 E2E — 300점 검수 P0 패치
//   ① 첫 화면 무료(범용곡)/유료(이름·사연 맞춤) 병기  ② 헤더·선택지·요약의 티어+가격 일치(시작 티어 = 라이트 2,900원)
//   ③ 받는 화면 답장·나도 만들기 CTA + 카드 만료일 표시  ·  결제 전 이름/생일/카드 게이트  ·  결제 모달 포커스 트랩
//   ·  개인정보 처리방침 v1.1.2(주문 접수 항목·시행일)  ·  MP3 다운로드 프리미엄 전용
// 사용법: (저장소 루트에서) python3 -m http.server 8765 &  →  node tests/e2e/v112_e2e.js
// 서버(cards · order-intake · storage · 스마트스토어)는 page.route 모의 응답 — 운영 DB 무접촉.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8765/';
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; } else { fail++; console.log('FAIL', m); } }
const SONG_URL = (tok) => 'https://mxeximgvzodeconahsyr.supabase.co/storage/v1/object/sign/card-songs/card1234.mp3?token=' + (tok || 'ok');

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('sb_create_ui', 'detail'); } catch (e) {} }); // v1.1.9: 기존 흐름은 상세 옵션 모드로 검증
  const cards = {}; const intake = [];
  const mk = (o) => Object.assign({ v: 1, id: 'card01', to: '박서준', call: '서준님', from: '하은', msg: '올해도 고맙습니다', song: 'buddy', theme: 'cake', birth: '07-03', d: '20261224' }, o || {});
  const fixtures = {
    PREMIUM1: { payload: mk(), songUrl: SONG_URL('ok'), tier: 'premium', expiresAt: '2027-03-26T02:00:00.000Z' },
    LIGHT001: { payload: mk({ id: 'light001' }), songUrl: SONG_URL('ok'), tier: 'light', expiresAt: '2027-03-26T02:00:00.000Z' },
    STANDAR1: { payload: mk({ id: 'standar1' }), songUrl: SONG_URL('ok'), tier: 'standard', expiresAt: '2027-03-26T02:00:00.000Z' },
    NOTIER01: { payload: mk({ id: 'notier01' }), songUrl: SONG_URL('ok'), expiresAt: '2027-03-26T02:00:00.000Z' },
    NOFROM01: { payload: mk({ id: 'nofrom01', from: '' }), songUrl: null, tier: null, expiresAt: null },
    FOREVER1: { payload: mk({ id: 'forever1' }), songUrl: SONG_URL('ok'), tier: 'premium', expiresAt: '2099-12-31T00:00:00.000Z' },
    NOEXPIRE: { payload: mk({ id: 'noexpire' }), songUrl: null, photoUrl: null, tier: null }
  };
  await ctx.route('**/functions/v1/cards**', async (route) => {
    const req = route.request(); const url = new URL(req.url()); const m = req.method();
    if (m === 'POST') {
      const id = 'C' + Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 7).padEnd(7, 'x');
      cards[id] = JSON.parse(req.postData() || '{}').payload;
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id, deleteToken: 'tok' }) });
    }
    if (m === 'PATCH') {
      const c = url.searchParams.get('c');
      if (!cards[c]) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not_found"}' });
      cards[c] = JSON.parse(req.postData() || '{}').payload;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: c, updated: true }) });
    }
    if (m === 'DELETE') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"deleted":true}' });
    const c = url.searchParams.get('c');
    if (fixtures[c]) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtures[c]) });
    if (cards[c]) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ payload: cards[c], photoUrl: null, songUrl: null }) });
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not_found"}' });
  });
  await ctx.route('**/functions/v1/order-intake**', async (route) => {
    const req = route.request();
    if (req.method() === 'POST') {
      const b = JSON.parse(req.postData() || '{}'); intake.push(b);
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ ok: true, orderCode: b.code, status: 'pending', progress: 'received' }) });
    }
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false,"error":"not_found"}' });
  });
  const mp3 = fs.readFileSync(path.join(__dirname, '../../audio/samples/sample-buddy.mp3'));
  await ctx.route('**/storage/v1/object/sign/card-songs/**', (route) => route.fulfill({ status: 200, contentType: 'audio/mpeg', headers: { 'Accept-Ranges': 'bytes', 'Content-Length': String(mp3.length) }, body: mp3 }));
  await ctx.route('https://smartstore.naver.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<html>store</html>' }));

  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|status of 403/.test(m.text())) errs.push(m.text()); });

  // ── 0) 버전 · 캐시 버스팅 ──
  const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
  ok(/생일부르밍 v1\.1\.5/.test(html), 'footer static v1.1.5');
  ok(/app\.js\?v=42/.test(html), 'app.js cache-bust v42');
  ok(/style\.css\?v=31/.test(html), 'style.css cache-bust v31');
  await page.goto(BASE);
  await page.waitForTimeout(500);
  ok((await page.locator('.foot-ver').innerText()).trim() === '생일부르밍 v1.1.5', 'footer v1.1.5');

  // ── 1) P0① 첫 화면 — 무료(범용곡)/유료(이름·사연 맞춤) 병기 (v1.1.4: 반복 안내 박스 hero-seam을 빼고 비교 카드 한 곳으로 정리) ──
  ok(await page.locator('#hero-seam').count() === 0, 'v1.1.4: duplicate hero seam box removed');
  const hsFree = await page.locator('.hero-split .hs-free').innerText();
  const hsPaid = await page.locator('.hero-split .hs-paid').innerText();
  ok(/이름 없는 범용곡/.test(hsFree) && /카드 화면/.test(hsFree), 'hero split free line: ' + hsFree);
  ok(/라이트 2,900원~/.test(hsPaid), 'hero split paid line names tier: ' + hsPaid);
  const hsPos = await page.evaluate(() => {
    const s = document.querySelector('.hero-split').getBoundingClientRect();
    return { bottom: Math.round(s.bottom), h: innerHeight };
  });
  ok(hsPos.bottom <= hsPos.h, 'hero split above the fold (390x844): ' + JSON.stringify(hsPos));

  // ── 2) P0② 헤더·선택지·요약의 티어+가격 같은 구조 ──
  const pill = (await page.locator('#btn-open-upgrade').innerText()).replace(/\s+/g, ' ').trim();
  ok(/라이트 2,900원~/.test(pill), 'header pill names the 2,900 tier: ' + pill);
  await page.click('#btn-open-upgrade');
  await page.waitForSelector('#modal-upgrade:not([hidden])');
  ok((await page.locator('#up-modal-title').innerText()).replace(/\s+/g, ' ').includes('라이트 2,900원'), 'modal opens at light 2,900: ' + await page.locator('#up-modal-title').innerText());
  ok(await page.locator('.pay-tier-tab.is-on').getAttribute('data-tier') === 'light', 'default selected tab = light');
  const tabTxt = (await page.locator('.pay-tier-tab').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim());
  ok(/라이트 2,900원/.test(tabTxt[0]) && /스탠다드.*4,900원/.test(tabTxt[1]) && /프리미엄 9,900원/.test(tabTxt[2]), 'tabs show tier+price: ' + JSON.stringify(tabTxt));
  ok((await page.locator('#pay-total-amount').innerText()).trim() === '2,900원', 'total = 2,900 at open');
  ok((await page.locator('#pay-total-detail').innerText()).includes('라이트 2,900원'), 'summary names light 2,900');
  ok((await page.locator('#pay-tier-hint').innerText()).includes('라이트 2,900원부터 선택 가능 · 추천: 사연 3줄 + 2안 비교 (스탠다드 4,900원)'), 'tier hint kept');
  await page.click('.pay-tier-tab[data-tier="standard"]');
  const stTitle = (await page.locator('#up-modal-title').innerText()).replace(/\s+/g, ' ');
  ok(stTitle.includes('스탠다드 4,900원') && stTitle.includes('추천'), 'standard title + 추천 badge: ' + stTitle);
  ok((await page.locator('#pay-total-amount').innerText()).trim() === '4,900원', 'standard total 4,900');
  ok((await page.locator('#pay-total-detail').innerText()).includes('스탠다드 4,900원'), 'summary names standard 4,900');
  await page.click('#chk-extra-year');
  ok((await page.locator('#pay-total-amount').innerText()).trim() === '7,800원', 'standard + 1y = 7,800');
  await page.click('.pay-tier-tab[data-tier="light"]');
  ok((await page.locator('#pay-total-amount').innerText()).trim() === '5,800원', 'light + 1y = 5,800');
  await page.click('#chk-extra-year');
  await page.click('.pay-tier-tab[data-tier="premium"]');
  ok((await page.locator('#pay-total-amount').innerText()).trim() === '9,900원' && (await page.locator('#pay-total-detail').innerText()).includes('영구 보관'), 'premium total 9,900 / 영구 보관');
  await page.click('#modal-upgrade .modal-close');
  ok(await page.locator('#modal-upgrade').isHidden(), 'modal closed');
  // 티어 고르기 버튼은 그 티어로 연다
  await page.click('[data-tab="compare"]').catch(() => {});
  await page.waitForTimeout(200);
  await page.click('#tier-pick-list .tier-pick[data-tier="standard"]');
  await page.waitForSelector('#modal-upgrade:not([hidden])');
  ok(await page.locator('.pay-tier-tab.is-on').getAttribute('data-tier') === 'standard', 'tier-pick standard opens standard');
  await page.click('#modal-upgrade .modal-close');
  await page.click('#tier-pick-list .tier-pick[data-tier="light"]');
  await page.waitForSelector('#modal-upgrade:not([hidden])');
  ok(await page.locator('.pay-tier-tab.is-on').getAttribute('data-tier') === 'light', 'tier-pick light opens light');
  await page.click('#modal-upgrade .modal-close');

  // ── 3) P0③ 받는 화면 — 답장·나도 만들기 CTA + 카드 만료일 ──
  const recv = async (c, opts) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(String(e)));
    if (!opts || !opts.noOpen) {
      await p.goto(BASE + '?c=' + c);
      await p.waitForSelector('#stage-envelope:not([hidden])', { timeout: 6000 });
      await p.waitForTimeout(400);
      await p.click('#btn-open');
      await p.waitForTimeout(1200);
    }
    return p;
  };
  {
    const p = await recv('PREMIUM1');
    ok(await p.locator('#cel-cta').isVisible(), 'receive CTA block visible');
    const reply = p.locator('#cel-cta-reply');
    ok(await reply.isVisible(), 'CTA reply visible when sender exists');
    ok((await reply.innerText()).includes('하은'), 'CTA reply names sender: ' + await reply.innerText());
    ok(/[?&]reply=[a-z0-9]{8,12}/.test(await reply.getAttribute('href')) && !/prefill|%ED%95%98%EC%9D%80/.test(await reply.getAttribute('href')) && /#create$/.test(await reply.getAttribute('href')), 'CTA reply href(?reply=코드, 이름 없음): ' + await reply.getAttribute('href'));
    ok(/song=buddy/.test(await p.locator('#cel-cta-make').getAttribute('href')) && /#create$/.test(await p.locator('#cel-cta-make').getAttribute('href')), 'CTA make href: ' + await p.locator('#cel-cta-make').getAttribute('href'));
    const exp = p.locator('#cel-expiry');
    ok(await exp.isVisible(), 'expiry line visible');
    ok((await exp.innerText()).includes('2027년 3월 26일') && (await exp.innerText()).includes('보관'), 'expiry date KST: ' + await exp.innerText());
    ok(await p.locator('#btn-reply').isVisible() && await p.locator('#btn-viral').isVisible(), 'sticky bar CTA still there');
    ok(await p.locator('#link-song-dl').isVisible(), 'premium: mp3 link visible');
    ok((await p.locator('#link-song-dl').getAttribute('download')) === '박서준에게_생일부르밍.mp3', 'premium mp3 filename');
    // CTA 클릭 → 만들기 탭(받는 사람 이름 미리 채움)
    await p.click('#cel-cta-reply');
    await p.waitForTimeout(700);
    ok(/song=buddy/.test(p.url()) && !/prefill|%ED%95%98%EC%9D%80/.test(p.url()) && /#create$/.test(p.url()), 'CTA reply navigates to create(주소에 이름 없음): ' + p.url());
    ok((await p.inputValue('#in-to')) === '하은', 'reply prefills sender name: ' + await p.inputValue('#in-to'));
    await p.close();
  }
  {
    const p = await recv('NOFROM01');
    ok(await p.locator('#cel-cta-reply').isHidden(), 'no sender → CTA reply hidden');
    ok(await p.locator('#cel-cta-make').isVisible(), 'no sender → CTA make visible');
    ok(await p.locator('#cel-expiry').isHidden(), 'no expiresAt → expiry hidden');
    ok(await p.locator('#link-song-dl').isHidden(), 'no song → no mp3 link');
    await p.close();
  }
  for (const c of ['LIGHT001', 'STANDAR1', 'NOTIER01']) {
    const p = await recv(c);
    ok(await p.locator('#link-song-dl').isHidden(), c + ': mp3 download link hidden (premium only)');
    ok(await p.locator('#cel-expiry').isVisible(), c + ': expiry still shown');
    await p.close();
  }
  {
    const p = await recv('FOREVER1');
    ok((await p.locator('#cel-expiry').innerText()).includes('영구 보관'), 'far-future expiry → 영구 보관: ' + await p.locator('#cel-expiry').innerText());
    await p.close();
  }

  // ── 4) P1-3 결제 전 게이트 — 이름·생일·카드 없이 스마트스토어로 나가지 않는다 ──
  {
    const g = await ctx.newPage();
    g.on('pageerror', (e) => errs.push(String(e)));
    await g.goto(BASE + '#create');
    await g.waitForTimeout(400);
    // (a) 이름 없음
    await g.click('#btn-open-upgrade');
    await g.waitForSelector('#modal-upgrade:not([hidden])');
    let pop = 0; g.on('popup', () => { pop++; });
    await g.click('#btn-smartstore');
    await g.waitForTimeout(400);
    ok(pop === 0, 'gate: empty name blocks smartstore popup');
    ok(await g.locator('#modal-upgrade').isHidden(), 'gate: empty name closes modal');
    ok(await g.locator('#tab-create').isVisible(), 'gate: switches to create tab');
    ok(await g.evaluate(() => document.activeElement && document.activeElement.id) === 'in-to', 'gate: focus on name input');
    ok(/이름을 먼저 적어/.test(await g.locator('#toast').innerText()), 'gate: name toast: ' + await g.locator('#toast').innerText());
    // (b) 이름만 있고 생일 없음 — 모달을 열고 생일 칸으로 안내
    await g.fill('#in-to', '김서준');
    await g.click('#btn-open-upgrade');
    await g.waitForSelector('#modal-upgrade:not([hidden])');
    await g.click('#btn-smartstore');
    await g.waitForTimeout(400);
    ok(pop === 0 && await g.locator('#modal-upgrade').isHidden(), 'gate: missing birth blocks smartstore');
    // (c) 이름·생일 있고 카드 없음 → 카드·주문 메모를 그 자리에서 만들고 첫 클릭은 이동을 막는다
    await g.selectOption('#in-birth-month', '05');
    await g.selectOption('#in-birth-day', '15');
    await g.click('#btn-open-upgrade');
    await g.waitForSelector('#modal-upgrade:not([hidden])');
    await g.click('#chk-pay-consent'); // v1.1.4: 결제 전 확인(필수)
    await g.click('#btn-smartstore');
    await g.waitForTimeout(1500);
    ok(pop === 0, 'gate: no card blocks first smartstore click');
    const cid = Object.keys(cards).pop();
    ok(!!cid && cards[cid].to === '김서준', 'gate: card auto-created: ' + cid);
    const memo = await g.evaluate(() => navigator.clipboard.readText());
    ok(new RegExp('\\?c=' + cid).test(memo) && /주문코드: SB-/.test(memo) && /티어: 라이트/.test(memo), 'gate: order memo ready: ' + memo.split('\n').slice(0, 4).join(' / '));
    ok(/준비했어요/.test(await g.locator('#toast').innerText()), 'gate: ready toast: ' + await g.locator('#toast').innerText());
    ok(await g.locator('#modal-upgrade').isVisible(), 'gate: modal stays open for second click');
    ok(await g.locator('#order-track').isVisible(), 'gate: tracker visible after auto-create');
    const post = intake[intake.length - 1];
    ok(!!post && post.tier === 'light' && post.amount === 2900 && post.shortId === cid, 'gate: intake sent: ' + JSON.stringify(post && [post.tier, post.amount, post.shortId]));
    // 두 번째 클릭은 스마트스토어로 이동
    const popP = g.waitForEvent('popup', { timeout: 4000 }).catch(() => null);
    await g.click('#btn-smartstore');
    const pp = await popP; if (pp) await pp.close();
    ok(!!pp, 'gate: second click opens smartstore');
    await g.close();
  }

  // ── 5) P1-5 결제 모달 포커스 트랩 · 배경 inert · 닫으면 포커스 복원 ──
  {
    await page.goto(BASE);
    await page.waitForTimeout(400);
    await page.focus('#btn-open-upgrade');
    await page.click('#btn-open-upgrade');
    await page.waitForSelector('#modal-upgrade:not([hidden])');
    const inModal = () => page.evaluate(() => !!(document.activeElement && document.activeElement.closest('#modal-upgrade')));
    ok(await inModal(), 'focus moved into modal on open');
    let stuck = true;
    for (let i = 0; i < 10; i++) { await page.keyboard.press('Tab'); if (!(await inModal())) { stuck = false; break; } }
    ok(stuck, 'Tab stays inside modal');
    await page.keyboard.press('Shift+Tab');
    ok(await inModal(), 'Shift+Tab stays inside modal');
    ok(await page.evaluate(() => document.getElementById('view-create').hasAttribute('inert')), 'background inert while modal open');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    ok(await page.locator('#modal-upgrade').isHidden(), 'Escape closes modal');
    ok(await page.evaluate(() => !document.getElementById('view-create').hasAttribute('inert')), 'inert removed after close');
    ok(await page.evaluate(() => document.activeElement && document.activeElement.id) === 'btn-open-upgrade', 'focus restored to trigger: ' + await page.evaluate(() => document.activeElement && document.activeElement.id));
  }
  // 법적 고지 모달도 같은 트랩
  {
    await page.click('.foot-legal-btn[data-legal="privacy"]');
    await page.waitForSelector('#modal-legal:not([hidden])');
    const inLegal = () => page.evaluate(() => !!(document.activeElement && document.activeElement.closest('#modal-legal')));
    ok(await inLegal(), 'legal modal: focus inside on open');
    let stuck = true;
    for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); if (!(await inLegal())) { stuck = false; break; } }
    ok(stuck, 'legal modal: Tab stays inside');
    // ── 6) P1-4 개인정보 처리방침 v1.1.2 — 주문 접수 항목·시행일 ──
    const pv = (await page.locator('#legal-privacy').innerText()).replace(/\s+/g, ' ');
    ok(/주문 접수 정보/.test(pv) && /받을 이메일/.test(pv) && /유입 경로/.test(pv) && /주문코드/.test(pv) && /카드 링크/.test(pv), 'privacy: order intake fields listed');
    ok(/주문 메모를 복사하거나 결제하기를 누를 때 자동으로 전송/.test(pv), 'privacy: auto-send timing');
    ok(/주문 접수 정보[^.]*5년/.test(pv), 'privacy: intake retention 5y');
    ok(/시행일: 2026년 12월 27일/.test(pv), 'privacy: effective date 2026-12-27');
    ok(!/주문자 정보\(구매자명·연락처·주문번호·배송메모\)만 이용합니다/.test(pv), 'privacy: no outdated "only smartstore info" line');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    ok(await page.locator('#modal-legal').isHidden(), 'legal modal closes on Escape');
    ok(await page.evaluate(() => document.activeElement && document.activeElement.dataset && document.activeElement.dataset.legal) === 'privacy', 'legal: focus restored to trigger');
  }

  // ── 7) 문구: 템플릿 토스트 오타 "널어" → "넣어" ──
  {
    await page.goto(BASE + '#create');
    await page.waitForTimeout(400);
    await page.click('#tmpl-row [data-tmpl="warm"]');
    await page.waitForTimeout(200);
    const t = await page.locator('#toast').innerText();
    ok(/호칭을 넣어/.test(t) && !/널어/.test(t), 'toast typo fixed: ' + t);
  }

  // ── 8) 레이아웃 · 콘솔 ──
  await page.goto(BASE);
  await page.waitForTimeout(400);
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  ok(sw <= 390, 'no horizontal scroll on landing: ' + sw);
  const pillBox = await page.evaluate(() => { const a = document.querySelector('.brand').getBoundingClientRect(), b = document.getElementById('btn-open-upgrade').getBoundingClientRect(); return { brandRight: a.right, pillLeft: b.left, pillRight: b.right }; });
  ok(pillBox.pillLeft >= pillBox.brandRight - 0.5 && pillBox.pillRight <= 390, 'header brand/pill fit 390: ' + JSON.stringify(pillBox));
  const topShot = await page.evaluate(() => { const s = document.querySelector('.hero-split').getBoundingClientRect(); return s.top > 0 && s.bottom < innerHeight; });
  ok(topShot, 'hero split visible without scroll');
  console.log('errors:', errs);
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  console.log(pass + '/' + (pass + fail) + ' PASS');
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
