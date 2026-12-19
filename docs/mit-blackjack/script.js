/* MIT BLACKJACK · LAS VEGAS 1994 — 화면 */
(function () {
  'use strict';

  var M = window.MITB;
  var $ = function (id) { return document.getElementById(id); };

  var STORE = 'mitb.settings.v2';
  var settings = { colors: 4, assist: true, sound: true, bgm: false };

  var G = {
    table: null, round: null, bet: 25, phase: 'intro', decks: 6,
    prevHidden: true, animated: {}, uid: 0, guess: 0,
    checks: 0, hits: 0, note: '', lastNet: null, heatWarn: 0, shoeEnded: false,
    selectedDecks: 6
  };
  var intro = { raf: 0, advanceTimer: 0 };
  var BET_PRESETS = [
    { v: 25, tag: '스포터' },
    { v: 250 },
    { v: 500 },
    { v: 1000 },
    { v: 2500 },
    { v: 5000, tag: 'BP 맥스' }
  ];

  /* ── 사운드 ──────────────────────────────────────── */
  var Snd = {
    ctx: null, master: null, noise: null, on: true, bgmOn: false, timer: null, step: 0, next: 0,
    init: function () {
      if (this.ctx) return;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.7;
      this.master.connect(this.ctx.destination);
      var len = Math.floor(this.ctx.sampleRate * 0.6);
      var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
    },
    resume: function () { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
    can: function () { return this.ctx && this.on; },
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
      if (!this.ctx) return;
      this.bgmOn = true; this.step = 0;
      this.next = this.ctx.currentTime + 0.15;
      if (this.timer) return;
      var self = this;
      this.timer = setInterval(function () { self.schedule(); }, 120);
    },
    bgmStop: function () {
      this.bgmOn = false;
      if (this.timer) { clearInterval(this.timer); this.timer = null; }
    },
    schedule: function () {
      if (!this.ctx || !this.bgmOn || !this.on) return;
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
        }
      }
    } catch (e) { /* 저장소를 못 쓰면 기본값 */ }
    Snd.on = settings.sound;
  }
  function saveSettings() {
    try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch (e) {}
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
    $('app').className = 'app' + (settings.colors === 4 ? ' four' : '');

    $('vBank').textContent = t ? money(t.bankroll) : money(M.START_BANKROLL);
    $('vBet').textContent = G.bet > 0 ? money(G.bet) : '—';

    var heat = t ? t.heat : 0;
    $('vHeat').textContent = Math.round(heat) + '%';
    $('heatFill').style.width = Math.min(100, heat) + '%';
    $('heatBar').classList.toggle('warn', heat >= 60);

    /* 카운트 */
    var assist = settings.assist;
    $('countRow').classList.toggle('off', !assist);
    $('btnMode').textContent = assist ? '연습' : '실전';
    $('btnMode').classList.toggle('on', !assist);
    $('btnColors').textContent = settings.colors === 4 ? '4색' : '2색';
    $('btnSound').textContent = '♪';
    $('btnSound').classList.toggle('muted', !settings.sound);

    var tcNow = null;
    if (t) {
      var rc = t.visibleCount();
      var decksLeft = t.shoe.decksRemaining();
      var tc = M.trueCount(rc, decksLeft);
      tcNow = tc;
      $('pRC').textContent = 'RC ' + (rc > 0 ? '+' : '') + rc;
      $('pTC').textContent = 'TC ' + (tc > 0 ? '+' : '') + tc;
      $('pDecks').textContent = decksLeft.toFixed(1) + '덱';
      $('pRC').className = 'pill' + (rc > 0 ? ' pos' : rc < 0 ? ' neg' : '');
      $('pTC').className = 'pill' + (tc > 0 ? ' pos' : tc < 0 ? ' neg' : '');
      var prog = Math.min(100, t.shoe.progress() * 100);
      $('shoeFill').style.width = prog + '%';
      $('pShoe').textContent = Math.round(prog) + '%';
    }

    /* 고카운트 신호: 연습 모드에서 TC ≥ +2이고 베팅 차례일 때 은은한 골드 표시 (승률%는 숨김) */
    var bpOn = !!(t && assist && tcNow != null && tcNow >= 2 && G.phase === 'bet');
    $('bpSignal').classList.toggle('show', bpOn);
    if (bpOn) {
      $('bpSignalTc').textContent = 'TC +' + tcNow;
      $('app').classList.add('bp-mode');
    }

    renderDealer();
    renderHands();
    renderBar();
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

  function renderBar() {
    var bar = $('bar');
    var t = G.table;
    bar.innerHTML = '';

    var note = document.createElement('div');
    note.className = 'bar-note';
    bar.appendChild(note);

    if (!t) { note.textContent = ''; return; }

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
    Snd.chip();
    G.table.act(a);
    var r = G.round;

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

    if (t.bankroll < t.minBet) { G.bet = 0; }
    else if (G.bet > t.bankroll) { G.bet = t.minBet; }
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

  /* ── 종료 화면 ───────────────────────────────────── */
  function showEnd() {
    var t = G.table;
    var kind = t.backedOff ? 'backoff' : t.goalReached ? 'goal' : 'broke';
    var mark = $('endMark'), title = $('endTitle'), lede = $('endLede'), stats = $('endStats');

    if (kind === 'backoff') {
      mark.textContent = 'Backed Off';
      title.textContent = '출입 금지';
      lede.innerHTML = '피트보스가 테이블에서 당신을 내보냈다. 스프레드가 너무 컸고, 이긴 판이 너무 눈에 띄었다.';
    } else if (kind === 'goal') {
      mark.textContent = 'Target Cleared';
      title.textContent = '목표 달성';
      lede.innerHTML = '뱅크롤 ' + money(t.startBankroll) + ' → ' + money(t.bankroll) + '. 팀 목표 ' + money(t.goal) + '을 넘겼다.';
    } else {
      mark.textContent = 'Out of Chips';
      title.textContent = '뱅크롤 소진';
      lede.innerHTML = '테이블을 떠날 수밖에 없다. 슈는 아직 남아 있었다.';
    }

    var profit = t.bankroll - t.startBankroll;
    stats.innerHTML =
      box('최종 뱅크롤', money(t.bankroll), profit >= 0 ? 'pos' : 'neg') +
      box('손익', signed(profit), profit >= 0 ? 'pos' : 'neg') +
      box('플레이한 판', t.rounds + '판') +
      box('감시', Math.round(t.heat) + '%');
    $('endOverlay').classList.add('show');
    if (kind === 'backoff') Snd.warn();
  }
  function box(k, v, cls) {
    return '<div class="box"><div class="k">' + k + '</div><div class="v ' + (cls || '') + '">' + v + '</div></div>';
  }

  /* ── 시작 · 재시작 ───────────────────────────────── */
  function startGame(decks) {
    G.decks = decks;
    G.table = new M.Table({
      decks: decks, bankroll: M.START_BANKROLL, goal: M.goalForDecks(decks),
      minBet: M.MIN_BET, maxBet: M.MAX_BET, rng: Math.random
    });
    G.round = null;
    G.bet = M.MIN_BET;
    G.phase = 'bet';
    G.animated = {};
    G.uid = 0;
    G.lastNet = null;
    G.heatWarn = 0;
    G.shoeEnded = false;
    G.prevHidden = true;

    Snd.init();
    Snd.resume();
    if (settings.bgm) Snd.bgmStart();

    clearTimeout(intro.advanceTimer); intro.advanceTimer = 0;
    stopIntroClock();
    var iv = introVideo();
    if (iv) { try { iv.pause(); } catch (e) {} }
    $('cinemaOverlay').classList.remove('show', 'cta-on', 'is-paused', 'is-ended');
    $('introOverlay').classList.remove('show');
    $('endOverlay').classList.remove('show');
    $('sheetOverlay').classList.remove('show');
    $('checkOverlay').classList.remove('show');
    $('manualOverlay').classList.remove('show');
    flash(decks + '덱 테이블 · ' + money(M.START_BANKROLL) + ' 입장');
    render();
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

  /* ── 이벤트 연결 ─────────────────────────────────── */
  function bindAll() {
    $('deckOpts').addEventListener('click', function (e) {
      var b = e.target.closest('.deck-opt');
      if (!b) return;
      G.selectedDecks = parseInt(b.getAttribute('data-decks'), 10);
      $('deckOpts').querySelectorAll('.deck-opt').forEach(function (x) { x.classList.toggle('sel', x === b); });
    });
    $('btnStart').addEventListener('click', function () { startGame(G.selectedDecks); });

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
      settings.assist = !settings.assist; saveSettings(); render();
      flash(settings.assist ? '연습 모드 — 카운트 표시' : '실전 모드 — 카운트 숨김');
    });
    $('btnColors').addEventListener('click', function () {
      settings.colors = settings.colors === 4 ? 2 : 4; saveSettings(); syncSheet(); render();
    });
    $('btnSound').addEventListener('click', function () {
      settings.sound = !settings.sound; Snd.on = settings.sound;
      if (!settings.sound) Snd.bgmStop(); else if (settings.bgm) { Snd.init(); Snd.resume(); Snd.bgmStart(); }
      saveSettings(); syncSheet(); render();
    });
    $('btnMore').addEventListener('click', function () { syncSheet(); $('sheetOverlay').classList.add('show'); });
    $('sheetClose').addEventListener('click', function () { $('sheetOverlay').classList.remove('show'); });
    $('sheetOverlay').addEventListener('click', function (e) {
      if (e.target === $('sheetOverlay')) $('sheetOverlay').classList.remove('show');
    });
    $('sheetRestart').addEventListener('click', function () {
      $('sheetOverlay').classList.remove('show');
      startGame(G.decks);
    });

    $('btnHelp').addEventListener('click', function () { openManual('terms'); });
    $('sheetManual').addEventListener('click', function () {
      $('sheetOverlay').classList.remove('show');
      openManual('terms');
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

    $('endAgain').addEventListener('click', function () { startGame(G.decks); });
    $('endClose').addEventListener('click', function () {
      $('endOverlay').classList.remove('show');
      G.phase = 'ended';
      render();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) Snd.bgmStop();
      else if (settings.bgm && settings.sound) { Snd.resume(); Snd.bgmStart(); }
    });
  }

  function syncSheet() {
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
      $('sheetShoeInfo').textContent = G.decks + '덱 · ' + Math.round(G.table.shoe.progress() * 100) + '% 소진 · 남은 ' +
        G.table.shoe.decksRemaining().toFixed(1) + '덱';
      $('sheetRounds').textContent = G.table.rounds + '판';
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    loadSettings();
    bindAll();
    $('app').className = 'app' + (settings.colors === 4 ? ' four' : '');
    initIntro();
    render();
    syncSheet();
  });
})();
