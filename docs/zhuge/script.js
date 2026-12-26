/* 제갈량 · ZHUGE v14 — 화면 전환 · 치비 캐릭터 렌더러(보병·궁수·기병·방패병·철퇴병·창병) · 전장 직접 조작 · 보관함 · 수동 합성 · 스탯 카드 · 소리 UI · 세이브
 *  · v13: 오르막(slope) 지형(계단·빗금 타일 + ↗ 이름표)과 절벽(cliff) — 오르막이 닿지 않은
 *        언덕 가장자리에 막힌 경계를 그린다. 전투 중 절벽 우회는 엔진(engine.js)이 맡는다.
 *  · v14: 절벽은 빗살/틱 없이 단일 진한 선(#2e2214)으로만 표시. 수풀(bush) 은신 지형 — 수풀 위 적은
 *        전투 중 숨고, 아군은 반투명+잎 배지. 전투 하단 [화공] 버튼(전투당 1회)으로 타일을 누르면 불화살이
 *        떨어져 수풀이 불타며 인접 수풀로 번진다(불길·연기·잿더미 연출). 6~10스테이지는 랜덤 지형.
 * 엔진(engine.js)의 순수 시뮬레이션 위에 60fps Canvas 2D 렌더링과 상태 기반 화면을 얹는다.
 * 화면: menu → stages → prep → battle → result  (+ settings)
 *  · v8: 그룹을 가로 3열(1 2 3 / 4 5 6)로 배치하고 번호 배지를 그룹 상자 윗부분 가운데에 둔다.
 *        getPrepLayout()이 그리기·히트 판정·드롭 판정의 단일 원천 — 그린 원과 눌리는 원이 항상 같다.
 *        캔버스는 CSS 100%로 뷰포트를 꽉 채우고(canvasPoint가 rect 비율로 보정), 아군은 위를(뒷모습)
 *        적은 아래를(앞모습) 본다 — 대각 이동은 살짝 기울인다.
 *  · v7: 세로 전장(12×22)을 1:1 정사각 타일(cellSize 하나)로만 그린다 — 가로·세로 배율이 항상 같다
 *  · 아군은 아래, 적은 위 — 준비 화면의 그룹은 아래에서부터 위로 쌓이고 병사는 가로 줄로 앉는다
 *  · 그룹 번호 배지는 병사 무리 왼쪽 바깥에 따로 떠 있다 — 배지를 끌면 경로, 병사를 끌면 그룹 이동
 *  · 배지 톡 = 그룹 선택 · 두 번 톡 = 경로 지우기 · 병사 사이 빈 곳을 끌면 경로도 병사 이동도 일어나지 않는다
 *  · v12: 합성은 수동 — 고용·이동·보관함 이동은 자동으로 합치지 않는다. 같은 (병과, 별) 3개가
 *        출전 그룹 + 보관함에 모이면 왼쪽 아래 [합성 (N)] 버튼이 반짝이며 나타나고, 합성 시트에서
 *        '보병 1★×3 → 2★' 행의 [합성]을 누르면 그 3개만 합친다(연쇄 없음).
 *        업그레이드 버튼에 현재 정원/그룹을 항상 표시(정원 4/9 · 그룹 2/6).
 *        병사·보관함 아이콘·전투 유닛을 톡(이동 10px 미만) 누르면 별 배율이 반영된 스탯 카드 + 상성이 뜬다.
 *  · 경로는 처음엔 비어 있음 · 무브는 도착 전까지 적과 싸우지 않음 · 전투 속도(1/2/4×)는 저장되어 유지
 */
(function () {
  'use strict';

  var Z = window.ZHUGE;
  var Snd = window.ZHUGE_SOUND;
  var SAVE_KEY = 'zhuge.save.v1'; // v1/v2 세이브도 같은 키에서 읽어 migrateSave로 안전하게 변환
  var SETTINGS_KEY = 'zhuge.settings.v2'; // { battleSpeed: 1|2|4 } — 전투 속도 유지용
  var GROUP_COLORS = ['#3b4f86', '#2e7a6e', '#7a4f8c', '#8c6a2e'];
  var GROUP_SOFT = ['#93a4cf', '#86c0b6', '#b79ac7', '#c7ad7c'];
  var GROUP_TINT = ['#e9edf8', '#dff0ea', '#efe3f4', '#f3e9d2'];
  var SKIN = '#ffe2c2', SKIN_LINE = '#6b4c34';
  /* engine.groupUnitEntries의 정렬(앞줄 보병·방패병·철퇴병 → 가운데 기병·창병 → 궁수)과 같은 순위 */
  var TYPE_RANK = { infantry: 0, shield: 0, mace: 0, cavalry: 1, spear: 1, archer: 2 };
  var RESERVE_BAND = 66;        // v11: 준비 화면에서 보관함이 들어갈 아래쪽 띠(보관함 높이 58 + 틈 8)
  var RESERVE_ICON = 128;       // 보관함 아이콘 캔버스 해상도(1:1)
  var TAP_SLOP = 10;            // v12: 이만큼(px) 이상 움직여야 끌기 — 그 미만은 톡(스탯 카드·그룹 선택)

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
  var settings = loadSettings();
  var curStage = save.stage || 1;
  var selGroup = 0;
  var currentScreen = 'menu';
  var switchTimer = null;
  var battle = null;
  var scene = null;              // 준비 화면 미리보기 전투
  var speed = settings.battleSpeed, paused = false;
  var clock = 0, lastTs = 0, acc = 0;
  var fx = [];
  var resultPending = false, resultDelay = 0;
  var lastSplashT = -10;
  var lastHoofT = -10;
  var lastHitSoundT = -10;
  var view = { w: 360, h: 600, dpr: 1, sx: 22.5, sy: 22.5, scale: 22.5, cell: 22.5, ox: 0, oy: 0, padTop: 0, padBottom: 0, terrain: null };
  var menuView = { w: 360, h: 225, dpr: 1, sx: 22.5, sy: 22.5, scale: 22.5, cell: 22.5, ox: 0, oy: 0, padTop: 0 };
  var badgeR = 13, glyphR = 8;   // drawGroupBadges가 갱신 — 레이아웃·히트 판정과 같은 값
  var grain = null;
  var lastHudKey = '';
  var menuScene = null;
  /* v6 전장 직접 조작 상태 */
  var touch = null;             // { kind:'path'|'unit', pointerId, ... } — 캔버스 위 손가락 하나
  var pathDraw = null;          // touch가 경로 그리기일 때 그 객체(pathDraw.group, pathDraw.raw)
  var pathBurst = null;         // { group, t } — 경로 완성 반짝임
  var prepAnchors = [];         // 그룹별 준비 화면 배치 { x, y, left, right, top, bottom, badgeX, badgeY, empty }
  var prepUid = {};             // 장면 유닛 id → save.assign 인덱스
  var prepSnap = null;          // { group, t } — 병사 옮김 후 도착 그룹 반짝 고리
  var lastBadgeTap = { group: -1, t: 0 };
  var benchSel = -1;            // v11: 보관함에서 톡 골라 둔 항목 인덱스(그룹을 톡 하면 배치)
  var benchDrag = null;         // v11: 보관함 아이콘을 끌고 있는 중 { reserveIndex, type, star, pointerId, ... }
  var reserveExpanded = false;  // v11: 보관함 펼침 상태
  var statPopup = null;         // v12: 스탯 카드에 띄운 병사 { source:'prep'|'reserve'|'battle', type, star, uid?, reserveIndex?, groupIndex?, team? }
  var battleTap = null;         // v12: 전투 화면 캔버스 톡 판정 { pointerId, sx, sy }
  var fireAim = false;          // v14: 화공 조준 중 — 다음 전장 톡에 불화살
  var lastIgniteSoundT = -10, lastBurnSoundT = -10, lastFireCrackleT = -10;
  var hintSeen = false;
  var toastTimer = null;
  var pullPopEl = null, pullPopTimer = null, pullPopCleanTimer = null;

  /* ───────────────────────── 세이브 · 설정 ───────────────────────── */
  function loadSave() {
    var raw = null;
    try { raw = JSON.parse(window.localStorage.getItem(SAVE_KEY)); } catch (e) { raw = null; }
    // v6 시험 빌드: 옛 세이브의 적은 자금을 TEST_BUILD_GOLD로 채운다 · 예전 자동 경로는 1회 비움
    return Z.migrateSave(raw, { testGold: true });
  }
  function persist() {
    try { window.localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* 저장 불가 환경 무시 */ }
  }
  function loadSettings() {
    var out = { battleSpeed: 1 };
    try {
      var raw = JSON.parse(window.localStorage.getItem(SETTINGS_KEY));
      if (raw && typeof raw === 'object' && (raw.battleSpeed === 1 || raw.battleSpeed === 2 || raw.battleSpeed === 4)) out.battleSpeed = raw.battleSpeed;
    } catch (e) { /* 무시 */ }
    return out;
  }
  function saveSettings() {
    try { window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ battleSpeed: settings.battleSpeed })); } catch (e) { /* 무시 */ }
  }
  function setSpeed(v) {
    v = Number(v);
    if (v !== 1 && v !== 2 && v !== 4) v = 1;
    speed = v;
    settings.battleSpeed = v;
    saveSettings();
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

  /* v14: 6~10스테이지(랜덤 지형) — 진입·재도전마다 새 시드로 지형을 다시 만들고 그 스테이지 경로를 비운다 */
  function rollRandomStage() {
    var st = stageDef();
    if (!st || !st.randomTerrain) return false;
    var seed = ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) || 1;
    if (Z.rollStageTerrain && Z.rollStageTerrain(curStage, seed)) {
      save.plans[String(curStage)] = Z.initialPlans(save);
      return true;
    }
    return false;
  }

  /* v6: 경로는 처음에 아무것도 없게 — 저장된 계획이 없는 스테이지·새 그룹은 빈 경로(어택땅)로 시작 */
  function getPlans() {
    var key = String(curStage);
    if (!save.plans[key]) save.plans[key] = Z.initialPlans(save);
    var arr = save.plans[key];
    while (arr.length < save.groups) arr.push({ order: 'attack', waypoints: [] });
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
    var counts = Z.groupUnitEntries(save);   // v11: {type, star} — 별에 따른 체력·공격 배율 반영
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

  /* ───────────────────────── 캔버스 크기 (v6: 세로 전체 화면) ───────────────────────── */
  function measurePads(screenName) {
    var topEl = $(screenName === 'battle' ? 'battleTop' : 'prepTop');
    var botEl = $(screenName === 'battle' ? 'battleDock' : 'prepDock');
    var t = topEl ? topEl.getBoundingClientRect().height : 0;
    var b = botEl ? botEl.getBoundingClientRect().height : 0;
    if (!t) t = screenName === 'battle' ? 46 : 50;
    if (!b) b = screenName === 'battle' ? 84 : 86;
    /* v11: 준비 화면은 하단 버튼 바 위에 보관함이 들어갈 띠(RESERVE_BAND)를 따로 확보한다 —
     * 전장 격자·그룹·배지가 보관함과 절대 겹치지 않는다(전투 화면은 그대로). */
    var extra = screenName === 'prep' ? RESERVE_BAND : 0;
    return { top: Math.round(t) + 10, bottom: Math.round(b) + 12 + extra };
  }
  function resizeField() {
    var wrap = cv.parentNode;
    if (!wrap || !wrap.getBoundingClientRect) return;
    /* v8: 캔버스는 CSS로 wrap을 100% 채우고(position:absolute inset:0), 크기 기준은
     * 레이아웃 크기(clientWidth/Height)만 본다. getBoundingClientRect()는 화면 전환
     * 애니메이션(scale .992)이나 핀치줌 같은 CSS 변환에 영향을 받으므로 v7처럼 그値을
     * 그대로 쓰면 캔버스가 387×837로 줄어들어 가장자리가 어긋났다. */
    var cw = wrap.clientWidth, ch = wrap.clientHeight;
    if (!(cw > 20 && ch > 20)) {
      var rect0 = wrap.getBoundingClientRect();
      cw = Math.round(rect0.width); ch = Math.round(rect0.height);
    }
    if (!(cw > 20 && ch > 20)) return; // 숨겨진 화면
    var cssW = Math.max(200, Math.round(cw));
    var cssH = Math.max(240, Math.round(ch));
    var dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
    cv.width = Math.round(cssW * dpr);
    cv.height = Math.round(cssH * dpr);
    var pads = measurePads(currentScreen === 'battle' ? 'battle' : 'prep');
    view.w = cssW; view.h = cssH; view.dpr = dpr;
    view.padTop = pads.top; view.padBottom = pads.bottom;
    /* v7: 세로 전장을 1:1 정사각 타일 하나(cell)로만 확대한다.
     *   cell = min(가로에 12칸이 들어가는 폭, 상·하단 바 사이에 22칸이 들어가는 높이)
     *   → 타일 픽셀 비율은 언제나 1.000 (가로·세로를 따로 늘리지 않는다) */
    var availW = cssW - 8;
    var availH = Math.max(100, cssH - pads.top - pads.bottom);
    var cell = Math.max(8, Math.floor(Math.min(availW / Z.WORLD.w, availH / Z.WORLD.h)));
    view.cell = cell; view.scale = cell; view.sx = cell; view.sy = cell;
    view.ox = Math.round((cssW - cell * Z.WORLD.w) / 2);
    view.oy = Math.round(pads.top + (availH - cell * Z.WORLD.h) / 2);
    view.worldW = cell * Z.WORLD.w;
    view.worldH = cell * Z.WORLD.h;
    // 크기(타일 px)가 바뀌면 배지·상자 픽셀 좌표도 다시 계산 — 그리기와 히트 판정이 같은 값을 쓴다
    if (currentScreen === 'prep' && scene) prepLayout();
  }
  function resizeMenu() {
    var wrap = menuCanvas.parentNode;
    var rect = wrap.getBoundingClientRect();
    if (rect.width < 20) return;
    var availH = Math.max(150, Math.min(300, Math.round(window.innerHeight * 0.34)));
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    var cell = Math.max(8, Math.floor(Math.min((rect.width - 6) / Z.WORLD.w, availH / Z.WORLD.h)));
    var cssW = cell * Z.WORLD.w, cssH = cell * Z.WORLD.h;
    menuCanvas.style.width = cssW + 'px';
    menuCanvas.style.height = cssH + 'px';
    menuCanvas.width = Math.round(cssW * dpr);
    menuCanvas.height = Math.round(cssH * dpr);
    menuView.w = cssW; menuView.h = cssH; menuView.dpr = dpr;
    menuView.cell = cell; menuView.sx = cell; menuView.sy = cell; menuView.scale = cell;
    menuView.ox = 0; menuView.oy = 0; menuView.padTop = 0;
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

  /* ───────────────────────── 그리기: 지형 ─────────────────────────
   * v7 좌표계: 1:1 정사각 타일 — sx === sy === scale === cell, 위치는 ox·oy에서 시작.
   *   PX(x) = ox + x × cell · PY(y) = oy + y × cell — 위치용
   *   S(v)  = v × cell — 크기용 */
  function S(v) { return v * view.scale; }
  function PX(x) { return (view.ox || 0) + x * view.sx; }
  function PY(y) { return (view.oy != null ? view.oy : (view.padTop || 0)) + y * view.sy; }
  function hexA(hex, a) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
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
  function easeOutCubic(x) { return 1 - Math.pow(1 - x, 3); }

  function cellGlyph(terrain, c, r) {
    if (c < 0 || r < 0 || c >= Z.WORLD.w || r >= Z.WORLD.h) return '.';
    return terrain[r].charAt(c);
  }

  function drawTerrain(c, V, terrain, t) {
    var w = V.w, h = V.h;
    var sx = V.sx || V.scale, sy = V.sy || V.scale;
    var ox = V.ox || 0, oy = V.oy != null ? V.oy : (V.padTop || 0);
    var g = c.createLinearGradient(0, 0, w * 0.4, h);
    g.addColorStop(0, '#f0e9d9');
    g.addColorStop(0.55, '#eae2cf');
    g.addColorStop(1, '#e1d7c1');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    if (grain && c === ctx) { c.save(); c.globalAlpha = 0.55; c.fillStyle = grain; c.fillRect(0, 0, w, h); c.restore(); }

    var mw = Z.WORLD.w * sx, mh = Z.WORLD.h * sy;

    // 얇은 모눈 (정사각 칸)
    c.strokeStyle = 'rgba(96,82,58,0.07)';
    c.lineWidth = 1;
    c.beginPath();
    for (var col = 1; col < Z.WORLD.w; col++) { c.moveTo(ox + col * sx + 0.5, oy); c.lineTo(ox + col * sx + 0.5, oy + mh); }
    for (var row = 1; row < Z.WORLD.h; row++) { c.moveTo(ox, oy + row * sy + 0.5); c.lineTo(ox + mw, oy + row * sy + 0.5); }
    c.stroke();

    /* v13: 지형 이름표 배치용 — 이번 프레임의 지형별 패치 경계와 이미 그린 이름표 자리 */
    terrainLabelRects.length = 0;
    terrainLabelQueue = [];   // v14: 타일·절벽선을 모두 그린 뒤 이름표를 맨 위에 그린다(오르막 타일이 언덕 이름표를 덮지 않게)
    terrainPatchBoxes = { hill: terrainPatchBox(terrain, '^'), slope: terrainPatchBox(terrain, '/'), bush: terrainPatchBox(terrain, 'b'), river: terrainPatchBox(terrain, '~') };

    drawRivers(c, V, terrain, t);
    drawHills(c, V, terrain);
    drawSlopes(c, V, terrain);
    drawBushes(c, V, terrain);             // v14: 수풀 타일 + 🌿 이름표
    drawCliffs(c, V, terrain);   // v13/v14: 오르막이 닿지 않은 언덕 가장자리 = 절벽(단일 진한 선)

    c.strokeStyle = 'rgba(96,80,52,0.28)';
    c.lineWidth = 1.5;
    c.strokeRect(ox + 0.75, oy + 0.75, mw - 1.5, mh - 1.5);

    var pendingLabels = terrainLabelQueue;
    terrainLabelQueue = null;
    if (pendingLabels) for (var pl = 0; pl < pendingLabels.length; pl++) drawTerrainLabel.apply(null, pendingLabels[pl]);
  }

  /* 지형 이름표를 패치 가장자리 바깥에 작은 알약 배경으로 — 병사 머리와 겹치지 않는다
   *  v13: 다른 지형 패치(언덕·오르막·강·수풀)나 다른 이름표와 겹치면 다음 자리 후보로 옮긴다
   *  (후보: 아래 오른쪽 → 아래 왼쪽 → 위 오른쪽 → 위 왼쪽 → 오른쪽 → 왼쪽 가운데). gap: 가장자리 여백(px) */
  var terrainLabelRects = [];
  var terrainPatchBoxes = {};
  var terrainLabelQueue = null;
  /* v14: 이름표는 가장 큰 ‘이어진 한 덩어리’의 경계에 붙인다 — 랜덤 지형에서 흩어진 패치 전체의
   *   바운딩 박스를 쓰면 이름표가 엉뚱한 자리에 떠서 다른 지형·이름표와 겹치기 쉬웠다. */
  function terrainPatchBox(terrain, ch) {
    var W = Z.WORLD.w, H = Z.WORLD.h;
    var seen = {};
    var best = null;
    for (var r = 0; r < H; r++) for (var c = 0; c < W; c++) {
      if (terrain[r].charAt(c) !== ch) continue;
      var k0 = r * W + c;
      if (seen[k0]) continue;
      var queue = [k0], seenCount = 0;
      seen[k0] = true;
      var minC = c, maxC = c, minR = r, maxR = r;
      while (queue.length) {
        var cur = queue.shift();
        var cc = cur % W, rr = (cur - cc) / W;
        seenCount++;
        if (cc < minC) minC = cc; if (cc > maxC) maxC = cc; if (rr < minR) minR = rr; if (rr > maxR) maxR = rr;
        var nb = [[cc + 1, rr], [cc - 1, rr], [cc, rr + 1], [cc, rr - 1]];
        for (var n = 0; n < 4; n++) {
          var nc = nb[n][0], nr = nb[n][1];
          if (nc < 0 || nr < 0 || nc >= W || nr >= H) continue;
          if (terrain[nr].charAt(nc) !== ch) continue;
          var nk = nr * W + nc;
          if (seen[nk]) continue;
          seen[nk] = true; queue.push(nk);
        }
      }
      var box = { minC: minC, maxC: maxC, minR: minR, maxR: maxR, count: seenCount };
      if (!best || box.count > best.count || (box.count === best.count && (box.minR < best.minR || (box.minR === best.minR && box.minC < best.minC)))) best = box;
    }
    return best ? { minC: best.minC, maxC: best.maxC, minR: best.minR, maxR: best.maxR } : null;
  }
  function rectsOverlap13(a, b) { return !(a.x1 <= b.x0 || a.x0 >= b.x1 || a.y1 <= b.y0 || a.y0 >= b.y1); }

  function drawTerrainLabel(c, V, text, color, bg, patch, kind, gap) {
    if (terrainLabelQueue) { terrainLabelQueue.push([c, V, text, color, bg, patch, kind, gap]); return; }
    var sc = V.scale;
    var tx = V.sx || sc, ty = V.sy || sc;
    var ox = V.ox || 0, oy = V.oy != null ? V.oy : (V.padTop || 0);
    gap = gap || 0;
    c.save();
    c.font = '700 ' + Math.max(9, Math.round(sc * 0.36)) + 'px system-ui, sans-serif';
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    var tw = c.measureText(text).width;
    var padX = Math.max(3, sc * 0.14), hh = Math.max(13, sc * 0.54);
    var bw = tw + padX * 2;
    var mapX0 = ox + 2, mapX1 = ox + Z.WORLD.w * tx - 2;
    var mapY0 = oy + 1, mapY1 = oy + Z.WORLD.h * ty - hh - 1;
    var pX0 = ox + patch.minC * tx, pX1 = ox + (patch.maxC + 1) * tx;
    var pY0 = oy + patch.minR * ty, pY1 = oy + (patch.maxR + 1) * ty;
    var cands = [
      { x: pX1 - bw - sc * 0.10, y: pY1 + gap + 1 },
      { x: pX0 + sc * 0.10, y: pY1 + gap + 1 },
      { x: pX1 - bw - sc * 0.10, y: pY0 - gap - hh - 1 },
      { x: pX0 + sc * 0.10, y: pY0 - gap - hh - 1 },
      { x: pX1 + sc * 0.16, y: (pY0 + pY1) / 2 - hh / 2 },
      { x: pX0 - bw - sc * 0.16, y: (pY0 + pY1) / 2 - hh / 2 },
      { x: (pX0 + pX1) / 2 - bw / 2, y: pY1 + gap + 1 },
      { x: (pX0 + pX1) / 2 - bw / 2, y: pY0 - gap - hh - 1 }
    ];
    var others = [];
    for (var kk in terrainPatchBoxes) {
      var bb = terrainPatchBoxes[kk];
      if (!bb || kk === kind) continue;
      others.push({ x0: ox + bb.minC * tx, x1: ox + (bb.maxC + 1) * tx, y0: oy + bb.minR * ty, y1: oy + (bb.maxR + 1) * ty });
    }
    var best = null;
    for (var i = 0; i < cands.length; i++) {
      var r = { x0: cands[i].x, y0: cands[i].y, x1: cands[i].x + bw, y1: cands[i].y + hh };
      if (r.x0 < mapX0 || r.x1 > mapX1 || r.y0 < mapY0 || r.y1 > mapY1) continue;
      var hit = false;
      for (var li = 0; li < terrainLabelRects.length; li++) if (rectsOverlap13(r, terrainLabelRects[li])) { hit = true; break; }
      if (!hit) for (var bi = 0; bi < others.length; bi++) if (rectsOverlap13(r, others[bi])) { hit = true; break; }
      if (!hit) { best = r; break; }
    }
    if (!best) {
      /* v14: 겹침 0 후보가 없으면 들어오는 후보 중 겹침이 가장 적은 자리를, 그것도 없으면 가장자리로 */
      var least = null, leastHit = 1e9;
      for (var j2 = 0; j2 < cands.length; j2++) {
        var r2 = { x0: cands[j2].x, y0: cands[j2].y, x1: cands[j2].x + bw, y1: cands[j2].y + hh };
        if (r2.x0 < mapX0 || r2.x1 > mapX1 || r2.y0 < mapY0 || r2.y1 > mapY1) continue;
        var hits2 = 0;
        for (var l2 = 0; l2 < terrainLabelRects.length; l2++) if (rectsOverlap13(r2, terrainLabelRects[l2])) hits2++;
        for (var b2 = 0; b2 < others.length; b2++) if (rectsOverlap13(r2, others[b2])) hits2++;
        if (hits2 < leastHit) { leastHit = hits2; least = r2; }
      }
      if (least) best = least;
      else {
        var fx0 = Math.max(mapX0, Math.min(mapX1 - bw, pX1 - bw - sc * 0.10));
        var fy0 = pY1 + gap + 1;
        if (fy0 > mapY1) fy0 = Math.max(mapY0, pY0 - gap - hh - 1);
        best = { x0: fx0, y0: fy0, x1: fx0 + bw, y1: fy0 + hh };
      }
    }
    terrainLabelRects.push(best);
    roundRect(c, best.x0, best.y0, bw, hh, hh / 2);
    c.fillStyle = bg; c.fill();
    c.strokeStyle = hexA(color, 0.28); c.lineWidth = 1; c.stroke();
    c.fillStyle = color;
    c.fillText(text, best.x0 + padX, best.y0 + hh / 2 + 0.5);
    c.restore();
  }

  /* ── 강: 맑은 파란 물길 · 양옆 모래 강둑 · 흘러가는 물결 ── */
  function drawRivers(c, V, terrain, t) {
    var tx = V.sx || V.scale, ty = V.sy || V.scale, sc = V.scale;
    var ox = V.ox || 0, oy0 = V.oy != null ? V.oy : (V.padTop || 0);
    var tiles = [];
    for (var r = 0; r < Z.WORLD.h; r++) for (var k = 0; k < Z.WORLD.w; k++) {
      if (cellGlyph(terrain, k, r) === '~') tiles.push([k, r]);
    }
    if (!tiles.length) return;
    c.save();
    c.translate(ox, oy0);           // 월드 원점으로 이동 — 아래 계산은 모두 월드 기준
    var oy = 0;
    var i;
    // 물 바탕
    for (i = 0; i < tiles.length; i++) {
      var x = tiles[i][0], y = tiles[i][1];
      var px = x * tx, py = oy + y * ty;
      var g = c.createLinearGradient(px, py, px + tx, py + ty);
      g.addColorStop(0, '#93cbe8');
      g.addColorStop(0.5, '#6fb3da');
      g.addColorStop(1, '#5fa4cd');
      c.fillStyle = g;
      c.fillRect(px - 0.4, py - 0.4, tx + 0.8, ty + 0.8);
    }
    // 강둑(모래선): 강 타일과 평지 타일 사이 사방 가장자리
    var bw = Math.max(2, sc * 0.12);
    c.fillStyle = '#e7d5a6';
    for (i = 0; i < tiles.length; i++) {
      var bx0 = tiles[i][0] * tx, by0 = oy + tiles[i][1] * ty;
      if (cellGlyph(terrain, tiles[i][0], tiles[i][1] - 1) !== '~') c.fillRect(bx0, by0 - bw, tx + 0.4, bw);
      if (cellGlyph(terrain, tiles[i][0], tiles[i][1] + 1) !== '~') c.fillRect(bx0, by0 + ty, tx + 0.4, bw);
      if (cellGlyph(terrain, tiles[i][0] - 1, tiles[i][1]) !== '~') c.fillRect(bx0 - bw, by0, bw, ty + 0.4);
      if (cellGlyph(terrain, tiles[i][0] + 1, tiles[i][1]) !== '~') c.fillRect(bx0 + tx, by0, bw, ty + 0.4);
    }
    c.strokeStyle = 'rgba(150,124,78,0.28)';
    c.lineWidth = 1;
    for (i = 0; i < tiles.length; i++) {
      var tx2 = tiles[i][0], ty2 = tiles[i][1];
      var bx2 = tx2 * tx, by2 = oy + ty2 * ty;
      if (cellGlyph(terrain, tx2, ty2 + 1) !== '~') { c.beginPath(); c.moveTo(bx2, by2 + ty); c.lineTo(bx2 + tx, by2 + ty); c.stroke(); }
    }
    // 흐르는 물결(가로 물살 + 반짝임)
    for (i = 0; i < tiles.length; i++) {
      var wx0 = tiles[i][0], wy0 = tiles[i][1];
      var px0 = wx0 * tx, py0 = oy + wy0 * ty;
      c.save();
      c.beginPath(); c.rect(px0, py0, tx, ty); c.clip();
      var ph = (wx0 * 0.37 + wy0 * 0.61) % 1;
      for (var k2 = 0; k2 < 3; k2++) {
        var dir = k2 === 0 ? 1 : (k2 === 1 ? -1 : 1);
        var prog = ((t * 0.22 * dir + ph + k2 * 0.33) % 1 + 1) % 1;
        var wxp = px0 + prog * tx * 1.3 - tx * 0.15;
        var wyp = py0 + ty * (0.22 + 0.28 * k2) + Math.sin(t * 1.4 + wx0 * 0.9 + wy0 * 0.7 + k2) * ty * 0.04;
        c.strokeStyle = 'rgba(255,255,255,' + (k2 === 1 ? 0.30 : 0.42) + ')';
        c.lineWidth = Math.max(1, sc * 0.045);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(wxp - sc * 0.16, wyp);
        c.quadraticCurveTo(wxp, wyp + ty * 0.07, wxp + sc * 0.16, wyp);
        c.stroke();
      }
      // 반짝이는 잔물결 점
      var tw = (Math.sin(t * 2.2 + wx0 * 1.7 + wy0 * 2.3) + 1) / 2;
      if (tw > 0.72) {
        c.fillStyle = 'rgba(255,255,255,' + ((tw - 0.72) * 1.6).toFixed(3) + ')';
        c.beginPath();
        c.arc(px0 + tx * (0.25 + 0.5 * ((wx0 * 13 + wy0 * 7) % 5) / 5), py0 + ty * (0.2 + 0.6 * ((wx0 * 5 + wy0 * 11) % 7) / 7), Math.max(0.8, sc * 0.035), 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }
    c.restore();
    // '강' 이름표 — 물 패치 바로 아래 왼쪽 가장자리 바깥(공간이 없으면 위) — 병사 머리와 겹치지 않는다
    var minC = 99, maxC = -1, minR = 99, maxR = -1;
    for (i = 0; i < tiles.length; i++) {
      var tc = tiles[i][0], tr = tiles[i][1];
      if (tc < minC) minC = tc; if (tc > maxC) maxC = tc;
      if (tr < minR) minR = tr; if (tr > maxR) maxR = tr;
    }
    drawTerrainLabel(c, V, '▼ 강 -10%', '#1c5878', 'rgba(228,242,250,0.92)', { minC: minC, maxC: maxC, minR: minR, maxR: maxR }, 'river', 0);
  }

  function isHillGlyph(terrain, k, r) { return cellGlyph(terrain, k, r) === '^'; }

  function drawHills(c, V, terrain) {
    var tx = V.sx || V.scale, ty = V.sy || V.scale, sc = V.scale;
    var ox = V.ox || 0, oy0 = V.oy != null ? V.oy : (V.padTop || 0);
    var tiles = [];
    for (var r = 0; r < Z.WORLD.h; r++) for (var k = 0; k < Z.WORLD.w; k++) if (isHillGlyph(terrain, k, r)) tiles.push([k, r]);
    if (!tiles.length) return;
    c.save();
    c.translate(ox, oy0);           // 월드 원점으로 이동
    var oy = 0;

    c.save();
    c.shadowColor = 'rgba(70, 54, 28, 0.34)';
    c.shadowBlur = Math.max(5, sc * 0.26);
    c.shadowOffsetY = Math.max(2.5, sc * 0.13);
    c.fillStyle = '#bdb389';
    for (var i = 0; i < tiles.length; i++) c.fillRect(tiles[i][0] * tx - 0.6, oy + tiles[i][1] * ty - 0.6, tx + 1.2, ty + 1.2);
    c.restore();

    var inset = sc * 0.11;
    c.fillStyle = '#ded7b6';
    for (var j = 0; j < tiles.length; j++) {
      c.fillRect(tiles[j][0] * tx + inset, oy + tiles[j][1] * ty + inset, tx - inset * 2, ty - inset * 2);
    }
    for (var k2 = 0; k2 < tiles.length; k2++) {
      var x = tiles[k2][0], y = tiles[k2][1];
      var px = x * tx, py = oy + y * ty;
      if (!isHillGlyph(terrain, x, y - 1)) {
        c.fillStyle = 'rgba(255,253,244,0.85)';
        c.fillRect(px + inset * 0.6, py + inset, tx - inset * 1.2, Math.max(1.2, sc * 0.055));
      }
      if (!isHillGlyph(terrain, x, y + 1)) {
        var grd = c.createLinearGradient(0, py + ty - ty * 0.30, 0, py + ty);
        grd.addColorStop(0, 'rgba(120,108,78,0)');
        grd.addColorStop(1, 'rgba(106,94,64,0.42)');
        c.fillStyle = grd;
        c.fillRect(px + inset * 0.4, py + ty - ty * 0.30, tx - inset * 0.8, ty * 0.30);
        c.fillStyle = 'rgba(96,84,56,0.5)';
        c.fillRect(px, py + ty - Math.max(1.2, sc * 0.06), tx, Math.max(1.2, sc * 0.06));
      }
      if (!isHillGlyph(terrain, x - 1, y)) {
        c.fillStyle = 'rgba(255,253,244,0.5)';
        c.fillRect(px + inset, py + inset * 0.6, Math.max(1, sc * 0.045), ty - inset * 1.2);
      }
      if (!isHillGlyph(terrain, x + 1, y)) {
        c.fillStyle = 'rgba(110,98,68,0.3)';
        c.fillRect(px + tx - Math.max(1, sc * 0.05) - inset * 0.6, py + inset * 0.6, Math.max(1, sc * 0.05), ty - inset * 1.2);
      }
    }
    c.save();
    c.strokeStyle = 'rgba(120,106,72,0.22)';
    c.lineWidth = 1;
    for (var t2 = 0; t2 < tiles.length; t2++) {
      var tx3 = tiles[t2][0], ty3 = tiles[t2][1];
      if (!isHillGlyph(terrain, tx3, ty3 + 1)) {
        c.beginPath();
        var bx = tx3 * tx, by = oy + ty3 * ty + ty * 0.72;
        c.moveTo(bx + tx * 0.14, by + sc * 0.18); c.lineTo(bx + tx * 0.36, by - sc * 0.06);
        c.moveTo(bx + tx * 0.58, by + sc * 0.18); c.lineTo(bx + tx * 0.8, by - sc * 0.06);
        c.stroke();
      }
    }
    c.restore();
    /* v10: 여기서 월드 원점 translate(ox, oy0)를 반드시 풀어야 한다.
     * 빠지면 이 뒤에 그리는 전장 테두리·그룹 상자·경로·병사·배지가 전부 (ox, oy)만큼
     * 오른쪽 아래로 밀려 그려져 격자와 어긋나고, 손가락 판정(무보정 view 좌표)과도 싱크가 깨진다.
     * (drawRivers도 이름표 앞에서 같은 이유로 c.restore()를 한다) */
    c.restore();

    var minC = 99, maxC = -1, minR = 99, maxR = -1;
    for (var q = 0; q < tiles.length; q++) {
      var qc = tiles[q][0], qr = tiles[q][1];
      if (qc < minC) minC = qc; if (qc > maxC) maxC = qc;
      if (qr < minR) minR = qr; if (qr > maxR) maxR = qr;
    }
    drawTerrainLabel(c, V, '▲ 언덕 +10%', '#5c4e2c', 'rgba(246,238,214,0.92)', { minC: minC, maxC: maxC, minR: minR, maxR: maxR }, 'hill', sc * 0.12 + 1);
  }

  /* ── v13: 오르막 — 모래빛 계단 타일(빗금 + 위쪽 꺾쇠), 언덕과 구분되는 색 ── */
  function isSlopeGlyph(terrain, k, r) { return cellGlyph(terrain, k, r) === '/'; }

  function drawSlopes(c, V, terrain) {
    var tx = V.sx || V.scale, ty = V.sy || V.scale, sc = V.scale;
    var ox = V.ox || 0, oy0 = V.oy != null ? V.oy : (V.padTop || 0);
    var tiles = [];
    for (var r = 0; r < Z.WORLD.h; r++) for (var k = 0; k < Z.WORLD.w; k++) if (isSlopeGlyph(terrain, k, r)) tiles.push([k, r]);
    if (!tiles.length) return;
    c.save();
    c.translate(ox, oy0);
    var oy = 0;
    /* 바탕: 살짝 들뜬 모래빛 판 */
    c.save();
    c.shadowColor = 'rgba(96, 72, 32, 0.26)';
    c.shadowBlur = Math.max(3, sc * 0.16);
    c.shadowOffsetY = Math.max(1.5, sc * 0.08);
    c.fillStyle = '#c6ad78';
    for (var i = 0; i < tiles.length; i++) c.fillRect(tiles[i][0] * tx - 0.4, oy + tiles[i][1] * ty - 0.4, tx + 0.8, ty + 0.8);
    c.restore();
    var inset = sc * 0.10;
    for (var j = 0; j < tiles.length; j++) {
      var x = tiles[j][0], y = tiles[j][1];
      var px = x * tx, py = oy + y * ty;
      var grd = c.createLinearGradient(px, py, px, py + ty);
      grd.addColorStop(0, '#f0dfb2');
      grd.addColorStop(1, '#e0c791');
      c.fillStyle = grd;
      c.fillRect(px + inset, py + inset, tx - inset * 2, ty - inset * 2);
      /* 빗금 3줄 — 경사·계단 느낌 */
      c.save();
      c.beginPath(); c.rect(px + inset, py + inset, tx - inset * 2, ty - inset * 2); c.clip();
      c.strokeStyle = 'rgba(150,112,48,0.42)';
      c.lineWidth = Math.max(1, sc * 0.05);
      for (var s = -2; s <= 2; s++) {
        var hx = px + tx * (0.02 + s * 0.26);
        c.beginPath();
        c.moveTo(hx, py + ty - inset * 0.4);
        c.lineTo(hx + tx * 0.55, py + inset * 0.4);
        c.stroke();
      }
      c.restore();
      /* 위쪽을 향하는 꺾쇠(∧) — 오르막 */
      c.strokeStyle = '#7c5a1e';
      c.lineWidth = Math.max(1.3, sc * 0.075);
      c.lineCap = 'round'; c.lineJoin = 'round';
      var cx = px + tx * 0.5, cy = py + ty * 0.54;
      var aw = tx * 0.22, ah = ty * 0.2;
      c.beginPath(); c.moveTo(cx - aw, cy + ah * 0.5); c.lineTo(cx, cy - ah * 0.8); c.lineTo(cx + aw, cy + ah * 0.5); c.stroke();
      c.beginPath(); c.moveTo(cx - aw, cy + ah * 1.7); c.lineTo(cx, cy + ah * 0.4); c.lineTo(cx + aw, cy + ah * 1.7); c.stroke();
    }
    c.restore();
    var minC = 99, maxC = -1, minR = 99, maxR = -1;
    for (var q = 0; q < tiles.length; q++) {
      var qc = tiles[q][0], qr = tiles[q][1];
      if (qc < minC) minC = qc; if (qc > maxC) maxC = qc;
      if (qr < minR) minR = qr; if (qr > maxR) maxR = qr;
    }
    drawTerrainLabel(c, V, '↗ 오르막 +5% · 이속 -5%', '#7a5512', 'rgba(250,240,212,0.94)', { minC: minC, maxC: maxC, minR: minR, maxR: maxR }, 'slope', 0);
  }

  /* ── v14: 수풀 — 옅은 초록 바탕 위에 잎 덩어리 3개(은신 지형) ── */
  function isBushGlyph(terrain, k, r) { return cellGlyph(terrain, k, r) === 'b'; }
  function drawBushes(c, V, terrain) {
    var tx = V.sx || V.scale, ty = V.sy || V.scale, sc = V.scale;
    var ox = V.ox || 0, oy0 = V.oy != null ? V.oy : (V.padTop || 0);
    var tiles = [];
    for (var r = 0; r < Z.WORLD.h; r++) for (var k = 0; k < Z.WORLD.w; k++) if (isBushGlyph(terrain, k, r)) tiles.push([k, r]);
    if (!tiles.length) return;
    c.save();
    c.translate(ox, oy0);
    var oy = 0;
    c.save();
    c.shadowColor = 'rgba(46, 84, 40, 0.28)';
    c.shadowBlur = Math.max(3, sc * 0.14);
    c.shadowOffsetY = Math.max(1.4, sc * 0.07);
    c.fillStyle = '#b7cfa0';
    for (var i = 0; i < tiles.length; i++) c.fillRect(tiles[i][0] * tx - 0.4, oy + tiles[i][1] * ty - 0.4, tx + 0.8, ty + 0.8);
    c.restore();
    var inset = sc * 0.09;
    for (var j = 0; j < tiles.length; j++) {
      var x = tiles[j][0], y = tiles[j][1];
      var px = x * tx, py = oy + y * ty;
      var grd = c.createLinearGradient(px, py, px, py + ty);
      grd.addColorStop(0, '#dcebc6');
      grd.addColorStop(1, '#c3d9a8');
      c.fillStyle = grd;
      c.fillRect(px + inset, py + inset, tx - inset * 2, ty - inset * 2);
      /* 잎 덩어리 — 타일마다 같은 자리(좌표 기반)로 그려 깜빡이지 않는다 */
      c.save();
      c.beginPath(); c.rect(px + inset, py + inset, tx - inset * 2, ty - inset * 2); c.clip();
      var seed = (x * 7 + y * 13) % 5;
      var blobs = [[0.30, 0.64, 0.30], [0.68, 0.60, 0.33], [0.49, 0.38, 0.25]];
      for (var b = 0; b < blobs.length; b++) {
        var bx = px + tx * (blobs[b][0] + (((seed + b) % 3) - 1) * 0.035);
        var by = py + ty * blobs[b][1];
        var br = tx * blobs[b][2];
        c.fillStyle = b === 2 ? '#7fa763' : (b === 0 ? '#6b9557' : '#8fb574');
        c.beginPath(); c.arc(bx, by, br, 0, Math.PI * 2); c.fill();
        c.strokeStyle = 'rgba(52,86,44,0.35)'; c.lineWidth = Math.max(0.8, sc * 0.035); c.stroke();
      }
      c.fillStyle = 'rgba(226,242,206,0.55)';
      c.beginPath(); c.arc(px + tx * 0.36, py + ty * 0.48, tx * 0.09, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(px + tx * 0.73, py + ty * 0.44, tx * 0.07, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    c.restore();
    var minC = 99, maxC = -1, minR = 99, maxR = -1;
    for (var q = 0; q < tiles.length; q++) {
      var qc = tiles[q][0], qr = tiles[q][1];
      if (qc < minC) minC = qc; if (qc > maxC) maxC = qc;
      if (qr < minR) minR = qr; if (qr > maxR) maxR = qr;
    }
    drawTerrainLabel(c, V, '🌿 수풀 · 은신', '#2f6b3a', 'rgba(232,244,224,0.94)', { minC: minC, maxC: maxC, minR: minR, maxR: maxR }, 'bush', 0);
  }

  /* ── v14: 절벽 — 오르막이 닿지 않은 언덕 가장자리를 단일 진한 선(#2e2214)으로만 그린다.
   *   v13의 바깥쪽 빗살/틱(사용자가 ㅠ 모양이라 헷갈려 한 표시)은 완전히 제거했다.
   *   언덕 이웃이 오르막(/)이면 오를 수 있는 가장자리라 그리지 않는다. */
  function isCliffSide(terrain, k, r, nk, nr) {
    if (nk < 0 || nr < 0 || nk >= Z.WORLD.w || nr >= Z.WORLD.h) return false;
    var g = cellGlyph(terrain, nk, nr);
    return g !== '^' && g !== '/';
  }
  function drawCliffs(c, V, terrain) {
    var tx = V.sx || V.scale, ty = V.sy || V.scale, sc = V.scale;
    var ox = V.ox || 0, oy0 = V.oy != null ? V.oy : (V.padTop || 0);
    var any = false;
    for (var r = 0; r < Z.WORLD.h; r++) for (var k = 0; k < Z.WORLD.w; k++) if (cellGlyph(terrain, k, r) === '^') { any = true; break; }
    if (!any) return;
    c.save();
    c.translate(ox, oy0);
    var lw = Math.max(3.5, Math.min(4.5, sc * 0.13));
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = '#2e2214';
    c.lineWidth = lw;
    c.beginPath();
    for (var y2 = 0; y2 < Z.WORLD.h; y2++) for (var x2 = 0; x2 < Z.WORLD.w; x2++) {
      if (cellGlyph(terrain, x2, y2) !== '^') continue;
      var px = x2 * tx, py = y2 * ty;
      if (isCliffSide(terrain, x2, y2, x2, y2 - 1)) { c.moveTo(px, py); c.lineTo(px + tx, py); }
      if (isCliffSide(terrain, x2, y2, x2, y2 + 1)) { c.moveTo(px, py + ty); c.lineTo(px + tx, py + ty); }
      if (isCliffSide(terrain, x2, y2, x2 - 1, y2)) { c.moveTo(px, py); c.lineTo(px, py + ty); }
      if (isCliffSide(terrain, x2, y2, x2 + 1, y2)) { c.moveTo(px + tx, py); c.lineTo(px + tx, py + ty); }
    }
    c.stroke();
    c.restore();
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
  /* 준비 화면 그룹 기준점 — 병사 무리/배지가 놓이는 자리 (경로는 여기서 시작한다) */
  function groupAnchor(gi) {
    var a = prepAnchors[gi];
    if (a) return { x: a.x, y: a.y };
    return groupCentroid(gi);
  }

  /* 점선 곡선 + 흰 외관선 + 끝 화살촉 + 은은한 발광. pts는 world 좌표 배열 */
  function drawCurvePath(pts, col, opts) {
    opts = opts || {};
    if (!pts || !pts.length) return;
    var sc = view.scale;
    var wps = pts.map(function (p) { return [PX(p.x), PY(p.y)]; });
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
    ctx.lineWidth = sel ? 7 : 4.6;
    ctx.stroke();
    // 2) 색 점선
    if (dashOn) ctx.setLineDash([Math.max(6, sc * 0.34), Math.max(4, sc * 0.24)]);
    if (dashOn && opts.dashOffset) ctx.lineDashOffset = opts.dashOffset;
    ctx.strokeStyle = col;
    ctx.lineWidth = sel ? 3.4 : 2.4;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;

    // 3) 화살촉
    var n = wps.length;
    if (n < 2) return;
    var ex = wps[n - 1][0], ey = wps[n - 1][1];
    var ang = Math.atan2(ey - wps[n - 2][1], ex - wps[n - 2][0]);
    var alen = Math.max(10, sc * 0.46);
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
    ctx.beginPath(); ctx.arc(wps[0][0], wps[0][1], Math.max(4, sc * 0.17), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,252,242,0.95)'; ctx.fill();
    ctx.beginPath(); ctx.arc(wps[0][0], wps[0][1], Math.max(2.4, sc * 0.11), 0, Math.PI * 2);
    ctx.fillStyle = col; ctx.fill();

    // 5) 그리기 중 꼬리 발광 + 펜 끝 점
    if (opts.live) {
      var gr = ctx.createRadialGradient(ex, ey, 0, ex, ey, Math.max(16, sc * 0.95));
      gr.addColorStop(0, 'rgba(255,244,206,0.75)');
      gr.addColorStop(0.5, 'rgba(255,224,150,0.28)');
      gr.addColorStop(1, 'rgba(255,224,150,0)');
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(ex, ey, Math.max(16, sc * 0.95), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fffdf4';
      ctx.strokeStyle = col; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(ex, ey, Math.max(5, sc * 0.20), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function drawWaypoints(plans) {
    if (!scene) return;
    for (var gi = 0; gi < plans.length && gi < save.groups; gi++) {
      var c0 = groupAnchor(gi);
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
        ctx.arc(PX(lastWp.x), PY(lastWp.y), view.scale * (0.3 + 0.9 * p), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  /* 그리기 중 실시간 미리보기 (점선 + 화살촉 + 꼬리 발광) */
  function drawPathPreview() {
    if (!pathDraw || !pathDraw.raw || !pathDraw.raw.length) return;
    var gi = pathDraw.group;
    var col = GROUP_COLORS[gi % GROUP_COLORS.length];
    var c0 = groupAnchor(gi) || pathDraw.raw[0];
    var sm = Z.resamplePath(pathDraw.raw);
    var pts = [{ x: c0.x, y: c0.y }].concat(sm);
    if (pts.length < 2) {
      if (pathDraw.raw.length) pts = [{ x: c0.x, y: c0.y }, pathDraw.raw[0]];
    }
    if (pts.length < 2) return;
    drawCurvePath(pts, col, { sel: true, live: true, dashOffset: -Math.floor(clock * 40) });
  }

  /* ───────────────────────── 그리기: 준비 화면 그룹 영역 · 표식 배지 (v8) ─────────────────────────
   *  모두 getPrepLayout()이 돌려준 픽셀 좌표(g.box / g.badge / g.soldiers) 그대로만 그린다. */
  function prepZonePx(a) {
    if (!a) return { x0: 0, y0: 0, x1: 0, y1: 0 };
    var cell = view.scale, ox = view.ox || 0, oy = view.oy || 0;
    return { x0: ox + a.left * cell, y0: oy + a.top * cell, x1: ox + a.right * cell, y1: oy + a.bottom * cell };
  }
  function drawGroupZones() {
    if (!prepLay) return;
    var canvasDrag = !!(touch && touch.kind === 'unit' && touch.active);
    var benchMove = !!(benchDrag && benchDrag.active);
    var dragging = canvasDrag || benchMove;
    var counts = null;
    if (dragging) { try { counts = Z.groupCounts(save); } catch (e) { counts = null; } }
    for (var gi = 0; gi < prepLay.groups.length; gi++) {
      var L = prepLay.groups[gi];
      var b = L.box;
      var col = GROUP_COLORS[gi % GROUP_COLORS.length];
      var sel = gi === selGroup;
      var target = canvasDrag ? (gi !== touch.fromGroup) : benchMove;
      var w = b.x1 - b.x0, h = b.y1 - b.y0;
      ctx.save();
      roundRect(ctx, b.x0, b.y0, w, h, 14);
      if (dragging) {
        if (target) {
          var full = counts ? counts[gi] >= save.sharedCap : false;
          var hover = canvasDrag ? touch.hover === gi : benchDrag.hoverGroup === gi;
          ctx.fillStyle = full ? 'rgba(162,72,58,0.10)' : (hover ? 'rgba(176,131,47,0.24)' : 'rgba(176,131,47,0.10)');
          ctx.fill();
          ctx.setLineDash(hover ? [] : [7, 5]);
          ctx.lineWidth = hover ? 3.5 : 2;
          ctx.strokeStyle = full ? '#a2483a' : (hover ? '#b0832f' : col);
          ctx.globalAlpha = 0.95;
          ctx.stroke();
        } else {
          ctx.globalAlpha = 0.45;
          ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.stroke();
        }
      } else if (benchSel >= 0) {
        // v11: 보관함에서 병사를 톡 골라 둔 상태 — 옮길 수 있는 그룹을 금색 점선으로 보여 준다
        var fullSel = counts ? counts[gi] >= save.sharedCap : false;
        ctx.fillStyle = fullSel ? 'rgba(162,72,58,0.07)' : 'rgba(176,131,47,0.12)'; ctx.fill();
        ctx.setLineDash(fullSel ? [4, 4] : [6, 4]);
        ctx.strokeStyle = fullSel ? '#a2483a' : '#b0832f'; ctx.lineWidth = 2.4;
        ctx.stroke();
      } else if (sel) {
        ctx.fillStyle = hexA(col, 0.12); ctx.fill();
        ctx.strokeStyle = col; ctx.lineWidth = 2.4;
        ctx.shadowColor = col; ctx.shadowBlur = 9;
        ctx.stroke();
      } else {
        ctx.fillStyle = hexA(col, 0.05); ctx.fill();
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.stroke();
      }
      ctx.restore();
    }
    // 방금 옮긴 병사가 도착한 그룹에 반짝 고리
    if (prepSnap && prepSnap.t < 0.45) {
      var sa = prepLay.groups[prepSnap.group];
      if (sa) {
        var zz = sa.box;
        var p = prepSnap.t / 0.45;
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.85;
        ctx.strokeStyle = GROUP_COLORS[prepSnap.group % GROUP_COLORS.length];
        ctx.lineWidth = 3;
        roundRect(ctx, zz.x0 - p * 8, zz.y0 - p * 8, zz.x1 - zz.x0 + p * 16, zz.y1 - zz.y0 + p * 16, 14 + p * 6);
        ctx.stroke();
        ctx.restore();
      }
    }
  }
  function drawModeGlyph(gx, gy, gr, isMove, col) {
    ctx.save();
    // 흰 테두리 원 + 색 원 — 배지 모서리에 붙은 작은 표식
    ctx.shadowColor = 'rgba(40,30,12,0.30)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1;
    ctx.beginPath(); ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fillStyle = col; ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = '#fffdf4'; ctx.lineWidth = Math.max(1.4, gr * 0.20); ctx.stroke();
    ctx.strokeStyle = '#fffdf4'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (isMove) {
      // → 화살표
      ctx.lineWidth = Math.max(1.6, gr * 0.22);
      ctx.beginPath(); ctx.moveTo(gx - gr * 0.48, gy); ctx.lineTo(gx + gr * 0.42, gy);
      ctx.moveTo(gx + gr * 0.10, gy - gr * 0.34); ctx.lineTo(gx + gr * 0.46, gy); ctx.lineTo(gx + gr * 0.10, gy + gr * 0.34);
      ctx.stroke();
    } else {
      // 세로 검 — 창끝이 뾰족한 칼날 + 가로 가드 + 손잡이 (＋나 × 기호처럼 보이지 않게)
      ctx.save();
      ctx.translate(gx, gy);
      ctx.fillStyle = '#fffdf4';
      ctx.beginPath();
      ctx.moveTo(0, -gr * 0.62);
      ctx.lineTo(gr * 0.17, -gr * 0.24);
      ctx.lineTo(gr * 0.17, gr * 0.10);
      ctx.lineTo(-gr * 0.17, gr * 0.10);
      ctx.lineTo(-gr * 0.17, -gr * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = Math.max(1.6, gr * 0.18);
      ctx.strokeStyle = '#fffdf4'; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-gr * 0.34, gr * 0.14); ctx.lineTo(gr * 0.34, gr * 0.14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, gr * 0.14); ctx.lineTo(0, gr * 0.44); ctx.stroke();
      ctx.fillStyle = '#fffdf4';
      ctx.beginPath(); ctx.arc(0, gr * 0.48, Math.max(1.2, gr * 0.12), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  function drawGroupBadges() {
    if (!prepLay) return;
    var plans = getPlans();
    for (var gi = 0; gi < prepLay.groups.length; gi++) {
      var G = prepLay.groups[gi];
      var col = GROUP_COLORS[gi % GROUP_COLORS.length];
      var sel = gi === selGroup;
      var isMove = plans[gi] && plans[gi].order === 'move';
      var bx = G.badge.x, by = G.badge.y;
      var rr = G.badge.r * (sel ? 1.14 : 1);
      var activeDrag = !!(pathDraw && pathDraw.group === gi && pathDraw.raw && pathDraw.raw.length > 1);
      ctx.save();
      if (G.empty) ctx.globalAlpha = 0.66;
      ctx.shadowColor = 'rgba(40,30,12,0.35)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
      ctx.beginPath(); ctx.arc(bx, by, rr, 0, Math.PI * 2);
      ctx.fillStyle = G.empty ? '#b9ae94' : col; ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.lineWidth = sel ? 3 : 2; ctx.strokeStyle = sel ? '#fffdf4' : 'rgba(255,253,244,0.85)'; ctx.stroke();
      if (sel) { ctx.beginPath(); ctx.arc(bx, by, rr + 4.5, 0, Math.PI * 2); ctx.strokeStyle = '#b0832f'; ctx.lineWidth = 2; ctx.stroke(); }
      if (activeDrag) { ctx.beginPath(); ctx.arc(bx, by, rr + 8, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,244,200,0.9)'; ctx.lineWidth = 2.5; ctx.stroke(); }
      ctx.fillStyle = '#fffdf4';
      ctx.font = '800 ' + Math.round(rr * 1.16) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(gi + 1), bx, by + 0.5);
      ctx.restore();
      // 모드 글리프(검 = 어택땅 / → = 무브) — 배지 오른쪽 위 모서리에 붙인다(병사 무리 반대쪽)
      glyphR = Math.max(8.5, rr * 0.60);
      drawModeGlyph(bx + rr * 0.86, by - rr * 0.86, glyphR, isMove, isMove ? '#2e7a6e' : '#3b4f86');
    }
  }
  /* 전투 중 그룹 번호 배지(살아 있는 병사 무리 위쪽 — 적 쪽) + 모드 글리프 */
  function drawBattleBadges() {
    if (!battle || !battle.groups) return;
    var bR = Math.max(9, view.scale * 0.44);
    for (var k = 0; k < battle.groups.length; k++) {
      var g = battle.groups[k];
      if (g.team !== 'player') continue;
      var sx = 0, sy = 0, c = 0, topY = Infinity;
      for (var i = 0; i < g.units.length; i++) {
        var u = g.units[i];
        if (!u.alive) continue;
        sx += u.x; sy += u.y; c++;
        if (u.y < topY) topY = u.y;
      }
      if (!c) continue;
      var ax = sx / c, ay = Math.max(0.3, Math.min(sy / c, topY) - 0.92);
      var bx = PX(ax), by = PY(ay);
      var col = GROUP_COLORS[g.index % GROUP_COLORS.length];
      ctx.save();
      ctx.globalAlpha = 0.94;
      ctx.beginPath(); ctx.arc(bx, by, bR, 0, Math.PI * 2);
      ctx.fillStyle = col; ctx.fill();
      ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,253,244,0.9)'; ctx.stroke();
      ctx.fillStyle = '#fffdf4';
      ctx.font = '800 ' + Math.round(bR * 1.15) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(g.index + 1), bx, by + 0.5);
      ctx.restore();
      drawModeGlyph(bx - bR * 0.92, by + bR * 0.62, Math.max(6.5, bR * 0.62), g.order === 'move', g.order === 'move' ? '#2e7a6e' : (g.order === 'free' ? '#a2483a' : '#3b4f86'));
    }
  }

  /* ───────────────────────── 그리기: 치비 캐릭터 ───────────────────────── */
  function chibiPalette(u) {
    var gi = (u.groupIndex || 0) % GROUP_COLORS.length;
    if (u.team === 'enemy') {
      if (u.type === 'cavalry') return { main: '#a2483a', dark: '#68281f', hi: '#d08a7a', metal: '#8a3a2e', metalHi: '#c47a6a', pants: '#4e211a', trim: '#d9b06a', sash: '#7e3328', horse: '#8f5a44', horseDark: '#5c3527', horseHi: '#c08a6a', mane: '#3a2418' };
      if (u.type === 'archer') return { main: '#9a5a2e', dark: '#5a3116', hi: '#d9a066', metal: '#8a5a36', metalHi: '#c7966a', pants: '#4a2e1c', trim: '#e0b06a', sash: '#7a4420' };
      /* v11 새 병과 — 적군은 붉은 계열로 통일하되 병과별 명도·금속색을 달리한다 */
      if (u.type === 'shield') return { main: '#8f4a3f', dark: '#54241d', hi: '#d49182', metal: '#9a5c50', metalHi: '#e0b0a4', pants: '#4a221a', trim: '#d9b06a', sash: '#7e3328' };
      if (u.type === 'mace') return { main: '#7e4234', dark: '#47201a', hi: '#c98d7a', metal: '#6a564d', metalHi: '#b9a79c', pants: '#3e1c16', trim: '#e0b06a', sash: '#7e3328' };
      if (u.type === 'spear') return { main: '#82563a', dark: '#492a1a', hi: '#cf9e7c', metal: '#7a5c48', metalHi: '#cfae96', pants: '#3e2314', trim: '#e0b06a', sash: '#7e3328' };
      return { main: '#a2483a', dark: '#68281f', hi: '#d08a7a', metal: '#8a3a2e', metalHi: '#c47a6a', pants: '#4e211a', trim: '#d9b06a', sash: '#7e3328' };
    }
    if (u.type === 'cavalry') return { main: GROUP_COLORS[gi], dark: '#20283f', hi: GROUP_SOFT[gi], metal: GROUP_COLORS[gi], metalHi: GROUP_SOFT[gi], pants: '#2c3350', trim: '#e6c36a', sash: GROUP_COLORS[gi], horse: '#b07a45', horseDark: '#6d4726', horseHi: '#e0b07a', mane: '#4a2f1a' };
    if (u.type === 'archer') return { main: '#3f9a7a', dark: '#1f5a45', hi: '#8fe0c0', metal: '#2f7d63', metalHi: '#7fd0b2', pants: '#25503f', trim: '#e8d59a', sash: GROUP_COLORS[gi] };
    /* v11: 방패병 = 강철청 · 철퇴병 = 철흑/청동 · 창병 = 청록 — 실루엣과 색이 뚜렷이 다르다 */
    if (u.type === 'shield') return { main: '#3f6f96', dark: '#1e364a', hi: '#9fc8e6', metal: '#8fa8ba', metalHi: '#d6e6f2', pants: '#23384a', trim: '#e6c36a', sash: GROUP_COLORS[gi] };
    if (u.type === 'mace') return { main: '#6b5840', dark: '#36291b', hi: '#b79a6e', metal: '#6f6a64', metalHi: '#c8c2b8', pants: '#352b20', trim: '#e6c36a', sash: GROUP_COLORS[gi] };
    if (u.type === 'spear') return { main: '#3f7f5a', dark: '#1d4430', hi: '#8fd0a8', metal: '#5f7f68', metalHi: '#b2dcc4', pants: '#204232', trim: '#e6c36a', sash: GROUP_COLORS[gi] };
    return { main: GROUP_COLORS[gi], dark: '#20283f', hi: GROUP_SOFT[gi], metal: GROUP_COLORS[gi], metalHi: GROUP_SOFT[gi], pants: '#2c3350', trim: '#e6c36a', sash: GROUP_COLORS[gi] };
  }

  /* v11: 병과별 위쪽 최대 높이(r 배수) — 준비 화면 배치·별 핍·체력 바 위치에 함께 쓴다 */
  function unitTopExt(type, sideMode) {
    if (type === 'cavalry') return sideMode ? 2.95 : 3.22;
    if (type === 'spear') return 3.24;
    if (type === 'mace') return 3.08;
    if (type === 'shield') return 2.52;
    if (type === 'archer') return sideMode ? 2.55 : 2.42;
    return sideMode ? 2.55 : 2.56;
  }
  function drawStarShape(c, x, y, R, r, fill, stroke) {
    c.save();
    c.beginPath();
    for (var k = 0; k < 10; k++) {
      var ang = -Math.PI / 2 + k * Math.PI / 5;
      var rad = (k % 2) ? r : R;
      var sx = x + Math.cos(ang) * rad, sy = y + Math.sin(ang) * rad;
      if (k === 0) c.moveTo(sx, sy); else c.lineTo(sx, sy);
    }
    c.closePath();
    c.fillStyle = fill; c.fill();
    c.lineWidth = Math.max(1, R * 0.22); c.strokeStyle = stroke; c.lineJoin = 'round'; c.stroke();
    c.restore();
  }
  /* v11: 황금 별 핍 — 2★은 ★★, 3★은 ★★★ */
  function drawStarPips(c, cx, cy, star, size) {
    if (!star || star < 2) return;
    var n = star === 3 ? 3 : 2;
    var gap = size * 1.14;
    var startX = cx - (n - 1) * gap / 2;
    for (var i = 0; i < n; i++) drawStarShape(c, startX + i * gap, cy, size * 0.5, size * 0.22, '#f6cf62', '#6b4c14');
  }

  /* v14: 수풀 은신 배지 — 초록 원 안 잎사귀 (상태 표시는 글자 없이 여기·초록) */
  function drawStealthBadge(c, px, py, r, isCav) {
    var bxx = px + r * (isCav ? 1.35 : 1.05), byy = py - r * (isCav ? 2.65 : 2.22);
    var br = Math.max(4.6, r * 0.62);
    c.save();
    c.beginPath(); c.arc(bxx, byy, br, 0, Math.PI * 2);
    c.fillStyle = '#2f6b3a'; c.fill();
    c.strokeStyle = '#e6f2dc'; c.lineWidth = 1; c.stroke();
    c.translate(bxx, byy); c.rotate(-0.6);
    c.beginPath();
    c.moveTo(-br * 0.5, 0);
    c.quadraticCurveTo(0, -br * 0.62, br * 0.55, 0);
    c.quadraticCurveTo(0, br * 0.62, -br * 0.5, 0);
    c.closePath();
    c.fillStyle = '#dff3d0'; c.fill();
    c.strokeStyle = '#2f6b3a'; c.lineWidth = Math.max(0.6, br * 0.12);
    c.beginPath(); c.moveTo(-br * 0.42, 0); c.lineTo(br * 0.42, 0); c.stroke();
    c.restore();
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
    var isShield = u.type === 'shield', isMace = u.type === 'mace', isSpear = u.type === 'spear';
    var isNewFoot = isShield || isMace || isSpear;
    var star = (Z.clampStar ? Z.clampStar(u.star || 1) : (u.star || 1));
    var starScale = 1 + 0.10 * (star - 1);   // v11: 2★ ×1.10 · 3★ ×1.20 (약간 큰 몸집)

    var px = (V.ox || 0) + u.x * (V.sx != null ? V.sx : sc);
    var py = (V.oy != null ? V.oy : (V.padTop || 0)) + u.y * (V.sy != null ? V.sy : sc) + r * 0.42;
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
    var fm = facingInfo(u.facing);
    var sideMode = fm.side;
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
    c.globalAlpha = isDead ? Math.max(0, fade) : (opts.dim ? 0.28 : 1) * (opts.stealthed ? (opts.ghost ? 0.44 : 0.52) : 1);
    c.translate(px, py);
    if (rot) c.rotate(rot);
    /* v8: 위·아래를 보는 병사는 좌우 대칭(뒷모습/앞모습)으로 그리고, 대각으로 움직일 때는
     * 진행 방향의 좌우 성분(lean)만큼 살짝 기울인다 — 항상 옆모습으로 굳지 않는다. */
    if (!sideMode) c.rotate(fm.lean * 0.12);
    c.scale((sideMode ? fm.flip : 1) * scale * starScale, scale * starScale);

    // v11: 2★·3★은 살짝 큰 몸집 + 은은한 황금빛 광채
    if (!isDead && star >= 2) {
      c.save();
      c.globalAlpha = star === 3 ? 0.24 : 0.12;
      c.fillStyle = '#f6cf62';
      c.beginPath(); c.ellipse(0, -1.15 * r, r * (isCav ? 1.25 : 0.95), r * 1.5, 0, 0, Math.PI * 2); c.fill();
      c.restore();
    }

    // 발밑 그림자
    c.fillStyle = 'rgba(56,42,22,0.20)';
    c.beginPath(); c.ellipse(0, isCav ? -0.04 * r : 0, isCav ? r * 1.02 : r * 0.82, r * 0.25, 0, 0, Math.PI * 2); c.fill();

    // v14: 불타는 수풀 위 — 주황빛 불길 감쌈
    if (!isDead && opts.burning) {
      c.save();
      c.globalAlpha = 0.30 + 0.10 * Math.sin(t * 11 + (u.id || 1));
      c.fillStyle = '#ff8a2a';
      c.beginPath(); c.ellipse(0, -r * 1.1, r * (isCav ? 1.3 : 1.02), r * 1.45, 0, 0, Math.PI * 2); c.fill();
      c.restore();
    }

    var vo = { t: t, walk: walk, moving: moving, sp: sp, id: u.id || 1, flash: flash, dead: isDead, happy: !!opts.happy };
    if (isCav) {
      // ── 기병: 치비 말 + 기수 (전용 렌더러) ──
      if (sideMode) drawCavalryBody(c, r, pal, vo);
      else drawCavalryVertical(c, r, pal, vo, fm.view);
    } else if (!sideMode) {
      drawFootVertical(c, r, pal, vo, fm.view, u.type);
    } else if (isNewFoot) {
      // v11 새 병과는 옆으로 움직일 때도 위/아래 시선 그림(아군=뒷모습·적=앞모습)을 유지한다
      drawFootVertical(c, r, pal, vo, u.team === 'enemy' ? 'down' : 'up', u.type);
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

    var topExtEnd = unitTopExt(u.type, sideMode);
    var pipSize = Math.max(6, r * 0.72);
    if (isDead || opts.hp === false) {
      if (!isDead && star >= 2 && !opts.noStars) {
        drawStarPips(c, px, py - r * topExtEnd * starScale - pipSize * 0.72, star, pipSize);
      }
      if (!isDead && opts.badges && terr) drawTerrainBadge(c, px, py, r, terr, isCav);
      if (!isDead && opts.stealthed) drawStealthBadge(c, px, py, r, isCav);
      return;
    }

    // 체력 바
    var bw = Math.max(12, sc * 0.56), bh = Math.max(2.4, sc * 0.095);
    var barTop = isCav ? (sideMode ? 2.95 : 3.22)
      : (isShield ? 2.62 : (isMace ? 3.12 : (isSpear ? 3.34 : (sideMode ? 2.55 : 2.86))));
    var bx2 = px - bw / 2, by2 = py - r * barTop * starScale - bh - 3;
    roundRect(c, bx2 - 0.5, by2 - 0.5, bw + 1, bh + 1, bh / 2 + 0.5);
    c.fillStyle = 'rgba(46,36,22,0.5)'; c.fill();
    var ratio = Math.max(0, Math.min(1, u.hp / u.maxHp));
    if (ratio > 0) {
      roundRect(c, bx2, by2, Math.max(1, bw * ratio), bh, bh / 2);
      var barCol = u.team === 'player'
        ? (u.type === 'archer' ? '#4aa88a' : u.type === 'cavalry' ? '#9a74c2' : u.type === 'shield' ? '#6f9fc8' : u.type === 'mace' ? '#b38a4a' : u.type === 'spear' ? '#4a9a6a' : '#5f7fc4')
        : '#c7614f';
      c.fillStyle = barCol;
      c.fill();
    }
    if (star >= 2 && !opts.noStars) drawStarPips(c, px, by2 - pipSize * 0.72, star, pipSize);
    if (opts.badges && terr) drawTerrainBadge(c, px, py, r, terr, isCav);
    if (opts.stealthed) drawStealthBadge(c, px, py, r, isCav);
  }

  /* ───────────────────────── v8: 위/아래 시선 렌더러 (아군=위·뒷모습, 적군=아래·앞모습) ─────────────────────────
   *  facing 각도(0=오른쪽, π/2=아래, -π/2=위)로 시선을 정한다.
   *  · 세로 성분이 뚜렷하면 'up'(뒷모습: 얼굴 없음, 등·망토, 창·활·화살이 위로) / 'down'(앞모습: 얼굴, 창·활·화살이 아래로)
   *  · 대각 이동이면 lean(좌우 성분)만큼 살짝 기울이고, 옆으로만 움직일 때만 옛 옆모습 렌더러를 쓴다. */
  function facingInfo(facing) {
    var f = (typeof facing === 'number' && isFinite(facing)) ? facing : -Math.PI / 2;
    var cx = Math.cos(f), sy = Math.sin(f);
    if (Math.abs(sy) >= Math.abs(cx) * 0.72) {
      return { view: sy < 0 ? 'up' : 'down', lean: cx, flip: cx < 0 ? -1 : 1, side: false };
    }
    return { view: cx < 0 ? 'left' : 'right', lean: 0, flip: cx < 0 ? -1 : 1, side: true };
  }
  function drawVerticalEye(c, ex, ey, mode, r) {
    if (mode === 'hit') {
      c.strokeStyle = '#2b2320'; c.lineWidth = Math.max(1.2, r * 0.10); c.lineCap = 'round';
      var a = 0.10 * r;
      c.beginPath(); c.moveTo(ex - a, ey - a); c.lineTo(ex + a, ey + a); c.moveTo(ex + a, ey - a); c.lineTo(ex - a, ey + a); c.stroke();
    } else if (mode === 'happy') {
      c.strokeStyle = '#2b2320'; c.lineWidth = Math.max(1.3, r * 0.11); c.lineCap = 'round';
      c.beginPath(); c.arc(ex, ey + 0.05 * r, 0.12 * r, Math.PI * 1.10, Math.PI * 1.90); c.stroke();
    } else {
      c.fillStyle = '#2b2320';
      c.beginPath(); c.ellipse(ex, ey, 0.085 * r, 0.125 * r, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.95)';
      c.beginPath(); c.arc(ex + 0.03 * r, ey - 0.045 * r, 0.038 * r, 0, Math.PI * 2); c.fill();
    }
  }
  /* v11 철퇴병 무기 머리 — 둥근 쇠머리 + 사방 못(플랜지) + 청동 띠 */
  function drawMaceHead(c, r, pal, cx, cy) {
    c.save();
    c.translate(cx, cy);
    for (var k = 0; k < 4; k++) {
      c.save();
      c.rotate(k * Math.PI / 2);
      c.beginPath(); c.moveTo(0, -r * 0.60); c.lineTo(r * 0.15, -r * 0.26); c.lineTo(-r * 0.15, -r * 0.26); c.closePath();
      c.fillStyle = pal.metalHi; c.fill();
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.7, r * 0.06); c.stroke();
      c.restore();
    }
    c.beginPath(); c.arc(0, 0, r * 0.35, 0, Math.PI * 2);
    c.fillStyle = pal.metal; c.fill();
    c.strokeStyle = pal.dark; c.lineWidth = Math.max(1.0, r * 0.09); c.stroke();
    c.fillStyle = pal.metalHi;
    c.beginPath(); c.arc(-r * 0.10, -r * 0.10, r * 0.12, 0, Math.PI * 2); c.fill();
    c.strokeStyle = pal.trim; c.lineWidth = Math.max(0.8, r * 0.07);
    c.beginPath(); c.moveTo(-r * 0.30, 0); c.lineTo(r * 0.30, 0); c.stroke();
    c.restore();
  }

  /* 보병·궁수 — dir 'up' 이면 뒷모습(위를 향해 창·활), 'down' 이면 앞모습(아래를 향해 창·활) */
  function drawFootVertical(c, r, pal, o, dir, typeId) {
    var isArch = typeId === 'archer';
    var up = dir === 'up';
    var walk = o.walk, moving = o.moving, sp = o.sp;
    var sw = Math.sin(walk) * (moving ? 0.22 : 0.03) * r;
    var liftA = moving ? Math.max(0, Math.cos(walk)) * 0.13 * r : 0;
    var liftB = moving ? Math.max(0, -Math.cos(walk)) * 0.13 * r : 0;
    c.lineCap = 'round'; c.lineJoin = 'round';

    // ── 다리 + 신발 (정면/뒷면은 좌우 두 다리) ──
    c.strokeStyle = pal.pants; c.lineWidth = Math.max(1.6, r * 0.30);
    c.beginPath(); c.moveTo(-0.22 * r, -0.54 * r); c.lineTo(-0.22 * r, -0.09 * r - liftA); c.stroke();
    c.beginPath(); c.moveTo(0.22 * r, -0.54 * r); c.lineTo(0.22 * r, -0.09 * r - liftB); c.stroke();
    c.fillStyle = pal.dark;
    c.beginPath(); c.ellipse(-0.22 * r, -0.05 * r - liftA, r * 0.19, r * 0.11, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(0.22 * r, -0.05 * r - liftB, r * 0.19, r * 0.11, 0, 0, Math.PI * 2); c.fill();

    // ── 몸통: 위를 보면 등·망토, 아래를 보면 갑옷 앞면 ──
    if (up) {
      c.beginPath();
      c.moveTo(-0.42 * r, -1.16 * r);
      c.quadraticCurveTo(-0.64 * r, -0.74 * r, -0.50 * r, -0.34 * r);
      c.lineTo(0.50 * r, -0.34 * r);
      c.quadraticCurveTo(0.64 * r, -0.74 * r, 0.42 * r, -1.16 * r);
      c.closePath();
      c.fillStyle = isArch ? pal.dark : pal.main; c.fill();
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.9, r * 0.09); c.stroke();
      // 등 가운데 선 + 어깨 하이라이트
      c.strokeStyle = pal.hi; c.lineWidth = Math.max(0.8, r * 0.07); c.globalAlpha *= 0.8;
      c.beginPath(); c.moveTo(0, -1.06 * r); c.lineTo(0, -0.40 * r); c.stroke(); c.globalAlpha /= 0.8;
      // 허리띠
      c.fillStyle = pal.trim; c.fillRect(-0.46 * r, -0.64 * r, 0.92 * r, 0.11 * r);
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.6, r * 0.05);
      c.strokeRect(-0.46 * r, -0.64 * r, 0.92 * r, 0.11 * r);
      // 어깨 견갑
      c.fillStyle = pal.metal;
      c.beginPath(); c.ellipse(-0.46 * r, -1.06 * r, 0.16 * r, 0.13 * r, 0, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(0.46 * r, -1.06 * r, 0.16 * r, 0.13 * r, 0, 0, Math.PI * 2); c.fill();
    } else {
      roundRect(c, -0.50 * r, -1.18 * r, 1.00 * r, 0.78 * r, 0.30 * r);
      c.fillStyle = pal.main; c.fill();
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(1.1, r * 0.11); c.stroke();
      // 가슴 판
      roundRect(c, -0.26 * r, -1.08 * r, 0.52 * r, 0.30 * r, 0.10 * r);
      c.fillStyle = pal.hi; c.globalAlpha *= 0.7; c.fill(); c.globalAlpha /= 0.7;
      // 띠
      c.fillStyle = pal.trim; c.fillRect(-0.48 * r, -0.64 * r, 0.96 * r, 0.12 * r);
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.6, r * 0.05);
      c.strokeRect(-0.48 * r, -0.64 * r, 0.96 * r, 0.12 * r);
      // 어깨 견갑
      c.fillStyle = pal.metal;
      c.beginPath(); c.ellipse(-0.48 * r, -1.06 * r, 0.17 * r, 0.14 * r, 0, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(0.48 * r, -1.06 * r, 0.17 * r, 0.14 * r, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.7, r * 0.06);
      c.beginPath(); c.ellipse(-0.48 * r, -1.06 * r, 0.17 * r, 0.14 * r, 0, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.ellipse(0.48 * r, -1.06 * r, 0.17 * r, 0.14 * r, 0, 0, Math.PI * 2); c.stroke();
    }

    // ── v11 철퇴병: 큼직한 어깨 견갑(양쪽) + 리벳 ──
    if (typeId === 'mace') {
      c.fillStyle = pal.metal;
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.9, r * 0.08);
      c.beginPath(); c.ellipse(-0.52 * r, -1.08 * r, 0.26 * r, 0.19 * r, 0.16, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.ellipse(0.52 * r, -1.08 * r, 0.26 * r, 0.19 * r, -0.16, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = pal.metalHi;
      c.beginPath(); c.arc(-0.54 * r, -1.11 * r, 0.06 * r, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(0.54 * r, -1.11 * r, 0.06 * r, 0, Math.PI * 2); c.fill();
      // 어깨 가시(작은 삼각 못)
      c.fillStyle = pal.trim;
      c.beginPath(); c.moveTo(-0.74 * r, -1.14 * r); c.lineTo(-0.88 * r, -1.22 * r); c.lineTo(-0.70 * r, -1.02 * r); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(0.74 * r, -1.14 * r); c.lineTo(0.88 * r, -1.22 * r); c.lineTo(0.70 * r, -1.02 * r); c.closePath(); c.fill();
    }

    // ── v11 방패병: 넓은 직사각 기둥방패 (뒷모습=등에 맴 · 앞모습=앞 왼쪽에 세움) ──
    if (typeId === 'shield') {
      var shieldPulse = (sp >= 0) ? Math.sin(Math.min(1, sp / 0.5) * Math.PI) * 0.16 * r : 0;
      if (up) {
        var tw = 1.42 * r, th = 1.18 * r, tx0 = -tw / 2, ty0 = -1.38 * r - shieldPulse;
        roundRect(c, tx0, ty0, tw, th, 0.16 * r);
        c.fillStyle = pal.metalHi; c.fill();
        c.strokeStyle = pal.dark; c.lineWidth = Math.max(1.2, r * 0.12); c.stroke();
        roundRect(c, tx0 + 0.13 * r, ty0 + 0.12 * r, tw - 0.26 * r, th - 0.24 * r, 0.10 * r);
        c.fillStyle = pal.main; c.fill();
        c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.8, r * 0.07); c.stroke();
        c.fillStyle = pal.trim; c.fillRect(-0.11 * r, ty0 + 0.10 * r, 0.22 * r, th - 0.20 * r);
        c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.5, r * 0.05); c.strokeRect(-0.11 * r, ty0 + 0.10 * r, 0.22 * r, th - 0.20 * r);
        c.beginPath(); c.arc(0, ty0 + th / 2, 0.15 * r, 0, Math.PI * 2); c.fillStyle = pal.metalHi; c.fill(); c.strokeStyle = pal.dark; c.stroke();
        // 네 귀퉁이 리벳
        c.fillStyle = pal.trim;
        c.beginPath(); c.arc(tx0 + 0.22 * r, ty0 + 0.22 * r, 0.05 * r, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.arc(tx0 + tw - 0.22 * r, ty0 + 0.22 * r, 0.05 * r, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.arc(tx0 + 0.22 * r, ty0 + th - 0.22 * r, 0.05 * r, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.arc(tx0 + tw - 0.22 * r, ty0 + th - 0.22 * r, 0.05 * r, 0, Math.PI * 2); c.fill();
      } else {
        var tw2 = 0.86 * r, th2 = 1.32 * r, tx1 = -0.94 * r, ty1 = -1.50 * r + shieldPulse;
        roundRect(c, tx1, ty1, tw2, th2, 0.14 * r);
        c.fillStyle = pal.metalHi; c.fill();
        c.strokeStyle = pal.dark; c.lineWidth = Math.max(1.2, r * 0.12); c.stroke();
        roundRect(c, tx1 + 0.10 * r, ty1 + 0.10 * r, tw2 - 0.20 * r, th2 - 0.20 * r, 0.09 * r);
        c.fillStyle = pal.main; c.fill();
        c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.8, r * 0.07); c.stroke();
        c.fillStyle = pal.trim; c.fillRect(tx1 + tw2 / 2 - 0.09 * r, ty1 + 0.10 * r, 0.18 * r, th2 - 0.20 * r);
        c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.5, r * 0.05); c.strokeRect(tx1 + tw2 / 2 - 0.09 * r, ty1 + 0.10 * r, 0.18 * r, th2 - 0.20 * r);
        c.beginPath(); c.arc(tx1 + tw2 / 2, ty1 + th2 / 2, 0.14 * r, 0, Math.PI * 2); c.fillStyle = pal.metalHi; c.fill(); c.strokeStyle = pal.dark; c.stroke();
        // 잡은 손 (방패 오른쪽 위 가장자리)
        c.fillStyle = SKIN;
        c.beginPath(); c.arc(tx1 + tw2 - 0.03 * r, ty1 + th2 * 0.40, 0.15 * r, 0, Math.PI * 2); c.fill();
        c.strokeStyle = SKIN_LINE; c.lineWidth = Math.max(0.8, r * 0.07); c.stroke();
      }
    }

    // ── 방패 (보병) — 위를 보면 왼쪽 옆구리, 아래를 보면 앞 왼쪽에 든다 ──
    if (typeId === 'infantry') {
      var shX = up ? -0.50 * r : -0.44 * r, shY = up ? -0.80 * r : -0.78 * r, shR = 0.34 * r;
      c.beginPath(); c.arc(shX, shY, shR, 0, Math.PI * 2);
      c.fillStyle = pal.metalHi; c.fill();
      c.lineWidth = Math.max(1, r * 0.11); c.strokeStyle = pal.dark; c.stroke();
      c.beginPath(); c.arc(shX, shY, shR * 0.34, 0, Math.PI * 2);
      c.fillStyle = pal.trim; c.fill();
    }

    // ── 머리 ──
    var hy = -1.62 * r, hr = 0.60 * r;
    if (up) {
      // 뒷모습 — 얼굴 없음: 목덜미 + 투구/두건 뒤통수
      c.fillStyle = SKIN;
      roundRect(c, -0.17 * r, hy + hr * 0.60, 0.34 * r, 0.20 * r, 0.08 * r); c.fill();
      c.beginPath(); c.arc(0, hy, hr, 0, Math.PI * 2);
      c.fillStyle = isArch ? pal.main : pal.metal; c.fill();
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(1, r * 0.10); c.stroke();
      if (isArch) {
        // 두건 매듭 꼬리 + 깃털
        c.fillStyle = pal.main;
        c.beginPath(); c.moveTo(0.00 * r, hy + hr * 0.50); c.quadraticCurveTo(0.36 * r, hy + hr * 1.02, 0.18 * r, hy + hr * 1.34);
        c.quadraticCurveTo(-0.02 * r, hy + hr * 1.02, -0.10 * r, hy + hr * 0.58); c.closePath(); c.fill();
        c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.8, r * 0.07); c.stroke();
        c.strokeStyle = pal.hi; c.lineWidth = Math.max(1, r * 0.11);
        c.beginPath(); c.arc(0, hy, hr * 0.80, Math.PI * 1.15, Math.PI * 1.55); c.stroke();
        c.strokeStyle = pal.trim; c.lineWidth = Math.max(1, r * 0.09);
        c.beginPath(); c.moveTo(0.52 * r, hy - hr * 0.96); c.lineTo(0.80 * r, hy - hr * 1.26); c.stroke();
      } else {
        // 투구 뒤통수: 챙 뒤쪽 + 세로 능선 + 꼭지
        c.fillStyle = pal.metalHi;
        roundRect(c, -0.20 * r, hy - hr * 1.04, 0.40 * r, 0.13 * r, 0.06 * r); c.fill();
        c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.7, r * 0.06); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = Math.max(0.9, r * 0.09);
        c.beginPath(); c.arc(0, hy, hr * 0.72, Math.PI * 1.2, Math.PI * 1.5); c.stroke();
        c.fillStyle = pal.trim;
        c.beginPath(); c.ellipse(0, hy - hr * 1.16, 0.09 * r, 0.12 * r, 0, 0, Math.PI * 2); c.fill();
      }
    } else {
      // 앞모습 — 얼굴 + 눈
      c.beginPath(); c.arc(0, hy, hr, 0, Math.PI * 2);
      c.fillStyle = SKIN; c.fill();
      c.lineWidth = Math.max(1, r * 0.10); c.strokeStyle = SKIN_LINE; c.stroke();
      c.fillStyle = 'rgba(240,128,118,0.36)';
      c.beginPath(); c.ellipse(-0.34 * r, hy + 0.16 * r, 0.10 * r, 0.06 * r, 0, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(0.34 * r, hy + 0.16 * r, 0.10 * r, 0.06 * r, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = SKIN_LINE; c.lineWidth = Math.max(0.9, r * 0.07);
      c.beginPath(); c.arc(0, hy + 0.20 * r, 0.08 * r, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
      var eyeMode = o.dead ? 'happy' : (o.flash > 0.02 ? 'hit' : (o.happy ? 'happy' : 'normal'));
      drawVerticalEye(c, -0.22 * r, hy - 0.02 * r, eyeMode, r);
      drawVerticalEye(c, 0.22 * r, hy - 0.02 * r, eyeMode, r);
      if (isArch) {
        c.fillStyle = pal.main;
        c.beginPath(); c.arc(0, hy - 0.04 * r, hr * 1.06, Math.PI * 1.02, Math.PI * 1.98); c.closePath(); c.fill();
        c.strokeStyle = pal.dark; c.lineWidth = Math.max(1, r * 0.10); c.stroke();
        c.strokeStyle = pal.hi; c.lineWidth = Math.max(1, r * 0.11);
        c.beginPath(); c.arc(0, hy - 0.04 * r, hr * 0.82, Math.PI * 1.18, Math.PI * 1.5); c.stroke();
        c.strokeStyle = pal.trim; c.lineWidth = Math.max(1, r * 0.09);
        c.beginPath(); c.moveTo(0.50 * r, hy - hr * 0.9); c.lineTo(0.76 * r, hy - hr * 1.24); c.stroke();
      } else {
        c.fillStyle = pal.metal;
        c.beginPath(); c.arc(0, hy - 0.05 * r, hr * 1.10, Math.PI * 1.0, Math.PI * 2.0); c.closePath(); c.fill();
        c.strokeStyle = pal.dark; c.lineWidth = Math.max(1, r * 0.10); c.stroke();
        // 이마 챙
        c.fillStyle = pal.metalHi;
        roundRect(c, -hr * 1.08, hy - 0.24 * r, hr * 2.16, 0.15 * r, 0.07 * r); c.fill();
        c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.8, r * 0.06); c.stroke();
        // 볼 가리개
        c.fillStyle = pal.metal;
        roundRect(c, -hr * 1.04, hy - 0.10 * r, 0.22 * r, 0.52 * r, 0.09 * r); c.fill();
        roundRect(c, hr * 1.04 - 0.22 * r, hy - 0.10 * r, 0.22 * r, 0.52 * r, 0.09 * r); c.fill();
        c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.7, r * 0.06); c.stroke();
        c.fillStyle = pal.trim;
        c.beginPath(); c.ellipse(0, hy - hr * 1.22, 0.10 * r, 0.13 * r, 0, 0, Math.PI * 2); c.fill();
      }
    }

    // ── v11 새 병과 투구 장식 ──
    if (typeId === 'shield' || typeId === 'mace') {
      // 튼튼한 투구 — 세로 능선 + 위쪽 장식 띠 (앞·뒤 모두)
      c.strokeStyle = pal.metalHi; c.lineWidth = Math.max(1.3, r * 0.12); c.lineCap = 'round';
      c.beginPath(); c.moveTo(0, hy - hr * 1.04); c.lineTo(0, hy - hr * 0.22); c.stroke();
      c.fillStyle = pal.trim;
      roundRect(c, -0.17 * r, hy - hr * 1.38, 0.34 * r, 0.16 * r, 0.05 * r); c.fill();
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.6, r * 0.05); c.stroke();
    }
    if (typeId === 'shield') {
      // 방패병 — 두꺼운 볼 가리개
      c.fillStyle = pal.metal; c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.7, r * 0.06);
      roundRect(c, -hr * 1.12, hy - 0.08 * r, 0.26 * r, 0.58 * r, 0.09 * r); c.fill(); c.stroke();
      roundRect(c, hr * 1.12 - 0.26 * r, hy - 0.08 * r, 0.26 * r, 0.58 * r, 0.09 * r); c.fill(); c.stroke();
    }
    if (typeId === 'spear') {
      // 창병 — 깃 장식(청록 깃발) + 뾰족한 챙
      c.fillStyle = pal.trim; c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.7, r * 0.06);
      c.beginPath();
      c.moveTo(0.0, hy - hr * 1.12);
      c.quadraticCurveTo(0.62 * r, hy - hr * 1.74, 0.38 * r, hy - hr * 2.02);
      c.quadraticCurveTo(0.16 * r, hy - hr * 1.58, -0.08 * r, hy - hr * 1.28);
      c.closePath(); c.fill(); c.stroke();
    }

    // ── 무기 (마지막에 — 얼굴을 가리지 않게) ──
    if (!o.dead) {
      var ext = 0;
      if (sp >= 0) {
        if (sp < 0.22) ext = -0.42 * (sp / 0.22);
        else if (sp < 0.5) ext = -0.42 + 1.5 * easeOutCubic((sp - 0.22) / 0.28);
        else ext = 1.08 * (1 - easeOutCubic(Math.min(1, (sp - 0.5) / 0.5)));
      }
      if (isArch) {
        // 활 — 위를 보면 활과 화살이 위(적 쪽)로, 아래를 보면 아래로 향한다
        var pull = 0;
        if (sp >= 0 && sp < 0.7) pull = easeOutCubic(sp / 0.7);
        var bowR = 0.56 * r;
        var bowCY = up ? -1.42 * r : -0.92 * r;
        var arcA0 = up ? Math.PI * 1.10 : Math.PI * 0.10;
        var arcA1 = up ? Math.PI * 1.90 : Math.PI * 0.90;
        c.strokeStyle = '#6b4a26'; c.lineWidth = Math.max(1.6, r * 0.15); c.lineCap = 'round';
        c.beginPath(); c.arc(0, bowCY, bowR, arcA0, arcA1); c.stroke();
        var e1x = Math.cos(arcA0) * bowR, e1y = bowCY + Math.sin(arcA0) * bowR;
        var e2x = Math.cos(arcA1) * bowR, e2y = bowCY + Math.sin(arcA1) * bowR;
        var chordY = bowCY - Math.sin(Math.PI * 0.10) * bowR;   // 두 끝을 잇는 시위 높이
        var nockY = chordY + (up ? pull * r * 0.44 : -pull * r * 0.44);
        c.strokeStyle = 'rgba(252,248,236,0.95)'; c.lineWidth = Math.max(0.9, r * 0.07);
        c.beginPath(); c.moveTo(e1x, e1y); c.lineTo(0, nockY); c.lineTo(e2x, e2y); c.stroke();
        // 화살: 위를 보면 위(적 쪽)로, 아래를 보면 아래로
        var tipY = up ? bowCY - bowR - 0.34 * r : bowCY + bowR + 0.30 * r;
        var arrowLen = Math.abs(tipY - nockY);
        c.strokeStyle = '#5b4226'; c.lineWidth = Math.max(1.2, r * 0.085);
        c.beginPath(); c.moveTo(0, nockY); c.lineTo(0, tipY); c.stroke();
        c.fillStyle = '#f3ecd8';
        c.beginPath();
        if (up) { c.moveTo(0, tipY - r * 0.20); c.lineTo(-r * 0.12, tipY + r * 0.04); c.lineTo(r * 0.12, tipY + r * 0.04); }
        else { c.moveTo(0, tipY + r * 0.18); c.lineTo(-r * 0.12, tipY - r * 0.06); c.lineTo(r * 0.12, tipY - r * 0.06); }
        c.closePath(); c.fill();
        // 손
        c.fillStyle = SKIN;
        c.beginPath(); c.arc(0.40 * r, up ? -1.12 * r : -1.20 * r, r * 0.14, 0, Math.PI * 2); c.fill();
        c.strokeStyle = SKIN_LINE; c.lineWidth = Math.max(0.8, r * 0.07); c.stroke();
      } else if (typeId === 'shield') {
        // 방패병: 별도 무기 없음 — 방패 밀치기(방패는 몸통 쪽에서 위로/아래로 밀린다)
      } else if (typeId === 'mace') {
        // 철퇴병: 긴 자루 + 못 박힌 철퇴 머리 — 위를 보면 위로, 아래를 보면 아래로
        var mx = 0.46 * r;
        if (up) {
          var mS0 = -0.72 * r, mS1 = (-2.28 - Math.max(0, ext) * 0.32) * r;
          c.strokeStyle = '#7a5a34'; c.lineWidth = Math.max(1.7, r * 0.15); c.lineCap = 'round';
          c.beginPath(); c.moveTo(mx, mS0); c.lineTo(mx, mS1); c.stroke();
          drawMaceHead(c, r, pal, mx, mS1 - 0.20 * r);
          c.fillStyle = SKIN;
          c.beginPath(); c.arc(mx - 0.02 * r, -0.86 * r, r * 0.16, 0, Math.PI * 2); c.fill();
          c.strokeStyle = SKIN_LINE; c.lineWidth = Math.max(0.8, r * 0.07); c.stroke();
        } else {
          var mD0 = -1.42 * r, mD1 = (-0.12 + Math.max(0, ext) * 0.34) * r;
          c.strokeStyle = '#7a5a34'; c.lineWidth = Math.max(1.7, r * 0.15); c.lineCap = 'round';
          c.beginPath(); c.moveTo(mx, mD0); c.lineTo(mx, mD1); c.stroke();
          drawMaceHead(c, r, pal, mx, mD1 + 0.18 * r);
          c.fillStyle = SKIN;
          c.beginPath(); c.arc(mx - 0.02 * r, -1.05 * r, r * 0.16, 0, Math.PI * 2); c.fill();
          c.strokeStyle = SKIN_LINE; c.lineWidth = Math.max(0.8, r * 0.07); c.stroke();
        }
      } else if (typeId === 'spear') {
        // 창병: 아주 긴 창 — 위를 보면 위로 길게, 아래를 보면 아래로 + 붉은 술
        var pxS = 0.46 * r;
        var b0, b1, tipS;
        if (up) { b0 = -0.50 * r; b1 = (-2.72 - Math.max(0, ext) * 0.36) * r; tipS = b1 - 0.52 * r; }
        else { b0 = -1.62 * r; b1 = (-0.26 + Math.max(0, ext) * 0.36) * r; tipS = b1 + 0.50 * r; }
        c.strokeStyle = '#6f5230'; c.lineWidth = Math.max(1.5, r * 0.12); c.lineCap = 'round';
        c.beginPath(); c.moveTo(pxS, b0); c.lineTo(pxS, b1); c.stroke();
        // 길쭉한 나뭇잎 창날
        c.fillStyle = '#f3ecd8'; c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.8, r * 0.06);
        if (up) {
          c.beginPath(); c.moveTo(pxS, tipS);
          c.quadraticCurveTo(pxS + r * 0.24, b1 - r * 0.20, pxS, b1);
          c.quadraticCurveTo(pxS - r * 0.24, b1 - r * 0.20, pxS, tipS);
          c.closePath(); c.fill(); c.stroke();
        } else {
          c.beginPath(); c.moveTo(pxS, tipS);
          c.quadraticCurveTo(pxS + r * 0.24, b1 + r * 0.20, pxS, b1);
          c.quadraticCurveTo(pxS - r * 0.24, b1 + r * 0.20, pxS, tipS);
          c.closePath(); c.fill(); c.stroke();
        }
        // 붉은 창 술
        var tasselY = up ? b1 + r * 0.16 : b1 - r * 0.16;
        c.fillStyle = '#b5493a'; c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.6, r * 0.05);
        c.beginPath(); c.moveTo(pxS - r * 0.08, tasselY); c.lineTo(pxS - r * 0.32, tasselY + (up ? r * 0.26 : -r * 0.26)); c.lineTo(pxS + r * 0.02, tasselY + (up ? r * 0.10 : -r * 0.10)); c.closePath(); c.fill(); c.stroke();
        // 손
        c.fillStyle = SKIN;
        c.beginPath(); c.arc(pxS - 0.03 * r, up ? -0.86 * r : -1.08 * r, r * 0.15, 0, Math.PI * 2); c.fill();
        c.strokeStyle = SKIN_LINE; c.lineWidth = Math.max(0.8, r * 0.07); c.stroke();
      } else {
        // 창 — 위를 보면 위로 길게, 아래를 보면 아래로
        var sx = 0.44 * r;
        var base0, base1, tipY2;
        if (up) {
          base0 = -0.72 * r; base1 = (-2.10 - Math.max(0, ext) * 0.34) * r; tipY2 = base1 - 0.42 * r;
        } else {
          base0 = -1.28 * r; base1 = (-0.02 + Math.max(0, ext) * 0.34) * r; tipY2 = base1 + 0.40 * r;
        }
        c.strokeStyle = '#7a5a34'; c.lineWidth = Math.max(1.4, r * 0.13); c.lineCap = 'round';
        c.beginPath(); c.moveTo(sx, base0); c.lineTo(sx, base1); c.stroke();
        c.fillStyle = '#f3ecd8'; c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.8, r * 0.06);
        if (up) {
          c.beginPath(); c.moveTo(sx, tipY2); c.lineTo(sx - r * 0.19, base1); c.lineTo(sx + r * 0.19, base1); c.closePath(); c.fill(); c.stroke();
        } else {
          c.beginPath(); c.moveTo(sx, tipY2); c.lineTo(sx - r * 0.19, base1); c.lineTo(sx + r * 0.19, base1); c.closePath(); c.fill(); c.stroke();
        }
        // 손
        c.fillStyle = SKIN;
        c.beginPath(); c.arc(sx - 0.02 * r, up ? -0.92 * r : -1.06 * r, r * 0.15, 0, Math.PI * 2); c.fill();
        c.strokeStyle = SKIN_LINE; c.lineWidth = Math.max(0.8, r * 0.07); c.stroke();
      }
    }
  }

  /* 기병 — dir 'up' 이면 말 뒷모습(꼬리·엉덩이·기수 등), 'down' 이면 말 앞모습(얼굴·가슴·기수 얼굴) */
  function drawCavalryVertical(c, r, pal, o, dir) {
    var up = dir === 'up';
    var walk = o.walk, moving = o.moving, sp = o.sp, t = o.t;
    var liftA = moving ? Math.max(0, Math.cos(walk)) * 0.14 * r : 0;
    var liftB = moving ? Math.max(0, -Math.cos(walk)) * 0.14 * r : 0;
    var sway = Math.sin(walk * 0.8 + 0.6) * (moving ? 0.26 : 0.10) * r;
    c.lineCap = 'round'; c.lineJoin = 'round';

    // 말 다리 (앞/뒤 좌우 두 다리)
    c.strokeStyle = pal.horseDark; c.lineWidth = Math.max(1.8, r * 0.26);
    c.beginPath(); c.moveTo(-0.44 * r, -0.66 * r); c.lineTo(-0.44 * r, -0.05 * r - liftA); c.stroke();
    c.beginPath(); c.moveTo(0.44 * r, -0.66 * r); c.lineTo(0.44 * r, -0.05 * r - liftB); c.stroke();
    c.fillStyle = pal.dark;
    c.beginPath(); c.ellipse(-0.44 * r, -0.03 * r - liftA, r * 0.16, r * 0.09, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(0.44 * r, -0.03 * r - liftB, r * 0.16, r * 0.09, 0, 0, Math.PI * 2); c.fill();

    // 말 몸통(엉덩이/가슴)
    c.beginPath(); c.ellipse(0, -0.98 * r, 0.66 * r, 0.60 * r, 0, 0, Math.PI * 2);
    c.fillStyle = pal.horse; c.fill();
    c.strokeStyle = pal.horseDark; c.lineWidth = Math.max(1.1, r * 0.10); c.stroke();

    if (up) {
      // 꼬리 (뒤통수 위로 흔들린다)
      c.strokeStyle = pal.mane; c.lineWidth = Math.max(1.8, r * 0.24);
      c.beginPath(); c.moveTo(0, -1.06 * r);
      c.quadraticCurveTo(sway * 1.4, -0.70 * r, 0.10 * r + sway, -0.28 * r); c.stroke();
      // 말 목·머리 (앞쪽 위로 살짝 보인다)
      c.strokeStyle = pal.horse; c.lineWidth = Math.max(2.0, r * 0.38);
      c.beginPath(); c.moveTo(0.10 * r, -1.44 * r); c.lineTo(0.10 * r, -1.84 * r); c.stroke();
      c.fillStyle = pal.horse;
      c.beginPath(); c.ellipse(0.10 * r, -2.02 * r, 0.25 * r, 0.30 * r, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = pal.horseDark; c.lineWidth = Math.max(0.9, r * 0.08); c.stroke();
      // 귀 두 개
      c.fillStyle = pal.horse;
      c.beginPath(); c.moveTo(-0.18 * r, -2.20 * r); c.lineTo(-0.26 * r, -2.46 * r); c.lineTo(-0.02 * r, -2.28 * r); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(0.38 * r, -2.20 * r); c.lineTo(0.46 * r, -2.46 * r); c.lineTo(0.22 * r, -2.28 * r); c.closePath(); c.fill();
      // 갈기
      c.strokeStyle = pal.mane; c.lineWidth = Math.max(1.4, r * 0.16);
      c.beginPath(); c.moveTo(-0.04 * r, -1.92 * r); c.lineTo(0.24 * r, -1.92 * r); c.stroke();
    } else {
      // 말 얼굴 (정면 — 아래를 향해 내민 얼굴)
      c.fillStyle = pal.horse;
      roundRect(c, -0.30 * r, -1.34 * r, 0.60 * r, 0.86 * r, 0.26 * r); c.fill();
      c.strokeStyle = pal.horseDark; c.lineWidth = Math.max(1.0, r * 0.09); c.stroke();
      // 콧등 하이라이트 + 콧구멍
      c.fillStyle = pal.horseHi; c.globalAlpha *= 0.55;
      roundRect(c, -0.12 * r, -1.28 * r, 0.24 * r, 0.40 * r, 0.12 * r); c.fill(); c.globalAlpha /= 0.55;
      c.fillStyle = '#3a2418';
      c.beginPath(); c.ellipse(-0.13 * r, -0.58 * r, 0.055 * r, 0.07 * r, 0, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(0.13 * r, -0.58 * r, 0.055 * r, 0.07 * r, 0, 0, Math.PI * 2); c.fill();
      // 눈
      c.fillStyle = '#2b2320';
      c.beginPath(); c.ellipse(-0.19 * r, -1.02 * r, 0.055 * r, 0.07 * r, 0, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(0.19 * r, -1.02 * r, 0.055 * r, 0.07 * r, 0, 0, Math.PI * 2); c.fill();
      // 귀 두 개
      c.fillStyle = pal.horse;
      c.beginPath(); c.moveTo(-0.24 * r, -1.32 * r); c.lineTo(-0.34 * r, -1.60 * r); c.lineTo(-0.06 * r, -1.38 * r); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(0.24 * r, -1.32 * r); c.lineTo(0.34 * r, -1.60 * r); c.lineTo(0.06 * r, -1.38 * r); c.closePath(); c.fill();
      c.strokeStyle = pal.horseDark; c.lineWidth = Math.max(0.8, r * 0.07);
      c.beginPath(); c.moveTo(-0.24 * r, -1.32 * r); c.lineTo(-0.34 * r, -1.60 * r); c.stroke();
      c.beginPath(); c.moveTo(0.24 * r, -1.32 * r); c.lineTo(0.34 * r, -1.60 * r); c.stroke();
      // 갈기
      c.strokeStyle = pal.mane; c.lineWidth = Math.max(1.6, r * 0.18);
      c.beginPath(); c.moveTo(-0.22 * r, -1.44 * r); c.quadraticCurveTo(0, -1.62 * r, 0.22 * r, -1.44 * r); c.stroke();
    }

    // 안장 천 (그룹 색)
    roundRect(c, -0.34 * r, -1.42 * r, 0.68 * r, 0.34 * r, 0.12 * r);
    c.fillStyle = pal.main; c.fill();
    c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.9, r * 0.08); c.stroke();

    // 기수
    roundRect(c, -0.30 * r, -2.06 * r, 0.60 * r, 0.62 * r, 0.24 * r);
    c.fillStyle = pal.main; c.fill();
    c.strokeStyle = pal.dark; c.lineWidth = Math.max(1.0, r * 0.09); c.stroke();
    c.fillStyle = pal.trim; c.fillRect(-0.30 * r, -1.62 * r, 0.60 * r, 0.10 * r);
    var hx = 0, hy = -2.38 * r, hr = 0.44 * r;
    if (up) {
      // 기수 뒷모습: 투구 뒤통수 (얼굴 없음)
      c.fillStyle = SKIN; roundRect(c, -0.14 * r, hy + hr * 0.62, 0.28 * r, 0.16 * r, 0.06 * r); c.fill();
      c.beginPath(); c.arc(hx, hy, hr, 0, Math.PI * 2);
      c.fillStyle = pal.metal; c.fill();
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.9, r * 0.085); c.stroke();
      c.fillStyle = pal.metalHi;
      roundRect(c, -0.16 * r, hy - hr * 1.02, 0.32 * r, 0.10 * r, 0.05 * r); c.fill();
      c.fillStyle = pal.trim;
      c.beginPath(); c.ellipse(hx, hy - hr * 1.16, 0.075 * r, 0.10 * r, 0, 0, Math.PI * 2); c.fill();
      // 망토
      c.beginPath();
      c.moveTo(-0.30 * r, -2.02 * r); c.quadraticCurveTo(-0.52 * r, -1.74 * r, -0.40 * r, -1.46 * r);
      c.lineTo(0.40 * r, -1.46 * r); c.quadraticCurveTo(0.52 * r, -1.74 * r, 0.30 * r, -2.02 * r); c.closePath();
      c.fillStyle = pal.dark; c.fill();
    } else {
      // 기수 앞모습: 얼굴 + 눈
      c.beginPath(); c.arc(hx, hy, hr, 0, Math.PI * 2);
      c.fillStyle = SKIN; c.fill();
      c.strokeStyle = SKIN_LINE; c.lineWidth = Math.max(1.0, r * 0.09); c.stroke();
      var eyeMode = o.dead ? 'happy' : (o.flash > 0.02 ? 'hit' : (o.happy ? 'happy' : 'normal'));
      drawVerticalEye(c, -0.16 * r, hy - 0.01 * r, eyeMode, r * 0.82);
      drawVerticalEye(c, 0.16 * r, hy - 0.01 * r, eyeMode, r * 0.82);
      c.fillStyle = 'rgba(240,128,118,0.34)';
      c.beginPath(); c.ellipse(-0.25 * r, hy + 0.14 * r, 0.075 * r, 0.045 * r, 0, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(0.25 * r, hy + 0.14 * r, 0.075 * r, 0.045 * r, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = pal.metal;
      c.beginPath(); c.arc(hx, hy - 0.04 * r, hr * 1.08, Math.PI * 1.0, Math.PI * 2.0); c.closePath(); c.fill();
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.9, r * 0.085); c.stroke();
      c.fillStyle = pal.metalHi;
      roundRect(c, -hr * 1.06, hy - 0.22 * r, hr * 2.12, 0.11 * r, 0.05 * r); c.fill();
      c.fillStyle = pal.trim;
      c.beginPath(); c.ellipse(hx, hy - hr * 1.20, 0.075 * r, 0.10 * r, 0, 0, Math.PI * 2); c.fill();
    }

    // 기병 창 + 페넌트 — 위를 보면 위로, 아래를 보면 아래로
    if (!o.dead) {
      var ext = 0;
      if (sp >= 0) {
        if (sp < 0.22) ext = -0.42 * (sp / 0.22);
        else if (sp < 0.5) ext = -0.42 + 1.5 * easeOutCubic((sp - 0.22) / 0.28);
        else ext = 1.08 * (1 - easeOutCubic(Math.min(1, (sp - 0.5) / 0.5)));
      }
      var sx = 0.46 * r;
      if (up) {
        var y0 = -1.20 * r, y1 = (-2.72 - Math.max(0, ext) * 0.36) * r, tipY = y1 - 0.42 * r;
        c.strokeStyle = '#7a5a34'; c.lineWidth = Math.max(1.5, r * 0.13); c.lineCap = 'round';
        c.beginPath(); c.moveTo(sx, y0); c.lineTo(sx, y1); c.stroke();
        c.fillStyle = '#f3ecd8'; c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.8, r * 0.06);
        c.beginPath(); c.moveTo(sx, tipY); c.lineTo(sx - r * 0.19, y1); c.lineTo(sx + r * 0.19, y1); c.closePath(); c.fill(); c.stroke();
        // 페넌트 깃발
        var wv = Math.sin(t * 7 + o.id) * 0.10 * r;
        c.fillStyle = pal.trim; c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.7, r * 0.05);
        c.beginPath(); c.moveTo(sx - 0.04 * r, y1 + 0.06 * r); c.lineTo(sx - 0.62 * r, y1 + 0.30 * r + wv); c.lineTo(sx - 0.04 * r, y1 + 0.42 * r); c.closePath(); c.fill(); c.stroke();
      } else {
        var y2 = -1.72 * r, y3 = (-0.22 + Math.max(0, ext) * 0.36) * r, tipY2 = y3 + 0.40 * r;
        c.strokeStyle = '#7a5a34'; c.lineWidth = Math.max(1.5, r * 0.13); c.lineCap = 'round';
        c.beginPath(); c.moveTo(sx, y2); c.lineTo(sx, y3); c.stroke();
        c.fillStyle = '#f3ecd8'; c.strokeStyle = pal.dark; c.lineWidth = Math.max(0.8, r * 0.06);
        c.beginPath(); c.moveTo(sx, tipY2); c.lineTo(sx - r * 0.19, y3); c.lineTo(sx + r * 0.19, y3); c.closePath(); c.fill(); c.stroke();
      }
      // 기수 손
      c.fillStyle = SKIN;
      c.beginPath(); c.arc(sx - 0.04 * r, up ? -1.42 * r : -1.48 * r, r * 0.13, 0, Math.PI * 2); c.fill();
      c.strokeStyle = SKIN_LINE; c.lineWidth = Math.max(0.8, r * 0.065); c.stroke();
    }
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
    if (terr.id !== 'hill' && terr.id !== 'river' && terr.id !== 'slope') return;
    var bxx = px + r * (isCav ? 1.25 : 1.02), byy = py - r * (isCav ? 2.75 : 2.3);
    var br = Math.max(4.4, r * 0.62);
    c.beginPath(); c.arc(bxx, byy, br, 0, Math.PI * 2);
    c.fillStyle = terr.id === 'hill' ? '#f3e3bd' : (terr.id === 'slope' ? '#f7e7bf' : '#dceef8');
    c.fill();
    c.lineWidth = 1; c.strokeStyle = terr.id === 'hill' ? '#b0832f' : (terr.id === 'slope' ? '#a17b2c' : '#3f86b8'); c.stroke();
    c.beginPath();
    if (terr.id === 'slope') {
      /* ↗ 오르막: 위오른쪽 화살표 */
      c.strokeStyle = '#8a6420'; c.lineWidth = Math.max(1, br * 0.26); c.lineCap = 'round'; c.lineJoin = 'round';
      c.moveTo(bxx - br * 0.42, byy + br * 0.42); c.lineTo(bxx + br * 0.38, byy - br * 0.38);
      c.moveTo(bxx + br * 0.40, byy - br * 0.40); c.lineTo(bxx - br * 0.06, byy - br * 0.40);
      c.moveTo(bxx + br * 0.40, byy - br * 0.40); c.lineTo(bxx + br * 0.40, byy + br * 0.06);
      c.stroke();
    } else if (terr.id === 'hill') {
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
    var prepMode = currentScreen === 'prep';
    var fogB = scene;   // 준비·전투 모두 같은 장면 객체(전투는 scene === battle)
    for (var d = 0; d < dead.length; d++) {
      var du = dead[d];
      if (du.team === 'enemy' && fogB && fogB.fogEnabled && Z.isCellExplored && !Z.isCellExplored(fogB, du.x, du.y)) continue;
      drawChibi(ctx, view, du, t, true, scene.terrain, { badges: false });
    }
    for (var a = 0; a < alive.length; a++) {
      var ua = alive[a];
      var stealthed = !!(Z.isUnitStealthed && Z.isUnitStealthed(scene, ua));
      if (ua.team === 'enemy') {
        /* v14 안개: 들이지 않은 칸의 적은 준비·전투 모두 숨긴다 */
        if (fogB && fogB.fogEnabled && Z.isCellExplored && !Z.isCellExplored(fogB, ua.x, ua.y)) continue;
        /* 수풀 은신한 적은 전투 중 보이지 않는다(준비 화면은 반투명 고스트) */
        if (!prepMode && stealthed) continue;
      }
      var burning = !!(Z.fireStateAt && Z.fireStateAt(scene, ua.x, ua.y) === 'burning');
      drawChibi(ctx, view, ua, t, false, scene.terrain, {
        badges: !prepMode, hp: !prepMode, dim: !!ua.dragging,
        stealthed: stealthed, ghost: stealthed && prepMode, burning: burning
      });
    }
  }

  /* ───────────────────────── v14: 전장의 안개 · 화공 타일 연출 ───────────────────────── */
  var fogCanvas = null, fogCtx = null;
  function drawFog(c, V) {
    var b = currentScreen === 'battle' ? battle : scene;
    if (!b || !b.fogEnabled || !b.explored) return;
    var W = Z.WORLD.w, H = Z.WORLD.h;
    var tx = V.sx || V.scale, ty = V.sy || V.scale;
    var ox = V.ox || 0, oy = V.oy != null ? V.oy : (V.padTop || 0);
    var fogged = [];
    for (var r = 0; r < H; r++) for (var k = 0; k < W; k++) if (!b.explored[r * W + k]) fogged.push([k, r]);
    if (!fogged.length) return;
    /* 이 순간의 지형(지형·이름표·절벽선)을 반해상도로 복사해 두고, 안개 칸에만 블러로 다시 그린다 */
    if (!fogCanvas) { fogCanvas = document.createElement('canvas'); fogCtx = fogCanvas.getContext('2d'); }
    var fw = Math.max(60, Math.round(V.w / 2)), fh = Math.max(80, Math.round(V.h / 2));
    if (fogCanvas.width !== fw || fogCanvas.height !== fh) { fogCanvas.width = fw; fogCanvas.height = fh; }
    fogCtx.setTransform(1, 0, 0, 1, 0, 0);
    fogCtx.clearRect(0, 0, fw, fh);
    try { fogCtx.drawImage(cv, 0, 0, fw, fh); } catch (e) { /* 무시 */ }
    c.save();
    c.beginPath();
    for (var i = 0; i < fogged.length; i++) c.rect(ox + fogged[i][0] * tx, oy + fogged[i][1] * ty, tx + 0.5, ty + 0.5);
    c.clip();
    if (typeof c.filter === 'string') c.filter = 'blur(' + Math.max(2.5, V.scale * 0.13).toFixed(1) + 'px)';
    c.drawImage(fogCanvas, 0, 0, fw, fh, 0, 0, V.w, V.h);
    if (typeof c.filter === 'string') c.filter = 'none';
    /* 한지빛 안개 덮개 — 위로 갈수록 짙다 */
    var g = c.createLinearGradient(0, oy, 0, oy + Z.FOG_BOUNDARY_ROW * ty);
    g.addColorStop(0, 'rgba(214, 208, 194, 0.88)');
    g.addColorStop(0.6, 'rgba(224, 218, 204, 0.80)');
    g.addColorStop(1, 'rgba(232, 226, 212, 0.72)');
    c.fillStyle = g;
    c.fillRect(ox, oy, W * tx, H * ty);
    /* 둥근 구름 덩어리(옅게) — 안개 칸 안에만 보인다 */
    for (var j = 0; j < fogged.length; j += 2) {
      var cx = ox + (fogged[j][0] + 0.5) * tx, cy = oy + (fogged[j][1] + 0.5) * ty;
      var puff = 0.10 + 0.05 * Math.sin((fogged[j][0] * 2.1 + fogged[j][1] * 1.3) + clock * 0.6);
      c.fillStyle = 'rgba(250,246,236,' + puff.toFixed(3) + ')';
      c.beginPath(); c.arc(cx + Math.sin(clock * 0.4 + j) * tx * 0.15, cy, tx * 0.72, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  }
  /* 준비 화면 안개 위 최소 안내 문구 */
  function drawFogNotice(c, V) {
    if (currentScreen !== 'prep') return;
    if (!scene || !scene.fogEnabled) return;
    var tx = V.sx || V.scale, ty = V.sy || V.scale;
    var ox = V.ox || 0, oy = V.oy != null ? V.oy : (V.padTop || 0);
    var text = '안개 · 출격 후 탐색';
    var sc = V.scale;
    c.save();
    c.font = '700 ' + Math.max(10, Math.round(sc * 0.40)) + 'px system-ui, sans-serif';
    c.textBaseline = 'middle'; c.textAlign = 'center';
    var tw = c.measureText(text).width;
    var px = Math.max(3, sc * 0.18), hh = Math.max(16, sc * 0.66);
    var cx = ox + Z.WORLD.w * tx / 2, cy = oy + Math.min(6, Z.FOG_BOUNDARY_ROW - 2) * ty;
    roundRect(c, cx - tw / 2 - px, cy - hh / 2, tw + px * 2, hh, hh / 2);
    c.fillStyle = 'rgba(64, 58, 48, 0.55)'; c.fill();
    c.fillStyle = 'rgba(250, 246, 236, 0.95)';
    c.fillText(text, cx, cy + 0.5);
    c.restore();
  }

  function _fireKeys() {
    if (!scene || !scene.fire) return [];
    return Object.keys(scene.fire);
  }
  function drawFireTiles(c, V, t) {
    var keys = _fireKeys();
    if (!keys.length) return;
    var tx = V.sx || V.scale, ty = V.sy || V.scale, sc = V.scale;
    var ox = V.ox || 0, oy = V.oy != null ? V.oy : (V.padTop || 0);
    c.save();
    c.translate(ox, oy);
    for (var i = 0; i < keys.length; i++) {
      var f = scene.fire[keys[i]];
      if (!f) continue;
      var parts = keys[i].split(','), c0 = Number(parts[0]), r0 = Number(parts[1]);
      var px = c0 * tx, py = r0 * ty;
      if (f.state === 'burning') {
        var pulse = 0.5 + 0.5 * Math.sin(t * 9 + c0 * 1.3 + r0 * 0.7);
        var g = c.createLinearGradient(px, py, px, py + ty);
        g.addColorStop(0, 'rgba(255, 150, 40, ' + (0.62 + 0.16 * pulse).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(196, 52, 16, ' + (0.66 + 0.10 * pulse).toFixed(3) + ')');
        c.fillStyle = g;
        c.fillRect(px + 0.5, py + 0.5, tx - 1, ty - 1);
        c.strokeStyle = 'rgba(255, 214, 120, ' + (0.60 + 0.30 * pulse).toFixed(3) + ')';
        c.lineWidth = Math.max(1.4, sc * 0.07);
        c.strokeRect(px + 1.4, py + 1.4, tx - 2.8, ty - 2.8);
        c.fillStyle = 'rgba(255, 232, 170, 0.7)';
        for (var e = 0; e < 4; e++) {
          var fx = px + tx * (0.18 + 0.22 * e + 0.05 * Math.sin(t * 3 + e + c0));
          var fy = py + ty * (0.6 + 0.18 * Math.cos(t * 2.4 + e + r0));
          c.beginPath(); c.arc(fx, fy, Math.max(0.8, sc * 0.035), 0, Math.PI * 2); c.fill();
        }
      } else if (f.state === 'burned') {
        var gb = c.createLinearGradient(px, py, px, py + ty);
        gb.addColorStop(0, '#6f675c'); gb.addColorStop(1, '#4f483f');
        c.fillStyle = gb;
        c.fillRect(px + 0.8, py + 0.8, tx - 1.6, ty - 1.6);
        c.fillStyle = 'rgba(30, 26, 22, 0.35)';
        for (var j = 0; j < 5; j++) {
          var sx = px + tx * (0.15 + ((j * 37 + c0 * 11) % 70) / 100);
          var sy = py + ty * (0.2 + ((j * 53 + r0 * 7) % 66) / 100);
          c.beginPath(); c.arc(sx, sy, Math.max(0.9, sc * 0.05), 0, Math.PI * 2); c.fill();
        }
        c.fillStyle = 'rgba(210, 200, 184, 0.22)';
        c.fillRect(px + tx * 0.2, py + ty * 0.66, tx * 0.28, Math.max(1, sc * 0.05));
      }
    }
    c.restore();
  }
  function drawFireFlames(c, V, t) {
    var keys = _fireKeys();
    if (!keys.length) return;
    var tx = V.sx || V.scale, ty = V.sy || V.scale;
    var ox = V.ox || 0, oy = V.oy != null ? V.oy : (V.padTop || 0);
    c.save();
    c.translate(ox, oy);
    for (var i = 0; i < keys.length; i++) {
      var f = scene.fire[keys[i]];
      if (!f || f.state !== 'burning') continue;
      var parts = keys[i].split(','), c0 = Number(parts[0]), r0 = Number(parts[1]);
      var px = c0 * tx, py = r0 * ty;
      /* 불길 3줄 — 결정적 위치에서 시간에 따라 흔들린다 */
      for (var k = 0; k < 3; k++) {
        var phase = t * 7 + k * 2.1 + c0 * 1.7 + r0 * 0.9;
        var baseX = px + tx * (0.24 + 0.26 * k);
        var baseY = py + ty * (0.76 + 0.05 * (k % 2));
        var h = ty * (0.46 + 0.16 * Math.sin(phase));
        var w = tx * 0.12;
        var sway = Math.sin(phase * 1.3) * tx * 0.07;
        c.fillStyle = 'rgba(255, 120, 24, 0.82)';
        c.beginPath();
        c.moveTo(baseX - w, baseY);
        c.quadraticCurveTo(baseX - w * 1.2, baseY - h * 0.55, baseX + sway, baseY - h);
        c.quadraticCurveTo(baseX + w * 1.2, baseY - h * 0.55, baseX + w, baseY);
        c.closePath(); c.fill();
        c.fillStyle = 'rgba(255, 224, 120, 0.9)';
        c.beginPath();
        c.moveTo(baseX - w * 0.45, baseY);
        c.quadraticCurveTo(baseX - w * 0.55, baseY - h * 0.42, baseX + sway * 0.7, baseY - h * 0.62);
        c.quadraticCurveTo(baseX + w * 0.55, baseY - h * 0.42, baseX + w * 0.45, baseY);
        c.closePath(); c.fill();
      }
      /* 연기 두 줄 */
      for (var k2 = 0; k2 < 2; k2++) {
        var sp = ((t * 0.45 + k2 * 0.5 + c0 * 0.13 + r0 * 0.17) % 1 + 1) % 1;
        c.fillStyle = 'rgba(90, 84, 78, ' + (0.22 * (1 - sp)).toFixed(3) + ')';
        c.beginPath();
        c.arc(px + tx * (0.35 + 0.3 * k2) + Math.sin(sp * 6 + k2) * tx * 0.08, py + ty * 0.45 - sp * ty * 0.55, tx * (0.08 + sp * 0.10), 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
  }
  /* 화공 조준 중 — 타격할 수 있는(살아 있는) 수풀 칸을 주황 점선으로 표시 */
  function drawFireAim(c, V, t) {
    if (!fireAim || !battle || currentScreen !== 'battle') return;
    var tx = V.sx || V.scale, ty = V.sy || V.scale;
    var ox = V.ox || 0, oy = V.oy != null ? V.oy : (V.padTop || 0);
    var pulse = 0.55 + 0.45 * Math.sin(t * 6);
    c.save();
    c.translate(ox, oy);
    c.strokeStyle = 'rgba(230, 90, 20, ' + (0.55 + 0.40 * pulse).toFixed(3) + ')';
    c.lineWidth = Math.max(1.6, V.scale * 0.075);
    c.setLineDash([Math.max(3, V.scale * 0.16), Math.max(2, V.scale * 0.10)]);
    for (var r = 0; r < Z.WORLD.h; r++) for (var k = 0; k < Z.WORLD.w; k++) {
      if (cellGlyph(battle.terrain, k, r) !== 'b') continue;
      var fs = Z.cellFireState(battle, k, r);
      if (fs) continue;
      c.strokeRect(k * tx + 2, r * ty + 2, tx - 4, ty - 4);
    }
    c.setLineDash([]);
    c.restore();
  }

  /* ───────────────────────── 그리기: 화살 투사체 ───────────────────────── */
  function drawProjectiles(t) {
    if (!scene || !scene.projectiles) return;
    var sc = view.scale;
    for (var i = 0; i < scene.projectiles.length; i++) {
      var p = scene.projectiles[i];
      var x = PX(p.x), y = PY(p.y);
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
        ctx.strokeText(f.text, PX(f.x), PY(f.y) - rise);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, PX(f.x), PY(f.y) - rise);
        ctx.restore();
      } else if (f.kind === 'slash') {
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.95;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = Math.max(1.6, view.scale * (0.09 - 0.05 * p));
        ctx.lineCap = 'round';
        var r0 = view.scale * (0.28 + 0.2 * p);
        ctx.beginPath();
        ctx.arc(PX(f.x), PY(f.y), r0, f.ang - 0.9 + p * 1.5, f.ang + 0.35 + p * 1.5);
        ctx.stroke();
        ctx.restore();
      } else if (f.kind === 'ring') {
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.9;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = Math.max(1.2, view.scale * 0.07 * (1 - p * 0.5));
        ctx.beginPath();
        ctx.arc(PX(f.x), PY(f.y), view.scale * (0.3 + 0.55 * p), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (f.kind === 'ripple') {
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.85;
        ctx.strokeStyle = f.color || 'rgba(218,240,252,0.95)';
        ctx.lineWidth = Math.max(1.2, view.scale * 0.07 * (1 - p * 0.4));
        ctx.beginPath();
        ctx.ellipse(PX(f.x), PY(f.y), view.scale * (0.22 + 0.55 * p), view.scale * (0.10 + 0.26 * p), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (f.kind === 'spark') {
        ctx.save();
        ctx.globalAlpha = (1 - p);
        ctx.fillStyle = f.color;
        var sx = PX(f.x) + f.vx * p * view.scale, sy = PY(f.y) + f.vy * p * view.scale + p * p * 4;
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
    if (!battle.__log) battle.__log = { firstSwing: {}, orders: [] };
    var evs = battle.events;
    for (var i = 0; i < evs.length; i++) {
      var e = evs[i];
      if (e.type === 'swing') {
        var su = findUnit(e.id);
        if (su && su.group && battle.__log.firstSwing[su.group.key] == null) battle.__log.firstSwing[su.group.key] = e.t;
      } else if (e.type === 'order') {
        battle.__log.orders.push({ group: e.group, order: e.order, reason: e.reason, t: e.t });
      }
      if (e.type === 'shoot') {
        Snd.play('bowShoot');
        fx.push({ kind: 'ring', x: e.x, y: e.y, t: 0, dur: 0.22, color: 'rgba(255,246,214,0.75)' });
      } else if (e.type === 'hit') {
        var atk = findUnit(e.id);
        var ang = atk ? Math.atan2(e.y - atk.y, e.x - atk.x) : 0;
        var isFireHit = (e.kind === 'burn' || e.kind === 'fire');
        if (isFireHit) {
          /* v14: 화염 착탄·연소 지속 피해 — 칼빛 참격 대신 불티와 주황 숫자 */
          if (clock - lastBurnSoundT > 0.16) { Snd.play(e.kind === 'fire' ? 'fireIgnite' : 'fireCrackle'); lastBurnSoundT = clock; }
          var nSpark = e.kind === 'fire' ? 6 : 2;
          for (var fs2 = 0; fs2 < nSpark; fs2++) {
            var fa = Math.random() * Math.PI * 2, fsp = 0.18 + Math.random() * 0.35;
            fx.push({ kind: 'spark', x: e.x, y: e.y, vx: Math.cos(fa) * fsp, vy: Math.sin(fa) * fsp - 0.25, t: 0, dur: 0.42, color: fs2 % 2 ? '#ffd36b' : '#ff8a2a' });
          }
        } else if (e.kind === 'arrow') {
          fx.push({ kind: 'ring', x: e.x, y: e.y, t: 0, dur: 0.2, color: 'rgba(255,246,214,0.85)' });
          if (clock - lastHitSoundT > 0.05) { Snd.play('arrowHit'); lastHitSoundT = clock; }
        } else {
          fx.push({ kind: 'slash', x: e.x, y: e.y, ang: ang, t: 0, dur: 0.24, color: 'rgba(255,246,214,0.95)' });
          if (clock - lastHitSoundT > 0.05) {
            /* v11: 병과별 타격음 — 방패 쨍 · 철퇴 둔탁 · 창 찌르기 */
            var atkType = atk ? atk.type : '';
            var hitSfx = atkType === 'cavalry' ? 'lanceHit' : atkType === 'shield' ? 'shieldHit' : atkType === 'mace' ? 'maceHit' : atkType === 'spear' ? 'spearHit' : 'swordHit';
            Snd.play(hitSfx);
            lastHitSoundT = clock;
          }
        }
        fx.push({ kind: 'text', x: e.x + (Math.random() - 0.5) * 0.34, y: e.y - 0.22 - Math.random() * 0.12, text: '-' + (Math.round(e.dmg * 10) / 10), t: 0, dur: 0.62, color: isFireHit ? '#c0561f' : (e.counter === 'adv' ? '#c2402a' : (e.counter === 'dis' ? '#7d7566' : (e.dmg < 1 ? '#2f6f9c' : '#3b2f1c'))), size: Math.max(isFireHit || e.counter === 'adv' ? 10.5 : 9.5, view.scale * (isFireHit || e.counter === 'adv' ? 0.50 : 0.43)) });
        for (var s = 0; s < 3; s++) {
          var a2 = ang + (Math.random() - 0.5) * 1.6;
          var sp = 0.25 + Math.random() * 0.35;
          fx.push({ kind: 'spark', x: e.x, y: e.y, vx: Math.cos(a2) * sp, vy: Math.sin(a2) * sp - 0.15, t: 0, dur: 0.32, color: isFireHit ? '#ffb347' : (e.kind === 'arrow' ? '#d8c088' : '#e8c979') });
        }
        if (!isFireHit && onRiver(e.x, e.y)) {
          fx.push({ kind: 'ripple', x: e.x, y: e.y, t: 0, dur: 0.5 });
          Snd.play('splash');
        }
      } else if (e.type === 'fireStrike') {
        /* v14 화공: 불화살 착탄 — 큰 주황 고리 두 겹 + 불티 + '화공!' */
        Snd.play('fireShot');
        fx.push({ kind: 'ring', x: e.x, y: e.y, t: 0, dur: 0.5, color: 'rgba(255,150,50,0.95)' });
        fx.push({ kind: 'ring', x: e.x, y: e.y, t: 0, dur: 0.72, color: 'rgba(255,214,120,0.85)' });
        fx.push({ kind: 'text', x: e.x, y: e.y - 0.34, text: '화공!', t: 0, dur: 0.9, color: '#c0561f', size: Math.max(11, view.scale * 0.52) });
        for (var fi = 0; fi < 12; fi++) {
          var fa2 = Math.random() * Math.PI * 2, fsp2 = 0.25 + Math.random() * 0.55;
          fx.push({ kind: 'spark', x: e.x, y: e.y, vx: Math.cos(fa2) * fsp2, vy: Math.sin(fa2) * fsp2 - 0.35, t: 0, dur: 0.5 + Math.random() * 0.25, color: fi % 3 === 0 ? '#ffe08a' : (fi % 3 === 1 ? '#ff9a3c' : '#e2571e') });
        }
      } else if (e.type === 'ignite') {
        if (clock - lastIgniteSoundT > 0.10) { Snd.play('fireIgnite'); lastIgniteSoundT = clock; }
        fx.push({ kind: 'ring', x: e.x, y: e.y, t: 0, dur: 0.36, color: 'rgba(255,170,60,0.9)' });
        for (var ig = 0; ig < 5; ig++) {
          var ia = Math.random() * Math.PI * 2, isp = 0.15 + Math.random() * 0.3;
          fx.push({ kind: 'spark', x: e.x, y: e.y, vx: Math.cos(ia) * isp, vy: Math.sin(ia) * isp - 0.3, t: 0, dur: 0.45, color: ig % 2 ? '#ffd36b' : '#ff8a2a' });
        }
      } else if (e.type === 'burnout') {
        for (var bo = 0; bo < 4; bo++) {
          fx.push({ kind: 'spark', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 0.4, vy: -0.15 - Math.random() * 0.3, t: 0, dur: 0.55, color: 'rgba(120,112,102,0.75)' });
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
    // v10: 지형 그리기가 변환을 남겼더라도 테두리 이후 모든 요소는 항상 이 원점에서 그린다
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    drawFog(ctx, view);                 // v14: 전장의 안개 — 지형(지형·이름표·절벽선)을 안개 칸에 블러로 다시 그린다
    drawFireTiles(ctx, view, clock);    // v14: 불타는 수풀/잿더미 타일
    if (currentScreen === 'prep') {
      drawGroupZones();
      drawWaypoints(getPlans());
      drawPathPreview();
      drawUnits(clock);
      drawFireFlames(ctx, view, clock);
      drawGroupBadges();
      drawFogNotice(ctx, view);
    } else if (currentScreen === 'battle') {
      drawUnits(clock);
      drawProjectiles(clock);
      drawFireFlames(ctx, view, clock);
      drawBattleBadges();
      drawFireAim(ctx, view, clock);
    }
    drawFx(clock);
  }

  /* ───────────────────────── 메뉴 미리보기 씬 (v7 세로 12×22) ───────────────────────── */
  function buildMenuScene() {
    /* v14: 메뉴 배경에도 오르막(2열)·수풀·절벽을 둔다 — 언덕(13~15행)의 동쪽 끝이 오르막 */
    var terrain = Z.buildTerrain([{ x0: 0, x1: 3, y0: 13, y1: 16 }], [{ x0: 10, x1: 12, y0: 0, y1: 22 }], [{ x0: 2, x1: 3, y0: 12, y1: 17 }], [{ x0: 6, x1: 8, y0: 9, y1: 11 }]);
    function mk(id, team, type, x, y, facing, gi, moving) {
      return { id: id, team: team, type: type, x: x, y: y, hx: x, facing: facing, groupIndex: gi, moving: !!moving, swing: -1, flash: 0, kick: 0, hp: 10, maxHp: 10, alive: true, deathT: 0 };
    }
    menuScene = {
      terrain: terrain,
      units: [
        mk(1, 'player', 'infantry', 3.9, 11.05, -Math.PI / 2, 0, false),
        mk(2, 'player', 'infantry', 3.6, 11.75, -Math.PI / 2, 0, false),
        mk(3, 'player', 'archer', 2.75, 10.7, -Math.PI / 2, 0, false),
        mk(4, 'player', 'archer', 2.85, 12.05, -Math.PI / 2, 1, false),
        mk(5, 'enemy', 'infantry', 8.3, 11.25, Math.PI / 2, 0, true),
        mk(6, 'enemy', 'archer', 9.5, 10.15, Math.PI / 2, 0, false),
        mk(7, 'player', 'cavalry', 5.15, 12.15, -Math.PI / 2, 0, true),
        mk(8, 'enemy', 'cavalry', 9.6, 11.95, Math.PI / 2, 0, false)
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
    target.x = 8.3 + Math.sin(clock * 0.5) * 0.55;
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
        var sx = 2.75 + 0.9, sy = 10.7 - 0.35;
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
    c.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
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
    closeStatPopup();
    closeMergeModal();
    battleTap = null;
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
      // v8: 화면 전환 애니메이션이 끝난 뒤 한 번 더 크기·좌표계를 맞춘다
      if (name === 'prep' || name === 'battle') {
        setTimeout(function () { if (currentScreen === name) resizeField(); }, 340);
      }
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
      updateSpeedUI();
      updateFireUI();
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
      var hasSlope = st.slopes && st.slopes.length > 0;
      var hasBush = st.bushes && st.bushes.length > 0;
      var isRandom = !!st.randomTerrain;
      var badges = '';
      if (isRandom) badges += '<span class="badge random">🎲 랜덤 지형</span>';
      if (hasHill) badges += '<span class="badge hill">▲ 언덕</span>';
      if (hasSlope) badges += '<span class="badge slope">↗ 오르막</span>';
      if (hasBush) badges += '<span class="badge bush">🌿 수풀</span>';
      if (hasRiver) badges += '<span class="badge river">▼ 강</span>';
      if (isRandom) {
        /* v14: 랜덤 스테이지는 적 구성을 숨기고 고정 총전투력만 보여 준다 */
        badges += '<span class="badge power">⚔ 전투력 ' + fmtPower(Z.computeTeamPower(st.enemies)) + '</span>';
      } else {
        badges += '<span class="badge enemy">' + escapeHtml(Z.enemySummary(st)) + '</span>';
      }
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
        '<span class="badge gold">정원 ' + save.sharedCap + '/' + Z.MAX_GROUP_CAP + ' · ' + save.groups + '/' + Z.MAX_GROUPS + '그룹</span>' +
        '<span class="badge">병사 ' + Z.unitCount(save) + '/' + Z.totalCapacity(save) + '</span>' +
        (Z.reserveCount(save) ? '<span class="badge">보관함 ' + Z.reserveCount(save) + '</span>' : '');
    }
  }

  /* ───────────────────────── v3 UI 헬퍼: 미니 치비 아이콘 · 토스트 · 뽑기 팝 ───────────────────────── */
  /* v11: 아이콘은 항상 위(적 쪽·뒷모습)를 보는 아군 기준 — 1:1 캔버스에 병과·별 높이에 맞춰 꽉 차게 그린다.
   *  star(1~3)를 주면 별 배율·황금 별 핍까지 그려진다. facing을 바꾸면 적 앞모습 아이콘도 된다. */
  function drawChibiIcon(canvas, typeId, gi, star, facing) {
    var w = canvas.width, h = canvas.height;
    var c = canvas.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    star = Z.clampStar ? Z.clampStar(star || 1) : (star || 1);
    var isCav = typeId === 'cavalry';
    var starScale = 1 + 0.10 * (star - 1);
    var topExtBase = unitTopExt(typeId, false);
    var need = 0.29 * topExtBase * starScale + 0.16 + (star >= 2 ? 0.30 : 0);
    // 기병은 말+창이 좌우로 길어 조금 더 작게, 나머지는 위쪽 창끝·별 핍까지 들어가게 맞춘다
    var sc = isCav ? h / (1.26 + (star - 1) * 0.14) : h * 0.945 / need;
    var r = Math.max(5.9, sc * 0.29);
    var px = isCav ? w * 0.405 : (typeId === 'spear' || typeId === 'mace') ? w * 0.44 : (typeId === 'shield') ? w * 0.47 : w * 0.36;
    var py = isCav ? h * 0.955 : h * 0.95;
    var V = { w: w, h: h, dpr: 1, scale: sc };
    var u = {
      id: 1, team: 'player', groupIndex: gi || 0, type: typeId, star: star,
      x: px / sc, y: (py - r * 0.42) / sc, facing: (facing == null ? -Math.PI / 2 : facing),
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

  /* ───────────────────────── 출격 준비: 하단 도크 버튼 갱신 ───────────────────────── */
  function renderRecruitButtons() {
    var rc = Z.recruitCost(save);
    var full = Z.unitCount(save) >= Z.totalCapacity(save);
    var canRec = save.gold >= rc && !full;
    $('costRecruit').textContent = full ? '정원 가득' : '◆ ' + rc;
    var btnR = $('btnRecruit');
    btnR.classList.toggle('cant', !canRec);
    btnR.classList.toggle('maxed', full);
    btnR.setAttribute('aria-disabled', canRec ? 'false' : 'true');

    var cc = Z.capUpgradeCost(save);
    var capSt = Z.capState(save);
    var capMax = capSt.atMax;
    var canCap = !capMax && save.gold >= cc;
    /* v12: 업그레이드 버튼에 현재 정원/그룹을 항상 표시 — 줄 1 '정원 4/9' · 줄 2 비용(최대일 때 '최대').
     *  최대에 닿으면 버튼을 실제로 비활성화한다. */
    var capLab = $('capLabel');
    if (capLab) capLab.textContent = capSt.text;
    $('costCap').textContent = capMax ? '최대' : '◆ ' + cc;
    var btnC = $('btnCap');
    btnC.classList.toggle('cant', !canCap);
    btnC.classList.toggle('maxed', capMax);
    btnC.disabled = !!capMax;
    btnC.setAttribute('aria-disabled', capMax ? 'true' : (canCap ? 'false' : 'true'));
    btnC.setAttribute('aria-label', '정원 추가 · ' + capSt.text + (capMax ? ' · 최대' : ' · ' + cc + '원'));

    var gc = Z.groupUpgradeCost(save);
    var grpSt = Z.groupState(save);
    var gMax = grpSt.atMax;
    var canG = !gMax && save.gold >= gc;
    var grpLab = $('groupLabel');
    if (grpLab) grpLab.textContent = grpSt.text;
    $('costGroup').textContent = gMax ? '최대' : '◆ ' + gc;
    var btnG = $('btnGroup');
    btnG.classList.toggle('cant', !canG);
    btnG.classList.toggle('maxed', gMax);
    btnG.disabled = !!gMax;
    btnG.setAttribute('aria-disabled', gMax ? 'true' : (canG ? 'false' : 'true'));
    btnG.setAttribute('aria-label', '그룹 추가 · ' + grpSt.text + (gMax ? ' · 최대' : ' · ' + gc + '원'));
  }

  /* 선택한 그룹의 방침(어택땅/무브) 토글 버튼 — 도크 왼쪽 */
  function updateOrderBtn() {
    var btn = $('btnOrder');
    if (!btn) return;
    var plans = getPlans();
    if (selGroup >= save.groups) selGroup = 0;
    var plan = plans[selGroup] || { order: 'attack' };
    var isMove = plan.order === 'move';
    var col = GROUP_COLORS[selGroup % GROUP_COLORS.length];
    btn.style.setProperty('--gc', col);
    btn.classList.toggle('move', isMove);
    var gEl = $('orderGroup'), mEl = $('orderMode');
    if (gEl) gEl.textContent = '그룹 ' + (selGroup + 1);
    if (mEl) mEl.textContent = isMove ? '→ 무브' : '어택땅';
    btn.setAttribute('aria-label', '그룹 ' + (selGroup + 1) + ' 방침 ' + (isMove ? '무브' : '어택땅') + ' · 눌러서 바꾸기');
  }

  /* ───────────────────────── v8: 준비 화면 배치 — 단일 원천 getPrepLayout() ─────────────────────────
   *  · 가로 3열 격자: col = gi % 3, row = Math.floor(gi / 3)  →  1 2 3 / 4 5 6
   *      그룹 1·2·3은 앞줄(위) 왼쪽·가운데·오른쪽, 그룹 4·5·6은 그 바로 밑(뒤줄).
   *  · 월드 타일 자리(슬롯)는 engine.playerGroupLayout이 정한다 — 전투 시작 스폰과 같은 표.
   *  · 그룹 번호 배지(원)는 각 그룹 상자 **윗부분 가운데** — 병사 머리·창끝 위로 떠서 절대 겹치지 않는다.
   *  · 그리기(drawGroupZones·drawGroupBadges), 히트 판정(prepHit), 드롭 판정(prepGroupAt)이
   *      모두 이 함수가 돌려주는 픽셀 좌표만 쓴다 — 화면에 그린 원과 눌리는 원이 항상 같다. */
  var prepLay = null;
  function badgeRadius() { return Math.max(12, view.scale * 0.5); }

  function getPrepLayout() {
    var lay = { cell: view.scale, ox: view.ox || 0, oy: view.oy || 0, r: spriteRadius(view), badgeR: badgeRadius(), groups: [] };
    if (!scene) return lay;
    var counts = Z.groupUnitTypes(save);   // 자리 계산은 인원수만 쓰므로 병과 목록이면 충분
    var grid = Z.playerGroupLayout(counts);
    var cell = view.scale;
    var rS = lay.r;
    var bR = lay.badgeR;
    var outer = bR * 1.14 + 4.5;                       // 선택 고리까지 포함한 최대 반지름
    var gapRing = Math.max(3, Math.round(cell * 0.10)); // 선택 고리까지 포함한 배지와 병사 머리(창끝) 사이 틈(px)
    var padSide = Math.max(6, Math.min(cell * 0.38, rS * 1.35));
    var gCount = Math.min(save.groups, grid.length);
    var byGroup = [];
    for (var i = 0; i < gCount; i++) byGroup.push([]);
    for (var k = 0; k < scene.units.length; k++) {
      var u = scene.units[k];
      if (u.team !== 'player') continue;
      if (u.groupIndex >= 0 && u.groupIndex < gCount) byGroup[u.groupIndex].push(u);
    }
    for (var gi = 0; gi < gCount; gi++) {
      var gg = grid[gi];
      var list = byGroup[gi];
      var slots = gg.slots;
      for (var q = 0; q < list.length; q++) {
        var sl = slots[q] || slots[slots.length - 1] || { x: gg.cx, y: gg.bottom };
        list[q].x = sl.x; list[q].y = sl.y;
        list[q].facing = -Math.PI / 2;   // 위(적 쪽)를 바라본다 — 뒷모습으로 그린다
        list[q].slotX = sl.x; list[q].slotY = sl.y;
      }
      var px0 = PX(gg.cx);
      var minTop = Infinity, maxBot = -Infinity;
      var soldiers = [];
      for (var s = 0; s < list.length; s++) {
        var un = list[s];
        var isCav = un.type === 'cavalry';
        var unStar = Z.clampStar ? Z.clampStar(un.star || 1) : (un.star || 1);
        var unStarScale = 1 + 0.10 * (unStar - 1);
        // drawChibi가 머리·창끝·별 핍을 그리는 위쪽 최대 (r 배수) — 별(2★/3★)이면 커진 몸집·별 핍까지 포함
        var topBase = un.type === 'cavalry' ? 3.22 : unitTopExt(un.type, false);
        var topExt = topBase * unStarScale + (unStar >= 2 ? 0.92 : 0);
        var halfExt = (isCav ? 1.5 : (un.type === 'shield' ? 1.45 : 1.25)) * unStarScale;
        var fx = PX(un.x), fy = PY(un.y) + rS * 0.42;    // drawChibi와 같은 발끝 기준점
        var sTop = fy - rS * topExt;
        var sBot = fy + rS * 0.16;
        if (sTop < minTop) minTop = sTop;
        if (sBot > maxBot) maxBot = sBot;
        soldiers.push({
          uid: prepUid[un.id] == null ? null : prepUid[un.id],
          unit: un, type: un.type, star: unStar,
          wx: un.x, wy: un.y, x: fx, y: fy, r: rS,
          top: sTop, bottom: sBot, left: fx - rS * halfExt, right: fx + rS * halfExt,
          hit: {
            x: fx, y: (sTop + sBot) / 2,
            rx: Math.max(12.5, rS * (isCav ? 1.75 : (un.type === 'shield' ? 1.55 : 1.35)) * unStarScale),
            ry: Math.max(13.5, (sBot - sTop) / 2 + 2)
          }
        });
      }
      var boxHalf = (gg.cols - 1) * Z.PLAYER_GRID.spacingX * cell / 2 + padSide;
      if (!list.length) boxHalf = Math.max(boxHalf, cell * 1.2);
      var boxX0 = px0 - boxHalf, boxX1 = px0 + boxHalf;
      var boxY0 = list.length ? minTop - 2 : PY(gg.top) + rS * 0.42 - rS * 2.55 - 2;
      var boxY1 = list.length ? maxBot + 2 : PY(gg.bottom) + rS * 0.42 + rS * 0.16 + 2;
      var badgeY = list.length ? (minTop - gapRing - outer) : (boxY0 - 4 - outer);   // 선택 고리까지 병사 머리 위로 — 절대 겹치지 않는다
      /* v11: 별(2★·3★) 핍 높이까지 box에 넣으면 뒷줄(그룹 4~6) 배지가 앞줄 상자 아래선을 살짝 넘을 수 있다 —
       * 앞줄 같은 열 그룹 상자 아래선 밑으로 배지를 내려 겹침을 없앤다. */
      if (gi >= 3 && lay.groups.length >= 3) {
        var aboveG = lay.groups[gi - 3];
        if (aboveG && badgeY - outer < aboveG.box.y1 + 2) badgeY = aboveG.box.y1 + 2 + outer;
      }
      lay.groups.push({
        gi: gi, col: gg.col, row: gg.row,
        wx: gg.cx, wy: (gg.top + gg.bottom) / 2,
        x: px0, y: (PY(gg.top) + PY(gg.bottom)) / 2,
        r: bR,
        box: { x0: boxX0, y0: boxY0, x1: boxX1, y1: boxY1 },
        badge: { x: px0, y: badgeY, r: bR },
        badgeOuterR: outer,
        hitR: Math.max(26, outer + 5),
        empty: list.length === 0, cols: gg.cols, rows: gg.rows,
        soldiers: soldiers
      });
    }
    return lay;
  }

  function prepLayout() {
    prepUid = {};
    prepAnchors = [];
    prepLay = null;
    if (!scene) return;
    var g = save.groups;
    var byGroup = [];
    for (var i = 0; i < g; i++) byGroup.push([]);
    for (var k = 0; k < scene.units.length; k++) {
      var u = scene.units[k];
      if (u.team !== 'player') continue;
      var gi = u.groupIndex;
      if (gi >= 0 && gi < g) byGroup[gi].push(u);
    }
    // 장면 유닛 ↔ save.assign 인덱스 매핑 (엔진 groupUnitTypes 정렬: 보병 → 기병 → 궁수, 같은 병과는 원래 순서)
    for (var gi2 = 0; gi2 < g; gi2++) {
      var idxs = [];
      for (var j = 0; j < save.assign.length; j++) if (save.assign[j] === gi2) idxs.push(j);
      idxs.sort(function (a, b) {
        var ra = TYPE_RANK[save.types[a]] == null ? 0 : TYPE_RANK[save.types[a]];
        var rb = TYPE_RANK[save.types[b]] == null ? 0 : TYPE_RANK[save.types[b]];
        return ra - rb || a - b;
      });
      var us = byGroup[gi2];
      for (var q = 0; q < us.length && q < idxs.length; q++) prepUid[us[q].id] = idxs[q];
    }
    prepLay = getPrepLayout();
    // 바깥(E2E·디버그)에서 쓰던 월드 타일 기준 anchors — 같은 레이아웃에서 변환만 해 둔다
    var cell = view.scale, ox = view.ox || 0, oy = view.oy || 0;
    for (var a = 0; a < prepLay.groups.length; a++) {
      var L = prepLay.groups[a];
      prepAnchors.push({
        x: L.wx, y: L.wy,
        left: (L.box.x0 - ox) / cell, right: (L.box.x1 - ox) / cell,
        top: (L.box.y0 - oy) / cell, bottom: (L.box.y1 - oy) / cell,
        badgeX: (L.badge.x - ox) / cell, badgeY: (L.badge.y - oy) / cell,
        badgeR: L.badge.r, hitR: L.hitR, col: L.col, row: L.row, empty: L.empty
      });
    }
  }

  /* ───────────────────────── v8: 전장 직접 조작 — 좌표 변환 · 히트 판정 ─────────────────────────
   *  canvasPoint: 화면의 캔버스 사각형(rect)이 view.w×view.h와 다를 때(CSS 변환·전환 애니메이션·
   *  핀치줌·화면 회전)에도 rect 기준 비율로 정확히 view 좌표로 되돌린다. */
  function canvasPoint(ev) {
    var rect = cv.getBoundingClientRect();
    var rw = rect.width || view.w, rh = rect.height || view.h;
    return {
      x: (ev.clientX - rect.left) * (view.w / rw),
      y: (ev.clientY - rect.top) * (view.h / rh)
    };
  }
  function pointToWorld(px, py) {
    var x = (px - (view.ox || 0)) / view.sx;
    var y = (py - (view.oy != null ? view.oy : (view.padTop || 0))) / view.sy;
    return {
      x: Math.max(0.45, Math.min(Z.WORLD.w - 0.45, x)),
      y: Math.max(0.45, Math.min(Z.WORLD.h - 0.45, y))
    };
  }
  function spriteRadius(V) { return Math.max(5.9, (V || view).scale * 0.29); }
  function dist2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }

  function prepZoneDistance(px, py, gi) {
    var L = prepLay && prepLay.groups[gi];
    if (!L) return Infinity;
    var b = L.box;
    var dx = Math.max(b.x0 - px, 0, px - b.x1);
    var dy = Math.max(b.y0 - py, 0, py - b.y1);
    return Math.sqrt(dx * dx + dy * dy);
  }
  function prepGroupAt(px, py) {
    var best = -1, bestD = Infinity;
    for (var gi = 0; gi < save.groups; gi++) {
      var d = prepZoneDistance(px, py, gi);
      if (d < bestD) { bestD = d; best = gi; }
    }
    var pad = Math.max(12, view.scale * 0.85);
    return bestD <= pad ? best : -1;
  }
  /* 손가락 위치 판정 — getPrepLayout()이 그린 그대로의 기하로만 판정한다.
   *  ① 번호 배지(가장 가까운 배지 하나 — 겹치는 곳에서도 의도한 쪽이 이긴다)
   *  ② 병사 스프라이트(그려진 그림 상자와 같은 타원, 가장 가까운 병사)
   *  ③ 그룹 상자 안 빈 곳(탭 선택만) */
  function prepHit(px, py) {
    if (!prepLay) return null;
    var i, k;
    var best = -1, bestD = Infinity;
    for (i = 0; i < prepLay.groups.length; i++) {
      var g = prepLay.groups[i];
      var bd = dist2(px, py, g.badge.x, g.badge.y);
      if (bd <= g.hitR * g.hitR && bd < bestD) { bestD = bd; best = i; }
    }
    if (best >= 0) return { kind: 'group', group: best, onBadge: true };
    var bestU = null, bestUD = Infinity;
    for (i = 0; i < prepLay.groups.length; i++) {
      var ss = prepLay.groups[i].soldiers;
      for (k = 0; k < ss.length; k++) {
        var s = ss[k];
        if (s.uid == null) continue;
        var nx = (px - s.hit.x) / s.hit.rx, ny = (py - s.hit.y) / s.hit.ry;
        var dd = nx * nx + ny * ny;
        if (dd <= 1 && dd < bestUD) { bestUD = dd; bestU = s; }
      }
    }
    if (bestU) return { kind: 'unit', uid: bestU.uid, fromGroup: bestU.unit.groupIndex, unit: bestU.unit };
    for (i = 0; i < prepLay.groups.length; i++) {
      var b = prepLay.groups[i].box;
      if (px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1) return { kind: 'zone', group: i };
    }
    return null;
  }

  /* ───────────────────────── v11: 보관함(오른쪽 아래) · 합성 알림 ─────────────────────────
   *  · 보관함은 준비 화면 하단 버튼 바 바로 위 오른쪽에 붙는다(prepDock의 자식, position:absolute).
   *    resizeField가 준비 화면에만 RESERVE_BAND를 아래 여백으로 더 잡아 전장 격자·그룹·배지가 보관함을 침범하지 않는다.
   *  · 전장 병사 → 보관함(끌어 놓기, Z.toReserve) · 보관함 아이콘 → 그룹(끌어 놓기 또는 톡→그룹 톡, Z.fromReserve)
   *  · 0~6명은 한 줄 컴팩트, 7명 이상은 앞 5명 + '+N' → 머리글/더보기를 누르면 위로 펼친 서랍(스크롤). */
  function trayRect() {
    var el = $('reserveDock');
    if (!el) return null;
    var r = el.getBoundingClientRect();
    return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom };
  }
  function clientInTray(cx, cy) {
    var tr = trayRect();
    if (!tr) return false;
    return cx >= tr.x0 && cx <= tr.x1 && cy >= tr.y0 && cy <= tr.y1;
  }
  function viewPointFromClient(cx, cy) {
    var rect = cv.getBoundingClientRect();
    var rw = rect.width || view.w, rh = rect.height || view.h;
    return { x: (cx - rect.left) * (view.w / rw), y: (cy - rect.top) * (view.h / rh) };
  }
  function bumpReserve() {
    var el = $('reserveDock');
    if (!el) return;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
    setTimeout(function () { el.classList.remove('bump'); }, 360);
  }
  function shakeReserve() {
    var el = $('reserveDock');
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    setTimeout(function () { el.classList.remove('shake'); }, 460);
  }
  function starText(star) { return star >= 3 ? '★★★' : (star === 2 ? '★★' : '★'); }
  function showMergeFlash(text) {
    if (!prepFieldSlot) return;
    var old = document.getElementById('mergeFlash');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var el = document.createElement('div');
    el.className = 'merge-flash';
    el.id = 'mergeFlash';
    var glow = document.createElement('span'); glow.className = 'mf-glow'; glow.setAttribute('aria-hidden', 'true');
    var txt = document.createElement('span'); txt.className = 'mf-text'; txt.textContent = text;
    el.appendChild(glow); el.appendChild(txt);
    prepFieldSlot.appendChild(el);
    setTimeout(function () { if (el && el.parentNode) el.parentNode.removeChild(el); }, 1300);
  }

  /* ───────────────────────── v12: 수동 합성 — 합성 (N) 버튼 · 합성 시트 ─────────────────────────
   *  같은 (병과, 별) 3개 이상이 출전 그룹 + 보관함에 있으면 왼쪽 아래 [합성 (N)] 버튼이 나타난다.
   *  시트에는 후보마다 1:1 아이콘 · '보병 1★×3 → 2★' · [합성] 버튼. 합치면 즉시 목록을 새로 그리고,
   *  더 합칠 후보가 없으면 시트가 스스로 닫힌다. 연쇄 합성은 없다(다시 눌러야 다음 합성). */
  function fmtNum(v) { return String(Math.round(Number(v) * 100) / 100); }
  function renderMergeButton() {
    var btn = $('btnMerge');
    var cands = Z.getMergeCandidates(save);
    var n = cands.length;
    var lab = $('mergeLabel');
    if (lab) lab.textContent = '합성 (' + n + ')';
    if (btn) {
      btn.hidden = n <= 0;
      btn.classList.toggle('show', n > 0);
      btn.setAttribute('aria-label', '합성할 병사 ' + n + '가지 보기');
    }
    return cands;
  }
  function mergeRowText(c) {
    var nm = (Z.UNIT_TYPES[c.type] || Z.UNIT_TYPES.infantry).name;
    return nm + ' ' + c.star + '★×3 → ' + c.nextStar + '★';
  }
  function renderMergeSheet() {
    var list = $('mergeList');
    if (!list) return;
    var cands = Z.getMergeCandidates(save);
    list.innerHTML = '';
    if (!cands.length) { closeMergeModal(); return; }
    for (var i = 0; i < cands.length; i++) {
      (function (c) {
        var row = document.createElement('div');
        row.className = 'merge-row';
        row.setAttribute('data-type', c.type);
        row.setAttribute('data-star', String(c.star));
        var cvI = document.createElement('canvas');
        cvI.width = RESERVE_ICON; cvI.height = RESERVE_ICON; cvI.className = 'merge-ico';
        cvI.setAttribute('aria-hidden', 'true');
        drawChibiIcon(cvI, c.type, 0, c.star, -Math.PI / 2);
        var info = document.createElement('div');
        info.className = 'merge-info';
        var title = document.createElement('b');
        title.className = 'mr-title';
        title.textContent = mergeRowText(c);
        var sub = document.createElement('span');
        sub.className = 'mr-sub';
        var st = Z.unitStats(c.type, c.nextStar);
        sub.textContent = '보유 ' + c.count + '명 · 합성 후 체력 ' + fmtNum(st.hp) + ' · 공격력 ' + fmtNum(st.atk);
        info.appendChild(title);
        info.appendChild(sub);
        var go = document.createElement('button');
        go.type = 'button';
        go.className = 'merge-go pressable';
        go.setAttribute('data-type', c.type);
        go.setAttribute('data-star', String(c.star));
        go.textContent = '합성';
        go.addEventListener('click', function (ev) {
          ev.stopPropagation();
          doManualMerge(c.type, c.star);
        });
        row.appendChild(cvI);
        row.appendChild(info);
        row.appendChild(go);
        list.appendChild(row);
      })(cands[i]);
    }
  }
  function openMergeModal() {
    var m = $('mergeModal');
    if (!m) return;
    closeStatPopup();
    renderMergeSheet();
    var list = $('mergeList');
    if (!list || list.children.length === 0) return;
    m.hidden = false;
    Snd.play('click');
  }
  function closeMergeModal() {
    var m = $('mergeModal');
    if (m && !m.hidden) m.hidden = true;
  }
  function doManualMerge(type, star) {
    var r = Z.manualMerge(save, type, star);
    if (!r || !r.ok) {
      Snd.play('back');
      showToast('합성할 수 없어요');
      renderPrep();
      renderMergeSheet();
      return r;
    }
    persist();
    Snd.play('merge');
    var nm = (Z.UNIT_TYPES[r.type] || Z.UNIT_TYPES.infantry).name;
    var headline = '합성! ' + nm + ' ' + starText(r.star);
    showToast(headline);
    showMergeFlash(headline);
    renderPrep();
    renderMergeSheet();
    return r;
  }

  /* ───────────────────────── v12: 병사 톡 → 스탯 카드 ─────────────────────────
   *  실제 적용 스탯(별 배율 반영: 2★ 체력·공격력 ×2 · 3★ ×4, 이속·공속·사거리는 기본) ·
   *  상성(강함 ×1.3 / 약함 ×0.77) · 보관함 메모 · 합성 가능 안내. */
  function openUnitStatPopup(info) {
    var modal = $('statModal');
    if (!modal || !info) return;
    var st = Z.unitStats(info.type, info.star);
    statPopup = {
      source: info.source || 'prep', type: st.type, star: st.star,
      uid: info.uid != null ? info.uid : null, reserveIndex: info.reserveIndex != null ? info.reserveIndex : null,
      groupIndex: info.groupIndex != null ? info.groupIndex : null, team: info.team || 'player'
    };
    $('statName').textContent = st.name;
    var stars = $('statStars');
    stars.textContent = starText(st.star);
    stars.className = 'stat-stars star' + st.star;
    $('statRole').textContent = st.role || '';
    $('statHp').innerHTML = fmtNum(st.hp) + (st.star > 1 ? '<small>×' + st.starMult + '</small>' : '');
    $('statAtk').innerHTML = fmtNum(st.atk) + (st.star > 1 ? '<small>×' + st.starMult + '</small>' : '');
    $('statMove').textContent = fmtNum(st.moveSpeed);
    $('statAspd').textContent = fmtNum(st.attackSpeed);
    $('statRange').textContent = fmtNum(st.range);
    var advN = st.adv && Z.UNIT_TYPES[st.adv] ? Z.UNIT_TYPES[st.adv].name : '없음';
    var disN = st.dis && Z.UNIT_TYPES[st.dis] ? Z.UNIT_TYPES[st.dis].name : '없음';
    $('statAdv').textContent = '강함 ×' + Z.COUNTER_MUL.adv + ' · ' + advN;
    $('statDis').textContent = '약함 ×' + Z.COUNTER_MUL.dis + ' · ' + disN;
    var note = $('statNote');
    if (info.source === 'reserve') { note.textContent = '보관 중 · 전투 미출전'; note.hidden = false; }
    else if (info.source === 'battle') { note.textContent = statPopup.team === 'enemy' ? '적 유닛' : '전투 중'; note.hidden = false; }
    else { note.textContent = ''; note.hidden = true; }
    var cvI = $('statIcon');
    if (cvI) drawChibiIcon(cvI, st.type, statPopup.groupIndex || 0, st.star, statPopup.team === 'enemy' ? Math.PI / 2 : -Math.PI / 2);
    var total = Z.countUnitStar(save, st.type, st.star);
    var mergeBtn = $('statMergeBtn');
    if (mergeBtn) {
      var canMerge = total >= 3 && st.star < Z.MAX_STAR && info.source !== 'battle';
      mergeBtn.hidden = !canMerge;
      if (canMerge) {
        mergeBtn.textContent = '합성 가능 (' + total + ')';
        mergeBtn.setAttribute('aria-label', '합성 가능 · 같은 병과 ' + total + '개 보유');
      }
    }
    var dep = $('statDeploy');
    if (dep) dep.hidden = !(info.source === 'reserve' && currentScreen === 'prep');
    $('statExtra').textContent = st.star > 1
      ? '별 배율: 체력·공격력 ×' + st.starMult + ' · 이속·공속·사거리는 그대로 · 다른 삼각형 상대는 ×1.0'
      : '1★ 기본 스탯 · 같은 병과 1★ 3명을 합성하면 2★(체력·공격력 ×2) · 다른 삼각형 상대는 ×1.0';
    modal.hidden = false;
    void modal.offsetWidth;
    modal.classList.add('show');
    Snd.play('click');
  }
  function closeStatPopup() {
    statPopup = null;
    var m = $('statModal');
    if (m) { m.hidden = true; m.classList.remove('show'); }
  }
  /* 전투 화면 캔버스 톡 — 살아 있는 유닛의 스프라이트 상자 안인지 판정 */
  function battleUnitAt(px, py) {
    if (!battle) return null;
    var rS = spriteRadius(view);
    var best = null, bestD = Infinity;
    for (var i = 0; i < battle.units.length; i++) {
      var u = battle.units[i];
      if (!u.alive) continue;
      if (u.team === 'enemy') {
        if (battle.fogEnabled && Z.isCellExplored && !Z.isCellExplored(battle, u.x, u.y)) continue;   // 안개 속 적
        if (Z.isUnitStealthed && Z.isUnitStealthed(battle, u)) continue;                                // 수풀 은신 적
      }
      var st = Z.clampStar(u.star || 1), ss = 1 + 0.10 * (st - 1);
      var topBase = u.type === 'cavalry' ? 3.22 : unitTopExt(u.type, false);
      var topExt = topBase * ss + (st >= 2 ? 0.92 : 0);
      var fx = PX(u.x), fy = PY(u.y) + rS * 0.42;
      var sTop = fy - rS * topExt, sBot = fy + rS * 0.16;
      var cx = fx, cy = (sTop + sBot) / 2;
      var rx = Math.max(12.5, rS * (u.type === 'cavalry' ? 1.75 : (u.type === 'shield' ? 1.55 : 1.35)) * ss);
      var ry = Math.max(13.5, (sBot - sTop) / 2 + 2);
      var nx = (px - cx) / rx, ny = (py - cy) / ry;
      var dd = nx * nx + ny * ny;
      if (dd <= 1 && dd < bestD) { bestD = dd; best = u; }
    }
    return best;
  }

  function renderReserve() {
    var dock = $('reserveDock');
    if (!dock) return;
    var entries = Z.reserveEntries ? Z.reserveEntries(save) : [];
    var count = entries.length;
    if (benchSel >= count) benchSel = -1;
    dock.classList.toggle('expanded', !!reserveExpanded);
    dock.classList.toggle('has-many', count > 6);
    dock.classList.toggle('empty', count === 0);
    var cnt = $('reserveCount'); if (cnt) cnt.textContent = String(count);
    var caret = $('reserveCaret'); if (caret) caret.textContent = reserveExpanded ? '▾' : '▴';
    var head = $('reserveHead');
    if (head) head.setAttribute('aria-expanded', reserveExpanded ? 'true' : 'false');
    var body = $('reserveBody');
    if (!body) return;
    body.innerHTML = '';
    if (!count) {
      var empty = document.createElement('div');
      empty.className = 'rv-empty';
      empty.textContent = '여기로 끌어 놓기';
      body.appendChild(empty);
      return;
    }
    var limit = reserveExpanded ? count : (count <= 6 ? count : 5);
    for (var i = 0; i < limit; i++) body.appendChild(makeReserveButton(entries[i], i));
    if (!reserveExpanded && count > 6) {
      var more = document.createElement('button');
      more.type = 'button'; more.className = 'rv-more'; more.id = 'reserveMore';
      more.textContent = '+' + (count - limit);
      more.setAttribute('aria-label', '보관함 ' + (count - limit) + '명 더 보기');
      more.addEventListener('click', function (ev) {
        ev.stopPropagation();
        reserveExpanded = true;
        tapSound('click');
        renderReserve();
      });
      body.appendChild(more);
    }
  }
  function makeReserveButton(entry, idx) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'reserve-unit';
    btn.setAttribute('data-ri', String(idx));
    btn.setAttribute('data-type', entry.type);
    btn.setAttribute('data-star', String(entry.star));
    var uname = (Z.UNIT_TYPES[entry.type] || Z.UNIT_TYPES.infantry).name;
    btn.setAttribute('aria-label', '보관함 ' + uname + (entry.star > 1 ? ' ' + entry.star + '성' : '') + ' ' + (idx + 1) + '번째');
    if (idx === benchSel) btn.classList.add('selected');
    btn.classList.add(entry.star >= 2 ? 'star' + entry.star : 'star1');
    var cvI = document.createElement('canvas');
    cvI.width = RESERVE_ICON; cvI.height = RESERVE_ICON; cvI.className = 'rv-ico';
    btn.appendChild(cvI);
    if (entry.star >= 2) {
      var pips = document.createElement('span');
      pips.className = 'rv-stars';
      pips.textContent = starText(entry.star);
      btn.appendChild(pips);
    }
    drawChibiIcon(cvI, entry.type, 0, entry.star, -Math.PI / 2);
    btn.onpointerdown = function (ev) { onBenchDown(ev, idx, entry, btn); };
    btn.onpointermove = onBenchMove;
    btn.onpointerup = onBenchUp;
    btn.onpointercancel = onBenchCancel;
    return btn;
  }

  function cleanupBenchDrag() {
    if (benchDrag && benchDrag.ghost && benchDrag.ghost.parentNode) benchDrag.ghost.parentNode.removeChild(benchDrag.ghost);
    if (benchDrag && benchDrag.el) benchDrag.el.classList.remove('dragging');
    if (benchDrag) benchDrag.ghost = null;
  }
  function onBenchDown(ev, idx, entry, btn) {
    if (currentScreen !== 'prep') return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    Snd.unlock();
    if (benchDrag || touch) return;
    benchDrag = {
      reserveIndex: idx, type: entry.type, star: entry.star,
      pointerId: ev.pointerId, el: btn,
      sxClient: ev.clientX, syClient: ev.clientY,
      active: false, ghost: null, hoverGroup: -1, hoverFull: false
    };
    try { btn.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
  }
  function startBenchGhost(bd) {
    bd.active = true;
    if (bd.el) bd.el.classList.add('dragging');
    var layer = $('dragLayer');
    if (layer) {
      var ghost = document.createElement('div');
      ghost.className = 'drag-ghost';
      var cg = document.createElement('canvas');
      cg.width = 156; cg.height = 156;
      ghost.appendChild(cg);
      layer.appendChild(ghost);
      drawChibiIcon(cg, bd.type, selGroup, bd.star, -Math.PI / 2);
      bd.ghost = ghost;
    }
    hintSeen = true;
    Snd.play('click');
  }
  function onBenchMove(ev) {
    if (!benchDrag || ev.pointerId !== benchDrag.pointerId) return;
    var bd = benchDrag;
    var dx = ev.clientX - bd.sxClient, dy = ev.clientY - bd.syClient;
    if (!bd.active) {
      if (dx * dx + dy * dy < TAP_SLOP * TAP_SLOP) return;
      startBenchGhost(bd);
    }
    if (bd.ghost) {
      var tilt = Math.max(-9, Math.min(9, dx * 0.14));
      bd.ghost.style.transform = 'translate(' + ev.clientX + 'px,' + ev.clientY + 'px) translate(-50%, -58%) scale(1.18) rotate(' + tilt.toFixed(1) + 'deg)';
    }
    var pt = viewPointFromClient(ev.clientX, ev.clientY);
    var hover = prepGroupAt(pt.x, pt.y);
    bd.hoverGroup = hover;
    bd.hoverFull = (hover >= 0 && Z.groupCounts(save)[hover] >= save.sharedCap);
    if (bd.ghost) bd.ghost.classList.toggle('over-bad', !!bd.hoverFull);
  }
  function onBenchUp(ev) {
    if (!benchDrag || ev.pointerId !== benchDrag.pointerId) return;
    var bd = benchDrag;
    try { if (bd.el) bd.el.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    if (!bd.active) {
      // v12: 톡 — 보관 중인 병사의 스탯 카드를 연다 (그룹 배치는 카드 안의 [그룹에 배치] 버튼이나 끌어 놓기)
      benchDrag = null;
      renderReserve();
      openUnitStatPopup({ source: 'reserve', reserveIndex: bd.reserveIndex, type: bd.type, star: bd.star });
      return;
    }
    cleanupBenchDrag();
    benchDrag = null;
    var hover = bd.hoverGroup;
    if (hover >= 0) {
      var ok = tryDeployBench(hover, bd.reserveIndex);
      if (!ok) renderPrep();
    } else {
      renderPrep();
    }
  }
  function onBenchCancel(ev) {
    if (!benchDrag || ev.pointerId !== benchDrag.pointerId) return;
    cleanupBenchDrag();
    benchDrag = null;
    renderPrep();
  }
  /* 보관함 병사(ri)를 그룹 toGroup에 배치 — 정원이 가득 차면 안내만 하고 보관함에 그대로 둔다 */
  function tryDeployBench(toGroup, fromIdx) {
    var ri = fromIdx == null ? benchSel : fromIdx;
    if (ri < 0 || toGroup < 0) return false;
    var r = Z.fromReserve(save, ri, toGroup);
    if (r && r.ok) {
      benchSel = -1;
      selGroup = toGroup;
      reserveExpanded = false;
      persist();
      Snd.play('place');
      prepSnap = { group: toGroup, t: 0 };
      renderPrep();
      bumpReserve();
      return true;
    }
    if (r && r.reason === 'cap') {
      Snd.play('back');
      showToast('그룹 ' + (toGroup + 1) + ' 정원이 가득 찼어요 · [정원 추가]로 늘리거나 다른 그룹에 놓으세요');
      shakeReserve();
      return false;
    }
    if (r && r.reason === 'reserve') { benchSel = -1; renderReserve(); }
    return false;
  }

  /* ───────────────────────── v6: 병사 끌어서 그룹 이동 · 보관함에 넣기 (고스트·스냅) ───────────────────────── */
  function startUnitDrag(t) {
    t.active = true;
    var layer = $('dragLayer');
    if (!layer) return;
    var ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    var cvG = document.createElement('canvas');
    cvG.width = 156; cvG.height = 156;
    ghost.appendChild(cvG);
    layer.appendChild(ghost);
    var gStar = (save.stars && save.stars[t.uid]) ? save.stars[t.uid] : 1;
    drawChibiIcon(cvG, save.types[t.uid], t.fromGroup, gStar, -Math.PI / 2);
    t.ghost = ghost;
    if (t.unit) t.unit.dragging = true;
    if (pathDraw) pathDraw = null;
    hintSeen = true;
    Snd.unlock();
    Snd.play('click');
  }
  function moveUnitDrag(t, ev) {
    if (t.ghost) {
      var tilt = Math.max(-9, Math.min(9, (ev.clientX - t.sxClient) * 0.14));
      t.ghost.style.transform = 'translate(' + ev.clientX + 'px,' + ev.clientY + 'px) translate(-50%, -58%) scale(1.18) rotate(' + tilt.toFixed(1) + 'deg)';
    }
    var overTray = clientInTray(ev.clientX, ev.clientY);
    t.overReserve = overTray;
    var hover = overTray ? -1 : prepGroupAt(t.x, t.y);
    t.hover = (hover >= 0 && hover !== t.fromGroup) ? hover : -1;
    var dock = $('reserveDock');
    if (dock) dock.classList.toggle('drop-hover', overTray);
    if (t.ghost) {
      t.ghost.style.opacity = (t.hover >= 0 || overTray) ? '1' : '0.9';
      t.ghost.classList.toggle('over-tray', overTray);
    }
  }
  function cleanupUnitDrag(t) {
    if (t.ghost && t.ghost.parentNode) t.ghost.parentNode.removeChild(t.ghost);
    t.ghost = null;
    if (t.unit) t.unit.dragging = false;
    var dock = $('reserveDock');
    if (dock) dock.classList.remove('drop-hover');
  }
  function endUnitDrag(t) {
    var hover = t.hover;
    var overReserve = !!t.overReserve;
    cleanupUnitDrag(t);
    if (overReserve) {
      var rTo = Z.toReserve(save, t.uid);
      if (rTo && rTo.ok) {
        Snd.play('place');
        persist();
        var nm = (Z.UNIT_TYPES[rTo.type] || Z.UNIT_TYPES.infantry).name;
        showToast(nm + (rTo.star > 1 ? ' ' + rTo.star + '성' : '') + ' → 보관함 (' + Z.reserveCount(save) + ')');
        bumpReserve();
        renderPrep();
        return true;
      }
      if (rTo && rTo.reason === 'reserveFull') {
        Snd.play('back');
        showToast('보관함이 가득 찼어요 (최대 ' + Z.MAX_RESERVE + '명)');
      }
      renderPrep();
      return false;
    }
    if (hover < 0 || hover === t.fromGroup) return false;
    var r = Z.moveUnitIndex(save, t.uid, hover);
    if (r && r.ok) {
      selGroup = hover;
      persist();
      Snd.play('place');
      prepSnap = { group: hover, t: 0 };
      renderPrep();
      return true;
    }
    if (r && r.reason === 'cap') {
      Snd.play('back');
      showToast('그룹 ' + (hover + 1) + ' 정원이 가득 찼어요 · [정원 추가]로 늘리거나 보관함에 넣으세요');
      renderPrep();
    }
    return false;
  }

  /* ───────────────────────── v6: 그룹 표식 끌기 = 경로 그리기 · 톡 = 선택 · 두 번 톡 = 지우기 ───────────────────────── */
  function pathLength(raw) {
    var tot = 0;
    for (var i = 1; i < raw.length; i++) {
      var dx = raw[i].x - raw[i - 1].x, dy = raw[i].y - raw[i - 1].y;
      tot += Math.sqrt(dx * dx + dy * dy);
    }
    return tot;
  }
  function clearGroupPath(gi) {
    var plans = getPlans();
    plans[gi].waypoints = [];
    persist();
    Snd.play('back');
    showToast('그룹 ' + (gi + 1) + ' 경로를 지웠어요');
  }
  function selectGroup(gi, quiet) {
    if (gi < 0 || gi >= save.groups) return;
    if (gi !== selGroup) {
      selGroup = gi;
      if (!quiet) { tapSound('click'); }
    }
    updateOrderBtn();   // 같은 그룹을 다시 눌러도 하단 버튼 표시를 항상 맞춘다
  }

  function onFieldDown(ev) {
    /* v12: 전투 화면 — 톡(10px 미만)하면 유닛 스탯 카드(읽기 전용)를 띄운다 */
    if (currentScreen === 'battle') {
      if (!battle || battle.over) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      var bp = canvasPoint(ev);
      battleTap = { pointerId: ev.pointerId, sx: bp.x, sy: bp.y, moved: false };
      return;
    }
    if (currentScreen !== 'prep') return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    if (touch || benchDrag) return;
    ev.preventDefault();
    Snd.unlock();
    var pt = canvasPoint(ev);
    var hit = prepHit(pt.x, pt.y);
    /* v11: 보관함에서 병사를 톡 골라 둔 상태 — 그룹(배지·병사·빈 곳)을 톡 하면 그 그룹에 배치 */
    if (benchSel >= 0) {
      if (!hit) { benchSel = -1; Snd.play('back'); renderReserve(); return; }
      var targetGi = hit.kind === 'unit' ? hit.fromGroup : hit.group;
      if (targetGi != null && targetGi >= 0) tryDeployBench(targetGi, benchSel);
      return;
    }
    if (!hit) return;
    if (hit.kind === 'unit') {
      touch = {
        kind: 'unit', pointerId: ev.pointerId, uid: hit.uid, fromGroup: hit.fromGroup, unit: hit.unit,
        sx: pt.x, sy: pt.y, x: pt.x, y: pt.y, sxClient: ev.clientX, active: false, ghost: null, hover: -1, overReserve: false
      };
    } else if (hit.kind === 'zone') {
      // 병사 상자 안 빈 곳: 탭 선택만 — 경로 그리기·병사 이동 어느 쪽도 가로채지 않는다
      selectGroup(hit.group);
      touch = { kind: 'zone', pointerId: ev.pointerId, group: hit.group, sx: pt.x, sy: pt.y };
      pathDraw = null;
    } else {
      // 그룹 번호 배지: 끌면 그 그룹의 경로 그리기 · 톡 = 선택 · 두 번 톡 = 경로 지우기
      selectGroup(hit.group);
      touch = { kind: 'path', pointerId: ev.pointerId, group: hit.group, sx: pt.x, sy: pt.y, raw: [pointToWorld(pt.x, pt.y)], moved: false, onBadge: true };
      pathDraw = touch;
    }
    try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
  }

  function onFieldMove(ev) {
    if (battleTap && ev.pointerId === battleTap.pointerId) {
      var bpt = canvasPoint(ev);
      if (dist2(bpt.x, bpt.y, battleTap.sx, battleTap.sy) > TAP_SLOP * TAP_SLOP) battleTap.moved = true;
      return;
    }
    if (!touch || ev.pointerId !== touch.pointerId) return;
    var pt = canvasPoint(ev);
    if (touch.kind === 'zone') return; // 빈 곳 끌기 — 아무 일도 하지 않는다
    if (touch.kind === 'unit') {
      touch.x = pt.x; touch.y = pt.y;
      if (!touch.active) {
        var ddx = pt.x - touch.sx, ddy = pt.y - touch.sy;
        if (ddx * ddx + ddy * ddy < TAP_SLOP * TAP_SLOP) return; // 10px 미만 — 아직 탭
        startUnitDrag(touch);
      }
      if (touch.active) moveUnitDrag(touch, ev);
    } else if (touch.kind === 'path') {
      var w = pointToWorld(pt.x, pt.y);
      var last = touch.raw[touch.raw.length - 1];
      var dx = w.x - last.x, dy = w.y - last.y;
      if (dx * dx + dy * dy >= 0.05 * 0.05) {
        touch.raw.push(w);
        if (touch.raw.length > 400) touch.raw.shift();
      }
      if (!touch.moved && dist2(pt.x, pt.y, touch.sx, touch.sy) > TAP_SLOP * TAP_SLOP) { touch.moved = true; hintSeen = true; }
    }
  }

  function onFieldUp(ev) {
    if (battleTap && ev.pointerId === battleTap.pointerId) {
      var bt = battleTap;
      battleTap = null;
      var bpt = canvasPoint(ev);
      if (bt.moved || dist2(bpt.x, bpt.y, bt.sx, bt.sy) > TAP_SLOP * TAP_SLOP) return;
      /* v14: 화공 조준 중이면 — 탭한 타일에 불화살을 떨어뜨린다 */
      if (fireAim) {
        if (!battle || battle.over) { fireAim = false; updateFireUI(); return; }
        var wpt = pointToWorld(bpt.x, bpt.y);
        var fr = Z.useFireAttack(battle, wpt.x, wpt.y);
        fireAim = false;
        updateFireUI();
        drainEvents();
        if (fr.ok) {
          if (fr.ignited) showToast('수풀에 불이 붙었어요 — 인접 수풀로 번져요');
          else showToast('화공 착탄');
        } else showToast(fr.reason === 'empty' ? '화공은 전투당 1회예요' : '지금은 화공을 쓸 수 없어요');
        return;
      }
      var bu = battleUnitAt(bpt.x, bpt.y);
      if (bu) {
        openUnitStatPopup({ source: 'battle', type: bu.type, star: bu.star || 1, team: bu.team, groupIndex: bu.team === 'player' ? bu.groupIndex : 0 });
      }
      return;
    }
    if (!touch || ev.pointerId !== touch.pointerId) return;
    var t = touch;
    touch = null;
    if (t.kind === 'path' && pathDraw === t) pathDraw = null;
    try { cv.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    if (t.kind === 'zone') return;      // 빈 곳 탭 — 선택은 이미 done
    if (t.kind === 'unit') {
      if (t.active) { endUnitDrag(t); return; }
      // v12: 병사를 톡 — 그 병사의 그룹 선택 + 스탯 카드
      selectGroup(t.fromGroup, true);
      var ttype = save.types[t.uid];
      if (ttype) {
        openUnitStatPopup({ source: 'prep', uid: t.uid, type: ttype, star: Z.starOf(save, t.uid), groupIndex: t.fromGroup });
      }
      return;
    }
    // 경로 그리기 / 배지 탭
    var total = pathLength(t.raw);
    if (!t.moved || t.raw.length < 2 || total < 0.35) {
      var now = (window.performance && performance.now) ? performance.now() : Date.now();
      if (lastBadgeTap.group === t.group && now - lastBadgeTap.t < 400) {
        clearGroupPath(t.group);
        lastBadgeTap = { group: -1, t: 0 };
      } else {
        lastBadgeTap = { group: t.group, t: now };
        Snd.play('click');
      }
      updateOrderBtn();
      return;
    }
    var wps = Z.resamplePath(t.raw);
    if (wps.length < 2) return;
    var plans = getPlans();
    plans[t.group].waypoints = wps;
    persist();
    Snd.play('place');
    pathBurst = { group: t.group, t: 0 };
    hintSeen = true;
    lastBadgeTap = { group: -1, t: 0 };
    updateOrderBtn();
  }

  function onFieldCancel(ev) {
    if (battleTap && ev.pointerId === battleTap.pointerId) { battleTap = null; return; }
    if (!touch || ev.pointerId !== touch.pointerId) return;
    var t = touch;
    touch = null;
    if (t.kind === 'path' && pathDraw === t) pathDraw = null;
    if (t.kind === 'unit' && t.active) { cleanupUnitDrag(t); renderPrep(); }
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
    if (selGroup >= save.groups) selGroup = 0;
    var st = stageDef();
    // 미리보기 씬(현재 편성 반영) → 그룹별로 병사를 모아 배치
    scene = buildBattle(1);
    prepLayout();
    $('prepStageNo').textContent = String(curStage);
    $('prepStageName').textContent = st.name;
    $('prepGold').textContent = String(save.gold);
    var enemyEl = $('prepEnemy');
    if (enemyEl) {
      enemyEl.textContent = st.fogOfWar ? ('⚔ 적 전투력 ' + fmtPower(Z.computeTeamPower(st.enemies))) : ('적 ' + Z.enemySummary(st));
    }
    updateOrderBtn();
    renderRecruitButtons();
    renderReserve();
    renderMergeButton();
    var dh = $('drawHint');
    if (dh) dh.classList.toggle('hide', hintSeen || !!pathDraw);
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
      updateFireUI();
    }
  }

  /* v14: 하단 플로팅 [화공] 버튼 — 남은 횟수·조준 중 표시 */
  function updateFireUI() {
    var btn = $('btnFire'), left = $('fireLeft');
    if (!btn || !left) return;
    var n = battle ? (battle.fireUsesLeft || 0) : 0;
    left.textContent = n + '회';
    btn.disabled = !battle || !!battle.over || n <= 0;
    btn.classList.toggle('armed', !!fireAim);
    btn.setAttribute('aria-label', fireAim ? '화공 조준 중 — 불지를 타일을 톡' : '화공 — 누른 뒤 불지를 타일을 톡');
  }

  function fmtPower(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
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
    touch = null; pathDraw = null; prepSnap = null;
    fireAim = false;
    if (benchDrag) { cleanupBenchDrag(); benchDrag = null; }
    benchSel = -1; reserveExpanded = false;
    closeStatPopup(); closeMergeModal();
    rollRandomStage();          // v14: 랜덤 지형 스테이지면 새 시드로 지형·적 편성·배치 재생성(경로도 비움)
    getPlans();
    scene = buildBattle(1);
    persist();
    if (currentScreen === 'prep') { renderPrep(); resizeField(); }
    else showScreen('prep');
  }
  function selectStage(id) {
    enterPrep(id);
  }

  function startBattle(rerollRandom) {
    if (Z.unitCount(save) <= 0) return;
    if (curStage > save.unlocked) curStage = save.unlocked;
    /* v14: 재도전·다시 시작이면 랜덤 스테이지는 새 시드(지형·적 배치·조합 새로) + 경로 비움.
     *   준비 화면에서 출격할 때는 그 화면에 보이던 지형과 적 전력을 그대로 쓴다. */
    if (rerollRandom && rollRandomStage()) { getPlans(); persist(); }
    var seed = (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0;
    battle = buildBattle(seed);
    scene = battle;
    paused = false; acc = 0; fx = [];
    fireAim = false;
    // v6: 전투 속도(speed)는 다시 시작·재도전·페이지를 다시 열어도 유지된다(setSpeed가 저장)
    speed = settings.battleSpeed;
    touch = null; pathDraw = null;
    if (benchDrag) { cleanupBenchDrag(); benchDrag = null; }
    benchSel = -1; reserveExpanded = false;
    closeStatPopup(); closeMergeModal();
    var rd0 = $('reserveDock'); if (rd0) rd0.classList.remove('drop-hover');
    lastHudKey = ''; resultPending = false; resultDelay = 0;
    updateSpeedUI();
    updateFireUI();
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
    touch = null; pathDraw = null;
    fireAim = false;
    closeStatPopup(); closeMergeModal();
    if (benchDrag) { cleanupBenchDrag(); benchDrag = null; }
    benchSel = -1; reserveExpanded = false;
    rollRandomStage();          // v14: 준비 화면으로 돌아가면 랜덤 스테이지는 새 시드
    getPlans();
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
    $('resetInfo').textContent = '스테이지 ' + save.unlocked + '까지 열림 · 병사 ' + Z.unitCount(save) + '명 · 보관함 ' + Z.reserveCount(save) + '명 · 자금 ' + save.gold + '원 · 클리어 ' +
      save.cleared.filter(Boolean).length + '/' + Z.MAX_STAGES;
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

  // 출격 준비 — 전장 직접 조작 (Pointer Events로 iPhone 터치·데스크톱 마우스 공통)
  //  · 그룹 표식/영역을 누르고 끌면 경로 그리기 · 톡 = 그룹 선택 · 두 번 톡 = 경로 지우기
  //  · 병사 캐릭터를 끌면 다른 그룹으로 이동
  $('prepBack').addEventListener('click', function () { tapSound('back'); touch = null; pathDraw = null; showScreen('stages'); });
  cv.addEventListener('pointerdown', onFieldDown);
  cv.addEventListener('pointermove', onFieldMove);
  cv.addEventListener('pointerup', onFieldUp);
  cv.addEventListener('pointercancel', onFieldCancel);

  // 도크 왼쪽 — 선택한 그룹의 방침(어택땅 ↔ 무브) 토글
  $('btnOrder').addEventListener('click', function () {
    if (currentScreen !== 'prep') return;
    var plan = getPlans()[selGroup];
    plan.order = plan.order === 'move' ? 'attack' : 'move';
    persist();
    tapSound('click');
    updateOrderBtn();
    showToast('그룹 ' + (selGroup + 1) + ' · ' + (plan.order === 'move' ? '무브' : '어택땅'));
  });

  // v11: 보관함 머리글 — 톡 하면 위로 펼친 서랍(많을 때 스크롤) / 다시 톡 하면 접기
  var reserveHeadEl = $('reserveHead');
  if (reserveHeadEl) reserveHeadEl.addEventListener('click', function () {
    if (currentScreen !== 'prep') return;
    reserveExpanded = !reserveExpanded;
    tapSound('click');
    renderReserve();
  });

  // v12: 수동 합성 — 합성 (N) 버튼 → 합성 시트, 후보 행의 [합성] → 정확히 3개만 합침
  var btnMergeEl = $('btnMerge');
  if (btnMergeEl) btnMergeEl.addEventListener('click', function () {
    if (currentScreen !== 'prep') return;
    openMergeModal();
  });
  var mergeCloseEl = $('mergeClose');
  if (mergeCloseEl) mergeCloseEl.addEventListener('click', function () { tapSound('back'); closeMergeModal(); });
  var mergeModalEl = $('mergeModal');
  /* 바깥 톡은 click이 아니라 pointerdown으로 닫는다 — 캔버스 톡의 뒤따르는 click이 새 모달을 즉시 닫지 않게 */
  if (mergeModalEl) mergeModalEl.addEventListener('pointerdown', function (ev) { if (ev.target === mergeModalEl) closeMergeModal(); });

  // v12: 스탯 카드 — 닫기·바깥 톡·합성 가능·보관함 배치
  var statCloseEl = $('statClose');
  if (statCloseEl) statCloseEl.addEventListener('click', function () { tapSound('back'); closeStatPopup(); });
  var statCloseBtnEl = $('statCloseBtn');
  if (statCloseBtnEl) statCloseBtnEl.addEventListener('click', function () { tapSound('back'); closeStatPopup(); });
  var statModalEl = $('statModal');
  if (statModalEl) statModalEl.addEventListener('pointerdown', function (ev) { if (ev.target === statModalEl) closeStatPopup(); });
  var statMergeBtnEl = $('statMergeBtn');
  if (statMergeBtnEl) statMergeBtnEl.addEventListener('click', function () {
    if (currentScreen !== 'prep') { closeStatPopup(); return; }
    closeStatPopup();
    openMergeModal();
  });
  var statDeployEl = $('statDeploy');
  if (statDeployEl) statDeployEl.addEventListener('click', function () {
    if (!statPopup || statPopup.source !== 'reserve' || statPopup.reserveIndex == null) return;
    var ri = statPopup.reserveIndex, ty = statPopup.type, st = statPopup.star;
    closeStatPopup();
    if (ri < 0 || ri >= Z.reserveCount(save)) { renderReserve(); return; }
    benchSel = ri;
    Snd.play('click');
    var un = (Z.UNIT_TYPES[ty] || Z.UNIT_TYPES.infantry).name;
    showToast(un + (st > 1 ? ' ' + st + '성' : '') + ' 선택 — 놓을 그룹을 톡 누르세요');
    renderReserve();
  });

  // 하단 버튼 — 병사 랜덤 추가 · 정원 추가(모든 그룹 +1) · 그룹 추가 · 출격
  $('btnRecruit').addEventListener('click', function () {
    if (currentScreen !== 'prep') return;
    var r = Z.recruitUnit(save, selGroup, Math.random);
    if (r.ok) {
      selGroup = r.group;
      persist();
      Snd.unlock();
      Snd.play('buy');
      renderPrep();
      updateOrderBtn();
      showPullPop(r.type, r.group);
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
      getPlans(); // 새 그룹은 빈 경로(어택땅)로 시작
      persist();
      Snd.unlock();
      Snd.play('buy');
      renderPrep();
      updateOrderBtn();
      bumpGold();
    } else handleBuyFail(this, r.reason);
  });
  $('btnStart').addEventListener('click', function () { tapSound('click'); startBattle(false); });

  // 전투
  $('speedBox').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-speed]');
    if (btn) { setSpeed(Number(btn.getAttribute('data-speed'))); updateSpeedUI(); tapSound('click'); return; }
    if (ev.target.closest('#btnPause')) {
      if (battle && !battle.over) {
        paused = !paused;
        $('pausedTag').hidden = !paused;
        updateSpeedUI();
        tapSound('click');
      }
    }
  });
  $('btnRestart').addEventListener('click', function () { tapSound('click'); if (battle) startBattle(true); });
  /* v14: 화공 버튼 — 누르면 조준 모드, 다음 전장 톡에 불화살 */
  $('btnFire').addEventListener('click', function () {
    if (currentScreen !== 'battle' || !battle || battle.over) return;
    if ((battle.fireUsesLeft || 0) <= 0) { showToast('화공은 전투당 1회예요'); return; }
    fireAim = !fireAim;
    tapSound('click');
    updateFireUI();
    if (fireAim) showToast('불지를 타일을 톡 — 수풀에 떨어뜨리면 번져요');
  });
  $('btnGiveUp').addEventListener('click', function () { tapSound('back'); backToPrep(); });
  $('qBgm').addEventListener('click', function () { Snd.unlock(); Snd.toggleBgm(); Snd.play('click'); updateSoundUI(); });
  $('qSfx').addEventListener('click', function () { Snd.unlock(); Snd.toggleSfx(); updateSoundUI(); if (Snd.isSfxOn()) Snd.play('click'); });

  // 결과
  $('rcNext').addEventListener('click', function () {
    tapSound('click');
    if (curStage < Z.MAX_STAGES && save.unlocked > curStage) enterPrep(curStage + 1);
  });
  $('rcRetry').addEventListener('click', function () { tapSound('click'); startBattle(true); });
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
    touch = null; pathDraw = null; pathBurst = null; prepSnap = null;
    if (benchDrag) { cleanupBenchDrag(); benchDrag = null; }
    benchSel = -1; reserveExpanded = false;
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
  /* v8: 주소창 숨김·핀치줌·회전으로 visualViewport가 변해도 캔버스 크기·좌표계를 다시 맞춘다 */
  if (window.visualViewport) {
    try { window.visualViewport.addEventListener('resize', function () {
      if (currentScreen === 'prep' || currentScreen === 'battle') resizeField();
    }); } catch (e) { /* ignore */ }
  }
  window.addEventListener('orientationchange', function () {
    setTimeout(function () { if (currentScreen === 'prep' || currentScreen === 'battle') resizeField(); }, 80);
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
      if (prepSnap) { prepSnap.t += dtReal; if (prepSnap.t > 0.5) prepSnap = null; }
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
        var D_reserve = Z.reserveEntries ? Z.reserveEntries(save) : [];
        var D_reserveCount = D_reserve.length;
        return {
          screen: currentScreen, save: save, settings: settings, curStage: curStage, selGroup: selGroup,
          battle: battle, scene: scene, view: view, speed: speed, paused: paused,
          fireAim: fireAim, fireUsesLeft: battle ? (battle.fireUsesLeft || 0) : 0,
          fogEnabled: !!(scene && scene.fogEnabled), terrainSeed: stageDef().terrainSeed != null ? stageDef().terrainSeed : null,
          terrainKey: stageDef().terrain ? stageDef().terrain.join('') : null,
          enemyPower: stageDef().enemyPower || 0, targetPower: stageDef().targetPower || 0,
          pathDraw: pathDraw ? { group: pathDraw.group, raw: pathDraw.raw.length } : null, touch: touch ? touch.kind : null,
          pathBurst: !!pathBurst, anchors: prepAnchors, prepUid: prepUid, badgeR: badgeRadius(), glyphR: glyphR,
          reserve: D_reserve, reserveCount: D_reserveCount, benchSel: benchSel, reserveExpanded: reserveExpanded,
          mergeCandidates: Z.getMergeCandidates(save),
          mergeLabel: (function () { var el = $('mergeLabel'); return el ? el.textContent : null; })(),
          mergeOpen: (function () { var el = $('mergeModal'); return !!(el && !el.hidden); })(),
          statOpen: statPopup ? (function () {
            var sp = { source: statPopup.source, type: statPopup.type, star: statPopup.star, uid: statPopup.uid, reserveIndex: statPopup.reserveIndex, groupIndex: statPopup.groupIndex, team: statPopup.team };
            var m = $('statModal'); sp.visible = !!(m && !m.hidden); return sp;
          })() : null,
          statVisible: (function () { var m = $('statModal'); return !!(m && !m.hidden); })(),
          capLabel: (function () { var el = $('capLabel'); return el ? el.textContent : null; })(),
          groupLabel: (function () { var el = $('groupLabel'); return el ? el.textContent : null; })(),
          benchDrag: benchDrag ? { reserveIndex: benchDrag.reserveIndex, active: benchDrag.active, hoverGroup: benchDrag.hoverGroup } : null,
          overReserve: !!(touch && touch.overReserve),
          reserveRect: (function () { var el = $('reserveDock'); if (!el) return null; var rr = el.getBoundingClientRect(); return { x: rr.left, y: rr.top, w: rr.width, h: rr.height, right: rr.right, bottom: rr.bottom }; })(),
          dockRect: (function () { var el = $('prepDock'); if (!el) return null; var rr = el.getBoundingClientRect(); return { x: rr.left, y: rr.top, w: rr.width, h: rr.height, top: rr.top }; })(),
          prepLayout: prepLay ? prepLay.groups.map(function (g) {
            return {
              gi: g.gi, col: g.col, row: g.row, x: g.x, y: g.y, r: g.r, wx: g.wx, wy: g.wy,
              box: g.box, badge: g.badge, badgeOuterR: g.badgeOuterR, hitR: g.hitR, empty: g.empty,
              soldiers: g.soldiers.map(function (s) {
                return { uid: s.uid, type: s.type, star: s.star, x: s.x, y: s.y, wx: s.wx, wy: s.wy, top: s.top, bottom: s.bottom, left: s.left, right: s.right, hit: s.hit };
              })
            };
          }) : null,
          facings: scene ? scene.units.map(function (u) {
            var fi = facingInfo(u.facing);
            return { id: u.id, team: u.team, type: u.type, star: u.star || 1, facing: u.facing, view: fi.view, side: fi.side };
          }) : null,
          battleLog: battle && battle.__log ? battle.__log : null,
          sound: Snd.getSettings(), soundTrack: Snd.getTrack(), soundUnlocked: Snd.isUnlocked(),
          fxCount: fx.length
        };
      },
      prepHitAt: function (x, y) { var h = prepHit(x, y); return h ? { kind: h.kind, group: h.group != null ? h.group : null, uid: h.uid != null ? h.uid : null, fromGroup: h.fromGroup != null ? h.fromGroup : null } : null; },
      selectGroup: function (gi) { selectGroup(gi, true); return selGroup; },
      clearPath: function (gi) { clearGroupPath(gi); return getPlans()[gi].waypoints.length; }
    };
  }
  boot();
})();
