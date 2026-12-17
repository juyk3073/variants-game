/* 언더그라운드 투기장 베터 — 밸런스 시뮬레이터 v3 (4강 토너먼트 · 1승/2승 배당)
 * 실행: node tests/arena-balance-sim.js [게임수]
 *
 * 전략
 *   passive  : 한 칩도 걸지 않는다 (관망)
 *   favorite : 1승 배당이 가장 낮은(대중 인기 1위) 선수에 칩의 25%
 *   reader   : 공개 단서 + 산 첩보로 4명의 1승·2승 확률을 추정해 켈리 분산 베팅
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
function fameGuess(label) {
  if (/전설/.test(label)) return 0.32;
  if (/인기/.test(label)) return 0.16;
  if (/무명/.test(label)) return -0.02;
  return -0.26;
}

/* 켈리: 8개 시장(4명 × 1승/2승)의 기대 엣지를 칩 비율로 바꾼다. */
function kellyBets(pAdv, pChamp, oddsAdv, oddsChamp, chips, cap, frac) {
  var raw = [], total = 0, i;
  for (i = 0; i < 4; i++) {
    var a = frac * (pAdv[i] * oddsAdv[i] - 1) / (oddsAdv[i] - 1);
    var c = frac * (pChamp[i] * oddsChamp[i] - 1) / (oddsChamp[i] - 1);
    raw.push({ i: i, m: 'advance', f: a > 0.008 ? a : 0 });
    raw.push({ i: i, m: 'champion', f: c > 0.008 ? c : 0 });
    if (a > 0.008) total += a;
    if (c > 0.008) total += c;
  }
  if (total <= 0) return {};
  var scale = Math.min(1, cap / total);
  var out = {}, sum = 0;
  raw.forEach(function (b) {
    if (!b.f) return;
    var amt = Math.floor(chips * b.f * scale);
    if (amt < 1) return;
    var id = 'c' + (b.i + 1);
    if (!out[id]) out[id] = { advance: 0, champion: 0 };
    out[id][b.m] = amt;
    sum += amt;
  });
  return sum ? out : {};
}

var READER = { T: 0.42, frac: 0.70, cap: 0.40, buy: 2, wq: 0.9 };
function setReader(o) {
  if (!o) return;
  ['T', 'frac', 'cap', 'buy', 'wq'].forEach(function (k) { if (o[k] != null) READER[k] = o[k]; });
}

var strategies = {
  passive: function () { return {}; },

  favorite: function (g) {
    var cs = g.roundState.contenders.slice().sort(function (a, b) { return a.oddsAdvance - b.oddsAdvance; });
    var amt = Math.floor(g.chips * 0.25);
    if (amt < 1) return {};
    var o = {};
    o[cs[0].id] = { advance: amt, champion: 0 };
    return o;
  },

  reader: function (g) {
    var r = g.roundState;
    function est(c) {
      var s = baseGuess(c.record) * 0.9 + fameGuess(c.fameLabel) * 0.7;
      c.clues.forEach(function (cl) { s += cl.w * READER.wq; });
      if (c.hidden.revealed) s += c.hidden.w * READER.wq;
      return s;
    }
    // 정보가 승부를 가를 접전부터 첩보를 산다(비용 관리).
    var order = r.contenders.slice().sort(function (a, b) {
      return Math.abs(a.qAdvance - 0.5) - Math.abs(b.qAdvance - 0.5);
    });
    order.slice(0, READER.buy).forEach(function (c) {
      if (!c.hidden.revealed && g.chips > g.difficulty.intel * 1.6) E.buyIntel(g, c.id);
    });

    var scores = r.contenders.map(est);
    var br = E.bracketProbs(scores, READER.T);
    var oddsAdv = r.contenders.map(function (c) { return c.oddsAdvance; });
    var oddsChamp = r.contenders.map(function (c) { return c.oddsChampion; });
    return kellyBets(br.adv, br.champ, oddsAdv, oddsChamp, g.chips, READER.cap, READER.frac);
  },

  oracle: function (g) {
    var r = g.roundState;
    return kellyBets(
      r.contenders.map(function (c) { return c.pAdvance; }),
      r.contenders.map(function (c) { return c.pChampion; }),
      r.contenders.map(function (c) { return c.oddsAdvance; }),
      r.contenders.map(function (c) { return c.oddsChampion; }),
      g.chips, 0.9, 1
    );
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
  use(engine);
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

function use(engine) { if (engine) E = engine; return E; }

module.exports = { run: run, strategies: strategies, playOne: playOne, setReader: setReader, use: use };

if (require.main === module) {
  var N = parseInt(process.argv[2], 10) || 2000;
  function fmt(x) { return (x * 100).toFixed(1).padStart(5) + '%'; }
  function num(v) { return Math.round(v).toLocaleString('en-US'); }

  console.log('게임 수: ' + N + ' / 난이도별 10라운드 × 3경기 · 상환 전략 lockin');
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
  console.log('\n※ reader + lockin(단서 읽기·1승/2승 분산 베팅·중간 상환)이 밸런스 기준선.');
}
