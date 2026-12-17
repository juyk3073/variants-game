/* 언더그라운드 투기장 베터 — 밸런스 시뮬레이터
 * 실행: node tests/arena-balance-sim.js [게임수]
 * 전략별로 10라운드를 돌려 청산 성공률과 최종 순이익 분포를 본다.
 * require하면 run(E, difficultyId, strategyName, N)을 내보낸다(튜닝 스크립트용).
 */
'use strict';

var path = require('path');
var E = require(path.join(__dirname, '..', 'docs', 'arena-bettor', 'script.js'));

function baseGuess(record) {
  if (/14승|11승/.test(record)) return 0.36;
  if (/9승|8승/.test(record)) return 0.2;
  if (/6승 6패|7승 7패/.test(record)) return 0;
  if (/4승|5승 9패/.test(record)) return -0.2;
  return -0.36;
}

function kellyBets(estimates, oddsList, chips, cap, frac) {
  var bets = {}, total = 0, i;
  frac = frac == null ? 1 : frac;
  for (i = 0; i < estimates.length; i++) {
    var p = estimates[i], o = oddsList[i];
    var f = frac * (p * o - 1) / (o - 1);
    if (f > 0.01) { bets[i] = f; total += f; }
  }
  if (total <= 0) return {};
  var scale = Math.min(1, cap / total);
  var out = {}, sum = 0;
  for (var k in bets) {
    var amt = Math.floor(chips * bets[k] * scale);
    if (amt >= 1) { out[k] = amt; sum += amt; }
  }
  if (!sum) return {};
  return out;
}

var READER = { T: 0.45, frac: 0.6, cap: 0.5 };
function setReader(o) { if (o.T) READER.T = o.T; if (o.frac) READER.frac = o.frac; if (o.cap) READER.cap = o.cap; }

var strategies = {
  passive: function () { return {}; },

  favorite: function (g) {
    var cs = g.roundState.contenders.slice().sort(function (a, b) { return a.odds - b.odds; });
    var amt = Math.floor(g.chips * 0.25);
    if (amt < 1) return {};
    var o = {}; o[cs[0].id] = amt; return o;
  },

  reader: function (g) {
    var r = g.roundState;
    function prelim(c) {
      var s = baseGuess(c.record) * 0.9;
      c.clues.forEach(function (cl) { if (cl.kind !== 'filler') s += cl.w * 0.9; });
      return s;
    }
    // 정보가 승부를 가를 상위 2명만 첩보를 산다(비용 관리).
    var order = r.contenders.slice().sort(function (a, b) { return prelim(b) - prelim(a); });
    order.slice(0, 2).forEach(function (c) {
      if (!c.hidden.revealed && g.chips > g.difficulty.intel * 1.2) E.buyIntel(g, c.id);
    });
    var est = r.contenders.map(function (c) {
      var s = baseGuess(c.record) * 0.9;
      c.traits.forEach(function (tr) {
        if (tr.kind === 'filler') return;
        var revealed = c.clues.indexOf(tr) >= 0 || c.hidden.revealed;
        if (!revealed) return;
        s += tr.w * 0.9;
      });
      return s;
    });
    var p = E.softMix(est, READER.T, 0.2);
    var odds = r.contenders.map(function (c) { return c.odds; });
    var raw = kellyBets(p, odds, g.chips, READER.cap, READER.frac);
    var bets = {};
    Object.keys(raw).forEach(function (i) { bets[r.contenders[i].id] = raw[i]; });
    return bets;
  },

  // 배당을 사전확률로 삼고, 읽어낸 단서·명성 보정을 얹는 플레이어
  reader2: function (g) {
    var r = g.roundState;
    function visibleEnv(c) {
      var s = 0;
      c.clues.forEach(function (cl) { if (cl.kind !== 'filler') s += cl.w; });
      if (c.hidden.revealed && c.hidden.kind !== 'trap') s += c.hidden.w;
      return s;
    }
    function fameMid(label) {
      if (/전설/.test(label)) return 0.32;
      if (/인기/.test(label)) return 0.16;
      if (/무명/.test(label)) return -0.02;
      return -0.26;
    }
    var order = r.contenders.slice().sort(function (a, b) { return a.odds - b.odds; });
    order.slice(0, 2).forEach(function (c) {
      if (!c.hidden.revealed && g.chips > g.difficulty.intel * 1.2) E.buyIntel(g, c.id);
    });
    var logs = r.contenders.map(function (c) {
      var q = Math.min(0.95, Math.max(0.03, 0.93 / c.odds));
      return Math.log(q) + (visibleEnv(c) - 0.3 * fameMid(c.fameLabel)) / READER.T;
    });
    var mx = Math.max.apply(null, logs);
    var ex = logs.map(function (v) { return Math.exp(v - mx); });
    var sum = ex.reduce(function (a, b) { return a + b; }, 0);
    var p = ex.map(function (v) { return v / sum; });
    var odds = r.contenders.map(function (c) { return c.odds; });
    var raw = kellyBets(p, odds, g.chips, READER.cap, READER.frac);
    var bets = {};
    Object.keys(raw).forEach(function (i) { bets[r.contenders[i].id] = raw[i]; });
    return bets;
  },

  oracle: function (g) {
    var r = g.roundState;
    var p = r.contenders.map(function (c) { return c.p; });
    var odds = r.contenders.map(function (c) { return c.odds; });
    var raw = kellyBets(p, odds, g.chips, 0.8);
    var bets = {};
    Object.keys(raw).forEach(function (i) { bets[r.contenders[i].id] = raw[i]; });
    return bets;
  }
};

function playOne(diffId, stratName, seedNo) {
  var g = E.createGame({ mode: 'free', difficulty: diffId, seed: 'sim-' + diffId + '-' + stratName + '-' + seedNo });
  var strat = strategies[stratName];
  while (g.status === 'playing' && g.round <= E.ROUNDS) {
    E.resolveRound(g, strat(g));
    if (g.status !== 'playing') break;
    if (g.chips > g.debt * 1.15 && g.chips - g.debt > 0) {
      var pay = Math.floor((g.chips - g.debt * 0.6) * 0.5);
      if (pay > 0) E.repayDebt(g, pay);
    }
    if (g.round === E.ROUNDS) { E.settle(g); break; }
    E.nextRound(g);
  }
  if (g.status !== 'settled') E.settle(g);
  return { cleared: g.cleared, profit: g.profit, chips: g.chips, bankrupt: g.endReason === 'bankrupt' };
}

function run(engine, diffId, stratName, n) {
  var cleared = 0, bankrupt = 0, profits = [], i;
  for (i = 0; i < n; i++) {
    var res = playOne(diffId, stratName, i);
    if (res.cleared) cleared++;
    if (res.bankrupt) bankrupt++;
    profits.push(res.profit);
  }
  profits.sort(function (a, b) { return a - b; });
  return {
    rate: cleared / n,
    bankrupt: bankrupt / n,
    median: profits[Math.floor(n / 2)],
    p90: profits[Math.floor(n * 0.9)],
    p10: profits[Math.floor(n * 0.1)]
  };
}

module.exports = { run: run, strategies: strategies, playOne: playOne, setReader: setReader };

if (require.main === module) {
  var N = parseInt(process.argv[2], 10) || 2000;
  function fmt(x) { return (x * 100).toFixed(1).padStart(5) + '%'; }
  function num(v) { return Math.round(v).toLocaleString('en-US'); }

  console.log('게임 수: ' + N + ' / 난이도별 10라운드');
  console.log('전략          난이도  청산성공  파산율   중위순이익   하위10%   상위10%');
  console.log('----------------------------------------------------------------------');
  ['easy', 'normal', 'hell'].forEach(function (d) {
    ['passive', 'favorite', 'reader', 'oracle'].forEach(function (s) {
      var r = run(E, d, s, N);
      console.log(
        s.padEnd(13) + d.padEnd(8) + fmt(r.rate) + '  ' + fmt(r.bankrupt) +
        '  ' + num(r.median).padStart(10) + '  ' + num(r.p10).padStart(9) + '  ' + num(r.p90).padStart(9)
      );
    });
    console.log('');
  });
}
