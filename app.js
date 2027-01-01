/* ══════════════════════════════════════════════════════════════════
   생일부르밍 v1.1.9 · app.js — B안(샘플 미리듣기 + 유료 AI 맞춤곡 전용)
   v1.1.9: 입력 초안 복원(미리보기·뒤로가기·새로고침 뒤에도 이름·사연·보내는이 등 유지, 세션 저장소) · 답장 링크 ?reply=무작위 코드
           (주소에서 발신인 이름 제거) · 1분 간편 모드(이름+사연) 기본 + 상세 옵션 접기 · 환불·하자 문구 내부 표현 통일
   v1.1.5: 이름·사연 가드레일(띄어쓰기로 쪼갠 욕설 · 이모지/특수문자 이름 자동 제거 · 자음만 이름 차단 · 영어 닉네임 한글 발음 안내 ·
           붙여넣은 노래 가사(절·후렴 표시)·링크 차단) · 핵심 FAQ 6문항 아코디언 + FAQPage JSON-LD
   v1.1.4: 결제 전 주문번호·트래커 숨김(메모 복사 뒤 표시) · 환불/수정 문구 통일(제작 시작=가사 확인 요청 시점 · 하자 3개월 ·
           가사 무료 수정 2회 ≠ 완성곡 1회 무료 재생성) · 결제 전 확인(필수) 체크 · ‘카드 내용 수정’ 용어 분리 · 44px 버튼
   v1.1.3: 수동 결제 동선(고정 바 3단계 안내·번호 버튼) · 터치 타깃 44px·작은 글씨 12px+ · 오디오 preload=none ·
           짧은 링크 실패 시 결제 멈춤·다시 시도 · ?c= 일시 오류 다시 불러오기 · ?ref= 저장·전파 · CTA 중복 정리 · 공유 미리보기 안내
   v1.1.0: cards.song_url 맞춤곡 재생+실패 재시도 · 주문코드(SB-MMDD-XXXX)+orders 접수 · 호칭 선택지·사연 템플릿 3종 ·
           분위기 미리듣기 · 스토리 9:16 카드 · 트랙 노트 · 생일 .ics · 무료→유료 배너
   백엔드 없이 URL 파라미터(Base64) 로만 동작하는 생일 노래 카드 앱
   - 랜딩 : 로그인·결제 없이 3단 탭(🎧 샘플 듣기 | ✨ 무료·유료 차이 | 🎁 카드 만들기) · 샘플 3곡 + 🎈헬륨가스 18초 미리듣기
   - 만들기 모드 : 이름·보내는 사람·생일(월·일)·사연(1~3줄)·노래 분위기(샘플 4종)·테마(5종)·사진 1장·파티 스티커
                   → 미리듣기 → 선물 링크 → 💬 카톡 예약 전송 30초 매뉴얼
   - 유료 티어 : 라이트 2,900원 / 스탠다드 4,900원 ⭐추천 / 프리미엄 9,900원
                 + 1년 보관 연장 +2,900원 체크박스(프리미엄은 영구 보관 기본 포함)
                 → 스마트스토어 결제 연결 모달(SMARTSTORE_PRODUCT_URL 하나로 관리)
   - 받는 사람 모드 : ?c=… / ?card=… / ?preview=… / ?demo=…(구) / ?to=… 로 진입 → 1탭 봉투 열기 → 무료 감상 + "나도 만들어 보내기"
   - 오디오 : 샘플 곡 MP3 4종(50초 3곡 + 헬륨가스 18초 미리듣기)을 자연스럽게 재생 (이름 클립 합성 없음)
              구버전(v0.1~v0.3) 링크의 템플릿 곡 2종은 호환용으로만 유지
              (MP3 로드 실패 시 Web Audio API '생일 축하' 멜로디 폴백)
   - v0.3 킥 : 커스텀 생일 파티 — 포근 케이크 테마 · 사진 폴라로이드/드리프트 흑백 스냅샷 ·
                촛불 불어 끄기(터치) · 올해의 생일 포춘 · 축하 팡팡!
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
  // v1.1.7: 존칭 문장·조사 일관성 — 판별은 vocative.js 한 곳에서 (테스트님가 → 테스트님이, 테스트님, 생일 축하해요!)
  function dative(name) { return V.dative(name); }
  function isPoliteCall(call) { return V.isPoliteCall(call); }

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
      sampleName: '민준', quote: '민준아 생일 축하해', desc: '달콤한 어쿠스틱 인디 팝 · “민준아 생일 축하해”',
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
      sampleName: '지민', quote: '지민아 오늘 네 날이야', desc: '경쾌한 밴드 시티팝 · “지민아 오늘 네 날이야”',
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
      sampleName: '엄마', quote: '엄마 늘 감사하고 사랑해요', desc: '따뜻한 피아노 발라드 · “엄마 늘 감사하고 사랑해요”',
      lines: [
        '엄마 늘 감사하고 사랑해요', '말로 다 못 한 마음이지만',
        '오늘만큼은 꼭 전하고 싶어요', '고맙고 사랑해요',
        '생일 축하해요 엄마', '건강하고 오래오래',
        '당신의 웃음이 내 하루를', '환하게 비춰줘요'
      ]
    },
    // v0.8.1: 헬륨가스 목소리 샘플 — 보컬이 바로 나오는 18초 하이라이트 구간(A안: 피치 1.55·템포 1.05). 무료는 18초 미리듣기만, 맞춤 제작은 라이트(2,900원)부터
    helium: {
      id: 'helium', sample: true, previewOnly: true, rel: '헬륨가스', emoji: '🎈',
      name: '하이톤 헬륨 보컬', short: '헬륨가스 · 하이톤 헬륨 보컬',
      src: 'audio/samples/sample-helium.mp3',
      duration: 18.17, intro: 0.25, activeEnd: 17.95,
      sampleName: '지민', quote: '지민아 오늘 네 날이야 (헬륨 ver.)', desc: '하이톤 헬륨 보컬 · “지민아 오늘 네 날이야”',
      lines: [
        '지민아 오늘 네 날이야', '케이크 앞에 촛불 켜고',
        '세상에서 제일 멋진 너', '오늘만큼은 다 이뤄져'
      ]
    },
    // v0.9.2: 무료 카드용 곡 2종 — 가사에 샘플 이름이 없어 누구에게 보내도 어색하지 않다
    universal: {
      id: 'universal', sample: true, free: true, rel: '누구에게나', emoji: '🎂',
      name: '이름 없는 생일 노래', short: '누구에게나 · 이름 없는 범용곡',
      src: 'audio/samples/sample-universal.mp3',
      duration: 50.42, intro: 0.3, activeEnd: 48.8,
      quote: '오늘은 네가 주인공이야', desc: '이름 없는 생일 노래 · “오늘은 네가 주인공이야”',
      lines: [
        '오늘은 세상이 너를 위해', '촛불 하나를 켜는 날',
        '지나온 계절이 반짝이고', '새로운 한 해가 시작돼',
        '생일 축하해 생일 축하해', '오늘은 네가 주인공이야',
        '크게 웃고 소원을 빌어', '다 잘될 거야',
        '생일 축하해 생일 축하해', '네가 있어 오늘도 빛나',
        '지금 이 순간을 기억해', '오늘은 네 날이야'
      ]
    },
    buddy: {
      id: 'buddy', sample: true, free: true, rel: '친구', emoji: '🎉',
      name: '「친구야」 생일 노래', short: '친구 · “친구야” 호칭곡',
      src: 'audio/samples/sample-buddy.mp3',
      duration: 50.42, intro: 0.3, activeEnd: 48.8,
      quote: '친구야 오늘 네 날이야', desc: '「친구야」 생일 노래 · “친구야 오늘 네 날이야”',
      lines: [
        '친구야 오늘 네 날이야', '케이크 앞에 촛불 켜고',
        '세상에서 제일 멋진 너', '오늘만큼은 다 이뤄져',
        '생일 축하해 친구야', '우리 우정 영원히',
        '웃고 떠들던 그 날들처럼', '오늘도 신나게 놀자',
        '생일 축하해 친구야', '오늘 네가 제일 빛나',
        '언제나 네 편이야', '우리 오래오래 가자'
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
  // v0.4.1: 노출 순서 찐친(웃김) → 부모님(감동) → 연인(설렘) → v0.8.0 헬륨가스(18초 미리듣기)
  const SAMPLE_IDS = ['friend', 'parents', 'lover', 'helium'];
  const SONG_IDS = ['universal', 'buddy', 'lover', 'friend', 'parents', 'helium', 'acoustic', 'musicbox'];
  // v0.9.2: 무료 카드에서 고르는 곡은 이름 없는 범용곡·「친구야」 2종. 이름이 든 샘플 3곡+헬륨은 「샘플 듣기」 탭 전용
  const FREE_SONG_IDS = ['universal', 'buddy'];
  // 기본곡은 관계를 가리지 않는 범용곡 (엄마→아들 카드에도 어색하지 않도록)
  const DEFAULT_SONG = 'universal';
  // 샘플 곡으로 들어온 경우(?song=friend 등) 무료 카드에서 고를 수 있는 가장 가까운 곡으로 바꾼다
  function freeSongFor(id) {
    if (FREE_SONG_IDS.indexOf(id) !== -1) return id;
    if (id === 'friend' || id === 'helium') return 'buddy';
    return DEFAULT_SONG;
  }
  /* 샘플 곡별 데모 카드 프리셋 — ‘🎬 이 곡으로 카드 보기’는 그 곡에 맞는 이름·보내는 사람·사연·테마로 열린다 */
  const SAMPLE_DEMOS = {
    universal: { to: '지민', from: '수아', msg: '오늘 하루는 네가 제일 빛나는 날이야! 🎂', theme: 'ruby' },
    buddy:   { to: '지민', from: '수아', msg: '친구야, 생일 축하해! 오늘은 네가 주인공 🎉', theme: 'cake' },
    lover:   { to: '민준', from: '수아', msg: '민준아, 오늘 하루는 네가 제일 빛나!', theme: 'ruby' },
    friend:  { to: '지민', from: '수아', msg: '오늘 하루는 네가 제일 주인공이야! 🎉', theme: 'cake' },
    parents: { to: '엄마', from: '딸',   msg: '엄마, 늘 감사하고 사랑해요. 건강하세요!', theme: 'cream' },
    helium:  { to: '지민', from: '수아', msg: '헬륨가스 목소리로 부른 생일 축하 노래야! 🎈🎉', theme: 'cake' }
  };
  const TIERS = {
    light: {
      id: 'light', name: '라이트', price: 2900, priceText: '2,900원',
      summary: 'AI 맞춤곡 1곡 + 사연 1줄',
      features: ['AI 맞춤곡 1곡', '🎈 헬륨가스 버전 선택 가능', '이름 + 사연 1줄을 실제 보컬 가사에 반영', '카드 테마 · 생일 배지 · 파티 스티커'],
      note: '라이트는 사연 첫 1줄까지 노래 가사에 들어가요. 모든 유료 티어에서 🎈 헬륨가스 버전을 고를 수 있어요.'
    },
    standard: {
      id: 'standard', name: '스탠다드', price: 4900, priceText: '4,900원', hot: true,
      summary: 'AI 2안 중 택1 + 사연 3줄 + 사진',
      features: ['AI 맞춤곡 2안 중 마음에 드는 1안 선택', '🎈 헬륨가스 버전 선택 가능', '이름 + 사연 3줄 + 사진 1장', '카드 테마 · 생일 배지 · 파티 스티커'],
      note: '추천: 사연 3줄 + 2안 비교. AI가 2가지 버전을 만들어 주고 마음에 드는 1안을 골라요.'
    },
    premium: {
      id: 'premium', name: '프리미엄', price: 9900, priceText: '9,900원',
      summary: '취향 재생성 3회 + MP3 다운로드 + 영구 보관',
      features: ['스탠다드의 모든 기능', '🎈 헬륨가스 버전 선택 가능', '취향 재생성 3회 (추가 제작)', 'MP3 다운로드', '영구 보관 기본 포함'],
      note: '마음에 들 때까지 취향에 따라 3번 다시 만들 수 있고 MP3 소장과 영구 보관이 기본 포함돼요. 이름 발음 오류·가사 누락은 모든 유료 티어에서 하자 보완 기준(완성곡 1회 무료 재생성)으로 안내해 드려요.'
    }
  };
  const TIER_IDS = ['light', 'standard', 'premium'];
  /* ───────────── 결제 설정 (v0.8.0) ─────────────
     결제는 네이버 스마트스토어 상품 페이지로 연결한다.
     [상품 등록 후 교체할 곳] 아래 SMARTSTORE_PRODUCT_URL 하나만 바꾸면 모달의
     ‘스마트스토어에서 결제하기’ 버튼이 바로 그 상품 페이지로 연결된다.
     1년 보관 연장 +2,900원(프리미엄은 영구 보관 기본 포함)과 전달 안내 문구도 여기서 관리한다. */
  const SMARTSTORE_PRODUCT_URL = 'https://smartstore.naver.com/mingmiracleyaksa/products/13965916398'; // v0.9.0: 생일부르밍 전용 상품
  const EXTRA_YEAR_PRICE = 2900;
  const DELIVERY_COPY = '스마트스토어 결제 후 24시간 이내로 전달해 드려요. 궁금한 점은 네이버 톡톡으로 문의해 주세요.';
  const THEME_IDS = ['ruby', 'cream', 'gold', 'drift', 'cake'];
  const THEME_NAMES = { ruby: '루비 파티', cream: '포근 크림', gold: '미드나잇 골드', drift: '미드나잇 드리프트', cake: '포근 케이크' };
  const BAD_WORDS = ['시발', '씨발', '씨바', 'ㅅㅂ', 'ㅆㅂ', '병신', 'ㅂㅅ', '좆', '개새', '개년', '애미', '느금', '썅', '존나', '미친년', '미친놈', 'fuck', 'shit', 'bitch'];
  /* v1.1.5: 이름·사연 가드레일 — 띄어쓰기·기호로 쪼갠 욕설, 이모지·특수문자 이름, 자음만 이름, 붙여넣은 가사·링크 */
  const BAD_WORD_SAFE = ['시발점', '시발역']; // 욕이 아닌 낱말
  function normForFilter(v) {
    let n = String(v == null ? '' : v).toLowerCase();
    BAD_WORD_SAFE.forEach(function (w) { n = n.split(w).join(''); });
    return n.replace(/[\s\u200b.,·\-_*~!@#$%^&()+=|\\\/?'"`:;<>\[\]{}0-9]/g, '');
  }
  function hasBadWord(v) { const n = normForFilter(v); return BAD_WORDS.some(function (w) { return n.indexOf(w) !== -1; }); }
  // 노래로 부를 수 없는 글자(이모지·기호)는 이름에서 뺀다. 한글·영문·숫자·띄어쓰기·가운뎃점·하이픈만 남김
  const NAME_DROP_RE = /[^\uAC00-\uD7A3\u3131-\u318E\u1100-\u11FFa-zA-Z0-9 ·\-]/g;
  function cleanNameChars(v) { return String(v == null ? '' : v).replace(NAME_DROP_RE, ''); }
  function nameAdvice(name) {
    const n = String(name || '').trim();
    if (!n) return '';
    if (/[\u3131-\u318E]/.test(n)) return 'jamo';
    if (/[a-zA-Z0-9]/.test(n)) return 'latin';
    return '';
  }
  // 그대로 붙여넣은 노래 가사(절·후렴 표시)와 링크는 맞춤곡 가사에 쓸 수 없다
  const LYRIC_PASTE_RE = /\[(verse|chorus|bridge|intro|outro|hook|pre-?chorus)[^\]]*\]|(^|\n)\s*[\[(]?(후렴|1절|2절|3절|브릿지|훅|벌스|코러스)[\])]?\s*[:：\])]|가사\s*[:：]/i;
  const LINK_RE = /https?:\/\/|www\.|\.(com|kr|net|io|me)\b/i;
  function inputProblem(to, msg, from) {
    const name = String(to || '').trim();
    if (/[\u3131-\u318E]/.test(name)) return { field: 'to', text: '이름은 완성된 글자로 적어 주세요 (예: ㅈㅁ → 지민)' };
    if (hasBadWord(name + ' ' + (msg || '') + ' ' + (from || ''))) return { field: 'msg', text: '이름이나 사연에 쓸 수 없는 표현이 있어요' };
    if (LINK_RE.test(String(msg || '')) || LINK_RE.test(name)) return { field: 'msg', text: '사연에는 링크(주소)를 넣을 수 없어요' };
    if (LYRIC_PASTE_RE.test(String(msg || ''))) return { field: 'msg', text: '다른 노래 가사는 저작권 때문에 그대로 쓸 수 없어요. 직접 쓴 말로 적어 주세요' };
    return null;
  }
  const PARTY_TAGS = ['#오늘의주인공', '#지각금지령', '#사랑해', '#건강하자', '#인생최고의날', '#축하해'];
  const PHOTO_STYLES = ['polaroid', 'driftbw'];
  const MAX_PHOTO_DATAURL = 5600; // 사진 data URL 최대 길이(문자) — 링크가 지나치게 길어지지 않도록
  const MAX_LINK_LEN = 8500;      // 최종 선물 링크 길이 가드

  /* ───────────── v1.1.0 설정 ─────────────
     ORDER_API: 스마트스토어 수동 주문 접수 Edge Function (없거나 실패해도 주문 메모·주문코드는 그대로 동작)
     MOODS: 유료 AI 맞춤곡 분위기 3종 미리듣기 (카페 어쿠스틱·밝은 K-팝 밴드 샘플은 12/24 새로 만든 곡, 피아노는 기존 피아노 발라드 샘플) */
  const ORDER_API = 'https://mxeximgvzodeconahsyr.supabase.co/functions/v1/order-intake';
  const MOODS = {
    cafe: { id: 'cafe', name: '카페 어쿠스틱', emoji: '☕', desc: '어쿠스틱 기타 · 나른한 오후 같은 목소리', src: 'audio/samples/sample-mood-cafe.mp3' },
    kpop: { id: 'kpop', name: '밝은 K-팝 밴드', emoji: '✨', desc: '신나는 밴드 사운드 · 텐션 올려주는 생일송', src: 'audio/samples/sample-mood-kpop.mp3' },
    piano: { id: 'piano', name: '잔잔한 피아노', emoji: '🎹', desc: '따뜻한 피아노 발라드 · 울컥하는 감동', src: 'audio/samples/sample-parents.mp3' }
  };
  const MOOD_IDS = ['cafe', 'kpop', 'piano'];
  // 유료 맞춤곡 URL — 서명 URL(1시간) 또는 공개 URL. 우리 Supabase storage 의 card-songs 버킷만 허용(CSP와 일치)
  const CUSTOM_SONG_RE = /^https:\/\/mxeximgvzodeconahsyr\.supabase\.co\/storage\/v1\/object\/(sign|public)\/card-songs\/[A-Za-z0-9._-]+(\?[^\s"'<>]*)?$/;
  // 호칭 빠른 선택의 관계 호칭 대안 (제목형 호칭만)
  const CALL_TITLE_ALT = { '엄마': '어머니', '아빠': '아버지' };
  // 주문코드: SB-MMDD-XXXX (헷갈리는 0/O/1/I 제외 32글자)
  const ORDER_CODE_RE = /^SB-\d{4}-[A-HJ-NP-Z2-9]{4}$/;
  const ORDER_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const ORDER_STEPS = ['received', 'lyrics', 'producing', 'review', 'delivered'];
  const ORDER_STEP_NAMES = { received: '접수', lyrics: '가사', producing: '제작', review: '검수', delivered: '전달' };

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
    // v0.9.0: 월·일만 받는 새 카드 — 카드를 여는 날 기준으로 D-N / 오늘 생일 / 지난 생일을 나눠 보여 준다
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const md = b.m + '월 ' + b.d + '일';
    function onYear(y) { // 2/29 생일은 평년엔 2/28로 본다
      const d = Math.min(b.d, daysInMonth(y, b.m));
      return new Date(y, b.m - 1, d);
    }
    const y = today.getFullYear();
    const thisYear = onYear(y);
    const diff = Math.round((thisYear - today) / 86400000);
    if (diff === 0) return '🎉 오늘 생일이에요! (' + md + ')';
    if (diff < 0 && diff >= -30) return '🎂 ' + md + ' · 지난 생일 축하해요';
    const next = diff > 0 ? thisYear : onYear(y + 1);
    const left = Math.round((next - today) / 86400000);
    if (left > 0 && left <= 30) return '🎂 생일 D-' + left + ' (' + md + ')';
    if (diff < 0 && diff >= -60) return '🎂 ' + md + ' · 지난 생일 축하해요';
    return '🎂 ' + md + ' 생일';
  }

  /* ───────────── v1.1.0: 호칭 선택지 · 사연 템플릿 · 생일 달력(.ics) ───────────── */
  // 지금 부르는 말 — 직접 고른 호칭(S.call)이 있으면 그것, 없으면 이름에서 자동 판별
  function spokenTo() { return String(S.call || '').trim() || callName(String(S.to || '').trim()); }
  // v1.1.6: 'To. {호칭}에게' — 존칭(…님·…씨)이나 호격(…아·…야) 뒤에 '에게'를 또 붙이지 않는다
  //   테스트님 → To. 테스트님 / 테스트야 → To. 테스트야 / 엄마 → To. 엄마에게 / 서준이 → To. 서준이에게
  function toLabel(call) {
    const s = String(call || '').trim();
    if (!s) return '';
    if (/(님|씨)$/.test(s)) return s;
    if (s !== '엄마' && s.length >= 2 && /[아야]$/.test(s) && /[\uAC00-\uD7A3]/.test(s.charAt(s.length - 2))) return s;
    return s + '에게';
  }
  // 존댓말을 쓰는 호칭인지 — 판별 규칙은 vocative.js(v1.1.7)에 두어 단위 테스트로 함께 검사한다 (이 이름은 위임하는 별칭)
  // (…님·…씨, 엄마·아빠·선생님 등 → 카드 제목·사연 템플릿·포춘 문장이 존댓말로 바뀐다)
  // 「어떻게 불러드릴까요?」 원탭 선택지 — 이름에서 뽑은 3~4개 (+ 직접 입력은 UI에서)
  function callCandidates(name) {
    name = clean(name).trim();
    if (!name) return [];
    var r = V.resolveCallName(name);
    if (!r.call) return [];
    var out = [r.call];
    function add(x) { x = String(x || '').trim(); if (x && x.length <= 12 && out.indexOf(x) === -1) out.push(x); }
    if (r.kind === 'title') { if (CALL_TITLE_ALT[r.call]) add(CALL_TITLE_ALT[r.call]); return out.slice(0, 4); }
    var base = r.base || name;
    var last = base.charAt(base.length - 1);
    var hangul = /[\uAC00-\uD7A3]/.test(last);
    if (hangul && V.hasBatchim(base)) add(base + '이'); // 서준이
    if (base.length === 2 && hangul && /[\uAC00-\uD7A3]/.test(base.charAt(0))) {
      var second = base.charAt(1);
      if (second !== '아' && second !== '야') add(second + (V.hasBatchim(second) ? '아' : '야')); // 서준 → 준아
    }
    add(base + '님'); // 서준님
    return out.slice(0, 4);
  }
  // 분위기별 사연 템플릿 3종 — 호칭이 존댓말이면 존댓말 문장으로 바뀐다
  const MSG_TEMPLATES = {
    warm: {
      casual: '{call}, 내가 언제나 네 편이라는 거 알지?\n올해는 웃는 일만 가득하길 진심으로 바랄게.\n생일 축하해! 🎂',
      polite: '{call},\n늘 건강하시고 오래오래 곁에 있어 주세요.\n생일 진심으로 축하드려요 🎂'
    },
    fun: {
      casual: '{call} 생일 축하해! 🎉\n오늘은 네 마음대로 다 해도 되는 날!\n케이크는 두 조각, 소원은 세 번 빌자 ㅋㅋ',
      polite: '{call} 생일 축하드려요! 🎉\n오늘만큼은 모든 걸 내려놓고 푹 쉬세요!\n케이크 두 조각은 드셔도 돼요 ㅎㅎ'
    },
    plain: {
      casual: '{call}, 생일 축하해.\n고맙다는 말, 평소에 잘 못 했지만\n늘 고맙고 건강하고 행복했으면 좋겠어.',
      polite: '{call}, 생일 축하드려요.\n말로 다 못 한 감사한 마음이지만\n올 한 해도 편안하고 건강하시길 바라요.'
    }
  };
  function templateFor(mood, call, polite) {
    const t = MSG_TEMPLATES[mood] || MSG_TEMPLATES.warm;
    const body = (polite ? t.polite : t.casual).split('{call}').join(String(call || ''));
    return normalizeMsg(body.replace(/\s+$/, '')).value;
  }
  // 계절 한 줄 (시대 기록·트랙 노트): 3-5 봄 / 6-8 여름 / 9-11 가을 / 12·1·2 겨울
  function seasonOf(ymd) {
    const s = (ymd && /^\d{8}$/.test(ymd)) ? ymd : todayYMD();
    const m = Number(s.slice(4, 6));
    if (m >= 3 && m <= 5) return '봄';
    if (m >= 6 && m <= 8) return '여름';
    if (m >= 9 && m <= 11) return '가을';
    return '겨울';
  }
  function icsEsc(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  // 📅 매년 생일 알림(.ics) — 생일(월·일)이 있으면 다음 생일부터 RRULE:YEARLY 로 저장, 일주일 전·당일 알림 포함
  function buildBirthIcs() {
    const b = parseBirth(S.birth);
    if (!b) return null;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    function onYear(y) { return new Date(y, b.m - 1, Math.min(b.d, daysInMonth(y, b.m))); }
    let dt = onYear(now.getFullYear());
    if (dt.getTime() < today.getTime()) dt = onYear(now.getFullYear() + 1);
    const end = new Date(dt.getTime()); end.setDate(end.getDate() + 1);
    function ymd(d) { return String(d.getFullYear()) + pad2(d.getMonth() + 1) + pad2(d.getDate()); }
    const who = spokenTo() || '소중한 사람';
    const stamp = now.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const text = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//saengil-bureuming//birthday//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      'UID:sb-birth-' + (S.cardId || todayYMD()) + '-' + pad2(b.m) + pad2(b.d) + '@saengil-bureuming',
      'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + ymd(dt),
      'DTEND;VALUE=DATE:' + ymd(end),
      'RRULE:FREQ=YEARLY',
      'SUMMARY:' + icsEsc(who + ' 생일 🎂'),
      'DESCRIPTION:' + icsEsc('생일부르밍으로 보낼 생일 노래 카드를 미리 준비해 보세요. https://angelsanho-cpu.github.io/saengil-bureuming/'),
      'BEGIN:VALARM', 'TRIGGER:-P7D', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(who + ' 생일 일주일 전!'), 'END:VALARM',
      'BEGIN:VALARM', 'TRIGGER:PT0S', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(who + ' 생일이에요! 🎂'), 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'
    ].join('\r\n') + '\r\n';
    const safe = who.replace(/[^0-9A-Za-z\uAC00-\uD7A3-]/g, '') || '생일';
    return { text: text, filename: '생일부르밍_' + safe + '_생일.ics' };
  }

  /* ───────────── v1.1.0: 주문코드(SB-MMDD-XXXX) · 주문 접수 ───────────── */
  function orderCodeKey(cardId) { return 'sb_order_' + cardId; }
  function readOrderInfo(cardId) {
    if (!cardId) return null;
    const v = store.get(orderCodeKey(cardId), null);
    if (v && typeof v === 'object' && ORDER_CODE_RE.test(String(v.code || ''))) return v;
    return null;
  }
  // v1.1.4: 주문번호·진행 트래커는 주문 메모를 복사(주문 시작)하기 전에는 보여 주지 않는다
  function orderStarted(info) { return !!(info && (info.ordered || info.synced || info.tried)); }
  function markOrderStarted() {
    if (!S.cardId) return;
    let info = readOrderInfo(S.cardId);
    if (!info) { ensureOrderCode(S.cardId); info = readOrderInfo(S.cardId); }
    if (!info) return;
    if (!info.ordered) { info.ordered = true; store.set(orderCodeKey(S.cardId), info); }
  }
  function ensureOrderCode(cardId) {
    if (!cardId) return '';
    const had = readOrderInfo(cardId);
    if (had) return had.code;
    const d = new Date();
    const md = pad2(d.getMonth() + 1) + pad2(d.getDate());
    const a = new Uint8Array(4); (window.crypto || window.msCrypto).getRandomValues(a);
    let x = '';
    for (let i = 0; i < 4; i++) x += ORDER_CODE_ALPHABET.charAt(a[i] % 32);
    const info = { code: 'SB-' + md + '-' + x, cardId: cardId, createdAt: Date.now(), synced: false, sig: '', progress: 'received', status: '', ordered: false };
    store.set(orderCodeKey(cardId), info);
    return info.code;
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
    ],
    // v1.1.7: 존칭 호칭(…님·엄마 등)일 때 같은 순서의 존댓말 문장 — 본문에 '너·네'가 남지 않게 한다
    messagesPolite: [
      '올해는 웃는 날이 더 많은 해가 될 거예요.',
      '작은 시작 하나가 큰 설렘으로 돌아와요.',
      '기다리던 좋은 소식이 먼저 닿을 거예요.',
      '천천히 가도 괜찮아요. 지금 속도가 제일 예뻐요.',
      '오늘 심은 다정함이 올해 꽃으로 돌아와요.',
      '망설였던 그 한 걸음이 올해의 하이라이트가 돼요.',
      '곁엔 늘 아껴 주는 사람들이 있어요.',
      '올해는 작년보다 한 뼘 더 반짝일 거예요.',
      '행운은 웃을 때마다 슬쩍 따라붙어요.',
      '건강하고 마음 편한 날이 오래오래 이어지길.',
      '예상 못 한 곳에서 달콤한 선물이 도착해요.',
      '빛나면 주변까지 환해져요. 마음껏 빛나요!'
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
    const call = String(payload.call || '').trim() || callName(String(payload.to || '').trim());
    const msgs = isPoliteCall(call) ? FORTUNE.messagesPolite : FORTUNE.messages;
    return {
      keyword: pick(FORTUNE.keywords),
      color: pick(FORTUNE.colors),
      item: pick(FORTUNE.items),
      number: 1 + Math.floor(rnd() * 99),
      message: pick(msgs)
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

    // v1.1.3: 봉투를 열기 전에 곡 전체(1.2MB)를 미리 받던 preload=auto → none(봉투를 열 때 그제서야 받기 시작)
    audio.preload = 'none';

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
      if (!cur.lines || !cur.lines.length) return -1; // v1.1.0: 유료 맞춤곡은 가사 줄이 없다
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
      // v1.1.0: 유료 맞춤곡은 대체 멜로디로 넘기지 않고 “다시 불러오기” 안내를 띄운다
      if (cur.custom) { cb.onUnavailable && cb.onUnavailable('load'); return; }
      if (wantPlay && !usingFallback) startFallback();
    });

    function setSong(songOrId) {
      // v1.1.0: 문자열 id 뿐 아니라 맞춤곡 객체({custom:true, src:…})도 받는다
      cur = (typeof songOrId === 'string') ? (SONGS[songOrId] || SONGS.lover) : (songOrId || SONGS.lover);
      if (audio.dataset.song !== cur.id) {
        audio.dataset.song = cur.id;
        audio.dataset.src = cur.src;
        // v1.1.3: preload='none' 에서는 src만 바꾸고 load()를 부르지 않는다 — 부르면 봉투 열기 전에 곡을 받는다
        audio.src = cur.src;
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
      // v1.1.0: 맞춤곡이 이미 실패한 상태면 대체 멜로디 없이 안내만
      if (cur.custom && failedIds[cur.id]) { cb.onUnavailable && cb.onUnavailable('load'); return; }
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
          if (cur.custom) {
            // 자동재생 차단은 다시 누르면 되는 문제, 로드 실패는 재시도 안내
            if (audio.error || (err && err.name === 'NotSupportedError')) { failedIds[cur.id] = true; cb.onUnavailable && cb.onUnavailable('load'); }
            else cb.onBlocked && cb.onBlocked(err);
            return;
          }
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
      if (cur.custom && failedIds[cur.id]) { cb.onUnavailable && cb.onUnavailable('load'); return; }
      const p = audio.play();
      if (p && p.then) p.catch((err) => {
        if (cur.custom) { failedIds[cur.id] = true; cb.onUnavailable && cb.onUnavailable('load'); return; }
        if (audio.error) startFallback(); else cb.onBlocked && cb.onBlocked(err);
      });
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
      call: str(p.call, 16),
      from: str(p.from, 12),
      msg: cleanMsg(p.msg),
      song: SONG_IDS.indexOf(p.song) !== -1 ? p.song : DEFAULT_SONG,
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
    if (payload.call) o.call = payload.call;
    if (payload.birth) o.birth = payload.birth;
    if (payload.photo) { o.photo = payload.photo; o.photoStyle = payload.photoStyle || 'polaroid'; }
    if (payload.tag) o.tag = payload.tag;
    if (payload.d) o.d = payload.d;
    return b64urlEncode(JSON.stringify(o));
  }
  /* v1.1.7: 예전 미리보기(?demo=) 링크 호환 — v1.1.7 이 만든 ?demo= 링크는 사진·생일(월·일)을 주소가 아니라
     이 브라우저의 세션 저장소(sb_demo_local_<id>)에 두었으므로, 열 때 그 값을 다시 합친다.
     v1.1.8 부터 새 미리보기는 ?preview=<무작위 코드> 로 열고, 내용은 모두 세션 저장소(sb_preview_<코드>)에만 둔다. */
  function demoLocalKey(id) { return 'sb_demo_local_' + id; }
  function mergeDemoLocal(p) {
    if (!p || !p.id) return p;
    let extra = null;
    try { const raw = store.sess(demoLocalKey(p.id)); if (raw) extra = JSON.parse(raw); } catch (e) { extra = null; }
    if (!extra || typeof extra !== 'object') return p;
    if (!p.birth && extra.birth) p.birth = normalizeBirth(extra.birth);
    if (!p.photo && typeof extra.photo === 'string' && /^data:image\/(webp|jpeg|jpg|png);base64,/.test(extra.photo) && extra.photo.length <= 9000) {
      p.photo = extra.photo;
      p.photoStyle = PHOTO_STYLES.indexOf(extra.photoStyle) !== -1 ? extra.photoStyle : 'polaroid';
    }
    return p;
  }

  /* v1.1.8: 내 기기 미리보기 — 주소에는 무작위 짧은 코드만(?preview=xxxxxxxxxx) 담고,
     입력한 내용(이름·호칭·보내는 사람·사연·사진·생일·설정)은 이 브라우저의 세션 저장소에만 잠시 둔다.
     탭을 닫으면 사라지고, 다른 기기에서는 같은 주소를 열어도 미리보기가 보이지 않는다.
     예전 ?demo= 링크(내용이 주소에 인코딩된 것)는 그대로 열린다. */
  const PREVIEW_PREFIX = 'sb_preview_';
  const PREVIEW_INDEX = 'sb_preview_index';
  const PREVIEW_ID_RE = /^[a-z0-9]{8,12}$/;
  const previewMem = {}; // sessionStorage 를 쓸 수 없을 때를 위한 이번 페이지 한정 보관
  function newPreviewId() {
    let id = '';
    try {
      const a = new Uint8Array(8);
      (window.crypto || window.msCrypto).getRandomValues(a);
      id = Array.from(a, (b) => (b % 36).toString(36)).join('').slice(0, 10);
    } catch (e) { id = ''; }
    if (!PREVIEW_ID_RE.test(id)) {
      id = '';
      while (id.length < 10) id += Math.random().toString(36).slice(2);
      id = id.replace(/[^a-z0-9]/g, '').slice(0, 10);
    }
    return id;
  }
  function storePreview(payload) {
    const id = newPreviewId();
    const raw = JSON.stringify(payload);
    previewMem[id] = raw;
    store.sessSet(PREVIEW_PREFIX + id, raw);
    try {
      let ids = JSON.parse(store.sess(PREVIEW_INDEX) || '[]');
      if (!Array.isArray(ids)) ids = [];
      ids = ids.filter((x) => typeof x === 'string' && x !== id);
      ids.push(id);
      while (ids.length > 5) { // 최근 5개만 남긴다
        const old = ids.shift();
        delete previewMem[old];
        try { sessionStorage.removeItem(PREVIEW_PREFIX + old); } catch (e) {}
      }
      store.sessSet(PREVIEW_INDEX, JSON.stringify(ids));
    } catch (e) {}
    return id;
  }
  function readPreview(id) {
    if (!PREVIEW_ID_RE.test(String(id || ''))) return null;
    const raw = previewMem[id] || store.sess(PREVIEW_PREFIX + id);
    if (!raw) return null;
    try {
      const p = JSON.parse(raw);
      if (!p || !p.to) return null;
      return normalizePayload(p);
    } catch (e) { return null; }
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
      v: 1, id: payload.id, to: payload.to, call: payload.call, from: payload.from, msg: payload.msg, song: payload.song,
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
  // v1.1.1: 수정은 같은 짧은 링크의 내용만 바꾼다(PATCH) — 보낸 링크·맞춤곡·주문 연결을 지키기 위해
  function patchShortCard(prev, payload, photoHQ) {
    const body = { payload: {
      v: 1, id: payload.id, to: payload.to, call: payload.call, from: payload.from, msg: payload.msg, song: payload.song,
      theme: payload.theme, birth: payload.birth, photoStyle: payload.photo ? payload.photoStyle : (S.keepServerPhoto ? payload.photoStyle : ''),
      tag: payload.tag, d: payload.d
    } };
    const ph = (photoHQ && payload.photo) ? photoHQ : payload.photo;
    if (ph && /^data:image\/(webp|jpeg);base64,/.test(ph)) body.photo = ph;
    else if (!payload.photo && !S.keepServerPhoto) body.removePhoto = true;
    return fetchTimeout(CARD_API + '?c=' + prev.id + '&t=' + encodeURIComponent(prev.token), {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }, 8000).then((r) => (r.ok ? r.json() : Promise.reject(new Error('http ' + r.status))))
      .then((j) => (j && j.id === prev.id ? { id: prev.id, deleteToken: prev.token, patched: true } : Promise.reject(new Error('bad id'))));
  }
  // 서버에 주문이 접수된 카드인지(접수된 카드는 옛 짧은 링크를 지우지 않는다)
  function hasServerOrder() {
    const info = S.cardId ? readOrderInfo(S.cardId) : null;
    return !!(info && info.synced);
  }
  function deleteShortCard(id, token) {
    try { fetchTimeout(CARD_API + '?c=' + id + '&t=' + encodeURIComponent(token), { method: 'DELETE' }, 8000).catch(() => {}); } catch (e) {}
  }
  function shortError(msg, status) { const e = new Error(msg); e.status = status || 0; return e; }
  function loadShortCard(c) {
    return fetchTimeout(CARD_API + '?c=' + encodeURIComponent(c), {}, 8000)
      .then((r) => (r.ok ? r.json() : Promise.reject(shortError('http ' + r.status, r.status))))
      .then((j) => {
        if (!j || !j.payload || !j.payload.to) throw new Error('empty');
        const p = normalizePayload(j.payload);
        if (j.photoUrl && PHOTO_URL_RE.test(j.photoUrl)) {
          p.photo = j.photoUrl;
          p.photoStyle = PHOTO_STYLES.indexOf(j.payload.photoStyle) !== -1 ? j.payload.photoStyle : 'polaroid';
        }
        // v1.1.0: 유료 주문에 맞춤곡이 붙었으면(cards.song_url) 그 서명 URL을 함께 들고 온다
        if (typeof j.songUrl === 'string' && CUSTOM_SONG_RE.test(j.songUrl)) p.songUrl = j.songUrl;
        // v1.1.2: 카드 보관 만료일(만료일 표시)과 주문 티어(MP3 다운로드 프리미엄 전용 게이트) — 함수가 안 내려주면 그대로 두지 않는다(안전 폴백)
        if (typeof j.expiresAt === 'string' && !isNaN(Date.parse(j.expiresAt))) p.expiresAt = j.expiresAt;
        if (j.tier === 'light' || j.tier === 'standard' || j.tier === 'premium') p.tier = j.tier;
        return p;
      });
  }

  /* ══════════════════════════════════════════════════════════════════
     만들기 모드
     ══════════════════════════════════════════════════════════════════ */
  const S = {
    to: '', from: '', call: '', mood: '', msg: '', song: DEFAULT_SONG, theme: 'ruby',
    birth: '', photo: '', photoStyle: 'polaroid', tag: '', date: '', photoBusy: false,
    cardId: null, created: false, lastKey: '', remaining: 2, shared: false, link: ''
  };
  let previewState = 'idle'; // idle | playing | paused | ended

  /* ══════════════════════════════════════════════════════════════════
     v1.1.9 · 입력 초안 복원 · 답장 링크 비식별 · 1분 간편 모드
     ══════════════════════════════════════════════════════════════════ */
  const DRAFT_KEY = 'sb_draft_v1';
  const CREATE_UI_KEY = 'sb_create_ui';
  const REPLY_PREFIX = 'sb_reply_';
  const REPLY_INDEX = 'sb_reply_index';
  const REPLY_ID_RE = /^[a-z0-9]{8,12}$/;
  const replyMem = {}; // sessionStorage 를 쓸 수 없을 때를 위한 이번 페이지 한정 보관
  let draftHydrated = false; // 이번 페이지에서 초안을 한 번 불러왔는지
  let createUiMode = 'simple'; // simple(기본) | detail

  // 카드 만들기 입력값만 처음 상태로 되돌린다 (초안 비우기·답장 새로 시작)
  function resetCardFields() {
    S.to = ''; S.from = ''; S.call = ''; S.mood = ''; S.msg = '';
    S.song = DEFAULT_SONG; S.theme = 'ruby'; S.birth = ''; S.photo = ''; S.photoHQ = '';
    S.photoStyle = 'polaroid'; S.tag = ''; S.date = ''; S.photoBusy = false;
    S.cardId = null; S.created = false; S.lastKey = ''; S.remaining = 2; S.shared = false;
    S.link = ''; S.short = null; S.shortPending = null; S.keepServerPhoto = false; S.nameStripped = 0;
    if (sharePanel) sharePanel.hidden = true;
    if (linkOut) linkOut.value = '';
    if (linkGuard) linkGuard.hidden = true;
  }
  function draftSnapshot() {
    return {
      v: 1, to: S.to, from: S.from, call: S.call, mood: S.mood, msg: S.msg,
      song: S.song, theme: S.theme, birth: S.birth, tag: S.tag,
      photoStyle: S.photoStyle,
      photo: (S.photo && S.photo.length <= MAX_PHOTO_DATAURL + 600) ? S.photo : '',
      savedAt: Date.now()
    };
  }
  // 초안은 주소가 아니라 이 브라우저 세션에만 잠시 둔다 (탭을 닫으면 지워짐)
  function saveDraft() {
    try { store.sessSet(DRAFT_KEY, JSON.stringify(draftSnapshot())); } catch (e) {}
  }
  function readDraft() {
    try {
      const raw = store.sess(DRAFT_KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      return (d && typeof d === 'object') ? d : null;
    } catch (e) { return null; }
  }
  function applyDraft(d) {
    if (!d) return false;
    S.to = cleanNameChars(clean(d.to)).slice(0, 12);
    S.from = cleanNameChars(clean(d.from)).slice(0, 12);
    S.call = cleanNameChars(clean(d.call)).trim().slice(0, 16);
    S.mood = MOOD_IDS.indexOf(d.mood) !== -1 ? d.mood : '';
    S.msg = cleanMsg(d.msg || '');
    if (d.song && SONGS[d.song]) S.song = freeSongFor(d.song);
    if (THEME_IDS.indexOf(d.theme) !== -1) S.theme = d.theme;
    S.birth = normalizeBirth(d.birth);
    S.tag = PARTY_TAGS.indexOf(d.tag) !== -1 ? d.tag : '';
    S.photoStyle = PHOTO_STYLES.indexOf(d.photoStyle) !== -1 ? d.photoStyle : 'polaroid';
    S.photo = (typeof d.photo === 'string' && /^data:image\/(webp|jpeg|jpg|png);base64,/.test(d.photo) && d.photo.length <= MAX_PHOTO_DATAURL + 600) ? d.photo : '';
    return true;
  }
  function restoreDraftOnce() {
    if (draftHydrated) return false;
    draftHydrated = true;
    const d = readDraft();
    return d ? applyDraft(d) : false;
  }
  function clearDraft() {
    try { sessionStorage.removeItem(DRAFT_KEY); } catch (e) {}
    draftHydrated = true;
  }

  /* 답장 링크: 주소에는 무작위 코드만(?reply=xxxxxxxxxx) 담고 발신인 이름은 세션 저장소에만 둔다 */
  function storeReplyName(from) {
    const code = newPreviewId();
    const raw = JSON.stringify({ v: 1, from: clean(from).trim().slice(0, 12), t: Date.now() });
    replyMem[code] = raw;
    store.sessSet(REPLY_PREFIX + code, raw);
    try {
      let ids = JSON.parse(store.sess(REPLY_INDEX) || '[]');
      if (!Array.isArray(ids)) ids = [];
      ids = ids.filter(function (x) { return typeof x === 'string' && x !== code; });
      ids.push(code);
      while (ids.length > 5) {
        const old = ids.shift();
        delete replyMem[old];
        try { sessionStorage.removeItem(REPLY_PREFIX + old); } catch (e) {}
      }
      store.sessSet(REPLY_INDEX, JSON.stringify(ids));
    } catch (e) {}
    return code;
  }
  function readReplyName(code) {
    if (!REPLY_ID_RE.test(String(code || ''))) return '';
    const raw = replyMem[code] || store.sess(REPLY_PREFIX + code);
    if (!raw) return '';
    try {
      const d = JSON.parse(raw);
      return (d && d.from) ? clean(d.from).trim().slice(0, 12) : '';
    } catch (e) { return ''; }
  }
  function replyHref(payload, refQ) {
    const from = String((payload && payload.from) || '').trim().slice(0, 12);
    if (!from) return './?song=' + encodeURIComponent(payload.song) + refQ + '#create';
    if (R && R.replyCode && R.replyFrom === from) {
      return './?reply=' + R.replyCode + '&song=' + encodeURIComponent(payload.song) + refQ + '#create';
    }
    const code = storeReplyName(from);
    if (R) { R.replyCode = code; R.replyFrom = from; }
    return './?reply=' + code + '&song=' + encodeURIComponent(payload.song) + refQ + '#create';
  }

  /* 1분 간편 모드(기본) ↔ 상세 옵션 — 고른 방식은 이 세션에 기억한다 */
  function readCreateUiMode() {
    try { return store.sess(CREATE_UI_KEY) === 'detail' ? 'detail' : 'simple'; } catch (e) { return 'simple'; }
  }
  function setCreateUiMode(mode, opts) {
    opts = opts || {};
    createUiMode = mode === 'detail' ? 'detail' : 'simple';
    store.sessSet(CREATE_UI_KEY, createUiMode);
    try { document.body.dataset.createUi = createUiMode; } catch (e) {}
    const detail = $('detail-options');
    if (detail) detail.hidden = createUiMode !== 'detail';
    const bs = $('btn-ui-simple'), bd = $('btn-ui-detail'), openBtn = $('btn-open-detail');
    if (bs) { bs.classList.toggle('is-on', createUiMode === 'simple'); bs.setAttribute('aria-pressed', createUiMode === 'simple' ? 'true' : 'false'); }
    if (bd) { bd.classList.toggle('is-on', createUiMode === 'detail'); bd.setAttribute('aria-pressed', createUiMode === 'detail' ? 'true' : 'false'); }
    if (openBtn) openBtn.hidden = createUiMode === 'detail';
    if (createUiMode === 'detail' && opts.scroll) {
      try { detail.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    }
  }

  /* ══════════════════════════════════════════════════════════════════
     샘플 미리듣기 플레이어 (랜딩 · 로그인·결제 없이 샘플 바로 듣기) — v0.4.0 B안 · v0.8.0 헬륨가스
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
        // 카드 미리듣기(Engine)·분위기 미리듣기(MoodPlayer)가 재생 중이면 멈춘다 — 소리 겹침 방지
        try { MoodPlayer.stop(); } catch (e) {}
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

  /* ══════════════════════════════════════════════════════════════════
     v1.1.0: 유료 맞춤곡 분위기 미리듣기 플레이어 (카페 어쿠스틱 · 밝은 K-팝 밴드 · 잔잔한 피아노)
     샘플 탭 플레이어와 별도 <audio id="mood-player"> 하나로 재생하고, 한 번에 한 곡만 들린다.
     ══════════════════════════════════════════════════════════════════ */
  const MoodPlayer = (function () {
    const audio = $('mood-player');
    let cur = '';
    let state = 'idle'; // idle | playing | paused | ended
    function setIcons() {
      $$('[data-mood-play]').forEach(function (b) {
        const playing = b.dataset.moodPlay === cur && state === 'playing';
        b.textContent = playing ? '⏸' : '▶';
        b.classList.toggle('is-playing', playing);
      });
      $$('.mood-row').forEach(function (row) { row.classList.toggle('is-playing', row.dataset.mood === cur && state === 'playing'); });
    }
    function stop() {
      if (!cur) return;
      try { audio.pause(); } catch (e) {}
      cur = ''; state = 'idle';
      setIcons();
    }
    function toggle(id) {
      if (!audio || !MOODS[id]) return;
      if (cur !== id) {
        try { SamplePlayer.stop(); } catch (e) {}
        try {
          if (previewState === 'playing' || previewState === 'paused') { previewState = 'idle'; Engine.stop(); renderPreviewControls(); }
        } catch (e) {}
        cur = id; state = 'playing';
        audio.src = MOODS[id].src;
        audio.dataset.mood = id;
        try { audio.currentTime = 0; } catch (e) {}
        setIcons();
        const p = audio.play();
        if (p && p.then) p.catch(function () {
          state = 'idle'; setIcons();
          showToast('분위기 샘플을 재생할 수 없어요. 다시 눌러 주세요');
        });
        return;
      }
      if (state === 'playing') {
        audio.pause(); state = 'paused'; setIcons();
      } else {
        if (state === 'ended') { try { audio.currentTime = 0; } catch (e) {} }
        state = 'playing'; setIcons();
        const p = audio.play();
        if (p && p.then) p.catch(function () { state = 'paused'; setIcons(); });
      }
    }
    if (audio) {
      audio.addEventListener('ended', function () { state = 'ended'; setIcons(); });
      audio.addEventListener('pause', function () { if (cur && state === 'playing' && audio.paused) { state = 'paused'; setIcons(); } });
      audio.addEventListener('error', function () {
        if (!cur) return;
        state = 'idle'; setIcons();
        showToast('분위기 샘플을 불러오지 못했어요. 잠시 후 다시 시도해 주세요');
      });
    }
    setIcons();
    return { toggle: toggle, stop: stop };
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
  const btnShareOther = $('btn-share-other');
  const btnPrimary = $('btn-primary');
  const modalUpgrade = $('modal-upgrade'), upModalPersonal = $('up-modal-personal');
  const modalLegal = $('modal-legal'), legalTabs = $('legal-tabs'), legalTitle = $('legal-title');
  const modalTitle = $('up-modal-title'), payTierTabs = $('pay-tier-tabs'), payTierSummary = $('pay-tier-summary'),
    payTierNote = $('pay-tier-note'), payEyebrow = $('pay-eyebrow'),
    payAddonBox = $('pay-addon-box'), chkExtraYear = $('chk-extra-year'), payAddonDesc = $('pay-addon-desc'),
    payTotalAmount = $('pay-total-amount'), payTotalDetail = $('pay-total-detail'),
    payDelivery = $('pay-delivery'), btnSmartstore = $('btn-smartstore'), payStoreHint = $('pay-store-hint'),
    btnDemoModal = $('btn-demo-modal'), payFine = $('pay-fine'), tiersHint = $('tiers-hint'),
    tierPickList = $('tier-pick-list'), btnDemoCard = $('btn-demo-card'), sampleList = $('sample-list'),
    payAddonTitle = $('pay-addon-title'), payAddonPrice = $('pay-addon-price'),
    btnOrderMemo = $('btn-order-memo'), payOrderPreview = $('pay-order-preview'),
    inPayEmail = $('in-pay-email'), hintPayEmail = $('hint-pay-email'),
    chkPayConsent = $('chk-pay-consent'),
    mainTabsEl = $('main-tabs');
  // v1.1.2: 헤더·배너가 안내하는 시작 가격(라이트 2,900원~)과 결제 모달 첫 선택을 맞춘다.
  //   티어를 직접 고른 버튼(tier-pick)은 그 티어로 열고, 스탠다드는 ⭐추천 탭으로 남긴다.
  const DEFAULT_PAY_TIER = 'light';
  let selTier = DEFAULT_PAY_TIER;
  // v1.1.3: 수동 결제 동선 — 고정 바에서 ① 복사 → ② 결제 → ③ 톡톡 붙여넣기 3단계를 번호로 보여 준다
  const ORDER_MEMO_LABEL = '① 📋 주문 메모 복사';
  const PAY_STEPS_DEFAULT = '1. 주문 정보 확인 → 2. 같은 옵션으로 결제 → 3. 톡톡으로 주문 메모 보내기';
  const PAY_STEPS_COPIED = '1. 주문 정보 확인 ✓ → 2. 같은 옵션으로 결제 → 3. 톡톡으로 주문 메모 보내기';
  const ORDER_NEED_SHORT = '짧은 링크를 만들지 못해 결제를 잠시 멈췄어요. 잠시 뒤 다시 눌러 주세요 — 짧은 링크가 있어야 AI 맞춤곡을 카드에 붙일 수 있어요.';
  function renderStickySteps() {
    const el = $('pay-sticky-steps');
    if (el) el.textContent = memoCopied ? PAY_STEPS_COPIED : PAY_STEPS_DEFAULT;
  }
  // v1.1.3: 짧은 링크(?c=8자)가 있어야 AI 맞춤곡(song_url)을 카드에 붙일 수 있다 — 없으면 결제를 멈추고 다시 시도한다(P2-11)
  function hasShortLink() { return !!(S.short && /^[A-Za-z0-9]{8}$/.test(S.short.id || '')); }
  async function waitShortLink() {
    if (S.shortPending) {
      try { await Promise.race([S.shortPending.catch(function () {}), new Promise(function (r) { setTimeout(r, 4000); })]); } catch (e) {}
    }
    return hasShortLink();
  }
  // v0.9.1: 유료 주문은 생일(월·일) 필수 — 24시간 전달 약속 판단·받는 화면 생일 배지용
  const BIRTH_HINT = '생일의 월·일을 넣으면 카드에 “🎂 5월 15일 태어난 날 ✨” 배지가 붙어요. 유료 맞춤곡 주문에는 꼭 필요해요. 연도는 받지 않아요.';
  const ORDER_NEED_BIRTH = '유료 주문에는 받는 분 생일(월·일)이 필요해요. 생일을 골라 주세요!';
  function needBirthForOrder() {
    if (S.birth) return false;
    closeModal();
    if (activeTab !== 'create') setTab('create', { push: true });
    // v1.1.9: 간편 모드에서 결제를 시도하면 상세 옵션(생일)을 펼쳐 준다
    if (createUiMode !== 'detail') setCreateUiMode('detail', { silent: true });
    showToast(ORDER_NEED_BIRTH, 3600);
    if (hintBirth) { hintBirth.textContent = '🎂 ' + ORDER_NEED_BIRTH; hintBirth.classList.remove('is-good'); hintBirth.classList.add('is-error'); }
    setTimeout(function () {
      try {
        const el = inBirthMonth.value ? inBirthDay : inBirthMonth;
        el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
        el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.focus();
      } catch (e) {}
    }, 80);
    return true;
  }
  const ORDER_MEMO_NEED_CARD = '받는 사람 이름을 먼저 적어 주세요. 이름을 적고 주문 메모를 복사하면 카드 링크가 자동으로 만들어져요!';
  const ORDER_NEED_NAME = '받는 분 이름을 먼저 적어 주세요. 이름을 적으면 카드와 주문 메모를 만들어 드려요!';
  // v1.1.2: 결제 전 게이트 — 이름이 없으면 모달을 닫고 만들기 탭 이름칸으로 안내한다
  function needNameForOrder() {
    if (S.to.trim()) return false;
    closeModal();
    if (activeTab !== 'create') setTab('create', { push: true });
    showToast(ORDER_NEED_NAME, 3600);
    setTimeout(function () {
      try {
        inTo.classList.remove('shake'); void inTo.offsetWidth; inTo.classList.add('shake');
        inTo.scrollIntoView({ behavior: 'smooth', block: 'center' }); inTo.focus();
      } catch (e) {}
    }, 80);
    return true;
  }
  // v1.1.3: 「배송메모 50자」 문구 혼동 정리 — 배송메모에는 받을 이메일만, 주문 메모는 톡톡에 그대로
  const ORDER_MEMO_COPIED = '📋 주문 메모를 복사했어요! 결제 후 네이버 톡톡에 그대로 붙여 넣어 주세요 (배송메모에는 받을 이메일만 적어요)';
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const PAY_EMAIL_HINT = '이메일을 적으면 이메일로, 비워 두면 네이버 톡톡으로 완성 카드를 보내 드려요.';
  let orderMemoTimer = 0;
  let memoCopied = false; // v0.9.0: 이번에 연 결제 창에서 주문 메모를 복사했는지

  /* ══════════════════════════════════════════════════════════════════
     v0.8.1 · 첫 화면 3단 탭 (🎧 샘플 듣기 | ✨ 무료·유료 차이 | 🎁 카드 만들기)
     탭 전환은 한 번에 한 섹션만 보여 주고, URL 해시(#compare · #create)로
     상태를 남긴다. 기본 탭(hear)은 해시 없이 깔끔한 주소를 유지한다.
     기존 #terms · #privacy · #refund 약관 해시와는 서로 겹치지 않는다.
     ══════════════════════════════════════════════════════════════════ */
  const TAB_IDS = ['hear', 'compare', 'create'];
  const DEFAULT_TAB = 'hear';
  let activeTab = '';
  function tabFromHash() {
    const h = String(location.hash || '').replace(/^#/, '').toLowerCase();
    return TAB_IDS.indexOf(h) !== -1 ? h : '';
  }
  function tabHash(key) { return key === DEFAULT_TAB ? '' : '#' + key; }
  function setTab(key, opts) {
    opts = opts || {};
    if (TAB_IDS.indexOf(key) === -1) key = DEFAULT_TAB;
    const changed = activeTab !== key;
    activeTab = key;
    if (mainTabsEl) {
      $$('.main-tab', mainTabsEl).forEach(function (b) {
        const on = b.dataset.tab === key;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.setAttribute('tabindex', on ? '0' : '-1');
      });
    }
    $$('[data-tab-panel]').forEach(function (p) { p.hidden = p.dataset.tabPanel !== key; });
    document.body.dataset.tab = key;
    if (changed) {
      if (key !== 'hear') { try { SamplePlayer.stop(); } catch (e) {} }
      if (key !== 'create') {
        try {
          if (previewState === 'playing' || previewState === 'paused') { previewState = 'idle'; Engine.stop(); renderPreviewControls(); }
        } catch (e) {}
      }
    }
    if (opts.push) {
      try { history.pushState({ tab: key }, '', location.pathname + location.search + tabHash(key)); } catch (e) {}
    } else if (opts.hash) {
      try { history.replaceState(history.state, '', location.pathname + location.search + tabHash(key)); } catch (e) {}
    }
    if (changed && !opts.keepScroll) {
      try { window.scrollTo(0, 0); } catch (e) {}
    }
  }

  /* ── 주문 메모 (v0.8.2) — 스마트스토어 결제와 주문 내용을 잇는 한 덩어리 텍스트 ──
     v0.8.2: tmp-… 임시 ID를 없앴다. 실제 카드(S.cardId)를 만든 뒤에만 복사하고,
     보내는분·생일(월·일)·전달 안내(이메일/네이버 톡톡)를 간결하게 담는다. */
  function orderCardId() { return S.cardId || ''; }
  function shortUrl() { return (S.short && S.short.id) ? (location.origin + location.pathname + '?c=' + S.short.id) : ''; }
  function orderCardRef() {
    const u = shortUrl();
    if (u) return u;
    return orderCardId() ? ('카드ID ' + orderCardId() + ' (짧은 링크 없음)') : '(미생성)';
  }
  function readOrderEmail() {
    return String((inPayEmail && inPayEmail.value) || '').trim().slice(0, 120);
  }
  function currentOrderSummary() {
    const t = TIERS[selTier] || TIERS.standard;
    const isPremium = t.id === 'premium';
    const extra = (!isPremium && chkExtraYear && chkExtraYear.checked) ? EXTRA_YEAR_PRICE : 0;
    const song = SONGS[S.song] || SONGS[DEFAULT_SONG];
    const keep = isPremium ? '영구 (프리미엄 기본)'
      : (extra ? '1년 (연장 신청 +' + fmtNum(EXTRA_YEAR_PRICE) + '원)' : '90일 (1년 연장 미신청)');
    const msg = S.msg.trim()
      ? S.msg.trim().split('\n').map(function (x) { return x.trim(); }).filter(Boolean).join(' / ')
      : '(미입력)';
    const birth = fmtBirthLabel(S.birth) || '(미입력)';
    const email = readOrderEmail();
    const channel = email ? ('이메일 (' + email + ')') : '네이버 톡톡';
    // v1.1.0: 주문코드(SB-MMDD-XXXX) — 카드마다 하나. 주문 메모·orders 접수·진행 확인이 같은 코드를 쓴다
    const orderCode = ensureOrderCode(S.cardId);
    const call = spokenTo();
    const mood = (S.mood && MOODS[S.mood]) ? MOODS[S.mood].name : '';
    const lines = [];
    lines.push('카드: ' + orderCardRef());
    if (orderCode) lines.push('주문코드: ' + orderCode);
    lines.push('[생일부르밍 주문]');
    lines.push('티어: ' + t.name + ' · ' + fmtNum(t.price + extra) + '원');
    lines.push('보관: ' + keep);
    lines.push('받는분: ' + (S.to.trim() || '(미입력)') + (call && S.to.trim() ? ' · 호칭: ' + call : '') + ' · 생일: ' + birth);
    lines.push('보내는분: ' + (S.from.trim() || '(미입력)'));
    if (mood) lines.push('분위기: ' + mood);
    lines.push('사연: ' + msg);
    // v1.1.3: 무료 카드 곡과 유료 AI 맞춤곡을 운영자가 혼동하지 않게 라벨을 가른다
    lines.push('카드 기본곡: ' + song.rel + ' · ' + song.name);
    lines.push('맞춤곡 제작: AI');
    lines.push('전달 안내: ' + channel);
    const ref = readRef();
    if (ref) lines.push('유입: ' + ref);
    return { text: lines.join('\n'), tier: t, extra: extra, total: t.price + extra, song: song, keep: keep, birth: birth, channel: channel, orderCode: orderCode };
  }
  function buildOrderMemo() { return currentOrderSummary().text; }
  function renderOrderPreview() {
    if (!payOrderPreview) return;
    const o = currentOrderSummary();
    const bits = [];
    const started = orderStarted(S.cardId ? readOrderInfo(S.cardId) : null);
    if (o.orderCode && started) bits.push('주문코드 ' + o.orderCode);
    else bits.push('주문번호는 메모 복사 뒤 표시');
    bits.push(o.tier.name + ' ' + fmtNum(o.total) + '원', '받는분 ' + (S.to.trim() || '미입력'), o.song.rel);
    if (S.mood && MOODS[S.mood]) bits.push('분위기 ' + MOODS[S.mood].name);
    if (S.msg.trim()) bits.push('사연 ' + S.msg.trim().split('\n').filter(function (x) { return x.trim(); }).length + '줄');
    if (shortUrl()) bits.push('카드 ' + shortUrl().replace(/^https?:\/\//, ''));
    else if (S.cardId) bits.push('카드ID ' + S.cardId);
    else bits.push('카드 링크는 메모 복사 때 자동으로 만들어요');
    payOrderPreview.textContent = '📋 ' + bits.join(' · ');
    renderOrderTracker();
    renderStickySteps();
  }

  /* ── v1.1.0: 주문 접수(orders) · 진행 상태 미니 트래커 ── */
  function orderIntakeSig(o) {
    return JSON.stringify([o.tier.id, o.total, S.song, S.mood || '', S.call || '', S.to.trim(), S.from.trim(), S.birth, S.msg.trim(), o.channel, readRef(), S.short ? S.short.id : '']);
  }
  async function syncOrderIntake(o) {
    if (!o || !o.orderCode || !S.cardId) return null;
    const cardId = S.cardId;
    const prev = readOrderInfo(cardId) || { code: o.orderCode, cardId: cardId };
    const sig = orderIntakeSig(o);
    if (prev.synced && prev.sig === sig) return prev;
    const body = {
      code: o.orderCode, cardId: cardId, tier: o.tier.id, extraYear: o.tier.id !== 'premium' && !!o.extra,
      amount: o.total, song: S.song, mood: S.mood || '', to: S.to.trim(), call: spokenTo(), from: S.from.trim(),
      birth: S.birth || '', msg: S.msg.trim(), channel: readOrderEmail() ? 'email' : 'talktalk',
      email: readOrderEmail(), keep: o.keep, ref: readRef(),
      shortId: S.short && /^[A-Za-z0-9]{8}$/.test(S.short.id) ? S.short.id : '' // v1.1.1: 맞춤곡을 붙일 ?c= 카드
    };
    try {
      const r = await fetchTimeout(ORDER_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 6000);
      if (r.status === 409) {
        // v1.1.1: 결제 확인·제작이 시작된 주문은 서버가 덮어쓰지 않는다 → 접수된 상태로 두고 진행 단계만 보여 준다
        const jl = await r.json().catch(() => ({}));
        if (jl && jl.error === 'locked') {
          const lockedInfo = Object.assign({}, prev, { code: o.orderCode, cardId: cardId, ordered: true, synced: true, tried: true, locked: true, status: jl.status || prev.status || 'paid', progress: jl.progress || prev.progress || 'received', syncedAt: Date.now() });
          store.set(orderCodeKey(cardId), lockedInfo);
          renderOrderTracker();
          showToast('이미 결제 확인된 주문이에요. 내용을 바꾸려면 네이버 톡톡으로 알려 주세요', 3200);
          return lockedInfo;
        }
        throw new Error('http 409');
      }
      if (!r.ok) throw new Error('http ' + r.status);
      const j = await r.json();
      if (!j || !j.ok) throw new Error('not ok');
      const merged = Object.assign({}, prev, { code: o.orderCode, cardId: cardId, ordered: true, sig: sig, synced: true, tried: true, status: j.status || 'pending', progress: j.progress || 'received', syncedAt: Date.now() });
      store.set(orderCodeKey(cardId), merged);
      renderOrderTracker();
      return merged;
    } catch (e) {
      const merged = Object.assign({}, prev, { code: o.orderCode, cardId: cardId, ordered: true, sig: sig, synced: false, tried: true, syncedTriedAt: Date.now() });
      store.set(orderCodeKey(cardId), merged);
      renderOrderTracker();
      return merged;
    }
  }
  // v1.1.4: 메모 복사로 주문이 시작되면 모달 맨 위의 주문번호·트래커가 바로 보이게 올린다
  function scrollOrderTrackerIntoView() {
    try {
      const sheet = modalUpgrade && modalUpgrade.querySelector('.modal-sheet');
      if (sheet) sheet.scrollTop = 0;
    } catch (e) {}
  }
  function renderOrderTracker() {
    const box = $('order-track');
    if (!box) return;
    const info = S.cardId ? readOrderInfo(S.cardId) : null;
    // v1.1.4: 주문번호가 생겼다는 이유만으로 결제 전에 「접수」 트래커를 보여 주지 않는다 — 메모 복사·주문 접수 뒤에만
    if (!orderStarted(info)) { box.hidden = true; return; }
    box.hidden = false;
    const codeEl = $('order-track-code');
    if (codeEl) codeEl.textContent = info.code;
    const prog = ORDER_STEPS.indexOf(info.progress) !== -1 ? info.progress : 'received';
    const cur = ORDER_STEPS.indexOf(prog);
    $$('#order-track-steps li').forEach(function (li, i) {
      li.classList.toggle('is-done', i < cur);
      li.classList.toggle('is-cur', i === cur);
      if (i === cur) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    const msg = $('order-track-msg');
    if (msg) {
      if (info.synced) {
        msg.textContent = prog === 'delivered' ? '🎉 전달 완료! 받는 분께 선물 링크를 보내 드렸어요.'
          : (info.status === 'paid' ? '결제 확인 완료 · 지금은 ‘' + ORDER_STEP_NAMES[prog] + '’ 단계예요.'
            : '지금은 ‘' + ORDER_STEP_NAMES[prog] + '’ 단계예요. 결제 확인 뒤 이 순서로 제작해요.');
      } else if (info.tried) {
        msg.textContent = '주문코드가 메모에 들어 있어요. 온라인 접수는 결제 후 네이버 톡톡에서 확인해 드려요.';
      } else {
        msg.textContent = '주문 메모를 복사하면 이 주문번호로 제작·전달 진행을 확인할 수 있어요.';
      }
    }
  }
  async function checkOrderProgress() {
    const info = S.cardId ? readOrderInfo(S.cardId) : null;
    const btn = $('btn-order-track');
    if (!info || !S.cardId || !orderStarted(info)) return;
    if (btn) { btn.disabled = true; btn.textContent = '확인 중…'; }
    try {
      const r = await fetchTimeout(ORDER_API + '?code=' + encodeURIComponent(info.code) + '&card=' + encodeURIComponent(S.cardId), {}, 6000);
      if (r.status === 404) {
        showToast('아직 접수 정보를 찾지 못했어요. 결제 직후라면 잠시 뒤 다시 확인해 주세요', 3000);
      } else if (!r.ok) { throw new Error('http ' + r.status); }
      else {
        const j = await r.json();
        if (!j || !j.ok) throw new Error('bad');
        const merged = Object.assign({}, info, { status: j.status || info.status, progress: j.progress || 'received', synced: true });
        store.set(orderCodeKey(S.cardId), merged);
        renderOrderTracker();
        showToast('📦 주문 진행: ' + (ORDER_STEP_NAMES[merged.progress] || '접수') + ' 단계예요', 2600);
      }
    } catch (e) {
      showToast('진행 상태를 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요', 2600);
    }
    if (btn) { btn.disabled = false; btn.textContent = '진행 확인'; }
  }

  function contentKey() {
    return JSON.stringify([S.to.trim(), S.call.trim(), S.from.trim(), S.msg.trim(), S.song, S.theme, S.birth, S.tag, S.photoStyle, S.photo]);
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
    updateSongOptionUi();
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
    renderCallUi();
    renderMoodUi();
    renderPreviewCard();
    renderEditUi();
    updatePrimary();
  }

  /* v1.1.0: 「어떻게 불러드릴까요?」 호칭 선택지 — 이름에서 자동으로 뽑고 직접 입력도 된다 */
  function renderCallUi() {
    const box = $('call-chips'), wrap = $('call-custom-wrap'), inCall = $('in-call'), hint = $('hint-call');
    if (!box) return;
    const name = S.to.trim();
    const cands = callCandidates(name);
    const cur = spokenTo();
    box.innerHTML = '';
    cands.forEach(function (c) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'call-chip' + (cur === c ? ' is-on' : '');
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', cur === c ? 'true' : 'false');
      b.dataset.call = c;
      b.textContent = c;
      box.appendChild(b);
    });
    const isCustom = !!(cur && cands.indexOf(cur) === -1);
    const cb = document.createElement('button');
    cb.type = 'button';
    cb.className = 'call-chip call-chip-edit' + (isCustom ? ' is-on' : '');
    cb.dataset.callCustom = '1';
    cb.setAttribute('aria-pressed', isCustom ? 'true' : 'false');
    cb.textContent = '✏️ 직접 입력';
    box.appendChild(cb);
    box.hidden = !name;
    if (inCall) inCall.value = isCustom ? cur : '';
    if (wrap && (!name || !isCustom)) { if (document.activeElement !== inCall) wrap.hidden = true; }
    if (hint) {
      hint.textContent = name
        ? '‘' + cur + '’으로 부를게요. 카드 제목과 가사에 이 호칭이 들어가요.'
        : '받는 사람 이름을 적으면 호칭을 골라 드려요. (예: 서준아 · 서준이 · 준아 · 서준님)';
    }
  }

  /* v1.1.0: 유료 AI 맞춤곡 분위기 선택 UI */
  function renderMoodUi() {
    const list = $('mood-list');
    if (!list) return;
    $$('.mood-row', list).forEach(function (row) {
      const on = row.dataset.mood === S.mood;
      row.classList.toggle('is-on', on);
      const b = row.querySelector('.mood-opt');
      if (b) { b.classList.toggle('is-on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); }
    });
    const hint = $('mood-hint');
    if (hint) hint.textContent = S.mood && MOODS[S.mood]
      ? '🎚️ ‘' + MOODS[S.mood].name + '’ 분위기로 주문해요. 무료 카드에는 쓰이지 않아요. 다시 누르면 해제돼요.'
      : '유료 AI 맞춤곡 주문에만 반영돼요. 무료 카드에는 쓰이지 않아요. 고르지 않으면 기본 분위기로 만들어 드려요.';
  }

  function renderPreviewCard() {
    previewCard.dataset.theme = S.theme;
    const name = S.to.trim();
    const call = spokenTo();
    gcTo.textContent = name || '받는 사람';
    gcTitle.textContent = name ? V.greetingPreview(call) : '생일 축하해!';
    gcMsg.textContent = S.msg.trim() || '사연이 여기에 담겨요';
    gcMsg.classList.toggle('is-empty', !S.msg.trim());
    gcFrom.textContent = S.from.trim() ? ('— ' + S.from.trim() + josaIga(S.from.trim())) : '— 보내는 사람';
    gcNote.textContent = '🎵 ' + SONGS[S.song].name + (S.mood && MOODS[S.mood] ? ' · ' + MOODS[S.mood].name + ' (유료 주문 반영)' : '');
    // v0.4.1: 무료 샘플 곡 가사에는 입력한 이름이 들어가지 않으므로 '불러드려요'라고 쓰지 않는다
    // v1.1.5: 발음 가드레일 — 이모지를 뺐거나, 자음만 있거나, 영어·숫자 이름이면 안내를 바꾼다
    const adv = nameAdvice(name);
    const stripped = S.nameStripped && Date.now() - S.nameStripped < 6000;
    hintTo.classList.toggle('is-warn', !!(adv || stripped));
    hintTo.textContent = stripped
      ? '✂️ 이모지·특수문자는 노래로 부를 수 없어 이름에서 뺐어요.'
      : adv === 'jamo'
        ? '⚠️ 자음·모음만 있으면 노래로 부를 수 없어요. 완성된 글자로 적어 주세요 (예: ㅈㅁ → 지민).'
        : adv === 'latin'
          ? '🔤 영어·숫자 이름은 AI가 영어식으로 읽을 수 있어요. 맞춤곡은 주문 메모에 한글 발음도 적어 주세요 (예: Jenny → 제니).'
          : name
            ? '카드에는 “' + call + '”' + josaIga(call) + ' 크게 들어가요. 가사 속 이름까지 부르는 노래는 유료 맞춤곡이에요.'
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
      hintBirth.classList.remove('is-error');
    } else {
      hintBirth.textContent = (inBirthMonth.value && !inBirthDay.value)
        ? '생일 ‘일’도 골라주세요.'
        : BIRTH_HINT;
      hintBirth.classList.remove('is-good');
      hintBirth.classList.remove('is-error');
    }
    // v1.1.9: 입력이 바뀔 때마다 세션에 초안을 남긴다 — 미리보기·뒤로가기·새로고침으로 돌아와도 그대로 복원
    saveDraft();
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
      S.photo = out.dataUrl; S.keepServerPhoto = false;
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
      editHint.textContent = '선물 링크를 만든 뒤에도 카드의 이름·사연·테마를 2번까지 고칠 수 있어요. (노래 가사 수정과는 달라요)'; // v1.1.4: ‘가사 무료 수정 2회’와 용어 분리
    } else if (S.remaining > 0) {
      editHint.textContent = '지금 ' + S.remaining + '회 더 고칠 수 있어요. 내용을 바꾸고 ‘수정 반영’을 누르면 1회 차감돼요.';
    } else {
      editHint.textContent = '수정 횟수를 다 썼어요. 카톡·링크로 공유하면 +1회가 충전돼요!';
    }
    rewardBox.classList.toggle('is-done', !!S.shared);
    btnShareMini.textContent = S.shared ? '공유 완료 ✓' : '공유하고 +1 받기';
    // v1.1.0: 공유하면 수정 +1회 혜택을 선물 링크 패널에도 한 줄로 보이게
    const srHint = $('share-reward-hint');
    if (srHint) {
      srHint.textContent = S.shared
        ? '🎉 공유 보상 +1회를 받았어요 · 지금 카드 수정 ' + S.remaining + '회 남음'
        : '💌 이 카드를 카톡·링크로 공유하면 카드 수정 +1회가 충전돼요 (지금 ' + S.remaining + '회 남음)';
    }
  }

  function updatePrimary() {
    if (!S.created) {
      btnPrimary.textContent = '🎁 무료 카드 만들기 (선물 링크)';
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
    const who = (SONGS[S.song] && SONGS[S.song].free) ? '무료 생일 노래 ♪' : '샘플 곡 ♪'; // v0.9.0: 무료 미리듣기는 받는 사람 이름을 부르지 않으므로 사실대로 표기
    if (playing) previewStatus.textContent = '미리듣기 중 · ' + who;
    else if (previewState === 'paused') previewStatus.textContent = '일시정지됨 — 다시 누르면 이어서 재생돼요';
    else if (previewState === 'ended') previewStatus.textContent = '노래가 끝났어요. 다시 들으려면 눌러주세요';
    else previewStatus.textContent = '누르면 고른 노래가 처음부터 끝까지 자연스럽게 흘러요';
    $$('[data-song-play]', songList).forEach((b) => {
      const on = playing && b.dataset.songPlay === S.song;
      b.textContent = on ? '⏸' : '▶';
      b.classList.toggle('is-playing', on);
      const nm = SONGS[b.dataset.songPlay] ? SONGS[b.dataset.songPlay].name : '노래';
      b.setAttribute('aria-label', nm + (on ? ' 일시정지' : ' 미리듣기'));
    });
  }

  function startPreview() {
    try { SamplePlayer.stop(); } catch (e) {}
    try { MoodPlayer.stop(); } catch (e) {}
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

  // v0.9.2: 빈 이름으로 링크 만들기를 누르면 토스트와 함께 입력칸 바로 아래에도 안내를 남긴다
  function setNameError(on) {
    const err = $('err-to');
    if (err) err.hidden = !on;
    inTo.classList.toggle('is-invalid', !!on);
    if (on) inTo.setAttribute('aria-invalid', 'true'); else inTo.removeAttribute('aria-invalid');
  }
  function validateFields() {
    const to = S.to.trim();
    if (!to) {
      inTo.classList.remove('shake'); void inTo.offsetWidth; inTo.classList.add('shake');
      setNameError(true);
      inTo.focus();
      showToast('받는 사람 이름을 적어주세요');
      return false;
    }
    const bad = inputProblem(to, S.msg, S.from);
    if (bad) {
      const el = bad.field === 'to' ? inTo : inMsg;
      el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
      try { el.focus(); } catch (e) {}
      showToast(bad.text, 3200);
      return false;
    }
    return true;
  }

  /* v1.1.10: 링크 앵커는 실제 주소가 준비됐을 때만 href 를 넣고 보여 준다.
     href="#" 이나 href 없는 빈 앵커가 화면에 남지 않게 한다. */
  function setLinkAnchor(el, href) {
    if (!el) return;
    if (href && typeof href === 'string' && href !== '#') {
      el.setAttribute('href', href);
      el.hidden = false;
    } else {
      el.removeAttribute('href');
      el.hidden = true;
    }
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
      id: S.cardId, to: S.to, call: S.call, from: S.from, msg: S.msg, song: S.song, theme: S.theme,
      birth: S.birth, photo: S.photo, photoStyle: S.photoStyle, tag: S.tag, d: S.date
    });
    const base = location.origin + location.pathname;
    S.link = base + '?card=' + encodeCard(payload);
    S.lastKey = contentKey();
    S.created = true;
    saveEdits();

    linkOut.value = S.link;
    setLinkAnchor(btnOpenLink, S.link);
    if (KAKAO_SHARE_ON) { try { ensureKakaoSdk(); } catch (e) {} }
    shareLede.textContent = payload.to + dative(payload.to) + ' 보낼 선물 링크가 준비됐어요. 카톡으로 보내면 받는 사람이 한 번 탭하는 순간 노래와 케이크가 터져요.';
    sharePanel.hidden = false;
    // 링크 길이 가드 — 사진이 들어가도 무리 없도록
    if (S.link.length > MAX_LINK_LEN) {
      linkGuard.hidden = false;
      linkGuard.textContent = '📎 링크가 ' + S.link.length.toLocaleString() + '자로 조금 길어요. 카톡·브라우저에선 잘 열리지만 일부 앱에서 잘리면 사진 없이 다시 만들어 주세요.';
    } else if (S.photo) {
      linkGuard.hidden = false;
      linkGuard.textContent = '📎 사진 포함 링크 ' + S.link.length.toLocaleString() + '자 — 짧은 링크를 만드는 중이에요 (안 되면 이 긴 링크로 보내도 돼요).';
    } else {
      linkGuard.hidden = true;
    }

    renderEditUi(!first);
    updatePrimary();

    // 짧은 링크로 바꾸기 (서버 저장). 실패하면 위의 긴 링크를 그대로 둔다.
    // v0.9.0: 만드는 동안에는 복사·공유 버튼을 「링크 만드는 중…」으로 잠가 긴 링크가 먼저 나가지 않게 한다.
    const longLink = S.link;
    const prev = S.short;
    if (!prev) S.short = null; // v1.1.1: 이미 짧은 링크가 있으면 그 링크를 그대로 고친다(PATCH)
    setLinkBusy(true);
    linkGuard.hidden = false;
    linkGuard.textContent = '🔗 짧은 링크를 만드는 중이에요… 잠시만 기다려 주세요.';
    const make = prev
      ? patchShortCard(prev, payload, S.photoHQ).catch(() => createShortCard(payload, S.photoHQ)) // 만료·실패 시에만 새로 만든다
      : createShortCard(payload, S.photoHQ);
    const pending = make.then((j) => {
      if (S.link !== longLink) { if (!j.patched) deleteShortCard(j.id, j.deleteToken); return; } // 그 사이 다시 수정됨
      S.short = { id: j.id, token: j.deleteToken };
      S.link = base + '?c=' + j.id;
      linkOut.value = S.link;
      setLinkAnchor(btnOpenLink, S.link);
      linkGuard.hidden = false;
      linkGuard.textContent = '🔗 짧은 링크로 바꿨어요. 기본 보관은 90일이에요. 1년 보관 연장(+2,900원)이나 프리미엄(영구 보관)을 주문하시면, 주문 메모의 카드 링크를 보고 보관 기간을 늘려 드려요.';
      if (prev && !j.patched) {
        // 새 링크로 바뀐 경우: 주문이 접수된 카드는 옛 링크를 남겨 둔다(서버도 주문·맞춤곡이 걸린 카드는 409로 막는다)
        if (!hasServerOrder()) deleteShortCard(prev.id, prev.token);
      }
      if (j.patched) linkGuard.textContent = '🔗 같은 링크 그대로 내용만 고쳤어요. 이미 보낸 링크도 고친 내용으로 열려요.';
      saveRecentCard();
    }).catch(() => {
      if (S.link !== longLink) return;
      linkGuard.hidden = false;
      linkGuard.textContent = '📎 짧은 링크를 만들지 못했어요. 아래 긴 링크로 보내도 똑같이 열려요.';
      saveRecentCard();
    });
    S.shortPending = pending;
    // v0.9.1: 짧은 링크가 4초 넘게 걸리면 잠금을 풀고 긴 링크로 바로 보낼 수 있게 한다. 늦게라도 만들어지면 위에서 짧은 링크로 바뀐다.
    setTimeout(() => {
      if (S.shortPending !== pending || S.link !== longLink) return;
      setLinkBusy(false);
      linkGuard.hidden = false;
      linkGuard.textContent = '📎 짧은 링크가 늦어지고 있어요. 아래 긴 링크로 바로 보내도 똑같이 열려요.';
    }, 4000);
    pending.finally(() => {
      if (S.shortPending === pending) { S.shortPending = null; setLinkBusy(false); }
      renderOrderPreview();
    });

    if (!opts.silent) {
      showToast(first ? '🎁 선물 링크를 만들었어요!' : '✏️ 수정했어요! 남은 카드 수정 ' + S.remaining + '회', 2600);
      setTimeout(() => { try { sharePanel.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {} }, 60);
    }
  }

  /* v0.9.0: 짧은 링크를 만드는 동안 복사·공유 버튼 잠금 */
  function setLinkBusy(on) {
    [btnCopy, btnShare, btnShareOther, btnShareMini].forEach(function (b) {
      if (!b) return;
      if (on) {
        b.disabled = true;
        b.setAttribute('aria-busy', 'true');
        if (b === btnCopy) { if (!b.dataset.label) b.dataset.label = b.textContent; b.textContent = '링크 만드는 중…'; }
      } else {
        b.disabled = false;
        b.removeAttribute('aria-busy');
        if (b === btnCopy && b.dataset.label) { b.textContent = b.dataset.label; delete b.dataset.label; }
      }
    });
  }
  /* v0.9.0: 최근 만든 카드 — 새로고침·카톡 공유 뒤 돌아와도 링크를 다시 찾을 수 있게 이 브라우저에만 저장한다 */
  const RECENT_KEY = 'sb_recent_card';
  function saveRecentCard() {
    if (!S.created || !S.link) return;
    store.set(RECENT_KEY, {
      v: 1, cardId: S.cardId, date: S.date, link: S.link,
      short: S.short ? { id: S.short.id, token: S.short.token } : null,
      to: S.to.trim(), call: S.call, from: S.from.trim(), msg: S.msg, song: S.song, theme: S.theme,
      birth: S.birth, tag: S.tag, photoStyle: S.photoStyle, hasPhoto: !!S.photo || !!S.keepServerPhoto, savedAt: Date.now()
    });
    renderRecentCard();
  }
  function readRecentCard() {
    const r = store.get(RECENT_KEY, null);
    if (!r || typeof r !== 'object' || !r.link || typeof r.link !== 'string') return null;
    const base = location.origin + location.pathname;
    if (r.link.indexOf(base) !== 0) return null; // 다른 주소의 링크는 쓰지 않는다
    if (r.savedAt && Date.now() - r.savedAt > 90 * 86400000) return null; // 기본 보관 90일
    return r;
  }
  function renderRecentCard() {
    const box = $('recent-card'), who = $('recent-card-who');
    if (!box) return;
    const r = readRecentCard();
    if (!r) { box.hidden = true; return; }
    if (who) who.textContent = (r.to || '받는 사람') + dative(r.to || '') + ' 보낸 카드' + (r.from ? ' · from. ' + r.from : '');
    const open = $('btn-recent-open');
    if (open) open.href = r.link;
    box.hidden = false;
  }
  /* v1.1.10: 최근 만든 카드 기록을 이 브라우저에서 지운다 (카드 자체·서버 저장은 그대로) */
  function clearRecentCard() {
    try { localStorage.removeItem(RECENT_KEY); } catch (e) {}
    renderRecentCard();
  }
  // 새로고침 직후 빈 폼이면 최근 카드 내용을 다시 채운다 (사진은 링크 길이 때문에 복원하지 않는다)
  function restoreRecentDraft() {
    const r = readRecentCard();
    if (!r || S.to.trim() || S.created) return false;
    S.to = clean(r.to).slice(0, 12); S.from = clean(r.from).slice(0, 12);
    S.call = clean(r.call || '').trim().slice(0, 16);
    S.msg = cleanMsg(r.msg || '');
    if (SONGS[r.song] && SONGS[r.song].sample) S.song = freeSongFor(r.song);
    if (THEME_IDS.indexOf(r.theme) !== -1) S.theme = r.theme;
    S.birth = normalizeBirth(r.birth); S.tag = PARTY_TAGS.indexOf(r.tag) !== -1 ? r.tag : '';
    const shortOk = r.short && /^[A-Za-z0-9]{8}$/.test(r.short.id);
    if (r.cardId && (!r.hasPhoto || shortOk)) {
      // 사진 없는 카드는 링크·카드ID까지 그대로 이어 쓴다 → 주문 메모에 같은 카드 링크가 들어간다
      // v1.1.1: 사진 카드도 짧은 링크가 있으면 이어 쓴다(사진은 서버에 그대로 두고, 수정해도 지우지 않음) → 주문 트래커가 사라지지 않는다
      S.keepServerPhoto = !!r.hasPhoto;
      if (r.hasPhoto) S.photoStyle = PHOTO_STYLES.indexOf(r.photoStyle) !== -1 ? r.photoStyle : 'polaroid';
      S.cardId = r.cardId; S.date = r.date || todayYMD(); S.link = r.link;
      S.short = r.short && /^[A-Za-z0-9]{8}$/.test(r.short.id) ? { id: r.short.id, token: r.short.token } : null;
      S.created = true; S.lastKey = contentKey();
      loadEdits();
      linkOut.value = S.link; setLinkAnchor(btnOpenLink, S.link);
      shareLede.textContent = S.to + dative(S.to) + ' 보낼 선물 링크예요. (최근 만든 카드를 다시 불러왔어요)';
      sharePanel.hidden = false;
      linkGuard.hidden = true;
      renderEditUi(false);
    }
    return true;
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
    showToast(toastMsg || '🎉 공유 완료! 카드 수정 +1회가 충전됐어요', 2800);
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
  /* v0.9.4: 카카오톡 공유(카카오 JS SDK) — 메시지 카드 제목에 받는 사람 이름이 들어간다.
     JavaScript 키는 웹페이지에 공개해 쓰는 키다(등록 도메인에서만 동작). SDK를 못 불러오면 기존 공유 시트로 돌아간다. */
  const KAKAO_JS_KEY = 'a7218c1dcd1e7d0b5e7a6804530d6847';
  // 카카오 개발자 콘솔 JavaScript SDK 도메인에 https://angelsanho-cpu.github.io 등록 확인(12/23) → 켬
  const KAKAO_SHARE_ON = true;
  // v1.1.7: 카카오 SDK(약 88KB)는 첫 화면에서 바로 받지 않고, 카드를 만들기 시작하거나 공유를 누를 때만 불러온다
  let kakaoSdkPromise = null;
  function ensureKakaoSdk(timeoutMs) {
    if (!KAKAO_SHARE_ON) return Promise.resolve(null);
    if (window.Kakao && typeof window.Kakao.init === 'function') return Promise.resolve(window.Kakao);
    if (!kakaoSdkPromise) {
      kakaoSdkPromise = new Promise(function (resolve) {
        let done = false;
        function finish() { if (done) return; done = true; resolve(window.Kakao && typeof window.Kakao.init === 'function' ? window.Kakao : null); }
        try {
          const s = document.createElement('script');
          s.src = 'vendor/kakao-2.8.5.min.js';
          s.async = true;
          s.onload = finish;
          s.onerror = function () { kakaoSdkPromise = null; finish(); };
          document.head.appendChild(s);
        } catch (e) { kakaoSdkPromise = null; finish(); }
        setTimeout(finish, 2500);
      });
    }
    if (!timeoutMs) return kakaoSdkPromise;
    return Promise.race([kakaoSdkPromise, new Promise(function (r) { setTimeout(function () { r(window.Kakao && typeof window.Kakao.init === 'function' ? window.Kakao : null); }, timeoutMs); })]);
  }
  function kakaoReady() {
    if (!KAKAO_SHARE_ON) return null;
    const K = window.Kakao;
    if (!K || typeof K.init !== 'function') return null;
    // SDK v2는 init() 뒤에야 Kakao.Share가 생긴다
    try { if (!K.isInitialized()) K.init(KAKAO_JS_KEY); } catch (e) { return null; }
    if (!K.Share || typeof K.Share.sendDefault !== 'function') return null;
    return K;
  }
  function kakaoShareContent(to, from, link) {
    const r = V.resolveCallName(to);
    // v1.1.0: 직접 고른 호칭(S.call)이 있으면 카톡 카드 제목에도 그 호칭을 쓴다
    const nm = (S.call && String(S.call).trim()) || (r && r.base) || String(to || '').trim();
    const sender = String(from || '').trim();
    const page = location.origin + location.pathname;
    return {
      objectType: 'feed',
      content: {
        title: '🎂 ' + nm + dative(nm) + ' 생일 노래 카드가 도착했어요',
        description: sender ? ((/(님|씨)$/.test(sender) ? sender : sender + '님') + '이 보냈어요 · 탭하면 생일 노래가 시작돼요') : '한 번 탭하면 생일 노래가 시작돼요 🎵',
        imageUrl: page.replace(/[^/]*$/, '') + 'og.png',
        imageWidth: 1200, imageHeight: 630,
        link: { mobileWebUrl: link, webUrl: link }
      },
      buttons: [{ title: '카드 열기', link: { mobileWebUrl: link, webUrl: link } }]
    };
  }
  async function doKakaoShare() {
    if (!S.created) {
      if (!validateFields()) return;
      createOrUpdateCard({ silent: true });
    }
    if (S.shortPending) {
      try { await Promise.race([S.shortPending, new Promise((r) => setTimeout(r, 4000))]); } catch (e) {}
    }
    const K0 = kakaoReady();
    const K = K0 || (await ensureKakaoSdk(1800), kakaoReady());
    if (!K) { doShare(); return; }
    try {
      K.Share.sendDefault(kakaoShareContent(S.to, S.from, S.link));
    } catch (e) {
      doShare(); return;
    }
    // 카톡 공유 창을 연 것까지 확인 가능(보냈는지는 웹에서 알 수 없음) → 공유 시트와 같은 기준으로 보상
    if (!S.shared) grantShareReward('🎉 카톡 공유 창을 열었어요! 카드 수정 +1회가 충전됐어요');
    else showToast('카카오톡 공유 창을 열었어요 💌');
  }
  async function doShare() {
    if (!S.created) {
      if (!validateFields()) return;
      createOrUpdateCard({ silent: true });
    }
    const to = S.to.trim();
    const title = V.greetingShare(spokenTo());
    const text = oneLine(S.msg) || '한 번 탭하면 생일 노래가 시작돼요 🎵';
    // 짧은 링크가 만들어지는 중이면 최대 4초 기다렸다가 공유
    if (S.shortPending) {
      try { await Promise.race([S.shortPending, new Promise((r) => setTimeout(r, 4000))]); } catch (e) {}
    }
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: title, text: text, url: S.link });
        // 공유 시트를 실제로 거쳐 resolve → 보상 (이미 받은 카드면 안내만)
        if (!S.shared) grantShareReward('🎉 공유 완료! 카드 수정 +1회가 충전됐어요');
        else showToast('공유 시트로 카드를 보냈어요 💌');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') {
          showToast('공유를 취소했어요. 실제로 공유하면 카드 수정 +1회가 충전돼요', 2600);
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
    $$('.song-opt', songList).forEach((b) => {
      const on = b.dataset.song === S.song;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }

  /* ══════════════════════════════════════════════════════════════════
     유료 티어 · 스마트스토어 결제 모달 & 샘플 카드 미리보기 — v0.8.0
     ══════════════════════════════════════════════════════════════════ */
  let extraYearWanted = false; // 1년 보관 연장(+2,900원) 체크 상태 — 라이트·스탠다드 공통, 프리미엄은 영구 보관 기본 포함

  function renderModalPersonal() {
    if (!upModalPersonal) return;
    const name = S.to.trim();
    const mLines = S.msg.trim() ? S.msg.trim().split('\n') : [];
    const bits = [];
    if (name) bits.push('“' + spokenTo() + '”');
    if (fmtBirthLabel(S.birth)) bits.push(fmtBirthLabel(S.birth));
    if (mLines.length) bits.push('“' + mLines[0] + '”' + (mLines.length > 1 ? ' 외 ' + (mLines.length - 1) + '줄' : ''));
    if (S.song === 'helium') bits.push('🎈 헬륨가스 버전');
    if (S.mood && MOODS[S.mood]) bits.push('🎚️ ' + MOODS[S.mood].name);
    if (bits.length) {
      upModalPersonal.textContent = '🎤 ' + bits.join(' · ') + ' — 이 정보가 AI 맞춤곡의 실제 보컬 가사에 들어가요.';
    } else {
      upModalPersonal.textContent = '이름 · 생일(월·일) · 사연을 적으면, 그 내용이 AI 맞춤곡의 실제 보컬 가사에 들어가요.';
    }
  }

  // 스마트스토어 상품 URL 연결 — [상품 등록 후 교체할 곳] SMARTSTORE_PRODUCT_URL 하나만 바꾸면 된다.
  function renderStoreLink() {
    if (btnSmartstore) btnSmartstore.href = SMARTSTORE_PRODUCT_URL;
    if (payDelivery) payDelivery.textContent = DELIVERY_COPY;
  }
  // v1.1.6: 필수 확인(결제 전 확인) 전에는 주문 메모 복사·결제하기를 실제로 잠그고 안내를 보여 준다
  function payConsentOk() { return !!(chkPayConsent && chkPayConsent.checked); }
  function renderPayGate() {
    const ok = payConsentOk();
    if (btnOrderMemo) btnOrderMemo.disabled = !ok;
    if (btnSmartstore) {
      btnSmartstore.classList.toggle('is-disabled', !ok);
      btnSmartstore.setAttribute('aria-disabled', ok ? 'false' : 'true');
    }
    const gate = $('pay-consent-gate');
    if (gate) gate.hidden = ok;
  }

  // 합계 금액 계산 — 선택한 티어 + 1년 보관 연장(+2,900원, 프리미엄은 영구 보관 기본 포함)
  function updatePayTotal() {
    const t = TIERS[selTier] || TIERS.standard;
    const isPremium = t.id === 'premium';
    const extra = (!isPremium && chkExtraYear && chkExtraYear.checked) ? EXTRA_YEAR_PRICE : 0;
    const total = t.price + extra;
    if (payTotalAmount) payTotalAmount.textContent = fmtNum(total) + '원';
    if (payTotalDetail) {
      if (isPremium) {
        payTotalDetail.textContent = '프리미엄 ' + fmtNum(t.price) + '원 · 영구 보관 기본 포함';
      } else if (extra) {
        payTotalDetail.textContent = t.name + ' ' + fmtNum(t.price) + '원 + 1년 보관 연장 ' + fmtNum(EXTRA_YEAR_PRICE) + '원';
      } else {
        payTotalDetail.textContent = t.name + ' ' + fmtNum(t.price) + '원 · 기본 90일 보관';
      }
    }
    renderOrderPreview();
  }

  function renderPayModal(tierId) {
    const t = TIERS[tierId] || TIERS[DEFAULT_PAY_TIER];
    if (selTier !== t.id) memoCopied = false; // v1.1.1: 복사 뒤 티어를 바꾸면 결제 전에 새 메모를 다시 복사하게 한다
    selTier = t.id;
    if (payEyebrow) payEyebrow.textContent = '🛒 네이버 스마트스토어 결제';
    if (modalTitle) modalTitle.innerHTML = esc(t.name) + ' <span class="pay-tier-price">' + esc(t.priceText) + '</span>' + (t.hot ? ' <span class="modal-hot">⭐ 추천</span>' : '');
    if (payTierSummary) payTierSummary.innerHTML = t.features.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('');
    if (payTierNote) payTierNote.textContent = t.note;
    if (payTierTabs) $$('.pay-tier-tab', payTierTabs).forEach(function (b) {
      const on = b.dataset.tier === t.id;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    // 1년 보관 연장 체크박스 — 프리미엄은 '영구 보관 포함 ✓'로 제목을 바꾸고 +2,900원 표시는 숨긴다
    if (chkExtraYear) {
      if (t.id === 'premium') {
        chkExtraYear.checked = true;
        chkExtraYear.disabled = true;
        if (payAddonBox) payAddonBox.classList.add('is-locked');
        if (payAddonTitle) payAddonTitle.textContent = '영구 보관 포함 ✓';
        if (payAddonPrice) payAddonPrice.hidden = true;
        if (payAddonDesc) payAddonDesc.textContent = '프리미엄은 영구 보관이 기본 포함돼 있어요. 1년 보관 연장을 따로 고를 필요가 없어요.';
      } else {
        chkExtraYear.disabled = false;
        chkExtraYear.checked = extraYearWanted;
        if (payAddonBox) payAddonBox.classList.remove('is-locked');
        if (payAddonTitle) payAddonTitle.textContent = '1년 보관 연장';
        if (payAddonPrice) { payAddonPrice.hidden = false; payAddonPrice.textContent = '+' + fmtNum(EXTRA_YEAR_PRICE) + '원'; }
        if (payAddonDesc) payAddonDesc.textContent = '기본 90일 보관 → 1년으로 연장 · 90일 뒤에도 계속 열려요. 영구 보관은 프리미엄에 기본 포함돼 있어요.';
      }
    }
    renderStoreLink();
    updatePayTotal();
    renderModalPersonal();
    renderPayGate();
  }
  /* ───────────── v1.1.2: 모달 포커스 트랩 · 배경 inert ─────────────
     열린 모달 안에서만 Tab 이 돌고(뒤 배경으로 새지 않음), 열 때 대화상자로 포커스를 옮기고 닫으면 연 버튼으로 되돌린다. */
  const dialogStack = [];
  function dialogFocusables(root) {
    if (!root) return [];
    return $$('a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])', root)
      .filter(function (el) { return el.getClientRects().length > 0 && !el.closest('[hidden]'); });
  }
  function setBackgroundInert(activeModal) {
    Array.from(document.body.children).forEach(function (el) {
      if (el === activeModal) {
        // v1.1.7: 안내 대화상자가 결제 모달 위에 겹쳤다 닫힐 때, 아래 모달의 inert 를 반드시 풀어 준다
        if (el.dataset.v112Inert === '1') { el.removeAttribute('inert'); delete el.dataset.v112Inert; }
        return;
      }
      if (el.id === 'toast' || el.tagName === 'SCRIPT') return;
      if (activeModal) {
        if (!el.hasAttribute('inert')) { el.setAttribute('inert', ''); el.dataset.v112Inert = '1'; }
      } else if (el.dataset.v112Inert === '1') {
        el.removeAttribute('inert'); delete el.dataset.v112Inert;
      }
    });
  }
  /* v1.1.10: 가격 한눈에 — 티어+1년 연장 조합 총액을 코드(TIERS·EXTRA_YEAR_PRICE)에서 계산해 표시한다 */
  function renderTierTotals() {
    const light = TIERS.light, std = TIERS.standard, prem = TIERS.premium;
    const totalEl = $('tiers-total');
    if (totalEl) {
      totalEl.textContent = '가격 한눈에: ' + light.name + ' ' + fmtNum(light.price) + '원 · ' + std.name + ' ' + fmtNum(std.price) + '원 · ' + prem.name + ' ' + fmtNum(prem.price) + '원(영구 보관) · 1년 연장 +' + fmtNum(EXTRA_YEAR_PRICE) + '원 → ' + light.name + '+연장 ' + fmtNum(light.price + EXTRA_YEAR_PRICE) + '원 · ' + std.name + '+연장 ' + fmtNum(std.price + EXTRA_YEAR_PRICE) + '원';
    }
    const tbody = document.querySelector('#pay-opt-table tbody');
    if (tbody) {
      const rows = [
        [light.name, light.price, '90일'],
        [light.name + '+1년', light.price + EXTRA_YEAR_PRICE, '1년'],
        [std.name, std.price, '90일'],
        [std.name + '+1년', std.price + EXTRA_YEAR_PRICE, '1년'],
        [prem.name, prem.price, '영구']
      ];
      tbody.innerHTML = rows.map(function (r) {
        return '<tr><td>' + esc(r[0]) + '</td><td>' + fmtNum(r[1]) + '원</td><td>' + esc(r[2]) + '</td></tr>';
      }).join('');
    }
  }

  function openDialog(modalEl) {
    if (!modalEl || dialogStack.some(function (d) { return d.el === modalEl; })) return;
    dialogStack.push({ el: modalEl, prev: document.activeElement && typeof document.activeElement.focus === 'function' ? document.activeElement : null });
    setBackgroundInert(modalEl);
    const sheet = modalEl.querySelector('[role="dialog"]') || modalEl;
    try { sheet.focus({ preventScroll: true }); } catch (e) {}
  }
  function closeDialog(modalEl) {
    const i = dialogStack.findIndex(function (d) { return d.el === modalEl; });
    if (i === -1) return;
    const entry = dialogStack.splice(i, 1)[0];
    if (dialogStack.length) setBackgroundInert(dialogStack[dialogStack.length - 1].el);
    else setBackgroundInert(null);
    const back = entry.prev;
    if (back && document.contains(back) && typeof back.focus === 'function') {
      try { back.focus({ preventScroll: true }); } catch (e) {}
    }
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab' || !dialogStack.length) return;
    const top = dialogStack[dialogStack.length - 1].el;
    const sheet = top.querySelector('[role="dialog"]') || top;
    const list = dialogFocusables(top);
    if (!list.length) { e.preventDefault(); return; }
    const first = list[0], last = list[list.length - 1];
    const cur = document.activeElement;
    if (!top.contains(cur) || cur === sheet) { e.preventDefault(); (e.shiftKey ? last : first).focus(); return; }
    if (e.shiftKey && cur === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
  });

  function openModal(tierId) {
    memoCopied = false;
    if (chkPayConsent) chkPayConsent.checked = false; // v1.1.4: 결제 전 확인은 주문마다 새로 받는다
    renderPayModal(tierId || DEFAULT_PAY_TIER);
    modalUpgrade.hidden = false;
    document.body.style.overflow = 'hidden';
    openDialog(modalUpgrade);
    try { SamplePlayer.stop(); } catch (e) {}
    try { MoodPlayer.stop(); } catch (e) {}
  }
  function closeModal() {
    if (!modalUpgrade || modalUpgrade.hidden) return;
    modalUpgrade.hidden = true;
    document.body.style.overflow = '';
    closeDialog(modalUpgrade);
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
      : (SONGS[S.song] && SONGS[S.song].sample ? S.song : DEFAULT_SONG);
    if (sampleId && SONGS[sampleId]) S.song = sid;
    try { SamplePlayer.stop(); } catch (e) {}
    try { if (previewState === 'playing' || previewState === 'paused') { previewState = 'idle'; } Engine.stop(); renderPreviewControls(); } catch (e) {}
    const preset = SAMPLE_DEMOS[sid] || SAMPLE_DEMOS[DEFAULT_SONG] || SAMPLE_DEMOS.lover; // v1.1.1: 무료곡(universal·buddy)도 프리셋이 있어야 'to' 오류가 안 난다
    // 샘플 카드의 ‘이 곡으로 카드 보기’는 그 곡에 맞는 예시 카드로 꽉 채우고,
    // 만들기 화면의 ‘샘플 곡으로 카드 미리보기’는 내가 적은 값(있으면)과 고른 테마를 이어 쓴다.
    const usePreset = !!opts.fromSample;
    const demoCall = (!usePreset && S.to.trim()) ? (S.call.trim() || callName(S.to.trim())) : '';
    // v1.1.7: 사연을 비워 둔 미리보기 — 호칭이 존칭이면 본문 기본 한 줄도 존댓말로 (본문에 '너'가 남지 않게)
    const demoMsg = usePreset ? preset.msg
      : (S.msg.trim() || (demoCall && isPoliteCall(demoCall) ? V.defaultMessage(demoCall) : preset.msg));
    const payload = normalizePayload({
      id: 'demo' + (S.cardId || ''),
      to: usePreset ? preset.to : (S.to.trim() || preset.to),
      // v1.1.6: 고른 호칭(S.call)을 미리보기 payload 에 그대로 넘긴다 ("테스트님" → "테스트야"로 바뀌던 버그)
      call: usePreset ? '' : demoCall,
      from: usePreset ? preset.from : (S.from.trim() || preset.from),
      msg: demoMsg,
      song: sid,
      theme: usePreset ? preset.theme : S.theme,
      birth: usePreset ? '' : S.birth,
      photo: usePreset ? '' : S.photo,
      photoStyle: usePreset ? 'polaroid' : S.photoStyle,
      tag: usePreset ? '' : S.tag,
      d: S.date || todayYMD()
    });
    closeModal();
    // v1.1.8: 미리보기 내용은 주소가 아니라 이 브라우저 세션 저장소에만 보관하고, 주소에는 무작위 코드만 남긴다
    const previewId = storePreview(payload);
    try { history.pushState({ demo: 1 }, '', location.pathname + '?preview=' + previewId); } catch (e) {}
    enterReceive(payload, { demo: true });
  }
  /* v1.1.7: 미리보기 주소에 입력한 이름·사연이 담기기 전에 한 번 더 확인한다 */
  let pendingDemo = null;
  function demoHasPersonal() {
    return !!(S.to.trim() || S.msg.trim() || S.from.trim() || S.birth || S.photo);
  }
  function requestDemoCard(sampleId, opts) {
    opts = opts || {};
    if (opts.fromSample || !demoHasPersonal()) { openDemoCard(sampleId, opts); return; }
    pendingDemo = { sampleId: sampleId, opts: opts };
    const what = $('demo-consent-what');
    if (what) {
      const bits = [];
      if (S.to.trim()) bits.push('받는 분 이름 ‘' + S.to.trim() + '’');
      if (S.msg.trim()) bits.push('사연');
      if (S.from.trim()) bits.push('보내는 사람 ‘' + S.from.trim() + '’');
      if (S.birth) bits.push('생일(월·일)');
      if (S.photo) bits.push('사진');
      what.textContent = bits.join(' · ');
    }
    const mc = $('modal-demo-consent');
    if (mc) { mc.hidden = false; document.body.style.overflow = 'hidden'; openDialog(mc); }
  }
  function closeDemoConsent() {
    const mc = $('modal-demo-consent');
    if (!mc || mc.hidden) return;
    mc.hidden = true;
    if (!modalUpgrade || modalUpgrade.hidden) document.body.style.overflow = '';
    closeDialog(mc);
  }
  function confirmDemoCard() {
    const p = pendingDemo;
    pendingDemo = null;
    closeDemoConsent();
    if (p) openDemoCard(p.sampleId, p.opts);
  }
  function cancelDemoCard() {
    pendingDemo = null;
    closeDemoConsent();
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
    openDialog(modalLegal);
    try { SamplePlayer.stop(); } catch (e) {}
    const sheet = modalLegal.querySelector('.modal-sheet');
    if (sheet) { try { sheet.scrollTop = 0; } catch (e) {} }
  }
  function closeLegal(opts) {
    opts = opts || {};
    if (!modalLegal || modalLegal.hidden) return;
    modalLegal.hidden = true;
    document.body.style.overflow = '';
    closeDialog(modalLegal);
    if (opts.keepHash) return;
    // 약관 모달을 닫으면 원래 보던 탭 해시로 돌아간다 (기본 탭 hear는 해시 없이)
    if (MODE === 'create' && activeTab && activeTab !== DEFAULT_TAB) {
      try { history.replaceState(history.state, '', location.pathname + location.search + '#' + activeTab); } catch (e) {}
    } else {
      syncLegalHash('');
    }
  }
  function handleLegalHash() {
    const k = legalHashKey();
    if (k) {
      if (!modalLegal || modalLegal.hidden) openLegal(k);
      return true;
    }
    return false;
  }
  // 해시 변경: 약관 해시(#terms·#privacy·#refund) 또는 탭 해시(#compare·#create)
  function handleHashChange() {
    if (handleLegalHash()) return;
    if (modalLegal && !modalLegal.hidden) closeLegal({ keepHash: true });
    if (MODE === 'create') {
      const th = tabFromHash() || DEFAULT_TAB;
      if (th !== activeTab) setTab(th);
    }
  }
  // 뒤로/앞으로 가기(popstate): 탭 해시 이동은 화면을 리셋하지 않고 탭만 바꾼다
  function onPopState() {
    if (MODE === 'create' && !location.search) {
      if (handleLegalHash()) return;
      if (modalLegal && !modalLegal.hidden) closeLegal({ keepHash: true });
      const th = tabFromHash();
      if (th) { setTab(th); return; }
      if (activeTab !== DEFAULT_TAB) { setTab(DEFAULT_TAB); return; }
      route();
      return;
    }
    route();
    handleLegalHash();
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
    // v1.1.9: 내 기기 미리보기(?preview=)는 같은 문서에서 pushState 로 열었으므로 「← 이전」으로 만들기 화면에 그대로 돌아간다
    function backFromPreview(e) {
      if (MODE !== 'receive' || !R || !R.demo) return false;
      e.preventDefault();
      if (history.state && history.state.demo) {
        history.back();
      } else {
        // 주소로 직접 연 미리보기: 같은 문서에서 만들기 화면으로 되돌린다 (초안은 세션에 남아 복원됨)
        try { history.replaceState({ tab: 'create' }, '', location.pathname + '#create'); } catch (err) {}
        enterCreate(null, '', {});
      }
      return true;
    }
    const c = $('cel-back');
    if (c) c.addEventListener('click', function (e) {
      if (backFromPreview(e)) return;
      if (sameOrigin && history.length > 1) { e.preventDefault(); history.back(); }
    });
    const eb = $('env-back');
    if (eb) eb.addEventListener('click', function (e) {
      if (backFromPreview(e)) return;
      // 그 밖에는 ./ 로 이동해도 세션 초안이 남아 있어, 돌아오면 입력값이 그대로 복원된다
    });
  }
  function bindCreateEvents() {
    setupBackButtons();
    // v0.8.1: 3단 탭 바 — 클릭·좌우 키로 전환, [data-tab-go] 버튼은 해당 탭으로 바로 이동
    if (mainTabsEl) {
      mainTabsEl.addEventListener('click', function (e) {
        const b = e.target.closest('.main-tab');
        if (!b) return;
        setTab(b.dataset.tab, { push: true });
      });
      mainTabsEl.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const cur = TAB_IDS.indexOf(activeTab);
        const step = e.key === 'ArrowRight' ? 1 : TAB_IDS.length - 1;
        const next = TAB_IDS[(cur + step) % TAB_IDS.length];
        const nb = mainTabsEl.querySelector('.main-tab[data-tab="' + next + '"]');
        if (nb) { e.preventDefault(); nb.focus(); setTab(next, { push: true }); }
      });
    }
    document.addEventListener('click', function (e) {
      const opener = e.target.closest ? e.target.closest('[data-tier-open]') : null;
      if (opener) { openModal(opener.dataset.tierOpen); return; }
      const go = e.target.closest ? e.target.closest('[data-tab-go]') : null;
      if (!go) return;
      const key = go.dataset.tabGo;
      if (TAB_IDS.indexOf(key) === -1) return;
      if (key === 'create') { try { closeModal(); } catch (err) {} }
      setTab(key, { push: true });
    });
    inTo.addEventListener('input', () => {
      const prev = S.to;
      const raw = clean(inTo.value);
      const kept = cleanNameChars(raw);
      S.nameStripped = kept !== raw ? Date.now() : 0; // 다음 입력에서 뺀 게 없으면 안내를 원래대로
      S.to = kept.slice(0, 12);
      if (inTo.value !== S.to) inTo.value = S.to;
      // v1.1.0: 이름이 바뀌면 호칭 선택을 새 이름 기준으로 다시 뽑는다
      if (prev !== S.to) S.call = '';
      if (S.to.trim()) setNameError(false);
      renderCallUi(); renderPreviewCard(); updatePrimary();
    });
    inFrom.addEventListener('input', () => {
      S.from = cleanNameChars(clean(inFrom.value)).slice(0, 12);
      if (inFrom.value !== S.from) inFrom.value = S.from;
      renderPreviewCard(); updatePrimary();
    });
    inMsg.addEventListener('input', () => {
      const out = normalizeMsg(inMsg.value);
      S.msg = out.value;
      if (inMsg.value !== S.msg) inMsg.value = S.msg;
      if (out.truncated) showToast('사연은 최대 3줄 · 180자까지 담을 수 있어요', 2400);
      $$('.tmpl-chip').forEach(function (x) { x.classList.remove('is-on'); });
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

    // v1.1.0: 호칭 선택지 — 칩 선택 · 직접 입력
    const callChips = $('call-chips'), inCall = $('in-call'), callWrap = $('call-custom-wrap');
    if (callChips) {
      callChips.addEventListener('click', function (e) {
        const edit = e.target.closest ? e.target.closest('[data-call-custom]') : null;
        if (edit) {
          if (callWrap) callWrap.hidden = false;
          if (inCall) { try { inCall.focus(); inCall.select(); } catch (err) {} }
          return;
        }
        const chip = e.target.closest ? e.target.closest('[data-call]') : null;
        if (!chip) return;
        S.call = chip.dataset.call;
        if (callWrap) callWrap.hidden = true;
        renderCallUi(); renderPreviewCard(); updatePrimary();
      });
    }
    if (inCall) {
      inCall.addEventListener('input', function () {
        const rawCall = clean(inCall.value);
        const keptCall = cleanNameChars(rawCall);
        if (keptCall !== rawCall) inCall.value = keptCall;
        S.call = keptCall.trim().slice(0, 16);
        renderCallUi(); renderPreviewCard(); updatePrimary();
      });
    }

    // v1.1.0: 사연 템플릿 3종(감동·유쾌·담백) — 호칭에 맞춰 반말/존댓말 자동
    const tmplRow = $('tmpl-row');
    if (tmplRow) {
      tmplRow.addEventListener('click', function (e) {
        const b = e.target.closest ? e.target.closest('[data-tmpl]') : null;
        if (!b) return;
        if (!S.to.trim()) {
          inTo.classList.remove('shake'); void inTo.offsetWidth; inTo.classList.add('shake');
          try { inTo.focus(); } catch (err) {}
          showToast('받는 사람 이름을 먼저 적으면 호칭을 넣어 사연을 채워 드려요', 3000);
          return;
        }
        const call = spokenTo();
        const out = normalizeMsg(templateFor(b.dataset.tmpl, call, isPoliteCall(call)));
        S.msg = out.value;
        inMsg.value = S.msg;
        $$('.tmpl-chip', tmplRow).forEach(function (x) { x.classList.toggle('is-on', x === b); });
        renderPreviewCard(); updatePrimary();
        showToast('✍️ 사연을 채웠어요! 마음대로 고쳐도 돼요', 2400);
      });
    }

    // v1.1.0: 유료 AI 맞춤곡 분위기 선택·미리듣기
    const moodListEl = $('mood-list');
    if (moodListEl) {
      moodListEl.addEventListener('click', function (e) {
        const play = e.target.closest ? e.target.closest('[data-mood-play]') : null;
        if (play) { MoodPlayer.toggle(play.dataset.moodPlay); return; }
        const opt = e.target.closest ? e.target.closest('[data-mood-pick]') : null;
        if (!opt) return;
        const id = opt.dataset.moodPick;
        if (MOOD_IDS.indexOf(id) === -1) return;
        S.mood = (S.mood === id) ? '' : id;
        renderMoodUi(); renderPreviewCard(); renderModalPersonal(); updatePrimary();
      });
    }

    // v1.1.0: 📅 매년 생일 캘린더 저장(.ics)
    const btnIcs = $('btn-birth-ics');
    if (btnIcs) {
      btnIcs.addEventListener('click', function () {
        if (!S.birth) {
          if (inBirthMonth) { inBirthMonth.classList.remove('shake'); void inBirthMonth.offsetWidth; inBirthMonth.classList.add('shake'); try { inBirthMonth.focus(); } catch (err) {} }
          showToast('생일(월·일)을 먼저 골라 주세요', 2400);
          return;
        }
        const ics = buildBirthIcs();
        if (!ics) return;
        try {
          const blob = new Blob([ics.text], { type: 'text/calendar;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = ics.filename;
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
          showToast('📅 매년 생일 알림을 캘린더 파일(.ics)로 준비했어요', 2800);
        } catch (err) { showToast('캘린더 파일을 만들지 못했어요', 2400); }
      });
    }

    // v1.1.0: 무료 → 유료 부드러운 배너 · 주문 진행 확인
    const btnSoft = $('btn-soft-upgrade');
    if (btnSoft) btnSoft.addEventListener('click', function () { openModal(DEFAULT_PAY_TIER); });
    const btnTrack = $('btn-order-track');
    if (btnTrack) btnTrack.addEventListener('click', checkOrderProgress);

    // 사진 업로드 / 스타일 / 빼기
    inPhoto.addEventListener('change', () => {
      const f = inPhoto.files && inPhoto.files[0];
      inPhoto.value = '';
      if (f) handlePhotoFile(f);
    });
    btnPhotoRemove.addEventListener('click', () => {
      S.photo = ''; S.photoHQ = ''; S.keepServerPhoto = false;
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

    // v0.9.2: 곡 고르기(.song-opt)와 듣기(▶ [data-song-play])를 나눈다 — 고르기만으로는 소리가 나지 않는다
    function pickSong(id) {
      if (!SONGS[id] || id === S.song) return false;
      S.song = id;
      updateSongOptionUi();
      if (previewState === 'playing' || previewState === 'paused' || previewState === 'ended') {
        previewState = 'idle';
        Engine.stop();
      }
      renderPreviewControls();
      renderPreviewCard();
      updatePrimary();
      return true;
    }
    songList.addEventListener('click', (e) => {
      const play = e.target.closest('[data-song-play]');
      if (play) {
        const pid = play.dataset.songPlay;
        if (!SONGS[pid]) return;
        if (pickSong(pid)) { startPreview(); return; }
        // 같은 곡의 ▶는 재생/일시정지 토글
        if (previewState === 'playing') Engine.pause();
        else if (previewState === 'paused') Engine.resume();
        else startPreview();
        return;
      }
      const btn = e.target.closest('.song-opt');
      if (!btn) return;
      pickSong(btn.dataset.song);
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

    // v1.1.9: 1분 간편 모드 ↔ 상세 옵션 · 1분 미리보기 · 초안 비우기
    const btnUiSimple = $('btn-ui-simple'), btnUiDetail = $('btn-ui-detail'), btnOpenDetail = $('btn-open-detail');
    if (btnUiSimple) btnUiSimple.addEventListener('click', function () { setCreateUiMode('simple'); });
    if (btnUiDetail) btnUiDetail.addEventListener('click', function () { setCreateUiMode('detail', { scroll: createUiMode !== 'detail' }); });
    if (btnOpenDetail) btnOpenDetail.addEventListener('click', function () { setCreateUiMode('detail', { scroll: true }); });
    const btnQuickPreview = $('btn-quick-preview');
    if (btnQuickPreview) btnQuickPreview.addEventListener('click', function () {
      if (!S.to.trim()) {
        inTo.classList.remove('shake'); void inTo.offsetWidth; inTo.classList.add('shake');
        setNameError(true);
        try { inTo.focus(); inTo.scrollIntoView({ block: 'center' }); } catch (e) {}
        showToast('받는 사람 이름을 먼저 적어 주세요');
        return;
      }
      const bad = inputProblem(S.to, S.msg, S.from);
      if (bad) {
        const el = bad.field === 'to' ? inTo : inMsg;
        el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
        try { el.focus(); } catch (e) {}
        showToast(bad.text, 3200);
        return;
      }
      requestDemoCard(S.song);
    });
    const btnClearDraft = $('btn-clear-draft');
    if (btnClearDraft) btnClearDraft.addEventListener('click', function () {
      let ok = true;
      try { ok = window.confirm('입력한 내용을 모두 지우고 새로 시작할까요?'); } catch (e) { ok = true; }
      if (!ok) return;
      clearDraft();
      resetCardFields();
      syncFromState();
      showToast('🧹 입력한 내용을 지웠어요. 새로 시작해요!', 2400);
      try { ($('quick-panel') || inTo).scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
      try { inTo.focus({ preventScroll: true }); } catch (e) {}
    });

    btnPrimary.addEventListener('click', onPrimary);
    btnCopy.addEventListener('click', async () => {
      if (!S.link) return;
      const ok = await copyText(S.link);
      if (!ok) { showToast('링크를 길게 눌러 복사해 주세요'); return; }
      // 사용자가 직접 ‘복사’ 버튼을 눌러 클립보드 복사에 성공 = 명시적 공유 액션
      if (S.created && !S.shared) grantShareReward('📋 링크를 복사했어요! 카톡에 붙여넣어 보내면 돼요 · 카드 수정 +1회 충전 🎉');
      else showToast('링크를 복사했어요! 카톡에 붙여넣어 보내주세요 💌');
    });
    if (KAKAO_SHARE_ON) {
      btnShare.addEventListener('click', doKakaoShare);
      if (btnShareOther) btnShareOther.addEventListener('click', doShare);
    } else {
      btnShare.textContent = '💬 카톡·링크로 공유하기';
      btnShare.addEventListener('click', doShare);
      if (btnShareOther) btnShareOther.hidden = true;
    }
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
    // 유료 티어 선택 → 스마트스토어 결제 모달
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
    // v0.8.0: 1년 보관 연장(+2,900원) 체크박스 — 합계 금액을 즉시 다시 계산
    if (chkExtraYear) {
      chkExtraYear.addEventListener('change', () => {
        if (chkExtraYear.disabled) return;
        extraYearWanted = !!chkExtraYear.checked;
        memoCopied = false; // v1.1.1: 금액이 바뀌었으니 메모를 다시 복사하게 한다
        updatePayTotal();
      });
    }
    // v0.8.2: 주문 메모 복사 — 실제 카드(S.cardId)를 만든 뒤에만 복사한다.
    // 아직 카드가 없으면 tmp-… 임시 ID가 들어가지 않도록 복사를 막고, 모달을 닫아 카드 만들기 탭으로 안내한다.
    if (inPayEmail) {
      inPayEmail.addEventListener('input', function () {
        if (hintPayEmail) { hintPayEmail.classList.remove('is-error'); hintPayEmail.textContent = PAY_EMAIL_HINT; }
      });
    }
    if (chkPayConsent) chkPayConsent.addEventListener('change', renderPayGate);
    if (btnOrderMemo) {
      btnOrderMemo.addEventListener('click', async function () {
        if (chkPayConsent && !chkPayConsent.checked) {
          showToast('필수 확인에 동의한 후 진행할 수 있어요.', 3200);
          try { chkPayConsent.focus(); chkPayConsent.scrollIntoView({ block: 'center' }); } catch (err) {}
          return;
        }
        const email = readOrderEmail();
        if (email && !EMAIL_RE.test(email)) {
          if (hintPayEmail) { hintPayEmail.textContent = '이메일 주소를 정확히 적어 주세요. (예: name@example.com)'; hintPayEmail.classList.add('is-error'); }
          if (inPayEmail) {
            inPayEmail.classList.remove('shake'); void inPayEmail.offsetWidth; inPayEmail.classList.add('shake');
            try { inPayEmail.focus(); } catch (e) {}
          }
          showToast('이메일 주소를 정확히 적어 주세요. 비워 두면 네이버 톡톡으로 보내 드려요', 2800);
          return;
        }
        // v0.9.0: 카드가 아직 없으면 이 자리에서 카드(짧은 링크)를 만든 뒤 복사한다. 이름이 없을 때만 만들기 탭으로 보낸다.
        if (needNameForOrder()) return;
        if (needBirthForOrder()) return;
        if (!S.cardId || !S.created) {
          const bad = inputProblem(S.to, S.msg, S.from);
          if (bad) { showToast(bad.text, 3200); return; }
          createOrUpdateCard({ silent: true });
        }
        if (S.shortPending) {
          btnOrderMemo.disabled = true;
          btnOrderMemo.textContent = '카드 링크 만드는 중…';
          await waitShortLink();
          btnOrderMemo.disabled = false;
          btnOrderMemo.textContent = ORDER_MEMO_LABEL;
        }
        // v1.1.3: 짧은 링크 실패 → 한 번 더 만들고, 그래도 없으면 결제용 메모를 복사하지 않는다
        if (!hasShortLink()) {
          btnOrderMemo.disabled = true;
          btnOrderMemo.textContent = '카드 링크 다시 만드는 중…';
          createOrUpdateCard({ silent: true });
          await waitShortLink();
          btnOrderMemo.disabled = false;
          btnOrderMemo.textContent = ORDER_MEMO_LABEL;
        }
        renderOrderPreview();
        if (!hasShortLink()) { showToast(ORDER_NEED_SHORT, 4600); return; }
        const ok = await copyText(buildOrderMemo());
        if (!ok) { showToast('카드 링크를 만들었어요. 주문 메모 복사를 한 번 더 눌러 주세요', 3000); return; }
        memoCopied = true;
        markOrderStarted();
        renderStickySteps();
        renderOrderPreview();
        scrollOrderTrackerIntoView();
        showToast(ORDER_MEMO_COPIED, 3600);
        btnOrderMemo.classList.add('is-done');
        btnOrderMemo.textContent = '✅ 주문 메모 복사됨!';
        // v1.1.0: 주문 접수(orders)에 베스트에포트로 올린다 — 실패해도 메모·주문코드는 그대로 유효
        try { syncOrderIntake(currentOrderSummary()); } catch (e) {}
        clearTimeout(orderMemoTimer);
        orderMemoTimer = setTimeout(function () {
          btnOrderMemo.classList.remove('is-done');
          btnOrderMemo.textContent = ORDER_MEMO_LABEL;
        }, 1800);
      });
    }
    // v0.9.0: 결제 버튼 — 메모를 아직 복사하지 않았고 카드가 있으면 같은 탭 동작 안에서 메모를 함께 복사한다
    // v1.1.2: 이름·생일·카드 중 하나라도 빠져 있으면 스마트스토어로 나가지 않는다(결제만 되고 주문이 접수되지 않는 일 방지)
    if (btnSmartstore) {
      btnSmartstore.addEventListener('click', async function (e) {
        if (needNameForOrder()) { e.preventDefault(); return; }
        if (needBirthForOrder()) { e.preventDefault(); return; }
        // v1.1.4: 결제 전 확인(전자상거래법 제17조 제2항 제5호·제6호) — 체크해야 스마트스토어로 이동한다
        // v1.1.6: 미체크 상태를 눈에 보이게 잠그고(renderPayGate) 누르면 같은 안내 문구를 띄운다
        if (chkPayConsent && !chkPayConsent.checked) {
          e.preventDefault();
          showToast('필수 확인에 동의한 후 진행할 수 있어요.', 3200);
          try { chkPayConsent.focus(); chkPayConsent.scrollIntoView({ block: 'center' }); } catch (err) {}
          return;
        }
        if (!S.created || !S.cardId) {
          e.preventDefault();
          const bad = inputProblem(S.to, S.msg, S.from);
          if (bad) { showToast(bad.text, 3200); return; }
          showToast('🎁 카드와 주문 메모를 먼저 준비하고 있어요…', 2400);
          createOrUpdateCard({ silent: true });
          await waitShortLink();
          // v1.1.3: 짧은 링크가 없으면 한 번 더 만들고, 그래도 없으면 결제하지 않는다
          if (!hasShortLink()) { createOrUpdateCard({ silent: true }); await waitShortLink(); }
          renderOrderPreview();
          if (!hasShortLink()) { showToast(ORDER_NEED_SHORT, 4600); return; }
          const ok = await copyText(buildOrderMemo());
          if (ok) {
            memoCopied = true;
            markOrderStarted();
            renderStickySteps();
            renderOrderPreview();
            scrollOrderTrackerIntoView();
            showToast('📋 카드와 주문 메모를 준비했어요! 이제 [② 🛒 결제하기]를 한 번 더 누르면 스마트스토어로 이동해요', 4200);
            try { syncOrderIntake(currentOrderSummary()); } catch (err) {}
          } else {
            showToast('카드는 만들었어요. [① 📋 주문 메모 복사]를 한 번 누른 뒤 결제하기를 눌러 주세요', 3600);
          }
          return;
        }
        // v1.1.3: 카드는 있지만 짧은 링크가 없는 상태(이전 생성 실패·긴 링크) — 다시 만들고, 없으면 결제를 멈춘다
        if (!hasShortLink()) {
          e.preventDefault();
          createOrUpdateCard({ silent: true });
          await waitShortLink();
          if (!hasShortLink()) { createOrUpdateCard({ silent: true }); await waitShortLink(); }
          renderOrderPreview();
          if (!hasShortLink()) { showToast(ORDER_NEED_SHORT, 4600); return; }
          const ok = await copyText(buildOrderMemo());
          if (ok) {
            memoCopied = true;
            markOrderStarted();
            renderStickySteps();
            renderOrderPreview();
            scrollOrderTrackerIntoView();
            showToast('📋 카드와 주문 메모를 준비했어요! 이제 [② 🛒 결제하기]를 한 번 더 누르면 스마트스토어로 이동해요', 4200);
            try { syncOrderIntake(currentOrderSummary()); } catch (err) {}
          }
          return;
        }
        if (memoCopied) return;
        copyText(buildOrderMemo()).then(function (ok) {
          if (ok) { memoCopied = true; markOrderStarted(); renderStickySteps(); renderOrderPreview(); scrollOrderTrackerIntoView(); showToast('📋 주문 메모도 함께 복사했어요! 결제 후 네이버 톡톡에 그대로 붙여 넣어 주세요', 3600); try { syncOrderIntake(currentOrderSummary()); } catch (e) {} }
        });
      });
    }
    const btnRecentCopy = $('btn-recent-copy');
    if (btnRecentCopy) {
      btnRecentCopy.addEventListener('click', async function () {
        const r = readRecentCard();
        if (!r) { renderRecentCard(); return; }
        const ok = await copyText(r.link);
        showToast(ok ? '최근 만든 카드 링크를 복사했어요! 💌' : '링크를 복사하지 못했어요. 「열어 보기」로 열어 주세요', 2600);
      });
    }
    const btnRecentEdit = $('btn-recent-edit');
    if (btnRecentEdit) {
      btnRecentEdit.addEventListener('click', function () {
        restoreRecentDraft();
        syncFromState();
        setTab('create', { push: true });
        setTimeout(function () { try { sharePanel.hidden ? inTo.scrollIntoView({ block: 'center' }) : sharePanel.scrollIntoView({ block: 'center' }); } catch (e) {} }, 60);
      });
    }
    const btnRecentClear = $('btn-recent-clear');
    if (btnRecentClear) {
      btnRecentClear.addEventListener('click', function () {
        clearRecentCard();
        showToast('이 브라우저에 저장된 최근 카드 기록을 지웠어요', 2600);
      });
    }
    $('btn-open-upgrade').addEventListener('click', () => openModal(DEFAULT_PAY_TIER));
    if (btnDemoCard) btnDemoCard.addEventListener('click', () => requestDemoCard(S.song));
    if (btnDemoModal) btnDemoModal.addEventListener('click', () => requestDemoCard(S.song));
    const demoConsentModal = $('modal-demo-consent');
    if (demoConsentModal) {
      demoConsentModal.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]') || e.target === demoConsentModal) cancelDemoCard();
      });
      const demoGo = $('btn-demo-consent-go'), demoCancel = $('btn-demo-consent-cancel');
      if (demoGo) demoGo.addEventListener('click', confirmDemoCard);
      if (demoCancel) demoCancel.addEventListener('click', cancelDemoCard);
    }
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
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modalUpgrade.hidden) {
        const dc = $('modal-demo-consent');
        if (dc && !dc.hidden) { cancelDemoCard(); return; }
        closeModal();
      }
    });
  }

  function enterCreate(songParam, replyFrom, opts) {
    opts = opts || {};
    MODE = 'create';
    R = null;
    try { DriftIntro.stop(); } catch (e) {}
    try { stopMic(); } catch (e) {}
    try { closeFortune(true); } catch (e) {}
    try { resetCandleState(); } catch (e) {}
    previewState = 'idle';
    try { Engine.stop(); } catch (e) {}
    try { SamplePlayer.stop(); } catch (e) {}
    try { MoodPlayer.stop(); } catch (e) {}
    try { closeStoryCard(); } catch (e) {}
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
    // v1.1.9: 답장 링크(?reply=코드)로 들어오면 새 카드로 시작하고 발신인 이름을 받는 분 칸에 채운다.
    //   그 밖에는 이 브라우저 세션에 남은 초안을 복원한다 — 미리보기 · 뒤로가기 · 새로고침으로 돌아와도 입력이 남는다.
    const rFrom = String(replyFrom || '').trim().slice(0, 12);
    if (rFrom) {
      resetCardFields();
      draftHydrated = true;
      S.to = cleanNameChars(clean(rFrom)).slice(0, 12); S.call = ''; S.created = false; S.link = ''; S.lastKey = '';
    } else {
      restoreDraftOnce();
    }
    if (songParam && SONGS[songParam]) S.song = freeSongFor(songParam);
    // 샘플 탭 데모 카드에서 돌아와도 만들기 폼에는 무료 카드 곡만 선택돼 있게 한다
    S.song = freeSongFor(S.song);
    syncFromState();
    renderPreviewControls();
    renderRecentCard();
    // 답장 코드와 옛 ?prefill= 는 주소에서 지워 새로고침해도 초안이 덮이지 않게 한다 (주소에 이름이 남지 않음)
    if (/(?:\?|&)(?:reply|prefill)=/.test(location.search || '')) {
      try {
        const q = new URLSearchParams(location.search);
        q.delete('reply'); q.delete('prefill');
        const remainQ = q.toString();
        history.replaceState({ tab: 'create' }, '', location.pathname + (remainQ ? '?' + remainQ : '') + '#create');
      } catch (e) {}
    }
    if (opts.replyMissing) showToast('답장 이름은 이 브라우저에서만 미리 채워져요. 받는 분 이름을 직접 적어 주세요.', 3600);
    // v0.8.2: ?song=…·답장 링크로 들어오면(받는 사람 화면의 「나도 만들어 보내기」·「답장하기」)
    // 곡·이름을 미리 채운 카드 만들기 폼이 숨지 않도록 create 탭을 자동으로 연다.
    const fromShareLink = !!(songParam || rFrom);
    const hashTab = tabFromHash();
    const startTab = fromShareLink ? 'create' : (hashTab || DEFAULT_TAB);
    const tabOpts = { keepScroll: true };
    if (fromShareLink && hashTab !== 'create' && !legalHashKey()) tabOpts.hash = true;
    setTab(startTab, tabOpts);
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
  // v0.9.3: 기기별 소리 안내 — 아이폰은 무음 스위치가 웹 소리도 끄지만, 안드로이드 무음은 미디어 소리를 끄지 않는다(폴드7 실기기 확인)
  (function setSilentText() {
    const el = $('silent-text');
    if (!el) return;
    const ua = navigator.userAgent || '';
    const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/.test(ua);
    el.textContent = isIOS ? '🔇 소리가 안 들리면 아이폰 무음 모드를 꺼 주세요'
      : isAndroid ? '🔊 소리가 안 들리면 미디어 볼륨을 올려 주세요'
      : '🔊 소리가 안 들리면 기기 볼륨을 올려 주세요';
  })();
  const btnViral = $('btn-viral'), btnReply = $('btn-reply'), storyRowEnv = $('story-row-env');
  let micState = null;

  /* ── 스토리 9:16 모드 · 녹화용 깔끔 보기 ── */
  let storyMode = false, cleanMode = false, peekTimer = 0;
  // v1.1.3: 받는 화면 CTA 중복 정리 — 인라인 #cel-cta 가 화면에 들어오면 하단 고정 바를 접는다(스토리·깔끔 모드 예외)
  let ctaInView = false;
  function applyViralBar() {
    const bar = document.querySelector('.viral-bar');
    if (!bar) return;
    bar.hidden = ctaInView && MODE === 'receive' && !document.body.classList.contains('story-mode') && !document.body.classList.contains('clean-mode');
  }
  function setupViralBarObserver() {
    const cta = $('cel-cta');
    if (!cta || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(function (entries) {
      const ent = entries[entries.length - 1];
      ctaInView = !!(ent && ent.isIntersecting);
      applyViralBar();
    }, { rootMargin: '0px 0px -110px 0px', threshold: 0.35 });
    io.observe(cta);
  }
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
    applyViralBar();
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
    applyViralBar();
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

  /* v0.9.0: 무료 샘플 곡의 가사에는 샘플 이름(민준·지민·엄마)이 들어 있다.
     받는 사람과 다른 이름이면 가사 창에서 그 이름을 ‘○○’로 가려, 남의 이름 카드처럼 보이지 않게 한다. */
  function sampleMaskName() {
    if (!R || R.customSong) return '';
    const song = SONGS[R.payload.song];
    if (!song || !song.sample || !song.sampleName) return '';
    return V.callName(song.sampleName) === R.call || song.sampleName === String(R.payload.to || '').trim() ? '' : song.sampleName;
  }
  function maskSample(s) {
    const nm = sampleMaskName();
    return nm ? String(s).split(nm).join('○○') : String(s);
  }
  function lyricPlain(s) { return maskSample(String(s).replace('{name}', R ? R.call : '')); }
  function lyricHtml(s) {
    return esc(maskSample(s)).replace('{name}', '<span class="nm">' + esc(R ? R.call : '') + '</span>');
  }
  /* ── 가사 전체 펼치기/접기 (한 줄 싱크 가사 ↔ 전체 가사) ── */
  function markFullLyric(li) {
    if (!lyricFull) return;
    $$('li:not(.lyric-sample-note)', lyricFull).forEach(function (node, idx) {
      const on = idx === li;
      node.classList.toggle('is-cur', on);
      if (on) node.setAttribute('aria-current', 'true'); else node.removeAttribute('aria-current');
    });
  }
  function buildFullLyrics() {
    if (!lyricFull) return;
    const song = activeSong();
    lyricFull.innerHTML = '';
    if (song.custom) {
      const note = document.createElement('li');
      note.className = 'lyric-sample-note';
      note.textContent = '🎤 이름과 사연이 담긴 AI 맞춤곡이에요 · AI가 만든 노래';
      lyricFull.appendChild(note);
      return;
    }
    if (song.sample) {
      const note = document.createElement('li');
      note.className = 'lyric-sample-note';
      note.setAttribute('aria-hidden', 'false');
      note.textContent = song.free
        ? '🎵 무료 생일 노래 가사예요'
        : sampleMaskName()
          ? '🎵 예시 샘플 가사예요 · 노래 속 ○○ 자리는 샘플 이름이에요'
          : '🎵 예시 샘플 가사예요';
      lyricFull.appendChild(note);
    }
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
      lyricWin.hidden = lyricsOpen; // v0.9.1: 가사 창은 탭 영역만 — 버튼 역할은 아래 「전체 가사 보기」 하나로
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
    const song = activeSong();
    currentLyricIdx = li;
    if (!song.lines || !song.lines.length) {
      // v1.1.0: 유료 맞춤곡은 가사 줄 대신 한 줄 안내
      lyricPrev.textContent = '';
      lyricNext.textContent = '';
      lyricCur.innerHTML = song.custom
        ? ('🎤 <span class="nm">' + esc(R.call) + '</span> 생일을 위해 만든 AI 맞춤곡')
        : '';
      return;
    }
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
    Engine.setSong(activeSong());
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
    if (store.sess('sb_silent_hidden') === '1') { hideSilentBadge(); silentBadge.classList.add('is-gone'); return; }
    silentBadge.classList.remove('is-gone');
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
    lyricCur.innerHTML = (isPoliteCall(call) ? '생일 축하해요, <span class="nm">' : '생일 축하해, <span class="nm">') + esc(call) + '</span>! 🎉';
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
    if (fTitle) fTitle.textContent = V.possessive(p.to) + ' 올해';
    if (fKeyword) fKeyword.textContent = f.keyword;
    if (fColor) fColor.textContent = f.color.name;
    if (fColorDot) fColorDot.style.background = f.color.hex;
    if (fItem) fItem.textContent = f.item;
    if (fNumber) fNumber.textContent = String(f.number);
    if (fMessage) fMessage.textContent = f.message;
    if (fDate) fDate.textContent = dotDate(p.d);
    // v0.3.1: 포춘 카드 아래 ‘이 카드 공유하기’·‘답장하기(나도 만들어 보내기)’ 버튼
    if (btnFortuneReply) {
      const refQ = receiveRefQuery();
      if (p.from) {
        btnFortuneReply.textContent = '💌 ' + p.from + dative(p.from) + ' 답장하기';
        btnFortuneReply.href = replyHref(p, refQ); // v1.1.9: 주소에 발신인 이름 대신 무작위 코드만
      } else {
        btnFortuneReply.textContent = '🎂 나도 만들어 보내기';
        btnFortuneReply.href = './?song=' + encodeURIComponent(p.song) + refQ + '#create';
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

  /* ───────────── v1.1.0: 유료 AI 맞춤곡(cards.song_url) 재생 · 실패 안내 · 트랙 노트 ───────────── */
  function makeCustomSong(payload, url, rev) {
    return {
      id: 'custom-' + String((payload && payload.id) || 'x') + '-' + (rev || 0),
      custom: true, sample: false, free: false, rel: 'AI 맞춤곡', emoji: '🎤',
      name: 'AI 맞춤곡', short: 'AI 맞춤곡', src: url,
      duration: 0, intro: 0.6, activeEnd: 0, lines: [], sampleName: ''
    };
  }
  function activeSong() {
    if (R && R.customSong) return R.customSong;
    return (R && SONGS[R.payload.song]) || SONGS[DEFAULT_SONG];
  }
  function hideSongError() {
    if (R) R.songError = false;
    const box = $('song-error');
    if (box) box.hidden = true;
  }
  function showSongError(reason) {
    if (MODE !== 'receive' || !R || !R.customSong) return;
    R.songError = true;
    const box = $('song-error');
    if (!box) return;
    const desc = $('song-error-desc');
    if (desc) desc.textContent = reason === 'expired'
      ? '맞춤곡 보관 링크가 만료됐어요. 아래 버튼을 누르면 새 링크로 다시 불러와 이어서 들려드려요.'
      : '맞춤곡을 불러오지 못했어요. 보관 링크가 만료됐거나 연결이 잠시 끊겼을 수 있어요. 아래 버튼으로 다시 불러와 주세요.';
    box.hidden = false;
    try { syncReceivePlayerUi(); } catch (e) {}
  }
  async function retryCustomSong() {
    if (MODE !== 'receive' || !R || !R.customSong) return;
    const btn = $('btn-song-retry');
    const label = btn ? btn.textContent : '↻ 다시 불러오기';
    const c = (new URLSearchParams(location.search)).get('c') || '';
    if (btn) { btn.disabled = true; btn.textContent = '다시 불러오는 중…'; }
    try {
      if (!/^[A-Za-z0-9]{8}$/.test(c)) throw new Error('no-short-id');
      const p = await loadShortCard(c);
      if (!p.songUrl) throw new Error('no-song');
      R.songRev = (R.songRev || 0) + 1;
      R.customSong = makeCustomSong(p, p.songUrl, R.songRev);
      R.payload.songUrl = p.songUrl;
      hideSongError();
      Engine.setSong(R.customSong);
      Engine.play({ restart: true });
      showToast('🎤 맞춤곡을 다시 불러왔어요!', 2400);
    } catch (e) {
      showSongError('load');
      showToast('아직 불러오지 못했어요. 잠시 뒤 한 번 더 시도하거나 톡톡으로 알려 주세요', 3200);
    }
    if (btn) { btn.disabled = false; btn.textContent = label || '↻ 다시 불러오기'; }
  }
  function updateTrackNote() {
    if (!R) return;
    const title = $('track-title'), meta = $('track-meta');
    if (title) title.textContent = 'To. ' + toLabel(R.call);
    if (meta) {
      const dur = Engine.duration();
      meta.textContent = dotDate(R.payload.d) + ' · ' + seasonOf(R.payload.d) + (dur > 0 ? ' · ' + fmtTime(dur) : '') + ' · AI 작곡·제작';
    }
  }
  function updateEra() {
    const el = $('cel-era');
    if (!el || !R) return;
    el.textContent = dotDate(R.payload.d) + ' · ' + seasonOf(R.payload.d);
  }

  function enterReceive(payload, opts) {
    opts = opts || {};
    MODE = 'receive';
    const voc = V.resolveCallName(payload.to);
    // v1.1.0: 주문 때 고른 호칭(payload.call)이 있으면 그대로 부른다 (예: 서준님·서준이)
    const picked = clean(payload.call || '').trim().slice(0, 16);
    R = {
      payload: payload, hon: picked ? '' : voc.suffix, call: (picked || voc.call || payload.to), opened: false,
      candlesOut: false, flapCount: 0, fortune: null, fortuneOpen: false, demo: !!opts.demo,
      customSong: null, songRev: 0, songError: false, replyCode: '', replyFrom: ''
    };
    try { SamplePlayer.stop(); } catch (e) {}
    try { MoodPlayer.stop(); } catch (e) {}
    try { closeStoryCard(); } catch (e) {}
    // 다시 들어올 때 이전 봉투 열기 상태가 남지 않도록 초기화
    envelope.classList.remove('opening');
    btnOpen.disabled = false;
    btnOpen.style.opacity = '';
    viewCreate.hidden = true;
    viewReceive.hidden = false;
    ctaInView = false; applyViralBar();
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
    if (silentBadge) {
      silentBadge.classList.add('is-hide');
      // 이번 세션에 이미 닫은 안내는 자리도 차지하지 않는다(처음부터 접힌 채 → 나중에 밀림 없음)
      silentBadge.classList.toggle('is-gone', store.sess('sb_silent_hidden') === '1');
    }
    stageCelebrate.classList.remove('badge-on');

    // 동적 메타 (OG 제목·설명)
    document.title = V.greetingTitle(R.call);
    setMeta('property', 'og:title', V.greetingTitle(R.call));
    setMeta('property', 'og:description', payload.msg
      ? payload.msg + ' — 탭해서 생일 노래 듣기 🎵'
      : '한 번 탭하면 생일 노래와 케이크 카드가 열려요 🎵'); // v0.4.1: 무료 카드는 가사에 이름이 안 들어가므로 '이름을 불러주는' 표현 제거
    setMeta('property', 'og:url', location.href);
    setMeta('name', 'robots', 'noindex,nofollow');
    setMeta('name', 'description', V.possessive(payload.to) + ' 생일을 축하하는 생일 노래 카드예요. 한 번 탭하면 노래와 케이크가 터져요.');

    // 봉투 화면
    envTo.textContent = R.call || payload.to;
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
    // v0.9.0: 받는 사람에게 봉투 화면의 「← 처음 화면으로」는 카드를 잃는 출구라 숨긴다 (샘플 미리보기만 돌아가기 표시).
    //         스토리 화면(9:16) 버튼도 봉투를 연 뒤 축하 화면에서만 보인다.
    if (envBack) { envBack.hidden = !isDemo; envBack.textContent = '← 샘플 고르기로 돌아가기'; }
    if (storyRowEnv) storyRowEnv.hidden = true;

    // 축하 화면
    celTitle.innerHTML = esc(R.call) + ', <br>' + (isPoliteCall(R.call) ? '생일 축하해요!' : '생일 축하해!');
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
      celPolaroidName.textContent = R.call + ' ♥';
      celPolaroidDate.textContent = pdate;
    } else {
      celPolaroid.hidden = true;
      celPolaroidImg.removeAttribute('src');
    }
    if (hasFilmbox) {
      celFilmbox.hidden = false;
      celFilmboxImg.src = payload.photo;
      celFilmboxCap.innerHTML = 'HAPPY BIRTHDAY, ' + esc(R.call) + '<em>' + pdate + '</em>';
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
    const refQ = isDemo ? '' : receiveRefQuery();
    btnViral.href = isDemo ? './#create' : ('./?song=' + encodeURIComponent(payload.song) + refQ + '#create');
    // v0.9.0: 하단 고정 바에 「답장하기」·「나도 만들기」를 나란히 둔다 (보낸 사람이 있을 때만 답장)
    const canReply = !isDemo && !!payload.from;
    btnViral.textContent = canReply ? '🎂 나도 만들기' : '🎂 나도 만들어 보내기';
    if (btnReply) {
      btnReply.hidden = !canReply;
      if (canReply) {
        btnReply.textContent = '💌 ' + payload.from + dative(payload.from) + ' 답장';
        btnReply.href = replyHref(payload, refQ); // v1.1.9: 주소에 발신인 이름 대신 무작위 코드만
      }
    }

    // v1.1.0: 유료 주문에 맞춤곡이 붙어 있으면(cards.song_url → songUrl) 샘플 대신 그 곡을 쓴다
    hideSongError();
    if (payload.songUrl && CUSTOM_SONG_RE.test(payload.songUrl)) {
      R.customSong = makeCustomSong(payload, payload.songUrl, 0);
    }

    // 샘플 곡 안내 (지금 흐르는 곡은 샘플 · 유료 AI 맞춤곡에서는 이름·사연이 가사에)
    const curSong = SONGS[payload.song] || SONGS.lover;
    if (celAiNote) {
      if (R.customSong) {
        celAiNote.innerHTML = '🎤 지금 흐르는 곡은 <b>' + esc(R.call) + '</b>' + (V.hasBatchim(R.call) ? '을' : '를') + ' 위해 만든 <b>AI 맞춤곡</b>이에요. (AI가 만든 노래)';
      } else if (curSong.id === 'helium') {
        celAiNote.innerHTML = '🎈 지금 흐르는 곡은 <b>헬륨가스 보컬 18초 미리듣기 샘플</b>이에요. 유료 <b>AI 맞춤곡</b>(라이트 2,900원부터)에서는 <b>“' + esc(R.call) + '”부터 이름과 사연이 커스텀으로 들어가요.</b>';
      } else if (curSong.free) {
        celAiNote.innerHTML = '🎵 지금 흐르는 곡은 <b>무료 생일 노래</b>예요. 유료 <b>AI 맞춤곡</b>에서는 <b>“' + esc(R.call) + '”부터 이름과 사연이 커스텀으로 들어가요.</b> (생성형 AI 제작)';
      } else if (curSong.sample) {
        celAiNote.innerHTML = '🎵 지금 흐르는 곡은 <b>샘플 곡</b>이에요. 유료 <b>AI 맞춤곡</b>에서는 <b>“' + esc(R.call) + '”부터 이름과 사연이 커스텀으로 들어가요.</b> (생성형 AI 제작)';
      } else {
        celAiNote.textContent = '🎵 노래와 가사는 생성형 AI로 만든 템플릿이에요. 받는 사람 이름은 제목과 가사에 담겨요.';
      }
    }

    // v1.1.0: 맞춤곡이면 MP3 저장 링크·트랙 노트를 세팅한다
    // v1.1.2: MP3 다운로드는 프리미엄(주문 티어 premium) 전용 — 라이트·스탠다드·티어 미확인 카드는 링크를 내보이지 않는다
    const dl = $('link-song-dl');
    if (dl) {
      if (R.customSong && payload.tier === 'premium') {
        dl.setAttribute('download', String(payload.to || '생일').replace(/[\\/:*?"<>|]/g, '').slice(0, 12) + dative(payload.to || '') + '_생일부르밍.mp3');
        setLinkAnchor(dl, R.customSong.src);
      } else {
        dl.removeAttribute('download');
        setLinkAnchor(dl, '');
      }
    }
    updateTrackNote();
    updateEra();
    updateReceiveCta(payload, isDemo, canReply);

    // 오디오 미리 로드 (재생은 봉투 열기 탭에서)
    Engine.setSong(activeSong());
  }

  /* ───────────── v1.1.2: 받는 화면 — 감동 다음 행동 CTA(답장 · 나도 만들기) + 카드 보관 만료일 ───────────── */
  function fmtKoreanDate(v) {
    const d = v instanceof Date ? v : new Date(v);
    if (isNaN(d.getTime())) return '';
    try { return d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' }); }
    catch (e) { return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; }
  }
  function updateReceiveCta(payload, isDemo, canReply) {
    const reply = $('cel-cta-reply'), make = $('cel-cta-make'), k = $('cel-cta-k'), exp = $('cel-expiry');
    const refQ = isDemo ? '' : receiveRefQuery();
    const makeHref = isDemo ? './#create' : ('./?song=' + encodeURIComponent(payload.song) + refQ + '#create');
    if (make) { make.href = makeHref; make.textContent = '🎂 나도 만들어 보내기'; }
    if (reply) {
      reply.hidden = !canReply;
      if (canReply) {
        reply.textContent = '💌 ' + payload.from + dative(payload.from) + ' 답장하기';
        reply.href = replyHref(payload, refQ); // v1.1.9: 주소에 발신인 이름 대신 무작위 코드만
      } else { reply.removeAttribute('href'); }
    }
    if (k) k.textContent = canReply ? ('🎁 ' + payload.from + dative(payload.from) + ' 답장하거나, 나도 만들어 보내 보세요') : '🎁 마음이 닿았다면, 이 카드처럼 나도 만들어 보내 보세요';
    if (exp) {
      const d = payload.expiresAt ? new Date(payload.expiresAt) : null;
      if (d && !isNaN(d.getTime()) && !isDemo) {
        const years = (d.getTime() - Date.now()) / (365.25 * 86400000);
        exp.textContent = years >= 20
          ? '🗓️ 이 카드는 영구 보관으로 열려 있어요'
          : ('🗓️ 이 카드는 ' + fmtKoreanDate(d) + '까지 보관돼요 · 그 뒤에는 자동으로 지워져요');
        exp.hidden = false;
      } else { exp.textContent = ''; exp.hidden = true; }
    }
  }

  /* v0.9.0: 폴라로이드·필름 사진을 누르면 고화질(짧은 링크는 1080px) 사진을 크게 보여 준다 */
  function openPhotoLightbox(src) {
    const box = $('photo-lightbox'), img = $('photo-lightbox-img');
    if (!box || !img || !src) return;
    img.src = src;
    box.hidden = false;
    const c = $('btn-photo-lightbox-close');
    if (c) { try { c.focus(); } catch (e) {} }
  }
  function closePhotoLightbox() {
    const box = $('photo-lightbox');
    if (box && !box.hidden) { box.hidden = true; }
  }

  /* ───────────── v1.1.0: 인스타 스토리용 9:16 카드 (1080×1920 PNG) ─────────────
     받는 분 이름·대표 가사 한 줄만 담고, 사연은 기본으로 숨긴다(체크하면 포함).
     외부 이미지 없이 canvas 로만 그려서 CSP·오프라인에서도 동작한다. */
  const STORY_THEMES = {
    ruby: { bg1: '#390714', bg2: '#7a1030', bg3: '#c0184a', ink: '#fff3ea', soft: 'rgba(255,243,234,.76)', accent: '#ffd166', accent2: '#ff8fae', card: 'rgba(255,255,255,.10)', line: 'rgba(255,255,255,.24)' },
    cream: { bg1: '#fff3e2', bg2: '#ffe4c6', bg3: '#ffd2ab', ink: '#4a2c18', soft: 'rgba(74,44,24,.70)', accent: '#d9563b', accent2: '#e88a3c', card: 'rgba(255,255,255,.62)', line: 'rgba(120,70,30,.18)' },
    gold: { bg1: '#070c1f', bg2: '#121a3c', bg3: '#2a2f63', ink: '#fdf3d8', soft: 'rgba(253,243,216,.74)', accent: '#f6c86a', accent2: '#ffe6a8', card: 'rgba(255,255,255,.07)', line: 'rgba(246,200,106,.30)' },
    drift: { bg1: '#05010f', bg2: '#140433', bg3: '#3a0a5e', ink: '#f5f1ff', soft: 'rgba(245,241,255,.76)', accent: '#31f2ff', accent2: '#ff2ea6', card: 'rgba(255,255,255,.07)', line: 'rgba(49,242,255,.34)' },
    cake: { bg1: '#fff6ee', bg2: '#ffe6d6', bg3: '#f8cfc8', ink: '#5a2c2a', soft: 'rgba(90,44,42,.74)', accent: '#e0707f', accent2: '#ffb98a', card: 'rgba(255,255,255,.55)', line: 'rgba(200,120,100,.24)' }
  };
  function closeStoryCard() {
    const m = $('storycard-modal');
    if (m && !m.hidden) { m.hidden = true; closeDialog(m); }
    if (document.body.style.overflow === 'hidden' && MODE === 'receive') document.body.style.overflow = '';
  }
  function ensureStoryFonts() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    const need = '생일 축하해! 이름';
    return Promise.all([
      document.fonts.load('800 152px "Pretendard Variable"', need).catch(function () { return null; }),
      document.fonts.load('600 54px "Pretendard Variable"', need).catch(function () { return null; })
    ]).catch(function () { return null; });
  }
  async function openStoryCard() {
    if (MODE !== 'receive' || !R) return;
    const m = $('storycard-modal');
    if (!m) return;
    const chk = $('chk-storycard-msg');
    if (chk) chk.checked = false; // 기본: 사연 숨김 — 제목만
    m.hidden = false;
    document.body.style.overflow = 'hidden';
    openDialog(m);
    drawStoryCard();
    try { await ensureStoryFonts(); drawStoryCard(); } catch (e) {}
  }
  function storyLyricLine() {
    if (!R) return '';
    const song = activeSong();
    if (song.custom) return 'AI가 만든 ' + R.call + ' 생일 맞춤곡';
    if (song.lines && song.lines.length) {
      const nm = sampleMaskName();
      const line = nm ? String(song.lines[0]).split(nm).join('○○') : String(song.lines[0]);
      return line.split('{name}').join(R.call);
    }
    return song.quote || '';
  }
  function storyCardFileName() {
    const nm = String((R && R.payload && R.payload.to) || '생일').replace(/[\\/:*?"<>|]/g, '').slice(0, 12) || '생일';
    return nm + '_생일부르밍_스토리.png';
  }
  function wrapCanvasText(g, text, maxW) {
    // 한국어는 단어 경계가 애매해 글자 단위로 줄바꿈한다
    const out = [];
    const paras = String(text || '').split('\n');
    for (let li = 0; li < paras.length; li++) {
      const s = paras[li];
      if (!s) { out.push(''); continue; }
      let cur = '';
      for (let i = 0; i < s.length; i++) {
        const ch = s.charAt(i);
        if (cur && g.measureText(cur + ch).width > maxW) { out.push(cur); cur = ch; }
        else cur += ch;
      }
      if (cur) out.push(cur);
    }
    return out;
  }
  function roundRectPath(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }
  function drawStoryCard() {
    if (!R) return;
    const cvs = $('storycard-canvas');
    if (!cvs || !cvs.getContext) return;
    const g = cvs.getContext('2d');
    const W = 1080, H = 1920;
    const th = STORY_THEMES[R.payload.theme] || STORY_THEMES.ruby;
    const FONT = '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    const showMsg = !!($('chk-storycard-msg') && $('chk-storycard-msg').checked && R.payload.msg);
    const bg = g.createLinearGradient(0, 0, W * 0.9, H);
    bg.addColorStop(0, th.bg1); bg.addColorStop(0.55, th.bg2); bg.addColorStop(1, th.bg3);
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(W * 0.82, H * 0.12, 20, W * 0.82, H * 0.12, W * 0.8);
    glow.addColorStop(0, th.accent2); glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.save(); g.globalAlpha = 0.26; g.fillStyle = glow; g.fillRect(0, 0, W, H); g.restore();
    g.save();
    for (let i = 0; i < 42; i++) {
      const x = (i * 397) % W, y = (i * 811) % H;
      g.globalAlpha = 0.10 + ((i * 7) % 10) * 0.035;
      g.fillStyle = i % 5 === 0 ? th.accent : '#ffffff';
      g.beginPath(); g.arc(x, y, 2 + (i % 4), 0, Math.PI * 2); g.fill();
    }
    g.restore();
    g.strokeStyle = th.line; g.lineWidth = 3;
    roundRectPath(g, 70, 86, W - 140, H - 172, 44); g.stroke();

    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = th.soft; g.font = '700 42px ' + FONT;
    g.fillText('🎂 생일부르밍', W / 2, 190);
    g.font = '600 28px ' + FONT;
    g.fillText('BIRTHDAY SONG CARD', W / 2, 252);

    g.fillStyle = th.ink; g.font = '700 74px ' + FONT;
    g.fillText('To. ' + R.call, W / 2, 500);
    g.fillStyle = th.ink; g.font = '800 152px ' + FONT;
    g.fillText('생일', W / 2, 740);
    g.fillStyle = th.accent; g.fillText('축하해!', W / 2, 910);

    let y = showMsg ? 1040 : 1130;
    if (showMsg) {
      g.fillStyle = th.ink; g.font = '600 50px ' + FONT;
      const lines = wrapCanvasText(g, R.payload.msg, W - 300).slice(0, 3);
      for (let i = 0; i < lines.length; i++) g.fillText(lines[i], W / 2, y + i * 66);
      y += lines.length * 66 + 36;
    }
    const lyric = storyLyricLine();
    if (lyric) {
      g.font = '700 48px ' + FONT;
      const llines = wrapCanvasText(g, '“' + lyric + '”', W - 300).slice(0, 2);
      const boxH = llines.length * 66 + 66;
      const bx = 140, bw = W - 280, by = y;
      g.fillStyle = th.card; roundRectPath(g, bx, by, bw, boxH, 34); g.fill();
      g.strokeStyle = th.line; g.lineWidth = 2; g.stroke();
      g.fillStyle = th.ink;
      for (let i = 0; i < llines.length; i++) g.fillText(llines[i], W / 2, by + 50 + i * 66);
      y = by + boxH;
    }
    if (R.payload.from) {
      g.fillStyle = th.soft; g.font = '700 52px ' + FONT;
      g.fillText('From. ' + R.payload.from, W / 2, Math.min(y + 110, 1520));
    }
    g.fillStyle = th.soft; g.font = '600 38px ' + FONT;
    g.fillText(dotDate(R.payload.d) + ' · ' + seasonOf(R.payload.d), W / 2, 1624);
    g.fillStyle = th.ink; g.font = '700 38px ' + FONT;
    g.fillText('AI가 만든 생일 노래 · 생일부르밍', W / 2, 1700);
  }
  function storyCardBlob() {
    return new Promise(function (resolve) {
      const cvs = $('storycard-canvas');
      if (!cvs || !cvs.toBlob) { resolve(null); return; }
      try { cvs.toBlob(function (b) { resolve(b); }, 'image/png'); } catch (e) { resolve(null); }
    });
  }
  function saveStoryCard() {
    storyCardBlob().then(function (blob) {
      if (!blob) { showToast('스토리 카드를 만들지 못했어요. 다시 시도해 주세요', 2600); return; }
      try {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = storyCardFileName();
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
        showToast('📥 스토리 카드를 저장했어요! 사진 앱에서 스토리에 올려 보세요', 3200);
      } catch (e) { showToast('이미지를 저장하지 못했어요. 화면을 길게 눌러 저장해 주세요', 2600); }
    });
  }
  async function shareStoryCard() {
    const blob = await storyCardBlob();
    if (blob && typeof window.File === 'function' && navigator.canShare) {
      try {
        const file = new window.File([blob], storyCardFileName(), { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: V.greetingShare(R.call), text: '생일부르밍' });
          return;
        }
      } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const ok = await copyText(location.href);
    showToast(ok ? '카드 링크를 복사했어요! ‘이미지로 저장’으로 스토리 카드를 저장해 함께 올려 보세요' : '이 기기에서는 ‘이미지로 저장’을 눌러 사진 앱에 저장한 뒤 스토리에 올려 주세요', 3400);
  }
  function bindReceiveEvents() {
    btnOpen.addEventListener('click', onOpenTap);
    [celPolaroidImg, celFilmboxImg].forEach(function (im) {
      if (!im) return;
      im.style.cursor = 'zoom-in';
      im.setAttribute('tabindex', '0');
      im.setAttribute('role', 'button');
      im.setAttribute('aria-label', '사진 크게 보기');
      const open = function (e) { if (e) { e.stopPropagation(); } if (im.getAttribute('src')) openPhotoLightbox(im.getAttribute('src')); };
      im.addEventListener('click', open);
      im.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } });
    });
    const lb = $('photo-lightbox');
    if (lb) lb.addEventListener('click', closePhotoLightbox);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePhotoLightbox(); });
    const storyExit = $('btn-story-exit');
    if (storyExit) storyExit.addEventListener('click', function () { setStoryMode(false); });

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
      const title = R ? (V.possessive(R.payload.to) + ' 생일 카드가 도착했어요! 🎂') : '생일부르밍';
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
    }
    if (lyricToggle) lyricToggle.addEventListener('click', toggleLyrics);
    if (lyricFull) lyricFull.addEventListener('click', toggleLyrics);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && fortuneModal && !fortuneModal.hidden) closeFortune();
    });

    // v1.1.0: 맞춤곡 재생 실패 → 다시 불러오기
    const btnSongRetry = $('btn-song-retry');
    if (btnSongRetry) btnSongRetry.addEventListener('click', retryCustomSong);

    // v1.1.0: 인스타 스토리용 9:16 카드
    const btnStoryCard = $('btn-storycard');
    if (btnStoryCard) btnStoryCard.addEventListener('click', openStoryCard);
    const scModal = $('storycard-modal');
    if (scModal) scModal.addEventListener('click', function (e) { if (e.target.closest('[data-close]') || e.target === scModal) closeStoryCard(); });
    const chkStoryMsg = $('chk-storycard-msg');
    if (chkStoryMsg) chkStoryMsg.addEventListener('change', function () { drawStoryCard(); });
    const btnStorySave = $('btn-storycard-save');
    if (btnStorySave) btnStorySave.addEventListener('click', saveStoryCard);
    const btnStoryShare = $('btn-storycard-share');
    if (btnStoryShare) btnStoryShare.addEventListener('click', shareStoryCard);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && scModal && !scModal.hidden) closeStoryCard();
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
        // v1.1.0: 트랙 노트에 실제 길이(길이를 알게 되면) 반영 — 맞춤곡은 로딩 전까지 길이가 0이다
        const tm = $('track-meta');
        if (tm && R && dur > 0 && tm.textContent.indexOf(fmtTime(dur)) === -1) updateTrackNote();
      }
    },
    onLine: function (li) {
      if (MODE === 'receive' && R && activeSong().lines && activeSong().lines.length) fillLyric(li);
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
    onUnavailable: function (reason) {
      showSongError(reason || 'load');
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
  /* v1.0.0: 유입 경로 ?ref= (소문자·숫자·_-, 16자 이내)를 기억해 주문 메모에 적는다. 서버 집계는 없다.
     v1.1.3: 탭을 닫아도 30일까지 유지(localStorage) + 받는 화면의 「답장·나도 만들기」 링크로 유입을 이어 붙인다(P2-8) */
  const REF_RE = /^[a-z0-9_-]{1,16}$/;
  const REF_KEY = 'sb_ref_ls';
  function readRef() {
    try {
      const r = (new URLSearchParams(location.search).get('ref') || '').trim();
      if (REF_RE.test(r)) {
        sessionStorage.setItem('sb_ref', r);
        localStorage.setItem(REF_KEY, JSON.stringify({ r: r, t: Date.now() }));
        return r;
      }
      const s = sessionStorage.getItem('sb_ref');
      if (s && REF_RE.test(s)) return s;
      const saved = JSON.parse(localStorage.getItem(REF_KEY) || 'null');
      if (saved && REF_RE.test(saved.r || '') && (Date.now() - (saved.t || 0)) < 30 * 86400000) {
        sessionStorage.setItem('sb_ref', saved.r);
        return saved.r;
      }
      return '';
    } catch (e) { return ''; }
  }
  // v1.1.3: 받는 화면 → 「답장·나도 만들기」로 유입을 이어 붙인다 — 이 카드의 짧은 링크 id 를 card_<id> 로
  function receiveRefQuery() {
    try {
      if (!R || R.demo) return '';
      const c = (new URLSearchParams(location.search)).get('c') || '';
      if (/^[A-Za-z0-9]{8}$/.test(c)) return '&ref=' + encodeURIComponent('card_' + c.toLowerCase());
      const r = readRef();
      if (r) return '&ref=' + encodeURIComponent(r);
    } catch (e) {}
    return '';
  }
  function parseEntry() {
    readRef();
    const q = new URLSearchParams(location.search);
    // v1.1.8: 내 기기 미리보기 — 주소의 무작위 코드로 이 브라우저 세션 저장소에서만 내용을 찾는다
    const preview = q.get('preview');
    if (preview) {
      const pp = readPreview(preview);
      if (pp) return { mode: 'receive', payload: pp, demo: true };
      return { mode: 'preview_missing' };
    }
    const demo = q.get('demo');
    if (demo) {
      try {
        const p = JSON.parse(b64urlDecode(demo));
        if (p && p.to) return { mode: 'receive', payload: mergeDemoLocal(normalizePayload(p)), demo: true };
      } catch (e) { /* 잘못된 데모 링크는 만들기 모드로 */ }
    }
    const c = q.get('c');
    if (c && /^[A-Za-z0-9]{8}$/.test(c)) return { mode: 'short', c: c };
    const card = q.get('card');
    if (card) {
      try {
        const p = JSON.parse(b64urlDecode(card));
        if (p && p.to) return { mode: 'receive', payload: normalizePayload(p) };
      } catch (e) { /* 잘못된 링크 */ }
      // v0.9.0: card 파라미터가 망가졌으면 ?to= 가 없을 때 「카드를 열 수 없어요」 안내를 띄운다
      if (!q.get('to')) return { mode: 'broken', reason: 'card' };
    }
    if (q.get('to')) {
      return {
        mode: 'receive',
        payload: normalizePayload({
          id: '', to: q.get('to'), from: q.get('from') || '', msg: q.get('msg') || '',
          song: q.get('song') || DEFAULT_SONG, theme: q.get('theme') || 'ruby',
          birth: q.get('birth') || '', tag: q.get('tag') || '',
          photo: q.get('photo') || '', photoStyle: q.get('photoStyle') || '', d: q.get('d') || ''
        })
      };
    }
    // v1.1.9: 답장 링크 — 주소에는 무작위 코드(?reply=)만 있고 발신인 이름은 세션 저장소에서 찾는다
    const reply = q.get('reply') || '';
    let replyFrom = '', replyMissing = false;
    if (reply) {
      replyFrom = readReplyName(reply);
      if (!replyFrom) replyMissing = true;
    }
    return { mode: 'create', song: q.get('song'), replyFrom: replyFrom, replyMissing: replyMissing };
  }

  /* v0.9.0: 짧은 링크 로딩 뼈대 · 열 수 없는 카드 안내 */
  function setCardLoading(on) {
    document.body.classList.toggle('is-loading-card', !!on);
    const el = $('card-loading');
    if (el) el.hidden = !on;
  }
  let pendingShortRetry = ''; // v1.1.3: 일시 오류로 카드를 못 열었을 때 [↻ 다시 불러오기]용 ?c= 코드
  function showCardError(reason, retryCode) {
    const el = $('card-error'), txt = $('card-error-txt'), retry = $('btn-card-error-retry');
    const transient = reason === 'short_net';
    if (txt) {
      txt.textContent = transient
        ? '지금 연결이 잠시 원활하지 않아 카드를 불러오지 못했어요. 보관 기간이 지난 카드가 아닐 수 있으니 아래 [↻ 다시 불러오기]를 눌러 주세요.'
        : (reason === 'short'
          ? '보관 기간(90일)이 지났거나 지워진 카드일 수 있어요. 보낸 분께 링크를 다시 받아 주세요.'
          : '링크가 중간에 잘렸거나 망가진 것 같아요. 보낸 분께 링크를 다시 받아 주세요.');
    }
    pendingShortRetry = transient ? String(retryCode || '') : '';
    if (retry) retry.hidden = !(transient && pendingShortRetry);
    // 같은 오류 주소가 새로고침·재공유되지 않도록 주소를 정리한다
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    if (el) el.hidden = false;
    document.body.classList.add('card-error-on');
    const btn = (transient && pendingShortRetry && retry) ? retry : $('btn-card-error-home');
    if (btn) { try { btn.focus(); } catch (e) {} }
  }
  function hideCardError() {
    const el = $('card-error');
    if (el) el.hidden = true;
    document.body.classList.remove('card-error-on');
  }
  // v1.1.3: 일시 오류 카드 링크를 같은 ?c= 코드로 다시 불러온다(주소를 정리했어도 코드는 기억)
  function retryShortCardFromError() {
    const c = pendingShortRetry;
    if (!c) return;
    const btn = $('btn-card-error-retry');
    if (btn) { btn.disabled = true; btn.textContent = '불러오는 중…'; }
    hideCardError();
    setCardLoading(true);
    loadShortCard(c).then((p) => {
      setCardLoading(false);
      pendingShortRetry = '';
      if (btn) { btn.disabled = false; btn.textContent = '↻ 다시 불러오기'; }
      try { history.replaceState(null, '', location.pathname + '?c=' + encodeURIComponent(c)); } catch (e) {}
      enterReceive(p, {});
    }).catch((err) => {
      setCardLoading(false);
      if (btn) { btn.disabled = false; btn.textContent = '↻ 다시 불러오기'; }
      const st = err && err.status;
      const permanent = st === 400 || st === 404;
      enterCreate(null, '');
      showCardError(permanent ? 'short' : 'short_net', permanent ? '' : c);
    });
  }

  function route() {
    hideCardError();
    const entry = parseEntry();
    if (entry.mode === 'short') {
      setCardLoading(true);
      loadShortCard(entry.c).then((p) => {
        setCardLoading(false);
        enterReceive(p, {});
      }).catch((err) => {
        setCardLoading(false);
        enterCreate(null, '');
        // v1.1.3: 404·400만 「보관 만료·잘못된 링크」 — 그 밖(네트워크·429·5xx·시간초과)은 일시 오류로 다시 불러오기
        const st = err && err.status;
        const permanent = st === 400 || st === 404;
        showCardError(permanent ? 'short' : 'short_net', permanent ? '' : entry.c);
      });
      return;
    }
    if (entry.mode === 'broken') {
      enterCreate(null, '');
      showCardError(entry.reason);
      return;
    }
    if (entry.mode === 'preview_missing') {
      // 다른 기기·다른 탭에서 열었거나 탭을 닫아 저장된 미리보기가 없어진 경우 — 카드 내용은 아무것도 보여 주지 않는다
      try { history.replaceState(null, '', location.pathname + '#create'); } catch (e) {}
      enterCreate(null, '');
      showToast('이 미리보기는 만든 브라우저에서만 볼 수 있어요. [샘플 곡으로 카드 미리보기]를 다시 눌러 주세요.', 4200);
      return;
    }
    if (entry.mode === 'receive') enterReceive(entry.payload, { demo: !!entry.demo });
    else enterCreate(entry.song, entry.replyFrom, { replyMissing: entry.replyMissing });
  }

  function init() {
    const errHome = $('btn-card-error-home');
    if (errHome) errHome.addEventListener('click', function () { pendingShortRetry = ''; hideCardError(); setTab('hear', { hash: true }); window.scrollTo(0, 0); });
    const errRetry = $('btn-card-error-retry');
    if (errRetry) errRetry.addEventListener('click', retryShortCardFromError);
    buildLoveFields();
    bindCreateEvents();
    bindReceiveEvents();
    setupViralBarObserver();
    renderTierTotals(); // v1.1.10: 티어+1년 연장 조합 총액 한 줄·스마트스토어 옵션 표를 코드 가격 값으로 채운다
    renderPayModal(DEFAULT_PAY_TIER); // v0.8.0: 모달을 열기 전 스마트스토어 링크·티어·합계를 미리 그려 둔다 (v1.1.2: 시작 티어 = 라이트)
    setCreateUiMode(readCreateUiMode(), { silent: true }); // v1.1.9: 첫 진입은 1분 간편 모드(상세 옵션 접힘)
    route();
    handleLegalHash(); // v0.7.0: #terms · #privacy · #refund 해시로 약관/정책 모달 바로 열기
    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('popstate', onPopState);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
