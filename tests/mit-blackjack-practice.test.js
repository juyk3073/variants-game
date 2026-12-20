/* MIT BLACKJACK v6→v7 — 연습 · 빅 플레이어 편 단위 테스트 (v7: 스포터 호출 기준 TC ≥ +3 반영)
 * 실행: node tests/mit-blackjack-practice.test.js
 *
 *  · RC/TC 실제 슈 일치 검증 (딜된 카드 Hi-Lo 합 = runningCount, TC = RC ÷ 남은 덱)
 *  · BP 호출 판정 (적중 / 놓침 / 오호출 / 정상 대기) · 스포터 통계 집계
 *  · 핫 테이블 워밍업 (실제 슈, 정확 TC +2.0~+5.0, 남은 카드와 RC 일치)
 *  · 기본 전략 정확도 집계 · 보험 판정 · 퇴장 타이밍 판정
 *  · 연습 테이블은 감시/백오프/파산 없음, 실전 테이블 회귀 없음
 */
'use strict';

var path = require('path');
var MITB = require(path.join(__dirname, '..', 'docs', 'mit-blackjack', 'engine.js'));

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

/* ── 1. 연습 모드 상수와 경계값 ─────────────────────── */
(function () {
  eq(MITB.SPOTTER_BET, 25, '스포터 연습 고정 베팅 $25');
  eq(MITB.BP_ONLY_PRESETS.join(','), '250,500,1000,2500,5000', 'BP 베팅 프리셋 $250~$5,000');
  eq(MITB.BP_DEFAULT_BET, 500, 'BP 기본 베팅 $500');
  eq(MITB.BP_CALL_TC, 3, '스포터 BP 호출 기준 TC +3 (v7 상향)');
  eq(MITB.INSURANCE_TC, 3, '보험 기준 TC +3');
  ok(MITB.PRACTICE_BANKROLL >= 5000 * 10, '가상 연습 뱅크롤 충분 ($100,000)');
  eq(MITB.shouldCallBP(1), false, 'TC +1 → 대기');
  eq(MITB.shouldCallBP(2), false, 'TC +2 → 대기 (기준 상향)');
  eq(MITB.shouldCallBP(3), true, 'TC +3 → BP 투입');
  eq(MITB.shouldCallBP(5), true, 'TC +5 → BP 투입');
  eq(MITB.shouldCallBP(-3), false, 'TC −3 → 대기');
})();

/* ── 2. BP 호출 판정 ─────────────────────────────────── */
(function () {
  eq(MITB.bpCallVerdict(3, true), 'hit', 'TC +3에 호출 → 적중');
  eq(MITB.bpCallVerdict(4, true), 'hit', 'TC +4에 호출 → 적중');
  eq(MITB.bpCallVerdict(3, false), 'missed', 'TC +3인데 대기 → 놓침');
  eq(MITB.bpCallVerdict(2, true), 'false', 'TC +2에 호출 → 오호출 (기준은 +3)');
  eq(MITB.bpCallVerdict(1, true), 'false', 'TC +1에 호출 → 오호출');
  eq(MITB.bpCallVerdict(0, true), 'false', 'TC 0에 호출 → 오호출');
  eq(MITB.bpCallVerdict(2, false), 'wait', 'TC +2에 대기 → 정상 대기');
  eq(MITB.bpCallVerdict(1, false), 'wait', 'TC +1에 대기 → 정상 대기');
  eq(MITB.bpCallVerdict(-2, false), 'wait', 'TC −2에 대기 → 정상 대기');
})();

/* ── 3. 스포터 체크 정답(RC/TC/계산식) ───────────────── */
(function () {
  var a = MITB.spotterActual(9, 3);
  eq(a.rc, 9, '실제 RC 9');
  eq(a.tc, 3, 'RC 9 ÷ 3덱 = TC +3');
  eq(a.exactTrueCount, 3, '정확 TC 3');
  eq(a.shouldCallBP, true, 'TC +3 → BP 호출');
  near(a.decksRemaining, 3, 1e-9, '남은 덱 3');
  var f = MITB.spotterFormula(a);
  ok(f.indexOf('RC +9') >= 0 && f.indexOf('3.0덱') >= 0 && f.indexOf('+3.00') >= 0 && f.indexOf('TC +3') >= 0,
    '계산식 1줄: RC +9 ÷ 3.0덱 = +3.00 → TC +3 (' + f + ')');

  var b = MITB.spotterActual(7, 3);
  eq(b.tc, 2, 'RC 7 ÷ 3덱 = 2.33 → 절삭 TC +2');
  eq(b.shouldCallBP, false, 'TC +2 → 호출 기준 미달 (대기)');
  eq(MITB.trueCount(7, 3), b.tc, 'trueCount 함수와 일치');

  var cneg = MITB.spotterActual(-5, 2);
  eq(cneg.tc, -2, 'RC −5 ÷ 2덱 = −2.5 → 0 방향 절삭 TC −2');
  eq(cneg.shouldCallBP, false, 'TC −2 → 대기');
  var fn = MITB.spotterFormula(cneg);
  ok(fn.indexOf('RC -5') >= 0 && fn.indexOf('-2.50') >= 0 && fn.indexOf('TC -2') >= 0, '음수 계산식 표기 (' + fn + ')');

  var z = MITB.spotterActual(0, 4);
  eq(z.tc, 0, 'RC 0 → TC 0');
  eq(z.shouldCallBP, false, 'TC 0 → 대기');

  var a5 = MITB.spotterActual(25, 5);
  eq(a5.tc, 5, 'RC 25 ÷ 5덱 = TC +5');
  ok(MITB.spotterFormula(a5).indexOf('TC +5') >= 0, 'TC +5 표기');
})();

/* ── 4. 스포터 체크 채점 ─────────────────────────────── */
(function () {
  var a = MITB.spotterActual(9, 3); // tc +3
  var j1 = MITB.judgeSpotterCheck(a, 9, 3, true);
  eq(j1.rcOk, true, 'RC 정답'); eq(j1.tcOk, true, 'TC 정답');
  eq(j1.bp, 'hit', 'BP 호출 적중'); eq(j1.bpOk, true, 'BP 정답'); eq(j1.allOk, true, '전부 정답');
  var j2 = MITB.judgeSpotterCheck(a, 10, 3, false);
  eq(j2.rcOk, false, 'RC 오답'); eq(j2.tcOk, true, 'TC 정답');
  eq(j2.bp, 'missed', 'BP 놓침'); eq(j2.bpOk, false, 'BP 오답'); eq(j2.allOk, false, '전부 정답 아님');
  var a1 = MITB.spotterActual(7, 3); // tc +2 (기준 +3 미달)
  var j3 = MITB.judgeSpotterCheck(a1, 7, 2, true);
  eq(j3.bp, 'false', 'TC +2 오호출'); eq(j3.bpOk, false, '오호출은 오답');
  var j4 = MITB.judgeSpotterCheck(a1, 7, 2, false);
  eq(j4.bp, 'wait', 'TC +2 대기 정답'); eq(j4.allOk, true, '대기까지 맞히면 전부 정답');
})();

/* ── 5. 스포터 통계 집계 ─────────────────────────────── */
(function () {
  var s = new MITB.SpotterStats();
  eq(s.rounds, 0, '초기 판수 0');
  eq(s.overallAccuracy(), null, '기록 전 정확도 null');

  var a1 = MITB.spotterActual(5, 3);   // tc +1
  var a2 = MITB.spotterActual(9, 3);   // tc +3
  var a3 = MITB.spotterActual(10, 3);  // tc +3
  var a4 = MITB.spotterActual(4, 3);   // tc +1

  s.record(a1, 5, 1, false);   // all ok, +3, streak 1
  s.record(a2, 9, 3, true);    // all ok, +3, streak 2
  s.record(a3, 11, 3, false);  // rc wrong, tc ok, bp missed, +1, streak 0
  s.record(a4, 4, 1, true);    // rc ok, tc ok, bp false, +2, streak 0

  eq(s.rounds, 4, '4판 기록');
  eq(s.rcHits, 3, 'RC 정답 3/4');
  eq(s.tcHits, 4, 'TC 정답 4/4');
  eq(s.bpHit, 1, 'BP 적중 1');
  eq(s.bpMissed, 1, 'BP 놓침 1');
  eq(s.bpFalse, 1, 'BP 오호출 1');
  eq(s.bpWait, 1, 'BP 정상 대기 1');
  eq(s.score, 9, '점수 3+3+1+2 = 9');
  eq(s.streak, 0, '연속 정답 0 (마지막 오답)');
  eq(s.bestStreak, 2, '최고 연속 정답 2');
  near(s.rcAccuracy(), 75, 1e-9, 'RC 정확도 75%');
  near(s.tcAccuracy(), 100, 1e-9, 'TC 정확도 100%');
  near(s.bpAccuracy(), 50, 1e-9, 'BP 판단 정확도 50% (적중1+대기1)/4');
  near(s.overallAccuracy(), 75, 1e-9, '전체 정확도 9/12 = 75%');

  var copy = new MITB.SpotterStats(s.toJSON());
  eq(copy.rounds, 4, '직렬화 복원 판수');
  eq(copy.score, 9, '직렬화 복원 점수');
  eq(copy.bpHit, 1, '직렬화 복원 BP 적중');
  ok(typeof copy.record === 'function', '복원 후에도 기록 메서드 사용 가능');
})();

/* ── 6. RC/TC 실제 슈 일치 검증 ──────────────────────── */
(function () {
  /* 슈에서 실제로 딜된 카드를 기록해 두고, Hi-Lo 합과 runningCount / TC 가 정확히 일치하는지 */
  var table = new MITB.Table({ decks: 4, bankroll: 100000, practice: true, penetration: 1, rng: MITB.makeRng(41) });
  var shoe = table.shoe;
  var dealt = [];
  var origDeal = shoe.deal.bind(shoe);
  shoe.deal = function () { var c = origDeal(); dealt.push(c); return c; };

  var mismatches = 0;
  for (var i = 0; i < 25; i++) {
    if (shoe.cutReached()) { table.shuffleShoe(); dealt = []; }
    table.startRound(25);
    MITB.autoPlayBasic(table);
    var manualRc = 0;
    for (var k = 0; k < dealt.length; k++) manualRc += MITB.hiLo(dealt[k]);
    var decksLeft = shoe.decksRemaining();
    var actual = MITB.spotterActual(manualRc, decksLeft);
    if (shoe.runningCount !== manualRc) mismatches++;
    if (shoe.dealtCount !== dealt.length) mismatches++;
    if (actual.rc !== shoe.runningCount) mismatches++;
    if (Math.abs(actual.decksRemaining - shoe.decksRemaining()) > 1e-9) mismatches++;
    if (actual.exactTrueCount !== shoe.exactTrueCount()) mismatches++;
    if (actual.tc !== shoe.trueCount()) mismatches++;
    if (actual.tc !== MITB.trueCount(shoe.runningCount, shoe.remaining() / 52)) mismatches++;
    if (actual.shouldCallBP !== MITB.shouldCallBP(shoe.trueCount())) mismatches++;
    if (table.round.phase !== 'settled') mismatches++;
  }
  eq(mismatches, 0, '25판 동안 딜된 카드 RC·남은 덱·TC·BP 호출 판정 모두 슈와 일치');

  /* 슈 남은 카드 + 딜된 카드 = 원래 덱 구성, 남은 카드 Hi-Lo 합 = −runningCount */
  eq(shoe.cards.length, shoe.total - dealt.length, '남은 카드 수 = 전체 − 딜된 수');
  var remainHiLo = 0, dealtHiLo = 0;
  shoe.cards.forEach(function (c) { remainHiLo += MITB.hiLo(c); });
  dealt.forEach(function (c) { dealtHiLo += MITB.hiLo(c); });
  eq(remainHiLo + dealtHiLo, 0, '남은 카드 + 딜된 카드 Hi-Lo 합 = 0 (전체 덱 합)');
  eq(dealtHiLo, shoe.runningCount, '딜된 카드 Hi-Lo 합 = runningCount');
})();

(function () {
  /* 지정 카드 슈: 로드한 카드가 그대로 딜되고 RC 가 손계산과 같다 */
  var table = new MITB.Table({ decks: 4, bankroll: 100000, practice: true, rng: MITB.makeRng(2) });
  var deck = MITB.buildCards(4);
  var head = [C('5', 'S'), C('10', 'H'), C('6', 'D'), C('7', 'C')];
  var rest = deck.slice(4);
  table.shoe.load(head.concat(rest));
  table.startRound(25); // 5(+1) 10(-1) 6(+1) 7(0) → RC +1, 남은 카드 204장 = 3.92덱 → TC 0
  var actual = MITB.spotterActual(table.shoe.runningCount, table.shoe.decksRemaining());
  eq(table.shoe.runningCount, 1, '지정 카드 4장 RC +1');
  eq(table.shoe.remaining(), 204, '4덱 슈에서 4장 딜 후 204장');
  eq(actual.tc, 0, 'RC +1 ÷ 3.92덱 → TC 0');
  eq(actual.shouldCallBP, false, 'TC 0 → BP 호출 아님');
})();

/* ── 7. 핫 테이블 워밍업 (실제 슈) ───────────────────── */
(function () {
  var total = 0, attemptsTotal = 0, maxAttempts = 0, minTc = 99, maxTc = -99, minDecks = 99;
  [4, 6, 8].forEach(function (decks) {
    for (var seed = 1; seed <= 12; seed++) {
      var table = new MITB.Table({ decks: decks, bankroll: 100000, practice: true, rng: MITB.makeRng(seed * 7919 + decks) });
      var res = MITB.warmUpHotTable(table);
      total++;
      ok(res.ok, decks + '덱 seed ' + seed + ' 핫 테이블 워밍업 성공');
      if (!res.ok) continue;
      attemptsTotal += res.attempts;
      if (res.attempts > maxAttempts) maxAttempts = res.attempts;
      if (res.trueCount < minTc) minTc = res.trueCount;
      if (res.trueCount > maxTc) maxTc = res.trueCount;
      if (res.decksRemaining < minDecks) minDecks = res.decksRemaining;
      var shoe = table.shoe;
      ok(res.trueCount >= 2, '워밍업 TC ≥ +2 (' + res.trueCount + ')');
      ok(res.trueCount <= 5, '워밍업 TC ≤ +5 (' + res.trueCount + ')');
      ok(res.exactTrueCount >= 2.0 && res.exactTrueCount <= 5.0, '정확 TC 2.0~5.0 (' + res.exactTrueCount.toFixed(2) + ')');
      ok(!shoe.cutReached(), '컷 카드 전 핫 상태');
      ok(res.decksRemaining >= MITB.BP_WARM_MIN_DECKS, '남은 덱 ≥ 1.5 (' + res.decksRemaining.toFixed(2) + ')');
      eq(shoe.runningCount, res.runningCount, 'runningCount 일치');
      near(shoe.decksRemaining(), res.decksRemaining, 1e-9, 'decksRemaining 일치');
      near(shoe.exactTrueCount(), res.exactTrueCount, 1e-9, 'exactTrueCount 일치');
      eq(shoe.trueCount(), res.trueCount, 'shoe.trueCount() 일치');
      eq(res.trueCount, MITB.trueCount(res.runningCount, res.decksRemaining), 'trueCount 공식 일치');
      eq(shoe.remaining(), Math.round(res.decksRemaining * 52), '남은 카드 수 = 덱 × 52');
      /* 실제 슈 검증: 남은 카드 Hi-Lo 합 = −runningCount, 남은 카드 수 = 전체 − dealt */
      var remainHiLo = 0;
      shoe.cards.forEach(function (c) { remainHiLo += MITB.hiLo(c); });
      eq(remainHiLo, -res.runningCount, '남은 카드 Hi-Lo 합 = −runningCount (실제 카드 분배)');
      eq(shoe.dealtCount, res.dealt, 'dealtCount = 워밍업 딜 수');
      eq(shoe.remaining() + res.dealt, decks * 52, '남은 카드 + 딜된 카드 = 전체');
      eq(table.heat, 0, '워밍업은 감시와 무관');
      eq(table.bankroll, 100000, '워밍업은 뱅크롤과 무관');
    }
  });
  ok(total === 36, '4·6·8덱 × 12시드 = 36회 워밍업');
  ok(minTc >= 2 && maxTc <= 5, '워밍업 TC 범위 2~5 (' + minTc + '~' + maxTc + ')');
  ok(minDecks >= 1.5, '워밍업 최소 남은 덱 1.5 이상 (' + minDecks.toFixed(2) + ')');
  ok(maxAttempts <= 200, '워밍업 시도 횟수 합리적 (최대 ' + maxAttempts + ')');
  console.log('  ℹ 핫 테이블 워밍업: ' + total + '회 성공 · 평균 시도 ' + (attemptsTotal / total).toFixed(1) +
    '회 · TC ' + minTc + '~' + maxTc + ' · 최소 남은 덱 ' + minDecks.toFixed(2));
})();

/* ── 8. 기본 전략 판정 · 보험 ─────────────────────────── */
(function () {
  function avail() { return ['hit', 'stand', 'double', 'split', 'surrender']; }
  eq(MITB.expectedBasicAction([C('10', 'S'), C('6', 'H')], 10, avail()), 'surrender', '16 vs 10 정석 = 항복');
  eq(MITB.expectedBasicAction([C('10', 'S'), C('6', 'H')], 10, ['hit', 'stand']), 'hit', '항복 불가 시 16 vs 10 정석 = 히트');
  eq(MITB.expectedBasicAction([C('8', 'S'), C('8', 'H')], 10, avail()), 'split', '8,8 vs 10 정석 = 스플릿');
  eq(MITB.expectedBasicAction([C('8', 'S'), C('8', 'H')], 10, ['hit', 'stand', 'double']), 'hit', '스플릿 불가 8,8 정석 = 히트');
  eq(MITB.expectedBasicAction([C('5', 'S'), C('6', 'H')], 6, avail()), 'double', '11 vs 6 정석 = 더블');
  eq(MITB.expectedBasicAction([C('5', 'S'), C('6', 'H')], 6, ['hit', 'stand']), 'hit', '더블 불가 11 vs 6 정석 = 히트');
  eq(MITB.expectedBasicAction([C('A', 'S'), C('7', 'H')], 3, avail()), 'double', '소프트 18 vs 3 정석 = 더블');
  eq(MITB.expectedBasicAction([C('A', 'S'), C('7', 'H')], 9, avail()), 'hit', '소프트 18 vs 9 정석 = 히트');
  eq(MITB.expectedBasicAction([C('10', 'S'), C('7', 'H')], 10, avail()), 'stand', '17 vs 10 정석 = 스탠드');

  var j = MITB.judgeBPAction('stand', 'stand');
  eq(j.ok, true, '정석과 같은 선택 → 정답');
  var j2 = MITB.judgeBPAction('stand', 'hit');
  eq(j2.ok, false, '정석과 다른 선택 → 오답');
  eq(j2.expected, 'stand', '기대 행동 보존');
  eq(j2.actual, 'hit', '실제 행동 보존');

  eq(MITB.judgeInsurance(3, true).ok, true, 'TC +3 보험 든다 = 정답');
  eq(MITB.judgeInsurance(2, true).ok, false, 'TC +2 보험 든다 = 오답');
  eq(MITB.judgeInsurance(2, false).ok, true, 'TC +2 보험 아니오 = 정답');
  eq(MITB.judgeInsurance(4, false).ok, false, 'TC +4 보험 아니오 = 오답');
  eq(MITB.judgeInsurance(-1, false).expectedTake, false, 'TC −1 기대 = 아니오');
})();

/* ── 9. 기본 전략 정확도 집계 ────────────────────────── */
(function () {
  var s = new MITB.BPStats();
  eq(s.accuracy(), null, '기록 전 정확도 null');
  eq(s.exitAccuracy(), null, '기록 전 퇴장 정확도 null');

  s.recordAction('stand', 'stand');   // ok, streak 1
  s.recordAction('hit', 'stand');     // miss, streak 0
  s.recordAction('double', 'double'); // ok, streak 1
  s.recordAction('surrender', 'surrender'); // ok, streak 2
  s.recordInsurance(2, false);        // ok, streak 3
  s.recordInsurance(3, true);         // ok, streak 4
  s.recordInsurance(2, true);         // miss, streak 0

  eq(s.actions, 4, '액션 4회');
  eq(s.actionHits, 3, '액션 정답 3');
  eq(s.ins, 3, '보험 3회');
  eq(s.insHits, 2, '보험 정답 2');
  eq(s.decisions(), 7, '전체 판단 7회');
  near(s.accuracy(), 5 / 7 * 100, 1e-9, '기본 전략 정확도 5/7');
  eq(s.streak, 0, '마지막 오답 → 연속 0');
  eq(s.bestStreak, 4, '최고 연속 정답 4');

  s.recordExit('timely');
  s.recordExit('timely');
  s.recordExit('early');
  s.recordExit('stayed');
  eq(s.exitTimely, 2, '적시 퇴장 2');
  eq(s.exitEarly, 1, '조기 퇴장 1');
  eq(s.exitStayed, 1, '머무름 1');
  eq(s.exitTotal(), 4, '퇴장 판단 4회');
  near(s.exitAccuracy(), 50, 1e-9, '퇴장 정확도 50%');
  s.recordNet(500); s.recordNet(-250);
  eq(s.hands, 2, 'BP 판수 2');
  eq(s.net, 250, '가상 손익 +250');

  var c = new MITB.BPStats(s.toJSON());
  eq(c.actions, 4, '직렬화 복원 액션');
  eq(c.bestStreak, 4, '직렬화 복원 최고 연속');
  eq(c.exitTimely, 2, '직렬화 복원 적시 퇴장');
  ok(typeof c.recordAction === 'function', '복원 후에도 기록 메서드 사용 가능');
})();

/* ── 10. 퇴장 타이밍 판정 ────────────────────────────── */
(function () {
  eq(MITB.judgeExitTiming(0, true), 'timely', 'TC 0에서 빠지기 → 적시 퇴장');
  eq(MITB.judgeExitTiming(-3, true), 'timely', 'TC −3에서 빠지기 → 적시 퇴장');
  eq(MITB.judgeExitTiming(1, true), 'early', 'TC +1에서 빠지기 → 조기 퇴장');
  eq(MITB.judgeExitTiming(2, true), 'early', 'TC +2에서 빠지기 → 조기 퇴장');
  eq(MITB.judgeExitTiming(0, false), 'stayed', 'TC 0인데 계속 → 머무름');
  eq(MITB.judgeExitTiming(-2, false), 'stayed', 'TC −2인데 계속 → 머무름');
  eq(MITB.judgeExitTiming(1, false), 'stay-ok', 'TC +1에서 계속 → 판단 대상 아님');
  eq(MITB.judgeExitTiming(4, false), 'stay-ok', 'TC +4에서 계속 → 판단 대상 아님');
})();

/* ── 11. 연습 테이블: 감시·백오프·파산 없음 ───────────── */
(function () {
  var t = new MITB.Table({ decks: 6, bankroll: 100000, practice: true, rng: MITB.makeRng(77) });
  eq(t.practice, true, '연습 테이블 practice 플래그');
  t.heat = 99;
  t.round = { bet: 5000, net: 5000, returnAmount: 10000, settledApplied: false };
  t.finishRound();
  eq(t.bankroll, 110000, '연습 테이블 뱅크롤 반영');
  eq(t.heat, 99, '연습 테이블 감시 변화 없음');
  eq(t.backedOff, false, '연습 테이블 백오프 없음');
  eq(t.goalReached, false, '연습 테이블 목표 없음');
  eq(t.bankrupt, false, '연습 테이블 파산 없음');
  eq(t.lastHeatDelta, 0, '연습 테이블 감시 변화량 0');
  eq(t.rounds, 1, '연습 테이블 판수 증가');

  var t2 = new MITB.Table({ decks: 6, bankroll: 100000, practice: true, rng: MITB.makeRng(78) });
  t2.bankroll = 0; t2.round = { bet: 25, net: -25, returnAmount: 0, settledApplied: false };
  t2.finishRound();
  eq(t2.bankrupt, false, '연습 테이블 뱅크롤 0이어도 파산 처리 없음');

  /* 실전 테이블 회귀: 기본값은 practice=false, 감시·백오프 그대로 */
  var full = new MITB.Table({ decks: 6, bankroll: 20000, rng: MITB.makeRng(79) });
  eq(full.practice, false, '실전 테이블 practice=false');
  full.heat = 98;
  full.round = { bet: 5000, net: 5000, returnAmount: 10000, settledApplied: false };
  full.finishRound();
  eq(full.backedOff, true, '실전 테이블 $5,000 승리 → 감시 100% 백오프 유지');
  eq(full.heat, 100, '실전 테이블 감시 상한 100 유지');
})();

/* ── 12. BP 통합 시나리오: 핫 입장 → 라운드 → 냉각 퇴장 ─ */
(function () {
  var sawHot = false, sawCold = false, roundsPlayed = 0, earlyJudged = false, timelyJudged = false;
  for (var seed = 1; seed <= 8 && !(sawHot && sawCold); seed++) {
    var t = new MITB.Table({ decks: 6, bankroll: 100000, practice: true, rng: MITB.makeRng(seed * 1013) });
    var res = MITB.warmUpHotTable(t);
    if (!res.ok) continue;
    sawHot = true;
    eq(MITB.judgeExitTiming(t.shoe.trueCount(), true), 'early', '입장 직후(TC≥+2) 빠지면 조기 퇴장');
    earlyJudged = true;
    for (var i = 0; i < 30 && !sawCold; i++) {
      if (t.shoe.cutReached()) break;
      var tcBefore = MITB.trueCount(t.visibleCount(), t.shoe.decksRemaining());
      if (tcBefore <= 0) {
        sawCold = true;
        eq(MITB.judgeExitTiming(tcBefore, true), 'timely', '냉각(TC≤0) 시점 빠지기 = 적시 퇴장');
        timelyJudged = true;
        break;
      }
      t.startRound(500);
      MITB.autoPlayBasic(t);
      roundsPlayed++;
    }
  }
  ok(sawHot, '핫 테이블 입장 확인');
  ok(sawCold, '플레이 중 TC ≤ 0 냉각 도달 확인 (총 ' + roundsPlayed + '판)');
  ok(earlyJudged && timelyJudged, '조기 퇴장·적시 퇴장 판정 모두 확인');
})();

/* ── 13. 스포터 자동 딜 100판: 슈 일치 · 예외 없음 ───── */
(function () {
  var t = new MITB.Table({ decks: 6, bankroll: 100000, practice: true, rng: MITB.makeRng(2026) });
  var countOk = 0, shoesUsed = 1;
  for (var i = 0; i < 100; i++) {
    if (t.shoe.cutReached()) { t.shuffleShoe(); shoesUsed++; }
    t.startRound(MITB.SPOTTER_BET);
    MITB.autoPlayBasic(t);
    var actual = MITB.spotterActual(t.shoe.runningCount, t.shoe.decksRemaining());
    if (actual.tc === t.shoe.trueCount() && Math.abs(actual.exactTrueCount - t.shoe.runningCount / (t.shoe.remaining() / 52)) < 1e-9) countOk++;
    if (t.round.phase !== 'settled') { countOk = -999; break; }
  }
  eq(countOk, 100, '스포터 자동 딜 100판 모두 정산·RC/TC 일치');
  ok(shoesUsed >= 1, '사용한 슈 ' + shoesUsed + '개');
  eq(t.heat, 0, '스포터 연습 감시 0');
  eq(t.backedOff, false, '스포터 연습 백오프 없음');
})();

/* ── 결과 ─────────────────────────────────────────── */
console.log('');
if (fail) {
  console.log('실패 ' + fail + '건:');
  failures.forEach(function (f) { console.log('  ✗ ' + f); });
}
console.log((fail ? 'FAIL' : 'ALL PASS') + ' — 통과 ' + pass + ' / 실패 ' + fail);
process.exit(fail ? 1 : 0);
