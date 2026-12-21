/* MIT BLACKJACK v7 — 실전 BP 전용 (스포터 4명 · TC +3 · RC 1회 알림 · 디스카드 트레이 · 목표 2배)
 * 단위 테스트 + 정적 UI 검증
 * 실행: node tests/mit-blackjack-v7.test.js
 *
 *  · 스포터 호출 조건 TC ≥ +3 (기존 +2 상향)
 *  · 실제 Hi-Lo 슈 워밍업으로 TC ≥ +3.0 테이블 생성 (가짜 숫자 금지) · 진입 RC 1회 알림 후 비노출 상태 전환
 *  · (v8 반영) 실전 전 난이도 RC·TC·남은 덱 모두 숨김 노출 규칙
 *  · 디스카드 트레이 높이 비율 = 실제 버려진 카드 / (decks·52), 1덱=52장 눈금, 숫자 라벨 없음
 *  · 핵심 목표 2배 $20,000 → $40,000 · Heat(최소 베팅 $250 기준) · 백오프/파산
 *  · 연습 · 빅 플레이어 편(v6) 기존 기능 유지 · 밸런스 시뮬레이터 달성률 확인
 */
'use strict';

var fs = require('fs');
var path = require('path');
var MITB = require(path.join(__dirname, '..', 'docs', 'mit-blackjack', 'engine.js'));
var BAL = require(path.join(__dirname, 'mit-blackjack-v7-balance.js'));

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

/* ── 1. v7 상수와 목표 2배 ─────────────────────────── */
(function () {
  eq(MITB.BP_CALL_TC, 3, '스포터 호출 기준 TC ≥ +3');
  eq(MITB.BP_MIN_BET, 250, '실전 BP 최소 베팅 $250');
  eq(MITB.MAX_BET, 5000, '실전 BP 최대 베팅 $5,000');
  eq(MITB.START_BANKROLL, 20000, '시작 뱅크롤 $20,000');
  eq(MITB.TARGET_MULTIPLIER, 2, '핵심 목표 배수 2배');
  eq(MITB.BP_GOAL, 40000, '목표 $40,000 = 시작 $20,000의 2배');
  eq(MITB.BP_GOAL, MITB.START_BANKROLL * MITB.TARGET_MULTIPLIER, 'BP_GOAL = START_BANKROLL × 2');
  eq(MITB.SPOTTER_COUNT, 4, '스포터 4명');
  eq(MITB.SPOTTER_LABELS.join(''), 'ABCD', '스포터 A~D');
  eq(MITB.BP_ONLY_PRESETS.join(','), '250,500,1000,2500,5000', 'BP 베팅 프리셋 $250~$5,000');
  eq(MITB.nextSpotterIndex(0), 1, '스포터 A 다음은 B');
  eq(MITB.nextSpotterIndex(2), 3, '스포터 C 다음은 D');
  eq(MITB.nextSpotterIndex(3), 0, '스포터 D 다음은 A (순환)');
})();

/* ── 2. TC ≥ +3 스포터 호출 조건 ─────────────────────── */
(function () {
  eq(MITB.shouldCallBP(2), false, 'TC +2 → 호출 안 함 (기존 +2 기준 폐기)');
  eq(MITB.shouldCallBP(3), true, 'TC +3 → 스포터 호출');
  eq(MITB.shouldCallBP(4), true, 'TC +4 → 스포터 호출');
  eq(MITB.shouldCallBP(2.99), false, 'TC +2.99 → 호출 안 함');
  eq(MITB.shouldCallBP(-1), false, 'TC −1 → 호출 안 함');
  /* 스포터가 보는 실제 RC/TC 기준: RC +14 ÷ 4덱 = TC +3 → 호출 */
  var a = MITB.spotterActual(14, 4);
  eq(a.tc, 3, 'RC +14 ÷ 4덱 = TC +3');
  eq(a.shouldCallBP, true, 'TC +3 → 호출');
  var b = MITB.spotterActual(8, 4);
  eq(b.tc, 2, 'RC +8 ÷ 4덱 = TC +2');
  eq(b.shouldCallBP, false, 'TC +2 → 대기');
})();

/* ── 3. 스포터 호출 테이블: 실제 슈 Hi-Lo 워밍업 TC ≥ +3.0 ─ */
(function () {
  var total = 0, attemptsTotal = 0, maxAttempts = 0, minTc = 99, maxTc = -99, minDecks = 99, minRemaining = 99;
  var maxRatioDiff = 0;
  [4, 6, 8].forEach(function (decks) {
    for (var seed = 1; seed <= 10; seed++) {
      var table = new MITB.Table({
        decks: decks, bankroll: 1e9, practice: true, rng: MITB.makeRng(seed * 7919 + decks)
      });
      var res = MITB.warmUpSpotterTable(table);
      total++;
      ok(res.ok, decks + '덱 seed ' + seed + ' 스포터 호출 테이블 워밍업 성공');
      if (!res.ok) continue;
      attemptsTotal += res.attempts;
      if (res.attempts > maxAttempts) maxAttempts = res.attempts;
      if (res.exactTrueCount < minTc) minTc = res.exactTrueCount;
      if (res.exactTrueCount > maxTc) maxTc = res.exactTrueCount;
      if (res.decksRemaining < minDecks) minDecks = res.decksRemaining;
      var shoe = table.shoe;
      ok(res.exactTrueCount >= 3.0, '정확 TC ≥ 3.0 (' + res.exactTrueCount.toFixed(2) + ')');
      ok(res.exactTrueCount <= MITB.SPOTTER_WARM_MAX_TC, '정확 TC ≤ ' + MITB.SPOTTER_WARM_MAX_TC);
      ok(res.trueCount >= MITB.BP_CALL_TC, '표시 TC ≥ +3 (' + res.trueCount + ')');
      ok(!shoe.cutReached(), '컷 카드 전 호출');
      ok(res.decksRemaining >= MITB.BP_WARM_MIN_DECKS, '남은 덱 ≥ 1.5 (' + res.decksRemaining.toFixed(2) + ')');
      eq(shoe.runningCount, res.runningCount, 'runningCount = 슈의 실제 RC');
      near(shoe.decksRemaining(), res.decksRemaining, 1e-9, 'decksRemaining 일치');
      near(shoe.exactTrueCount(), res.exactTrueCount, 1e-9, 'exactTrueCount 일치');
      eq(shoe.trueCount(), res.trueCount, 'shoe.trueCount() 일치');
      eq(res.trueCount, MITB.trueCount(res.runningCount, res.decksRemaining), 'TC 공식 일치');
      /* 실제 슈 검증: 남은 카드 Hi-Lo 합 = −RC, 남은 카드 수 = 전체 − dealt */
      var remainHiLo = 0;
      shoe.cards.forEach(function (c) { remainHiLo += MITB.hiLo(c); });
      eq(remainHiLo, -res.runningCount, '남은 카드 Hi-Lo 합 = −runningCount (실제 카드 분배)');
      eq(shoe.remaining() + res.dealt, decks * 52, '남은 카드 + 딜된 카드 = 전체');
      if (shoe.remaining() < minRemaining) minRemaining = shoe.remaining();
      eq(table.heat, 0, '워밍업은 감시와 무관');
      /* 디스카드 트레이 비율 = 실제 dealt/(decks*52) */
      var info = MITB.discardTrayInfoFromShoe(shoe);
      var expect = shoe.dealtCount / (decks * 52);
      near(info.ratio, expect, 1e-12, '트레이 비율 = dealt/(decks*52)');
      var d = Math.abs(info.ratio - expect);
      if (d > maxRatioDiff) maxRatioDiff = d;
    }
  });
  eq(total, 30, '4·6·8덱 × 10시드 = 30회 워밍업');
  ok(minTc >= 3.0 && maxTc <= MITB.SPOTTER_WARM_MAX_TC, '워밍업 정확 TC 3.0~' + MITB.SPOTTER_WARM_MAX_TC + ' (' + minTc.toFixed(2) + '~' + maxTc.toFixed(2) + ')');
  ok(minDecks >= 1.5, '워밍업 최소 남은 덱 1.5 이상 (' + minDecks.toFixed(2) + ')');
  ok(maxAttempts <= 200, '워밍업 시도 횟수 합리적 (최대 ' + maxAttempts + ')');
  near(maxRatioDiff, 0, 1e-9, '트레이 비율 오차 0');
  console.log('  ℹ 스포터 호출 워밍업: ' + total + '회 성공 · 평균 시도 ' + (attemptsTotal / total).toFixed(1) +
    '회 · 정확 TC ' + minTc.toFixed(2) + '~' + maxTc.toFixed(2) + ' · 최소 남은 덱 ' + minDecks.toFixed(2));
})();

/* ── 4. 진입 RC 1회 알림 → 이후 비노출 상태 전환 ────── */
(function () {
  /* 실제 워밍업한 슈의 RC 로 알림 문구 생성 */
  var table = new MITB.Table({ decks: 6, bankroll: 1e9, practice: true, rng: MITB.makeRng(4242) });
  var res = MITB.warmUpSpotterTable(table);
  ok(res.ok, '실제 슈 워밍업 성공');
  var entry = new MITB.SpotterEntry('A', table.shoe.runningCount);
  eq(entry.rc, table.shoe.runningCount, '진입 알림 RC = 실제 슈 runningCount');
  ok(entry.rc > 0, '워밍업 직후 RC 양수 (' + entry.rc + ')');
  eq(entry.text, '스포터 A: 현재 RC +' + table.shoe.runningCount, '알림 문구 형식');
  eq(entry.shows, 1, '입장 시 1회 표시');
  eq(entry.canShow(), true, '입장 직후 표시 가능');
  eq(entry.reveal(), entry.text, '첫 표시 텍스트');
  eq(entry.closed, false, '아직 닫히지 않음');
  /* 확인을 누르거나 첫 딜이 시작되면 닫힘 → 다시 보여주지 않는다 */
  entry.dismiss('confirm');
  eq(entry.closed, true, '확인 후 닫힘');
  eq(entry.canShow(), false, '닫힌 뒤 표시 불가');
  eq(entry.reveal(), null, '닫힌 뒤 텍스트 반환 없음');
  eq(entry.closedBy, 'confirm', '닫힘 사유 기록');
  entry.dismiss('first-deal');
  eq(entry.closedBy, 'confirm', '이미 닫힌 알림은 다시 닫히지 않음');
  eq(entry.reveal(), null, '이후 재노출 없음');

  var e2 = new MITB.SpotterEntry('B', 14);
  eq(e2.text, '스포터 B: 현재 RC +14', '예시 문구: 스포터 B: 현재 RC +14');
  e2.dismiss('first-deal');
  eq(e2.canShow(), false, '첫 딜로 닫히면 비노출');
  eq(e2.closedBy, 'first-deal', '첫 딜 닫힘 사유');
  var neg = MITB.spotterEntryText('C', -5);
  eq(neg, '스포터 C: 현재 RC -5', '음수 RC 표기');
})();

/* ── 5. 난이도별 표시 규칙 ───────────────────────────── */
(function () {
  [4, 6, 8].forEach(function (d) {
    var v = MITB.realCountVisibility(d);
    eq(v.showRC, false, d + '덱: RC 숨김');
    eq(v.showTC, false, d + '덱: TC 숨김 (v8 전 난이도)');
    eq(v.showDecksRemaining, false, d + '덱: 남은 덱 수 숨김');
    eq(v.showShoeProgress, false, d + '덱: 슈 진행률 숨김');
    eq(v.showBpSignal, false, d + '덱: BP 투입 타이밍 배지 숨김');
    eq(v.showDiscardTray, true, d + '덱: 디스카드 트레이 표시');
  });
})();

/* ── 6. 디스카드 트레이 높이 비율 일치 ───────────────── */
(function () {
  var t0 = MITB.discardTrayInfo(0, 6);
  eq(t0.ratio, 0, '버린 카드 0 → 비율 0');
  eq(t0.deckMarks, 5, '6덱: 1덱 단차 눈금 5개');
  var t1 = MITB.discardTrayInfo(52, 6);
  near(t1.ratio, 52 / 312, 1e-12, '52장 버림 → 1/6 높이');
  eq(t1.fullDecks, 1, '52장 = 1덱');
  near(t1.usedDecks, 1, 1e-12, 'usedDecks 1');
  near(t1.remainingDecks, 5, 1e-12, '남은 덱 5');
  eq(t1.stepFraction, 0, '1덱 정확히 채우면 단차 0');

  [4, 6, 8].forEach(function (d) {
    var total = d * 52;
    [0, 52, 130, Math.floor(total * 0.75), total].forEach(function (dealt) {
      var info = MITB.discardTrayInfo(dealt, d);
      near(info.ratio, dealt / total, 1e-12, d + '덱 ' + dealt + '장 비율 = dealt/(decks*52)');
      near(info.ratio * 100, dealt / total * 100, 1e-9, d + '덱 ' + dealt + '장 높이 % 일치');
      near(info.dealt + info.remainingDecks * 52, total, 1e-9, d + '덱 남은 장수 보존');
    });
    eq(MITB.discardTrayInfo(0, d).deckMarks, d - 1, d + '덱 눈금 = ' + (d - 1) + '개 (1덱 단위)');
  });
  eq(MITB.discardTrayInfo(999, 4).ratio, 1, '초과 버림은 1로 제한');
  eq(MITB.discardTrayInfo(-5, 4).ratio, 0, '음수는 0으로 제한');

  /* 실제 슈에서 딜하면서 비율이 실제 dealtCount 와 함께 증가 */
  var table = new MITB.Table({ decks: 4, bankroll: 1e9, practice: true, rng: MITB.makeRng(88) });
  var info0 = MITB.discardTrayInfoFromShoe(table.shoe);
  eq(info0.ratio, 0, '새 슈는 트레이 비어 있음');
  table.startRound(25);
  var info1 = MITB.discardTrayInfoFromShoe(table.shoe);
  ok(info1.dealt >= 4, '한 판 딜 후 버려진 카드 ≥ 4 (' + info1.dealt + ')');
  near(info1.ratio, table.shoe.dealtCount / 208, 1e-12, '딜 후 트레이 비율 = dealtCount / 208');
  ok(info1.ratio > info0.ratio, '딜 후 트레이 높이 증가');
})();

/* ── 7. 실전 BP 테이블: 뱅크롤 $20,000 · 목표 $40,000 · 감시/백오프/파산 ─ */
(function () {
  var t = new MITB.Table({
    decks: 6, bankroll: MITB.START_BANKROLL, goal: MITB.BP_GOAL,
    minBet: MITB.BP_MIN_BET, maxBet: MITB.MAX_BET, coolAtMin: false, rng: MITB.makeRng(7)
  });
  eq(t.bankroll, 20000, '시작 뱅크롤 $20,000');
  eq(t.goal, 40000, '목표 $40,000');
  eq(t.canBet(250), true, '$250 베팅 가능');
  eq(t.canBet(25), false, '$25 베팅 불가 (BP 전용 테이블)');
  eq(t.canBet(5000), true, '$5,000 베팅 가능');
  eq(t.canBet(5001), false, '$5,000 초과 불가');

  /* Heat — v6($25 기준)는 $1,000 승리 +11 로 10여 판 만에 백오프 → v7 은 BP 최소 베팅 $250 기준 */
  var v6w1000 = MITB.heatDelta({ bet: 1000, minBet: 25, net: 1000, heat: 0 });
  var v7w1000 = MITB.heatDelta({ bet: 1000, minBet: 250, net: 1000, heat: 0, coolMinBet: false });
  var v7w5000 = MITB.heatDelta({ bet: 5000, minBet: 250, net: 5000, heat: 0, coolMinBet: false });
  ok(v6w1000 > 10, '참고: v6 $25 기준 $1,000 승리 감시 +' + v6w1000.toFixed(1));
  ok(v7w1000 > 1 && v7w1000 < 4, 'v7 $250 기준 $1,000 승리 감시 +' + v7w1000.toFixed(2));
  ok(v7w5000 > 5 && v7w5000 < 10, 'v7 $250 기준 $5,000 승리 감시 +' + v7w5000.toFixed(2));
  ok(v7w5000 > v7w1000, '$5,000 승리가 $1,000 승리보다 더 눈에 띈다');
  eq(MITB.heatDelta({ bet: 250, minBet: 250, net: 250, heat: 10, coolMinBet: false }), 0, 'BP 최소 베팅 $250 은 냉각/가열 없음 (0)');
  eq(MITB.heatDelta({ bet: 250, minBet: 250, net: 250, heat: 10 }), -1.5, '기존(v6) 기본 coolMinBet 미지정 시 $25 냉각 유지');
  ok(MITB.heatDelta({ bet: 1000, minBet: 250, net: -1000, heat: 0, coolMinBet: false }) > 0, '$1,000 패배도 감시 소폭 상승');

  /* Table 실제 반영: $250 판은 감시 변화 0, $1,000 승리는 +2.41 */
  t.heat = 10;
  t.round = { bet: 250, net: 250, returnAmount: 250, settledApplied: false };
  t.finishRound();
  eq(t.heat, 10, '$250 판은 감시 유지 (coolAtMin=false)');
  t.heat = 0; t.winStreak = 0;
  t.round = { bet: 1000, net: 1000, returnAmount: 2000, settledApplied: false };
  t.finishRound();
  near(t.heat, v7w1000, 1e-9, 'Table 이 실제 heatDelta($250 기준) 반영');

  /* 목표 2배 달성 */
  var g = new MITB.Table({
    decks: 6, bankroll: 39500, goal: MITB.BP_GOAL, minBet: MITB.BP_MIN_BET, maxBet: MITB.MAX_BET, coolAtMin: false
  });
  g.bankroll = 39499;
  g.round = { bet: 500, net: 500, returnAmount: 500, settledApplied: false };
  g.finishRound();
  eq(g.bankroll, 39999, '$39,999 까지 상승');
  ok(!g.goalReached, '$40,000 미만($39,999)은 아직 목표 미달');
  g.bankroll = 39000;
  g.round = { bet: 500, net: 500, returnAmount: 1000, settledApplied: false };
  g.finishRound();
  eq(g.bankroll, 40000, '$40,000 도달');
  eq(g.goalReached, true, '$40,000 도달 시 목표 달성 = 시작의 2배');

  /* 파산: $250 미만 */
  var b = new MITB.Table({
    decks: 6, bankroll: 200, goal: MITB.BP_GOAL, minBet: MITB.BP_MIN_BET, maxBet: MITB.MAX_BET, coolAtMin: false
  });
  b.round = { bet: 250, net: -250, returnAmount: 0, settledApplied: false };
  b.finishRound();
  eq(b.bankrupt, true, '뱅크롤 $250 미만 → 파산');

  /* 백오프: 감시 100% */
  t.heat = 99;
  t.round = { bet: 5000, net: 5000, returnAmount: 10000, settledApplied: false };
  t.finishRound();
  eq(t.backedOff, true, '감시 100% 도달 → 백오프');
  eq(t.heat, 100, '감시 상한 100%');
})();

/* ── 8. 실전 BP 통합: 스포터 호출 → 입장 RC 1회 → 첫 딜 후 닫힘 → 다음 스포터 ─ */
(function () {
  var player = new MITB.Table({
    decks: 6, bankroll: MITB.START_BANKROLL, goal: MITB.BP_GOAL,
    minBet: MITB.BP_MIN_BET, maxBet: MITB.MAX_BET, coolAtMin: false, rng: MITB.makeRng(1001)
  });
  var team = MITB.SPOTTER_LABELS.map(function (label, i) {
    return { label: label, table: new MITB.Table({ decks: 6, bankroll: 1e9, practice: true, rng: MITB.makeRng(2000 + i) }) };
  });
  var idx = 0;
  function seat(i) {
    var spot = team[i];
    var res = MITB.warmUpSpotterTable(spot.table);
    ok(res.ok, '스포터 ' + spot.label + ' 호출 테이블 워밍업');
    player.shoe = spot.table.shoe; /* 스포터 테이블의 실제 슈를 그대로 넘겨받는다 */
    idx = i;
    return new MITB.SpotterEntry(spot.label, player.shoe.runningCount);
  }
  var entryA = seat(0);
  eq(entryA.label, 'A', '첫 호출 스포터 A');
  eq(entryA.rc, player.shoe.runningCount, '입장 RC = 스포터 테이블 슈의 실제 RC');
  ok(player.shoe.trueCount() >= 3, '호출 테이블 TC ≥ +3 (' + player.shoe.trueCount() + ')');
  eq(entryA.canShow(), true, '입장 직후 RC 알림 표시');
  /* 첫 딜 시작 → 알림 닫힘 */
  entryA.dismiss('first-deal');
  eq(entryA.canShow(), false, '첫 딜 후 스포터 RC 알림 비노출');

  /* 한 판 진행: 기본 전략 + 보험(TC≥3 은 실제 보이는 TC 기준) */
  var bet = MITB.BP_ONLY_PRESETS[2]; /* $1,000 */
  var r = player.startRound(bet);
  ok(!!r, '실전 BP 라운드 시작');
  var guard = 0;
  while (r.phase !== 'settled') {
    if (guard++ > 120) { ok(false, '라운드 정체'); break; }
    if (r.phase === 'insurance') {
      var tcVis = MITB.trueCount(player.visibleCount(), player.shoe.decksRemaining());
      player.takeInsurance(tcVis >= MITB.INSURANCE_TC);
      continue;
    }
    if (r.phase === 'play') {
      var acts = player.availableActions();
      var h = r.currentHand();
      var a = MITB.basicStrategy(h.cards, r.upValue, {
        canDouble: acts.indexOf('double') >= 0,
        canSplit: acts.indexOf('split') >= 0,
        canSurrender: acts.indexOf('surrender') >= 0
      });
      if (acts.indexOf(a) < 0) a = 'stand';
      player.act(a);
    }
  }
  eq(r.phase, 'settled', '라운드 정산 완료');
  eq(player.rounds, 1, '플레이한 판 1');
  ok(player.heat > 0, '$1,000 베팅 판은 감시 상승 (' + player.heat.toFixed(2) + '%)');
  ok(Number.isFinite(player.bankroll), '뱅크롤 숫자 유효');
  var tray = MITB.discardTrayInfoFromShoe(player.shoe);
  ok(tray.ratio > 0 && tray.ratio <= 0.75, '트레이 비율 0~0.75 (' + tray.ratio.toFixed(3) + ')');
  near(tray.dealt, player.shoe.dealtCount, 1e-9, '트레이 dealt = 슈 dealtCount');

  /* 테이블 빠지기 → 다음 스포터(TC +3) 테이블로 전환 */
  var next = MITB.nextSpotterIndex(idx, team.length);
  eq(next, 1, '다음 스포터 = B');
  var entryB = seat(next);
  eq(entryB.label, 'B', '스포터 B 진입 알림');
  eq(entryB.rc, player.shoe.runningCount, '스포터 B RC = 새 테이블 실제 RC');
  ok(player.shoe.trueCount() >= 3, '스포터 B 테이블도 TC ≥ +3 (' + player.shoe.trueCount() + ')');
  eq(entryB.canShow(), true, '새 테이블 입장 시 RC 1회 알림');
  ok(team[0].table.shoe !== player.shoe, '이전 테이블 슈와 다른 실제 슈');
  /* 순환 확인: B→C→D→A */
  eq(MITB.nextSpotterIndex(1), 2, 'B 다음 C');
  eq(MITB.nextSpotterIndex(2), 3, 'C 다음 D');
  eq(MITB.nextSpotterIndex(3), 4 % 4, 'D 다음 A');
})();

/* ── 9. 연습 · 빅 플레이어 편(v6) 기존 기능 유지 ───────── */
(function () {
  eq(MITB.BP_WARM_MIN_TC, 2.0, '연습 BP 워밍업 하한 TC +2.0 유지');
  eq(MITB.BP_WARM_MAX_TC, 5.0, '연습 BP 워밍업 상한 TC +5.0 유지');
  eq(MITB.PRACTICE_BANKROLL, 100000, '연습 가상 뱅크롤 $100,000 유지');
  eq(MITB.BP_DEFAULT_BET, 500, '연습 기본 베팅 $500 유지');
  var table = new MITB.Table({ decks: 6, bankroll: MITB.PRACTICE_BANKROLL, practice: true, rng: MITB.makeRng(31337) });
  var res = MITB.warmUpHotTable(table); /* 기본값 = 연습 BP 워밍업 TC 2~5 */
  ok(res.ok, '연습 BP 핫 테이블 워밍업 성공');
  ok(res.trueCount >= 2 && res.trueCount <= 5, '연습 BP 워밍업 TC 2~5 (' + res.trueCount + ')');
  ok(res.exactTrueCount >= 2.0 && res.exactTrueCount <= 5.0, '연습 BP 정확 TC 2.0~5.0 (' + res.exactTrueCount.toFixed(2) + ')');
  /* 연습 화면은 RC·TC·남은 덱 모두 표시 — 엔진 값 그대로 접근 가능 */
  eq(table.shoe.trueCount(), res.trueCount, '연습 BP RC·TC 표시용 실제 값 유지');
  eq(table.shoe.decksRemaining(), res.decksRemaining, '연습 BP 남은 덱 표시용 실제 값 유지');
  eq(table.shoe.runningCount, res.runningCount, '연습 BP RC 표시용 실제 값 유지');
  /* 연습 테이블 감시·백오프 없음 */
  table.heat = 99;
  table.round = { bet: 5000, net: 5000, returnAmount: 10000, settledApplied: false };
  table.finishRound();
  eq(table.heat, 99, '연습 BP 감시 변화 없음');
  eq(table.backedOff, false, '연습 BP 백오프 없음');
  /* 기본 전략·보험·퇴장 판정 유지 */
  eq(MITB.judgeExitTiming(0, true), 'timely', '연습 BP 퇴장 판정: TC 0 빠지기 적시');
  eq(MITB.judgeExitTiming(-2, true), 'timely', '연습 BP 퇴장 판정: TC −2 빠지기 적시');
  eq(MITB.judgeExitTiming(1, true), 'early', '연습 BP 퇴장 판정: TC +1 빠지기 조기');
  eq(MITB.judgeInsurance(3, true).ok, true, '연습 BP 보험 TC +3 듣기 정답');
  eq(MITB.judgeInsurance(3, false).ok, false, '연습 BP 보험 TC +3 아니오 오답');
})();

/* ── 10. 밸런스 시뮬레이션: 목표 2배 달성률 0% 아님 · 난이도 순서 ── */
(function () {
  var samples = BAL.run(120, 800, 777001);
  samples.rows.forEach(function (r) {
    ok(r.goalPct >= 5, r.decks + '덱 목표 2배($40,000) 달성률 5% 이상 (실제 ' + r.goalPct + '%)');
    ok(r.goalPct <= 60, r.decks + '덱 목표 달성률 60% 이하 (' + r.goalPct + '%)');
    ok(r.backoffPct > 0, r.decks + '덱 백오프 경로 존재 (' + r.backoffPct + '%)');
    ok(r.warmFailPct === 0, r.decks + '덱 스포터 워밍업 실패 0%');
  });
  var r4 = samples.rows[0], r8 = samples.rows[2];
  ok(r4.goalPct >= r8.goalPct - 5, '쉬움(4덱) 달성률이 어려움(8덱)보다 낮지 않음 (' + r4.goalPct + '% vs ' + r8.goalPct + '%)');
  var hp = samples.heatPacing;
  eq(hp.deltas.win250At0, 0, '시뮬 감시: $250 승리 0');
  ok(hp.deltas.win1000At0 < hp.deltas.win5000At0, '시뮬 감시: $5,000 승리가 더 큼');
  console.log('  ℹ 밸런스 샘플(120회): 목표% 4덱 ' + r4.goalPct + ' · 6덱 ' + samples.rows[1].goalPct +
    ' · 8덱 ' + r8.goalPct + ' / 백오프% ' + r4.backoffPct + ' · ' + samples.rows[1].backoffPct + ' · ' + r8.backoffPct);
})();

/* ── 11. 정적 UI 검증: index.html / script.js ────────── */
(function () {
  var base = path.join(__dirname, '..', 'docs', 'mit-blackjack');
  var html = fs.readFileSync(path.join(base, 'index.html'), 'utf8');
  var js = fs.readFileSync(path.join(base, 'script.js'), 'utf8');
  var css = fs.readFileSync(path.join(base, 'style.css'), 'utf8');

  /* 캐시 쿼리 v=12 통일(v12 반영), v11·v10·v9·v8·v7·v6 없음 */
  ok(html.indexOf('style.css?v=12') >= 0, 'index.html: style.css?v=12');
  ok(html.indexOf('engine.js?v=12') >= 0, 'index.html: engine.js?v=12');
  ok(html.indexOf('script.js?v=12') >= 0, 'index.html: script.js?v=12');
  ok(html.indexOf('intro.mp4?v=12') >= 0, 'index.html: 오프닝 영상 v=12');
  eq(html.indexOf('?v=11'), -1, 'index.html: v=11 캐시 쿼리 없음');
  eq(html.indexOf('?v=10'), -1, 'index.html: v=10 캐시 쿼리 없음');
  eq(html.indexOf('?v=9'), -1, 'index.html: v=9 캐시 쿼리 없음');
  eq(html.indexOf('?v=8'), -1, 'index.html: v=8 캐시 쿼리 없음');
  eq(html.indexOf('?v=7'), -1, 'index.html: v=7 캐시 쿼리 없음');
  eq(html.indexOf('?v=6'), -1, 'index.html: v=6 캐시 쿼리 없음');

  /* 모드 구성: 스포터 편 완전 삭제, 빅 플레이어 실전(쉬움/보통/어려움) · 연습 BP · 솔로 플레이 (v10: 일단 방치 → 솔로 플레이) */
  eq(html.indexOf('연습 · 스포터 편'), -1, '시작 화면: 연습 · 스포터 편 삭제');
  eq(html.indexOf('data-mode="spotter"'), -1, '··· 설정: spotter 모드 버튼 삭제');
  eq(html.indexOf('spCheckOverlay'), -1, '스포터 체크 오버레이 삭제');
  eq(js.indexOf('G.sp'), -1, 'script.js: 스포터 편 상태 제거');
  eq(js.indexOf('spotterDeal'), -1, 'script.js: 스포터 편 딜 함수 제거');
  ok(html.indexOf('data-mode="real"') >= 0, '시작 화면: 빅 플레이어 실전 모드');
  ok(html.indexOf('data-mode="bp"') >= 0, '시작 화면: 연습 · 빅 플레이어 편 유지');
  ok(html.indexOf('data-mode="solo"') >= 0, '시작 화면: 솔로 플레이 모드');
  ok(/data-mode="solo"[\s\S]*?<b>솔로 플레이<\/b>/.test(html), '솔로 플레이 카드 이름 정확히 "솔로 플레이"');
  ok(/data-mode="solo"[\s\S]*?<b>솔로 플레이<\/b><span>[^<]*스포터[^<]*빅 플레이어[^<]*<\/span>/.test(html), '솔로 플레이 카드: 스포터·빅 플레이어 역할 혼자 수행 설명');
  ok(html.indexOf('빅 플레이어 · 실전') >= 0, '메인 모드 이름: 빅 플레이어 · 실전');
  ok(html.indexOf('연습 · 빅 플레이어 편') >= 0, '연습 · 빅 플레이어 편 카드 유지');
  ['쉬움 · 4덱', '보통 · 6덱', '어려움 · 8덱'].forEach(function (t) {
    ok(html.indexOf(t) >= 0, '난이도 카드: ' + t);
  });
  ok(html.indexOf('$20,000 → 난이도별 목표') >= 0, '시작 화면 목표 $20,000 → 난이도별 목표 표기 (v10)');
  ok(/id="segMode"[\s\S]*?>BP 실전<\/button>[\s\S]*?>BP 연습<\/button>[\s\S]*?>솔로 플레이<\/button>/.test(html),
    '··· 메뉴 모드: BP 실전 / BP 연습 / 솔로 플레이');

  /* 디스카드 트레이 · 스포터 알림 요소 */
  ok(html.indexOf('id="discardTray"') >= 0, '디스카드 트레이 요소');
  ok(html.indexOf('id="discardFill"') >= 0, '디스카드 트레이 카드 적층');
  ok(html.indexOf('id="discardMarks"') >= 0, '디스카드 트레이 1덱 눈금');
  ok(html.indexOf('id="spotterNotice"') >= 0, '스포터 RC 1회 알림 요소');
  ok(html.indexOf('id="spotterNoticeOk"') >= 0, '스포터 알림 확인 버튼');
  /* 트레이 자체에는 숫자 라벨이 없다 (요소 내부에 텍스트 없음) */
  var trayHtml = html.slice(html.indexOf('id="discardTray"'), html.indexOf('</div>\n    </div>\n    <div class="dealer">'));
  ok(!/\d/.test(trayHtml.replace(/id="[^"]*\d[^"]*"/g, '')), '디스카드 트레이 마크업에 숫자 라벨 없음');
  eq(css.indexOf('.count-row.easy-tc'), -1, 'CSS: 쉬움 TC만 표시 규칙 제거 (v8)');
  ok(css.indexOf('.count-row.off { display: none; }') >= 0, 'CSS: 숨김 행 완전 비표시');

  /* Hi-Lo 카운팅 매뉴얼 섹션 */
  ok(html.indexOf('data-tab="hilo"') >= 0, '매뉴얼: Hi-Lo 카운팅 탭');
  ok(html.indexOf('id="manualPaneHilo"') >= 0, '매뉴얼: Hi-Lo 카운팅 패널');
  ok(html.indexOf('2 · 3 · 4 · 5 · 6</b><span>+1') >= 0, 'Hi-Lo 점수표: 2~6 → +1');
  ok(html.indexOf('7 · 8 · 9</b><span>0') >= 0, 'Hi-Lo 점수표: 7~9 → 0');
  ok(html.indexOf('10 · J · Q · K · A</b><span>−1') >= 0, 'Hi-Lo 점수표: 10~A → −1');
  ok(html.indexOf('TC = RC ÷ 남은 덱 수') >= 0, 'Hi-Lo: TC 변환 공식');
  ok(html.indexOf('디스카드 트레이') >= 0, 'Hi-Lo: 버려진 카드 더미로 남은 덱 추정 팁');
  ok(html.indexOf('스포터 호출은 <em>TC +3 이상</em>') >= 0, 'Hi-Lo: 진입 기준 TC +3 이상');
  ok(html.indexOf('TC 0 이하') >= 0, 'Hi-Lo: 퇴장 기준 TC 0 이하');
  ok(html.indexOf('실전 전 난이도(쉬움·보통·어려움) = RC·TC·남은 덱 수 모두 숨김') >= 0, '용어: 실전 전 난이도 숨김 규칙 연결 (v8)');
  ok(html.indexOf('실전은 난이도와 관계없이 RC·TC·남은 덱 모든 숫자를 숨긴다') >= 0, 'Hi-Lo: 실전 화면 표시 규칙 연결 (v8)');
  eq(html.indexOf('TC만 표시'), -1, 'index.html: TC만 표시 문구 제거 (v8)');
  eq(js.indexOf('easyTc'), -1, 'script.js: 쉬움 TC 예외 제거 (v8)');
  ok(js.indexOf("name === 'hilo'") >= 0, 'script.js: Hi-Lo 탭 전환');
  ok(js.indexOf('M.discardTrayInfo') >= 0, 'script.js: 트레이 높이 = discardTrayInfo.ratio');
  ok(js.indexOf("el.setAttribute('data-ratio'") >= 0, 'script.js: 트레이 data-ratio 기록');
})();

/* ── 결과 ─────────────────────────────────────────── */
console.log('');
if (fail) {
  console.log('실패 ' + fail + '건:');
  failures.forEach(function (f) { console.log('  ✗ ' + f); });
}
console.log((fail ? 'FAIL' : 'ALL PASS') + ' — 통과 ' + pass + ' / 실패 ' + fail);
process.exit(fail ? 1 : 0);
