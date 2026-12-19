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
    if (bet <= minBet) return COOL_PER_ROUND;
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
    this.rng = cfg.rng || Math.random;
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
    var prevStreak = this.winStreak;
    var d = heatDelta({ bet: r.bet, minBet: this.minBet, net: r.net, heat: this.heat, rounds: this.rounds, streak: prevStreak });
    this.lastHeatDelta = d;
    this.heat = Math.max(0, Math.min(100, this.heat + d));
    this.winStreak = (r.net > 0 && r.bet > this.minBet) ? prevStreak + 1 : 0;
    if (this.heat >= 100) this.backedOff = true;
    if (this.bankroll >= this.goal) this.goalReached = true;
    if (this.bankroll < this.minBet) this.bankrupt = true;
    return r;
  };

  Table.prototype.needsShuffle = function () { return this.shoe.cutReached(); };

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
    heatDelta: heatDelta, basicStrategy: basicStrategy, pairRank: pairRank
  };
});
