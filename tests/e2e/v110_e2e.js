// 생일부르밍 v1.1.0 E2E — 호칭 선택지 · 사연 템플릿 · 분위기 미리듣기 · 주문코드/접수/트래커 ·
//                     cards.song_url 맞춤곡 재생 + 실패 재시도 · 스토리 9:16 카드 · 트랙 노트 · .ics
// 사용법: (저장소 루트에서) python3 -m http.server 8765 &  →  node tests/e2e/v110_e2e.js [스크린샷 폴더]
// 서버(cards · order-intake · storage)는 page.route 모의 응답으로 대신해 운영 DB 를 건드리지 않는다.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8765/';
const SHOT = process.argv[2] || require('os').tmpdir();
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; } else { fail++; console.log('FAIL', m); } }
const SONG_URL = (tok) => 'https://mxeximgvzodeconahsyr.supabase.co/storage/v1/object/sign/card-songs/card1234.mp3?token=' + tok;

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('sb_create_ui', 'detail'); } catch (e) {} }); // v1.1.9: 기존 흐름은 상세 옵션 모드로 검증
  const store = {};
  const orderRows = {};
  const intakePosts = [];
  let failGets = 0;
  const failPayload = { v: 1, id: 'failcard', to: '김영희', call: '영희야', from: '수아', msg: '첫 줄이야\n둘째 줄', song: 'universal', theme: 'ruby', birth: '05-15', d: '20261224' };
  const okPayload = { v: 1, id: 'okcard', to: '박서준', call: '서준님', from: '하은', msg: '올해도 고맙습니다', song: 'buddy', theme: 'cake', birth: '07-03', d: '20261224' };

  await ctx.route('**/functions/v1/cards**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      const id = 'c' + Math.random().toString(36).slice(2, 9).padEnd(7, 'x').replace(/[^A-Za-z0-9]/g, 'a');
      store[id] = { payload: body.payload, songUrl: null, photoUrl: null };
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id, deleteToken: 'tok' }) });
    }
    if (req.method() === 'DELETE') return route.fulfill({ status: 200, body: '{}' });
    const c = url.searchParams.get('c');
    if (c === 'SONGFAIL') {
      failGets++;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ payload: failPayload, photoUrl: null, songUrl: SONG_URL(failGets === 1 ? 'bad' : 'ok'), tier: 'premium' }) });
    }
    if (c === 'SONGOK01') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ payload: okPayload, photoUrl: null, songUrl: SONG_URL('ok'), tier: 'premium' }) });
    }
    if (c === 'FREECARD') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ payload: { v: 1, id: 'free1', to: '김영희', from: '수아', msg: '생일 축하해', song: 'universal', theme: 'ruby', birth: '05-15', d: '20261224' }, photoUrl: null }) });
    }
    if (store[c]) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ payload: store[c].payload, photoUrl: store[c].photoUrl, songUrl: store[c].songUrl }) });
    return route.fulfill({ status: 404, body: '{}' });
  });
  // 저장소 서명 URL 모의 응답: token=ok → 진짜 mp3(로컬 샘플 파일), token=bad → 403 만료
  const mp3 = fs.readFileSync(path.join(__dirname, '../../audio/samples/sample-buddy.mp3'));
  await ctx.route('**/storage/v1/object/sign/card-songs/**', async (route) => {
    const u = route.request().url();
    if (/token=bad/.test(u)) return route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"expired"}' });
    return route.fulfill({ status: 200, contentType: 'audio/mpeg', headers: { 'Accept-Ranges': 'bytes', 'Content-Length': String(mp3.length) }, body: mp3 });
  });
  await ctx.route('**/functions/v1/order-intake**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      intakePosts.push(body);
      orderRows[body.code] = Object.assign({}, orderRows[body.code] || {}, body, { status: 'pending', progress: 'received' });
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ ok: true, orderCode: body.code, status: 'pending', progress: 'received' }) });
    }
    const code = url.searchParams.get('code'), card = url.searchParams.get('card');
    const o = orderRows[code];
    if (o && o.cardId === card) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, orderCode: code, status: 'paid', progress: o.progress, tier: o.tier, amount: o.amount }) });
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'not_found' }) });
  });

  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource|ERR_FAILED|status of 403/.test(m.text())) errs.push(m.text()); });

  await page.goto(BASE + '#create');
  await page.waitForTimeout(400);

  // ── 0) 가격표·버전 불변 확인 ──
  const priceTxt = await page.locator('#tier-pick-list .tier-pick-price').allInnerTexts();
  ok(JSON.stringify(priceTxt.map(s => s.trim())) === JSON.stringify(['2,900원', '4,900원', '9,900원']), 'prices unchanged tiers: ' + priceTxt);
  const optTxt = (await page.locator('#pay-opt-table tbody tr').evaluateAll(els => els.map(e => e.textContent))).join(' / ').replace(/\s+/g, ' ');
  ok(/라이트\s*2,900원/.test(optTxt) && /라이트\+1년\s*5,800원/.test(optTxt) && /스탠다드\s*4,900원/.test(optTxt) && /스탠다드\+1년\s*7,800원/.test(optTxt) && /프리미엄\s*9,900원/.test(optTxt), 'smartstore 5 options unchanged: ' + optTxt);
  ok((await page.locator('.foot-ver').innerText()).trim() === '생일부르밍 v1.1.5', 'footer v1.1.5');

  // ── 1) 호칭 선택지 ──
  ok(await page.locator('#call-chips').isHidden(), 'call chips hidden before name');
  await page.fill('#in-to', '김서준');
  const cands = await page.locator('#call-chips .call-chip[data-call]').allInnerTexts();
  console.log('call candidates:', cands);
  ok(cands.includes('서준아') && cands.includes('서준이') && cands.includes('준아') && cands.includes('서준님'), 'call candidates from name');
  ok((await page.locator('#gc-title').innerText()).includes('서준아'), 'default preview title 서준아');
  await page.click('#call-chips .call-chip[data-call="서준님"]');
  ok((await page.locator('#gc-title').innerText()) === '서준님, 생일 축하해요!', 'picked call in preview: ' + await page.locator('#gc-title').innerText());
  ok((await page.locator('#hint-call').innerText()).includes('서준님'), 'call hint updated');
  // 직접 입력
  await page.click('#call-chips [data-call-custom]');
  ok(await page.locator('#call-custom-wrap').isVisible(), 'custom call input visible');
  await page.fill('#in-call', '우리 준');
  ok((await page.locator('#gc-title').innerText()) === '생일 축하해, 우리 준!', 'custom call applied');
  ok(await page.locator('#call-chips [data-call-custom]').evaluate(e => e.classList.contains('is-on')), 'custom chip on');

  // ── 2) 사연 템플릿 3종 (호칭 존댓말 자동) ──
  await page.fill('#in-call', '서준님');
  await page.click('#tmpl-row [data-tmpl="warm"]');
  let msg1 = await page.inputValue('#in-msg');
  console.log('warm/polite:', JSON.stringify(msg1));
  ok(msg1.startsWith('서준님,'), 'template uses call');
  ok(msg1.includes('건강하시고') && msg1.includes('축하드려요'), 'template polite for 님 call');
  ok(msg1.split('\n').length <= 3 && msg1.length <= 180, 'template within 3 lines / 180 chars');
  await page.click('#tmpl-row [data-tmpl="fun"]');
  const msg2 = await page.inputValue('#in-msg');
  ok(msg2 !== msg1 && msg2.includes('축하드려요'), 'fun template changes text: ' + JSON.stringify(msg2));
  ok(await page.locator('#tmpl-row [data-tmpl="fun"]').evaluate(e => e.classList.contains('is-on')), 'template chip on');
  // 이름을 바꾸면 호칭 초기화 + 반말 템플릿
  await page.fill('#in-to', '지민');
  ok(await page.locator('#call-chips [data-call="지민아"]').count() === 1, 'candidates re-derived after name change');
  await page.click('#tmpl-row [data-tmpl="plain"]');
  const msg3 = await page.inputValue('#in-msg');
  console.log('plain/casual:', JSON.stringify(msg3));
  ok(msg3.startsWith('지민아,') && msg3.includes('생일 축하해') && !msg3.includes('드려요'), 'casual template for 반말 call');
  // 타이핑하면 템플릿 선택 해제
  await page.type('#in-msg', '!');
  ok(await page.locator('#tmpl-row .tmpl-chip.is-on').count() === 0, 'manual typing clears template chip');
  // 엄마 → 어머니 후보
  await page.fill('#in-to', '엄마');
  const momCands = await page.locator('#call-chips .call-chip[data-call]').allInnerTexts();
  ok(momCands.includes('엄마') && momCands.includes('어머니'), 'title candidates: ' + momCands);

  // ── 3) 분위기 선택 · 미리듣기 ──
  await page.fill('#in-to', '김영희');
  await page.click('#call-chips .call-chip[data-call="영희님"]');
  ok((await page.locator('#gc-title').innerText()) === '영희님, 생일 축하해요!', 'picked 영희님 call');
  await page.fill('#in-msg', '첫 줄이야\n둘째 줄');
  await page.click('#mood-list [data-mood-play="kpop"]');
  await page.waitForTimeout(700);
  const moodPlay = await page.evaluate(() => { const a = document.getElementById('mood-player'); return { src: a.currentSrc || a.src, paused: a.paused }; });
  ok(/sample-mood-kpop\.mp3/.test(moodPlay.src) && !moodPlay.paused, 'mood preview plays kpop sample: ' + JSON.stringify(moodPlay));
  ok((await page.locator('#mood-list [data-mood-play="kpop"]').innerText()).trim() === '⏸', 'mood play icon toggles');
  await page.click('#mood-list [data-mood-pick="kpop"]');
  ok(await page.locator('#mood-list [data-mood-pick="kpop"]').getAttribute('aria-checked') === 'true', 'mood selected');
  ok((await page.locator('#gc-note').innerText()).includes('밝은 K-팝 밴드'), 'preview note shows mood');
  ok((await page.locator('#mood-hint').innerText()).includes('밝은 K-팝 밴드'), 'mood hint updated');
  await page.screenshot({ path: SHOT + '/v110-create-mood.png', fullPage: false });
  // 분위기 선택을 다시 누르면 해제
  await page.click('#mood-list [data-mood-pick="cafe"]');
  ok(await page.locator('#mood-list [data-mood-pick="kpop"]').getAttribute('aria-checked') === 'false', 'mood switch deselects old');
  await page.click('#mood-list [data-mood-pick="kpop"]'); // 밝은 K-팝 밴드 최종 선택

  // ── 4) 무료→유료 부드러운 배너 ──
  await page.click('#btn-soft-upgrade');
  await page.waitForSelector('#modal-upgrade:not([hidden])');
  ok((await page.locator('#up-modal-personal').innerText()).includes('밝은 K-팝 밴드'), 'modal personal line shows mood');
  await page.click('#modal-upgrade .modal-close');
  ok(await page.locator('#modal-upgrade').isHidden(), 'modal closed');

  // ── 5) 생일 .ics ──
  await page.selectOption('#in-birth-month', '05');
  await page.selectOption('#in-birth-day', '15');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('#btn-birth-ics')]);
  const icsName = dl.suggestedFilename();
  const icsText = fs.readFileSync(await dl.path(), 'utf8');
  ok(icsName === '생일부르밍_영희님_생일.ics', 'ics filename: ' + icsName);
  ok(icsText.includes('BEGIN:VCALENDAR') && icsText.includes('RRULE:FREQ=YEARLY') && icsText.includes('DTSTART;VALUE=DATE:20270515'), 'ics content next birthday: ' + icsText.split('\r\n').filter(l => /DTSTART|RRULE|SUMMARY/.test(l)).join(' | '));
  ok(icsText.includes('SUMMARY:영희님 생일'), 'ics summary has call');

  // ── 6) 주문 메모(주문코드·호칭·분위기) → 접수 → 트래커 ──
  await page.click('#btn-open-upgrade');
  await page.waitForSelector('#modal-upgrade:not([hidden])');
  await page.click('#chk-pay-consent'); // v1.1.6: 필수 확인 후에만 메모 복사 버튼이 열린다
  await page.click('#btn-order-memo');
  await page.waitForTimeout(1200);
  const memo = await page.evaluate(() => navigator.clipboard.readText());
  console.log('--- v110 memo ---\n' + memo + '\n---', memo.length);
  const codeM = /주문코드: (SB-\d{4}-[A-HJ-NP-Z2-9]{4})/.exec(memo);
  ok(!!codeM, 'memo has order code');
  const code = codeM ? codeM[1] : '';
  ok(code.startsWith('SB-'), 'order code prefix');
  ok(memo.includes('호칭: 영희님'), 'memo has call');
  ok(memo.includes('분위기: 밝은 K-팝 밴드'), 'memo has mood');
  ok(memo.includes('받는분: 김영희 · 호칭: 영희님 · 생일: 5월 15일'), 'memo recipient line');
  const savedCard = Object.values(store).find(x => x.payload && x.payload.to === '김영희');
  ok(!!savedCard && savedCard.payload.call === '영희님', 'short card payload carries chosen call: ' + (savedCard && savedCard.payload.call));
  ok(await page.locator('#order-track').isVisible(), 'order tracker visible');
  ok((await page.locator('#order-track-code').innerText()) === code, 'tracker shows code');
  await page.waitForTimeout(300);
  const post = intakePosts.find(p => p.code === code);
  ok(!!post, 'order intake POST sent');
  if (post) {
    // v1.1.2: 헤더(라이트 2,900원~)와 같은 시작 티어 = 라이트가 기본 선택
    ok(post.tier === 'light' && post.amount === 2900, 'intake tier/amount (default light): ' + JSON.stringify([post.tier, post.amount]));
    ok(post.cardId === post.cardId && post.cardId.length >= 6, 'intake cardId');
    ok(post.call === '영희님' && post.mood === 'kpop' && post.to === '김영희', 'intake call/mood/to');
    ok(post.msg === '첫 줄이야\n둘째 줄' && post.amount === 2900 && post.extraYear === false, 'intake msg keeps lines / amount server-checkable');
  }
  ok((await page.locator('#order-track-msg').innerText()).includes('접수'), 'tracker synced msg: ' + await page.locator('#order-track-msg').innerText());
  orderRows[code].progress = 'producing';
  await page.click('#btn-order-track');
  await page.waitForTimeout(400);
  ok(await page.locator('#order-track-steps li[data-step="producing"]').evaluate(e => e.classList.contains('is-cur')), 'tracker step producing after check');
  ok(await page.locator('#order-track-steps li[data-step="received"]').evaluate(e => e.classList.contains('is-done')), 'tracker received done');
  await page.screenshot({ path: SHOT + '/v110-order-track.png' });
  ok((await page.locator('#order-track-msg').innerText()).includes('제작'), 'tracker msg producing');
  // 주문코드는 같은 카드에서 다시 복사해도 그대로
  await page.click('#btn-order-memo');
  await page.waitForTimeout(800);
  const memo2 = await page.evaluate(() => navigator.clipboard.readText());
  ok(memo2.includes('주문코드: ' + code), 'same order code on re-copy');
  await page.click('#modal-upgrade .modal-close');

  // ── 7) 받는 사람: 맞춤곡 재생(SONGOK01) ──
  const pOk = await ctx.newPage();
  pOk.on('pageerror', e => errs.push(String(e)));
  pOk.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource|status of 403/.test(m.text())) errs.push(m.text()); });
  await pOk.goto(BASE + '?c=SONGOK01');
  await pOk.waitForSelector('#stage-envelope:not([hidden])', { timeout: 5000 });
  await pOk.waitForTimeout(800);
  ok((await pOk.locator('#cel-title').innerText()).includes('서준님'), 'receive title uses custom call: ' + await pOk.locator('#cel-title').innerText());
  await pOk.click('#btn-open');
  await pOk.waitForTimeout(1500);
  const okState = await pOk.evaluate(() => { const a = document.getElementById('player'); return { src: a.currentSrc || a.src, paused: a.paused, t: a.currentTime }; });
  console.log('custom song state:', okState);
  ok(/card-songs\/card1234\.mp3\?token=ok/.test(okState.src) && !okState.paused, 'custom song plays from cards.song_url');
  ok(await pOk.locator('#song-error').isHidden(), 'no song error for ok card');
  ok((await pOk.locator('#cel-ai-note').innerText()).includes('위해 만든 AI 맞춤곡') && !(await pOk.locator('#cel-ai-note').innerText()).includes('무료 생일 노래'), 'AI 맞춤곡 note: ' + await pOk.locator('#cel-ai-note').innerText());
  ok((await pOk.locator('#lyric-cur').innerText()).includes('AI 맞춤곡'), 'lyric window custom text: ' + await pOk.locator('#lyric-cur').innerText());
  ok(await pOk.locator('#link-song-dl').isVisible(), 'mp3 download link visible');
  const dlAttr = await pOk.locator('#link-song-dl').getAttribute('download');
  ok(dlAttr === '박서준에게_생일부르밍.mp3', 'mp3 filename: ' + dlAttr);
  ok((await pOk.locator('#track-title').innerText()) === 'To. 서준님에게', 'track title');
  const trackMeta = await pOk.locator('#track-meta').innerText();
  ok(/2026\.12\.24 · 겨울 · 0:5\d · AI 작곡·제작/.test(trackMeta), 'track meta: ' + trackMeta);
  ok((await pOk.locator('#cel-era').innerText()) === '2026.12.24 · 겨울', 'era line');
  await pOk.click('#lyric-toggle');
  ok((await pOk.locator('#lyric-full').innerText()).includes('AI 맞춤곡'), 'full lyrics note custom');
  await pOk.click('#lyric-toggle');
  await pOk.screenshot({ path: SHOT + '/v110-receive-custom.png', fullPage: true });

  // ── 8) 스토리 9:16 카드 ──
  await pOk.click('#btn-storycard');
  await pOk.waitForSelector('#storycard-modal:not([hidden])');
  await pOk.waitForTimeout(600);
  const sc1 = await pOk.evaluate(() => document.getElementById('storycard-canvas').toDataURL('image/png').length);
  ok(sc1 > 20000, 'story card canvas drawn: ' + sc1);
  ok(!(await pOk.locator('#chk-storycard-msg').isChecked()), 'storycard msg hidden by default');
  await pOk.screenshot({ path: SHOT + '/v110-storycard-modal.png' });
  await pOk.click('#chk-storycard-msg');
  await pOk.waitForTimeout(200);
  const sc2 = await pOk.evaluate(() => document.getElementById('storycard-canvas').toDataURL('image/png').length);
  ok(sc2 !== sc1, 'story card redraw with msg (' + sc1 + ' → ' + sc2 + ')');
  await pOk.screenshot({ path: SHOT + '/v110-storycard-modal-msg.png' });
  const [scDl] = await Promise.all([pOk.waitForEvent('download', { timeout: 5000 }), pOk.click('#btn-storycard-save')]);
  ok(scDl.suggestedFilename() === '박서준_생일부르밍_스토리.png', 'story card filename: ' + scDl.suggestedFilename());
  const scSize = fs.statSync(await scDl.path()).size;
  ok(scSize > 20000, 'story card png size ' + scSize);
  await pOk.click('#storycard-modal .modal-close');
  ok(await pOk.locator('#storycard-modal').isHidden(), 'story card modal closes');
  await pOk.close();

  // ── 9) 받는 사람: 맞춤곡 로드 실패 → 다시 불러오기 (SONGFAIL) ──
  const pF = await ctx.newPage();
  pF.on('pageerror', e => errs.push(String(e)));
  pF.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource|status of 403/.test(m.text())) errs.push(m.text()); });
  await pF.goto(BASE + '?c=SONGFAIL');
  await pF.waitForSelector('#stage-envelope:not([hidden])', { timeout: 5000 });
  await pF.waitForTimeout(500);
  await pF.click('#btn-open');
  await pF.waitForSelector('#song-error:not([hidden])', { timeout: 5000 });
  ok((await pF.locator('#song-error-desc').innerText()).includes('다시 불러와'), 'song error desc friendly: ' + await pF.locator('#song-error-desc').innerText());
  ok(await pF.locator('#btn-song-retry').isVisible(), 'retry button visible');
  await pF.screenshot({ path: SHOT + '/v110-song-error.png', fullPage: true });
  await pF.click('#btn-song-retry');
  await pF.waitForSelector('#song-error', { state: 'hidden', timeout: 6000 });
  await pF.waitForTimeout(1200);
  const fState = await pF.evaluate(() => { const a = document.getElementById('player'); return { src: a.currentSrc || a.src, paused: a.paused, err: !!a.error }; });
  console.log('after retry:', fState, 'GETs', failGets);
  ok(failGets >= 2, 'retry refetched card for fresh url');
  ok(/token=ok/.test(fState.src) && !fState.paused, 'retry plays with refreshed signed url');
  await pF.screenshot({ path: SHOT + '/v110-song-retry-ok.png', fullPage: false });
  await pF.close();

  // ── 10) 무료 카드(?c=)에는 맞춤곡 안내가 뜨지 않는다 ──
  const pFree = await ctx.newPage();
  pFree.on('pageerror', e => errs.push(String(e)));
  pFree.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource|status of 403/.test(m.text())) errs.push(m.text()); });
  await pFree.goto(BASE + '?c=FREECARD');
  await pFree.waitForSelector('#stage-envelope:not([hidden])', { timeout: 5000 });
  await pFree.click('#btn-open');
  await pFree.waitForTimeout(1200);
  ok(await pFree.locator('#song-error').isHidden(), 'free card: no song error');
  ok(await pFree.locator('#link-song-dl').isHidden(), 'free card: no mp3 dl');
  ok((await pFree.locator('#cel-ai-note').innerText()).includes('무료 생일 노래'), 'free card: free note');
  await pFree.close();

  // ── 11) 스크롤·콘솔 ──
  await page.goto(BASE + '#create');
  await page.waitForTimeout(300);
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  ok(sw <= 390, 'no horizontal scroll with new sections: ' + sw);
  console.log('errors:', errs);
  ok(errs.length === 0, 'no console errors');
  console.log(pass + '/' + (pass + fail) + ' PASS');
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
