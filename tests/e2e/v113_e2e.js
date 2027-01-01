// 생일부르밍 v1.1.3 E2E — 추가 사용성 패치
//   ① 접근성: 터치 타깃 ≥44px · 작은 글씨(14px 이하 안내) 12px+ · 가로 넘침 0
//   ② 오디오 preload=none — 봉투 열기 전 곡 다운로드 0, 열면 재생
//   ③ 수동 결제 3단계 안내(고정 바) · ① 복사 → ② 결제 → ③ 톡톡 · 문구 불일치 정리(배송메모·카드 기본곡)
//   ④ 짧은 링크 실패 시 결제 멈춤·다시 시도(P2-11)  ·  ?c= 일시 오류 「다시 불러오기」(404는 만료 안내만)
//   ⑤ ?ref= 유입 저장(localStorage 30일)·답장/나도 만들기 링크로 전파(P2-8)
//   ⑥ 받는 화면 CTA 중복 정리(인라인 CTA 보이면 고정 바 접음) · 카톡 복사 미리보기 안내(P1-6 부분 완화)
// 사용법: (저장소 루트에서) 로컬 정적 서버 8765 → node tests/e2e/v113_e2e.js
// 서버(cards · order-intake · 스마트스토어)는 page.route 모의 응답 — 운영 DB 무접촉.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8765/';
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; } else { fail++; console.log('FAIL', m); } }

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('sb_create_ui', 'detail'); } catch (e) {} }); // v1.1.9: 기존 흐름은 상세 옵션 모드로 검증
  const cards = {}; const intake = []; let failPost = 0; const hits = {};
  const mk = (o) => Object.assign({ v: 1, id: 'card01', to: '박서준', call: '서준님', from: '하은', msg: '올해도 고맙습니다', song: 'buddy', theme: 'cake', birth: '07-03', d: '20261226' }, o || {});
  const fixtures = {
    REFCHECK: { payload: mk({ id: 'refcheck' }), songUrl: null, photoUrl: null, tier: null, expiresAt: '2027-03-26T02:00:00.000Z' },
    PRELOAD1: { payload: mk({ id: 'preload1' }), songUrl: null, photoUrl: null, tier: null, expiresAt: '2027-03-26T02:00:00.000Z' },
    OKCARD01: { payload: mk({ id: 'okcard01' }), songUrl: null, photoUrl: null, tier: null, expiresAt: '2027-03-26T02:00:00.000Z' }
  };
  await ctx.route('**/functions/v1/cards**', async (route) => {
    const req = route.request(); const url = new URL(req.url()); const m = req.method(); const c = url.searchParams.get('c');
    if (m === 'POST') {
      if (failPost > 0) { failPost--; await new Promise((r) => setTimeout(r, 150)); return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"save_failed"}' }); }
      const id = 'D' + Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 7).padEnd(7, 'x');
      cards[id] = JSON.parse(req.postData() || '{}').payload;
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id, deleteToken: 'tok' }) });
    }
    if (m === 'PATCH') {
      if (!cards[c]) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not_found"}' });
      cards[c] = JSON.parse(req.postData() || '{}').payload;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: c, updated: true }) });
    }
    if (m === 'DELETE') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"deleted":true}' });
    hits[c] = (hits[c] || 0) + 1;
    if (c === 'NETERR01') {
      if (hits[c] === 1) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"rate_check_failed"}' });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtures.REFCHECK) });
    }
    if (c === 'ABORT001') {
      if (hits[c] === 1) return route.abort('connectionreset');
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtures.REFCHECK) });
    }
    if (c === 'MISSING1') return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not_found"}' });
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
  await ctx.route('https://smartstore.naver.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<html>store</html>' }));

  const errs = [];
  const watch = (p) => {
    p.on('pageerror', (e) => errs.push(String(e)));
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|status of 403|status of 503|net::ERR/.test(m.text())) errs.push(m.text()); });
  };

  // ── 0) 버전 · 캐시 버스팅 · preload 속성 ──
  const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8');
  ok(/생일부르밍 v1\.1\.5/.test(html), 'footer static v1.1.5');
  ok(/app\.js\?v=42/.test(html), 'app.js cache-bust v42');
  ok(/style\.css\?v=31/.test(html), 'style.css cache-bust v31');
  ok(/<audio id="player" preload="none"/.test(html), 'player audio preload=none (html)');
  ok(/audio\.preload = 'none'/.test(js), 'player audio preload=none (js)');
  ok(!/audio\.load\(\)/.test(js.slice(js.indexOf('function setSong'), js.indexOf('function setVolume'))), 'setSong does not force audio.load()');

  // 공통 측정: 보이는 버튼·링크·입력 높이 <44 수집(본문 인라인 링크·숨은 file input·라벨 속 체크박스는 제외)
  const smallTargets = (p) => p.evaluate(() => {
    const out = [];
    const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('[hidden]'); };
    document.querySelectorAll('button,a,input,select,[role="tab"]').forEach((el) => {
      if (!vis(el)) return;
      if (el.tagName === 'INPUT' && (el.type === 'file' || el.type === 'checkbox' || el.type === 'radio' || el.type === 'hidden')) return;
      if (el.tagName === 'A' && el.closest('.foot-contact')) return; // 문장 속 인라인 메일 링크
      if (el.closest('label')) return; // 라벨 전체가 터치 영역
      const r = el.getBoundingClientRect();
      if (Math.round(r.height) < 44) out.push((el.id || el.className || el.tagName) + ':' + Math.round(r.height));
    });
    return out;
  });
  const smallTexts = (p) => p.evaluate(() => {
    const out = [];
    document.querySelectorAll('body *').forEach((el) => {
      if (el.getClientRects().length === 0 || el.closest('[hidden]')) return;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden') return;
      const direct = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
      if (!direct) return;
      const fs = parseFloat(cs.fontSize);
      if (fs < 12) out.push((el.className || el.tagName) + ':' + fs);
    });
    return out;
  });

  const page = await ctx.newPage(); watch(page);
  await page.goto(BASE); await page.waitForTimeout(500);
  ok((await page.locator('.foot-ver').innerText()).trim() === '생일부르밍 v1.1.5', 'footer v1.1.5');

  // ── 1) 접근성 — 랜딩·비교·만들기·모달 ──
  const tLanding = await smallTargets(page);
  ok(tLanding.length === 0, 'landing: all targets >= 44: ' + tLanding.join(', '));
  ok((await smallTexts(page)).length === 0, 'landing: no <12px text');
  ok(await page.locator('#btn-open-upgrade').evaluate((e) => e.getBoundingClientRect().height) >= 44, 'header pill 44px');
  await page.click('#tabbtn-compare'); await page.waitForTimeout(250);
  ok((await smallTargets(page)).length === 0, 'compare: targets >= 44: ' + (await smallTargets(page)).join(', '));
  await page.click('#tabbtn-create'); await page.waitForTimeout(250);
  const tCreate = await smallTargets(page);
  ok(tCreate.length === 0, 'create: targets >= 44: ' + tCreate.join(', '));
  ok((await smallTexts(page)).length === 0, 'create: no <12px text');
  const hTag = await page.locator('.tag-opt').first().evaluate((e) => Math.round(e.getBoundingClientRect().height));
  const hTmpl = await page.locator('.tmpl-chip').first().evaluate((e) => Math.round(e.getBoundingClientRect().height));
  ok(hTag >= 44 && hTmpl >= 44, 'tag-opt / tmpl-chip 44: ' + hTag + '/' + hTmpl);
  await page.click('#btn-open-upgrade'); await page.waitForSelector('#modal-upgrade:not([hidden])'); await page.waitForTimeout(250);
  const tModal = await smallTargets(page);
  ok(tModal.length === 0, 'modal: targets >= 44: ' + tModal.join(', '));
  ok(await page.locator('#modal-upgrade .modal-close').evaluate((e) => Math.round(e.getBoundingClientRect().height)) >= 44, 'modal close 44px');

  // ── 3) 수동 결제 3단계 안내(고정 바) ──
  const steps = page.locator('#pay-sticky-steps');
  ok(await steps.isVisible(), 'sticky steps visible');
  ok((await steps.innerText()).includes('1. 주문 정보 확인 → 2. 같은 옵션으로 결제 → 3. 톡톡으로 주문 메모 보내기'), 'sticky steps text: ' + await steps.innerText());
  ok((await page.locator('#btn-order-memo').innerText()).trim().startsWith('①'), 'memo button numbered ①: ' + await page.locator('#btn-order-memo').innerText());
  ok((await page.locator('#btn-smartstore').innerText()).trim().startsWith('②'), 'pay button numbered ②: ' + await page.locator('#btn-smartstore').innerText());
  const stepsGeo = await page.evaluate(() => { const a = document.getElementById('pay-sticky-steps').getBoundingClientRect(), b = document.getElementById('btn-smartstore').getBoundingClientRect(); return { top: a.top, bottom: b.bottom, ih: innerHeight }; });
  ok(stepsGeo.top >= 0 && stepsGeo.bottom <= stepsGeo.ih + 0.5, 'sticky steps + pay button visible without scroll: ' + JSON.stringify(stepsGeo));
  await page.click('#modal-upgrade .modal-close'); await page.waitForTimeout(150);

  // ── 2) 오디오 preload=none — 봉투 열기 전 다운로드 0, 열면 재생 ──
  {
    const p = await ctx.newPage(); watch(p);
    const mp3Reqs = [];
    p.on('request', (r) => { if (/\.mp3/.test(r.url())) mp3Reqs.push(r.url().split('/').pop().split('?')[0]); });
    await p.goto(BASE + '?c=PRELOAD1'); await p.waitForSelector('#stage-envelope:not([hidden])', { timeout: 6000 }); await p.waitForTimeout(900);
    ok(mp3Reqs.filter((x) => x === 'sample-buddy.mp3').length === 0, 'before envelope tap: no mp3 download: ' + mp3Reqs.join(','));
    const st0 = await p.evaluate(() => { const a = document.getElementById('player'); return { preload: a.preload, rs: a.readyState }; });
    ok(st0.preload === 'none' && st0.rs === 0, 'player idle before tap: ' + JSON.stringify(st0));
    await p.click('#btn-open'); await p.waitForTimeout(1500);
    ok(mp3Reqs.includes('sample-buddy.mp3'), 'after tap: mp3 requested');
    const st1 = await p.evaluate(() => { const a = document.getElementById('player'); return { paused: a.paused, t: a.currentTime, rs: a.readyState }; });
    ok(!st1.paused && st1.t > 0.2 && st1.rs >= 2, 'after tap: playing: ' + JSON.stringify(st1));
    // 접근성 — 받는 화면(축하) 타깃·글씨
    const tRecv = await smallTargets(p);
    ok(tRecv.length === 0, 'receive: targets >= 44: ' + tRecv.join(', '));
    const sRecv = await smallTexts(p);
    ok(sRecv.length === 0, 'receive: no <12px text: ' + sRecv.join(', '));
    ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'receive: no h-scroll');
    await p.close();
  }

  // ── 4-a) ?c= 일시 오류 → 다시 불러오기 ──
  {
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '?c=NETERR01'); await p.waitForSelector('#card-error:not([hidden])', { timeout: 6000 }); await p.waitForTimeout(200);
    const txt = await p.locator('#card-error-txt').innerText();
    ok(/연결이 잠시 원활하지 않아/.test(txt) && /다시 불러오기/.test(txt), '503 → transient error copy: ' + txt);
    ok(await p.locator('#btn-card-error-retry').isVisible(), '503 → retry visible');
    ok(await p.locator('#btn-card-error-home').isVisible(), '503 → home visible');
    ok(!/c=/.test(p.url()), '503 → url cleaned: ' + p.url());
    ok(await p.evaluate(() => document.activeElement && document.activeElement.id) === 'btn-card-error-retry', '503 → focus on retry');
    await p.click('#btn-card-error-retry');
    await p.waitForSelector('#stage-envelope:not([hidden])', { timeout: 6000 }); await p.waitForTimeout(300);
    ok(/c=NETERR01/.test(p.url()), 'retry success → url restored with ?c=: ' + p.url());
    ok(await p.locator('#card-error').isHidden(), 'retry success → error hidden');
    ok((await p.locator('#env-to').innerText()) === '박서준', 'retry success → card loaded');
    await p.close();
  }
  {
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '?c=ABORT001'); await p.waitForSelector('#card-error:not([hidden])', { timeout: 6000 }); await p.waitForTimeout(200);
    ok(await p.locator('#btn-card-error-retry').isVisible() && /연결이 잠시/.test(await p.locator('#card-error-txt').innerText()), 'network abort → transient + retry');
    await p.click('#btn-card-error-retry');
    await p.waitForSelector('#stage-envelope:not([hidden])', { timeout: 6000 });
    ok(true, 'abort retry loads');
    await p.close();
  }
  {
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '?c=MISSING1'); await p.waitForSelector('#card-error:not([hidden])', { timeout: 6000 }); await p.waitForTimeout(200);
    ok(/보관 기간\(90일\)/.test(await p.locator('#card-error-txt').innerText()), '404 → expiry copy kept');
    ok(await p.locator('#btn-card-error-retry').isHidden(), '404 → retry hidden');
    ok(await p.locator('#btn-card-error-home').isVisible(), '404 → home visible');
    ok(await p.evaluate(() => document.activeElement && document.activeElement.id) === 'btn-card-error-home', '404 → focus on home');
    await p.close();
  }

  // ── 4-b) 짧은 링크 실패 시 결제 멈춤·다시 시도(P2-11) ──
  {
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#create'); await p.waitForTimeout(400);
    await p.fill('#in-to', '최서연');
    await p.selectOption('#in-birth-month', '03');
    await p.selectOption('#in-birth-day', '09');
    await p.evaluate(() => navigator.clipboard.writeText('SENTINEL'));
    failPost = 5; // 짧은 링크 POST는 계속 실패(첫 시도 + 재시도 모두)
    await p.click('#btn-open-upgrade'); await p.waitForSelector('#modal-upgrade:not([hidden])');
    await p.click('#chk-pay-consent'); // v1.1.6: 필수 확인 후에만 메모 복사 버튼이 열린다
    await p.click('#btn-order-memo');
    const busyLbl = await p.locator('#btn-order-memo').innerText();
    ok(/만드는 중/.test(busyLbl), 'short fail: busy label shown during attempts: ' + busyLbl);
    await p.waitForFunction(() => !document.getElementById('btn-order-memo').disabled, null, { timeout: 20000 });
    await p.waitForTimeout(200);
    ok(/짧은 링크를 만들지 못해 결제를 잠시 멈췄어요/.test(await p.locator('#toast').innerText()), 'short fail → toast blocks payment: ' + await p.locator('#toast').innerText());
    ok((await p.evaluate(() => navigator.clipboard.readText())) === 'SENTINEL', 'short fail → no order memo copied');
    ok(intake.length === 0, 'short fail → no intake POST');
    let pop = 0; p.on('popup', () => { pop++; });
    await p.click('#btn-smartstore'); await p.waitForTimeout(800);
    ok(pop === 0, 'short fail → smartstore blocked (no popup)');
    ok(/짧은 링크를 만들지 못해/.test(await p.locator('#toast').innerText()), 'short fail → smartstore toast');
    // 서버가 회복되면 같은 자리에서 다시 → 성공하고 메모 복사
    failPost = 0;
    await p.click('#btn-order-memo'); await p.waitForTimeout(1500);
    const memo = await p.evaluate(() => navigator.clipboard.readText());
    ok(/\?c=[A-Za-z0-9]{8}/.test(memo) && /주문코드: SB-/.test(memo), 'recovered: memo has short link: ' + memo.split('\n').slice(0, 3).join(' / '));
    ok(intake.length >= 1 && intake[intake.length - 1].shortId && /^[A-Za-z0-9]{8}$/.test(intake[intake.length - 1].shortId), 'recovered: intake has shortId');
    ok((await p.locator('#pay-sticky-steps').innerText()).includes('주문 정보 확인 ✓'), 'after copy: sticky steps show copied: ' + await p.locator('#pay-sticky-steps').innerText());
    await p.close();
  }
  {
    // 카드는 있지만(긴 링크) 짧은 링크가 없는 상태에서 결제하기 → 같은 gate
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#create'); await p.waitForTimeout(400);
    await p.fill('#in-to', '문하늘');
    await p.selectOption('#in-birth-month', '04'); await p.selectOption('#in-birth-day', '02');
    failPost = 1;
    await p.click('#btn-primary'); await p.waitForTimeout(1200);
    ok((await p.inputValue('#link-out')).includes('?card='), 'short fail on create → long link fallback: ' + (await p.inputValue('#link-out')).slice(0, 60));
    await p.click('#btn-open-upgrade'); await p.waitForSelector('#modal-upgrade:not([hidden])');
    await p.click('#chk-pay-consent'); // v1.1.4: 결제 전 확인(필수)
    let pop2 = 0; p.on('popup', () => { pop2++; });
    await p.click('#btn-smartstore'); await p.waitForTimeout(600);
    ok(pop2 === 0, 'long-link card: smartstore blocked until short link exists');
    // 첫 클릭이 자동 재시도 → 성공하면 메모 준비(두 번째 클릭에 이동)
    await p.waitForTimeout(2500);
    const memo2 = await p.evaluate(() => navigator.clipboard.readText());
    ok(/\?c=[A-Za-z0-9]{8}/.test(memo2), 'long-link card: retry produced short link + memo: ' + memo2.split('\n').slice(0, 2).join(' / '));
    const popP = p.waitForEvent('popup', { timeout: 4000 }).catch(() => null);
    await p.click('#btn-smartstore');
    const pp = await popP; if (pp) await pp.close();
    ok(!!pp, 'long-link card: second click opens smartstore');
    await p.close();
  }

  // ── 3-b) 주문 메모 문구 — 카드 기본곡 · 배송메모 안내 ──
  {
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#create'); await p.waitForTimeout(400);
    await p.fill('#in-to', '한지민'); await p.fill('#in-from', '수아'); await p.fill('#in-msg', '생일 축하해');
    await p.selectOption('#in-birth-month', '07'); await p.selectOption('#in-birth-day', '03');
    await p.click('#btn-primary'); await p.waitForTimeout(1200);
    // 공유 패널 — 카톡 미리보기 안내
    const hint = p.locator('#share-preview-hint');
    ok(await hint.isVisible(), 'share preview hint visible');
    const ht = (await hint.innerText()).replace(/\s+/g, ' ');
    ok(/붙여넣으면/.test(ht) && /기본 제목/.test(ht) && /카카오톡으로 보내기/.test(ht), 'share preview hint copy: ' + ht);
    await p.click('#btn-open-upgrade'); await p.waitForSelector('#modal-upgrade:not([hidden])');
    await p.click('#chk-pay-consent'); // v1.1.6: 필수 확인 후에만 메모 복사 버튼이 열린다
    await p.click('#btn-order-memo'); await p.waitForTimeout(900);
    const memo = await p.evaluate(() => navigator.clipboard.readText());
    ok(/카드 기본곡: /.test(memo) && /맞춤곡 제작: AI/.test(memo), 'memo labels card default song / custom AI: ' + memo.split('\n').filter((x) => /곡/.test(x)).join(' | '));
    ok(!/^곡: /m.test(memo), 'memo no ambiguous "곡:" line');
    const toast = await p.locator('#toast').innerText();
    ok(/톡톡에 그대로 붙여 넣어/.test(toast) && /배송메모에는 받을 이메일만/.test(toast) && !/잘려요/.test(toast), 'memo toast wording fixed: ' + toast);
    // v1.1.3: 주문 트래커를 모달 맨 위로 — 메모를 복사하면 스크롤 없이 바로 보인다
    const trGeo = await p.evaluate(() => { const t = document.getElementById('order-track'); const r = t.getBoundingClientRect(); return { hidden: t.hidden, top: Math.round(r.top), bottom: Math.round(r.bottom), ih: innerHeight }; });
    ok(!trGeo.hidden && trGeo.top >= 0 && trGeo.bottom <= trGeo.ih, 'tracker visible above the fold (top of modal): ' + JSON.stringify(trGeo));
    await p.click('#modal-upgrade .modal-close'); await p.waitForTimeout(150);
    await p.click('#btn-open-upgrade'); await p.waitForSelector('#modal-upgrade:not([hidden])'); await p.waitForTimeout(200);
    const trRe = await p.evaluate(() => { const t = document.getElementById('order-track'); const r = t.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; });
    ok(trRe.top >= 0 && trRe.bottom <= 844, 'reopened modal shows tracker at top without scroll: ' + JSON.stringify(trRe));
    await p.waitForSelector('#modal-upgrade:not([hidden])');
    ok((await p.locator('#pay-sticky-steps').innerText()) === '1. 주문 정보 확인 → 2. 같은 옵션으로 결제 → 3. 톡톡으로 주문 메모 보내기', 'reopened modal: steps back to default');
    // 티어 변경 → 단계 안내 원복(복사 다시 안내)
    await p.click('#chk-pay-consent'); // v1.1.6: 다시 연 모달은 확인 체크 초기화
    await p.click('#btn-order-memo'); await p.waitForTimeout(700);
    ok((await p.locator('#pay-sticky-steps').innerText()).includes('주문 정보 확인 ✓'), 'copy again after reopen → copied steps: ' + await p.locator('#pay-sticky-steps').innerText());
    await p.click('.pay-tier-tab[data-tier="standard"]'); await p.waitForTimeout(200);
    ok((await p.locator('#pay-sticky-steps').innerText()) === '1. 주문 정보 확인 → 2. 같은 옵션으로 결제 → 3. 톡톡으로 주문 메모 보내기', 'tier change resets step hint');
    // ref 전파 확인용: ?? 이 페이지는 ref 없음
    ok(!/유입:/.test(memo), 'no ref → no 유입 line');
    await p.close();
  }

  // ── 5) ?ref= 저장·전파(P2-8) + 6) CTA 중복 정리 ──
  {
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '?c=REFCHECK'); await p.waitForSelector('#stage-envelope:not([hidden])', { timeout: 6000 }); await p.waitForTimeout(400);
    await p.click('#btn-open'); await p.waitForTimeout(1300);
    const makeHref = await p.locator('#cel-cta-make').getAttribute('href');
    const replyHref = await p.locator('#cel-cta-reply').getAttribute('href');
    const viralHref = await p.locator('#btn-viral').getAttribute('href');
    const btnReplyHref = await p.locator('#btn-reply').getAttribute('href');
    ok(/ref=card_refcheck/.test(makeHref), 'cel-cta make carries ref=card_<id>: ' + makeHref);
    ok(/ref=card_refcheck/.test(replyHref) && /[?&]reply=[a-z0-9]{8,12}/.test(replyHref) && !/prefill|%ED%95%98%EC%9D%80/.test(replyHref), 'cel-cta reply carries ref(주소에 이름 없음): ' + replyHref);
    ok(/ref=card_refcheck/.test(viralHref) && /ref=card_refcheck/.test(btnReplyHref), 'sticky bar links carry ref');
    // CTA 중복 정리 — 위(봉투 직후)에서는 고정 바 보임, 인라인 CTA가 화면에 들어오면 고정 바 접힘
    const barVis = () => p.evaluate(() => !document.querySelector('.viral-bar').hidden);
    ok(await barVis(), 'top: sticky bar visible');
    await p.locator('#cel-cta').scrollIntoViewIfNeeded(); await p.waitForTimeout(500);
    ok(!(await barVis()), 'inline CTA in view → sticky bar hidden');
    await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(500);
    ok(await barVis(), 'scroll back top → sticky bar visible again');
    // 인라인 CTA로 만들기 탭 이동 → 유입이 이어짐
    await p.locator('#cel-cta').scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
    await p.click('#cel-cta-make'); await p.waitForTimeout(700);
    ok(/ref=card_refcheck/.test(p.url()) && /#create$/.test(p.url()), 'CTA make navigates with ref + #create: ' + p.url());
    ok((await p.evaluate(() => sessionStorage.getItem('sb_ref'))) === 'card_refcheck', 'ref stored in session');
    // 새 카드 주문 메모·접수에 유입이 찍힌다
    await p.fill('#in-to', '이도윤');
    await p.selectOption('#in-birth-month', '02'); await p.selectOption('#in-birth-day', '14');
    await p.click('#btn-open-upgrade'); await p.waitForSelector('#modal-upgrade:not([hidden])');
    await p.click('#chk-pay-consent'); // v1.1.6: 필수 확인 후에만 메모 복사 버튼이 열린다
    await p.click('#btn-order-memo'); await p.waitForTimeout(1300);
    const memo = await p.evaluate(() => navigator.clipboard.readText());
    ok(/유입: card_refcheck/.test(memo), 'order memo has viral 유입: ' + memo.split('\n').filter((x) => /유입/.test(x)).join(' | '));
    ok(intake.length >= 1 && intake[intake.length - 1].ref === 'card_refcheck', 'intake ref = card_refcheck: ' + (intake.length && intake[intake.length - 1].ref));
    await p.close();
  }
  {
    // localStorage 30일 저장 — 새 탭(세션 없음)에서도 유지 + ?ref= 직접 지정
    const p2 = await ctx.newPage(); watch(p2);
    await p2.goto(BASE); await p2.waitForTimeout(500);
    ok((await p2.evaluate(() => sessionStorage.getItem('sb_ref'))) === 'card_refcheck', 'ref survived new tab (localStorage)');
    const saved = await p2.evaluate(() => JSON.parse(localStorage.getItem('sb_ref_ls') || 'null'));
    ok(saved && saved.r === 'card_refcheck' && typeof saved.t === 'number', 'sb_ref_ls saved with timestamp');
    await p2.goto(BASE + '?ref=insta1#create'); await p2.waitForTimeout(400);
    ok((await p2.evaluate(() => sessionStorage.getItem('sb_ref'))) === 'insta1', 'explicit ?ref=insta1 overrides stored ref');
    const fake = await p2.evaluate(() => { localStorage.setItem('sb_ref_ls', JSON.stringify({ r: 'oldref', t: Date.now() - 31 * 86400000 })); sessionStorage.removeItem('sb_ref'); return true; });
    await p2.goto(BASE + '#create'); await p2.waitForTimeout(400);
    ok(!(await p2.evaluate(() => sessionStorage.getItem('sb_ref'))), 'stored ref older than 30 days expires');
    await p2.close();
  }

  // ── 8) 콘솔 오류 0 ──
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  console.log(pass + '/' + (pass + fail) + ' PASS');
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
