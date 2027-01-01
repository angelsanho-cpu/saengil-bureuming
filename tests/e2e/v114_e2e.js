// 생일부르밍 v1.1.4 E2E — 300점 재채점 공통 감점 보완
//   ① 결제 전 주문번호(SB-…)·진행 트래커 숨김 — 주문 메모 복사(주문 시작) 뒤에만 표시
//   ② 환불·수정 문구 통일 — 제작 시작(가사 확인 요청 시점) 전 전액 환불 / 뒤 단순 변심 불가 / 하자 3개월 / 가사 무료 수정 2회 ≠ 완성곡 1회 무료 재생성
//      · 전자상거래법 제17조 제2항 제5호·제6호 고지 + 결제 전 확인(필수) 체크
//   ③ 처리방침 법정 기재사항(파기 절차·방법 · 안전성 확보 조치 · 수집 거부 시 불이익 · 국외 이전 · 만 14세 미만 · ?card= 예외) · 판매자 정보 한 줄
//   ④ 44px 미만 버튼 2곳(.btn-mini · .order-track-btn) min-height 44px
//   ⑤ robots.txt · sitemap.xml · 첫 화면 반복 안내 박스 제거 · alt 보강 · h1 1개 · og.png 300KB 이하
// 사용법: (저장소 루트에서) 로컬 정적 서버 8765 → node tests/e2e/v114_e2e.js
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
  const cards = {}; const intake = [];
  await ctx.route('**/functions/v1/cards**', async (route) => {
    const req = route.request(); const url = new URL(req.url()); const m = req.method(); const c = url.searchParams.get('c');
    if (m === 'POST') {
      const id = 'V' + Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 7).padEnd(7, 'x');
      cards[id] = JSON.parse(req.postData() || '{}').payload;
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id, deleteToken: 'tok' }) });
    }
    if (m === 'PATCH') {
      if (!cards[c]) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not_found"}' });
      cards[c] = JSON.parse(req.postData() || '{}').payload;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: c, updated: true }) });
    }
    if (m === 'DELETE') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"deleted":true}' });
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

  // ── 0) 버전 · 캐시 버스팅 ──
  const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '../../style.css'), 'utf8');
  ok(/생일부르밍 v1\.1\.5/.test(html), 'footer static v1.1.5');
  ok(/app\.js\?v=42/.test(html), 'app.js cache-bust v42');
  ok(/style\.css\?v=31/.test(html), 'style.css cache-bust v31');

  // ── ⑤ 정적 SEO·접근성 자산 ──
  const robots = fs.readFileSync(path.join(__dirname, '../../robots.txt'), 'utf8');
  ok(/User-agent:\s*\*/.test(robots) && /Allow:\s*\//.test(robots), 'robots.txt: allow all');
  ok(/Sitemap:\s*https:\/\/angelsanho-cpu\.github\.io\/saengil-bureuming\/sitemap\.xml/.test(robots), 'robots.txt: sitemap URL');
  ok(/Disallow:\s*\/\*\?c=/.test(robots), 'robots.txt: short card links disallowed');
  const sm = fs.readFileSync(path.join(__dirname, '../../sitemap.xml'), 'utf8');
  ok(/<urlset[^>]+sitemaps\.org\/schemas\/sitemap\/0\.9/.test(sm) && /<loc>https:\/\/angelsanho-cpu\.github\.io\/saengil-bureuming\/<\/loc>/.test(sm), 'sitemap.xml: home URL');
  ok(/<lastmod>2026-12-27<\/lastmod>/.test(sm), 'sitemap.xml: lastmod');
  ok(/<link rel="sitemap" type="application\/xml" href="sitemap\.xml">/.test(html), 'index: sitemap link');
  const ogBuf = fs.readFileSync(path.join(__dirname, '../../og.png'));
  ok(ogBuf.length <= 300 * 1024, 'og.png <= 300KB: ' + Math.round(ogBuf.length / 1024) + 'KB');
  ok(ogBuf.slice(1, 4).toString() === 'PNG' && ogBuf.readUInt32BE(16) === 1200 && ogBuf.readUInt32BE(20) === 630, 'og.png PNG 1200x630');
  ok(/\.btn-mini\{[^}]*height:44px/.test(css) && /\.btn-mini\{[^}]*min-height:44px/.test(css), 'css: .btn-mini base 44px + min-height');
  ok(/\.order-track-btn\{[^}]*min-height:44px/.test(css), 'css: .order-track-btn min-height 44px');
  ok(!/<img[^>]*alt=""/.test(html), 'html: no empty alt images');
  ok((html.match(/<h1\b/g) || []).length === 1, 'html: single h1: ' + (html.match(/<h1\b/g) || []).length);
  ok(!/id="hero-seam"/.test(html), 'html: duplicate hero box removed');

  // ── 1) 랜딩 — 샘플 듣기가 위로 · 반복 안내 1곳 · h1 1개 · alt 채움 ──
  const page = await ctx.newPage(); watch(page);
  await page.goto(BASE); await page.waitForTimeout(500);
  ok((await page.locator('.foot-ver').innerText()).trim() === '생일부르밍 v1.1.5', 'footer v1.1.5');
  ok(await page.locator('h1').count() === 1, 'DOM: one h1 (receive title is h2)');
  const altEmpty = await page.evaluate(() => Array.from(document.querySelectorAll('img')).filter((i) => !(i.getAttribute('alt') || '').trim()).length);
  ok(altEmpty === 0, 'DOM: no image with empty alt: ' + altEmpty);
  ok((await page.locator('.foot-seller').innerText()).includes('판매자 정보는 스마트스토어 상품페이지를 참고'), 'footer: seller info line');
  const heroFreeN = await page.evaluate(() => {
    const t = document.querySelector('.hero').innerText;
    return (t.match(/범용곡/g) || []).length;
  });
  ok(heroFreeN <= 2, 'hero: free/paid notice not tripled: 범용곡 x' + heroFreeN);
  const sampleTop = await page.evaluate(() => Math.round(document.querySelector('#sample-list .sample-play').getBoundingClientRect().top));
  ok(sampleTop < 844 && sampleTop <= 720, 'first sample play lifted into first screen (v1.1.3 was 797): top=' + sampleTop);
  ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'landing: no h-scroll 390');

  // ── 2) 카드 만들기 — ‘카드 내용 수정’ 용어 분리 · .btn-mini 44px ──
  await page.click('#tabbtn-create'); await page.waitForTimeout(300);
  const editTxt = (await page.locator('#edit-panel').innerText()).replace(/\s+/g, ' ');
  ok(/카드 내용 수정/.test(editTxt) && /카드 수정 \+1회/.test(editTxt), 'edit panel renamed to card edit: ' + editTxt.slice(0, 80));
  ok(!/무료 수정/.test(editTxt), 'edit panel no longer says 무료 수정');
  ok(!/무료 수정/.test(await page.locator('#tab-create').innerText()), 'create tab: no 무료 수정 wording');
  const miniGeo = await page.locator('#btn-share-mini').evaluate((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { h: Math.round(r.height), mh: cs.minHeight }; });
  ok(miniGeo.h >= 44 && miniGeo.mh === '44px', '.btn-mini >= 44px: ' + JSON.stringify(miniGeo));
  ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'create: no h-scroll 390');

  // ── 3) 결제 전 주문번호·트래커 숨김 → 복사 뒤 표시 ──
  await page.fill('#in-to', '박하늘'); await page.fill('#in-from', '지온'); await page.fill('#in-msg', '생일 축하해');
  await page.selectOption('#in-birth-month', '06'); await page.selectOption('#in-birth-day', '12');
  await page.click('#btn-primary'); await page.waitForTimeout(1200);
  const cid = await page.evaluate(() => (JSON.parse(localStorage.getItem('sb_recent_card') || '{}').cardId) || '');
  ok(!!cid, 'card created: ' + cid);
  await page.click('#btn-open-upgrade'); await page.waitForSelector('#modal-upgrade:not([hidden])'); await page.waitForTimeout(250);
  ok(await page.locator('#order-track').isHidden(), 'before copy: order tracker hidden');
  const preTxt = await page.locator('#pay-order-preview').innerText();
  ok(!/SB-\d{4}/.test(preTxt), 'before copy: no SB- order code in preview: ' + preTxt);
  ok(/주문번호는 메모 복사 뒤 표시/.test(preTxt), 'before copy: preview explains code appears after copy');
  const ord0 = await page.evaluate((id) => JSON.parse(localStorage.getItem('sb_order_' + id) || 'null'), cid);
  ok(!ord0 || ord0.ordered !== true, 'before copy: stored order not marked ordered');

  // ── 4) 환불·수정 문구 · 결제 전 확인(필수) ──
  const pol = (await page.locator('#pay-policy').innerText()).replace(/\s+/g, ' ');
  ok(/제작 시작\(가사 확인 요청 시점\)/.test(pol) && /전액 환불/.test(pol) && /단순 변심 환불 불가/.test(pol), 'policy: 제작 시작 전 전액 환불 / 뒤 단순 변심 불가');
  ok(/하자/.test(pol) && /3개월/.test(pol), 'policy: 하자 3개월');
  ok(/가사 무료 수정 2회/.test(pol) && /완성곡 1회 무료 재생성/.test(pol) && /서로 다른 혜택/.test(pol), 'policy: 가사 수정 2회 vs 완성곡 재생성 1회 구분');
  ok(!/완성된 뒤 단순 변심/.test(await page.locator('#modal-upgrade').innerText()), 'old "완성된 뒤" wording gone');
  const fine = (await page.locator('#pay-fine').innerText()).replace(/\s+/g, ' ');
  ok(/완성곡을 1회 무료로/.test(fine) && /가사 무료 수정 2회와는 다른/.test(fine), 'pay-fine wording: ' + fine.slice(0, 70));
  const cons = (await page.locator('#pay-consent-box').innerText()).replace(/\s+/g, ' ');
  ok(await page.locator('#pay-consent-box').isVisible() && /결제 전 확인\(필수\)/.test(cons) && /제17조 제2항 제5호·제6호/.test(cons), 'consent label: ' + cons.slice(0, 80));
  let pop = 0; page.on('popup', () => pop++);
  await page.click('#btn-smartstore'); await page.waitForTimeout(500);
  ok(pop === 0 && await page.locator('#modal-upgrade').isVisible(), 'consent unchecked → smartstore blocked');
  ok(/필수 확인에 동의한 후 진행할 수 있어요/.test(await page.locator('#toast').innerText()), 'consent unchecked → toast: ' + await page.locator('#toast').innerText());
  ok(await page.locator('#btn-order-memo').isDisabled() && (await page.getAttribute('#btn-smartstore', 'aria-disabled')) === 'true', 'consent unchecked → order buttons locked (v1.1.6)');
  ok(await page.locator('#pay-consent-gate').isVisible(), 'consent unchecked → gate notice visible (v1.1.6)');
  ok(await page.evaluate(() => document.activeElement && document.activeElement.id) === 'chk-pay-consent', 'consent unchecked → focus checkbox');
  ok(await page.locator('#order-track').isHidden(), 'blocked click: tracker still hidden');

  // 체크 후 복사 → 그때 주문번호·트래커 표시
  await page.click('#chk-pay-consent');
  await page.click('#btn-order-memo'); await page.waitForTimeout(1100);
  const memo = await page.evaluate(() => navigator.clipboard.readText());
  const codeM = /주문코드: (SB-\d{4}-[A-HJ-NP-Z2-9]{4})/.exec(memo);
  ok(!!codeM, 'memo has order code');
  ok(await page.locator('#order-track').isVisible(), 'after copy: tracker visible');
  ok((await page.locator('#order-track-code').innerText()) === (codeM && codeM[1]), 'tracker code = memo code');
  const postTxt = await page.locator('#pay-order-preview').innerText();
  ok(/주문코드 SB-/.test(postTxt), 'after copy: preview shows order code: ' + postTxt.slice(0, 60));
  ok(await page.evaluate((id) => (JSON.parse(localStorage.getItem('sb_order_' + id) || '{}')).ordered === true, cid), 'after copy: stored order marked ordered');
  ok(intake.some((x) => x.code === (codeM && codeM[1])), 'after copy: order intake posted');
  const trGeo = await page.evaluate(() => { const t = document.getElementById('order-track'); const r = t.getBoundingClientRect(); return { hidden: t.hidden, top: Math.round(r.top), bottom: Math.round(r.bottom), ih: innerHeight }; });
  ok(!trGeo.hidden && trGeo.top >= 0 && trGeo.bottom <= trGeo.ih, 'tracker above the fold after copy: ' + JSON.stringify(trGeo));
  const trBtn = await page.locator('#btn-order-track').evaluate((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { h: Math.round(r.height), mh: cs.minHeight }; });
  ok(trBtn.h >= 44 && trBtn.mh === '44px', '.order-track-btn >= 44px: ' + JSON.stringify(trBtn));
  ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'modal: no h-scroll 390');

  // 닫았다가 다시 열면 — 주문한 카드는 트래커 유지, 확인 체크는 새로
  await page.click('#modal-upgrade .modal-close'); await page.waitForTimeout(150);
  await page.click('#btn-open-upgrade'); await page.waitForSelector('#modal-upgrade:not([hidden])'); await page.waitForTimeout(250);
  ok(await page.locator('#order-track').isVisible(), 'reopen after copy: tracker still visible');
  ok(await page.evaluate(() => document.getElementById('chk-pay-consent').checked) === false, 'reopen: consent checkbox reset');
  await page.click('#chk-pay-consent');
  const popP = page.waitForEvent('popup', { timeout: 4000 }).catch(() => null);
  await page.click('#btn-smartstore');
  const pp = await popP; if (pp) await pp.close();
  ok(!!pp, 'consent checked → smartstore opens');
  await page.click('#modal-upgrade .modal-close').catch(() => {});
  await page.close();

  // ── 3-b) 카드가 없을 때도 결제 전에는 트래커·주문번호 0 ──
  {
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#create'); await p.waitForTimeout(400);
    await p.fill('#in-to', '최유나');
    await p.selectOption('#in-birth-month', '02'); await p.selectOption('#in-birth-day', '20');
    await p.click('#btn-open-upgrade'); await p.waitForSelector('#modal-upgrade:not([hidden])'); await p.waitForTimeout(250);
    ok(await p.locator('#order-track').isHidden(), 'no card before order: tracker hidden');
    ok(!/SB-\d{4}/.test(await p.locator('#pay-order-preview').innerText()), 'no card before order: no SB- code');
    // 확인 체크 없이 결제하기 → 카드·메모가 만들어지지 않고 막힌다
    let pop3 = 0; p.on('popup', () => pop3++);
    await p.click('#btn-smartstore'); await p.waitForTimeout(400);
    ok(pop3 === 0 && await p.locator('#order-track').isHidden(), 'no consent: no auto-create / no tracker');
    ok(/필수 확인에 동의한 후 진행할 수 있어요/.test(await p.locator('#toast').innerText()), 'no consent: toast asks to check');
    // 체크 후 첫 클릭 → 카드·메모 준비(이동은 한 번 더), 그때 트래커 표시
    await p.click('#chk-pay-consent');
    await p.click('#btn-smartstore'); await p.waitForTimeout(1600);
    ok(pop3 === 0, 'after consent: first click prepares, no popup');
    ok(await p.locator('#order-track').isVisible(), 'after consent: tracker appears once order starts');
    ok(/주문코드 SB-/.test(await p.locator('#pay-order-preview').innerText()), 'after consent: preview shows order code');
    await p.close();
  }

  // ── 5) 법적 고지 — 처리방침·약관·환불 ──
  {
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE); await p.waitForTimeout(400);
    await p.click('.foot-legal-btn[data-legal="refund"]'); await p.waitForSelector('#modal-legal:not([hidden])'); await p.waitForTimeout(150);
    const refund = (await p.locator('#legal-refund').innerText()).replace(/\s+/g, ' ');
    ok(/제작 시작 전/.test(refund) && /가사 확인을 요청드리는 시점/.test(refund) && /단순 변심/.test(refund), 'refund: 제작 시작 기준');
    ok(/제17조 제2항 제5호·제6호/.test(refund) && /시행령 제21조/.test(refund), 'refund: 제17조 제2항 제5호·제6호 + 시행령 제21조');
    ok(/하자/.test(refund) && /3개월 이내/.test(refund) && /제17조 제3항/.test(refund), 'refund: 하자 3개월');
    ok(/가사 무료 수정 2회/.test(refund) && /완성곡 1회 무료 재생성/.test(refund) && /다른 혜택/.test(refund), 'refund: 가사 수정 2회/재생성 1회 구분');
    ok(/판매자 정보.*스마트스토어 상품페이지를 참고/.test(refund), 'refund: seller info line');
    await p.click('.legal-tab[data-legal-tab="privacy"]'); await p.waitForTimeout(150);
    const pv = (await p.locator('#legal-privacy').innerText()).replace(/\s+/g, ' ');
    ok(/파기 절차·방법/.test(pv) && /복구할 수 없는 방법/.test(pv) && /10일 이내/.test(pv), 'privacy: 파기 절차·방법');
    ok(/안전성 확보 조치/.test(pv) && /서명 URL/.test(pv) && /해시로 저장/.test(pv) && /HTTPS/.test(pv), 'privacy: 안전성 확보 조치');
    ok(/수집 거부 권리와 불이익/.test(pv) && /거부할 권리/.test(pv) && /제한됩니다/.test(pv), 'privacy: 수집 거부 시 불이익');
    ok(/국외 이전/.test(pv) && /Supabase Inc\.\(미국 법인\)/.test(pv) && /서울 리전\(ap-northeast-2\)/.test(pv), 'privacy: 국외 이전 Supabase Inc.(미국)·서울 리전');
    ok(/만 14세 미만/.test(pv) && /법정대리인/.test(pv), 'privacy: 만 14세 미만 기준');
    ok(/\?card=/.test(pv) && /서버에서 지울 수 없/.test(pv), 'privacy: ?card= legacy deletion exception');
    ok(/시행일: 2026년 12월 27일/.test(pv), 'privacy: effective 2026-12-27');
    const banned = ['\ucd5c\uc0b0\ud638', '\uac10\uc131\uc57d\uad6d', '\ubc0d\uae30\uc801']; // 정적 보안 점검과 같은 비식별화 문자열(글자 그대로 두지 않는다)
    ok(banned.every((w) => !(pv + refund).includes(w)), 'legal: no real name / pharmacy / brand');
    await p.click('.legal-tab[data-legal-tab="terms"]'); await p.waitForTimeout(150);
    const terms = (await p.locator('#legal-terms').innerText()).replace(/\s+/g, ' ');
    ok(/제7조 \(판매자 정보\)/.test(terms) && /스마트스토어 상품페이지를 참고/.test(terms), 'terms: seller info clause');
    ok(/가사 무료 수정 2회/.test(terms) && /완성곡 1회 무료 재생성/.test(terms), 'terms: aligned remedy wording');
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    ok(await p.locator('#modal-legal').isHidden(), 'legal modal closes on Escape');
    await p.close();
  }

  // ── 6) 360px 좁은 화면 가로 넘침 0 ──
  {
    const c2 = await browser.newContext({ viewport: { width: 360, height: 800 } });
    const p = await c2.newPage(); watch(p);
    await p.goto(BASE); await p.waitForTimeout(400);
    ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 360, '360 landing: no h-scroll');
    await p.click('#tabbtn-create'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 360, '360 create: no h-scroll');
    await p.click('#btn-open-upgrade'); await p.waitForSelector('#modal-upgrade:not([hidden])'); await p.waitForTimeout(250);
    ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 360, '360 modal: no h-scroll');
    await c2.close();
  }

  // ── 8) 콘솔 오류 0 ──
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  console.log(pass + '/' + (pass + fail) + ' PASS');
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
