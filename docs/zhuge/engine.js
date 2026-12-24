/* 제갈량 · ZHUGE v2 — 전략 자동 전투 시뮬레이션 코어
 * 브라우저(window.ZHUGE)와 Node(module.exports) 양쪽에서 쓴다.
 * 테스트: tests/zhuge-engine.test.js
 *
 *  · 지형 표(TERRAIN): flat(평지) · hill(언덕: 피해 +10% · 회피 +10% · 사거리 +10%)
 *                      · river(강: 모든 능력 -10% — 피해·이속·공속·사거리 ×0.9, 받는 피해 ×1.1)
 *  · 병사 표(UNIT_TYPES): infantry(보병) · archer(궁수 — 원거리, 화살 투사체)
 *      새 병과는 UNIT_TYPES에 한 줄 추가하면 고용·편성·진형·전투가 그대로 따라온다.
 *  · 그룹 명령: 어택땅(attack) · 무브(move + 선택 홀드 60초) · 홀드(hold) · 자유 공격(free)
 *  · 진형: 앞줄 보병 · 뒷줄 궁수 (computeSlots)
 *  · 전투 중 개입 없음 — 한 번 step()을 돌리면 규칙만으로 끝까지 진행된다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ZHUGE = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var WORLD = { w: 16, h: 10 };

  /* ── 지형 표 ─────────────────────────────────────────────
   * 새 지형(숲·늪·다리·성벽)은 여기에 한 줄 추가하면 된다.
   *  dmgMul      : 이 칸에 선 유닛이 주는 피해 배율
   *  eva         : 이 칸에 선 유닛이 공격을 피할 확률
   *  rangeMul    : 이 칸에 선 유닛의 공격 사거리 배율
   *  moveMul     : 이 칸을 지날 때 이동 속도 배율
   *  atkSpeedMul : 이 칸에 선 유닛의 공격 속도 배율
   *  vuln        : 이 칸에 선 유닛이 받는 피해 배율
   */
  var TERRAIN = {
    flat: { id: 'flat', name: '평지', glyph: '.', dmgMul: 1, eva: 0, rangeMul: 1, moveMul: 1, atkSpeedMul: 1, vuln: 1, desc: '기본 지형' },
    hill: { id: 'hill', name: '언덕', glyph: '^', dmgMul: 1.1, eva: 0.1, rangeMul: 1.1, moveMul: 1, atkSpeedMul: 1, vuln: 1, desc: '피해 +10% · 회피 +10% · 사거리 +10%' },
    river: { id: 'river', name: '강', glyph: '~', dmgMul: 0.9, eva: 0, rangeMul: 0.9, moveMul: 0.9, atkSpeedMul: 0.9, vuln: 1.1, desc: '모든 능력 -10% (주는 피해·이동·공격 속도·사거리 ×0.9, 받는 피해 ×1.1)' }
  };
  var GLYPH_TO_TERRAIN = { '.': 'flat', '^': 'hill', '~': 'river' };

  /* ── 병사 표 ─────────────────────────────────────────────
   * 새 병사(방패병·기병 등)는 여기에 추가하면 된다.
   *  baseCost : 고용 기본가 (n번째 구매 비용 = round(baseCost × 1.3^n))
   *  ranged   : 원거리 유닛이면 true → 화살 투사체 발사
   */
  var UNIT_TYPES = {
    infantry: {
      id: 'infantry', name: '보병', glyph: '보', role: '근접 · 앞줄',
      hp: 10, atk: 1, moveSpeed: 1, attackSpeed: 1, range: 1,
      aggro: 2.0, radius: 0.27, baseCost: 10, ranged: false,
      desc: '체력 10 · 공격 1 · 이속 1 · 공속 1 · 사거리 1'
    },
    archer: {
      id: 'archer', name: '궁수', glyph: '궁', role: '원거리 · 뒷줄',
      hp: 6, atk: 1.4, moveSpeed: 1, attackSpeed: 1.0, range: 3.5,
      aggro: 4.2, radius: 0.27, baseCost: 15, ranged: true,
      desc: '체력 6 · 공격 1.4 · 이속 1 · 공속 1.0 · 사거리 3.5'
    }
  };
  var UNIT_TYPE_LIST = Object.keys(UNIT_TYPES).map(function (k) { return UNIT_TYPES[k]; });

  /* ── 시간·규칙 상수 ── */
  var DT = 1 / 60;
  var WINDUP = 0.14;          // 공격 모션 후 피해 판정까지
  var SWING_TIME = 0.34;      // 공격 모션 길이(렌더러용)
  var ARRIVE_RADIUS = 0.18;   // 중간 웨이포인트 통과 판정
  var FINAL_ARRIVE_RADIUS = 0.22; // 마지막 목적지 슬롯 도착 판정
  var FORMATION_SPACING = 0.58;   // 도착 시 일렬 횡대 간격
  var FORMATION_ROW = 0.64;       // 뒷줄(궁수)이 앞줄(보병) 뒤로 물러서는 거리
  var SEPARATION_MIN = 0.54;  // 유닛끼리 겹치지 않는 최소 거리
  var HOLD_SECONDS = 60;      // 홀드 최대 시간(게임 시간)
  var SUDDEN_DEATH_SECONDS = 150; // 이후 모든 그룹 자유 공격
  var MAX_BATTLE_SECONDS = 240;   // 강제 종료(남은 HP 비교)
  var ARROW_SPEED = 8.5;      // 화살 투사체 속도(칸/초)

  /* ── 경제 ── */
  var START_GOLD = 20;
  var START_UNITS = 3;
  var START_TYPES = ['infantry', 'infantry', 'infantry']; // 시작 편성: 보병 3 (기존 유지)
  var BASE_GROUP_CAP = 3;
  var MAX_GROUPS = 4;
  var MAX_STAGES = 5;

  /* 점진적 비용 상승 */
  function unitCost(typeId, n) {
    var t = UNIT_TYPES[typeId] || UNIT_TYPES.infantry;
    return Math.round(t.baseCost * Math.pow(1.3, n));
  }
  function soldierCost(n) { return unitCost('infantry', n); } // 10 → 13 → 17 → 22 → 29 → 37 ...
  function archerCost(n) { return unitCost('archer', n); }    // 15 → 20 → 25 → 33 → 43 → 56 ...
  function capCost(n) { return Math.round(20 * Math.pow(1.6, n)); }     // 20 → 32 → 51 → 82 → 131 ...
  function groupCost(n) { return Math.round(50 * Math.pow(1.6, n)); }   // 50 → 80 → 128 ...

  /* ── 시드 RNG (회피 판정·동시 타격 템포) ── */
  function mulberry32(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ── 지형 만들기: 언덕·강 사각형 목록 → 16×10 글자 지도 ──
   * 겹침 우선순위: hill > river > flat
   */
  function inRects(rects, c, r) {
    for (var i = 0; i < (rects || []).length; i++) {
      var q = rects[i];
      if (c >= q.x0 && c < q.x1 && r >= q.y0 && r < q.y1) return true;
    }
    return false;
  }
  function buildTerrain(hills, rivers) {
    var rows = [];
    for (var r = 0; r < WORLD.h; r++) {
      var row = '';
      for (var c = 0; c < WORLD.w; c++) {
        if (inRects(hills, c, r)) row += '^';
        else if (inRects(rivers, c, r)) row += '~';
        else row += '.';
      }
      rows.push(row);
    }
    return rows;
  }

  /* ═════════════════════════════════════════════════════════
   *  스테이지 5개
   *   1 평지 입문 · 2 중앙 언덕 · 3 강가 우회 · 4 적 언덕 매복 · 5 강 건너 방어전
   *   3·5스테이지에 강 — 강을 건너는 적은 모든 능력 -10%, 받는 피해 +10%
   * ═════════════════════════════════════════════════════════ */
  var STAGE_DEFS = [
    {
      id: 1,
      name: '평지 3 vs 3',
      sub: '기본기 — 경로를 찍고 어택땅',
      hills: [], rivers: [],
      playerSpawns: [[1.9, 4.4], [1.9, 5.0], [1.9, 5.6], [1.9, 3.8], [1.9, 6.2], [1.9, 3.2], [1.9, 6.8], [1.9, 2.6], [1.9, 7.4], [1.9, 8.0]],
      defaultPlan: { order: 'attack', hold: false, waypoints: [{ x: 12.6, y: 5.0 }] },
      enemies: [
        { name: '보초 부대', count: 3, spawns: [[13.2, 4.4], [13.2, 5.0], [13.2, 5.6], [13.2, 3.8], [13.2, 6.2], [13.2, 3.2], [13.2, 6.8], [13.2, 2.6]], order: 'attack', hold: false, waypoints: [{ x: 7.5, y: 5.0 }, { x: 2.4, y: 5.0 }] }
      ],
      reward: 40, repeat: 10,
      hint: '그룹 1의 경로를 찍고 [어택땅]으로 [전투 시작]. 보병이 앞줄, 궁수가 뒷줄을 지켜요.'
    },
    {
      id: 2,
      name: '중앙 언덕',
      sub: '무브 + 홀드로 능선을 먼저 차지',
      hills: [{ x0: 3, x1: 13, y0: 4, y1: 5 }], rivers: [],
      playerSpawns: [[1.8, 7.2], [1.8, 7.8], [1.8, 8.4], [1.8, 6.6], [1.8, 9.0], [1.8, 6.0], [1.8, 9.4], [2.4, 7.5], [2.4, 8.7], [1.8, 5.4]],
      defaultPlan: { order: 'attack', hold: false, waypoints: [{ x: 13.6, y: 7.8 }] },
      enemies: [
        { name: '적 본대', count: 4, spawns: [[14.2, 6.9], [14.2, 7.5], [14.2, 8.1], [14.2, 8.7], [14.2, 6.3], [14.2, 9.3], [14.2, 5.7], [14.2, 9.9]], order: 'attack', hold: false, waypoints: [{ x: 2.2, y: 7.8 }] }
      ],
      reward: 55, repeat: 10,
      hint: '적은 평지로 다가와요. [무브] + [홀드]로 능선 한가운데에 먼저 올라가 받아 치면 유리해요.'
    },
    {
      id: 3,
      name: '강가 우회',
      sub: '강을 건너오는 적을 언덕에서 맞이하기',
      hills: [{ x0: 3, x1: 7, y0: 4, y1: 5 }],
      rivers: [{ x0: 7, x1: 9, y0: 1, y1: 9 }],
      playerSpawns: [[1.8, 7.8], [1.8, 8.4], [1.8, 9.0], [1.8, 7.2], [1.8, 9.6], [1.8, 6.6], [2.4, 8.1], [2.4, 8.7], [1.8, 6.0], [2.6, 9.2]],
      defaultPlan: { order: 'attack', hold: false, waypoints: [{ x: 11.5, y: 6.0 }] },
      enemies: [
        { name: '적 추격대', count: 5, spawns: [[13.8, 7.6], [13.8, 8.2], [13.8, 8.8], [13.8, 9.4], [13.8, 7.0], [13.8, 9.7], [14.4, 8.2], [14.4, 8.8]], order: 'attack', hold: false, waypoints: [{ x: 10.8, y: 5.6 }, { x: 2.6, y: 6.2 }] },
        { name: '적 궁수', count: 1, unit: 'archer', spawns: [[14.6, 8.2], [14.6, 8.8]], order: 'attack', hold: false, waypoints: [{ x: 10.8, y: 5.6 }, { x: 2.6, y: 6.2 }] }
      ],
      reward: 65, repeat: 10,
      hint: '강 위 유닛은 모든 능력이 10% 떨어지고 받는 피해는 10% 커져요. 언덕(왼쪽 위)에 [무브]+[홀드]로 자리 잡으면 강을 건너는 적을 궁수로 유리하게 쏠 수 있어요.'
    },
    {
      id: 4,
      name: '적 언덕 매복',
      sub: '적이 능선을 차지했다 — 병력을 키워 공략',
      hills: [{ x0: 6, x1: 13, y0: 3, y1: 4 }], rivers: [],
      playerSpawns: [[1.7, 4.8], [1.7, 5.4], [1.7, 6.0], [1.7, 4.2], [1.7, 6.6], [1.7, 3.6], [1.7, 7.2], [1.7, 3.0], [2.3, 5.1], [1.7, 7.8]],
      defaultPlan: { order: 'attack', hold: false, waypoints: [{ x: 9.2, y: 3.5 }] },
      enemies: [
        { name: '언덕 수비대', count: 8, spawns: [[6.85, 3.5], [7.4, 3.5], [7.95, 3.5], [8.5, 3.5], [9.05, 3.5], [9.6, 3.5], [10.15, 3.5], [10.7, 3.5], [11.25, 3.5], [11.8, 3.5], [12.35, 3.5]], order: 'hold', hold: true, waypoints: [] },
        { name: '언덕 궁수', count: 2, unit: 'archer', spawns: [[11.4, 3.5], [12.0, 3.5], [12.5, 3.5]], order: 'hold', hold: true, waypoints: [] }
      ],
      reward: 80, repeat: 10,
      hint: '능선 위 적은 강해요. 병사를 더 뽑고, 정면 대신 옆으로 돌거나 홀드가 풀릴 때를 노려 보세요. 궁수를 뒤에 두면 능선 위 적을 먼저 깎을 수 있어요.'
    },
    {
      id: 5,
      name: '강 건너 방어전',
      sub: '강과 언덕을 등지고 수적 열세 막아 내기',
      hills: [{ x0: 4, x1: 8, y0: 4, y1: 6 }],
      rivers: [{ x0: 8, x1: 10, y0: 0, y1: 10 }],
      playerSpawns: [[1.6, 7.0], [1.6, 7.6], [1.6, 8.2], [1.6, 6.4], [1.6, 8.8], [1.6, 5.8], [1.6, 9.4], [2.2, 7.3], [2.2, 8.5], [1.6, 9.9]],
      defaultPlan: { order: 'move', hold: true, waypoints: [{ x: 6.0, y: 4.5 }] },
      enemies: [
        { name: '적 대군', count: 8, spawns: [[14.2, 6.9], [14.2, 7.5], [14.2, 8.1], [14.2, 8.7], [14.2, 6.3], [14.2, 9.3], [14.2, 5.7], [14.2, 9.9]], order: 'attack', hold: false, waypoints: [{ x: 11.2, y: 5.4 }, { x: 2.0, y: 7.6 }] },
        { name: '적 궁수', count: 2, unit: 'archer', spawns: [[14.6, 4.6], [14.6, 5.2]], order: 'attack', hold: false, waypoints: [{ x: 11.2, y: 5.4 }, { x: 2.0, y: 7.6 }] }
      ],
      reward: 100, repeat: 10,
      hint: '무브 + 홀드로 강둑 언덕을 지키세요. 적은 강을 건너느라 10% 약해지고, 언덕 위 우리 궁수는 사거리가 길어 강 위의 적을 일방적으로 쏠 수 있어요. 홀드는 60초 뒤 자유 공격으로 바뀝니다.'
    }
  ];

  /* 지형 문자열을 붙여 스테이지 객체로 만든다 */
  function buildStage(def) {
    var copy = {};
    for (var k in def) if (Object.prototype.hasOwnProperty.call(def, k)) copy[k] = def[k];
    copy.hills = def.hills || [];
    copy.rivers = def.rivers || [];
    copy.terrain = buildTerrain(copy.hills, copy.rivers);
    return copy;
  }
  var STAGES = STAGE_DEFS.map(buildStage);

  function stageById(id) { return STAGES[id - 1] || STAGES[0]; }

  /* ── 지형 조회 ── */
  function terrainAtXY(terrain, x, y) {
    var c = Math.floor(x), r = Math.floor(y);
    if (c < 0) c = 0; else if (c >= WORLD.w) c = WORLD.w - 1;
    if (r < 0) r = 0; else if (r >= WORLD.h) r = WORLD.h - 1;
    var g = terrain[r].charAt(c);
    return TERRAIN[GLYPH_TO_TERRAIN[g] || 'flat'];
  }

  /* ═════════════════════════════════════════════════════════
   *  세이브(경제·편성) v2
   *   · types[i]  : i번째 병사의 병과 id
   *   · assign[i] : i번째 병사의 소속 그룹
   *   · bought[type] : 병과별 구매 수(점진적 비용의 지수)
   * ═════════════════════════════════════════════════════════ */
  function newSave() {
    return {
      v: 2,
      gold: START_GOLD,
      bought: { infantry: 0, archer: 0 },
      types: START_TYPES.slice(),
      capUps: 0,                     // 그룹 정원 +1 업그레이드 누적 횟수
      groupUps: 0,                   // 그룹 수 +1 업그레이드 누적 횟수
      groupCaps: [BASE_GROUP_CAP],   // 그룹별 정원
      assign: [0, 0, 0],             // 병사별 소속 그룹
      unlocked: 1,                   // 열린 최대 스테이지
      cleared: [false, false, false, false, false],
      stage: 1,                      // 현재 보고 있는 스테이지
      plans: {}                      // { stageId: [{order,hold,waypoints}] }
    };
  }

  function isTypeId(t) { return !!UNIT_TYPES[t]; }

  /* v1(또는 손상된) 세이브 → v2 세이브로 안전하게 변환 */
  function migrateSave(raw) {
    var base = newSave();
    if (!raw || typeof raw !== 'object') return base;
    if (raw.v !== 1 && raw.v !== 2) return base;
    var out = newSave();
    var num = function (v, d) { v = Number(v); return isFinite(v) ? v : d; };
    var int = function (v, d) { return Math.round(num(v, d)); };

    out.gold = Math.max(0, Math.round(num(raw.gold, base.gold)));

    /* 병과·구매 수 */
    if (raw.v === 1) {
      var purchasedV1 = Math.max(0, int(raw.purchased, 0));
      out.types = [];
      for (var i = 0; i < START_UNITS + purchasedV1; i++) out.types.push('infantry');
      out.bought = { infantry: purchasedV1, archer: 0 };
    } else {
      var types = [];
      if (Array.isArray(raw.types)) {
        for (var t = 0; t < raw.types.length; t++) types.push(isTypeId(raw.types[t]) ? raw.types[t] : 'infantry');
      }
      if (!types.length) types = START_TYPES.slice();
      out.types = types;
      out.bought = { infantry: 0, archer: 0 };
      var b = raw.bought && typeof raw.bought === 'object' ? raw.bought : {};
      for (var key in UNIT_TYPES) {
        if (Object.prototype.hasOwnProperty.call(UNIT_TYPES, key)) out.bought[key] = Math.max(0, int(b[key], 0));
      }
      // 구매 수가 병과별 보유 수(시작 지급분 제외)보다 작으면 끌어올린다
      var owned = { infantry: 0, archer: 0 };
      for (var oi = 0; oi < out.types.length; oi++) owned[out.types[oi]] = (owned[out.types[oi]] || 0) + 1;
      for (var key2 in owned) {
        var giftCount = 0;
        for (var si = 0; si < START_TYPES.length; si++) if (START_TYPES[si] === key2) giftCount++;
        var minimum = Math.max(0, owned[key2] - giftCount);
        if (out.bought[key2] < minimum) out.bought[key2] = minimum;
      }
    }

    /* 그룹 정원 */
    var caps = [];
    if (Array.isArray(raw.groupCaps)) {
      for (var ci = 0; ci < raw.groupCaps.length && ci < MAX_GROUPS; ci++) caps.push(Math.max(1, Math.min(12, int(raw.groupCaps[ci], BASE_GROUP_CAP))));
    }
    if (!caps.length) caps = base.groupCaps.slice();
    out.groupCaps = caps;
    out.capUps = Math.max(0, int(raw.capUps, 0));
    out.groupUps = Math.max(0, int(raw.groupUps, caps.length - 1));

    /* 병사별 소속 그룹 (정원이 넘치면 자리가 있는 그룹으로 재배치) */
    var assign = [];
    var count = out.types.length;
    var used = [];
    for (var g = 0; g < caps.length; g++) used.push(0);
    for (var a = 0; a < count; a++) {
      var want = Array.isArray(raw.assign) ? int(raw.assign[a], 0) : 0;
      if (want < 0 || want >= caps.length) want = 0;
      if (used[want] >= caps[want]) {
        var found = -1;
        for (var g2 = 0; g2 < caps.length; g2++) if (used[g2] < caps[g2]) { found = g2; break; }
        want = found >= 0 ? found : 0;
      }
      used[want]++;
      assign.push(want);
    }
    out.assign = assign;

    /* 스테이지 진행 */
    var cleared = [];
    for (var s = 0; s < MAX_STAGES; s++) cleared.push(!!(raw.cleared && raw.cleared[s]));
    out.cleared = cleared;
    var unlocked = Math.max(1, Math.min(MAX_STAGES, int(raw.unlocked, 1)));
    for (var s2 = 0; s2 < MAX_STAGES - 1; s2++) if (cleared[s2] && unlocked < s2 + 2) unlocked = s2 + 2;
    out.unlocked = unlocked;
    out.stage = Math.max(1, Math.min(unlocked, int(raw.stage, 1)));
    out.plans = (raw.plans && typeof raw.plans === 'object' && !Array.isArray(raw.plans)) ? raw.plans : {};
    return out;
  }

  function unitCount(save) { return save.types.length; }
  function groupCount(save) { return save.groupCaps.length; }
  function totalCapacity(save) {
    var n = 0;
    for (var i = 0; i < save.groupCaps.length; i++) n += save.groupCaps[i];
    return n;
  }
  function groupCounts(save) {
    var out = [];
    for (var i = 0; i < save.groupCaps.length; i++) out.push(0);
    for (var j = 0; j < save.assign.length; j++) {
      var g = save.assign[j];
      if (g >= 0 && g < out.length) out[g]++;
    }
    return out;
  }
  /* 그룹별 병과 구성: [{infantry: n, archer: n}, ...] */
  function groupTypeCounts(save) {
    var out = [];
    for (var i = 0; i < save.groupCaps.length; i++) {
      var rec = {};
      for (var k in UNIT_TYPES) if (Object.prototype.hasOwnProperty.call(UNIT_TYPES, k)) rec[k] = 0;
      out.push(rec);
    }
    for (var j = 0; j < save.types.length; j++) {
      var g = save.assign[j];
      if (g >= 0 && g < out.length) {
        var ty = isTypeId(save.types[j]) ? save.types[j] : 'infantry';
        out[g][ty] = (out[g][ty] || 0) + 1;
      }
    }
    return out;
  }
  /* 그룹별 병과 목록(전투 생성용): [['infantry','archer'], ...] */
  function groupUnitTypes(save) {
    var out = [];
    for (var i = 0; i < save.groupCaps.length; i++) out.push([]);
    for (var j = 0; j < save.types.length; j++) {
      var g = save.assign[j];
      if (g >= 0 && g < out.length) out[g].push(isTypeId(save.types[j]) ? save.types[j] : 'infantry');
    }
    return out;
  }

  function boughtOf(save, typeId) {
    return (save.bought && save.bought[typeId]) || 0;
  }
  function currentUnitCost(save, typeId) { return unitCost(typeId, boughtOf(save, typeId)); }
  function canBuyUnit(save, typeId) {
    if (!isTypeId(typeId)) return false;
    return save.gold >= currentUnitCost(save, typeId) && unitCount(save) < totalCapacity(save);
  }
  function buyUnit(save, typeId, groupIndex) {
    typeId = isTypeId(typeId) ? typeId : 'infantry';
    var cost = currentUnitCost(save, typeId);
    if (save.gold < cost) return { ok: false, reason: 'gold' };
    if (unitCount(save) >= totalCapacity(save)) return { ok: false, reason: 'cap' };
    save.gold -= cost;
    if (!save.bought) save.bought = { infantry: 0, archer: 0 };
    save.bought[typeId] = boughtOf(save, typeId) + 1;
    // 지정 그룹에 자리가 있으면 그곳에, 아니면 빈자리가 있는 첫 그룹에 배치
    var counts = groupCounts(save);
    var gi = -1;
    if (groupIndex != null && groupIndex >= 0 && groupIndex < save.groupCaps.length && counts[groupIndex] < save.groupCaps[groupIndex]) gi = groupIndex;
    if (gi < 0) {
      for (var i = 0; i < save.groupCaps.length; i++) {
        if (counts[i] < save.groupCaps[i]) { gi = i; break; }
      }
    }
    if (gi < 0) gi = 0;
    save.types.push(typeId);
    save.assign.push(gi);
    return { ok: true, cost: cost, group: gi, type: typeId };
  }
  /* v1 호환: 보병 고용 */
  function canBuySoldier(save) { return canBuyUnit(save, 'infantry'); }
  function buySoldier(save, groupIndex) { return buyUnit(save, 'infantry', groupIndex); }

  function capUpgradeCost(save) { return capCost(save.capUps); }
  function buyCap(save, groupIndex) {
    var gi = groupIndex || 0;
    if (gi < 0 || gi >= save.groupCaps.length) return { ok: false, reason: 'group' };
    var cost = capUpgradeCost(save);
    if (save.gold < cost) return { ok: false, reason: 'gold' };
    save.gold -= cost;
    save.capUps += 1;
    save.groupCaps[gi] += 1;
    return { ok: true, cost: cost, group: gi };
  }
  function groupUpgradeCost(save) { return groupCost(save.groupUps); }
  function buyGroup(save) {
    var cost = groupUpgradeCost(save);
    if (save.gold < cost) return { ok: false, reason: 'gold' };
    if (save.groupCaps.length >= MAX_GROUPS) return { ok: false, reason: 'max' };
    save.gold -= cost;
    save.groupUps += 1;
    save.groupCaps.push(BASE_GROUP_CAP);
    return { ok: true, cost: cost };
  }
  /* 그룹 간 병사 이동 (typeId를 주면 그 병과만 옮긴다) */
  function moveUnit(save, fromGroup, toGroup, typeId) {
    if (fromGroup === toGroup) return { ok: false, reason: 'same' };
    if (fromGroup < 0 || fromGroup >= save.groupCaps.length || toGroup < 0 || toGroup >= save.groupCaps.length) return { ok: false, reason: 'group' };
    var counts = groupCounts(save);
    if (!counts[fromGroup] || counts[toGroup] >= save.groupCaps[toGroup]) return { ok: false, reason: 'cap' };
    // 뒤에서부터 옮겨야 인덱스가 안정적
    for (var i = save.assign.length - 1; i >= 0; i--) {
      if (save.assign[i] !== fromGroup) continue;
      if (typeId && save.types[i] !== typeId) continue;
      save.assign[i] = toGroup;
      return { ok: true, index: i, type: save.types[i] };
    }
    return { ok: false, reason: 'none' };
  }

  /* 스테이지 승리 보상: 첫 클리어는 큰 보상, 반복 클리어는 소액(파밍 방지) */
  function grantReward(save, stageId) {
    var st = stageById(stageId);
    var idx = st.id - 1;
    var first = !save.cleared[idx];
    var amount = first ? st.reward : st.repeat;
    save.gold += amount;
    save.cleared[idx] = true;
    if (save.unlocked < st.id + 1 && st.id < MAX_STAGES) save.unlocked = st.id + 1;
    return { first: first, amount: amount };
  }

  /* 세이브 → 출전 편성 (그룹별 병사 수) */
  function countsFromSave(save) { return groupCounts(save); }

  /* 세이브 → 스테이지 작전 계획 */
  function plansForStage(save, stageId) {
    var st = stageById(stageId);
    var saved = save.plans && save.plans[String(st.id)];
    var out = [];
    var gcount = save.groupCaps.length;
    for (var gi = 0; gi < gcount; gi++) {
      var base = (saved && saved[gi]) ? saved[gi] : null;
      if (base) {
        out.push({
          order: base.order === 'move' ? 'move' : 'attack',
          hold: !!base.hold,
          waypoints: (base.waypoints || []).map(function (w) { return { x: w.x, y: w.y }; })
        });
      } else {
        // 모든 그룹이 스테이지 기본 계획으로 시작한다(그룹이 늘어도 함께 움직이게)
        // 2번째 그룹부터는 기본 목적지를 살짝 뒤로 물려 같은 자리에서 겹치지 않게 한다
        var stagger = gi === 0 ? 0 : 0.8 * gi;
        out.push({
          order: st.defaultPlan.order,
          hold: !!st.defaultPlan.hold,
          waypoints: st.defaultPlan.waypoints.map(function (w) {
            return { x: Math.max(0.6, Math.min(WORLD.w - 0.6, w.x - stagger)), y: w.y };
          })
        });
      }
    }
    return out;
  }

  /* ═════════════════════════════════════════════════════════
   *  전투 생성
   *  opts: { stageId | stage, counts:[3 | ['infantry','archer'], ...],
   *          plans:[{order,hold,waypoints}], seed }
   *   counts의 각 항목은 숫자(보병 N명) 또는 병과 id 배열
   * ═════════════════════════════════════════════════════════ */
  function normalizeGroupTypes(c) {
    if (Array.isArray(c)) {
      return c.map(function (t) { return isTypeId(t) ? t : 'infantry'; });
    }
    var n = Math.max(0, Math.floor(Number(c) || 0));
    var out = [];
    for (var i = 0; i < n; i++) out.push('infantry');
    return out;
  }

  /* 그룹의 대형 자리 계산 — face(적이 있는 쪽)를 바라보는 횡대, 앞줄 보병 · 뒷줄 궁수 */
  function computeSlots(group, battles, faceX, faceY) {
    var units = group.units, n = units.length;
    for (var i = 0; i < n; i++) {
      units[i].slotX = units[i].homeX;
      units[i].slotY = units[i].homeY;
    }
    if (!n || group.waypoints.length === 0) return;
    var last = group.waypoints[group.waypoints.length - 1];
    // 바라볼 점: 지정값 → 적의 현재 무게중심 → 없으면 이동 방향 그대로
    var fx = null, fy = null;
    if (faceX != null && faceY != null) { fx = faceX; fy = faceY; }
    else if (battles) {
      var sx = 0, sy = 0, c = 0;
      for (var k = 0; k < battles.units.length; k++) {
        var ou = battles.units[k];
        if (ou.team === group.team || !ou.alive) continue;
        sx += ou.x; sy += ou.y; c++;
      }
      if (c) { fx = sx / c; fy = sy / c; }
    }
    var refX, refY;
    if (fx != null) { refX = fx; refY = fy; }
    else if (group.waypoints.length >= 2) { refX = group.waypoints[group.waypoints.length - 2].x; refY = group.waypoints[group.waypoints.length - 2].y; }
    else {
      refX = 0; refY = 0;
      for (var c2 = 0; c2 < n; c2++) { refX += units[c2].homeX; refY += units[c2].homeY; }
      refX /= n; refY /= n;
    }
    var dx = refX - last.x, dy = refY - last.y;
    if (Math.sqrt(dx * dx + dy * dy) < 0.3) {
      // 바라볼 점이 목적지와 거의 겹치면 이동 방향을 쓴다
      var hx = 0, hy = 0;
      for (var c3 = 0; c3 < n; c3++) { hx += units[c3].homeX; hy += units[c3].homeY; }
      hx /= n; hy /= n;
      dx = last.x - hx; dy = last.y - hy;
    }
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    var fwdX = dx / d, fwdY = dy / d;   // 적을 향하는 방향
    var px = -fwdY, py = fwdX;          // 그 수직(횡대 방향)

    // 층 나누기: 0 = 앞줄(근접) · 1 = 뒷줄(원거리)
    var layers = [[], []];
    for (var u = 0; u < n; u++) {
      var td = UNIT_TYPES[units[u].type] || UNIT_TYPES.infantry;
      layers[td.ranged ? 1 : 0].push(u);
    }
    for (var layer = 0; layer < layers.length; layer++) {
      // 뒷줄만 있으면 앞줄 자리(목적지)에 세운다
      var L = layers[layer];
      var m = L.length;
      if (!m) continue;
      var back = (layer === 1 && layers[0].length > 0) ? FORMATION_ROW : 0;
      // 출발 위치의 좌우 순서를 지켜야 서로 엇갈리거나 꼬이지 않는다
      var order = [];
      for (var q = 0; q < m; q++) {
        var idx = L[q];
        var t = (units[idx].homeX - last.x) * px + (units[idx].homeY - last.y) * py;
        order.push({ k: idx, t: t });
      }
      order.sort(function (A, B) { return A.t - B.t || A.k - B.k; });
      for (var r = 0; r < m; r++) {
        var off = (r - (m - 1) / 2) * FORMATION_SPACING;
        var sx2 = last.x + px * off - fwdX * back;
        var sy2 = last.y + py * off - fwdY * back;
        sx2 = Math.max(0.45, Math.min(WORLD.w - 0.45, sx2));
        sy2 = Math.max(0.45, Math.min(WORLD.h - 0.45, sy2));
        units[order[r].k].slotX = sx2;
        units[order[r].k].slotY = sy2;
        units[order[r].k].slotLayer = layer;
      }
    }
  }

  function createBattle(opts) {
    opts = opts || {};
    var stage = opts.stage || stageById(opts.stageId || 1);
    var rawCounts = (opts.counts || [3]).slice();
    var plans = opts.plans || [];
    var seed = opts.seed == null ? 1 : opts.seed;

    var battle = {
      stageId: stage.id,
      stage: stage,
      terrain: stage.terrain,
      time: 0,
      over: false,
      winner: null,
      endReason: null,
      suddenDeath: false,
      units: [],
      groups: [],
      projectiles: [],
      events: [],
      rng: mulberry32(seed),
      alivePlayer: 0,
      aliveEnemy: 0,
      _nextProjId: 1
    };

    var nextId = 1;
    function addUnit(team, group, typeId, x, y) {
      var type = isTypeId(typeId) ? typeId : 'infantry';
      var t = UNIT_TYPES[type];
      var u = {
        id: nextId++, team: team, group: group, type: type,
        x: x, y: y, homeX: x, homeY: y, slotX: x, slotY: y, slotLayer: 0,
        hp: t.hp, maxHp: t.hp,
        atk: t.atk, range: t.range, moveSpeed: t.moveSpeed, attackSpeed: t.attackSpeed,
        aggro: t.aggro, radius: t.radius, ranged: !!t.ranged,
        alive: true, deathT: 0,
        facing: team === 'player' ? 0 : Math.PI,
        wpIndex: 0,
        targetId: null,
        cooldown: 0,
        swing: -1, swingTx: x, swingTy: y, swingTargetId: 0,
        pending: null,
        flash: 0,
        kick: 0, kickX: 0, kickY: 0,
        moving: false
      };
      battle.units.push(u);
      return u;
    }
    function addGroup(team, index, name, order, hold, waypoints, units) {
      var g = {
        key: (team === 'player' ? 'P' : 'E') + index,
        team: team, index: index, name: name,
        order: order, initialOrder: order, hold: !!hold,
        waypoints: (waypoints || []).filter(function (w) {
          return w && isFinite(Number(w.x)) && isFinite(Number(w.y));
        }).map(function (w) {
          return {
            x: Math.max(0, Math.min(WORLD.w, Number(w.x))),
            y: Math.max(0, Math.min(WORLD.h, Number(w.y)))
          };
        }),
        holdLeft: 0,
        arrived: false,
        units: units
      };
      battle.groups.push(g);
      return g;
    }

    /* 플레이어 부대: 그룹별 병과 목록만큼 스폰 */
    var spawnSlot = 0;
    for (var gi = 0; gi < rawCounts.length; gi++) {
      var plan = plans[gi] || { order: 'attack', hold: false, waypoints: [] };
      var typeList = normalizeGroupTypes(rawCounts[gi]);
      var units = [];
      for (var k = 0; k < typeList.length; k++) {
        var sp = stage.playerSpawns[Math.min(spawnSlot, stage.playerSpawns.length - 1)];
        spawnSlot++;
        var u = addUnit('player', null, typeList[k], sp[0], sp[1]);
        u.groupIndex = gi;
        units.push(u);
      }
      var g = addGroup('player', gi, '그룹 ' + (gi + 1), plan.order === 'move' ? 'move' : (plan.order === 'hold' ? 'hold' : 'attack'), plan.hold, plan.waypoints, units);
      for (var a = 0; a < units.length; a++) units[a].group = g;
    }

    /* 적 부대: eg.units(병과 배열) 또는 eg.count명의 eg.unit(기본 보병) */
    (stage.enemies || []).forEach(function (eg, ei) {
      var units = [];
      var list = Array.isArray(eg.units) ? eg.units.slice() : null;
      if (!list) {
        list = [];
        var cnt = Math.max(0, Math.floor(eg.count || 0));
        for (var c0 = 0; c0 < cnt; c0++) list.push(eg.unit || 'infantry');
      }
      for (var k2 = 0; k2 < list.length; k2++) {
        var esp = eg.spawns[Math.min(k2, eg.spawns.length - 1)];
        var eu = addUnit('enemy', null, list[k2], esp[0], esp[1]);
        eu.groupIndex = ei;
        units.push(eu);
      }
      var g2 = addGroup('enemy', ei, eg.name || ('적 ' + (ei + 1)), eg.order || 'attack', eg.hold, eg.waypoints, units);
      for (var a2 = 0; a2 < units.length; a2++) units[a2].group = g2;
    });

    // 모든 유닛이 모인 뒤 적 방향을 바라보는 대형 자리를 잡는다
    battle.groups.forEach(function (gg) { computeSlots(gg, battle); });

    refreshCounts(battle);
    // 시작 상태 정리: 경로가 없는 그룹은 즉시 도착 처리
    battle.groups.forEach(function (g3) {
      if (g3.units.length === 0) return;
      if (g3.order === 'attack' && g3.waypoints.length === 0) setOrder(battle, g3, 'free', 'start');
      else if (g3.order === 'move' && g3.waypoints.length === 0) arrival(battle, g3, true);
      else if (g3.order === 'hold') { g3.holdLeft = HOLD_SECONDS; }
    });
    return battle;
  }

  function refreshCounts(battle) {
    var p = 0, e = 0;
    for (var i = 0; i < battle.units.length; i++) {
      var u = battle.units[i];
      if (!u.alive) continue;
      if (u.team === 'player') p++; else e++;
    }
    battle.alivePlayer = p;
    battle.aliveEnemy = e;
  }

  function setOrder(battle, group, order, reason) {
    if (group.order === order) return;
    group.order = order;
    if (order === 'hold') group.holdLeft = HOLD_SECONDS;
    if (order === 'free' && group.waypoints.length === 0) group.arrived = true;
    battle.events.push({
      type: 'order', group: group.key, team: group.team, order: order,
      holdLeft: group.holdLeft, reason: reason || '', t: battle.time
    });
  }

  function arrival(battle, group, silent) {
    if (group.arrived) return;
    group.arrived = true;
    if (group.order === 'attack') {
      setOrder(battle, group, 'free', 'arrived');
    } else if (group.order === 'move') {
      if (group.hold) {
        computeSlots(group, battle); // 적을 바라보는 횡대로 재정렬
        setOrder(battle, group, 'hold', 'arrived');
      } else setOrder(battle, group, 'free', 'arrived');
    }
    if (!silent) {
      battle.events.push({ type: 'arrive', group: group.key, team: group.team, t: battle.time });
    }
  }

  function unitById(battle, id) {
    for (var i = 0; i < battle.units.length; i++) if (battle.units[i].id === id) return battle.units[i];
    return null;
  }

  function dist(ax, ay, bx, by) { var dx = bx - ax, dy = by - ay; return Math.sqrt(dx * dx + dy * dy); }

  function nearestEnemy(battle, u, maxDist) {
    var best = null, bestD = maxDist == null ? Infinity : maxDist;
    for (var i = 0; i < battle.units.length; i++) {
      var o = battle.units[i];
      if (!o.alive || o.team === u.team) continue;
      var d = dist(u.x, u.y, o.x, o.y);
      if (d < bestD) { bestD = d; best = o; }
    }
    return best;
  }

  function moveToward(u, tx, ty, step) {
    var dx = tx - u.x, dy = ty - u.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1e-9 || step <= 0) return;
    var s = Math.min(step, d);
    u.x += dx / d * s;
    u.y += dy / d * s;
    u.facing = Math.atan2(dy, dx);
  }

  /* ── 피해 적용 공통 ── */
  function applyDamage(battle, sourceId, tgt, dmg, fromX, fromY, kind) {
    tgt.hp = Math.round((tgt.hp - dmg) * 100) / 100;
    tgt.flash = 0.16;
    var ang = Math.atan2(tgt.y - fromY, tgt.x - fromX);
    tgt.kick = 1; tgt.kickX = Math.cos(ang); tgt.kickY = Math.sin(ang);
    battle.events.push({
      type: 'hit', id: sourceId, targetId: tgt.id, dmg: dmg, x: tgt.x, y: tgt.y,
      hp: Math.max(0, tgt.hp), kind: kind || 'melee', t: battle.time
    });
    if (tgt.hp <= 0) {
      tgt.hp = 0; tgt.alive = false; tgt.deathT = 0; tgt.pending = null;
      battle.events.push({ type: 'death', id: tgt.id, x: tgt.x, y: tgt.y, team: tgt.team, t: battle.time });
      refreshCounts(battle);
    }
  }

  function resolveHit(battle, u, pending) {
    u.pending = null;
    var tgt = unitById(battle, pending.targetId);
    if (!tgt || !tgt.alive) return;
    var uTerr = terrainAtXY(battle.terrain, u.x, u.y);
    var range = u.range * uTerr.rangeMul;
    var d = dist(u.x, u.y, tgt.x, tgt.y);
    if (d > range + 0.4) return; // 대상이 빠져나가 빗나감
    var tTerr = terrainAtXY(battle.terrain, tgt.x, tgt.y);
    if (tTerr.eva > 0 && battle.rng() < tTerr.eva) {
      battle.events.push({ type: 'miss', id: u.id, targetId: tgt.id, x: tgt.x, y: tgt.y, kind: 'melee', t: battle.time });
      return;
    }
    // 주는 피해 × 지형 배율(강 -10%) × 대상이 받는 피해 배율(강 +10%)
    var dmg = Math.round(u.atk * uTerr.dmgMul * tTerr.vuln * 100) / 100;
    applyDamage(battle, u.id, tgt, dmg, u.x, u.y, 'melee');
  }

  /* ── 궁수: 활시위를 놓아 화살 투사체를 쏜다 ── */
  function releaseProjectile(battle, u, pending) {
    u.pending = null;
    var tgt = unitById(battle, pending.targetId);
    if (!tgt || !tgt.alive) return;
    var uTerr = terrainAtXY(battle.terrain, u.x, u.y);
    var range = u.range * uTerr.rangeMul;
    var d = dist(u.x, u.y, tgt.x, tgt.y);
    if (d > range + 0.6) return;
    battle.projectiles.push({
      id: battle._nextProjId++, ownerId: u.id, team: u.team, targetId: tgt.id,
      x: u.x, y: u.y, sx: u.x, sy: u.y,
      atk: u.atk * uTerr.dmgMul,
      speed: ARROW_SPEED, life: 0
    });
    battle.events.push({ type: 'shoot', id: u.id, targetId: tgt.id, x: u.x, y: u.y, tx: tgt.x, ty: tgt.y, t: battle.time });
  }

  function impactProjectile(battle, p, tgt) {
    var tTerr = terrainAtXY(battle.terrain, tgt.x, tgt.y);
    if (tTerr.eva > 0 && battle.rng() < tTerr.eva) {
      battle.events.push({ type: 'miss', id: p.ownerId, targetId: tgt.id, x: tgt.x, y: tgt.y, kind: 'arrow', t: battle.time });
      return;
    }
    var dmg = Math.round(p.atk * tTerr.vuln * 100) / 100;
    applyDamage(battle, p.ownerId, tgt, dmg, p.sx, p.sy, 'arrow');
  }

  function updateProjectiles(battle) {
    var ps = battle.projectiles;
    for (var i = ps.length - 1; i >= 0; i--) {
      var p = ps[i];
      p.life += DT;
      var tgt = unitById(battle, p.targetId);
      if (!tgt || !tgt.alive) {
        ps.splice(i, 1);
        battle.events.push({ type: 'arrowGone', id: p.id, x: p.x, y: p.y, t: battle.time });
        continue;
      }
      var dx = tgt.x - p.x, dy = tgt.y - p.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      var step = p.speed * DT;
      p.px = p.x; p.py = p.y;
      if (d <= step + 0.12) {
        p.x = tgt.x; p.y = tgt.y;
        impactProjectile(battle, p, tgt);
        ps.splice(i, 1);
      } else {
        p.x += dx / d * step;
        p.y += dy / d * step;
      }
      if (p.life > 2.5) ps.splice(i, 1);
    }
  }

  function updateUnit(battle, u) {
    var dt = DT;
    if (!u.alive) { u.deathT += dt; return; }
    u.moving = false;
    u.cooldown = Math.max(0, u.cooldown - dt);
    if (u.swing >= 0) { u.swing += dt; if (u.swing > SWING_TIME) u.swing = -1; }
    u.flash = Math.max(0, u.flash - dt);
    if (u.kick > 0) { u.kick = Math.max(0, u.kick - dt / 0.16); }

    if (u.pending) {
      u.pending.t -= dt;
      if (u.pending.t <= 0) {
        if (u.pending.ranged) releaseProjectile(battle, u, u.pending);
        else resolveHit(battle, u, u.pending);
      }
      if (!u.alive) return;
    }

    var g = u.group;
    var mode = g.order;
    var terr = terrainAtXY(battle.terrain, u.x, u.y);
    var range = u.range * terr.rangeMul;
    var target = null;

    if (mode === 'hold') {
      target = nearestEnemy(battle, u, range);
      if (target) u.targetId = target.id;
    } else if (mode === 'free') {
      target = nearestEnemy(battle, u);
      if (target) u.targetId = target.id;
    } else if (mode === 'attack') {
      if (u.wpIndex >= g.waypoints.length) {
        target = nearestEnemy(battle, u); // 마지막 지점 도착 → 자유 공격
      } else {
        target = nearestEnemy(battle, u, u.aggro);
      }
      u.targetId = target ? target.id : 0;
    } else { // move: 적 무시
      u.targetId = 0;
    }

    if (target) {
      var dx = target.x - u.x, dy = target.y - u.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      u.facing = Math.atan2(dy, dx);
      var stop = range * 0.65;
      if (d > stop && mode !== 'hold') {
        // 상대에게 바짝 붙어 선다(사거리 끝에 어중간하게 서지 않게)
        moveToward(u, target.x, target.y, Math.min(u.moveSpeed * dt, d - stop));
        u.moving = true;
      }
      if (d <= range && u.cooldown <= 0 && !u.pending) {
        // 공격 속도 × 지형 배율(강 -10%)
        u.cooldown = 1 / (u.attackSpeed * terr.atkSpeedMul);
        u.swing = 0; u.swingTx = target.x; u.swingTy = target.y; u.swingTargetId = target.id;
        // 같은 순간에 걸친 일격도 미세한 템포 차이로 갈린다(동시 타격 편향 방지)
        var windup = WINDUP + battle.rng() * 0.05;
        if (u.ranged) windup += 0.08; // 활을 당기는 여유
        u.pending = { t: windup, targetId: target.id, ranged: !!u.ranged };
        battle.events.push({ type: 'swing', id: u.id, targetId: target.id, x: u.x, y: u.y, tx: target.x, ty: target.y, ranged: !!u.ranged, t: battle.time });
      }
    }
    if (mode === 'hold') {
      // 홀드: 교전 중이어도 밀려난 궁수는 제 자리(횡대)로 돌아선다 — 앞줄로 밀려나 노출되지 않게
      if (!target) settleToSlot(u, dt, terr.moveMul * 0.5);
      else {
        var sdx0 = u.slotX - u.x, sdy0 = u.slotY - u.y;
        if (u.ranged && sdx0 * sdx0 + sdy0 * sdy0 > 0.3 * 0.3) settleToSlot(u, dt, terr.moveMul * 0.5);
        u.facing = Math.atan2(target.y - u.y, target.x - u.x);
      }
    } else if (!target && (mode === 'attack' || mode === 'move')) {
      if (u.wpIndex < g.waypoints.length) {
        var wp = g.waypoints[u.wpIndex];
        var isLast = (u.wpIndex === g.waypoints.length - 1);
        var tx = isLast ? u.slotX : wp.x;
        var ty = isLast ? u.slotY : wp.y;
        var wdx = tx - u.x, wdy = ty - u.y;
        var wd = Math.sqrt(wdx * wdx + wdy * wdy);
        var rad = isLast ? FINAL_ARRIVE_RADIUS : ARRIVE_RADIUS;
        if (wd <= rad) {
          u.wpIndex++;
        } else {
          var spd = u.moveSpeed * terr.moveMul * dt;
          moveToward(u, tx, ty, Math.min(spd, wd));
          u.moving = true;
        }
      } else if (g.waypoints.length > 0) {
        // 경로를 다 걸었으면 제 자리(슬롯)로 살짝 모인다
        settleToSlot(u, dt, terr.moveMul * 0.5);
      }
    }
  }

  function settleToSlot(u, dt, rate) {
    var sdx = u.slotX - u.x, sdy = u.slotY - u.y;
    var sd = Math.sqrt(sdx * sdx + sdy * sdy);
    if (sd > 0.08) {
      moveToward(u, u.slotX, u.slotY, Math.min(u.moveSpeed * rate * dt, sd - 0.06));
      u.moving = true;
    }
  }

  function separate(battle) {
    var us = battle.units, dt = DT;
    for (var i = 0; i < us.length; i++) {
      var a = us[i];
      if (!a.alive) continue;
      for (var j = i + 1; j < us.length; j++) {
        var b = us[j];
        if (!b.alive) continue;
        var dx = b.x - a.x, dy = b.y - a.y;
        var d2 = dx * dx + dy * dy;
        var minD = SEPARATION_MIN;
        if (d2 >= minD * minD) continue;
        var d = Math.sqrt(d2);
        var nx, ny;
        if (d < 1e-6) { nx = (i % 2 ? 1 : -1); ny = ((i + j) % 2 ? 1 : -1); d = 1; }
        else { nx = dx / d; ny = dy / d; }
        var overlap = (minD - d);
        if (d < 1e-6) overlap = minD;
        // 홀드 중인 유닛은 덜 밀린다
        var wa = a.group && a.group.order === 'hold' ? 0.35 : 1;
        var wb = b.group && b.group.order === 'hold' ? 0.35 : 1;
        var total = wa + wb;
        var push = overlap * 0.55;
        a.x -= nx * push * (wa / total) * 2; a.y -= ny * push * (wa / total) * 2;
        b.x += nx * push * (wb / total) * 2; b.y += ny * push * (wb / total) * 2;
      }
    }
    for (var k = 0; k < us.length; k++) {
      var u = us[k];
      if (!u.alive) continue;
      if (u.x < 0.3) u.x = 0.3; else if (u.x > WORLD.w - 0.3) u.x = WORLD.w - 0.3;
      if (u.y < 0.3) u.y = 0.3; else if (u.y > WORLD.h - 0.3) u.y = WORLD.h - 0.3;
      if (u.targetId === 0) u.targetId = null;
      void dt;
    }
  }

  function stepBattle(battle) {
    if (battle.over) return battle;
    var dt = DT;
    battle.time = Math.round((battle.time + dt) * 1e6) / 1e6;

    /* 1. 홀드 타이머 & 시간 초과 규칙 */
    for (var gi = 0; gi < battle.groups.length; gi++) {
      var g = battle.groups[gi];
      if (g.order === 'hold') {
        g.holdLeft -= dt;
        if (g.holdLeft <= 0) {
          g.holdLeft = 0;
          setOrder(battle, g, 'free', 'hold-expired');
        }
      }
    }
    if (!battle.suddenDeath && battle.time >= SUDDEN_DEATH_SECONDS) {
      battle.suddenDeath = true;
      for (var gs = 0; gs < battle.groups.length; gs++) {
        setOrder(battle, battle.groups[gs], 'free', 'sudden-death');
      }
    }

    /* 1.5 홀드 중인 그룹은 가장 가까운 적 쪽으로 횡대를 천천히 돌린다 */
    var refaceTick = Math.floor(battle.time / 0.4);
    if (refaceTick !== battle._refaceTick) {
      battle._refaceTick = refaceTick;
      for (var rh = 0; rh < battle.groups.length; rh++) {
        var hg = battle.groups[rh];
        if (hg.order !== 'hold' || hg.waypoints.length === 0) continue;
        var anchor = hg.waypoints[hg.waypoints.length - 1];
        var near = null, nearD = Infinity;
        for (var hu = 0; hu < battle.units.length; hu++) {
          var ou2 = battle.units[hu];
          if (!ou2.alive || ou2.team === hg.team) continue;
          var dd = dist(anchor.x, anchor.y, ou2.x, ou2.y);
          if (dd < nearD) { nearD = dd; near = ou2; }
        }
        if (near && nearD < 14) computeSlots(hg, battle, near.x, near.y);
      }
    }

    /* 2. 유닛 갱신(매 틱 무작위 순서 — 같은 틱에 걸린 일격이 늘 같은 편에 유리하지 않게) */
    if (!battle._order || battle._order.length !== battle.units.length) {
      battle._order = [];
      for (var oi = 0; oi < battle.units.length; oi++) battle._order.push(oi);
    }
    var ord = battle._order;
    for (var si = ord.length - 1; si > 0; si--) {
      var sj = Math.floor(battle.rng() * (si + 1));
      var tmp = ord[si]; ord[si] = ord[sj]; ord[sj] = tmp;
    }
    for (var uk = 0; uk < ord.length; uk++) {
      updateUnit(battle, battle.units[ord[uk]]);
    }

    /* 2.5 화살 투사체 */
    updateProjectiles(battle);

    /* 3. 겹침 분리 */
    separate(battle);

    /* 4. 그룹 도착 판정 */
    for (var gk = 0; gk < battle.groups.length; gk++) {
      var grp = battle.groups[gk];
      if (grp.arrived) continue;
      if (grp.order !== 'attack' && grp.order !== 'move') continue;
      if (grp.waypoints.length === 0) { arrival(battle, grp); continue; }
      var allDone = true, anyAlive = false;
      for (var n = 0; n < grp.units.length; n++) {
        var gu = grp.units[n];
        if (!gu.alive) continue;
        anyAlive = true;
        if (gu.wpIndex < grp.waypoints.length) { allDone = false; break; }
      }
      if (anyAlive && allDone) arrival(battle, grp);
    }

    /* 5. 승패 판정 */
    refreshCounts(battle);
    if (battle.alivePlayer <= 0 && battle.aliveEnemy <= 0) {
      finishBattle(battle, 'player', 'double-ko');
    } else if (battle.aliveEnemy <= 0) {
      finishBattle(battle, 'player', 'annihilation');
    } else if (battle.alivePlayer <= 0) {
      finishBattle(battle, 'enemy', 'annihilation');
    } else if (battle.time >= MAX_BATTLE_SECONDS) {
      var ph = 0, eh = 0;
      for (var k = 0; k < battle.units.length; k++) {
        var uu = battle.units[k];
        if (!uu.alive) continue;
        if (uu.team === 'player') ph += uu.hp; else eh += uu.hp;
      }
      finishBattle(battle, ph > eh ? 'player' : 'enemy', 'timeout');
    }
    return battle;
  }

  function finishBattle(battle, winner, reason) {
    if (battle.over) return;
    battle.over = true;
    battle.winner = winner;
    battle.endReason = reason;
    battle.projectiles.length = 0;
    battle.events.push({ type: 'end', winner: winner, reason: reason, t: battle.time });
  }

  function runBattle(battle, maxSeconds) {
    var limit = maxSeconds || (MAX_BATTLE_SECONDS + 2);
    var steps = Math.ceil(limit / DT);
    for (var i = 0; i < steps && !battle.over; i++) stepBattle(battle);
    return battle;
  }

  function survivors(battle) {
    var out = { player: [], enemy: [] };
    for (var i = 0; i < battle.units.length; i++) {
      var u = battle.units[i];
      if (u.alive) out[u.team].push(u);
    }
    return out;
  }

  function groupLabel(g) {
    if (g.order === 'attack') return '어택땅';
    if (g.order === 'move') return '무브';
    if (g.order === 'hold') return '홀드 ' + Math.ceil(g.holdLeft) + '초';
    return '자유 공격';
  }

  /* 스테이지 적 구성 요약: '보병 5 · 궁수 1' */
  function enemySummary(st) {
    var tally = {};
    (st.enemies || []).forEach(function (eg) {
      if (Array.isArray(eg.units)) {
        eg.units.forEach(function (t) { tally[t] = (tally[t] || 0) + 1; });
      } else {
        var t2 = eg.unit || 'infantry';
        tally[t2] = (tally[t2] || 0) + Math.max(0, eg.count || 0);
      }
    });
    var parts = [];
    for (var k in UNIT_TYPES) {
      if (tally[k]) parts.push(UNIT_TYPES[k].name + ' ' + tally[k]);
    }
    return parts.join(' · ');
  }

  return {
    WORLD: WORLD, TERRAIN: TERRAIN, UNIT_TYPES: UNIT_TYPES, UNIT_TYPE_LIST: UNIT_TYPE_LIST,
    STAGES: STAGES, MAX_STAGES: MAX_STAGES, MAX_GROUPS: MAX_GROUPS,
    START_GOLD: START_GOLD, START_UNITS: START_UNITS, START_TYPES: START_TYPES,
    BASE_GROUP_CAP: BASE_GROUP_CAP, HOLD_SECONDS: HOLD_SECONDS,
    SUDDEN_DEATH_SECONDS: SUDDEN_DEATH_SECONDS, MAX_BATTLE_SECONDS: MAX_BATTLE_SECONDS,
    DT: DT, WINDUP: WINDUP, SWING_TIME: SWING_TIME, SEPARATION_MIN: SEPARATION_MIN,
    FORMATION_SPACING: FORMATION_SPACING, FORMATION_ROW: FORMATION_ROW, ARROW_SPEED: ARROW_SPEED,
    unitCost: unitCost, soldierCost: soldierCost, archerCost: archerCost, capCost: capCost, groupCost: groupCost,
    buildTerrain: buildTerrain, buildStage: buildStage, terrainAtXY: terrainAtXY, stageById: stageById,
    newSave: newSave, migrateSave: migrateSave, unitCount: unitCount, groupCount: groupCount,
    totalCapacity: totalCapacity, groupCounts: groupCounts, groupTypeCounts: groupTypeCounts, groupUnitTypes: groupUnitTypes,
    currentUnitCost: currentUnitCost, canBuyUnit: canBuyUnit, buyUnit: buyUnit,
    canBuySoldier: canBuySoldier, buySoldier: buySoldier, capUpgradeCost: capUpgradeCost,
    buyCap: buyCap, groupUpgradeCost: groupUpgradeCost, buyGroup: buyGroup, moveUnit: moveUnit,
    grantReward: grantReward, countsFromSave: countsFromSave, plansForStage: plansForStage,
    createBattle: createBattle, stepBattle: stepBattle, runBattle: runBattle,
    survivors: survivors, groupLabel: groupLabel, enemySummary: enemySummary, normalizeGroupTypes: normalizeGroupTypes
  };
});
