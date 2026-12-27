/* 펜토미노 — sound.js v3 · Web Audio API 프로시저럴 효과음 + BGM (외부 음원 없음)
 *
 *  · SFX: select · pick · drop · place · remove · overlap · rotate · flip · undo · hint · clear · star · invalid
 *  · BGM: 나무 마림바·칼림바 느낌의 따뜻한 펜타토닉 앰비언트 루프(D – Bm – G – A, 8분음표 72 BPM).
 *         스케줄러(setInterval 100ms, 0.32s 미리 예약)로 프로시저럴 합성. 버스 게인으로 낮게 깔린다.
 *  · 설정: 효과음(sfx) / 배경음(bgm) 개별 토글 — localStorage 'pentomino.sound.v2' JSON.
 *         예전 'pentomino.sound.v1'('1'|'0' 단일 음소거)은 이관한다('0' → 둘 다 끔).
 *  · 브라우저 자동재생 정책: 첫 사용자 입력(pointerdown/keydown)에서 AudioContext를 열고(unlock) BGM 시작.
 *  · 화면 꺼짐·앱 전환·백그라운드에서 소리를 멈추고, 돌아오면 이어서 낸다.
 *    visibilitychange(hidden)·pagehide·blur → 일시정지(master gain 0 + suspend + BGM 스케줄러 정지)
 *    visibilitychange(표시)·pageshow·focus → 재개(resume + master gain 1 + 켜 둔 BGM이면 스케줄러 재시작)
 *    사용자의 소리 설정은 건드리지 않는다.
 */
(function (root) {
  'use strict';
  var KEY_V1 = 'pentomino.sound.v1';   // 예전 단일 음소거 ('1' | '0')
  var KEY = 'pentomino.sound.v2';      // { sfx: bool, bgm: bool }
  var sfxEnabled = true, bgmEnabled = true;
  try {
    var raw2 = root.localStorage && root.localStorage.getItem(KEY);
    if (raw2) {
      var o = JSON.parse(raw2);
      if (o && typeof o === 'object') {
        if (typeof o.sfx === 'boolean') sfxEnabled = o.sfx;
        if (typeof o.bgm === 'boolean') bgmEnabled = o.bgm;
      }
    } else {
      var raw = root.localStorage && root.localStorage.getItem(KEY_V1);
      if (raw === '0') { sfxEnabled = false; bgmEnabled = false; }
    }
  } catch (e) { /* 저장소를 못 쓰는 환경 무시 */ }

  var listeners = [];
  var ctx = null, master = null, sfxBus = null, bgmBus = null, noiseBuf = null, unlocked = false;
  var pageActive = !(root.document && root.document.hidden);

  function notify() {
    for (var i = 0; i < listeners.length; i++) { try { listeners[i](); } catch (e) {} }
  }
  function persist() {
    try { root.localStorage.setItem(KEY, JSON.stringify({ sfx: sfxEnabled, bgm: bgmEnabled })); } catch (e) {}
    notify();
  }

  function ensure() {
    if (ctx) return ctx;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { ctx = null; return null; }
    master = ctx.createGain();
    master.gain.value = pageActive ? 1 : 0;
    master.connect(ctx.destination);
    sfxBus = ctx.createGain();
    sfxBus.gain.value = sfxEnabled ? 1 : 0;
    sfxBus.connect(master);
    bgmBus = ctx.createGain();
    bgmBus.gain.value = bgmEnabled ? 1 : 0;
    bgmBus.connect(master);
    // 짧은 타격음용 노이즈 버퍼 (0.4초)
    try {
      var len = Math.floor(ctx.sampleRate * 0.4);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = (Math.random ? Math.random() * 2 - 1 : 0);
    } catch (e2) { noiseBuf = null; }
    return ctx;
  }

  function unlock() {
    var c = ensure();
    if (!c) return;
    if (c.state === 'suspended' && pageActive) { try { c.resume(); } catch (e) {} }
    var was = unlocked;
    unlocked = true;
    if (!was && bgmEnabled && pageActive) startBgm();
  }

  function syncBuses() {
    if (!ctx) return;
    try {
      if (sfxBus) sfxBus.gain.setValueAtTime(sfxEnabled ? 1 : 0, ctx.currentTime);
      if (bgmBus) bgmBus.gain.setValueAtTime(bgmEnabled ? 1 : 0, ctx.currentTime);
    } catch (e) {}
  }

  function suspendAudio() {
    pageActive = false;
    stopBgm();
    if (!ctx) return;
    try {
      if (master) master.gain.setValueAtTime(0, ctx.currentTime);
      if (ctx.state === 'running') ctx.suspend();
    } catch (e) {}
  }
  function resumeAudio() {
    if (root.document && root.document.hidden) return;
    pageActive = true;
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') ctx.resume();
      if (master) master.gain.setValueAtTime(1, ctx.currentTime);
    } catch (e) {}
    // 복귀 시 사용자가 켜 둔 경우에만 BGM 스케줄러 재시작
    if (bgmEnabled && unlocked && pageActive) startBgm();
  }
  function onVisibilityChange() {
    if (root.document.hidden) suspendAudio(); else resumeAudio();
  }

  /* ── 효과음 합성 헬퍼 ─────────────────────────────────────── */
  function tone(f0, dur, type, vol, when, f1) {
    if (!ctx || !sfxBus) return;
    var t = ctx.currentTime + (when || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(sfxBus);
    o.start(t); o.stop(t + dur + 0.04);
  }

  function knock(dur, vol, freq, when, q) {
    if (!ctx || !sfxBus || !noiseBuf) return;
    var t = ctx.currentTime + (when || 0);
    var src = ctx.createBufferSource(); src.buffer = noiseBuf;
    var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 1400; f.Q.value = q || 1.1;
    var g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, vol), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(sfxBus);
    src.start(t); src.stop(t + dur + 0.02);
  }

  var SFX = {
    select: function () { tone(760, 0.05, 'sine', 0.12, 0, 920); knock(0.014, 0.05, 3200, 0, 0.9); },
    pick: function () { tone(390, 0.07, 'triangle', 0.14, 0, 540); knock(0.022, 0.06, 1900, 0, 1.0); },
    drop: function () { tone(300, 0.08, 'sine', 0.10, 0, 220); },
    place: function () {
      tone(190, 0.12, 'triangle', 0.26, 0, 112);
      tone(540, 0.035, 'sine', 0.08, 0);
      knock(0.05, 0.20, 1250, 0, 1.0);
      knock(0.02, 0.08, 2600, 0, 0.9);
    },
    remove: function () {
      tone(360, 0.10, 'triangle', 0.14, 0, 230);
      knock(0.03, 0.08, 900, 0, 1.0);
    },
    overlap: function () {
      tone(196, 0.09, 'triangle', 0.13, 0, 150);
      tone(164.81, 0.13, 'square', 0.045, 0.08, 123);
      knock(0.03, 0.06, 700, 0, 1.2);
    },
    invalid: function () {
      tone(150, 0.15, 'triangle', 0.13, 0, 95);
      tone(110, 0.13, 'square', 0.035, 0.02, 88);
    },
    rotate: function () { tone(560, 0.045, 'triangle', 0.12, 0, 670); knock(0.016, 0.05, 2600, 0, 0.9); },
    flip: function () { tone(480, 0.06, 'triangle', 0.11, 0, 315); knock(0.025, 0.05, 1800, 0, 0.8); },
    undo: function () { tone(420, 0.09, 'sine', 0.11, 0, 260); tone(300, 0.08, 'sine', 0.06, 0.03); },
    hint: function () {
      tone(880, 0.16, 'sine', 0.10, 0);
      tone(1174.66, 0.24, 'sine', 0.075, 0.09);
      tone(1760, 0.20, 'sine', 0.04, 0.16);
    },
    clear: function () {
      var notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
      for (var i = 0; i < notes.length; i++) {
        tone(notes[i], 0.30, 'triangle', 0.15, i * 0.105);
        tone(notes[i] * 2, 0.16, 'sine', 0.04, i * 0.105);
      }
      var base = notes.length * 0.105 + 0.05;
      tone(523.25, 0.85, 'sine', 0.11, base);
      tone(659.25, 0.85, 'sine', 0.085, base);
      tone(783.99, 0.95, 'sine', 0.085, base);
      tone(1046.5, 0.95, 'triangle', 0.065, base);
      knock(0.06, 0.09, 2600, base, 0.9);
    },
    star: function () {
      // 새 별 획득 — 반짝이는 고음 아르페지오 + 벨
      var sp = [1567.98, 1975.53, 2349.32, 2637.02, 3135.96];
      for (var i = 0; i < sp.length; i++) {
        tone(sp[i], 0.22, 'sine', 0.085 - i * 0.008, i * 0.065);
        tone(sp[i] * 0.5, 0.18, 'triangle', 0.035, i * 0.065);
      }
      tone(2093.0, 0.55, 'sine', 0.05, sp.length * 0.065);
      knock(0.03, 0.05, 5200, sp.length * 0.065, 1.4);
    }
  };

  function play(name) {
    if (!sfxEnabled || !unlocked || !pageActive) return;
    if (!ensure()) return;
    if (ctx.state === 'suspended' && pageActive) { try { ctx.resume(); } catch (e) {} }
    var fn = SFX[name];
    if (fn) { try { fn(); } catch (e2) {} }
  }

  /* ── BGM — 따뜻한 나무 마림바·칼림바 펜타토닉 앰비언트 루프 ───────── */
  var BGM_BPM = 72;
  var BGM_STEP = 60 / BGM_BPM / 2;       // 8분음표 한 걸음 (약 0.4167초)
  var BGM_STEPS_PER_LOOP = 64;            // 4마디 × 8걸음 × 2패스 = 8마디(약 26.7초) 루프
  var D3 = 146.83, E3 = 164.81, Fs3 = 184.99, G2 = 98.00, A2 = 110.00, B2 = 123.47, A3 = 220.00, B3 = 246.94;
  var D4 = 293.66, E4 = 329.63, Fs4 = 369.99, G4 = 392.00, A4 = 440.00, B4 = 493.88;
  var D5 = 587.33, E5 = 659.25, Fs5 = 739.99, A5 = 880.00;
  /* 코드 진행 D – Bm – G – A (패드 화음 — 낮은 근음 + 3음 + 5음) */
  var BGM_CHORDS = [
    [D3, A3, Fs3],       // D
    [B2, Fs3, D3],       // Bm
    [G2, D3, B2],        // G
    [A2, E3, A3]         // A
  ];
  /* 두 패스(기본 · 변주)의 4마디 멜로디 — 0은 쉼표 */
  var BGM_MELODY = [
    [
      [D4, 0, A4, Fs4, 0, E4, Fs4, 0],
      [B3, 0, Fs4, D4, 0, A4, Fs4, 0],
      [G4, 0, D4, B4, 0, A4, Fs4, 0],
      [A4, 0, E4, D4, 0, B4, A4, 0]
    ],
    [
      [D4, 0, A4, Fs4, E5, 0, Fs4, A4],
      [B3, 0, Fs4, D4, A4, 0, Fs4, D5],
      [G4, 0, D4, B4, A4, 0, Fs4, D4],
      [A4, 0, E4, D4, B4, 0, A4, E4]
    ]
  ];
  var bgmTimer = null, bgmStep = 0, bgmNextTime = 0;

  /* 칼림바/마림바 플럭: 부드러운 사인 기본음 + 짧은 4배 배음 + 나무 두드리는 소리 */
  function bgmPluck(freq, t, vol) {
    if (!ctx || !bgmBus) return;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(vol * 0.30, t + 0.17);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
    o.connect(g); g.connect(bgmBus);
    o.start(t); o.stop(t + 1.2);

    var o2 = ctx.createOscillator(), g2 = ctx.createGain();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(freq * 4, t);
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.exponentialRampToValueAtTime(vol * 0.15, t + 0.004);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o2.connect(g2); g2.connect(bgmBus);
    o2.start(t); o2.stop(t + 0.2);

    if (noiseBuf) {
      var src = ctx.createBufferSource(); src.buffer = noiseBuf;
      var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = Math.min(4200, freq * 5.5); f.Q.value = 1.3;
      var ng = ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.5, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      src.connect(f); f.connect(ng); ng.connect(bgmBus);
      src.start(t); src.stop(t + 0.05);
    }
  }

  /* 낮게 깔리는 따뜻한 패드 코드 — 느린 어택/릴리스 + 로우패스 */
  function bgmPad(freqs, t, dur) {
    if (!ctx || !bgmBus) return;
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 620; lp.Q.value = 0.4;
    lp.connect(bgmBus);
    for (var i = 0; i < freqs.length; i++) {
      var f = freqs[i];
      if (!f) continue;
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = i === 0 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(f, t);
      var v = i === 0 ? 0.06 : 0.03;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(v, t + 0.9);
      g.gain.setValueAtTime(v, t + dur - 0.5);
      g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
      o.connect(g); g.connect(lp);
      o.start(t); o.stop(t + dur + 0.7);
    }
  }

  function scheduleBgmStep(step, t) {
    var bar = Math.floor(step / 8) % 4;
    var idx = step % 8;
    var pass = Math.floor(step / 32) % 2;
    if (idx === 0) bgmPad(BGM_CHORDS[bar], t, BGM_STEP * 8);
    var f = BGM_MELODY[pass][bar][idx];
    if (f) bgmPluck(f, t, idx % 2 === 0 ? 0.085 : 0.07);
  }

  function scheduleBgm() {
    if (!ctx || !bgmEnabled || !unlocked || !pageActive) return;
    var now = ctx.currentTime;
    var guard = 0;
    while (bgmNextTime < now + 0.32 && guard < 16) {
      scheduleBgmStep(bgmStep, bgmNextTime);
      bgmStep = (bgmStep + 1) % BGM_STEPS_PER_LOOP;
      bgmNextTime += BGM_STEP;
      guard++;
    }
  }

  function startBgm() {
    if (!ctx || !bgmEnabled || !unlocked || !pageActive) return;
    if (bgmTimer) return;
    bgmNextTime = ctx.currentTime + 0.09;
    bgmTimer = root.setInterval(scheduleBgm, 100);
    scheduleBgm();
  }
  function stopBgm() {
    if (bgmTimer) { root.clearInterval(bgmTimer); bgmTimer = null; }
  }
  function isBgmRunning() { return !!bgmTimer; }

  /* ── 설정 (효과음 · 배경음 개별 토글) ───────────────────────── */
  function setSfx(v) { sfxEnabled = !!v; persist(); syncBuses(); }
  function setBgm(v) {
    bgmEnabled = !!v;
    persist();
    syncBuses();
    if (bgmEnabled) {
      if (unlocked && pageActive) { ensure(); startBgm(); }
    } else {
      stopBgm();
    }
  }
  function toggleSfx() { setSfx(!sfxEnabled); return sfxEnabled; }
  function toggleBgm() { setBgm(!bgmEnabled); return bgmEnabled; }
  /* 호환 API — 단일 토글은 효과음 토글 */
  function setEnabled(v) { setSfx(v); }
  function toggle() { return toggleSfx(); }

  /* 화면 꺼짐·전환 시 자동 정지/복귀 배선 */
  if (root.document) root.document.addEventListener('visibilitychange', onVisibilityChange);
  if (root.addEventListener) {
    root.addEventListener('pagehide', suspendAudio);
    root.addEventListener('pageshow', function () { if (!root.document || !root.document.hidden) resumeAudio(); });
    root.addEventListener('blur', suspendAudio);
    root.addEventListener('focus', function () { if (!root.document || !root.document.hidden) resumeAudio(); });
    root.addEventListener('pointerdown', unlock, true);
    root.addEventListener('keydown', unlock, true);
  }

  root.PentominoSound = {
    play: play,
    unlock: unlock,
    toggle: toggle,
    setEnabled: setEnabled,
    isEnabled: function () { return sfxEnabled; },
    isSfxOn: function () { return sfxEnabled; },
    isBgmOn: function () { return bgmEnabled; },
    setSfx: setSfx,
    setBgm: setBgm,
    toggleSfx: toggleSfx,
    toggleBgm: toggleBgm,
    isPageActive: function () { return pageActive; },
    isBgmRunning: isBgmRunning,
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
    keys: Object.keys(SFX)
  };
})(typeof window !== 'undefined' ? window : globalThis);
