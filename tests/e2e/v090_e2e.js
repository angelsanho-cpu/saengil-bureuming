const { chromium } = require('playwright');
// 사용법: (저장소 루트에서) python3 -m http.server 8765 &  →  node tests/e2e/v090_e2e.js [스크린샷 폴더]
// 짧은 링크 서버(cards 함수)는 page.route로 가짜 응답을 줘서 운영 DB를 건드리지 않는다.
const BASE = process.env.BASE || 'http://localhost:8765/';
const SHOT = process.argv[2] || require('os').tmpdir();
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; } else { fail++; console.log('FAIL', m); } }
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('sb_create_ui', 'detail'); } catch (e) {} }); // v1.1.9: 기존 흐름은 상세 옵션 모드로 검증
  const store = {};
  let delay = 0, failCreate = false;
  await ctx.route('**/functions/v1/cards**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'POST') {
      if (delay) await new Promise(r => setTimeout(r, delay));
      if (failCreate) return route.fulfill({ status: 500, body: '{}' });
      const body = JSON.parse(req.postData());
      const id = Math.random().toString(36).slice(2, 10).padEnd(8, 'x').replace(/[^A-Za-z0-9]/g, 'a');
      store[id] = body.payload;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id, deleteToken: 'tok' }) });
    }
    if (req.method() === 'DELETE') return route.fulfill({ status: 200, body: '{}' });
    const c = url.searchParams.get('c');
    if (req.method() === 'PATCH') { // v1.1.1: 수정은 같은 id 내용만 바꾼다
      if (delay) await new Promise(r => setTimeout(r, delay));
      if (failCreate || !store[c]) return route.fulfill({ status: failCreate ? 500 : 404, body: '{}' });
      store[c] = JSON.parse(req.postData()).payload;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: c, updated: true }) });
    }
    if (delay) await new Promise(r => setTimeout(r, delay));
    if (store[c]) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ payload: store[c] }) });
    return route.fulfill({ status: 404, body: '{}' });
  });
  // v1.1.0: 주문 접수 Edge Function 모의 응답 — 운영 DB 를 건드리지 않는다
  const orderRows = {};
  await ctx.route('**/functions/v1/order-intake**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      orderRows[body.code] = Object.assign({}, orderRows[body.code] || {}, body, { status: 'pending', progress: (orderRows[body.code] && orderRows[body.code].progress) || 'received' });
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ ok: true, orderCode: body.code, status: 'pending', progress: 'received' }) });
    }
    const code = url.searchParams.get('code'), card = url.searchParams.get('card');
    const o = orderRows[code];
    if (o && o.cardId === card) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, orderCode: code, status: o.status, progress: o.progress, tier: o.tier, amount: o.amount }) });
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'not_found' }) });
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push(m.text()); });

  await page.goto(BASE);
  ok(await page.locator('#song-list .song-opt.is-on').getAttribute('data-song') === 'universal', 'default song universal (html)');
  // create tab
  await page.click('#tabbtn-create');
  ok(await page.locator('#song-list .song-opt.is-on').getAttribute('data-song') === 'universal', 'default song universal (state)');
  await page.fill('#in-to', '김영희');
  await page.fill('#in-from', '수아');
  await page.fill('#in-msg', '첫 줄이야\n둘째 줄');
  const brandH = await page.locator('.brand-name').evaluate(e => e.getBoundingClientRect().height);
  ok(brandH < 30, 'brand one line ' + brandH);
  // pay modal before card: memo copy should auto-create
  delay = 1500;
  await page.click('#btn-open-upgrade');
  await page.waitForSelector('#modal-upgrade:not([hidden])');
  await page.waitForTimeout(500);
  const stickyVisible = await page.locator('#btn-smartstore').evaluate(e => { const r = e.getBoundingClientRect(); return r.bottom <= innerHeight + 0.5 && r.top >= 0; });
  ok(stickyVisible, 'pay button visible without scroll');
  ok((await page.getAttribute('#btn-smartstore', 'href')).includes('/products/13965916398'), 'product url');
  const polText = await page.locator('#pay-policy').innerText();
  ok(!/24시간/.test(polText), 'policy dedupe');
  await page.screenshot({ path: SHOT + '/pay-modal.png' });
  // v0.9.1: 주문창 가격 안내 한 줄
  ok((await page.locator('#pay-tier-hint').innerText()).includes('라이트 2,900원부터 선택 가능 · 추천: 사연 3줄 + 2안 비교 (스탠다드 4,900원)'), 'v091 tier hint');
  // v0.9.1: 생일 없이 주문 메모 복사 → 모달 닫고 생일 칸 안내 (v1.1.6: 필수 확인 체크 후에만 버튼이 열린다)
  await page.click('#chk-pay-consent');
  await page.click('#btn-order-memo');
  await page.waitForTimeout(300);
  ok(await page.locator('#modal-upgrade').isHidden(), 'v091 no birth closes modal');
  ok(await page.locator('#hint-birth.is-error').count() === 1, 'v091 birth error hint');
  ok(await page.evaluate(() => document.activeElement && document.activeElement.id) === 'in-birth-month', 'v091 focus birth month');
  // 결제하기 버튼도 생일 없으면 막힘
  await page.click('#btn-open-upgrade');
  await page.waitForSelector('#modal-upgrade:not([hidden])');
  const pagesBefore = ctx.pages().length;
  await page.click('#btn-smartstore');
  await page.waitForTimeout(400);
  ok(ctx.pages().length === pagesBefore && await page.locator('#modal-upgrade').isHidden(), 'v091 smartstore blocked without birth');
  await page.selectOption('#in-birth-month', '05');
  await page.selectOption('#in-birth-day', '15');
  ok(!(await page.locator('#hint-birth').getAttribute('class')).includes('is-error'), 'v091 birth error cleared');
  await page.click('#btn-open-upgrade');
  await page.waitForSelector('#modal-upgrade:not([hidden])');
  await page.click('#chk-pay-consent'); // v1.1.6: 모달을 다시 열면 확인 체크 초기화
  await page.click('#btn-order-memo');
  await page.waitForTimeout(300);
  ok((await page.locator('#btn-order-memo').innerText()).includes('만드는 중'), 'memo waits for short link');
  await page.waitForTimeout(2000);
  const memo = await page.evaluate(() => navigator.clipboard.readText());
  console.log('--- memo ---\n' + memo + '\n---', memo.length);
  ok(/카드: http:\/\/localhost:8765\/\?c=[A-Za-z0-9]{8}/.test(memo), 'memo short url');
  ok(!/짧은 링크 ID|카드ID/.test(memo), 'memo single identifier');
  await page.click('#modal-upgrade .modal-close');
  // share panel copy after short link
  ok(await page.locator('#btn-copy').isEnabled(), 'copy enabled after short link');
  ok((await page.inputValue('#link-out')).includes('?c='), 'short link shown');
  const recent = await page.evaluate(() => localStorage.getItem('sb_recent_card'));
  ok(recent && recent.includes('?c='), 'recent card saved');
  // edit → check lock during pending
  await page.fill('#in-msg', '첫 줄이야\n둘째 줄\n셋째');
  await page.click('#btn-primary');
  await page.waitForTimeout(200);
  ok(await page.locator('#btn-copy').isDisabled(), 'copy locked while pending');
  ok((await page.locator('#btn-copy').innerText()).includes('만드는 중'), 'copy label busy');
  await page.waitForTimeout(1800);
  ok(await page.locator('#btn-copy').isEnabled(), 'copy unlocked');
  const shortLink = await page.inputValue('#link-out');
  // failure fallback
  failCreate = true; delay = 0;
  await page.fill('#in-msg', '실패 테스트');
  await page.click('#btn-primary');
  await page.waitForTimeout(600);
  ok((await page.locator('#link-guard').innerText()).includes('만들지 못했'), 'fallback guard text');
  ok((await page.inputValue('#link-out')).includes('?card='), 'long link fallback');
  failCreate = false;
  // v0.9.1: 짧은 링크가 느리면(6초) 4초 뒤 잠금을 풀고 긴 링크로 바로 보내게 안내 (새 페이지 = 새 카드)
  delay = 6000;
  {
    const p3 = await ctx.newPage();
    await p3.goto(BASE + '?tab=create');
    await p3.click('#tabbtn-create').catch(() => {});
    await p3.fill('#in-to', '느린서버');
    await p3.click('#btn-primary');
    await p3.waitForTimeout(1000);
    ok(!(await p3.locator('#btn-copy').isEnabled()), 'v091 copy locked at 1s');
    await p3.waitForTimeout(3600);
    ok(await p3.locator('#btn-copy').isEnabled(), 'v091 copy unlocked after 4s');
    ok((await p3.locator('#link-guard').innerText()).includes('긴 링크로 바로'), 'v091 slow guard text');
    ok((await p3.inputValue('#link-out')).includes('?card='), 'v091 long link usable');
    await p3.waitForTimeout(2600);
    ok((await p3.inputValue('#link-out')).includes('?c='), 'v091 late short link replaces');
    await p3.close();
  }
  delay = 0;
  // reload → recent card
  await page.reload();
  ok(await page.locator('#recent-card').isVisible(), 'recent card shown after reload');
  console.log('recent:', await page.locator('#recent-card-who').innerText());
  await page.screenshot({ path: SHOT + '/home-recent.png' });

  // receive via short link (slow → skeleton)
  delay = 1200;
  const p2 = await ctx.newPage();
  p2.on('pageerror', e => errs.push(String(e)));
  await p2.goto(shortLink);
  await p2.waitForTimeout(300);
  ok(await p2.locator('#card-loading').isVisible(), 'loading skeleton');
  await p2.screenshot({ path: SHOT + '/loading.png' });
  await p2.waitForSelector('#stage-envelope:not([hidden])', { timeout: 5000 });
  await p2.waitForTimeout(1500);
  ok(await p2.locator('#card-loading').isHidden(), 'skeleton gone');
  ok(await p2.locator('#env-back').isHidden(), 'env back hidden');
  ok(await p2.locator('#story-row-env').isHidden(), 'story row hidden on envelope');
  await p2.click('#btn-open');
  await p2.waitForTimeout(1200);
  const title = await p2.locator('#cel-title').innerText();
  ok(title.startsWith('영희야'), 'surname shortened ' + title);
  const cur = await p2.locator('#lyric-cur').innerText();
  console.log('lyric cur:', cur);
  ok(!/지민/.test(cur), 'sample name masked');
  ok(await p2.locator('#btn-reply').isVisible() && await p2.locator('#btn-viral').isVisible(), 'reply + make buttons');
  console.log('reply:', await p2.locator('#btn-reply').innerText(), '| viral:', await p2.locator('#btn-viral').innerText());
  const msgTxt = await p2.locator('#cel-msg').innerText();
  ok(msgTxt.includes('\n'), 'msg newline kept: ' + JSON.stringify(msgTxt));
  // silent badge vs back chip overlap
  const ov = await p2.evaluate(() => { const a = document.getElementById('cel-back').getBoundingClientRect(); const b = document.getElementById('silent-badge').getBoundingClientRect(); return !(a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left); });
  ok(!ov, 'silent badge does not overlap back chip');
  await p2.screenshot({ path: SHOT + '/celebrate.png' });
  // v0.9.1: 「전체 가사 보기」 버튼은 하나만 (가사 창은 버튼 역할 없음)
  ok(await p2.getByRole('button', { name: '전체 가사 보기' }).count() === 1, 'v091 single lyrics button');
  await p2.click('#lyric-toggle');
  const full = await p2.locator('#lyric-full').innerText();
  ok(full.includes('무료 생일 노래 가사') && !full.includes('지민'), 'v092 free song lyric note (no sample names)');
  // story mode exit
  await p2.locator('#story-row-cel .btn-story').click();
  ok(await p2.locator('#btn-story-exit').isVisible(), 'story exit visible');
  await p2.click('#btn-story-exit');
  ok(!(await p2.evaluate(() => document.body.classList.contains('story-mode'))), 'story exit works');
  await p2.close();

  // broken ?card=
  const p3 = await ctx.newPage();
  await p3.goto(BASE + '?card=abc%%%');
  await p3.waitForTimeout(500);
  ok(await p3.locator('#card-error').isVisible(), 'broken card error shown');
  ok(!p3.url().includes('card='), 'url cleaned');
  await p3.screenshot({ path: SHOT + '/error.png' });
  await p3.click('#btn-card-error-home');
  ok(await p3.locator('#card-error').isHidden(), 'error dismiss');
  // missing ?c=
  delay = 0;
  await p3.goto(BASE + '?c=ZZZZZZZZ');
  await p3.waitForTimeout(600);
  ok(await p3.locator('#card-error').isVisible(), 'missing short error');
  ok(!p3.url().includes('c='), 'short url cleaned');
  // demo with photo + birthday badge + fortune
  const today = new Date(); const t2 = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 2);
  const birth = String(t2.getMonth() + 1).padStart(2, '0') + '-' + String(t2.getDate()).padStart(2, '0');
  const png = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z';
  const card = Buffer.from(JSON.stringify({ v: 1, id: 'x', to: '서준', from: '하늘', msg: '', song: 'parents', theme: 'cream', birth, photo: png, photoStyle: 'polaroid' })).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await p3.goto(BASE + '?card=' + card);
  ok((await p3.locator('#env-days').innerText()).includes('D-2'), 'D-2 badge: ' + await p3.locator('#env-days').innerText());
  await p3.click('#btn-open');
  await p3.waitForTimeout(1200);
  await p3.click('#cel-polaroid-img');
  ok(await p3.locator('#photo-lightbox').isVisible(), 'lightbox opens');
  await p3.click('#photo-lightbox');
  ok(await p3.locator('#photo-lightbox').isHidden(), 'lightbox closes');
  const cur3 = await p3.locator('#lyric-cur').innerText();
  ok(/○○/.test(cur3) || !/엄마/.test(cur3), 'parents mask: ' + cur3);
  // check small fonts on home
  await page.goto(BASE);
  const small = await page.evaluate(() => { const out = []; document.querySelectorAll('#view-create *').forEach(el => { if (!el.offsetParent) return; const t = Array.from(el.childNodes).filter(n => n.nodeType === 3 && n.textContent.trim()).length; if (!t) return; const fs = parseFloat(getComputedStyle(el).fontSize); if (fs < 12) out.push(el.className + ':' + fs); }); return out; });
  ok(small.length === 0, 'no <12px on home: ' + small.join(','));
  const hw = await page.evaluate(() => document.documentElement.scrollWidth);
  ok(hw <= 390, 'no h-scroll ' + hw);
  // ── v0.9.2: 무료 카드 곡 2종 · 고르기/듣기 분리 · 빈 이름 인라인 안내 ──
  {
    const p4 = await ctx.newPage();
    p4.on('pageerror', e => errs.push(String(e)));
    await p4.goto(BASE + '#create');
    await p4.waitForTimeout(300);
    const ids = await p4.locator('#song-list .song-opt').evaluateAll(els => els.map(e => e.dataset.song));
    ok(JSON.stringify(ids) === JSON.stringify(['universal', 'buddy']), 'free song list = universal,buddy: ' + ids);
    ok(await p4.locator('#song-list [data-song="helium"], #song-list [data-song="lover"]').count() === 0, 'named samples not in create list');
    ok(await p4.locator('.sample-card').count() === 4, 'sample tab still has 4 samples');
    // 고르기만으로는 재생되지 않는다
    await p4.click('#song-list .song-opt[data-song="buddy"]');
    await p4.waitForTimeout(400);
    ok(await p4.locator('#song-list .song-opt[data-song="buddy"]').getAttribute('aria-checked') === 'true', 'buddy selected');
    ok(await p4.locator('#song-list .song-opt[data-song="universal"]').getAttribute('aria-checked') === 'false', 'universal unselected');
    const pausedAfterPick = await p4.evaluate(() => { const a = document.querySelectorAll('audio'); return Array.from(a).every(x => x.paused); });
    ok(pausedAfterPick, 'picking a song does not autoplay');
    // ▶ 누르면 그 곡이 선택되고 재생
    await p4.click('#song-list [data-song-play="universal"]');
    await p4.waitForTimeout(900);
    ok(await p4.locator('#song-list .song-opt[data-song="universal"]').getAttribute('aria-checked') === 'true', 'play button selects its song');
    const src = await p4.evaluate(() => Array.from(document.querySelectorAll('audio')).filter(x => !x.paused).map(x => x.currentSrc || x.src).join(','));
    ok(/sample-universal\.mp3/.test(src), 'universal plays via ▶: ' + src);
    ok((await p4.locator('#song-list [data-song-play="universal"]').innerText()).trim() === '⏸', 'play icon shows pause');
    // 다른 곡 고르면 재생 멈춤
    await p4.click('#song-list .song-opt[data-song="buddy"]');
    await p4.waitForTimeout(300);
    const allPaused = await p4.evaluate(() => Array.from(document.querySelectorAll('audio')).every(x => x.paused));
    ok(allPaused, 'picking another song stops preview');
    // 빈 이름 → 인라인 안내
    await p4.fill('#in-to', '');
    ok(await p4.locator('#err-to').isHidden(), 'name error hidden initially');
    await p4.click('#btn-primary').catch(() => {});
    await p4.waitForTimeout(300);
    ok(await p4.locator('#err-to').isVisible(), 'inline name error shown on empty');
    ok(await p4.locator('#in-to').getAttribute('aria-invalid') === 'true', 'aria-invalid set');
    await p4.fill('#in-to', '하늘');
    ok(await p4.locator('#err-to').isHidden(), 'inline error clears on input');
    // ?song=friend(나도 만들기) → 무료 곡 buddy로 매핑
    await p4.goto(BASE + '?song=friend#create');
    await p4.waitForTimeout(400);
    ok(await p4.locator('#song-list .song-opt.is-on').getAttribute('data-song') === 'buddy', '?song=friend maps to buddy');
    await p4.goto(BASE + '?song=parents#create');
    await p4.waitForTimeout(400);
    ok(await p4.locator('#song-list .song-opt.is-on').getAttribute('data-song') === 'universal', '?song=parents maps to universal');
    await p4.close();
  }
  console.log('errors:', errs);
  ok(errs.length === 0, 'no console errors');
  console.log(pass + '/' + (pass + fail) + ' PASS');
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
