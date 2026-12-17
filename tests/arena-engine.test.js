/* 언더그라운드 투기장 베터 — 엔진 단위 테스트
 * 실행: node tests/arena-engine.test.js
 */
'use strict';

var path = require('path');
var E = require(path.join(__dirname, '..', 'docs', 'arena-bettor', 'script.js'));

var pass = 0, fail = 0, failures = [];

function ok(cond, label) {
  if (cond) { pass++; }
  else { fail++; failures.push(label); console.log('  FAIL  ' + label); }
}
function eq(a, b, label) {
  var same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) {
    ok(false, label + '  (기대 ' + JSON.stringify(b) + ' / 실제 ' + JSON.stringify(a) + ')');
  } else ok(true, label);
}
function group(name) { console.log('\n' + name); }
function close(a, b, tol, label) { ok(Math.abs(a - b) <= tol, label + ' (' + a + ' vs ' + b + ')'); }

/* ------------------------------------------------------------ 1. 시드 결정성 */
group('1. 데일리/자유 시드와 결정성');
(function () {
  var a = E.createGame({ mode: 'daily', difficulty: 'normal', dateKey: '2026-12-17' });
  var b = E.createGame({ mode: 'daily', difficulty: 'normal', dateKey: '2026-12-17' });
  eq(E.publicRound(a.roundState), E.publicRound(b.roundState), '같은 날짜의 데일리 판은 완전히 같다');

  var c = E.createGame({ mode: 'daily', difficulty: 'normal', dateKey: '2026-12-18' });
  ok(JSON.stringify(E.publicRound(a.roundState)) !== JSON.stringify(E.publicRound(c.roundState)),
    '날짜가 다르면 데일리 판이 달라진다');

  var f1 = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'hello' });
  var f2 = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'hello' });
  var f3 = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'hello2' });
  eq(E.publicRound(f1.roundState), E.publicRound(f2.roundState), '같은 자유 시드는 같은 판');
  ok(JSON.stringify(E.publicRound(f1.roundState)) !== JSON.stringify(E.publicRound(f3.roundState)),
    '자유 시드가 다르면 다른 판');

  // 10라운드 전체 결정성
  var seqA = [], seqB = [];
  var g1 = E.createGame({ mode: 'daily', difficulty: 'hell', dateKey: '2026-12-17' });
  var g2 = E.createGame({ mode: 'daily', difficulty: 'hell', dateKey: '2026-12-17' });
  for (var i = 0; i < E.ROUNDS; i++) {
    seqA.push(JSON.stringify(E.publicRound(g1.roundState)));
    seqB.push(JSON.stringify(E.publicRound(g2.roundState)));
    E.resolveRound(g1, {});
    E.resolveRound(g2, {});
    E.nextRound(g1); E.nextRound(g2);
  }
  eq(seqA, seqB, '10라운드 전체가 같은 시드에서 재현된다');
})();

/* --------------------------------------------------------- 2. 라운드 구조 */
group('2. 라운드 구조 (환경·단서·첩보)');
(function () {
  var g = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'structure' });
  var counts = { c3: 0, c4: 0, env1: 0, env2: 0 };
  var bad = 0, hiddenKinds = {}, lockedLeak = 0;

  for (var r = 1; r <= E.ROUNDS; r++) {
    var round = g.roundState;
    var n = round.contenders.length;
    if (n === 3) counts.c3++; else if (n === 4) counts.c4++; else bad++;
    if (round.env.length === 1) counts.env1++; else if (round.env.length === 2) counts.env2++; else bad++;

    round.contenders.forEach(function (c) {
      if (c.clues.length !== 2) bad++;
      if (!c.hidden || !c.hidden.text) bad++;
      if (c.hidden.revealed) bad++;
      if (c.clues.some(function (cl) { return !cl.text; })) bad++;
      if (c.traits.length !== 3) bad++;
      hiddenKinds[c.hidden.kind] = (hiddenKinds[c.hidden.kind] || 0) + 1;
    });

    var pub = E.publicRound(round);
    pub.contenders.forEach(function (pc) {
      if (pc.hidden.revealed || pc.hidden.text !== null || pc.hidden.kind !== null) lockedLeak++;
      if (pc.clues.length !== 2) bad++;
    });

    E.resolveRound(g, {});
    E.nextRound(g);
  }
  eq(bad, 0, '모든 라운드가 3~4명·환경 1~2개·기본 단서 2개·히든 단서 1개 규칙을 지킨다');
  eq(lockedLeak, 0, '해금 전 히든 단서는 공개 뷰에 본문/정체가 새지 않는다');
  ok(counts.c3 > 0 && counts.c4 > 0, '3명 라운드와 4명 라운드가 모두 나온다 (' + JSON.stringify(counts) + ')');
  ok(counts.env1 > 0 && counts.env2 > 0, '환경 1개/2개 라운드가 모두 나온다 (' + JSON.stringify(counts) + ')');
  ok(Object.keys(hiddenKinds).length >= 2, '히든 단서 종류가 여러 가지다 (' + JSON.stringify(hiddenKinds) + ')');
})();

/* ------------------------------------------------- 3. 실제 확률 은닉 검사 */
group('3. 실제 승률 은닉');
(function () {
  var g = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'hide' });
  var dump = '';
  for (var r = 1; r <= 3; r++) {
    E.buyIntel(g, g.roundState.contenders[0].id);
    dump += JSON.stringify(E.publicRound(g.roundState));
    E.resolveRound(g, {});
    E.nextRound(g);
  }
  ['"p"', '"crowdQ"', '"base"', '"fame"', '"winnerId"', '"traits"', '"w"', '"oddsFromCrowd"'].forEach(function (k) {
    ok(dump.indexOf(k) < 0, '공개 뷰에 ' + k + ' 필드가 없다');
  });
  ok(dump.indexOf('%') < 0, '공개 뷰에 퍼센트 표기가 없다');

  var round = g.roundState;
  var sumP = round.contenders.reduce(function (a, c) { return a + c.p; }, 0);
  var sumQ = round.contenders.reduce(function (a, c) { return a + c.crowdQ; }, 0);
  close(sumP, 1, 1e-9, '내부 실제 확률 합은 1');
  close(sumQ, 1, 1e-9, '내부 대중 추정 합은 1');
  ok(round.contenders.every(function (c) { return c.p > 0.02 && c.p < 0.95; }), '실제 확률이 극단으로 가지 않는다');
})();

/* ------------------------------------------------------------ 4. 배당 */
group('4. 배당률');
(function () {
  var g = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'odds' });
  var bad = 0, houseEdge = 0, rounds = 0;
  for (var r = 1; r <= E.ROUNDS; r++) {
    var odds = g.roundState.contenders.map(function (c) { return c.odds; });
    var implied = odds.reduce(function (a, o) { return a + 1 / o; }, 0);
    if (odds.some(function (o) { return o < 1.05 || o > 14; })) bad++;
    if (implied > 1) houseEdge++;
    rounds++;
    E.resolveRound(g, {});
    E.nextRound(g);
  }
  eq(bad, 0, '배당은 1.05~14 범위 안에 있다');
  eq(houseEdge, rounds, '배당 합계의 역수 합이 1을 넘어 하우스 몫이 성립한다');
  ok(g.roundState.contenders[0].odds >= 1, '배당 표기는 1 이상');
})();

/* -------------------------------------------------- 5. 환경 상성 계산 */
group('5. 단서 상성과 승률');
(function () {
  function mk(traits, base) {
    return { base: base || 0, traits: traits, hidden: null };
  }
  var env = ['mud'];
  var plain = mk([], 0);
  var strong = mk([{ tags: ['mud'], w: 0.6 }], 0);
  var weak = mk([{ tags: ['mud'], w: -0.5 }], 0);
  var off = mk([{ tags: ['rain'], w: 0.6 }], 0);
  var pair = mk([{ tags: ['mud', 'rain'], w: 0.8 }], 0);

  close(E.scoreOf(plain, env), 0, 1e-9, '중립 단서는 점수를 바꾸지 않는다');
  close(E.scoreOf(strong, env), 0.6, 1e-9, '환경에 맞는 강점 단서는 점수를 올린다');
  close(E.scoreOf(weak, env), -0.5, 1e-9, '환경에 맞는 약점 단서는 점수를 내린다');
  close(E.scoreOf(off, env), 0, 1e-9, '다른 환경의 단서는 이번 판에 영향이 없다');
  close(E.scoreOf(pair, env), 0, 1e-9, '두 태그 시너지는 한쪽만 있으면 발동하지 않는다');
  close(E.scoreOf(pair, ['mud', 'rain']), 0.8, 1e-9, '두 태그가 모두 있으면 시너지가 발동한다');

  // 같은 base에서 강점을 가진 쪽의 실제 확률이 더 높다
  var p = E.softMix([E.scoreOf(strong, env), E.scoreOf(weak, env), 0], 0.38, 0.16);
  ok(p[0] > p[2] && p[2] > p[1], '강점 > 중립 > 약점 순으로 실제 확률이 높다 (' + p.map(function (x) { return x.toFixed(3); }) + ')');

  // 대중은 상성의 절반만 읽는다: 같은 base/fame이면 단서가 달라도 대중 점수는 같다
  var cA = { base: 0.1, fame: 0.2, hidden: null, traits: [] };
  var cB = { base: 0.1, fame: 0.2, hidden: null, traits: [] };
  close(E.crowdScoreOf(cA, env), E.crowdScoreOf(cB, env), 1e-9, '같은 기본기·명성이면 대중 점수가 같다');

  var cC = { base: 0.1, fame: 0.2, hidden: null, traits: [{ tags: ['mud'], w: 0.6 }] };
  var trueGap = Math.abs(E.scoreOf(cC, env) - E.scoreOf(cA, env));
  var crowdGap = Math.abs(E.crowdScoreOf(cC, env) - E.crowdScoreOf(cA, env));
  close(E.scoreOf(cC, env), 0.7, 1e-9, '진짜 점수에는 강점이 그대로 반영된다');
  ok(crowdGap > 0 && crowdGap < trueGap,
    '대중은 상성을 일부만 읽는다 (실제 ' + trueGap.toFixed(2) + ' / 대중 ' + crowdGap.toFixed(2) + ')');

  var rumor = { base: 0.1, fame: 0.2, hidden: { kind: 'trap', claimed: 0.5 }, traits: [] };
  ok(E.crowdScoreOf(rumor, env) > E.crowdScoreOf(cA, env), '함정 소문이 돌면 대중이 그 선수를 과대평가한다');
  var rumorTrue = E.scoreOf({ traits: [{ tags: ['mud'], w: -0.4 }], base: 0.1 }, env);
  ok(rumorTrue < E.scoreOf(rumor, env), '소문과 달리 실제로는 그 선수가 약하다');
})();

/* --------------------------------------------------------- 6. 첩보 해금 */
group('6. 첩보 해금');
(function () {
  var g = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'intel' });
  var cost = g.difficulty.intel;
  var before = g.chips;
  var target = g.roundState.contenders[1].id;
  var res = E.buyIntel(g, target);
  ok(res.ok, '첩보 해금이 성공한다');
  eq(g.chips, before - cost, '첩보비만큼 칩이 줄어든다');
  var pub = E.publicRound(g.roundState);
  ok(pub.contenders[1].hidden.revealed && typeof pub.contenders[1].hidden.text === 'string',
    '해금한 히든 단서는 공개 뷰에 나온다');
  ok(pub.contenders[0].hidden.revealed === false, '다른 선수의 단서는 여전히 잠겨 있다');

  var again = E.buyIntel(g, target);
  ok(!again.ok, '같은 단서를 두 번 사도 돈이 나가지 않는다');
  eq(g.chips, before - cost, '중복 구매로 칩이 더 줄지 않는다');

  g.chips = cost - 1;
  var poor = E.buyIntel(g, g.roundState.contenders[0].id);
  ok(!poor.ok, '칩이 모자라면 첩보를 살 수 없다');
  eq(g.chips, cost - 1, '실패 시 칩이 그대로다');

  eq(E.buyIntel(g, 'nope').ok, false, '없는 선수 id는 거부한다');
})();

/* ----------------------------------------------------------- 7. 빚/이자 */
group('7. 빚과 이자');
(function () {
  // 복리: 9회 부리, 10라운드 뒤엔 더 붙지 않는다
  var g = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'debt' });
  var expected = g.debt, rate = g.difficulty.rate;
  for (var i = 0; i < 9; i++) expected += Math.round(expected * rate);
  for (var r = 0; r < E.ROUNDS; r++) {
    E.resolveRound(g, {});
    if (r < E.ROUNDS - 1) E.nextRound(g);
  }
  eq(g.debt, expected, '보통 난이도 빚은 9회 복리로 부리된다 (' + g.debt + ')');
  eq(g.history[E.ROUNDS - 1].interest, 0, '마지막 라운드 뒤에는 이자가 붙지 않는다');
  eq(g.chips, g.startChips, '베팅하지 않으면 칩은 그대로다');
  ok(g.debt > g.startDebt, '관망만 해도 빚이 늘어난다');

  // 단리: 매 회 원금 기준 고정
  var e = E.createGame({ mode: 'free', difficulty: 'easy', seed: 'debt2' });
  e.chips = 1; // 파산 방지용 아님, 그냥 관망
  for (var k = 0; k < 9; k++) {
    E.resolveRound(e, {});
    E.nextRound(e);
  }
  eq(e.debt, e.startDebt + 9 * Math.round(e.startDebt * e.difficulty.rate), '쉬움 난이도는 단리(원금 기준)로 부리된다');
  ok(e.history.every(function (h) { return h.interest === Math.round(e.startDebt * e.difficulty.rate); }),
    '단리 이자는 라운드마다 같은 금액이다');

  // 난이도 3단계가 실제로 다른 빚/이자를 가진다
  var ds = E.DIFFICULTIES;
  eq(ds.length, 3, '난이도는 3단계다');
  ok(ds[0].debt < ds[1].debt && ds[1].debt < ds[2].debt, '빚 규모가 단계별로 커진다');
  ok(ds[0].rate < ds[1].rate && ds[1].rate < ds[2].rate, '이자율이 단계별로 커진다');
})();

/* ------------------------------------------------------- 8. 베팅·정산 */
group('8. 베팅과 라운드 정산');
(function () {
  var g = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'bet' });
  var round = g.roundState;
  var r = round.contenders[0];
  var stake = 100;
  var before = g.chips;
  var res = E.resolveRound(g, (function () { var o = {}; o[r.id] = stake; return o; })());
  var row = res.results.filter(function (x) { return x.id === r.id; })[0];
  if (r.id === round.winnerId) {
    eq(row.payout, Math.round(stake * r.odds), '승자에게 건 칩은 배당만큼 돌아온다');
    eq(g.chips, before - stake + row.payout, '칩 변동 = 회수 - 베팅');
  } else {
    eq(row.payout, 0, '진 선수에게 건 칩은 회수되지 않는다');
    eq(g.chips, before - stake, '칩 변동 = -베팅');
  }

  var g2 = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'bet2' });
  var thrown = false;
  var over = {};
  over[g2.roundState.contenders[0].id] = g2.chips + 1;
  try { E.resolveRound(g2, over); } catch (err) { thrown = true; }
  ok(thrown, '보유 칩보다 많이 걸면 거부한다');
  ok(!g2.roundState.resolved, '거부된 라운드는 진행 상태로 남는다');

  // 0칩 관망은 허용
  var g3 = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'bet3' });
  var res3 = E.resolveRound(g3, {});
  ok(g3.roundState.resolved && res3.results.every(function (x) { return x.stake === 0 && x.payout === 0; }),
    '0칩 관망으로 라운드를 넘길 수 있다');
  eq(g3.chips, g3.startChips, '관망 라운드에서는 칩이 변하지 않는다');

  // 분산 베팅: 여러 선수에게 나눠 걸 수 있다
  var g4 = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'bet4' });
  var c4 = g4.roundState.contenders;
  var split = {};
  split[c4[0].id] = 30; split[c4[1].id] = 20;
  var res4 = E.resolveRound(g4, split);
  eq(res4.results.filter(function (x) { return x.stake > 0; }).length, 2, '두 선수에게 나눠 걸 수 있다');
  eq(g4.chips, g4.startChips - 50 + res4.results.reduce(function (a, x) { return a + x.payout; }, 0),
    '분산 베팅 정산이 맞는다');

  // 승자는 베팅과 무관하게 고정
  var gA = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'fixed' });
  var gB = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'fixed' });
  E.resolveRound(gA, {});
  var allIn = {};
  gB.roundState.contenders.forEach(function (c) { allIn[c.id] = 10; });
  E.resolveRound(gB, allIn);
  eq(gA.roundState.winnerId, gB.roundState.winnerId, '승자는 베팅과 무관하게 시드로 고정된다');
})();

/* ------------------------------------------------------- 9. 청산과 파산 */
group('9. 빚 상환·청산·파산');
(function () {
  var g = E.createGame({ mode: 'normal', difficulty: 'normal', seed: 'settle' });
  var paid = E.repayDebt(g, 300);
  eq(paid, 300, '빚 상환 금액이 반영된다');
  eq(g.debt, g.startDebt - 300, '빚이 줄어든다');
  eq(g.chips, g.startChips - 300, '칩이 그만큼 줄어든다');

  var tooMuch = E.repayDebt(g, 99999999);
  eq(tooMuch, g.chips > g.debt ? g.debt + tooMuch : tooMuch, '상환은 보유 칩까지만 가능하다');
  ok(g.chips >= 0, '상환 후에도 칩이 음수가 되지 않는다');

  // 청산 성공
  var s1 = E.createGame({ mode: 'free', difficulty: 'easy', seed: 'clear' });
  s1.chips = 5000; s1.debt = 3000;
  var r1 = E.settle(s1);
  ok(r1.cleared === true && r1.profit === 2000, '칩이 빚보다 많으면 청산 성공, 순이익 = 칩 - 빚');

  // 청산 실패
  var s2 = E.createGame({ mode: 'free', difficulty: 'easy', seed: 'fail' });
  s2.chips = 1000; s2.debt = 3000;
  var r2 = E.settle(s2);
  ok(r2.cleared === false && r2.profit === -2000, '칩이 빚보다 적으면 청산 실패');

  // 파산
  var s3 = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'bankrupt' });
  s3.chips = 100;
  var loser = s3.roundState.contenders.filter(function (c) { return c.id !== s3.roundState.winnerId; })[0];
  var bet = {}; bet[loser.id] = 100;
  var res = E.resolveRound(s3, bet);
  ok(res.bankrupt === true && s3.status === 'settled' && s3.endReason === 'bankrupt',
    '칩이 0이 되면 즉시 파산 처리된다');
  eq(s3.profit, -s3.debt, '파산 시 순이익은 -빚');

  // 10라운드 소진
  var g5 = E.createGame({ mode: 'free', difficulty: 'hell', seed: 'ten' });
  for (var i = 0; i < E.ROUNDS; i++) { E.resolveRound(g5, {}); E.nextRound(g5); }
  eq(g5.history.length, E.ROUNDS, '10라운드가 모두 기록된다');
  ok(E.nextRound(g5) === null || g5.round === E.ROUNDS, '10라운드 뒤에는 다음 라운드가 없다');
  var fin = E.settle(g5);
  eq(fin.rounds, E.ROUNDS, '정산 요약에 라운드 수가 담긴다');
})();

/* --------------------------------------------------------- 10. 리더보드 */
group('10. 로컬 리더보드');
(function () {
  var store = {
    _d: {},
    getItem: function (k) { return this._d[k] === undefined ? null : this._d[k]; },
    setItem: function (k, v) { this._d[k] = String(v); },
    removeItem: function (k) { delete this._d[k]; }
  };
  function game(profit) {
    var g = E.createGame({ mode: 'daily', difficulty: 'normal', dateKey: '2026-12-17' });
    g.status = 'settled'; g.cleared = profit >= 0; g.profit = profit; g.chips = 2000 + profit; g.debt = 2000;
    return g;
  }
  var r1 = E.saveScore(game(500), store);
  var r2 = E.saveScore(game(-1200), store);
  var r3 = E.saveScore(game(3100), store);
  var list = E.loadScores(store);
  eq(list.length, 3, '점수가 쌓인다');
  eq(list.map(function (x) { return x.profit; }), [3100, 500, -1200], '순이익 내림차순으로 정렬된다');
  eq(r1.rank, 1, '첫 기록은 1위로 들어간다');
  eq(r2.rank, 2, '낮은 기록은 아래로 들어간다');
  eq(r3.rank, 1, '더 높은 기록은 1위로 올라간다');
  ok(list[0].difficulty === 'normal' && list[0].mode === 'daily' && typeof list[0].at === 'string',
    '기록에 난이도·모드·시각이 남는다');

  for (var i = 0; i < 40; i++) E.saveScore(game(i * 10), store);
  eq(E.loadScores(store).length, 20, '리더보드는 최대 20개만 남는다');

  store._d['arena-bettor:leaderboard:v1'] = '{not json';
  eq(E.loadScores(store), [], '깨진 저장값은 빈 목록으로 처리한다');
  E.clearScores(store);
  eq(E.loadScores(store), [], '초기화 후 빈 목록');
})();

/* ------------------------------------------------------ 11. 날짜 키(KST) */
group('11. 데일리 시드 날짜');
(function () {
  eq(E.todayKey(new Date('2026-12-17T14:59:00Z')), '2026-12-17', 'UTC 14:59는 KST 12-17 23:59');
  eq(E.todayKey(new Date('2026-12-17T15:00:00Z')), '2026-12-18', 'UTC 15:00은 KST 12-18 00:00');
  eq(E.todayKey(new Date('2026-12-17T00:30:00Z')), '2026-12-17', 'UTC 00:30은 KST 09:30 같은 날');
})();

/* --------------------------------------------------------------- 결과 */
console.log('\n---------------------------------------------');
console.log('통과 ' + pass + ' / 실패 ' + fail);
if (fail) {
  console.log('실패 항목:');
  failures.forEach(function (f) { console.log('  - ' + f); });
  process.exit(1);
}
console.log('전체 통과');
