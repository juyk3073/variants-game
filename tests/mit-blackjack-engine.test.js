/* MIT BLACKJACK — 엔진 단위 테스트
 * 실행: node tests/mit-blackjack-engine.test.js
 *
 *  슈 · Hi-Lo · 컷 카드 · 기본전략 · 블랙잭 3:2 · 더블/스플릿/인슈어런스/항복
 *  S17 · v2 Heat(스포터 냉각·빅 플레이어) · 백오프 · 뱅크롤 · 목표 $30,000 · 4/6/8덱 시뮬 비교
 */
'use strict';

var path = require('path');
var MITB = require(path.join(__dirname, '..', 'docs', 'mit-blackjack', 'engine.js'));
var SIM = require(path.join(__dirname, 'mit-blackjack-sim.js'));

var pass = 0, fail = 0, failures = [];

function ok(cond, label) {
  if (cond) pass++;
  else { fail++; failures.push(label); }
}
function eq(a, b, label) {
  ok(a === b, label + ' (기대 ' + b + ', 실제 ' + a + ')');
}
function near(a, b, tol, label) {
  ok(Math.abs(a - b) <= tol, label + ' (기대 ' + b + '±' + tol + ', 실제 ' + a + ')');
}
function C(r, s) { return MITB.makeCard(r, s); }

function shoeWith(decks, cards) {
  var s = new MITB.Shoe(decks, { rng: MITB.makeRng(1) });
  s.load(cards);
  return s;
}

/* ── 1. 슈 구성과 셔플 ─────────────────────────────── */
(function () {
  [4, 6, 8].forEach(function (d) {
    var shoe = new MITB.Shoe(d, { rng: MITB.makeRng(d) });
    eq(shoe.total, d * 52, d + '덱 슈 전체 장수');
    eq(shoe.remaining(), d * 52, d + '덱 슈 초기 장수');
    var count = {};
    var copy = shoe.cards.slice();
    copy.forEach(function (c) { count[c.r + c.s] = (count[c.r + c.s] || 0) + 1; });
    var uniq = Object.keys(count);
    eq(uniq.length, 52, d + '덱 슈 카드 종류 52');
    var allFour = uniq.every(function (k) { return count[k] === d; });
    ok(allFour, d + '덱 슈 모든 카드가 덱 수만큼');
    var aces = copy.filter(function (c) { return c.r === 'A'; }).length;
    eq(aces, d * 4, d + '덱 슈 에이스 ' + (d * 4) + '장');
  });
})();

(function () {
  var shoe = new MITB.Shoe(4, { rng: MITB.makeRng(7) });
  var first = shoe.cards.slice(0, 10).map(function (c) { return c.r + c.s; }).join(',');
  shoe.build();
  var second = shoe.cards.slice(0, 10).map(function (c) { return c.r + c.s; }).join(',');
  ok(first !== second, '셔플하면 카드 순서가 바뀐다');
  eq(shoe.remaining(), 208, '셔플 후에도 208장');
  eq(shoe.runningCount, 0, '셔플 후 러닝 카운트 0');
  eq(shoe.dealtCount, 0, '셔플 후 딜 카운트 0');
  eq(shoe.shuffles, 2, '셔플 횟수 누적');
})();

/* ── 2. Hi-Lo ──────────────────────────────────────── */
(function () {
  ['2', '3', '4', '5', '6'].forEach(function (r) { eq(MITB.hiLo(C(r, 'S')), 1, 'Hi-Lo ' + r + ' = +1'); });
  ['7', '8', '9'].forEach(function (r) { eq(MITB.hiLo(C(r, 'H')), 0, 'Hi-Lo ' + r + ' = 0'); });
  ['10', 'J', 'Q', 'K', 'A'].forEach(function (r) { eq(MITB.hiLo(C(r, 'D')), -1, 'Hi-Lo ' + r + ' = -1'); });
})();

(function () {
  var shoe = new MITB.Shoe(4, { rng: MITB.makeRng(3) });
  shoe.load([C('A', 'S'), C('K', 'H'), C('5', 'D'), C('2', 'C')]);
  eq(shoe.deal().r, 'A', '로드한 순서대로 딜');
  eq(shoe.runningCount, -1, 'A → RC -1');
  shoe.deal();
  eq(shoe.runningCount, -2, 'K → RC -2');
  shoe.deal();
  eq(shoe.runningCount, -1, '5 → RC -1');
  shoe.deal();
  eq(shoe.runningCount, 0, '2 → RC 0');
})();

(function () {
  var shoe = new MITB.Shoe(4, { rng: MITB.makeRng(4) });
  while (shoe.remaining() > 0) shoe.deal();
  eq(shoe.runningCount, 0, '4덱 전체를 다 세면 RC 0');
  var shoe8 = new MITB.Shoe(8, { rng: MITB.makeRng(5) });
  while (shoe8.remaining() > 0) shoe8.deal();
  eq(shoe8.runningCount, 0, '8덱 전체를 다 세면 RC 0');
})();

/* ── 3. 트루 카운트 ───────────────────────────────── */
(function () {
  eq(MITB.trueCount(6, 3), 2, 'RC 6 / 3덱 = TC +2');
  eq(MITB.trueCount(7, 3), 2, 'RC 7 / 3덱 = TC +2 (절삭)');
  eq(MITB.trueCount(-5, 2), -2, 'RC -5 / 2덱 = TC -2 (0 방향 절삭)');
  eq(MITB.trueCount(5, 0.1), 10, '남은 덱 0.5 하한');
  eq(MITB.trueCount(0, 4), 0, 'RC 0 = TC 0');
})();

/* ── 4. 컷 카드 75% ───────────────────────────────── */
(function () {
  var shoe = new MITB.Shoe(4, { rng: MITB.makeRng(11) });
  eq(shoe.cutDepth(), 156, '4덱 컷 카드 75% = 156장');
  while (shoe.dealtCount < 155) shoe.deal();
  ok(!shoe.cutReached(), '155장 딜 시점에는 아직 셔플 아님');
  shoe.deal();
  ok(shoe.cutReached(), '156장 딜 시점에 컷 카드 도달');
  near(shoe.progress(), 0.75, 0.001, '진행률 75%');

  var s6 = new MITB.Shoe(6, { rng: MITB.makeRng(12) });
  eq(s6.cutDepth(), 234, '6덱 컷 카드 = 234장');
  var s8 = new MITB.Shoe(8, { rng: MITB.makeRng(13) });
  eq(s8.cutDepth(), 312, '8덱 컷 카드 = 312장');
})();

/* ── 5. 카드 값 ───────────────────────────────────── */
(function () {
  eq(MITB.handValue([C('A', 'S'), C('K', 'H')]).total, 21, 'A+K = 21');
  ok(MITB.handValue([C('A', 'S'), C('A', 'H')]).soft, 'A+A 는 소프트');
  eq(MITB.handValue([C('A', 'S'), C('A', 'H'), C('9', 'D')]).total, 21, 'A,A,9 = 21');
  eq(MITB.handValue([C('A', 'S'), C('A', 'H'), C('A', 'D'), C('8', 'C')]).total, 21, 'A,A,A,8 = 21');
  eq(MITB.handValue([C('K', 'S'), C('Q', 'H'), C('5', 'D')]).total, 25, 'K,Q,5 = 25');
  ok(!MITB.handValue([C('K', 'S'), C('Q', 'H'), C('5', 'D')]).soft, '버스트는 소프트 아님');
})();

/* ── 6. 기본 전략 ─────────────────────────────────── */
(function () {
  function bs(cards, up, opts) { return MITB.basicStrategy(cards, up, opts || {}); }
  var open = { canDouble: true, canSplit: true, canSurrender: true };
  var ten = C('10', 'S');

  eq(bs([C('10', 'S'), C('6', 'H')], 10, open), 'surrender', '16 vs 10 항복');
  eq(bs([C('10', 'S'), C('6', 'H')], 9, open), 'surrender', '16 vs 9 항복');
  eq(bs([C('10', 'S'), C('6', 'H')], 11, open), 'surrender', '16 vs A 항복');
  eq(bs([C('10', 'S'), C('6', 'H')], 8, open), 'hit', '16 vs 8 히트');
  eq(bs([C('10', 'S'), C('5', 'H')], 10, open), 'surrender', '15 vs 10 항복');
  eq(bs([C('10', 'S'), C('5', 'H')], 9, open), 'hit', '15 vs 9 히트');
  eq(bs([C('10', 'S'), C('2', 'H')], 4, open), 'stand', '12 vs 4 스탠드');
  eq(bs([C('10', 'S'), C('2', 'H')], 2, open), 'hit', '12 vs 2 히트');
  eq(bs([C('10', 'S'), C('7', 'H')], 6, open), 'stand', '17 vs 6 스탠드');
  eq(bs([C('5', 'S'), C('6', 'H')], 10, open), 'double', '11 vs 10 더블');
  eq(bs([C('5', 'S'), C('6', 'H')], 11, open), 'hit', '11 vs A 히트 (S17)');
  eq(bs([C('5', 'S'), C('5', 'H')], 9, open), 'double', '10 vs 9 더블');
  eq(bs([C('4', 'S'), C('5', 'H')], 2, open), 'hit', '9 vs 2 히트');
  eq(bs([C('4', 'S'), C('5', 'H')], 6, open), 'double', '9 vs 6 더블');

  eq(bs([C('A', 'S'), C('7', 'H')], 2, open), 'stand', 'A,7 vs 2 스탠드');
  eq(bs([C('A', 'S'), C('7', 'H')], 4, open), 'double', 'A,7 vs 4 더블');
  eq(bs([C('A', 'S'), C('7', 'H')], 9, open), 'hit', 'A,7 vs 9 히트');
  eq(bs([C('A', 'S'), C('6', 'H')], 3, open), 'double', 'A,6 vs 3 더블');
  eq(bs([C('A', 'S'), C('2', 'H')], 4, open), 'hit', 'A,2 vs 4 히트');
  eq(bs([C('A', 'S'), C('2', 'H')], 5, open), 'double', 'A,2 vs 5 더블');
  eq(bs([C('A', 'S'), C('8', 'H')], 6, open), 'stand', 'A,8 vs 6 스탠드 (S17)');

  eq(bs([C('A', 'S'), C('A', 'H')], 10, open), 'split', 'A,A 스플릿');
  eq(bs([C('8', 'S'), C('8', 'H')], 10, open), 'split', '8,8 스플릿');
  eq(bs([C('8', 'S'), C('8', 'H')], 11, open), 'split', '8,8 vs A 스플릿(항복 아님)');
  eq(bs([C('9', 'S'), C('9', 'H')], 7, open), 'stand', '9,9 vs 7 스탠드');
  eq(bs([C('9', 'S'), C('9', 'H')], 8, open), 'split', '9,9 vs 8 스플릿');
  eq(bs([C('7', 'S'), C('7', 'H')], 7, open), 'split', '7,7 vs 7 스플릿');
  eq(bs([C('6', 'S'), C('6', 'H')], 6, open), 'split', '6,6 vs 6 스플릿');
  eq(bs([C('4', 'S'), C('4', 'H')], 5, open), 'split', '4,4 vs 5 스플릿');
  eq(bs([C('4', 'S'), C('4', 'H')], 4, open), 'hit', '4,4 vs 4 히트');
  eq(bs([C('3', 'S'), C('3', 'H')], 8, open), 'hit', '3,3 vs 8 히트');
  eq(bs([C('5', 'S'), C('5', 'H')], 5, open), 'double', '5,5 vs 5 = 하드10 더블');

  eq(bs([C('10', 'S'), C('6', 'H')], 10, { canSurrender: false }), 'hit', '항복 불가면 16 vs 10 히트');
  eq(bs([C('8', 'S'), C('8', 'H')], 10, { canSplit: false }), 'hit', '스플릿 불가면 8,8 vs 10 히트');
  eq(bs([C('5', 'S'), C('6', 'H')], 6, { canDouble: false }), 'hit', '더블 불가면 11 vs 6 히트');
})();

/* ── 7. 블랙잭 3:2 · 딜러 블랙잭 ───────────────────── */
(function () {
  var shoe = shoeWith(4, [C('A', 'S'), C('9', 'H'), C('K', 'D'), C('7', 'C')]);
  var r = new MITB.Round({ shoe: shoe, bet: 10 });
  eq(r.phase, 'settled', '플레이어 블랙잭은 즉시 정산');
  ok(r.hands[0].blackjack, '블랙잭 플래그');
  near(r.returnAmount, 25, 0.001, '3:2 지급 = 25');
  near(r.net, 15, 0.001, '블랙잭 순이익 +15');

  var shoe2 = shoeWith(4, [C('10', 'S'), C('A', 'H'), C('J', 'D'), C('K', 'C')]);
  var r2 = new MITB.Round({ shoe: shoe2, bet: 10 });
  eq(r2.phase, 'insurance', '딜러 A 오픈이면 먼저 보험을 묻는다');
  r2.takeInsurance(false);
  eq(r2.phase, 'settled', '보험 거절 후 딜러 블랙잭 확인 → 정산');
  eq(r2.dealerBJ, true, '딜러 블랙잭 플래그');
  near(r2.net, -10, 0.001, '딜러 블랙잭에 10유닛 손실');

  var shoe3 = shoeWith(4, [C('A', 'S'), C('A', 'H'), C('K', 'D'), C('K', 'C')]);
  var r3 = new MITB.Round({ shoe: shoe3, bet: 10 });
  eq(r3.phase, 'settled', '양쪽 블랙잭도 즉시 정산');
  near(r3.net, 0, 0.001, '양쪽 블랙잭 = 푸시');
})();

/* ── 8. 더블 ──────────────────────────────────────── */
(function () {
  // 플레이어 5,6 (11) vs 딜러 6 → 더블 → 10 (21) / 딜러 6,10 = 16 → 10 (26 버스트)
  var shoe = shoeWith(4, [C('5', 'S'), C('6', 'H'), C('6', 'D'), C('10', 'C'), C('10', 'H'), C('10', 'D')]);
  var r = new MITB.Round({ shoe: shoe, bet: 10 });
  ok(r.availableActions().indexOf('double') >= 0, '첫 두 장에서 더블 가능');
  r.act('double');
  eq(r.currentHand().cards.length, 3, '더블은 카드 1장');
  eq(r.currentHand().bet, 20, '더블 베팅 2배');
  eq(r.staked, 20, '스테이크 2배');
  eq(r.phase, 'settled', '더블 후 정산');
  near(r.net, 20, 0.001, '더블 승리 +20');
})();

/* ── 9. 스플릿 ────────────────────────────────────── */
(function () {
  // 8,8 vs 6 → 스플릿 → 각 10 (18) / 딜러 6,10 → 16 → 10 (26 버스트)
  var shoe = shoeWith(4, [
    C('8', 'S'), C('6', 'H'), C('8', 'D'), C('10', 'C'),
    C('10', 'H'), C('10', 'D'), C('10', 'S')
  ]);
  var r = new MITB.Round({ shoe: shoe, bet: 10 });
  r.act('split');
  eq(r.hands.length, 2, '스플릿으로 핸드 2개');
  eq(r.staked, 20, '스플릿 스테이크 2배');
  eq(r.currentHand().cards.length, 2, '첫 핸드 카드 2장');
  r.act('stand'); r.act('stand');
  eq(r.phase, 'settled', '두 핸드 종료 후 정산');
  near(r.net, 20, 0.001, '스플릿 양쪽 승리 +20');
  ok(r.hands.length === 2 && r.hands[0].fromSplit && r.hands[1].fromSplit, '스플릿 핸드 표시');
})();

(function () {
  // A,A 스플릿 → 각 1장씩 받고 종료
  var shoe = shoeWith(4, [
    C('A', 'S'), C('6', 'H'), C('A', 'D'), C('10', 'C'),
    C('9', 'H'), C('8', 'D'), C('10', 'S')
  ]);
  var r = new MITB.Round({ shoe: shoe, bet: 10 });
  r.act('split');
  eq(r.hands.length, 2, 'A 스플릿 2핸드');
  eq(r.hands[0].cards.length, 2, 'A 스플릿 첫 핸드 1장 추가');
  eq(r.hands[0].splitAces, true, 'A 스플릿 표시');
  eq(r.phase, 'settled', 'A 스플릿은 한 장씩 받고 종료');
  ok(r.availableActions().length === 0, 'A 스플릿 후 추가 액션 없음');
})();

(function () {
  // 최대 4핸드까지만
  var cards = [C('8', 'S'), C('6', 'H'), C('8', 'D'), C('10', 'C')];
  var eight = [C('8', 'H'), C('8', 'C'), C('8', 'S'), C('8', 'D'), C('8', 'H'), C('8', 'C')];
  var shoe = shoeWith(8, cards.concat(eight, [C('2', 'S'), C('2', 'H'), C('2', 'D'), C('2', 'C'), C('10', 'S')]));
  var r = new MITB.Round({ shoe: shoe, bet: 10 });
  r.act('split');
  r.act('split');
  r.act('split');
  eq(r.hands.length, 4, '스플릿 최대 4핸드');
  ok(r.availableActions().indexOf('split') < 0 || r.splitCount >= 3, '4핸드 이후 추가 스플릿 제한');
})();

/* ── 10. 인슈어런스 ───────────────────────────────── */
(function () {
  var shoe = shoeWith(4, [C('10', 'S'), C('A', 'H'), C('9', 'D'), C('K', 'C')]);
  var r = new MITB.Round({ shoe: shoe, bet: 10 });
  eq(r.phase, 'insurance', '딜러 A 오픈 시 보험 제안');
  r.takeInsurance(true);
  eq(r.insuranceBet, 5, '보험 = 베팅의 절반');
  eq(r.staked, 15, '보험 포함 스테이크');
  ok(r.insuranceWon, '딜러 블랙잭에 보험 지급');
  near(r.net, 0, 0.001, '보험 들면 블랙잭 손실 상쇄 (0)');

  var shoe2 = shoeWith(4, [C('10', 'S'), C('A', 'H'), C('9', 'D'), C('5', 'C'), C('10', 'H')]);
  var r2 = new MITB.Round({ shoe: shoe2, bet: 10 });
  r2.takeInsurance(true);
  eq(r2.phase, 'play', '딜러 블랙잭 아니면 플레이 계속');
  near(r2.net, 0, 0.001, '인슈어런스는 정산 전 net 0 (스테이크만)');
  r2.act('stand');
  near(r2.net, 5, 0.001, '보험 잃고 19 vs 15 승리 → +5');
})();

/* ── 11. 항복 ─────────────────────────────────────── */
(function () {
  var shoe = shoeWith(4, [C('10', 'S'), C('10', 'H'), C('6', 'D'), C('7', 'C')]);
  var r = new MITB.Round({ shoe: shoe, bet: 10 });
  ok(r.availableActions().indexOf('surrender') >= 0, '첫 두 장에서 항복 가능');
  r.act('surrender');
  eq(r.phase, 'settled', '항복 즉시 정산');
  eq(r.hands[0].surrendered, true, '항복 표시');
  near(r.net, -5, 0.001, '항복은 베팅의 절반 손실');
})();

/* ── 12. S17 ─────────────────────────────────────── */
(function () {
  var shoe = shoeWith(4, [C('10', 'S'), C('A', 'H'), C('8', 'D'), C('6', 'C'), C('2', 'S')]);
  var r = new MITB.Round({ shoe: shoe, bet: 10 });
  r.takeInsurance(false);
  r.act('stand');
  eq(r.dealer.length, 2, 'S17 딜러는 소프트 17에서 멈춘다');
  eq(MITB.handValue(r.dealer).total, 17, '딜러 17');
  near(r.net, 10, 0.001, '18 vs 17 승리');

  var shoe2 = shoeWith(4, [C('10', 'S'), C('A', 'H'), C('8', 'D'), C('6', 'C'), C('2', 'S')]);
  var r2 = new MITB.Round({ shoe: shoe2, bet: 10, rules: { s17: false } });
  r2.takeInsurance(false);
  r2.act('stand');
  eq(r2.dealer.length, 3, 'H17 딜러는 소프트 17에서 한 장 더');
  eq(MITB.handValue(r2.dealer).total, 19, '딜러 19');
  near(r2.net, -10, 0.001, '18 vs 19 패배');
})();

/* ── 13. 버스트 · 히트 ────────────────────────────── */
(function () {
  var shoe = shoeWith(4, [C('10', 'S'), C('9', 'H'), C('6', 'D'), C('7', 'C'), C('10', 'H')]);
  var r = new MITB.Round({ shoe: shoe, bet: 10 });
  r.act('hit');
  ok(r.hands[0].busted, '16 + 10 = 버스트');
  eq(r.phase, 'settled', '버스트 시 즉시 정산');
  near(r.net, -10, 0.001, '버스트 손실');
})();

/* ── 14. Heat · 백오프 — v2 스포터 ↔ 빅 플레이어 ────── */
(function () {
  /* 스포터 $25: 승패와 무관하게 판당 −1.5 냉각 */
  eq(MITB.COOL_PER_ROUND, -1.5, '스포터 냉각 상수 −1.5');
  eq(MITB.heatDelta({ bet: 25, minBet: 25, net: 0, heat: 50 }), -1.5, '$25 스포터 베팅은 판당 −1.5 냉각');
  eq(MITB.heatDelta({ bet: 25, minBet: 25, net: 500, heat: 50 }), -1.5, '$25 베팅은 이겨도 감시가 식는다');
  eq(MITB.heatDelta({ bet: 25, minBet: 25, net: -5000, heat: 50 }), -1.5, '$25 베팅은 져도 감시가 식는다');

  /* 큰 베팅: 판돈이 클수록 더 오르고, 손실보다 승리가 더 눈에 띈다 */
  var l250 = MITB.heatDelta({ bet: 250, minBet: 25, net: -250, heat: 0 });
  var l500 = MITB.heatDelta({ bet: 500, minBet: 25, net: -500, heat: 0 });
  var l1000 = MITB.heatDelta({ bet: 1000, minBet: 25, net: -1000, heat: 0 });
  var l2500 = MITB.heatDelta({ bet: 2500, minBet: 25, net: -2500, heat: 0 });
  var l5000 = MITB.heatDelta({ bet: 5000, minBet: 25, net: -5000, heat: 0 });
  ok(l250 > 0, '$250 베팅도 감시가 오른다');
  ok(l500 > l250 && l1000 > l500 && l2500 > l1000 && l5000 > l2500, '큰 베팅일수록 감시 상승이 크다');
  ok(l5000 < 10, '큰 베팅 손실은 승리의 절반 수준 (' + l5000.toFixed(1) + ')');

  /* 브리프 목표 구간: $1,000 승리 +8~12, $5,000 승리 +18~24 (감시 0 기준) */
  var w1000 = MITB.heatDelta({ bet: 1000, minBet: 25, net: 1000, heat: 0 });
  var w5000 = MITB.heatDelta({ bet: 5000, minBet: 25, net: 5000, heat: 0 });
  ok(w1000 >= 8 && w1000 <= 12, '$1,000 승리 감시 +8~12 (' + w1000.toFixed(1) + ')');
  ok(w5000 >= 18 && w5000 <= 24, '$5,000 승리 감시 +18~24 (' + w5000.toFixed(1) + ')');
  ok(w5000 > w1000, '$5,000 승리가 $1,000 승리보다 더 오른다');
  ok(w1000 > l1000, '이기면 같은 베팅 손실보다 더 오른다');

  /* 블랙잭(베팅의 1.5배 순이익)은 +1 더, 연승이면 조금 더 */
  var bj1000 = MITB.heatDelta({ bet: 1000, minBet: 25, net: 1500, heat: 0 });
  ok(bj1000 > w1000, '블랙잭으로 크게 따면 감시가 더 오른다');
  var streak = MITB.heatDelta({ bet: 1000, minBet: 25, net: 1000, heat: 0, streak: 2 });
  ok(streak > w1000, '연승 중 큰 베팅 승리는 감시가 더 오른다');
  var scaled = MITB.heatDelta({ bet: 1000, minBet: 25, net: 1000, heat: 80 });
  ok(scaled > w1000, '감시가 높을수록 같은 베팅도 더 빨리 오른다');

  /* $5,000 연속 승리: 한 번에 바로 백오프되지 않고 최소 4판은 버틴다 */
  var heat = 0, streakN = 0, wins = 0;
  while (heat < 100 && wins < 12) {
    heat = Math.min(100, heat + MITB.heatDelta({ bet: 5000, minBet: 25, net: 5000, heat: heat, streak: streakN }));
    wins++; streakN++;
  }
  ok(wins >= 4, '$5,000 연속 승리 ' + wins + '판 만에 백오프 (최소 4판 여유)');
  ok(wins <= 6, '$5,000 매판 승리는 6판 안에 백오프 (' + wins + '판)');

  /* Table: 스포터 냉각 · 백오프 */
  var table = new MITB.Table({ decks: 6, bankroll: 20000, minBet: 25, maxBet: 5000 });
  table.heat = 50;
  table.bankroll -= 25;
  table.round = { bet: 25, net: 25, returnAmount: 50, settledApplied: false };
  table.finishRound();
  near(table.heat, 48.5, 0.001, '$25 한 판은 감시를 1.5 내린다');
  eq(table.lastHeatDelta, -1.5, 'lastHeatDelta −1.5');
  eq(table.winStreak, 0, '$25 판은 연승에 포함되지 않는다');

  table.heat = 98;
  table.round = { bet: 5000, net: 5000, returnAmount: 10000, settledApplied: false };
  table.finishRound();
  ok(table.backedOff, '감시 100% 도달 시 백오프');
  eq(table.heat, 100, '감시 상한 100%');
})();

/* ── 14b. v2 뱅크롤 · 목표 · 베팅 한도 ────────────── */
(function () {
  eq(MITB.START_BANKROLL, 20000, '시작 뱅크롤 $20,000');
  eq(MITB.MIN_BET, 25, '최소 베팅 $25');
  eq(MITB.MAX_BET, 5000, '최대 베팅 $5,000');
  eq(MITB.MAX_BET / MITB.MIN_BET, 200, '최대 1-200배 스프레드');
  eq(MITB.BET_PRESETS.join(','), '25,250,500,1000,2500,5000', '베팅 프리셋 6단계');
  [4, 6, 8].forEach(function (d) {
    eq(MITB.goalForDecks(d), 30000, d + '덱 팀 목표 $30,000');
  });

  var t4 = new MITB.Table({ decks: 4 });
  eq(t4.goal, 30000, '4덱 기본 목표');
  eq(t4.bankroll, 20000, '기본 뱅크롤 $20,000');
  eq(t4.maxBet, 5000, '기본 최대 베팅 $5,000');
  eq(t4.minBet, 25, '기본 최소 베팅 $25');
  eq(t4.canBet(25), true, '$25 베팅 가능');
  eq(t4.canBet(5000), true, '$5,000 베팅 가능');
  eq(t4.canBet(5100), false, '$5,000 초과 베팅 불가');
  eq(t4.canBet(0), false, '$0 베팅 불가');

  var t = new MITB.Table({ decks: 6, bankroll: 25000 });
  t.bankroll = 26000;
  t.round = { bet: 250, net: 0, returnAmount: 0, settledApplied: false };
  t.finishRound();
  ok(!t.goalReached, '$26,000은 아직 목표 미달');
  t.bankroll = 30000;
  t.round = { bet: 25, net: 0, returnAmount: 0, settledApplied: false };
  t.finishRound();
  ok(t.goalReached, '$30,000 도달 시 목표 달성');

  /* 뱅크롤이 모자라면 스플릿·더블은 테이블 액션에서 빠진다 */
  var tb = new MITB.Table({ decks: 6, bankroll: 5000, minBet: 25, maxBet: 5000, rng: MITB.makeRng(9) });
  var shoe = shoeWith(4, [C('8', 'S'), C('6', 'H'), C('8', 'D'), C('10', 'C'), C('10', 'H'), C('10', 'D')]);
  var r = new MITB.Round({ shoe: shoe, bet: 5000 });
  eq(r.availableActions().indexOf('split') >= 0, true, '규칙상으로는 8,8 스플릿 가능');
  tb.bankroll = 1000; tb.round = r;
  eq(tb.availableActions().indexOf('split') >= 0, false, '뱅크롤이 모자라면 스플릿 불가');
  eq(tb.availableActions().indexOf('double') >= 0, false, '뱅크롤이 모자라면 더블 불가');
  tb.bankroll = 5000;
  eq(tb.availableActions().indexOf('split') >= 0, true, '뱅크롤이 충분하면 스플릿 가능');
})();

(function () {
  /* 감시 페이스: 매판 $5,000은 빨리, 최소 베팅만 하면 끝까지 버틴다 */
  function playProfile(kind, maxRounds, seed) {
    var table = new MITB.Table({
      decks: 6, bankroll: 200000, minBet: 25, maxBet: 5000, rng: MITB.makeRng(seed)
    });
    for (var i = 0; i < maxRounds; i++) {
      if (table.shoe.cutReached()) table.shuffleShoe();
      var tc = table.shoe.trueCount();
      var bet = kind === 'reckless' ? 5000
        : kind === 'sharp' ? (tc <= 1 ? 25 : tc === 2 ? 250 : tc === 3 ? 500 : tc === 4 ? 1000 : tc === 5 ? 2500 : 5000)
        : 25;
      var r = table.startRound(bet);
      if (!r) return i + 1;
      while (r.phase === 'insurance') { table.takeInsurance(false); }
      while (r.phase === 'play') { table.act(SIM.chooseAction(r)); }
      if (table.backedOff) return i + 1;
      if (table.bankrupt) return -1;
    }
    return null;
  }
  var reckless = playProfile('reckless', 60, 5);
  ok(reckless !== null && reckless <= 30, '매 판 $5,000 베팅은 30판 안에 백오프 (' + reckless + '판)');
  ok(reckless === null || reckless >= 4, '첫 판 몇 번에 바로 쫓겨나지는 않는다 (' + reckless + '판)');
  var flat = playProfile('flat', 300, 6);
  eq(flat, null, '최소 베팅만 하면 300판을 버틴다');
  var sharp = playProfile('sharp', 400, 7);
  ok(sharp === null || sharp > 20, '카운트 스프레드는 최소 20판은 버틴다 (' + sharp + '판)');
})();

(function () {
  var table = new MITB.Table({ decks: 6, bankroll: 1000, minBet: 25, maxBet: 400, rng: MITB.makeRng(21) });
  var r = table.startRound(100);
  eq(table.bankroll, 900, '베팅 시 뱅크롤 차감');
  eq(r.baseBet, 100, '라운드 베팅');
  while (r.phase === 'insurance') r.takeInsurance(false);
  while (r.phase === 'play') r.act(SIM.chooseAction(r));
  table.finishRound();
  eq(table.bankroll, 900 + r.returnAmount, '정산 후 뱅크롤 반영');
  eq(table.rounds, 1, '라운드 카운트');
})();

/* ── 15. 4 / 6 / 8덱 시뮬 비교 ────────────────────── */
(function () {
  var N = 300000;
  var rows = [4, 6, 8].map(function (d) { return SIM.run(d, N, 19940129 + d); });
  var r4 = rows[0], r6 = rows[1], r8 = rows[2];

  ok(r4.tc3 > r6.tc3 && r6.tc3 > r8.tc3,
    'TC≥+3 빈도: 4덱(' + r4.tc3.toFixed(2) + '%) > 6덱(' + r6.tc3.toFixed(2) + '%) > 8덱(' + r8.tc3.toFixed(2) + '%)');
  ok(r4.tc4 > r6.tc4 && r6.tc4 > r8.tc4,
    'TC≥+4 빈도: 4덱(' + r4.tc4.toFixed(2) + '%) > 6덱(' + r6.tc4.toFixed(2) + '%) > 8덱(' + r8.tc4.toFixed(2) + '%)');
  ok(r4.tcSd > r6.tcSd && r6.tcSd > r8.tcSd,
    '트루 카운트 표준편차: 4덱 > 6덱 > 8덱');
  ok(r4.tc2 > r8.tc2, 'TC≥+2 빈도도 4덱이 8덱보다 높다');
  ok(r4.spreadEV > r8.spreadEV, '스프레드 100판 기대값: 4덱 > 8덱');
  ok(r4.edge < 1.5 && r6.edge < 1.5 && r8.edge < 1.5 && r4.edge > -0.2,
    '기본전략 하우스 엣지가 정상 범위(0~1.5%)');
  ok(r4.handsPerShoe < r6.handsPerShoe && r6.handsPerShoe < r8.handsPerShoe,
    '슈당 판수: 4덱 < 6덱 < 8덱');
  near(r4.bjRate, 4.7, 0.6, '블랙잭 확률 약 4.7%');
  near(r4.bjRate, r4.dealerBJRate, 0.35, '딜러 블랙잭 확률도 비슷');
})();

/* ── 결과 ─────────────────────────────────────────── */
console.log('');
if (fail) {
  console.log('실패 ' + fail + '건:');
  failures.forEach(function (f) { console.log('  ✗ ' + f); });
}
console.log((fail ? 'FAIL' : 'ALL PASS') + ' — 통과 ' + pass + ' / 실패 ' + fail);
process.exit(fail ? 1 : 0);
