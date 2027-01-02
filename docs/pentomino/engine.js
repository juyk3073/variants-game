/* 펜토미노 — engine.js · 순수 규칙 엔진 (DOM·소리와 무관) — v10: 3개 보드(6×10 · 5×12 · 8×8 가운데 2×2 구멍) · v22: 보드별 레벨 목록 · v23: 직사각형 우선 출제 · v24: 3보드 레벨 통일(Lv.1~8 + 컬렉션 Lv.9)
 *
 *  · v24 3보드 레벨 통일: 8×8h 도 6×10·5×12 와 똑같이 Lv.9~11(빠진 조각 9·10·11)을 빼고
 *      levels = [1..8, 12] (화면 표시 Lv.1~8 + Lv.9 컬렉션 = 실제 레벨 12 · 12조각 전부 빠진 빈 판).
 *      최대 별 = 9레벨 × 3 = 27 → 3보드 합계 81. 옛 8×8h 9·10·11 은 resolveLevel 이 8 로 폴백.
 *
 *  · v23 직사각형 우선 출제(selectRegionCandidate):
 *      - 빠진 조각 ≤ 6 (Lv.1~6): 빈칸(빠진 조각 칸)이 초점 — 한 덩어리이면서 바운딩 박스에 최대한 꽉 차게(직사각형에 가깝게).
 *      - 빠진 조각 ≥ 7 (Lv.7~11): 고정 조각(기존 배치 도형)이 초점 — 한 덩어리·직사각형에 가깝게. 빈칸도 한 덩어리 유지.
 *        (Lv.12 = 고정 0개 · 빠진 조각 12개는 빈 판 그대로 — 후보 1개)
 *      - 지표: 채움률 fill = 초점 칸 수 ÷ 유효 바운딩 넓이(구멍 칸 제외) · 들쭉날쭉 둘레 excess = 둘레 − 2(w+h) · 종횡비 ratio
 *      - 순서: ① 종횡비 ≤ 3 인 후보가 있으면 그 안에서(너무 길쭉한 막대 배제) ② 8×8h 중앙 구멍을 가로지르지 않는
 *        (blockedIn=0) 후보가 있으면 그 안에서 ③ 유효 넓이 최소(=채움률 최대) → excess 최소 → ratio 최소 → mask 순.
 *        상위 후보 묶음(채움률 −0.02 · excess +2 · ratio +0.01) 안에서 (level,puzzleId) 시드로 결정적 선택(다양성).
 *
 *  · v22/v24 보드별 레벨 목록: 3보드 모두 Lv.1~8 + 마지막 컬렉션(화면 표시 Lv.9 = 실제 레벨 12, 12조각 전부 빠짐).
 *      (v22 에서 6×10·5×12 만 먼저 통일했고, v24 에서 8×8h 도 같은 목록으로 맞췄다.)
 *      표시 번호는 levels() 목록의 1-based 순번(displayOf/actualOf), 옛 9·10·11 은 resolveLevel 이 8 로 폴백.
 *      최대 별 = 레벨 수 × 3 → 6×10 27 · 5×12 27 · 8×8h 27 · 전체 81.
 *
 *  · v10 보드 3종: 같은 엔진이 보드 설정(BOARD_CONFIGS)으로 3가지 모양을 지원한다.
 *      - '6x10' : 가로 6열 × 세로 10행 = 60칸 (v1~v9 클래식 · 고유 해답 2,339개 · D2 4대칭)
 *      - '5x12' : 가로 5열 × 세로 12행 = 60칸 (고유 해답 1,010개 · 4040 ÷ D2 4대칭)
 *      - '8x8h' : 가로 8열 × 세로 8행 = 64칸 중 중앙 2×2 `(3,3),(3,4),(4,3),(4,4)` 4칸이 영구 구멍(blocked)
 *                 → 나머지 60칸에 배치 (고유 해답 65개 · 520 ÷ D4 8대칭)
 *      칸 번호는 격자 행 우선(행*열+열). 8×8h 는 구멍 칸 번호(27,28,35,36)도 배열 안에 존재하지만
 *      blockedSet 으로 표시되어 배치·덮기·클리어 판정에서 제외된다.
 *      `getBoard(id)` 가 보드별 엔진 객체를, `setActiveBoard(id)` 가 기존 v9 API(E.*)의 대상 보드를 바꾼다.
 *      6×10 은 v9 과 퍼즐 생성·해답 키가 100% 같도록 기본 시드('pentomino:L..:P..')를 유지한다.
 *
 *  · 보드 히트 테스트 v6: pickPieceAtCell(state, col, row) — 조각 svg/div 의 직사각형 바운딩 박스가 아니라
 *    그 조각이 실제로 덮은 5칸(셀 좌표)에 (col,row)가 정확히 포함될 때만 그 조각을 돌려준다.
 *    우선순위: 선택된 조각(z-index 12) → 위 층(floating) 조각(렌더 역순 = PIECES 뒤쪽 우선) → 바닥(placed) 조각(렌더 역순) → null(빈칸·고정·구멍·보드 밖).
 *
 *  · 12조각 자유 펜토미노(F I L N P T U V W X Y Z) — 회전·뒤집기 고유 모양 63가지.
 *  · 레벨 = 빠진 조각 수(Lv.1~Lv.12). Lv.k 는 검증된 완전 해답 하나에서 조각 k개를 빼고
 *    나머지 12-k 개를 고정(잠금)한다 → 정답이 항상 최소 1개 존재.
 *  · 퍼즐 생성은 결정적이다: (boardId, level, puzzleId) → 항상 같은 해답·고정 조각·트레이 방향.
 *  · 빠진 조각(빈칸) 선택 v2(과거): k개 빠진 조각은 항상 변(상하좌우)으로 이어진 한 덩어리(연결 컴포넌트 1개)
 *    이고, 빈칸 5k칸의 바운딩 박스가 정사각형에 가장 가깝도록(종횡비 최소 → 밀도 최대 → 둘레 최소) 고르던 방식.
 *    → v23 에서는 '직사각형에 꽉 찬 정도(채움률)' 우선으로 대체됐고, 빈칸 한 덩어리 조건은 그대로 유지한다.
 *  · 배치 판정 (v5 UI 기준): 보드 안이면 어디에나 내려놓는다(placeAny — clampToBoard 후 배치).
 *    겹치지 않는 자리면 바닥(placed), 고정 조각·다른 조각과 겹치면 위 층(floating)에 얹힌다.
 *    엄격 배치 canPlace / place 와 자유 배치 placeFree(v3 호환)는 호환용 API로 남아 있고, 겹침 검사
 *    (getOverlapCells / getPieceOverlapCells)와 함께 테스트·외부 연동에 쓴다. 클리어(isComplete)는
 *    12조각이 모두 바닥에 있고(floating 0) 겹침·구멍 침범 없이 60칸을 정확히 덮을 때만이다.
 *  · 별 v3(호환): 레벨별 누적 클리어 횟수 → 5회★ 10회★★ 20회★★★ (starsForClears, 최대 3개).
 *  · 별 v5: 레벨별 누적 클리어 기준이 다르다(starsForLevel · starThresholdsForLevel · nextStarThresholdForLevel)
 *      Lv.1 튜토리얼 1회 → ★★★ / Lv.2~3 1·2·3회 / Lv.4~6 1·3·5회 / Lv.7~9 1·5·10회 / Lv.10~11 1·10·20회 /
 *      Lv.12 수집 챌린지 1·10·50개 (보드별 고유 해답 6×10 2,339 · 5×12 1,010 · 8×8h 65개).
 *  · 위에 얹기(v5): placeAny 로 보드 안 어디에나 내려놓는다. 놓인 조각이 고정 조각·다른 조각과
 *    1칸이라도 겹치면 그 조각은 '얹힌 조각'(placements[p].floating = true)으로 위 층에 뜨고,
 *    겹침이 없으면 바닥(false)에 쏙 들어간다. 조각을 빼거나 옮기면(removeSettled / settleFloating) 겹침이
 *    사라진 얹힌 조각은 자동으로 바닥으로 내려앉는다. 클리어(isComplete)는 12조각 모두가
 *    바닥(floating 0)이고 겹침 없이 60칸을 정확히 덮을 때만.
 *  · Lv.12 해답 도감(v5 → v10): 해답 하나를 격자 문자열(행 우선, 칸마다 조각 글자, 8×8h 구멍은 '.')로 만들어
 *    보드 대칭 중 사전순 최소(canonicalSolutionKey)를 정규화 키로 쓴다.
 *      6×10 · 5×12 : D2 4대칭(원본·180°회전·좌우반전·상하반전). 6×10 9356 → 2339, 5×12 4040 → 1010.
 *      8×8h        : D4 8대칭(원본·90°·180°·270°회전·좌우·상하·주대각·반대각). 520 → 65. 구멍 4칸은 '.' 고정.
 *  · 다음 퍼즐(v5.1): nextPuzzleIdOnClear — 클리어한 퍼즐의 다음 번호 (현재 + 1) % 해답 수 (순환).
 *
 *  브라우저: <script src="solutions.js?v=10"> <script src="solutions-5x12.js?v=10"> <script src="solutions-8x8h.js?v=10"> →
 *            window.PENTOMINO_SOLUTIONS · window.PENTOMINO_SOLUTIONS_5X12 · window.PENTOMINO_SOLUTIONS_8X8H, window.PentominoEngine
 *  Node 테스트: require('./engine.js') + require('./solutions*.js')
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PentominoEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MIN_LEVEL = 1;
  var MAX_LEVEL = 12;
  var PIECES = ['F', 'I', 'L', 'N', 'P', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'];
  var SOLUTION_BLOCK = 12; // puzzleId 하나가 쓰는 해답 칸 수 (레벨 12개가 서로 다른 해답을 쓰도록)
  var BLOCKED_CHAR = '.';  // 8×8h 구멍 칸의 보드 문자열 문자

  /* 기준 모양 (x = 열, y = 행) — 12 자유 펜토미노 */
  var BASE = {
    F: [[1, 0], [2, 0], [0, 1], [1, 1], [1, 2]],
    I: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]],
    L: [[0, 0], [0, 1], [0, 2], [0, 3], [1, 3]],
    N: [[0, 0], [1, 0], [1, 1], [2, 1], [3, 1]],
    P: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]],
    T: [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]],
    U: [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
    V: [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]],
    W: [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2]],
    X: [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]],
    Y: [[1, 0], [0, 1], [1, 1], [2, 1], [3, 1]],
    Z: [[0, 0], [1, 0], [1, 1], [1, 2], [2, 2]]
  };

  /* ── 보드 설정 3종 (v10) ─────────────────────────────────── */
  /* blocked: 구멍 칸 번호(행*cols+열). 8×8h 는 중앙 2×2 `(3,3),(3,4),(4,3),(4,4)` → 27,28,35,36.
   *   total: 대칭 정규화 고유 해답 수 (전수 탐색 검산값 — tests/pentomino-engine.test.js 가 다시 센다)
   *   sym  : D2 = 4대칭(직사각형), D4 = 8대칭(정사각형) */
  var BOARD_CONFIGS = [
    /* v22/v24 levels: 그 보드에서 실제로 노출하는 레벨(빠진 조각 수 = 실제 레벨). 3보드 모두 Lv.9~11 제거,
     *   대신 마지막 자리(화면 표시 Lv.9)가 실제 레벨 12(12조각 전부 빠진 컬렉션 챌린지)다.
     *   (v22: 6×10·5×12 먼저 적용 · v24: 8×8h 도 동일하게) */
    { id: '6x10', label: '6×10 클래식', short: '6×10', cols: 6, rows: 10, blocked: [], sym: 'D2', total: 2339, bankVar: 'PENTOMINO_SOLUTIONS', levels: [1, 2, 3, 4, 5, 6, 7, 8, 12] },
    { id: '5x12', label: '5×12 세로', short: '5×12', cols: 5, rows: 12, blocked: [], sym: 'D2', total: 1010, bankVar: 'PENTOMINO_SOLUTIONS_5X12', levels: [1, 2, 3, 4, 5, 6, 7, 8, 12] },
    { id: '8x8h', label: '8×8 가운데 구멍', short: '8×8 구멍', cols: 8, rows: 8, blocked: [27, 28, 35, 36], sym: 'D4', total: 65, bankVar: 'PENTOMINO_SOLUTIONS_8X8H', levels: [1, 2, 3, 4, 5, 6, 7, 8, 12] }
  ];
  var BOARD_IDS = BOARD_CONFIGS.map(function (c) { return c.id; });

  /* ── 좌표 유틸 (보드 독립 — 셀 번호 없는 모양 좌표) ───────── */
  function normShape(cells) {
    var mx = Infinity, my = Infinity, i;
    for (i = 0; i < cells.length; i++) {
      if (cells[i][0] < mx) mx = cells[i][0];
      if (cells[i][1] < my) my = cells[i][1];
    }
    var out = [];
    for (i = 0; i < cells.length; i++) out.push([cells[i][0] - mx, cells[i][1] - my]);
    out.sort(function (a, b) { return a[1] - b[1] || a[0] - b[0]; });
    return out;
  }
  function shapeKey(cells) {
    var out = [];
    for (var i = 0; i < cells.length; i++) out.push(cells[i][0] + ',' + cells[i][1]);
    return out.join(';');
  }
  /* 시계 방향 90° 회전 (화면 좌표: y 아래로) */
  function rotateCells(cells) {
    var h = 0, i;
    for (i = 0; i < cells.length; i++) if (cells[i][1] + 1 > h) h = cells[i][1] + 1;
    var out = [];
    for (i = 0; i < cells.length; i++) out.push([h - 1 - cells[i][1], cells[i][0]]);
    return normShape(out);
  }
  /* 좌우 뒤집기 */
  function mirrorCells(cells) {
    var w = 0, i;
    for (i = 0; i < cells.length; i++) if (cells[i][0] + 1 > w) w = cells[i][0] + 1;
    var out = [];
    for (i = 0; i < cells.length; i++) out.push([w - 1 - cells[i][0], cells[i][1]]);
    return normShape(out);
  }

  /* ── 63가지 고유 방향(회전·뒤집기) ───────────────────────── */
  var ORIENTATIONS = {};   // piece → [{cells:[[x,y]...], w, h, key}]
  var ORIENT_INDEX = {};   // piece → { key: o }
  var ROT = {};            // piece → [o']  (시계 90°)
  var FLIP = {};           // piece → [o']  (좌우 뒤집기)

  PIECES.forEach(function (piece) {
    var list = [], map = {};
    var f, r;
    for (f = 0; f < 2; f++) {
      var cur = f === 0 ? normShape(BASE[piece]) : mirrorCells(normShape(BASE[piece]));
      for (r = 0; r < 4; r++) {
        var key = shapeKey(cur);
        if (!(key in map)) {
          var w = 0, h = 0, i;
          for (i = 0; i < cur.length; i++) {
            if (cur[i][0] + 1 > w) w = cur[i][0] + 1;
            if (cur[i][1] + 1 > h) h = cur[i][1] + 1;
          }
          map[key] = list.length;
          list.push({ cells: cur, w: w, h: h, key: key });
        }
        cur = rotateCells(cur);
      }
    }
    ORIENTATIONS[piece] = list;
    ORIENT_INDEX[piece] = map;
    ROT[piece] = list.map(function (o) { return map[shapeKey(rotateCells(o.cells))]; });
    FLIP[piece] = list.map(function (o) { return map[shapeKey(mirrorCells(o.cells))]; });
  });

  function orientationCount(piece) { return ORIENTATIONS[piece].length; }
  function rotateOrientation(piece, o) { return ROT[piece][o]; }
  function flipOrientation(piece, o) { return FLIP[piece][o]; }
  function orientation(piece, o) { return ORIENTATIONS[piece][o]; }

  /* ── 결정적 난수 · 공통 수치 ─────────────────────────────── */
  function fnvSeed(s) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0;
    h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
  }
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function mod(n, m) { return ((n % m) + m) % m; }
  function clampLevel(level) {
    var lv = Math.floor(Number(level));
    if (!isFinite(lv)) lv = 1;
    return Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, lv));
  }
  function normPuzzleId(puzzleId) {
    var p = Math.floor(Number(puzzleId));
    if (!isFinite(p)) p = 0;
    return p;
  }

  /* ── 별 (v5) — 레벨별 누적 클리어 기준 (최대 3개) ────────
   *   Lv.1 튜토리얼: 1회 → ★★★ 즉시
   *   Lv.2~3: 1·2·3회 / Lv.4~6: 1·3·5회 / Lv.7~9: 1·5·10회 / Lv.10~11: 1·10·20회
   *   Lv.12 수집 챌린지: 보드별 고유 해답 1·10·50개 (진행은 항상 N / 보드별 total) */
  var STAR_RULES = {
    1: [1, 1, 1], 2: [1, 2, 3], 3: [1, 2, 3],
    4: [1, 3, 5], 5: [1, 3, 5], 6: [1, 3, 5],
    7: [1, 5, 10], 8: [1, 5, 10], 9: [1, 5, 10],
    10: [1, 10, 20], 11: [1, 10, 20], 12: [1, 10, 50]
  };
  var LV12_STAR_THRESHOLDS = [1, 10, 50];

  function starThresholdsForLevel(level) {
    return STAR_RULES[clampLevel(level)].slice();
  }
  function starsForLevel(level, count) {
    var t = STAR_RULES[clampLevel(level)];
    var n = Math.floor(Number(count));
    if (!isFinite(n) || n < t[0]) return 0;
    if (n >= t[2]) return 3;
    if (n >= t[1]) return 2;
    return 1;
  }
  function nextStarThresholdForLevel(level, count) {
    var t = STAR_RULES[clampLevel(level)];
    var n = Math.floor(Number(count));
    if (!isFinite(n) || n < 0) n = 0;
    for (var i = 0; i < 3; i++) if (n < t[i]) return t[i];
    return null;
  }
  /* 세 번째 별(★★★)까지 필요한 기준 — 레벨 카드 요구 표시용 */
  function threeStarThreshold(level) {
    return STAR_RULES[clampLevel(level)][2];
  }

  /* v5.1: 클리어한 퍼즐의 "다음 퍼즐 번호" — (현재 + 1) % 해답 수 (48개를 다 돌면 0으로 순환).
   *   클리어 즉시 이 값으로 save.nextPuzzleIds[level] 을 갱신해야
   *   레벨 목록 재진입·새로고침 후 재진입·다음 퍼즐 버튼 모두 방금 깬 퍼즐이 아닌 새 퍼즐을 연다. */
  function nextPuzzleIdOnClear(currentPuzzleId, bankCount) {
    var cur = Math.floor(Number(currentPuzzleId));
    if (!isFinite(cur) || cur < 0) cur = 0;
    var n = Math.floor(Number(bankCount));
    if (!isFinite(n) || n <= 0) return cur + 1;
    return (cur + 1) % n;
  }

  /* ── 별 (v3 호환) — 레벨별 누적 클리어 횟수: 5회 ★ · 10회 ★★ · 20회 ★★★ (최대 3개) ── */
  var STAR_THRESHOLDS = [5, 10, 20];
  function starsForClears(count) {
    var n = Math.floor(Number(count));
    if (!isFinite(n) || n < STAR_THRESHOLDS[0]) return 0;
    if (n >= STAR_THRESHOLDS[2]) return 3;
    if (n >= STAR_THRESHOLDS[1]) return 2;
    return 1;
  }
  /* 다음 별까지 필요한 누적 횟수 (이미 최대면 null) */
  function nextStarThreshold(count) {
    var n = Math.floor(Number(count));
    if (!isFinite(n) || n < 0) n = 0;
    for (var i = 0; i < STAR_THRESHOLDS.length; i++) if (n < STAR_THRESHOLDS[i]) return STAR_THRESHOLDS[i];
    return null;
  }

  /* ── placements 복사 · 개수 (보드 독립) ─────────────────── */
  function clonePlacements(placements) {
    var out = {};
    if (placements) for (var p in placements) {
      if (Object.prototype.hasOwnProperty.call(placements, p)) {
        out[p] = { o: placements[p].o, x: placements[p].x, y: placements[p].y };
        if (typeof placements[p].floating === 'boolean') out[p].floating = placements[p].floating;
      }
    }
    return out;
  }
  function remove(placements, piece) {
    var next = clonePlacements(placements);
    delete next[piece];
    return next;
  }
  function placedCount(placements) {
    var n = 0;
    if (placements) for (var p in placements) if (Object.prototype.hasOwnProperty.call(placements, p)) n++;
    return n;
  }

  /* ═══════════════════════════════════════════════════════════
   *  makeBoard(cfg) — 보드 하나에 묶인 엔진 묶음
   * ═══════════════════════════════════════════════════════════ */
  function makeBoard(cfg) {
    var boardId = cfg.id;
    var cols = cfg.cols;
    var rows = cfg.rows;
    var gridCells = cols * rows;                    // 격자 칸 수 (8×8h = 64, 나머지 60)
    var blocked = cfg.blocked.slice().sort(function (a, b) { return a - b; });
    var blockedSet = {};
    blocked.forEach(function (c) { blockedSet[c] = 1; });
    var playableCells = gridCells - blocked.length; // 실제 덮어야 하는 칸 수 = 항상 60
    var symGroup = cfg.sym;                         // 'D2' | 'D4'
    var total = cfg.total;
    var bankVar = cfg.bankVar;
    var label = cfg.label;
    var short = cfg.short;
    /* v22: 이 보드에서 노출하는 레벨 목록(실제 레벨 = 빠진 조각 수). 화면 표시 번호는 이 목록의 1-based 순번. */
    var levelsList = cfg.levels.slice().sort(function (a, b) { return a - b; });
    var EMPTY_BOARD_LO = 0, EMPTY_BOARD_HI = 0;     // 구멍 칸을 미리 채워 둔 마스크

    /* 구멍 칸 마스크 (0..31 → lo, 32..63 → hi) */
    blocked.forEach(function (c) {
      if (c < 32) EMPTY_BOARD_LO = (EMPTY_BOARD_LO | (1 << c)) >>> 0;
      else EMPTY_BOARD_HI = (EMPTY_BOARD_HI | (1 << (c - 32))) >>> 0;
    });

    /* ── 좌표 유틸 ─────────────────────────────────────────── */
    function cellRC(c) { return [c % cols, Math.floor(c / cols)]; }
    function rcCell(x, y) { return y * cols + x; }
    function isBlockedCell(c) { return blockedSet[c] === 1; }

    /* (piece, o, x, y) → 5칸 번호 배열. 보드 밖이거나 구멍 칸을 덮으면 null */
    function cellsToBoard(piece, o, x, y) {
      var or = ORIENTATIONS[piece][o];
      if (!or) return null;
      if (x < 0 || y < 0 || x + or.w > cols || y + or.h > rows) return null;
      var out = new Array(or.cells.length), i;
      for (i = 0; i < or.cells.length; i++) {
        var c = (y + or.cells[i][1]) * cols + (x + or.cells[i][0]);
        if (blockedSet[c]) return null;
        out[i] = c;
      }
      return out;
    }
    function overlapsBlocked(piece, o, x, y) {
      return cellsToBoard(piece, o, x, y) === null;
    }

    /* 셀 다섯 개(번호) → { o, x, y } (해답 칸이 어떤 방향·위치인지) */
    function placementForCells(piece, cells) {
      if (!cells || cells.length !== 5) return null;
      var pts = [], minX = Infinity, minY = Infinity, i;
      for (i = 0; i < cells.length; i++) {
        if (cells[i] < 0 || cells[i] >= gridCells || blockedSet[cells[i]]) return null;
        var rc = cellRC(cells[i]);
        if (rc[0] < minX) minX = rc[0];
        if (rc[1] < minY) minY = rc[1];
      }
      for (i = 0; i < cells.length; i++) pts.push([cellRC(cells[i])[0] - minX, cellRC(cells[i])[1] - minY]);
      pts = normShape(pts);
      var o = ORIENT_INDEX[piece][shapeKey(pts)];
      if (o === undefined) return null;
      return { o: o, x: minX, y: minY };
    }

    /* 보드별 퍼즐 시드 — 6×10 은 v9 과 똑같은 문자열을 써서 기존 퍼즐이 그대로 재현된다 */
    function hashSeed(level, puzzleId) {
      var s = boardId === '6x10'
        ? ('pentomino:L' + level + ':P' + puzzleId)
        : ('pentomino:' + boardId + ':L' + level + ':P' + puzzleId);
      return fnvSeed(s);
    }

    /* ── 해답 모음 찾기 ──────────────────────────────────── */
    function defaultBank() {
      var g = (typeof globalThis !== 'undefined') ? globalThis : (typeof window !== 'undefined' ? window : null);
      if (g && g[bankVar]) return g[bankVar];
      return null;
    }

    /* ── 빈칸 덩어리 평가 (v2) ───────────────────────────── */
    /* 변(상하좌우)으로 이어진 연결 컴포넌트 수 — 1이면 한 덩어리 (구멍 칸은 집합에 없으므로 자동으로 제외) */
    function holeComponentCount(cells) {
      var set = {}, seen = {}, i;
      for (i = 0; i < cells.length; i++) set[cells[i]] = 1;
      var comps = 0, stack = [];
      for (i = 0; i < cells.length; i++) {
        var start = cells[i];
        if (seen[start]) continue;
        comps++;
        seen[start] = 1; stack.push(start);
        while (stack.length) {
          var c = stack.pop();
          var x = c % cols, y = Math.floor(c / cols);
          if (x > 0 && set[c - 1] && !seen[c - 1]) { seen[c - 1] = 1; stack.push(c - 1); }
          if (x < cols - 1 && set[c + 1] && !seen[c + 1]) { seen[c + 1] = 1; stack.push(c + 1); }
          if (y > 0 && set[c - cols] && !seen[c - cols]) { seen[c - cols] = 1; stack.push(c - cols); }
          if (y < rows - 1 && set[c + cols] && !seen[c + cols]) { seen[c + cols] = 1; stack.push(c + cols); }
        }
      }
      return comps;
    }

    /* 빈칸 칸 목록 → 바운딩 박스 w×h · 종횡비 max/min · 밀도(칸 수 ÷ 넓이) · 외곽 둘레 · 연결 컴포넌트 수
     *   v23 추가: blockedIn(바운딩 박스 안 구멍 칸 수) · effectiveArea(w*h − blockedIn) ·
     *              fill(칸 수 ÷ effectiveArea = 1 이면 빈틈없는 직사각형) · excess(둘레 − 2(w+h), 직사각형 대비 들쭉날쭉함) */
    function holeMetrics(cells) {
      var minX = cols, maxX = -1, minY = rows, maxY = -1, set = {}, i;
      for (i = 0; i < cells.length; i++) {
        var c = cells[i], x = c % cols, y = Math.floor(c / cols);
        set[c] = 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      var w = maxX - minX + 1, h = maxY - minY + 1;
      if (maxX < 0) { w = 0; h = 0; }
      var perimeter = 0;
      for (i = 0; i < cells.length; i++) {
        var cc = cells[i], cx = cc % cols, cy = Math.floor(cc / cols);
        if (cx === 0 || !set[cc - 1]) perimeter++;
        if (cx === cols - 1 || !set[cc + 1]) perimeter++;
        if (cy === 0 || !set[cc - cols]) perimeter++;
        if (cy === rows - 1 || !set[cc + cols]) perimeter++;
      }
      var blockedIn = 0;
      for (i = 0; i < blocked.length; i++) {
        var bx = blocked[i] % cols, by = Math.floor(blocked[i] / cols);
        if (bx >= minX && bx <= maxX && by >= minY && by <= maxY) blockedIn++;
      }
      var effectiveArea = w * h - blockedIn;
      var longSide = Math.max(w, h), shortSide = Math.min(w, h);
      return {
        w: w, h: h, area: w * h, blockedIn: blockedIn, effectiveArea: effectiveArea,
        crossesHole: blockedIn > 0,
        fill: effectiveArea > 0 ? cells.length / effectiveArea : 0,
        excess: perimeter - 2 * (w + h),
        ratio: shortSide > 0 ? longSide / shortSide : 0,               // 1.0 = 정사각형에 가장 가까움
        density: w * h ? cells.length / (w * h) : 0,                   // 바운딩 박스 밀도 (구멍 칸 포함)
        perimeter: perimeter,                      // 빈칸 외곽선 길이(꼬리·띠 억제)
        components: holeComponentCount(cells)
      };
    }

    /* 해답에서 빠진 조각 k개 조합 전부 → 변으로 이어진 한 덩어리인 후보만 */
    function holeCandidates(sol, k) {
      var out = [];
      function add(mask, cells) {
        var m = holeMetrics(cells);
        if (m.components !== 1) return;
        var names = [];
        for (var i = 0; i < PIECES.length; i++) if (mask & (1 << i)) names.push(PIECES[i]);
        out.push({ mask: mask, names: names, cells: cells.slice().sort(function (a, b) { return a - b; }), metrics: m });
      }
      function walk(start, left, mask, cells) {
        if (left === 0) { add(mask, cells); return; }
        for (var i = start; i <= PIECES.length - left; i++) {
          walk(i + 1, left - 1, mask | (1 << i), cells.concat(sol[PIECES[i]]));
        }
      }
      walk(0, k, 0, []);
      return out;
    }

    /* 정렬: ① 유효 넓이 최소(=채움률 최대) → ② excess(들쭉날쭉 둘레) 최소 → ③ 종횡비 최소 → ④ 마스크 순(결정적) */
    function compareHoleCandidates(a, b) {
      var ma = a.metrics, mb = b.metrics;
      if (ma.effectiveArea !== mb.effectiveArea) return ma.effectiveArea - mb.effectiveArea;
      if (ma.excess !== mb.excess) return ma.excess - mb.excess;
      var la = Math.max(ma.w, ma.h), sa = Math.min(ma.w, ma.h);
      var lb = Math.max(mb.w, mb.h), sb = Math.min(mb.w, mb.h);
      if (la * sb !== lb * sa) return la * sb - lb * sa;
      return a.mask - b.mask;
    }

    var RECT_MAX_ASPECT = 3;             // 너무 길쭉한 막대(1×5 I 등) 배제 — 이 비율 이하 후보가 있으면 그 안에서만 고른다
    var RECT_POOL_FILL_SLACK = 0.02;     // 상위 후보 묶음 채움률 여유
    var RECT_POOL_EXCESS_SLACK = 2;      // 상위 후보 묶음 둘레 여유(칸)
    var RECT_POOL_RATIO_SLACK = 0.01;    // 상위 후보 묶음 종횡비 여유

    /* v23 선택: 후보군에서 ① 종횡비 ≤ 3 → ② 8×8h 중앙 구멍을 가로지르지 않는(blockedIn=0) 후보 우선,
     *   그 안에서 채움률 최대·excess 최소·종횡비 최소 순으로 정렬한 뒤
     *   상위 후보 묶음(채움률 −0.02 · excess +2 · ratio +0.01) 안에서 rnd 로 결정적으로 고른다. */
    function selectRegionCandidate(cands, rnd) {
      var pool = cands.filter(function (c) { return c.metrics.ratio <= RECT_MAX_ASPECT + 1e-9; });
      if (!pool.length) pool = cands.slice();
      var noCross = pool.filter(function (c) { return !c.metrics.crossesHole; });
      if (noCross.length) pool = noCross;
      pool.sort(compareHoleCandidates);
      var best = pool[0].metrics;
      var top = pool.filter(function (c) {
        var m = c.metrics;
        return m.fill >= best.fill - RECT_POOL_FILL_SLACK - 1e-9 &&
          m.excess <= best.excess + RECT_POOL_EXCESS_SLACK &&
          m.ratio <= best.ratio + RECT_POOL_RATIO_SLACK;
      });
      var pick = Math.floor(rnd() * top.length);
      if (pick >= top.length) pick = top.length - 1;
      return top[pick];
    }

    /* ── 고정 조각 후보 (v23 · Lv.7~11) ─────────────────────
     *   초점 = 기존 배치 도형(고정 조각 12-lv 개). 고정 칸이 한 덩어리이고 빈칸도 한 덩어리인 조합만.
     *   후보 형식은 holeCandidates 와 같다(mask · names = 빠질 조각 · cells = 초점 칸 · metrics). */
    function lockedCandidates(sol, lv) {
      var lockedCount = PIECES.length - lv;
      var out = [];
      var playable = [];
      for (var pc = 0; pc < gridCells; pc++) if (!blockedSet[pc]) playable.push(pc);
      function add(lockMask, cells) {
        var m = holeMetrics(cells);
        if (m.components !== 1) return;                 // 고정 칸 한 덩어리
        var missMask = 0, names = [], holeCells = [], i;
        for (i = 0; i < PIECES.length; i++) {
          if (!(lockMask & (1 << i))) {
            missMask |= (1 << i);
            names.push(PIECES[i]);
            holeCells = holeCells.concat(sol[PIECES[i]]);
          }
        }
        if (holeComponentCount(holeCells) !== 1) return; // 빈칸도 쪼개지지 않게
        out.push({ mask: missMask, names: names, cells: cells.slice().sort(function (a, b) { return a - b; }), metrics: m });
      }
      function walk(start, left, lockMask, cells) {
        if (left === 0) { add(lockMask, cells); return; }
        for (var i = start; i <= PIECES.length - left; i++) {
          walk(i + 1, left - 1, lockMask | (1 << i), cells.concat(sol[PIECES[i]]));
        }
      }
      walk(0, lockedCount, 0, []);
      return out;
    }

    /* ── 퍼즐 생성 (결정적) ──────────────────────────────── */
    function generatePuzzle(level, puzzleId, bank) {
      bank = bank || defaultBank();
      if (!bank || !bank.length) throw new Error('PENTOMINO_SOLUTIONS (해답 모음)이 없습니다: ' + boardId);
      var lv = clampLevel(level);
      var pid = normPuzzleId(puzzleId);
      var si = mod((lv - 1) + SOLUTION_BLOCK * pid, bank.length);
      var sol = bank[si];
      var rnd = mulberry32(hashSeed(lv, pid));

      /* v23: 빠진 조각 ≤ 6(Lv.1~6) → 빈칸을 직사각형에 가깝게,
       *      빠진 조각 ≥ 7(Lv.7~11) → 고정 조각(기존 배치 도형)을 직사각형에 가깝게.
       *      Lv.12(고정 0 · 빠진 조각 12)는 빈 판 그대로 후보 1개. */
      var useLockedFocus = lv >= 7 && lv < PIECES.length;
      var regionCands;
      if (useLockedFocus) {
        regionCands = lockedCandidates(sol, lv);
        if (!regionCands.length) throw new Error('고정 조각 후보 없음: ' + boardId + ' L' + lv + ' 해답 ' + si);
      } else {
        regionCands = holeCandidates(sol, lv);
        if (!regionCands.length) throw new Error('빈칸 후보 없음: ' + boardId + ' L' + lv + ' 해답 ' + si);
      }
      var chosenHole = selectRegionCandidate(regionCands, rnd);
      var missingSet = {}, missing = [];
      chosenHole.names.forEach(function (p) { missingSet[p] = true; missing.push(p); });

      var solution = [], locked = [], holes = [], tray = [];
      PIECES.forEach(function (p) {
        var cells = sol[p].slice().sort(function (a, b) { return a - b; });
        solution.push({ piece: p, cells: cells });
        if (missingSet[p]) {
          holes = holes.concat(cells);
        } else {
          locked.push({ piece: p, cells: cells });
        }
      });
      holes.sort(function (a, b) { return a - b; });

      missing.forEach(function (p) {
        var n = ORIENTATIONS[p].length;
        var o = Math.floor(rnd() * n);
        if (o >= n) o = n - 1;
        /* 트레이 초기 방향은 해답 방향과 다르게 (가능하면) — 회전·뒤집기를 한 번은 써야 하도록 */
        if (n > 1) {
          var solPlace = placementForCells(p, sol[p]);
          if (solPlace && solPlace.o === o) o = (o + 1) % n;
        }
        tray.push({ piece: p, o: o });
      });

      return {
        key: 'L' + lv + 'P' + pid,
        boardId: boardId,
        cols: cols,
        rows: rows,
        level: lv,
        puzzleId: pid,
        solutionIndex: si,
        solution: solution,            // 12조각 완전 해답 [{piece, cells[5]}...]
        locked: locked,                // 고정(잠금) 조각 12-lv개
        missing: missing,              // 빠진 조각 lv개 (조각 순서 F I L N P T U V W X Y Z)
        holes: holes,                  // 비어 있는 칸 5*lv개 (오름차순)
        tray: tray                     // [{piece, o}] — 트레이 초기 방향
      };
    }

    /* ── 배치 판정 ───────────────────────────────────────── */
    /* 점유 칸 집합 (고정 + 내가 놓은 조각 전부 또는 excludePiece 제외) → boolean[gridCells] */
    function occupancy(puzzle, placements, excludePiece) {
      var occ = new Array(gridCells);
      var i, k;
      for (i = 0; i < gridCells; i++) occ[i] = 0; // 0=빈칸, 1=점유
      for (i = 0; i < puzzle.locked.length; i++) {
        var lc = puzzle.locked[i].cells;
        for (k = 0; k < lc.length; k++) occ[lc[k]] = 1;
      }
      if (placements) {
        for (var p in placements) {
          if (!Object.prototype.hasOwnProperty.call(placements, p)) continue;
          if (excludePiece && p === excludePiece) continue;
          var pl = placements[p];
          var cells = cellsToBoard(p, pl.o, pl.x, pl.y);
          if (!cells) continue;
          for (k = 0; k < cells.length; k++) occ[cells[k]] = 1;
        }
      }
      return occ;
    }

    /* canPlace: 조각을 (o,x,y)에 놓을 수 있는가 — 보드 안·구멍 아님·겹침 없음. 같은 조각의 기존 배치는 무시 */
    function canPlace(puzzle, placements, piece, o, x, y) {
      var cells = cellsToBoard(piece, o, x, y);
      if (!cells) return false;
      var occ = occupancy(puzzle, placements, piece);
      for (var i = 0; i < cells.length; i++) if (occ[cells[i]]) return false;
      return true;
    }

    /* place: 새 placements 복사본을 돌려준다. 불가하면 null */
    function place(puzzle, placements, piece, o, x, y) {
      if (!canPlace(puzzle, placements, piece, o, x, y)) return null;
      var next = clonePlacements(placements);
      next[piece] = { o: o, x: x, y: y };
      return next;
    }

    /* ── 경계 맞춤 · 자유 배치(v3 호환) ───────────────────── */
    /* clampToBoard: 조각이 보드 안에 온전히 들어오고 구멍 칸을 덮지 않도록 (x,y)를 맞춘다.
     *   6×10·5×12 는 단순 경계 클램프(v9 과 동일), 8×8h 는 경계 안으로 당긴 자리가 중앙 구멍과 겹치면
     *   구멍을 덮지 않는 가장 가까운 자리(유클리드 거리, 동률이면 위→왼쪽)로 옮긴다.
     *   방향이 없으면 null. 반환 { x, y, clamped } */
    function clampToBoard(piece, o, x, y) {
      var or = ORIENTATIONS[piece] && ORIENTATIONS[piece][o];
      if (!or) return null;
      var nx = Math.max(0, Math.min(cols - or.w, Math.round(x)));
      var ny = Math.max(0, Math.min(rows - or.h, Math.round(y)));
      if (!isFinite(nx)) nx = 0;
      if (!isFinite(ny)) ny = 0;
      if (!blocked.length || !overlapsBlocked(piece, o, nx, ny)) {
        return { x: nx, y: ny, clamped: nx !== x || ny !== y };
      }
      var bx = nx, by = ny, bd = Infinity;
      for (var ty = 0; ty <= rows - or.h; ty++) {
        for (var tx = 0; tx <= cols - or.w; tx++) {
          if (overlapsBlocked(piece, o, tx, ty)) continue;
          var dx = tx - nx, dy = ty - ny, d = dx * dx + dy * dy;
          if (d < bd) { bd = d; bx = tx; by = ty; }
        }
      }
      return { x: bx, y: by, clamped: bx !== x || by !== y };
    }

    /* placeFree (v3 호환 — v5 UI 는 placeAny 로 위에 얹기를 한다): 겹침을 따지지 않고
     *   보드 안(clamp)에 그대로 내려놓는다. 고정(잠금) 조각이거나 빠진 조각(puzzle.missing)이 아니면 null.
     *   원본 placements 는 바꾸지 않고 새 복사본을 돌려준다. */
    function placeFree(puzzle, placements, piece, o, x, y) {
      if (!ORIENTATIONS[piece] || !ORIENTATIONS[piece][o]) return null;
      if (puzzle) {
        if (puzzle.missing && puzzle.missing.indexOf(piece) < 0) return null;
        if (puzzle.locked) {
          for (var i = 0; i < puzzle.locked.length; i++) if (puzzle.locked[i].piece === piece) return null;
        }
      }
      var c = clampToBoard(piece, o, x, y);
      if (!c) return null;
      var next = clonePlacements(placements);
      next[piece] = { o: o, x: c.x, y: c.y };
      return next;
    }

    /* 칸별 점유 수 — 고정 조각 + 배치된 조각 전부. 보드 밖·구멍 배치는 무시. */
    function coverageCounts(puzzle, placements) {
      var cnt = new Array(gridCells), i, k;
      for (i = 0; i < gridCells; i++) cnt[i] = 0;
      if (puzzle && puzzle.locked) {
        for (i = 0; i < puzzle.locked.length; i++) {
          var lc = puzzle.locked[i].cells;
          for (k = 0; k < lc.length; k++) if (lc[k] >= 0 && lc[k] < gridCells) cnt[lc[k]]++;
        }
      }
      if (placements) {
        for (var p in placements) {
          if (!Object.prototype.hasOwnProperty.call(placements, p)) continue;
          var pl = placements[p];
          var cells = cellsToBoard(p, pl.o, pl.x, pl.y);
          if (!cells) continue;
          for (k = 0; k < cells.length; k++) cnt[cells[k]]++;
        }
      }
      return cnt;
    }

    /* 겹친 칸 목록(오름차순) — 두 조각 이상이 같은 칸을 덮은 곳(고정↔사용자, 사용자↔사용자 모두) */
    function getOverlapCells(puzzle, placements) {
      var cnt = coverageCounts(puzzle, placements), out = [];
      for (var i = 0; i < gridCells; i++) if (cnt[i] >= 2) out.push(i);
      return out;
    }

    /* (piece,o,x,y)를 놓았을 때 다른 조각(고정 포함, 자기 자신 제외)과 겹칠 칸 목록 — 드래그 미리보기용 */
    function getPieceOverlapCells(puzzle, placements, piece, o, x, y) {
      var cells = cellsToBoard(piece, o, x, y);
      if (!cells) return [];
      var occ = occupancy(puzzle, placements, piece), out = [];
      for (var i = 0; i < cells.length; i++) if (occ[cells[i]]) out.push(cells[i]);
      return out;
    }

    /* isValidBoardState: 빠진 조각을 전부 보드 안에 놓았고, 겹침·구멍 침범 없이 60칸을 정확히 1칸씩 덮었는가 */
    function isValidBoardState(puzzle, placements) {
      if (!puzzle) return false;
      if (placedCount(placements) !== puzzle.missing.length) return false;
      var cnt = coverageCounts(puzzle, placements), i;
      if (placements) {
        for (var p in placements) {
          if (!Object.prototype.hasOwnProperty.call(placements, p)) continue;
          var pl = placements[p];
          if (!pl || !cellsToBoard(p, pl.o, pl.x, pl.y)) return false;   // 보드 밖·구멍 침범 배치
        }
      }
      for (i = 0; i < gridCells; i++) {
        if (blockedSet[i]) { if (cnt[i] !== 0) return false; }
        else if (cnt[i] !== 1) return false;                           // 빈칸 또는 겹침
      }
      return true;
    }

    /* ── 위에 얹기 (v5) ───────────────────────────────────── */
    /* 겹침 판정: placements[p] 의 칸이 고정 조각·다른 조각(바닥·얹힘 모두)과 1칸이라도 겹치는가 */
    function overlapsOthers(puzzle, placements, piece) {
      if (!placements || !placements[piece]) return false;
      var pl = placements[piece];
      var cells = cellsToBoard(piece, pl.o, pl.x, pl.y);
      if (!cells) return false;
      var occ = occupancy(puzzle, placements, piece);
      for (var i = 0; i < cells.length; i++) if (occ[cells[i]]) return true;
      return false;
    }

    /* isFloating: 위 층(floating, 얹힌 조각)인가.
     *   층은 placements[p].floating 에 저장된다(placeAny 가 정하고, 조각을 빼거나 옮길 때 재정착).
     *   v4식 placements(플래그 없음 — placeFree/place)는 겹침 여부로 계산해 준다. */
    function isFloating(puzzle, placements, piece) {
      if (!placements || !placements[piece]) return false;
      var pl = placements[piece];
      if (typeof pl.floating === 'boolean') return pl.floating;
      return overlapsOthers(puzzle, placements, piece);
    }

    /* floatingPieces: 위 층에 얹힌 조각 목록 (PIECES 순) */
    function floatingPieces(puzzle, placements) {
      var out = [];
      if (!placements) return out;
      for (var i = 0; i < PIECES.length; i++) {
        var p = PIECES[i];
        if (placements[p] && isFloating(puzzle, placements, p)) out.push(p);
      }
      return out;
    }

    /* settleFloating: 얹혀 있던 조각 중 겹침이 완전히 사라진 조각은 바닥으로 내려앉힌다(플래그를 직접 바꾼다).
     *   placeAny·removeSettled 가 호출한다. exceptPiece 자신은 새 층을 이미 계산했으므로 건드리지 않는다. */
    function settleFloating(puzzle, placements, exceptPiece) {
      if (!placements) return placements;
      for (var i = 0; i < PIECES.length; i++) {
        var p = PIECES[i];
        if (p === exceptPiece) continue;
        if (placements[p] && placements[p].floating === true && !overlapsOthers(puzzle, placements, p)) {
          placements[p].floating = false;
        }
      }
      return placements;
    }

    /* placeAny (v5): 겹침을 따지지 않고 보드 안에 그대로 내려놓는다(트레이로 돌아가지 않음).
     *    · 놓인 자리가 고정 조각·다른 조각(바닥 포함)과 겹치면 floating = true (위에 얹힘)
     *    · 겹침이 없으면 floating = false (바닥에 쏙 들어감)
     *    · 옮기면서 밑에 있던 얹힌 조각의 겹침이 사라지면 그 조각은 자동으로 바닥으로 내려앉는다.
     *    보드 밖 좌표는 clampToBoard 로 보드 안에 당긴다(8×8h 는 구멍을 피한 가장 가까운 자리).
     *    고정(잠금) 조각이거나 빠진 조각이 아니면 null. 원본 placements 는 바꾸지 않고 새 복사본을 돌려준다. */
    function placeAny(puzzle, placements, piece, o, x, y) {
      if (!ORIENTATIONS[piece] || !ORIENTATIONS[piece][o]) return null;
      if (puzzle) {
        if (puzzle.missing && puzzle.missing.indexOf(piece) < 0) return null;
        if (puzzle.locked) {
          for (var i = 0; i < puzzle.locked.length; i++) if (puzzle.locked[i].piece === piece) return null;
        }
      }
      var c = clampToBoard(piece, o, x, y);
      if (!c) return null;
      var next = clonePlacements(placements);
      next[piece] = { o: o, x: c.x, y: c.y, floating: false };
      next[piece].floating = overlapsOthers(puzzle, next, piece);
      settleFloating(puzzle, next, piece);
      return next;
    }

    /* removeSettled (v5): 조각을 보드에서 빼고, 그 위에 얹혀 있다가 겹침이 사라진 조각을 바닥으로 내려앉힌다. */
    function removeSettled(puzzle, placements, piece) {
      var next = remove(placements, piece);
      settleFloating(puzzle, next, piece);
      return next;
    }

    /* ── 보드 히트 테스트 (v6) ───────────────────────────────
     * pickPieceAtCell(state, col, row) → 조각 글자 또는 null (순수 함수).
     *   state = { puzzle, placements, selected? } · col, row 는 0부터 (열, 행).
     *   정확한 그리드 셀 판정 — 조각 svg/div 의 직사각형 바운딩 박스를 쓰지 않고
     *   그 조각이 실제로 덮은 5칸(cellsToBoard)에 (col,row)가 포함될 때만 그 조각이다.
     *   우선순위:
     *     0) 선택된 보드 조각(.piece.placed.selected, z-index 12) — 그 칸을 덮으면 selected
     *     1) 위 층(floating) 조각 중 그 칸을 실제로 덮은 조각 — 렌더 역순(PIECES 뒤쪽 = 나중에 그려져 위)
     *     2) 바닥(placed) 조각 중 그 칸을 실제로 덮은 조각 — 렌더 역순
     *     3) 그 외(빈칸 · 고정 빗금 조각 · 구멍 칸 · 보드 밖) → null */
    function pickPieceAtCell(state, col, row) {
      if (!state || !state.puzzle) return null;
      var placements = state.placements;
      if (!placements || typeof placements !== 'object') return null;
      var nx = Number(col), ny = Number(row);
      if (!isFinite(nx) || !isFinite(ny)) return null;
      var c = Math.floor(nx), r = Math.floor(ny);
      if (c < 0 || c >= cols || r < 0 || r >= rows) return null;
      var cell = r * cols + c;
      if (blockedSet[cell]) return null;   // v10: 8×8h 중앙 구멍 칸은 항상 null
      var puzzle = state.puzzle;
      /* v7: 선택된 보드 조각(.piece.placed.selected, z-index 12)은 시각적으로 맨 위 → 그 칸은 selected 우선.
       *   (selected 가 없거나 보드에 없으면(트레이) v6 그대로 floating 우선 → placed 순서) */
      var sel = state.selected;
      var k;
      if (sel && placements[sel]) {
        var sp = placements[sel];
        var sc = cellsToBoard(sel, sp.o, sp.x, sp.y);
        if (sc) for (k = 0; k < sc.length; k++) if (sc[k] === cell) return sel;
      }
      var floating = [], placed = [], i;
      for (i = PIECES.length - 1; i >= 0; i--) {
        var p = PIECES[i];
        var pl = placements[p];
        if (!pl) continue;
        if (isFloating(puzzle, placements, p)) floating.push(p);
        else placed.push(p);
      }
      for (var layer = 0; layer < 2; layer++) {
        var list = layer === 0 ? floating : placed;
        for (i = 0; i < list.length; i++) {
          var piece = list[i], pp = placements[piece];
          var cells = cellsToBoard(piece, pp.o, pp.x, pp.y);
          if (!cells) continue;
          for (k = 0; k < cells.length; k++) if (cells[k] === cell) return piece;
        }
      }
      return null;
    }

    /* isComplete (v5): 클리어 판정 — 12조각이 모두 바닥에(floating 0) 있고 겹침·구멍 침범 없이 60칸을 정확히 덮을 때만 */
    function isComplete(puzzle, placements) {
      if (!puzzle) return false;
      if (floatingPieces(puzzle, placements).length > 0) return false;
      return isValidBoardState(puzzle, placements);
    }

    /* ── Lv.12 고유 해답 정규화 키 (v5 → v10 보드별 대칭) ────
     *   보드 문자열: 격자 칸을 행 우선(y=0..rows-1, x=0..cols-1)으로 이어 붙인 문자열.
     *     각 칸 = 그 칸을 덮은 조각 글자(F I L N P T U V W X Y Z), 8×8h 구멍 4칸 = '.'.
     *   대칭: D2(6×10·5×12) = 원본 · 180° 회전 · 좌우반전(LR) · 상하반전(UD) 4가지
     *         D4(8×8h)      = 원본 · 90°·180°·270° 회전 · 좌우·상하 반전 · 주대각·반대각 대칭 8가지
     *   canonicalSolutionKey: 대칭 중 사전순으로 가장 앞서는 문자열.
     *     6×10 9356 → 2339 / 5×12 4040 → 1010 / 8×8h 520 → 65. */
    function transformGridString(s, kind) {
      var out = new Array(gridCells);
      for (var y = 0; y < rows; y++) {
        for (var x = 0; x < cols; x++) {
          var nx, ny;
          if (kind === 'id') { nx = x; ny = y; }
          else if (kind === 'r180') { nx = cols - 1 - x; ny = rows - 1 - y; }
          else if (kind === 'lr') { nx = cols - 1 - x; ny = y; }
          else if (kind === 'ud') { nx = x; ny = rows - 1 - y; }
          else if (kind === 'r90') { nx = rows - 1 - y; ny = x; }
          else if (kind === 'r270') { nx = y; ny = cols - 1 - x; }
          else if (kind === 'tr') { nx = y; ny = x; }
          else if (kind === 'atr') { nx = rows - 1 - y; ny = cols - 1 - x; }
          else { nx = x; ny = y; }
          out[ny * cols + nx] = s.charAt(y * cols + x);
        }
      }
      return out.join('');
    }
    var SYM_KINDS = symGroup === 'D4'
      ? ['id', 'r90', 'r180', 'r270', 'lr', 'ud', 'tr', 'atr']
      : ['id', 'r180', 'lr', 'ud'];

    function rotate180BoardString(s) {
      if (typeof s !== 'string' || s.length !== gridCells) return null;
      return transformGridString(s, 'r180');
    }
    function flipLRBoardString(s) {
      if (typeof s !== 'string' || s.length !== gridCells) return null;
      return transformGridString(s, 'lr');
    }
    function flipUDBoardString(s) {
      if (typeof s !== 'string' || s.length !== gridCells) return null;
      return transformGridString(s, 'ud');
    }
    function rotate90BoardString(s) {
      if (symGroup !== 'D4' || typeof s !== 'string' || s.length !== gridCells) return null;
      return transformGridString(s, 'r90');
    }
    function transposeBoardString(s) {
      if (symGroup !== 'D4' || typeof s !== 'string' || s.length !== gridCells) return null;
      return transformGridString(s, 'tr');
    }

    /* 보드 문자열 형식 검사 — 길이·구멍 칸 '.'·나머지 12조각 글자 */
    function isValidBoardString(s) {
      if (typeof s !== 'string' || s.length !== gridCells) return false;
      for (var i = 0; i < gridCells; i++) {
        var ch = s.charAt(i);
        if (blockedSet[i]) { if (ch !== BLOCKED_CHAR) return false; }
        else if (PIECES.indexOf(ch) < 0) return false;
      }
      return true;
    }

    function canonicalSolutionKey(s) {
      if (!isValidBoardString(s)) return null;
      var best = null;
      for (var i = 0; i < SYM_KINDS.length; i++) {
        var t = transformGridString(s, SYM_KINDS[i]);
        if (best === null || t < best) best = t;
      }
      return best;
    }

    /* placements(12조각이 겹침 없이 60칸을 덮은 상태) → 보드 문자열. 아니면 null */
    function boardStringFromPlacements(placements) {
      if (!placements) return null;
      var arr = new Array(gridCells), i;
      for (i = 0; i < gridCells; i++) arr[i] = blockedSet[i] ? BLOCKED_CHAR : null;
      var used = 0;
      for (var p in placements) {
        if (!Object.prototype.hasOwnProperty.call(placements, p)) continue;
        if (PIECES.indexOf(p) < 0) return null;
        var pl = placements[p];
        if (!pl) return null;
        var cells = cellsToBoard(p, pl.o, pl.x, pl.y);
        if (!cells) return null;
        for (var k = 0; k < cells.length; k++) {
          if (arr[cells[k]] !== null) return null;   // 겹침
          arr[cells[k]] = p;
        }
        used++;
      }
      if (used !== PIECES.length) return null;
      for (i = 0; i < gridCells; i++) if (arr[i] === null) return null;
      return arr.join('');
    }

    /* solution: [{piece, cells[5]}] (puzzle.solution) 또는 { F:[5], ... } (해답 모음 항목) → 보드 문자열 */
    function boardStringFromSolution(solution) {
      if (!solution) return null;
      var arr = new Array(gridCells), i;
      for (i = 0; i < gridCells; i++) arr[i] = blockedSet[i] ? BLOCKED_CHAR : null;
      function put(piece, cells) {
        if (PIECES.indexOf(piece) < 0 || !cells || cells.length !== 5) return false;
        for (var k = 0; k < 5; k++) {
          var c = cells[k];
          if (!(c >= 0 && c < gridCells) || blockedSet[c] || arr[c] !== null) return false;
          arr[c] = piece;
        }
        return true;
      }
      if (Array.isArray(solution)) {
        if (solution.length !== PIECES.length) return null;
        for (i = 0; i < solution.length; i++) {
          if (!solution[i] || !put(solution[i].piece, solution[i].cells)) return null;
        }
      } else if (typeof solution === 'object') {
        var n = 0;
        for (var p = 0; p < PIECES.length; p++) {
          var piece = PIECES[p];
          if (!solution[piece]) return null;
          if (!put(piece, solution[piece])) return null;
          n++;
        }
        if (n !== PIECES.length) return null;
      } else return null;
      for (i = 0; i < gridCells; i++) if (arr[i] === null) return null;
      return arr.join('');
    }
    function canonicalKeyFromPlacements(placements) {
      var s = boardStringFromPlacements(placements);
      return s ? canonicalSolutionKey(s) : null;
    }
    function canonicalKeyFromSolution(solution) {
      var s = boardStringFromSolution(solution);
      return s ? canonicalSolutionKey(s) : null;
    }

    /* 트레이 초기 방향 맵 {piece: o} */
    function initialTrayOrients(puzzle) {
      var out = {};
      puzzle.tray.forEach(function (t) { out[t.piece] = t.o; });
      return out;
    }

    /* 해답에서 해당 조각의 배치 */
    function solutionCellsOf(puzzle, piece) {
      for (var i = 0; i < puzzle.solution.length; i++) if (puzzle.solution[i].piece === piece) return puzzle.solution[i].cells;
      return null;
    }
    function solutionPlacementOf(puzzle, piece) {
      var cells = solutionCellsOf(puzzle, piece);
      if (!cells) return null;
      var pl = placementForCells(piece, cells);
      if (!pl) return null;
      return { piece: piece, o: pl.o, x: pl.x, y: pl.y, cells: cells };
    }

    /* ── 해답 탐색기 (정확 덮개 백트래킹 — 테스트·검증용) ────
     * 격자 최대 64칸을 32+32비트 마스크(lo: 0..31, hi: 32..63)로 덮는다.
     * 구멍 칸(blocked)은 처음부터 채워진 칸(빈칸 탐색에서 제외)으로 시작한다. */
    var _solverTable = null;
    function solverTable() {
      if (_solverTable) return _solverTable;
      var byCell = [];
      for (var c = 0; c < gridCells; c++) byCell.push([]);
      PIECES.forEach(function (piece, pi) {
        ORIENTATIONS[piece].forEach(function (or, o) {
          for (var y = 0; y <= rows - or.h; y++) {
            for (var x = 0; x <= cols - or.w; x++) {
              var cells = cellsToBoard(piece, o, x, y);
              if (!cells) continue;   // 8×8h 구멍을 덮는 배치는 제외
              var lo = 0, hi = 0;
              for (var i = 0; i < cells.length; i++) {
                if (cells[i] < 32) lo = (lo | (1 << cells[i])) >>> 0;
                else hi = (hi | (1 << (cells[i] - 32))) >>> 0;
              }
              var rec = { pi: pi, piece: piece, o: o, x: x, y: y, cells: cells, lo: lo, hi: hi };
              for (var k = 0; k < cells.length; k++) byCell[cells[k]].push(rec);
            }
          }
        });
      });
      _solverTable = byCell;
      return byCell;
    }
    var FULL_LO = gridCells >= 32 ? 0xFFFFFFFF : (((1 << gridCells) - 1) >>> 0);
    var _hiBits = gridCells - 32;
    var FULL_HI = _hiBits <= 0 ? 0 : (_hiBits >= 32 ? 0xFFFFFFFF : (((1 << _hiBits) - 1) >>> 0));

    function ctz32(v) {
      var n = 0;
      while ((v & 1) === 0) { v = v >>> 1; n++; }
      return n;
    }

    /* solveAll({limit, collect}) → { count, solutions:[{F:[...5], ...}] }
     *   6×10 9356 (= 2339 × 4) · 5×12 4040 (= 1010 × 4) · 8×8h 520 (= 65 × 8) */
    function solveAll(opts) {
      opts = opts || {};
      var limit = opts.limit > 0 ? opts.limit : Infinity;
      var byCell = solverTable();
      var out = [];
      var count = 0;
      var chosen = {};
      function rec(lo, hi, usedMask) {
        if (count >= limit) return;
        if (lo === FULL_LO && hi === FULL_HI) {
          count++;
          if (opts.collect !== false) {
            var sol = {};
            PIECES.forEach(function (p) {
              sol[p] = chosen[p].cells.slice().sort(function (a, b) { return a - b; });
            });
            out.push(sol);
          }
          return;
        }
        // 첫 빈칸 (구멍 칸은 이미 1)
        var c;
        var freeLo = ((~lo) & FULL_LO) >>> 0;
        if (freeLo) {
          c = ctz32(freeLo);
        } else {
          var freeHi = ((~hi) & FULL_HI) >>> 0;
          c = 32 + ctz32(freeHi);
        }
        var list = byCell[c];
        for (var i = 0; i < list.length; i++) {
          var r = list[i];
          if (usedMask & (1 << r.pi)) continue;
          if ((lo & r.lo) || (hi & r.hi)) continue;
          chosen[r.piece] = r;
          rec((lo | r.lo) >>> 0, (hi | r.hi) >>> 0, usedMask | (1 << r.pi));
          delete chosen[r.piece];
          if (count >= limit) return;
        }
      }
      rec(EMPTY_BOARD_LO, EMPTY_BOARD_HI, 0);
      return { count: count, solutions: out };
    }

    /* ═══════════════════════════════════════════════════════════
     *  v11 보조기능 — 순수 분석 (DOM·소리 무관 · v12: 흑백 패리티 삭제)
     *   · connectionCandidates: 연결선(출구 1칸) 그룹 병합 + 후보 조각 알파벳
     *   · piecePlacementCounts: 남은 조각별 놓을 수 있는 자리(덮는 칸 집합) 수
     *   · canSolve            : 현재 배치에서 풀 수 있는지 (노드 상한 백트래킹, 해답 비공개)
     *   모든 계산의 점유 칸 = 고정 조각 + 바닥에 정상적으로 놓인(겹치지 않고 보드 안·구멍 밖)
     *   조각. 위에 얹힌(floating) 조각은 점유에서 빼고 floating 목록으로 알려 준다(크래시·오판 없음).
     * ═══════════════════════════════════════════════════════════ */

    /* 분석용 점유 상태 — 구멍(blocked)·고정 조각·바닥 조각을 점유로 표시 */
    function analysisOccupancy(puzzle, placements) {
      var occ = new Array(gridCells), i, k;
      for (i = 0; i < gridCells; i++) occ[i] = blockedSet[i] ? 1 : 0;
      if (puzzle && puzzle.locked) {
        for (i = 0; i < puzzle.locked.length; i++) {
          var lc = puzzle.locked[i].cells;
          for (k = 0; k < lc.length; k++) if (lc[k] >= 0 && lc[k] < gridCells) occ[lc[k]] = 1;
        }
      }
      var floating = [], overlap = false, invalid = 0;
      if (placements) {
        for (var pi = 0; pi < PIECES.length; pi++) {
          var p = PIECES[pi];
          if (!Object.prototype.hasOwnProperty.call(placements, p)) continue;
          var pl = placements[p];
          if (!pl) continue;
          var cells = cellsToBoard(p, pl.o, pl.x, pl.y);
          if (!cells) { invalid++; continue; }
          if (isFloating(puzzle, placements, p)) { floating.push(p); continue; }
          for (k = 0; k < cells.length; k++) {
            if (occ[cells[k]]) overlap = true;
            occ[cells[k]] = 1;
          }
        }
      }
      return { occ: occ, floating: floating, overlap: overlap, invalid: invalid };
    }

    /* 빈칸(플레이 가능·점유 아님·구멍 아님)의 4방향 연결 구역 목록 (칸 번호 오름차순) */
    function emptyComponents(occ) {
      var seen = new Array(gridCells), out = [], i;
      for (i = 0; i < gridCells; i++) seen[i] = 0;
      for (i = 0; i < gridCells; i++) {
        if (occ[i] || seen[i]) continue;
        var cells = [], stack = [i];
        seen[i] = 1;
        while (stack.length) {
          var c = stack.pop();
          cells.push(c);
          var x = c % cols, y = (c - x) / cols;
          if (x > 0 && !occ[c - 1] && !seen[c - 1]) { seen[c - 1] = 1; stack.push(c - 1); }
          if (x < cols - 1 && !occ[c + 1] && !seen[c + 1]) { seen[c + 1] = 1; stack.push(c + 1); }
          if (y > 0 && !occ[c - cols] && !seen[c - cols]) { seen[c - cols] = 1; stack.push(c - cols); }
          if (y < rows - 1 && !occ[c + cols] && !seen[c + cols]) { seen[c + cols] = 1; stack.push(c + cols); }
        }
        cells.sort(function (a, b) { return a - b; });
        out.push(cells);
      }
      return out;
    }

    /* 공통 생성기 — 지금 판에서 놓을 수 있는 "유효 배치" 목록.
     *    · 남은 조각(트레이 = puzzle.missing 중 바닥에 놓이지 않은 조각) × 모든 방향(회전·대칭)
     *    · 다섯 칸 모두 빈칸(점유·구멍 아님)
     *    · 놓고 나서 남는 빈칸 연결 구역이 하나라도 5의 배수가 아니면 뺀다 (2·4번 공통 규칙) */
    function validPlacementList(puzzle, placements) {
      var st = analysisOccupancy(puzzle, placements);
      var occ = st.occ, i, k;
      var comps = emptyComponents(occ);
      var compOf = new Array(gridCells);
      for (i = 0; i < gridCells; i++) compOf[i] = -1;
      var badComps = 0;
      for (i = 0; i < comps.length; i++) {
        for (k = 0; k < comps[i].length; k++) compOf[comps[i][k]] = i;
        if (comps[i].length % 5 !== 0) badComps++;
      }
      var remaining = [];
      var missing = (puzzle && puzzle.missing) ? puzzle.missing : PIECES;
      var floatingSet = {};
      for (i = 0; i < st.floating.length; i++) floatingSet[st.floating[i]] = 1;
      for (i = 0; i < missing.length; i++) {
        var mp = missing[i];
        var pl = placements && placements[mp];
        var placedOk = !!(pl && cellsToBoard(mp, pl.o, pl.x, pl.y) && !floatingSet[mp]);
        if (!placedOk) remaining.push(mp);
      }
      var out = [];
      var removed = new Array(gridCells), seen = new Array(gridCells);
      for (i = 0; i < gridCells; i++) { removed[i] = 0; seen[i] = 0; }
      function regionOk(compIdx) {
        var comp = comps[compIdx], a;
        for (a = 0; a < comp.length; a++) seen[comp[a]] = 0;
        for (a = 0; a < comp.length; a++) {
          var start = comp[a];
          if (removed[start] || seen[start]) continue;
          var size = 0, stack = [start];
          seen[start] = 1;
          while (stack.length) {
            var c = stack.pop(); size++;
            var x = c % cols, y = (c - x) / cols;
            if (x > 0 && compOf[c - 1] === compIdx && !removed[c - 1] && !seen[c - 1]) { seen[c - 1] = 1; stack.push(c - 1); }
            if (x < cols - 1 && compOf[c + 1] === compIdx && !removed[c + 1] && !seen[c + 1]) { seen[c + 1] = 1; stack.push(c + 1); }
            if (y > 0 && compOf[c - cols] === compIdx && !removed[c - cols] && !seen[c - cols]) { seen[c - cols] = 1; stack.push(c - cols); }
            if (y < rows - 1 && compOf[c + cols] === compIdx && !removed[c + cols] && !seen[c + cols]) { seen[c + cols] = 1; stack.push(c + cols); }
          }
          if (size % 5 !== 0) return false;
        }
        return true;
      }
      for (var ri = 0; ri < remaining.length; ri++) {
        var piece = remaining[ri];
        var orients = ORIENTATIONS[piece];
        for (var o = 0; o < orients.length; o++) {
          var or = orients[o];
          for (var y = 0; y <= rows - or.h; y++) {
            for (var x = 0; x <= cols - or.w; x++) {
              var cells = cellsToBoard(piece, o, x, y);
              if (!cells) continue;   // 보드 밖 · 구멍 침범
              var hit = false;
              for (k = 0; k < 5; k++) if (occ[cells[k]]) { hit = true; break; }
              if (hit) continue;
              var ci = compOf[cells[0]];
              if (ci < 0) continue;
              if (badComps - (comps[ci].length % 5 !== 0 ? 1 : 0) > 0) continue;
              for (k = 0; k < 5; k++) removed[cells[k]] = 1;
              var okRegion = regionOk(ci);
              for (k = 0; k < 5; k++) removed[cells[k]] = 0;
              if (!okRegion) continue;
              out.push({ piece: piece, o: o, x: x, y: y, cells: cells.slice().sort(function (a, b) { return a - b; }) });
            }
          }
        }
      }
      var counts = {};
      for (i = 0; i < remaining.length; i++) counts[remaining[i]] = 0;
      for (i = 0; i < out.length; i++) counts[out[i].piece]++;
      return { list: out, counts: counts, remaining: remaining, floating: st.floating, overlap: st.overlap, invalid: st.invalid, components: comps };
    }

    /* 4. 조각별 남은 자리 수 — 남은 조각마다 유효 배치 수 (서로 다른 덮는 칸 집합 = 회전·대칭으로 칸이 다르면 따로 센다) */
    function piecePlacementCounts(puzzle, placements) {
      var vl = validPlacementList(puzzle, placements);
      return { counts: vl.counts, remaining: vl.remaining, total: vl.list.length, floating: vl.floating, overlap: vl.overlap, invalid: vl.invalid };
    }

    /* 2. 연결선 기반 후보 알파벳
     *   1) 빈칸마다 그룹 하나로 시작
     *   2) 5칸 미만 그룹의 인접 출구(그룹 밖 빈칸)가 한 칸뿐이면 그 칸의 그룹과 합침 (변화 없을 때까지 반복)
     *   3) 합친 그룹이 5칸 초과이거나 5칸 미만인데 출구가 0개면 불가능
     *   4) 남은 조각을 모든 방향으로 대서 그룹 전체를 덮고 빈칸에만 놓이며(5의 배수 유지) 후보인 조각
     *   5) 후보 3개 이하인 그룹만 UI가 알파벳 글자로 표시(0개 = 불가능, 1개 = 확정 느낌) */
    function connectionCandidates(puzzle, placements) {
      var st = analysisOccupancy(puzzle, placements);
      var occ = st.occ;
      var parent = new Array(gridCells), sz = new Array(gridCells);
      var i, k;
      for (i = 0; i < gridCells; i++) { parent[i] = i; sz[i] = 0; }
      var emptyCells = [];
      for (i = 0; i < gridCells; i++) if (!occ[i]) { emptyCells.push(i); sz[i] = 1; }
      function find(a) {
        while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; }
        return a;
      }
      function union(a, b) {
        var ra = find(a), rb = find(b);
        if (ra === rb) return false;
        if (sz[ra] < sz[rb]) { var t = ra; ra = rb; rb = t; }
        parent[rb] = ra; sz[ra] += sz[rb];
        return true;
      }
      function groupCellsOf(root) {
        var arr = [];
        for (var j = 0; j < emptyCells.length; j++) if (find(emptyCells[j]) === root) arr.push(emptyCells[j]);
        return arr;
      }
      function exitsOf(cells) {
        var inSet = {}, exits = {}, count = 0;
        for (var j = 0; j < cells.length; j++) inSet[cells[j]] = 1;
        for (j = 0; j < cells.length; j++) {
          var c = cells[j], x = c % cols, y = (c - x) / cols;
          var nb = [];
          if (x > 0) nb.push(c - 1);
          if (x < cols - 1) nb.push(c + 1);
          if (y > 0) nb.push(c - cols);
          if (y < rows - 1) nb.push(c + cols);
          for (var m = 0; m < nb.length; m++) {
            var n = nb[m];
            if (!inSet[n] && !occ[n] && !exits[n]) { exits[n] = 1; count++; }
          }
        }
        return { count: count, cells: exits };
      }
      var changed = true, guard = 0;
      while (changed && guard < 200) {
        changed = false; guard++;
        var roots = {}, rootList = [];
        for (i = 0; i < emptyCells.length; i++) {
          var r = find(emptyCells[i]);
          if (!roots[r]) { roots[r] = 1; rootList.push(r); }
        }
        for (i = 0; i < rootList.length; i++) {
          var root = find(rootList[i]);
          if (sz[root] >= 5) continue;
          var gcells = groupCellsOf(root);
          var ex = exitsOf(gcells);
          if (ex.count === 1) {
            var exitCell = null;
            for (var ek in ex.cells) { exitCell = parseInt(ek, 10); break; }
            if (union(root, exitCell)) changed = true;
          }
        }
      }
      var seenRoot = {}, finalGroups = [];
      for (i = 0; i < emptyCells.length; i++) {
        var fr = find(emptyCells[i]);
        if (!seenRoot[fr]) { seenRoot[fr] = { cells: [] }; finalGroups.push(seenRoot[fr]); }
        seenRoot[fr].cells.push(emptyCells[i]);
      }
      var vl = validPlacementList(puzzle, placements);
      var groups = [];
      for (i = 0; i < finalGroups.length; i++) {
        var gc = finalGroups[i].cells;
        gc.sort(function (a, b) { return a - b; });
        var ex2 = exitsOf(gc);
        var impossible = gc.length > 5 || (gc.length < 5 && ex2.count === 0);
        var cands = [];
        if (gc.length <= 5) {
          var candSet = {};
          for (var li = 0; li < vl.list.length; li++) {
            var rec = vl.list[li];
            var coversAll = true;
            for (k = 0; k < gc.length; k++) {
              if (rec.cells.indexOf(gc[k]) < 0) { coversAll = false; break; }
            }
            if (coversAll && !candSet[rec.piece]) { candSet[rec.piece] = 1; cands.push(rec.piece); }
          }
          cands.sort(function (a, b) { return PIECES.indexOf(a) - PIECES.indexOf(b); });
        }
        if (cands.length === 0) impossible = true;
        groups.push({ cells: gc, size: gc.length, exits: ex2.count, impossible: impossible, candidates: cands });
      }
      var anyImp = false;
      for (i = 0; i < groups.length; i++) if (groups[i].impossible) anyImp = true;
      return { groups: groups, impossible: anyImp, floating: vl.floating, overlap: vl.overlap, invalid: vl.invalid };
    }

    /* 5. 아직 풀 수 있나? — 현재 점유(고정 + 바닥 조각)를 고정하고 남은 빈칸을 남은 조각으로
     *    정확히 덮는 해가 있는지만 판정한다(해답 위치는 돌려주지 않는다).
     *    첫 빈칸(행 우선) 백트래킹 · 노드 상한(maxNodes) 초과 시 timeout.
     *    반환: { status: 'solvable' | 'unsolvable' | 'timeout', nodes, maxNodes, remainingCount }
     *    v16: 공통 탐색 solveCore(withSolution) — solveFromCurrent 는 찾은 해답 배치까지 돌려준다. */
    function solveCore(puzzle, placements, opts, withSolution) {
      opts = opts || {};
      var maxNodes = opts.maxNodes > 0 ? Math.floor(opts.maxNodes) : 80000;
      var st = analysisOccupancy(puzzle, placements);
      var occLo = 0, occHi = 0, i;
      for (i = 0; i < gridCells; i++) {
        if (!st.occ[i]) continue;
        if (i < 32) occLo = (occLo | (1 << i)) >>> 0;
        else occHi = (occHi | (1 << (i - 32))) >>> 0;
      }
      var remMask = 0, remaining = [];
      var missing = (puzzle && puzzle.missing) ? puzzle.missing : PIECES;
      var floatingSet = {};
      for (i = 0; i < st.floating.length; i++) floatingSet[st.floating[i]] = 1;
      for (i = 0; i < missing.length; i++) {
        var p = missing[i];
        var pl = placements && placements[p];
        var placedOk = !!(pl && cellsToBoard(p, pl.o, pl.x, pl.y) && !floatingSet[p]);
        if (!placedOk) { remMask |= (1 << PIECES.indexOf(p)); remaining.push(p); }
      }
      var emptyCount = 0;
      for (i = 0; i < gridCells; i++) if (!st.occ[i]) emptyCount++;
      if (emptyCount !== remaining.length * 5) {
        var inc = { status: 'unsolvable', nodes: 0, maxNodes: maxNodes, remainingCount: remaining.length, inconsistent: true };
        if (withSolution) inc.solution = null;
        return inc;
      }
      var byCell = solverTable();
      var nodes = 0, timedOut = false;
      var chosen = {};
      function search(lo, hi, mask) {
        if (lo === FULL_LO && hi === FULL_HI) return true;
        if (nodes >= maxNodes) { timedOut = true; return false; }
        nodes++;
        var c;
        var freeLo = ((~lo) & FULL_LO) >>> 0;
        if (freeLo) c = ctz32(freeLo);
        else { var freeHi = ((~hi) & FULL_HI) >>> 0; c = 32 + ctz32(freeHi); }
        var list = byCell[c];
        for (var j = 0; j < list.length; j++) {
          var r = list[j];
          if (!(mask & (1 << r.pi))) continue;
          if ((lo & r.lo) || (hi & r.hi)) continue;
          chosen[r.piece] = r;
          if (search((lo | r.lo) >>> 0, (hi | r.hi) >>> 0, mask & ~(1 << r.pi))) return true;
          delete chosen[r.piece];
          if (timedOut) return false;
        }
        return false;
      }
      var found = search(occLo, occHi, remMask);
      if (found) {
        var res = { status: 'solvable', nodes: nodes, maxNodes: maxNodes, remainingCount: remaining.length };
        if (withSolution) {
          var sol = {};
          for (i = 0; i < remaining.length; i++) {
            var rec = chosen[remaining[i]];
            if (!rec) continue;
            sol[rec.piece] = { o: rec.o, x: rec.x, y: rec.y, cells: rec.cells.slice().sort(function (a, b) { return a - b; }) };
          }
          res.solution = sol;
        }
        return res;
      }
      var out = { status: timedOut ? 'timeout' : 'unsolvable', nodes: nodes, maxNodes: maxNodes, remainingCount: remaining.length };
      if (withSolution) out.solution = null;
      return out;
    }
    function canSolve(puzzle, placements, opts) {
      return solveCore(puzzle, placements, opts, false);
    }
    /* v16: 현재 배치에서 남은 조각을 전부 덮는 실제 해답 1개.
     *    반환: { status, nodes, maxNodes, remainingCount, solution: { [piece]: {o,x,y,cells} } | null }
     *    solvable 이면 solution 은 남은 조각 전부의 배치 — 그대로 놓으면 클리어된다.
     *    unsolvable · timeout 이면 solution: null. canSolve 와 같은 점유·floating 규칙. */
    function solveFromCurrent(puzzle, placements, opts) {
      return solveCore(puzzle, placements, opts, true);
    }

    /* ── v22 보드별 레벨 목록 · 표시 번호 매핑 ───────────────
     *   levels()      : 이 보드의 실제 레벨 목록 (v24: 3보드 모두 [1..8,12])
     *   displayOf(lv) : 실제 레벨 → 화면 표시 번호 (3보드 모두 12 → 9). 없는 레벨이면 0
     *   actualOf(n)   : 화면 표시 번호 → 실제 레벨 (3보드 모두 9 → 12). 범위 밖이면 null
     *   resolveLevel  : 옛 저장·URL 의 9/10/11 이 남아 있으면 안전하게 8 로 폴백(목록 밖은 이전 유효 레벨)
     *   nextLevel     : 이 보드의 다음 레벨(실제). 3보드 모두 8 → 12(표시 Lv.9). 마지막이면 null
     *   maxStars()    : 이 보드의 최대 별 = 레벨 수 × 3 (27 / 27 / 27) */
    function levels() { return levelsList.slice(); }
    function levelCount() { return levelsList.length; }
    function maxStars() { return levelsList.length * 3; }
    function displayOf(actual) {
      var lv = Math.floor(Number(actual));
      var idx = levelsList.indexOf(lv);
      return idx >= 0 ? idx + 1 : 0;
    }
    function actualOf(display) {
      var n = Math.floor(Number(display));
      if (!isFinite(n) || n < 1 || n > levelsList.length) return null;
      return levelsList[n - 1];
    }
    function resolveLevel(actual) {
      var lv = Math.floor(Number(actual));
      if (!isFinite(lv)) lv = 1;
      lv = Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, lv));
      while (lv > MIN_LEVEL && levelsList.indexOf(lv) < 0) lv--;
      return lv;
    }
    function nextLevel(actual) {
      var lv = resolveLevel(actual);
      var idx = levelsList.indexOf(lv);
      if (idx < 0 || idx >= levelsList.length - 1) return null;
      return levelsList[idx + 1];
    }
    function prevLevel(actual) {
      var lv = resolveLevel(actual);
      var idx = levelsList.indexOf(lv);
      if (idx <= 0) return null;
      return levelsList[idx - 1];
    }

    return {
      id: boardId,
      boardId: boardId,
      levels: levels,
      levelCount: levelCount,
      maxStars: maxStars,
      displayOf: displayOf,
      actualOf: actualOf,
      resolveLevel: resolveLevel,
      nextLevel: nextLevel,
      prevLevel: prevLevel,
      label: label,
      short: short,
      cols: cols,
      rows: rows,
      gridCells: gridCells,         // 격자 칸 수 (6×10 60 · 5×12 60 · 8×8h 64)
      cells: playableCells,         // 덮어야 하는 칸 수 (항상 60)
      playableCells: playableCells,
      cellsCount: playableCells,
      blocked: blocked.slice(),
      blockedChar: BLOCKED_CHAR,
      symGroup: symGroup,
      symKinds: SYM_KINDS.slice(),
      total: total,
      LV12_TOTAL: total,
      bankVar: bankVar,
      bank: defaultBank,
      isBlockedCell: isBlockedCell,
      cellRC: cellRC,
      rcCell: rcCell,
      cellsToBoard: cellsToBoard,
      placementForCells: placementForCells,
      hashSeed: hashSeed,
      holeComponentCount: holeComponentCount,
      holeMetrics: holeMetrics,
      generatePuzzle: generatePuzzle,
      occupancy: occupancy,
      canPlace: canPlace,
      place: place,
      clampToBoard: clampToBoard,
      placeFree: placeFree,
      coverageCounts: coverageCounts,
      getOverlapCells: getOverlapCells,
      getPieceOverlapCells: getPieceOverlapCells,
      remove: remove,
      clonePlacements: clonePlacements,
      placedCount: placedCount,
      isValidBoardState: isValidBoardState,
      isComplete: isComplete,
      isFloating: isFloating,
      floatingPieces: floatingPieces,
      overlapsOthers: overlapsOthers,
      settleFloating: settleFloating,
      placeAny: placeAny,
      removeSettled: removeSettled,
      pickPieceAtCell: pickPieceAtCell,
      rotate180BoardString: rotate180BoardString,
      flipLRBoardString: flipLRBoardString,
      flipUDBoardString: flipUDBoardString,
      rotate90BoardString: rotate90BoardString,
      transposeBoardString: transposeBoardString,
      isValidBoardString: isValidBoardString,
      canonicalSolutionKey: canonicalSolutionKey,
      boardStringFromPlacements: boardStringFromPlacements,
      boardStringFromSolution: boardStringFromSolution,
      canonicalKeyFromPlacements: canonicalKeyFromPlacements,
      canonicalKeyFromSolution: canonicalKeyFromSolution,
      initialTrayOrients: initialTrayOrients,
      solutionCellsOf: solutionCellsOf,
      solutionPlacementOf: solutionPlacementOf,
      solveAll: solveAll,
      validPlacementList: validPlacementList,
      piecePlacementCounts: piecePlacementCounts,
      connectionCandidates: connectionCandidates,
      canSolve: canSolve,
      solveFromCurrent: solveFromCurrent
    };
  }

  /* ── 보드 인스턴스 캐시 · 활성 보드 ─────────────────────── */
  var BOARD_INSTANCES = {};
  BOARD_CONFIGS.forEach(function (c) { BOARD_INSTANCES[c.id] = makeBoard(c); });
  var activeBoard = BOARD_INSTANCES['6x10'];

  function normalizeBoardId(id) {
    if (id === undefined || id === null) return null;
    var s = String(id).toLowerCase().replace(/[×x]/g, 'x').replace(/[^a-z0-9]/g, '');
    if (s === '6x10' || s === '610') return '6x10';
    if (s === '5x12' || s === '512') return '5x12';
    if (s === '8x8h' || s === '8x8' || s === '8x8hole' || s === '8x8구멍') return '8x8h';
    return BOARD_IDS.indexOf(s) >= 0 ? s : null;
  }
  function getBoard(id) {
    var n = normalizeBoardId(id);
    return n ? BOARD_INSTANCES[n] : null;
  }
  function setActiveBoard(id) {
    var n = normalizeBoardId(id);
    if (n) activeBoard = BOARD_INSTANCES[n];
    return activeBoard;
  }
  function activeBoardId() { return activeBoard.id; }

  /* ── 최상위 API — v9 과 같은 이름. 활성 보드(기본 6×10)로 위임한다 ── */
  var api = {
    MIN_LEVEL: MIN_LEVEL,
    MAX_LEVEL: MAX_LEVEL,
    PIECES: PIECES,
    SOLUTION_BLOCK: SOLUTION_BLOCK,
    BLOCKED_CHAR: BLOCKED_CHAR,
    BOARD_IDS: BOARD_IDS,
    MAX_TOTAL_STARS: BOARD_CONFIGS.reduce(function (n, c) { return n + c.levels.length * 3; }, 0),
    BOARD_LIST: BOARD_CONFIGS.map(function (c) {
      return { id: c.id, label: c.label, short: c.short, cols: c.cols, rows: c.rows, blocked: c.blocked.slice(), sym: c.sym, total: c.total, levels: c.levels.slice(), levelCount: c.levels.length, maxStars: c.levels.length * 3 };
    }),
    getBoard: getBoard,
    setActiveBoard: setActiveBoard,
    activeBoardId: activeBoardId,
    normalizeBoardId: normalizeBoardId,
    rotateCells: rotateCells,
    mirrorCells: mirrorCells,
    orientationCount: orientationCount,
    rotateOrientation: rotateOrientation,
    flipOrientation: flipOrientation,
    orientation: orientation,
    mulberry32: mulberry32,
    clampLevel: clampLevel,
    STAR_THRESHOLDS: STAR_THRESHOLDS,
    starsForClears: starsForClears,
    nextStarThreshold: nextStarThreshold,
    STAR_RULES: STAR_RULES,
    LV12_STAR_THRESHOLDS: LV12_STAR_THRESHOLDS,
    starThresholdsForLevel: starThresholdsForLevel,
    starsForLevel: starsForLevel,
    nextStarThresholdForLevel: nextStarThresholdForLevel,
    threeStarThreshold: threeStarThreshold,
    nextPuzzleIdOnClear: nextPuzzleIdOnClear,
    clonePlacements: clonePlacements,
    remove: remove,
    placedCount: placedCount
  };

  /* 활성 보드 위임 함수 · 상수 (기존 v9 호출부 E.xxx 그대로 동작) */
  var DELEGATE_FNS = [
    'cellRC', 'rcCell', 'cellsToBoard', 'placementForCells', 'hashSeed', 'holeComponentCount', 'holeMetrics',
    'generatePuzzle', 'occupancy', 'canPlace', 'place', 'clampToBoard', 'placeFree', 'coverageCounts',
    'getOverlapCells', 'getPieceOverlapCells', 'isValidBoardState', 'isComplete', 'isFloating', 'floatingPieces',
    'overlapsOthers', 'settleFloating', 'placeAny', 'removeSettled', 'pickPieceAtCell',
    'rotate180BoardString', 'flipLRBoardString', 'flipUDBoardString', 'rotate90BoardString', 'transposeBoardString',
    'isValidBoardString', 'canonicalSolutionKey', 'boardStringFromPlacements', 'boardStringFromSolution',
    'canonicalKeyFromPlacements', 'canonicalKeyFromSolution', 'initialTrayOrients', 'solutionCellsOf',
    'solutionPlacementOf', 'solveAll', 'isBlockedCell',
    'validPlacementList', 'piecePlacementCounts', 'connectionCandidates', 'canSolve', 'solveFromCurrent',
    'levels', 'levelCount', 'maxStars', 'displayOf', 'actualOf', 'resolveLevel', 'nextLevel', 'prevLevel'
  ];
  DELEGATE_FNS.forEach(function (name) {
    api[name] = function () {
      return activeBoard[name].apply(activeBoard, arguments);
    };
  });
  Object.defineProperty(api, 'COLS', { enumerable: true, get: function () { return activeBoard.cols; } });
  Object.defineProperty(api, 'ROWS', { enumerable: true, get: function () { return activeBoard.rows; } });
  Object.defineProperty(api, 'CELLS', { enumerable: true, get: function () { return activeBoard.gridCells; } });
  Object.defineProperty(api, 'LV12_TOTAL', { enumerable: true, get: function () { return activeBoard.LV12_TOTAL; } });
  Object.defineProperty(api, 'BLOCKED', { enumerable: true, get: function () { return activeBoard.blocked.slice(); } });

  return api;
});
