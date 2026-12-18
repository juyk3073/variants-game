/* 홀덤 다중 핸드 베팅 — 잔고 시뮬레이터
 * 전략별로 10세트(50게임)를 돌려 완주율·최종 칩 분포를 본다.
 * 실행: node tests/holdem-balance-sim.js [easy|normal4|normal|hell|all] [상환기본] [성장률] [실행수]
 *   v9: 쉬움 2쌍 · 어려움 6쌍 · 매우 어려움 9쌍 세 난이도 모두 검증 (all)
 *   v17: 4쌍(normal4, 보통) 추가 — 2·4·6·9쌍 네 난이도 모두 검증 (all)
 *   v19: 한 판 베팅 핸드 상한 maxBetHands = floor(n/2) 규칙 반영 —
 *        더치·분산 봇도 상한 안에서만 베팅한다(2쌍 1 · 4쌍 2 · 6쌍 3 · 9쌍 4).
 *        전략을 '승률 상위 K핸드 비례 더치/분산'과 '상위 핸드 집중 + 2·3차 추격'으로 나눴다.
 */
'use strict';

var path = require('path');
var E = require(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'script.js'));

function aliveIndices(g) {
  var cur = g.stage;
  var out = [];
  for (var i = 0; i < g.hands.length; i++) {
    if ((g.hands[i].odds[cur - 1] || 0) > 1) out.push(i);
  }
  return out;
}

/* 승률 내림차순 상위 k개 — 살아 있는(배율 > 1) 핸드만 고른다. */
function topIndices(g, k) {
  var alive = aliveIndices(g);
  alive.sort(function (a, b) { return g.hands[b].prob - g.hands[a].prob; });
  return alive.slice(0, Math.max(0, k));
}

function betList(g, indices, pool, mode) {
  if (!indices.length || pool < 1) return;
  var i, left = pool;
  if (mode === 'prop') {
    var total = 0;
    for (i = 0; i < indices.length; i++) total += g.hands[indices[i]].prob;
    if (!(total > 0)) return;
    for (i = 0; i < indices.length; i++) {
      var want = i === indices.length - 1
        ? left
        : Math.floor(pool * (g.hands[indices[i]].prob / total));
      if (want > left) want = left;
      if (want > 0) { E.placeBet(g, indices[i], want); left -= want; }
    }
  } else {
    var each = Math.floor(pool / indices.length);
    if (each < 1) each = 1;
    for (i = 0; i < indices.length; i++) {
      var amt = i === indices.length - 1 ? left : each;
      if (amt > left) amt = left;
      if (amt > 0) { E.placeBet(g, indices[i], amt); left -= amt; }
    }
  }
}

/* 선택한 상위 핸드 중 minProb 이상인 것만 추린다(상황에 따른 추격). */
function chaseIndices(g, k, minProb) {
  var idx = topIndices(g, k);
  return idx.filter(function (i) { return g.hands[i].prob >= (minProb || 0); });
}

function betStrategy(g, strat, rng) {
  var chips = g.chips;
  if (chips <= 0) return;
  var frac = strat.frac == null ? 1 : strat.frac;
  var pool = Math.floor(chips * frac);
  if (pool < 1) return;
  var cap = E.maxBetHands(g.hands.length);
  var k = Math.min(strat.k || cap, cap);

  if (strat.kind === 'prop') {
    /* 승률비례 더치 — 상한(전체의 50%) 안의 승률 상위 핸드에 승률 비례로 깐다 */
    betList(g, topIndices(g, k), pool, 'prop');
  } else if (strat.kind === 'diversify') {
    /* 단순 분산 — 상한 안의 승률 상위 핸드에 똑같이 나눠 건다 */
    betList(g, topIndices(g, k), pool, 'even');
  } else if (strat.kind === 'top') {
    betList(g, topIndices(g, k), pool, 'even');
  } else if (strat.kind === 'single') {
    var best = topIndices(g, 1);
    betList(g, best, pool, 'even');
  } else if (strat.kind === 'random') {
    var alive = aliveIndices(g);
    if (!alive.length) return;
    var r = alive[Math.floor(rng() * alive.length)];
    E.placeBet(g, r, pool);
  }
}

/* 상위 핸드 집중 + 상황(기대 회수 > 1)에 따른 켈리 베팅.
 * [확률]은 시뮬레이터의 오라클(에이전트가 실제 카드 대신 승률을 본다고 가정)로,
 * 화면에 노출되지 않는 승률(h.prob)을 참조해 '상황이 좋을 때만' 건다.
 *   - 현재 배당 o와 승률 p의 기대 회수 p×o가 evMin 이상일 때만 후보로 삼고
 *   - 승률 상위(기대 회수 최상위) 핸드에 켈리 비율 f=(p·o-1)/(o-1)의 kellyMult배
 *     (최대 maxFrac)를 베팅한다. 1차는 반환 계수가 1 미만이라 대부분 건너뛰고
 *     2·3차에서 하한 배당이 승률을 이길 만큼 높을 때만 추격한다. */
function kellyBet(g, cfg) {
  if (!cfg) return 0;
  var cur = g.stage;
  var alive = aliveIndices(g);
  if (!alive.length) return 0;
  var cand = alive.map(function (i) {
    var h = g.hands[i], o = h.odds[cur - 1], p = h.prob;
    return { i: i, p: p, o: o, ev: p * o };
  }).filter(function (x) { return x.ev >= (cfg.evMin || 1.0); })
    .sort(function (a, b) { return b.ev - a.ev; });
  if (!cand.length) return 0;
  var take = cand.slice(0, cfg.k || 1);
  var total = 0;
  for (var t = 0; t < take.length; t++) {
    var x = take[t];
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

/* 한 판: 1차 베팅 → 플랍 → (선택) 2차 베팅 → 턴 → (선택) 3차 → 리버 */
function playGame(g, strat, rng) {
  if (strat.kind === 'smart') {
    kellyBet(g, strat.first);
    E.advance(g);
    if (!g.decidedEarly) kellyBet(g, strat.late);
    E.advance(g);
    if (!g.decidedEarly) kellyBet(g, strat.last);
    E.advance(g);
    return g.stage === 4;
  }
  betStrategy(g, strat, rng);
  E.advance(g);
  if (strat.late && strat.late.frac > 0 && !g.decidedEarly) {
    var idx = chaseIndices(g, strat.late.k || 1, strat.late.minProb);
    var pool = Math.floor(g.chips * strat.late.frac);
    if (idx.length && pool > 0) betList(g, idx, pool, strat.late.mode || 'even');
  }
  E.advance(g);
  if (strat.last && strat.last.frac > 0 && !g.decidedEarly) {
    var idx3 = chaseIndices(g, strat.last.k || 1, strat.last.minProb);
    var pool3 = Math.floor(g.chips * strat.last.frac);
    if (idx3.length && pool3 > 0) betList(g, idx3, pool3, strat.last.mode || 'even');
  }
  E.advance(g);
  return g.stage === 4;
}

function runOne(strat, seed, difficulty, samples) {
  var rng = E.mulberry32(E.hashSeed('sim' + seed));
  var g = E.createGame({ difficulty: difficulty || 'normal', seed: seed, samples: samples || 2500 });
  var games = 0;
  var guard = 0;
  while (guard++ < 800) {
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

var STRATEGIES = [
  /* 단순 분산·더치(상한 안에서) — 수학적 기대수익이 음수라 완주 100%가 되면 안 된다 */
  ['승률비례 더치(상위K) 100%', { kind: 'prop', frac: 1 }],
  ['승률비례 더치(상위K) 70%', { kind: 'prop', frac: 0.7 }],
  ['전부 분산(상위K, 올인)', { kind: 'diversify', frac: 1 }],
  ['60% 분산(상위K)', { kind: 'diversify', frac: 0.6 }],
  ['무작위 100%', { kind: 'random', frac: 1 }],
  /* 승률 상위 핸드 집중(조건 없이 매번) — 1차 계수 1 미만이라 대부분 무너진다 */
  ['최고승률 집중 100%', { kind: 'single', frac: 1 }],
  ['최고승률 집중 50%', { kind: 'single', frac: 0.5 }],
  ['상위2 집중 100%', { kind: 'top', k: 2, frac: 1 }],
  /* 승률 상위 핸드 집중 + 상황에 따른 2·3차 추격 — 단계별 반환 계수와 하한 배당이
   * 승률을 이길 때(기대 회수 > 1)만 켈리 비율로 추격한다. */
  ['상위 핸드 집중 + 조건부 2·3차 추격', {
    kind: 'smart',
    first: { evMin: 1.0, k: 1, kellyMult: 0.6, maxFrac: 0.5 },
    late:  { evMin: 1.0, k: 1, kellyMult: 0.6, maxFrac: 0.5 },
    last:  { evMin: 1.0, k: 1, kellyMult: 0.7, maxFrac: 0.6 }
  }],
  ['상위 핸드 집중 + 보수적 2·3차 추격', {
    kind: 'smart',
    first: { evMin: 1.02, k: 1, kellyMult: 0.6, maxFrac: 0.5 },
    late:  { evMin: 1.02, k: 1, kellyMult: 0.6, maxFrac: 0.5 },
    last:  { evMin: 1.04, k: 1, kellyMult: 0.7, maxFrac: 0.6 }
  }]
];

module.exports = { run: run, runOne: runOne, playGame: playGame, STRATEGIES: STRATEGIES, betStrategy: betStrategy };

if (require.main === module) {
  var arg = process.argv[2] || 'normal';
  var modes = arg === 'all' ? ['easy', 'normal4', 'normal', 'hell'] : [arg];
  var base = process.argv[3] ? Number(process.argv[3]) : null;
  var growth = process.argv[4] ? Number(process.argv[4]) : null;
  if (base || growth) E.configure({ repayBase: base, repayGrowth: growth });
  var runs = process.argv[5] ? Number(process.argv[5]) : 60;
  modes.forEach(function (mode) {
    var label = (E.DIFFICULTIES[mode] ? E.DIFFICULTIES[mode].label + '(' + E.DIFFICULTIES[mode].hands + '쌍)' : mode);
    var mh = E.maxBetHands(E.DIFFICULTIES[mode] ? E.DIFFICULTIES[mode].hands : 0);
    console.log('\n난이도: ' + mode + ' ' + label + ' · 시작 ' + E.START_CHIPS + '칩 · 한 판 베팅 상한 ' + mh + '핸드');
    console.log('상환표: ' + E.repaymentSchedule().join(' → ') + '  (총 ' + E.totalDebt() + ')');
    console.log('단계별 배당: 1차 ' + E.ODDS_RETURN[1] + '/하한 ' + E.ODDS_FLOOR[1] + '/상한 ' + E.ODDS_CAP[1] +
      ' · 2차 ' + E.ODDS_RETURN[2] + '/하한 ' + E.ODDS_FLOOR[2] + '/상한 ' + E.ODDS_CAP[2] +
      ' · 3차 ' + E.ODDS_RETURN[3] + '/하한 ' + E.ODDS_FLOOR[3] + '/상한 ' + E.ODDS_CAP[3] +
      ' · 간격 ' + E.ODDS_GAP.slice(1).join('/'));
    STRATEGIES.forEach(function (s) {
      var t = Date.now();
      var r = run(s[1], { runs: runs, difficulty: mode });
      console.log('[' + s[0] + '] 완주 ' + r.cleared + '/' + r.runs +
        ' (' + Math.round(r.cleared / r.runs * 100) + '%) · 평균 도달 세트 ' + r.avgSet.toFixed(1) +
        ' · 완주 평균 잔고 ' + Math.round(r.avgChips) + ' · ' + (Date.now() - t) + 'ms');
    });
  });
}
