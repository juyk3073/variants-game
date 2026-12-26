/* 제갈량 v2 — sound.js · Web Audio API 프로시저럴 BGM + 효과음
 * 외부 음원 파일 없이 오실레이터·노이즈로 직접 합성한다(오프라인·CORS 문제 없음).
 *  · BGM 2곡: menu(잔잔한 동양풍 5음계 전략 음악) / battle(템포가 오른 경쾌한 전장 음악)
 *  · SFX: click·back·buy·place·battleStart·swordHit·lanceHit·shieldHit·maceHit·spearHit·merge·hoofBeat·bowShoot·arrowHit·evade·splash·death·victory·defeat·fireShot·fireIgnite·fireCrackle
 *  · 브라우저 자동재생 정책: 첫 사용자 입력(pointerdown/keydown)에서 AudioContext를 연다.
 *  · 설정(BGM/SFX ON·OFF, 볼륨)은 localStorage 'zhuge.settings.v2'에 저장.
 */
(function (root) {
  'use strict';
  var KEY = 'zhuge.settings.v2';
  var settings = { bgmOn: true, sfxOn: true, bgmVol: 0.55, sfxVol: 0.85 };
  try {
    var raw = root.localStorage && root.localStorage.getItem(KEY);
    if (raw) {
      var s = JSON.parse(raw);
      if (s && typeof s === 'object') {
        if (typeof s.bgmOn === 'boolean') settings.bgmOn = s.bgmOn;
        if (typeof s.sfxOn === 'boolean') settings.sfxOn = s.sfxOn;
        if (isFinite(s.bgmVol)) settings.bgmVol = Math.max(0, Math.min(1, Number(s.bgmVol)));
        if (isFinite(s.sfxVol)) settings.sfxVol = Math.max(0, Math.min(1, Number(s.sfxVol)));
      }
    }
  } catch (e) { /* 저장소를 못 쓰는 환경 무시 */ }

  var listeners = [];
  function persist() {
    try { root.localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) {}
    for (var i = 0; i < listeners.length; i++) { try { listeners[i](settings); } catch (e2) {} }
  }

  /* ── 오디오 그래프 ── */
  var ctx = null, master = null, bgmBus = null, sfxBus = null, bgmIn = null, delay = null;
  var noiseBuf = null;
  var unlocked = false;
  var currentTrack = null;      // 'menu' | 'battle' | null
  var schedTimer = null;
  var nextStepTime = 0, stepIndex = 0;
  /* v9: 화면 꺼짐·앱 전환·백그라운드에서 소리를 멈추고, 돌아오면 이어서 재생한다.
   *  visibilitychange(hidden)·pagehide·blur → 일시정지 · visibilitychange(표시)·pageshow·focus → 재개.
   *  사용자의 bgmOn/sfxOn 설정은 건드리지 않는다. */
  var pageActive = !(root.document && root.document.hidden);

  function ensure() {
    if (ctx) return ctx;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { ctx = null; return null; }
    master = ctx.createGain(); master.gain.value = pageActive ? 1 : 0; master.connect(ctx.destination);
    bgmBus = ctx.createGain(); bgmBus.gain.value = settings.bgmOn ? settings.bgmVol : 0; bgmBus.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = settings.sfxOn ? settings.sfxVol : 0; sfxBus.connect(master);
    // BGM: 잔향 느낌의 짧은 피드백 딜레이
    bgmIn = ctx.createGain(); bgmIn.gain.value = 1; bgmIn.connect(bgmBus);
    delay = ctx.createDelay(1.0); delay.delayTime.value = 0.29;
    var fb = ctx.createGain(); fb.gain.value = 0.26;
    var wet = ctx.createGain(); wet.gain.value = 0.32;
    var dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 1900;
    bgmIn.connect(delay); delay.connect(dlp); dlp.connect(fb); fb.connect(delay); dlp.connect(wet); wet.connect(bgmBus);
    // 노이즈 버퍼(1초 백색소음)
    var len = Math.floor(ctx.sampleRate * 1.0);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return ctx;
  }

  function unlock() {
    if (!pageActive) return;
    if (unlocked) {
      /* 백그라운드 복귀 뒤 iOS가 suspend를 남겨 둔 경우 다음 입력에서 다시 깨운다. */
      if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      if (currentTrack && settings.bgmOn && !schedTimer) startScheduler();
      return;
    }
    var c = ensure();
    if (!c) { unlocked = true; return; }
    try { if (c.state === 'suspended') c.resume(); } catch (e) {}
    unlocked = true;
    if (currentTrack && settings.bgmOn) startScheduler();
  }
  root.addEventListener('pointerdown', unlock, true);
  root.addEventListener('keydown', unlock, true);
  root.addEventListener('touchstart', unlock, true);

  /* ── 기본 음향 재료 ── */
  function tone(bus, type, f0, f1, t, dur, gain, opt) {
    if (!ctx) return;
    opt = opt || {};
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    if (opt.detune) o.detune.value = opt.detune;
    var g = ctx.createGain();
    var a = opt.attack == null ? 0.006 : opt.attack;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gain), t + a);
    if (opt.hold) g.gain.setValueAtTime(Math.max(0.0002, gain), t + a + opt.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    var out = g;
    if (opt.lowpass) {
      var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = opt.lowpass; f.Q.value = opt.q || 0.7;
      g.connect(f); out = f;
    }
    out.connect(bus);
    o.start(t); o.stop(t + dur + 0.04);
  }

  function noise(bus, t, dur, gain, filterType, freq, q, opt) {
    if (!ctx || !noiseBuf) return;
    opt = opt || {};
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gain), t + (opt.attack == null ? 0.004 : opt.attack));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    var f = ctx.createBiquadFilter();
    f.type = filterType || 'bandpass';
    f.frequency.setValueAtTime(freq || 1000, t);
    if (opt.freqTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, opt.freqTo), t + dur);
    f.Q.value = q || 1;
    src.connect(f); f.connect(g); g.connect(bus);
    src.start(t); src.stop(t + dur + 0.03);
  }

  /* 거문고/고쟁 느낌의 뜯는 소리 (BGM 멜로디·화음, 승리 팡파르) */
  function pluck(freq, t, dur, gain, bus) {
    if (!ctx) return;
    bus = bus || bgmIn;
    var o1 = ctx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = freq;
    var o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 2.004;
    var g2 = ctx.createGain(); g2.gain.value = 0.22;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400; f.Q.value = 0.8;
    o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(f); f.connect(bus);
    o1.start(t); o2.start(t); o1.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }

  function drum(t, gain, bus) {
    if (!ctx) return;
    tune(bus, t, gain);
    noise(bus, t, 0.16, gain * 0.5, 'lowpass', 340, 0.9);
  }
  function tune(bus, t, gain) {
    tone(bus, 'sine', 118, 46, t, 0.3, gain, { attack: 0.004, lowpass: 300 });
  }
  function tick(t, gain, bus) {
    noise(bus, t, 0.05, gain * 0.5, 'bandpass', 2400, 4);
    tone(bus, 'triangle', 1300, 900, t, 0.05, gain * 0.35, {});
  }

  /* ── BGM 패턴 ── */
  var SCALE_MENU = [293.66, 329.63, 369.99, 440.00, 493.88, 587.33, 659.25, 739.99, 880.00];  // D 장조 5음계 (D E F# A B)
  var SCALE_BATTLE = [220.00, 246.94, 293.66, 329.63, 369.99, 440.00, 493.88, 587.33, 659.25]; // A 5음계 (A B D E F#)

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function makeMelody(seed, len, density, scale, startIdx) {
    var rnd = mulberry32(seed);
    var idx = startIdx == null ? 3 : startIdx;
    var out = [];
    for (var i = 0; i < len; i++) {
      if (i === len - 1 || rnd() < density) {
        var r = rnd();
        if (r < 0.42) idx += 1; else if (r < 0.84) idx -= 1; else idx += (rnd() < 0.5 ? 2 : -2);
        idx = Math.max(0, Math.min(scale.length - 1, idx));
        out.push(scale[idx]);
      } else out.push(null);
    }
    return out;
  }

  var TRACKS = {
    menu: {
      bpm: 74, stepsPerLoop: 32,
      melody: makeMelody(11, 32, 0.42, SCALE_MENU, 4),
      melodyHi: makeMelody(23, 32, 0.16, SCALE_MENU, 6),
      bass: [73.42, null, null, null, null, null, null, null, 110.00, null, null, null, null, null, null, null,
        73.42, null, null, null, null, null, null, null, 82.41, null, null, null, null, null, 110.00, null]
    },
    battle: {
      bpm: 110, stepsPerLoop: 32,
      melody: makeMelody(37, 32, 0.62, SCALE_BATTLE, 4),
      melodyHi: makeMelody(53, 32, 0.22, SCALE_BATTLE, 6),
      bass: [110.00, null, null, null, 110.00, null, null, null, 146.83, null, null, null, 110.00, null, null, null,
        98.00, null, null, null, 98.00, null, null, null, 146.83, null, null, null, 110.00, null, 164.81, null]
    }
  };

  function scheduleStep(trackId, step, t) {
    var tr = TRACKS[trackId];
    if (!tr) return;
    var s = step % tr.stepsPerLoop;
    var mel = tr.melody[s];
    if (mel) pluck(mel, t, trackId === 'battle' ? 0.42 : 0.85, trackId === 'battle' ? 0.16 : 0.2);
    var hi = tr.melodyHi[s];
    if (hi) pluck(hi, t + 0.01, 0.6, trackId === 'battle' ? 0.07 : 0.09);
    var bass = tr.bass[s];
    if (bass) {
      tone(bgmIn, 'triangle', bass, bass, t, trackId === 'battle' ? 0.5 : 1.3, trackId === 'battle' ? 0.2 : 0.15,
        { attack: 0.02, lowpass: 420 });
    }
    if (trackId === 'battle') {
      if (s % 8 === 0) drum(t, 0.42, bgmIn);
      if (s % 8 === 4) tune(bgmIn, t, 0.28);
      if (s % 8 === 2 || s % 8 === 6) tick(t, 0.24, bgmIn);
      if (s % 2 === 1) noise(bgmIn, t, 0.03, 0.05, 'highpass', 5200, 0.7);
    } else {
      if (s === 0) tone(bgmIn, 'sine', 146.83, 146.83, t, 3.2, 0.05, { attack: 0.8, lowpass: 500 });
      if (s === 16) tick(t, 0.1, bgmIn);
      if (s % 8 === 4) noise(bgmIn, t, 0.06, 0.035, 'bandpass', 1800, 2);
    }
  }

  function startScheduler() {
    if (!ctx || !unlocked || !pageActive) return;
    stopScheduler();
    var tr = TRACKS[currentTrack];
    if (!tr) return;
    stepIndex = 0;
    nextStepTime = ctx.currentTime + 0.08;
    schedTimer = setInterval(function () {
      if (!ctx || !currentTrack || !pageActive) return;
      var t2 = TRACKS[currentTrack];
      var stepDur = 60 / t2.bpm / 4;
      var guard = 0;
      while (nextStepTime < ctx.currentTime + 0.16 && guard++ < 8) {
        if (settings.bgmOn) scheduleStep(currentTrack, stepIndex, Math.max(nextStepTime, ctx.currentTime + 0.01));
        stepIndex++;
        nextStepTime += stepDur;
      }
      if (nextStepTime < ctx.currentTime - 0.5) nextStepTime = ctx.currentTime + 0.05; // 탭 전환 복귀
    }, 30);
  }
  function stopScheduler() {
    if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
  }

  /* ── 백그라운드/화면 꺼짐 처리 ── */
  function suspendAudio() {
    if (!pageActive) return;
    pageActive = false;
    stopScheduler();
    if (!ctx) return;
    try {
      if (master && master.gain) {
        if (master.gain.cancelScheduledValues) master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(0, ctx.currentTime);
        master.gain.value = 0;
      }
    } catch (e) { try { master.gain.value = 0; } catch (e2) {} }
    try { if (ctx.suspend) ctx.suspend(); } catch (e) {}
  }
  function resumeAudio() {
    if (root.document && root.document.hidden) return;
    if (pageActive) return;
    pageActive = true;
    if (!ctx) return;
    try {
      if (master && master.gain) {
        if (master.gain.cancelScheduledValues) master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(1, ctx.currentTime);
        master.gain.value = 1;
      }
    } catch (e) { try { master.gain.value = 1; } catch (e2) {} }
    try { if (ctx.state === 'suspended' && ctx.resume) ctx.resume(); } catch (e) {}
    if (currentTrack && settings.bgmOn && unlocked) startScheduler();
  }
  function onVisibilityChange() {
    if (root.document && root.document.hidden) suspendAudio(); else resumeAudio();
  }
  if (root.document && root.document.addEventListener) {
    root.document.addEventListener('visibilitychange', onVisibilityChange);
  }
  if (root.addEventListener) {
    root.addEventListener('pagehide', suspendAudio);
    root.addEventListener('pageshow', function () { if (!root.document || !root.document.hidden) resumeAudio(); });
    root.addEventListener('blur', suspendAudio);
    root.addEventListener('focus', function () { if (!root.document || !root.document.hidden) resumeAudio(); });
  }

  /* ── 효과음 ── */
  function sfx(name) {
    if (!settings.sfxOn || !pageActive) return;
    var c = ensure();
    if (!c || !unlocked) return;
    var t = c.currentTime + 0.005;
    var b = sfxBus;
    switch (name) {
      case 'click':
        tone(b, 'sine', 760, 920, t, 0.07, 0.22, {});
        break;
      case 'back':
        tone(b, 'sine', 720, 480, t, 0.09, 0.2, {});
        break;
      case 'buy':
        pluck(659.25, t, 0.25, 0.35, b);
        pluck(880.00, t + 0.08, 0.35, 0.35, b);
        break;
      case 'place':
        tone(b, 'triangle', 1050, 700, t, 0.07, 0.32, { lowpass: 1800 });
        noise(b, t, 0.04, 0.14, 'bandpass', 1600, 2);
        break;
      case 'battleStart':
        drum(t, 0.7, b);
        drum(t + 0.22, 0.8, b);
        tone(b, 'sine', 196, 98, t, 0.9, 0.28, { attack: 0.005 });
        noise(b, t, 0.5, 0.1, 'highpass', 3200, 0.8);
        break;
      case 'swordHit':
        noise(b, t, 0.07, 0.32, 'bandpass', 1500, 1.2);
        tone(b, 'sine', 190, 90, t, 0.1, 0.34, { lowpass: 700 });
        break;
      case 'lanceHit':
        // 기병 창 돌격: 묵직한 목소리 + 짧은 금속 마찰
        noise(b, t, 0.09, 0.36, 'lowpass', 900, 1.0);
        tone(b, 'triangle', 150, 62, t, 0.14, 0.4, { lowpass: 520 });
        noise(b, t + 0.01, 0.04, 0.12, 'bandpass', 2400, 1.6);
        break;
      case 'shieldHit':
        // v11 방패병: 쇠방패에 부딪히는 짧고 밝은 금속 '쨍' 소리
        tone(b, 'triangle', 920, 700, t, 0.09, 0.22, { lowpass: 3200 });
        tone(b, 'triangle', 1420, 1080, t + 0.008, 0.08, 0.13, { lowpass: 3800 });
        noise(b, t, 0.05, 0.22, 'bandpass', 3400, 3.2);
        break;
      case 'maceHit':
        // v11 철퇴병: 묵직하게 내리찍는 둔탁한 충격음
        tone(b, 'sine', 165, 44, t, 0.17, 0.48, { lowpass: 340 });
        noise(b, t, 0.08, 0.30, 'lowpass', 520, 0.8, { freqTo: 240 });
        tone(b, 'triangle', 260, 110, t + 0.012, 0.1, 0.2, { lowpass: 900 });
        break;
      case 'spearHit':
        // v11 창병: 빠르게 찌르는 짧은 바람 가르기 + 날카로운 찌르기
        noise(b, t, 0.06, 0.24, 'bandpass', 3000, 2.2, { freqTo: 1300 });
        tone(b, 'sawtooth', 780, 240, t, 0.085, 0.18, { lowpass: 1900 });
        break;
      case 'merge':
        // v11 합성: 반짝 올라가는 4음 아르페지오(★★/★★★ 강화)
        (function () {
          var notes = [659.25, 880.00, 987.77, 1318.51];
          for (var mi = 0; mi < notes.length; mi++) pluck(notes[mi], t + mi * 0.07, 0.42, 0.34, b);
          tone(b, 'sine', 1975.53, 2637.02, t + 0.24, 0.22, 0.1, { attack: 0.01 });
          noise(b, t + 0.02, 0.2, 0.05, 'highpass', 5200, 0.8);
        })();
        break;
      case 'hoofBeat':
        // 말발굽 단발/두발 소리(달리는 기병 근처에서 가끔)
        tone(b, 'sine', 150, 85, t, 0.06, 0.16, { lowpass: 480 });
        noise(b, t, 0.045, 0.15, 'bandpass', 620, 1.4);
        tone(b, 'sine', 132, 76, t + 0.085, 0.05, 0.12, { lowpass: 460 });
        noise(b, t + 0.085, 0.04, 0.11, 'bandpass', 560, 1.4);
        break;
      case 'bowShoot':
        tone(b, 'sawtooth', 520, 170, t, 0.14, 0.16, { lowpass: 1400 });
        noise(b, t, 0.09, 0.16, 'highpass', 2600, 0.8);
        break;
      case 'arrowHit':
        tone(b, 'triangle', 280, 120, t, 0.07, 0.34, { lowpass: 1200 });
        noise(b, t, 0.05, 0.2, 'bandpass', 2000, 2);
        break;
      case 'evade':
        noise(b, t, 0.17, 0.26, 'bandpass', 950, 1.6, { freqTo: 320 });
        break;
      case 'fireShot':
        // v14 화공: 불화살이 날아가 작렬하는 저음 화염 + 바람
        noise(b, t, 0.34, 0.30, 'bandpass', 1700, 1.1, { freqTo: 380 });
        tone(b, 'sawtooth', 430, 90, t, 0.30, 0.20, { lowpass: 1200 });
        tone(b, 'sine', 110, 48, t + 0.02, 0.32, 0.28, { lowpass: 380 });
        break;
      case 'fireIgnite':
        // v14 수풀 발화: 지글지글 타오르기 시작
        noise(b, t, 0.22, 0.20, 'bandpass', 900, 0.9, { freqTo: 300 });
        tone(b, 'triangle', 190, 70, t, 0.22, 0.20, { lowpass: 700 });
        break;
      case 'fireCrackle':
        // v14 연소 중 지글: 짧은 고주파 탁탁
        noise(b, t, 0.07, 0.11, 'highpass', 1800, 0.8);
        tone(b, 'sine', 140, 70, t, 0.08, 0.10, { lowpass: 500 });
        break;
      case 'splash':
        noise(b, t, 0.28, 0.24, 'lowpass', 820, 0.7, { freqTo: 280 });
        tone(b, 'sine', 320, 140, t + 0.02, 0.18, 0.14, { lowpass: 600 });
        break;
      case 'death':
        tone(b, 'triangle', 320, 95, t, 0.3, 0.3, { lowpass: 1200 });
        noise(b, t + 0.05, 0.18, 0.12, 'lowpass', 700, 0.8);
        break;
      case 'victory':
        (function () {
          var notes = [587.33, 739.99, 880.00, 1174.66];
          for (var i = 0; i < notes.length; i++) pluck(notes[i], t + i * 0.13, 0.7, 0.4, b);
          drum(t, 0.5, b); drum(t + 0.52, 0.45, b);
          tone(b, 'sine', 293.66, 293.66, t, 1.2, 0.12, { attack: 0.05, lowpass: 600 });
        })();
        break;
      case 'defeat':
        (function () {
          var notes = [440.00, 369.99, 293.66, 220.00];
          for (var i = 0; i < notes.length; i++) tone(b, 'triangle', notes[i], notes[i] * 0.98, t + i * 0.22, 0.55, 0.26, { lowpass: 900 });
          tone(b, 'sine', 110, 82, t + 0.66, 1.0, 0.22, { attack: 0.05, lowpass: 400 });
        })();
        break;
      default:
        break;
    }
  }

  /* ── 공개 API ── */
  var Sound = {
    unlock: unlock,
    play: sfx,
    setTrack: function (name) {
      name = (name === 'menu' || name === 'battle') ? name : null;
      if (name === currentTrack) return;
      currentTrack = name;
      if (!ctx) return;
      if (!name) { stopScheduler(); return; }
      if (unlocked && settings.bgmOn) startScheduler();
      else stopScheduler();
    },
    getTrack: function () { return currentTrack; },
    getSettings: function () { return { bgmOn: settings.bgmOn, sfxOn: settings.sfxOn, bgmVol: settings.bgmVol, sfxVol: settings.sfxVol }; },
    isBgmOn: function () { return settings.bgmOn; },
    isSfxOn: function () { return settings.sfxOn; },
    isUnlocked: function () { return unlocked; },
    isPageActive: function () { return pageActive; },
    isSchedulerRunning: function () { return !!schedTimer; },
    onChange: function (cb) { listeners.push(cb); },
    toggleBgm: function () {
      settings.bgmOn = !settings.bgmOn;
      if (bgmBus && ctx) bgmBus.gain.setTargetAtTime(settings.bgmOn ? settings.bgmVol : 0, ctx.currentTime, 0.03);
      if (settings.bgmOn && currentTrack && unlocked && pageActive) startScheduler(); else if (!settings.bgmOn) stopScheduler();
      persist();
      return settings.bgmOn;
    },
    toggleSfx: function () {
      settings.sfxOn = !settings.sfxOn;
      if (sfxBus && ctx) sfxBus.gain.setTargetAtTime(settings.sfxOn ? settings.sfxVol : 0, ctx.currentTime, 0.02);
      persist();
      return settings.sfxOn;
    },
    setBgmVol: function (v) {
      settings.bgmVol = Math.max(0, Math.min(1, Number(v) || 0));
      if (bgmBus && ctx) bgmBus.gain.setTargetAtTime(settings.bgmOn ? settings.bgmVol : 0, ctx.currentTime, 0.03);
      persist();
    },
    setSfxVol: function (v) {
      settings.sfxVol = Math.max(0, Math.min(1, Number(v) || 0));
      if (sfxBus && ctx) sfxBus.gain.setTargetAtTime(settings.sfxOn ? settings.sfxVol : 0, ctx.currentTime, 0.03);
      persist();
    }
  };

  root.ZHUGE_SOUND = Sound;
})(typeof window !== 'undefined' ? window : globalThis);
