/* 제갈량 · ZHUGE v14 — 전략 자동 전투 시뮬레이션 코어
 * 브라우저(window.ZHUGE)와 Node(module.exports) 양쪽에서 쓴다.
 * 테스트: tests/zhuge-engine.test.js
 *
 *  · 지형 표(TERRAIN): flat(평지) · hill(언덕: 피해 +10% · 회피 +10% · 사거리 +10%)
 *                      · slope(오르막: 언덕의 절반 — 피해 +5% · 회피 +5% · 사거리 +5%, 이동 -5%)
 *                      · bush(수풀: 은신 — 공격하거나 적이 인접 1칸(유클리드 ≤1.5칸)까지 오면 드러남)
 *                      · river(강: 모든 능력 -10% — 피해·이속·공속·사거리 ×0.9, 받는 피해 ×1.1)
 *  · v13 절벽: 언덕(^)과 그 밖의 칸 사이는 그 밖의 칸이 오르막(/)일 때만 오르내릴 수 있다.
 *      오르막이 닿지 않은 언덕 가장자리는 절벽(cliff) — 진입·이탈 모두 막힌다.
 *      직선이 절벽에 막히면 오르막 칸을 경유하는 BFS 거리장(flow field)을 따라 우회한다(navStepTo).
 *  · v14 수풀·화공:
 *      · 수풀(b) 안 유닛은 은신(stealthed) — 상대 타겟팅(자동 공격·추격·사거리 탐색)에서 숨는다. 양쪽 공정.
 *      · 은신 해제: 공격을 실행하면 revealTimer(1.6초) 동안 노출 · 상대가 1.5칸 안으로 오면 즉시 노출
 *      · 화공(useFireAttack, 전투당 1회): 고른 칸에 불화살 착탄 — 수풀이면 burning, 인접(상하좌우) 수풀로 번짐
 *      · burning 5.5초: 그 위 모든 유닛(피아 구분 없음)은 받는 피해 ×1.25 + 초당 0.6 지속 피해, 은신 즉시 해제
 *      · 연소가 끝나면 burned(탄 잿더미) — 은신·재발화 불가
 *  · 병사 표(UNIT_TYPES): infantry(보병) · archer(궁수 — 원거리, 화살 투사체) · cavalry(기병 — 빠른 근접)
 *      + v11: shield(방패병 — 단단한 앞줄) · mace(철퇴병 — 묵직한 파괴) · spear(창병 — 긴 사거리 1.65)
 *  · 상성 삼각형(COUNTER_RING): 보병 > 기병 > 궁수 > 보병  ·  v11 두 번째: 철퇴병 > 방패병 > 창병 > 철퇴병
 *      다른 삼각형 사이는 중립 ×1.0 (COUNTER_RINGS에 두 링의 순서·이름)
 *      유리한 공격은 피해 ×COUNTER_MUL.adv, 불리한 공격은 ×COUNTER_MUL.dis (counterFactor)
 *      같은 수·평지 기준으로 유리한 쪽이 확실히 이기도록 스탯과 배율을 함께 맞췄다
 *  · 그룹 명령: 어택땅(attack) · 무브(move → 마지막 지점 도착 즉시 자유 공격) · 자유 공격(free)
 *      홀드(hold)는 v3에서 UI·기본 동작에서 제거했다. 내부 구현과 HOLD_SECONDS는 남겨 두고
 *      HOLD_ENABLED(기본 false)로 다시 켤 수 있다(createBattle opts.holdEnabled).
 *  · v6: 무브는 경로 위에서 적을 만나도 절대 멈추지 않는다(도착 후에만 교전).
 *      경로가 비어 있는 그룹: 어택땅은 시작부터 자유 공격(free), 무브는 제자리 대기
 *      (행군할 곳이 없으니 사거리 안의 적만 응전, 추격 없음).
 *      경로는 처음에 비어 있다 — initialPlans(save) = [{order:'attack', waypoints: []}] × 그룹 수.
 *  · v6 시험 빌드 자금: TEST_BUILD_GOLD(9999) · TEST_GOLD_FLOOR(5000) — 되돌리려면 TEST_BUILD_GOLD = 0
 *  · v7: 세로 전장 — WORLD 12×22 (가로 < 세로). 아군은 아래(남쪽)에서 위(북쪽)를 향해,
 *      적은 위(북쪽)에서 아래로 내려온다. 1:1 정사각 타일(화면의 cellSize 하나로만 확대).
 *      경로·지형·스폰·기본 계획을 세로 구도로 다시 설계하고, v6 이전 세로 아님 세이브의 경로는
 *      1회 비운다(v7Vertical 표시, 방침·병사·자금·스테이지 열림은 유지).
 *  · v8: 플레이어 그룹을 가로 3열 격자(col = gi % 3, row = floor(gi / 3))로 배치한다 —
 *      playerGroupLayout()이 준비 화면(prep)과 전투 시작 스폰(createBattle)의 공통 표.
 *      그룹 1·2·3 = 앞줄(위) 왼쪽·가운데·오른쪽, 그룹 4·5·6 = 그 바로 밑. v7 세이브 경로는 v8Grid로 1회 비운다.
 *  · 경로: 자유 곡선(raw 포인터 좌표) → resamplePath()로 등간격·스무딩된 웨이포인트 배열
 *  · 편성: 모든 그룹이 같은 정원(sharedCap)을 쓴다 · 병사 랜덤 추가(6종 균등 — 보병·궁수·기병·방패병·철퇴병·창병)
 *  · 진형: 앞줄(보병·방패병·철퇴병) · 가운데(기병·창병) · 뒷줄 궁수 (computeSlots)
 *  · v11: 보관함(reserve) — save.reserve[]는 출전 그룹 밖 예비 병력(전투에 나가지 않는다).
 *      toReserve(save, 단위인덱스)로 그룹에서 빼 보관하고, fromReserve(save, 보관인덱스, 그룹)로
 *      정원이 남은 그룹에 다시 넣는다. reserve는 types/assign과 분리되어 있어 엔진 편성에 잡히지 않는다.
 *      · 새 병과 3종: 방패병(shield·체력 12·공 0.88·이속 0.92) · 철퇴병(mace·체력 10·공 1.15·공속 0.96)
 *        · 창병(spear·체력 10·공 1.0·공속 0.95·사거리 1.65)
 *      · 두 번째 상성 삼각형(COUNTER_RINGS[1]): 철퇴병 > 방패병 > 창병 > 철퇴병 — 첫 삼각형과 같은 ×1.3/×0.77.
 *        서로 다른 삼각형 사이(Cross-trio)는 상성 배율 ×1.0.
 *  · v12: 합성은 수동 — 고용·이동·보관함 이동은 절대 자동으로 합치지 않는다.
 *      같은 (병과, 별) 3개가 출전 그룹 + 보관함을 통틀어 모이면 getMergeCandidates(save)가 후보를 알려 주고,
 *      manualMerge(save, type, star)로 플레이어가 고른 3개만 1개(별 +1)로 합친다(연쇄 없음, 최대 3★).
 *      unitStats(type, star)는 별 배율이 반영된 표시용 스탯, capState/groupState는 업그레이드 버튼 문구(정원 4/9 등).
 *  · 전투 중 개입 없음 — 한 번 step()을 돌리면 규칙만으로 끝까지 진행된다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ZHUGE = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* v7 세로 전장 — 가로 12칸 < 세로 22칸. 화면에서는 이 격자를 1:1 정사각 타일로만 그린다. */
  var WORLD = { w: 12, h: 22, vertical: true };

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
    /* v13: 오르막 — 언덕 버프(피해·회피·사거리 +10%)의 절반(+5%)만 받고, 오르는 길이라 이동 -5% */
    slope: { id: 'slope', name: '오르막', glyph: '/', dmgMul: 1.05, eva: 0.05, rangeMul: 1.05, moveMul: 0.95, atkSpeedMul: 1, vuln: 1, desc: '오르막: 피해 +5% · 회피 +5% · 사거리 +5% · 이동 -5%' },
    /* v14: 수풀 — 안에 있으면 은신. 능력치 보정은 없고, 불타는 수풀 위에서는 받는 피해만 ×1.25 */
    bush: { id: 'bush', name: '수풀', glyph: 'b', dmgMul: 1, eva: 0, rangeMul: 1, moveMul: 1, atkSpeedMul: 1, vuln: 1, stealth: true, desc: '수풀: 은신 — 공격하거나 적이 인접 1칸까지 다가오면 드러남' },
    river: { id: 'river', name: '강', glyph: '~', dmgMul: 0.9, eva: 0, rangeMul: 0.9, moveMul: 0.9, atkSpeedMul: 0.9, vuln: 1.1, desc: '모든 능력 -10% (주는 피해·이동·공격 속도·사거리 ×0.9, 받는 피해 ×1.1)' }
  };
  var GLYPH_TO_TERRAIN = { '.': 'flat', '^': 'hill', '/': 'slope', 'b': 'bush', '~': 'river' };

  /* ── 병사 표 ─────────────────────────────────────────────
   * 새 병사(방패병·기병 등)는 여기에 추가하면 된다.
   *  baseCost : 병과 기본값(참고용) · v11 랜덤 고용 비용은 12 + 2n (randomUnitCost)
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
    },
    cavalry: {
      id: 'cavalry', name: '기병', glyph: '기', role: '돌격 · 가운데',
      hp: 9, atk: 1.15, moveSpeed: 1.7, attackSpeed: 1.05, range: 1,
      aggro: 2.4, radius: 0.28, baseCost: 18, ranged: false,
      desc: '체력 9 · 공격 1.15 · 이속 1.7 · 공속 1.05 · 사거리 1'
    },
    /* v11 두 번째 삼각형: 철퇴병 > 방패병 > 창병 > 철퇴병 (첫 삼각형과 교차는 ×1.0) */
    shield: {
      id: 'shield', name: '방패병', glyph: '방', role: '수비 · 앞줄',
      hp: 12, atk: 0.88, moveSpeed: 0.92, attackSpeed: 1.0, range: 1,
      aggro: 2.0, radius: 0.29, baseCost: 20, ranged: false,
      desc: '체력 12 · 공격 0.88 · 이속 0.92 · 공속 1.0 · 사거리 1 — 큰 방패로 버틴다'
    },
    mace: {
      id: 'mace', name: '철퇴병', glyph: '철', role: '파괴 · 근접',
      hp: 10, atk: 1.15, moveSpeed: 1.0, attackSpeed: 0.96, range: 1,
      aggro: 2.0, radius: 0.28, baseCost: 20, ranged: false,
      desc: '체력 10 · 공격 1.15 · 이속 1 · 공속 0.96 · 사거리 1 — 묵직한 철퇴'
    },
    spear: {
      id: 'spear', name: '창병', glyph: '창', role: '사거리 · 중열',
      hp: 10, atk: 1.0, moveSpeed: 1.0, attackSpeed: 0.95, range: 1.65,
      aggro: 2.4, radius: 0.27, baseCost: 20, ranged: false,
      desc: '체력 10 · 공격 1 · 이속 1 · 공속 0.95 · 사거리 1.65 — 긴 창으로 먼저 찌른다'
    }
  };
  var UNIT_TYPE_LIST = Object.keys(UNIT_TYPES).map(function (k) { return UNIT_TYPES[k]; });

  /* ── 상성 삼각형 2개 (같은 수·평지 기준) ─────────────────
   *   삼각형 1: 보병 > 기병 > 궁수 > 보병
   *   삼각형 2: 철퇴병 > 방패병 > 창병 > 철퇴병   (COUNTER_RING[공격자] = 공격자가 이기는 상대)
   *   유리한 상대를 칠 때 ×adv, 불리한 상대를 칠 때 ×dis.
   *   배율은 공격자·대상 병과만 보고 정한다(같은 병과·다른 삼각형·관계없음 = 1).
   */
  var COUNTER_RING = {
    infantry: 'cavalry', cavalry: 'archer', archer: 'infantry',
    mace: 'shield', shield: 'spear', spear: 'mace'
  };
  var COUNTER_RINGS = [
    { name: '보병 ▶ 기병 ▶ 궁수 ▶ 보병', order: ['infantry', 'cavalry', 'archer'] },
    { name: '철퇴병 ▶ 방패병 ▶ 창병 ▶ 철퇴병', order: ['mace', 'shield', 'spear'] }
  ];
  var COUNTER_MUL = { adv: 1.3, dis: 0.77 };
  function counterFactor(attackerType, defenderType) {
    if (!attackerType || !defenderType || attackerType === defenderType) return 1;
    if (COUNTER_RING[attackerType] === defenderType) return COUNTER_MUL.adv;
    if (COUNTER_RING[defenderType] === attackerType) return COUNTER_MUL.dis;
    return 1;
  }
  function counterKind(attackerType, defenderType) {
    var f = counterFactor(attackerType, defenderType);
    return f > 1 ? 'adv' : (f < 1 ? 'dis' : 'even');
  }

  /* ── 시간·규칙 상수 ── */
  var DT = 1 / 60;
  var WINDUP = 0.14;          // 공격 모션 후 피해 판정까지
  var SWING_TIME = 0.34;      // 공격 모션 길이(렌더러용)
  var ARRIVE_RADIUS = 0.18;   // 중간 웨이포인트 통과 판정
  var FINAL_ARRIVE_RADIUS = 0.22; // 마지막 목적지 슬롯 도착 판정
  var FORMATION_SPACING = 0.58;   // 도착 시 일렬 횡대 간격
  var FORMATION_ROW = 0.64;       // 뒷줄(궁수)이 앞줄(보병) 뒤로 물러서는 거리
  var SEPARATION_MIN = 0.54;  // 유닛끼리 겹치지 않는 최소 거리
  /* v10: 유닛 중심이 전장 벽에서 떨어져야 하는 최소 여백(칸).
   *   가장 넓은 스프라이트인 기병 몸통 반폭(1.5 × 0.29 = 0.435칸)보다 크게 잡아
   *   어떤 유닛도 벽에 붙어 잘리거나 clamp에 걸려 끼지 않게 한다.
   *   준비·전투 스폰, 이동, 분리, 대형 슬롯, 차선 목표가 모두 이 여백 하나를 쓴다. */
  var UNIT_MARGIN = 0.45;
  var HOLD_SECONDS = 60;      // (추후 재도입용) 홀드 최대 시간(게임 시간)
  var HOLD_ENABLED = false;   // v3: 홀드 비활성 — true 또는 createBattle opts.holdEnabled로 다시 켠다
  var SUDDEN_DEATH_SECONDS = 150; // 이후 모든 그룹 자유 공격
  var MAX_BATTLE_SECONDS = 240;   // 강제 종료(남은 HP 비교)
  var ARROW_SPEED = 8.5;      // 화살 투사체 속도(칸/초)

  /* ── v14: 수풀 은신 · 화공 ── */
  var STEALTH_ADJACENT_DIST = 1.5;  // 유클리드 1.5칸 (= 인접 1칸, 대각 포함) — 상대가 이 안으로 오면 즉시 드러남
  var REVEAL_SECONDS = 1.6;         // 공격을 실행한 유닛이 드러나 있는 시간(공격마다 갱신)
  var BURN_SECONDS = 5.5;           // 수풀 연소 지속 시간
  var BURN_SPREAD_DELAY = 0.35;     // 불길이 인접(상하좌우) 수풀로 번지는 간격
  var BURN_VULN = 1.25;             // 불타는 수풀 위 유닛이 받는 피해 배율
  var BURN_DOT_PER_SEC = 0.6;       // 불타는 수풀 위 유닛의 초당 지속 피해
  var BURN_DOT_TICK = 0.6;          // 지속 피해 1회 적용량(0.6 = 1초마다 1틱)
  var FIRE_ATTACK_USES = 1;         // 전투당 화공 사용 횟수
  var FIRE_STRIKE_DMG = 1.2;        // 화공 착탄 칸의 유닛에게 바로 주는 화염 피해

  /* ── 자유 곡선 경로 ── */
  var PATH_SPACING = 0.5;     // 경로 웨이포인트 간격(칸) — 0.45~0.6 범위
  var PATH_MAX_POINTS = 24;   // 경로 최대 웨이포인트 수(18~24)
  var PATH_MIN_DIST = 0.05;   // 이보다 가까운 raw 포인터 점은 버린다
  var LANE_SPACING = 0.56;    // 곡선 경로를 따라 행군하는 유닛 차선 간격(겹침 최소거리 0.54보다 큼)

  /* ── 경제 ── */
  /* v6 시험 빌드: 돈 좀 많이 넣어달라는 요청으로 시작 자금을 넉넉히 준다.
   *  되돌릴 때는 TEST_BUILD_GOLD = 0 — 그러면 START_GOLD가 BASE_START_GOLD(20)로 돌아간다.
   *  TEST_GOLD_FLOOR: 기존 세이브(시험 빌드 이전)가 이보다 적으면 load 시 TEST_BUILD_GOLD로 채운다 */
  var BASE_START_GOLD = 20;
  var TEST_BUILD_GOLD = 9999;
  var TEST_GOLD_FLOOR = 5000;
  var START_GOLD = TEST_BUILD_GOLD > 0 ? TEST_BUILD_GOLD : BASE_START_GOLD;
  function applyTestGold(save) {
    if (TEST_BUILD_GOLD > 0 && save && isFinite(save.gold) && save.gold < TEST_GOLD_FLOOR) save.gold = TEST_BUILD_GOLD;
    return save;
  }
  var START_UNITS = 3;
  var START_TYPES = ['infantry', 'infantry', 'infantry']; // 시작 편성: 보병 3 (기존 유지)
  var BASE_GROUP_CAP = 3;     // 모든 그룹 공통 정원의 시작값(sharedCap)
  var MAX_GROUP_CAP = 9;      // v11: 그룹 내 공통 정원 상한 9명 (업그레이드 최대 9)
  var MAX_GROUPS = 6;         // v11: 그룹 수 상한 6개 (업그레이드 최대 6)
  var MAX_RESERVE = 60;       // v11: 보관함 최대 인원 (세이브 마이그레이션은 인원을 잃지 않도록 제한 없이 보관)
  var MAX_STAR = 3;           // v11: 최대 3성 (3성 3개는 더 이상 합성되지 않는다)
  var STAR_MULT = [0, 1, 2, 4]; // 별 → 체력·공격 배율 (1★ ×1 · 2★ ×2 · 3★ ×4)
  var MAX_STAGES = 10;       // v14: 1~5 고정 + 6~10 랜덤 지형

  /* ── v8: 플레이어 그룹 가로 3열 격자 (1 2 3 / 4 5 6) ─────────────
   *   col = gi % 3, row = Math.floor(gi / 3)  — 그룹 4는 그룹 1 바로 밑, 5는 2 밑, 6은 3 밑.
   *   월드 12칸을 3열(열당 4칸)로 나눈다: 열 중심 x = 2, 6, 10.
   *   row 0(앞줄·위) = 그룹 1·2·3, row 1(뒷줄·아래) = 그룹 4·5·6.
   *   준비 화면 배치(script.js getPrepLayout)와 전투 시작 스폰(createBattle)이 이 표를 함께 쓴다.
   *   headroom + badgeZone: 병사 머리(창끝) 위로 번호 배지가 들어가는 높이(칸) — 앞줄 기준 y를 정할 때 쓴다. */
  var PLAYER_GRID = {
    cols: 3, colWidth: 4, perRow: 4,
    spacingX: 1.0, spacingY: 0.92,
    backBottom: 21.5,       // row 1(그룹 4·5·6) 맨 아랫줄 병사 기준 y
    frontMaxBottom: 19.6,   // row 0(그룹 1·2·3) 맨 아랫줄 기준 y (뒷줄이 없거나 작을 때 — v7과 같은 시작 깊이)
    rowGap: 0.36,           // 뒷줄 배지 꼭대기와 앞줄 발끝(기준점 아래 0.17칸)·상자 선 사이 여유
    headroom: 0.80,         // 병사 그림이 기준점 위로 솟는 높이(기병 창끝 포함, 칸)
    badgeZone: 1.53         // 번호 배지 지름(선택 고리 포함 2×22.2px) + 병사 머리와의 틈 — script.js badgeRadius·outer와 맞춘 값
  };
  function _gridCount(v) { return Array.isArray(v) ? v.length : Math.max(0, Math.floor(Number(v) || 0)); }
  function _clampWorld(x, y) {
    return {
      x: round2(Math.max(UNIT_MARGIN, Math.min(WORLD.w - UNIT_MARGIN, x))),
      y: round2(Math.max(UNIT_MARGIN, Math.min(WORLD.h - UNIT_MARGIN, y)))
    };
  }
  function _clampUnit(u) {
    if (u.x < UNIT_MARGIN) u.x = UNIT_MARGIN; else if (u.x > WORLD.w - UNIT_MARGIN) u.x = WORLD.w - UNIT_MARGIN;
    if (u.y < UNIT_MARGIN) u.y = UNIT_MARGIN; else if (u.y > WORLD.h - UNIT_MARGIN) u.y = WORLD.h - UNIT_MARGIN;
    return u;
  }
  /* 그룹별 3열 가로 격자 배치 — [{ gi, col, row, cx, cols, rows, top, bottom, x, y, slots:[{x,y}] }] */
  function playerGroupLayout(counts) {
    counts = counts || [];
    var g = Math.max(1, counts.length);
    var info = [];
    for (var gi = 0; gi < g; gi++) {
      var n = _gridCount(counts[gi]);
      var cols = n <= 0 ? 1 : Math.min(n, PLAYER_GRID.perRow);
      var rows = Math.max(1, Math.ceil(Math.max(1, n) / cols));
      info.push({ gi: gi, col: gi % PLAYER_GRID.cols, row: Math.floor(gi / PLAYER_GRID.cols), n: n, cols: cols, rows: rows });
    }
    var backMaxRows = 0;
    for (var b = 0; b < info.length; b++) if (info[b].row >= 1 && info[b].rows > backMaxRows) backMaxRows = info[b].rows;
    var backTop = backMaxRows ? PLAYER_GRID.backBottom - (backMaxRows - 1) * PLAYER_GRID.spacingY : null;
    var frontBottom = backTop == null ? PLAYER_GRID.frontMaxBottom
      : Math.min(PLAYER_GRID.frontMaxBottom, backTop - (PLAYER_GRID.headroom + PLAYER_GRID.badgeZone + PLAYER_GRID.rowGap));
    var out = [];
    for (var i = 0; i < info.length; i++) {
      var it = info[i];
      var cx = it.col * PLAYER_GRID.colWidth + PLAYER_GRID.colWidth / 2;
      var bottom = it.row === 0 ? frontBottom : PLAYER_GRID.backBottom;
      var top = bottom - (it.rows - 1) * PLAYER_GRID.spacingY;
      var slots = [];
      for (var k = 0; k < it.n; k++) {
        var c = k % it.cols, r = Math.floor(k / it.cols);
        var x = cx + (c - (it.cols - 1) / 2) * PLAYER_GRID.spacingX;
        var y = top + r * PLAYER_GRID.spacingY;
        slots.push(_clampWorld(x, y));
      }
      out.push({
        gi: it.gi, col: it.col, row: it.row, cx: cx, cols: it.cols, rows: it.rows,
        top: round2(top), bottom: round2(bottom), x: cx, y: round2((top + bottom) / 2), slots: slots
      });
    }
    return out;
  }
  /* 내장 스테이지의 기본 아군 스폰 표 — 4그룹 × 6명 기준의 3열 격자 좌표 (실제 스폰은 playerGroupLayout이 계산) */
  function playerGridSpawns() {
    var lay = playerGroupLayout([6, 6, 6, 6]);
    var pts = [];
    for (var i = 0; i < lay.length; i++) for (var k = 0; k < lay[i].slots.length; k++) pts.push([lay[i].slots[k].x, lay[i].slots[k].y]);
    return pts;
  }

  /* 점진적 비용 상승 */
  function unitCost(typeId, n) {
    var t = UNIT_TYPES[typeId] || UNIT_TYPES.infantry;
    return Math.round(t.baseCost * Math.pow(1.3, n));
  }
  function soldierCost(n) { return unitCost('infantry', n); } // (v2 호환) 10 → 13 → 17 → 22 ...
  function archerCost(n) { return unitCost('archer', n); }    // (v2 호환) 15 → 20 → 25 → 33 ...
  /* 병사 랜덤 추가(6종 균등) 비용 (v11): 12 + 2n — 12 → 22 → 32 → 42 → 52 ... (완만한 증가)
   *  예전 12×1.3^n은 30번째에 31,440원, 50번째에 수백만 원까지 폭증했으므로 선형으로 낮췄다. */
  function randomUnitCost(n) { n = Math.max(0, Number(n) || 0); return Math.round(12 + 2 * n); }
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

  /* ── 지형 만들기: 언덕·강·오르막·수풀 사각형 목록 → 12×22 글자 지도 ──
   * 겹침 우선순위: hill > slope > bush > river > flat
   *  (언덕 띠를 가로지르는 오르막 사각형은 언덕 안쪽이 언덕으로 남고 가장자리에만 오르막이 생긴다)
   *  v14: bushes는 맨 뒤 선택 인자 — 예전 buildTerrain(hills, rivers, slopes) 호출과 호환된다.
   */
  function inRects(rects, c, r) {
    for (var i = 0; i < (rects || []).length; i++) {
      var q = rects[i];
      if (c >= q.x0 && c < q.x1 && r >= q.y0 && r < q.y1) return true;
    }
    return false;
  }
  function buildTerrain(hills, rivers, slopes, bushes) {
    var rows = [];
    for (var r = 0; r < WORLD.h; r++) {
      var row = '';
      for (var c = 0; c < WORLD.w; c++) {
        if (inRects(hills, c, r)) row += '^';
        else if (inRects(slopes, c, r)) row += '/';
        else if (inRects(bushes, c, r)) row += 'b';
        else if (inRects(rivers, c, r)) row += '~';
        else row += '.';
      }
      rows.push(row);
    }
    return rows;
  }

  /* ═════════════════════════════════════════════════════════
   *  v14: 6~10 스테이지 랜덤 지형 생성기
   *   · generateRandomStageTerrain(stageId, seed) — 같은 (stageId, seed) → 항상 같은 지형(결정적)
   *   · 위쪽 5줄(0~4행)·아래쪽 5줄(17~21행)은 스폰 안전 구역이라 항상 평지.
   *     가운데 5~16행에만 언덕·오르막·수풀·강을 놓는다.
   *   · 생성 뒤 아군 기준칸(5,19)에서 BFS 거리장(cliffField)으로 모든 칸(언덕·적 스폰·오솔길 포함)이
   *     이어졌는지 검사한다 — 고립된 절벽 섬·갇힌 빈 칸 0개.
   *   · 연결 안 된 칸이 있으면 경계의 비언덕 칸을 오르막으로 뚫어 잇는다.
   *     그래도 규칙을 못 맞추면 최대 30번 다시 시드하고, 마지막에는 안전한 폴백 지형.
   * ═════════════════════════════════════════════════════════ */
  var RANDOM_SAFE_TOP = 5;        // 0~4행 평지(적 스폰)
  var RANDOM_SAFE_BOTTOM = 17;    // 17~21행 평지(아군 스폰)
  var RANDOM_REF_CELL = { c: 5, r: 19 };
  function hashSeed(stageId, seed) {
    var h = ((stageId | 0) * 2654435761) >>> 0;
    h = (h ^ Math.imul(((seed | 0) + 0x9e3779b9) >>> 0, 2246822519)) >>> 0;
    h = (h ^ (h >>> 15)) >>> 0;
    h = Math.imul(h, 2246822519) >>> 0;
    return (h ^ (h >>> 13)) >>> 0;
  }
  function _randInt(rng, n) { return Math.floor(rng() * n); }
  function _countGlyph(terrain, ch) {
    var n = 0;
    for (var r = 0; r < WORLD.h; r++) for (var c = 0; c < WORLD.w; c++) if (terrain[r].charAt(c) === ch) n++;
    return n;
  }
  function _rollRawRandomTerrain(rng, stageId) {
    var hills = [], rivers = [], slopes = [], bushes = [];
    var i, q;
    /* 언덕 1~3 덩어리 — 5~16행 안, 크기 2~5 × 1~3 */
    var nHill = 1 + _randInt(rng, stageId >= 9 ? 3 : 2);
    for (i = 0; i < nHill; i++) {
      var hw = 2 + _randInt(rng, 4), hh = 1 + _randInt(rng, 3);
      if (hw > WORLD.w) hw = WORLD.w;
      var hx = _randInt(rng, WORLD.w - hw + 1);
      var hy = RANDOM_SAFE_TOP + _randInt(rng, (RANDOM_SAFE_BOTTOM - RANDOM_SAFE_TOP) - hh + 1);
      hills.push({ x0: hx, x1: hx + hw, y0: hy, y1: hy + hh });
    }
    /* 강 1줄 또는 2줄 띠 — 절반은 전장을 가로지르고, 절반은 한쪽만 */
    if (rng() < (stageId >= 8 ? 0.75 : 0.6)) {
      var rh = 1 + _randInt(rng, 2);
      var ry = RANDOM_SAFE_TOP + 1 + _randInt(rng, (RANDOM_SAFE_BOTTOM - RANDOM_SAFE_TOP - 2) - rh + 1);
      if (rng() < 0.5) rivers.push({ x0: 0, x1: WORLD.w, y0: ry, y1: ry + rh });
      else {
        var rw = 4 + _randInt(rng, 5);
        var rx = _randInt(rng, WORLD.w - rw + 1);
        rivers.push({ x0: rx, x1: rx + rw, y0: ry, y1: ry + rh });
      }
    }
    /* 수풀 2~4 패치 — 2~4 × 1~2 */
    var nBush = 2 + _randInt(rng, 3);
    for (i = 0; i < nBush; i++) {
      var bw = 2 + _randInt(rng, 3), bh = 1 + _randInt(rng, 2);
      var bx = _randInt(rng, WORLD.w - bw + 1);
      var by = RANDOM_SAFE_TOP + _randInt(rng, (RANDOM_SAFE_BOTTOM - RANDOM_SAFE_TOP) - bh + 1);
      bushes.push({ x0: bx, x1: bx + bw, y0: by, y1: by + bh });
    }
    /* 오르막 — 언덕마다 1~2개를 가로질러 놓아 양쪽(또는 한쪽) 가장자리에 등로를 낸다 */
    for (i = 0; i < hills.length; i++) {
      q = hills[i];
      var nRamp = 1 + _randInt(rng, 2);
      for (var k = 0; k < nRamp; k++) {
        if (rng() < 0.5) {
          /* 세로로 가로지름(위·아래 가장자리에 등로) — 폭 1~2 */
          var sw = 1 + _randInt(rng, 2);
          var sxx = q.x0 + _randInt(rng, (q.x1 - q.x0) - sw + 1);
          slopes.push({ x0: sxx, x1: sxx + sw, y0: Math.max(0, q.y0 - 1), y1: Math.min(WORLD.h, q.y1 + 1) });
        } else {
          /* 가로로 가로지름(좌·우 가장자리에 등로) — 높이 1~2 */
          var sh = 1 + _randInt(rng, 2);
          var syy = q.y0 + _randInt(rng, (q.y1 - q.y0) - sh + 1);
          slopes.push({ x0: Math.max(0, q.x0 - 1), x1: Math.min(WORLD.w, q.x1 + 1), y0: syy, y1: syy + sh });
        }
      }
    }
    return { hills: hills, rivers: rivers, slopes: slopes, bushes: bushes };
  }
  /* 연결 안 된 칸이 있으면 경계의 비언덕 칸을 오르막으로 뚫어 잇는다 */
  function _repairRandomTerrain(raw) {
    var hills = raw.hills, rivers = raw.rivers, bushes = raw.bushes;
    var slopes = raw.slopes.slice();
    var terrain = buildTerrain(hills, rivers, slopes, bushes);
    for (var iter = 0; iter < 20; iter++) {
      terrain = buildTerrain(hills, rivers, slopes, bushes);
      var f = cliffField(terrain, RANDOM_REF_CELL.c, RANDOM_REF_CELL.r);
      var carved = null;
      for (var r = 0; r < WORLD.h && !carved; r++) for (var c = 0; c < WORLD.w && !carved; c++) {
        if (f[r * WORLD.w + c] >= 0) continue;
        for (var d = 0; d < 4 && !carved; d++) {
          var nc = c + (d === 0 ? 1 : d === 1 ? -1 : 0);
          var nr = r + (d === 2 ? 1 : d === 3 ? -1 : 0);
          if (nc < 0 || nc >= WORLD.w || nr < 0 || nr >= WORLD.h) continue;
          if (f[nr * WORLD.w + nc] < 0) continue;
          if (!cliffBlocked(terrain, c, r, nc, nr)) continue;
          var uHill = terrain[r].charAt(c) === '^';
          var sc = uHill ? nc : c, sr = uHill ? nr : r;
          var rect = { x0: sc, x1: sc + 1, y0: sr, y1: sr + 1 };
          var dup = false;
          for (var si = 0; si < slopes.length; si++) {
            if (slopes[si].x0 === rect.x0 && slopes[si].x1 === rect.x1 && slopes[si].y0 === rect.y0 && slopes[si].y1 === rect.y1) dup = true;
          }
          if (!dup) carved = rect;
          break;
        }
      }
      if (!carved) break;
      slopes.push(carved);
    }
    terrain = buildTerrain(hills, rivers, slopes, bushes);
    return { hills: hills, rivers: rivers, slopes: slopes, bushes: bushes, terrain: terrain };
  }
  function _validateRandomTerrain(terrain, stageId) {
    var i, c, r;
    /* 스폰 안전 구역(위 5줄·아래 5줄)은 반드시 평지 */
    for (r = 0; r < WORLD.h; r++) {
      if (r >= RANDOM_SAFE_TOP && r < RANDOM_SAFE_BOTTOM) continue;
      for (c = 0; c < WORLD.w; c++) if (terrain[r].charAt(c) !== '.') return { ok: false, why: 'safe' };
    }
    var f = cliffField(terrain, RANDOM_REF_CELL.c, RANDOM_REF_CELL.r);
    var unreachable = 0;
    for (i = 0; i < WORLD.w * WORLD.h; i++) if (f[i] < 0) unreachable++;
    if (unreachable > 0) return { ok: false, why: 'reach', unreachable: unreachable };
    /* 적 스폰·적 웨이포인트도 같은 거리장으로 닿아야 한다 */
    var st = STAGE_DEFS[stageId - 1];
    if (st) {
      var miss = 0;
      (st.enemies || []).forEach(function (eg) {
        (eg.spawns || []).forEach(function (sp) { if (f[cellRow(sp[1]) * WORLD.w + cellCol(sp[0])] < 0) miss++; });
        (eg.waypoints || []).forEach(function (wp) { if (f[cellRow(wp.y) * WORLD.w + cellCol(wp.x)] < 0) miss++; });
      });
      if (miss > 0) return { ok: false, why: 'enemy', unreachable: miss };
    }
    var hills = _countGlyph(terrain, '^'), slopes = _countGlyph(terrain, '/'), bushes = _countGlyph(terrain, 'b');
    if (hills < 3) return { ok: false, why: 'nohill' };
    if (slopes < 1) return { ok: false, why: 'noramp' };
    if (bushes < 3) return { ok: false, why: 'nobush' };
    if (hills > 60) return { ok: false, why: 'toohill' };
    return { ok: true, why: '', hills: hills, slopes: slopes, bushes: bushes, rivers: _countGlyph(terrain, '~'), unreachable: 0 };
  }
  function _fallbackRandomRects(stageId) {
    var hills = [{ x0: 1, x1: 11, y0: 10, y1: 12 }];
    var slopes = [{ x0: 2, x1: 4, y0: 9, y1: 13 }];
    var bushes = [{ x0: 8, x1: 11, y0: 14, y1: 16 }, { x0: 0, x1: 2, y0: 14, y1: 16 }];
    var rivers = stageId >= 7 ? [{ x0: 0, x1: 12, y0: 5, y1: 6 }] : [];
    return { hills: hills, rivers: rivers, slopes: slopes, bushes: bushes };
  }
  /* 6~10 스테이지용 랜덤 지형 생성 — 순수 함수(부작용 없음). 같은 (stageId, seed) → 같은 결과 */
  function generateRandomStageTerrain(stageId, seed) {
    stageId = Math.max(6, Math.min(MAX_STAGES, stageId | 0)) || 6;
    if (seed == null) seed = 1;
    seed = seed >>> 0;
    var h0 = hashSeed(stageId, seed);
    var attempt, lastWhy = '';
    for (attempt = 0; attempt < 30; attempt++) {
      var rng = mulberry32((h0 + attempt * 7919 + 1) >>> 0);
      var raw = _rollRawRandomTerrain(rng, stageId);
      var fixed = _repairRandomTerrain(raw);
      var v = _validateRandomTerrain(fixed.terrain, stageId);
      if (v.ok) {
        return { stageId: stageId, seed: seed, terrain: fixed.terrain, hills: fixed.hills, rivers: fixed.rivers, slopes: fixed.slopes, bushes: fixed.bushes, attempts: attempt + 1, fallback: false, reachable: true };
      }
      lastWhy = v.why || '';
    }
    var fb = _fallbackRandomRects(stageId);
    var fbTerrain = buildTerrain(fb.hills, fb.rivers, fb.slopes, fb.bushes);
    return { stageId: stageId, seed: seed, terrain: fbTerrain, hills: fb.hills, rivers: fb.rivers, slopes: fb.slopes, bushes: fb.bushes, attempts: 30, fallback: true, reachable: true, why: lastWhy };
  }
  /* 현재 스테이지 탭(STAGES[stageId-1])에 새 랜덤 지형(과 랜덤 적 편성·배치)을 적용한다 — 준비·전투가 같은 지형을 쓴다 */
  function rollStageTerrain(stageId, seed) {
    var st = STAGES[stageId - 1];
    if (!st || !st.randomTerrain) return null;
    if (seed == null) seed = (stageId * 7919 + 17) >>> 0;
    var g = generateRandomStageTerrain(stageId, seed);
    st.terrainSeed = g.seed; st.terrain = g.terrain;
    st.hills = g.hills; st.rivers = g.rivers; st.slopes = g.slopes; st.bushes = g.bushes;
    st.terrainAttempts = g.attempts; st.terrainFallback = g.fallback;
    if (st.randomEnemies) {
      st.enemies = generateRandomEnemies(stageId, g.seed);
      st.enemyPower = computeTeamPower(st.enemies);
    }
    return g;
  }

  /* 랜덤 스테이지(6~10) 적 스폰표 — 위쪽 안전 구역(0~4행), y ≤ 4.0 */
  var RANDOM_TOP_SPAWNS = [[5.1, 2.4], [6.0, 2.4], [6.9, 2.4], [5.1, 3.2], [6.0, 3.2], [6.9, 3.2], [4.2, 2.4], [7.8, 2.4], [4.2, 3.2], [7.8, 3.2], [5.1, 4.0], [6.0, 4.0], [6.9, 4.0], [4.2, 4.0], [7.8, 4.0], [3.3, 2.4], [8.7, 2.4], [3.3, 3.2], [8.7, 3.2], [5.1, 1.6], [6.0, 1.6], [6.9, 1.6]];
  var RANDOM_ENEMY_WP = [{ x: 6.0, y: 14.0 }, { x: 6.0, y: 19.0 }];

  /* ═════════════════════════════════════════════════════════
   *  v14: 전투력 점수 · 6~10스테이지 랜덤 적 편성(전투력 항상 같음)
   *   · 병과별 전투력(투명 공식): hp × atk × 공속 × (1 + 0.25×(사거리-1)) × (0.85 + 0.15×이속) × 10,
   *     5점 단위로 반올림 — 보병 100 · 궁수 135 · 기병 120 · 방패병 105 · 철퇴병 110 · 창병 110.
   *   · 스테이지 6~10은 targetPower가 고정 — 매번 지형·적 배치·병과 조합이 달라져도
   *     computeTeamPower(stage.enemies) === targetPower 이다.
   * ═════════════════════════════════════════════════════════ */
  var POWER_TYPE_ORDER = ['infantry', 'archer', 'cavalry', 'shield', 'mace', 'spear'];
  function computeUnitPower(typeId, star) {
    var t = UNIT_TYPES[typeId];
    if (!t) return 0;
    var raw = t.hp * t.atk * t.attackSpeed * (1 + 0.25 * Math.max(0, t.range - 1)) * (0.85 + 0.15 * t.moveSpeed) * 10;
    var base = Math.round(raw / 5) * 5;
    var m = star ? starMult(star) : 1;
    return base * m;
  }
  function computeTeamPower(enemies) {
    var total = 0;
    (enemies || []).forEach(function (eg) {
      if (typeof eg === 'string') { total += computeUnitPower(eg, 1); return; }
      if (Array.isArray(eg)) {
        eg.forEach(function (u) {
          if (typeof u === 'string') total += computeUnitPower(u, 1);
          else if (u && u.type) total += computeUnitPower(u.type, u.star || 1);
        });
        return;
      }
      if (Array.isArray(eg.units)) {
        eg.units.forEach(function (u) {
          if (typeof u === 'string') total += computeUnitPower(u, 1);
          else if (u && u.type) total += computeUnitPower(u.type, u.star || 1);
        });
      } else if (eg.count) {
        total += computeUnitPower(eg.unit || 'infantry', 1) * Math.max(0, Math.floor(eg.count));
      }
    });
    return total;
  }
  var _powerComboCache = {};
  /* targetPower가 되는 모든 병과별 인원 벡터 [inf,arc,cav,shield,mace,spear] (폴백용) */
  function _powerCombos(target) {
    if (_powerComboCache[target]) return _powerComboCache[target];
    var w = POWER_TYPE_ORDER.map(function (k) { return computeUnitPower(k, 1); });
    var out = [];
    function rec(i, rem, arr) {
      if (i === 5) {
        var c = rem / w[5];
        if (c >= 0 && Math.floor(c) === c) { arr[5] = c; out.push(arr.slice()); }
        return;
      }
      var maxC = Math.floor(rem / w[i]);
      for (var c2 = 0; c2 <= maxC; c2++) { arr[i] = c2; rec(i + 1, rem - c2 * w[i], arr); }
    }
    rec(0, target, [0, 0, 0, 0, 0, 0]);
    _powerComboCache[target] = out;
    return out;
  }
  function _enemyComboValid(cnt, def) {
    var n = 0, i, types = 0;
    for (i = 0; i < 6; i++) { n += cnt[i]; if (cnt[i] > 0) types++; }
    if (n < def.enemyCountRange[0] || n > def.enemyCountRange[1]) return false;
    if (types < def.minEnemyTypes) return false;
    if (cnt[1] < 1 || cnt[0] < 1) return false;                     // 궁수·보병 최소 1
    var front = cnt[0] + cnt[3] + cnt[4] + cnt[5];
    if (front < Math.ceil(n / 2)) return false;                      // 앞줄이 절반 이상
    var mx = Math.max(cnt[0], cnt[1], cnt[2], cnt[3], cnt[4], cnt[5]);
    if (mx > Math.ceil(n * 0.5) + 1) return false;                    // 한 병과가 과반을 넘지 않게
    return true;
  }
  /* 6~10 스테이지 랜덤 적 편성 — 같은 (stageId, seed) → 같은 편성. 병과 총전투력은 항상 def.targetPower */
  function generateRandomEnemies(stageId, seed) {
    stageId = Math.max(6, Math.min(MAX_STAGES, stageId | 0)) || 6;
    if (seed == null) seed = 1;
    seed = seed >>> 0;
    var def = STAGE_DEFS[stageId - 1];
    var target = def.targetPower || 1150;
    var range = def.enemyCountRange || [8, 12];
    var rng = mulberry32(hashSeed(stageId * 97 + 13, seed));
    var weights = POWER_TYPE_ORDER.map(function (k) { return computeUnitPower(k, 1); });
    var chosen = null;
    var attempt, i, k;
    for (attempt = 0; attempt < 900; attempt++) {
      var N = range[0] + Math.floor(rng() * (range[1] - range[0] + 1));
      var cnt = [0, 0, 0, 0, 0, 0];
      for (i = 0; i < N; i++) cnt[Math.floor(rng() * 6)]++;
      var p = 0;
      for (k = 0; k < 6; k++) p += cnt[k] * weights[k];
      if (p !== target) continue;
      if (!_enemyComboValid(cnt, def)) continue;
      chosen = cnt;
      break;
    }
    if (!chosen) {
      /* 폴백: 전수 조합에서 규칙에 맞는 것을 고르고(균형 잡힌 것 우선), 없으면 제약을 풀고 고른다 */
      var all = _powerCombos(target);
      var ok = all.filter(function (a) { return _enemyComboValid(a, def); });
      if (!ok.length) ok = all.filter(function (a) {
        var n = 0; for (var j = 0; j < 6; j++) n += a[j];
        return n >= 1;
      });
      if (!ok.length) ok = all;
      chosen = ok[Math.floor(rng() * ok.length)] || [0, 0, 0, 0, 0, 0];
    }
    var units = [];
    for (k = 0; k < 6; k++) for (i = 0; i < chosen[k]; i++) units.push(POWER_TYPE_ORDER[k]);
    /* 배치 랜덤화: 상단 스폰표를 섞어 유닛 수만큼 앞에서 쓴다 */
    var pool = RANDOM_TOP_SPAWNS.slice();
    for (i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    var spawns = pool.slice(0, Math.max(1, units.length));
    return [{
      name: def.enemyName || ('랜덤 적군 ' + stageId),
      units: units, spawns: spawns, order: 'attack',
      waypoints: RANDOM_ENEMY_WP.map(function (w) { return { x: w.x, y: w.y }; })
    }];
  }

  /* ═════════════════════════════════════════════════════════
   *  스테이지 5개 (v7 — 세로 전장: 아군 아래, 적 위)
   *   1 평지 입문 · 2 중앙 언덕 · 3 강가 우회 · 4 적 언덕 매복 · 5 강 건너 방어전
   *   플레이어는 아래쪽(남쪽)에서 위(북쪽)를 향해, 적은 위쪽(북쪽)에서 아래로 내려온다.
   *   3·5스테이지에 강(가로 띠) — 강을 건너는 적은 모든 능력 -10%, 받는 피해 +10%
   *   v13: 언덕이 있는 2~5스테이지에는 언덕 띠를 가로지르는 오르막(slopes)을 둔다.
   *        오르막으로 닿지 않은 언덕 가장자리는 절벽이라 오르내릴 수 없다 — 오르막은 유일한 등로.
   *   2스테이지부터 적 기병이 섞여 들어와 세 병과를 모두 만난다. 적 구성은
   *   '같은 수·평지' 상성(보 > 기 > 궁 > 보)과 자연 편성(보병3 + 랜덤 1:1:1) 시뮬레이션으로 정했다
   *   v3: 홀드 제거 — 적도 홀드 없이 어택땅/무브로만 움직인다
   * ═════════════════════════════════════════════════════════ */
  var STAGE_DEFS = [
    {
      id: 1,
      name: '평지 3 vs 3',
      sub: '기본기 — 아래에서 출발해 위의 적을 향해 경로를 그리고 어택땅',
      hills: [], rivers: [], slopes: [], bushes: [],
      playerGrid: true,   // v8: 3열 가로 격자 스폰 (createBattle이 playerGroupLayout으로 계산)
      playerSpawns: [[5.1, 19.4], [6.0, 19.4], [6.9, 19.4], [5.1, 20.2], [6.0, 20.2], [6.9, 20.2], [4.2, 19.4], [7.8, 19.4], [4.2, 20.2], [7.8, 20.2], [3.3, 19.4], [8.7, 19.4], [3.3, 20.2], [8.7, 20.2], [5.1, 21.0], [6.0, 21.0], [6.9, 21.0], [4.2, 21.0], [7.8, 21.0]],
      defaultPlan: { order: 'attack', waypoints: [{ x: 2.0, y: 14.0 }, { x: 4.0, y: 8.0 }, { x: 6.0, y: 3.6 }] },
      enemies: [
        { name: '보초 부대', count: 3, spawns: [[5.1, 2.4], [6.0, 2.4], [6.9, 2.4], [5.1, 3.2], [6.0, 3.2], [6.9, 3.2], [4.2, 2.4], [7.8, 2.4]], order: 'attack', waypoints: [{ x: 6.0, y: 10.9 }, { x: 6.0, y: 18.9 }] }
      ],
      reward: 40, repeat: 10,
      hint: '아래쪽에 아군, 위쪽에 적이 있어요. 지도에 손가락으로 위쪽을 향하는 경로를 그린 뒤 [어택땅]으로 출격하세요. 상성은 보병 ▶ 기병 ▶ 궁수 ▶ 보병 — 같은 수로 붙으면 유리한 병과가 앞서요. 시작 보병 3명은 적 보병과 동등해요.'
    },
    {
      id: 2,
      name: '중앙 언덕',
      sub: '가운데 능선을 먼저 차지 — 기병 첫 등장',
      hills: [{ x0: 1, x1: 11, y0: 11, y1: 13 }], rivers: [],
      /* v13: 능선 서쪽(2~3열)의 앞뒤(10·13행)가 오르막 — 이 오르막으로만 능선에 오르내린다 */
      slopes: [{ x0: 2, x1: 4, y0: 10, y1: 14 }],
      /* v14: 능선 앞 동쪽(13~14행 8~10열)과 뒤 서쪽(6~7행 0~1열)에 수풀 — 매복 자리 (행 15+는 최대 편성 아군 스폰과 겹치지 않게 피한다) */
      bushes: [{ x0: 8, x1: 11, y0: 13, y1: 15 }, { x0: 0, x1: 2, y0: 6, y1: 8 }],
      playerGrid: true,   // v8: 3열 가로 격자 스폰 (createBattle이 playerGroupLayout으로 계산)
      playerSpawns: [[5.4, 19.4], [6.0, 19.4], [6.6, 19.4], [5.4, 20.2], [6.0, 20.2], [6.6, 20.2], [4.6, 19.2], [7.4, 19.2], [4.6, 20.2], [7.4, 20.2], [3.8, 19.2], [8.2, 19.2], [3.8, 20.4], [8.2, 20.4], [5.4, 21.0], [6.0, 21.0], [6.6, 21.0], [4.6, 21.0], [7.4, 21.0]],
      defaultPlan: { order: 'attack', waypoints: [{ x: 6.0, y: 16.4 }, { x: 6.0, y: 11.8 }] },
      enemies: [
        { name: '적 본대', units: ['infantry', 'infantry', 'infantry', 'cavalry'], spawns: [[5.1, 2.7], [6.0, 2.7], [6.9, 2.7], [6.0, 3.9], [4.2, 2.7], [7.8, 2.7], [4.2, 3.9], [7.8, 3.9]], order: 'attack', waypoints: [{ x: 6.0, y: 19.0 }] }
      ],
      reward: 55, repeat: 10,
      hint: '적 기병은 빠르게 내려오지만 우리 보병이 기병에게 강해요. 능선은 가장자리가 절벽이라 서쪽 오르막(↗)으로만 오르내릴 수 있어요. 오르막은 피해·회피·사거리 +5%, 이동 -5%예요 — 오르막으로 경로를 그려 먼저 올라가 받아 치면 유리해요.'
    },
    {
      id: 3,
      name: '강가 우회',
      sub: '강을 건너 내려오는 적을 언덕에서 맞이하기',
      hills: [{ x0: 1, x1: 5, y0: 15, y1: 17 }],
      rivers: [{ x0: 0, x1: 12, y0: 8, y1: 10 }],
      /* v13: 언덕 남쪽(2~3열 17행)과 동쪽(5열 15~16행)이 오르막 */
      slopes: [{ x0: 2, x1: 4, y0: 16, y1: 18 }, { x0: 5, x1: 6, y0: 15, y1: 17 }],
      /* v14: 강 남쪽 오른편(13~14행 7~10열)과 왼쪽 둑(12~13행 0~1열) 수풀 */
      bushes: [{ x0: 7, x1: 11, y0: 13, y1: 15 }, { x0: 0, x1: 2, y0: 12, y1: 14 }],
      playerGrid: true,   // v8: 3열 가로 격자 스폰 (createBattle이 playerGroupLayout으로 계산)
      playerSpawns: [[3.0, 19.6], [3.6, 19.6], [4.2, 19.6], [3.0, 20.4], [3.6, 20.4], [4.2, 20.4], [2.4, 19.4], [4.8, 19.4], [3.3, 18.8], [3.9, 18.8]],
      defaultPlan: { order: 'attack', waypoints: [{ x: 3.2, y: 17.4 }, { x: 3.0, y: 16.0 }] },
      enemies: [
        { name: '적 추격대', units: ['infantry', 'infantry', 'cavalry', 'cavalry'], spawns: [[7.8, 2.8], [8.7, 2.8], [9.6, 2.8], [8.7, 4.0], [7.8, 4.0], [9.6, 4.0], [6.9, 2.8], [10.5, 2.8]], order: 'attack', waypoints: [{ x: 8.8, y: 7.4 }, { x: 8.8, y: 12.8 }, { x: 3.4, y: 17.2 }] },
        { name: '적 궁수', count: 1, unit: 'archer', spawns: [[9.6, 1.7], [8.7, 1.7]], order: 'attack', waypoints: [{ x: 8.8, y: 7.4 }, { x: 8.8, y: 12.8 }, { x: 3.4, y: 17.2 }] }
      ],
      reward: 65, repeat: 10,
      hint: '강 위 유닛은 모든 능력이 10% 떨어지고 받는 피해는 10% 커져요. 적은 강을 오른편으로 건너 내려와요 — 궁수와 보병으로 받아 치고, 왼쪽 언덕은 남쪽·동쪽 오르막(↗)으로만 오를 수 있으니 오르막으로 경로를 그려 먼저 자리 잡으세요.'
    },
    {
      id: 4,
      name: '적 언덕 매복',
      sub: '적이 위쪽 능선을 차지했다 — 병력을 키워 공략',
      hills: [{ x0: 1, x1: 11, y0: 6, y1: 8 }], rivers: [],
      /* v13: 적 언덕 앞뒤(5·8행) 4~7열이 오르막 — 적 능선으로 통하는 유일한 등로 */
      slopes: [{ x0: 4, x1: 8, y0: 5, y1: 9 }],
      /* v14: 적 능선 아래 좌우(9~10행)와 왼쪽 아래(14행 0~1열) 수풀 — 등로 양옆 매복 */
      bushes: [{ x0: 0, x1: 3, y0: 9, y1: 11 }, { x0: 9, x1: 12, y0: 9, y1: 11 }, { x0: 0, x1: 2, y0: 14, y1: 15 }],
      playerGrid: true,   // v8: 3열 가로 격자 스폰 (createBattle이 playerGroupLayout으로 계산)
      playerSpawns: [[5.4, 19.4], [6.0, 19.4], [6.6, 19.4], [5.4, 20.2], [6.0, 20.2], [6.6, 20.2], [4.6, 19.2], [7.4, 19.2], [4.6, 20.2], [7.4, 20.2], [3.8, 19.2], [8.2, 19.2], [3.8, 20.4], [8.2, 20.4], [5.4, 21.0], [6.0, 21.0], [6.6, 21.0], [4.6, 21.0], [7.4, 21.0]],
      defaultPlan: { order: 'attack', waypoints: [{ x: 6.0, y: 15.0 }, { x: 6.0, y: 7.0 }] },
      enemies: [
        { name: '언덕 수비대', units: ['infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'cavalry', 'cavalry'], spawns: [[1.4, 7.2], [2.36, 7.2], [3.32, 7.2], [4.28, 7.2], [5.24, 7.2], [6.2, 7.2], [7.16, 7.2], [8.12, 7.2], [9.08, 7.2], [10.04, 7.2], [11.0, 7.2]], order: 'attack', waypoints: [{ x: 6.0, y: 7.2 }] },
        { name: '언덕 궁수', count: 1, unit: 'archer', spawns: [[8.2, 6.5], [9.2, 6.5], [10.2, 6.5]], order: 'attack', waypoints: [{ x: 8.2, y: 6.5 }] }
      ],
      reward: 80, repeat: 10,
      hint: '위쪽 능선 위 적은 강해요. 능선 가장자리는 절벽이고 가운데 오르막(↗)으로만 올라갈 수 있어요. 기병은 궁수를, 궁수는 보병을, 보병은 기병을 이겨요. 병사를 더 뽑고, 기병으로 적 궁수를 끊고 궁수로 적 보병을 깎으면 능선도 넘을 수 있어요.'
    },
    {
      id: 5,
      name: '강 건너 방어전',
      sub: '강과 언덕을 등지고 수적 열세 막아 내기',
      hills: [{ x0: 2, x1: 6, y0: 12, y1: 14 }],
      rivers: [{ x0: 0, x1: 12, y0: 10, y1: 12 }],
      /* v13: 언덕 동쪽(6~7열 12~13행)이 오르막 — 북·서·남 가장자리는 절벽이고
       *   적은 강(10~11행)을 건너온 그대로(=강 -10% 상태) 동쪽 오르막으로 언덕에 올라선다 */
      slopes: [{ x0: 6, x1: 8, y0: 12, y1: 14 }],
      /* v14: 강 남쪽 서쪽·동쪽 둑(12~14행)과 오른쪽 아래(14행 7~9열) 수풀 */
      bushes: [{ x0: 0, x1: 2, y0: 13, y1: 15 }, { x0: 8, x1: 12, y0: 12, y1: 14 }, { x0: 7, x1: 10, y0: 14, y1: 15 }],
      playerGrid: true,   // v8: 3열 가로 격자 스폰 (createBattle이 playerGroupLayout으로 계산)
      playerSpawns: [[3.2, 19.6], [3.8, 19.6], [4.4, 19.6], [3.2, 20.4], [3.8, 20.4], [4.4, 20.4], [2.6, 19.4], [5.0, 19.4], [3.5, 18.8], [4.1, 18.8], [2.6, 20.6], [5.0, 20.6], [5.6, 19.8], [6.2, 20.6], [2.8, 21.2], [3.8, 21.2], [5.0, 21.2], [6.8, 19.8], [7.4, 20.6]],
      defaultPlan: { order: 'attack', waypoints: [{ x: 3.8, y: 16.0 }, { x: 4.0, y: 13.0 }] },
      enemies: [
        { name: '적 대군', units: ['infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'cavalry', 'cavalry', 'cavalry'], spawns: [[5.1, 2.8], [6.0, 2.8], [6.9, 2.8], [5.1, 3.9], [6.0, 3.9], [6.9, 3.9], [5.1, 4.9], [6.0, 4.9], [6.9, 4.9]], order: 'attack', waypoints: [{ x: 6.4, y: 9.0 }, { x: 5.4, y: 12.5 }] },
        { name: '적 궁수', count: 1, unit: 'archer', spawns: [[5.1, 1.8], [6.9, 1.8]], order: 'attack', waypoints: [{ x: 6.4, y: 9.0 }, { x: 5.4, y: 12.5 }] }
      ],
      reward: 100, repeat: 10,
      hint: '강둑 언덕은 북·서·남 가장자리가 절벽이에요 — 동쪽에 붙은 오르막(↗)으로만 오르내릴 수 있어요. 언덕으로 가는 경로를 [어택땅]으로 그리세요. 적은 강을 건너느라 10% 약해져요. 보병으로 적 기병을 막고, 궁수로 적 보병을 쓰러뜨리세요.'
    },
    /* ── v14: 6~10 스테이지 — 들어갈 때마다 새 시드로 지형·적 편성·배치를 다시 만드는 랜덤 스테이지 ──
     *   targetPower 고정: 지형·적 배치·병과 조합이 바뀌어도 총 전투력은 항상 같다.
     *   fogOfWar: 상단 0~10행은 적 진영 안개 — 아군 시야(약 3.8칸)로만 걷힌다. */
    {
      id: 6,
      name: '산길 매복',
      sub: '랜덤 지형 — 매번 달라지는 산길',
      randomTerrain: true, randomEnemies: true, fogOfWar: true,
      targetPower: 1150, enemyCountRange: [9, 11], minEnemyTypes: 3, enemyName: '산길 적군',
      hills: [], rivers: [], slopes: [], bushes: [],
      playerGrid: true,
      defaultPlan: { order: 'attack', waypoints: [{ x: 6.0, y: 15.0 }, { x: 6.0, y: 8.0 }] },
      enemies: [],
      reward: 120, repeat: 12,
      hint: '들어갈 때마다 지형·적 배치·병과 조합이 새로 바뀌는 랜덤 스테이지예요. 적 전투력은 항상 1150으로 같아요. 상단은 안개 — 아군이 다가가야 걷히고, 수풀에 숨은 적은 가까이 가거나 화공(🔥)으로 불태워 드러내세요.'
    },
    {
      id: 7,
      name: '강 건너 기습',
      sub: '랜덤 지형 — 강과 수풀이 매번 새로',
      randomTerrain: true, randomEnemies: true, fogOfWar: true,
      targetPower: 1350, enemyCountRange: [10, 13], minEnemyTypes: 4, enemyName: '기습대',
      hills: [], rivers: [], slopes: [], bushes: [],
      playerGrid: true,
      defaultPlan: { order: 'attack', waypoints: [{ x: 6.0, y: 15.0 }, { x: 6.0, y: 8.0 }] },
      enemies: [],
      reward: 140, repeat: 14,
      hint: '랜덤 지형 스테이지예요. 적 전투력은 항상 1350으로 같고 병과 조합·배치만 달라져요. 안개는 아군 시야로 걷히고, 수풀에 들어가면 은신 — 화공(🔥)으로 불태우면 그 위 유닛 모두가 더 큰 피해를 받아요.'
    },
    {
      id: 8,
      name: '험로 돌파',
      sub: '랜덤 지형 — 적이 더 많고 다양해짐',
      randomTerrain: true, randomEnemies: true, fogOfWar: true,
      targetPower: 1550, enemyCountRange: [12, 15], minEnemyTypes: 4, enemyName: '험로 수비대',
      hills: [], rivers: [], slopes: [], bushes: [],
      playerGrid: true,
      defaultPlan: { order: 'attack', waypoints: [{ x: 6.0, y: 15.0 }, { x: 6.0, y: 8.0 }] },
      enemies: [],
      reward: 160, repeat: 16,
      hint: '랜덤 지형 스테이지예요. 적 전투력은 항상 1550으로 같아요. 두 삼각형 상성(보▶기▶궁▶보 · 철▶방▶창▶철)을 섞어 편성하고, 화공(🔥)은 수풀에 숨은 적이나 몰린 적에게 아껴 쓰세요.'
    },
    {
      id: 9,
      name: '포위망',
      sub: '랜덤 지형 — 수적 열세를 지형으로 이겨라',
      randomTerrain: true, randomEnemies: true, fogOfWar: true,
      targetPower: 1750, enemyCountRange: [14, 17], minEnemyTypes: 5, enemyName: '포위군',
      hills: [], rivers: [], slopes: [], bushes: [],
      playerGrid: true,
      defaultPlan: { order: 'attack', waypoints: [{ x: 6.0, y: 15.0 }, { x: 6.0, y: 8.0 }] },
      enemies: [],
      reward: 180, repeat: 18,
      hint: '랜덤 지형 스테이지예요. 적 전투력은 항상 1750으로 같아요. 언덕 위에서 받으면 피해·회피·사거리 +10%, 오르막은 그 절반 — 수풀 은신과 화공(🔥)으로 지형을 내 편으로 만드세요.'
    },
    {
      id: 10,
      name: '최후의 결전',
      sub: '랜덤 지형 — 모든 병과가 총출동',
      randomTerrain: true, randomEnemies: true, fogOfWar: true,
      targetPower: 2000, enemyCountRange: [15, 20], minEnemyTypes: 5, enemyName: '결전 대군',
      hills: [], rivers: [], slopes: [], bushes: [],
      playerGrid: true,
      defaultPlan: { order: 'attack', waypoints: [{ x: 6.0, y: 15.0 }, { x: 6.0, y: 8.0 }] },
      enemies: [],
      reward: 200, repeat: 20,
      hint: '마지막 랜덤 지형 스테이지예요. 적 전투력은 항상 2000으로 같고 매번 지형·배치·조합이 새로 바뀌어요. 6병과 상성과 수풀·오르막·절벽·화공을 모두 활용하세요.'
    }
  ];

  /* 지형 문자열을 붙여 스테이지 객체로 만든다 */
  function buildStage(def) {
    var copy = {};
    for (var k in def) if (Object.prototype.hasOwnProperty.call(def, k)) copy[k] = def[k];
    copy.hills = def.hills || [];
    copy.rivers = def.rivers || [];
    copy.slopes = def.slopes || [];
    copy.bushes = def.bushes || [];
    /* v8: 내장 스테이지(playerGrid)는 3열 가로 격자로 아군을 스폰한다 —
     * playerSpawns 표도 같은 격자(최대 편성 기준)에서 만들어 둔다. */
    if (def.playerGrid) copy.playerSpawns = playerGridSpawns();
    if (def.randomTerrain) {
      /* 처음에도 유효한 지형으로 시작한다 — 실제 진입 때 script가 rollStageTerrain으로 새 시드를 준다 */
      var seed0 = def.defaultSeed != null ? def.defaultSeed : (1000 + def.id * 97);
      var g = generateRandomStageTerrain(def.id, seed0);
      copy.terrainSeed = g.seed; copy.terrain = g.terrain;
      copy.hills = g.hills; copy.rivers = g.rivers; copy.slopes = g.slopes; copy.bushes = g.bushes;
      copy.terrainFallback = g.fallback;
      if (def.randomEnemies) {
        copy.enemies = generateRandomEnemies(def.id, g.seed);
        copy.enemyPower = computeTeamPower(copy.enemies);
      }
    } else {
      copy.terrain = buildTerrain(copy.hills, copy.rivers, copy.slopes, copy.bushes);
      copy.enemyPower = computeTeamPower(copy.enemies);
    }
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
   *  v14: 수풀 은신 · 화공(연소) 규칙
   *   · battle.fire['c,r'] = { state: 'burning' | 'burned', t, spread } — 전장마다 별도(지형 글자는 그대로 'b')
   *   · 은신: 수풀 위 + 불타지/타지 않은 수풀 + revealTimer 0 + 1.5칸 안에 적 없음
   *   · 공격 시작 시 revealTimer = REVEAL_SECONDS(1.6) — 공격마다 갱신
   *   · 화공: useFireAttack(battle, x, y) — 착탄 칸 유닛에 FIRE_STRIKE_DMG, 수풀이면 burning
   *     burning 칸은 BURN_SPREAD_DELAY마다 상하좌우 수풀로 번지고 BURN_SECONDS 뒤 burned
   * ═════════════════════════════════════════════════════════ */
  function cellFireState(battle, c, r) {
    if (!battle || !battle.fire) return null;
    var f = battle.fire[c + ',' + r];
    return f ? f.state : null;
  }
  function fireStateAt(battle, x, y) {
    return cellFireState(battle, cellCol(x), cellRow(y));
  }
  function _bushGlyphAt(terrain, c, r) {
    if (c < 0 || r < 0 || c >= WORLD.w || r >= WORLD.h) return false;
    return terrain[r].charAt(c) === 'b';
  }
  function isUnitStealthed(battle, u) {
    if (!u || !u.alive || !battle || !battle.terrain) return false;
    if ((u.revealTimer || 0) > 0) return false;
    if (terrainAtXY(battle.terrain, u.x, u.y).id !== 'bush') return false;
    var fs = cellFireState(battle, cellCol(u.x), cellRow(u.y));
    if (fs === 'burning' || fs === 'burned') return false;
    for (var i = 0; i < battle.units.length; i++) {
      var o = battle.units[i];
      if (!o.alive || o.team === u.team) continue;
      if (dist(u.x, u.y, o.x, o.y) <= STEALTH_ADJACENT_DIST) return false;
    }
    return true;
  }
  function _refreshStealth(battle) {
    var us = battle.units;
    for (var i = 0; i < us.length; i++) {
      var u = us[i];
      if (u.revealTimer > 0) u.revealTimer = Math.max(0, u.revealTimer - DT);
    }
    for (var j = 0; j < us.length; j++) {
      var v = us[j];
      v.stealthed = v.alive ? isUnitStealthed(battle, v) : false;
    }
  }
  function _terrainVuln(battle, x, y) {
    var v = terrainAtXY(battle.terrain, x, y).vuln;
    if (fireStateAt(battle, x, y) === 'burning') v *= BURN_VULN;
    return v;
  }
  function _igniteBushCell(battle, c, r) {
    if (!_bushGlyphAt(battle.terrain, c, r)) return false;
    var key = c + ',' + r;
    if (battle.fire[key]) return false;
    battle.fire[key] = { state: 'burning', t: BURN_SECONDS, spread: BURN_SPREAD_DELAY };
    /* 불 속에서는 바로 드러난다 */
    for (var i = 0; i < battle.units.length; i++) {
      var u = battle.units[i];
      if (u.alive && cellCol(u.x) === c && cellRow(u.y) === r) u.stealthed = false;
    }
    battle.events.push({ type: 'ignite', c: c, r: r, x: c + 0.5, y: r + 0.5, t: battle.time });
    return true;
  }
  /* 화공 — 전투 중 화면에서 고른 타일 (x,y)에 불화살 착탄 */
  function useFireAttack(battle, x, y) {
    if (!battle || battle.over) return { ok: false, reason: 'over' };
    if ((battle.fireUsesLeft || 0) <= 0) return { ok: false, reason: 'empty' };
    var c = cellCol(x), r = cellRow(y);
    var cx = c + 0.5, cy = r + 0.5;
    battle.fireUsesLeft--;
    battle.events.push({ type: 'fireStrike', x: cx, y: cy, c: c, r: r, t: battle.time });
    /* 착탄 칸의 모든 유닛(피아 구분 없이)에게 바로 화염 피해 */
    for (var i = 0; i < battle.units.length; i++) {
      var u = battle.units[i];
      if (!u.alive) continue;
      if (cellCol(u.x) !== c || cellRow(u.y) !== r) continue;
      applyDamage(battle, 0, u, FIRE_STRIKE_DMG, cx, cy, 'fire', 'even');
    }
    var ignited = _igniteBushCell(battle, c, r);
    return { ok: true, c: c, r: r, ignited: ignited, usesLeft: battle.fireUsesLeft };
  }
  function _updateFire(battle) {
    if (!battle.fire) return;
    var keys = Object.keys(battle.fire);
    var spreadTo = [];
    for (var i = 0; i < keys.length; i++) {
      var f = battle.fire[keys[i]];
      if (!f || f.state !== 'burning') continue;
      var parts = keys[i].split(','), c = Number(parts[0]), r = Number(parts[1]);
      f.t -= DT;
      if (f.spread > 0) {
        f.spread -= DT;
        if (f.spread <= 0) {
          f.spread = 0;
          var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
          for (var d = 0; d < 4; d++) {
            var nc = c + dirs[d][0], nr = r + dirs[d][1];
            if (!_bushGlyphAt(battle.terrain, nc, nr)) continue;
            if (battle.fire[nc + ',' + nr]) continue;
            spreadTo.push([nc, nr]);
          }
        }
      }
      if (f.t <= 0) {
        f.t = 0; f.state = 'burned'; delete f.spread;
        battle.events.push({ type: 'burnout', c: c, r: r, x: c + 0.5, y: r + 0.5, t: battle.time });
      }
    }
    for (var s = 0; s < spreadTo.length; s++) _igniteBushCell(battle, spreadTo[s][0], spreadTo[s][1]);
  }
  function _applyBurnDot(battle) {
    for (var i = 0; i < battle.units.length; i++) {
      var u = battle.units[i];
      if (!u.alive) continue;
      if (cellFireState(battle, cellCol(u.x), cellRow(u.y)) !== 'burning') { u._burnAcc = 0; continue; }
      u._burnAcc = (u._burnAcc || 0) + BURN_DOT_PER_SEC * DT;
      while (u._burnAcc >= BURN_DOT_TICK - 1e-9 && u.alive) {
        u._burnAcc -= BURN_DOT_TICK;
        applyDamage(battle, 0, u, BURN_DOT_TICK, u.x, u.y, 'burn', 'even');
      }
    }
  }

  /* ═════════════════════════════════════════════════════════
   *  v14: 전장의 안개(fogOfWar) — 6~10 랜덤 스테이지
   *   · enemy zone: 0~FOG_BOUNDARY_ROW-1행(0~10행)은 처음엔 안개. 아래 셈(11~21행)은 항상 보인다.
   *   · 전투 중 아군 유닛의 시야 반경(기본 3.8칸 · 궁수 +0.8 · 언덕/오르막 위 +0.6) 안의 칸이
   *     영구히 밝아진다(battle.explored). 시야는 엔진의 수풀 은신과 별개 — 안개가 걷힌 수풀의 적도
   *     수풀 은신(인접 1.5칸 또는 공격 시 노출)을 그대로 따른다.
   * ═════════════════════════════════════════════════════════ */
  var VISION_RADIUS = 3.8;
  var VISION_ARCHER_BONUS = 0.8;
  var VISION_HILL_BONUS = 0.6;
  var FOG_BOUNDARY_ROW = 11;
  function _unitVisionRadius(battle, u) {
    var r = VISION_RADIUS;
    if (u.type === 'archer') r += VISION_ARCHER_BONUS;
    var t = terrainAtXY(battle.terrain, u.x, u.y);
    if (t.id === 'hill' || t.id === 'slope') r += VISION_HILL_BONUS;
    return r;
  }
  function _updateFog(battle) {
    if (!battle || !battle.fogEnabled || !battle.explored) return;
    var W = WORLD.w, H = WORLD.h, ex = battle.explored;
    for (var i = 0; i < battle.units.length; i++) {
      var u = battle.units[i];
      if (!u.alive || u.team !== 'player') continue;
      var rad = _unitVisionRadius(battle, u);
      var rr = rad * rad;
      var r0 = Math.max(0, Math.floor(u.y - rad)), r1 = Math.min(H - 1, Math.floor(u.y + rad));
      var c0 = Math.max(0, Math.floor(u.x - rad)), c1 = Math.min(W - 1, Math.floor(u.x + rad));
      for (var r = r0; r <= r1; r++) for (var c = c0; c <= c1; c++) {
        var dx = (c + 0.5) - u.x, dy = (r + 0.5) - u.y;
        if (dx * dx + dy * dy <= rr) ex[r * W + c] = 1;
      }
    }
  }
  function _initFog(battle) {
    if (!battle.fogEnabled) { battle.explored = null; return; }
    var W = WORLD.w, H = WORLD.h;
    var ex = new Uint8Array(W * H);
    for (var r = FOG_BOUNDARY_ROW; r < H; r++) for (var c = 0; c < W; c++) ex[r * W + c] = 1;
    battle.explored = ex;
    _updateFog(battle);
  }
  function isCellExplored(battle, x, y) {
    if (!battle || !battle.fogEnabled) return true;
    if (!battle.explored) return false;
    return !!battle.explored[cellRow(y) * WORLD.w + cellCol(x)];
  }

  /* ═════════════════════════════════════════════════════════
   *  v13: 절벽(cliff) 이동 규칙 · 오르막 경유 길찾기
   *   · 언덕(^)과 그 밖의 칸 사이는, 그 밖의 칸이 오르막(/)일 때만 오르내릴 수 있다.
   *     오르막이 닿지 않은 언덕 가장자리는 절벽이라 진입·이탈 모두 막힌다.
   *     언덕↔언덕 · 오르막↔평지/강 은 자유롭게 지난다.
   *   · 직선이 절벽에 막히면 목표 칸까지의 BFS 거리장(오르막을 경유하는 최단 칸 수)을 따라
   *     다음 칸 중심으로 걸어간다 — 거리장은 (지형, 목표 칸)마다 한 번만 계산해 둔다.
   * ═════════════════════════════════════════════════════════ */
  function cellCol(x) { var c = Math.floor(x); return c < 0 ? 0 : (c >= WORLD.w ? WORLD.w - 1 : c); }
  function cellRow(y) { var r = Math.floor(y); return r < 0 ? 0 : (r >= WORLD.h ? WORLD.h - 1 : r); }
  function terrainInfo(terrain) {
    if (terrain && terrain._zhugeTerrainInfo) return terrain._zhugeTerrainInfo;
    var n = WORLD.w * WORLD.h;
    var hill = new Uint8Array(n), slope = new Uint8Array(n), hasHill = false;
    for (var r = 0; r < WORLD.h; r++) {
      var row = (terrain && terrain[r]) || '';
      for (var c = 0; c < WORLD.w; c++) {
        var g = row.charAt(c);
        if (g === '^') { hill[r * WORLD.w + c] = 1; hasHill = true; }
        else if (g === '/') slope[r * WORLD.w + c] = 1;
      }
    }
    var info = { hill: hill, slope: slope, hasHill: hasHill, fields: {} };
    if (terrain) { try { terrain._zhugeTerrainInfo = info; } catch (e) {} }
    return info;
  }
  /* 직교로 맞닿은 두 칸 사이가 열려 있는가 — 한쪽이 언덕이고 다른 쪽이 오르막이면 오르막 쪽만 오르내릴 수 있다 */
  function edgeOpenInfo(info, c1, r1, c2, r2) {
    if (c1 === c2 && r1 === r2) return true;
    var a = r1 * WORLD.w + c1, b = r2 * WORLD.w + c2;
    var ha = info.hill[a], hb = info.hill[b];
    if (ha === hb) return true;
    return !!(ha ? info.slope[b] : info.slope[a]);
  }
  /* 직교로 맞닿은 두 칸 사이가 절벽인가 (언덕↔비언덕, 비언덕 쪽이 오르막이 아님) */
  function cliffBlocked(terrain, c1, r1, c2, r2) {
    var info = terrainInfo(terrain);
    if (!info.hasHill) return false;
    if (c1 < 0 || r1 < 0 || c1 >= WORLD.w || r1 >= WORLD.h || c2 < 0 || r2 < 0 || c2 >= WORLD.w || r2 >= WORLD.h) return false;
    return !edgeOpenInfo(info, c1, r1, c2, r2);
  }
  /* 인접 칸(직교·대각)으로의 한 걸음이 열려 있는가 — 대각은 모서리 둘레 네 변이 모두 열려 있어야 한다 */
  function stepOpenInfo(info, pc, pr, c, r) {
    if (pc === c || pr === r) return edgeOpenInfo(info, pc, pr, c, r);
    /* 대각: 모서리 둘레 네 변이 모두 열려 있어야 한다 — 절벽 모서리를 스쳐 건너뛰지 못하게 */
    return edgeOpenInfo(info, pc, pr, c, pr) && edgeOpenInfo(info, c, pr, c, r) &&
           edgeOpenInfo(info, pc, pr, pc, r) && edgeOpenInfo(info, pc, r, c, r);
  }
  /* 직선 구간 (x0,y0)→(x1,y1)이 절벽을 넘지 않는가 — 0.2칸 간격 샘플링 */
  function canStep(terrain, x0, y0, x1, y1) {
    if (!terrain) return true;
    var pc = cellCol(x0), pr = cellRow(y0);
    if (pc === cellCol(x1) && pr === cellRow(y1)) return true;   // 같은 칸 안이면 절벽을 넘을 수 없다
    var info = terrainInfo(terrain);
    if (!info.hasHill) return true;
    var dx = x1 - x0, dy = y1 - y0;
    var d = Math.sqrt(dx * dx + dy * dy);
    /* 아주 미세한 밀림(1e-10칸)이라도 칸 경계를 넘으면 검사한다 — 분리 밀림이 계산 오차로 절벽을 넘지 않게 */
    var n = Math.max(1, Math.ceil(d / 0.2));
    for (var i = 1; i <= n; i++) {
      var x = x0 + dx * i / n, y = y0 + dy * i / n;
      var c = cellCol(x), r = cellRow(y);
      if (c !== pc || r !== pr) {
        if (!stepOpenInfo(info, pc, pr, c, r)) return false;
        pc = c; pr = r;
      }
    }
    return true;
  }
  /* 목표 칸 (gc,gr)까지 절벽 규칙을 지키는 최단 거리(칸 수) — 오르막을 경유한다. 도달 불가 칸은 -1 */
  function cliffField(terrain, gc, gr) {
    var info = terrainInfo(terrain);
    gc = Math.max(0, Math.min(WORLD.w - 1, gc | 0)); gr = Math.max(0, Math.min(WORLD.h - 1, gr | 0));
    var key = gc + ',' + gr;
    if (info.fields[key]) return info.fields[key];
    var n = WORLD.w * WORLD.h;
    var dist = new Int16Array(n);
    for (var i = 0; i < n; i++) dist[i] = -1;
    var q = new Int16Array(n), head = 0, tail = 0;
    var start = gr * WORLD.w + gc;
    dist[start] = 0; q[tail++] = start;
    while (head < tail) {
      var cur = q[head++], c = cur % WORLD.w, r = (cur - c) / WORLD.w, d = dist[cur];
      for (var k = 0; k < 4; k++) {
        var nc = c + (k === 0 ? 1 : k === 1 ? -1 : 0);
        var nr = r + (k === 2 ? 1 : k === 3 ? -1 : 0);
        if (nc < 0 || nc >= WORLD.w || nr < 0 || nr >= WORLD.h) continue;
        var ni = nr * WORLD.w + nc;
        if (dist[ni] >= 0) continue;
        if (!edgeOpenInfo(info, c, r, nc, nr)) continue;
        dist[ni] = d + 1; q[tail++] = ni;
      }
    }
    info.fields[key] = dist;
    return dist;
  }
  /* 거리장을 따라 (uc,ur)에서 다음에 갈 이웃 칸 — 목표 (tx,ty)에 더 가까운 쪽을 고른다 */
  function flowNextCell(terrain, uc, ur, field, tx, ty) {
    var info = terrainInfo(terrain);
    var cur = field[ur * WORLD.w + uc];
    if (cur <= 0) return null;
    var best = null, bestD = Infinity;
    for (var k = 0; k < 4; k++) {
      var nc = uc + (k === 0 ? 1 : k === 1 ? -1 : 0);
      var nr = ur + (k === 2 ? 1 : k === 3 ? -1 : 0);
      if (nc < 0 || nc >= WORLD.w || nr < 0 || nr >= WORLD.h) continue;
      if (field[nr * WORLD.w + nc] !== cur - 1) continue;
      if (!edgeOpenInfo(info, uc, ur, nc, nr)) continue;
      var ddx = nc + 0.5 - tx, ddy = nr + 0.5 - ty;
      var dd = ddx * ddx + ddy * ddy;
      if (dd < bestD) { bestD = dd; best = { c: nc, r: nr }; }
    }
    return best;
  }

  /* ═════════════════════════════════════════════════════════
   *  자유 곡선 경로 — raw 포인터 점 → 등간격·스무딩 웨이포인트
   *   rawPoints: [{x,y}] (월드 좌표)
   *   opts: { spacing=0.5, maxPoints=24, smooth=2 }
   *    · 월드 밖은 안쪽으로 클램프, 너무 가까운 점은 버림
   *    · 호 길이를 따라 spacing 간격으로 균등 재샘플링(최대 maxPoints)
   *    · 양 끝점은 고정하고 중간점만 이동평균으로 가볍게 스무딩
   * ═════════════════════════════════════════════════════════ */
  function round2(v) { return Math.round(v * 100) / 100; }
  function resamplePath(rawPoints, opts) {
    opts = opts || {};
    var spacing = opts.spacing > 0 ? opts.spacing : PATH_SPACING;
    var maxPoints = opts.maxPoints > 2 ? Math.floor(opts.maxPoints) : PATH_MAX_POINTS;
    var passes = opts.smooth == null ? 2 : Math.max(0, Math.floor(opts.smooth));
    var minDist = opts.minDist == null ? PATH_MIN_DIST : opts.minDist;
    var padX = 0.45, padY = 0.45;
    var pts = [];
    if (Array.isArray(rawPoints)) {
      for (var i = 0; i < rawPoints.length; i++) {
        var p = rawPoints[i];
        if (!p) continue;
        var x = Number(p.x), y = Number(p.y);
        if (!isFinite(x) || !isFinite(y)) continue;
        x = Math.max(padX, Math.min(WORLD.w - padX, x));
        y = Math.max(padY, Math.min(WORLD.h - padY, y));
        if (pts.length) {
          var lx = pts[pts.length - 1].x, ly = pts[pts.length - 1].y;
          if (Math.sqrt((x - lx) * (x - lx) + (y - ly) * (y - ly)) < minDist) continue;
        }
        pts.push({ x: x, y: y });
      }
    }
    if (!pts.length) return [];
    if (pts.length === 1) return [{ x: round2(pts[0].x), y: round2(pts[0].y) }];

    var cum = [0];
    for (var d = 1; d < pts.length; d++) {
      var dx = pts[d].x - pts[d - 1].x, dy = pts[d].y - pts[d - 1].y;
      cum.push(cum[d - 1] + Math.sqrt(dx * dx + dy * dy));
    }
    var total = cum[cum.length - 1];
    if (total < spacing * 0.5) {
      var lastP = pts[pts.length - 1];
      return [{ x: round2(lastP.x), y: round2(lastP.y) }];
    }
    var n = Math.max(2, Math.min(maxPoints, Math.ceil(total / spacing) + 1));
    var out = [];
    var seg = 1;
    for (var k = 0; k < n; k++) {
      var target = total * k / (n - 1);
      while (seg < cum.length - 1 && cum[seg] < target) seg++;
      var d0 = cum[seg - 1], d1 = cum[seg];
      var f = d1 - d0 > 1e-9 ? (target - d0) / (d1 - d0) : 0;
      out.push({
        x: pts[seg - 1].x + (pts[seg].x - pts[seg - 1].x) * f,
        y: pts[seg - 1].y + (pts[seg].y - pts[seg - 1].y) * f
      });
    }
    for (var s = 0; s < passes; s++) {
      var prev = out.map(function (q) { return { x: q.x, y: q.y }; });
      for (var m = 1; m < n - 1; m++) {
        out[m].x = prev[m - 1].x * 0.25 + prev[m].x * 0.5 + prev[m + 1].x * 0.25;
        out[m].y = prev[m - 1].y * 0.25 + prev[m].y * 0.5 + prev[m + 1].y * 0.25;
      }
    }
    for (var c = 0; c < out.length; c++) {
      out[c].x = round2(Math.max(padX, Math.min(WORLD.w - padX, out[c].x)));
      out[c].y = round2(Math.max(padY, Math.min(WORLD.h - padY, out[c].y)));
    }
    return out;
  }

  /* ═════════════════════════════════════════════════════════
   *  세이브(경제·편성) v3
   *   · types[i]  : i번째 병사의 병과 id
   *   · assign[i] : i번째 병사의 소속 그룹
   *   · soldierBought : '병사 랜덤 추가' 구매 횟수 (비용 12×1.3^n)
   *   · sharedCap : 모든 그룹 공통 최대 정원 (groupCaps 배열은 v3에서 없어짐)
   *   · groups    : 그룹 수 (1~4). groupUps = groups - 1 (그룹 추가 비용 지수)
   *   · bought    : 병과별 누적 고용 수 (표시·v2 호환용)
   * ═════════════════════════════════════════════════════════ */
  function newSave() {
    return {
      v: 3,
      gold: START_GOLD,
      bought: { infantry: 0, archer: 0, cavalry: 0 },
      soldierBought: 0,              // 병사 랜덤 추가 구매 횟수
      types: START_TYPES.slice(),
      stars: START_TYPES.map(function () { return 1; }), // v11: 병사별 별(1~3성) — types와 같은 인덱스
      capUps: 0,                     // 공통 정원 +1 업그레이드 누적 횟수
      groupUps: 0,                   // 그룹 +1 업그레이드 누적 횟수 (= groups - 1)
      groups: 1,                     // 그룹 수
      sharedCap: BASE_GROUP_CAP,     // 모든 그룹 공통 최대 정원
      assign: [0, 0, 0],             // 병사별 소속 그룹
      reserve: [],                   // v11: 보관함(예비 병력) — 출전 그룹 밖, 전투에 나가지 않는다
      unlocked: 1,                   // 열린 최대 스테이지
      cleared: [false, false, false, false, false, false, false, false, false, false],
      stage: 1,                      // 현재 보고 있는 스테이지
      plans: {},                     // { stageId: [{order, waypoints}] } — v3에는 hold 없음
      v6Plans: true,                  // v6: 경로는 처음에 아무것도 없게(예전 세이브의 자동 경로 1회 비우기 표시)
      v7Vertical: true,               // v7: 세로 전장 — v6 이전 가로 좌표 경로 1회 비우기 표시(방침은 유지)
      v8Grid: true,                   // v8: 3열 가로 그룹 격자 — 이전 배치 기준 경로 1회 비우기 표시(방침은 유지)
      v11Reserve: true,               // v11: 보관함(reserve) — 이전 세이브에는 없으므로 빈 배열로 시작
      v11Star: true                   // v11: 병사 별(1~3성) — 이전 세이브는 모두 1성으로 시작
    };
  }

  function isTypeId(t) { return !!UNIT_TYPES[t]; }
  function clampStar(v) {
    v = Math.round(Number(v));
    if (!isFinite(v) || v < 1) v = 1;
    if (v > MAX_STAR) v = MAX_STAR;
    return v;
  }
  function starMult(star) { return STAR_MULT[clampStar(star)]; }
  function starOf(save, i) {
    var st = save && Array.isArray(save.stars) ? save.stars[i] : 1;
    return clampStar(st);
  }
  /* 보관함 항목은 { type, star } — 예전 문자열 항목도 안전하게 읽는다 */
  function reserveEntryOf(e) {
    if (e && typeof e === 'object') return { type: isTypeId(e.type) ? e.type : 'infantry', star: clampStar(e.star) };
    return { type: isTypeId(e) ? e : 'infantry', star: 1 };
  }
  function reserve_entries(save) {
    var raw = save && Array.isArray(save.reserve) ? save.reserve : [];
    var out = [];
    for (var i = 0; i < raw.length; i++) out.push(reserveEntryOf(raw[i]));
    return out;
  }

  function sanitizePoints(list) {
    var out = [];
    if (!Array.isArray(list)) return out;
    for (var i = 0; i < list.length && out.length < PATH_MAX_POINTS + 8; i++) {
      var p = list[i];
      if (!p || typeof p !== 'object') continue;
      var x = Number(p.x), y = Number(p.y);
      if (!isFinite(x) || !isFinite(y)) continue;
      out.push({
        x: round2(Math.max(0.2, Math.min(WORLD.w - 0.2, x))),
        y: round2(Math.max(0.2, Math.min(WORLD.h - 0.2, y)))
      });
    }
    return out;
  }
  /* v3 계획: { order:'attack'|'move', waypoints } — hold 필드는 버린다 */
  function sanitizePlan(p) {
    var order = (p && (p.order === 'move' || p.order === 'hold')) ? 'move' : 'attack';
    var wps = sanitizePoints(p && p.waypoints);
    if (wps.length > PATH_MAX_POINTS + 4) wps = resamplePath(wps);
    return { order: order, waypoints: wps };
  }

  /* v1/v2(또는 손상된) 세이브 → v3 세이브로 안전하게 변환
   *  · v1/v2의 groupCaps 배열 → sharedCap = Math.max(3, ...groupCaps) (모든 그룹 공통)
   *  · hold 필드는 무시 — 저장 계획은 {order, waypoints}만 남긴다 */
  function migrateSave(raw, opts) {
    var base = newSave();
    if (!raw || typeof raw !== 'object') return base;
    if (raw.v !== 1 && raw.v !== 2 && raw.v !== 3) return base;
    var out = newSave();
    var num = function (v, d) { v = Number(v); return isFinite(v) ? v : d; };
    var int = function (v, d) { return Math.round(num(v, d)); };

    out.gold = Math.max(0, Math.round(num(raw.gold, base.gold)));

    /* 병과·구매 수 (v11: stars[]도 types[]와 같은 인덱스로 함께 이관) */
    var srcStars = Array.isArray(raw.stars) ? raw.stars : null;
    if (raw.v === 1) {
      var purchasedV1 = Math.max(0, int(raw.purchased, 0));
      out.types = [];
      out.stars = [];
      for (var i = 0; i < START_UNITS + purchasedV1; i++) { out.types.push('infantry'); out.stars.push(srcStars ? clampStar(srcStars[i]) : 1); }
      out.bought = { infantry: purchasedV1, archer: 0, cavalry: 0 };
    } else {
      var types = [];
      var stars = [];
      if (Array.isArray(raw.types)) {
        for (var t = 0; t < raw.types.length; t++) {
          types.push(isTypeId(raw.types[t]) ? raw.types[t] : 'infantry');
          stars.push(srcStars ? clampStar(srcStars[t]) : 1);
        }
      }
      if (!types.length) {
        types = START_TYPES.slice();
        stars = START_TYPES.map(function (_, si0) { return srcStars ? clampStar(srcStars[si0]) : 1; });
      }
      out.types = types;
      out.stars = stars;
      out.bought = { infantry: 0, archer: 0, cavalry: 0 };
      var b = raw.bought && typeof raw.bought === 'object' ? raw.bought : {};
      for (var key in UNIT_TYPES) {
        if (Object.prototype.hasOwnProperty.call(UNIT_TYPES, key)) out.bought[key] = Math.max(0, int(b[key], 0));
      }
      // 구매 수가 병과별 보유 수(시작 지급분 제외)보다 작으면 끌어올린다
      var owned = {};
      for (var ok0 in UNIT_TYPES) if (Object.prototype.hasOwnProperty.call(UNIT_TYPES, ok0)) owned[ok0] = 0;
      for (var oi = 0; oi < out.types.length; oi++) owned[out.types[oi]] = (owned[out.types[oi]] || 0) + 1;
      for (var key2 in owned) {
        var giftCount = 0;
        for (var si = 0; si < START_TYPES.length; si++) if (START_TYPES[si] === key2) giftCount++;
        var minimum = Math.max(0, owned[key2] - giftCount);
        if (out.bought[key2] < minimum) out.bought[key2] = minimum;
      }
    }

    /* 그룹 수·공통 정원 (v1/v2: groupCaps 배열 → sharedCap = max(3, ...groupCaps)) */
    var rawCaps = Array.isArray(raw.groupCaps) ? raw.groupCaps : null;
    var groups;
    if (rawCaps && rawCaps.length) {
      groups = rawCaps.length;
    } else if (raw.v === 3) {
      groups = int(raw.groups, int(raw.groupUps, 0) + 1);
    } else {
      groups = 1 + Math.max(0, int(raw.groupUps, 0));
    }
    var rawGroupsDeclared = groups;
    groups = Math.max(1, Math.min(MAX_GROUPS, groups));
    var cap;
    if (rawCaps && rawCaps.length) {
      cap = 0;
      for (var ci = 0; ci < rawCaps.length; ci++) {
        var cv = Math.max(1, Math.min(MAX_GROUP_CAP, int(rawCaps[ci], BASE_GROUP_CAP)));
        if (cv > cap) cap = cv;
      }
      cap = Math.max(BASE_GROUP_CAP, cap);
    } else {
      cap = Math.max(BASE_GROUP_CAP, Math.min(MAX_GROUP_CAP, int(raw.sharedCap, BASE_GROUP_CAP)));
    }
    out.groups = groups;
    out.sharedCap = cap;
    out.capUps = Math.max(0, int(raw.capUps, 0), cap - BASE_GROUP_CAP);
    out.groupUps = groups - 1;

    /* 병사 랜덤 추가 구매 횟수 */
    var boughtSum = 0;
    for (var bk in out.bought) if (Object.prototype.hasOwnProperty.call(out.bought, bk)) boughtSum += out.bought[bk] || 0;
    var ownedMin = Math.max(0, out.types.length - START_UNITS);
    if (raw.v === 3) out.soldierBought = Math.max(0, int(raw.soldierBought, Math.max(boughtSum, ownedMin)));
    else out.soldierBought = Math.max(0, int(raw.soldierBought, Math.max(boughtSum, ownedMin)));

    /* v11: 보관함(예비 병력) — 있던 세이브의 reserve 항목(문자열 또는 {type,star})을 먼저 읽는다.
     *  세이브 마이그레이션에서는 인원을 잃지 않는다(상한으로 잘라내지 않음). */
    var reserve = [];
    if (Array.isArray(raw.reserve)) {
      for (var rvi = 0; rvi < raw.reserve.length; rvi++) {
        var reRaw = raw.reserve[rvi];
        if (typeof reRaw === 'string') { if (isTypeId(reRaw)) reserve.push({ type: reRaw, star: 1 }); }
        else if (reRaw && typeof reRaw === 'object' && isTypeId(reRaw.type)) reserve.push({ type: reRaw.type, star: clampStar(reRaw.star) });
      }
    }

    /* 병사별 소속 그룹 — v11: 정원 상한 9명·그룹 상한 6개를 넘는 인원은 지우지 않고 보관함으로 옮긴다.
     *  · 옛 그룹 번호가 7번째 이상(>= MAX_GROUPS)이면 그 그룹 병사는 전부 보관함으로
     *  · 목표 그룹이 정원(9)을 넘겼으면 자리가 남은 다른 그룹으로, 어디에도 자리가 없으면 보관함으로 */
    var assign = [];
    var keptTypes = [];
    var keptStars = [];
    var count = out.types.length;
    var used = [];
    for (var g = 0; g < groups; g++) used.push(0);
    for (var a = 0; a < count; a++) {
      var aType = out.types[a];
      var aStar = clampStar(out.stars[a]);
      var want = Array.isArray(raw.assign) ? int(raw.assign[a], 0) : 0;
      var toBench = false;
      if (want < 0) want = 0;
      if (want >= groups) {
        // 세이브가 실제로 7그룹 이상을 주장했고(want < 원래 그룹 수) 그 번호가 상한 밖이면 → 보관함.
        // 그 밖의 깨진 그룹 번호(예: 그룹 1개 세이브의 assign 9)는 그룹 1로 정리한다.
        if (want >= MAX_GROUPS && want < rawGroupsDeclared) toBench = true;
        else want = 0;
      }
      if (!toBench && used[want] >= out.sharedCap) {
        var found = -1;
        for (var g2 = 0; g2 < groups; g2++) if (used[g2] < out.sharedCap) { found = g2; break; }
        if (found >= 0) want = found;
        else toBench = true;
      }
      if (toBench) {
        reserve.push({ type: aType, star: aStar });
        continue;
      }
      used[want]++;
      assign.push(want);
      keptTypes.push(aType);
      keptStars.push(aStar);
    }
    out.types = keptTypes;
    out.stars = keptStars;
    out.assign = assign;
    out.reserve = reserve;
    out.v11Reserve = true;
    out.v11Star = true;

    /* 스테이지 진행 */
    var cleared = [];
    for (var s = 0; s < MAX_STAGES; s++) cleared.push(!!(raw.cleared && raw.cleared[s]));
    out.cleared = cleared;
    var unlocked = Math.max(1, Math.min(MAX_STAGES, int(raw.unlocked, 1)));
    for (var s2 = 0; s2 < MAX_STAGES - 1; s2++) if (cleared[s2] && unlocked < s2 + 2) unlocked = s2 + 2;
    out.unlocked = unlocked;
    out.stage = Math.max(1, Math.min(unlocked, int(raw.stage, 1)));

    /* 작전 계획: hold는 버리고 {order, waypoints}만 남긴다
     * v6: 경로는 처음에 아무것도 없게 — v6 이전 세이브(v6Plans 표시 없음)의 경로는 1회 비운다(방침 order는 유지)
     * v7: 세로 전장 — 가로 좌표(v7Vertical 표시 없음) 경로는 화면 밖을 가리키므로 1회 비운다(방침·병사·자금·열림 유지) */
    out.plans = {};
    var keepPaths = raw.v6Plans === true && raw.v7Vertical === true && raw.v8Grid === true;
    var rawPlans = raw.plans;
    if (rawPlans && typeof rawPlans === 'object' && !Array.isArray(rawPlans)) {
      for (var pk in rawPlans) {
        if (!Object.prototype.hasOwnProperty.call(rawPlans, pk)) continue;
        if (!/^([1-9]|10)$/.test(pk)) continue;
        var arr = rawPlans[pk];
        if (!Array.isArray(arr)) continue;
        var clean = [];
        for (var pi = 0; pi < arr.length && pi < MAX_GROUPS; pi++) {
          var sp = sanitizePlan(arr[pi]);
          if (!keepPaths) sp.waypoints = [];
          /* v7 세로: 이전 가로 경로 좌표가 그대로 남아도 세로 월드 안(12×22)으로 들어온다.
           * 그래도 경로는 비웠으니 화면 밖을 가리키는 일이 없다. */
          clean.push(sp);
        }
        out.plans[pk] = clean;
      }
    }
    out.v6Plans = true;
    out.v7Vertical = true;
    out.v8Grid = true;
    /* v6 시험 빌드: 기존 세이브의 적은 자금을 시험용 자금으로 채운다(loadSave에서 opts.testGold:true로 켠다) */
    if (opts && opts.testGold) applyTestGold(out);
    return out;
  }

  function unitCount(save) { return save.types.length; }
  function groupCount(save) { return save.groups; }
  function sharedCapOf(save) { return save.sharedCap; }
  function totalCapacity(save) { return save.groups * save.sharedCap; }
  function groupCounts(save) {
    var out = [];
    for (var i = 0; i < save.groups; i++) out.push(0);
    for (var j = 0; j < save.assign.length; j++) {
      var g = save.assign[j];
      if (g >= 0 && g < out.length) out[g]++;
    }
    return out;
  }
  /* 그룹별 병과 구성: [{infantry: n, archer: n}, ...] */
  function groupTypeCounts(save) {
    var out = [];
    for (var i = 0; i < save.groups; i++) {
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
  /* 그룹별 병과 목록(전투 생성용): [['infantry','archer'], ...]
   *  병과별로 정렬한다 — 앞줄(보병·방패병·철퇴병) → 가운데(기병·창병) → 궁수.
   *  랜덤 고용 순서에 따라 스폰·차선 순서가 달라져 같은 편성도 결과가 흔들리는 일을 막는다. */
  var UNIT_RANK = { infantry: 0, shield: 0, mace: 0, cavalry: 1, spear: 1, archer: 2 };
  function groupUnitEntries(save) {
    var out = [];
    for (var i = 0; i < save.groups; i++) out.push([]);
    for (var j = 0; j < save.types.length; j++) {
      var g = save.assign[j];
      if (g >= 0 && g < out.length) out[g].push({ type: isTypeId(save.types[j]) ? save.types[j] : 'infantry', star: clampStar(starOf(save, j)), idx: j });
    }
    for (var gi = 0; gi < out.length; gi++) {
      out[gi].sort(function (a, b) {
        var ra = UNIT_RANK[a.type] == null ? 0 : UNIT_RANK[a.type];
        var rb = UNIT_RANK[b.type] == null ? 0 : UNIT_RANK[b.type];
        return ra - rb || a.idx - b.idx;
      });
    }
    return out;
  }
  function groupUnitTypes(save) {
    return groupUnitEntries(save).map(function (list) {
      return list.map(function (e) { return e.type; });
    });
  }

  function boughtOf(save, typeId) {
    return (save.bought && save.bought[typeId]) || 0;
  }

  /* ── 병사 랜덤 추가 (v11) — 6종 균등(보병·궁수·기병·방패병·철퇴병·창병), 비용 12 + 2n ── */
  var RECRUIT_POOL = ['infantry', 'archer', 'cavalry', 'shield', 'mace', 'spear'];
  function recruitCost(save) { return randomUnitCost(save.soldierBought || 0); }
  function canRecruit(save) {
    return save.gold >= recruitCost(save) && unitCount(save) < totalCapacity(save);
  }

  /* ── v12: 수동 합성 — 같은 (병과, 별) 3개를 플레이어가 직접 골라 합친다 ─────────────
   *  · 고용(recruitUnit)·그룹 이동(moveUnit/moveUnitIndex)·보관함 이동(toReserve/fromReserve)은
   *    어떤 경우에도 자동으로 합치지 않는다 — 3★가 될 때까지 병사를 그대로 들고 있을 수 있다.
   *  · getMergeCandidates(save): 출전 그룹 + 보관함을 통틀어 3개 이상 있는 (병과, 별<3★) 후보 목록.
   *  · manualMerge(save, type, star): 딱 3개를 1개(별+1)로 합친다. 연쇄하지 않는다(다시 눌러야 다음 합성).
   *    합쳐진 병사는 합친 3명 중 활성 그룹이 있으면 가장 낮은 번호의 그룹에, 셋 다 보관함이면 보관함에 둔다.
   *  · mergeUnits(save, focus)는 v11의 일괄 합성 헬퍼로 남겨 두되 게임 흐름에서는 부르지 않는다. */
  function countUnitStar(save, typeId, star) {
    var c = 0, i;
    for (i = 0; i < save.types.length; i++) {
      var ty = isTypeId(save.types[i]) ? save.types[i] : 'infantry';
      if (ty === typeId && clampStar(starOf(save, i)) === star) c++;
    }
    var raw = Array.isArray(save.reserve) ? save.reserve : [];
    for (i = 0; i < raw.length; i++) {
      var e = reserveEntryOf(raw[i]);
      if (e.type === typeId && e.star === star) c++;
    }
    return c;
  }
  /* v11의 일괄 합성 헬퍼(연쇄 포함) — v12 게임 흐름(고용·이동·보관함)에서는 부르지 않는다.
   *  focus(선택): { type } — 그 병과의 별 단계만 합친다. 생략하면 모든 병과의 3개를 합친다. */
  function mergeUnits(save, focus) {
    var merges = [];
    if (!save || !Array.isArray(save.types)) return merges;
    if (!Array.isArray(save.stars)) save.stars = save.types.map(function () { return 1; });
    while (save.stars.length < save.types.length) save.stars.push(1);
    if (save.stars.length > save.types.length) save.stars.length = save.types.length;
    if (!Array.isArray(save.reserve)) save.reserve = [];
    for (var rn = 0; rn < save.reserve.length; rn++) save.reserve[rn] = reserveEntryOf(save.reserve[rn]);
    var focusType = focus && focus.type && isTypeId(focus.type) ? focus.type : null;
    var guard = 0;
    while (guard++ < 200) {
      var targetType = null, targetStar = 0;
      for (var ti = 0; ti < UNIT_TYPE_LIST.length && !targetType; ti++) {
        var tid = UNIT_TYPE_LIST[ti].id;
        if (focusType && tid !== focusType) continue;
        for (var st = 1; st < MAX_STAR; st++) {
          if (countUnitStar(save, tid, st) >= 3) { targetType = tid; targetStar = st; break; }
        }
      }
      if (!targetType) break;
      var active = [];
      for (var i = 0; i < save.types.length; i++) {
        var ty = isTypeId(save.types[i]) ? save.types[i] : 'infantry';
        if (ty === targetType && clampStar(save.stars[i]) === targetStar) active.push({ idx: i, group: save.assign[i] });
      }
      active.sort(function (a, b) { return (a.group - b.group) || (a.idx - b.idx); });
      var reserveIdx = [];
      for (var j = 0; j < save.reserve.length; j++) {
        var re = save.reserve[j];
        if (re.type === targetType && re.star === targetStar) reserveIdx.push(j);
      }
      var chosenActive = active.slice(0, 3);
      var needReserve = 3 - chosenActive.length;
      var chosenReserve = reserveIdx.slice(0, needReserve);
      if (chosenActive.length + chosenReserve.length < 3) break;
      var targetGroup = null;
      for (var ca = 0; ca < chosenActive.length; ca++) {
        var gg = chosenActive[ca].group;
        if (targetGroup === null || gg < targetGroup) targetGroup = gg;
      }
      var rmActive = chosenActive.map(function (x) { return x.idx; }).sort(function (a, b) { return b - a; });
      for (var ra = 0; ra < rmActive.length; ra++) {
        save.types.splice(rmActive[ra], 1);
        save.assign.splice(rmActive[ra], 1);
        save.stars.splice(rmActive[ra], 1);
      }
      var rmReserve = chosenReserve.slice().sort(function (a, b) { return b - a; });
      for (var rr = 0; rr < rmReserve.length; rr++) save.reserve.splice(rmReserve[rr], 1);
      var newStar = targetStar + 1;
      if (targetGroup === null) {
        save.reserve.push({ type: targetType, star: newStar });
      } else {
        save.types.push(targetType);
        save.assign.push(targetGroup);
        save.stars.push(newStar);
      }
      merges.push({ type: targetType, star: newStar, fromStar: targetStar, group: targetGroup, reserve: targetGroup === null });
    }
    return merges;
  }

  /* v12: 합성 후보 목록 — [{ type, star, nextStar, count, activeCount, reserveCount }]
   *  출전 그룹(types/stars)과 보관함(reserve)을 합산한다. 3★는 최대라 후보에 넣지 않는다. */
  function getMergeCandidates(save) {
    var out = [];
    if (!save || !Array.isArray(save.types)) return out;
    for (var ti = 0; ti < UNIT_TYPE_LIST.length; ti++) {
      var tid = UNIT_TYPE_LIST[ti].id;
      for (var st = 1; st < MAX_STAR; st++) {
        var active = 0, i;
        for (i = 0; i < save.types.length; i++) {
          var ty = isTypeId(save.types[i]) ? save.types[i] : 'infantry';
          if (ty === tid && clampStar(starOf(save, i)) === st) active++;
        }
        var raw = Array.isArray(save.reserve) ? save.reserve : [];
        var reserve = 0;
        for (i = 0; i < raw.length; i++) {
          var e = reserveEntryOf(raw[i]);
          if (e.type === tid && e.star === st) reserve++;
        }
        var c = active + reserve;
        if (c >= 3) out.push({ type: tid, star: st, nextStar: st + 1, count: c, activeCount: active, reserveCount: reserve });
      }
    }
    return out;
  }

  /* v12: 수동 합성 — (type, star) 3개를 정확히 1개(별 +1)로. 연쇄 없음.
   *  성공: { ok:true, type, fromStar, star, countBefore, countAfter, mergedActive, mergedReserve, group, reserve }
   *  실패: { ok:false, reason:'invalid'|'max'|'count' } */
  function manualMerge(save, type, star) {
    if (!save || !Array.isArray(save.types) || !isTypeId(type)) return { ok: false, reason: 'invalid' };
    star = Math.round(Number(star));
    if (!isFinite(star) || star < 1) star = 1;
    if (star >= MAX_STAR) return { ok: false, reason: 'max' };
    if (!Array.isArray(save.stars)) save.stars = save.types.map(function () { return 1; });
    while (save.stars.length < save.types.length) save.stars.push(1);
    if (save.stars.length > save.types.length) save.stars.length = save.types.length;
    if (!Array.isArray(save.reserve)) save.reserve = [];
    for (var rn = 0; rn < save.reserve.length; rn++) save.reserve[rn] = reserveEntryOf(save.reserve[rn]);
    if (!Array.isArray(save.assign)) save.assign = save.types.map(function () { return 0; });
    while (save.assign.length < save.types.length) save.assign.push(0);

    var active = [];
    for (var i = 0; i < save.types.length; i++) {
      var ty = isTypeId(save.types[i]) ? save.types[i] : 'infantry';
      if (ty === type && clampStar(save.stars[i]) === star) active.push({ idx: i, group: save.assign[i] });
    }
    active.sort(function (a, b) { return (a.group - b.group) || (a.idx - b.idx); });
    var reserveIdx = [];
    for (var j = 0; j < save.reserve.length; j++) {
      var re = save.reserve[j];
      if (re.type === type && re.star === star) reserveIdx.push(j);
    }
    var count = active.length + reserveIdx.length;
    if (count < 3) return { ok: false, reason: 'count', count: count };

    var chosenActive = active.slice(0, 3);
    var chosenReserve = reserveIdx.slice(0, 3 - chosenActive.length);
    /* 가장 낮은 활성 그룹: active는 (group, idx) 순으로 정렬돼 있어 첫 항목이 기준이다. */
    var targetGroup = chosenActive.length ? chosenActive[0].group : null;
    var insertPos = null;
    if (chosenActive.length) {
      var anchor = chosenActive[0];
      var removedBefore = 0;
      for (var ca = 0; ca < chosenActive.length; ca++) if (chosenActive[ca].idx < anchor.idx) removedBefore++;
      insertPos = anchor.idx - removedBefore;
    }
    var rmActive = chosenActive.map(function (x) { return x.idx; }).sort(function (a, b) { return b - a; });
    for (var ra = 0; ra < rmActive.length; ra++) {
      save.types.splice(rmActive[ra], 1);
      save.assign.splice(rmActive[ra], 1);
      save.stars.splice(rmActive[ra], 1);
    }
    var rmReserve = chosenReserve.slice().sort(function (a, b) { return b - a; });
    for (var rr = 0; rr < rmReserve.length; rr++) save.reserve.splice(rmReserve[rr], 1);
    var newStar = star + 1;
    if (targetGroup === null) {
      save.reserve.push({ type: type, star: newStar });
    } else {
      if (insertPos == null || insertPos < 0 || insertPos > save.types.length) insertPos = save.types.length;
      save.types.splice(insertPos, 0, type);
      save.assign.splice(insertPos, 0, targetGroup);
      save.stars.splice(insertPos, 0, newStar);
    }
    return {
      ok: true, type: type, fromStar: star, star: newStar, countBefore: count, countAfter: count - 3,
      mergedActive: chosenActive.length, mergedReserve: chosenReserve.length,
      group: targetGroup, reserve: targetGroup === null
    };
  }

  /* v12: 스탯 카드 표시용 — 별 배율(2★ ×2 · 3★ ×4)이 반영된 체력·공격력, 이속·공속·사거리는 기본값 */
  function unitStats(typeId, star) {
    var t = UNIT_TYPES[isTypeId(typeId) ? typeId : 'infantry'];
    var st = clampStar(star);
    var mult = starMult(st);
    var dis = null;
    for (var k in COUNTER_RING) {
      if (Object.prototype.hasOwnProperty.call(COUNTER_RING, k) && COUNTER_RING[k] === t.id) { dis = k; break; }
    }
    return {
      type: t.id, name: t.name, role: t.role, star: st, starMult: mult,
      hp: Math.round(t.hp * mult * 100) / 100,
      atk: Math.round(t.atk * mult * 100) / 100,
      moveSpeed: t.moveSpeed, attackSpeed: t.attackSpeed, range: t.range,
      aggro: t.aggro, radius: t.radius, ranged: !!t.ranged,
      adv: COUNTER_RING[t.id] || null, dis: dis
    };
  }

  /* v12: 업그레이드 버튼 문구용 상태 — '정원 4/9' · '그룹 2/6' */
  function capState(save) {
    var cap = save && isFinite(Number(save.sharedCap)) ? Number(save.sharedCap) : BASE_GROUP_CAP;
    return { cap: cap, max: MAX_GROUP_CAP, text: '정원 ' + cap + '/' + MAX_GROUP_CAP, atMax: cap >= MAX_GROUP_CAP };
  }
  function groupState(save) {
    var g = save && isFinite(Number(save.groups)) ? Number(save.groups) : 1;
    return { groups: g, max: MAX_GROUPS, text: '그룹 ' + g + '/' + MAX_GROUPS, atMax: g >= MAX_GROUPS };
  }

  function recruitUnit(save, groupIndex, rand) {
    var cost = recruitCost(save);
    if (save.gold < cost) return { ok: false, reason: 'gold' };
    if (unitCount(save) >= totalCapacity(save)) return { ok: false, reason: 'cap' };
    var roll = typeof rand === 'function' ? Number(rand()) : Math.random();
    if (!isFinite(roll) || roll < 0) roll = 0;
    if (roll >= 1) roll = 0.999999;
    var typeId = RECRUIT_POOL[Math.min(RECRUIT_POOL.length - 1, Math.floor(roll * RECRUIT_POOL.length))];
    save.gold -= cost;
    save.soldierBought = (save.soldierBought || 0) + 1;
    if (!save.bought) save.bought = { infantry: 0, archer: 0, cavalry: 0, shield: 0, mace: 0, spear: 0 };
    save.bought[typeId] = boughtOf(save, typeId) + 1;
    if (!Array.isArray(save.stars)) save.stars = save.types.map(function () { return 1; });
    // 지정 그룹에 자리가 있으면 그곳에, 아니면 빈자리가 있는 첫 그룹에 배치
    var counts = groupCounts(save);
    var gi = -1;
    if (groupIndex != null && groupIndex >= 0 && groupIndex < save.groups && counts[groupIndex] < save.sharedCap) gi = groupIndex;
    if (gi < 0) {
      for (var i = 0; i < save.groups; i++) {
        if (counts[i] < save.sharedCap) { gi = i; break; }
      }
    }
    if (gi < 0) gi = 0;
    save.types.push(typeId);
    save.assign.push(gi);
    save.stars.push(1);
    /* v12: 자동 합성 없음 — 같은 병과 3개가 되어도 플레이어가 [합성]으로 직접 합칠 때까지 그대로 둔다. */
    return { ok: true, cost: cost, group: gi, type: typeId, index: save.types.length - 1 };
  }

  /* 공통 정원 +1 — 모든 그룹에 동시에 적용 (최대 9명) */
  function capUpgradeCost(save) { return capCost(save.capUps); }
  function buyCap(save) {
    var cost = capUpgradeCost(save);
    if (save.gold < cost) return { ok: false, reason: 'gold' };
    if (save.sharedCap >= MAX_GROUP_CAP) return { ok: false, reason: 'max' };
    save.gold -= cost;
    save.capUps += 1;
    save.sharedCap += 1;
    return { ok: true, cost: cost, sharedCap: save.sharedCap };
  }
  function groupUpgradeCost(save) { return groupCost(save.groupUps); }
  function buyGroup(save) {
    var cost = groupUpgradeCost(save);
    if (save.gold < cost) return { ok: false, reason: 'gold' };
    if (save.groups >= MAX_GROUPS) return { ok: false, reason: 'max' };
    save.gold -= cost;
    save.groups += 1;
    save.groupUps = save.groups - 1;
    return { ok: true, cost: cost, groups: save.groups, sharedCap: save.sharedCap };
  }
  /* 그룹 간 병사 이동 (typeId를 주면 그 병과만 옮긴다) */
  function moveUnit(save, fromGroup, toGroup, typeId) {
    if (fromGroup === toGroup) return { ok: false, reason: 'same' };
    if (fromGroup < 0 || fromGroup >= save.groups || toGroup < 0 || toGroup >= save.groups) return { ok: false, reason: 'group' };
    var counts = groupCounts(save);
    if (!counts[fromGroup] || counts[toGroup] >= save.sharedCap) return { ok: false, reason: 'cap' };
    // 뒤에서부터 옮겨야 인덱스가 안정적
    for (var i = save.assign.length - 1; i >= 0; i--) {
      if (save.assign[i] !== fromGroup) continue;
      if (typeId && save.types[i] !== typeId) continue;
      save.assign[i] = toGroup;
      /* v12: 자동 합성 없음 */
      return { ok: true, index: i, type: save.types[i] || typeId };
    }
    return { ok: false, reason: 'none' };
  }
  /* 인덱스로 특정 병사 하나를 다른 그룹으로 (드래그 앤 드롭) */
  function moveUnitIndex(save, unitIndex, toGroup) {
    if (unitIndex < 0 || unitIndex >= save.assign.length) return { ok: false, reason: 'unit' };
    var fromGroup = save.assign[unitIndex];
    if (toGroup < 0 || toGroup >= save.groups) return { ok: false, reason: 'group' };
    if (toGroup === fromGroup) return { ok: false, reason: 'same' };
    var counts = groupCounts(save);
    if (counts[toGroup] >= save.sharedCap) return { ok: false, reason: 'cap' };
    var movedType = save.types[unitIndex];
    save.assign[unitIndex] = toGroup;
    /* v12: 자동 합성 없음 */
    return { ok: true, index: unitIndex, from: fromGroup, to: toGroup, type: movedType };
  }

  /* ── v11: 보관함(예비 병력) ─────────────────────────────────────────
   *  save.reserve는 {type, star} 배열 — types/assign/stars(출전 그룹)와 분리되어 있어 전투 편성에
   *  잡히지 않는다. 그룹에서 빼면 types/assign/stars에서 splice해 저장하고 reserve 끝에 넣는다.
   *  반대로 꺼내면 그룹 정원(sharedCap)이 남았을 때만 types/assign/stars 끝에 넣는다.
   *  두 동작 모두 끝에서 mergeUnits를 돌려(3개 합성) 결과 merges를 돌려준다. */
  function reserveCount(save) {
    return (save && Array.isArray(save.reserve)) ? save.reserve.length : 0;
  }
  function toReserve(save, unitIndex) {
    if (!save || !Array.isArray(save.types) || !Array.isArray(save.assign)) return { ok: false, reason: 'unit' };
    if (unitIndex < 0 || unitIndex >= save.types.length || unitIndex >= save.assign.length) return { ok: false, reason: 'unit' };
    if (!Array.isArray(save.reserve)) save.reserve = [];
    if (save.reserve.length >= MAX_RESERVE) return { ok: false, reason: 'reserveFull' };
    if (!Array.isArray(save.stars)) save.stars = save.types.map(function () { return 1; });
    var typeId = isTypeId(save.types[unitIndex]) ? save.types[unitIndex] : 'infantry';
    var star = clampStar(save.stars[unitIndex]);
    var fromGroup = save.assign[unitIndex];
    save.types.splice(unitIndex, 1);
    save.assign.splice(unitIndex, 1);
    save.stars.splice(unitIndex, 1);
    save.reserve.push({ type: typeId, star: star });
    /* v12: 자동 합성 없음 */
    return { ok: true, type: typeId, star: star, index: unitIndex, from: fromGroup, reserveIndex: save.reserve.length - 1 };
  }
  function fromReserve(save, reserveIndex, toGroup) {
    if (!save || !Array.isArray(save.reserve)) return { ok: false, reason: 'reserve' };
    if (reserveIndex < 0 || reserveIndex >= save.reserve.length) return { ok: false, reason: 'reserve' };
    if (toGroup < 0 || toGroup >= save.groups) return { ok: false, reason: 'group' };
    var counts = groupCounts(save);
    if (counts[toGroup] >= save.sharedCap) return { ok: false, reason: 'cap' };
    if (!Array.isArray(save.stars)) save.stars = save.types.map(function () { return 1; });
    var ent = reserveEntryOf(save.reserve[reserveIndex]);
    save.reserve.splice(reserveIndex, 1);
    save.types.push(ent.type);
    save.assign.push(toGroup);
    save.stars.push(ent.star);
    /* v12: 자동 합성 없음 */
    return { ok: true, type: ent.type, star: ent.star, index: save.types.length - 1, fromReserve: reserveIndex, to: toGroup, group: toGroup };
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

  /* v6: 경로가 비어 있는 초기 작전 계획 — 그룹마다 { order:'attack', waypoints: [] }
   *  화면(script.js)은 저장된 계획이 없는 스테이지·새 그룹에 이것을 쓴다.
   *  (plansForStage의 스테이지 기본 경로는 밸런스 시뮬레이션용으로만 남긴다) */
  function initialPlans(save) {
    var out = [];
    var n = save && save.groups > 0 ? save.groups : 1;
    for (var i = 0; i < n; i++) out.push({ order: 'attack', waypoints: [] });
    return out;
  }

  /* 세이브 → 스테이지 작전 계획 (v3: order는 attack/move 2종, hold 없음) */
  function plansForStage(save, stageId) {
    var st = stageById(stageId);
    var saved = save.plans && save.plans[String(st.id)];
    var out = [];
    var gcount = save.groups;
    for (var gi = 0; gi < gcount; gi++) {
      var base = (saved && saved[gi]) ? saved[gi] : null;
      if (base) {
        out.push({
          order: base.order === 'move' ? 'move' : 'attack',
          waypoints: (base.waypoints || []).map(function (w) { return { x: w.x, y: w.y }; })
        });
      } else {
        // 모든 그룹이 스테이지 기본 계획으로 시작한다(그룹이 늘어도 함께 움직이게)
        // 2번째 그룹부터는 기본 목적지를 살짝 뒤로 물려 같은 자리에서 겹치지 않게 한다
        // v7 세로 전장: 적은 위(+x 아님 -y)에 있으므로 '뒤' = +y 방향
        var stagger = gi === 0 ? 0 : 0.8 * gi;
        out.push({
          order: st.defaultPlan.order === 'move' ? 'move' : 'attack',
          waypoints: st.defaultPlan.waypoints.map(function (w) {
            return { x: Math.max(0.6, Math.min(WORLD.w - 0.6, w.x)), y: Math.max(0.6, Math.min(WORLD.h - 0.6, w.y + stagger)) };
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
  /* v11: 편성 항목은 병과 문자열 또는 { type, star } — 둘 다 받아 {type, star} 목록으로 정규화 */
  function normalizeUnitEntry(item, idx) {
    if (item && typeof item === 'object') {
      return { type: isTypeId(item.type) ? item.type : 'infantry', star: clampStar(item.star), idx: idx || 0 };
    }
    return { type: isTypeId(item) ? item : 'infantry', star: 1, idx: idx || 0 };
  }
  function normalizeGroupEntries(c) {
    if (Array.isArray(c)) {
      var out = [];
      for (var k = 0; k < c.length; k++) out.push(normalizeUnitEntry(c[k], k));
      return out;
    }
    var n = Math.max(0, Math.floor(Number(c) || 0));
    var list = [];
    for (var i = 0; i < n; i++) list.push({ type: 'infantry', star: 1, idx: i });
    return list;
  }
  function normalizeGroupTypes(c) {
    return normalizeGroupEntries(c).map(function (e) { return e.type; });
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

    // 층 나누기: 보병(앞) → 기병(가운데) → 궁수(뒤) 순서로 있는 병과만 [0, FORMATION_ROW] 범위에 배치
    var LAYER_OF = { infantry: 0, shield: 0, mace: 0, cavalry: 1, spear: 1, archer: 2 };   // v11: 앞줄(보병·방패·철퇴) · 가운데(기병·창) · 뒤(궁수)
    var layers = [[], [], []];
    var minL = 2, maxL = 0, any = false;
    for (var u = 0; u < n; u++) {
      var td = UNIT_TYPES[units[u].type] || UNIT_TYPES.infantry;
      var li = LAYER_OF[td.id] == null ? 0 : LAYER_OF[td.id];
      layers[li].push(u);
      if (li < minL) minL = li;
      if (li > maxL) maxL = li;
      any = true;
    }
    if (!any) return;
    var span = maxL - minL;
    var slotsRaw = [];
    for (var layer = 0; layer < layers.length; layer++) {
      var L = layers[layer];
      var m = L.length;
      if (!m) continue;
      var back = span > 0 ? ((layer - minL) / span) * FORMATION_ROW : 0;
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
        slotsRaw.push({
          k: order[r].k, layer: layer,
          x: last.x + px * off - fwdX * back,
          y: last.y + py * off - fwdY * back
        });
      }
    }
    if (!slotsRaw.length) return;
    /* v10: 벽에 닿은 칸만 따로 잘라내면 대형이 벽에 뭉쳐(여러 명이 같은 x=벽선에 겹쳐)
     *   서로 밀어내다 끼인다 — 대형 전체를 전장 안으로 통째로 민다. 모양은 그대로 유지된다. */
    var loX = UNIT_MARGIN, hiX = WORLD.w - UNIT_MARGIN, loY = UNIT_MARGIN, hiY = WORLD.h - UNIT_MARGIN;
    var minSX = Infinity, maxSX = -Infinity, minSY = Infinity, maxSY = -Infinity;
    for (var q2 = 0; q2 < slotsRaw.length; q2++) {
      if (slotsRaw[q2].x < minSX) minSX = slotsRaw[q2].x;
      if (slotsRaw[q2].x > maxSX) maxSX = slotsRaw[q2].x;
      if (slotsRaw[q2].y < minSY) minSY = slotsRaw[q2].y;
      if (slotsRaw[q2].y > maxSY) maxSY = slotsRaw[q2].y;
    }
    var shiftX = 0, shiftY = 0;
    if (minSX < loX) shiftX = loX - minSX; else if (maxSX > hiX) shiftX = hiX - maxSX;
    if (minSY < loY) shiftY = loY - minSY; else if (maxSY > hiY) shiftY = hiY - maxSY;
    for (var q3 = 0; q3 < slotsRaw.length; q3++) {
      var s3 = slotsRaw[q3];
      units[s3.k].slotX = Math.max(loX, Math.min(hiX, s3.x + shiftX));
      units[s3.k].slotY = Math.max(loY, Math.min(hiY, s3.y + shiftY));
      units[s3.k].slotLayer = s3.layer;
    }
  }

  /* 그룹의 차선 배정 — 곡선 경로를 따라 유닛들이 서로 밀치지 않고 나란히 행군하도록
   * 경로 시작점 기준 좌우 순서로 laneSlot(-(n-1)/2 .. +(n-1)/2)을 준다
   * 곡선 경로에서는 시작 웨이포인트도 각 유닛의 출발 위치에서 가장 가까운 곳으로 잡아
   * 경로 입장이 늦어지지 않게 한다. */
  function assignLanes(group) {
    var us = group.units, n = us.length;
    for (var i = 0; i < n; i++) us[i].laneSlot = i - (n - 1) / 2;
    if (n < 2 || group.waypoints.length < 2) return;
    var w0 = group.waypoints[0], w1 = group.waypoints[1];
    var dx = w1.x - w0.x, dy = w1.y - w0.y;
    var dl = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = -dy / dl, ny = dx / dl;
    var order = [];
    for (var k = 0; k < n; k++) {
      order.push({ k: k, t: (us[k].homeX - w0.x) * nx + (us[k].homeY - w0.y) * ny });
    }
    order.sort(function (A, B) { return A.t - B.t || A.k - B.k; });
    for (var r = 0; r < n; r++) us[order[r].k].laneSlot = r - (n - 1) / 2;
    // 경로 진입점: 각 유닛의 출발 위치에서 가장 가까운 웨이포인트(마지막 이전까지)
    var wps = group.waypoints;
    var maxStart = wps.length - 2;
    for (var u = 0; u < n; u++) {
      var best = 0, bestD = Infinity;
      for (var wi = 0; wi <= maxStart; wi++) {
        var ddx = wps[wi].x - us[u].homeX, ddy = wps[wi].y - us[u].homeY;
        var dd = ddx * ddx + ddy * ddy;
        if (dd < bestD - 1e-9) { bestD = dd; best = wi; }
      }
      us[u].wpIndex = best;
    }
  }

  function createBattle(opts) {
    opts = opts || {};
    var stage = opts.stage || stageById(opts.stageId || 1);
    var rawCounts = (opts.counts || [3]).slice();
    var plans = opts.plans || [];
    var seed = opts.seed == null ? 1 : opts.seed;
    var holdEnabled = opts.holdEnabled == null ? HOLD_ENABLED : !!opts.holdEnabled;

    var battle = {
      stageId: stage.id,
      stage: stage,
      terrain: stage.terrain,
      time: 0,
      over: false,
      winner: null,
      endReason: null,
      suddenDeath: false,
      holdEnabled: holdEnabled,
      units: [],
      groups: [],
      projectiles: [],
      events: [],
      fire: {},                    // v14: 수풀 연소 상태 { 'c,r': {state:'burning'|'burned', t, spread} }
      fireUsesLeft: FIRE_ATTACK_USES,
      fogEnabled: !!stage.fogOfWar,
      explored: null,
      rng: mulberry32(seed),
      alivePlayer: 0,
      aliveEnemy: 0,
      _nextProjId: 1
    };

    var nextId = 1;
    function addUnit(team, group, typeId, x, y, star) {
      var type = isTypeId(typeId) ? typeId : 'infantry';
      var t = UNIT_TYPES[type];
      /* v11 별: 2★ = 체력·공격 ×2, 3★ = ×4. 이속·공속·사거리는 기본값 유지(전장이 물리적으로 읽히게). */
      var st = clampStar(star);
      var mult = starMult(st);
      var hpMax = Math.round(t.hp * mult * 100) / 100;
      var atkVal = Math.round(t.atk * mult * 100) / 100;
      var u = {
        id: nextId++, team: team, group: group, type: type, star: st,
        x: x, y: y, homeX: x, homeY: y, slotX: x, slotY: y, slotLayer: 0,
        hp: hpMax, maxHp: hpMax,
        atk: atkVal, range: t.range, moveSpeed: t.moveSpeed, attackSpeed: t.attackSpeed,
        aggro: t.aggro, radius: t.radius, ranged: !!t.ranged,
        alive: true, deathT: 0,
        facing: team === 'player' ? -Math.PI / 2 : Math.PI / 2, // v7: 아군은 위(-y)를, 적은 아래(+y)를 본다
        wpIndex: 0,
        targetId: null,
        cooldown: 0,
        swing: -1, swingTx: x, swingTy: y, swingTargetId: 0,
        pending: null,
        flash: 0,
        kick: 0, kickX: 0, kickY: 0,
        moving: false,
        /* v14: 수풀 은신·화공 */
        revealTimer: 0, stealthed: false, _burnAcc: 0,
        /* v13: 절벽 우회 캐시 — 오르막 경유 판단을 매 틱 새로 하지 않게(숨은 필드는 여기서 미리 선언) */
        _navKey: -1, _navBlocked: false, _wpBlockT: 0
      };
      battle.units.push(u);
      return u;
    }
    function addGroup(team, index, name, order, hold, waypoints, units) {
      // v3: 홀드를 끄면 hold 주문·hold 플래그는 무시하고 어택땅으로 안전하게 바꾼다
      if (order === 'hold' && !holdEnabled) order = 'attack';
      if (order !== 'attack' && order !== 'move' && order !== 'hold') order = 'attack';
      var g = {
        key: (team === 'player' ? 'P' : 'E') + index,
        team: team, index: index, name: name,
        order: order, initialOrder: order, hold: holdEnabled && !!hold,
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

    /* 플레이어 부대: 그룹별 병과 목록만큼 스폰
     *  v8: 내장 스테이지(stage.playerGrid)는 3열 가로 격자(col = gi % 3, row = floor(gi / 3))로
     *      준비 화면과 같은 자리에 선다 — 그룹 1·2·3은 앞줄(위) 왼쪽·가운데·오른쪽,
     *      그룹 4는 그룹 1 바로 밑(뒷줄). 커스텀 스테이지는 stage.playerSpawns를 순서대로 쓴다. */
    var spawnSlot = 0;
    var gridLayout = stage.playerGrid ? playerGroupLayout(rawCounts) : null;
    for (var gi = 0; gi < rawCounts.length; gi++) {
      var plan = plans[gi] || { order: 'attack', waypoints: [] };
      var entryList = normalizeGroupEntries(rawCounts[gi]);
      var gl = gridLayout ? (gridLayout[gi] || null) : null;
      var units = [];
      for (var k = 0; k < entryList.length; k++) {
        var sp;
        if (gl && gl.slots[k]) sp = [gl.slots[k].x, gl.slots[k].y];
        else {
          sp = stage.playerSpawns[Math.min(spawnSlot, stage.playerSpawns.length - 1)];
          spawnSlot++;
        }
        var u = addUnit('player', null, entryList[k].type, sp[0], sp[1], entryList[k].star);
        u.groupIndex = gi;
        units.push(u);
      }
      var pOrder = plan.order === 'move' ? 'move' : (plan.order === 'hold' && holdEnabled ? 'hold' : 'attack');
      var g = addGroup('player', gi, '그룹 ' + (gi + 1), pOrder, holdEnabled && plan.hold, plan.waypoints, units);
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
      var enemyEntries = normalizeGroupEntries(list);
      for (var k2 = 0; k2 < enemyEntries.length; k2++) {
        var esp = eg.spawns[Math.min(k2, eg.spawns.length - 1)];
        var eu = addUnit('enemy', null, enemyEntries[k2].type, esp[0], esp[1], enemyEntries[k2].star);
        eu.groupIndex = ei;
        units.push(eu);
      }
      var g2 = addGroup('enemy', ei, eg.name || ('적 ' + (ei + 1)), eg.order || 'attack', eg.hold, eg.waypoints, units);
      for (var a2 = 0; a2 < units.length; a2++) units[a2].group = g2;
    });

    // 모든 유닛이 모인 뒤 적 방향을 바라보는 대형 자리를 잡고, 곡선 경로 차선을 배정한다
    battle.groups.forEach(function (gg) { computeSlots(gg, battle); assignLanes(gg); });

    refreshCounts(battle);
    // 시작 상태 정리: 경로가 없는 그룹
    //  · 어택땅 → 시작부터 자유 공격(가장 가까운 적에게 달려든다)
    //  · 무브 → 행군할 곳이 없으니 제자리 대기(사거리 안의 적만 응전 · 추격 없음)
    battle.groups.forEach(function (g3) {
      if (g3.units.length === 0) return;
      if (g3.order === 'attack' && g3.waypoints.length === 0) setOrder(battle, g3, 'free', 'start');
      else if (g3.order === 'move' && g3.waypoints.length === 0) {
        g3.arrived = true;
        battle.events.push({
          type: 'order', group: g3.key, team: g3.team, order: 'move',
          holdLeft: 0, reason: 'no-path-wait', t: battle.time
        });
      } else if (g3.order === 'hold') { g3.holdLeft = HOLD_SECONDS; }
    });
    _refreshStealth(battle);   // v14: 시작부터 수풀 위 유닛은 은신 상태
    _initFog(battle);          // v14: 전장의 안개 — 아래 쪽(11행~)은 보이고 위는 아군 시야로만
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
    if (order === 'hold' && !battle.holdEnabled) order = 'free';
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
      if (battle.holdEnabled && group.hold) {
        computeSlots(group, battle); // 적을 바라보는 횡대로 재정렬
        setOrder(battle, group, 'hold', 'arrived');
      } else setOrder(battle, group, 'free', 'arrived'); // v3: 무브 도착 즉시 자유 공격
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
      if (!o.alive || o.team === u.team || o.stealthed) continue;   // v14: 수풀에 은신한 적은 보이지 않는다
      var d = dist(u.x, u.y, o.x, o.y);
      if (d < bestD) { bestD = d; best = o; }
    }
    return best;
  }

  /* v10: 목표점과 도착점 모두 전장 안 [UNIT_MARGIN, W-MARGIN]으로 자른다.
   *   벽 밖을 향하는 차선 목표(예: 오른쪽 벽 근처 경로의 바깥 차선)를 그대로 두면
   *   유닛이 매 틱 벽을 향해 걷고 separate() clamp에 붙어 끼인다. */
  function moveToward(u, tx, ty, step, terrain) {
    var maxX = WORLD.w - UNIT_MARGIN, maxY = WORLD.h - UNIT_MARGIN;
    tx = Math.max(UNIT_MARGIN, Math.min(maxX, tx));
    ty = Math.max(UNIT_MARGIN, Math.min(maxY, ty));
    var dx = tx - u.x, dy = ty - u.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1e-9 || step <= 0) return false;
    var s = Math.min(step, d);
    var ux = dx / d, uy = dy / d;
    var nx = Math.max(UNIT_MARGIN, Math.min(maxX, u.x + ux * s));
    var ny = Math.max(UNIT_MARGIN, Math.min(maxY, u.y + uy * s));
    if (terrain && !canStep(terrain, u.x, u.y, nx, ny)) {
      /* v13: 절벽에 막히면 축 방향으로 미끄러진다 — 절벽을 넘지는 못한다 */
      var sx = Math.max(UNIT_MARGIN, Math.min(maxX, u.x + ux * s));
      var sy = Math.max(UNIT_MARGIN, Math.min(maxY, u.y + uy * s));
      if (sx !== u.x && canStep(terrain, u.x, u.y, sx, u.y)) { nx = sx; ny = u.y; }
      else if (sy !== u.y && canStep(terrain, u.x, u.y, u.x, sy)) { nx = u.x; ny = sy; }
      else return false;
    }
    u.x = nx; u.y = ny;
    if (d > 1e-6) u.facing = Math.atan2(dy, dx);
    return true;
  }

  /* v13: 목표 지점까지 한 걸음 — 직선이 절벽에 막히면 오르막을 경유하는 거리장을 따라
   *   다음 칸 중심으로 간다. 반환값 'direct' | 'routed' | 'blocked'.
   *   fallback: 우회 목표 칸에 도달할 수 없을 때 대신 노릴 지점(예: 웨이포인트 원래 위치) */
  function navStepTo(battle, u, tx, ty, step, fallback) {
    var terrain = battle && battle.terrain;
    if (!terrain) return moveToward(u, tx, ty, step) ? 'direct' : 'blocked';
    var info = terrainInfo(terrain);
    if (!info.hasHill) return moveToward(u, tx, ty, step) ? 'direct' : 'blocked';
    var uc = cellCol(u.x), ur = cellRow(u.y), gc = cellCol(tx), gr = cellRow(ty);
    var key = ((uc * 32 + ur) * 32 + gc) * 32 + gr;
    var blocked;
    if (u._navKey === key) blocked = u._navBlocked;
    else { blocked = !canStep(terrain, u.x, u.y, tx, ty); u._navKey = key; u._navBlocked = blocked; }
    if (!blocked && moveToward(u, tx, ty, step, terrain)) return 'direct';
    if (!blocked) u._navKey = null;   // 같은 칸 안에서도 막혔다면 다음 틱에 다시 계산
    var field = cliffField(terrain, gc, gr);
    var d0 = field[ur * WORLD.w + uc];
    if (d0 <= 0 && fallback) {
      var fc = cellCol(fallback.x), fr = cellRow(fallback.y);
      if (fc !== gc || fr !== gr) {
        var f2 = cliffField(terrain, fc, fr);
        if (f2[ur * WORLD.w + uc] > 0) { field = f2; d0 = f2[ur * WORLD.w + uc]; }
      }
    }
    if (d0 > 0) {
      var nx = flowNextCell(terrain, uc, ur, field, tx, ty);
      if (nx && moveToward(u, nx.c + 0.5, nx.r + 0.5, step, terrain)) return 'routed';
    }
    return moveToward(u, tx, ty, step, terrain) ? 'direct' : 'blocked';
  }

  /* ── 피해 적용 공통 ── */
  function applyDamage(battle, sourceId, tgt, dmg, fromX, fromY, kind, counter) {
    tgt.hp = Math.round((tgt.hp - dmg) * 100) / 100;
    tgt.flash = 0.16;
    var ang = Math.atan2(tgt.y - fromY, tgt.x - fromX);
    tgt.kick = 1; tgt.kickX = Math.cos(ang); tgt.kickY = Math.sin(ang);
    battle.events.push({
      type: 'hit', id: sourceId, targetId: tgt.id, dmg: dmg, x: tgt.x, y: tgt.y,
      hp: Math.max(0, tgt.hp), kind: kind || 'melee', counter: counter || 'even', t: battle.time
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
    // 주는 피해 × 지형 배율(강 -10%) × 대상이 받는 피해 배율(강 +10% · v14 불타는 수풀 ×1.25) × 상성 배율(보>기>궁>보)
    var cf = counterFactor(u.type, tgt.type);
    var dmg = Math.round(u.atk * uTerr.dmgMul * _terrainVuln(battle, tgt.x, tgt.y) * cf * 100) / 100;
    applyDamage(battle, u.id, tgt, dmg, u.x, u.y, 'melee', counterKind(u.type, tgt.type));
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
      attackerType: u.type, targetType: tgt.type,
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
    var atkType = p.attackerType || (function () { var o = unitById(battle, p.ownerId); return o ? o.type : null; })();
    var cf = counterFactor(atkType, tgt.type);
    var dmg = Math.round(p.atk * _terrainVuln(battle, tgt.x, tgt.y) * cf * 100) / 100;
    applyDamage(battle, p.ownerId, tgt, dmg, p.sx, p.sy, 'arrow', counterKind(atkType, tgt.type));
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
    var waiting = (mode === 'move' && g.waypoints.length === 0); // 경로 없는 무브: 제자리 대기(응전만)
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
    } else { // move: 경로가 있으면 적을 무시하고 행군, 경로가 없으면 사거리 안의 적만 응전
      if (waiting) { target = nearestEnemy(battle, u, range); if (target) u.targetId = target.id; }
      else u.targetId = 0;
    }

    if (target) {
      var dx = target.x - u.x, dy = target.y - u.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      u.facing = Math.atan2(dy, dx);
      var stop = range * 0.65;
      if (d > stop && mode !== 'hold' && !waiting) {
        // 상대에게 바짝 붙어 선다(사거리 끝에 어중간하게 서지 않게)
        // v13: 절벽에 막혀 있으면 오르막을 경유해 우회하고, 지형 이동 배율(강·오르막)을 반영한다
        var chaseStep = Math.min(u.moveSpeed * terr.moveMul * dt, d - stop);
        if (navStepTo(battle, u, target.x, target.y, chaseStep) !== 'blocked') u.moving = true;
      }
      if (d <= range && u.cooldown <= 0 && !u.pending) {
        // 공격 속도 × 지형 배율(강 -10%)
        u.cooldown = 1 / (u.attackSpeed * terr.atkSpeedMul);
        u.swing = 0; u.swingTx = target.x; u.swingTy = target.y; u.swingTargetId = target.id;
        /* v14: 공격을 실행하면 잠시 노출 — 수풀 은신이 풀린다(공격할 때마다 1.6초 갱신) */
        u.revealTimer = REVEAL_SECONDS;
        u.stealthed = false;
        // 같은 순간에 걸친 일격도 미세한 템포 차이로 갈린다(동시 타격 편향 방지)
        // v5: 폭을 넓혀 같은 틱에 격돌하는 '락스텝'을 줄이고 미러전을 공정하게
        var windup = WINDUP + battle.rng() * 0.12;
        if (u.ranged) windup += 0.08; // 활을 당기는 여유
        u.pending = { t: windup, targetId: target.id, ranged: !!u.ranged };
        battle.events.push({ type: 'swing', id: u.id, targetId: target.id, x: u.x, y: u.y, tx: target.x, ty: target.y, ranged: !!u.ranged, t: battle.time });
      }
    }
    if (mode === 'hold') {
      // 홀드: 교전 중이어도 밀려난 궁수는 제 자리(횡대)로 돌아선다 — 앞줄로 밀려나 노출되지 않게
      if (!target) settleToSlot(battle, u, dt, terr.moveMul * 0.5);
      else {
        var sdx0 = u.slotX - u.x, sdy0 = u.slotY - u.y;
        if (u.ranged && sdx0 * sdx0 + sdy0 * sdy0 > 0.3 * 0.3) settleToSlot(battle, u, dt, terr.moveMul * 0.5);
        u.facing = Math.atan2(target.y - u.y, target.x - u.x);
      }
    } else if (!target && (mode === 'attack' || mode === 'move')) {
      if (u.wpIndex < g.waypoints.length) {
        var wlen = g.waypoints.length;
        var isLast = (u.wpIndex === wlen - 1);
        if (!isLast) {
          // 중간 웨이포인트: 차선 오프셋 + 통과 판정 — 유닛이 밀치지 않고 곡선을 따라간다
          var wp0 = g.waypoints[u.wpIndex];
          var wp1 = g.waypoints[u.wpIndex + 1];
          var pdx = wp1.x - wp0.x, pdy = wp1.y - wp0.y;
          var pl = Math.sqrt(pdx * pdx + pdy * pdy) || 1;
          var dirX = pdx / pl, dirY = pdy / pl;
          // 경로 끝에 가까워지면 차선 간격을 좁혀 대형(슬롯)으로 자연스럽게 합류
          var taper = Math.min(1, (wlen - 1 - u.wpIndex) / 3);
          var off = (u.laneSlot || 0) * LANE_SPACING * taper;
          var tx0 = wp0.x - dirY * off, ty0 = wp0.y + dirX * off;
          // v10: 차선 목표도 전장 안으로 자른다 — 실제로 moveToward가 향하는 점과 같은 값이어야
          //   도착 판정(wd0)이 헛돌지 않는다
          tx0 = Math.max(UNIT_MARGIN, Math.min(WORLD.w - UNIT_MARGIN, tx0));
          ty0 = Math.max(UNIT_MARGIN, Math.min(WORLD.h - UNIT_MARGIN, ty0));
          var along = (u.x - wp0.x) * dirX + (u.y - wp0.y) * dirY;
          var wd0 = Math.sqrt((tx0 - u.x) * (tx0 - u.x) + (ty0 - u.y) * (ty0 - u.y));
          /* v13: 오르막을 경유해 우회하는 중에는 웨이포인트 칸에 들어서면 통과로 본다 */
          var onWpCell = cellCol(u.x) === cellCol(wp0.x) && cellRow(u.y) === cellRow(wp0.y);
          if (along > 0.02 || wd0 <= ARRIVE_RADIUS || onWpCell) {
            u.wpIndex++;
            u._wpBlockT = 0;
          } else {
            var spd0 = u.moveSpeed * terr.moveMul * dt;
            var nav0 = navStepTo(battle, u, tx0, ty0, Math.min(spd0, wd0), wp0);
            if (nav0 !== 'blocked') { u.moving = true; u._wpBlockT = 0; }
            else {
              /* 절벽에 가로막혀 이 웨이포인트로는 한 걸음도 못 간다 — 잠시 뒤 다음 웨이포인트로 넘어간다(끼임 방지) */
              u._wpBlockT = (u._wpBlockT || 0) + dt;
              if (u._wpBlockT >= 1.0) { u.wpIndex++; u._wpBlockT = 0; }
            }
          }
        } else {
          // 마지막 웨이포인트: 적을 바라보는 대형 슬롯으로
          var wdxl = u.slotX - u.x, wdyl = u.slotY - u.y;
          var wdl = Math.sqrt(wdxl * wdxl + wdyl * wdyl);
          /* v10: 세 층(보병·기병·궁수) 대형은 층 간격 0.32칸이 분리 최소거리(0.54칸)보다 좁아
           *   이웃과 부딪힌 채 슬롯 0.22칸 안으로 끝내 못 들어오는 유닛이 생긴다 — 그러면
           *   무브 그룹이 영영 도착하지 못해 자유 공격으로 못 넘어간다.
           *   슬롯에 2초 동안 더 가까워지지 못하면 도착으로 본다. */
          if (u._slotPrev == null || wdl < u._slotPrev - 0.04) { u._slotPrev = wdl; u._slotStall = 0; }
          else u._slotStall = (u._slotStall || 0) + dt;
          if (wdl <= FINAL_ARRIVE_RADIUS || u._slotStall >= 2.0) {
            u.wpIndex++;
            u._slotStall = 0; u._slotPrev = null;
          } else {
            var spdl = u.moveSpeed * terr.moveMul * dt;
            if (navStepTo(battle, u, u.slotX, u.slotY, Math.min(spdl, wdl)) !== 'blocked') u.moving = true;
          }
        }
      } else if (g.waypoints.length > 0) {
        // 경로를 다 걸었으면 제 자리(슬롯)로 살짝 모인다
        settleToSlot(battle, u, dt, terr.moveMul * 0.5);
      }
    }
    _clampUnit(u);   // v10: 이동·정착 후에도 항상 전장 안(벽 여백 포함)
  }

  function settleToSlot(battle, u, dt, rate) {
    var sdx = u.slotX - u.x, sdy = u.slotY - u.y;
    var sd = Math.sqrt(sdx * sdx + sdy * sdy);
    if (sd > 0.08) {
      if (navStepTo(battle, u, u.slotX, u.slotY, Math.min(u.moveSpeed * rate * dt, sd - 0.06)) !== 'blocked') u.moving = true;
    }
  }

  function separate(battle) {
    var us = battle.units, dt = DT;
    var n = us.length;
    var ax = new Array(n), ay = new Array(n);
    for (var k0 = 0; k0 < n; k0++) { ax[k0] = 0; ay[k0] = 0; }
    for (var i = 0; i < n; i++) {
      var a = us[i];
      if (!a.alive) continue;
      for (var j = i + 1; j < n; j++) {
        var b = us[j];
        if (!b.alive) continue;
        var dx = b.x - a.x, dy = b.y - a.y;
        var d2 = dx * dx + dy * dy;
        // 유닛 반지름 합(기병은 조금 큼)을 최소 간격으로 — 기본은 SEPARATION_MIN
        var minD = Math.max(SEPARATION_MIN, (a.radius || 0.27) + (b.radius || 0.27));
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
        // 계산 순서가 결과를 가름지 않게(Jacobi): 밀림을 모았다가 한 번에 적용
        // → 좌우 대칭 편성이면 미러전도 정확히 대칭으로 진행된다
        ax[i] -= nx * push * (wa / total) * 2; ay[i] -= ny * push * (wa / total) * 2;
        ax[j] += nx * push * (wb / total) * 2; ay[j] += ny * push * (wb / total) * 2;
      }
    }
    for (var k = 0; k < n; k++) {
      var u = us[k];
      if (!u.alive) continue;
      var ox = u.x, oy = u.y;
      var px = ox + ax[k], py = oy + ay[k];
      px = Math.max(UNIT_MARGIN, Math.min(WORLD.w - UNIT_MARGIN, px));
      py = Math.max(UNIT_MARGIN, Math.min(WORLD.h - UNIT_MARGIN, py));
      /* v13: 밀려나서 절벽을 넘어가면 안 된다 — 막히면 축 방향 밀림만 받는다 */
      if (battle.terrain && (px !== ox || py !== oy) && !canStep(battle.terrain, ox, oy, px, py)) {
        if (canStep(battle.terrain, ox, oy, px, oy)) { py = oy; }
        else if (canStep(battle.terrain, ox, oy, ox, py)) { px = ox; }
        else { px = ox; py = oy; }
      }
      u.x = Math.max(UNIT_MARGIN, Math.min(WORLD.w - UNIT_MARGIN, px));
      u.y = Math.max(UNIT_MARGIN, Math.min(WORLD.h - UNIT_MARGIN, py));
      if (u.targetId === 0) u.targetId = null;
      void dt;
    }
  }

  function stepBattle(battle) {
    if (battle.over) return battle;
    var dt = DT;
    battle.time = Math.round((battle.time + dt) * 1e6) / 1e6;

    /* 0. v14: 노출 타이머·수풀 은신 갱신 · 화공 연소 진행/번짐 · 불타는 수풀 지속 피해 */
    _refreshStealth(battle);
    _updateFire(battle);
    _applyBurnDot(battle);
    if (battle.over) return battle;

    /* 1. 홀드 타이머(holdEnabled일 때만) & 시간 초과 규칙 */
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

    /* 3.5 v14: 아군 시야로 전장의 안개를 걷는다(영구 탐사) */
    _updateFog(battle);

    /* 4. 그룹 도착 판정 */
    for (var gk = 0; gk < battle.groups.length; gk++) {
      var grp = battle.groups[gk];
      if (grp.arrived) continue;
      if (grp.order !== 'attack' && grp.order !== 'move') continue;
      if (grp.waypoints.length === 0) {
        // 경로 없는 어택땅 → 자유 공격, 경로 없는 무브 → 제자리 대기 유지
        if (grp.order === 'attack') arrival(battle, grp);
        continue;
      }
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
    STAGES: STAGES, MAX_STAGES: MAX_STAGES, MAX_GROUPS: MAX_GROUPS, PLAYER_GRID: PLAYER_GRID,
    playerGroupLayout: playerGroupLayout, playerGridSpawns: playerGridSpawns,
    START_GOLD: START_GOLD, BASE_START_GOLD: BASE_START_GOLD,
    TEST_BUILD_GOLD: TEST_BUILD_GOLD, TEST_GOLD_FLOOR: TEST_GOLD_FLOOR, applyTestGold: applyTestGold,
    START_UNITS: START_UNITS, START_TYPES: START_TYPES,
    BASE_GROUP_CAP: BASE_GROUP_CAP, MAX_GROUP_CAP: MAX_GROUP_CAP, MAX_RESERVE: MAX_RESERVE,
    MAX_STAR: MAX_STAR, STAR_MULT: STAR_MULT, starMult: starMult, clampStar: clampStar, starOf: starOf,
    HOLD_ENABLED: HOLD_ENABLED, HOLD_SECONDS: HOLD_SECONDS,
    SUDDEN_DEATH_SECONDS: SUDDEN_DEATH_SECONDS, MAX_BATTLE_SECONDS: MAX_BATTLE_SECONDS,
    DT: DT, WINDUP: WINDUP, SWING_TIME: SWING_TIME, SEPARATION_MIN: SEPARATION_MIN,
    FORMATION_SPACING: FORMATION_SPACING, FORMATION_ROW: FORMATION_ROW, ARROW_SPEED: ARROW_SPEED,
    UNIT_MARGIN: UNIT_MARGIN,
    RECRUIT_POOL: RECRUIT_POOL, COUNTER_RING: COUNTER_RING, COUNTER_RINGS: COUNTER_RINGS, COUNTER_MUL: COUNTER_MUL,
    counterFactor: counterFactor, counterKind: counterKind,
    PATH_SPACING: PATH_SPACING, PATH_MAX_POINTS: PATH_MAX_POINTS, LANE_SPACING: LANE_SPACING,
    unitCost: unitCost, soldierCost: soldierCost, archerCost: archerCost,
    randomUnitCost: randomUnitCost, capCost: capCost, groupCost: groupCost,
    resamplePath: resamplePath,
    buildTerrain: buildTerrain, buildStage: buildStage, terrainAtXY: terrainAtXY, stageById: stageById,
    generateRandomStageTerrain: generateRandomStageTerrain, rollStageTerrain: rollStageTerrain,
    computeUnitPower: computeUnitPower, computeTeamPower: computeTeamPower, generateRandomEnemies: generateRandomEnemies,
    VISION_RADIUS: VISION_RADIUS, VISION_ARCHER_BONUS: VISION_ARCHER_BONUS, VISION_HILL_BONUS: VISION_HILL_BONUS,
    FOG_BOUNDARY_ROW: FOG_BOUNDARY_ROW, isCellExplored: isCellExplored,
    cellFireState: cellFireState, fireStateAt: fireStateAt, isUnitStealthed: isUnitStealthed, useFireAttack: useFireAttack,
    STEALTH_ADJACENT_DIST: STEALTH_ADJACENT_DIST, REVEAL_SECONDS: REVEAL_SECONDS,
    BURN_SECONDS: BURN_SECONDS, BURN_SPREAD_DELAY: BURN_SPREAD_DELAY, BURN_VULN: BURN_VULN,
    BURN_DOT_PER_SEC: BURN_DOT_PER_SEC, BURN_DOT_TICK: BURN_DOT_TICK, FIRE_ATTACK_USES: FIRE_ATTACK_USES, FIRE_STRIKE_DMG: FIRE_STRIKE_DMG,
    cliffBlocked: cliffBlocked, canStep: canStep, cliffField: cliffField, flowNextCell: flowNextCell, terrainInfo: terrainInfo,
    cellCol: cellCol, cellRow: cellRow,
    newSave: newSave, migrateSave: migrateSave, unitCount: unitCount, groupCount: groupCount,
    sharedCapOf: sharedCapOf, totalCapacity: totalCapacity, groupCounts: groupCounts,
    groupTypeCounts: groupTypeCounts, groupUnitTypes: groupUnitTypes, groupUnitEntries: groupUnitEntries,
    normalizeGroupEntries: normalizeGroupEntries,
    recruitCost: recruitCost, canRecruit: canRecruit, recruitUnit: recruitUnit,
    capUpgradeCost: capUpgradeCost, buyCap: buyCap, groupUpgradeCost: groupUpgradeCost,
    buyGroup: buyGroup, moveUnit: moveUnit, moveUnitIndex: moveUnitIndex,
    reserveCount: reserveCount, toReserve: toReserve, fromReserve: fromReserve, reserveEntries: reserve_entries,
    mergeUnits: mergeUnits, countUnitStar: countUnitStar,
    getMergeCandidates: getMergeCandidates, manualMerge: manualMerge, unitStats: unitStats,
    capState: capState, groupState: groupState,
    grantReward: grantReward, countsFromSave: countsFromSave, plansForStage: plansForStage, initialPlans: initialPlans,
    createBattle: createBattle, stepBattle: stepBattle, runBattle: runBattle,
    survivors: survivors, groupLabel: groupLabel, enemySummary: enemySummary, normalizeGroupTypes: normalizeGroupTypes
  };
});
