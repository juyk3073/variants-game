/* 홀덤 다중 핸드 베팅 — 엔진 단위 테스트 (v9: 2·6·9쌍 · 파산 전 리버 확인)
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
  eq(E.DIFFICULTIES.easy.hands, 2, '쉬움 = 2쌍');
  eq(E.DIFFICULTIES.normal.hands, 6, '어려움 = 6쌍');
  eq(E.DIFFICULTIES.hell.hands, 9, '매우 어려움 = 9쌍');
  ok(E.DIFFICULTIES.easy.note.indexOf('2쌍') >= 0, '쉬움 설명에 2쌍 표기');
  ok(E.DIFFICULTIES.normal.note.indexOf('6쌍') >= 0, '어려움 설명에 6쌍 표기');
  ok(E.DIFFICULTIES.hell.note.indexOf('9쌍') >= 0, '매우 어려움 설명에 9쌍 표기');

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

/* ------------------------------------------- 4. 유동 공통 배율 (v27, K × 단계 계수 0.95/0.779/0.646) */
group('4. 유동 공통 배율 — 생존 핸드 수 K × 단계 계수 0.95/0.779/0.646(내림, 전체 ×0.95) · 양방 불가능');
(function () {
  var KEYS = ['easy', 'normal4', 'normal', 'hell'];
  eq(E.DIFFICULTY_KEYS, KEYS, '난이도 키 순서 (easy·normal4·normal·hell)');
  eq(typeof E.oddsFor, 'undefined', 'v21: 핸드별 승률 기반 oddsFor(동적 배율) 제거');
  eq(typeof E.FIXED_ODDS, 'undefined', 'v21: v20 난이도×단계 고정 배율표 FIXED_ODDS 제거');
  eq(typeof E.ODDS_FLOOR, 'undefined', 'v21: 배율 하한(ODDS_FLOOR) 없음');

  /* v27: 기본 단계 계수 [1.00, 0.82, 0.68] × 0.95 = [0.95, 0.779, 0.646] */
  var F = E.STAGE_FACTOR;
  var BF = E.BASE_STAGE_FACTOR;
  ok(Array.isArray(F) && F.length === 4 && F[0] === 0, 'v27: STAGE_FACTOR[0]=0 과 1~3차 계수');
  eq(F.slice(1), [0.95, 0.779, 0.646], 'v27: STAGE_FACTOR = [0, 0.95, 0.779, 0.646]');
  eq(E.STAGE_FACTOR_BP, [0, 9500, 7790, 6460], 'v27: 1/10000 정수 계수 [0, 9500, 7790, 6460]');
  eq(E.PAYOUT_SCALE, 0.95, 'v27: 전체 배율 ×0.95 (PAYOUT_SCALE = 0.95)');
  eq(BF.slice(1), [1.00, 0.82, 0.68], 'v27: 기본 단계 계수 [1.00, 0.82, 0.68]');
  ok([1, 2, 3].every(function (s) { return Math.abs(F[s] - BF[s] * E.PAYOUT_SCALE) < 1e-12; }), 'v27: STAGE_FACTOR = 기본 계수 × 0.95');
  ok(F[1] > F[2] && F[2] > F[3], 'v27: 1차 > 2차 > 3차 계수 (' + F.slice(1).join(' > ') + ')');
  ok(Math.round((F[1] - F[2]) * 100) >= 17 && Math.round((F[2] - F[3]) * 100) >= 13, 'v27: 계수 격차 (1차−2차 0.171 · 2차−3차 0.133)');

  /* K × 계수 내림 공식 — 부동소수 오차 없이 정확한 소수 둘째 자리 */
  eq(E.stageOdds(1, 2), 1.9, 'v27: stageOdds(1차, K=2) = 1.90 (2×0.95)');
  eq(E.stageOdds(1, 4), 3.8, 'v27: stageOdds(1차, K=4) = 3.80 (4×0.95)');
  eq(E.stageOdds(1, 6), 5.7, 'v27: stageOdds(1차, K=6) = 5.70 (6×0.95)');
  eq(E.stageOdds(1, 9), 8.55, 'v27: stageOdds(1차, K=9) = 8.55 (9×0.95)');
  eq(E.stageOdds(2, 3), 2.33, 'v27: stageOdds(2차, K=3) = 2.33 (3×0.779 내림)');
  eq(E.stageOdds(2, 4), 3.11, 'v27: stageOdds(2차, K=4) = 3.11 (4×0.779 내림)');
  eq(E.stageOdds(2, 6), 4.67, 'v27: stageOdds(2차, K=6) = 4.67 (6×0.779 내림)');
  eq(E.stageOdds(2, 9), 7.01, 'v27: stageOdds(2차, K=9) = 7.01 (9×0.779 내림)');
  eq(E.stageOdds(3, 2), 1.29, 'v27: stageOdds(3차, K=2) = 1.29 (하한 없음)');
  eq(E.stageOdds(3, 3), 1.93, 'v27: stageOdds(3차, K=3) = 1.93 (3×0.646 내림)');
  eq(E.stageOdds(3, 4), 2.58, 'v27: stageOdds(3차, K=4) = 2.58 (4×0.646 내림)');
  eq(E.stageOdds(3, 5), 3.23, 'v27: stageOdds(3차, K=5) = 3.23 (5×0.646 내림)');
  eq(E.stageOdds(3, 6), 3.87, 'v27: stageOdds(3차, K=6) = 3.87 (6×0.646 내림)');
  eq(E.stageOdds(3, 9), 5.81, 'v27: stageOdds(3차, K=9) = 5.81 (9×0.646 내림)');
  eq(E.stageOdds(0, 5), 0, 'v22: stageOdds(0, K) = 0');
  eq(E.stageOdds(4, 5), 0, 'v22: stageOdds(4, K) = 0');
  eq(E.stageOdds(2, 0), 0, 'v22: stageOdds(K=0) = 0');
  eq(E.stageOdds(2, 1), 0, 'v22: stageOdds(K=1, 승리 확정) = 0');

  /* 전 K(2~9) × 전 단계: 내림(K×계수) 공식 그대로.
   * 1차는 배율 = 내림(K × 0.95) < K (평균 EV 0.95 < 1) — 좋은 패만 +EV.
   * 2·3차는 배율 < K (1/K 균등 회수율 ≤ 계수 < 1). */
  var floorOk = true, stage23Loss = true, stage1Below = true, stage1Formula = true;
  for (var kk = 2; kk <= 9; kk++) {
    for (var st = 1; st <= 3; st++) {
      var oo = E.stageOdds(st, kk);
      if (oo !== Math.floor(kk * E.STAGE_FACTOR_BP[st] / 100) / 100) floorOk = false;
      if (st >= 2) {
        if (!(oo < kk)) stage23Loss = false;
        if (!(oo / kk <= F[st] + 1e-9)) stage23Loss = false;
      } else {
        if (!(oo < kk)) stage1Below = false;
        if (oo !== Math.floor(kk * 95) / 100) stage1Formula = false;
      }
    }
  }
  ok(floorOk, 'v27: 모든 K·단계에서 stageOdds = floor(K × BP / 100) / 100 (정수 연산)');
  ok(stage1Formula, 'v27: 1차 배율 = floor(K × 0.95 × 100) / 100');
  ok(stage1Below, 'v27: 1차 배율도 모든 K에서 < K (평균 핸드 EV 0.95 < 1)');
  ok(stage23Loss, 'v27: 2·3차는 모든 K에서 배율 < K → 생존 K개에 1/K씩 균등 분산해도 회수율 < 1 (양방 불가)');
  KEYS.forEach(function (k) {
    var N2 = E.DIFFICULTIES[k].hands;
    ok(E.maxBetHands(N2) < N2, k + ': 1차 계수 0.95여도 maxBetHands(' + E.maxBetHands(N2) + ') < ' + N2 + ' → 전 핸드 분산(무위험 양방) 불가');
  });

  /* 2·3차: 남은 K개에 1/K씩 걸면 회수율이 계수 그대로(0.82·0.68) < 1 */
  [2, 3].forEach(function (st2) {
    [2, 3, 4, 6, 9].forEach(function (k3) {
      ok(E.stageOdds(st2, k3) / k3 <= F[st2] + 1e-9 && E.stageOdds(st2, k3) / k3 < 1,
        'v22: ' + st2 + '차 K=' + k3 + ' 1/' + k3 + ' 분산 회수율 ' + (E.stageOdds(st2, k3) / k3).toFixed(4) + ' < 1');
    });
  });

  /* 1차 vs 2차 차이 — K=N에서 1차 − 2차 = 0.171 × N 내외 */
  KEYS.forEach(function (k) {
    var N = E.DIFFICULTIES[k].hands;
    var d12 = Math.round((E.stageOdds(1, N) - E.stageOdds(2, N)) * 100);
    ok(d12 >= 34, k + ': 1차(' + E.stageOdds(1, N) + ') − 2차(' + E.stageOdds(2, N) + ') = ' + (d12 / 100).toFixed(2) + ' ≥ 0.34');
    ok(E.stageOdds(1, N) === Math.floor(N * 95) / 100, k + ': 1차 배율 ' + E.stageOdds(1, N) + ' = floor(N × 0.95) (평균 핸드 EV 0.95 < 1, 좋은 패만 +EV)');
  });
  ok(E.stageOdds(1, 6) === 5.7 && E.stageOdds(2, 4) === 3.11 && E.stageOdds(3, 3) === 1.93, 'v27 어려움(6쌍): 1차 ×5.70 → 2차(4핸드) ×3.11 → 3차(3핸드) ×1.93');

  /* 실제 딜: 1차 = K=N × 0.96 / 2·3차 = 생존 모든 핸드에 K × 계수(내림) / 탈락 0 / 확정 null */
  KEYS.forEach(function (k) {
    var N = E.DIFFICULTIES[k].hands;
    var o1 = E.stageOdds(1, N);
    var preflopSame = true, stageOk = true, deadZero = true, decidedNull = true;
    var ev2Sum = 0, ev2N = 0, ev3Sum = 0, ev3N = 0;
    var odds2Seen = {}, odds3Seen = {};
    for (var d = 0; d < 60; d++) {
      var g = E.createGame({ difficulty: k, seed: 'v21deal-' + k + '-' + d });
      for (var h1 = 0; h1 < N; h1++) if (g.hands[h1].odds[0] !== o1) preflopSame = false;
      E.advance(g);
      var i2, K2 = 0;
      for (i2 = 0; i2 < N; i2++) if (g.hands[i2].prob > 0) K2++;
      var exp2 = g.decidedEarly ? 0 : E.stageOdds(2, K2);
      for (i2 = 0; i2 < N; i2++) {
        var h2 = g.hands[i2];
        if (g.decidedEarly && g.decidedWinner === i2) { if (h2.odds[1] !== null) decidedNull = false; continue; }
        if (h2.prob <= 0) { if (h2.odds[1] !== 0) deadZero = false; }
        else {
          if (h2.odds[1] !== exp2) stageOk = false;
          ev2Sum += h2.prob * h2.odds[1]; ev2N++;
          odds2Seen[h2.odds[1]] = true;
        }
      }
      if (g.decidedEarly) continue;
      E.advance(g);
      var i3, K3 = 0;
      for (i3 = 0; i3 < N; i3++) if (g.hands[i3].prob > 0) K3++;
      var exp3 = g.decidedEarly ? 0 : E.stageOdds(3, K3);
      for (i3 = 0; i3 < N; i3++) {
        var h3 = g.hands[i3];
        if (g.decidedEarly && g.decidedWinner === i3) { if (h3.odds[2] !== null) decidedNull = false; continue; }
        if (h3.prob <= 0) { if (h3.odds[2] !== 0) deadZero = false; }
        else {
          if (h3.odds[2] !== exp3) stageOk = false;
          ev3Sum += h3.prob * h3.odds[2]; ev3N++;
          odds3Seen[h3.odds[2]] = true;
        }
      }
    }
    ok(preflopSame, k + ': 1차 모든 핸드 배율 = ' + o1);
    ok(stageOk, k + ': 2·3차 생존 핸드 배율 = stageOdds(단계, 그 딜의 생존 K)');
    ok(deadZero, k + ': 승률 0(탈락) 핸드는 배율 0');
    ok(decidedNull, k + ': 승리 확정 핸드는 배율 null');
    var ev2 = ev2Sum / ev2N, ev3 = ev3Sum / ev3N;
    ok(ev2 <= 0.79 && ev2 >= 0.76, k + ': 2차 생존 핸드 평균 EV ' + ev2.toFixed(4) + ' ≈ 0.779 < 1');
    ok(ev3 <= 0.66 && ev3 >= 0.63, k + ': 3차 생존 핸드 평균 EV ' + ev3.toFixed(4) + ' ≈ 0.646 < 1');
    if (N >= 4) {
      ok(Object.keys(odds2Seen).length >= 2, k + ': 2차 배율은 생존 K에 따라 유동 (관측값 ' + Object.keys(odds2Seen).sort().join('·') + ')');
      ok(Object.keys(odds3Seen).length >= 2, k + ': 3차 배율은 생존 K에 따라 유동 (관측값 ' + Object.keys(odds3Seen).sort().join('·') + ')');
    }
  });

  /* 스크린샷 재현: 어려움 6쌍 · 3차 · 3핸드 생존이면 공통 배율 ×1.93, 1/3씩 걸면 0.646배 → 양방 필승법 차단 */
  var shot = null;
  for (var sd = 0; sd < 2000 && !shot; sd++) {
    var gs = E.createGame({ difficulty: 'normal', seed: 'v22-shot-' + sd });
    E.advance(gs);
    if (gs.decidedEarly) continue;
    E.advance(gs);
    if (gs.decidedEarly) continue;
    var aliveShot = 0;
    for (var si = 0; si < gs.hands.length; si++) if (gs.hands[si].odds[2] > 0) aliveShot++;
    if (aliveShot === 3) shot = gs;
  }
  ok(!!shot, 'v22: 어려움 6쌍 3차 3핸드 생존 딜 준비');
  if (shot) {
    var aliveOdds = [];
    for (var sj = 0; sj < shot.hands.length; sj++) if (shot.hands[sj].odds[2] > 0) aliveOdds.push(shot.hands[sj].odds[2]);
    ok(aliveOdds.length === 3 && aliveOdds.every(function (v) { return v === 1.93; }), 'v27: 3핸드 생존 3차 공통 배율 = ×1.93');
    ok(Math.round(aliveOdds[0] / 3 * 100) === 64 && aliveOdds[0] / 3 < 1, 'v27: 3핸드에 1/3씩 걸면 회수율 0.646 (양방 필승법 차단)');
  }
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
group('6. 5게임×5세트 상환 (v24)');
(function () {
  ['easy', 'normal4', 'normal', 'hell'].forEach(function (dk) {
    var sched = E.repaymentSchedule(dk);
    eq(sched.length, 5, dk + ': 상환표는 5세트');
    var inc = true;
    for (var i = 1; i < sched.length; i++) if (sched[i] <= sched[i - 1]) inc = false;
    ok(inc, dk + ': 세트가 올라갈수록 상환액이 늘어난다 (' + sched.join(' → ') + ')');
    eq(E.totalDebt(dk), sched.reduce(function (a, b) { return a + b; }, 0), dk + ': 총 빚 = 상환표 합계');
    ok(sched[4] >= sched[0] * 2, dk + ': 마지막 세트는 첫 세트의 2배 이상 (' + (sched[4] / sched[0]).toFixed(2) + '배)');
  });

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
  g.chips = E.repaymentForSet(1, g.difficulty) + 123;
  var res = E.repaySet(g);
  eq(res.status, 'paid', '상환 성공');
  eq(g.chips, 123, '초과 칩은 다음 세트로 이월');
  eq(g.setIndex, 2, '다음 세트로 진출');
  eq(g.gameIndex, 1, '새 세트는 1게임부터');
  eq(g.stage, 1, '새 세트는 1차 프리플랍부터');
  eq(g.paidTotal, E.repaymentForSet(1, g.difficulty), '갚은 빚 누적');

  /* 부족하면 파산 */
  var g2 = E.createGame({ difficulty: 'easy', seed: 'bust', samples: 600 });
  var guard2 = 0;
  while (guard2++ < 40) {
    if (g2.stage === 4) { if (E.nextGame(g2) === 'setcleared') break; continue; }
    E.advance(g2);
  }
  g2.chips = E.repaymentForSet(1, g2.difficulty) - 1;
  var r2 = E.repaySet(g2);
  eq(r2.status, 'bankrupt', '상환액보다 적으면 파산');
  eq(g2.status, 'bankrupt', '파산 상태 기록');

  /* 5세트 완주 */
  var g3 = E.createGame({ difficulty: 'easy', seed: 'win', samples: 400 });
  g3.setIndex = 5;
  g3.gameIndex = 5;
  g3.stage = 4;
  g3.status = 'setcleared';
  g3.chips = 99999;
  var r3 = E.repaySet(g3);
  eq(r3.status, 'cleared', '5세트 상환을 마치면 청산');
  eq(g3.status, 'cleared', '청산 상태 기록');
  eq(g3.finalChips, 99999 - E.repaymentForSet(5, g3.difficulty), '최종 잔여 칩 기록');
})();

/* ------------------------------------------------------------ 7. 확률 비공개 */
group('7. 화면에 확률(%)이 없다');
(function () {
  var problems = [];
  var rendered = 0;
  var stagesSeen = {};

  function check(tag, html) {
    rendered++;
    /* v13: 베팅 버튼 라벨(+1% · +10% · +50%)의 '%'는 허용하고,
     * 승률·확률로 읽힐 수 있는 다른 '%'는 여전히 금지한다. */
    var cleared = html.replace(/\+1%|\+10%|\+50%/g, '');
    if (cleared.indexOf('%') >= 0) problems.push(tag + ': % 문자');
    if (cleared.indexOf('승률') >= 0) problems.push(tag + ': 승률 문구');
    if (/\d\s*%/.test(cleared)) problems.push(tag + ': 퍼센트 숫자');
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

/* ------------------------------------------- 9. 단계별 유동 배율 (v22) */
group('9. 단계별 유동 배율 — K가 줄면 배율도 내려감 · 1차 ≫ 2차 > 3차');
(function () {
  ['easy', 'normal4', 'normal', 'hell'].forEach(function (k) {
    var N = E.DIFFICULTIES[k].hands;
    var o1 = E.stageOdds(1, N);
    var okVals = true, turnLower = true, kDropLower = true, flopDiff = true, sampled = 0;
    var seenK2 = {}, seenK3 = {};
    for (var d = 0; d < 80; d++) {
      var g = E.createGame({ difficulty: k, seed: 'v21stage-' + k + '-' + d });
      g.hands.forEach(function (h) { if (h.odds[0] !== o1) okVals = false; });
      E.advance(g);
      if (g.decidedEarly) continue;
      var i, K2 = 0, o2 = 0;
      for (i = 0; i < N; i++) if (g.hands[i].prob > 0) { K2++; o2 = g.hands[i].odds[1]; }
      if (o2 !== E.stageOdds(2, K2)) okVals = false;
      if (K2 < N && o2 !== o1) flopDiff = true;
      seenK2[K2] = o2;
      E.advance(g);
      if (g.decidedEarly) continue;
      var K3 = 0, o3 = 0;
      for (i = 0; i < N; i++) if (g.hands[i].prob > 0) { K3++; o3 = g.hands[i].odds[2]; }
      if (o3 !== E.stageOdds(3, K3)) okVals = false;
      seenK3[K3] = o3;
      if (!(o3 < o2)) turnLower = false;
      if (K3 < K2 && !(o3 < E.stageOdds(3, K2))) kDropLower = false;
      sampled++;
    }
    ok(sampled >= 10, k + ': 플랍·턴 미확정 딜 표본 ' + sampled + '개');
    ok(okVals, k + ': 모든 딜에서 배율 = stageOdds(단계, 생존 K) (탈락 0·확정 null 외)');
    ok(turnLower, k + ': 2차 → 3차 배율은 항상 내려간다 (3차 < 2차)');
    ok(kDropLower, k + ': 생존 K가 줄면 같은 단계 배율도 내려간다');
    /* 같은 단계에서 K마다 배율이 정확히 K × 계수(내림) — 표에서 바로 확인 */
    for (var K = 2; K <= N; K++) {
      if (E.stageOdds(2, K) >= E.stageOdds(2, K + 1) && K + 1 <= N) okVals = false;
      if (E.stageOdds(3, K) >= E.stageOdds(3, K + 1) && K + 1 <= N) okVals = false;
    }
    ok(okVals, k + ': K가 클수록 같은 단계 배율이 단조 증가');
    ok(Math.round((o1 - E.stageOdds(2, N)) * 100) >= 34, k + ': 1차 ' + o1 + ' − 2차(K=N) ' + E.stageOdds(2, N) + ' ≥ 0.34 (1·2차 차이 뚜렷)');
    ok(E.stageOdds(2, N) > E.stageOdds(3, 2), k + ': 2차 최고 배율 > 3차 최저 배율');
  });

  /* 같은 단계에서 살아 있는 핸드가 여럿이면 모두 같은 (그 딜의 K 기준) 배율 */
  var sameSample = 0, sameAll = true, kVar = {};
  for (var s = 0; s < 60; s++) {
    var g2 = E.createGame({ difficulty: 'normal', seed: 'v21same-' + s });
    E.advance(g2);
    if (g2.decidedEarly) continue;
    var K2s = 0, vals = {};
    g2.hands.forEach(function (h) { if (h.prob > 0) { K2s++; vals[h.odds[1]] = true; } });
    var ks = Object.keys(vals);
    if (ks.length > 1) sameAll = false;
    if (ks.length === 1) { sameSample++; kVar[K2s] = g2.hands.filter(function (h) { return h.odds[1] > 0; })[0].odds[1]; }
  }
  ok(sameAll && sameSample >= 30, 'v21: 플랍 생존 핸드 배율이 모두 같다 (' + sameSample + '개 딜 확인)');
  ok(Object.keys(kVar).length >= 2, 'v21: 딜마다 생존 K가 달라 공통 배율도 유동 (' +
    Object.keys(kVar).sort(function (a, b) { return a - b; }).map(function (kv) { return 'K=' + kv + '→×' + kVar[kv].toFixed(2); }).join(' · ') + ')');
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
  var handsHtml = E.render.hands(s);
  var play = E.render.play(s);

  ok(html.indexOf('리버 정산') >= 0, '결과 패널 제목');
  ok(html.indexOf('오프라인') < 0, '군더더기 문구 없음');

  /* v13.2: 리버 정산 화면 통합 — 상단 요약에는 중복 미니 커뮤니티·핸드 행이 없다 */
  eq((html.match(/class="pcard mini/g) || []).length, 0, '결과 요약에 중복 미니 커뮤니티 카드 없음');
  ok(html.indexOf('rrow') < 0 && html.indexOf('result-cards') < 0, '중복 핸드 행·미니 커뮤니티 제거');
  ok(html.indexOf('class="result-money"') >= 0 && html.indexOf('베팅') >= 0 && html.indexOf('회수') >= 0 && html.indexOf('손익') >= 0,
    '상단 3칸 요약(베팅 · 회수 · 손익)');

  /* 모든 핸드의 2장 + 최종 족보 이름은 핸드 그리드 카드 안에 있다 */
  var missing = [];
  s.hands.forEach(function (h, i) {
    var label = E.handLabelFull(h.score);
    if (handsHtml.indexOf(label) < 0) missing.push('H' + (i + 1) + ' ' + label);
  });
  eq(missing, [], '모든 핸드의 최종 족보 이름이 핸드 카드에 있다');

  /* 커뮤니티 카드가 실제로 렌더된 카드와 일치 */
  var cardSet = s.community.map(function (c) { return E.cardText(c).suit; }).length;
  eq(cardSet, 5, '커뮤니티 5장 준비');
  eq((play.match(/class="slot on/g) || []).length, 5, '플레이 화면 보드에 공개된 커뮤니티 5장');

  /* 단계별 베팅·배당·회수 */
  var h0 = s.hands[0];
  var rs = E.render.stageReturns(h0);
  eq(rs.map(function (r) { return r.bet; }), [60, 0, 0], 'H1 단계별 베팅 금액');
  eq(rs[0].odds, h0.odds[0], 'H1 1차 배당 유지');
  ok(handsHtml.indexOf('60 ×' + h0.odds[0].toFixed(2)) >= 0, '핸드 카드에 \'60 ×배당\' 표기');

  /* 회수 합은 핸드 회수와 정확히 같다(반올림 보정 포함) */
  var sumOk = true, sumMiss = [];
  s.hands.forEach(function (h, i) {
    var sum = E.render.stageReturns(h).reduce(function (a, r) { return a + r.ret; }, 0);
    if (sum !== Math.round(h.ret)) { sumOk = false; sumMiss.push('H' + (i + 1) + ' ' + sum + '≠' + h.ret); }
  });
  ok(sumOk, '단계별 회수 합 = 핸드 회수' + (sumMiss.length ? ' (' + sumMiss.join(', ') + ')' : ''));

  /* 승자 표시 */
  ok(handsHtml.indexOf('적중') >= 0, '승자 핸드 카드에 적중 표시');
  ok(html.indexOf('손익') >= 0, '손익 표시');
  var winLabel = E.handLabelFull(s.hands[s.winners[0]].score);
  ok(play.indexOf(winLabel) >= 0, '승자 족보 이름 표시 (' + winLabel + ')');

  /* v12/v13.2: 핸드 카드의 회수 표기는 부호 없는 회수 기준 (적중 '회수 N' · 미적중 '회수 0' · 베팅 없음 '—') */
  function rretTexts(hh) {
    return (hh.match(/<span class="rret">[^<]*<\/span>/g) || []).map(function (x) {
      return x.replace(/<[^>]+>/g, '');
    });
  }
  function expectedRret(h) {
    var staked = h.bets[0] + h.bets[1] + h.bets[2];
    return h.ret > 0 ? '회수 ' + E.fmt(h.ret) : (staked > 0 ? '회수 0' : '—');
  }
  var rret = rretTexts(handsHtml);
  eq(rret.length, s.hands.length, '모든 핸드 카드에 회수 표기');
  eq(rret, s.hands.map(expectedRret), '핸드 카드 회수 = 회수 기준 (적중 회수 N · 미적중 회수 0 · 베팅 없음 —)');
  ok(rret.every(function (t) { return !/[+\-]/.test(t); }), '핸드 회수 표기에 +/− 부호 없음');
  ok(rret.some(function (t) { return /^회수 0$/.test(t); }), '미적중 핸드 표기 = 회수 0');
  ok(rret.some(function (t) { return t === '—'; }), '베팅 없는 핸드 표기 = —');
  ok(handsHtml.indexOf('→ ' + E.fmt(h0.ret)) >= 0 || h0.ret === 0, '단계 칸의 회수 표기 유지');

  /* 적중·미적중 핸드 양쪽에 베팅한 판에서 두 표기가 함께 나온다 */
  var probe = E.createGame({ difficulty: 'normal', seed: 'result-ui', samples: 2500 });
  E.advance(probe); E.advance(probe); E.advance(probe);
  var pwin = E.snapshot(probe);
  var wi = pwin.winners[0], li = -1;
  for (var pi = 0; pi < pwin.hands.length; pi++) {
    if (pwin.winners.indexOf(pi) < 0) { li = pi; break; }
  }
  ok(li >= 0, '같은 시드에 미적중 핸드 존재');
  var gl = E.createGame({ difficulty: 'normal', seed: 'result-ui', samples: 2500 });
  E.placeBet(gl, wi, 60);
  E.placeBet(gl, li, 50);
  E.advance(gl); E.advance(gl); E.advance(gl);
  var sl = E.snapshot(gl);
  var slHands = E.render.hands(sl);
  var hitTxt = rretTexts(slHands)[wi];
  var missTxt = rretTexts(slHands)[li];
  eq(hitTxt, '회수 ' + E.fmt(sl.hands[wi].ret), '적중 핸드 카드 = 회수 ' + E.fmt(sl.hands[wi].ret));
  eq(missTxt, '회수 0', '미적중 핸드 카드 = 회수 0');
  ok(hitTxt.indexOf('+') < 0 && hitTxt.indexOf('-') < 0, '적중 회수에 부호 없음');
  ok(E.render.result(sl).indexOf('회수') >= 0 && E.render.result(sl).indexOf(E.fmt(sl.payout)) >= 0 &&
     slHands.indexOf('회수 ' + E.fmt(sl.hands[wi].ret)) >= 0,
    '상단 요약(총 회수)과 핸드 카드 회수(적중 핸드)가 함께 표시된다');

  /* 테이블 전체(보드+결과+핸드)에도 결과가 남는다 */
  eq((play.match(/class="slot on"/g) || []).length, 5, '플레이 화면에 공개된 커뮤니티 5장');
  ok(play.indexOf('class="result"') >= 0, '플레이 화면에 결과 패널이 함께 있다');
  ok(play.indexOf('class="hands') >= 0, '결과 패널 아래에 핸드 카드가 그대로 남는다');
  ok(play.indexOf('class="hand won"') >= 0 || play.indexOf('hand won') >= 0, '승자 핸드가 하이라이트된다');
  ok(play.indexOf('hodds final') >= 0, '모든 핸드에 최종 족보 배지');
  ok(play.indexOf('class="hstages"') >= 0, '핸드 카드 안에 단계별 정산 내역');
  ok(E.render.bar(s).indexOf('결과 확인') >= 0, '리버 결과 바에는 결과 확인 버튼');
  ok(E.render.bar(s).indexOf('다음 게임') < 0, '바에서 다음 게임으로 저절로 넘어가지 않는다');
  ok(E.render.bar(s).indexOf('data-act="next"') >= 0, '결과 확인 버튼이 next 동작을 갖는다');
  ok(E.render.bar(s).indexOf('결과') >= 0, '바에 결과 요약');
  ok(play.indexOf('÷') < 0, '단독 승리에는 ÷ 표기 없음');
})();

/* --------------------------------------------- 15. v12 스플릿 ÷N 표기 */
group('15. v12 스플릿 ÷N 표기');
(function () {
  /* 2인 스플릿: 보드 2·3·4·5·9, H1·H2는 3~7 스트레이트로 동률, H3는 A~5 스트레이트로 패배 */
  var g = E.createGame({ difficulty: 'normal', seed: 'split-v12', samples: 200 });
  g.community = hand('2c 3d 4h 5s 9c');
  g.revealed = 5;
  g.hands = [
    { cards: hand('6h 7h'), prob: 0, odds: [7.5, 2, 1.05], bets: [50, 0, 900], ret: 0, score: 0, label: '', winner: false },
    { cards: hand('6d 7d'), prob: 0, odds: [7.5, 2, 1.05], bets: [20, 0, 0], ret: 0, score: 0, label: '', winner: false },
    { cards: hand('Ah Kh'), prob: 0, odds: [7.5, 2, 1.05], bets: [100, 0, 0], ret: 0, score: 0, label: '', winner: false }
  ];
  g.stage = 3;
  g.chips = 1000;
  eq(E.advance(g), 'river', '3차 → 리버 정산');
  eq(g.winners, [0, 1], '2인 스플릿 (H1·H2 동률)');
  var s = E.snapshot(g);
  /* v13.2: 정산 화면 통합 — 상단 요약 + 핸드 카드 안 단계별 내역 */
  var html = E.render.result(s) + E.render.hands(s);

  eq(s.hands[0].ret, 660, 'H1 회수 660 (1,320 ÷ 2)');
  eq(s.hands[1].ret, 75, 'H2 회수 75 (150 ÷ 2)');
  eq(s.hands[2].ret, 0, 'H3 미적중 회수 0');

  /* 단계 칸: 베팅 × 배당 (÷2) → 절반 회수 */
  ok(html.indexOf('50 ×7.50 (÷2)') >= 0, 'H1 1차 칸 표기 = 50 ×7.50 (÷2)');
  ok(html.indexOf('900 ×1.05 (÷2)') >= 0, 'H1 3차 칸 표기 = 900 ×1.05 (÷2)');
  ok(html.indexOf('→ 188') >= 0, 'H1 1차 ÷2 회수 188');
  ok(html.indexOf('→ 472') >= 0, 'H1 3차 ÷2 회수 472');
  ok(html.indexOf('20 ×7.50 (÷2)') >= 0, 'H2 1차 칸 표기 = 20 ×7.50 (÷2)');
  ok(html.indexOf('→ 75') >= 0, 'H2 1차 ÷2 회수 75');
  eq(s.hands.map(function (h) { return E.render.stageReturns(h).reduce(function (a, r) { return a + r.ret; }, 0); }), [660, 75, 0], '단계별 회수 합 = 핸드 회수');

  /* 뱃지: 적중 · ÷2 나눔 (두 승자 모두) */
  eq((html.match(/적중 · ÷2 나눔/g) || []).length, 2, '승자 두 핸드 뱃지 = 적중 · ÷2 나눔');
  ok(html.indexOf('적중 · 나눔') < 0, '구 뱃지 문구(적중 · 나눔) 없음');
  /* ÷2는 승자 두 핸드의 베팅 칸(3개) + 뱃지(2개) = 5곳 */
  eq((html.match(/÷2/g) || []).length, 5, '÷2 표기는 승자 칸·뱃지에만 (5곳)');

  /* 패자 H3 행: ÷ 표기 없이 원래 배당만, 회수 0 */
  var h3Row = html.slice(html.indexOf('style="--i:2"'));
  ok(h3Row.indexOf('÷') < 0, '미적중 핸드 칸에는 ÷ 표기 없음');
  ok(h3Row.indexOf('100 ×7.50</span>') >= 0, '미적중 칸은 100 ×7.50 그대로');
  ok(h3Row.indexOf('회수 0') >= 0, '미적중 핸드 카드 회수 0');
  ok(html.indexOf('회수 660') >= 0 && html.indexOf('회수 75') >= 0, '승자 카드 회수 = 회수 660 · 회수 75');
  ok(E.render.result(s).indexOf('스플릿 · 7-하이 스트레이트') >= 0, '상단 요약 = 스플릿 · 7-하이 스트레이트');
})();

/* ------------------------------------------------- 11. 파산 전 리버 확인 흐름 */
group('11. 파산 전 리버 확인과 파산 모달');
(function () {
  /* 세트 마지막(5번째) 게임: 리버까지 가면 결과가 먼저 남고, 버튼을 눌러야 세트 정산 */
  var g = E.createGame({ difficulty: 'easy', seed: 'last-river', samples: 1500 });
  g.gameIndex = 5;
  E.placeBet(g, 0, 120);
  E.advance(g);            /* 플랍 */
  E.advance(g);            /* 턴 */
  var chipsBefore = g.chips;
  eq(E.advance(g), 'river', '3차 → 리버 정산');
  eq(g.stage, 4, '리버 정산 상태');
  eq(g.status, 'playing', '리버 직후에는 세트 정산·파산으로 넘어가지 않는다');
  var s = E.snapshot(g);
  eq(s.status, 'playing', '스냅샷 상태도 playing');
  ok(s.chips === chipsBefore + g.payout, '리버 정산으로 칩 반영');
  ok(s.lastGame && s.lastGame.game === 5, '마지막 판 요약이 스냅샷에 있다');
  ok(s.lastGame && s.lastGame.stake === 120, '마지막 판 총 배팅 기록');
  ok(s.lastGame && s.lastGame.payout === g.payout, '마지막 판 회수 기록');
  ok(s.lastGame && s.lastGame.winnerFull && s.lastGame.winnerFull.length > 0, '마지막 판 승자 족보 이름');

  var bar = E.render.bar(s);
  ok(bar.indexOf('세트 정산 확인 →') >= 0, '5번째 게임 리버 바 버튼은 세트 정산 확인 →');
  ok(bar.indexOf('data-act="next"') >= 0, '세트 정산 확인도 next 동작으로 대기');
  ok(E.render.play(s).indexOf('class="result"') >= 0, '리버 결과 패널이 테이블 위에 그대로 보인다');

  /* 버튼을 누른 효과: nextGame → setcleared. 이 시점에야 상환/파산 모달 내용이 나온다. */
  eq(E.nextGame(g), 'setcleared', '세트 정산 확인 버튼을 눌러야 setcleared');
  var need = E.repaymentForSet(1, g.difficulty);
  g.chips = need - 50;   /* 50칩 부족한 파산 상황 */
  var s2 = E.snapshot(g);
  var bk = E.render.bankrupt(s2);
  ok(bk.indexOf('파산') >= 0, '파산 모달 제목');
  ok(bk.indexOf('data-act="restart"') >= 0, '파산 모달 다시 시작 버튼');
  ok(bk.indexOf(s2.lastGame.winnerFull) >= 0, '파산 모달에 방금 끝난 판 승자 족보');
  ok(bk.indexOf('총 배팅') >= 0 && bk.indexOf(E.fmt(s2.lastGame.stake)) >= 0, '파산 모달에 마지막 판 총 배팅');
  ok(bk.indexOf('회수') >= 0 && bk.indexOf(E.fmt(s2.lastGame.payout)) >= 0, '파산 모달에 마지막 판 회수');
  ok(bk.indexOf('50칩 부족') >= 0, '파산 모달에 부족한 금액 (50칩 부족)');

  /* 세트 정산 모달은 칩이 모자라면 파산 모달로 바로 이어진다 */
  var settleBk = E.render.settle(s2);
  ok(settleBk.indexOf('파산') >= 0 && settleBk.indexOf('50칩 부족') >= 0, '세트 정산: 부족하면 파산 모달');

  /* 충분하면 상환 모달 */
  var g3 = E.createGame({ difficulty: 'easy', seed: 'last-river2', samples: 1200 });
  g3.gameIndex = 5;
  E.placeBet(g3, 0, 100);
  E.advance(g3); E.advance(g3); E.advance(g3);
  eq(E.nextGame(g3), 'setcleared', '5번째 게임 후 세트 정산 대기');
  g3.chips = need + 200;
  var s3 = E.snapshot(g3);
  var st = E.render.settle(s3);
  ok(st.indexOf('빚 상환') >= 0 && st.indexOf('data-act="repay"') >= 0, '칩이 충분하면 상환 모달');
  ok(st.indexOf(s3.lastGame.winnerFull) >= 0, '상환 모달에도 마지막 판 요약');
  var paid = E.repaySet(g3);
  eq(paid.status, 'paid', '상환 성공');
  eq(g3.status, 'playing', '상환 후 다음 세트 시작');

  /* 칩 0이어도 리버까지 직접 진행한다 — 세트 정산으로 건너뛰는 버튼이 없다 */
  var g4 = E.createGame({ difficulty: 'normal', seed: 'broke-mid', samples: 1200 });
  g4.chips = 500;
  E.placeBet(g4, 0, 500);
  eq(g4.chips, 0, '올인으로 칩 0');
  var b0 = E.render.bar(E.snapshot(g4));
  ok(b0.indexOf('data-act="skip"') < 0, '칩 0이어도 세트 정산으로 건너뛰지 않는다');
  ok(b0.indexOf('data-act="advance"') >= 0, '칩 0이어도 단계 공개 버튼으로 진행');
  ok(b0.indexOf('보유 칩 없음') >= 0, '칩 0 안내');
  eq(E.advance(g4), 'flop', '칩 0에서도 플랍 공개');
  eq(E.advance(g4), 'turn', '칩 0에서도 턴 공개');
  eq(E.advance(g4), 'river', '칩 0에서도 리버 정산');
  eq(g4.stage, 4, '칩 0이어도 리버 결과 화면');
  eq(g4.status, 'playing', '리버 결과를 본 뒤에야 다음 동작');
  ok(E.render.bar(E.snapshot(g4)).indexOf('결과 확인 →') >= 0, '리버 결과 확인 버튼');
})();

/* --------------------------------------------- 12. UI 조각 · 애니메이션 훅 */
group('12. 2·6·9쌍 그리드와 전환 훅');
(function () {
  ['easy', 'normal', 'hell'].forEach(function (d) {
    var g = E.createGame({ difficulty: d, seed: 'ui-' + d, samples: 1000 });
    var s = E.snapshot(g);
    var handsHtml = E.render.hands(s);
    var expectClass = d === 'easy' ? 'hands n-2' : (d === 'hell' ? 'hands n-9' : 'hands n-6');
    ok(handsHtml.indexOf(expectClass) >= 0, d + ': 그리드 클래스 (' + expectClass + ')');
    eq((handsHtml.match(/class="hand[ "']/g) || []).length, E.DIFFICULTIES[d].hands, d + ': 핸드 카드 ' + E.DIFFICULTIES[d].hands + '개');
    ok(handsHtml.indexOf('style="--i:0"') >= 0, d + ': 핸드 스태거 인덱스');
  });

  /* 커뮤니티 공개 연출 훅: 플랍은 3장, 턴·리버는 새 카드만 reveal */
  var g = E.createGame({ difficulty: 'normal', seed: 'fx', samples: 1200 });
  var s0 = E.snapshot(g);
  ok(/class="hands[^"]* enter/.test(E.render.hands(s0, { enterHands: true })), '새 게임 핸드 페이드인 훅');
  E.advance(g);
  var sFlop = E.snapshot(g);
  var flopBoard = E.render.board(sFlop, 0);
  eq((flopBoard.match(/slot on reveal/g) || []).length, 3, '플랍: 3장이 순차 등장');
  ok(flopBoard.indexOf('--d:0ms') >= 0 && flopBoard.indexOf('--d:150ms') >= 0, '플랍: 75ms 간격 스태거');
  E.advance(g);
  var sTurn = E.snapshot(g);
  var turnBoard = E.render.board(sTurn, 3);
  eq((turnBoard.match(/slot on reveal/g) || []).length, 1, '턴: 새 1장만 등장');
  ok(turnBoard.indexOf('--d:0ms') >= 0, '턴: 첫 지연 0');
  E.advance(g);
  var sRiver = E.snapshot(g);
  var riverBoard = E.render.board(sRiver, 4);
  eq((riverBoard.match(/slot on reveal/g) || []).length, 1, '리버: 새 1장만 등장');
  ok(E.render.play(sRiver).indexOf('class="result"') >= 0, '리버 결과 패널이 등장');

  /* 베팅 변화 하이라이트 훅 (diff 전달 시 flash / did-bet 클래스) */
  var s1 = s0;
  var d1 = { chips: true, stage: true, hands: { 0: { bet: true, odds: false } } };
  ok(E.render.hand(s1, s1.hands[0], 0, d1).indexOf('did-bet') >= 0,
    '베팅한 핸드에 눌림 피드백 훅');
  ok(E.render.hand(s1, s1.hands[0], 0, d1).indexOf('flash') >= 0,
    '베팅 금액 하이라이트 훅');
  ok(E.render.hand(s1, s1.hands[0], 0, { chips: false, hands: { 0: { bet: false, odds: true } } }).indexOf('hodds flash') >= 0,
    '배당 변화 하이라이트 훅');
  ok(E.render.hud(s1, d1).indexOf('stage-change') >= 0, '단계 배지 전환 훅');
  ok(E.render.hud(s1, d1).indexOf('class="flash"') >= 0, '보유 칩 하이라이트 훅');
})();

/* ---------------------------------------- 13. v10 파산 후 미종료 버그 재발 방지 */
group('13. v10 파산 종료 보장 (파산 후 다음 게임으로 이어지지 않는다)');
(function () {
  /* 덱(핸드·커뮤니티)은 시드로 고정된다. 리버 결과까지 미리 계산해
   * 이길 핸드/질 핸드를 골라낸다. */
  function findSeed(pick, difficulty) {
    for (var n = 0; n < 400; n++) {
      var seed = 'broke-v10-' + n;
      var g = E.createGame({ difficulty: difficulty, seed: seed, samples: 1000 });
      var board = g.community.slice(0, 5);
      var scores = g.hands.map(function (h) {
        return E.evaluate([h.cards[0], h.cards[1]].concat(board));
      });
      var best = Math.max.apply(null, scores);
      var winners = [], losers = [];
      for (var i = 0; i < scores.length; i++) {
        if (scores[i] === best) winners.push(i); else losers.push(i);
      }
      var idx = pick(winners, losers);
      if (idx != null) return { seed: seed, index: idx };
    }
    return null;
  }
  function cardKey(g) { return JSON.stringify(g.hands.map(function (h) { return h.cards; })); }

  /* 13-1. 세트 중간 게임: 1차 올인이 리버에서 패배 → 칩 0 → 리버 결과는 먼저 보고,
   * 결과 확인 버튼(nextGame)에서 바로 파산. 다음 게임을 딜하지 않는다. */
  var lose = findSeed(function (w, l) { return l.length ? l[0] : null; }, 'easy');
  ok(!!lose, '질 핸드가 있는 시드 준비');
  var g = E.createGame({ difficulty: 'easy', seed: lose.seed, samples: 1000 });
  eq(g.gameIndex, 1, '세트 1번째 게임');
  eq(E.allIn(g, lose.index), E.START_CHIPS, '질 핸드에 올인');
  eq(g.chips, 0, '올인 직후 보유 칩 0');

  /* 0칩이어도 단계 공개는 막히지 않는다 (이미 건 베팅의 리버 결과를 봐야 하므로) */
  eq(E.advance(g), 'flop', '칩 0에서도 플랍 공개');
  var sFlop = E.snapshot(g);
  var barFlop = E.render.bar(sFlop);
  ok(barFlop.indexOf('보유 칩 없음') >= 0, '칩 0 안내');
  ok(barFlop.indexOf('쇼다운으로 리버까지 자동 공개') >= 0, 'v11: 칩 0 안내 문구 (쇼다운 자동 공개)');
  ok(barFlop.indexOf('쇼다운 · 리버까지 공개 →') >= 0, 'v11: 칩 0 진행 버튼 문구');
  ok(barFlop.indexOf('data-act="advance"') >= 0, '칩 0이어도 단계 공개 버튼');
  ok(barFlop.indexOf('파산') < 0, '리버 결과를 보기 전에 파산 모달로 건너뛰지 않는다');
  eq(g.status, 'playing', '게임 중간에는 아직 playing');

  eq(E.advance(g), 'turn', '칩 0에서도 턴 공개');
  eq(E.advance(g), 'river', '칩 0에서도 리버 정산');
  eq(g.stage, 4, '리버 결과 화면');
  eq(g.status, 'playing', '리버 직후에는 결과 확인 버튼을 기다린다');
  eq(g.chips, 0, '질 핸드 올인으로 회수 0 · 칩 0 유지');
  var handsBefore = cardKey(g), commBefore = JSON.stringify(g.community);
  var sRiver = E.snapshot(g);
  ok(sRiver.lastGame && sRiver.lastGame.game === 1, '마지막 판 요약이 스냅샷에 남는다');
  ok(E.render.bar(sRiver).indexOf('결과 확인 →') >= 0, '1~4게임 리버 버튼은 결과 확인 →');
  ok(E.render.play(sRiver).indexOf('class="result"') >= 0, '마지막 판 결과 패널은 그대로 보인다');

  /* 결과 확인 버튼 = nextGame */
  eq(E.nextGame(g), 'bankrupt', '결과 확인 버튼에서 파산 확정 (다음 게임 아님)');
  eq(g.status, 'bankrupt', 'status = bankrupt');
  eq(g.bankruptReason, 'broke', '파산 사유 = broke (칩 0)');
  eq(g.gameIndex, 1, '게임 번호가 넘어가지 않는다');
  eq(g.stage, 4, '마지막 판 결과 화면 유지');
  eq(cardKey(g), handsBefore, '새 핸드를 딜하지 않는다 (마지막 판 핸드 그대로)');
  eq(JSON.stringify(g.community), commBefore, '커뮤니티도 마지막 판 그대로');

  var sBk = E.snapshot(g);
  eq(sBk.status, 'bankrupt', '스냅샷 상태 bankrupt');
  eq(sBk.bankruptReason, 'broke', '스냅샷 파산 사유');
  var barBk = E.render.bar(sBk);
  ok(barBk.indexOf('파산') >= 0, '파산 바 표시');
  ok(barBk.indexOf('data-act="restart"') >= 0, '파산 바에는 다시 시작 버튼');
  ok(barBk.indexOf('data-act="next"') < 0, '파산 바에 결과 확인(다음 게임) 버튼 없음');
  ok(barBk.indexOf('data-act="advance"') < 0, '파산 바에 단계 진행 버튼 없음');
  ok(barBk.indexOf('다시 시작') >= 0, '파산 바 문구');

  var bk = E.render.bankrupt(sBk);
  ok(bk.indexOf('파산') >= 0, '파산 모달 제목');
  ok(bk.indexOf('1세트 · 1게임') >= 0, '파산 모달에 어느 세트·게임이었는지');
  ok(bk.indexOf('다음 게임에 베팅할 수 없') >= 0, '칩 0 파산 사유 문구');
  ok(bk.indexOf('마지막 1게임') >= 0, '파산 모달에 마지막 판 태그');
  ok(bk.indexOf(sBk.lastGame.winnerFull) >= 0, '파산 모달에 마지막 판 승자 족보');
  ok(bk.indexOf('총 배팅') >= 0 && bk.indexOf('회수') >= 0, '파산 모달에 마지막 판 총 배팅/회수');
  ok(bk.indexOf('data-act="restart"') >= 0, '파산 모달에는 다시 시작 버튼');
  ok(bk.indexOf('data-act="next"') < 0 && bk.indexOf('data-act="repay"') < 0 && bk.indexOf('data-act="close"') < 0,
    '파산 모달에 계속 진행·상환·닫기 버튼이 없다');

  /* 파산 확정 뒤에는 어떤 조작도 상태를 되돌리지 못한다 */
  eq(E.nextGame(g), null, '파산 뒤 nextGame 불가');
  eq(E.advance(g), null, '파산 뒤 advance 불가');
  eq(E.placeBet(g, 0, 10), 0, '파산 뒤 베팅 불가');
  eq(E.allIn(g, 0), 0, '파산 뒤 올인 불가');
  eq(E.clearStageBets(g), 0, '파산 뒤 베팅 초기화 불가');
  eq(E.repaySet(g), null, '파산 뒤 상환 불가');
  eq(g.status, 'bankrupt', '파산 상태 유지');
  eq(g.gameIndex, 1, '파산 뒤에도 게임 번호 그대로');
  eq(cardKey(g), handsBefore, '파산 뒤에도 핸드가 바뀌지 않는다');

  /* 13-2. 세트 마지막(5번째) 게임에서 올인 실패 → 상환 불가 → 결과 확인 시 파산.
   * v9는 이 경우에도 setcleared로 넘어갔다. */
  var g2 = E.createGame({ difficulty: 'easy', seed: lose.seed, samples: 1000 });
  g2.gameIndex = 5;
  E.allIn(g2, lose.index);
  E.advance(g2); E.advance(g2); E.advance(g2);
  eq(g2.stage, 4, '5게임 리버');
  eq(g2.chips, 0, '5게임 올인 실패로 칩 0');
  var s2r = E.snapshot(g2);
  ok(E.render.bar(s2r).indexOf('세트 정산 확인 →') >= 0, '5게임 버튼은 세트 정산 확인 →');
  eq(E.nextGame(g2), 'bankrupt', '5게임 결과 확인 시 상환 부족이면 바로 파산');
  eq(g2.status, 'bankrupt', 'status = bankrupt (setcleared 아님)');
  eq(g2.bankruptReason, 'repay', '파산 사유 = repay (상환 실패)');
  var s2 = E.snapshot(g2);
  var bar2 = E.render.bar(s2);
  ok(bar2.indexOf('파산') >= 0 && bar2.indexOf('다시 시작') >= 0, '파산 바 + 다시 시작');
  ok(bar2.indexOf('data-act="next"') < 0 && bar2.indexOf('data-act="repay"') < 0, '계속·상환 버튼 없음');
  var bk2 = E.render.bankrupt(s2);
  ok(bk2.indexOf('파산') >= 0, '파산 모달');
  ok(bk2.indexOf(E.repaymentForSet(1, g2.difficulty) + '칩 부족') >= 0, '부족 금액 ' + E.repaymentForSet(1, g2.difficulty) + '칩');
  ok(bk2.indexOf('마지막 5게임') >= 0, '마지막 5게임 요약');
  ok(bk2.indexOf('data-act="restart"') >= 0, '다시 시작 버튼');
  eq(E.nextGame(g2), null, '파산 뒤 nextGame 불가');
  eq(E.repaySet(g2), null, '파산 뒤 repaySet 불가 (setcleared가 아니라서)');
  eq(g2.status, 'bankrupt', '파산 상태 유지');
  eq(g2.setIndex, 1, '다음 세트로 넘어가지 않는다');

  /* 13-3. 세트 마지막 게임에서 칩이 남아 있어도 상환액보다 적으면 파산 */
  var g3 = E.createGame({ difficulty: 'easy', seed: 'last-short-v10', samples: 1000 });
  g3.gameIndex = 5;
  E.advance(g3); E.advance(g3); E.advance(g3);
  eq(g3.stage, 4, '5게임 리버 (베팅 없음)');
  g3.chips = E.repaymentForSet(1, g3.difficulty) - 50;
  eq(E.nextGame(g3), 'bankrupt', '상환액 - 50칩 < 상환액 → 파산');
  eq(g3.bankruptReason, 'repay', '사유 repay');
  var bk3 = E.render.bankrupt(E.snapshot(g3));
  ok(bk3.indexOf('50칩 부족') >= 0, '50칩 부족 표시');
  eq(E.repaySet(g3), null, '파산 뒤 상환 불가');

  /* 13-4. 칩 0이어도 올인한 핸드가 리버에서 이기면 회수로 회복 → 정상적으로 다음 게임 */
  var win = findSeed(function (w) { return w.length ? w[0] : null; }, 'easy');
  ok(!!win, '이길 핸드가 있는 시드 준비');
  var g4 = E.createGame({ difficulty: 'easy', seed: win.seed, samples: 1000 });
  eq(E.allIn(g4, win.index), E.START_CHIPS, '우승 핸드에 올인');
  eq(g4.chips, 0, '올인 직후 0칩');
  E.advance(g4); E.advance(g4); E.advance(g4);
  ok(g4.chips > 0, '리버 우승으로 회수 → 칩 회복');
  eq(g4.status, 'playing', '리버 직후 playing');
  eq(E.nextGame(g4), 'next', '회복했으면 다음 게임으로 정상 진행 (오탐 파산 없음)');
  eq(g4.status, 'playing', '다음 게임 playing');
  eq(g4.gameIndex, 2, '게임 2/5');
  eq(g4.stage, 1, '새 게임 1차부터');
  eq(g4.bankruptReason, null, '파산 사유 초기화');
})();

/* -------------------------------------------- 14. v11 올인 쇼다운 */
group('14. v11 올인 쇼다운 (리버까지 자동 공개 · 회복/파산 유지)');
(function () {
  function findSeed(pick, difficulty) {
    for (var n = 0; n < 400; n++) {
      var seed = 'showdown-v11-' + n;
      var g = E.createGame({ difficulty: difficulty, seed: seed, samples: 800 });
      var board = g.community.slice(0, 5);
      var scores = g.hands.map(function (h) {
        return E.evaluate([h.cards[0], h.cards[1]].concat(board));
      });
      var best = Math.max.apply(null, scores);
      var winners = [], losers = [];
      for (var i = 0; i < scores.length; i++) {
        if (scores[i] === best) winners.push(i); else losers.push(i);
      }
      var idx = pick(winners, losers);
      if (idx != null) return { seed: seed, index: idx };
    }
    return null;
  }
  var lose = findSeed(function (w, l) { return l.length ? l[0] : null; }, 'easy');
  var win = findSeed(function (w, l) { return (w.length === 1 && l.length) ? w[0] : null; }, 'easy');
  ok(!!lose, 'v11 질 핸드 시드 준비');
  ok(!!win, 'v11 단독 우승 핸드 시드 준비');

  /* 14-0. 템포(v13): 1차 올인은 플랍·턴 두 간격을 거쳐 2.3~2.8초 안에 리버까지 간다.
   * 2차(플랍) 올인은 턴→리버 한 간격이라 1.2~1.5초 안팎. */
  ok(E.SHOWDOWN_STEP_MS * 2 >= 2300 && E.SHOWDOWN_STEP_MS * 2 <= 2800,
    '1차 올인 쇼다운 총 시간이 2.3~2.8초 (' + (E.SHOWDOWN_STEP_MS * 2 / 1000).toFixed(2) + '초)');
  ok(E.SHOWDOWN_STEP_MS >= 1200 && E.SHOWDOWN_STEP_MS <= 1500,
    '2차 올인(턴→리버) 간격이 1.2~1.5초 (' + (E.SHOWDOWN_STEP_MS / 1000).toFixed(2) + '초)');

  /* 14-1. 베팅 여력이 있으면 자동 쇼다운이 아니다 */
  var gn = E.createGame({ difficulty: 'easy', seed: 'v11-normal', samples: 800 });
  eq(E.showdownSteps(gn), null, '칩이 남아 있는 1차에는 자동 쇼다운 없음');
  var barN = E.render.bar(E.snapshot(gn));
  ok(barN.indexOf('플랍 3장 공개 →') >= 0, '일반 진행 버튼은 기존 그대로');
  ok(barN.indexOf('쇼다운') < 0, '일반 진행에는 쇼다운 문구 없음');

  /* 14-2. 1차 올인(질 핸드) → 플랍·턴·리버 자동 → 리버 결과 먼저 → 결과 확인 시 파산 */
  var g = E.createGame({ difficulty: 'easy', seed: lose.seed, samples: 800 });
  eq(E.allIn(g, lose.index), E.START_CHIPS, '1차 질 핸드 올인');
  eq(g.chips, 0, '1차 올인 직후 칩 0');
  eq(E.showdownSteps(g), ['flop', 'turn', 'river'], '1차 올인 자동 공개 순서 = 플랍·턴·리버');
  var s0 = E.snapshot(g);
  var bar0 = E.render.bar(s0);
  ok(bar0.indexOf('쇼다운 · 리버까지 공개 →') >= 0, '1차 올인 버튼 문구 = 쇼다운 · 리버까지 공개 →');
  ok(bar0.indexOf('보유 칩 없음') >= 0 && bar0.indexOf('쇼다운으로 리버까지 자동 공개') >= 0, '1차 올인 안내 문구');
  ok(/data-act="advance"[^>]*>/.test(bar0) && !/data-act="advance"[^>]*disabled/.test(bar0), '쇼다운 시작 전에는 진행 버튼 활성');
  ok(E.render.play(s0).indexOf('showdown-banner') < 0, '쇼다운 시작 전에는 배너 없음');

  /* 진행 중(플랍 공개 후) UI 잠금 상태 */
  var barRun = E.render.bar(s0, { showdown: { phase: 'flop' } });
  ok(/data-act="advance" disabled/.test(barRun), '쇼다운 진행 중 진행 버튼 비활성화');
  ok(barRun.indexOf('쇼다운 공개 중') >= 0, '쇼다운 진행 중 버튼 문구');
  ok(barRun.indexOf('쇼다운 진행 중') >= 0 && barRun.indexOf('플랍 공개') >= 0, '쇼다운 진행 중 바 상태');
  var playRun = E.render.play(s0, { showdown: { phase: 'flop' } });
  ok(playRun.indexOf('class="showdown-banner"') >= 0, '쇼다운 배너');
  ok(playRun.indexOf('쇼다운 진행 중') >= 0 && playRun.indexOf('플랍 공개 · 턴 · 리버 자동 공개') >= 0, '쇼다운 배너 문구 (플랍)');
  ok(/class="hands[^"]*locked/.test(playRun), '진행 중 핸드 영역 잠금');
  eq((playRun.match(/data-pct|data-bet/g) || []).length, 0, 'v17: 핸드 카드 안에는 베팅 버튼이 없다');
  ok(barRun.indexOf('bet-row') < 0 && barRun.indexOf('data-pct') < 0, 'v17: 쇼다운 진행 중에는 공통 베팅 줄 숨김');
  var playTurn = E.render.play(s0, { showdown: { phase: 'turn' } });
  ok(playTurn.indexOf('턴 공개 · 리버 자동 공개') >= 0, '쇼다운 배너 문구 (턴)');
  ok(E.render.bar(s0, { showdown: { phase: 'turn' } }).indexOf('턴 공개 · 리버 자동 공개') >= 0, '턴 진행 바 문구');

  /* 엔진을 한 단계씩 굴리면 (UI가 타이머로 하는 일) 플랍 → 턴 → 리버로 쭉 진행된다 */
  eq(E.advance(g), 'flop', '1차 올인 → 플랍 공개');
  eq(g.stage, 2, '플랍 단계');
  var sFlop = E.snapshot(g);
  eq(E.showdownSteps(g), ['turn', 'river'], '2차에서도 칩 0이면 남은 자동 공개 = 턴·리버');
  ok(E.render.bar(sFlop).indexOf('쇼다운 · 리버까지 공개 →') >= 0, '플랍에서도 버튼은 쇼다운 · 리버까지 공개 →');
  eq(E.advance(g), 'turn', '1차 올인 → 턴 공개');
  eq(g.stage, 3, '턴 단계');
  var sTurn = E.snapshot(g);
  eq(E.showdownSteps(g), ['river'], '3차에서는 남은 단계 = 리버 하나');
  var barTurn = E.render.bar(sTurn);
  ok(barTurn.indexOf('쇼다운 · 리버 정산 →') >= 0, '턴에서 올인 상태 버튼 = 쇼다운 · 리버 정산 →');
  ok(barTurn.indexOf('리버 정산 확인으로 진행') >= 0, '턴 올인 안내 문구');
  eq(E.advance(g), 'river', '1차 올인 → 리버 정산');
  eq(g.stage, 4, '리버 결과 화면');
  eq(g.chips, 0, '질 핸드 올인 → 회수 0 · 칩 0');
  eq(g.status, 'playing', '리버 직후에는 결과 확인을 기다린다');
  ok(E.render.play(E.snapshot(g)).indexOf('class="result"') >= 0, '리버 결과 패널');
  ok(E.render.bar(E.snapshot(g)).indexOf('결과 확인 →') >= 0, '결과 확인 버튼');
  eq(E.nextGame(g), 'bankrupt', '결과 확인에서 파산 확정');
  eq(g.bankruptReason, 'broke', '파산 사유 broke');
  eq(g.gameIndex, 1, '다음 게임을 딜하지 않는다');

  /* 14-3. 1차 올인(우승 핸드) → 리버에서 회수 → 결과 확인 후 다음 게임 계속 */
  var gw = E.createGame({ difficulty: 'easy', seed: win.seed, samples: 800 });
  eq(E.allIn(gw, win.index), E.START_CHIPS, '1차 우승 핸드 올인');
  eq(gw.chips, 0, '올인 직후 0칩');
  eq(E.showdownSteps(gw), ['flop', 'turn', 'river'], '우승 핸드도 같은 자동 순서');
  E.advance(gw); E.advance(gw); E.advance(gw);
  ok(gw.chips > 0, '리버 우승 회수로 칩 회복 (' + gw.chips + ')');
  eq(gw.status, 'playing', '리버 직후 playing');
  ok(E.render.bar(E.snapshot(gw)).indexOf('결과 확인 →') >= 0, '회복 후 결과 확인 버튼');
  eq(E.nextGame(gw), 'next', '회복했으면 다음 게임으로 계속');
  eq(gw.gameIndex, 2, '게임 2/5');
  eq(gw.stage, 1, '새 게임 1차부터');
  ok(gw.chips > 0, '다음 게임에도 회복 칩 유지');

  /* 14-4. 2차(플랍) 올인 → 턴·리버 자동 → 질 핸드라 파산 */
  var g2 = E.createGame({ difficulty: 'easy', seed: lose.seed, samples: 800 });
  eq(E.placeBet(g2, lose.index, 50), 50, '1차에 질 핸드에 50 베팅');
  eq(E.advance(g2), 'flop', '플랍 공개');
  eq(g2.stage, 2, '2차 · 플랍 단계');
  ok(g2.chips > 0, '플랍 진입 시 칩 남아 있음');
  eq(E.allIn(g2, lose.index), 950, '2차에 남은 칩 전부 올인');
  eq(g2.chips, 0, '2차 올인 후 칩 0');
  eq(E.showdownSteps(g2), ['turn', 'river'], '2차 올인 자동 공개 순서 = 턴·리버');
  var bar2 = E.render.bar(E.snapshot(g2));
  ok(bar2.indexOf('쇼다운 · 리버까지 공개 →') >= 0, '2차 올인 버튼 문구 = 쇼다운 · 리버까지 공개 →');
  ok(bar2.indexOf('data-act="advance"') >= 0, '2차 올인 진행 버튼');
  eq(E.advance(g2), 'turn', '2차 올인 → 턴 공개');
  eq(E.showdownSteps(g2), ['river'], '턴에서는 리버만 남음');
  eq(E.advance(g2), 'river', '2차 올인 → 리버 정산');
  eq(g2.stage, 4, '리버 결과 화면');
  eq(g2.chips, 0, '2차 질 핸드 올인 → 칩 0');
  eq(E.nextGame(g2), 'bankrupt', '2차 올인 패배 → 결과 확인 시 파산');
  eq(g2.bankruptReason, 'broke', '2차 올인 패배 파산 사유 broke');
  eq(g2.gameIndex, 1, '게임 번호 그대로');

  /* 14-5. 2차 올인(우승 핸드) → 리버 회수 → 다음 게임 계속 */
  var g2w = E.createGame({ difficulty: 'easy', seed: win.seed, samples: 800 });
  E.placeBet(g2w, win.index, 50);
  E.advance(g2w);
  eq(E.allIn(g2w, win.index), 950, '2차에 남은 950칩 올인');
  eq(g2w.chips, 0, '2차 올인 후 0칩');
  eq(E.showdownSteps(g2w), ['turn', 'river'], '2차 우승 핸드도 턴·리버 자동');
  E.advance(g2w); E.advance(g2w);
  ok(g2w.chips > 0, '2차 올인 우승 회수로 칩 회복 (' + g2w.chips + ')');
  eq(E.nextGame(g2w), 'next', '2차 올인 회복 → 다음 게임');
  eq(g2w.gameIndex, 2, '게임 2/5');

  /* 14-6. 3차(턴) 올인 → 다음이 바로 리버라 한 번에 리버 정산
   * (v17: 턴에서 승부가 확정된 시드는 3차 베팅이 막히므로 비확정 시드를 고른다.
   *  v22 옵션 A: 3차 추가 베팅은 1차에 베팅한 핸드만 가능하므로 1차에 진입해 둔다) */
  var g3 = null, bi = -1;
  for (var n3 = 0; n3 < 400 && !g3; n3++) {
    var cand3 = E.createGame({ difficulty: 'easy', seed: 'v11-turn-allin-' + n3, samples: 800 });
    var entry3 = 0;
    E.placeBet(cand3, entry3, 10);          /* v22: 1차 진입 */
    E.advance(cand3);
    if (cand3.decidedEarly) continue;
    if (!(cand3.hands[entry3].odds[1] > 1)) continue;
    E.advance(cand3);
    if (cand3.decidedEarly) continue;
    if (cand3.hands[entry3].odds[2] > 1) { g3 = cand3; bi = entry3; break; }
  }
  ok(!!g3, '3차 비확정 턴 시드 준비 (1차 진입 핸드 생존)');
  eq(g3.stage, 3, '3차 · 턴 단계');
  ok(bi >= 0, '턴 단계에 베팅 가능한 핸드 존재');
  eq(E.allIn(g3, bi), 990, '턴에서 올인 (1차 진입 10칩 후 남은 990칩)');
  eq(g3.chips, 0, '턴 올인 후 0칩');
  eq(E.showdownSteps(g3), ['river'], '3차 올인은 리버 하나만 남는다');
  var bar3 = E.render.bar(E.snapshot(g3));
  ok(bar3.indexOf('쇼다운 · 리버 정산 →') >= 0, '3차 올인 버튼 문구 = 쇼다운 · 리버 정산 →');
  ok(bar3.indexOf('리버 정산 확인으로 진행') >= 0, '3차 올인 안내 문구');
  eq(E.advance(g3), 'river', '3차 올인 → 바로 리버 정산');
  eq(g3.stage, 4, '리버 결과 화면');
})();

/* -------------------------------------------- 15. v15 비율 베팅 · 쇼다운 연출 */
group('16. v15 비율 베팅 — 각 단계 베팅 전 칩(stageStartChips) 기준 + 쇼다운 연출');
(function () {
  /* 16-1. 비율 금액 계산 — 단계 베팅 전 칩 × 비율을 올림, 남은 칩 한도 */
  eq(E.BET_RATIOS, [1, 10, 50], '비율 버튼 비율 = 1% · 10% · 50%');
  eq(E.ratioBetAmount(1000, 1000, 1), 10, '기준 1000칩 +1% = 10칩');
  eq(E.ratioBetAmount(1000, 1000, 10), 100, '기준 1000칩 +10% = 100칩');
  eq(E.ratioBetAmount(1000, 1000, 50), 500, '기준 1000칩 +50% = 500칩');
  eq(E.ratioBetAmount(1000, 900, 10), 100, '남은 칩이 900칩이어도 기준 1000칩 → +10%는 그대로 100칩');
  eq(E.ratioBetAmount(1000, 30, 10), 30, '남은 칩이 단위 금액보다 적으면 남은 칩만큼');
  eq(E.ratioBetAmount(104, 104, 10), 11, '기준 104칩 +10% = ceil(10.4) = 11칩');
  eq(E.ratioBetAmount(104, 5, 10), 5, '기준 104칩 +10% 마지막 남은 5칩은 5칩');
  eq(E.ratioBetAmount(104, 104, 1), 2, '기준 104칩 +1% = ceil(1.04) = 2칩');
  eq(E.ratioBetAmount(600, 600, 10), 60, '2차 플랍 기준 600칩 +10% = 60칩');
  eq(E.ratioBetAmount(600, 600, 1), 6, '기준 600칩 +1% = 6칩');
  eq(E.ratioBetAmount(1, 1, 1), 1, '1칩 +1%도 최소 1칩');
  eq(E.ratioBetAmount(50, 1, 10), 1, '남은 1칩이면 1칩만');
  eq(E.ratioBetAmount(1000, 0, 10), 0, '남은 칩 0이면 0');
  eq(E.ratioBetAmount(1000, -5, 50), 0, '음수 칩이면 0');
  eq(E.ratioBetAmount(0, 100, 10), 0, '기준 칩 0이면 0');
  eq(E.ratioBetAmount(1000, 300, 100), 300, '100%면 남은 칩 전액');

  /* 비율 베팅 테스트용 시드 — 1·2·3차 모두 베팅 가능한 핸드가 있는 게임을 찾는다 */
  function findBettableGame(seedBase) {
    for (var n = 0; n < 300; n++) {
      var seed = seedBase + '-' + n;
      var probe = E.createGame({ difficulty: 'easy', seed: seed, samples: 500 });
      if (!probe.hands.some(function (h) { return h.odds[0] > 1; })) continue;
      var p2 = E.createGame({ difficulty: 'easy', seed: seed, samples: 500 });
      E.advance(p2);
      if (!p2.hands.some(function (h) { return h.odds[1] > 1; })) continue;
      E.advance(p2);
      if (!p2.hands.some(function (h) { return h.odds[2] > 1; })) continue;
      return seed;
    }
    return null;
  }
  function bettableIndex(g) {
    for (var i = 0; i < g.hands.length; i++) if (g.hands[i].odds[g.stage - 1] > 1) return i;
    return -1;
  }
  var seedOk = findBettableGame('v15-ratio');
  ok(!!seedOk, 'v15 비율 테스트 시드 준비');

  /* 16-2. 1000칩 +10%를 10번 누르면 100칩씩 → 정확히 전액 투자(보유 0칩) */
  var g = E.createGame({ difficulty: 'easy', seed: seedOk, samples: 500 });
  eq(g.stageStartChips, 1000, '게임 시작 stageStartChips = 1000');
  var bi = bettableIndex(g);
  var paid10 = [];
  for (var k10 = 0; k10 < 10; k10++) paid10.push(E.placeRatioBet(g, bi, 10));
  eq(paid10, [100, 100, 100, 100, 100, 100, 100, 100, 100, 100], '1000칩 +10% → 매번 100칩씩');
  eq(g.chips, 0, '1000칩에서 +10% 10번 → 보유 칩 정확히 0');
  eq(g.hands[bi].bets[0], 1000, '1차 총 베팅 1,000칩');
  eq(E.totalStake(g), 1000, '총 베팅 1,000칩');
  eq(g.stageStartChips, 1000, '단계 시작 칩 기준은 그대로 1,000');
  eq(E.placeRatioBet(g, bi, 10), 0, '0칩에서는 비율 베팅 불가');

  /* +50%는 2번이면 전액 */
  var g50 = E.createGame({ difficulty: 'easy', seed: seedOk, samples: 500 });
  var bi50 = bettableIndex(g50);
  eq(E.placeRatioBet(g50, bi50, 50), 500, '1000칩 +50% 첫 번째 → 500칩');
  eq(g50.chips, 500, '500칩 남음');
  eq(E.placeRatioBet(g50, bi50, 50), 500, '1000칩 기준 +50% 두 번째도 500칩');
  eq(g50.chips, 0, '1000칩 +50% 2번 → 0칩');
  eq(g50.hands[bi50].bets[0], 1000, '+50% 2번 총 베팅 1,000칩');

  /* +1%는 10칩씩 100번이면 전액 */
  var g1 = E.createGame({ difficulty: 'easy', seed: seedOk, samples: 500 });
  var bi1 = bettableIndex(g1);
  var ones = 0, allTen = true;
  for (var k1 = 0; k1 < 100; k1++) {
    var amt1 = E.placeRatioBet(g1, bi1, 1);
    if (amt1 !== 10) allTen = false;
    if (amt1 > 0) ones += amt1;
  }
  ok(allTen, '1000칩 +1% → 100번 모두 10칩씩');
  eq(ones, 1000, '1000칩 +1% 100번 총 베팅 1,000칩');
  eq(g1.chips, 0, '1000칩 +1% 100번 → 0칩');

  /* 딱 떨어지지 않는 104칩도 ceil(10.4)=11칩씩 → 10번 이내 전액 (9×11 + 5 = 104) */
  var g104 = E.createGame({ difficulty: 'easy', seed: seedOk, samples: 500 });
  var bi104 = bettableIndex(g104);
  g104.chips = 104; g104.stageStartChips = 104;
  var paid104 = [];
  for (var k104 = 0; k104 < 10; k104++) paid104.push(E.placeRatioBet(g104, bi104, 10));
  eq(paid104, [11, 11, 11, 11, 11, 11, 11, 11, 11, 5], '104칩 +10% → 9번 11칩 + 마지막 5칩');
  eq(g104.chips, 0, '104칩도 10번 이내 전액 투자(0칩)');
  eq(g104.hands[bi104].bets[0], 104, '104칩 총 베팅 104칩');

  /* 104칩 +1% → 2칩씩, 52번이면 전액 */
  var g104b = E.createGame({ difficulty: 'easy', seed: seedOk, samples: 500 });
  var bi104b = bettableIndex(g104b);
  g104b.chips = 104; g104b.stageStartChips = 104;
  eq(E.placeRatioBet(g104b, bi104b, 1), 2, '104칩 +1% = 2칩');
  var steps104 = 1;
  while (g104b.chips > 0 && steps104 < 200) { E.placeRatioBet(g104b, bi104b, 1); steps104++; }
  eq(g104b.chips, 0, '104칩 +1% 반복 → 0칩');
  ok(steps104 <= 52, '104칩 +1%는 52번 이내 전액 (' + steps104 + '번)');

  /* 16-3. 단계가 넘어가면 그 단계 베팅 전 칩이 새 기준 — 2차 플랍 600칩이면 +10% = 60칩씩 */
  var gf = E.createGame({ difficulty: 'easy', seed: seedOk, samples: 500 });
  var b1 = bettableIndex(gf);
  eq(E.placeBet(gf, b1, 400), 400, '1차에 400칩 베팅');
  eq(gf.chips, 600, '1차 베팅 후 600칩');
  eq(gf.stageStartChips, 1000, '1차 stageStartChips는 1000 그대로');
  eq(E.advance(gf), 'flop', '2차 플랍 진입');
  eq(gf.stage, 2, '단계 2');
  eq(gf.stageStartChips, 600, '2차 진입 시 stageStartChips = 600');
  var b2 = bettableIndex(gf);
  ok(b2 >= 0, '2차 베팅 가능 핸드 존재');
  eq(E.placeRatioBet(gf, b2, 10), 60, '2차 600칩 기준 +10% = 60칩');
  eq(gf.chips, 540, '2차 첫 +10% 후 540칩');
  eq(E.placeRatioBet(gf, b2, 10), 60, '2차 두 번째 +10%도 60칩 (남은 칩이 줄어도 기준 고정)');
  eq(gf.chips, 480, '2차 두 번째 후 480칩');
  eq(E.placeRatioBet(gf, b2, 1), 6, '2차 +1% = 6칩 (600 기준)');
  eq(gf.chips, 474, '2차 +1% 후 474칩');
  eq(E.advance(gf), 'turn', '3차 턴 진입');
  eq(gf.stageStartChips, 474, '3차 진입 시 stageStartChips = 474');
  var b3 = bettableIndex(gf);
  ok(b3 >= 0, '3차 베팅 가능 핸드 존재');
  eq(E.placeRatioBet(gf, b3, 10), 48, '3차 474칩 기준 +10% = ceil(47.4) = 48칩');
  eq(gf.chips, 426, '3차 +10% 후 426칩');

  /* 2차 플랍 600칩에서 +10% 10번 → 60칩씩 정확히 전액 */
  var gfr = E.createGame({ difficulty: 'easy', seed: seedOk, samples: 500 });
  var bf1 = bettableIndex(gfr);
  E.placeBet(gfr, bf1, 400);
  E.advance(gfr);
  eq(gfr.stageStartChips, 600, '2차 600칩 기준 준비');
  var bfr = bettableIndex(gfr);
  var paidFlop = [];
  for (var kf = 0; kf < 10; kf++) paidFlop.push(E.placeRatioBet(gfr, bfr, 10));
  eq(paidFlop, [60, 60, 60, 60, 60, 60, 60, 60, 60, 60], '2차 600칩 +10% → 매번 60칩');
  eq(gfr.chips, 0, '2차 600칩 +10% 10번 → 0칩');

  /* 새 게임(nextGame→deal)을 딜하면 그 시점 보유 칩이 1차 기준이 된다 */
  var gn = E.createGame({ difficulty: 'easy', seed: seedOk, samples: 500 });
  gn.chips = 777;
  E.deal(gn);
  eq(gn.stageStartChips, 777, '새 게임 딜 시 stageStartChips = 그 시점 보유 칩');

  /* 스냅샷에 stageStartChips 포함 */
  var gs2 = E.createGame({ difficulty: 'easy', seed: seedOk, samples: 500 });
  eq(E.snapshot(gs2).stageStartChips, 1000, '스냅샷에 stageStartChips 노출');

  /* 16-4. v17 하단 공통 베팅 바 — 선택된 핸드에 +1% · +10% · +50% · 올인 · 초기화.
   * 핸드 카드 안에는 베팅 버튼이 없다(카드는 선택·표시만). */
  var gb = E.createGame({ difficulty: 'easy', seed: 'v13-buttons', samples: 800 });
  var sb = E.snapshot(gb);
  var hh = E.render.hands(sb);
  var bb = E.render.bar(sb);
  ok(hh.indexOf('data-pct') < 0 && hh.indexOf('data-bet') < 0, '핸드 카드 안에 베팅 버튼 없음');
  ok(bb.indexOf('bet-row') >= 0, '하단 공통 베팅 줄(.bet-row)');
  ok(bb.indexOf('>+1%</button>') >= 0, '+1% 버튼');
  ok(bb.indexOf('>+10%</button>') >= 0, '+10% 버튼');
  ok(bb.indexOf('>+50%</button>') >= 0, '+50% 버튼');
  ok(bb.indexOf('>올인</button>') >= 0, '올인 버튼');
  ok(bb.indexOf('>초기화</button>') >= 0 && bb.indexOf('data-act="clear"') >= 0, '초기화 버튼');
  ok(bb.indexOf('H1') >= 0 && bb.indexOf('선택됨') >= 0, '선택된 대상 표시(H1 선택됨)');
  ok(bb.indexOf('>+10</button>') < 0 && bb.indexOf('>+50</button>') < 0 && bb.indexOf('>+100</button>') < 0, '옛 칩 단위 버튼 없음');
  eq((bb.match(/data-pct="/g) || []).length, 3, '공통 바에 비율 버튼 3개(+1 · +10 · +50)');
  eq((bb.match(/data-bet="-1"/g) || []).length, 1, '공통 바에 올인 버튼 1개');
  ok(/data-pct="1"[^>]*>/.test(bb) && !/data-pct="1"[^>]*disabled/.test(bb), '칩이 있으면 비율 버튼 활성');
  ok(/data-act="clear"[^>]*disabled/.test(bb), '이번 단계 베팅이 없으면 초기화 비활성');

  /* 보유 칩 0이면: 이번 단계 베팅이 없을 때는 공통 베팅 줄을 숨기고,
   * 올인으로 이번 단계 베팅이 있으면 비율·올인 버튼만 비활성(초기화로 되돌림 가능) */
  gb.chips = 0;
  var bz = E.render.bar(E.snapshot(gb));
  ok(bz.indexOf('bet-row') < 0 && bz.indexOf('data-pct') < 0, '보유 0칩 · 이번 단계 베팅 없음 → 공통 베팅 줄 숨김');
  var gall = E.createGame({ difficulty: 'easy', seed: 'v13-buttons', samples: 800 });
  eq(E.allIn(gall, 0), E.START_CHIPS, '올인으로 보유 0칩');
  var bz2 = E.render.bar(E.snapshot(gall));
  eq((bz2.match(/<button type="button" class="btn bet-btn[^"]*"[^>]* disabled>/g) || []).length, 4,
    '보유 0칩이면 비율·올인 버튼 4개 모두 비활성화');
  ok(/data-pct="1" disabled>\+1%<\/button>/.test(bz2), '+1% 버튼에 disabled');
  ok(/data-act="clear"[^>]*>초기화/.test(bz2) && !/data-act="clear"[^>]*disabled/.test(bz2), '올인 직후에는 초기화 버튼 활성');
  eq(E.clearStageBets(gall), E.START_CHIPS, '올인 뒤 초기화로 전액 되돌림');
  eq(gall.chips, E.START_CHIPS, '초기화 후 칩 복구');

  /* 15-4. 쇼다운 연출: 보드 스포트라이트 + 플랍 3장 순차 3D 플립 */
  function findLoseSeed() {
    for (var n = 0; n < 400; n++) {
      var seed = 'showdown-v13-' + n;
      var gg = E.createGame({ difficulty: 'easy', seed: seed, samples: 800 });
      var board = gg.community.slice(0, 5);
      var scores = gg.hands.map(function (h) { return E.evaluate([h.cards[0], h.cards[1]].concat(board)); });
      var best = Math.max.apply(null, scores);
      for (var i = 0; i < scores.length; i++) if (scores[i] < best) return { seed: seed, lose: i, win: scores.indexOf(best) };
    }
    return null;
  }
  var fs = findLoseSeed();
  ok(!!fs, 'v13 쇼다운 시드 준비');
  var gs = E.createGame({ difficulty: 'easy', seed: fs.seed, samples: 800 });
  eq(E.allIn(gs, fs.lose), E.START_CHIPS, '1차 질 핸드 올인');
  var sPre = E.snapshot(gs);
  ok(E.render.play(sPre).indexOf('showdown-active') < 0, '쇼다운 전에는 스포트라이트 없음');
  eq(E.advance(gs), 'flop', '플랍 공개');
  var sFl = E.snapshot(gs);
  var flPlay = E.render.play(sFl, { showdown: { phase: 'flop' }, revealFrom: 0 });
  ok(flPlay.indexOf('class="board showdown-active"') >= 0, '쇼다운 보드 골드 스포트라이트(.board.showdown-active)');
  eq((flPlay.match(/class="slot on reveal sd sd-flop"/g) || []).length, 3, '플랍 3장 3D 플립(sd-flop)');
  ok(flPlay.indexOf('--d:0ms') >= 0 && flPlay.indexOf('--d:120ms') >= 0 && flPlay.indexOf('--d:240ms') >= 0, '플랍 120ms 순차 스태거');
  eq((flPlay.match(/class="flip3d"/g) || []).length, 3, '플랍 카드마다 flip3d 래퍼');
  ok(flPlay.indexOf('flip-back') >= 0 && flPlay.indexOf('flip-front') >= 0, '앞면/뒷면 3D 플립 구조');
  ok(flPlay.indexOf('class="showdown-banner"') >= 0, '쇼다운 배너');
  eq((flPlay.match(/class="hand[^"]*tension/g) || []).length, 1, '베팅한 핸드 1개에 tension 글로우');
  ok(flPlay.indexOf('staked') >= 0 && flPlay.indexOf('tension') >= 0, '베팅 핸드 = staked tension');

  /* 턴: 4번째 카드 sd-turn + 골드 스파크 */
  eq(E.advance(gs), 'turn', '턴 공개');
  var sTn = E.snapshot(gs);
  var tnPlay = E.render.play(sTn, { showdown: { phase: 'turn' }, revealFrom: 3 });
  eq((tnPlay.match(/class="slot on reveal sd sd-turn"/g) || []).length, 1, '턴 카드 sd-turn 플립');
  ok(tnPlay.indexOf('class="spark"') >= 0, '턴 카드 골드 스파크');
  ok(tnPlay.indexOf('class="board showdown-active"') >= 0, '턴에서도 스포트라이트 유지');
  eq((tnPlay.match(/class="hand[^"]*tension/g) || []).length, 1, '턴에서도 베팅 핸드 긴장감 유지');

  /* 리버: 5번째 카드 sd-river + 승자 확정 플래시, 배너는 사라짐 */
  eq(E.advance(gs), 'river', '리버 정산');
  var sRv = E.snapshot(gs);
  var rvPlay = E.render.play(sRv, { revealFrom: 4, riverFx: true });
  ok(rvPlay.indexOf('showdown-banner') < 0, '리버 정산 프레임에는 배너 없음');
  ok(/class="board showdown-active river-reveal"/.test(rvPlay), '리버 보드 = showdown-active river-reveal');
  eq((rvPlay.match(/class="slot on reveal sd sd-river"/g) || []).length, 1, '리버 카드 sd-river 플립');
  eq((rvPlay.match(/class="hand[^"]*win-flash/g) || []).length, 1, '승자 핸드 1개 확정 플래시(win-flash)');
  eq((rvPlay.match(/class="hand[^"]*lose-flash/g) || []).length, 1, '미적중 베팅 핸드 1개 lose-flash');
  ok(/class="hand won[^"]*win-flash"/.test(rvPlay), '승자 핸드 = won ... win-flash');
  ok(/class="hand lost staked lose-flash"/.test(rvPlay), '올인 패배 핸드 = lost staked lose-flash');

  /* 연출 없는 일반 렌더에는 새 클래스가 붙지 않는다 */
  var plain = E.render.play(sFl);
  ok(plain.indexOf('sd-flop') < 0 && plain.indexOf('showdown-active') < 0 && plain.indexOf('tension') < 0,
    '일반 플레이 화면에는 쇼다운 연출 클래스 없음');

  /* 15-5. v13.1: 6쌍(보통)은 3열×2줄(n-6) — 9쌍과 같은 3열 컴팩트 그리드 */
  var gn6 = E.createGame({ difficulty: 'normal', seed: 'v13-n6', samples: 800 });
  var h6 = E.render.hands(E.snapshot(gn6));
  ok(h6.indexOf('class="hands n-6') >= 0, '어려움 6쌍 = hands n-6 (3열×2줄)');
  eq((h6.match(/class="hand[ "']/g) || []).length, 6, '6쌍 핸드 6개');
  var css = require('fs').readFileSync(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'style.css'), 'utf8');
  ok(/\.hands\.n-9,\s*\.hands\.n-6\s*\{[^}]*repeat\(3,\s*minmax\(0,\s*1fr\)\)/.test(css), 'CSS: n-6도 3열 그리드');
  ok(/@media \(max-width: 559px\)[\s\S]*\.hands\.n-6 \.quick\s*\{\s*grid-template-columns: repeat\(2/.test(css), 'CSS: 모바일 n-6 버튼 2×2 배치');
})();

/* --------------------------------------- 17. v14 카드 무늬 2색/4색 설정 */
group('17. v14 카드 무늬 2색/4색 설정 (♦ 노랑 · ♣ 파랑)');
(function () {
  var fs = require('fs');
  var css = fs.readFileSync(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'style.css'), 'utf8');
  var htmlFile = fs.readFileSync(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'index.html'), 'utf8');

  /* 17-1. 카드마다 무늬 클래스 suit-s/suit-h/suit-d/suit-c */
  eq(E.cardText(C('As')).suitClass, 'suit-s', '스페이드 → suit-s');
  eq(E.cardText(C('Kh')).suitClass, 'suit-h', '하트 → suit-h');
  eq(E.cardText(C('Qd')).suitClass, 'suit-d', '다이아 → suit-d');
  eq(E.cardText(C('Jc')).suitClass, 'suit-c', '클로버 → suit-c');
  eq(E.cardText(C('As')).suitKey, 's', '스페이드 키 s');
  eq(E.cardText(C('Kh')).suitKey, 'h', '하트 키 h');
  eq(E.cardText(C('Qd')).suitKey, 'd', '다이아 키 d');
  eq(E.cardText(C('Jc')).suitKey, 'c', '클로버 키 c');
  eq(E.cardText(C('As')).red, false, '스페이드는 2색 빨강 아님');
  eq(E.cardText(C('Kh')).red, true, '하트는 2색 빨강');
  eq(E.cardText(C('Qd')).red, true, '다이아는 2색 빨강');
  eq(E.cardText(C('Jc')).red, false, '클로버는 2색 빨강 아님');
  ok(E.render.board && true, 'render 노출');

  /* 17-2. 모든 카드 렌더링(커뮤니티·핸드·리버 정산·플립)에 무늬 클래스 */
  var g = E.createGame({ difficulty: 'easy', seed: 'v14-suit', samples: 300 });
  var s0 = E.snapshot(g);
  var play0 = E.render.play(s0);
  eq((play0.match(/class="pcard[^"]*\bsuit-[shdc]\b[^"]*"/g) || []).length, 4, '1차: 핸드 2쌍 × 2장 = 4장 모두 suit 클래스');
  ok(!/class="pcard[^"]* red/.test(play0), '카드에 옛 red 클래스를 쓰지 않는다');
  /* 각 카드가 자기 무늬와 맞는 클래스를 갖는지 */
  var handsWrap = E.render.hands(s0);
  var wrongHand = 0;
  s0.hands.forEach(function (h) {
    h.cards.forEach(function (c) {
      var cls = E.cardText(c).suitClass;
      if (handsWrap.indexOf('class="pcard ' + cls + '"') < 0) wrongHand++;
    });
  });
  eq(wrongHand, 0, '핸드 카드 클래스가 실제 무늬와 일치');

  while (g.stage <= 3) { E.placeBet(g, 0, 10); E.advance(g); }
  var sr = E.snapshot(g);
  var playR = E.render.play(sr);
  var nSuit = (playR.match(/class="pcard[^"]*\bsuit-[shdc]\b[^"]*"/g) || []).length;
  eq(nSuit, 5 + sr.hands.length * 2, '리버 정산: 커뮤니티 5장 + 핸드 전부 suit 클래스');
  ok(/class="slot on"><span class="pcard suit-[shdc]"/.test(playR), '커뮤니티 카드에도 suit 클래스');
  var suitsSeen = {};
  sr.community.concat(sr.hands[0].cards, sr.hands[1].cards).forEach(function (c) { suitsSeen[E.cardText(c).suitClass] = true; });
  Object.keys(suitsSeen).forEach(function (k) {
    ok(playR.indexOf('pcard ' + k) >= 0, '렌더에 ' + k + ' 카드 포함');
  });

  /* 리버 플립(쇼다운 연출) 카드 앞면에도 무늬 클래스 */
  var g2 = E.createGame({ difficulty: 'easy', seed: 'v14-flip', samples: 300 });
  while (g2.stage <= 3) { E.placeBet(g2, 0, 10); E.advance(g2); }
  var playFlip = E.render.play(E.snapshot(g2), { revealFrom: 4, riverFx: true });
  ok(/class="pcard flip-front suit-[shdc]"/.test(playFlip), '플립 앞면(flip-front)에도 suit 클래스');
  eq((playFlip.match(/class="pcard[^"]*\bsuit-[shdc]\b[^"]*"/g) || []).length, 5 + g2.hands.length * 2, '플립 리버에서도 모든 앞면 카드에 suit 클래스');
  ok(/class="pcard back flip-back"/.test(playFlip), '플립 뒷면은 그대로 back 카드');

  /* 17-3. 2색(기본) — ♠♣ 검정 · ♥♦ 빨강 */
  ok(/\.pcard\.suit-s,\s*\.pcard\.suit-c[^{]*\{[^}]*color:\s*#16201c/i.test(css), '2색: ♠·♣ 검정(#16201c)');
  ok(/\.pcard\.suit-h,\s*\.pcard\.suit-d[^{]*\{[^}]*color:\s*#c0392b/i.test(css), '2색: ♥·♦ 빨강(#c0392b)');

  /* 17-4. 4색 모드 — ♠ 검정 · ♥ 빨강 · ♦ 노랑 · ♣ 파랑 (초록 금지) */
  function ruleColor(suit) {
    var re = new RegExp('\\[data-suit-colors="4"\\][^{}]*\\.pcard\\.suit-' + suit + '[^{]*\\{[^}]*color:\\s*(#[0-9a-fA-F]{3,6})');
    var m = css.match(re);
    return m ? m[1].toLowerCase() : null;
  }
  function rgb(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function isGreenish(hex) {
    var c = rgb(hex);
    return c[1] > c[0] + 15 && c[1] > c[2] + 15;
  }
  var c4s = ruleColor('s'), c4h = ruleColor('h'), c4d = ruleColor('d'), c4c = ruleColor('c');
  ok(!!c4s && !!c4h && !!c4d && !!c4c, '4색 모드: 네 무늬 모두 규칙 존재 (' + [c4s, c4h, c4d, c4c].join(', ') + ')');
  var rs = rgb(c4s), rh = rgb(c4h), rd = rgb(c4d), rc = rgb(c4c);
  ok(rs[0] < 70 && rs[1] < 70 && rs[2] < 70, '4색 ♠ = 검정 계열 (' + c4s + ')');
  ok(rh[0] > rh[1] + 50 && rh[0] > rh[2] + 50, '4색 ♥ = 빨강 계열 (' + c4h + ')');
  /* ♦ 는 노랑/골드: R > G > B 이고 B 가 확실히 낮다 (초록기 없음) */
  ok(rd[0] > rd[1] && rd[1] > rd[2] && rd[0] >= 140 && rd[2] <= 40, '4색 ♦ = 진한 노랑/골드 (' + c4d + ')');
  /* ♣ 는 파랑: B 가 R·G 보다 확실히 크다 */
  ok(rc[2] > rc[0] + 60 && rc[2] > rc[1] + 60, '4색 ♣ = 파랑 (' + c4c + ')');
  ok(!isGreenish(c4s) && !isGreenish(c4h) && !isGreenish(c4d) && !isGreenish(c4c), '4색 무늬 색에 초록 계열이 없다');
  /* 2색 규칙에도 초록 없음 */
  ok(!isGreenish('#16201c') && !isGreenish('#c0392b'), '2색 무늬 색에도 초록 계열이 없다');
  var suitSection = css.match(/v14: 무늬 색[\s\S]*?\[data-suit-colors="4"\][^\n]*\.suit-c[^\n]*/);
  ok(!!suitSection, 'CSS 무늬 색 섹션 존재');
  ok(!/var\(--green\)|#54d08a/i.test(suitSection ? suitSection[0] : css), '무늬 색 규칙에 초록(--green/#54d08a) 미사용');
  ok(css.indexOf('.pcard.red') < 0, '옛 .pcard.red 규칙 제거');

  /* 17-5. 2색/4색 토글 마크업과 모드 API */
  var t2 = E.render.colorToggle('2');
  var t4 = E.render.colorToggle('4');
  ok(/data-colors-set="2"[^>]*aria-pressed="true"[^>]*>2색</.test(t2), '2색 모드: 2색 버튼 활성');
  ok(/data-colors-set="4"[^>]*aria-pressed="false"[^>]*>4색</.test(t2), '2색 모드: 4색 버튼 비활성');
  ok(/data-colors-set="4"[^>]*aria-pressed="true"[^>]*>4색</.test(t4), '4색 모드: 4색 버튼 활성');
  ok(/data-colors-set="2"[^>]*aria-pressed="false"[^>]*>2색</.test(t4), '4색 모드: 2색 버튼 비활성');
  eq((t4.match(/data-colors-set=/g) || []).length, 2, '토글 버튼은 2개');

  var hud4 = E.render.hud(E.snapshot(g), null, '4');
  ok(hud4.indexOf('data-colors-set="2"') >= 0 && hud4.indexOf('data-colors-set="4"') >= 0, 'HUD 상단 바에 2색/4색 토글');
  ok(/hud-seg[^>]*aria-label="카드 무늬 색 설정"/.test(hud4), 'HUD 토글에 접근성 라벨');
  ok(/class="seg-btn on" data-colors-set="4"/.test(hud4), 'HUD 토글이 현재 모드(4색)를 표시');
  ok(E.render.hud(E.snapshot(g)).indexOf('class="seg-btn on" data-colors-set="2"') >= 0, 'HUD 기본은 2색');

  eq(E.normalizeColorMode('4'), '4', 'normalize 4');
  eq(E.normalizeColorMode('2'), '2', 'normalize 2');
  eq(E.normalizeColorMode('green'), '2', '알 수 없는 값은 2색');
  eq(E.normalizeColorMode(null), '2', 'null은 2색');
  eq(E.setColorMode('4'), '4', 'setColorMode 4');
  eq(E.getColorMode(), '4', 'getColorMode 4');
  eq(E.setColorMode('2'), '2', 'setColorMode 2 복귀');
  eq(E.getColorMode(), '2', 'getColorMode 2');
  eq(E.loadColorMode(), '2', 'Node(저장소 없음)에서는 2색');
  eq(E.COLOR_MODE_KEY, 'holdemBettor.suitColors.v1', 'localStorage 키');
  ok(E.colorModeDesc('4').indexOf('♦ 노랑') >= 0 && E.colorModeDesc('4').indexOf('♣ 파랑') >= 0, '4색 설명 = ♦ 노랑 · ♣ 파랑');
  ok(E.colorModeDesc('2').indexOf('♠♣ 검정') >= 0 && E.colorModeDesc('2').indexOf('♥♦ 빨강') >= 0, '2색 설명 = ♠♣ 검정 · ♥♦ 빨강');
  ok(E.colorModeDesc('4').indexOf('초록') < 0, '설명에 초록 없음');

  /* 17-6. 캐시 쿼리 v=19 (v19에서 올림) */
  ok(/style\.css\?v=29/.test(htmlFile), 'index.html style.css?v=29');
  ok(/script\.js\?v=29/.test(htmlFile), 'index.html script.js?v=29');
  ok(/data-suit-colors/.test(css), 'CSS에 data-suit-colors 선택자');
})();


/* ------------------------------------ 18. v16 사운드 — 효과음·BGM·소리 토글 */
(function () {
  var fs = require('fs');
  var dir = path.join(__dirname, '..', 'docs', 'holdem-bettor');
  var css = fs.readFileSync(path.join(dir, 'style.css'), 'utf8');
  var htmlFile = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');

  /* 18-1. 캐시 쿼리 v=19 + BGM 파일 */
  ok(/style\.css\?v=29/.test(htmlFile), 'index.html style.css?v=29');
  ok(/script\.js\?v=29/.test(htmlFile), 'index.html script.js?v=29');
  eq(E.BGM_SRC, 'assets/bgm.mp3', 'BGM 경로 = assets/bgm.mp3');
  eq(E.BGM_VOLUME, 0.22, 'BGM 볼륨 = 0.22');
  eq(E.SOUND_KEY, 'holdemBettor.sound.v1', '소리 설정 localStorage 키');
  eq(E.SOUND_MODES, ['on', 'off'], '소리 모드 = on/off');
  var bgmPath = path.join(dir, 'assets', 'bgm.mp3');
  ok(fs.existsSync(bgmPath), 'BGM 파일 assets/bgm.mp3 존재');
  var bgmSize = fs.existsSync(bgmPath) ? fs.statSync(bgmPath).size : 0;
  ok(bgmSize > 50000 && bgmSize < 1024 * 1024, 'BGM 파일 용량 적정 (' + bgmSize + ' bytes)');
  var head = fs.existsSync(bgmPath) ? fs.readFileSync(bgmPath).slice(0, 3) : Buffer.alloc(0);
  ok(head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33, 'BGM 파일이 MP3(ID3) 헤더');

  /* 18-2. 소리 모드 API와 localStorage 저장 */
  eq(E.normalizeSoundMode('off'), 'off', 'normalize off');
  eq(E.normalizeSoundMode('on'), 'on', 'normalize on');
  eq(E.normalizeSoundMode('mute'), 'on', '알 수 없는 값은 on');
  eq(E.normalizeSoundMode(null), 'on', 'null은 on');
  eq(E.setSoundMode('off'), 'off', 'setSoundMode off');
  eq(E.getSoundMode(), 'off', 'getSoundMode off');
  eq(E.setSoundMode('on'), 'on', 'setSoundMode on 복귀');
  eq(E.loadSoundMode(), 'on', 'Node(저장소 없음)에서는 on');
  ok(E.soundModeDesc('off').indexOf('소리 꺼짐') >= 0, '꺼짐 설명');
  ok(E.soundModeDesc('on').indexOf('소리 켜짐') >= 0, '켜짐 설명');
  ok(E.soundModeDesc('on').indexOf('배경음악') >= 0, '켜짐 설명에 배경음악 안내');

  /* 18-3. 토글 마크업 — HUD 컴팩트 아이콘 버튼 + 시작 화면 스위치 */
  var tOn = E.soundToggleHtml('on', { hud: true });
  var tOff = E.soundToggleHtml('off', { hud: true });
  ok(/data-sound-toggle="1"/.test(tOn), 'HUD 소리 토글 버튼');
  ok(/aria-pressed="true"/.test(tOn) && /aria-label="소리 끄기"/.test(tOn), 'HUD 소리 켜짐 상태');
  ok(/aria-pressed="false"/.test(tOff) && /aria-label="소리 켜기"/.test(tOff), 'HUD 소리 꺼짐 상태');
  ok(/class="tool sound-btn on"/.test(tOn) && /class="tool sound-btn off"/.test(tOff), 'HUD 소리 버튼 클래스 on/off');
  ok(/<svg class="snd-ico"/.test(tOn), '스피커 SVG 아이콘');
  ok(tOn.indexOf('snd-on') >= 0 && tOn.indexOf('snd-off') >= 0, '켜짐/꺼짐 아이콘 경로 포함');
  ok(tOn.indexOf('snd-txt') < 0, 'HUD 버튼은 글자 없이 아이콘만(한 줄 유지)');
  var sOn = E.soundToggleHtml('on');
  ok(/class="sound-switch on"/.test(sOn) && />켜짐</.test(sOn), '시작 화면 스위치: 켜짐');
  ok(/class="sound-switch off"/.test(E.soundToggleHtml('off')) && />꺼짐</.test(E.soundToggleHtml('off')), '시작 화면 스위치: 꺼짐');

  /* 18-4. HUD 상단에 소리 토글 포함(규칙·나가기와 함께 한 줄 도구 영역) */
  var g = E.createGame({ difficulty: 'easy', seed: 'v16-sound', samples: 300 });
  var hud = E.render.hud(E.snapshot(g), null, '2', 'on');
  ok(/<div class="hud-tools">[\s\S]*data-colors-set="2"[\s\S]*data-sound-toggle="1"[\s\S]*data-act="help"[\s\S]*data-act="quit"[\s\S]*<\/div>/.test(hud),
    'HUD 도구 영역: 무늬색 → 소리 → 규칙 → 나가기');
  ok(/data-sound-toggle="1" aria-pressed="true"/.test(hud), 'HUD 소리 토글 켜짐 표시');
  ok(/data-sound-toggle="1" aria-pressed="false"/.test(E.render.hud(E.snapshot(g), null, '2', 'off')), 'HUD 소리 토글 꺼짐 표시');
  ok(E.render.hud(E.snapshot(g)).indexOf('data-sound-toggle="1" aria-pressed="true"') >= 0, 'HUD 기본은 소리 켜짐');
  ok(E.render.soundToggle === E.soundToggleHtml, 'render.soundToggle 노출');

  /* 18-5. 헤드리스(AudioContext 없음)에서도 모든 사운드 호출이 오류 없이 안전 */
  try {
    var fns = ['unlock', 'setEnabled', 'bet', 'allIn', 'click', 'card', 'cards', 'showdownStart', 'settle', 'setRepaid', 'cleared', 'bankrupt', 'supported'];
    var missing = fns.filter(function (k) { return typeof E.sfx[k] !== 'function'; });
    eq(missing, [], '사운드 모듈 함수 노출');
    ok(E.sfx.supported() === false, 'Node(AudioContext 없음)에서는 supported=false');
    E.sfx.unlock();
    E.sfx.bet(1); E.sfx.bet(10); E.sfx.bet(50); E.sfx.bet(100);
    E.sfx.allIn(); E.sfx.click(); E.sfx.card(false); E.sfx.card(true); E.sfx.cards(3); E.sfx.cards(3, { tense: true });
    E.sfx.showdownStart(); E.sfx.settle(true); E.sfx.settle(false);
    E.sfx.setRepaid(); E.sfx.cleared(); E.sfx.bankrupt();
    E.sfx.setEnabled(false); E.sfx.setEnabled(true);
    ok(true, 'AudioContext 없이 모든 효과음 호출이 예외 없이 끝난다');
  } catch (err) {
    ok(false, '효과음 호출 중 예외: ' + err.message);
  }

  /* 18-6. CSS — 사운드 버튼/스위치, HUD 한 줄 유지 */
  ok(/\.sound-btn\s*\{/.test(css), 'CSS .sound-btn');
  ok(/\.sound-switch\s*\{/.test(css), 'CSS .sound-switch');
  ok(/\.sound-btn\s*\.snd-off[^{]*\{[^}]*display:\s*none/.test(css), 'CSS: 소리 켜짐일 때 꺼짐 아이콘 숨김');
  ok(/\.sound-btn\.off\s*\.snd-off[^{]*\{[^}]*display:\s*block/.test(css), 'CSS: 소리 꺼짐일 때 꺼짐 아이콘 표시');
  ok(/\.hud-tools\s*\{[^}]*flex-wrap:\s*nowrap/.test(css), 'CSS: HUD 도구 한 줄 고정');
  ok(/\.brand\s*\{[^}]*white-space:\s*nowrap/.test(css), 'CSS: 브랜드 줄바꿈 없음');
  ok(/\.sound-btn\s*\{[^}]*display:\s*inline-flex/.test(css), 'CSS: 사운드 버튼 컴팩트 인라인');
})();

/* ---------------------------------- 19. v17 승부 확정 · 4쌍 난이도 */
group('19. v17 승부 확정(1핸드 생존) 즉시 종료 · 4쌍(보통) 난이도');
(function () {
  var fs = require('fs');
  var css = fs.readFileSync(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'style.css'), 'utf8');
  var htmlFile = fs.readFileSync(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'index.html'), 'utf8');

  function handChunk(html, i) {
    var key = 'data-i="' + i + '"';
    var at = html.indexOf(key);
    if (at < 0) return '';
    var start = html.lastIndexOf('<div', at);
    var nextAt = html.indexOf('data-i="', at + key.length);
    var end = nextAt < 0 ? html.length : html.lastIndexOf('<div', nextAt);
    return html.slice(start < 0 ? at : start, end);
  }
  function findDecidedSeed(diff, wantStage, samples, base, max) {
    for (var n = 0; n < (max || 600); n++) {
      var seed = base + n;
      var g = E.createGame({ difficulty: diff, seed: seed, samples: samples });
      var bad = false;
      while (g.stage < wantStage) {
        E.advance(g);
        if (g.stage < wantStage && g.decidedEarly) { bad = true; break; }
      }
      if (bad) continue;
      if (g.stage === wantStage && g.decidedEarly) return seed;
    }
    return null;
  }

  /* 19-1. 4쌍 난이도 — 쉬움 2 · 보통 4 · 어려움 6 · 매우 어려움 9 */
  eq(E.DIFFICULTY_KEYS, ['easy', 'normal4', 'normal', 'hell'], '난이도 순서 = 2·4·6·9쌍');
  eq(E.DIFFICULTIES.easy.hands, 2, '쉬움 2쌍 유지');
  eq(E.DIFFICULTIES.normal4.hands, 4, '보통 4쌍');
  eq(E.DIFFICULTIES.normal4.label, '보통', '4쌍 라벨 = 보통');
  ok(E.DIFFICULTIES.normal4.note.indexOf('4쌍') >= 0, '4쌍 설명에 4쌍 표기');
  eq(E.DIFFICULTIES.normal.hands, 6, '어려움 6쌍 유지 (normal 키 호환)');
  eq(E.DIFFICULTIES.hell.hands, 9, '매우 어려움 9쌍 유지');

  var g4 = E.createGame({ difficulty: 'normal4', seed: 'v17-normal4', samples: 800 });
  eq(g4.hands.length, 4, '4쌍 게임의 핸드 4개');
  eq(g4.handsCount, 4, '4쌍 handsCount = 4');
  var used = {}, dup = 0;
  g4.hands.forEach(function (h) { h.cards.forEach(function (c) { if (used[c]) dup++; used[c] = true; }); });
  g4.community.forEach(function (c) { if (used[c]) dup++; used[c] = true; });
  g4.remaining.forEach(function (c) { if (used[c]) dup++; used[c] = true; });
  eq(dup, 0, '4쌍도 카드 중복 없음');
  eq(Object.keys(used).length, 52, '4쌍도 52장 배분');
  var s4 = E.snapshot(g4);
  eq(s4.difficulty, 'normal4', '스냅샷 난이도 = normal4');
  eq(s4.handsCount, 4, '스냅샷 handsCount = 4');
  var h4html = E.render.hands(s4);
  ok(h4html.indexOf('class="hands n-4"') >= 0, '4쌍 그리드 클래스 = hands n-4');
  eq((h4html.match(/class="hand[ "']/g) || []).length, 4, '4쌍 핸드 카드 4개');
  ok(/\.hands\.n-4\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/.test(css), 'CSS: 4쌍 2열×2줄 그리드');
  ok(/\.diffs\s*\{[^}]*grid-template-columns:\s*repeat\(4/.test(css), 'CSS: 데스크톱 난이도 버튼 4열');
  ok(/@media \(max-width: 559px\)\s*\{[^}]*\.diffs\s*\{[^}]*repeat\(2/.test(css), 'CSS: 모바일 난이도 버튼 2×2');
  ok(/style\.css\?v=29/.test(htmlFile) && /script\.js\?v=29/.test(htmlFile), 'index.html 캐시 쿼리 v=27');
  eq(E.createGame({ difficulty: 'bogus', seed: 'v17-bogus' }).hands.length, 6, '알 수 없는 난이도는 어려움 6쌍');
  var probs4 = E.winProbs(g4.hands.map(function (h) { return h.cards; }), [], g4.remaining.concat(g4.community),
    { rng: E.mulberry32(7), samples: 2000 });
  var sum4 = probs4.reduce(function (a, b) { return a + b; }, 0);
  ok(sum4 > 0.9 && sum4 < 1.1, '4쌍 프리플랍 승률 합 ≈ 1 (' + sum4.toFixed(3) + ')');

  /* 4쌍에서도 승부 확정이 동작한다 */
  var n4seed = findDecidedSeed('normal4', 2, 600, 'v17-n4-', 200);
  ok(!!n4seed, '4쌍 플랍 승부 확정 시드 준비');
  if (n4seed) {
    var gn4 = E.createGame({ difficulty: 'normal4', seed: n4seed, samples: 600 });
    E.advance(gn4);
    eq(gn4.decidedEarly, true, '4쌍 플랍 승부 확정');
    var wn4 = gn4.decidedWinner;
    ok(wn4 >= 0 && wn4 < 4, '4쌍 decidedWinner 범위 0~3');
    eq(gn4.hands[wn4].odds[1], null, '4쌍 승리 확정 핸드 배율 null');
    var others4 = 0, aliveOthers4 = 0;
    for (var o4 = 0; o4 < 4; o4++) {
      if (o4 === wn4) continue;
      others4++;
      if (gn4.hands[o4].odds[1] > 0) aliveOthers4++;
    }
    eq(others4, 3, '4쌍 중 다른 3핸드');
    eq(aliveOthers4, 0, '4쌍 다른 3핸드 모두 배율 0(탈락)');
    eq(E.placeRatioBet(gn4, wn4, 10), 0, '4쌍 승부 확정 핸드 추가 베팅 거부');
    var sn4 = E.snapshot(gn4);
    eq(sn4.decidedEarly, true, '4쌍 스냅샷 decidedEarly = true');
    eq(sn4.decidedWinner, wn4, '4쌍 스냅샷 decidedWinner');
    var hn4 = E.render.hands(sn4);
    var wn4Html = handChunk(hn4, wn4);
    ok(wn4Html.indexOf('승리 확정') >= 0, '4쌍 승리 확정 뱃지');
    ok(wn4Html.indexOf('×') < 0, '4쌍 승리 확정 핸드 배율 미표시');
    eq((wn4Html.match(/data-pct|data-bet/g) || []).length, 0, '4쌍 승리 확정 핸드 베팅 버튼 없음');
    eq(E.decidedSteps(gn4), ['turn', 'river'], '4쌍 승부 확정 자동 단계 = 턴·리버');
  }

  /* 19-2. 플랍(2차)에서 승부 확정 — 배율 없음 · 베팅 차단 · 턴→리버 자동 정산 */
  var fseed = findDecidedSeed('easy', 2, 800, 'v17-flop-', 800);
  ok(!!fseed, 'v17 플랍 승부 확정 시드 준비 (' + fseed + ')');
  if (fseed) {
    var probeF = E.createGame({ difficulty: 'easy', seed: fseed, samples: 800 });
    E.advance(probeF);
    var wF = probeF.decidedWinner;
    var lF = wF === 0 ? 1 : 0;
    ok(wF >= 0 && wF < 2, '플랍 확정: 살아남은 핸드 1개 (' + wF + ')');
    eq(probeF.decidedEarly, true, '플랍 확정: decidedEarly = true');
    eq(probeF.hands[wF].odds[1], null, '플랍 확정: 살아남은 핸드 배율 null');
    eq(probeF.hands[lF].odds[1], 0, '플랍 확정: 나머지 핸드 배율 0(탈락)');
    eq(E.isDecided(probeF), true, 'isDecided(g) = true');
    eq(E.decidedSteps(probeF), ['turn', 'river'], '플랍 확정 자동 공개 단계 = 턴 → 리버');
    eq(E.showdownSteps(probeF), ['turn', 'river'], '플랍 확정 시 showdownSteps도 턴·리버');

    var gf = E.createGame({ difficulty: 'easy', seed: fseed, samples: 800 });
    eq(gf.decidedEarly, false, '1차 프리플랍은 승부 확정 아님');
    var oWF1 = gf.hands[wF].odds[0], oLF1 = gf.hands[lF].odds[0];
    eq(E.placeBet(gf, wF, 100), 100, '1차: 곧 승리 확정될 핸드에 100 베팅');
    /* v19: 쉬움(2쌍)은 한 판 최대 1핸드 — 다른 핸드에 추가 베팅은 차단된다 */
    eq(E.placeBet(gf, lF, 40), 0, 'v19: 1차 쉬움(2쌍) 최대 1핸드 — 질 핸드 베팅 차단');
    eq(gf.chips, 900, '1차 베팅 후 900칩');

    eq(E.advance(gf), 'flop', '플랍 공개 → 2차 진입');
    eq(gf.stage, 2, '2차 플랍 단계');
    eq(gf.decidedEarly, true, '플랍 진입 즉시 승부 확정');
    eq(gf.decidedWinner, wF, 'decidedWinner = 살아남은 핸드');
    eq(gf.hands[wF].odds[1], null, '승리 확정 핸드 플랍 배율 null');
    eq(gf.hands[lF].odds[1], 0, '탈락 핸드 플랍 배율 0');

    var chipsF = gf.chips, betsF = JSON.stringify(gf.hands.map(function (h) { return h.bets; }));
    eq(E.placeBet(gf, wF, 50), 0, '플랍 확정: placeBet 거부');
    eq(E.placeRatioBet(gf, wF, 10), 0, '플랍 확정: placeRatioBet 거부');
    eq(E.allIn(gf, wF), 0, '플랍 확정: allIn 거부');
    eq(E.placeRatioBet(gf, lF, 10), 0, '플랍 확정: 탈락 핸드 베팅 거부');
    eq(E.clearStageBets(gf), 0, '플랍 확정: 초기화 거부');
    eq(gf.chips, chipsF, '플랍 확정: 칩 변화 없음');
    eq(JSON.stringify(gf.hands.map(function (h) { return h.bets; })), betsF, '플랍 확정: 베팅 내역 변화 없음');

    var sf = E.snapshot(gf);
    eq(sf.decidedEarly, true, '스냅샷 decidedEarly = true');
    eq(sf.decidedWinner, wF, '스냅샷 decidedWinner');
    eq(sf.hands[wF].odds[1], null, '스냅샷 승리 확정 핸드 배율 null');
    var hf = E.render.hands(sf);
    var wfHtml = handChunk(hf, wF);
    var lfHtml = handChunk(hf, lF);
    ok(wfHtml.indexOf('승리 확정') >= 0, '살아남은 핸드에 승리 확정 뱃지');
    ok(wfHtml.indexOf('×') < 0, '살아남은 핸드에 배율(×) 없음');
    eq((wfHtml.match(/data-pct|data-bet/g) || []).length, 0, '살아남은 핸드에 베팅 버튼 없음');
    ok(!/class="[^"]*selectable/.test(wfHtml), '승부 확정 핸드는 선택 대상 아님(decided-win)');
    ok(lfHtml.indexOf('탈락') >= 0, '나머지 핸드 = 탈락');
    ok(/class="hand[^"]*dead/.test(lfHtml), '나머지 핸드 = dead 스타일');
    eq((lfHtml.match(/data-pct|data-bet/g) || []).length, 0, '탈락 핸드에도 베팅 버튼 없음');

    var playDec = E.render.play(sf, { showdown: { phase: 'turn', kind: 'decided' } });
    ok(playDec.indexOf('decided-banner') >= 0, '승부 확정 배너 클래스');
    ok(playDec.indexOf('승부 확정 · 리버 정산으로 이동') >= 0, '배너 문구 = 승부 확정 · 리버 정산으로 이동');
    var barDec = E.render.bar(sf, { showdown: { phase: 'turn', kind: 'decided' } });
    ok(/data-act="advance" disabled/.test(barDec), '승부 확정 중 진행 버튼 비활성');
    ok(barDec.indexOf('리버 정산으로 이동') >= 0, '승부 확정 바 안내');
    ok(barDec.indexOf('bet-row') < 0 && barDec.indexOf('data-pct') < 0, '승부 확정 중 공통 베팅 줄 숨김');
    var barPlain = E.render.bar(sf);
    ok(/data-act="advance" disabled/.test(barPlain), '배너 옵션이 없어도 진행 버튼 비활성');
    ok(barPlain.indexOf('bet-row') < 0, '승부 확정 중에는 공통 베팅 버튼 없음');
    eq((E.render.play(sf).match(/data-pct|data-bet/g) || []).length, 0, '승부 확정 화면 전체에 베팅 버튼 0개');

    /* 남은 커뮤니티 자동 공개 → 리버 정산 (기존 1차 베팅분만 정상 정산) */
    eq(E.advance(gf), 'turn', '플랍 확정 → 턴 자동 공개');
    eq(gf.stage, 3, '3차 턴 단계');
    eq(gf.decidedEarly, true, '턴에서도 승부 확정 유지');
    eq(gf.hands[wF].odds[2], null, '턴 배율도 null');
    eq(E.decidedSteps(gf), ['river'], '턴 확정 자동 공개 단계 = 리버');
    eq(E.advance(gf), 'river', '턴 확정 → 리버 정산');
    eq(gf.stage, 4, '리버 정산 단계');
    eq(gf.hands[wF].bets[1], 0, '플랍 추가 베팅 없음');
    eq(gf.hands[wF].bets[2], 0, '턴 추가 베팅 없음');
    var expF = Math.round(gf.hands[wF].bets[0] * oWF1);
    eq(gf.payout, expF, '정산 = 기존 1차 베팅분만 (100 × ' + oWF1 + ')');
    eq(gf.chips, 900 + expF, '칩 = 1000 - 100 + 1차 회수');
    eq(gf.winners, [wF], '승자 = 살아남은 핸드');
    eq(gf.hands[lF].ret, 0, '탈락 핸드 회수 0');
    eq(gf.hands[lF].bets[0], 0, 'v19: 질 핸드 베팅은 차단되어 0');
    eq(gf.decidedEarly, false, '리버 정산 후 decidedEarly 해제');
    var sfr = E.snapshot(gf);
    eq(sfr.stage, 4, '스냅샷 리버');
    ok(E.render.play(sfr).indexOf('class="result"') >= 0, '리버 정산 패널');
    ok(E.render.bar(sfr).indexOf('결과 확인 →') >= 0, '리버 뒤 결과 확인 버튼 유지');
    eq(E.nextGame(gf), 'next', '결과 확인 → 다음 게임');
    eq(gf.stage, 1, '다음 게임 1차');
    eq(gf.decidedEarly, false, '다음 게임은 승부 확정 아님');
  }

  /* 19-3. 턴(3차)에서 승부 확정 — 플랍 2차 베팅까지는 가능, 턴 진입 후 차단·리버 자동 */
  var tseed = findDecidedSeed('easy', 3, 800, 'v17-turn-', 800);
  ok(!!tseed, 'v17 턴 승부 확정 시드 준비 (' + tseed + ')');
  if (tseed) {
    var probeT = E.createGame({ difficulty: 'easy', seed: tseed, samples: 800 });
    E.advance(probeT);
    eq(probeT.stage, 2, '턴 확정 시드: 플랍 단계');
    eq(probeT.decidedEarly, false, '턴 확정 시드: 플랍에서는 승부 미확정');
    E.advance(probeT);
    var wT = probeT.decidedWinner;
    var lT = wT === 0 ? 1 : 0;
    eq(probeT.stage, 3, '턴 확정 시드: 턴 단계');
    eq(probeT.decidedEarly, true, '턴 진입 시 승부 확정');
    eq(probeT.hands[wT].odds[2], null, '턴 확정: 승리 확정 핸드 배율 null');
    eq(probeT.hands[lT].odds[2], 0, '턴 확정: 나머지 핸드 배율 0');

    var gt = E.createGame({ difficulty: 'easy', seed: tseed, samples: 800 });
    var oWT1 = gt.hands[wT].odds[0], oWT2 = 0, oLT2 = 0;
    eq(E.placeBet(gt, wT, 100), 100, '턴 테스트: 1차 승리 예정 핸드 100 베팅');
    eq(gt.chips, 900, '1차 베팅 후 900칩');
    eq(E.advance(gt), 'flop', '턴 테스트: 플랍 공개');
    eq(gt.decidedEarly, false, '플랍에서는 아직 승부 미확정');
    var sFlopT = E.snapshot(gt);
    var hfT = E.render.hands(sFlopT);
    ok(handChunk(hfT, wT).indexOf('×') >= 0, '플랍 미확정: 살아 있는 핸드에 배율 표시');
    eq((handChunk(hfT, wT).match(/data-pct|data-bet/g) || []).length, 0, '플랍 미확정: 핸드 카드에는 베팅 버튼 없음');
    var barFT = E.render.bar(sFlopT);
    ok(barFT.indexOf('bet-row') >= 0 && /data-pct="10"/.test(barFT) && /data-bet="-1"/.test(barFT), '플랍 미확정: 하단 공통 베팅 버튼 표시');
    ok(sFlopT.selectedHandIndex === 0 || sFlopT.selectedHandIndex === 1, '플랍 미확정: 선택된 핸드 인덱스 유효');
    ok(handChunk(hfT, sFlopT.selectedHandIndex).indexOf(' selected') >= 0, '플랍 미확정: 선택된 핸드에 selected 강조');
    oWT2 = gt.hands[wT].odds[1];
    oLT2 = gt.hands[lT].odds[1];
    ok(oWT2 > 1, '플랍 미확정: 승리 예정 핸드 2차 배율 > 1 (' + oWT2 + ')');
    eq(E.placeRatioBet(gt, wT, 10), 90, '플랍 2차: 900칩 기준 +10% = 90칩');
    eq(gt.chips, 810, '플랍 베팅 후 810칩');
    if (oLT2 > 1) eq(E.placeBet(gt, lT, 30), 0, 'v19: 플랍 2차에서도 쉬움 최대 1핸드 — 질 핸드 베팅 차단');
    var chipsT = gt.chips, betsT = JSON.stringify(gt.hands.map(function (h) { return h.bets; }));

    eq(E.advance(gt), 'turn', '턴 공개 → 3차 진입');
    eq(gt.stage, 3, '3차 턴 단계');
    eq(gt.decidedEarly, true, '턴 진입 즉시 승부 확정');
    eq(gt.decidedWinner, wT, '턴 확정 decidedWinner');
    eq(gt.hands[wT].odds[2], null, '턴 확정 배율 null');
    eq(E.decidedSteps(gt), ['river'], '턴 확정 자동 공개 = 리버');
    eq(E.placeBet(gt, wT, 50), 0, '턴 확정: placeBet 거부');
    eq(E.placeRatioBet(gt, wT, 10), 0, '턴 확정: placeRatioBet 거부');
    eq(E.allIn(gt, wT), 0, '턴 확정: allIn 거부');
    eq(E.placeRatioBet(gt, lT, 10), 0, '턴 확정: 탈락 핸드 거부');
    eq(gt.chips, chipsT, '턴 확정: 칩 변화 없음');
    eq(JSON.stringify(gt.hands.map(function (h) { return h.bets; })), betsT, '턴 확정: 베팅 내역 그대로');

    var st3 = E.snapshot(gt);
    var ht3 = E.render.hands(st3);
    var wtHtml = handChunk(ht3, wT);
    ok(wtHtml.indexOf('승리 확정') >= 0 && wtHtml.indexOf('×') < 0, '턴 확정 핸드 = 승리 확정 뱃지, 배율 없음');
    eq((wtHtml.match(/data-pct|data-bet/g) || []).length, 0, '턴 확정 핸드 베팅 버튼 없음');
    var barT3 = E.render.bar(st3, { showdown: { phase: 'river', kind: 'decided' } });
    ok(barT3.indexOf('승부 확정') >= 0 && /data-act="advance" disabled/.test(barT3), '턴 확정 바 잠금');

    eq(E.advance(gt), 'river', '턴 확정 → 리버 자동 정산');
    eq(gt.stage, 4, '리버 정산 단계');
    var expT = Math.round(gt.hands[wT].bets[0] * oWT1 + gt.hands[wT].bets[1] * oWT2);
    eq(gt.payout, expT, '정산 = 1·2차 기존 베팅분만');
    eq(gt.hands[wT].bets[2], 0, '3차 추가 베팅 없음');
    eq(gt.winners, [wT], '턴 확정 승자 = 살아남은 핸드');
    eq(gt.hands[lT].ret, 0, '턴 확정 탈락 핸드 회수 0');
    eq(gt.chips, chipsT + expT, '턴 확정 정산 후 칩');
    ok(E.render.bar(E.snapshot(gt)).indexOf('결과 확인 →') >= 0, '리버 정산 뒤 기존 결과 확인 흐름');
  }

  /* 19-4. 미확정 게임은 기존 그대로 — 배율 표시·베팅 가능
   * (v22 옵션 A: 2차 비율 베팅은 1차에 베팅해 진입한 핸드만 가능하므로 1차 진입 후 검증) */
  var gc = null;
  for (var cn = 0; cn < 200 && !gc; cn++) {
    var cg = E.createGame({ difficulty: 'easy', seed: 'v15-ratio-' + cn, samples: 500 });
    E.placeBet(cg, 0, 10);
    E.advance(cg);
    if (cg.decidedEarly) continue;
    if (!(cg.hands[0].odds[1] > 1)) continue;
    gc = cg;
  }
  ok(!!gc, '미확정 게임: 1차 진입 핸드가 플랍에도 생존하는 시드 준비');
  eq(gc.decidedEarly, false, '미확정 게임: decidedEarly = false');
  var sc = E.snapshot(gc);
  ok(handChunk(E.render.hands(sc), 0).indexOf('×') >= 0, '미확정 게임: 배율 표시 유지');
  ok(E.placeRatioBet(gc, 0, 10) > 0, '미확정 게임: 2차 진입 핸드 비율 베팅 가능');
  eq(E.decidedSteps(gc), null, '미확정 게임: decidedSteps = null');

  /* 19-5. v17 선택 + 하단 공통 베팅 바 — selectedHandIndex · selectHand · .bet-row */
  var gs0 = E.createGame({ difficulty: 'normal4', seed: 'v17-normal4', samples: 800 });
  eq(gs0.selectedHandIndex, 0, '새 게임 기본 선택 인덱스 0');
  eq(E.snapshot(gs0).selectedHandIndex, 0, '스냅샷에 selectedHandIndex 노출');
  ok(E.handSelectable(gs0, 0), '1차: 살아 있는 핸드는 선택 가능');
  ok(E.selectHand(gs0, 2), '살아 있는 핸드(2) 선택');
  eq(gs0.selectedHandIndex, 2, '선택 인덱스 2로 변경');
  eq(E.selectHand(gs0, 99), false, '범위 밖 선택 거부');
  eq(E.selectHand(gs0, -1), false, '음수 선택 거부');
  eq(E.selectHand(gs0, 1.5), false, '정수가 아닌 선택 거부');
  eq(gs0.selectedHandIndex, 2, '거부된 선택은 기존 선택 유지');
  var selSnap = E.snapshot(gs0);
  var selHands = E.render.hands(selSnap);
  ok(handChunk(selHands, 2).indexOf(' selected') >= 0 && handChunk(selHands, 2).indexOf('data-selected="1"') >= 0,
    '선택된 핸드에 selected 강조 + data-selected');
  ok(handChunk(selHands, 0).indexOf(' selected') < 0, '선택되지 않은 핸드에는 selected 없음');
  ok(/selected/.test(css) && /\.hand\.selected\s*\{[^}]*var\(--gold|rgba\(240,\s*215,\s*159/.test(css), 'CSS: .hand.selected 금빛 강조');
  var barSel = E.render.bar(selSnap);
  ok(barSel.indexOf('class="bet-target"') >= 0 && /<i>H3<\/i>/.test(barSel), '하단 공통 바 대상 표시 = H3 선택됨');
  ok(/\.bet-row\s*\{[^}]*display:\s*flex/.test(css), 'CSS: .bet-row 공통 베팅 줄');
  ok(/\.bet-btn\s*\{/.test(css) && /\.bet-target\s*\{/.test(css), 'CSS: .bet-btn · .bet-target');
  eq(E.placeRatioBet(gs0, gs0.selectedHandIndex, 10), 100, '선택된 핸드에 1000칩 기준 +10% = 100칩');
  eq(gs0.hands[2].bets[0], 100, '선택된 H3에 1차 베팅 100');
  eq(gs0.chips, 900, '선택된 핸드 베팅 후 900칩');
  ok(/data-act="clear"[^>]*>초기화/.test(E.render.bar(E.snapshot(gs0))), '이번 단계 베팅 후 초기화 버튼 활성');
  eq(E.clearStageBets(gs0), 100, '초기화로 이번 단계 베팅 되돌림');
  eq(gs0.chips, 1000, '초기화 후 1000칩 복구');

  /* 플랍에서 선택 핸드가 탈락하면 살아 있는 첫 번째 핸드로 자동 이동 */
  var gsel = null;
  for (var sn = 0; sn < 200; sn++) {
    var cs = E.createGame({ difficulty: 'normal', seed: 'v17-sel-' + sn, samples: 500 });
    E.advance(cs);
    if (!cs.decidedEarly && cs.hands[0].odds[1] === 0) {
      var aliveN = 0;
      for (var si = 0; si < cs.hands.length; si++) if (cs.hands[si].odds[1] > 0) aliveN++;
      if (aliveN >= 2) { gsel = cs; break; }
    }
  }
  ok(!!gsel, '자동 선택 이동 테스트 시드 준비 (플랍에서 H1 탈락)');
  if (gsel) {
    eq(gsel.selectedHandIndex, 1, '탈락한 선택 핸드(0) → 살아 있는 첫 핸드(1)로 자동 이동');
    eq(E.selectHand(gsel, 0), false, '탈락한 핸드(0) 선택 거부');
    eq(gsel.selectedHandIndex, 1, '탈락 핸드 선택 시도 후에도 선택 유지');
    ok(E.selectHand(gsel, 2), '살아 있는 다른 핸드(2) 선택 가능');
    ok(/<i>H3<\/i>/.test(E.render.bar(E.snapshot(gsel))), '선택 변경 후 바 대상 표시 = H3');
    ok(handChunk(E.render.hands(E.snapshot(gsel)), 0).indexOf(' selected') < 0 && handChunk(E.render.hands(E.snapshot(gsel)), 0).indexOf('selectable') < 0,
      '탈락한 핸드는 selected·selectable 없음');
  }

  /* 승부 확정·리버에서는 선택·공통 베팅 줄 없음, 선택은 살아남은 핸드로 자동 이동 */
  var gdec = E.createGame({ difficulty: 'easy', seed: 273, samples: 800 });
  eq(gdec.selectedHandIndex, 0, '273 1차 기본 선택 H1');
  eq(E.selectHand(gdec, 1), true, '1차에서 H2 선택');
  E.advance(gdec);
  eq(gdec.decidedEarly, true, '플랍 승부 확정');
  eq(gdec.decidedWinner, 0, '승부 확정 승자 H1');
  eq(gdec.selectedHandIndex, 0, '탈락한 H2 선택 → 살아남은 H1로 자동 이동');
  var sdec = E.snapshot(gdec);
  ok(handChunk(E.render.hands(sdec), 0).indexOf(' selected') < 0, '승부 확정 상태에서는 selected 강조 없음');
  ok(E.render.bar(sdec).indexOf('bet-row') < 0, '승부 확정 바에는 공통 베팅 줄 없음');
  E.advance(gdec); E.advance(gdec);
  eq(gdec.stage, 4, '리버 정산 단계');
  eq(E.selectHand(gdec, 0), false, '리버 정산에서는 선택 불가');
  eq(E.handSelectable(gdec, 0), false, '리버 정산 handSelectable = false');
  ok(E.render.bar(E.snapshot(gdec)).indexOf('bet-row') < 0, '리버 정산 바에는 공통 베팅 줄 없음');
  var s4b = E.snapshot(gdec);
  ok(handChunk(E.render.hands(s4b), 0).indexOf(' selected') < 0, '리버 정산에서는 selected 강조 없음');
})();

/* ------------------------------------ 20. v18 난이도 표시 이름 변경 */
group('20. v18 난이도 표시 이름 — 쉬움 · 보통 · 어려움 · 매우 어려움');
(function () {
  var fs = require('fs');
  var dir = path.join(__dirname, '..', 'docs', 'holdem-bettor');
  var scriptSrc = fs.readFileSync(path.join(dir, 'script.js'), 'utf8');
  var htmlFile = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');

  /* 20-1. 내부 키·쌍 수 호환 유지 + 표시 라벨만 새 이름 */
  eq(E.DIFFICULTY_KEYS, ['easy', 'normal4', 'normal', 'hell'], 'v18: 내부 키 순서 유지 (easy·normal4·normal·hell)');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.DIFFICULTIES[k].key; }), ['easy', 'normal4', 'normal', 'hell'], 'v18: 각 정의의 key 값 유지');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.DIFFICULTIES[k].hands; }), [2, 4, 6, 9], 'v18: 쌍 수 2·4·6·9 유지');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.DIFFICULTIES[k].label; }), ['쉬움', '보통', '어려움', '매우 어려움'], 'v18: 표시 라벨 = 쉬움·보통·어려움·매우 어려움');
  eq(E.DIFFICULTIES.easy.label, '쉬움', 'v18: 2쌍 = 쉬움');
  eq(E.DIFFICULTIES.normal4.label, '보통', 'v18: 4쌍 = 보통');
  eq(E.DIFFICULTIES.normal.label, '어려움', 'v18: 6쌍 = 어려움');
  eq(E.DIFFICULTIES.hell.label, '매우 어려움', 'v18: 9쌍 = 매우 어려움');

  /* 20-2. 시작 화면·도움말의 난이도 문구가 새 이름으로 통일 */
  ok(scriptSrc.indexOf('쉬움 2쌍 · 보통 4쌍 · 어려움 6쌍 · 매우 어려움 9쌍') >= 0, 'v18: 시작 화면 안내·규칙 문구 새 이름');
  ok(scriptSrc.indexOf('2쌍(쉬움) · 4쌍(보통) · 6쌍(어려움) · 9쌍(매우 어려움)') >= 0, 'v18: 게임 방법 도움말 문구 새 이름');
  ok(htmlFile.indexOf('쉬움 2쌍·보통 4쌍·어려움 6쌍·매우 어려움 9쌍') >= 0, 'v18: index.html 메타 설명 새 이름');
  ok(scriptSrc.indexOf('쉬움 2쌍 · 일반 4쌍') < 0 && scriptSrc.indexOf('4쌍(일반)') < 0 && scriptSrc.indexOf('9쌍(지옥)') < 0,
    'v18: 사용자 문구에 옛 난이도 라벨(일반·지옥) 없음');
  ok(htmlFile.indexOf('일반 4쌍') < 0 && htmlFile.indexOf('지옥 9쌍') < 0, 'v18: 메타 설명에 옛 라벨 없음');
  ok(/style\.css\?v=29/.test(htmlFile) && /script\.js\?v=29/.test(htmlFile), 'v18: 캐시 쿼리 v=27');
})();

/* ------------------------------------ 21. 한 판 50% 핸드 한도 유지 · 난이도별 빚 상환표 (v21) */
group('21. 한 판 50% 핸드 한도 유지 · 난이도별 빚 상환표 (v21)');
(function () {
  var fs = require('fs');
  var dir = path.join(__dirname, '..', 'docs', 'holdem-bettor');
  var css = fs.readFileSync(path.join(dir, 'style.css'), 'utf8');
  var htmlFile = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  var scriptSrc = fs.readFileSync(path.join(dir, 'script.js'), 'utf8');

  /* 21-1. v22: 생존 핸드 수 K 유동 공통 배율 · oddsFor/FIXED_ODDS 제거 · 하한 없음 */
  ok(typeof E.oddsFor === 'undefined', 'v21: oddsFor(핸드별 동적 배율) 제거');
  ok(typeof E.FIXED_ODDS === 'undefined', 'v21: v20 FIXED_ODDS 고정 배율표 제거');
  ok(E.STAGE_FACTOR && E.STAGE_FACTOR.length === 4 && E.STAGE_FACTOR[0] === 0, 'v21: STAGE_FACTOR 제공');
  ok(E.ODDS_RETURN === undefined && E.ODDS_FLOOR === undefined && E.ODDS_CAP === undefined && E.ODDS_GAP === undefined,
    'v21: v19 반환계수·하한·상한·간격 상수 제거');
  ok(E.stageOdds(1, 6) === 5.7 && E.stageOdds(2, 6) === 4.67 && E.stageOdds(3, 3) === 1.93 && E.stageOdds(3, 2) === 1.29,
    'v27: K×factor 동적 배율 — 어려움 1차 ×5.70 · 2차(6핸드) ×4.67 · 3차(3핸드) ×1.93 · 3차(2핸드) ×1.29');

  /* 21-2. 방법 B — maxBetHands(n) = floor(n/2) */
  eq(E.maxBetHands(2), 1, 'v19: maxBetHands(2) = 1 (쉬움)');
  eq(E.maxBetHands(4), 2, 'v19: maxBetHands(4) = 2 (보통)');
  eq(E.maxBetHands(6), 3, 'v19: maxBetHands(6) = 3 (어려움)');
  eq(E.maxBetHands(9), 4, 'v19: maxBetHands(9) = 4 (매우 어려움, 44.4% ≤ 50%)');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.maxBetHands(E.DIFFICULTIES[k].hands); }), [1, 2, 3, 4],
    'v19: 4개 난이도 베팅 상한 = 1 · 2 · 3 · 4핸드');
  ok(E.maxBetHands(9) / 9 <= 0.5, 'v19: 9쌍 상한 4/9 = 44.4% ≤ 50%');

  /* 21-3. 전 핸드 더치 불가 — 각 난이도에서 상한 핸드까지만 베팅·나머지 차단 */
  ['easy', 'normal4', 'normal', 'hell'].forEach(function (d) {
    var g = E.createGame({ difficulty: d, seed: 'v19-cap-' + d, samples: 300 });
    var k = E.maxBetHands(g.hands.length);
    eq(E.snapshot(g).maxBetHands, k, 'v19 ' + d + ': 스냅샷 maxBetHands = ' + k);
    eq(E.snapshot(g).betHands, 0, 'v19 ' + d + ': 시작 betHands = 0');
    var placed = 0;
    for (var i = 0; i < g.hands.length; i++) {
      if (g.hands[i].odds[0] > 1 && E.placeBet(g, i, 10) === 10) placed++;
    }
    eq(placed, k, 'v19 ' + d + ': 1차에서 상한 ' + k + '핸드까지만 베팅(전 핸드 더치 불가)');
    eq(E.betHandCount(g), k, 'v19 ' + d + ': 베팅 핸드 수 = ' + k);
    eq(E.snapshot(g).betHands, k, 'v19 ' + d + ': 스냅샷 betHands = ' + k);

    var unbet = -1, firstBet = -1;
    for (var j = 0; j < g.hands.length; j++) {
      var tb = g.hands[j].bets[0] + g.hands[j].bets[1] + g.hands[j].bets[2];
      if (!(tb > 0) && g.hands[j].odds[0] > 1 && unbet < 0) unbet = j;
      if (tb > 0 && firstBet < 0) firstBet = j;
    }
    ok(unbet >= 0, 'v19 ' + d + ': 미베팅 살아 있는 핸드 존재');
    if (unbet >= 0) {
      eq(E.placeBet(g, unbet, 10), 0, 'v19 ' + d + ': 상한 초과 새 핸드 placeBet 차단');
      eq(E.placeRatioBet(g, unbet, 10), 0, 'v19 ' + d + ': 상한 초과 새 핸드 placeRatioBet 차단');
      eq(E.allIn(g, unbet), 0, 'v19 ' + d + ': 상한 초과 새 핸드 allIn 차단');
      eq(E.canBetHand(g, unbet), false, 'v19 ' + d + ': canBetHand(새 핸드) = false');
      eq(g.hands[unbet].bets[0], 0, 'v19 ' + d + ': 차단된 핸드 베팅 0 유지');
    }
    var before = g.hands[firstBet].bets[0];
    eq(E.placeBet(g, firstBet, 5), 5, 'v19 ' + d + ': 이미 베팅한 핸드 추가 베팅 허용');
    eq(g.hands[firstBet].bets[0], before + 5, 'v19 ' + d + ': 기존 핸드 베팅 누적');
    eq(E.canBetHand(g, firstBet), true, 'v19 ' + d + ': canBetHand(기존 핸드) = true');

    var sh = E.snapshot(g);
    var hud = E.render.hud(sh);
    ok(hud.indexOf('bet-count full') >= 0 && hud.indexOf('베팅 핸드') >= 0, 'v19 ' + d + ': HUD 베팅 핸드 카운터(상한 도달 강조)');
    ok(hud.indexOf('<b>' + k + '</b>/' + k) >= 0, 'v19 ' + d + ': HUD 카운터 = ' + k + '/' + k);
  });

  /* 21-4. UI — 상한 도달 + 미베팅 핸드 선택 시 비율·올인 비활성 + 안내,
   *        기존 베팅 핸드 선택 시 추가 베팅 활성 */
  var gu = E.createGame({ difficulty: 'normal4', seed: 'v19-ui-cap', samples: 500 });
  eq(E.placeBet(gu, 0, 10), 10, 'v19 UI: H1 베팅');
  eq(E.placeBet(gu, 1, 10), 10, 'v19 UI: H2 베팅 (2/2)');
  eq(E.selectHand(gu, 2), true, 'v19 UI: 미베팅 핸드 H3 선택 가능');
  var su = E.snapshot(gu);
  var barU = E.render.bar(su);
  ok(/class="bet-row capped"/.test(barU), 'v19 UI: 상한 도달 미베팅 선택 → bet-row.capped');
  ok(barU.indexOf('bet-cap-note') >= 0 && barU.indexOf('이번 판 최대 2핸드까지 베팅 가능') >= 0,
    'v19 UI: 한도 안내 문구 = 이번 판 최대 2핸드까지 베팅 가능');
  ok(/data-pct="1" disabled/.test(barU) && /data-pct="10" disabled/.test(barU) &&
     /data-pct="50" disabled/.test(barU) && /data-bet="-1" disabled/.test(barU),
    'v19 UI: 상한 도달 미베팅 핸드 → 비율·올인 버튼 4개 비활성');
  ok(!/data-act="clear" disabled/.test(barU), 'v19 UI: 초기화 버튼은 계속 활성');
  eq(E.selectHand(gu, 0), true, 'v19 UI: 이미 베팅한 H1 다시 선택');
  var barU2 = E.render.bar(E.snapshot(gu));
  ok(barU2.indexOf('bet-cap-note') < 0, 'v19 UI: 기존 베팅 핸드 선택 → 한도 안내 사라짐');
  ok(!/data-pct="1" disabled/.test(barU2) && /data-pct="1"/.test(barU2), 'v19 UI: 기존 베팅 핸드 → +1% 버튼 활성');
  ok(!/data-bet="-1" disabled/.test(barU2), 'v19 UI: 기존 베팅 핸드 → 올인 버튼 활성');
  ok(E.render.hud(E.snapshot(gu)).indexOf('bet-count full') >= 0, 'v19 UI: HUD 카운터 full 강조');

  /* 21-5. 단계 이동 — 상한 + v22 옵션 A: 1차에 두 핸드 진입(상한 2/2) 후 플랍에서
   *   진입 핸드 추가 베팅 허용 · 1차 미진입 핸드 차단 · 초기화는 이번 단계 베팅만 되돌림 */
  var g2 = null;
  for (var n2 = 0; n2 < 500 && !g2; n2++) {
    var t2 = E.createGame({ difficulty: 'normal4', seed: 'v19-step2-' + n2, samples: 400 });
    if (!(t2.hands[0].odds[0] > 1) || !(t2.hands[1].odds[0] > 1)) continue;
    E.placeBet(t2, 0, 10);
    E.placeBet(t2, 1, 10);
    E.advance(t2);
    if (t2.decidedEarly) continue;
    if (t2.hands[0].odds[1] > 1 && t2.hands[1].odds[1] > 1) { g2 = t2; break; }
  }
  ok(!!g2, 'v19/v22: 플랍 단계 테스트 시드 준비 (1차 진입 2핸드 모두 생존, 미확정)');
  if (g2) {
    eq(E.betHandCount(g2), 2, 'v22 플랍: 1차 진입 2핸드가 슬롯 2/2 차지');
    eq(E.snapshot(g2).betHands, 2, 'v22 플랍: 스냅샷 betHands = 2');
    eq(E.snapshot(g2).stage1Hands, 2, 'v22 플랍: 스냅샷 stage1Hands = 2');
    var third = -1;
    for (var a3 = 2; a3 < g2.hands.length; a3++) if (g2.hands[a3].odds[1] > 1) { third = a3; break; }
    ok(third >= 0, 'v22 플랍: 1차 미진입 생존 핸드 존재');
    if (third >= 0) {
      eq(E.canBetHand(g2, third), false, 'v22 플랍: 1차 미진입 핸드 canBetHand = false');
      eq(E.placeBet(g2, third, 20), 0, 'v22 플랍: 1차 미진입 핸드 베팅 차단');
      eq(E.placeRatioBet(g2, third, 10), 0, 'v22 플랍: 1차 미진입 핸드 비율 베팅 차단');
      eq(E.allIn(g2, third), 0, 'v22 플랍: 1차 미진입 핸드 올인 차단');
    }
    eq(E.placeBet(g2, 0, 20), 20, 'v22 플랍: 1차 진입 핸드 추가 베팅 허용');
    var ratio2 = Math.ceil(g2.stageStartChips * 10 / 100);
    eq(E.placeRatioBet(g2, 1, 10), ratio2, 'v22 플랍: 1차 진입 둘째 핸드 비율 베팅 허용 (+10% = ' + ratio2 + '칩)');
    eq(E.placeBet(g2, 0, 30), 30, 'v22 플랍: 기존 베팅 핸드 추가 베팅 허용');
    eq(E.clearStageBets(g2), 20 + ratio2 + 30, 'v22 플랍: 초기화로 이번 단계 베팅 ' + (20 + ratio2 + 30) + ' 되돌림');
    eq(E.betHandCount(g2), 2, 'v22 플랍: 초기화 후에도 1차 베팅 핸드 2개가 슬롯 유지');
    eq(E.placeBet(g2, 0, 20), 20, 'v22 플랍: 초기화 뒤에도 진입 핸드 재베팅 가능');
  }

  /* 21-6. 이전 단계 베팅은 초기화로 지워지지 않아 슬롯을 계속 차지한다 (v22: 1차 진입 슬롯) */
  var g3 = null, other3 = -1;
  for (var n3 = 0; n3 < 500 && !g3; n3++) {
    var t3 = E.createGame({ difficulty: 'normal4', seed: 'v19-carry-' + n3, samples: 400 });
    E.placeBet(t3, 0, 10);
    E.advance(t3);
    if (t3.decidedEarly) continue;
    if (!(t3.hands[0].odds[1] > 1)) continue;
    var oth = -1;
    for (var a4 = 1; a4 < t3.hands.length; a4++) if (t3.hands[a4].odds[1] > 1) { oth = a4; break; }
    if (oth >= 0) { g3 = t3; other3 = oth; break; }
  }
  ok(!!g3, 'v19/v22: 단계 넘김 슬롯 유지 테스트 시드 준비');
  if (g3) {
    eq(E.betHandCount(g3), 1, 'v22: 1차 베팅 핸드 1개 유지');
    eq(E.canBetHand(g3, other3), false, 'v22: 1차 미진입 생존 핸드는 2차에서도 canBetHand = false');
    eq(E.placeBet(g3, other3, 10), 0, 'v22: 1차 미진입 핸드 베팅 차단 (상한 1/2라도)');
    eq(E.placeBet(g3, 0, 10), 10, 'v22: 1차 진입 핸드 2차 추가 베팅 허용');
    eq(E.clearStageBets(g3), 10, 'v22: 초기화는 이번 단계 베팅 10만 되돌림');
    eq(g3.hands[0].bets[0], 10, 'v22: 1차 베팅 10 유지');
    eq(E.betHandCount(g3), 1, 'v22: 1차 베팅 핸드가 슬롯을 계속 차지');
    eq(E.placeBet(g3, other3, 10), 0, 'v22: 남은 슬롯이 있어도 1차 미진입 핸드는 차단');
  }

  /* 21-7. v25 빚 공식 — 총 빚 = 1승 최대금액 × max(0.6 × N, 1.2) = 600 × N², 세트마다 +30% 등비 배분 (5세트 합계 = 총 빚) */
  eq(E.REPAY_BASE, undefined, 'v21: REPAY_BASE 하드코딩 제거 — 공식으로 계산');
  ok(Math.abs(E.geomSum(10, 1.2) - 25.958682112) < 1e-6, 'v21: Σ 1.2^i (i=0..9) = 25.958682112');
  ok(Math.abs(E.geomSum(5, 1.2) - 7.4416) < 1e-6, 'v24: Σ 1.2^i (i=0..4) = 7.4416');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.maxOneWin(k); }), [2000, 4000, 6000, 9000],
    'v22: 1승 최대금액 = 시작 칩 × 1차 배율 = 2,000 / 4,000 / 6,000 / 9,000');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.targetTotalDebt(k); }), [2400, 9600, 21600, 48600],
    'v25: 총 빚 = 1승 최대금액 × max(0.6 × N, 1.2) = 2,400 / 9,600 / 21,600 / 48,600');
  eq(E.repaymentSchedule('easy'), [265, 345, 450, 585, 755], 'v28 쉬움 상환표 (+30%) (총 2,400, 1승 최대 2,000 ×1.2)');
  eq(E.repaymentSchedule('normal4'), [1060, 1380, 1795, 2330, 3035], 'v28 보통 상환표 (+30%) (총 9,600, 1승 최대 4,000 ×2.4)');
  eq(E.repaymentSchedule('normal'), [2390, 3105, 4035, 5250, 6820], 'v28 어려움 상환표 (+30%) (총 21,600, 1승 최대 6,000 ×3.6)');
  eq(E.repaymentSchedule('hell'), [5375, 6985, 9085, 11805, 15350], 'v28 매우 어려움 상환표 (+30%) (총 48,600, 1승 최대 9,000 ×5.4)');
  eq(E.totalDebt('easy'), 2400, 'v25: 쉬움 총 빚 2,400칩');
  eq(E.totalDebt('normal4'), 9600, 'v25: 보통 총 빚 9,600칩');
  eq(E.totalDebt('normal'), 21600, 'v25: 어려움 총 빚 21,600칩');
  eq(E.totalDebt('hell'), 48600, 'v25: 매우 어려움 총 빚 48,600칩');
  ok(E.totalDebt('easy') < E.totalDebt('normal4') && E.totalDebt('normal4') < E.totalDebt('normal') &&
     E.totalDebt('normal') < E.totalDebt('hell'), 'v21: 난이도 순(쉬움 < 보통 < 어려움 < 매우 어려움) 빚 총액 상승');
  ok(E.REPAY_GROWTH === 1.30, 'v28: 세트마다 상환액 증가율 1.30 (+30%)');
  ['easy', 'normal4', 'normal', 'hell'].forEach(function (k) {
    var N = E.DIFFICULTIES[k].hands;
    var oneWin = E.maxOneWin(k);
    var sched = E.repaymentSchedule(k);
    var total = E.totalDebt(k);
    eq(total, Math.round(oneWin * Math.max(E.TOTAL_DEBT_RATIO * N, E.TOTAL_DEBT_MIN_MULT)), 'v25 ' + k + ': 총 빚 = round(1승 최대금액 × max(0.6 × ' + N + ', 1.2)) = ' + total);
    eq(total, 600 * N * N, 'v25 ' + k + ': 총 빚 = 600 × N² = ' + (600 * N * N));
    eq(sched.length, 5, 'v25 ' + k + ': 상환표는 5세트');
    eq(sched.reduce(function (a, b) { return a + b; }, 0), total, 'v25 ' + k + ': 5세트 상환표 합계 = 총 빚 (정확히 일치)');
    var inc = true, near = true;
    for (var i = 1; i < sched.length; i++) if (sched[i] <= sched[i - 1]) inc = false;
    for (var j = 1; j < sched.length - 1; j++) {
      var ratio = sched[j] / sched[j - 1];
      if (ratio < 1.27 || ratio > 1.33) near = false;
    }
    ok(inc, 'v21 ' + k + ': 세트가 올라갈수록 상환액이 늘어난다 (' + sched.join(' → ') + ')');
    ok(near, 'v28 ' + k + ': 세트마다 상환액 약 +30% (등비 1.3배)');
    ok(total > oneWin, 'v21 ' + k + ': 총 빚 ' + total + ' > 1승 최대금액 ' + oneWin + ' → 첫 판 1승 후 존버(D) 수학적 0%');
    ok(total > oneWin, 'v24 ' + k + ': 총 빚(' + total + ') > 1승 최대금액(' + oneWin + ') — 첫 판 1승 후 존버 불가');
    ok(total > E.START_CHIPS, 'v21 ' + k + ': 총 빚이 시작 칩 1,000보다 커서 베팅으로 벌어야 한다');
    var chips = oneWin, survived = 0;
    for (var s = 0; s < 5; s++) {
      if (chips < sched[s]) break;
      chips -= sched[s]; survived++;
    }
    ok(survived < 5, 'v24 ' + k + ': 1승 최대금액(' + oneWin + ')으로는 ' + survived + '세트까지만 상환 가능(5세트 불가)');
  });

  /* 21-8. v21 시작 화면·도움말 문구 + CSS + 캐시 쿼리 */
  ok(scriptSrc.indexOf('한 판(1·2·3차 전체)에서 전체 핸드의 <b>50% 이하</b>까지만 베팅할 수 있습니다') >= 0,
    'v21: 시작 화면 규칙에 50% 이하 한도 문구 유지');
  ok(scriptSrc.indexOf('쉬움 1 · 보통 2 · 어려움 3 · 매우 어려움 4개') >= 0,
    'v21: 난이도별 최대 핸드 수 안내 (1·2·3·4개) 유지');
  ok(scriptSrc.indexOf('살아 있는 핸드 수(K) × 단계 계수') >= 0 && scriptSrc.indexOf('탈락한 핸드는 K에서 빠지므로') >= 0,
    'v21: 시작 화면 규칙에 생존 핸드 수 × 단계 계수·탈락 핸드 제외 설명');
  ok(scriptSrc.indexOf('단계 계수 (1차 · 2차 · 3차)') >= 0 && scriptSrc.indexOf('fmtFactorTable') >= 0,
    'v21: 시작 화면에 단계 계수 안내');
  ok(scriptSrc.indexOf('K별 예시 배율 (1차 · 2차 · 3차)') >= 0 && scriptSrc.indexOf('fmtOddsExampleTable') >= 0,
    'v21: 시작 화면에 K별 예시 배율표');
  ok(scriptSrc.indexOf("단계 계수는 ' + fmtFactorTable() + '입니다") >= 0 && E.fmtFactorTable() === '1차(프리플랍) ×0.95 · 2차(플랍) ×0.779 · 3차(턴) ×0.646',
    'v27: 도움말·함수에 1·2·3차 계수 값 안내 (×0.95 · ×0.779 · ×0.646)');
  ok(scriptSrc.indexOf('예) 어려움 6쌍 1차 ×5.70 → 플랍 4핸드 생존 2차 ×3.11 → 턴 3핸드 생존 3차 ×1.93') >= 0,
    'v27: 시작 화면에 6쌍 예시 배율 (×5.70 → ×3.11 → ×1.93)');
  ok(scriptSrc.indexOf('총 빚 = 1승 최대금액 × max(0.6 × N, 1.2)') >= 0 &&
     scriptSrc.indexOf('빚 기준액(1승 최대금액, ×0.95 조정 전 기준 1차 배율 N × 시작 칩 1,000)') >= 0,
    'v25/v27: 시작 화면·도움말에 총 빚 = 1승 최대금액 × max(0.6 × N, 1.2) 공식·빚 기준액 안내');
  ok(scriptSrc.indexOf('난이도별 5세트 빚 상환액') >= 0 && scriptSrc.indexOf('fmtDebtTable') >= 0 &&
     scriptSrc.indexOf('fmtDebtScheduleTable') >= 0, 'v24: 시작 화면·도움말에 난이도별 5세트 상환액 표기');
  ok(E.fmtDebtScheduleTable().indexOf('쉬움(2쌍) 265 → 345 → 450 → 585 → 755 (총 2,400칩)') >= 0 &&
     E.fmtDebtScheduleTable().indexOf('매우 어려움(9쌍) 5,375 → 6,985 → 9,085 → 11,805 → 15,350 (총 48,600칩)') >= 0,
    'v25: 상환액 표시 함수가 1~5세트와 총액을 표시');
  ok(scriptSrc.indexOf('세트마다 <b>30%씩</b>') >= 0 && scriptSrc.indexOf('세트마다 30%씩 붙는다') >= 0, 'v28: 세트마다 30% 상환액 상승 안내 (도움말·오프닝)');
  ok(scriptSrc.indexOf('이번 판 최대 ') >= 0 && scriptSrc.indexOf('핸드까지 베팅 가능') >= 0,
    'v21: 한도 안내 문구');
  ok(scriptSrc.indexOf('베팅 핸드') >= 0 && scriptSrc.indexOf('bet-count') >= 0, 'v21: 베팅 핸드 카운터');
  ok(scriptSrc.indexOf('stage-odds') >= 0 && scriptSrc.indexOf('<i>공통 배율</i>') >= 0 && scriptSrc.indexOf('핸드)</em>') >= 0,
    'v21: HUD 공통 배율 배지 (공통 배율 ×N.NN (K핸드))');
  ok(scriptSrc.indexOf('function fmtOddsTable') < 0 && scriptSrc.indexOf('<i>고정 배율</i>') < 0 &&
     scriptSrc.indexOf('<li><b>고정 배율</b>') < 0 && scriptSrc.indexOf('난이도별 고정 배율 (1차') < 0,
    'v21: 옛 고정 배율표·배지·규칙 문구 제거');
  ok(htmlFile.indexOf('전체 핸드의 50% 이하') >= 0 && htmlFile.indexOf('핸드 수 K × 단계 계수') >= 0 &&
     htmlFile.indexOf('탈락 핸드는 K에서 빠져') >= 0, 'v21: index.html 메타 설명에 50% 한도·생존 K 유동 배율');
  ok(/style\.css\?v=29/.test(htmlFile) && /script\.js\?v=29/.test(htmlFile), 'v24: 캐시 쿼리 v=27');
  ok(/\.bet-count\s*\{/.test(css) && /\.bet-count\.full\s*\{/.test(css),
    'v21 CSS: .bet-count · .bet-count.full');
  ok(/\.bet-cap-note\s*\{/.test(css) && /\.bet-row\.capped\s+\.bet-btn\s*\{/.test(css),
    'v21 CSS: .bet-cap-note · .bet-row.capped .bet-btn');
  ok(/\.stage-odds\s*\{/.test(css) && /\.stage-odds\s+b\s*\{/.test(css) && /\.stage-odds\s+em\s*\{/.test(css),
    'v21 CSS: .stage-odds · .stage-odds b · .stage-odds em (K핸드)');
})();

/* ------------------------------------ 22. v22 유동 공통 배율 UI·스냅샷·확률 비노출 */
group('22. v22 유동 공통 배율 — HUD 공통 배율 ×N.NN (K핸드)·스냅샷·승률 비노출·프리플랍 계산 제거');
(function () {
  ['easy', 'normal4', 'normal', 'hell'].forEach(function (k) {
    var N = E.DIFFICULTIES[k].hands;
    var o1 = E.stageOdds(1, N);
    var g = E.createGame({ difficulty: k, seed: 'v22-ui-' + k });
    /* 1차: 프리플랍 승률(몬테카를로) 계산 없음 — prob 0, 배율은 K=N × 0.95 */
    ok(g.hands.every(function (h) { return h.prob === 0; }), k + ': 1차 프리플랍은 승률 계산을 하지 않는다(prob=0)');
    ok(g.hands.every(function (h) { return h.odds[0] === o1; }), k + ': 1차 모든 핸드 배율 = K=' + N + ' × 0.95 → ' + o1);
    var s1 = E.snapshot(g);
    eq(s1.stageOdds, o1, k + ': 스냅샷 stageOdds(1차) = ' + o1);
    eq(s1.stageAlive, N, k + ': 스냅샷 stageAlive(1차) = ' + N);
    eq(s1.stageFactor, E.STAGE_FACTOR.slice(), k + ': 스냅샷 stageFactor = 단계 계수표');
    var hud1 = E.render.hud(s1);
    ok(hud1.indexOf('stage-odds') >= 0 && hud1.indexOf('data-stage-odds="' + o1 + '"') >= 0 &&
       hud1.indexOf('data-stage-alive="' + N + '"') >= 0, k + ': HUD에 1차 공통 배율 배지 (K=' + N + ')');
    ok(hud1.indexOf('공통 배율') >= 0 && hud1.indexOf('×' + o1.toFixed(2)) >= 0 && hud1.indexOf('(' + N + '핸드)') >= 0,
      k + ': HUD 배지 문구 = 공통 배율 ×' + o1.toFixed(2) + ' (' + N + '핸드)');
    var hands1 = E.render.hands(s1);
    var cnt = (hands1.match(new RegExp('×' + o1.toFixed(2).replace('.', '\\.'), 'g')) || []).length;
    eq(cnt, N, k + ': 모든 핸드 카드에 같은 1차 공통 배율 표기(' + cnt + '개)');
    /* 스냅샷에 승률(prob) 키가 없다 */
    var json = JSON.stringify(s1);
    ok(json.indexOf('prob') < 0, k + ': 스냅샷에 prob 키 없음');

    /* 플랍·턴으로 넘어가면 stageOdds가 생존 K × 단계 계수(내림)로 유동 변경 */
    E.advance(g);
    if (!g.decidedEarly) {
      var K2 = 0, i2;
      for (i2 = 0; i2 < N; i2++) if (g.hands[i2].prob > 0) K2++;
      var o2 = E.stageOdds(2, K2);
      var s2 = E.snapshot(g);
      eq(s2.stageOdds, o2, k + ': 스냅샷 stageOdds(2차, K=' + K2 + ') = ' + o2);
      eq(s2.stageAlive, K2, k + ': 스냅샷 stageAlive(2차) = ' + K2);
      var hud2 = E.render.hud(s2);
      ok(hud2.indexOf('data-stage-odds="' + o2 + '"') >= 0 && hud2.indexOf('×' + o2.toFixed(2)) >= 0 &&
         hud2.indexOf('(' + K2 + '핸드)') >= 0, k + ': HUD 2차 공통 배율 ×' + o2.toFixed(2) + ' (' + K2 + '핸드)');
      ok(s2.hands.filter(function (h) { return (h.odds[1] || 0) > 0; }).every(function (h) { return h.odds[1] === o2; }),
        k + ': 2차 생존 핸드 배율이 모두 stageOdds(2, ' + K2 + ') = ' + o2);
      E.advance(g);
      if (!g.decidedEarly) {
        var K3 = 0, i3;
        for (i3 = 0; i3 < N; i3++) if (g.hands[i3].prob > 0) K3++;
        var o3 = E.stageOdds(3, K3);
        var s3 = E.snapshot(g);
        eq(s3.stageOdds, o3, k + ': 스냅샷 stageOdds(3차, K=' + K3 + ') = ' + o3);
        eq(s3.stageAlive, K3, k + ': 스냅샷 stageAlive(3차) = ' + K3);
        var hud3 = E.render.hud(s3);
        ok(hud3.indexOf('data-stage-odds="' + o3 + '"') >= 0 && hud3.indexOf('×' + o3.toFixed(2)) >= 0 &&
           hud3.indexOf('(' + K3 + '핸드)') >= 0, k + ': HUD 3차 공통 배율 ×' + o3.toFixed(2) + ' (' + K3 + '핸드)');
        ok(o3 < o2, k + ': 3차 배율 ' + o3 + ' < 2차 배율 ' + o2);
      }
    }
    var guard = 0;
    while (g.stage < 4 && guard++ < 5) E.advance(g);
    eq(g.stage, 4, k + ': 리버 정산 단계 도달');
    var s4 = E.snapshot(g);
    eq(s4.stageOdds, 0, k + ': 리버 정산 stageOdds = 0');
    eq(s4.stageAlive, 0, k + ': 리버 정산 stageAlive = 0');
    ok(E.render.hud(s4).indexOf('stage-odds') < 0, k + ': 리버 정산 HUD에는 배율 배지 없음');
  });

  /* 정산: 1차 베팅 × 1차 공통 배율 (내림 값) */
  var gf = E.createGame({ difficulty: 'normal', seed: 'v21-payout' });
  var oN1 = E.stageOdds(1, 6);
  E.placeBet(gf, 0, 100);
  E.advance(gf); E.advance(gf); E.advance(gf);
  eq(gf.stage, 4, 'v21 정산 단계');
  var expPay = 0;
  gf.winners.forEach(function (w) { if (w === 0) expPay += 100 * oN1 / gf.winners.length; });
  eq(gf.payout, Math.round(expPay), 'v21: 1차 베팅 회수 = 베팅 × 1차 공통 배율(동률 나눔 포함)');

  /* 승리 확정(1핸드 생존)은 배율 없이 자동 종료 + HUD 배율 배지 없음 */
  var found = null;
  for (var sd = 0; sd < 400 && !found; sd++) {
    var gp = E.createGame({ difficulty: 'easy', seed: 'v21-dec-' + sd });
    E.advance(gp);
    if (gp.decidedEarly) found = { g: gp, stage: 2 };
    else {
      E.advance(gp);
      if (gp.decidedEarly) found = { g: gp, stage: 3 };
    }
  }
  ok(!!found, 'v21: 승부 확정 시드 준비');
  if (found) {
    var gdec = found.g;
    eq(gdec.hands[gdec.decidedWinner].odds[found.stage - 1], null, 'v21: 승리 확정 핸드 배율 null');
    var decSnap = E.snapshot(gdec);
    eq(decSnap.stageOdds, 0, 'v21: 승부 확정 상태 스냅샷 stageOdds = 0');
    eq(decSnap.stageAlive, 1, 'v21: 승부 확정 상태 스냅샷 stageAlive = 1');
    ok(E.render.hands(decSnap).indexOf('승리 확정') >= 0, 'v21: 승리 확정 뱃지 표시');
    ok(E.render.hud(decSnap).indexOf('stage-odds') < 0, 'v21: 승부 확정 상태 HUD 배율 배지 없음');
    eq(E.placeBet(gdec, gdec.decidedWinner, 10), 0, 'v21: 승부 확정 상태 추가 베팅 차단');
  }

  /* 평균 EV 실측 — v27: 1차 0.95, 2차 0.779, 3차 0.646 (모두 1 미만, 표본 200판) */
  ['easy', 'normal4', 'normal', 'hell'].forEach(function (k) {
    var N = E.DIFFICULTIES[k].hands;
    var o1 = E.stageOdds(1, N);
    var ev1 = o1 / N;
    ok(Math.round(ev1 * 100) === 95, k + ': 1차 평균 EV ' + ev1.toFixed(4) + ' = 0.95 (계수 0.95)');
    var s2 = 0, n2 = 0, s3 = 0, n3 = 0;
    for (var d = 0; d < 200; d++) {
      var gv = E.createGame({ difficulty: k, seed: 'v21-ev-' + k + '-' + d });
      E.advance(gv);
      var i, K2 = 0, K3 = 0;
      for (i = 0; i < N; i++) if (gv.hands[i].prob > 0) K2++;
      var o2 = gv.decidedEarly ? 0 : E.stageOdds(2, K2);
      if (o2 > 0) for (i = 0; i < N; i++) if (gv.hands[i].prob > 0) { s2 += gv.hands[i].prob * o2; n2++; }
      E.advance(gv);
      for (i = 0; i < N; i++) if (gv.hands[i].prob > 0) K3++;
      var o3 = gv.decidedEarly ? 0 : E.stageOdds(3, K3);
      if (o3 > 0) for (i = 0; i < N; i++) if (gv.hands[i].prob > 0) { s3 += gv.hands[i].prob * o3; n3++; }
    }
    var ev2 = s2 / n2, ev3 = s3 / n3;
    ok(ev2 >= 0.76 && ev2 <= 0.79, k + ': 2차 평균 EV ' + ev2.toFixed(4) + ' ≈ 0.779 (< 1)');
    ok(ev3 >= 0.63 && ev3 <= 0.66, k + ': 3차 평균 EV ' + ev3.toFixed(4) + ' ≈ 0.646 (< 1)');
  });
})();

/* ------------------------------------ 23. v22 옵션 A — 1차 진입 핸드만 2·3차 추가 베팅 */
group('23. v22 옵션 A — 2·3차 추가 베팅은 1차 진입 핸드만 · 1차 미진입 뱃지/잠금 · K에는 포함');
(function () {
  var fs = require('fs');
  var dir = path.join(__dirname, '..', 'docs', 'holdem-bettor');
  var css = fs.readFileSync(path.join(dir, 'style.css'), 'utf8');
  var htmlFile = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  var scriptSrc = fs.readFileSync(path.join(dir, 'script.js'), 'utf8');

  function handChunk(html, i) {
    var key = 'data-i="' + i + '"';
    var at = html.indexOf(key);
    if (at < 0) return '';
    var start = html.lastIndexOf('<div', at);
    var nextAt = html.indexOf('data-i="', at + key.length);
    var end = nextAt < 0 ? html.length : html.lastIndexOf('<div', nextAt);
    return html.slice(start < 0 ? at : start, end);
  }

  /* 23-1. 난이도별 — 1차 진입 핸드 생존 + 1차 미진입 생존 핸드가 함께 있는 플랍 딜 */
  ['easy', 'normal4', 'normal', 'hell'].forEach(function (dk) {
    var N = E.DIFFICULTIES[dk].hands;
    var g = null, entered = -1, nonEntered = -1;
    for (var n = 0; n < 600 && !g; n++) {
      var c = E.createGame({ difficulty: dk, seed: 'v22-optA-' + dk + '-' + n, samples: 400 });
      var en = 0;
      if (!(c.hands[en].odds[0] > 1)) continue;
      E.placeBet(c, en, 10);                       /* 1차 진입 */
      E.advance(c);
      if (c.decidedEarly) continue;
      if (!(c.hands[en].odds[1] > 1)) continue;
      var ne = -1;
      for (var i = 0; i < N; i++) {
        if (i !== en && c.hands[i].odds[1] > 1 && !(c.hands[i].bets[0] > 0)) { ne = i; break; }
      }
      if (ne < 0) continue;
      g = c; entered = en; nonEntered = ne;
    }
    ok(!!g, 'v22 ' + dk + ': 1차 진입 + 1차 미진입 생존 핸드가 함께 있는 플랍 딜 준비');
    if (!g) return;

    /* K·배율은 1차 미진입 핸드도 포함한 '살아 있는 전체 핸드 수' 기준 */
    var K2 = 0;
    for (var a = 0; a < N; a++) if (g.hands[a].odds[1] > 0) K2++;
    var s2 = E.snapshot(g);
    eq(s2.stageAlive, K2, 'v22 ' + dk + ': stageAlive(' + K2 + ')는 1차 미진입 핸드도 포함');
    eq(s2.stageOdds, E.stageOdds(2, K2), 'v22 ' + dk + ': stageOdds = stageOdds(2, ' + K2 + ')');
    eq(s2.stage1Hands, 1, 'v22 ' + dk + ': 스냅샷 stage1Hands = 1');
    eq(s2.hands[entered].entered, true, 'v22 ' + dk + ': 진입 핸드 entered = true');
    eq(s2.hands[nonEntered].entered, false, 'v22 ' + dk + ': 1차 미진입 핸드 entered = false');
    ok(s2.bettableHands >= 1, 'v22 ' + dk + ': 지금 추가 베팅 가능한 핸드 수 ≥ 1');

    /* 1차 진입 핸드 — 2차 추가 베팅 허용 */
    eq(E.canBetHand(g, entered), true, 'v22 ' + dk + ': 1차 진입 생존 핸드 canBetHand = true');
    var beforeE = g.hands[entered].bets[1];
    eq(E.placeBet(g, entered, 20), 20, 'v22 ' + dk + ': 1차 진입 핸드 2차 추가 베팅 허용');
    eq(g.hands[entered].bets[1], beforeE + 20, 'v22 ' + dk + ': 2차 베팅 누적');

    /* 1차 미진입 생존 핸드 — 2차 베팅 완전 차단 */
    eq(E.canBetHand(g, nonEntered), false, 'v22 ' + dk + ': 1차 미진입 생존 핸드 canBetHand = false');
    eq(E.placeBet(g, nonEntered, 20), 0, 'v22 ' + dk + ': 1차 미진입 핸드 placeBet 차단');
    eq(E.placeRatioBet(g, nonEntered, 10), 0, 'v22 ' + dk + ': 1차 미진입 핸드 placeRatioBet 차단');
    eq(E.allIn(g, nonEntered), 0, 'v22 ' + dk + ': 1차 미진입 핸드 allIn 차단');
    eq(g.hands[nonEntered].bets[1], 0, 'v22 ' + dk + ': 1차 미진입 핸드 2차 베팅 0 유지');

    /* UI — 카드 뱃지·스타일 */
    var hs = E.render.hands(E.snapshot(g));
    var neHtml = handChunk(hs, nonEntered);
    var enHtml = handChunk(hs, entered);
    ok(neHtml.indexOf('1차 미진입') >= 0, 'v22 ' + dk + ' UI: 1차 미진입 생존 핸드 카드에 \'1차 미진입\' 뱃지');
    ok(/class="hand[^"]*notentered/.test(neHtml), 'v22 ' + dk + ' UI: 카드에 notentered 클래스');
    ok(neHtml.indexOf('추가 베팅 불가') >= 0, 'v22 ' + dk + ' UI: 1차 미진입 핸드 본문 \'추가 베팅 불가\'');
    ok(neHtml.indexOf('×') < 0, 'v22 ' + dk + ' UI: 1차 미진입 카드에는 배율 대신 뱃지');
    ok(/class="hand[^"]*selectable/.test(neHtml), 'v22 ' + dk + ' UI: 1차 미진입 핸드도 탭 선택 가능(안내 표시용)');
    ok(enHtml.indexOf('×' + E.stageOdds(2, K2).toFixed(2)) >= 0, 'v22 ' + dk + ' UI: 1차 진입 생존 핸드는 2차 배율 표시');

    /* 1차 미진입 핸드를 탭하면 하단 버튼 비활성 + 안내, 진행 버튼은 활성 */
    eq(E.selectHand(g, nonEntered), true, 'v22 ' + dk + ' UI: 1차 미진입 핸드 선택 가능');
    var barNE = E.render.bar(E.snapshot(g));
    ok(/class="bet-row noentry"/.test(barNE), 'v22 ' + dk + ' UI: bet-row.noentry');
    ok(barNE.indexOf('1차에 베팅한 핸드만 2·3차 추가 베팅 가능') >= 0, 'v22 ' + dk + ' UI: 안내 문구 \'1차에 베팅한 핸드만 2·3차 추가 베팅 가능\'');
    ok(/data-pct="1" disabled/.test(barNE) && /data-pct="10" disabled/.test(barNE) &&
       /data-pct="50" disabled/.test(barNE) && /data-bet="-1" disabled/.test(barNE),
      'v22 ' + dk + ' UI: 1차 미진입 선택 시 비율·올인 버튼 4개 비활성');
    ok(/data-act="advance">/.test(barNE), 'v22 ' + dk + ' UI: 진행 버튼은 활성');

    /* 1차 진입 핸드를 탭하면 버튼 활성 + 안내 사라짐 */
    eq(E.selectHand(g, entered), true, 'v22 ' + dk + ' UI: 진입 핸드 재선택');
    var barEN = E.render.bar(E.snapshot(g));
    ok(barEN.indexOf('noentry') < 0, 'v22 ' + dk + ' UI: 진입 핸드 선택 시 noentry 해제');
    ok(barEN.indexOf('1차에 베팅한 핸드만') < 0, 'v22 ' + dk + ' UI: 진입 핸드 선택 시 안내 사라짐');
    ok(!/data-pct="1" disabled/.test(barEN), 'v22 ' + dk + ' UI: 진입 핸드 +1% 버튼 활성');

    /* 3차(턴)도 동일 — 진입 핸드 생존 시 추가 베팅 허용, 미진입 핸드 차단 */
    E.advance(g);
    if (!g.decidedEarly) {
      var K3 = 0;
      for (var b = 0; b < N; b++) if (g.hands[b].odds[2] > 0) K3++;
      eq(E.snapshot(g).stageAlive, K3, 'v22 ' + dk + ': 3차 stageAlive(' + K3 + ')에도 미진입 핸드 포함');
      eq(E.snapshot(g).stageOdds, E.stageOdds(3, K3), 'v22 ' + dk + ': 3차 stageOdds = stageOdds(3, ' + K3 + ')');
      if (g.hands[entered].odds[2] > 1) {
        var b3 = g.hands[entered].bets[2];
        eq(E.canBetHand(g, entered), true, 'v22 ' + dk + ': 3차 진입 생존 핸드 canBetHand = true');
        eq(E.placeBet(g, entered, 10), 10, 'v22 ' + dk + ': 3차 진입 생존 핸드 추가 베팅 허용');
        eq(g.hands[entered].bets[2], b3 + 10, 'v22 ' + dk + ': 3차 베팅 누적');
      }
      var ne3 = -1;
      for (var c2 = 0; c2 < N; c2++) {
        if (c2 !== entered && g.hands[c2].odds[2] > 1 && !(g.hands[c2].bets[0] > 0)) { ne3 = c2; break; }
      }
      if (ne3 >= 0) {
        eq(E.canBetHand(g, ne3), false, 'v22 ' + dk + ': 3차 1차 미진입 생존 핸드 canBetHand = false');
        eq(E.placeBet(g, ne3, 10), 0, 'v22 ' + dk + ': 3차 1차 미진입 핸드 베팅 차단');
        eq(E.selectHand(g, ne3), true, 'v22 ' + dk + ': 3차 1차 미진입 핸드 선택 가능');
        var bar3n = E.render.bar(E.snapshot(g));
        ok(/class="bet-row noentry"/.test(bar3n) && bar3n.indexOf('1차에 베팅한 핸드만 2·3차 추가 베팅 가능') >= 0 &&
           /data-bet="-1" disabled/.test(bar3n),
          'v22 ' + dk + ' UI: 3차 1차 미진입 선택 시 잠금 + 안내');
        ok(handChunk(E.render.hands(E.snapshot(g)), ne3).indexOf('1차 미진입') >= 0, 'v22 ' + dk + ' UI: 3차 미진입 뱃지');
      }
    }
  });

  /* 23-2. 1차에 베팅한 핸드가 2차에 탈락하면 추가 베팅 불가 (기존 규칙 유지) */
  var gDead = null;
  for (var dn = 0; dn < 600 && !gDead; dn++) {
    var cd = E.createGame({ difficulty: 'normal4', seed: 'v22-optA-dead-' + dn, samples: 400 });
    E.placeBet(cd, 0, 10);
    E.advance(cd);
    if (cd.decidedEarly) continue;
    if (cd.hands[0].odds[1] === 0 && cd.hands[1].odds[1] > 1) gDead = cd;
  }
  ok(!!gDead, 'v22: 1차 진입 핸드가 플랍에서 탈락하는 시드 준비');
  if (gDead) {
    eq(E.canBetHand(gDead, 0), false, 'v22: 1차 진입 핸드가 2차에 탈락하면 canBetHand = false');
    eq(E.placeBet(gDead, 0, 10), 0, 'v22: 탈락한 진입 핸드 베팅 차단');
    eq(E.canBetHand(gDead, 1), false, 'v22: 살아 있는 1차 미진입 핸드도 베팅 차단');
    eq(E.snapshot(gDead).bettableHands, 0, 'v22: 진입 핸드 전멸 시 추가 베팅 가능 핸드 0');
    eq(E.selectHand(gDead, 1), true, 'v22: 미진입 생존 핸드 선택 가능');
    var barDead = E.render.bar(E.snapshot(gDead));
    ok(barDead.indexOf('1차에 베팅한 핸드만 2·3차 추가 베팅 가능') >= 0 &&
       barDead.indexOf('진입 핸드 모두 탈락 — 진행 버튼으로 넘어가세요') >= 0,
      'v22 UI: 진입 핸드 전멸 안내 문구');
    ok(/data-pct="1" disabled/.test(barDead) && /data-bet="-1" disabled/.test(barDead) && /data-act="advance">/.test(barDead),
      'v22 UI: 진입 핸드 전멸 시 베팅 버튼 비활성 · 진행 버튼 활성');
  }

  /* 23-3. 1차에 베팅한 핸드가 0개 → 2·3차 버튼 모두 비활성 + '1차 베팅 없음' 안내 + 진행 버튼으로 통과 */
  var gNone = null;
  for (var nn = 0; nn < 400 && !gNone; nn++) {
    var gz = E.createGame({ difficulty: 'normal4', seed: 'v22-optA-none-' + nn, samples: 400 });
    E.advance(gz);
    if (gz.decidedEarly) continue;
    var aliveC = 0;
    for (var ai = 0; ai < gz.hands.length; ai++) if (gz.hands[ai].odds[1] > 0) aliveC++;
    if (aliveC >= 2) gNone = gz;
  }
  ok(!!gNone, 'v22: 1차 베팅 0개 · 플랍 미확정(생존 2개 이상) 시드 준비');
  if (gNone) {
    eq(E.stage1HandCount(gNone), 0, 'v22: 1차 진입 핸드 0개');
    eq(E.bettableHandCount(gNone), 0, 'v22: 2차 추가 베팅 가능 핸드 0개');
    eq(E.snapshot(gNone).stage1Hands, 0, 'v22: 스냅샷 stage1Hands = 0');
    eq(E.snapshot(gNone).bettableHands, 0, 'v22: 스냅샷 bettableHands = 0');
    var allBlocked = true;
    for (var ab = 0; ab < gNone.hands.length; ab++) {
      if (gNone.hands[ab].odds[1] > 1 && E.canBetHand(gNone, ab)) allBlocked = false;
      if (E.placeBet(gNone, ab, 10) !== 0) allBlocked = false;
    }
    ok(allBlocked, 'v22: 1차 베팅 0개 → 살아 있는 모든 핸드 2차 베팅 차단');
    var selNone = E.snapshot(gNone).selectedHandIndex;
    ok(gNone.hands[selNone].odds[1] > 1, 'v22: 자동 선택이 살아 있는 핸드(미진입)로 이동');
    var barNone = E.render.bar(E.snapshot(gNone));
    ok(/class="bet-row noentry"/.test(barNone), 'v22 UI: 1차 베팅 0개 → bet-row.noentry');
    ok(barNone.indexOf('1차에 베팅한 핸드만 2·3차 추가 베팅 가능') >= 0 &&
       barNone.indexOf('1차 베팅 없음 — 진행 버튼으로 넘어가세요') >= 0,
      'v22 UI: 1차 베팅 0개 안내 문구');
    ok(/data-pct="1" disabled/.test(barNone) && /data-pct="10" disabled/.test(barNone) &&
       /data-pct="50" disabled/.test(barNone) && /data-bet="-1" disabled/.test(barNone),
      'v22 UI: 1차 베팅 0개 → 비율·올인 버튼 4개 비활성');
    ok(/data-act="advance">/.test(barNone) && barNone.indexOf('턴 공개') >= 0, 'v22 UI: 진행 버튼(턴 공개 →) 활성');
    ok(barNone.indexOf('capped') < 0, 'v22 UI: 한도 초과(capped) 안내가 아니라 미진입 안내만 표시');
    /* 진행 버튼으로 3차→리버까지 그대로 통과 */
    eq(E.advance(gNone), 'turn', 'v22: 1차 베팅 0개여도 턴 공개로 진행');
    if (!gNone.decidedEarly) {
      var barNone3 = E.render.bar(E.snapshot(gNone));
      ok((/class="bet-row noentry"/.test(barNone3) && barNone3.indexOf('1차에 베팅한 핸드만 2·3차 추가 베팅 가능') >= 0) ||
         !/class="bet-row/.test(barNone3),
        'v22 UI: 3차에서도 1차 베팅 없음 안내 · 베팅 불가');
      ok(/data-act="advance">/.test(barNone3), 'v22 UI: 3차 진행 버튼(리버 · 정산 →) 활성');
      var guardN = 0;
      while (gNone.stage < 4 && guardN++ < 4) E.advance(gNone);
      eq(gNone.stage, 4, 'v22: 1차 베팅 0개 게임도 리버 정산까지 정상 진행');
      eq(gNone.payout, 0, 'v22: 베팅 0 → 회수 0');
    }
  }

  /* 23-4. CSS · 시작 화면/도움말 · index.html 문구 */
  ok(/\.hand\.notentered\s*\{/.test(css) && /\.hand\.notentered\s+\.pcards\s+\.pcard\s*\{/.test(css), 'v22 CSS: .hand.notentered · 카드 흐리게');
  ok(/\.hodds\.notentered\s*\{/.test(css), 'v22 CSS: .hodds.notentered (차분한 미진입 뱃지)');
  ok(/\.hret\.hnoentry\s*\{/.test(css), 'v22 CSS: .hret.hnoentry');
  ok(/\.bet-row\.noentry\s+\.bet-btn\s*\{/.test(css) && /\.bet-cap-note\.noentry-note\s*\{/.test(css), 'v22 CSS: .bet-row.noentry .bet-btn · .bet-cap-note.noentry-note');
  ok(scriptSrc.indexOf('2·3차 추가 베팅 (1차 진입 핸드만)') >= 0, 'v22: 시작 화면 규칙에 2·3차 1차 진입 핸드만 추가 베팅');
  ok(scriptSrc.indexOf('<b>1차 미진입</b>') >= 0 && scriptSrc.indexOf("'1차 미진입'") >= 0, 'v22: 1차 미진입 뱃지 문구');
  ok(scriptSrc.indexOf('1차에 베팅한 핸드만 2·3차 추가 베팅 가능') >= 0, 'v22: 하단 안내 문구');
  ok(scriptSrc.indexOf('×0.95 × K') >= 0 && scriptSrc.indexOf('×0.779 × K') >= 0 && scriptSrc.indexOf('×0.646 × K') >= 0,
    'v27: 시작 화면에 ×0.95 × K · ×0.779 × K · ×0.646 × K');
  ok(scriptSrc.indexOf('쉬움 2,000 · 보통 4,000 · 어려움 6,000 · 매우 어려움 9,000칩') >= 0 &&
     scriptSrc.indexOf('총 빚 = 쉬움 2,400 · 보통 9,600 · 어려움 21,600 · 매우 어려움 48,600칩') >= 0,
    'v25: 시작 화면·도움말에 1승 최대금액·총 빚 숫자 (5세트 기준)');
  ok(htmlFile.indexOf('1차(프리플랍)에 베팅해 진입한 핸드에만') >= 0 &&
     htmlFile.indexOf('1차 0.95 · 2차 0.779 · 3차 0.646') >= 0 &&
     htmlFile.indexOf('총 빚 2,400~48,600칩') >= 0,
    'v27: index.html 메타 설명에 옵션 A · 새 계수 · 새 빚 범위');
  ok(/style\.css\?v=29/.test(htmlFile) && /script\.js\?v=29/.test(htmlFile), 'v24: index.html 캐시 ?v=29');
})();

/* --------------------------------- 24. v23 이름·스토리·엔딩 컷신 */
group('24. v23 1인용 홀덤 — 이름 개명 · 오프닝 4컷 · 엔딩 3종 · 스토리 버튼');
(function () {
  var fs = require('fs');
  var css = fs.readFileSync(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'style.css'), 'utf8');
  var htmlFile = fs.readFileSync(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'index.html'), 'utf8');
  var scriptSrc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'script.js'), 'utf8');

  /* 24-1. 이름 개명 */
  eq(E.TITLE, '1인용 홀덤', 'TITLE = 1인용 홀덤');
  eq(E.TAGLINE, '사기라며? 그럼 혼자 해 봐', 'TAGLINE = 사기라며? 그럼 혼자 해 봐');
  ok(/<title>1인용 홀덤/.test(htmlFile), 'index.html <title> = 1인용 홀덤');
  ok(htmlFile.indexOf('홀덤 다중 핸드') < 0, 'index.html에 옛 이름 없음');
  var g = E.createGame({ difficulty: 'easy', seed: 'v23-title', samples: 300 });
  var hud = E.render.hud(E.snapshot(g));
  ok(hud.indexOf('<span class="brand">1인용 홀덤</span>') >= 0, 'HUD 브랜드 = 1인용 홀덤');
  ok(hud.indexOf('HOLDEM') < 0, 'HUD에 옛 HOLDEM 브랜드 없음');
  ok(scriptSrc.indexOf('홀덤 다중 핸드') < 0, 'script.js에 옛 이름 없음');
  ok(scriptSrc.indexOf('1인용 홀덤<em>') >= 0 && scriptSrc.indexOf('“사기라며? 그럼 혼자 해 봐”') >= 0, '시작 화면 제목 + 태그라인');
  ok(/style\.css\?v=29/.test(htmlFile) && /script\.js\?v=29/.test(htmlFile), 'index.html 캐시 v=28');
  ok(/class="story-root" id="story"/.test(htmlFile), 'index.html에 #story 스토리 오버레이');

  /* 24-2. 오프닝 4컷 — 확정 대사 (v26 개편) */
  eq(E.STORY.opening.cuts.length, 4, '오프닝 = 4컷');
  var op = E.STORY.opening.cuts;
  eq(op.map(function (c) { return c.title; }), ['빈털터리', '적반하장', '채권자의 제안', '마감 조건'], '오프닝 4컷 제목');
  ok(op[0].line.indexOf('“돈 벌 수 있다”') >= 0 && op[0].line.indexOf('빌린 돈으로 올인') >= 0, '오프닝 1컷: 빈털터리 · 빌린 돈으로 올인');
  eq(op[0].line, '“돈 벌 수 있다”며 큰소리치고 빌린 돈으로 올인했다.', '오프닝 1컷 대사');
  eq(op[0].sub, '손에 남은 건 빈 지갑과 밀린 빚뿐이다.', '오프닝 1컷 부연');
  eq(op[0].speaker, '내레이션', '오프닝 1컷 화자 = 내레이션');
  eq(op[1].line, '“이건 사기야! 확률상 이건 말도 안 돼!”', '오프닝 2컷 대사');
  eq(op[2].line, '“그럼 네가 직접 패를 돌리며 증명해 봐.”', '오프닝 3컷: 채권자의 제안');
  eq(op[2].sub, '직접 카드를 나누고 이길 패를 골라 거는 1인용 홀덤.', '오프닝 3컷 부연');
  eq(op[3].line, '“5세트. 세트마다 30%씩 붙는다. 이 정도도 못 넘기면 다 변명인 줄 알아.”', '오프닝 4컷: 마감 조건');
  ok(op[3].line.indexOf('30%') >= 0 && op[3].line.indexOf('5세트') >= 0, '오프닝 4컷: 5세트 · 세트마다 30%');
  eq(op[3].sub, '사기라며 우긴 대가. 이제 실력으로 보여 줄 차례다.', '오프닝 4컷 부연');
  ok(op[3].debt === true, '오프닝 4컷: 빚 금액 상세');
  var opHtml = E.storySceneHtml('opening', 3);
  ok(opHtml.indexOf('2,400칩') >= 0 && opHtml.indexOf('9,600칩') >= 0 && opHtml.indexOf('21,600칩') >= 0 && opHtml.indexOf('48,600칩') >= 0, '오프닝 4컷 빚 금액 2,400/9,600/21,600/48,600칩 (v25 60% 통일)');
  ok(opHtml.indexOf('건너뛰기') >= 0 && /data-story="skip"/.test(opHtml), '컷신 우측 상단 건너뛰기 버튼');
  ok(opHtml.indexOf('<svg class="story-svg"') >= 0, '컷마다 SVG 일러스트');
  ok(opHtml.indexOf('4 / 4') >= 0, '컷 번호 4 / 4');
  ok(/style="--d:/.test(E.storySceneHtml('bankrupt', 0)) && /class="art-lamp"/.test(E.storySceneHtml('bankrupt', 0)), '파산 1컷: 하나씩 꺼지는 조명(art-lamp)');

  /* 24-3. 완주 엔딩 5컷 (v26: 6컷에서 5컷으로) */
  eq(E.STORY.cleared.cuts.length, 5, '완주 엔딩 = 5컷');
  var cl = E.STORY.cleared.cuts;
  eq(cl.map(function (c) { return c.title; }), ['소문', '백오프', '거래', '퇴장', '새벽'], '완주 엔딩 5컷 제목');
  eq(cl[0].line, '“MIT 출신이라는 소문이 있던데, 진짜였나.”', '완주 1컷 대사');
  eq(cl[1].line, '“카지노에서 쫓겨나서 못 들어간다더니.”', '완주 2컷 대사');
  eq(cl[2].line, '“그럼 사람을 붙여 주지. 네가 신입들을 직접 가르쳐 봐. 그걸로 빚을 갚아. 마지막 기회야.”', '완주 3컷 대사');
  eq(cl[3].line, '채권자가 어둠 속으로 물러난다. 이 판은 증명일 뿐, 진짜 거래는 이제부터다.', '완주 4컷 대사');
  eq(cl[4].line, '새벽. 주인공이 낡은 카드 덱을 쥔 채 신입 앞에 선다.', '완주 5컷 대사');
  eq(cl[4].sub, '이제는 가르치는 쪽이다. 다음 무대는 정식 카지노.', '완주 5컷 부연');
  ok(cl[4].line.indexOf('새벽') >= 0 && cl[4].line.indexOf('낡은 카드 덱') >= 0 && cl[4].line.indexOf('신입') >= 0, '완주 5컷: 새벽 · 낡은 카드 덱 · 신입');
  ok(cl[4].final === true && cl[4].mit === true && cl[4].summary === true, '완주 5컷: 후일담 · MIT 링크 · 요약 · 최종 컷');
  ok(JSON.stringify(E.STORY).indexOf('MIT 블랙잭의 시작') < 0, 'v26: "MIT 블랙잭의 시작" 없음 (주인공은 엑스-MIT)');
  ok(JSON.stringify(E.STORY).indexOf('인정할게') < 0, 'v26: 옛 "인정할게" 대사 없음');
  var clLast = E.storySceneHtml('cleared', 4, { difficulty: '보통', chips: 12340, paidTotal: 16000 });
  ok(clLast.indexOf('5 / 5') >= 0, '완주 엔딩 5 / 5');
  ok(clLast.indexOf('data-story="retry"') >= 0 && clLast.indexOf('다시 도전') >= 0, '완주 마지막 컷: 다시 도전');
  ok(clLast.indexOf('data-story="home"') >= 0 && clLast.indexOf('첫 화면으로') >= 0, '완주 마지막 컷: 첫 화면으로');
  ok(clLast.indexOf('MIT 블랙잭 →') >= 0 && clLast.indexOf('mit-blackjack') >= 0, '완주 마지막 컷: MIT 블랙잭 링크');
  ok(clLast.indexOf('12,340') >= 0 && clLast.indexOf('16,000') >= 0 && clLast.indexOf('보통') >= 0, '완주 마지막 컷: 최종 보유·갚은 빚·난이도 요약');
  ok(clLast.indexOf('건너뛰기') >= 0, '완주 마지막 컷에도 건너뛰기 버튼');
  ok(scriptSrc.indexOf('스포터는 내가 볼게') < 0 && JSON.stringify(E.STORY).indexOf('스포터') < 0, '완주 엔딩에 "스포터는 내가 볼게" 없음');

  /* 24-4. v24: 일반 파산(1~3세트) · 막판 파산(4~5세트) */
  eq(E.endingChapterForBankrupt(1), 'bankrupt', '1세트 파산 → 일반 파산');
  eq(E.endingChapterForBankrupt(3), 'bankrupt', '3세트 파산 → 일반 파산');
  eq(E.endingChapterForBankrupt(4), 'late', '4세트 파산 → 막판 파산');
  eq(E.endingChapterForBankrupt(5), 'late', '5세트 파산 → 막판 파산');
  eq(E.STORY.bankrupt.cuts.length, 3, '일반 파산 엔딩 = 3컷');
  var bk = E.STORY.bankrupt.cuts;
  eq(bk[0].line, '테이블 조명이 하나씩 꺼진다.', '일반 파산 1컷: 테이블 조명이 하나씩 꺼진다');
  eq(bk[0].sub, '변명할 틈도 없이 판이 끝났다.', '일반 파산 1컷 부연');
  eq(bk[1].line, '“소문만 거창했네. 결국 이 정도 실력이었어.”', '일반 파산 2컷: 채권자 대사');
  eq(bk[2].line, '주인공은 채권자 일행에게 끌려가고, 지하 철문이 쿵— 닫힌다.', '일반 파산 3컷: 후일담');
  ok(bk[2].line.indexOf('끌려가고') >= 0 && bk[2].line.indexOf('지하 철문') >= 0 && bk[2].line.indexOf('닫힌다') >= 0, '일반 파산 3컷: 후일담 · 끌려가고 지하 철문이 닫힌다');
  eq(E.STORY.late.cuts.length, 4, '막판 파산 엔딩 = 4컷');
  var lt = E.STORY.late.cuts;
  eq(lt[0].line, '테이블 조명이 하나씩 꺼진다.', '막판 파산 1컷: 테이블 조명이 하나씩 꺼진다');
  eq(lt[0].sub, '4~5세트 — 손끝까지 왔던 마지막 고비.', '막판 파산 1컷 부연');
  eq(lt[1].line, '“거기까지 가고도 못 넘었네. 결국 안 되는 건 안 되는 거야.”', '막판 파산 2컷: 채권자 대사');
  eq(lt[2].line, '“한 판만… 거의 다 왔었는데…”', '막판 파산 3컷: 주인공 "한 판만… 거의 다 왔었는데…"');
  eq(lt[2].speaker, '주인공', '막판 파산 3컷 화자 = 주인공');
  eq(lt[3].line, '빈 테이블 위 마지막 패와 빚 장부만 남긴 채, 불이 꺼지고 철문이 닫힌다.', '막판 파산 4컷: 후일담');
  ok(lt[3].line.indexOf('마지막 패') >= 0 && lt[3].line.indexOf('빚 장부') >= 0 && lt[3].line.indexOf('철문') >= 0, '막판 파산 4컷: 마지막 패 · 빚 장부 · 철문');
  ['bankrupt', 'late'].forEach(function (id) {
    var ch = E.STORY[id];
    var lastHtml = E.storySceneHtml(id, ch.cuts.length - 1);
    ok(lastHtml.indexOf('data-story="retry"') >= 0 && lastHtml.indexOf('다시 도전') >= 0 && lastHtml.indexOf('data-story="home"') >= 0 && lastHtml.indexOf('첫 화면으로') >= 0,
      id + ' 엔딩 마지막 컷: 다시 도전 / 첫 화면으로');
    ok(lastHtml.indexOf('건너뛰기') >= 0, id + ' 엔딩: 건너뛰기 버튼');
  });

  /* 24-5. 모든 컷에 SVG 일러스트 + 짧은 대사(줄글 벽 금지) */
  var allOk = true, cutCount = 0;
  ['opening', 'cleared', 'bankrupt', 'late'].forEach(function (id) {
    E.STORY[id].cuts.forEach(function (c, i) {
      cutCount++;
      var h = E.storySceneHtml(id, i);
      if (h.indexOf('<svg class="story-svg"') < 0) allOk = false;
      if (!c.title || !c.line) allOk = false;
      if (c.line.length > 110) allOk = false;
    });
  });
  ok(allOk, '모든 컷(' + cutCount + '개)에 SVG 일러스트 · 제목 · 110자 이하 대사');
  eq(cutCount, 16, '전체 컷 수 = 오프닝 4 + 완주 5 + 일반 파산 3 + 막판 파산 4 = 16');

  /* 24-6. 첫 방문 자동 재생 플래그 · story 버튼 */
  eq(E.STORY_SEEN_KEY, 'holdemBettor.storySeen.v1', '스토리 열람 플래그 키');
  ok(scriptSrc.indexOf('data-act="story"') >= 0 && scriptSrc.indexOf('프롤로그 스토리 보기') >= 0, '시작 화면에 프롤로그 스토리 보기 버튼');
  ok(scriptSrc.indexOf("if (!loadStorySeen()) openStory('opening', null)") >= 0, '첫 방문(미열람)이면 오프닝 자동 재생');
  ok(scriptSrc.indexOf('data-story="retry"') >= 0 && scriptSrc.indexOf('data-story="home"') >= 0, '엔딩 마지막 컷 버튼 핸들러');
  ok(scriptSrc.indexOf("e.key === 'Enter'") >= 0 && scriptSrc.indexOf("e.key === ' '") >= 0, 'Enter·Space 키로 다음 컷');

  /* 24-7. v22 규칙·수치 보존 */
  eq(E.STAGE_FACTOR.slice(1), [0.95, 0.779, 0.646], 'v27: STAGE_FACTOR = [0.95, 0.779, 0.646]');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.DIFFICULTIES[k].hands; }), [2, 4, 6, 9], 'v22 보존: 2·4·6·9쌍');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.totalDebt(k); }), [2400, 9600, 21600, 48600], 'v25: 총 빚 2,400/9,600/21,600/48,600칩 (5세트)');
  eq(E.maxBetHands(2), 1, 'v22 보존: maxBetHands(2)=1');
  eq(E.maxBetHands(4), 2, 'v22 보존: maxBetHands(4)=2');
  eq(E.maxBetHands(6), 3, 'v22 보존: maxBetHands(6)=3');
  eq(E.maxBetHands(9), 4, 'v22 보존: maxBetHands(9)=4');
  eq(E.REPAY_GROWTH, 1.30, 'v28: 세트마다 +30% 성장률');
  eq(E.stageOdds(1, 6), 5.7, 'v27: stageOdds(1차, K=6)=5.70');
  eq(E.stageOdds(2, 4), 3.11, 'v27: stageOdds(2차, K=4)=3.11');
  eq(E.stageOdds(3, 3), 1.93, 'v27: stageOdds(3차, K=3)=1.93');

  /* 24-8. 테스트용 치트/URL 파라미터 없음 */
  ok(!/[?&](test|dev|cheat|debug|ending|story)=/.test(scriptSrc) && !/[?&](test|dev|cheat|debug|ending|story)=/.test(htmlFile), '배포 코드에 테스트용 URL 파라미터 없음');
  ok(scriptSrc.indexOf('location.search') < 0 && scriptSrc.indexOf('location.hash') < 0, '배포 코드에 URL 파라미터 분기 없음');

  /* 24-9. CSS — 스토리 오버레이 */
  ok(/\.story-root\s*\{/.test(css) && /\.story-root\[hidden\]\s*\{\s*display:\s*none/.test(css), 'CSS: .story-root · hidden');
  ok(/\.story-scene\s*\{/.test(css) && /@keyframes story-cut-in/.test(css) && /@keyframes story-cut-out/.test(css), 'CSS: 컷 페이드 전환');
  ok(/\.story-skip\s*\{/.test(css) && /\.story-actions\s*\{/.test(css) && /\.story-open\s*\{/.test(css), 'CSS: 건너뛰기 · 엔딩 버튼 · 스토리 열기 버튼');
  ok(/@keyframes lamp-die/.test(css), 'CSS: 조명 소등 애니메이션');
})();

/* ------------------------------------------- 25. v24 5세트 · 컷신 이전/다음 · 엔딩 도감 */
group('25. v24 — 5세트 전환 · 스토리 이전/다음 내비게이션 · 엔딩 도감(해금/잠금/재시청)');
(function () {
  var fs = require('fs');
  var css = fs.readFileSync(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'style.css'), 'utf8');
  var htmlFile = fs.readFileSync(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'index.html'), 'utf8');
  var scriptSrc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'script.js'), 'utf8');

  /* 25-1. 총 세트 5 · 게임당 5게임 */
  eq(E.SETS, 5, 'v24: 총 세트 수 = 5');
  eq(E.GAMES_PER_SET, 5, 'v24: 한 세트 = 5게임');
  eq(E.TOTAL_DEBT_RATIO, 0.60, 'v25: 총 빚 비율 상수 0.60 (모든 난이도 통일)');
  eq(E.TOTAL_DEBT_MIN_MULT, 1.2, 'v24: 총 빚 하한 배수 1.2 (쉬움 보정)');
  ['easy', 'normal4', 'normal', 'hell'].forEach(function (k) {
    var N = E.DIFFICULTIES[k].hands;
    var total = E.totalDebt(k);
    var sched = E.repaymentSchedule(k);
    eq(sched.length, 5, 'v24 ' + k + ': 상환표 5줄');
    eq(total, Math.round(E.maxOneWin(k) * Math.max(0.6 * N, 1.2)), 'v25 ' + k + ': 총 빚 공식 (0.6 × N)');
    ok(total > E.maxOneWin(k), 'v24 ' + k + ': 총 빚 > 1승 최대금액 (첫 판 올인 1승 존버 불가)');
    var g = E.createGame({ difficulty: k, seed: 'v24-sets-' + k, samples: 200 });
    var snap = E.snapshot(g);
    eq(snap.sets, 5, 'v24 ' + k + ': 스냅샷 sets = 5');
    eq(snap.need, sched[0], 'v24 ' + k + ': 1세트 상환액 = 상환표 첫 값');
  });
  eq(E.SETS, 5, 'v24: SETS=5 재확인');
  /* 4세트를 갚으면 다음은 5세트(마지막), 5세트를 갚으면 청산 */
  var gw = E.createGame({ difficulty: 'normal4', seed: 'v24-end', samples: 200 });
  var schedN4 = E.repaymentSchedule('normal4');
  gw.setIndex = 4; gw.gameIndex = 5; gw.stage = 4; gw.status = 'setcleared'; gw.chips = 50000;
  gw.paidTotal = schedN4[0] + schedN4[1] + schedN4[2];
  var rw = E.repaySet(gw);
  eq(rw.status, 'paid', 'v24: 4세트 상환 후 다음 세트');
  eq(gw.setIndex, 5, 'v24: 4세트 다음은 5세트');
  gw.gameIndex = 5; gw.stage = 4; gw.status = 'setcleared'; gw.chips = 50000;
  var rw2 = E.repaySet(gw);
  eq(rw2.status, 'cleared', 'v24: 5세트 상환을 마치면 청산');
  eq(gw.status, 'cleared', 'v24: 청산 상태');
  eq(gw.paidTotal, E.totalDebt('normal4'), 'v24: 5세트 동안 갚은 총액 = 총 빚');

  /* 25-2. 막판 파산 기준 4~5세트 (1~3세트는 일반 파산) */
  eq([1, 2, 3, 4, 5].map(E.endingChapterForBankrupt), ['bankrupt', 'bankrupt', 'bankrupt', 'late', 'late'], 'v24: 1~3 일반 파산 · 4~5 막판 파산');
  ok(E.STORY.cleared.kicker.indexOf('5세트 완주') >= 0, 'v24: 완주 엔딩 kicker = 5세트 완주');
  ok(E.STORY.late.cuts[0].sub.indexOf('4~5세트') >= 0, 'v24: 막판 파산 부연 = 4~5세트');
  ok(JSON.stringify(E.STORY).indexOf('10세트') < 0 && JSON.stringify(E.STORY).indexOf('9~10세트') < 0, 'v24: 스토리 데이터에 10세트 잔재 없음');

  /* 25-3. storySceneHtml — 이전 버튼/첫 컷 비활성/다음 버튼/마지막 컷 */
  ['opening', 'cleared', 'bankrupt', 'late'].forEach(function (ch) {
    var n = E.STORY[ch].cuts.length;
    var h0 = E.storySceneHtml(ch, 0);
    ok(h0.indexOf('data-story="prev"') >= 0 && h0.indexOf('← 이전') >= 0, ch + ': 0컷에 이전 버튼 존재');
    ok(/data-story="prev" disabled aria-disabled="true"/.test(h0), ch + ': 0컷 이전 버튼 비활성(첫 컷)');
    var h1 = E.storySceneHtml(ch, 1);
    ok(h1.indexOf('data-story="prev"') >= 0 && !/data-story="prev" disabled/.test(h1), ch + ': 1컷 이전 버튼 활성');
    ok(h1.indexOf('class="story-nav"') >= 0, ch + ': 하단 story-nav 영역');
    var hLast = E.storySceneHtml(ch, n - 1);
    ok(hLast.indexOf('data-story="prev"') >= 0 && !/data-story="prev" disabled/.test(hLast), ch + ': 마지막 컷에도 이전 버튼 활성');
    if (ch !== 'opening') ok(hLast.indexOf('data-story="next"') < 0, ch + ': 엔딩 마지막 컷에는 다음 버튼 없음');
  });
  var op0 = E.storySceneHtml('opening', 0);
  ok(op0.indexOf('data-story="next"') >= 0 && op0.indexOf('다음 →') >= 0, 'v24: 오프닝 1컷 다음 버튼 = 다음 →');
  ok(op0.indexOf('탭 · Enter · → 다음 · ← 이전') >= 0, 'v24: 컷 조작 힌트 (이전/다음)');
  var op3 = E.storySceneHtml('opening', 3);
  ok(op3.indexOf('시작하기 →') >= 0, 'v24: 오프닝 마지막 컷 버튼 = 시작하기 →');
  var litLast = E.storySceneHtml('bankrupt', 2);
  ok(litLast.indexOf('data-story="retry"') >= 0 && litLast.indexOf('data-story="home"') >= 0, 'v24: 게임 중 엔딩 마지막 컷 = 다시 도전 / 첫 화면으로');
  /* 도감 재시청 모드 */
  var repLast = E.storySceneHtml('cleared', 4, { difficulty: '보통', chips: 1234, paidTotal: 6400 }, { replay: true });
  ok(repLast.indexOf('data-story="back"') >= 0 && repLast.indexOf('엔딩 도감으로') >= 0, 'v24: 재시청 마지막 컷 = 엔딩 도감으로 버튼');
  ok(repLast.indexOf('data-story="retry"') < 0 && repLast.indexOf('data-story="home"') < 0, 'v24: 재시청 마지막 컷에는 다시 도전/첫 화면으로 없음');
  ok(repLast.indexOf('data-story="prev"') >= 0, 'v24: 재시청 마지막 컷에도 이전 버튼');
  var repOp3 = E.storySceneHtml('opening', 3, undefined, { replay: true });
  ok(repOp3.indexOf('도감으로 →') >= 0 && repOp3.indexOf('시작하기 →') < 0, 'v24: 프롤로그 재시청 마지막 컷 CTA = 도감으로 →');

  /* 25-4. 엔딩 도감 저장 — localStorage 왕복 */
  eq(E.ENDINGS_KEY, 'holdemBettor.endingsUnlocked.v1', 'v24: 엔딩 도감 localStorage 키');
  eq(E.ENDING_IDS, ['cleared', 'bankrupt_normal', 'bankrupt_late'], 'v24: 엔딩 ID 3종');
  eq(E.endingIdForChapter('cleared'), 'cleared', 'v24: cleared → cleared');
  eq(E.endingIdForChapter('bankrupt'), 'bankrupt_normal', 'v24: bankrupt → bankrupt_normal');
  eq(E.endingIdForChapter('late'), 'bankrupt_late', 'v24: late → bankrupt_late');
  eq(E.endingIdForChapter('opening'), null, 'v24: opening 은 저장 대상 아님');
  eq(E.normalizeUnlocked(['late-key', 'cleared', 'cleared', 'bankrupt_late']), ['cleared', 'bankrupt_late'], 'v24: 알 수 없는 ID 제거 · 중복 제거 · 정의 순서');
  eq(E.normalizeUnlocked('nope'), [], 'v24: 배열 아니면 빈 목록');
  var mem = {};
  var fakeWin = { localStorage: { getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; }, setItem: function (k, v) { mem[k] = String(v); } } };
  var hadWin = (typeof global.window !== 'undefined');
  var prevWin = global.window;
  global.window = fakeWin;
  eq(E.loadUnlockedEndings(), [], 'v24: 처음에는 해금 0개');
  eq(E.unlockEnding('bankrupt_normal'), ['bankrupt_normal'], 'v24: 일반 파산 해금');
  eq(mem[E.ENDINGS_KEY], '["bankrupt_normal"]', 'v24: localStorage 에 JSON 배열로 저장');
  eq(E.loadUnlockedEndings(), ['bankrupt_normal'], 'v24: 다시 읽어도(새로고침) 해금 유지');
  eq(E.unlockEnding('bankrupt_normal'), ['bankrupt_normal'], 'v24: 같은 엔딩 중복 해금 없음');
  eq(E.unlockEnding('nope'), ['bankrupt_normal'], 'v24: 모르는 ID는 무시');
  eq(E.unlockEnding('cleared'), ['cleared', 'bankrupt_normal'], 'v24: 완주 해금 추가');
  eq(mem[E.ENDINGS_KEY], '["cleared","bankrupt_normal"]', 'v24: 두 번째 해금도 저장');
  eq(E.endingCountText(E.loadUnlockedEndings()), '2/3', 'v24: 도감 카운트 2/3');
  mem[E.ENDINGS_KEY] = 'not-json';
  eq(E.loadUnlockedEndings(), [], 'v24: 깨진 저장값은 안전하게 빈 목록');
  if (hadWin) global.window = prevWin; else delete global.window;

  /* 25-5. endingsModalHtml — 섞인 상태(1/3) */
  var mixed = E.endingsModalHtml(['cleared']);
  ok(mixed.indexOf('엔딩 도감') >= 0 && mixed.indexOf('1/3') >= 0, 'v24 도감: 제목 · 카운트 1/3');
  ok(mixed.indexOf('data-ending="cleared"') >= 0 && mixed.indexOf('완주 엔딩') >= 0 && mixed.indexOf('다시 보기') >= 0, 'v24 도감: 해금된 완주 엔딩은 다시 보기 가능');
  ok(mixed.indexOf('“그럼 사람을 붙여 주지. 네가 신입들을 직접 가르쳐 봐.”') >= 0, 'v24 도감: 해금 엔딩은 한 줄 소개 표시');
  ok(mixed.indexOf('data-ending="bankrupt_normal"') < 0 && mixed.indexOf('data-ending="bankrupt_late"') < 0, 'v24 도감: 미해금 엔딩은 클릭 버튼 아님');
  ok(mixed.indexOf('data-locked="bankrupt_normal"') >= 0 && mixed.indexOf('data-locked="bankrupt_late"') >= 0, 'v24 도감: 미해금 엔딩 잠금 카드');
  ok(mixed.indexOf('1~3세트 파산 시 해금') >= 0 && mixed.indexOf('4~5세트 파산 시 해금') >= 0, 'v24 도감: 잠금 해금 조건 안내 (5세트 기준)');
  ok(mixed.indexOf('5세트 완주 시 해금') < 0, 'v24 도감: 해금된 완주 엔딩에는 잠금 조건 없음');
  ok(mixed.indexOf('???') >= 0 && mixed.indexOf('미해금') >= 0, 'v24 도감: 잠긴 엔딩은 ??? + 미해금');
  ok(mixed.indexOf('“소문만 거창했네. 결국 이 정도 실력이었어.”') < 0 && mixed.indexOf('“한 판만… 거의 다 왔었는데…”') < 0, 'v24 도감: 잠긴 엔딩 대사는 스포일하지 않음');
  ok(mixed.indexOf('data-ending="opening"') >= 0 && mixed.indexOf('프롤로그') >= 0 && mixed.indexOf('항상 열림') >= 0, 'v24 도감: 프롤로그는 항상 열림');
  var none = E.endingsModalHtml([]);
  ok(none.indexOf('0/3') >= 0 && none.indexOf('data-ending="cleared"') < 0 && none.indexOf('5세트 완주 시 해금') >= 0 && none.indexOf('data-ending="opening"') >= 0, 'v24 도감: 0/3 — 엔딩 전부 잠김, 프롤로그만 열림');
  var all = E.endingsModalHtml(['cleared', 'bankrupt_normal', 'bankrupt_late']);
  ok(all.indexOf('3/3') >= 0 && all.indexOf('data-locked') < 0 && all.indexOf('data-ending="cleared"') >= 0 && all.indexOf('data-ending="bankrupt_normal"') >= 0 && all.indexOf('data-ending="bankrupt_late"') >= 0, 'v24 도감: 3/3 — 모두 다시 보기 가능');

  /* 25-6. 배포 코드 배선 */
  ok(scriptSrc.indexOf('data-act="endings"') >= 0 && scriptSrc.indexOf('엔딩 도감') >= 0 && scriptSrc.indexOf('endingCountText(loadUnlockedEndings())') >= 0, 'v24: 시작 화면 엔딩 도감 버튼 + 카운트');
  ok(scriptSrc.indexOf('if (a === \'endings\') { AudioFx.click(); openEndingsModal(); return; }') >= 0, 'v24: 엔딩 도감 버튼 핸들러');
  ok(scriptSrc.indexOf('unlockEnding(id)') >= 0 && /function playEnding[\s\S]{0,200}unlockEnding/.test(scriptSrc), 'v24: 엔딩 표시 시 해금 저장');
  ok(scriptSrc.indexOf('openStoryReplay') >= 0 && scriptSrc.indexOf('data-story="back"') >= 0 && scriptSrc.indexOf('storyBackToList') >= 0, 'v24: 도감에서 재시청 · 도감으로 돌아오기');
  ok(scriptSrc.indexOf('{ replay: Story.replay }') >= 0, 'v24: 재시청 모드 컷 렌더 전달');
  ok(scriptSrc.indexOf('storyPrev()') >= 0 && scriptSrc.indexOf('storySwapTo(Story.index - 1, \'back\')') >= 0, 'v24: 이전 컷 동작');
  ok(scriptSrc.indexOf("e.key === 'ArrowLeft'") >= 0 && scriptSrc.indexOf("a === 'prev'") >= 0, 'v24: ← 키 · 이전 버튼 핸들러');
  ok(scriptSrc.indexOf('STORY_PREV_ZONE') >= 0 && scriptSrc.indexOf('e.clientX < w * STORY_PREV_ZONE') >= 0, 'v24: 화면 왼쪽 30% 탭 = 이전');
  ok(scriptSrc.indexOf("storyRoot.addEventListener('touchstart'") >= 0 && scriptSrc.indexOf("storyRoot.addEventListener('touchend'") >= 0 && scriptSrc.indexOf('Math.abs(dx) >= 48') >= 0, 'v24: 스와이프(오른쪽=이전, 왼쪽=다음)');
  ok(scriptSrc.indexOf("if (Story.chapter === 'opening' || Story.replay) { closeStory(false); return; }\n        return;") >= 0, 'v24: 엔딩 마지막 컷 씬 클릭으로 닫히지 않음(게임 중)');
  ok(scriptSrc.indexOf('1~3세트 일반 파산 · 4~5세트 막판 파산') >= 0 || scriptSrc.indexOf('1~3세트는 일반 파산 엔딩, 4~5세트는 막판 파산 엔딩') >= 0, 'v24: 도움말·규칙 파산 분기 5세트 기준');

  /* 25-7. CSS */
  ok(/\.story-nav\s*\{/.test(css) && /\.story-prev\s*\{/.test(css) && /\.story-prev\[disabled\]\s*\{[^}]*visibility:\s*hidden/.test(css), 'v24 CSS: .story-nav · .story-prev · 첫 컷 숨김');
  ok(/@keyframes story-cut-back-in/.test(css) && /@keyframes story-cut-back-out/.test(css) && /\.story-scene\.dir-back\s*\{/.test(css), 'v24 CSS: 이전 컷 역방향 전환');
  ok(/\.story-actions\.single\s*\{/.test(css) && /\.story-open\s+\.so-count\s*\{/.test(css), 'v24 CSS: 단일 버튼 행 · 도감 카운트 pill');
  ok(/\.ending-list\s*\{/.test(css) && /\.ending-card\s*\{/.test(css) && /\.ending-card\.on\s*\{/.test(css) && /\.ending-card\.locked\s*\{/.test(css) && /\.ending-go\s*\{/.test(css) && /\.ending-count\s*\{/.test(css), 'v24 CSS: 엔딩 도감 카드(해금/잠금/다시 보기/카운트)');
})();

/* ------------------------------------------- 26. v25 총 빚 60% 통일 · 캐시 v=28 */
group('26. v25 — 총 빚 60% 통일 (2,400 / 9,600 / 21,600 / 48,600칩) · 캐시 v=28');
(function () {
  var fs = require('fs');
  var htmlFile = fs.readFileSync(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'index.html'), 'utf8');
  var scriptSrc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'script.js'), 'utf8');

  eq(E.TOTAL_DEBT_RATIO, 0.60, 'v25: 모든 난이도 총 빚 비율 0.60 통일');
  eq(E.TOTAL_DEBT_MIN_MULT, 1.2, 'v25: 총 빚 하한 1.2 유지 (쉬움 0.6×2=1.2 와 동일)');
  eq(E.SETS, 5, 'v25: 총 세트 5 유지');
  eq(E.GAMES_PER_SET, 5, 'v25: 한 세트 5게임 유지');
  eq(E.REPAY_GROWTH, 1.30, 'v28: 세트마다 +30% 성장률 (v25 +20%에서 변경)');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.DIFFICULTIES[k].hands; }), [2, 4, 6, 9], 'v25: 쌍 수 2·4·6·9 유지');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.totalDebt(k); }), [2400, 9600, 21600, 48600],
    'v25: 총 빚 쉬움 2,400 · 보통 9,600 · 어려움 21,600 · 매우 어려움 48,600칩');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.totalDebt(k); }),
    E.DIFFICULTY_KEYS.map(function (k) { var N = E.DIFFICULTIES[k].hands; return 600 * N * N; }),
    'v25: 총 빚 = 600 × N² (v22 10세트 총 빚의 60%)');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.totalDebt(k) / E.maxOneWin(k); }), [1.2, 2.4, 3.6, 5.4],
    'v25: 총 빚 / 1승 최대금액 = 0.6 × N = 1.2 / 2.4 / 3.6 / 5.4');
  eq(E.repaymentSchedule('easy'), [265, 345, 450, 585, 755], 'v28 쉬움 상환표 (+30%)');
  eq(E.repaymentSchedule('normal4'), [1060, 1380, 1795, 2330, 3035], 'v28 보통 상환표 (+30%)');
  eq(E.repaymentSchedule('normal'), [2390, 3105, 4035, 5250, 6820], 'v28 어려움 상환표 (+30%)');
  eq(E.repaymentSchedule('hell'), [5375, 6985, 9085, 11805, 15350], 'v28 매우 어려움 상환표 (+30%)');
  E.DIFFICULTY_KEYS.forEach(function (k) {
    var sched = E.repaymentSchedule(k);
    var total = E.totalDebt(k);
    eq(sched.length, 5, 'v25 ' + k + ': 상환표 5세트');
    eq(sched.reduce(function (a, b) { return a + b; }, 0), total, 'v25 ' + k + ': 상환표 합계 = 총 빚');
    ok(total > E.maxOneWin(k), 'v25 ' + k + ': 총 빚 > 1승 최대금액 (D 전략 0% 조건)');
    ok(sched[4] >= sched[0] * 2, 'v25 ' + k + ': 마지막 세트 ≥ 첫 세트 ×2');
    eq(E.repaymentForSet(1, k), sched[0], 'v25 ' + k + ': 1세트 상환액 = 상환표 첫 값');
    eq(E.repaymentForSet(5, k), sched[4], 'v25 ' + k + ': 5세트 상환액 = 상환표 마지막 값');
  });

  /* v24 기능은 그대로 */
  eq([1, 2, 3, 4, 5].map(E.endingChapterForBankrupt), ['bankrupt', 'bankrupt', 'bankrupt', 'late', 'late'], 'v25 보존: 4~5세트 막판 파산');
  eq(E.ENDINGS_KEY, 'holdemBettor.endingsUnlocked.v1', 'v25 보존: 엔딩 도감 키');
  eq(E.STAGE_FACTOR.slice(1), [0.95, 0.779, 0.646], 'v27: 단계 계수');

  /* 문구·캐시 v=28 */
  ok(scriptSrc.indexOf('1인용 홀덤 — 사기라며? 그럼 혼자 해 봐 (5세트 빚 상환) v28') >= 0, 'v28: script.js 헤더 버전 v28');
  ok(scriptSrc.indexOf('v25: 총 빚 비율을 모든 난이도 60%로 통일') >= 0, 'v25: script.js 변경 주석');
  ok(scriptSrc.indexOf('max(0.6 × N, 1.2)') >= 0, 'v25: 도움말 공식 max(0.6 × N, 1.2)');
  ok(htmlFile.indexOf('style.css?v=29') >= 0 && htmlFile.indexOf('script.js?v=29') >= 0, 'v25: index.html 캐시 ?v=29');
  ok(htmlFile.indexOf('총 빚 2,400~48,600칩') >= 0, 'v25: index.html 메타 설명 총 빚 범위 2,400~48,600칩');
})();

/* ------------------------------------------- 27. v26 스토리 대사 전면 개편 · 캐시 v=28 */
group('27. v26 — 스토리 대사 전면 개편(오프닝 4 · 완주 5 · 일반 파산 3 · 막판 파산 4) · 캐시 v=28');
(function () {
  var fs = require('fs');
  var htmlFile = fs.readFileSync(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'index.html'), 'utf8');
  var scriptSrc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'holdem-bettor', 'script.js'), 'utf8');

  /* 27-1. 확정 대사 그대로 */
  var op = E.STORY.opening.cuts;
  eq(op.map(function (c) { return c.art + '|' + c.title + '|' + c.speaker; }), [
    'broke|빈털터리|내레이션', 'slam|적반하장|주인공', 'deal|채권자의 제안|채권자', 'debt|마감 조건|채권자'
  ], 'v26 오프닝 4컷 구성');
  eq(op.map(function (c) { return c.line; }), [
    '“돈 벌 수 있다”며 큰소리치고 빌린 돈으로 올인했다.',
    '“이건 사기야! 확률상 이건 말도 안 돼!”',
    '“그럼 네가 직접 패를 돌리며 증명해 봐.”',
    '“5세트. 세트마다 30%씩 붙는다. 이 정도도 못 넘기면 다 변명인 줄 알아.”'
  ], 'v26 오프닝 4컷 대사');
  eq(op.map(function (c) { return c.sub || ''; }), [
    '손에 남은 건 빈 지갑과 밀린 빚뿐이다.',
    '테이블을 내리치며 잃은 돈을 남 탓하기 시작했다.',
    '직접 카드를 나누고 이길 패를 골라 거는 1인용 홀덤.',
    '사기라며 우긴 대가. 이제 실력으로 보여 줄 차례다.'
  ], 'v26 오프닝 4컷 부연');
  ok(op[3].debt === true && op[3].cta === '시작하기 →', 'v26 오프닝 4컷: debt · cta 유지');

  var cl = E.STORY.cleared.cuts;
  eq(cl.length, 5, 'v26 완주 엔딩 = 5컷');
  eq(cl.map(function (c) { return c.art + '|' + c.title + '|' + c.speaker; }), [
    'casino-question|소문|채권자', 'mit|백오프|채권자', 'idea|거래|채권자', 'walk-away|퇴장|내레이션', 'dawn|새벽|내레이션'
  ], 'v26 완주 엔딩 5컷 구성');
  eq(cl.map(function (c) { return c.line; }), [
    '“MIT 출신이라는 소문이 있던데, 진짜였나.”',
    '“카지노에서 쫓겨나서 못 들어간다더니.”',
    '“그럼 사람을 붙여 주지. 네가 신입들을 직접 가르쳐 봐. 그걸로 빚을 갚아. 마지막 기회야.”',
    '채권자가 어둠 속으로 물러난다. 이 판은 증명일 뿐, 진짜 거래는 이제부터다.',
    '새벽. 주인공이 낡은 카드 덱을 쥔 채 신입 앞에 선다.'
  ], 'v26 완주 엔딩 5컷 대사');
  eq(cl[4].sub, '이제는 가르치는 쪽이다. 다음 무대는 정식 카지노.', 'v26 완주 5컷 부연');
  ok(cl[4].summary === true && cl[4].mit === true && cl[4].final === true, 'v26 완주 5컷: summary · mit · final');
  ok(cl[4].sub.indexOf('MIT 블랙잭의 시작') < 0, 'v26 완주 5컷: "MIT 블랙잭의 시작" 아님');

  var bk = E.STORY.bankrupt.cuts;
  eq(bk.map(function (c) { return c.art + '|' + c.title + '|' + c.speaker; }), [
    'lights-out|소등|내레이션', 'creditor-cold|한마디|채권자', 'steel-door|후일담|내레이션'
  ], 'v26 일반 파산 3컷 구성');
  eq(bk.map(function (c) { return c.line; }), [
    '테이블 조명이 하나씩 꺼진다.',
    '“소문만 거창했네. 결국 이 정도 실력이었어.”',
    '주인공은 채권자 일행에게 끌려가고, 지하 철문이 쿵— 닫힌다.'
  ], 'v26 일반 파산 3컷 대사');
  eq(bk[0].sub, '변명할 틈도 없이 판이 끝났다.', 'v26 일반 파산 1컷 부연');
  ok(bk[2].final === true, 'v26 일반 파산 3컷: final');

  var lt = E.STORY.late.cuts;
  eq(lt.map(function (c) { return c.art + '|' + c.title + '|' + c.speaker; }), [
    'lights-out|소등|내레이션', 'creditor-cold|한마디|채권자', 'dragged|끌려가며|주인공', 'empty-table|후일담|내레이션'
  ], 'v26 막판 파산 4컷 구성');
  eq(lt.map(function (c) { return c.line; }), [
    '테이블 조명이 하나씩 꺼진다.',
    '“거기까지 가고도 못 넘었네. 결국 안 되는 건 안 되는 거야.”',
    '“한 판만… 거의 다 왔었는데…”',
    '빈 테이블 위 마지막 패와 빚 장부만 남긴 채, 불이 꺼지고 철문이 닫힌다.'
  ], 'v26 막판 파산 4컷 대사');
  eq(lt[0].sub, '4~5세트 — 손끝까지 왔던 마지막 고비.', 'v26 막판 파산 1컷 부연');
  ok(lt[3].final === true, 'v26 막판 파산 4컷: final');

  /* 27-2. 엔딩 도감 한 줄 소개 */
  eq(E.PROLOGUE_DEF.sub, '“그럼 네가 직접 패를 돌리며 증명해 봐.”', 'v26 프롤로그 도감 소개');
  eq(E.endingDef('cleared').sub, '“그럼 사람을 붙여 주지. 네가 신입들을 직접 가르쳐 봐.”', 'v26 완주 엔딩 도감 소개');
  eq(E.endingDef('bankrupt_normal').sub, '“소문만 거창했네. 결국 이 정도 실력이었어.”', 'v26 일반 파산 도감 소개');
  eq(E.endingDef('bankrupt_late').sub, '“한 판만… 거의 다 왔었는데…”', 'v26 막판 파산 도감 소개');

  /* 27-3. 옛 대사 잔재 없음 */
  ['오늘부터 시작이야', '신입 키워서 빚 갚아라', '인정할게', 'MIT 블랙잭의 시작', '어디 해 봐. 너 혼자서', '이거 사기 도박이야', '결국 너의 실력이네', '거의 다 왔었는데…”'].forEach(function (old, idx) {
    if (idx === 7) return; /* 막판 파산 3컷에 "거의 다 왔었는데"는 새 대사에도 포함 */
    ok(JSON.stringify(E.STORY).indexOf(old) < 0, 'v26: 옛 대사 잔재 없음 — ' + old);
  });
  ok(scriptSrc.indexOf('MIT 블랙잭의 시작') < 0, 'v26: script.js에 "MIT 블랙잭의 시작" 없음');
  ok(scriptSrc.indexOf('“오늘부터 시작이야. 신입 키워서 빚 갚아라.”') < 0, 'v26: script.js에 옛 완주 도감 소개 없음');

  /* 27-4. 컷 렌더 확인 */
  var clLast = E.storySceneHtml('cleared', 4, { difficulty: '보통', chips: 5000, paidTotal: 9600 }, { replay: true });
  ok(clLast.indexOf('5 / 5') >= 0 && clLast.indexOf('data-story="back"') >= 0, 'v26: 완주 5 / 5 · 재시청 도감으로');
  ok(clLast.indexOf('MIT 블랙잭 →') >= 0, 'v26: 완주 마지막 컷 MIT 블랙잭 링크');
  var op3 = E.storySceneHtml('opening', 3);
  ok(op3.indexOf('4 / 4') >= 0 && op3.indexOf('시작하기 →') >= 0, 'v26: 오프닝 4 / 4 · 시작하기 →');
  ok(op3.indexOf('2,400칩') >= 0 && op3.indexOf('48,600칩') >= 0, 'v26: 오프닝 빚 금액 표 유지');

  /* 27-5. 캐시·헤더 v26 */
  ok(scriptSrc.indexOf('1인용 홀덤 — 사기라며? 그럼 혼자 해 봐 (5세트 빚 상환) v28') >= 0, 'v28: script.js 헤더 버전 v28');
  ok(scriptSrc.indexOf('v26: 스토리 대사 전면 개편') >= 0, 'v26: script.js 변경 주석');
  ok(htmlFile.indexOf('style.css?v=29') >= 0 && htmlFile.indexOf('script.js?v=29') >= 0, 'v27: index.html 캐시 ?v=29');
  ok(!/\?v=25/.test(htmlFile), 'v26: index.html에 ?v=25 잔재 없음');
})();

/* ------------------------------------------- 28. v27 전체 배율 ×0.95 · 빚은 v25 고정 · 상환표 v28(+30%) · 캐시 v=28 */
group('28. v27 — 전체 배율 ×0.95 (단계 계수 0.95/0.779/0.646) · 총 빚 고정 (2,400/9,600/21,600/48,600) · 상환표 v28(+30%) · 캐시 v=28');
(function () {
  var fs = require('fs');
  var dir = path.join(__dirname, '..', 'docs', 'holdem-bettor');
  var htmlFile = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  var scriptSrc = fs.readFileSync(path.join(dir, 'script.js'), 'utf8');

  /* 28-1. 기본 계수 × 0.95 = v27 계수, 정수 1/10000 표 */
  eq(E.PAYOUT_SCALE, 0.95, 'v27: PAYOUT_SCALE = 0.95');
  eq(E.BASE_STAGE_FACTOR, [0, 1.00, 0.82, 0.68], 'v27: 기본 계수 [0, 1.00, 0.82, 0.68]');
  eq(E.STAGE_FACTOR, [0, 0.95, 0.779, 0.646], 'v27: STAGE_FACTOR = [0, 0.95, 0.779, 0.646]');
  eq(E.STAGE_FACTOR_BP, [0, 9500, 7790, 6460], 'v27: STAGE_FACTOR_BP = [0, 9500, 7790, 6460]');
  ok(typeof E.STAGE_FACTOR_PCT === 'undefined', 'v27: 옛 백분율 표(STAGE_FACTOR_PCT) 제거');

  /* 28-2. 핵심 예시 배율 (before → after) */
  eq(E.oddsTableForK(2), [1.9, 1.55, 1.29], 'v27: K=2 → 1차 ×1.90 · 2차 ×1.55 · 3차 ×1.29');
  eq(E.oddsTableForK(3), [2.85, 2.33, 1.93], 'v27: K=3 → ×2.85 · ×2.33 · ×1.93');
  eq(E.oddsTableForK(4), [3.8, 3.11, 2.58], 'v27: K=4 → ×3.80 · ×3.11 · ×2.58');
  eq(E.oddsTableForK(6), [5.7, 4.67, 3.87], 'v27: K=6 → ×5.70 · ×4.67 · ×3.87');
  eq(E.oddsTableForK(9), [8.55, 7.01, 5.81], 'v27: K=9 → ×8.55 · ×7.01 · ×5.81');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.stageOdds(1, E.DIFFICULTIES[k].hands); }), [1.9, 3.8, 5.7, 8.55],
    'v27: 1차 배율 쉬움 ×1.90 · 보통 ×3.80 · 어려움 ×5.70 · 매우 어려움 ×8.55');
  /* 내림 확인 — 반올림이면 4×0.779=3.116→3.12가 되지만 3.11이어야 한다 */
  eq(E.stageOdds(2, 4), 3.11, 'v27: 내림 확인 — 2차 K=4 = 3.11 (3.116 반올림 금지)');
  eq(E.stageOdds(3, 4), 2.58, 'v27: 내림 확인 — 3차 K=4 = 2.58 (2.584)');
  eq(E.stageOdds(2, 9), 7.01, 'v27: 내림 확인 — 2차 K=9 = 7.01 (7.011)');
  /* 모든 K·단계: 정확히 floor(K × BP / 100) / 100 · 배율 < K */
  var exactAll = true;
  for (var k = 2; k <= 9; k++) for (var s = 1; s <= 3; s++) {
    var expect = Math.floor(k * E.STAGE_FACTOR_BP[s] / 100) / 100;
    if (E.stageOdds(s, k) !== expect) exactAll = false;
    if (!(E.stageOdds(s, k) < k)) exactAll = false;
  }
  ok(exactAll, 'v27: 모든 K·단계에서 정수 연산 내림값과 일치 · 배율 < K');

  /* 28-3. 빚은 v25 확정값 그대로 — ×0.95 조정 전 1차 배율 N에 고정 */
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.DIFFICULTIES[k].hands; }), [2, 4, 6, 9], 'v27: 쌍 수 2·4·6·9');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.maxOneWin(k); }), [2000, 4000, 6000, 9000],
    'v27: maxOneWin은 조정 전 1차 배율 N 기준 (1,000 × N = 2,000/4,000/6,000/9,000)');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.totalDebt(k); }), [2400, 9600, 21600, 48600],
    'v27: 총 빚 v25 값 유지 — 2,400 / 9,600 / 21,600 / 48,600칩');
  E.DIFFICULTY_KEYS.forEach(function (k) {
    var N = E.DIFFICULTIES[k].hands;
    eq(E.totalDebt(k), 600 * N * N, 'v27 ' + k + ': 총 빚 = 600 × N² = ' + (600 * N * N) + ' (×0.95로 줄지 않음)');
    ok(E.totalDebt(k) > E.maxOneWin(k), 'v27 ' + k + ': 총 빚 > 1승 최대금액 (존버 0% 조건 유지)');
  });
  eq(E.repaymentSchedule('easy'), [265, 345, 450, 585, 755], 'v28: 쉬움 상환표 (+30%)');
  eq(E.repaymentSchedule('normal4'), [1060, 1380, 1795, 2330, 3035], 'v28: 보통 상환표 (+30%)');
  eq(E.repaymentSchedule('normal'), [2390, 3105, 4035, 5250, 6820], 'v28: 어려움 상환표 (+30%)');
  eq(E.repaymentSchedule('hell'), [5375, 6985, 9085, 11805, 15350], 'v28: 매우 어려움 상환표 (+30%)');

  /* 28-4. UI·도움말 문구 · 캐시 v=28 */
  eq(E.fmtFactorTable(), '1차(프리플랍) ×0.95 · 2차(플랍) ×0.779 · 3차(턴) ×0.646', 'v27: 단계 계수 표기 (×0.95 / ×0.779 / ×0.646)');
  eq(E.fmtOddsExampleTable(),
    'K=2 ×1.90 · ×1.55 · ×1.29 / K=3 ×2.85 · ×2.33 · ×1.93 / K=4 ×3.80 · ×3.11 · ×2.58 / K=6 ×5.70 · ×4.67 · ×3.87 / K=9 ×8.55 · ×7.01 · ×5.81',
    'v27: K별 예시 배율표');
  ok(scriptSrc.indexOf('기본 ×1.00/×0.82/×0.68에 전체 ×0.95 적용') >= 0, 'v27: 시작 화면에 기본 계수 × 0.95 안내');
  ok(htmlFile.indexOf('1차 0.95 · 2차 0.779 · 3차 0.646') >= 0, 'v27: index.html 메타 설명 계수 갱신');
  ok(scriptSrc.indexOf('v27: 전체 배율 ×0.95') >= 0, 'v27: script.js 변경 주석');
  ok(/style\.css\?v=29/.test(htmlFile) && /script\.js\?v=29/.test(htmlFile), 'v27: index.html 캐시 ?v=29');
  ok(scriptSrc.indexOf('1인용 홀덤 — 사기라며? 그럼 혼자 해 봐 (5세트 빚 상환) v28') >= 0, 'v28: script.js 헤더 v28');

  /* 28-5. v26 스토리·컷 수·엔딩 도감·5세트 규칙 불변 */
  eq(E.SETS, 5, 'v27: 5세트 유지');
  eq(E.STORY.opening.cuts.length, 4, 'v27: 오프닝 4컷 유지 (v26)');
  eq(E.STORY.cleared.cuts.length, 5, 'v27: 완주 5컷 유지 (v26)');
  eq(E.STORY.bankrupt.cuts.length, 3, 'v27: 일반 파산 3컷 유지 (v26)');
  eq(E.STORY.late.cuts.length, 4, 'v27: 막판 파산 4컷 유지 (v26)');
})();

/* ------------------------------------------- 29. v28 세트당 빚 증가율 +30% (총 빚·배율·스토리 구조 유지) */
group('29. v28 — 세트당 빚 증가율 +20% → +30% (등비 1.3배, 총 빚 2,400/9,600/21,600/48,600 고정) · 캐시 v=28');
(function () {
  var fs = require('fs');
  var dir = path.join(__dirname, '..', 'docs', 'holdem-bettor');
  var htmlFile = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  var scriptSrc = fs.readFileSync(path.join(dir, 'script.js'), 'utf8');

  /* 29-1. 성장률 1.30 · 등비 합 */
  eq(E.REPAY_GROWTH, 1.30, 'v28: REPAY_GROWTH = 1.30 (세트마다 +30%)');
  ok(Math.abs(E.geomSum(5, 1.3) - 9.0431) < 1e-9, 'v28: Σ 1.3^i (i=0..4) = 9.0431');
  ok(E.geomSum(5, 1.3) > E.geomSum(5, 1.2), 'v28: 1.3 등비합 > 1.2 등비합 (후반 세트 가중↑)');

  /* 29-2. 5세트 상환표 — 세트당 +30%, 5칩 단위, 마지막 세트 잔차 보정, 합계 = 총 빚 */
  eq(E.repaymentSchedule('easy'), [265, 345, 450, 585, 755], 'v28 쉬움(2쌍) 상환표');
  eq(E.repaymentSchedule('normal4'), [1060, 1380, 1795, 2330, 3035], 'v28 보통(4쌍) 상환표');
  eq(E.repaymentSchedule('normal'), [2390, 3105, 4035, 5250, 6820], 'v28 어려움(6쌍) 상환표');
  eq(E.repaymentSchedule('hell'), [5375, 6985, 9085, 11805, 15350], 'v28 매우 어려움(9쌍) 상환표');

  /* 29-3. 총 빚은 v25/v27 값 그대로 */
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.totalDebt(k); }), [2400, 9600, 21600, 48600],
    'v28: 총 빚 2,400 / 9,600 / 21,600 / 48,600칩 유지');
  eq(E.DIFFICULTY_KEYS.map(function (k) { return E.maxOneWin(k); }), [2000, 4000, 6000, 9000],
    'v28: 1승 최대금액 기준액 2,000/4,000/6,000/9,000칩 유지');
  E.DIFFICULTY_KEYS.forEach(function (k) {
    var sched = E.repaymentSchedule(k);
    var total = E.totalDebt(k);
    var N = E.DIFFICULTIES[k].hands;
    eq(total, 600 * N * N, 'v28 ' + k + ': 총 빚 = 600 × N² = ' + (600 * N * N) + ' 유지');
    eq(sched.length, 5, 'v28 ' + k + ': 상환표 5세트');
    eq(sched.reduce(function (a, b) { return a + b; }, 0), total, 'v28 ' + k + ': 5세트 합계 = 총 빚 (정확히 일치)');
    ok(sched.every(function (v) { return v % 5 === 0; }), 'v28 ' + k + ': 모든 세트 5칩 단위');
    var near = true, inc = true;
    for (var i = 1; i < sched.length; i++) if (sched[i] <= sched[i - 1]) inc = false;
    for (var j = 1; j <= 3; j++) {
      var ratio = sched[j] / sched[j - 1];
      if (ratio < 1.27 || ratio > 1.33) near = false;
    }
    ok(inc, 'v28 ' + k + ': 세트가 올라갈수록 상환액 증가');
    ok(near, 'v28 ' + k + ': 2~4세트 상환액 증가율 약 +30% (등비 1.3배)');
    ok(sched[4] > sched[0] * 2.5, 'v28 ' + k + ': 마지막 세트 > 첫 세트 ×2.5 (' + (sched[4] / sched[0]).toFixed(2) + '배)');
    ok(total > E.maxOneWin(k), 'v28 ' + k + ': 총 빚 > 1승 최대금액 (존버 0% 조건 유지)');
    eq(E.repaymentForSet(1, k), sched[0], 'v28 ' + k + ': 1세트 상환액');
    eq(E.repaymentForSet(5, k), sched[4], 'v28 ' + k + ': 5세트 상환액');
  });

  /* 29-4. +30% 문구 — 도움말·오프닝 대사·도장 */
  ok(scriptSrc.indexOf('세트마다 <b>30%씩</b> 커지게 나눕니다(등비 1.3배') >= 0, 'v28: 시작 화면 규칙 +30%·등비 1.3배');
  ok(scriptSrc.indexOf('세트마다 <b>30%씩</b> 커지게 5세트에 나눕니다') >= 0, 'v28: 도움말 +30%');
  eq(E.STORY.opening.cuts[3].line, '“5세트. 세트마다 30%씩 붙는다. 이 정도도 못 넘기면 다 변명인 줄 알아.”', 'v28: 오프닝 4컷 마감 조건 대사 (+30%)');
  ok(E.storySceneHtml('opening', 3).indexOf('+30%') >= 0, 'v28: 오프닝 4컷 SVG 도장 +30%');
  ok(E.storySceneHtml('opening', 3).indexOf('+20%') < 0, 'v28: 오프닝 4컷 SVG에 +20% 잔재 없음');
  ok(E.fmtDebtScheduleTable().indexOf('쉬움(2쌍) 265 → 345 → 450 → 585 → 755 (총 2,400칩)') >= 0 &&
     E.fmtDebtScheduleTable().indexOf('보통(4쌍) 1,060 → 1,380 → 1,795 → 2,330 → 3,035 (총 9,600칩)') >= 0 &&
     E.fmtDebtScheduleTable().indexOf('어려움(6쌍) 2,390 → 3,105 → 4,035 → 5,250 → 6,820 (총 21,600칩)') >= 0 &&
     E.fmtDebtScheduleTable().indexOf('매우 어려움(9쌍) 5,375 → 6,985 → 9,085 → 11,805 → 15,350 (총 48,600칩)') >= 0,
    'v28: 상환표 표시 함수가 새 5세트 상환액과 총액을 표시');
  ok(htmlFile.indexOf('세트마다 +30%') >= 0, 'v28: index.html 메타 설명 세트마다 +30%');

  /* 29-5. v27 배율·v26 스토리 구조·기능 불변 */
  eq(E.STAGE_FACTOR, [0, 0.95, 0.779, 0.646], 'v28: v27 단계 계수 불변');
  eq(E.STAGE_FACTOR_BP, [0, 9500, 7790, 6460], 'v28: v27 정수 계수 불변');
  eq(E.PAYOUT_SCALE, 0.95, 'v28: PAYOUT_SCALE 0.95 불변');
  eq(E.stageOdds(1, 2), 1.9, 'v28: 1차 쉬움 ×1.90 불변');
  eq(E.stageOdds(2, 4), 3.11, 'v28: 2차 K=4 ×3.11 불변');
  eq(E.stageOdds(3, 3), 1.93, 'v28: 3차 K=3 ×1.93 불변');
  eq(E.STORY.opening.cuts.length, 4, 'v28: 오프닝 4컷 구조 유지');
  eq(E.STORY.cleared.cuts.length, 5, 'v28: 완주 5컷 구조 유지');
  eq(E.STORY.bankrupt.cuts.length, 3, 'v28: 일반 파산 3컷 구조 유지');
  eq(E.STORY.late.cuts.length, 4, 'v28: 막판 파산 4컷 구조 유지');
  eq(E.STORY.cleared.cuts[4].sub, '이제는 가르치는 쪽이다. 다음 무대는 정식 카지노.', 'v28: 완주 5컷 부연 유지');
  eq(E.STORY.late.cuts[2].line, '“한 판만… 거의 다 왔었는데…”', 'v28: 막판 파산 3컷 대사 유지');
  eq(E.ENDINGS_KEY, 'holdemBettor.endingsUnlocked.v1', 'v28: 엔딩 도감 키 유지');
  eq(E.SETS, 5, 'v28: 5세트 유지');
  eq(E.GAMES_PER_SET, 5, 'v28: 세트당 5게임 유지');
  ok(/style\.css\?v=29/.test(htmlFile) && /script\.js\?v=29/.test(htmlFile), 'v28: index.html 캐시 ?v=29');
  ok(scriptSrc.indexOf('1인용 홀덤 — 사기라며? 그럼 혼자 해 봐 (5세트 빚 상환) v28') >= 0, 'v28: script.js 헤더 v28');
  ok(scriptSrc.indexOf('v28: 세트당 빚 증가율 +20% → +30%') >= 0, 'v28: script.js 변경 주석');
})();

/* ------------------------------------------------------------ 요약 */
console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — 통과 ' + pass + ' / 실패 ' + fail);
if (fail) {
  console.log('\n실패 목록:');
  failures.forEach(function (f) { console.log(' - ' + f); });
  process.exit(1);
}
