/* MIT BLACKJACK · LAS VEGAS 1994 — 화면 */
(function () {
  'use strict';

  var M = window.MITB;
  var $ = function (id) { return document.getElementById(id); };

  var STORE = 'mitb.settings.v3';
  var PRACTICE_STORE = 'mitb.practice.v1';
  var RECORDS_STORE = 'mitb.records.v1';
  var settings = { colors: 4, assist: true, sound: true, bgm: false, mode: 'real' };

  var G = {
    table: null, round: null, bet: 500, phase: 'intro', decks: 6,
    prevHidden: true, animated: {}, uid: 0, guess: 0,
    checks: 0, hits: 0, note: '', lastNet: null, heatWarn: 0, shoeEnded: false,
    selectedDecks: 6, selectedMode: 'real', mode: 'real',
    /* v6: BP 편 피드백·퇴장 상태 */
    bp: { feedback: null, exit: null, coldStayed: false, lastNet: null },
    /* v7: 실전 BP — 스포터 4명 팀 · 진입 RC 1회 알림 */
    real: { team: [], index: 0, entry: null, lastResult: null },
    /* v8: 카지노 떠나기 정산 — 세션당 1회 기록 · 최고 감시 */
    sessionRecord: null, peakHeat: 0,
    /* 오늘 연습 기록 (연습 · 빅 플레이어 편) */
    pr: { date: '', bp: null }
  };
  var intro = { raf: 0, advanceTimer: 0 };
  /* v11: 결말 영상 (v12: 목표 달성 · 백오프 원금 보존/미달 · 파산) */
  var ending = { open: false, reason: null, info: null, raf: 0, timer: 0, closeTimer: 0 };
  var BET_PRESETS = [
    { v: 25, tag: '스포터' },
    { v: 250 },
    { v: 500 },
    { v: 1000 },
    { v: 2500 },
    { v: 5000, tag: 'BP 맥스' }
  ];
  var BP_PRESETS = M.BP_ONLY_PRESETS;
  var ACT_LABEL = { hit: '히트', stand: '스탠드', double: '더블', split: '스플릿', surrender: '항복' };
  var MODE_INFO = {
    real: {
      lede: '스포터 4명이 각기 다른 테이블을 지켜보다가 트루 카운트가 <em>TC +3</em> 이상이 되면 호출한다. 입장 직후 스포터가 <em>RC</em>를 딱 한 번 알려 주고, 그 뒤 베팅·카운팅·퇴장은 직접. 버려진 카드 더미로 남은 덱을 가늠하며 <em>난이도별 목표(쉬움 $30,000 · 보통 $40,000 · 어려움 $50,000)</em>에 도전한다. 감시 100%면 백오프. 실전은 전 난이도에서 RC·TC·남은 덱을 모두 숨긴다.',
      btn: 'BP 실전 입장 — 목표 $40,000'
    },
    bp: {
      lede: '이미 뜨거운 테이블(<em>TC +2 ~ +5</em>)에 바로 투입된다. <em>$250~$5,000</em> 베팅과 기본 전략(히트·스탠드·더블·스플릿·항복·보험)을 연습한다. RC·TC·남은 덱을 보며 가상 뱅크롤 · 감시 없음.',
      btn: '핫 테이블 입장 — BP 연습'
    },
    solo: {
      lede: '스포터와 빅 플레이어 역할을 혼자 한다. <em>$25</em> 최소 베팅으로 조용히 앉아 감시를 식히고, 뜨거울 때 <em>$250~$5,000</em> 고액 베팅으로 판돈을 키운다. <em>목표 금액 없이</em> 뱅크롤을 끝없이 쌓고, <em>카지노 떠나기</em>로 정산하면 솔로 랭킹에 기록된다.',
      btn: '솔로 플레이 입장 — $20,000'
    }
  };

  /* ── 사운드 ──────────────────────────────────────── */
  var Snd = {
    ctx: null, master: null, noise: null, on: true, bgmOn: false, timer: null, step: 0, next: 0,
    /* v13: 화면 꺼짐·앱 전환·백그라운드에서 소리를 멈추고 돌아오면 이어서 재생한다.
     *  사용자의 settings.sound / settings.bgm 설정은 건드리지 않는다. */
    pageActive: !(typeof document !== 'undefined' && document.hidden),
    bgmWasSuspended: false,
    init: function () {
      if (this.ctx) return;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.pageActive ? 0.7 : 0;
      this.master.connect(this.ctx.destination);
      var len = Math.floor(this.ctx.sampleRate * 0.6);
      var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
    },
    resume: function () {
      if (!this.pageActive) return;
      try { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); } catch (e) {}
    },
    can: function () { return !!(this.ctx && this.on && this.pageActive); },
    tone: function (freq, t0, dur, type, peak) {
      if (!this.can()) return;
      var o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(this.master);
      o.start(t0); o.stop(t0 + dur + 0.03);
    },
    noiseHit: function (t0, dur, peak, hz, q) {
      if (!this.can()) return;
      var s = this.ctx.createBufferSource(); s.buffer = this.noise;
      var f = this.ctx.createBiquadFilter(); f.type = 'bandpass';
      f.frequency.value = hz; f.Q.value = q || 1.2;
      var g = this.ctx.createGain();
      g.gain.setValueAtTime(peak, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      s.connect(f); f.connect(g); g.connect(this.master);
      s.start(t0); s.stop(t0 + dur + 0.02);
    },
    chip: function () {
      var t = this.now();
      this.tone(1180, t, 0.05, 'triangle', 0.10);
      this.tone(1580, t + 0.02, 0.06, 'triangle', 0.05);
    },
    deal: function (i) {
      var t = this.now() + (i || 0) * 0.085;
      this.noiseHit(t, 0.09, 0.20, 2600, 0.8);
      this.tone(180, t, 0.05, 'sine', 0.05);
    },
    flip: function () {
      var t = this.now();
      this.noiseHit(t, 0.12, 0.16, 1900, 0.9);
      this.tone(320, t + 0.02, 0.07, 'triangle', 0.05);
    },
    win: function () {
      var t = this.now();
      [784, 988, 1319].forEach(function (f, i) { Snd.tone(f, t + i * 0.06, 0.24, 'triangle', 0.09); });
    },
    blackjack: function () {
      var t = this.now();
      [523, 659, 784, 1047, 1319].forEach(function (f, i) { Snd.tone(f, t + i * 0.075, 0.36, 'triangle', 0.10); });
    },
    lose: function () {
      var t = this.now();
      this.tone(196, t, 0.22, 'sine', 0.08);
      this.tone(147, t + 0.09, 0.3, 'sine', 0.07);
    },
    push: function () {
      var t = this.now();
      this.tone(392, t, 0.14, 'sine', 0.07);
      this.tone(392, t + 0.12, 0.16, 'sine', 0.05);
    },
    shuffle: function () {
      var t = this.now();
      for (var i = 0; i < 9; i++) this.noiseHit(t + i * 0.055, 0.07, 0.14, 1400 + i * 220, 0.7);
    },
    warn: function () {
      var t = this.now();
      this.tone(155, t, 0.18, 'square', 0.06);
      this.tone(155, t + 0.22, 0.18, 'square', 0.06);
    },
    now: function () { return this.ctx ? this.ctx.currentTime + 0.01 : 0; },

    bgmStart: function () {
      this.bgmOn = true;
      if (!this.ctx || !this.pageActive) return;
      this.step = 0;
      this.next = this.ctx.currentTime + 0.15;
      if (this.timer) return;
      var self = this;
      this.timer = setInterval(function () { self.schedule(); }, 120);
    },
    bgmStop: function () {
      this.bgmOn = false;
      if (this.timer) { clearInterval(this.timer); this.timer = null; }
    },
    /* 백그라운드: BGM 스케줄러 정지 · 마스터 게인 0 · AudioContext suspend. */
    pauseAudio: function () {
      if (!this.pageActive) return;
      this.pageActive = false;
      if (this.timer) { clearInterval(this.timer); this.timer = null; }
      this.bgmWasSuspended = this.bgmOn;
      if (!this.ctx) return;
      try {
        if (this.master) {
          if (this.master.gain.cancelScheduledValues) this.master.gain.cancelScheduledValues(this.ctx.currentTime);
          this.master.gain.setValueAtTime(0, this.ctx.currentTime);
          this.master.gain.value = 0;
        }
      } catch (e) { try { this.master.gain.value = 0; } catch (e2) {} }
      try { if (this.ctx.suspend) this.ctx.suspend(); } catch (e) {}
    },
    /* 복귀: 소리·BGM 설정이 켜져 있을 때만 게인 복원 · resume · BGM 재시작. */
    resumeAudio: function () {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (this.pageActive) return;
      this.pageActive = true;
      if (this.ctx) {
        try {
          if (this.master) {
            if (this.master.gain.cancelScheduledValues) this.master.gain.cancelScheduledValues(this.ctx.currentTime);
            this.master.gain.setValueAtTime(0.7, this.ctx.currentTime);
            this.master.gain.value = 0.7;
          }
        } catch (e) { try { this.master.gain.value = 0.7; } catch (e2) {} }
        try { if (this.ctx.state === 'suspended') this.ctx.resume(); } catch (e) {}
      }
      var was = this.bgmWasSuspended;
      this.bgmWasSuspended = false;
      if (was && settings.bgm && settings.sound && this.on) this.bgmStart();
    },
    schedule: function () {
      if (!this.ctx || !this.bgmOn || !this.on || !this.pageActive) return;
      var spb = 0.42;
      while (this.next < this.ctx.currentTime + 0.5) {
        this.step_(this.step, this.next, spb);
        this.next += spb;
        this.step++;
      }
    },
    step_: function (step, t, spb) {
      var bar = Math.floor(step / 8) % 4;
      var beat = step % 8;
      var bass = [73.42, 87.31, 82.41, 65.41][bar];
      var fifth = [110, 130.81, 123.47, 98][bar];
      /* 베이스 워킹 */
      if (beat % 2 === 0) {
        var f = beat === 4 ? fifth : bass;
        this.tone(f, t, spb * 1.5, 'triangle', 0.055);
      }
      /* 브러시 하이햇 */
      this.noiseHit(t, 0.05, beat === 0 ? 0.035 : 0.022, 7200, 0.9);
      /* 낮은 피아노 컴핑 */
      if (beat === 0 || beat === 5) {
        var chord = bar === 0 ? [220, 261.63, 329.63] : bar === 1 ? [233.08, 293.66, 349.23]
          : bar === 2 ? [246.94, 311.13, 369.99] : [196, 246.94, 293.66];
        for (var i = 0; i < chord.length; i++) this.tone(chord[i], t, spb * 2.2, 'sine', 0.022);
      }
    }
  };

  /* ── 저장 ────────────────────────────────────────── */
  function loadSettings() {
    try {
      var raw = localStorage.getItem(STORE);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          settings.colors = o.colors === 2 ? 2 : 4;
          settings.assist = o.assist !== false;
          settings.sound = o.sound !== false;
          settings.bgm = !!o.bgm;
          settings.mode = o.mode === 'bp' ? 'bp' : (o.mode === 'solo' || o.mode === 'full') ? 'solo' : 'real';
        }
      }
    } catch (e) { /* 저장소를 못 쓰면 기본값 */ }
    Snd.on = settings.sound;
  }
  function saveSettings() {
    try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch (e) {}
  }

  /* ── v6/v7: 오늘의 연습 기록 (연습 · 빅 플레이어 편, 날짜가 바뀌면 새로 시작) ── */
  function todayKey() {
    var d = new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  }
  function loadPractice() {
    var okLoad = false;
    try {
      var raw = localStorage.getItem(PRACTICE_STORE);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && o.date === todayKey()) {
          G.pr.bp = new M.BPStats(o.bp || {});
          G.pr.date = o.date;
          okLoad = true;
        }
      }
    } catch (e) {}
    if (!okLoad) {
      G.pr.bp = new M.BPStats();
      G.pr.date = todayKey();
      savePractice();
    }
  }
  function ensureToday() {
    if (G.pr.date !== todayKey()) {
      G.pr.bp = new M.BPStats();
      G.pr.date = todayKey();
      savePractice();
    }
  }
  function savePractice() {
    try {
      localStorage.setItem(PRACTICE_STORE, JSON.stringify({
        date: G.pr.date || todayKey(),
        bp: G.pr.bp ? G.pr.bp.toJSON() : {}
      }));
    } catch (e) {}
  }

  /* ── 도우미 ──────────────────────────────────────── */
  function money(n) {
    if (n == null || isNaN(n)) return '—';
    var neg = n < 0; n = Math.abs(n);
    var cents = Math.round(n * 100) % 100 !== 0;
    var s = n.toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 });
    return (neg ? '−$' : '$') + s;
  }
  function signed(n) {
    var s = money(Math.abs(n));
    return (n > 0 ? '+' : n < 0 ? '−' : '') + s;
  }
  function fmtSigned(n) { return (n > 0 ? '+' : '') + n; }
  function pct(v) { return v == null ? '—' : Math.round(v) + '%'; }
  function actLabel(a) { return ACT_LABEL[a] || a; }
  function bpVisTc() {
    if (!G.table) return 0;
    return M.trueCount(G.table.visibleCount(), G.table.shoe.decksRemaining());
  }
  function suitSym(s) { return M.SUIT_SYMBOLS[s]; }

  function uidFor(c) {
    if (!c.uid) c.uid = ++G.uid;
    return c.uid;
  }

  function cardEl(c, opts) {
    opts = opts || {};
    uidFor(c);
    var d = document.createElement('div');
    d.className = 'card';
    d.setAttribute('data-suit', c.s);
    var sym = suitSym(c.s);
    d.innerHTML = '<div class="flip">' +
      '<div class="face front"><span class="r">' + c.r + '</span><span class="mid">' + sym + '</span><span class="s">' + sym + '</span></div>' +
      '<div class="face back"></div></div>';
    var isNew = !G.animated[c.uid];
    if (opts.hole && G.round && G.round.holeHidden) {
      d.classList.add('down');
      isNew = true;
    }
    if (isNew) {
      G.animated[c.uid] = 1;
      d.classList.add(opts.hole ? 'deal-in' : 'deal-in');
      d.style.setProperty('--d', (opts.delay || 0) + 'ms');
    } else if (opts.revealing) {
      d.classList.add('revealing');
    }
    return d;
  }

  function placeholder() {
    var d = document.createElement('div');
    d.className = 'card ph';
    return d;
  }

  /* ── 렌더 ────────────────────────────────────────── */
  function render() {
    var t = G.table;
    var mode = G.mode;
    $('app').className = 'app' + (settings.colors === 4 ? ' four' : '') + ' mode-' + mode;
    document.body.classList.toggle('mode-bp', mode === 'bp');
    document.body.classList.toggle('mode-real', mode === 'real');
    $('modeChip').textContent = mode === 'real' ? 'BP 실전' : mode === 'bp' ? 'BP 연습' : '솔로 플레이';

    var assist = settings.assist;
    var heat = t ? t.heat : 0;
    var tcNow = null;
    if (t && (mode === 'real' || mode === 'solo') && G.phase !== 'intro') {
      if (t.heat > G.peakHeat) G.peakHeat = Math.round(t.heat);
    }

    /* 모드별 HUD 통계 */
    if (mode === 'bp') {
      var bps = G.pr.bp;
      $('kBank').textContent = '연습 뱅크롤';
      $('vBank').textContent = t ? money(t.bankroll) : money(M.PRACTICE_BANKROLL);
      $('kBet').textContent = '베팅';
      $('vBet').textContent = G.bet > 0 ? money(G.bet) : '—';
      $('kHeat').textContent = '기본전략';
      $('vHeat').textContent = pct(bps.accuracy());
      $('vHeat').style.fontSize = '14px';
      $('heatFill').style.width = '0%';
      $('heatBar').classList.remove('warn');
    } else {
      $('kBank').textContent = '뱅크롤';
      $('vBank').textContent = t ? money(t.bankroll) : money(M.START_BANKROLL);
      $('kBet').textContent = '베팅';
      $('vBet').textContent = G.bet > 0 ? money(G.bet) : '—';
      $('kHeat').textContent = '감시';
      $('vHeat').textContent = Math.round(heat) + '%';
      $('vHeat').style.fontSize = '12px';
      $('heatFill').style.width = Math.min(100, heat) + '%';
      $('heatBar').classList.toggle('warn', heat >= 60);
    }

    /* 카운트 행 표시 규칙 (v8)
     *  실전(real): 난이도와 관계없이 RC·TC·남은 덱·진행률 모두 숨김
     *  연습 BP(bp): RC·TC·남은 덱 모두 표시
     *  솔로 플레이(solo): 기존 연습/실전 토글 유지 (스포터·빅 플레이어 혼자 수행) */
    var showCounts = false;
    if (t) {
      if (mode === 'real') showCounts = false;
      else if (mode === 'bp') showCounts = true;
      else showCounts = assist;
    }
    $('countRow').classList.toggle('off', !showCounts);
    $('countRow').classList.remove('easy-tc');
    $('btnMode').style.display = mode === 'real' ? 'none' : '';
    $('btnMode').textContent = assist ? '연습' : '실전';
    $('btnMode').classList.toggle('on', !assist);
    $('btnColors').textContent = settings.colors === 4 ? '4색' : '2색';
    $('btnSound').textContent = '♪';
    $('btnSound').classList.toggle('muted', !settings.sound);

    /* v10: 목표 진행 표시 (실전=난이도별 목표 · 솔로 플레이=무제한 · 연습 BP 는 숨김) */
    var goalRowEl = $('goalRow');
    if (goalRowEl) {
      if (mode === 'bp') {
        goalRowEl.style.display = 'none';
        goalRowEl.classList.remove('endless', 'done');
      } else if (mode === 'solo') {
        goalRowEl.style.display = '';
        goalRowEl.classList.add('endless');
        goalRowEl.classList.remove('done');
        $('pGoal').textContent = '무제한';
        $('pGoalPct').textContent = '';
        $('goalFill').style.width = '0%';
      } else {
        goalRowEl.style.display = '';
        goalRowEl.classList.remove('endless');
        var goalAmt = t ? t.goal : M.bpGoalForDecks(G.decks);
        var bankNow = t ? t.bankroll : M.START_BANKROLL;
        var goalPct = goalAmt > 0 ? Math.max(0, Math.min(100, Math.round(bankNow / goalAmt * 100))) : 0;
        $('pGoal').textContent = money(goalAmt);
        $('pGoalPct').textContent = goalPct + '%';
        $('goalFill').style.width = goalPct + '%';
        goalRowEl.classList.toggle('done', bankNow >= goalAmt);
      }
    }

    if (t && showCounts) {
      var rc = t.visibleCount();
      var decksLeft = t.shoe.decksRemaining();
      var tc = M.trueCount(rc, decksLeft);
      tcNow = tc;
      $('pRC').textContent = 'RC ' + (rc > 0 ? '+' : '') + rc;
      $('pRC').className = 'pill' + (rc > 0 ? ' pos' : rc < 0 ? ' neg' : '');
      $('pDecks').textContent = decksLeft.toFixed(1) + '덱';
      var prog = Math.min(100, t.shoe.progress() * 100);
      $('shoeFill').style.width = prog + '%';
      $('pShoe').textContent = Math.round(prog) + '%';
      $('pTC').textContent = 'TC ' + (tc > 0 ? '+' : '') + tc;
      $('pTC').className = 'pill' + (tc > 0 ? ' pos' : tc < 0 ? ' neg' : '');
    } else if (t) {
      /* 숨김 상태에서는 카운트 숫자가 DOM에도 남지 않게 비운다 */
      $('pRC').textContent = ''; $('pTC').textContent = ''; $('pDecks').textContent = '';
      $('pShoe').textContent = ''; $('shoeFill').style.width = '0%';
    }

    /* 고카운트 신호 배지: 연습 모드(bp·full)에서만. 실전 BP 화면에는 절대 표시하지 않는다 */
    if (mode === 'bp' && t && showCounts) tcNow = M.trueCount(t.visibleCount(), t.shoe.decksRemaining());
    var bpOn = !!(t && mode !== 'real' && assist && tcNow != null && tcNow >= M.BP_CALL_TC && G.phase === 'bet');
    $('bpSignal').classList.toggle('show', bpOn);
    if (bpOn) {
      $('bpSignalTc').textContent = 'TC +' + tcNow;
      $('app').classList.add('bp-mode');
    }

    renderDiscardTray();
    renderSpotterEntry();
    renderDealer();
    renderHands();
    renderBar();
  }

  /* v7: 버려진 카드 더미 — 실제 dealt/(decks*52) 비율 = 높이. 1덱=52장 눈금, 숫자 라벨 없음 */
  function renderDiscardTray() {
    var el = $('discardTray');
    var t = G.table;
    if (!t || G.mode !== 'real') { el.style.display = 'none'; return; }
    el.style.display = '';
    var shoe = t.shoe;
    var info = M.discardTrayInfo(shoe.dealtCount, shoe.decks);
    $('discardFill').style.height = (info.ratio * 100).toFixed(2) + '%';
    el.setAttribute('data-ratio', info.ratio.toFixed(4));
    el.setAttribute('data-dealt', String(info.dealt));
    el.setAttribute('data-decks', String(shoe.decks));
    el.style.setProperty('--ratio', info.ratio.toFixed(4));
    var marks = $('discardMarks');
    if (marks.getAttribute('data-decks') !== String(shoe.decks)) {
      marks.setAttribute('data-decks', String(shoe.decks));
      var html = '';
      for (var i = 1; i < shoe.decks; i++) {
        html += '<i style="bottom:' + (i / shoe.decks * 100).toFixed(4) + '%"></i>';
      }
      marks.innerHTML = html;
    }
  }

  /* v7: 스포터 진입 RC 알림 — 입장 직후 한 번만. 확인/첫 딜 후 닫히면 다시 보지 않는다 */
  function renderSpotterEntry() {
    var box = $('spotterNotice');
    var tag = $('spotterTag');
    var t = G.table;
    if (G.mode !== 'real' || !t || G.phase === 'ended' || !G.real.entry) {
      box.style.display = 'none';
      tag.style.display = 'none';
      return;
    }
    var entry = G.real.entry;
    var show = entry.canShow();
    box.style.display = show ? '' : 'none';
    if (show) $('spotterNoticeText').textContent = entry.reveal() || '';
    var team = G.real.team || [];
    if (team[G.real.index]) {
      tag.style.display = '';
      tag.textContent = '스포터 ' + team[G.real.index].label + ' 테이블';
    } else tag.style.display = 'none';
  }

  function renderDealer() {
    var box = $('dealerHand');
    var r = G.round;
    box.innerHTML = '';
    box.classList.toggle('compact', !!(r && r.dealer.length > 4));

    if (!r) {
      box.appendChild(placeholder());
      box.appendChild(placeholder());
      $('dealerTotal').textContent = '—';
      $('dealerTotal').className = '';
      return;
    }
    var hidden = r.holeHidden;
    var revealNow = G.prevHidden && !hidden;
    r.dealer.forEach(function (c, i) {
      var isHole = i === 1 && r.dealer.length === 2 && r.hands[0] && !r.hands[0].blackjack;
      box.appendChild(cardEl(c, {
        hole: i === 1,
        delay: i * 45,
        revealing: i === 1 && revealNow
      }));
    });
    var hv = hidden ? M.handValue([r.dealer[0]]) : M.handValue(r.dealer);
    var lab = hidden ? hv.total + ' +' : hv.total + (hv.total > 21 ? ' 버스트' : (hv.soft ? ' (소프트)' : ''));
    $('dealerTotal').textContent = lab;
    $('dealerTotal').className = hv.total > 21 && !hidden ? 'bust' : (r.dealerBJ ? 'bj' : '');
    G.prevHidden = hidden;
  }

  function renderHands() {
    var ph = $('playerHands');
    var r = G.round;
    ph.innerHTML = '';
    if (!r) {
      ph.dataset.count = '1';
      var cell = document.createElement('div');
      cell.className = 'hand-cell';
      var h = document.createElement('div'); h.className = 'hand';
      h.appendChild(placeholder()); h.appendChild(placeholder());
      cell.appendChild(h);
      ph.appendChild(cell);
      return;
    }
    ph.dataset.count = Math.min(4, Math.max(1, r.hands.length));

    r.hands.forEach(function (hand, i) {
      var active = r.phase === 'play' && i === r.currentIndex && !hand.done;
      var cell = document.createElement('div');
      cell.className = 'hand-cell' + (active ? ' active' : '');

      var row = document.createElement('div');
      row.className = 'hand' + (hand.cards.length > 4 ? ' compact' : '');
      hand.cards.forEach(function (c, j) {
        row.appendChild(cardEl(c, { delay: j * 45 }));
      });
      cell.appendChild(row);

      var meta = document.createElement('div');
      meta.className = 'hand-meta';
      var hv = M.handValue(hand.cards);
      var res = r.results && r.results[i];
      var val = document.createElement('span');
      val.className = 'val' + (hv.total > 21 ? ' bust' : hand.blackjack ? ' bj' : '');
      val.textContent = hv.total > 21 ? hv.total + ' 버스트' : (hand.blackjack ? 'BLACKJACK' : hv.total);
      var stake = document.createElement('span');
      stake.className = 'stake';
      stake.textContent = money(hand.bet);
      meta.appendChild(val);
      meta.appendChild(stake);

      if (res) {
        var out = document.createElement('span');
        out.className = 'val';
        var txt = res.result === 'win' ? '승' : res.result === 'lose' ? '패' :
          res.result === 'push' ? '푸시' : res.result === 'blackjack' ? '블랙잭' :
          res.result === 'bust' ? '버스트' : '항복';
        var cls = res.result === 'win' || res.result === 'blackjack' ? 'bj' : (res.result === 'lose' || res.result === 'bust' ? 'bust' : '');
        out.className = 'val ' + cls;
        out.textContent = '· ' + txt;
        meta.appendChild(out);
      }
      cell.appendChild(meta);
      ph.appendChild(cell);
    });
  }

  function fbHtml(fb) {
    if (!fb) return '';
    return '<span class="fb ' + (fb.ok ? 'ok' : 'miss') + '">' + fb.text + '</span>';
  }

  /* ── v7: 실전 BP 바 (스포터 4명 · RC 1회 알림 · 카운트 숫자 비노출) ── */
  function renderRealBar(bar, note, t) {
    var r = G.round;
    var team = G.real.team || [];
    var spotLabel = team[G.real.index] ? team[G.real.index].label : 'A';
    if (G.phase === 'ended') {
      note.innerHTML = G.note || '';
      var acts0 = document.createElement('div');
      acts0.className = 'actions';
      acts0.innerHTML = '<button class="btn primary" data-act="settle">정산 보기</button>';
      bar.appendChild(acts0);
      bindBar(bar);
      return;
    }
    if (G.phase === 'insurance') {
      note.innerHTML = '딜러 A — 보험 <b>' + money(r.baseBet / 2) + '</b>을 들까요?';
      var canIns = t.bankroll >= r.baseBet / 2;
      var acts1 = document.createElement('div');
      acts1.className = 'actions';
      acts1.innerHTML =
        '<button class="btn ghost" data-act="noins" style="flex:1">아니오</button>' +
        '<button class="btn gold" data-act="ins"' + (canIns ? '' : ' disabled') + '>보험 든다</button>';
      bar.appendChild(acts1);
      bindBar(bar);
      return;
    }
    if (G.phase === 'play') {
      var acts = G.table.availableActions();
      var h = r.currentHand();
      var hv = M.handValue(h.cards);
      var upv = M.handValue([r.dealer[0]]).total;
      var info = r.hands.length > 1
        ? '스포터 ' + spotLabel + ' · 핸드 ' + (r.currentIndex + 1) + ' / ' + r.hands.length + ' — ' + hv.total + ' vs ' + upv
        : '스포터 ' + spotLabel + ' · 내 ' + hv.total + ' vs 딜러 ' + upv;
      note.innerHTML = info;
      var acts2 = document.createElement('div');
      acts2.className = 'actions';
      acts.forEach(function (a) {
        var b = document.createElement('button');
        b.className = 'btn' + (a === 'stand' ? ' stand' : '');
        b.setAttribute('data-act', a);
        b.textContent = actLabel(a);
        if (a === 'double') b.title = money(h.bet) + ' 추가';
        acts2.appendChild(b);
      });
      bar.appendChild(acts2);
      bindBar(bar);
      return;
    }
    /* 베팅 차례 */
    if (t.shoe.cutReached()) {
      note.innerHTML = '컷 카드 — 다음 스포터 테이블로 이동';
      var actsC = document.createElement('div');
      actsC.className = 'actions';
      actsC.innerHTML = '<button class="btn primary" data-act="leave">다음 스포터 테이블</button>';
      bar.appendChild(actsC);
      bindBar(bar);
      return;
    }
    var noteHtml = '스포터 ' + spotLabel + ' 테이블';
    if (G.real.lastResult != null) noteHtml += ' · 지난 판 <b>' + signed(G.real.lastResult) + '</b>';
    note.innerHTML = noteHtml;

    var grid = document.createElement('div');
    grid.className = 'presets bp';
    var cap = Math.min(t.maxBet, t.bankroll);
    BP_PRESETS.forEach(function (v) {
      var b = document.createElement('button');
      b.className = 'preset' + (G.bet === v ? ' sel' : '');
      b.setAttribute('data-bet', v);
      b.innerHTML = '<b>$' + v.toLocaleString('en-US') + '</b>' + (v === 5000 ? '<span>MAX</span>' : '');
      b.disabled = v > cap;
      grid.appendChild(b);
    });
    bar.appendChild(grid);

    var acts3 = document.createElement('div');
    acts3.className = 'actions bp-actions';
    acts3.innerHTML = '<button class="btn ghost" data-act="leave">테이블 빠지기</button>' +
      '<button class="btn primary" data-act="deal">딜 · ' + money(G.bet) + '</button>';
    bar.appendChild(acts3);
    bindBar(bar);
  }

  function renderBpBar(bar, note, t) {
    var r = G.round;
    if (G.phase === 'exited') {
      var ex = G.bp.exit || {};
      note.innerHTML = ex.text ? fbHtml({ ok: ex.kind === 'timely', text: ex.text }) : '';
      var acts0 = document.createElement('div');
      acts0.className = 'actions';
      acts0.innerHTML = '<button class="btn ghost" data-act="summary">요약</button>' +
        '<button class="btn primary" data-act="bptable">새 핫 테이블 입장</button>';
      bar.appendChild(acts0);
      bindBar(bar);
      return;
    }
    if (G.phase === 'insurance') {
      var insHint = settings.assist ? ' · 정석 <b>' + (bpVisTc() >= M.INSURANCE_TC ? '듣기' : '아니오') + '</b>' : '';
      note.innerHTML = '딜러 A — 보험 <b>' + money(r.baseBet / 2) + '</b>을 들까요?' + insHint;
      var acts1 = document.createElement('div');
      acts1.className = 'actions';
      acts1.innerHTML =
        '<button class="btn ghost" data-act="noins" style="flex:1">아니오</button>' +
        '<button class="btn gold" data-act="ins">보험 든다</button>';
      bar.appendChild(acts1);
      bindBar(bar);
      return;
    }
    if (G.phase === 'play') {
      var acts = G.table.availableActions();
      var h = r.currentHand();
      var hv = M.handValue(h.cards);
      var upv = M.handValue([r.dealer[0]]).total;
      var info = r.hands.length > 1
        ? '핸드 ' + (r.currentIndex + 1) + ' / ' + r.hands.length + ' — ' + hv.total + ' vs ' + upv
        : '내 ' + hv.total + ' vs 딜러 ' + upv;
      var hint = '';
      if (settings.assist) {
        var exAct = M.expectedBasicAction(h.cards, M.rankValue(r.dealer[0].r), acts);
        hint = ' · 정석 <b>' + actLabel(exAct) + '</b>';
      }
      note.innerHTML = (G.bp.feedback ? fbHtml(G.bp.feedback) + '<br>' : '') + info + hint;
      var acts2 = document.createElement('div');
      acts2.className = 'actions';
      acts.forEach(function (a) {
        var b = document.createElement('button');
        b.className = 'btn' + (a === 'stand' ? ' stand' : '');
        b.setAttribute('data-act', a);
        b.textContent = actLabel(a);
        if (a === 'double') b.title = money(h.bet) + ' 추가';
        acts2.appendChild(b);
      });
      bar.appendChild(acts2);
      bindBar(bar);
      return;
    }
    /* BP 베팅 차례 */
    if (t.shoe.cutReached()) {
      note.innerHTML = '컷 카드 — 이번 슈 종료 · 새 핫 테이블로 이동';
      var actsC = document.createElement('div');
      actsC.className = 'actions';
      actsC.innerHTML = '<button class="btn ghost" data-act="summary">요약</button>' +
        '<button class="btn primary" data-act="bptable">새 핫 테이블 입장</button>';
      bar.appendChild(actsC);
      bindBar(bar);
      return;
    }
    var tcNow = bpVisTc();
    var noteHtml = (G.bp.feedback ? fbHtml(G.bp.feedback) + '<br>' : '');
    noteHtml += (G.bp.lastNet != null ? '지난 판 <b>' + signed(G.bp.lastNet) + '</b> · ' : '') +
      'TC ' + fmtSigned(tcNow) + ' · ' + t.shoe.decksRemaining().toFixed(1) + '덱 남음';
    note.innerHTML = noteHtml;

    var grid = document.createElement('div');
    grid.className = 'presets bp';
    var cap = Math.min(t.maxBet, t.bankroll);
    BP_PRESETS.forEach(function (v) {
      var b = document.createElement('button');
      b.className = 'preset' + (G.bet === v ? ' sel' : '');
      b.setAttribute('data-bet', v);
      b.innerHTML = '<b>$' + v.toLocaleString('en-US') + '</b>' + (v === 5000 ? '<span>MAX</span>' : '');
      b.disabled = v > cap;
      grid.appendChild(b);
    });
    bar.appendChild(grid);

    /* v10: 연습 BP 에서는 '테이블 빠지기' 제거 — 새 핫 테이블 + 딜만 */
    var acts3 = document.createElement('div');
    acts3.className = 'actions bp-actions';
    acts3.innerHTML = '<button class="btn ghost" data-act="bptable">새 핫 테이블</button>' +
      '<button class="btn primary" data-act="deal">딜 · ' + money(G.bet) + '</button>';
    bar.appendChild(acts3);
    bindBar(bar);
  }

  function renderBar() {
    var bar = $('bar');
    var t = G.table;
    bar.innerHTML = '';

    var note = document.createElement('div');
    note.className = 'bar-note';
    bar.appendChild(note);

    if (!t) { note.textContent = ''; return; }

    if (G.mode === 'real') { renderRealBar(bar, note, t); return; }
    if (G.mode === 'bp') { renderBpBar(bar, note, t); return; }

    if (G.phase === 'ended') {
      note.innerHTML = G.note || '';
      var acts0 = document.createElement('div');
      acts0.className = 'actions';
      acts0.innerHTML = '<button class="btn primary" data-act="settle">정산 보기</button>';
      bar.appendChild(acts0);
      bindBar(bar);
      return;
    }

    if (G.phase === 'insurance') {
      var r = G.round;
      note.innerHTML = '딜러 A — 보험 <b>' + money(r.baseBet / 2) + '</b>을 들까요?';
      var acts1 = document.createElement('div');
      acts1.className = 'actions';
      var canIns = t.bankroll >= r.baseBet / 2;
      acts1.innerHTML =
        '<button class="btn ghost" data-act="noins" style="flex:1">아니오</button>' +
        '<button class="btn gold" data-act="ins"' + (canIns ? '' : ' disabled') + '>보험 든다</button>';
      bar.appendChild(acts1);
      bindBar(bar);
      return;
    }

    if (G.phase === 'play') {
      var acts = G.table.availableActions();
      note.innerHTML = G.round.hands.length > 1
        ? '핸드 ' + (G.round.currentIndex + 1) + ' / ' + G.round.hands.length + ' — ' +
          M.handValue(G.round.currentHand().cards).total + ' vs ' + M.handValue([G.round.dealer[0]]).total
        : '내 ' + M.handValue(G.round.currentHand().cards).total + ' vs 딜러 ' + M.handValue([G.round.dealer[0]]).total;
      var acts2 = document.createElement('div');
      acts2.className = 'actions';
      var label = { hit: '히트', stand: '스탠드', double: '더블', split: '스플릿', surrender: '항복' };
      acts.forEach(function (a) {
        var b = document.createElement('button');
        b.className = 'btn' + (a === 'stand' ? ' stand' : '');
        b.setAttribute('data-act', a);
        b.textContent = label[a];
        if (a === 'double') b.title = money(G.round.currentHand().bet) + ' 추가';
        acts2.appendChild(b);
      });
      bar.appendChild(acts2);
      bindBar(bar);
      return;
    }

    /* 베팅 */
    var noteTxt;
    if (G.lastNet != null) {
      var hd = t.lastHeatDelta || 0;
      var hdTxt = (hd > 0 ? '+' : hd < 0 ? '−' : '') + Math.abs(Math.round(hd * 10) / 10);
      noteTxt = '지난 판 <b>' + signed(G.lastNet) + '</b> · 감시 <b>' + hdTxt + '</b> · 뱅크롤 ' + money(t.bankroll);
    } else {
      noteTxt = '스포터 $25 · 빅 플레이어 최대 $5,000 · 컷 카드 75%';
    }
    if (t.shoe.cutReached()) noteTxt = '컷 카드 — 이번 슈 종료 · 셔플 후 시작';
    note.innerHTML = noteTxt;

    var grid = document.createElement('div');
    grid.className = 'presets';
    var cap = Math.min(t.maxBet, t.bankroll);
    BET_PRESETS.forEach(function (p) {
      var b = document.createElement('button');
      b.className = 'preset' + (G.bet === p.v ? ' sel' : '');
      b.setAttribute('data-bet', p.v);
      var amt = document.createElement('b');
      amt.textContent = '$' + p.v.toLocaleString('en-US');
      b.appendChild(amt);
      if (p.tag) {
        var tag = document.createElement('span');
        tag.textContent = p.tag;
        b.appendChild(tag);
      }
      b.disabled = p.v > cap;
      grid.appendChild(b);
    });
    bar.appendChild(grid);

    var acts3 = document.createElement('div');
    acts3.className = 'actions';
    var countBtn = (!settings.assist || G.shoeEnded) ? '<button class="btn ghost" data-act="check">카운트</button>' : '';
    acts3.innerHTML = countBtn +
      '<button class="btn primary" data-act="deal">' + (G.bet >= t.minBet ? '딜 · ' + money(G.bet) : '베팅하세요') + '</button>';
    bar.appendChild(acts3);
    bindBar(bar);
  }

  function bindBar(bar) {
    bar.querySelectorAll('[data-bet]').forEach(function (b) {
      b.addEventListener('click', function () { chooseBet(parseInt(b.getAttribute('data-bet'), 10)); });
    });
    bar.querySelectorAll('[data-act]').forEach(function (b) {
      b.addEventListener('click', function () { onBarAction(b.getAttribute('data-act')); });
    });
  }

  /* ── 동작 ────────────────────────────────────────── */
  function onBarAction(a) {
    Snd.resume();
    if (a === 'deal') return deal();
    if (a === 'ins') return insurance(true);
    if (a === 'noins') return insurance(false);
    if (a === 'check') return openCheck();
    if (a === 'settle') return showEnd();
    if (a === 'summary') return openPracticeSummary();
    if (a === 'bptable') return bpNewHotTable();
    if (a === 'leave') return G.mode === 'real' ? realLeaveTable() : bpLeaveTable();
    if (['hit', 'stand', 'double', 'split', 'surrender'].indexOf(a) >= 0) return act(a);
  }

  /* 빠른 베팅 프리셋: 누르면 그 금액으로 바로 설정 ($25 스포터 … $5,000 BP 맥스) */
  function chooseBet(v) {
    if (!G.table || G.phase !== 'bet') return;
    var t = G.table;
    var cap = Math.min(t.maxBet, t.bankroll);
    if (v > cap) return;
    if (G.bet === v) return;
    G.bet = v;
    Snd.resume();
    Snd.chip();
    render();
  }

  function deal() {
    if (!G.table || G.phase !== 'bet') return;
    if (G.mode === 'real') return realDeal();
    if (G.mode === 'bp') return bpDeal();
    var t = G.table;
    if (G.bet < t.minBet) { flash('최소 베팅 ' + money(t.minBet)); return; }
    if (G.bet > t.bankroll) { flash('뱅크롤이 부족합니다'); return; }

    var shuffled = false;
    if (t.shoe.cutReached()) {
      t.shuffleShoe();
      G.animated = {};
      G.shoeEnded = false;
      shuffled = true;
      Snd.shuffle();
      flash('컷 카드 · 75% 소진 — 셔플');
    }

    G.lastNet = null;
    G.round = t.startRound(G.bet);
    if (!G.round) { flash('베팅을 확인하세요'); return; }
    G.prevHidden = true;
    G.phase = G.round.phase === 'settled' ? 'bet' : (G.round.phase === 'insurance' ? 'insurance' : 'play');

    for (var i = 0; i < 4; i++) Snd.deal(i);
    if (G.round.phase === 'settled') { settleView(); }
    render();
  }

  function insurance(yes) {
    if (!G.round || G.round.phase !== 'insurance') return;
    if (G.mode === 'bp') {
      ensureToday();
      var tcVis = bpVisTc();
      var jIns = G.pr.bp.recordInsurance(tcVis, yes);
      savePractice();
      G.bp.feedback = jIns.ok
        ? { ok: true, text: '보험 ✓ <b>' + (yes ? '듣기' : '아니오') + '</b>' }
        : { ok: false, text: '보험 ✗ 정석은 <b>' + (jIns.expectedTake ? '듣기' : '아니오') + '</b> (TC ' + fmtSigned(tcVis) + ')' };
    }
    Snd.chip();
    G.table.takeInsurance(yes);
    if (yes) flash('보험 ' + money(G.round.baseBet / 2));
    if (G.round.phase === 'settled') {
      settleView();
    } else {
      G.phase = 'play';
    }
    if (!G.round.holeHidden && G.prevHidden) Snd.flip();
    render();
  }

  function act(a) {
    if (!G.round || G.round.phase !== 'play') return;
    var expected = null;
    if (G.mode === 'bp') {
      var h0 = G.round.currentHand();
      var acts0 = G.table.availableActions();
      expected = M.expectedBasicAction(h0.cards, M.rankValue(G.round.dealer[0].r), acts0);
    }
    Snd.chip();
    G.table.act(a);
    var r = G.round;

    if (G.mode === 'bp' && expected != null) {
      ensureToday();
      var jAct = G.pr.bp.recordAction(expected, a);
      savePractice();
      G.bp.feedback = jAct.ok
        ? { ok: true, text: '정석 ✓ <b>' + actLabel(a) + '</b>' }
        : { ok: false, text: '정석 ✗ 정석은 <b>' + actLabel(jAct.expected) + '</b>' };
    }

    if (a === 'hit' || a === 'double' || a === 'split') Snd.deal(0);
    if (!r.holeHidden && G.prevHidden) Snd.flip();

    if (r.phase === 'settled') {
      settleView();
    } else {
      G.phase = 'play';
    }
    render();
  }

  function settleView() {
    var r = G.round, t = G.table;
    if (G.mode === 'bp') return bpSettleView(r, t);
    if (G.mode === 'real') return realSettleView(r, t);
    G.phase = 'bet';
    G.lastNet = r.net;

    var anyBJ = r.results.some(function (x) { return x.result === 'blackjack'; });
    var won = r.results.some(function (x) { return x.result === 'win'; });
    var lost = r.results.some(function (x) { return x.result === 'lose' || x.result === 'bust'; });

    if (anyBJ) { Snd.blackjack(); flash('BLACKJACK · ' + signed(r.net)); }
    else if (r.net > 0) { Snd.win(); flash(signed(r.net)); }
    else if (r.net === 0) { Snd.push(); flash('푸시'); }
    else { Snd.lose(); flash(signed(r.net)); }

    /* 감시 경고 */
    if (t.heat >= 60 && G.heatWarn < 60) { G.heatWarn = 60; Snd.warn(); flash('피트보스가 지켜본다 · 감시 60%'); }
    else if (t.heat >= 80 && G.heatWarn < 80) { G.heatWarn = 80; Snd.warn(); flash('테이블 매니저 호출 · 감시 80%'); }

    if (t.shoe.cutReached() && !settings.assist) G.shoeEnded = true;

    if (t.backedOff) { G.phase = 'ended'; G.note = '감시 100% — <b>백오프</b>'; }
    else if (t.goalReached) { G.phase = 'ended'; G.note = '목표 달성 — ' + money(t.bankroll); }
    else if (t.bankrupt) { G.phase = 'ended'; G.note = '뱅크롤 소진 — ' + money(t.bankroll); }
    if (G.phase === 'ended') {
      recordSession(t.backedOff ? 'backoff' : t.goalReached ? 'goal' : 'broke');
      /* v11: 솔로 플레이도 백오프·파산이면 결말 영상 재생 (v12: 백오프는 원금 보존/미달 분기) */
      startEnding(t.backedOff ? 'backoff' : t.goalReached ? 'goal' : 'broke', t.bankroll, t.startBankroll);
    }

    if (t.bankroll < t.minBet) { G.bet = 0; }
    else if (G.bet > t.bankroll) { G.bet = t.minBet; }
  }

  /* ── v7: 실전 BP (스포터 4명 + 나는 빅 플레이어 전용) ─────────
   *  · 스포터 A~D 가 각기 다른 테이블을 지켜보다 TC ≥ +3 이 되면 호출한다 (실제 Hi-Lo 슈 워밍업).
   *  · 입장 직후 스포터가 현재 RC 를 딱 한 번 알려 준다 → 첫 딜 또는 확인으로 닫히면 다시 보지 않는다.
   *  · 이후 카운팅·베팅·퇴장은 플레이어가 직접. 화면의 카운트 표시는 쉬움(4덱)=TC만 / 보통·어려움=모두 숨김.
   *  · v10: 목표 $20,000 → 난이도별 $30,000(4덱·+50%) / $40,000(6덱·+100%) / $50,000(8덱·+150%), 감시 100% 백오프, 뱅크롤 $250 미만 파산. */
  function realSetup(decks) {
    G.table = new M.Table({
      decks: decks, bankroll: M.START_BANKROLL, goal: M.bpGoalForDecks(decks),
      minBet: M.BP_MIN_BET, maxBet: M.MAX_BET, rng: Math.random, coolAtMin: false
    });
    G.real.team = M.SPOTTER_LABELS.map(function (label) {
      return {
        label: label,
        table: new M.Table({ decks: decks, bankroll: 1e9, practice: true, rng: Math.random })
      };
    });
    G.real.index = 0;
    G.real.entry = null;
    G.real.lastResult = null;
    G.bet = M.BP_DEFAULT_BET;
    G.table.changeTable('initial');
    realSeatSpotter(0, true);
  }

  /* 스포터의 호출 테이블로 자리 이동 — 그 스포터 테이블의 실제 슈를 그대로 넘겨받는다 */
  function realSeatSpotter(idx, initial) {
    var t = G.table, team = G.real.team;
    var spot = team[idx];
    var res = M.warmUpSpotterTable(spot.table);
    if (!res.ok) {
      /* 실패하면 다음 스포터 테이블로 (실제로는 거의 일어나지 않음) */
      var tries = 0;
      while (!res.ok && tries++ < team.length) {
        idx = M.nextSpotterIndex(idx, team.length);
        spot = team[idx];
        res = M.warmUpSpotterTable(spot.table);
      }
      if (!res.ok) { flash('호출 테이블 준비 실패 — 다시 시도'); return false; }
    }
    t.shoe = spot.table.shoe;
    G.round = null;
    G.phase = 'bet';
    G.animated = {};
    G.prevHidden = true;
    G.real.index = idx;
    G.real.entry = new M.SpotterEntry(spot.label, t.shoe.runningCount);
    var cap = Math.min(t.maxBet, t.bankroll);
    if (G.bet < M.BP_MIN_BET || G.bet > cap) G.bet = M.BP_DEFAULT_BET;
    if (G.bet > cap) G.bet = M.BP_MIN_BET;
    Snd.shuffle();
    /* 입장 알림 배너(스포터 RC 1회)가 안내를 겸하므로 가운데 토스트는 띄우지 않는다 */
    return true;
  }

  /* reason: 'manual'(테이블 빠지기) | 'cut'(컷 카드로 자연 이동 — v9 페널티 0%) */
  function realNextSpotter(reason) {
    if (!G.table || G.mode !== 'real') return;
    var team = G.real.team || [];
    if (!team.length) return;
    var next = M.nextSpotterIndex(G.real.index, team.length);
    var nextLabel = team[next] ? team[next].label : 'A';
    var hop = null;
    if (reason === 'cut') {
      G.table.changeTable('cut');
    } else if (reason === 'manual') {
      /* v9: 잦은 테이블 이동 감시 상승 — 이동 직후 100%면 백오프 정산 화면으로 */
      hop = G.table.changeTable('manual');
      if (G.table.backedOff) {
        G.real.lastResult = null;
        G.phase = 'ended';
        G.note = '감시 100% — <b>백오프</b>' +
          (hop.delta > 0 ? ' <span style="font-size:11px;color:#c9a36a">(잦은 테이블 이동 +' + hop.delta + '%)</span>' : '');
        recordSession('backoff');
        render();
        Snd.warn();
        if (!startEnding('backoff', G.table.bankroll, G.table.startBankroll)) showEnd(); /* v11: 결말 영상 → 정산 (v12: 원금 보존/미달 분기) */
        return;
      }
    }
    if (realSeatSpotter(next, false)) {
      G.real.lastResult = null;
      render();
      if (hop && hop.delta > 0) {
        /* RC 1회 알림 배너(가운데)와 겹치지 않는 별도 알림 */
        flashHop(M.tableHopToast(nextLabel, hop));
        if (G.table.heat >= 80 && G.heatWarn < 80) { G.heatWarn = 80; Snd.warn(); }
        else if (G.table.heat >= 60 && G.heatWarn < 60) { G.heatWarn = 60; Snd.warn(); }
      }
    }
  }

  function realLeaveTable() {
    if (G.mode !== 'real' || !G.table || G.phase !== 'bet') return;
    realNextSpotter('manual');
  }

  function realDeal() {
    var t = G.table;
    if (!t || G.phase !== 'bet') return;
    if (t.shoe.cutReached()) { realNextSpotter('cut'); return; }
    var cap = Math.min(t.maxBet, t.bankroll);
    if (G.bet < M.BP_MIN_BET || G.bet > cap) { flash('베팅을 확인하세요'); return; }
    /* 첫 딜을 시작하면 스포터 RC 알림은 닫힌다 — 다시 보여 주지 않는다 */
    if (G.real.entry && G.real.entry.canShow()) G.real.entry.dismiss('first-deal');
    G.real.lastResult = null;
    G.lastNet = null;
    G.round = t.startRound(G.bet);
    if (!G.round) { flash('베팅을 확인하세요'); return; }
    G.prevHidden = true;
    G.phase = G.round.phase === 'settled' ? 'bet' : (G.round.phase === 'insurance' ? 'insurance' : 'play');
    for (var i = 0; i < 4; i++) Snd.deal(i);
    if (G.round.phase === 'settled') settleView();
    render();
  }

  function realSettleView(r, t) {
    G.phase = 'bet';
    G.lastNet = r.net;
    G.real.lastResult = r.net;

    var anyBJ = r.results.some(function (x) { return x.result === 'blackjack'; });
    if (anyBJ) { Snd.blackjack(); flash('BLACKJACK · ' + signed(r.net)); }
    else if (r.net > 0) { Snd.win(); flash(signed(r.net)); }
    else if (r.net === 0) { Snd.push(); flash('푸시'); }
    else { Snd.lose(); flash(signed(r.net)); }

    /* 감시 경고 (실전 BP 도 공통) */
    if (t.heat >= 60 && G.heatWarn < 60) { G.heatWarn = 60; Snd.warn(); flash('피트보스가 지켜본다 · 감시 60%'); }
    else if (t.heat >= 80 && G.heatWarn < 80) { G.heatWarn = 80; Snd.warn(); flash('테이블 매니저 호출 · 감시 80%'); }

    if (t.backedOff) { G.phase = 'ended'; G.note = '감시 100% — <b>백오프</b>'; }
    else if (t.goalReached) { G.phase = 'ended'; G.note = '목표 달성 — <b>' + money(t.bankroll) + '</b> (목표 ' + money(t.goal) + ')'; }
    else if (t.bankrupt || t.bankroll < M.BP_MIN_BET) { G.phase = 'ended'; G.note = '뱅크롤 소진 — ' + money(t.bankroll); }

    if (G.phase === 'ended') {
      recordSession(t.backedOff ? 'backoff' : t.goalReached ? 'goal' : 'broke');
      /* v11: 결말 영상 → 종료·건너뛰기 시 기존 정산 화면. 로드 실패 시 즉시 정산으로 fallback */
      /* v12: bankroll·startBankroll 전달 — 백오프 원금 보존/미달 분기 */
      startEnding(t.backedOff ? 'backoff' : t.goalReached ? 'goal' : 'broke', t.bankroll, t.startBankroll);
      return;
    }

    /* 컷 카드에 닿으면 이 테이블은 끝 — 다음 스포터의 TC +3 호출 테이블로 옮겨 탄다 (v9: 자연 이동 페널티 0%) */
    if (t.shoe.cutReached()) {
      realNextSpotter('cut');
      return;
    }
    var cap = Math.min(t.maxBet, t.bankroll);
    if (G.bet > cap) {
      var presets = M.BP_ONLY_PRESETS;
      var pick = M.BP_MIN_BET;
      for (var i = 0; i < presets.length; i++) if (presets[i] <= cap) pick = presets[i];
      G.bet = pick;
    }
  }

  /* ── v6: 빅 플레이어 편 ───────────────────────────── */
  function bpDeal() {
    var t = G.table;
    if (!t || G.phase !== 'bet') return;
    if (t.shoe.cutReached()) { flash('컷 카드 — 새 핫 테이블로 이동'); return; }
    var cap = Math.min(t.maxBet, t.bankroll);
    if (G.bet < 250 || G.bet > cap) { flash('베팅을 확인하세요'); return; }
    var stayFb = null;
    var tcBefore = bpVisTc();
    if (tcBefore <= 0) {
      if (!G.bp.coldStayed) {
        ensureToday();
        G.bp.coldStayed = true;
        G.pr.bp.recordExit('stayed');
        savePractice();
      }
      stayFb = { ok: false, text: '식었는데 머무름 ✗ — TC ' + fmtSigned(tcBefore) + ' · TC 0 이하면 빠지기' };
    } else {
      G.bp.coldStayed = false;
    }
    G.bp.feedback = stayFb;
    G.bp.lastNet = null;
    G.lastNet = null;
    G.round = t.startRound(G.bet);
    if (!G.round) { flash('베팅을 확인하세요'); return; }
    G.prevHidden = true;
    G.phase = G.round.phase === 'settled' ? 'bet' : (G.round.phase === 'insurance' ? 'insurance' : 'play');
    for (var i = 0; i < 4; i++) Snd.deal(i);
    if (G.round.phase === 'settled') settleView();
    render();
  }

  function bpSettleView(r, t) {
    G.phase = 'bet';
    G.lastNet = r.net;
    G.bp.lastNet = r.net;
    ensureToday();
    G.pr.bp.recordNet(r.net);
    savePractice();

    var anyBJ = r.results.some(function (x) { return x.result === 'blackjack'; });
    if (anyBJ) { Snd.blackjack(); flash('BLACKJACK · ' + signed(r.net)); }
    else if (r.net > 0) { Snd.win(); flash(signed(r.net)); }
    else if (r.net === 0) { Snd.push(); flash('푸시'); }
    else { Snd.lose(); flash(signed(r.net)); }

    if (t.bankroll < 250) {
      t.bankroll = M.PRACTICE_BANKROLL;
      G.bet = M.BP_DEFAULT_BET;
      flash('가상 연습 뱅크롤 리셋 — ' + money(M.PRACTICE_BANKROLL));
    }
    if (G.bet > Math.min(t.maxBet, t.bankroll)) G.bet = 250;
    if (G.bet < 250) G.bet = 250;
  }

  function bpLeaveTable() {
    if (G.mode !== 'bp' || G.phase !== 'bet' || !G.table) return;
    ensureToday();
    var tc = bpVisTc();
    var kind = M.judgeExitTiming(tc, true);
    G.pr.bp.recordExit(kind);
    savePractice();
    var text = kind === 'timely'
      ? '적시 퇴장 ✓ — TC ' + fmtSigned(tc) + ' · 지금이 나갈 때'
      : '조기 퇴장 ✗ — 아직 TC ' + fmtSigned(tc) + ' · 뜨거운 테이블';
    G.bp.exit = { kind: kind, tc: tc, text: text };
    G.bp.feedback = { ok: kind === 'timely', text: text };
    G.phase = 'exited';
    if (kind === 'timely') Snd.win(); else Snd.lose();
    render();
  }

  function bpNewHotTable() {
    if (G.mode !== 'bp' || !G.table) return;
    var t = G.table;
    if (t.bankroll < 250) t.bankroll = M.PRACTICE_BANKROLL;
    var res = M.warmUpHotTable(t);
    if (!res.ok) { flash('워밍업 실패 — 다시 시도'); return; }
    G.round = null;
    G.phase = 'bet';
    G.animated = {};
    G.bp.exit = null;
    G.bp.coldStayed = false;
    G.bp.lastNet = null;
    G.bp.feedback = { ok: true, text: '핫 테이블 입장 ✓ — 기본 전략과 퇴장을 연습해 보세요' };
    if (G.bet < 250 || G.bet > Math.min(t.maxBet, t.bankroll)) G.bet = M.BP_DEFAULT_BET;
    if (G.bet > Math.min(t.maxBet, t.bankroll)) G.bet = 250;
    Snd.shuffle();
    flash('핫 테이블 · TC ' + fmtSigned(res.trueCount) + ' · ' + res.decksRemaining.toFixed(1) + '덱');
    render();
  }

  /* ── v6/v7: 연습 요약 (연습 · 빅 플레이어 편) · 모드 선택 ─────── */
  function openPracticeSummary() {
    ensureToday();
    var bp = G.pr.bp;
    var statsEl = $('prStats'), detailEl = $('prDetail');
    $('prResetBank').style.display = '';
    $('prMark').textContent = 'Big Player Summary';
    $('prTitle').textContent = '오늘의 BP 연습';
    $('prLede').innerHTML = '핫 테이블에서의 베팅·기본 전략·보험·퇴장(TC ≤ 0) 판단 기록입니다. 손익은 가상 뱅크롤 기준입니다.';
    statsEl.innerHTML =
      box('플레이한 판', bp.hands + '판') +
      box('기본 전략 정확도', pct(bp.accuracy()) + (bp.decisions() ? ' (' + (bp.actionHits + bp.insHits) + '/' + bp.decisions() + ')' : ''), bp.accuracy() != null && bp.accuracy() >= 80 ? 'pos' : '') +
      box('가상 손익', signed(bp.net), bp.net >= 0 ? 'pos' : 'neg') +
      box('퇴장 정확도', pct(bp.exitAccuracy()) + (bp.exitTotal() ? ' (' + bp.exitTimely + '/' + bp.exitTotal() + ')' : ''));
    detailEl.innerHTML =
      '<div class="sp-detail-row"><span>기본 전략 액션 · 보험</span><b>' + bp.actionHits + '/' + bp.actions + ' · ' + bp.insHits + '/' + bp.ins + '</b></div>' +
      '<div class="sp-detail-row"><span>퇴장 판단 — 적시 / 조기 / 머무름</span><b>' + bp.exitTimely + ' / ' + bp.exitEarly + ' / ' + bp.exitStayed + '</b></div>' +
      '<div class="sp-detail-row"><span>최고 연속 정답 · 현재 연습 뱅크롤</span><b>' + bp.bestStreak + '회 · ' + money(G.table ? G.table.bankroll : M.PRACTICE_BANKROLL) + '</b></div>';
    $('practiceOverlay').classList.add('show');
  }

  function closePracticeSummary() {
    $('practiceOverlay').classList.remove('show');
    if (G.mode === 'bp') render();
  }

  function resetPracticeToday() {
    ensureToday();
    G.pr.bp = new M.BPStats();
    savePractice();
    openPracticeSummary();
    flash('오늘 기록 초기화');
  }

  function resetBpBankroll() {
    if (G.mode !== 'bp' || !G.table) return;
    G.table.bankroll = M.PRACTICE_BANKROLL;
    if (G.bet < 250 || G.bet > G.table.maxBet) G.bet = M.BP_DEFAULT_BET;
    render();
    openPracticeSummary();
    flash('가상 연습 뱅크롤 리셋 — ' + money(M.PRACTICE_BANKROLL));
  }

  function refreshIntroMode() {
    var info = MODE_INFO[G.selectedMode] || MODE_INFO.real;
    $('introLede').innerHTML = info.lede;
    /* v10: BP 실전 버튼에 선택한 난이도의 목표 금액 표시 */
    $('btnStart').textContent = G.selectedMode === 'real'
      ? 'BP 실전 입장 — 목표 ' + money(M.bpGoalForDecks(G.selectedDecks))
      : info.btn;
    $('modeOpts').querySelectorAll('.mode-opt').forEach(function (b) {
      b.classList.toggle('sel', b.getAttribute('data-mode') === G.selectedMode);
    });
  }

  function backToModeSelect() {
    resetEnding();
    $('practiceOverlay').classList.remove('show');
    $('endOverlay').classList.remove('show');
    $('sheetOverlay').classList.remove('show');
    $('checkOverlay').classList.remove('show');
    $('manualOverlay').classList.remove('show');
    clearTimeout(intro.advanceTimer); intro.advanceTimer = 0;
    stopIntroClock();
    clearTimeout(hopTimer);
    if ($('hopToast')) { $('hopToast').classList.remove('show'); $('hopToast').textContent = ''; }
    var v = introVideo();
    if (v) { try { v.pause(); } catch (e) {} }
    $('cinemaOverlay').classList.remove('show', 'cta-on', 'is-paused', 'is-ended');
    G.table = null; G.round = null;
    G.selectedMode = settings.mode || G.mode || 'real';
    refreshIntroMode();
    $('introOverlay').classList.add('show');
    G.phase = 'intro';
    render();
    syncSheet();
  }

  /* ── 토스트 ──────────────────────────────────────── */
  var toastTimer = null;
  function flash(msg) {
    var el = $('toast');
    el.innerHTML = msg;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1600);
  }
  /* v9: 잦은 테이블 이동 감시 알림 — 스포터 RC 알림(가운데)과 겹치지 않는 별도 토스트 */
  var hopTimer = null;
  function flashHop(msg) {
    var el = $('hopToast');
    if (!el || !msg) return;
    el.textContent = msg;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(hopTimer);
    hopTimer = setTimeout(function () { el.classList.remove('show'); el.textContent = ''; }, 2400);
  }

  /* ── 카운트 체크 ─────────────────────────────────── */
  function openCheck() {
    if (!G.table) return;
    G.guess = 0;
    $('guessNum').textContent = '0';
    $('checkReveal').innerHTML = '세어 둔 러닝 카운트를 맞춰 보세요.';
    $('checkOverlay').classList.add('show');
  }
  function setGuess(v) { G.guess = Math.max(-30, Math.min(30, v)); $('guessNum').textContent = (G.guess > 0 ? '+' : '') + G.guess; }
  function submitCheck() {
    var t = G.table;
    var rc = t.visibleCount();
    var decksLeft = t.shoe.decksRemaining();
    var tc = M.trueCount(rc, decksLeft);
    var diff = Math.abs(G.guess - rc);
    G.checks++;
    if (diff <= 1) G.hits++;
    var verdict = diff === 0 ? '<span class="ok">정확합니다.</span>'
      : diff === 1 ? '<span class="ok">거의 맞았습니다 (±1).</span>'
      : '<span class="miss">' + diff + ' 차이 — 다시 세어 보세요.</span>';
    $('checkReveal').innerHTML =
      '정답 <b>RC ' + (rc > 0 ? '+' : '') + rc + '</b> · <b>TC ' + (tc > 0 ? '+' : '') + tc + '</b><br>' +
      '남은 ' + decksLeft.toFixed(1) + '덱 · 슈 ' + Math.round(t.shoe.progress() * 100) + '% 소진<br>' +
      verdict + '<br><span style="font-size:10px;color:#8a7761">기록 ' + G.hits + ' / ' + G.checks + ' (±1 이내)</span>';
  }

  /* ── v8: 카지노 떠나기 정산 · 기록(리더보드용) ─────── */
  function loadRecords() {
    try {
      var raw = localStorage.getItem(RECORDS_STORE);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function saveRecords(arr) {
    try { localStorage.setItem(RECORDS_STORE, JSON.stringify(arr)); } catch (e) {}
  }
  function reasonFromTable(t) {
    if (t.backedOff) return 'backoff';
    if (t.goalReached) return 'goal';
    if (t.bankrupt) return 'broke';
    if (G.mode === 'real' && t.bankroll < M.BP_MIN_BET) return 'broke';
    if (G.mode === 'solo' && (t.bankroll < t.minBet || t.bankrupt)) return 'broke';
    return 'leave';
  }
  function recordSession(reason) {
    if (G.mode !== 'real' && G.mode !== 'solo') return null;
    if (!G.table) return null;
    if (G.sessionRecord) return G.sessionRecord;
    if (G.table.heat > G.peakHeat) G.peakHeat = Math.round(G.table.heat);
    var rec = M.makeSettlementRecord({
      mode: G.mode,
      decks: G.decks,
      startBankroll: G.table.startBankroll,
      goal: G.table.goal,
      finalBankroll: G.table.bankroll,
      hands: G.table.rounds,
      reason: reason || reasonFromTable(G.table),
      peakHeat: G.peakHeat
    });
    G.sessionRecord = rec;
    var arr = loadRecords();
    arr.push(rec);
    if (arr.length > 500) arr = arr.slice(-500);
    saveRecords(arr);
    return rec;
  }
  /* 카지노 떠나기: 실전/솔로 플레이 → 현재 금액 정산 화면(+솔로 랭킹) · 연습 BP → 연습 요약 */
  function handleCasinoExit() {
    if (!G.table && G.phase === 'intro') return;
    Snd.init(); Snd.resume(); Snd.chip();
    if (G.mode === 'bp') {
      $('sheetOverlay').classList.remove('show');
      openPracticeSummary();
      return;
    }
    if (!G.table) { backToModeSelect(); return; }
    $('sheetOverlay').classList.remove('show');
    $('checkOverlay').classList.remove('show');
    $('manualOverlay').classList.remove('show');
    $('practiceOverlay').classList.remove('show');
    if (G.phase !== 'ended') {
      G.round = null;
      G.phase = 'ended';
      G.note = '<b>카지노 퇴장</b> · 정산 완료';
      recordSession('leave');
      render();
    } else if (!G.sessionRecord) {
      recordSession(reasonFromTable(G.table));
    }
    showEnd();
  }

  /* ── 종료 화면 (v8: 정산 내역 + 내 최고 기록) ─────────── */
  function showEnd(reasonOverride) {
    var t = G.table;
    if (!t) return;
    var reason = reasonOverride ||
      (G.sessionRecord && G.sessionRecord.reason) ||
      reasonFromTable(t);
    var rec = recordSession(reason);
    if (!rec) return;
    var mark = $('endMark'), title = $('endTitle'), lede = $('endLede'), stats = $('endStats');

    if (rec.reason === 'backoff') {
      mark.textContent = 'Backed Off';
      title.textContent = '출입 금지';
      lede.innerHTML = '피트보스가 테이블에서 당신을 내보냈다. 스프레드가 너무 컸고, 이긴 판이 너무 눈에 띄었다.';
    } else if (rec.reason === 'goal') {
      mark.textContent = 'Target Cleared';
      title.textContent = '목표 달성';
      lede.innerHTML = '뱅크롤 ' + money(rec.startBankroll) + ' → ' + money(rec.finalBankroll) + '. 목표 ' + money(rec.goal) + '을 넘겼다.';
    } else if (rec.reason === 'broke') {
      mark.textContent = 'Out of Chips';
      title.textContent = '뱅크롤 소진';
      lede.innerHTML = '테이블을 떠날 수밖에 없다. 슈는 아직 남아 있었다.';
    } else {
      mark.textContent = 'Casino Exit';
      title.textContent = '카지노 퇴장';
      lede.innerHTML = '현재 뱅크롤을 정산했습니다. 이 기록은 순위표에 쌓입니다.';
    }

    /* v12: 백오프 정산 1줄 상태 — 원금 보존 · 학교 복귀 / 원금 미달 · 알바 엔딩 */
    var outcome = $('endOutcome');
    if (outcome) {
      var outcomeText = '';
      if (rec.reason === 'backoff') {
        var bInfo = M.endingVideoFor('backoff', rec.finalBankroll, rec.startBankroll);
        outcomeText = bInfo ? (bInfo.status || bInfo.label) : '';
      }
      outcome.textContent = outcomeText;
      outcome.style.display = outcomeText ? '' : 'none';
    }

    var profit = rec.profit;
    var soloMode = rec.mode === 'solo';
    stats.innerHTML =
      box('최종 뱅크롤', money(rec.finalBankroll), profit >= 0 ? 'pos' : 'neg') +
      (soloMode ? box('최고 감시', Math.round(rec.peakHeat) + '%')
                : box('목표', money(rec.goal), rec.reason === 'goal' ? 'pos' : '')) +
      box('손익', signed(profit), profit >= 0 ? 'pos' : 'neg') +
      box('시작 금액', money(rec.startBankroll)) +
      box('난이도', rec.decks + '덱') +
      box('진행 판 수', rec.hands + '판') +
      box('퇴장 사유', M.settlementReasonLabel(rec.reason),
        rec.reason === 'goal' ? 'pos' : (rec.reason === 'broke' || rec.reason === 'backoff') ? 'neg' : '', true);

    var allRecs = loadRecords();
    if (soloMode) {
      /* v10: 솔로 플레이 최고 기록 + 랭킹 TOP N (내 기록 즉시 반영) */
      var top = M.soloRanking(allRecs, 5);
      var myRank = M.soloRankOf(allRecs, rec.id);
      var topBest = top[0];
      $('endRecord').innerHTML = topBest
        ? '솔로 최고 기록 — <b>' + money(topBest.finalBankroll) + '</b> (' + signed(topBest.profit) + ' · ' +
          topBest.hands + '판 · ' + M.settlementReasonLabel(topBest.reason) + ')' +
          '<br><span>이번 판 최고 감시 ' + rec.peakHeat + '%' + (myRank ? ' · 내 순위 ' + myRank + '위' : '') + '</span>'
        : '';
      $('endRanking').innerHTML = soloRankingHtml(top, rec, myRank);
    } else {
      var best = M.bestSettlementRecord(allRecs);
      $('endRecord').innerHTML = best
        ? '내 최고 기록 — <b>' + money(best.finalBankroll) + '</b> (' + signed(best.profit) + ' · ' +
          best.decks + '덱 · ' + M.settlementReasonLabel(best.reason) + ')<br><span>최고 감시 ' + rec.peakHeat + '%</span>'
        : '';
      $('endRanking').innerHTML = '';
    }

    $('endOverlay').classList.add('show');
    /* v11: 결말 영상(목표 달성·백오프·파산)이 있는 세션이면 정산 화면에 다시 보기 버튼 표시
     * v12: 백오프는 기록의 finalBankroll·startBankroll 로 원금 보존/미달 영상을 고른다 */
    var replayBtn = $('endReplay');
    if (replayBtn) {
      var canReplay = !!(M.endingVideoFor(rec.reason, rec.finalBankroll, rec.startBankroll) && (rec.mode === 'real' || rec.mode === 'solo'));
      replayBtn.style.display = canReplay ? '' : 'none';
      replayBtn.textContent = '결말 영상 다시 보기';
    }
    if (rec.reason === 'backoff') Snd.warn();
  }
  function box(k, v, cls, wide) {
    return '<div class="box' + (wide ? ' wide' : '') + '"><div class="k">' + k + '</div><div class="v ' + (cls || '') + '">' + v + '</div></div>';
  }
  /* v10: 솔로 랭킹 한 줄 — 순위 · 최종 뱅크롤 · 손익 · (판 수 · 사유 · 날짜) */
  function soloRankRow(r, rank, me) {
    var shortReason = { leave: '퇴장', backoff: '백오프', broke: '파산', goal: '목표' }[r.reason] || '퇴장';
    var date = '';
    try { var d = new Date(r.ts); if (!isNaN(d.getTime())) date = (d.getMonth() + 1) + '/' + d.getDate(); } catch (e) {}
    return '<div class="rank-row' + (me ? ' me' : '') + '">' +
      '<span class="rk">' + rank + '</span>' +
      '<span class="amt">' + money(r.finalBankroll) + '</span>' +
      '<span class="pl' + ((r.profit || 0) < 0 ? ' neg' : '') + '">' + signed(r.profit || 0) + '</span>' +
      '<span class="meta">' + (r.hands | 0) + '판 · ' + shortReason + (date ? ' · ' + date : '') + '</span></div>';
  }
  function soloRankingHtml(top, rec, myRank) {
    if (!top || !top.length) return '';
    var html = '<div class="rank-head"><b>솔로 랭킹 TOP ' + top.length + '</b><span>' +
      (myRank ? '내 기록 ' + myRank + '위' : '최종 뱅크롤 순') + '</span></div>';
    top.forEach(function (r, i) { html += soloRankRow(r, i + 1, rec && r.id === rec.id); });
    if (myRank > top.length && rec) html += soloRankRow(rec, myRank, true);
    return html;
  }

  /* ── 시작 · 재시작 ───────────────────────────────── */
  function startGame(decks, mode) {
    if (mode === 'full') mode = 'solo'; /* v10: legacy 'full' → 'solo' */
    mode = (mode === 'real' || mode === 'bp' || mode === 'solo') ? mode : (G.selectedMode || 'real');
    G.mode = mode;
    G.decks = decks;
    if (mode === 'real') {
      /* v7 실전 BP: 스포터 4명 팀 구성 · 실제 Hi-Lo 슈를 TC ≥ +3 으로 워밍업한 호출 테이블에 착석 */
      G.real.team = [];
      realSetup(decks);
    } else if (mode === 'solo') {
      /* v10: 솔로 플레이 — 스포터($25)·빅 플레이어($250~$5,000) 역할을 혼자, 목표 없이 무제한 누적 */
      G.table = new M.Table({
        decks: decks, bankroll: M.START_BANKROLL, goal: Infinity,
        minBet: M.MIN_BET, maxBet: M.MAX_BET, rng: Math.random, coolAtMin: true
      });
      G.bet = M.MIN_BET;
    } else {
      /* 연습 테이블(빅 플레이어 편): 가상 뱅크롤, 감시·백오프·목표·파산 없음 */
      G.table = new M.Table({
        decks: decks, bankroll: M.PRACTICE_BANKROLL,
        minBet: M.MIN_BET, maxBet: M.MAX_BET, practice: true, rng: Math.random
      });
      G.bet = M.BP_DEFAULT_BET;
      var hot = M.warmUpHotTable(G.table);
      G.bp.exit = null;
      G.bp.coldStayed = false;
      G.bp.lastNet = null;
      G.bp.feedback = hot.ok
        ? { ok: true, text: '핫 테이블 입장 ✓ — 기본 전략과 퇴장을 연습해 보세요' }
        : null;
    }
    if (mode !== 'real') G.phase = 'bet';
    G.round = null;
    G.animated = {};
    G.uid = 0;
    G.lastNet = null;
    G.heatWarn = 0;
    G.shoeEnded = false;
    G.prevHidden = true;
    G.sessionRecord = null;
    G.peakHeat = 0;
    clearTimeout(hopTimer);
    if ($('hopToast')) { $('hopToast').classList.remove('show'); $('hopToast').textContent = ''; }
    if (mode !== 'bp') { G.bp.feedback = null; G.bp.exit = null; G.bp.coldStayed = false; G.bp.lastNet = null; }
    if (mode !== 'real') { G.real.entry = null; G.real.team = []; }

    Snd.init();
    Snd.resume();
    if (settings.bgm) Snd.bgmStart();

    clearTimeout(intro.advanceTimer); intro.advanceTimer = 0;
    stopIntroClock();
    var iv = introVideo();
    if (iv) { try { iv.pause(); } catch (e) {} }
    $('cinemaOverlay').classList.remove('show', 'cta-on', 'is-paused', 'is-ended');
    resetEnding();
    $('introOverlay').classList.remove('show');
    $('endOverlay').classList.remove('show');
    $('sheetOverlay').classList.remove('show');
    $('checkOverlay').classList.remove('show');
    $('manualOverlay').classList.remove('show');
    $('practiceOverlay').classList.remove('show');
    if (mode === 'real') { /* 스포터 RC 배너 · 바 안내가 입장을 알린다 */ }
    else if (mode === 'bp') flash('핫 테이블 입장 · BP 연습');
    else flash(decks + '덱 테이블 · ' + money(M.START_BANKROLL) + ' 입장');
    render();
    syncSheet();
  }

  function cinemaIsOpen() { return $('cinemaOverlay').classList.contains('show'); }
  function introVideo() { return $('introVideo'); }

  /* ── v5: 오프닝 일시정지 / 재생 ─────────────────────── */
  function clearIntroAdvance() {
    if (intro.advanceTimer) { clearTimeout(intro.advanceTimer); intro.advanceTimer = 0; }
  }
  function introIsUserPaused() {
    var v = introVideo();
    if (!v || !cinemaIsOpen() || v.ended) return false;
    if ($('introTap').classList.contains('show')) return false; /* 자동재생 차단 상태는 별도 탭 버튼 */
    return !!v.paused;
  }
  function refreshIntroPauseUi() {
    var v = introVideo();
    var open = cinemaIsOpen();
    var paused = introIsUserPaused();
    var ended = !!(v && open && v.ended);
    $('cinemaOverlay').classList.toggle('is-paused', paused);
    $('cinemaOverlay').classList.toggle('is-ended', ended);
    var b = $('introPause');
    if (!b) return;
    b.textContent = (paused || ended) ? '재생' : '일시정지';
    b.setAttribute('aria-pressed', paused ? 'true' : 'false');
    b.classList.toggle('on', paused);
  }
  function toggleIntroPause() {
    var v = introVideo();
    if (!v || !cinemaIsOpen()) return;
    if (v.ended) {
      /* 끝난 뒤 '재생'을 누르면 처음부터 다시 재생 (자동 전환 취소) */
      clearIntroAdvance();
      try { v.currentTime = 0; } catch (e) {}
      $('cinemaOverlay').classList.remove('cta-on', 'is-ended');
      $('introEnter').classList.remove('show');
      syncIntroCue();
      tryPlayIntro();
      refreshIntroPauseUi();
      return;
    }
    if (v.paused) tryPlayIntro();
    else { try { v.pause(); } catch (e) {} }
    refreshIntroPauseUi();
  }

  var CUE_ENDS = [3.1, 6.3, 9.1, 12.6]; // v4: 5구간 전환 시각 (0~3.1 / 3.1~6.3 / 6.3~9.1 / 9.1~12.6 / 12.6~16.0)
  function syncIntroCue() {
    var v = introVideo();
    if (!v) return;
    var t = v.currentTime || 0;
    var idx = 0;
    if (v.ended) idx = CUE_ENDS.length;
    else for (var k = 0; k < CUE_ENDS.length; k++) { if (t >= CUE_ENDS[k]) idx = k + 1; }
    var cues = $('cinemaCues').querySelectorAll('.cue');
    Array.prototype.forEach.call(cues, function (c, i) { c.classList.toggle('on', i === idx); });
    var dur = (isFinite(v.duration) && v.duration > 0) ? v.duration : 16.0;
    /* v5: 일시정지 중에는 끝나기 직전이어도 입장 CTA를 띄우지 않는다(자동 전환 금지) */
    var cta = !!v.ended || (!v.paused && t >= dur - 1.2);
    $('introEnter').classList.toggle('show', cta);
    $('cinemaOverlay').classList.toggle('cta-on', cta);
  }

  function stopIntroClock() {
    if (intro.raf) { cancelAnimationFrame(intro.raf); intro.raf = 0; }
  }
  function tickIntro() {
    intro.raf = 0;
    if (!cinemaIsOpen()) return;
    syncIntroCue();
    var v = introVideo();
    if (v && !v.paused && !v.ended) intro.raf = requestAnimationFrame(tickIntro);
  }
  function startIntroClock() {
    stopIntroClock();
    intro.raf = requestAnimationFrame(tickIntro);
  }

  function setIntroSoundLabel() {
    var v = introVideo();
    var muted = !v || v.muted;
    var b = $('introSound');
    b.textContent = muted ? '소리 켜기' : '소리 끄기';
    b.setAttribute('aria-pressed', muted ? 'false' : 'true');
    b.classList.toggle('on', !muted);
  }
  function tryPlayIntro() {
    var v = introVideo();
    if (!v) return;
    var p = null;
    try { p = v.play(); } catch (e) { p = null; }
    if (p && p.then) {
      p.then(function () { refreshIntroPauseUi(); }, function () {
        if (cinemaIsOpen() && !v.ended) $('introTap').classList.add('show');
        refreshIntroPauseUi();
      });
    } else refreshIntroPauseUi();
  }
  function toggleIntroSound() {
    var v = introVideo();
    if (!v) return;
    v.muted = !v.muted;
    if (!v.muted) {
      try { v.volume = 1; } catch (e) {}
      /* 자동재생 차단 상태에서만 재생 재시도 — 사용자가 일시정지한 영상은 그대로 멈춰 둔다 */
      if (v.paused && !v.ended && $('introTap').classList.contains('show')) tryPlayIntro();
    }
    setIntroSoundLabel();
  }

  function openIntro(restart) {
    var v = introVideo();
    clearIntroAdvance();
    $('introOverlay').classList.remove('show');
    if (!v) { closeIntroToSetup(); return; }
    $('cinemaOverlay').classList.add('show');
    $('cinemaOverlay').classList.remove('cta-on', 'is-paused', 'is-ended');
    $('introTap').classList.remove('show');
    $('introEnter').classList.remove('show');
    if (restart) { try { v.currentTime = 0; } catch (e) {} }
    v.muted = true;
    setIntroSoundLabel();
    syncIntroCue();
    startIntroClock();
    tryPlayIntro();
    refreshIntroPauseUi();
  }

  function closeIntroToSetup() {
    var v = introVideo();
    clearIntroAdvance();
    stopIntroClock();
    if (v) { try { v.pause(); } catch (e) {} }
    $('cinemaOverlay').classList.remove('show', 'cta-on', 'is-paused', 'is-ended');
    $('introOverlay').classList.add('show');
    $('introTap').classList.remove('show');
    $('cinemaCues').querySelectorAll('.cue').forEach(function (c) { c.classList.remove('on'); });
    $('introEnter').classList.remove('show');
    refreshIntroPauseUi();
  }

  /* ── v4: 게임 매뉴얼 (용어 · 기본 전략표) ─────────────── */
  function selectManualTab(name) {
    $('manualTabs').querySelectorAll('.manual-tab').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === name);
    });
    $('manualPaneTerms').classList.toggle('on', name === 'terms');
    $('manualPaneHilo').classList.toggle('on', name === 'hilo');
    $('manualPaneStrategy').classList.toggle('on', name === 'strategy');
    var body = $('manualOverlay').querySelector('.manual-body');
    if (body) body.scrollTop = 0;
  }
  function openManual(tab) {
    selectManualTab(tab || 'terms');
    $('manualOverlay').classList.add('show');
  }
  function closeManual() {
    $('manualOverlay').classList.remove('show');
  }

  function initIntro() {
    var v = introVideo();
    if (!v || v.error) { closeIntroToSetup(); return; }
    openIntro(true);
  }

  /* ── v11: 결말 영상 (v12: 목표 달성 · 백오프 원금 보존/미달 · 파산) ─────────
   *  · BP 실전(목표 달성·백오프·파산)과 솔로 플레이(백오프·파산)에서 오프닝 컷신 스타일로 재생.
   *  · 자동재생은 muted playsinline 우선, 상단 소리/일시정지/건너뛰기 버튼.
   *  · v12: 15초 3컷 영상 — 컷 전환(5.0s/10.0s)에 맞춰 자막 3구간(엔진 ENDING_VIDEOS.cueTimes).
   *  · 백오프는 bankroll >= startBankroll 이면 원금 보존(학교 복귀), 미달이면 알바 엔딩.
   *  · 영상 종료·건너뛰기·로드 실패 시 기존 정산 화면(showEnd)으로 전환.
   *  · 기록(mitb.records.v1)은 결말 확정 시 recordSession 에서 이미 1회 저장 — 시청·스킵과 무관하게 재저장 없음. */
  function endingVideo() { return $('endingVideo'); }
  function endingIsOpen() { return $('endingOverlay').classList.contains('show'); }
  function setEndingSoundLabel() {
    var v = endingVideo();
    var muted = !v || v.muted;
    var b = $('endingSound');
    if (!b) return;
    b.textContent = muted ? '소리 켜기' : '소리 끄기';
    b.setAttribute('aria-pressed', muted ? 'false' : 'true');
    b.classList.toggle('on', !muted);
  }
  function refreshEndingPauseUi() {
    var v = endingVideo();
    var open = endingIsOpen();
    var paused = !!(v && open && ending.open && v.paused && !v.ended);
    var ended = !!(v && open && v.ended);
    $('endingOverlay').classList.toggle('is-paused', paused);
    $('endingOverlay').classList.toggle('is-ended', ended);
    var b = $('endingPause');
    if (!b) return;
    b.textContent = (paused || ended) ? '재생' : '일시정지';
    b.setAttribute('aria-pressed', paused ? 'true' : 'false');
    b.classList.toggle('on', paused);
  }
  function syncEndingCue() {
    var v = endingVideo();
    if (!v) return;
    var idx = M.endingCueIndex(v.currentTime || 0, ending.info);
    var cues = $('endingCues').querySelectorAll('.ending-cue');
    Array.prototype.forEach.call(cues, function (c, i) { c.classList.toggle('on', i === idx); });
  }
  function stopEndingClock() {
    if (ending.raf) { cancelAnimationFrame(ending.raf); ending.raf = 0; }
  }
  function tickEnding() {
    ending.raf = 0;
    if (!endingIsOpen()) return;
    syncEndingCue();
    var v = endingVideo();
    if (v && !v.paused && !v.ended) ending.raf = requestAnimationFrame(tickEnding);
  }
  function startEndingClock() {
    stopEndingClock();
    ending.raf = requestAnimationFrame(tickEnding);
  }
  function tryPlayEnding() {
    var v = endingVideo();
    if (!v) return;
    var p = null;
    try { p = v.play(); } catch (e) { p = null; }
    if (p && p.then) {
      p.then(function () { refreshEndingPauseUi(); }, function () { refreshEndingPauseUi(); });
    } else refreshEndingPauseUi();
  }
  function toggleEndingPause() {
    var v = endingVideo();
    if (!v || !endingIsOpen() || !ending.open) return;
    if (v.ended) {
      try { v.currentTime = 0; } catch (e) {}
      $('endingOverlay').classList.remove('is-ended');
      syncEndingCue();
      tryPlayEnding();
      return;
    }
    if (v.paused) tryPlayEnding();
    else { try { v.pause(); } catch (e) {} }
    refreshEndingPauseUi();
  }
  function toggleEndingSound() {
    var v = endingVideo();
    if (!v) return;
    v.muted = !v.muted;
    if (!v.muted) {
      try { v.volume = 1; } catch (e) {}
      if (v.paused && !v.ended) tryPlayEnding();
    }
    setEndingSoundLabel();
  }
  function resetEnding() {
    ending.open = false;
    ending.reason = null;
    ending.info = null;
    stopEndingClock();
    clearTimeout(ending.timer); ending.timer = 0;
    clearTimeout(ending.closeTimer); ending.closeTimer = 0;
    var v = endingVideo();
    if (v) { try { v.pause(); } catch (e) {} }
    var ov = $('endingOverlay');
    if (ov) ov.classList.remove('show', 'closing', 'is-paused', 'is-ended');
  }
  function startEnding(reason, bankroll, startBankroll) {
    /* v12: 금액이 생략된 예전 호출은 현재 테이블 금액으로 보완해 원금 보존/미달 분기 */
    var t = G.table;
    if ((bankroll === undefined || bankroll === null) && t) bankroll = t.bankroll;
    if ((startBankroll === undefined || startBankroll === null) && t) startBankroll = t.startBankroll;
    var info = M.endingVideoFor(reason, bankroll, startBankroll);
    if (!info) return false;
    if (G.mode !== 'real' && G.mode !== 'solo') return false;
    var v = endingVideo(), ov = $('endingOverlay');
    if (!v || !ov) return false;
    clearTimeout(ending.timer); ending.timer = 0;
    clearTimeout(ending.closeTimer); ending.closeTimer = 0;
    stopEndingClock();
    ending.open = true;
    ending.reason = reason;
    ending.info = info;
    /* v12: 영상별 가변 자막(2~3구간) — cueTimes 경계에서 syncEndingCue 가 전환 */
    var cueEls = $('endingCues').querySelectorAll('.ending-cue');
    Array.prototype.forEach.call(cueEls, function (el, i) {
      el.textContent = info.cues[i] || '';
      el.style.display = i < info.cues.length ? '' : 'none';
      el.classList.remove('on');
    });
    $('endingKicker').textContent = 'MIT BLACKJACK · 1994';
    ov.setAttribute('data-reason', reason);
    ov.setAttribute('data-video', info.key || reason);
    v.muted = true;
    v.poster = info.poster;
    v.setAttribute('aria-label', 'MIT 블랙잭 결말 영상 — ' + info.label);
    v.src = info.src;
    try { v.load(); } catch (e) {}
    $('endOverlay').classList.remove('show');
    ov.classList.remove('closing', 'is-paused', 'is-ended');
    ov.classList.add('show');
    setEndingSoundLabel();
    syncEndingCue();
    if (settings.bgm) Snd.bgmStop();
    refreshEndingPauseUi();
    startEndingClock();
    tryPlayEnding();
    return true;
  }
  function closeEndingAndShowSettlement(instant) {
    if (!ending.open) return;
    var reason = ending.reason;
    ending.open = false;
    stopEndingClock();
    clearTimeout(ending.timer); ending.timer = 0;
    var v = endingVideo();
    if (v) { try { v.pause(); } catch (e) {} }
    var ov = $('endingOverlay');
    $('endingCues').querySelectorAll('.ending-cue').forEach(function (c) { c.classList.remove('on'); });
    /* 기록은 recordSession 이 세션당 1회만 저장하므로 여기서 다시 불러도 중복 저장되지 않는다 */
    showEnd(reason || undefined);
    if (settings.bgm && settings.sound) { Snd.resume(); Snd.bgmStart(); }
    if (instant) {
      clearTimeout(ending.closeTimer); ending.closeTimer = 0;
      ov.classList.remove('show', 'closing', 'is-paused', 'is-ended');
    } else {
      ov.classList.remove('is-paused', 'is-ended');
      ov.classList.add('closing');
      clearTimeout(ending.closeTimer);
      ending.closeTimer = setTimeout(function () {
        ending.closeTimer = 0;
        if (ending.open) return;
        ov.classList.remove('show', 'closing');
      }, 260);
    }
  }

  /* ── 이벤트 연결 ─────────────────────────────────── */
  function bindAll() {
    $('deckOpts').addEventListener('click', function (e) {
      var b = e.target.closest('.deck-opt');
      if (!b) return;
      G.selectedDecks = parseInt(b.getAttribute('data-decks'), 10);
      $('deckOpts').querySelectorAll('.deck-opt').forEach(function (x) { x.classList.toggle('sel', x === b); });
      refreshIntroMode();
    });
    $('modeOpts').addEventListener('click', function (e) {
      var b = e.target.closest('.mode-opt');
      if (!b) return;
      G.selectedMode = b.getAttribute('data-mode');
      settings.mode = G.selectedMode;
      saveSettings();
      Snd.init(); Snd.resume(); Snd.chip();
      refreshIntroMode();
    });
    $('btnStart').addEventListener('click', function () {
      settings.mode = G.selectedMode;
      saveSettings();
      startGame(G.selectedDecks, G.selectedMode);
    });

    $('introSkip').addEventListener('click', closeIntroToSetup);
    $('introSound').addEventListener('click', toggleIntroSound);
    $('introPause').addEventListener('click', function () { toggleIntroPause(); });
    /* v5: 영상 영역(빈 곳) 탭 → 일시정지/재생 토글 (버튼·자막 CTA·링크 제외) */
    var cinemaFrame = $('cinemaOverlay').querySelector('.cinema-frame');
    if (cinemaFrame) cinemaFrame.addEventListener('click', function (e) {
      if (!cinemaIsOpen()) return;
      if (e.target.closest('button, a')) return;
      var v = introVideo();
      if (!v || v.ended) return; /* CTA 상태에서는 빈 영역 탭으로 되감지 않음 */
      toggleIntroPause();
    });
    $('introEnter').addEventListener('click', function () {
      Snd.init(); Snd.resume(); Snd.chip();
      closeIntroToSetup();
    });
    $('introTap').addEventListener('click', function () {
      var v = introVideo(); if (!v) return;
      v.muted = true; setIntroSoundLabel(); tryPlayIntro();
    });
    $('introReplay').addEventListener('click', function () { openIntro(true); });
    (function () {
      var v = introVideo();
      if (!v) return;
      v.addEventListener('playing', function () {
        $('introTap').classList.remove('show');
        refreshIntroPauseUi();
        startIntroClock();
      });
      v.addEventListener('play', function () { refreshIntroPauseUi(); startIntroClock(); });
      v.addEventListener('pause', function () {
        if (!cinemaIsOpen()) return;
        if (!v.ended) {
          /* v5: 일시정지 → 현재 자막 고정, 종료 타이머·시계 정지 (끝나기 직전이어도 자동 전환 없음) */
          clearIntroAdvance();
          stopIntroClock();
          syncIntroCue();
        }
        refreshIntroPauseUi();
      });
      v.addEventListener('timeupdate', syncIntroCue);
      v.addEventListener('ended', function () {
        syncIntroCue();
        stopIntroClock();
        refreshIntroPauseUi();
        if (!cinemaIsOpen()) return;
        $('cinemaOverlay').classList.add('cta-on');
        $('introEnter').classList.add('show');
        clearIntroAdvance();
        intro.advanceTimer = setTimeout(function () {
          intro.advanceTimer = 0;
          var vv = introVideo();
          if (!cinemaIsOpen()) return;
          if (vv && !vv.ended) return; /* 재생이 다시 시작됐으면 자동 전환하지 않음 */
          closeIntroToSetup();
        }, 1700);
      });
      v.addEventListener('error', function () { if (cinemaIsOpen()) closeIntroToSetup(); });
    })();
    document.addEventListener('keydown', function (e) {
      if (!cinemaIsOpen()) return;
      if (e.key === 'Escape') { e.preventDefault(); closeIntroToSetup(); }
      else if ((e.key === 'Enter' || e.key === ' ') && $('introEnter').classList.contains('show')) {
        e.preventDefault(); Snd.init(); Snd.resume(); Snd.chip(); closeIntroToSetup();
      }
      else if ((e.key === ' ' || e.code === 'Space') && !e.repeat) {
        /* v5: CTA 상태가 아닐 때 Space = 일시정지/재생 토글 */
        e.preventDefault();
        toggleIntroPause();
      }
    });

    $('btnMode').addEventListener('click', function () {
      if (G.mode === 'real') return;
      settings.assist = !settings.assist; saveSettings(); render();
      if (G.mode === 'solo') flash(settings.assist ? '연습 모드 — 카운트 표시' : '실전 모드 — 카운트 숨김');
      else flash(settings.assist ? '연습 — 힌트 표시' : '실전 — 힌트 숨김');
    });
    $('btnColors').addEventListener('click', function () {
      settings.colors = settings.colors === 4 ? 2 : 4; saveSettings(); syncSheet(); render();
    });
    $('btnSound').addEventListener('click', function () {
      settings.sound = !settings.sound; Snd.on = settings.sound;
      if (!settings.sound) Snd.bgmStop(); else if (settings.bgm) { Snd.init(); Snd.resume(); Snd.bgmStart(); }
      saveSettings(); syncSheet(); render();
    });
    $('btnQuit').addEventListener('click', handleCasinoExit);
    $('sheetQuit').addEventListener('click', handleCasinoExit);
    $('btnMore').addEventListener('click', function () { syncSheet(); $('sheetOverlay').classList.add('show'); });
    $('sheetClose').addEventListener('click', function () { $('sheetOverlay').classList.remove('show'); });
    $('sheetOverlay').addEventListener('click', function (e) {
      if (e.target === $('sheetOverlay')) $('sheetOverlay').classList.remove('show');
    });
    $('sheetRestart').addEventListener('click', function () {
      $('sheetOverlay').classList.remove('show');
      startGame(G.decks, G.mode);
    });
    $('segMode').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var m = b.getAttribute('data-mode');
      if (m === G.mode) return;
      settings.mode = m; G.selectedMode = m; saveSettings();
      $('sheetOverlay').classList.remove('show');
      startGame(G.decks, m);
    });

    $('btnHelp').addEventListener('click', function () { openManual('terms'); });
    $('sheetManual').addEventListener('click', function () {
      $('sheetOverlay').classList.remove('show');
      openManual('terms');
    });
    $('sheetSummary').addEventListener('click', function () {
      $('sheetOverlay').classList.remove('show');
      openPracticeSummary();
    });
    $('manualClose').addEventListener('click', closeManual);
    $('manualOverlay').addEventListener('click', function (e) {
      if (e.target === $('manualOverlay')) closeManual();
    });
    $('manualTabs').addEventListener('click', function (e) {
      var b = e.target.closest('.manual-tab'); if (!b) return;
      Snd.chip();
      selectManualTab(b.getAttribute('data-tab'));
    });
    document.addEventListener('keydown', function (e) {
      if (!$('manualOverlay').classList.contains('show')) return;
      if (e.key === 'Escape') { e.preventDefault(); closeManual(); }
    });

    $('segColors').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      settings.colors = parseInt(b.getAttribute('data-colors'), 10);
      saveSettings(); syncSheet(); render();
    });
    $('segAssist').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      settings.assist = b.getAttribute('data-assist') === '1';
      saveSettings(); syncSheet(); render();
    });
    $('segSound').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      settings.sound = b.getAttribute('data-sound') === '1';
      Snd.on = settings.sound;
      if (!settings.sound) Snd.bgmStop(); else if (settings.bgm) { Snd.init(); Snd.resume(); Snd.bgmStart(); }
      saveSettings(); syncSheet(); render();
    });
    $('segBgm').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      settings.bgm = b.getAttribute('data-bgm') === '1';
      saveSettings(); syncSheet(); render();
      if (settings.bgm) { Snd.init(); Snd.resume(); Snd.bgmStart(); } else Snd.bgmStop();
    });

    $('checkClose').addEventListener('click', function () { $('checkOverlay').classList.remove('show'); });
    $('guessMinus').addEventListener('click', function () { setGuess(G.guess - 1); Snd.chip(); });
    $('guessPlus').addEventListener('click', function () { setGuess(G.guess + 1); Snd.chip(); });
    $('checkSubmit').addEventListener('click', submitCheck);
    $('checkOverlay').addEventListener('click', function (e) {
      if (e.target === $('checkOverlay')) $('checkOverlay').classList.remove('show');
    });

    $('endAgain').addEventListener('click', function () {
      $('endOverlay').classList.remove('show');
      startGame(G.decks, G.mode === 'real' ? 'real' : 'solo');
    });
    $('endHome').addEventListener('click', function () {
      Snd.chip();
      backToModeSelect();
    });
    $('endOverlay').addEventListener('click', function (e) {
      if (e.target === $('endOverlay')) { /* 정산 화면은 버튼으로만 닫는다 */ }
    });

    /* ── v11: 결말 영상 컨트롤 · 종료/스킵/오류 시 정산 전환 ── */
    $('endingSkip').addEventListener('click', function () { Snd.chip(); closeEndingAndShowSettlement(false); });
    $('endingSound').addEventListener('click', toggleEndingSound);
    $('endingPause').addEventListener('click', function () { toggleEndingPause(); });
    $('endReplay').addEventListener('click', function () {
      var rec = G.sessionRecord;
      if (!rec) return;
      Snd.init(); Snd.resume(); Snd.chip();
      /* v12: 기록의 최종 금액·시작 금액으로 백오프 원금 보존/미달 영상까지 동일하게 재생 */
      startEnding(rec.reason, rec.finalBankroll, rec.startBankroll);
    });
    (function () {
      var frame = $('endingFrame');
      if (frame) frame.addEventListener('click', function (e) {
        if (!endingIsOpen() || !ending.open) return;
        if (e.target.closest('button, a')) return;
        var v = endingVideo();
        if (!v || v.ended) return;
        toggleEndingPause();
      });
      var v = endingVideo();
      if (!v) return;
      v.addEventListener('playing', function () { refreshEndingPauseUi(); startEndingClock(); });
      v.addEventListener('play', function () { refreshEndingPauseUi(); startEndingClock(); });
      v.addEventListener('pause', function () {
        if (!endingIsOpen()) return;
        if (!v.ended) { stopEndingClock(); syncEndingCue(); }
        refreshEndingPauseUi();
      });
      v.addEventListener('timeupdate', function () { if (endingIsOpen()) syncEndingCue(); });
      v.addEventListener('ended', function () {
        if (!endingIsOpen() || !ending.open) return;
        syncEndingCue();
        stopEndingClock();
        refreshEndingPauseUi();
        clearTimeout(ending.timer);
        ending.timer = setTimeout(function () {
          ending.timer = 0;
          if (!ending.open) return;
          var vv = endingVideo();
          if (vv && !vv.ended) return; /* 재생이 다시 시작됐으면 전환하지 않음 */
          closeEndingAndShowSettlement(false);
        }, 260);
      });
      /* v11: 영상 로드 실패 시 에러 없이 즉시 기존 정산 화면으로 fallback */
      v.addEventListener('error', function () {
        if (endingIsOpen() && ending.open) closeEndingAndShowSettlement(true);
      });
    })();
    document.addEventListener('keydown', function (e) {
      if (!endingIsOpen() || !ending.open) return;
      if (e.key === 'Escape') { e.preventDefault(); closeEndingAndShowSettlement(false); }
      else if ((e.key === ' ' || e.code === 'Space') && !e.repeat) { e.preventDefault(); toggleEndingPause(); }
    });

    /* ── v6/v7: 연습 요약 · 스포터 RC 알림 확인 ─────────── */
    $('spotterNoticeOk').addEventListener('click', function () {
      if (G.real.entry && G.real.entry.canShow()) G.real.entry.dismiss('confirm');
      Snd.resume(); Snd.chip();
      render();
    });
    $('prClose').addEventListener('click', closePracticeSummary);
    $('prModes').addEventListener('click', backToModeSelect);
    $('prReset').addEventListener('click', resetPracticeToday);
    $('prResetBank').addEventListener('click', resetBpBankroll);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) handleBackgroundPause(); else handleBackgroundResume();
    });
    window.addEventListener('pagehide', handleBackgroundPause);
    window.addEventListener('pageshow', function () { if (!document.hidden) handleBackgroundResume(); });
    window.addEventListener('blur', handleBackgroundPause);
    window.addEventListener('focus', function () { if (!document.hidden) handleBackgroundResume(); });
  }

  /* v13: 화면 꺼짐·앱 전환·백그라운드 — AudioContext를 suspend하고 재생 중이던 영상도 기억했다가
   *  돌아오면 이어서 재생한다. */
  var bgResumeIntro = false, bgResumeEnding = false;
  function handleBackgroundPause() {
    Snd.pauseAudio();
    var iv = introVideo();
    if (iv && !iv.paused && !iv.ended) {
      bgResumeIntro = true;
      try { iv.pause(); } catch (e) {}
      refreshIntroPauseUi();
    }
    var ev = endingVideo();
    if (ev && ending.open && !ev.paused && !ev.ended) {
      bgResumeEnding = true;
      try { ev.pause(); } catch (e) {}
      refreshEndingPauseUi();
    }
  }
  function handleBackgroundResume() {
    if (document.hidden) return;
    Snd.resumeAudio();
    if (bgResumeIntro) {
      bgResumeIntro = false;
      var iv = introVideo();
      if (iv && cinemaIsOpen() && !iv.ended) tryPlayIntro();
      refreshIntroPauseUi();
    }
    if (bgResumeEnding) {
      bgResumeEnding = false;
      var ev = endingVideo();
      if (ev && endingIsOpen() && ending.open && !ev.ended) tryPlayEnding();
      refreshEndingPauseUi();
    }
  }

  function syncSheet() {
    $('segMode').querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-mode') === G.mode);
    });
    $('rowAssist').style.display = G.mode === 'real' ? 'none' : '';
    $('assistHint').textContent = G.mode === 'solo' ? '연습에서는 숫자를 표시합니다'
      : '연습: 정석 힌트 · 실전: 피드백만';
    $('sheetRestart').textContent = G.mode === 'bp' ? '연습 다시 시작' : '새 게임';
    $('sheetSummary').style.display = G.mode === 'bp' ? '' : 'none';
    $('sheetSummarySub').textContent = 'BP · 기본 전략 · 퇴장';
    $('segColors').querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', parseInt(b.getAttribute('data-colors'), 10) === settings.colors);
    });
    $('segAssist').querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', (b.getAttribute('data-assist') === '1') === settings.assist);
    });
    $('segSound').querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', (b.getAttribute('data-sound') === '1') === settings.sound);
    });
    $('segBgm').querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', (b.getAttribute('data-bgm') === '1') === settings.bgm);
    });
    if (G.table) {
      /* 실전 BP 에서는 설정 시트에서도 남은 덱·소진율 같은 카운트 힌트를 보여 주지 않는다 */
      $('sheetShoeInfo').textContent = G.mode === 'real'
        ? G.decks + '덱 테이블'
        : G.decks + '덱 · ' + Math.round(G.table.shoe.progress() * 100) + '% 소진 · 남은 ' +
          G.table.shoe.decksRemaining().toFixed(1) + '덱';
      $('sheetRounds').textContent = G.table.rounds + '판';
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    loadSettings();
    loadPractice();
    G.selectedMode = settings.mode || 'real';
    bindAll();
    $('app').className = 'app' + (settings.colors === 4 ? ' four' : '') + ' mode-' + G.mode;
    refreshIntroMode();
    initIntro();
    render();
    syncSheet();
  });
})();
