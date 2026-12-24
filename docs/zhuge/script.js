/* 제갈량 · ZHUGE v1 — 캔버스 렌더러 · 부드러운 전투 모션 · UI · 세이브
 * 엔진(engine.js)의 순수 시뮬레이션 위에 60fps Canvas 2D 렌더링과 조작을 얹는다.
 */
(function () {
  'use strict';

  var Z = window.ZHUGE;
  var SAVE_KEY = 'zhuge.save.v1';
  var GROUP_COLORS = ['#3b4f86', '#2e7a6e', '#7a4f8c', '#8c6a2e'];
  var GROUP_SOFT = ['#93a4cf', '#86c0b6', '#b79ac7', '#c7ad7c'];
  var C = {
    hillSlope: '#bdb389', hillTop: '#ded7b6', hillHi: '#f8f4e4', hillLo: '#8e8563',
    player: '#3b4f86', playerDark: '#24325a', playerHi: '#7d92c6',
    enemy: '#a2483a', enemyDark: '#68281f', enemyHi: '#d08a7a',
    hpBg: 'rgba(46,36,22,0.55)', gold: '#b0832f'
  };

  /* ───────────────────────── DOM ───────────────────────── */
  var $ = function (id) { return document.getElementById(id); };
  var cv = $('field'), ctx = cv.getContext('2d');
  var elGold = $('goldVal'), elCntP = $('cntP'), elCntE = $('cntE');
  var elStageTabs = $('stageTabs'), elHint = $('stageHint');
  var elGroupTabs = $('groupTabs'), elOrderSeg = $('orderSeg'), elHoldChk = $('holdChk'), elHoldLabel = $('holdLabel');
  var elUndo = $('btnUndo'), elClear = $('btnClear');
  var elArmy = $('armyRow'), elShop = $('shopRow'), elStart = $('btnStart');
  var elPrep = $('prepPanel'), elBattlePanel = $('battlePanel'), elGroupStatus = $('groupStatus');
  var elSpeed = $('speedBox'), elPause = $('btnPause'), elPausedTag = $('pausedTag');
  var elResult = $('resultCard'), elRcFlag = $('rcFlag'), elRcStage = $('rcStage'), elRcReward = $('rcReward');
  var elRcNext = $('rcNext'), elRcRetry = $('rcRetry'), elRcBack = $('rcBack');
  var elRestart = $('btnRestart'), elHelp = $('helpModal'), elHelpClose = $('btnHelpClose'), elHelpBtn = $('btnHelp'), elReset = $('btnReset');
  var elFieldWrap = $('fieldWrap');

  /* ───────────────────────── 상태 ───────────────────────── */
  var save = loadSave();
  var curStage = save.stage || 1;
  var selGroup = 0;
  var phase = 'prep';           // 'prep' | 'battle' | 'result'
  var battle = null;            // 진행 중/결과 전투
  var scene = null;             // 화면에 그릴 전투(준비 단계에선 미리보기)
  var speed = 1, paused = false;
  var clock = 0, lastTs = 0, acc = 0;
  var fx = [];
  var rewardShown = null;
  var resized = false;
  var view = { w: 360, h: 225, dpr: 1, scale: 22.5 };
  var grain = null;
  var lastHudKey = '';

  /* ───────────────────────── 세이브 ───────────────────────── */
  function loadSave() {
    var base = Z.newSave();
    try {
      var raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) return base;
      var s = JSON.parse(raw);
      if (!s || typeof s !== 'object' || s.v !== 1) return base;
      for (var k in base) {
        if (Object.prototype.hasOwnProperty.call(base, k) && s[k] === undefined) s[k] = base[k];
      }
      if (!Array.isArray(s.groupCaps) || !s.groupCaps.length) s.groupCaps = base.groupCaps;
      if (!Array.isArray(s.assign)) s.assign = base.assign;
      if (!s.plans || typeof s.plans !== 'object') s.plans = {};
      if (!Array.isArray(s.cleared)) s.cleared = base.cleared;
      return s;
    } catch (e) { return base; }
  }
  function persist() {
    try { window.localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* 저장 불가 환경 무시 */ }
  }

  function stageDef() { return Z.stageById(curStage); }

  function getPlans() {
    var key = String(curStage);
    if (!save.plans[key]) save.plans[key] = Z.plansForStage(save, curStage);
    var arr = save.plans[key];
    // 그룹이 늘었으면 계획을 채워 넣는다
    while (arr.length < save.groupCaps.length) arr.push({ order: 'attack', hold: false, waypoints: [] });
    for (var i = 0; i < arr.length; i++) {
      if (!arr[i] || typeof arr[i] !== 'object') arr[i] = { order: 'attack', hold: false, waypoints: [] };
      if (!Array.isArray(arr[i].waypoints)) arr[i].waypoints = [];
      if (arr[i].order !== 'move') arr[i].order = 'attack';
    }
    return arr;
  }

  function buildBattle(seed) {
    var counts = Z.groupCounts(save);
    var plans = getPlans();
    var usePlans = [];
    for (var i = 0; i < counts.length; i++) {
      usePlans.push({ order: plans[i].order, hold: !!plans[i].hold, waypoints: plans[i].waypoints.map(function (w) { return { x: w.x, y: w.y }; }) });
    }
    return Z.createBattle({ stageId: curStage, counts: counts, plans: usePlans, seed: seed });
  }

  /* ───────────────────────── 캔버스 크기 ───────────────────────── */
  function resize() {
    var rect = elFieldWrap.getBoundingClientRect();
    var cssW = Math.max(200, Math.round(rect.width));
    var cssH = Math.round(cssW * (Z.WORLD.h / Z.WORLD.w));
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.style.height = cssH + 'px';
    cv.width = Math.round(cssW * dpr);
    cv.height = Math.round(cssH * dpr);
    view.w = cssW; view.h = cssH; view.dpr = dpr; view.scale = cssW / Z.WORLD.w;
    resized = true;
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

  function drawTerrain(terrain) {
    var w = view.w, h = view.h, sc = view.scale;
    var g = ctx.createLinearGradient(0, 0, w * 0.4, h);
    g.addColorStop(0, '#f0e9d9');
    g.addColorStop(0.55, '#eae2cf');
    g.addColorStop(1, '#e1d7c1');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    if (grain) { ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = grain; ctx.fillRect(0, 0, w, h); ctx.restore(); }

    // 얇은 모눈
    ctx.strokeStyle = 'rgba(96,82,58,0.075)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var c = 1; c < Z.WORLD.w; c++) { ctx.moveTo(c * sc + 0.5, 0); ctx.lineTo(c * sc + 0.5, h); }
    for (var r = 1; r < Z.WORLD.h; r++) { ctx.moveTo(0, r * sc + 0.5); ctx.lineTo(w, r * sc + 0.5); }
    ctx.stroke();

    drawHills(terrain);

    // 테두리
    ctx.strokeStyle = 'rgba(96,80,52,0.28)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0.75, 0.75, w - 1.5, h - 1.5);
  }

  function isHill(terrain, c, r) {
    if (c < 0 || r < 0 || c >= Z.WORLD.w || r >= Z.WORLD.h) return false;
    return terrain[r].charAt(c) === '^';
  }

  function drawHills(terrain) {
    var sc = view.scale;
    var tiles = [];
    for (var r = 0; r < Z.WORLD.h; r++) for (var c = 0; c < Z.WORLD.w; c++) if (isHill(terrain, c, r)) tiles.push([c, r]);
    if (!tiles.length) return;

    // 1) 그림자 + 경사면(바깥 테두리) — 한 덩어리로 그려 이음매가 없게
    ctx.save();
    ctx.shadowColor = 'rgba(70, 54, 28, 0.34)';
    ctx.shadowBlur = Math.max(5, sc * 0.26);
    ctx.shadowOffsetY = Math.max(2.5, sc * 0.13);
    ctx.fillStyle = C.hillSlope;
    for (var i = 0; i < tiles.length; i++) ctx.fillRect(tiles[i][0] * sc - 0.6, tiles[i][1] * sc - 0.6, sc + 1.2, sc + 1.2);
    ctx.restore();

    // 2) 윗면(내부 평탄면)
    var inset = sc * 0.11;
    ctx.fillStyle = C.hillTop;
    for (var j = 0; j < tiles.length; j++) {
      var cx = tiles[j][0], cr = tiles[j][1];
      ctx.fillRect(cx * sc + inset, cr * sc + inset, sc - inset * 2, sc - inset * 2);
    }
    // 3) 가장자리 하이라이트 / 그늘
    for (var k = 0; k < tiles.length; k++) {
      var x = tiles[k][0], y = tiles[k][1];
      var px = x * sc, py = y * sc;
      if (!isHill(terrain, x, y - 1)) {           // 위쪽 능선 하이라이트
        ctx.fillStyle = 'rgba(255,253,244,0.85)';
        ctx.fillRect(px + inset * 0.6, py + inset, sc - inset * 1.2, Math.max(1.2, sc * 0.055));
      }
      if (!isHill(terrain, x, y + 1)) {           // 아래쪽 경사 그늘
        var grd = ctx.createLinearGradient(0, py + sc - sc * 0.34, 0, py + sc);
        grd.addColorStop(0, 'rgba(120,108,78,0)');
        grd.addColorStop(1, 'rgba(106,94,64,0.42)');
        ctx.fillStyle = grd;
        ctx.fillRect(px + inset * 0.4, py + sc - sc * 0.34, sc - inset * 0.8, sc * 0.34);
        ctx.fillStyle = 'rgba(96,84,56,0.5)';
        ctx.fillRect(px, py + sc - Math.max(1.2, sc * 0.06), sc, Math.max(1.2, sc * 0.06));
      }
      if (!isHill(terrain, x - 1, y)) {
        ctx.fillStyle = 'rgba(255,253,244,0.5)';
        ctx.fillRect(px + inset, py + inset * 0.6, Math.max(1, sc * 0.045), sc - inset * 1.2);
      }
      if (!isHill(terrain, x + 1, y)) {
        ctx.fillStyle = 'rgba(110,98,68,0.3)';
        ctx.fillRect(px + sc - Math.max(1, sc * 0.05) - inset * 0.6, py + inset * 0.6, Math.max(1, sc * 0.05), sc - inset * 1.2);
      }
    }
    // 4) 능선 안쪽 경사 빗금(얇게)
    ctx.save();
    ctx.strokeStyle = 'rgba(120,106,72,0.22)';
    ctx.lineWidth = 1;
    for (var t2 = 0; t2 < tiles.length; t2++) {
      var tx = tiles[t2][0], ty = tiles[t2][1];
      if (!isHill(terrain, tx, ty + 1)) {
        ctx.beginPath();
        var bx = tx * sc, by = ty * sc + sc * 0.72;
        ctx.moveTo(bx + sc * 0.14, by + sc * 0.18); ctx.lineTo(bx + sc * 0.36, by - sc * 0.06);
        ctx.moveTo(bx + sc * 0.58, by + sc * 0.18); ctx.lineTo(bx + sc * 0.8, by - sc * 0.06);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 5) 고지 표시 캡션(가장 왼쪽 타일 위) — 작게
    var minC = 99, minR = 99;
    for (var q = 0; q < tiles.length; q++) { if (tiles[q][0] < minC) { minC = tiles[q][0]; minR = tiles[q][1]; } }
    // 같은 x 의 가장 윗 타일
    var topR = 99;
    for (var q2 = 0; q2 < tiles.length; q2++) if (tiles[q2][0] === minC && tiles[q2][1] < topR) topR = tiles[q2][1];
    ctx.save();
    ctx.font = '700 ' + Math.max(9, Math.round(sc * 0.4)) + 'px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(92,78,44,0.72)';
    ctx.textBaseline = 'middle';
    ctx.fillText('▲ 능선 +10%', minC * sc + sc * 0.2, topR * sc + sc * 0.5);
    ctx.restore();
  }

  /* ───────────────────────── 그리기: 경로 ───────────────────────── */
  function drawWaypoints(plans, top) {
    var counts = Z.groupCounts(save);
    for (var gi = 0; gi < plans.length; gi++) {
      if (!counts[gi]) continue;
      var p = plans[gi];
      var wps = p.waypoints || [];
      if (!wps.length) continue;
      var sel = gi === selGroup;
      var col = GROUP_COLORS[gi % GROUP_COLORS.length];
      // 시작점: 이 그룹 병사들의 무게중심
      var sx = 0, sy = 0, n = 0;
      if (scene) {
        for (var u = 0; u < scene.units.length; u++) {
          var un = scene.units[u];
          if (un.team === 'player' && un.groupIndex === gi && un.alive) { sx += un.x; sy += un.y; n++; }
        }
      }
      if (!n) continue;
      sx /= n; sy /= n;

      ctx.save();
      ctx.globalAlpha = sel ? 1 : 0.32;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (!top) {
        // 선 (밝은 테두리 → 색)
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

        // 화살표(마지막 구간 65% 지점)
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
        // 번호 점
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
        // 시작 표식(그룹 색 고리)
        ctx.beginPath(); ctx.arc(S(sx), S(sy), Math.max(4, view.scale * 0.2), 0, Math.PI * 2);
        ctx.lineWidth = 1.5; ctx.strokeStyle = col; ctx.globalAlpha = sel ? 0.85 : 0.3; ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* ───────────────────────── 그리기: 병사 ───────────────────────── */
  function easeOutCubic(x) { return 1 - Math.pow(1 - x, 3); }

  function swingOffset(u) {
    if (u.swing < 0) return { dx: 0, dy: 0, ext: 0 };
    var p = u.swing / Z.SWING_TIME;
    var ang = Math.atan2(u.swingTy - u.y, u.swingTx - u.x);
    var amt;
    if (p < 0.22) amt = -0.075 * (p / 0.22);
    else if (p < 0.5) amt = -0.075 + 0.27 * easeOutCubic((p - 0.22) / 0.28);
    else amt = 0.195 * (1 - easeOutCubic(Math.min(1, (p - 0.5) / 0.5)));
    return { dx: Math.cos(ang) * amt, dy: Math.sin(ang) * amt, ext: Math.max(0, amt) * 2.4 };
  }

  function unitColors(u) {
    if (u.team === 'enemy') return { main: C.enemy, dark: C.enemyDark, hi: C.enemyHi };
    var idx = (u.groupIndex || 0) % GROUP_COLORS.length;
    return { main: GROUP_COLORS[idx], dark: 'rgba(20,26,44,0.85)', hi: GROUP_SOFT[idx] };
  }

  function drawUnit(u, t, isDead) {
    var sc = view.scale;
    var col = unitColors(u);
    var r = Math.max(6.0, sc * 0.292);

    var px = S(u.x), py = S(u.y);
    var fade = 1, rot = 0, scale = 1;

    if (isDead) {
      var dp = Math.min(1, u.deathT / 0.55);
      fade = 1 - dp;
      if (fade <= 0) return;
      py += dp * r * 0.5;
      scale = 1 - dp * 0.35;
      rot = dp * 1.1 * (u.id % 2 ? 1 : -1);
    } else {
      // 걷기 보빙 + 살짝 찌그러짐
      if (u.moving) {
        var bob = Math.sin(t * 11 + u.id * 1.9) * r * 0.16;
        var fx0 = Math.cos(u.facing), fy0 = Math.sin(u.facing);
        px += -fy0 * bob; py += fx0 * bob;
        scale = 1 + Math.sin(t * 22 + u.id) * 0.035;
      }
      // 공격 돌진 + 피격 밀림
      var sw = swingOffset(u);
      px += S(sw.dx); py += S(sw.dy);
      if (u.kick > 0) {
        var kb = easeOutCubic(u.kick) * 0.07 * sc;
        px += u.kickX * kb; py += u.kickY * kb;
      }
    }

    ctx.save();
    ctx.globalAlpha = isDead ? Math.max(0, fade) : 1;
    ctx.translate(px, py);
    if (rot) ctx.rotate(rot);
    ctx.scale(scale, isDead ? scale : 1 / scale);

    // 발밑 그림자
    ctx.save();
    ctx.translate(r * 0.18, r * 0.62);
    ctx.scale(1, 0.46);
    ctx.beginPath(); ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(56,42,22,0.17)';
    ctx.fill();
    ctx.restore();

    var fx = Math.cos(u.facing), fy = Math.sin(u.facing);

    if (!isDead) {
      // 창(돌진 시 앞으로 뻗는다)
      var ext = (r * 1.95 + swingOffset(u).ext * sc * 0.55);
      ctx.strokeStyle = col.dark;
      ctx.lineWidth = Math.max(1.4, r * 0.3);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fx * r * 0.25, fy * r * 0.25);
      ctx.lineTo(fx * ext, fy * ext);
      ctx.stroke();
      // 창끝
      ctx.fillStyle = '#f6f1e2';
      ctx.strokeStyle = col.dark; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(fx * (ext + r * 0.55), fy * (ext + r * 0.55));
      ctx.lineTo(fx * ext - fy * r * 0.3, fy * ext + fx * r * 0.3);
      ctx.lineTo(fx * ext + fy * r * 0.3, fy * ext - fx * r * 0.3);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }

    // 몸통
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = col.main; ctx.fill();
    ctx.lineWidth = Math.max(1.3, r * 0.22); ctx.strokeStyle = col.dark; ctx.stroke();

    // 투구 하이라이트
    ctx.beginPath(); ctx.arc(-r * 0.2, -r * 0.24, r * 0.52, 0, Math.PI * 2);
    ctx.fillStyle = col.hi; ctx.globalAlpha = (isDead ? Math.max(0, fade) : 1) * 0.85; ctx.fill();
    ctx.globalAlpha = isDead ? Math.max(0, fade) : 1;

    // 정면 표시(작은 호)
    if (!isDead) {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, u.facing - 0.55, u.facing + 0.55);
      ctx.strokeStyle = 'rgba(255,252,240,0.8)'; ctx.lineWidth = Math.max(1.1, r * 0.22); ctx.stroke();
    }

    // 피격 백색 섬광
    if (!isDead && u.flash > 0) {
      ctx.beginPath(); ctx.arc(0, 0, r + 0.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,252,240,' + (0.8 * u.flash / 0.16) + ')';
      ctx.fill();
    }
    ctx.restore();

    if (isDead) return;

    // 체력 바
    var bw = Math.max(11, sc * 0.5), bh = Math.max(2.4, sc * 0.095);
    var bx = px - bw / 2, by = py - r - bh - 4;
    ctx.fillStyle = C.hpBg;
    roundRect(ctx, bx - 0.5, by - 0.5, bw + 1, bh + 1, bh / 2 + 0.5); ctx.fill();
    var ratio = Math.max(0, Math.min(1, u.hp / u.maxHp));
    if (ratio > 0) {
      ctx.fillStyle = u.team === 'player' ? '#5f7fc4' : '#c7614f';
      roundRect(ctx, bx, by, Math.max(0.8, bw * ratio), bh, bh / 2); ctx.fill();
    }

    // 언덕 위 보너스 배지(▲)
    if (Z.terrainAtXY(scene.terrain, u.x, u.y).id === 'hill') {
      var bxx = px + r * 0.95, byy = py - r * 0.95;
      var br = Math.max(4.2, r * 0.62);
      ctx.beginPath(); ctx.arc(bxx, byy, br, 0, Math.PI * 2);
      ctx.fillStyle = '#f3e3bd'; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = '#b0832f'; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(bxx, byy - br * 0.55);
      ctx.lineTo(bxx + br * 0.52, byy + br * 0.42);
      ctx.lineTo(bxx - br * 0.52, byy + br * 0.42);
      ctx.closePath();
      ctx.fillStyle = '#a3762a'; ctx.fill();
    }
  }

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

  function drawUnits(t) {
    if (!scene) return;
    var alive = [], dead = [];
    for (var i = 0; i < scene.units.length; i++) {
      var u = scene.units[i];
      if (u.alive) alive.push(u);
      else if (u.deathT < 0.55) dead.push(u);
    }
    // 죽는 중인 병사는 뒤에, 살아 있는 병사는 y 순으로
    dead.sort(function (a, b) { return a.y - b.y; });
    alive.sort(function (a, b) { return a.y - b.y || a.id - b.id; });
    for (var d = 0; d < dead.length; d++) drawUnit(dead[d], t, true);
    for (var a = 0; a < alive.length; a++) drawUnit(alive[a], t, false);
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
        ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(251,247,236,0.88)';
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

  function findUnit(id) {
    if (!battle) return null;
    for (var i = 0; i < battle.units.length; i++) if (battle.units[i].id === id) return battle.units[i];
    return null;
  }

  function drainEvents() {
    if (!battle) return;
    var evs = battle.events;
    for (var i = 0; i < evs.length; i++) {
      var e = evs[i];
      if (e.type === 'hit') {
        var atk = findUnit(e.id);
        var ang = atk ? Math.atan2(e.y - atk.y, e.x - atk.x) : 0;
        fx.push({ kind: 'slash', x: e.x, y: e.y, ang: ang, t: 0, dur: 0.24, color: 'rgba(255,246,214,0.95)' });
        fx.push({ kind: 'text', x: e.x + (Math.random() - 0.5) * 0.34, y: e.y - 0.22 - Math.random() * 0.12, text: '-' + (Math.round(e.dmg * 10) / 10), t: 0, dur: 0.62, color: '#3b2f1c', size: Math.max(9.5, view.scale * 0.43) });
        for (var s = 0; s < 3; s++) {
          var a2 = ang + (Math.random() - 0.5) * 1.6;
          var sp = 0.25 + Math.random() * 0.35;
          fx.push({ kind: 'spark', x: e.x, y: e.y, vx: Math.cos(a2) * sp, vy: Math.sin(a2) * sp - 0.15, t: 0, dur: 0.32, color: '#e8c979' });
        }
      } else if (e.type === 'miss') {
        fx.push({ kind: 'ring', x: e.x, y: e.y, t: 0, dur: 0.38, color: '#5f8f6a' });
        fx.push({ kind: 'text', x: e.x, y: e.y - 0.34, text: '회피!', t: 0, dur: 0.8, color: '#3f7a50', size: Math.max(10, view.scale * 0.44) });
      } else if (e.type === 'death') {
        for (var d = 0; d < 5; d++) {
          var a3 = Math.random() * Math.PI * 2, sp2 = 0.2 + Math.random() * 0.4;
          fx.push({ kind: 'spark', x: e.x, y: e.y, vx: Math.cos(a3) * sp2, vy: Math.sin(a3) * sp2 - 0.2, t: 0, dur: 0.45, color: 'rgba(140,120,90,0.9)' });
        }
      }
    }
    evs.length = 0;
  }

  /* ───────────────────────── 프레임 루프 ───────────────────────── */
  function frame(ts) {
    if (!lastTs) lastTs = ts;
    var dtReal = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    clock += dtReal;

    if (phase === 'battle' && battle && !battle.over && !paused) {
      acc += dtReal * speed;
      var guard = 0;
      while (acc >= Z.DT && guard < 24) {
        Z.stepBattle(battle);
        acc -= Z.DT;
        guard++;
      }
      if (guard >= 24) acc = 0;
      drainEvents();
      if (battle.over) finishBattleUI();
    }
    updateFx(dtReal);
    if (battle && battle.over) {
      // 사망 연출이 이어지도록 시간만 흘려 보낸다
      var anyDeadAnim = false;
      for (var i = 0; i < battle.units.length; i++) if (!battle.units[i].alive && battle.units[i].deathT < 0.6) anyDeadAnim = true;
      if (anyDeadAnim) { var dt2 = dtReal * (paused ? 0 : 1); for (var j = 0; j < battle.units.length; j++) if (!battle.units[j].alive) battle.units[j].deathT += dt2; }
    }

    if (phase !== 'prep' || true) drawScene();
    if (phase === 'battle') updateBattleHud();
    requestAnimationFrame(frame);
  }

  function drawScene() {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.w, view.h);
    drawTerrain(stageDef().terrain);
    if (phase === 'prep') {
      drawWaypoints(getPlans(), false);
      drawUnits(clock);
      drawWaypoints(getPlans(), true);
    } else {
      drawUnits(clock);
    }
    drawFx(clock);
  }

  /* ───────────────────────── UI 렌더 ───────────────────────── */
  function renderAll() {
    elGold.textContent = String(save.gold);
    renderStageTabs();
    if (phase === 'prep') {
      elPrep.hidden = false; elBattlePanel.hidden = true; elResult.hidden = true;
      renderPrep();
    } else if (phase === 'battle') {
      elPrep.hidden = true; elBattlePanel.hidden = false; elResult.hidden = true;
      renderBattlePanel();
    } else {
      elPrep.hidden = true; elBattlePanel.hidden = false;
    }
    elPausedTag.hidden = !(phase === 'battle' && paused);
    updateSpeedUI();
  }

  function renderStageTabs() {
    var html = '';
    for (var i = 1; i <= Z.MAX_STAGES; i++) {
      var st = Z.stageById(i);
      var locked = i > save.unlocked;
      var cls = 'stage-chip' + (i === curStage ? ' cur' : '') + (save.cleared[i - 1] ? ' done' : '');
      html += '<button type="button" class="' + cls + '" data-stage="' + i + '"' + (locked ? ' disabled' : '') + '>' +
        '<span class="num">' + i + '</span><span class="nm">' + escapeHtml(st.name) + '</span>' +
        (locked ? '<span class="st">🔒</span>' : '') + '</button>';
    }
    elStageTabs.innerHTML = html;
  }

  function renderPrep() {
    var st = stageDef();
    var plans = getPlans();
    var counts = Z.groupCounts(save);
    if (selGroup >= save.groupCaps.length) selGroup = 0;

    elHint.textContent = st.hint;
    elGold.textContent = String(save.gold);

    // 그룹 탭
    var gt = '';
    for (var gi = 0; gi < save.groupCaps.length; gi++) {
      var col = GROUP_COLORS[gi % GROUP_COLORS.length];
      gt += '<button type="button" class="gtab' + (gi === selGroup ? ' on' : '') + '" data-group="' + gi + '" style="color:' + col + '">' +
        '<span class="gdot" style="background:' + col + '"></span>' +
        '<span style="color:#332c22">그룹 ' + (gi + 1) + '</span>' +
        '<span class="gcap">' + counts[gi] + '/' + save.groupCaps[gi] + '</span></button>';
    }
    elGroupTabs.innerHTML = gt;

    // 방침
    var plan = plans[selGroup] || plans[0];
    var segBtns = elOrderSeg.querySelectorAll('button');
    for (var b = 0; b < segBtns.length; b++) {
      segBtns[b].classList.toggle('on', segBtns[b].getAttribute('data-order') === plan.order);
    }
    elHoldChk.checked = plan.order === 'move' && !!plan.hold;
    elHoldChk.disabled = plan.order !== 'move';
    elHoldLabel.classList.toggle('off', plan.order !== 'move');

    var nwp = plan.waypoints.length;
    elUndo.disabled = nwp === 0;
    elClear.disabled = nwp === 0;

    // 편성(그룹 간 병사 이동)
    if (save.groupCaps.length > 1) {
      var ah = '<span class="row-lbl">편성</span>';
      for (var a = 0; a < save.groupCaps.length; a++) {
        var acol = GROUP_COLORS[a % GROUP_COLORS.length];
        ah += '<span class="acount" style="color:' + acol + '">' +
          '<span class="gdot" style="width:8px;height:8px;border-radius:50%;background:' + acol + '"></span>' +
          '그룹 ' + (a + 1) +
          '<button type="button" data-mv="out" data-g="' + a + '"' + (counts[a] <= 0 ? ' disabled' : '') + ' aria-label="그룹 ' + (a + 1) + ' 병사 빼기">−</button>' +
          '<span class="n">' + counts[a] + '</span>' +
          '<button type="button" data-mv="in" data-g="' + a + '"' + (counts[a] >= save.groupCaps[a] ? ' disabled' : '') + ' aria-label="그룹 ' + (a + 1) + ' 병사 넣기">+</button>' +
          '</span>';
        if (a < save.groupCaps.length - 1) ah += '<span class="sep"></span>';
      }
      elArmy.innerHTML = ah;
      elArmy.hidden = false;
    } else {
      elArmy.innerHTML = '';
      elArmy.hidden = true;
    }

    // 상점
    var sc = Z.soldierCost(save.purchased);
    var capFull = Z.unitCount(save) >= Z.totalCapacity(save);
    var canS = save.gold >= sc && !capFull;
    var cc = Z.capUpgradeCost(save);
    var canC = save.gold >= cc;
    var gc = Z.groupUpgradeCost(save);
    var maxGroups = save.groupCaps.length >= 4;
    var canG = save.gold >= gc && !maxGroups;

    var sh = '';
    sh += '<button type="button" class="buy' + (canS ? ' can' : '') + '" id="buySoldier"' + (canS ? '' : ' disabled') + '>' +
      '<b>보병 고용</b><span>' + (capFull ? '정원 부족 · 정원을 늘리세요' : sc + '원') + '</span></button>';
    sh += '<button type="button" class="buy' + (canC ? ' can' : '') + '" id="buyCap"' + (canC ? '' : ' disabled') + '>' +
      '<b>그룹 ' + (selGroup + 1) + ' 정원 +1</b><span>' + cc + '원</span></button>';
    sh += '<button type="button" class="buy' + (canG ? ' can' : '') + '" id="buyGroup"' + (canG ? '' : ' disabled') + '>' +
      '<b>그룹 수 +1</b><span>' + (maxGroups ? '최대 4그룹' : gc + '원') + '</span></button>';
    elShop.innerHTML = sh;

    elCntP.textContent = String(Z.unitCount(save));
    elCntE.textContent = String(enemyCount(st));
  }

  function enemyCount(st) {
    var n = 0;
    for (var i = 0; i < st.enemies.length; i++) n += st.enemies[i].count;
    return n;
  }

  function renderBattlePanel() {
    elPrep.hidden = true;
    elBattlePanel.hidden = false;
    updateBattleHud(true);
  }

  function updateBattleHud(force) {
    if (!battle) return;
    var gs = '';
    for (var i = 0; i < battle.groups.length; i++) {
      var g = battle.groups[i];
      if (g.team !== 'player') continue;
      var col = GROUP_COLORS[g.index % GROUP_COLORS.length];
      var alive = 0;
      for (var k = 0; k < g.units.length; k++) if (g.units[k].alive) alive++;
      var label = Z.groupLabel(g);
      gs += '<span class="gchip ' + g.order + '"><span class="gdot" style="background:' + col + '"></span>' +
        '그룹 ' + (g.index + 1) + ' · ' + alive + '명 · <span class="gstate">' + label + '</span></span>';
    }
    var key = gs + '|' + battle.alivePlayer + '|' + battle.aliveEnemy + '|' + Math.ceil(battle.time);
    if (force || key !== lastHudKey) {
      lastHudKey = key;
      elGroupStatus.innerHTML = gs;
      elCntP.textContent = String(battle.alivePlayer);
      elCntE.textContent = String(battle.aliveEnemy);
    }
  }

  function updateSpeedUI() {
    var btns = elSpeed.querySelectorAll('button[data-speed]');
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('on', Number(btns[i].getAttribute('data-speed')) === speed);
    elPause.textContent = paused ? '▶' : '⏸';
    elPause.classList.toggle('on', paused);
  }

  /* ───────────────────────── 흐름 ───────────────────────── */
  function startBattle() {
    var counts = Z.groupCounts(save);
    if (Z.unitCount(save) <= 0) return;
    var seed = (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0;
    battle = buildBattle(seed);
    scene = battle;
    phase = 'battle';
    paused = false; acc = 0; fx = []; lastHudKey = '';
    rewardShown = null;
    resize();
    renderAll();
  }

  function finishBattleUI() {
    if (phase !== 'battle') return;
    phase = 'result';
    var won = battle.winner === 'player';
    rewardShown = null;
    if (won) {
      var rw = Z.grantReward(save, curStage);
      rewardShown = rw;
      persist();
    }
    elRcFlag.textContent = won ? '승리' : '패배';
    elResult.classList.toggle('win', won);
    elResult.classList.toggle('lose', !won);
    elRcStage.textContent = '스테이지 ' + curStage + ' · ' + stageDef().name + (won ? ' — ' + battle.time.toFixed(0) + '초' : '');
    if (won) {
      elRcReward.textContent = '+' + rw.amount + '원 · ' + (rw.first ? '첫 클리어 보상' : '재도전 보상');
    } else {
      elRcReward.textContent = '병사는 전원 복귀합니다. 편성을 손보고 다시 도전하세요.';
    }
    var hasNext = won && curStage < Z.MAX_STAGES && save.unlocked > curStage;
    elRcNext.hidden = !hasNext;
    elRcRetry.textContent = won ? '다시 도전' : '바로 재도전';
    elRcRetry.classList.toggle('primary', !hasNext);
    elResult.hidden = false;
    renderStageTabs();
    elGold.textContent = String(save.gold);
    updateBattleHud();
  }

  function backToPrep() {
    phase = 'prep';
    battle = null;
    elResult.hidden = true;
    scene = buildBattle(1);
    resize();
    renderAll();
    persist();
  }

  function selectStage(id) {
    if (id < 1 || id > Z.MAX_STAGES || id > save.unlocked) return;
    curStage = id;
    save.stage = id;
    selGroup = 0;
    phase = 'prep';
    battle = null;
    elResult.hidden = true;
    scene = buildBattle(1);
    persist();
    renderAll();
  }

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
    renderPrep();
  }

  var hintTimer = 0;
  function flashHint(msg) {
    elHint.textContent = msg;
    elHint.style.borderLeftColor = '#a2483a';
    clearTimeout(hintTimer);
    hintTimer = setTimeout(function () { elHint.style.borderLeftColor = ''; renderPrep(); }, 1800);
  }

  /* ───────────────────────── 이벤트 연결 ───────────────────────── */
  cv.addEventListener('pointerdown', function (ev) {
    if (phase !== 'prep') return;
    var rect = cv.getBoundingClientRect();
    var wx = (ev.clientX - rect.left) / rect.width * Z.WORLD.w;
    var wy = (ev.clientY - rect.top) / rect.height * Z.WORLD.h;
    wx = Math.max(0.45, Math.min(Z.WORLD.w - 0.45, wx));
    wy = Math.max(0.45, Math.min(Z.WORLD.h - 0.45, wy));
    addWaypoint(wx, wy);
  });

  elStageTabs.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-stage]');
    if (!btn || btn.disabled) return;
    if (phase === 'battle') return;
    selectStage(Number(btn.getAttribute('data-stage')));
  });

  elGroupTabs.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-group]');
    if (!btn) return;
    selGroup = Number(btn.getAttribute('data-group'));
    renderPrep();
  });

  elOrderSeg.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-order]');
    if (!btn) return;
    var plan = getPlans()[selGroup];
    plan.order = btn.getAttribute('data-order');
    if (plan.order === 'attack') plan.hold = false;
    persist();
    renderPrep();
  });

  elHoldChk.addEventListener('change', function () {
    var plan = getPlans()[selGroup];
    plan.hold = elHoldChk.checked;
    if (elHoldChk.checked) plan.order = 'move';
    persist();
    renderPrep();
  });

  elUndo.addEventListener('click', function () {
    var plan = getPlans()[selGroup];
    plan.waypoints.pop();
    persist();
    renderPrep();
  });
  elClear.addEventListener('click', function () {
    getPlans()[selGroup].waypoints = [];
    persist();
    renderPrep();
  });

  elArmy.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-mv]');
    if (!btn || btn.disabled) return;
    var g = Number(btn.getAttribute('data-g'));
    var dir = btn.getAttribute('data-mv');
    var n = save.groupCaps.length;
    var counts = Z.groupCounts(save);
    var done = false;
    if (dir === 'out') {
      for (var d = 1; d < n && !done; d++) {
        var to = (g + d) % n;
        if (counts[to] < save.groupCaps[to] && counts[g] > 0) done = Z.moveUnit(save, g, to).ok;
      }
    } else {
      for (var d2 = 1; d2 < n && !done; d2++) {
        var from = (g - d2 + n * 2) % n;
        if (counts[from] > 0) done = Z.moveUnit(save, from, g).ok;
      }
    }
    if (done) { persist(); scene = buildBattle(1); renderPrep(); }
  });

  elShop.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button.buy');
    if (!btn || btn.disabled) return;
    var ok = false;
    if (btn.id === 'buySoldier') {
      var r = Z.buySoldier(save);
      ok = r.ok;
      if (ok) {
        // 선택한 그룹에 자리가 있으면 그 그룹에 배치
        var counts = Z.groupCounts(save);
        if (counts[selGroup] > save.groupCaps[selGroup]) {
          save.assign[save.assign.length - 1] = selGroup;
        }
      }
    } else if (btn.id === 'buyCap') {
      ok = Z.buyCap(save, selGroup).ok;
    } else if (btn.id === 'buyGroup') {
      ok = Z.buyGroup(save).ok;
      if (ok) getPlans();
    }
    if (ok) {
      persist();
      scene = buildBattle(1);
      renderPrep();
    }
  });

  elStart.addEventListener('click', function () { startBattle(); });
  elRestart.addEventListener('click', function () { startBattle(); });
  elRcRetry.addEventListener('click', function () { startBattle(); });
  elRcBack.addEventListener('click', function () { backToPrep(); });
  elRcNext.addEventListener('click', function () { selectStage(Math.min(Z.MAX_STAGES, curStage + 1)); });

  elSpeed.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-speed]');
    if (btn) { speed = Number(btn.getAttribute('data-speed')); updateSpeedUI(); return; }
    if (ev.target.closest('#btnPause')) {
      if (phase === 'battle' && !battle.over) { paused = !paused; elPausedTag.hidden = !paused; updateSpeedUI(); }
    }
  });

  elHelpBtn.addEventListener('click', function () { elHelp.hidden = false; });
  elHelpClose.addEventListener('click', function () { elHelp.hidden = true; });
  elHelp.addEventListener('click', function (ev) { if (ev.target === elHelp) elHelp.hidden = true; });

  elReset.addEventListener('click', function () {
    if (!window.confirm('진행 상황(자금·병사·클리어 기록)을 모두 지우고 처음부터 시작할까요?')) return;
    try { window.localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
    save = Z.newSave();
    curStage = 1; selGroup = 0; phase = 'prep'; battle = null;
    elResult.hidden = true;
    scene = buildBattle(1);
    persist();
    renderAll();
  });

  window.addEventListener('resize', function () { resize(); });
  if (window.ResizeObserver) {
    try { new ResizeObserver(function () { resize(); }).observe(elFieldWrap); } catch (e) { /* ignore */ }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; });
  }

  /* ───────────────────────── 시작 ───────────────────────── */
  function boot() {
    makeGrain();
    resize();
    if (curStage > save.unlocked) curStage = save.unlocked;
    if (curStage < 1) curStage = 1;
    scene = buildBattle(1);
    renderAll();
    requestAnimationFrame(frame);
  }
  boot();
})();
