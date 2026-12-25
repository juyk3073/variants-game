/* MIT BLACKJACK v9 — 잦은 테이블 이동(방 옮기기) 감시(Heat) 상승
 * 단위 테스트 + 정적 UI 검증
 * 실행: node tests/mit-blackjack-v9.test.js
 *
 *  · 적용 대상: BP 실전에서 '테이블 빠지기'(다른 스포터의 TC +3 테이블로 이동) — 컷 카드·첫 착석·연습은 0%
 *  · 공식: 현재 테이블에서 친 판 수(roundsOnTable) 0~1판 +4% · 2~3판 +2% · 4판 이상 0%(hopStreak 리셋)
 *          3판 이하 연속 이동(hopStreak)은 2번째부터 +1%씩 가산, 상한 +4%
 *  · 이동 직후 감시 100% 이상이면 백오프 → 기존 백오프 정산 화면(mitb.records.v1, reason 'backoff')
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

/* 테이블에서 최소 베팅($250)으로 n판 플레이 — coolAtMin:false 라 판당 감시 변화는 0 */
function playRounds(table, n, bet) {
  for (var i = 0; i < n; i++) {
    var r = table.startRound(bet || MITB.BP_MIN_BET);
    if (!r) throw new Error('startRound 실패');
    var guard = 0;
    while (r.phase !== 'settled' && guard++ < 200) {
      if (r.phase === 'insurance') table.takeInsurance(false);
      else if (r.phase === 'play') {
        var acts = table.availableActions();
        var h = r.currentHand();
        var a = MITB.basicStrategy(h.cards, r.upValue, {
          canDouble: acts.indexOf('double') >= 0,
          canSplit: acts.indexOf('split') >= 0,
          canSurrender: acts.indexOf('surrender') >= 0
        });
        if (acts.indexOf(a) < 0) a = acts.indexOf('hit') >= 0 ? 'hit' : 'stand';
        table.act(a);
      } else break;
    }
    if (r.phase !== 'settled') throw new Error('round 미종료: ' + r.phase);
  }
}
function newRealTable(seed, decks) {
  return new MITB.Table({
    decks: decks || 6, bankroll: 1e9, goal: 1e12,
    minBet: MITB.BP_MIN_BET, maxBet: MITB.MAX_BET,
    coolAtMin: false, rng: MITB.makeRng(seed || 20261220)
  });
}

/* 1. 공식 상수 */
(function () {
  eq(MITB.HOP_BASE_0_1, 4, '상수: 0~1판 기본 +4%');
  eq(MITB.HOP_BASE_2_3, 2, '상수: 2~3판 기본 +2%');
  eq(MITB.HOP_STAY_ROUNDS, 4, '상수: 4판 이상이면 자연 이동');
  eq(MITB.HOP_STREAK_STEP, 1, '상수: 연속 빠른 이동 +1%씩');
  eq(MITB.HOP_STREAK_CAP, 4, '상수: 연속 가산 상한 +4%');
})();

/* 2. tableHopPenalty — 판 수별 기본값 */
(function () {
  var r0 = MITB.tableHopPenalty({ roundsOnTable: 0, hopStreak: 0 });
  eq(r0.delta, 4, '0판 치고 이동: +4%');
  eq(r0.base, 4, '0판: base 4');
  eq(r0.streakBonus, 0, '0판: 첫 빠른 이동은 연속 가산 0');
  eq(r0.quick, true, '0판: 빠른 이동(true)');
  eq(r0.hopStreak, 1, '0판: hopStreak 1');

  var r1 = MITB.tableHopPenalty({ roundsOnTable: 1, hopStreak: 0 });
  eq(r1.delta, 4, '1판 치고 이동: +4%');
  eq(r1.hopStreak, 1, '1판: hopStreak 1');

  var r2 = MITB.tableHopPenalty({ roundsOnTable: 2, hopStreak: 0 });
  eq(r2.delta, 2, '2판 치고 이동: +2%');
  eq(r2.base, 2, '2판: base 2');
  eq(r2.quick, true, '2판: 빠른 이동(true)');
  eq(r2.hopStreak, 1, '2판: hopStreak 1');

  var r3 = MITB.tableHopPenalty({ roundsOnTable: 3, hopStreak: 0 });
  eq(r3.delta, 2, '3판 치고 이동: +2%');

  var r4 = MITB.tableHopPenalty({ roundsOnTable: 4, hopStreak: 2 });
  eq(r4.delta, 0, '4판 치고 이동: 0%');
  eq(r4.quick, false, '4판: 빠른 이동 아님(false)');
  eq(r4.hopStreak, 0, '4판: hopStreak 리셋');
  eq(r4.base, 0, '4판: base 0');
  eq(r4.streakBonus, 0, '4판: 연속 가산 없음');

  eq(MITB.tableHopPenalty({ roundsOnTable: 5, hopStreak: 3 }).delta, 0, '5판 치고 이동: 0%');
  eq(MITB.tableHopPenalty({ roundsOnTable: 5, hopStreak: 3 }).hopStreak, 0, '5판: hopStreak 리셋');
  eq(MITB.tableHopPenalty({}).delta, 4, '빈 입력은 0판 기준 +4%');
  eq(MITB.tableHopPenalty({ roundsOnTable: -2, hopStreak: -3 }).delta, 4, '음수 입력 보정: +4%');
})();

/* 3. tableHopPenalty — 연속 빠른 이동(hopStreak) 누적·상한 */
(function () {
  var a = MITB.tableHopPenalty({ roundsOnTable: 0, hopStreak: 1 });
  eq(a.delta, 5, '0~1판 연속 2번째: +5% (4+1)');
  eq(a.streakBonus, 1, '연속 2번째: streakBonus 1');
  eq(a.hopStreak, 2, '연속 2번째: hopStreak 2');

  eq(MITB.tableHopPenalty({ roundsOnTable: 0, hopStreak: 2 }).delta, 6, '0~1판 연속 3번째: +6%');
  eq(MITB.tableHopPenalty({ roundsOnTable: 0, hopStreak: 3 }).delta, 7, '0~1판 연속 4번째: +7%');
  var cap = MITB.tableHopPenalty({ roundsOnTable: 0, hopStreak: 4 });
  eq(cap.delta, 8, '0~1판 연속 5번째: +8% (가산 상한 +4)');
  eq(cap.streakBonus, 4, '연속 5번째: streakBonus 상한 4');
  eq(cap.hopStreak, 5, '연속 5번째: hopStreak 5');
  var over = MITB.tableHopPenalty({ roundsOnTable: 1, hopStreak: 9 });
  eq(over.delta, 8, '연속 10번째도 +8% 상한');
  eq(over.streakBonus, 4, '연속 10번째: streakBonus 상한 유지');

  var b = MITB.tableHopPenalty({ roundsOnTable: 2, hopStreak: 1 });
  eq(b.delta, 3, '2~3판 연속 2번째: +3% (2+1)');
  eq(b.streakBonus, 1, '2~3판 연속 2번째: streakBonus 1');
  eq(MITB.tableHopPenalty({ roundsOnTable: 3, hopStreak: 4 }).delta, 6, '2~3판 연속: +6% (2+4 상한)');

  /* 실제 시퀀스: 빠른 이동 반복 → 4판 이상 머무름 → 리셋 */
  var streak = 0, seq = [];
  [0, 1, 2, 0, 4, 0].forEach(function (rounds) {
    var r = MITB.tableHopPenalty({ roundsOnTable: rounds, hopStreak: streak });
    seq.push(r.delta); streak = r.hopStreak;
  });
  eq(seq.join(','), '4,5,4,7,0,4', '시퀀스: 0판+4 → 1판+5 → 2판+4 → 0판+7 → 4판 0(리셋) → 0판+4');
  eq(streak, 1, '시퀀스 끝 hopStreak 1');
})();

/* 4. 알림 문구(tableHopToast) */
(function () {
  eq(MITB.tableHopToast('B', { delta: 4, streakBonus: 0 }), '스포터 B 테이블 입장 · 잦은 이동 감시 +4%', '토스트 문구: +4%');
  eq(MITB.tableHopToast('C', { delta: 5, streakBonus: 1 }), '스포터 C 테이블 입장 · 잦은 이동 감시 +5% (연속 +1%)', '토스트 문구: 연속 가산 포함');
  eq(MITB.tableHopToast('A', { delta: 0, streakBonus: 0 }), null, '0% 이동은 토스트 없음');
  eq(MITB.tableHopToast('A', null), null, '결과 없으면 토스트 없음');
  eq(MITB.tableHopToast('D', undefined), null, 'undefined 결과 토스트 없음');
})();

/* 5. Table.changeTable — 베팅 테이블 감시·연속 이동·리셋 */
(function () {
  var t = newRealTable(12345);
  eq(t.roundsOnTable, 0, '새 테이블 roundsOnTable 0');
  eq(t.hopStreak, 0, '새 테이블 hopStreak 0');
  eq(t.lastHopDelta, 0, '새 테이블 lastHopDelta 0');

  var init = t.changeTable('initial');
  eq(init.delta, 0, '첫 착석(initial): 감시 0%');
  eq(init.exempt, true, '첫 착석: 면제');
  eq(t.heat, 0, '첫 착석 후 감시 0%');

  playRounds(t, 1);
  eq(t.roundsOnTable, 1, '1판 플레이 후 roundsOnTable 1');
  eq(t.heat, 0, '최소 베팅 플레이로는 감시 상승 0 (coolAtMin:false)');

  var m1 = t.changeTable('manual');
  eq(m1.delta, 4, '1판 치고 테이블 빠지기: +4%');
  eq(m1.exempt, false, '테이블 빠지기: 면제 아님');
  eq(m1.base, 4, '1판: base 4');
  eq(m1.streakBonus, 0, '1판: 첫 이동 가산 0');
  eq(t.heat, 4, '감시 0 → 4%');
  eq(t.hopStreak, 1, 'hopStreak 1');
  eq(t.roundsOnTable, 0, '이동 후 roundsOnTable 0');
  eq(t.lastHopDelta, 4, 'lastHopDelta 4');

  var m2 = t.changeTable('manual');
  eq(m2.delta, 5, '0판 연속 이동: +5% (4+1)');
  eq(t.heat, 9, '감시 4 → 9%');
  eq(t.hopStreak, 2, 'hopStreak 2');

  playRounds(t, 2);
  eq(t.roundsOnTable, 2, '2판 플레이 후 roundsOnTable 2');
  var m3 = t.changeTable('manual');
  eq(m3.delta, 4, '2판 연속 이동: +4% (2+2)');
  eq(m3.base, 2, '2판: base 2');
  eq(m3.streakBonus, 2, '2판: streakBonus 2');
  eq(t.heat, 13, '감시 9 → 13%');
  eq(t.hopStreak, 3, 'hopStreak 3');

  playRounds(t, 3);
  var m4 = t.changeTable('manual');
  eq(m4.delta, 5, '3판 연속 이동: +5% (2+3)');
  eq(t.heat, 18, '감시 13 → 18%');
  eq(t.hopStreak, 4, 'hopStreak 4');

  playRounds(t, 4);
  var m5 = t.changeTable('manual');
  eq(m5.delta, 0, '4판 치고 이동: 0%');
  eq(m5.quick, false, '4판 이동: 빠른 이동 아님');
  eq(t.heat, 18, '감시 변화 없음(18%)');
  eq(t.hopStreak, 0, '4판 이상 머무름 → hopStreak 리셋');
  eq(t.roundsOnTable, 0, '이동 후 roundsOnTable 0');
  eq(t.lastHopDelta, 0, 'lastHopDelta 0');

  var m6 = t.changeTable('manual');
  eq(m6.delta, 4, '리셋 후 0판 이동: 다시 +4%');
  eq(t.hopStreak, 1, '리셋 후 hopStreak 1');
  eq(t.heat, 22, '감시 18 → 22%');
})();

/* 6. 컷 카드(강제 셔플) 이동은 면제 — 감시 0%, hopStreak 유지 */
(function () {
  var t = newRealTable(777);
  playRounds(t, 1);
  eq(t.roundsOnTable, 1, '컷 전 roundsOnTable 1');
  var c = t.changeTable('cut');
  eq(c.delta, 0, '컷 카드 이동: 감시 0%');
  eq(c.exempt, true, '컷 카드 이동: 면제');
  eq(t.heat, 0, '컷 카드 이동 후 감시 0%');
  eq(t.roundsOnTable, 0, '컷 카드 이동 후 roundsOnTable 0');
  eq(t.hopStreak, 0, '컷 카드 이동은 hopStreak 를 올리지 않음');
  eq(t.backedOff, false, '컷 카드 이동은 백오프 없음');

  /* 연속 이동 중 컷 카드: hopStreak 유지, 페널티 없음 */
  var u = newRealTable(778);
  u.changeTable('manual'); /* 0판 → +4, streak 1 */
  u.changeTable('manual'); /* 0판 → +5, streak 2 */
  eq(u.hopStreak, 2, '빠른 이동 2회 후 hopStreak 2');
  eq(u.heat, 9, '빠른 이동 2회 후 감시 9%');
  playRounds(u, 1);
  var cut = u.changeTable('cut');
  eq(cut.delta, 0, '연속 이동 중 컷 카드: +0%');
  eq(u.hopStreak, 2, '컷 카드 이동은 hopStreak 유지');
  eq(u.heat, 9, '컷 카드 이동으로 감시 변화 없음');
  playRounds(u, 1);
  var man = u.changeTable('manual');
  eq(man.delta, 6, '컷 이후 1판 치고 빠지기: 연속 3번째 +6% (4+2)');
  eq(u.hopStreak, 3, '컷 이후 hopStreak 3');
  eq(u.heat, 15, '감시 9 → 15%');
})();

/* 7. 연습(practice) 테이블은 감시 없음 */
(function () {
  var p = new MITB.Table({ decks: 6, bankroll: 1e9, practice: true, rng: MITB.makeRng(555) });
  playRounds(p, 1, 250);
  eq(p.roundsOnTable, 1, '연습 테이블도 roundsOnTable 은 센다');
  var r = p.changeTable('manual');
  eq(r.delta, 0, '연습 테이블 이동: 감시 0%');
  eq(r.exempt, true, '연습 테이블: 면제');
  eq(p.heat, 0, '연습 테이블 감시 0%');
  eq(p.backedOff, false, '연습 테이블 백오프 없음');
})();

/* 8. 이동 직후 감시 100% → 백오프 */
(function () {
  var t = newRealTable(999);
  t.heat = 96;
  var r = t.changeTable('manual'); /* 0판 +4 */
  eq(r.delta, 4, '감시 96%에서 0판 이동 +4%');
  eq(t.heat, 100, '감시 96 → 100%');
  eq(t.backedOff, true, '이동 직후 감시 100% → backedOff');
  eq(r.backedOff, true, '반환값 backedOff true');

  var u = newRealTable(1000);
  u.heat = 98;
  var r2 = u.changeTable('manual');
  eq(u.heat, 100, '감시 98 + 5 → 100% 상한');
  eq(u.backedOff, true, '감시 98%에서도 이동 후 백오프');
  ok(r2.delta === 4, '첫 이동 delta 4');

  var v = newRealTable(1001);
  v.heat = 95;
  var r3 = v.changeTable('manual'); /* 95 + 4 = 99 */
  eq(v.heat, 99, '감시 95 + 4 = 99%');
  eq(v.backedOff, false, '99%는 아직 백오프 아님');
  var r4 = v.changeTable('manual'); /* 99 + 5 = 104 → 100 */
  eq(r4.delta, 5, '연속 2번째 이동 +5%');
  eq(v.heat, 100, '감시 99 + 5 → 100%');
  eq(v.backedOff, true, '100% 도달 시 백오프');

  var w = newRealTable(1002);
  w.heat = 99;
  w.changeTable('manual'); /* 4판 이상 머물렀다면 0%지만 여기선 0판 */
  eq(w.backedOff, true, '감시 99% + 0판 이동(+4) → 백오프');
})();

/* 9. 실전 BP 흐름(엔진) — 워밍업 테이블 입장 → 짧게 치고 이동 → 누적 → 백오프 */
(function () {
  var t = new MITB.Table({
    decks: 6, bankroll: MITB.START_BANKROLL, goal: MITB.BP_GOAL,
    minBet: MITB.BP_MIN_BET, maxBet: MITB.MAX_BET, coolAtMin: false, rng: MITB.makeRng(4242)
  });
  var warm = MITB.warmUpSpotterTable(t, { attempts: 500 });
  ok(warm.ok, '스포터 호출 테이블 워밍업 성공(TC ≥ +3)');
  ok(warm.exactTrueCount >= 3, '워밍업 TC ≥ +3.0');
  t.changeTable('initial');
  eq(t.heat, 0, '입장 직후 감시 0%');
  /* 한 판 플레이 후 이동 → +4% (베팅 금액에 따른 판 감시는 별도) */
  var before = t.heat;
  var r = t.startRound(250);
  var guard = 0;
  while (r.phase !== 'settled' && guard++ < 100) {
    if (r.phase === 'insurance') t.takeInsurance(false);
    else {
      var acts = t.availableActions();
      var a = acts.indexOf('stand') >= 0 ? 'stand' : acts[0];
      t.act(a);
    }
  }
  eq(t.roundsOnTable, 1, '한 판 뒤 roundsOnTable 1');
  var heatAfterRound = t.heat;
  var hop = t.changeTable('manual');
  eq(hop.delta, 4, '한 판 치고 테이블 빠지기: +4%');
  eq(Math.round((t.heat - heatAfterRound) * 1000) / 1000, 4, '이동으로 정확히 +4%');

  /* 백오프 직전까지 반복 이동 → 마지막 이동에서 백오프·정산 기록 reason backoff */
  var hops = 1;
  while (!t.backedOff && hops < 40) { var h = t.changeTable('manual'); hops++; }
  eq(t.backedOff, true, '반복 빠른 이동 끝에 백오프');
  eq(t.heat, 100, '감시 100%');
  ok(hops <= 20, '연속 빠른 이동 ' + hops + '회 만에 백오프 (상한 20회 이내)');
  var rec = MITB.makeSettlementRecord({
    mode: 'real', decks: 6, startBankroll: t.startBankroll, finalBankroll: t.bankroll,
    hands: t.rounds, reason: t.backedOff ? 'backoff' : 'leave', peakHeat: t.heat
  });
  eq(rec.reason, 'backoff', '정산 기록 reason backoff');
  eq(rec.peakHeat, 100, '정산 기록 peakHeat 100');
})();

/* 10. 정적 UI 검증 */
(function () {
  var base = path.join(__dirname, '..', 'docs', 'mit-blackjack');
  var html = fs.readFileSync(path.join(base, 'index.html'), 'utf8');
  var js = fs.readFileSync(path.join(base, 'script.js'), 'utf8');
  var css = fs.readFileSync(path.join(base, 'style.css'), 'utf8');

  /* 캐시 쿼리 v=12 (v12 반영) */
  ['style.css?v=13', 'engine.js?v=13', 'script.js?v=13', 'intro.mp4?v=13', 'intro-poster.jpg?v=13'].forEach(function (q) {
    ok(html.indexOf(q) >= 0, 'index.html: ' + q);
  });
  eq(html.indexOf('?v=11'), -1, 'index.html: v=11 캐시 쿼리 없음');
  eq(html.indexOf('?v=10'), -1, 'index.html: v=10 캐시 쿼리 없음');
  eq(html.indexOf('?v=9'), -1, 'index.html: v=9 캐시 쿼리 없음');
  eq(html.indexOf('?v=8'), -1, 'index.html: v=8 캐시 쿼리 없음');

  /* 알림 요소: 가운데 RC 배너(.spotter-notice)와 별도 hopToast */
  ok(/<div class="hop-toast" id="hopToast" role="status" aria-live="polite"><\/div>/.test(html), 'index.html: hopToast 알림 요소');
  ok(html.indexOf('id="spotterNotice"') >= 0, 'index.html: 기존 RC 1회 알림 배너 유지');
  ok(css.indexOf('.hop-toast {') >= 0, 'CSS: .hop-toast 스타일');
  ok(/\.hop-toast \{[\s\S]*?top: 31%;/.test(css), 'CSS: hop-toast 는 위쪽(31%)에 배치 — 가운데 RC 배너와 분리');
  ok(/\.spotter-notice \{[\s\S]*?top: 50%;/.test(css), 'CSS: spotter-notice 는 가운데(50%) 유지');
  ok(/\.hop-toast \{[\s\S]*?z-index: 8;/.test(css), 'CSS: hop-toast z-index 8 (RC 배너 7 위)');
  ok(css.indexOf('@keyframes hopUp') >= 0, 'CSS: hopUp 애니메이션');
  ok(css.indexOf('.hop-toast.show') >= 0, 'CSS: hop-toast.show 표시');
  ok(js.indexOf("var el = $('hopToast');") >= 0, 'script.js: hopToast 조회');
  ok(js.indexOf('function flashHop(msg)') >= 0, 'script.js: flashHop 함수');
  ok(js.indexOf('M.tableHopToast(nextLabel, hop)') >= 0, 'script.js: tableHopToast 사용');

  /* 실전 BP 이동 경로: manual 만 감시 적용, cut 은 면제 */
  ok(js.indexOf("function realNextSpotter(reason)") >= 0, 'script.js: realNextSpotter(reason)');
  ok(js.indexOf("G.table.changeTable('initial')") >= 0, 'script.js: 첫 착석 changeTable(initial)');
  ok(js.indexOf("hop = G.table.changeTable('manual')") >= 0, 'script.js: 테이블 빠지기 changeTable(manual)');
  ok(js.indexOf("G.table.changeTable('cut')") >= 0, 'script.js: 컷 카드 changeTable(cut)');
  ok(js.indexOf("realNextSpotter('manual')") >= 0, 'script.js: realLeaveTable → manual 이동');
  ok((js.match(/realNextSpotter\('cut'\)/g) || []).length >= 2, 'script.js: 컷 카드 이동 2곳(딜 전·정산 후) → cut');
  eq(js.indexOf('realNextSpotter()'), -1, 'script.js: 인자 없는 기존 realNextSpotter() 호출 제거');
  ok(/if \(reason === 'cut'\) \{\s*G\.table\.changeTable\('cut'\);/.test(js), 'script.js: cut 경로는 페널티 없음');
  ok(js.indexOf('if (G.table.backedOff) {') >= 0, 'script.js: 이동 직후 backedOff 검사');

  /* 100% 백오프 → 기존 정산 화면 연결 */
  var hopBlock = js.slice(js.indexOf('function realNextSpotter(reason)'), js.indexOf('function realLeaveTable()'));
  ok(hopBlock.indexOf("G.phase = 'ended';") >= 0, 'realNextSpotter: 백오프 시 phase ended');
  ok(hopBlock.indexOf("G.note = '감시 100% — <b>백오프</b>'") >= 0, 'realNextSpotter: 백오프 안내 문구');
  ok(hopBlock.indexOf("recordSession('backoff')") >= 0, 'realNextSpotter: recordSession(backoff) 기록');
  ok(hopBlock.indexOf('showEnd();') >= 0, 'realNextSpotter: 백오프 정산 화면 showEnd() 연결');
  ok(hopBlock.indexOf('flashHop(') >= 0, 'realNextSpotter: 잦은 이동 감시 알림');
  ok(js.indexOf("var RECORDS_STORE = 'mitb.records.v1'") >= 0, '기존 기록 저장소 mitb.records.v1 유지');
  ok(js.indexOf("if (rec.reason === 'backoff') {") >= 0, '기존 백오프 정산 화면(Backed Off) 유지');

  /* 매뉴얼: 감시/백오프 설명에 잦은 테이블 이동 추가 */
  ok(html.indexOf('잦은 테이블 이동 (감시 상승)') >= 0, '매뉴얼: 잦은 테이블 이동 항목');
  ok(html.indexOf('0~1판 +4%') >= 0, '매뉴얼: 0~1판 +4%');
  ok(html.indexOf('2~3판 +2%') >= 0, '매뉴얼: 2~3판 +2%');
  ok(html.indexOf('4판 이상 0%') >= 0, '매뉴얼: 4판 이상 0%');
  ok(html.indexOf('컷 카드로 옮길 때는 0%') >= 0, '매뉴얼: 컷 카드 이동 0%');
  ok(html.indexOf('목표 · 감시 (Heat)') >= 0, '매뉴얼: 기존 감시(Heat) 항목 유지');

  /* 기존 자산 보존: v8·v7 기능 문자열 */
  ok(html.indexOf('실전 전 난이도(쉬움·보통·어려움) = RC·TC·남은 덱 수 모두 숨김') >= 0, '보존: 실전 전 난이도 숨김 매뉴얼');
  ok(html.indexOf('id="discardTray"') >= 0, '보존: 디스카드 트레이');
  ok(html.indexOf('목표 $40,000 · 테이블 입장 →') >= 0, '보존: 오프닝 CTA 목표 $40,000');
  ok(MITB.BP_GOAL === 40000 && MITB.bpGoalForDecks(6) === 40000, '보존: 6덱 기본 목표 $40,000 (BP_GOAL 상수 + 난이도별 헬퍼)');
})();

console.log('');
if (fail) {
  console.log('실패 ' + fail + '건:');
  failures.forEach(function (f) { console.log('  ✗ ' + f); });
}
console.log((fail ? 'FAIL' : 'ALL PASS') + ' — 통과 ' + pass + ' / 실패 ' + fail);
process.exit(fail ? 1 : 0);
