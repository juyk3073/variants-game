/* MIT BLACKJACK v7 — 실전 BP (스포터 4명 · TC +3 호출 · BP 전용 테이블) 밸런스 시뮬레이터
 * 실행: node tests/mit-blackjack-v7-balance.js [세션수] [최대판수] [시드]
 *
 *  모델
 *   · 플레이어는 빅 플레이어 전용. 스포터가 실제 Hi-Lo 슈를 TC ≥ +3.0 으로 워밍업한 테이블에 입장한다.
 *   · 입장 후에는 TC 를 직접 세는 완벽한 플레이어 가정.
 *       베팅 램프: TC ≤ 0 퇴장(테이블 빠지기) · TC 1 $250 · TC 2 $500 · TC 3 $1,000 · TC 4 $2,500 · TC ≥ 5 $5,000
 *       기본 전략 + 보험(TC ≥ +3), 컷 카드(75%)에 닿으면 다음 스포터 테이블로 이동
 *   · 실전 테이블은 BP 전용 최소 베팅 $250 (Table.minBet = BP_MIN_BET) 기준으로 감시(Heat)가 오른다.
 *       v6 ($25 기준) 스프레드 모델을 그대로 쓰면 $1,000 승리마다 +11 → 10여 판 만에 백오프되어 2배 달성이 0%가 된다.
 *       그래서 v7 실전 테이블은 BP 최소 베팅 $250 을 기준 스프레드의 분모로 쓴다 (heatDelta 의 minBet=250).
 *   · 목표 $20,000 → $40,000 (2배), 감시 100% 백오프, 뱅크롤 $250 미만 파산.
 *  출력: tests/mit-blackjack-v7-balance-result.json
 */
'use strict';

var path = require('path');
var fs = require('fs');
var MITB = require(path.join(__dirname, '..', 'docs', 'mit-blackjack', 'engine.js'));

/* 실전 BP 베팅 램프 — 프리셋 $250~$5,000 안에서 TC 에 비례 */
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

function playSession(decks, seed, maxRounds) {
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
  while (rounds < maxRounds) {
    /* 스포터 호출: 실제 Hi-Lo 슈를 TC ≥ +3.0 으로 워밍업한 테이블에 입장 */
    var warm = MITB.warmUpSpotterTable(table, { attempts: 500 });
    entries++;
    if (!warm.ok) { warmFails++; return { outcome: 'warmfail', rounds: rounds, entries: entries, bankroll: table.bankroll, peakBank: peakBank, peakHeat: peakHeat }; }
    var guard = 0;
    while (guard++ < 400) {
      if (table.shoe.cutReached()) break;
      var tc = table.shoe.trueCount();
      if (tc <= 0) break; /* 식었다고 판단 → 테이블 빠지기 */
      if (table.bankroll < MITB.BP_MIN_BET) break;
      var bet = clampBP(BP_RAMP(tc), table.bankroll);
      if (!bet) break;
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
    if (table.bankroll < MITB.BP_MIN_BET) return finish('broke');
  }
  return finish('timeout');

  function finish(outcome) {
    return {
      outcome: outcome, rounds: rounds, entries: entries,
      bankroll: table.bankroll, peakBank: peakBank, peakHeat: peakHeat
    };
  }
}

function percentile(sorted, q) {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
}

function summarize(decks, sessions, maxRounds, seedBase) {
  var counts = { goal: 0, backoff: 0, broke: 0, timeout: 0, warmfail: 0 };
  var roundsArr = [], goalRounds = [], peaks = [], peakHeats = [];
  for (var s = 0; s < sessions; s++) {
    var res = playSession(decks, seedBase + s * 7919 + decks * 131 + 17, maxRounds);
    counts[res.outcome]++;
    roundsArr.push(res.rounds);
    peaks.push(res.peakBank);
    if (res.outcome === 'goal') goalRounds.push(res.rounds);
    peakHeats.push(res.peakHeat);
  }
  roundsArr.sort(function (a, b) { return a - b; });
  peaks.sort(function (a, b) { return a - b; });
  goalRounds.sort(function (a, b) { return a - b; });
  peakHeats.sort(function (a, b) { return a - b; });
  var pct = function (n) { return Math.round(n / sessions * 1000) / 10; };
  return {
    decks: decks, sessions: sessions, maxRounds: maxRounds,
    goalPct: pct(counts.goal), backoffPct: pct(counts.backoff), brokePct: pct(counts.broke),
    timeoutPct: pct(counts.timeout), warmFailPct: pct(counts.warmfail),
    roundsMedian: percentile(roundsArr, 0.5), roundsP10: percentile(roundsArr, 0.1), roundsP90: percentile(roundsArr, 0.9),
    goalRoundsMedian: goalRounds.length ? percentile(goalRounds, 0.5) : null,
    peakBankP75: percentile(peaks, 0.75), peakBankP90: percentile(peaks, 0.9),
    peakHeatP90: percentile(peakHeats, 0.9)
  };
}

function heatPacing() {
  function roundsToBackoff(seed, maxRounds) {
    var table = new MITB.Table({
      decks: 6, bankroll: 1e9, goal: 1e12, minBet: MITB.BP_MIN_BET, maxBet: MITB.MAX_BET, coolAtMin: false, rng: MITB.makeRng(seed)
    });
    for (var i = 0; i < maxRounds; i++) {
      var tc = table.shoe.trueCount();
      var bet = clampBP(BP_RAMP(Math.max(1, tc)), table.bankroll);
      var r = table.startRound(bet || 250);
      if (!r) return i + 1;
      while (r.phase !== 'settled') chooseAction(table);
      if (table.backedOff) return i + 1;
    }
    return null;
  }
  var arr = [];
  for (var s = 1; s <= 200; s++) {
    var n = roundsToBackoff(s * 104729 + 13, 1000);
    if (n !== null) arr.push(n);
  }
  arr.sort(function (a, b) { return a - b; });
  var heat = 0, streak = 0, wins = 0;
  var minB = MITB.BP_MIN_BET;
  while (heat < 100 && wins < 60) {
    heat = Math.min(100, heat + MITB.heatDelta({ bet: 5000, minBet: minB, net: 5000, heat: heat, streak: streak, coolMinBet: false }));
    wins++; streak++;
  }
  return {
    trials: 200, backoffTrials: arr.length,
    roundsMin: arr.length ? arr[0] : null,
    roundsMedian: arr.length ? percentile(arr, 0.5) : null,
    roundsP90: arr.length ? percentile(arr, 0.9) : null,
    consecutive5000WinsToBackoff: wins,
    deltas: {
      minBet: minB,
      win250At0: MITB.heatDelta({ bet: 250, minBet: minB, net: 250, heat: 0, coolMinBet: false }),
      win1000At0: MITB.heatDelta({ bet: 1000, minBet: minB, net: 1000, heat: 0, coolMinBet: false }),
      win2500At0: MITB.heatDelta({ bet: 2500, minBet: minB, net: 2500, heat: 0, coolMinBet: false }),
      win5000At0: MITB.heatDelta({ bet: 5000, minBet: minB, net: 5000, heat: 0, coolMinBet: false }),
      lose1000At0: MITB.heatDelta({ bet: 1000, minBet: minB, net: -1000, heat: 0, coolMinBet: false }),
      lose5000At0: MITB.heatDelta({ bet: 5000, minBet: minB, net: -5000, heat: 0, coolMinBet: false }),
      win1000AtV6Min25: MITB.heatDelta({ bet: 1000, minBet: 25, net: 1000, heat: 0 }),
      win5000AtV6Min25: MITB.heatDelta({ bet: 5000, minBet: 25, net: 5000, heat: 0 })
    }
  };
}

function run(sessions, maxRounds, seedBase) {
  var rows = [4, 6, 8].map(function (d) { return summarize(d, sessions, maxRounds, seedBase); });
  return {
    generatedFor: 'MIT BLACKJACK v7',
    startBankroll: MITB.START_BANKROLL,
    goal: MITB.BP_GOAL,
    targetMultiplier: MITB.TARGET_MULTIPLIER,
    bpMinBet: MITB.BP_MIN_BET,
    maxBet: MITB.MAX_BET,
    callTc: MITB.BP_CALL_TC,
    spreadPerDeck: { 4: 'TC1 $250 · TC2 $500 · TC3 $1,000 · TC4 $2,500 · TC≥5 $5,000' },
    heatModel: 'table minBet = $250 (BP 전용 테이블). heatDelta({bet, minBet:250}) 그대로 사용, 판마다 누적(테이블 이동 시에도 유지)',
    sessionsPerCell: sessions,
    maxRoundsPerSession: maxRounds,
    seed: seedBase,
    rows: rows,
    heatPacing: heatPacing()
  };
}

module.exports = { run: run, playSession: playSession, BP_RAMP: BP_RAMP, heatPacing: heatPacing };

if (require.main === module) {
  var sessions = parseInt(process.argv[2], 10) || 300;
  var maxRounds = parseInt(process.argv[3], 10) || 2000;
  var seed = parseInt(process.argv[4], 10) || 19940129;
  var t0 = Date.now();
  var result = run(sessions, maxRounds, seed);
  console.log('');
  console.log('MIT BLACKJACK v7 실전 BP — 시작 $' + result.startBankroll + ' → 목표 $' + result.goal +
    ' (×' + result.targetMultiplier + ') · BP 최소 $' + result.bpMinBet + ' · 최대 $' + result.maxBet +
    ' · 스포터 호출 TC +' + result.callTc + ' · 세션 ' + sessions + '회 · 최대 ' + maxRounds + '판');
  console.log('');
  console.log('덱   목표%  백오프%  파산%  타임아웃%  판수 p50/p90   목표판수 p50   최고뱅크 p75/p90   최고감시 p90');
  result.rows.forEach(function (r) {
    console.log(
      (r.decks + '덱').padEnd(4) + ' ' +
      String(r.goalPct.toFixed(1) + '%').padStart(5) + ' ' +
      String(r.backoffPct.toFixed(1) + '%').padStart(6) + ' ' +
      String(r.brokePct.toFixed(1) + '%').padStart(5) + ' ' +
      String(r.timeoutPct.toFixed(1) + '%').padStart(8) + '  ' +
      String(r.roundsMedian + '/' + r.roundsP90).padStart(11) + '  ' +
      String(r.goalRoundsMedian == null ? '-' : r.goalRoundsMedian).padStart(12) + '   ' +
      ('$' + Math.round(r.peakBankP75) + '/$' + Math.round(r.peakBankP90)).padEnd(16) + '  ' +
      Math.round(r.peakHeatP90) + '%'
    );
  });
  console.log('');
  var hp = result.heatPacing;
  console.log('감시 상승 (BP 최소 $250 기준): $250 승리 +' + hp.deltas.win250At0.toFixed(2) +
    ' · $1,000 승리 +' + hp.deltas.win1000At0.toFixed(2) +
    ' · $2,500 승리 +' + hp.deltas.win2500At0.toFixed(2) +
    ' · $5,000 승리 +' + hp.deltas.win5000At0.toFixed(2) +
    ' · $5,000 패배 +' + hp.deltas.lose5000At0.toFixed(2));
  console.log('  (참고 v6 $25 기준: $1,000 승리 +' + hp.deltas.win1000AtV6Min25.toFixed(2) +
    ' · $5,000 승리 +' + hp.deltas.win5000AtV6Min25.toFixed(2) + ')');
  console.log('$5,000 연속 승리 ' + hp.consecutive5000WinsToBackoff + '판 만에 백오프 · 램프 플레이 백오프 중앙값 ' +
    hp.roundsMedian + '판 (p90 ' + hp.roundsP90 + '판)');
  console.log('');
  var out = path.join(__dirname, 'mit-blackjack-v7-balance-result.json');
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  console.log('결과 저장: ' + out + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + '초)');
}
