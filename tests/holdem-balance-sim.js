/* 홀덤 다중 핸드 베팅 — 밸런스 시뮬레이터 (v20: 난이도 × 단계 고정 배율 + 난이도별 빚)
 * 실행: node tests/holdem-balance-sim.js [easy|normal4|normal|hell|all] [실행수]
 *
 * v20 규칙
 *  - 배율: FIXED_ODDS[difficulty][stage] — 같은 단계의 모든 살아 있는 핸드에 같은 고정 배율.
 *    단계별 평균 EV(생존 핸드 평균 승률 × 배율)가 0.95~0.98이 되도록 정했다(measureAverageEv로 실측).
 *  - 빚: 난이도별 REPAY_BASE(135/800/2000/3800) × 1.20^(세트-1). 10세트 총액 3,505 / 20,765 /
 *    51,910 / 98,635칩으로 각 난이도의 '시작 칩 × 1차 배율'(1회 올인 승리 최대 칩 1,950 / 3,900 /
 *    5,750 / 8,550칩)을 넘으므로, 첫 판 1차 올인 1승 후 10세트 무베팅 존버(전략 D)는 수학적으로 0%다.
 *  - 한 판 베팅 핸드 상한 maxBetHands(n) = floor(n/2) (쉬움 1 · 보통 2 · 어려움 3 · 매우 어려움 4),
 *    플랍·턴 승률 0 탈락, 1핸드 생존 시 '승리 확정' 즉시 리버 정산 규칙은 엔진 그대로 쓴다.
 *
 * 검증 전략
 *  A. 무작위 / 약한 패 베팅 — 완주율이 아주 낮아야 한다(0~15%).
 *  B. 1차·2차 패스 후 3차에만 몰빵 — 필승법이 아니어야 한다.
 *  C. 실력/빈틈 찾기 — 1차는 강한 출발 핸드(Chen 점수) 선별, 2·3차는 실제 승률 × 고정 배율 > 1.0인
 *     +EV 빈틈에 적정 비율(10%)로 진입. 난이도 순(쉬움 > 보통 > 어려움 > 매우 어려움)으로 합리적인 완주율.
 *  D. 첫 판 1차 올인 → 이기면 10세트 끝까지 무베팅 존버 — 수학적으로 10세트 클리어 불가(0%).
 *  보조: B-켈리(3차에만 켈리 비율), C+켈리(2·3차를 켈리 비율로 — 이론 상한).
 */
'use strict';

var path = require('path');
var E = require(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'script.js'));

var START = E.START_CHIPS;

/* ------------------------------------------------------------------ 유틸 */
function aliveIdx(g) {
  var out = [];
  var cur = g.stage;
  for (var i = 0; i < g.hands.length; i++) {
    if ((g.hands[i].odds[cur - 1] || 0) > 1) out.push(i);
  }
  return out;
}

/* Chen 점수 — 프리플랍 강한 출발 핸드 선별용(사람이 카드만 보고 하는 판단의 근사) */
var RANK_VAL = { 2: 1, 3: 1.5, 4: 2, 5: 2.5, 6: 3, 7: 3.5, 8: 4, 9: 4.5, 10: 5, 11: 6, 12: 7, 13: 8, 14: 10 };
function chen(cards) {
  var r1 = E.cardRank(cards[0]), r2 = E.cardRank(cards[1]);
  var s1 = E.cardSuit(cards[0]), s2 = E.cardSuit(cards[1]);
  if (r1 === r2) return Math.max(RANK_VAL[r1] * 2, 5);
  var hi = Math.max(r1, r2), lo = Math.min(r1, r2);
  var score = RANK_VAL[hi];
  if (s1 === s2) score += 2;
  var gap = hi - lo - 1;
  if (gap === 1) score -= 1;
  else if (gap === 2) score -= 2;
  else if (gap === 3) score -= 4;
  else if (gap >= 4) score -= 5;
  if (gap <= 1 && RANK_VAL[hi] < 7) score += 1; /* Q 미만 커넥터 */
  return Math.round(score * 2) / 2;
}
function chenRanked(g) {
  var idx = [];
  for (var i = 0; i < g.hands.length; i++) idx.push(i);
  idx.sort(function (a, b) { return chen(g.hands[b].cards) - chen(g.hands[a].cards); });
  return idx;
}

/* 프리플랍 오라클 승률(전략 D의 최선 픽 확인용 — 게임 화면에는 쓰지 않는다) */
var p1cache = new Map();
var P1_SAMPLES = 1200;
function preflopProbs(g) {
  var key = g.hands.map(function (h) { return h.cards[0] + ',' + h.cards[1]; }).join('|') + '#' + g.community.join(',');
  if (p1cache.has(key)) return p1cache.get(key);
  var pool = g.remaining.concat(g.community);
  var handCards = g.hands.map(function (h) { return h.cards; });
  var p = E.winProbs(handCards, [], pool, { rng: E.mulberry32(E.hashSeed(key)), samples: P1_SAMPLES });
  p1cache.set(key, p);
  return p;
}

/* ----------------------------------------------------------- 베팅 도우미 */
function kellyBet(g, cfg) {
  var cur = g.stage;
  var alive = aliveIdx(g);
  if (!alive.length) return 0;
  var odds = E.stageOdds(g.difficulty, cur);
  var cand = alive.map(function (i) {
    return { i: i, ev: g.hands[i].prob * odds, o: odds };
  }).filter(function (x) { return x.ev >= (cfg.evMin || 1.0); })
    .sort(function (a, b) { return b.ev - a.ev; })
    .slice(0, cfg.k || 1);
  var total = 0;
  for (var t = 0; t < cand.length; t++) {
    var x = cand[t];
    var kelly = (x.ev - 1) / (x.o - 1);
    if (!(kelly > 0)) continue;
    var f = Math.min(cfg.maxFrac || 1, kelly * (cfg.kellyMult || 1));
    if (cfg.stageCap != null && f > cfg.stageCap) f = cfg.stageCap;
    var amt = Math.floor(g.chips * f);
    if (amt < 1) continue;
    total += E.placeBet(g, x.i, amt);
  }
  return total;
}

/* ------------------------------------------------------------- 전략 정의 */
function makeStrategy(name) {
  if (name === 'A_random_allin') {
    return { label: 'A 무작위 올인', play: function (g, rng) {
      var alive = aliveIdx(g);
      if (!alive.length) return;
      E.allIn(g, alive[Math.floor(rng() * alive.length)]);
    } };
  }
  if (name === 'A_random_50') {
    return { label: 'A 무작위 50%', play: function (g, rng) {
      var alive = aliveIdx(g);
      if (!alive.length) return;
      E.placeRatioBet(g, alive[Math.floor(rng() * alive.length)], 50);
    } };
  }
  if (name === 'A_weak_allin') {
    return { label: 'A 약한 패 올인', play: function (g) {
      var alive = aliveIdx(g);
      if (!alive.length) return;
      var pick = alive[0];
      if (g.stage === 1) {
        for (var i = 1; i < alive.length; i++) if (chen(g.hands[alive[i]].cards) < chen(g.hands[pick].cards)) pick = alive[i];
      } else {
        for (var j = 1; j < alive.length; j++) if (g.hands[alive[j]].prob < g.hands[pick].prob) pick = alive[j];
      }
      E.allIn(g, pick);
    } };
  }
  if (name === 'B_turn_allin') {
    return { label: 'B 3차만 몰빵', play: function (g) {
      if (g.stage !== 3) return;
      var alive = aliveIdx(g);
      if (!alive.length) return;
      var best = alive[0];
      for (var i = 1; i < alive.length; i++) if (g.hands[alive[i]].prob > g.hands[best].prob) best = alive[i];
      E.allIn(g, best);
    } };
  }
  if (name === 'B_turn_kelly') {
    return { label: 'B- 3차만 켈리(보조)', play: function (g) {
      if (g.stage !== 3) return;
      kellyBet(g, { evMin: 1.0, k: 1, kellyMult: 0.6, maxFrac: 0.5 });
    } };
  }
  if (name === 'C_skill') {
    /* 1차: Chen 상위 강한 패(≥4.5)에 +10%. 2·3차: 생존 핸드 중 최고 EV(승률×고정배율)가 1.0 이상이면 +10% */
    return { label: 'C 실력/빈틈(Chen + EV빈틈 10%)', play: function (g) {
      var cur = g.stage;
      if (cur === 1) {
        var ord = chenRanked(g);
        if (chen(g.hands[ord[0]].cards) >= 4.5) E.placeRatioBet(g, ord[0], 10);
        return;
      }
      var alive = aliveIdx(g);
      if (!alive.length) return;
      var odds = E.stageOdds(g.difficulty, cur);
      var best = -1, bestEv = 0;
      for (var a = 0; a < alive.length; a++) {
        var i = alive[a];
        var ev = g.hands[i].prob * odds;
        if (ev >= 1.0 && ev > bestEv) { bestEv = ev; best = i; }
      }
      if (best >= 0) E.placeRatioBet(g, best, 10);
    } };
  }
  if (name === 'C_kelly') {
    /* 1차: Chen 상위 강한 패에 +10%. 2·3차: 최고 EV +EV 핸드에 켈리 비율(이론 상한) */
    return { label: 'C+ 켈리(2·3차 오라클 상한)', play: function (g) {
      if (g.stage === 1) {
        var ord = chenRanked(g);
        if (chen(g.hands[ord[0]].cards) >= 4.5) E.placeRatioBet(g, ord[0], 10);
        return;
      }
      kellyBet(g, { evMin: 1.0, k: 1, kellyMult: 0.6, maxFrac: 0.5 });
    } };
  }
  if (name === 'D_first_allin_oracle') {
    /* 첫 판 1차 올인(프리플랍 승률 최고 핸드) → 이기면 10세트 끝까지 무베팅 존버 */
    return { label: 'D 첫판 올인 1승 존버(오라클 픽)', play: function (g, rng, ctx) {
      if (ctx.gameIdx !== 0 || g.stage !== 1) return;
      var p = preflopProbs(g);
      var best = 0;
      for (var i = 1; i < p.length; i++) if (p[i] > p[best]) best = i;
      E.allIn(g, best);
    } };
  }
  if (name === 'D_first_allin_chen') {
    return { label: 'D 첫판 올인 1승 존버(Chen 픽)', play: function (g, rng, ctx) {
      if (ctx.gameIdx !== 0 || g.stage !== 1) return;
      E.allIn(g, chenRanked(g)[0]);
    } };
  }
  throw new Error('unknown strategy: ' + name);
}

/* ------------------------------------------------------------ 한 실행 */
function runOne(strat, seed, difficulty) {
  var rng = E.mulberry32(E.hashSeed('sim' + seed));
  var g = E.createGame({ difficulty: difficulty, seed: seed });
  var games = 0, guard = 0;
  var ctx = { gameIdx: 0 };
  while (guard++ < 900) {
    if (g.status === 'bankrupt') return { status: 'bankrupt', reason: g.bankruptReason, chips: g.chips, set: g.setIndex, games: games };
    if (g.status === 'cleared') return { status: 'cleared', chips: g.chips, set: 10, games: games };
    if (g.status === 'setcleared') {
      E.repaySet(g);
      continue;
    }
    if (g.stage === 4) {
      var r = E.nextGame(g);
      games++;
      if (r === 'next') ctx.gameIdx++;
      continue;
    }
    if (g.decidedEarly) { E.advance(g); continue; }
    if (g.stage >= 1 && g.stage <= 3) strat.play(g, rng, ctx);
    E.advance(g);
  }
  return { status: 'timeout', chips: g.chips, set: g.setIndex, games: games };
}

function run(strat, opts) {
  opts = opts || {};
  var n = opts.runs || 200;
  var res = { cleared: 0, bankrupt: 0, other: 0, finalChips: [], reachedSum: 0, reason: { broke: 0, repay: 0 } };
  for (var i = 0; i < n; i++) {
    var r = runOne(strat, i + 1, opts.difficulty);
    res.reachedSum += r.set;
    if (r.status === 'cleared') { res.cleared++; res.finalChips.push(r.chips); }
    else if (r.status === 'bankrupt') { res.bankrupt++; res.reason[r.reason] = (res.reason[r.reason] || 0) + 1; }
    else res.other++;
  }
  res.runs = n;
  res.avgSet = res.reachedSum / n;
  res.avgFinal = res.finalChips.length ? res.finalChips.reduce(function (a, b) { return a + b; }, 0) / res.finalChips.length : 0;
  return res;
}

/* ------------------------------------------- 평균 EV 실측 (생존 핸드 기준) */
function measureAverageEv(difficulty, deals) {
  deals = deals || 6000;
  var N = E.DIFFICULTIES[difficulty].hands;
  var st = [
    { pSum: 0, n: 0, deals: 0 },
    { pSum: 0, n: 0, deals: 0 },
    { pSum: 0, n: 0, deals: 0 }
  ];
  /* 1차: 모든 핸드 생존, 승률 합 = 1 → 핸드당 평균 승률 = 1/N (수식) */
  st[0].pSum = 1; st[0].n = N; st[0].deals = 1;
  for (var k = 0; k < deals; k++) {
    var g = E.createGame({ difficulty: difficulty, seed: 'ev-' + difficulty + '-' + k });
    E.advance(g); /* 플랍: updateStage가 전수 조사로 정확한 prob를 채운다 */
    for (var i2 = 0; i2 < N; i2++) if (g.hands[i2].prob > 0) { st[1].pSum += g.hands[i2].prob; st[1].n++; }
    st[1].deals++;
    E.advance(g); /* 턴 */
    for (var i3 = 0; i3 < N; i3++) if (g.hands[i3].prob > 0) { st[2].pSum += g.hands[i3].prob; st[2].n++; }
    st[2].deals++;
  }
  var out = [];
  for (var s = 1; s <= 3; s++) {
    var meanP = st[s - 1].pSum / st[s - 1].n;
    var odds = E.stageOdds(difficulty, s);
    out.push({
      stage: s, odds: odds,
      meanProb: s === 1 ? 1 / N : meanP,
      aliveAvg: s === 1 ? N : st[s - 1].n / Math.max(1, st[s - 1].deals - (s === 1 ? 1 : 0)),
      ev: odds * meanP
    });
  }
  return out;
}

var STRATEGY_NAMES = [
  'A_random_allin', 'A_random_50', 'A_weak_allin',
  'B_turn_allin', 'B_turn_kelly',
  'C_skill', 'C_kelly',
  'D_first_allin_oracle', 'D_first_allin_chen'
];

module.exports = {
  run: run, runOne: runOne, makeStrategy: makeStrategy,
  measureAverageEv: measureAverageEv, STRATEGY_NAMES: STRATEGY_NAMES, chen: chen
};

if (require.main === module) {
  var arg = process.argv[2] || 'all';
  var modes = arg === 'all' ? ['easy', 'normal4', 'normal', 'hell'] : [arg];
  var runs = process.argv[3] ? Number(process.argv[3]) : 200;

  console.log('홀덤 다중 핸드 베팅 v20 — 밸런스 시뮬레이션');
  console.log('시작 칩 ' + START + ' · 5게임 = 1세트 · 10세트 상환 · 한 판 베팅 핸드 상한 floor(N/2)');
  console.log('고정 배율(난이도별 1차/2차/3차): ' + E.DIFFICULTY_KEYS.map(function (k) {
    var o = E.FIXED_ODDS[k]; return k + ' ' + o[1].toFixed(2) + '/' + o[2].toFixed(2) + '/' + o[3].toFixed(2);
  }).join(' · '));

  modes.forEach(function (mode) {
    var d = E.DIFFICULTIES[mode];
    var sched = E.repaymentSchedule(mode);
    var total = E.totalDebt(mode);
    var oneWin = START * E.stageOdds(mode, 1);
    console.log('\n=== ' + mode + ' ' + d.label + '(' + d.hands + '쌍) ===');
    console.log('빚 상환표: ' + sched.join(' → ') + '  (총 ' + total + '칩)');
    console.log('시작 칩 × 1차 배율 = 1회 올인 승리 최대 칩 ' + oneWin + '칩 → 총 빚의 ' + (total / oneWin).toFixed(2) + '배 (D 0% 조건: 총 빚 > 1회 올인 승리 → ' + (total > oneWin) + ')');

    var evs = measureAverageEv(mode, 6000);
    console.log('평균 EV 실측(생존 핸드 평균 승률 × 고정 배율, 6,000판 전수조사):');
    evs.forEach(function (e) {
      console.log('  ' + e.stage + '차: 배율 ×' + e.odds.toFixed(2) + ' · 평균 승률 ' + (e.meanProb * 100).toFixed(2) + '% · 생존 핸드 평균 ' + e.aliveAvg.toFixed(3) + '개 → 평균 EV ' + e.ev.toFixed(4));
    });

    STRATEGY_NAMES.forEach(function (name) {
      var strat = makeStrategy(name);
      var t = Date.now();
      var r = run(strat, { runs: runs, difficulty: mode });
      console.log('[' + strat.label + '] 완주 ' + r.cleared + '/' + r.runs + ' (' + Math.round(r.cleared / r.runs * 100) + '%)' +
        ' · 파산 ' + r.bankrupt + ' (' + Math.round(r.bankrupt / r.runs * 100) + '%)' +
        ' · 평균 도달 세트 ' + r.avgSet.toFixed(1) +
        ' · 완주 평균 최종 칩 ' + Math.round(r.avgFinal) +
        ' · ' + (Date.now() - t) + 'ms');
    });
  });
}
