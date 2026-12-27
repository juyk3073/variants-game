/* 펜토미노 — engine.js · 순수 규칙 엔진 (DOM·소리와 무관)
 *
 *  · 보드: 가로 6열(COLS) × 세로 10행(ROWS) = 60칸. 칸 번호 = 행*6 + 열 (0~59).
 *  · 12조각 자유 펜토미노(F I L N P T U V W X Y Z) — 회전·뒤집기 고유 모양 63가지.
 *  · 레벨 = 빠진 조각 수(Lv.1~Lv.12). Lv.k 는 검증된 완전 해답 하나에서 조각 k개를 빼고
 *    나머지 12-k 개를 고정(잠금)한다 → 정답이 항상 최소 1개 존재.
 *  · 퍼즐 생성은 결정적이다: (level, puzzleId) → 항상 같은 해답·고정 조각·트레이 방향.
 *    (나중에 온라인 1:1 스피드 대결에서 같은 시드로 같은 퍼즐을 재현하기 위한 설계)
 *
 *  브라우저: <script src="solutions.js?v=1"> → window.PENTOMINO_SOLUTIONS, window.PentominoEngine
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

  function generatePuzzle(level, puzzleId, bank) {
    bank = bank || defaultBank();
    if (!bank || !bank.length) throw new Error('PENTOMINO_SOLUTIONS (해답 모음)이 없습니다');
    var lv = clampLevel(level);
    var pid = normPuzzleId(puzzleId);
    var si = mod((lv - 1) + SOLUTION_BLOCK * pid, bank.length);
    var sol = bank[si];
    var rnd = mulberry32(hashSeed(lv, pid));

    /* 빠질 조각 k개 결정 — 피셔-예이츠 셔플 후 앞 k개 */
    var order = PIECES.slice();
    for (var i = order.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var tmp = order[i]; order[i] = order[j]; order[j] = tmp;
    }
    var missingSet = {};
    order.slice(0, lv).forEach(function (p) { missingSet[p] = true; });
    var missing = PIECES.filter(function (p) { return missingSet[p]; });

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
