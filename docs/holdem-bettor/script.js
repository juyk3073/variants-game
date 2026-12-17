/* 홀덤 다중 핸드 베팅 — 10세트 빚 상환 (Holdem Multi-Hand Bettor) v1
 * 표준 52장 덱, 5·6·7쌍 핸드 + 커뮤니티 5장.
 * 1차(프리플랍) → 플랍(2차) → 턴(3차) → 리버 정산. 단계별 배당은 1차 > 2차 > 3차.
 * 5게임 = 1세트, 10세트 상환.
 * 엔진(순수 로직) + UI. Node에서 require할 수 있도록 DOM 코드는 boot() 안에 둔다.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HoldemEngine = api;
  if (typeof document !== 'undefined' && document.getElementById('holdem-app')) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { api.boot(); });
    } else {
      api.boot();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ 상수 */
  var SETS = 10;              // 총 세트 수
  var GAMES_PER_SET = 5;      // 한 세트 = 5게임

  var START_CHIPS = 1000;     // 시작 칩
  var REPAY_BASE = 50;        // 1세트 상환액
  var REPAY_GROWTH = 1.23;    // 세트마다 상환액 증가율

  var DIFFICULTIES = {
    easy:   { key: 'easy',   hands: 5, label: '쉬움', note: '5쌍 · 초보용' },
    normal: { key: 'normal', hands: 6, label: '보통', note: '6쌍 · 표준' },
    hell:   { key: 'hell',   hands: 7, label: '지옥', note: '7쌍 · 고난도' }
  };

  var STAGES = [
    null,
    { key: 'preflop', no: 1, short: '1차', name: '1차 · 프리플랍', hint: '핸드 2장만 보고 베팅 · 가장 높은 배율' },
    { key: 'flop',    no: 2, short: '2차', name: '2차 · 플랍',    hint: '커뮤니티 3장 공개 · 1차보다 낮은 배율' },
    { key: 'turn',    no: 3, short: '3차', name: '3차 · 턴',      hint: '커뮤니티 4장 공개 · 가장 낮은 배율' }
  ];

  /* 단계별 배당 계수
   *  - odds = clamp(ODDS_RETURN[stage] / 승률, 하한, 상한)
   *  - ODDS_RETURN 과 상·하한이 모두 단계별로 내려가므로
   *    같은 핸드·같은 승률에서 항상 1차 > 2차 > 3차 가 성립한다.
   *  - 1차 반환율 1.045 는 하우스가 조금 손해를 보는 대신(그래서 '큰 배율'),
   *    2·3차는 각각 0.995·0.955 로 낮아 '확정에 가까운 낮은 배당'이 된다. */
  var ODDS_RETURN = [0, 1.045, 0.995, 0.955];
  var ODDS_FLOOR  = [0, 1.05, 1.02, 1.00];
  var ODDS_CAP    = [0, 14, 9, 5];

  var PREFLOP_SAMPLES = 9000;   // 프리플랍 승률은 몬테카를로
  var MAX_EXACT = 20000;        // 이 조합 수 이하면 전수 조사(플랍·턴)

  /* ------------------------------------------------------------------ 난수 */
  function mulberry32(a) {
    a = a | 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashSeed(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /* ------------------------------------------------------------------ 카드 */
  var RANK_TEXT = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  var SUIT_TEXT = ['\u2660', '\u2665', '\u2666', '\u2663']; // ♠ ♥ ♦ ♣

  function cardRank(c) { return (c >> 2) + 2; }
  function cardSuit(c) { return c & 3; }
  function cardText(c) {
    return { rank: RANK_TEXT[c >> 2], suit: SUIT_TEXT[c & 3], red: (c & 3) === 1 || (c & 3) === 2 };
  }
  function cardCode(c) { return RANK_TEXT[c >> 2] + 'shdc'.charAt(c & 3); }

  function newDeck() {
    var d = [];
    for (var c = 0; c < 52; c++) d.push(c);
    return d;
  }

  function shuffle(deck, rng) {
    var a = deck.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* -------------------------------------------------------------- 족보 판정 */
  /* 점수 = 카테고리*16^5 + 킥커… (카테고리: 0 하이카드 … 8 스트레이트 플러시) */
  var CAT_NAMES = ['하이카드', '원 페어', '투 페어', '트립스', '스트레이트',
    '플러시', '풀 하우스', '포카드', '스트레이트 플러시'];

  function score(cat, k1, k2, k3, k4, k5) {
    return cat * 1048576 +
      (k1 || 0) * 65536 + (k2 || 0) * 4096 + (k3 || 0) * 256 + (k4 || 0) * 16 + (k5 || 0);
  }

  function straightHigh(present) {
    for (var hi = 14; hi >= 5; hi--) {
      var ok = true;
      for (var k = 0; k < 5; k++) {
        var r = hi - k;
        var has = (r === 1) ? !!present[14] : !!present[r];
        if (!has) { ok = false; break; }
      }
      if (ok) return hi;
    }
    return 0;
  }

  /* 5~7장을 받아 최고 5장 조합의 점수를 돌려준다. */
  function evaluate(cards) {
    var cnt = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    var suitRanks = [[], [], [], []];
    var present = [];
    var i, r, s;

    for (i = 0; i < cards.length; i++) {
      r = (cards[i] >> 2) + 2;
      s = cards[i] & 3;
      cnt[r]++;
      suitRanks[s].push(r);
      present[r] = true;
    }

    /* 플러시 후보 */
    var flushRanks = null;
    for (s = 0; s < 4; s++) {
      if (suitRanks[s].length >= 5) {
        flushRanks = suitRanks[s].slice().sort(function (a, b) { return b - a; });
      }
    }

    /* 스트레이트 플러시 */
    if (flushRanks) {
      var fp = [];
      for (i = 0; i < flushRanks.length; i++) fp[flushRanks[i]] = true;
      var sfh = straightHigh(fp);
      if (sfh) return score(8, sfh);
    }

    /* 그룹 분류 */
    var quads = [], trips = [], pairs = [];
    for (r = 14; r >= 2; r--) {
      if (cnt[r] === 4) quads.push(r);
      else if (cnt[r] === 3) trips.push(r);
      else if (cnt[r] === 2) pairs.push(r);
    }

    /* 포카드 */
    if (quads.length) {
      var kick = 0;
      for (r = 14; r >= 2; r--) { if (r !== quads[0] && cnt[r] > 0) { kick = r; break; } }
      return score(7, quads[0], kick);
    }

    /* 풀 하우스 (트립스 2개면 높은 트립스 + 다른 트립스) */
    if (trips.length && (trips.length > 1 || pairs.length)) {
      var top = trips[0];
      var pair = trips.length > 1 ? trips[1] : pairs[0];
      return score(6, top, pair);
    }

    /* 플러시 */
    if (flushRanks) {
      return score(5, flushRanks[0], flushRanks[1], flushRanks[2], flushRanks[3], flushRanks[4]);
    }

    /* 스트레이트 */
    var sh = straightHigh(present);
    if (sh) return score(4, sh);

    /* 트립스 */
    if (trips.length) {
      var kk = [], rr;
      for (rr = 14; rr >= 2 && kk.length < 2; rr--) {
        if (rr !== trips[0] && cnt[rr] > 0) kk.push(rr);
      }
      return score(3, trips[0], kk[0], kk[1]);
    }

    /* 투 페어 */
    if (pairs.length >= 2) {
      var kx = 0;
      for (r = 14; r >= 2; r--) {
        if (r !== pairs[0] && r !== pairs[1] && cnt[r] > 0) { kx = r; break; }
      }
      return score(2, pairs[0], pairs[1], kx);
    }

    /* 원 페어 */
    if (pairs.length === 1) {
      var ky = [], r2;
      for (r2 = 14; r2 >= 2 && ky.length < 3; r2--) {
        if (r2 !== pairs[0] && cnt[r2] > 0) ky.push(r2);
      }
      return score(1, pairs[0], ky[0], ky[1], ky[2]);
    }

    /* 하이카드 */
    var high = [];
    for (r = 14; r >= 2 && high.length < 5; r--) if (cnt[r] > 0) high.push(r);
    return score(0, high[0], high[1], high[2], high[3], high[4]);
  }

  function catOf(sc) { return Math.floor(sc / 1048576); }

  function handLabel(sc) {
    var cat = catOf(sc);
    if (cat === 8) {
      var hi = Math.floor((sc % 1048576) / 65536);
      if (hi === 14) return '로열 플러시';
    }
    return CAT_NAMES[cat];
  }

  /* -------------------------------------------------------- 승률(전수/MC) */
  function nCk(n, k) {
    if (k < 0 || k > n) return 0;
    var v = 1;
    for (var i = 0; i < k; i++) v = v * (n - i) / (i + 1);
    return Math.round(v);
  }

  function tally(handCards, board, counts) {
    var n = handCards.length;
    var best = -1, i, sc, k = 0;
    var scores = new Array(n);
    var seven = [0, 0, 0, 0, 0, 0, 0];

    for (i = 0; i < n; i++) {
      seven[0] = handCards[i][0];
      seven[1] = handCards[i][1];
      seven[2] = board[0]; seven[3] = board[1]; seven[4] = board[2];
      seven[5] = board[3]; seven[6] = board[4];
      sc = evaluate(seven);
      scores[i] = sc;
      if (sc > best) { best = sc; k = 1; }
      else if (sc === best) k++;
    }
    var share = 1 / k;
    for (i = 0; i < n; i++) if (scores[i] === best) counts[i] += share;
  }

  /* handCards: [[c,c], …], community: 공개된 커뮤니티, pool: 아직 모르는 카드 전부 */
  function winProbs(handCards, community, pool, opts) {
    opts = opts || {};
    var n = handCards.length;
    var counts = new Array(n);
    var i;
    for (i = 0; i < n; i++) counts[i] = 0;

    var toCome = 5 - community.length;
    var board = community.slice();
    while (board.length < 5) board.push(0);

    if (toCome === 0) {
      var full = community.slice();
      tally(handCards, full, counts);
      var one = new Array(n);
      for (i = 0; i < n; i++) one[i] = counts[i];
      return one;
    }

    var combos = nCk(pool.length, toCome);
    if (combos <= (opts.maxExact || MAX_EXACT)) {
      var start = community.length;
      var end = 5;
      (function rec(pos, from) {
        if (pos === end) { tally(handCards, board, counts); return; }
        var last = pool.length - (end - pos);
        for (var k = from; k <= last; k++) {
          board[pos] = pool[k];
          rec(pos + 1, k + 1);
        }
      })(start, 0);
      var exact = new Array(n);
      for (i = 0; i < n; i++) exact[i] = counts[i] / combos;
      return exact;
    }

    /* 몬테카를로 */
    var rng = opts.rng || mulberry32(20260101);
    var samples = opts.samples || PREFLOP_SAMPLES;
    var work = pool.slice();
    for (var s = 0; s < samples; s++) {
      /* 비복원 추출: 앞쪽 toCome 장만 섞는다 */
      var m = work.length;
      for (var j = 0; j < toCome; j++) {
        var p = j + Math.floor(rng() * (m - j));
        var t = work[j]; work[j] = work[p]; work[p] = t;
      }
      for (var b = 0; b < toCome; b++) board[community.length + b] = work[b];
      tally(handCards, board, counts);
    }
    var out = new Array(n);
    for (i = 0; i < n; i++) out[i] = counts[i] / samples;
    return out;
  }

  /* ------------------------------------------------------------------ 배당 */
  function oddsFor(stage, p) {
    stage = stage | 0;
    if (stage < 1 || stage > 3) return 1;
    if (!(p > 0)) p = 0.0001;
    if (p > 1) p = 1;
    var raw = ODDS_RETURN[stage] / p;
    var lo = ODDS_FLOOR[stage], hi = ODDS_CAP[stage];
    if (raw < lo) raw = lo;
    if (raw > hi) raw = hi;
    return Math.round(raw * 100) / 100;
  }

  /* ---------------------------------------------------------------- 상환액 */
  function repaymentForSet(setIndex) {
    if (setIndex < 1) setIndex = 1;
    if (setIndex > SETS) setIndex = SETS;
    var raw = REPAY_BASE * Math.pow(REPAY_GROWTH, setIndex - 1);
    return Math.round(raw / 5) * 5;
  }

  function repaymentSchedule() {
    var out = [];
    for (var i = 1; i <= SETS; i++) out.push(repaymentForSet(i));
    return out;
  }

  function totalDebt() {
    var s = 0, list = repaymentSchedule();
    for (var i = 0; i < list.length; i++) s += list[i];
    return s;
  }

  /* 밸런스 튜닝용(시뮬레이터·테스트에서만 사용) */
  function configure(o) {
    o = o || {};
    if (o.repayBase != null) REPAY_BASE = o.repayBase;
    if (o.repayGrowth != null) REPAY_GROWTH = o.repayGrowth;
    return { base: REPAY_BASE, growth: REPAY_GROWTH };
  }

  /* ------------------------------------------------------------------ 게임 */
  function createGame(opts) {
    opts = opts || {};
    var diffKey = DIFFICULTIES[opts.difficulty] ? opts.difficulty : 'normal';
    var seed = (opts.seed == null)
      ? ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0)
      : opts.seed;

    var g = {
      difficulty: diffKey,
      handsCount: DIFFICULTIES[diffKey].hands,
      seed: seed,
      samples: opts.samples || PREFLOP_SAMPLES,
      rng: mulberry32(hashSeed(String(seed))),
      chips: START_CHIPS,
      startChips: START_CHIPS,
      setIndex: 1,
      gameIndex: 1,
      paidTotal: 0,
      stage: 1,
      hands: [],
      community: [],
      revealed: 0,
      remaining: [],
      payout: 0,
      winners: [],
      status: 'playing',      /* playing | setcleared | bankrupt | cleared */
      log: [],
      setLog: []
    };
    deal(g);
    return g;
  }

  function deal(g) {
    var deck = shuffle(newDeck(), g.rng);
    var i = 0, h;
    g.hands = [];
    for (h = 0; h < g.handsCount; h++) {
      g.hands.push({
        cards: [deck[i++], deck[i++]],
        prob: 0,
        odds: [0, 0, 0],
        bets: [0, 0, 0],
        ret: 0,
        score: 0,
        label: '',
        winner: false
      });
    }
    g.community = [deck[i++], deck[i++], deck[i++], deck[i++], deck[i++]];
    g.remaining = deck.slice(i);
    g.revealed = 0;
    g.stage = 1;
    g.payout = 0;
    g.winners = [];
    g.status = 'playing';
    g.bestStake = 0;
    updateStage(g);
  }

  /* 현재 공개 상태로 승률·배당을 다시 계산한다. */
  function updateStage(g) {
    var stage = g.stage;
    var revealed = stage === 1 ? 0 : (stage === 2 ? 3 : 4);
    g.revealed = revealed;

    var comm = g.community.slice(0, revealed);
    var pool = g.remaining.concat(g.community.slice(revealed));
    var handCards = g.hands.map(function (h) { return h.cards; });
    var probs = winProbs(handCards, comm, pool, { rng: g.rng, samples: g.samples || PREFLOP_SAMPLES });

    for (var i = 0; i < g.hands.length; i++) {
      var hand = g.hands[i];
      hand.prob = probs[i];
      var o = probs[i] <= 0.0005 ? 0 : oddsFor(stage, probs[i]);
      /* 한 핸드의 배당은 단계가 넘어가도 절대 올라가지 않는다:
       * 1차 > 2차 > 3차 (같은 핸드 기준). 앞 단계에 건 칩은 앞 단계 배당으로 고정. */
      var prev = stage > 1 ? hand.odds[stage - 2] : 0;
      if (o > 0 && prev > 0 && o >= prev) o = Math.max(1, Math.round((prev - 0.01) * 100) / 100);
      hand.odds[stage - 1] = o;
    }
  }

  function stageOpen(g) { return g.status === 'playing' && g.stage >= 1 && g.stage <= 3; }

  function totalStake(g) {
    var s = 0;
    for (var i = 0; i < g.hands.length; i++) {
      s += g.hands[i].bets[0] + g.hands[i].bets[1] + g.hands[i].bets[2];
    }
    return s;
  }

  function stageStake(g, stage) {
    var s = 0;
    for (var i = 0; i < g.hands.length; i++) s += g.hands[i].bets[stage - 1];
    return s;
  }

  function placeBet(g, index, amount) {
    if (!stageOpen(g)) return 0;
    var hand = g.hands[index];
    if (!hand) return 0;
    if (!(hand.odds[g.stage - 1] > 1)) return 0;   /* 승률 0%·확정(1.00배) 핸드는 베팅 불가 */
    amount = Math.floor(Number(amount) || 0);
    if (amount <= 0) return 0;
    if (amount > g.chips) amount = g.chips;
    if (amount <= 0) return 0;
    g.chips -= amount;
    hand.bets[g.stage - 1] += amount;
    return amount;
  }

  /* 이번 단계에 건 베팅만 되돌린다. */
  function clearStageBets(g) {
    if (!stageOpen(g)) return 0;
    var refund = 0;
    for (var i = 0; i < g.hands.length; i++) {
      refund += g.hands[i].bets[g.stage - 1];
      g.hands[i].bets[g.stage - 1] = 0;
    }
    g.chips += refund;
    return refund;
  }

  function allIn(g, index) {
    if (!stageOpen(g)) return 0;
    return placeBet(g, index, g.chips);
  }

  /* 단계 진행: 1차 → 플랍 → 2차 → 턴 → 3차 → 리버 정산 */
  function advance(g) {
    if (g.status !== 'playing') return null;
    if (g.stage === 1) {
      g.stage = 2;
      updateStage(g);
      return 'flop';
    }
    if (g.stage === 2) {
      g.stage = 3;
      updateStage(g);
      return 'turn';
    }
    if (g.stage === 3) {
      g.revealed = 5;
      showdown(g);
      return 'river';
    }
    return null;
  }

  function showdown(g) {
    var i, h, best = -1;
    var seven = [];

    for (i = 0; i < g.hands.length; i++) {
      h = g.hands[i];
      seven = [h.cards[0], h.cards[1], g.community[0], g.community[1], g.community[2],
        g.community[3], g.community[4]];
      h.score = evaluate(seven);
      h.label = handLabel(h.score);
      if (h.score > best) best = h.score;
    }
    g.winners = [];
    for (i = 0; i < g.hands.length; i++) {
      if (g.hands[i].score === best) g.winners.push(i);
    }
    var share = 1 / g.winners.length;
    var payout = 0;
    for (i = 0; i < g.hands.length; i++) {
      h = g.hands[i];
      var ret = h.bets[0] * h.odds[0] + h.bets[1] * h.odds[1] + h.bets[2] * h.odds[2];
      var isWin = g.winners.indexOf(i) >= 0;
      h.winner = isWin;
      h.ret = isWin ? ret * share : 0;
      payout += h.ret;
    }
    g.payout = Math.round(payout);
    g.chips += g.payout;
    g.stage = 4;
    g.revealed = 5;

    g.log.push({
      set: g.setIndex, game: g.gameIndex,
      stake: totalStake(g), payout: g.payout,
      winnerLabel: g.hands[g.winners[0]] ? g.hands[g.winners[0]].label : ''
    });
  }

  /* 정산 뒤 다음 게임으로. 5게임을 마쳤으면 세트 정산 상태로. */
  function nextGame(g) {
    if (g.status !== 'playing' || g.stage !== 4) return null;
    if (g.gameIndex < GAMES_PER_SET) {
      g.gameIndex += 1;
      deal(g);
      return 'next';
    }
    g.status = 'setcleared';
    return 'setcleared';
  }

  function setNeed(g) { return repaymentForSet(g.setIndex); }

  /* 세트 상환. 칩이 모자라면 파산. */
  function repaySet(g) {
    if (g.status !== 'setcleared') return null;
    var need = setNeed(g);
    if (g.chips < need) {
      g.status = 'bankrupt';
      return { status: 'bankrupt', need: need, chips: g.chips };
    }
    g.chips -= need;
    g.paidTotal += need;
    g.setLog.push({ set: g.setIndex, paid: need, chips: g.chips });
    if (g.setIndex >= SETS) {
      g.status = 'cleared';
      g.finalChips = g.chips;
      return { status: 'cleared', need: need, chips: g.chips, final: g.chips };
    }
    g.setIndex += 1;
    g.gameIndex = 1;
    deal(g);
    return { status: 'paid', need: need, chips: g.chips, set: g.setIndex };
  }

  /* ------------------------------------------------------------------ 상태 */
  function snapshot(g) {
    var hands = g.hands.map(function (h) {
      return {
        cards: h.cards.slice(),
        prob: h.prob,
        odds: h.odds.slice(),
        bets: h.bets.slice(),
        ret: h.ret,
        score: h.score,
        label: h.label,
        winner: h.winner
      };
    });
    return {
      difficulty: g.difficulty,
      handsCount: g.handsCount,
      chips: g.chips,
      setIndex: g.setIndex,
      gameIndex: g.gameIndex,
      gamesPerSet: GAMES_PER_SET,
      sets: SETS,
      need: setNeed(g),
      stage: g.stage,
      revealed: g.revealed,
      community: g.community.slice(),
      hands: hands,
      stake: totalStake(g),
      payout: g.payout,
      winners: g.winners.slice(),
      status: g.status,
      paidTotal: g.paidTotal,
      totalDebt: totalDebt()
    };
  }

  /* ======================================================================
   * UI
   * ==================================================================== */
  var LB_KEY = 'holdemBettor.lb.v1';

  function fmt(n) {
    n = Math.round(Number(n) || 0);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }

  function loadBoard() {
    try {
      var raw = window.localStorage.getItem(LB_KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function saveBoard(list) {
    try { window.localStorage.setItem(LB_KEY, JSON.stringify(list.slice(0, 10))); } catch (e) {}
  }

  function addRecord(chips, difficulty) {
    var list = loadBoard();
    list.push({
      chips: Math.round(chips),
      difficulty: difficulty,
      date: new Date().toISOString().slice(0, 10)
    });
    list.sort(function (a, b) { return b.chips - a.chips; });
    saveBoard(list);
    return list;
  }

  function boot() {
    var app = document.getElementById('holdem-app');
    if (!app) return;

    var hud = document.getElementById('hud');
    var view = document.getElementById('view');
    var bar = document.getElementById('bar');
    var modal = document.getElementById('modal');

    var S = { game: null, difficulty: 'normal', betting: 10 };

    /* ------------------------------------------------------------ 조각들 */
    function cardHtml(c, cls) {
      var t = cardText(c);
      return '<span class="pcard' + (t.red ? ' red' : '') + (cls ? ' ' + cls : '') + '">' +
        '<b>' + t.rank + '</b><i>' + t.suit + '</i></span>';
    }

    function backHtml(cls) {
      return '<span class="pcard back' + (cls ? ' ' + cls : '') + '"></span>';
    }

    function miniCards(cards) {
      return cards.map(function (c) { return cardHtml(c, 'mini'); }).join('');
    }

    /* ------------------------------------------------------------ 시작 화면 */
    function diffCards(sel) {
      return ['easy', 'normal', 'hell'].map(function (k) {
        var d = DIFFICULTIES[k];
        var on = k === sel ? ' on' : '';
        return '<button type="button" class="diff' + on + '" data-diff="' + k + '">' +
          '<b>' + d.label + '</b><span>' + d.note + '</span></button>';
      }).join('');
    }

    function boardRowsHtml() {
      var lb = loadBoard();
      if (!lb.length) return '<p class="lb-empty">아직 기록이 없습니다. 첫 청산을 노려보세요.</p>';
      return '<ol class="lb">' + lb.slice(0, 5).map(function (r, i) {
        var d = DIFFICULTIES[r.difficulty] || DIFFICULTIES.normal;
        return '<li><span class="rank">' + (i + 1) + '</span>' +
          '<span class="who">' + d.label + ' · ' + esc(r.date || '') + '</span>' +
          '<b>' + fmt(r.chips) + '</b></li>';
      }).join('') + '</ol>';
    }

    function renderStart() {
      S.game = null;
      hud.hidden = true;
      bar.hidden = true;
      view.innerHTML = [
        '<section class="start">',
        '<p class="kicker">52-CARD · MULTI-HAND BETTING</p>',
        '<h1 class="title">홀덤 다중 핸드<em>빚 상환 10세트</em></h1>',
        '<p class="lead">한 덱에서 <b>6쌍</b>의 핸드를 나눠 받고, 이길 것 같은 쌍에 베팅합니다. ' +
        '플랍·턴이 열릴수록 배당은 낮아지고, 리버에서 정산. <b>5게임이 1세트</b>, 세트마다 빚을 갚아 <b>10세트</b>를 버티면 청산입니다.</p>',
        '<div class="diffs">' + diffCards(S.difficulty) + '</div>',
        '<button type="button" class="btn primary big" data-act="start">테이블에 앉기</button>',
        '<ul class="rules">',
        '<li><b>1차 · 프리플랍</b> 핸드 2장만 보고 베팅 — 가장 높은 배당</li>',
        '<li><b>2차 · 플랍</b> 커뮤니티 3장 공개 — 배당이 크게 낮아짐</li>',
        '<li><b>3차 · 턴</b> 커뮤니티 4장 공개 — 가장 낮은 배당</li>',
        '<li><b>리버</b> 5장째 공개 후 족보 비교, 적중한 핸드의 베팅만 회수</li>',
        '<li><b>동률</b> 은 이긴 핸드끼리 똑같이 나눕니다(스플릿)</li>',
        '</ul>',
        '<p class="tip"><b>한 수</b> — 승률에 맞춰 칩을 나눠 걸면 어떤 핸드가 이겨도 회수가 비슷해집니다. ' +
        '한두 핸드에 크게 거는 쪽은 오래 못 갑니다.</p>',
        '<div class="lb-wrap"><h2>이 기기 최고 기록</h2>' + boardRowsHtml() + '</div>',
        '<p class="foot">오프라인 솔로 · 기록은 이 브라우저에만 저장됩니다</p>',
        '</section>'
      ].join('');
    }

    /* --------------------------------------------------------------- HUD */
    function hudHtml(s) {
      var st = s.stage <= 3 ? STAGES[s.stage] : { name: '리버 · 정산', hint: '커뮤니티 5장 공개' };
      return [
        '<div class="hud-top">',
        '<span class="brand">HOLDEM<span>DEBT</span></span>',
        '<div class="hud-tools">',
        '<button type="button" class="tool" data-act="help">규칙</button>',
        '<button type="button" class="tool" data-act="quit">나가기</button>',
        '</div>',
        '</div>',
        '<div class="hud-grid">',
        '<div class="stat"><span>세트</span><b>' + s.setIndex + '<i>/' + s.sets + '</i></b></div>',
        '<div class="stat"><span>게임</span><b>' + s.gameIndex + '<i>/' + s.gamesPerSet + '</i></b></div>',
        '<div class="stat"><span>상환 목표</span><b>' + fmt(s.need) + '</b></div>',
        '<div class="stat gold"><span>보유 칩</span><b>' + fmt(s.chips) + '</b></div>',
        '</div>',
        '<div class="hud-stage"><span class="stage-badge">' + (s.stage <= 3 ? STAGES[s.stage].name : '리버 · 정산') + '</span>' +
        '<span class="stage-hint">' + (s.stage <= 3 ? STAGES[s.stage].hint : '커뮤니티 5장 공개') + '</span></div>'
      ].join('');
    }

    /* --------------------------------------------------------- 보드/핸드 */
    function boardHtml(s) {
      var slots = '';
      for (var i = 0; i < 5; i++) {
        if (i < s.revealed) slots += '<span class="slot on">' + cardHtml(s.community[i]) + '</span>';
        else slots += '<span class="slot">' + backHtml() + '</span>';
      }
      var best = 0;
      for (var h = 0; h < s.hands.length; h++) {
        var hh = s.hands[h];
        var v = hh.bets[0] * hh.odds[0] + hh.bets[1] * hh.odds[1] + hh.bets[2] * hh.odds[2];
        if (v > best) best = v;
      }
      return '<section class="board">' +
        '<div class="slots">' + slots + '</div>' +
        '<div class="board-foot">' +
        '<span>이번 판 베팅 <b>' + fmt(s.stake) + '</b></span>' +
        '<span>최대 회수 <b class="gold-t">' + fmt(best) + '</b></span>' +
        '</div>' +
        '</section>';
    }

    function handHtml(s, h, i) {
      var open = s.stage <= 3;
      var cur = Math.min(s.stage, 3);
      var odds = h.odds[cur - 1] || 0;
      var dead = open && odds <= 0;
      var sealed = open && odds > 0 && odds <= 1;
      var locked = h.bets[0] * h.odds[0] + h.bets[1] * h.odds[1] + h.bets[2] * h.odds[2];

      var cls = 'hand';
      if (dead || sealed) cls += ' dead';
      if (s.stage === 4) cls += h.winner ? ' won' : ' lost';
      if (h.bets[0] + h.bets[1] + h.bets[2] > 0) cls += ' staked';

      var betParts = [];
      for (var st = 0; st < 3; st++) {
        if (h.bets[st] > 0) {
          betParts.push('<span class="bp"><i>' + STAGES[st + 1].short + '</i>' + fmt(h.bets[st]) + '</span>');
        }
      }
      var betLine = betParts.length ? betParts.join('') : '<span class="bp none">베팅 없음</span>';

      var sub = '';
      if (s.stage === 4) {
        sub = '<div class="hlabel">' + (h.winner ? '<b class="ok">적중</b> ' : '') + h.label + '</div>' +
          '<div class="hret ' + (h.winner ? 'ok' : '') + '">' + (h.winner ? '+' + fmt(h.ret) : '회수 없음') + '</div>';
      } else {
        sub = '<div class="hprob">승률 <b>' + (h.prob * 100).toFixed(1) + '%</b></div>' +
          '<div class="hret">' + (locked > 0 ? '적중 시 <b>' + fmt(locked) + '</b>' : '적중 시 <b>—</b>') + '</div>';
      }

      var quick = '';
      if (open && !dead && !sealed) {
        quick = '<div class="quick">' +
          '<button type="button" class="q" data-bet="10" data-i="' + i + '">+10</button>' +
          '<button type="button" class="q" data-bet="50" data-i="' + i + '">+50</button>' +
          '<button type="button" class="q" data-bet="100" data-i="' + i + '">+100</button>' +
          '<button type="button" class="q all" data-bet="-1" data-i="' + i + '">올인</button>' +
          '</div>';
      } else if (dead) {
        quick = '<div class="quick"><span class="dead-t">죽은 핸드</span></div>';
      } else if (sealed) {
        quick = '<div class="quick"><span class="dead-t">확정 승리 · 배당 없음</span></div>';
      }

      return '<div class="' + cls + '" data-i="' + i + '" data-tap="' + i + '">' +
        '<div class="hand-top"><span class="hid">H' + (i + 1) + '</span>' +
        '<span class="hodds' + (open ? '' : ' dim') + '">' +
        (open ? (dead ? '탈락' : '×' + odds.toFixed(2)) : h.label) + '</span></div>' +
        '<div class="pcards">' + cardHtml(h.cards[0]) + cardHtml(h.cards[1]) + '</div>' +
        sub +
        '<div class="hbets">' + betLine + '</div>' +
        quick +
        '</div>';
    }

    function handsHtml(s) {
      var out = '';
      for (var i = 0; i < s.hands.length; i++) out += handHtml(s, s.hands[i], i);
      return '<section class="hands">' + out + '</section>';
    }

    /* --------------------------------------------------------------- 바 */
    function barHtml(s) {
      if (s.status === 'bankrupt' || s.status === 'cleared') {
        return '<div class="bar-info"><span>' + (s.status === 'cleared' ? '청산 완료' : '파산') + '</span>' +
          '<span>보유 <b>' + fmt(s.chips) + '</b></span></div>' +
          '<div class="bar-btns"><button type="button" class="btn primary" data-act="restart">다시 시작</button></div>';
      }
      var stageLabel = s.stage === 1 ? '플랍 3장 공개' : (s.stage === 2 ? '턴 공개' : '리버 · 정산');
      var stageStakeVal = 0;
      for (var i = 0; i < s.hands.length; i++) {
        if (s.stage >= 1 && s.stage <= 3) stageStakeVal += s.hands[i].bets[s.stage - 1];
      }
      if (s.stage === 4) {
        return '<div class="bar-info"><span>이 게임 정산 완료</span><span>보유 <b>' + fmt(s.chips) + '</b></span></div>' +
          '<div class="bar-btns"><button type="button" class="btn primary" data-act="next">' +
          (s.gameIndex < s.gamesPerSet ? '다음 게임' : '세트 정산') + '</button></div>';
      }
      if (s.chips <= 0) {
        return '<div class="bar-info"><span class="warn">칩이 없습니다</span><span>베팅할 수 없습니다</span></div>' +
          '<div class="bar-btns"><button type="button" class="btn primary" data-act="skip">세트 정산으로</button></div>';
      }
      return '<div class="bar-info"><span>이번 단계 베팅 <b>' + fmt(stageStakeVal) + '</b> · 판 베팅 <b>' + fmt(s.stake) + '</b></span>' +
        '<span>보유 <b class="gold-t">' + fmt(s.chips) + '</b></span></div>' +
        '<div class="bar-btns">' +
        '<button type="button" class="btn ghost" data-act="clear">초기화</button>' +
        '<button type="button" class="btn primary" data-act="advance">' + stageLabel + ' →</button>' +
        '</div>';
    }

    function renderPlay() {
      var g = S.game;
      if (!g) return renderStart();
      var s = snapshot(g);
      hud.hidden = false;
      bar.hidden = false;
      hud.innerHTML = hudHtml(s);
      view.innerHTML = boardHtml(s) + handsHtml(s);
      bar.innerHTML = barHtml(s);
    }

    /* ------------------------------------------------------------- 모달 */
    function openModal(html, cls) {
      modal.hidden = false;
      modal.className = 'modal-root' + (cls ? ' ' + cls : '');
      modal.innerHTML = '<div class="sheet">' + html + '</div>';
    }

    function closeModal() {
      modal.hidden = true;
      modal.innerHTML = '';
    }

    function showResult() {
      var g = S.game;
      var s = snapshot(g);
      var winners = s.winners.map(function (i) { return s.hands[i]; });
      var rows = s.hands.map(function (h, i) {
        return '<div class="rrow' + (h.winner ? ' win' : '') + '">' +
          '<span class="rcards">' + miniCards(h.cards) + '</span>' +
          '<span class="rlabel">' + h.label + '</span>' +
          '<span class="rret">' + (h.ret > 0 ? '+' + fmt(h.ret) : '—') + '</span></div>';
      }).join('');
      var head = winners[0]
        ? '<p class="m-kicker">리버 정산</p><h2 class="m-title">' +
          (winners.length > 1 ? '스플릿 · ' : '') + winners[0].label + '</h2>' +
          '<div class="m-cards">' + miniCards(winners[0].cards.concat(g.community)) + '</div>'
        : '<h2 class="m-title">정산</h2>';
      var profit = s.payout - s.stake;
      openModal(head +
        '<div class="m-money">' +
        '<div><span>베팅</span><b>' + fmt(s.stake) + '</b></div>' +
        '<div><span>회수</span><b class="gold-t">' + fmt(s.payout) + '</b></div>' +
        '<div><span>손익</span><b class="' + (profit >= 0 ? 'ok' : 'bad') + '">' +
        (profit >= 0 ? '+' : '') + fmt(profit) + '</b></div>' +
        '</div>' +
        '<div class="rrows">' + rows + '</div>' +
        '<button type="button" class="btn primary big" data-act="next">' +
        (s.gameIndex < s.gamesPerSet ? '다음 게임 (' + (s.gameIndex + 1) + '/' + s.gamesPerSet + ')' : '세트 정산') +
        '</button>');
    }

    function showSettle() {
      var g = S.game;
      var need = setNeed(g);
      var enough = g.chips >= need;
      var body = '<p class="m-kicker">' + g.setIndex + '세트 종료</p>' +
        '<h2 class="m-title">' + (enough ? '빚 상환' : '상환 실패') + '</h2>' +
        '<div class="m-money">' +
        '<div><span>상환액</span><b>' + fmt(need) + '</b></div>' +
        '<div><span>보유</span><b class="' + (enough ? 'gold-t' : 'bad') + '">' + fmt(g.chips) + '</b></div>' +
        '<div><span>남는 칩</span><b>' + (enough ? fmt(g.chips - need) : '—') + '</b></div>' +
        '</div>';
      if (enough) {
        body += '<p class="m-note">상환하면 초과분은 다음 세트로 넘어갑니다. ' +
          (g.setIndex < SETS ? '다음은 ' + fmt(repaymentForSet(g.setIndex + 1)) + '칩.' : '마지막 세트입니다.') + '</p>' +
          '<button type="button" class="btn primary big" data-act="repay">' + fmt(need) + ' 상환하고 ' +
          (g.setIndex < SETS ? (g.setIndex + 1) + '세트 시작' : '청산') + '</button>';
      } else {
        body += '<p class="m-note">' + fmt(need - g.chips) + '칩이 모자랍니다. 빚을 갚지 못하면 게임은 끝납니다.</p>' +
          '<button type="button" class="btn danger big" data-act="bankrupt">파산 확인</button>';
      }
      openModal(body);
    }

    function showVictory() {
      var g = S.game;
      addRecord(g.chips, g.difficulty);
      openModal('<p class="m-kicker">10세트 완주 · 빚 청산</p>' +
        '<h2 class="m-title">청산 완료</h2>' +
        '<div class="m-money">' +
        '<div><span>최종 보유</span><b class="gold-t">' + fmt(g.chips) + '</b></div>' +
        '<div><span>갚은 빚</span><b>' + fmt(g.paidTotal) + '</b></div>' +
        '<div><span>난이도</span><b>' + DIFFICULTIES[g.difficulty].label + '</b></div>' +
        '</div>' +
        '<p class="m-note">기록이 이 기기에 저장되었습니다.</p>' +
        '<button type="button" class="btn primary big" data-act="restart">다시 시작</button>');
    }

    function showBankrupt() {
      var g = S.game;
      openModal('<p class="m-kicker">' + g.setIndex + '세트</p>' +
        '<h2 class="m-title bad">파산</h2>' +
        '<div class="m-money">' +
        '<div><span>보유</span><b class="bad">' + fmt(g.chips) + '</b></div>' +
        '<div><span>필요</span><b>' + fmt(setNeed(g)) + '</b></div>' +
        '<div><span>갚은 빚</span><b>' + fmt(g.paidTotal) + '</b></div>' +
        '</div>' +
        '<p class="m-note">여기서 빚이 끝납니다. 다시 앉을 수는 있습니다.</p>' +
        '<button type="button" class="btn primary big" data-act="restart">다시 시작</button>');
    }

    function showHelp() {
      openModal('<p class="m-kicker">게임 방법</p><h2 class="m-title">홀덤 다중 핸드</h2>' +
        '<ol class="m-list">' +
        '<li>한 덱을 섞어 <b>6쌍</b>(쉬움 5 · 지옥 7)의 핸드를 나눠 받습니다. 커뮤니티 5장은 뒤집힌 채 대기합니다.</li>' +
        '<li><b>1차 베팅</b> — 핸드 2장만 보고 이길 쌍에 겁니다. 배당이 가장 높습니다.</li>' +
        '<li><b>플랍</b> 3장이 열리면 <b>2차 베팅</b>. 이미 건 칩은 1차 때 배당으로 고정됩니다.</li>' +
        '<li><b>턴</b> 4장째가 열리면 <b>3차 베팅</b>. 배당은 가장 낮습니다.</li>' +
        '<li><b>리버</b> 정산 — 가장 센 핸드가 이기고, 동률이면 나눠 갖습니다.</li>' +
        '<li>회수 = Σ(단계별 베팅 × 그 단계에 고정된 배당).</li>' +
        '<li><b>5게임 = 1세트</b>. 세트가 끝날 때 상환액을 내고, 모자라면 파산. 10세트를 넘기면 청산.</li>' +
        '</ol>' +
        '<button type="button" class="btn ghost big" data-act="close">닫기</button>');
    }

    /* ------------------------------------------------------------ 동작 */
    function doBet(i, amount) {
      var g = S.game;
      if (!g || g.status !== 'playing') return;
      if (amount === -1) allIn(g, i);
      else placeBet(g, i, amount);
      renderPlay();
    }

    function doAdvance() {
      var g = S.game;
      if (!g || g.status !== 'playing' || g.stage > 3) return;
      var step = advance(g);
      renderPlay();
      if (step === 'river') showResult();
    }

    function doNext() {
      var g = S.game;
      if (!g) return;
      closeModal();
      var r = nextGame(g);
      if (r === 'setcleared') { renderPlay(); showSettle(); return; }
      renderPlay();
    }

    function doRepay() {
      var g = S.game;
      var res = repaySet(g);
      if (!res) return;
      if (res.status === 'bankrupt') { renderPlay(); showBankrupt(); return; }
      if (res.status === 'cleared') { renderPlay(); showVictory(); return; }
      closeModal();
      renderPlay();
    }

    function doSkip() {
      var g = S.game;
      if (!g || g.status !== 'playing') return;
      while (g.stage < 4) advance(g);
      g.gameIndex = GAMES_PER_SET;
      g.status = 'setcleared';
      renderPlay();
      showSettle();
    }

    function askQuit() {
      openModal('<p class="m-kicker">확인</p><h2 class="m-title">테이블에서 나갈까요?</h2>' +
        '<p class="m-note">이번 판은 기록되지 않습니다.</p>' +
        '<div class="m-row">' +
        '<button type="button" class="btn ghost" data-act="close">계속하기</button>' +
        '<button type="button" class="btn danger" data-act="quit-yes">나가기</button>' +
        '</div>');
    }

    /* ------------------------------------------------------------ 이벤트 */
    view.addEventListener('click', function (e) {
      var bet = e.target.closest('[data-bet]');
      if (bet) { doBet(Number(bet.getAttribute('data-i')), Number(bet.getAttribute('data-bet'))); return; }
      var hand = e.target.closest('.hand[data-i]');
      if (hand) { doBet(Number(hand.getAttribute('data-i')), 10); return; }
      var act = e.target.closest('[data-act]');
      if (act) {
        var a = act.getAttribute('data-act');
        if (a === 'start') {
          S.game = createGame({ difficulty: S.difficulty });
          renderPlay();
          return;
        }
        if (a === 'diff') S.difficulty = act.getAttribute('data-diff');
        if (a === 'restart') { closeModal(); renderStart(); }      }
      var diff = e.target.closest('[data-diff]');
      if (diff) { S.difficulty = diff.getAttribute('data-diff'); renderStart(); }
    });

    hud.addEventListener('click', function (e) {
      var act = e.target.closest('[data-act]');
      if (!act) return;
      var a = act.getAttribute('data-act');
      if (a === 'help') showHelp();
      if (a === 'quit') askQuit();
    });

    bar.addEventListener('click', function (e) {
      var act = e.target.closest('[data-act]');
      if (!act) return;
      var a = act.getAttribute('data-act');
      if (a === 'advance') doAdvance();
      if (a === 'clear') { clearStageBets(S.game); renderPlay(); }
      if (a === 'next') doNext();
      if (a === 'skip') doSkip();
      if (a === 'restart') renderStart();
    });

    modal.addEventListener('click', function (e) {
      var act = e.target.closest('[data-act]');
      if (!act) return;
      var a = act.getAttribute('data-act');
      if (a === 'next') doNext();
      else if (a === 'repay') doRepay();
      else if (a === 'bankrupt') { closeModal(); renderPlay(); showBankrupt(); }
      else if (a === 'restart') { closeModal(); renderStart(); }
      else if (a === 'close') closeModal();
      else if (a === 'quit-yes') { closeModal(); renderStart(); }
    });

    renderStart();
  }

  var api = {
    SETS: SETS,
    GAMES_PER_SET: GAMES_PER_SET,
    START_CHIPS: START_CHIPS,
    DIFFICULTIES: DIFFICULTIES,
    STAGES: STAGES,
    ODDS_RETURN: ODDS_RETURN,
    ODDS_FLOOR: ODDS_FLOOR,
    ODDS_CAP: ODDS_CAP,
    PREFLOP_SAMPLES: PREFLOP_SAMPLES,

    mulberry32: mulberry32,
    hashSeed: hashSeed,
    newDeck: newDeck,
    shuffle: shuffle,
    cardText: cardText,
    cardCode: cardCode,
    cardRank: cardRank,
    cardSuit: cardSuit,

    evaluate: evaluate,
    catOf: catOf,
    handLabel: handLabel,
    CAT_NAMES: CAT_NAMES,
    winProbs: winProbs,
    nCk: nCk,

    oddsFor: oddsFor,
    repaymentForSet: repaymentForSet,
    repaymentSchedule: repaymentSchedule,
    totalDebt: totalDebt,
    configure: configure,

    createGame: createGame,
    deal: deal,
    placeBet: placeBet,
    allIn: allIn,
    clearStageBets: clearStageBets,
    advance: advance,
    refresh: updateStage,
    nextGame: nextGame,
    repaySet: repaySet,
    stageNeed: setNeed,
    totalStake: totalStake,
    stageStake: stageStake,
    snapshot: snapshot,

    boot: boot
  };

  return api;
});
