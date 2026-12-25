/* MIT BLACKJACK · LAS VEGAS 1994 — rules engine
 * 브라우저(window.MITB)와 Node(module.exports) 양쪽에서 쓴다.
 * 테스트: tests/mit-blackjack-engine.test.js
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MITB = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  var SUITS = ['S', 'H', 'D', 'C'];
  var SUIT_NAMES = { S: '스페이드', H: '하트', D: '다이아', C: '클럽' };
  var SUIT_SYMBOLS = { S: '♠', H: '♥', D: '♦', C: '♣' };

  var DEFAULT_RULES = {
    s17: true,          // 딜러 소프트 17 스탠드
    das: true,          // 스플릿 후 더블 허용
    surrender: true,    // 늦은 항복
    maxSplits: 3,       // 최대 4핸드
    blackjackPays: 1.5, // 3:2
    insurance: true,
    penetration: 0.75,  // 컷 카드 75%
    dealerPeeks: true
  };

  /* ── v2: 스포터 ↔ 빅 플레이어 베팅 스케일 ─────────────────
   * 90년대 MIT 팀처럼 $25(스포터)로 조용히 앉아 있다가 TC가 오르면
   * $250~$5,000(빅 플레이어, 최대 1-200배)로 판돈을 키운다.
   */
  var MIN_BET = 25;
  var MAX_BET = 5000;
  var START_BANKROLL = 20000;
  var BET_PRESETS = [25, 250, 500, 1000, 2500, 5000];
  var GOALS = { 4: 30000, 6: 30000, 8: 30000 }; // v2 시뮬 튜닝: 뱅크롤 $20,000 → 팀 목표 $30,000 (덱이 많을수록 고카운트 빈도가 낮아 달성률이 떨어진다)
  var COOL_PER_ROUND = -1.5; // 스포터 $25 베팅 시 판당 감시 냉각

  function goalForDecks(decks) { return GOALS[decks] || GOALS[6]; }

  function makeCard(r, s) { return { r: r, s: s }; }

  function rankValue(r) {
    if (r === 'A') return 11;
    if (r === 'J' || r === 'Q' || r === 'K' || r === '10') return 10;
    return parseInt(r, 10);
  }

  /* Hi-Lo: 2~6 +1, 7~9 0, 10/J/Q/K/A -1 */
  function hiLo(card) {
    var v = rankValue(card.r);
    if (v >= 2 && v <= 6) return 1;
    if (v >= 10) return -1;
    return 0;
  }

  function handValue(cards) {
    var total = 0, aces = 0, i, v;
    for (i = 0; i < cards.length; i++) {
      v = rankValue(cards[i].r);
      if (v === 11) { aces++; total += 11; } else total += v;
    }
    while (total > 21 && aces > 0) { total -= 10; aces--; }
    return { total: total, soft: aces > 0 && total <= 21, aces: aces };
  }

  /* 트루 카운트 = 러닝 카운트 ÷ 남은 덱 수 (0 방향 절삭) */
  function trueCount(runningCount, decksRemaining) {
    var d = decksRemaining;
    if (d < 0.5) d = 0.5;
    var tc = runningCount / d;
    return tc < 0 ? Math.ceil(tc) : Math.floor(tc);
  }

  function makeRng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffleInPlace(arr, rng) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function buildCards(decks) {
    var out = [], d, s, r;
    for (d = 0; d < decks; d++) {
      for (s = 0; s < SUITS.length; s++) {
        for (r = 0; r < RANKS.length; r++) out.push(makeCard(RANKS[r], SUITS[s]));
      }
    }
    return out;
  }

  /* ── 슈 ───────────────────────────────────────────────── */
  function Shoe(decks, opts) {
    opts = opts || {};
    this.decks = decks;
    this.total = decks * 52;
    this.penetration = opts.penetration == null ? DEFAULT_RULES.penetration : opts.penetration;
    this.rng = opts.rng || Math.random;
    this.cards = [];
    this.runningCount = 0;
    this.dealtCount = 0;
    this.shuffles = 0;
    this.build();
  }

  Shoe.prototype.build = function () {
    this.cards = shuffleInPlace(buildCards(this.decks), this.rng);
    this.runningCount = 0;
    this.dealtCount = 0;
    this.shuffles++;
    return this;
  };

  Shoe.prototype.remaining = function () { return this.cards.length; };
  Shoe.prototype.decksRemaining = function () { return this.cards.length / 52; };
  /* 컷 카드까지 남은 장수(장 앞으로 이만큼 더 딜하면 셔플) */
  Shoe.prototype.cutDepth = function () { return Math.round(this.total * this.penetration); };
  Shoe.prototype.progress = function () { return this.dealtCount / this.total; };
  Shoe.prototype.cutReached = function () { return this.dealtCount >= this.cutDepth(); };
  Shoe.prototype.needsShuffle = Shoe.prototype.cutReached;

  Shoe.prototype.deal = function () {
    if (!this.cards.length) this.build();
    var c = this.cards.pop();
    this.runningCount += hiLo(c);
    this.dealtCount++;
    return c;
  };

  Shoe.prototype.trueCount = function () {
    return trueCount(this.runningCount, this.decksRemaining());
  };

  Shoe.prototype.exactTrueCount = function () {
    return this.runningCount / Math.max(0.5, this.decksRemaining());
  };

  /* 테스트용: 다음에 딜될 카드부터 순서대로 지정 */
  Shoe.prototype.load = function (list) {
    this.cards = list.slice().reverse();
    this.runningCount = 0;
    this.dealtCount = 0;
    return this;
  };

  /* ── 기본 전략 (4~8덱 · S17 · DAS · 늦은 항복) ──────────── */
  function pairRank(cards) {
    if (cards.length !== 2) return 0;
    return rankValue(cards[0].r) === rankValue(cards[1].r) ? rankValue(cards[0].r) : 0;
  }

  function basicStrategy(cards, up, opts) {
    opts = opts || {};
    var cD = opts.canDouble !== false;
    var cS = opts.canSplit !== false;
    var cR = !!opts.canSurrender && cards.length === 2;
    var hv = handValue(cards);
    var v = hv.total, soft = hv.soft;
    var p = pairRank(cards);

    if (p && cS) {
      if (p === 11) return 'split';
      if (p === 8) return 'split';
      if (p === 9) return (up === 7 || up === 10 || up === 11) ? 'stand' : 'split';
      if (p === 7) return up <= 7 ? 'split' : 'hit';
      if (p === 6) return up <= 6 ? 'split' : 'hit';
      if (p === 4) return (up === 5 || up === 6) ? 'split' : 'hit';
      if (p === 2 || p === 3) return up <= 7 ? 'split' : 'hit';
      if (p === 10) return 'stand';
      /* 5,5는 하드 10으로 */
    }

    if (!soft) {
      if (cR) {
        if (v === 16 && (up === 9 || up === 10 || up === 11)) return 'surrender';
        if (v === 15 && up === 10) return 'surrender';
      }
      if (v <= 8) return 'hit';
      if (v === 9) return (up >= 3 && up <= 6 && cD) ? 'double' : 'hit';
      if (v === 10) return (up <= 9 && cD) ? 'double' : 'hit';
      if (v === 11) return (up <= 10 && cD) ? 'double' : 'hit';
      if (v === 12) return (up >= 4 && up <= 6) ? 'stand' : 'hit';
      if (v >= 13 && v <= 16) return up <= 6 ? 'stand' : 'hit';
      return 'stand';
    }

    if (v >= 19) return 'stand';
    if (v === 18) {
      if (up >= 9) return 'hit';
      if (up >= 3 && up <= 6 && cD) return 'double';
      return 'stand';
    }
    if (v === 17) return (up >= 3 && up <= 6 && cD) ? 'double' : 'hit';
    if (v === 16 || v === 15) return (up >= 4 && up <= 6 && cD) ? 'double' : 'hit';
    return (up >= 5 && up <= 6 && cD) ? 'double' : 'hit';
  }

  /* ── 한 판 ───────────────────────────────────────────── */
  function Round(cfg) {
    this.shoe = cfg.shoe;
    this.rules = Object.assign({}, DEFAULT_RULES, cfg.rules || {});
    this.baseBet = cfg.bet;
    this.dealer = [];
    this.hands = [];
    this.holeHidden = true;
    this.insuranceBet = 0;
    this.insuranceWon = false;
    this.dealerBJ = false;
    this.currentIndex = 0;
    this.splitCount = 0;
    this.staked = 0;
    this.net = 0;
    this.returnAmount = 0;
    this.results = [];
    this.phase = 'idle';
    this.actions = [];
    this.dealOrder = [];
    this.start();
  }

  Round.prototype.card = function (c) { this.dealOrder.push(c); return c; };

  Round.prototype.start = function () {
    var s = this.shoe;
    var p1 = s.deal(), d1 = s.deal(), p2 = s.deal(), d2 = s.deal();
    this.dealer = [d1, d2];
    this.upValue = rankValue(d1.r);
    this.hands = [this.makeHand([p1, p2], this.baseBet)];
    this.staked = this.baseBet;
    this.phase = 'play';

    if (this.hands[0].blackjack) { this.holeHidden = false; this.dealerBJ = this.isDealerBJ(); this.settle(); return; }

    if (this.upValue === 11 && this.rules.insurance) { this.phase = 'insurance'; return; }
    if (this.upValue === 11 || this.upValue === 10) {
      if (this.isDealerBJ()) { this.holeHidden = false; this.dealerBJ = true; this.settle(); return; }
    }
  };

  Round.prototype.makeHand = function (cards, bet, extra) {
    var h = {
      cards: cards, bet: bet, doubled: false, fromSplit: false, splitAces: false,
      surrendered: false, done: false, busted: false, isAces: false
    };
    if (extra) Object.assign(h, extra);
    h.blackjack = !h.fromSplit && cards.length === 2 && handValue(cards).total === 21;
    h.isAces = cards.length === 2 && cards[0].r === 'A' && cards[1].r === 'A';
    return h;
  };

  Round.prototype.isDealerBJ = function () {
    return handValue(this.dealer).total === 21 && this.dealer.length === 2;
  };

  Round.prototype.currentHand = function () { return this.hands[this.currentIndex]; };

  Round.prototype.upcard = function () { return this.dealer[0]; };

  Round.prototype.takeInsurance = function (yes) {
    if (this.phase !== 'insurance') return this;
    if (yes) { this.insuranceBet = this.baseBet / 2; this.staked += this.insuranceBet; }
    this.phase = 'play';
    if (this.isDealerBJ()) {
      this.holeHidden = false; this.dealerBJ = true; this.settle();
    }
    return this;
  };

  Round.prototype.availableActions = function () {
    if (this.phase !== 'play') return [];
    var h = this.currentHand();
    if (!h || h.done) return [];
    var acts = ['hit', 'stand'];
    var two = h.cards.length === 2;
    if (two && !h.splitAces && (this.rules.das || !h.fromSplit)) acts.push('double');
    if (two && rankValue(h.cards[0].r) === rankValue(h.cards[1].r)) {
      var isAces = h.cards[0].r === 'A';
      if (this.splitCount < this.rules.maxSplits && !(isAces && h.splitAces)) acts.push('split');
    }
    if (two && this.hands.length === 1 && this.rules.surrender) acts.push('surrender');
    return acts;
  };

  Round.prototype.act = function (action) {
    if (this.phase !== 'play') return this;
    var h = this.currentHand();
    if (!h || h.done) return this;

    if (action === 'hit') {
      h.cards.push(this.shoe.deal());
      var v = handValue(h.cards);
      h.busted = v.total > 21;
      if (h.busted || v.total >= 21) h.done = true;
    } else if (action === 'stand') {
      h.done = true;
    } else if (action === 'double') {
      if (this.availableActions().indexOf('double') < 0) return this;
      h.bet *= 2; this.staked += h.bet / 2; h.doubled = true;
      h.cards.push(this.shoe.deal());
      h.busted = handValue(h.cards).total > 21;
      h.done = true;
    } else if (action === 'split') {
      if (this.availableActions().indexOf('split') < 0) return this;
      this.splitCount++;
      var moved = h.cards.pop();
      var isAces = h.cards[0].r === 'A';
      var nh = this.makeHand([moved], this.baseBet, { fromSplit: true, splitAces: isAces && h.splitAces });
      h.fromSplit = true;
      if (isAces) { h.splitAces = true; nh.splitAces = true; nh.isAces = false; }
      h.blackjack = false; nh.blackjack = false;
      h.cards.push(this.shoe.deal());
      nh.cards.push(this.shoe.deal());
      this.staked += this.baseBet;
      this.hands.splice(this.currentIndex + 1, 0, nh);
      if (isAces) { h.done = true; nh.done = true; }
      else if (handValue(h.cards).total >= 21) h.done = true;
    } else if (action === 'surrender') {
      if (this.availableActions().indexOf('surrender') < 0) return this;
      h.surrendered = true; h.done = true;
    }

    this.afterAction();
    return this;
  };

  Round.prototype.afterAction = function () {
    var i;
    for (i = 0; i < this.hands.length; i++) {
      var h = this.hands[i];
      if (h.done) continue;
      this.currentIndex = i;
      this.phase = 'play';
      return;
    }
    this.playDealer();
    this.settle();
  };

  Round.prototype.playDealer = function () {
    this.holeHidden = false;
    var live = this.hands.some(function (h) { return !h.surrendered && !h.busted; });
    if (!live) return;
    var guard = 0;
    while (guard++ < 40) {
      var hv = handValue(this.dealer);
      if (hv.total < 17) { this.dealer.push(this.shoe.deal()); continue; }
      if (hv.total === 17 && hv.soft && !this.rules.s17) { this.dealer.push(this.shoe.deal()); continue; }
      break;
    }
  };

  Round.prototype.settle = function () {
    var self = this;
    this.phase = 'settled';
    this.holeHidden = false;
    var dealerHV = handValue(this.dealer);
    var dealerBust = dealerHV.total > 21;
    var ret = 0;
    this.results = this.hands.map(function (h) {
      var pv = handValue(h.cards);
      var res, amount;
      if (h.surrendered) { res = 'surrender'; amount = h.bet / 2; }
      else if (pv.total > 21) { res = 'bust'; amount = 0; }
      else if (h.blackjack && !self.dealerBJ) { res = 'blackjack'; amount = h.bet + h.bet * self.rules.blackjackPays; }
      else if (h.blackjack && self.dealerBJ) { res = 'push'; amount = h.bet; }
      else if (self.dealerBJ) { res = 'lose'; amount = 0; }
      else if (dealerBust) { res = 'win'; amount = h.bet * 2; }
      else if (dealerHV.total > pv.total) { res = 'lose'; amount = 0; }
      else if (dealerHV.total < pv.total) { res = 'win'; amount = h.bet * 2; }
      else { res = 'push'; amount = h.bet; }
      ret += amount;
      return { result: res, bet: h.bet, returned: amount };
    });
    if (this.insuranceBet && this.dealerBJ) { ret += this.insuranceBet * 3; this.insuranceWon = true; }
    this.returnAmount = ret;
    this.net = ret - this.staked;
    this.dealerTotal = dealerHV.total;
    this.updatedBankroll = 0;
  };

  /* ── 카지노 테이블 (뱅크롤 · 감시(Heat) · 백오프) ───────── */
  /* v2 감시(Heat) 모델 — 스포터의 작은 판돈은 식히고, 빅 플레이어의 큰 판돈은 눈에 띈다.
   *  · 스포터 최소 베팅($25): 승패와 관계없이 판당 −1.5 냉각 (피트보스가 시선을 거둔다)
   *  · 큰 베팅의 기본 노출 = 판돈(최소 베팅 대비 스프레드)에 따른 로그 스케일
   *      $250(10×) 2.0 · $500(20×) 3.75 · $1,000(40×) 5.5 · $2,500(100×) 7.84 · $5,000(200×) 9.56
   *    - 진 판은 기본 노출의 절반만 오르고(그냥 큰 손님이 겪은 손실), 이긴 판은 기본 노출의 2배가 오른다
   *      → 감시 0 기준 $1,000 승리 +11.0, $5,000 승리 +19.1
   *    - 블랙잭·더블처럼 베팅보다 많이 딴 판은 +1, 연승(큰 베팅 연속 승리)이면 판당 +0.5(최대 +2)
   *  · 감시가 높을수록 같은 베팅도 조금 더 빨리 오른다 (×(1 + heat/300))
   *  · 그래서 $5,000을 크게 이겨도 연속 4판까지는 버티고, 사이에 $25로 숨을 고르면 다시 기회가 온다.
   */
  function heatDelta(info) {
    var minBet = info.minBet || MIN_BET;
    var bet = info.bet == null ? minBet : info.bet;
    var heat = Math.max(0, info.heat || 0);
    var streak = Math.max(0, info.streak || 0);
    if (bet <= minBet) return info.coolMinBet === false ? 0 : COOL_PER_ROUND; /* v7: BP 전용 테이블(최소 베팅=기준 베팅)은 최소 베팅도 냉각하지 않는다 */
    var spread = bet / minBet;
    var base = spread <= 10
      ? 2 * Math.log2(Math.max(1.01, spread)) / Math.log2(10)
      : 2 + 1.75 * Math.log2(spread / 10);
    var d = base * 0.5;
    if (info.net > 0) {
      d = base * 2;
      if (info.net > bet) d += 1;
      if (streak >= 1) d += Math.min(2, streak * 0.5);
    }
    return d * (1 + heat / 300);
  }

  function Table(cfg) {
    cfg = cfg || {};
    this.decks = cfg.decks || 6;
    this.minBet = cfg.minBet || MIN_BET;
    this.maxBet = cfg.maxBet || MAX_BET;
    this.bankroll = cfg.bankroll == null ? START_BANKROLL : cfg.bankroll;
    this.startBankroll = this.bankroll;
    this.goal = cfg.goal || goalForDecks(this.decks);
    this.heat = 0;
    this.rounds = 0;
    this.backedOff = false;
    this.goalReached = false;
    this.bankrupt = false;
    this.winStreak = 0;      // 빅 베팅 연속 승리 수
    this.lastHeatDelta = 0;  // 직전 판 감시 변화량
    /* v9: 잦은 테이블 이동 감시 — 현재 테이블에서 친 판 수 · 연속 빠른 이동 횟수 */
    this.roundsOnTable = 0;
    this.hopStreak = 0;
    this.lastHopDelta = 0;   // 직전 테이블 이동으로 오른 감시
    this.rng = cfg.rng || Math.random;
    this.practice = !!cfg.practice; // v6: 연습 모드 — 감시/백오프/목표/파산 없음
    this.coolAtMin = cfg.coolAtMin !== false; // v7: 실전 BP 테이블은 false — 최소 베팅($250)도 감시 냉각 없음(0)
    this.shoe = new Shoe(this.decks, { rng: this.rng, penetration: cfg.penetration });
    this.resetShoeCount = 0;
  }

  Table.prototype.canBet = function (bet) {
    return bet >= this.minBet && bet <= this.maxBet && bet <= this.bankroll;
  };

  Table.prototype.startRound = function (bet) {
    if (!this.canBet(bet)) return null;
    this.bankroll -= bet;
    this.round = new Round({ shoe: this.shoe, bet: bet, rules: this.rules });
    this.round.bet = bet;
    if (this.round.phase === 'settled') this.finishRound();
    return this.round;
  };

  Table.prototype.takeInsurance = function (yes) {
    if (!this.round) return;
    if (yes && this.bankroll < this.round.baseBet / 2) yes = false;
    if (yes) this.bankroll -= this.round.baseBet / 2;
    this.round.takeInsurance(yes);
    if (this.round.phase === 'settled') this.finishRound();
    return this.round;
  };

  Table.prototype.act = function (action) {
    var r = this.round;
    if (!r) return null;
    if (r.availableActions().indexOf(action) < 0) return r;
    if (action === 'double') {
      if (this.bankroll < r.currentHand().bet) return r;
      this.bankroll -= r.currentHand().bet;
    }
    if (action === 'split') {
      if (this.bankroll < r.baseBet) return r;
      this.bankroll -= r.baseBet;
    }
    r.act(action);
    if (r.phase === 'settled') this.finishRound();
    return r;
  };

  Table.prototype.finishRound = function () {
    var r = this.round;
    if (!r || r.settledApplied) return r;
    r.settledApplied = true;
    this.bankroll += r.returnAmount;
    this.rounds++;
    this.roundsOnTable++;
    if (this.practice) { this.lastHeatDelta = 0; return r; }
    var prevStreak = this.winStreak;
    var d = heatDelta({ bet: r.bet, minBet: this.minBet, net: r.net, heat: this.heat, rounds: this.rounds, streak: prevStreak, coolMinBet: this.coolAtMin });
    this.lastHeatDelta = d;
    this.heat = Math.max(0, Math.min(100, this.heat + d));
    this.winStreak = (r.net > 0 && r.bet > this.minBet) ? prevStreak + 1 : 0;
    if (this.heat >= 100) this.backedOff = true;
    if (this.bankroll >= this.goal) this.goalReached = true;
    if (this.bankroll < this.minBet) this.bankrupt = true;
    return r;
  };

  Table.prototype.needsShuffle = function () { return this.shoe.cutReached(); };

  /* ── v9: 잦은 테이블 이동(방 옮기기) 감시 상승 ─────────────────
   *  BP 실전에서 '테이블 빠지기'(다른 스포터의 TC +3 테이블로 이동) 를 눌렀을 때만 적용한다.
   *   · 현재 테이블에서 친 판 수(roundsOnTable)로 기본 노출:
   *       0~1판 +4%  ·  2~3판 +2%  ·  4판 이상 0%(자연스러운 이동)
   *   · 3판 이하로 연속 이동(hopStreak)하면 2번째 빠른 이동부터 +1%씩 가산, 상한 +4%
   *       0~1판 연속: +4 → +5 → +6 → +7 → +8 (가산 상한 +4)
   *       2~3판 연속: +2 → +3 → +4 → +5 → +6
   *   · 4판 이상 머무른 뒤 옮기면 hopStreak 리셋(페널티 0)
   *   · 컷 카드로 자연스럽게 옮기는 경우('cut')와 첫 착석('initial')은 의도적 회피가 아니므로 0%,
   *     연속 이동 횟수도 건드리지 않는다. 연습(practice) 테이블도 감시 없음(0%).
   */
  var HOP_BASE_0_1 = 4;
  var HOP_BASE_2_3 = 2;
  var HOP_STAY_ROUNDS = 4;
  var HOP_STREAK_STEP = 1;
  var HOP_STREAK_CAP = 4;

  function tableHopPenalty(info) {
    info = info || {};
    var rounds = Math.max(0, Math.floor(info.roundsOnTable == null ? 0 : info.roundsOnTable));
    var streak = Math.max(0, Math.floor(info.hopStreak == null ? 0 : info.hopStreak));
    if (rounds >= HOP_STAY_ROUNDS) {
      return { quick: false, base: 0, streakBonus: 0, delta: 0, hopStreak: 0, roundsOnTable: rounds };
    }
    var base = rounds <= 1 ? HOP_BASE_0_1 : HOP_BASE_2_3;
    var nextStreak = streak + 1;
    var bonus = Math.min(HOP_STREAK_CAP, (nextStreak - 1) * HOP_STREAK_STEP);
    return {
      quick: true, base: base, streakBonus: bonus, delta: base + bonus,
      hopStreak: nextStreak, roundsOnTable: rounds
    };
  }

  /* 테이블 이동 처리 — reason: 'manual'(테이블 빠지기) | 'cut'(컷 카드) | 'initial'(첫 착석) */
  Table.prototype.changeTable = function (reason) {
    var intentional = reason !== 'cut' && reason !== 'initial';
    var out = {
      reason: intentional ? 'manual' : (reason || 'cut'), exempt: !intentional || !!this.practice,
      quick: false, base: 0, streakBonus: 0, delta: 0,
      hopStreak: this.hopStreak, roundsOnTable: this.roundsOnTable,
      heatBefore: this.heat, heat: this.heat, backedOff: this.backedOff
    };
    this.roundsOnTable = 0;
    this.lastHopDelta = 0;
    if (!intentional || this.practice) return out;
    var p = tableHopPenalty({ roundsOnTable: out.roundsOnTable, hopStreak: this.hopStreak });
    this.hopStreak = p.hopStreak;
    this.lastHopDelta = p.delta;
    this.heat = Math.max(0, Math.min(100, this.heat + p.delta));
    if (this.heat >= 100) this.backedOff = true;
    out.quick = p.quick; out.base = p.base; out.streakBonus = p.streakBonus; out.delta = p.delta;
    out.hopStreak = this.hopStreak; out.heat = this.heat; out.backedOff = this.backedOff;
    return out;
  };

  /* 이동 감시 알림 문구 — 감시가 오른 경우에만. 예: "스포터 B 테이블 입장 · 잦은 이동 감시 +4%" */
  function tableHopToast(label, res) {
    if (!res || !(res.delta > 0)) return null;
    var msg = '스포터 ' + label + ' 테이블 입장 · 잦은 이동 감시 +' + res.delta + '%';
    if (res.streakBonus > 0) msg += ' (연속 +' + res.streakBonus + '%)';
    return msg;
  }

  /* 테이블에서 지금 고를 수 있는 액션 — 뱅크롤이 모자라는 더블·스플릿은 빼준다 */
  Table.prototype.availableActions = function () {
    var r = this.round;
    if (!r) return [];
    var acts = r.availableActions();
    var h = r.currentHand();
    if (!h) return acts;
    var self = this;
    return acts.filter(function (a) {
      if (a === 'double') return self.bankroll >= h.bet;
      if (a === 'split') return self.bankroll >= r.baseBet;
      return true;
    });
  };

  /* 보이는 카드만으로 계산한 러닝 카운트(딜러 히든 카드 제외) */
  Table.prototype.visibleCount = function () {
    var rc = this.shoe.runningCount;
    var r = this.round;
    if (r && r.holeHidden && r.dealer.length === 2) rc -= hiLo(r.dealer[1]);
    return rc;
  };

  Table.prototype.visibleTrueCount = function () {
    return trueCount(this.visibleCount(), this.shoe.decksRemaining());
  };

  Table.prototype.shuffleShoe = function () {
    this.shoe.build();
    this.resetShoeCount++;
    return this.shoe;
  };

  /* ── v6: 연습 모드 — 스포터 편 / 빅 플레이어 편 ─────────────
   *  스포터 편: $25 고정으로 판을 빠르게 돌리고, 판마다 RC·TC·BP 호출(TC ≥ +2)을 채점한다.
   *  빅 플레이어 편: 실제 Hi-Lo 로 슈를 워밍업해 TC +2.0~+5.0 핫 슈에서 시작하고,
   *                  베팅·기본 전략·보험·퇴장(TC ≤ 0) 판단을 채점한다.
   */
  var PRACTICE_BANKROLL = 100000;
  var SPOTTER_BET = 25;
  var BP_ONLY_PRESETS = [250, 500, 1000, 2500, 5000];
  var BP_DEFAULT_BET = 500;
  /* v7: 스포터 호출 기준을 TC ≥ +3 으로 상향 (v6 TC +2 에서). 연습 BP 의 자동 보조는 그대로. */
  var BP_CALL_TC = 3;         // 스포터 BP 호출 기준: TC ≥ +3
  var INSURANCE_TC = 3;       // 보험 기준: TC ≥ +3
  /* 연습 · 빅 플레이어 편 워밍업 (v6 그대로): 정확 TC +2.0 ~ +5.0 */
  var BP_WARM_MIN_TC = 2.0;   // 핫 테이블 워밍업 정확 TC 범위
  var BP_WARM_MAX_TC = 5.0;
  var BP_WARM_MIN_DECKS = 1.5; // 워밍업 후 최소 남은 덱
  /* v7: 실전 BP 전용 테이블 — 스포터 여러 명 + 빅 플레이어, 목표 2배 */
  var BP_MIN_BET = 250;                 // 실전 BP 테이블 최소 베팅 ($250~$5,000)
  var TARGET_MULTIPLIER = 2;            // v7 핵심 목표: 시작 자금의 2배 (6덱 보통 기준)
  var BP_GOAL = START_BANKROLL * TARGET_MULTIPLIER; // $20,000 → $40,000 (v7~v9 호환 상수 = BP_GOALS[6])
  /* v10: BP 실전 난이도별 목표 — 시작 $20,000 유지, 4덱 +50% · 6덱 +100% · 8덱 +150% */
  var BP_GOALS = { 4: 30000, 6: 40000, 8: 50000 };
  function bpGoalForDecks(decks) { return BP_GOALS[decks] || BP_GOALS[6]; }
  var SPOTTER_COUNT = 4;                // 스포터 4명 (스포터 A~D), 각기 다른 테이블 모니터링
  var SPOTTER_LABELS = ['A', 'B', 'C', 'D'];
  var SPOTTER_WARM_MAX_TC = 5.5;        // 스포터 호출 테이블의 정확 TC 상한 (실제 슈 워밍업)

  /* ── v7: 실전 BP 모드 도우미 ─────────────────────────────── */
  /* 버려진 카드 더미(디스카드 트레이) 높이 비율 — 실제 dealt / (decks*52). 숫자 덱 라벨 없이 높이/눈금으로만 보여 준다. */
  function discardTrayInfo(dealtCount, decks) {
    var total = decks * 52;
    var dealt = Math.max(0, Math.min(total, dealtCount == null ? 0 : dealtCount));
    return {
      dealt: dealt,
      total: total,
      ratio: total ? dealt / total : 0,
      usedDecks: dealt / 52,
      fullDecks: Math.floor(dealt / 52),
      stepFraction: (dealt % 52) / 52,
      remainingDecks: Math.max(0, (total - dealt) / 52),
      deckMarks: Math.max(0, (decks | 0) - 1) // 1덱 = 52장 단차 눈금 (내부 경계)
    };
  }
  function discardTrayInfoFromShoe(shoe) {
    return discardTrayInfo(shoe.dealtCount, shoe.decks);
  }
  /* 난이도별 실전 화면 표시 규칙 (v8)
   *  실전(real) 전 난이도(4·6·8덱): RC·TC·남은 덱 수·슈 진행률·BP 배지 모두 숨김
   *  디스카드 트레이는 모든 실전 난이도에서 표시 */
  function realCountVisibility(decks) {
    return {
      decks: decks,
      showRC: false,
      showTC: false,
      showDecksRemaining: false,
      showShoeProgress: false,
      showBpSignal: false,
      showDiscardTray: true
    };
  }

  /* ── v8: 카지노 떠나기 정산 기록 (리더보드용 구조화 데이터) ───────── */
  var RECORD_REASON_LABELS = {
    leave: '카지노 퇴장 · 정산 완료',
    goal: '목표 달성',
    backoff: '백오프',
    broke: '파산'
  };
  function settlementReasonLabel(reason) {
    return RECORD_REASON_LABELS[reason] || RECORD_REASON_LABELS.leave;
  }
  /* ── v12: 결말 영상 4종 — 3컷 후일담(15초) · 백오프는 원금 보존/미달 2분기 ──
   *  720×1280 · 24fps · 15.0초 · +faststart. 컷 전환 5.0s/10.0s 에 맞춰 한글 자막 3구간.
   *   · goal: 팀 정산 → 돈 뿌리는 파티 → 영앤리치 캠퍼스
   *   · backoff_saved: 블랙리스트 → 원금 반환 → 학교 복귀 (bankroll >= startBankroll)
   *   · backoff_work: 블랙리스트 → 깎인 잔고 → 알바 (bankroll < startBankroll)
   *   · broke: 팀 붕괴·투자자 이탈 → 빈손 귀향
   *  'leave'(카지노 떠나기 직접 퇴장)는 영상 없음 → 기존 정산 화면 바로 표시. */
  var ENDING_CUE_SPLIT = 3.0; /* v11 호환: cueTimes 없는 영상의 기본 2구간 경계 */
  var ENDING_VIDEOS = {
    goal: {
      key: 'goal', label: '목표 달성', status: '팀 정산 · 영앤리치 캠퍼스',
      src: 'assets/ending-win.mp4?v=13',
      poster: 'assets/ending-win-poster.jpg?v=13',
      cueTimes: [0, 5.0, 10.0],
      cues: [
        '목표 금액 달성. 팀원들과 웃으며 몫을 정산했다.',
        '그날 밤, 샴페인과 함께 지폐가 흩날리는 파티가 열렸다.',
        "다시 돌아온 캠퍼스. 이번엔 '영앤리치'로 학교를 다닌다."
      ]
    },
    backoff_saved: {
      key: 'backoff_saved', label: '백오프 · 원금 보존', status: '원금 보존 · 학교 복귀',
      src: 'assets/ending-backoff-saved.mp4?v=13',
      poster: 'assets/ending-backoff-saved-poster.jpg?v=13',
      cueTimes: [0, 5.0, 10.0],
      cues: [
        '카지노 블랙리스트에 얼굴이 올라갔다. 나만 팀에서 쫓겨났다.',
        '다행히 원금은 지켰다. 투자자들에게 돈을 그대로 돌려주었다.',
        '카지노를 떠나, 다시 학교로 돌아와 조용히 공부를 시작했다.'
      ]
    },
    backoff_work: {
      key: 'backoff_work', label: '백오프 · 원금 미달', status: '원금 미달 · 알바 엔딩',
      src: 'assets/ending-backoff-work.mp4?v=13',
      poster: 'assets/ending-backoff-work-poster.jpg?v=13',
      cueTimes: [0, 5.0, 10.0],
      cues: [
        '카지노 블랙리스트에 올라, 팀에도 더는 낄 수 없었다.',
        '남은 돈은 원금에 한참 못 미쳤다.',
        '빈 원금을 채우기 위해, 오늘 밤도 앞치마를 매고 알바를 뛴다.'
      ]
    },
    broke: {
      key: 'broke', label: '파산', status: '팀 붕괴 · 고향행',
      src: 'assets/ending-broke.mp4?v=13',
      poster: 'assets/ending-broke-poster.jpg?v=13',
      cueTimes: [0, 5.0, 10.0],
      cues: [
        '모든 돈을 잃었다. 팀은 그날로 무너졌고, 투자자들은 등을 돌렸다.',
        '내 투자금도, 학비도, 기숙사비도 남지 않았다.',
        '빈 손으로 짐을 싸, 고향행 버스에 몸을 실었다.'
      ]
    }
  };
  function hasFiniteAmount(v) {
    if (v === null || v === undefined || v === '') return false;
    return isFinite(Number(v));
  }
  /* v12: 백오프 2분기 — 원금 보존(bankroll >= startBankroll) / 원금 미달(bankroll < startBankroll).
   * 금액을 알 수 없으면(미전달·비숫자) v11 호환 기본값 backoff_saved. */
  function backoffVideoKey(bankroll, startBankroll) {
    if (!hasFiniteAmount(bankroll) || !hasFiniteAmount(startBankroll)) return 'backoff_saved';
    return Number(bankroll) >= Number(startBankroll) ? 'backoff_saved' : 'backoff_work';
  }
  function endingVideoFor(reason, bankroll, startBankroll) {
    if (!reason) return null;
    if (reason === 'goal' || reason === 'broke' || reason === 'backoff_saved' || reason === 'backoff_work') {
      return ENDING_VIDEOS[reason] || null;
    }
    if (reason === 'backoff') return ENDING_VIDEOS[backoffVideoKey(bankroll, startBankroll)] || null;
    return null;
  }
  function endingCueIndex(t, video) {
    var times = (video && Array.isArray(video.cueTimes) && video.cueTimes.length)
      ? video.cueTimes : [0, ENDING_CUE_SPLIT];
    var tt = Number(t);
    if (!isFinite(tt) || tt < 0) tt = 0;
    var idx = 0;
    for (var i = 0; i < times.length; i++) {
      if (tt >= Number(times[i])) idx = i; else break;
    }
    var last = times.length - 1;
    if (video && Array.isArray(video.cues) && video.cues.length) last = Math.min(last, video.cues.length - 1);
    return Math.max(0, Math.min(idx, last));
  }
  function makeSettlementRecord(input) {
    input = input || {};
    var start = input.startBankroll == null ? START_BANKROLL : Number(input.startBankroll);
    var finalAmt = input.finalBankroll == null ? start : Number(input.finalBankroll);
    var reason = RECORD_REASON_LABELS[input.reason] ? input.reason : 'leave';
    var ts = input.ts || new Date().toISOString();
    var id = input.id || ('rec-' + (Date.parse(ts) || Date.now()) + '-' + Math.floor(Math.random() * 1e6).toString(36));
    var deckCount = input.decks == null ? 6 : Number(input.decks);
    var peak = Number(input.peakHeat || 0);
    /* v10: 솔로 플레이(solo) — legacy 'full' 기록도 solo 로 정규화. 목표 없음(goal null) */
    var recMode = (input.mode === 'solo' || input.mode === 'full') ? 'solo' : 'real';
    /* v10: goal 저장 — 실전은 난이도별 목표(4덱 $30k·6덱 $40k·8덱 $50k), 솔로는 목표 없음(null) */
    var goalAmt;
    if (recMode === 'solo') goalAmt = (input.goal == null || !isFinite(input.goal)) ? null : Number(input.goal);
    else goalAmt = input.goal == null ? bpGoalForDecks(deckCount) : Number(input.goal);
    return {
      id: id,
      ts: ts,
      mode: recMode,
      decks: deckCount,
      startBankroll: start,
      goal: goalAmt,
      finalBankroll: finalAmt,
      profit: finalAmt - start,
      hands: input.hands == null ? 0 : (input.hands | 0),
      reason: reason,
      peakHeat: Math.max(0, Math.min(100, Math.round(peak)))
    };
  }
  function bestSettlementRecord(records) {
    if (!Array.isArray(records) || !records.length) return null;
    var best = null;
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (!r || typeof r.finalBankroll !== 'number' || typeof r.startBankroll !== 'number') continue;
      if (!best || r.finalBankroll > best.finalBankroll ||
          (r.finalBankroll === best.finalBankroll && (r.profit || 0) > (best.profit || 0))) best = r;
    }
    return best;
  }

  /* ── v10: 솔로 플레이 랭킹 (최종 뱅크롤 내림차순 · legacy 'full' 기록 포함) ─────────
   *  반환: 상위 limit 건 (limit <= 0 이면 전체). 최종 뱅크롤 → 손익 → 최신순 정렬. */
  function soloRanking(records, limit) {
    if (!Array.isArray(records)) return [];
    var arr = [];
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (!r || (r.mode !== 'solo' && r.mode !== 'full')) continue;
      if (typeof r.finalBankroll !== 'number' || !isFinite(r.finalBankroll)) continue;
      arr.push(r);
    }
    arr.sort(function (a, b) {
      if (b.finalBankroll !== a.finalBankroll) return b.finalBankroll - a.finalBankroll;
      if ((b.profit || 0) !== (a.profit || 0)) return (b.profit || 0) - (a.profit || 0);
      return (Date.parse(b.ts) || 0) - (Date.parse(a.ts) || 0);
    });
    var n = limit == null ? 5 : (limit | 0);
    return n > 0 ? arr.slice(0, n) : arr;
  }
  /* 전체 솔로 기록에서 해당 id 의 1-based 순위 (없으면 0) */
  function soloRankOf(records, id) {
    if (!id) return 0;
    var all = soloRanking(records, 0);
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return i + 1;
    return 0;
  }

  /* 스포터 진입 알림 — 입장 직후 현재 RC 를 딱 한 번만 알려 준다. */
  function spotterEntryText(label, rc) {
    return '스포터 ' + label + ': 현재 RC ' + (rc > 0 ? '+' : '') + rc;
  }
  function SpotterEntry(label, rc) {
    this.label = label;
    this.rc = rc;
    this.text = spotterEntryText(label, rc);
    this.visible = true;
    this.shows = 1;   // 입장 시 1회 표시
    this.closed = false;
    this.closedBy = null;
  }
  SpotterEntry.prototype.canShow = function () { return this.visible && !this.closed; };
  SpotterEntry.prototype.reveal = function () { return this.canShow() ? this.text : null; };
  SpotterEntry.prototype.dismiss = function (by) {
    if (this.closed) return this;
    this.closed = true;
    this.visible = false;
    this.closedBy = by || 'confirm';
    return this;
  };
  function nextSpotterIndex(index, count) {
    var n = count || SPOTTER_COUNT;
    return ((index | 0) + 1 + n) % n;
  }

  /* 스포터 편 — BP 호출 판정: hit(적중) / missed(놓침) / false(오호출) / wait(정상 대기) */
  function shouldCallBP(tc) { return tc >= BP_CALL_TC; }
  function bpCallVerdict(tc, called) {
    var should = shouldCallBP(tc);
    if (called) return should ? 'hit' : 'false';
    return should ? 'missed' : 'wait';
  }

  /* 지금 보이는 카드 기준 실제 RC/TC (스포터 체크 정답) */
  function spotterActual(rc, decksRemaining) {
    var decks = Math.max(0.5, decksRemaining);
    var tc = trueCount(rc, decksRemaining);
    return {
      rc: rc, decksRemaining: decks, exactTrueCount: rc / decks,
      tc: tc, shouldCallBP: shouldCallBP(tc)
    };
  }
  function spotterFormula(actual) {
    var ex = actual.exactTrueCount;
    return 'RC ' + (actual.rc > 0 ? '+' : '') + actual.rc +
      ' ÷ 남은 ' + actual.decksRemaining.toFixed(1) + '덱 = ' + (ex > 0 ? '+' : '') + ex.toFixed(2) +
      ' → TC ' + (actual.tc > 0 ? '+' : '') + actual.tc;
  }
  function judgeSpotterCheck(actual, guessRc, guessTc, calledBP) {
    var rcOk = guessRc === actual.rc;
    var tcOk = guessTc === actual.tc;
    var bp = bpCallVerdict(actual.tc, !!calledBP);
    var bpOk = bp === 'hit' || bp === 'wait';
    return { rcOk: rcOk, tcOk: tcOk, bp: bp, bpOk: bpOk, allOk: rcOk && tcOk && bpOk };
  }

  /* 스포터 편 통계: RC/TC 정확도 · BP 호출(적중/놓침/오호출) · 점수 · 연속 정답 */
  function SpotterStats(init) {
    init = init || {};
    this.rounds = init.rounds || 0;
    this.rcHits = init.rcHits || 0;
    this.tcHits = init.tcHits || 0;
    this.bpHit = init.bpHit || 0;
    this.bpMissed = init.bpMissed || 0;
    this.bpFalse = init.bpFalse || 0;
    this.bpWait = init.bpWait || 0;
    this.score = init.score || 0;
    this.streak = init.streak || 0;
    this.bestStreak = init.bestStreak || 0;
  }
  SpotterStats.prototype.record = function (actual, guessRc, guessTc, calledBP) {
    var j = judgeSpotterCheck(actual, guessRc, guessTc, calledBP);
    this.rounds++;
    if (j.rcOk) this.rcHits++;
    if (j.tcOk) this.tcHits++;
    if (j.bp === 'hit') this.bpHit++;
    else if (j.bp === 'missed') this.bpMissed++;
    else if (j.bp === 'false') this.bpFalse++;
    else this.bpWait++;
    this.score += (j.rcOk ? 1 : 0) + (j.tcOk ? 1 : 0) + (j.bpOk ? 1 : 0);
    if (j.allOk) { this.streak++; if (this.streak > this.bestStreak) this.bestStreak = this.streak; }
    else this.streak = 0;
    return j;
  };
  SpotterStats.prototype.rcAccuracy = function () { return this.rounds ? this.rcHits / this.rounds * 100 : null; };
  SpotterStats.prototype.tcAccuracy = function () { return this.rounds ? this.tcHits / this.rounds * 100 : null; };
  SpotterStats.prototype.bpAccuracy = function () { return this.rounds ? (this.bpHit + this.bpWait) / this.rounds * 100 : null; };
  SpotterStats.prototype.overallAccuracy = function () { return this.rounds ? this.score / (this.rounds * 3) * 100 : null; };
  SpotterStats.prototype.toJSON = function () {
    return { rounds: this.rounds, rcHits: this.rcHits, tcHits: this.tcHits, bpHit: this.bpHit,
      bpMissed: this.bpMissed, bpFalse: this.bpFalse, bpWait: this.bpWait,
      score: this.score, streak: this.streak, bestStreak: this.bestStreak };
  };

  /* 빅 플레이어 편 — 기본 전략 정석 vs 실제 선택 */
  function expectedBasicAction(cards, upValue, available) {
    available = available || [];
    var has = function (a) { return available.indexOf(a) >= 0; };
    return basicStrategy(cards, upValue, {
      canDouble: has('double'), canSplit: has('split'), canSurrender: has('surrender')
    });
  }
  function judgeBPAction(expected, actual) {
    return { ok: expected === actual, expected: expected, actual: actual };
  }
  function judgeInsurance(tc, took) {
    var expectedTake = tc >= INSURANCE_TC;
    return { ok: (!!took) === expectedTake, expectedTake: expectedTake };
  }
  /* 퇴장 타이밍: left=true(빠지기) / false(계속 머무름) */
  function judgeExitTiming(tc, left) {
    if (left) return tc <= 0 ? 'timely' : 'early';
    return tc <= 0 ? 'stayed' : 'stay-ok';
  }

  function BPStats(init) {
    init = init || {};
    this.hands = init.hands || 0;
    this.actions = init.actions || 0;
    this.actionHits = init.actionHits || 0;
    this.ins = init.ins || 0;
    this.insHits = init.insHits || 0;
    this.exitTimely = init.exitTimely || 0;
    this.exitEarly = init.exitEarly || 0;
    this.exitStayed = init.exitStayed || 0;
    this.streak = init.streak || 0;
    this.bestStreak = init.bestStreak || 0;
    this.net = init.net || 0;
  }
  BPStats.prototype.recordAction = function (expected, actual) {
    var j = judgeBPAction(expected, actual);
    this.actions++;
    if (j.ok) {
      this.actionHits++;
      this.streak++;
      if (this.streak > this.bestStreak) this.bestStreak = this.streak;
    } else this.streak = 0;
    return j;
  };
  BPStats.prototype.recordInsurance = function (tc, took) {
    var j = judgeInsurance(tc, took);
    this.ins++;
    if (j.ok) {
      this.insHits++;
      this.streak++;
      if (this.streak > this.bestStreak) this.bestStreak = this.streak;
    } else this.streak = 0;
    return j;
  };
  BPStats.prototype.recordExit = function (kind) {
    if (kind === 'timely') this.exitTimely++;
    else if (kind === 'early') this.exitEarly++;
    else if (kind === 'stayed') this.exitStayed++;
    return kind;
  };
  BPStats.prototype.recordNet = function (net) { this.hands++; this.net += net; };
  BPStats.prototype.decisions = function () { return this.actions + this.ins; };
  BPStats.prototype.accuracy = function () {
    var n = this.decisions();
    return n ? (this.actionHits + this.insHits) / n * 100 : null;
  };
  BPStats.prototype.exitTotal = function () { return this.exitTimely + this.exitEarly + this.exitStayed; };
  BPStats.prototype.exitAccuracy = function () {
    var n = this.exitTotal();
    return n ? this.exitTimely / n * 100 : null;
  };
  BPStats.prototype.toJSON = function () {
    return { hands: this.hands, actions: this.actions, actionHits: this.actionHits, ins: this.ins, insHits: this.insHits,
      exitTimely: this.exitTimely, exitEarly: this.exitEarly, exitStayed: this.exitStayed,
      streak: this.streak, bestStreak: this.bestStreak, net: this.net };
  };

  /* 빅 플레이어 편 입장: 실제 Hi-Lo 로 슈를 워밍업해 정확 TC +2.0~+5.0 이 되는 순간을 찾는다.
   * 가짜 숫자가 아니라 실제로 딜된 카드의 RC 와 남은 덱 수로 계산된 상태다. */
  function warmUpHotTable(table, opts) {
    opts = opts || {};
    var minTc = opts.minTc == null ? BP_WARM_MIN_TC : opts.minTc;
    var maxTc = opts.maxTc == null ? BP_WARM_MAX_TC : opts.maxTc;
    var minDecks = opts.minDecks == null ? BP_WARM_MIN_DECKS : opts.minDecks;
    var rng = opts.rng || table.rng || Math.random;
    var maxAttempts = opts.maxAttempts || 500;
    var shoe = table.shoe;
    for (var a = 0; a < maxAttempts; a++) {
      shoe.build();
      /* 입장 목표 TC 를 +2.0 ~ +4.65 사이에서 고르게 골라 핫 상태의 높낮이도 다양하게 */
      var target = opts.targetTc != null ? opts.targetTc : minTc + rng() * Math.max(0, (maxTc - 0.35) - minTc);
      var guard = 0;
      while (guard++ < shoe.total) {
        if (shoe.cutReached() || shoe.decksRemaining() < minDecks) break;
        shoe.deal();
        if (shoe.cutReached() || shoe.decksRemaining() < minDecks) break;
        var exact = shoe.exactTrueCount();
        if (exact >= target && exact >= minTc && exact <= maxTc) {
          return {
            ok: true, attempts: a + 1, runningCount: shoe.runningCount,
            decksRemaining: shoe.decksRemaining(), exactTrueCount: exact,
            trueCount: shoe.trueCount(), dealt: shoe.dealtCount
          };
        }
      }
    }
    return { ok: false, attempts: maxAttempts };
  }

  /* v7: 스포터 호출 테이블 — 실제 Hi-Lo 슈를 TC ≥ +3.0 (남은 덱 충분) 이 될 때까지 딜해 만든다.
   * 가짜 숫자가 아니라 실제로 딜된 카드의 RC 와 남은 덱 수로 계산된 상태다. */
  function warmUpSpotterTable(table, opts) {
    opts = opts || {};
    return warmUpHotTable(table, {
      minTc: opts.minTc == null ? BP_CALL_TC : opts.minTc,
      maxTc: opts.maxTc == null ? SPOTTER_WARM_MAX_TC : opts.maxTc,
      minDecks: opts.minDecks == null ? BP_WARM_MIN_DECKS : opts.minDecks,
      rng: opts.rng,
      maxAttempts: opts.maxAttempts || 500,
      targetTc: opts.targetTc
    });
  }

  /* 스포터 편 자동 딜: 기본 전략(보험은 TC ≥ +3)으로 한 판을 끝까지 진행 */
  function autoPlayBasic(table) {
    var r = table.round;
    if (!r) return null;
    var guard = 0;
    while (r.phase === 'insurance' && guard++ < 4) {
      var tcVis = trueCount(table.visibleCount(), table.shoe.decksRemaining());
      table.takeInsurance(tcVis >= INSURANCE_TC);
    }
    guard = 0;
    while (r.phase === 'play' && guard++ < 40) {
      var acts = table.availableActions();
      var h = r.currentHand();
      if (!h) break;
      var choice = expectedBasicAction(h.cards, rankValue(r.dealer[0].r), acts);
      if (acts.indexOf(choice) < 0) choice = acts.indexOf('hit') >= 0 ? 'hit' : 'stand';
      table.act(choice);
    }
    return r;
  }

  return {
    RANKS: RANKS, SUITS: SUITS, SUIT_NAMES: SUIT_NAMES, SUIT_SYMBOLS: SUIT_SYMBOLS,
    DEFAULT_RULES: DEFAULT_RULES,
    MIN_BET: MIN_BET, MAX_BET: MAX_BET, START_BANKROLL: START_BANKROLL,
    BET_PRESETS: BET_PRESETS, GOALS: GOALS, COOL_PER_ROUND: COOL_PER_ROUND,
    goalForDecks: goalForDecks,
    makeCard: makeCard, rankValue: rankValue, handValue: handValue,
    hiLo: hiLo, trueCount: trueCount,
    makeRng: makeRng, shuffleInPlace: shuffleInPlace, buildCards: buildCards,
    Shoe: Shoe, Round: Round, Table: Table,
    heatDelta: heatDelta, basicStrategy: basicStrategy, pairRank: pairRank,
    HOP_BASE_0_1: HOP_BASE_0_1, HOP_BASE_2_3: HOP_BASE_2_3, HOP_STAY_ROUNDS: HOP_STAY_ROUNDS,
    HOP_STREAK_STEP: HOP_STREAK_STEP, HOP_STREAK_CAP: HOP_STREAK_CAP,
    tableHopPenalty: tableHopPenalty, tableHopToast: tableHopToast,
    PRACTICE_BANKROLL: PRACTICE_BANKROLL, SPOTTER_BET: SPOTTER_BET,
    BP_ONLY_PRESETS: BP_ONLY_PRESETS, BP_DEFAULT_BET: BP_DEFAULT_BET,
    BP_CALL_TC: BP_CALL_TC, INSURANCE_TC: INSURANCE_TC,
    BP_MIN_BET: BP_MIN_BET, BP_GOAL: BP_GOAL, BP_GOALS: BP_GOALS, bpGoalForDecks: bpGoalForDecks,
    TARGET_MULTIPLIER: TARGET_MULTIPLIER,
    SPOTTER_COUNT: SPOTTER_COUNT, SPOTTER_LABELS: SPOTTER_LABELS,
    SPOTTER_WARM_MAX_TC: SPOTTER_WARM_MAX_TC,
    BP_WARM_MIN_TC: BP_WARM_MIN_TC, BP_WARM_MAX_TC: BP_WARM_MAX_TC, BP_WARM_MIN_DECKS: BP_WARM_MIN_DECKS,
    shouldCallBP: shouldCallBP, bpCallVerdict: bpCallVerdict,
    discardTrayInfo: discardTrayInfo, discardTrayInfoFromShoe: discardTrayInfoFromShoe,
    realCountVisibility: realCountVisibility,
    RECORD_REASON_LABELS: RECORD_REASON_LABELS,
    settlementReasonLabel: settlementReasonLabel,
    ENDING_CUE_SPLIT: ENDING_CUE_SPLIT, ENDING_VIDEOS: ENDING_VIDEOS,
    endingVideoFor: endingVideoFor, endingCueIndex: endingCueIndex,
    backoffVideoKey: backoffVideoKey,
    makeSettlementRecord: makeSettlementRecord,
    bestSettlementRecord: bestSettlementRecord,
    soloRanking: soloRanking, soloRankOf: soloRankOf,
    spotterEntryText: spotterEntryText, SpotterEntry: SpotterEntry, nextSpotterIndex: nextSpotterIndex,
    spotterActual: spotterActual, spotterFormula: spotterFormula, judgeSpotterCheck: judgeSpotterCheck,
    SpotterStats: SpotterStats,
    expectedBasicAction: expectedBasicAction, judgeBPAction: judgeBPAction,
    judgeInsurance: judgeInsurance, judgeExitTiming: judgeExitTiming, BPStats: BPStats,
    warmUpHotTable: warmUpHotTable, warmUpSpotterTable: warmUpSpotterTable, autoPlayBasic: autoPlayBasic
  };
});
