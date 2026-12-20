/* MIT BLACKJACK v9 — 잦은 테이블 이동 감시 상승 밸런스 시뮬레이터
 * 실행: node tests/mit-blackjack-v9-balance.js [세션수] [최대판수] [시드]
 *
 *  v7 실전 BP 모델(스포터 TC +3 호출 · 베팅 램프 · 기본 전략 · 목표 $40,000 · 감시 100% 백오프)에
 *  v9 '테이블 빠지기(의도적 이동)' 감시 페널티를 그대로 적용해 정책별로 비교한다.
 *
 *   · normal : TC ≤ 0 이면 테이블 빠지기(정상 플레이) · 컷 카드(75%)면 다음 스포터 테이블로 자연 이동(0%)
 *   · hop1   : 스포터 호출 테이블에 입장해 1판 치고 바로 테이블 빠지기 (0~1판마다 빠지는 잦은 호핑)
 *   · hop0   : 입장하자마자(0판) 테이블 빠지기 — 최악의 잦은 이동
 *
 *  v9 공식(engine.tableHopPenalty): 현재 테이블에서 친 판 수(roundsOnTable)로 기본 노출
 *     0~1판 +4% · 2~3판 +2% · 4판 이상 0%(hopStreak 리셋)
 *     3판 이하 연속 이동(hopStreak)은 2번째부터 +1%씩 가산, 상한 +4%
 *     컷 카드·첫 착석은 면제(0%), 연습 테이블은 감시 없음
 *  출력: tests/mit-blackjack-v9-balance-result.json
 */
'use strict';

var path = require('path');
var fs = require('fs');
var MITB = require(path.join(__dirname, '..', 'docs', 'mit-blackjack', 'engine.js'));

/* 실전 BP 베팅 램프 — 프리셋 $250~$5,000 안에서 TC 에 비례 (v7 과 동일) */
var BP_RAMP = function (tc) {
  if (tc <= 0) return 0;
  if (tc === 1) return 250;
  if (tc === 2) return 500;
  if (tc === 3) return 1000;
  if (tc === 4) return 2500;
  return 5000;
};

function clampBP(want, bankroll) {
  var cap = Math.min(MITB.MAX_BET, bankroll);
  var presets = MITB.BP_ONLY_PRESETS;
  var out = 0;
  for (var i = 0; i < presets.length; i++) if (presets[i] <= want && presets[i] <= cap) out = presets[i];
  return out;
}

function chooseAction(table) {
  var r = table.round;
  if (r.phase === 'insurance') {
    var tcVis = MITB.trueCount(table.visibleCount(), table.shoe.decksRemaining());
    table.takeInsurance(tcVis >= MITB.INSURANCE_TC);
    return;
  }
  if (r.phase === 'play') {
    var acts = table.availableActions();
    var h = r.currentHand();
    var a = MITB.basicStrategy(h.cards, r.upValue, {
      canDouble: acts.indexOf('double') >= 0,
      canSplit: acts.indexOf('split') >= 0,
      canSurrender: acts.indexOf('surrender') >= 0
    });
    if (acts.indexOf(a) < 0) a = acts.indexOf('hit') >= 0 ? 'hit' : 'stand';
    table.act(a);
  }
}

function playSession(decks, seed, maxRounds, policy) {
  policy = policy || 'normal';
  var table = new MITB.Table({
    decks: decks,
    bankroll: MITB.START_BANKROLL,
    goal: MITB.BP_GOAL,
    minBet: MITB.BP_MIN_BET,
    maxBet: MITB.MAX_BET,
    coolAtMin: false,
    rng: MITB.makeRng(seed)
  });
  var rounds = 0, entries = 0, warmFails = 0;
  var peakBank = table.bankroll, peakHeat = 0;
  var hopMoves = 0, hopHeatTotal = 0, hopDeltas = [], cutMoves = 0, maxHopStreak = 0;
  var roundsPerEntry = [];

  function finish(outcome) {
    return {
      outcome: outcome, rounds: rounds, entries: entries,
      bankroll: table.bankroll, peakBank: peakBank, peakHeat: peakHeat,
      hopMoves: hopMoves, hopHeatTotal: hopHeatTotal, hopDeltas: hopDeltas,
      cutMoves: cutMoves, maxHopStreak: maxHopStreak,
      avgRoundsPerEntry: entries ? rounds / entries : 0,
      roundsPerEntry: roundsPerEntry, warmFails: warmFails
    };
  }

  while (rounds < maxRounds && entries < 5000) {
    var warm = MITB.warmUpSpotterTable(table, { attempts: 500 });
    entries++;
    if (!warm.ok) { warmFails++; return finish('warmfail'); }
    var firstAction = true;
    var guard = 0, left = false;
    while (!left && guard++ < 400) {
      /* 정책별 '테이블 빠지기' 판단 (의도적 이동 → v9 감시 페널티) */
      if (policy === 'hop0' && firstAction) {
        var r0 = doLeave(); if (r0 === 'backoff') return finish('backoff');
        left = true; break;
      }
      if (table.shoe.cutReached()) {
        /* 컷 카드 — 자연 이동: v9 페널티 0% (연속 이동 횟수 유지) */
        table.changeTable('cut'); cutMoves++; left = true; break;
      }
      if (policy === 'normal' && table.shoe.trueCount() <= 0) {
        var r1 = doLeave(); if (r1 === 'backoff') return finish('backoff');
        left = true; break;
      }
      if (policy === 'hop1' && !firstAction && table.roundsOnTable >= 1) {
        var r2 = doLeave(); if (r2 === 'backoff') return finish('backoff');
        left = true; break;
      }
      firstAction = false;
      if (table.bankroll < MITB.BP_MIN_BET) return finish('broke');
      var tc = table.shoe.trueCount();
      var bet = clampBP(BP_RAMP(tc), table.bankroll);
      if (!bet) return finish('broke');
      var r = table.startRound(bet);
      if (!r) break;
      var rg = 0;
      while (r.phase !== 'settled') {
        if (rg++ > 120) throw new Error('round stalled at ' + r.phase);
        chooseAction(table);
      }
      rounds++;
      if (table.bankroll > peakBank) peakBank = table.bankroll;
      if (table.heat > peakHeat) peakHeat = table.heat;
      if (table.backedOff) return finish('backoff');
      if (table.goalReached) return finish('goal');
      if (table.bankrupt) return finish('broke');
    }
    roundsPerEntry.push(table.roundsOnTable);
    if (table.bankroll < MITB.BP_MIN_BET) return finish('broke');
  }
  return finish('timeout');

  function doLeave() {
    var res = table.changeTable('manual');
    hopMoves++;
    hopHeatTotal += res.delta;
    hopDeltas.push(res.delta);
    if (table.hopStreak > maxHopStreak) maxHopStreak = table.hopStreak;
    if (table.heat > peakHeat) peakHeat = table.heat;
    if (table.backedOff) return 'backoff';
    return null;
  }
}

function percentile(sorted, q) {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
}

function summarize(decks, sessions, maxRounds, seedBase, policy) {
  var counts = { goal: 0, backoff: 0, broke: 0, timeout: 0, warmfail: 0 };
  var roundsArr = [], goalRounds = [], peaks = [], peakHeats = [], hopTotal = [], hopPerMove = [];
  var entriesSum = 0, maxStreaks = [], cutSum = 0, hopDeltasAll = [];
  for (var s = 0; s < sessions; s++) {
    var res = playSession(decks, seedBase + s * 7919 + decks * 131 + 17, maxRounds, policy);
    counts[res.outcome]++;
    roundsArr.push(res.rounds);
    peaks.push(res.peakBank);
    if (res.outcome === 'goal') goalRounds.push(res.rounds);
    peakHeats.push(res.peakHeat);
    hopTotal.push(res.hopHeatTotal);
    entriesSum += res.entries;
    maxStreaks.push(res.maxHopStreak);
    cutSum += res.cutMoves;
    res.hopDeltas.forEach(function (d) { hopDeltasAll.push(d); });
    if (res.hopMoves) hopPerMove.push(res.hopHeatTotal / res.hopMoves);
  }
  roundsArr.sort(function (a, b) { return a - b; });
  peaks.sort(function (a, b) { return a - b; });
  goalRounds.sort(function (a, b) { return a - b; });
  peakHeats.sort(function (a, b) { return a - b; });
  hopTotal.sort(function (a, b) { return a - b; });
  maxStreaks.sort(function (a, b) { return a - b; });
  var pct = function (n) { return Math.round(n / sessions * 1000) / 10; };
  var avg = function (arr) { if (!arr.length) return 0; var s = 0; for (var i = 0; i < arr.length; i++) s += arr[i]; return s / arr.length; };
  var hist = {};
  hopDeltasAll.forEach(function (d) { hist[d] = (hist[d] || 0) + 1; });
  return {
    policy: policy, decks: decks, sessions: sessions, maxRounds: maxRounds,
    goalPct: pct(counts.goal), backoffPct: pct(counts.backoff), brokePct: pct(counts.broke),
    timeoutPct: pct(counts.timeout), warmFailPct: pct(counts.warmfail),
    roundsMedian: percentile(roundsArr, 0.5), roundsP90: percentile(roundsArr, 0.9),
    goalRoundsMedian: goalRounds.length ? percentile(goalRounds, 0.5) : null,
    peakBankP75: percentile(peaks, 0.75), peakBankP90: percentile(peaks, 0.9),
    peakHeatP90: percentile(peakHeats, 0.9),
    entriesPerSession: Math.round(entriesSum / sessions * 10) / 10,
    hopHeatAvg: Math.round(avg(hopTotal) * 10) / 10,
    hopHeatP90: percentile(hopTotal, 0.9),
    cutMovesPerSession: Math.round(cutSum / sessions * 10) / 10,
    maxHopStreakP90: percentile(maxStreaks, 0.9),
    hopDeltaHistogram: hist
  };
}

function run(sessions, maxRounds, seedBase) {
  var policies = ['normal', 'hop1', 'hop0'];
  var rows = [4, 6, 8].map(function (d) {
    var out = { decks: d };
    policies.forEach(function (p) { out[p] = summarize(d, sessions, maxRounds, seedBase, p); });
    return out;
  });
  /* 정상 플레이에서 '테이블 빠지기'가 얼마나 자주 페널티를 받는지 (이동 시점의 roundsOnTable 분포) */
  return {
    generatedFor: 'MIT BLACKJACK v9',
    startBankroll: MITB.START_BANKROLL,
    goal: MITB.BP_GOAL,
    targetMultiplier: MITB.TARGET_MULTIPLIER,
    bpMinBet: MITB.BP_MIN_BET,
    maxBet: MITB.MAX_BET,
    callTc: MITB.BP_CALL_TC,
    hopRule: {
      base_0_1: MITB.HOP_BASE_0_1, base_2_3: MITB.HOP_BASE_2_3,
      stayRounds: MITB.HOP_STAY_ROUNDS, streakStep: MITB.HOP_STREAK_STEP,
      streakCap: MITB.HOP_STREAK_CAP, cutExempt: true, initialExempt: true, practiceExempt: true
    },
    spreadPerDeck: { 4: 'TC1 $250 · TC2 $500 · TC3 $1,000 · TC4 $2,500 · TC≥5 $5,000' },
    heatModel: 'table minBet = $250 (BP 전용 테이블). 판마다 heatDelta 누적 + 테이블 빠지기 시 v9 tableHopPenalty 가산. 테이블 이동 후에도 감시 유지.',
    sessionsPerCell: sessions,
    maxRoundsPerSession: maxRounds,
    seed: seedBase,
    rows: rows
  };
}

module.exports = { run: run, playSession: playSession, BP_RAMP: BP_RAMP };

if (require.main === module) {
  var sessions = parseInt(process.argv[2], 10) || 300;
  var maxRounds = parseInt(process.argv[3], 10) || 2000;
  var seed = parseInt(process.argv[4], 10) || 19940129;
  var t0 = Date.now();
  var result = run(sessions, maxRounds, seed);
  console.log('');
  console.log('MIT BLACKJACK v9 잦은 테이블 이동 감시 — 시작 $' + result.startBankroll + ' → 목표 $' + result.goal +
    ' · 세션 ' + sessions + '회 · 최대 ' + maxRounds + '판');
  console.log('공식: 0~1판 +' + result.hopRule.base_0_1 + '% · 2~3판 +' + result.hopRule.base_2_3 +
    '% · 4판 이상 0%(리셋) · 연속 빠른 이동 +' + result.hopRule.streakStep + '%씩(상한 +' + result.hopRule.streakCap + '%) · 컷 카드/첫 착석 0%');
  console.log('');
  console.log('덱   정책     목표%   백오프%  파산%   타임아웃%  판수 p50/p90  목표판수 p50  입장/세션  이동감시 평균(최대 p90)  최고감시 p90');
  result.rows.forEach(function (row) {
    ['normal', 'hop1', 'hop0'].forEach(function (p) {
      var r = row[p];
      console.log(
        (row.decks + '덱').padEnd(4) + ' ' + p.padEnd(7) + ' ' +
        String(r.goalPct.toFixed(1) + '%').padStart(5) + '  ' +
        String(r.backoffPct.toFixed(1) + '%').padStart(6) + '  ' +
        String(r.brokePct.toFixed(1) + '%').padStart(5) + '  ' +
        String(r.timeoutPct.toFixed(1) + '%').padStart(8) + '  ' +
        String(r.roundsMedian + '/' + r.roundsP90).padStart(12) + '  ' +
        String(r.goalRoundsMedian == null ? '-' : r.goalRoundsMedian).padStart(12) + '  ' +
        String(r.entriesPerSession).padStart(9) + '  ' +
        String('+' + r.hopHeatAvg + '% (' + (r.hopHeatP90 == null ? '-' : '+' + r.hopHeatP90 + '%') + ')').padStart(20) + '  ' +
        String(Math.round(r.peakHeatP90) + '%').padStart(10)
      );
    });
  });
  console.log('');
  var out = path.join(__dirname, 'mit-blackjack-v9-balance-result.json');
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  console.log('결과 저장: ' + out + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + '초)');
}
