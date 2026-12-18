/* ══════════════════════════════════════════════════════════════════
   생일부르밍 v0.1 · app.js
   백엔드 없이 URL 파라미터(Base64) 로만 동작하는 생일 노래 카드 앱
   - 만들기 모드 : 이름·사연·템플릿 곡·테마 → 미리듣기 → 선물 링크
   - 받는 사람 모드 : ?card=… 또는 ?to=… 로 진입 → 1탭 봉투 열기
   - 오디오 : 사전 생성한 템플릿 MP3 + Web Speech API 이름 TTS
              (MP3 로드 실패 시 Web Audio API '생일 축하' 멜로디 폴백)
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
  function hasBatchim(str) {
    // 끝의 문장부호·공백은 무시하고 마지막 한글 음절로 받침 유무를 판단 (영문·기타 문자는 받침 없음으로 "야")
    const s = String(str || '').trim().replace(/[^0-9A-Za-z\uAC00-\uD7A3]+$/g, '');
    if (!s) return false;
    const c = s.charCodeAt(s.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return false;
    return ((c - 0xAC00) % 28) !== 0;
  }
  // 이름을 다정하게 부르는 호칭: 받침 있음 지민·민준 → "아" / 받침 없음 수아·현우·Mia → "야"
  function honorificFor(name) { return hasBatchim(name) ? '아' : '야'; }
  function callName(name) {
    // 끝의 문장부호·기호는 떼고 호칭을 붙인다 (예: "지민!" → "지민아", "Mia~" → "Mia야")
    const n = String(name || '').trim().replace(/[^0-9A-Za-z\uAC00-\uD7A3]+$/g, '');
    return n ? n + honorificFor(n) : '';
  }
  // 이/가 조사: 수아 → 수아가 / 지훈 → 지훈이
  function josaIga(name) { return hasBatchim(name) ? '이' : '가'; }

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }
  function clean(v) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ''); }
  function randomId() {
    const a = new Uint8Array(6);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.from(a, (b) => (b % 36).toString(36)).join('');
  }
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    raw(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    rawSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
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

  /* ───────────── 템플릿 곡 정의 ───────────── */
  const SONGS = {
    acoustic: {
      id: 'acoustic',
      name: '따뜻한 어쿠스틱 팝',
      short: '어쿠스틱 팝',
      src: 'audio/template-acoustic.mp3',
      duration: 81.68,
      intro: 1.2,
      activeEnd: 78.9,
      nameCues: [4, 12],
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
      nameCues: [4, 12],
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
  const SONG_IDS = ['acoustic', 'musicbox'];
  const THEME_IDS = ['ruby', 'cream', 'gold', 'drift'];
  const THEME_NAMES = { ruby: '루비 파티', cream: '포근 크림', gold: '미드나잇 골드', drift: '미드나잇 드리프트' };
  const BAD_WORDS = ['시발', '씨발', 'ㅅㅂ', '병신', '좆', '개새끼', '애미', '느금'];

  /* ══════════════════════════════════════════════════════════════════
     오디오 엔진 (MP3 + TTS 네임드롭 + Web Audio 폴백)
     ══════════════════════════════════════════════════════════════════ */
  const Engine = (function () {
    const audio = $('player');
    let cur = null;
    let cb = {};
    let rafId = 0;
    let lastLine = -2;
    let playedCues = {};
    let nameInfo = { to: '', hon: '' };
    let wantPlay = false;
    let failedIds = {};
    let usingFallback = false;
    let fb = null; // { ctx, master, startedAt, melodyDur, totalDur, playing }
    let introTimer = 0;

    audio.preload = 'auto';

    /* ── Web Speech API 한국어 이름 TTS ── */
    let voices = [];
    const hasSpeech = ('speechSynthesis' in window) && (typeof window.SpeechSynthesisUtterance === 'function');
    function loadVoices() {
      if (!hasSpeech) return;
      try { voices = window.speechSynthesis.getVoices() || []; } catch (e) { voices = []; }
    }
    function pickKoVoice() {
      if (!hasSpeech) return null;
      if (!voices.length) loadVoices();
      const ko = voices.filter((v) => /^ko/i.test(v.lang || ''));
      if (!ko.length) return null;
      return ko.find((v) => /Google|여성|Female|Heami|Yuna/i.test(v.name || '')) || ko[0];
    }
    if (hasSpeech) {
      loadVoices();
      try { window.speechSynthesis.addEventListener('voiceschanged', loadVoices); } catch (e) {}
    }
    function duckAudio() {
      try { audio.volume = 0.36; } catch (e) {}
      return setTimeout(() => { try { if (!usingFallback && wantPlay) audio.volume = 1; } catch (e) {} }, 2400);
    }
    function speakName(text) {
      if (!hasSpeech || !text) return;
      let utter;
      try {
        utter = new window.SpeechSynthesisUtterance(text);
        utter.lang = 'ko-KR';
        utter.rate = 0.98;
        utter.pitch = 1.06;
        utter.volume = 1;
        const v = pickKoVoice();
        if (v) utter.voice = v;
        utter.onend = () => { try { if (!usingFallback) audio.volume = 1; } catch (e) {} };
        utter.onerror = utter.onend;
        duckAudio();
        const synth = window.speechSynthesis;
        if (synth.speaking || synth.pending) {
          synth.cancel();
          setTimeout(() => { try { synth.speak(utter); } catch (e) {} }, 70);
        } else {
          synth.speak(utter);
        }
      } catch (e) { /* TTS 미지원 기기에서는 조용히 건너뜀 */ }
    }
    function introSpeechText() {
      const base = nameInfo.to ? callName(nameInfo.to) : '';
      return base ? base + ', 생일 축하해!' : '생일 축하해!';
    }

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
        if (!usingFallback && cur.nameCues.indexOf(li) !== -1 && !playedCues[li]) {
          playedCues[li] = true;
          if (nameInfo.to) speakName(callName(nameInfo.to) + '!');
        }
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

    function setSong(songId, info) {
      cur = SONGS[songId] || SONGS.acoustic;
      if (info) nameInfo = { to: info.to || '', hon: info.hon || (info.to ? honorificFor(info.to) : '') };
      if (audio.dataset.song !== cur.id) {
        audio.dataset.song = cur.id;
        audio.src = cur.src;
        try { audio.load(); } catch (e) {}
      }
      lastLine = -2;
      playedCues = {};
      usingFallback = false;
      fbNodesPaused = false;
      if (fb) fb.playing = false;
      stopFbNodes();
    }
    function setName(info) {
      if (info) nameInfo = { to: info.to || '', hon: info.hon || (info.to ? honorificFor(info.to) : '') };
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
    function sayIntro() { if (hasSpeech) speakName(introSpeechText()); }
    function play(opts) {
      opts = opts || {};
      if (!cur) return;
      clearTimeout(introTimer);
      wantPlay = true;
      if (opts.restart) { lastLine = -2; playedCues = {}; }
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
        scheduleIntro(opts.speakIntro);
        return;
      }
      try { if (opts.restart) audio.currentTime = 0; } catch (e) {}
      try { audio.volume = (typeof opts.startVolume === 'number' ? opts.startVolume : 1); } catch (e) {}
      const p = audio.play();
      if (p && p.then) {
        p.then(() => { startLoop(); }).catch((err) => {
          if (audio.error || failedIds[cur.id]) { startFallback(); scheduleIntro(opts.speakIntro); }
          else cb.onBlocked && cb.onBlocked(err);
        });
      }
      startLoop();
      scheduleIntro(opts.speakIntro);
    }
    function scheduleIntro(speakIntro) {
      if (!speakIntro || !hasSpeech) return;
      introTimer = setTimeout(() => { if (wantPlay && isPlaying()) speakName(introSpeechText()); }, 240);
    }
    function pause() {
      wantPlay = false;
      clearTimeout(introTimer);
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
      if (audio.ended) { try { audio.currentTime = 0; } catch (e) {} lastLine = -2; playedCues = {}; }
      const p = audio.play();
      if (p && p.then) p.catch((err) => { if (audio.error) startFallback(); else cb.onBlocked && cb.onBlocked(err); });
      startLoop();
    }
    function stop() {
      wantPlay = false;
      clearTimeout(introTimer);
      stopLoop();
      try { audio.pause(); audio.currentTime = 0; } catch (e) {}
      if (fb) { fb.playing = false; stopFbNodes(); try { if (fb.ctx.state === 'suspended') fb.ctx.resume(); } catch (e) {} }
      usingFallback = false;
      lastLine = -2; playedCues = {};
      cb.onState && cb.onState(false);
    }
    function seek(sec) {
      if (!cur) return;
      const d = duration();
      sec = Math.max(0, Math.min(d - 0.05, sec));
      lastLine = -2; playedCues = {};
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
      setName: setName,
      play: play,
      pause: pause,
      resume: resume,
      stop: stop,
      seek: seek,
      setVolume: setVolume,
      fadeVolume: fadeVolume,
      sayIntro: sayIntro,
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
    return {
      v: 1,
      id: str(p.id, 16),
      to: str(p.to, 12) || '친구',
      from: str(p.from, 12),
      msg: str(p.msg, 60),
      song: SONG_IDS.indexOf(p.song) !== -1 ? p.song : 'acoustic',
      theme: THEME_IDS.indexOf(p.theme) !== -1 ? p.theme : 'ruby'
    };
  }
  function encodeCard(payload) {
    return b64urlEncode(JSON.stringify({
      v: 1, id: payload.id, to: payload.to, from: payload.from,
      msg: payload.msg, song: payload.song, theme: payload.theme
    }));
  }

  /* ══════════════════════════════════════════════════════════════════
     만들기 모드
     ══════════════════════════════════════════════════════════════════ */
  const S = {
    to: '', from: '', msg: '', song: 'acoustic', theme: 'ruby',
    cardId: null, created: false, lastKey: '', remaining: 2, shared: false, link: ''
  };
  let previewState = 'idle'; // idle | playing | paused | ended

  // DOM (만들기)
  const inTo = $('in-to'), inFrom = $('in-from'), inMsg = $('in-msg');
  const hintTo = $('hint-to'), msgCount = $('msg-count');
  const previewCard = $('preview-card'), gcTo = $('gc-to'), gcTitle = $('gc-title'),
    gcMsg = $('gc-msg'), gcFrom = $('gc-from'), gcNote = $('gc-note'), gcProgress = $('gc-progress-fill');
  const btnPreview = $('btn-preview'), pvIco = $('pv-ico'), pvLabel = $('pv-label'), previewStatus = $('preview-status');
  const songList = $('song-list'), themeRow = $('theme-row');
  const editBadge = $('edit-badge'), editHint = $('edit-hint'), rewardBox = $('reward-box'), btnShareMini = $('btn-share-mini');
  const sharePanel = $('share-panel'), shareLede = $('share-lede'), linkOut = $('link-out'), btnCopy = $('btn-copy'),
    btnShare = $('btn-share'), btnOpenLink = $('btn-open-link');
  const btnPrimary = $('btn-primary');
  const modalUpgrade = $('modal-upgrade');

  function nameInfo() { return { to: S.to.trim(), hon: S.to.trim() ? honorificFor(S.to.trim()) : '' }; }
  function contentKey() { return JSON.stringify([S.to.trim(), S.from.trim(), S.msg.trim(), S.song, S.theme]); }
  function contentChanged() { return S.created && contentKey() !== S.lastKey; }

  function syncFromState() {
    inTo.value = S.to; inFrom.value = S.from; inMsg.value = S.msg;
    $$('.song-opt', songList).forEach((b) => b.classList.toggle('is-on', b.dataset.song === S.song));
    $$('.theme-opt', themeRow).forEach((b) => {
      const on = b.dataset.theme === S.theme;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    renderPreviewCard();
    renderEditUi();
    updatePrimary();
  }

  function renderPreviewCard() {
    previewCard.dataset.theme = S.theme;
    const name = S.to.trim();
    gcTo.textContent = name || '받는 사람';
    gcTitle.textContent = name ? ('생일 축하해, ' + callName(name) + '!') : '생일 축하해!';
    gcMsg.textContent = S.msg.trim() || '한 줄 사연이 여기에 담겨요';
    gcMsg.classList.toggle('is-empty', !S.msg.trim());
    gcFrom.textContent = S.from.trim() ? ('— ' + S.from.trim() + josaIga(S.from.trim())) : '— 보내는 사람';
    gcNote.textContent = '🎵 ' + SONGS[S.song].name;
    hintTo.textContent = name
      ? '“' + callName(name) + '”라고 다정하게 불러드려요.'
      : '이름을 넣으면 “지민아”처럼 다정하게 불러드려요.';
    msgCount.textContent = String(S.msg.length);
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
    const who = S.to.trim() ? callName(S.to.trim()) + ' ♪' : '템플릿 곡 ♪';
    if (playing) previewStatus.textContent = '미리듣기 중 · ' + who;
    else if (previewState === 'paused') previewStatus.textContent = '일시정지됨 — 다시 누르면 이어서 재생돼요';
    else if (previewState === 'ended') previewStatus.textContent = '노래가 끝났어요. 다시 들으려면 눌러주세요';
    else previewStatus.textContent = '누르면 이름을 불러주는 인사와 노래가 바로 나와요';
    $$('.song-opt', songList).forEach((b) => {
      const ic = b.querySelector('.song-play');
      if (ic) ic.textContent = (playing && b.dataset.song === S.song) ? '⏸' : '▶';
    });
  }

  function startPreview() {
    Engine.setSong(S.song, nameInfo());
    gcProgress.style.width = '0%';
    Engine.play({ restart: true, speakIntro: true });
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
      loadEdits();
    }
    const payload = normalizePayload({
      id: S.cardId, to: S.to, from: S.from, msg: S.msg, song: S.song, theme: S.theme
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

    renderEditUi(!first);
    updatePrimary();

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
      ta.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0';
      document.body.appendChild(ta);
      ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  function grantShareReward() {
    if (!S.created) return;
    if (S.shared) { showToast('이 카드는 이미 공유 보상을 받았어요'); return; }
    S.shared = true;
    S.remaining += 1;
    saveEdits();
    renderEditUi(true);
    updatePrimary();
    showToast('🎉 공유 완료! 무료 수정 +1회가 충전됐어요', 2800);
  }

  async function doShare() {
    if (!S.created) {
      if (!validateFields()) return;
      createOrUpdateCard({ silent: true });
    }
    const to = S.to.trim();
    const title = callName(to) + ' 생일 축하해! 🎂';
    const text = S.msg.trim() || (to + '의 생일을 생일부르밍으로 축하해 주세요!');
    let acted = false;
    if (navigator.share) {
      try {
        await navigator.share({ title: title, text: text, url: S.link });
        acted = true;
      } catch (err) {
        if (err && err.name === 'AbortError') return; // 사용자가 공유를 취소함
        acted = false;
      }
    }
    if (!acted) {
      const ok = await copyText(S.link);
      if (ok) showToast('링크를 복사했어요! 카톡에 붙여넣어 보내주세요 💌', 2600);
      else showToast('링크를 길게 눌러 복사해 주세요');
      acted = ok;
    }
    if (acted) grantShareReward();
  }

  function updateSongOptionUi() {
    $$('.song-opt', songList).forEach((b) => b.classList.toggle('is-on', b.dataset.song === S.song));
  }

  function bindCreateEvents() {
    inTo.addEventListener('input', () => {
      S.to = clean(inTo.value).slice(0, 12);
      if (inTo.value !== S.to) inTo.value = S.to;
      Engine.setName(nameInfo());
      renderPreviewCard(); updatePrimary();
    });
    inFrom.addEventListener('input', () => {
      S.from = clean(inFrom.value).slice(0, 12);
      if (inFrom.value !== S.from) inFrom.value = S.from;
      renderPreviewCard(); updatePrimary();
    });
    inMsg.addEventListener('input', () => {
      S.msg = clean(inMsg.value).slice(0, 60);
      if (inMsg.value !== S.msg) inMsg.value = S.msg;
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
      showToast(ok ? '링크를 복사했어요! 카톡에 붙여넣어 보내주세요 💌' : '링크를 길게 눌러 복사해 주세요');
    });
    btnShare.addEventListener('click', doShare);
    btnShareMini.addEventListener('click', doShare);

    // 업그레이드 모달
    const openModal = () => { modalUpgrade.hidden = false; document.body.style.overflow = 'hidden'; };
    const closeModal = () => { modalUpgrade.hidden = true; document.body.style.overflow = ''; };
    $('btn-open-upgrade').addEventListener('click', openModal);
    $('btn-open-upgrade-2').addEventListener('click', openModal);
    modalUpgrade.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]') || e.target === modalUpgrade) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modalUpgrade.hidden) closeModal();
    });
  }

  function enterCreate(songParam) {
    MODE = 'create';
    R = null;
    try { DriftIntro.stop(); } catch (e) {}
    storyMode = false; cleanMode = false;
    document.body.classList.remove('story-mode', 'clean-mode', 'controls-peek');
    btnStoryEls.forEach(function (b) { b.setAttribute('aria-pressed', 'false'); b.textContent = '📱 스토리 화면(9:16)'; });
    btnCleanEls.forEach(function (b) { b.hidden = true; b.setAttribute('aria-pressed', 'false'); b.textContent = '🧹 녹화용 깔끔 보기'; });
    viewReceive.hidden = true;
    stageEnvelope.hidden = false;
    stageCelebrate.hidden = true;
    viewCreate.hidden = false;
    document.body.classList.remove('receive');
    try { delete document.body.dataset.theme; } catch (e) { document.body.removeAttribute('data-theme'); }
    document.title = '생일부르밍 · 이름을 불러주는 생일 노래 카드';
    if (songParam && SONGS[songParam]) S.song = songParam;
    syncFromState();
    renderPreviewControls();
    window.scrollTo(0, 0);
  }

  /* ══════════════════════════════════════════════════════════════════
     받는 사람 모드
     ══════════════════════════════════════════════════════════════════ */
  const envTo = $('env-to'), envFrom = $('env-from'), envFromIn = $('env-from-in');
  const envelope = $('envelope'), btnOpen = $('btn-open');
  const celTitle = $('cel-title'), celMsg = $('cel-msg'), celFrom = $('cel-from'), msgCard = $('msg-card');
  const lyricPrev = $('lyric-prev'), lyricCur = $('lyric-cur'), lyricNext = $('lyric-next');
  const btnPlayPause = $('btn-playpause'), progressEl = $('progress'), progressFill = $('progress-fill'), timeLabel = $('time-label');
  const btnReplay = $('btn-replay');
  const silentBadge = $('silent-badge'), btnCloseSilent = $('btn-close-silent');
  const btnViral = $('btn-viral');

  /* ── 스토리 9:16 모드 · 녹화용 깔끔 보기 ── */
  let storyMode = false, cleanMode = false, peekTimer = 0;
  const btnStoryEls = $$('.btn-story');
  const btnCleanEls = $$('.btn-clean');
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
    if (!cleanMode) { document.body.classList.remove('controls-peek'); clearTimeout(peekTimer); }
    btnCleanEls.forEach(function (b) {
      b.setAttribute('aria-pressed', cleanMode ? 'true' : 'false');
      b.textContent = cleanMode ? '🧹 녹화용 깔끔 보기 · 켜짐' : '🧹 녹화용 깔끔 보기';
    });
    if (!silent) {
      showToast(cleanMode
        ? '🧹 녹화용 깔끔 보기 — 화면을 탭하면 컨트롤이 잠깐 보여요'
        : '🧹 깔끔 보기를 껐어요', 2400);
    }
  }
  function peekControls() {
    if (!cleanMode) return;
    document.body.classList.add('controls-peek');
    clearTimeout(peekTimer);
    peekTimer = setTimeout(function () { document.body.classList.remove('controls-peek'); }, 2600);
  }

  function setMeta(attr, key, val) {
    let el = document.head.querySelector('meta[' + attr + '="' + key + '"]');
    if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
    el.setAttribute('content', val);
  }

  function fillLyric(li) {
    const song = SONGS[R.payload.song];
    const call = R.call;
    const plain = (s) => s.replace('{name}', call);
    lyricPrev.textContent = li > 0 ? plain(song.lines[li - 1]) : '';
    lyricNext.textContent = li < song.lines.length - 1 ? plain(song.lines[li + 1]) : '';
    lyricCur.innerHTML = esc(song.lines[li]).replace('{name}', '<span class="nm">' + esc(call) + '</span>');
    lyricCur.classList.remove('pop');
    void lyricCur.offsetWidth;
    lyricCur.classList.add('pop');
  }

  function onOpenTap() {
    if (!R || R.opened) return;
    R.opened = true;
    // ★ 이 클릭(사용자 제스처) 안에서 바로 재생을 시작해야 브라우저 자동재생 차단을 우회한다.
    Engine.setSong(R.payload.song, { to: R.payload.to, hon: R.hon });
    const cinematic = (R.payload.theme === 'drift') || storyMode;
    envelope.classList.add('opening');
    btnOpen.disabled = true;
    btnOpen.style.opacity = '.0';

    if (cinematic) {
      // 시네마틱 인트로: 소리는 탭과 함께 시작하되 낮은 볼륨 → 컬러 복귀 때 페이드 인
      Engine.play({ restart: true, speakIntro: false });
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
            Engine.sayIntro();
          }
        });
      }, 220);
      return;
    }

    Engine.play({ restart: true, speakIntro: true });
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

  function showSilentBadge() {
    if (store.raw('sb_silent_hidden') === '1') return;
    silentBadge.classList.remove('is-hide');
    stageCelebrate.classList.add('badge-on');
    clearTimeout(showSilentBadge.t);
    showSilentBadge.t = setTimeout(hideSilentBadge, 9000);
  }
  function hideSilentBadge() {
    silentBadge.classList.add('is-hide');
    stageCelebrate.classList.remove('badge-on');
    clearTimeout(showSilentBadge.t);
  }

  function syncReceivePlayerUi() {
    const playing = Engine.isPlaying();
    const ended = Engine.hasEnded();
    btnPlayPause.textContent = playing ? '⏸' : (ended ? '↻' : '▶');
    btnPlayPause.setAttribute('aria-label', playing ? '일시정지' : (ended ? '다시 듣기' : '재생'));
    if (ended) progressFill.style.width = '100%';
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

  function enterReceive(payload) {
    MODE = 'receive';
    const hon = honorificFor(payload.to);
    R = { payload: payload, hon: hon, call: payload.to + hon, opened: false };
    viewCreate.hidden = true;
    viewReceive.hidden = false;
    stageEnvelope.hidden = false;
    stageCelebrate.hidden = true;
    document.body.classList.add('receive');
    document.body.dataset.theme = payload.theme;
    stageEnvelope.dataset.theme = payload.theme;
    stageCelebrate.dataset.theme = payload.theme;
    try { DriftIntro.stop(); } catch (e) {}
    // 미드나잇 드리프트 테마는 9:16 스토리 화면을 자동으로 켠다
    setStoryMode(payload.theme === 'drift', { silent: true });
    setCleanMode(false, true);

    // 동적 메타 (OG 제목·설명)
    document.title = R.call + ', 생일 축하해! 🎂';
    setMeta('property', 'og:title', R.call + ', 생일 축하해! 🎂');
    setMeta('property', 'og:description', payload.msg
      ? payload.msg + ' — 탭해서 생일 노래 듣기 🎵'
      : '한 번 탭하면 이름을 불러주는 생일 노래가 시작돼요 🎵');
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
    lyricPrev.textContent = '';
    lyricNext.textContent = '';
    lyricCur.textContent = '노래를 준비하고 있어요…';
    btnViral.href = './?song=' + payload.song;

    // 오디오 미리 로드 (재생은 봉투 열기 탭에서)
    Engine.setSong(payload.song, { to: payload.to, hon: hon });
  }

  function bindReceiveEvents() {
    btnOpen.addEventListener('click', onOpenTap);

    btnStoryEls.forEach(function (b) {
      b.addEventListener('click', function () { setStoryMode(!storyMode); });
    });
    btnCleanEls.forEach(function (b) {
      b.addEventListener('click', function () { setCleanMode(!cleanMode); });
    });
    // 깔끔 보기 중 화면을 탭하면 컨트롤을 잠깐 보여준다 (3초)
    viewReceive.addEventListener('click', function (e) {
      if (!cleanMode || MODE !== 'receive') return;
      if (e.target.closest && e.target.closest('.story-row')) return;
      peekControls();
    });

    btnPlayPause.addEventListener('click', () => {
      if (Engine.isPlaying()) Engine.pause();
      else if (Engine.hasEnded()) Engine.play({ restart: true, speakIntro: false });
      else Engine.resume();
    });

    btnReplay.addEventListener('click', () => {
      Engine.play({ restart: true, speakIntro: false });
    });

    btnCloseSilent.addEventListener('click', () => {
      hideSilentBadge();
      store.rawSet('sb_silent_hidden', '1');
    });

    progressEl.addEventListener('click', (e) => {
      const rect = progressEl.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      Engine.seek(ratio * Engine.duration());
      if (!Engine.isPlaying() && ratio < 1 && !Engine.hasEnded()) Engine.resume();
    });
    progressEl.addEventListener('keydown', (e) => {
      const d = Engine.duration() || 0;
      if (e.key === 'ArrowRight') { Engine.seek(Engine.time() + 5); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { Engine.seek(Engine.time() - 5); e.preventDefault(); }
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
        timeLabel.textContent = fmtTime(t) + ' / ' + fmtTime(dur);
        progressEl.setAttribute('aria-valuenow', String(Math.round(p * 100)));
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
    const stage = $('stage-celebrate');
    const flashEl = root ? root.querySelector('.drift-flash') : null;
    const ctx = (cvs && cvs.getContext) ? cvs.getContext('2d') : null;
    const fxc = (fx && fx.getContext) ? fx.getContext('2d') : null;

    const T = { CAKE: 1900, BLOW: 2900, FREEZE: 3180, SLAM: 4180, COLOR: 4680, OUT: 5400, DONE: 6000 };

    let W = 390, H = 693, dpr = 2, raf = 0, lastNow = 0, t0 = 0;
    let phase = 'idle', frozen = false, timers = [];
    let smoke = [], sparks = [], wind = [], wisp = [], trail = [], buildings = [], cloned = false;

    function rand() { return Math.random(); }
    function pushTimer(fn, ms) { timers.push(setTimeout(fn, ms)); }
    function clearTimers() { timers.forEach(clearTimeout); timers = []; }
    function setPhase(p) { phase = p; if (root) root.setAttribute('data-phase', p); }

    function ensureCake() {
      if (cloned || !cakeBox) return;
      const src = $('cake-wrap');
      if (!src) return;
      cakeBox.innerHTML = src.innerHTML
        .replace(/id="([^"]+)"/g, 'id="d-$1"')
        .replace(/url\(#/g, 'url(#d-')
        .replace(/aria-label="[^"]*"/g, 'aria-hidden="true"');
      cloned = true;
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
      drift: ['#31f2ff', '#ff2ea6', '#ffffff', '#ffe6a8', '#a56bff', '#7df3d8']
    };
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
    function add(x, y, vx, vy, size, shape) {
      parts.push({
        x: x, y: y, vx: vx, vy: vy, size: size,
        color: pick(colors), shape: shape || pick(['rect', 'circle', 'ribbon']),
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
        if (p.shape === 'circle') { ctx.beginPath(); ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2); ctx.fill(); }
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
    return { start: start, burst: function (n) { burst(n); }, refresh: function () { resize(); } };
  })();

  /* ══════════════════════════════════════════════════════════════════
     진입 라우팅
     ══════════════════════════════════════════════════════════════════ */
  function parseEntry() {
    const q = new URLSearchParams(location.search);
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
          song: q.get('song') || 'acoustic', theme: q.get('theme') || 'ruby'
        })
      };
    }
    return { mode: 'create', song: q.get('song') };
  }

  function init() {
    bindCreateEvents();
    bindReceiveEvents();
    const entry = parseEntry();
    if (entry.mode === 'receive') enterReceive(entry.payload);
    else enterCreate(entry.song);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
