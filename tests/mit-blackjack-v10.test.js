/* MIT BLACKJACK v10 — BP 실전 난이도별 목표 금액 ($30k / $40k / $50k)
 * 단위 테스트 + 정적 UI 검증
 * 실행: node tests/mit-blackjack-v10.test.js
 *
 *  · 쉬움 · 4덱: 목표 $30,000 (+50%)
 *  · 보통 · 6덱: 목표 $40,000 (+100%)
 *  · 어려움 · 8덱: 목표 $50,000 (+150%)
 *  · 시작 금액 $20,000 유지 · BP_GOAL 상수($40,000) 호환 · 일단 방치(goalForDecks $30,000) 유지
 *  · 정산 기록(mitb.records.v1) goal 필드에 해당 난이도 목표 저장
 *  · 시작 화면 난이도 카드·인게임 목표 진행·정산 화면·매뉴얼 표기 · 캐시 v=10
 */
'use strict';

var fs = require('fs');
var path = require('path');
var MITB = require(path.join(__dirname, '..', 'docs', 'mit-blackjack', 'engine.js'));

var pass = 0, fail = 0, failures = [];
function ok(cond, label) {
  if (cond) pass++;
  else { fail++; failures.push(label); }
}
function eq(a, b, label) { ok(a === b, label + ' (기대 ' + b + ', 실제 ' + a + ')'); }

/* ── 1. 난이도별 목표 상수 · 헬퍼 ─────────────────────── */
(function () {
  eq(MITB.START_BANKROLL, 20000, '시작 금액 $20,000 유지');
  ok(MITB.BP_GOALS && typeof MITB.BP_GOALS === 'object', 'BP_GOALS 맵 존재');
  eq(MITB.BP_GOALS[4], 30000, 'BP_GOALS[4] = $30,000');
  eq(MITB.BP_GOALS[6], 40000, 'BP_GOALS[6] = $40,000');
  eq(MITB.BP_GOALS[8], 50000, 'BP_GOALS[8] = $50,000');
  eq(MITB.bpGoalForDecks(4), 30000, 'bpGoalForDecks(4) = $30,000');
  eq(MITB.bpGoalForDecks(6), 40000, 'bpGoalForDecks(6) = $40,000');
  eq(MITB.bpGoalForDecks(8), 50000, 'bpGoalForDecks(8) = $50,000');
  eq(MITB.bpGoalForDecks(5), 40000, '알 수 없는 덱 수는 6덱 기본값 $40,000');
  eq(MITB.bpGoalForDecks(undefined), 40000, '덱 수 미지정 시 $40,000');

  /* 목표 비율: 시작 $20,000 대비 +50% / +100% / +150% */
  [4, 6, 8].forEach(function (d) {
    var ratio = Math.round((MITB.bpGoalForDecks(d) / MITB.START_BANKROLL - 1) * 100);
    eq(ratio, d === 4 ? 50 : d === 6 ? 100 : 150, d + '덱 목표 비율 +' + ratio + '%');
  });
  ok(MITB.bpGoalForDecks(4) < MITB.bpGoalForDecks(6) && MITB.bpGoalForDecks(6) < MITB.bpGoalForDecks(8),
    '난이도가 어려울수록 목표가 높다 ($30k < $40k < $50k)');

  /* v7~v9 호환 상수 · 일단 방치 모드 기존 목표는 그대로 */
  eq(MITB.BP_GOAL, 40000, '기존 BP_GOAL 상수 $40,000 유지 (6덱 기본값)');
  eq(MITB.BP_GOAL, MITB.BP_GOALS[6], 'BP_GOAL = BP_GOALS[6]');
  [4, 6, 8].forEach(function (d) {
    eq(MITB.goalForDecks(d), 30000, d + '덱 일단 방치(goalForDecks) 목표 $30,000 유지');
  });
  eq(MITB.TARGET_MULTIPLIER, 2, '기존 TARGET_MULTIPLIER 2 유지');
})();

/* ── 2. Table 목표 도달 판정: 덱별 목표 금액 ───────────── */
(function () {
  function settleRound(table, bet, returnAmount) {
    table.round = { bet: bet, net: returnAmount - bet, returnAmount: returnAmount, settledApplied: false };
    table.finishRound();
  }
  function mk(decks, bankroll) {
    return new MITB.Table({
      decks: decks, bankroll: bankroll, goal: MITB.bpGoalForDecks(decks),
      minBet: MITB.BP_MIN_BET, maxBet: MITB.MAX_BET, coolAtMin: false, rng: MITB.makeRng(1010)
    });
  }

  /* 쉬움 4덱: $29,999 미달 → $30,000 달성 */
  var t4 = mk(4, 20000);
  eq(t4.goal, 30000, '4덱 실전 테이블 목표 $30,000');
  t4.bankroll = 29499;
  settleRound(t4, 500, 500); /* 29499 + 500 = 29999 */
  eq(t4.bankroll, 29999, '4덱: $29,999 도달');
  eq(t4.goalReached, false, '4덱: $29,999는 목표 미달');
  settleRound(t4, 250, 250); /* +250 → 30249? 29999+250=30249 */
  /* 정확히 $30,000 경계도 별도 확인 */
  var t4b = mk(4, 20000);
  t4b.bankroll = 29750;
  settleRound(t4b, 250, 250); /* 30000 */
  eq(t4b.bankroll, 30000, '4덱: 정확히 $30,000');
  eq(t4b.goalReached, true, '4덱: $30,000에서 목표 달성');
  eq(t4.goalReached, true, '4덱: $30,000 초과($30,249)에서도 목표 달성');

  /* 보통 6덱: $30,000/$39,999 미달 → $40,000 달성 */
  var t6 = mk(6, 20000);
  eq(t6.goal, 40000, '6덱 실전 테이블 목표 $40,000');
  t6.bankroll = 39750;
  settleRound(t6, 250, 250); /* 40000 */
  eq(t6.bankroll, 40000, '6덱: 정확히 $40,000');
  eq(t6.goalReached, true, '6덱: $40,000에서 목표 달성');
  var t6b = mk(6, 20000);
  t6b.bankroll = 30000;
  settleRound(t6b, 250, 250); /* 30250, 4덱 목표 $30k 를 넘어도 6덱은 아직 */
  eq(t6b.bankroll, 30250, '6덱: $30,250');
  eq(t6b.goalReached, false, '6덱: $30,000대는 아직 목표 미달 (6덱 목표 $40,000)');
  var t6c = mk(6, 20000);
  t6c.bankroll = 39999;
  t6c.round = { bet: 0, net: 0, returnAmount: 0, settledApplied: false };
  t6c.finishRound();
  eq(t6c.bankroll, 39999, '6덱: $39,999');
  eq(t6c.goalReached, false, '6덱: $39,999는 목표 미달');

  /* 어려움 8덱: $49,999 미달 → $50,000 달성 */
  var t8 = mk(8, 20000);
  eq(t8.goal, 50000, '8덱 실전 테이블 목표 $50,000');
  t8.bankroll = 49750;
  settleRound(t8, 250, 250); /* 50000 */
  eq(t8.bankroll, 50000, '8덱: 정확히 $50,000');
  eq(t8.goalReached, true, '8덱: $50,000에서 목표 달성');
  var t8b = mk(8, 20000);
  t8b.bankroll = 40000;
  settleRound(t8b, 250, 250); /* 40250 */
  eq(t8b.goalReached, false, '8덱: $40,000대는 아직 목표 미달 (8덱 목표 $50,000)');
  var t8c = mk(8, 20000);
  t8c.bankroll = 49999;
  t8c.round = { bet: 0, net: 0, returnAmount: 0, settledApplied: false };
  t8c.finishRound();
  eq(t8c.bankroll, 49999, '8덱: $49,999');
  eq(t8c.goalReached, false, '8덱: $49,999는 목표 미달');

  /* 목표 미지정 기본 Table 은 기존 goalForDecks($30,000) 그대로 (엔진 기본값 호환) */
  [4, 6, 8].forEach(function (d) {
    var tf = new MITB.Table({ decks: d, bankroll: 20000, minBet: MITB.MIN_BET, maxBet: MITB.MAX_BET, rng: MITB.makeRng(11) });
    eq(tf.goal, 30000, d + '덱 기본 Table(목표 미지정) 목표 $30,000 유지');
  });

  /* v10 솔로 플레이: 목표 Infinity → 아무리 쌓아도 goalReached 없음(무제한) */
  var solo = new MITB.Table({
    decks: 6, bankroll: 20000, goal: Infinity, minBet: MITB.MIN_BET, maxBet: MITB.MAX_BET,
    rng: MITB.makeRng(13), coolAtMin: true
  });
  ok(solo.goal === Infinity, '솔로 테이블 goal = Infinity (무제한)');
  solo.bankroll = 20000;
  solo.round = { bet: 5000, net: 5000, returnAmount: 10000, settledApplied: false }; solo.finishRound();
  solo.bankroll = 199999; solo.round = { bet: 0, net: 0, returnAmount: 1000000, settledApplied: false }; solo.finishRound();
  eq(solo.goalReached, false, '솔로: $1,220,000 도달해도 목표 달성 자동 종료 없음');
  eq(solo.backedOff, false, '솔로: 감시가 낮으면 백오프 없음');
  ok(solo.bankroll > 1000000, '솔로: 뱅크롤 무제한 누적 (' + solo.bankroll + ')');

  /* 연습 테이블은 목표 판정 없음 유지 */
  var tp = new MITB.Table({ decks: 4, bankroll: 1e9, practice: true, rng: MITB.makeRng(12) });
  tp.bankroll = 999999;
  tp.round = { bet: 0, net: 0, returnAmount: 200000, settledApplied: false };
  tp.finishRound();
  eq(tp.goalReached, false, '연습 테이블은 목표 판정 없음 유지');

  /* 20% 진행률 등 목표 대비 비율 계산이 덱별 목표를 쓴다 */
  eq(Math.round(20000 / MITB.bpGoalForDecks(4) * 100), 67, '4덱 시작 진행률 67% ($20,000 / $30,000)');
  eq(Math.round(20000 / MITB.bpGoalForDecks(6) * 100), 50, '6덱 시작 진행률 50% ($20,000 / $40,000)');
  eq(Math.round(20000 / MITB.bpGoalForDecks(8) * 100), 40, '8덱 시작 진행률 40% ($20,000 / $50,000)');
})();

/* ── 3. 정산 기록(mitb.records.v1) goal 필드 ──────────── */
(function () {
  var r4 = MITB.makeSettlementRecord({
    mode: 'real', decks: 4, startBankroll: 20000, goal: 30000,
    finalBankroll: 30400, hands: 18, reason: 'goal', peakHeat: 37
  });
  eq(r4.goal, 30000, '4덱 목표 달성 기록 goal = $30,000');
  eq(r4.reason, 'goal', '4덱 기록 reason goal');

  var r6 = MITB.makeSettlementRecord({
    mode: 'real', decks: 6, startBankroll: 20000, goal: 40000,
    finalBankroll: 40100, hands: 25, reason: 'goal', peakHeat: 55
  });
  eq(r6.goal, 40000, '6덱 목표 달성 기록 goal = $40,000');

  var r8 = MITB.makeSettlementRecord({
    mode: 'real', decks: 8, startBankroll: 20000, goal: 50000,
    finalBankroll: 50200, hands: 40, reason: 'goal', peakHeat: 62
  });
  eq(r8.goal, 50000, '8덱 목표 달성 기록 goal = $50,000');

  /* goal 미지정 시에도 실전은 덱에 맞는 기본 목표가 들어간다 */
  [4, 6, 8].forEach(function (d) {
    var rr = MITB.makeSettlementRecord({ mode: 'real', decks: d, finalBankroll: 21000, reason: 'leave' });
    eq(rr.goal, MITB.bpGoalForDecks(d), d + '덱 실전 기록: goal 기본값 = 해당 난이도 목표');
  });

  /* v10 솔로 플레이 기록: mode 'solo' · 목표 없음(null) · legacy 'full' → solo 정규화 */
  ['solo', 'full'].forEach(function (m) {
    var rs = MITB.makeSettlementRecord({
      mode: m, decks: 6, startBankroll: 20000, finalBankroll: 43500, hands: 33, reason: 'leave', peakHeat: 58.4,
      ts: '2026-12-20T15:00:00.000Z', id: 'solo-rec-1'
    });
    eq(rs.mode, 'solo', 'input.mode=' + m + ' → 기록 mode solo');
    eq(rs.goal, null, 'input.mode=' + m + ' → 솔로 기록 goal null (목표 없음)');
    eq(rs.finalBankroll, 43500, '솔로 기록 finalBankroll');
    eq(rs.profit, 23500, '솔로 기록 profit = +23,500');
    eq(rs.hands, 33, '솔로 기록 hands 33판');
    eq(rs.peakHeat, 58, '솔로 기록 peakHeat 반올림 58');
    eq(rs.reason, 'leave', '솔로 기록 reason leave');
    eq(rs.ts, '2026-12-20T15:00:00.000Z', '솔로 기록 ts');
  });
  var rsInf = MITB.makeSettlementRecord({ mode: 'solo', decks: 6, finalBankroll: 21000, reason: 'leave', goal: Infinity });
  eq(rsInf.goal, null, '솔로 기록: goal Infinity 는 null 로 저장 (JSON 직렬화 안전)');

  /* 카지노 떠나기·백오프·파산 기록에도 목표가 함께 저장된다 */
  ['leave', 'backoff', 'broke'].forEach(function (reason) {
    var r = MITB.makeSettlementRecord({
      mode: 'real', decks: 8, startBankroll: 20000, goal: 50000,
      finalBankroll: 18000, hands: 5, reason: reason, peakHeat: 100
    });
    eq(r.goal, 50000, '8덱 ' + reason + ' 기록에도 goal $50,000 저장');
    eq(r.reason, reason, '기록 reason 유지: ' + reason);
  });

  /* 기존 v8 필드 유지 + goal 필드 추가 */
  ['id', 'ts', 'mode', 'decks', 'startBankroll', 'goal', 'finalBankroll', 'profit', 'hands', 'reason', 'peakHeat'].forEach(function (k) {
    ok(Object.prototype.hasOwnProperty.call(r4, k), '기록 필드 존재: ' + k);
  });
  eq(r4.profit, 10400, '기록 profit 계산 유지');
  ok(MITB.bestSettlementRecord([r4, r6, r8]) === r8, '내 최고 기록 계산은 최종 뱅크롤 기준 유지');
})();

/* ── 3b. 솔로 플레이 랭킹 (최종 뱅크롤 내림차순 · TOP N · 내 순위) ── */
(function () {
  var recs = [
    { id: 'r1', mode: 'solo', finalBankroll: 35000, profit: 15000, hands: 12, reason: 'leave', ts: '2026-12-20T01:00:00Z' },
    { id: 'r2', mode: 'solo', finalBankroll: 62000, profit: 42000, hands: 40, reason: 'backoff', ts: '2026-12-20T02:00:00Z' },
    { id: 'r3', mode: 'real', finalBankroll: 99000, profit: 79000, hands: 9, reason: 'goal', ts: '2026-12-20T03:00:00Z' },
    { id: 'r4', mode: 'full', finalBankroll: 50000, profit: 30000, hands: 21, reason: 'leave', ts: '2026-12-19T23:00:00Z' },
    { id: 'r5', mode: 'solo', finalBankroll: 50000, profit: 30000, hands: 25, reason: 'broke', ts: '2026-12-20T00:30:00Z' },
    { id: 'r6', mode: 'solo', finalBankroll: 18000, profit: -2000, hands: 4, reason: 'broke', ts: '2026-12-20T00:10:00Z' },
    null,
    { id: 'bad', mode: 'solo', finalBankroll: 'oops' }
  ];
  var all = MITB.soloRanking(recs, 0);
  eq(all.length, 5, '랭킹: 솔로+legacy full 5건만 (real·손상 기록 제외)');
  eq(all.map(function (r) { return r.id; }).join(','), 'r2,r5,r4,r1,r6', '랭킹: 최종 뱅크롤 내림차순 · 동점은 손익→최신순 (r2 62k · r5/r4 50k · r1 35k · r6 18k)');
  var top3 = MITB.soloRanking(recs, 3);
  eq(top3.length, 3, '랭킹: TOP 3 개수');
  eq(top3.map(function (r) { return r.id; }).join(','), 'r2,r5,r4', '랭킹: TOP 3 = r2,r5,r4');
  eq(MITB.soloRanking(recs).length, 5, '랭킹: 기본 limit 5');
  eq(MITB.soloRanking([], 5).length, 0, '랭킹: 기록 없으면 빈 배열');
  eq(MITB.soloRanking(null, 5).length, 0, '랭킹: null 안전');
  eq(MITB.soloRankOf(recs, 'r2'), 1, '내 순위: r2 = 1위');
  eq(MITB.soloRankOf(recs, 'r1'), 4, '내 순위: r1 = 4위');
  eq(MITB.soloRankOf(recs, 'r6'), 5, '내 순위: r6 = 5위');
  eq(MITB.soloRankOf(recs, 'nope'), 0, '내 순위: 없는 id → 0');
  eq(MITB.soloRankOf(recs, 'r3'), 0, '내 순위: real 기록은 솔로 랭킹에서 제외');
  eq(typeof MITB.soloRanking, 'function') && eq(typeof MITB.soloRankOf, 'function', '엔진 export: soloRanking·soloRankOf');
})();

/* ── 4. 정적 UI 검증 ─────────────────────────────────── */
(function () {
  var base = path.join(__dirname, '..', 'docs', 'mit-blackjack');
  var html = fs.readFileSync(path.join(base, 'index.html'), 'utf8');
  var js = fs.readFileSync(path.join(base, 'script.js'), 'utf8');
  var css = fs.readFileSync(path.join(base, 'style.css'), 'utf8');

  /* 캐시 쿼리 v=12 통일 */
  ['style.css?v=12', 'engine.js?v=12', 'script.js?v=12', 'intro.mp4?v=12', 'intro-poster.jpg?v=12'].forEach(function (q) {
    ok(html.indexOf(q) >= 0, 'index.html: ' + q);
  });
  eq(html.indexOf('?v=11'), -1, 'index.html: v=11 캐시 쿼리 없음');
  eq(html.indexOf('?v=10'), -1, 'index.html: v=10 캐시 쿼리 없음');
  eq(html.indexOf('?v=9'), -1, 'index.html: v=9 캐시 쿼리 없음');
  eq(html.indexOf('?v=8'), -1, 'index.html: v=8 캐시 쿼리 없음');

  /* 시작 화면 난이도 카드 목표 · 비율 */
  ok(/data-decks="4"[\s\S]*?쉬움 · 4덱[\s\S]*?목표 <em>\$30,000<\/em> <i>\(\+50%\)<\/i>/.test(html), '4덱 카드: 목표 $30,000 (+50%)');
  ok(/data-decks="6"[\s\S]*?보통 · 6덱[\s\S]*?목표 <em>\$40,000<\/em> <i>\(\+100%\)<\/i>/.test(html), '6덱 카드: 목표 $40,000 (+100%)');
  ok(/data-decks="8"[\s\S]*?어려움 · 8덱[\s\S]*?목표 <em>\$50,000<\/em> <i>\(\+150%\)<\/i>/.test(html), '8덱 카드: 목표 $50,000 (+150%)');
  ok(html.indexOf('$20,000 → 난이도별 목표') >= 0, '실전 모드 카드: $20,000 → 난이도별 목표 표기');
  ok(html.indexOf('시작 뱅크롤 $20,000 · 목표 $30,000(쉬움) / $40,000(보통) / $50,000(어려움)') >= 0, '규칙 줄: 난이도별 목표 3종 표기');
  ok(html.indexOf('BP 실전 입장 — 목표 $40,000') >= 0, '시작 버튼 초기 문구: BP 실전 입장 — 목표 $40,000 (기본 6덱)');
  ok(html.indexOf('난이도별 목표(쉬움 $30,000 · 보통 $40,000 · 어려움 $50,000)') >= 0, '시작 화면 설명: 난이도별 목표 안내');
  eq(html.indexOf('(2배)까지 불려라'), -1, '시작 화면: 고정 2배 문구 제거');

  /* 인게임 상단 목표 진행 표시 */
  ok(html.indexOf('id="goalRow"') >= 0, 'HUD: 목표 진행 행 goalRow');
  ok(html.indexOf('id="pGoal"') >= 0, 'HUD: 목표 금액 pGoal');
  ok(html.indexOf('id="goalFill"') >= 0, 'HUD: 목표 진행 바 goalFill');
  ok(html.indexOf('id="pGoalPct"') >= 0, 'HUD: 목표 진행 퍼센트 pGoalPct');
  ok(css.indexOf('.goal-row {') >= 0, 'CSS: .goal-row 스타일');
  ok(css.indexOf('.goal-bar {') >= 0, 'CSS: .goal-bar 스타일');
  ok(css.indexOf('.goal-row.done') >= 0, 'CSS: 목표 달성(.done) 강조');
  ok(css.indexOf('.app.mode-bp .goal-row { display: none; }') >= 0, 'CSS: 연습 BP 는 목표 행 숨김');
  ok(css.indexOf('.deck-opt .name .goal-line') >= 0, 'CSS: 난이도 카드 goal-line 스타일');
  ok(js.indexOf("var goalRowEl = $('goalRow');") >= 0, 'script.js: goalRow 렌더링');
  ok(js.indexOf("$('pGoal').textContent = money(goalAmt);") >= 0, 'script.js: 목표 금액 표시');
  ok(js.indexOf("$('pGoalPct').textContent = goalPct + '%';") >= 0, 'script.js: 목표 진행률 표시');
  ok(js.indexOf("goalRowEl.classList.toggle('done', bankNow >= goalAmt);") >= 0, 'script.js: 목표 달성 시 done 표시');
  ok(js.indexOf("if (mode === 'bp') {\n        goalRowEl.style.display = 'none';") >= 0, 'script.js: 연습 BP 목표 행 숨김');

  /* script.js 연결: 실전 난이도별 목표 · 기록 · 정산 · 버튼 */
  ok(js.indexOf('decks: decks, bankroll: M.START_BANKROLL, goal: M.bpGoalForDecks(decks),') >= 0, 'realSetup: 난이도별 목표 bpGoalForDecks(decks) 사용');
  eq(js.indexOf('goal: M.BP_GOAL'), -1, 'realSetup: 고정 BP_GOAL 사용 제거');
  ok(js.indexOf('goal: G.table.goal,') >= 0, 'recordSession: 기록에 goal 저장');
  ok(js.indexOf("box('목표', money(rec.goal)") >= 0, '정산 화면: 목표 항목 표시');
  ok(js.indexOf("money(rec.goal) + '을 넘겼다.'") >= 0, '목표 달성 정산 문구: 기록된 goal 사용');
  ok(js.indexOf("'목표 달성 — <b>' + money(t.bankroll) + '</b> (목표 ' + money(t.goal) + ')'") >= 0, '실전 목표 달성 배너: 해당 난이도 목표 표시');
  eq(js.indexOf("</b> (2배)"), -1, '실전 목표 달성 배너 고정 (2배) 제거');
  ok(js.indexOf("'BP 실전 입장 — 목표 ' + money(M.bpGoalForDecks(G.selectedDecks))") >= 0, '시작 버튼: 선택 난이도 목표 금액 동적 표기');
  ok(/deckOpts'\).addEventListener[\s\S]*?refreshIntroMode\(\);/.test(js.slice(js.indexOf("$('deckOpts').addEventListener"), js.indexOf("$('modeOpts').addEventListener"))), '난이도 선택 시 시작 버튼 목표 갱신');
  /* v10 솔로 플레이: 무제한(endless) + 카지노 떠나기 정산/랭킹 */
  ok(js.indexOf('decks: decks, bankroll: M.START_BANKROLL, goal: Infinity,') >= 0, '솔로 플레이: goal Infinity (무제한 · 자동 종료 없음)');
  ok(/decks: decks, bankroll: M\.START_BANKROLL, goal: Infinity,[\s\S]*?minBet: M\.MIN_BET, maxBet: M\.MAX_BET, rng: Math\.random, coolAtMin: true/.test(js), '솔로 플레이: $25~$5,000 프리셋 · coolAtMin true 유지');
  ok(js.indexOf("textContent = mode === 'real' ? 'BP 실전' : mode === 'bp' ? 'BP 연습' : '솔로 플레이'") >= 0, '상단 배지: 솔로 플레이');
  ok(html.indexOf('<b>솔로 플레이</b>') >= 0 && /<b>솔로 플레이<\/b><span>[^<]*스포터[^<]*빅 플레이어[^<]*혼자/.test(html), '시작 화면: 솔로 플레이 카드 + 역할 혼자 수행 설명');
  ok(/data-mode="solo"[\s\S]*?<b>솔로 플레이<\/b>[\s\S]*?무제한/.test(html), '시작 화면: 솔로 플레이 무제한 표기');
  ok(/id="segMode"[\s\S]*?>솔로 플레이<\/button>/.test(html), '··· 설정 모드: 솔로 플레이 버튼');
  ok(html.indexOf('모드<br><span class="hint">BP 실전 / BP 연습 / 솔로 플레이</span>') >= 0, '··· 설정 힌트: 솔로 플레이');
  ok(js.indexOf("lede: '스포터와 빅 플레이어 역할을 혼자 한다.") >= 0, '솔로 플레이 모드 설명 (역할 혼자 수행)');
  ok(html.indexOf('<b>솔로 플레이</b><span>스포터와 빅 플레이어 역할을 혼자 한다') >= 0, '매뉴얼: 솔로 플레이 항목');
  ok(html.indexOf('목표 금액 없이</em> 뱅크롤을 끝없이') >= 0, '매뉴얼: 솔로 플레이 목표 없이 무제한');
  eq(html.indexOf('일단 방치'), -1, 'index.html: 일단 방치 표기 제거');
  eq(js.indexOf('일단 방치'), -1, 'script.js: 일단 방치 표기 제거');
  eq(css.indexOf('일단 방치'), -1, 'style.css: 일단 방치 표기 제거');
  ok(html.indexOf('id="endRanking"') >= 0, '정산 화면: 솔로 랭킹 컨테이너 endRanking');
  ok(css.indexOf('.rank-list {') >= 0 && css.indexOf('.rank-row.me') >= 0, 'CSS: 솔로 랭킹 리스트 · 내 기록 강조');
  ok(js.indexOf('M.soloRanking(allRecs, 5)') >= 0 && js.indexOf('M.soloRankOf(allRecs, rec.id)') >= 0, '정산: 솔로 랭킹 TOP 5 · 내 순위 계산');
  ok(js.indexOf('솔로 최고 기록 — <b>') >= 0 && js.indexOf('솔로 랭킹 TOP ') >= 0, '정산: 솔로 최고 기록 · 랭킹 TOP N 표시');
  ok(js.indexOf("box('최고 감시', Math.round(rec.peakHeat) + '%')") >= 0, '솔로 정산: 최고 감시 항목');
  ok(js.indexOf("if (G.mode !== 'real' && G.mode !== 'solo') return null;") >= 0, '기록 저장: real·solo 모두 mitb.records.v1 에 저장');
  ok(js.indexOf("settings.mode = o.mode === 'bp' ? 'bp' : (o.mode === 'solo' || o.mode === 'full') ? 'solo' : 'real';") >= 0, '설정 마이그레이션: legacy full → solo');
  ok(js.indexOf("if (mode === 'full') mode = 'solo';") >= 0, 'startGame: legacy full → solo 정규화');
  ok(js.indexOf("if (G.mode === 'solo' && (t.bankroll < t.minBet || t.bankrupt)) return 'broke';") >= 0, '솔로: 뱅크롤 $25 미만 파산 처리');
  ok(js.indexOf("$('pGoal').textContent = '무제한';") >= 0 && css.indexOf('.goal-row.endless .goal-bar') >= 0, '솔로 HUD: 목표 무제한 표시');
  ok(js.indexOf("startGame(G.decks, G.mode === 'real' ? 'real' : 'solo');") >= 0, '다시 입장: 솔로 모드 유지');

  /* v10: 연습 BP 하단 '테이블 빠지기' 제거 (BP 실전은 유지) */
  var bpBlock = js.slice(js.indexOf('function renderBpBar(bar, note, t)'), js.indexOf('function renderBar()'));
  var realBlock = js.slice(js.indexOf('function renderRealBar(bar, note, t)'), js.indexOf('function renderBpBar(bar, note, t)'));
  eq(bpBlock.indexOf('data-act="leave"'), -1, '연습 BP: 테이블 빠지기 버튼 제거');
  ok(bpBlock.indexOf('data-act="bptable"') >= 0 && bpBlock.indexOf('data-act="deal"') >= 0, '연습 BP: 새 핫 테이블 + 딜 버튼 유지');
  ok(/acts3\.innerHTML = '<button class="btn ghost" data-act="bptable">새 핫 테이블<\/button>' \+\s*'<button class="btn primary" data-act="deal">/.test(bpBlock), '연습 BP 베팅 바: 새 핫 테이블 + 딜 2버튼만');
  ok(realBlock.indexOf('data-act="leave"') >= 0 && realBlock.indexOf('테이블 빠지기') >= 0, 'BP 실전: 테이블 빠지기 버튼·v9 이동 감시 유지');
  ok(js.indexOf("if (a === 'leave') return G.mode === 'real' ? realLeaveTable() : bpLeaveTable();") >= 0, 'bar leave 액션 라우팅 유지 (실전 전용 버튼)');

  /* v10: 상단 헤더 겹침 수정 (2줄 wrap + 축약 없음 · 320에서도 배지 표시) */
  ok(/\.hud-top \{[^}]*flex-wrap: wrap;/.test(css), 'CSS: .hud-top 줄바꿈 허용');
  ok(/\.brand \{[^}]*min-width: 0; flex: 0 1 auto;/.test(css) && css.indexOf('.brand .mode-chip { flex: 0 0 auto; }') >= 0, 'CSS: 브랜드·배지 수축 방지');
  ok(/\.tools \{[^}]*flex: 0 0 auto; margin-left: auto;/.test(css), 'CSS: 도구 버튼 줄 오른쪽 정렬 · 수축 방지');
  eq(/\.mode-chip \{ display: none; \}/.test(css), false, 'CSS: 320~340px 에서 배지 숨김 제거');

  /* 매뉴얼 */
  ok(html.indexOf('난이도별 목표 <em>쉬움(4덱) $30,000(+50%) · 보통(6덱) $40,000(+100%) · 어려움(8덱) $50,000(+150%)</em>') >= 0, '매뉴얼: 난이도별 목표 $30k/$40k/$50k');
  ok(html.indexOf('목표 · 감시 (Heat)') >= 0, '매뉴얼: 목표 · 감시 항목 유지');
  ok(html.indexOf('잦은 테이블 이동 (감시 상승)') >= 0 && html.indexOf('0~1판 +4%') >= 0, '보존: 잦은 테이블 이동 감시 매뉴얼');
  ok(MITB.HOP_BASE_0_1 === 4 && MITB.HOP_BASE_2_3 === 2 && typeof MITB.tableHopPenalty === 'function', '보존: v9 이동 감시 공식 유지');
  ok(html.indexOf('목표 $40,000 · 테이블 입장 →') >= 0, '보존: 오프닝 CTA (변경하지 않음)');
  ok(html.indexOf('목표는 $30,000. 이제 진짜 판으로 들어간다.') >= 0, '보존: 오프닝 나레이션 (변경하지 않음)');
  ok(html.indexOf('실전 전 난이도(쉬움·보통·어려움) = RC·TC·남은 덱 수 모두 숨김') >= 0, '보존: 실전 카운트 숨김 매뉴얼');
  ok(html.indexOf('연습 · 빅 플레이어 편') >= 0 && js.indexOf("lede: '이미 뜨거운 테이블") >= 0, '보존: 연습 · 빅 플레이어 편');
  ok(html.indexOf('data-mode="solo"') >= 0 && html.indexOf('data-mode="solo"') >= 0, '보존: 솔로 플레이 카드 (data-mode=solo)');
  ok(html.indexOf('id="btnQuit"') >= 0 && js.indexOf('handleCasinoExit') >= 0, '보존: 카지노 떠나기 정산');
  ok(js.indexOf("var RECORDS_STORE = 'mitb.records.v1'") >= 0, '보존: 기록 저장소 mitb.records.v1');
})();

/* ── 결과 ─────────────────────────────────────────── */
console.log('');
if (fail) {
  console.log('실패 ' + fail + '건:');
  failures.forEach(function (f) { console.log('  ✗ ' + f); });
}
console.log((fail ? 'FAIL' : 'ALL PASS') + ' — 통과 ' + pass + ' / 실패 ' + fail);
process.exit(fail ? 1 : 0);
