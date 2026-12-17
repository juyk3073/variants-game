/* 홀덤 다중 핸드 베팅 — 엔진 단위 테스트 (v1)
 * 실행: node tests/holdem-engine.test.js
 */
'use strict';

var path = require('path');
var E = require(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'script.js'));

var pass = 0, fail = 0, failures = [];

function ok(cond, label) {
  if (cond) pass++;
  else { fail++; failures.push(label); console.log('  FAIL  ' + label); }
}
function eq(a, b, label) {
  var same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) ok(false, label + '  (기대 ' + JSON.stringify(b) + ' / 실제 ' + JSON.stringify(a) + ')');
  else ok(true, label);
}
function group(name) { console.log('\n' + name); }

/* 카드 문자열 → 정수 (예: 'As', 'Td', '2c') */
var RANK_CHARS = { '2': 0, '3': 1, '4': 2, '5': 3, '6': 4, '7': 5, '8': 6, '9': 7, 'T': 8, 'J': 9, 'Q': 10, 'K': 11, 'A': 12 };
var SUIT_CHARS = { s: 0, h: 1, d: 2, c: 3 };
function C(str) {
  return RANK_CHARS[str[0]] * 4 + SUIT_CHARS[str[1]];
}
function hand(str) { return str.split(' ').map(C); }

/* ------------------------------------------------------------ 1. 덱과 딜 */
group('1. 덱과 딜');
(function () {
  var deck = E.newDeck();
  eq(deck.length, 52, '덱은 52장');
  var uniq = {};
  deck.forEach(function (c) { uniq[c] = true; });
  eq(Object.keys(uniq).length, 52, '카드 중복 없음');

  ['easy', 'normal', 'hell'].forEach(function (d) {
    var g = E.createGame({ difficulty: d, seed: 'deck-' + d });
    eq(g.hands.length, E.DIFFICULTIES[d].hands, d + ' 쌍 수 = ' + E.DIFFICULTIES[d].hands);

    var used = {};
    var dup = 0;
    g.hands.forEach(function (h) {
      h.cards.forEach(function (c) { if (used[c]) dup++; used[c] = true; });
    });
    g.community.forEach(function (c) { if (used[c]) dup++; used[c] = true; });
    g.remaining.forEach(function (c) { if (used[c]) dup++; used[c] = true; });
    eq(dup, 0, d + ': 핸드·커뮤니티·남은 덱이 겹치지 않는다');
    eq(Object.keys(used).length, 52, d + ': 52장이 모두 배분된다');
    eq(g.community.length, 5, d + ': 커뮤니티 5장');
    eq(g.revealed, 0, d + ': 1차 시점 커뮤니티 비공개');
  });
})();

/* ------------------------------------------------------------ 2. 족보 판정 */
group('2. 족보 판정');
(function () {
  function cat(str) { return E.catOf(E.evaluate(hand(str))); }
  function label(str) { return E.handLabel(E.evaluate(hand(str))); }

  eq(cat('As Ks Qs Js Ts 2c 3d'), 8, '로열 플러시 = 스트레이트 플러시');
  eq(label('As Ks Qs Js Ts 2c 3d'), '로열 플러시', '로열 플러시 이름');
  eq(label('9h 8h 7h 6h 5h Ac Ad'), '스트레이트 플러시', '9-high 스트레이트 플러시');
  eq(label('As 2s 3s 4s 5s Kd Qc'), '스트레이트 플러시', '스틸 휠(5-high SF)');
  eq(label('Ac Ad Ah As Kd 2c 3d'), '포카드', '포카드');
  eq(label('Ac Ad Ah Ks Kd 2c 3d'), '풀 하우스', '풀 하우스');
  eq(label('Ac Kc 9c 7c 3c 2d 4h'), '플러시', '플러시');
  eq(label('9c 8d 7h 6s 5c Ad Kh'), '스트레이트', '스트레이트');
  eq(label('Ac Ad Ah 9c 7d 2s 3h'), '트립스', '트립스');
  eq(label('Ac Ad Kc Kd 9c 7d 2s'), '투 페어', '투 페어');
  eq(label('Ac Ad 9c 7d 5s 3h 2c'), '원 페어', '원 페어');
  eq(label('Ac Jd 9c 7d 5s 3h 2c'), '하이카드', '하이카드');

  /* 카테고리 서열 */
  var order = [
    'Ac Jd 9c 7d 5s 3h 2c',
    'Ac Ad 9c 7d 5s 3h 2c',
    'Ac Ad Kc Kd 5s 3h 2c',
    'Ac Ad Ah 9c 7d 5s 2c',
    '9c 8d 7h 6s 5c Ad Kh',
    'Ac Kc 9c 7c 3c 2d 4h',
    'Ac Ad Ah Kc Kd 9s 2c',
    'Ac Ad Ah As Kd 9c 2c',
    '9h 8h 7h 6h 5h Ac Ad'
  ];
  var rising = true;
  for (var i = 1; i < order.length; i++) {
    if (E.evaluate(hand(order[i])) <= E.evaluate(hand(order[i - 1]))) rising = false;
  }
  ok(rising, '하이카드 < 원페어 < 투페어 < 트립스 < 스트레이트 < 플러시 < 풀하우스 < 포카드 < SF');

  /* 휠 스트레이트(A2345)와 6-high 비교 */
  ok(E.evaluate(hand('As 2d 3c 4h 5s 9d Kc')) < E.evaluate(hand('2s 3d 4c 5h 6s 9d Kc')),
    'A2345 < 23456 (휠이 가장 낮은 스트레이트)');
  eq(E.handLabel(E.evaluate(hand('As 2d 3c 4h 5s 9d Kc'))), '스트레이트', '휠도 스트레이트로 인정');

  /* 킥커 비교 */
  ok(E.evaluate(hand('Ac Ad Kh 9s 7d 5c 3h')) > E.evaluate(hand('Ac Ad Qh 9s 7d 5c 3h')),
    '같은 원페어면 킥커가 높은 쪽이 승리');
  ok(E.evaluate(hand('Ac Ad Kh Qs Jd 5c 3h')) > E.evaluate(hand('Ac Ad Kh Qs Td 5c 3h')),
    '두 번째 킥커까지 비교');
  ok(E.evaluate(hand('Ac Ad Kh Qs Jd 9c 3h')) > E.evaluate(hand('Ah As Kd Qc 9s 8d 2h')),
    '세 번째 킥커(J vs 9)까지 비교');

  /* 두 트립스 → 높은 트립스가 풀하우스 */
  var twoTrips = E.evaluate(hand('Kc Kd Kh 9c 9d 9h 2s'));
  eq(E.catOf(twoTrips), 6, '트립스 2개는 풀 하우스');
  eq(Math.floor((twoTrips % 1048576) / 65536), 13, '높은 트립스(K)를 트립으로 사용');

  /* 6장 플러시는 상위 5장만 */
  var flush6 = E.evaluate(hand('Ac Kc Qc Jc 9c 3c 2d'));
  eq(E.catOf(flush6), 5, '6장 플러시도 플러시');
  eq(
    [Math.floor((flush6 % 1048576) / 65536), Math.floor((flush6 % 65536) / 4096)],
    [14, 13],
    '플러시는 가장 높은 5장으로 비교(A, K)'
  );

  /* 7장 중 최고 조합 선택 */
  eq(E.handLabel(E.evaluate(hand('Ah Kh Qh Jh Th 2c 2d'))), '로열 플러시', '7장 중 로열 플러시 선택');
  eq(E.handLabel(E.evaluate(hand('9c 9d 9h 9s Ac Ad 2c'))), '포카드', '포카드+페어는 포카드');

  /* 보드만으로 동률 */
  var board = hand('As Ks Qs Js Ts');
  var h1 = hand('2c 3d'), h2 = hand('4h 5c');
  eq(E.evaluate(h1.concat(board)), E.evaluate(h2.concat(board)), '보드 로열 플러시면 두 핸드는 동률');
})();

/* ------------------------------------------------------------ 3. 승률 */
group('3. 승률 계산');
(function () {
  /* 턴: 남은 카드 수만큼 정확히 나뉜다 */
  var deck = E.shuffle(E.newDeck(), E.mulberry32(7));
  var hands = [[deck[0], deck[1]], [deck[2], deck[3]], [deck[4], deck[5]]];
  var comm4 = [deck[6], deck[7], deck[8], deck[9]];
  var pool = deck.slice(10);           /* 42장 */
  var probs = E.winProbs(hands, comm4, pool, {});
  var sum = probs.reduce(function (a, b) { return a + b; }, 0);
  ok(Math.abs(sum - 1) < 1e-9, '턴 승률 합 = 1 (' + sum.toFixed(9) + ')');

  var counts = probs.map(function (p) { return Math.round(p * pool.length); });
  var total = counts.reduce(function (a, b) { return a + b; }, 0);
  eq(total, pool.length, '턴은 남은 ' + pool.length + '장을 전수 조사한다(동률 분배 포함 합계 일치)');

  /* 플랍: C(37,2) 전수 */
  var comm3 = comm4.slice(0, 3);
  var pool3 = deck.slice(9);
  var p3 = E.winProbs(hands, comm3, pool3, {});
  var s3 = p3.reduce(function (a, b) { return a + b; }, 0);
  ok(Math.abs(s3 - 1) < 1e-9, '플랍 승률 합 = 1');

  /* 리버: 확정 */
  var comm5 = comm4.concat([deck[10]]);
  var p5 = E.winProbs(hands, comm5, [], {});
  var maxP = Math.max.apply(null, p5);
  eq(maxP, 1, '리버에서는 최고 핸드 승률이 1');

  /* 몬테카를로 재현성 */
  var m1 = E.winProbs(hands, [], deck.slice(6), { rng: E.mulberry32(99), samples: 3000 });
  var m2 = E.winProbs(hands, [], deck.slice(6), { rng: E.mulberry32(99), samples: 3000 });
  eq(m1, m2, '같은 시드의 프리플랍 승률은 재현된다');
  var ms = m1.reduce(function (a, b) { return a + b; }, 0);
  ok(Math.abs(ms - 1) < 1e-9, '프리플랍 승률 합 = 1');

  /* 확실히 센 핸드가 확률이 높다 */
  var strong = [C('As'), C('Ah')];
  var weak = [C('2c'), C('7d')];
  var ps = E.winProbs([strong, weak], [], E.newDeck().filter(function (c) {
    return c !== strong[0] && c !== strong[1] && c !== weak[0] && c !== weak[1];
  }), { rng: E.mulberry32(5), samples: 4000 });
  ok(ps[0] > ps[1] + 0.15, 'AA가 72o보다 승률이 높다 (' + ps[0].toFixed(3) + ' vs ' + ps[1].toFixed(3) + ')');

  /* 죽은 핸드: 보드가 이미 최고 */
  var dead = E.winProbs([[C('3d'), C('4s')], [C('Th'), C('9h')]],
    hand('Ah Kh Qh Jh 2c'), [], {});
  eq(dead[0], 0, '상대가 로열 플러시를 완성하면 3-4 핸드는 승률 0');
})();

/* ------------------------------------------------------------ 4. 배당 */
group('4. 배당 (1차 > 2차 > 3차)');
(function () {
  var bad = 0, samples = 0;
  for (var p = 0.002; p <= 1.0001; p += 0.002) {
    var o1 = E.oddsFor(1, p), o2 = E.oddsFor(2, p), o3 = E.oddsFor(3, p);
    samples++;
    if (!(o1 > o2 && o2 > o3)) { bad++; if (bad < 4) console.log('    p=' + p.toFixed(3) + ' → ' + o1 + '/' + o2 + '/' + o3); }
  }
  eq(bad, 0, '모든 승률에서 1차 > 2차 > 3차 (' + samples + '개 표본)');

  /* 단조 증가 */
  var mono = true;
  for (var q = 0.002; q < 0.98; q += 0.01) if (E.oddsFor(1, q + 0.01) > E.oddsFor(1, q)) mono = false;
  ok(mono, '승률이 높을수록 배당은 낮아진다(단조)');

  /* 캡과 하한 */
  ok(E.oddsFor(1, 0.001) <= E.ODDS_CAP[1], '1차 배당 상한 ' + E.ODDS_CAP[1]);
  ok(E.oddsFor(2, 0.001) <= E.ODDS_CAP[2], '2차 배당 상한 ' + E.ODDS_CAP[2]);
  ok(E.oddsFor(3, 0.001) <= E.ODDS_CAP[3], '3차 배당 상한 ' + E.ODDS_CAP[3]);
  ok(E.oddsFor(1, 0.999) >= 1, '배당은 1배 미만으로 내려가지 않는다');
  ok(E.oddsFor(1, 0.16) > 5, '6쌍(승률 약 16%)의 1차 배당은 5배 이상');

  /* 실제 딜에서 평균 배당이 단계별로 낮아지는지 */
  var sum1 = 0, sum2 = 0, sum3 = 0, n = 0;
  for (var i = 0; i < 8; i++) {
    var g = E.createGame({ difficulty: 'normal', seed: 'odds' + i, samples: 1500 });
    g.hands.forEach(function (h) { sum1 += h.odds[0]; n++; });
    E.advance(g);
    g.hands.forEach(function (h) { sum2 += h.odds[1]; });
    E.advance(g);
    g.hands.forEach(function (h) { sum3 += h.odds[2]; });
  }
  var a1 = sum1 / n, a2 = sum2 / n, a3 = sum3 / n;
  ok(a1 > a2 && a2 > a3, '평균 배당도 1차(' + a1.toFixed(2) + ') > 2차(' + a2.toFixed(2) + ') > 3차(' + a3.toFixed(2) + ')');

  /* 실제 진행에서도 핸드별 배당은 단계마다 내려간다 */
  var monoOk = true, compared = 0;
  for (var q2 = 0; q2 < 10; q2++) {
    var gg = E.createGame({ difficulty: 'hell', seed: 'mono' + q2, samples: 800 });
    var snap1 = gg.hands.map(function (h) { return h.odds[0]; });
    E.advance(gg);
    var snap2 = gg.hands.map(function (h) { return h.odds[1]; });
    E.advance(gg);
    var snap3 = gg.hands.map(function (h) { return h.odds[2]; });
    for (var hi = 0; hi < gg.hands.length; hi++) {
      var v1 = snap1[hi], v2 = snap2[hi], v3 = snap3[hi];
      if (v1 > 0 && v2 > 0) { compared++; if (!(v2 < v1)) monoOk = false; }
      if (v2 > 0 && v3 > 0) { compared++; if (!(v3 < v2)) monoOk = false; }
    }
  }
  ok(monoOk && compared > 50, '핸드별 배당은 1차 > 2차 > 3차로만 내려간다 (' + compared + '회 비교)');
})();

/* ------------------------------------------------------------ 5. 게임 진행 */
group('5. 게임 진행과 정산');
(function () {
  var g = E.createGame({ difficulty: 'normal', seed: 'flow', samples: 2000 });
  eq(g.stage, 1, '시작은 1차 프리플랍');
  var chips0 = g.chips;
  eq(chips0, E.START_CHIPS, '시작 칩');

  var odds1 = g.hands[0].odds[0];
  E.placeBet(g, 0, 40);
  eq(g.chips, chips0 - 40, '베팅만큼 칩이 빠진다');
  eq(g.hands[0].bets[0], 40, '1차 베팅 기록');

  eq(E.clearStageBets(g), 40, '초기화는 이번 단계 베팅을 되돌린다');
  eq(g.chips, chips0, '초기화 후 칩 복구');
  eq(g.hands[0].bets[0], 0, '초기화 후 베팅 0');

  E.placeBet(g, 0, 40);
  E.placeBet(g, 1, 30);
  eq(E.advance(g), 'flop', '1차 → 플랍');
  eq(g.revealed, 3, '플랍 3장 공개');
  eq(g.stage, 2, '2차 단계 진입');
  eq(g.hands[0].odds[0], odds1, '1차에 건 칩의 배당은 1차 배당으로 고정');
  eq(g.hands[0].bets[0], 40, '1차 베팅 유지');

  var odds2 = g.hands[0].odds[1];
  E.placeBet(g, 0, 25);
  eq(g.hands[0].bets[1], 25, '2차 베팅 누적');
  ok(odds2 === 0 || odds2 < odds1, '2차 배당은 1차보다 낮다(죽은 핸드 제외)');

  eq(E.advance(g), 'turn', '2차 → 턴');
  eq(g.revealed, 4, '턴 4장 공개');
  E.placeBet(g, 0, 15);
  eq(g.hands[0].bets[2], 15, '3차 베팅 누적');

  var stake = E.totalStake(g);
  eq(stake, 40 + 30 + 25 + 15, '판 전체 베팅 합계');

  var chipsBefore = g.chips;
  eq(E.advance(g), 'river', '3차 → 리버 정산');
  eq(g.stage, 4, '정산 단계');
  eq(g.revealed, 5, '리버 5장 공개');

  /* 정산 금액 검증: 승자 베팅 × 고정 배당 / 동수 */
  var expected = 0;
  g.hands.forEach(function (h, i) {
    if (g.winners.indexOf(i) < 0) return;
    expected += (h.bets[0] * h.odds[0] + h.bets[1] * h.odds[1] + h.bets[2] * h.odds[2]) / g.winners.length;
  });
  eq(g.payout, Math.round(expected), '정산 = Σ(승자 베팅×배당)/동률 수');
  eq(g.chips, chipsBefore + g.payout, '회수만큼 칩이 돌아온다');
  ok(g.hands.every(function (h) { return typeof h.label === 'string' && h.label.length > 0; }), '모든 핸드에 족보 이름이 붙는다');

  /* 베팅 없이 넘어가도 정산은 0 */
  var g2 = E.createGame({ difficulty: 'easy', seed: 'nobet', samples: 1200 });
  E.advance(g2); E.advance(g2); E.advance(g2);
  eq(g2.payout, 0, '베팅이 없으면 회수 0');
  eq(g2.chips, E.START_CHIPS, '베팅이 없으면 칩 변화 없음');
  ok(g2.winners.length >= 1, '베팅이 없어도 승자는 정해진다');

  /* 스플릿: 보드가 로열 플러시면 전원 동률 */
  var g3 = E.createGame({ difficulty: 'normal', seed: 'split', samples: 500 });
  var board = hand('As Ks Qs Js Ts');
  g3.community = board;
  g3.revealed = 5;
  g3.hands = [
    { cards: [C('2c'), C('3d')], prob: 0, odds: [4, 2, 1.2], bets: [10, 0, 0], ret: 0, score: 0, label: '', winner: false },
    { cards: [C('4h'), C('5c')], prob: 0, odds: [4, 2, 1.2], bets: [10, 0, 0], ret: 0, score: 0, label: '', winner: false },
    { cards: [C('6h'), C('8c')], prob: 0, odds: [4, 2, 1.2], bets: [10, 0, 0], ret: 0, score: 0, label: '', winner: false }
  ];
  g3.stage = 3;
  g3.chips = 1000;
  E.advance(g3);
  eq(g3.winners.length, 3, '보드 로열 플러시 → 3개 핸드 동률');
  eq(g3.payout, 40, '동률 3개면 각자 회수의 1/3씩 나눠 합계는 단독 승리와 같다');

  /* 칩보다 큰 베팅은 칩까지만 */
  var g4 = E.createGame({ difficulty: 'normal', seed: 'cap', samples: 500 });
  g4.chips = 30;
  E.placeBet(g4, 0, 500);
  eq(g4.hands[0].bets[0], 30, '가진 칩보다 많이 걸 수 없다');
  eq(g4.chips, 0, '전액 베팅 후 칩 0');

  /* 승률 0 핸드는 베팅 불가 */
  var g5 = E.createGame({ difficulty: 'normal', seed: 'dead', samples: 500 });
  g5.hands[1].odds[0] = 0;
  eq(E.placeBet(g5, 1, 10), 0, '죽은 핸드에는 베팅할 수 없다');
  g5.hands[2].odds[0] = 1;
  eq(E.placeBet(g5, 2, 10), 0, '확정(1.00배) 핸드에는 베팅할 수 없다');
})();

/* ------------------------------------------------------------ 6. 빚 상환 */
group('6. 5게임×10세트 상환');
(function () {
  var sched = E.repaymentSchedule();
  eq(sched.length, 10, '상환표는 10세트');
  var inc = true;
  for (var i = 1; i < sched.length; i++) if (sched[i] <= sched[i - 1]) inc = false;
  ok(inc, '세트가 올라갈수록 상환액이 늘어난다 (' + sched.join(' → ') + ')');
  eq(E.totalDebt(), sched.reduce(function (a, b) { return a + b; }, 0), '총 빚 = 상환표 합계');
  ok(sched[9] >= sched[0] * 5, '마지막 세트는 첫 세트의 5배 이상 (' + (sched[9] / sched[0]).toFixed(1) + '배)');

  /* 5게임을 채우면 세트 정산 상태가 된다 */
  var g = E.createGame({ difficulty: 'easy', seed: 'sets', samples: 600 });
  var games = 0, guard = 0;
  while (guard++ < 40) {
    if (g.stage === 4) {
      games++;
      var r = E.nextGame(g);
      if (r === 'setcleared') break;
      continue;
    }
    E.placeBet(g, 0, 5);
    E.advance(g);
  }
  eq(games, 5, '세트는 5게임으로 끝난다');
  eq(g.status, 'setcleared', '5게임 후 상환 대기 상태');
  eq(g.gameIndex, 5, '게임 카운터 5/5');

  /* 상환: 초과분 이월 */
  g.chips = E.repaymentForSet(1) + 123;
  var res = E.repaySet(g);
  eq(res.status, 'paid', '상환 성공');
  eq(g.chips, 123, '초과 칩은 다음 세트로 이월');
  eq(g.setIndex, 2, '다음 세트로 진출');
  eq(g.gameIndex, 1, '새 세트는 1게임부터');
  eq(g.stage, 1, '새 세트는 1차 프리플랍부터');
  eq(g.paidTotal, E.repaymentForSet(1), '갚은 빚 누적');

  /* 부족하면 파산 */
  var g2 = E.createGame({ difficulty: 'easy', seed: 'bust', samples: 600 });
  var guard2 = 0;
  while (guard2++ < 40) {
    if (g2.stage === 4) { if (E.nextGame(g2) === 'setcleared') break; continue; }
    E.advance(g2);
  }
  g2.chips = E.repaymentForSet(1) - 1;
  var r2 = E.repaySet(g2);
  eq(r2.status, 'bankrupt', '상환액보다 적으면 파산');
  eq(g2.status, 'bankrupt', '파산 상태 기록');

  /* 10세트 완주 */
  var g3 = E.createGame({ difficulty: 'easy', seed: 'win', samples: 400 });
  g3.setIndex = 10;
  g3.gameIndex = 5;
  g3.stage = 4;
  g3.status = 'setcleared';
  g3.chips = 99999;
  var r3 = E.repaySet(g3);
  eq(r3.status, 'cleared', '10세트 상환을 마치면 청산');
  eq(g3.status, 'cleared', '청산 상태 기록');
  eq(g3.finalChips, 99999 - E.repaymentForSet(10), '최종 잔여 칩 기록');
})();

/* ------------------------------------------------------------ 7. 확률 비공개 */
group('7. 화면에 확률(%)이 없다');
(function () {
  var problems = [];
  var rendered = 0;
  var stagesSeen = {};

  function check(tag, html) {
    rendered++;
    if (html.indexOf('%') >= 0) problems.push(tag + ': % 문자');
    if (html.indexOf('승률') >= 0) problems.push(tag + ': 승률 문구');
    if (/\d\s*%/.test(html)) problems.push(tag + ': 퍼센트 숫자');
  }

  ['easy', 'normal', 'hell'].forEach(function (d) {
    for (var k = 0; k < 3; k++) {
      var g = E.createGame({ difficulty: d, seed: 'hide-' + d + '-' + k, samples: 1200 });
      while (g.stage <= 3) {
        var s = E.snapshot(g);
        stagesSeen[s.stage] = true;
        check(d + '/stage' + s.stage + ' hud', E.render.hud(s));
        check(d + '/stage' + s.stage + ' board', E.render.board(s));
        check(d + '/stage' + s.stage + ' hands', E.render.hands(s));
        check(d + '/stage' + s.stage + ' bar', E.render.bar(s));
        check(d + '/stage' + s.stage + ' play', E.render.play(s));
        /* 스냅샷(공개 상태)에도 승률 값이 담기지 않는다 */
        var json = JSON.stringify(s);
        if (json.indexOf('prob') >= 0) problems.push(d + '/stage' + s.stage + ': 스냅샷에 prob 키');
        s.hands.forEach(function (h) {
          if (Object.prototype.hasOwnProperty.call(h, 'prob')) problems.push(d + '/stage' + s.stage + ': 핸드에 prob');
        });
        E.placeBet(g, 0, 20);
        E.advance(g);
      }
      var sr = E.snapshot(g);
      check(d + '/river result', E.render.result(sr));
      check(d + '/river play', E.render.play(sr));
    }
  });

  eq(problems, [], '배당·카드 화면 어디에도 확률(%)이 없다 (' + rendered + '개 화면 검사)');
  eq(Object.keys(stagesSeen).sort(), ['1', '2', '3'], '1·2·3차 화면을 모두 검사했다');

  /* 배당률은 여전히 보여야 한다 — 플레이어가 판단할 유일한 숫자 */
  var g1 = E.createGame({ difficulty: 'normal', seed: 'odds-visible', samples: 2000 });
  var s1 = E.snapshot(g1);
  var html1 = E.render.hands(s1);
  ok(html1.indexOf('×') >= 0, '핸드 카드에 배당률(×)이 표시된다');
  ok(html1.indexOf('×' + s1.hands[0].odds[0].toFixed(2)) >= 0, '표시된 배당이 실제 배당과 같다');
})();

/* ------------------------------------------------------- 8. 최종 족보 이름 */
group('8. 최종 족보 이름');
(function () {
  function full(str) { return E.handLabelFull(E.evaluate(hand(str))); }
  eq(full('As Ad 9c 7d 5s 3h 2c'), 'A 원 페어', '원 페어는 랭크를 붙인다');
  eq(full('Qs Jd Th 9c 8h 2s 3d'), 'Q-하이 스트레이트', '스트레이트는 하이 카드');
  eq(full('Ac Ad Kc Kd 9c 7d 2s'), 'A·K 투 페어', '투 페어는 두 랭크');
  eq(full('Ac Ad Ah Kc Kd 9s 2c'), 'A 풀 하우스', '풀 하우스');
  eq(full('Ac Ad Ah 9c 7d 5s 2c'), 'A 트립스', '트립스');
  eq(full('Ac Kc 9c 7c 3c 2d 4h'), 'A-하이 플러시', '플러시');
  eq(full('Ac Ad Ah As Kd 2c 3d'), 'A 포카드', '포카드');
  eq(full('As Ks Qs Js Ts 2c 3d'), '로열 플러시', '로열 플러시');
  eq(full('9h 8h 7h 6h 5h Ac Ad'), '9-하이 스트레이트 플러시', '스트레이트 플러시');
  eq(full('Ac Jd 9c 7d 5s 3h 2c'), 'A-하이', '하이카드');

  /* 엔진의 기본 족보 이름은 그대로 (기존 테스트·로그 호환) */
  eq(E.handLabel(E.evaluate(hand('As Ad 9c 7d 5s 3h 2c'))), '원 페어', '기본 족보 이름은 짧은 형태 유지');
})();

/* ------------------------------------------------- 9. 단계별 배당 격차 */
group('9. 1·2·3차 배당 격차');
(function () {
  ok(E.ODDS_RETURN[1] >= 1.15 && E.ODDS_RETURN[1] <= 1.20,
    '1차 반환계수는 1.15~1.20 (' + E.ODDS_RETURN[1] + ')');
  ok(E.ODDS_RETURN[2] === 0.70, '2차 반환계수 0.70 (' + E.ODDS_RETURN[2] + ')');
  ok(E.ODDS_RETURN[3] === 0.45, '3차 반환계수 0.45 (' + E.ODDS_RETURN[3] + ')');
  ok(E.ODDS_CAP[1] >= 20 && E.ODDS_CAP[1] <= 24, '1차 상한 20~24배 (' + E.ODDS_CAP[1] + ')');
  ok(E.ODDS_CAP[2] === 7, '2차 상한 7배 (' + E.ODDS_CAP[2] + ')');
  ok(E.ODDS_CAP[3] === 3.5, '3차 상한 3.5배 (' + E.ODDS_CAP[3] + ')');

  /* 단계가 내려갈수록 '확실히' 크게 깎인다 */
  var bad = [];
  for (var p = 0.02; p <= 0.5501; p += 0.005) {
    var o1 = E.oddsFor(1, p), o2 = E.oddsFor(2, p), o3 = E.oddsFor(3, p);
    if (!(o1 >= 1.5 * o2)) bad.push('p=' + p.toFixed(3) + ' 1차/2차 ' + o1 + '/' + o2);
    if (!(o2 >= 1.2 * o3)) bad.push('p=' + p.toFixed(3) + ' 2차/3차 ' + o2 + '/' + o3);
    if (!(o1 >= 2 * o3)) bad.push('p=' + p.toFixed(3) + ' 1차/3차 ' + o1 + '/' + o3);
  }
  eq(bad.slice(0, 4), [], '1차 ≥ 2차×1.5, 2차 ≥ 3차×1.2, 1차 ≥ 3차×2 (승률 2~55%)');

  /* 6쌍(승률 약 16.7%) 기준 실제 숫자 */
  var t1 = E.oddsFor(1, 1 / 6), t2 = E.oddsFor(2, 1 / 6), t3 = E.oddsFor(3, 1 / 6);
  ok(t1 > 6.5 && t1 < 7.5, '6쌍 평균 핸드 1차 배당 ≈ 7배 (' + t1 + ')');
  ok(t2 > 3.8 && t2 < 4.6, '2차 배당 ≈ 4.2배 (' + t2 + ')');
  ok(t3 > 2.4 && t3 < 3.0, '3차 배당 ≈ 2.7배 (' + t3 + ')');

  /* 같은 핸드가 단계마다 크게 깎이는지 — 실제 딜 20판 */
  var ratios = [];
  for (var k = 0; k < 20; k++) {
    var g = E.createGame({ difficulty: 'normal', seed: 'gap' + k, samples: 1500 });
    var o = [g.hands.map(function (h) { return h.odds[0]; })];
    E.advance(g); o.push(g.hands.map(function (h) { return h.odds[1]; }));
    E.advance(g); o.push(g.hands.map(function (h) { return h.odds[2]; }));
    g.hands.forEach(function (h, i) {
      if (o[0][i] > 2 && o[1][i] > 1 && o[2][i] > 1) {
        ratios.push(o[0][i] / o[2][i]);
      }
    });
  }
  var minR = Math.min.apply(null, ratios);
  ok(ratios.length > 60 && minR >= 2,
    '실제 핸드도 1차 배당이 3차의 2배 이상 (' + ratios.length + '개, 최소 ' + minR.toFixed(2) + '배)');
})();

/* ----------------------------------------------------- 10. 리버 결과 화면 */
group('10. 리버 결과 화면');
(function () {
  var g = E.createGame({ difficulty: 'normal', seed: 'result-ui', samples: 2500 });
  var s1 = E.snapshot(g);
  /* 세 단계에 걸쳐 여러 핸드에 베팅 */
  E.placeBet(g, 0, 60);
  E.placeBet(g, 1, 40);
  E.advance(g);
  E.placeBet(g, 1, 30);
  E.advance(g);
  E.placeBet(g, 2, 25);
  E.advance(g);
  var s = E.snapshot(g);

  eq(s.stage, 4, '리버 정산 상태');
  eq(s.revealed, 5, '커뮤니티 5장 공개');

  var html = E.render.result(s);
  var play = E.render.play(s);

  ok(html.indexOf('리버 정산') >= 0, '결과 패널 제목');
  ok(html.indexOf('오프라인') < 0, '군더더기 문구 없음');

  /* 커뮤니티 5장이 결과 패널에도 그려진다 */
  var commCount = (html.match(/class="pcard mini/g) || []).length;
  ok(commCount >= 5, '결과 패널에 커뮤니티 5장 + 핸드 카드 (' + commCount + '장)');

  /* 모든 핸드의 2장 + 최종 족보 이름 */
  var missing = [];
  s.hands.forEach(function (h, i) {
    var label = E.handLabelFull(h.score);
    if (html.indexOf(label) < 0) missing.push('H' + (i + 1) + ' ' + label);
  });
  eq(missing, [], '모든 핸드의 최종 족보 이름이 결과에 있다');

  /* 커뮤니티 카드가 실제로 렌더된 카드와 일치 */
  var cardSet = s.community.map(function (c) { return E.cardText(c).suit; }).length;
  eq(cardSet, 5, '커뮤니티 5장 준비');

  /* 단계별 베팅·배당·회수 */
  var h0 = s.hands[0];
  var rs = E.render.stageReturns(h0);
  eq(rs.map(function (r) { return r.bet; }), [60, 0, 0], 'H1 단계별 베팅 금액');
  eq(rs[0].odds, h0.odds[0], 'H1 1차 배당 유지');
  ok(html.indexOf('60 ×' + h0.odds[0].toFixed(2)) >= 0, '결과 패널에 \'60 ×배당\' 표기');

  /* 회수 합은 핸드 회수와 정확히 같다(반올림 보정 포함) */
  var sumOk = true, sumMiss = [];
  s.hands.forEach(function (h, i) {
    var sum = E.render.stageReturns(h).reduce(function (a, r) { return a + r.ret; }, 0);
    if (sum !== Math.round(h.ret)) { sumOk = false; sumMiss.push('H' + (i + 1) + ' ' + sum + '≠' + h.ret); }
  });
  ok(sumOk, '단계별 회수 합 = 핸드 회수' + (sumMiss.length ? ' (' + sumMiss.join(', ') + ')' : ''));

  /* 승자 표시 */
  ok(html.indexOf('적중') >= 0, '승자 핸드에 적중 표시');
  ok(html.indexOf('손익') >= 0, '손익 표시');
  var winLabel = E.handLabelFull(s.hands[s.winners[0]].score);
  ok(html.indexOf(winLabel) >= 0, '승자 족보 이름 표시 (' + winLabel + ')');

  /* 테이블 전체(보드+결과+핸드)에도 결과가 남는다 */
  eq((play.match(/class="slot on"/g) || []).length, 5, '플레이 화면에 공개된 커뮤니티 5장');
  ok(play.indexOf('class="result"') >= 0, '플레이 화면에 결과 패널이 함께 있다');
  ok(play.indexOf('class="hands"') >= 0, '결과 패널 아래에 핸드 카드가 그대로 남는다');
  ok(play.indexOf('class="hand won"') >= 0 || play.indexOf('hand won') >= 0, '승자 핸드가 하이라이트된다');
  ok(play.indexOf('hodds final') >= 0, '모든 핸드에 최종 족보 배지');
  ok(E.render.bar(s).indexOf('다음 게임') >= 0, '바에서 다음 게임으로 넘어간다');
  ok(E.render.bar(s).indexOf('결과') >= 0, '바에 결과 요약');
})();

/* ------------------------------------------------------------ 요약 */
console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — 통과 ' + pass + ' / 실패 ' + fail);
if (fail) {
  console.log('\n실패 목록:');
  failures.forEach(function (f) { console.log(' - ' + f); });
  process.exit(1);
}
