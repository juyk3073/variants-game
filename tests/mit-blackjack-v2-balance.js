/* MIT BLACKJACK v2 — 스포터 ↔ 빅 플레이어 밸런스 검증 시뮬레이터
 * 실행: node tests/mit-blackjack-v2-balance.js [세션수] [최대판수] [시드]
 *
 *  · 스프레드 전략별 세션(목표 $30,000 / 백오프 / 파산) 결과를 몬테카를로로 측정
 *      standard   TC≤+1 $25 · TC+2 $250 · TC+3 $500 · TC+4 $1,000 · TC+5 $2,500 · TC≥+6 $5,000
 *      aggressive TC≤+1 $25 · TC+2 $500 · TC+3 $1,000 · TC+4 $2,500 · TC≥+5 $5,000
 *      big        TC≤+1 $25 · TC+2 $1,000 · TC+3 $2,500 · TC≥+4 $5,000
 *      tc2max     TC≤+1 $25 · TC≥+2 $5,000
 *      flat       항상 $25 (스포터만)
 *  · 기본전략 + Hi-Lo 인슈어런스(TC≥+3)로 플레이하고, 뱅크롤이 모자라면 더블·스플릿을 피한다.
 *  · heatDelta 실측치($1,000/$5,000 승리, $25 냉각)와 연속 $5,000 승리 백오프 페이스도 함께 기록한다.
 */
'use strict';

var path = require('path');
var fs = require('fs');
var MITB = require(path.join(__dirname, '..', 'docs', 'mit-blackjack', 'engine.js'));
var SIM = require(path.join(__dirname, 'mit-blackjack-sim.js'));

var SPREADS = {
  standard: function (tc) {
    if (tc <= 1) return 25;
    if (tc === 2) return 250;
    if (tc === 3) return 500;
    if (tc === 4) return 1000;
    if (tc === 5) return 2500;
    return 5000;
  },
  aggressive: function (tc) {
    if (tc <= 1) return 25;
    if (tc === 2) return 500;
    if (tc === 3) return 1000;
    if (tc === 4) return 2500;
    return 5000;
  },
  big: function (tc) {
    if (tc <= 1) return 25;
    if (tc === 2) return 1000;
    if (tc === 3) return 2500;
    return 5000;
  },
  tc2max: function (tc) {
    return tc >= 2 ? 5000 : 25;
  },
  flat: function () { return 25; }
};

function clampBet(want, table) {
  var p = MITB.BET_PRESETS;
  var cap = Math.min(table.maxBet, table.bankroll);
  var out = MITB.MIN_BET;
  for (var i = 0; i < p.length; i++) if (p[i] <= want && p[i] <= cap) out = p[i];
  return out;
}

function playSession(decks, tier, seed, maxRounds) {
  var table = new MITB.Table({
    decks: decks, bankroll: MITB.START_BANKROLL, goal: MITB.goalForDecks(decks),
    minBet: MITB.MIN_BET, maxBet: MITB.MAX_BET, rng: MITB.makeRng(seed)
  });
  var spreadFn = SPREADS[tier] || SPREADS.standard;
  var peakBank = table.bankroll, peakHeat = 0;
  for (var i = 0; i < maxRounds; i++) {
    if (table.shoe.cutReached()) table.shuffleShoe();
    var tc = table.shoe.trueCount();
    var bet = clampBet(spreadFn(tc), table);
    var r = table.startRound(bet);
    if (!r) break;
    var guard = 0;
    while (r.phase !== 'settled') {
      if (guard++ > 80) throw new Error('round stalled at ' + r.phase);
      if (r.phase === 'insurance') { table.takeInsurance(tc >= 3); continue; }
      if (r.phase === 'play') {
        var h = r.currentHand();
        var act = SIM.chooseAction(r);
        if ((act === 'double' && table.bankroll < h.bet) || (act === 'split' && table.bankroll < r.baseBet)) {
          var acts = r.availableActions();
          act = MITB.basicStrategy(h.cards, r.upValue, {
            canDouble: false, canSplit: false, canSurrender: acts.indexOf('surrender') >= 0
          });
          if (acts.indexOf(act) < 0) act = 'stand';
        }
        table.act(act);
        continue;
      }
    }
    if (table.bankroll > peakBank) peakBank = table.bankroll;
    if (table.heat > peakHeat) peakHeat = table.heat;
    if (table.goalReached || table.backedOff || table.bankrupt) break;
  }
  return {
    outcome: table.goalReached ? 'goal' : table.backedOff ? 'backoff' : table.bankrupt ? 'broke' : 'timeout',
    rounds: table.rounds,
    bankroll: table.bankroll,
    peakBank: peakBank,
    peakHeat: peakHeat
  };
}

function percentile(sorted, q) {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
}

function summarize(decks, tier, sessions, maxRounds, seedBase) {
  var counts = { goal: 0, backoff: 0, broke: 0, timeout: 0 };
  var rounds = [], peaks = [], goalRounds = [], peakHeats = [];
  var cap = tier === 'flat' ? Math.min(maxRounds, 500) : maxRounds;
  for (var s = 0; s < sessions; s++) {
    var res = playSession(decks, tier, seedBase + s * 7919 + decks * 13, cap);
    counts[res.outcome]++;
    rounds.push(res.rounds);
    peaks.push(res.peakBank);
    if (res.outcome === 'goal') goalRounds.push(res.rounds);
    peakHeats.push(res.peakHeat);
  }
  rounds.sort(function (a, b) { return a - b; });
  peaks.sort(function (a, b) { return a - b; });
  goalRounds.sort(function (a, b) { return a - b; });
  peakHeats.sort(function (a, b) { return a - b; });
  var pct = function (n) { return Math.round(n / sessions * 1000) / 10; };
  return {
    decks: decks, tier: tier, sessions: sessions, maxRounds: maxRounds,
    goalPct: pct(counts.goal), backoffPct: pct(counts.backoff), brokePct: pct(counts.broke), timeoutPct: pct(counts.timeout),
    roundsMedian: percentile(rounds, 0.5), roundsP10: percentile(rounds, 0.1), roundsP90: percentile(rounds, 0.9),
    goalRoundsMedian: goalRounds.length ? percentile(goalRounds, 0.5) : null,
    peakBankP75: percentile(peaks, 0.75), peakBankP90: percentile(peaks, 0.9),
    peakHeatP90: percentile(peakHeats, 0.9)
  };
}

function heatPacing() {
  function roundsToBackoff(tier, seed, maxRounds) {
    var table = new MITB.Table({
      decks: 6, bankroll: 200000, goal: 1e9, minBet: 25, maxBet: 5000, rng: MITB.makeRng(seed)
    });
    var spreadFn = SPREADS[tier];
    for (var i = 0; i < maxRounds; i++) {
      if (table.shoe.cutReached()) table.shuffleShoe();
      var tc = table.shoe.trueCount();
      var r = table.startRound(clampBet(spreadFn(tc), table));
      if (!r) return i + 1;
      while (r.phase === 'insurance') table.takeInsurance(false);
      while (r.phase === 'play') table.act(SIM.chooseAction(r));
      if (table.backedOff) return i + 1;
    }
    return null;
  }
  var out = {};
  ['standard', 'aggressive', 'tc2max', 'flat'].forEach(function (tier) {
    var arr = [];
    for (var s = 1; s <= 200; s++) {
      var r = roundsToBackoff(tier, s * 104729 + 13, tier === 'flat' ? 300 : 1500);
      if (r !== null) arr.push(r);
    }
    arr.sort(function (a, b) { return a - b; });
    out[tier] = {
      trials: 200, backoffTrials: arr.length,
      roundsMin: arr.length ? arr[0] : null,
      roundsMedian: arr.length ? percentile(arr, 0.5) : null,
      roundsP90: arr.length ? percentile(arr, 0.9) : null
    };
  });

  var heat = 0, streak = 0, wins = 0;
  while (heat < 100 && wins < 12) {
    heat = Math.min(100, heat + MITB.heatDelta({ bet: 5000, minBet: 25, net: 5000, heat: heat, streak: streak }));
    wins++; streak++;
  }
  out.consecutive5000WinsToBackoff = wins;
  out.deltas = {
    bet25Cooling: MITB.heatDelta({ bet: 25, minBet: 25, net: 0, heat: 30 }),
    win1000At0: MITB.heatDelta({ bet: 1000, minBet: 25, net: 1000, heat: 0 }),
    win5000At0: MITB.heatDelta({ bet: 5000, minBet: 25, net: 5000, heat: 0 }),
    win1000At50: MITB.heatDelta({ bet: 1000, minBet: 25, net: 1000, heat: 50 }),
    win5000At50: MITB.heatDelta({ bet: 5000, minBet: 25, net: 5000, heat: 50 }),
    lose5000At0: MITB.heatDelta({ bet: 5000, minBet: 25, net: -5000, heat: 0 })
  };
  return out;
}

function run(sessions, maxRounds, seedBase) {
  var rows = [];
  [4, 6, 8].forEach(function (decks) {
    ['standard', 'aggressive', 'big', 'tc2max', 'flat'].forEach(function (tier) {
      rows.push(summarize(decks, tier, sessions, maxRounds, seedBase));
    });
  });
  return {
    generatedFor: 'MIT BLACKJACK v2',
    startBankroll: MITB.START_BANKROLL,
    minBet: MITB.MIN_BET,
    maxBet: MITB.MAX_BET,
    goal: MITB.GOALS,
    sessionsPerCell: sessions,
    maxRoundsPerSession: maxRounds,
    seed: seedBase,
    rows: rows,
    heatPacing: heatPacing()
  };
}

module.exports = { run: run, playSession: playSession, SPREADS: SPREADS, heatPacing: heatPacing };

if (require.main === module) {
  var sessions = parseInt(process.argv[2], 10) || 300;
  var maxRounds = parseInt(process.argv[3], 10) || 3000;
  var seed = parseInt(process.argv[4], 10) || 19940129;
  var t0 = Date.now();
  var result = run(sessions, maxRounds, seed);
  console.log('');
  console.log('시작 뱅크롤 $' + result.startBankroll + ' · 최소 $' + result.minBet + ' · 최대 $' + result.maxBet + ' · 목표 $' + MITB.goalForDecks(6) + ' · 세션 ' + sessions + '회 · 최대 ' + maxRounds + '판');
  console.log('');
  console.log('덱  전략        목표%   백오프% 파산%  타임아웃%  판수 p50/p90   목표판수 p50   최고뱅크 p75/p90   최고감시 p90');
  result.rows.forEach(function (r) {
    console.log(
      (r.decks + '덱').padEnd(4) + ' ' +
      r.tier.padEnd(11) + ' ' +
      String(r.goalPct.toFixed(1) + '%').padStart(6) + ' ' +
      String(r.backoffPct.toFixed(1) + '%').padStart(7) + ' ' +
      String(r.brokePct.toFixed(1) + '%').padStart(6) + ' ' +
      String(r.timeoutPct.toFixed(1) + '%').padStart(9) + '  ' +
      String(r.roundsMedian + '/' + r.roundsP90).padStart(12) + '  ' +
      String(r.goalRoundsMedian == null ? '-' : r.goalRoundsMedian).padStart(12) + '   ' +
      ('$' + Math.round(r.peakBankP75) + '/$' + Math.round(r.peakBankP90)).padEnd(16) + '  ' +
      Math.round(r.peakHeatP90) + '%'
    );
  });
  console.log('');
  var hp = result.heatPacing;
  console.log('감시 상승($1,000 승리, 감시 0) +' + hp.deltas.win1000At0.toFixed(1) +
    ' · $5,000 승리 +' + hp.deltas.win5000At0.toFixed(1) +
    ' · $5,000 패배 +' + hp.deltas.lose5000At0.toFixed(1) +
    ' · $25 냉각 ' + hp.deltas.bet25Cooling.toFixed(1));
  console.log('$5,000 연속 승리 ' + hp.consecutive5000WinsToBackoff + '판 만에 백오프');
  ['standard', 'aggressive', 'tc2max', 'flat'].forEach(function (t) {
    var p = hp[t];
    var fmt = function (v) { return v == null ? '-' : v; };
    console.log('감시 페이스 ' + t.padEnd(11) + ' 백오프 ' + p.backoffTrials + '/200 · 중앙값 ' + fmt(p.roundsMedian) + '판 · p90 ' + fmt(p.roundsP90) + '판');
  });
  console.log('');
  var out = path.join(__dirname, 'mit-blackjack-v2-balance-result.json');
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  console.log('결과 저장: ' + out + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + '초)');
}
