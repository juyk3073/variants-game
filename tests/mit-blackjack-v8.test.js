/* MIT BLACKJACK v8 — 실전 TC 숨김 + 카지노 떠나기 정산·기록(리더보드용)
 * 단위 테스트 + 정적 UI 검증
 * 실행: node tests/mit-blackjack-v8.test.js */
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

/* 1. 실전 전 난이도 TC 숨김 */
(function () {
  [4, 6, 8].forEach(function (d) {
    var v = MITB.realCountVisibility(d);
    eq(v.showTC, false, d + '덱 실전: TC 숨김');
    eq(v.showRC, false, d + '덱 실전: RC 숨김');
    eq(v.showDecksRemaining, false, d + '덱 실전: 남은 덱 숨김');
    eq(v.showShoeProgress, false, d + '덱 실전: 슈 진행률 숨김');
    eq(v.showBpSignal, false, d + '덱 실전: BP 배지 숨김');
    eq(v.showDiscardTray, true, d + '덱 실전: 디스카드 트레이 표시');
  });
})();

/* 2. 정산 기록 구조 (리더보드용) */
(function () {
  var rec = MITB.makeSettlementRecord({
    mode: 'real', decks: 4, startBankroll: 20000, finalBankroll: 23500,
    hands: 7, reason: 'leave', peakHeat: 42.6
  });
  ok(typeof rec.id === 'string' && rec.id.length > 0, '기록 id 생성');
  ok(!isNaN(Date.parse(rec.ts)), '기록 ts ISO 날짜');
  eq(rec.mode, 'real', '기록 mode');
  eq(rec.decks, 4, '기록 decks');
  eq(rec.startBankroll, 20000, '기록 startBankroll');
  eq(rec.finalBankroll, 23500, '기록 finalBankroll');
  eq(rec.profit, 3500, '기록 profit = final − start');
  eq(rec.hands, 7, '기록 hands');
  eq(rec.reason, 'leave', '기록 reason');
  eq(rec.peakHeat, 43, '기록 peakHeat 반올림');
  ['id', 'ts', 'mode', 'decks', 'startBankroll', 'finalBankroll', 'profit', 'hands', 'reason', 'peakHeat'].forEach(function (k) {
    ok(Object.prototype.hasOwnProperty.call(rec, k), '기록 필드 존재: ' + k);
  });

  var loss = MITB.makeSettlementRecord({
    mode: 'full', decks: 8, startBankroll: 20000, finalBankroll: 18500,
    hands: 3, reason: 'backoff', peakHeat: 100
  });
  eq(loss.profit, -1500, '손실 profit 음수');
  eq(loss.mode, 'solo', '솔로 플레이(legacy full) mode 구분 → solo 정규화');
  eq(loss.reason, 'backoff', '백오프 reason');

  eq(MITB.settlementReasonLabel('leave'), '카지노 퇴장 · 정산 완료', '퇴장 사유 문구: 카지노 퇴장 · 정산 완료');
  eq(MITB.settlementReasonLabel('goal'), '목표 달성', '퇴장 사유 문구: 목표 달성');
  eq(MITB.settlementReasonLabel('backoff'), '백오프', '퇴장 사유 문구: 백오프');
  eq(MITB.settlementReasonLabel('broke'), '파산', '퇴장 사유 문구: 파산');

  var bad = MITB.makeSettlementRecord({ reason: 'unknown', finalBankroll: 20000, startBankroll: 20000 });
  eq(bad.reason, 'leave', '알 수 없는 사유는 leave로 보정');
  eq(bad.mode, 'real', 'mode 기본값 real');

  var best = MITB.bestSettlementRecord([rec, loss]);
  eq(best.finalBankroll, 23500, '내 최고 기록 = 최종 뱅크롤 최댓값');
  eq(MITB.bestSettlementRecord([]), null, '기록 없으면 null');
  eq(MITB.bestSettlementRecord([loss]), loss, '기록 1건이면 그 기록');
})();

/* 3. 정적 UI 검증 */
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
  eq(html.indexOf('?v=7'), -1, 'index.html: v=7 캐시 쿼리 없음');

  /* 카지노 떠나기 버튼: HUD + ··· 메뉴 동일 이름 */
  ok(/id="btnQuit"[^>]*>카지노 떠나기<\/button>/.test(html), 'HUD: 카지노 떠나기 버튼');
  ok(/id="sheetQuit"[\s\S]*?카지노 떠나기/.test(html), '··· 메뉴: 카지노 떠나기 버튼');
  ok(html.indexOf('게임 나가기') === -1, '이전 이름 게임 나가기 미사용');
  ok(js.indexOf("$('btnQuit').addEventListener('click', handleCasinoExit)") >= 0, 'HUD 카지노 떠나기 핸들러');
  ok(js.indexOf("$('sheetQuit').addEventListener('click', handleCasinoExit)") >= 0, '··· 메뉴 카지노 떠나기 핸들러');
  ok(css.indexOf('.tool.tool-quit') >= 0, 'CSS: HUD 카지노 떠나기 강조 스타일');

  /* 정산 화면 요소 */
  ok(html.indexOf('id="endOverlay"') >= 0, '정산 오버레이');
  ok(html.indexOf('id="endStats"') >= 0, '정산 내역 그리드');
  ok(html.indexOf('id="endRecord"') >= 0, '내 최고 기록 줄');
  ok(/id="endHome"[^>]*>처음으로<\/button>/.test(html), '정산 화면: 처음으로 버튼');
  ok(/id="endAgain"[^>]*>다시 입장<\/button>/.test(html), '정산 화면: 다시 입장 버튼');
  eq(html.indexOf('id="endClose"'), -1, '이전 테이블 보기 버튼 제거');
  ok(js.indexOf("$('endHome').addEventListener('click'") >= 0, '처음으로 → 시작 화면 복귀 핸들러');
  ok(js.indexOf("$('endAgain').addEventListener('click'") >= 0, '다시 입장 핸들러');

  /* 정산 필드 6종 */
  ['최종 뱅크롤', '손익', '시작 금액', '난이도', '진행 판 수', '퇴장 사유'].forEach(function (k) {
    ok(js.indexOf("box('" + k + "'") >= 0, '정산 화면 표시: ' + k);
  });
  ok(js.indexOf("money(rec.finalBankroll)") >= 0, '최종 뱅크롤 = 기록 finalBankroll');
  ok(js.indexOf("signed(profit)") >= 0, '손익 표시');
  ok(js.indexOf("rec.decks + '덱'") >= 0, '난이도 표시 (4/6/8덱)');
  ok(js.indexOf("rec.hands + '판'") >= 0, '진행 판 수 표시');
  ok(js.indexOf('M.settlementReasonLabel(rec.reason)') >= 0, '퇴장 사유 라벨 표시');
  ok(js.indexOf('내 최고 기록') >= 0, '내 최고 기록 1줄 표시');

  /* 기록 저장 구조 */
  ok(js.indexOf("var RECORDS_STORE = 'mitb.records.v1'") >= 0, 'localStorage 키 mitb.records.v1');
  ok(js.indexOf('M.makeSettlementRecord({') >= 0, '구조화 기록 생성기 사용');
  ok(js.indexOf("recordSession(t.backedOff ? 'backoff' : t.goalReached ? 'goal' : 'broke')") >= 0, '목표·백오프·파산 시 기록 저장 (실전)');
  ok((js.match(/recordSession\(t\.backedOff \? 'backoff' : t\.goalReached \? 'goal' : 'broke'\)/g) || []).length >= 2, '목표·백오프·파산 시 기록 저장 (솔로 포함)');
  ok(js.indexOf("recordSession('leave')") >= 0, '카지노 떠나기 시 reason leave 기록');
  ok(js.indexOf("mode: G.mode") >= 0, '기록에 mode 저장');
  ok(js.indexOf('peakHeat: G.peakHeat') >= 0, '기록에 peakHeat 저장');
  ok(js.indexOf("G.mode !== 'real' && G.mode !== 'solo'") >= 0, '연습 BP는 실전·솔로 순위 기록과 분리');
  ok(js.indexOf('if (G.sessionRecord) return G.sessionRecord;') >= 0, '세션당 1회만 기록 (중복 방지)');
  ok(js.indexOf('M.bestSettlementRecord(allRecs)') >= 0, '내 최고 기록 계산');
  ok(js.indexOf("if (G.mode === 'bp') {") >= 0 && js.indexOf('openPracticeSummary();') >= 0, '연습 BP: 카지노 떠나기 → 연습 요약');

  /* TC 숨김: script에 easyTc 예외 없음 */
  eq(js.indexOf('easyTc'), -1, 'script.js: easyTc 제거');
  ok(js.indexOf("if (mode === 'real') showCounts = false;") >= 0, 'script.js: 실전 showCounts=false 고정');
  eq(css.indexOf('easy-tc'), -1, 'CSS: easy-tc 규칙 제거');
  eq(html.indexOf('TC만 표시'), -1, 'index.html: TC만 표시 문구 제거');
  ok(html.indexOf('실전 전 난이도(쉬움·보통·어려움) = RC·TC·남은 덱 수 모두 숨김') >= 0, '용어 설명: 전 난이도 숨김');
  ok(html.indexOf('실전은 난이도와 관계없이 RC·TC·남은 덱 모든 숫자를 숨긴다') >= 0, 'Hi-Lo 매뉴얼: 전 난이도 숨김');
  ok(html.indexOf('RC·TC·남은 덱 숨김 · 고카운트가 가장 자주 온다') >= 0, '쉬움 난이도 카드 문구 갱신');
})();

console.log('');
if (fail) {
  console.log('실패 ' + fail + '건:');
  failures.forEach(function (f) { console.log('  ✗ ' + f); });
}
console.log((fail ? 'FAIL' : 'ALL PASS') + ' — 통과 ' + pass + ' / 실패 ' + fail);
process.exit(fail ? 1 : 0);
