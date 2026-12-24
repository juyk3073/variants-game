/* 1인용 홀덤 — 밸런스 시뮬레이터 (v28: 세트당 빚 +30% · 전체 배율 ×0.95 · 5세트 · 총 빚 v25 고정 = 600×N² · v22 옵션 A/B 유지)
 * 실행: node tests/holdem-balance-sim.js [easy|normal4|normal|hell|all] [실행수]
 *
 * v28/v27/v22 규칙
 *  - 배율: stageOdds(stage, K) = floor(K × STAGE_FACTOR_BP[stage] / 100) / 100
 *    K = 그 단계에서 살아 있는(승률 > 0) 핸드 수(1차 미진입 핸드도 K에 포함),
 *    STAGE_FACTOR = [0, 0.95, 0.779, 0.646] (= 기본 [1.00, 0.82, 0.68] × 0.95), BP = [0, 9500, 7790, 6460].
 *    1차는 K = N(전 핸드 생존) × 0.95 → 쉬움 ×1.90 · 보통 ×3.80 · 어려움 ×5.70 · 매우 어려움 ×8.55 (평균 EV 0.95).
 *    2·3차는 탈락 핸드를 뺀 K개 기준 (예: K=4 → ×3.11 / ×2.58, K=3 → ×2.33 / ×1.93, K=6 → ×4.67 / ×3.87).
 *  - 옵션 A: 2·3차(플랍·턴) 추가 베팅은 1차(프리플랍)에 베팅해 진입한 핸드(bets[0] > 0)에만 허용.
 *    1차에 베팅하지 않은 핸드는 살아 있어도 엔진이 베팅을 0으로 거절한다(구조적 차단).
 *    1차에 베팅한 핸드가 없거나 모두 탈락하면 2·3차에는 베팅 자체가 불가능하다.
 *  - 한 판 베팅 핸드 상한 maxBetHands(n) = floor(n/2) (쉬움 1 · 보통 2 · 어려움 3 · 매우 어려움 4) 유지 —
 *    1차 계수가 1.00이어도 50% 한도 때문에 전 핸드 분산(무위험 양방) 불가.
 *  - K = 1(승리 확정)이면 배율 없음(null) + 자동 리버 정산 — 엔진 그대로.
 *  - 빚(v25 공식, v27 유지): 총 빚 = round(빚 기준액 × max(0.60 × N, 1.2)) = 600 × N² — 빚 기준액(maxOneWin)은
 *    ×0.95 조정 전 1차 배율 N 기준(시작 칩 1,000 × N: 쉬움 2,000 · 보통 4,000 · 어려움 6,000 · 매우 어려움 9,000칩)
 *    = 2,400 / 9,600 / 21,600 / 48,600칩. 1~5세트를 세트마다 +30%(REPAY_GROWTH = 1.30, v28)씩 등비 배분하고
 *    5세트에 잔차를 더해 합계 = 총 빚. (엔진 repaymentSchedule·targetTotalDebt 그대로 사용)
 *
 * 검증 전략
 *  A. 무작위 / 약한 패 베팅 — 완주율이 아주 낮아야 한다.
 *  B. 1차 패스 후 3차에만 몰빵 / 3차에만 켈리(B-) / 2·3차 생존 1/K 균등(양방 시도) — 전부 0% (옵션 A로 구조적 차단).
 *  C. 실력/빈틈 — 1차는 Chen 상위 강한 출발 핸드(≥4.5)를 최대 베팅 핸드 상한까지 +10%로 진입,
 *     2·3차는 1차에 진입한 생존 핸드 중 실제 승률 × 공통 배율 ≥ 1.0인 최고 EV 핸드에 +10% 추가 베팅.
 *  C+. 1차 Chen 상위 패 진입 + 2·3차 진입 핸드 켈리 비율(0.6×, 최대 50%) — 이론 상한.
 *  D. 첫 판 1차 올인 → 이기면 5세트 끝까지 무베팅 존버 — 총 빚 > 1승 최대금액이라 수학적으로 불가(0%).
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

/* v22 옵션 A: 1차에 베팅해 진입한 핸드 중 지금 살아 있는(배율 > 1) 핸드 */
function enteredAliveIdx(g) {
  var out = [];
  var cur = g.stage;
  for (var i = 0; i < g.hands.length; i++) {
    if (g.hands[i].bets[0] > 0 && (g.hands[i].odds[cur - 1] || 0) > 1) out.push(i);
  }
  return out;
}

/* 베팅 시도 기록 — 엔진이 0을 돌려주면 '차단'으로 센다(옵션 A 구조적 차단 증빙). */
function betAttempt(g, i, amount, ctx) {
  ctx.stats.attempts++;
  var paid = E.placeBet(g, i, amount);
  if (paid <= 0) { ctx.stats.blocked++; if (g.stage >= 2) ctx.stats.blocked23++; }
  return paid;
}
function ratioAttempt(g, i, pct, ctx) {
  ctx.stats.attempts++;
  var paid = E.placeRatioBet(g, i, pct);
  if (paid <= 0) { ctx.stats.blocked++; if (g.stage >= 2) ctx.stats.blocked23++; }
  return paid;
}
function allInAttempt(g, i, ctx) {
  ctx.stats.attempts++;
  var paid = E.allIn(g, i);
  if (paid <= 0) { ctx.stats.blocked++; if (g.stage >= 2) ctx.stats.blocked23++; }
  return paid;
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

/* v22 C/C+ 1차 진입: Chen 점수 상위 '강한 출발 핸드'(≥4.5)를 최대 베팅 핸드 상한(maxBetHands)까지
 * 골라 각각 +10% 비율로 진입한다. */
function chenEntry(g, ctx) {
  var ord = chenRanked(g);
  var maxH = E.maxBetHands(g.hands.length);
  var used = 0;
  for (var k = 0; k < ord.length && used < maxH; k++) {
    var i = ord[k];
    if (chen(g.hands[i].cards) < 4.5) break;
    if (ratioAttempt(g, i, 10, ctx) > 0) used++;
  }
  return used;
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
/* cfg.enteredOnly=true면 2·3차에서 1차 진입 생존 핸드만 후보로 본다(C+).
 * false면 살아 있는 전체 핸드를 후보로 보고 베팅을 시도한다 — 엔진이 옵션 A로 거절(B-). */
function kellyBet(g, cfg, ctx) {
  var cur = g.stage;
  var alive = cur >= 2 && cfg.enteredOnly ? enteredAliveIdx(g) : aliveIdx(g);
  if (!alive.length) return 0;
  /* v22: 배율의 K는 1차 미진입 핸드까지 포함한 '살아 있는 전체 핸드 수' */
  var odds = E.stageOdds(cur, aliveIdx(g).length);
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
    total += betAttempt(g, x.i, amt, ctx);
  }
  return total;
}

/* ------------------------------------------------------------- 전략 정의 */
function makeStrategy(name) {
  if (name === 'A_random_allin') {
    return { label: 'A 무작위 올인', play: function (g, rng, ctx) {
      var alive = aliveIdx(g);
      if (!alive.length) return;
      allInAttempt(g, alive[Math.floor(rng() * alive.length)], ctx);
    } };
  }
  if (name === 'A_random_50') {
    return { label: 'A 무작위 50%', play: function (g, rng, ctx) {
      var alive = aliveIdx(g);
      if (!alive.length) return;
      ratioAttempt(g, alive[Math.floor(rng() * alive.length)], 50, ctx);
    } };
  }
  if (name === 'A_weak_allin') {
    return { label: 'A 약한 패 올인', play: function (g, rng, ctx) {
      var alive = aliveIdx(g);
      if (!alive.length) return;
      var pick = alive[0];
      if (g.stage === 1) {
        for (var i = 1; i < alive.length; i++) if (chen(g.hands[alive[i]].cards) < chen(g.hands[pick].cards)) pick = alive[i];
      } else {
        for (var j = 1; j < alive.length; j++) if (g.hands[alive[j]].prob < g.hands[pick].prob) pick = alive[j];
      }
      allInAttempt(g, pick, ctx);
    } };
  }
  if (name === 'B_turn_allin') {
    return { label: 'B 3차만 몰빵', play: function (g, rng, ctx) {
      if (g.stage !== 3) return;
      var alive = aliveIdx(g);
      if (!alive.length) return;
      var best = alive[0];
      for (var i = 1; i < alive.length; i++) if (g.hands[alive[i]].prob > g.hands[best].prob) best = alive[i];
      allInAttempt(g, best, ctx);   /* v22 옵션 A: 1차 패스 → 엔진이 0으로 거절 */
    } };
  }
  if (name === 'B_turn_split') {
    /* 3차 생존 핸드 균등 분산(1/K 양방 시도) — 1차 패스라 옵션 A로 전부 거절된다. */
    return { label: 'B 3차 생존 1/K 균등(양방)', play: function (g, rng, ctx) {
      if (g.stage !== 3) return;
      var alive = aliveIdx(g);
      if (alive.length < 2) return;
      var each = Math.floor(g.chips / alive.length);
      if (each < 1) return;
      for (var i = 0; i < alive.length; i++) betAttempt(g, alive[i], each, ctx);
    } };
  }
  if (name === 'B23_split') {
    /* 2·3차 생존 핸드 1/K 균등 분산(양방 시도) — 1차 패스라 옵션 A로 전부 거절된다. */
    return { label: 'B 2·3차 생존 1/K 균등(양방)', play: function (g, rng, ctx) {
      if (g.stage !== 2 && g.stage !== 3) return;
      var alive = aliveIdx(g);
      if (alive.length < 2) return;
      var each = Math.floor(g.chips / alive.length);
      if (each < 1) return;
      for (var i = 0; i < alive.length; i++) betAttempt(g, alive[i], each, ctx);
    } };
  }
  if (name === 'B_turn_kelly') {
    /* 1·2차 패스 후 3차에만, 실제 승률 × 공통 배율 ≥ 1.0인 최고 EV 핸드에 켈리 비율.
     * v22 옵션 A: 1차 패스 → 3차 베팅 시도가 엔진에서 전부 0으로 거절된다. */
    return { label: 'B- 3차만 켈리(보조)', play: function (g, rng, ctx) {
      if (g.stage !== 3) return;
      kellyBet(g, { evMin: 1.0, k: 1, kellyMult: 0.6, maxFrac: 0.5, enteredOnly: false }, ctx);
    } };
  }
  if (name === 'C_skill') {
    /* v22: 1차는 Chen 상위 강한 패(≥4.5)를 최대 핸드 상한까지 +10% 진입.
     * 2·3차는 1차 진입 생존 핸드 중 최고 EV(승률 × 공통 배율)가 1.0 이상이면 +10% 추가 베팅. */
    return { label: 'C 실력/빈틈(Chen 진입 + 진입핸드 EV빈틈 10%)', play: function (g, rng, ctx) {
      var cur = g.stage;
      if (cur === 1) { chenEntry(g, ctx); return; }
      var cand = enteredAliveIdx(g);
      if (!cand.length) return;
      var odds = E.stageOdds(cur, aliveIdx(g).length);   /* K = 살아 있는 전체 핸드 수(미진입 포함) */
      var best = -1, bestEv = 0;
      for (var a = 0; a < cand.length; a++) {
        var i = cand[a];
        var ev = g.hands[i].prob * odds;
        if (ev >= 1.0 && ev > bestEv) { bestEv = ev; best = i; }
      }
      if (best >= 0) ratioAttempt(g, best, 10, ctx);
    } };
  }
  if (name === 'C_kelly') {
    /* v22: 1차 Chen 상위 패 진입 + 2·3차 진입 핸드 중 +EV 핸드에 켈리 비율(0.6×, 최대 50%) */
    return { label: 'C+ 켈리(진입핸드 2·3차 오라클 상한)', play: function (g, rng, ctx) {
      if (g.stage === 1) { chenEntry(g, ctx); return; }
      kellyBet(g, { evMin: 1.0, k: 1, kellyMult: 0.6, maxFrac: 0.5, enteredOnly: true }, ctx);
    } };
  }
  if (name === 'D_first_allin_oracle') {
    /* 첫 판 1차 올인(프리플랍 승률 최고 핸드) → 이기면 5세트 끝까지 무베팅 존버 */
    return { label: 'D 첫판 올인 1승 존버(오라클 픽)', play: function (g, rng, ctx) {
      if (ctx.gameIdx !== 0 || g.stage !== 1) return;
      var p = preflopProbs(g);
      var best = 0;
      for (var i = 1; i < p.length; i++) if (p[i] > p[best]) best = i;
      allInAttempt(g, best, ctx);
    } };
  }
  if (name === 'D_first_allin_chen') {
    return { label: 'D 첫판 올인 1승 존버(Chen 픽)', play: function (g, rng, ctx) {
      if (ctx.gameIdx !== 0 || g.stage !== 1) return;
      allInAttempt(g, chenRanked(g)[0], ctx);
    } };
  }
  throw new Error('unknown strategy: ' + name);
}

/* ------------------------------------------------------------ 한 실행 */
function runOne(strat, seed, difficulty) {
  var rng = E.mulberry32(E.hashSeed('sim' + seed));
  var g = E.createGame({ difficulty: difficulty, seed: seed });
  var games = 0, guard = 0;
  var ctx = { gameIdx: 0, stats: { attempts: 0, blocked: 0, blocked23: 0 } };
  while (guard++ < 900) {
    if (g.status === 'bankrupt') return { status: 'bankrupt', reason: g.bankruptReason, chips: g.chips, set: g.setIndex, games: games, stats: ctx.stats };
    if (g.status === 'cleared') return { status: 'cleared', chips: g.chips, set: E.SETS, games: games, stats: ctx.stats };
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
  return { status: 'timeout', chips: g.chips, set: g.setIndex, games: games, stats: ctx.stats };
}

function run(strat, opts) {
  opts = opts || {};
  var n = opts.runs || 200;
  var res = { cleared: 0, bankrupt: 0, other: 0, finalChips: [], reachedSum: 0, reason: { broke: 0, repay: 0 }, attempts: 0, blocked: 0, blocked23: 0 };
  for (var i = 0; i < n; i++) {
    var r = runOne(strat, i + 1, opts.difficulty);
    res.reachedSum += r.set;
    res.attempts += r.stats.attempts;
    res.blocked += r.stats.blocked;
    res.blocked23 += r.stats.blocked23;
    if (r.status === 'cleared') { res.cleared++; res.finalChips.push(r.chips); }
    else if (r.status === 'bankrupt') { res.bankrupt++; res.reason[r.reason] = (res.reason[r.reason] || 0) + 1; }
    else res.other++;
  }
  res.runs = n;
  res.avgSet = res.reachedSum / n;
  res.avgFinal = res.finalChips.length ? res.finalChips.reduce(function (a, b) { return a + b; }, 0) / res.finalChips.length : 0;
  return res;
}

/* ------------------------------------------- 평균 EV 실측 (생존 핸드 기준, v22 유동 배율)
 *  - 단계마다 실제 딜의 K(생존 핸드 수, 1차 미진입 핸드 포함)로 stageOdds(stage, K)를 구해,
 *    생존 핸드의 EV = 승률 × 그 단계 공통 배율 을 핸드별로 평균한다. K=1(승리 확정) 딜은 따로 센다.
 *  - uniformReturn = K개 생존 핸드에 똑같이 1/K씩 나눠 걸었을 때의 회수율 = 단계 계수
 *    (1차 0.95 · 2차 0.779 · 3차 0.646). 모든 단계 계수 < 1 → 양방 불가능. */
function measureAverageEv(difficulty, deals) {
  deals = deals || 6000;
  var N = E.DIFFICULTIES[difficulty].hands;
  var st = [];
  for (var s = 0; s < 3; s++) st.push({ pSum: 0, evSum: 0, n: 0, deals: 0, aliveSum: 0, oddsSum: 0, decided: 0, uniformSum: 0 });
  st[0].pSum = 1; st[0].n = N; st[0].deals = 1;
  st[0].aliveSum = N;
  st[0].oddsSum = E.stageOdds(1, N);
  st[0].evSum = E.stageOdds(1, N) * 1;   /* Σ p_i × odds = 1 × odds, 핸드 n=N → 평균 EV = odds × (1/N) */
  st[0].uniformSum = E.stageOdds(1, N) / N;  /* 1/N씩 균등: 회수율 = odds/N = 계수 1.00 */

  for (var k = 0; k < deals; k++) {
    var g = E.createGame({ difficulty: difficulty, seed: 'ev-' + difficulty + '-' + k });
    E.advance(g); /* 플랍 */
    var i2, K2 = 0;
    for (i2 = 0; i2 < N; i2++) if (g.hands[i2].prob > 0) K2++;
    var o2 = E.stageOdds(2, K2);
    st[1].deals++;
    st[1].aliveSum += K2;
    if (K2 <= 1) st[1].decided++;
    else {
      st[1].oddsSum += o2;
      for (i2 = 0; i2 < N; i2++) if (g.hands[i2].prob > 0) { st[1].pSum += g.hands[i2].prob; st[1].n++; st[1].evSum += g.hands[i2].prob * o2; }
      st[1].uniformSum += o2 / K2;
    }
    E.advance(g); /* 턴 */
    var i3, K3 = 0;
    for (i3 = 0; i3 < N; i3++) if (g.hands[i3].prob > 0) K3++;
    var o3 = E.stageOdds(3, K3);
    st[2].deals++;
    st[2].aliveSum += K3;
    if (K3 <= 1) st[2].decided++;
    else {
      st[2].oddsSum += o3;
      for (i3 = 0; i3 < N; i3++) if (g.hands[i3].prob > 0) { st[2].pSum += g.hands[i3].prob; st[2].n++; st[2].evSum += g.hands[i3].prob * o3; }
      st[2].uniformSum += o3 / K3;
    }
  }
  var out = [];
  for (var s2 = 1; s2 <= 3; s2++) {
    var q = st[s2 - 1];
    var bettable = s2 === 1 ? 1 : (q.deals - q.decided);
    out.push({
      stage: s2,
      oddsAvg: s2 === 1 ? E.stageOdds(1, N) : (bettable > 0 ? q.oddsSum / bettable : 0),
      meanProb: s2 === 1 ? 1 / N : (q.n > 0 ? q.pSum / q.n : 0),
      aliveAvg: q.aliveSum / q.deals,
      ev: s2 === 1 ? E.stageOdds(1, N) / N : (q.n > 0 ? q.evSum / q.n : 0),
      uniformReturn: s2 === 1 ? E.stageOdds(1, N) / N : (bettable > 0 ? q.uniformSum / bettable : 0),
      decidedDeals: q.decided,
      deals: s2 === 1 ? 1 : q.deals
    });
  }
  return out;
}

var STRATEGY_NAMES = [
  'A_random_allin', 'A_random_50', 'A_weak_allin',
  'B_turn_allin', 'B_turn_split', 'B23_split', 'B_turn_kelly',
  'C_skill', 'C_kelly',
  'D_first_allin_oracle', 'D_first_allin_chen'
];

module.exports = {
  run: run, runOne: runOne, makeStrategy: makeStrategy,
  measureAverageEv: measureAverageEv, STRATEGY_NAMES: STRATEGY_NAMES, chen: chen,
  enteredAliveIdx: enteredAliveIdx
};

if (require.main === module) {
  var arg = process.argv[2] || 'all';
  var modes = arg === 'all' ? ['easy', 'normal4', 'normal', 'hell'] : [arg];
  var runs = process.argv[3] ? Number(process.argv[3]) : 200;

  console.log('1인용 홀덤 v28 — 밸런스 시뮬레이션 (5세트, 전체 배율 ×0.95, 세트당 빚 +30%)');
  console.log('시작 칩 ' + START + ' · 5게임 = 1세트 · ' + E.SETS + '세트 상환 · 한 판 베팅 핸드 상한 floor(N/2)');
  console.log('옵션 A: 2·3차 추가 베팅은 1차(프리플랍)에 베팅해 진입한 핸드에만 허용 — 1차 미진입 핸드는 살아 있어도 엔진이 거절');
  console.log('옵션 B: 단계 계수(1차/2차/3차): ' + E.STAGE_FACTOR.slice(1).join('/') +
    ' (기본 1/0.82/0.68 × 0.95) → 배율 = 내림(K × 계수) · K = 그 단계 생존 핸드 수(1차 미진입 포함)');
  console.log('K별 1차/2차/3차 배율: ' + [2, 3, 4, 6, 9].map(function (k) {
    var o = E.oddsTableForK(k);
    return 'K=' + k + ' ' + o[0].toFixed(2) + '/' + o[1].toFixed(2) + '/' + o[2].toFixed(2);
  }).join(' · '));

  modes.forEach(function (mode) {
    var d = E.DIFFICULTIES[mode];
    var sched = E.repaymentSchedule(mode);
    var total = E.totalDebt(mode);
    var oneWin = START * E.stageOdds(1, d.hands);
    var baseOneWin = E.maxOneWin(mode);
    console.log('\n=== ' + mode + ' ' + d.label + '(' + d.hands + '쌍) ===');
    console.log('빚 상환표: ' + sched.join(' → ') + '  (총 ' + total + '칩)');
    console.log('실제 1승 최대금액(×0.95 적용) = 시작 칩 × 1차 배율 = ' + oneWin + '칩 · 빚 기준액(조정 전 1차 배율 N) = ' + baseOneWin + '칩');
    console.log('총 빚(' + total + ') / 빚 기준액 = ' + (total / baseOneWin).toFixed(2) + '배 (D 0% 조건: 총 빚 > 1승 최대금액 → ' + (total > oneWin) + ')');

    var evs = measureAverageEv(mode, 6000);
    console.log('평균 EV 실측(생존 핸드 승률 × 그 단계 공통 배율, 6,000판 전수조사):');
    evs.forEach(function (e) {
      console.log('  ' + e.stage + '차: 평균 배율 ×' + e.oddsAvg.toFixed(2) + ' · 생존 핸드 평균 승률 ' + (e.meanProb * 100).toFixed(2) + '% · 생존 핸드 평균 ' + e.aliveAvg.toFixed(3) + '개 → 평균 EV ' + e.ev.toFixed(4) +
        ' · 1/K 균등 회수율 ' + e.uniformReturn.toFixed(4) + (e.stage > 1 ? ' · 승리 확정(K=1) 딜 ' + e.decidedDeals + '/' + e.deals : ''));
    });

    STRATEGY_NAMES.forEach(function (name) {
      var strat = makeStrategy(name);
      var t = Date.now();
      var r = run(strat, { runs: runs, difficulty: mode });
      console.log('[' + strat.label + '] 완주 ' + r.cleared + '/' + r.runs + ' (' + Math.round(r.cleared / r.runs * 100) + '%)' +
        ' · 파산 ' + r.bankrupt + ' (' + Math.round(r.bankrupt / r.runs * 100) + '%)' +
        ' · 평균 도달 세트 ' + r.avgSet.toFixed(1) +
        ' · 완주 평균 최종 칩 ' + Math.round(r.avgFinal) +
        ' · 베팅 시도 ' + r.attempts + '회 중 차단 ' + r.blocked + '회(2·3차 ' + r.blocked23 + '회)' +
        ' · ' + (Date.now() - t) + 'ms');
    });
  });
}
