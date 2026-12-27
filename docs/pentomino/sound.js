/* 펜토미노 — sound.js · Web Audio API 프로시저럴 효과음 (외부 음원 없음)
 *
 *  · SFX: select · pick · place · invalid · rotate · flip · undo · hint · drop · clear
 *  · 브라우저 자동재생 정책: 첫 사용자 입력(pointerdown/keydown)에서 AudioContext를 연다.
 *  · 음소거 상태는 localStorage 'pentomino.sound.v1'('1'|'0')에 저장.
 *  · 화면 꺼짐·앱 전환·백그라운드에서 소리를 멈추고, 돌아오면 이어서 낸다.
 *    visibilitychange(hidden)·pagehide·blur → 일시정지(suspend + master gain 0)
 *    visibilitychange(표시)·pageshow·focus → 재개(resume + master gain 1)
 *    사용자의 음소거 설정은 건드리지 않는다.
 */
(function (root) {
  'use strict';
  var KEY = 'pentomino.sound.v1';
  var enabled = true;
  try {
    var raw = root.localStorage && root.localStorage.getItem(KEY);
    if (raw === '0') enabled = false;
  } catch (e) { /* 저장소를 못 쓰는 환경 무시 */ }

  var listeners = [];
  var ctx = null, master = null, noiseBuf = null, unlocked = false;
  var pageActive = !(root.document && root.document.hidden);

  function notify() {
    for (var i = 0; i < listeners.length; i++) { try { listeners[i](enabled); } catch (e) {} }
  }
  function persist() {
    try { root.localStorage.setItem(KEY, enabled ? '1' : '0'); } catch (e) {}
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
    unlocked = true;
  }

  function suspendAudio() {
    pageActive = false;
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
  }
  function onVisibilityChange() {
    if (root.document.hidden) suspendAudio(); else resumeAudio();
  }
  function syncMaster() {
    if (!ctx || !master) return;
    try { master.gain.setValueAtTime(enabled && pageActive ? 1 : 0, ctx.currentTime); } catch (e) {}
  }

  /* ── 합성 헬퍼 ─────────────────────────────────────────── */
  function tone(f0, dur, type, vol, when, f1) {
    if (!ctx) return;
    var t = ctx.currentTime + (when || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.04);
  }

  function knock(dur, vol, freq, when, q) {
    if (!ctx || !noiseBuf) return;
    var t = ctx.currentTime + (when || 0);
    var src = ctx.createBufferSource(); src.buffer = noiseBuf;
    var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 1400; f.Q.value = q || 1.1;
    var g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, vol), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t); src.stop(t + dur + 0.02);
  }

  var SFX = {
    select: function () { tone(620, 0.05, 'sine', 0.10, 0, 780); },
    pick: function () { tone(430, 0.07, 'triangle', 0.13, 0, 560); },
    drop: function () { tone(330, 0.07, 'sine', 0.09, 0, 250); },
    place: function () {
      tone(210, 0.10, 'triangle', 0.24, 0, 125);
      tone(660, 0.03, 'sine', 0.06, 0);
      knock(0.045, 0.16, 1500, 0, 1.0);
    },
    invalid: function () {
      tone(150, 0.15, 'triangle', 0.13, 0, 95);
      tone(110, 0.13, 'square', 0.035, 0.02, 88);
    },
    rotate: function () { tone(520, 0.04, 'triangle', 0.10, 0, 600); knock(0.02, 0.05, 2200, 0); },
    flip: function () { tone(420, 0.05, 'triangle', 0.10, 0, 350); },
    undo: function () { tone(390, 0.08, 'sine', 0.10, 0, 250); },
    hint: function () {
      tone(880, 0.16, 'sine', 0.09, 0);
      tone(1174.66, 0.24, 'sine', 0.07, 0.09);
    },
    clear: function () {
      var notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
      for (var i = 0; i < notes.length; i++) {
        tone(notes[i], 0.30, 'triangle', 0.14, i * 0.105);
        tone(notes[i] * 2, 0.16, 'sine', 0.035, i * 0.105);
      }
      var base = notes.length * 0.105 + 0.05;
      tone(523.25, 0.85, 'sine', 0.10, base);
      tone(659.25, 0.85, 'sine', 0.08, base);
      tone(783.99, 0.95, 'sine', 0.08, base);
      tone(1046.5, 0.95, 'triangle', 0.06, base);
      knock(0.06, 0.08, 2600, base, 0.9);
    }
  };

  function play(name) {
    if (!enabled || !unlocked || !pageActive) return;
    if (!ensure()) return;
    if (ctx.state === 'suspended' && pageActive) { try { ctx.resume(); } catch (e) {} }
    var fn = SFX[name];
    if (fn) { try { fn(); } catch (e2) {} }
  }

  function setEnabled(v) {
    enabled = !!v;
    persist();
    syncMaster();
  }
  function toggle() { setEnabled(!enabled); return enabled; }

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
    isEnabled: function () { return enabled; },
    isPageActive: function () { return pageActive; },
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
    keys: Object.keys(SFX)
  };
})(typeof window !== 'undefined' ? window : globalThis);
