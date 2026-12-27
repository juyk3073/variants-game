/* 펜토미노 — script.js · 화면·입력·상태·저장
 *  · 레벨 선택(12개) → 퍼즐 화면(보드 6×10 + 컨트롤 4개 + 트레이)
 *  · 조각: 트레이에서 탭 선택 → 회전/뒤집기 → 끌어서 놓기(스냅 미리보기)
 *          보드 조각은 탭하면 트레이로, 끌면 이동(트레이로 끌면 되돌리기)
 *  · 저장(localStorage 'pentomino.save.v1'): 클리어 여부 · 레벨별 최고 시간 · 레벨별 퍼즐 번호
 *  · 향후 온라인 1:1 스피드 대결 연동을 위해 window.PentominoGame.getState() 로
 *    { level, puzzleId, placedCount, totalToPlace, elapsedMs, cleared ... } 를 읽을 수 있고,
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

  var PIECE_COLORS = {
    F: '#d2536b', I: '#e08a3c', L: '#e3bd45', N: '#9aa83f', P: '#57a05f', T: '#3fa4a0',
    U: '#3f7fd0', V: '#6a64c8', W: '#9a62c0', X: '#cf5fa6', Y: '#a5653f', Z: '#4c87a8'
  };

  /* ── DOM ─────────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  var appEl = $('app');
  var screenLevels = $('screenLevels'), screenGame = $('screenGame');
  var levelGrid = $('levelGrid'), heroMark = $('heroMark');
  var btnHowto = $('btnHowto'), levelsSound = $('levelsSound');
  var btnBack = $('btnBack'), lvNum = $('lvNum'), tbPlaced = $('tbPlaced'), tbTotal = $('tbTotal'), timerEl = $('timer');
  var btnMenu = $('btnMenu'), stage = $('stage'), board = $('board'), pieceLayer = $('pieceLayer'), toastEl = $('toast');
  var btnRotate = $('btnRotate'), btnFlip = $('btnFlip'), btnUndo = $('btnUndo'), btnHint = $('btnHint');
  var tray = $('tray'), trayInner = $('trayInner'), dragLayer = $('dragLayer');
  var clearOverlay = $('clearOverlay'), clearTitle = $('clearTitle'), clearSub = $('clearSub'), clearBadge = $('clearBadge');
  var clearTime = $('clearTime'), clearHints = $('clearHints'), clearBest = $('clearBest');
  var clearNext = $('clearNext'), clearOther = $('clearOther'), clearLevels = $('clearLevels');
  var menuSheet = $('menuSheet'), menuTitle = $('menuTitle'), menuReset = $('menuReset'), menuOther = $('menuOther');
  var menuHelp = $('menuHelp'), menuSound = $('menuSound'), menuLevels = $('menuLevels');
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
  function loadSave() {
    var s = { v: 1, cleared: {}, best: {}, puzzleIds: {} };
    try {
      var raw = window.localStorage && window.localStorage.getItem(SAVE_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          var k;
          if (o.cleared) for (k in o.cleared) {
            var lv1 = parseInt(k, 10);
            if (o.cleared[k] && lv1 >= 1 && lv1 <= E.MAX_LEVEL) s.cleared[lv1] = true;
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
    return s;
  }
  function writeSave() {
    try { window.localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {}
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var save = loadSave();
  var screen = 'levels';
  var puzzle = null;
  var level = 1, puzzleId = 0;
  var placements = {};       // 내가 보드에 놓은 조각 { piece: {o,x,y} }
  var trayO = {};            // 트레이 조각의 현재 방향 { piece: o }
  var selected = null;       // 선택된 트레이 조각 (문자)
  var undoStack = [];
  var hintPiece = null;
  var hintsUsed = 0;
  var cleared = false;
  var sheetOpen = false;
  var popPiece = null;
  var cs = 56, tcs = 15;     // 보드 칸 px · 트레이 칸 px
  var snapEl = null;
  var drag = null;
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
        cls: 'placed' + (popPiece === p ? ' pop' : ''), gloss: true,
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
    btnHint.disabled = cleared || pc >= puzzle.missing.length;
    var active = activePiece();
    btnRotate.classList.toggle('lit', !!active);
    btnFlip.classList.toggle('lit', !!active);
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
    return {
      version: 1,
      screen: screen,
      level: level,
      puzzleId: puzzleId,
      puzzleKey: puzzle ? puzzle.key : null,
      placedCount: E.placedCount(placements),
      totalToPlace: puzzle ? puzzle.missing.length : level,
      placedPieces: Object.keys(placements),
      remainingPieces: remaining,
      trayOrients: trayRem,
      selected: selected,
      elapsedMs: Math.round(timerNow()),
      timerRunning: timerOn,
      hintsUsed: hintsUsed,
      hintPiece: hintPiece,
      cleared: cleared
    };
  }
  function shallowCopy(o) { var r = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; return r; }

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
    var on = Snd.isEnabled();
    var txt = on ? '♪ 소리 켜짐' : '♪ 소리 꺼짐';
    if (levelsSound) { levelsSound.textContent = txt; levelsSound.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    if (menuSound) menuSound.textContent = txt;
  }
  function toggleSound() {
    var on = Snd.toggle();
    renderSoundLabels();
    if (on) { Snd.unlock(); Snd.play('select'); }
  }

  function renderLevelGrid() {
    var html = '';
    for (var lv = 1; lv <= E.MAX_LEVEL; lv++) {
      var done = !!save.cleared[lv];
      var best = save.best[lv];
      html += '<button type="button" class="level-tile' + (done ? ' cleared' : '') + '" data-level="' + lv + '" aria-label="Lv.' + lv + ' · ' + lv + '조각' + (done ? ' · 완료' : '') + '">' +
        '<span class="lt-num">Lv.' + lv + '</span>' +
        '<span class="lt-sub">' + lv + '조각</span>' +
        '<span class="lt-best">' + (done && best ? fmtTime(best) : '') + '</span>' +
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

  /* ── 선택 · 회전 · 뒤집기 ────────────────────────────── */
  function selectPiece(p) {
    if (cleared || !p || !puzzle) return;
    selected = p;
    Snd.play('select');
    renderTray();
    updateHud();
    emitState();
  }

  function transformActive(kind) {
    if (cleared || !puzzle) return;
    if (drag) {
      var prevO = drag.o;
      drag.o = kind === 'rot' ? E.rotateOrientation(drag.piece, drag.o) : E.flipOrientation(drag.piece, drag.o);
      Snd.play(kind === 'rot' ? 'rotate' : 'flip');
      if (drag.moved) {
        var orN = E.orientation(drag.piece, drag.o);
        drag.grabX = (orN.w * cs) / 2;
        drag.grabY = (orN.h * cs) / 2;
        buildDragPiece();
        updateDragVisual();
      }
      if (prevO === drag.o) { /* X 조각: 모양 그대로 */ }
      return;
    }
    if (!selected) {
      toast('트레이에서 조각을 먼저 탭해 고르세요');
      return;
    }
    var wasO = trayO[selected];
    trayO[selected] = kind === 'rot' ? E.rotateOrientation(selected, wasO) : E.flipOrientation(selected, wasO);
    Snd.play(kind === 'rot' ? 'rotate' : 'flip');
    renderTray();
    emitState();
  }

  function doRotate() { transformActive('rot'); }
  function doFlip() { transformActive('flip'); }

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
  function afterBoardChange(placedPiece) {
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
    if (hintPiece && placements[hintPiece]) hintPiece = null;
    Snd.play('pick');
    renderBoardPieces();
    renderTray();
    updateHud();
    emitState();
  }

  function onClear() {
    cleared = true;
    selected = null;
    hintPiece = null;
    renderBoardPieces();
    syncTimer();
    var ms = Math.round(timerAccum);
    var prev = save.best[level];
    var isNew = !prev || ms < prev;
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
      clearSub.textContent = 'Lv.' + level + ' · ' + level + '조각' + (puzzleId > 0 ? ' · 퍼즐 ' + (puzzleId + 1) : '');
      clearTime.textContent = fmtTime(ms);
      clearHints.textContent = String(hintsUsed);
      clearBest.textContent = fmtTime(save.best[level]);
      clearBadge.hidden = !isNew;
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
  function setSnapGhost(piece, o, tx, ty, valid) {
    clearSnapGhost();
    var or = E.orientation(piece, o);
    var abs = [];
    for (var i = 0; i < or.cells.length; i++) {
      var x = tx + or.cells[i][0], y = ty + or.cells[i][1];
      if (x >= 0 && x < E.COLS && y >= 0 && y < E.ROWS) abs.push(y * E.COLS + x);
    }
    if (!abs.length) return;
    var bb = bboxOfCells(abs);
    var holder = document.createElement('div');
    holder.innerHTML = pieceMarkup(piece, bb.rel, bb.w, bb.h, cs, {
      cls: 'snap ' + (valid ? 'ok' : 'bad'), noLabel: true,
      gloss: valid, style: 'left:' + bb.minX * cs + 'px;top:' + bb.minY * cs + 'px;'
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
    var tx = Math.round((floatLeft - b.left) / cs);
    var ty = Math.round((floatTop - b.top) / cs);
    var valid = E.canPlace(puzzle, placements, drag.piece, drag.o, tx, ty);
    drag.target = { x: tx, y: ty, valid: valid, o: drag.o };
    drag.valid = valid;
    if (overBoard) setSnapGhost(drag.piece, drag.o, tx, ty, valid);
    else clearSnapGhost();
    if (drag.svg) drag.svg.classList.toggle('invalid', overBoard && !valid);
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
      if (d.source === 'tray') selectPiece(d.piece);
      else pickUpFromBoard(d.piece);
      return;
    }
    finishDrag(d);
  }

  function finishDrag(d) {
    drag = null;
    cleanupDragVisual();
    var b = board.getBoundingClientRect();
    var target = d.target;
    var attempted = d.moved && d.overBoard;
    var pieceBelowBoard = d.center && d.center.y > b.bottom + cs * 0.25;

    if (attempted && target && target.valid) {
      if (d.source === 'board' && target.x === d.orig.x && target.y === d.orig.y && d.o === d.orig.o) {
        // 제자리로 돌아옴 — 변화 없음
        Snd.play('drop');
        renderBoardPieces();
        renderTray();
        updateHud();
        return;
      }
      var next = E.place(puzzle, placements, d.piece, d.o, target.x, target.y);
      if (next) {
        pushUndo();
        placements = next;
        selected = null;
        Snd.play('place');
        afterBoardChange(d.piece);
        return;
      }
    }

    // 보드에서 끌어낸 조각을 보드 아래(트레이 쪽)로 내려놓음 → 트레이로
    if (d.source === 'board' && (pieceBelowBoard || !attempted)) {
      if (pieceBelowBoard) {
        pushUndo();
        delete placements[d.piece];
        trayO[d.piece] = d.o;
        selected = d.piece;
        Snd.play('drop');
        renderBoardPieces();
        renderTray();
        updateHud();
        emitState();
        return;
      }
    }
    if (attempted) { Snd.play('invalid'); toast('여기에는 놓을 수 없어요'); }
    else Snd.play('drop');
    renderBoardPieces();
    renderTray();
    updateHud();
  }

  /* ── 이벤트 연결 ─────────────────────────────────────── */
  levelGrid.addEventListener('click', function (e) {
    var tile = e.target && e.target.closest ? e.target.closest('.level-tile') : null;
    if (!tile) return;
    var lv = parseInt(tile.getAttribute('data-level'), 10);
    if (lv) startLevel(lv);
  });
  btnHowto.addEventListener('click', openHelp);
  levelsSound.addEventListener('click', toggleSound);
  btnBack.addEventListener('click', goLevels);
  btnMenu.addEventListener('click', openMenu);
  btnRotate.addEventListener('click', doRotate);
  btnFlip.addEventListener('click', doFlip);
  btnUndo.addEventListener('click', doUndo);
  btnHint.addEventListener('click', doHint);

  clearNext.addEventListener('click', function () { if (level < E.MAX_LEVEL) startLevel(level + 1); });
  clearOther.addEventListener('click', function () { hideClearOverlay(); doOtherPuzzle(); });
  clearLevels.addEventListener('click', goLevels);

  menuReset.addEventListener('click', function () { hideMenu(); doReset(); toast('처음 상태로 되돌렸어요'); });
  menuOther.addEventListener('click', function () { hideMenu(); doOtherPuzzle(); });
  menuHelp.addEventListener('click', function () { hideMenu(); openHelp(); });
  menuSound.addEventListener('click', toggleSound);
  menuLevels.addEventListener('click', function () { hideMenu(); goLevels(); });
  menuSheet.addEventListener('click', function (e) { if (e.target === menuSheet) hideMenu(); });
  helpClose.addEventListener('click', hideHelp);
  helpSheet.addEventListener('click', function (e) { if (e.target === helpSheet) hideHelp(); });

  trayInner.addEventListener('click', function (e) {
    if (e.detail !== 0) return; // 키보드(Enter/Space)로 누른 경우만
    var slot = e.target && e.target.closest ? e.target.closest('.tray-slot') : null;
    if (slot) selectPiece(slot.getAttribute('data-piece'));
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
      if (screen === 'game' && selected) { selected = null; renderTray(); updateHud(); }
      return;
    }
    if (screen !== 'game' || cleared || !clearOverlay.hidden) return;
    if (!menuSheet.hidden || !helpSheet.hidden) return;
    var k = (e.key || '').toLowerCase();
    if (k === 'r') { e.preventDefault(); doRotate(); }
    else if (k === 'f') { e.preventDefault(); doFlip(); }
    else if (k === 'u' || k === 'z') { e.preventDefault(); doUndo(); }
    else if (k === 'h') { e.preventDefault(); doHint(); }
  });

  /* ── 공개 상태 (향후 온라인 대전 연동용) ─────────────── */
  window.PentominoGame = {
    version: 1,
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
