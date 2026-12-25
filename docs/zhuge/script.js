/* 제갈량 · ZHUGE v5 — 화면 전환 · 치비 캐릭터 렌더러(보병·궁수·기병) · 자유 곡선 경로 그리기 · 드래그 편성 · 소리 UI · 세이브
 * 엔진(engine.js)의 순수 시뮬레이션 위에 60fps Canvas 2D 렌더링과 상태 기반 화면을 얹는다.
 * 화면: menu → stages → prep → battle → result  (+ settings)
 *  · 출격 준비: 지도를 드래그해 자유 곡선 경로 그리기 + 그룹 카드 사이 병사 드래그 앤 드롭
 *  · 하단 3버튼: 병사 랜덤 추가(보병·궁수·기병 1:1:1) · 정원 추가(모든 그룹 +1) · 그룹 추가
 */
(function () {
  'use strict';

  var Z = window.ZHUGE;
  var Snd = window.ZHUGE_SOUND;
  var SAVE_KEY = 'zhuge.save.v1'; // v1/v2 세이브도 같은 키에서 읽어 migrateSave로 v3로 안전하게 변환
  var GROUP_COLORS = ['#3b4f86', '#2e7a6e', '#7a4f8c', '#8c6a2e'];
  var GROUP_SOFT = ['#93a4cf', '#86c0b6', '#b79ac7', '#c7ad7c'];
  var GROUP_TINT = ['#e9edf8', '#dff0ea', '#efe3f4', '#f3e9d2'];
  var SKIN = '#ffe2c2', SKIN_LINE = '#6b4c34';

  /* ───────────────────────── DOM ───────────────────────── */
  var $ = function (id) { return document.getElementById(id); };
  var screens = {};
  ['menu', 'stages', 'prep', 'battle', 'result', 'settings'].forEach(function (k) {
    screens[k] = $('screen-' + k);
  });
  var prepFieldSlot = $('prepFieldSlot');
  var battleFieldSlot = $('battleFieldSlot');

  var menuCanvas = $('menuCanvas');
  var menuCtx = menuCanvas.getContext('2d');

  // 전장 캔버스는 하나만 만들어 준비/전투 화면 슬롯 사이를 옮겨 다닌다
  var cv = document.createElement('canvas');
  cv.id = 'field';
  cv.setAttribute('aria-label', '전장');
  var ctx = cv.getContext('2d');
  prepFieldSlot.insertBefore(cv, prepFieldSlot.firstChild);

  /* ───────────────────────── 상태 ───────────────────────── */
  var save = loadSave();
  var curStage = save.stage || 1;
  var selGroup = 0;
  var currentScreen = 'menu';
  var switchTimer = null;
  var battle = null;
  var scene = null;              // 준비 화면 미리보기 전투
  var speed = 1, paused = false;
  var clock = 0, lastTs = 0, acc = 0;
  var fx = [];
  var resultPending = false, resultDelay = 0;
  var lastSplashT = -10;
  var lastHoofT = -10;
  var lastHitSoundT = -10;
  var view = { w: 360, h: 225, dpr: 1, scale: 22.5, terrain: null };
  var menuView = { w: 360, h: 225, dpr: 1, scale: 22.5 };
  var grain = null;
  var lastHudKey = '';
  var hintTimer = 0;
  var menuScene = null;
  /* v3 인터랙션 상태 */
  var pathDraw = null;           // { group, raw:[{x,y}], pointerId } — 곡선 경로 그리기 중
  var pathBurst = null;          // { group, t } — 경로 완성 반짝임
  var drag = null;               // { uid, fromGroup, slot, startX, startY, active, pointerId, ghost, hover }
  var suppressCardClickUntil = 0;
  var toastTimer = null;
  var pullPopEl = null, pullPopTimer = null, pullPopCleanTimer = null;

  /* ───────────────────────── 세이브 ───────────────────────── */
  function loadSave() {
    var raw = null;
    try { raw = JSON.parse(window.localStorage.getItem(SAVE_KEY)); } catch (e) { raw = null; }
    return Z.migrateSave(raw);
  }
  function persist() {
    try { window.localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* 저장 불가 환경 무시 */ }
  }
  function hasProgress() {
    if (save.unlocked > 1) return true;
    if (save.cleared && save.cleared.some(Boolean)) return true;
    if (save.capUps > 0 || save.groupUps > 0) return true;
    if (save.gold !== Z.START_GOLD) return true;
    for (var k in save.bought) if (save.bought[k] > 0) return true;
    return false;
  }

  function stageDef() { return Z.stageById(curStage); }

  function getPlans() {
    var key = String(curStage);
    if (!save.plans[key]) save.plans[key] = Z.plansForStage(save, curStage);
    var arr = save.plans[key];
    var defs = null;
    while (arr.length < save.groups) {
      defs = defs || Z.plansForStage(save, curStage);
      var dd = defs[arr.length] || { order: 'attack', waypoints: [] };
      arr.push({ order: dd.order, waypoints: dd.waypoints.map(function (w) { return { x: w.x, y: w.y }; }) });
    }
    if (arr.length > save.groups) arr.length = save.groups;
    for (var i = 0; i < arr.length; i++) {
      if (!arr[i] || typeof arr[i] !== 'object') arr[i] = { order: 'attack', waypoints: [] };
      if (!Array.isArray(arr[i].waypoints)) arr[i].waypoints = [];
      arr[i].order = arr[i].order === 'move' ? 'move' : 'attack';
      if ('hold' in arr[i]) delete arr[i].hold;   // v3: 홀드 없음
    }
    return arr;
  }

  function buildBattle(seed) {
    var counts = Z.groupUnitTypes(save);
    var plans = getPlans();
    var use = [];
    for (var i = 0; i < counts.length; i++) {
      use.push({
        order: plans[i] && plans[i].order === 'move' ? 'move' : 'attack',
        waypoints: (plans[i] ? plans[i].waypoints : []).map(function (w) { return { x: w.x, y: w.y }; })
      });
    }
    return Z.createBattle({ stageId: curStage, counts: counts, plans: use, seed: seed });
  }

  /* ───────────────────────── 캔버스 크기 ───────────────────────── */
  function resizeField() {
    var wrap = cv.parentNode;
    if (!wrap || !wrap.getBoundingClientRect) return;
    var rect = wrap.getBoundingClientRect();
    if (rect.width < 20) return; // 숨겨진 화면 이름
    var cssW = Math.max(200, Math.round(rect.width));
    var cssH = Math.round(cssW * (Z.WORLD.h / Z.WORLD.w));
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.style.width = cssW + 'px';
    cv.style.height = cssH + 'px';
    cv.width = Math.round(cssW * dpr);
    cv.height = Math.round(cssH * dpr);
    view.w = cssW; view.h = cssH; view.dpr = dpr; view.scale = cssW / Z.WORLD.w;
  }
  function resizeMenu() {
    var rect = menuCanvas.parentNode.getBoundingClientRect();
    if (rect.width < 20) return;
    var cssW = Math.max(200, Math.round(rect.width));
    var cssH = Math.round(cssW * (Z.WORLD.h / Z.WORLD.w));
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    menuCanvas.style.height = cssH + 'px';
    menuCanvas.width = Math.round(cssW * dpr);
    menuCanvas.height = Math.round(cssH * dpr);
    menuView.w = cssW; menuView.h = cssH; menuView.dpr = dpr; menuView.scale = cssW / Z.WORLD.w;
  }
  function makeGrain() {
    var g = document.createElement('canvas');
    g.width = 96; g.height = 96;
    var c = g.getContext('2d');
    for (var i = 0; i < 900; i++) {
      var x = Math.random() * 96, y = Math.random() * 96;
      var a = Math.random() * 0.05;
      c.fillStyle = Math.random() > 0.5 ? 'rgba(90,72,40,' + a + ')' : 'rgba(255,250,235,' + (a * 1.4) + ')';
      c.fillRect(x, y, 1.2, 1.2);
    }
    grain = ctx.createPattern(g, 'repeat');
  }

  /* ───────────────────────── 그리기: 지형 ───────────────────────── */
  function S(v) { return v * view.scale; }
  function roundRect(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function easeOutCubic(x) { return 1 - Math.pow(1 - x, 3); }

  function cellGlyph(terrain, c, r) {
    if (c < 0 || r < 0 || c >= Z.WORLD.w || r >= Z.WORLD.h) return '.';
    return terrain[r].charAt(c);
  }

  function drawTerrain(c, V, terrain, t) {
    var w = V.w, h = V.h, sc = V.scale;
    var g = c.createLinearGradient(0, 0, w * 0.4, h);
    g.addColorStop(0, '#f0e9d9');
    g.addColorStop(0.55, '#eae2cf');
    g.addColorStop(1, '#e1d7c1');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    if (grain && c === ctx) { c.save(); c.globalAlpha = 0.55; c.fillStyle = grain; c.fillRect(0, 0, w, h); c.restore(); }

    // 얇은 모눈
    c.strokeStyle = 'rgba(96,82,58,0.07)';
    c.lineWidth = 1;
    c.beginPath();
    for (var col = 1; col < Z.WORLD.w; col++) { c.moveTo(col * sc + 0.5, 0); c.lineTo(col * sc + 0.5, h); }
    for (var row = 1; row < Z.WORLD.h; row++) { c.moveTo(0, row * sc + 0.5); c.lineTo(w, row * sc + 0.5); }
    c.stroke();

    drawRivers(c, V, terrain, t);
    drawHills(c, V, terrain);

    c.strokeStyle = 'rgba(96,80,52,0.28)';
    c.lineWidth = 1.5;
    c.strokeRect(0.75, 0.75, w - 1.5, h - 1.5);
  }

  /* ── 강: 맑은 파란 물길 · 양옆 모래 강둑 · 흐르는 물결 ── */
  function drawRivers(c, V, terrain, t) {
    var sc = V.scale;
    var tiles = [];
    for (var r = 0; r < Z.WORLD.h; r++) for (var k = 0; k < Z.WORLD.w; k++) {
      if (cellGlyph(terrain, k, r) === '~') tiles.push([k, r]);
    }
    if (!tiles.length) return;
    var i;
    // 물 바탕
    for (i = 0; i < tiles.length; i++) {
      var x = tiles[i][0], y = tiles[i][1];
      var px = x * sc, py = y * sc;
      var g = c.createLinearGradient(px, py, px + sc, py + sc);
      g.addColorStop(0, '#93cbe8');
      g.addColorStop(0.5, '#6fb3da');
      g.addColorStop(1, '#5fa4cd');
      c.fillStyle = g;
      c.fillRect(px - 0.4, py - 0.4, sc + 0.8, sc + 0.8);
    }
    // 강둑(모래선): 강 타일과 평지 타일 사이 사방 가장자리
    var bw = Math.max(2, sc * 0.12);
    c.fillStyle = '#e7d5a6';
    for (i = 0; i < tiles.length; i++) {
      var tx = tiles[i][0], ty = tiles[i][1];
      var bx = tx * sc, by = ty * sc;
      if (cellGlyph(terrain, tx, ty - 1) !== '~') c.fillRect(bx, by - bw, sc + 0.4, bw);
      if (cellGlyph(terrain, tx, ty + 1) !== '~') c.fillRect(bx, by + sc, sc + 0.4, bw);
      if (cellGlyph(terrain, tx - 1, ty) !== '~') c.fillRect(bx - bw, by, bw, sc + 0.4);
      if (cellGlyph(terrain, tx + 1, ty) !== '~') c.fillRect(bx + sc, by, bw, sc + 0.4);
    }
    c.strokeStyle = 'rgba(150,124,78,0.28)';
    c.lineWidth = 1;
    for (i = 0; i < tiles.length; i++) {
      var tx2 = tiles[i][0], ty2 = tiles[i][1];
      var bx2 = tx2 * sc, by2 = ty2 * sc;
      if (cellGlyph(terrain, tx2, ty2 + 1) !== '~') { c.beginPath(); c.moveTo(bx2, by2 + sc); c.lineTo(bx2 + sc, by2 + sc); c.stroke(); }
    }
    // 흐르는 물결(가로 물살 + 반짝임)
    for (i = 0; i < tiles.length; i++) {
      var wx0 = tiles[i][0], wy0 = tiles[i][1];
      var px0 = wx0 * sc, py0 = wy0 * sc;
      c.save();
      c.beginPath(); c.rect(px0, py0, sc, sc); c.clip();
      var ph = (wx0 * 0.37 + wy0 * 0.61) % 1;
      for (var k2 = 0; k2 < 2; k2++) {
        var dir = k2 === 0 ? 1 : -1;
        var prog = ((t * 0.22 * dir + ph + k2 * 0.5) % 1 + 1) % 1;
        var wxp = px0 + prog * sc * 1.3 - sc * 0.15;
        var wyp = py0 + sc * (0.32 + 0.36 * k2) + Math.sin(t * 1.4 + wx0 * 0.9 + wy0 * 0.7 + k2) * sc * 0.05;
        c.strokeStyle = 'rgba(255,255,255,' + (k2 === 0 ? 0.42 : 0.26) + ')';
        c.lineWidth = Math.max(1, sc * 0.045);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(wxp - sc * 0.16, wyp);
        c.quadraticCurveTo(wxp, wyp + sc * 0.09, wxp + sc * 0.16, wyp);
        c.stroke();
      }
      // 반짝이는 잔물결 점
      var tw = (Math.sin(t * 2.2 + wx0 * 1.7 + wy0 * 2.3) + 1) / 2;
      if (tw > 0.72) {
        c.fillStyle = 'rgba(255,255,255,' + ((tw - 0.72) * 1.6).toFixed(3) + ')';
        c.beginPath();
        c.arc(px0 + sc * (0.25 + 0.5 * ((wx0 * 13 + wy0 * 7) % 5) / 5), py0 + sc * (0.25 + 0.5 * ((wx0 * 5 + wy0 * 11) % 7) / 7), Math.max(0.8, sc * 0.035), 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }
    // 첫 강 타일 위 작은 안내 캡션
    var minC = 99, minR = 99;
    for (i = 0; i < tiles.length; i++) { if (tiles[i][0] < minC) { minC = tiles[i][0]; minR = tiles[i][1]; } else if (tiles[i][0] === minC && tiles[i][1] < minR) minR = tiles[i][1]; }
    // '강' 캡션은 물 타일 맨 윗줄의 왼쪽에
    var topR = 99;
    for (i = 0; i < tiles.length; i++) if (tiles[i][0] === minC && tiles[i][1] < topR) topR = tiles[i][1];
    c.save();
    c.font = '700 ' + Math.max(8.5, Math.round(sc * 0.36)) + 'px system-ui, sans-serif';
    c.fillStyle = 'rgba(24,72,104,0.78)';
    c.textBaseline = 'middle';
    c.fillText('▼ 강 -10%', minC * sc + sc * 0.12, topR * sc + sc * 0.42);
    c.restore();
  }

  function isHillGlyph(terrain, k, r) { return cellGlyph(terrain, k, r) === '^'; }

  function drawHills(c, V, terrain) {
    var sc = V.scale, w = V.w, h = V.h;
    var tiles = [];
    for (var r = 0; r < Z.WORLD.h; r++) for (var k = 0; k < Z.WORLD.w; k++) if (isHillGlyph(terrain, k, r)) tiles.push([k, r]);
    if (!tiles.length) return;

    c.save();
    c.shadowColor = 'rgba(70, 54, 28, 0.34)';
    c.shadowBlur = Math.max(5, sc * 0.26);
    c.shadowOffsetY = Math.max(2.5, sc * 0.13);
    c.fillStyle = '#bdb389';
    for (var i = 0; i < tiles.length; i++) c.fillRect(tiles[i][0] * sc - 0.6, tiles[i][1] * sc - 0.6, sc + 1.2, sc + 1.2);
    c.restore();

    var inset = sc * 0.11;
    c.fillStyle = '#ded7b6';
    for (var j = 0; j < tiles.length; j++) {
      var cx = tiles[j][0], cr = tiles[j][1];
      c.fillRect(cx * sc + inset, cr * sc + inset, sc - inset * 2, sc - inset * 2);
    }
    for (var k2 = 0; k2 < tiles.length; k2++) {
      var x = tiles[k2][0], y = tiles[k2][1];
      var px = x * sc, py = y * sc;
      if (!isHillGlyph(terrain, x, y - 1)) {
        c.fillStyle = 'rgba(255,253,244,0.85)';
        c.fillRect(px + inset * 0.6, py + inset, sc - inset * 1.2, Math.max(1.2, sc * 0.055));
      }
      if (!isHillGlyph(terrain, x, y + 1)) {
        var grd = c.createLinearGradient(0, py + sc - sc * 0.34, 0, py + sc);
        grd.addColorStop(0, 'rgba(120,108,78,0)');
        grd.addColorStop(1, 'rgba(106,94,64,0.42)');
        c.fillStyle = grd;
        c.fillRect(px + inset * 0.4, py + sc - sc * 0.34, sc - inset * 0.8, sc * 0.34);
        c.fillStyle = 'rgba(96,84,56,0.5)';
        c.fillRect(px, py + sc - Math.max(1.2, sc * 0.06), sc, Math.max(1.2, sc * 0.06));
      }
      if (!isHillGlyph(terrain, x - 1, y)) {
        c.fillStyle = 'rgba(255,253,244,0.5)';
        c.fillRect(px + inset, py + inset * 0.6, Math.max(1, sc * 0.045), sc - inset * 1.2);
      }
      if (!isHillGlyph(terrain, x + 1, y)) {
        c.fillStyle = 'rgba(110,98,68,0.3)';
        c.fillRect(px + sc - Math.max(1, sc * 0.05) - inset * 0.6, py + inset * 0.6, Math.max(1, sc * 0.05), sc - inset * 1.2);
      }
    }
    c.save();
    c.strokeStyle = 'rgba(120,106,72,0.22)';
    c.lineWidth = 1;
    for (var t2 = 0; t2 < tiles.length; t2++) {
      var tx = tiles[t2][0], ty = tiles[t2][1];
      if (!isHillGlyph(terrain, tx, ty + 1)) {
        c.beginPath();
        var bx = tx * sc, by = ty * sc + sc * 0.72;
        c.moveTo(bx + sc * 0.14, by + sc * 0.18); c.lineTo(bx + sc * 0.36, by - sc * 0.06);
        c.moveTo(bx + sc * 0.58, by + sc * 0.18); c.lineTo(bx + sc * 0.8, by - sc * 0.06);
        c.stroke();
      }
    }
    c.restore();

    var minC = 99;
    for (var q = 0; q < tiles.length; q++) if (tiles[q][0] < minC) minC = tiles[q][0];
    var topR = 99;
    for (var q2 = 0; q2 < tiles.length; q2++) if (tiles[q2][0] === minC && tiles[q2][1] < topR) topR = tiles[q2][1];
    c.save();
    c.font = '700 ' + Math.max(8.5, Math.round(sc * 0.36)) + 'px system-ui, sans-serif';
    c.fillStyle = 'rgba(92,78,44,0.75)';
    c.textBaseline = 'middle';
    c.fillText('▲ 언덕 +10%', minC * sc + sc * 0.14, topR * sc + sc * 0.5);
    c.restore();
    void w; void h;
  }

  /* ───────────────────────── 그리기: 경로 (자유 곡선 점선 화살표) ───────────────────────── */
  function groupCentroid(gi) {
    if (!scene) return null;
    var sx = 0, sy = 0, n = 0;
    for (var u = 0; u < scene.units.length; u++) {
      var un = scene.units[u];
      if (un.team === 'player' && un.groupIndex === gi && un.alive) { sx += un.x; sy += un.y; n++; }
    }
    if (!n) return null;
    return { x: sx / n, y: sy / n };
  }

  /* 점선 곡선 + 흰 외관선 + 끝 화살촉 + 은은한 발광. pts는 world 좌표 배열 */
  function drawCurvePath(pts, col, opts) {
    opts = opts || {};
    if (!pts || !pts.length) return;
    var sc = view.scale;
    var wps = pts.map(function (p) { return [S(p.x), S(p.y)]; });
    var sel = !!opts.sel;
    var alpha = opts.alpha == null ? (sel ? 1 : 0.36) : opts.alpha;
    var dashOn = opts.dash !== false;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (sel) { ctx.shadowColor = col; ctx.shadowBlur = Math.max(4, sc * 0.35); }
    // 1) 외관선 (흰테)
    ctx.beginPath();
    ctx.moveTo(wps[0][0], wps[0][1]);
    for (var i = 1; i < wps.length; i++) ctx.lineTo(wps[i][0], wps[i][1]);
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255,252,242,0.9)';
    ctx.lineWidth = sel ? 6.5 : 4.2;
    ctx.stroke();
    // 2) 색 점선
    if (dashOn) ctx.setLineDash([Math.max(5, sc * 0.30), Math.max(4, sc * 0.22)]);
    if (dashOn && opts.dashOffset) ctx.lineDashOffset = opts.dashOffset;
    ctx.strokeStyle = col;
    ctx.lineWidth = sel ? 3 : 2.1;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;

    // 3) 화살촉
    var n = wps.length;
    if (n < 2) return;
    var ex = wps[n - 1][0], ey = wps[n - 1][1];
    var ang = Math.atan2(ey - wps[n - 2][1], ex - wps[n - 2][0]);
    var alen = Math.max(8, sc * 0.42);
    ctx.fillStyle = col;
    ctx.strokeStyle = 'rgba(255,252,242,0.95)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ex + Math.cos(ang) * alen, ey + Math.sin(ang) * alen);
    ctx.lineTo(ex + Math.cos(ang + 2.5) * alen * 0.82, ey + Math.sin(ang + 2.5) * alen * 0.82);
    ctx.lineTo(ex + Math.cos(ang - 2.5) * alen * 0.82, ey + Math.sin(ang - 2.5) * alen * 0.82);
    ctx.closePath();
    ctx.stroke(); ctx.fill();

    // 4) 시작점 표식
    ctx.beginPath(); ctx.arc(wps[0][0], wps[0][1], Math.max(3.6, sc * 0.16), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,252,242,0.95)'; ctx.fill();
    ctx.beginPath(); ctx.arc(wps[0][0], wps[0][1], Math.max(2.2, sc * 0.1), 0, Math.PI * 2);
    ctx.fillStyle = col; ctx.fill();

    // 5) 그리기 중 꼬리 발광 + 펜 끝 점
    if (opts.live) {
      var gr = ctx.createRadialGradient(ex, ey, 0, ex, ey, Math.max(14, sc * 0.9));
      gr.addColorStop(0, 'rgba(255,244,206,0.75)');
      gr.addColorStop(0.5, 'rgba(255,224,150,0.28)');
      gr.addColorStop(1, 'rgba(255,224,150,0)');
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(ex, ey, Math.max(14, sc * 0.9), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fffdf4';
      ctx.strokeStyle = col; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ex, ey, Math.max(4, sc * 0.18), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function drawWaypoints(plans) {
    if (!scene) return;
    for (var gi = 0; gi < plans.length && gi < save.groups; gi++) {
      var c0 = groupCentroid(gi);
      if (!c0) continue;
      var wps = plans[gi].waypoints || [];
      if (!wps.length) continue;
      var sel = gi === selGroup;
      var col = GROUP_COLORS[gi % GROUP_COLORS.length];
      var full = [{ x: c0.x, y: c0.y }].concat(wps);
      drawCurvePath(full, col, { sel: sel, dashOffset: -Math.floor(clock * 26) });
      if (sel && pathBurst && pathBurst.group === gi) {
        var p = Math.min(1, pathBurst.t / 0.45);
        var lastWp = wps[wps.length - 1];
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.9;
        ctx.strokeStyle = col; ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(S(lastWp.x), S(lastWp.y), view.scale * (0.25 + 0.75 * p), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  /* 그리기 중 실시간 미리보기 (점선 + 화살촉 + 꼬리 발광) */
  function drawPathPreview() {
    if (!pathDraw) return;
    var gi = pathDraw.group;
    var col = GROUP_COLORS[gi % GROUP_COLORS.length];
    var c0 = groupCentroid(gi) || pathDraw.raw[0];
    var sm = Z.resamplePath(pathDraw.raw);
    var pts = [{ x: c0.x, y: c0.y }].concat(sm);
    if (pts.length < 2) {
      if (pathDraw.raw.length) pts = [{ x: c0.x, y: c0.y }, pathDraw.raw[0]];
    }
    if (pts.length < 2) return;
    drawCurvePath(pts, col, { sel: true, live: true, dashOffset: -Math.floor(clock * 40) });
  }

  /* ───────────────────────── 그리기: 치비 캐릭터 ───────────────────────── */
  function chibiPalette(u) {
    var gi = (u.groupIndex || 0) % GROUP_COLORS.length;
    if (u.team === 'enemy') {
      if (u.type === 'cavalry') return { main: '#a2483a', dark: '#68281f', hi: '#d08a7a', metal: '#8a3a2e', metalHi: '#c47a6a', pants: '#4e211a', trim: '#d9b06a', sash: '#7e3328', horse: '#8f5a44', horseDark: '#5c3527', horseHi: '#c08a6a', mane: '#3a2418' };
      if (u.type === 'archer') return { main: '#9a5a2e', dark: '#5a3116', hi: '#d9a066', metal: '#8a5a36', metalHi: '#c7966a', pants: '#4a2e1c', trim: '#e0b06a', sash: '#7a4420' };
      return { main: '#a2483a', dark: '#68281f', hi: '#d08a7a', metal: '#8a3a2e', metalHi: '#c47a6a', pants: '#4e211a', trim: '#d9b06a', sash: '#7e3328' };
    }
    if (u.type === 'cavalry') return { main: GROUP_COLORS[gi], dark: '#20283f', hi: GROUP_SOFT[gi], metal: GROUP_COLORS[gi], metalHi: GROUP_SOFT[gi], pants: '#2c3350', trim: '#e6c36a', sash: GROUP_COLORS[gi], horse: '#b07a45', horseDark: '#6d4726', horseHi: '#e0b07a', mane: '#4a2f1a' };
    if (u.type === 'archer') return { main: '#3f9a7a', dark: '#1f5a45', hi: '#8fe0c0', metal: '#2f7d63', metalHi: '#7fd0b2', pants: '#25503f', trim: '#e8d59a', sash: GROUP_COLORS[gi] };
    return { main: GROUP_COLORS[gi], dark: '#20283f', hi: GROUP_SOFT[gi], metal: GROUP_COLORS[gi], metalHi: GROUP_SOFT[gi], pants: '#2c3350', trim: '#e6c36a', sash: GROUP_COLORS[gi] };
  }

  /* 치비 사람 모양 캐릭터 1명 그리기 (발끝이 u.x,u.y 아래쪽)
   * c·V(스케일)를 받아 전장 캔버스와 메뉴 미리보기 캔버스 모두에서 쓴다. */
  function drawChibi(c, V, u, t, isDead, terrain, opts) {
    opts = opts || {};
    var sc = V.scale;
    var r = Math.max(5.9, sc * 0.29);
    var pal = chibiPalette(u);
    var isArch = u.type === 'archer';
    var isCav = u.type === 'cavalry';

    var px = u.x * sc;
    var py = u.y * sc + r * 0.42;
    var fade = 1, rot = 0, scale = 1;
    if (isDead) {
      var dp = Math.min(1, u.deathT / 0.6);
      fade = 1 - dp;
      if (fade <= 0) return;
      py += dp * r * 0.4;
      scale = 1 - dp * 0.3;
      rot = dp * 1.1 * (u.id % 2 ? 1 : -1);
    } else {
      if (u.kick > 0) {
        var kb = easeOutCubic(u.kick) * 0.07 * sc;
        px += u.kickX * kb; py += u.kickY * kb;
      }
      // 숨쉬는 듯한 살짝 흔들림 + 걷기 보빙
      if (u.moving) py -= Math.abs(Math.sin(t * 11 + (u.id || 1) * 1.7)) * r * 0.12;
      else py += Math.sin(t * 2.4 + (u.id || 1) * 1.3) * r * 0.045;
    }

    var terr = terrain ? Z.terrainAtXY(terrain, u.x, u.y) : null;
    var flip = Math.cos(u.facing || 0) < 0 ? -1 : 1;
    var sp = u.swing >= 0 ? Math.min(1, u.swing / Z.SWING_TIME) : -1;
    var walk = t * 11 + (u.id || 1) * 1.9;
    var moving = !!u.moving;
    var flash = u.flash > 0 ? u.flash / 0.16 : 0;

    // 강 위 발밑 물 파문
    if (!isDead && terr && terr.id === 'river') {
      var rp = ((t * 0.9 + (u.id || 1) * 0.37) % 1);
      c.save();
      c.strokeStyle = 'rgba(255,255,255,' + (0.55 * (1 - rp)).toFixed(3) + ')';
      c.lineWidth = Math.max(1, r * 0.14);
      c.beginPath();
      c.ellipse(px, py, r * (0.72 + rp * 0.85), r * (0.26 + rp * 0.32), 0, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }

    c.save();
    c.globalAlpha = isDead ? Math.max(0, fade) : 1;
    c.translate(px, py);
    if (rot) c.rotate(rot);
    c.scale(flip * scale, scale);

    // 발밑 그림자
    c.fillStyle = 'rgba(56,42,22,0.20)';
    c.beginPath(); c.ellipse(0, isCav ? -0.04 * r : 0, isCav ? r * 1.02 : r * 0.82, r * 0.25, 0, 0, Math.PI * 2); c.fill();

    if (isCav) {
      // ── 기병: 치비 말 + 기수 (전용 렌더러) ──
      drawCavalryBody(c, r, pal, { t: t, walk: walk, moving: moving, sp: sp, id: u.id || 1, flash: flash, dead: isDead, happy: !!opts.happy });
    } else {
    // 걷는 다리 (교차)
    var sw = Math.sin(walk) * (moving ? 0.34 : 0.04) * r;
    var lift1 = moving ? Math.max(0, Math.cos(walk)) * 0.11 * r : 0;
    var lift2 = moving ? Math.max(0, -Math.cos(walk)) * 0.11 * r : 0;
    c.strokeStyle = pal.pants;
    c.lineWidth = Math.max(1.6, r * 0.30);
    c.lineCap = 'round';
    c.beginPath(); c.moveTo(-0.20 * r, -0.52 * r); c.lineTo(-0.22 * r + sw, -0.05 * r - lift1); c.stroke();
    c.beginPath(); c.moveTo(0.20 * r, -0.52 * r); c.lineTo(0.22 * r - sw, -0.05 * r - lift2); c.stroke();
    // 신발
    c.fillStyle = pal.dark;
    c.beginPath(); c.ellipse(-0.22 * r + sw + 0.04 * r, -0.03 * r - lift1, r * 0.17, r * 0.10, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(0.22 * r - sw + 0.04 * r, -0.03 * r - lift2, r * 0.17, r * 0.10, 0, 0, Math.PI * 2); c.fill();

    // 궁수 망토(뒤)
    if (isArch && !isDead) {
      c.fillStyle = pal.dark;
      c.beginPath();
      c.moveTo(-0.30 * r, -1.10 * r);
      c.quadraticCurveTo(-0.98 * r, -0.72 * r, -0.70 * r, -0.26 * r);
      c.lineTo(-0.20 * r, -0.34 * r);
      c.closePath();
      c.fill();
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(1, r * 0.10); c.stroke();
    }

    // 몸통(짧은 망토/갑옷)
    var body = { x: -0.48 * r, y: -1.16 * r, w: 0.96 * r, h: 0.76 * r, rad: 0.34 * r };
    roundRect(c, body.x, body.y, body.w, body.h, body.rad);
    c.fillStyle = pal.main; c.fill();
    c.lineWidth = Math.max(1.1, r * 0.12); c.strokeStyle = pal.dark; c.stroke();
    // 가슴 하이라이트 / 띠
    if (isArch) {
      roundRect(c, body.x + 0.10 * r, body.y + 0.10 * r, 0.34 * r, 0.26 * r, 0.12 * r);
      c.fillStyle = pal.hi; c.globalAlpha *= 0.65; c.fill(); c.globalAlpha /= 0.65;
      c.fillStyle = pal.sash;
      c.fillRect(body.x - 0.02 * r, body.y + 0.48 * r, body.w + 0.04 * r, 0.15 * r);
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.8, r * 0.06);
      c.strokeRect(body.x - 0.02 * r, body.y + 0.48 * r, body.w + 0.04 * r, 0.15 * r);
    } else {
      roundRect(c, body.x + 0.12 * r, body.y + 0.10 * r, 0.46 * r, 0.26 * r, 0.12 * r);
      c.fillStyle = pal.hi; c.globalAlpha *= 0.7; c.fill(); c.globalAlpha /= 0.7;
      c.fillStyle = pal.trim;
      c.fillRect(body.x + 0.18 * r, body.y - 0.02 * r, 0.36 * r, 0.10 * r);
    }

    // 보병 방패
    if (!isArch && !isDead) {
      c.beginPath(); c.arc(-0.06 * r, -0.56 * r, 0.36 * r, 0, Math.PI * 2);
      c.fillStyle = pal.metalHi; c.fill();
      c.lineWidth = Math.max(1, r * 0.11); c.strokeStyle = pal.dark; c.stroke();
      c.beginPath(); c.arc(-0.06 * r, -0.56 * r, 0.12 * r, 0, Math.PI * 2);
      c.fillStyle = pal.trim; c.fill();
    }

    // 머리(둥근 큰 머리)
    var hx = 0.03 * r, hy = -1.60 * r, hr = 0.60 * r;
    c.beginPath(); c.arc(hx, hy, hr, 0, Math.PI * 2);
    c.fillStyle = SKIN; c.fill();
    c.lineWidth = Math.max(1, r * 0.10); c.strokeStyle = SKIN_LINE; c.stroke();

    // 얼굴: 볼터치
    c.fillStyle = 'rgba(240,128,118,0.36)';
    c.beginPath(); c.ellipse(0.00 * r, -1.43 * r, 0.11 * r, 0.065 * r, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(0.49 * r, -1.43 * r, 0.11 * r, 0.065 * r, 0, 0, Math.PI * 2); c.fill();
    // 입
    c.strokeStyle = SKIN_LINE; c.lineWidth = Math.max(0.9, r * 0.07); c.lineCap = 'round';
    c.beginPath(); c.arc(0.29 * r, -1.40 * r, 0.075 * r, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();

    // 눈 (피격 시 ×, 승리 시 웃는 눈)
    function drawEye(ex, mode) {
      var ey = -1.60 * r;
      if (mode === 'hit') {
        c.strokeStyle = '#2b2320'; c.lineWidth = Math.max(1.2, r * 0.10); c.lineCap = 'round';
        var a = 0.11 * r;
        c.beginPath(); c.moveTo(ex - a, ey - a); c.lineTo(ex + a, ey + a); c.moveTo(ex + a, ey - a); c.lineTo(ex - a, ey + a); c.stroke();
      } else if (mode === 'happy') {
        c.strokeStyle = '#2b2320'; c.lineWidth = Math.max(1.3, r * 0.11); c.lineCap = 'round';
        c.beginPath(); c.arc(ex, ey + 0.05 * r, 0.13 * r, Math.PI * 1.10, Math.PI * 1.90); c.stroke();
      } else {
        c.fillStyle = '#2b2320';
        c.beginPath(); c.ellipse(ex, ey, 0.085 * r, 0.125 * r, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.95)';
        c.beginPath(); c.arc(ex + 0.03 * r, ey - 0.045 * r, 0.038 * r, 0, Math.PI * 2); c.fill();
      }
    }
    var eyeMode = isDead ? 'happy' : (flash > 0.02 ? 'hit' : (opts.happy ? 'happy' : 'normal'));
    drawEye(0.14 * r, eyeMode);
    drawEye(0.44 * r, eyeMode);

    // 투구(보병) / 두건(궁수)
    if (isArch) {
      // 두건: 머리 위쪽을 덮고 뒤로 뾰족하게
      c.fillStyle = pal.main;
      c.beginPath(); c.arc(hx, hy - 0.02 * r, hr * 1.08, Math.PI * 1.02, Math.PI * 1.98); c.closePath(); c.fill();
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(1, r * 0.11); c.stroke();
      // 뒤로 꺾인 두건 끝
      c.beginPath();
      c.moveTo(-0.24 * r, -2.10 * r);
      c.quadraticCurveTo(-0.82 * r, -2.28 * r, -0.62 * r, -1.86 * r);
      c.closePath();
      c.fillStyle = pal.main; c.fill(); c.strokeStyle = pal.dark; c.lineWidth = Math.max(1, r * 0.10); c.stroke();
      // 두건 하이라이트
      c.strokeStyle = pal.hi; c.lineWidth = Math.max(1, r * 0.12); c.lineCap = 'round';
      c.beginPath(); c.arc(hx, hy - 0.02 * r, hr * 0.82, Math.PI * 1.18, Math.PI * 1.52); c.stroke();
      // 깃털 장식
      c.strokeStyle = pal.trim; c.lineWidth = Math.max(1, r * 0.09);
      c.beginPath(); c.moveTo(-0.58 * r, -1.92 * r); c.lineTo(-0.80 * r, -1.70 * r); c.stroke();
    } else {
      // 투구 돔
      c.fillStyle = pal.metal;
      c.beginPath(); c.arc(hx, hy - 0.05 * r, hr * 1.10, Math.PI * 1.0, Math.PI * 2.0); c.closePath(); c.fill();
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(1, r * 0.11); c.stroke();
      // 투구 챙
      c.fillStyle = pal.metalHi;
      roundRect(c, hx - hr * 1.08, hy - 0.12 * r, hr * 2.16, 0.13 * r, 0.06 * r); c.fill();
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.8, r * 0.06); c.stroke();
      // 투구 하이라이트
      c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = Math.max(1, r * 0.10); c.lineCap = 'round';
      c.beginPath(); c.arc(hx, hy - 0.05 * r, hr * 0.82, Math.PI * 1.18, Math.PI * 1.48); c.stroke();
      // 꼭지(장식)
      c.fillStyle = pal.trim;
      c.beginPath(); c.ellipse(hx, hy - hr * 1.24, 0.10 * r, 0.13 * r, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.7, r * 0.06); c.stroke();
      // 볼 가리개(뒤쪽)
      c.fillStyle = pal.metal;
      roundRect(c, hx - hr * 1.02, hy - 0.16 * r, 0.24 * r, 0.48 * r, 0.10 * r); c.fill();
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.8, r * 0.06); c.stroke();
    }

    // 무기 (얼굴 앞을 가리지 않게 마지막에)
    if (!isDead) {
      if (isArch) {
        // 활: 스윙 중이면 시위를 당겼다 놓는다
        var pull = 0;
        if (sp >= 0 && sp < 0.7) pull = easeOutCubic(sp / 0.7);
        var bx = 0.32 * r, by = -0.82 * r, br = 0.62 * r, ang = 1.05;
        c.strokeStyle = '#6b4a26'; c.lineWidth = Math.max(1.6, r * 0.16); c.lineCap = 'round';
        c.beginPath(); c.arc(bx, by, br, -ang, ang); c.stroke();
        var tx = bx + br * Math.cos(ang), ty1 = by - br * Math.sin(ang), ty2 = by + br * Math.sin(ang);
        var nx = tx - pull * br * 0.62;
        c.strokeStyle = 'rgba(252,248,236,0.95)'; c.lineWidth = Math.max(0.9, r * 0.07);
        c.beginPath(); c.moveTo(tx, ty1); c.lineTo(nx, by); c.lineTo(tx, ty2); c.stroke();
        if (pull > 0.08) {
          // 당겨진 화살
          c.strokeStyle = '#5b4226'; c.lineWidth = Math.max(1.2, r * 0.09);
          c.beginPath(); c.moveTo(nx, by); c.lineTo(nx + r * 0.95, by); c.stroke();
          c.fillStyle = '#f3ecd8';
          c.beginPath(); c.moveTo(nx + r * 1.16, by); c.lineTo(nx + r * 0.90, by - r * 0.13); c.lineTo(nx + r * 0.90, by + r * 0.13); c.closePath(); c.fill();
        }
        c.fillStyle = SKIN;
        c.beginPath(); c.arc(bx + br * 0.12, by, r * 0.15, 0, Math.PI * 2); c.fill();
        c.strokeStyle = SKIN_LINE; c.lineWidth = Math.max(0.8, r * 0.07); c.stroke();
      } else {
        // 창: 예비동작 → 앞으로 돌진 찌르기 → 회수
        var ext = 0;
        if (sp >= 0) {
          if (sp < 0.22) ext = -0.42 * (sp / 0.22);
          else if (sp < 0.5) ext = -0.42 + 1.5 * easeOutCubic((sp - 0.22) / 0.28);
          else ext = 1.08 * (1 - easeOutCubic(Math.min(1, (sp - 0.5) / 0.5)));
        }
        var sy = -0.68 * r;
        var x0 = (0.22 + Math.max(0, ext) * 0.22) * r;
        var x1 = (1.38 + ext) * r;
        c.strokeStyle = '#7a5a34'; c.lineWidth = Math.max(1.4, r * 0.14); c.lineCap = 'round';
        c.beginPath(); c.moveTo(x0, sy); c.lineTo(x1, sy); c.stroke();
        c.fillStyle = '#f3ecd8'; c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.8, r * 0.06);
        c.beginPath(); c.moveTo(x1 + r * 0.46, sy); c.lineTo(x1, sy - r * 0.21); c.lineTo(x1, sy + r * 0.21); c.closePath(); c.fill(); c.stroke();
        // 손
        c.fillStyle = SKIN;
        c.beginPath(); c.arc(0.42 * r, sy, r * 0.15, 0, Math.PI * 2); c.fill();
        c.strokeStyle = SKIN_LINE; c.lineWidth = Math.max(0.8, r * 0.07); c.stroke();
      }
    }

    // 피격 백색 섬광
    }
    if (!isDead && flash > 0) {
      c.save();
      c.fillStyle = 'rgba(255,253,245,' + (0.72 * flash).toFixed(3) + ')';
      c.beginPath();
      if (isCav) c.ellipse(0.05 * r, -1.5 * r, r * 1.15, r * 1.35, 0, 0, Math.PI * 2);
      else c.ellipse(0.02 * r, -1.34 * r, r * 0.86, r * 1.34, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    c.restore();

    if (isDead || opts.hp === false) {
      if (!isDead && opts.badges && terr) drawTerrainBadge(c, px, py, r, terr, isCav);
      return;
    }

    // 체력 바
    var bw = Math.max(12, sc * 0.56), bh = Math.max(2.4, sc * 0.095);
    var bx2 = px - bw / 2, by2 = py - r * (isCav ? 2.95 : 2.55) - bh - 3;
    roundRect(c, bx2 - 0.5, by2 - 0.5, bw + 1, bh + 1, bh / 2 + 0.5);
    c.fillStyle = 'rgba(46,36,22,0.5)'; c.fill();
    var ratio = Math.max(0, Math.min(1, u.hp / u.maxHp));
    if (ratio > 0) {
      roundRect(c, bx2, by2, Math.max(1, bw * ratio), bh, bh / 2);
      c.fillStyle = u.team === 'player' ? (u.type === 'archer' ? '#4aa88a' : (u.type === 'cavalry' ? '#9a74c2' : '#5f7fc4')) : '#c7614f';
      c.fill();
    }
    if (opts.badges && terr) drawTerrainBadge(c, px, py, r, terr, isCav);
  }

  /* ── 기병 치비: 말(몸통·다리·목·머리·꼬리) + 기수(투구·창·페넌트) ── */
  function drawCavalryBody(c, r, pal, o) {
    var walk = o.walk, moving = o.moving, sp = o.sp, t = o.t;
    c.lineCap = 'round'; c.lineJoin = 'round';

    // 꼬리 (달릴수록 크게 흔들린다)
    var sway = Math.sin(walk * 0.8 + 0.6) * (moving ? 0.30 : 0.10) * r;
    c.strokeStyle = pal.mane; c.lineWidth = Math.max(1.6, r * 0.20);
    c.beginPath();
    c.moveTo(-0.86 * r, -1.04 * r);
    c.quadraticCurveTo(-1.42 * r, -1.02 * r, -1.50 * r + sway * 0.4, -0.50 * r + sway);
    c.stroke();

    // 속보(트로트) 다리: 대각선 쌍이 번갈아
    var amp = moving ? 0.30 : 0.04;
    var sA = Math.sin(walk) * amp * r, sB = -sA;
    var lA = moving ? Math.max(0, Math.cos(walk)) * 0.12 * r : 0;
    var lB = moving ? Math.max(0, -Math.cos(walk)) * 0.12 * r : 0;

    // 먼 쪽 다리 (어둡게)
    c.strokeStyle = pal.horseDark; c.lineWidth = Math.max(1.7, r * 0.24);
    c.beginPath(); c.moveTo(-0.58 * r, -0.70 * r); c.lineTo(-0.60 * r + sA, -0.05 * r - lA); c.stroke();
    c.beginPath(); c.moveTo(0.50 * r, -0.70 * r); c.lineTo(0.52 * r + sB, -0.05 * r - lB); c.stroke();
    c.fillStyle = pal.horseDark;
    c.beginPath(); c.ellipse(-0.60 * r + sA, -0.03 * r - lA, r * 0.14, r * 0.08, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(0.52 * r + sB, -0.03 * r - lB, r * 0.14, r * 0.08, 0, 0, Math.PI * 2); c.fill();

    // 말 몸통
    roundRect(c, -0.95 * r, -1.26 * r, 1.70 * r, 0.64 * r, 0.30 * r);
    c.fillStyle = pal.horse; c.fill();
    c.lineWidth = Math.max(1.1, r * 0.10); c.strokeStyle = pal.horseDark; c.stroke();
    // 밝은 배
    roundRect(c, -0.66 * r, -0.82 * r, 1.05 * r, 0.14 * r, 0.07 * r);
    c.fillStyle = pal.horseHi; c.globalAlpha *= 0.55; c.fill(); c.globalAlpha /= 0.55;

    // 가까운 쪽 다리 (밝게) + 말굽
    c.strokeStyle = pal.horse; c.lineWidth = Math.max(2.0, r * 0.27);
    c.beginPath(); c.moveTo(-0.72 * r, -0.68 * r); c.lineTo(-0.74 * r + sB, -0.05 * r - lB); c.stroke();
    c.beginPath(); c.moveTo(0.64 * r, -0.68 * r); c.lineTo(0.66 * r + sA, -0.05 * r - lA); c.stroke();
    c.fillStyle = pal.dark;
    c.beginPath(); c.ellipse(-0.74 * r + sB, -0.03 * r - lB, r * 0.15, r * 0.085, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(0.66 * r + sA, -0.03 * r - lA, r * 0.15, r * 0.085, 0, 0, Math.PI * 2); c.fill();

    // 안장 천 (그룹 색) — 등 위에 드리운다
    roundRect(c, -0.32 * r, -1.31 * r, 0.74 * r, 0.46 * r, 0.12 * r);
    c.fillStyle = pal.main; c.fill();
    c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.9, r * 0.075); c.stroke();
    c.fillStyle = pal.trim;
    c.fillRect(-0.32 * r, -0.92 * r, 0.74 * r, 0.07 * r);
    c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.6, r * 0.045);
    c.strokeRect(-0.32 * r, -0.92 * r, 0.74 * r, 0.07 * r);

    // 목 + 갈기
    c.strokeStyle = pal.horse; c.lineWidth = Math.max(2.2, r * 0.42);
    c.beginPath(); c.moveTo(0.48 * r, -1.12 * r); c.lineTo(0.86 * r, -1.62 * r); c.stroke();
    c.strokeStyle = pal.mane; c.lineWidth = Math.max(1.4, r * 0.16);
    c.beginPath(); c.moveTo(0.34 * r, -1.24 * r); c.quadraticCurveTo(0.60 * r, -1.56 * r, 0.76 * r, -1.86 * r); c.stroke();
    c.beginPath(); c.moveTo(0.50 * r, -1.42 * r); c.lineTo(0.30 * r, -1.46 * r); c.stroke();
    c.beginPath(); c.moveTo(0.64 * r, -1.66 * r); c.lineTo(0.44 * r, -1.72 * r); c.stroke();

    // 머리통 (앞으로 살짝 숙인 각도)
    c.save();
    c.translate(1.00 * r, -1.70 * r);
    c.rotate(0.42);
    roundRect(c, -0.34 * r, -0.22 * r, 0.80 * r, 0.44 * r, 0.20 * r);
    c.fillStyle = pal.horse; c.fill();
    c.strokeStyle = pal.horseDark; c.lineWidth = Math.max(1.0, r * 0.09); c.stroke();
    roundRect(c, 0.18 * r, 0.02 * r, 0.24 * r, 0.16 * r, 0.08 * r);
    c.fillStyle = pal.horseHi; c.globalAlpha *= 0.6; c.fill(); c.globalAlpha /= 0.6;
    c.fillStyle = '#2b2320';
    c.beginPath(); c.ellipse(-0.10 * r, -0.04 * r, 0.065 * r, 0.085 * r, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(0.36 * r, 0.05 * r, 0.04 * r, 0.05 * r, 0, 0, Math.PI * 2); c.fill();
    // 귀
    c.fillStyle = pal.horse;
    c.beginPath(); c.moveTo(-0.24 * r, -0.20 * r); c.lineTo(-0.34 * r, -0.46 * r); c.lineTo(-0.08 * r, -0.26 * r); c.closePath(); c.fill();
    c.strokeStyle = pal.horseDark; c.lineWidth = Math.max(0.8, r * 0.07); c.stroke();
    // 고삐
    c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.7, r * 0.06);
    c.beginPath(); c.moveTo(-0.28 * r, -0.10 * r); c.lineTo(0.34 * r, 0.0 * r); c.stroke();
    c.restore();

    // 기수 몸통
    roundRect(c, -0.30 * r, -1.92 * r, 0.62 * r, 0.66 * r, 0.24 * r);
    c.fillStyle = pal.main; c.fill();
    c.strokeStyle = pal.dark; c.lineWidth = Math.max(1.0, r * 0.09); c.stroke();
    roundRect(c, -0.18 * r, -1.82 * r, 0.30 * r, 0.20 * r, 0.09 * r);
    c.fillStyle = pal.hi; c.globalAlpha *= 0.65; c.fill(); c.globalAlpha /= 0.65;
    c.fillStyle = pal.trim;
    c.fillRect(-0.30 * r, -1.46 * r, 0.62 * r, 0.10 * r);

    // 기수 머리
    var hx = 0.06 * r, hy = -2.26 * r, hr = 0.46 * r;
    c.beginPath(); c.arc(hx, hy, hr, 0, Math.PI * 2);
    c.fillStyle = SKIN; c.fill();
    c.lineWidth = Math.max(1.0, r * 0.09); c.strokeStyle = SKIN_LINE; c.stroke();
    c.fillStyle = 'rgba(240,128,118,0.34)';
    c.beginPath(); c.ellipse(hx - 0.02 * r, hy + 0.13 * r, 0.085 * r, 0.05 * r, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(hx + 0.34 * r, hy + 0.13 * r, 0.085 * r, 0.05 * r, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = SKIN_LINE; c.lineWidth = Math.max(0.8, r * 0.06);
    c.beginPath(); c.arc(hx + 0.18 * r, hy + 0.16 * r, 0.06 * r, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
    // 기수 눈
    var hitEye = o.flash > 0.02;
    var eyeXs = [hx + 0.085 * r, hx + 0.315 * r];
    for (var ei = 0; ei < 2; ei++) {
      var ex = eyeXs[ei];
      if (hitEye) {
        c.strokeStyle = '#2b2320'; c.lineWidth = Math.max(1.1, r * 0.085);
        var ea = 0.085 * r;
        c.beginPath(); c.moveTo(ex - ea, hy - ea); c.lineTo(ex + ea, hy + ea); c.moveTo(ex + ea, hy - ea); c.lineTo(ex - ea, hy + ea); c.stroke();
      } else if (o.happy) {
        c.strokeStyle = '#2b2320'; c.lineWidth = Math.max(1.1, r * 0.09);
        c.beginPath(); c.arc(ex, hy + 0.04 * r, 0.10 * r, Math.PI * 1.10, Math.PI * 1.90); c.stroke();
      } else {
        c.fillStyle = '#2b2320';
        c.beginPath(); c.ellipse(ex, hy, 0.07 * r, 0.10 * r, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.95)';
        c.beginPath(); c.arc(ex + 0.025 * r, hy - 0.035 * r, 0.03 * r, 0, Math.PI * 2); c.fill();
      }
    }
    // 기수 투구
    c.fillStyle = pal.metal;
    c.beginPath(); c.arc(hx, hy - 0.04 * r, hr * 1.08, Math.PI * 1.0, Math.PI * 2.0); c.closePath(); c.fill();
    c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.9, r * 0.085); c.stroke();
    c.fillStyle = pal.metalHi;
    roundRect(c, hx - hr * 1.06, hy - 0.10 * r, hr * 2.12, 0.10 * r, 0.05 * r); c.fill();
    c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.6, r * 0.05); c.stroke();
    c.fillStyle = pal.trim;
    c.beginPath(); c.ellipse(hx, hy - hr * 1.22, 0.075 * r, 0.10 * r, 0, 0, Math.PI * 2); c.fill();

    // 기병 창 + 페넌트 (스윙: 예비동작 → 돌진 찌르기 → 회수)
    if (!o.dead) {
      var ext = 0;
      if (sp >= 0) {
        if (sp < 0.22) ext = -0.42 * (sp / 0.22);
        else if (sp < 0.5) ext = -0.42 + 1.5 * easeOutCubic((sp - 0.22) / 0.28);
        else ext = 1.08 * (1 - easeOutCubic(Math.min(1, (sp - 0.5) / 0.5)));
      }
      var sy = -1.56 * r;
      var x0 = (0.02 + Math.max(0, ext) * 0.18) * r;
      var x1 = (1.66 + ext) * r;
      c.strokeStyle = '#7a5a34'; c.lineWidth = Math.max(1.5, r * 0.13); c.lineCap = 'round';
      c.beginPath(); c.moveTo(x0, sy); c.lineTo(x1, sy); c.stroke();
      c.fillStyle = '#f3ecd8'; c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.8, r * 0.06);
      c.beginPath(); c.moveTo(x1 + r * 0.46, sy); c.lineTo(x1, sy - r * 0.20); c.lineTo(x1, sy + r * 0.20); c.closePath(); c.fill(); c.stroke();
      // 페넌트 깃발 (창끝 뒤로 살랑)
      var wv = Math.sin(t * 7 + o.id) * 0.10 * r;
      c.fillStyle = pal.trim; c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.7, r * 0.05);
      c.beginPath();
      c.moveTo(x1 - 0.06 * r, sy - 0.02 * r);
      c.lineTo(x1 - 0.64 * r, sy - 0.34 * r + wv);
      c.lineTo(x1 - 0.04 * r, sy - 0.26 * r);
      c.closePath(); c.fill(); c.stroke();
      // 기수 손
      c.fillStyle = SKIN;
      c.beginPath(); c.arc(0.34 * r, sy, r * 0.13, 0, Math.PI * 2); c.fill();
      c.strokeStyle = SKIN_LINE; c.lineWidth = Math.max(0.8, r * 0.065); c.stroke();
    }
  }

  function drawTerrainBadge(c, px, py, r, terr, isCav) {
    if (terr.id !== 'hill' && terr.id !== 'river') return;
    var bxx = px + r * (isCav ? 1.25 : 1.02), byy = py - r * (isCav ? 2.75 : 2.3);
    var br = Math.max(4.4, r * 0.62);
    c.beginPath(); c.arc(bxx, byy, br, 0, Math.PI * 2);
    c.fillStyle = terr.id === 'hill' ? '#f3e3bd' : '#dceef8';
    c.fill();
    c.lineWidth = 1; c.strokeStyle = terr.id === 'hill' ? '#b0832f' : '#3f86b8'; c.stroke();
    c.beginPath();
    if (terr.id === 'hill') {
      c.moveTo(bxx, byy - br * 0.55);
      c.lineTo(bxx + br * 0.52, byy + br * 0.42);
      c.lineTo(bxx - br * 0.52, byy + br * 0.42);
      c.closePath();
      c.fillStyle = '#a3762a'; c.fill();
    } else {
      c.moveTo(bxx, byy + br * 0.55);
      c.lineTo(bxx + br * 0.52, byy - br * 0.42);
      c.lineTo(bxx - br * 0.52, byy - br * 0.42);
      c.closePath();
      c.fillStyle = '#2f6f9c'; c.fill();
    }
  }

  function drawUnits(t) {
    if (!scene) return;
    var alive = [], dead = [];
    for (var i = 0; i < scene.units.length; i++) {
      var u = scene.units[i];
      if (u.alive) alive.push(u);
      else if (u.deathT < 0.6) dead.push(u);
    }
    dead.sort(function (a, b) { return a.y - b.y; });
    alive.sort(function (a, b) { return a.y - b.y || a.id - b.id; });
    for (var d = 0; d < dead.length; d++) drawChibi(ctx, view, dead[d], t, true, scene.terrain, { badges: false });
    for (var a = 0; a < alive.length; a++) drawChibi(ctx, view, alive[a], t, false, scene.terrain, { badges: true });
  }

  /* ───────────────────────── 그리기: 화살 투사체 ───────────────────────── */
  function drawProjectiles(t) {
    if (!scene || !scene.projectiles) return;
    var sc = view.scale;
    for (var i = 0; i < scene.projectiles.length; i++) {
      var p = scene.projectiles[i];
      var x = S(p.x), y = S(p.y);
      var dx = p.x - (p.px != null ? p.px : p.sx), dy = p.y - (p.py != null ? p.py : p.sy);
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1e-6) { dx = 1; dy = 0; d = 1; }
      dx /= d; dy /= d;
      ctx.save();
      // 꼬리 궤적
      var tailLen = Math.min(1.25, 0.4 + (p.life || 0) * 1.6) * sc;
      var grd = ctx.createLinearGradient(x - dx * tailLen, y - dy * tailLen, x, y);
      grd.addColorStop(0, 'rgba(236,220,186,0)');
      grd.addColorStop(1, 'rgba(236,220,186,0.85)');
      ctx.strokeStyle = grd;
      ctx.lineWidth = Math.max(1.8, sc * 0.11);
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - dx * tailLen, y - dy * tailLen); ctx.lineTo(x, y); ctx.stroke();
      // 화살대
      ctx.strokeStyle = '#4f381e';
      ctx.lineWidth = Math.max(1.6, sc * 0.09);
      ctx.beginPath(); ctx.moveTo(x - dx * sc * 0.50, y - dy * sc * 0.50); ctx.lineTo(x, y); ctx.stroke();
      // 깃털(꼬리)
      ctx.strokeStyle = '#fff6e2';
      ctx.lineWidth = Math.max(1.2, sc * 0.07);
      var fx0 = x - dx * sc * 0.50, fy0 = y - dy * sc * 0.50;
      ctx.beginPath();
      ctx.moveTo(fx0, fy0); ctx.lineTo(fx0 - dx * sc * 0.02 - dy * sc * 0.15, fy0 - dy * sc * 0.02 + dx * sc * 0.15);
      ctx.moveTo(fx0, fy0); ctx.lineTo(fx0 - dx * sc * 0.02 + dy * sc * 0.15, fy0 - dy * sc * 0.02 - dx * sc * 0.15);
      ctx.stroke();
      // 화살촉
      ctx.fillStyle = '#f8f1dc';
      ctx.strokeStyle = '#4a3a22'; ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x + dx * sc * 0.34, y + dy * sc * 0.34);
      ctx.lineTo(x - dx * sc * 0.06 - dy * sc * 0.13, y - dy * sc * 0.06 + dx * sc * 0.13);
      ctx.lineTo(x - dx * sc * 0.06 + dy * sc * 0.13, y - dy * sc * 0.06 - dx * sc * 0.13);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  /* ───────────────────────── 그리기: 효과 ───────────────────────── */
  function drawFx(t) {
    for (var i = 0; i < fx.length; i++) {
      var f = fx[i];
      var p = Math.min(1, f.t / f.dur);
      if (f.kind === 'text') {
        var rise = easeOutCubic(p) * view.scale * 0.75;
        ctx.save();
        ctx.globalAlpha = p < 0.7 ? 1 : (1 - p) / 0.3;
        ctx.font = '800 ' + (f.size || Math.max(10, view.scale * 0.44)) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(251,247,236,0.9)';
        ctx.strokeText(f.text, S(f.x), S(f.y) - rise);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, S(f.x), S(f.y) - rise);
        ctx.restore();
      } else if (f.kind === 'slash') {
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.95;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = Math.max(1.6, view.scale * (0.09 - 0.05 * p));
        ctx.lineCap = 'round';
        var r0 = view.scale * (0.28 + 0.2 * p);
        ctx.beginPath();
        ctx.arc(S(f.x), S(f.y), r0, f.ang - 0.9 + p * 1.5, f.ang + 0.35 + p * 1.5);
        ctx.stroke();
        ctx.restore();
      } else if (f.kind === 'ring') {
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.9;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = Math.max(1.2, view.scale * 0.07 * (1 - p * 0.5));
        ctx.beginPath();
        ctx.arc(S(f.x), S(f.y), view.scale * (0.3 + 0.55 * p), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (f.kind === 'ripple') {
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.85;
        ctx.strokeStyle = f.color || 'rgba(218,240,252,0.95)';
        ctx.lineWidth = Math.max(1.2, view.scale * 0.07 * (1 - p * 0.4));
        ctx.beginPath();
        ctx.ellipse(S(f.x), S(f.y), view.scale * (0.22 + 0.55 * p), view.scale * (0.10 + 0.26 * p), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (f.kind === 'spark') {
        ctx.save();
        ctx.globalAlpha = (1 - p);
        ctx.fillStyle = f.color;
        var sx = S(f.x) + f.vx * p * view.scale, sy = S(f.y) + f.vy * p * view.scale + p * p * 4;
        ctx.beginPath(); ctx.arc(sx, sy, Math.max(1, view.scale * 0.05 * (1 - p * 0.6)), 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }
  }

  function updateFx(dt) {
    for (var i = fx.length - 1; i >= 0; i--) {
      fx[i].t += dt;
      if (fx[i].t >= fx[i].dur) fx.splice(i, 1);
    }
  }

  /* ───────────────────────── 전투 이벤트 → 연출 · 소리 ───────────────────────── */
  function findUnit(id) {
    if (!battle) return null;
    for (var i = 0; i < battle.units.length; i++) if (battle.units[i].id === id) return battle.units[i];
    return null;
  }

  function onRiver(x, y) {
    if (!battle) return false;
    return Z.terrainAtXY(battle.terrain, x, y).id === 'river';
  }

  function drainEvents() {
    if (!battle) return;
    var evs = battle.events;
    for (var i = 0; i < evs.length; i++) {
      var e = evs[i];
      if (e.type === 'shoot') {
        Snd.play('bowShoot');
        fx.push({ kind: 'ring', x: e.x, y: e.y, t: 0, dur: 0.22, color: 'rgba(255,246,214,0.75)' });
      } else if (e.type === 'hit') {
        var atk = findUnit(e.id);
        var ang = atk ? Math.atan2(e.y - atk.y, e.x - atk.x) : 0;
        if (e.kind === 'arrow') {
          fx.push({ kind: 'ring', x: e.x, y: e.y, t: 0, dur: 0.2, color: 'rgba(255,246,214,0.85)' });
          if (clock - lastHitSoundT > 0.05) { Snd.play('arrowHit'); lastHitSoundT = clock; }
        } else {
          fx.push({ kind: 'slash', x: e.x, y: e.y, ang: ang, t: 0, dur: 0.24, color: 'rgba(255,246,214,0.95)' });
          if (clock - lastHitSoundT > 0.05) { Snd.play(atk && atk.type === 'cavalry' ? 'lanceHit' : 'swordHit'); lastHitSoundT = clock; }
        }
        fx.push({ kind: 'text', x: e.x + (Math.random() - 0.5) * 0.34, y: e.y - 0.22 - Math.random() * 0.12, text: '-' + (Math.round(e.dmg * 10) / 10), t: 0, dur: 0.62, color: e.counter === 'adv' ? '#c2402a' : (e.counter === 'dis' ? '#7d7566' : (e.dmg < 1 ? '#2f6f9c' : '#3b2f1c')), size: Math.max(e.counter === 'adv' ? 10.5 : 9.5, view.scale * (e.counter === 'adv' ? 0.50 : 0.43)) });
        for (var s = 0; s < 3; s++) {
          var a2 = ang + (Math.random() - 0.5) * 1.6;
          var sp = 0.25 + Math.random() * 0.35;
          fx.push({ kind: 'spark', x: e.x, y: e.y, vx: Math.cos(a2) * sp, vy: Math.sin(a2) * sp - 0.15, t: 0, dur: 0.32, color: e.kind === 'arrow' ? '#d8c088' : '#e8c979' });
        }
        if (onRiver(e.x, e.y)) {
          fx.push({ kind: 'ripple', x: e.x, y: e.y, t: 0, dur: 0.5 });
          Snd.play('splash');
        }
      } else if (e.type === 'miss') {
        fx.push({ kind: 'ring', x: e.x, y: e.y, t: 0, dur: 0.38, color: '#5f8f6a' });
        fx.push({ kind: 'text', x: e.x, y: e.y - 0.34, text: '회피!', t: 0, dur: 0.8, color: '#3f7a50', size: Math.max(10, view.scale * 0.44) });
        Snd.play('evade');
        if (onRiver(e.x, e.y)) fx.push({ kind: 'ripple', x: e.x, y: e.y, t: 0, dur: 0.45 });
      } else if (e.type === 'arrowGone') {
        fx.push({ kind: 'spark', x: e.x, y: e.y, vx: 0.1, vy: -0.2, t: 0, dur: 0.25, color: 'rgba(180,160,120,0.8)' });
      } else if (e.type === 'death') {
        for (var d = 0; d < 5; d++) {
          var a3 = Math.random() * Math.PI * 2, sp2 = 0.2 + Math.random() * 0.4;
          fx.push({ kind: 'spark', x: e.x, y: e.y, vx: Math.cos(a3) * sp2, vy: Math.sin(a3) * sp2 - 0.2, t: 0, dur: 0.45, color: 'rgba(140,120,90,0.9)' });
        }
        Snd.play('death');
        if (onRiver(e.x, e.y)) {
          fx.push({ kind: 'ripple', x: e.x, y: e.y, t: 0, dur: 0.6 });
          Snd.play('splash');
        }
      }
    }
    evs.length = 0;
  }

  /* ───────────────────────── 전장 장면 그리기 ───────────────────────── */
  function drawFieldScene() {
    var terrain = scene ? scene.terrain : stageDef().terrain;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.w, view.h);
    drawTerrain(ctx, view, terrain, clock);
    if (currentScreen === 'prep') {
      drawWaypoints(getPlans());
      drawPathPreview();
      drawUnits(clock);
    } else if (currentScreen === 'battle') {
      drawUnits(clock);
      drawProjectiles(clock);
    }
    drawFx(clock);
  }

  /* ───────────────────────── 메뉴 미리보기 씬 ───────────────────────── */
  function buildMenuScene() {
    var terrain = Z.buildTerrain([{ x0: 1, x1: 5, y0: 6, y1: 8 }], [{ x0: 11, x1: 13, y0: 0, y1: 10 }]);
    function mk(id, team, type, x, y, facing, gi, moving) {
      return { id: id, team: team, type: type, x: x, y: y, hx: x, facing: facing, groupIndex: gi, moving: !!moving, swing: -1, flash: 0, kick: 0, hp: 10, maxHp: 10, alive: true, deathT: 0 };
    }
    menuScene = {
      terrain: terrain,
      units: [
        mk(1, 'player', 'infantry', 4.5, 5.05, 0.05, 0, false),
        mk(2, 'player', 'infantry', 4.2, 5.75, 0.0, 0, false),
        mk(3, 'player', 'archer', 3.35, 4.7, 0.0, 0, false),
        mk(4, 'player', 'archer', 3.45, 6.05, 0.0, 1, false),
        mk(5, 'enemy', 'infantry', 8.9, 5.25, Math.PI, 0, true),
        mk(6, 'enemy', 'archer', 10.1, 4.15, Math.PI, 0, false),
        mk(7, 'player', 'cavalry', 5.75, 6.15, 0.0, 0, true),
        mk(8, 'enemy', 'cavalry', 10.85, 5.95, Math.PI, 0, false)
      ],
      arrows: [],
      cycle: 0.35,     // 첫 발사까지 남은 시간
      shotPhase: 0
    };
  }
  function updateMenuScene(dt) {
    if (!menuScene) return;
    var ms = menuScene;
    var archer = ms.units[2];
    var target = ms.units[4];
    // 적 보병이 천천히 앞뒤로 오간다
    target.x = 8.9 + Math.sin(clock * 0.5) * 0.55;
    ms.cycle -= dt;
    if (ms.cycle <= 0) {
      ms.cycle = 2.3;
      archer.swing = 0;
      ms.pendingShot = true;
    }
    if (archer.swing >= 0) {
      archer.swing += dt;
      if (ms.pendingShot && archer.swing >= 0.22) {
        ms.pendingShot = false;
        var sx = 0.32 * 0 + 3.35 + 0.9, sy = 4.7 - 0.35;
        ms.arrows.push({ x: sx, y: sy, tx: target.x - 0.15, ty: target.y - 0.15, t: 0, dur: 0.55, sx: sx, sy: sy });
      }
      if (archer.swing > Z.SWING_TIME) archer.swing = -1;
    }
    for (var i = ms.arrows.length - 1; i >= 0; i--) {
      var a = ms.arrows[i];
      a.t += dt;
      var p = Math.min(1, a.t / a.dur);
      a.px = a.x; a.py = a.y;
      a.x = a.sx + (a.tx - a.sx) * p;
      a.y = a.sy + (a.ty - a.sy) * p - Math.sin(p * Math.PI) * 0.55; // 살짝 포물선
      if (p >= 1) {
        ms.arrows.splice(i, 1);
        target.flash = 0.16;
        target.kick = 1; target.kickX = 1; target.kickY = 0;
        ms.pop = { t: 0 };
      }
    }
    if (target.flash > 0) target.flash = Math.max(0, target.flash - dt);
    if (target.kick > 0) target.kick = Math.max(0, target.kick - dt / 0.16);
  }
  function drawMenuScene() {
    if (!menuScene) return;
    var c = menuCtx, V = menuView;
    c.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    c.clearRect(0, 0, V.w, V.h);
    drawTerrain(c, V, menuScene.terrain, clock);
    // 해
    c.save();
    c.fillStyle = 'rgba(255,238,200,0.85)';
    c.beginPath(); c.arc(V.w * 0.84, V.h * 0.16, Math.max(14, V.scale * 0.85), 0, Math.PI * 2); c.fill();
    c.restore();
    // 메뉴 화살
    for (var i = 0; i < menuScene.arrows.length; i++) {
      var a = menuScene.arrows[i];
      var x = a.x * V.scale, y = a.y * V.scale;
      var dx = (a.x - (a.px != null ? a.px : a.sx)), dy = (a.y - (a.py != null ? a.py : a.sy));
      var d = Math.sqrt(dx * dx + dy * dy) || 1; dx /= d; dy /= d;
      c.save();
      c.strokeStyle = 'rgba(110,84,48,0.45)'; c.lineWidth = Math.max(1.4, V.scale * 0.09); c.lineCap = 'round';
      c.beginPath(); c.moveTo(x - dx * V.scale * 0.9, y - dy * V.scale * 0.9); c.lineTo(x, y); c.stroke();
      c.strokeStyle = '#5b4226'; c.lineWidth = Math.max(1.6, V.scale * 0.09);
      c.beginPath(); c.moveTo(x - dx * V.scale * 0.36, y - dy * V.scale * 0.36); c.lineTo(x, y); c.stroke();
      c.fillStyle = '#f3ecd8';
      c.beginPath(); c.moveTo(x + dx * V.scale * 0.26, y + dy * V.scale * 0.26);
      c.lineTo(x - dx * V.scale * 0.04 - dy * V.scale * 0.11, y - dy * V.scale * 0.04 + dx * V.scale * 0.11);
      c.lineTo(x - dx * V.scale * 0.04 + dy * V.scale * 0.11, y - dy * V.scale * 0.04 - dx * V.scale * 0.11);
      c.closePath(); c.fill();
      c.restore();
    }
    var units = menuScene.units.slice().sort(function (a, b) { return a.y - b.y; });
    for (var u = 0; u < units.length; u++) {
      drawChibi(c, V, units[u], clock, false, menuScene.terrain, { hp: false, badges: true, happy: units[u].team === 'player' });
    }
    // 명중 반짝임
    if (menuScene.pop) {
      menuScene.pop.t += 0.02;
      if (menuScene.pop.t > 0.3) menuScene.pop = null;
    }
  }

  /* ───────────────────────── 화면 전환 ───────────────────────── */
  function showScreen(name, opts) {
    opts = opts || {};
    if (name === currentScreen && !opts.force) { afterShow(name); return; }
    clearTimeout(switchTimer);
    var leaving = [];
    Object.keys(screens).forEach(function (k) {
      if (k !== name && !screens[k].hidden) leaving.push(screens[k]);
    });
    leaving.forEach(function (el) { el.classList.add('leaving'); });
    currentScreen = name;
    switchTimer = setTimeout(function () {
      leaving.forEach(function (el) { el.hidden = true; el.classList.remove('leaving'); });
      var nxt = screens[name];
      var wasHidden = nxt.hidden;
      nxt.classList.remove('leaving');
      nxt.hidden = false;
      if (!wasHidden) {
        nxt.style.animation = 'none';
        void nxt.offsetWidth;
        nxt.style.animation = '';
      }
      afterShow(name);
    }, 120);
  }

  function afterShow(name) {
    if (name === 'menu') {
      refreshMenu();
      resizeMenu();
      Snd.setTrack('menu');
    } else if (name === 'stages') {
      renderStages();
      Snd.setTrack('menu');
    } else if (name === 'settings') {
      renderSettings();
    } else if (name === 'prep') {
      mountField(prepFieldSlot);
      resizeField();
      renderPrep();
      Snd.setTrack('menu');
    } else if (name === 'battle') {
      mountField(battleFieldSlot);
      resizeField();
      updateBattleHud(true);
      Snd.setTrack('battle');
    } else if (name === 'result') {
      Snd.setTrack('menu');
    }
  }
  function mountField(slot) {
    if (cv.parentNode !== slot) slot.insertBefore(cv, slot.firstChild);
  }

  /* ───────────────────────── 메뉴 렌더 ───────────────────────── */
  function refreshMenu() {
    $('btnPlay').textContent = hasProgress() ? '계속하기' : '게임 시작';
    updateSoundUI();
  }
  function updateSoundUI() {
    var st = Snd.getSettings();
    var chip = $('menuSoundChip');
    var anyOn = st.bgmOn || st.sfxOn;
    chip.textContent = anyOn ? '♪ 소리 켜짐' : '♪ 소리 꺼짐';
    chip.classList.toggle('off', !anyOn);
    $('qBgm').classList.toggle('off', !st.bgmOn);
    $('qSfx').classList.toggle('off', !st.sfxOn);
    $('qBgm').textContent = st.bgmOn ? '♪' : '♪';
    $('qSfx').textContent = st.sfxOn ? '🔊' : '🔇';
    var sb = $('setBgmOn'), ss = $('setSfxOn');
    if (sb) sb.checked = st.bgmOn;
    if (ss) ss.checked = st.sfxOn;
    var bv = $('setBgmVol'), sv = $('setSfxVol');
    if (bv) bv.value = String(Math.round(st.bgmVol * 100));
    if (sv) sv.value = String(Math.round(st.sfxVol * 100));
  }

  /* ───────────────────────── 스테이지 선택 렌더 ───────────────────────── */
  function renderStages() {
    $('stagesGold').textContent = String(save.gold);
    var html = '';
    for (var i = 1; i <= Z.MAX_STAGES; i++) {
      var st = Z.stageById(i);
      var locked = i > save.unlocked;
      var done = !!save.cleared[i - 1];
      var hasHill = st.hills && st.hills.length > 0;
      var hasRiver = st.rivers && st.rivers.length > 0;
      var badges = '';
      if (hasHill) badges += '<span class="badge hill">▲ 언덕</span>';
      if (hasRiver) badges += '<span class="badge river">▼ 강</span>';
      badges += '<span class="badge enemy">' + escapeHtml(Z.enemySummary(st)) + '</span>';
      badges += '<span class="badge gold">' + (done ? '재도전 +' + st.repeat : '첫 클리어 +' + st.reward) + '원</span>';
      if (locked) badges += '<span class="badge">스테이지 ' + (i - 1) + ' 클리어 후</span>';
      html += '<button type="button" class="stage-card' + (i === curStage ? ' cur' : '') + (done ? ' done' : '') + '" data-stage="' + i + '"' + (locked ? ' disabled' : '') + '>' +
        '<div class="sc-top"><span class="sc-num">' + i + '</span>' +
        '<span class="sc-name">' + escapeHtml(st.name) + '<small>' + escapeHtml(st.sub) + '</small></span>' +
        (done ? '<span class="sc-check">✓ 클리어</span>' : (locked ? '<span class="sc-check" style="color:#93886f">잠김</span>' : '')) +
        '</div>' +
        '<div class="sc-badges">' + badges + '</div>' +
        '<div class="sc-hint">' + escapeHtml(st.hint) + '</div>' +
        '</button>';
    }
    $('stageList').innerHTML = html;
    var strip = $('stagesArmy');
    if (strip) {
      strip.innerHTML = '<span class="badge">' + escapeHtml(armySummaryText()) + '</span>' +
        '<span class="badge gold">정원 ' + save.sharedCap + ' · ' + save.groups + '그룹</span>' +
        '<span class="badge">병사 ' + Z.unitCount(save) + '/' + Z.totalCapacity(save) + '</span>';
    }
  }

  /* ───────────────────────── v3 UI 헬퍼: 미니 치비 아이콘 · 토스트 · 뽑기 팝 ───────────────────────── */
  function drawChibiIcon(canvas, typeId, gi) {
    var w = canvas.width, h = canvas.height;
    var c = canvas.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    var isCav = typeId === 'cavalry';
    // 기병은 말+창이 좌우로 길어 조금 더 작게, 가운데에 맞춰 그린다
    var sc = isCav ? h / 1.24 : h / 0.86;
    var r = Math.max(5.9, sc * 0.29);
    var px = isCav ? w * 0.405 : w * 0.30;
    var py = isCav ? h * 0.955 : h * 0.95;
    var V = { w: w, h: h, dpr: 1, scale: sc };
    var u = {
      id: 1, team: 'player', groupIndex: gi || 0, type: typeId,
      x: px / sc, y: (py - r * 0.42) / sc, facing: 0,
      moving: false, swing: -1, flash: 0, kick: 0, hp: 10, maxHp: 10, alive: true, deathT: 0
    };
    drawChibi(c, V, u, 0, false, null, { hp: false, badges: false });
  }

  function paintRecruitIcons() {
    var inf = document.querySelector('.rb-inf');
    var arc = document.querySelector('.rb-arc');
    var cav = document.querySelector('.rb-cav');
    if (inf) drawChibiIcon(inf, 'infantry', 0);
    if (arc) drawChibiIcon(arc, 'archer', 1);
    if (cav) drawChibiIcon(cav, 'cavalry', 2);
  }

  function showToast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2000);
  }

  /* '병사 랜덤 추가' 뽑기 팝 — 보병/궁수/기병 치비 + 짧은 반짝임 */
  function showPullPop(typeId, gi) {
    if (!prepFieldSlot) return;
    if (pullPopEl && pullPopEl.parentNode) pullPopEl.parentNode.removeChild(pullPopEl);
    clearTimeout(pullPopTimer);
    clearTimeout(pullPopCleanTimer);
    var pop = document.createElement('div');
    pop.className = 'pull-pop';
    pop.id = 'pullPop';
    var glow = document.createElement('div'); glow.className = 'pp-glow'; pop.appendChild(glow);
    for (var i = 0; i < 8; i++) {
      var sp = document.createElement('i');
      sp.className = 'pp-spark';
      var ang = (Math.PI * 2 * i / 8) + Math.random() * 0.5;
      var dist = 46 + Math.random() * 26;
      sp.style.setProperty('--dx', Math.round(Math.cos(ang) * dist) + 'px');
      sp.style.setProperty('--dy', Math.round(Math.sin(ang) * dist) + 'px');
      sp.style.animationDelay = (0.04 + i * 0.02) + 's';
      sp.style.background = i % 2 ? '#f3c860' : '#fff7dc';
      pop.appendChild(sp);
    }
    var cvp = document.createElement('canvas');
    cvp.width = 156; cvp.height = 156; cvp.className = 'pp-chibi';
    pop.appendChild(cvp);
    var label = document.createElement('div');
    label.className = 'pp-label';
    label.textContent = ((Z.UNIT_TYPES[typeId] || Z.UNIT_TYPES.infantry).name) + '!';
    pop.appendChild(label);
    prepFieldSlot.appendChild(pop);
    drawChibiIcon(cvp, typeId, gi);
    pullPopEl = pop;
    pullPopTimer = setTimeout(function () {
      if (pop && pop.parentNode) pop.classList.add('leaving');
      pullPopCleanTimer = setTimeout(function () {
        if (pop && pop.parentNode) pop.parentNode.removeChild(pop);
        if (pullPopEl === pop) pullPopEl = null;
      }, 340);
    }, 1050);
  }

  function bumpGold() {
    var el = $('prepGold');
    if (!el) return;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
    setTimeout(function () { el.classList.remove('bump'); }, 330);
  }

  function handleBuyFail(btn, reason) {
    tapSound('back');
    var msg;
    if (reason === 'gold') msg = '금액이 부족해요 · 스테이지를 클리어해 보상을 받으세요';
    else if (reason === 'cap') msg = '정원이 가득 찼어요 · [정원 추가]로 자리를 늘리세요';
    else msg = '최대치예요';
    showToast(msg);
    if (btn) {
      btn.classList.add('shake');
      setTimeout(function () { btn.classList.remove('shake'); }, 460);
    }
  }

  /* ───────────────────────── 출격 준비: 그룹 카드 · 하단 3버튼 ───────────────────────── */
  function renderGroupCards() {
    var host = $('groupCards');
    if (!host) return;
    var counts = Z.groupCounts(save);
    var cap = save.sharedCap;
    var colsCls = cap >= 7 ? ' cols3' : '';
    host.classList.toggle('multi', save.groups > 1);
    var html = '';
    for (var gi = 0; gi < save.groups; gi++) {
      var col = GROUP_COLORS[gi % GROUP_COLORS.length];
      var tint = GROUP_TINT[gi % GROUP_TINT.length];
      var members = [];
      for (var i = 0; i < save.assign.length; i++) if (save.assign[i] === gi) members.push(i);
      html += '<div class="group-card' + (gi === selGroup ? ' on' : '') + '" data-group="' + gi + '" style="--gc:' + col + ';--gc-soft:' + tint + '">' +
        '<div class="gc-head"><span class="gc-dot"></span><span class="gc-name">그룹 ' + (gi + 1) + '</span>' +
        '<span class="gc-count">' + counts[gi] + '/' + cap + '</span></div>' +
        '<div class="gc-slots' + colsCls + '">';
      for (var k = 0; k < cap; k++) {
        if (k < members.length) {
          var uid = members[k];
          var ty = Z.UNIT_TYPES[save.types[uid]] || Z.UNIT_TYPES.infantry;
          html += '<div class="slot filled" data-uid="' + uid + '" data-group="' + gi + '" role="button" tabindex="0" aria-label="' + escapeHtml(ty.name) + ' · 끌어서 다른 그룹으로 옮기기"><canvas width="144" height="144"></canvas></div>';
        } else {
          html += '<div class="slot empty" aria-hidden="true"></div>';
        }
      }
      html += '</div></div>';
    }
    host.innerHTML = html;
    var cvs = host.querySelectorAll('.slot.filled canvas');
    for (var q = 0; q < cvs.length; q++) {
      var slotEl = cvs[q].closest('.slot');
      var uid2 = Number(slotEl.getAttribute('data-uid'));
      drawChibiIcon(cvs[q], save.types[uid2], save.assign[uid2]);
    }
  }

  function renderRecruitButtons() {
    var rc = Z.recruitCost(save);
    var full = Z.unitCount(save) >= Z.totalCapacity(save);
    var canRec = save.gold >= rc && !full;
    $('costRecruit').textContent = '◆ ' + rc + '원';
    var btnR = $('btnRecruit');
    btnR.classList.toggle('cant', !canRec);
    btnR.classList.toggle('maxed', full);
    btnR.setAttribute('aria-disabled', canRec ? 'false' : 'true');
    btnR.querySelector('.rb-sub').textContent = full ? '정원 가득' : '보병·궁수·기병 랜덤';

    var cc = Z.capUpgradeCost(save);
    var capMax = save.sharedCap >= Z.MAX_GROUP_CAP;
    var canCap = !capMax && save.gold >= cc;
    $('costCap').textContent = capMax ? '최대' : '◆ ' + cc + '원';
    var btnC = $('btnCap');
    btnC.classList.toggle('cant', !canCap);
    btnC.classList.toggle('maxed', capMax);
    btnC.setAttribute('aria-disabled', canCap ? 'false' : 'true');
    btnC.querySelector('.rb-sub').textContent = capMax ? '최대 ' + Z.MAX_GROUP_CAP : '모든 그룹 +1';

    var gc = Z.groupUpgradeCost(save);
    var gMax = save.groups >= Z.MAX_GROUPS;
    var canG = !gMax && save.gold >= gc;
    $('costGroup').textContent = gMax ? '최대' : '◆ ' + gc + '원';
    $('subGroup').textContent = gMax ? '그룹 ' + save.groups + '/' + Z.MAX_GROUPS : '그룹 ' + save.groups + '/' + Z.MAX_GROUPS + ' → ' + (save.groups + 1);
    var btnG = $('btnGroup');
    btnG.classList.toggle('cant', !canG);
    btnG.classList.toggle('maxed', gMax);
    btnG.setAttribute('aria-disabled', canG ? 'false' : 'true');
  }

  /* ───────────────────────── v3: 출격 준비 — 병사 드래그 앤 드롭 (Pointer Events) ───────────────────────── */
  function onSlotDown(ev) {
    if (currentScreen !== 'prep') return;
    var slot = ev.target && ev.target.closest ? ev.target.closest('.slot.filled') : null;
    if (!slot) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    if (drag) return;
    var uid = Number(slot.getAttribute('data-uid'));
    if (!isFinite(uid) || uid < 0 || uid >= save.assign.length) return;
    ev.preventDefault();
    drag = { uid: uid, fromGroup: save.assign[uid], slot: slot, startX: ev.clientX, startY: ev.clientY, active: false, pointerId: ev.pointerId, ghost: null, hover: null };
  }

  function startDrag(ev) {
    drag.active = true;
    var layer = $('dragLayer');
    var ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    var cvG = document.createElement('canvas');
    cvG.width = 156; cvG.height = 156;
    ghost.appendChild(cvG);
    layer.appendChild(ghost);
    drawChibiIcon(cvG, save.types[drag.uid], drag.fromGroup);
    drag.ghost = ghost;
    drag.slot.classList.add('dragging');
    var cards = $('groupCards').querySelectorAll('.group-card');
    var counts = Z.groupCounts(save);
    for (var i = 0; i < cards.length; i++) {
      var g = Number(cards[i].getAttribute('data-group'));
      if (g === drag.fromGroup) continue;
      if (counts[g] >= save.sharedCap) cards[i].classList.add('drop-bad');
      else cards[i].classList.add('drop-ok');
    }
    if (pathDraw) { pathDraw = null; }
  }

  function moveDrag(ev) {
    if (drag.ghost) {
      var tilt = Math.max(-9, Math.min(9, (ev.clientX - drag.startX) * 0.14));
      drag.ghost.style.transform = 'translate(' + ev.clientX + 'px,' + ev.clientY + 'px) translate(-50%, -58%) scale(1.14) rotate(' + tilt.toFixed(1) + 'deg)';
    }
    var el = document.elementFromPoint(ev.clientX, ev.clientY);
    var card = el && el.closest ? el.closest('.group-card') : null;
    if (card && card.getAttribute('data-group') === String(drag.fromGroup)) card = null;
    if (drag.hover && drag.hover !== card) { drag.hover.classList.remove('drop-hover'); drag.hover = null; }
    if (card) {
      card.classList.add('drop-hover');
      drag.hover = card;
      if (drag.ghost) drag.ghost.classList.toggle('over-bad', card.classList.contains('drop-bad'));
    } else if (drag.ghost) {
      drag.ghost.classList.remove('over-bad');
    }
  }

  function cleanupDrag() {
    if (!drag) return;
    if (drag.ghost && drag.ghost.parentNode) drag.ghost.parentNode.removeChild(drag.ghost);
    if (drag.slot) drag.slot.classList.remove('dragging');
    var cards = $('groupCards').querySelectorAll('.group-card');
    for (var i = 0; i < cards.length; i++) cards[i].classList.remove('drop-ok', 'drop-bad', 'drop-hover');
  }

  function onSlotUp(ev) {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    var d = drag;
    suppressCardClickUntil = Date.now() + 80;
    if (!d.active) {
      drag = null;
      if (selGroup !== d.fromGroup) { selGroup = d.fromGroup; tapSound('click'); }
      renderPrep();
      return;
    }
    var el = document.elementFromPoint(ev.clientX, ev.clientY);
    var card = el && el.closest ? el.closest('.group-card') : null;
    var targetGroup = card ? Number(card.getAttribute('data-group')) : -1;
    var r = null;
    if (targetGroup >= 0 && targetGroup !== d.fromGroup) r = Z.moveUnitIndex(save, d.uid, targetGroup);
    cleanupDrag();
    drag = null;
    if (r && r.ok) {
      selGroup = targetGroup;
      persist();
      tapSound('place');
      renderPrep();
      var ns = $('groupCards').querySelector('.slot.filled[data-uid="' + d.uid + '"]');
      if (ns) {
        ns.classList.add('slot-bounce');
        setTimeout(function () { if (ns.classList) ns.classList.remove('slot-bounce'); }, 520);
      }
    } else if (r && r.reason === 'cap') {
      tapSound('back');
      showToast('정원이 가득 찼어요 · [정원 추가]로 자리를 늘리세요');
      renderPrep();
      var c2 = $('groupCards').querySelector('.group-card[data-group="' + targetGroup + '"]');
      if (c2) {
        c2.classList.add('shake');
        setTimeout(function () { if (c2.classList) c2.classList.remove('shake'); }, 480);
      }
    } else {
      renderPrep();
    }
  }

  function onSlotCancel(ev) {
    if (drag && ev.pointerId === drag.pointerId) {
      cleanupDrag();
      drag = null;
      renderPrep();
    }
  }

  /* ───────────────────────── v3: 출격 준비 — 자유 곡선 경로 그리기 ───────────────────────── */
  function canvasWorld(ev) {
    var rect = cv.getBoundingClientRect();
    var x = (ev.clientX - rect.left) / rect.width * Z.WORLD.w;
    var y = (ev.clientY - rect.top) / rect.height * Z.WORLD.h;
    return {
      x: Math.max(0.45, Math.min(Z.WORLD.w - 0.45, x)),
      y: Math.max(0.45, Math.min(Z.WORLD.h - 0.45, y))
    };
  }

  /* 시작점 근처에 있는 아군 그룹 찾기 (자동 선택) */
  function groupNearPoint(wx, wy) {
    if (!scene) return -1;
    var best = -1, bestD = 0.95;
    for (var i = 0; i < scene.units.length; i++) {
      var u = scene.units[i];
      if (u.team !== 'player' || !u.alive) continue;
      var dx = u.x - wx, dy = u.y - wy;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d < bestD) { bestD = d; best = u.groupIndex; }
    }
    return best;
  }

  function onCanvasDown(ev) {
    if (currentScreen !== 'prep') return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    if (pathDraw) return;
    ev.preventDefault();
    Snd.unlock();
    var w = canvasWorld(ev);
    var g = groupNearPoint(w.x, w.y);
    var counts = Z.groupCounts(save);
    if (g >= 0 && g !== selGroup) selGroup = g;
    if (!counts[selGroup]) {
      var found = -1;
      for (var i = 0; i < save.groups; i++) if (counts[i] > 0) { found = i; break; }
      if (found < 0) { flashHint('병사가 없어요 · [병사 랜덤 추가]로 병사를 뽑으세요.'); return; }
      selGroup = found;
    }
    pathDraw = { group: selGroup, raw: [w], pointerId: ev.pointerId };
    try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    renderPrep();
    var dh = $('drawHint');
    if (dh) dh.classList.add('hide');
    tapSound('click');
  }

  function onCanvasMove(ev) {
    if (!pathDraw || ev.pointerId !== pathDraw.pointerId) return;
    var w = canvasWorld(ev);
    var last = pathDraw.raw[pathDraw.raw.length - 1];
    var dx = w.x - last.x, dy = w.y - last.y;
    if (dx * dx + dy * dy < 0.06 * 0.06) return;
    pathDraw.raw.push(w);
    if (pathDraw.raw.length > 400) pathDraw.raw.shift();
  }

  function onCanvasUp(ev) {
    if (!pathDraw || ev.pointerId !== pathDraw.pointerId) return;
    var raw = pathDraw.raw, group = pathDraw.group;
    pathDraw = null;
    try { cv.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    var total = 0;
    for (var i = 1; i < raw.length; i++) {
      var dx = raw[i].x - raw[i - 1].x, dy = raw[i].y - raw[i - 1].y;
      total += Math.sqrt(dx * dx + dy * dy);
    }
    if (raw.length < 2 || total < 0.35) {
      // 톡 누르기 — 경로는 그리지 않고 그룹 선택만
      renderPrep();
      return;
    }
    var wps = Z.resamplePath(raw);
    if (wps.length < 2) { renderPrep(); return; }
    var plans = getPlans();
    plans[group].waypoints = wps;
    persist();
    tapSound('place');
    pathBurst = { group: group, t: 0 };
    renderPrep();
  }

  function onCanvasCancel(ev) {
    if (pathDraw && ev.pointerId === pathDraw.pointerId) {
      pathDraw = null;
      renderPrep();
    }
  }

  /* ───────────────────────── 출격 준비 렌더 ───────────────────────── */
  function armySummaryText() {
    var tc = Z.groupTypeCounts(save);
    var tally = {};
    for (var g = 0; g < tc.length; g++) {
      for (var ti = 0; ti < Z.UNIT_TYPE_LIST.length; ti++) {
        var id = Z.UNIT_TYPE_LIST[ti].id;
        tally[id] = (tally[id] || 0) + (tc[g][id] || 0);
      }
    }
    var parts = [];
    for (var k = 0; k < Z.UNIT_TYPE_LIST.length; k++) {
      var ut = Z.UNIT_TYPE_LIST[k];
      if (tally[ut.id]) parts.push(ut.name + ' ' + tally[ut.id]);
    }
    return parts.join(' · ') || '없음';
  }

  function renderPrep() {
    var st = stageDef();
    var plans = getPlans();
    if (selGroup >= save.groups) selGroup = 0;

    // 미리보기 씬(현재 편성·경로 반영)
    scene = buildBattle(1);

    $('prepStageNo').textContent = String(curStage);
    $('prepStageName').textContent = st.name;
    $('stageHint').textContent = st.hint;
    $('prepEnemy').textContent = Z.enemySummary(st);
    $('prepArmy').textContent = armySummaryText();
    $('prepGold').textContent = String(save.gold);

    // 방침 (어택땅 / 무브 2종)
    var plan = plans[selGroup] || plans[0];
    var segBtns = $('orderSeg').querySelectorAll('button');
    for (var b = 0; b < segBtns.length; b++) {
      segBtns[b].classList.toggle('on', segBtns[b].getAttribute('data-order') === plan.order);
    }
    var selTag = $('selTag');
    if (selTag) {
      selTag.textContent = '그룹 ' + (selGroup + 1) + ' · ' + (plan.order === 'move' ? '무브' : '어택땅');
      selTag.style.color = GROUP_COLORS[selGroup % GROUP_COLORS.length];
    }
    $('btnClearPath').disabled = plan.waypoints.length === 0;

    // 그룹 카드(치비 병사 아이콘 + 빈 정원 슬롯) · 하단 3버튼
    renderGroupCards();
    renderRecruitButtons();
    var dh = $('drawHint');
    if (dh) dh.classList.toggle('hide', plan.waypoints.length > 0 || !!pathDraw);
  }

  function flashHint(msg) {
    var el = $('stageHint');
    el.textContent = msg;
    el.style.borderLeftColor = '#a2483a';
    clearTimeout(hintTimer);
    hintTimer = setTimeout(function () { el.style.borderLeftColor = ''; renderPrep(); }, 1800);
  }

  /* ───────────────────────── 전투 HUD ───────────────────────── */
  function updateBattleHud(force) {
    if (!battle) return;
    var gs = '';
    for (var i = 0; i < battle.groups.length; i++) {
      var g = battle.groups[i];
      if (g.team !== 'player') continue;
      var col = GROUP_COLORS[g.index % GROUP_COLORS.length];
      var alive = 0;
      for (var k = 0; k < g.units.length; k++) if (g.units[k].alive) alive++;
      if (g.units.length === 0) continue;
      var label = Z.groupLabel(g);
      gs += '<span class="gchip ' + g.order + '"><span class="gdot" style="background:' + col + '"></span>' +
        '그룹 ' + (g.index + 1) + ' · ' + alive + '명 · <span class="gstate">' + label + '</span></span>';
    }
    var sec = Math.floor(battle.time);
    var clockText = Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2);
    var key = gs + '|' + battle.alivePlayer + '|' + battle.aliveEnemy + '|' + sec;
    if (force || key !== lastHudKey) {
      lastHudKey = key;
      $('groupStatus').innerHTML = gs;
      $('cntP').textContent = String(battle.alivePlayer);
      $('cntE').textContent = String(battle.aliveEnemy);
      $('battleClock').textContent = clockText;
    }
  }

  function updateSpeedUI() {
    var btns = $('speedBox').querySelectorAll('button[data-speed]');
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('on', Number(btns[i].getAttribute('data-speed')) === speed);
    $('btnPause').textContent = paused ? '▶' : '⏸';
    $('btnPause').classList.toggle('on', paused);
  }

  /* ───────────────────────── 흐름 ───────────────────────── */
  function goStages() {
    if (curStage < 1) curStage = 1;
    showScreen('stages');
  }
  function enterPrep(stageId) {
    if (stageId != null) {
      if (stageId < 1 || stageId > Z.MAX_STAGES || stageId > save.unlocked) return;
      curStage = stageId;
      save.stage = stageId;
    }
    selGroup = 0;
    battle = null;
    resultPending = false;
    getPlans();
    scene = buildBattle(1);
    persist();
    if (currentScreen === 'prep') { renderPrep(); resizeField(); }
    else showScreen('prep');
  }
  function selectStage(id) {
    enterPrep(id);
  }

  function startBattle() {
    if (Z.unitCount(save) <= 0) return;
    if (curStage > save.unlocked) curStage = save.unlocked;
    var seed = (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0;
    battle = buildBattle(seed);
    scene = battle;
    paused = false; acc = 0; fx = []; speed = 1;
    lastHudKey = ''; resultPending = false; resultDelay = 0;
    updateSpeedUI();
    $('pausedTag').hidden = true;
    Snd.play('battleStart');
    if (currentScreen === 'battle') {
      resizeField(); updateBattleHud(true);
    } else {
      showScreen('battle');
    }
  }

  function backToPrep() {
    battle = null;
    resultPending = false;
    fx = [];
    paused = false;
    scene = buildBattle(1);
    if (currentScreen === 'prep') { renderPrep(); resizeField(); }
    else showScreen('prep');
  }

  function showResult() {
    if (!battle) return;
    var won = battle.winner === 'player';
    var rewardShown = null;
    if (won) {
      rewardShown = Z.grantReward(save, curStage);
      persist();
    }
    var surv = Z.survivors(battle);
    var totalP = 0;
    for (var i = 0; i < battle.units.length; i++) if (battle.units[i].team === 'player') totalP++;
    var box = $('resultCard');
    box.classList.toggle('win', won);
    box.classList.toggle('lose', !won);
    $('rcFlag').textContent = won ? '승리' : '패배';
    $('rcStage').textContent = '스테이지 ' + curStage + ' · ' + stageDef().name + ' — ' + battle.time.toFixed(0) + '초';
    $('rcSurvive').textContent = '생존 ' + surv.player.length + '/' + totalP + '명 · ' + (won ? '적 전멸' : '남은 적 ' + surv.enemy.length + '명');
    if (won) {
      $('rcReward').textContent = '+' + rewardShown.amount + '원 · ' + (rewardShown.first ? '첫 클리어 보상' : '재도전 보상');
    } else {
      $('rcReward').textContent = '병사는 전원 복귀합니다. 편성을 손보고 다시 도전하세요.';
    }
    var hasNext = won && curStage < Z.MAX_STAGES && save.unlocked > curStage;
    $('rcNext').hidden = !hasNext;
    $('rcRetry').textContent = won ? '다시 하기' : '바로 재도전';
    $('rcRetry').classList.toggle('primary', !hasNext);
    Snd.play(won ? 'victory' : 'defeat');
    showScreen('result');
  }

  /* ───────────────────────── 설정 ───────────────────────── */
  function renderSettings() {
    updateSoundUI();
    $('resetInfo').textContent = '스테이지 ' + save.unlocked + '까지 열림 · 병사 ' + Z.unitCount(save) + '명 · 자금 ' + save.gold + '원 · 클리어 ' +
      save.cleared.filter(Boolean).length + '/5';
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; });
  }

  /* ───────────────────────── 이벤트 연결 ───────────────────────── */
  // 첫 입력에서 오디오 열기(소리 모듈이 전역 pointerdown을 잡지만 버튼 클릭도 확실히)
  function tapSound(name) {
    Snd.unlock();
    Snd.play(name || 'click');
  }

  // 메뉴
  $('btnPlay').addEventListener('click', function () { tapSound('click'); goStages(); });
  $('btnStages').addEventListener('click', function () { tapSound('click'); goStages(); });
  $('btnSettings').addEventListener('click', function () { tapSound('click'); showScreen('settings'); });
  $('btnMenuHelp').addEventListener('click', function () { tapSound('click'); $('helpModal').hidden = false; });
  $('menuSoundChip').addEventListener('click', function () {
    Snd.unlock();
    var st = Snd.getSettings();
    if (st.bgmOn || st.sfxOn) { if (st.bgmOn) Snd.toggleBgm(); if (st.sfxOn) Snd.toggleSfx(); }
    else { if (!st.bgmOn) Snd.toggleBgm(); if (!st.sfxOn) Snd.toggleSfx(); }
    Snd.play('click');
    updateSoundUI();
  });

  // 스테이지 선택
  $('stagesBack').addEventListener('click', function () { tapSound('back'); showScreen('menu'); });
  $('stageList').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-stage]');
    if (!btn || btn.disabled) return;
    tapSound('click');
    selectStage(Number(btn.getAttribute('data-stage')));
  });

  // 출격 준비 — 자유 곡선 경로 그리기 (Pointer Events로 iPhone 터치·데스크톱 마우스 공통)
  $('prepBack').addEventListener('click', function () { tapSound('back'); pathDraw = null; showScreen('stages'); });
  cv.addEventListener('pointerdown', onCanvasDown);
  cv.addEventListener('pointermove', onCanvasMove);
  cv.addEventListener('pointerup', onCanvasUp);
  cv.addEventListener('pointercancel', onCanvasCancel);
  // 출격 준비 — 병사 드래그 앤 드롭 (Pointer Events)
  $('groupCards').addEventListener('pointerdown', onSlotDown);
  $('groupCards').addEventListener('click', function (ev) {
    if (Date.now() < suppressCardClickUntil) return;
    if (ev.target.closest('.slot.filled')) return; // 슬롯 탭은 pointerup에서 처리
    var card = ev.target.closest('.group-card');
    if (!card) return;
    var g = Number(card.getAttribute('data-group'));
    if (g === selGroup) return;
    selGroup = g;
    tapSound('click');
    renderPrep();
  });
  window.addEventListener('pointermove', function (ev) {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    if (!drag.active) {
      var ddx = ev.clientX - drag.startX, ddy = ev.clientY - drag.startY;
      if (ddx * ddx + ddy * ddy < 49) return;
      startDrag(ev);
    }
    if (drag && drag.active) moveDrag(ev);
  }, { passive: true });
  window.addEventListener('pointerup', onSlotUp);
  window.addEventListener('pointercancel', onSlotCancel);

  $('orderSeg').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-order]');
    if (!btn) return;
    var plan = getPlans()[selGroup];
    plan.order = btn.getAttribute('data-order') === 'move' ? 'move' : 'attack';
    persist();
    tapSound('click');
    renderPrep();
  });
  $('btnClearPath').addEventListener('click', function () {
    getPlans()[selGroup].waypoints = [];
    persist();
    tapSound('place');
    renderPrep();
  });

  // 하단 3버튼 — 병사 랜덤 추가 · 정원 추가(모든 그룹 +1) · 그룹 추가
  $('btnRecruit').addEventListener('click', function () {
    if (currentScreen !== 'prep') return;
    var r = Z.recruitUnit(save, selGroup, Math.random);
    if (r.ok) {
      selGroup = r.group;
      persist();
      Snd.unlock();
      Snd.play('buy');
      renderPrep();
      showPullPop(r.type, r.group);
      var ns = $('groupCards').querySelector('.slot.filled[data-uid="' + r.index + '"]');
      if (ns) {
        ns.classList.add('slot-pop');
        setTimeout(function () { if (ns.classList) ns.classList.remove('slot-pop'); }, 560);
      }
      bumpGold();
    } else {
      handleBuyFail(this, r.reason);
    }
  });
  $('btnCap').addEventListener('click', function () {
    if (currentScreen !== 'prep') return;
    var r = Z.buyCap(save);
    if (r.ok) {
      persist();
      Snd.unlock();
      Snd.play('buy');
      Snd.play('place');
      renderPrep();
      bumpGold();
    } else handleBuyFail(this, r.reason);
  });
  $('btnGroup').addEventListener('click', function () {
    if (currentScreen !== 'prep') return;
    var r = Z.buyGroup(save);
    if (r.ok) {
      selGroup = save.groups - 1;
      persist();
      Snd.unlock();
      Snd.play('buy');
      renderPrep();
      bumpGold();
    } else handleBuyFail(this, r.reason);
  });
  $('btnStart').addEventListener('click', function () { tapSound('click'); startBattle(); });

  // 전투
  $('speedBox').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-speed]');
    if (btn) { speed = Number(btn.getAttribute('data-speed')); updateSpeedUI(); tapSound('click'); return; }
    if (ev.target.closest('#btnPause')) {
      if (battle && !battle.over) {
        paused = !paused;
        $('pausedTag').hidden = !paused;
        updateSpeedUI();
        tapSound('click');
      }
    }
  });
  $('btnRestart').addEventListener('click', function () { tapSound('click'); if (battle) startBattle(); });
  $('btnGiveUp').addEventListener('click', function () { tapSound('back'); backToPrep(); });
  $('qBgm').addEventListener('click', function () { Snd.unlock(); Snd.toggleBgm(); Snd.play('click'); updateSoundUI(); });
  $('qSfx').addEventListener('click', function () { Snd.unlock(); Snd.toggleSfx(); updateSoundUI(); if (Snd.isSfxOn()) Snd.play('click'); });

  // 결과
  $('rcNext').addEventListener('click', function () {
    tapSound('click');
    if (curStage < Z.MAX_STAGES && save.unlocked > curStage) enterPrep(curStage + 1);
  });
  $('rcRetry').addEventListener('click', function () { tapSound('click'); startBattle(); });
  $('rcBack').addEventListener('click', function () { tapSound('back'); backToPrep(); });
  $('rcMenu').addEventListener('click', function () {
    tapSound('back');
    battle = null; fx = [];
    scene = null;
    showScreen('menu');
  });

  // 설정
  $('settingsBack').addEventListener('click', function () { tapSound('back'); showScreen('menu'); });
  $('setBgmOn').addEventListener('change', function () { Snd.unlock(); if (Snd.isBgmOn() !== $('setBgmOn').checked) Snd.toggleBgm(); Snd.play('click'); updateSoundUI(); });
  $('setSfxOn').addEventListener('change', function () { Snd.unlock(); if (Snd.isSfxOn() !== $('setSfxOn').checked) Snd.toggleSfx(); if (Snd.isSfxOn()) Snd.play('click'); updateSoundUI(); });
  $('setBgmVol').addEventListener('input', function () { Snd.unlock(); Snd.setBgmVol(Number($('setBgmVol').value) / 100); });
  $('setSfxVol').addEventListener('input', function () { Snd.unlock(); Snd.setSfxVol(Number($('setSfxVol').value) / 100); });
  $('setSfxVol').addEventListener('change', function () { Snd.play('click'); });
  $('btnReset').addEventListener('click', function () {
    if (!window.confirm('진행 상황(자금·병사·클리어 기록)을 모두 지우고 처음부터 시작할까요?')) return;
    try { window.localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
    save = Z.newSave();
    curStage = 1; selGroup = 0;
    pathDraw = null; drag = null; pathBurst = null;
    battle = null; scene = null; fx = []; resultPending = false;
    persist();
    tapSound('back');
    showScreen('menu');
  });

  // 도움말 모달
  $('btnHelpClose').addEventListener('click', function () { tapSound('click'); $('helpModal').hidden = true; });
  $('helpModal').addEventListener('click', function (ev) { if (ev.target === $('helpModal')) $('helpModal').hidden = true; });

  window.addEventListener('resize', function () {
    if (currentScreen === 'menu') resizeMenu();
    else if (currentScreen === 'prep' || currentScreen === 'battle') resizeField();
  });
  if (window.ResizeObserver) {
    try {
      var ro = new ResizeObserver(function () {
        if (currentScreen === 'menu' && !screens.menu.hidden) resizeMenu();
        else if ((currentScreen === 'prep' || currentScreen === 'battle')) resizeField();
      });
      ro.observe(screens.menu);
      ro.observe(prepFieldSlot);
      ro.observe(battleFieldSlot);
    } catch (e) { /* ignore */ }
  }

  Snd.onChange(function () { updateSoundUI(); });

  /* ───────────────────────── 프레임 루프 ───────────────────────── */
  function frame(ts) {
    if (!lastTs) lastTs = ts;
    var dtReal = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    clock += dtReal;

    if (currentScreen === 'battle' && battle) {
      if (!battle.over && !paused) {
        acc += dtReal * speed;
        var guard = 0;
        while (acc >= Z.DT && guard < 24) {
          Z.stepBattle(battle);
          acc -= Z.DT;
          guard++;
        }
        if (guard >= 24) acc = 0;
        drainEvents();
        // 강 위를 걷는 발소리(가볍게, 가끔)
        if (clock - lastSplashT > 0.55) {
          for (var i = 0; i < battle.units.length; i++) {
            var bu = battle.units[i];
            if (bu.alive && bu.moving && Z.terrainAtXY(battle.terrain, bu.x, bu.y).id === 'river') {
              Snd.play('splash');
              lastSplashT = clock;
              break;
            }
          }
        }
        // 달리는 기병의 말발굽 소리(은은하게, 가끔)
        if (clock - lastHoofT > 0.42) {
          for (var ci = 0; ci < battle.units.length; ci++) {
            var cu = battle.units[ci];
            if (cu.alive && cu.moving && cu.type === 'cavalry' && Z.terrainAtXY(battle.terrain, cu.x, cu.y).id !== 'river') {
              Snd.play('hoofBeat');
              lastHoofT = clock;
              break;
            }
          }
        }
      }
      if (battle.over) {
        for (var d = 0; d < battle.units.length; d++) {
          if (!battle.units[d].alive && battle.units[d].deathT < 0.7) battle.units[d].deathT += dtReal;
        }
        if (!resultPending) { resultPending = true; resultDelay = 0.95; }
        if (resultPending) {
          resultDelay -= dtReal;
          if (resultDelay <= 0) { resultPending = false; showResult(); }
        }
      }
      updateFx(dtReal);
      drawFieldScene();
      updateBattleHud();
    } else if (currentScreen === 'prep') {
      updateFx(dtReal);
      if (pathBurst) { pathBurst.t += dtReal; if (pathBurst.t > 0.45) pathBurst = null; }
      drawFieldScene();
    } else if (currentScreen === 'menu') {
      updateMenuScene(dtReal);
      drawMenuScene();
    } else if (currentScreen === 'result') {
      updateFx(dtReal);
    }
    requestAnimationFrame(frame);
  }

  /* ───────────────────────── 시작 ───────────────────────── */
  function boot() {
    makeGrain();
    buildMenuScene();
    resizeMenu();
    paintRecruitIcons();
    if (curStage > save.unlocked) curStage = save.unlocked;
    if (curStage < 1) curStage = 1;
    scenes: {
      var mn = screens.menu;
      mn.classList.remove('leaving');
      mn.hidden = false;
    }
    currentScreen = 'menu';
    refreshMenu();
    Snd.setTrack('menu');
    requestAnimationFrame(frame);

    // E2E·디버그용 최소 상태 노출
    window.__zhuge = {
      state: function () {
        return {
          screen: currentScreen, save: save, curStage: curStage, selGroup: selGroup,
          battle: battle, scene: scene, view: view,
          pathDraw: !!pathDraw, drag: !!drag, pathBurst: !!pathBurst,
          sound: Snd.getSettings(), soundTrack: Snd.getTrack(), soundUnlocked: Snd.isUnlocked(),
          fxCount: fx.length
        };
      }
    };
  }
  boot();
})();
