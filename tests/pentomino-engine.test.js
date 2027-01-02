/* 펜토미노 클래식 퍼즐 — 엔진 단위 테스트
 * 실행: node tests/pentomino-engine.test.js
 *
 *  · 12 자유 펜토미노(F I L N P T U V W X Y Z): 각 5칸 · 서로 다른 모양 · 고유 방향 63가지
 *    (F8 I2 L8 N8 P8 T4 U4 V4 W4 X1 Y8 Z4) · 회전 4회 항등 · 뒤집기 2회 항등
 *  · 해답 모음 48개: 모두 6×10 60칸을 정확히 한 번씩 덮고, 12조각 각각이 실제 펜토미노 방향 배치인지
 *  · 탐색기 검산: 6×10 타일링 전체 9356가지(= 2339 × 4 대칭) · 내장 48개 모두 전체 해답 집합에 속함
 *  · 퍼즐 생성 Lv.1~Lv.12: 빠진 조각 수 = 레벨, 고정 조각·빈칸·해답 관계, 트레이 방향(해답 방향과 다름)
 *  · 배치·겹침·완성 판정, 불변성, 되돌리기용 복사본
 *  · 결정적 생성: (level, puzzleId) → 항상 같은 퍼즐 · 레벨별 기본 해답 12개 서로 다름 · 퍼즐 번호별 변화
 *  · 빈칸 덩어리 v2 (Lv.1~12 × 48개 퍼즐 = 576개): 빠진 조각 칸이 변으로 이어진 정확히 1개 컴포넌트인지,
 *    바운딩 박스 종횡비 max(w,h)/min(w,h)·밀도가 v1 랜덤 셔플 대비 뚜렷하게 개선됐는지 수치 비교,
 *    세로 띠(2×10 등) 같은 길쭉한 빈칸이 뽑히지 않는지 검증
 *  · 정적 배선: index.html ?v=9 캐시 · 공개 상태(window.PentominoGame) · 소리 자동 정지 배선
 *  · 별 v3(호환): 누적 클리어 횟수 0→0, 4→0, 5→1, 9→1, 10→2, 19→2, 20→3, 50→3 (최대 3개) · nextStarThreshold
 *  · 별 v5: 레벨별 누적 기준 — Lv.1 튜토리얼 1회 ★★★ · 2~3 3회(1/2/3) · 4~6 5회(1/3/5) · 7~9 10회(1/5/10) ·
 *    10~11 20회(1/10/20) · Lv.12 수집 챌린지 1/10/50개 (전체 2,339개)
 *  · 자유 배치 v3: clampToBoard · placeFree(겹쳐도 배치) · getOverlapCells / getPieceOverlapCells ·
 *    isValidBoardState(= isComplete) — 겹침 있으면 클리어 불가, 60칸 완벽 덮기만 클리어, 엄격한 canPlace/place 유지
 *  · 겹침 방지 v4: UI 는 canPlace/place 로 겹침 0칸인 자리만 배치(빈칸이 안 맞아도 겹치지 않으면 자유 배치) ·
 *    드래그 거부 토스트·회전/뒤집기 거부 토스트·invalid 효과음·shake 배선 · index.html ?v=4 · script.js 에 placeFree 없음
 *  · 위에 얹기 v5: placeAny(보드 안 어디에나) · isFloating / floatingPieces(겹치면 위 층, 아니면 바닥) ·
 *    floating↔placed 전이(옮기기·빼기·회전) · floating 이 있으면 12조각 다 놓여도 클리어 아님 · isComplete = floating 0 + 60칸
 *  · Lv.12 해답 키 v5: 60칸 보드 문자열의 4대칭(원본·180°회전·좌우·상하반전) 최소 정규형 키 — 전체 9356 → 고유 2339
 *  · 다음 퍼즐 v5.1: nextPuzzleIdOnClear — 클리어 즉시 nextPuzzleIds 전진·영구 저장 → 재진입/새로고침/다음 퍼즐 모두 새 퍼즐
 *  · v5 정적 배선: 선택→재탭 회전, 화면 좌→우 스와이프 뒤집기, 얹기, 도감 팝업
 *  · v6 보드 히트 테스트: pickPieceAtCell — 모든 12조각×63방향 바운딩 박스 빈 모서리 null · 실제 점유 셀만 그 조각 ·
 *    floating 우선(바운딩 박스 빈칸은 밑의 바닥 조각 또는 null) · 고정 빗금/보드 밖 null · 무작위 20상태×60칸 참조 일치 ·
 *    Lv.7 P2 스크린샷 배치 60/60칸((1,3)→null · (2,1)→I · (3,3)→W)
 *  · v6 정적 배선: 보드 조각 pointer-events: none · boardCellFromPoint · hitTestBoardPiece · hitTestTraySlot ·
 *    선택된 조각 위 터치만 드래그(선택 안 된 조각은 짧은 탭=선택 전환, 좌→우 스와이프=선택 조각만 뒤집기) · ?v=6
 *  · v7 Lv.1 인터랙티브 튜토리얼: 4단계 문구(선택→회전→뒤집기→완성) · 실제 행동 감지 자동 전환 · 다음/× 버튼 ·
 *    상단 ? 버튼(튜토리얼 다시 보기·도움말) · 대상 조각 하이라이트 펄스 · 고정 조각 위 얹힘 힌트 · level === 1 전용
 *  · v7 Lv.12 컬렉션: 용어 통일 · lv12Meta(#N·YYYY-MM-DD, 하위 호환) · 진행률 바(N / 2,339 · X.X%) ·
 *    썸네일 #N+날짜 · 탭 확대 보기(큰 6×10 보드) · 레벨 선택 화면 컬렉션 (N / 2,339) 버튼 · ?v=9
 *  · v10 보드 3종: 6×10 클래식(고유 2,339 · 9356 = 2339 × D2 4) · 5×12 세로(고유 1,010 · 4040 = 1010 × D2 4) ·
 *    8×8 가운데 2×2 구멍((3,3),(3,4),(4,3),(4,4) = 칸 27,28,35,36 · 고유 65 · 520 = 65 × D4 8) —
 *    보드별 내장 해답 48개 유효성(60칸 정확 덮개·구멍 침범 0), 대칭 정규화 키(2,339 / 1,010 / 65 검산),
 *    빈칸 단일 연결성 100%(576×3), 클리어·별·자동 다음 퍼즐·히트 테스트(구멍 칸 항상 null) · ?board= 라우팅 · ?v=10
 *  · v11 보조기능: 연결선 그룹 병합(출구 1칸 → 합침 반복 · 5칸 초과/5칸 미만 출구 0 불가능 · 후보 알파벳) ·
 *    조각별 남은 자리 수(유효 배치 · 5의 배수 구역 유지) · canSolve(풀 수 있음/없음/시간 초과 · 해답 비공개) ·
 *    보조기능 바 정적 배선 · ?v=11
 *  · v12: 보조기능 4개로 정리 — 후보 · 자릿수 · 풀 수 있나?(횟수 제한 해제 = 무제한 · 라벨 '(3)' 카운터·차감 없음 ·
 *    노드 상한 80,000 유지) · 정답 1개(기존 힌트 버튼을 보조 바로 이동 · 컨트롤 행의 중복 힌트 버튼 삭제) ·
 *    흑백 카운터(checkerboardParity) · ? 찍기/복귀/지우기 체크포인트 삭제 ·
 *    트레이 인식 확대(슬롯 상자 전체 · 18px 빈틈 · 최소 44px 슬롯) · 보드별 트레이 동적 스케일(fitTrayScale · 상한 cs×0.9)
 *  · v13: .tray 상하 패딩 12px + 배지 -5px(잘림 수정) · 들어가는지 판정 패딩 제외 · 상태 줄 변화 재스케일 · ?v=13
 *  · v14: 자릿수 보조기능 삭제(보조 바 3버튼 후보 · 풀 수 있나? · 정답 1개 한 줄 · .rc-badge/rc-one/rc-zero CSS 제거 ·
 *    script 의 helpState.counts · btnHelpCounts · E.piecePlacementCounts 호출 제거 · helpers.counts 없음 · 도움말 3개 안내 ·
 *    트레이 동적 확대·슬롯 전체+18px 빈틈 터치 인식·선택 테두리 여유 패딩 유지) · ?v=14 · version 14
 *  · v15: 도움말 바텀 시트 상단 잘림 수정 — .sheet max-height 85vh → min(85dvh, 85vh) · display: flex · flex-direction: column ·
 *    .sheet.help .help-list 만 스크롤(flex: 1 1 auto · min-height: 0 · overflow-y: auto · -webkit-overflow-scrolling: touch · overscroll-behavior: contain) ·
 *    .sheet-grip · .sheet-title · .sheet.help .btn 닫기 flex-shrink: 0 · .sheet-backdrop 상단 최소 여백 · ?v=15 · version 15
 *  · v17: Lv.1 튜토리얼 배너 이전·다음 버튼(tutPrev · tutNext) — 1단계 이전 비활성 · 4단계 다음 비활성(× 로만 닫힘) ·
 *    단계 이동 시 문구·도트 즉시 갱신 · 튕김 힌트 숨김 · 실제 조작 자동 진행 유지 · ?v=17 · version 17
 *  · v16: 정답 1개 = 현재 배치 기준 — engine.solveFromCurrent (solveCore 공유 · canSolve 반환 형태 유지) ·
 *    script doHint 가 E.solveFromCurrent 로 해답 1개를 hintSolution={sig,status,solution} 에 캐시 · solvable 이면 그 해답 자리만 고스트 ·
 *    unsolvable 이면 고스트 없이 안내 · timeout 만 puzzle.solution 원본 해답 fallback · 사용자 5×12 Lv.8(P,U,Y · 유일 해답) 검증 ·
 *    트레이 윗부분 잘림 — refitTrayIfNeeded 실패 시 fitLayout 으로 cs 축소(하한 20 · layoutBusy/layoutPending) · .tray safe center + overflow-y auto ·
 *    트레이 슬롯 크기 = 회전 무관 정사각 dim=max(w,h) 고정(.tray-art) · ?v=16 · version 16
 *  · v18: 보석(💎) · 상점 · 퀘스트 · 후보 30초 타이머 — 3보드 공통 저장 pentomino.quests.v1 (보드별 저장 키 불변 ·
 *    gems 초기 1000 · wallet 100/100/100 · ad 하루 5회 · daily 2 (Lv.4 이상 💎+5 · Lv.7 이상 💎+10) ·
 *    monthly 3 (Lv.7 이상 5회 💎+20 · Lv.10 이상 3회 💎+40 · 노힌트 Lv.7 이상 3회 💎+40) · 업적 6 (첫 클리어 10 ·
 *    3보드 클리어 20 · Lv.10 첫 클리어 40 · Lv.12 수집 1/10/50 → 40/40/80) · 업적은 기존 보드별 저장으로 자동 인식 ·
 *    상점(광고 보고 💎+20 3초 모의 광고 · 후보 10 · 풀 수 있나? 20 · 정답 1개 40) · 보조 3버튼 보유량 표시·차감 ·
 *    후보 30초 카운트다운(30s → 0s 자동 OFF + 오버레이 해제 · 수동 OFF 환불 없음) · 레벨 화면 💎 · 퀘스트(빨간 점) · 상점 ·
 *    메뉴 퀘스트 · 상점 행 · getState.gems/wallet/ad/quests · ?v=18 · version 18
 *  · v19: 테스트 광고 1초(AD_SECONDS = 1) · 광고 완료 → 같은 모달에 보석 지급 완료 창(`💎 +20 보석 지급 완료!` ·
 *    `보유 💎 N` · `확인` 버튼 · 0초 도달 시 1회만 지급 · 확인/배경 탭/Esc 로 닫기 · 중복 지급 없음) ·
 *    업적 확장 14개(기존 6 + 별 누적 10/36/72/108 → 💎 +20/+40/+80/+150 · 컬렉션 100 → +80 · 8×8h 65 → +100 ·
 *    5×12 1,010 → +200 · 6×10 2,339 → +300) · 별 합 최대 3×12×3 = 108 · 보드별 저장에서 자동 계산 · ?v=19 · version 19
 *    정답 1개 고스트 최상단(.piece.ghost.hint z-index 40 — 고정·바닥·얹힘·선택 등 모든 보드 조각 위 · 반투명 채움 + 뚜렷한 점선) ·
 *    unsolvable 이어도 원본 해답(puzzle.solution) 기준 아직 제자리에 놓이지 않은 첫 조각을 1개 차감 후 고스트 표시 ·
 *    토스트 '지금 배치로는 풀 수 없어요 — 원본 기준 X 조각 자리예요' · 다시 누르면 다음 조각 순환
 *  · v20: 트레이가 비어 있어도(모든 조각이 보드에 얹힘·겹침 · 미클리어) 정답 1개 버튼 항상 활성 —
 *    updateHud `btnHint.disabled = cleared` (pc >= missing.length 비활성 제거) · doHint 초입 `if (!remaining.length) return` 제거 ·
 *    solvable 이면 solution 키(얹힘 등) 순환 · unsolvable 이면 originalHintOrder 원본 기준 1조각 최상단 고스트 · 힌트 1개 차감 ·
 *    timeout 이면 트레이 빈 경우 originalHintOrder 순환 · ?v=20 · version 20
 *  · v24: 3보드 레벨 통일 — 8×8h 도 6×10·5×12 처럼 levels=[1..8,12](화면 Lv.1~8 + Lv.9 컬렉션=실제 12),
 *    최대 별 27×3=81 · ach_stars_81(ach_stars_108·ach_stars_90 수령 기록 이어 받기) · 월간/업적 Lv.10 → Lv.8 기준
 *    (monthly_lv8_3 · ach_lv8_clear · ach_lv10_clear 수령 기록 이어 받기) · 8×8h 도움말·컬렉션 Lv.9 · ?v=24 · version 24
 */
'use strict';

var fs = require('fs');
var path = require('path');
var BASE = path.join(__dirname, '..', 'docs', 'pentomino');
var E = require(path.join(BASE, 'engine.js'));
var SOL = require(path.join(BASE, 'solutions.js'));
var SOL5 = require(path.join(BASE, 'solutions-5x12.js'));
var SOL8 = require(path.join(BASE, 'solutions-8x8h.js'));
var html = fs.readFileSync(path.join(BASE, 'index.html'), 'utf8');
var js = fs.readFileSync(path.join(BASE, 'script.js'), 'utf8');
var css = fs.readFileSync(path.join(BASE, 'style.css'), 'utf8');
var snd = fs.readFileSync(path.join(BASE, 'sound.js'), 'utf8');
var engSrc = fs.readFileSync(path.join(BASE, 'engine.js'), 'utf8');

var pass = 0, fail = 0, failures = [];
function ok(cond, label) {
  if (cond) pass++;
  else { fail++; failures.push(label); }
}
function eq(a, b, label) {
  ok(a === b, label + ' (기대 ' + b + ', 실제 ' + a + ')');
}
function jeq(a, b, label) {
  ok(JSON.stringify(a) === JSON.stringify(b), label);
}
function group(name) { console.log('\n' + name); }

/* ─────────────────────────────────────────── 1. 조각 12종 */
group('1. 12조각 · 63방향');
eq(E.COLS, 6, '보드 가로 6열');
eq(E.ROWS, 10, '보드 세로 10행');
eq(E.CELLS, 60, '보드 60칸');
eq(E.MAX_LEVEL, 12, '최고 레벨 12');
eq(E.PIECES.join(''), 'FILNPTUVWXYZ', '조각 목록 12종 F I L N P T U V W X Y Z');

var EXPECT_ORIENTS = { F: 8, I: 2, L: 8, N: 8, P: 8, T: 4, U: 4, V: 4, W: 4, X: 1, Y: 8, Z: 4 };
var allKeys = {};
var orientTotal = 0;

function edgeConnected(cells) {
  var seen = {}, stack = [cells[0]], set = {};
  cells.forEach(function (c) { set[c[0] + ',' + c[1]] = 1; });
  seen[cells[0][0] + ',' + cells[0][1]] = 1;
  while (stack.length) {
    var c = stack.pop();
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
      var k = (c[0] + d[0]) + ',' + (c[1] + d[1]);
      if (set[k] && !seen[k]) { seen[k] = 1; stack.push([c[0] + d[0], c[1] + d[1]]); }
    });
  }
  return Object.keys(seen).length === cells.length;
}

E.PIECES.forEach(function (p) {
  var n = E.orientationCount(p);
  eq(n, EXPECT_ORIENTS[p], p + ' 고유 방향 수');
  orientTotal += n;
  var seen = {};
  for (var o = 0; o < n; o++) {
    var or = E.orientation(p, o);
    eq(or.cells.length, 5, p + '[' + o + '] 5칸');
    var minX = 9, minY = 9, maxX = -1, maxY = -1, keys = {};
    or.cells.forEach(function (c) {
      minX = Math.min(minX, c[0]); minY = Math.min(minY, c[1]);
      maxX = Math.max(maxX, c[0]); maxY = Math.max(maxY, c[1]);
      keys[c[0] + ',' + c[1]] = 1;
    });
    eq(Object.keys(keys).length, 5, p + '[' + o + '] 칸 중복 없음');
    ok(minX === 0 && minY === 0 && maxX === or.w - 1 && maxY === or.h - 1, p + '[' + o + '] 바운딩박스 정규화');
    ok(edgeConnected(or.cells), p + '[' + o + '] 변으로 연결');
    ok(!seen[or.key], p + ' 동형 방향 중복 없음 [' + o + ']');
    seen[or.key] = 1;
    ok(!allKeys[or.key], '다른 조각과 모양 중복 없음 ' + p + '[' + o + ']');
    allKeys[or.key] = p;
    ok(or.cells.every(function (c) { return c[0] >= 0 && c[1] >= 0 && c[0] < or.w && c[1] < or.h; }), p + '[' + o + '] 셀 범위');
  }
  /* 회전 4회 = 항등, 뒤집기 2회 = 항등 */
  for (o = 0; o < n; o++) {
    var r4 = o;
    for (var k = 0; k < 4; k++) r4 = E.rotateOrientation(p, r4);
    eq(r4, o, p + '[' + o + '] 회전 4회 항등');
    var f2 = E.flipOrientation(p, E.flipOrientation(p, o));
    eq(f2, o, p + '[' + o + '] 뒤집기 2회 항등');
    ok(E.rotateOrientation(p, o) !== undefined, p + '[' + o + '] 회전 결과 존재');
  }
  /* 회전은 모든 방향에서 서로 다른 방향으로 가는 순환(치역 = 정의역) */
  var img = {};
  for (o = 0; o < n; o++) img[E.rotateOrientation(p, o)] = 1;
  eq(Object.keys(img).length, n, p + ' 회전은 방향 집합의 순환');
  if (p === 'F' || p === 'L' || p === 'Y') {
    ok(E.flipOrientation(p, 0) !== 0, p + ' 비대칭 조각은 뒤집기가 모양을 바꿈');
  }
});
eq(orientTotal, 63, '전체 고유 방향 63가지');
eq(Object.keys(allKeys).length, 63, '63가지 모두 서로 다른 모양(12 자유 펜토미노)');
eq(E.orientationCount('X'), 1, 'X 조각은 회전·뒤집기에 불변');
eq(E.rotateOrientation('X', 0), 0, 'X 회전 = 그대로');
eq(E.flipOrientation('X', 0), 0, 'X 뒤집기 = 그대로');

/* cellsToBoard / placementForCells */
jeq(E.cellsToBoard('I', 0, 1, 3), [19, 20, 21, 22, 23], 'I 가로 배치 칸 번호(1열 시작)');
eq(E.cellsToBoard('I', 0, 1, 3).length, 5, '배치 칸 5개');
ok(E.cellsToBoard('I', 0, 2, 3) === null, '가로 I 2열 시작은 보드 밖(2+5 > 6)');
ok(E.cellsToBoard('I', 0, -1, 0) === null, '음수 좌표 거부');
ok(E.cellsToBoard('I', 0, 1, 10) === null, '행이 넘치면 null');
ok(E.cellsToBoard('I', 1, 5, 0) !== null, '세로 I 6열 시작 가능');
ok(E.cellsToBoard('I', 1, 5, 6) === null, '세로 I 5행부터는 넘침(10행)');
(function () {
  var or = E.orientation('F', 0);
  var cells = E.cellsToBoard('F', 0, 2, 3).slice().sort(function (a, b) { return a - b; });
  var pl = E.placementForCells('F', cells);
  ok(pl && pl.o === 0 && pl.x === 2 && pl.y === 3, 'placementForCells 역변환');
  ok(or && E.placementForCells('F', [0, 1, 2, 3, 4]) === null, '펜토미노가 아닌 칸 집합은 null');
  ok(E.placementForCells('F', [0, 1, 2, 3]) === null, '4칸은 null');
})();

/* ─────────────────────────────────────────── 2. 해답 모음 */
group('2. 내장 해답 48개');
eq(SOL.length, 48, '해답 48개');
var sigSet = {};
var bankOk = true;
SOL.forEach(function (sol, idx) {
  var keys = Object.keys(sol).sort();
  if (keys.join('') !== E.PIECES.slice().sort().join('')) { bankOk = false; failures.push('해답 ' + idx + ' 조각 12개 아님'); }
  var covered = {};
  var sig = [];
  E.PIECES.forEach(function (p) {
    var c = sol[p];
    if (!c || c.length !== 5) bankOk = false;
    var uniq = {};
    c.forEach(function (cell) {
      if (cell < 0 || cell >= 60) bankOk = false;
      if (uniq[cell] || covered[cell]) bankOk = false;
      uniq[cell] = 1; covered[cell] = 1;
    });
    var pl = E.placementForCells(p, c);
    if (!pl) { bankOk = false; failures.push('해답 ' + idx + ' ' + p + ' 형태 불일치'); return; }
    var back = E.cellsToBoard(p, pl.o, pl.x, pl.y).slice().sort(function (a, b) { return a - b; });
    var sorted = c.slice().sort(function (a, b) { return a - b; });
    if (JSON.stringify(back) !== JSON.stringify(sorted)) { bankOk = false; failures.push('해답 ' + idx + ' ' + p + ' 역변환 불일치'); }
    sig.push(p + ':' + sorted.join(','));
  });
  if (Object.keys(covered).length !== 60) { bankOk = false; failures.push('해답 ' + idx + ' 60칸 덮개 아님'); }
  var sigStr = sig.join('|');
  if (sigSet[sigStr]) { bankOk = false; failures.push('해답 ' + idx + ' 중복'); }
  sigSet[sigStr] = idx;
});
ok(bankOk, '48개 해답 모두: 12조각 · 각 5칸 · 60칸 정확 덮개 · 실제 펜토미노 방향');
eq(Object.keys(sigSet).length, 48, '48개 해답 모두 서로 다름');

/* ─────────────────────────────────────────── 3. 탐색기 검산 */
group('3. 탐색기 전체 해답 수 (9356 = 2339 × 4 대칭)');
var solved = E.solveAll({ collect: true });
eq(solved.count, 9356, '6×10 전체 타일링 수 9356');
eq(solved.count, 2339 * 4, '대칭 4배 = 2339가지');
eq(solved.solutions.length, 9356, '수집한 해답 수 일치');
var solvedSigs = {};
var firstFewOk = true;
for (var si = 0; si < solved.solutions.length; si++) {
  var s = solved.solutions[si];
  var cov = {};
  var sigParts = [];
  E.PIECES.forEach(function (p) {
    var c = s[p].slice().sort(function (a, b) { return a - b; });
    c.forEach(function (cell) { cov[cell] = 1; });
    if (!E.placementForCells(p, c)) firstFewOk = false;
    sigParts.push(p + ':' + c.join(','));
  });
  if (Object.keys(cov).length !== 60) firstFewOk = false;
  solvedSigs[sigParts.join('|')] = 1;
}
ok(firstFewOk, '탐색기 해답 전부 유효');
var allInSolver = true;
Object.keys(sigSet).forEach(function (sig) { if (!solvedSigs[sig]) allInSolver = false; });
ok(allInSolver, '내장 해답 48개가 모두 실제 전체 해답 집합에 속함');
var lim = E.solveAll({ limit: 5, collect: true });
eq(lim.count, 5, 'limit 옵션 동작');
var noCollect = { a: E.solveAll({ collect: false }).count };
eq(noCollect.a, 9356, 'collect:false 도 같은 수');

/* ─────────────────────────────────────────── 4. 퍼즐 생성 Lv.1~12 */
group('4. 퍼즐 Lv.1 ~ Lv.12 (puzzleId 0)');
function cellsOfPieces(list) {
  var out = [];
  list.forEach(function (x) { out = out.concat(x.cells); });
  return out;
}
for (var lv = 1; lv <= 12; lv++) {
  var pz = E.generatePuzzle(lv, 0, SOL);
  eq(pz.level, lv, 'Lv.' + lv + ' level');
  eq(pz.puzzleId, 0, 'Lv.' + lv + ' puzzleId');
  eq(pz.key, 'L' + lv + 'P0', 'Lv.' + lv + ' key');
  eq(pz.cols, 6, 'Lv.' + lv + ' cols 6');
  eq(pz.rows, 10, 'Lv.' + lv + ' rows 10');
  eq(pz.missing.length, lv, 'Lv.' + lv + ' 빠진 조각 수 = 레벨');
  eq(pz.locked.length, 12 - lv, 'Lv.' + lv + ' 고정 조각 수 = 12 - 레벨');
  eq(pz.tray.length, lv, 'Lv.' + lv + ' 트레이 조각 수 = 레벨');
  eq(pz.holes.length, 5 * lv, 'Lv.' + lv + ' 빈칸 수 = 5 × 레벨');
  eq(pz.solution.length, 12, 'Lv.' + lv + ' 해답 12조각');

  /* 빠진 조각: 중복 없음 · PIECES 순서 · 트레이와 1:1 */
  var missSet = {};
  pz.missing.forEach(function (p, i) {
    ok(!missSet[p], 'Lv.' + lv + ' 빠진 조각 중복 없음 ' + p);
    missSet[p] = 1;
    if (i > 0) ok(E.PIECES.indexOf(pz.missing[i - 1]) < E.PIECES.indexOf(p), 'Lv.' + lv + ' 빠진 조각 정렬 순서');
  });
  jeq(pz.tray.map(function (t) { return t.piece; }), pz.missing, 'Lv.' + lv + ' 트레이 = 빠진 조각');

  /* 고정 조각 + 빈칸 = 60칸 정확 분할 */
  var occ = {}, overlap = false;
  pz.locked.forEach(function (lp) {
    eq(lp.cells.length, 5, 'Lv.' + lv + ' 고정 ' + lp.piece + ' 5칸');
    ok(!!E.placementForCells(lp.piece, lp.cells), 'Lv.' + lv + ' 고정 ' + lp.piece + ' 형태');
    lp.cells.forEach(function (c) { if (occ[c]) overlap = true; occ[c] = 'L'; });
  });
  pz.holes.forEach(function (c) { if (occ[c]) overlap = true; occ[c] = 'H'; });
  eq(Object.keys(occ).length, 60, 'Lv.' + lv + ' 고정 + 빈칸 = 60칸');
  ok(!overlap, 'Lv.' + lv + ' 고정·빈칸 겹침 없음');

  /* 고정 조각·빈칸은 해답의 부분집합과 정확히 일치 */
  var solMap = {};
  pz.solution.forEach(function (sp) { solMap[sp.piece] = sp.cells; });
  var lockMatch = true, holeMatch = true;
  pz.locked.forEach(function (lp) {
    if (JSON.stringify(lp.cells) !== JSON.stringify(solMap[lp.piece].slice().sort(function (a, b) { return a - b; }))) lockMatch = false;
  });
  var holeFromSol = [];
  pz.missing.forEach(function (p) { holeFromSol = holeFromSol.concat(solMap[p]); });
  holeFromSol.sort(function (a, b) { return a - b; });
  if (JSON.stringify(holeFromSol) !== JSON.stringify(pz.holes)) holeMatch = false;
  ok(lockMatch, 'Lv.' + lv + ' 고정 조각 = 해답 그대로');
  ok(holeMatch, 'Lv.' + lv + ' 빈칸 = 빠진 조각의 해답 칸');

  /* 트레이 초기 방향: 해답 방향과 다름(방향이 2가지 이상인 조각) */
  var trayOk = true;
  pz.tray.forEach(function (t) {
    var n = E.orientationCount(t.piece);
    ok(t.o >= 0 && t.o < n, 'Lv.' + lv + ' 트레이 ' + t.piece + ' 방향 범위');
    var sp = E.solutionPlacementOf(pz, t.piece);
    if (!sp) trayOk = false;
    if (n > 1 && sp && sp.o === t.o) trayOk = false;
  });
  ok(trayOk, 'Lv.' + lv + ' 트레이 방향은 해답 방향과 다름(가능한 조각)');

  /* 해답대로 놓으면 완성 — 단계별 canPlace / isComplete */
  var pls = {};
  for (var mi = 0; mi < pz.missing.length; mi++) {
    var p = pz.missing[mi];
    var spc = E.solutionPlacementOf(pz, p);
    ok(spc !== null, 'Lv.' + lv + ' ' + p + ' 해답 배치 존재');
    ok(E.canPlace(pz, pls, p, spc.o, spc.x, spc.y), 'Lv.' + lv + ' ' + p + ' 해답 자리 canPlace');
    var before = JSON.stringify(pls);
    var next = E.place(pz, pls, p, spc.o, spc.x, spc.y);
    ok(next !== null, 'Lv.' + lv + ' ' + p + ' place 성공');
    eq(JSON.stringify(pls), before, 'Lv.' + lv + ' place 는 원본 placements 를 바꾸지 않음');
    pls = next;
    eq(E.placedCount(pls), mi + 1, 'Lv.' + lv + ' placedCount ' + (mi + 1));
    eq(E.isComplete(pz, pls), mi === pz.missing.length - 1, 'Lv.' + lv + ' 완성 판정(' + (mi + 1) + '개)');
  }
  ok(E.isComplete(pz, pls), 'Lv.' + lv + ' 해답 배치로 완성');
  var occFinal = E.occupancy(pz, pls, null);
  ok(occFinal.every(function (v) { return v === 1; }), 'Lv.' + lv + ' 완성 시 60칸 모두 점유');

  /* 하나 빼면 미완성 · 복사본 독립 */
  var firstP = pz.missing[0];
  var minus = E.remove(pls, firstP);
  ok(!E.isComplete(pz, minus), 'Lv.' + lv + ' 한 조각 빼면 미완성');
  eq(E.placedCount(minus), pz.missing.length - 1, 'Lv.' + lv + ' remove 후 개수');
  eq(E.placedCount(pls), pz.missing.length, 'Lv.' + lv + ' remove 는 원본 불변');
  var clone = E.clonePlacements(pls);
  clone[firstP].x += 99;
  ok(pls[firstP].x !== clone[firstP].x, 'Lv.' + lv + ' clonePlacements 독립');

  /* 불가 배치: 보드 밖 · 고정 칸과 겹침 · 다른 조각과 겹침 */
  ok(!E.canPlace(pz, {}, firstP, 0, 6, 0), 'Lv.' + lv + ' 6열 시작 불가');
  ok(!E.canPlace(pz, {}, firstP, 0, -1, 0), 'Lv.' + lv + ' 음수 불가');
  if (pz.locked.length) {
    var lockedCell = pz.locked[0].cells[0];
    var blocked = null;
    outer:
    for (var o = 0; o < E.orientationCount(firstP); o++) {
      for (var y = 0; y < 10; y++) for (var x = 0; x < 6; x++) {
        var cs2 = E.cellsToBoard(firstP, o, x, y);
        if (cs2 && cs2.indexOf(lockedCell) >= 0) { blocked = { o: o, x: x, y: y }; break outer; }
      }
    }
    ok(blocked !== null, 'Lv.' + lv + ' 고정 칸을 덮는 배치 존재');
    if (blocked) ok(!E.canPlace(pz, {}, firstP, blocked.o, blocked.x, blocked.y), 'Lv.' + lv + ' 고정 칸과 겹치면 불가');
  }
  if (pz.missing.length >= 2) {
    var secondP = pz.missing[1];
    var sp0 = E.solutionPlacementOf(pz, firstP);
    var pls1 = E.place(pz, {}, firstP, sp0.o, sp0.x, sp0.y);
    ok(!E.canPlace(pz, pls1, secondP, sp0.o, sp0.x, sp0.y), 'Lv.' + lv + ' 다른 조각 자리와 겹치면 불가');
    eq(E.place(pz, pls1, secondP, sp0.o, sp0.x, sp0.y), null, 'Lv.' + lv + ' 겹치는 place 는 null');
    ok(E.canPlace(pz, pls1, firstP, sp0.o, sp0.x, sp0.y), 'Lv.' + lv + ' 자기 자신 자리는 다시 놓기 허용');
  }
}

/* Lv.1 · Lv.12 성격 */
(function () {
  var p1 = E.generatePuzzle(1, 0, SOL);
  eq(p1.locked.length, 11, 'Lv.1 고정 조각 11개');
  eq(p1.holes.length, 5, 'Lv.1 빈칸 5칸');
  eq(p1.missing.length, 1, 'Lv.1 빠진 조각 1개');
  var p12 = E.generatePuzzle(12, 0, SOL);
  eq(p12.locked.length, 0, 'Lv.12 고정 조각 0개(빈 보드)');
  eq(p12.holes.length, 60, 'Lv.12 빈칸 60칸');
  eq(p12.missing.length, 12, 'Lv.12 빠진 조각 12개');
  jeq(p12.missing, E.PIECES, 'Lv.12 모든 조각이 빠짐');
  /* 빈 Lv.12에서 아무 데나 놓기: (1,4)에 I 가로 */
  ok(E.canPlace(p12, {}, 'I', 0, 1, 4), 'Lv.12 빈 보드 1열 시작 가능');
  ok(!E.canPlace(p12, {}, 'I', 0, 2, 5), 'Lv.12 2열 시작은 가로 I 넘침');
})();

/* ─────────────────────────────────────────── 5. 결정성 · 다양성 */
group('5. 결정적 생성 · 퍼즐 번호별 다양성');
(function () {
  var allSame = true;
  for (var lv = 1; lv <= 12; lv++) {
    for (var pid = 0; pid <= 5; pid++) {
      var a = E.generatePuzzle(lv, pid, SOL);
      var b = E.generatePuzzle(lv, pid, SOL);
      if (JSON.stringify(a) !== JSON.stringify(b)) { allSame = false; failures.push('결정성 L' + lv + 'P' + pid); }
      if (a.key !== 'L' + lv + 'P' + pid) allSame = false;
    }
  }
  ok(allSame, '(level, puzzleId) → 항상 같은 퍼즐');
  eq(E.hashSeed(3, 0), E.hashSeed(3, 0), 'hashSeed 결정적');
  ok(E.hashSeed(3, 0) !== E.hashSeed(3, 1), 'hashSeed 는 puzzleId 별로 다름');
  ok(!/Math\.random|Date\.now|new Date/.test(engSrc), 'engine.js 에 비결정적 난수·시각 없음');
  ok(!/Math\.random|Date\.now/.test(js) && (js.match(/new Date\(/g) || []).length === 1 && /function todayISO\(\) \{\s*var d = new Date\(\);/.test(js), 'script.js 퍼즐 생성에 비결정적 난수·시각 없음 (new Date 는 컬렉션 등록 날짜 todayISO 한 곳만)');

  /* 레벨별 기본 해답 12개가 서로 다름 (puzzleId 0, 1, 2, 3 모두) */
  for (pid = 0; pid < 4; pid++) {
    var seen = {};
    for (lv = 1; lv <= 12; lv++) {
      var pz = E.generatePuzzle(lv, pid, SOL);
      ok(!seen[pz.solutionIndex], 'puzzleId ' + pid + ' Lv.' + lv + ' 해답 중복 없음');
      seen[pz.solutionIndex] = 1;
    }
  }
  /* 같은 레벨에서 퍼즐 번호를 바꾸면 해답이 달라짐 */
  for (lv = 1; lv <= 12; lv++) {
    ok(E.generatePuzzle(lv, 0, SOL).solutionIndex !== E.generatePuzzle(lv, 1, SOL).solutionIndex, 'Lv.' + lv + ' 퍼즐 1·2 해답 다름');
  }
  /* 같은 레벨에서 퍼즐 번호별 빠진 조각 조합이 달라짐 (Lv.5, 10개 번호) */
  var combos = {};
  for (pid = 0; pid < 10; pid++) combos[E.generatePuzzle(5, pid, SOL).missing.join('')] = 1;
  ok(Object.keys(combos).length >= 5, 'Lv.5 퍼즐 번호별 빠진 조각 조합 다양 (10개 중 ' + Object.keys(combos).length + '가지)');
  /* 음수 puzzleId / 범위 밖 level 보정 */
  ok(E.generatePuzzle(-3, -1, SOL).level === 1, 'level 최소 1 보정');
  ok(E.generatePuzzle(99, 0, SOL).level === 12, 'level 최대 12 보정');
  ok(E.generatePuzzle(1, -1, SOL).puzzleId === -1, 'puzzleId 음수 유지');

  /* 해답 모음 없이 호출하면 오류 */
  var threw = false;
  try { E.generatePuzzle(1, 0, []); } catch (e) { threw = true; }
  ok(threw, '해답 모음 없으면 generatePuzzle 오류');
})();

/* ─────────────────────────────────────────── 5b. 빈칸 덩어리 v2 */
group('5b. 빈칸 덩어리 v2 — 인접 100% · 정사각형에 가까운 컴팩트 빈칸');

/* 독립 구현(엔진의 holeMetrics 와 별개로 테스트가 직접 계산) */
function holeShapeV2(cells) {
  var set = {}, i;
  for (i = 0; i < cells.length; i++) set['x' + (cells[i] % 6) + 'y' + Math.floor(cells[i] / 6)] = 1;
  var comps = 0, seen = {};
  for (i = 0; i < cells.length; i++) {
    var k0 = 'x' + (cells[i] % 6) + 'y' + Math.floor(cells[i] / 6);
    if (seen[k0]) continue;
    comps++;
    var stack = [cells[i]]; seen[k0] = 1;
    while (stack.length) {
      var c = stack.pop(), x = c % 6, y = Math.floor(c / 6);
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        var nx = x + d[0], ny = y + d[1];
        if (nx < 0 || nx >= 6 || ny < 0 || ny >= 10) return;
        var key = 'x' + nx + 'y' + ny;
        if (set[key] && !seen[key]) { seen[key] = 1; stack.push(ny * 6 + nx); }
      });
    }
  }
  var x0 = 99, y0 = 99, x1 = -1, y1 = -1;
  for (i = 0; i < cells.length; i++) {
    var cx = cells[i] % 6, cy = Math.floor(cells[i] / 6);
    if (cx < x0) x0 = cx; if (cx > x1) x1 = cx;
    if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
  }
  var w = x1 - x0 + 1, h = y1 - y0 + 1;
  return { w: w, h: h, area: w * h, ratio: Math.max(w, h) / Math.min(w, h), density: cells.length / (w * h), components: comps };
}

/* v1 방식(시드 피셔-예이츠 셔플로 빠진 조각 k개) 재현 — 비교 기준선 */
function v1Holes(lv, pid) {
  var rnd = E.mulberry32(E.hashSeed(lv, pid));
  var order = E.PIECES.slice();
  for (var i = order.length - 1; i > 0; i--) {
    var j = Math.floor(rnd() * (i + 1));
    var tmp = order[i]; order[i] = order[j]; order[j] = tmp;
  }
  var si = ((lv - 1) + E.SOLUTION_BLOCK * pid) % SOL.length;
  var out = [];
  order.slice(0, lv).forEach(function (p) { out = out.concat(SOL[si][p]); });
  return out;
}

var V2_ALL = { puzzles: 0, disconnected: [], nonUnit: [], aspectViolation: [], lowFill: [], holesMismatch: 0, nondeterministic: 0 };
var V2_PER_LEVEL = {};   // lv → { v1Ratio, v1Density, v1Connected, v2Ratio, v2Density, v2Connected, minDensity, maxRatio, shapes }
/* v23: Lv.1~6 빈칸은 종횡비 3 이하·채울률 0.83 이상인 직사각형에 가까운 모양을 고른다 (v2 의 종횡비 1.0 강제는 v23 에서 대체) */
var V23_HOLE_MAX_RATIO = 3;

for (var vlv = 1; vlv <= 12; vlv++) {
  var st = { v1Ratio: 0, v1Density: 0, v1Connected: 0, v2Ratio: 0, v2Density: 0, v2Connected: 0, minDensity: 9, maxRatio: 0, shapes: {} };
  for (var vpid = 0; vpid < 48; vpid++) {
    V2_ALL.puzzles++;
    var vpz = E.generatePuzzle(vlv, vpid, SOL);
    var vpz2 = E.generatePuzzle(vlv, vpid, SOL);
    if (JSON.stringify(vpz) !== JSON.stringify(vpz2)) V2_ALL.nondeterministic++;
    var vs = holeShapeV2(vpz.holes);
    if (vs.components !== 1) V2_ALL.disconnected.push('L' + vlv + 'P' + vpid + ':' + vs.components);
    if (vs.components !== 1) V2_ALL.nonUnit.push(vpz.key);
    /* 빈칸 초점(Lv.1~6): 너무 길쭉한 막대 금지(종횡비 ≤ 3) · 바운딩 박스를 꽉 채운다(6×10 은 구멍 없음 → density = fill ≥ 0.83) */
    if (vlv <= 6) {
      if (vs.ratio > V23_HOLE_MAX_RATIO + 1e-6) V2_ALL.aspectViolation.push(vpz.key + ' ' + vs.w + 'x' + vs.h);
      if (vs.density < 0.83 - 1e-9) V2_ALL.lowFill.push(vpz.key + ' ' + vs.density.toFixed(3));
    }
    /* 빈칸 = 빠진 조각의 해답 칸 합집합 */
    var expectHoles = [];
    vpz.missing.forEach(function (p) { expectHoles = expectHoles.concat(E.solutionCellsOf(vpz, p)); });
    expectHoles.sort(function (a, b) { return a - b; });
    if (JSON.stringify(expectHoles) !== JSON.stringify(vpz.holes)) V2_ALL.holesMismatch++;

    var vs1 = holeShapeV2(v1Holes(vlv, vpid));
    st.v1Ratio += vs1.ratio; st.v1Density += vs1.density; st.v1Connected += (vs1.components === 1 ? 1 : 0);
    st.v2Ratio += vs.ratio; st.v2Density += vs.density; st.v2Connected += (vs.components === 1 ? 1 : 0);
    if (vs.density < st.minDensity) st.minDensity = vs.density;
    if (vs.ratio > st.maxRatio) st.maxRatio = vs.ratio;
    st.shapes[vs.w + 'x' + vs.h] = (st.shapes[vs.w + 'x' + vs.h] || 0) + 1;
  }
  st.v1Ratio /= 48; st.v1Density /= 48; st.v1Connected /= 48;
  st.v2Ratio /= 48; st.v2Density /= 48; st.v2Connected /= 48;
  V2_PER_LEVEL[vlv] = st;
}

{
  eq(V2_ALL.puzzles, 12 * 48, 'v2 검증 퍼즐 수 Lv.1~12 × 48 = 576');
  eq(V2_ALL.disconnected.length, 0, '576개 퍼즐 전부 빠진 조각 칸이 변으로 이어진 정확히 1개 컴포넌트 (불일치 ' + V2_ALL.disconnected.slice(0, 5).join(', ') + ')');
  eq(V2_ALL.holesMismatch, 0, '576개 퍼즐 전부 빈칸 = 빠진 조각 해답 칸 합집합');
  eq(V2_ALL.nondeterministic, 0, '576개 퍼즐 전부 (level, puzzleId) → 항상 같은 퍼즐');
  eq(V2_ALL.aspectViolation.length, 0, 'v23 Lv.1~6 빈칸 종횡비 ≤ 3 (너무 길쭉한 막대 없음) (' + V2_ALL.aspectViolation.slice(0, 5).join(', ') + ')');
  eq(V2_ALL.lowFill.length, 0, 'v23 Lv.1~6 빈칸 채울률 ≥ 0.83 — 바운딩 박스에 꽉 찬 직사각형에 가까움 (' + V2_ALL.lowFill.slice(0, 5).join(', ') + ')');
}

/* 수치 비교 출력 + 개선 단언 */
console.log('   lv |  v1 종횡비 · 밀도 · 한덩어리% |  v23 빈칸 종횡비 · 밀도 · 한덩어리% | v23 최대 종횡비 | v23 바운딩 박스');
for (var tlv = 1; tlv <= 12; tlv++) {
  var ts = V2_PER_LEVEL[tlv];
  console.log('   ' + (tlv < 10 ? ' ' : '') + tlv + ' |  ' + ts.v1Ratio.toFixed(3) + ' · ' + ts.v1Density.toFixed(3) + ' · ' + (100 * ts.v1Connected).toFixed(1) + '% |  ' +
    ts.v2Ratio.toFixed(3) + ' · ' + ts.v2Density.toFixed(3) + ' · ' + (100 * ts.v2Connected).toFixed(1) + '% | ' + ts.maxRatio.toFixed(3) + ' | ' +
    Object.keys(ts.shapes).map(function (k) { return k + '×' + ts.shapes[k]; }).join(' '));
}
/* v1 랜덤 방식 대비: 한 덩어리 비율 100% · 빈칸 채울률(밀도) 뚜렷한 증가 */
ok(V2_PER_LEVEL[4].v1Connected < 0.5 && V2_PER_LEVEL[4].v2Connected === 1, 'Lv.4 v1 한덩어리 비율 < 50% → v23 100%');
ok(V2_PER_LEVEL[6].v1Connected < 0.5 && V2_PER_LEVEL[6].v2Connected === 1, 'Lv.6 v1 한덩어리 비율 < 50% → v23 100%');
ok(V2_PER_LEVEL[8].v1Connected < 0.7 && V2_PER_LEVEL[8].v2Connected === 1, 'Lv.8 v1 한덩어리 비율 < 70% → v23 100%');
ok(V2_PER_LEVEL[2].v2Density > V2_PER_LEVEL[2].v1Density + 0.2, 'Lv.2 평균 빈칸 채울률 증가 (v1 ' + V2_PER_LEVEL[2].v1Density.toFixed(3) + ' → v23 ' + V2_PER_LEVEL[2].v2Density.toFixed(3) + ')');
ok(V2_PER_LEVEL[3].v2Density > V2_PER_LEVEL[3].v1Density + 0.3, 'Lv.3 평균 빈칸 채울률 증가 (v1 ' + V2_PER_LEVEL[3].v1Density.toFixed(3) + ' → v23 ' + V2_PER_LEVEL[3].v2Density.toFixed(3) + ')');
ok(V2_PER_LEVEL[4].v2Density > V2_PER_LEVEL[4].v1Density + 0.3, 'Lv.4 평균 빈칸 채울률 증가 (v1 ' + V2_PER_LEVEL[4].v1Density.toFixed(3) + ' → v23 ' + V2_PER_LEVEL[4].v2Density.toFixed(3) + ')');
ok(V2_PER_LEVEL[5].v2Density > V2_PER_LEVEL[5].v1Density + 0.3, 'Lv.5 평균 빈칸 채울률 증가 (v1 ' + V2_PER_LEVEL[5].v1Density.toFixed(3) + ' → v23 ' + V2_PER_LEVEL[5].v2Density.toFixed(3) + ')');
ok(V2_PER_LEVEL[6].v2Density > V2_PER_LEVEL[6].v1Density + 0.2, 'Lv.6 평균 빈칸 채울률 증가 (v1 ' + V2_PER_LEVEL[6].v1Density.toFixed(3) + ' → v23 ' + V2_PER_LEVEL[6].v2Density.toFixed(3) + ')');
ok(V2_PER_LEVEL[4].v2Ratio <= 1.5 + 1e-9 && V2_PER_LEVEL[4].v1Ratio - V2_PER_LEVEL[4].v2Ratio > 0.05, 'Lv.4 평균 종횡비 감소 (v1 ' + V2_PER_LEVEL[4].v1Ratio.toFixed(3) + ' → v23 ' + V2_PER_LEVEL[4].v2Ratio.toFixed(3) + ')');
ok(V2_PER_LEVEL[2].v2Ratio <= 1.34 + 1e-9 && V2_PER_LEVEL[2].v1Ratio - V2_PER_LEVEL[2].v2Ratio > 0.5, 'Lv.2 평균 종횡비 크게 감소 (v1 ' + V2_PER_LEVEL[2].v1Ratio.toFixed(3) + ' → v23 ' + V2_PER_LEVEL[2].v2Ratio.toFixed(3) + ')');
/* 엔진 holeMetrics 와 테스트 독립 계산 일치 */
(function () {
  var pz = E.generatePuzzle(5, 3, SOL);
  var m = E.holeMetrics(pz.holes), s = holeShapeV2(pz.holes);
  ok(m.w === s.w && m.h === s.h && m.components === s.components && Math.abs(m.ratio - s.ratio) < 1e-12 && Math.abs(m.density - s.density) < 1e-12 && m.area === s.area, 'engine.holeMetrics = 테스트 독립 계산');
  ok(m.blockedIn === 0 && m.effectiveArea === m.area && Math.abs(m.fill - m.density) < 1e-12 && m.crossesHole === false, 'v23 holeMetrics 확장 필드 (blockedIn=0 · effectiveArea=area · fill=density · crossesHole=false)');
  eq(m.excess, m.perimeter - 2 * (m.w + m.h), 'v23 holeMetrics excess = perimeter − 2(w+h)');
  eq(E.holeComponentCount(pz.holes), 1, 'engine.holeComponentCount 한 덩어리');
})();
/* Lv.12 는 빈 보드(60칸)라 바운딩 박스가 보드 전체 6×10 고정 */
(function () {
  var r = V2_PER_LEVEL[12];
  ok(Math.abs(r.v2Ratio - 10 / 6) < 1e-9, 'Lv.12 바운딩 박스 6×10 종횡비 1.667 고정');
  eq(r.shapes['6x10'], 48, 'Lv.12 48개 모두 6×10');
})();

/* ─────────────────────────────────────────── 5b-2. v23 직사각형 우선 출제 */
group('5b-2. v23 직사각형 우선 출제 — 빈칸(Lv.1~6)·기존 배치 도형(Lv.7~11) 컴팩트 + 8×8h 구멍 회피');

/* 독립 구현: 초점 칸 목록의 바운딩 박스 · 구멍 칸 수 · 유효 넓이 · 채움률 · 들쭉날쭉 둘레 · 종횡비 */
function regionMetricsV23(B, cells) {
  var cols = B.cols, rows = B.rows, set = {}, i;
  for (i = 0; i < cells.length; i++) set[cells[i]] = 1;
  var x0 = cols, x1 = -1, y0 = rows, y1 = -1;
  for (i = 0; i < cells.length; i++) {
    var x = cells[i] % cols, y = Math.floor(cells[i] / cols);
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  var w = x1 - x0 + 1, h = y1 - y0 + 1, per = 0;
  for (i = 0; i < cells.length; i++) {
    var c = cells[i], cx = c % cols, cy = Math.floor(c / cols);
    if (cx === 0 || !set[c - 1]) per++;
    if (cx === cols - 1 || !set[c + 1]) per++;
    if (cy === 0 || !set[c - cols]) per++;
    if (cy === rows - 1 || !set[c + cols]) per++;
  }
  var blk = 0;
  (B.blocked || []).forEach(function (b) {
    var bx = b % cols, by = Math.floor(b / cols);
    if (bx >= x0 && bx <= x1 && by >= y0 && by <= y1) blk++;
  });
  var eff = w * h - blk;
  return {
    w: w, h: h, blk: blk, eff: eff, fill: cells.length / eff,
    ratio: Math.max(w, h) / Math.min(w, h), excess: per - 2 * (w + h), perimeter: per,
    components: B.holeComponentCount(cells)
  };
}

var V23_BOARDS = [
  { id: '6x10', bank: SOL, cross: {} },
  { id: '5x12', bank: SOL5, cross: {} },
  /* 8×8h: 구멍을 피한 후보가 있는 레벨은 구멍을 가로지르는 선택이 0건이어야 한다.
   *   Lv.1~3(빈칸 5~15칸) 0건 · Lv.4(빈칸 20칸) 구멍을 피한 후보가 있는 36개만 회피(나머지 12개는 불가피) ·
   *   Lv.8~11(고정 20~5칸) 0건. Lv.5~7 은 20칸 초과/고정 25칸으로 구멍을 피할 수 없다. */
  { id: '8x8h', bank: SOL8, cross: { 1: 0, 2: 0, 3: 0, 4: 12, 8: 0, 9: 0, 10: 0, 11: 0 } }
];
/* 레벨별 최소 채움률 (실측 최악값보다 약간 여유): Lv.1~6 빈칸 · Lv.7~11 고정 도형 */
var V23_MIN_FILL = { 1: 0.83, 2: 0.66, 3: 0.75, 4: 0.80, 5: 0.83, 6: 0.83, 7: 0.83, 8: 0.80, 9: 0.71, 10: 0.83, 11: 0.83 };

(function () {
  var badFocusConn = [], badHoleConn = [], badAspect = [], badFill = [], badDet = 0, badSol = 0, badMeta = 0;
  var fillByLevel = {}, crossByBoardLevel = {}, perBoardLevel = {};
  var checked = 0;
  V23_BOARDS.forEach(function (bd) {
    var B = E.getBoard(bd.id);
    for (var lv = 1; lv <= 11; lv++) {
      fillByLevel[lv] = fillByLevel[lv] || { sum: 0, n: 0, min: 9, max: 0 };
      var key = bd.id + '|' + lv;
      perBoardLevel[key] = { fillSum: 0, fillMin: 9, ratioMax: 0, excessSum: 0, cross: 0 };
      for (var pid = 0; pid < 48; pid++) {
        var pz = B.generatePuzzle(lv, pid, bd.bank);
        checked++;
        if (JSON.stringify(B.generatePuzzle(lv, pid, bd.bank)) !== JSON.stringify(pz)) badDet++;
        var lockedCells = [];
        pz.locked.forEach(function (l) { lockedCells = lockedCells.concat(l.cells); });
        var focus = lv <= 6 ? pz.holes : lockedCells;      // Lv.1~6 빈칸 · Lv.7~11 기존 배치 도형
        var wantFocus = (lv <= 6 ? lv : 12 - lv) * 5;
        if (focus.length !== wantFocus || pz.missing.length !== lv || pz.locked.length !== 12 - lv) badMeta++;
        var fm = regionMetricsV23(B, focus), hm = regionMetricsV23(B, pz.holes);
        if (fm.components !== 1) badFocusConn.push(bd.id + ' L' + lv + 'P' + pid);
        if (hm.components !== 1) badHoleConn.push(bd.id + ' L' + lv + 'P' + pid);
        if (fm.ratio > 3 + 1e-9) badAspect.push(bd.id + ' L' + lv + 'P' + pid + ' ' + fm.w + 'x' + fm.h);
        if (fm.fill < V23_MIN_FILL[lv] - 1e-9) badFill.push(bd.id + ' L' + lv + 'P' + pid + ' ' + fm.fill.toFixed(3));
        fillByLevel[lv].sum += fm.fill; fillByLevel[lv].n++;
        if (fm.fill < fillByLevel[lv].min) fillByLevel[lv].min = fm.fill;
        if (fm.fill > fillByLevel[lv].max) fillByLevel[lv].max = fm.fill;
        var pb = perBoardLevel[key];
        pb.fillSum += fm.fill; if (fm.fill < pb.fillMin) pb.fillMin = fm.fill;
        if (fm.ratio > pb.ratioMax) pb.ratioMax = fm.ratio;
        pb.excessSum += fm.excess;
        if (fm.blk > 0) { pb.cross++; if (bd.cross[lv] === undefined) crossByBoardLevel[bd.id + '|' + lv] = (crossByBoardLevel[bd.id + '|' + lv] || 0) + 1; }
        if (pid === 0) {
          var pls = {};
          pz.missing.forEach(function (m) { var sp = B.solutionPlacementOf(pz, m); if (sp && pls) pls = B.placeAny(pz, pls, m, sp.o, sp.x, sp.y); });
          if (!pls || !B.isComplete(pz, pls)) badSol++;
        }
      }
    }
  });
  eq(checked, 3 * 11 * 48, 'v23 검증 퍼즐 3보드 × Lv.1~11 × 48 = 1,584');
  eq(badMeta, 0, 'v23 초점 영역 = Lv.1~6 빈칸(5×lv칸) · Lv.7~11 고정 도형(5×(12−lv)칸) · missing/locked 수 일치');
  eq(badFocusConn.length, 0, 'v23 초점 영역 1,584개 모두 변으로 이어진 한 덩어리 (' + badFocusConn.slice(0, 3).join(', ') + ')');
  eq(badHoleConn.length, 0, 'v23 빈칸은 모든 레벨에서 한 덩어리 유지 (' + badHoleConn.slice(0, 3).join(', ') + ')');
  eq(badAspect.length, 0, 'v23 초점 영역 종횡비 ≤ 3.0 — 너무 길쭉한 막대 없음 (' + badAspect.slice(0, 3).join(', ') + ')');
  eq(badFill.length, 0, 'v23 초점 영역 레벨별 최소 채움률 충족 — 바운딩 박스에 최대한 꽉 찬 직사각형에 가까움 (' + badFill.slice(0, 3).join(', ') + ')');
  eq(badDet, 0, 'v23 (board, level, puzzleId) → 항상 같은 퍼즐 (결정적)');
  eq(badSol, 0, 'v23 Lv.1~11 pid 0 해답대로 놓으면 클리어 (풀 수 있음 유지)');

  /* 구멍 회피: 8×8h 에서 구멍을 가로지르지 않는 후보가 있는 레벨은 모두 회피 */
  V23_BOARDS.forEach(function (bd) {
    Object.keys(bd.cross).forEach(function (lv) {
      var got = perBoardLevel[bd.id + '|' + lv].cross;
      eq(got, bd.cross[lv], 'v23 ' + bd.id + ' Lv.' + lv + ' 구멍 가로지름 ' + bd.cross[lv] + '/48 (구멍을 피한 후보 우선)');
    });
  });

  /* 레벨별 평균·최악 채움률 출력 + 하한 단언 */
  console.log('   v23 lv | 초점(빈칸 Lv1~6 · 고정 Lv7~11) 채움률 평균 · 최악 · 최고 | 목표');
  for (var lv2 = 1; lv2 <= 11; lv2++) {
    var fl = fillByLevel[lv2];
    var avg = fl.sum / fl.n;
    console.log('   ' + (lv2 < 10 ? ' ' : '') + lv2 + ' | ' + avg.toFixed(3) + ' · ' + fl.min.toFixed(3) + ' · ' + fl.max.toFixed(3) + ' | ≥ ' + V23_MIN_FILL[lv2].toFixed(2));
    ok(avg >= 0.81, 'v23 Lv.' + lv2 + ' 초점 채움률 3보드 평균 ' + avg.toFixed(3) + ' ≥ 0.81');
    ok(fl.min >= V23_MIN_FILL[lv2] - 1e-9, 'v23 Lv.' + lv2 + ' 초점 채움률 최악 ' + fl.min.toFixed(3) + ' ≥ ' + V23_MIN_FILL[lv2].toFixed(2));
  }

  /* 스크린샷 지적(8×8h Lv.4) — v22: 빈칸 채움률 평균 0.535 · 최악 0.444 · 48/48 이 구멍을 가로질러 ㄱ자로 감쌈
   *   → v23: 평균 ≥ 0.85 · 최악 ≥ 0.83 · 36/48 이 구멍을 피한 8×3/3×8 띠(채움률 0.833~0.909) */
  ok(perBoardLevel['8x8h|4'].fillSum / 48 >= 0.85, 'v23 8×8h Lv.4 빈칸 채움률 평균 ' + (perBoardLevel['8x8h|4'].fillSum / 48).toFixed(3) + ' ≥ 0.85 (v22 0.535)');
  ok(perBoardLevel['8x8h|4'].fillMin >= 0.83 - 1e-9, 'v23 8×8h Lv.4 빈칸 채움률 최악 ' + perBoardLevel['8x8h|4'].fillMin.toFixed(3) + ' ≥ 0.83 (v22 0.444)');
  ok(perBoardLevel['8x8h|4'].cross === 12, 'v23 8×8h Lv.4 구멍 가로지름 12/48 — 36개는 구멍을 피함 (v22 48/48)');
  ok(perBoardLevel['8x8h|4'].ratioMax <= 2.67 + 1e-9, 'v23 8×8h Lv.4 초점 종횡비 최대 ' + perBoardLevel['8x8h|4'].ratioMax.toFixed(2) + ' ≤ 2.67');

  /* 8×8h Lv.8 (고정 도형 4개) — 고정 도형이 구멍을 피해 직사각형에 가깝게 모임: v22 구멍 가로지름 48/48 → v23 0/48 */
  ok(perBoardLevel['8x8h|8'].fillSum / 48 >= 0.83, 'v23 8×8h Lv.8 고정 도형 채움률 평균 ' + (perBoardLevel['8x8h|8'].fillSum / 48).toFixed(3) + ' ≥ 0.83 (고정 도형 4개가 8×3/3×8 띠로 모임)');
  eq(perBoardLevel['8x8h|8'].cross, 0, 'v23 8×8h Lv.8 고정 도형은 구멍을 가로지르지 않음 0/48 (v22 48/48)');
  ok(perBoardLevel['8x8h|8'].ratioMax <= 2.67 + 1e-9, 'v23 8×8h Lv.8 고정 도형 종횡비 최대 ' + perBoardLevel['8x8h|8'].ratioMax.toFixed(2) + ' ≤ 2.67');

  /* 6×10 · 5×12 Lv.4·Lv.8 구체 수치 */
  ok(perBoardLevel['6x10|4'].fillMin >= 0.83 - 1e-9 && perBoardLevel['6x10|4'].ratioMax <= 1.5 + 1e-9, 'v23 6×10 Lv.4 빈칸: 48개 모두 채움률 ≥ 0.83 · 종횡비 ≤ 1.5 (6×4/4×6)');
  ok(perBoardLevel['5x12|4'].fillMin >= 0.80 - 1e-9, 'v23 5×12 Lv.4 빈칸 채움률 최악 ' + perBoardLevel['5x12|4'].fillMin.toFixed(3) + ' ≥ 0.80');
  ok(perBoardLevel['5x12|8'].fillSum / 48 >= 0.82, 'v23 5×12 Lv.8 고정 도형 채움률 평균 ' + (perBoardLevel['5x12|8'].fillSum / 48).toFixed(3) + ' ≥ 0.82 (4×6/5×5 블록)');
  ok(perBoardLevel['6x10|8'].fillSum / 48 >= 0.82, 'v23 6×10 Lv.8 고정 도형 채움률 평균 ' + (perBoardLevel['6x10|8'].fillSum / 48).toFixed(3) + ' ≥ 0.82');

  /* Lv.12(컬렉션 빈 판)는 그대로 — 고정 0개 · 빈칸 60칸 · 후보 1개 */
  V23_BOARDS.forEach(function (bd) {
    var B = E.getBoard(bd.id);
    var pz12 = B.generatePuzzle(12, 0, bd.bank);
    eq(pz12.locked.length, 0, 'v23 ' + bd.id + ' Lv.12 고정 조각 0개 그대로');
    eq(pz12.missing.length, 12, 'v23 ' + bd.id + ' Lv.12 빠진 조각 12개 그대로');
    eq(pz12.holes.length, 60, 'v23 ' + bd.id + ' Lv.12 빈칸 60칸 그대로');
  });

  /* 엔진 holeMetrics 확장 필드 = 테스트 독립 계산 (8×8h 구멍 가로지르는 경우 포함) */
  (function () {
    var B8 = E.getBoard('8x8h');
    var pz = B8.generatePuzzle(4, 1, SOL8);
    var m = B8.holeMetrics(pz.holes), s = regionMetricsV23(B8, pz.holes);
    ok(m.w === s.w && m.h === s.h && m.blockedIn === s.blk && m.effectiveArea === s.eff && Math.abs(m.fill - s.fill) < 1e-12 && m.excess === s.excess && m.crossesHole === (s.blk > 0), 'v23 8×8h holeMetrics = 독립 계산 (blockedIn · effectiveArea · fill · excess)');
  })();
})();

/* ─────────────────────────────────────────── 5c. 별 (v3) */
group('5c. 별 — 누적 클리어 횟수 5/10/20 → ★/★★/★★★ (최대 3개)');
(function () {
  jeq(E.STAR_THRESHOLDS, [5, 10, 20], '별 기준 [5, 10, 20]');
  var cases = [[0, 0], [1, 0], [4, 0], [5, 1], [6, 1], [9, 1], [10, 2], [11, 2], [19, 2], [20, 3], [21, 3], [50, 3], [999, 3]];
  cases.forEach(function (c) { eq(E.starsForClears(c[0]), c[1], 'starsForClears(' + c[0] + ') = ' + c[1]); });
  eq(E.starsForClears(0), 0, '0회 → 별 0개');
  eq(E.starsForClears(4), 0, '4회 → 별 0개');
  eq(E.starsForClears(5), 1, '5회 → 별 1개');
  eq(E.starsForClears(9), 1, '9회 → 별 1개');
  eq(E.starsForClears(10), 2, '10회 → 별 2개');
  eq(E.starsForClears(19), 2, '19회 → 별 2개');
  eq(E.starsForClears(20), 3, '20회 → 별 3개');
  eq(E.starsForClears(50), 3, '50회 → 별 3개(최대)');
  eq(E.starsForClears(-5), 0, '음수 → 별 0개');
  eq(E.starsForClears('7'), 1, '문자열 숫자 7 → 별 1개');
  eq(E.starsForClears(Infinity), 0, 'Infinity → 0 (비숫자 방어)');
  /* 별 구간은 단조 증가하고 3을 넘지 않는다 */
  var mono = true;
  for (var n = 0; n <= 60; n++) {
    var s = E.starsForClears(n), prev = E.starsForClears(n - 1);
    if (s < prev || s > 3 || (s - prev > 1)) mono = false;
  }
  ok(mono, '0~60회 별 개수 단조 증가 · 최대 3개');
  eq(E.nextStarThreshold(0), 5, '0회 다음 별 5');
  eq(E.nextStarThreshold(4), 5, '4회 다음 별 5');
  eq(E.nextStarThreshold(5), 10, '5회 다음 별 10');
  eq(E.nextStarThreshold(9), 10, '9회 다음 별 10');
  eq(E.nextStarThreshold(10), 20, '10회 다음 별 20');
  eq(E.nextStarThreshold(19), 20, '19회 다음 별 20');
  eq(E.nextStarThreshold(20), null, '20회 최대 별(null)');
  eq(E.nextStarThreshold(50), null, '50회 최대 별(null)');
})();

/* ─────────────────────────────────────────── 5c-2. 별 v5 */
group('5c-2. 별 v5 — 레벨별 누적 기준 (Lv.1 튜토리얼 1회 ★★★ · 2~3 3회 · 4~6 5회 · 7~9 10회 · 10~11 20회 · Lv.12 해답 1/10/50개)');
(function () {
  var EXP = { 1: [1, 1, 1], 2: [1, 2, 3], 3: [1, 2, 3], 4: [1, 3, 5], 5: [1, 3, 5], 6: [1, 3, 5], 7: [1, 5, 10], 8: [1, 5, 10], 9: [1, 5, 10], 10: [1, 10, 20], 11: [1, 10, 20], 12: [1, 10, 50] };
  for (var lv = 1; lv <= 12; lv++) {
    jeq(E.starThresholdsForLevel(lv), EXP[lv], 'Lv.' + lv + ' 별 기준 ' + EXP[lv].join('/'));
    eq(E.threeStarThreshold(lv), EXP[lv][2], 'Lv.' + lv + ' ★★★ 기준 ' + EXP[lv][2] + '회/개');
  }
  jeq(E.starThresholdsForLevel(0), [1, 1, 1], '범위 밖 레벨 0 → Lv.1 기준');
  jeq(E.starThresholdsForLevel(99), [1, 10, 50], '범위 밖 레벨 99 → Lv.12 기준');
  jeq(E.LV12_STAR_THRESHOLDS, [1, 10, 50], 'Lv.12 별 기준 [1, 10, 50]');
  eq(E.LV12_TOTAL, 2339, 'Lv.12 전체 고유 해답 2,339');

  /* Lv.1 튜토리얼 — 1회 클리어 → 별 3개 즉시 */
  eq(E.starsForLevel(1, 0), 0, 'Lv.1 0회 → 별 0');
  eq(E.starsForLevel(1, 1), 3, 'Lv.1 1회 → 별 3 (튜토리얼 즉시 ★★★)');
  eq(E.starsForLevel(1, 2), 3, 'Lv.1 2회 → 별 3');
  eq(E.starsForLevel(1, 99), 3, 'Lv.1 99회 → 별 3');

  /* Lv.2~3: 1회 ★ · 2회 ★★ · 3회 ★★★ */
  [2, 3].forEach(function (l) {
    [[0, 0], [1, 1], [2, 2], [3, 3], [4, 3], [10, 3]].forEach(function (c) { eq(E.starsForLevel(l, c[0]), c[1], 'Lv.' + l + ' ' + c[0] + '회 → 별 ' + c[1]); });
  });
  /* Lv.4~6: 1회 ★ · 3회 ★★ · 5회 ★★★ */
  [4, 5, 6].forEach(function (l) {
    [[0, 0], [1, 1], [2, 1], [3, 2], [4, 2], [5, 3], [9, 3]].forEach(function (c) { eq(E.starsForLevel(l, c[0]), c[1], 'Lv.' + l + ' ' + c[0] + '회 → 별 ' + c[1]); });
  });
  /* Lv.7~9: 1회 ★ · 5회 ★★ · 10회 ★★★ */
  [7, 8, 9].forEach(function (l) {
    [[0, 0], [1, 1], [2, 1], [4, 1], [5, 2], [9, 2], [10, 3], [30, 3]].forEach(function (c) { eq(E.starsForLevel(l, c[0]), c[1], 'Lv.' + l + ' ' + c[0] + '회 → 별 ' + c[1]); });
  });
  /* Lv.10~11: 1회 ★ · 10회 ★★ · 20회 ★★★ */
  [10, 11].forEach(function (l) {
    [[0, 0], [1, 1], [9, 1], [10, 2], [19, 2], [20, 3], [40, 3]].forEach(function (c) { eq(E.starsForLevel(l, c[0]), c[1], 'Lv.' + l + ' ' + c[0] + '회 → 별 ' + c[1]); });
  });
  /* Lv.12 수집 챌린지: 고유 해답 1개 ★ · 10개 ★★ · 50개 ★★★ */
  [[0, 0], [1, 1], [9, 1], [10, 2], [49, 2], [50, 3], [100, 3], [2339, 3]].forEach(function (c) { eq(E.starsForLevel(12, c[0]), c[1], 'Lv.12 해답 ' + c[0] + '개 → 별 ' + c[1]); });

  /* 단조 증가 · 최대 3개 (Lv.1 은 0→3 한 번에 오르는 튜토리얼 예외) */
  var mono = true;
  for (var l2 = 1; l2 <= 12; l2++) {
    for (var n = 0; n <= 60; n++) {
      var s = E.starsForLevel(l2, n), prev = E.starsForLevel(l2, n - 1);
      if (s < prev || s > 3) mono = false;
      if (l2 !== 1 && s - prev > 1) mono = false;
    }
  }
  ok(mono, '모든 레벨 별 개수 단조 증가 · 최대 3개 (Lv.1 만 1회에 0→3)');

  /* 숫자 방어 */
  eq(E.starsForLevel(4, -5), 0, '음수 → 별 0');
  eq(E.starsForLevel(4, '5'), 3, '문자열 숫자 5 → 별 3');
  eq(E.starsForLevel(4, Infinity), 0, 'Infinity → 0 (비숫자 방어)');

  /* 다음 별 기준 */
  eq(E.nextStarThresholdForLevel(1, 0), 1, 'Lv.1 0회 다음 별 1');
  eq(E.nextStarThresholdForLevel(1, 1), null, 'Lv.1 1회 → 최대 별(null)');
  eq(E.nextStarThresholdForLevel(2, 0), 1, 'Lv.2 0회 → 1');
  eq(E.nextStarThresholdForLevel(2, 1), 2, 'Lv.2 1회 → 2');
  eq(E.nextStarThresholdForLevel(2, 2), 3, 'Lv.2 2회 → 3');
  eq(E.nextStarThresholdForLevel(2, 3), null, 'Lv.2 3회 → null');
  eq(E.nextStarThresholdForLevel(4, 0), 1, 'Lv.4 0회 → 1');
  eq(E.nextStarThresholdForLevel(4, 1), 3, 'Lv.4 1회 → 3');
  eq(E.nextStarThresholdForLevel(4, 2), 3, 'Lv.4 2회 → 3');
  eq(E.nextStarThresholdForLevel(4, 3), 5, 'Lv.4 3회 → 5');
  eq(E.nextStarThresholdForLevel(4, 5), null, 'Lv.4 5회 → null');
  eq(E.nextStarThresholdForLevel(7, 0), 1, 'Lv.7 0회 → 1');
  eq(E.nextStarThresholdForLevel(7, 1), 5, 'Lv.7 1회 → 5');
  eq(E.nextStarThresholdForLevel(7, 5), 10, 'Lv.7 5회 → 10');
  eq(E.nextStarThresholdForLevel(7, 10), null, 'Lv.7 10회 → null');
  eq(E.nextStarThresholdForLevel(10, 0), 1, 'Lv.10 0회 → 1');
  eq(E.nextStarThresholdForLevel(10, 1), 10, 'Lv.10 1회 → 10');
  eq(E.nextStarThresholdForLevel(10, 9), 10, 'Lv.10 9회 → 10');
  eq(E.nextStarThresholdForLevel(10, 10), 20, 'Lv.10 10회 → 20');
  eq(E.nextStarThresholdForLevel(10, 20), null, 'Lv.10 20회 → null');
  eq(E.nextStarThresholdForLevel(12, 0), 1, 'Lv.12 0개 → 1');
  eq(E.nextStarThresholdForLevel(12, 1), 10, 'Lv.12 1개 → 10');
  eq(E.nextStarThresholdForLevel(12, 10), 50, 'Lv.12 10개 → 50');
  eq(E.nextStarThresholdForLevel(12, 50), null, 'Lv.12 50개 → null');
})();

/* ─────────────────────────────────────────── 5d. 자유 배치 · 겹침 · 클리어 (v3) */
group('5d. 자유 배치 v3 — clampToBoard · placeFree · getOverlapCells · isValidBoardState');
function findPlaceCovering(piece, targetCells) {
  var n = E.orientationCount(piece);
  for (var o = 0; o < n; o++) {
    var or = E.orientation(piece, o);
    for (var y = 0; y <= 10 - or.h; y++) for (var x = 0; x <= 6 - or.w; x++) {
      var cells = E.cellsToBoard(piece, o, x, y);
      for (var i = 0; i < cells.length; i++) if (targetCells.indexOf(cells[i]) >= 0) return { o: o, x: x, y: y, cells: cells };
    }
  }
  return null;
}
(function () {
  /* clampToBoard — 조각이 6×10 안에 온전히 들어오도록 당긴다 */
  var cl = E.clampToBoard('I', 0, 4, 0);
  ok(cl && cl.x === 1 && cl.y === 0 && cl.clamped === true, '가로 I x=4 → x=1 로 당김(5+1 > 6)');
  cl = E.clampToBoard('I', 0, -3, 99);
  ok(cl && cl.x === 0 && cl.y === 9 && cl.clamped === true, '가로 I (-3, 99) → (0, 9)');
  cl = E.clampToBoard('I', 0, 1, 3);
  ok(cl && cl.x === 1 && cl.y === 3 && cl.clamped === false, '안쪽 좌표는 그대로(clamped false)');
  cl = E.clampToBoard('I', 1, 0, -2);
  ok(cl && cl.x === 0 && cl.y === 0, '세로 I y=-2 → 0');
  eq(E.clampToBoard('I', 99, 0, 0), null, '없는 방향 → clampToBoard null');
  eq(E.clampToBoard('Q', 0, 0, 0), null, '없는 조각 → clampToBoard null');
  /* clamp 결과는 항상 cellsToBoard 가 보드 안 */
  var allClampOk = true;
  E.PIECES.forEach(function (p) {
    for (var o = 0; o < E.orientationCount(p); o++) {
      [[-9, -9], [9, 9], [-4, 3], [5, -2], [0, 0]].forEach(function (xy) {
        var c = E.clampToBoard(p, o, xy[0], xy[1]);
        if (!c || !E.cellsToBoard(p, o, c.x, c.y)) allClampOk = false;
      });
    }
  });
  ok(allClampOk, '모든 조각·방향 극단 좌표 clamp → 보드 안');

  var pz = E.generatePuzzle(5, 0, SOL);
  var p = pz.missing[0];
  var lockedCell = pz.locked[0].cells[0];
  var cov = findPlaceCovering(p, [lockedCell]);
  ok(cov !== null, 'Lv.5 ' + p + ': 고정 칸을 덮는 배치 존재');

  /* 엄격한 canPlace/place 는 그대로: 고정 칸과 겹치면 불가 */
  ok(!E.canPlace(pz, {}, p, cov.o, cov.x, cov.y), '고정 칸과 겹치면 canPlace 는 여전히 false');
  eq(E.place(pz, {}, p, cov.o, cov.x, cov.y), null, '고정 칸과 겹치는 place 는 여전히 null');

  /* placeFree: 겹쳐도 그대로 내려놓는다 */
  var free = E.placeFree(pz, {}, p, cov.o, cov.x, cov.y);
  ok(free !== null, 'placeFree: 고정 칸 위에 그대로 배치 성공');
  if (free) {
    ok(free[p].o === cov.o && free[p].x === cov.x && free[p].y === cov.y, 'placeFree: 좌표 그대로 저장');
    var ovLocked = E.getOverlapCells(pz, free);
    ok(ovLocked.indexOf(lockedCell) >= 0, 'getOverlapCells: 고정↔사용자 겹침 칸 검출');
    ok(ovLocked.length >= 1 && ovLocked.length <= 5, 'getOverlapCells: 겹침 칸 수 1~5');
    var sorted = ovLocked.every(function (v, i, a) { return i === 0 || a[i - 1] < v; });
    ok(sorted, 'getOverlapCells: 오름차순 · 중복 없음');
    ok(!E.isValidBoardState(pz, free), '겹친 배치는 isValidBoardState false');
    ok(!E.isComplete(pz, free), '겹친 배치는 isComplete false');
    jeq(E.getPieceOverlapCells(pz, {}, p, cov.o, cov.x, cov.y), cov.cells.filter(function (c) { return pz.locked.some(function (l) { return l.cells.indexOf(c) >= 0; }); }), 'getPieceOverlapCells = 고정 칸과 겹치는 칸');
  }
  jeq({}, {}, '원본 placements 불변(빈 객체)');
  ok(E.placedCount(free) === 1, 'placeFree 후 placedCount 1');

  /* placeFree: 보드 밖 좌표는 clamp, 원본 placements 는 바뀌지 않는다 */
  var before = { Z: { o: 0, x: 2, y: 2 } };
  var beforeStr = JSON.stringify(before);
  var freeClamp = E.placeFree(pz, before, p, 0, -5, -5);
  ok(freeClamp && E.cellsToBoard(p, 0, freeClamp[p].x, freeClamp[p].y), 'placeFree: 보드 밖 좌표 → clamp 후 배치');
  ok(freeClamp && freeClamp[p].x === 0 && freeClamp[p].y === 0, 'placeFree: 음수 좌표는 0 으로');
  eq(JSON.stringify(before), beforeStr, 'placeFree 는 원본 placements 를 바꾸지 않음');
  ok(!!freeClamp.Z && freeClamp.Z.x === 2 && freeClamp.Z.y === 2, 'placeFree: 기존 배치 복사 유지');

  /* placeFree: 고정 조각·빠지지 않은 조각·없는 방향은 거부 */
  eq(E.placeFree(pz, {}, pz.locked[0].piece, 0, 0, 0), null, '고정 조각은 placeFree 거부');
  var lockedNames = pz.locked.map(function (l) { return l.piece; });
  var notMissing = E.PIECES.filter(function (x) { return pz.missing.indexOf(x) < 0; })[0];
  eq(E.placeFree(pz, {}, notMissing, 0, 0, 0), null, '빠지지 않은 조각은 placeFree 거부');
  eq(E.placeFree(pz, {}, p, 99, 0, 0), null, '없는 방향 placeFree null');
  ok(lockedNames.length === 7, 'Lv.5 고정 조각 7개');

  /* 사용자 조각끼리 겹침 */
  var q = pz.missing[1];
  var pl1 = E.placeFree(pz, {}, p, 0, 0, 0);
  var pCells = E.cellsToBoard(p, pl1[p].o, pl1[p].x, pl1[p].y);
  var covQ = findPlaceCovering(q, pCells);
  ok(covQ !== null, 'Lv.5 ' + q + ': ' + p + ' 칸을 덮는 배치 존재');
  var pl2 = E.placeFree(pz, pl1, q, covQ.o, covQ.x, covQ.y);
  var ovUser = E.getOverlapCells(pz, pl2);
  ok(covQ.cells.some(function (c) { return ovUser.indexOf(c) >= 0; }), 'getOverlapCells: 사용자↔사용자 겹침 칸 검출');
  ok(!E.isComplete(pz, pl2), '사용자 조각끼리 겹치면 isComplete false (Lv.5 조각 2개만 배치라도 false)');
  var occBeforeQ = E.occupancy(pz, pl1, q);
  jeq(E.getPieceOverlapCells(pz, pl1, q, covQ.o, covQ.x, covQ.y).sort(function (a, b) { return a - b; }), covQ.cells.filter(function (c) { return occBeforeQ[c]; }).sort(function (a, b) { return a - b; }), 'getPieceOverlapCells = 다른 조각(고정+사용자)과 겹치는 칸');
  /* 자기 자신은 겹침에서 제외 */
  var occNoP = E.occupancy(pz, pl1, p);
  jeq(E.getPieceOverlapCells(pz, pl1, p, pl1[p].o, pl1[p].x, pl1[p].y).sort(function (a, b) { return a - b; }), pCells.filter(function (c) { return occNoP[c]; }).sort(function (a, b) { return a - b; }), 'getPieceOverlapCells: 자기 자신의 기존 배치는 세지 않음');
  ok(E.getPieceOverlapCells(pz, pl1, p, pl1[p].o, pl1[p].x, pl1[p].y).every(function (c) { return pCells.indexOf(c) >= 0; }), 'getPieceOverlapCells: 결과는 그 조각 칸 안');

  /* Lv.1~12: 자유 배치로 해답을 놓으면 클리어, 한 조각을 다른 자리(겹침)로 옮기면 클리어 불가 */
  for (var lv = 1; lv <= 12; lv++) {
    var z = E.generatePuzzle(lv, 0, SOL);
    var pls = {};
    var okSol = true;
    z.missing.forEach(function (m) {
      var sp = E.solutionPlacementOf(z, m);
      pls = E.placeFree(z, pls, m, sp.o, sp.x, sp.y);
      if (!pls) okSol = false;
    });
    ok(okSol, 'Lv.' + lv + ' placeFree 로 해답 배치 성공');
    ok(E.isValidBoardState(z, pls), 'Lv.' + lv + ' 해답 자유 배치 → isValidBoardState true');
    ok(E.isComplete(z, pls), 'Lv.' + lv + ' 해답 자유 배치 → isComplete true');
    jeq(E.getOverlapCells(z, pls), [], 'Lv.' + lv + ' 해답 배치 겹침 0칸');
    eq(E.getOverlapCells(z, pls).length, 0, 'Lv.' + lv + ' getOverlapCells 길이 0');
    /* 한 조각 빼면 미완성 */
    var minus = E.remove(pls, z.missing[0]);
    ok(!E.isValidBoardState(z, minus), 'Lv.' + lv + ' 한 조각 빼면 isValidBoardState false');
    ok(!E.isComplete(z, minus), 'Lv.' + lv + ' 한 조각 빼면 isComplete false');
    /* Lv.12(빈 보드)에서 I 조각을 다른 자리로 옮기면 반드시 겹침 → 클리어 불가 */
    if (lv === 12) {
      var moved = E.placeFree(z, pls, 'I', 0, 0, 0);
      var movedStr = JSON.stringify(moved.I), solStr = JSON.stringify(pls.I);
      if (movedStr !== solStr) {
        ok(E.getOverlapCells(z, moved).length > 0, 'Lv.12 I 를 다른 자리로 옮기면 겹침 칸 발생');
        ok(!E.isValidBoardState(z, moved), 'Lv.12 겹친 배치(12조각 모두 있음) → isValidBoardState false');
        ok(!E.isComplete(z, moved), 'Lv.12 겹친 배치 → isComplete false');
      }
    }
    /* 겹침 1칸이라도 있으면 클리어 불가(Lv.2 이상: 한 조각을 다른 빠진 조각 해답 칸 위로) */
    if (lv >= 2) {
      var a = z.missing[0], b = z.missing[1];
      var bCells = E.solutionCellsOf(z, b);
      var cA = findPlaceCovering(a, bCells);
      var overlapPls = E.placeFree(z, pls, a, cA.o, cA.x, cA.y);
      var ovc = E.getOverlapCells(z, overlapPls);
      ok(ovc.length > 0, 'Lv.' + lv + ' ' + a + ' 를 ' + b + ' 자리로 → 겹침 칸 > 0');
      ok(!E.isValidBoardState(z, overlapPls), 'Lv.' + lv + ' 겹침 남은 12-조각 상태 → isValidBoardState false');
      ok(!E.isComplete(z, overlapPls), 'Lv.' + lv + ' 겹침 남은 상태 → isComplete false');
    }
  }

  /* 보드 밖 좌표가 들어 있는 배치는 isValidBoardState false */
  (function () {
    var z = E.generatePuzzle(1, 0, SOL);
    var sp = E.solutionPlacementOf(z, z.missing[0]);
    var good = E.placeFree(z, {}, z.missing[0], sp.o, sp.x, sp.y);
    ok(E.isValidBoardState(z, good), 'Lv.1 해답 배치 유효');
    var bad = E.clonePlacements(good);
    bad[z.missing[0]].x = -1;
    ok(!E.isValidBoardState(z, bad), 'Lv.1 보드 밖 좌표 배치 → isValidBoardState false');
    ok(!E.isComplete(z, bad), 'Lv.1 보드 밖 좌표 배치 → isComplete false');
  })();

  /* coverageCounts */
  (function () {
    var z = E.generatePuzzle(12, 0, SOL);
    var cnt0 = E.coverageCounts(z, {});
    ok(cnt0.length === 60 && cnt0.every(function (v) { return v === 0; }), 'Lv.12 빈 보드 coverageCounts 전부 0');
    var pls = {};
    z.missing.forEach(function (m) { var sp = E.solutionPlacementOf(z, m); pls = E.placeFree(z, pls, m, sp.o, sp.x, sp.y); });
    var cnt = E.coverageCounts(z, pls);
    ok(cnt.every(function (v) { return v === 1; }), 'Lv.12 완성 coverageCounts 전부 1');
  })();
})();

/* ─────────────────────────────────────────── 5e. 겹침 방지 (v4) */
group('5e. 겹침 방지 v4 — clamp+canPlace/place 로 겹침 0칸만 배치 · 빈칸 자유 배치 유지 · 회전 겹침 판정');
(function () {
  var mismatchFound = 0, mismatchStrictPlaced = 0, rejectFound = 0, rotateBlocked = 0, rotateFit = 0;
  var firstMismatch = null;

  for (var lv4 = 1; lv4 <= 12; lv4++) {
    for (var pid4 = 0; pid4 < 4; pid4++) {
      var z = E.generatePuzzle(lv4, pid4, SOL);

      /* ① 해답 순서대로 clamp+canPlace+place → 매 단계 겹침 0칸 */
      var pls = {};
      var allOk = true;
      z.missing.forEach(function (m) {
        var sp = E.solutionPlacementOf(z, m);
        var c = E.clampToBoard(m, sp.o, sp.x, sp.y);
        if (!c || !E.canPlace(z, pls, m, sp.o, c.x, c.y)) { allOk = false; return; }
        var nx = E.place(z, pls, m, sp.o, c.x, c.y);
        if (!nx) { allOk = false; return; }
        pls = nx;
        if (E.getOverlapCells(z, pls).length !== 0) allOk = false;
      });
      ok(allOk, 'v4 L' + lv4 + 'P' + pid4 + ' clamp+canPlace+place 해답 배치 · 단계별 겹침 0칸');
      ok(E.isComplete(z, pls), 'v4 L' + lv4 + 'P' + pid4 + ' 겹침 없는 해답 배치 → 클리어');

      /* ② 다른 조각·고정 조각과 겹치는 자리는 clamp 후에도 canPlace false · place null · 겹침 미리보기 > 0 */
      var first = z.missing[0];
      var blockCells = [];
      z.locked.forEach(function (l) { blockCells = blockCells.concat(l.cells); });
      for (var bi = 1; bi < z.missing.length; bi++) blockCells = blockCells.concat(E.solutionCellsOf(z, z.missing[bi]));
      var blocked = null;
      for (var o = 0; o < E.orientationCount(first) && !blocked; o++) {
        var or = E.orientation(first, o);
        for (var y = 0; y <= 10 - or.h && !blocked; y++) for (var x = 0; x <= 6 - or.w && !blocked; x++) {
          var bcells = E.cellsToBoard(first, o, x, y);
          if (bcells.some(function (cc) { return blockCells.indexOf(cc) >= 0; })) blocked = { o: o, x: x, y: y };
        }
      }
      ok(blocked !== null, 'v4 L' + lv4 + 'P' + pid4 + ' ' + first + ' 겹침 배치 후보 존재');
      if (blocked) {
        rejectFound++;
        var cl = E.clampToBoard(first, blocked.o, blocked.x, blocked.y);
        ok(!E.canPlace(z, pls, first, blocked.o, cl.x, cl.y), 'v4 L' + lv4 + 'P' + pid4 + ' 고정/다른 조각과 겹치면 canPlace false');
        eq(E.place(z, pls, first, blocked.o, cl.x, cl.y), null, 'v4 L' + lv4 + 'P' + pid4 + ' 겹치는 place null');
        ok(E.getPieceOverlapCells(z, pls, first, blocked.o, cl.x, cl.y).length > 0, 'v4 L' + lv4 + 'P' + pid4 + ' 겹침 칸 미리보기 > 0');
        ok(E.placeFree(z, pls, first, blocked.o, blocked.x, blocked.y) !== null, 'v4 L' + lv4 + 'P' + pid4 + ' placeFree 호환 API 유지');
      }

      /* ③ 회전·뒤집기: 해답 배치 후 조각 하나를 회전했을 때 clamp 후 겹치면 canPlace false(적용 거부)
       *    — 거부돼도 원래 방향 배치는 유효하다 */
      var lastP = z.missing[z.missing.length - 1];
      var spLast = E.solutionPlacementOf(z, lastP);
      var rotO = E.rotateOrientation(lastP, spLast.o);
      if (rotO !== spLast.o) {
        var cr = E.clampToBoard(lastP, rotO, spLast.x, spLast.y);
        var rotFits = E.canPlace(z, pls, lastP, rotO, cr.x, cr.y);
        if (rotFits) rotateFit++; else rotateBlocked++;
        ok(E.canPlace(z, pls, lastP, spLast.o, spLast.x, spLast.y), 'v4 L' + lv4 + 'P' + pid4 + ' 회전 거부 시 원래 방향 배치 유효');
        if (!rotFits) {
          ok(E.getPieceOverlapCells(z, pls, lastP, rotO, cr.x, cr.y).length > 0, 'v4 L' + lv4 + 'P' + pid4 + ' 회전 겹침 칸 > 0');
        }
      }

      /* ④ 빈칸이 안 맞는(해답 자리가 아닌) 겹침 0칸 배치 — v4 에서도 자유롭게 놓을 수 있다 */
      for (var mi4 = 0; mi4 < z.missing.length; mi4++) {
        var mp = z.missing[mi4];
        var spm = E.solutionPlacementOf(z, mp);
        for (var mo = 0; mo < E.orientationCount(mp); mo++) {
          var mor = E.orientation(mp, mo);
          for (var my = 0; my <= 10 - mor.h; my++) for (var mx = 0; mx <= 6 - mor.w; mx++) {
            if (mo === spm.o && mx === spm.x && my === spm.y) continue;
            if (!E.canPlace(z, {}, mp, mo, mx, my)) continue;
            mismatchFound++;
            var mnext = E.place(z, {}, mp, mo, mx, my);
            if (mnext && E.getOverlapCells(z, mnext).length === 0) mismatchStrictPlaced++;
            if (!firstMismatch) firstMismatch = { lv: lv4, pid: pid4, piece: mp, o: mo, x: mx, y: my, cells: E.cellsToBoard(mp, mo, mx, my) };
            /* 그 자리와 겹치는 다른 조각 배치는 여전히 불가 */
            if (z.missing.length >= 2) {
              var other = z.missing[mi4 === 0 ? 1 : 0];
              var overlapTarget = null;
              for (var oo = 0; oo < E.orientationCount(other) && !overlapTarget; oo++) {
                var oor = E.orientation(other, oo);
                for (var oy = 0; oy <= 10 - oor.h && !overlapTarget; oy++) for (var ox = 0; ox <= 6 - oor.w && !overlapTarget; ox++) {
                  var ocells = E.cellsToBoard(other, oo, ox, oy);
                  if (ocells.some(function (cc) { return mnext[mp] && E.cellsToBoard(mp, mo, mx, my).indexOf(cc) >= 0; })) overlapTarget = { o: oo, x: ox, y: oy };
                }
              }
              if (overlapTarget) {
                ok(!E.canPlace(z, mnext, other, overlapTarget.o, overlapTarget.x, overlapTarget.y), 'v4 L' + lv4 + 'P' + pid4 + ' ' + mp + ' 자유 배치 위에 겹치는 ' + other + ' 는 canPlace false');
              }
            }
          }
        }
      }
    }
  }

  eq(rejectFound, 12 * 4, 'v4 48개 퍼즐 전부 겹침 배치 후보 존재');
  ok(rotateBlocked > 0, 'v4 회전 시 겹침으로 거부되는 경우 존재 (' + rotateBlocked + '건, 가능 ' + rotateFit + '건)');
  ok(mismatchFound > 0 && mismatchStrictPlaced === mismatchFound, 'v4 빈칸이 안 맞는 겹침 0칸 자유 배치 유지 (' + mismatchStrictPlaced + '/' + mismatchFound + '건)');
  ok(firstMismatch !== null, 'v4 자유 배치 예시 존재');
  if (firstMismatch) console.log('   자유 배치 예시: Lv.' + firstMismatch.lv + ' P' + firstMismatch.pid + ' ' + firstMismatch.piece + ' @(' + firstMismatch.x + ',' + firstMismatch.y + ') 칸 ' + firstMismatch.cells.join(','));
})();

/* ─────────────────────────────────────────── 5f. 위에 얹기 (v5) */
group('5f. 위에 얹기 v5 — placeAny · floating↔placed 전이 · 클리어는 floating 0 + 60칸 정확 덮기');
(function () {
  function covering(piece, cell) {
    var n = E.orientationCount(piece);
    for (var o = 0; o < n; o++) {
      var or = E.orientation(piece, o);
      for (var y = 0; y <= 10 - or.h; y++) for (var x = 0; x <= 6 - or.w; x++) {
        if (E.cellsToBoard(piece, o, x, y).indexOf(cell) >= 0) return { o: o, x: x, y: y };
      }
    }
    return null;
  }

  /* ── Lv.1 튜토리얼: 고정 조각 위에 얹기 → floating, 클리어 아님 → 빈칸(해답)에 내려놓으면 placed + 클리어 ── */
  var z1 = E.generatePuzzle(1, 0, SOL);
  var p1 = z1.missing[0];
  var sp1 = E.solutionPlacementOf(z1, p1);
  var onLock = covering(p1, z1.locked[0].cells[0]);
  ok(onLock !== null, 'Lv.1 ' + p1 + ' 로 고정 칸을 덮는 배치 존재');
  var f1 = E.placeAny(z1, {}, p1, onLock.o, onLock.x, onLock.y);
  ok(f1 !== null && !!f1[p1], 'placeAny: 고정 조각 위에 놓아도 트레이로 안 돌아가고 보드 그 자리에 저장');
  ok(f1[p1].x >= 0 && f1[p1].x < 6 && f1[p1].y >= 0 && f1[p1].y < 10, 'placeAny: 보드 좌표 그대로 저장');
  ok(E.isFloating(z1, f1, p1), '고정 조각 위 → isFloating true (위 층 floating)');
  jeq(E.floatingPieces(z1, f1), [p1], 'floatingPieces = [' + p1 + ']');
  ok(E.getOverlapCells(z1, f1).length > 0, '겹침 칸 존재(고정↔사용자)');
  ok(!E.isComplete(z1, f1), '얹힌 상태 → 클리어 아님');
  ok(!E.isValidBoardState(z1, f1), '얹힌 상태 → isValidBoardState false');

  /* 같은 자리에서 빈칸(해답 자리)으로 옮기면 바닥(placed)으로 내려앉고 클리어 */
  var settled = E.placeAny(z1, f1, p1, sp1.o, sp1.x, sp1.y);
  ok(settled !== null, '얹힌 조각을 빈칸(해답 자리)으로 옮김');
  ok(!E.isFloating(z1, settled, p1), '빈칸으로 옮기면 isFloating false (바닥 placed 로 내려앉음)');
  jeq(E.floatingPieces(z1, settled), [], 'floatingPieces [] — 바닥으로 내려앉음');
  ok(E.isComplete(z1, settled), 'Lv.1 1조각 해답 배치 → 클리어');
  eq(E.starsForLevel(1, 1), 3, 'Lv.1 1회 클리어 → 별 3개 즉시');

  /* ── Lv.12 12조각: 해답 배치 → floating 0. 한 조각을 다른 조각 위로 → floating>0 이면 12조각 다 놓여도 클리어 아님 ── */
  var z12 = E.generatePuzzle(12, 1, SOL);
  var full = {};
  z12.missing.forEach(function (m) { var sp = E.solutionPlacementOf(z12, m); full = E.placeAny(z12, full, m, sp.o, sp.x, sp.y); });
  ok(E.placedCount(full) === 12, 'Lv.12 12조각 모두 placeAny 배치');
  jeq(E.floatingPieces(z12, full), [], '해답 배치 → floating 0');
  ok(E.isComplete(z12, full), '해답 배치 → 클리어');

  var mover = z12.missing[0], targetP = z12.missing[1];
  var tCells = E.solutionCellsOf(z12, targetP);
  var coverM = findPlaceCovering(mover, tCells);
  ok(coverM !== null, 'Lv.12 ' + mover + ' 로 ' + targetP + ' 해답 칸을 덮는 배치 존재');
  var stacked = E.placeAny(z12, full, mover, coverM.o, coverM.x, coverM.y);
  ok(stacked !== null && E.placedCount(stacked) === 12, '12조각 모두 보드 위(얹힘 포함)');
  ok(E.floatingPieces(z12, stacked).indexOf(mover) >= 0, '다른 조각 위로 옮긴 ' + mover + ' → floating');
  ok(E.floatingPieces(z12, stacked).length > 0, 'floating 조각 1개 이상');
  ok(!E.isComplete(z12, stacked), 'floating 이 있으면 12조각 다 놓여도 클리어 아님');
  ok(!E.isValidBoardState(z12, stacked), '겹침이 남으면 isValidBoardState false');
  var spM = E.solutionPlacementOf(z12, mover);
  var back = E.placeAny(z12, stacked, mover, spM.o, spM.x, spM.y);
  jeq(E.floatingPieces(z12, back), [], '제자리(빈칸)로 옮기면 floating 0');
  ok(E.isComplete(z12, back), '바닥으로 내려앉으면 클리어');

  /* ── 밑(바닥) 조각은 그대로, 위에 얹힌 조각만 floating ── */
  var z = E.generatePuzzle(5, 0, SOL);
  var B = z.missing[1], A = z.missing[0];
  var spB = E.solutionPlacementOf(z, B);
  var base = E.placeAny(z, {}, B, spB.o, spB.x, spB.y);
  ok(!E.isFloating(z, base, B), '빈칸에 놓은 B → placed');
  var coverA = findPlaceCovering(A, E.solutionCellsOf(z, B));
  ok(coverA !== null, 'A 로 B 해답 칸을 덮는 배치 존재');
  var two = E.placeAny(z, base, A, coverA.o, coverA.x, coverA.y);
  ok(E.isFloating(z, two, A), 'B 위에 얹은 A → floating');
  ok(!E.isFloating(z, two, B), '밑의 B 는 그대로 placed');
  jeq(E.floatingPieces(z, two), [A], 'floatingPieces = [' + A + '] (밑 B 는 제외)');
  /* 밑 B 를 빼면 A 는 고정 조각과 겹치는지만 남는다 → removeSettled 가 겹침 없으면 자동으로 바닥 */
  var onlyA = E.removeSettled(z, two, B);
  eq(E.isFloating(z, onlyA, A), E.getPieceOverlapCells(z, {}, A, coverA.o, coverA.x, coverA.y).length > 0, '밑 B 를 빼면(removeSettled) A 의 층은 남은 겹침만으로 자동 결정(겹침 없으면 placed)');
  jeq(E.floatingPieces(z, onlyA), E.getPieceOverlapCells(z, {}, A, coverA.o, coverA.x, coverA.y).length > 0 ? [A] : [], '밑 B 제거 후 floatingPieces');
  /* floating 플래그는 복사본(clonePlacements)에 보존된다 */
  ok(E.clonePlacements(two)[A].floating === true, 'clonePlacements: floating 플래그 보존');
  ok(E.clonePlacements(two)[B].floating === false, 'clonePlacements: 바닥 조각 floating=false 보존');
  ok(two[B].x === spB.x && two[B].y === spB.y && two[B].floating === false, '바닥 B 는 A 를 그 위에 얹어도 그대로 placed');

  /* ── floating 조각이 겹침이 없어지는 자리로 가면 자동으로 placed (회전·뒤집기 포함) ── */
  var Bsol = E.solutionPlacementOf(z, B);
  var lockCell = z.locked[0].cells[0];
  var onLockB = covering(B, lockCell);
  var fb = E.placeAny(z, {}, B, onLockB.o, onLockB.x, onLockB.y);
  ok(E.isFloating(z, fb, B), 'B 를 고정 조각 위에 얹음 → floating');
  /* 회전 결과 예상 층 = clamp 후 겹침 여부 — 겹치면 floating 유지, 없으면 placed 로 내려앉음 */
  var rotB = E.rotateOrientation(B, onLockB.o);
  if (rotB !== onLockB.o) {
    var crB = E.clampToBoard(B, rotB, onLockB.x, onLockB.y);
    var rb = E.placeAny(z, fb, B, rotB, onLockB.x, onLockB.y);
    var expFloat = E.getPieceOverlapCells(z, {}, B, rotB, crB.x, crB.y).length > 0;
    eq(E.isFloating(z, rb, B), expFloat, '얹힌 조각을 회전 → clamp 후 겹치면 floating · 겹침 없으면 자동 placed');
    if (!expFloat) jeq(E.floatingPieces(z, rb), [], '회전으로 겹침이 없어지면 floating 0 으로 내려앉음');
  }
  var flipB = E.flipOrientation(B, onLockB.o);
  if (flipB !== onLockB.o) {
    var cfB = E.clampToBoard(B, flipB, onLockB.x, onLockB.y);
    var flb = E.placeAny(z, fb, B, flipB, onLockB.x, onLockB.y);
    var expFloat2 = E.getPieceOverlapCells(z, {}, B, flipB, cfB.x, cfB.y).length > 0;
    eq(E.isFloating(z, flb, B), expFloat2, '얹힌 조각을 뒤집기 → clamp 후 겹치면 floating · 겹침 없으면 자동 placed');
  }
  /* 해답 자리로 옮기면(빈칸) floating → placed 전이 */
  var bSettled = E.placeAny(z, fb, B, Bsol.o, Bsol.x, Bsol.y);
  ok(!E.isFloating(z, bSettled, B), '얹힌 B 를 빈칸(해답 자리)으로 옮기면 placed 로 전이');
  jeq(E.floatingPieces(z, bSettled), [], 'floatingPieces []');

  /* ── placeAny 방어: 원본 불변 · clamp · 고정 조각/빠지지 않은 조각/없는 방향 거부 ── */
  var beforeObj = { Z: { o: 0, x: 2, y: 2 } };
  var beforeStr = JSON.stringify(beforeObj);
  var clamped = E.placeAny(z, beforeObj, A, 0, -5, 99);
  ok(clamped && clamped[A].x === 0 && clamped[A].y === 10 - E.orientation(A, 0).h, 'placeAny: 보드 밖 좌표 → clamp (x=0, y=max)');
  eq(JSON.stringify(beforeObj), beforeStr, 'placeAny 는 원본 placements 불변');
  ok(!!clamped.Z && clamped.Z.x === 2 && clamped.Z.y === 2, 'placeAny: 기존 배치 복사 유지');
  eq(E.placeAny(z, {}, z.locked[0].piece, 0, 0, 0), null, '고정 조각은 placeAny 거부');
  var notMissing = E.PIECES.filter(function (x) { return z.missing.indexOf(x) < 0; })[0];
  eq(E.placeAny(z, {}, notMissing, 0, 0, 0), null, '빠지지 않은 조각은 placeAny 거부');
  eq(E.placeAny(z, {}, A, 99, 0, 0), null, '없는 방향 placeAny null');
  ok(E.placeAny(z, {}, A, 0, 99, 99) !== null, 'placeAny: 범위 밖 좌표도 clamp 되어 보드 안에 배치');

  /* ── isFloating/floatingPieces 기본값 ── */
  eq(E.isFloating(z, {}, A), false, '보드에 없는 조각은 floating 아님');
  jeq(E.floatingPieces(z, {}), [], '빈 placements → floatingPieces []');
  /* Lv.1~12 해답 배치: 모두 floating 0 + 클리어 */
  for (var lv = 1; lv <= 12; lv++) {
    var zz = E.generatePuzzle(lv, 0, SOL);
    var pp = {};
    zz.missing.forEach(function (m) { var sp = E.solutionPlacementOf(zz, m); pp = E.placeAny(zz, pp, m, sp.o, sp.x, sp.y); });
    jeq(E.floatingPieces(zz, pp), [], 'Lv.' + lv + ' 해답 배치 floating 0');
    ok(E.isComplete(zz, pp), 'Lv.' + lv + ' 해답 배치 클리어');
  }
})();

/* ─────────────────────────────────────────── 5g. Lv.12 해답 정규화 키 (v5) */
group('5g. Lv.12 해답 정규화 키 v5 — 4대칭(원본·180°·좌우·상하) 최소 60글자 키 · 9356 → 고유 2339');
(function () {
  var keys = {}, uniq = 0, badLen = 0, badChar = 0, badSelf = 0;
  for (var i = 0; i < solved.solutions.length; i++) {
    var k = E.canonicalKeyFromSolution(solved.solutions[i]);
    if (!k || k.length !== 60) { badLen++; continue; }
    if (!/^[FILNPTUVWXYZ]{60}$/.test(k)) badChar++;
    if (E.canonicalSolutionKey(k) !== k) badSelf++;
    if (!keys[k]) { keys[k] = 1; uniq++; }
  }
  eq(badLen, 0, '9356 해답 모두 60글자 정규화 키 생성');
  eq(badChar, 0, '키 문자는 12조각 글자(FILNPTUVWXYZ)만');
  eq(badSelf, 0, '모든 키는 이미 4대칭 최소(정규형)');
  eq(uniq, 2339, '9356 해답 → 고유 정규화 키 2339개');
  eq(uniq, E.LV12_TOTAL, '고유 키 수 = LV12_TOTAL 2,339');

  /* 한 해답의 4대칭은 모두 같은 키 */
  var s0 = E.boardStringFromSolution(solved.solutions[0]);
  eq(s0.length, 60, '보드 문자열 60글자');
  var k0 = E.canonicalSolutionKey(s0);
  eq(E.canonicalSolutionKey(E.rotate180BoardString(s0)), k0, '180° 회전 → 같은 키');
  eq(E.canonicalSolutionKey(E.flipLRBoardString(s0)), k0, '좌우반전(LR) → 같은 키');
  eq(E.canonicalSolutionKey(E.flipUDBoardString(s0)), k0, '상하반전(UD) → 같은 키');
  var orbits = [s0, E.rotate180BoardString(s0), E.flipLRBoardString(s0), E.flipUDBoardString(s0)];
  var cmp = orbits.slice().sort();
  eq(k0, cmp[0], '4대칭 중 사전순으로 가장 앞서는 문자열이 키');
  /* 180° 회전 2회 = 원본, 좌우·상하 반전 2회 = 원본 */
  eq(E.rotate180BoardString(E.rotate180BoardString(s0)), s0, '180° 회전 2회 = 원본');
  eq(E.flipLRBoardString(E.flipLRBoardString(s0)), s0, '좌우반전 2회 = 원본');
  eq(E.flipUDBoardString(E.flipUDBoardString(s0)), s0, '상하반전 2회 = 원본');
  eq(E.flipLRBoardString(E.flipUDBoardString(s0)), E.rotate180BoardString(s0), '좌우+상하 반전 = 180° 회전');
  /* 정규 키 하나를 4대칭 변형해도 키는 그대로 (중복 카운트 방지) */
  var variants = {};
  orbits.forEach(function (t) { variants[E.canonicalSolutionKey(t)] = 1; });
  eq(Object.keys(variants).length, 1, '대칭 4가지 해답 → 키 1개 (중복 카운트 없음)');

  /* placements · puzzle.solution · 해답 모음 항목 → 같은 키 */
  var z = E.generatePuzzle(12, 0, SOL);
  var pls = {};
  z.missing.forEach(function (m) { var sp = E.solutionPlacementOf(z, m); pls = E.placeAny(z, pls, m, sp.o, sp.x, sp.y); });
  var kp = E.canonicalKeyFromPlacements(pls);
  var ks = E.canonicalKeyFromSolution(z.solution);
  ok(kp && kp.length === 60, 'canonicalKeyFromPlacements → 60글자 키');
  eq(kp, ks, 'canonicalKeyFromPlacements = canonicalKeyFromSolution(puzzle.solution)');
  ok(!!keys[kp], 'puzzle.solution 키는 전체 2339 키 중 하나');
  eq(E.canonicalKeyFromSolution(SOL[0]), E.canonicalSolutionKey(E.boardStringFromSolution(SOL[0])), 'bank 항목 키 = 보드 문자열 키');
  var bankKeys = {};
  SOL.forEach(function (sol) { var kb = E.canonicalKeyFromSolution(sol); if (kb && kb.length === 60) bankKeys[kb] = 1; });
  ok(Object.keys(bankKeys).length >= 1 && Object.keys(bankKeys).length <= 48, '내장 48 해답 → 정규 키 ' + Object.keys(bankKeys).length + '개 (대칭 포함)');
  ok(Object.keys(bankKeys).every(function (b) { return !!keys[b]; }), '내장 해답 키 전부 전체 2339 집합에 속함');

  /* 잘못된 입력 방어 */
  eq(E.canonicalSolutionKey('short'), null, '60글자 아님 → null');
  eq(E.canonicalSolutionKey(null), null, 'null → null');
  eq(E.canonicalKeyFromPlacements({}), null, '빈 placements → null');
  var overlapPls = E.placeAny(z, pls, z.missing[0], 0, 0, 0);
  eq(E.canonicalKeyFromPlacements(overlapPls), null, '겹친(빈칸 있는) placements → null');
  eq(E.canonicalKeyFromSolution(z.solution.slice(0, 11)), null, '11조각 해답 → null');

  /* Lv.12 완전 정복 별 */
  eq(E.starsForLevel(12, 2339), 3, 'Lv.12 2,339개 수집 완료 → ★★★');
  eq(E.nextStarThresholdForLevel(12, 2339), null, 'Lv.12 완전 정복 후 다음 별 없음');
})();

/* ─────────────────────────────────────────── 5h. 클리어 후 다음 퍼즐 자동 전진 (v5.1) */
group('5h. 클리어 후 다음 퍼즐 자동 전진 (v5.1) — nextPuzzleIdOnClear · nextPuzzleIds 저장 상태 기계');
(function () {
  eq(E.nextPuzzleIdOnClear(0, 48), 1, 'P0 클리어 → 다음 P1');
  eq(E.nextPuzzleIdOnClear(1, 48), 2, 'P1 클리어 → P2');
  eq(E.nextPuzzleIdOnClear(46, 48), 47, 'P46 클리어 → P47');
  eq(E.nextPuzzleIdOnClear(47, 48), 0, 'P47 클리어 → P0 (48개 다 돌면 0으로 순환)');
  eq(E.nextPuzzleIdOnClear(48, 48), 1, '범위 밖 48 → 1');
  eq(E.nextPuzzleIdOnClear(95, 48), 0, '95 → 0');
  eq(E.nextPuzzleIdOnClear(-3, 48), 1, '음수 → 0 취급 → 1');
  eq(E.nextPuzzleIdOnClear('5', 48), 6, '문자열 5 → 6');
  eq(E.nextPuzzleIdOnClear(0, 1), 0, '해답 1개면 제자리(순환)');
  eq(E.nextPuzzleIdOnClear(3, 0), 4, '해답 수 없음(0) → +1');
  eq(E.nextPuzzleIdOnClear(0, SOL.length), 1, '실제 해답 모음 48개 기준 P0 → P1');

  /* script.js 의 save 구조와 같은 상태 기계를 재현:
   *   enter(lv)  = startLevel(lv)  → nextPuzzleIds[lv] 로 열고 유지 (puzzleIds[lv] 도 같이)
   *   clear(lv)  = onClear()        → nextPuzzleIds[lv] = nextPuzzleIdOnClear(puzzleId, SOL.length)
   *   reload()   = writeSave → loadSave (JSON 직렬화 후 복원)
   *   기대: 클리어 전 재진입은 같은 퍼즐, 클리어 후에만 nextPuzzleIds 가 전진한다(v7: 수동 건너뛰기 없음). */
  var bank = SOL.length;
  var save = { puzzleIds: {}, nextPuzzleIds: {} };
  function enter(lv) {
    var base = save.nextPuzzleIds[lv];
    if (base === undefined) base = save.puzzleIds[lv] === undefined ? 0 : save.puzzleIds[lv];
    save.puzzleIds[lv] = base; save.nextPuzzleIds[lv] = base;
    return base;
  }
  function clear(lv, pid) { save.nextPuzzleIds[lv] = E.nextPuzzleIdOnClear(pid, bank); }
  function reload() { return JSON.parse(JSON.stringify(save)); }

  var p0 = enter(1);
  eq(p0, 0, 'Lv.1 첫 입장 → P0');
  eq(enter(1), 0, '클리어하지 않고 나갔다 재진입 → 같은 P0 (진행 유지)');
  clear(1, p0);
  eq(save.nextPuzzleIds[1], 1, 'Lv.1 P0 클리어 즉시 nextPuzzleIds[1] = 1');
  save = reload();
  eq(save.nextPuzzleIds[1], 1, '새로고침(저장 복원) 후에도 nextPuzzleIds[1] = 1');
  eq(enter(1), 1, '레벨 목록으로 나갔다 Lv.1 재진입 → P1 (방금 깬 P0 아님)');
  clear(1, 1);
  save = reload();
  eq(enter(1), 2, 'P1 클리어 → 새로고침 → 재진입 → P2');
  eq(enter(1), 2, 'v7: 클리어하지 않은 P2 를 나갔다 재진입해도 같은 P2 (수동 건너뛰기 없음)');
  eq(reload().nextPuzzleIds[1], 2, 'v7: 클리어 전에는 nextPuzzleIds 변화 없음');
  /* 48개를 끝까지 돌면 0으로 순환 */
  save.nextPuzzleIds[1] = 47;
  var p47 = enter(1);
  eq(p47, 47, 'Lv.1 P47 입장');
  clear(1, 47);
  eq(enter(1), 0, 'P47 클리어 후 재진입 → P0 순환');
  /* 클리어하지 않은 레벨은 첫 입장 P0 유지 */
  eq(enter(5), 0, 'Lv.5 첫 입장 → P0');
  eq(enter(5), 0, 'Lv.5 클리어 전 재진입 → P0 그대로');
  clear(5, 0);
  eq(enter(5), 1, 'Lv.5 P0 클리어 후 재진입 → P1');
  /* Lv.12 도 힌트용 기준 해답 시드 전진 */
  eq(enter(12), 0, 'Lv.12 첫 입장 → 기준 해답 시드 P0');
  clear(12, 0);
  eq(reload().nextPuzzleIds[12], 1, 'Lv.12 클리어 → nextPuzzleIds[12] = 1 저장');
  eq(enter(12), 1, 'Lv.12 재진입 → 기준 해답 시드 P1');
  /* 레벨별 진행이 서로 섞이지 않는다 */
  eq(save.nextPuzzleIds[1], 0, 'Lv.1 은 순환 후 P0');
  eq(save.nextPuzzleIds[5], 1, 'Lv.5 는 P1');
  eq(save.nextPuzzleIds[12], 1, 'Lv.12 는 P1');
})();

/* ─────────────────────────────────────────── 5i. 보드 히트 테스트 (v6) */
group('5i. 보드 히트 테스트 v6 — pickPieceAtCell(정확한 5칸 셀 판정 · floating 우선 · 빈 모서리 null)');
(function () {
  var empty = E.generatePuzzle(12, 0, SOL);   // 고정 조각 0 — 자유 배치 기준 퍼즐
  eq(empty.locked.length, 0, '기준 퍼즐(Lv.12) 고정 조각 0개');

  /* ① 모든 12조각 × 63방향: 바운딩 박스 안 실제 점유 칸만 그 조각 · 빈 모서리는 null */
  var bboxTotal = 0, cornerTotal = 0, badHit = 0, badCorner = 0;
  E.PIECES.forEach(function (p) {
    for (var o = 0; o < E.orientationCount(p); o++) {
      var or = E.orientation(p, o);
      var placements1 = {}; placements1[p] = { o: o, x: 0, y: 0, floating: false };
      var state1 = { puzzle: empty, placements: placements1 };
      var owner = {};
      E.cellsToBoard(p, o, 0, 0).forEach(function (c) { owner[c] = p; });
      for (var y = 0; y < or.h; y++) for (var x = 0; x < or.w; x++) {
        bboxTotal++;
        var exp = owner[y * E.COLS + x] || null;
        if (exp === null) cornerTotal++;
        var got = E.pickPieceAtCell(state1, x, y);
        if (got !== exp) { if (exp === null) badCorner++; else badHit++; }
      }
    }
  });
  eq(badHit, 0, '모든 조각·방향의 실제 점유 칸 → 그 조각 (' + bboxTotal + '칸 검사)');
  eq(badCorner, 0, '모든 조각·방향의 직사각형 바운딩 박스 안 빈 모서리 ' + cornerTotal + '칸 → null');
  ok(cornerTotal > 0, '빈 모서리 셀이 존재 (바운딩 박스 != 점유 셀)');
  var noneState = { puzzle: empty, placements: {} };
  var allNull = true;
  for (var c0 = 0; c0 < 60; c0++) if (E.pickPieceAtCell(noneState, c0 % 6, Math.floor(c0 / 6)) !== null) allNull = false;
  ok(allNull, '빈 보드 60칸 전부 → null');

  /* ② 사용자 신고 3지점 — Lv.7 P2 스크린샷 배치 재현 (1-indexed 행,열):
   *   W (1,1)(1,2)(2,2)(2,3)(3,3) · I (2,1)~(6,1) · Y (3,2)(4,2)(4,3)(5,2)(6,2) · N · P 는 바닥,
   *   U (7,1)(7,3)(8,1)(8,2)(8,3) · Z (8,6)(9,4)(9,5)(9,6)(10,4) 는 고정 조각 위라 floating */
  var pz7 = E.generatePuzzle(7, 2, SOL);
  eq(pz7.missing.join(''), 'INPUWYZ', 'Lv.7 P2 빠진 조각 INPUWYZ');
  eq(pz7.locked.map(function (l) { return l.piece; }).join(''), 'FLTVX', 'Lv.7 P2 고정 조각 FLTVX (스크린샷 빗금과 일치)');
  function rc(r, c) { return (r - 1) * E.COLS + (c - 1); }
  var shotCells = {
    W: [[1, 1], [1, 2], [2, 2], [2, 3], [3, 3]],
    I: [[2, 1], [3, 1], [4, 1], [5, 1], [6, 1]],
    Y: [[3, 2], [4, 2], [4, 3], [5, 2], [6, 2]],
    N: [[3, 5], [4, 5], [4, 6], [5, 6], [6, 6]],
    P: [[5, 3], [5, 4], [5, 5], [6, 3], [6, 4]],
    U: [[7, 1], [7, 3], [8, 1], [8, 2], [8, 3]],
    Z: [[8, 6], [9, 4], [9, 5], [9, 6], [10, 4]]
  };
  var pls7 = {};
  var shotShapeOk = true;
  E.PIECES.forEach(function (p) {
    if (!shotCells[p]) return;
    var cells = shotCells[p].map(function (rv) { return rc(rv[0], rv[1]); }).sort(function (a, b) { return a - b; });
    var pl = E.placementForCells(p, cells);
    if (!pl) { shotShapeOk = false; failures.push(p + ' 스크린샷 배치 형태 불일치'); fail++; return; }
    pls7 = E.placeAny(pz7, pls7, p, pl.o, pl.x, pl.y);
  });
  ok(shotShapeOk, '스크린샷 7조각 칸 집합이 모두 실제 펜토미노 방향');
  jeq(E.floatingPieces(pz7, pls7), ['U', 'Z'], '스크린샷 배치: U·Z 만 floating (고정 조각 위) · W·I·Y·N·P 는 바닥');
  var SHOT_EXPECT = (
    'WW....' +
    'IWW...' +
    'IYW.N.' +
    'IYY.NN' +
    'IYPPPN' +
    'IYPP?N' +
    'U?U???' +
    'UUU??Z' +
    '???ZZZ' +
    '???Z??'
  ).split('').map(function (ch) { return (ch === '.' || ch === '?') ? null : ch; });
  var state7 = { puzzle: pz7, placements: pls7 };
  var mismatches = [];
  for (var ci = 0; ci < 60; ci++) {
    var got7 = E.pickPieceAtCell(state7, ci % 6, Math.floor(ci / 6));
    if (got7 !== SHOT_EXPECT[ci]) mismatches.push('(r' + (Math.floor(ci / 6) + 1) + ',c' + (ci % 6 + 1) + ') 기대 ' + SHOT_EXPECT[ci] + ' 실제 ' + got7);
  }
  eq(mismatches.length, 0, '스크린샷 Lv.7 배치 60/60칸 일치' + (mismatches.length ? ' — ' + mismatches.join(', ') : ''));
  eq(E.pickPieceAtCell(state7, 2, 0), null, '신고 지점 (1,3) 빈칸 → null (W 바운딩 박스 안이지만 W 칸 아님)');
  eq(E.pickPieceAtCell(state7, 0, 1), 'I', '신고 지점 (2,1) → I (W 바운딩 박스 안이지만 W 칸 아님)');
  eq(E.pickPieceAtCell(state7, 2, 2), 'W', '신고 지점 (3,3) → W (Y 바운딩 박스 안이지만 Y 칸 아님)');
  eq(E.pickPieceAtCell(state7, 1, 3), 'Y', '(4,2) → Y');
  eq(E.pickPieceAtCell(state7, 2, 3), 'Y', '(4,3) → Y');
  eq(E.pickPieceAtCell(state7, 1, 6), null, '(7,2) 고정 F 빗금 → null');
  eq(E.pickPieceAtCell(state7, 2, 8), null, '(9,3) 고정 X 빗금 → null');
  eq(E.pickPieceAtCell(state7, 4, 8), 'Z', '(9,5) Z(floating, 고정 X 위) → Z');
  eq(E.pickPieceAtCell(state7, 3, 9), 'Z', '(10,4) Z(floating, 고정 X 위) → Z');
  eq(E.pickPieceAtCell(state7, 0, 8), null, '(9,1) 고정 V 빗금 → null');

  /* ③ floating 조각이 실제로 덮은 셀만 floating · floating 바운딩 박스 안 빈칸은 밑의 바닥 조각 또는 null */
  var pPl = E.placeAny(empty, {}, 'P', 0, 0, 0);          // P 바닥: (r0c0,r0c1,r1c0,r1c1,r2c0)
  ok(!E.isFloating(empty, pPl, 'P'), 'P 바닥 배치');
  var wOverP = E.placeAny(empty, pPl, 'W', 0, 0, 0);     // W: (r0c0,r1c0,r1c1,r2c1,r2c2) → P 와 겹침 → floating
  ok(E.isFloating(empty, wOverP, 'W'), 'W 를 P 위에 → floating');
  ok(!E.isFloating(empty, wOverP, 'P'), '밑의 P 는 placed 유지');
  var stOver = { puzzle: empty, placements: wOverP };
  [['r0c0', 0, 0], ['r1c0', 0, 1], ['r1c1', 1, 1], ['r2c1', 1, 2], ['r2c2', 2, 2]].forEach(function (a) {
    eq(E.pickPieceAtCell(stOver, a[1], a[2]), 'W', 'floating W 점유 셀 ' + a[0] + ' → W');
  });
  eq(E.pickPieceAtCell(stOver, 1, 0), 'P', 'W 바운딩 박스 빈 모서리 (r1,c2) — 밑에 P → P');
  eq(E.pickPieceAtCell(stOver, 0, 2), 'P', 'W 바운딩 박스 빈 모서리 (r3,c1) — 밑에 P → P');
  eq(E.pickPieceAtCell(stOver, 2, 0), null, 'W 바운딩 박스 빈 모서리 (r1,c3) — 아무것도 없음 → null');
  eq(E.pickPieceAtCell(stOver, 2, 1), null, 'W 바운딩 박스 빈 모서리 (r2,c3) — 아무것도 없음 → null');

  /* ④ floating 우선순위 — floating 이 placed 보다 먼저, 같은 층은 렌더 역순(PIECES 뒤쪽 우선) */
  var iOver = E.placeAny(empty, wOverP, 'I', 0, 1, 1);   // 가로 I: (r1,c1..5) — W·P 와 겹침 → floating
  ok(E.isFloating(empty, iOver, 'I'), 'I 도 floating (W·P 와 겹침)');
  var stTwo = { puzzle: empty, placements: iOver };
  eq(E.pickPieceAtCell(stTwo, 1, 1), 'W', 'floating W·I 가 겹친 (r2,c2) → 렌더 역순 W');
  eq(E.pickPieceAtCell(stTwo, 3, 1), 'I', 'W 바깥 (r2,c4) → floating I');
  eq(E.pickPieceAtCell(stTwo, 1, 0), 'P', '(r1,c2) — W·I 바운딩 박스 빈 모서리, 밑에 P → P');

  /* placed Y(인덱스 10) 위에 floating I(인덱스 1) — floating 이 항상 placed 보다 우선 */
  var yPl = E.placeAny(empty, {}, 'Y', 0, 0, 0);         // Y: (r0c1,r1c0,r1c1,r1c2,r1c3)
  var iOnY = E.placeAny(empty, yPl, 'I', 0, 1, 1);      // 가로 I at x=1,y=1: (r1,c1..5) — Y 와 겹침 → floating
  ok(!E.isFloating(empty, iOnY, 'Y') && E.isFloating(empty, iOnY, 'I'), 'placed Y 위 floating I');
  var stF = { puzzle: empty, placements: iOnY };
  eq(E.pickPieceAtCell(stF, 1, 1), 'I', 'floating I 가 placed Y(렌더 뒤쪽)를 이김 — (r2,c2) → I');
  eq(E.pickPieceAtCell(stF, 2, 1), 'I', '(r2,c3) → I');
  eq(E.pickPieceAtCell(stF, 1, 0), 'Y', '(r1,c2) I 칸 아님(바운딩 박스 빈 모서리) → 밑의 Y');
  eq(E.pickPieceAtCell(stF, 0, 0), null, '(r1,c1) Y 바운딩 박스 빈 모서리 → null');
  eq(E.pickPieceAtCell(stF, 3, 0), null, '(r1,c4) Y 바운딩 박스 빈 모서리 → null');

  /* ⑤ floating 플래그가 없는(v4식 placeFree) placements 도 겹침으로 floating 판정 */
  var freeW = E.placeFree(empty, {}, 'P', 0, 0, 0);
  var freeI = E.placeFree(empty, freeW, 'I', 0, 1, 1);
  ok(E.isFloating(empty, freeI, 'I'), 'placeFree(플래그 없음) 도 겹침으로 isFloating 판정');
  eq(E.pickPieceAtCell({ puzzle: empty, placements: freeI }, 2, 1), 'I', '플래그 없는 겹침 — I 만 덮은 칸 (r2,c3) → I');
  eq(E.pickPieceAtCell({ puzzle: empty, placements: freeI }, 0, 0), 'P', '플래그 없는 배치 — P 만 덮은 칸 (r1,c1) → P');
  eq(E.pickPieceAtCell({ puzzle: empty, placements: freeI }, 3, 1), 'I', '플래그 없는 배치 — I 바운딩 박스 점유 칸 (r2,c4) → I');

  /* ⑥ 고정 빗금 조각 칸 → null · 고정 위에 얹은 floating 은 그 칸에서 우선 · 그 바운딩 박스 빈 모서리는 null */
  var lockCell = pz7.locked[0].cells[0];
  eq(E.pickPieceAtCell({ puzzle: pz7, placements: {} }, lockCell % 6, Math.floor(lockCell / 6)), null, '고정 빗금 조각 칸 → null');
  var coverLock = null;
  for (var oo = 0; oo < E.orientationCount('I') && !coverLock; oo++) {
    for (var yy = 0; yy < 10 && !coverLock; yy++) for (var xx = 0; xx < 6 && !coverLock; xx++) {
      var cc = E.cellsToBoard('I', oo, xx, yy);
      if (cc && cc.indexOf(lockCell) >= 0) coverLock = { o: oo, x: xx, y: yy, cells: cc };
    }
  }
  ok(coverLock !== null, '고정 칸을 덮는 I 배치 존재');
  var onLock = E.placeAny(pz7, {}, 'I', coverLock.o, coverLock.x, coverLock.y);
  ok(E.isFloating(pz7, onLock, 'I'), '고정 위에 얹은 I → floating');
  eq(E.pickPieceAtCell({ puzzle: pz7, placements: onLock }, lockCell % 6, Math.floor(lockCell / 6)), 'I', '고정 위에 얹은 floating I 점유 셀 → I');
  var iOr = E.orientation('I', coverLock.o);
  var checkCornerOk = true;
  for (var y2 = 0; y2 < iOr.h; y2++) for (var x2 = 0; x2 < iOr.w; x2++) {
    var cellIdx = (coverLock.y + y2) * E.COLS + (coverLock.x + x2);
    if (coverLock.cells.indexOf(cellIdx) >= 0) continue;
    if (E.pickPieceAtCell({ puzzle: pz7, placements: onLock }, coverLock.x + x2, coverLock.y + y2) !== null) checkCornerOk = false;
  }
  ok(checkCornerOk, 'floating I 바운딩 박스 안 빈 모서리(고정·빈칸) → null');

  /* ⑦ 보드 밖 · 잘못된 입력 */
  eq(E.pickPieceAtCell(state7, -1, 0), null, 'col -1 → null');
  eq(E.pickPieceAtCell(state7, 6, 0), null, 'col 6 → null');
  eq(E.pickPieceAtCell(state7, 0, -1), null, 'row -1 → null');
  eq(E.pickPieceAtCell(state7, 0, 10), null, 'row 10 → null');
  eq(E.pickPieceAtCell(null, 0, 0), null, 'state null → null');
  eq(E.pickPieceAtCell({ puzzle: pz7, placements: null }, 0, 0), null, 'placements null → null');
  eq(E.pickPieceAtCell({}, 0, 0), null, 'puzzle 없음 → null');
  eq(E.pickPieceAtCell(state7, 2.9, 2.1), 'W', '소수 좌표는 floor — (2.9,2.1) → (r3,c3) W');

  /* ⑧ 무작위(시드 결정적) 20상태 × 60칸 — pickPieceAtCell = 독립 렌더 순서 참조 계산 */
  function refPick(puzzle, placements, col, row) {
    var cell = row * E.COLS + col;
    var layers = [[], []];   // [floating, placed]
    E.PIECES.forEach(function (p) {
      var pl = placements[p]; if (!pl) return;
      var cs3 = E.cellsToBoard(p, pl.o, pl.x, pl.y); if (!cs3 || cs3.indexOf(cell) < 0) return;
      layers[E.isFloating(puzzle, placements, p) ? 0 : 1].push(p);
    });
    var L = layers[0].length ? layers[0] : layers[1];
    return L.length ? L[L.length - 1] : null;   // 렌더 역순 = PIECES 뒤쪽
  }
  var randomMismatch = 0, randomChecked = 0, randomHasFloat = 0, randomHasOverlap = 0, randomPlacedOk = 0;
  for (var seedIdx = 0; seedIdx < 20; seedIdx++) {
    var rnd = E.mulberry32(0x5eed0000 + seedIdx * 7919);
    var rp = {};
    E.PIECES.forEach(function (p) {
      var n = E.orientationCount(p);
      var o = Math.floor(rnd() * n); if (o >= n) o = n - 1;
      var or = E.orientation(p, o);
      var x = Math.floor(rnd() * (E.COLS - or.w + 1));
      var y = Math.floor(rnd() * (E.ROWS - or.h + 1));
      rp = E.placeAny(empty, rp, p, o, x, y);
    });
    if (rp && E.placedCount(rp) === 12) randomPlacedOk++;
    if (E.floatingPieces(empty, rp).length) randomHasFloat++;
    if (E.getOverlapCells(empty, rp).length) randomHasOverlap++;
    var rs = { puzzle: empty, placements: rp };
    for (var rc0 = 0; rc0 < 60; rc0++) {
      randomChecked++;
      var rx = rc0 % 6, ry = Math.floor(rc0 / 6);
      var g1 = E.pickPieceAtCell(rs, rx, ry);
      var e1 = refPick(empty, rp, rx, ry);
      if (g1 !== e1) randomMismatch++;
      if (g1 !== null) {
        var gp = rp[g1];
        var gc = E.cellsToBoard(g1, gp.o, gp.x, gp.y);
        if (!gc || gc.indexOf(rc0) < 0) randomMismatch++;
      }
    }
  }
  eq(randomPlacedOk, 20, '무작위 20상태 모두 12조각 placeAny 배치');
  eq(randomMismatch, 0, '무작위 20상태 × 60칸 = ' + randomChecked + '칸 pickPieceAtCell = 렌더 순서 참조 계산 · 반환 조각은 실제 점유');
  ok(randomHasFloat > 0 && randomHasOverlap > 0, '무작위 상태에 floating·겹침 포함 (' + randomHasFloat + '개 상태 floating, ' + randomHasOverlap + '개 상태 겹침)');

  /* ⑨ v7: 선택된 보드 조각(selected, z-index 12)이 시각적 맨 위 → 겹친 칸도 selected 우선 (시각 = 판정) */
  /* iOnY: Y(placed, (r1c2)(r2c1..4)) 위에 I(floating, (r2,c2..6)) */
  var stSelY = { puzzle: empty, placements: iOnY, selected: 'Y' };
  eq(E.pickPieceAtCell(stSelY, 1, 1), 'Y', 'v7 selected Y(바닥) vs floating I 겹친 (r2,c2) → Y');
  eq(E.pickPieceAtCell(stSelY, 2, 1), 'Y', 'v7 겹친 (r2,c3) → selected Y');
  eq(E.pickPieceAtCell(stSelY, 3, 1), 'Y', 'v7 겹친 (r2,c4) → selected Y');
  eq(E.pickPieceAtCell(stSelY, 1, 0), 'Y', 'v7 selected Y 만 있는 (r1,c2) → Y');
  eq(E.pickPieceAtCell(stSelY, 4, 1), 'I', 'v7 selected Y 가 안 덮은 I 칸 (r2,c5) → I (선택 전환 가능)');
  eq(E.pickPieceAtCell(stSelY, 5, 1), 'I', 'v7 selected Y 가 안 덮은 I 칸 (r2,c6) → I');
  eq(E.pickPieceAtCell(stSelY, 0, 0), null, 'v7 아무 조각도 없는 (r1,c1) → null');
  var stSelI = { puzzle: empty, placements: iOnY, selected: 'I' };
  eq(E.pickPieceAtCell(stSelI, 1, 1), 'I', 'v7 selected I(floating) 겹친 (r2,c2) → I');
  eq(E.pickPieceAtCell(stSelI, 1, 0), 'Y', 'v7 selected I 가 안 덮은 (r1,c2) → Y');
  var stSelNone = { puzzle: empty, placements: iOnY, selected: null };
  eq(E.pickPieceAtCell(stSelNone, 1, 1), 'I', 'v7 selected null → v6 와 동일 (floating I 우선)');
  var stSelTray = { puzzle: empty, placements: iOnY, selected: 'Z' };   // 보드에 없는(트레이) selected
  eq(E.pickPieceAtCell(stSelTray, 1, 1), 'I', 'v7 selected 가 보드에 없으면 무시 → floating I');
  var stSelP = { puzzle: empty, placements: iOnY, selected: 'P' };
  eq(E.pickPieceAtCell(stSelP, 1, 1), 'I', 'v7 보드에 없는 P selected 무시 → floating I');
})();

/* ─────────────────────────────────────────── 5j. v10 보드 3종 */
group('5j. v10 보드 3종 — 6×10 클래식 · 5×12 세로 · 8×8 가운데 2×2 구멍');
(function () {
  var BOARDS = [
    { id: '6x10', cols: 6, rows: 10, grid: 60, blocked: [], sym: 'D2', symKinds: 4, total: 2339, raw: 9356, bank: SOL, keyLen: 60, bankKeyStrict: false },
    { id: '5x12', cols: 5, rows: 12, grid: 60, blocked: [], sym: 'D2', symKinds: 4, total: 1010, raw: 4040, bank: SOL5, keyLen: 60, bankKeyStrict: true },
    { id: '8x8h', cols: 8, rows: 8, grid: 64, blocked: [27, 28, 35, 36], sym: 'D4', symKinds: 8, total: 65, raw: 520, bank: SOL8, keyLen: 64, bankKeyStrict: true }
  ];
  eq(E.BOARD_IDS.join(','), '6x10,5x12,8x8h', 'v10 보드 목록 3종');
  eq(E.BOARD_LIST.length, 3, 'BOARD_LIST 3종');
  eq(SOL.length, 48, '6×10 해답 모음 48개');
  eq(SOL5.length, 48, '5×12 해답 모음 48개');
  eq(SOL8.length, 48, '8×8h 해답 모음 48개');

  BOARDS.forEach(function (bd) {
    var B = E.getBoard(bd.id);
    ok(!!B, bd.id + ': getBoard');
    eq(B.id, bd.id, bd.id + ' id');
    eq(B.cols, bd.cols, bd.id + ' cols ' + bd.cols);
    eq(B.rows, bd.rows, bd.id + ' rows ' + bd.rows);
    eq(B.gridCells, bd.grid, bd.id + ' gridCells ' + bd.grid);
    eq(B.cells, 60, bd.id + ' 플레이 칸 60');
    eq(B.playableCells, 60, bd.id + ' playableCells 60');
    jeq(B.blocked, bd.blocked, bd.id + ' 구멍 칸');
    eq(B.gridCells - B.blocked.length, 60, bd.id + ' 격자 − 구멍 = 60칸');
    eq(B.cells, B.cols * B.rows - B.blocked.length, bd.id + ' 칸 수 공식');
    eq(B.symGroup, bd.sym, bd.id + ' 대칭군 ' + bd.sym);
    eq(B.symKinds.length, bd.symKinds, bd.id + ' 대칭 ' + bd.symKinds + '가지');
    eq(B.LV12_TOTAL, bd.total, bd.id + ' LV12_TOTAL ' + bd.total.toLocaleString('en-US'));
    eq(B.total, bd.total, bd.id + ' total ' + bd.total.toLocaleString('en-US'));

    /* ── 내장 해답 48개 유효성 ── */
    var bank = bd.bank;
    eq(bank.length, 48, bd.id + ': 내장 해답 48개');
    var bankOk = true, bankBad = [];
    var sigs = {}, bankKeys = {};
    bank.forEach(function (sol, idx) {
      var covered = {}, sig = [];
      var keysArr = Object.keys(sol).sort();
      if (keysArr.join('') !== E.PIECES.slice().sort().join('')) { bankOk = false; bankBad.push(idx + ' pieces'); }
      E.PIECES.forEach(function (p) {
        var c = sol[p];
        if (!c || c.length !== 5) { bankOk = false; bankBad.push(idx + ' ' + p + ' len'); return; }
        var uniq = {}, sorted = c.slice().sort(function (a, b) { return a - b; });
        c.forEach(function (cell) {
          if (cell < 0 || cell >= B.gridCells) { bankOk = false; bankBad.push(idx + ' ' + p + ' range'); }
          if (B.isBlockedCell(cell)) { bankOk = false; bankBad.push(idx + ' ' + p + ' blocked ' + cell); }
          if (uniq[cell] || covered[cell]) { bankOk = false; bankBad.push(idx + ' ' + p + ' dup ' + cell); }
          uniq[cell] = 1; covered[cell] = 1;
        });
        var pl = B.placementForCells(p, c);
        if (!pl) { bankOk = false; bankBad.push(idx + ' ' + p + ' shape'); return; }
        var back = B.cellsToBoard(p, pl.o, pl.x, pl.y);
        if (!back || back.slice().sort(function (a, b) { return a - b; }).join(',') !== sorted.join(',')) { bankOk = false; bankBad.push(idx + ' ' + p + ' roundtrip'); }
        sig.push(p + ':' + sorted.join(','));
      });
      if (Object.keys(covered).length !== 60) { bankOk = false; bankBad.push(idx + ' cover ' + Object.keys(covered).length); }
      if (sigs[sig.join('|')]) { bankOk = false; bankBad.push(idx + ' duplicate'); }
      sigs[sig.join('|')] = 1;
      var k = B.canonicalKeyFromSolution(sol);
      if (!k || k.length !== bd.keyLen) { bankOk = false; bankBad.push(idx + ' keylen'); }
      if (k && B.canonicalSolutionKey(k) !== k) { bankOk = false; bankBad.push(idx + ' key canonical'); }
      if (k) bankKeys[k] = 1;
    });
    ok(bankOk, bd.id + ': 내장 해답 48개 유효 — 12조각·각 5칸·60칸 정확 덮개·구멍 침범 0·중복 0·실제 방향' + (bankBad.length ? ' [' + bankBad.slice(0, 3).join('; ') + ']' : ''));
    eq(Object.keys(sigs).length, 48, bd.id + ': 내장 해답 48개 모두 서로 다름');
    if (bd.bankKeyStrict) eq(Object.keys(bankKeys).length, 48, bd.id + ': 내장 해답 48개 정규 키 모두 서로 다름');
    else ok(Object.keys(bankKeys).length >= 1 && Object.keys(bankKeys).length <= 48, bd.id + ': 내장 해답 정규 키 ' + Object.keys(bankKeys).length + '개');

    /* ── 퍼즐 생성 Lv.1~12 × 48 = 576개 ── */
    var holesBad = 0, genBad = 0, checked = 0, ratioSum = 0;
    for (var lv = 1; lv <= 12; lv++) {
      for (var pid = 0; pid < 48; pid++) {
        var pz = B.generatePuzzle(lv, pid, bank);
        checked++;
        if (pz.level !== lv || pz.puzzleId !== pid || pz.missing.length !== lv || pz.locked.length !== 12 - lv || pz.holes.length !== lv * 5) genBad++;
        if (pz.boardId !== bd.id || pz.cols !== bd.cols || pz.rows !== bd.rows) genBad++;
        if (pz.tray.length !== lv) genBad++;
        for (var ti = 0; ti < pz.tray.length; ti++) if (!E.orientation(pz.tray[ti].piece, pz.tray[ti].o)) genBad++;
        var hm = B.holeMetrics(pz.holes);
        if (hm.components !== 1) holesBad++;
        ratioSum += hm.ratio;
        for (var hi = 0; hi < pz.holes.length; hi++) if (B.isBlockedCell(pz.holes[hi])) genBad++;
        var holeSet = {}; pz.holes.forEach(function (c) { holeSet[c] = 1; });
        var solOk = true, cov = {};
        pz.solution.forEach(function (sp) {
          if (!sp.cells || sp.cells.length !== 5) solOk = false;
          sp.cells.forEach(function (c) { if (cov[c] || B.isBlockedCell(c)) solOk = false; cov[c] = 1; });
          if (pz.missing.indexOf(sp.piece) >= 0) { for (var q = 0; q < sp.cells.length; q++) if (!holeSet[sp.cells[q]]) solOk = false; }
          if (!B.placementForCells(sp.piece, sp.cells)) solOk = false;
        });
        if (!solOk || Object.keys(cov).length !== 60) genBad++;
        if (pid === 0 && (lv === 1 || lv === 5 || lv === 12)) {
          var pz2 = B.generatePuzzle(lv, pid, bank);
          if (JSON.stringify(pz2) !== JSON.stringify(pz)) genBad++;
        }
      }
    }
    eq(checked, 12 * 48, bd.id + ': Lv.1~12 × 48 = 576 퍼즐 생성');
    eq(genBad, 0, bd.id + ': 576 퍼즐 구조·해답·결정성 검산');
    eq(holesBad, 0, bd.id + ': 빈칸 576개 모두 단일 연결 컴포넌트 100%');
    ok(ratioSum / checked < 2.2, bd.id + ': 빈칸 바운딩 박스 평균 종횡비 ' + (ratioSum / checked).toFixed(2) + ' < 2.2 (컴팩트)');

    /* ── 클리어 · floating · 별 · 자동 다음 퍼즐 ── */
    var clearBad = 0;
    [1, 5, 12].forEach(function (lv) {
      [0, 1].forEach(function (pid) {
        var pz = B.generatePuzzle(lv, pid, bank);
        var pls = {};
        pz.missing.forEach(function (m) {
          var sp = B.solutionPlacementOf(pz, m);
          if (!sp) { clearBad++; return; }
          pls = B.placeAny(pz, pls, m, sp.o, sp.x, sp.y);
          if (!pls) clearBad++;
        });
        if (!pls || !B.isComplete(pz, pls)) clearBad++;
        if (!pls || B.getOverlapCells(pz, pls).length !== 0) clearBad++;
        if (!pls || B.floatingPieces(pz, pls).length !== 0) clearBad++;
        if (!pls || !B.isValidBoardState(pz, pls)) clearBad++;
        if (lv >= 5 && pls) {
          var A = pz.missing[0];
          var off = B.removeSettled(pz, pls, A);
          var floated = null;
          for (var oo = 0; oo < E.orientationCount(A) && !floated; oo++) {
            for (var fx = 0; fx < B.cols && !floated; fx++) for (var fy = 0; fy < B.rows && !floated; fy++) {
              if (!B.cellsToBoard(A, oo, fx, fy)) continue;
              var cand = B.placeAny(pz, off, A, oo, fx, fy);
              if (cand && B.isFloating(pz, cand, A) && B.getOverlapCells(pz, cand).length > 0) floated = cand;
            }
          }
          if (!floated || B.isComplete(pz, floated)) clearBad++;   // 얹힌 조각이 있으면 클리어 아님
        }
      });
    });
    eq(clearBad, 0, bd.id + ': Lv.1·5·12 클리어 판정·floating 비클리어·겹침 0 검산');

    /* 별 기준(보드 공통 Lv.1~12) + 보드별 Lv.12 컬렉션 별 */
    eq(E.starsForLevel(12, 0), 0, bd.id + ': Lv.12 0개 별 0');
    eq(E.starsForLevel(12, 1), 1, bd.id + ': Lv.12 1개 별 1');
    eq(E.starsForLevel(12, 10), 2, bd.id + ': Lv.12 10개 별 2');
    eq(E.starsForLevel(12, 50), 3, bd.id + ': Lv.12 50개 별 3');
    eq(E.starsForLevel(12, bd.total), 3, bd.id + ': Lv.12 ' + bd.total + '개 완전 정복 별 3');
    eq(E.nextStarThresholdForLevel(12, bd.total), null, bd.id + ': Lv.12 완전 정복 후 다음 별 없음');
    /* 클리어 즉시 다음 퍼즐 자동 전진 — 48개를 다 돌면 0으로 순환 */
    var npid = 0, sawFirst = false;
    for (var step = 0; step < 48; step++) {
      var cur = B.generatePuzzle(7, npid, bank);
      var nx = E.nextPuzzleIdOnClear(npid, bank.length);
      var nxt = B.generatePuzzle(7, nx, bank);
      if (cur.solutionIndex === nxt.solutionIndex) clearBad++;
      if (step === 0) sawFirst = true;
      npid = nx;
    }
    eq(npid, 0, bd.id + ': 클리어 48번 → 퍼즐 번호 0 순환');
    ok(sawFirst && clearBad === 0, bd.id + ': 클리어 후 다음 퍼즐은 항상 다른 해답 (48단계)');

    /* ── 대칭 정규화 키 ── */
    var sample = B.boardStringFromSolution(bank[0]);
    eq(sample.length, bd.keyLen, bd.id + ': 보드 문자열 ' + bd.keyLen + '글자');
    var k0 = B.canonicalSolutionKey(sample);
    ok(!!k0 && B.canonicalSolutionKey(k0) === k0, bd.id + ': 정규 키는 재정규화해도 그 자신');
    var syms = bd.sym === 'D4'
      ? [B.rotate90BoardString(sample), B.rotate180BoardString(sample), B.rotate180BoardString(B.rotate90BoardString(sample)),
         B.flipLRBoardString(sample), B.flipUDBoardString(sample), B.transposeBoardString(sample),
         B.transposeBoardString(B.rotate180BoardString(sample))]
      : [B.rotate180BoardString(sample), B.flipLRBoardString(sample), B.flipUDBoardString(sample)];
    var symBad = 0;
    syms.forEach(function (t) {
      if (!t || t.length !== bd.keyLen) { symBad++; return; }
      if (B.canonicalSolutionKey(t) !== k0) symBad++;
      if (!B.isValidBoardString(t)) symBad++;
    });
    eq(symBad, 0, bd.id + ': ' + (bd.sym === 'D4' ? 'D4 8대칭' : 'D2 4대칭') + ' 변환 모두 같은 정규 키 · 보드 형식 보존');
    if (bd.sym === 'D4') {
      ok(syms.every(function (t) { return t && [27, 28, 35, 36].every(function (c) { return t.charAt(c) === '.'; }); }), '8x8h: 8대칭 모두 구멍 4칸(27,28,35,36)은 \'.\' 유지');
      eq(B.canonicalSolutionKey(sample.replace('.', 'F')), null, '8x8h: 구멍 칸이 \'.\'이 아니면 정규 키 null');
      eq(B.rotate180BoardString(sample).length, 64, '8x8h: 180° 회전 64글자');
      eq(B.rotate90BoardString(B.rotate90BoardString(B.rotate90BoardString(B.rotate90BoardString(sample)))), sample, '8x8h: 90° 회전 4회 = 원본');
      eq(B.transposeBoardString(B.transposeBoardString(sample)), sample, '8x8h: 대각 대칭 2회 = 원본');
    } else {
      eq(B.rotate90BoardString(sample), null, bd.id + ': D2 보드는 90° 회전 대칭 없음');
      eq(B.rotate180BoardString(B.rotate180BoardString(sample)), sample, bd.id + ': 180° 회전 2회 = 원본');
    }
    eq(B.canonicalSolutionKey(sample.replace('F', 'Q')), null, bd.id + ': 12조각 외 글자 → 정규 키 null');
    eq(B.canonicalSolutionKey(sample.slice(0, -1)), null, bd.id + ': 길이 부족 → null');
    var orbitKeys = {};
    [sample].concat(syms).forEach(function (t) { var kk = B.canonicalSolutionKey(t); if (kk) orbitKeys[kk] = 1; });
    eq(Object.keys(orbitKeys).length, 1, bd.id + ': 대칭족 전체 → 정규 키 1개');

    /* ── 전수 탐색기 검산: 전체 타일링 수 · 고유 정규 키 수 ── */
    var res = bd.id === '6x10' ? solved : B.solveAll({ collect: true });
    eq(res.count, bd.raw, bd.id + ': 전체 타일링 수 ' + bd.raw);
    eq(res.count, bd.total * bd.symKinds, bd.id + ': ' + bd.total + ' × 대칭 ' + bd.symKinds + ' = ' + bd.raw);
    var keySet = {}, solBad = 0;
    for (var si2 = 0; si2 < res.solutions.length; si2++) {
      var ss = res.solutions[si2], cov2 = {};
      E.PIECES.forEach(function (p) {
        var cs2 = ss[p];
        if (!cs2 || cs2.length !== 5) solBad++;
        cs2.forEach(function (c) { if (c < 0 || c >= B.gridCells || B.isBlockedCell(c) || cov2[c]) solBad++; cov2[c] = 1; });
        if (!B.placementForCells(p, cs2)) solBad++;
      });
      if (Object.keys(cov2).length !== 60) solBad++;
      var kk2 = B.canonicalKeyFromSolution(ss);
      if (!kk2 || kk2.length !== bd.keyLen) solBad++;
      if (kk2) keySet[kk2] = 1;
    }
    eq(solBad, 0, bd.id + ': 전체 해답 ' + res.count + '개 모두 유효 (구멍 침범·중복·누락 0)');
    eq(Object.keys(keySet).length, bd.total, bd.id + ': 대칭 정규화 고유 해답 ' + bd.total + '개 검산');
    eq(Object.keys(keySet).length, B.LV12_TOTAL, bd.id + ': LV12_TOTAL = 검산 고유 해답 수');
    ok(Object.keys(bankKeys).every(function (k) { return !!keySet[k]; }), bd.id + ': 내장 해답 정규 키 전부 전체 ' + bd.total + ' 집합에 속함');

    /* ── 히트 테스트 경계 ── */
    var emptyPz = B.generatePuzzle(12, 0, bank);
    eq(B.pickPieceAtCell({ puzzle: emptyPz, placements: {} }, -1, 0), null, bd.id + ': 히트 col -1 → null');
    eq(B.pickPieceAtCell({ puzzle: emptyPz, placements: {} }, B.cols, 0), null, bd.id + ': 히트 col ' + B.cols + '(밖) → null');
    eq(B.pickPieceAtCell({ puzzle: emptyPz, placements: {} }, 0, B.rows), null, bd.id + ': 히트 row ' + B.rows + '(밖) → null');
    eq(B.pickPieceAtCell({ puzzle: emptyPz, placements: {} }, 0, -1), null, bd.id + ': 히트 row -1 → null');
    eq(B.pickPieceAtCell({ puzzle: emptyPz, placements: {} }, 0, 0), null, bd.id + ': 빈 보드 (0,0) → null');
    var fullPl = {};
    emptyPz.missing.forEach(function (m) { var sp3 = B.solutionPlacementOf(emptyPz, m); fullPl = B.placeAny(emptyPz, fullPl, m, sp3.o, sp3.x, sp3.y); });
    var hitBad = 0, hitCount = 0;
    for (var hr = 0; hr < B.rows; hr++) {
      for (var hc = 0; hc < B.cols; hc++) {
        var cellIdx = hr * B.cols + hc;
        var hp = B.pickPieceAtCell({ puzzle: emptyPz, placements: fullPl }, hc, hr);
        if (B.isBlockedCell(cellIdx)) { if (hp !== null) hitBad++; }
        else {
          hitCount++;
          if (!hp) hitBad++;
          else {
            var hpl = fullPl[hp];
            var hcells = B.cellsToBoard(hp, hpl.o, hpl.x, hpl.y);
            if (!hcells || hcells.indexOf(cellIdx) < 0) hitBad++;
          }
        }
      }
    }
    eq(hitBad, 0, bd.id + ': 완성 배치 히트 — 플레이 60칸 모두 조각 · 구멍 칸은 null');
    eq(hitCount, 60, bd.id + ': 히트 대상 플레이 칸 60');
  });

  /* ── 8×8 가운데 2×2 구멍 보드 세부 규칙 ── */
  (function () {
    var B8 = E.getBoard('8x8h');
    jeq(B8.blocked, [27, 28, 35, 36], '8x8h 구멍 칸 = (3,3),(3,4),(4,3),(4,4) → 27,28,35,36');
    B8.blocked.forEach(function (c) { ok(B8.isBlockedCell(c), '8x8h ' + c + ' 구멍 칸'); });
    ok(!B8.isBlockedCell(0) && !B8.isBlockedCell(63) && !B8.isBlockedCell(26) && !B8.isBlockedCell(37), '8x8h 구멍 아닌 칸(모서리·구멍 옆)');
    B8.blocked.forEach(function (c) {
      eq(B8.cellRC(c)[0] >= 3 && B8.cellRC(c)[0] <= 4 && B8.cellRC(c)[1] >= 3 && B8.cellRC(c)[1] <= 4, true, '8x8h 구멍 칸 ' + c + ' 는 (3·4, 3·4) 중앙 2×2');
    });
    eq(B8.cellsToBoard('X', 0, 3, 3), null, '8x8h X@(3,3) — 중앙 구멍 덮음 → null');
    eq(B8.cellsToBoard('X', 0, 2, 2), null, '8x8h X@(2,2) — (3,3) 구멍 덮음 → null');
    ok(!!B8.cellsToBoard('X', 0, 1, 1), '8x8h X@(1,1) — 구멍 안 덮음 → 유효');
    eq(B8.cellsToBoard('I', 0, 0, 3), null, '8x8h I@(r3) — 구멍 (3,3) 덮음 → null');
    ok(!!B8.cellsToBoard('I', 0, 0, 0), '8x8h I@(r0) — 구멍 안 덮음 → 유효');
    var cl = B8.clampToBoard('X', 0, 3, 3);
    ok(!!cl && !!B8.cellsToBoard('X', 0, cl.x, cl.y), '8x8h clampToBoard(X, 3,3) → 구멍 피한 유효 자리 (' + (cl && cl.x) + ',' + (cl && cl.y) + ')');
    var clampBad = 0, clampNull = 0;
    E.PIECES.forEach(function (p) {
      for (var o = 0; o < E.orientationCount(p); o++) {
        for (var yy = -2; yy <= 8; yy++) for (var xx = -2; xx <= 8; xx++) {
          var c = B8.clampToBoard(p, o, xx, yy);
          if (!c) { clampNull++; continue; }
          if (!B8.cellsToBoard(p, o, c.x, c.y)) clampBad++;
        }
      }
    });
    eq(clampNull, 0, '8x8h clampToBoard 모든 조각×방향×좌표 → null 없음');
    eq(clampBad, 0, '8x8h clampToBoard 결과는 모두 보드 안·구멍 안 덮음');
    var pz8 = B8.generatePuzzle(12, 0, B8.bank());
    var pl8 = B8.placeAny(pz8, {}, 'X', 0, 3, 3);
    ok(!!pl8 && !!pl8.X, '8x8h placeAny X@(3,3) → 구멍 피해 배치');
    var xc8 = pl8 && pl8.X ? B8.cellsToBoard('X', pl8.X.o, pl8.X.x, pl8.X.y) : null;
    ok(!!xc8 && xc8.every(function (c) { return !B8.isBlockedCell(c); }), '8x8h placeAny X — 구멍 칸 0');
    var full8 = {};
    pz8.missing.forEach(function (m) { var sp8 = B8.solutionPlacementOf(pz8, m); full8 = B8.placeAny(pz8, full8, m, sp8.o, sp8.x, sp8.y); });
    ok(B8.isComplete(pz8, full8), '8x8h Lv.12 해답 배치 → 클리어');
    var cnt8 = B8.coverageCounts(pz8, full8), blockedCov = 0, playCov = 0;
    B8.blocked.forEach(function (c) { if (cnt8[c] !== 0) blockedCov++; });
    for (var ci = 0; ci < 64; ci++) if (!B8.isBlockedCell(ci) && cnt8[ci] === 1) playCov++;
    eq(blockedCov, 0, '8x8h 구멍 4칸 점유 0');
    eq(playCov, 60, '8x8h 나머지 60칸 정확히 1칸씩 점유');
    /* 구멍 칸 히트는 완성 배치에서도 항상 null */
    [[3, 3], [3, 4], [4, 3], [4, 4]].forEach(function (rc) {
      eq(B8.pickPieceAtCell({ puzzle: pz8, placements: full8, selected: 'X' }, rc[0], rc[1]), null, '8x8h 구멍 (' + rc[0] + ',' + rc[1] + ') 히트(selected 포함) → null');
    });
    /* 8×8h 보드 문자열 키는 64글자 · 구멍 4칸 '.' */
    var k8 = B8.canonicalKeyFromPlacements(full8);
    ok(!!k8 && k8.length === 64, '8x8h 정규 키 64글자');
    B8.blocked.forEach(function (c) { eq(k8.charAt(c), '.', '8x8h 키 ' + c + ' 구멍 칸 = \'.\''); });
    eq(k8.split('.').length - 1, 4, '8x8h 키의 \'.\' 정확히 4개');
  })();

  /* ── 활성 보드 라우팅 — E.* 가 활성 보드를 따르고, 6×10 은 v9 그대로 ── */
  (function () {
    try {
      eq(E.activeBoardId(), '6x10', '기본 활성 보드는 6×10');
      var p619 = E.generatePuzzle(5, 0, SOL);
      ok(p619.boardId === '6x10', '6×10 퍼즐 boardId');
      E.setActiveBoard('5x12');
      eq(E.activeBoardId(), '5x12', 'setActiveBoard 5x12');
      eq(E.COLS, 5, '활성 5x12 E.COLS 5');
      eq(E.ROWS, 12, '활성 5x12 E.ROWS 12');
      eq(E.CELLS, 60, '활성 5x12 E.CELLS 60');
      eq(E.LV12_TOTAL, 1010, '활성 5x12 LV12_TOTAL 1,010');
      jeq(E.BLOCKED, [], '활성 5x12 구멍 없음');
      var p512 = E.generatePuzzle(5, 0, SOL5);
      eq(p512.boardId, '5x12', 'E.generatePuzzle 활성 보드 5x12');
      ok(JSON.stringify(p512) === JSON.stringify(E.getBoard('5x12').generatePuzzle(5, 0, SOL5)), 'E.generatePuzzle = getBoard(5x12).generatePuzzle');
      E.setActiveBoard('8x8h');
      eq(E.COLS, 8, '활성 8x8h E.COLS 8');
      eq(E.ROWS, 8, '활성 8x8h E.ROWS 8');
      eq(E.CELLS, 64, '활성 8x8h E.CELLS 64 (구멍 포함)');
      eq(E.LV12_TOTAL, 65, '활성 8x8h LV12_TOTAL 65');
      jeq(E.BLOCKED, [27, 28, 35, 36], '활성 8x8h 구멍');
      var p8 = E.generatePuzzle(5, 0, SOL8);
      eq(p8.boardId, '8x8h', 'E.generatePuzzle 활성 보드 8x8h');
      eq(E.pickPieceAtCell({ puzzle: p8, placements: {} }, 3, 3), null, '활성 8x8h 구멍 히트 null');
      E.setActiveBoard('6x10');
      eq(E.activeBoardId(), '6x10', '활성 보드 6x10 복귀');
      eq(E.COLS, 6, '복귀 후 E.COLS 6');
      eq(E.ROWS, 10, '복귀 후 E.ROWS 10');
      eq(E.CELLS, 60, '복귀 후 E.CELLS 60');
      eq(E.LV12_TOTAL, 2339, '복귀 후 LV12_TOTAL 2,339');
      ok(JSON.stringify(E.generatePuzzle(5, 0, SOL)) === JSON.stringify(p619), '6×10 생성은 활성 보드와 무관하게 동일');
      eq(E.normalizeBoardId('6×10'), '6x10', 'normalizeBoardId 6×10 기호');
      eq(E.normalizeBoardId('5x12'), '5x12', 'normalizeBoardId 5x12');
      eq(E.normalizeBoardId('8x8'), '8x8h', 'normalizeBoardId 8x8 별칭 → 8x8h');
      eq(E.normalizeBoardId('nope'), null, 'normalizeBoardId 모르는 값 → null');
      ok(E.getBoard('nope') === null, 'getBoard 모르는 값 → null');
      ok(E.getBoard('5x12').cols === 5 && E.getBoard('6x10').cols === 6 && E.getBoard('8x8h').rows === 8, '보드 인스턴스는 서로 독립');
    } finally { E.setActiveBoard('6x10'); }
  })();
})();

/* ─────────────────────────────────────────── 6. 정적 배선 (HTML · JS · CSS · 소리) */
group('6. 정적 배선');
ok(/<title>[^<]*펜토미노/.test(html), 'index.html 제목 펜토미노');
ok(/name="viewport"[^>]*viewport-fit=cover/.test(html), 'viewport-fit=cover');
ok(html.indexOf('style.css?v=24') >= 0, 'style.css ?v=24');
ok(html.indexOf('solutions.js?v=24') >= 0, 'solutions.js ?v=24');
ok(html.indexOf('solutions-5x12.js?v=24') >= 0, 'solutions-5x12.js ?v=24');
ok(html.indexOf('solutions-8x8h.js?v=24') >= 0, 'solutions-8x8h.js ?v=24');
ok(html.indexOf('engine.js?v=24') >= 0, 'engine.js ?v=24');
ok(html.indexOf('sound.js?v=24') >= 0, 'sound.js ?v=24');
ok(html.indexOf('script.js?v=24') >= 0, 'script.js ?v=24');
ok(!/\?v=(?:[1-9])(?!\d)/.test(html), 'index.html 에 ?v=1~?v=9 남아 있지 않음');
['levelGrid', 'screenLevels', 'screenGame', 'board', 'pieceLayer', 'tray', 'trayInner', 'dragLayer',
  'btnRotate', 'btnFlip', 'btnRemove', 'btnUndo', 'btnHint', 'btnBack', 'btnMenu', 'clearOverlay', 'clearTitle',
  'clearStars', 'clearStarMsg', 'clearNext', 'clearLevels', 'menuSheet', 'menuReset',
  'menuSfx', 'menuBgm', 'menuLevels', 'levelsSfx', 'levelsBgm', 'helpSheet', 'helpClose', 'timer', 'toast',
  'btnCollection', 'collBadge', 'clearCollection', 'collectionSheet', 'collectionGrid', 'collectionCount', 'collectionEmpty', 'collectionClose',
  'btnTopHelp', 'levelsCollection', 'tutBanner', 'tutDots', 'tutCount', 'tutGoal', 'tutText', 'tutHint', 'tutPrev', 'tutNext', 'tutClose',
  'collectionProgress', 'collectionProgressFill', 'collectionDetail', 'collectionDetailTitle', 'collectionDetailDate', 'collectionDetailBoard', 'collectionDetailClose'].forEach(function (id) {
  ok(html.indexOf('id="' + id + '"') >= 0, 'index.html #' + id);
});
ok(!/https?:\/\//.test(html), 'index.html 외부 리소스(CDN·폰트) 없음');
ok(!/firebase/i.test(js) && !/firebase/i.test(html), 'v3도 솔로 전용 — Firebase 미연결');

/* 공개 상태 (향후 온라인 대전 연동) */
ok(js.indexOf('window.PentominoGame = {') >= 0, 'window.PentominoGame 공개');
['getState: getState', 'getPuzzle: function', 'createPuzzle: function', 'startLevel: startLevel', 'getSave: function'].forEach(function (s) {
  ok(js.indexOf(s) >= 0, 'PentominoGame API: ' + s);
});
['placedCount:', 'totalToPlace:', 'placements: E.clonePlacements(placements)', 'elapsedMs:', 'timerRunning:', 'puzzleId: puzzleId', 'puzzleKey:', 'remainingPieces:', 'hintsUsed:', 'cleared:', 'clearedCount:', 'stars:', 'overlapCells:',
  'floating:', 'floatingCount:', 'selected:', 'lv12Count:', 'lv12Total:', 'lv12Solutions:', 'lv12Meta:', 'lv12Entries:', 'tutorial:', 'starThreshold:', 'nextStarThreshold:', 'nextPuzzleId:'].forEach(function (s) {
  ok(js.indexOf(s) >= 0, 'getState 필드 ' + s);
});
ok(js.indexOf('version: 24,') >= 0, 'getState version 24');
ok(js.indexOf('version: 24,') >= 0 && /window\.PentominoGame = \{\s*version: 24,/.test(js), 'window.PentominoGame.version = 24');
ok(js.indexOf("'pentomino:state'") >= 0, 'pentomino:state 이벤트 발행');
ok(js.indexOf("'pentomino.save.v1'") >= 0, 'localStorage 키 pentomino.save.v1');
ok(js.indexOf('E.generatePuzzle(level, puzzleId, SOL)') >= 0, '퍼즐 생성은 engine.generatePuzzle(level, puzzleId) 결정적 호출');
ok(js.indexOf('PentominoEngine') >= 0 && js.indexOf('PENTOMINO_SOLUTIONS') >= 0, 'engine · solutions 사용');
ok(js.indexOf('visibilitychange') >= 0, 'script.js visibilitychange 타이머 동기화');
ok(!/fetch\(|XMLHttpRequest/.test(js), '네트워크 호출 없음');

/* v5 위에 얹기(floating) · 선택→재탭 회전 · 화면 좌→우 스와이프 뒤집기 · 레벨별 별 · Lv.12 도감 · 다음 퍼즐 자동 전진 배선 */
ok(js.indexOf('E.placeAny(') >= 0, 'script.js placeAny(위에 얹기 — 보드 안 어디에나) 사용');
ok(js.indexOf('E.isFloating(') >= 0 && js.indexOf('E.floatingPieces(') >= 0, 'script.js floating 관정 사용');
ok(js.indexOf('E.canPlace(') < 0 && js.indexOf('E.place(') < 0, 'v5 script.js 는 엄격 canPlace/place 로 겹침을 막지 않음');
ok(js.indexOf('E.placeFree(') < 0, 'script.js 는 placeFree 대신 placeAny 사용');
ok(js.indexOf('E.clampToBoard(') >= 0, 'script.js clampToBoard 사용');
ok(js.indexOf('function tapPiece') >= 0 && js.indexOf('if (selected === piece) {') >= 0, '탭: 이미 선택된 조각을 다시 탭하면 회전');
ok(js.indexOf('selectPiece(piece);') >= 0 && js.indexOf('function selectPiece') >= 0, '탭: 선택 안 된 조각은 선택만');
ok(js.indexOf('selected = drag.piece;   // v6: 드래그는 이미 선택된 조각에서만 시작') >= 0, 'v6: 드래그 시작 시 자동 선택 아님 — 이미 선택된 조각만 드래그');
ok(js.indexOf('SWIPE_MIN_X = 48') >= 0 && js.indexOf('SWIPE_SLOPE = 1.4') >= 0 && js.indexOf('return Math.abs(dx) >= SWIPE_MIN_X && Math.abs(dx) > Math.abs(dy) * SWIPE_SLOPE;') >= 0, '스와이프 기준 |Δx| 48px · |Δx| > |Δy|×1.4 — 좌→우·우→좌 양방향');
ok(js.indexOf('function onSwipeMove') >= 0 && js.indexOf('function onSwipeUp') >= 0 && js.indexOf('function fireSwipeFlip') >= 0, '화면 빈 곳 좌→우 스와이프 뒤집기');
ok(js.indexOf("toast('뒤집기')") >= 0, '스와이프 뒤집기 토스트 "뒤집기"');
ok(js.indexOf("Snd.play(animKind === 'rot' ? 'rotate' : 'flip')") >= 0, '뒤집기 효과음 flip');
ok(js.indexOf('closest(\'button, .ctl, .sheet-backdrop, .overlay, .coll-card, .clear-card\')') >= 0, '조각 밖 빈 화면 터치에서만 스와이프 뒤집기');
ok(js.indexOf('DOUBLE_TAP_MS') < 0 && js.indexOf('flipundo') < 0, '두 번 탭 뒤집기 제거(재탭=회전 · 스와이프=뒤집기)');
ok(js.indexOf('rejectOverlapDrop') < 0 && js.indexOf('다른 블록과 겹쳐서 놓을 수 없어요') < 0 && js.indexOf('공간이 부족해 돌릴 수 없어요') < 0, '겹침 거부·회전 불가 거부 제거(트레이로 안 돌아감)');
ok(js.indexOf('has-overlap') < 0 && js.indexOf('ov-cell') < 0 && html.indexOf('overlapLayer') < 0 && css.indexOf('overlap-layer') < 0, 'v4 붉은 겹침 경고 레이어 제거');
ok(js.indexOf('function renderOverlapLayer') < 0, 'renderOverlapLayer 제거');
ok(js.indexOf("cls: 'placed' + (floating ? ' floating' : '')") >= 0, '보드 조각 렌더에 floating 클래스');
ok(js.indexOf("toast('위에 얹었어요 — 빈칸으로 옮기면 쏙 들어가요')") >= 0, '얹힘 토스트 문구');
ok(js.indexOf("setSnapGhost(drag.piece, drag.o, tx, ty, willFloat ? 'float' : 'ok')") >= 0, '드래그 미리보기: 빈칸 ok · 겹침 float');
ok(js.indexOf("E.isFloating(puzzle, placements, d.piece)") >= 0, '드롭 후 floating 판정');
ok(js.indexOf("if (floating) Snd.play('drop'); else Snd.play('place');") >= 0, '얹힘은 drop · 바닥은 place 효과음');
ok(js.indexOf('E.starsForLevel(') >= 0 && js.indexOf('E.nextStarThresholdForLevel(') >= 0 && js.indexOf('E.starThresholdsForLevel(') >= 0 && js.indexOf('E.threeStarThreshold(') >= 0, 'v5 레벨별 별 계산');
ok(js.indexOf('E.starsForClears(') < 0 && js.indexOf('E.nextStarThreshold(') < 0 && js.indexOf('E.STAR_THRESHOLDS') < 0, 'script 는 v5 별 함수만 사용');
ok(js.indexOf('lv12Solutions') >= 0 && js.indexOf('E.canonicalKeyFromPlacements(') >= 0 && js.indexOf('E.canonicalSolutionKey(') >= 0, 'Lv.12 정규화 키 영구 저장(lv12Solutions)');
ok(js.indexOf('새 모양을 컬렉션에 등록했어요! (') >= 0 && js.indexOf('이미 컬렉션에 있는 모양이에요') >= 0, 'v7 Lv.12 새 모양 등록 / 중복 문구');
ok(js.indexOf('완전 정복') >= 0 && js.indexOf('LV12_TOTAL') >= 0, 'Lv.12 2,339 완전 정복');
ok(js.indexOf('function renderCollection') >= 0 && js.indexOf('function openCollection') >= 0 && js.indexOf('function drawCollectionThumb') >= 0, '컬렉션 팝업 렌더');
ok(js.indexOf("btnCollection.addEventListener('click', openCollection)") >= 0 && js.indexOf("clearCollection.addEventListener('click', openCollection)") >= 0, '도감 열기: 상단 버튼 · 클리어 화면');
ok(js.indexOf('btnCollection.hidden = !isLv12') >= 0 && js.indexOf('clearCollection.hidden = false') >= 0, 'Lv.12 에서만 도감 버튼 표시');
ok(js.indexOf("clearTitle.textContent = level === 1 ? '튜토리얼 완료!'") >= 0, 'Lv.1 튜토리얼 완료 타이틀');
/* v5.1 다음 퍼즐 자동 전진 */
ok(js.indexOf('nextPuzzleIds') >= 0, 'save.nextPuzzleIds 사용');
ok(js.indexOf('save.nextPuzzleIds[level] = E.nextPuzzleIdOnClear(puzzleId, bankLen)') >= 0, '클리어 즉시 nextPuzzleIds[level] = nextPuzzleIdOnClear(puzzleId, 48)');
ok(js.indexOf('save.nextPuzzleIds[level] = puzzleId') >= 0, 'startLevel 가 현재/다음 퍼즐 번호 저장');
ok(js.indexOf('doOtherPuzzle') < 0 && js.indexOf('(puzzleId + 1) % bankLen') < 0, 'v7: 수동 건너뛰기 함수/순환 제거(doOtherPuzzle · +1 순환 없음)');
ok(html.indexOf('다른 퍼즐') < 0 && html.indexOf('menuOther') < 0 && html.indexOf('clearOther') < 0 && js.indexOf('menuOther') < 0 && js.indexOf('clearOther') < 0, 'v7: 메뉴·클리어 화면·스크립트에 다른 퍼즐 버튼 없음');
ok(/var nextSaved = save\.nextPuzzleIds\[level\]/.test(js) && /var base = \(isFinite\(nextSaved\) && nextSaved >= 0\)/.test(js), 'startLevel 은 nextPuzzleIds[level] 로 다음 퍼즐을 연다');
ok(js.indexOf('nextPuzzleId: save.nextPuzzleIds[level]') >= 0, 'getState.nextPuzzleId 노출');
ok(html.indexOf('튜토리얼') >= 0 && html.indexOf('스와이프') >= 0 && html.indexOf('2,339') >= 0 && html.indexOf('얹') >= 0, '도움말 새 규칙(튜토리얼·스와이프·얹기·2,339) 안내');
ok(html.indexOf('붉은 빗금') < 0 && html.indexOf('겹치는 자리는') < 0 && html.indexOf('빠르게 <b>두 번 탭') < 0, 'v4 겹침 거부·두 번 탭 안내 제거');
ok(html.indexOf('한 번 더 탭') >= 0 && html.indexOf('왼쪽 ↔ 오른쪽') >= 0 && html.indexOf('좌→우·우→좌') >= 0, '도움말 조작 안내(재탭 회전 · 좌우 스와이프 양방향)');

/* v6 히트 테스트 · 선택 기반 조작 배선 */
ok(engSrc.indexOf('function pickPieceAtCell') >= 0 && js.indexOf('E.pickPieceAtCell(') >= 0, 'v6: engine.pickPieceAtCell + script.js 사용');
ok(js.indexOf('function boardCellFromPoint') >= 0 && js.indexOf('function hitTestBoardPiece') >= 0, 'v6: boardCellFromPoint · hitTestBoardPiece 단일 히트 경로');
ok(js.indexOf('Math.floor(x / (r.width / E.COLS))') >= 0 && js.indexOf('Math.floor(y / (r.height / E.ROWS))') >= 0, 'v6: getBoundingClientRect 기준 (col,row) 셀 계산');
ok(js.indexOf('function hitTestTraySlot') >= 0 && js.indexOf('hitTestTraySlot(slot, e.clientX, e.clientY)') >= 0, 'v6: 트레이 조각도 실제 점유 셀 판정');
ok(js.indexOf("closest('.piece.placed')") < 0, 'v6: 보드 조각 DOM(placedEl) 기반 히트 제거 — 좌표→셀 판정만');
ok(css.indexOf('.piece-layer .piece { position: absolute; pointer-events: none; }') >= 0, 'v6 CSS: 보드 안 조각 pointer-events none');
ok(js.indexOf('var TAP_MAX_DIST = 10;') >= 0, 'v6: 짧은 탭 최대 이동 10px');
ok(js.indexOf('if (hit && hit.piece === selected) {') >= 0, 'v6: 선택된 조각 위 터치만 드래그');
ok(js.indexOf('hitPiece: hit ? hit.piece : null') >= 0 && js.indexOf('selectPiece(s.hitPiece);') >= 0, 'v6: 비선택 조각은 짧은 탭일 때만 선택 전환');
ok(js.indexOf('if (!s.fired && !s.moved && s.hitPiece') >= 0, 'v6: 짧은 탭(이동<10px)에서만 선택');
ok(js.indexOf('fireSwipeFlip();   // 선택된 조각이 있을 때만 뒤집기 — 시작한 다른 조각은 건드리지 않음') >= 0, 'v6: 다른 조각 위 스와이프 → 선택 조각만 뒤집기');
ok(js.indexOf('hitTestBoardPiece: hitTestBoardPiece') >= 0 && js.indexOf('pickPieceAtCell: function') >= 0, 'PentominoGame.hitTestBoardPiece · pickPieceAtCell 공개');
ok(html.indexOf('이동(드래그)은 선택된 조각에서만') >= 0 && html.indexOf('화면 어디서든(빈 곳·다른 조각 위 포함)') >= 0, '도움말 v6 조작 안내(선택 후 드래그 · 어디서든 스와이프)');

/* 소리 자동 정지 (2026-12-25 전체 게임 공통 규칙) + v3 BGM */
['visibilitychange', 'pagehide', 'pageshow', 'blur', 'focus', 'suspend', 'resume'].forEach(function (s) {
  ok(snd.indexOf(s) >= 0, 'sound.js ' + s);
});
['master.gain.setValueAtTime(0, ctx.currentTime)', 'master.gain.setValueAtTime(1, ctx.currentTime)',
  'if (!sfxEnabled || !unlocked || !pageActive) return;', "root.document.addEventListener('visibilitychange', onVisibilityChange);",
  "root.addEventListener('pagehide', suspendAudio);", "root.addEventListener('blur', suspendAudio);",
  "root.addEventListener('pointerdown', unlock, true);", "'pentomino.sound.v1'", "'pentomino.sound.v2'",
  'select:', 'pick:', 'place:', 'invalid:', 'rotate:', 'flip:', 'undo:', 'hint:', 'drop:', 'clear:', 'remove:', 'overlap:', 'star:',
  'var BGM_BPM', 'BGM_MELODY', 'BGM_CHORDS', 'bgmPluck', 'bgmPad', 'scheduleBgmStep', 'scheduleBgm', 'startBgm', 'stopBgm',
  'clearInterval(bgmTimer)', 'root.setInterval(scheduleBgm', 'if (!was && bgmEnabled && pageActive) startBgm();',
  'if (bgmEnabled && unlocked && pageActive) startBgm();', 'isBgmOn: function', 'setBgm: setBgm', 'toggleBgm: toggleBgm', 'isBgmRunning: isBgmRunning'].forEach(function (s) {
  ok(snd.indexOf(s) >= 0, 'sound.js ' + s);
});
ok(snd.indexOf('stopBgm();') >= 0 && /suspendAudio[\s\S]*?stopBgm\(\)[\s\S]*?ctx\.suspend\(\)/.test(snd), 'sound.js: 백그라운드 정지 시 BGM 스케줄러 정지 + suspend');
ok(/resumeAudio[\s\S]*?if \(bgmEnabled && unlocked && pageActive\) startBgm\(\)/.test(snd), 'sound.js: 복귀 시 켜 둔 BGM 만 재시작');
ok(!/localStorage[^\n]*pageActive|pageActive[^\n]*localStorage/.test(snd), '소리 자동 정지는 사용자 음소거 설정을 저장하지 않음');
ok(js.indexOf('PentominoSound') >= 0 && js.indexOf("Snd.play('place')") >= 0 && js.indexOf("Snd.play('clear')") >= 0, 'script.js 효과음 호출');

ok(js.indexOf('E.getOverlapCells(') >= 0 && js.indexOf('E.getPieceOverlapCells(') >= 0, 'script.js 겹침 칸 검출 사용(상태·미리보기)');
ok(js.indexOf('E.isValidBoardState') < 0 && js.indexOf('E.isComplete(puzzle, placements)') >= 0, '클리어 판정은 engine.isComplete');
ok(js.indexOf('var ANIM_MS = 180') >= 0 && js.indexOf("cubic-bezier(0.22, 1, 0.36, 1)") >= 0, '회전·뒤집기 180ms cubic-bezier(0.22,1,0.36,1)');
ok(js.indexOf('function animatePieceTransform') >= 0 && js.indexOf('rotate(-90deg)') >= 0, 'FLIP 회전 애니메이션(정방향 -90→0)');
ok(js.indexOf('scaleX(-1)') >= 0, '뒤집기 scaleX(-1) FLIP');
ok(js.indexOf('function tapPiece') >= 0 && js.indexOf('function doRemove') >= 0 && js.indexOf('btnRemove.addEventListener') >= 0, '탭 처리 · 빼기 버튼');
ok(js.indexOf('clearedCounts') >= 0 && js.indexOf("Snd.play('star')") >= 0 && js.indexOf("Snd.play('remove')") >= 0, '누적 클리어 횟수 · 새 별 · 빼기 효과음 호출');
ok(js.indexOf('Snd.isBgmOn') >= 0 && js.indexOf('Snd.setBgm') >= 0 && js.indexOf('Snd.setSfx') >= 0, 'BGM · 효과음 개별 토글');

/* CSS 팔레트 12색 · 잠금 · v5 floating · 도감/별 카드 */
E.PIECES.forEach(function (p) {
  ok(css.indexOf('.piece[data-piece="' + p + '"] { --c: #') >= 0, 'CSS 팔레트 ' + p);
});
['.piece.locked', '.piece.locked .hatch', '.piece.snap.ok', '.piece.snap.float', '.piece.hint', '.drag-layer',
  '.board.clearing', '.tray-slot.selected', '.clear-card', '.sheet',
  '.piece.placed.selected', '.piece.placed.floating', '.clear-stars', '.cs-star.on', '.cs-star.new', '.clear-starmsg',
  '.lt-stars', '.lt-prog', '.lt-req', '.clear-sub.solution-new', '.coll-card', '.coll-grid', '.coll-thumb', '.coll-item', '.coll-badge'].forEach(function (s) {
  ok(css.indexOf(s) >= 0, 'CSS ' + s);
});
ok(css.indexOf('scale: 1.02') >= 0 && css.indexOf('scale: 1.04') < 0 && css.indexOf('z-index: 6') >= 0, 'CSS floating 확대 1.02 · 높은 z-index (v6: 히트 영역과 시각 불일치 최소화)');
ok(css.indexOf('filter: drop-shadow(0 5px 3.5px') >= 0, 'CSS floating 입체 그림자');
ok(css.indexOf('.piece.snap.warn') < 0 && css.indexOf('.piece.snap.bad') < 0 && css.indexOf('.board.has-overlap') < 0 && css.indexOf('.ov-cell') < 0, 'CSS v4 붉은 겹침 경고 제거');
ok(html.indexOf('id="hatchPat"') >= 0 && html.indexOf('id="insetShade"') < 0 && html.indexOf('<filter') < 0 && html.indexOf('feGaussianBlur') < 0, 'v7 그래픽 수정: SVG <filter id="insetShade">(feGaussianBlur) 제거 — 빗금 패턴만 유지');
ok(css.indexOf('filter: url(#insetShade)') < 0 && css.indexOf('filter: saturate(.62)') < 0, 'v7 고정 조각에서 SVG 필터·saturate CSS 필터 제거');
ok(/\.board \{[^}]*overflow: hidden; isolation: isolate;/.test(css), 'v7 .board overflow: hidden + isolation: isolate — 보드 밖으로 세로 줄무늬가 새지 않게');
ok(/\.piece-layer \{[^}]*overflow: hidden;/.test(css), 'v7 .piece-layer overflow: hidden 클리핑');

/* v7 Lv.1 인터랙티브 튜토리얼 · Lv.12 컬렉션 배선 */
ok(html.indexOf('목표: 조각으로 빈칸 5칸을 채우세요!') >= 0, 'v7 튜토리얼 목표 문구');
ok(js.indexOf("'① 조각을 한 번 탭해서 선택하세요'") >= 0 && js.indexOf("'② 선택된 조각을 한 번 더 탭하면 회전해요'") >= 0 &&
  js.indexOf("'③ 화면을 좌우로 밀면 뒤집혀요 (다른 조각 위도 OK)'") >= 0 && js.indexOf("'④ 선택된 조각을 끌어 빈칸에 넣으면 완성!'") >= 0, 'v7 튜토리얼 4단계 문구');
ok(js.indexOf("'겹치면 위에 얹혀요. 빈칸으로 옮기면 쏙!'") >= 0, 'v7 고정 조각 위 얹힘 힌트 문구');
ok(js.indexOf('function tutorialActive') >= 0 && js.indexOf('level === 1 && !!puzzle && !tutorial.done') >= 0, 'v7 튜토리얼은 level === 1 전용');
ok(js.indexOf('function renderTutorial') >= 0 && js.indexOf('var show = level === 1 && tutorial.visible && !tutorial.done;') >= 0, 'v7 renderTutorial — Lv.1 전용 표시');
ok(js.indexOf('function tutorialOnSelect') >= 0 && js.indexOf('tutorialOnSelect(p);') >= 0 && js.indexOf('function selectPiece') >= 0, 'v7 선택 감지 → 다음 단계');
ok(js.indexOf('function tutorialAfterTransform') >= 0 && js.indexOf("if (animKind === 'rot') tutorialAdvance(Math.max(tutorial.step, 2));") >= 0 && js.indexOf("else if (animKind === 'flip') tutorialAdvance(3);") >= 0, 'v7 회전·뒤집기 감지 → 다음 단계');
ok(js.indexOf('tutorialAfterTransform(animKind);') >= 0, 'v7 applyOrientationChange 회전·뒤집기 감지 후크');
ok(js.indexOf('function tutorialOnClear') >= 0 && js.indexOf('tutorialOnClear();   // v7: Lv.1 클리어 → 튜토리얼 완료(배너 숨김)') >= 0, 'v7 Lv.1 클리어 → 튜토리얼 완료');
ok(js.indexOf('function tutShowFloatingHint') >= 0 && js.indexOf('tutShowFloatingHint();   // v7: Lv.1 고정 조각 위에 얹힘 → 짧은 힌트') >= 0, 'v7 고정 조각 위 얹힘 힌트');
ok(js.indexOf("tutPrev.addEventListener('click', tutorialStepPrev)") >= 0 && js.indexOf("tutNext.addEventListener('click', tutorialStepNext)") >= 0 && js.indexOf("tutClose.addEventListener('click'") >= 0, 'v7/v17 이전·다음·× 버튼 배선');
ok(js.indexOf('function onTopHelp') >= 0 && js.indexOf("btnTopHelp.addEventListener('click', onTopHelp)") >= 0, 'v7 상단 ? 버튼 — 튜토리얼 다시 보기/도움말');
ok(js.indexOf('tut-target') >= 0 && css.indexOf('.tray-slot.tut-target') >= 0 && css.indexOf('@keyframes tutGlowSlot') >= 0 && css.indexOf('@keyframes tutGlowPiece') >= 0, 'v7 대상 조각 하이라이트 펄스 CSS');
ok(js.indexOf('function tutorialReset') >= 0 && (js.match(/tutorialReset\(\);/g) || []).length >= 2, 'v7 퍼즐 로드·되돌리기 때 튜토리얼 초기화');
ok(html.indexOf('class="tut-banner" id="tutBanner"') >= 0, 'v7 컴팩트 튜토리얼 배너 마크업');
ok(css.indexOf('.tut-banner') >= 0 && css.indexOf('.tut-goal') >= 0 && css.indexOf('.tut-next') >= 0 && css.indexOf('.tut-close') >= 0 && css.indexOf('.tut-dots') >= 0, 'v7 튜토리얼 배너 CSS');
/* v7 Lv.12 컬렉션 — 용어 통일 · 메타데이터 · 진행률 바 · 확대 보기 · 레벨 화면 진입 */
ok(html.indexOf('도감') < 0 && js.indexOf('도감') < 0 && html.indexOf('수집 챌린지') < 0, 'v7 용어 통일: 이전 명칭(도감·수집 챌린지) → 컬렉션');
ok(html.indexOf('<h2 id="collTitle">컬렉션</h2>') >= 0 && html.indexOf('>컬렉션 보기</button>') >= 0 && js.indexOf('컬렉션 · ') >= 0 && js.indexOf("LV12_TOTAL.toLocaleString('en-US') + '개'") >= 0, 'v10 컬렉션 용어(모달 · 클리어 버튼 · Lv.12 카드 부제 보드별 총계)');
ok(js.indexOf('새 모양을 컬렉션에 등록했어요! (') >= 0, 'v7 컬렉션 등록 토스트/안내 문구');
ok(js.indexOf('lv12Meta') >= 0 && js.indexOf('lv12Meta[key] = { n: save.lv12Solutions.length, date: todayISO() }') >= 0, 'v7 lv12Meta 발견 순서·등록 날짜 저장');
ok(js.indexOf('function todayISO') >= 0 && js.indexOf("return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());") >= 0, 'v7 YYYY-MM-DD 등록 날짜');
ok(js.indexOf("var metaIn = (o.lv12Meta && typeof o.lv12Meta === 'object') ? o.lv12Meta : {};") >= 0, 'v7 lv12Meta 하위 호환 로드');
ok(html.indexOf('id="levelsCollection"') >= 0 && js.indexOf("levelsCollection.addEventListener('click', openCollection)") >= 0 && js.indexOf("levelsCollection.textContent = '컬렉션 (' + ") >= 0, 'v7 레벨 선택 화면 컬렉션 (N / 2,339) 버튼');
ok(js.indexOf('collectionProgressFill.style.width') >= 0 && js.indexOf("pct.toFixed(1) + '%'") >= 0 && html.indexOf('id="collectionProgress"') >= 0 && html.indexOf('role="progressbar"') >= 0, 'v7 컬렉션 진행률 바 (N / 2,339 · X.X%)');
ok(js.indexOf("item.className = 'coll-item'") >= 0 && js.indexOf("idx.textContent = '#' + (i + 1)") >= 0 && js.indexOf("dt.className = 'coll-date'") >= 0, 'v7 썸네일 카드 #N + 등록 날짜');
ok(js.indexOf('function drawCollectionDetail') >= 0 && js.indexOf('function openCollectionDetail') >= 0 && js.indexOf('function hideCollectionDetail') >= 0, 'v7 썸네일 확대 보기 함수');
ok(js.indexOf("collectionGrid.addEventListener('click', function (e) {") >= 0 && js.indexOf("collectionDetailClose.addEventListener('click', hideCollectionDetail)") >= 0, 'v7 확대 보기 열기/닫기 배선');
ok(js.indexOf("if (screen === 'game' && !puzzle) return;") >= 0, 'v7 레벨 선택 화면에서도 컬렉션 열림');
ok(html.indexOf('Lv.9를 완성하면 나만의 모양이 컬렉션에 등록돼요!') >= 0 && (js.match(/emptyText: 'Lv\.9를 완성하면 나만의 모양이 컬렉션에 등록돼요!'/g) || []).length === 3 && js.indexOf("emptyText: 'Lv.12를 완성하면") < 0, 'v24 컬렉션 빈 상태 안내 — 3보드 모두 Lv.9');
ok(css.indexOf('.coll-progress') >= 0 && css.indexOf('.coll-progress-fill') >= 0 && css.indexOf('.coll-date') >= 0 && css.indexOf('.coll-detail-overlay') >= 0 && css.indexOf('.coll-detail-board') >= 0, 'v7 컬렉션 CSS(진행률·날짜·확대 보기)');
ok(css.indexOf('.coll-item:active') >= 0 && css.indexOf('.ghost-chip.coll-chip-levels') >= 0, 'v7 컬렉션 썸네일 버튼 · 레벨 화면 컬렉션 버튼 CSS');
ok(js.indexOf("clearNext.addEventListener('click', function () { startLevel(level); })") >= 0 && html.indexOf('>다음 퍼즐</button>') >= 0 && html.indexOf('다음 레벨') < 0, 'v7 클리어 화면: 다음 퍼즐(자동 전진된 새 퍼즐) — 다음 레벨 버튼 제거');
ok(css.indexOf('.piece.placed { cursor: grab; touch-action: none; filter: drop-shadow(0 1px 1.2px rgba(40, 25, 8, .38)); z-index: 3; }') >= 0, 'v7 .piece.placed z-index 3 (고정 1 < 바닥 3)');
ok(css.indexOf('.piece.placed.selected, .piece.placed.floating.selected { z-index: 12; }') >= 0 && css.indexOf('z-index: 12;') > css.indexOf('z-index: 6;'), 'v7 선택된 보드 조각 z-index 12 — floating 6 위 · 드래그 레이어 60 아래');
ok(js.indexOf('E.pickPieceAtCell({ puzzle: puzzle, placements: placements, selected: selected }') >= 0 && (js.match(/selected: selected \}/g) || []).length >= 2, 'v7 pickPieceAtCell 호출에 selected 전달 (시각 = 판정)');
ok(engSrc.indexOf('var sel = state.selected;') >= 0 && engSrc.indexOf('if (sel && placements[sel]) {') >= 0, 'v7 engine.pickPieceAtCell selected 최우선 판정');
ok(js.indexOf("clearNext.textContent = '다음 퍼즐'") >= 0 && js.indexOf('clearNext.hidden = true') < 0, 'v7 clearNext 항상 다음 퍼즐');
ok((html.match(/id="clearLevels"/g) || []).length === 1 && html.indexOf('<div class="clear-actions">') >= 0, 'v7 클리어 화면 레벨 목록 버튼 유지');

/* ─────────────────────────────────────────── v10 보드 3종 정적 배선 ── */
ok(html.indexOf('id="boardTabs"') >= 0 && (html.match(/class="board-tab"/g) || []).length === 3, 'v10 HTML 보드 선택 탭 3개');
['6x10', '5x12', '8x8h'].forEach(function (b) {
  ok(html.indexOf('data-board="' + b + '"') >= 0, 'v10 보드 탭 data-board="' + b + '"');
});
ok(html.indexOf('id="boardHoles"') >= 0 && css.indexOf('.board-holes') >= 0 && css.indexOf('.hole-cell') >= 0, 'v10 구멍 칸 레이어(#boardHoles · .hole-cell)');
ok(html.indexOf('id="heroSub"') >= 0 && html.indexOf('id="levelsNote"') >= 0 && html.indexOf('id="collectionSub"') >= 0 && html.indexOf('id="collectionDetailSub"') >= 0, 'v10 보드별 문구 요소 id');
ok(html.indexOf('id="menuBoards"') >= 0 && js.indexOf("menuBoards.addEventListener('click'") >= 0, 'v10 메뉴 보드 선택');
ok(js.indexOf('URLSearchParams') >= 0 && js.indexOf("q.get('board')") >= 0 && js.indexOf('function boardFromUrl') >= 0, 'v10 ?board= URL 라우팅');
ok(js.indexOf('function switchBoard') >= 0 && js.indexOf('function updateBoardUrl') >= 0 && js.indexOf('window.history.replaceState') >= 0, 'v10 보드 전환 · URL 갱신(replaceState)');
ok(js.indexOf('function syncBoardUi') >= 0 && js.indexOf("boardTabs.addEventListener('click'") >= 0, 'v10 보드 탭 클릭 배선');
ok(js.indexOf("window.addEventListener('popstate'") >= 0, 'v10 popstate 보드 라우팅');
ok(js.indexOf('BOARD_BANK_VARS') >= 0 && js.indexOf('PENTOMINO_SOLUTIONS_5X12') >= 0 && js.indexOf('PENTOMINO_SOLUTIONS_8X8H') >= 0, 'v10 보드별 해답 모음 연결');
ok(js.indexOf("function saveKeyFor(id) { return id === '6x10' ? SAVE_KEY : SAVE_KEY + '.' + id; }") >= 0 && js.indexOf('activeSaveKey') >= 0, 'v10 보드별 저장 키 분리(6×10 은 기존 pentomino.save.v1 유지)');
ok(js.indexOf('E.setActiveBoard(boardId)') >= 0 && js.indexOf('E.isValidBoardString(key)') >= 0, 'v10 활성 보드 전환 · 보드별 컬렉션 키 검증');
ok(js.indexOf('function renderBoardHoles') >= 0 && js.indexOf('renderBoardHoles();') >= 0 && js.indexOf('E.BLOCKED.forEach') >= 0, 'v10 구멍 칸 렌더');
ok(js.indexOf('var hx = c % E.COLS, hy = Math.floor(c / E.COLS);') >= 0 && css.indexOf('.coll-hole') >= 0, 'v10 컬렉션 확대 보기 구멍');
ok(css.indexOf('.board-tabs') >= 0 && css.indexOf('.board-tab[aria-selected="true"]') >= 0, 'v10 보드 탭 CSS');
ok(js.indexOf('boardId: boardId') >= 0 && js.indexOf('boardBlocked: E.BLOCKED') >= 0 && js.indexOf('boardTotal: LV12_TOTAL') >= 0, 'v10 getState 보드 정보 노출');
ok(js.indexOf('getBoardId: function') >= 0 && js.indexOf('switchBoard: switchBoard') >= 0, 'v10 PentominoGame.getBoardId · switchBoard 공개');
ok(js.indexOf('var maxCs = Math.min(66, Math.floor((Math.min(vw, 480) - 22) / E.COLS));') >= 0, 'v10 보드별 열 수로 cellSize 동적 계산(5×12·8×8 맞춤)');
ok(js.indexOf('boardCols: E.COLS') >= 0 && js.indexOf('boardRows: E.ROWS') >= 0 && js.indexOf('boardCells: E.CELLS') >= 0, 'v10 getState 보드 크기 노출');
ok(html.indexOf('보드 3종') >= 0 && html.indexOf('1,010') >= 0 && html.indexOf('65개') >= 0, 'v10 도움말·문구 보드 3종 안내');
ok(html.indexOf('8×8 가운데 2×2 구멍') >= 0 && js.indexOf('8×8 가운데 2×2 구멍') >= 0, 'v10 8×8 가운데 2×2 구멍 표기');
ok(js.indexOf('boardId: boardId') >= 0 && /version: 24,/.test(js), 'v24 버전 24');
ok(engSrc.indexOf('BOARD_CONFIGS') >= 0 && engSrc.indexOf("blocked: [27, 28, 35, 36]") >= 0 && engSrc.indexOf("sym: 'D4'") >= 0, 'v10 engine 보드 설정 3종 · 8×8h 구멍 27,28,35,36 · D4');
ok(engSrc.indexOf("id: '5x12'") >= 0 && engSrc.indexOf('total: 1010') >= 0 && engSrc.indexOf('total: 65') >= 0 && engSrc.indexOf('total: 2339') >= 0, 'v10 engine 보드별 고유 해답 수(2,339 / 1,010 / 65)');
ok(engSrc.indexOf('function getBoard') >= 0 && engSrc.indexOf('function setActiveBoard') >= 0 && engSrc.indexOf('function makeBoard') >= 0, 'v10 engine 보드 팩토리·라우팅');

group('5l. v11 연결선 후보 — 출구 1칸 병합 · 5칸 초과/0출구 불가능 · 후보 알파벳');
(function () {
  var B6 = E.getBoard('6x10');
  function synth(emptyCells, missingNames) {
    var inEmpty = {};
    emptyCells.forEach(function (c) { inEmpty[c] = 1; });
    var lockedCells = [];
    for (var c = 0; c < 60; c++) if (!inEmpty[c]) lockedCells.push(c);
    return { missing: missingNames.slice(), locked: [{ piece: 'F', cells: lockedCells }] };
  }
  var xCells = SOL[0].X, iCells = SOL[0].I;
  /* X 모양 빈칸: 조각 4개(출구 1칸)가 중심으로 합쳐져 5칸 한 그룹 · 후보 X 하나 */
  var ccX = B6.connectionCandidates(synth(xCells, ['X']), {});
  eq(ccX.groups.length, 1, 'v11 후보 X 빈칸 → 그룹 1개');
  eq(ccX.groups[0].size, 5, 'v11 후보 X 빈칸 그룹 5칸');
  eq(ccX.groups[0].exits, 0, 'v11 후보 X 빈칸 출구 0');
  eq(ccX.groups[0].candidates.join(''), 'X', 'v11 후보 X 빈칸 → 후보 X 하나');
  ok(ccX.groups[0].impossible === false && ccX.impossible === false, 'v11 후보 1개 → 불가능 아님');
  /* X 모양 빈칸인데 남은 조각이 I 뿐 → 후보 0개 빨간 불가능 */
  var cc0 = B6.connectionCandidates(synth(xCells, ['I']), {});
  eq(cc0.groups[0].candidates.length, 0, 'v11 후보 0개');
  ok(cc0.groups[0].impossible === true && cc0.impossible === true, 'v11 후보 0개 → 불가능');
  /* 일자 5칸: I 남음 · X 남음 → 후보 I 하나 (X는 일자 모양을 덮지 못한다) */
  var ccI = B6.connectionCandidates(synth(iCells, ['I', 'X']), {});
  eq(ccI.groups.length, 1, 'v11 후보 일자 그룹 1개');
  eq(ccI.groups[0].candidates.join(''), 'I', 'v11 후보 일자 5칸 → 후보 I');
  /* 합친 그룹이 5칸 초과 → 불가능: 빈칸 [0,1,2,3,4,6] (출구 1칸 병합 반복 → 6칸) */
  var ccBig = B6.connectionCandidates(synth([0, 1, 2, 3, 4, 6], ['I', 'L']), {});
  eq(ccBig.groups.length, 1, 'v11 후보 6칸 병합 그룹 1개');
  eq(ccBig.groups[0].size, 6, 'v11 후보 병합 결과 6칸');
  ok(ccBig.groups[0].size > 5 && ccBig.groups[0].impossible === true && ccBig.impossible === true, 'v11 후보 합친 그룹 5칸 초과 → 불가능');
  /* 5칸 미만인데 출구 0개 → 불가능: 빈칸 2칸 */
  var ccSmall = B6.connectionCandidates(synth([0, 1], ['I']), {});
  ok(ccSmall.groups[0].size === 2 && ccSmall.groups[0].exits === 0 && ccSmall.groups[0].impossible === true, 'v11 후보 5칸 미만 출구 0 → 불가능');
  /* 실제 퍼즐 불변성: 3보드 × Lv.1~12 (pid 0) — 그룹 합 = 빈칸 수 · 구멍 없음 · 후보는 남은 조각만 */
  [['6x10', B6, SOL], ['5x12', E.getBoard('5x12'), SOL5], ['8x8h', E.getBoard('8x8h'), SOL8]].forEach(function (t) {
    var bid = t[0], B = t[1], bank = t[2];
    for (var lv = 1; lv <= 12; lv++) {
      var pz = B.generatePuzzle(lv, 0, bank);
      var cc = B.connectionCandidates(pz, {});
      var holeSet = {};
      pz.holes.forEach(function (c) { holeSet[c] = 1; });
      var sum = 0, blockedHit = 0, candBad = 0;
      cc.groups.forEach(function (g) {
        sum += g.size;
        g.cells.forEach(function (c) { if (!holeSet[c] || B.blocked.indexOf(c) >= 0) blockedHit++; });
        g.candidates.forEach(function (p) { if (pz.missing.indexOf(p) < 0) candBad++; });
      });
      eq(sum, pz.holes.length, 'v11 후보 ' + bid + ' Lv.' + lv + ' 그룹 합 = 빈칸 수');
      eq(blockedHit, 0, 'v11 후보 ' + bid + ' Lv.' + lv + ' 그룹은 빈칸·구멍 밖만');
      eq(candBad, 0, 'v11 후보 ' + bid + ' Lv.' + lv + ' 후보는 남은 조각만');
      ok(cc.groups.length > 0, 'v11 후보 ' + bid + ' Lv.' + lv + ' 그룹 존재');
    }
  });
})();

group('5m. v11 조각별 남은 자리 수 — 유효 배치 계수 · 해답 배치 포함 · 5의 배수 구역 유지');
(function () {
  var B6 = E.getBoard('6x10');
  function synth(emptyCells, missingNames) {
    var inEmpty = {};
    emptyCells.forEach(function (c) { inEmpty[c] = 1; });
    var lockedCells = [];
    for (var c = 0; c < 60; c++) if (!inEmpty[c]) lockedCells.push(c);
    return { missing: missingNames.slice(), locked: [{ piece: 'F', cells: lockedCells }] };
  }
  var xCells = SOL[0].X, iCells = SOL[0].I;
  /* X 모양 빈칸 · X 남음 → X 를 놓는 자리 1개 */
  var pcX = B6.piecePlacementCounts(synth(xCells, ['X']), {});
  eq(pcX.counts.X, 1, 'v11 자리수 X 모양 → X 1자리');
  eq(pcX.total, 1, 'v11 자리수 X 모양 전체 1');
  /* X 모양 + 일자 5칸 두 구역 · X·I 남음 → 각각 1자리 */
  var both = xCells.concat(iCells);
  var pcBoth = B6.piecePlacementCounts(synth(both, ['X', 'I']), {});
  eq(pcBoth.counts.X, 1, 'v11 자리수 두 구역 → X 1');
  eq(pcBoth.counts.I, 1, 'v11 자리수 두 구역 → I 1');
  eq(pcBoth.total, 2, 'v11 자리수 두 구역 전체 2');
  /* 유효 배치는 남은 조각 · 빈칸만 · 서로 다른 덮는 칸 집합(중복 없음) */
  var vl = B6.validPlacementList(synth(both, ['X', 'I']), {});
  var seen = {};
  var dup = 0, badCell = 0, badPiece = 0;
  vl.list.forEach(function (rec) {
    var k = rec.piece + ':' + rec.cells.join(',');
    if (seen[k]) dup++;
    seen[k] = 1;
    if (rec.cells.length !== 5) badCell++;
    if (both.indexOf(rec.cells[0]) < 0) badCell++;
    if (rec.piece !== 'X' && rec.piece !== 'I') badPiece++;
  });
  eq(dup, 0, 'v11 자리수 유효 배치 덮는 칸 집합 중복 없음');
  eq(badCell, 0, 'v11 자리수 유효 배치 칸 검증');
  eq(badPiece, 0, 'v11 자리수 유효 배치 조각 검증');
  eq(vl.list.length, vl.counts.X + vl.counts.I, 'v11 자리수 counts 합 = list 길이');
  /* 실제 퍼즐: 빈 판에서 모든 남은 조각은 해답 배치가 유효하므로 최소 1자리 (3보드 × Lv.1~6) */
  [['6x10', B6, SOL], ['5x12', E.getBoard('5x12'), SOL5], ['8x8h', E.getBoard('8x8h'), SOL8]].forEach(function (t) {
    var bid = t[0], B = t[1], bank = t[2];
    for (var lv = 1; lv <= 6; lv++) {
      var pz = B.generatePuzzle(lv, 0, bank);
      var pc = B.piecePlacementCounts(pz, {});
      var zero = [];
      pz.missing.forEach(function (p) { if (!(pc.counts[p] >= 1)) zero.push(p); });
      eq(zero.length, 0, 'v11 자리수 ' + bid + ' Lv.' + lv + ' 남은 조각 모두 >=1 (' + zero.join(',') + ')');
      eq(Object.keys(pc.counts).length, pz.missing.length, 'v11 자리수 ' + bid + ' Lv.' + lv + ' 남은 조각만');
    }
  });
  /* Lv.12 6×10 빈 보드: 12조각 모두 자리 있음 · X 가 가장 적다(대칭 1방향) */
  var pz12 = B6.generatePuzzle(12, 0, SOL);
  var pc12 = B6.piecePlacementCounts(pz12, {});
  var zeros12 = 0, minP = '', minC = 1e9;
  E.PIECES.forEach(function (p) { if (!(pc12.counts[p] > 0)) zeros12++; if (pc12.counts[p] < minC) { minC = pc12.counts[p]; minP = p; } });
  eq(zeros12, 0, 'v11 자리수 Lv.12 빈 보드 12조각 모두 > 0');
  eq(minP, 'X', 'v11 자리수 Lv.12 빈 보드 최소 자리 조각은 X');
  /* 완전한 해답대로 놓으면 남은 조각 0 · counts 빈 객체 */
  var solPlacements = {};
  pz12.missing.forEach(function (p) {
    var sp = B6.solutionPlacementOf(pz12, p);
    solPlacements[p] = { o: sp.o, x: sp.x, y: sp.y };
  });
  var pcDone = B6.piecePlacementCounts(pz12, solPlacements);
  eq(Object.keys(pcDone.counts).length, 0, 'v11 자리수 다 놓으면 남은 조각 없음');
  eq(pcDone.total, 0, 'v11 자리수 다 놓으면 자리 0');
  /* 해답 배치대로 한 조각 놓으면: 놓은 조각은 빠지고 남은 조각은 여전히 >=1 (Lv.6) */
  var pz6 = B6.generatePuzzle(6, 0, SOL);
  var partial = {};
  var firstP = pz6.missing[0];
  var sp6 = B6.solutionPlacementOf(pz6, firstP);
  partial[firstP] = { o: sp6.o, x: sp6.x, y: sp6.y };
  var pc6 = B6.piecePlacementCounts(pz6, partial);
  ok(!(firstP in pc6.counts), 'v11 자리수 놓은 조각은 counts 에서 빠짐');
  var zero6 = 0;
  for (var i = 1; i < pz6.missing.length; i++) if (!(pc6.counts[pz6.missing[i]] >= 1)) zero6++;
  eq(zero6, 0, 'v11 자리수 해답 배치 후 남은 조각 모두 >=1');
})();

group('5n. v11 아직 풀 수 있나? — canSolve (풀 수 있음 / 없음 / 시간 초과 · 해답 비공개)');
(function () {
  var B6 = E.getBoard('6x10');
  function synth(emptyCells, missingNames) {
    var inEmpty = {};
    emptyCells.forEach(function (c) { inEmpty[c] = 1; });
    var lockedCells = [];
    for (var c = 0; c < 60; c++) if (!inEmpty[c]) lockedCells.push(c);
    return { missing: missingNames.slice(), locked: [{ piece: 'F', cells: lockedCells }] };
  }
  /* 생성된 퍼즐 Lv.1~6 (3보드 · pid 0,1) 빈 판 → 풀 수 있음 */
  [['6x10', B6, SOL], ['5x12', E.getBoard('5x12'), SOL5], ['8x8h', E.getBoard('8x8h'), SOL8]].forEach(function (t) {
    var bid = t[0], B = t[1], bank = t[2];
    for (var lv = 1; lv <= 6; lv++) {
      for (var pid = 0; pid < 2; pid++) {
        var pz = B.generatePuzzle(lv, pid, bank);
        var res = B.canSolve(pz, {}, { maxNodes: 80000 });
        eq(res.status, 'solvable', 'v11 canSolve ' + bid + ' Lv.' + lv + ' P' + pid + ' 풀 수 있음');
        ok(res.nodes >= 1 && res.nodes <= 80000, 'v11 canSolve ' + bid + ' Lv.' + lv + ' P' + pid + ' 노드 수 범위');
      }
    }
  });
  /* 해답 위치는 돌려주지 않는다 — 결과 키는 status·nodes·maxNodes·remainingCount 뿐 */
  var pz4 = B6.generatePuzzle(4, 0, SOL);
  var res4 = B6.canSolve(pz4, {});
  var keys = Object.keys(res4).sort().join(',');
  eq(keys, 'maxNodes,nodes,remainingCount,status', 'v11 canSolve 결과 키(해답·위치 없음)');
  ok(!/cells|placements|solution|\[\[/.test(JSON.stringify(res4)), 'v11 canSolve 결과에 해답 위치 없음');
  /* 해답대로 한 조각 놓은 상태 → 여전히 풀 수 있음 · 남은 조각 하나 줄어듦 */
  var sp = B6.solutionPlacementOf(pz4, pz4.missing[0]);
  var placed = {};
  placed[pz4.missing[0]] = { o: sp.o, x: sp.x, y: sp.y };
  var resPlaced = B6.canSolve(pz4, placed);
  eq(resPlaced.status, 'solvable', 'v11 canSolve 해답 배치 후 풀 수 있음');
  eq(resPlaced.remainingCount, pz4.missing.length - 1, 'v11 canSolve 놓은 조각 제외');
  /* 풀 수 없는 합성 상태: 빈칸이 일자 5칸인데 남은 조각이 X 뿐 */
  var iCells = SOL[0].I;
  var resUn = B6.canSolve(synth(iCells, ['X']), {});
  eq(resUn.status, 'unsolvable', 'v11 canSolve X 로 일자 5칸 못 덮음 → 풀 수 없음');
  ok(resUn.nodes <= 3, 'v11 canSolve 불가능은 빠르게 판정');
  /* 노드 상한: Lv.12 빈 보드 + maxNodes 5 → 해답은 최소 12단계라 반드시 시간 초과 */
  var pz12 = B6.generatePuzzle(12, 0, SOL);
  var resTo = B6.canSolve(pz12, {}, { maxNodes: 5 });
  eq(resTo.status, 'timeout', 'v11 canSolve maxNodes 5 → 시간 초과');
  ok(resTo.nodes === 5 && resTo.maxNodes === 5, 'v11 canSolve 노드 상한 준수');
  /* 기본 상한으로는 Lv.12 빈 보드도 정상 반환 */
  ok(['solvable', 'timeout'].indexOf(B6.canSolve(pz12, {}, { maxNodes: 80000 }).status) >= 0, 'v11 canSolve 기본 상한 정상 반환');
  /* 위에 얹힌(floating) 조각 상태에서도 크래시 없이 안전 · 얹힌 조각은 남은 조각으로 취급 */
  var pz2 = B6.generatePuzzle(2, 0, SOL);
  var fp = B6.placeAny(pz2, {}, pz2.missing[0], 0, 0, 0);
  var fl = B6.floatingPieces(pz2, fp);
  ok(fl.length === 1, 'v11 floating 상태: 얹힌 조각 1개');
  var resF = B6.canSolve(pz2, fp, { maxNodes: 80000 });
  ok(['solvable', 'unsolvable', 'timeout'].indexOf(resF.status) >= 0, 'v11 canSolve floating 상태 안전');
  var ccF = B6.connectionCandidates(pz2, fp);
  ok(ccF.floating.length === 1 && ccF.groups.length >= 1, 'v11 후보 floating 상태 안전(점유에서 제외)');
  var pcF = B6.piecePlacementCounts(pz2, fp);
  ok(pcF.floating.length === 1 && (pcF.counts[pz2.missing[0]] >= 1), 'v11 자리수 floating 조각은 남은 조각으로 계산');
  /* placements 원본 불변 */
  var before = JSON.stringify(fp);
  B6.connectionCandidates(pz2, fp); B6.piecePlacementCounts(pz2, fp); B6.canSolve(pz2, fp, { maxNodes: 100 });
  eq(JSON.stringify(fp), before, 'v11 보조기능 계산은 placements 를 바꾸지 않음');
})();

/* ─────────────────────────────────────────── v14 보조기능 3버튼 정적 배선 ── */
group('6b. v14 보조기능 3버튼 정적 배선 · UI');
['helperBar', 'helperLayer', 'helperStatus', 'btnHelpCand', 'btnHelpSolve', 'btnHint'].forEach(function (id) {
  ok(html.indexOf('id="' + id + '"') >= 0, 'v14 index.html #' + id);
});
ok(html.indexOf('btnHelpCounts') < 0 && html.indexOf('>자릿수</button>') < 0 && html.indexOf('자릿수') < 0, 'v14 자릿수 버튼·설명 문구 삭제 (index.html)');
['boardChecker', 'btnHelpParity', 'btnCheckMark', 'btnCheckRestore', 'btnCheckClear'].forEach(function (id) {
  ok(html.indexOf('id="' + id + '"') < 0, 'v12 삭제된 UI #' + id + ' 없음');
});
ok(html.indexOf('>흑백</button>') < 0 && html.indexOf('? 찍기') < 0 && html.indexOf('>복귀</button>') < 0 && html.indexOf('>지우기</button>') < 0, 'v12 흑백 · 체크포인트 버튼 문구 없음');
ok(html.indexOf('id="btnHelpCand" aria-pressed="false"') >= 0 && html.indexOf('>후보 100</button>') >= 0 && html.indexOf('>자릿수</button>') < 0 && html.indexOf('자리수</button>') < 0, 'v18 보조기능 토글 버튼(후보 · 보유량 표시)');
ok(html.indexOf('>풀 수 있나? 100</button>') >= 0 && html.indexOf('풀 수 있나? (') < 0, 'v18 풀 수 있나? 버튼 (보유량 표시 · (3) 카운터 없음)');
ok(/id="btnHint"[^>]*>정답 1개 100<\/button>/.test(html) && html.indexOf('aria-label="정답 1개 보기"') >= 0, 'v18 정답 1개 버튼 (보유량 표시 · 기존 힌트 버튼을 보조 바에)');
(function () {
  var bar = html.slice(html.indexOf('id="helperBar"'), html.indexOf('<div class="helper-status"'));
  var barBtns = (bar.match(/<button /g) || []).length;
  eq(barBtns, 3, 'v14 보조기능 바 버튼 3개');
  ok(bar.indexOf('btnHelpCand') >= 0 && bar.indexOf('btnHelpSolve') >= 0 && bar.indexOf('btnHint') >= 0 && bar.indexOf('btnHelpCounts') < 0, 'v14 보조기능 바 3버튼 구성(후보 · 풀 수 있나? · 정답 1개 · 자릿수 없음)');
  ok(bar.indexOf('>후보 100</button>') < bar.indexOf('>풀 수 있나? 100</button>') && bar.indexOf('>풀 수 있나? 100</button>') < bar.indexOf('>정답 1개 100</button>'), 'v15 보조기능 바 순서: 후보 → 풀 수 있나? → 정답 1개');
  ok(bar.indexOf('<span class="helper-sep"') < 0, 'v12 구분선(helper-sep) 없음');
  var ctl = html.slice(html.indexOf('id="controls"'), html.indexOf('id="tray"'));
  var ctlBtns = (ctl.match(/<button /g) || []).length;
  eq(ctlBtns, 4, 'v12 컨트롤 행 4버튼(회전 · 뒤집기 · 빼기 · 되돌리기)');
  ok(ctl.indexOf('btnHint') < 0 && ctl.indexOf('힌트') < 0, 'v12 컨트롤 행에 중복 힌트 버튼 없음');
})();
ok(html.indexOf('id="helperStatus" role="status"') >= 0, 'v11 helperStatus 상태 줄');
ok(html.indexOf('board-checker') < 0 && css.indexOf('.board-checker') < 0 && css.indexOf('.parity-badge') < 0 && css.indexOf('.chk-cell') < 0 && css.indexOf('.helper-sep') < 0, 'v12 흑백 체커판 · 뱃지 · 구분선 UI/CSS 삭제');
ok(js.indexOf('checkerboardParity') < 0 && js.indexOf('renderBoardChecker') < 0 && js.indexOf('clampParityBadges') < 0 && js.indexOf('btnHelpParity') < 0 && js.indexOf('checkpoint') < 0 && js.indexOf('Checkpoint') < 0 && js.indexOf('chapterStorageKey') < 0, 'v12 script.js 흑백 · 체크포인트 코드 삭제');
ok(engSrc.indexOf('function checkerboardParity') < 0 && engSrc.indexOf('checkerboardParity') < 0 && !E.checkerboardParity, 'v12 engine checkerboardParity 삭제');
ok(engSrc.indexOf('function connectionCandidates') >= 0 && engSrc.indexOf('function canSolve') >= 0 && engSrc.indexOf('function validPlacementList') >= 0, 'v14 engine 순수 함수(후보 · 풀 수 있나?)');
ok(engSrc.indexOf('function piecePlacementCounts') >= 0 && engSrc.indexOf("'validPlacementList', 'piecePlacementCounts', 'connectionCandidates', 'canSolve'") >= 0, 'v14 engine piecePlacementCounts 순수 함수는 유지(엔진 API 호환 · UI 미사용)');
ok(engSrc.indexOf("'validPlacementList', 'piecePlacementCounts', 'connectionCandidates', 'canSolve'") >= 0, 'v11 engine API · 활성 보드 위임 등록');
ok(js.indexOf('E.connectionCandidates(puzzle, placements)') >= 0 && js.indexOf('E.canSolve(puzzle, placements, { maxNodes: SOLVE_MAX_NODES })') >= 0 && js.indexOf('piecePlacementCounts') < 0, 'v14 script.js 보조기능 엔진 호출 — 후보 · 풀 수 있나?만 (자릿수 호출 없음)');
ok(js.indexOf('SOLVE_QUOTA') < 0 && js.indexOf('SOLVE_MAX_NODES = 80000') >= 0, 'v12 풀 수 있나? 횟수 제한 해제(SOLVE_QUOTA 없음) · 노드 상한 80000 유지');
ok(js.indexOf('solveState = { key: puzzle.key, result: null }') >= 0 && js.indexOf('solveState = { key: null, result: null }') >= 0 && js.indexOf('solveState.left') < 0, 'v12 solveState 에 남은 횟수 없음 — 새 퍼즐 · 전환 · 다시 풀기에서 결과만 초기화');
ok(js.indexOf('판이 너무 비어 있어요') >= 0 && js.indexOf('아직 풀 수 있어요 ✓') >= 0 && js.indexOf('지금 배치로는 풀 수 없어요 ✕') >= 0, 'v12 풀 수 있나? 결과 문구 3종(시간 초과 포함)');
ok(js.indexOf("btnHelpSolve.textContent = '풀 수 있나? ' + quests.wallet.solve") >= 0 && js.indexOf("'풀 수 있나? (' +") < 0, 'v18 풀 수 있나? 버튼 라벨 = 보유량 표시');
ok(js.indexOf('btnHelpSolve.disabled = !puzzle || cleared;') >= 0 && js.indexOf('btnHelpSolve.disabled = !puzzle || cleared || left <= 0') < 0, 'v12 풀 수 있나? 버튼은 퍼즐이 있고 미완성일 때 항상 활성(횟수 소진 비활성 없음)');
ok(js.indexOf('질문 횟수를 다 썼어요') < 0, 'v12 횟수 소진 안내 없음');
var allG = (js.match(/가능/g) || []).length, impG = (js.match(/불가능/g) || []).length;
var allH = (html.match(/가능/g) || []).length, impH = (html.match(/불가능/g) || []).length;
ok(allG === impG && allH === impH, 'v11 보조기능 문구에 "가능" 판정 없음(불가능 경고만)');
ok(js.indexOf('function renderHelperOverlay') >= 0 && js.indexOf('function ensureHelperCache') >= 0 && js.indexOf('function helperSignature') >= 0 && js.indexOf('function toggleHelper') >= 0, 'v11 script.js 보조 레이어 · 캐시 · 토글');
ok(js.indexOf('g.candidates.length > 3') >= 0 && js.indexOf("g.candidates.length === 0 ? '✕' : g.candidates.join('')") >= 0 && js.indexOf("g.candidates.length === 1 ? ' one'") >= 0, 'v11 후보 3개 이하만 표시 · 0개 ✕ · 1개 강조');
ok(js.indexOf('rc-badge') < 0 && js.indexOf('rc-0') < 0 && js.indexOf('rc-1') < 0 && js.indexOf('rc-one') < 0 && js.indexOf('rc-zero') < 0 && js.indexOf('helpState.counts') < 0 && js.indexOf('btnHelpCounts') < 0 && js.indexOf('helpCache.counts') < 0, 'v14 script.js 자릿수 배지 · 상태 · 토글 코드 삭제');
ok(js.indexOf("겹쳐 놓은 조각 ' + fl + '개는 계산에서 뺐어요") >= 0, 'v11 겹침 상태 안내');
ok(js.indexOf('btnHelpCand.addEventListener') >= 0 && js.indexOf('btnHelpCounts') < 0 && js.indexOf('btnHelpSolve.addEventListener') >= 0 && js.indexOf("btnHint.addEventListener('click', doHint)") >= 0, 'v14 보조기능 버튼 이벤트 배선 (후보 · 풀 수 있나? · 정답 1개)');
ok(js.indexOf('function doHint') >= 0 && js.indexOf("toast('정답 1개: ' + next + ' 조각 자리')") >= 0, 'v12 정답 1개(doHint) 동작 · 토스트');
ok(js.indexOf('helpers: {') >= 0 && js.indexOf('candidatesRemaining: candRemaining()') >= 0 && js.indexOf('candidates: helpState.candidates') >= 0 && js.indexOf('counts: helpState.counts') < 0 && js.indexOf('parity:') < 0 && js.indexOf('checkpoint:') < 0, 'v18 getState.helpers 노출 (후보 · 남은 초 · usedThisPuzzle · counts 없음)');
ok(js.indexOf('helperAnalysis: function') >= 0 && js.indexOf('canSolveNow: function') >= 0 && js.indexOf('return { conn: E.connectionCandidates(puzzle, placements) };') >= 0 && js.indexOf('counts: E.piecePlacementCounts') < 0, 'v14 PentominoGame.helperAnalysis(후보만) · canSolveNow 공개');
['.helper-bar', '.helper-chip', '.helper-layer', '.cand-cell', '.cand-badge'].forEach(function (s) {
  ok(css.indexOf(s) >= 0, 'v11/v12 CSS ' + s);
});
['.rc-badge', '.tray-slot.rc-one', '.tray-slot.rc-zero', '@keyframes rcPulse'].forEach(function (s) {
  ok(css.indexOf(s) < 0, 'v14 자릿수 배지 CSS 삭제 ' + s);
});
ok(html.indexOf('보조기능 · 상점 · 퀘스트 (3보드 공통)') >= 0 && html.indexOf('<b>후보</b>') >= 0 && html.indexOf('<b>자릿수</b>') < 0 && html.indexOf('<b>풀 수 있나?</b>') >= 0 && html.indexOf('<b>정답 1개</b>') >= 0, 'v18 도움말 보조기능 3개 안내(보석 · 상점 · 퀘스트 · 30초 제한)');
ok(html.indexOf('흑백') < 0 && html.indexOf('X 필수') < 0 && html.indexOf('? 찍기') < 0 && html.indexOf('복귀') < 0, 'v12 도움말에 흑백 · 체크포인트 표현 없음');
ok(html.indexOf('퍼즐마다 3회') < 0 && html.indexOf('퍼즐당 3회') < 0 && html.indexOf('(3)') < 0 && html.indexOf('횟수 차감') < 0, 'v12 버튼·도움말에 횟수 제한(3회 · 차감) 표현 없음');
ok(html.indexOf('?v=24') >= 0 && !/\?v=23/.test(html) && !/\?v=22/.test(html) && !/\?v=21/.test(html) && !/\?v=20/.test(html) && !/\?v=19/.test(html) && !/\?v=18/.test(html) && !/\?v=17/.test(html) && !/\?v=16/.test(html) && !/\?v=14/.test(html) && !/\?v=13/.test(html) && !/\?v=12/.test(html) && !/\?v=11/.test(html) && !/\?v=10/.test(html), 'v24 캐시 쿼리 ?v=24 (v10~v23 없음)');
/* v12 트레이: 슬롯 상자 전체 터치 인식 · 보드별 동적 스케일 */
ok(js.indexOf('function hitTestTraySlot(slot, clientX, clientY) {\n    if (!slot) return null;\n    var piece = slot.getAttribute(\'data-piece\');') >= 0 && js.indexOf('or.cells[i][0] === col') < 0, 'v12 트레이 슬롯은 상자 전체 인정 (셀 단위 빈 모서리 거부 제거)');
ok(js.indexOf('function nearestTraySlotAt') >= 0 && js.indexOf('nearestTraySlotAt(e.clientX, e.clientY)') >= 0 && js.indexOf('TRAY_SLOT_GRAB_GAP = 18') >= 0, 'v12 슬롯 바로 바깥 빈틈도 가장 가까운 슬롯으로 (18px)');
ok(js.indexOf('function trayFitsAt') >= 0 && js.indexOf('function fitTrayScale') >= 0 && js.indexOf('TRAY_MAX_RATIO = 0.9') >= 0 && js.indexOf('TRAY_MIN_RATIO = 0.34') >= 0 && js.indexOf('TRAY_MIN_TCS = 12') >= 0, 'v12 트레이 동적 스케일 (trayFitsAt · fitTrayScale · 상한 cs×0.9 · 하한 비율 0.34)');
ok(js.indexOf('Math.floor(cs * TRAY_MAX_RATIO)') >= 0 && js.indexOf('var mid = (a + b + 1) >> 1;') >= 0, 'v12 이분 탐색으로 가장 큰 tcs 선택');
ok(js.indexOf('function refitTrayIfNeeded') >= 0 && js.indexOf('refitTrayIfNeeded();') >= 0 && js.indexOf("if (!puzzle || screen !== 'game' || drag || cleared) return;") >= 0, 'v12 남은 조각 변화 시 트레이 재스케일 (드래그 중 스킵)');
ok(js.indexOf("screenGame.style.setProperty('--tcs', tcs + 'px')") >= 0 && css.indexOf('--tcs: 15px') >= 0, 'v12 --tcs CSS 변수');
ok(css.indexOf('padding: clamp(5px, calc(var(--tcs) * 0.36), 14px)') >= 0 && css.indexOf('min-width: 44px; min-height: 44px;') >= 0, 'v12 슬롯 최소 44px · tcs 비례 패딩');
ok(css.indexOf('min-width: clamp(17px') < 0 && css.indexOf('.tray-slot { position: relative; }') < 0, 'v14 자릿수 배지 tcs 비례·슬롯 relative 제거');
ok(js.indexOf('trayCell: tcs') >= 0, 'v12 getState.trayCell 노출');
/* v14 3버튼 보조 바 한 줄 · v13 트레이 패딩/동적 확대 유지 */
ok(css.indexOf('padding: 12px 8px;') >= 0 && /\.tray \{[^}]*padding: 12px 8px;/.test(css), 'v14 .tray 선택 테두리 여유 패딩 12px 유지');
ok(/\.helper-bar \{[^}]*flex-wrap: nowrap;[^}]*justify-content: center;/.test(css) && css.indexOf('gap: 6px;') >= 0, 'v14 보조 바 3버튼 한 줄(nowrap) 중앙 정렬');
ok(js.indexOf('var l = tr.left + padL, r = tr.right - padR, tp = tr.top + padT, bt = tr.bottom - padB;') >= 0 && js.indexOf('sr.left < l + 0.5 || sr.right > r - 0.5 || sr.top < tp + 0.5 || sr.bottom > bt - 0.5') >= 0 && js.indexOf("querySelectorAll('.rc-badge')") < 0, 'v14 들어가는지 판정 = 슬롯 실제 사각형이 트레이 내용 영역(패딩 제외) 안 (배지 검사 제거)');
ok(js.indexOf('prevHidden !== helperStatus.hidden) refitTrayIfNeeded()') >= 0, 'v13 상태 줄 표시 변화 시 트레이 재스케일 유지');
ok(js.indexOf('return E.pickPieceAtCell({ puzzle: puzzle, placements: placements, selected: selected }, rc.col, rc.row);') >= 0 && js.indexOf('Math.floor(x / (r.width / E.COLS))') >= 0, 'v12 보드 위 셀 단위 히트 판정은 그대로');

/* ─────────────────────────────────────────── v15 도움말 시트 스크롤 정적 배선 ── */
group('6c. v15 도움말 바텀 시트 스크롤 CSS');
ok(/\.sheet \{[^}]*max-height: 85vh;[^}]*max-height: min\(85dvh, 85vh\);[^}]*display: flex;[^}]*flex-direction: column;/.test(css), 'v15 .sheet max-height(85vh fallback → min(85dvh, 85vh)) · flex column');
ok(/\.sheet\.help \.help-list \{[^}]*flex: 1 1 auto;[^}]*min-height: 0;[^}]*overflow-y: auto;[^}]*overscroll-behavior: contain;/.test(css), 'v15 .sheet.help .help-list 만 스크롤 (flex 1 1 auto · min-height 0 · overflow-y auto · overscroll-behavior contain)');
ok(/\.sheet\.help \.help-list \{[^}]*(-webkit-overflow-scrolling: touch;)/.test(css), 'v15 .help-list 모멘텀 스크롤(-webkit-overflow-scrolling: touch)');
ok(/\.sheet-grip \{[^}]*flex-shrink: 0;/.test(css), 'v15 .sheet-grip flex-shrink 0');
ok(/\.sheet-title \{[^}]*flex-shrink: 0;/.test(css), 'v15 .sheet-title flex-shrink 0');
ok(/\.sheet\.help \.btn \{[^}]*flex-shrink: 0;/.test(css), 'v15 #helpClose(.sheet.help .btn) flex-shrink 0');
ok(/\.sheet-backdrop \{[^}]*padding-top: max\(12px, env\(safe-area-inset-top, 0px\)\);/.test(css), 'v15 .sheet-backdrop 상단 최소 여백(12px + safe-area)');
ok(html.indexOf('id="helpClose"') >= 0 && html.indexOf('<ul class="help-list">') >= 0 && html.indexOf('id="helpSheet"') >= 0, 'v15 도움말 시트 구조 유지(helpSheet · help-list · helpClose)');
ok(html.indexOf('id="helpClose" class="btn primary" type="button">닫기</button>') >= 0, 'v15 닫기 버튼 그대로');
ok(html.indexOf('12개의 펜토미노 조각을') >= 0 && html.indexOf('키보드: <b>R</b> 회전') >= 0, 'v15 도움말 첫·마지막 항목 그대로');
ok(html.indexOf('>후보 100</button>') >= 0 && html.indexOf('>풀 수 있나? 100</button>') >= 0 && html.indexOf('>정답 1개 100</button>') >= 0, 'v15 보조 바 3버튼(후보 · 풀 수 있나? · 정답 1개) 유지 · v18 보유량 표시');
ok(js.indexOf("'pentomino.save.v1'") >= 0 && js.indexOf('function saveKeyFor(id) { return id === \'6x10\' ? SAVE_KEY : SAVE_KEY + \'.\' + id; }') >= 0, 'v15 저장 키 변경 없음');

/* ─────────────────────────────────────────── v16 정답 1개(현재 배치 기준) · 트레이 잘림 · 고정 슬롯 크기 ── */
group('6d. v16 solveFromCurrent · 정답 1개 현재 배치 기준 · 트레이 잘림 · 고정 정사각 슬롯');
(function () {
  var B5 = E.getBoard('5x12');
  function C5(x, y) { return y * 5 + x; }
  function cc(list) { return list.map(function (p) { return C5(p[0], p[1]); }).sort(function (a, b) { return a - b; }); }
  /* 사용자 스크린샷 그대로의 5×12 Lv.8: 고정 F,T,V,N + 놓은 L,Z,I,W,X + 남은 P,U,Y
   *  빈칸 15칸: Row0·Row1 전체, Row2 (0..3), Row3 (2) — 해답은 딱 1개 */
  var userPz = {
    missing: ['L', 'Z', 'I', 'W', 'X', 'P', 'U', 'Y'],
    locked: [
      { piece: 'F', cells: cc([[0, 7], [0, 8], [1, 8], [2, 8], [1, 9]]) },
      { piece: 'T', cells: cc([[4, 8], [2, 9], [3, 9], [4, 9], [4, 10]]) },
      { piece: 'V', cells: cc([[0, 9], [0, 10], [0, 11], [1, 11], [2, 11]]) },
      { piece: 'N', cells: cc([[1, 10], [2, 10], [3, 10], [3, 11], [4, 11]]) }
    ]
  };
  var userPlaced = {};
  [['L', [[0, 3], [1, 3], [0, 4], [0, 5], [0, 6]]],
   ['Z', [[3, 3], [1, 4], [2, 4], [3, 4], [1, 5]]],
   ['I', [[4, 2], [4, 3], [4, 4], [4, 5], [4, 6]]],
   ['W', [[2, 5], [3, 5], [1, 6], [2, 6], [1, 7]]],
   ['X', [[3, 6], [2, 7], [3, 7], [4, 7], [3, 8]]]].forEach(function (t) {
    var pl = B5.placementForCells(t[0], cc(t[1]));
    ok(!!pl, 'v16 사용자 배치 ' + t[0] + ' 는 실제 조각 방향');
    userPlaced[t[0]] = { o: pl.o, x: pl.x, y: pl.y };
  });
  var r0 = B5.canSolve(userPz, userPlaced, { maxNodes: 80000 });
  eq(r0.status, 'solvable', 'v16 사용자 상황: 풀 수 있나? solvable');
  eq(r0.remainingCount, 3, 'v16 사용자 상황: 남은 조각 3개(P,U,Y)');
  var res = B5.solveFromCurrent(userPz, userPlaced, { maxNodes: 80000 });
  eq(res.status, 'solvable', 'v16 solveFromCurrent 사용자 상황 solvable');
  ok(Object.keys(res.solution).sort().join(',') === 'P,U,Y', 'v16 solution 키는 남은 조각(P,U,Y)만');
  var expP = cc([[3, 0], [4, 0], [3, 1], [4, 1], [3, 2]]);   /* UUYPP / UYYPP / UUYP. / ..Y.. */
  var expU = cc([[0, 0], [1, 0], [0, 1], [0, 2], [1, 2]]);
  var expY = cc([[2, 0], [1, 1], [2, 1], [2, 2], [2, 3]]);
  eq(JSON.stringify(res.solution.P.cells), JSON.stringify(expP), 'v16 해답 P = (3,0)(4,0)(3,1)(4,1)(3,2)');
  eq(JSON.stringify(res.solution.U.cells), JSON.stringify(expU), 'v16 해답 U = (0,0)(1,0)(0,1)(0,2)(1,2)');
  eq(JSON.stringify(res.solution.Y.cells), JSON.stringify(expY), 'v16 해답 Y = (2,0)(1,1)(2,1)(2,2)(2,3)');
  /* 해답 각 조각은 유효한 방향·위치이고 실제 배치로 클리어 가능 */
  var applied = B5.clonePlacements(userPlaced);
  ['P', 'U', 'Y'].forEach(function (p) {
    var s = res.solution[p];
    var back = B5.placementForCells(p, s.cells);
    ok(!!back && back.o === s.o && back.x === s.x && back.y === s.y, 'v16 solution.' + p + ' (o,x,y) 가 cells 와 일치');
    applied[p] = { o: s.o, x: s.x, y: s.y };
  });
  ok(B5.isComplete(userPz, applied), 'v16 해답대로 놓으면 60칸 완성(isComplete)');
  ok(B5.isValidBoardState(userPz, applied), 'v16 해답 배치는 겹침 없는 유효 상태');
  var r1 = B5.canSolve(userPz, applied, { maxNodes: 80000 });
  eq(r1.status, 'solvable', 'v16 해답 배치 후 canSolve solvable');
  eq(r1.remainingCount, 0, 'v16 해답 배치 후 남은 조각 0');
  /* 고스트가 겹치지 않는다: P·U·Y 해답 15칸은 서로 겹침 0, 원래 놓인 L·Z·I·W·X·고정 4개와도 겹침 0 */
  var seen = {}; var dup = 0;
  ['P', 'U', 'Y'].forEach(function (p) {
    res.solution[p].cells.forEach(function (c) {
      if (seen[c]) dup++;
      seen[c] = 1;
    });
  });
  eq(dup, 0, 'v16 해답 15칸 서로 겹침 0');
  var occAll = B5.occupancy(userPz, userPlaced);
  var clash = 0;
  Object.keys(seen).forEach(function (c) { if (occAll[c]) clash++; });
  eq(clash, 0, 'v16 해답 15칸은 이미 놓인 조각·고정 조각과 겹침 0');
  eq(Object.keys(seen).length, 15, 'v16 해답이 채우는 칸 = 15칸');
  /* 해답은 유일: 빈칸 15칸에 P 를 놓는 모든 자리 중 solvable 은 1개뿐 */
  var emptyCells = [];
  for (var y0 = 0; y0 < 4; y0++) for (var x0 = 0; x0 < 5; x0++) { var c0 = C5(x0, y0); if (!occAll[c0]) emptyCells.push(c0); }
  var solP = 0, unsP = 0, unsExample = null;
  var ORI = E.orientationCount('P');
  for (var o = 0; o < ORI; o++) {
    for (var yy = 0; yy < 12; yy++) for (var xx = 0; xx < 5; xx++) {
      var cs0 = B5.cellsToBoard('P', o, xx, yy);
      if (!cs0) continue;
      var inside = true;
      for (var k = 0; k < 5; k++) if (emptyCells.indexOf(cs0[k]) < 0) { inside = false; break; }
      if (!inside) continue;
      var pzTest = B5.clonePlacements(userPlaced); pzTest.P = { o: o, x: xx, y: yy };
      var rr = B5.solveFromCurrent(userPz, pzTest, { maxNodes: 80000 });
      if (rr.status === 'solvable') solP++; else if (rr.status === 'unsolvable') { unsP++; if (!unsExample) unsExample = { o: o, x: xx, y: yy, res: rr }; }
    }
  }
  eq(solP, 1, 'v16 빈칸 15칸에 P 를 놓는 자리 중 풀 수 있는 곳은 1개(해답 유일)');
  ok(unsP > 0 && !!unsExample, 'v16 P 를 엉뚱한 자리에 놓으면 unsolvable (' + unsP + '곳)');
  eq(unsExample.res.solution, null, 'v16 unsolvable 이면 solution null');
  var keysU = Object.keys(unsExample.res).sort().join(',');
  eq(keysU, 'maxNodes,nodes,remainingCount,solution,status', 'v16 solveFromCurrent 결과 키(status·nodes·maxNodes·remainingCount·solution)');
  /* 원본 해답(puzzle.solution)이 틀려도 solveFromCurrent 는 현재 배치 기준으로 찾는다 */
  var fakePz = { missing: ['P', 'U', 'Y'], locked: userPz.locked, solution: [
    { piece: 'U', cells: cc([[3, 0], [4, 0], [4, 1], [3, 2], [4, 2]]) },
    { piece: 'P', cells: cc([[0, 0], [0, 1], [1, 0], [1, 1], [2, 0]]) },
    { piece: 'Y', cells: cc([[0, 2], [1, 2], [2, 2], [3, 2], [2, 1]]) }
  ] };
  var resFake = B5.solveFromCurrent(fakePz, userPlaced, { maxNodes: 80000 });
  ok(resFake.status === 'solvable' && JSON.stringify(resFake.solution.U.cells) === JSON.stringify(expU), 'v16 solveFromCurrent 는 puzzle.solution 을 무시하고 현재 배치 기준 해답(겹치지 않는 U)');
  /* timeout: 노드 상한이 작으면 timeout · solution null · canSolve 와 동일 규칙 */
  var tiny = B5.solveFromCurrent(userPz, userPlaced, { maxNodes: 1 });
  eq(tiny.status, 'timeout', 'v16 maxNodes 1 → timeout (노드 36개 필요)');
  eq(tiny.solution, null, 'v16 timeout 이면 solution null');
  ok(tiny.nodes === 1 && tiny.maxNodes === 1, 'v16 solveFromCurrent 노드 상한 준수');
  /* canSolve 반환 호환 — 기존 키 그대로, solution 없음 */
  var csKey = Object.keys(B5.canSolve(userPz, userPlaced, { maxNodes: 80000 })).sort().join(',');
  eq(csKey, 'maxNodes,nodes,remainingCount,status', 'v16 canSolve 결과 키 호환(solution 없음)');
  /* floating 은 canSolve 와 동일하게 제외하고 남은 조각으로 계산 */
  var pz8 = B5.generatePuzzle(8, 0, SOL5);
  var fl = {};
  var sp = B5.solutionPlacementOf(pz8, pz8.missing[0]);
  fl[pz8.missing[0]] = { o: sp.o, x: sp.x, y: sp.y };
  var sf = B5.solveFromCurrent(pz8, fl, { maxNodes: 80000 });
  ok(['solvable', 'unsolvable', 'timeout'].indexOf(sf.status) >= 0, 'v16 solveFromCurrent 정상 퍼즐 안전');
  if (sf.status === 'solvable') {
    ok(!(pz8.missing[0] in sf.solution) && Object.keys(sf.solution).length === pz8.missing.length - 1, 'v16 solution 은 남은 조각만 포함');
  }
  /* 3보드 Lv.4 퍼즐에서도 solvable 해답은 반드시 완성으로 이어진다 */
  [['6x10', E.getBoard('6x10'), SOL], ['5x12', B5, SOL5], ['8x8h', E.getBoard('8x8h'), SOL8]].forEach(function (t) {
    var bid = t[0], B = t[1], bank = t[2];
    var pz = B.generatePuzzle(4, 0, bank);
    var r = B.solveFromCurrent(pz, {}, { maxNodes: 80000 });
    ok(r.status === 'solvable' || r.status === 'timeout', 'v16 ' + bid + ' Lv.4 solveFromCurrent 정상 반환');
    if (r.status === 'solvable') {
      var pls = {};
      var allOk = true;
      Object.keys(r.solution).forEach(function (p) {
        var s = r.solution[p]; pls[p] = { o: s.o, x: s.x, y: s.y };
        var chk = B.cellsToBoard(p, s.o, s.x, s.y);
        if (!chk || JSON.stringify(chk.slice().sort(function (a, b) { return a - b; })) !== JSON.stringify(s.cells)) allOk = false;
      });
      ok(allOk, 'v16 ' + bid + ' solution cells = cellsToBoard(o,x,y)');
      ok(B.isComplete(pz, pls), 'v16 ' + bid + ' Lv.4 해답대로 놓으면 완성');
    }
  });
})();
ok(engSrc.indexOf('function solveFromCurrent') >= 0 && engSrc.indexOf('function solveCore') >= 0 && engSrc.indexOf("'canSolve', 'solveFromCurrent'") >= 0, 'v16 engine solveFromCurrent · solveCore · 활성 보드 위임 등록');
ok(E.solveFromCurrent && E.getBoard('5x12').solveFromCurrent && E.getBoard('6x10').solveFromCurrent && E.getBoard('8x8h').solveFromCurrent, 'v16 solveFromCurrent 3보드 API');
ok(js.indexOf('E.solveFromCurrent(puzzle, placements, { maxNodes: SOLVE_MAX_NODES })') >= 0, 'v16 script.js doHint 가 solveFromCurrent 호출');
ok(js.indexOf("hintSolution = { sig: '', status: null, solution: null }") >= 0 && js.indexOf('hintSolution = { sig: sig, status: res.status, solution: res.solution || null }') >= 0 && js.indexOf('function hintCellsFor(piece)') >= 0, 'v16 hintSolution 캐시 { sig, status, solution } · hintCellsFor');
ok(js.indexOf('function invalidateHintSolution()') >= 0 && js.indexOf('invalidateHintSolution();') >= 0, 'v16 hintSolution 캐시 무효화');
ok(js.indexOf('지금 배치로는 풀 수 없어요 — 원본 기준 ') >= 0 && js.indexOf('판이 너무 비어 있어요 — 원본 해답 기준 표시') >= 0 && js.indexOf('지금 배치로는 풀 수 없어요 — 다른 조각을 빼 보세요') < 0, 'v19 unsolvable · timeout 안내 문구');
ok(js.indexOf('hintSolution.status === \'solvable\'') >= 0 && js.indexOf("hintSolution.status === 'timeout' || hintSolution.status === 'unsolvable'") >= 0 && js.indexOf('E.solutionCellsOf(puzzle, piece)') >= 0, 'v19 solvable 은 현재 배치 해답 · timeout · unsolvable 은 원본 해답 fallback');
ok(js.indexOf('!trayFitsAt(tcs)) fitLayout();') >= 0 && js.indexOf('if (layoutBusy) { layoutPending = true; return; }') >= 0 && js.indexOf('if (cs <= 20) break;') >= 0, 'v16 트레이 최소 크기로도 안 들어가면 fitLayout 으로 보드 축소(cs 하한 20 · 재귀 가드)');
ok(js.indexOf('if (tray.scrollTop) tray.scrollTop = 0;') >= 0, 'v16 trayFitsAt 스크롤 위치 초기화 후 판정');
ok(/\.tray \{[^}]*align-items: center; justify-content: center;[^}]*align-items: safe center; justify-content: safe center;[^}]*overflow-x: hidden; overflow-y: auto;/.test(css), 'v16 .tray safe center + overflow-y auto 안전장치');
ok(js.indexOf('var dim = Math.max(or.w, or.h);') >= 0 && js.indexOf('var boxPx = dim * tcs;') >= 0 && js.indexOf('<span class="tray-art" style="width:\' + boxPx + \'px;height:\' + boxPx + \'px;">') >= 0, 'v16 트레이 슬롯 크기 = 회전 무관 정사각 dim=max(w,h) 고정');
ok(js.indexOf('data-dim="\' + dim + \'"') >= 0 && /\.tray-art \{[^}]*display: flex; align-items: center; justify-content: center;/.test(css), 'v16 .tray-art 정사각 중앙 배치');
ok(html.indexOf('12개의 펜토미노 조각을') >= 0 && html.indexOf('>후보 100</button>') >= 0 && html.indexOf('>풀 수 있나? 100</button>') >= 0 && html.indexOf('>정답 1개 100</button>') >= 0 && html.indexOf('id="helpSheet"') >= 0, 'v16 보조 바 3버튼 · 도움말 시트 유지(v18 보유량 표시)');
ok(js.indexOf("'pentomino.save.v1'") >= 0 && js.indexOf('function saveKeyFor(id) { return id === \'6x10\' ? SAVE_KEY : SAVE_KEY + \'.\' + id; }') >= 0, 'v16 저장 키 유지');

/* ─────────────────────────────────────────── v17 튜토리얼 이전·다음 버튼 ── */
group('6e. v17 튜토리얼 배너 이전·다음 버튼');
ok(html.indexOf('<button type="button" class="tut-prev" id="tutPrev" aria-label="이전 단계">이전</button>') >= 0, 'v17 이전 버튼 마크업 (id=tutPrev · 라벨 이전)');
ok(html.indexOf('<button type="button" class="tut-next" id="tutNext" aria-label="다음 단계">다음</button>') >= 0, 'v17 다음 버튼 마크업 (id=tutNext · 라벨 다음)');
ok(/id="tutPrev"[^>]*>이전<\/button>\s*<button[^>]*id="tutNext"/.test(html), 'v17 버튼 순서 이전 → 다음');
ok(/id="tutDots"[^>]*><\/span>[\s\S]*?id="tutPrev"[\s\S]*?id="tutNext"[\s\S]*?id="tutClose"/.test(html), 'v17 배너 한 줄 [도트·카운트·목표] [이전] [다음] [×]');
ok(js.indexOf("tutPrev = $('tutPrev')") >= 0 && js.indexOf("tutPrev.addEventListener('click', tutorialStepPrev)") >= 0, 'v17 tutPrev 조회 · 클릭 배선');
ok(js.indexOf('function tutorialStepPrev() { tutorialSetStep(tutorial.step - 1); }') >= 0, 'v17 tutorialStepPrev = step - 1');
ok(js.indexOf('tutPrev.disabled = step <= 0;') >= 0 && js.indexOf('tutNext.disabled = step >= TUT_STEPS.length - 1;') >= 0, 'v17 1단계 이전 비활성 · 4단계 다음 비활성');
ok(js.indexOf('if (toStep === tutorial.step) return;\n    tutorial.step = toStep;\n    hideTutHint();\n    renderTutorial();') >= 0, 'v17 단계 이동 시 튕김 힌트 숨김 · 문구·도트 즉시 갱신');
ok(js.indexOf('function tutorialStepNext() { tutorialAdvance(tutorial.step + 1); }') >= 0 && js.indexOf('if (toStep > TUT_DONE_STEP - 1) toStep = TUT_DONE_STEP - 1;') >= 0, 'v17 다음은 4단계에서 닫히지 않음(상한 고정 유지)');
ok(/\.tut-prev, \.tut-next \{[^}]*flex: none;[^}]*white-space: nowrap;/.test(css), 'v17 이전·다음 버튼 한 줄 고정(flex none · nowrap)');
ok(js.indexOf('tutPrev.disabled = step <= 0;') >= 0 && /\.tut-prev:disabled, \.tut-next:disabled \{[^}]*opacity: \.3;/.test(css), 'v17 비활성 버튼 흐림 스타일');
ok(js.indexOf('function tutorialOnSelect') >= 0 && js.indexOf('function tutorialAfterTransform') >= 0 && js.indexOf('function onTopHelp') >= 0 && js.indexOf('function onTopHelp') >= 0, 'v17 자동 진행 · ? 다시 열기 유지');
ok(html.indexOf('>후보 100</button>') >= 0 && html.indexOf('>풀 수 있나? 100</button>') >= 0 && html.indexOf('>정답 1개 100</button>') >= 0 && js.indexOf('E.solveFromCurrent(puzzle, placements, { maxNodes: SOLVE_MAX_NODES })') >= 0, 'v18 보조 3버튼 · solveFromCurrent 유지');
ok(js.indexOf("'pentomino.save.v1'") >= 0 && js.indexOf('function saveKeyFor(id) { return id === \'6x10\' ? SAVE_KEY : SAVE_KEY + \'.\' + id; }') >= 0, 'v17 저장 키 유지');
ok(html.indexOf('보드 3종') >= 0 && html.indexOf('8×8 가운데 2×2 구멍') >= 0, 'v17 3보드 유지');
ok(html.indexOf('Lv.1 튜토리얼 배너</b>') >= 0 && html.indexOf('<b>이전</b>·<b>다음</b> 버튼으로 단계를 오갈 수 있어요') >= 0 && html.indexOf('<b>×</b>로만 닫아요') >= 0, 'v17 도움말 튜토리얼 설명 갱신');

/* ─────────────────────────────────────────── v18 보석 · 상점 · 퀘스트 · 후보 30초 타이머 ── */
group('6f. v18 보석 · 상점 · 퀘스트 · 후보 30초 타이머');
ok(js.indexOf("var QUEST_KEY = 'pentomino.quests.v1';") >= 0, 'v18 3보드 공통 저장 키 pentomino.quests.v1');
ok(js.indexOf("var SAVE_KEY = 'pentomino.save.v1';") >= 0 && js.indexOf("function saveKeyFor(id) { return id === '6x10' ? SAVE_KEY : SAVE_KEY + '.' + id; }") >= 0 && js.indexOf("'pentomino.save.v1'") >= 0, 'v18 보드별 저장 키(pentomino.save.v1*) 그대로 불변');
ok(js.indexOf('var AD_REWARD_GEMS = 20;') >= 0 && js.indexOf('var AD_DAILY_LIMIT = 5;') >= 0 && js.indexOf('var AD_SECONDS = 1;') >= 0, 'v19 설정 상수 AD_REWARD_GEMS 20 · AD_DAILY_LIMIT 5 · AD_SECONDS 1');
ok(js.indexOf('var HINT_PRICES = { candidates: 10, solve: 20, hint: 40 };') >= 0 && js.indexOf('var CANDIDATE_SECONDS = 30;') >= 0, 'v18 설정 상수 HINT_PRICES 10/20/40 · CANDIDATE_SECONDS 30');
ok(js.indexOf('var QUEST_INITIAL_GEMS = 1000;') >= 0 && js.indexOf('var QUEST_INITIAL_WALLET = { candidates: 100, solve: 100, hint: 100 };') >= 0, 'v18 초기 gems 1000 · wallet 100/100/100');
ok(js.indexOf('gems: QUEST_INITIAL_GEMS') >= 0 && js.indexOf('ad: { day: d, count: 0 }') >= 0 && js.indexOf('daily: { day: d, progress: { daily_lv4: 0, daily_lv7: 0 }, claimed: {} }') >= 0 && js.indexOf('monthly: { month: d.slice(0, 7), progress: { monthly_lv7_5: 0, monthly_lv8_3: 0, monthly_nohint_lv7_3: 0 }, claimed: {} }') >= 0 && js.indexOf('ach: { claimed: {} }') >= 0, 'v18 quests 저장 구조(gems · wallet · ad · daily · monthly · ach)');
ok(js.indexOf("{ id: 'daily_lv4', group: 'daily', title: 'Lv.4 이상 1회 클리어', target: 1, reward: 5 }") >= 0 && js.indexOf("{ id: 'daily_lv7', group: 'daily', title: 'Lv.7 이상 1회 클리어', target: 1, reward: 10 }") >= 0, 'v18 일간 퀘스트 2개 (Lv.4 이상 💎+5 · Lv.7 이상 💎+10)');
ok(js.indexOf("{ id: 'monthly_lv7_5', group: 'monthly', title: 'Lv.7 이상 5회 클리어', target: 5, reward: 20 }") >= 0 && js.indexOf("{ id: 'monthly_lv8_3', group: 'monthly', title: 'Lv.8 이상 3회 클리어', target: 3, reward: 40 }") >= 0 && js.indexOf("{ id: 'monthly_nohint_lv7_3', group: 'monthly', title: '노힌트 Lv.7 이상 3회 클리어', target: 3, reward: 40 }") >= 0, 'v24 월간 퀘스트 3개 (Lv.7 5회 20 · Lv.8 3회 40 · 노힌트 Lv.7 3회 40)');
ok(js.indexOf("{ id: 'ach_first_clear', group: 'ach', title: '첫 클리어', target: 1, reward: 10 }") >= 0 && js.indexOf("{ id: 'ach_all_boards', group: 'ach', title: '3개 보드 모두 1회 이상 클리어', target: 3, reward: 20 }") >= 0 && js.indexOf("{ id: 'ach_lv8_clear', group: 'ach', title: 'Lv.8 이상 첫 클리어', target: 1, reward: 40 }") >= 0, 'v24 업적 3개 (첫 클리어 10 · 3보드 20 · Lv.8 40)');
ok(js.indexOf("{ id: 'ach_lv12_1', group: 'ach', title: '컬렉션 고유 해답 1개 수집', target: 1, reward: 40 }") >= 0 && js.indexOf("{ id: 'ach_lv12_10', group: 'ach', title: '컬렉션 고유 해답 10개 수집', target: 10, reward: 40 }") >= 0 && js.indexOf("{ id: 'ach_lv12_50', group: 'ach', title: '컬렉션 고유 해답 50개 수집', target: 50, reward: 80 }") >= 0, 'v22 업적 컬렉션 수집 1/10/50 → 40/40/80 (보드별 Lv.9/Lv.12 표기 대신 컬렉션)');
ok(js.indexOf('function boardSummaryAll()') >= 0 && js.indexOf('function achAchieved()') >= 0 && js.indexOf('function achProgressAll()') >= 0 && js.indexOf('ach_first_clear: Math.min(1, s.totalClears)') >= 0 && js.indexOf('ach_lv12_10: Math.min(10, s.lv12Collected)') >= 0 && js.indexOf('if (q.group === \'ach\') return achProgressAll()[q.id] || 0;') >= 0, 'v19 업적은 기존 보드별 저장 진행(별 · 컬렉션 포함)으로 자동 인식');
ok(js.indexOf('function rolloverQuestState()') >= 0 && js.indexOf('if (quests.daily.day !== d)') >= 0 && js.indexOf('if (quests.monthly.month !== m)') >= 0 && js.indexOf("if (quests.ad.day !== d) { quests.ad = { day: d, count: 0 }; changed = true; }") >= 0, 'v18 날짜 · 월 바뀜 → 일간 · 월간 · 광고 초기화');
ok(js.indexOf('function recordQuestClear(lv, noHint)') >= 0 && js.indexOf('var dlv = displayLevelOf(lv);') >= 0 && js.indexOf("if (dlv >= 7 && noHint) quests.monthly.progress.monthly_nohint_lv7_3") >= 0 && js.indexOf('recordQuestClear(level, noHintClear);') >= 0, 'v22 클리어 → 표시 레벨 기준 일간 · 월간 · 노힌트 진행 기록');
ok(js.indexOf('function claimQuest(id)') >= 0 && js.indexOf('quests.gems = questCount(quests.gems + q.reward, 999999999);') >= 0 && js.indexOf('toast(\'💎 +\' + q.reward + \' 받았어요\');') >= 0, 'v18 받기 → gems += reward · 저장 · 토스트');
ok(js.indexOf('function startCandidateHint()') >= 0 && js.indexOf('function tickCandidateTimer()') >= 0 && js.indexOf('function stopCandidateHint(manual, silent)') >= 0 && js.indexOf('function onCandidatesClick()') >= 0, 'v18 후보 30초 타이머 · 자동/수동 OFF');
ok(js.indexOf("btnHelpCand.textContent = helpState.candidates ? ('후보 ' + candRemaining() + 's') : ('후보 ' + quests.wallet.candidates);") >= 0, 'v18 후보 버튼 라벨 = 30s 카운트다운 / 보유량');
ok(js.indexOf("toast('후보 힌트가 없어요 — 상점에서 구매해 보세요');") >= 0 && js.indexOf("toast('풀 수 있나? 힌트가 없어요 — 상점에서 구매해 보세요');") >= 0 && js.indexOf("toast('정답 1개 힌트가 없어요 — 상점에서 구매해 보세요');") >= 0, 'v18 0개면 상점 안내 토스트 (3버튼 모두)');
ok(js.indexOf('quests.wallet.candidates -= 1;') >= 0 && js.indexOf('quests.wallet.solve -= 1;') >= 0 && js.indexOf('quests.wallet.hint -= 1;') >= 0, 'v18 보조기능 사용 시 보유량 1개 차감');
ok(js.indexOf("if (res.status === 'timeout') {") >= 0 && js.indexOf("if (res.status === 'timeout') {") < js.indexOf('quests.wallet.solve -= 1;'), 'v18 풀 수 있나? timeout 이면 미차감');
ok(js.indexOf("if (hs.status === 'unsolvable') {") >= 0 && js.indexOf("toast('지금 배치로는 풀 수 없어요 — 원본 기준 ' + nextU + ' 조각 자리예요');") >= 0, 'v19 정답 1개 unsolvable — 원본 해답 1조각 안내 · 원본 기준 토스트');
ok(js.indexOf('helperUsedThisPuzzle = true;') >= 0 && js.indexOf('var helperUsedThisPuzzle = false;') >= 0 && js.indexOf('helperUsedThisPuzzle = false;') >= 0, 'v18 노힌트 판정 — 이 판에서 보조기능 사용 여부 추적');
ok(js.indexOf('function buyHint(kind)') >= 0 && js.indexOf("toast('보석이 부족해요');") >= 0 && js.indexOf("toast(HINT_LABELS[kind] + ' ' + qty + '개를 구매했어요!');") >= 0 && js.indexOf('quests.gems -= total;') >= 0 && js.indexOf('quests.wallet[kind] = questCount((quests.wallet[kind] || 0) + qty, 999999);') >= 0, 'v21 힌트 구매 — 슬라이더 수량 qty 검증 · 💎 합계 차감 · 보유량 +qty · 부족 시 토스트');
ok(js.indexOf('function startAd()') >= 0 && js.indexOf('function tickAd()') >= 0 && js.indexOf('function finishAd()') >= 0 && js.indexOf("adLine.textContent = '테스트 광고 · ' + AD_SECONDS + '초 후 보석 지급';") >= 0, 'v19 모의 광고 1초 카운트다운 → 0초에 지급');
ok(js.indexOf("adRewardTitle.textContent = '💎 +' + AD_REWARD_GEMS + ' 보석 지급 완료!'") >= 0 && js.indexOf('quests.ad.count = Math.min(AD_DAILY_LIMIT, (quests.ad.count || 0) + 1);') >= 0 && js.indexOf("btnWatchAd.textContent = '내일 다시 받기';") >= 0 && js.indexOf("'오늘 ' + used + '/' + AD_DAILY_LIMIT + '회'") >= 0, 'v19 광고 보상 지급 완료 창 · 하루 5회 제한 · 내일 다시 받기');
ok(js.indexOf('function openStore()') >= 0 && js.indexOf('function openQuests(tab)') >= 0 && js.indexOf('function renderQuestList()') >= 0 && js.indexOf('function updateQuestUi()') >= 0 && js.indexOf('function renderStore()') >= 0, 'v18 상점 · 퀘스트 시트 · 공통 UI 갱신');
ok(js.indexOf("levelsGemsNum.textContent = fmtGems(quests.gems);") >= 0 && js.indexOf('levelsQuestBadge.hidden = total <= 0;') >= 0 && js.indexOf('menuQuestBadge.hidden = total <= 0;') >= 0, 'v18 💎 배지 · 퀘스트 빨간 점 배지(레벨 · 메뉴)');
ok(js.indexOf("levelsQuests.addEventListener('click'") >= 0 && js.indexOf("levelsStore.addEventListener('click', openStore)") >= 0 && js.indexOf("menuQuests.addEventListener('click'") >= 0 && js.indexOf("menuStore.addEventListener('click'") >= 0 && js.indexOf("btnWatchAd.addEventListener('click', startAd)") >= 0 && js.indexOf("questList.addEventListener('click', onQuestListClick)") >= 0, 'v18 레벨 화면 · 메뉴 · 상점 · 퀘스트 이벤트 배선');
ok(js.indexOf('gems: quests.gems,') >= 0 && js.indexOf('wallet: { candidates: quests.wallet.candidates, solve: quests.wallet.solve, hint: quests.wallet.hint },') >= 0 && js.indexOf('ad: { day: quests.ad.day, count: quests.ad.count, limit: AD_DAILY_LIMIT, reward: AD_REWARD_GEMS },') >= 0 && js.indexOf('quests: questsSnapshot(),') >= 0, 'v18 getState.gems · wallet · ad · quests 노출');
ok(js.indexOf('function questsSnapshot()') >= 0 && js.indexOf('getQuests: function () { return questsSnapshot(); }') >= 0, 'v18 PentominoGame.getQuests 공개');
['levelsGems', 'levelsGemsNum', 'levelsQuests', 'levelsQuestBadge', 'levelsStore', 'menuQuests', 'menuQuestBadge', 'menuStore',
  'storeSheet', 'storeClose', 'storeCloseBtn', 'storeGems', 'storeWallet', 'btnWatchAd', 'adCount', 'buy-candidates', 'buy-solve', 'buy-hint',
  'questSheet', 'questClose', 'questCloseBtn', 'questGems', 'questTabs', 'questList', 'qtabDailyBadge', 'qtabMonthlyBadge', 'qtabAchBadge',
  'adModal', 'adLine', 'adCountdown', 'adWatch', 'adReward', 'adRewardTitle', 'adRewardOwned', 'adRewardOk'].forEach(function (id) {
  ok(html.indexOf('id="' + id + '"') >= 0, 'v18 index.html #' + id);
});
ok(html.indexOf('>광고 보고 💎 +20</button>') >= 0 && html.indexOf('테스트 광고 · 1초 후 보석 지급') >= 0 && html.indexOf('>오늘 0/5회</div>') >= 0, 'v19 상점 광고 버튼 · 테스트 광고 1초 문구 · 오늘 0/5회');
ok(html.indexOf('>후보 (30초)</span>') >= 0 && html.indexOf('>💎 10</span>') >= 0 && html.indexOf('>💎 20</span>') >= 0 && html.indexOf('>💎 40</span>') >= 0 && (html.match(/ 구매<\/button>/g) || []).length === 3 && html.indexOf('>💎 10 구매</button>') >= 0 && html.indexOf('>💎 20 구매</button>') >= 0 && html.indexOf('>💎 40 구매</button>') >= 0, 'v21 힌트 구매 3종 (단가 10/20/40 · 💎 N 구매 버튼 3개)');
ok(html.indexOf('data-tab="daily"') >= 0 && html.indexOf('data-tab="monthly"') >= 0 && html.indexOf('data-tab="ach"') >= 0 && html.indexOf('>일간<') >= 0 && html.indexOf('>월간<') >= 0 && html.indexOf('>업적<') >= 0, 'v18 퀘스트 탭 일간 · 월간 · 업적');
ok(js.indexOf("'{ id: 'daily_lv4'") < 0 && js.indexOf("'내일 다시 받기'") >= 0 && js.indexOf("'진행 ' + prog + '/' + q.target + ' · 보상 💎 +' + q.reward") >= 0, 'v18 퀘스트 진행 · 보상 표시 문구');
ok(html.indexOf('class="sheet store"') >= 0 && html.indexOf('class="sheet quest"') >= 0 && html.indexOf('id="storeSheet" hidden') >= 0 && html.indexOf('id="questSheet" hidden') >= 0, 'v18 상점 · 퀘스트 바텀 시트 구조');
ok(/\.sheet \{[^}]*max-height: min\(85dvh, 85vh\);[^}]*display: flex;[^}]*flex-direction: column;/.test(css) && /\.store-body \{[^}]*flex: 1 1 auto;[^}]*min-height: 0;[^}]*overflow-y: auto;[^}]*overscroll-behavior: contain;/.test(css) && /\.quest-list \{[^}]*flex: 1 1 auto;[^}]*min-height: 0;[^}]*overflow-y: auto;[^}]*overscroll-behavior: contain;/.test(css), 'v18 상점 · 퀘스트 시트 max-height 공유 + 내부 스크롤');
['.levels-tools', '.gem-pill', '.dot-badge', '.sheet-head', '.sheet-x', '.store-btn', '.buy-btn', '.quest-tab.active', '.claim-btn', '.q-done', '.q-prog', '.ad-card', '.ad-countdown', '.helper-chip.helper-empty'].forEach(function (s) {
  ok(css.indexOf(s) >= 0, 'v18 CSS ' + s);
});
ok(css.indexOf('padding: 12px 8px;') >= 0 && /\.helper-bar \{[^}]*flex-wrap: nowrap;/.test(css) && js.indexOf("btnHelpCand.textContent") >= 0, 'v18 보조 바 3버튼 한 줄 유지(보유량 라벨 포함) · tray 패딩 유지');
ok(html.indexOf('보조기능 · 상점 · 퀘스트 (3보드 공통)') >= 0 && html.indexOf('<b>30초 동안</b>') >= 0 && html.indexOf('하루 5회') >= 0, 'v18 도움말 — 30초 제한 · 보석 · 상점 · 퀘스트 기준으로 갱신');
ok(js.indexOf('stopCandidateHint(false, true);') >= 0 && (js.match(/stopCandidateHint\(false, true\);/g) || []).length >= 4, 'v18 레벨 나가기 · 리셋 · 클리어 · 퍼즐 로드 시 후보 타이머 정리');

/* ─────────────────────────────────────────── v19 테스트 광고 1초 · 보석 지급 창 · 업적 확장(14개) ── */
group('6g. v19 테스트 광고 1초 · 보석 지급 창 · 업적 확장(14개)');
ok(js.indexOf('var AD_SECONDS = 1;') >= 0 && js.indexOf('var AD_SECONDS = 3;') < 0, 'v19 AD_SECONDS = 1 (테스트 광고 1초)');
ok(js.indexOf("adLine.textContent = '테스트 광고 · ' + AD_SECONDS + '초 후 보석 지급';") >= 0, 'v19 모의 광고 문구 1초 기준 (AD_SECONDS)');
ok(html.indexOf('테스트 광고 · 1초 후 보석 지급') >= 0 && html.indexOf('3초 후 보석 지급') < 0 && js.indexOf('3초 후 보석 지급') < 0, 'v19 index.html · script.js 테스트 광고 1초 문구');
ok(html.indexOf('id="adWatch"') >= 0 && html.indexOf('id="adReward"') >= 0 && html.indexOf('id="adRewardTitle"') >= 0 && html.indexOf('id="adRewardOwned"') >= 0 && html.indexOf('id="adRewardOk"') >= 0, 'v19 광고 모달 — 시청 상태(adWatch) + 보석 지급 완료 창(adReward)');
ok(html.indexOf('💎 +20 보석 지급 완료!') >= 0 && html.indexOf('보유 💎 1,020') >= 0 && html.indexOf('id="adRewardOk">확인</button>') >= 0, 'v19 지급 완료 창 문구(💎 +20 보석 지급 완료! · 보유 💎 N · 확인 버튼)');
ok(js.indexOf("if (adRewardTitle) adRewardTitle.textContent = '💎 +' + AD_REWARD_GEMS + ' 보석 지급 완료!';") >= 0 && js.indexOf("if (adRewardOwned) adRewardOwned.textContent = '보유 💎 ' + fmtGems(quests.gems);") >= 0, 'v19 finishAd — 지급 완료 문구 · 보유 💎 N 갱신');
ok(js.indexOf("var adEndAt = 0, adTimerId = 0, adPhase = 'idle';") >= 0 && js.indexOf("function finishAd() {\n    if (adPhase !== 'counting') return;\n    adPhase = 'reward';") >= 0 && js.indexOf("function tickAd() {\n    if (adPhase !== 'counting') return;") >= 0, 'v19 0초 도달 1회만 지급 — adPhase counting → reward 가드');
ok(js.indexOf('if (adWatch) adWatch.hidden = true;') >= 0 && js.indexOf('if (adReward) adReward.hidden = false;') >= 0 && js.indexOf("if (adWatch) adWatch.hidden = false;\n    if (adReward) adReward.hidden = true;") >= 0, 'v19 지급 완료 창 전환(adWatch 숨김 · adReward 표시 · 닫을 때 초기화)');
ok(js.indexOf("adRewardOk.addEventListener('click', hideAdModal);") >= 0 && js.indexOf("adModal.addEventListener('click', function (e) { if (e.target === adModal && adPhase === 'reward') hideAdModal(); });") >= 0, 'v19 확인 버튼 · 배경 탭으로 닫기');
ok(js.indexOf("if (!adModal.hidden) { if (adPhase === 'reward') hideAdModal(); return; }") >= 0, 'v19 Esc 는 지급 완료 창에서만 닫기(시청 중에는 닫히지 않음)');
ok(js.indexOf("toast('광고 보상 💎 +' + AD_REWARD_GEMS + ' 받았어요');") < 0 && js.indexOf("hideAdModal()") >= 0 && js.indexOf('quests.gems = questCount(quests.gems + AD_REWARD_GEMS, 999999999);') >= 0, 'v19 광고 보상 토스트 제거 — 0초 지급 1회 · 지급 완료 창으로 대체');
ok(css.indexOf('.ad-watch, .ad-reward') >= 0 && css.indexOf('.ad-reward-title') >= 0 && css.indexOf('.ad-reward-owned') >= 0 && css.indexOf('.ad-ok') >= 0 && css.indexOf('.ad-card .btn.primary.ad-ok') >= 0, 'v19 CSS 지급 완료 창(.ad-watch/.ad-reward · 타이틀 · 보유량 · 확인 버튼)');
/* 업적 확장 — 기존 6 + 별 4 + 컬렉션 4 = 14 */
ok((js.match(/group: 'ach'/g) || []).length === 14, 'v19 업적 14개 (기존 6 + 별 4 + 컬렉션 4)');
ok(js.indexOf("{ id: 'ach_stars_10', group: 'ach', title: '누적 별 10개 달성', target: 10, reward: 20 }") >= 0 &&
  js.indexOf("{ id: 'ach_stars_36', group: 'ach', title: '누적 별 36개 달성', target: 36, reward: 40 }") >= 0 &&
  js.indexOf("{ id: 'ach_stars_72', group: 'ach', title: '누적 별 72개 달성', target: 72, reward: 80 }") >= 0 &&
  js.indexOf("{ id: 'ach_stars_81', group: 'ach', title: '전체 별 81개 완전 정복', target: 81, reward: 150 }") >= 0 && js.indexOf("{ id: 'ach_stars_90'") < 0 && js.indexOf("{ id: 'ach_stars_108'") < 0, 'v24 별 업적 4개 (10/36/72/81 → 💎 +20/+40/+80/+150)');
ok(js.indexOf("{ id: 'ach_coll_100', group: 'ach', title: '컬렉션 고유 해답 100개 수집', target: 100, reward: 80 }") >= 0 &&
  js.indexOf("{ id: 'ach_coll_65_8x8h', group: 'ach', title: '8×8 가운데 구멍 컬렉션 완전 정복', target: 65, reward: 100 }") >= 0 &&
  js.indexOf("{ id: 'ach_coll_1010_5x12', group: 'ach', title: '5×12 세로 컬렉션 완전 정복', target: 1010, reward: 200 }") >= 0 &&
  js.indexOf("{ id: 'ach_coll_2339_6x10', group: 'ach', title: '6×10 클래식 컬렉션 완전 정복', target: 2339, reward: 300 }") >= 0, 'v19 컬렉션 업적 4개 (100 → +80 · 65 → +100 · 1,010 → +200 · 2,339 → +300)');
ok(js.indexOf('var lv12ByBoard = { \'6x10\': 0, \'5x12\': 0, \'8x8h\': 0 };') >= 0 && js.indexOf('var lvls = Bd.levels();') >= 0 && js.indexOf('totalStars += E.starsForLevel(l, l === 12 ? lv12n : (s.clearedCounts[l] || 0));') >= 0 && js.indexOf('lvls.forEach(function (l) {') >= 0, 'v22 boardSummaryAll — 보드별 levels() 기준 별 합(totalStars) · 보드별 Lv.12 수(lv12ByBoard) 계산');
ok(js.indexOf('ach_stars_10: Math.min(10, s.totalStars)') >= 0 && js.indexOf('ach_stars_36: Math.min(36, s.totalStars)') >= 0 && js.indexOf('ach_stars_72: Math.min(72, s.totalStars)') >= 0 && js.indexOf('ach_stars_81: Math.min(81, s.totalStars)') >= 0 && js.indexOf('Math.min(90, s.totalStars)') < 0 && js.indexOf('Math.min(108, s.totalStars)') < 0, 'v24 별 업적 진행도 = 3보드 합산 별 개수(최대 81)');
ok(js.indexOf('ach_coll_100: Math.min(100, s.lv12Collected)') >= 0 && js.indexOf("ach_coll_65_8x8h: Math.min(65, s.lv12ByBoard['8x8h'])") >= 0 && js.indexOf("ach_coll_1010_5x12: Math.min(1010, s.lv12ByBoard['5x12'])") >= 0 && js.indexOf("ach_coll_2339_6x10: Math.min(2339, s.lv12ByBoard['6x10'])") >= 0, 'v19 컬렉션 업적 진행도 = 3보드 합산 100 · 보드별 65 / 1,010 / 2,339');
ok(js.indexOf('achSummaryCache = null;') >= 0 && (js.match(/achSummaryCache = null;/g) || []).length >= 3, 'v19 업적 요약 캐시 — 초기 · writeSave · 보드 전환 때 비움');
ok(js.indexOf('function loadSaveRawFor(id)') >= 0 && js.indexOf('var s = (id === boardId) ? save : loadSaveRawFor(id);') >= 0 && js.indexOf('if (Bd.canonicalSolutionKey(key) !== key) continue;') >= 0, 'v19 다른 보드 업적 계산은 그 보드 인스턴스 규칙(Bd)으로 저장을 읽는다 — 활성 보드 검증과 무관');
(function () {
  var max6 = 0, max5 = 0, max8 = 0;
  E.getBoard('6x10').levels().forEach(function (l) { max6 += E.starsForLevel(l, l === 12 ? 2339 : 99999); });
  E.getBoard('5x12').levels().forEach(function (l) { max5 += E.starsForLevel(l, l === 12 ? 1010 : 99999); });
  E.getBoard('8x8h').levels().forEach(function (l) { max8 += E.starsForLevel(l, l === 12 ? 65 : 99999); });
  eq(max6, 27, 'v24 6×10 최대 별 = 9레벨 × 3 = 27');
  eq(max5, 27, 'v24 5×12 최대 별 = 9레벨 × 3 = 27');
  eq(max8, 27, 'v24 8×8h 최대 별 = 9레벨 × 3 = 27');
  eq(max6 + max5 + max8, 81, 'v24 3보드 최대 별 합 = 81');
  ok(E.getBoard('8x8h').total === 65 && E.getBoard('5x12').total === 1010 && E.getBoard('6x10').total === 2339, 'v19 컬렉션 목표 65 / 1,010 / 2,339 (engine.total)');
})();

/* v19 정답 1개 — 최상단 고스트 · unsolvable 원본 해답 1조각 */
ok(css.indexOf('.piece.ghost.hint {') >= 0 && /\.piece\.ghost\.hint \{[^}]*pointer-events: none; z-index: 40;/.test(css), 'v19 .piece.ghost.hint 최상단 z-index 40 · pointer-events none');
ok(/\.piece\.ghost\.hint \.shape \{[^}]*fill-opacity: \.42;[^}]*stroke: #fff8e6;[^}]*stroke-dasharray:/.test(css), 'v19 고스트 반투명 채움(.42) + 뚜렷한 밝은 점선 테두리');
ok(css.indexOf('.piece.ghost.hint') >= 0 && css.indexOf('.piece.hint { pointer-events: none; z-index: 0; }') < 0, 'v19 이전 z-index 0 고스트 규칙 제거 — 모든 조각(z 1~12) 위에 표시');
ok(js.indexOf("cls: 'ghost hint', noLabel: true,") >= 0 && js.indexOf("if (hintPiece) {\n      var hc = hintCellsFor(hintPiece);") >= 0 && js.indexOf('if (hintPiece && !placements[hintPiece]) {') < 0, 'v19 고스트 — placements 여부와 무관하게 pieceLayer 맨 끝에 렌더(틀린 자리에 놓인 조각 위에도 표시)');
ok(js.indexOf('function originalHintOrder()') >= 0 && js.indexOf('var sp = E.solutionPlacementOf(puzzle, p);') >= 0 && js.indexOf('if (pl && sp && pl.o === sp.o && pl.x === sp.x && pl.y === sp.y) return;') >= 0 && js.indexOf('order.push(p);') >= 0, 'v19 originalHintOrder — 원본 해답 자리와 다른(미배치 · 틀린 자리) 조각만 순서대로');
ok(js.indexOf("if (hs.status === 'unsolvable') {\n      var orderU = originalHintOrder();") >= 0, 'v19 doHint unsolvable 분기 — originalHintOrder 사용');
ok(js.indexOf("if (hs.status === 'unsolvable') {\n      var orderU = originalHintOrder();") >= 0 &&
  js.indexOf('var nextU = orderU[(idxU + 1) % orderU.length];') > js.indexOf('var orderU = originalHintOrder();') &&
  js.indexOf('quests.wallet.hint -= 1;', js.indexOf('var orderU = originalHintOrder();')) > js.indexOf('var orderU = originalHintOrder();') &&
  js.indexOf("toast('지금 배치로는 풀 수 없어요 — 원본 기준 ' + nextU + ' 조각 자리예요');") > js.indexOf("quests.wallet.hint -= 1;", js.indexOf('var orderU = originalHintOrder();')), 'v19 unsolvable — 첫 조각 선택 → 힌트 1개 차감 → 원본 기준 토스트 · 다시 누르면 다음 조각 순환');
ok(js.indexOf('hintPiece = nextU;') >= 0 && js.indexOf('hintsUsed++;') >= 0 && js.indexOf('helperUsedThisPuzzle = true;') >= 0, 'v19 unsolvable 힌트도 hintPiece · hintsUsed · 노힌트 판정 기록');
ok(js.indexOf("hintSolution.status === 'timeout' || hintSolution.status === 'unsolvable'") >= 0 && js.indexOf('return E.solutionCellsOf(puzzle, piece);') >= 0, 'v19 hintCellsFor — unsolvable 이면 원본 해답(puzzle.solution) 조각 칸 반환');
ok(js.indexOf('hintCells: hintCellsNow,') >= 0 && js.indexOf('hintStatus: (hintSolution && hintSolution.sig === helperSignature()) ? hintSolution.status : null,') >= 0, 'v19 getState — hintCells · hintStatus 노출');

/* v20 트레이가 비어도 정답 1개 항상 활성 */
group('6h. v20 트레이 빈 상태에서도 정답 1개 활성');
ok(js.indexOf('btnHint.disabled = cleared;') >= 0 && js.indexOf('btnHint.disabled = cleared || pc >= puzzle.missing.length;') < 0, 'v20 btnHint.disabled = cleared — 클리어 전엔 트레이가 비어도 항상 활성');
ok(js.indexOf("if (!remaining.length) return;\n    if (quests.wallet.hint <= 0)") < 0, 'v20 doHint 초입 remaining.length 조기 return 제거');
ok(js.indexOf('if (!order.length) order = Object.keys(hs.solution).filter(function (p) { return !!hs.solution[p]; });') >= 0, 'v20 solvable — 트레이가 비어 있으면 solution 키(얹힘 등) 순환');
ok(js.indexOf('var orderT = remaining.length ? remaining : originalHintOrder();') >= 0, 'v20 timeout — 트레이가 비어 있으면 originalHintOrder 순환');
ok(js.indexOf("if (hs.status === 'unsolvable') {", js.indexOf('function doHint()')) > js.indexOf('if (quests.wallet.hint <= 0) {', js.indexOf('function doHint()')), 'v20 unsolvable 분기는 보유량 확인 뒤 · remaining 와 무관하게 원본 기준 1조각');
ok(css.indexOf('.piece.ghost.hint {') >= 0 && /\.piece\.ghost\.hint \{[^}]*pointer-events: none; z-index: 40;/.test(css), 'v20 고스트 최상단 z-index 40 유지 (모든 조각 위)');
ok(html.indexOf('?v=24') >= 0 && js.indexOf('version: 24,') >= 0, 'v24 캐시 ?v=24 · version 24');

/* v21 상점 볼륨 바(슬라이더) 다중 구매 */
group('6i. v21 상점 힌트 볼륨 바 다중 구매');
['candidates', 'solve', 'hint'].forEach(function (k) {
  ok(html.indexOf('id="qty-' + k + '" data-kind="' + k + '" min="1" max="99" value="1" step="1"') >= 0, 'v21 #qty-' + k + ' 볼륨 바(range · min 1 · max 99 · value 1 · step 1)');
  ok(html.indexOf('id="sum-' + k + '"') >= 0, 'v21 #sum-' + k + ' 실시간 수량 · 합계 표시');
});
ok(html.indexOf('type="range" class="qty-slider"') >= 0 && (html.match(/class="qty-slider"/g) || []).length === 3, 'v21 힌트 3행 각각 볼륨 바 슬라이더');
ok(js.indexOf("var qtySliders = {}, qtySums = {}, buyBtnsByKind = {};") >= 0 && js.indexOf("qtySliders[k] = $('qty-' + k);") >= 0 && js.indexOf("qtySums[k] = $('sum-' + k);") >= 0, 'v21 슬라이더 · 합계 · 버튼 DOM 모음');
ok(js.indexOf('function renderStoreRow(kind, resetQty)') >= 0 && js.indexOf('function syncSliderFill(slider)') >= 0, 'v21 renderStoreRow · syncSliderFill');
ok(js.indexOf('var max = Math.max(1, Math.min(99, Math.floor(quests.gems / price)));') >= 0, 'v21 max = Math.max(1, Math.min(99, Math.floor(gems / unitPrice)))');
ok(js.indexOf('slider.max = String(max);') >= 0 && js.indexOf('slider.disabled = !can;') >= 0 && js.indexOf('btn.disabled = !can;') >= 0, 'v21 슬라이더 max 갱신 · 보석 부족 시 슬라이더 · 버튼 disabled');
ok(js.indexOf("if (sum) sum.textContent = '×' + qty + ' · ' + qty + '개 · 💎 ' + total;") >= 0 && js.indexOf("btn.textContent = '💎 ' + total + ' 구매';") >= 0, 'v21 실시간 ×N · N개 · 💎 합계 · 버튼 💎 N 구매');
ok(js.indexOf("slider.addEventListener('input', function () { renderStoreRow(kind); });") >= 0, 'v21 슬라이더 input → 실시간 갱신');
ok(js.indexOf("var qty = slider ? parseInt(slider.value, 10) : 1;") >= 0 && js.indexOf('if (!(qty >= 1) || quests.gems < qty * price) {') >= 0, 'v21 구매 시 qty parseInt 검증(1 <= qty · gems >= qty * unitPrice)');
ok(js.indexOf('var total = qty * price;') >= 0 && js.indexOf('quests.gems -= total;') >= 0 && js.indexOf('writeQuestState();') >= 0 && js.indexOf("Snd.play('select');") >= 0, 'v21 구매 시 합계 차감 · 저장 · 효과음');
ok(js.indexOf("toast(HINT_LABELS[kind] + ' ' + qty + '개를 구매했어요!');") >= 0 && js.indexOf("var HINT_LABELS = { candidates: '후보 (30초)', solve: '풀 수 있나?', hint: '정답 1개' };") >= 0, 'v21 구매 토스트 후보 (30초) N개를 구매했어요!');
ok(js.indexOf("HINT_KINDS.forEach(function (k) { renderStoreRow(k, k === kind); });") >= 0 && js.indexOf('if (resetQty || !can) {\n        slider.value = \'1\';') >= 0, 'v21 구매 후 각 행 max 재계산 · 구매 행 수량 1로 초기화');
ok(css.indexOf('.qty-slider {') >= 0 && css.indexOf('.qty-slider::-webkit-slider-runnable-track') >= 0 && css.indexOf('.qty-slider::-webkit-slider-thumb') >= 0 && css.indexOf('.qty-slider::-moz-range-progress') >= 0, 'v21 CSS 볼륨 바(트랙 · 둥근 thumb · 채움)');
ok(/\.qty-slider::-webkit-slider-thumb \{[^}]*width: 26px; height: 26px;[^}]*border-radius: 50%;/.test(css) && /\.qty-slider::-webkit-slider-runnable-track \{[^}]*background: linear-gradient\(to right, #e8a52e 0%, #ffd25e var\(--fill\)/.test(css), 'v21 큼직한 둥근 thumb · 골드/앰버 채움 트랙');
ok(css.indexOf('.si-head {') >= 0 && css.indexOf('.si-foot {') >= 0 && css.indexOf('.si-summary {') >= 0, 'v21 상점 행 레이아웃(머리 · 볼륨 바 · 합계/버튼)');
ok(html.indexOf('볼륨 바') >= 0 && html.indexOf('여러 개를 살 수 있어요') >= 0, 'v21 도움말에 볼륨 바 다중 구매 안내');


/* v24 3보드 레벨 통일 — 6×10·5×12·8×8h 모두 Lv.1~8 + 컬렉션 Lv.9(실제 12) · 별 최대 81 · ach_stars_81 */
group('6j. v24 3보드 레벨 통일(8×8h Lv.9~11 제거) · Lv.9(실제 12) 매핑 · 별 최대 81');
(function () {
  var B6 = E.getBoard('6x10'), B5 = E.getBoard('5x12'), B8 = E.getBoard('8x8h');
  jeq(B6.levels(), [1, 2, 3, 4, 5, 6, 7, 8, 12], 'v24 6×10 레벨 목록 = [1..8, 12] (9개)');
  jeq(B5.levels(), [1, 2, 3, 4, 5, 6, 7, 8, 12], 'v24 5×12 레벨 목록 = [1..8, 12] (9개)');
  jeq(B8.levels(), [1, 2, 3, 4, 5, 6, 7, 8, 12], 'v24 8×8h 레벨 목록 = [1..8, 12] (9개 · Lv.9~11 제거)');
  eq(B6.levelCount(), 9, 'v24 6×10 레벨 9개'); eq(B5.levelCount(), 9, 'v24 5×12 레벨 9개'); eq(B8.levelCount(), 9, 'v24 8×8h 레벨 9개');
  jeq(B8.levels(), B6.levels(), 'v24 8×8h 레벨 목록 = 6×10 과 완전히 동일');
  jeq(B8.levels(), B5.levels(), 'v24 8×8h 레벨 목록 = 5×12 과 완전히 동일');
  eq(B6.maxStars(), 27, 'v24 6×10 최대 별 27'); eq(B5.maxStars(), 27, 'v24 5×12 최대 별 27'); eq(B8.maxStars(), 27, 'v24 8×8h 최대 별 27');
  eq(E.MAX_TOTAL_STARS, 81, 'v24 전체 최대 별 81 (27+27+27)');
  jeq(E.BOARD_LIST.map(function (b) { return b.levels.length; }), [9, 9, 9], 'v24 BOARD_LIST 보드별 레벨 수 9/9/9');
  jeq(E.BOARD_LIST.map(function (b) { return b.maxStars; }), [27, 27, 27], 'v24 BOARD_LIST 보드별 최대 별 27/27/27');
  jeq(E.BOARD_LIST.map(function (b) { return b.levels; }), [[1, 2, 3, 4, 5, 6, 7, 8, 12], [1, 2, 3, 4, 5, 6, 7, 8, 12], [1, 2, 3, 4, 5, 6, 7, 8, 12]], 'v24 BOARD_LIST 3보드 레벨 동일');

  /* 표시 번호 ↔ 실제 레벨 */
  eq(B6.displayOf(12), 9, 'v24 6×10 실제 12 → 표시 Lv.9 (컬렉션)');
  eq(B5.displayOf(12), 9, 'v24 5×12 실제 12 → 표시 Lv.9 (컬렉션)');
  eq(B8.displayOf(12), 9, 'v24 8×8h 실제 12 → 표시 Lv.9 (컬렉션)');
  for (var d = 1; d <= 9; d++) {
    var exp = d <= 8 ? d : 12;
    eq(B6.actualOf(d), exp, 'v24 6×10 표시 Lv.' + d + ' → 실제 ' + exp);
    eq(B5.actualOf(d), exp, 'v24 5×12 표시 Lv.' + d + ' → 실제 ' + exp);
    eq(B8.actualOf(d), exp, 'v24 8×8h 표시 Lv.' + d + ' → 실제 ' + exp);
  }
  eq(B6.actualOf(10), null, 'v24 6×10 표시 Lv.10 없음'); eq(B6.displayOf(9), 0, 'v24 6×10 실제 9 는 목록 밖(표시 0)');
  eq(B6.displayOf(10), 0, 'v24 6×10 실제 10 목록 밖'); eq(B6.displayOf(11), 0, 'v24 6×10 실제 11 목록 밖');
  eq(B8.actualOf(10), null, 'v24 8×8h 표시 Lv.10 없음'); eq(B8.actualOf(11), null, 'v24 8×8h 표시 Lv.11 없음');
  eq(B8.actualOf(12), null, 'v24 8×8h 표시 Lv.12 없음(이제 9가 컬렉션)');
  eq(B8.displayOf(9), 0, 'v24 8×8h 실제 9 는 목록 밖(표시 0)'); eq(B8.displayOf(10), 0, 'v24 8×8h 실제 10 목록 밖'); eq(B8.displayOf(11), 0, 'v24 8×8h 실제 11 목록 밖');

  /* 옛 9·10·11 폴백 — 3보드 공통 */
  eq(B6.resolveLevel(9), 8, 'v24 6×10 옛 Lv.9 상태 → 8 로 폴백'); eq(B6.resolveLevel(10), 8, 'v24 6×10 옛 Lv.10 → 8');
  eq(B6.resolveLevel(11), 8, 'v24 6×10 옛 Lv.11 → 8'); eq(B6.resolveLevel(12), 12, 'v24 6×10 실제 12 는 유효'); eq(B6.resolveLevel(5), 5, 'v24 6×10 Lv.5 유효');
  eq(B5.resolveLevel(9), 8, 'v24 5×12 옛 Lv.9 → 8'); eq(B5.resolveLevel(11), 8, 'v24 5×12 옛 Lv.11 → 8');
  eq(B8.resolveLevel(9), 8, 'v24 8×8h 옛 Lv.9 → 8 로 폴백'); eq(B8.resolveLevel(10), 8, 'v24 8×8h 옛 Lv.10 → 8');
  eq(B8.resolveLevel(11), 8, 'v24 8×8h 옛 Lv.11 → 8'); eq(B8.resolveLevel(12), 12, 'v24 8×8h 실제 12 는 유효'); eq(B8.resolveLevel(5), 5, 'v24 8×8h Lv.5 유효');

  /* 다음 레벨: 3보드 모두 Lv.8 → Lv.9(실제 12), 컬렉션 다음 없음 */
  eq(B6.nextLevel(8), 12, 'v24 6×10 실제 8 다음 → 실제 12(표시 Lv.9)');
  eq(B6.displayOf(B6.nextLevel(8)), 9, 'v24 6×10 표시 Lv.8 다음 → 표시 Lv.9');
  eq(B5.nextLevel(8), 12, 'v24 5×12 실제 8 다음 → 실제 12(표시 Lv.9)');
  eq(B5.displayOf(B5.nextLevel(8)), 9, 'v24 5×12 표시 Lv.8 다음 → 표시 Lv.9');
  eq(B8.nextLevel(8), 12, 'v24 8×8h 실제 8 다음 → 실제 12(표시 Lv.9)');
  eq(B8.displayOf(B8.nextLevel(8)), 9, 'v24 8×8h 표시 Lv.8 다음 → 표시 Lv.9 컬렉션');
  eq(B6.nextLevel(12), null, 'v24 6×10 컬렉션 다음 없음'); eq(B5.nextLevel(12), null, 'v24 5×12 컬렉션 다음 없음'); eq(B8.nextLevel(12), null, 'v24 8×8h 컬렉션 다음 없음');
  eq(B6.prevLevel(12), 8, 'v24 6×10 컬렉션 이전 → 8'); eq(B5.prevLevel(12), 8, 'v24 5×12 컬렉션 이전 → 8'); eq(B8.prevLevel(12), 8, 'v24 8×8h 컬렉션 이전 → 8');
  jeq([8, 12].map(function (l) { return B8.nextLevel(l); }), [12, null], 'v24 8×8h Lv.8→12(표시 9)→null');

  /* 실제 Lv.12 퍼즐은 12조각 전부 빠진 빈 판 + 컬렉션 규칙 */
  var p12 = B6.generatePuzzle(12, 0, SOL);
  eq(p12.missing.length, 12, 'v24 6×10 표시 Lv.9(실제 12) → 12조각 전부 빠짐');
  eq(p12.locked.length, 0, 'v24 6×10 표시 Lv.9(실제 12) → 고정 조각 0개(빈 판)');
  eq(p12.holes.length, 60, 'v24 6×10 표시 Lv.9(실제 12) → 빈칸 60칸');
  var p12_5 = B5.generatePuzzle(12, 0, SOL5);
  eq(p12_5.missing.length, 12, 'v24 5×12 표시 Lv.9(실제 12) → 12조각 전부 빠짐');
  var p12_8 = B8.generatePuzzle(12, 0, SOL8);
  eq(p12_8.missing.length, 12, 'v24 8×8h 표시 Lv.9(실제 12) → 12조각 전부 빠짐');
  eq(p12_8.locked.length, 0, 'v24 8×8h 표시 Lv.9(실제 12) → 고정 조각 0개(빈 판)');
  eq(p12_8.holes.length, 60, 'v24 8×8h 표시 Lv.9(실제 12) → 빈칸 60칸');
  /* 컬렉션 별 기준 [1,10,50] 그대로 */
  jeq(E.starThresholdsForLevel(12), [1, 10, 50], 'v24 실제 12 컬렉션 별 기준 [1,10,50] 유지');
  eq(E.starsForLevel(12, 50), 3, 'v24 실제 12 50개 → 별 3');

  /* 엔진 위임 API (활성 보드) */
  E.setActiveBoard('6x10');
  jeq(E.levels(), [1, 2, 3, 4, 5, 6, 7, 8, 12], 'v24 활성 6×10 위임 levels()');
  eq(E.displayOf(12), 9, 'v24 활성 6×10 위임 displayOf(12) = 9');
  eq(E.actualOf(9), 12, 'v24 활성 6×10 위임 actualOf(9) = 12');
  eq(E.nextLevel(8), 12, 'v24 활성 6×10 위임 nextLevel(8) = 12');
  eq(E.maxStars(), 27, 'v24 활성 6×10 위임 maxStars() = 27');
  E.setActiveBoard('5x12'); eq(E.displayOf(12), 9, 'v24 활성 5×12 displayOf(12) = 9'); eq(E.maxStars(), 27, 'v24 활성 5×12 maxStars() = 27');
  E.setActiveBoard('8x8h'); jeq(E.levels(), [1, 2, 3, 4, 5, 6, 7, 8, 12], 'v24 활성 8×8h 위임 levels()');
  eq(E.displayOf(12), 9, 'v24 활성 8×8h 위임 displayOf(12) = 9'); eq(E.actualOf(9), 12, 'v24 활성 8×8h 위임 actualOf(9) = 12');
  eq(E.nextLevel(8), 12, 'v24 활성 8×8h 위임 nextLevel(8) = 12'); eq(E.maxStars(), 27, 'v24 활성 8×8h maxStars() = 27');
  E.setActiveBoard('6x10');
})();

/* v24 정적 배선 */
ok(js.indexOf('function displayLevelOf(lv)') >= 0 && js.indexOf('function boardLevelList()') >= 0 && js.indexOf('function boardStarTotal()') >= 0 && js.indexOf('function updateBoardStarsLabel()') >= 0, 'v22/v24 표시 레벨 · 보드 레벨 목록 · 별 합계 헬퍼');
ok(js.indexOf('lvNum.textContent = displayLevelOf(puzzle.level);') >= 0 && js.indexOf("menuTitle.textContent = (B && B.short ? B.short + ' · ' : '') + 'Lv.' + displayLevelOf(level)") >= 0, 'v22/v24 HUD · 메뉴 레벨 표시 = displayLevelOf(실제 레벨)');
ok(js.indexOf("var levelsHere = boardLevelList();") >= 0 && js.indexOf('for (var li = 0; li < levelsHere.length; li++)') >= 0 && js.indexOf('E.MAX_LEVEL; lv++') < 0, 'v24 레벨 카드 = boardLevelList() 만 렌더(3보드 모두 9장 · 옛 12장 루프 제거)');
ok(js.indexOf("data-level=\"' + lv + '\" data-display=\"' + display + '\" data-count=\"") >= 0 && js.indexOf("<span class=\"lt-head\"><span class=\"lt-num\">Lv.' + display + '</span>") >= 0, 'v22/v24 레벨 카드 data-level=실제 · data-display=표시 · 제목 Lv.표시');
ok(js.indexOf("level = (B && B.resolveLevel) ? B.resolveLevel(lv) : E.clampLevel(lv);") >= 0, 'v24 startLevel — 보드에 없는 옛 9·10·11 은 resolveLevel 로 폴백');
ok(js.indexOf("var clearDisplay = displayLevelOf(level);") >= 0 && js.indexOf("clearTitle.textContent = level === 1 ? '튜토리얼 완료!' : 'Lv.' + clearDisplay + ' 완성!';") >= 0, 'v22/v24 클리어 화면 레벨 표시 = displayLevelOf');
ok(js.indexOf("if (lv === 12) {") >= 0 && js.indexOf("var display = displayLevelOf(lv);") >= 0 && js.indexOf("aria: 'Lv.' + display + ' · 컬렉션") >= 0, 'v22/v24 컬렉션 카드 — 실제 12 기준 · 표시 번호는 display');
ok(js.indexOf("var dlv = displayLevelOf(lv);") >= 0 && js.indexOf('if (dlv >= 8) quests.monthly.progress.monthly_lv8_3') >= 0 && js.indexOf('monthly_lv10_3: Math.min') < 0 && js.indexOf('if (dlv >= 10)') < 0, 'v24 퀘스트 클리어 판정은 표시 레벨 기준 — 월간 Lv.8 이상(monthly_lv8_3), Lv.10 조건 제거');
ok(js.indexOf('if (dn > maxLevelCleared) maxLevelCleared = dn;') >= 0 && js.indexOf("var d12 = Bd.displayOf(12);") >= 0 && js.indexOf('if (d12 > maxLevelCleared) maxLevelCleared = d12;') >= 0, 'v22/v24 업적 maxLevelCleared 도 표시 레벨 기준 · 유효 레벨만 순회');
ok(js.indexOf("if ((o.ach.claimed.ach_stars_108 || o.ach.claimed.ach_stars_90) && !d.ach.claimed.ach_stars_81) d.ach.claimed.ach_stars_81 = 1;") >= 0, 'v24 ach_stars_108 · ach_stars_90 수령 기록 → ach_stars_81 이어 받기 마이그레이션');
ok(js.indexOf("if (o.ach.claimed.ach_lv10_clear && !d.ach.claimed.ach_lv8_clear) d.ach.claimed.ach_lv8_clear = 1;") >= 0, 'v24 ach_lv10_clear 수령 기록 → ach_lv8_clear 이어 받기 마이그레이션');
ok(js.indexOf("var raw = (q.id === 'monthly_lv8_3' && mp.monthly_lv8_3 === undefined) ? mp.monthly_lv10_3 : mp[q.id];") >= 0 && js.indexOf("if (mc[q.id] || (q.id === 'monthly_lv8_3' && mc.monthly_lv10_3)) d.monthly.claimed[q.id] = 1;") >= 0, 'v24 monthly_lv10_3 진행·수령 기록 → monthly_lv8_3 이어 받기 마이그레이션');
ok(js.indexOf("ach_lv8_clear: s.maxLevelCleared >= 8 ? 1 : 0,") >= 0 && js.indexOf('ach_lv10_clear:') < 0 && js.indexOf('ach_lv10_clear: s.maxLevelCleared') < 0, 'v24 업적 Lv.8 이상 첫 클리어 진행도 = maxLevelCleared >= 8');
ok(js.indexOf("{ id: 'monthly_lv10_3'") < 0 && js.indexOf("{ id: 'ach_lv10_clear'") < 0 && js.indexOf("title: 'Lv.10") < 0 && js.indexOf('7~9 10회 · 10~11 20회') < 0 && js.indexOf('Lv.12 컬렉션</b> — 8×8') < 0 && js.indexOf("emptyText: 'Lv.12") < 0, 'v24 Lv.10 퀘스트/업적 · 8×8h Lv.10~11 · Lv.12 컬렉션 문구 제거');
ok(js.indexOf("var QUEST_KEY = 'pentomino.quests.v1';") >= 0 && js.indexOf("function saveKeyFor(id) { return id === '6x10' ? SAVE_KEY : SAVE_KEY + '.' + id; }") >= 0 && js.indexOf('lv12Solutions') >= 0 && js.indexOf('lv0 >= 1 && lv0 <= E.MAX_LEVEL') >= 0, 'v24 저장 키·실제 레벨 12 키·lv12Solutions 호환 유지(옛 8×8h 9·10·11 기록도 지우지 않음)');
ok(js.indexOf("lv12Solutions: save.lv12Solutions.slice(),") >= 0 && js.indexOf("lv12ByBoard[id] = lv12n;") >= 0 && js.indexOf("lv12n > 0") >= 0, 'v24 기존 8×8h Lv.12 컬렉션 데이터(lv12Solutions) 가 실제 12 키 그대로 Lv.9 카드 별·컬렉션에 이어짐');
ok(js.indexOf('boardLevels: boardLevelList(),') >= 0 && js.indexOf('displayLevel: displayLevelOf(level),') >= 0 && js.indexOf('boardMaxStars: boardMaxStars(),') >= 0 && js.indexOf('nextDisplayLevel:') >= 0, 'v22/v24 getState — displayLevel · boardLevels · boardMaxStars · nextDisplayLevel 노출');
ok(html.indexOf('id="levelsStars"') >= 0 && html.indexOf('id="levelsStarsNum"') >= 0 && js.indexOf("levelsStarsNum.textContent = total + ' / ' + max;") >= 0 && html.indexOf('<b id="levelsStarsNum">0 / 27</b>') >= 0, 'v24 레벨 화면 보드 별 합계 표시 ★ N / 27');
ok(css.indexOf('.star-pill {') >= 0, 'v22 별 합계 pill CSS');
ok(js.indexOf("note: '12조각 · 6×10 · 60칸 · Lv.1 튜토리얼 (1회 ★★★)<br>Lv.2~3 3회 · 4~6 5회 · 7~8 10회 클리어 ★★★<br>Lv.9 — 모양 컬렉션 2,339개") >= 0 &&
  js.indexOf("note: '12조각 · 5×12 · 60칸 · Lv.1 튜토리얼 (1회 ★★★)<br>Lv.2~3 3회 · 4~6 5회 · 7~8 10회 클리어 ★★★<br>Lv.9 — 모양 컬렉션 1,010개") >= 0 &&
  js.indexOf("note: '12조각 · 8×8 가운데 2×2 구멍 · 60칸 · Lv.1 튜토리얼 (1회 ★★★)<br>Lv.2~3 3회 · 4~6 5회 · 7~8 10회 클리어 ★★★<br>Lv.9 — 모양 컬렉션 65개") >= 0 &&
  js.indexOf('7~9 10회 · 10~11 20회') < 0, 'v24 보드별 레벨 안내 문구 — 3보드 모두 Lv.9 컬렉션');
ok(js.indexOf('<b>Lv.9 컬렉션</b> — 6×10') >= 0 && js.indexOf('<b>Lv.9 컬렉션</b> — 5×12') >= 0 && js.indexOf('<b>Lv.9 컬렉션</b> — 8×8') >= 0 && js.indexOf('<b>Lv.12 컬렉션</b>') < 0, 'v24 보드별 컬렉션 도움말 — 3보드 모두 Lv.9');
ok(html.indexOf('세 보드 모두</b> <b>Lv.1~8</b> 다음이 <b>Lv.9 컬렉션</b>') >= 0 && html.indexOf('3보드 합계 81개') >= 0 && html.indexOf('Lv.10·11 없음') >= 0 && html.indexOf('8×8 구멍의 Lv.12') < 0, 'v24 index.html 도움말 — 3보드 Lv.1~9 통일 · 최대 별 81개');
ok(html.indexOf('Lv.7~8은 1·5·10회') >= 0 && html.indexOf('8×8 구멍은 Lv.9까지') < 0 && html.indexOf('Lv.10~11은 1·10·20회') < 0 && html.indexOf('3보드 합계 최대 <b>81개</b>') >= 0, 'v24 도움말 별 기준 — 3보드 공통 Lv.7~8 1·5·10회 · 최대 81개');
ok(html.indexOf('8×8 구멍은 Lv.1~12') < 0 && html.indexOf('Lv.12 컬렉션') < 0 && html.indexOf('Lv.12를 완성하면') < 0, 'v24 index.html 에 8×8h Lv.1~12 · Lv.12 컬렉션 문구 없음');
ok(html.indexOf('?v=24') >= 0 && js.indexOf('version: 24,') >= 0 && js.indexOf('version: 24,\n    getState: getState,') >= 0, 'v24 캐시 ?v=24 · version 24');

/* ─────────────────────────────────────────── v11 정적 배선 끝 */

/* ─────────────────────────────────────────── 요약 */
console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — 통과 ' + pass + ' / 실패 ' + fail);
if (fail) {
  console.log('\n실패 목록:');
  failures.slice(0, 40).forEach(function (f) { console.log(' - ' + f); });
  process.exit(1);
}
