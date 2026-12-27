/* 펜토미노 — script.js · 화면·입력·상태·저장 (v4)
 *  · 레벨 선택(12개) → 퍼즐 화면(보드 6×10 + 컨트롤 5개 + 트레이)
 *  · v4 겹침 금지: 보드에 놓인 다른 조각·고정 조각과 1칸이라도 겹치는 자리에는 내려놓을 수 없다
 *          (engine.canPlace / engine.place 기준). 빈칸이 안 맞아도 겹치지 않는 자리는 그대로 자유롭게 놓는다.
 *          드래그 중 겹치는 자리는 붉은 경고 미리보기(고스트·겹침 칸)를 보여 주고, 놓으면 트레이/직전 위치로
 *          되돌아가며 가벼운 흔들림 + invalid 효과음 + 토스트. 클리어는 12조각이 모두 보드 안에 있고
 *          겹침 없이 60칸을 정확히 덮을 때만(engine.isComplete = isValidBoardState).
 *  · v3 탭: 한 번 탭 = 시계 90° 회전 / 두 번 탭(DOUBLE_TAP_MS 260ms 안) = 좌우 뒤집기 —
 *          트레이 조각·보드에 놓인 조각 모두. 회전·뒤집기는 FLIP 기반 180ms 부드러운 전환.
 *          v4: 보드 조각을 회전·뒤집었을 때 clampToBoard 후에도 다른 조각과 겹치면 적용하지 않고
 *          원래 방향 유지 + shake + invalid 효과음 + 토스트(첫 탭 회전이 막혀도 두 번째 탭의 flip(before)는 독립 검사).
 *  · v3 빼기: 보드 조각을 트레이 쪽으로 끌어 내리거나, 선택 후 하단 '빼기' 버튼.
 *  · v3 별: 레벨별 누적 클리어 횟수(clearedCounts) 5회 ★ · 10회 ★★ · 20회 ★★★ (최대 3개).
 *  · 저장(localStorage 'pentomino.save.v1'): 클리어 여부 · 누적 클리어 횟수 · 레벨별 최고 시간 · 레벨별 퍼즐 번호
 *  · 향후 온라인 1:1 스피드 대결 연동을 위해 window.PentominoGame.getState() 로
 *    { level, puzzleId, placedCount, totalToPlace, placements, elapsedMs, cleared, clearedCount, stars, overlapCells ... } 를 읽을 수 있고,
 *    같은 (level, puzzleId) 는 항상 같은 퍼즐(engine.generatePuzzle — 결정적)을 만든다.
 */
(function () {
  'use strict';

  var E = window.PentominoEngine;
  var SOL = window.PENTOMINO_SOLUTIONS;
  var Snd = window.PentominoSound;

  var SAVE_KEY = 'pentomino.save.v1';
  var TAP_DIST = 7;
  var DRAG_LIFT_RATIO = 1.15;
  var DOUBLE_TAP_MS = 260;   // 두 번째 탭이 이 시간 안이면 좌우 뒤집기
  var ANIM_MS = 180;         // 회전·뒤집기 전환 시간 (CSS cubic-bezier(0.22, 1, 0.36, 1))
  var ANIM_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

  var PIECE_COLORS = {
    F: '#d2536b', I: '#e08a3c', L: '#e3bd45', N: '#9aa83f', P: '#57a05f', T: '#3fa4a0',
    U: '#3f7fd0', V: '#6a64c8', W: '#9a62c0', X: '#cf5fa6', Y: '#a5653f', Z: '#4c87a8'
  };

  /* ── DOM ─────────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  var appEl = $('app');
  var screenLevels = $('screenLevels'), screenGame = $('screenGame');
  var levelGrid = $('levelGrid'), heroMark = $('heroMark');
  var btnHowto = $('btnHowto'), levelsSfx = $('levelsSfx'), levelsBgm = $('levelsBgm');
  var btnBack = $('btnBack'), lvNum = $('lvNum'), tbPlaced = $('tbPlaced'), tbTotal = $('tbTotal'), timerEl = $('timer');
  var btnMenu = $('btnMenu'), stage = $('stage'), board = $('board'), pieceLayer = $('pieceLayer'), overlapLayer = $('overlapLayer'), toastEl = $('toast');
  var btnRotate = $('btnRotate'), btnFlip = $('btnFlip'), btnRemove = $('btnRemove'), btnUndo = $('btnUndo'), btnHint = $('btnHint');
  var tray = $('tray'), trayInner = $('trayInner'), dragLayer = $('dragLayer');
  var clearOverlay = $('clearOverlay'), clearTitle = $('clearTitle'), clearSub = $('clearSub'), clearBadge = $('clearBadge');
  var clearStars = $('clearStars'), clearStarMsg = $('clearStarMsg');
  var clearTime = $('clearTime'), clearHints = $('clearHints'), clearBest = $('clearBest');
  var clearNext = $('clearNext'), clearOther = $('clearOther'), clearLevels = $('clearLevels');
  var menuSheet = $('menuSheet'), menuTitle = $('menuTitle'), menuReset = $('menuReset'), menuOther = $('menuOther');
  var menuHelp = $('menuHelp'), menuSfx = $('menuSfx'), menuBgm = $('menuBgm'), menuLevels = $('menuLevels');
  var helpSheet = $('helpSheet'), helpClose = $('helpClose');

  /* ── 색 밝기 → 어두운 글자 여부 ──────────────────────── */
  function relLum(hex) {
    var r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
    function lin(v) { return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }
  var DARK_LABEL = {};
  E.PIECES.forEach(function (p) { if (relLum(PIECE_COLORS[p]) > 0.26) DARK_LABEL[p] = 1; });

  /* ── 저장 ─────────────────────────────────────────────── */
  /* v2 저장 형식: clearedCounts[level] = 누적 클리어 횟수. 예전 v1 의 cleared[level]=true 는
   * clearedCounts[level]=1 로 옮겨 준다(기존 기록 호환). cleared[level] 은 clearedCounts>0 과 같다. */
  function loadSave() {
    var s = { v: 2, cleared: {}, clearedCounts: {}, best: {}, puzzleIds: {} };
    try {
      var raw = window.localStorage && window.localStorage.getItem(SAVE_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          var k;
          if (o.clearedCounts) for (k in o.clearedCounts) {
            var lv0 = parseInt(k, 10);
            var cnt = Math.floor(Number(o.clearedCounts[k]));
            if (lv0 >= 1 && lv0 <= E.MAX_LEVEL && isFinite(cnt) && cnt > 0) s.clearedCounts[lv0] = Math.min(999999, cnt);
          }
          if (o.cleared) for (k in o.cleared) {
            var lv1 = parseInt(k, 10);
            if (o.cleared[k] && lv1 >= 1 && lv1 <= E.MAX_LEVEL && !s.clearedCounts[lv1]) s.clearedCounts[lv1] = 1;
          }
          if (o.best) for (k in o.best) {
            var lv2 = parseInt(k, 10);
            if (lv2 >= 1 && lv2 <= E.MAX_LEVEL && isFinite(o.best[k]) && o.best[k] > 0) s.best[lv2] = Math.round(o.best[k]);
          }
          if (o.puzzleIds) for (k in o.puzzleIds) {
            var lv3 = parseInt(k, 10);
            if (lv3 >= 1 && lv3 <= E.MAX_LEVEL && isFinite(o.puzzleIds[k]) && o.puzzleIds[k] >= 0) s.puzzleIds[lv3] = Math.floor(o.puzzleIds[k]);
          }
        }
      }
    } catch (e) { /* 저장소를 못 쓰는 환경 무시 */ }
    for (var lv in s.clearedCounts) s.cleared[lv] = true;
    return s;
  }
  function writeSave() {
    try { window.localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {}
  }
  function clearedCountOf(lv) { return save.clearedCounts[lv] || 0; }
  function starsOf(lv) { return E.starsForClears(clearedCountOf(lv)); }

  /* ── 상태 ─────────────────────────────────────────────── */
  var save = loadSave();
  var screen = 'levels';
  var puzzle = null;
  var level = 1, puzzleId = 0;
  var placements = {};       // 내가 보드에 놓은 조각 { piece: {o,x,y} }
  var trayO = {};            // 트레이 조각의 현재 방향 { piece: o }
  var selected = null;       // 선택된 조각 (문자) — 트레이 조각이거나 보드에 놓인 조각
  var undoStack = [];
  var hintPiece = null;
  var hintsUsed = 0;
  var cleared = false;
  var sheetOpen = false;
  var popPiece = null;
  var cs = 56, tcs = 15;     // 보드 칸 px · 트레이 칸 px
  var snapEl = null;
  var drag = null;
  var lastTap = null;        // { piece, source, time, beforeO, afterO } — 두 번 탭 판정용 (afterO = 첫 탭 결과 방향)
  var previewOverlap = null; // 드래그 중 미리 보여 줄 겹침 칸 (없으면 null → 실제 겹침 칸)
  var clearTimer = 0, toastTimer = 0;

  /* ── 타이머 ───────────────────────────────────────────── */
  var timerAccum = 0, timerSince = 0, timerOn = false, pageSuspended = false;
  function timerNow() { return timerAccum + (timerOn ? (performance.now() - timerSince) : 0); }
  function syncTimer() {
    var run = screen === 'game' && !cleared && !sheetOpen && !document.hidden && !pageSuspended && !!puzzle;
    if (run && !timerOn) { timerSince = performance.now(); timerOn = true; }
    else if (!run && timerOn) { timerAccum += performance.now() - timerSince; timerOn = false; }
  }
  function timerReset() { timerAccum = 0; timerSince = performance.now(); timerOn = false; syncTimer(); }
  function fmtTime(ms) {
    var s = Math.floor(Math.max(0, ms) / 1000);
    var m = Math.floor(s / 60); s = s % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function updateTimerDisplay() { timerEl.textContent = fmtTime(timerNow()); }
  window.setInterval(function () { if (screen === 'game' && timerOn) updateTimerDisplay(); }, 200);

  /* ── SVG 조각 그리기 ──────────────────────────────────── */
  var pathCache = {};
  function f3(n) { return (Math.round(n * 1000) / 1000).toString(); }

  /* 다각형 합집합 외곽선(둥근 모서리) SVG path — 셀 좌표(정수, 바운딩박스 최소 0) */
  function polyominoPath(cells) {
    var ck = '';
    for (var i = 0; i < cells.length; i++) ck += cells[i][0] + ',' + cells[i][1] + ';';
    if (pathCache[ck]) return pathCache[ck];
    var set = {};
    for (i = 0; i < cells.length; i++) set[cells[i][0] + ',' + cells[i][1]] = 1;
    function has(x, y) { return set[x + ',' + y] === 1; }
    var out = {};
    for (i = 0; i < cells.length; i++) {
      var x = cells[i][0], y = cells[i][1];
      if (!has(x, y - 1)) out[x + ',' + y] = [x + 1, y];
      if (!has(x + 1, y)) out[(x + 1) + ',' + y] = [x + 1, y + 1];
      if (!has(x, y + 1)) out[(x + 1) + ',' + (y + 1)] = [x, y + 1];
      if (!has(x - 1, y)) out[x + ',' + (y + 1)] = [x, y];
    }
    var startKey = null;
    for (var k in out) { startKey = k; break; }
    var sk = startKey.split(',');
    var sx0 = +sk[0], sy0 = +sk[1], cx = sx0, cy = sy0;
    var pts = [], guard = 0;
    do {
      pts.push([cx, cy]);
      var nx = out[cx + ',' + cy];
      cx = nx[0]; cy = nx[1];
      guard++;
    } while (!(cx === sx0 && cy === sy0) && guard < 200);
    var n = pts.length;
    var R = 0.18, RC = 0.07;
    var d = '';
    for (i = 0; i < n; i++) {
      var p = pts[(i + n - 1) % n], c = pts[i], q = pts[(i + 1) % n];
      var inx = Math.sign(c[0] - p[0]), iny = Math.sign(c[1] - p[1]);
      var outx = Math.sign(q[0] - c[0]), outy = Math.sign(q[1] - c[1]);
      var cross = inx * outy - iny * outx;
      var convex = cross > 0;
      var r = convex ? R : RC;
      var ex = c[0] - inx * r, ey = c[1] - iny * r;
      var ox = c[0] + outx * r, oy = c[1] + outy * r;
      d += (i === 0 ? 'M' : 'L') + f3(ex) + ' ' + f3(ey);
      d += 'A' + r + ' ' + r + ' 0 0 ' + (convex ? 1 : 0) + ' ' + f3(ox) + ' ' + f3(oy);
    }
    d += 'Z';
    pathCache[ck] = d;
    return d;
  }

  function labelCell(cells) {
    var cx = 0, cy = 0, i;
    for (i = 0; i < cells.length; i++) { cx += cells[i][0] + 0.5; cy += cells[i][1] + 0.5; }
    cx /= cells.length; cy /= cells.length;
    var best = cells[0], bd = Infinity;
    for (i = 0; i < cells.length; i++) {
      var dx = cells[i][0] + 0.5 - cx, dy = cells[i][1] + 0.5 - cy;
      var dd = dx * dx + dy * dy;
      if (dd < bd) { bd = dd; best = cells[i]; }
    }
    return [best[0] + 0.5, best[1] + 0.5];
  }

  /* pieceMarkup(piece, relCells, w, h, px, opts) → <svg class="piece …"> 문자열 */
  function pieceMarkup(piece, relCells, w, h, px, opts) {
    opts = opts || {};
    var d = polyominoPath(relCells);
    var lc = labelCell(relCells);
    var cls = 'piece' + (opts.cls ? ' ' + opts.cls : '');
    var style = 'width:' + (w * px) + 'px;height:' + (h * px) + 'px;' + (opts.style || '');
    var html = '<svg class="' + cls + '" data-piece="' + piece + '" viewBox="0 0 ' + w + ' ' + h + '"' +
      ' width="' + (w * px) + '" height="' + (h * px) + '" style="' + style + '" aria-hidden="true">' +
      '<path class="shape" d="' + d + '"/>';
    if (opts.hatch) html += '<path class="hatch" d="' + d + '"/>';
    if (opts.gloss) html += '<path class="gloss" d="' + d + '"/>';
    if (!opts.noLabel) {
      html += '<text class="plabel' + (DARK_LABEL[piece] ? ' dark' : '') + '" x="' + lc[0] + '" y="' + lc[1] + '"' +
        ' font-size="0.46" text-anchor="middle" dominant-baseline="central">' + piece + '</text>';
    }
    html += '</svg>';
    return html;
  }

  function bboxOfCells(cells) {
    var minX = 99, minY = 99, maxX = -1, maxY = -1, i;
    for (i = 0; i < cells.length; i++) {
      var x = cells[i] % E.COLS, y = Math.floor(cells[i] / E.COLS);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    var rel = [];
    for (i = 0; i < cells.length; i++) rel.push([cells[i] % E.COLS - minX, Math.floor(cells[i] / E.COLS) - minY]);
    return { minX: minX, minY: minY, w: maxX - minX + 1, h: maxY - minY + 1, rel: rel };
  }

  /* ── 보드 · 트레이 렌더 ──────────────────────────────── */
  function waveDelay(bb) {
    var d = (bb.minX + (E.ROWS - 1 - bb.minY)) * 26;
    return Math.max(0, Math.min(560, d));
  }

  function renderBoardPieces(excludePiece) {
    if (!puzzle) return;
    var html = '';
    puzzle.locked.forEach(function (lp) {
      var bb = bboxOfCells(lp.cells);
      html += pieceMarkup(lp.piece, bb.rel, bb.w, bb.h, cs, {
        cls: 'locked', hatch: true,
        style: 'left:' + bb.minX * cs + 'px;top:' + bb.minY * cs + 'px;--wv:' + waveDelay(bb) + 'ms;'
      });
    });
    E.PIECES.forEach(function (p) {
      var pl = placements[p];
      if (!pl || p === excludePiece) return;
      var cells = E.cellsToBoard(p, pl.o, pl.x, pl.y);
      if (!cells) return;
      var bb = bboxOfCells(cells);
      html += pieceMarkup(p, bb.rel, bb.w, bb.h, cs, {
        cls: 'placed' + (selected === p ? ' selected' : '') + (popPiece === p ? ' pop' : ''), gloss: true,
        style: 'left:' + bb.minX * cs + 'px;top:' + bb.minY * cs + 'px;--wv:' + waveDelay(bb) + 'ms;'
      });
    });
    if (hintPiece && !placements[hintPiece]) {
      var hc = E.solutionCellsOf(puzzle, hintPiece);
      if (hc) {
        var hb = bboxOfCells(hc);
        html += pieceMarkup(hintPiece, hb.rel, hb.w, hb.h, cs, {
          cls: 'ghost hint', noLabel: true,
          style: 'left:' + hb.minX * cs + 'px;top:' + hb.minY * cs + 'px;'
        });
      }
    }
    pieceLayer.innerHTML = html;
    snapEl = null;
    renderOverlapLayer();
  }

  /* ── 겹침 경고 레이어 (v3) ─────────────────────────────
   * 실제 겹침 칸(고정↔사용자, 사용자↔사용자)을 붉은 대각선 빗금 + 붉은 테두리로 표시.
   * 드래그 중에는 내려놓을 자리에서 겹칠 칸을 미리 보여 준다(previewOverlap). */
  function renderOverlapLayer() {
    if (!overlapLayer) return;
    if (!puzzle) { overlapLayer.innerHTML = ''; return; }
    var preview = previewOverlap !== null;
    var cells = preview ? previewOverlap : E.getOverlapCells(puzzle, placements);
    var html = '';
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i], x = c % E.COLS, y = Math.floor(c / E.COLS);
      html += '<span class="ov-cell' + (preview ? ' preview' : '') + '" data-cell="' + c + '" style="left:' + (x * cs) + 'px;top:' + (y * cs) + 'px;width:' + cs + 'px;height:' + cs + 'px;"></span>';
    }
    overlapLayer.innerHTML = html;
    board.classList.toggle('has-overlap', !preview && cells.length > 0);
  }

  function renderTray() {
    if (!puzzle) return;
    var html = '';
    puzzle.missing.forEach(function (p) {
      if (placements[p]) return;
      var o = trayO[p];
      var or = E.orientation(p, o);
      var cls = 'tray-slot' + (selected === p ? ' selected' : '') +
        ((drag && drag.moved && drag.source === 'tray' && drag.piece === p) ? ' dragging' : '');
      html += '<button type="button" class="' + cls + '" data-piece="' + p + '" aria-label="' + p + ' 조각' +
        (selected === p ? ' (선택됨)' : '') + '">' +
        pieceMarkup(p, or.cells, or.w, or.h, tcs, { gloss: true }) + '</button>';
    });
    trayInner.innerHTML = html;
  }

  function applyBoardSize() {
    screenGame.style.setProperty('--cs', cs + 'px');
    screenGame.style.setProperty('--cs-x', (cs * E.COLS) + 'px');
    screenGame.style.setProperty('--cs-y', (cs * E.ROWS) + 'px');
  }

  /* 화면에 맞게 보드 칸 크기(cs)와 트레이 칸 크기(tcs)를 정한다 (넘치면 cs를 줄이며 재시도) */
  function fitLayout() {
    if (!puzzle || screen !== 'game') return;
    var vw = appEl.clientWidth || window.innerWidth;
    var maxCs = Math.min(66, Math.floor((Math.min(vw, 480) - 22) / 6));
    cs = Math.max(24, maxCs);
    for (var iter = 0; iter < 46; iter++) {
      tcs = Math.max(10, Math.min(17, Math.round(cs * 0.27)));
      applyBoardSize();
      renderTray();
      if (trayInner.scrollHeight <= tray.clientHeight + 1 || cs <= 26) break;
      cs -= 1;
    }
    tcs = Math.max(10, Math.min(17, Math.round(cs * 0.27)));
    applyBoardSize();
    renderTray();
    renderBoardPieces(drag && drag.moved && drag.source === 'board' ? drag.piece : null);
  }

  /* ── HUD ──────────────────────────────────────────────── */
  function updateHud() {
    if (!puzzle) return;
    var pc = E.placedCount(placements);
    lvNum.textContent = puzzle.level;
    tbPlaced.textContent = pc;
    tbTotal.textContent = puzzle.missing.length;
    tbSub.title = '레벨 ' + puzzle.level + ' · ' + puzzle.missing.length + '조각 중 ' + pc + '개 놓음';
    btnUndo.disabled = cleared || undoStack.length === 0;
    btnRotate.disabled = cleared;
    btnFlip.disabled = cleared;
    btnRemove.disabled = cleared || !(selected && placements[selected]);
    btnHint.disabled = cleared || pc >= puzzle.missing.length;
    var active = activePiece();
    btnRotate.classList.toggle('lit', !!active);
    btnFlip.classList.toggle('lit', !!active);
    btnRemove.classList.toggle('lit', !!(selected && placements[selected]));
    updateTimerDisplay();
  }
  function activePiece() { return drag ? drag.piece : selected; }

  function emitState() {
    try {
      document.dispatchEvent(new CustomEvent('pentomino:state', { detail: getState() }));
    } catch (e) {}
  }

  function getState() {
    var remaining = puzzle ? puzzle.missing.filter(function (p) { return !placements[p]; }) : [];
    var trayRem = {};
    remaining.forEach(function (p) { trayRem[p] = trayO[p]; });
    var count = clearedCountOf(level);
    return {
      version: 4,
      screen: screen,
      level: level,
      puzzleId: puzzleId,
      puzzleKey: puzzle ? puzzle.key : null,
      placedCount: E.placedCount(placements),
      totalToPlace: puzzle ? puzzle.missing.length : level,
      placedPieces: Object.keys(placements),
      placements: E.clonePlacements(placements),
      remainingPieces: remaining,
      trayOrients: trayRem,
      selected: selected,
      selectedOnBoard: !!(selected && placements[selected]),
      overlapCells: puzzle ? E.getOverlapCells(puzzle, placements) : [],
      clearedCount: count,
      stars: E.starsForClears(count),
      elapsedMs: Math.round(timerNow()),
      timerRunning: timerOn,
      hintsUsed: hintsUsed,
      hintPiece: hintPiece,
      cleared: cleared
    };
  }
  function shallowCopy(o) { var r = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; return r; }

  /* ── 가벼운 흔들림 (v4: 겹침 거부·회전 불가) ──────────── */
  function shakeEl(el) {
    if (!el || !el.classList) return;
    el.classList.remove('shake');
    void el.offsetWidth;      // 연속 흔들림도 다시 시작되도록 강제 reflow
    el.classList.add('shake');
    window.setTimeout(function () { if (el && el.classList) el.classList.remove('shake'); }, 380);
  }

  /* ── 토스트 ───────────────────────────────────────────── */
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastEl.classList.remove('show'); }, 1500);
  }

  /* ── 화면 전환 ────────────────────────────────────────── */
  function showScreen(name) {
    screen = name;
    if (name === 'levels') {
      screenGame.hidden = true;
      screenLevels.hidden = false;
      renderLevelGrid();
      renderSoundLabels();
    } else {
      screenLevels.hidden = true;
      screenGame.hidden = false;
    }
    syncTimer();
  }

  function renderSoundLabels() {
    var sfx = Snd.isSfxOn(), bgm = Snd.isBgmOn();
    var sfxTxt = sfx ? '♪ 효과음 켜짐' : '♪ 효과음 꺼짐';
    var bgmTxt = bgm ? '♫ 배경음 켜짐' : '♫ 배경음 꺼짐';
    if (levelsSfx) { levelsSfx.textContent = sfxTxt; levelsSfx.setAttribute('aria-pressed', sfx ? 'true' : 'false'); }
    if (levelsBgm) { levelsBgm.textContent = bgmTxt; levelsBgm.setAttribute('aria-pressed', bgm ? 'true' : 'false'); }
    if (menuSfx) { menuSfx.textContent = sfxTxt; menuSfx.setAttribute('aria-pressed', sfx ? 'true' : 'false'); }
    if (menuBgm) { menuBgm.textContent = bgmTxt; menuBgm.setAttribute('aria-pressed', bgm ? 'true' : 'false'); }
  }
  function toggleSfxSound() {
    Snd.unlock();
    Snd.setSfx(!Snd.isSfxOn());
    renderSoundLabels();
    if (Snd.isSfxOn()) Snd.play('select');
  }
  function toggleBgmSound() {
    Snd.unlock();
    Snd.setBgm(!Snd.isBgmOn());
    renderSoundLabels();
    if (Snd.isSfxOn()) Snd.play('select');
  }
  /* 예전 단일 토글(호환) */
  function toggleSound() { toggleSfxSound(); }

  function starsMarkup(stars) {
    var h = '';
    for (var i = 0; i < 3; i++) h += '<i class="st' + (i < stars ? ' on' : '') + '">★</i>';
    return h;
  }
  /* 진행 숫자: 3/5 → 7/10 → 14/20 → 20+ */
  function progressText(count) {
    if (count >= E.STAR_THRESHOLDS[2]) return '20+';
    if (count >= E.STAR_THRESHOLDS[1]) return count + '/20';
    if (count >= E.STAR_THRESHOLDS[0]) return count + '/10';
    return count + '/5';
  }

  function renderLevelGrid() {
    var html = '';
    for (var lv = 1; lv <= E.MAX_LEVEL; lv++) {
      var count = clearedCountOf(lv);
      var done = count > 0;
      var stars = E.starsForClears(count);
      var best = save.best[lv];
      var prog = progressText(count);
      html += '<button type="button" class="level-tile' + (done ? ' cleared' : '') + (stars >= 3 ? ' star3' : '') + '" data-level="' + lv + '" data-count="' + count + '" data-stars="' + stars + '" aria-label="Lv.' + lv + ' · ' + lv + '조각 · 완료 ' + count + '회 · 별 ' + stars + '개' + (done ? ' · 완료' : '') + '">' +
        '<span class="lt-head"><span class="lt-num">Lv.' + lv + '</span>' + (best ? '<span class="lt-best">' + fmtTime(best) + '</span>' : '') + '</span>' +
        '<span class="lt-stars' + (stars >= 3 ? ' full' : '') + '" aria-hidden="true">' + starsMarkup(stars) + '</span>' +
        '<span class="lt-foot"><span class="lt-sub">' + lv + '조각</span><span class="lt-prog">' + prog + '</span></span>' +
        (done ? '<span class="lt-check" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>' : '') +
        '</button>';
    }
    levelGrid.innerHTML = html;
  }

  /* ── 레벨 시작 · 퍼즐 로드 ───────────────────────────── */
  function startLevel(lv, pid) {
    level = E.clampLevel(lv);
    var saved = save.puzzleIds[level];
    puzzleId = (pid === undefined || pid === null) ? (isFinite(saved) && saved >= 0 ? saved : 0) : Math.max(0, Math.floor(pid));
    save.puzzleIds[level] = puzzleId;
    writeSave();
    hideMenu(); hideHelp(); hideClearOverlay();
    showScreen('game');
    loadPuzzle();
  }

  function loadPuzzle() {
    puzzle = E.generatePuzzle(level, puzzleId, SOL);
    placements = {};
    trayO = E.initialTrayOrients(puzzle);
    selected = null;
    undoStack = [];
    hintPiece = null;
    hintsUsed = 0;
    cleared = false;
    popPiece = null;
    drag = null;
    lastTap = null;
    previewOverlap = null;
    dragLayer.hidden = true; dragLayer.innerHTML = '';
    board.classList.remove('clearing');
    hideClearOverlay();
    timerReset();
    fitLayout();
    updateHud();
    emitState();
  }

  function doOtherPuzzle() {
    if (!puzzle) return;
    puzzleId += 1;
    save.puzzleIds[level] = puzzleId;
    writeSave();
    hideMenu(); hideClearOverlay();
    loadPuzzle();
  }

  function doReset() {
    if (!puzzle) return;
    placements = {};
    trayO = E.initialTrayOrients(puzzle);
    selected = null;
    undoStack = [];
    hintPiece = null;
    hintsUsed = 0;
    cleared = false;
    popPiece = null;
    lastTap = null;
    previewOverlap = null;
    board.classList.remove('clearing');
    hideClearOverlay();
    timerReset();
    fitLayout();
    updateHud();
    emitState();
  }

  function goLevels() {
    timerReset();
    hideMenu(); hideHelp(); hideClearOverlay();
    if (drag) { cancelDrag(); }
    cleared = false;
    showScreen('levels');
    emitState();
  }

  /* ── 시트(메뉴·도움말) ───────────────────────────────── */
  function updateSheetState() {
    sheetOpen = !menuSheet.hidden || !helpSheet.hidden;
    syncTimer();
  }
  function openMenu() {
    if (screen !== 'game' || !puzzle) return;
    menuTitle.textContent = 'Lv.' + level + ' · 퍼즐 ' + (puzzleId + 1);
    renderSoundLabels();
    menuSheet.hidden = false;
    updateSheetState();
  }
  function hideMenu() { if (!menuSheet.hidden) { menuSheet.hidden = true; updateSheetState(); } }
  function openHelp() { helpSheet.hidden = false; updateSheetState(); }
  function hideHelp() { if (!helpSheet.hidden) { helpSheet.hidden = true; updateSheetState(); } }

  /* ── 선택 · 회전 · 뒤집기 · 탭(회전/두 번 탭=뒤집기) (v3) ───── */
  function recordOf(piece) {
    if (placements[piece]) return placements[piece].o;
    if (Object.prototype.hasOwnProperty.call(trayO, piece)) return trayO[piece];
    return null;
  }

  /* 요소의 변환을 잠시 뗀 레이아웃 기준 사각형 — 진행 중인 회전/뒤집기 애니메이션에 영향받지 않는다 */
  function measurePieceEl(el) {
    if (!el) return null;
    var t = el.style.transform, tr = el.style.transition, to = el.style.transformOrigin;
    el.style.transition = 'none';
    el.style.transform = 'none';
    var r = el.getBoundingClientRect();
    el.style.transform = t; el.style.transition = tr; el.style.transformOrigin = to;
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }

  /* FLIP 전환: 새 방향 모양에서 출발해 이전 모양으로 보이게 시작하고, 180ms 동안 제자리로.
   *   rot      : 새 모양을 -90° 돌렸던 자리(= 이전 모양)에서 0°로 → 시계 +90° 정방향 회전
   *   flip     : 새 모양을 좌우 반전(scaleX(-1))해서 0°로 → 좌우 뒤집기
   *   flipundo : 두 번 탭 — 직전 탭의 90° 회전을 되돌리면서 뒤집기 (rotate(90deg) scaleX(-1) → 0°/scaleX(1))
   * position 은 translate(dx,dy) 로 이전 중심 → 새 중심을 함께 부드럽게 옮긴다. */
  function animatePieceTransform(el, kind, oldRect) {
    if (!el || !oldRect) return;
    var nb = el.getBoundingClientRect();
    var dx = (oldRect.left + oldRect.width / 2) - (nb.left + nb.width / 2);
    var dy = (oldRect.top + oldRect.height / 2) - (nb.top + nb.height / 2);
    var r0 = kind === 'rot' ? 'rotate(-90deg)' : (kind === 'flipundo' ? 'rotate(90deg)' : 'rotate(0deg)');
    var f0 = kind === 'rot' ? 'scaleX(1)' : 'scaleX(-1)';
    var from = 'translate(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px) ' + r0 + ' ' + f0;
    var to = 'translate(0px,0px) rotate(0deg) scaleX(1)';
    el.style.transition = 'none';
    el.style.transformOrigin = '50% 50%';
    el.style.transform = from;
    el.getBoundingClientRect(); // 강제 reflow
    el.style.transition = 'transform ' + ANIM_MS + 'ms ' + ANIM_EASE;
    el.style.transform = to;
    window.setTimeout(function () {
      if (!el.parentNode) return;
      el.style.transition = '';
      el.style.transform = '';
      el.style.transformOrigin = '';
    }, ANIM_MS + 60);
  }

  function selectPiece(p) {
    if (cleared || !p || !puzzle) return;
    if (selected === p) return;
    selected = p;
    Snd.play('select');
    renderTray();
    renderBoardPieces();
    updateHud();
    emitState();
  }

  /* 회전·뒤집기 거부 (v4): 원래 방향 유지 + 선택 + 가벼운 흔들림 + invalid + 토스트 */
  function rejectOrientationChange(piece, source) {
    popPiece = null;
    selected = piece;
    renderTray();
    renderBoardPieces();
    updateHud();
    emitState();
    Snd.play('invalid');
    var el = source === 'board'
      ? pieceLayer.querySelector('.piece.placed[data-piece="' + piece + '"]')
      : trayInner.querySelector('.tray-slot[data-piece="' + piece + '"]');
    shakeEl(el);
    toast('공간이 부족해 돌릴 수 없어요');
  }

  /* 방향 변경 적용 — 트레이 조각은 trayO, 보드 조각은 placements 를 바꾸고 FLIP 애니메이션을 트는다.
   * v4: 보드 조각은 clampToBoard 후에도 다른 조각·고정 조각과 겹치면(canPlace false) 적용하지 않는다.
   * 반환: 적용됐으면 true, 거부됐으면 false. */
  function applyOrientationChange(piece, source, newO, animKind) {
    var curO = recordOf(piece);
    if (curO === null) return false;
    if (newO === curO) {
      // 모양이 그대로인 방향 전환(예: X 조각) — 선택만 하고 소리만
      selected = piece;
      Snd.play(animKind === 'rot' ? 'rotate' : 'flip');
      renderTray();
      renderBoardPieces();
      updateHud();
      emitState();
      return true;
    }
    if (source === 'board' && placements[piece]) {
      var pl = placements[piece];
      var c = E.clampToBoard(piece, newO, pl.x, pl.y);
      /* v4: 겹치면 회전·뒤집기 자체를 적용하지 않는다 — 원래 방향 유지 */
      if (!c || !E.canPlace(puzzle, placements, piece, newO, c.x, c.y)) {
        rejectOrientationChange(piece, source);
        return false;
      }
      var oldBoardRect = measurePieceEl(pieceLayer.querySelector('.piece.placed[data-piece="' + piece + '"]'));
      pushUndo();
      placements = E.clonePlacements(placements);
      placements[piece] = { o: newO, x: c.x, y: c.y };
      selected = piece;
      popPiece = null;
      renderBoardPieces();
      animatePieceTransform(pieceLayer.querySelector('.piece.placed[data-piece="' + piece + '"]'), animKind, oldBoardRect);
      Snd.play(animKind === 'rot' ? 'rotate' : 'flip');
      updateHud();
      emitState();
      if (!cleared && E.isComplete(puzzle, placements)) onClear();
      return true;
    }
    var oldTrayRect = measurePieceEl(trayInner.querySelector('.tray-slot[data-piece="' + piece + '"] .piece'));
    trayO[piece] = newO;
    selected = piece;
    renderTray();
    animatePieceTransform(trayInner.querySelector('.tray-slot[data-piece="' + piece + '"] .piece'), animKind, oldTrayRect);
    Snd.play(animKind === 'rot' ? 'rotate' : 'flip');
    updateHud();
    emitState();
    return true;
  }

  function nowMs() {
    try { return (window.performance && window.performance.now) ? window.performance.now() : 0; } catch (e) { return 0; }
  }

  /* 한 번 탭 = 시계 90° 회전(+ 선택 유지), 두 번 탭(DOUBLE_TAP_MS 안) = 직전 회전을 되돌리며 좌우 뒤집기.
   * 트레이 조각·보드에 놓인 조각 모두에 적용. 고정(빗금) 조각은 여기까지 오지 않는다.
   * v4: 첫 탭 회전이 공간 부족으로 막혔어도 두 번째 탭의 flip(첫 탭 이전 방향)은 독립적으로 겹침 검사 후
   *     가능하면 뒤집기 적용, 불가능하면 거부한다. (beforeO = 첫 탭 이전 방향, afterO = 첫 탭 뒤 실제 방향) */
  function tapPiece(piece, source) {
    if (cleared || !puzzle || !piece) return;
    if (source === 'board' && !placements[piece]) return;
    if (source === 'tray' && (placements[piece] || recordOf(piece) === null)) return;
    var now = nowMs();
    var curO = recordOf(piece);
    var isDouble = !!(lastTap && lastTap.piece === piece && lastTap.source === source &&
      (now - lastTap.time) <= DOUBLE_TAP_MS &&
      curO === lastTap.afterO);
    if (isDouble) {
      var flipFromPrev = E.flipOrientation(piece, lastTap.beforeO);
      lastTap = null;
      applyOrientationChange(piece, source, flipFromPrev, 'flipundo');
      return;
    }
    var newO = E.rotateOrientation(piece, curO);
    var applied = applyOrientationChange(piece, source, newO, 'rot');
    lastTap = { piece: piece, source: source, time: now, beforeO: curO, afterO: applied ? recordOf(piece) : curO };
  }

  function transformActive(kind) {
    if (cleared || !puzzle) return;
    if (drag) {
      drag.o = kind === 'rot' ? E.rotateOrientation(drag.piece, drag.o) : E.flipOrientation(drag.piece, drag.o);
      Snd.play(kind === 'rot' ? 'rotate' : 'flip');
      if (drag.moved) {
        var orN = E.orientation(drag.piece, drag.o);
        drag.grabX = (orN.w * cs) / 2;
        drag.grabY = (orN.h * cs) / 2;
        buildDragPiece();
        updateDragVisual();
      }
      return;
    }
    if (!selected) {
      toast('조각을 먼저 탭해 고르세요');
      return;
    }
    var curO = recordOf(selected);
    if (curO === null) return;
    lastTap = null;
    var newO = kind === 'rot' ? E.rotateOrientation(selected, curO) : E.flipOrientation(selected, curO);
    applyOrientationChange(selected, placements[selected] ? 'board' : 'tray', newO, kind);
  }

  function doRotate() { transformActive('rot'); }
  function doFlip() { transformActive('flip'); }

  /* 보드에 놓인 선택 조각을 트레이로 빼기 */
  function doRemove() {
    if (cleared || !puzzle) return;
    if (!selected || !placements[selected]) {
      toast('보드에서 뺄 조각을 먼저 탭해 고르세요');
      return;
    }
    lastTap = null;
    pickUpFromBoard(selected);
  }

  /* ── 되돌리기 · 힌트 ─────────────────────────────────── */
  function pushUndo() {
    undoStack.push({ placements: E.clonePlacements(placements), trayO: shallowCopy(trayO) });
    if (undoStack.length > 300) undoStack.shift();
  }

  function doUndo() {
    if (cleared || !undoStack.length) return;
    var snap = undoStack.pop();
    placements = snap.placements;
    trayO = snap.trayO;
    selected = null;
    popPiece = null;
    lastTap = null;
    previewOverlap = null;
    if (hintPiece && placements[hintPiece]) hintPiece = null;
    Snd.play('undo');
    renderBoardPieces();
    renderTray();
    updateHud();
    emitState();
  }

  function doHint() {
    if (cleared || !puzzle) return;
    var remaining = puzzle.missing.filter(function (p) { return !placements[p]; });
    if (!remaining.length) return;
    var idx = remaining.indexOf(hintPiece);
    var next = remaining[(idx + 1) % remaining.length];
    hintPiece = next;
    hintsUsed++;
    Snd.play('hint');
    renderBoardPieces();
    updateHud();
    toast('힌트: ' + next + ' 조각 자리');
    emitState();
  }

  /* ── 놓기 · 집기 · 완성 ──────────────────────────────── */
  function afterBoardChange(placedPiece, overlapCount) {
    if (hintPiece && placements[hintPiece]) hintPiece = null;
    popPiece = placedPiece || null;
    renderBoardPieces();
    renderTray();
    updateHud();
    emitState();
    if (popPiece) {
      window.setTimeout(function () {
        var el = pieceLayer.querySelector('.piece.placed.pop');
        if (el) el.classList.remove('pop');
      }, 280);
    }
    if (overlapCount > 0) {
      Snd.play('overlap');
      toast('겹친 칸 ' + overlapCount + '개 — 붉은 빗금을 맞춰 보세요');
    }
    if (!cleared && E.isComplete(puzzle, placements)) onClear();
  }

  function pickUpFromBoard(piece) {
    var pl = placements[piece];
    if (!pl) return;
    pushUndo();
    delete placements[piece];
    trayO[piece] = pl.o;
    selected = piece;
    popPiece = null;
    lastTap = null;
    if (hintPiece && placements[hintPiece]) hintPiece = null;
    Snd.play('remove');
    renderBoardPieces();
    renderTray();
    updateHud();
    emitState();
  }

  function onClear() {
    cleared = true;
    selected = null;
    hintPiece = null;
    previewOverlap = null;
    lastTap = null;
    renderBoardPieces();
    syncTimer();
    var ms = Math.round(timerAccum);
    var prev = save.best[level];
    var isNew = !prev || ms < prev;
    /* 누적 클리어 횟수 + 별 (v3) */
    var prevCount = clearedCountOf(level);
    var count = prevCount + 1;
    var prevStars = E.starsForClears(prevCount);
    var stars = E.starsForClears(count);
    var newStar = stars > prevStars;
    var nextT = E.nextStarThreshold(count);
    save.clearedCounts[level] = count;
    save.cleared[level] = true;
    if (isNew) save.best[level] = ms;
    writeSave();
    updateHud();
    board.classList.add('clearing');
    Snd.play('clear');
    emitState();
    window.clearTimeout(clearTimer);
    clearTimer = window.setTimeout(function () {
      clearTitle.textContent = 'Lv.' + level + ' 완성!';
      clearSub.textContent = 'Lv.' + level + ' · ' + level + '조각 · ' + count + '번째 클리어' + (puzzleId > 0 ? ' · 퍼즐 ' + (puzzleId + 1) : '');
      clearTime.textContent = fmtTime(ms);
      clearHints.textContent = String(hintsUsed);
      clearBest.textContent = fmtTime(save.best[level]);
      clearBadge.hidden = !isNew;
      /* 별 3칸 — 이번에 새로 얻은 별은 반짝 강조 */
      var sh = '';
      for (var i = 0; i < 3; i++) {
        sh += '<span class="cs-star' + (i < stars ? ' on' : '') + (newStar && i === stars - 1 ? ' new' : '') + '" data-i="' + i + '">★</span>';
      }
      clearStars.innerHTML = sh;
      clearStars.setAttribute('aria-label', '별 ' + stars + '개 (최대 3개)');
      clearStars.setAttribute('data-stars', String(stars));
      clearStars.classList.toggle('new-star', newStar);
      if (newStar) {
        clearStarMsg.textContent = stars >= 3 ? '별 3개 최대 달성! ★★★' : '새 별 획득! ★ ' + stars + '개 · 다음 별까지 ' + (nextT - count) + '번';
      } else if (nextT === null) {
        clearStarMsg.textContent = '최대 별 달성! ★★★ (누적 ' + count + '회)';
      } else {
        clearStarMsg.textContent = '다음 별까지 ' + (nextT - count) + '번';
      }
      clearStarMsg.classList.toggle('new', newStar);
      if (newStar) {
        window.setTimeout(function () { Snd.play('star'); }, 620);
      }
      if (level < E.MAX_LEVEL) {
        clearNext.hidden = false;
        clearNext.textContent = '다음 레벨 (Lv.' + (level + 1) + ')';
      } else {
        clearNext.hidden = true;
      }
      clearOverlay.hidden = false;
    }, 950);
  }

  function hideClearOverlay() {
    window.clearTimeout(clearTimer);
    if (!clearOverlay.hidden) clearOverlay.hidden = true;
  }

  /* ── 스냅 미리보기 고스트 ────────────────────────────── */
  function clearSnapGhost() {
    if (snapEl && snapEl.parentNode) snapEl.parentNode.removeChild(snapEl);
    snapEl = null;
  }
  /* state: 'ok' = 겹침 없음(흰 점선), 'warn' = 겹침 있음(내려놓기 불가, 붉은 경고 미리보기) */
  function setSnapGhost(piece, o, tx, ty, state) {
    clearSnapGhost();
    var or = E.orientation(piece, o);
    var abs = [];
    for (var i = 0; i < or.cells.length; i++) {
      var x = tx + or.cells[i][0], y = ty + or.cells[i][1];
      if (x >= 0 && x < E.COLS && y >= 0 && y < E.ROWS) abs.push(y * E.COLS + x);
    }
    if (!abs.length) return;
    var bb = bboxOfCells(abs);
    var ok = state !== 'warn';
    var holder = document.createElement('div');
    holder.innerHTML = pieceMarkup(piece, bb.rel, bb.w, bb.h, cs, {
      cls: 'snap ' + (ok ? 'ok' : 'warn'), noLabel: true,
      gloss: ok, style: 'left:' + bb.minX * cs + 'px;top:' + bb.minY * cs + 'px;'
    });
    snapEl = holder.firstChild;
    pieceLayer.appendChild(snapEl);
  }

  /* ── 드래그 앤 드롭 (포인터 이벤트) ──────────────────── */
  function onPointerDown(e) {
    if (screen !== 'game' || cleared || !puzzle) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (drag) return;
    if (!clearOverlay.hidden || !menuSheet.hidden || !helpSheet.hidden) return;
    var t = e.target;
    if (!t || !t.closest) return;
    var slot = t.closest('.tray-slot');
    var placedEl = t.closest('.piece.placed');
    if (!slot && !placedEl) return;
    Snd.unlock();
    if (slot) {
      var piece = slot.getAttribute('data-piece');
      if (!piece || placements[piece]) return;
      var sRect = slot.querySelector('svg').getBoundingClientRect();
      var scale = cs / tcs;
      drag = {
        piece: piece, source: 'tray', o: trayO[piece],
        pointerId: e.pointerId, pointerType: e.pointerType,
        startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY,
        grabX: (e.clientX - sRect.left) * scale, grabY: (e.clientY - sRect.top) * scale,
        moved: false, target: null, valid: false, overBoard: false, center: null,
        lift: e.pointerType === 'touch' ? Math.round(cs * DRAG_LIFT_RATIO) : 0,
        slotEl: slot, orig: null, svg: null
      };
    } else if (placedEl) {
      var pp = placedEl.getAttribute('data-piece');
      var pl = placements[pp];
      if (!pl) return;
      var pRect = placedEl.getBoundingClientRect();
      drag = {
        piece: pp, source: 'board', o: pl.o,
        pointerId: e.pointerId, pointerType: e.pointerType,
        startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY,
        grabX: e.clientX - pRect.left, grabY: e.clientY - pRect.top,
        moved: false, target: null, valid: false, overBoard: false, center: null,
        lift: e.pointerType === 'touch' ? Math.round(cs * DRAG_LIFT_RATIO) : 0,
        slotEl: null, orig: { o: pl.o, x: pl.x, y: pl.y }, svg: null
      };
    } else return;
    e.preventDefault();
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
  }

  function removeDragListeners() {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
  }

  function buildDragPiece() {
    var or = E.orientation(drag.piece, drag.o);
    dragLayer.innerHTML = pieceMarkup(drag.piece, or.cells, or.w, or.h, cs, { cls: 'drag-piece', gloss: true });
    drag.svg = dragLayer.firstChild;
    if (drag.svg) {
      var b = board.getBoundingClientRect();
      drag.svg.style.left = (b.left - 2000) + 'px';
      drag.svg.style.top = (b.top - 2000) + 'px';
    }
  }

  function beginDragVisual() {
    drag.moved = true;
    selected = null;
    lastTap = null;
    if (drag.source === 'tray') {
      if (drag.slotEl) drag.slotEl.classList.remove('selected');
      if (drag.slotEl) drag.slotEl.classList.add('dragging');
      updateHud();
    } else {
      renderBoardPieces(drag.piece);
      renderTray();
      updateHud();
    }
    buildDragPiece();
    dragLayer.hidden = false;
    Snd.play('pick');
  }

  function updateDragVisual() {
    if (!drag || !drag.moved) return;
    var b = board.getBoundingClientRect();
    var or = E.orientation(drag.piece, drag.o);
    var floatLeft = drag.lastX - drag.grabX;
    var floatTop = drag.lastY - drag.grabY - drag.lift;
    if (drag.svg) { drag.svg.style.left = floatLeft + 'px'; drag.svg.style.top = floatTop + 'px'; }
    var ccx = floatLeft + or.w * cs / 2, ccy = floatTop + or.h * cs / 2;
    drag.center = { x: ccx, y: ccy };
    var overBoard = ccx > b.left - cs * 0.55 && ccx < b.right + cs * 0.55 &&
                    ccy > b.top - cs * 0.55 && ccy < b.bottom + cs * 0.55;
    drag.overBoard = overBoard;
    var txRaw = Math.round((floatLeft - b.left) / cs);
    var tyRaw = Math.round((floatTop - b.top) / cs);
    var cl = E.clampToBoard(drag.piece, drag.o, txRaw, tyRaw);
    var tx = cl ? cl.x : txRaw, ty = cl ? cl.y : tyRaw;
    /* v4: 겹치는 칸이 있으면 붉은 경고 미리보기 — 놓을 수 없는 자리임을 미리 알린다 */
    var overlap = E.getPieceOverlapCells(puzzle, placements, drag.piece, drag.o, tx, ty);
    /* v4: 겹침이 1칸이라도 있으면 놓을 수 없다(canPlace 기준). 빈칸이 안 맞아도 겹치지만 않으면 놓을 수 있다. */
    var fits = E.canPlace(puzzle, placements, drag.piece, drag.o, tx, ty);
    drag.target = { x: tx, y: ty, valid: fits && overlap.length === 0, o: drag.o, overlap: overlap.length };
    drag.valid = drag.target.valid;
    if (overBoard) {
      setSnapGhost(drag.piece, drag.o, tx, ty, overlap.length ? 'warn' : 'ok');
      previewOverlap = overlap.slice();
    } else {
      clearSnapGhost();
      previewOverlap = null;
    }
    renderOverlapLayer();
    if (drag.svg) drag.svg.classList.toggle('warn', overBoard && overlap.length > 0);
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    drag.lastX = e.clientX; drag.lastY = e.clientY;
    if (!drag.moved) {
      var dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
      if (dx * dx + dy * dy < TAP_DIST * TAP_DIST) return;
      beginDragVisual();
    }
    if (e.cancelable) e.preventDefault();
    updateDragVisual();
  }

  function cleanupDragVisual() {
    if (snapEl && snapEl.parentNode) snapEl.parentNode.removeChild(snapEl);
    snapEl = null;
    dragLayer.hidden = true;
    dragLayer.innerHTML = '';
  }

  function cancelDrag() {
    removeDragListeners();
    if (!drag) return;
    var d = drag;
    drag = null;
    previewOverlap = null;
    cleanupDragVisual();
    if (d.source === 'tray' && d.slotEl) d.slotEl.classList.remove('dragging');
    renderTray();
    renderBoardPieces();
    updateHud();
  }

  function onPointerCancel(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    cancelDrag();
  }

  function onPointerUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    removeDragListeners();
    var d = drag;
    if (!d.moved) {
      drag = null;
      /* v3: 드래그가 아닌 탭 — 한 번 탭 회전 / 두 번 탭 뒤집기 (트레이·보드 공통) */
      tapPiece(d.piece, d.source);
      return;
    }
    finishDrag(d);
  }

  /* v4: 겹쳐서 거부된 드롭 — 트레이(또는 직전 보드 위치)로 되돌리고 흔들림 + invalid + 토스트 */
  function rejectOverlapDrop(d) {
    if (d.source === 'tray') trayO[d.piece] = d.o;
    popPiece = null;
    selected = d.piece;
    Snd.play('invalid');
    renderBoardPieces();
    renderTray();
    updateHud();
    emitState();
    var el = d.source === 'board'
      ? pieceLayer.querySelector('.piece.placed[data-piece="' + d.piece + '"]')
      : trayInner.querySelector('.tray-slot[data-piece="' + d.piece + '"]');
    shakeEl(el);
    toast('다른 블록과 겹쳐서 놓을 수 없어요');
  }

  function finishDrag(d) {
    drag = null;
    previewOverlap = null;
    cleanupDragVisual();
    var b = board.getBoundingClientRect();
    var target = d.target;
    var attempted = d.moved && d.overBoard;
    var pieceBelowBoard = d.center && d.center.y > b.bottom + cs * 0.15;

    if (attempted && target) {
      if (d.source === 'board' && d.orig && target.x === d.orig.x && target.y === d.orig.y && d.o === d.orig.o) {
        // 제자리로 돌아옴 — 변화 없음
        selected = d.piece;
        Snd.play('drop');
        renderBoardPieces();
        renderTray();
        updateHud();
        emitState();
        return;
      }
      /* v4: 다른 조각·고정 조각과 1칸이라도 겹치면 내려놓지 않는다 — 트레이/직전 위치로 되돌림 */
      if (!target.valid) {
        rejectOverlapDrop(d);
        return;
      }
      /* v4: 겹침 없는 자리만 내려놓는다(canPlace 기준 · 빈칸이 안 맞아도 겹치지만 않으면 자유롭게) */
      var next = E.place(puzzle, placements, d.piece, d.o, target.x, target.y);
      if (next) {
        pushUndo();
        placements = next;
        trayO[d.piece] = d.o;
        selected = d.piece;
        Snd.play('place');
        afterBoardChange(d.piece, 0);
        return;
      }
      rejectOverlapDrop(d);
      return;
    }

    // 보드에서 끌어낸 조각을 보드 아래(트레이 쪽)로 내려놓음 → 트레이로 즉시 복귀
    if (d.source === 'board' && pieceBelowBoard) {
      pushUndo();
      delete placements[d.piece];
      trayO[d.piece] = d.o;
      selected = d.piece;
      Snd.play('remove');
      renderBoardPieces();
      renderTray();
      updateHud();
      emitState();
      return;
    }
    // 그 외(허공·제자리 근처) — 트레이에서 끌었으면 그 방향을 유지한 채 트레이로 돌아간다
    if (d.source === 'tray') trayO[d.piece] = d.o;
    selected = d.piece;
    Snd.play('drop');
    renderBoardPieces();
    renderTray();
    updateHud();
    emitState();
  }

  /* ── 이벤트 연결 ─────────────────────────────────────── */
  levelGrid.addEventListener('click', function (e) {
    var tile = e.target && e.target.closest ? e.target.closest('.level-tile') : null;
    if (!tile) return;
    var lv = parseInt(tile.getAttribute('data-level'), 10);
    if (lv) startLevel(lv);
  });
  btnHowto.addEventListener('click', openHelp);
  levelsSfx.addEventListener('click', toggleSfxSound);
  levelsBgm.addEventListener('click', toggleBgmSound);
  btnBack.addEventListener('click', goLevels);
  btnMenu.addEventListener('click', openMenu);
  btnRotate.addEventListener('click', doRotate);
  btnFlip.addEventListener('click', doFlip);
  btnRemove.addEventListener('click', doRemove);
  btnUndo.addEventListener('click', doUndo);
  btnHint.addEventListener('click', doHint);

  clearNext.addEventListener('click', function () { if (level < E.MAX_LEVEL) startLevel(level + 1); });
  clearOther.addEventListener('click', function () { hideClearOverlay(); doOtherPuzzle(); });
  clearLevels.addEventListener('click', goLevels);

  menuReset.addEventListener('click', function () { hideMenu(); doReset(); toast('처음 상태로 되돌렸어요'); });
  menuOther.addEventListener('click', function () { hideMenu(); doOtherPuzzle(); });
  menuHelp.addEventListener('click', function () { hideMenu(); openHelp(); });
  menuSfx.addEventListener('click', toggleSfxSound);
  menuBgm.addEventListener('click', toggleBgmSound);
  menuLevels.addEventListener('click', function () { hideMenu(); goLevels(); });
  menuSheet.addEventListener('click', function (e) { if (e.target === menuSheet) hideMenu(); });
  helpClose.addEventListener('click', hideHelp);
  helpSheet.addEventListener('click', function (e) { if (e.target === helpSheet) hideHelp(); });

  trayInner.addEventListener('click', function (e) {
    if (e.detail !== 0) return; // 키보드(Enter/Space)로 누른 경우만
    var slot = e.target && e.target.closest ? e.target.closest('.tray-slot') : null;
    if (slot) tapPiece(slot.getAttribute('data-piece'), 'tray');
  });

  screenGame.addEventListener('pointerdown', onPointerDown, { passive: false });
  screenGame.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  document.addEventListener('visibilitychange', function () { syncTimer(); });
  window.addEventListener('pagehide', function () { pageSuspended = true; if (drag) cancelDrag(); syncTimer(); });
  window.addEventListener('pageshow', function () { pageSuspended = false; syncTimer(); });

  var resizeRaf = 0;
  window.addEventListener('resize', function () {
    if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
    resizeRaf = window.requestAnimationFrame(function () {
      resizeRaf = 0;
      if (drag) cancelDrag();
      if (screen === 'game' && puzzle) fitLayout();
    });
  });
  window.addEventListener('orientationchange', function () {
    window.setTimeout(function () {
      if (drag) cancelDrag();
      if (screen === 'game' && puzzle) fitLayout();
    }, 120);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!helpSheet.hidden) { hideHelp(); return; }
      if (!menuSheet.hidden) { hideMenu(); return; }
      if (drag) { cancelDrag(); return; }
      if (screen === 'game' && selected) { selected = null; lastTap = null; renderTray(); renderBoardPieces(); updateHud(); emitState(); }
      return;
    }
    if (screen !== 'game' || cleared || !clearOverlay.hidden) return;
    if (!menuSheet.hidden || !helpSheet.hidden) return;
    var k = (e.key || '').toLowerCase();
    if (k === 'r') { e.preventDefault(); doRotate(); }
    else if (k === 'f') { e.preventDefault(); doFlip(); }
    else if (k === 'x' || k === 'backspace' || k === 'delete') { e.preventDefault(); doRemove(); }
    else if (k === 'u' || k === 'z') { e.preventDefault(); doUndo(); }
    else if (k === 'h') { e.preventDefault(); doHint(); }
  });

  /* ── 공개 상태 (향후 온라인 대전 연동용) ─────────────── */
  window.PentominoGame = {
    version: 4,
    getState: getState,
    getPuzzle: function () { return puzzle; },
    createPuzzle: function (lv, pid) { return E.generatePuzzle(lv, pid, SOL); },
    getSave: function () { return JSON.parse(JSON.stringify(save)); },
    startLevel: startLevel
  };

  /* ── 초기화 ──────────────────────────────────────────── */
  function init() {
    // 히어로 마크: 앰버 X 조각
    try {
      var xo = E.orientation('X', 0);
      heroMark.innerHTML = pieceMarkup('X', xo.cells, xo.w, xo.h, 21, { gloss: true, noLabel: true, style: '--c:#ecb94a;' });
    } catch (e) {}
    Snd.onChange(renderSoundLabels);
    renderSoundLabels();
    showScreen('levels');
  }
  init();
})();
