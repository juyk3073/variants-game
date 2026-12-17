/* 언더그라운드 투기장 베터 — 엔진 단위 테스트 (v3 · 4강 토너먼트 · 1승/2승 배당)
 * 실행: node tests/arena-engine.test.js
 */
'use strict';

var path = require('path');
var fs = require('fs');
var E = require(path.join(__dirname, '..', 'docs', 'arena-bettor', 'script.js'));
var SIM = require(path.join(__dirname, 'arena-balance-sim.js'));
SIM.use(E);

var ROOT = path.join(__dirname, '..', 'docs', 'arena-bettor');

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
  eq(a.roundState.matches, b.roundState.matches, '같은 시드면 3경기 대진 결과까지 같다');

  var c = E.createGame({ mode: 'daily', difficulty: 'normal', dateKey: '2026-12-18' });
  ok(JSON.stringify(E.publicRound(a.roundState)) !== JSON.stringify(E.publicRound(c.roundState)),
    '날짜가 다르면 데일리 판이 달라진다');

  var f1 = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'hello' });
  var f2 = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'hello' });
  var f3 = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'hello2' });
  eq(E.publicRound(f1.roundState), E.publicRound(f2.roundState), '같은 자유 시드는 같은 판');
  ok(JSON.stringify(E.publicRound(f1.roundState)) !== JSON.stringify(E.publicRound(f3.roundState)),
    '자유 시드가 다르면 다른 판');

  // 10라운드 전체 결정성 (히든 첩보까지 포함)
  var seqA = [], seqB = [];
  var g1 = E.createGame({ mode: 'daily', difficulty: 'hell', dateKey: '2026-12-17' });
  var g2 = E.createGame({ mode: 'daily', difficulty: 'hell', dateKey: '2026-12-17' });
  for (var i = 0; i < E.ROUNDS; i++) {
    seqA.push(JSON.stringify(g1.roundState.contenders.map(function (x) { return [x.id, x.hidden.kind, x.hidden.text]; })));
    seqB.push(JSON.stringify(g2.roundState.contenders.map(function (x) { return [x.id, x.hidden.kind, x.hidden.text]; })));
    E.resolveRound(g1, {});
    E.resolveRound(g2, {});
    E.nextRound(g1); E.nextRound(g2);
  }
  eq(seqA, seqB, '10라운드 히든 첩보까지 같은 시드에서 재현된다');

  // 베팅을 바꿔도 대진 결과는 그대로
  var gA = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'fixed' });
  var gB = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'fixed' });
  E.resolveRound(gA, {});
  var allIn = {};
  gB.roundState.contenders.forEach(function (cc) { allIn[cc.id] = { advance: 10, champion: 10 }; });
  E.resolveRound(gB, allIn);
  eq(gA.roundState.matches, gB.roundState.matches, '3경기 승자는 베팅과 무관하게 시드로 고정된다');
  eq(gA.roundState.championId, gB.roundState.championId, '우승자도 베팅과 무관하다');
})();

/* --------------------------------------------------------- 2. 라운드 구조 */
group('2. 라운드 구조 (4강 고정 · 환경 · 단서 · 첩보)');
(function () {
  var g = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'structure' });
  var counts = { env1: 0, env2: 0 };
  var bad = 0, hiddenKinds = {}, lockedLeak = 0, noImage = 0, noBadge = 0, noSummary = 0;

  for (var r = 1; r <= E.ROUNDS; r++) {
    var round = g.roundState;
    if (round.contenders.length !== 4) bad++;
    if (round.env.length === 1) counts.env1++; else if (round.env.length === 2) counts.env2++; else bad++;

    // 대진: (1 vs 2) 준결승 A · (3 vs 4) 준결승 B
    var c = round.contenders;
    eq(round.pairs, [[c[0].id, c[1].id], [c[2].id, c[3].id]], 'R' + r + ' 대진은 상단 1-2 · 하단 3-4');
    if (round.matches.length !== 3) bad++;
    if (round.matches[0].aId !== c[0].id || round.matches[0].bId !== c[1].id) bad++;
    if (round.matches[1].aId !== c[2].id || round.matches[1].bId !== c[3].id) bad++;
    if (round.matches[2].stage !== 'final') bad++;
    if (round.matches[2].aId !== round.matches[0].winnerId) bad++;
    if (round.matches[2].bId !== round.matches[1].winnerId) bad++;
    if (round.matches[2].winnerId !== round.championId) bad++;
    round.matches.forEach(function (m) {
      if (m.winnerId !== m.aId && m.winnerId !== m.bId) bad++;
      if (!m.reason || m.reason.length > 60) bad++;
    });

    round.env.forEach(function (e) {
      if (!e.img || !e.badges.length || !e.desc) noImage++;
    });

    round.contenders.forEach(function (x) {
      if (x.clues.length < 2 || x.clues.length > 3) bad++;
      if (!x.hidden || !x.hidden.text) bad++;
      if (x.hidden.revealed) bad++;
      if (E.HIDDEN_KINDS.indexOf(x.hidden.kind) < 0) bad++;
      if (x.traits.length !== x.clues.length + 1) bad++;
      if (!x.portrait) noImage++;
      if (!(x.oddsAdvance >= 1.06) || !(x.oddsChampion >= 1.15)) bad++;
      x.clues.forEach(function (cl) { if (!cl.badge || !cl.short) noBadge++; });
      hiddenKinds[x.hidden.kind] = (hiddenKinds[x.hidden.kind] || 0) + 1;
    });

    var pub = E.publicRound(round);
    pub.contenders.forEach(function (pc) {
      if (pc.hidden.revealed || pc.hidden.text !== null || pc.hidden.kind !== null) lockedLeak++;
      if (pc.clues.length < 2) bad++;
      if (!pc.badges.length) noBadge++;
      if (!pc.summary) noSummary++;
      if (!pc.portrait) noImage++;
    });

    E.resolveRound(g, {});
    E.nextRound(g);
  }
  eq(bad, 0, '모든 라운드가 4명·3경기·환경 1~2개·태그 2~3개·히든 1개 규칙을 지킨다');
  eq(lockedLeak, 0, '해금 전 히든 단서는 공개 뷰에 본문/정체가 새지 않는다');
  eq(noImage, 0, '환경·선수마다 이미지 경로가 붙어 있다');
  eq(noBadge, 0, '모든 단서에 짧은 태그(배지)가 있다');
  eq(noSummary, 0, '모든 선수에 한 줄 요약이 있다');
  ok(counts.env1 > 0 && counts.env2 > 0, '환경 1개/2개 라운드가 모두 나온다 (' + JSON.stringify(counts) + ')');
  ok(Object.keys(hiddenKinds).length >= 3, '히든 단서 종류가 여러 가지다 (' + JSON.stringify(hiddenKinds) + ')');
})();

/* ------------------------------------------------- 3. 실제 확률 은닉 검사 */
group('3. 실제 승률·대진 결과 은닉');
(function () {
  var g = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'hide' });
  var dump = '';
  for (var r = 1; r <= 3; r++) {
    E.buyIntel(g, g.roundState.contenders[0].id);
    dump += JSON.stringify(E.publicRound(g.roundState));
    E.resolveRound(g, {});
    E.nextRound(g);
  }
  ['"p"', '"pAdvance"', '"pChampion"', '"qAdvance"', '"qChampion"', '"crowdQ"',
    '"base"', '"fame"', '"winnerId"', '"championId"', '"matches"', '"traits"', '"w"'].forEach(function (k) {
    ok(dump.indexOf(k) < 0, '공개 뷰에 ' + k + ' 필드가 없다');
  });
  ok(dump.indexOf('%') < 0, '공개 뷰에 퍼센트 표기가 없다');

  var round = g.roundState;
  var cs = round.contenders;
  close(cs[0].pAdvance + cs[1].pAdvance, 1, 1e-9, '준결승 A 두 선수의 1승 확률 합은 1');
  close(cs[2].pAdvance + cs[3].pAdvance, 1, 1e-9, '준결승 B 두 선수의 1승 확률 합은 1');
  close(cs.reduce(function (a, c) { return a + c.pChampion; }, 0), 1, 1e-9, '4명의 2승 확률 합은 1');
  ok(cs.every(function (c) { return c.pChampion > 0.005 && c.pChampion < 0.95; }), '우승 확률이 극단으로 가지 않는다');
  ok(cs.every(function (c) { return c.pChampion < c.pAdvance; }), '누구든 2승 확률이 1승 확률보다 낮다');
})();

/* ------------------------------------------------------------ 4. 배당 */
group('4. 1승/2승 배당률');
(function () {
  var g = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'odds' });
  var bad = 0, houseAdv = 0, houseChamp = 0, rounds = 0;
  var champWider = 0;
  for (var r = 1; r <= E.ROUNDS; r++) {
    var cs = g.roundState.contenders;
    var o1 = cs.map(function (c) { return c.oddsAdvance; });
    var o2 = cs.map(function (c) { return c.oddsChampion; });
    if (o1.some(function (o) { return o < 1.06 || o > 8; })) bad++;
    if (o2.some(function (o) { return o < 1.15 || o > 26; })) bad++;
    if (o1.reduce(function (a, o) { return a + 1 / o; }, 0) > 1) houseAdv++;
    if (o2.reduce(function (a, o) { return a + 1 / o; }, 0) > 1) houseChamp++;
    // 2승 배당은 1승 배당보다 커야 한다(우승이 더 어렵다)
    if (o2.every(function (o, i) { return o >= o1[i]; })) champWider++;
    rounds++;
    E.resolveRound(g, {});
    E.nextRound(g);
  }
  eq(bad, 0, '1승 배당 1.06~8 · 2승 배당 1.15~26 범위 안에 있다');
  eq(houseAdv, rounds, '1승 배당은 역수 합이 1을 넘어 하우스 몫이 성립한다');
  eq(houseChamp, rounds, '2승 배당도 역수 합이 1을 넘는다');
  ok(champWider >= rounds - 1, '2승 배당이 1승 배당보다 큰 라운드가 거의 전부다 (' + champWider + '/' + rounds + ')');
})();

/* -------------------------------------------------- 5. 환경 상성 계산 */
group('5. 단서 상성과 승률');
(function () {
  function mk(traits, base) {
    return { base: base || 0, traits: traits, clues: [], fame: 0, hidden: null };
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

  // 한 경기 승률: 실력 차가 벌어지면 1에 가까워진다
  close(E.pairProb(0, 0.4), 0.5, 1e-9, '실력이 같으면 승률 50%');
  ok(E.pairProb(0.6, 0.4) > E.pairProb(0.3, 0.4) && E.pairProb(0.3, 0.4) > 0.5,
    '실력이 앞서면 승률이 50%보다 높다');
  close(E.pairProb(-0.6, 0.4), 1 - E.pairProb(0.6, 0.4), 1e-9, '승률은 상대와 정확히 보완된다');
  ok(E.pairProb(0.9, 0.4) < 0.985 && E.pairProb(-0.9, 0.4) > 0.015, '압도적 차이도 극단 100%로 가지 않는다');

  // 4강 대진 확률
  var br = E.bracketProbs([1.0, 0, 0.2, 0], 0.4);
  close(br.adv[0] + br.adv[1], 1, 1e-9, '준결승 A 통과 확률 합 1');
  close(br.champ.reduce(function (a, x) { return a + x; }, 0), 1, 1e-9, '대진 우승 확률 합 1');
  ok(br.champ[0] > br.champ[2] && br.champ[2] > br.champ[1],
    '실력 순으로 우승 확률이 높다 (' + br.champ.map(function (x) { return x.toFixed(3); }) + ')');

  // 공개된 컨디션(환경 태그 없음)은 대중도 그대로 읽는다
  var cA = { base: 0.1, fame: 0.2, hidden: null, clues: [], traits: [] };
  var cB = { base: 0.1, fame: 0.2, hidden: null, clues: [{ tags: [], w: 0.15 }], traits: [{ tags: [], w: 0.15 }] };
  close(E.crowdScoreOf(cA, env), 0.1 * 0.9 + 0.2 * 0.7, 1e-9, '대중 점수는 기본기·명성으로 시작한다');
  close(E.crowdScoreOf(cB, env) - E.crowdScoreOf(cA, env), 0.15, 1e-9, '공개된 컨디션은 대중도 전부 읽는다');

  // 환경 상성은 대중이 일부만 읽는다
  var cC = { base: 0.1, fame: 0.2, hidden: null, clues: [{ tags: ['mud'], w: 0.6 }], traits: [{ tags: ['mud'], w: 0.6 }] };
  var trueGap = Math.abs(E.scoreOf(cC, env) - E.scoreOf(cA, env));
  var crowdGap = Math.abs(E.crowdScoreOf(cC, env) - E.crowdScoreOf(cA, env));
  close(E.scoreOf(cC, env), 0.7, 1e-9, '진짜 점수에는 강점이 그대로 반영된다');
  ok(crowdGap > 0 && crowdGap < trueGap,
    '대중은 환경 상성을 일부만 읽는다 (실제 ' + trueGap.toFixed(2) + ' / 대중 ' + crowdGap.toFixed(2) + ')');

  var rumor = { base: 0.1, fame: 0.2, clues: [], traits: [], hidden: { kind: 'trap', claimed: 0.5 } };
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
  ok(typeof pub.contenders[1].hidden.kindLabel === 'string' && pub.contenders[1].hidden.kindLabel.length > 0,
    '해금한 첩보에는 종류 라벨이 붙는다');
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
group('7. 사채 빚과 복리 이자');
(function () {
  E.DIFFICULTIES.forEach(function (d) {
    var g = E.createGame({ mode: 'free', difficulty: d.id, seed: 'debt-' + d.id });
    var expected = g.debt, rate = g.difficulty.rate;
    for (var i = 0; i < 9; i++) expected += Math.round(expected * rate);
    for (var r = 0; r < E.ROUNDS; r++) {
      E.resolveRound(g, {});
      if (r < E.ROUNDS - 1) E.nextRound(g);
    }
    eq(g.debt, expected, d.label + ' 빚은 9회 복리로 부리된다 (' + g.debt + ')');
    eq(g.history[E.ROUNDS - 1].interest, 0, d.label + ' 마지막 라운드 뒤에는 이자가 붙지 않는다');
    eq(g.chips, g.startChips, d.label + ' 베팅하지 않으면 칩은 그대로다');
    ok(g.debt > g.startDebt * 2, d.label + ' 관망만 해도 빚이 2배 이상으로 분다 (' + g.startDebt + ' → ' + g.debt + ')');
  });

  var ds = E.DIFFICULTIES;
  eq(ds.length, 3, '난이도는 3단계다');
  ok(ds[0].debt < ds[1].debt && ds[1].debt < ds[2].debt, '빚 규모가 단계별로 커진다');
  ok(ds[0].rate < ds[1].rate && ds[1].rate < ds[2].rate, '이자율이 단계별로 커진다');
  ok(ds.every(function (d) { return d.interest === 'compound'; }), '모든 난이도가 복리(사채 일수)다');
  ok(ds[0].rate >= 0.10 && ds[1].rate >= 0.15 && ds[2].rate >= 0.22,
    '이자율이 사채 수준이다 (' + ds.map(function (d) { return Math.round(d.rate * 100) + '%'; }).join(' / ') + ')');
  ok(ds.every(function (d) { return d.chips < d.debt; }), '시작 칩이 빚보다 적어 바로 청산할 수 없다');

  var g2 = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'debt-repay' });
  var d0 = g2.debt;
  E.repayDebt(g2, 400);
  E.resolveRound(g2, {});
  eq(g2.debt - (d0 - 400), Math.round((d0 - 400) * g2.difficulty.rate), '상환한 만큼 다음 이자가 줄어든다');
})();

/* --------------------------------------------- 8. 1승/2승 베팅과 정산 */
group('8. 1승/2승 베팅과 3경기 정산');
(function () {
  // 4명 전원에게 1승·2승을 걸고 계산이 맞는지
  var g = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'bet-all' });
  var r = g.roundState;
  var before = g.chips;
  var bets = {};
  r.contenders.forEach(function (c) { bets[c.id] = { advance: 50, champion: 40 }; });
  var out = E.resolveRound(g, bets);
  var rows = out.results.rows;
  var advCount = rows.filter(function (x) { return x.hit1; }).length;
  var champCount = rows.filter(function (x) { return x.hit2; }).length;
  eq(advCount, 2, '1승 적중은 준결승을 이긴 2명');
  eq(champCount, 1, '2승 적중은 최종 우승 1명');
  rows.forEach(function (x) {
    var c = E.findContender(r, x.id);
    eq(x.payout1, x.hit1 ? Math.round(50 * c.oddsAdvance) : 0, x.name + ' 1승 정산');
    eq(x.payout2, x.hit2 ? Math.round(40 * c.oddsChampion) : 0, x.name + ' 2승 정산');
  });
  eq(g.chips, before - 360 + rows.reduce(function (a, x) { return a + x.payout; }, 0), '칩 변동 = 회수 - 베팅');
  eq(out.results.matches.length, 3, '결과에 3경기가 모두 담긴다');

  // 준결승만 이기고 결승에서 진 선수: 1승은 적중, 2승은 실패
  var found = null;
  for (var s = 0; s < 200 && !found; s++) {
    var gg = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'semionly-' + s });
    var rr = gg.roundState;
    var semiWinners = rr.matches.filter(function (m) { return m.stage === 'sf'; }).map(function (m) { return m.winnerId; });
    var loserInFinal = semiWinners.filter(function (id) { return id !== rr.championId; })[0];
    if (loserInFinal) found = { game: gg, id: loserInFinal };
  }
  ok(!!found, '준결승만 이기고 결승에서 진 선수를 찾았다');
  if (found) {
    var c2 = E.findContender(found.game.roundState, found.id);
    var b2 = {};
    b2[found.id] = { advance: 100, champion: 100 };
    var out2 = E.resolveRound(found.game, b2);
    var row2 = out2.results.rows.filter(function (x) { return x.id === found.id; })[0];
    ok(row2.hit1 === true && row2.hit2 === false, '준결승 승리자는 1승 적중 · 2승 실패');
    eq(row2.payout1, Math.round(100 * c2.oddsAdvance), '1승 배당은 그대로 회수된다');
    eq(row2.payout2, 0, '2승 베팅은 우승하지 못해 회수되지 않는다');
  }

  // 거부 조건
  var g2 = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'bet2' });
  var thrown = false;
  var over = {};
  over[g2.roundState.contenders[0].id] = { advance: g2.chips, champion: 1 };
  try { E.resolveRound(g2, over); } catch (err) { thrown = true; }
  ok(thrown, '보유 칩보다 많이 걸면 거부한다');
  ok(!g2.roundState.resolved, '거부된 라운드는 진행 상태로 남는다');

  var neg = false;
  var negBets = {};
  negBets[g2.roundState.contenders[0].id] = { advance: -10, champion: 0 };
  try { E.resolveRound(g2, negBets); } catch (err) { neg = true; }
  ok(neg, '음수 베팅은 거부한다');

  // 0칩 관망
  var g3 = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'bet3' });
  var res3 = E.resolveRound(g3, {});
  ok(g3.roundState.resolved && res3.results.rows.every(function (x) { return x.stake === 0 && x.payout === 0; }),
    '0칩 관망으로 라운드를 넘길 수 있다');
  eq(g3.chips, g3.startChips, '관망 라운드에서는 칩이 변하지 않는다');

  // 분산: 서로 다른 시장에 나눠 걸 수 있다
  var g4 = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'bet4' });
  var c4 = g4.roundState.contenders;
  var split = {};
  split[c4[0].id] = { advance: 30, champion: 10 };
  split[c4[1].id] = { advance: 20, champion: 0 };
  var res4 = E.resolveRound(g4, split);
  eq(E.totalBets(split), 60, '총 베팅은 1승·2승을 합한 값');
  eq(res4.results.rows.filter(function (x) { return x.stake > 0; }).length, 2, '두 선수에게 나눠 걸 수 있다');
  eq(g4.chips, g4.startChips - 60 + res4.results.rows.reduce(function (a, x) { return a + x.payout; }, 0),
    '분산 베팅 정산이 맞는다');
})();

/* ------------------------------------------------------- 9. 청산과 파산 */
group('9. 빚 상환·청산·파산');
(function () {
  var g = E.createGame({ mode: 'normal', difficulty: 'normal', seed: 'settle' });
  var paid = E.repayDebt(g, 300);
  eq(paid, 300, '빚 상환 금액이 반영된다');
  eq(g.debt, g.startDebt - 300, '빚이 줄어든다');
  eq(g.chips, g.startChips - 300, '칩이 그만큼 줄어든다');

  E.repayDebt(g, 99999999);
  ok(g.chips >= 0, '상환 후에도 칩이 음수가 되지 않는다');

  var s1 = E.createGame({ mode: 'free', difficulty: 'easy', seed: 'clear' });
  s1.chips = 5000; s1.debt = 3000;
  var r1 = E.settle(s1);
  ok(r1.cleared === true && r1.profit === 2000, '칩이 빚보다 많으면 청산 성공, 순이익 = 칩 - 빚');

  var s2 = E.createGame({ mode: 'free', difficulty: 'easy', seed: 'fail' });
  s2.chips = 1000; s2.debt = 3000;
  var r2 = E.settle(s2);
  ok(r2.cleared === false && r2.profit === -2000, '칩이 빚보다 적으면 청산 실패(연체)');

  var s3 = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'bankrupt' });
  s3.chips = 100;
  var loser = s3.roundState.contenders.filter(function (c) {
    return c.id !== s3.roundState.championId && c.id !== s3.roundState.matches[0].winnerId &&
      c.id !== s3.roundState.matches[1].winnerId;
  })[0];
  var bet = {}; bet[loser.id] = { advance: 100, champion: 0 };
  var res = E.resolveRound(s3, bet);
  ok(res.bankrupt === true && s3.status === 'settled' && s3.endReason === 'bankrupt',
    '칩이 0이 되면 즉시 파산 처리된다');
  eq(s3.profit, -s3.debt, '파산 시 순이익은 -빚');

  var g5 = E.createGame({ mode: 'free', difficulty: 'hell', seed: 'ten' });
  for (var i = 0; i < E.ROUNDS; i++) { E.resolveRound(g5, {}); E.nextRound(g5); }
  eq(g5.history.length, E.ROUNDS, '10라운드가 모두 기록된다');
  eq(g5.history[0].matches.length, 3, '라운드 기록에 3경기가 남는다');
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

  store._d['arena-bettor:leaderboard:v2'] = '{not json';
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

/* ------------------------------------------- 12. 특징 풀 84종 */
group('12. 특징(단서) 풀 84종');
(function () {
  var pool = E.TRAIT_POOL;
  eq(pool.length, 84, '특징 풀이 84종이다 (' + pool.length + '종)');
  ok(pool.length >= 50, '특징 풀이 50종 이상이다');

  var ids = {}, dupId = 0, badField = 0;
  pool.forEach(function (t) {
    if (ids[t.id]) dupId++;
    ids[t.id] = 1;
    if (!t.badge || !t.short || typeof t.w !== 'number' || !t.cat) badField++;
    if (t.short.length > 46) badField++;
  });
  eq(dupId, 0, '특징 id가 서로 겹치지 않는다');
  eq(badField, 0, '모든 특징에 짧은 배지·한 줄 설명·가중치가 있다');

  function cat(name) { return pool.filter(function (t) { return t.cat === name; }); }
  ok(cat('env').length >= 30, '환경 상성 특징이 30종 이상 (' + cat('env').length + ')');
  ok(cat('cond').length >= 8, '전적·컨디션 특징이 8종 이상 (' + cat('cond').length + ')');
  ok(cat('gear').length >= 6, '장비·개조 특징이 6종 이상 (' + cat('gear').length + ')');
  ok(cat('psy').length >= 4, '심리·버릇 특징이 4종 이상 (' + cat('psy').length + ')');
  ok(cat('trap').length >= 4, '함정·소문 특징이 4종 이상 (' + cat('trap').length + ')');

  var missingDir = [];
  E.ENV_POOL.forEach(function (e) {
    var up = cat('env').filter(function (t) { return t.tags[0] === e.id && t.w > 0; }).length;
    var dn = cat('env').filter(function (t) { return t.tags[0] === e.id && t.w < 0; }).length;
    if (!up || !dn) missingDir.push(e.id);
  });
  eq(missingDir, [], '모든 환경에 강점/약점 특징이 각각 있다');

  ok(E.HIDDEN_KINDS.length >= 6, '히든 첩보 종류가 6가지 이상 (' + E.HIDDEN_KINDS.join(',') + ')');
})();

/* --------------------------------- 13. 히든 첩보 캐릭터별 차별화 */
group('13. 같은 라운드 안 히든 첩보 중복 없음');
(function () {
  var rounds = 0, kindDup = 0, textDup = 0, tagDup = 0;
  var contextBad = 0;
  var seenKinds = {};

  for (var s = 0; s < 80; s++) {
    var g = E.createGame({ mode: 'free', difficulty: 'normal', seed: 'hid-' + s });
    for (var r = 0; r < E.ROUNDS; r++) {
      var round = g.roundState;
      rounds++;
      var kinds = {}, texts = {}, tagsets = {};
      var envIds = round.env.map(function (e) { return e.id; });
      round.contenders.forEach(function (c) {
        var h = c.hidden;
        seenKinds[h.kind] = (seenKinds[h.kind] || 0) + 1;
        if (kinds[h.kind]) kindDup++;
        kinds[h.kind] = 1;
        if (texts[h.text]) textDup++;
        texts[h.text] = 1;
        if (h.tags.length) {
          var key = h.tags.slice().sort().join('+') + '|' + (h.w > 0 ? '+' : '-');
          if (tagsets[key]) tagDup++;
          tagsets[key] = 1;
        }

        if (h.kind === 'ace' || h.kind === 'injury' || h.kind === 'trap') {
          if (h.tags.length !== 1 || envIds.indexOf(h.tags[0]) < 0) contextBad++;
        }
        if (h.kind === 'synergy') {
          if (h.tags.length !== 2 || !h.tags.every(function (t) { return envIds.indexOf(t) >= 0; })) contextBad++;
        }
        if (h.kind === 'reversal') {
          var weak = c.clues.some(function (cl) {
            return cl.w < 0 && cl.tags.length === 1 && cl.tags[0] === h.tags[0];
          });
          if (!weak) contextBad++;
          var weakW = 0;
          c.clues.forEach(function (cl) {
            if (cl.tags.length === 1 && cl.tags[0] === h.tags[0]) weakW += cl.w;
          });
          if (weakW + h.w <= 0) contextBad++;
        }
      });
    }
  }

  ok(rounds >= 800, '검사한 라운드 수 ' + rounds);
  eq(kindDup, 0, '같은 라운드에서 히든 첩보 종류가 절대 겹치지 않는다');
  eq(textDup, 0, '같은 라운드에서 히든 첩보 문장이 절대 겹치지 않는다');
  eq(tagDup, 0, '같은 라운드에서 같은 환경·같은 방향의 첩보가 겹치지 않는다');
  eq(contextBad, 0, '모든 첩보가 그 캐릭터의 실제 환경/약점과 맞물린다');
  ok(Object.keys(seenKinds).length >= 6, '여러 종류의 첩보가 실제로 등장한다 (' + Object.keys(seenKinds).join(',') + ')');
})();

/* --------------------------------------- 14. 이미지 자산 존재·크기 확인 */
group('14. 이미지 자산 · 캐시 무효화');
(function () {
  var missing = [], small = [];
  E.ENV_POOL.forEach(function (e) {
    var p = path.join(ROOT, e.img);
    if (!fs.existsSync(p)) missing.push(e.img);
    else if (fs.statSync(p).size < 5000) small.push(e.img);
  });
  E.ARCHETYPES.forEach(function (a) {
    var p = path.join(ROOT, a.portrait);
    if (!fs.existsSync(p)) missing.push(a.portrait);
    else if (fs.statSync(p).size < 4000) small.push(a.portrait);
  });
  var hero = path.join(ROOT, 'assets', 'hero.webp');
  if (!fs.existsSync(hero)) missing.push('assets/hero.webp');
  eq(missing, [], '경기장·캐릭터·히어로 이미지 파일이 모두 있다');
  eq(small, [], '이미지 파일이 비어 있지 않다(최소 크기 이상)');

  var total = 0;
  fs.readdirSync(path.join(ROOT, 'assets')).forEach(function (f) {
    total += fs.statSync(path.join(ROOT, 'assets', f)).size;
  });
  ok(total < 3 * 1024 * 1024, 'assets 폴더 전체가 3MB 미만이다 (' + Math.round(total / 1024) + 'KB)');

  var html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  var mV = /script\.js\?v=(\d+)/.exec(html), mC = /style\.css\?v=(\d+)/.exec(html);
  ok(mV && mC && Number(mV[1]) >= 5 && Number(mC[1]) >= 5,
    'index.html이 최신 버전 스크립트·스타일을 불러온다 (캐시 무효화 v=5)');
})();

/* ------------------------------------------------ 15. 밸런스(사채 조건) */
group('15. 밸런스: 관망은 실패, 단서+분산+상환은 청산 가능');
(function () {
  function rate(d, s, n, mode) { return SIM.run(E, d, s, n, mode).rate; }

  ['easy', 'normal', 'hell'].forEach(function (d) {
    eq(rate(d, 'passive', 40, 'lockin'), 0, d + ': 관망만 하면 100% 청산 실패');
    ok(rate(d, 'favorite', 60, 'lockin') < 0.03, d + ': 인기마만 찍는 소극적 플레이는 거의 실패');
  });

  var easy = rate('easy', 'reader', 220, 'lockin');
  var normal = rate('normal', 'reader', 220, 'lockin');
  var hell = rate('hell', 'reader', 220, 'lockin');
  ok(easy >= 0.30 && easy <= 0.52, '쉬움: 단서+분산+상환 플레이 청산률 40% 내외 (' + (easy * 100).toFixed(1) + '%)');
  ok(normal >= 0.15 && normal <= 0.34, '보통: 청산률 25% 내외 (' + (normal * 100).toFixed(1) + '%)');
  ok(hell >= 0.04 && hell <= 0.17, '지옥: 청산률 10% 내외 (' + (hell * 100).toFixed(1) + '%)');
  ok(easy > normal && normal > hell, '쉬움 > 보통 > 지옥 순으로 청산이 쉽다');

  var noRepay = rate('normal', 'reader', 200, 'norepay');
  ok(noRepay < normal, '중간 상환을 쓰면 같은 실력으로도 청산률이 올라간다 (' +
    (noRepay * 100).toFixed(1) + '% → ' + (normal * 100).toFixed(1) + '%)');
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
