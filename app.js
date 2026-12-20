/* ══════════════════════════════════════════════════════════════════
   생일부르밍 v0.4.0 · app.js — B안(샘플 미리듣기 + 유료 AI 맞춤곡 전용)
   백엔드 없이 URL 파라미터(Base64) 로만 동작하는 생일 노래 카드 앱
   - 랜딩 : 로그인·결제 없이 완성곡 샘플 3곡(연인·찐친·부모님) 미리듣기 + 카드 연출 체험
   - 만들기 모드 : 이름·보내는 사람·생일(월·일)·사연(1~3줄)·노래 분위기(샘플 3곡)·테마(5종)·사진 1장·파티 스티커
                   → 미리듣기 → 선물 링크 (지금은 샘플 곡으로 카드가 완성됨)
   - 유료 티어 : 라이트 2,900원 / 스탠다드 4,900원 ⭐추천 / 프리미엄 9,900원
                 → 결제 모달(테스트 결제 E2E 기본 · 토스페이 키 등록 시 토스 결제창) · 내 주문 찾기 · 샘플 곡으로 카드 미리보기
   - 받는 사람 모드 : ?card=… / ?demo=… / ?to=… 로 진입 → 1탭 봉투 열기 → 무료 감상 + "나도 만들어 보내기"
   - 오디오 : 샘플 곡 MP3 3종(약 50초)을 처음부터 끝까지 자연스럽게 재생 (이름 클립 합성 없음)
              구버전(v0.1~v0.3) 링크의 템플릿 곡 2종은 호환용으로만 유지
              (MP3 로드 실패 시 Web Audio API '생일 축하' 멜로디 폴백)
   - v0.3 킥 : 커스텀 생일 파티 — 포근 케이크 테마 · 사진 폴라로이드/드리프트 흑백 스냅샷 ·
                촛불 불어 끄기(마이크 + 터치) · 올해의 생일 포춘 · 축하 팡팡!
   ══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ───────────── 기본 도우미 ───────────── */
  const $ = (id) => document.getElementById(id);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  // 호칭·받침 판별은 vocative.js(window.Vocative)로 분리 — 호칭(오빠·엄마·선생님)·애칭(쓰·찡)은 그대로,
  // 이미 붙은 '아/야' 중복 방지, '태형·준형'처럼 '형'으로 끝나는 이름 오인 방지 (tests/vocative.test.js)
  const V = window.Vocative;
  function callName(name) { return V.callName(name); }
  function josaIga(name) { return V.josaIga(name); }

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }
  function clean(v) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ''); }
  // 사연(1~3줄): 줄바꿈만 남기고 최대 3줄·180자로 다듬는다
  function normalizeMsg(raw) {
    let s = String(raw == null ? '' : raw).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '');
    let truncated = false;
    const lines = s.split('\n');
    if (lines.length > 3) { s = lines.slice(0, 3).join('\n'); truncated = true; }
    if (s.length > 180) { s = s.slice(0, 180); truncated = true; }
    return { value: s, truncated: truncated };
  }
  function cleanMsg(v) { return normalizeMsg(v).value.replace(/\s+$/, ''); }
  function randomId() {
    const a = new Uint8Array(6);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.from(a, (b) => (b % 36).toString(36)).join('');
  }
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    raw(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    rawSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    // 세션 단위 저장(탭을 닫으면 초기화) — 무음 안내 배너를 "이번 세션에서만" 다시 띄우지 않기 위함
    sess(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    sessSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  };

  /* ───────────── 토스트 ───────────── */
  const toastEl = $('toast');
  let toastTimer = 0;
  function showToast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-show'), ms || 2500);
  }

  /* ───────────── 진행바 시크(클릭·드래그 공용) ─────────────
     포인터 캡처로 막대 밖까지 드래그해도 따라오게 한다. 터치 스크롤은 CSS touch-action:none으로 막는다. */
  function bindScrub(el, onRatio) {
    if (!el) return;
    let active = false, pid = null;
    function ratioAt(clientX) {
      const rect = el.getBoundingClientRect();
      const w = rect.width || 1;
      return Math.min(1, Math.max(0, (clientX - rect.left) / w));
    }
    el.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      active = true; pid = e.pointerId;
      try { el.setPointerCapture(pid); } catch (err) {}
      el.classList.add('is-seeking');
      onRatio(ratioAt(e.clientX));
      e.preventDefault();
    });
    el.addEventListener('pointermove', function (e) {
      if (!active) return;
      onRatio(ratioAt(e.clientX));
      e.preventDefault();
    });
    function end() {
      if (!active) return;
      active = false;
      el.classList.remove('is-seeking');
      try { if (pid != null) el.releasePointerCapture(pid); } catch (err) {}
      pid = null;
    }
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', function () { if (active) end(); });
  }

  /* ───────────── 샘플 곡 정의 (v0.4.0 B안) ─────────────
     무료 카드는 '샘플 곡(연인·찐친·부모님)'으로 열고,
     이름·사연이 실제 보컬 가사에 들어가는 AI 맞춤곡은 유료 티어 전용이다. */
  const SONGS = {
    lover: {
      id: 'lover', sample: true, rel: '연인', emoji: '💕',
      name: '달콤한 어쿠스틱 인디 팝', short: '연인 · 어쿠스틱 인디 팝',
      src: 'audio/samples/sample-lover.mp3',
      duration: 50.18, intro: 1.4, activeEnd: 48.2,
      quote: '민준아 생일 축하해', desc: '달콤한 어쿠스틱 인디 팝 · “민준아 생일 축하해”',
      lines: [
        '민준아 생일 축하해', '오늘 네가 제일 빛나',
        '햇살보다 눈부신 너의 웃음', '내 하루를 가득 채워',
        '민준아 생일 축하해', '사랑해 오늘도 내일도',
        '네가 있어서 난 참 다행이야', '영원히 함께하자 우리'
      ]
    },
    friend: {
      id: 'friend', sample: true, rel: '찐친', emoji: '🎉',
      name: '경쾌한 밴드 시티팝', short: '찐친 · 밴드 시티팝',
      src: 'audio/samples/sample-friend.mp3',
      duration: 50.33, intro: 1.4, activeEnd: 48.4,
      quote: '지민아 오늘 네 날이야', desc: '경쾌한 밴드 시티팝 · “지민아 오늘 네 날이야”',
      lines: [
        '지민아 오늘 네 날이야', '케이크 앞에 촛불 켜고',
        '세상에서 제일 멋진 너', '오늘만큼은 다 이뤄져',
        '생일 축하해 지민아', '우리 우정 영원히',
        '웃고 떠들던 그 날들처럼', '오늘도 신나게 놀자'
      ]
    },
    parents: {
      id: 'parents', sample: true, rel: '부모님·가족', emoji: '🧡',
      name: '따뜻한 피아노 발라드', short: '부모님·가족 · 피아노 발라드',
      src: 'audio/samples/sample-parents.mp3',
      duration: 50.26, intro: 1.4, activeEnd: 48.3,
      quote: '엄마 늘 감사하고 사랑해요', desc: '따뜻한 피아노 발라드 · “엄마 늘 감사하고 사랑해요”',
      lines: [
        '엄마 늘 감사하고 사랑해요', '말로 다 못 한 마음이지만',
        '오늘만큼은 꼭 전하고 싶어요', '고맙고 사랑해요',
        '생일 축하해요 엄마', '건강하고 오래오래',
        '당신의 웃음이 내 하루를', '환하게 비춰줘요'
      ]
    },
    // 구버전(v0.1~v0.3) 선물 링크 호환용 — 새 UI에는 노출하지 않는다
    acoustic: {
      id: 'acoustic',
      name: '따뜻한 어쿠스틱 팝',
      short: '어쿠스틱 팝',
      src: 'audio/template-acoustic.mp3',
      duration: 81.68,
      intro: 1.2,
      activeEnd: 78.9,
      lines: [
        '오늘 아침 창가에 햇살이 내려와',
        '네가 태어난 날을 세상이 축하해',
        '한 해 동안 참 애썼어 수고했어',
        '오늘만큼은 아무 걱정 말아',
        '생일 축하해, {name}!',
        '오늘은 네가 제일 빛나',
        '웃는 얼굴 제일 예뻐',
        '생일 축하해, {name}!',
        '케이크 위에 촛불을 하나씩 켜면',
        '작은 소원들이 반짝반짝 빛나',
        '언제나 네 편이야 내가 있을게',
        '오늘 하루 마음껏 웃어 봐',
        '생일 축하해, {name}!',
        '오늘은 네가 제일 빛나',
        '웃는 얼굴 제일 예뻐',
        '생일 축하해, {name}!'
      ]
    },
    musicbox: {
      id: 'musicbox',
      name: '몽글몽글 오르골·로파이',
      short: '오르골·로파이',
      src: 'audio/template-musicbox.mp3',
      duration: 99.55,
      intro: 1.0,
      activeEnd: 96.8,
      lines: [
        '조용한 밤 촛불 하나 켜지면',
        '네가 있어 참 다행이라고 생각해',
        '말로 다 못 한 고마운 마음 대신',
        '이 노래에 담아 보낼게',
        '생일 축하해, {name}!',
        '오늘 하루만큼은 널 위해',
        '행복만 가득하길 바랄게',
        '생일 축하해, {name}!',
        '창밖에는 별이 하나둘 떠오르고',
        '잔잔한 이 멜로디가 너를 안아',
        '오래오래 건강하고 행복하길',
        '매일이 조금씩 반짝이길',
        '생일 축하해, {name}!',
        '오늘 하루만큼은 널 위해',
        '행복만 가득하길 바랄게',
        '생일 축하해, {name}!'
      ]
    }
  };
  // v0.4.1: 노출 순서 찐친(웃김) → 부모님(감동) → 연인(설렘)
  const SAMPLE_IDS = ['friend', 'parents', 'lover'];
  const SONG_IDS = ['lover', 'friend', 'parents', 'acoustic', 'musicbox'];
  /* 샘플 곡별 데모 카드 프리셋 — ‘🎬 이 곡으로 카드 보기’는 그 곡에 맞는 이름·보내는 사람·사연·테마로 열린다 */
  const SAMPLE_DEMOS = {
    lover:   { to: '민준', from: '수아', msg: '민준아, 오늘 하루는 네가 제일 빛나!', theme: 'ruby' },
    friend:  { to: '지민', from: '수아', msg: '오늘 하루는 네가 제일 주인공이야! 🎉', theme: 'cake' },
    parents: { to: '엄마', from: '딸',   msg: '엄마, 늘 감사하고 사랑해요. 건강하세요!', theme: 'cream' }
  };
  const TIERS = {
    light: {
      id: 'light', name: '라이트', price: 2900, priceText: '2,900원',
      summary: 'AI 맞춤곡 1곡 + 사연 1줄',
      features: ['AI 맞춤곡 1곡', '이름 + 사연 1줄을 실제 보컬 가사에 반영', '카드 테마 · 생일 배지 · 파티 스티커'],
      note: '라이트는 사연 첫 1줄까지 노래 가사에 들어가요.'
    },
    standard: {
      id: 'standard', name: '스탠다드', price: 4900, priceText: '4,900원', hot: true,
      summary: 'AI 2안 중 택1 + 사연 3줄 + 사진',
      features: ['AI 맞춤곡 2안 중 마음에 드는 1안 선택', '이름 + 사연 3줄 + 사진 1장', '카드 테마 · 생일 배지 · 파티 스티커'],
      note: '가장 많이 고르는 추천 티어예요. AI가 2가지 버전을 불러 주고 하나를 골라요.'
    },
    premium: {
      id: 'premium', name: '프리미엄', price: 9900, priceText: '9,900원',
      summary: '재생성 3회 + MP3 다운로드 + 영구 보관',
      features: ['스탠다드의 모든 기능', '재생성 3회', 'MP3 다운로드', '영구 보관'],
      note: '마음에 들 때까지 3번 다시 만들 수 있고 MP3로 소장해요.'
    }
  };
  const TIER_IDS = ['light', 'standard', 'premium'];
  /* ───────────── 결제 설정 (v0.6.0) ─────────────
     PAY_CONFIG.tossClientKey 가 비어 있으면 '테스트 결제 모드'(실제 카드 청구 없음)로 동작하고,
     토스페이먼츠 가입·키 발급이 끝나 이 값만 채우면 토스 결제창 경로로 전환된다. */
  const PAY_CONFIG = { tossClientKey: 'test_ck_c19FVNskev5Dp1M6GKiOylFF6jVxaihzUu' }; // 토스페이먼츠 테스트 클라이언트 키(공개값) — 비우면 서버 테스트 모드로 폴백
  const PAY_API = 'https://mxeximgvzodeconahsyr.supabase.co/functions/v1/payments';
  const PAY_DRAFT_KEY = 'sb_pay_draft';
  const PAY_ORDER_KEY = 'sb_pay_order'; // 토스 결제창 리다이렉트 사이에 주문(주문번호·금액·상품명·티어)을 들고 있는 sessionStorage 키
  // v0.6.3: 개인정보 안내 페이지가 아직 없으므로 "보관 기간은 개인정보 안내를 따라요" 같은 빈 약속은 뺀다.
  const PAY_EMAIL_HINT = '결제 뒤 <b>주문번호+이메일</b>로 내 주문 찾기에서 다시 확인할 수 있어요. 입력한 이메일은 주문 확인과 곡 전달에만 써요.';
  const TOSS_CUSTOMER_KEY = 'sb_toss_customer_key';
  const TOSS_SDK_URL = 'https://js.tosspayments.com/v2/standard';
  const THEME_IDS = ['ruby', 'cream', 'gold', 'drift', 'cake'];
  const THEME_NAMES = { ruby: '루비 파티', cream: '포근 크림', gold: '미드나잇 골드', drift: '미드나잇 드리프트', cake: '포근 케이크' };
  const BAD_WORDS = ['시발', '씨발', 'ㅅㅂ', '병신', '좆', '개새끼', '애미', '느금'];
  const PARTY_TAGS = ['#오늘의주인공', '#지각금지령', '#사랑해', '#건강하자', '#인생최고의날', '#축하해'];
  const PHOTO_STYLES = ['polaroid', 'driftbw'];
  const MAX_PHOTO_DATAURL = 5600; // 사진 data URL 최대 길이(문자) — 링크가 지나치게 길어지지 않도록
  const MAX_LINK_LEN = 8500;      // 최종 선물 링크 길이 가드

  /* ───────────── 날짜·생일 계산 ───────────── */
  // v0.3.1: 생일은 개인정보 부담을 줄이기 위해 "월·일"만 받는다 (예: "05-15")
  // 구버전 링크(YYYY-MM-DD)는 그대로 호환한다 — 그 경우에만 "태어난 지 N일째" 배지를 계산한다.
  function pad2(n) { return String(n).padStart(2, '0'); }
  function daysInMonth(y, m) { return new Date(y, m, 0).getDate(); }
  function parseBirth(s) {
    s = String(s || '').trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) {
      const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
      if (y < 1900) return null;
      const dt = new Date(y, mo - 1, d);
      if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (dt.getTime() > today.getTime()) return null;
      return { y: y, m: mo, d: d };
    }
    m = /^(\d{2})-(\d{2})$/.exec(s);
    if (m) {
      const mo = Number(m[1]), d = Number(m[2]);
      if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(2024, mo)) return null; // 2/29까지 허용
      return { y: 0, m: mo, d: d };
    }
    return null;
  }
  function validBirth(s) { return !!parseBirth(s); }
  function normalizeBirth(s) {
    const b = parseBirth(s);
    if (!b) return '';
    return (b.y ? String(b.y) + '-' : '') + pad2(b.m) + '-' + pad2(b.d);
  }
  function fmtBirthLabel(s) {
    const b = parseBirth(s);
    return b ? ((b.y ? b.y + '년 ' : '') + b.m + '월 ' + b.d + '일') : '';
  }
  function daysSinceBirth(s) {
    const b = parseBirth(s);
    if (!b || !b.y) return 0;
    const dt = new Date(b.y, b.m - 1, b.d);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.max(1, Math.round((today - dt) / 86400000) + 1);
  }
  function fmtNum(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function todayYMD() { const d = new Date(); return String(d.getFullYear()) + pad2(d.getMonth() + 1) + pad2(d.getDate()); }
  function dotDate(ymd) {
    const s = (ymd && /^\d{8}$/.test(ymd)) ? ymd : todayYMD();
    return s.slice(0, 4) + '.' + s.slice(4, 6) + '.' + s.slice(6, 8);
  }
  function daysBadgeText(birth) {
    const b = parseBirth(birth);
    if (!b) return '';
    if (b.y) {
      const n = daysSinceBirth(birth);
      return n ? ('🌱 태어난 지 ' + fmtNum(n) + '일째 빛나는 날 ✨') : '';
    }
    // 월·일만 받는 새 카드(연도 없음) — 해가 바뀌어도 항상 맞는 표현
    return '🎂 ' + b.m + '월 ' + b.d + '일 태어난 날 ✨';
  }

  /* ───────────── 올해의 생일 포춘 (이름+생일 시드로 결정적) ───────────── */
  const FORTUNE = {
    keywords: ['새로운 시작', '따뜻한 인연', '용기 한 스푼', '느긋한 여유', '반짝이는 영감', '솔직한 마음', '신나는 모험', '포근한 안식', '뜻밖의 선물', '단단한 자신감', '달콤한 변화', '빛나는 도전'],
    colors: [
      { name: '살구빛 코랄', hex: '#ff9f7a' }, { name: '로즈 핑크', hex: '#ff8fab' },
      { name: '민트 그린', hex: '#7fd8c3' }, { name: '레몬 옐로', hex: '#ffd166' },
      { name: '라벤더 퍼플', hex: '#b8a1ff' }, { name: '스카이 블루', hex: '#7cc7ff' },
      { name: '체리 레드', hex: '#ff5c7a' }, { name: '크림 베이지', hex: '#f3d9b8' }
    ],
    items: ['딸기 우유', '새 운동화', '향 좋은 핸드크림', '노란 우산', '작은 화분', '초콜릿 한 조각', '파스텔 머그컵', '별 모양 스티커', '반짝이는 키링', '달콤한 복숭아', '보들보들 담요', '귀여운 양말'],
    messages: [
      '올해는 네가 웃는 날이 더 많은 해가 될 거야.',
      '작은 시작 하나가 큰 설렘으로 돌아와요.',
      '기다리던 좋은 소식이 너에게 먼저 닿을 거예요.',
      '천천히 가도 괜찮아. 네 속도가 제일 예뻐.',
      '오늘 심은 다정함이 올해 네게 꽃으로 돌아와.',
      '망설였던 그 한 걸음이 올해의 하이라이트가 돼요.',
      '네 곁엔 늘 너를 아껴주는 사람들이 있어.',
      '올해의 너는 작년의 너보다 한 뼘 더 반짝여.',
      '행운은 네가 웃을 때마다 슬쩍 따라붙어요.',
      '건강하고 마음 편한 날이 오래오래 이어지길.',
      '예상 못 한 곳에서 달콤한 선물이 도착해요.',
      '네가 빛나면 주변까지 환해져. 마음껏 빛나자!'
    ]
  };
  function seedRng(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return function () {
      h += 0x6D2B79F5;
      let t = h;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function fortuneFor(payload) {
    // 받는 사람 이름 + 생일(월·일, 없으면 이름만)로 항상 같은 포춘을 만든다
    const seed = 'saengil-bureuming-fortune|' + String(payload.to || '') + '|' + String(payload.birth || '');
    const rnd = seedRng(seed);
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    return {
      keyword: pick(FORTUNE.keywords),
      color: pick(FORTUNE.colors),
      item: pick(FORTUNE.items),
      number: 1 + Math.floor(rnd() * 99),
      message: pick(FORTUNE.messages)
    };
  }

  /* ───────────── '축하 팡팡!' 효과음 (Web Audio '팡!') ───────────── */
  const PopFx = (function () {
    let ctx = null;
    function ensure() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { ctx = new AC(); } catch (e) { return null; }
      }
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      return ctx;
    }
    function pop(step) {
      const c = ensure();
      if (!c) return;
      try {
        const t = c.currentTime + 0.01;
        const base = 520 + ((step || 1) % 5) * 55;
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(base, t);
        o.frequency.exponentialRampToValueAtTime(130, t + 0.13);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.30, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
        o.connect(g); g.connect(c.destination);
        o.start(t); o.stop(t + 0.21);
        // '빵!' 터지는 노이즈 버스트
        const len = Math.floor(c.sampleRate * 0.12);
        const buf = c.createBuffer(1, len, c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
        const n = c.createBufferSource(); n.buffer = buf;
        const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 0.8;
        const ng = c.createGain(); ng.gain.value = 0.26;
        n.connect(f); f.connect(ng); ng.connect(c.destination);
        n.start(t);
      } catch (e) { /* 소리 실패는 조용히 무시 */ }
    }
    return { pop: pop };
  })();

  /* ══════════════════════════════════════════════════════════════════
     오디오 엔진 (완성곡 MP3 연속 재생 + Web Audio 폴백)
     v0.3부터 Web Speech API TTS 이름 끼워읽기는 사용하지 않는다 —
     노래가 처음부터 끝까지 끊김 없이 자연스럽게 이어지도록 MP3만 재생한다.
     ══════════════════════════════════════════════════════════════════ */
  const Engine = (function () {
    const audio = $('player');
    let cur = null;
    let cb = {};
    let rafId = 0;
    let lastLine = -2;
    let wantPlay = false;
    let failedIds = {};
    let usingFallback = false;
    let fb = null; // { ctx, master, startedAt, melodyDur, totalDur, playing }

    audio.preload = 'auto';

    /* ── Web Audio API 폴백: '생일 축하' 멜로디(뮤직박스) ── */
    const NOTE_FREQ = { G4: 392.0, A4: 440.0, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99 };
    const HB_MELODY = [
      ['G4', 0.75], ['G4', 0.25], ['A4', 1], ['G4', 1], ['C5', 1], ['B4', 2],
      ['G4', 0.75], ['G4', 0.25], ['A4', 1], ['G4', 1], ['D5', 1], ['C5', 2],
      ['G4', 0.75], ['G4', 0.25], ['G5', 1], ['E5', 1], ['C5', 1], ['B4', 1], ['A4', 2],
      ['F5', 0.75], ['F5', 0.25], ['E5', 1], ['C5', 1], ['D5', 1], ['C5', 2]
    ];
    const TOTAL_BEATS = HB_MELODY.reduce((s, n) => s + n[1], 0); // 25
    const BEAT = 0.62;
    let fbNodesPaused = false;

    function ensureFb() {
      if (fb) return fb;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('Web Audio를 사용할 수 없어요');
      fb = { ctx: new AC(), master: null, startedAt: 0, melodyDur: TOTAL_BEATS * BEAT, totalDur: TOTAL_BEATS * BEAT * 4, playing: false };
      return fb;
    }
    function scheduleNote(ctx, dest, freq, t, dur) {
      try {
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.type = 'triangle'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.24, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(dur, 0.95) + 0.18);
        o.connect(g); g.connect(dest); o.start(t); o.stop(t + Math.min(dur, 0.95) + 0.22);
        const o2 = ctx.createOscillator(); const g2 = ctx.createGain();
        o2.type = 'sine'; o2.frequency.value = freq * 2;
        g2.gain.setValueAtTime(0.0001, t);
        g2.gain.exponentialRampToValueAtTime(0.07, t + 0.012);
        g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
        o2.connect(g2); g2.connect(dest); o2.start(t); o2.stop(t + 0.5);
      } catch (e) {}
    }
    function stopFbNodes() {
      if (fb && fb.master) {
        try { fb.master.disconnect(); } catch (e) {}
        fb.master = null;
      }
    }
    function fallbackPlayFrom(offset) {
      const f = ensureFb();
      const ctx = f.ctx;
      stopFbNodes();
      const master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
      f.master = master;
      const mel = f.melodyDur;
      const t0 = ctx.currentTime + 0.04 - (offset % mel);
      let t = t0;
      for (let loop = 0; loop < 6; loop++) {
        for (let i = 0; i < HB_MELODY.length; i++) {
          const note = HB_MELODY[i];
          if (t >= ctx.currentTime - 0.05) scheduleNote(ctx, master, NOTE_FREQ[note[0]], Math.max(t, ctx.currentTime + 0.01), note[1] * BEAT);
          t += note[1] * BEAT;
        }
        if (t - ctx.currentTime > f.totalDur - offset + 4) break;
      }
      f.startedAt = ctx.currentTime + 0.04 - offset;
      f.playing = true;
      fbNodesPaused = false;
    }
    function startFallback() {
      try {
        const f = ensureFb();
        usingFallback = true;
        try { audio.pause(); } catch (e) {}
        if (f.ctx.state === 'suspended') f.ctx.resume();
        fallbackPlayFrom(0);
        cb.onFallback && cb.onFallback();
        cb.onState && cb.onState(true);
        startLoop();
      } catch (e) {
        cb.onBlocked && cb.onBlocked(e);
      }
    }
    function fbTime() {
      if (!fb) return 0;
      return Math.max(0, fb.ctx.currentTime - fb.startedAt);
    }

    /* ── 라인/진행 콜백 ── */
    function lineIndexAt(t) {
      if (!cur) return -1;
      const span = cur.activeEnd - cur.intro;
      if (t < cur.intro * 0.45) return -1;
      const i = Math.floor((t - cur.intro) / (span / cur.lines.length));
      return Math.max(0, Math.min(cur.lines.length - 1, i));
    }
    function lineIndexFallback(t) {
      if (!cur || !fb) return 0;
      const per = fb.totalDur / cur.lines.length;
      return Math.max(0, Math.min(cur.lines.length - 1, Math.floor(t / per)));
    }
    function currentTime() {
      if (usingFallback) return fbTime();
      return audio.currentTime || 0;
    }
    function duration() {
      if (usingFallback) return fb ? fb.totalDur : 0;
      if (cur) { const d = audio.duration; if (isFinite(d) && d > 0) return d; return cur.duration; }
      return 0;
    }
    function tick() {
      if (!cur) return;
      const t = currentTime();
      const dur = duration();
      const p = dur > 0 ? Math.min(1, Math.max(0, t / dur)) : 0;
      cb.onTime && cb.onTime(t, dur, p);
      const li = usingFallback ? lineIndexFallback(t) : lineIndexAt(t);
      if (li >= 0 && li !== lastLine) {
        const prev = lastLine;
        lastLine = li;
        cb.onLine && cb.onLine(li, prev);
      }
      if (usingFallback && fb && t >= fb.totalDur) finish();
    }
    function loop() {
      rafId = 0;
      if (!isPlaying()) return;
      tick();
      rafId = requestAnimationFrame(loop);
    }
    function startLoop() {
      if (rafId) return;
      rafId = requestAnimationFrame(loop);
    }
    function stopLoop() { if (rafId) cancelAnimationFrame(rafId); rafId = 0; }

    function finish() {
      stopLoop();
      if (usingFallback && fb) { fb.playing = false; stopFbNodes(); }
      cb.onEnd && cb.onEnd();
      cb.onState && cb.onState(false);
    }

    audio.addEventListener('timeupdate', function () { if (!usingFallback) tick(); });
    audio.addEventListener('ended', function () { if (!usingFallback) finish(); });
    audio.addEventListener('play', function () { if (!usingFallback) { cb.onState && cb.onState(true); } });
    audio.addEventListener('pause', function () { if (!usingFallback && !audio.ended) { cb.onState && cb.onState(false); } });
    audio.addEventListener('error', function () {
      if (!cur) return;
      failedIds[cur.id] = true;
      if (wantPlay && !usingFallback) startFallback();
    });

    function setSong(songId) {
      cur = SONGS[songId] || SONGS.lover;
      if (audio.dataset.song !== cur.id) {
        audio.dataset.song = cur.id;
        audio.dataset.src = cur.src;
        audio.src = cur.src;
        try { audio.load(); } catch (e) {}
      }
      lastLine = -2;
      usingFallback = false;
      fbNodesPaused = false;
      if (fb) fb.playing = false;
      stopFbNodes();
    }
    function setVolume(v) {
      v = Math.max(0, Math.min(1, Number(v)));
      if (!isFinite(v)) v = 1;
      try { audio.volume = v; } catch (e) {}
      if (fb && fb.master) { try { fb.master.gain.value = 0.55 * v; } catch (e) {} }
    }
    let fadeTimer = 0;
    function fadeVolume(to, ms) {
      clearInterval(fadeTimer);
      const from = (typeof audio.volume === 'number' ? audio.volume : 1);
      const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      ms = Math.max(60, ms || 800);
      const nowFn = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
      fadeTimer = setInterval(() => {
        const k = Math.min(1, (nowFn() - t0) / ms);
        setVolume(from + (to - from) * k);
        if (k >= 1) clearInterval(fadeTimer);
      }, 40);
    }
    function play(opts) {
      opts = opts || {};
      if (!cur) return;
      wantPlay = true;
      if (opts.restart) { lastLine = -2; }
      if (usingFallback || failedIds[cur.id]) {
        usingFallback = true;
        ensureFb();
        if (fb.ctx.state === 'suspended') fb.ctx.resume();
        if (opts.restart || !fb.playing) fallbackPlayFrom(0);
        else if (fbNodesPaused) { fb.ctx.resume(); fbNodesPaused = false; }
        fb.playing = true;
        setVolume(typeof opts.startVolume === 'number' ? opts.startVolume : 1);
        cb.onFallback && cb.onFallback();
        cb.onState && cb.onState(true);
        startLoop();
        return;
      }
      try { if (opts.restart) audio.currentTime = 0; } catch (e) {}
      try { audio.volume = (typeof opts.startVolume === 'number' ? opts.startVolume : 1); } catch (e) {}
      const p = audio.play();
      if (p && p.then) {
        p.then(() => { startLoop(); }).catch((err) => {
          if (audio.error || failedIds[cur.id]) { startFallback(); }
          else cb.onBlocked && cb.onBlocked(err);
        });
      }
      startLoop();
    }
    function pause() {
      wantPlay = false;
      stopLoop();
      if (usingFallback) {
        if (fb) { try { fb.ctx.suspend(); } catch (e) {} fbNodesPaused = true; fb.playing = false; }
        cb.onState && cb.onState(false);
      } else {
        try { audio.pause(); } catch (e) {}
      }
    }
    function resume() {
      if (!cur) return;
      wantPlay = true;
      if (usingFallback) {
        ensureFb();
        try { fb.ctx.resume(); } catch (e) {}
        fbNodesPaused = false; fb.playing = true;
        cb.onState && cb.onState(true);
        startLoop();
        return;
      }
      if (audio.ended) { try { audio.currentTime = 0; } catch (e) {} lastLine = -2; }
      const p = audio.play();
      if (p && p.then) p.catch((err) => { if (audio.error) startFallback(); else cb.onBlocked && cb.onBlocked(err); });
      startLoop();
    }
    function stop() {
      wantPlay = false;
      stopLoop();
      try { audio.pause(); audio.currentTime = 0; } catch (e) {}
      if (fb) { fb.playing = false; stopFbNodes(); try { if (fb.ctx.state === 'suspended') fb.ctx.resume(); } catch (e) {} }
      usingFallback = false;
      lastLine = -2;
      cb.onState && cb.onState(false);
    }
    function seek(sec) {
      if (!cur) return;
      const d = duration();
      sec = Math.max(0, Math.min(d - 0.05, sec));
      lastLine = -2;
      if (usingFallback) {
        ensureFb();
        fallbackPlayFrom(sec);
        if (!wantPlay) { fb.playing = false; try { fb.ctx.suspend(); } catch (e) {} }
        tick();
        return;
      }
      try { audio.currentTime = sec; } catch (e) {}
      tick();
    }
    function isPlaying() {
      if (usingFallback) return !!(fb && fb.playing);
      return !audio.paused && !audio.ended;
    }
    function hasEnded() {
      if (usingFallback) return !!(fb && fbTime() >= fb.totalDur);
      return audio.ended;
    }
    return {
      on: function (handlers) { cb = handlers || {}; },
      setSong: setSong,
      play: play,
      pause: pause,
      resume: resume,
      stop: stop,
      seek: seek,
      setVolume: setVolume,
      fadeVolume: fadeVolume,
      isPlaying: isPlaying,
      hasEnded: hasEnded,
      time: currentTime,
      duration: duration,
      audio: audio
    };
  })();

  /* ══════════════════════════════════════════════════════════════════
     상태 · 모드
     ══════════════════════════════════════════════════════════════════ */
  let MODE = 'create'; // 'create' | 'receive'
  let R = null;        // 받는 사람 데이터

  const viewCreate = $('view-create');
  const viewReceive = $('view-receive');
  const stageEnvelope = $('stage-envelope');
  const stageCelebrate = $('stage-celebrate');

  /* ── 카드 인코딩/디코딩 ── */
  function b64urlEncode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }
  function b64urlDecode(s) {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function normalizePayload(p) {
    p = p || {};
    const str = (v, max) => clean(v).trim().slice(0, max);
    const birth = normalizeBirth(p.birth);
    const rawPhoto = (typeof p.photo === 'string' && /^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/i.test(p.photo) && p.photo.length <= 9000) ? p.photo : '';
    const photoStyle = rawPhoto ? (PHOTO_STYLES.indexOf(p.photoStyle) !== -1 ? p.photoStyle : 'polaroid') : '';
    const tag = PARTY_TAGS.indexOf(p.tag) !== -1 ? p.tag : '';
    return {
      v: 1,
      id: str(p.id, 16),
      to: str(p.to, 12) || '친구',
      from: str(p.from, 12),
      msg: cleanMsg(p.msg),
      song: SONG_IDS.indexOf(p.song) !== -1 ? p.song : 'lover',
      theme: THEME_IDS.indexOf(p.theme) !== -1 ? p.theme : 'ruby',
      birth: birth,
      photo: rawPhoto,
      photoStyle: photoStyle,
      tag: tag,
      d: /^\d{8}$/.test(String(p.d || '')) ? String(p.d) : ''
    };
  }
  function encodeCard(payload) {
    const o = {
      v: 1, id: payload.id, to: payload.to, from: payload.from,
      msg: payload.msg, song: payload.song, theme: payload.theme
    };
    if (payload.birth) o.birth = payload.birth;
    if (payload.photo) { o.photo = payload.photo; o.photoStyle = payload.photoStyle || 'polaroid'; }
    if (payload.tag) o.tag = payload.tag;
    if (payload.d) o.d = payload.d;
    return b64urlEncode(JSON.stringify(o));
  }

  /* ── 짧은 링크 서버 (?c=8자) — 실패하면 기존 ?card= 링크를 그대로 씀 ── */
  const CARD_API = 'https://mxeximgvzodeconahsyr.supabase.co/functions/v1/cards';
  const PHOTO_URL_RE = /^https:\/\/mxeximgvzodeconahsyr\.supabase\.co\/storage\/v1\/object\/sign\/card-photos\/[A-Za-z0-9]{8}\.(webp|jpg)\?token=[A-Za-z0-9._-]+$/;
  function fetchTimeout(url, opts, ms) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ctl ? setTimeout(() => ctl.abort(), ms) : null;
    return fetch(url, Object.assign({}, opts, ctl ? { signal: ctl.signal } : {}))
      .finally(() => { if (t) clearTimeout(t); });
  }
  function createShortCard(payload, photoHQ) {
    const body = { payload: {
      v: 1, id: payload.id, to: payload.to, from: payload.from, msg: payload.msg, song: payload.song,
      theme: payload.theme, birth: payload.birth, photoStyle: payload.photo ? payload.photoStyle : '',
      tag: payload.tag, d: payload.d
    } };
    const ph = (photoHQ && payload.photo) ? photoHQ : payload.photo;
    if (ph && /^data:image\/(webp|jpeg);base64,/.test(ph)) body.photo = ph;
    return fetchTimeout(CARD_API, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }, 8000).then((r) => (r.ok ? r.json() : Promise.reject(new Error('http ' + r.status))))
      .then((j) => (j && /^[A-Za-z0-9]{8}$/.test(j.id) ? j : Promise.reject(new Error('bad id'))));
  }
  function deleteShortCard(id, token) {
    try { fetchTimeout(CARD_API + '?c=' + id + '&t=' + encodeURIComponent(token), { method: 'DELETE' }, 8000).catch(() => {}); } catch (e) {}
  }
  function loadShortCard(c) {
    return fetchTimeout(CARD_API + '?c=' + encodeURIComponent(c), {}, 8000)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('http ' + r.status))))
      .then((j) => {
        if (!j || !j.payload || !j.payload.to) throw new Error('empty');
        const p = normalizePayload(j.payload);
        if (j.photoUrl && PHOTO_URL_RE.test(j.photoUrl)) {
          p.photo = j.photoUrl;
          p.photoStyle = PHOTO_STYLES.indexOf(j.payload.photoStyle) !== -1 ? j.payload.photoStyle : 'polaroid';
        }
        return p;
      });
  }

  /* ══════════════════════════════════════════════════════════════════
     만들기 모드
     ══════════════════════════════════════════════════════════════════ */
  const S = {
    to: '', from: '', msg: '', song: 'lover', theme: 'ruby',
    birth: '', photo: '', photoStyle: 'polaroid', tag: '', date: '', photoBusy: false,
    cardId: null, created: false, lastKey: '', remaining: 2, shared: false, link: ''
  };
  let previewState = 'idle'; // idle | playing | paused | ended

  /* ══════════════════════════════════════════════════════════════════
     샘플 미리듣기 플레이어 (랜딩 · 로그인·결제 없이 3곡 바로 듣기) — v0.4.0 B안
     ══════════════════════════════════════════════════════════════════ */
  const SamplePlayer = (function () {
    const audio = $('sample-player');
    let curId = '';
    let state = 'idle'; // idle | playing | paused | ended
    let raf = 0;
    const listeners = [];
    function emit() { listeners.forEach(function (fn) { try { fn(); } catch (e) {} }); }
    function el(sel) { return document.querySelector(sel); }
    function songOf(id) { return SONGS[id] || null; }
    function durOf(id) {
      if (curId === id && isFinite(audio.duration) && audio.duration > 0) return audio.duration;
      return (songOf(id) && songOf(id).duration) || 50;
    }
    function setIcons() {
      SAMPLE_IDS.forEach(function (id) {
        const playing = (id === curId && state === 'playing');
        const ico = el('[data-sample-ico="' + id + '"]');
        if (ico) ico.textContent = playing ? '⏸' : (id === curId && state === 'ended' ? '↻' : '▶');
        const card = el('.sample-card[data-sample="' + id + '"]');
        if (card) card.classList.toggle('is-playing', playing);
        const btn = el('[data-sample-play="' + id + '"]');
        if (btn && songOf(id)) btn.setAttribute('aria-label', songOf(id).rel + ' 샘플곡 ' + (playing ? '일시정지' : '재생'));
      });
    }
    function updateUi() {
      SAMPLE_IDS.forEach(function (id) {
        const on = id === curId;
        const dur = durOf(id);
        const t = on ? (audio.currentTime || 0) : 0;
        const pct = on ? (dur ? Math.min(100, t / dur * 100) : 0) : 0;
        const bar = el('[data-sample-bar="' + id + '"]');
        const tm = el('[data-sample-time="' + id + '"]');
        const seek = el('[data-sample-seek="' + id + '"]');
        if (bar) bar.style.width = pct.toFixed(1) + '%';
        if (tm) tm.textContent = fmtTime(t) + ' / ' + fmtTime(dur);
        if (seek) {
          seek.style.setProperty('--p', pct.toFixed(1) + '%');
          seek.setAttribute('aria-valuenow', String(Math.round(pct)));
          seek.setAttribute('aria-valuetext', fmtTime(t) + ' / ' + fmtTime(dur));
        }
      });
    }
    function startLoop() {
      if (raf) return;
      const loop = function () {
        raf = 0;
        if (state !== 'playing') return;
        updateUi();
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    }
    function stop() {
      if (!curId) return;
      try { audio.pause(); } catch (e) {}
      try { audio.currentTime = 0; } catch (e) {}
      curId = ''; state = 'idle';
      setIcons(); updateUi(); emit();
    }
    function toggle(id) {
      if (!songOf(id) || !songOf(id).sample) return;
      if (curId !== id) {
        // 카드 미리듣기(Engine)가 재생 중이면 멈춘다 — 소리 겹침 방지
        try {
          if (previewState === 'playing' || previewState === 'paused') { previewState = 'idle'; Engine.stop(); renderPreviewControls(); }
        } catch (e) {}
        curId = id; state = 'playing';
        audio.src = songOf(id).src;
        audio.dataset.sample = id;
        try { audio.currentTime = 0; } catch (e) {}
        setIcons(); updateUi(); emit();
        const p = audio.play();
        if (p && p.then) p.then(function () { startLoop(); }).catch(function () {
          state = 'idle'; setIcons(); emit();
          showToast('샘플 곡을 재생할 수 없어요. 다시 눌러 주세요');
        });
        startLoop();
        return;
      }
      if (state === 'playing') {
        audio.pause();
      } else {
        if (state === 'ended') { try { audio.currentTime = 0; } catch (e) {} }
        state = 'playing';
        setIcons(); emit();
        const p = audio.play();
        if (p && p.then) p.catch(function () { state = 'paused'; setIcons(); emit(); });
        startLoop();
      }
    }
    /* 진행바 시크 — 아직 안 고른 곡 막대를 누르면 그 곡을 불러와 그 위치부터 바로 재생,
       재생 중이면 그 위치부터 이어서, 일시정지 중이면 그 자리에서 멈춘 채 위치만 옮긴다. */
    function seekSec(id, sec, opts) {
      opts = opts || {};
      if (!songOf(id) || !songOf(id).sample) return;
      const wasIdle = curId !== id;
      const autoplay = wasIdle && opts.autoplay !== false;
      if (wasIdle) {
        try {
          if (previewState === 'playing' || previewState === 'paused') { previewState = 'idle'; Engine.stop(); renderPreviewControls(); }
        } catch (e) {}
        if (curId) { try { audio.pause(); } catch (e) {} }
        curId = id; state = 'paused';
        audio.src = songOf(id).src;
        audio.dataset.sample = id;
        setIcons(); updateUi(); emit();
      }
      const run = function () {
        const d = (isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (songOf(id).duration || 50);
        const clamped = Math.max(0, Math.min(Math.max(0, d - 0.05), Number(sec) || 0));
        try { audio.currentTime = clamped; } catch (e) {}
        if (state === 'ended' && clamped < d - 0.1) { state = 'paused'; setIcons(); }
        if (autoplay) {
          state = 'playing'; setIcons(); emit();
          const p = audio.play();
          if (p && p.then) p.then(function () { startLoop(); }).catch(function () {
            state = 'paused'; setIcons(); emit();
            showToast('샘플 곡을 재생할 수 없어요. 다시 눌러 주세요');
          });
          startLoop();
        }
        updateUi(); emit();
      };
      if (audio.readyState >= 1) run();
      else audio.addEventListener('loadedmetadata', function once() { audio.removeEventListener('loadedmetadata', once); run(); });
    }
    function seekRatio(id, ratio) {
      if (!songOf(id) || !songOf(id).sample) return;
      const d = (curId === id && isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (songOf(id).duration || 50);
      seekSec(id, Math.max(0, Math.min(1, ratio)) * d);
    }
    SAMPLE_IDS.forEach(function (id) {
      const bar = el('[data-sample-seek="' + id + '"]');
      if (!bar) return;
      bindScrub(bar, function (ratio) { seekRatio(id, ratio); });
      bar.addEventListener('keydown', function (e) {
        const d = songOf(id).duration || 50;
        const cur = curId === id ? (audio.currentTime || 0) : 0;
        let t = null;
        if (e.key === 'ArrowRight') t = cur + 5;
        else if (e.key === 'ArrowLeft') t = cur - 5;
        else if (e.key === 'Home') t = 0;
        else if (e.key === 'End') t = d - 0.2;
        if (t != null) { e.preventDefault(); seekSec(id, Math.max(0, Math.min(d - 0.05, t)), { autoplay: false }); }
      });
    });
    audio.addEventListener('ended', function () { state = 'ended'; setIcons(); updateUi(); emit(); });
    audio.addEventListener('pause', function () { if (curId && state === 'playing' && audio.paused) { state = 'paused'; setIcons(); emit(); } });
    audio.addEventListener('error', function () {
      if (!curId) return;
      state = 'idle'; setIcons();
      showToast('샘플 곡을 불러오지 못했어요. 잠시 후 다시 시도해 주세요');
      emit();
    });
    setIcons(); updateUi();
    return {
      toggle: toggle, stop: stop, seekSec: seekSec, seekRatio: seekRatio,
      isPlaying: function () { return state === 'playing' && !audio.paused; },
      current: function () { return curId; },
      state: function () { return state; },
      onChange: function (fn) { listeners.push(fn); }
    };
  })();

  // DOM (만들기)
  const inTo = $('in-to'), inFrom = $('in-from'), inMsg = $('in-msg');
  const inBirthMonth = $('in-birth-month'), inBirthDay = $('in-birth-day');
  const hintTo = $('hint-to'), hintBirth = $('hint-birth'), msgCount = $('msg-count'), msgLines = $('msg-lines');
  const previewCard = $('preview-card'), gcTo = $('gc-to'), gcTitle = $('gc-title'),
    gcMsg = $('gc-msg'), gcFrom = $('gc-from'), gcNote = $('gc-note'), gcProgress = $('gc-progress-fill'),
    gcTag = $('gc-tag'), gcPhoto = $('gc-photo'), gcPhotoImg = $('gc-photo-img');
  const btnPreview = $('btn-preview'), pvIco = $('pv-ico'), pvLabel = $('pv-label'), previewStatus = $('preview-status');
  const songList = $('song-list'), themeRow = $('theme-row');
  const inPhoto = $('in-photo'), photoPick = $('photo-pick'), photoDropTitle = $('photo-drop-title'),
    photoPreview = $('photo-preview'), photoThumb = $('photo-thumb'), photoInfo = $('photo-info'),
    btnPhotoRemove = $('btn-photo-remove'), photoStyles = $('photo-styles'), hintPhoto = $('hint-photo');
  const tagRow = $('tag-row');
  const editBadge = $('edit-badge'), editHint = $('edit-hint'), rewardBox = $('reward-box'), btnShareMini = $('btn-share-mini');
  const sharePanel = $('share-panel'), shareLede = $('share-lede'), linkOut = $('link-out'), btnCopy = $('btn-copy'),
    btnShare = $('btn-share'), btnOpenLink = $('btn-open-link'), linkGuard = $('link-guard');
  const btnPrimary = $('btn-primary');
  const modalUpgrade = $('modal-upgrade'), upModalPersonal = $('up-modal-personal');
  const modalLegal = $('modal-legal'), legalTabs = $('legal-tabs'), legalTitle = $('legal-title');
  const payMethodPick = $('pay-method-pick');
  const modalTitle = $('up-modal-title'), payTierTabs = $('pay-tier-tabs'), payTierSummary = $('pay-tier-summary'),
    payTierNote = $('pay-tier-note'), payNote = $('pay-note'), payEyebrow = $('pay-eyebrow'),
    payFormStep = $('pay-form-step'), payConfirmStep = $('pay-confirm-step'), payDoneStep = $('pay-done-step'),
    btnPay = $('btn-pay'), inPayEmail = $('in-pay-email'), hintPayEmail = $('hint-pay-email'),
    btnPayConfirm = $('btn-pay-confirm'), btnPayCancel = $('btn-pay-cancel'), btnCopyOrder = $('btn-copy-order'),
    btnDemoModal = $('btn-demo-modal'), btnLookup = $('btn-lookup'), inLookupOrder = $('in-lookup-order'),
    inLookupEmail = $('in-lookup-email'), lookupResult = $('lookup-result'), orderLookup = $('order-lookup'),
    payConfirmBadge = $('pay-confirm-badge'), payConfirmHint = $('pay-confirm-hint'),
    payDoneBadge = $('pay-done-badge'), payDoneHint = $('pay-done-hint'), payFine = $('pay-fine'), tiersHint = $('tiers-hint'),
    tierPickList = $('tier-pick-list'), btnDemoCard = $('btn-demo-card'), sampleList = $('sample-list');
  let selTier = 'standard';

  function contentKey() {
    return JSON.stringify([S.to.trim(), S.from.trim(), S.msg.trim(), S.song, S.theme, S.birth, S.tag, S.photoStyle, S.photo]);
  }
  function contentChanged() { return S.created && contentKey() !== S.lastKey; }

  /* ── 생일(월·일) 선택 UI ── */
  function rebuildBirthDays() {
    // 선택한 달에 맞는 일수만 남긴다 (2월은 윤년 기준 29일까지 허용)
    const m = Number(inBirthMonth.value) || 0;
    const maxDay = m ? daysInMonth(2024, m) : 31;
    const cur = inBirthDay.value;
    const keep = $$('option', inBirthDay).slice(0);
    // 기존 옵션 중 placeholder(값 "")는 유지, 나머지는 일수에 맞춰 다시 채운다
    const placeholder = keep[0];
    inBirthDay.innerHTML = '';
    if (placeholder) inBirthDay.appendChild(placeholder);
    for (let d = 1; d <= maxDay; d++) {
      const o = document.createElement('option');
      o.value = pad2(d); o.textContent = d + '일';
      inBirthDay.appendChild(o);
    }
    inBirthDay.value = (cur && Number(cur) <= maxDay) ? cur : '';
  }
  function readBirthSelects() {
    const m = inBirthMonth.value, d = inBirthDay.value;
    S.birth = (m && d && validBirth(m + '-' + d)) ? (m + '-' + d) : '';
  }
  function syncBirthUi() {
    const b = parseBirth(S.birth);
    inBirthMonth.value = b ? pad2(b.m) : '';
    rebuildBirthDays();
    inBirthDay.value = b ? pad2(b.d) : '';
  }

  function syncFromState() {
    inTo.value = S.to; inFrom.value = S.from; inMsg.value = S.msg;
    syncBirthUi();
    $$('.song-opt', songList).forEach((b) => b.classList.toggle('is-on', b.dataset.song === S.song));
    $$('.theme-opt', themeRow).forEach((b) => {
      const on = b.dataset.theme === S.theme;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    $$('.tag-opt', tagRow).forEach((b) => {
      const on = b.dataset.tag === S.tag;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    renderPhotoUi();
    renderPreviewCard();
    renderEditUi();
    updatePrimary();
  }

  function renderPreviewCard() {
    previewCard.dataset.theme = S.theme;
    const name = S.to.trim();
    gcTo.textContent = name || '받는 사람';
    gcTitle.textContent = name ? ('생일 축하해, ' + callName(name) + '!') : '생일 축하해!';
    gcMsg.textContent = S.msg.trim() || '사연이 여기에 담겨요';
    gcMsg.classList.toggle('is-empty', !S.msg.trim());
    gcFrom.textContent = S.from.trim() ? ('— ' + S.from.trim() + josaIga(S.from.trim())) : '— 보내는 사람';
    gcNote.textContent = '🎵 ' + SONGS[S.song].name;
    // v0.4.1: 무료 샘플 곡 가사에는 입력한 이름이 들어가지 않으므로 '불러드려요'라고 쓰지 않는다
    hintTo.textContent = name
      ? '카드에는 “' + callName(name) + '”가 크게 들어가요. 가사 속 이름까지 부르는 노래는 유료 맞춤곡이에요.'
      : '카드에는 이름이 크게, 유료 맞춤곡에는 가사 속 이름까지 들어가요.';
    msgCount.textContent = String(S.msg.length);
    if (msgLines) msgLines.textContent = String(S.msg ? S.msg.split('\n').length : 0);
    // 파티 스티커
    if (S.tag) { gcTag.textContent = S.tag; gcTag.hidden = false; } else { gcTag.hidden = true; }
    // 사진 미리보기
    if (S.photo) {
      gcPhoto.hidden = false;
      gcPhotoImg.src = S.photo;
      gcPhoto.dataset.style = S.photoStyle;
      previewCard.classList.add('has-photo');
    } else {
      gcPhoto.hidden = true;
      gcPhotoImg.removeAttribute('src');
      previewCard.classList.remove('has-photo');
    }
    // 생일 배지 힌트 (월·일만 받는다)
    if (S.birth) {
      hintBirth.textContent = daysBadgeText(S.birth) + ' 배지가 카드에 붙어요.';
      hintBirth.classList.add('is-good');
    } else {
      hintBirth.textContent = (inBirthMonth.value && !inBirthDay.value)
        ? '생일 ‘일’도 골라주세요.'
        : '생일의 월·일을 넣으면 카드에 “🎂 5월 15일 태어난 날 ✨” 배지가 붙어요. 연도는 받지 않아요.';
      hintBirth.classList.remove('is-good');
    }
  }

  /* ── 사진 UI ── */
  function dataUrlBytes(u) {
    const i = String(u || '').indexOf(',');
    if (i < 0) return 0;
    return Math.max(0, Math.floor((u.length - i - 1) * 3 / 4));
  }
  function fmtBytes(n) { return n >= 1024 ? (n / 1024).toFixed(1) + 'KB' : n + 'B'; }
  function renderPhotoUi() {
    const has = !!S.photo;
    photoPreview.hidden = !has;
    photoStyles.hidden = !has;
    photoPick.classList.toggle('has-photo', has);
    photoDropTitle.textContent = has ? '다른 사진으로 바꾸기' : '사진 올리기';
    if (has) {
      photoThumb.src = S.photo;
      photoInfo.textContent = '압축 완료 · ' + fmtBytes(dataUrlBytes(S.photo)) + ' (' + S.photo.length.toLocaleString() + '자)';
    } else {
      photoThumb.removeAttribute('src');
    }
    $$('.style-opt', photoStyles).forEach((b) => {
      const on = b.dataset.photoStyle === S.photoStyle;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    if (S.photoStyle === 'driftbw') {
      hintPhoto.textContent = '🏎️ 흑백 스냅샷은 미드나잇 드리프트 테마에서 촛불이 꺼진 뒤 흑백 필름 프레임으로 쾅 나타나요.';
    } else {
      hintPhoto.textContent = '사진은 받는 화면에서 최대 1080px 고화질로 보여요. 링크를 가진 사람만 볼 수 있고 90일 뒤 자동으로 지워져요.';
    }
  }

  /* ── 사진 리사이즈·압축 (Canvas → WebP/JPEG, 최대 180px, ~수 KB) ── */
  function loadPhotoImage(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type || '')) { reject(new Error('not-image')); return; }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }
  function compressPhoto(img) {
    const steps = [
      { s: 180, q: 0.70 }, { s: 180, q: 0.58 }, { s: 180, q: 0.48 },
      { s: 160, q: 0.46 }, { s: 150, q: 0.42 }, { s: 140, q: 0.38 },
      { s: 128, q: 0.36 }, { s: 120, q: 0.34 }
    ];
    const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
    const side = Math.min(sw, sh);
    const sx = (sw - side) / 2, sy = (sh - side) / 2;
    let best = null;
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      const c = document.createElement('canvas');
      c.width = st.s; c.height = st.s;
      const g = c.getContext('2d');
      g.fillStyle = '#fff6ee'; g.fillRect(0, 0, st.s, st.s);
      g.drawImage(img, sx, sy, side, side, 0, 0, st.s, st.s);
      let url = c.toDataURL('image/webp', st.q);
      if (url.indexOf('data:image/webp') !== 0) url = c.toDataURL('image/jpeg', st.q);
      best = { dataUrl: url, size: st.s, q: st.q };
      if (url.length <= MAX_PHOTO_DATAURL) break;
    }
    return best;
  }
  // 짧은 링크용 고해상도 사진 (서버 저장, 최대 1080px · 약 280KB 이하)
  const HQ_MAX_DATAURL = Math.floor(280 * 1024 * 4 / 3);
  function compressPhotoHQ(img) {
    const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
    const side = Math.min(sw, sh);
    const sx = (sw - side) / 2, sy = (sh - side) / 2;
    const steps = [[1080, 0.82], [1080, 0.72], [960, 0.7], [840, 0.68], [720, 0.66], [720, 0.56]];
    for (let i = 0; i < steps.length; i++) {
      const size = Math.min(steps[i][0], side);
      const c = document.createElement('canvas');
      c.width = size; c.height = size;
      const g = c.getContext('2d');
      g.fillStyle = '#fff6ee'; g.fillRect(0, 0, size, size);
      g.drawImage(img, sx, sy, side, side, 0, 0, size, size);
      let url = c.toDataURL('image/webp', steps[i][1]);
      if (url.indexOf('data:image/webp') !== 0) url = c.toDataURL('image/jpeg', steps[i][1]);
      if (url.length <= HQ_MAX_DATAURL) return { dataUrl: url, size: size };
    }
    return null;
  }
  async function handlePhotoFile(file) {
    if (!file) return;
    if (S.photoBusy) return;
    S.photoBusy = true;
    hintPhoto.textContent = '🪄 사진을 고화질로 준비하는 중…';
    try {
      const img = await loadPhotoImage(file);
      const out = compressPhoto(img);
      if (!out || out.dataUrl.length > MAX_PHOTO_DATAURL + 600) {
        showToast('사진을 압축했지만 링크에 담기엔 너무 커요. 다른 사진을 골라주세요.', 3200);
        S.photoBusy = false;
        renderPhotoUi();
        return;
      }
      S.photo = out.dataUrl;
      let hq = null;
      try { hq = compressPhotoHQ(img); } catch (e) { hq = null; }
      S.photoHQ = hq ? hq.dataUrl : '';
      if (!S.photoStyle) S.photoStyle = 'polaroid';
      renderPhotoUi(); renderPreviewCard(); updatePrimary();
      showToast(hq ? '📸 사진 준비 완료 · 받는 화면엔 ' + hq.size + 'px 고화질로 보여요' : '📸 사진을 ' + out.size + '×' + out.size + ' · ' + fmtBytes(dataUrlBytes(out.dataUrl)) + '로 압축했어요', 2600);
    } catch (e) {
      showToast('이 사진은 열 수 없어요. JPG·PNG·WebP 사진을 골라주세요.', 3000);
      renderPhotoUi();
    }
    S.photoBusy = false;
  }

  function renderEditUi(bump) {
    editBadge.textContent = S.remaining + '회 남음';
    editBadge.classList.toggle('is-zero', S.remaining <= 0);
    if (bump) {
      editBadge.classList.remove('is-bump');
      void editBadge.offsetWidth;
      editBadge.classList.add('is-bump');
    }
    if (!S.created) {
      editHint.textContent = '선물 링크를 만든 뒤에도 이름·사연·테마를 2번까지 고칠 수 있어요.';
    } else if (S.remaining > 0) {
      editHint.textContent = '지금 ' + S.remaining + '회 더 고칠 수 있어요. 내용을 바꾸고 ‘수정 반영’을 누르면 1회 차감돼요.';
    } else {
      editHint.textContent = '수정 횟수를 다 썼어요. 카톡·링크로 공유하면 +1회가 충전돼요!';
    }
    rewardBox.classList.toggle('is-done', !!S.shared);
    btnShareMini.textContent = S.shared ? '공유 완료 ✓' : '공유하고 +1 받기';
  }

  function updatePrimary() {
    if (!S.created) {
      btnPrimary.textContent = '🎁 선물 링크 만들기';
      btnPrimary.classList.remove('is-locked');
    } else if (!contentChanged()) {
      btnPrimary.textContent = '🔗 선물 링크 다시 보기';
      btnPrimary.classList.remove('is-locked');
    } else if (S.remaining > 0) {
      btnPrimary.textContent = '✏️ 수정 반영하기 · 남은 ' + S.remaining + '회';
      btnPrimary.classList.remove('is-locked');
    } else {
      btnPrimary.textContent = '🔒 수정 횟수 소진 — 공유하고 +1';
      btnPrimary.classList.add('is-locked');
    }
  }

  function renderPreviewControls() {
    const playing = previewState === 'playing';
    pvIco.textContent = playing ? '⏸' : (previewState === 'ended' ? '↻' : '▶');
    pvLabel.textContent = playing ? '일시정지' : previewState === 'paused' ? '이어듣기' : previewState === 'ended' ? '다시 듣기' : '미리듣기';
    btnPreview.classList.toggle('is-playing', playing);
    const who = S.to.trim() ? callName(S.to.trim()) + ' 생일 노래 ♪' : '생일 노래 ♪';
    if (playing) previewStatus.textContent = '미리듣기 중 · ' + who;
    else if (previewState === 'paused') previewStatus.textContent = '일시정지됨 — 다시 누르면 이어서 재생돼요';
    else if (previewState === 'ended') previewStatus.textContent = '노래가 끝났어요. 다시 들으려면 눌러주세요';
    else previewStatus.textContent = '누르면 고른 샘플 곡이 처음부터 끝까지 자연스럽게 흘러요';
    $$('.song-opt', songList).forEach((b) => {
      const ic = b.querySelector('.song-play');
      if (ic) ic.textContent = (playing && b.dataset.song === S.song) ? '⏸' : '▶';
    });
  }

  function startPreview() {
    try { SamplePlayer.stop(); } catch (e) {}
    Engine.setSong(S.song);
    gcProgress.style.width = '0%';
    Engine.play({ restart: true });
  }

  function loadEdits() {
    const saved = store.get('sb_edit_' + S.cardId, null);
    if (saved && typeof saved === 'object') {
      S.remaining = Math.max(0, Math.min(9, Number(saved.remaining) || 0));
      S.shared = !!saved.shared;
    } else {
      S.remaining = 2; S.shared = false;
    }
  }
  function saveEdits() {
    if (!S.cardId) return;
    store.set('sb_edit_' + S.cardId, { remaining: S.remaining, shared: S.shared });
  }

  function validateFields() {
    const to = S.to.trim();
    if (!to) {
      inTo.classList.remove('shake'); void inTo.offsetWidth; inTo.classList.add('shake');
      inTo.focus();
      showToast('받는 사람 이름을 적어주세요');
      return false;
    }
    const both = to + ' ' + S.msg + ' ' + S.from;
    if (BAD_WORDS.some((w) => both.indexOf(w) !== -1)) {
      showToast('이름이나 사연에 쓸 수 없는 표현이 있어요');
      return false;
    }
    return true;
  }

  function createOrUpdateCard(opts) {
    opts = opts || {};
    const first = !S.created;
    if (first) {
      S.cardId = randomId();
      S.date = todayYMD();
      loadEdits();
    }
    if (!S.date) S.date = todayYMD();
    const payload = normalizePayload({
      id: S.cardId, to: S.to, from: S.from, msg: S.msg, song: S.song, theme: S.theme,
      birth: S.birth, photo: S.photo, photoStyle: S.photoStyle, tag: S.tag, d: S.date
    });
    const base = location.origin + location.pathname;
    S.link = base + '?card=' + encodeCard(payload);
    S.lastKey = contentKey();
    S.created = true;
    saveEdits();

    linkOut.value = S.link;
    btnOpenLink.href = S.link;
    shareLede.textContent = payload.to + '에게 보낼 선물 링크가 준비됐어요. 카톡으로 보내면 받는 사람이 한 번 탭하는 순간 노래와 케이크가 터져요.';
    sharePanel.hidden = false;
    // 링크 길이 가드 — 사진이 들어가도 무리 없도록
    if (S.link.length > MAX_LINK_LEN) {
      linkGuard.hidden = false;
      linkGuard.textContent = '📎 링크가 ' + S.link.length.toLocaleString() + '자로조금 길어요. 카톡·브라우저에선 잘 열리지만 일부 앱에서 잘리면 사진 없이 다시 만들어 주세요.';
    } else if (S.photo) {
      linkGuard.hidden = false;
      linkGuard.textContent = '📎 사진 포함 링크 ' + S.link.length.toLocaleString() + '자 — 짧은 링크를 만드는 중이에요 (안 되면 이 긴 링크로 보내도 돼요).';
    } else {
      linkGuard.hidden = true;
    }

    renderEditUi(!first);
    updatePrimary();

    // 짧은 링크로 바꾸기 (서버 저장). 실패하면 위의 긴 링크를 그대로 둔다.
    const longLink = S.link;
    const prev = S.short;
    S.short = null;
    S.shortPending = createShortCard(payload, S.photoHQ).then((j) => {
      if (S.link !== longLink) { deleteShortCard(j.id, j.deleteToken); return; } // 그 사이 다시 수정됨
      S.short = { id: j.id, token: j.deleteToken };
      S.link = base + '?c=' + j.id;
      linkOut.value = S.link;
      btnOpenLink.href = S.link;
      linkGuard.hidden = false;
      linkGuard.textContent = '🔗 짧은 링크로 바꿨어요. 카드는 90일 뒤 자동으로 지워져요.';
      if (prev) deleteShortCard(prev.id, prev.token);
    }).catch(() => { if (prev) S.short = prev; });
    S.shortPending.finally(() => { S.shortPending = null; });

    if (!opts.silent) {
      showToast(first ? '🎁 선물 링크를 만들었어요!' : '✏️ 수정했어요! 남은 무료 수정 ' + S.remaining + '회', 2600);
      setTimeout(() => { try { sharePanel.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {} }, 60);
    }
  }

  function promptShareForEdit() {
    rewardBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
    rewardBox.classList.remove('shake'); void rewardBox.offsetWidth; rewardBox.classList.add('shake');
    showToast('수정 횟수를 다 썼어요. 공유하면 +1회가 충전돼요!', 2800);
  }

  function onPrimary() {
    if (!validateFields()) return;
    if (S.created && contentChanged()) {
      if (S.remaining <= 0) { promptShareForEdit(); return; }
      S.remaining -= 1;
      createOrUpdateCard();
      return;
    }
    if (S.created) {
      sharePanel.hidden = false;
      sharePanel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      showToast('이미 링크가 준비돼 있어요. 아래에서 공유해 보세요!');
      return;
    }
    createOrUpdateCard();
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* fall through */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.className = 'clip-ta';
      document.body.appendChild(ta);
      ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  /* ══════════════════════════════════════════════════════════════
     공유 보상(+1) 판정 — v0.3.1
     ──────────────────────────────────────────────────────────────
     보상은 "명시적인 공유 액션"을 실제로 거친 경우에만 충전한다.
       1) navigator.share() 가 성공(resolve) → 공유 시트를 거침 → +1
       2) navigator.share() 가 AbortError → 사용자가 공유를 취소 → +0
       3) navigator.share() 가 그 밖의 오류(NotAllowedError·TypeError 등) 또는 미지원
          → 자동으로 클립보드를 복사해 버리지 않는다. 공유 패널로 안내해
            사용자가 ‘복사’ 버튼을 직접 누른 경우에만(클립보드 복사 성공 = 명시적 공유 액션) +1
     ⚠ 브라우저 한계 (100% 확정 불가):
       - navigator.share() 의 resolve 는 스펙상 "공유가 전달(또는 수락)됨"이지만,
         일부 인앱 브라우저(구형 카톡·웨일 등)는 공유 시트 없이 즉시 resolve 하거나,
         반대로 취소인데도 resolve 로 응답할 수 있다. "상대방에게 실제로 도착했는지"는
         웹 API 로 확인할 수 없다.
       - 클립보드 복사 성공도 실제 전송 여부(붙여넣어 보냈는지)는 알 수 없다.
       - 그래서 "공유 시트를 열었거나, 직접 복사 버튼을 눌러 복사했다"까지만 인정하고
         코드가 몰래(자동으로) 복사/충전하는 상태는 없앤다.
     ══════════════════════════════════════════════════════════════ */
  function grantShareReward(toastMsg) {
    if (!S.created) return false;
    if (S.shared) { showToast('이 카드는 이미 공유 보상을 받았어요'); return false; }
    S.shared = true;
    S.remaining += 1;
    saveEdits();
    renderEditUi(true);
    updatePrimary();
    btnCopy.classList.remove('is-reward-ready');
    showToast(toastMsg || '🎉 공유 완료! 무료 수정 +1회가 충전됐어요', 2800);
    return true;
  }

  function showShareFallback(msg) {
    sharePanel.hidden = false;
    btnCopy.classList.add('is-reward-ready');
    try { sharePanel.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
    try { btnCopy.classList.remove('shake'); void btnCopy.offsetWidth; btnCopy.classList.add('shake'); } catch (e) {}
    showToast(msg, 3400);
  }

  function oneLine(msg, max) {
    const first = String(msg || '').split('\n').map((x) => x.trim()).filter(Boolean)[0] || '';
    max = max || 40;
    return first.length > max ? first.slice(0, max - 1) + '…' : first;
  }
  async function doShare() {
    if (!S.created) {
      if (!validateFields()) return;
      createOrUpdateCard({ silent: true });
    }
    const to = S.to.trim();
    const title = callName(to) + ' 생일 축하해! 🎂';
    const text = oneLine(S.msg) || '한 번 탭하면 생일 노래가 시작돼요 🎵';
    // 짧은 링크가 만들어지는 중이면 최대 4초 기다렸다가 공유
    if (S.shortPending) {
      try { await Promise.race([S.shortPending, new Promise((r) => setTimeout(r, 4000))]); } catch (e) {}
    }
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: title, text: text, url: S.link });
        // 공유 시트를 실제로 거쳐 resolve → 보상 (이미 받은 카드면 안내만)
        if (!S.shared) grantShareReward('🎉 공유 완료! 무료 수정 +1회가 충전됐어요');
        else showToast('공유 시트로 카드를 보냈어요 💌');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') {
          showToast('공유를 취소했어요. 실제로 공유하면 수정 +1회가 충전돼요', 2600);
          return; // 사용자가 취소 → 충전 없음
        }
        // 공유 시트 자체를 열지 못함 → 자동 복사 금지, 명시적 복사 버튼으로 안내
        showShareFallback('공유 시트를 열지 못했어요. 아래 ‘복사’ 버튼을 눌러 링크를 직접 복사하면 +1이 충전돼요');
        return;
      }
    }
    // navigator.share 미지원(PC 브라우저 등) → 자동 복사하지 않고 명시적 복사 버튼을 안내
    showShareFallback('이 브라우저는 공유 시트가 없어요. 아래 ‘복사’ 버튼을 눌러 링크를 직접 복사하면 +1이 충전돼요');
  }

  function updateSongOptionUi() {
    $$('.song-opt', songList).forEach((b) => b.classList.toggle('is-on', b.dataset.song === S.song));
  }

  /* ══════════════════════════════════════════════════════════════════
     유료 티어 · 간편결제 모달 & 샘플 카드 미리보기 — v0.4.0 B안
     ══════════════════════════════════════════════════════════════════ */
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  function renderModalPersonal() {
    if (!upModalPersonal) return;
    const name = S.to.trim();
    const mLines = S.msg.trim() ? S.msg.trim().split('\n') : [];
    const bits = [];
    if (name) bits.push('“' + callName(name) + '”');
    if (fmtBirthLabel(S.birth)) bits.push(fmtBirthLabel(S.birth));
    if (mLines.length) bits.push('“' + mLines[0] + '”' + (mLines.length > 1 ? ' 외 ' + (mLines.length - 1) + '줄' : ''));
    if (bits.length) {
      upModalPersonal.textContent = '🎤 ' + bits.join(' · ') + ' — 이 정보가 AI 맞춤곡의 실제 보컬 가사에 들어가요.';
    } else {
      upModalPersonal.textContent = '이름 · 생일(월·일) · 사연을 적으면, 그 내용이 AI 맞춤곡의 실제 보컬 가사에 들어가요.';
    }
  }
  function renderPayModal(tierId) {
    const t = TIERS[tierId] || TIERS.standard;
    selTier = t.id;
    if (modalTitle) modalTitle.innerHTML = esc(t.name) + ' <span class="pay-tier-price">' + esc(t.priceText) + '</span>';
    if (payTierSummary) payTierSummary.innerHTML = t.features.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('');
    if (payTierNote) payTierNote.textContent = t.note;
    if (payTierTabs) $$('.pay-tier-tab', payTierTabs).forEach(function (b) {
      const on = b.dataset.tier === t.id;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    renderPayMode();
    resetPayFlow();
    renderModalPersonal();
  }
  function openModal(tierId) {
    if (inPayEmail && !inPayEmail.value) inPayEmail.value = store.get('sb_pay_email', '');
    if (inLookupOrder && !inLookupOrder.value) inLookupOrder.value = store.get('sb_last_order', '');
    if (inLookupEmail && !inLookupEmail.value) inLookupEmail.value = store.get('sb_pay_email', '');
    renderPayModal(tierId || 'standard');
    modalUpgrade.hidden = false;
    document.body.style.overflow = 'hidden';
    try { SamplePlayer.stop(); } catch (e) {}
  }
  function closeModal() {
    if (!modalUpgrade) return;
    clearConfirmCooldown();
    modalUpgrade.hidden = true;
    document.body.style.overflow = '';
  }
  function selectSample(id, opts) {
    opts = opts || {};
    if (!SONGS[id] || !SONGS[id].sample) return;
    S.song = id;
    updateSongOptionUi();
    renderPreviewCard();
    updatePrimary();
    if (!opts.keepPreview && (previewState === 'playing' || previewState === 'paused')) {
      previewState = 'idle'; Engine.stop(); renderPreviewControls();
    }
  }
  function openDemoCard(sampleId, opts) {
    opts = opts || {};
    const sid = (sampleId && SONGS[sampleId] && SONGS[sampleId].sample) ? sampleId
      : (SONGS[S.song] && SONGS[S.song].sample ? S.song : 'lover');
    if (sampleId && SONGS[sampleId]) S.song = sid;
    try { SamplePlayer.stop(); } catch (e) {}
    try { if (previewState === 'playing' || previewState === 'paused') { previewState = 'idle'; } Engine.stop(); renderPreviewControls(); } catch (e) {}
    const preset = SAMPLE_DEMOS[sid] || SAMPLE_DEMOS.lover;
    // 샘플 카드의 ‘이 곡으로 카드 보기’는 그 곡에 맞는 예시 카드로 꽉 채우고,
    // 만들기 화면의 ‘샘플 곡으로 카드 미리보기’는 내가 적은 값(있으면)과 고른 테마를 이어 쓴다.
    const usePreset = !!opts.fromSample;
    const payload = normalizePayload({
      id: 'demo' + (S.cardId || ''),
      to: usePreset ? preset.to : (S.to.trim() || preset.to),
      from: usePreset ? preset.from : (S.from.trim() || preset.from),
      msg: usePreset ? preset.msg : (S.msg.trim() || preset.msg),
      song: sid,
      theme: usePreset ? preset.theme : S.theme,
      birth: usePreset ? '' : S.birth,
      photo: usePreset ? '' : S.photo,
      photoStyle: usePreset ? 'polaroid' : S.photoStyle,
      tag: usePreset ? '' : S.tag,
      d: S.date || todayYMD()
    });
    closeModal();
    try { history.pushState({ demo: 1 }, '', location.pathname + '?demo=' + encodeCard(payload)); } catch (e) {}
    enterReceive(payload, { demo: true });
  }
  /* ══════════════════════════════════════════════════════════════════
     v0.6.0 · 결제 E2E — 주문 생성 → (테스트 승인 / 토스 승인) → 주문 상태 → 내 주문 찾기
     ══════════════════════════════════════════════════════════════════ */
  let payOrder = null;      // { orderId, amount, orderName, tier, email }
  let payBusy = false;
  let payPaymentKey = '';   // 토스 결제창에서 돌아온 paymentKey (실결제 경로)
  // v0.6.2: live 모드에서 토스 결제창 복귀 시 자동 승인 — 평소엔 확인 중 안내만 보여 주고, 승인 실패했을 때만 버튼을 노출한다.
  // v0.6.3: 승인 실패를 일시적(다시 확인하기)과 확정적(처음부터 다시 결제하기)으로 갈라 안내한다.
  // v0.7.1: 승인 실패 종류를 retry·restart·lookup·mismatch로 나누고, 토스 한국어 안내·rate_limited 4초 쿨다운을 붙인다.
  let payAutoReturn = false;
  let payConfirmFailed = false;
  let payConfirmKind = '';     // '' | 'retry'(다시 확인하기) | 'restart'(처음부터 다시 결제하기) | 'lookup'(내 주문 찾기 유도) | 'mismatch'(이중 결제 방지 안내)
  let payConfirmErr = '';      // 기본 안내 문장(뒷문장·코드 제외)
  let payConfirmErrCode = '';  // 토스 원본 에러 코드(괄호 안에 작게 표시)
  let payConfirmCooldown = 0;  // rate_limited 쿨다운 남은 초
  let payConfirmCooldownTimer = null;
  const PAY_CONFIRM_COOLDOWN_SEC = 4;

  function useTossPay() { return !!PAY_CONFIG.tossClientKey; }
  // v0.7.0: 결제수단 선택(신용·체크카드 / 토스페이 / 카카오페이)
  //  - 카드: 토스페이먼츠 통합결제창(method 'CARD')
  //  - 토스페이·카카오페이: v2 SDK 자체창(method 'CARD' + card.flowMode 'DIRECT' + card.easyPay) — 테스트 키에서 동작 확인
  const PAY_METHODS = {
    card: { id: 'card', label: '신용·체크카드', icon: '💳', easyPay: '' },
    tosspay: { id: 'tosspay', label: '토스페이', icon: '💙', easyPay: 'TOSSPAY' },
    kakaopay: { id: 'kakaopay', label: '카카오페이', icon: '💛', easyPay: 'KAKAOPAY' }
  };
  let payMethod = 'card';
  function currentPayMethod() { return PAY_METHODS[payMethod] || PAY_METHODS.card; }
  function renderPayMethodUi() {
    if (!payMethodPick) return;
    $$('.pay-method-opt', payMethodPick).forEach(function (b) {
      const on = b.dataset.payMethod === payMethod;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }
  // 테스트 키(test_ck_…)거나 키가 없으면 화면에 '테스트 결제' 표시를 유지한다(실제 청구 없음).
  function isTestKey() { const k = PAY_CONFIG.tossClientKey || ''; return !k || k.indexOf('test_') === 0; }
  // v0.6.3: confirm 실패가 재시도로 회복될 수 있는지 판정한다 ( 서버 supabase/functions/payments/index.ts confirm 응답 기준 ).
  // 일시적: 실제 네트워크 예외(status 0) · 5xx · pg_unreachable(502) · save_failed · read_failed · rate_limited(429) · pay_unavailable.
  // 확정적: invalid_amount · not_pending · not_found · bad_request · missing_payment_key · pay_failed(카드 거절 등) · pay_mismatch 등 4xx.
  function isConfirmRetryable(status, data) {
    const err = data && data.error ? String(data.error) : '';
    if (err === 'invalid_amount' || err === 'not_pending' || err === 'not_found' || err === 'bad_request' ||
        err === 'missing_payment_key' || err === 'pay_failed' || err === 'pay_mismatch' || err === 'bad_action') return false;
    if (err === 'save_failed' || err === 'read_failed' || err === 'pg_unreachable' ||
        err === 'rate_limited' || err === 'pay_unavailable') return true;
    if (!status || status >= 500 || status === 429) return true; // status 0(실제 네트워크 예외) · 일시적 서버 오류
    if (status >= 400) return false; // 그 밖의 4xx는 다시 호출해도 결과가 같다
    return true;
  }

  // v0.6.1: 모드(테스트/실결제)에 따라 모달·확인·완료 단계의 '테스트' 문구를 모두 바꾼다.
  function setPayModeTexts(test) {
    if (tiersHint) tiersHint.innerHTML = test
      ? '티어를 누르면 <b>결제·주문</b> 안내가 열려요. 지금은 <b>테스트 결제 모드</b>라 실제 카드 청구 없이 주문 생성·승인·내 주문 찾기까지 미리 체험할 수 있어요.'
      : '티어를 누르면 <b>결제·주문</b> 안내가 열려요. 토스페이로 결제하면 주문 생성·승인·내 주문 찾기까지 이어서 진행돼요.';
    if (payConfirmBadge) payConfirmBadge.textContent = test ? '🧪 테스트 결제 · 실제 청구되지 않아요' : '💳 결제 확인 · 아래 내용을 확인해 주세요';
    if (payConfirmHint) payConfirmHint.innerHTML = test
      ? '아래 버튼을 누르면 서버가 주문 금액을 다시 확인한 뒤 <b>테스트 결제 승인</b>으로 상태를 바꿔요. 실제 카드 청구는 없어요.'
      : '아래 버튼을 누르면 서버가 주문 금액을 다시 확인한 뒤 <b>결제 승인</b>을 확인해요.';
    if (btnPayConfirm) btnPayConfirm.innerHTML = test ? '🧪 테스트 결제 승인하기' : '💳 결제 승인 확인하기';
    if (payDoneBadge) payDoneBadge.textContent = test ? '✅ 주문 접수 완료 · 테스트 결제' : '✅ 주문 접수 완료';
    if (payDoneHint) payDoneHint.innerHTML = test
      ? '🧪 <b>테스트 결제</b>라 실제 카드 청구는 없었어요. 주문번호와 이메일로 <b>내 주문 찾기</b>에서 다시 확인할 수 있어요.'
      : '주문번호와 이메일로 <b>내 주문 찾기</b>에서 다시 확인할 수 있어요.';
    if (payFine) payFine.textContent = test
      ? 'AI 맞춤곡은 생성형 AI가 가사와 보컬을 만들며, 이름 발음이 틀리거나 가사가 빠지면 1회 무료로 다시 만들어 드려요. 지금은 테스트 결제 단계라 실제 카드 청구·곡 생성은 이뤄지지 않아요.'
      : 'AI 맞춤곡은 생성형 AI가 가사와 보컬을 만들며, 이름 발음이 틀리거나 가사가 빠지면 1회 무료로 다시 만들어 드려요. 곡 생성은 정식 오픈 때 열려요.';
  }
  function orderStatusKo(s) {
    switch (s) {
      case 'paid': return '결제 완료';
      case 'pending': return '결제 대기';
      case 'failed': return '결제 실패';
      case 'canceled': return '결제 취소';
      case 'refunded': return '환불 완료';
      default: return '확인 중';
    }
  }
  function renderPayMode() {
    const toss = useTossPay();
    const test = isTestKey();
    const pm = currentPayMethod();
    setPayModeTexts(test);
    renderPayMethodUi();
    if (!toss) {
      if (payEyebrow) payEyebrow.textContent = '🧪 테스트 결제 · 실제 청구되지 않아요';
      if (btnPay) btnPay.innerHTML = '🧪 테스트 결제 진행하기 <span class="pay-soon">실제 청구 없음</span>';
      if (payNote) payNote.innerHTML = '지금은 <b>테스트 결제 모드</b>예요. 주문은 실제로 만들어지고 서버가 금액과 상태를 검증하지만, <b>카드 청구는 일어나지 않아요</b>. 실제 토스페이 결제는 PG 가입·키 등록 뒤 열려요.';
      return;
    }
    if (test) {
      if (payEyebrow) payEyebrow.textContent = '🧪 테스트 결제 · 실제 청구되지 않아요 (토스페이먼츠 테스트)';
      if (btnPay) btnPay.innerHTML = esc(pm.icon + ' ' + pm.label + ' 테스트 결제하기') + ' <span class="pay-soon">실제 청구 없음</span>';
      if (payNote) payNote.innerHTML = esc(pm.label) + ' <b>테스트 결제창</b>을 열어요. 주문과 승인은 실제 서버·토스페이먼츠 승인 API를 거치지만 <b>실제 카드 청구는 없어요</b>. 결제가 끝나면 이 화면으로 돌아와 서버가 승인을 확인해요.';
    } else {
      if (payEyebrow) payEyebrow.textContent = '💳 ' + pm.label + '로 결제하기';
      if (btnPay) btnPay.innerHTML = esc(pm.icon + ' ' + pm.label + '로 결제하기');
      if (payNote) payNote.innerHTML = esc(pm.label) + ' 결제창으로 이동해요. 결제가 끝나면 이 화면으로 돌아와 서버가 승인을 확인해요.';
    }
  }

  function showPayStep(step) {
    if (payFormStep) payFormStep.hidden = step !== 'form';
    if (payConfirmStep) payConfirmStep.hidden = step !== 'confirm';
    if (payDoneStep) payDoneStep.hidden = step !== 'done';
    const sheet = modalUpgrade && modalUpgrade.querySelector('.modal-sheet');
    if (sheet && step !== 'form') { try { sheet.scrollTop = 0; } catch (e) {} }
  }
  function resetPayFlow(force) {
    if (payBusy && !force) return;
    clearConfirmCooldown();
    payOrder = null;
    payPaymentKey = '';
    payAutoReturn = false;
    payConfirmFailed = false;
    payConfirmKind = '';
    payConfirmErr = '';
    payConfirmErrCode = '';
    if (btnPayConfirm) { btnPayConfirm.hidden = false; btnPayConfirm.disabled = false; }
    showPayStep('form');
    if (lookupResult) { lookupResult.hidden = true; lookupResult.textContent = ''; lookupResult.classList.remove('is-good', 'is-error'); }
    if (hintPayEmail) { hintPayEmail.classList.remove('is-error'); hintPayEmail.innerHTML = PAY_EMAIL_HINT; }
  }

  // 결제 전 작성 상태를 sessionStorage에 저장 — 토스 결제창을 돌아왔을 때 복원한다.
  function savePayDraft() {
    try {
      store.sessSet(PAY_DRAFT_KEY, JSON.stringify({
        to: S.to, from: S.from, msg: S.msg, song: S.song, theme: S.theme, birth: S.birth,
        photo: S.photo, photoStyle: S.photoStyle, tag: S.tag, date: S.date, tier: selTier, email: inPayEmail ? inPayEmail.value : ''
      }));
    } catch (e) {}
  }
  function restorePayDraft() {
    let d = null;
    try { const raw = store.sess(PAY_DRAFT_KEY); d = raw ? JSON.parse(raw) : null; } catch (e) { d = null; }
    if (!d || typeof d !== 'object') return false;
    if (typeof d.to === 'string') S.to = clean(d.to).slice(0, 12);
    if (typeof d.from === 'string') S.from = clean(d.from).slice(0, 12);
    if (typeof d.msg === 'string') S.msg = clean(d.msg).slice(0, 180);
    if (typeof d.song === 'string' && SONGS[d.song]) S.song = d.song;
    if (typeof d.theme === 'string' && THEME_IDS.indexOf(d.theme) !== -1) S.theme = d.theme;
    if (typeof d.birth === 'string' && validBirth(d.birth)) S.birth = normalizeBirth(d.birth);
    if (typeof d.photo === 'string') S.photo = d.photo;
    if (typeof d.photoStyle === 'string' && PHOTO_STYLES.indexOf(d.photoStyle) !== -1) S.photoStyle = d.photoStyle;
    if (typeof d.tag === 'string' && PARTY_TAGS.indexOf(d.tag) !== -1) S.tag = d.tag;
    if (typeof d.date === 'string') S.date = d.date;
    if (typeof d.tier === 'string' && TIERS[d.tier]) selTier = d.tier;
    if (typeof d.email === 'string' && inPayEmail) inPayEmail.value = d.email;
    try { syncFromState(); } catch (e) {}
    return true;
  }

  async function payApi(payload) {
    const res = await fetch(PAY_API, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), cache: 'no-store'
    });
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    return { status: res.status, data: data || {} };
  }
  function payErrText(code) {
    switch (code) {
      case 'invalid_amount': return '주문 금액과 결제 금액이 달라 승인할 수 없어요.';
      case 'not_found': return '주문을 찾을 수 없어요. 주문번호와 이메일을 확인해 주세요.';
      case 'rate_limited': return '요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.';
      case 'bad_email': return '이메일 주소 형식을 확인해 주세요.';
      case 'bad_tier': return '티어 정보를 확인하지 못했어요. 다시 골라 주세요.';
      case 'not_pending': return '이 주문은 이미 처리되어 승인할 수 없어요. 내 주문 찾기에서 상태를 확인해 주세요.';
      case 'pay_failed': return '결제가 승인되지 않았어요.';
      case 'missing_payment_key': return '결제 정보가 비어 있어 승인할 수 없어요.';
      case 'bad_request': return '결제 요청을 처리하지 못했어요.';
      case 'pay_unavailable': return '지금은 결제를 받을 수 없어요. 잠시 뒤 다시 시도해 주세요.';
      case 'pg_unreachable': return '결제사 확인이 지연되고 있어요. 잠시 뒤 다시 시도해 주세요.';
      case 'save_failed': return '주문 정보를 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
      default: return '결제 서버와 통신하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    }
  }
  // v0.7.1: rate_limited(429) 4초 쿨다운 — "다시 확인하기" 연타를 막고 카운트다운 뒤 다시 연다.
  function clearConfirmCooldown() {
    if (payConfirmCooldownTimer) { clearInterval(payConfirmCooldownTimer); payConfirmCooldownTimer = null; }
    payConfirmCooldown = 0;
  }
  function startConfirmCooldown(sec) {
    clearConfirmCooldown();
    payConfirmCooldown = sec;
    if (btnPayConfirm) { btnPayConfirm.disabled = true; btnPayConfirm.textContent = '다시 확인하기 (' + payConfirmCooldown + '초)'; }
    payConfirmCooldownTimer = setInterval(function () {
      payConfirmCooldown -= 1;
      if (payConfirmCooldown <= 0) {
        clearConfirmCooldown();
        if (payConfirmKind === 'retry') applyConfirmUi();
        return;
      }
      if (payConfirmKind === 'retry' && btnPayConfirm && !btnPayConfirm.hidden) {
        btnPayConfirm.disabled = true;
        btnPayConfirm.textContent = '다시 확인하기 (' + payConfirmCooldown + '초)';
      }
    }, 1000);
  }
  // v0.7.1: 승인 실패 응답을 화면 동작 종류와 문구로 정리한다 (서버 confirm 응답 기준).
  //  - not_pending + status 'failed' → restart("승인되지 않은 주문이에요. 처음부터 다시 결제해 주세요.")
  //  - not_pending + 그 밖의 상태(paid/refunded/canceled 등) → lookup("이미 처리된 주문이에요. 내 주문 찾기에서 상태를 확인해 주세요.")
  //  - pay_mismatch → mismatch(이중 결제 방지 안내·고객센터 문의, 재결제 버튼 숨김)
  //  - 그 밖: 토스 한국어 message(tossMessage)가 있으면 우선하고 원본 code는 괄호에 덧붙인다.
  function describeConfirmFailure(status, data) {
    const d = data || {};
    const err = d.error ? String(d.error) : '';
    if (err === 'not_pending') {
      if (d.status === 'failed') {
        return { kind: 'restart', base: '승인되지 않은 주문이에요.', code: '', toast: '승인되지 않은 주문이에요. 처음부터 다시 결제해 주세요.' };
      }
      // v0.7.3: 취소된 주문은 처음부터 다시 결제할 수 있게 재결제 버튼을 노출한다(기존 failed와 같은 restart)
      if (d.status === 'canceled') {
        return { kind: 'restart', base: '취소된 주문이에요.', code: '', toast: '취소된 주문이에요. 처음부터 다시 결제해 주세요.' };
      }
      return { kind: 'lookup', base: '이미 처리된 주문이에요. 내 주문 찾기에서 상태를 확인해 주세요.', code: '', toast: '이미 처리된 주문이에요. 내 주문 찾기에서 상태를 확인해 주세요.' };
    }
    if (err === 'pay_mismatch') {
      return {
        kind: 'mismatch',
        base: '결제 확인 중 주문 정보가 일치하지 않아요. 이중 결제를 막기 위해 다시 결제하지 마시고, 주문번호를 복사해 고객센터(032-831-7579 / angelsanho@gmail.com)로 문의해 주세요.',
        code: '',
        toast: '결제 확인 중 주문 정보가 일치하지 않아요. 고객센터로 문의해 주세요.'
      };
    }
    const code = d.code ? String(d.code) : '';
    const toss = typeof d.tossMessage === 'string' ? d.tossMessage.trim() : (typeof d.message === 'string' ? d.message.trim() : '');
    const retry = isConfirmRetryable(status, d);
    let base;
    if (toss) base = /[.!?…]$/.test(toss) ? toss : toss + '.';
    else if (code) base = '결제 승인에 실패했어요.';
    else base = payErrText(err).replace(/\s*잠시 뒤 다시 시도해 주세요\.\s*$/, '');
    return { kind: retry ? 'retry' : 'restart', base: base, code: code, toast: base + (code ? ' (' + code + ')' : '') };
  }
  function confirmErrHtml() {
    return esc(payConfirmErr || '결제 승인을 확인하지 못했어요.') + (payConfirmErrCode ? ' <small>(' + esc(payConfirmErrCode) + ')</small>' : '');
  }
  function guideLookup() {
    if (!orderLookup) return;
    try { orderLookup.open = true; } catch (e) {}
    if (inLookupOrder && payOrder && payOrder.orderId) inLookupOrder.value = payOrder.orderId;
    try { orderLookup.scrollIntoView({ block: 'nearest' }); } catch (e) {}
  }

  async function startPay() {
    if (payBusy) return;
    const email = String(inPayEmail ? inPayEmail.value : '').trim();
    // v0.6.1: 이메일은 필수 — 주문 확인·곡 전달·내 주문 찾기에 쓰인다
    if (!email || email.length > 120 || !EMAIL_RE.test(email)) {
      const msg = !email ? '이메일 주소를 꼭 적어 주세요. 주문 확인과 곡 전달, 내 주문 찾기에 쓰여요.' : '이메일 주소를 정확히 적어 주세요. (예: name@example.com)';
      if (hintPayEmail) { hintPayEmail.textContent = msg; hintPayEmail.classList.add('is-error'); }
      try { inPayEmail.classList.remove('shake'); void inPayEmail.offsetWidth; inPayEmail.classList.add('shake'); inPayEmail.focus(); } catch (e) {}
      return;
    }
    if (hintPayEmail) { hintPayEmail.classList.remove('is-error'); hintPayEmail.innerHTML = PAY_EMAIL_HINT; }
    payBusy = true;
    const oldLabel = btnPay ? btnPay.innerHTML : '';
    if (btnPay) { btnPay.disabled = true; btnPay.textContent = '주문을 준비하는 중…'; }
    savePayDraft();
    try {
      const r = await payApi({ action: 'create', tier: selTier, buyerEmail: email });
      if (r.status !== 201 || !r.data.orderId) {
        showToast(payErrText(r.data.error), 3200);
        return;
      }
      // v0.7.3: cancel 호출에 쓸 email도 payOrder에 함께 보관한다(sessionStorage에도 같이 저장)
      payOrder = { orderId: r.data.orderId, amount: r.data.amount, orderName: r.data.orderName, tier: selTier, email: email };
      store.set('sb_pay_email', email);
      store.set('sb_last_order', r.data.orderId);
      try { store.sessSet(PAY_ORDER_KEY, JSON.stringify(payOrder)); } catch (e) {} // 토스 결제창 돌아왔을 때 상품명·금액·이메일 복원용
      if (!useTossPay()) showPayConfirm();
      else await startTossPayment();
    } catch (e) {
      showToast(payErrText('network'), 3200);
    } finally {
      payBusy = false;
      if (btnPay) { btnPay.disabled = false; btnPay.innerHTML = oldLabel; }
    }
  }

  function showPayConfirm(opts) {
    if (!payOrder) return;
    if ($('pay-confirm-order')) $('pay-confirm-order').textContent = payOrder.orderId;
    if ($('pay-confirm-item')) $('pay-confirm-item').textContent = payOrder.orderName || ((TIERS[payOrder.tier] || TIERS.standard).name + ' AI 맞춤곡');
    if ($('pay-confirm-amount')) $('pay-confirm-amount').textContent = fmtNum(payOrder.amount) + '원';
    payAutoReturn = !!(opts && opts.auto) && !isTestKey();
    clearConfirmCooldown();
    payConfirmFailed = false;
    payConfirmKind = '';
    payConfirmErr = '';
    payConfirmErrCode = '';
    applyConfirmUi();
    showPayStep('confirm');
  }

  // v0.6.2: 확인 단계 표시 — 테스트 모드는 기존 수동 승인 버튼 유지, live 자동 승인 중이면 버튼 숨김, 실패했을 때만 버튼 노출
  // v0.6.3: 일시적 실패는 "다시 확인하기", 결과가 정해진 실패는 "처음부터 다시 결제하기"
  function applyConfirmUi() {
    if (btnPayConfirm) btnPayConfirm.hidden = false;
    if (isTestKey()) {
      if (btnPayConfirm) { btnPayConfirm.disabled = false; btnPayConfirm.innerHTML = '🧪 테스트 결제 승인하기'; }
      return;
    }
    if (payConfirmFailed) {
      if (payConfirmKind === 'mismatch') {
        // v0.7.1: 이중 결제를 막기 위해 재결제 버튼을 숨기고 고객센터 문의만 안내한다 (주문번호는 위 목록에 그대로 표시)
        if (payConfirmBadge) payConfirmBadge.textContent = '⚠️ 주문 정보가 일치하지 않아요';
        if (payConfirmHint) payConfirmHint.textContent = payConfirmErr;
        if (btnPayConfirm) btnPayConfirm.hidden = true;
        return;
      }
      if (payConfirmKind === 'lookup') {
        // v0.7.1: 이미 처리된 주문(paid/refunded/canceled 등) — 재결제 버튼을 숨기고 내 주문 찾기로 유도한다
        if (payConfirmBadge) payConfirmBadge.textContent = '⚠️ 이미 처리된 주문이에요';
        if (payConfirmHint) payConfirmHint.textContent = payConfirmErr;
        if (btnPayConfirm) btnPayConfirm.hidden = true;
        guideLookup();
        return;
      }
      if (payConfirmKind === 'retry') {
        if (payConfirmBadge) payConfirmBadge.textContent = '⚠️ 결제 승인을 확인하지 못했어요';
        if (payConfirmHint) payConfirmHint.innerHTML = confirmErrHtml() + ' 잠시 뒤 다시 확인하기를 눌러 주세요.';
        if (btnPayConfirm) {
          btnPayConfirm.textContent = payConfirmCooldown > 0 ? ('다시 확인하기 (' + payConfirmCooldown + '초)') : '다시 확인하기';
          btnPayConfirm.disabled = payConfirmCooldown > 0;
        }
        return;
      }
      if (payConfirmBadge) payConfirmBadge.textContent = '⚠️ 결제를 다시 진행해 주세요';
      if (payConfirmHint) payConfirmHint.innerHTML = confirmErrHtml() + ' 처음부터 다시 결제해 주세요.';
      if (btnPayConfirm) { btnPayConfirm.textContent = '처음부터 다시 결제하기'; btnPayConfirm.disabled = false; }
      return;
    }
    if (payAutoReturn) {
      if (payConfirmBadge) payConfirmBadge.textContent = '⏳ 결제 승인 확인 중…';
      if (payConfirmHint) payConfirmHint.textContent = '결제창에서 돌아왔어요. 서버가 결제 승인을 자동으로 확인하고 있어요. 잠시만 기다려 주세요.';
      if (btnPayConfirm) btnPayConfirm.hidden = true;
      return;
    }
    if (payConfirmBadge) payConfirmBadge.textContent = '💳 결제 확인 · 아래 내용을 확인해 주세요';
    if (payConfirmHint) payConfirmHint.innerHTML = '아래 버튼을 누르면 서버가 주문 금액을 다시 확인한 뒤 <b>결제 승인</b>을 확인해요.';
    if (btnPayConfirm) { btnPayConfirm.textContent = '💳 결제 승인 확인하기'; btnPayConfirm.disabled = false; }
  }

  async function confirmPay() {
    if (payBusy || !payOrder) return;
    if (payConfirmFailed && payConfirmKind === 'retry' && payConfirmCooldown > 0) return; // v0.7.1: 쿨다운 중 연타 차단
    payBusy = true;
    const btn = btnPayConfirm;
    const live = !isTestKey();
    const oldLabel = btn ? btn.innerHTML : '';
    let succeeded = false;
    if (btn) { btn.disabled = true; btn.textContent = live ? (payConfirmFailed ? '다시 확인하는 중…' : '결제 승인 확인 중…') : '테스트 결제 승인 중…'; }
    try {
      const payload = { action: 'confirm', orderId: payOrder.orderId, amount: payOrder.amount };
      if (payPaymentKey) payload.paymentKey = payPaymentKey;
      const r = await payApi(payload);
      if (r.status === 200 && r.data && r.data.ok) {
        succeeded = true;
        // v0.6.3: 서버 confirm 응답을 받은 경우 testMode는 응답값만 기준으로 판정한다(클라이언트 키 판정과 섞지 않음)
        showPayDone(r.data.order || {}, r.data.testMode === true);
        try { store.sessSet(PAY_DRAFT_KEY, ''); store.sessSet(PAY_ORDER_KEY, ''); } catch (e) {}
        payPaymentKey = '';
        clearConfirmCooldown();
        payConfirmFailed = false;
        payConfirmKind = '';
        payConfirmErr = '';
        payConfirmErrCode = '';
      } else {
        // v0.7.1: 토스 한국어 안내(tossMessage) 우선 + 원본 코드 괄호 표시, not_pending/pay_mismatch는 status·오류 코드로 분기
        const f = describeConfirmFailure(r.status, r.data);
        showToast(f.toast, 3600);
        if (live) {
          payConfirmFailed = true;
          payConfirmKind = f.kind;
          payConfirmErr = f.base;
          payConfirmErrCode = f.code;
          if (f.kind === 'retry' && r.data && r.data.error === 'rate_limited') startConfirmCooldown(PAY_CONFIRM_COOLDOWN_SEC);
        }
      }
    } catch (e) {
      const msg = payErrText('network');
      showToast(msg, 3200);
      if (live) {
        payConfirmFailed = true;
        payConfirmKind = 'retry';
        payConfirmErr = msg.replace(/\s*잠시 뒤 다시 시도해 주세요\.\s*$/, '');
        payConfirmErrCode = '';
      }
    } finally {
      payBusy = false;
      // v0.6.3: 승인 성공으로 완료 화면에 넘어갔으면 확인 단계 UI를 다시 그리지 않는다
      if (!succeeded) {
        if (live) applyConfirmUi();
        else if (btn) { btn.disabled = false; btn.innerHTML = oldLabel; }
      }
    }
  }

  function showPayDone(order, testMode) {
    const oid = order.orderId || (payOrder && payOrder.orderId) || '';
    setPayModeTexts(!!testMode); // 서버가 알려준 실제 모드로 완료 화면 문구를 맞춘다
    if ($('pay-done-order')) $('pay-done-order').textContent = oid;
    if ($('pay-done-item')) $('pay-done-item').textContent = order.orderName || (payOrder && payOrder.orderName) || '';
    if ($('pay-done-amount')) $('pay-done-amount').textContent = fmtNum(Number(order.amount || (payOrder && payOrder.amount) || 0)) + '원';
    if ($('pay-done-status')) $('pay-done-status').textContent = orderStatusKo(order.status || 'paid');
    const dt = payDoneStep && payDoneStep.querySelector('.pay-done-title');
    if (dt) dt.textContent = testMode ? '테스트 결제가 완료됐어요' : '결제가 완료됐어요';
    showPayStep('done');
    showToast(testMode ? '🧪 테스트 결제 완료 · 실제 청구 없음' : '✅ 결제가 완료됐어요', 2800);
  }

  /* 토스 결제창(Toss Payments SDK v2) — PAY_CONFIG.tossClientKey가 채워질 때만 호출된다. */
  function loadTossSdk() {
    return new Promise(function (resolve, reject) {
      if (window.TossPayments) return resolve(window.TossPayments);
      const s = document.createElement('script');
      s.src = TOSS_SDK_URL; s.async = true;
      s.onload = function () { window.TossPayments ? resolve(window.TossPayments) : reject(new Error('sdk')); };
      s.onerror = function () { reject(new Error('sdk')); };
      document.head.appendChild(s);
    });
  }
  // v0.7.2: 사용자가 결제창을 직접 닫거나 취소한 경우 — 통합결제창으로 다시 열지 않고 그대로 취소로 처리한다
  // v0.7.3: "카드사 승인 취소" 같은 비사용자 취소까지 걸리지 않도록 코드(USER_CANCEL·PAY_PROCESS_CANCELED) 중심으로 판별하고, 메시지는 "사용자…취소"일 때만 인정한다
  function isUserCancelError(err) {
    if (!err) return false;
    const code = String(err.code || '');
    if (code === 'USER_CANCEL' || code === 'PAY_PROCESS_CANCELED') return true;
    const msg = String(err.message || '');
    return /사용자.*취소/.test(msg);
  }
  async function startTossPayment() {
    const pm = currentPayMethod();
    try {
      const TossPayments = await loadTossSdk();
      let ck = store.get(TOSS_CUSTOMER_KEY, '');
      if (!ck) { ck = 'sb-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12); store.set(TOSS_CUSTOMER_KEY, ck); }
      const payment = TossPayments(PAY_CONFIG.tossClientKey).payment({ customerKey: ck });
      const base = location.origin + location.pathname;
      const req = {
        method: 'CARD',
        amount: { currency: 'KRW', value: payOrder.amount },
        orderId: payOrder.orderId,
        orderName: payOrder.orderName,
        successUrl: base + '?pay=success',
        failUrl: base + '?pay=fail'
      };
      // v0.7.0: 토스페이·카카오페이는 v2 SDK 자체창(DIRECT + easyPay), 카드는 통합결제창(CARD)
      if (pm.easyPay) {
        try {
          await payment.requestPayment(Object.assign({}, req, { card: { flowMode: 'DIRECT', easyPay: pm.easyPay } }));
          return;
        } catch (directErr) {
          // v0.7.2: 사용자가 직접 취소한 경우(USER_CANCEL)에는 통합결제창을 다시 열지 않고 바깥 catch로 넘긴다
          if (isUserCancelError(directErr)) throw directErr;
          // 자체창을 열지 못하면(파라미터·계약 사유 등) 통합결제창으로 안전하게 대체한다
          showToast(pm.label + ' 전용 창을 열지 못해 통합결제창으로 열어요.', 2600);
        }
      }
      await payment.requestPayment(req);
    } catch (e) {
      // v0.7.3: 같은 페이지 안에서 취소(자체창 닫기·PC 통합결제창 닫기)돼도 pending 주문이 남지 않도록 best-effort로 cancel을 부른다.
      // resetPayFlow가 payOrder를 null로 만들기 전에 orderId·email을 먼저 지역 변수로 복사한다.
      const cancelOrderId = payOrder && payOrder.orderId ? String(payOrder.orderId) : '';
      const cancelEmail = payOrder && payOrder.email ? String(payOrder.email) : '';
      showToast(isUserCancelError(e) ? '결제를 취소했어요.' : '결제를 취소했거나 결제창을 열지 못했어요.', 3000);
      if (cancelOrderId) {
        try { payApi({ action: 'cancel', orderId: cancelOrderId, email: cancelEmail }).catch(function () {}); } catch (err) {}
        try { store.sessSet(PAY_ORDER_KEY, ''); } catch (err) {}
      }
      resetPayFlow(true); // v0.7.2: startPay의 payBusy(true) 중에도 결제 폼으로 되돌린다
    }
  }

  async function lookupOrder() {
    const orderId = String(inLookupOrder ? inLookupOrder.value : '').trim();
    const email = String(inLookupEmail ? inLookupEmail.value : '').trim();
    if (!orderId || !email) {
      if (lookupResult) { lookupResult.hidden = false; lookupResult.className = 'hint is-error'; lookupResult.textContent = '주문번호와 이메일을 모두 적어 주세요.'; }
      return;
    }
    if (btnLookup) btnLookup.disabled = true;
    if (lookupResult) { lookupResult.hidden = false; lookupResult.className = 'hint'; lookupResult.textContent = '주문을 찾는 중…'; }
    try {
      const r = await payApi({ action: 'lookup', orderId: orderId, email: email });
      if (r.status === 200 && r.data && r.data.order) {
        const o = r.data.order;
        const st = orderStatusKo(o.status);
        if (lookupResult) {
          lookupResult.className = 'hint is-good';
          lookupResult.textContent = '✅ ' + o.orderName + ' · ' + fmtNum(o.amount) + '원 · 상태: ' + st + ' · 주문번호 ' + o.orderId;
        }
      } else {
        if (lookupResult) { lookupResult.className = 'hint is-error'; lookupResult.textContent = payErrText(r.data.error || 'not_found'); }
      }
    } catch (e) {
      if (lookupResult) { lookupResult.className = 'hint is-error'; lookupResult.textContent = payErrText('network'); }
    } finally {
      if (btnLookup) btnLookup.disabled = false;
    }
  }

  // 토스 결제창 리다이렉트(?pay=success|fail) 처리 — 작성 상태 복원 후 승인 확인/안내
  function handlePayReturn() {
    const q = new URLSearchParams(location.search);
    const pay = q.get('pay');
    if (!pay) return false;
    restorePayDraft();
    // v0.6.1: create 응답에서 저장해 둔 주문(상품명·금액·티어)이 있으면 그걸 쓴다 — 확인 중 화면 상품명이 틀리지 않게
    let saved = null;
    try { const raw = store.sess(PAY_ORDER_KEY); saved = raw ? JSON.parse(raw) : null; } catch (e) { saved = null; }
    const tier = (saved && TIERS[saved.tier]) ? saved.tier : (TIERS[selTier] ? selTier : 'standard');
    try { history.replaceState({}, '', location.pathname); } catch (e) {}
    if (pay === 'success') {
      const orderId = q.get('orderId') || '';
      const paymentKey = q.get('paymentKey') || '';
      const amount = Number(q.get('amount') || 0);
      openModal(tier);
      if (!orderId || !paymentKey) { showToast('결제 정보가 비어 있어 승인을 확인할 수 없어요.', 3200); return true; }
      const sameOrder = !!(saved && saved.orderId === orderId);
      const returnEmail = (sameOrder && saved.email) ? String(saved.email) : ((inPayEmail && inPayEmail.value ? String(inPayEmail.value).trim() : '') || store.get('sb_pay_email', ''));
      payOrder = {
        orderId: orderId,
        amount: amount || (sameOrder ? Number(saved.amount) : 0),
        orderName: (sameOrder && saved.orderName) ? saved.orderName : ((TIERS[tier] || TIERS.standard).name + ' AI 맞춤곡'),
        tier: tier,
        email: returnEmail
      };
      payPaymentKey = paymentKey;
      showPayConfirm({ auto: true });
      confirmPay();
      return true;
    }
    openModal(tier);
    // v0.7.2: 결제창 취소·실패로 돌아오면 남아 있는 pending 주문을 canceled로 정리한다(best-effort — 실패해도 화면 안내는 그대로)
    const failedOrderId = q.get('orderId') || '';
    if (failedOrderId) {
      // v0.7.3: cancel은 email 필수 — 저장해 둔 주문(payOrder)의 이메일을 우선 쓰고, 없으면 입력값·저장 이메일로 보완한다
      const email = (saved && saved.orderId === failedOrderId && saved.email)
        ? String(saved.email)
        : ((inPayEmail && inPayEmail.value ? String(inPayEmail.value).trim() : '') || store.get('sb_pay_email', ''));
      try { payApi({ action: 'cancel', orderId: failedOrderId, email: email }).catch(function () {}); } catch (e) {}
      try { store.sessSet(PAY_ORDER_KEY, ''); } catch (e) {}
    }
    const code = q.get('code') || '';
    if (payNote) payNote.textContent = '결제가 취소되었거나 실패했어요' + (code ? ' (' + code + ')' : '') + '. 다시 시도해 주세요.';
    showToast('결제가 취소되었거나 실패했어요.', 3000);
    return true;
  }

  /* ══════════════════════════════════════════════════════════════════
     v0.7.0 · 이용약관 · 개인정보 처리방침 · 제공·환불 안내 모달
     같은 페이지 안 모달로 열어 외부 .html 이동 없이 미니앱에서도 동작한다.
     ══════════════════════════════════════════════════════════════════ */
  const LEGAL_TITLES = { terms: '이용약관', privacy: '개인정보 처리방침', refund: '제공·환불 안내' };
  // v0.7.0: URL 해시(#terms · #privacy · #refund)로도 해당 모달이 바로 열린다 (PG 심사 담당자 URL 확인용)
  function legalHashKey() {
    const h = String(location.hash || '').replace(/^#/, '').toLowerCase();
    return LEGAL_TITLES[h] ? h : '';
  }
  function syncLegalHash(key) {
    try {
      if (key) history.replaceState(history.state, '', location.pathname + location.search + '#' + key);
      else if (legalHashKey()) history.replaceState(history.state, '', location.pathname + location.search);
    } catch (e) {}
  }
  function showLegal(key) {
    if (!modalLegal) return;
    const k = LEGAL_TITLES[key] ? key : 'terms';
    if (legalTitle) legalTitle.textContent = LEGAL_TITLES[k];
    if (legalTabs) $$('.legal-tab', legalTabs).forEach(function (b) {
      const on = b.dataset.legalTab === k;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('[data-legal-panel]', modalLegal).forEach(function (p) { p.hidden = p.dataset.legalPanel !== k; });
    syncLegalHash(k);
  }
  function openLegal(key) {
    if (!modalLegal) return;
    showLegal(key);
    modalLegal.hidden = false;
    document.body.style.overflow = 'hidden';
    try { SamplePlayer.stop(); } catch (e) {}
    const sheet = modalLegal.querySelector('.modal-sheet');
    if (sheet) { try { sheet.scrollTop = 0; } catch (e) {} }
  }
  function closeLegal() {
    if (!modalLegal) return;
    modalLegal.hidden = true;
    document.body.style.overflow = '';
    syncLegalHash('');
  }
  function handleLegalHash() {
    const k = legalHashKey();
    if (k) openLegal(k);
    else if (modalLegal && !modalLegal.hidden) closeLegal();
  }

  // v0.4.2: '← 이전' — 같은 사이트 안에서 넘어왔으면 브라우저 뒤로, 아니면 숨김
  function setupBackButtons() {
    const b = $('btn-back-create');
    let sameOrigin = false;
    try { sameOrigin = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) {}
    if (b) {
      b.hidden = !(sameOrigin && history.length > 1);
      b.addEventListener('click', function () { history.back(); });
    }
    const c = $('cel-back');
    if (c) c.addEventListener('click', function (e) {
      if (sameOrigin && history.length > 1) { e.preventDefault(); history.back(); }
    });
  }
  function bindCreateEvents() {
    setupBackButtons();
    inTo.addEventListener('input', () => {
      S.to = clean(inTo.value).slice(0, 12);
      if (inTo.value !== S.to) inTo.value = S.to;
      renderPreviewCard(); updatePrimary();
    });
    inFrom.addEventListener('input', () => {
      S.from = clean(inFrom.value).slice(0, 12);
      if (inFrom.value !== S.from) inFrom.value = S.from;
      renderPreviewCard(); updatePrimary();
    });
    inMsg.addEventListener('input', () => {
      const out = normalizeMsg(inMsg.value);
      S.msg = out.value;
      if (inMsg.value !== S.msg) inMsg.value = S.msg;
      if (out.truncated) showToast('사연은 최대 3줄 · 180자까지 담을 수 있어요', 2400);
      renderPreviewCard(); updatePrimary();
    });
    // 생일(월·일) 선택 — 연도는 받지 않는다
    const onBirthSelect = () => {
      // 월을 바꿔서 그 달에 없는 일자가 사라졌으면 일 값도 비워진다
      rebuildBirthDays();
      readBirthSelects();
      renderPreviewCard(); updatePrimary();
    };
    inBirthMonth.addEventListener('change', onBirthSelect);
    inBirthDay.addEventListener('change', function () { readBirthSelects(); renderPreviewCard(); updatePrimary(); });

    // 사진 업로드 / 스타일 / 빼기
    inPhoto.addEventListener('change', () => {
      const f = inPhoto.files && inPhoto.files[0];
      inPhoto.value = '';
      if (f) handlePhotoFile(f);
    });
    btnPhotoRemove.addEventListener('click', () => {
      S.photo = ''; S.photoHQ = '';
      renderPhotoUi(); renderPreviewCard(); updatePrimary();
      showToast('사진을 뺐어요');
    });
    photoStyles.addEventListener('click', (e) => {
      const btn = e.target.closest('.style-opt');
      if (!btn) return;
      const st = btn.dataset.photoStyle;
      if (PHOTO_STYLES.indexOf(st) === -1) return;
      S.photoStyle = st;
      if (st === 'driftbw' && S.theme !== 'drift') {
        S.theme = 'drift';
        $$('.theme-opt', themeRow).forEach((b) => {
          const on = b.dataset.theme === S.theme;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-checked', on ? 'true' : 'false');
        });
        showToast('🏎️ 드리프트 흑백 스냅샷에 맞춰 미드나잇 드리프트 테마로 바꿨어요', 2800);
      }
      renderPhotoUi(); renderPreviewCard(); updatePrimary();
    });

    // 파티 스티커 (선택 1개 — 다시 누르면 해제)
    tagRow.addEventListener('click', (e) => {
      const btn = e.target.closest('.tag-opt');
      if (!btn) return;
      const t = btn.dataset.tag;
      S.tag = (S.tag === t) ? '' : t;
      $$('.tag-opt', tagRow).forEach((b) => {
        const on = b.dataset.tag === S.tag;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      renderPreviewCard(); updatePrimary();
    });

    songList.addEventListener('click', (e) => {
      const btn = e.target.closest('.song-opt');
      if (!btn) return;
      const id = btn.dataset.song;
      if (!SONGS[id]) return;
      if (id === S.song) {
        // 같은 곡을 다시 누르면 미리듣기 재생/일시정지 토글
        if (previewState === 'playing') Engine.pause();
        else if (previewState === 'paused') Engine.resume();
        else startPreview();
        return;
      }
      S.song = id;
      updateSongOptionUi();
      renderPreviewCard();
      updatePrimary();
      previewState = 'idle';
      Engine.stop();
      renderPreviewControls();
      startPreview(); // 곡을 고르면 바로 미리듣기 시작
    });

    themeRow.addEventListener('click', (e) => {
      const btn = e.target.closest('.theme-opt');
      if (!btn) return;
      const th = btn.dataset.theme;
      if (THEME_IDS.indexOf(th) === -1) return;
      S.theme = th;
      $$('.theme-opt', themeRow).forEach((b) => {
        const on = b === btn;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      renderPreviewCard();
      updatePrimary();
    });

    btnPreview.addEventListener('click', () => {
      if (previewState === 'playing') Engine.pause();
      else if (previewState === 'paused') Engine.resume();
      else startPreview();
    });

    btnPrimary.addEventListener('click', onPrimary);
    btnCopy.addEventListener('click', async () => {
      if (!S.link) return;
      const ok = await copyText(S.link);
      if (!ok) { showToast('링크를 길게 눌러 복사해 주세요'); return; }
      // 사용자가 직접 ‘복사’ 버튼을 눌러 클립보드 복사에 성공 = 명시적 공유 액션
      if (S.created && !S.shared) grantShareReward('📋 링크를 복사했어요! 카톡에 붙여넣어 보내면 돼요 · 무료 수정 +1회 충전 🎉');
      else showToast('링크를 복사했어요! 카톡에 붙여넣어 보내주세요 💌');
    });
    btnShare.addEventListener('click', doShare);
    btnShareMini.addEventListener('click', doShare);

    // 샘플 미리듣기 (랜딩) — 재생 버튼 · 이 곡으로 카드 보기
    if (sampleList) {
      sampleList.addEventListener('click', (e) => {
        const playBtn = e.target.closest('[data-sample-play]');
        if (playBtn) { SamplePlayer.toggle(playBtn.dataset.samplePlay); return; }
        const pvBtn = e.target.closest('[data-sample-preview]');
        if (pvBtn) { selectSample(pvBtn.dataset.samplePreview, { keepPreview: true }); openDemoCard(pvBtn.dataset.samplePreview, { fromSample: true }); }
      });
    }
    // 유료 티어 선택 → 간편결제 모달
    if (tierPickList) {
      tierPickList.addEventListener('click', (e) => {
        const btn = e.target.closest('.tier-pick');
        if (btn) openModal(btn.dataset.tier);
      });
    }
    if (payTierTabs) {
      payTierTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('.pay-tier-tab');
        if (btn) renderPayModal(btn.dataset.tier);
      });
    }
    $('btn-open-upgrade').addEventListener('click', () => openModal('standard'));
    if (btnDemoCard) btnDemoCard.addEventListener('click', () => openDemoCard(S.song));
    if (btnDemoModal) btnDemoModal.addEventListener('click', () => openDemoCard(S.song));
    if (btnPay) btnPay.addEventListener('click', startPay);
    if (btnPayConfirm) btnPayConfirm.addEventListener('click', () => {
      if (payBusy) return;
      // v0.6.3: 결과가 정해진 실패 뒤에는 같은 주문으로 재시도하지 않고 결제 선택 단계로 되돌린다
      // v0.7.1: lookup/mismatch는 버튼을 숨기고, rate_limited 쿨다운 중에는 클릭을 무시한다
      if (payConfirmFailed) {
        if (payConfirmKind === 'restart') { resetPayFlow(); return; }
        if (payConfirmKind === 'lookup' || payConfirmKind === 'mismatch') return;
        if (payConfirmCooldown > 0) return;
      }
      confirmPay();
    });
    if (btnPayCancel) btnPayCancel.addEventListener('click', () => { if (!payBusy) showPayStep('form'); });
    if (btnCopyOrder) btnCopyOrder.addEventListener('click', async () => {
      const oid = $('pay-done-order') ? $('pay-done-order').textContent : '';
      if (!oid) return;
      const ok = await copyText(oid);
      showToast(ok ? '📋 주문번호를 복사했어요' : '주문번호를 길게 눌러 복사해 주세요', 2400);
    });
    if (btnLookup) btnLookup.addEventListener('click', lookupOrder);
    if (inLookupOrder) inLookupOrder.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lookupOrder(); } });
    if (inLookupEmail) inLookupEmail.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lookupOrder(); } });
    if (inPayEmail) inPayEmail.addEventListener('input', () => {
      if (hintPayEmail && hintPayEmail.classList.contains('is-error')) { hintPayEmail.classList.remove('is-error'); hintPayEmail.innerHTML = PAY_EMAIL_HINT; }
    });
    modalUpgrade.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]') || e.target === modalUpgrade) closeModal();
    });
    // v0.7.0: 푸터 약관·정책 버튼 → 같은 페이지 모달 / 탭 전환 / 닫기
    if (modalLegal) {
      document.addEventListener('click', function (e) {
        const lb = e.target.closest ? e.target.closest('[data-legal]') : null;
        if (lb) { openLegal(lb.dataset.legal); return; }
      });
      if (legalTabs) legalTabs.addEventListener('click', function (e) {
        const tab = e.target.closest('.legal-tab');
        if (tab) showLegal(tab.dataset.legalTab);
      });
      modalLegal.addEventListener('click', function (e) {
        if (e.target.closest('[data-close]') || e.target === modalLegal) closeLegal();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !modalLegal.hidden) closeLegal();
      });
    }
    // v0.7.0: 결제수단 선택 (신용·체크카드 / 토스페이 / 카카오페이)
    if (payMethodPick) {
      payMethodPick.addEventListener('click', function (e) {
        const btn = e.target.closest('.pay-method-opt');
        if (!btn) return;
        const id = btn.dataset.payMethod;
        if (!PAY_METHODS[id] || id === payMethod) return;
        payMethod = id;
        renderPayMode();
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modalUpgrade.hidden) closeModal();
    });
  }

  function enterCreate(songParam, prefillTo) {
    MODE = 'create';
    R = null;
    try { DriftIntro.stop(); } catch (e) {}
    try { stopMic(); } catch (e) {}
    try { closeFortune(true); } catch (e) {}
    try { resetCandleState(); } catch (e) {}
    previewState = 'idle';
    try { Engine.stop(); } catch (e) {}
    try { SamplePlayer.stop(); } catch (e) {}
    storyMode = false; cleanMode = false;
    clearTimeout(peekTimer); peekTimer = 0;
    document.body.classList.remove('story-mode', 'clean-mode', 'controls-peek');
    if (silentBadge) silentBadge.classList.add('is-hide');
    btnStoryEls.forEach(function (b) { b.setAttribute('aria-pressed', 'false'); b.textContent = '📱 스토리 화면(9:16)'; });
    btnCleanEls.forEach(function (b) { b.hidden = true; b.setAttribute('aria-pressed', 'false'); b.textContent = '🧹 녹화용 깔끔 보기'; });
    viewReceive.hidden = true;
    stageEnvelope.hidden = false;
    stageCelebrate.hidden = true;
    viewCreate.hidden = false;
    document.body.classList.remove('receive');
    document.body.classList.remove('lyrics-open');
    try { delete document.body.dataset.theme; } catch (e) { document.body.removeAttribute('data-theme'); }
    document.title = '생일부르밍 · AI 맞춤 생일 노래 카드';
    if (songParam && SONGS[songParam]) S.song = SONGS[songParam].sample ? songParam : 'lover';
    // 포춘 카드의 ‘답장하기’로 들어오면 받는 사람 이름을 보낸 사람 이름으로 미리 채워준다
    if (prefillTo) {
      const pf = clean(prefillTo).trim().slice(0, 12);
      if (pf) { S.to = pf; S.created = false; S.link = ''; S.lastKey = ''; }
    }
    syncFromState();
    renderPreviewControls();
    window.scrollTo(0, 0);
  }

  /* ══════════════════════════════════════════════════════════════════
     받는 사람 모드
     ══════════════════════════════════════════════════════════════════ */
  const envTo = $('env-to'), envFrom = $('env-from'), envFromIn = $('env-from-in');
  const envDays = $('env-days'), envTag = $('env-tag');
  const envDemoChip = $('env-demo-chip'), envBack = $('env-back'), celAiNote = $('cel-ai-note');
  const envelope = $('envelope'), btnOpen = $('btn-open');
  const celMain = document.querySelector('#stage-celebrate .cel-main');
  const celTitle = $('cel-title'), celMsg = $('cel-msg'), celFrom = $('cel-from'), msgCard = $('msg-card');
  const celDays = $('cel-days'), celTag = $('cel-tag');
  const cakeWrap = $('cake-wrap'), cakeRow = $('cake-row');
  const btnBlowCake = $('btn-blow-cake'), candleSmoke = $('candle-smoke');
  const btnBlow = $('btn-blow'), btnFortuneReopen = $('btn-fortune-reopen'), btnFlap = $('btn-flap'), flapCount = $('flap-count');
  const celPolaroid = $('cel-polaroid'), celPolaroidImg = $('cel-polaroid-img'), celPolaroidName = $('cel-polaroid-name'), celPolaroidDate = $('cel-polaroid-date');
  const celFilmbox = $('cel-filmbox'), celFilmboxImg = $('cel-filmbox-img'), celFilmboxCap = $('cel-filmbox-cap');
  const fortuneModal = $('fortune-modal'), fortuneBackdrop = $('fortune-backdrop'), btnFortuneClose = $('btn-fortune-close');
  const btnFortuneShare = $('btn-fortune-share'), btnFortuneReply = $('btn-fortune-reply');
  const fEyebrow = $('fortune-eyebrow'), fTitle = $('fortune-title'), fKeyword = $('fortune-keyword'),
    fColor = $('fortune-color'), fColorDot = $('fortune-color-dot'), fItem = $('fortune-item'),
    fNumber = $('fortune-number'), fMessage = $('fortune-message'), fDate = $('fortune-date');
  const lyricPrev = $('lyric-prev'), lyricCur = $('lyric-cur'), lyricNext = $('lyric-next');
  const lyricBox = $('lyric-box'), lyricWin = $('lyric-win'), lyricFull = $('lyric-full'),
    lyricToggle = $('lyric-toggle'), lyricToggleTxt = $('lyric-toggle-txt');
  let lyricsOpen = false, currentLyricIdx = -1;
  const btnPlayPause = $('btn-playpause'), progressEl = $('progress'), progressFill = $('progress-fill'), timeLabel = $('time-label');
  const btnReplay = $('btn-replay');
  const silentBadge = $('silent-badge'), btnCloseSilent = $('btn-close-silent');
  const btnViral = $('btn-viral');
  let micState = null;

  /* ── 스토리 9:16 모드 · 녹화용 깔끔 보기 ── */
  let storyMode = false, cleanMode = false, peekTimer = 0;
  const btnStoryEls = $$('.btn-story');
  const btnCleanEls = $$('.btn-clean');
  const btnCleanExit = $('btn-clean-exit');
  function setStoryMode(on, opts) {
    opts = opts || {};
    storyMode = !!on;
    document.body.classList.toggle('story-mode', storyMode);
    btnStoryEls.forEach(function (b) {
      b.setAttribute('aria-pressed', storyMode ? 'true' : 'false');
      b.textContent = storyMode ? '📱 스토리 화면(9:16) · 켜짐' : '📱 스토리 화면(9:16)';
    });
    btnCleanEls.forEach(function (b) { b.hidden = !storyMode; });
    if (!storyMode) setCleanMode(false, true);
    try { Confetti.refresh(); } catch (e) {}
    if (!opts.silent) {
      showToast(storyMode
        ? '📱 9:16 스토리 화면 모드 — ‘녹화용 깔끔 보기’로 버튼을 숨길 수 있어요'
        : '스토리 화면 모드를 껐어요', 2600);
    }
  }
  function setCleanMode(on, silent) {
    cleanMode = !!on;
    document.body.classList.toggle('clean-mode', cleanMode);
    if (!cleanMode) { document.body.classList.remove('controls-peek'); clearTimeout(peekTimer); peekTimer = 0; }
    btnCleanEls.forEach(function (b) {
      b.setAttribute('aria-pressed', cleanMode ? 'true' : 'false');
      b.textContent = cleanMode ? '🧹 녹화용 깔끔 보기 · 켜짐' : '🧹 녹화용 깔끔 보기';
    });
    if (cleanMode) {
      // v0.3.1: 깔끔 보기 진입 직후 3초간 ‘✕ 깔끔 보기 종료’ 버튼과 컨트롤을 보여줘
      //          빠져나오는 법을 안내한다. 이후에도 화면을 탭하면 3초간 다시 보인다.
      peekControls(3000);
      if (!silent) showToast('🧹 녹화용 깔끔 보기 — 화면을 탭하면 3초간 ‘깔끔 보기 종료’ 버튼이 보여요', 3000);
    } else if (!silent) {
      showToast('🧹 깔끔 보기를 껐어요', 2400);
    }
  }
  function peekControls(ms) {
    if (!cleanMode) return;
    document.body.classList.add('controls-peek');
    clearTimeout(peekTimer);
    peekTimer = setTimeout(function () { document.body.classList.remove('controls-peek'); peekTimer = 0; }, ms || 3000);
  }

  function setMeta(attr, key, val) {
    let el = document.head.querySelector('meta[' + attr + '="' + key + '"]');
    if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
    el.setAttribute('content', val);
  }

  function lyricPlain(s) { return String(s).replace('{name}', R ? R.call : ''); }
  function lyricHtml(s) {
    return esc(s).replace('{name}', '<span class="nm">' + esc(R ? R.call : '') + '</span>');
  }
  /* ── 가사 전체 펼치기/접기 (한 줄 싱크 가사 ↔ 전체 가사) ── */
  function markFullLyric(li) {
    if (!lyricFull) return;
    $$('li', lyricFull).forEach(function (node, idx) {
      const on = idx === li;
      node.classList.toggle('is-cur', on);
      if (on) node.setAttribute('aria-current', 'true'); else node.removeAttribute('aria-current');
    });
  }
  function buildFullLyrics() {
    if (!lyricFull) return;
    const song = (R && SONGS[R.payload.song]) || SONGS.lover;
    lyricFull.innerHTML = '';
    song.lines.forEach(function (line, idx) {
      const li = document.createElement('li');
      li.innerHTML = lyricHtml(line);
      if (idx === currentLyricIdx) { li.classList.add('is-cur'); li.setAttribute('aria-current', 'true'); }
      lyricFull.appendChild(li);
    });
  }
  function setLyricsOpen(open) {
    lyricsOpen = !!open;
    if (!lyricBox) return;
    lyricBox.classList.toggle('is-open', lyricsOpen);
    document.body.classList.toggle('lyrics-open', lyricsOpen);
    if (lyricsOpen) buildFullLyrics();
    if (lyricWin) {
      lyricWin.hidden = lyricsOpen;
      lyricWin.setAttribute('aria-expanded', lyricsOpen ? 'true' : 'false');
      lyricWin.setAttribute('aria-label', lyricsOpen ? '한 줄 가사로 접기' : '전체 가사 보기');
    }
    if (lyricFull) lyricFull.hidden = !lyricsOpen;
    if (lyricToggle) lyricToggle.setAttribute('aria-expanded', lyricsOpen ? 'true' : 'false');
    if (lyricToggleTxt) lyricToggleTxt.textContent = lyricsOpen ? '한 줄 가사로 접기' : '전체 가사 보기';
  }
  function toggleLyrics() {
    if (MODE !== 'receive') return;
    setLyricsOpen(!lyricsOpen);
  }

  function fillLyric(li) {
    const song = SONGS[R.payload.song];
    currentLyricIdx = li;
    lyricPrev.textContent = li > 0 ? lyricPlain(song.lines[li - 1]) : '';
    lyricNext.textContent = li < song.lines.length - 1 ? lyricPlain(song.lines[li + 1]) : '';
    lyricCur.innerHTML = lyricHtml(song.lines[li]);
    lyricCur.classList.remove('pop');
    void lyricCur.offsetWidth;
    lyricCur.classList.add('pop');
    markFullLyric(li);
  }

  function onOpenTap() {
    if (!R || R.opened) return;
    R.opened = true;
    // ★ 이 클릭(사용자 제스처) 안에서 바로 재생을 시작해야 브라우저 자동재생 차단을 우회한다.
    Engine.setSong(R.payload.song);
    const cinematic = (R.payload.theme === 'drift') || storyMode;
    envelope.classList.add('opening');
    btnOpen.disabled = true;
    btnOpen.style.opacity = '.0';

    if (cinematic) {
      // 시네마틱 인트로: 소리는 탭과 함께 시작되되 낮은 볼륨 → 컬러 복귀 때 페이드 인
      Engine.play({ restart: true });
      Engine.setVolume(0.04);
      setTimeout(function () {
        stageEnvelope.hidden = true;
        stageCelebrate.hidden = false;
        window.scrollTo(0, 0);
        var payloadRef = R.payload;
        DriftIntro.start(payloadRef, {
          onColor: function () { Engine.fadeVolume(1, 900); },
          onReveal: function () {
            Confetti.start(payloadRef.theme);
            showSilentBadge();
            fillLyric(0);
            syncReceivePlayerUi();
          },
          onDone: function () {
            Engine.setVolume(1);
          }
        });
      }, 220);
      return;
    }

    Engine.play({ restart: true });
    setTimeout(() => {
      stageEnvelope.hidden = true;
      stageCelebrate.hidden = false;
      window.scrollTo(0, 0);
      Confetti.start(R.payload.theme);
      showSilentBadge();
      fillLyric(0);
      syncReceivePlayerUi();
    }, 620);
  }

  /* v0.3.1: 무음 안내 배너
     - 배지는 제목 위 자리를 차지하는 흐름 배치라 제목·핵심 UI를 덮지 않는다.
     - × 버튼은 44×44px 터치 영역. 한 번 닫으면 같은 세션(sessionStorage)에서는 다시 뜨지 않는다. */
  function showSilentBadge() {
    if (store.sess('sb_silent_hidden') === '1') { hideSilentBadge(); return; }
    clearTimeout(hideSilentBadge.t);
    silentBadge.classList.remove('is-hide');
    stageCelebrate.classList.add('badge-on');
    clearTimeout(showSilentBadge.t);
    showSilentBadge.t = setTimeout(function () { hideSilentBadge(); }, 9000);
  }
  function hideSilentBadge() {
    clearTimeout(showSilentBadge.t);
    stageCelebrate.classList.remove('badge-on');
    silentBadge.classList.add('is-hide');
  }

  function syncReceivePlayerUi() {
    const playing = Engine.isPlaying();
    const ended = Engine.hasEnded();
    btnPlayPause.textContent = playing ? '⏸' : (ended ? '↻' : '▶');
    btnPlayPause.setAttribute('aria-label', playing ? '일시정지' : (ended ? '다시 듣기' : '재생'));
    if (ended) progressFill.style.width = '100%';
    progressEl.style.setProperty('--p', (ended ? 100 : (Engine.duration() > 0 ? Math.min(100, Engine.time() / Engine.duration() * 100) : 0)).toFixed(1) + '%');
  }

  function receiveEnded() {
    if (MODE !== 'receive' || !R) return;
    syncReceivePlayerUi();
    const call = R.call;
    lyricCur.innerHTML = '생일 축하해, <span class="nm">' + esc(call) + '</span>! 🎉';
    lyricPrev.textContent = '';
    lyricNext.textContent = '';
    Confetti.burst(110);
  }

  /* ── v0.3 커스텀 파티 킥: 배지 · 사진 · 촛불 끄기 · 포춘 · 축하 팡팡 ── */
  function setBadgeTexts(payload) {
    const dayText = daysBadgeText(payload.birth);
    [envDays, celDays].forEach(function (el) {
      if (!el) return;
      if (dayText) { el.textContent = dayText; el.hidden = false; }
      else { el.textContent = ''; el.hidden = true; }
    });
    [envTag, celTag].forEach(function (el) {
      if (!el) return;
      if (payload.tag) { el.textContent = payload.tag; el.hidden = false; }
      else { el.textContent = ''; el.hidden = true; }
    });
  }

  function resetCandleState() {
    stageCelebrate.classList.remove('candles-out', 'mic-listening');
    if (cakeWrap) { cakeWrap.classList.remove('candles-out', 'is-breath'); cakeWrap.style.removeProperty('--wind'); }
    if (candleSmoke) candleSmoke.innerHTML = '';
    if (btnBlow) {
      btnBlow.hidden = false;
      btnBlow.classList.remove('is-listening');
      btnBlow.textContent = '🕯️ 탭해서 촛불 끄기';
    }
    if (btnFortuneReopen) btnFortuneReopen.hidden = true;
    if (btnBlowCake) btnBlowCake.disabled = false;
    if (btnFlap) btnFlap.classList.remove('is-pop');
    if (flapCount) flapCount.textContent = '×0';
    if (fortuneModal) { fortuneModal.hidden = true; fortuneModal.classList.remove('is-show'); }
  }

  function stopMic() {
    if (micState) {
      try { cancelAnimationFrame(micState.raf); } catch (e) {}
      try { micState.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      try { micState.ctx.close(); } catch (e) {}
      micState = null;
    }
    stageCelebrate.classList.remove('mic-listening');
    if (cakeWrap) cakeWrap.classList.remove('is-breath');
    if (btnBlow) btnBlow.classList.remove('is-listening');
  }

  function spawnSmoke() {
    if (!candleSmoke) return;
    candleSmoke.innerHTML = '';
    const isCake = stageCelebrate.dataset.theme === 'cake';
    const tips = isCake ? [[111, 14], [130, 8], [149, 14]] : [[103, 14], [130, 8], [157, 14]];
    for (let t = 0; t < tips.length; t++) {
      for (let i = 0; i < 5; i++) {
        const sp = document.createElement('span');
        sp.className = 'smoke-puff';
        sp.style.setProperty('--x', (tips[t][0] / 260 * 100).toFixed(1) + '%');
        sp.style.setProperty('--y', (tips[t][1] / 230 * 100).toFixed(1) + '%');
        sp.style.setProperty('--dx', ((Math.random() - 0.5) * 26).toFixed(0) + 'px');
        sp.style.setProperty('--delay', (i * 130 + Math.random() * 80).toFixed(0) + 'ms');
        sp.style.setProperty('--sc', (0.8 + Math.random() * 0.6).toFixed(2));
        candleSmoke.appendChild(sp);
      }
    }
    setTimeout(function () { if (candleSmoke) candleSmoke.innerHTML = ''; }, 2400);
  }

  function blowCandles(by) {
    if (MODE !== 'receive' || !R || R.candlesOut) return;
    R.candlesOut = true;
    stopMic();
    if (cakeWrap) cakeWrap.classList.remove('is-breath');
    stageCelebrate.classList.add('candles-out');
    if (cakeWrap) cakeWrap.classList.add('candles-out');
    if (btnBlowCake) btnBlowCake.disabled = true;
    spawnSmoke();
    try { Confetti.burst(150); } catch (e) {}
    if (btnBlow) btnBlow.hidden = true;
    if (btnFortuneReopen) btnFortuneReopen.hidden = false;
    if (by === 'mic') showToast('🌬️ 후~ 입바람으로 촛불을 껐어요! 🎉 소원이 이루어질 거예요', 2800);
    else if (by === 'fallback') showToast('🕯️ 마이크를 쓸 수 없어 터치로 촛불을 껐어요! 🎉', 2800);
    else showToast('🕯️ 촛불을 껐어요! 🎉 소원이 이루어질 거예요 ✨', 2800);
    // 연기·폭죽이 피어오른 뒤 올해의 생일 포춘 카드를 팝업
    setTimeout(function () { if (MODE === 'receive' && R && R.candlesOut) openFortune(); }, 650);
  }

  // v0.4.2: 카톡에서 열자마자 마이크 권한 팝업이 뜨는 부담을 없애려고 마이크 감지는 쓰지 않는다 → 탭 한 번으로 끈다
  function tapBlow() {
    if (MODE !== 'receive' || !R || R.candlesOut) return;
    blowCandles('touch');
  }
  async function startMicBlow() { // (미사용) 이전 마이크 입바람 감지 — 되살릴 때를 위해 남겨 둠
    if (MODE !== 'receive' || !R || R.candlesOut || micState) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      blowCandles('fallback');
      return;
    }
    if (btnBlow) {
      btnBlow.classList.add('is-listening');
      btnBlow.innerHTML = '🎤 입바람을 듣고 있어요… <small>(또는 터치)</small>';
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      });
    } catch (e) {
      // 권한 거부·미지원 환경 → 터치 폴백(즉시 꺼짐)
      if (btnBlow) { btnBlow.classList.remove('is-listening'); }
      blowCandles('fallback');
      return;
    }
    if (MODE !== 'receive' || !R || R.candlesOut) {
      try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      const actx = new AC();
      const src = actx.createMediaStreamSource(stream);
      const an = actx.createAnalyser();
      an.fftSize = 1024;
      an.smoothingTimeConstant = 0.35;
      src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      micState = { stream: stream, ctx: actx, analyser: an, buf: buf, raf: 0 };
      stageCelebrate.classList.add('mic-listening');
      showToast('🌬️ 마이크로 입바람을 듣고 있어요. 후~ 불어보세요! (케이크 터치로도 꺼져요)', 3200);
      const detect = function () {
        if (!micState || MODE !== 'receive' || !R || R.candlesOut) return;
        micState.analyser.getByteTimeDomainData(micState.buf);
        let sum = 0;
        for (let i = 0; i < micState.buf.length; i++) {
          const v = (micState.buf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / micState.buf.length);
        if (cakeWrap) {
          cakeWrap.classList.toggle('is-breath', rms > 0.055);
          cakeWrap.style.setProperty('--wind', Math.min(1, rms * 4).toFixed(2));
        }
        if (rms > 0.14) { blowCandles('mic'); return; }
        micState.raf = requestAnimationFrame(detect);
      };
      micState.raf = requestAnimationFrame(detect);
    } catch (e) {
      stopMic();
      blowCandles('fallback');
    }
  }

  function openFortune() {
    if (!R) return;
    const p = R.payload;
    const f = R.fortune || (R.fortune = fortuneFor(p));
    if (fEyebrow) fEyebrow.textContent = '🔮 ' + new Date().getFullYear() + ' 올해의 생일 포춘';
    if (fTitle) fTitle.textContent = R.call + '의 올해';
    if (fKeyword) fKeyword.textContent = f.keyword;
    if (fColor) fColor.textContent = f.color.name;
    if (fColorDot) fColorDot.style.background = f.color.hex;
    if (fItem) fItem.textContent = f.item;
    if (fNumber) fNumber.textContent = String(f.number);
    if (fMessage) fMessage.textContent = f.message;
    if (fDate) fDate.textContent = dotDate(p.d);
    // v0.3.1: 포춘 카드 아래 ‘이 카드 공유하기’·‘답장하기(나도 만들어 보내기)’ 버튼
    if (btnFortuneReply) {
      if (p.from) {
        btnFortuneReply.textContent = '💌 ' + p.from + '에게 답장하기';
        btnFortuneReply.href = './?song=' + encodeURIComponent(p.song) + '&prefill=' + encodeURIComponent(p.from);
      } else {
        btnFortuneReply.textContent = '🎂 나도 만들어 보내기';
        btnFortuneReply.href = './?song=' + encodeURIComponent(p.song);
      }
    }
    if (fortuneModal) {
      fortuneModal.hidden = false;
      R.fortuneOpen = true;
      requestAnimationFrame(function () { fortuneModal.classList.add('is-show'); });
    }
  }
  function closeFortune() {
    if (!fortuneModal) return;
    fortuneModal.classList.remove('is-show');
    fortuneModal.hidden = true;
    if (R) R.fortuneOpen = false;
  }

  function enterReceive(payload, opts) {
    opts = opts || {};
    MODE = 'receive';
    const voc = V.resolveCallName(payload.to);
    R = {
      payload: payload, hon: voc.suffix, call: voc.call || payload.to, opened: false,
      candlesOut: false, flapCount: 0, fortune: null, fortuneOpen: false, demo: !!opts.demo
    };
    try { SamplePlayer.stop(); } catch (e) {}
    // 다시 들어올 때 이전 봉투 열기 상태가 남지 않도록 초기화
    envelope.classList.remove('opening');
    btnOpen.disabled = false;
    btnOpen.style.opacity = '';
    viewCreate.hidden = true;
    viewReceive.hidden = false;
    stageEnvelope.hidden = false;
    stageCelebrate.hidden = true;
    document.body.classList.add('receive');
    document.body.dataset.theme = payload.theme;
    stageEnvelope.dataset.theme = payload.theme;
    stageCelebrate.dataset.theme = payload.theme;
    try { DriftIntro.stop(); } catch (e) {}
    stopMic();
    closeFortune();
    resetCandleState();
    // 미드나잇 드리프트 테마라도 v0.3.1부터는 자동으로 스토리 모드로 가지 않는다.
    // 일반 링크 열람의 기본값은 전체 화면이고, 9:16 스토리 모드는 사용자가 직접 켤 때만 켜진다.
    setStoryMode(false, { silent: true });
    setCleanMode(false, true);
    if (silentBadge) silentBadge.classList.add('is-hide');
    stageCelebrate.classList.remove('badge-on');

    // 동적 메타 (OG 제목·설명)
    document.title = R.call + ', 생일 축하해! 🎂';
    setMeta('property', 'og:title', R.call + ', 생일 축하해! 🎂');
    setMeta('property', 'og:description', payload.msg
      ? payload.msg + ' — 탭해서 생일 노래 듣기 🎵'
      : '한 번 탭하면 생일 노래와 케이크 카드가 열려요 🎵'); // v0.4.1: 무료 카드는 가사에 이름이 안 들어가므로 '이름을 불러주는' 표현 제거
    setMeta('property', 'og:url', location.href);
    setMeta('name', 'robots', 'noindex,nofollow');
    setMeta('name', 'description', R.call + '의 생일을 축하하는 생일 노래 카드예요. 한 번 탭하면 노래와 케이크가 터져요.');

    // 봉투 화면
    envTo.textContent = payload.to;
    if (payload.from) {
      envFrom.textContent = payload.from + josaIga(payload.from) + ' 보낸 생일 선물';
      envFromIn.textContent = 'from. ' + payload.from;
    } else {
      envFrom.textContent = '생일 선물이 도착했어요';
      envFromIn.textContent = '';
    }
    // 태어난 날짜 배지 + 파티 스티커
    setBadgeTexts(payload);

    // v0.4.0 B안 — 샘플 카드 미리보기(데모) 표시
    const isDemo = !!R.demo;
    if (envDemoChip) envDemoChip.hidden = !isDemo;
    // v0.4.2: 실제 카드에서도 돌아가기 버튼을 항상 보여준다
    if (envBack) { envBack.hidden = false; envBack.textContent = isDemo ? '← 샘플 고르기로 돌아가기' : '← 처음 화면으로'; }

    // 축하 화면
    celTitle.innerHTML = esc(R.call) + ',<br>생일 축하해!';
    if (payload.msg) {
      celMsg.textContent = payload.msg;
      celFrom.textContent = payload.from ? '— ' + payload.from + josaIga(payload.from) : '';
      celFrom.hidden = !payload.from;
      msgCard.hidden = false;
    } else {
      msgCard.hidden = true;
    }

    // 사진 연출 (스마일 폴라로이드 / 드리프트 흑백 스냅샷)
    const pdate = dotDate(payload.d);
    const hasPolaroid = !!(payload.photo && payload.photoStyle === 'polaroid');
    const hasFilmbox = !!(payload.photo && payload.photoStyle === 'driftbw');
    if (hasPolaroid) {
      celPolaroid.hidden = false;
      celPolaroidImg.src = payload.photo;
      celPolaroidName.textContent = callName(payload.to) + ' ♥';
      celPolaroidDate.textContent = pdate;
    } else {
      celPolaroid.hidden = true;
      celPolaroidImg.removeAttribute('src');
    }
    if (hasFilmbox) {
      celFilmbox.hidden = false;
      celFilmboxImg.src = payload.photo;
      celFilmboxCap.innerHTML = 'HAPPY BIRTHDAY, ' + esc(payload.to) + '<em>' + pdate + '</em>';
    } else {
      celFilmbox.hidden = true;
      celFilmboxImg.removeAttribute('src');
    }
    if (celMain) celMain.classList.toggle('has-photo', hasPolaroid || hasFilmbox);

    lyricPrev.textContent = '';
    lyricNext.textContent = '';
    lyricCur.textContent = '노래를 준비하고 있어요…';
    currentLyricIdx = -1;
    setLyricsOpen(false);
    btnViral.textContent = '🎂 나도 만들어 보내기';
    btnViral.href = isDemo ? './' : ('./?song=' + encodeURIComponent(payload.song));

    // 샘플 곡 안내 (지금 흐르는 곡은 샘플 · 유료 AI 맞춤곡에서는 이름·사연이 가사에)
    const curSong = SONGS[payload.song] || SONGS.lover;
    if (celAiNote) {
      if (curSong.sample) {
        celAiNote.innerHTML = '🎵 지금 흐르는 곡은 <b>샘플 곡</b>이에요. 유료 <b>AI 맞춤곡</b>에서는 <b>“' + esc(R.call) + '”</b> 이름과 사연이 가사에 들어가요. (생성형 AI 제작)';
      } else {
        celAiNote.textContent = '🎵 노래와 가사는 생성형 AI로 만든 템플릿이에요. 받는 사람 이름은 제목과 가사에 담겨요.';
      }
    }

    // 오디오 미리 로드 (재생은 봉투 열기 탭에서)
    Engine.setSong(payload.song);
  }

  function bindReceiveEvents() {
    btnOpen.addEventListener('click', onOpenTap);

    btnStoryEls.forEach(function (b) {
      b.addEventListener('click', function () { setStoryMode(!storyMode); });
    });
    btnCleanEls.forEach(function (b) {
      b.addEventListener('click', function () { setCleanMode(!cleanMode); });
    });
    // 깔끔 보기 중 화면을 탭하면 종료 버튼·컨트롤을 3초간 보여준다 (v0.3.1: 탈출 경로)
    viewReceive.addEventListener('click', function (e) {
      if (!cleanMode || MODE !== 'receive') return;
      if (e.target.closest && e.target.closest('.story-row, .kick-row, .fortune-modal, .clean-exit')) return;
      peekControls(3000);
    });
    if (btnCleanExit) {
      btnCleanExit.addEventListener('click', function (e) {
        e.stopPropagation();
        setCleanMode(false);
      });
    }
    // 포춘 카드 아래 ‘이 카드 공유하기’ — 현재 카드 링크를 그대로 공유
    if (btnFortuneShare) btnFortuneShare.addEventListener('click', async function () {
      const url = location.href;
      const title = R ? (R.call + '의 생일 카드가 도착했어요! 🎂') : '생일부르밍';
      const text = (R && R.payload && oneLine(R.payload.msg)) || '한 번 탭하면 생일 노래가 시작돼요 🎵';
      if (typeof navigator.share === 'function') {
        try { await navigator.share({ title: title, text: text, url: url }); return; }
        catch (err) { if (err && err.name === 'AbortError') return; }
      }
      const ok = await copyText(url);
      showToast(ok ? '링크를 복사했어요! 카톡에 붙여넣어 보내주세요 💌' : '주소창의 링크를 길게 눌러 복사해 주세요', 2600);
    });

    // 🌬️ 촛불 끄기: 버튼 → 마이크 입바람 감지 (권한 거부 시 터치 폴백) / 케이크 터치 → 즉시
    btnBlow.addEventListener('click', function () { tapBlow(); });
    btnBlowCake.addEventListener('click', function () { blowCandles('touch'); });
    btnFortuneReopen.addEventListener('click', function () { openFortune(); });
    btnFortuneClose.addEventListener('click', function () { closeFortune(); });
    fortuneBackdrop.addEventListener('click', function () { closeFortune(); });

    // 🎉 축하 팡팡! — 탭할 때마다 폭죽·하트 파티클 + Web Audio '팡!' 효과음 + 카운트
    btnFlap.addEventListener('click', function () {
      if (MODE !== 'receive' || !R) return;
      R.flapCount = (R.flapCount || 0) + 1;
      flapCount.textContent = '×' + R.flapCount;
      btnFlap.classList.remove('is-pop');
      void btnFlap.offsetWidth;
      btnFlap.classList.add('is-pop');
      try { PopFx.pop(R.flapCount); } catch (e) {}
      try {
        const r = btnFlap.getBoundingClientRect();
        Confetti.popAt(r.left + r.width / 2, r.top + r.height / 2, 46, R.flapCount);
      } catch (e) {}
    });

    btnPlayPause.addEventListener('click', () => {
      if (Engine.isPlaying()) Engine.pause();
      else if (Engine.hasEnded()) Engine.play({ restart: true });
      else Engine.resume();
    });

    btnReplay.addEventListener('click', () => {
      Engine.play({ restart: true });
    });

    btnCloseSilent.addEventListener('click', () => {
      hideSilentBadge();
      store.sessSet('sb_silent_hidden', '1'); // 같은 세션(sessionStorage)에서는 다시 뜨지 않는다
    });

    // 진행바 시크 — 클릭·드래그(터치 포함). 일시정지 중에도 시크되고, 재생 중이면 그 위치부터 이어서 재생된다.
    bindScrub(progressEl, function (ratio) {
      if (MODE !== 'receive') return;
      Engine.seek(ratio * (Engine.duration() || 0));
      syncReceivePlayerUi();
    });
    progressEl.addEventListener('keydown', (e) => {
      const d = Engine.duration() || 0;
      if (e.key === 'ArrowRight') { Engine.seek(Engine.time() + 5); syncReceivePlayerUi(); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { Engine.seek(Engine.time() - 5); syncReceivePlayerUi(); e.preventDefault(); }
      else if (e.key === 'Home') { Engine.seek(0); syncReceivePlayerUi(); e.preventDefault(); }
      else if (e.key === 'End') { Engine.seek(Math.max(0, d - 0.2)); syncReceivePlayerUi(); e.preventDefault(); }
    });

    // 가사 영역 탭 → 전체 가사 펼치기 / 다시 탭하면 한 줄 싱크 가사로 접기
    if (lyricWin) {
      lyricWin.addEventListener('click', toggleLyrics);
      lyricWin.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleLyrics(); }
      });
    }
    if (lyricToggle) lyricToggle.addEventListener('click', toggleLyrics);
    if (lyricFull) lyricFull.addEventListener('click', toggleLyrics);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && fortuneModal && !fortuneModal.hidden) closeFortune();
    });
  }


  /* ══════════════════════════════════════════════════════════════════
     엔진 콜백 (만들기/받는 사람 공용)
     ══════════════════════════════════════════════════════════════════ */
  Engine.on({
    onTime: function (t, dur, p) {
      if (MODE === 'create') {
        gcProgress.style.width = (p * 100).toFixed(1) + '%';
      } else {
        progressFill.style.width = (p * 100).toFixed(1) + '%';
        progressEl.style.setProperty('--p', (p * 100).toFixed(1) + '%');
        timeLabel.textContent = fmtTime(t) + ' / ' + fmtTime(dur);
        progressEl.setAttribute('aria-valuenow', String(Math.round(p * 100)));
        progressEl.setAttribute('aria-valuetext', fmtTime(t) + ' / ' + fmtTime(dur));
      }
    },
    onLine: function (li) {
      if (MODE === 'receive' && R) fillLyric(li);
    },
    onEnd: function () {
      if (MODE === 'create') {
        previewState = 'ended';
        renderPreviewControls();
      } else {
        receiveEnded();
      }
    },
    onState: function (playing) {
      if (MODE === 'create') {
        if (playing) previewState = 'playing';
        else if (previewState === 'playing') previewState = 'paused';
        renderPreviewControls();
      } else {
        syncReceivePlayerUi();
      }
    },
    onFallback: function () {
      showToast('음원을 불러오지 못해 대체 멜로디로 재생할게요', 2800);
    },
    onBlocked: function () {
      showToast('소리를 재생할 수 없어요. 재생 버튼을 다시 눌러 주세요');
    }
  });

  /* ══════════════════════════════════════════════════════════════════
     드리프트 시네마틱 인트로 (미드나잇 드리프트 · 스토리 9:16)
     1탭 → 네온 밤거리 스포츠카 드리프트(타이어 연기) → 촛불이 바람에 흔들리다 훅 꺼짐
     → 흑백(B&W) 스냅샷 1초 프리즈 → 흰 필기체 "Happy Birthday, 이름!" 쾅!
     → 다시 컬러 + 생일 노래 (총 약 6초)
     ══════════════════════════════════════════════════════════════════ */
  const DriftIntro = (function () {
    const root = $('drift-intro');
    const cvs = $('drift-canvas');
    const fx = $('drift-fx');
    const cakeBox = $('drift-cake');
    const titleEl = $('drift-title');
    const nameEl = $('drift-name');
    const photoBox = $('drift-photo'), photoImg = $('drift-photo-img'), photoCap = $('drift-photo-cap');
    const stage = $('stage-celebrate');
    const flashEl = root ? root.querySelector('.drift-flash') : null;
    const ctx = (cvs && cvs.getContext) ? cvs.getContext('2d') : null;
    const fxc = (fx && fx.getContext) ? fx.getContext('2d') : null;

    const T = { CAKE: 1900, BLOW: 2900, FREEZE: 3180, SLAM: 4180, COLOR: 4680, OUT: 5400, DONE: 6000 };

    let W = 390, H = 693, dpr = 2, raf = 0, lastNow = 0, t0 = 0;
    let phase = 'idle', frozen = false, timers = [];
    let smoke = [], sparks = [], wind = [], wisp = [], trail = [], buildings = [];

    function rand() { return Math.random(); }
    function pushTimer(fn, ms) { timers.push(setTimeout(fn, ms)); }
    function clearTimers() { timers.forEach(clearTimeout); timers = []; }
    function setPhase(p) { phase = p; if (root) root.setAttribute('data-phase', p); }

    function ensureCake() {
      if (!cakeBox) return;
      const wrap = $('cake-wrap');
      if (!wrap) return;
      // 현재 테마에 보이는 케이크 SVG 하나만 복제한다 (버튼·스모크 레이어 제외)
      const useCakeTheme = stage && stage.dataset.theme === 'cake';
      const srcSvg = wrap.querySelector(useCakeTheme ? '.cake-svg--cake' : '.cake-svg--std');
      if (!srcSvg) return;
      cakeBox.innerHTML = srcSvg.outerHTML
        .replace(/id="([^"]+)"/g, 'id="d-$1"')
        .replace(/url\(#/g, 'url(#d-')
        .replace(/aria-label="[^"]*"/g, 'aria-hidden="true"');
    }

    function resize() {
      if (!root) return;
      const r = root.getBoundingClientRect();
      W = Math.round(r.width) || 390;
      H = Math.round(r.height) || 693;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      [cvs, fx].forEach(function (c) {
        if (!c) return;
        c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
        const x = c.getContext('2d');
        if (x) x.setTransform(dpr, 0, 0, dpr, 0, 0);
      });
      buildBuildings();
    }

    function buildBuildings() {
      buildings = [];
      let seed = 11;
      const rnd = function () { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
      const cols = ['#31f2ff', '#ff2ea6', '#a56bff', '#ffd166'];
      let x = -12;
      while (x < W + 16) {
        const w = 24 + rnd() * 36;
        const h = 54 + rnd() * 128;
        const b = { x: x, w: w, h: h, col: cols[Math.floor(rnd() * cols.length)], lights: [] };
        for (let i = 0; i < 9; i++) b.lights.push({ dx: 4 + rnd() * (w - 8), dy: 8 + rnd() * (h - 18), on: rnd() > 0.32 });
        buildings.push(b);
        x += w + 3 + rnd() * 8;
      }
    }

    function carPoint(px, py, ang, ox, oy, s) {
      return { x: ox + (px * Math.cos(ang) - py * Math.sin(ang)) * s, y: oy + (px * Math.sin(ang) + py * Math.cos(ang)) * s };
    }

    function drawCar(g, x, y, ang, s) {
      g.save();
      g.translate(x, y);
      g.rotate(ang);
      g.scale(s, s);
      // 언더 네온
      g.save(); g.globalCompositeOperation = 'lighter';
      const ug = g.createLinearGradient(-76, 0, 76, 0);
      ug.addColorStop(0, 'rgba(255,46,166,0)'); ug.addColorStop(.28, 'rgba(255,46,166,.55)');
      ug.addColorStop(.72, 'rgba(49,242,255,.55)'); ug.addColorStop(1, 'rgba(49,242,255,0)');
      g.fillStyle = ug; g.beginPath(); g.ellipse(0, 26, 78, 9, 0, 0, Math.PI * 2); g.fill();
      g.restore();
      // 헤드라이트 빛줄기
      g.save(); g.globalCompositeOperation = 'lighter';
      const hg = g.createLinearGradient(66, 0, 190, 0);
      hg.addColorStop(0, 'rgba(255,244,190,.34)'); hg.addColorStop(1, 'rgba(255,244,190,0)');
      g.fillStyle = hg; g.beginPath(); g.moveTo(62, 2); g.lineTo(190, -16); g.lineTo(190, 34); g.lineTo(62, 12); g.closePath(); g.fill();
      g.restore();
      // 차체 실루엣
      g.beginPath();
      g.moveTo(-72, 12);
      g.quadraticCurveTo(-76, 2, -56, 0);
      g.lineTo(-38, -1);
      g.quadraticCurveTo(-26, -20, 0, -22);
      g.quadraticCurveTo(24, -22, 38, -4);
      g.lineTo(60, -1);
      g.quadraticCurveTo(74, 2, 72, 11);
      g.lineTo(62, 16);
      g.lineTo(-62, 16);
      g.closePath();
      g.fillStyle = '#06030f'; g.fill();
      g.save();
      g.shadowColor = '#31f2ff'; g.shadowBlur = 14;
      const rim = g.createLinearGradient(-72, 0, 72, 0);
      rim.addColorStop(0, '#ff2ea6'); rim.addColorStop(.55, '#b06bff'); rim.addColorStop(1, '#31f2ff');
      g.strokeStyle = rim; g.lineWidth = 1.8; g.stroke();
      g.restore();
      // 스포일러
      g.fillStyle = '#0b0620';
      g.fillRect(-76, -8, 14, 4);
      g.fillRect(-68, -8, 4, 10);
      // 창문
      g.beginPath();
      g.moveTo(-24, -4); g.quadraticCurveTo(-14, -18, 2, -18);
      g.quadraticCurveTo(20, -18, 32, -4); g.closePath();
      g.fillStyle = 'rgba(49,242,255,.20)'; g.fill();
      g.strokeStyle = 'rgba(49,242,255,.55)'; g.lineWidth = 1; g.stroke();
      // 바퀴
      [[-42, 16], [42, 16]].forEach(function (w) {
        g.beginPath(); g.arc(w[0], w[1], 12, 0, Math.PI * 2);
        g.fillStyle = '#020108'; g.fill();
        g.strokeStyle = 'rgba(255,46,166,.75)'; g.lineWidth = 1.6; g.stroke();
        g.beginPath(); g.arc(w[0], w[1], 4.5, 0, Math.PI * 2);
        g.strokeStyle = 'rgba(49,242,255,.65)'; g.lineWidth = 1.4; g.stroke();
      });
      // 테일램프
      g.save(); g.shadowColor = '#ff2ea6'; g.shadowBlur = 12; g.fillStyle = '#ff2ea6';
      g.fillRect(-73, 0, 5, 5); g.restore();
      g.restore();
    }

    function drawStreet(t, step) {
      const g = ctx;
      const hz = H * 0.58;
      const sky = g.createLinearGradient(0, 0, 0, hz);
      sky.addColorStop(0, '#050014'); sky.addColorStop(.55, '#1c0539'); sky.addColorStop(1, '#4c0f66');
      g.fillStyle = sky; g.fillRect(0, 0, W, hz);
      const glow = g.createRadialGradient(W * 0.72, hz * 0.72, 4, W * 0.72, hz * 0.72, W * 0.58);
      glow.addColorStop(0, 'rgba(255,46,166,.55)'); glow.addColorStop(.42, 'rgba(255,46,166,.16)'); glow.addColorStop(1, 'rgba(255,46,166,0)');
      g.fillStyle = glow; g.fillRect(0, 0, W, hz);
      g.fillStyle = 'rgba(255,255,255,.55)';
      for (let i = 0; i < 18; i++) {
        const sx = ((i * 73) % 97) / 97 * W, sy = ((i * 31) % 41) / 41 * hz * 0.55;
        g.fillRect(sx, sy, 1.4, 1.4);
      }
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        const by = hz - b.h;
        g.fillStyle = '#0a0420'; g.fillRect(b.x, by, b.w, b.h);
        g.save(); g.shadowColor = b.col; g.shadowBlur = 9; g.strokeStyle = b.col; g.globalAlpha = .85; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(b.x, by); g.lineTo(b.x + b.w, by); g.stroke();
        g.restore();
        for (let j = 0; j < b.lights.length; j++) {
          const l = b.lights[j]; if (!l.on) continue;
          g.globalAlpha = .5; g.fillStyle = b.col;
          g.fillRect(b.x + l.dx, by + l.dy, 3, 4);
        }
        g.globalAlpha = 1;
      }
      const road = g.createLinearGradient(0, hz, 0, H);
      road.addColorStop(0, '#1d0b35'); road.addColorStop(.5, '#0b0418'); road.addColorStop(1, '#04020a');
      g.fillStyle = road; g.fillRect(0, hz, W, H - hz);
      g.save(); g.shadowColor = '#31f2ff'; g.shadowBlur = 16; g.strokeStyle = 'rgba(49,242,255,.75)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, hz); g.lineTo(W, hz); g.stroke(); g.restore();
      const cxp = W * 0.5;
      for (let i = 0; i < 7; i++) {
        const p = ((i / 7) + ((t / 1300) % (1 / 7)));
        const yy = hz + (H - hz) * p * p;
        const hh = 2 + 12 * p * p;
        const ww = 3 + 54 * p;
        g.globalAlpha = 0.12 + 0.5 * p;
        g.fillStyle = '#ffe6a8';
        g.fillRect(cxp - ww / 2, yy, ww, hh);
      }
      g.globalAlpha = 1;
      g.strokeStyle = 'rgba(255,46,166,.42)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(cxp - 10, hz); g.lineTo(-24, H); g.moveTo(cxp + 10, hz); g.lineTo(W + 24, H); g.stroke();
      // 스키드 마크(뒤바퀴 자취)
      if (trail.length > 1) {
        g.lineCap = 'round';
        for (let pass = 0; pass < 2; pass++) {
          g.beginPath();
          for (let i = 0; i < trail.length; i++) {
            const pt = trail[i][pass];
            if (i === 0) g.moveTo(pt.x, pt.y); else g.lineTo(pt.x, pt.y);
          }
          g.strokeStyle = 'rgba(10,6,20,.55)'; g.lineWidth = 7; g.stroke();
          g.strokeStyle = 'rgba(255,46,166,.20)'; g.lineWidth = 2; g.stroke();
        }
      }
      // 스포츠카
      const p = Math.min(1, t / T.CAKE);
      const ease = 1 - Math.pow(1 - p, 2.2);
      const s = Math.min(1.05, Math.max(.78, W / 390));
      const carX = W * (-0.10 + 1.10 * ease);
      const carY = H * 0.735 + Math.sin(t / 62) * 1.4;
      const ang = (-7 + 30 * Math.sin(Math.min(1, p * 1.02) * Math.PI)) * Math.PI / 180;
      drawCar(g, carX, carY, ang, s);
      const rw1 = carPoint(-42, 16, ang, carX, carY, s);
      const rw2 = carPoint(42, 16, ang, carX, carY, s);
      trail.push([rw1, rw2]);
      if (trail.length > 26) trail.shift();
      // 타이어 연기
      if (p < 0.96) {
        const emit = 3 + Math.floor(rand() * 3);
        for (let i = 0; i < emit; i++) {
          const rw = (i % 2 === 0) ? rw1 : rw2;
          smoke.push({
            x: rw.x + (rand() - .5) * 12, y: rw.y + (rand() - .5) * 8,
            vx: -1.0 - rand() * 2.4, vy: -0.25 - rand() * 1.2,
            r: 5 + rand() * 9, gr: 0.32 + rand() * 0.5,
            a: 0.30 + rand() * 0.26, life: 0, max: 480 + rand() * 520,
            hue: rand() < 0.22 ? 'pink' : (rand() < 0.22 ? 'cyan' : 'white')
          });
        }
        if (smoke.length > 260) smoke.splice(0, smoke.length - 260);
        if (rand() < 0.5) sparks.push({ x: rw2.x, y: rw2.y, vx: -2 - rand() * 3, vy: -1 - rand() * 2.4, life: 0, max: 240 + rand() * 200 });
      }
      for (let i = smoke.length - 1; i >= 0; i--) {
        const q = smoke[i];
        q.life += step * 16.7;
        q.x += q.vx * step; q.y += q.vy * step;
        q.vx *= Math.pow(.986, step); q.vy -= 0.004 * step;
        q.r += q.gr * step;
        if (q.life > q.max || q.x < -60) { smoke.splice(i, 1); continue; }
        const a = q.a * Math.max(0, 1 - q.life / q.max);
        g.fillStyle = q.hue === 'pink' ? 'rgba(255,120,220,' + a.toFixed(3) + ')'
          : q.hue === 'cyan' ? 'rgba(120,236,255,' + a.toFixed(3) + ')'
          : 'rgba(228,230,252,' + a.toFixed(3) + ')';
        g.beginPath(); g.arc(q.x, q.y, q.r, 0, Math.PI * 2); g.fill();
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const q = sparks[i];
        q.life += step * 16.7;
        q.x += q.vx * step; q.y += q.vy * step; q.vy += 0.05 * step;
        if (q.life > q.max) { sparks.splice(i, 1); continue; }
        g.globalAlpha = Math.max(0, 1 - q.life / q.max);
        g.fillStyle = '#ffd166';
        g.fillRect(q.x, q.y, 2.2, 2.2);
      }
      g.globalAlpha = 1;
    }

    function spawnCandleSmoke() {
      wisp = [];
      if (!root || !cakeBox) return;
      const rr = root.getBoundingClientRect();
      const cr = cakeBox.getBoundingClientRect();
      const tips = [[103, 12], [130, 6], [157, 12]];
      for (let k = 0; k < tips.length; k++) {
        const tx = (cr.left - rr.left) + (tips[k][0] / 260) * cr.width;
        const ty = (cr.top - rr.top) + (tips[k][1] / 230) * cr.height;
        for (let i = 0; i < 15; i++) {
          wisp.push({
            x: tx + (rand() - .5) * 5, y: ty,
            vx: 0.15 + (rand() - .5) * 0.5, vy: -0.6 - rand() * 0.9,
            r: 2.4 + rand() * 3.6, gr: 0.075 + rand() * 0.12,
            a: 0.45 + rand() * 0.32, life: 0, max: 420 + rand() * 420, delay: i * 16 + rand() * 40
          });
        }
      }
    }

    function stepWindFx(step, t) {
      const g = fxc; if (!g) return;
      g.clearRect(0, 0, W, H);
      if (phase === 'cake') {
        if (rand() < 0.75) wind.push({ x: W + 30, y: H * 0.18 + rand() * H * 0.52, len: 30 + rand() * 70, v: 15 + rand() * 18, a: 0.10 + rand() * 0.22 });
        if (wind.length > 30) wind.splice(0, wind.length - 30);
      }
      for (let i = wind.length - 1; i >= 0; i--) {
        const q = wind[i];
        q.x -= q.v * step;
        if (q.x + q.len < -10) { wind.splice(i, 1); continue; }
        g.globalAlpha = q.a;
        g.strokeStyle = '#c8f6ff'; g.lineWidth = 1.3;
        g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(q.x + q.len, q.y + 3); g.stroke();
      }
      g.globalAlpha = 1;
      for (let i = wisp.length - 1; i >= 0; i--) {
        const q = wisp[i];
        if (q.delay > 0) { q.delay -= step * 16.7; continue; }
        q.life += step * 16.7;
        q.x += q.vx * step; q.y += q.vy * step;
        q.vy *= Math.pow(.992, step); q.r += q.gr * step;
        if (q.life > q.max) { wisp.splice(i, 1); continue; }
        const a = q.a * Math.max(0, 1 - q.life / q.max) * Math.min(1, q.life / 90);
        g.fillStyle = 'rgba(236,238,250,' + a.toFixed(3) + ')';
        g.beginPath(); g.arc(q.x, q.y, q.r, 0, Math.PI * 2); g.fill();
      }
    }

    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (frozen || phase === 'idle') { lastNow = now; return; }
      const t = now - t0;
      const step = Math.max(0.2, Math.min(3.2, ((now - lastNow) / 16.7) || 1));
      lastNow = now;
      if (ctx) {
        ctx.clearRect(0, 0, W, H);
        if (phase === 'drive') drawStreet(t, step);
      }
      if (phase === 'drive' || phase === 'cake') stepWindFx(step, t);
    }

    function resetState() {
      smoke = []; sparks = []; wind = []; wisp = []; trail = [];
      frozen = false;
    }

    function finish() {
      clearTimers();
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (root) { root.hidden = true; root.classList.remove('is-out'); root.removeAttribute('data-phase'); }
      if (stage) stage.classList.remove('is-cinematic', 'is-freeze');
      if (cakeBox) cakeBox.classList.remove('is-wind', 'is-out');
      if (titleEl) titleEl.classList.remove('is-slam');
      if (flashEl) flashEl.classList.remove('is-flash');
      if (photoBox) photoBox.hidden = true;
      phase = 'idle'; frozen = false;
    }

    function stop() {
      finish();
      resetState();
    }

    function start(payload, opts) {
      opts = opts || {};
      if (!root || !ctx) { if (opts.onDone) opts.onDone(); return; }
      stop();
      ensureCake();
      resetState();
      if (nameEl) nameEl.textContent = String(payload && payload.to ? payload.to : '');
      // 🏎️ 드리프트 흑백 스냅샷: 촛불 꺼진 뒤 흑백 프리즈 순간 필름 프레임으로 쫈!
      if (photoBox) {
        if (payload && payload.photo && payload.photoStyle === 'driftbw') {
          photoBox.hidden = false;
          if (photoImg) photoImg.src = payload.photo;
          if (photoCap) photoCap.innerHTML = 'Happy Birthday, ' + esc(payload.to) + '<small>' + dotDate(payload.d) + '</small>';
        } else {
          photoBox.hidden = true;
          if (photoImg) photoImg.removeAttribute('src');
        }
      }
      root.hidden = false;
      root.classList.remove('is-out');
      stage.classList.add('is-cinematic');
      setPhase('drive');
      resize();
      t0 = performance.now(); lastNow = t0;
      raf = requestAnimationFrame(frame);

      pushTimer(function () { setPhase('cake'); if (cakeBox) cakeBox.classList.add('is-wind'); }, T.CAKE);
      pushTimer(function () {
        if (cakeBox) { cakeBox.classList.remove('is-wind'); cakeBox.classList.add('is-out'); }
        spawnCandleSmoke();
      }, T.BLOW);
      pushTimer(function () {
        setPhase('freeze'); frozen = true;
        stage.classList.add('is-freeze');
        if (flashEl) { flashEl.classList.remove('is-flash'); void flashEl.offsetWidth; flashEl.classList.add('is-flash'); }
      }, T.FREEZE);
      pushTimer(function () {
        setPhase('slam'); if (titleEl) titleEl.classList.add('is-slam');
      }, T.SLAM);
      pushTimer(function () {
        setPhase('color'); stage.classList.remove('is-freeze');
        if (opts.onColor) opts.onColor();
      }, T.COLOR);
      pushTimer(function () {
        if (root) root.classList.add('is-out');
        stage.classList.remove('is-cinematic');
        if (opts.onReveal) opts.onReveal();
      }, T.OUT);
      pushTimer(function () {
        finish();
        if (opts.onDone) opts.onDone();
      }, T.DONE);
    }

    window.addEventListener('resize', function () {
      if (phase === 'drive' || phase === 'cake') resize();
    });

    return { start: start, stop: stop };
  })();

  /* ══════════════════════════════════════════════════════════════════
     컨페티 (canvas)
     ══════════════════════════════════════════════════════════════════ */
  const Confetti = (function () {
    const canvas = $('confetti');
    const ctx = canvas.getContext ? canvas.getContext('2d') : null;
    let W = 0, H = 0, dpr = 1, parts = [], raf = 0, lastSpawn = 0, spawnUntil = 0, colors = [];
    const PALETTES = {
      ruby: ['#ffd166', '#ff8fab', '#ffffff', '#ffb347', '#ff5c8a', '#7df3d8'],
      cream: ['#e5484d', '#ffb347', '#6ec6b8', '#9a7bff', '#ffd166', '#ff8fab'],
      gold: ['#f6c86a', '#ffe6a8', '#ffffff', '#8fa8ff', '#ffd166', '#e0b3ff'],
      drift: ['#31f2ff', '#ff2ea6', '#ffffff', '#ffe6a8', '#a56bff', '#7df3d8'],
      cake: ['#ff8fab', '#ffd166', '#ffb347', '#ff5c8a', '#b8a1ff', '#ffffff', '#7fd8c3']
    };
    const POP_PALETTE = ['#ff5c8a', '#ffd166', '#31f2ff', '#a56bff', '#7df3d8', '#ff8a3d', '#ffffff', '#ff2ea6', '#ff8fab'];
    function resize() {
      if (!ctx) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const r = canvas.getBoundingClientRect();
      W = Math.round(r.width) || window.innerWidth;
      H = Math.round(r.height) || window.innerHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    window.addEventListener('resize', function () { if (raf) resize(); });
    function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
    function add(x, y, vx, vy, size, shape, color) {
      parts.push({
        x: x, y: y, vx: vx, vy: vy, size: size,
        color: color || pick(colors), shape: shape || pick(['rect', 'circle', 'ribbon']),
        rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 0.28,
        sway: Math.random() * Math.PI * 2, sw: 0.4 + Math.random() * 1.1, life: 0
      });
    }
    function burst(n) {
      if (!ctx) return;
      n = n || 150;
      resize();
      for (let i = 0; i < n; i++) {
        const left = (i % 2) === 0;
        const cx = left ? W * 0.08 : W * 0.92;
        const cy = H * 0.80;
        const a = left ? (-0.62 - Math.random() * 0.55) : (-Math.PI + 0.62 + Math.random() * 0.55);
        const sp = 9 + Math.random() * 8.5;
        add(cx, cy, Math.cos(a) * sp, Math.sin(a) * sp, 5 + Math.random() * 5);
      }
      for (let i = 0; i < Math.round(n * 0.25); i++) {
        add(Math.random() * W, -10 - Math.random() * H * 0.25, (Math.random() - 0.5) * 1.6, 1.2 + Math.random() * 2.2, 5 + Math.random() * 5);
      }
      if (!raf) raf = requestAnimationFrame(frame);
    }
    /* 🎉 축하 팡팡! — 누른 지점에서 컬러풀한 폭죽·하트 파티클이 터진다 */
    function popAt(clientX, clientY, n, step) {
      if (!ctx) return;
      n = n || 44;
      resize();
      const rect = canvas.getBoundingClientRect();
      const cx = clientX - rect.left;
      const cy = clientY - rect.top;
      const base = 270 + ((step || 0) % 4) * 35;
      for (let i = 0; i < n; i++) {
        const a = (base - ((i / n) * 320 + Math.random() * 14)) * Math.PI / 180;
        const sp = 4.5 + Math.random() * 8.5;
        const isHeart = (i % 5 === 0) || (i % 5 === 1);
        const shape = isHeart ? 'heart' : pick(['rect', 'circle', 'ribbon']);
        const size = isHeart ? (8 + Math.random() * 6) : (5 + Math.random() * 5);
        add(cx + (Math.random() - 0.5) * 8, cy + (Math.random() - 0.5) * 8,
          Math.cos(a) * sp * 1.15, Math.sin(a) * sp * 1.15, size, shape, pick(POP_PALETTE));
      }
      // 하늘에서도 하트·색종이가 한가득
      for (let i = 0; i < 10; i++) {
        add(Math.random() * W, -8 - Math.random() * 40, (Math.random() - 0.5) * 1.6, 1.4 + Math.random() * 2.0,
          7 + Math.random() * 5, i % 2 === 0 ? 'heart' : 'rect', pick(POP_PALETTE));
      }
      if (!raf) raf = requestAnimationFrame(frame);
    }
    function spawnTop() {
      add(Math.random() * W, -16, (Math.random() - 0.5) * 1.4, 1.4 + Math.random() * 2.0, 5 + Math.random() * 5);
    }
    function frame(now) {
      raf = requestAnimationFrame(frame);
      ctx.clearRect(0, 0, W, H);
      if (now < spawnUntil && now - lastSpawn > 110) {
        lastSpawn = now;
        for (let i = 0; i < 4; i++) spawnTop();
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.vy += 0.17; p.vx *= 0.992; p.vy *= 0.992;
        p.sway += 0.055;
        p.x += p.vx + Math.sin(p.sway) * p.sw * 0.6;
        p.y += p.vy; p.rot += p.vr; p.life++;
        if (p.y > H + 40 || p.life > 720) { parts.splice(i, 1); continue; }
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.globalAlpha = p.life > 620 ? Math.max(0, (720 - p.life) / 100) : 1;
        ctx.fillStyle = p.color;
        if (p.shape === 'heart') {
          const s = p.size * 0.9;
          ctx.beginPath();
          ctx.moveTo(0, s * 0.38);
          ctx.bezierCurveTo(s * 0.95, -s * 0.28, s * 0.42, -s * 0.95, 0, -s * 0.36);
          ctx.bezierCurveTo(-s * 0.42, -s * 0.95, -s * 0.95, -s * 0.28, 0, s * 0.38);
          ctx.fill();
        }
        else if (p.shape === 'circle') { ctx.beginPath(); ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2); ctx.fill(); }
        else if (p.shape === 'ribbon') { ctx.fillRect(-p.size * 0.18, -p.size * 1.25, p.size * 0.36, p.size * 2.5); }
        else { ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); }
        ctx.restore();
      }
      if (!parts.length && now >= spawnUntil) {
        cancelAnimationFrame(raf); raf = 0;
        ctx.clearRect(0, 0, W, H);
      }
    }
    function start(theme) {
      colors = PALETTES[theme] || PALETTES.ruby;
      spawnUntil = performance.now() + 5200;
      lastSpawn = 0;
      burst(160);
    }
    return { start: start, burst: function (n) { burst(n); }, popAt: popAt, refresh: function () { resize(); } };
  })();

  /* ══════════════════════════════════════════════════════════════════
     포근 케이크 테마 장식 (하트·별빛 파티클) — DOM 생성
     ══════════════════════════════════════════════════════════════════ */
  function buildLoveFields() {
    const glyphs = ['♥', '✦', '♡', '✧', '♥', '✦', '♡', '✧', '♥', '✦', '♡', '✧', '♥', '✦'];
    $$('.love-field').forEach(function (el) {
      if (el.childElementCount) return;
      for (let i = 0; i < glyphs.length; i++) {
        const s = document.createElement('span');
        s.className = 'love-i' + (i % 4 === 0 ? ' is-big' : '');
        s.textContent = glyphs[i];
        s.style.setProperty('--x', ((i * 37 + 9) % 94 + 2) + '%');
        s.style.setProperty('--d', (i * 0.63).toFixed(2) + 's');
        s.style.setProperty('--dur', (6.2 + (i % 5) * 1.1).toFixed(2) + 's');
        s.style.setProperty('--sz', (10 + (i % 4) * 5) + 'px');
        s.style.setProperty('--rot', ((i % 5) - 2) * 14 + 'deg');
        el.appendChild(s);
      }
    });
  }

  /* ══════════════════════════════════════════════════════════════════
     진입 라우팅
     ══════════════════════════════════════════════════════════════════ */
  function parseEntry() {
    const q = new URLSearchParams(location.search);
    const demo = q.get('demo');
    if (demo) {
      try {
        const p = JSON.parse(b64urlDecode(demo));
        if (p && p.to) return { mode: 'receive', payload: normalizePayload(p), demo: true };
      } catch (e) { /* 잘못된 데모 링크는 만들기 모드로 */ }
    }
    const c = q.get('c');
    if (c && /^[A-Za-z0-9]{8}$/.test(c)) return { mode: 'short', c: c };
    const card = q.get('card');
    if (card) {
      try {
        const p = JSON.parse(b64urlDecode(card));
        if (p && p.to) return { mode: 'receive', payload: normalizePayload(p) };
      } catch (e) { /* 잘못된 링크는 만들기 모드로 */ }
      // card 파라미터가 망가졌으면 아래 ?to= 도 확인
    }
    if (q.get('to')) {
      return {
        mode: 'receive',
        payload: normalizePayload({
          id: '', to: q.get('to'), from: q.get('from') || '', msg: q.get('msg') || '',
          song: q.get('song') || 'lover', theme: q.get('theme') || 'ruby',
          birth: q.get('birth') || '', tag: q.get('tag') || '',
          photo: q.get('photo') || '', photoStyle: q.get('photoStyle') || '', d: q.get('d') || ''
        })
      };
    }
    return { mode: 'create', song: q.get('song'), prefill: q.get('prefill') || '' };
  }

  function route() {
    const entry = parseEntry();
    if (entry.mode === 'short') {
      document.body.classList.add('is-loading-card');
      loadShortCard(entry.c).then((p) => {
        document.body.classList.remove('is-loading-card');
        enterReceive(p, {});
      }).catch(() => {
        document.body.classList.remove('is-loading-card');
        enterCreate(null, '');
        showToast('카드를 찾을 수 없어요. 90일이 지났거나 지워진 카드일 수 있어요.', 4000);
      });
      return;
    }
    if (entry.mode === 'receive') enterReceive(entry.payload, { demo: !!entry.demo });
    else enterCreate(entry.song, entry.prefill);
  }

  function init() {
    buildLoveFields();
    bindCreateEvents();
    bindReceiveEvents();
    renderPayMode(); // 모달을 열기 전 랜딩 티어 안내(tiers-hint)도 모드에 맞게 맞춘다
    route();
    handleLegalHash(); // v0.7.0: #terms · #privacy · #refund 해시로 약관/정책 모달 바로 열기
    handlePayReturn();
    window.addEventListener('hashchange', handleLegalHash);
    window.addEventListener('popstate', route);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
