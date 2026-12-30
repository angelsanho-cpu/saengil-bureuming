/* ══════════════════════════════════════════════════════════════════
   생일부르밍 · vocative.js — 호칭(부르는 말) 판별
   이름 끝에 '아/야'를 붙일지 정한다. 브라우저(window.Vocative)와 Node(require) 양쪽에서 쓴다.

   규칙 (앞에서부터 순서대로)
   1) 끝의 문장부호·공백 제거          "지민!" → "지민"
   2) 호칭으로 끝나면 그대로            "상현오빠" "엄마" "선생님" "상현씨" → 그대로
      · 1글자 호칭(형·님·씨·쌤)은 앞에 2글자 이상 있을 때만 호칭으로 본다
        → "태형" "준형" 같은 2글자 이름은 이름으로 보고 "태형아"
      · '형'으로 끝나는 3글자인데 첫 글자가 흔한 성씨면 성+이름으로 본다 → "김준형아"
   3) 애칭 꼬리(쓰·찡·띠·꿍·뿡)로 끝나면 그대로   "상현쓰" → 그대로
   4) 이미 '아/야'가 붙어 있으면 중복하지 않는다  "상현아" "하루야" → 그대로
      · 받침과 맞을 때만(받침+아 / 받침 없음+야), 3글자 이상일 때만
        → "수아" "은아" "지아" 같은 이름은 이름으로 보고 "수아야" "은아야"
   5) '받침 있는 이름+이'("지민이")는 "지민아"로 바꾼다 (3글자 이상)
   6) 나머지: 마지막 한글 음절에 받침이 있으면 '아', 없거나 한글이 아니면 '야'
      "지민아" "민지야" "라온아" "준아" "Emma야"
   7) (v0.9.0) 성+이름 3글자(첫 글자가 흔한 성씨)는 성을 떼고 부른다  "김영희" → "영희야" "김준형" → "준형아"
   · possessive(): 부르는 말에 '의'를 바로 붙이지 않는다  "서준" → "서준이의" "수아" → "수아의" "엄마" → "엄마의"
   ══════════════════════════════════════════════════════════════════ */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Vocative = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TRAIL = /[^0-9A-Za-z\uAC00-\uD7A3]+$/g;

  // 호칭: 길이가 긴 것부터 검사한다 (할아버지 > 아버지 > 아빠)
  const TITLES_LONG = [
    '할아버지', '할머니', '선생님', '아버지', '어머니', '외할머니', '외할아버지',
    '오빠', '언니', '누나', '엄마', '아빠', '이모', '고모', '삼촌', '외삼촌', '숙모', '이모부', '고모부',
    '선배', '선배님', '팀장님', '부장님', '과장님', '대리님', '사장님', '원장님', '교수님', '목사님', '약사님',
    '형님', '누님', '언냐', '오라버니', '여보', '자기', '당신', '동생', '막내', '친구', '할매', '할배', '쌤'
  ].sort((a, b) => b.length - a.length);
  // 1글자 호칭: 앞에 2글자 이상 있을 때만 호칭으로 본다 (태형·준형·하님 오인 방지)
  const TITLES_ONE = ['형', '님', '씨'];
  // 애칭 꼬리: 앞에 2글자 이상 있을 때만
  const NICK_TAILS = ['쓰', '찡', '띠', '꿍', '뿡'];
  // 흔한 성씨(3글자 '성+이름' 판별용). '상'처럼 드문 성은 넣지 않는다 → "상현형"은 호칭으로 본다
  const SURNAMES = '김이박최정강조윤장임한오서신권황안송류전홍고문양손배백허유남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예봉경'.split('');

  function isHangul(c) { const k = c.charCodeAt(0); return k >= 0xAC00 && k <= 0xD7A3; }
  function syllableHasBatchim(c) { return isHangul(c) && ((c.charCodeAt(0) - 0xAC00) % 28) !== 0; }

  function strip(name) { return String(name == null ? '' : name).trim().replace(TRAIL, ''); }

  function hasBatchim(str) {
    const s = strip(str);
    if (!s) return false;
    return syllableHasBatchim(s.charAt(s.length - 1));
  }

  function looksLikeFullName(s) {
    // 한글 3글자 + 첫 글자가 흔한 성씨 → 성+이름
    return s.length === 3 && /^[\uAC00-\uD7A3]{3}$/.test(s) && SURNAMES.indexOf(s.charAt(0)) >= 0;
  }

  function endsWithTitle(s) {
    for (let i = 0; i < TITLES_LONG.length; i++) {
      const t = TITLES_LONG[i];
      if (s === t) return true;
      if (s.length > t.length && s.slice(-t.length) === t) return true;
    }
    const last = s.charAt(s.length - 1);
    if (TITLES_ONE.indexOf(last) >= 0) {
      if (s.length === 1) return true;            // "형" 단독
      // "님·씨"는 이름 끝 글자로 거의 안 쓰여 3글자 이상이면 호칭 ("지민님", "상현씨")
      // "형"은 이름 끝 글자로 흔해서 성+이름("김준형")이면 이름으로 본다 ("상현형"은 호칭)
      if (s.length >= 3 && (last !== '형' || !looksLikeFullName(s))) return true;
    }
    return false;
  }

  function endsWithNickTail(s) {
    return s.length >= 3 && NICK_TAILS.indexOf(s.charAt(s.length - 1)) >= 0;
  }

  function alreadyVocative(s) {
    if (s.length < 3) return false;
    const last = s.charAt(s.length - 1);
    const prev = s.charAt(s.length - 2);
    if (!isHangul(prev)) return false;
    if (last === '아') return syllableHasBatchim(prev);
    if (last === '야') return !syllableHasBatchim(prev);
    return false;
  }

  /**
   * 부르는 말과 판별 근거를 돌려준다.
   * @returns {{call:string, base:string, suffix:string, kind:string}}
   *   kind: empty | title | nickname | already | i-form | batchim | open | latin
   */
  function resolveCallName(name) {
    let s = strip(name);
    if (!s) return { call: '', base: '', suffix: '', kind: 'empty' };
    // 성+이름 3글자 → 이름 2글자로 부른다 (호칭·애칭·이미 붙은 아/야는 아래 규칙이 먼저 판단하도록 그대로 둔다)
    if (looksLikeFullName(s) && !endsWithTitle(s) && !endsWithNickTail(s) && !alreadyVocative(s) &&
        !(s.charAt(2) === '이' && syllableHasBatchim(s.charAt(1)))) s = s.slice(1); // '지민이'(이-형)는 성으로 보지 않는다
    if (endsWithTitle(s)) return { call: s, base: s, suffix: '', kind: 'title' };
    if (endsWithNickTail(s)) return { call: s, base: s, suffix: '', kind: 'nickname' };
    if (alreadyVocative(s)) return { call: s, base: s.slice(0, -1), suffix: s.slice(-1), kind: 'already' };
    if (s.length >= 3 && s.charAt(s.length - 1) === '이' && syllableHasBatchim(s.charAt(s.length - 2))) {
      const base = s.slice(0, -1);
      return { call: base + '아', base: base, suffix: '아', kind: 'i-form' };
    }
    const last = s.charAt(s.length - 1);
    if (!isHangul(last)) return { call: s + '야', base: s, suffix: '야', kind: 'latin' };
    if (syllableHasBatchim(last)) return { call: s + '아', base: s, suffix: '아', kind: 'batchim' };
    return { call: s + '야', base: s, suffix: '야', kind: 'open' };
  }

  function callName(name) { return resolveCallName(name).call; }

  // '~의' 꼴: 받침 있는 이름은 '이'를 붙인 꼴에 '의' ("서준이의 올해"), 받침 없는 이름·호칭·영문은 그대로 ("수아의", "엄마의")
  function possessive(name) {
    const r = resolveCallName(name);
    if (r.kind === 'empty') return '';
    if (r.kind === 'title' || r.kind === 'nickname' || r.kind === 'latin' || r.kind === 'open') return r.base + '의';
    if (r.kind === 'already' && r.suffix === '야') return r.base + '의';
    return r.base + '이의'; // batchim · i-form · already(아)
  }

  // 이/가 조사 (보내는 사람 표기용): 수아 → 수아가 / 지훈 → 지훈이
  function josaIga(name) { return hasBatchim(name) ? '이' : '가'; }

  /* ───────────── v1.1.7: 존칭 문장·조사 일관성 ─────────────
     닷뚜기 재검수 지적: '테스트님가', '테스트님, 생일 축하해!', 본문 '너' 가 남았던 것을 한 곳에서 정한다. */
  const POLITE_TITLES = /^(?:엄마|아빠|어머니|아버지|할머니|할아버지|외할머니|외할아버지|이모|고모|삼촌|외삼촌|숙모|이모부|고모부|부모님|선생님|교수님|원장님|사장님|부장님|팀장님|과장님|대리님|목사님|약사님|형님|누님|선배님)$/;
  // 존댓말을 쓰는 호칭인지 (…님·…씨, 엄마·아빠·선생님 등)
  function isPoliteCall(call) {
    const c = strip(call);
    if (!c) return false;
    if (/(님|씨)$/.test(c)) return true;
    return POLITE_TITLES.test(c);
  }
  // '에게' 대신 '께'를 쓸 호칭인지 (테스트님 → 테스트님께 / 수아 → 수아에게)
  function dative(call) {
    const c = strip(call);
    return /(님|씨)$/.test(c) ? '께' : '에게';
  }
  // 미리보기 카드 제목: 테스트야 → '생일 축하해, 테스트야!' / 테스트님 → '테스트님, 생일 축하해요!'
  function greetingPreview(call) {
    const c = strip(call);
    return isPoliteCall(c) ? c + ', 생일 축하해요!' : '생일 축하해, ' + c + '!';
  }
  // 축하 화면·문서 제목: 테스트야 → '테스트야, 생일 축하해!' / 테스트님 → '테스트님, 생일 축하해요!'
  function greetingLine(call) {
    const c = strip(call);
    return c + (isPoliteCall(c) ? ', 생일 축하해요!' : ', 생일 축하해!');
  }
  function greetingTitle(call) { return greetingLine(call) + ' 🎂'; }
  function greetingShare(call) {
    const c = strip(call);
    return c + (isPoliteCall(c) ? ' 생일 축하해요! 🎂' : ' 생일 축하해! 🎂');
  }
  function greetingLyric(call) {
    const c = strip(call);
    return (isPoliteCall(c) ? '생일 축하해요, ' : '생일 축하해, ') + c + '! 🎉';
  }
  // 사연을 비워 둔 미리보기의 기본 한 줄 — 존칭이면 존댓말로
  function defaultMessage(call) {
    const c = strip(call) || '친구';
    if (isPoliteCall(c)) return '오늘 하루는 ' + c + josaIga(c) + ' 제일 빛나는 날이에요! 🎂';
    return '오늘 하루는 네가 제일 빛나는 날이야! 🎂';
  }

  return {
    resolveCallName: resolveCallName, callName: callName, possessive: possessive, hasBatchim: hasBatchim, josaIga: josaIga,
    isPoliteCall: isPoliteCall, dative: dative, greetingPreview: greetingPreview, greetingLine: greetingLine,
    greetingTitle: greetingTitle, greetingShare: greetingShare, greetingLyric: greetingLyric, defaultMessage: defaultMessage
  };
});
