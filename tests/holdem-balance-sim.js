/* 홀덤 다중 핸드 베팅 — 잔고 시뮬레이터
 * 전략별로 10세트(50게임)를 돌려 완주율·최종 칩 분포를 본다.
 * 실행: node tests/holdem-balance-sim.js [easy|normal4|normal|hell|all] [상환기본] [성장률] [실행수]
 *   v9: 쉬움 2쌍 · 어려움 6쌍 · 매우 어려움 9쌍 세 난이도 모두 검증 (all)
 *   v17: 4쌍(normal4, 보통) 추가 — 2·4·6·9쌍 네 난이도 모두 검증 (all)
 */
'use strict';

var path = require('path');
var E = require(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'script.js'));

function pickIndices(g, mode, k) {
  var idx = g.hands.map(function (h, i) { return { i: i, p: h.prob }; });
  idx.sort(function (a, b) { return b.p - a.p; });
  return idx.slice(0, k).map(function (x) { return x.i; });
}

function betStrategy(g, strat, rng) {
  var chips = g.chips;
  if (chips <= 0) return;
  var frac = strat.frac == null ? 1 : strat.frac;
  var pool = Math.floor(chips * frac);
  if (pool < 1) return;

  if (strat.kind === 'prop') {
    /* 승률에 비례해 깔기(더치) — 어떤 핸드가 이겨도 회수가 일정해진다 */
    var total = 0, i;
    for (i = 0; i < g.hands.length; i++) total += g.hands[i].prob;
    var left = pool;
    for (i = 0; i < g.hands.length; i++) {
      var want = Math.floor(pool * (g.hands[i].prob / total));
      if (i === g.hands.length - 1) want = left;
      if (want > left) want = left;
      if (want > 0) { E.placeBet(g, i, want); left -= want; }
    }
  } else if (strat.kind === 'diversify') {
    var each = Math.floor(pool / g.hands.length);
    if (each < 1) each = 1;
    for (var i = 0; i < g.hands.length; i++) E.placeBet(g, i, each);
  } else if (strat.kind === 'top') {
    var idx = pickIndices(g, 'top', strat.k);
    var each2 = Math.floor(pool / idx.length);
    for (var j = 0; j < idx.length; j++) E.placeBet(g, idx[j], each2);
  } else if (strat.kind === 'single') {
    var best = pickIndices(g, 'top', 1)[0];
    E.placeBet(g, best, pool);
  } else if (strat.kind === 'random') {
    var r = Math.floor(rng() * g.hands.length);
    E.placeBet(g, r, pool);
  }
}

/* 한 판: 1차 베팅 → 플랍 → (선택) 2차 베팅 → 턴 → (선택) 3차 → 리버 */
function playGame(g, strat, rng) {
  betStrategy(g, strat, rng);
  E.advance(g);
  if (strat.late && strat.late.frac > 0) {
    var idx = pickIndices(g, 'top', strat.late.k || 1);
    var pool = Math.floor(g.chips * strat.late.frac);
    var each = Math.floor(pool / idx.length);
    for (var i = 0; i < idx.length; i++) E.placeBet(g, idx[i], each);
  }
  E.advance(g);
  if (strat.last && strat.last.frac > 0) {
    var idx3 = pickIndices(g, 'top', strat.last.k || 1);
    var pool3 = Math.floor(g.chips * strat.last.frac);
    var each3 = Math.floor(pool3 / idx3.length);
    for (var j = 0; j < idx3.length; j++) E.placeBet(g, idx3[j], each3);
  }
  E.advance(g);
  return g.stage === 4;
}

function runOne(strat, seed, difficulty, samples) {
  var rng = E.mulberry32(E.hashSeed('sim' + seed));
  var g = E.createGame({ difficulty: difficulty || 'normal', seed: seed, samples: samples || 2500 });
  var games = 0;
  var guard = 0;
  while (guard++ < 500) {
    if (g.status === 'bankrupt') return { status: 'bankrupt', chips: g.chips, set: g.setIndex, games: games };
    if (g.status === 'cleared') return { status: 'cleared', chips: g.chips, set: g.setIndex, games: games };
    if (g.status === 'setcleared') {
      E.repaySet(g);
      continue;
    }
    if (g.stage === 4) { E.nextGame(g); games++; continue; }
    if (g.chips <= 0) {
      /* 칩이 없으면 그냥 넘긴다 */
      E.advance(g); E.advance(g); E.advance(g);
      continue;
    }
    playGame(g, strat, rng);
    games++;
    var nx = E.nextGame(g);
    if (!nx) return { status: 'error', chips: g.chips, set: g.setIndex, games: games };
  }
  return { status: 'timeout', chips: g.chips, set: g.setIndex, games: games };
}

function run(strat, opts) {
  opts = opts || {};
  var n = opts.runs || 200;
  var start = opts.start || 1000;
  var res = { cleared: 0, bankrupt: 0, other: 0, chips: [], reached: [] };
  for (var i = 0; i < n; i++) {
    var r = runOne(strat, i + 1, opts.difficulty, opts.samples);
    if (r.status === 'cleared') { res.cleared++; res.chips.push(r.chips); }
    else if (r.status === 'bankrupt') res.bankrupt++;
    else res.other++;
    res.reached.push(r.set);
  }
  res.runs = n;
  res.avgSet = res.reached.reduce(function (a, b) { return a + b; }, 0) / n;
  res.avgChips = res.chips.length
    ? res.chips.reduce(function (a, b) { return a + b; }, 0) / res.chips.length : 0;
  return res;
}

module.exports = { run: run, runOne: runOne, playGame: playGame };

if (require.main === module) {
  var strategies = [
    ['승률비례 더치 100%', { kind: 'prop', frac: 1 }],
    ['승률비례 더치 70%', { kind: 'prop', frac: 0.7 }],
    ['전부 분산 (올인)', { kind: 'diversify', frac: 1 }],
    ['60% 분산', { kind: 'diversify', frac: 0.6 }],
    ['35% 분산', { kind: 'diversify', frac: 0.35 }],
    ['상위2 50%', { kind: 'top', k: 2, frac: 0.5 }],
    ['상위2 100%', { kind: 'top', k: 2, frac: 1 }],
    ['최고승률 100%', { kind: 'single', frac: 1 }],
    ['분산 + 2차/3차 추격', { kind: 'diversify', frac: 0.7, late: { frac: 0.5, k: 1 }, last: { frac: 0.5, k: 1 } }],
    ['무작위 100%', { kind: 'random', frac: 1 }]
  ];
  var arg = process.argv[2] || 'normal';
  var modes = arg === 'all' ? ['easy', 'normal4', 'normal', 'hell'] : [arg];
  var base = process.argv[3] ? Number(process.argv[3]) : null;
  var growth = process.argv[4] ? Number(process.argv[4]) : null;
  if (base || growth) E.configure({ repayBase: base, repayGrowth: growth });
  var runs = process.argv[5] ? Number(process.argv[5]) : 60;
  modes.forEach(function (mode) {
    var label = (E.DIFFICULTIES[mode] ? E.DIFFICULTIES[mode].label + '(' + E.DIFFICULTIES[mode].hands + '쌍)' : mode);
    console.log('\n난이도: ' + mode + ' ' + label + ' · 시작 ' + E.START_CHIPS + '칩');
    console.log('상환표: ' + E.repaymentSchedule().join(' → ') + '  (총 ' + E.totalDebt() + ')');
    console.log('단계별 배당: 1차 ' + E.ODDS_RETURN[1] + '/상한 ' + E.ODDS_CAP[1] + ' · 2차 ' + E.ODDS_RETURN[2] + '/상한 ' + E.ODDS_CAP[2] + ' · 3차 ' + E.ODDS_RETURN[3] + '/상한 ' + E.ODDS_CAP[3]);
    strategies.forEach(function (s) {
      var t = Date.now();
      var r = run(s[1], { runs: runs, difficulty: mode });
      console.log('[' + s[0] + '] 완주 ' + r.cleared + '/' + r.runs +
        ' (' + Math.round(r.cleared / r.runs * 100) + '%) · 평균 도달 세트 ' + r.avgSet.toFixed(1) +
        ' · 완주 평균 잔고 ' + Math.round(r.avgChips) + ' · ' + (Date.now() - t) + 'ms');
    });
  });
}
