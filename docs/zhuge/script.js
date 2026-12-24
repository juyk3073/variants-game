/* 제갈량 · ZHUGE v2 — 화면 전환 · 치비 캐릭터 렌더러 · 강 지형 · 화살 · 소리 UI · 세이브
 * 엔진(engine.js)의 순수 시뮬레이션 위에 60fps Canvas 2D 렌더링과 상태 기반 화면을 얹는다.
 * 화면: menu → stages → barracks → prep → battle → result  (+ settings)
 */
(function () {
  'use strict';

  var Z = window.ZHUGE;
  var Snd = window.ZHUGE_SOUND;
  var SAVE_KEY = 'zhuge.save.v1'; // v1 세이브도 같은 키에서 읽어 migrateSave로 안전하게 변환
  var GROUP_COLORS = ['#3b4f86', '#2e7a6e', '#7a4f8c', '#8c6a2e'];
  var GROUP_SOFT = ['#93a4cf', '#86c0b6', '#b79ac7', '#c7ad7c'];
  var SKIN = '#ffe2c2', SKIN_LINE = '#6b4c34';

  /* ───────────────────────── DOM ───────────────────────── */
  var $ = function (id) { return document.getElementById(id); };
  var screens = {};
  ['menu', 'stages', 'barracks', 'prep', 'battle', 'result', 'settings'].forEach(function (k) {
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
  var barracksGroup = 0;
  var currentScreen = 'menu';
  var switchTimer = null;
  var battle = null;
  var scene = null;              // 준비 화면 미리보기 전투
  var speed = 1, paused = false;
  var clock = 0, lastTs = 0, acc = 0;
  var fx = [];
  var resultPending = false, resultDelay = 0;
  var lastSplashT = -10;
  var lastHitSoundT = -10;
  var view = { w: 360, h: 225, dpr: 1, scale: 22.5, terrain: null };
  var menuView = { w: 360, h: 225, dpr: 1, scale: 22.5 };
  var grain = null;
  var lastHudKey = '';
  var hintTimer = 0;
  var menuScene = null;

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
    while (arr.length < save.groupCaps.length) {
      defs = defs || Z.plansForStage(save, curStage);
      var dd = defs[arr.length] || { order: 'attack', hold: false, waypoints: [] };
      arr.push({ order: dd.order, hold: dd.hold, waypoints: dd.waypoints.map(function (w) { return { x: w.x, y: w.y }; }) });
    }
    for (var i = 0; i < arr.length; i++) {
      if (!arr[i] || typeof arr[i] !== 'object') arr[i] = { order: 'attack', hold: false, waypoints: [] };
      if (!Array.isArray(arr[i].waypoints)) arr[i].waypoints = [];
      if (arr[i].order !== 'move' && arr[i].order !== 'hold') arr[i].order = 'attack';
      if (arr[i].order === 'attack') arr[i].hold = false;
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
        hold: !!(plans[i] && plans[i].hold),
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

  /* ───────────────────────── 그리기: 경로 ───────────────────────── */
  function drawWaypoints(plans, top) {
    var counts = Z.groupCounts(save);
    if (!scene) return;
    for (var gi = 0; gi < plans.length; gi++) {
      if (!counts[gi]) continue;
      var p = plans[gi];
      var wps = p.waypoints || [];
      if (!wps.length) continue;
      var sel = gi === selGroup;
      var col = GROUP_COLORS[gi % GROUP_COLORS.length];
      var sx = 0, sy = 0, n = 0;
      for (var u = 0; u < scene.units.length; u++) {
        var un = scene.units[u];
        if (un.team === 'player' && un.groupIndex === gi && un.alive) { sx += un.x; sy += un.y; n++; }
      }
      if (!n) continue;
      sx /= n; sy /= n;

      ctx.save();
      ctx.globalAlpha = sel ? 1 : 0.32;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (!top) {
        ctx.beginPath();
        ctx.moveTo(S(sx), S(sy));
        for (var k = 0; k < wps.length; k++) ctx.lineTo(S(wps[k].x), S(wps[k].y));
        ctx.setLineDash(p.order === 'move' ? [Math.max(5, view.scale * 0.34), Math.max(4, view.scale * 0.24)] : []);
        ctx.strokeStyle = 'rgba(255,252,242,0.86)';
        ctx.lineWidth = sel ? 5 : 3.4;
        ctx.stroke();
        ctx.strokeStyle = col;
        ctx.lineWidth = sel ? 2.6 : 1.8;
        ctx.stroke();
        ctx.setLineDash([]);

        var lx = wps.length > 1 ? wps[wps.length - 2].x : sx;
        var ly = wps.length > 1 ? wps[wps.length - 2].y : sy;
        var ex = wps[wps.length - 1].x, ey = wps[wps.length - 1].y;
        var ax = lx + (ex - lx) * 0.62, ay = ly + (ey - ly) * 0.62;
        var ang = Math.atan2(ey - ly, ex - lx);
        var alen = Math.max(7, view.scale * 0.34);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(S(ax) + Math.cos(ang) * alen, S(ay) + Math.sin(ang) * alen);
        ctx.lineTo(S(ax) + Math.cos(ang + 2.5) * alen * 0.8, S(ay) + Math.sin(ang + 2.5) * alen * 0.8);
        ctx.lineTo(S(ax) + Math.cos(ang - 2.5) * alen * 0.8, S(ay) + Math.sin(ang - 2.5) * alen * 0.8);
        ctx.closePath();
        ctx.fill();
      } else {
        var rr = Math.max(7.5, view.scale * 0.34);
        for (var d = 0; d < wps.length; d++) {
          var px = S(wps[d].x), py = S(wps[d].y);
          ctx.beginPath(); ctx.arc(px, py, rr + 1.6, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255,252,242,0.9)'; ctx.fill();
          ctx.beginPath(); ctx.arc(px, py, rr, 0, Math.PI * 2);
          ctx.fillStyle = sel ? col : '#cfc7b4'; ctx.fill();
          ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,252,242,0.95)'; ctx.stroke();
          ctx.fillStyle = '#fff';
          ctx.font = '800 ' + Math.round(rr * 1.25) + 'px system-ui, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(d + 1), px, py + 0.5);
        }
        ctx.beginPath(); ctx.arc(S(sx), S(sy), Math.max(4, view.scale * 0.2), 0, Math.PI * 2);
        ctx.lineWidth = 1.5; ctx.strokeStyle = col; ctx.globalAlpha = sel ? 0.85 : 0.3; ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* ───────────────────────── 그리기: 치비 캐릭터 ───────────────────────── */
  function chibiPalette(u) {
    var gi = (u.groupIndex || 0) % GROUP_COLORS.length;
    if (u.team === 'enemy') {
      if (u.type === 'archer') return { main: '#9a5a2e', dark: '#5a3116', hi: '#d9a066', metal: '#8a5a36', metalHi: '#c7966a', pants: '#4a2e1c', trim: '#e0b06a', sash: '#7a4420' };
      return { main: '#a2483a', dark: '#68281f', hi: '#d08a7a', metal: '#8a3a2e', metalHi: '#c47a6a', pants: '#4e211a', trim: '#d9b06a', sash: '#7e3328' };
    }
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
    c.beginPath(); c.ellipse(0, 0, r * 0.82, r * 0.25, 0, 0, Math.PI * 2); c.fill();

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
    if (!isDead && flash > 0) {
      c.save();
      c.fillStyle = 'rgba(255,253,245,' + (0.72 * flash).toFixed(3) + ')';
      c.beginPath(); c.ellipse(0.02 * r, -1.34 * r, r * 0.86, r * 1.34, 0, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    c.restore();

    if (isDead || opts.hp === false) {
      if (!isDead && opts.badges && terr) drawTerrainBadge(c, px, py, r, terr);
      return;
    }

    // 체력 바
    var bw = Math.max(12, sc * 0.56), bh = Math.max(2.4, sc * 0.095);
    var bx2 = px - bw / 2, by2 = py - r * 2.55 - bh - 3;
    roundRect(c, bx2 - 0.5, by2 - 0.5, bw + 1, bh + 1, bh / 2 + 0.5);
    c.fillStyle = 'rgba(46,36,22,0.5)'; c.fill();
    var ratio = Math.max(0, Math.min(1, u.hp / u.maxHp));
    if (ratio > 0) {
      roundRect(c, bx2, by2, Math.max(1, bw * ratio), bh, bh / 2);
      c.fillStyle = u.team === 'player' ? (u.type === 'archer' ? '#4aa88a' : '#5f7fc4') : '#c7614f';
      c.fill();
    }
    if (opts.badges && terr) drawTerrainBadge(c, px, py, r, terr);
  }

  function drawTerrainBadge(c, px, py, r, terr) {
    if (terr.id !== 'hill' && terr.id !== 'river') return;
    var bxx = px + r * 1.02, byy = py - r * 2.3;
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
          if (clock - lastHitSoundT > 0.05) { Snd.play('swordHit'); lastHitSoundT = clock; }
        }
        fx.push({ kind: 'text', x: e.x + (Math.random() - 0.5) * 0.34, y: e.y - 0.22 - Math.random() * 0.12, text: '-' + (Math.round(e.dmg * 10) / 10), t: 0, dur: 0.62, color: e.dmg < 1 ? '#2f6f9c' : '#3b2f1c', size: Math.max(9.5, view.scale * 0.43) });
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
      drawWaypoints(getPlans(), false);
      drawUnits(clock);
      drawWaypoints(getPlans(), true);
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
        mk(6, 'enemy', 'archer', 10.1, 4.15, Math.PI, 0, false)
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
    } else if (name === 'barracks') {
      renderBarracks();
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
  }

  /* ───────────────────────── 병영 렌더 ───────────────────────── */
  function renderBarracks() {
    if (barracksGroup >= save.groupCaps.length) barracksGroup = 0;
    $('barracksGold').textContent = String(save.gold);
    var tc = Z.groupTypeCounts(save);
    var counts = Z.groupCounts(save);
    var sum = '';
    for (var g = 0; g < save.groupCaps.length; g++) {
      var parts = [];
      for (var ti = 0; ti < Z.UNIT_TYPE_LIST.length; ti++) {
        var t = Z.UNIT_TYPE_LIST[ti];
        if (tc[g][t.id]) parts.push(t.name + ' ' + tc[g][t.id]);
      }
      sum += '<div class="as-row"><span class="gdot" style="background:' + GROUP_COLORS[g % GROUP_COLORS.length] + '"></span>' +
        '<span>그룹 ' + (g + 1) + '</span><span class="as-types">' + (parts.length ? parts.join(' · ') : '비어 있음') + '</span>' +
        '<span class="as-cap">' + counts[g] + '/' + save.groupCaps[g] + '</span></div>';
    }
    $('armySummary').innerHTML = sum;

    var gp = '';
    for (var g2 = 0; g2 < save.groupCaps.length; g2++) {
      gp += '<button type="button" class="gpick' + (g2 === barracksGroup ? ' on' : '') + '" data-bg="' + g2 + '">' +
        '<span class="gdot" style="background:' + GROUP_COLORS[g2 % GROUP_COLORS.length] + '"></span>그룹 ' + (g2 + 1) + '</button>';
    }
    $('barracksGroupTabs').innerHTML = gp;

    var capFull = Z.unitCount(save) >= Z.totalCapacity(save);
    $('recruitNote').textContent = capFull
      ? '정원이 가득 찼어요 · [그룹 ' + (barracksGroup + 1) + ' 정원 +1] 또는 [그룹 수 +1]로 자리를 늘리세요'
      : '선택한 그룹 ' + (barracksGroup + 1) + '에 배치됩니다 · 자리가 없으면 빈 그룹으로';

    var rg = '';
    for (var k = 0; k < Z.UNIT_TYPE_LIST.length; k++) {
      var ut = Z.UNIT_TYPE_LIST[k];
      var cost = Z.currentUnitCost(save, ut.id);
      var can = Z.canBuyUnit(save, ut.id);
      rg += '<button type="button" class="recruit-card' + (can ? ' can' : '') + '" data-buy="' + ut.id + '"' + (can ? '' : ' disabled') + '>' +
        '<span class="rc-head"><span class="rc-glyph ' + ut.id + '">' + escapeHtml(ut.glyph) + '</span>' +
        '<span class="rc-name">' + escapeHtml(ut.name) + ' 고용</span><span class="rc-role">' + escapeHtml(ut.role || '') + '</span></span>' +
        '<span class="rc-desc">' + escapeHtml(ut.desc) + '</span>' +
        '<span class="rc-cost">' + cost + '원' + (capFull ? ' <small>· 정원 부족</small>' : ' <small>· 다음 ' + Z.unitCost(ut.id, (save.bought[ut.id] || 0) + 1) + '원</small>') + '</span>' +
        '</button>';
    }
    $('recruitGrid').innerHTML = rg;

    var cc = Z.capUpgradeCost(save);
    var gc = Z.groupUpgradeCost(save);
    var maxGroups = save.groupCaps.length >= Z.MAX_GROUPS;
    var canC = save.gold >= cc;
    var canG = save.gold >= gc && !maxGroups;
    var ug = '';
    ug += '<button type="button" class="up-btn' + (canC ? ' can' : '') + '" data-up="cap"' + (canC ? '' : ' disabled') + '>' +
      '<b>그룹 ' + (barracksGroup + 1) + ' 정원 +1</b><span>' + cc + '원 · 현재 ' + counts[barracksGroup] + '/' + save.groupCaps[barracksGroup] + '</span></button>';
    ug += '<button type="button" class="up-btn' + (canG ? ' can' : '') + '" data-up="group"' + (canG ? '' : ' disabled') + '>' +
      '<b>그룹 수 +1</b><span>' + (maxGroups ? '최대 ' + Z.MAX_GROUPS + '그룹' : gc + '원 · 현재 ' + save.groupCaps.length + '그룹') + '</span></button>';
    $('upgradeGrid').innerHTML = ug;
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
    var counts = Z.groupCounts(save);
    var tc = Z.groupTypeCounts(save);
    if (selGroup >= save.groupCaps.length) selGroup = 0;

    // 미리보기 씬(현재 편성·경로 반영)
    scene = buildBattle(1);

    $('prepStageNo').textContent = String(curStage);
    $('prepStageName').textContent = st.name;
    $('stageHint').textContent = st.hint;
    $('prepEnemy').textContent = Z.enemySummary(st);
    $('prepArmy').textContent = armySummaryText();

    // 그룹 탭
    var gt = '';
    for (var gi = 0; gi < save.groupCaps.length; gi++) {
      var col = GROUP_COLORS[gi % GROUP_COLORS.length];
      var tiny = '';
      for (var ti = 0; ti < Z.UNIT_TYPE_LIST.length; ti++) {
        var id = Z.UNIT_TYPE_LIST[ti].id;
        if (tc[gi][id]) tiny += Z.UNIT_TYPE_LIST[ti].glyph + tc[gi][id] + ' ';
      }
      gt += '<button type="button" class="gtab' + (gi === selGroup ? ' on' : '') + '" data-group="' + gi + '" style="color:' + col + '">' +
        '<span class="gdot" style="background:' + col + '"></span>' +
        '<span style="color:#332c22">그룹 ' + (gi + 1) + '</span>' +
        '<span class="gcap">' + counts[gi] + '/' + save.groupCaps[gi] + (tiny ? ' · ' + tiny.trim() : '') + '</span></button>';
    }
    $('groupTabs').innerHTML = gt;

    // 방침
    var plan = plans[selGroup] || plans[0];
    var segBtns = $('orderSeg').querySelectorAll('button');
    for (var b = 0; b < segBtns.length; b++) {
      segBtns[b].classList.toggle('on', segBtns[b].getAttribute('data-order') === plan.order);
    }
    $('holdChk').checked = plan.order === 'move' && !!plan.hold;
    $('holdChk').disabled = plan.order !== 'move';
    $('holdLabel').classList.toggle('off', plan.order !== 'move');

    var nwp = plan.waypoints.length;
    $('btnUndo').disabled = nwp === 0;
    $('btnClear').disabled = nwp === 0;

    // 편성(병과별 그룹 이동)
    var ah = '<span class="row-lbl">편성 · 그룹 ' + (selGroup + 1) + '</span>';
    for (var t2 = 0; t2 < Z.UNIT_TYPE_LIST.length; t2++) {
      var ut = Z.UNIT_TYPE_LIST[t2];
      var n = tc[selGroup][ut.id] || 0;
      // 다른 그룹에서 이 병과를 받아올 수 있는지 / 보낼 수 있는지
      var canPull = false, canSend = false;
      for (var og = 0; og < save.groupCaps.length; og++) {
        if (og === selGroup) continue;
        if (tc[og][ut.id] > 0 && counts[selGroup] < save.groupCaps[selGroup]) canPull = true;
        if (n > 0 && counts[og] < save.groupCaps[og]) canSend = true;
      }
      ah += '<span class="atype"><span class="aglyph ' + ut.id + '">' + escapeHtml(ut.glyph) + '</span>' + escapeHtml(ut.name) +
        '<button type="button" data-mvtype="out" data-type="' + ut.id + '"' + (canSend ? '' : ' disabled') + ' aria-label="' + escapeHtml(ut.name) + ' 다른 그룹으로">−</button>' +
        '<span class="n">' + n + '</span>' +
        '<button type="button" data-mvtype="in" data-type="' + ut.id + '"' + (canPull ? '' : ' disabled') + ' aria-label="' + escapeHtml(ut.name) + ' 이 그룹으로">+</button></span>';
      if (t2 < Z.UNIT_TYPE_LIST.length - 1) ah += '<span class="sep"></span>';
    }
    if (save.groupCaps.length === 1) ah += '<span class="tap-hint">그룹이 하나예요 · 병영에서 [그룹 수 +1]</span>';
    $('armyRow').innerHTML = ah;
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
  function enterBarracks() { showScreen('barracks'); }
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
  $('stagesBarracks').addEventListener('click', function () { tapSound('click'); enterBarracks(); });
  $('stagesBarracks2').addEventListener('click', function () { tapSound('click'); enterBarracks(); });
  $('stageList').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-stage]');
    if (!btn || btn.disabled) return;
    tapSound('click');
    selectStage(Number(btn.getAttribute('data-stage')));
  });

  // 병영
  $('barracksBack').addEventListener('click', function () { tapSound('back'); showScreen('stages'); });
  $('barracksGroupTabs').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-bg]');
    if (!btn) return;
    barracksGroup = Number(btn.getAttribute('data-bg'));
    tapSound('click');
    renderBarracks();
  });
  $('recruitGrid').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-buy]');
    if (!btn || btn.disabled) return;
    var typeId = btn.getAttribute('data-buy');
    var r = Z.buyUnit(save, typeId, barracksGroup);
    if (r.ok) {
      if (r.group !== barracksGroup) barracksGroup = r.group;
      persist();
      tapSound('buy');
      renderBarracks();
    } else { tapSound('back'); }
  });
  $('upgradeGrid').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-up]');
    if (!btn || btn.disabled) return;
    var up = btn.getAttribute('data-up');
    var r = up === 'cap' ? Z.buyCap(save, barracksGroup) : Z.buyGroup(save);
    if (r.ok) {
      persist();
      tapSound('buy');
      renderBarracks();
    } else { tapSound('back'); }
  });

  // 준비
  $('prepBack').addEventListener('click', function () { tapSound('back'); showScreen('stages'); });
  $('prepBarracks').addEventListener('click', function () { tapSound('click'); enterBarracks(); });
  cv.addEventListener('pointerdown', function (ev) {
    if (currentScreen !== 'prep') return;
    var rect = cv.getBoundingClientRect();
    var wx = (ev.clientX - rect.left) / rect.width * Z.WORLD.w;
    var wy = (ev.clientY - rect.top) / rect.height * Z.WORLD.h;
    wx = Math.max(0.45, Math.min(Z.WORLD.w - 0.45, wx));
    wy = Math.max(0.45, Math.min(Z.WORLD.h - 0.45, wy));
    addWaypoint(wx, wy);
  });
  $('groupTabs').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-group]');
    if (!btn) return;
    selGroup = Number(btn.getAttribute('data-group'));
    tapSound('click');
    renderPrep();
  });
  $('orderSeg').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-order]');
    if (!btn) return;
    var plan = getPlans()[selGroup];
    plan.order = btn.getAttribute('data-order');
    if (plan.order === 'attack') plan.hold = false;
    persist();
    tapSound('click');
    renderPrep();
  });
  $('holdChk').addEventListener('change', function () {
    var plan = getPlans()[selGroup];
    plan.hold = $('holdChk').checked;
    if ($('holdChk').checked) plan.order = 'move';
    persist();
    tapSound('click');
    renderPrep();
  });
  $('btnUndo').addEventListener('click', function () {
    var plan = getPlans()[selGroup];
    plan.waypoints.pop();
    persist();
    tapSound('place');
    renderPrep();
  });
  $('btnClear').addEventListener('click', function () {
    getPlans()[selGroup].waypoints = [];
    persist();
    tapSound('place');
    renderPrep();
  });
  $('armyRow').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-mvtype]');
    if (!btn || btn.disabled) return;
    var g = selGroup;
    var dir = btn.getAttribute('data-mvtype');
    var typeId = btn.getAttribute('data-type');
    var n = save.groupCaps.length;
    var done = false;
    if (dir === 'out') {
      for (var d = 1; d < n && !done; d++) {
        var to = (g + d) % n;
        done = Z.moveUnit(save, g, to, typeId).ok;
      }
    } else {
      for (var d2 = 1; d2 < n && !done; d2++) {
        var from = (g - d2 + n * 4) % n;
        done = Z.moveUnit(save, from, g, typeId).ok;
      }
    }
    if (done) { persist(); tapSound('place'); renderPrep(); }
    else flashHint('옮길 수 있는 다른 그룹에 자리가 없어요. 병영에서 정원을 늘리세요.');
  });
  $('btnStart').addEventListener('click', function () { tapSound('click'); startBattle(); });

  function addWaypoint(wx, wy) {
    var plans = getPlans();
    var plan = plans[selGroup];
    var counts = Z.groupCounts(save);
    if (!counts[selGroup]) {
      flashHint('이 그룹에 병사가 없어요. 편성에서 병사를 옮기거나 다른 그룹을 고르세요.');
      return;
    }
    if (plan.waypoints.length >= 8) return;
    plan.waypoints.push({ x: Math.round(wx * 100) / 100, y: Math.round(wy * 100) / 100 });
    persist();
    tapSound('place');
    renderPrep();
  }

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
    curStage = 1; selGroup = 0; barracksGroup = 0;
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
          screen: currentScreen, save: save, curStage: curStage,
          battle: battle, scene: scene, view: view,
          sound: Snd.getSettings(), soundTrack: Snd.getTrack(), soundUnlocked: Snd.isUnlocked(),
          fxCount: fx.length
        };
      }
    };
  }
  boot();
})();
