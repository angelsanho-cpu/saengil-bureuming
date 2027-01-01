// 생일부르밍 v1.1.1 E2E — 결제한 카드 보호(수정=PATCH, 옛 링크 DELETE 금지) · 주문 접수에 shortId ·
//                     결제 확인 뒤 409 locked · 티어 바꾸면 메모 다시 복사 · 무료곡 데모 카드 'to' 오류 · 사진 카드 트래커 유지
// 사용법: (저장소 루트에서) python3 -m http.server 8765 &  →  node tests/e2e/v111_e2e.js
// 서버(cards · order-intake)는 page.route 모의 응답으로 대신해 운영 DB 를 건드리지 않는다.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765/';
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; } else { fail++; console.log('FAIL', m); } }

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('sb_create_ui', 'detail'); } catch (e) {} }); // v1.1.9: 기존 흐름은 상세 옵션 모드로 검증
  const cards = {}; const calls = []; const intake = []; let lockCode = '';
  await ctx.route('**/functions/v1/cards**', async (route) => {
    const req = route.request(); const url = new URL(req.url()); const m = req.method();
    calls.push(m + ' ' + (url.searchParams.get('c') || ''));
    if (m === 'POST') {
      const id = 'Ab' + Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 6).padEnd(6, 'x');
      cards[id] = JSON.parse(req.postData() || '{}').payload;
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id, deleteToken: 'tok' }) });
    }
    const c = url.searchParams.get('c');
    if (m === 'PATCH') {
      if (!cards[c]) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not_found"}' });
      cards[c] = JSON.parse(req.postData() || '{}').payload;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: c, updated: true }) });
    }
    if (m === 'DELETE') { delete cards[c]; return route.fulfill({ status: 200, contentType: 'application/json', body: '{"deleted":true}' }); }
    if (cards[c]) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ payload: cards[c], photoUrl: null, songUrl: null }) });
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not_found"}' });
  });
  await ctx.route('**/functions/v1/order-intake**', async (route) => {
    const req = route.request();
    if (req.method() === 'POST') {
      const b = JSON.parse(req.postData() || '{}'); intake.push(b);
      if (b.code === lockCode) return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'locked', status: 'paid', progress: 'producing' }) });
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ ok: true, orderCode: b.code, status: 'pending', progress: 'received' }) });
    }
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false,"error":"not_found"}' });
  });
  await ctx.route('https://smartstore.naver.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<html>store</html>' }));

  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  await page.goto(BASE + '#create');
  await page.waitForTimeout(400);
  ok((await page.locator('.foot-ver').innerText()).trim() === '생일부르밍 v1.1.5', 'footer v1.1.5');

  // ── 1) 무료곡(universal)에서 ‘샘플 곡으로 카드 미리보기’ — 'to' 오류 없이 열림 ──
  await page.click('#btn-open-upgrade');
  await page.waitForSelector('#modal-upgrade:not([hidden])');
  await page.click('#btn-demo-modal');
  await page.waitForTimeout(600);
  ok(!errs.some(e => /reading 'to'/.test(e)), 'demo card no to-error: ' + errs.join(' | '));
  ok(/[?&]demo=/.test(page.url()), 'demo card opened: ' + page.url());

  // ── 2) 카드 만들기 → 주문 메모 → 접수에 shortId ──
  await page.goto(BASE + '#create');
  await page.waitForTimeout(400);
  await page.fill('#in-to', '김서준');
  await page.fill('#in-msg', '첫 사연');
  await page.selectOption('#in-birth-month', '05');
  await page.selectOption('#in-birth-day', '15');
  await page.click('#btn-primary');
  await page.waitForTimeout(1200);
  const id1 = Object.keys(cards)[0];
  ok(!!id1 && (await page.inputValue('#link-out')).endsWith('?c=' + id1), 'short link created: ' + id1);
  await page.click('#btn-open-upgrade');
  await page.waitForSelector('#modal-upgrade:not([hidden])');
  await page.click('#chk-pay-consent'); // v1.1.6: 필수 확인 후에만 메모 복사 버튼이 열린다
  await page.click('#btn-order-memo');
  await page.waitForTimeout(1200);
  const p1 = intake[intake.length - 1];
  ok(p1 && p1.shortId === id1, 'intake carries shortId: ' + (p1 && p1.shortId));
  const code = p1 ? p1.code : '';

  // ── 3) 복사 뒤 티어 바꾸면 결제 버튼에서 메모를 다시 복사 ── (v1.1.2: 시작 티어 = 라이트 → 스탠다드로 바꿔 확인)
  await page.evaluate(() => navigator.clipboard.writeText('old'));
  await page.click('.pay-tier-tab[data-tier="standard"]');
  await page.waitForTimeout(200);
  // v1.1.6: 위에서 이미 결제 전 확인을 체크한 상태(모달을 다시 열지 않음)
  const popP = ctx.waitForEvent('page', { timeout: 4000 }).catch(() => null);
  await page.click('#btn-smartstore');
  const pop = await popP; if (pop) await pop.close();
  await page.waitForTimeout(900);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  ok(/티어: 스탠다드/.test(clip), 'memo re-copied after tier change: ' + clip.split('\n').slice(0, 3).join(' / '));
  await page.click('#modal-upgrade .modal-close').catch(() => {});

  // ── 4) 주문 접수된 카드 수정 → 같은 링크 PATCH, DELETE 없음 ──
  const before = calls.length;
  await page.fill('#in-msg', '고친 사연');
  await page.click('#btn-primary');
  await page.waitForTimeout(1200);
  const after = calls.slice(before);
  console.log('edit calls:', after.join(', '));
  ok(after.includes('PATCH ' + id1), 'edit uses PATCH on same id');
  ok(!after.some(x => x.startsWith('DELETE')), 'no DELETE on edit');
  ok(!after.some(x => x.startsWith('POST')), 'no new card on edit');
  ok((await page.inputValue('#link-out')).endsWith('?c=' + id1), 'link unchanged after edit');
  ok(cards[id1] && cards[id1].msg === '고친 사연', 'server card updated in place');

  // ── 5) PATCH 실패(만료) 시 새 카드 · 주문 접수된 옛 카드는 지우지 않음 ──
  delete cards[id1];
  const b2 = calls.length;
  await page.fill('#in-msg', '두 번째 수정');
  await page.click('#btn-primary');
  await page.waitForTimeout(1500);
  const a2 = calls.slice(b2);
  console.log('expired edit calls:', a2.join(', '));
  ok(a2.some(x => x.startsWith('POST')), 'fallback creates new card when PATCH 404');
  ok(!a2.some(x => x.startsWith('DELETE')), 'ordered card not deleted on fallback');

  // ── 6) 결제 확인 뒤(409 locked) 메모 다시 복사 → 덮어쓰기 없이 잠금 안내 ──
  lockCode = code;
  await page.click('#btn-open-upgrade');
  await page.waitForSelector('#modal-upgrade:not([hidden])');
  await page.click('#chk-pay-consent'); // v1.1.6: 모달을 다시 열면 확인 체크 초기화
  await page.click('#btn-order-memo');
  await page.waitForTimeout(1200);
  const toast = await page.locator('#toast').innerText().catch(() => '');
  ok(/결제 확인된 주문/.test(toast), 'locked toast: ' + toast);
  ok(await page.locator('#order-track-steps li[data-step="producing"]').evaluate(e => e.classList.contains('is-cur')), 'tracker shows server progress when locked');
  await page.click('#modal-upgrade .modal-close').catch(() => {});

  // ── 7) 사진 카드도 새로고침 뒤 같은 카드·트래커 유지 ──
  await page.evaluate(() => {
    const r = JSON.parse(localStorage.getItem('sb_recent_card'));
    r.hasPhoto = true; localStorage.setItem('sb_recent_card', JSON.stringify(r));
  });
  const savedId = await page.evaluate(() => JSON.parse(localStorage.getItem('sb_recent_card')).cardId);
  await page.goto(BASE + '#create');
  await page.waitForTimeout(800);
  await page.click('#btn-recent-edit').catch(() => {});
  await page.waitForTimeout(600);
  ok(await page.evaluate(() => !!document.querySelector('#order-track') && !document.querySelector('#order-track').hidden) || await page.evaluate((id) => !!localStorage.getItem('sb_order_' + id), savedId), 'order info kept for photo card');
  await page.click('#btn-open-upgrade');
  await page.waitForSelector('#modal-upgrade:not([hidden])');
  ok(await page.locator('#order-track').isVisible(), 'tracker visible for restored photo card');
  ok((await page.locator('#order-track-code').innerText()) === code, 'same order code after reload');

  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  console.log(pass + '/' + (pass + fail) + ' PASS');
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
