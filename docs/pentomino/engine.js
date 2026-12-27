/* 펜토미노 — engine.js · 순수 규칙 엔진 (DOM·소리와 무관)
 *
 *  · 보드: 가로 6열(COLS) × 세로 10행(ROWS) = 60칸. 칸 번호 = 행*6 + 열 (0~59).
 *  · 12조각 자유 펜토미노(F I L N P T U V W X Y Z) — 회전·뒤집기 고유 모양 63가지.
 *  · 레벨 = 빠진 조각 수(Lv.1~Lv.12). Lv.k 는 검증된 완전 해답 하나에서 조각 k개를 빼고
 *    나머지 12-k 개를 고정(잠금)한다 → 정답이 항상 최소 1개 존재.
 *  · 퍼즐 생성은 결정적이다: (level, puzzleId) → 항상 같은 해답·고정 조각·트레이 방향.
 *    (나중에 온라인 1:1 스피드 대결에서 같은 시드로 같은 퍼즐을 재현하기 위한 설계)
 *  · 빠진 조각(빈칸) 선택 v2: k개 빠진 조각은 항상 변(상하좌우)으로 이어진 한 덩어리(연결 컴포넌트 1개)
 *    이고, 빈칸 5k칸의 바운딩 박스가 정사각형에 가장 가깝도록(종횡비 max(w,h)/min(w,h) 최소 →
 *    밀도 최대 → 외곽 둘레 최소) 점수화한 상위 후보 중에서 (level, puzzleId) 시드로 결정적으로 고른다.
 *
 *  브라우저: <script src="solutions.js?v=2"> → window.PENTOMINO_SOLUTIONS, window.PentominoEngine
 *  Node 테스트: require('./engine.js') + require('./solutions.js')
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PentominoEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var COLS = 6;
  var ROWS = 10;
  var CELLS = COLS * ROWS;
  var MIN_LEVEL = 1;
  var MAX_LEVEL = 12;
  var PIECES = ['F', 'I', 'L', 'N', 'P', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'];
  var SOLUTION_BLOCK = 12; // puzzleId 하나가 쓰는 해답 칸 수 (레벨 12개가 서로 다른 해답을 쓰도록)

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

  /* ── 좌표 유틸 ───────────────────────────────────────────── */
  function cellRC(c) { return [c % COLS, Math.floor(c / COLS)]; }
  function rcCell(x, y) { return y * COLS + x; }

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

  /* (piece, o, x, y) → 5칸 번호 배열. 보드 밖이면 null */
  function cellsToBoard(piece, o, x, y) {
    var or = ORIENTATIONS[piece][o];
    if (!or) return null;
    if (x < 0 || y < 0 || x + or.w > COLS || y + or.h > ROWS) return null;
    var out = new Array(or.cells.length), i;
    for (i = 0; i < or.cells.length; i++) {
      out[i] = (y + or.cells[i][1]) * COLS + (x + or.cells[i][0]);
    }
    return out;
  }

  /* 셀 다섯 개(번호) → { o, x, y } (해답 칸이 어떤 방향·위치인지) */
  function placementForCells(piece, cells) {
    if (!cells || cells.length !== 5) return null;
    var pts = [], minX = Infinity, minY = Infinity, i;
    for (i = 0; i < cells.length; i++) {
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

  /* ── 결정적 난수 ─────────────────────────────────────────── */
  function hashSeed(level, puzzleId) {
    var s = 'pentomino:L' + level + ':P' + puzzleId;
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

  /* ── 퍼즐 생성 (결정적) ──────────────────────────────────── */
  /* generatePuzzle(level, puzzleId, bank)
   *   bank 미지정 시 전역 PENTOMINO_SOLUTIONS / require 없이 root 에서 찾는다. */
  function defaultBank() {
    if (typeof globalThis !== 'undefined' && globalThis.PENTOMINO_SOLUTIONS) return globalThis.PENTOMINO_SOLUTIONS;
    if (typeof window !== 'undefined' && window.PENTOMINO_SOLUTIONS) return window.PENTOMINO_SOLUTIONS;
    if (typeof root !== 'undefined' && root.PENTOMINO_SOLUTIONS) return root.PENTOMINO_SOLUTIONS;
    return null;
  }

  /* ── 빈칸 덩어리 평가 (v2) ───────────────────────────────── */
  /* 변(상하좌우)으로 이어진 연결 컴포넌트 수 — 1이면 한 덩어리 */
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
        var x = c % COLS, y = Math.floor(c / COLS);
        if (x > 0 && set[c - 1] && !seen[c - 1]) { seen[c - 1] = 1; stack.push(c - 1); }
        if (x < COLS - 1 && set[c + 1] && !seen[c + 1]) { seen[c + 1] = 1; stack.push(c + 1); }
        if (y > 0 && set[c - COLS] && !seen[c - COLS]) { seen[c - COLS] = 1; stack.push(c - COLS); }
        if (y < ROWS - 1 && set[c + COLS] && !seen[c + COLS]) { seen[c + COLS] = 1; stack.push(c + COLS); }
      }
    }
    return comps;
  }

  /* 빈칸 칸 목록 → 바운딩 박스 w×h · 종횡비 max/min · 밀도(칸 수 ÷ 넓이) · 외곽 둘레 · 연결 컴포넌트 수 */
  function holeMetrics(cells) {
    var minX = COLS, maxX = -1, minY = ROWS, maxY = -1, set = {}, i;
    for (i = 0; i < cells.length; i++) {
      var c = cells[i], x = c % COLS, y = Math.floor(c / COLS);
      set[c] = 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    var w = maxX - minX + 1, h = maxY - minY + 1;
    var perimeter = 0;
    for (i = 0; i < cells.length; i++) {
      var cc = cells[i], cx = cc % COLS, cy = Math.floor(cc / COLS);
      if (cx === 0 || !set[cc - 1]) perimeter++;
      if (cx === COLS - 1 || !set[cc + 1]) perimeter++;
      if (cy === 0 || !set[cc - COLS]) perimeter++;
      if (cy === ROWS - 1 || !set[cc + COLS]) perimeter++;
    }
    var longSide = Math.max(w, h), shortSide = Math.min(w, h);
    return {
      w: w, h: h, area: w * h,
      ratio: longSide / shortSide,               // 1.0 = 정사각형에 가장 가까움
      density: cells.length / (w * h),           // 바운딩 박스 밀도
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

  /* 정렬: ① 종횡비 최소(정사각형) → ② 밀도 최대 → ③ 외곽 둘레 최소 → ④ 마스크 순(결정적) */
  function compareHoleCandidates(a, b) {
    var ma = a.metrics, mb = b.metrics;
    if (ma.ratio !== mb.ratio) return ma.ratio - mb.ratio;
    if (ma.density !== mb.density) return mb.density - ma.density;
    if (ma.perimeter !== mb.perimeter) return ma.perimeter - mb.perimeter;
    return a.mask - b.mask;
  }

  var HOLE_POOL_PERIMETER_SLACK = 2;   // 상위 후보 묶음에 넣는 둘레 여유(칸)

  /* 상위권 후보(종횡비·밀도가 최적과 같고 둘레가 최적+2 이하) 중에서 rnd 로 결정적 선택 */
  function selectMissingCandidate(cands, rnd) {
    cands.sort(compareHoleCandidates);
    var best = cands[0].metrics;
    var pool = cands.filter(function (c) {
      var m = c.metrics;
      return m.ratio === best.ratio &&
        m.density >= best.density - 1e-9 &&
        m.perimeter <= best.perimeter + HOLE_POOL_PERIMETER_SLACK;
    });
    var pick = Math.floor(rnd() * pool.length);
    if (pick >= pool.length) pick = pool.length - 1;
    return pool[pick];
  }

  function generatePuzzle(level, puzzleId, bank) {
    bank = bank || defaultBank();
    if (!bank || !bank.length) throw new Error('PENTOMINO_SOLUTIONS (해답 모음)이 없습니다');
    var lv = clampLevel(level);
    var pid = normPuzzleId(puzzleId);
    var si = mod((lv - 1) + SOLUTION_BLOCK * pid, bank.length);
    var sol = bank[si];
    var rnd = mulberry32(hashSeed(lv, pid));

    /* 빠질 조각 k개 결정 (v2) — 한 덩어리로 이어지고 정사각형에 가까운 빈칸을 만드는 조합 중
     * 상위권 후보에서 시드로 결정적 선택. (조각 간 인접 그래프가 연결돼 있어 k=1..12 모두 후보가 있다) */
    var holeCands = holeCandidates(sol, lv);
    if (!holeCands.length) throw new Error('빈칸 후보 없음: L' + lv + ' 해답 ' + si);
    var chosenHole = selectMissingCandidate(holeCands, rnd);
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
      level: lv,
      puzzleId: pid,
      cols: COLS,
      rows: ROWS,
      solutionIndex: si,
      solution: solution,            // 12조각 완전 해답 [{piece, cells[5]}...]
      locked: locked,                // 고정(잠금) 조각 12-lv개
      missing: missing,              // 빠진 조각 lv개 (조각 순서 F I L N P T U V W X Y Z)
      holes: holes,                  // 비어 있는 칸 5*lv개 (오름차순)
      tray: tray                     // [{piece, o}] — 트레이 초기 방향
    };
  }

  /* ── 배치 판정 ───────────────────────────────────────────── */
  /* 점유 칸 집합 (고정 + 내가 놓은 조각 전부 또는 excludePiece 제외) → boolean[60] */
  function occupancy(puzzle, placements, excludePiece) {
    var occ = new Array(CELLS);
    var i, k;
    for (i = 0; i < CELLS; i++) occ[i] = 0; // 0=빈칸, 1=점유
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

  /* canPlace: 조각을 (o,x,y)에 놓을 수 있는가 — 보드 안·겹침 없음. 같은 조각의 기존 배치는 무시 */
  function canPlace(puzzle, placements, piece, o, x, y) {
    var cells = cellsToBoard(piece, o, x, y);
    if (!cells) return false;
    var occ = occupancy(puzzle, placements, piece);
    for (var i = 0; i < cells.length; i++) if (occ[cells[i]]) return false;
    return true;
  }

  function clonePlacements(placements) {
    var out = {};
    if (placements) for (var p in placements) {
      if (Object.prototype.hasOwnProperty.call(placements, p)) out[p] = { o: placements[p].o, x: placements[p].x, y: placements[p].y };
    }
    return out;
  }

  /* place: 새 placements 복사본을 돌려준다. 불가하면 null */
  function place(puzzle, placements, piece, o, x, y) {
    if (!canPlace(puzzle, placements, piece, o, x, y)) return null;
    var next = clonePlacements(placements);
    next[piece] = { o: o, x: x, y: y };
    return next;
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

  /* isComplete: 빠진 조각을 전부 놓았고 60칸이 빈칸·겹침 없이 덮였는가 */
  function isComplete(puzzle, placements) {
    if (!puzzle) return false;
    if (placedCount(placements) !== puzzle.missing.length) return false;
    var occ = occupancy(puzzle, placements, null);
    for (var i = 0; i < CELLS; i++) if (!occ[i]) return false;
    // 겹침 검사: 덮인 칸 수 합 = 5*(고정 + 배치) = 60
    var covered = 5 * puzzle.locked.length;
    for (var p in placements) if (Object.prototype.hasOwnProperty.call(placements, p)) covered += 5;
    if (covered !== CELLS) return false;
    // 배치가 서로 겹치지 않는지: 각 배치 칸이 모두 서로 다름을 확인
    var seen = {};
    for (var q in placements) {
      if (!Object.prototype.hasOwnProperty.call(placements, q)) continue;
      var pl = placements[q];
      var cells = cellsToBoard(q, pl.o, pl.x, pl.y);
      if (!cells) return false;
      for (var k = 0; k < cells.length; k++) {
        if (seen[cells[k]]) return false;
        seen[cells[k]] = 1;
      }
      for (var m = 0; m < cells.length; m++) {
        var lockedHit = false;
        for (var li = 0; li < puzzle.locked.length; li++) {
          if (puzzle.locked[li].cells.indexOf(cells[m]) >= 0) { lockedHit = true; break; }
        }
        if (lockedHit) return false;
      }
    }
    return true;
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

  /* ── 해답 탐색기 (정확 덮개 백트래킹 — 테스트·검증용) ────── */
  /* 모든 고유 방향을 보드에 놓았을 때의 배치 목록: 셀 → [{pi, o, x, y, cells, lo, hi}] */
  var _solverTable = null;
  function solverTable() {
    if (_solverTable) return _solverTable;
    var byCell = [];
    for (var c = 0; c < CELLS; c++) byCell.push([]);
    PIECES.forEach(function (piece, pi) {
      ORIENTATIONS[piece].forEach(function (or, o) {
        for (var y = 0; y <= ROWS - or.h; y++) {
          for (var x = 0; x <= COLS - or.w; x++) {
            var cells = cellsToBoard(piece, o, x, y);
            var lo = 0, hi = 0;
            for (var i = 0; i < cells.length; i++) {
              if (cells[i] < 30) lo |= (1 << cells[i]);
              else hi |= (1 << (cells[i] - 30));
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
  var FULL_LO = (1 << 30) - 1;
  var FULL_HI = (1 << (CELLS - 30)) - 1;

  /* solveAll({limit}) → { count, solutions:[{F:[...5], ...}] } — 보드 방향까지 구분한 전체 해답 수는 9356 (= 2339 × 4 대칭) */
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
      // 첫 빈칸
      var c;
      var freeLo = (~lo) & FULL_LO;
      if (freeLo) {
        c = 0;
        while (((freeLo >>> c) & 1) === 0) c++;
      } else {
        var freeHi = (~hi) & FULL_HI;
        c = 30;
        while (((freeHi >>> (c - 30)) & 1) === 0) c++;
      }
      var list = byCell[c];
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (usedMask & (1 << r.pi)) continue;
        if ((lo & r.lo) || (hi & r.hi)) continue;
        chosen[r.piece] = r;
        rec(lo | r.lo, hi | r.hi, usedMask | (1 << r.pi));
        delete chosen[r.piece];
        if (count >= limit) return;
      }
    }
    rec(0, 0, 0);
    return { count: count, solutions: out };
  }

  return {
    COLS: COLS,
    ROWS: ROWS,
    CELLS: CELLS,
    MIN_LEVEL: MIN_LEVEL,
    MAX_LEVEL: MAX_LEVEL,
    PIECES: PIECES,
    SOLUTION_BLOCK: SOLUTION_BLOCK,
    cellRC: cellRC,
    rcCell: rcCell,
    rotateCells: rotateCells,
    mirrorCells: mirrorCells,
    orientationCount: orientationCount,
    rotateOrientation: rotateOrientation,
    flipOrientation: flipOrientation,
    orientation: orientation,
    cellsToBoard: cellsToBoard,
    placementForCells: placementForCells,
    hashSeed: hashSeed,
    mulberry32: mulberry32,
    clampLevel: clampLevel,
    holeComponentCount: holeComponentCount,
    holeMetrics: holeMetrics,
    generatePuzzle: generatePuzzle,
    occupancy: occupancy,
    canPlace: canPlace,
    place: place,
    remove: remove,
    clonePlacements: clonePlacements,
    placedCount: placedCount,
    isComplete: isComplete,
    initialTrayOrients: initialTrayOrients,
    solutionCellsOf: solutionCellsOf,
    solutionPlacementOf: solutionPlacementOf,
    solveAll: solveAll
  };
});
