/* 언더그라운드 투기장 베터 — 밸런스 시뮬레이터 v2
 * 실행: node tests/arena-balance-sim.js [게임수]
 *
 * 전략
 *   passive  : 한 칩도 걸지 않는다 (관망)
 *   favorite : 최저 배당(인기마)에 칩의 25%
 *   reader   : 공개 단서 + 산 첩보로 상위 2명을 읽고 켈리 분산 베팅
 *   oracle   : 실제 승률을 아는 반칙 플레이(상한선 확인용)
 *
 * 상환 정책(mode)
 *   lockin  : 빚보다 칩이 많아지면 빚을 전부 갚아 이익을 확정하고, 이후 관망한다.
 *             (요구 밸런스 기준: 단서를 읽고 과감하게 베팅 + 중간 상환을 잘 쓰는 플레이)
 *   norepay : 상환하지 않는다.
 *   soft    : 흑자 구간에서만 일부 상환.
 *
 * require하면 run(E, difficultyId, strategyName, N[, mode])을 내보낸다(튜닝 스크립트용).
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
      c.clues.forEach(function (cl) { s += cl.w * 0.9; });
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

// 빚을 갚아 이익을 확정한다. 남은 칩은 첩보비 두 번 몫은 남긴다.
function settleDebt(g, mode, locked) {
  if (mode === 'norepay') return locked;
  var reserve = Math.max(g.difficulty.intel * 2, 40);
  if (g.chips > g.debt) {
    var pay = Math.floor(Math.min(g.debt, g.chips - reserve));
    if (pay > 0) E.repayDebt(g, pay);
    if (mode === 'lockin' && g.debt <= 0) return true;   // 확정 후 관망
  } else if (mode === 'soft' && g.chips > g.debt * 0.7) {
    var trim2 = Math.floor((g.chips - g.debt * 0.5) * 0.4);
    if (trim2 > 0) E.repayDebt(g, trim2);
  }
  return locked;
}

function playOne(diffId, stratName, seedNo, mode) {
  mode = mode || 'lockin';
  var g = E.createGame({ mode: 'free', difficulty: diffId, seed: 'sim-' + diffId + '-' + stratName + '-' + seedNo });
  var strat = strategies[stratName];
  var locked = false;
  while (g.status === 'playing' && g.round <= E.ROUNDS) {
    E.resolveRound(g, locked ? {} : strat(g));
    if (g.status !== 'playing') break;
    locked = settleDebt(g, mode, locked);
    if (g.round === E.ROUNDS) { E.settle(g); break; }
    E.nextRound(g);
  }
  if (g.status !== 'settled') E.settle(g);
  return { cleared: g.cleared, profit: g.profit, chips: g.chips, debt: g.debt, bankrupt: g.endReason === 'bankrupt' };
}

function run(engine, diffId, stratName, n, mode) {
  var cleared = 0, bankrupt = 0, profits = [], i;
  for (i = 0; i < n; i++) {
    var res = playOne(diffId, stratName, i, mode);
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

  console.log('게임 수: ' + N + ' / 난이도별 10라운드 · 상환 전략 lockin');
  ['easy', 'normal', 'hell'].forEach(function (d) {
    var diff = E.getDifficulty(d);
    console.log('\n[' + diff.label + '] ' + diff.name + ' · 칩 ' + num(diff.chips) + ' / 빚 ' + num(diff.debt) +
      ' / 라운드 이자 ' + Math.round(diff.rate * 100) + '% 복리 / 첩보 ' + diff.intel + '칩');
    console.log('전략          청산성공  파산율   중위순이익   하위10%   상위10%');
    ['passive', 'favorite', 'reader', 'oracle'].forEach(function (s) {
      var r = run(E, d, s, N);
      console.log(
        s.padEnd(13) + fmt(r.rate) + '  ' + fmt(r.bankrupt) +
        '  ' + num(r.median).padStart(10) + '  ' + num(r.p10).padStart(9) + '  ' + num(r.p90).padStart(9)
      );
    });
  });
  console.log('\n※ reader + lockin(단서 읽기·분산 베팅·중간 상환)이 밸런스 기준선.');
}
