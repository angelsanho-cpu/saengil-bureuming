// 생일부르밍 v1.1.5 E2E — 이름·사연 가드레일 · 핵심 FAQ 6문항 아코디언 + FAQPage JSON-LD
// 사용법: (저장소 루트에서) python3 -m http.server 8765 &  →  node tests/e2e/v115_e2e.js
// 서버(cards)는 page.route 모의 응답으로 대신해 운영 DB 를 건드리지 않는다.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765/';
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; } else { fail++; console.log('FAIL', m); } }

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('sb_create_ui', 'detail'); } catch (e) {} }); // v1.1.9: 기존 흐름은 상세 옵션 모드로 검증
  let posts = 0;
  await ctx.route('**/functions/v1/cards**', (route) => {
    if (route.request().method() === 'POST') { posts++; return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: 'Gd' + posts + 'xxxxx'.slice(0, 6 - String(posts).length), deleteToken: 'tok' }) }); }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  await page.goto(BASE + '#create');
  await page.waitForTimeout(400);
  ok((await page.locator('.foot-ver').innerText()).trim() === '생일부르밍 v1.1.6', 'footer v1.1.6');

  const toast = async () => (await page.locator('#toast').innerText().catch(() => '')).trim();
  async function tryCreate(to, msg, from) {
    await page.fill('#in-to', to); await page.fill('#in-msg', msg || ''); await page.fill('#in-from', from || '');
    const before = posts;
    await page.click('#btn-primary'); await page.waitForTimeout(500);
    return { created: posts > before, toast: await toast() };
  }

  // ── 1) 이름: 이모지·특수문자 자동 제거 + 안내 ──
  await page.fill('#in-to', '지민🎂★');
  ok((await page.inputValue('#in-to')) === '지민', 'emoji/symbol stripped from name: ' + await page.inputValue('#in-to'));
  ok(/이모지·특수문자/.test(await page.locator('#hint-to').innerText()), 'strip hint shown');
  await page.fill('#in-from', '수아💕');
  ok((await page.inputValue('#in-from')) === '수아', 'emoji stripped from sender');
  // ── 2) 영어 닉네임 → 한글 발음 안내 ──
  await page.fill('#in-to', 'Jenny');
  ok(/한글 발음/.test(await page.locator('#hint-to').innerText()), 'latin name pronunciation tip');
  ok(await page.locator('#hint-to').evaluate(e => e.classList.contains('is-warn')), 'hint warn style');
  // ── 3) 받침 이름 → 기존 호칭 안내 ──
  await page.fill('#in-to', '김서준');
  ok(/서준아/.test(await page.locator('#hint-to').innerText()), 'batchim name normal hint: ' + await page.locator('#hint-to').innerText());

  // ── 4) 차단: 자음만 이름 · 쪼갠 욕설 · 붙여넣은 가사 · 링크 ──
  let r = await tryCreate('ㅈㅁ', '', '');
  ok(!r.created && /완성된 글자/.test(r.toast), 'jamo-only name blocked: ' + r.toast);
  r = await tryCreate('지민', '생일 축하해 씨 발', '');
  ok(!r.created && /쓸 수 없는 표현/.test(r.toast), 'spaced profanity blocked: ' + r.toast);
  r = await tryCreate('지민', '[Chorus]\n너를 사랑해', '');
  ok(!r.created && /저작권/.test(r.toast), 'pasted lyrics blocked: ' + r.toast);
  r = await tryCreate('지민', '후렴: 오늘 밤 주인공은 나야 나', '');
  ok(!r.created && /저작권/.test(r.toast), 'korean lyric marker blocked');
  r = await tryCreate('지민', '여기 들어가 봐 https://example.com', '');
  ok(!r.created && /링크/.test(r.toast), 'link blocked: ' + r.toast);
  // ── 5) 정상 문장은 통과 (‘시발점’ 같은 낱말 오탐 없음) ──
  r = await tryCreate('Jenny', '올해가 새로운 시발점이 되길! 생일 축하해 🎉', '수아');
  ok(r.created, 'normal message passes (no false positive): ' + r.toast);

  // ── 6) FAQ 아코디언 6문항 + JSON-LD 일치 ──
  const qs = await page.locator('#faq .faq-item summary').allInnerTexts();
  ok(qs.length === 6, 'faq 6 items: ' + qs.length);
  const ld = await page.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')].map(s => JSON.parse(s.textContent)).find(j => j['@type'] === 'FAQPage'));
  ok(!!ld && ld.mainEntity.length === 6, 'FAQPage JSON-LD 6 questions');
  if (ld) {
    const screenQ = qs.map(q => q.replace(/^Q\.\s*/, '').replace(/▾/g, '').trim());
    ok(ld.mainEntity.every((m, i) => m.name === screenQ[i]), 'JSON-LD questions match screen');
    const answers = await page.locator('#faq .faq-item p').allTextContents();
    ok(ld.mainEntity.every((m, i) => m.acceptedAnswer.text === answers[i].trim()), 'JSON-LD answers match screen');
    const all = JSON.stringify(ld);
    ok(/24시간/.test(all) && /2,900원/.test(all) && /3개월/.test(all) && /2회/.test(all) && /1회 무료/.test(all) && /90일/.test(all), 'faq facts match v1.1.4');
    ok(!new RegExp('\\uac10\\uc131\\uc57d\\uad6d|\\uc57d\\uad6d').test(all), 'no pharmacy name in faq');
  }
  await page.locator('#faq .faq-item summary').first().click();
  ok(await page.locator('#faq .faq-item').first().evaluate(e => e.open), 'accordion opens');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal overflow');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  console.log(pass + '/' + (pass + fail) + ' PASS');
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
