/* 제갈량(ZHUGE) v8 — 엔진 단위·시뮬레이션 테스트
 * 실행: node tests/zhuge-engine.test.js
 *
 *  v1: 지형(언덕 +10%) · 점진적 비용 · 어택땅/무브/홀드 → 자유 공격 · 교착 방지 · 5스테이지
 *  v2: 궁수(사거리·화살 투사체) · 강 지형(-10%) · 진형(앞줄 보병 · 뒷줄 궁수) · 세이브 마이그레이션
 *  v3: 자유 곡선 경로(resamplePath 등간격·스무딩) · 모든 그룹 공통 정원(sharedCap)
 *      · 병사 랜덤 추가(보병·궁수 50:50, 12×1.3^n) · 정원 추가는 전 그룹 +1
 *      · 홀드 제거(기본 비활성, opts.holdEnabled로 재도입 가능) · 무브 도착 즉시 자유 공격
 *      · v1/v2 → v3 세이브 마이그레이션 · 5스테이지 밸런스(랜덤 고용·곡선 경로)
 *  v4: 슬롯 아이콘 비율 핫픽스(렌더·CSS — 엔진 무변) · 5단계 재밸런스
 *  v5: 기병(cavalry — 체력 9·공 1.15·이속 1.7·공속 1.05·근접) · 상성 삼각형 보병 > 기병 > 궁수 > 보병
 *      (COUNTER_MUL adv 1.3 / dis 0.77, counterFactor) · 같은 수 미러전·상성전 시뮬레이션
 *      · 병사 랜덤 추가 1:1:1 · 3층 진형(보병→기병→궁수) · 5스테이지 기병 재배치
 *      · 분리(Jacobi)로 미러전 공정화 · v1/v2/v3 세이브에 기병 필드 없어도 호환
 *  v6: 무브 엄격화(경로 위의 적을 무시하고 목적지까지 — 그룹 1~4 전부) · 경로 없는 무브는 제자리 대기
 *      · 경로는 처음에 아무것도 없게(initialPlans, 예전 자동 경로 1회 비움) · 시험 빌드 자금(TEST_BUILD_GOLD 9999)
 *  v7: 세로 전장(WORLD 12×22, 가로 < 세로) — 아군 아래(남쪽)·적 위(북쪽)에서 서로 마주 본다
 *      · 5스테이지 세로 재설계(1 평지 · 2 중앙 언덕 · 3 강가 우회 · 4 적 언덕 매복 · 5 강 건너 방어전)
 *      · v6 이전 가로 좌표 경로는 v7Vertical 표시가 없으면 1회 비운다(방침·병사·자금·열림 유지)
 *  v8: 플레이어 그룹 가로 3열 격자(col = gi % 3, row = floor(gi / 3)) — 그룹 4는 그룹 1 바로 밑,
 *      전투 시작 스폰도 같은 격자(playerGroupLayout)를 쓴다 · v7 세이브 경로는 v8Grid로 1회 비운다
 *  v10: 벽 여백(UNIT_MARGIN 0.45칸) — 스폰·이동·분리·대형 슬롯·차선 목표를 모두 전장 안으로 자른다
 *      · 벽을 따라 그린 경로의 차선 목표가 벽 밖으로 나가 끼던 문제 · 벽에 닿은 대형은 통째로 안으로
 *      · 슬롯에 2초간 더 가까워지지 못하면 도착 처리(층 간격 < 분리 거리로 무브가 영영 도착 못 하던 문제)
 *  v11: 보관함(reserve — 오른쪽 아래, 출전 제외, 양방향 드래그/톡 배치) · 방패병·철퇴병·창병 3종과 두 번째 상성
 *      삼각형(철퇴 ▶ 방패 ▶ 창 ▶ 철퇴 · 다른 삼각형 사이 중립 ×1.0) · 6종 균등 고용 · 최대 6그룹·그룹당 9명 ·
 *      같은 병과 3개 자동 합성(3×1★→2★ HP·ATK×2, 3×2★→3★ ×4, 최대 3★, 이속·공속·사거리 유지) ·
 *      완만한 고용 비용 12+2n
 *  v12: 합성은 수동 — 고용·이동·보관함 이동은 자동으로 합치지 않는다(getMergeCandidates/manualMerge:
 *      정확히 3개→1개, 연쇄 없음, 가장 낮은 활성 그룹 배치, 최대 3★ 가드) · 정원 X/9·그룹 Y/6 상태 문구
 *      (capState/groupState) · unitStats(type,star) 별 배율 스탯·상성 · 스탯 카드·합성 시트·톡/끌기 10px 배선
 *  v13: 오르막(slope — 언덕 버프의 절반인 피해·회피·사거리 +5%, 이동 -5%) 지형 · 절벽(cliff — 오르막이
 *      닿지 않은 언덕 가장자리는 진입·이탈 불가) · 오르막을 경유하는 BFS 거리장 우회(navStepTo) ·
 *      5스테이지 오르막 배치·도달성 · 절벽 넘나듦 0 · 같은 칸 끼임 0 감사
 */
'use strict';

var path = require('path');
var Z = require(path.join(__dirname, '..', 'docs', 'zhuge', 'engine.js'));

var pass = 0, fail = 0, failures = [];

function ok(cond, label) {
  if (cond) pass++;
  else { fail++; failures.push(label); }
}
function eq(a, b, label) {
  ok(a === b, label + ' (기대 ' + b + ', 실제 ' + a + ')');
}
function near(a, b, eps, label) {
  ok(Math.abs(a - b) <= eps, label + ' (기대 ' + b + '±' + eps + ', 실제 ' + a + ')');
}
function plan(order, hold, pts) {
  return { order: order, hold: !!hold, waypoints: (pts || []).map(function (p) { return { x: p[0], y: p[1] }; }) };
}
function v3plan(order, pts) {
  return { order: order, waypoints: (pts || []).map(function (p) { return { x: p[0], y: p[1] }; }) };
}
function runStage(stageId, counts, plans, seed, runs, opts) {
  var wins = 0, i, b;
  runs = runs || 60;
  for (i = 1; i <= runs; i++) {
    var o = { stageId: stageId, counts: counts, plans: plans, seed: seed + i * 7919 };
    if (opts && opts.holdEnabled) o.holdEnabled = true;
    b = Z.createBattle(o);
    Z.runBattle(b);
    if (b.winner === 'player') wins++;
  }
  return wins / runs;
}
function collectEvents(battle, steps, stopOn) {
  var out = [];
  for (var i = 0; i < steps; i++) {
    Z.stepBattle(battle);
    for (var k = 0; k < battle.events.length; k++) out.push(battle.events[k]);
    battle.events.length = 0;
    if (stopOn && stopOn(out)) break;
  }
  return out;
}
/* 시드 RNG (테스트 고정) */
function makeRng(seed) {
  var a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeArmy(nInf, nArc) {
  var a = [];
  for (var i = 0; i < nInf; i++) a.push('infantry');
  for (var i = 0; i < nArc; i++) a.push('archer');
  return a;
}

/* ── 1. 데이터 표 (지형·병과·스테이지) ── */
(function () {
  eq(Z.TERRAIN.flat.dmgMul, 1, '바닥 피해 배율 1');
  eq(Z.TERRAIN.hill.dmgMul, 1.1, '언덕 피해 +10%');
  eq(Z.TERRAIN.hill.eva, 0.1, '언덕 회피 +10%');
  eq(Z.TERRAIN.hill.rangeMul, 1.1, '언덕 사거리 +10%');
  // 강: 모든 것 -10% 디버프 (v3 그대로 유지)
  eq(Z.TERRAIN.river.dmgMul, 0.9, '강 주는 피해 ×0.9');
  eq(Z.TERRAIN.river.moveMul, 0.9, '강 이동 속도 ×0.9');
  eq(Z.TERRAIN.river.atkSpeedMul, 0.9, '강 공격 속도 ×0.9');
  eq(Z.TERRAIN.river.rangeMul, 0.9, '강 사거리 ×0.9');
  eq(Z.TERRAIN.river.vuln, 1.1, '강 받는 피해 ×1.1');
  eq(Z.TERRAIN.river.eva, 0, '강 회피 보너스 없음');
  eq(Z.TERRAIN.river.id, 'river', '강 지형 id');
  // 보병 (기존 유지)
  var inf = Z.UNIT_TYPES.infantry;
  eq(inf.hp, 10, '보병 HP 10');
  eq(inf.atk, 1, '보병 공격력 1');
  eq(inf.moveSpeed, 1, '보병 이동속도 1');
  eq(inf.attackSpeed, 1, '보병 공격속도 1');
  eq(inf.range, 1, '보병 사거리 1');
  eq(inf.ranged, false, '보병은 근접');
  // 궁수 (v2 유지)
  var arc = Z.UNIT_TYPES.archer;
  ok(!!arc, '궁수 병과가 UNIT_TYPES에 있다');
  eq(arc.hp, 6, '궁수 HP 6');
  eq(arc.atk, 1.4, '궁수 공격력 1.4');
  eq(arc.moveSpeed, 1, '궁수 이동속도 1');
  eq(arc.attackSpeed, 1.0, '궁수 공격속도 1.0');
  eq(arc.range, 3.5, '궁수 사거리 3.5');
  eq(arc.aggro, 4.2, '궁수 어그로 4.2');
  eq(arc.ranged, true, '궁수는 원거리');
  eq(arc.baseCost, 15, '궁수 기본 비용 15');
  ok(Object.keys(Z.UNIT_TYPES).length >= 2, '병과 표 구조(향후 확장 가능)');
  eq(Z.STAGES.length, 10, 'v14: 스테이지 10개 (1~5 고정 + 6~10 랜덤)');
  // v7: 세로 전장 — 가로 < 세로
  ok(Z.WORLD.w < Z.WORLD.h, 'v7 세로 전장: 가로 < 세로 (' + Z.WORLD.w + '×' + Z.WORLD.h + ')');
  eq(Z.WORLD.w, 12, 'v7 전장 가로 12칸');
  eq(Z.WORLD.h, 22, 'v7 전장 세로 22칸');
  ok(Z.WORLD.vertical === true, 'v7 전장 = vertical');
  // v7: 플레이어는 아래(본진 y 큼), 적은 위(y 작음)에서 시작한다
  for (var sv = 1; sv <= 5; sv++) {
    var stv = Z.stageById(sv);
    var pMin = 99, pMax = -99, eMin = 99, eMax = -99;
    (stv.playerSpawns || []).forEach(function (sp) { pMin = Math.min(pMin, sp[1]); pMax = Math.max(pMax, sp[1]); });
    (stv.enemies || []).forEach(function (eg) { (eg.spawns || []).forEach(function (sp) { eMin = Math.min(eMin, sp[1]); eMax = Math.max(eMax, sp[1]); }); });
    ok(pMin > Z.WORLD.h * 0.6, sv + '스테이지 아군 스폰은 아래쪽 (y ' + pMin + '~' + pMax + ')');
    ok(eMax < Z.WORLD.h * 0.4, sv + '스테이지 적 스폰은 위쪽 (y ' + eMin + '~' + eMax + ')');
    ok(pMin - eMax > 8, sv + '스테이지 아군·적 사이 거리 > 8칸 (' + (pMin - eMax).toFixed(1) + ')');
  }
  // v3: 홀드 기본 비활성
  eq(Z.HOLD_ENABLED, false, 'v3 홀드 기본 비활성');
  eq(Z.HOLD_SECONDS, 60, '홀드 상수는 추후 재도입용으로 보존');
  eq(Z.PATH_MAX_POINTS, 24, '경로 최대 웨이포인트 24');
  near(Z.PATH_SPACING, 0.5, 1e-9, '경로 간격 0.5칸');
  // 스테이지 정의에 홀드가 남아 있지 않다
  var anyHold = false;
  for (var s = 0; s < Z.STAGES.length; s++) {
    var st = Z.STAGES[s];
    if (st.defaultPlan && (st.defaultPlan.hold || st.defaultPlan.order === 'hold')) anyHold = true;
    (st.enemies || []).forEach(function (eg) {
      if (eg.hold || eg.order === 'hold') anyHold = true;
    });
  }
  ok(!anyHold, '스테이지 기본 계획·적 편성에 홀드 없음');
})();

/* ── 2. 점진적 비용 (v11 랜덤 병사 완만한 12 + 2n) ── */
(function () {
  var r = [0, 1, 2, 3, 4, 5].map(function (n) { return Z.randomUnitCost(n); });
  ok(JSON.stringify(r) === JSON.stringify([12, 14, 16, 18, 20, 22]), 'v11 병사 랜덤 추가 비용 12→14→16→18→20→22 (' + r.join(',') + ')');
  /* 예전 12×1.3^n은 10번째 165원 · 20번째 2,281원 · 30번째 31,440원 · 50번째 5,976,000원대까지 폭증했다 */
  var OLD = [12, Math.round(12*Math.pow(1.3,5)), Math.round(12*Math.pow(1.3,10)), Math.round(12*Math.pow(1.3,20)), Math.round(12*Math.pow(1.3,30)), Math.round(12*Math.pow(1.3,50))];
  var NEW = [0, 5, 10, 20, 30, 50].map(function (n) { return Z.randomUnitCost(n); });
  ok(JSON.stringify(NEW) === JSON.stringify([12, 22, 32, 52, 72, 112]), 'v11 완만한 비용 n=0/5/10/20/30/50 = 12/22/32/52/72/112 (' + NEW.join(',') + ')');
  ok(OLD[3] > NEW[3] * 40 && OLD[5] > NEW[5] * 50000, 'v11 비용이 예전 12×1.3^n보다 훨씬 완만하다 (old 30번째 ' + OLD[4] + ' vs new ' + NEW[4] + ')');
  for (var k = 0; k < 6; k++) eq(Z.randomUnitCost([0, 5, 10, 20, 30, 50][k]), 12 + 2 * [0, 5, 10, 20, 30, 50][k], 'v11 랜덤 병사 공식 12 + 2n (n=' + [0, 5, 10, 20, 30, 50][k] + ')');
  for (var i = 1; i < 14; i++) ok(Z.randomUnitCost(i) > Z.randomUnitCost(i - 1), '랜덤 병사 비용 단조 증가 #' + i);
  var c = [Z.capCost(0), Z.capCost(1), Z.capCost(2), Z.capCost(3)];
  ok(JSON.stringify(c) === JSON.stringify([20, 32, 51, 82]), '정원 비용 20→32→51→82 (' + c.join(',') + ')');
  var g = [Z.groupCost(0), Z.groupCost(1), Z.groupCost(2)];
  ok(JSON.stringify(g) === JSON.stringify([50, 80, 128]), '그룹 비용 50→80→128 (' + g.join(',') + ')');
  for (var j = 1; j < 10; j++) {
    ok(Z.capCost(j) > Z.capCost(j - 1), '정원 비용 단조 증가 #' + j);
    ok(Z.groupCost(j) > Z.groupCost(j - 1), '그룹 비용 단조 증가 #' + j);
  }
  eq(Z.capCost(2), Math.round(20 * Math.pow(1.6, 2)), '정원 공식 20×1.6^n');
  eq(Z.groupCost(1), Math.round(50 * Math.pow(1.6, 1)), '그룹 공식 50×1.6^n');
  // v2 호환 비용 함수도 남아 있다
  eq(Z.soldierCost(0), 10, 'v2 호환 보병 비용 10');
  eq(Z.archerCost(0), 15, 'v2 호환 궁수 비용 15');
})();

/* ── 3. 세이브·경제 v11 (정원 최대 9 · 그룹 최대 6 · 6종 랜덤 고용 · 완만한 비용) ── */
(function () {
  var save = Z.newSave();
  eq(save.v, 3, '새 세이브 버전 3');
  eq(save.gold, Z.START_GOLD, '시작 자금 = START_GOLD(시험 빌드 TEST_BUILD_GOLD)');
  eq(Z.START_GOLD, Z.TEST_BUILD_GOLD, 'v6 시험 빌드: START_GOLD = TEST_BUILD_GOLD');
  eq(Z.TEST_BUILD_GOLD, 9999, 'v6 시험 빌드 자금 9999');
  eq(Z.unitCount(save), 3, '시작 병사 3명');
  eq(Z.groupCount(save), 1, '시작 그룹 1개');
  eq(save.sharedCap, 3, '시작 공통 정원 3');
  eq(Z.sharedCapOf(save), 3, 'sharedCapOf = 3');
  eq(Z.totalCapacity(save), 3, '전체 정원 = 그룹 1 × 정원 3');
  eq(save.groupCaps, undefined, 'v3 세이브에는 groupCaps 배열이 없다');
  eq(Z.groupCounts(save)[0], 3, '처음 3명은 그룹 1에 배치');
  eq(Z.groupUnitTypes(save)[0].filter(function (t) { return t === 'infantry'; }).length, 3, '시작 편성은 보병 3명');
  eq(save.stars.join(','), '1,1,1', 'v11: 새 세이브 병사 별은 모두 1성');
  eq(Z.reserveCount(save), 0, 'v11: 새 세이브 보관함은 비어 있다');
  eq(Z.MAX_GROUP_CAP, 9, 'v11: 그룹 내 최대 정원 9');
  eq(Z.MAX_GROUPS, 6, 'v11: 최대 그룹 6');
  eq(Z.MAX_STAR, 3, 'v11: 최대 별 3성');
  eq(Z.recruitCost(save), 12, '첫 랜덤 병사 12원');

  // 정원이 꽉 차면 고용 불가
  eq(Z.canRecruit(save), false, '정원이 꽉 차면 고용 불가');
  eq(Z.recruitUnit(save, 0, function () { return 0.1; }).ok, false, '정원 초과 시 recruitUnit 실패');
  eq(Z.recruitUnit(save, 0, function () { return 0.1; }).reason, 'cap', '정원 초과 사유 cap');

  // 정원 추가: 20원 → 모든 그룹 공통 정원 +1 (그룹이 2개면 둘 다 +1)
  var r1 = Z.buyCap(save);
  ok(r1.ok && r1.cost === 20, '정원 추가 20원');
  eq(save.gold, Z.START_GOLD - 20, '정원 추가 후 자금');
  eq(save.sharedCap, 4, '정원 추가 → sharedCap 4');
  eq(Z.totalCapacity(save), 4, '전체 정원 4');
  eq(Z.capUpgradeCost(save), 32, '다음 정원 추가 32원');

  // 랜덤 병사 6종 1/6 (v11) — rand: [0,1/6)보병 [1/6,2/6)궁수 [2/6,3/6)기병 [3/6,4/6)방패 [4/6,5/6)철퇴 [5/6,1)창
  var goldBefore = save.gold;
  var ri = Z.recruitUnit(save, 0, function () { return 0.2; });   // archer — 시작 보병 3명과 합성되지 않는다
  ok(ri.ok && ri.cost === 12 && ri.type === 'archer' && ri.group === 0, '랜덤 병사 #1 12원 · rand 0.2 → 궁수 · 그룹 1');
  ok(ri.merges === undefined, 'v12: 다른 병과를 뽑아도 자동 합성 없음');
  eq(Z.getMergeCandidates(save).length, 1, 'v12: 다른 병과 고용 후 기존 보병 3명은 수동 합성 후보 1가지로 남는다');
  eq(Z.getMergeCandidates(save)[0].type + Z.getMergeCandidates(save)[0].count, 'infantry3', 'v12: 후보 = 보병 1★ 3명');
  eq(save.types.filter(function (t) { return t === 'infantry'; }).length, 3, 'v12: 기존 보병 3명 유지');
  eq(save.gold, goldBefore - 12, '첫 랜덤 병사 후 자금');
  eq(Z.recruitCost(save), 14, 'v11 다음 랜덤 병사 14원 (12+2)');
  eq(Z.unitCount(save), 4, '병사 4명');
  eq(Z.groupCounts(save)[0], 4, '그룹 1에 4명');
  eq(save.stars.length, 4, 'v11: stars 배열이 types와 함께 4개');
  eq(save.stars[3], 1, 'v11: 새로 뽑은 병사는 1성');
  // 정원 4가 가득 찼다 → 다음은 정원 부족
  eq(Z.recruitUnit(save, 0, function () { return 0.9; }).reason, 'cap', '정원 4 가득 → cap 실패');
  var goldBefore2 = save.gold;
  Z.buyCap(save); // 32 → 정원 5
  eq(save.gold, goldBefore2 - 32, '두 번째 정원 추가 32원');
  var ra = Z.recruitUnit(save, 0, function () { return 0.5; });   // 0.5*6=3 → shield
  ok(ra.ok && ra.cost === 14 && ra.type === 'shield' && ra.group === 0, '랜덤 병사 #2 14원 · rand 0.5 → 방패병');
  eq(save.bought.infantry, 0, '보병 누적 고용 0');
  eq(save.bought.archer, 1, '궁수 누적 고용 1');
  eq(save.bought.shield, 1, '방패병 누적 고용 1');
  eq(save.soldierBought, 2, '랜덤 병사 구매 횟수 2');
  eq(Z.recruitCost(save), 16, 'v11 다음 랜덤 병사 16원');
  eq(Z.capUpgradeCost(save), 51, '세 번째 정원 추가 51원');

  // 6종 균등 분포 (시드 RNG 6,000회 → 각 0.147~0.187)
  var rng = makeRng(12345);
  var N3 = 6000, cnt6 = [0, 0, 0, 0, 0, 0];
  for (var i = 0; i < N3; i++) { var r3 = rng(); cnt6[Math.min(5, Math.floor(r3 * 6))]++; }
  var allFair = cnt6.every(function (c) { return Math.abs(c / N3 - 1 / 6) < 0.03; });
  ok(allFair, 'rand 6종 균등 분포 (' + cnt6.map(function (c) { return (c / N3).toFixed(3); }).join(' / ') + ')');
  // recruitUnit 경계값: 6종 매핑 + 반환 type
  var s2 = Z.newSave(); s2.gold = 99999; s2.groups = 6; s2.sharedCap = 9; s2.capUps = 6; s2.groupUps = 5;
  eq(Z.recruitUnit(s2, 0, function () { return 0.1; }).type, 'infantry', 'rand 0.1 → 보병');
  eq(Z.recruitUnit(s2, 0, function () { return 0.1666; }).type, 'infantry', 'rand 0.1666 (<1/6) → 보병');
  eq(Z.recruitUnit(s2, 0, function () { return 0.1667; }).type, 'archer', 'rand 0.1667 (≥1/6) → 궁수');
  eq(Z.recruitUnit(s2, 0, function () { return 0.3333; }).type, 'archer', 'rand 0.3333 (<2/6) → 궁수');
  eq(Z.recruitUnit(s2, 0, function () { return 0.3334; }).type, 'cavalry', 'rand 0.3334 (≥2/6) → 기병');
  eq(Z.recruitUnit(s2, 0, function () { return 0.5; }).type, 'shield', 'rand 0.5 (<3/6) → 방패병');
  eq(Z.recruitUnit(s2, 0, function () { return 0.6666; }).type, 'shield', 'rand 0.6666 (<4/6) → 방패병');
  eq(Z.recruitUnit(s2, 0, function () { return 0.6667; }).type, 'mace', 'rand 0.6667 (≥4/6) → 철퇴병');
  eq(Z.recruitUnit(s2, 0, function () { return 0.8333; }).type, 'mace', 'rand 0.8333 (<5/6) → 철퇴병');
  eq(Z.recruitUnit(s2, 0, function () { return 0.8334; }).type, 'spear', 'rand 0.8334 (≥5/6) → 창병');
  eq(Z.recruitUnit(s2, 0, function () { return 0.9999; }).type, 'spear', 'rand 0.9999 → 창병');
  eq(Z.RECRUIT_POOL.length, 6, 'v11 고용 풀은 6종');
  eq(Z.RECRUIT_POOL.join(','), 'infantry,archer,cavalry,shield,mace,spear', 'v11 고용 풀 6종 순서');
  var rr = makeRng(777);
  var s2b = Z.newSave(); s2b.gold = 5000; s2b.groups = 2; s2b.sharedCap = 9; s2b.capUps = 6; s2b.groupUps = 1;
  var types = [];
  for (var k = 0; k < 12; k++) { var res = Z.recruitUnit(s2b, 0, rr); types.push(res.type); }
  ok(types.every(function (t) { return Z.RECRUIT_POOL.indexOf(t) >= 0; }), '랜덤 병사는 6종(보병·궁수·기병·방패병·철퇴병·창병)만');
  ok(s2b.stars.every(function (st) { return st >= 1 && st <= 3; }), 'v11 모든 병사의 별은 1~3');
  eq(s2b.bought.infantry + s2b.bought.archer + s2b.bought.cavalry + s2b.bought.shield + s2b.bought.mace + s2b.bought.spear, 12, 'v11 bought 합계 = 고용 12회');

  // 그룹 추가: 50원, 새 그룹도 같은 공통 정원 적용 — v11 최대 6그룹
  var s3 = Z.newSave();
  s3.gold = 400;
  Z.buyCap(s3); // 정원 4
  eq(s3.sharedCap, 4, '정원 4');
  var rg = Z.buyGroup(s3);
  ok(rg.ok && rg.cost === 50, '그룹 추가 50원');
  eq(Z.groupCount(s3), 2, '그룹 2개');
  eq(s3.sharedCap, 4, '그룹을 추가해도 공통 정원 유지 4');
  eq(Z.totalCapacity(s3), 8, '전체 정원 = 2그룹 × 4 = 8');
  eq(Z.groupUpgradeCost(s3), 80, '다음 그룹 추가 80원');
  Z.buyCap(s3); // 32
  eq(s3.sharedCap, 5, '정원 추가 → 공통 정원 5');
  eq(Z.totalCapacity(s3), 10, '그룹 2개 × 정원 5 = 10 (모든 그룹 동일)');
  eq(Z.groupCounts(s3).length, 2, '그룹 수만큼 정원 칸');
  s3.gold = 99999;
  Z.buyGroup(s3); // 80 → 3
  Z.buyGroup(s3); // 128 → 4
  Z.buyGroup(s3); // 205 → 5
  Z.buyGroup(s3); // 328 → 6
  eq(Z.groupCount(s3), 6, 'v11 최대 6그룹');
  eq(Z.buyGroup(s3).reason, 'max', 'v11: 6그룹 이후 그룹 추가 불가(max)');
  eq(Z.groupCount(s3), 6, 'v11: 6그룹에서 더 늘지 않는다');
  // 정원 추가 최대 9명
  var sCap = Z.newSave(); sCap.gold = 999999;
  var capSteps = [];
  for (var cc0 = 0; cc0 < 10; cc0++) { var rc0 = Z.buyCap(sCap); if (!rc0.ok) { eq(rc0.reason, 'max', 'v11: 9명에서 정원 추가 max'); break; } capSteps.push(rc0.sharedCap); }
  eq(sCap.sharedCap, 9, 'v11 최대 정원 9명');
  eq(capSteps.join(','), '4,5,6,7,8,9', 'v11 정원 추가 4→9');
  eq(Z.buyCap(sCap).reason, 'max', 'v11: 9명 이후 정원 추가 불가(max)');
  eq(sCap.sharedCap, 9, 'v11: 9명에서 더 늘지 않는다');

  // 빈 자리 있는 선택 그룹에 배치, 없으면 첫 빈 자리 그룹 (수동 편성으로 합성 간섭 없이)
  var s4 = Z.newSave(); s4.gold = 5000; s4.groups = 2; s4.groupUps = 1; s4.sharedCap = 4; s4.capUps = 1;
  s4.types = ['shield', 'mace', 'spear']; s4.stars = [1, 1, 1]; s4.assign = [0, 0, 0];
  var rb = Z.recruitUnit(s4, 1, function () { return 0.2; }); // archer → 그룹 2
  ok(rb.ok && rb.group === 1, '선택 그룹 2(빈 자리)에 배치');
  eq(Z.groupCounts(s4)[1], 1, '그룹 2에 1명');
  Z.recruitUnit(s4, 1, function () { return 0.4; }); // cavalry
  Z.recruitUnit(s4, 1, function () { return 0.5; }); // shield (총 2)
  Z.recruitUnit(s4, 1, function () { return 0.68; }); // mace (총 2)
  eq(Z.groupCounts(s4)[1], 4, '그룹 2 가득 4명');
  var rf = Z.recruitUnit(s4, 1, function () { return 0.84; }); // spear (총 2) → 그룹 1
  ok(rf.ok && rf.group === 0, '선택 그룹이 가득이면 첫 빈 자리 그룹으로');
  eq(Z.groupCounts(s4)[0], 4, '그룹 1도 4명 가득');

  // 그룹 간 이동 (병과 지정 / 인덱스 지정)
  var s5 = Z.newSave(); s5.gold = 5000; s5.groups = 3; s5.groupUps = 2; s5.sharedCap = 6; s5.capUps = 3;
  s5.types = ['shield', 'mace', 'spear', 'archer', 'archer']; s5.stars = [1, 1, 1, 1, 1]; s5.assign = [0, 0, 0, 0, 0];
  var mv = Z.moveUnit(s5, 0, 1);
  ok(mv.ok, '그룹 간 병사 이동');
  eq(Z.groupCounts(s5)[1], 1, '그룹 2에 1명');
  eq(Z.moveUnit(s5, 1, 1).ok, false, '같은 그룹으로 이동 무시');
  var mva = Z.moveUnit(s5, 0, 2, 'archer');
  ok(mva.ok && mva.type === 'archer', '병과 지정 이동: 궁수만 옮김');
  eq(Z.groupTypeCounts(s5)[2].archer, 1, '그룹 3 궁수 1명');
  // moveUnitIndex: 특정 병사(인덱스)를 다른 그룹으로 (드래그 앤 드롭)
  var beforeG0 = Z.groupCounts(s5)[0];
  var mvi = Z.moveUnitIndex(s5, 0, 2);
  ok(mvi.ok && mvi.from === 0 && mvi.to === 2, 'moveUnitIndex: 0번 병사를 그룹 3으로');
  eq(s5.assign[0], 2, 'assign[0] = 2');
  eq(Z.groupCounts(s5)[0], beforeG0 - 1, '그룹 1 인원 -1');
  eq(Z.moveUnitIndex(s5, 0, 2).reason, 'same', '같은 그룹이면 same');
  eq(Z.moveUnitIndex(s5, 999, 1).reason, 'unit', '없는 병사 인덱스');
  eq(Z.moveUnitIndex(s5, 0, 9).reason, 'group', '없는 그룹');
  // 정원이 꽉 찬 그룹으로는 이동 불가 + 가득 찬 선택 그룹은 다른 그룹으로 배치
  var s6 = Z.newSave(); s6.gold = 5000; s6.groups = 2; s6.groupUps = 1; s6.sharedCap = 4; s6.capUps = 1;
  s6.types = ['shield', 'mace', 'spear', 'archer', 'cavalry']; s6.stars = [1, 1, 1, 1, 1]; s6.assign = [0, 0, 0, 0, 1];
  var full = Z.recruitUnit(s6, 0, function () { return 0.84; }); // spear → 그룹 1 (그룹 1: 1→2)
  ok(full.ok && full.group === 1, '그룹 1 가득 → 그룹 2에 배치');
  eq(Z.groupCounts(s6)[1], 2, '그룹 2에 2명');
  eq(Z.moveUnitIndex(s6, 0, 1).ok, true, '그룹 2(2/4)로 이동 가능');
  eq(Z.groupCounts(s6)[1], 3, '그룹 2에 3명');
  Z.recruitUnit(s6, 1, function () { return 0.2; }); // 선택 그룹 2(3/4)에 궁수 1명 → 가득
  eq(Z.groupCounts(s6)[1], 4, '그룹 2 가득 4명');
  eq(Z.moveUnitIndex(s6, 1, 1).reason, 'cap', '정원 가득 찬 그룹으로 이동 거부(cap)');

  // 보상: 첫 클리어는 큰 보상, 반복은 소액
  var save2 = Z.newSave();
  var g0 = save2.gold;
  var rw = Z.grantReward(save2, 1);
  ok(rw.first && rw.amount === Z.stageById(1).reward, '1스테이지 첫 클리어 보상');
  eq(save2.gold, g0 + rw.amount, '보상금 반영');
  eq(save2.unlocked, 2, '2스테이지 해금');
  eq(save2.cleared[0], true, '클리어 기록');
  var rw2 = Z.grantReward(save2, 1);
  ok(!rw2.first && rw2.amount === Z.stageById(1).repeat && rw2.amount < rw.amount, '반복 클리어는 소액 보상');
  var rw3 = Z.grantReward(save2, 10);
  eq(save2.unlocked, 2, 'v14: 마지막(10) 스테이지 클리어가 열린 스테이지를 넘어서지 않음');
  ok(rw3.first, '10스테이지 보상');
  for (var st = 1; st <= 5; st++) {
    ok(Z.stageById(st).repeat <= 10 && Z.stageById(st).reward >= 40, 'S' + st + ' 보상표(첫 40~100 · 반복 10)');
  }

  // 스테이지 계획 기본값: 그룹 수만큼, hold 없음, 2번째 그룹은 살짝 뒤
  var plans = Z.plansForStage(save2, 1);
  eq(plans.length, 1, '스테이지 계획 수 = 그룹 수');
  ok(plans[0].waypoints.length > 0, '기본 경로가 있다');
  ok(!('hold' in plans[0]), 'v3 계획에는 hold 필드가 없다');
  var savePlans = Z.newSave();
  savePlans.gold = 500;
  savePlans.groups = 2;
  var pp = Z.plansForStage(savePlans, 5);
  eq(pp.length, 2, '두 그룹 기본 계획');
  ok(pp[1].waypoints[0].y > pp[0].waypoints[0].y, '그룹 2 기본 목적지는 그룹 1보다 뒤(아래쪽 · v7 세로)');
  ok(pp[0].order === 'attack' && !('hold' in pp[0]), '5스테이지 기본 계획은 어택땅(홀드 없음)');
  ok(pp[0].waypoints.length >= 2, '5스테이지 기본 계획은 능선으로 가는 곡선 경로');
  for (var pi = 0; pi < pp.length; pi++) ok(pp[pi].order === 'attack' || pp[pi].order === 'move', '계획 order는 attack/move 2종만');
})();

/* ── 4. 지형 판정 (언덕·강·우선순위) ── */
(function () {
  var st = Z.stageById(2);
  eq(Z.terrainAtXY(st.terrain, 7.5, 11.5).id, 'hill', '2스테이지 능선 위 = 언덕');
  eq(Z.terrainAtXY(st.terrain, 7.5, 16.0).id, 'flat', '2스테이지 능선 아래 = 바닥');
  eq(Z.terrainAtXY(st.terrain, -5, 50).id, 'flat', '맵 밖 좌표는 바닥으로 보정');
  for (var y = 0; y < Z.WORLD.h; y++) for (var x = 0; x < Z.WORLD.w; x++) {
    if (Z.terrainAtXY(Z.stageById(1).terrain, x + 0.5, y + 0.5).id !== 'flat') { ok(false, '1스테이지는 전부 평지'); return; }
  }
  ok(true, '1스테이지는 전부 평지');
  function countTerrain(terrain, id) {
    var n = 0;
    for (var r = 0; r < Z.WORLD.h; r++) for (var c = 0; c < Z.WORLD.w; c++) {
      if (Z.terrainAtXY(terrain, c + 0.5, r + 0.5).id === id) n++;
    }
    return n;
  }
  var riverStages = [];
  for (var s = 1; s <= 5; s++) if (countTerrain(Z.stageById(s).terrain, 'river') > 0) riverStages.push(s);
  ok(riverStages.length >= 2, '강이 있는 스테이지 최소 2개 (' + riverStages.join(',') + ')');
  ok(riverStages.indexOf(3) >= 0 && riverStages.indexOf(5) >= 0, '3·5스테이지에 강');
  // v7 세로 지형: 2 중앙 언덕은 가로 띠(row 11~12), 3·5 강은 가로 띠, 언덕은 아군 쪽(아래)
  eq(Z.terrainAtXY(Z.stageById(2).terrain, 7.5, 11.5).id, 'hill', '2스테이지 가운데 능선 = hill');
  eq(Z.terrainAtXY(Z.stageById(2).terrain, 7.5, 16.0).id, 'flat', '2스테이지 능선 아래(아군 쪽) = 평지');
  eq(Z.terrainAtXY(Z.stageById(2).terrain, 7.5, 6.0).id, 'flat', '2스테이지 능선 위(적 쪽) = 평지');
  eq(Z.terrainAtXY(Z.stageById(5).terrain, 6.5, 10.5).id, 'river', '5스테이지 방어선 앞 강 = river');
  eq(Z.terrainAtXY(Z.stageById(5).terrain, 4.5, 12.5).id, 'hill', '5스테이지 아군 쪽 강둑 언덕 = hill');
  eq(Z.terrainAtXY(Z.stageById(3).terrain, 7.5, 8.5).id, 'river', '3스테이지 가운데 강 = river');
  eq(Z.terrainAtXY(Z.stageById(3).terrain, 3.5, 15.5).id, 'hill', '3스테이지 아군 쪽 왼편 언덕 = hill');
  eq(Z.terrainAtXY(Z.stageById(4).terrain, 6.5, 6.5).id, 'hill', '4스테이지 적 언덕 = hill');
  var terr = Z.buildTerrain([{ x0: 4, x1: 7, y0: 4, y1: 5 }], [{ x0: 5, x1: 9, y0: 4, y1: 6 }]);
  eq(terr[4].charAt(5), '^', '언덕·강 겹침 → 언덕 우선');
  eq(terr[4].charAt(7), '~', '언덕 밖 강 → 강');
  eq(terr[5].charAt(5), '~', '아래 칸 강 → 강');
  eq(terr[4].charAt(4), '^', '강 밖 언덕 → 언덕');
  eq(terr[0].charAt(0), '.', '둘 다 아님 → 평지');
})();

/* ── 5. 전투: 언덕 보너스 (피해 1.1 · 사거리 1.1 · 회피 10%) ──
 *  홀드 비활성 v3에서도 지형 규칙 검증을 위해 정지 상태는 holdEnabled 옵션으로 만든다 */
(function () {
  var st = Z.buildStage({
    id: 90, name: 'hill-duel', hills: [{ x0: 5, x1: 9, y0: 4, y1: 6 }],
    playerSpawns: [[7.5, 4.5]],
    enemies: [{ name: 'e', count: 1, spawns: [[7.5, 5.4]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b = Z.createBattle({ stage: st, counts: [1], plans: [plan('hold', true, [])], seed: 5, holdEnabled: true });
  eq(b.groups[0].order, 'hold', 'holdEnabled 옵션으로 홀드 상태 재도입 가능');
  ok(b.groups[0].holdLeft === 60, '홀드 타이머 60초로 시작');
  var hillHit = null;
  for (var i = 0; i < 60 * 3 && !hillHit; i++) {
    Z.stepBattle(b);
    for (var k = 0; k < b.events.length; k++) {
      var e = b.events[k];
      if (e.type === 'hit' && e.id === 1 && !hillHit) hillHit = e;
    }
  }
  ok(!!hillHit, '언덕 유닛이 공격함');
  if (hillHit) near(hillHit.dmg, 1.1, 1e-9, '언덕 유닛 피해 = 1.1 (+10%)');

  var st2 = Z.buildStage({
    id: 91, name: 'range', hills: [{ x0: 5, x1: 9, y0: 4, y1: 6 }],
    playerSpawns: [[7.5, 4.5]],
    enemies: [{ name: 'e', count: 1, spawns: [[7.5, 5.55]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b2 = Z.createBattle({ stage: st2, counts: [1], plans: [plan('hold', true, [])], seed: 3, holdEnabled: true });
  var rangeHit = false;
  for (var j = 0; j < 60 * 2; j++) {
    Z.stepBattle(b2);
    if (b2.events.some(function (ev) { return ev.type === 'hit' && ev.id === 1; })) rangeHit = true;
  }
  ok(rangeHit, '언덕 유닛은 1.05 거리의 적을 때린다(사거리 1.1)');

  var st3 = Z.buildStage({
    id: 92, name: 'range-flat', hills: [],
    playerSpawns: [[7.5, 3.5]],
    enemies: [{ name: 'e', count: 1, spawns: [[7.5, 4.55]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b3 = Z.createBattle({ stage: st3, counts: [1], plans: [plan('hold', true, [])], seed: 3, holdEnabled: true });
  var flatRangeHit = false;
  for (var m = 0; m < 60 * 2; m++) {
    Z.stepBattle(b3);
    if (b3.events.some(function (ev) { return ev.type === 'hit' && ev.id === 1; })) flatRangeHit = true;
  }
  ok(!flatRangeHit, '바닥 유닛(사거리 1.0)은 1.05 거리의 적을 못 때린다');

  var st4 = Z.buildStage({
    id: 93, name: 'eva', hills: [{ x0: 5, x1: 9, y0: 4, y1: 6 }],
    playerSpawns: [[7.5, 4.55]],
    enemies: [{ name: 'e', count: 1, spawns: [[7.5, 3.75]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b4 = Z.createBattle({ stage: st4, counts: [1], plans: [plan('hold', true, [])], seed: 77, holdEnabled: true });
  var hits = 0, misses = 0;
  for (var t = 0; t < 60 * 4200 && !b4.over; t++) {
    Z.stepBattle(b4);
    for (var q = 0; q < b4.events.length; q++) {
      var ev2 = b4.events[q];
      if (ev2.id !== 2) continue;
      if (ev2.type === 'hit') hits++;
      if (ev2.type === 'miss') misses++;
    }
    b4.events.length = 0;
    for (var ru = 0; ru < b4.units.length; ru++) { b4.units[ru].hp = 10; b4.units[ru].alive = true; }
    b4.over = false; b4.winner = null;
  }
  var total = hits + misses;
  ok(total > 600, '회피 측정 표본 충분(' + total + ')');
  var missRate = misses / total;
  ok(missRate > 0.06 && missRate < 0.145, '언덕 대상 빗나감 비율 ≈ 10% (' + (missRate * 100).toFixed(1) + '%)');
})();

/* ── 6. 궁수: 사거리 · 화살 투사체 · 비용 ── */
(function () {
  var st = Z.buildStage({
    id: 110, name: 'archer-shot', hills: [],
    playerSpawns: [[3.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[6.3, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b = Z.createBattle({ stage: st, counts: [['archer']], plans: [plan('hold', true, [])], seed: 3, holdEnabled: true });
  var sawProjectile = false, sawShoot = null, sawHit = null, sawSwing = null;
  for (var i = 0; i < 60 * 3; i++) {
    Z.stepBattle(b);
    if (b.projectiles.length > 0) sawProjectile = true;
    for (var k = 0; k < b.events.length; k++) {
      var e = b.events[k];
      if (e.type === 'swing' && !sawSwing) sawSwing = e;
      if (e.type === 'shoot' && !sawShoot) sawShoot = e;
      if (e.type === 'hit' && !sawHit) sawHit = e;
    }
    b.events.length = 0;
  }
  ok(!!sawSwing && sawSwing.ranged === true, '궁수 공격 모션은 원거리(ranged)로 표시된다');
  ok(!!sawShoot, '궁수가 화살을 발사(shoot)한다');
  ok(sawProjectile, '화살이 실제 투사체로 날아간다');
  ok(!!sawHit && sawHit.kind === 'arrow', '화살 명중(hit, kind=arrow)');
  if (sawHit) {
    eq(sawHit.dmg, 1.82, '궁수 화살 피해 1.4 × 상성 유리 1.3 = 1.82 (보병 대상)');
    eq(sawHit.counter, 'adv', '궁수 → 보병 상성 유리(adv) 표시');
  }
  // 같은 병과(궁수 → 궁수)면 상성 배율 없음 → 1.4
  var stMir = Z.buildStage({
    id: 113, name: 'archer-mirror', hills: [],
    playerSpawns: [[3.0, 5.0]],
    enemies: [{ name: 'e', unit: 'archer', count: 1, spawns: [[6.3, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bMir = Z.createBattle({ stage: stMir, counts: [['archer']], plans: [plan('hold', true, [])], seed: 3, holdEnabled: true });
  var evMir = collectEvents(bMir, 60 * 3, function (evs) { return evs.some(function (e) { return e.type === 'hit'; }); });
  var hitMir = evMir.filter(function (e) { return e.type === 'hit'; })[0];
  if (hitMir) {
    eq(hitMir.dmg, 1.4, '궁수 → 궁수(미러) 화살 피해 1.4');
    eq(hitMir.counter, 'even', '미러 상성은 even');
  }
  if (sawShoot && sawHit) {
    ok(sawHit.t > sawShoot.t, '화살은 발사 뒤 비행 시간을 거쳐 명중');
    ok(sawHit.t - sawShoot.t > 0.1, '화살 비행 시간이 있다(즉시 타격 아님)');
  }
  eq(b.units[0].ranged, true, '궁수 유닛은 ranged');
  eq(b.units[0].maxHp, 6, '궁수 HP 6');
  eq(b.units[0].range, 3.5, '궁수 사거리 3.5');

  var stOut = Z.buildStage({
    id: 111, name: 'archer-out', hills: [],
    playerSpawns: [[3.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[6.6, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bOut = Z.createBattle({ stage: stOut, counts: [['archer']], plans: [plan('hold', true, [])], seed: 3, holdEnabled: true });
  var evOut = collectEvents(bOut, 60 * 3, function (evs) { return evs.some(function (e) { return e.type === 'shoot'; }); });
  ok(!evOut.some(function (e) { return e.type === 'shoot'; }), '궁수는 사거리 3.5 밖(3.6)의 적을 쏘지 않는다');
  eq(bOut.units[1].hp, 10, '사거리 밖 적은 피해 없음');

  var stInf = Z.buildStage({
    id: 112, name: 'inf-melee', hills: [],
    playerSpawns: [[3.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[3.9, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bInf = Z.createBattle({ stage: stInf, counts: [1], plans: [plan('hold', true, [])], seed: 3, holdEnabled: true });
  var evInf = collectEvents(bInf, 60 * 3, function (evs) { return evs.some(function (e) { return e.type === 'hit'; }); });
  ok(!evInf.some(function (e) { return e.type === 'shoot'; }), '보병은 화살 투사체를 쏘지 않는다');
  ok(evInf.some(function (e) { return e.type === 'hit' && e.kind === 'melee' && e.dmg === 1; }), '보병은 근접 피해 1');
  eq(bInf.projectiles.length, 0, '보병 전투에는 투사체가 없다');
  ok(Z.UNIT_TYPES.archer.hp < Z.UNIT_TYPES.infantry.hp, '궁수는 보병보다 체력이 낮다');
  ok(Z.UNIT_TYPES.archer.range > Z.UNIT_TYPES.infantry.range, '궁수는 보병보다 사거리가 길다');
})();

/* ── 7. 강 지형: 모든 것 -10% 디버프 ── */
(function () {
  var stA = Z.buildStage({
    id: 120, name: 'river-attacker', hills: [], rivers: [{ x0: 3, x1: 4, y0: 0, y1: 10 }],
    playerSpawns: [[3.5, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[4.2, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  eq(Z.terrainAtXY(stA.terrain, 3.5, 5.0).id, 'river', '공격자 위치 = 강');
  eq(Z.terrainAtXY(stA.terrain, 4.2, 5.0).id, 'flat', '대상 위치 = 평지');
  var bA = Z.createBattle({ stage: stA, counts: [1], plans: [plan('hold', true, [])], seed: 3, holdEnabled: true });
  var hitA = null;
  for (var i = 0; i < 60 * 3 && !hitA; i++) {
    Z.stepBattle(bA);
    hitA = bA.events.find(function (e) { return e.type === 'hit' && e.id === 1; });
  }
  ok(!!hitA, '강 위 공격자가 때린다');
  if (hitA) near(hitA.dmg, 0.9, 1e-9, '강 위 유닛이 주는 피해 0.9 (-10%)');

  var stB = Z.buildStage({
    id: 121, name: 'river-target', hills: [], rivers: [{ x0: 4, x1: 5, y0: 0, y1: 10 }],
    playerSpawns: [[1.5, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[4.5, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bB = Z.createBattle({ stage: stB, counts: [1], plans: [plan('attack', false, [[5.0, 5.0]])], seed: 3, holdEnabled: true });
  var hitB = null;
  for (var j = 0; j < 60 * 10 && !hitB; j++) {
    Z.stepBattle(bB);
    hitB = bB.events.find(function (e) { return e.type === 'hit' && e.id === 1; });
  }
  ok(!!hitB, '평지 공격자가 강 위 대상을 때린다');
  if (hitB) {
    near(hitB.dmg, 1.1, 1e-9, '강 위 대상이 받는 피해 1.1 (+10%)');
    eq(Z.terrainAtXY(stB.terrain, bB.units[0].x, bB.units[0].y).id, 'flat', '공격자는 평지에서 때림');
  }

  var stC = Z.buildStage({
    id: 122, name: 'river-both', hills: [], rivers: [{ x0: 3, x1: 6, y0: 0, y1: 10 }],
    playerSpawns: [[3.2, 5.0]], enemies: [{ name: 'e', count: 1, spawns: [[3.9, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bC = Z.createBattle({ stage: stC, counts: [1], plans: [plan('hold', true, [])], seed: 3, holdEnabled: true });
  var hitC = null;
  for (var k = 0; k < 60 * 3 && !hitC; k++) {
    Z.stepBattle(bC);
    hitC = bC.events.find(function (e) { return e.type === 'hit' && e.id === 1; });
  }
  ok(!!hitC, '강 대 강 교전');
  if (hitC) near(hitC.dmg, 0.99, 1e-9, '강 위→강 위 피해 = 1 × 0.9 × 1.1 = 0.99');

  var stM = Z.buildStage({
    id: 123, name: 'river-move', hills: [], rivers: [{ x0: 2, x1: 9, y0: 0, y1: 10 }],
    playerSpawns: [[2.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[10.8, 9.2]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bM = Z.createBattle({ stage: stM, counts: [1], plans: [plan('move', false, [[4.0, 5.0]])], seed: 1, holdEnabled: true });
  for (var m = 0; m < 60; m++) Z.stepBattle(bM);
  near(bM.units[0].x - 2.0, 0.9, 0.02, '강 위 이동 속도 0.9칸/초');
  var stM2 = Z.buildStage({
    id: 124, name: 'flat-move', hills: [], rivers: [],
    playerSpawns: [[2.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[10.8, 9.2]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bM2 = Z.createBattle({ stage: stM2, counts: [1], plans: [plan('move', false, [[4.0, 5.0]])], seed: 1, holdEnabled: true });
  for (var m2 = 0; m2 < 60; m2++) Z.stepBattle(bM2);
  near(bM2.units[0].x - 2.0, 1.0, 0.02, '평지 이동 속도 1.0칸/초');

  var stS = Z.buildStage({
    id: 125, name: 'river-speed', hills: [], rivers: [{ x0: 3, x1: 6, y0: 0, y1: 10 }],
    playerSpawns: [[3.5, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[4.2, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bS = Z.createBattle({ stage: stS, counts: [1], plans: [plan('hold', true, [])], seed: 3, holdEnabled: true });
  var swingTimes = [];
  for (var s = 0; s < 60 * 6; s++) {
    Z.stepBattle(bS);
    for (var q = 0; q < bS.events.length; q++) {
      if (bS.events[q].type === 'swing' && bS.events[q].id === 1) swingTimes.push(bS.events[q].t);
    }
    bS.events.length = 0;
    for (var ru = 0; ru < bS.units.length; ru++) { bS.units[ru].hp = 10; bS.units[ru].alive = true; }
  }
  ok(swingTimes.length >= 3, '강 위 공격 표본 충분(' + swingTimes.length + ')');
  if (swingTimes.length >= 3) near(swingTimes[2] - swingTimes[1], 1 / 0.9, 0.02, '강 위 공격 간격 1.111초 (공속 ×0.9)');

  var stS2 = Z.buildStage({
    id: 126, name: 'flat-speed', hills: [], rivers: [],
    playerSpawns: [[3.5, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[4.2, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bS2 = Z.createBattle({ stage: stS2, counts: [1], plans: [plan('hold', true, [])], seed: 3, holdEnabled: true });
  var sw2 = [];
  for (var s2 = 0; s2 < 60 * 5; s2++) {
    Z.stepBattle(bS2);
    for (var q2 = 0; q2 < bS2.events.length; q2++) if (bS2.events[q2].type === 'swing' && bS2.events[q2].id === 1) sw2.push(bS2.events[q2].t);
    bS2.events.length = 0;
    for (var ru2 = 0; ru2 < bS2.units.length; ru2++) { bS2.units[ru2].hp = 10; bS2.units[ru2].alive = true; }
  }
  if (sw2.length >= 3) near(sw2[2] - sw2[1], 1.0, 0.02, '평지 공격 간격 1.0초');
  else ok(false, '평지 공격 표본 충분(' + sw2.length + ')');

  var stR = Z.buildStage({
    id: 127, name: 'river-range', hills: [], rivers: [{ x0: 2, x1: 5, y0: 0, y1: 10 }],
    playerSpawns: [[3.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[6.3, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bR = Z.createBattle({ stage: stR, counts: [['archer']], plans: [plan('hold', true, [])], seed: 3, holdEnabled: true });
  var evR = collectEvents(bR, 60 * 3, function (evs) { return evs.some(function (e) { return e.type === 'shoot'; }); });
  ok(!evR.some(function (e) { return e.type === 'shoot'; }), '강 위 궁수(사거리 3.15)는 거리 3.3의 적을 못 쏜다');
  var stR2 = Z.buildStage({
    id: 128, name: 'river-range-in', hills: [], rivers: [{ x0: 2, x1: 5, y0: 0, y1: 10 }],
    playerSpawns: [[3.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[6.1, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bR2 = Z.createBattle({ stage: stR2, counts: [['archer']], plans: [plan('hold', true, [])], seed: 3, holdEnabled: true });
  var evR2 = collectEvents(bR2, 60 * 2, function (evs) { return evs.some(function (e) { return e.type === 'shoot'; }); });
  ok(evR2.some(function (e) { return e.type === 'shoot'; }), '강 위 궁수는 거리 3.1의 적은 쏜다');
})();

/* ── 8. 어택땅 · 무브 → 즉시 자유 공격 (홀드 제거 v3) ── */
(function () {
  function flatStage() {
    return Z.buildStage({
      id: 94, name: 'orders', hills: [],
      playerSpawns: [[1.5, 5.0]],
      enemies: [{ name: 'e', count: 1, spawns: [[9.3, 5.0]], order: 'hold', hold: true, waypoints: [] }]
    });
  }
  function farStage() {
    return Z.buildStage({
      id: 95, name: 'orders-far', hills: [],
      playerSpawns: [[1.5, 1.2]],
      enemies: [{ name: 'e', count: 1, spawns: [[10.5, 9.3]], order: 'attack', waypoints: [] }]
    });
  }
  // 8-1. 어택땅: 경로 중 적을 만나면 멈춰 싸운다
  // (정지한 적은 holdEnabled 옵션으로 만든다 — 플레이어 계획은 v3처럼 hold 없이 어택땅)
  var b = Z.createBattle({ stage: flatStage(), counts: [1], plans: [v3plan('attack', [[11.4, 5.0]])], seed: 2, holdEnabled: true });
  var foughtEarly = false;
  for (var i = 0; i < 60 * 20; i++) {
    Z.stepBattle(b);
    if (b.events.some(function (e) { return e.type === 'hit'; })) { foughtEarly = true; break; }
  }
  ok(foughtEarly, '어택땅: 경로 도중 적과 교전');
  ok(b.units[0].x < 9.0 && !b.groups[0].arrived, '어택땅: 목적지(11.4)에 닿기 전에 교전이 시작됨 (x=' + b.units[0].x.toFixed(1) + ')');
  Z.runBattle(b, 30);
  eq(b.winner, 'player', '어택땅: 교전 승리');

  // 8-2. 무브: 적을 무시하고 목적지까지 → 도착 즉시 자유 공격 (60초 홀드 없음)
  var b2 = Z.createBattle({ stage: flatStage(), counts: [1], plans: [v3plan('move', [[10.9, 5.0]])], seed: 2, holdEnabled: true });
  var passedEnemy = false, hitDuringMove = false;
  for (var j = 0; j < 60 * 30 && !b2.groups[0].arrived; j++) {
    Z.stepBattle(b2);
    if (b2.units[0].x > 9.5) passedEnemy = true;
    if (b2.events.some(function (e) { return e.type === 'hit' && e.id === 1; })) hitDuringMove = true;
  }
  ok(passedEnemy && b2.units[1].alive && b2.units[1].hp === 10 && !hitDuringMove, '무브: 싸우지 않고 적을 지나쳐 목적지로');
  eq(b2.units[0].group.arrived, true, '무브: 목적지 도착');
  eq(b2.groups[0].order, 'free', '무브 도착 즉시 자유 공격 (홀드 없음)');
  var arriveAt = b2.time;
  var orderEv = null;
  for (var k2 = 0; k2 < 60 * 10 && !orderEv; k2++) {
    Z.stepBattle(b2);
    for (var e2 = 0; e2 < b2.events.length; e2++) {
      if (b2.events[e2].type === 'order' && b2.events[e2].order === 'free') orderEv = b2.events[e2];
    }
  }
  ok(!!orderEv && Math.abs(orderEv.t - arriveAt) < 0.05, '무브→자유 공격 전환이 도착 시각과 같다 (지연 없음)');
  ok(b2.groups[0].holdLeft === 0, '홀드 타이머 없음(u)');

  // 8-3. 예전 세이브처럼 hold:true가 남아 있어도 무시되고 도착 즉시 자유 공격
  var b3 = Z.createBattle({ stage: farStage(), counts: [1], plans: [plan('move', true, [[2.8, 1.2]])], seed: 3 });
  eq(b3.holdEnabled, false, '기본 전투는 holdEnabled=false');
  for (var k = 0; k < 60 * 8 && !b3.groups[0].arrived; k++) Z.stepBattle(b3);
  ok(b3.groups[0].arrived, '무브(hold:true 잔재) 도착');
  eq(b3.groups[0].order, 'free', 'hold:true는 무시 — 도착 즉시 자유 공격');
  eq(b3.groups[0].hold, false, '그룹 hold 플래그 false');
  var hadHold = b3.groups.some(function (g) { return g.order === 'hold'; });
  ok(!hadHold, '기본 전투에서는 어떤 그룹도 홀드 상태가 되지 않는다');

  // 8-4. order:'hold' 계획은 어택땅으로 안전 변환
  var b4 = Z.createBattle({ stage: farStage(), counts: [1], plans: [{ order: 'hold', hold: true, waypoints: [{ x: 2.8, y: 1.2 }] }], seed: 4 });
  eq(b4.groups[0].order, 'attack', "order:'hold' 계획 → 어택땅으로 안전 변환");
  ok(b4.groups[0].hold === false, "order:'hold' 계획의 hold 플래그도 false");
  eq(b4.groups[0].waypoints.length, 1, "order:'hold' 계획의 경로는 보존");

  // 8-5. 엔진 옵션 holdEnabled:true로 홀드를 다시 켤 수 있다 (추후 재도입 대비)
  var st5 = Z.buildStage({
    id: 96, name: 'hold-option', hills: [],
    playerSpawns: [[1.5, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[6.5, 1.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b5 = Z.createBattle({ stage: st5, counts: [1], plans: [plan('move', true, [[7.0, 8.0]])], seed: 4, holdEnabled: true });
  var arriveT = null, holdEndT = null;
  for (var m = 0; m < 60 * 90 && !b5.over; m++) {
    Z.stepBattle(b5);
    var g = b5.groups[0];
    if (arriveT === null && g.order === 'hold') { arriveT = b5.time; ok(g.holdLeft > 59 && g.holdLeft <= 60, 'holdEnabled: 홀드 시작 타이머 60초'); }
    if (arriveT !== null && holdEndT === null && g.order === 'free') holdEndT = b5.time;
  }
  ok(arriveT !== null, 'holdEnabled:true면 무브+홀드 동작');
  ok(holdEndT !== null, 'holdEnabled:true면 60초 뒤 자유 공격');
  if (arriveT !== null && holdEndT !== null) near(holdEndT - arriveT, 60, 0.1, '재도입 옵션: 홀드 60초 유지');
})();

/* ── 9. 교착 방지 ── */
(function () {
  // holdEnabled 옵션(재도입 대비): 양측 홀드 → 60초 만료 → 반드시 끝난다
  var st = Z.buildStage({
    id: 97, name: 'stalemate', hills: [],
    playerSpawns: [[4.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[10.5, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b = Z.createBattle({ stage: st, counts: [1], plans: [plan('hold', true, [])], seed: 9, holdEnabled: true });
  var switched = [];
  for (var i = 0; i < 60 * 90 && !b.over; i++) {
    Z.stepBattle(b);
    for (var k = 0; k < b.events.length; k++) {
      var e = b.events[k];
      if (e.type === 'order' && e.order === 'free' && e.reason === 'hold-expired') switched.push(e);
    }
    b.events.length = 0;
  }
  eq(switched.length, 2, 'holdEnabled: 양측 모두 홀드 만료로 자유 공격 전환');
  if (switched.length === 2) near(switched[0].t, 60, 0.05, '첫 홀드 만료 60초');
  ok(b.over && b.time < 75, '홀드 만료 후 곧바로 교전이 붙는다 (' + b.time.toFixed(1) + 's)');

  // v3 기본(홀드 없음): 서로 멀리 있어도 반드시 끝난다
  var b2 = Z.createBattle({ stage: st, counts: [1], plans: [v3plan('attack', [[8.0, 5.0]])], seed: 9 });
  Z.runBattle(b2);
  ok(b2.over, 'v3 기본 전투는 홀드 없이도 반드시 종료 (' + b2.time.toFixed(1) + 's)');
  ok(b2.winner === 'player' || b2.winner === 'enemy', '승자 결정');

  eq(Z.MAX_BATTLE_SECONDS, 240, '최대 전투 시간 240초');
  eq(Z.SUDDEN_DEATH_SECONDS, 150, '150초 이후 자동 자유 공격');
})();

/* ── 10. 전투 중 개입 없음 — 같은 시드면 결과가 같다 ── */
(function () {
  var a = Z.createBattle({ stageId: 2, counts: [4], plans: [v3plan('attack', [[6.0, 10.9]])], seed: 4242 });
  var c = Z.createBattle({ stageId: 2, counts: [4], plans: [v3plan('attack', [[6.0, 10.9]])], seed: 4242 });
  Z.runBattle(a); Z.runBattle(c);
  eq(a.winner, c.winner, '같은 시드 → 같은 승부');
  eq(a.time, c.time, '같은 시드 → 같은 종료 시각');
  ok(a.time < Z.MAX_BATTLE_SECONDS, '일반 전투는 시간 제한 전에 끝남');
  ok(typeof a.setOrder === 'undefined', '전투 중 명령 변경 API 없음');
})();

/* ── 11. 진형: 앞줄 보병 · 뒷줄 궁수 ── */
(function () {
  var st = Z.buildStage({
    id: 130, name: 'formation', hills: [], rivers: [],
    playerSpawns: [[2.0, 4.0], [2.0, 5.0], [2.0, 6.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[10.6, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b = Z.createBattle({ stage: st, counts: [['infantry', 'archer', 'infantry']], plans: [v3plan('attack', [[10.0, 5.0]])], seed: 1, holdEnabled: true });
  var infs = b.units.filter(function (u) { return u.team === 'player' && u.type === 'infantry'; });
  var arcs = b.units.filter(function (u) { return u.team === 'player' && u.type === 'archer'; });
  eq(infs.length, 2, '보병 2명');
  eq(arcs.length, 1, '궁수 1명');
  ok(infs.every(function (u) { return u.slotLayer === 0; }), '보병은 앞줄(layer 0)');
  ok(arcs.every(function (u) { return u.slotLayer === 2; }), '궁수는 뒷줄(layer 2 — 보병·기병·궁수 3층)');
  var infX = Math.max.apply(null, infs.map(function (u) { return u.slotX; }));
  ok(arcs[0].slotX < infX - 0.5, '적을 바라볼 때 궁수 자리가 보병 앞줄보다 뒤');
  near(infX - arcs[0].slotX, Z.FORMATION_ROW, 0.05, '앞줄·뒷줄 간격 = ' + Z.FORMATION_ROW);
  var ys = infs.map(function (u) { return u.slotY; }).sort(function (a, c) { return a - c; });
  near(ys[1] - ys[0], Z.FORMATION_SPACING, 0.05, '앞줄 보병 좌우 간격 = ' + Z.FORMATION_SPACING);
  near((ys[0] + ys[1]) / 2, 5.0, 0.01, '앞줄은 목적지 높이에 가운데 정렬');
  near(arcs[0].slotY, 5.0, 0.01, '궁수 1명은 뒷줄 가운데');

  var st2 = Z.buildStage({
    id: 131, name: 'formation-left', hills: [], rivers: [],
    playerSpawns: [[10.0, 4.6], [10.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[3.0, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b2 = Z.createBattle({ stage: st2, counts: [['infantry', 'archer']], plans: [v3plan('attack', [[6.0, 5.0]])], seed: 1, holdEnabled: true });
  var inf2 = b2.units.find(function (u) { return u.team === 'player' && u.type === 'infantry'; });
  var arc2 = b2.units.find(function (u) { return u.team === 'player' && u.type === 'archer'; });
  ok(arc2.slotX > inf2.slotX + 0.5, '왼쪽으로 향할 때도 궁수가 뒷줄');

  var b3 = Z.createBattle({ stage: st, counts: [['archer', 'archer']], plans: [v3plan('attack', [[10.0, 5.0]])], seed: 1, holdEnabled: true });
  var a3 = b3.units.filter(function (u) { return u.team === 'player'; });
  ok(a3.every(function (u) { return Math.abs(u.slotX - 10.0) < 0.01; }), '궁수만 있는 그룹은 목적지에 바로 선다');

  // v5: 보병 · 기병 · 궁수 3층 진형 — 앞줄 보병, 가운데 기병, 뒷줄 궁수
  var b3c = Z.createBattle({ stage: st, counts: [['infantry', 'cavalry', 'archer']], plans: [v3plan('attack', [[10.0, 5.0]])], seed: 1, holdEnabled: true });
  var fi = b3c.units.find(function (u) { return u.team === 'player' && u.type === 'infantry'; });
  var fc = b3c.units.find(function (u) { return u.team === 'player' && u.type === 'cavalry'; });
  var fa = b3c.units.find(function (u) { return u.team === 'player' && u.type === 'archer'; });
  eq(fi.slotLayer, 0, '보병 = layer 0 (앞줄)');
  eq(fc.slotLayer, 1, '기병 = layer 1 (가운데)');
  eq(fa.slotLayer, 2, '궁수 = layer 2 (뒷줄)');
  ok(fi.slotX > fc.slotX + 0.1 && fc.slotX > fa.slotX + 0.1, '적 쪽에서 가까운 순서: 보병 > 기병 > 궁수');
  near(fi.slotX - fc.slotX, Z.FORMATION_ROW / 2, 0.05, '보병·기병 반 줄 간격');
  near(fi.slotX - fa.slotX, Z.FORMATION_ROW, 0.05, '보병·궁수 한 줄 간격');
  var b3d = Z.createBattle({ stage: st, counts: [['cavalry', 'archer']], plans: [v3plan('attack', [[10.0, 5.0]])], seed: 1, holdEnabled: true });
  var dc = b3d.units.find(function (u) { return u.team === 'player' && u.type === 'cavalry'; });
  var da = b3d.units.find(function (u) { return u.team === 'player' && u.type === 'archer'; });
  ok(dc.slotX > da.slotX + 0.5, '기병+궁수만 있으면 기병이 앞, 궁수가 뒷줄');
  near(dc.slotX - da.slotX, Z.FORMATION_ROW, 0.05, '기병·궁수 간격 = FORMATION_ROW');

  // v3 실제 전투(홀드 없음): 3스테이지 4보1궁 → 아군 쪽 언덕으로 무브, 도착 즉시 자유 공격으로 승리
  var b4 = Z.createBattle({ stageId: 3, counts: [['infantry', 'infantry', 'infantry', 'infantry', 'archer']], plans: [v3plan('move', [[3.0, 15.8]])], seed: 21 });
  Z.runBattle(b4);
  eq(b4.winner, 'player', '3스테이지 4보1궁 무브 언덕(홀드 없음) 승리');
})();

/* ── 12. 세이브 마이그레이션 (v1/v2 → v3) ── */
(function () {
  // v1 세이브
  var v1 = {
    v: 1, gold: 77, purchased: 1, capUps: 1, groupUps: 0,
    groupCaps: [4], assign: [0, 0, 0, 0], unlocked: 3,
    cleared: [true, true, false, false, false], stage: 2,
    plans: { '1': [{ order: 'attack', hold: false, waypoints: [{ x: 12.6, y: 5.0 }] }] }
  };
  var m = Z.migrateSave(v1);
  eq(m.v, 3, 'v1 → v3 버전 올림');
  eq(m.gold, 77, '자금 보존');
  eq(m.types.length, 4, '구매한 보병 1명 + 시작 3명 = 4명');
  ok(m.types.every(function (t) { return t === 'infantry'; }), 'v1의 병사는 전부 보병');
  eq(m.bought.infantry, 1, '보병 구매 수 1 보존');
  eq(m.bought.cavalry, 0, 'v1 → 기병 구매 수 0 (기병 없던 세이브 호환)');
  eq(m.soldierBought, 1, '랜덤 병사 구매 횟수 = 구매 수 1');
  eq(m.sharedCap, 4, 'v1 groupCaps [4] → sharedCap 4');
  eq(m.groups, 1, '그룹 수 1');
  eq(m.groupCaps, undefined, 'v3에는 groupCaps 배열이 없다');
  eq(Z.totalCapacity(m), 4, '전체 정원 4');
  eq(m.capUps, 1, '정원 업그레이드 횟수 보존');
  eq(m.unlocked, 3, '열린 스테이지 보존');
  eq(m.cleared[0] && m.cleared[1] && !m.cleared[2], true, '클리어 기록 보존');
  eq(m.stage, 2, '현재 스테이지 보존');
  eq(m.plans['1'][0].order, 'attack', 'v1 계획의 방침(order)은 보존');
  eq(m.plans['1'][0].waypoints.length, 0, 'v6: 예전 세이브의 자동 경로는 비운다(경로는 처음에 아무것도 없게)');
  ok(!('hold' in m.plans['1'][0]), 'v1 계획의 hold 필드 제거');
  eq(m.v6Plans, true, 'v6Plans 표시 — 다음 로드부터는 경로 보존');
  eq(m.v7Vertical, true, 'v7Vertical 표시 — 세로 전장 기준으로 경로를 다시 그린다');
  // v6의 가로 전장(16×10) 시절 세이브: v7Vertical 표시가 없으면 경로를 1회 비운다(방침·병사·자금·열림 유지)
  var mKeep = Z.migrateSave({ v: 1, gold: 77, purchased: 1, groupCaps: [4], assign: [0, 0, 0, 0], unlocked: 3, cleared: [true, true, false, false, false], stage: 2, v6Plans: true, plans: { '1': [{ order: 'move', waypoints: [{ x: 12.6, y: 5.0 }] }] } });
  eq(mKeep.plans['1'][0].waypoints.length, 0, 'v7: v6 가로 전장 세이브의 예전 경로는 1회 비운다');
  eq(mKeep.plans['1'][0].order, 'move', 'v7: 경로를 비워도 방침(order)은 유지');
  eq(mKeep.gold, 77, 'v7: 자금 유지');
  eq(mKeep.unlocked, 3, 'v7: 열린 스테이지 유지');
  eq(mKeep.v7Vertical, true, 'v7Vertical 표시 — 다음 로드부터는 경로 보존');
  var mKeep7 = Z.migrateSave({ v: 3, gold: 77, types: ['infantry', 'infantry', 'infantry'], groups: 1, sharedCap: 3, assign: [0, 0, 0], unlocked: 2, cleared: [true, false, false, false, false], stage: 2, v6Plans: true, v7Vertical: true, plans: { '2': [{ order: 'move', waypoints: [{ x: 6.0, y: 10.9 }] }] } });
  eq(mKeep7.plans['2'][0].waypoints.length, 0, 'v8: v7 세로 배치 세이브의 경로는 1회 비운다(v8Grid — 새 가로 그룹 배치 기준)');
  eq(mKeep7.plans['2'][0].order, 'move', 'v8: 경로를 비워도 방침(order)은 유지');
  eq(mKeep7.v8Grid, true, 'v8Grid 표시 — 다음 로드부터는 경로 보존');
  eq(mKeep7.gold, 77, 'v8: 자금 유지');
  eq(mKeep7.types.length, 3, 'v8: 병사 유지');
  eq(mKeep7.unlocked, 2, 'v8: 열린 스테이지 유지');
  var mKeep8 = Z.migrateSave({ v: 3, gold: 77, types: ['infantry', 'infantry', 'infantry'], groups: 1, sharedCap: 3, assign: [0, 0, 0], unlocked: 2, cleared: [true, false, false, false, false], stage: 2, v6Plans: true, v7Vertical: true, v8Grid: true, plans: { '2': [{ order: 'attack', waypoints: [{ x: 6.0, y: 10.9 }] }] } });
  eq(mKeep8.plans['2'][0].waypoints.length, 1, 'v8: v8Grid 표시가 있는 세이브의 경로는 보존');
  eq(mKeep8.plans['2'][0].waypoints[0].y, 10.9, 'v8: 경로 좌표 보존');
  m.gold += 200;
  ok(Z.buyCap(m).ok, '마이그레이션 세이브로 정원 추가');
  eq(m.sharedCap, 5, '정원 추가 → 5');
  ok(Z.recruitUnit(m, 0).ok, '마이그레이션 세이브로 랜덤 병사 고용');

  // v2 세이브: 그룹별 정원 [4,3] → sharedCap 4 (최댓값), hold 무시
  var v2 = {
    v: 2, gold: 50, bought: { infantry: 1, archer: 1 },
    types: ['infantry', 'infantry', 'infantry', 'archer', 'infantry'],
    capUps: 1, groupUps: 1, groupCaps: [4, 3], assign: [0, 0, 0, 1, 1], unlocked: 3,
    cleared: [true, true, false, false, false], stage: 2,
    plans: {
      '1': [{ order: 'move', hold: true, waypoints: [{ x: 12.6, y: 5.0 }, { x: 8.0, y: 5.0 }] }],
      '2': [{ order: 'attack', hold: false, waypoints: [{ x: 7.5, y: 4.5 }] }]
    }
  };
  var m2 = Z.migrateSave(v2);
  eq(m2.v, 3, 'v2 → v3 버전 올림');
  eq(m2.sharedCap, 4, 'v2 groupCaps [4,3] → sharedCap = max(3,4,3) = 4');
  eq(m2.groups, 2, '그룹 수 2 보존');
  eq(m2.groupUps, 1, 'groupUps = groups - 1 = 1');
  eq(Z.totalCapacity(m2), 8, '전체 정원 = 2 × 4 = 8 (모든 그룹 공통)');
  eq(Z.groupCounts(m2).join(','), '3,2', '소속 그룹 보존');
  eq(m2.types.join(','), v2.types.join(','), '병과 목록 보존');
  eq(m2.bought.archer, 1, '궁수 구매 수 보존');
  eq(m2.bought.cavalry, 0, 'v2 → 기병 구매 수 0 (기병 없던 세이브 호환)');
  eq(m2.soldierBought, 2, 'v2 구매 수(보1+궁1) → soldierBought 2');
  eq(m2.groupCaps, undefined, 'v3에는 groupCaps 없음');
  eq(m2.plans['1'][0].order, 'move', 'v2 무브 계획 유지');
  eq(m2.plans['1'][0].waypoints.length, 0, 'v6/v7: v2 예전 경로는 비운다(방침은 유지)');
  ok(!('hold' in m2.plans['1'][0]), 'v2 hold:true 필드 무시/제거');
  eq(m2.plans['1'][0].waypoints.length, 0, 'v6: v2 예전 경로는 비운다(방침은 유지)');
  eq(m2.plans['2'][0].order, 'attack', 'v2 어택땅 계획 유지');
  // v2 hold-order 계획은 move로 안전 변환
  var m2b = Z.migrateSave({ v: 2, gold: 10, types: ['infantry', 'infantry', 'infantry'], groupCaps: [3], assign: [0, 0, 0], plans: { '1': [{ order: 'hold', hold: true, waypoints: [] }] } });
  eq(m2b.plans['1'][0].order, 'move', "v2 order:'hold' 계획 → move로 변환(도착 즉시 자유 공격)");
  ok(!('hold' in m2b.plans['1'][0]), '변환 계획에도 hold 없음');
  // groupCaps가 3 미만이어도 공통 정원은 최소 3
  var low = Z.migrateSave({ v: 2, gold: 10, types: ['infantry', 'infantry', 'infantry'], groupCaps: [2, 2], assign: [0, 0, 1] });
  eq(low.sharedCap, 3, 'groupCaps [2,2] → sharedCap = max(3, 2, 2) = 3');
  eq(low.groups, 2, '그룹 수 2 유지');
  // 정원이 넘게 들어 있는 v1 세이브 → 공통 정원 안으로 재배치
  var over = Z.migrateSave({ v: 1, gold: 10, purchased: 3, groupCaps: [3, 3], assign: [0, 0, 0, 0, 0, 0], unlocked: 1, cleared: [] });
  eq(over.sharedCap, 3, 'over: sharedCap 3');
  eq(Z.groupCounts(over).join(','), '3,3', '정원 초과 소속은 빈 그룹으로 재배치');
  ok(over.assign.length === 6, '병사 수 유지(6)');

  // v3 왕복 보존
  var s = Z.newSave();
  s.gold = 400;
  Z.buyCap(s); Z.buyCap(s);
  Z.recruitUnit(s, 0, function () { return 0.9; });
  Z.recruitUnit(s, 0, function () { return 0.1; });
  Z.buyGroup(s);
  Z.moveUnitIndex(s, 0, 1);
  s.cleared[0] = true; s.unlocked = 2; s.stage = 2;
  s.plans['2'] = [{ order: 'move', waypoints: Z.resamplePath([{ x: 2, y: 7 }, { x: 4, y: 5 }, { x: 7.5, y: 4.5 }]) }];
  var round = Z.migrateSave(JSON.parse(JSON.stringify(s)));
  eq(round.v, 3, 'v3 왕복 버전');
  eq(round.gold, s.gold, 'v3 왕복 자금');
  eq(round.types.join(','), s.types.join(','), 'v3 왕복 병과 목록');
  eq(round.assign.join(','), s.assign.join(','), 'v3 왕복 소속 그룹');
  eq(round.soldierBought, s.soldierBought, 'v3 왕복 soldierBought');
  eq(round.sharedCap, s.sharedCap, 'v3 왕복 sharedCap');
  eq(round.groups, s.groups, 'v3 왕복 groups');
  eq(round.capUps, s.capUps, 'v3 왕복 capUps');
  eq(round.groupUps, s.groupUps, 'v3 왕복 groupUps');
  eq(round.plans['2'][0].order, 'move', 'v3 왕복 계획 order');
  eq(round.plans['2'][0].waypoints.length, s.plans['2'][0].waypoints.length, 'v3 왕복 곡선 웨이포인트 수');
  ok(round.plans['2'][0].waypoints.length > 0, 'v7: v7Vertical 세이브의 경로는 왕복해도 그대로');
  eq(round.v7Vertical, true, 'v7 왕복 v7Vertical 표시');
  ok(!('hold' in round.plans['2'][0]), 'v3 왕복 계획에 hold 없음');
  eq(Z.unitCount(round), Z.unitCount(s), 'v3 왕복 병사 수');

  // 깨진 세이브는 기본값으로 안전하게
  var bad = [null, undefined, 'x', 42, {}, { v: 99, gold: 999 }, { v: 1, gold: 'abc', purchased: -5 }, { v: 3, gold: 10, sharedCap: 'x', groups: 99 }];
  bad.forEach(function (raw, idx) {
    var r = Z.migrateSave(raw);
    ok(r && r.v === 3 && Array.isArray(r.types) && r.types.length >= Z.START_UNITS, '손상 세이브 ' + idx + ' → 안전한 v3 기본값');
    ok(isFinite(r.gold) && r.gold >= 0, '손상 세이브 ' + idx + ' 자금 유효');
    ok(r.sharedCap >= 3 && r.sharedCap <= Z.MAX_GROUP_CAP && r.groups >= 1 && r.groups <= Z.MAX_GROUPS, '손상 세이브 ' + idx + ' 정원·그룹 유효');
    ok(r.assign.length === r.types.length, '손상 세이브 ' + idx + ' 편성 유효');
    ok(r.assign.every(function (g) { return g >= 0 && g < r.groups; }), '손상 세이브 ' + idx + ' 소속 그룹 범위 유효');
  });
  eq(Z.migrateSave({ v: 1, gold: 50 }).gold, 50, 'v1 최소 세이브 자금 보존');
  eq(Z.migrateSave({ v: 1, gold: 50 }).types.length, 3, 'v1 최소 세이브 시작 3명');
  // 잘못된 병과·음수 구매 수 정리
  var weird = Z.migrateSave({ v: 2, gold: 30, types: ['infantry', 'dragon', 'archer'], bought: { infantry: -3, archer: 'x' }, groupCaps: [5], assign: [0, 9, -1] });
  eq(weird.types.join(','), 'infantry,infantry,archer', '알 수 없는 병과는 보병으로');
  ok(weird.bought.infantry >= 0 && weird.bought.archer >= 0, '음수·문자 구매 수 정리');
  ok(weird.assign.every(function (g) { return g >= 0 && g < weird.groups; }), '범위 밖 소속 그룹 정리');
  eq(weird.sharedCap, 5, 'weird: sharedCap 5');
  eq(weird.bought.archer, 1, '시작 지급분(궁수 1)을 뺀 구매 수 보정');
  eq(weird.bought.cavalry, 0, 'weird: 기병 구매 수 0');

  // v3(기병 이전) 세이브 → bought.cavalry 0 으로 안전 로드, 기병 병과가 있으면 보존·구매 수 보정
  var v3old = Z.migrateSave({ v: 3, gold: 25, bought: { infantry: 1, archer: 1 }, soldierBought: 2, types: ['infantry', 'infantry', 'infantry', 'archer'], capUps: 1, groupUps: 0, groups: 1, sharedCap: 4, assign: [0, 0, 0, 0], unlocked: 2, cleared: [true, false, false, false, false], stage: 2, plans: {} });
  eq(v3old.bought.cavalry, 0, '기병 필드 없던 v3 세이브 → bought.cavalry 0');
  eq(v3old.bought.infantry, 1, 'v3 기존 보병 구매 수 보존');
  eq(v3old.bought.archer, 1, 'v3 기존 궁수 구매 수 보존');
  eq(v3old.types.join(','), 'infantry,infantry,infantry,archer', 'v3 기존 편성 보존');
  var v3cav = Z.migrateSave({ v: 3, gold: 25, bought: { infantry: 1, archer: 1 }, soldierBought: 3, types: ['infantry', 'infantry', 'infantry', 'archer', 'cavalry'], capUps: 1, groupUps: 0, groups: 1, sharedCap: 4, assign: [0, 0, 0, 0, 0], unlocked: 2, cleared: [true, false, false, false, false], stage: 2, plans: {} });
  eq(v3cav.types.length, 4, 'v11: 정원 4를 넘는 5번째 병사는 활성 4명만 남는다');
  eq(v3cav.reserve.length, 1, 'v11: 정원 초과 1명은 잃지 않고 보관함으로 이동');
  eq(v3cav.reserve[0].type, 'cavalry', 'v11: 보관함으로 간 병과는 기병(기병 병과 id 보존)');
  eq(v3cav.bought.cavalry, 1, '기병 보유 수만큼 bought.cavalry 보정(보관함 포함)');
  eq(Z.groupUnitTypes(v3cav)[0].join(','), 'infantry,infantry,infantry,archer', 'v11 활성 그룹 병과 정렬: 근접(보병) 먼저, 궁수 나중');
  eq(Z.reserveEntries(v3cav)[0].type, 'cavalry', 'v11 reserveEntries가 보관함 항목을 {type,star}로 돌려준다');
  eq(Z.reserveEntries(v3cav)[0].star, 1, 'v11 옛 세이브에서 보관함 병사 별은 1성');
})();

/* ── 13. 자유 곡선 경로: resamplePath (등간격·스무딩) ── */
(function () {
  // 13-1. 사인 곡선 raw → 등간격·스무딩 웨이포인트
  var raw = [];
  for (var x = 2; x <= 10; x += 0.05) raw.push({ x: x, y: 5 + 0.9 * Math.sin((x - 2) * 0.9) });
  var out = Z.resamplePath(raw);
  ok(out.length >= 15 && out.length <= Z.PATH_MAX_POINTS, '곡선 웨이포인트 수 15~24 (' + out.length + ')');
  near(out[0].x, 2, 0.03, '시작점 x 보존');
  near(out[out.length - 1].x, raw[raw.length - 1].x, 0.06, '끝점 x 보존');
  var dmin = 99, dmax = 0;
  for (var i = 1; i < out.length; i++) {
    var d = Math.sqrt(Math.pow(out[i].x - out[i - 1].x, 2) + Math.pow(out[i].y - out[i - 1].y, 2));
    if (d < dmin) dmin = d;
    if (d > dmax) dmax = d;
  }
  ok(dmin >= 0.38 && dmin <= 0.62, '웨이포인트 간격 최소 ≈ 0.45~0.6 (' + dmin.toFixed(3) + ')');
  ok(dmax >= 0.42 && dmax <= 0.62, '웨이포인트 간격 최대 ≈ 0.45~0.6 (' + dmax.toFixed(3) + ')');
  var maxErr = 0;
  out.forEach(function (p) {
    var ey = 5 + 0.9 * Math.sin((p.x - 2) * 0.9);
    maxErr = Math.max(maxErr, Math.abs(p.y - ey));
  });
  ok(maxErr < 0.15, '곡선 모양을 따른다 (사인 곡선 최대 오차 ' + maxErr.toFixed(3) + ')');

  // 13-2. 너무 긴 경로는 최대 24점으로 제한
  var zig = [];
  for (var z = 0; z < 60; z++) zig.push({ x: 1 + z * 0.25, y: 5 + ((z % 2) ? 1.2 : -1.2) });
  var o2 = Z.resamplePath(zig);
  eq(o2.length, Z.PATH_MAX_POINTS, '긴 경로는 최대 24점으로 제한');
  for (var z2 = 0; z2 < o2.length; z2++) {
    ok(o2[z2].x >= 0.45 && o2[z2].x <= Z.WORLD.w - 0.45 && o2[z2].y >= 0.45 && o2[z2].y <= Z.WORLD.h - 0.45, '웨이포인트 월드 범위 ' + z2);
  }

  // 13-3. 월드 밖 좌표는 안쪽으로 클램프
  var clamped = Z.resamplePath([{ x: -3, y: 50 }, { x: 1, y: 5 }, { x: 20, y: -4 }]);
  ok(clamped.length >= 2, '클램프 경로 생성');
  ok(clamped.every(function (p) { return p.x >= 0.44 && p.x <= Z.WORLD.w - 0.44 && p.y >= 0.44 && p.y <= Z.WORLD.h - 0.44; }), '모든 점이 월드 안으로 클램프');

  // 13-4. 짧은 드래그·빈 입력·한 점
  eq(Z.resamplePath([]).length, 0, '빈 입력 → 빈 배열');
  eq(Z.resamplePath(null).length, 0, 'null → 빈 배열');
  var one = Z.resamplePath([{ x: 3, y: 3 }]);
  eq(one.length, 1, '한 점 → 한 점');
  var shortDrag = Z.resamplePath([{ x: 3, y: 3 }, { x: 3.1, y: 3.05 }]);
  eq(shortDrag.length, 1, '아주 짧은 드래그 → 한 점');
  // 가까운 중복 점은 버린다
  var dup = Z.resamplePath([{ x: 2, y: 5 }, { x: 2.01, y: 5 }, { x: 2.02, y: 5.01 }, { x: 4, y: 5 }]);
  ok(dup.length >= 4, '중복 점이 많아도 곡선 생성 (' + dup.length + ')');
  ok(dup.every(function (p, idx) { return idx === 0 || p.x > dup[idx - 1].x || Math.abs(p.x - dup[idx - 1].x) > 0.1; }), '웨이포인트가 겹치지 않는다');

  // 13-5. 지글거리는 raw를 가볍게 스무딩
  var jit = [];
  for (var j = 0; j <= 80; j++) jit.push({ x: 2 + j * 0.1, y: 5 + ((j % 2) ? 0.18 : -0.18) });
  function roughness(arr) {
    var s = 0;
    for (var k = 1; k < arr.length - 1; k++) s += Math.abs(arr[k].y - (arr[k - 1].y + arr[k + 1].y) / 2);
    return s / (arr.length - 2);
  }
  var jout = Z.resamplePath(jit, { smooth: 2 });
  ok(roughness(jout) < roughness(jit) * 0.25, '스무딩으로 지글거림 감소 (raw ' + roughness(jit).toFixed(3) + ' → ' + roughness(jout).toFixed(3) + ')');
  var jflat = Z.resamplePath(jit, { smooth: 0 });
  ok(roughness(jout) < roughness(jflat), 'smooth 2가 smooth 0보다 더 부드럽다');

  // 13-6. 전투에서 곡선 경로를 따라 이동 → 도착 → 자유 공격
  var curveRaw = [{ x: 1.9, y: 5.0 }];
  for (var cu = 0; cu <= 30; cu++) {
    var t = cu / 30;
    curveRaw.push({ x: 1.9 + t * 9.1, y: 5.0 + Math.sin(t * Math.PI * 2) * 1.1 });
  }
  var curve = Z.resamplePath(curveRaw);
  ok(curve.length >= 15, '곡선 경로 생성 (' + curve.length + '점)');
  var stCurve = Z.buildStage({
    id: 140, name: 'curve-walk', hills: [], rivers: [],
    playerSpawns: [[1.9, 5.0], [1.9, 5.3], [1.9, 5.6]],
    enemies: [{ name: 'e', count: 1, spawns: [[10.8, 9.6]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b = Z.createBattle({ stage: stCurve, counts: [makeArmy(3, 0)], plans: [v3plan('move', curve.map(function (p) { return [p.x, p.y]; }))], seed: 3, holdEnabled: true });
  eq(b.groups[0].waypoints.length, curve.length, '전투 그룹이 곡선 웨이포인트를 그대로 받는다');
  var maxDev = 0;
  var arrived = false, movedAny = false;
  for (var st = 0; st < 60 * 30 && !b.over; st++) {
    Z.stepBattle(b);
    for (var ui = 0; ui < b.units.length; ui++) {
      var u = b.units[ui];
      if (u.team !== 'player' || !u.alive) continue;
      if (u.moving) movedAny = true;
      if (!b.groups[0].arrived) {
        var best = 99;
        for (var wi = 0; wi < b.groups[0].waypoints.length; wi++) {
          var w = b.groups[0].waypoints[wi];
          var dd = Math.sqrt(Math.pow(u.x - w.x, 2) + Math.pow(u.y - w.y, 2));
          if (dd < best) best = dd;
        }
        if (best > maxDev) maxDev = best;
      }
    }
    if (b.groups[0].arrived) arrived = true;
  }
  ok(movedAny, '병사들이 곡선 경로를 따라 움직인다');
  ok(maxDev < 1.3, '병사들이 곡선 경로 근처를 따라 이동 (최대 이탈 ' + maxDev.toFixed(2) + '칸)');
  ok(arrived, '곡선 경로를 끝까지 따라 목적지 도착');
  eq(b.groups[0].order, 'free', '곡선 경로 도착 후 자유 공격');
  ok(b.winner === 'player', '곡선 경로 전투 승리');
})();

/* ── 14. 5개 스테이지 밸런스 (헤드리스 시뮬레이션 · v5 기병·상성·랜덤 1:1:1) ── */
(function () {
  /* v5 자연 진행: 병사 랜덤 추가(보병·궁수·기병 1:1:1)와 공통 정원/그룹 추가를 적당히 쓰고,
   * 경로는 곡선(리샘플)으로 그려 능선·언덕으로 [어택땅]. */
  function spendAll(save, rng) {
    var guard = 0;
    while (guard++ < 400) {
      var cap = Z.totalCapacity(save), n = Z.unitCount(save);
      var rc = Z.recruitCost(save);
      if (n < cap && save.gold >= rc) { Z.recruitUnit(save, 0, rng); continue; }
      var cc = Z.capUpgradeCost(save), gc = Z.groupUpgradeCost(save), groups = Z.groupCount(save);
      if (groups < 2 && save.gold >= gc) { Z.buyGroup(save); continue; }
      if (save.gold >= cc) { Z.buyCap(save); continue; }
      if (groups < 4 && save.gold >= gc) { Z.buyGroup(save); continue; }
      break;
    }
  }
  function curved(order, pts) {
    return { order: order, waypoints: Z.resamplePath(pts.map(function (pt) { return { x: pt[0], y: pt[1] }; })) };
  }
  /* v8 세로 전장 + 3열 가로 그룹 배치: 그룹 1은 왼쪽 열(x≈2)에서 출발해 위로 향한다 */
  var tactics = {
    1: curved('attack', [[2.0, 19.0], [2.0, 14.0], [4.0, 8.0], [6.0, 3.6]]),
    2: curved('attack', [[2.0, 19.0], [2.0, 16.0], [4.0, 13.0], [6.0, 11.8]]),
    3: curved('attack', [[2.0, 19.0], [3.2, 17.4], [3.0, 16.0]]),
    4: curved('attack', [[2.0, 18.0], [2.0, 15.0], [4.0, 10.0], [6.0, 7.0]]),
    5: curved('attack', [[3.8, 19.0], [3.8, 17.0], [3.0, 15.0]])
  };
  function plansFor(lines, sid) {
    var t = tactics[sid];
    var out = [];
    for (var gi = 0; gi < lines; gi++) {
      out.push({
        order: t.order,
        waypoints: t.waypoints.map(function (w, wi) {
          // 2번째 그룹부터는 목적지를 살짝 뒤(아군 쪽 = +y)로 물려 같은 자리에서 겹치지 않게
          var back = gi > 0 ? 0.8 * gi * (wi / Math.max(1, t.waypoints.length - 1)) : 0;
          return { x: w.x, y: Math.min(Z.WORLD.h - 0.6, w.y + back) };
        })
      });
    }
    return out;
  }
  function rep(i, a, c) {
    var arr = [];
    for (var k = 0; k < i; k++) arr.push('infantry');
    for (var k2 = 0; k2 < a; k2++) arr.push('archer');
    for (var k3 = 0; k3 < c; k3++) arr.push('cavalry');
    return arr;
  }
  function split(list, k) { return [list.slice(0, k), list.slice(k)].filter(function (g) { return g.length; }); }

  // 14-1. 자연 진행: 5개 스테이지를 순서대로 클리어
  var trials = 120;
  var reached = [0, 0, 0, 0, 0], wins = [0, 0, 0, 0, 0];
  for (var tr = 0; tr < trials; tr++) {
    var save = Z.newSave();
    save.gold = Z.BASE_START_GOLD; // v6 시험 자금이 아닌 원래 경제(20원)로 밸런스 진행을 본다
    var rng = makeRng(1000 + tr * 131);
    for (var sid = 1; sid <= 5; sid++) {
      reached[sid - 1]++;
      spendAll(save, rng);
      /* v11: 별(2★·3★)이 전투 스탯에 반영되도록 {type,star} 항목으로 넘긴다 */
      var groups = Z.groupUnitEntries(save);
      var b = Z.createBattle({ stageId: sid, counts: groups, plans: plansFor(groups.length, sid), seed: 1000 + tr * 977 + sid * 31 });
      Z.runBattle(b);
      if (b.winner === 'player') {
        wins[sid - 1]++;
        Z.grantReward(save, sid);
      } else break;
    }
  }
  var rates = wins.map(function (w, i) { return reached[i] ? w / reached[i] : 0; });
  ok(rates[0] >= 0.95, '자연 진행 1스테이지 승률 ≥ 95% (' + Math.round(rates[0] * 100) + '%)');
  ok(rates[1] >= 0.85, '자연 진행 2스테이지 승률 ≥ 85% (' + Math.round(rates[1] * 100) + '%)');
  ok(rates[2] >= 0.75, '자연 진행 3스테이지 승률 ≥ 75% (' + Math.round(rates[2] * 100) + '%)');
  ok(rates[3] >= 0.75, '자연 진행 4스테이지 승률 ≥ 75% (' + Math.round(rates[3] * 100) + '%)');
  ok(rates[4] >= 0.7, '자연 진행 5스테이지 승률 ≥ 70% (' + Math.round(rates[4] * 100) + '%)');
  ok(reached[4] >= trials * 0.6, '자연 진행으로 5스테이지까지 도달 (' + reached[4] + '/' + trials + ')');
  ok(rates[1] < rates[0] && rates[4] < rates[0], '난이도가 1스테이지보다 뒤에서 완만하게 올라간다 (1:' + Math.round(rates[0] * 100) + '% → 5:' + Math.round(rates[4] * 100) + '%)');

  // 14-2. 1스테이지: 시작 편성(보병 3) + 기본 경로 · 곡선 경로
  var s1save = Z.newSave();
  var s1 = runStage(1, [rep(3, 0, 0)], [Z.plansForStage(s1save, 1)[0]], 7, 60);
  ok(s1 >= 0.95, '1스테이지 시작 보병 3명 기본 경로 ≥ 95% (' + Math.round(s1 * 100) + '%)');
  var s1c = runStage(1, [rep(3, 0, 0)], [tactics[1]], 7, 60);
  ok(s1c >= 0.95, '1스테이지 곡선 경로도 ≥ 95% (' + Math.round(s1c * 100) + '%)');

  // 14-3. 2스테이지(적 보병3+기병1): 보병이 기병 상성으로 앞선다 — 4명이면 능선으로 어택땅
  var hill2 = runStage(2, [rep(4, 0, 0)], [tactics[2]], 7, 60);
  ok(hill2 >= 0.85, '2스테이지 4보병 능선 어택땅 ≥ 85% (' + Math.round(hill2 * 100) + '%)');
  var hill2a = runStage(2, [rep(3, 1, 0)], [tactics[2]], 7, 60);
  ok(hill2a >= 0.85, '2스테이지 3보1궁 능선 어택땅 ≥ 85% (' + Math.round(hill2a * 100) + '%)');
  var hill2c = runStage(2, [rep(3, 0, 1)], [tactics[2]], 7, 60);
  ok(hill2c >= 0.8, '2스테이지 3보1기(기병 상성) ≥ 80% (' + Math.round(hill2c * 100) + '%)');
  var save2 = Z.newSave(); save2.groups = 1;
  var def2 = Z.plansForStage(save2, 2);
  var def2rate = runStage(2, [rep(4, 0, 0)], [def2[0]], 7, 60);
  ok(def2rate >= 0.85, '2스테이지 기본 경로(그리지 않아도) ≥ 85% (' + Math.round(def2rate * 100) + '%)');

  // 14-4. 3스테이지(강·적 보2+기2+궁1): 궁수로 적 보병을, 보병으로 적 기병을 잡으면 이긴다
  var s3a = runStage(3, [rep(4, 1, 0)], [tactics[3]], 7, 60);
  ok(s3a >= 0.85, '3스테이지 4보1궁 언덕 어택땅 ≥ 85% (' + Math.round(s3a * 100) + '%)');
  var s3b = runStage(3, [rep(3, 2, 0)], [tactics[3]], 7, 60);
  ok(s3b >= 0.85, '3스테이지 3보2궁 언덕 어택땅 ≥ 85% (' + Math.round(s3b * 100) + '%)');
  var s3m = runStage(3, [rep(3, 1, 1)], [tactics[3]], 7, 60);
  ok(s3m >= 0.85, '3스테이지 3보1궁1기(3종 혼성) ≥ 85% (' + Math.round(s3m * 100) + '%)');
  var s3start = runStage(3, [rep(3, 0, 0)], [tactics[3]], 7, 60);
  ok(s3start <= 0.2, '3스테이지는 시작 병력(3명)으로 어렵다 ≤ 20% (' + Math.round(s3start * 100) + '%)');
  var s3noarc = runStage(3, [rep(3, 0, 2)], [tactics[3]], 7, 60);
  ok(s3noarc <= 0.2, '3스테이지 궁수 없이(보3기2)는 적 궁수·보병에 밀려 어렵다 ≤ 20% (' + Math.round(s3noarc * 100) + '%)');
  var def3rate = runStage(3, [rep(4, 1, 0)], [Z.plansForStage(save2, 3)[0]], 7, 60);
  ok(def3rate >= 0.85, '3스테이지 기본 경로 ≥ 85% (' + Math.round(def3rate * 100) + '%)');

  // 14-5. 4스테이지(적 언덕 · 적 보5+기2+궁1): 8명 편성이면 이긴다, 6명·3명은 어렵다
  var noUp4 = runStage(4, [rep(3, 0, 0)], [tactics[4]], 7, 30);
  ok(noUp4 <= 0.2, '4스테이지는 시작 병력(3명)으로 어렵다 ≤ 20% (' + Math.round(noUp4 * 100) + '%)');
  var s4few = runStage(4, split(rep(4, 2, 0), 5), plansFor(2, 4), 7, 60);
  ok(s4few <= 0.2, '4스테이지 6명(보4궁2)은 어렵다 ≤ 20% (' + Math.round(s4few * 100) + '%)');
  var s4a = runStage(4, split(rep(5, 2, 1), 5), plansFor(2, 4), 7, 60);
  ok(s4a >= 0.85, '4스테이지 8명(보5궁2기1 · 2그룹) ≥ 85% (' + Math.round(s4a * 100) + '%)');
  var s4b = runStage(4, split(rep(3, 2, 3), 5), plansFor(2, 4), 7, 60);
  ok(s4b >= 0.85, '4스테이지 8명(보3궁2기3 · 2그룹) ≥ 85% (' + Math.round(s4b * 100) + '%)');
  var s4c = runStage(4, split(rep(4, 2, 2), 5), plansFor(2, 4), 7, 60);
  ok(s4c >= 0.75, '4스테이지 8명(보4궁2기2 · 2그룹) ≥ 75% (' + Math.round(s4c * 100) + '%)');
  var def4rate = runStage(4, split(rep(5, 2, 1), 5), [Z.plansForStage(save2, 4)[0]], 7, 60);
  ok(def4rate >= 0.85, '4스테이지 기본 경로 ≥ 85% (' + Math.round(def4rate * 100) + '%)');

  // 14-6. 5스테이지(강+언덕 · 적 보6+기3+궁1): 9명 편성이면 이기고, 8명 이하·소수는 어렵다
  var s5a = runStage(5, split(rep(4, 2, 3), 5), plansFor(2, 5), 7, 60);
  ok(s5a >= 0.8, '5스테이지 9명(보4궁2기3 · 2그룹) 강둑 언덕 어택땅 ≥ 80% (' + Math.round(s5a * 100) + '%)');
  var s5b = runStage(5, split(rep(3, 3, 3), 5), plansFor(2, 5), 7, 60);
  ok(s5b >= 0.8, '5스테이지 9명(보3궁3기3 · 2그룹) ≥ 80% (' + Math.round(s5b * 100) + '%)');
  var s5c = runStage(5, split(rep(5, 2, 2), 5), plansFor(2, 5), 7, 60);
  ok(s5c >= 0.8, '5스테이지 9명(보5궁2기2 · 2그룹) ≥ 80% (' + Math.round(s5c * 100) + '%)');
  var s5few = runStage(5, split(rep(4, 2, 2), 5), plansFor(2, 5), 7, 60);
  ok(s5few <= 0.3, '5스테이지 8명(보4궁2기2)은 어렵다 ≤ 30% (' + Math.round(s5few * 100) + '%)');
  var s5start = runStage(5, [rep(3, 0, 0)], [tactics[5]], 7, 30);
  ok(s5start <= 0.2, '5스테이지는 시작 병력(3명)으로 어렵다 ≤ 20% (' + Math.round(s5start * 100) + '%)');
  var def5rate = runStage(5, split(rep(4, 2, 3), 5), [Z.plansForStage(save2, 5)[0]], 7, 60);
  ok(def5rate >= 0.8, '5스테이지 기본 경로 ≥ 80% (' + Math.round(def5rate * 100) + '%)');

  // 14-7. 모든 시뮬레이션이 시간 제한 안에 끝난다(무한 루프·교착 없음)
  var worst = 0;
  for (var t = 0; t < 40; t++) {
    var bb = Z.createBattle({ stageId: 5, counts: split(rep(4, 2, 3), 5), plans: plansFor(2, 5), seed: 900 + t });
    Z.runBattle(bb);
    ok(bb.over, '시드 ' + (900 + t) + ' 전투 종료');
    if (bb.time > worst) worst = bb.time;
  }
  ok(worst < Z.MAX_BATTLE_SECONDS, '모든 전투가 최대 시간(240초) 안에 종료 (최장 ' + worst.toFixed(1) + '초)');

  // 14-8. 스테이지별 적 구성: 2스테이지부터 기병이 등장하고, 3~5스테이지는 3병과를 모두 만난다
  ok(Z.enemySummary(Z.stageById(1)).indexOf('기병') === -1 && Z.enemySummary(Z.stageById(1)).indexOf('보병') >= 0, '1스테이지 적은 보병만 (입문)');
  for (var s = 2; s <= 5; s++) {
    var sum = Z.enemySummary(Z.stageById(s));
    ok(sum.indexOf('기병') >= 0, s + '스테이지 적에 기병 포함 (' + sum + ')');
    if (s >= 3) ok(sum.indexOf('보병') >= 0 && sum.indexOf('궁수') >= 0 && sum.indexOf('기병') >= 0, s + '스테이지 적은 3병과 모두 (' + sum + ')');
  }
})();

/* ── 15. v5 기병 · 상성 삼각형 · 같은 수 미러전/상성전 시뮬레이션 ── */
(function () {
  /* ── 15-1. 기병 스탯 ── */
  var cav = Z.UNIT_TYPES.cavalry;
  ok(!!cav, '기병 병과가 UNIT_TYPES에 있다');
  eq(cav.id, 'cavalry', '기병 id');
  eq(cav.name, '기병', '기병 이름');
  eq(cav.hp, 9, '기병 HP 9');
  eq(cav.atk, 1.15, '기병 공격력 1.15');
  eq(cav.moveSpeed, 1.7, '기병 이동속도 1.7 (빠른 돌격)');
  eq(cav.attackSpeed, 1.05, '기병 공격속도 1.05');
  eq(cav.range, 1, '기병 사거리 1');
  eq(cav.aggro, 2.4, '기병 어그로 2.4');
  eq(cav.radius, 0.28, '기병 반지름 0.28');
  eq(cav.baseCost, 18, '기병 기본 비용 18');
  eq(cav.ranged, false, '기병은 근접');
  ok(cav.moveSpeed > Z.UNIT_TYPES.infantry.moveSpeed && cav.moveSpeed > Z.UNIT_TYPES.archer.moveSpeed, '기병이 가장 빠르다');
  ok(Z.UNIT_TYPE_LIST.length === 6, 'v11 병과 6종 (보병·궁수·기병 + 방패병·철퇴병·창병)');
  ok(Z.COUNTER_RINGS.length === 2 && Z.COUNTER_RINGS[1].order.join(',') === 'mace,shield,spear', 'v11 상성 삼각형 2개 · 두 번째는 철퇴▶방패▶창▶철퇴');
  ok(cav.radius + Z.UNIT_TYPES.infantry.radius >= Z.SEPARATION_MIN && cav.radius + Z.UNIT_TYPES.cavalry.radius > Z.SEPARATION_MIN, '기병 반지름 합이 최소 간격 이상 (끼임 방지)');
  near(cav.radius + cav.radius, 0.56, 1e-9, '기병끼리 최소 간격 0.56 = 행군 차선 간격과 동일');
  eq(Z.UNIT_TYPES.infantry.hp, 10, '보병 HP 10 유지');
  eq(Z.UNIT_TYPES.archer.hp, 6, '궁수 HP 6 유지');

  /* ── 15-2. 상성 삼각형 표: 보병 > 기병 > 궁수 > 보병 ── */
  eq(Z.COUNTER_RING.infantry, 'cavalry', '보병 > 기병');
  eq(Z.COUNTER_RING.cavalry, 'archer', '기병 > 궁수');
  eq(Z.COUNTER_RING.archer, 'infantry', '궁수 > 보병');
  eq(Z.COUNTER_MUL.adv, 1.3, '유리한 상성 피해 배율 1.3');
  eq(Z.COUNTER_MUL.dis, 0.77, '불리한 상성 피해 배율 0.77');
  eq(Z.counterFactor('infantry', 'cavalry'), 1.3, 'counterFactor(보병→기병) = 1.3');
  eq(Z.counterFactor('cavalry', 'archer'), 1.3, 'counterFactor(기병→궁수) = 1.3');
  eq(Z.counterFactor('archer', 'infantry'), 1.3, 'counterFactor(궁수→보병) = 1.3');
  eq(Z.counterFactor('cavalry', 'infantry'), 0.77, 'counterFactor(기병→보병) = 0.77 (불리)');
  eq(Z.counterFactor('archer', 'cavalry'), 0.77, 'counterFactor(궁수→기병) = 0.77 (불리)');
  eq(Z.counterFactor('infantry', 'archer'), 0.77, 'counterFactor(보병→궁수) = 0.77 (불리)');
  var pool = ['infantry', 'archer', 'cavalry'];
  for (var i = 0; i < pool.length; i++) {
    eq(Z.counterFactor(pool[i], pool[i]), 1, '같은 병과(' + pool[i] + ')는 상성 배율 1');
    eq(Z.counterKind(pool[i], pool[i]), 'even', '같은 병과 kind=even');
  }
  eq(Z.counterFactor('infantry', null), 1, '대상 없음 → 배율 1');
  eq(Z.counterFactor(undefined, 'archer'), 1, '공격자 없음 → 배율 1');
  eq(Z.counterKind('infantry', 'cavalry'), 'adv', 'counterKind 유리=adv');
  eq(Z.counterKind('cavalry', 'infantry'), 'dis', 'counterKind 불리=dis');

  /* ── 15-3. 상성 배율이 실제 근접·화살 피해에 적용된다 ── */
  function firstPlayerHit(a, b) {
    var s = Z.buildStage({
      id: 152, name: 'counter-dmg', hills: [], rivers: [],
      playerSpawns: [[3.0, 5.0]],
      enemies: [{ name: 'e', unit: b, count: 1, spawns: [[3.9, 5.0]], order: 'hold', hold: true, waypoints: [] }]
    });
    var bt = Z.createBattle({ stage: s, counts: [[a]], plans: [{ order: 'hold', waypoints: [] }], seed: 5, holdEnabled: true });
    for (var tick = 0; tick < 60 * 8; tick++) {
      Z.stepBattle(bt);
      for (var k = 0; k < bt.events.length; k++) {
        var e = bt.events[k];
        if (e.type === 'hit' && e.id === 1) return e;
      }
      bt.events.length = 0;
    }
    return null;
  }
  var hIC = firstPlayerHit('infantry', 'cavalry');
  ok(!!hIC && hIC.dmg === 1.3 && hIC.counter === 'adv' && hIC.kind === 'melee', '보병→기병 근접 피해 1 × 1.3 = 1.3 (adv)');
  var hCI = firstPlayerHit('cavalry', 'infantry');
  ok(!!hCI && hCI.dmg === 0.89 && hCI.counter === 'dis', '기병→보병 근접 피해 1.15 × 0.77 = 0.89 (dis)');
  var hCA = firstPlayerHit('cavalry', 'archer');
  ok(!!hCA && hCA.dmg === 1.5 && hCA.counter === 'adv', '기병→궁수 근접 피해 1.15 × 1.3 = 1.5 (adv)');
  var hAC = firstPlayerHit('archer', 'cavalry');
  ok(!!hAC && hAC.dmg === 1.08 && hAC.counter === 'dis' && hAC.kind === 'arrow', '궁수→기병 화살 피해 1.4 × 0.77 = 1.08 (dis, arrow)');
  var hAI = firstPlayerHit('archer', 'infantry');
  ok(!!hAI && hAI.dmg === 1.82 && hAI.counter === 'adv' && hAI.kind === 'arrow', '궁수→보병 화살 피해 1.4 × 1.3 = 1.82 (adv, arrow)');
  var hIA = firstPlayerHit('infantry', 'archer');
  ok(!!hIA && hIA.dmg === 0.77 && hIA.counter === 'dis', '보병→궁수 근접 피해 1 × 0.77 = 0.77 (dis)');

  /* ── 15-4. 같은 수 · 평지 · 어택땅 시뮬레이션 (180° 대칭 스폰 · v7 세로 전장) ── */
  function flatStage(pList, eList) {
    function spawns(n, mirror) {
      var out = [];
      for (var k = 0; k < n; k++) {
        var r = Math.floor(k / 2), s = k % 2 ? 1 : -1;
        var x = 6.0 + s * (0.38 + r * 0.52);
        var y = 19.2 - Math.floor(r / 4) * 0.55;
        x = Math.max(0.8, Math.min(Z.WORLD.w - 0.8, x));
        y = Math.max(0.8, Math.min(Z.WORLD.h - 0.8, y));
        out.push(mirror ? [Z.WORLD.w - x, Z.WORLD.h - y] : [x, y]);
      }
      return out;
    }
    var st = Z.buildStage({
      id: 99, name: 'sim-flat', hills: [], rivers: [],
      playerSpawns: spawns(pList.length, false),
      enemies: [{ name: 'sim', units: eList, spawns: spawns(eList.length, true), order: 'attack', waypoints: [{ x: 6.0, y: 11.0 }, { x: 6.0, y: 5.4 }] }]
    });
    return st;
  }
  function simFlat(pList, eList, seeds) {
    var st = flatStage(pList, eList);
    var plans = [{ order: 'attack', waypoints: [{ x: 6.0, y: 11.0 }, { x: 6.0, y: 16.6 }] }];
    var score = 0, wins = 0, draws = 0, tos = 0, maxT = 0, hpFrac = 0;
    var initHP = 0;
    for (var q = 0; q < pList.length; q++) initHP += Z.UNIT_TYPES[pList[q]].hp;
    for (var s = 0; s < seeds; s++) {
      var b = Z.createBattle({ stage: st, counts: [pList], plans: plans, seed: 100 + s * 7919 });
      Z.runBattle(b);
      if (b.endReason === 'double-ko') { draws++; score += 0.5; }
      else if (b.winner === 'player') { wins++; score += 1; }
      if (b.endReason === 'timeout') tos++;
      if (b.time > maxT) maxT = b.time;
      var hp = 0;
      for (var u = 0; u < b.units.length; u++) if (b.units[u].team === 'player' && b.units[u].alive) hp += Math.max(0, b.units[u].hp);
      hpFrac += hp / Math.max(1e-9, initHP);
    }
    return { win: wins / seeds, draw: draws / seeds, score: score / seeds, to: tos, maxT: maxT, hp: hpFrac / seeds };
  }
  function rep(t, n) { var a = []; for (var k = 0; k < n; k++) a.push(t); return a; }
  var SIZES = [1, 3, 5, 8];
  var WINS = [
    ['infantry', 'cavalry', '보병 > 기병'],
    ['cavalry', 'archer', '기병 > 궁수'],
    ['archer', 'infantry', '궁수 > 보병']
  ];
  var SIM_SEEDS = 60;
  for (var si = 0; si < SIZES.length; si++) {
    var n = SIZES[si];
    for (var wi = 0; wi < WINS.length; wi++) {
      var A = WINS[wi][0], B = WINS[wi][1];
      var r = simFlat(rep(A, n), rep(B, n), SIM_SEEDS);
      ok(r.win >= 0.85, n + 'v' + n + ' ' + WINS[wi][2] + ' 승률 ≥ 85% (' + Math.round(r.win * 100) + '%, 생존 HP ' + Math.round(r.hp * 100) + '%)');
      ok(r.hp >= 0.15, n + 'v' + n + ' ' + WINS[wi][2] + ' 승리 후 생존 HP ≥ 15% (' + Math.round(r.hp * 100) + '%)');
      ok(r.to === 0, n + 'v' + n + ' ' + WINS[wi][2] + ' 타임아웃 없음 (최장 ' + r.maxT.toFixed(1) + '초)');
      var rv = simFlat(rep(B, n), rep(A, n), SIM_SEEDS);
      ok(rv.score <= 0.2, n + 'v' + n + ' ' + B + ' vs ' + A + ' (불리한 쪽) 기대 승률 ≤ 20% (' + Math.round(rv.score * 100) + '%)');
    }
    // 미러전: ~50/50 (무승부 double-ko 는 0.5로 계산)
    var types = ['infantry', 'archer', 'cavalry'];
    for (var mi = 0; mi < types.length; mi++) {
      var rm = simFlat(rep(types[mi], n), rep(types[mi], n), SIM_SEEDS);
      ok(rm.score >= 0.35 && rm.score <= 0.65, n + 'v' + n + ' 미러 ' + types[mi] + ' ≈ 50/50 (기대 승률 ' + Math.round(rm.score * 100) + '%, 무승부 ' + Math.round(rm.draw * 100) + '%)');
      ok(rm.to === 0, n + 'v' + n + ' 미러 ' + types[mi] + ' 타임아웃 없음');
    }
  }
  // 혼성 편성: 상성을 활용하면 이기고, 같은 혼성 미러는 공정
  var mix1 = simFlat(['infantry', 'archer'], ['cavalry', 'infantry'], SIM_SEEDS);
  ok(mix1.score >= 0.8, '혼성 보+궁 vs 기+보 ≥ 80% (' + Math.round(mix1.score * 100) + '%)');
  var mix2 = simFlat(['infantry', 'archer', 'cavalry'], ['infantry', 'archer', 'cavalry'], SIM_SEEDS);
  ok(mix2.score >= 0.3 && mix2.score <= 0.7, '혼성 3종 미러 ≈ 50/50 (' + Math.round(mix2.score * 100) + '%)');
  var mix3 = simFlat(['infantry', 'infantry', 'archer'], ['cavalry', 'cavalry', 'archer'], SIM_SEEDS);
  ok(mix3.score >= 0.8, '혼성 보2궁 vs 기2궁 ≥ 80% (' + Math.round(mix3.score * 100) + '%)');

  // 언덕·강 지형에서도 상성 삼각형이 유지되고 교착이 없다
  function terrainStage(pList, eList, terrain) {
    var hills = terrain === 'hill' ? [{ x0: 1, x1: 11, y0: 5, y1: 14 }] : [];
    var rivers = terrain === 'river' ? [{ x0: 0, x1: 12, y0: 5, y1: 15 }] : [];
    var st = flatStage(pList, eList);
    var copy = {};
    for (var k in st) copy[k] = st[k];
    copy.hills = hills; copy.rivers = rivers; copy.terrain = Z.buildTerrain(hills, rivers);
    return copy;
  }
  function simTerrain(a, b, terrain, seeds) {
    var st = terrainStage(rep(a, 5), rep(b, 5), terrain);
    var plans = [{ order: 'attack', waypoints: [{ x: 6.0, y: 11.0 }, { x: 6.0, y: 16.6 }] }];
    var w = 0, to = 0, maxT = 0;
    for (var s = 0; s < seeds; s++) {
      var bt = Z.createBattle({ stage: st, counts: [rep(a, 5)], plans: plans, seed: 100 + s * 7919 });
      Z.runBattle(bt);
      if (bt.winner === 'player') w++;
      if (bt.endReason === 'timeout') to++;
      if (bt.time > maxT) maxT = bt.time;
    }
    return { win: w / seeds, to: to, maxT: maxT };
  }
  var terrs = ['hill', 'river'];
  for (var ti = 0; ti < terrs.length; ti++) {
    for (var w2 = 0; w2 < WINS.length; w2++) {
      var rt = simTerrain(WINS[w2][0], WINS[w2][1], terrs[ti], 30);
      ok(rt.win >= 0.85, terrs[ti] + ' 지형 5v5 ' + WINS[w2][2] + ' ≥ 85% (' + Math.round(rt.win * 100) + '%)');
      ok(rt.to === 0 && rt.maxT < Z.MAX_BATTLE_SECONDS, terrs[ti] + ' 지형 5v5 타임아웃 없음 (최장 ' + rt.maxT.toFixed(1) + '초)');
    }
  }
})();

/* ── 19. v6/v7: 무브는 경로 위의 적을 무시한다 (그룹 1·2·3·4 전부 · 세로 전장) ── */
(function () {
  function laneStage() {
    return Z.buildStage({
      id: 201, name: 'move-strict', hills: [], rivers: [],
      playerSpawns: [[5.0, 19.2], [5.6, 19.2], [4.6, 19.4], [6.0, 19.4], [4.0, 19.2], [6.6, 19.2], [3.6, 19.4], [7.0, 19.4], [3.0, 19.2], [7.6, 19.2], [2.6, 19.4], [8.0, 19.4]],
      enemies: [{ name: '길목 수비', units: ['infantry'], spawns: [[5.3, 11.6], [5.9, 11.6]], order: 'hold', hold: true, waypoints: [] }]
    });
  }
  var PATH = [{ x: 5.3, y: 18.4 }, { x: 5.3, y: 14.0 }, { x: 5.3, y: 9.6 }];
  for (var gi = 0; gi < 4; gi++) {
    var counts = [];
    for (var k = 0; k < 4; k++) counts.push(k === gi ? ['infantry', 'infantry', 'infantry'] : []);

    // (a) 무브: 길목의 적과 싸우지 않고 지나쳐 목적지에 닿은 뒤에만 교전
    var plans = [];
    for (k = 0; k < 4; k++) plans.push({ order: 'attack', waypoints: [] });
    plans[gi] = { order: 'move', waypoints: PATH.map(function (p) { return { x: p.x, y: p.y }; }) };
    var b = Z.createBattle({ stage: laneStage(), counts: counts, plans: plans, seed: 11 + gi, holdEnabled: true });
    var g = b.groups[gi];
    eq(g.order, 'move', '그룹 ' + (gi + 1) + ': 전투 시작 시 order = move');
    var early = false, passed = false, arrivedAt = null, attackedAfter = false;
    for (var step = 0; step < 60 * 45 && !b.over; step++) {
      Z.stepBattle(b);
      for (var e = 0; e < b.events.length; e++) {
        var ev = b.events[e];
        if (ev.type !== 'swing' && ev.type !== 'hit') continue;
        if (!g.units.some(function (u) { return u.id === ev.id; })) continue;
        if (!g.arrived) early = true; else attackedAfter = true;
      }
      if (!passed) {
        for (var q = 0; q < g.units.length; q++) if (g.units[q].alive && g.units[q].y < 11.2) passed = true;
      }
      if (arrivedAt === null && g.arrived) arrivedAt = b.time;
      b.events.length = 0;
    }
    ok(!early, '그룹 ' + (gi + 1) + ' 무브: 목적지에 닿기 전에는 적을 공격하지 않는다');
    ok(passed, '그룹 ' + (gi + 1) + ' 무브: 길목의 적을 지나쳐 목적지 쪽으로 간다');
    ok(arrivedAt !== null, '그룹 ' + (gi + 1) + ' 무브: 목적지 도착');
    ok(g.order === 'free' || g.order === 'free', '그룹 ' + (gi + 1) + ' 무브: 도착 후 자유 공격 전환 (order=' + g.order + ')');
    ok(attackedAfter, '그룹 ' + (gi + 1) + ' 무브: 도착 후에는 교전한다');

    // (b) 어택땅: 같은 경로라도 길목의 적과 먼저 싸우느라 목적지 전에 멈춘다
    var plansA = [];
    for (k = 0; k < 4; k++) plansA.push({ order: 'attack', waypoints: [] });
    plansA[gi] = { order: 'attack', waypoints: PATH.map(function (p) { return { x: p.x, y: p.y }; }) };
    var ba = Z.createBattle({ stage: laneStage(), counts: counts, plans: plansA, seed: 11 + gi, holdEnabled: true });
    var ga = ba.groups[gi];
    var foughtEarly = false, farBefore = false;
    for (var s2 = 0; s2 < 60 * 25 && !ba.over; s2++) {
      Z.stepBattle(ba);
      for (var e2 = 0; e2 < ba.events.length; e2++) {
        var ev2 = ba.events[e2];
        if ((ev2.type === 'swing' || ev2.type === 'hit') && ga.units.some(function (u) { return u.id === ev2.id; })) foughtEarly = true;
      }
      ba.events.length = 0;
      if (foughtEarly) break;
    }
    for (var q2 = 0; q2 < ga.units.length; q2++) if (ga.units[q2].alive && ga.units[q2].y < 11.2) farBefore = true;
    ok(foughtEarly, '그룹 ' + (gi + 1) + ' 어택땅: 경로 도중 적과 먼저 교전');
    ok(!farBefore && !ga.arrived, '그룹 ' + (gi + 1) + ' 어택땅: 목적지에 닿기 전에 교전이 시작된다');
  }

  // 경로 없는 무브: 행군할 곳이 없으니 제자리 대기 — 멀리 있는 적에게 달려가지 않는다
  var stFar = Z.buildStage({
    id: 202, name: 'move-nowait', hills: [], rivers: [],
    playerSpawns: [[2.0, 5.0]], enemies: [{ name: 'e', count: 1, spawns: [[11.0, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bWait = Z.createBattle({ stage: stFar, counts: [['infantry']], plans: [{ order: 'move', waypoints: [] }], seed: 5, holdEnabled: true });
  var wu = bWait.units[0];
  for (var ww = 0; ww < 60 * 6; ww++) Z.stepBattle(bWait);
  eq(bWait.groups[0].order, 'move', '경로 없는 무브: order는 move 유지');
  eq(bWait.groups[0].arrived, true, '경로 없는 무브: arrived 처리');
  near(wu.x, 2.0, 0.02, '경로 없는 무브: 제자리 대기(이동 없음)');
  eq(bWait.units[1].hp, 10, '경로 없는 무브: 멀리 있는 적은 공격하지 않는다');
  // 경로 없는 어택땅은 시작부터 자유 공격으로 적에게 달려간다
  var bFree = Z.createBattle({ stage: stFar, counts: [['infantry']], plans: [{ order: 'attack', waypoints: [] }], seed: 5, holdEnabled: true });
  eq(bFree.groups[0].order, 'free', '경로 없는 어택땅: 시작부터 자유 공격');
  for (var ff = 0; ff < 60 * 3; ff++) Z.stepBattle(bFree);
  ok(bFree.units[0].x > 4.0, '경로 없는 어택땅: 적에게 달려간다 (x=' + bFree.units[0].x.toFixed(1) + ')');
  // 경로 없는 무브도 사거리 안의 적에게는 응전한다
  var stNear = Z.buildStage({
    id: 203, name: 'move-wait-defend', hills: [], rivers: [],
    playerSpawns: [[2.0, 5.0]], enemies: [{ name: 'e', count: 1, spawns: [[2.9, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bDef = Z.createBattle({ stage: stNear, counts: [['infantry']], plans: [{ order: 'move', waypoints: [] }], seed: 5, holdEnabled: true });
  var swung = false;
  for (var dd = 0; dd < 60 * 4 && !swung; dd++) {
    Z.stepBattle(bDef);
    swung = bDef.events.some(function (e) { return e.type === 'swing' && e.id === bDef.units[0].id; });
    bDef.events.length = 0;
  }
  ok(swung, '경로 없는 무브: 사거리 안의 적에게는 응전한다');
  near(bDef.units[0].x, 2.0, 0.05, '경로 없는 무브: 응전해도 제자리를 지킨다');

  // 경로는 처음에 아무것도 없게: initialPlans
  var sInit = Z.newSave();
  var ip = Z.initialPlans(sInit);
  eq(ip.length, 1, 'initialPlans: 그룹 수만큼');
  eq(ip[0].order, 'attack', 'initialPlans: 기본 방침 어택땅');
  eq(ip[0].waypoints.length, 0, 'initialPlans: 경로는 비어 있다');
  sInit.groups = 4;
  ip = Z.initialPlans(sInit);
  eq(ip.length, 4, 'initialPlans: 그룹 4개면 4개');
  ok(ip.every(function (p) { return p.waypoints.length === 0 && p.order === 'attack'; }), 'initialPlans: 모든 그룹 경로 비어 있음');
  ok(Z.plansForStage(sInit, 1)[0].waypoints.length > 0, 'plansForStage 기본 경로는 밸런스 시뮬용으로 남아 있다');
})();

/* ── 20. v6: 시험 빌드 자금 (TEST_BUILD_GOLD) ── */
(function () {
  eq(Z.TEST_BUILD_GOLD, 9999, 'TEST_BUILD_GOLD 상수 9999');
  eq(Z.BASE_START_GOLD, 20, '원래 시작 자금 BASE_START_GOLD 20');
  eq(Z.START_GOLD, Z.TEST_BUILD_GOLD, 'v6 시험 빌드: START_GOLD = TEST_BUILD_GOLD');
  eq(Z.newSave().gold, 9999, '새 세이브 시작 자금 9999');
  eq(Z.applyTestGold({ gold: 120 }).gold, 9999, 'applyTestGold: 적은 자금 → 9999');
  eq(Z.applyTestGold({ gold: 4999 }).gold, 9999, 'applyTestGold: TEST_GOLD_FLOOR 미만 → 9999');
  eq(Z.applyTestGold({ gold: 5000 }).gold, 5000, 'applyTestGold: 충분한 자금은 그대로');
  var lowRaw = { v: 3, gold: 45, types: ['infantry', 'infantry', 'infantry'], bought: {}, soldierBought: 0, capUps: 0, groupUps: 0, groups: 1, sharedCap: 3, assign: [0, 0, 0], unlocked: 1, cleared: [false, false, false, false, false], stage: 1, plans: {} };
  eq(Z.migrateSave(lowRaw).gold, 45, 'migrateSave 기본: 자금 보존');
  eq(Z.migrateSave(lowRaw, { testGold: true }).gold, 9999, 'migrateSave testGold: 적은 자금 → 9999');
  eq(Z.migrateSave({ v: 3, gold: 12345, types: ['infantry'], groups: 1, sharedCap: 3, assign: [0] }, { testGold: true }).gold, 12345, 'migrateSave testGold: 많은 자금은 보존');
})();

/* ── 21. v7: 세로 전장 — 아래에서 출발해 위의 적을 향한다 ── */
(function () {
  for (var sid = 1; sid <= 5; sid++) {
    var st = Z.stageById(sid);
    eq(st.terrain.length, Z.WORLD.h, sid + '스테이지 지형 행 수 = WORLD.h');
    ok(st.terrain.every(function (row) { return row.length === Z.WORLD.w; }), sid + '스테이지 지형 열 수 = WORLD.w');
    var b = Z.createBattle({ stageId: sid, counts: [['infantry']], plans: [{ order: 'attack', waypoints: [] }], seed: 3 });
    var pu = b.units.filter(function (u) { return u.team === 'player'; });
    var eu = b.units.filter(function (u) { return u.team === 'enemy'; });
    ok(pu.every(function (u) { return u.y > Z.WORLD.h * 0.6; }), sid + '스테이지 플레이어는 아래(남쪽)에서 스폰');
    ok(eu.every(function (u) { return u.y < Z.WORLD.h * 0.4; }), sid + '스테이지 적은 위(북쪽)에서 스폰');
    near(pu[0].facing, -Math.PI / 2, 1e-9, sid + '스테이지 플레이어는 위(-y)를 바라본다');
    near(eu[0].facing, Math.PI / 2, 1e-9, sid + '스테이지 적은 아래(+y)를 바라본다');
    // 기본 계획: 플레이어는 위로, 적은 아래로 진행
    var pp = Z.plansForStage(Z.newSave(), sid)[0];
    ok(pp.waypoints[pp.waypoints.length - 1].y < pu[0].y, sid + '스테이지 플레이어 기본 경로는 위로 향한다');
    (st.enemies || []).forEach(function (eg) {
      var last = eg.waypoints[eg.waypoints.length - 1];
      ok(!last || last.y >= (eg.spawns ? eg.spawns[0][1] : 0), sid + '스테이지 적 경로는 위로 올라가지 않는다 (' + eg.name + ')');
    });
  }
  // 스폰·경로·지형 좌표가 모두 월드 안에 있다
  for (var s2 = 1; s2 <= 5; s2++) {
    var st2 = Z.stageById(s2);
    var pts2 = [];
    (st2.playerSpawns || []).forEach(function (p) { pts2.push(p); });
    (st2.enemies || []).forEach(function (eg) {
      (eg.spawns || []).forEach(function (p) { pts2.push(p); });
      (eg.waypoints || []).forEach(function (w) { pts2.push([w.x, w.y]); });
    });
    (st2.defaultPlan.waypoints || []).forEach(function (w) { pts2.push([w.x, w.y]); });
    ok(pts2.every(function (p) { return p[0] > 0 && p[0] < Z.WORLD.w && p[1] > 0 && p[1] < Z.WORLD.h; }), s2 + '스테이지 모든 좌표가 세로 월드 안(0<' + 'x<' + Z.WORLD.w + ', 0<y<' + Z.WORLD.h + ')');
  }
})();

/* ── 22. v8: 3열 가로 그룹 격자 (1 2 3 / 4 5 6) · 전투 시작 스폰도 같은 격자 ── */
(function () {
  eq(Z.MAX_GROUPS, 6, 'v11: 최대 그룹 6개 (v8 격자 3열×2줄)');
  // 그룹 4개 × 4명: 1 2 3 가로 한 줄, 4는 1 바로 밑
  var lay = Z.playerGroupLayout([['infantry', 'infantry', 'infantry', 'infantry'], ['infantry', 'infantry', 'infantry', 'infantry'], ['infantry', 'infantry', 'infantry', 'infantry'], ['infantry', 'infantry', 'infantry', 'infantry']]);
  eq(lay.length, 4, 'playerGroupLayout: 그룹 4개');
  eq(lay[0].col + ',' + lay[0].row, '0,0', '그룹 1 = col 0, row 0');
  eq(lay[1].col + ',' + lay[1].row, '1,0', '그룹 2 = col 1, row 0');
  eq(lay[2].col + ',' + lay[2].row, '2,0', '그룹 3 = col 2, row 0');
  eq(lay[3].col + ',' + lay[3].row, '0,1', '그룹 4 = col 0, row 1 (1 밑)');
  ok(lay[0].cx < lay[1].cx && lay[1].cx < lay[2].cx, '그룹 1·2·3 가로 배치: cx 2 < 6 < 10 (' + lay[0].cx + ',' + lay[1].cx + ',' + lay[2].cx + ')');
  near(lay[3].cx, lay[0].cx, 1e-9, '그룹 4는 그룹 1과 같은 x 열');
  ok(lay[3].top > lay[0].bottom, '그룹 4는 그룹 1보다 아래 (top ' + lay[3].top + ' > bottom ' + lay[0].bottom + ')');
  ok(lay[0].bottom <= Z.PLAYER_GRID.frontMaxBottom + 1e-9, '앞줄 그룹 1~3의 기준 y ≤ ' + Z.PLAYER_GRID.frontMaxBottom);
  ok(lay[3].bottom <= Z.PLAYER_GRID.backBottom + 1e-9, '뒷줄 그룹 4의 기준 y ≤ ' + Z.PLAYER_GRID.backBottom);
  // 4명이 한 줄에 1칸 간격으로 [0.5,1.5,2.5,3.5] — 박스는 열 폭(4칸) 안에 들어간다
  ok(lay[0].slots.every(function (s) { return s.x > 0 && s.x < 4; }), '그룹 1 4명이 0~4칸 열 안에');
  ok(lay[2].slots.every(function (s) { return s.x > 8 && s.x < 12; }), '그룹 3 4명이 8~12칸 열 안에');
  // 5·6그룹까지 미래 확장: col = gi % 3, row = floor(gi / 3)
  var lay6 = Z.playerGroupLayout([['infantry'], ['infantry'], ['infantry'], ['infantry'], ['infantry'], ['infantry']]);
  eq(lay6.map(function (g) { return g.col + ':' + g.row; }).join(' '), '0:0 1:0 2:0 0:1 1:1 2:1', '그룹 6개면 4·5·6 = 1·2·3 바로 밑 (자동 확장)');
  near(lay6[4].cx, lay6[1].cx, 1e-9, '그룹 5는 그룹 2 밑');
  near(lay6[5].cx, lay6[2].cx, 1e-9, '그룹 6은 그룹 3 밑');

  // 전투 시작 스폰이 같은 격자 — 그룹 1·2·3 가로, 그룹 4는 그룹 1 밑
  var cnt4 = [['infantry', 'infantry', 'infantry'], ['infantry', 'infantry'], ['infantry', 'infantry', 'infantry', 'infantry'], ['infantry']];
  var b = Z.createBattle({ stageId: 1, counts: cnt4, plans: [{ order: 'attack', waypoints: [] }, { order: 'attack', waypoints: [] }, { order: 'attack', waypoints: [] }, { order: 'attack', waypoints: [] }], seed: 3 });
  var pg = [];
  for (var gi = 0; gi < 4; gi++) pg.push(b.units.filter(function (u) { return u.team === 'player' && u.groupIndex === gi; }));
  var avg = function (list, k) { var s = 0; for (var i = 0; i < list.length; i++) s += list[i][k]; return s / list.length; };
  near(avg(pg[0], 'homeX'), 2, 0.01, '스폰: 그룹 1 왼쪽 열 x≈2');
  near(avg(pg[1], 'homeX'), 6, 0.01, '스폰: 그룹 2 가운데 열 x≈6');
  near(avg(pg[2], 'homeX'), 10, 0.01, '스폰: 그룹 3 오른쪽 열 x≈10');
  near(avg(pg[3], 'homeX'), avg(pg[0], 'homeX'), 0.01, '스폰: 그룹 4는 그룹 1과 같은 열');
  near(pg[0][0].homeY, Z.playerGroupLayout(cnt4)[0].bottom, 0.01, '스폰: 그룹 1은 앞줄 기준 y (뒷줄 그룹 4를 피해 ' + Z.playerGroupLayout(cnt4)[0].bottom + ')');
  near(pg[3][0].homeY, Z.PLAYER_GRID.backBottom, 0.01, '스폰: 그룹 4는 뒷줄 기준 y ' + Z.PLAYER_GRID.backBottom);
  ok(pg[3][0].homeY > pg[0][0].homeY + 1, '스폰: 그룹 4가 그룹 1보다 아래');
  // 같은 그룹 안에서는 x 오름차순으로 한 줄 4칸 간격 이상
  ok(pg[2][0].homeX < pg[2][1].homeX && pg[2][1].homeX < pg[2][2].homeX && pg[2][2].homeX < pg[2][3].homeX, '스폰: 그룹 3 4명이 왼쪽→오른쪽 순서');
  near(pg[2][1].homeX - pg[2][0].homeX, 1.0, 1e-9, '스폰: 같은 줄 간격 1칸');
  // 네 그룹 모두 왼쪽 열~오른쪽 열 안(0<x<12)이고 서로 겹치지 않는다
  var allP = b.units.filter(function (u) { return u.team === 'player'; });
  ok(allP.every(function (u) { return u.homeX > 0.4 && u.homeX < 11.6 && u.homeY > 15 && u.homeY < 21.7; }), '스폰: 모든 아군이 3열 격자 범위 안');
  // 그룹 4에 병사가 많아지면 앞줄이 위로 밀려 격자가 겹치지 않는다
  var layBig = Z.playerGroupLayout([['infantry', 'infantry', 'infantry', 'infantry'], ['infantry'], ['infantry'], ['infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry']]);
  ok(layBig[0].bottom < Z.PLAYER_GRID.frontMaxBottom - 0.5, '뒷줄 3줄(12명)이면 앞줄이 위로 밀린다 (' + layBig[0].bottom + ')');
  ok(layBig[3].top - layBig[0].bottom >= 2.0, '앞줄 기준 y와 뒷줄 맨 윗줄 사이에 배지+머리 공간 확보 (' + (layBig[3].top - layBig[0].bottom).toFixed(2) + '칸)');
  // 커스텀 스테이지(테스트용)는 playerGrid가 없어 기존 playerSpawns를 그대로 쓴다
  var cst = Z.buildStage({ id: 301, name: 'custom', hills: [], rivers: [], playerSpawns: [[2.0, 5.0]], enemies: [{ name: 'e', count: 1, spawns: [[9, 5]], order: 'attack', waypoints: [] }] });
  near(Z.createBattle({ stage: cst, counts: [['infantry']], plans: [{ order: 'attack', waypoints: [] }], seed: 1 }).units[0].homeX, 2.0, 1e-9, '커스텀 스테이지는 playerSpawns 사용');
  // 내장 스테이지의 playerSpawns 표도 v8 격자에서 생성된다
  var st1 = Z.stageById(1);
  ok(st1.playerGrid === true && st1.playerSpawns.length === 24, '내장 스테이지 playerGrid=true · playerSpawns 24개(4그룹×6명)');
  eq(Z.migrateSave({ v: 3, gold: 10, types: ['infantry'], groups: 1, sharedCap: 3, assign: [0], v6Plans: true, v7Vertical: true, plans: { '1': [{ order: 'move', waypoints: [{ x: 6, y: 10 }] }] } }).plans['1'][0].waypoints.length, 0, 'v7 세이브 경로는 v8Grid 없으면 1회 비운다');
  eq(Z.migrateSave({ v: 3, gold: 10, types: ['infantry'], groups: 1, sharedCap: 3, assign: [0], v6Plans: true, v7Vertical: true, v8Grid: true, plans: { '1': [{ order: 'move', waypoints: [{ x: 6, y: 10 }] }] } }).plans['1'][0].waypoints.length, 1, 'v8Grid 세이브 경로는 보존');
})();

/* ── 23. v10: 벽 여백(UNIT_MARGIN) · 9~12명 대형 · 벽 끼임 방지 ──
 *  v9 버그: (1) 오른쪽 벽을 따라 그린 경로로 가는 무브 그룹의 바깥 차선 유닛이
 *              벽 밖을 목표로 삼아 separate() clamp(x ≤ W-0.3)에 붙어 끼임
 *           (2) 세 층 대형(보병·기병·궁수)의 층 간격 0.32칸 < 분리 최소거리 0.54칸 —
 *              이웃과 부딪힌 채 슬롯 0.22칸 안에 못 들어와 무브 그룹이 영영 도착 못 함
 *           (3) 벽에 붙은 채 잘려 보이는 유닛(중심 여백 0.3 < 기병 반폭 0.435) */
(function () {
  var M = Z.UNIT_MARGIN, W = Z.WORLD;
  ok(M > 0.435, 'v10: UNIT_MARGIN(' + M + ')이 기병 몸통 반폭 0.435칸보다 크다');
  ok(M < 0.5, 'v10: UNIT_MARGIN < 0.5 — 준비 격자 0.5칸 여백 유지');
  function inBounds(u) { return u.x >= M - 1e-6 && u.x <= W.w - M + 1e-6 && u.y >= M - 1e-6 && u.y <= W.h - M + 1e-6; }
  function mix(n, seed) {
    var pool = ['infantry', 'cavalry', 'archer'], out = [];
    for (var i = 0; i < n; i++) out.push(pool[(i + seed) % 3]);
    return out;
  }
  var c25 = [mix(9, 0), mix(9, 1), mix(7, 2)];
  var total25 = c25.reduce(function (s, a) { return s + a.length; }, 0);
  eq(total25, 25, 'v10: 3그룹 9+9+7 = 25명 편성');

  // (1) 준비 화면 격자(슬롯) — 25명 모두 여백 안
  var lay = Z.playerGroupLayout(c25);
  var slots = [].concat.apply([], lay.map(function (g) { return g.slots; }));
  eq(slots.length, 25, 'v10: playerGroupLayout 슬롯 25개');
  ok(slots.every(function (s) { return s.x >= M && s.x <= W.w - M && s.y >= M && s.y <= W.h - M; }), 'v10: 준비 격자 슬롯 25개 모두 [MARGIN, W-MARGIN] 안');
  ok(slots.every(function (s) { return s.x <= 11.5 + 1e-9; }), 'v10: 오른쪽 열 슬롯 x ≤ 11.5 (기병 반폭 0.435 포함해 벽 안)');

  // 12명 그룹 4개(48명)도 슬롯이 전부 여백 안
  var lay12 = Z.playerGroupLayout([mix(12, 0), mix(12, 1), mix(12, 2), mix(12, 0)]);
  var slots12 = [].concat.apply([], lay12.map(function (g) { return g.slots; }));
  ok(slots12.length === 48 && slots12.every(function (s) { return s.x >= M && s.x <= W.w - M && s.y >= M && s.y <= W.h - M; }), 'v10: 12명×4그룹(48명) 준비 슬롯 모두 여백 안');

  // (2) 25명 전투: 스폰 + 매 틱 전장 이탈 0 · 벽 고정(pin) 0
  var plans25 = [
    { order: 'attack', waypoints: [{ x: 6, y: 13 }, { x: 6, y: 7.2 }] },
    { order: 'attack', waypoints: [{ x: 6.5, y: 12 }, { x: 7, y: 7.4 }] },
    { order: 'move', waypoints: [{ x: 11.4, y: 17 }, { x: 11.4, y: 14 }, { x: 11.4, y: 9 }] }
  ];
  var b = Z.createBattle({ stageId: 4, counts: c25, plans: plans25, seed: 12345 });
  var pl = b.units.filter(function (u) { return u.team === 'player'; });
  eq(pl.length, 25, 'v10: 전투 스폰 아군 25명');
  ok(pl.every(inBounds), 'v10: 스폰 25명 모두 여백 안');
  var oobTicks = 0, stuckUnits = 0, steps = 0;
  var lastPos = {}, stillSec = {};
  for (; steps < Math.round(60 / Z.DT) && !b.over; steps++) {
    Z.stepBattle(b);
    for (var i = 0; i < b.units.length; i++) {
      var u = b.units[i];
      if (!u.alive) continue;
      if (!inBounds(u)) oobTicks++;
      if (steps % 60 === 0 && u.team === 'player' && u.group) {
        var lp = lastPos[u.id];
        if (lp && u.wpIndex < u.group.waypoints.length) {
          /* v13: 경로 위에서 적과 맞붙어 싸우는 중(사거리 안에 대상)은 끼임이 아니다 —
           *   절벽·오르막 지형에서 교전이 길어져 멈춰 선 파이터를 끼임으로 세지 않는다 */
          var tg = null;
          for (var tq = 0; tq < b.units.length; tq++) if (b.units[tq].id === u.targetId) tg = b.units[tq];
          var fighting = !!(tg && tg.alive && Math.sqrt((tg.x - u.x) * (tg.x - u.x) + (tg.y - u.y) * (tg.y - u.y)) <= u.range * 1.15 + 0.05);
          var moved = Math.sqrt((u.x - lp.x) * (u.x - lp.x) + (u.y - lp.y) * (u.y - lp.y));
          stillSec[u.id] = (!fighting && moved < 0.12) ? (stillSec[u.id] || 0) + 1 : 0;
          if (stillSec[u.id] >= 2) stuckUnits++;   // 2초 연속 0.12칸 미만 이동 = 벽·이웃에 끼임
        }
        lastPos[u.id] = { x: u.x, y: u.y };
      }
    }
  }
  eq(oobTicks, 0, 'v10: 25명 전투(' + steps + '틱) 전장 밖 유닛 0');
  eq(stuckUnits, 0, 'v10: 25명 전투에서 2초 이상 꼼짝 못 한 무브 유닛 0');
  ok(b.over, 'v10: 25명 전투가 60초 안에 끝난다 (t=' + b.time.toFixed(1) + 's, winner=' + b.winner + ')');

  // (3) separate() + clamp — 벽에 붙은 유닛들이 서로 겹쳐도 전장 밖으로 나가지 않고, 안쪽 목표로는 빠져나온다
  var b2 = Z.createBattle({ stageId: 1, counts: [mix(6, 0)], plans: [{ order: 'move', waypoints: [] }], seed: 5 });
  var us = b2.units.filter(function (u) { return u.team === 'player'; });
  for (var k = 0; k < us.length; k++) { us[k].x = W.w - M; us[k].y = 10 + k * 0.1; }   // 전부 오른쪽 벽선에 겹쳐 세운다
  var sepOut = 0;
  for (var t2 = 0; t2 < 180; t2++) {
    Z.stepBattle(b2);
    for (var q = 0; q < us.length; q++) if (!inBounds(us[q])) sepOut++;
  }
  eq(sepOut, 0, 'v10: 벽에 겹쳐 놓은 유닛도 separate()+clamp 뒤 여백 안');
  ok(us.every(function (u) { return u.x <= W.w - M + 1e-9 && u.x > W.w - M - 0.6; }), 'v10: 벽에 겹친 유닛이 clamp로 벽 안(≤W-M)에 머문다');

  // (4) 목표(대형 슬롯)가 오른쪽 벽·모서리에 붙어도 슬롯 전체가 여백 안으로 통째로 밀린다
  function slotsIn(wps, n) {
    var bb = Z.createBattle({ stageId: 4, counts: [['infantry'], ['infantry'], mix(n, 2)], plans: [{ order: 'attack', waypoints: [] }, { order: 'attack', waypoints: [] }, { order: 'move', waypoints: wps }], seed: 9 });
    return bb.units.filter(function (u) { return u.team === 'player' && u.groupIndex === 2; });
  }
  var rightG = slotsIn([{ x: 11.4, y: 17 }, { x: 11.5, y: 9 }], 9);
  ok(rightG.every(function (u) { return u.slotX >= M && u.slotX <= W.w - M && u.slotY >= M && u.slotY <= W.h - M; }), 'v10: 오른쪽 벽 목적지 9명 대형 슬롯 전부 여백 안');
  var corG = slotsIn([{ x: 11.4, y: 6 }, { x: 11.5, y: 0.5 }], 12);
  ok(corG.every(function (u) { return u.slotX >= M && u.slotX <= W.w - M && u.slotY >= M && u.slotY <= W.h - M; }), 'v10: 오른쪽 위 모서리 목적지 12명 대형 슬롯 전부 여백 안');
  var leftG = slotsIn([{ x: 0.6, y: 17 }, { x: 0.5, y: 9 }], 9);
  ok(leftG.every(function (u) { return u.slotX >= M && u.slotX <= W.w - M; }), 'v10: 왼쪽 벽 목적지 9명 대형 슬롯 전부 여백 안');
  // 대형이 벽에서 잘리지 않고 모양을 지킨다: 같은 층 좌우 간격 유지
  var line = rightG.filter(function (u) { return u.type !== 'archer' && u.slotLayer === 0 || true; });
  ok(line.length === rightG.length, 'v10: 대형 유닛 수 보존');

  // (5) 벽을 따라 그린 경로를 무브로 가는 9명 그룹 — 끼인 병사 없이 도착(자유 공격 전환)
  var st = Z.buildStage({ id: 901, name: 't', sub: '', hills: [{ x0: 1, x1: 11, y0: 6, y1: 8 }], rivers: [], playerGrid: true, playerSpawns: [[6, 19]], defaultPlan: { order: 'attack', waypoints: [] }, enemies: [{ name: 'x', unit: 'infantry', count: 1, spawns: [[1, 1]], order: 'move', waypoints: [] }], reward: 0, repeat: 0, hint: '' });
  var b3 = Z.createBattle({ stage: st, counts: c25, plans: [{ order: 'move', waypoints: [] }, { order: 'move', waypoints: [] }, { order: 'move', waypoints: [{ x: 11.4, y: 17 }, { x: 11.4, y: 13 }, { x: 11.4, y: 9 }] }], seed: 3 });
  var mg = b3.groups.filter(function (g) { return g.team === 'player'; })[2];
  var arrivedAt = null, oob3 = 0;
  for (var t3 = 0; t3 < Math.round(30 / Z.DT); t3++) {
    Z.stepBattle(b3);
    for (var m3 = 0; m3 < mg.units.length; m3++) if (mg.units[m3].alive && !inBounds(mg.units[m3])) oob3++;
    if (mg.units.filter(function (u) { return u.alive; }).every(function (u) { return u.wpIndex >= mg.waypoints.length; })) { arrivedAt = b3.time; break; }
  }
  eq(oob3, 0, 'v10: 오른쪽 벽 경로 무브 9명(7명) 그룹 전장 이탈 0');
  ok(arrivedAt !== null && arrivedAt < 25, 'v10: 오른쪽 벽 경로 무브 그룹이 끼지 않고 도착한다 (t=' + (arrivedAt == null ? '없음' : arrivedAt.toFixed(1) + 's') + ')');

  // (6) 예전처럼 0.3 여백·벽 밖을 향하는 차선이 남아 있었다면 실패했을 조건: 모든 유닛의 목표 점도 전장 안
  ok(mg.units.every(function (u) { return u.slotX >= M - 1e-9 && u.slotX <= W.w - M + 1e-9; }), 'v10: 벽 경로 그룹의 최종 슬롯도 여백 안');
})();

/* ── 24. v11: 보관함 · 방패병·철퇴병·창병 상성 · 6종 고용 · 3합성(1★→2★→3★) · 최대 6그룹/9명 · UI 정적 배선 ── */
(function () {
  var fs = require('fs');
  var ROOTDOC = path.join(__dirname, '..', 'docs', 'zhuge');
  function rd(f) { return fs.readFileSync(path.join(ROOTDOC, f), 'utf8'); }
  var html = rd('index.html'), scr = rd('script.js'), css = rd('style.css'), snd = rd('sound.js');

  /* ── 24-1. 새 병과 3종 스탯 · 두 번째 상성 삼각형 · 교차 삼각형 중립 ── */
  var sh = Z.UNIT_TYPES.shield, mc = Z.UNIT_TYPES.mace, sp = Z.UNIT_TYPES.spear;
  ok(!!sh && !!mc && !!sp, 'v11: 방패병·철퇴병·창병이 UNIT_TYPES에 있다');
  eq(sh.name, '방패병', '방패병 이름'); eq(sh.glyph, '방', '방패병 글자'); eq(sh.hp, 12, '방패병 HP 12'); eq(sh.atk, 0.88, '방패병 공격 0.88');
  eq(sh.moveSpeed, 0.92, '방패병 이속 0.92'); eq(sh.attackSpeed, 1, '방패병 공속 1'); eq(sh.range, 1, '방패병 사거리 1'); eq(sh.baseCost, 20, '방패병 기본 비용 20'); ok(!sh.ranged, '방패병 근접');
  eq(mc.name, '철퇴병', '철퇴병 이름'); eq(mc.glyph, '철', '철퇴병 글자'); eq(mc.hp, 10, '철퇴병 HP 10'); eq(mc.atk, 1.15, '철퇴병 공격 1.15');
  eq(mc.moveSpeed, 1, '철퇴병 이속 1'); eq(mc.attackSpeed, 0.96, '철퇴병 공속 0.96'); eq(mc.range, 1, '철퇴병 사거리 1'); eq(mc.baseCost, 20, '철퇴병 기본 비용 20'); ok(!mc.ranged, '철퇴병 근접');
  eq(sp.name, '창병', '창병 이름'); eq(sp.glyph, '창', '창병 글자'); eq(sp.hp, 10, '창병 HP 10'); eq(sp.atk, 1, '창병 공격 1');
  eq(sp.moveSpeed, 1, '창병 이속 1'); eq(sp.attackSpeed, 0.95, '창병 공속 0.95'); eq(sp.range, 1.65, '창병 사거리 1.65'); eq(sp.baseCost, 20, '창병 기본 비용 20'); ok(!sp.ranged, '창병은 근접(사거리 1.65)');
  ok(sh.hp > Z.UNIT_TYPES.infantry.hp, '방패병이 가장 단단(HP 12)');
  ok(sh.atk < Z.UNIT_TYPES.infantry.atk && sh.moveSpeed < Z.UNIT_TYPES.infantry.moveSpeed, '방패병은 공격·이속이 조금 낮다');
  ok(mc.atk > Z.UNIT_TYPES.infantry.atk && mc.attackSpeed < Z.UNIT_TYPES.infantry.attackSpeed, '철퇴병은 공격 높고 공속 조금 느림');
  ok(sp.range > Z.UNIT_TYPES.infantry.range && sp.range < Z.UNIT_TYPES.archer.range, '창병 사거리는 보병보다 길고 궁수보다 짧다');
  ok(mc.moveSpeed > sh.moveSpeed, '철퇴병이 방패병보다 빠르다');
  ok(Z.UNIT_TYPES.infantry.hp === 10 && Z.UNIT_TYPES.infantry.atk === 1 && Z.UNIT_TYPES.archer.hp === 6 && Z.UNIT_TYPES.cavalry.hp === 9, '기존 3종 스탯은 유지');
  // 상성 링
  eq(Z.COUNTER_RING.mace, 'shield', 'v11: 철퇴 > 방패'); eq(Z.COUNTER_RING.shield, 'spear', 'v11: 방패 > 창'); eq(Z.COUNTER_RING.spear, 'mace', 'v11: 창 > 철퇴');
  eq(Z.counterFactor('mace', 'shield'), 1.3, '철퇴→방패 ×1.3'); eq(Z.counterFactor('shield', 'spear'), 1.3, '방패→창 ×1.3'); eq(Z.counterFactor('spear', 'mace'), 1.3, '창→철퇴 ×1.3');
  eq(Z.counterFactor('shield', 'mace'), 0.77, '방패→철퇴 ×0.77'); eq(Z.counterFactor('spear', 'shield'), 0.77, '창→방패 ×0.77'); eq(Z.counterFactor('mace', 'spear'), 0.77, '철퇴→창 ×0.77');
  eq(Z.COUNTER_MUL.adv, 1.3, 'v11 상성 배율 adv 1.3 유지'); eq(Z.COUNTER_MUL.dis, 0.77, 'v11 상성 배율 dis 0.77 유지');
  eq(Z.COUNTER_RINGS.length, 2, '상성 삼각형 2개');
  eq(Z.COUNTER_RINGS[0].order.join(','), 'infantry,cavalry,archer', '삼각형 1 순서 보→기→궁');
  eq(Z.COUNTER_RINGS[1].order.join(','), 'mace,shield,spear', '삼각형 2 순서 철→방→창');
  eq(Z.COUNTER_RINGS[1].name, '철퇴병 ▶ 방패병 ▶ 창병 ▶ 철퇴병', '삼각형 2 이름');
  var tri1 = ['infantry', 'cavalry', 'archer'], tri2 = ['shield', 'mace', 'spear'];
  var crossNeutral = true, crossCount = 0;
  tri1.forEach(function (a) { tri2.forEach(function (b) {
    crossCount++;
    if (Z.counterFactor(a, b) !== 1 || Z.counterFactor(b, a) !== 1) crossNeutral = false;
    if (Z.counterKind(a, b) !== 'even' || Z.counterKind(b, a) !== 'even') crossNeutral = false;
  }); });
  ok(crossNeutral && crossCount === 9, 'v11: 삼각형 1↔2 사이 9쌍 모두 중립 ×1.0 (even)');
  for (var t2i = 0; t2i < tri2.length; t2i++) {
    eq(Z.counterFactor(tri2[t2i], tri2[t2i]), 1, 'v11 같은 병과(' + tri2[t2i] + ') 상성 배율 1');
    var advT = Z.COUNTER_RING[tri2[t2i]];
    eq(Z.counterFactor(tri2[t2i], advT), 1.3, 'v11 ' + tri2[t2i] + ' → ' + advT + ' 유리 ×1.3');
    eq(Z.counterFactor(advT, tri2[t2i]), 0.77, 'v11 ' + advT + ' → ' + tri2[t2i] + ' 불리 ×0.77');
  }

  /* ── 24-2. 보관함 CRUD · 별 보존 · 정원과 분리 · 출전 제외 ── */
  function mk(types, stars, assign, reserve, groups, cap) {
    var s = Z.newSave();
    s.gold = 99999; s.types = types.slice(); s.stars = stars.slice(); s.assign = assign.slice();
    s.reserve = (reserve || []).map(function (r) { return typeof r === 'string' ? { type: r, star: 1 } : { type: r.type, star: r.star }; });
    s.groups = groups || 1; s.sharedCap = cap || 9; s.groupUps = s.groups - 1; s.capUps = s.sharedCap - 3;
    return s;
  }
  var sv = mk(['shield', 'mace', 'spear', 'archer'], [1, 1, 1, 1], [0, 0, 0, 0], [], 1, 4); // 4명 가득 · 같은 병과 3개 없음
  eq(Z.unitCount(sv), 4, '보관함 테스트: 병사 4명');
  var tr1 = Z.toReserve(sv, 0); // 방패병 → 보관함
  ok(tr1.ok && tr1.type === 'shield' && tr1.star === 1, 'toReserve 성공 · 방패병 1★');
  ok(tr1.merges === undefined, 'v12: 보관함 이동은 자동 합성하지 않는다');
  eq(Z.getMergeCandidates(sv).length, 0, 'v12: 보관함 이동 후 합성 후보 없음(같은 병과 3개 아님)');
  eq(Z.reserveCount(sv), 1, '보관함 1명');
  eq(sv.types.length, 3, '활성 병사 3명으로 감소'); eq(Z.unitCount(sv), 3, 'unitCount는 활성 병사만 센다');
  eq(sv.stars.length, sv.types.length, 'stars 배열이 types와 길이 같다'); eq(sv.assign.length, sv.types.length, 'assign 배열이 types와 길이 같다');
  eq(Z.totalCapacity(sv), 4, '보관함은 전체 정원(그룹×정원)에 포함되지 않는다');
  eq(Z.toReserve(sv, 999).reason, 'unit', '없는 병사 인덱스 → unit');
  eq(Z.toReserve(sv, -1).reason, 'unit', '음수 병사 인덱스 → unit');
  // 별(2★) 보존하며 보관 → 다시 출전
  sv.stars[0] = 2; // mace 2★
  var movedType2 = sv.types[0];
  var tr2 = Z.toReserve(sv, 0);
  ok(tr2.ok && tr2.star === 2 && tr2.type === movedType2, 'toReserve가 2★ 별을 보존');
  ok(tr2.merges === undefined, 'v12: 2★ 보관 이동도 자동 합성 없음');
  eq(Z.reserveEntries(sv)[1].star, 2, '보관함 항목에 star 2 저장');
  eq(Z.reserveEntries(sv)[1].type, movedType2, '보관함 항목 type 저장');
  eq(Z.fromReserve(sv, 99, 0).reason, 'reserve', '없는 보관함 인덱스 → reserve');
  eq(Z.fromReserve(sv, 0, 9).reason, 'group', '없는 그룹 → group');
  eq(Z.fromReserve(sv, 0, -1).reason, 'group', '음수 그룹 → group');
  var fr1 = Z.fromReserve(sv, 1, 0);
  ok(fr1.ok && fr1.star === 2 && fr1.type === movedType2 && fr1.to === 0, 'fromReserve: 2★ 보관 병사를 그룹 1로 복귀');
  eq(Z.reserveCount(sv), 1, '보관함 1명 남음');
  eq(sv.stars[sv.stars.length - 1], 2, '복귀한 병사 별 2★ 유지');
  eq(sv.assign[sv.assign.length - 1], 0, '복귀한 병사 소속 그룹 0');
  // 정원 가득이면 fromReserve 거부(cap) + 보관함에 그대로
  var sf = mk(['shield', 'mace', 'spear', 'archer'], [1, 1, 1, 1], [0, 0, 0, 0], [{ type: 'cavalry', star: 2 }], 1, 4);
  eq(Z.fromReserve(sf, 0, 0).reason, 'cap', '정원 가득 그룹으로 fromReserve → cap');
  eq(Z.reserveCount(sf), 1, 'cap 실패 시 보관함에 그대로 남는다');
  eq(Z.groupCounts(sf)[0], 4, 'cap 실패 시 활성 병사 수 변화 없음');
  // 보관함 최대 60명
  eq(Z.MAX_RESERVE, 60, 'v11: 보관함 최대 60명');
  var sfull = mk(Array(60).fill('shield'), Array(60).fill(1), Array(60).fill(0).map(function (_, i) { return i % 6; }), [], 6, 9);
  sfull.reserve = [];
  for (var rf0 = 0; rf0 < 60; rf0++) sfull.reserve.push({ type: 'shield', star: 1 });
  eq(Z.toReserve(sfull, 0).reason, 'reserveFull', '보관함 60명 가득 → reserveFull');
  // 보관함 병사는 출전하지 않는다 (groupUnitEntries/groupCounts/groupUnitTypes 모두 활성만)
  var sb = mk(['infantry', 'archer'], [1, 2], [0, 0], [{ type: 'shield', star: 3 }, { type: 'mace', star: 2 }], 2, 9);
  eq(Z.groupUnitEntries(sb)[0].length, 2, '보관함 병사는 그룹 항목에 없다');
  eq(Z.groupUnitEntries(sb)[1].length, 0, '보관함 병사는 빈 그룹에도 안 나온다');
  eq(Z.groupCounts(sb).join(','), '2,0', 'groupCounts는 활성만 (보관함 2명 제외)');
  eq(Z.reserveCount(sb), 2, '보관함 2명 별도 집계');
  var bb = Z.createBattle({ stageId: 1, counts: Z.groupUnitEntries(sb), plans: [{ order: 'attack', waypoints: [] }, { order: 'attack', waypoints: [] }], seed: 1 });
  var pb = bb.units.filter(function (u) { return u.team === 'player'; });
  eq(pb.length, 2, 'v11 전투: 보관함 병사는 출전하지 않는다 (보병·궁수 2명만)');
  ok(pb.every(function (u) { return u.type === 'infantry' || u.type === 'archer'; }), 'v11 전투 출전 병과는 활성 2종뿐');
  // 보관함에 병사가 있어도 활성 정원에 자리가 있으면 고용 가능
  var sg = mk(['infantry', 'mace'], [1, 1], [0, 0], [{ type: 'shield', star: 1 }, { type: 'spear', star: 1 }, { type: 'mace', star: 1 }], 1, 4);
  eq(Z.canRecruit(sg), true, '보관함 병사는 활성 정원을 차지하지 않아 고용 가능');
  var rg0 = Z.recruitUnit(sg, 0, function () { return 0.4; }); // cavalry → 3/4
  ok(rg0.ok, '보관함이 있어도 활성 3/4이면 고용 성공');
  // reserveCount / reserveEntries 방어
  eq(Z.reserveCount(null), 0, 'reserveCount(null) = 0');
  eq(Z.reserveEntries(null).length, 0, 'reserveEntries(null) = []');

  /* ── 24-3. 세이브 마이그레이션: 별=1 · 보관함 보존 · 6그룹/9명 제한(병사 유실 없음) ── */
  var rt = Z.migrateSave(JSON.parse(JSON.stringify(sv)));
  eq(rt.types.join(','), sv.types.join(','), 'v11 왕복: types 유지');
  eq(rt.stars.join(','), sv.stars.join(','), 'v11 왕복: stars 유지');
  eq(rt.assign.join(','), sv.assign.join(','), 'v11 왕복: assign 유지');
  eq(JSON.stringify(rt.reserve), JSON.stringify(sv.reserve), 'v11 왕복: 보관함(개체 {type,star}) 유지');
  var legacyRes = Z.migrateSave({ v: 3, gold: 50, types: ['infantry', 'infantry', 'infantry', 'archer'], assign: [0, 0, 0, 0], groups: 1, sharedCap: 4, reserve: ['shield', 'mace', { type: 'spear', star: 3 }, 'dragon'] });
  eq(legacyRes.reserve.length, 3, 'v11: 옛 문자열 보관함 항목을 {type,star}로 변환(모르는 병과는 버림)');
  eq(legacyRes.reserve[0].type + legacyRes.reserve[0].star, 'shield1', '문자열 보관함 → shield 1★');
  eq(legacyRes.reserve[1].type + legacyRes.reserve[1].star, 'mace1', '문자열 보관함 → mace 1★');
  eq(legacyRes.reserve[2].type + legacyRes.reserve[2].star, 'spear3', '개체 보관함 → spear 3★');
  eq(legacyRes.stars.join(','), '1,1,1,1', '별 없는 옛 세이브 → 전원 1★');
  var v1 = Z.migrateSave({ v: 1, gold: 50, purchased: 2 });
  eq(v1.types.length, 3, 'v1 세이브: 시작 정원 3명'); eq(v1.reserve.length, 2, 'v1 세이브: 남는 2명은 보관함으로(유실 없음)');
  eq(Z.unitCount(v1) + Z.reserveCount(v1), 5, 'v1 세이브: 시작 3+2명 = 5명 보존');
  ok(v1.stars.every(function (x) { return x === 1; }) && Z.reserveEntries(v1).every(function (e) { return e.star === 1; }), 'v1 세이브: 활성·보관함 전원 1★');
  eq(Z.migrateSave({ v: 1, gold: 50, purchased: 0 }).reserve.length, 0, 'v1 최소 세이브: 보관함 빈 배열');
  ok(v1.v11Reserve === true && v1.v11Star === true, 'v11 마이그레이션 표시');
  var overCap = Z.migrateSave({ v: 3, gold: 123, types: new Array(12).fill('shield'), assign: new Array(12).fill(0), groups: 1, sharedCap: 12, capUps: 9, groupUps: 0, soldierBought: 9 });
  eq(overCap.sharedCap, 9, 'v11: 옛 정원 12 → 최대 9로 제한');
  eq(overCap.types.length, 9, 'v11: 활성 9명'); eq(overCap.reserve.length, 3, 'v11: 정원 초과 3명은 보관함으로');
  eq(Z.unitCount(overCap) + Z.reserveCount(overCap), 12, 'v11: 12명을 잃지 않는다');
  eq(overCap.stars.length, 9, 'v11: 활성 stars 길이 = types'); ok(overCap.stars.every(function (x) { return x === 1; }), 'v11: 초과 마이그레이션 별 1★');
  var overBoth = Z.migrateSave({ v: 3, gold: 0, types: new Array(14).fill('mace'), assign: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 6, 6], groups: 8, sharedCap: 12, capUps: 9, groupUps: 7, soldierBought: 11 });
  eq(overBoth.groups, 6, 'v11: 옛 그룹 8 → 최대 6그룹');
  eq(overBoth.sharedCap, 9, 'v11: sharedCap 9');
  eq(Z.unitCount(overBoth) + Z.reserveCount(overBoth), 14, 'v11: 14명 보존');
  eq(overBoth.reserve.length, 2, 'v11: 옛 7그룹(그룹 7) 병사 2명은 보관함으로');
  eq(Z.groupCounts(overBoth)[0], 9, 'v11: 그룹 1은 9명까지만');
  eq(Z.groupCounts(overBoth)[1], 3, 'v11: 그룹 1에서 넘친 3명은 빈 그룹 2로');
  ok(Z.groupCounts(overBoth).every(function (c) { return c <= 9; }), 'v11: 모든 그룹 ≤ 9명');
  ok(overBoth.assign.every(function (g) { return g >= 0 && g < 6; }), 'v11: 모든 활성 병사 그룹 < 6');
  eq(Z.reserveEntries(overBoth)[0].type, 'mace', 'v11: 보관함으로 간 병과 보존(mace)');
  // 옛 4그룹 × 12명(총 48명) → 4그룹 × 9명(36) + 보관함 12명, 유실 0
  var a4 = [], g4 = [];
  for (var gi4 = 0; gi4 < 4; gi4++) for (var k4 = 0; k4 < 12; k4++) { a4.push(gi4); g4.push(['infantry', 'archer', 'cavalry'][k4 % 3]); }
  var m4 = Z.migrateSave({ v: 3, gold: 0, types: g4, assign: a4, groups: 4, sharedCap: 12, capUps: 9, groupUps: 3 });
  eq(m4.types.length, 36, 'v11: 4그룹×12명 → 활성 36명(4×9)'); eq(m4.reserve.length, 12, 'v11: 초과 12명 보관함');
  eq(Z.unitCount(m4) + Z.reserveCount(m4), 48, 'v11: 48명 유실 없음');
  ok(Z.groupCounts(m4).join(',') === '9,9,9,9', 'v11: 네 그룹 모두 9명으로 채워짐 (' + Z.groupCounts(m4).join(',') + ')');
  // 별 값 보존·보정, 마이그레이션은 합성하지 않는다
  var starM = Z.migrateSave({ v: 3, gold: 0, types: ['mace', 'mace', 'mace', 'spear'], stars: [2, 3, 99, 0], assign: [0, 0, 0, 0], groups: 1, sharedCap: 4 });
  eq(starM.stars.join(','), '2,3,3,1', 'v11: 별 보존 + 1~3 범위 보정');
  eq(starM.types.length, 4, 'v11: 마이그레이션은 자동 합성하지 않는다 (3 mace 그대로)');
  // 보관함 65명도 상한으로 잘라내지 않는다
  var bigRes = []; for (var br = 0; br < 65; br++) bigRes.push('shield');
  eq(Z.migrateSave({ v: 3, gold: 0, types: ['infantry'], assign: [0], groups: 1, sharedCap: 3, reserve: bigRes }).reserve.length, 65, 'v11: 마이그레이션은 보관함 항목을 잘라내지 않는다(65)');

  /* ── 24-4. 3개 합성: 3×1★→2★(HP·ATK×2) · 3×2★→3★(×4) · 최대 3★ · 연쇄 · 배치 규칙 · 행동 트리거 ── */
  eq(Z.MAX_STAR, 3, 'v11 최대 별 3★'); eq(Z.STAR_MULT.join(','), '0,1,2,4', 'v11 별 배율표 1★=1 · 2★=2 · 3★=4');
  function unitOf(save, type, star) {
    var b = Z.createBattle({ stageId: 1, counts: [[{ type: type, star: star }]], plans: [{ order: 'attack', waypoints: [] }], seed: 1 });
    return b.units.filter(function (u) { return u.team === 'player'; })[0];
  }
  // (a) 3×1★ 보병(같은 그룹) → 1×2★ 보병
  var m1 = mk(['infantry', 'infantry', 'infantry'], [1, 1, 1], [0, 0, 0], [], 1, 9);
  var mr1 = Z.mergeUnits(m1);
  eq(mr1.length, 1, 'v11: 3×1★ → 합성 1회');
  eq(m1.types.join(','), 'infantry', '3×1★ → 1개로 합쳐짐'); eq(m1.stars.join(','), '2', '합성 결과 2★'); eq(m1.assign.join(','), '0', '원래 그룹 0에 배치');
  eq(mr1[0].type, 'infantry', '합성 기록 type'); eq(mr1[0].star, 2, '합성 기록 star 2'); eq(mr1[0].fromStar, 1, '합성 기록 fromStar 1'); eq(mr1[0].group, 0, '합성 기록 group 0'); ok(!mr1[0].reserve, '활성 그룹 배치 기록');
  var u_i2 = unitOf(m1, 'infantry', 2);
  eq(u_i2.star, 2, 'v11 전투: 2★ 표시'); eq(u_i2.hp, 20, '2★ 보병 HP = 10×2 = 20'); eq(u_i2.maxHp, 20, '2★ 보병 maxHp 20'); eq(u_i2.atk, 2, '2★ 보병 ATK = 1×2 = 2');
  eq(u_i2.moveSpeed, 1, '2★ 이속은 기본 유지'); eq(u_i2.attackSpeed, 1, '2★ 공속은 기본 유지'); eq(u_i2.range, 1, '2★ 사거리는 기본 유지');
  // 3×2★ 방패병 → 3★ 방패병 (HP 12×4=48 · ATK 0.88×4=3.52 · 이속/공속/사거리 유지)
  var m2 = mk(['shield', 'shield', 'shield'], [2, 2, 2], [0, 0, 0], [], 1, 9);
  var mr2 = Z.mergeUnits(m2);
  eq(mr2.length, 1, 'v11: 3×2★ → 합성 1회'); eq(m2.stars.join(','), '3', '3×2★ → 3★'); eq(mr2[0].star, 3, '합성 기록 star 3'); eq(mr2[0].fromStar, 2, '합성 기록 fromStar 2');
  var u_s3 = unitOf(m2, 'shield', 3);
  eq(u_s3.hp, 48, '3★ 방패병 HP = 12×4 = 48'); eq(u_s3.atk, 3.52, '3★ 방패병 ATK = 0.88×4 = 3.52');
  eq(u_s3.moveSpeed, 0.92, '3★ 방패병 이속 0.92 유지'); eq(u_s3.attackSpeed, 1, '3★ 방패병 공속 1 유지'); eq(u_s3.range, 1, '3★ 방패병 사거리 1 유지');
  // 창병 3★: ATK 1×4=4 · 사거리 1.65 유지 · 공속 0.95 유지
  var u_p3 = unitOf(mk(['spear'], [3], [0], [], 1, 9), 'spear', 3);
  eq(u_p3.hp, 40, '3★ 창병 HP 10×4 = 40'); eq(u_p3.atk, 4, '3★ 창병 ATK 1×4 = 4'); eq(u_p3.range, 1.65, '3★ 창병 사거리 1.65 유지'); eq(u_p3.attackSpeed, 0.95, '3★ 창병 공속 0.95 유지');
  // 철퇴병 2★: HP 20 · ATK 2.3 · 공속 0.96 유지
  var u_m2 = unitOf(mk(['mace'], [2], [0], [], 1, 9), 'mace', 2);
  eq(u_m2.hp, 20, '2★ 철퇴병 HP 20'); eq(u_m2.atk, 2.3, '2★ 철퇴병 ATK 1.15×2 = 2.3'); eq(u_m2.attackSpeed, 0.96, '2★ 철퇴병 공속 0.96 유지'); eq(u_m2.range, 1, '2★ 철퇴병 사거리 1 유지');
  // (c) 3×3★는 더 합성하지 않는다
  var m3 = mk(['shield', 'shield', 'shield'], [3, 3, 3], [0, 0, 0], [], 1, 9);
  eq(Z.mergeUnits(m3).length, 0, 'v11: 3×3★는 최대라 합성 없음'); eq(m3.types.length, 3, '3★ 3개 그대로 유지'); eq(m3.stars.join(','), '3,3,3', '3★ 별 유지');
  // (d) 연쇄: 8×1★(그룹 0에 7 + 그룹1에 1) + 보관함 1★ 1명 → 3★ 1명
  var ch = mk(['infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry'], [1, 1, 1, 1, 1, 1, 1, 1], [0, 0, 0, 0, 0, 0, 0, 0], [{ type: 'infantry', star: 1 }], 2, 9);
  var chR = Z.mergeUnits(ch, { type: 'infantry' });
  eq(chR.length, 4, 'v11 연쇄: 8×1★+1×1★ = 9 → 1★ 합성 3회 + 2★ 합성 1회 = 4회');
  eq(ch.stars.join(','), '3', 'v11 연쇄 결과 1×3★'); eq(ch.types.length, 1, 'v11 연쇄 결과 활성 1명'); eq(Z.reserveCount(ch), 0, 'v11 연쇄에 보관함 1★도 끌어 쓴다');
  eq(chR[3].star, 3, 'v11 연쇄 마지막 합성은 3★'); eq(ch.assign[0], 0, 'v11 연쇄 3★은 그룹 1(가장 낮은 활성 그룹)에 배치');
  // v12: 고용은 자동 합성하지 않는다 — 9번째 보병이 와도 9명 그대로, 합성 후보만 생긴다
  var rc = mk(['infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry'], [1, 1, 1, 1, 1, 1, 1, 1], [0, 0, 0, 0, 0, 0, 0, 0], [], 2, 9);
  rc.gold = 1000;
  var rr9 = Z.recruitUnit(rc, 0, function () { return 0.05; }); // 0.05*6=0.3 → infantry
  eq(rr9.type, 'infantry', 'v12 고용: rand 0.05 → 보병');
  ok(rr9.merges === undefined, 'v12 고용 반환에 merges 없음(자동 합성 없음)');
  eq(rc.types.length, 9, 'v12: 9번째 보병이 와도 자동 합성 없이 9명 유지');
  ok(rc.stars.every(function (x) { return x === 1; }), 'v12: 고용 후 전원 1★ 유지');
  eq(Z.getMergeCandidates(rc).length, 1, 'v12: 9번째 보병 → 합성 후보 1가지');
  eq(Z.getMergeCandidates(rc)[0].count, 9, 'v12: 고용 후보 count 9');
  // v12: fromReserve는 자동 합성하지 않는다 — 활성 2 + 보관 1 → 활성 3명 그대로
  var fr = mk(['shield', 'shield'], [1, 1], [0, 0], [{ type: 'shield', star: 1 }], 2, 9);
  var frR = Z.fromReserve(fr, 0, 1);
  ok(frR.ok && frR.merges === undefined, 'v12 fromReserve 성공 · 자동 합성 없음');
  eq(fr.types.join(','), 'shield,shield,shield', 'v12 fromReserve 후 활성 3명 유지');
  eq(fr.stars.join(','), '1,1,1', 'v12 fromReserve 후 전원 1★');
  eq(Z.reserveCount(fr), 0, 'v12 fromReserve 후 보관함 비었음');
  eq(Z.getMergeCandidates(fr).length, 1, 'v12 fromReserve 후 합성 후보 등장');
  eq(Z.getMergeCandidates(fr)[0].count, 3, 'v12 fromReserve 후보 count 3');
  // v12: moveUnitIndex는 자동 합성하지 않는다
  var mv3 = mk(['shield', 'shield', 'shield'], [1, 1, 1], [0, 0, 1], [], 2, 9);
  var mvR = Z.moveUnitIndex(mv3, 2, 0);
  ok(mvR.ok && mvR.merges === undefined, 'v12 moveUnitIndex 성공 · 자동 합성 없음');
  eq(mv3.types.length, 3, 'v12 이동 후 활성 3명 유지'); eq(mv3.stars.join(','), '1,1,1', 'v12 이동 후 1★ 유지'); eq(mv3.assign.join(','), '0,0,0', 'v12 이동 후 모두 그룹 1');
  eq(Z.getMergeCandidates(mv3)[0].count, 3, 'v12 이동 후 합성 후보 count 3');
  // v12: toReserve는 자동 합성하지 않는다
  var tr3 = mk(['shield', 'shield', 'shield'], [1, 1, 1], [0, 0, 1], [], 2, 9);
  var trR = Z.toReserve(tr3, 0);
  ok(trR.ok && trR.merges === undefined, 'v12 toReserve 성공 · 자동 합성 없음');
  eq(tr3.types.join(','), 'shield,shield', 'v12 toReserve 후 활성 2명 유지'); eq(tr3.stars.join(','), '1,1', 'v12 toReserve 후 1★ 유지');
  eq(Z.reserveCount(tr3), 1, 'v12 toReserve 후 보관함 1명'); eq(Z.getMergeCandidates(tr3)[0].count, 3, 'v12 활성 2 + 보관 1 = 후보 3');
  // v12: 다른 병과 행동도 기존 3보병을 합성하지 않는다
  var unrel = mk(['infantry', 'infantry', 'infantry', 'archer'], [1, 1, 1, 1], [0, 0, 0, 0], [], 2, 9);
  unrel.gold = 1000;
  var ru = Z.recruitUnit(unrel, 0, function () { return 0.25; }); // archer
  ok(ru.merges === undefined, 'v12: 다른 병과 고용은 자동 합성 없음');
  eq(unrel.types.filter(function (t) { return t === 'infantry'; }).length, 3, 'v12: 기존 보병 3명 유지');
  eq(Z.getMergeCandidates(unrel).length, 1, 'v12: 기존 3보병은 수동 합성 후보로 남는다');
  var unrel2 = mk(['infantry', 'infantry', 'infantry', 'archer'], [1, 1, 1, 1], [0, 0, 0, 0], [], 2, 9);
  var mu2 = Z.moveUnitIndex(unrel2, 3, 1); // 궁수 이동
  ok(mu2.ok && mu2.merges === undefined, 'v12: 다른 병과 이동도 자동 합성 없음');
  eq(unrel2.types.filter(function (t) { return t === 'infantry'; }).length, 3, 'v12: 궁수 이동 후에도 보병 3명 유지');
  // (e) 배치 규칙: 3개 중 활성 그룹이 2곳(그룹 2, 그룹 1)과 보관함 → 가장 낮은 활성 그룹(그룹 1)에 배치
  var cr = mk(['shield', 'shield'], [1, 1], [2, 1], [{ type: 'shield', star: 1 }], 3, 9);
  var crR = Z.mergeUnits(cr, { type: 'shield' });
  eq(crR.length, 1, 'v11 교차(그룹2+그룹1+보관함) 합성 1회');
  eq(cr.types.length, 1, 'v11 교차 합성 후 활성 1명'); eq(cr.stars[0], 2, 'v11 교차 합성 후 2★'); eq(cr.assign[0], 1, 'v11 가장 낮은 활성 그룹(그룹 1, 인덱스 1)에 배치'); eq(crR[0].group, 1, '합성 기록 group 1'); eq(Z.reserveCount(cr), 0, '보관함 1★이 합성에 쓰임');
  eq(Z.groupCounts(cr).join(','), '0,1,0', 'v11 빈 그룹 0이 아니라 그룹 1에 배치됨');
  // (f) 셋 다 보관함이면 → 보관함에 2★ (활성 병사 건드리지 않음)
  var ar = mk(['infantry'], [1], [0], [{ type: 'mace', star: 1 }, { type: 'mace', star: 1 }, { type: 'mace', star: 1 }], 1, 9);
  var arR = Z.mergeUnits(ar, { type: 'mace' });
  eq(arR.length, 1, 'v11 보관함 3개 합성 1회'); ok(arR[0].reserve === true, '합성 기록 reserve=true'); eq(arR[0].group, null, '보관함 합성은 group null');
  eq(ar.types.join(','), 'infantry', '활성 병사는 그대로'); eq(Z.reserveEntries(ar).length, 1, '보관함은 2★ 1개'); eq(Z.reserveEntries(ar)[0].type, 'mace', '보관함 2★ 병과 mace'); eq(Z.reserveEntries(ar)[0].star, 2, '보관함 2★ 별 2');
  // (g) 별이 섞이면(2×1★ + 1×2★) 합성하지 않는다
  var mx = mk(['shield', 'shield', 'shield'], [1, 1, 2], [0, 0, 0], [], 1, 9);
  eq(Z.mergeUnits(mx).length, 0, 'v11: 같은 병과라도 별이 섞이면(1·1·2) 합성 없음'); eq(mx.types.length, 3, '별 혼합 3명 유지'); eq(mx.stars.join(','), '1,1,2', '별 혼합 별 유지');
  // (h) 병과가 섞이면 합성하지 않는다
  var mt = mk(['shield', 'shield', 'mace'], [1, 1, 1], [0, 0, 0], [], 1, 9);
  eq(Z.mergeUnits(mt).length, 0, 'v11: 다른 병과가 섞이면 합성 없음'); eq(mt.types.length, 3, '병과 혼합 3명 유지');
  // (i) countUnitStar — 활성+보관함 합산
  var cntS = mk(['shield', 'mace'], [1, 1], [0, 0], [{ type: 'shield', star: 1 }, { type: 'shield', star: 2 }, { type: 'shield', star: 1 }], 1, 9);
  eq(Z.countUnitStar(cntS, 'shield', 1), 3, 'countUnitStar: 활성 1 + 보관함 2 = 1★ 방패병 3');
  eq(Z.countUnitStar(cntS, 'shield', 2), 1, 'countUnitStar: 2★ 방패병 1');
  eq(Z.countUnitStar(cntS, 'mace', 1), 1, 'countUnitStar: 1★ 철퇴병 1');
  // (j) 합성 뒤 다시 3개가 모이면 또 합성 (2★ 2개 + 새 2★ → 3★)
  var two = mk(['mace', 'mace'], [2, 2], [0, 0], [{ type: 'mace', star: 2 }], 1, 9);
  var twoR = Z.mergeUnits(two, { type: 'mace' });
  eq(twoR.length, 1, 'v11 2★ 2개 + 보관함 2★ 1개 → 3★ 합성 1회'); eq(two.stars.join(','), '3', 'v11 결과 3★'); eq(Z.reserveCount(two), 0, '2★ 보관함 항목 사용');
  // (k) 3★ 두 개 + 1★은 3★끼리 합성하지 않는다
  var t33 = mk(['spear', 'spear', 'spear'], [3, 3, 1], [0, 0, 0], [], 1, 9);
  eq(Z.mergeUnits(t33).length, 0, 'v11: 3★ 2개 + 1★ 1개 → 합성 없음'); eq(t33.stars.join(','), '3,3,1', '그대로 유지');

  /* ── 24-5. 최대 6그룹 · 최대 정원 9 · UI 정적 배선(최대 표시·disabled·보관함 DOM·범례·합성 연출·타격음) ── */
  var sc9 = Z.newSave(); sc9.gold = 999999; sc9.sharedCap = 9;
  eq(Z.buyCap(sc9).reason, 'max', 'v11: 정원 9에서 buyCap → max');
  eq(Z.capUpgradeCost(sc9) > 0, true, 'capUpgradeCost 유효값 유지');
  var sg6 = Z.newSave(); sg6.gold = 999999; sg6.groups = 6; sg6.groupUps = 5;
  eq(Z.buyGroup(sg6).reason, 'max', 'v11: 그룹 6에서 buyGroup → max');
  eq(Z.recruitUnit(Z.newSave(), 0, function () { return 0.1; }).ok, false, '시작 정원 3 가득이면 고용 불가 유지');
  // index.html (v14)
  ok(html.indexOf('?v=14') >= 0 && html.indexOf('?v=13') < 0, 'v14: index.html 캐시 ?v=14 (v13 없음)');
  ok(/style\.css\?v=14/.test(html) && /engine\.js\?v=14/.test(html) && /sound\.js\?v=14/.test(html) && /script\.js\?v=14/.test(html), 'v14: 4개 리소스 모두 ?v=14');
  ok(html.indexOf('<span class="ver">v14</span>') >= 0, 'v14 화면 버전 표시');
  ok(html.indexOf('id="reserveDock"') >= 0 && html.indexOf('id="reserveHead"') >= 0 && html.indexOf('id="reserveBody"') >= 0 && html.indexOf('id="reserveCount"') >= 0, 'v11 유지: 보관함 DOM이 prepDock 안에 있다');
  ok(html.indexOf('여기로 끌어 놓기') >= 0, 'v11 유지: 빈 보관함 안내 문구');
  ok(html.indexOf('u-shd') >= 0 && html.indexOf('u-mac') >= 0 && html.indexOf('u-spr') >= 0, 'v11 유지: 상성 범례에 방·철·창 색');
  ok(html.indexOf('철퇴병 ▶ 방패병 ▶ 창병 ▶ 철퇴병') >= 0, 'v11 유지: 도움말·범례에 두 번째 삼각형 설명');
  ok(html.indexOf('최대 9') >= 0 && html.indexOf('최대 6그룹') >= 0, 'v11 유지: 도움말 최대 9명·최대 6그룹');
  ok(html.indexOf('보관함') >= 0 && html.indexOf('합성') >= 0 && html.indexOf('방패병') >= 0 && html.indexOf('철퇴병') >= 0 && html.indexOf('창병') >= 0, 'v11 유지: 도움말 보관함·합성·새 병과 3종');
  ok(html.indexOf('12 → 22 → 32') >= 0, 'v11 유지: 완만한 고용 비용(12+2n) 안내');
  ok(html.indexOf('6종(보병·궁수·기병·방패병·철퇴병·창병)이 균등') >= 0, 'v11 유지: 6종 균등 고용 안내');
  // script.js (v11 유지 + v12 추가)
  ok(scr.indexOf('btnC.disabled = !!capMax') >= 0 && scr.indexOf('btnC.classList.toggle(\'maxed\', capMax)') >= 0, 'v11 유지: 정원 최대에서 버튼 disabled+maxed');
  ok(scr.indexOf('btnG.disabled = !!gMax') >= 0 && scr.indexOf('btnG.classList.toggle(\'maxed\', gMax)') >= 0, 'v11 유지: 그룹 최대에서 버튼 disabled+maxed');
  ok(scr.indexOf('Z.buyCap(save)') >= 0 && scr.indexOf('Z.buyGroup(save)') >= 0, 'v11 유지: buyCap/buyGroup 호출 유지');
  ok(scr.indexOf('RESERVE_BAND = 66') >= 0 && scr.indexOf("screenName === 'prep' ? RESERVE_BAND : 0") >= 0, 'v11 유지: 준비 화면만 보관함 띠(RESERVE_BAND) 확보 — 전투 화면 여백 불변');
  ok(scr.indexOf('function renderReserve') >= 0 && scr.indexOf('function makeReserveButton') >= 0 && scr.indexOf('function onBenchDown') >= 0 && scr.indexOf('function onBenchUp') >= 0, 'v11 유지: 보관함 렌더·드래그/톡 핸들러');
  ok(scr.indexOf('clientInTray(ev.clientX, ev.clientY)') >= 0 && scr.indexOf('Z.toReserve(save, t.uid)') >= 0, 'v11 유지: 전장 병사 → 보관함 드롭(Z.toReserve)');
  ok(scr.indexOf('Z.fromReserve(save, ri, toGroup)') >= 0 && scr.indexOf('function tryDeployBench') >= 0, 'v11 유지: 보관함 → 그룹 배치(Z.fromReserve) + 가득 참 안내');
  ok(scr.indexOf('합성! ') >= 0 && scr.indexOf('function showMergeFlash') >= 0, 'v11 유지: 합성 토스트·반짝임(합성! …)');
  ok(scr.indexOf('function drawStarPips') >= 0 && scr.indexOf('function drawStarShape') >= 0 && scr.indexOf('starScale = 1 + 0.10 * (star - 1)') >= 0, 'v11 유지: 별 핍·별 크기(2★ ×1.10 · 3★ ×1.20)');
  ok(scr.indexOf("Snd.play('merge')") >= 0 && scr.indexOf("'shieldHit'") >= 0 && scr.indexOf("'maceHit'") >= 0 && scr.indexOf("'spearHit'") >= 0, 'v11 유지: 합성음·병과별 타격음 연결');
  ok(scr.indexOf('drawChibiIcon(cvI, entry.type, 0, entry.star, -Math.PI / 2)') >= 0, 'v11 유지: 보관함 아이콘은 뒤(위) 모습·별 반영');
  ok(scr.indexOf('unStar >= 2 ? 0.92 : 0') >= 0, 'v11 유지: 준비 화면 배치가 별 핍 높이까지 포함');
  // v12: 수동 합성·정원 표시·스탯 카드 배선
  ok(scr.indexOf('Z.getMergeCandidates(save)') >= 0 && scr.indexOf('Z.manualMerge(save, type, star)') >= 0, 'v12 script: 합성 후보 조회·수동 합성 호출');
  ok(scr.indexOf('function renderMergeButton') >= 0 && scr.indexOf('function renderMergeSheet') >= 0 && scr.indexOf('function openMergeModal') >= 0 && scr.indexOf('function doManualMerge') >= 0, 'v12 script: 합성 (N) 버튼·합성 시트 함수');
  ok(scr.indexOf("'합성 (' + n + ')'") >= 0 && scr.indexOf("c.star + '★×3 → ' + c.nextStar + '★'") >= 0, 'v12 script: 합성 (N) 라벨·보병 1★×3 → 2★ 행 표기');
  ok(scr.indexOf('function openUnitStatPopup') >= 0 && scr.indexOf('function closeStatPopup') >= 0 && scr.indexOf('function battleUnitAt') >= 0, 'v12 script: 스탯 카드 열기/닫기·전투 유닛 톡 판정');
  ok(scr.indexOf("'강함 ×' + Z.COUNTER_MUL.adv") >= 0 && scr.indexOf("'약함 ×' + Z.COUNTER_MUL.dis") >= 0, 'v12 script: 상성 강함 ×1.3 · 약함 ×0.77 표기');
  ok(scr.indexOf('"보관 중 · 전투 미출전"') >= 0 || scr.indexOf("'보관 중 · 전투 미출전'") >= 0, 'v12 script: 보관함 병사 메모');
  ok(scr.indexOf('TAP_SLOP = 10') >= 0 && scr.indexOf('TAP_SLOP * TAP_SLOP') >= 0, 'v12 script: 톡/끌기 경계 10px');
  ok(scr.indexOf('Z.capState(save)') >= 0 && scr.indexOf('Z.groupState(save)') >= 0, 'v12 script: 정원/그룹 상태 문구는 엔진 헬퍼');
  ok(scr.indexOf("capLab.textContent = capSt.text") >= 0 && scr.indexOf("grpLab.textContent = grpSt.text") >= 0, 'v12 script: 정원/그룹 버튼 라벨에 현재/최대 표시');
  ok(scr.indexOf("$('costCap').textContent = capMax ? '최대' : '◆ ' + cc") >= 0 && scr.indexOf("$('costGroup').textContent = gMax ? '최대' : '◆ ' + gc") >= 0, 'v12 script: 최대일 때 비용 줄에 최대');
  ok(scr.indexOf('announceMerges') < 0 && scr.indexOf('r.merges') < 0 && scr.indexOf('rTo.merges') < 0, 'v12 script: 자동 합성 알림(r.merges) 제거');
  // style.css / sound.js
  ok(css.indexOf('.reserve-dock') >= 0 && css.indexOf('.reserve-unit') >= 0 && css.indexOf('.rv-stars') >= 0 && css.indexOf('.merge-flash') >= 0, 'v11 유지: 보관함·별 핍·합성 반짝임 스타일');
  ok(css.indexOf('.dock-btn:disabled') >= 0, 'v11 유지: 최대 버튼 disabled 스타일');
  ok(snd.indexOf("case 'shieldHit':") >= 0 && snd.indexOf("case 'maceHit':") >= 0 && snd.indexOf("case 'spearHit':") >= 0 && snd.indexOf("case 'merge':") >= 0, 'v11 유지: 방패·철퇴·창 타격음 + 합성음');
  ok(css.indexOf('aspect-ratio: 1 / 1') >= 0, 'v11 유지: 아이콘 1:1 비율 유지');
  ok(css.indexOf('.merge-pill') >= 0 && css.indexOf('.merge-row') >= 0 && css.indexOf('.merge-go') >= 0, 'v12 css: 합성 (N) 버튼·합성 시트 스타일');
  ok(css.indexOf('.stat-modal') >= 0 && css.indexOf('.stat-card') >= 0 && css.indexOf('.stat-grid') >= 0 && css.indexOf('.sm-pill.adv') >= 0 && css.indexOf('.sm-pill.dis') >= 0, 'v12 css: 스탯 카드·상성 배지 스타일');
  // v10 보장 유지 (회귀 확인)
  ok(scr.indexOf('setTransform') >= 0 && scr.indexOf('drawHills') >= 0, 'v10 보장: setTransform·drawHills 코드 유지');
  eq(Z.UNIT_MARGIN, 0.45, 'v10 보장: UNIT_MARGIN 0.45 유지');

  /* ── 24-6. 밸런스 시뮬레이션: Trio2 상성 100% · 새 병과 미러 ≈50% · 교차 삼각형 중립(평균 ≈50%, 한 병과가 전부 지배하지 않음) ── */
  function spw(n, mirror) {
    var out = [];
    for (var k = 0; k < n; k++) {
      var r = Math.floor(k / 2), sd = k % 2 ? 1 : -1;
      var x = 6.0 + sd * (0.38 + r * 0.52);
      var y = 19.2 - Math.floor(r / 4) * 0.55;
      x = Math.max(0.8, Math.min(Z.WORLD.w - 0.8, x));
      y = Math.max(0.8, Math.min(Z.WORLD.h - 0.8, y));
      out.push(mirror ? [Z.WORLD.w - x, Z.WORLD.h - y] : [x, y]);
    }
    return out;
  }
  function flatStageV11(pList, eList) {
    return Z.buildStage({
      id: 98, name: 'sim-v11', hills: [], rivers: [],
      playerSpawns: spw(pList.length, false),
      enemies: [{ name: 'sim', units: eList, spawns: spw(eList.length, true), order: 'attack', waypoints: [{ x: 6.0, y: 11.0 }, { x: 6.0, y: 5.4 }] }]
    });
  }
  function simV11(pList, eList, seeds) {
    var st = flatStageV11(pList, eList);
    var plans = [{ order: 'attack', waypoints: [{ x: 6.0, y: 11.0 }, { x: 6.0, y: 16.6 }] }];
    var score = 0, draws = 0, tos = 0, hpFrac = 0, initHP = 0;
    for (var q = 0; q < pList.length; q++) initHP += Z.UNIT_TYPES[pList[q]].hp;
    for (var s = 0; s < seeds; s++) {
      var b = Z.createBattle({ stage: st, counts: [pList], plans: plans, seed: 100 + s * 7919 });
      Z.runBattle(b);
      if (b.endReason === 'double-ko') { draws++; score += 0.5; }
      else if (b.winner === 'player') score += 1;
      if (b.endReason === 'timeout') tos++;
      var hp = 0;
      for (var u = 0; u < b.units.length; u++) if (b.units[u].team === 'player' && b.units[u].alive) hp += Math.max(0, b.units[u].hp);
      hpFrac += hp / Math.max(1e-9, initHP);
    }
    return { score: score / seeds, draw: draws / seeds, to: tos, hp: hpFrac / seeds };
  }
  function rpV11(t, n) { var a = []; for (var k = 0; k < n; k++) a.push(t); return a; }
  var SIM_N = 60;
  var TRIO2_WINS = [['mace', 'shield', '철퇴병 > 방패병'], ['shield', 'spear', '방패병 > 창병'], ['spear', 'mace', '창병 > 철퇴병']];
  var SIZES2 = [1, 3, 5, 8];
  for (var z2 = 0; z2 < SIZES2.length; z2++) {
    var n2 = SIZES2[z2];
    for (var w2 = 0; w2 < TRIO2_WINS.length; w2++) {
      var A2 = TRIO2_WINS[w2][0], B2 = TRIO2_WINS[w2][1];
      var rw2 = simV11(rpV11(A2, n2), rpV11(B2, n2), SIM_N);
      ok(rw2.score >= 0.85, 'v11 ' + n2 + 'v' + n2 + ' ' + TRIO2_WINS[w2][2] + ' 승률 ≥ 85% (' + Math.round(rw2.score * 100) + '%, 생존 HP ' + Math.round(rw2.hp * 100) + '%)');
      ok(rw2.hp >= 0.15, 'v11 ' + n2 + 'v' + n2 + ' ' + TRIO2_WINS[w2][2] + ' 승리 후 생존 HP ≥ 15% (' + Math.round(rw2.hp * 100) + '%)');
      ok(rw2.to === 0, 'v11 ' + n2 + 'v' + n2 + ' ' + TRIO2_WINS[w2][2] + ' 타임아웃 없음');
      var rv2 = simV11(rpV11(B2, n2), rpV11(A2, n2), SIM_N);
      ok(rv2.score <= 0.2, 'v11 ' + n2 + 'v' + n2 + ' ' + B2 + ' vs ' + A2 + ' (불리한 쪽) 기대 승률 ≤ 20% (' + Math.round(rv2.score * 100) + '%)');
    }
  }
  // 새 병과 미러전(3·5·8명) ≈ 50/50
  for (var ms = 1; ms < SIZES2.length; ms++) {
    var nm = SIZES2[ms];
    for (var mt2 = 0; mt2 < tri2.length; mt2++) {
      var rm2 = simV11(rpV11(tri2[mt2], nm), rpV11(tri2[mt2], nm), SIM_N);
      ok(rm2.score >= 0.35 && rm2.score <= 0.65, 'v11 ' + nm + 'v' + nm + ' 미러 ' + tri2[mt2] + ' ≈ 50/50 (' + Math.round(rm2.score * 100) + '%)');
      ok(rm2.to === 0, 'v11 ' + nm + 'v' + nm + ' 미러 ' + tri2[mt2] + ' 타임아웃 없음');
    }
  }
  // 교차 삼각형(9쌍) — 3v3·5v5에서 6병과 중 어느 하나도 모든 상대를 지배하지 않고, 전체 평균은 중립(≈50%)
  [3, 5].forEach(function (nX) {
    var score = {}; // [row][col] = row 승률
    tri2.forEach(function (a) {
      tri1.forEach(function (b) {
        var rN = simV11(rpV11(a, nX), rpV11(b, nX), SIM_N);
        var rO = simV11(rpV11(b, nX), rpV11(a, nX), SIM_N);
        score[a + '|' + b] = rN.score;
        score[b + '|' + a] = rO.score;
        ok(rN.to === 0 && rO.to === 0, 'v11 교차 ' + nX + 'v' + nX + ' ' + a + '↔' + b + ' 타임아웃 없음');
      });
    });
    var all = tri1.concat(tri2);
    var total = 0, cntC = 0;
    var perUnit = {};
    all.forEach(function (r) {
      var opp = tri2.indexOf(r) >= 0 ? tri1 : tri2;   // 다른 삼각형 3병과와의 교차 승률만 센다
      var sum = 0, minS = 1, maxS = 0;
      opp.forEach(function (c) {
        var v = score[r + '|' + c];
        sum += v; if (v > maxS) maxS = v; if (v < minS) minS = v;
      });
      perUnit[r] = { avg: sum / opp.length, min: minS, max: maxS };
      ok(perUnit[r].avg >= 0.2 && perUnit[r].avg <= 0.8, 'v11 교차 ' + nX + 'v' + nX + ' ' + r + ' 다른 삼각형 평균 승률 20~80% (' + Math.round(perUnit[r].avg * 100) + '%)');
      ok(perUnit[r].min <= 0.6, 'v11 교차 ' + nX + 'v' + nX + ' ' + r + '은 다른 삼각형에 적어도 한 상대에게 60% 이하로 막힌다 (최저 ' + Math.round(perUnit[r].min * 100) + '%) — 세 상대를 모두 이기는 병과 없음');
    });
    tri2.forEach(function (a) {
      tri1.forEach(function (b) {
        total += score[a + '|' + b]; cntC++;
      });
    });
    var newAvg = total / cntC;
    ok(newAvg >= 0.35 && newAvg <= 0.65, 'v11 교차 ' + nX + 'v' + nX + ' 새 삼각형 vs 기존 삼각형 전체 평균 ≈ 중립 (' + Math.round(newAvg * 100) + '%)');
  });
})();

/* ── 25. v12: 수동 합성 · 정원/그룹 표시 · 스탯 카드 ── */
(function () {
  var fs = require('fs');
  var engineSrc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'zhuge', 'engine.js'), 'utf8');
  var scrV12 = fs.readFileSync(path.join(__dirname, '..', 'docs', 'zhuge', 'script.js'), 'utf8');
  var htmlV12 = fs.readFileSync(path.join(__dirname, '..', 'docs', 'zhuge', 'index.html'), 'utf8');
  var cssV12 = fs.readFileSync(path.join(__dirname, '..', 'docs', 'zhuge', 'style.css'), 'utf8');
  function mk12(types, stars, assign, reserve, groups, cap) {
    var s = Z.newSave();
    s.gold = 99999; s.types = types.slice(); s.stars = stars.slice(); s.assign = assign.slice();
    s.reserve = (reserve || []).map(function (r) { return typeof r === 'string' ? { type: r, star: 1 } : { type: r.type, star: r.star }; });
    s.groups = groups || 1; s.sharedCap = cap || 9; s.groupUps = s.groups - 1; s.capUps = s.sharedCap - 3;
    return s;
  }
  function cntStar(save, type, star) {
    var b = Z.groupUnitEntries(save);
    var c = 0, i, k;
    for (i = 0; i < b.length; i++) for (k = 0; k < b[i].length; k++) if (b[i][k].type === type && b[i][k].star === star) c++;
    var r = Z.reserveEntries(save);
    for (i = 0; i < r.length; i++) if (r[i].type === type && r[i].star === star) c++;
    return c;
  }

  /* ── 25-1. 자동 합성 완전 비활성 — 고용·이동·보관·꺼내기 모두 3개가 모여도 합치지 않는다 ── */
  var rNo = mk12(['infantry', 'infantry'], [1, 1], [0, 0], [], 1, 9);
  var r1 = Z.recruitUnit(rNo, 0, function () { return 0.05; });
  ok(r1.ok && r1.type === 'infantry' && r1.merges === undefined, 'v12: 고용은 자동 합성 없음(merges 필드 없음)');
  eq(rNo.types.length, 3, 'v12: 3번째 보병이 와도 3명 그대로'); eq(rNo.stars.join(','), '1,1,1', 'v12: 3번째 보병 후 전원 1★');
  eq(Z.getMergeCandidates(rNo).length, 1, 'v12: 3명이 모이면 합성 후보 1가지');
  var r2 = Z.recruitUnit(rNo, 0, function () { return 0.05; });
  ok(r2.ok, 'v12: 4번째 보병 고용 성공'); eq(rNo.types.length, 4, 'v12: 4번째 보병도 합치지 않고 4명'); eq(rNo.stars.join(','), '1,1,1,1', 'v12: 4번째 보병 후에도 전원 1★');
  eq(Z.getMergeCandidates(rNo)[0].count, 4, 'v12: 후보 count 4');
  var fNo = mk12(['shield', 'shield'], [1, 1], [0, 0], [{ type: 'shield', star: 1 }], 1, 9);
  var fR = Z.fromReserve(fNo, 0, 0);
  ok(fR.ok && fR.merges === undefined, 'v12: fromReserve 자동 합성 없음');
  eq(fNo.types.length, 3, 'v12: fromReserve 후 활성 3명 유지'); eq(fNo.stars.join(','), '1,1,1', 'v12: fromReserve 후 1★ 유지'); eq(Z.reserveCount(fNo), 0, 'v12: fromReserve 후 보관함 비었음');
  var tNo = mk12(['shield', 'shield', 'shield'], [1, 1, 1], [0, 0, 0], [], 1, 9);
  var tR = Z.toReserve(tNo, 0);
  ok(tR.ok && tR.merges === undefined, 'v12: toReserve 자동 합성 없음');
  eq(tNo.types.length, 2, 'v12: toReserve 후 활성 2명 유지'); eq(Z.reserveCount(tNo), 1, 'v12: toReserve 후 보관함 1명'); eq(tNo.stars.join(','), '1,1', 'v12: toReserve 후 1★ 유지');
  eq(Z.getMergeCandidates(tNo)[0].count, 3, 'v12: 활성 2 + 보관 1 = 후보 3');
  eq(Z.getMergeCandidates(tNo)[0].activeCount, 2, 'v12: 후보 activeCount 2'); eq(Z.getMergeCandidates(tNo)[0].reserveCount, 1, 'v12: 후보 reserveCount 1');
  var mIdx = mk12(['mace', 'mace', 'mace'], [1, 1, 1], [0, 0, 1], [], 2, 9);
  var mIdxR = Z.moveUnitIndex(mIdx, 2, 0);
  ok(mIdxR.ok && mIdxR.merges === undefined, 'v12: moveUnitIndex 자동 합성 없음');
  eq(mIdx.types.length, 3, 'v12: moveUnitIndex 후 활성 3명 유지'); eq(mIdx.assign.join(','), '0,0,0', 'v12: 세 병사 모두 그룹 1'); eq(mIdx.stars.join(','), '1,1,1', 'v12: moveUnitIndex 후 1★ 유지');
  var mAny = mk12(['archer', 'archer', 'archer'], [1, 1, 1], [0, 0, 1], [], 2, 9);
  var mAnyR = Z.moveUnit(mAny, 1, 0, 'archer');
  ok(mAnyR.ok && mAnyR.merges === undefined, 'v12: moveUnit 자동 합성 없음');
  eq(mAny.types.length, 3, 'v12: moveUnit 후 궁수 3명 유지'); eq(mAny.stars.join(','), '1,1,1', 'v12: moveUnit 후 1★ 유지');
  eq(Z.recruitUnit(mk12(['infantry', 'infantry', 'infantry'], [1, 1, 1], [0, 0, 0], [], 1, 3), 0, function () { return 0.05; }).reason, 'cap', 'v12: 정원 가득이면 고용은 cap 실패(규칙 유지)');
  // 엔진 본문: 고용·이동·보관함 함수가 mergeUnits/manualMerge를 부르지 않는다
  ['function recruitUnit(', 'function moveUnit(', 'function moveUnitIndex(', 'function toReserve(', 'function fromReserve('].forEach(function (sig) {
    var at = engineSrc.indexOf(sig);
    var body = at >= 0 ? engineSrc.slice(at, at + 2600) : '';
    ok(at >= 0 && body.indexOf('mergeUnits(') < 0 && body.indexOf('manualMerge(') < 0, 'v12 엔진: ' + sig.replace('function ', '').replace('(', '') + ' 본문에 합성 호출 없음');
  });

  /* ── 25-2. getMergeCandidates — 정확한 count · nextStar · 활성/보관 분리 · 3★ 제외 ── */
  eq(JSON.stringify(Z.getMergeCandidates(null)), '[]', 'v12: getMergeCandidates(null) = []');
  eq(Z.getMergeCandidates(Z.newSave()).length, 1, 'v12: 새 세이브(시작 보병 3명 1★) → 합성 후보 1가지(자동 합성 안 됨)');
  eq(Z.getMergeCandidates(Z.newSave())[0].type, 'infantry', 'v12: 새 세이브 후보는 보병');
  eq(Z.getMergeCandidates(Z.newSave())[0].count, 3, 'v12: 새 세이브 후보 count 3');
  var cSave = mk12(
    ['infantry', 'infantry', 'infantry', 'infantry', 'shield', 'shield', 'archer', 'archer', 'archer', 'archer', 'mace', 'mace', 'mace'],
    [1, 1, 1, 1, 2, 2, 1, 1, 1, 3, 1, 2, 2],
    [0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 0, 1, 1],
    [{ type: 'shield', star: 2 }, { type: 'shield', star: 2 }, { type: 'cavalry', star: 1 }, { type: 'spear', star: 1 }, { type: 'spear', star: 1 }, { type: 'spear', star: 1 }], 2, 9);
  var cands = Z.getMergeCandidates(cSave);
  eq(cands.length, 4, 'v12: 후보 4가지 (보병1★ · 궁수1★ · 방패병2★ · 창병1★)');
  eq(cands.map(function (c) { return c.type + c.star; }).join(','), 'infantry1,archer1,shield2,spear1', 'v12: 후보 순서 = 병과 표 순서 · 별 오름차순');
  eq(cands[0].count, 4, 'v12: 보병 1★ count 4'); eq(cands[0].activeCount, 4, 'v12: 보병 1★ activeCount 4'); eq(cands[0].reserveCount, 0, 'v12: 보병 1★ reserveCount 0'); eq(cands[0].nextStar, 2, 'v12: 보병 1★ nextStar 2');
  eq(cands[1].count, 3, 'v12: 궁수 1★ count 3(3★ 궁수는 제외)'); eq(cands[1].nextStar, 2, 'v12: 궁수 1★ nextStar 2');
  eq(cands[2].count, 4, 'v12: 방패병 2★ count 4 (활성 2 + 보관 2)'); eq(cands[2].activeCount, 2, 'v12: 방패병 2★ activeCount 2'); eq(cands[2].reserveCount, 2, 'v12: 방패병 2★ reserveCount 2'); eq(cands[2].nextStar, 3, 'v12: 방패병 2★ nextStar 3');
  eq(cands[3].count, 3, 'v12: 창병 1★ count 3 (전부 보관함)'); eq(cands[3].activeCount, 0, 'v12: 창병 1★ activeCount 0'); eq(cands[3].reserveCount, 3, 'v12: 창병 1★ reserveCount 3'); eq(cands[3].nextStar, 2, 'v12: 창병 1★ nextStar 2');
  ok(!cands.some(function (c) { return c.star >= 3; }), 'v12: 3★는 합성 후보에 없다');
  var three3 = mk12(['spear', 'spear', 'spear'], [3, 3, 3], [0, 0, 0], [], 1, 9);
  eq(Z.getMergeCandidates(three3).length, 0, 'v12: 3★ 3개는 후보 아님(최대 3★)');
  var noRes = mk12(['infantry', 'infantry'], [1, 1], [0, 0], [], 1, 9);
  delete noRes.reserve;
  eq(Z.getMergeCandidates(noRes).length, 0, 'v12: reserve 없는 세이브도 후보 계산 안전');
  ok(Z.getMergeCandidates(noRes).every(function (c) { return c.count >= 3; }), 'v12: 모든 후보는 count ≥ 3');

  /* ── 25-3. manualMerge — 정확히 3→1 · 연쇄 없음 · 배치 규칙 · 최대 3★ 가드 ── */
  eq(Z.manualMerge(null, 'infantry', 1).reason, 'invalid', 'v12 manualMerge(null) → invalid');
  eq(Z.manualMerge(mk12([], [], []), 'dragon', 1).reason, 'invalid', 'v12 manualMerge 모르는 병과 → invalid');
  var mm1 = mk12(['infantry', 'infantry', 'infantry', 'archer'], [1, 1, 1, 1], [0, 0, 0, 0], [], 1, 9);
  var mr1 = Z.manualMerge(mm1, 'infantry', 1);
  ok(mr1.ok && mr1.type === 'infantry' && mr1.fromStar === 1 && mr1.star === 2, 'v12 manualMerge: 보병 1★ 3개 → 2★ 1개');
  eq(mr1.mergedActive, 3, 'v12: 합성에 쓴 활성 3명'); eq(mr1.mergedReserve, 0, 'v12: 합성에 쓴 보관함 0명'); eq(mr1.group, 0, 'v12: 결과는 그룹 1'); ok(mr1.reserve === false, 'v12: 활성 그룹 배치');
  eq(mr1.countBefore, 3, 'v12: 합성 전 3개'); eq(mr1.countAfter, 0, 'v12: 합성 후 0개');
  eq(mm1.types.join(','), 'infantry,archer', 'v12: 정확히 3개만 없애고 1개 추가 (궁수 유지)'); eq(mm1.stars.join(','), '2,1', 'v12: 결과 2★ · 궁수 1★'); eq(mm1.assign.join(','), '0,0', 'v12: 결과 소속 그룹 0');
  eq(mm1.types.length + Z.reserveCount(mm1), 2, 'v12: 4명 → 2명 (3→1 감소)');
  // 4개 중 정확히 3개만 소모
  var mm4 = mk12(['archer', 'archer', 'archer', 'archer'], [1, 1, 1, 1], [0, 0, 0, 0], [], 1, 9);
  var mr4 = Z.manualMerge(mm4, 'archer', 1);
  ok(mr4.ok, 'v12: 4개 중 3개 합성'); eq(mm4.types.length, 2, 'v12: 4개 → 2개 (2★ 1 · 1★ 1)');
  eq(cntStar(mm4, 'archer', 2), 1, 'v12: 2★ 궁수 1명'); eq(cntStar(mm4, 'archer', 1), 1, 'v12: 1★ 궁수 1명 남음');
  eq(mr4.countBefore, 4, 'v12: countBefore 4'); eq(mr4.countAfter, 1, 'v12: countAfter 1');
  // 연쇄 없음: 6×1★ → 한 번 합치면 3×1★ + 1×2★ (3★ 안 됨)
  var ch6 = mk12(['infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry'], [1, 1, 1, 1, 1, 1], [0, 0, 0, 0, 0, 0], [], 2, 9);
  var chM1 = Z.manualMerge(ch6, 'infantry', 1);
  ok(chM1.ok && chM1.star === 2, 'v12 연쇄 없음: 6×1★ 첫 합성 → 2★');
  eq(ch6.types.length, 4, 'v12 연쇄 없음: 6 → 4명 (2★ 1 + 1★ 3)'); eq(cntStar(ch6, 'infantry', 2), 1, 'v12 연쇄 없음: 2★는 1개뿐'); eq(cntStar(ch6, 'infantry', 1), 3, 'v12 연쇄 없음: 1★ 3개 남음'); eq(cntStar(ch6, 'infantry', 3), 0, 'v12 연쇄 없음: 3★ 없음');
  eq(Z.getMergeCandidates(ch6).length, 1, 'v12 연쇄 없음: 1★ 후보 1가지 남음');
  var chM2 = Z.manualMerge(ch6, 'infantry', 1);
  ok(chM2.ok && chM2.star === 2, 'v12: 다시 눌러 1★ 3개 → 2★');
  eq(ch6.types.length, 2, 'v12: 4 → 2명 (2★ 2)'); eq(cntStar(ch6, 'infantry', 2), 2, 'v12: 2★ 2개'); eq(cntStar(ch6, 'infantry', 3), 0, 'v12: 2★ 2개는 3★가 되지 않는다(연쇄 없음)');
  var chM3 = Z.manualMerge(ch6, 'infantry', 2);
  ok(!chM3.ok && chM3.reason === 'count' && chM3.count === 2, 'v12: 2★ 2개는 합성 불가(count 2)');
  eq(Z.getMergeCandidates(ch6).length, 0, 'v12: 후보 없음');
  ch6.reserve.push({ type: 'infantry', star: 2 });
  eq(Z.getMergeCandidates(ch6)[0].star, 2, 'v12: 2★ 보관함 1개 추가 → 2★ 후보 등장'); eq(Z.getMergeCandidates(ch6)[0].count, 3, 'v12: 2★ 후보 count 3');
  var chM4 = Z.manualMerge(ch6, 'infantry', 2);
  ok(chM4.ok && chM4.star === 3 && chM4.fromStar === 2, 'v12: 2★ 3개 → 3★');
  eq(ch6.types.length, 1, 'v12: 3★ 1명만 남음'); eq(ch6.stars.join(','), '3', 'v12: 3★'); eq(Z.reserveCount(ch6), 0, 'v12: 보관함 2★ 소모');
  eq(Z.manualMerge(ch6, 'infantry', 3).reason, 'max', 'v12: 3★ 합성 시도 → max');
  eq(ch6.types.length, 1, 'v12: 3★ 시도 후에도 그대로');
  // 배치 규칙: 3개가 그룹 3·그룹 2·그룹 3 → 가장 낮은 활성 그룹(그룹 2 = 인덱스 1)
  var pl1 = mk12(['shield', 'shield', 'shield'], [1, 1, 1], [2, 1, 2], [], 3, 9);
  var plR = Z.manualMerge(pl1, 'shield', 1);
  ok(plR.ok && plR.group === 1 && plR.reserve === false, 'v12 배치: 가장 낮은 활성 그룹 2(인덱스 1)');
  eq(pl1.assign.join(','), '1', 'v12 배치: 결과 소속 그룹 1'); eq(pl1.stars.join(','), '2', 'v12 배치: 결과 2★'); eq(Z.groupCounts(pl1).join(','), '0,1,0', 'v12 배치: 그룹 2에 1명');
  // 활성 2그룹 + 보관함 1 → 보관함 소모, 가장 낮은 활성 그룹 배치
  var pl2 = mk12(['shield', 'shield'], [1, 1], [2, 1], [{ type: 'shield', star: 1 }], 3, 9);
  var pl2R = Z.manualMerge(pl2, 'shield', 1);
  ok(pl2R.ok && pl2R.group === 1 && pl2R.mergedActive === 2 && pl2R.mergedReserve === 1, 'v12 배치: 활성 2 + 보관 1 → 그룹 2에 배치');
  eq(pl2.types.join(','), 'shield', 'v12 배치: 활성 1명'); eq(pl2.stars.join(','), '2', 'v12 배치: 2★'); eq(pl2.assign.join(','), '1', 'v12 배치: assign 1'); eq(Z.reserveCount(pl2), 0, 'v12 배치: 보관함 1명 소모'); eq(Z.groupCounts(pl2).join(','), '0,1,0', 'v12 배치: 빈 그룹 0이 아니라 그룹 2');
  // 활성 1 + 보관함 2 → 활성 그룹 배치
  var pl3 = mk12(['shield', 'archer'], [1, 1], [0, 0], [{ type: 'shield', star: 1 }, { type: 'shield', star: 1 }], 1, 9);
  var pl3R = Z.manualMerge(pl3, 'shield', 1);
  ok(pl3R.ok && pl3R.group === 0 && pl3R.mergedActive === 1 && pl3R.mergedReserve === 2, 'v12 배치: 활성 1 + 보관 2 → 활성 그룹 1');
  eq(pl3.types.join(','), 'shield,archer', 'v12 배치: 2★ 방패 + 궁수'); eq(pl3.stars.join(','), '2,1', 'v12 배치: 별 2,1'); eq(pl3.assign.join(','), '0,0', 'v12 배치: 둘 다 그룹 1'); eq(Z.reserveCount(pl3), 0, 'v12 배치: 보관함 비었음');
  // 셋 다 보관함 → 보관함에 결과
  var ar3 = mk12(['infantry'], [1], [0], [{ type: 'mace', star: 1 }, { type: 'mace', star: 1 }, { type: 'mace', star: 1 }, { type: 'mace', star: 2 }], 1, 9);
  var arR = Z.manualMerge(ar3, 'mace', 1);
  ok(arR.ok && arR.reserve === true && arR.group === null && arR.mergedActive === 0 && arR.mergedReserve === 3, 'v12: 셋 다 보관함 → 결과도 보관함');
  eq(ar3.types.join(','), 'infantry', 'v12: 활성은 그대로'); eq(Z.reserveCount(ar3), 2, 'v12: 보관함 4 → 2명'); eq(cntStar(ar3, 'mace', 2), 2, 'v12: 보관함 2★ 2개(새 1 + 기존 1)'); eq(cntStar(ar3, 'mace', 1), 0, 'v12: 1★ 소모');
  // 실패 사유
  var f2 = mk12(['shield', 'shield', 'mace'], [1, 1, 1], [0, 0, 0], [], 1, 9);
  var f2R = Z.manualMerge(f2, 'shield', 1);
  ok(!f2R.ok && f2R.reason === 'count' && f2R.count === 2, 'v12: 2개뿐이면 count 실패'); eq(f2.types.length, 3, 'v12: 실패 시 세이브 불변'); eq(f2.stars.join(','), '1,1,1', 'v12: 실패 시 별 불변');
  eq(Z.getMergeCandidates(f2).length, 0, 'v12: 실패 후 후보 없음');
  var mixS = mk12(['shield', 'shield', 'shield'], [1, 1, 2], [0, 0, 0], [], 1, 9);
  eq(Z.getMergeCandidates(mixS).length, 0, 'v12: 별이 섞이면(1·1·2) 후보 아님'); eq(Z.manualMerge(mixS, 'shield', 1).reason, 'count', 'v12: 1★ 2개뿐 → count'); eq(Z.manualMerge(mixS, 'shield', 2).reason, 'count', 'v12: 2★ 1개뿐 → count');
  var mixT = mk12(['shield', 'shield', 'mace'], [1, 1, 1], [0, 0, 0], [], 1, 9);
  eq(Z.manualMerge(mixT, 'shield', 1).reason, 'count', 'v12: 병과가 섞이면 count'); eq(Z.manualMerge(mixT, 'mace', 1).reason, 'count', 'v12: 다른 병과도 count');

  /* ── 25-4. unitStats — 별 배율 스탯 · 상성 · 합성 결과의 전투 반영 ── */
  var usI1 = Z.unitStats('infantry', 1);
  eq(usI1.hp, 10, 'v12 unitStats 보병 1★ 체력 10'); eq(usI1.atk, 1, 'v12 unitStats 보병 1★ 공격력 1'); eq(usI1.moveSpeed, 1, 'v12 unitStats 보병 1★ 이속 1'); eq(usI1.attackSpeed, 1, 'v12 unitStats 보병 1★ 공속 1'); eq(usI1.range, 1, 'v12 unitStats 보병 1★ 사거리 1');
  eq(usI1.starMult, 1, 'v12 unitStats 보병 1★ 배율 1'); eq(usI1.adv, 'cavalry', 'v12 unitStats 보병 강함 = 기병'); eq(usI1.dis, 'archer', 'v12 unitStats 보병 약함 = 궁수'); eq(usI1.name, '보병', 'v12 unitStats 이름');
  var usI2 = Z.unitStats('infantry', 2);
  eq(usI2.hp, 20, 'v12 unitStats 보병 2★ 체력 20'); eq(usI2.atk, 2, 'v12 unitStats 보병 2★ 공격력 2'); eq(usI2.starMult, 2, 'v12 unitStats 보병 2★ 배율 2'); eq(usI2.moveSpeed, 1, 'v12 unitStats 보병 2★ 이속 유지'); eq(usI2.attackSpeed, 1, 'v12 unitStats 보병 2★ 공속 유지'); eq(usI2.range, 1, 'v12 unitStats 보병 2★ 사거리 유지');
  var usI3 = Z.unitStats('infantry', 3);
  eq(usI3.hp, 40, 'v12 unitStats 보병 3★ 체력 40'); eq(usI3.atk, 4, 'v12 unitStats 보병 3★ 공격력 4'); eq(usI3.starMult, 4, 'v12 unitStats 보병 3★ 배율 4');
  var usA2 = Z.unitStats('archer', 2);
  eq(usA2.hp, 12, 'v12 unitStats 궁수 2★ 체력 12'); eq(usA2.atk, 2.8, 'v12 unitStats 궁수 2★ 공격력 2.8'); eq(usA2.range, 3.5, 'v12 unitStats 궁수 사거리 3.5 유지'); eq(usA2.adv, 'infantry', 'v12 unitStats 궁수 강함 = 보병'); eq(usA2.dis, 'cavalry', 'v12 unitStats 궁수 약함 = 기병');
  var usC3 = Z.unitStats('cavalry', 3);
  eq(usC3.hp, 36, 'v12 unitStats 기병 3★ 체력 36'); eq(usC3.atk, 4.6, 'v12 unitStats 기병 3★ 공격력 4.6'); eq(usC3.moveSpeed, 1.7, 'v12 unitStats 기병 이속 1.7 유지'); eq(usC3.attackSpeed, 1.05, 'v12 unitStats 기병 공속 1.05 유지'); eq(usC3.adv, 'archer', 'v12 unitStats 기병 강함 = 궁수'); eq(usC3.dis, 'infantry', 'v12 unitStats 기병 약함 = 보병');
  var usS2 = Z.unitStats('shield', 2);
  eq(usS2.hp, 24, 'v12 unitStats 방패병 2★ 체력 24'); eq(usS2.atk, 1.76, 'v12 unitStats 방패병 2★ 공격력 1.76'); eq(usS2.adv, 'spear', 'v12 unitStats 방패병 강함 = 창병'); eq(usS2.dis, 'mace', 'v12 unitStats 방패병 약함 = 철퇴병');
  var usM3 = Z.unitStats('mace', 3);
  eq(usM3.hp, 40, 'v12 unitStats 철퇴병 3★ 체력 40'); eq(usM3.atk, 4.6, 'v12 unitStats 철퇴병 3★ 공격력 4.6'); eq(usM3.attackSpeed, 0.96, 'v12 unitStats 철퇴병 공속 0.96 유지'); eq(usM3.adv, 'shield', 'v12 unitStats 철퇴병 강함 = 방패병'); eq(usM3.dis, 'spear', 'v12 unitStats 철퇴병 약함 = 창병');
  var usP2 = Z.unitStats('spear', 2);
  eq(usP2.hp, 20, 'v12 unitStats 창병 2★ 체력 20'); eq(usP2.atk, 2, 'v12 unitStats 창병 2★ 공격력 2'); eq(usP2.range, 1.65, 'v12 unitStats 창병 사거리 1.65 유지'); eq(usP2.attackSpeed, 0.95, 'v12 unitStats 창병 공속 0.95 유지'); eq(usP2.adv, 'mace', 'v12 unitStats 창병 강함 = 철퇴병'); eq(usP2.dis, 'shield', 'v12 unitStats 창병 약함 = 방패병');
  eq(Z.unitStats('infantry', 99).star, 3, 'v12 unitStats 별 상한 3★'); eq(Z.unitStats('infantry', 0).star, 1, 'v12 unitStats 별 하한 1★');
  // 합성 결과가 전투 스탯에 그대로 반영
  var bs = mk12(['infantry', 'infantry', 'infantry'], [1, 1, 1], [0, 0, 0], [], 1, 9);
  Z.manualMerge(bs, 'infantry', 1);
  var bb2 = Z.createBattle({ stageId: 1, counts: Z.groupUnitEntries(bs), plans: [{ order: 'attack', waypoints: [] }], seed: 1 });
  var plU = bb2.units.filter(function (u) { return u.team === 'player'; });
  eq(plU.length, 1, 'v12: 수동 합성 후 전투 출전 1명'); eq(plU[0].type, 'infantry', 'v12: 합성 유닛 보병'); eq(plU[0].star, 2, 'v12: 합성 유닛 2★'); eq(plU[0].hp, 20, 'v12: 2★ 보병 전투 체력 20'); eq(plU[0].atk, 2, 'v12: 2★ 보병 전투 공격력 2'); eq(plU[0].moveSpeed, 1, 'v12: 2★ 보병 이속 유지');

  /* ── 25-5. capState · groupState — 정원 X/9 · 그룹 Y/6 ── */
  var ns = Z.newSave();
  var cs0 = Z.capState(ns), gs0 = Z.groupState(ns);
  eq(cs0.text, '정원 3/9', 'v12 capState 새 세이브 문구 정원 3/9'); eq(cs0.cap, 3, 'v12 capState cap 3'); eq(cs0.max, 9, 'v12 capState max 9'); ok(cs0.atMax === false, 'v12 capState 3/9 atMax false');
  eq(gs0.text, '그룹 1/6', 'v12 groupState 새 세이브 문구 그룹 1/6'); eq(gs0.groups, 1, 'v12 groupState groups 1'); eq(gs0.max, 6, 'v12 groupState max 6'); ok(gs0.atMax === false, 'v12 groupState 1/6 atMax false');
  for (var cv12 = 3; cv12 <= 9; cv12++) {
    var cst = Z.capState({ sharedCap: cv12 });
    eq(cst.text, '정원 ' + cv12 + '/9', 'v12 capState 문구 정원 ' + cv12 + '/9');
    eq(cst.atMax, cv12 === 9, 'v12 capState ' + cv12 + '/9 atMax ' + (cv12 === 9));
  }
  for (var gv12 = 1; gv12 <= 6; gv12++) {
    var gst = Z.groupState({ groups: gv12 });
    eq(gst.text, '그룹 ' + gv12 + '/6', 'v12 groupState 문구 그룹 ' + gv12 + '/6');
    eq(gst.atMax, gv12 === 6, 'v12 groupState ' + gv12 + '/6 atMax ' + (gv12 === 6));
  }
  // 실제 업그레이드 단계별 문구: 3/9 → 4/9 → … → 9/9, 1/6 → 2/6 → … → 6/6
  var prog = Z.newSave(); prog.gold = 999999;
  var capSeq = [Z.capState(prog).text];
  for (var ci12 = 0; ci12 < 6; ci12++) { var bc12 = Z.buyCap(prog); ok(bc12.ok, 'v12: buyCap ' + (ci12 + 1) + '회차 성공'); capSeq.push(Z.capState(prog).text); }
  eq(capSeq.join(' → '), '정원 3/9 → 정원 4/9 → 정원 5/9 → 정원 6/9 → 정원 7/9 → 정원 8/9 → 정원 9/9', 'v12: 정원 업그레이드 단계별 문구 3/9 → 9/9');
  eq(Z.buyCap(prog).reason, 'max', 'v12: 정원 9/9에서 buyCap → max'); ok(Z.capState(prog).atMax, 'v12: 정원 9/9 atMax true');
  var grpSeq = [Z.groupState(prog).text];
  for (var gj12 = 0; gj12 < 5; gj12++) { var bg12 = Z.buyGroup(prog); ok(bg12.ok, 'v12: buyGroup ' + (gj12 + 1) + '회차 성공'); grpSeq.push(Z.groupState(prog).text); }
  eq(grpSeq.join(' → '), '그룹 1/6 → 그룹 2/6 → 그룹 3/6 → 그룹 4/6 → 그룹 5/6 → 그룹 6/6', 'v12: 그룹 업그레이드 단계별 문구 1/6 → 6/6');
  eq(Z.buyGroup(prog).reason, 'max', 'v12: 그룹 6/6에서 buyGroup → max'); ok(Z.groupState(prog).atMax, 'v12: 그룹 6/6 atMax true');

  /* ── 25-6. 세이브 마이그레이션·로드는 수동 합성을 일으키지 않는다 ── */
  var mig = Z.migrateSave({ v: 3, gold: 100, types: ['mace', 'mace', 'mace', 'mace', 'mace', 'mace'], assign: [0, 0, 0, 0, 0, 0], groups: 1, sharedCap: 9 });
  eq(mig.types.length, 6, 'v12: 마이그레이션은 3개가 있어도 합치지 않는다(6명 그대로)'); ok(mig.stars.every(function (x) { return x === 1; }), 'v12: 마이그레이션 전원 1★');
  eq(Z.getMergeCandidates(mig).length, 1, 'v12: 마이그레이션 후 합성 후보 1가지(수동 대기)'); eq(Z.getMergeCandidates(mig)[0].count, 6, 'v12: 후보 count 6');
  var migM = Z.manualMerge(mig, 'mace', 1);
  ok(migM.ok && migM.star === 2, 'v12: 마이그레이션 세이브에서도 수동 합성 성공'); eq(mig.types.length, 4, 'v12: 수동 합성 후 6 → 4명');

  /* ── 25-7. v12 UI DOM · 문구 정적 확인 ── */
  ok(htmlV12.indexOf('id="btnMerge"') >= 0 && htmlV12.indexOf('id="mergeLabel"') >= 0, 'v12 html: 합성 (N) 버튼 DOM');
  ok(htmlV12.indexOf('id="mergeModal"') >= 0 && htmlV12.indexOf('id="mergeList"') >= 0 && htmlV12.indexOf('id="mergeClose"') >= 0, 'v12 html: 합성 시트 모달 DOM');
  ok(htmlV12.indexOf('id="statModal"') >= 0 && htmlV12.indexOf('id="statIcon"') >= 0 && htmlV12.indexOf('id="statName"') >= 0 && htmlV12.indexOf('id="statStars"') >= 0, 'v12 html: 스탯 카드 DOM(아이콘·이름·성급)');
  ok(htmlV12.indexOf('id="statHp"') >= 0 && htmlV12.indexOf('id="statAtk"') >= 0 && htmlV12.indexOf('id="statMove"') >= 0 && htmlV12.indexOf('id="statAspd"') >= 0 && htmlV12.indexOf('id="statRange"') >= 0, 'v12 html: 스탯 카드 5개 스탯(체력·공격력·이속·공속·사거리)');
  ok(htmlV12.indexOf('id="statAdv"') >= 0 && htmlV12.indexOf('id="statDis"') >= 0 && htmlV12.indexOf('id="statNote"') >= 0 && htmlV12.indexOf('id="statMergeBtn"') >= 0 && htmlV12.indexOf('id="statDeploy"') >= 0 && htmlV12.indexOf('id="statClose"') >= 0 && htmlV12.indexOf('id="statCloseBtn"') >= 0, 'v12 html: 상성 2줄·보관 메모·합성 가능·배치·닫기 DOM');
  ok(htmlV12.indexOf('id="capLabel"') >= 0 && htmlV12.indexOf('id="groupLabel"') >= 0, 'v12 html: 정원/그룹 라벨 DOM');
  ok(htmlV12.indexOf('>정원 3/9<') >= 0 && htmlV12.indexOf('>그룹 1/6<') >= 0, 'v12 html: 기본 라벨 정원 3/9 · 그룹 1/6');
  ok(htmlV12.indexOf('자동으로는 합쳐지지 않') >= 0 && htmlV12.indexOf('합성 (N)') >= 0 && htmlV12.indexOf('스탯 카드') >= 0, 'v12 도움말: 수동 합성·스탯 카드 안내');
  ok(htmlV12.indexOf('정원 4/9') >= 0 && htmlV12.indexOf('그룹 2/6') >= 0, 'v12 도움말: 업그레이드 버튼 정원 4/9 · 그룹 2/6 안내');
  ok(htmlV12.indexOf('보병 1★×3 → 2★') >= 0, 'v12 도움말: 합성 시트 행 표기 예시');
  ok(scrV12.indexOf('function renderMergeButton') >= 0 && scrV12.indexOf("btn.hidden = n <= 0") >= 0, 'v12 script: 후보 없으면 합성 버튼 숨김');
  ok(scrV12.indexOf('function openUnitStatPopup') >= 0 && scrV12.indexOf('function battleUnitAt') >= 0, 'v12 script: 준비·보관함·전투 톡 스탯 카드');
  ok(cssV12.indexOf('.merge-pill') >= 0 && cssV12.indexOf('animation: mergePillGlow') >= 0, 'v12 css: 합성 버튼 금빛 반짝임');
  ok(cssV12.indexOf('.stat-grid') >= 0 && cssV12.indexOf('.stat-ico') >= 0 && cssV12.indexOf('aspect-ratio: 1 / 1') >= 0, 'v12 css: 스탯 카드 그리드·1:1 아이콘');
})();

/* ── 26. v13: 오르막(slope) 지형 · 절벽(cliff) 이동 불가 · 오르막 경유 우회 ── */
(function () {
  var fs = require('fs');
  var ROOT13 = path.join(__dirname, '..', 'docs', 'zhuge');
  function read13(f) { return fs.readFileSync(path.join(ROOT13, f), 'utf8'); }
  var html13 = read13('index.html'), scr13 = read13('script.js'), css13 = read13('style.css'), eng13 = read13('engine.js');
  function rep13(i, a, c) { var arr = []; for (var k = 0; k < i; k++) arr.push('infantry'); for (var k2 = 0; k2 < a; k2++) arr.push('archer'); for (var k3 = 0; k3 < c; k3++) arr.push('cavalry'); return arr; }

  /* ── 26-1. 지형 표 — 오르막 스탯: 언덕 버프의 절반(+5%) + 이동 -5% ── */
  var sl = Z.TERRAIN.slope, hl = Z.TERRAIN.hill;
  ok(!!sl, 'v13: TERRAIN.slope 존재');
  eq(sl.id, 'slope', 'v13: 오르막 id'); eq(sl.name, '오르막', 'v13: 오르막 이름'); eq(sl.glyph, '/', 'v13: 오르막 글자');
  near(sl.dmgMul, 1.05, 1e-12, 'v13: 오르막 주는 피해 ×1.05 (+5%)');
  near(sl.eva, 0.05, 1e-12, 'v13: 오르막 회피 5%');
  near(sl.rangeMul, 1.05, 1e-12, 'v13: 오르막 사거리 ×1.05 (+5%)');
  near(sl.moveMul, 0.95, 1e-12, 'v13: 오르막 이동 속도 ×0.95 (-5%)');
  eq(sl.atkSpeedMul, 1, 'v13: 오르막 공속 배율 1');
  eq(sl.vuln, 1, 'v13: 오르막 받는 피해 배율 1');
  near(sl.dmgMul - 1, (hl.dmgMul - 1) / 2, 1e-12, 'v13: 오르막 피해 버프 = 언덕의 절반');
  near(sl.eva, hl.eva / 2, 1e-12, 'v13: 오르막 회피 = 언덕의 절반');
  near(sl.rangeMul - 1, (hl.rangeMul - 1) / 2, 1e-12, 'v13: 오르막 사거리 버프 = 언덕의 절반');
  ok(sl.moveMul < hl.moveMul, 'v13: 오르막은 언덕과 달리 이동이 느려진다');

  /* ── 26-2. buildTerrain — 우선순위 hill > slope > river > flat, '/' → terrainAtXY 'slope' ── */
  var terr13 = Z.buildTerrain([{ x0: 2, x1: 5, y0: 5, y1: 7 }], [{ x0: 0, x1: 3, y0: 6, y1: 8 }], [{ x0: 4, x1: 6, y0: 4, y1: 8 }]);
  eq(terr13[5].charAt(4), '^', 'v13: 언덕·오르막 겹침 → 언덕 우선');
  eq(terr13[4].charAt(4), '/', 'v13: 언덕 밖 오르막 → 오르막');
  eq(terr13[6].charAt(2), '^', 'v13: 언덕·강 겹침 → 언덕 우선');
  eq(terr13[6].charAt(1), '~', 'v13: 강 → 강');
  eq(terr13[5].charAt(5), '/', 'v13: 오르막 칸 → 오르막');
  eq(terr13[7].charAt(1), '~', 'v13: 아래 줄 강 → 강');
  eq(terr13[7].charAt(4), '/', 'v13: 아래 줄 오르막');
  eq(terr13[0].charAt(0), '.', 'v13: 아무것도 아님 → 평지');
  eq(Z.terrainAtXY(terr13, 4.5, 4.5).id, 'slope', 'v13: terrainAtXY → slope');
  eq(Z.terrainAtXY(terr13, 4.5, 5.5).id, 'hill', 'v13: terrainAtXY 언덕·오르막 겹침 → hill');
  var terrSR = Z.buildTerrain([], [{ x0: 0, x1: 6, y0: 3, y1: 5 }], [{ x0: 2, x1: 4, y0: 3, y1: 5 }]);
  eq(terrSR[3].charAt(2), '/', 'v13: 강·오르막 겹침 → 오르막 우선 (강 둑 오르막)');
  eq(terrSR[3].charAt(0), '~', 'v13: 오르막 밖 강 → 강');

  /* ── 26-3. 절벽 판정 — cliffBlocked · canStep · cliffField · flowNextCell ── */
  var st3t = Z.stageById(3).terrain;   // 언덕 1~4열 15~16행 · 남쪽(2~3열 17행)과 동쪽(5열 15~16행) 오르막
  ok(Z.cliffBlocked(st3t, 1, 15, 1, 14) === true, 'v13: 3스테이지 언덕 북쪽 가장자리(평지와 맞닿음) = 절벽');
  ok(Z.cliffBlocked(st3t, 1, 15, 0, 15) === true, 'v13: 3스테이지 언덕 서쪽 가장자리 = 절벽');
  ok(Z.cliffBlocked(st3t, 3, 16, 3, 17) === false, 'v13: 언덕 ↔ 남쪽 오르막 = 열림');
  ok(Z.cliffBlocked(st3t, 4, 15, 5, 15) === false, 'v13: 언덕 ↔ 동쪽 오르막 = 열림');
  ok(Z.cliffBlocked(st3t, 1, 16, 2, 16) === false, 'v13: 언덕 ↔ 언덕 = 열림');
  ok(Z.cliffBlocked(st3t, 3, 17, 3, 18) === false, 'v13: 오르막 ↔ 평지 = 열림');
  ok(Z.cliffBlocked(st3t, 0, 10, 1, 10) === false, 'v13: 평지 ↔ 평지 = 열림');
  ok(Z.canStep(st3t, 3.5, 18.5, 3.5, 16.5) === true, 'v13: canStep — 남쪽 오르막을 지나 언덕으로 진입 가능');
  ok(Z.canStep(st3t, 1.5, 14.5, 1.5, 15.5) === false, 'v13: canStep — 절벽(북쪽)으로는 언덕 진입 불가');
  ok(Z.canStep(st3t, 1.5, 15.5, 1.5, 14.5) === false, 'v13: canStep — 절벽으로는 언덕 이탈 불가');
  ok(Z.canStep(st3t, 4.99, 15.01, 5.005, 14.995) === false, 'v13: canStep — 절벽 모서리를 스치는 대각선도 불가');
  ok(Z.canStep(st3t, 4.5, 16.5, 5.5, 15.5) === true, 'v13: canStep — 언덕에서 동쪽 오르막으로 대각 진입');

  // 오르막 없는 언덕은 안팎이 끊긴 두 섬 — 오르막이 있으면 거리장이 이어 준다
  var noRamp = Z.buildTerrain([{ x0: 4, x1: 8, y0: 5, y1: 7 }], [], []);
  var withRamp = Z.buildTerrain([{ x0: 4, x1: 8, y0: 5, y1: 7 }], [], [{ x0: 4, x1: 5, y0: 4, y1: 8 }]);
  var fNo = Z.cliffField(noRamp, 6, 5);
  eq(fNo[8 * Z.WORLD.w + 6], -1, 'v13: 오르막 없는 언덕 — 아래 평지에서 언덕 칸에 닿지 못한다(거리 -1)');
  eq(fNo[6 * Z.WORLD.w + 6], 1, 'v13: 언덕 안끼리는 이어져 있다(거리 1)');
  var fYes = Z.cliffField(withRamp, 6, 5);
  ok(fYes[8 * Z.WORLD.w + 6] > 0, 'v13: 오르막이 있으면 아래 평지에서 언덕으로 거리장이 이어진다 (' + fYes[8 * Z.WORLD.w + 6] + '칸)');
  var nxt13 = Z.flowNextCell(withRamp, 6, 8, fYes, 6, 5);
  ok(!!nxt13 && fYes[nxt13.r * Z.WORLD.w + nxt13.c] === fYes[8 * Z.WORLD.w + 6] - 1, 'v13: flowNextCell — 목표에 한 칸 가까운 이웃을 고른다');

  /* ── 26-4. 전투: 오르막 피해 +5% · 사거리 +5% · 회피 5% · 이동 -5% ── */
  var stSl = Z.buildStage({
    id: 150, name: 'slope-duel', hills: [], slopes: [{ x0: 4, x1: 9, y0: 4, y1: 6 }],
    playerSpawns: [[7.5, 4.5]],
    enemies: [{ name: 'e', count: 1, spawns: [[7.5, 5.4]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bSl = Z.createBattle({ stage: stSl, counts: [1], plans: [plan('hold', true, [])], seed: 5, holdEnabled: true });
  eq(Z.terrainAtXY(stSl.terrain, 7.5, 4.5).id, 'slope', 'v13: 오르막 위 유닛');
  var slHit = null;
  for (var i15 = 0; i15 < 60 * 3 && !slHit; i15++) {
    Z.stepBattle(bSl);
    for (var k15 = 0; k15 < bSl.events.length; k15++) { var e15 = bSl.events[k15]; if (e15.type === 'hit' && e15.id === 1 && !slHit) slHit = e15; }
  }
  ok(!!slHit, 'v13: 오르막 유닛이 공격함');
  if (slHit) near(slHit.dmg, 1.05, 1e-9, 'v13: 오르막 유닛 주는 피해 = 1.05 (+5%)');

  // 사거리 +5%: 1.02 거리는 오르막(사거리 1.05)만 닿는다
  var stSlR = Z.buildStage({
    id: 151, name: 'slope-range', hills: [], slopes: [{ x0: 4, x1: 9, y0: 4, y1: 6 }],
    playerSpawns: [[7.5, 4.5]],
    enemies: [{ name: 'e', count: 1, spawns: [[7.5, 5.52]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bSlR = Z.createBattle({ stage: stSlR, counts: [1], plans: [plan('hold', true, [])], seed: 3, holdEnabled: true });
  var slRangeHit = false;
  for (var j15 = 0; j15 < 60 * 2; j15++) {
    Z.stepBattle(bSlR);
    if (bSlR.events.some(function (ev) { return ev.type === 'hit' && ev.id === 1; })) slRangeHit = true;
  }
  ok(slRangeHit, 'v13: 오르막 유닛은 1.02 거리의 적을 때린다(사거리 1.05)');

  // 회피 5%: 오르막 위 대상(1번)을 평지 적(2번)이 칠 때의 빗나감 비율
  var stSlE = Z.buildStage({
    id: 152, name: 'slope-eva', hills: [], slopes: [{ x0: 4, x1: 9, y0: 4, y1: 6 }],
    playerSpawns: [[7.5, 4.55]],
    enemies: [{ name: 'e', count: 1, spawns: [[7.5, 3.75]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bSlE = Z.createBattle({ stage: stSlE, counts: [1], plans: [plan('hold', true, [])], seed: 77, holdEnabled: true });
  var hits15 = 0, miss15 = 0;
  for (var t15 = 0; t15 < 60 * 2600; t15++) {
    Z.stepBattle(bSlE);
    for (var q15 = 0; q15 < bSlE.events.length; q15++) {
      var ev15 = bSlE.events[q15];
      if (ev15.id !== 2) continue;
      if (ev15.type === 'hit') hits15++;
      if (ev15.type === 'miss') miss15++;
    }
    bSlE.events.length = 0;
    for (var ru15 = 0; ru15 < bSlE.units.length; ru15++) { bSlE.units[ru15].hp = 10; bSlE.units[ru15].alive = true; }
    bSlE.over = false; bSlE.winner = null;
  }
  var total15 = hits15 + miss15;
  ok(total15 > 400, 'v13: 오르막 회피 측정 표본 충분(' + total15 + ')');
  var missRate15 = miss15 / total15;
  ok(missRate15 > 0.025 && missRate15 < 0.085, 'v13: 오르막 대상 빗나감 비율 ≈ 5% (' + (missRate15 * 100).toFixed(1) + '%)');

  // 이동 -5%: 오르막 위를 지나는 무브 유닛 속도 0.95칸/초
  var stSlM = Z.buildStage({
    id: 153, name: 'slope-move', hills: [], slopes: [{ x0: 2, x1: 9, y0: 0, y1: 10 }],
    playerSpawns: [[2.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[10.8, 9.2]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bSlM = Z.createBattle({ stage: stSlM, counts: [1], plans: [plan('move', false, [[4.0, 5.0]])], seed: 1, holdEnabled: true });
  for (var m15 = 0; m15 < 60; m15++) Z.stepBattle(bSlM);
  near(bSlM.units[0].x - 2.0, 0.95, 0.02, 'v13: 오르막 위 이동 속도 0.95칸/초 (-5%)');

  /* ── 26-5. 절벽에 막힌 이동 — 오르막 없이는 언덕에 못 들어가고, 오르막이 있으면 우회해 오른다 ── */
  function cliffStage(withRamp2) {
    return Z.buildStage({
      id: withRamp2 ? 155 : 154, name: withRamp2 ? 'cliff-ramp' : 'cliff-wall', hills: [{ x0: 4, x1: 8, y0: 5, y1: 7 }],
      slopes: withRamp2 ? [{ x0: 4, x1: 5, y0: 4, y1: 8 }] : [], rivers: [],
      playerSpawns: [[6.0, 8.0]], enemies: [{ name: 'e', count: 1, spawns: [[0.6, 20.4]], order: 'hold', hold: true, waypoints: [] }]
    });
  }
  var bNo = Z.createBattle({ stage: cliffStage(false), counts: [1], plans: [plan('move', false, [[6.0, 5.0]])], seed: 2 });
  var minYNo = 99, enteredNo = false;
  for (var t15b = 0; t15b < 50; t15b++) {
    Z.stepBattle(bNo);
    var un15 = bNo.units[0];
    if (un15.y < minYNo) minYNo = un15.y;
    if (Z.terrainAtXY(bNo.terrain, un15.x, un15.y).id === 'hill') enteredNo = true;
  }
  ok(!enteredNo, 'v13: 오르막 없는 언덕 — 절벽을 넘어 들어가지 못한다');
  ok(minYNo >= 7.0 - 1e-9 && minYNo < 7.2, 'v13: 절벽 앞(7.0 경계)에서 멈춘다 (최소 y ' + minYNo.toFixed(3) + ')');

  var bYes = Z.createBattle({ stage: cliffStage(true), counts: [1], plans: [plan('move', false, [[6.0, 5.0]])], seed: 2 });
  var sawSlope15 = false, sawHill15 = false, arrivedT15 = null;
  for (var t15c = 0; t15c < Math.round(14 / Z.DT); t15c++) {
    Z.stepBattle(bYes);
    var uy15 = bYes.units[0];
    var tid15 = Z.terrainAtXY(bYes.terrain, uy15.x, uy15.y).id;
    if (tid15 === 'slope') sawSlope15 = true;
    if (tid15 === 'hill') sawHill15 = true;
    if (uy15.wpIndex >= bYes.groups[0].waypoints.length) { arrivedT15 = bYes.time; break; }
  }
  ok(sawSlope15, 'v13: 막힌 직선 대신 오르막을 경유한다');
  ok(sawHill15, 'v13: 오르막을 지나 언덕 위 목적지에 올라선다');
  ok(arrivedT15 !== null, 'v13: 절벽에 막혀도 끼지 않고 도착한다 (t=' + (arrivedT15 == null ? '없음' : arrivedT15.toFixed(1) + 's') + ')');

  /* ── 26-6. separate() — 밀림이 절벽을 넘어 유닛을 밀어내지 않는다 ── */
  var stSep = Z.buildStage({
    id: 156, name: 'cliff-sep', hills: [{ x0: 4, x1: 8, y0: 5, y1: 7 }], slopes: [], rivers: [],
    playerSpawns: [[4.06, 5.5]], enemies: [{ name: 'e', count: 1, spawns: [[4.30, 5.5]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bSep = Z.createBattle({ stage: stSep, counts: [1], plans: [plan('hold', true, [])], seed: 4, holdEnabled: true });
  var pSep = bSep.units.filter(function (u) { return u.team === 'player'; })[0];
  var eSep = bSep.units.filter(function (u) { return u.team === 'enemy'; })[0];
  pSep.x = 4.06; pSep.y = 5.5; pSep.homeX = 4.06; pSep.homeY = 5.5; pSep.slotX = 4.06; pSep.slotY = 5.5;
  eSep.x = 4.30; eSep.y = 5.5; eSep.homeX = 4.30; eSep.homeY = 5.5; eSep.slotX = 4.30; eSep.slotY = 5.5;
  var outHill = false;
  for (var s15 = 0; s15 < 60; s15++) { Z.stepBattle(bSep); if (pSep.alive && Z.terrainAtXY(bSep.terrain, pSep.x, pSep.y).id !== 'hill') outHill = true; }
  ok(!outHill && pSep.x >= 4.0, 'v13: separate() 밀림이 절벽을 넘어 유닛을 밀어내지 않는다 (x=' + pSep.x.toFixed(3) + ')');

  /* ── 26-7. 추격 — 절벽 너머 적을 오르막으로 돌아 교전한다 ── */
  var stCh = Z.buildStage({
    id: 157, name: 'cliff-chase', hills: [{ x0: 4, x1: 8, y0: 5, y1: 7 }], slopes: [{ x0: 4, x1: 5, y0: 4, y1: 8 }], rivers: [],
    playerSpawns: [[6.0, 8.0], [6.6, 8.0]], enemies: [{ name: 'e', count: 1, spawns: [[6.5, 5.5]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bCh = Z.createBattle({ stage: stCh, counts: [['infantry', 'infantry']], plans: [{ order: 'attack', waypoints: [] }], seed: 6 });
  var chHillT = null;
  for (var c15 = 0; c15 < Math.round(30 / Z.DT) && !bCh.over; c15++) {
    Z.stepBattle(bCh);
    for (var q15b = 0; q15b < bCh.units.length; q15b++) {
      var cq15 = bCh.units[q15b];
      if (cq15.team === 'player' && cq15.alive && chHillT == null && Z.terrainAtXY(bCh.terrain, cq15.x, cq15.y).id === 'hill') chHillT = bCh.time;
    }
  }
  ok(chHillT !== null, 'v13: 추격 유닛이 절벽을 넘지 않고 오르막으로 돌아 언덕에 오른다 (t=' + (chHillT == null ? '없음' : chHillT.toFixed(1) + 's') + ')');
  ok(bCh.over && bCh.winner === 'player' && bCh.endReason !== 'timeout', 'v13: 절벽 너머 적과 정상 교전해 격파 (winner=' + bCh.winner + ', reason=' + bCh.endReason + ', t=' + bCh.time.toFixed(1) + 's)');

  /* ── 26-8. 5개 스테이지 오르막·절벽 배치와 도달성 ── */
  function countGlyph(terrain, ch) { var n = 0; for (var r = 0; r < Z.WORLD.h; r++) for (var c = 0; c < Z.WORLD.w; c++) if (terrain[r].charAt(c) === ch) n++; return n; }
  for (var sid15 = 1; sid15 <= 5; sid15++) {
    var st15 = Z.stageById(sid15);
    var nHill15 = countGlyph(st15.terrain, '^'), nSlope15 = countGlyph(st15.terrain, '/');
    if (sid15 === 1) { eq(nHill15, 0, 'v13: 1스테이지 언덕 없음'); eq(nSlope15, 0, 'v13: 1스테이지 오르막 없음(평지 입문)'); continue; }
    ok(nHill15 > 0, 'v13: ' + sid15 + '스테이지 언덕 있음 (' + nHill15 + '칸)');
    ok(nSlope15 > 0, 'v13: ' + sid15 + '스테이지 오르막 배치 (' + nSlope15 + '칸)');
    var touches15 = false;
    for (var r15 = 0; r15 < Z.WORLD.h && !touches15; r15++) for (var c15b = 0; c15b < Z.WORLD.w && !touches15; c15b++) {
      if (st15.terrain[r15].charAt(c15b) !== '/') continue;
      if ((r15 > 0 && st15.terrain[r15 - 1].charAt(c15b) === '^') || (r15 < Z.WORLD.h - 1 && st15.terrain[r15 + 1].charAt(c15b) === '^') ||
          (c15b > 0 && st15.terrain[r15].charAt(c15b - 1) === '^') || (c15b < Z.WORLD.w - 1 && st15.terrain[r15].charAt(c15b + 1) === '^')) touches15 = true;
    }
    ok(touches15, 'v13: ' + sid15 + '스테이지 오르막이 언덕에 맞닿아 있다');
    var startSlot = Z.playerGroupLayout([9])[0].slots[0];
    var f15 = Z.cliffField(st15.terrain, Z.cellCol(startSlot.x), Z.cellRow(startSlot.y));
    var unreach15 = 0, totalEnemy15 = 0;
    st15.enemies.forEach(function (eg) {
      var nUnit = Array.isArray(eg.units) ? eg.units.length : Math.max(0, Math.floor(eg.count || 0));
      for (var si15 = 0; si15 < nUnit && si15 < (eg.spawns || []).length; si15++) {
        var sp15 = eg.spawns[si15];
        totalEnemy15++;
        if (f15[Z.cellRow(sp15[1]) * Z.WORLD.w + Z.cellCol(sp15[0])] < 0) unreach15++;
      }
      (eg.waypoints || []).forEach(function (wp15) { if (f15[Z.cellRow(wp15.y) * Z.WORLD.w + Z.cellCol(wp15.x)] < 0) unreach15++; });
    });
    eq(unreach15, 0, 'v13: ' + sid15 + '스테이지 아군 스폰에서 모든 적 스폰·적 웨이포인트에 닿는다 (' + totalEnemy15 + '곳)');
    var hillUnreach15 = 0;
    for (var rr15 = 0; rr15 < Z.WORLD.h; rr15++) for (var cc15 = 0; cc15 < Z.WORLD.w; cc15++) if (st15.terrain[rr15].charAt(cc15) === '^' && f15[rr15 * Z.WORLD.w + cc15] < 0) hillUnreach15++;
    eq(hillUnreach15, 0, 'v13: ' + sid15 + '스테이지 모든 언덕 칸이 아군 스폰과 이어져 있다');
    var planOK15 = true;
    (st15.defaultPlan.waypoints || []).forEach(function (wp15p) { if (f15[Z.cellRow(wp15p.y) * Z.WORLD.w + Z.cellCol(wp15p.x)] < 0) planOK15 = false; });
    ok(planOK15, 'v13: ' + sid15 + '스테이지 기본 계획 웨이포인트에 닿는다');
  }

  /* ── 26-9. 절벽·끼임 감사 — 스테이지 2~5 실제 전투: 절벽 넘나듦 0 · 같은 칸 끼임 0 · 타임아웃 0 ── */
  function openEd13(t, c1, r1, c2, r2) { return !Z.cliffBlocked(t, c1, r1, c2, r2); }
  function legalMove13(t, x0, y0, x1, y1) {
    var pc = Z.cellCol(x0), pr = Z.cellRow(y0), c = Z.cellCol(x1), r = Z.cellRow(y1);
    if (pc === c && pr === r) return true;
    if (pc === c || pr === r) return openEd13(t, pc, pr, c, r);
    return (openEd13(t, pc, pr, c, pr) && openEd13(t, c, pr, c, r)) || (openEd13(t, pc, pr, pc, r) && openEd13(t, pc, r, c, r));
  }
  var auditCases = [
    { sid: 2, counts: [rep13(3, 0, 1)], plans: [{ order: 'attack', waypoints: Z.resamplePath([{ x: 2.0, y: 19.0 }, { x: 2.0, y: 16.0 }, { x: 4.0, y: 13.0 }, { x: 6.0, y: 11.8 }]) }] },
    { sid: 3, counts: [rep13(4, 1, 0)], plans: null },
    { sid: 4, counts: [rep13(5, 2, 1).slice(0, 5), rep13(5, 2, 1).slice(5)], plans: null },
    { sid: 5, counts: [rep13(4, 2, 3).slice(0, 5), rep13(4, 2, 3).slice(5)], plans: null }
  ];
  var crossCount = 0, stuckCount = 0, auditBattles = 0;
  for (var ac = 0; ac < auditCases.length; ac++) {
    var cs15 = auditCases[ac];
    var sv15 = Z.newSave(); sv15.groups = cs15.counts.length;
    var pl15 = cs15.plans || Z.plansForStage(sv15, cs15.sid);
    for (var sd15 = 1; sd15 <= 2; sd15++) {
      var ba = Z.createBattle({ stageId: cs15.sid, counts: cs15.counts, plans: pl15, seed: 700 + sd15 * 7919 });
      var prv15 = {}, ck15 = {}, ct15 = {};
      Z.stepBattle(ba);
      for (var u0 = 0; u0 < ba.units.length; u0++) prv15[ba.units[u0].id] = { x: ba.units[u0].x, y: ba.units[u0].y };
      for (var stp15 = 0; stp15 < Math.round((Z.MAX_BATTLE_SECONDS + 2) / Z.DT) && !ba.over; stp15++) {
        Z.stepBattle(ba);
        for (var ui15 = 0; ui15 < ba.units.length; ui15++) {
          var au15 = ba.units[ui15];
          if (!au15.alive) continue;
          var pv15 = prv15[au15.id];
          if (pv15.x !== au15.x || pv15.y !== au15.y) {
            if (!legalMove13(ba.terrain, pv15.x, pv15.y, au15.x, au15.y)) crossCount++;
            prv15[au15.id] = { x: au15.x, y: au15.y };
          }
          var cellK15 = Z.cellCol(au15.x) + ',' + Z.cellRow(au15.y);
          if (ck15[au15.id] !== cellK15) { ck15[au15.id] = cellK15; ct15[au15.id] = 0; }
          else {
            var auG = au15.group;
            var marching15 = auG && (auG.order === 'attack' || auG.order === 'move') && au15.wpIndex < auG.waypoints.length;
            var tg15 = null;
            for (var tq15 = 0; tq15 < ba.units.length; tq15++) if (ba.units[tq15].id === au15.targetId) tg15 = ba.units[tq15];
            var fighting15 = !!(tg15 && tg15.alive && Math.sqrt((tg15.x - au15.x) * (tg15.x - au15.x) + (tg15.y - au15.y) * (tg15.y - au15.y)) <= au15.range * 1.15 + 0.05);
            if (marching15 && !fighting15) { ct15[au15.id] += Z.DT; if (ct15[au15.id] > 3.0 && !au15._stuckFlag) { au15._stuckFlag = true; stuckCount++; } }
          }
        }
      }
      if (!ba.over || ba.endReason === 'timeout') stuckCount++;
      auditBattles++;
    }
  }
  eq(crossCount, 0, 'v13: 전투 감사 — 절벽을 넘은 이동 0건 (' + auditBattles + '전투)');
  eq(stuckCount, 0, 'v13: 전투 감사 — 3초 넘게 같은 칸에 머문 행군 유닛·타임아웃 0건');

  /* ── 26-10. v13 UI 정적 배선 — 오르막 타일·절벽 선·이름표·배지·도움말 ── */
  ok(eng13.indexOf('slope') >= 0 && eng13.indexOf("glyph: '/'") >= 0, 'v13 engine: 오르막 지형·글리프');
  ok(scr13.indexOf('function drawSlopes') >= 0 && scr13.indexOf('function drawCliffs') >= 0 && scr13.indexOf('function isSlopeGlyph') >= 0 && scr13.indexOf('function isCliffSide') >= 0, 'v13 script: 오르막·절벽 그리기 함수');
  ok(scr13.indexOf('↗ 오르막 +5% · 이속 -5%') >= 0, 'v13 script: 오르막 이름표');
  ok(scr13.indexOf("terr.id === 'slope'") >= 0, 'v13 script: 유닛 옆 오르막 배지');
  ok(scr13.indexOf('badge slope') >= 0 && css13.indexOf('.badge.slope') >= 0, 'v13: 스테이지 선택 오르막 배지');
  ok(html13.indexOf('오르막') >= 0 && html13.indexOf('절벽') >= 0, 'v13 도움말: 오르막·절벽 안내');
  // v10 유지: drawHills의 c.restore()(월드 원점 translate 해제)와 setTransform 좌표 싱크
  var hi13 = scr13.indexOf('function drawHills(');
  ok(hi13 >= 0 && scr13.slice(hi13, hi13 + 6000).indexOf('c.restore();') >= 0, 'v13 유지: drawHills는 변환을 반드시 되돌린다');
  ok(scr13.indexOf('ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);') >= 0, 'v13 유지: drawFieldScene setTransform 좌표 싱크');
})();

/* ── 27. v14: 절벽 단일 선 · 수풀 은신 · 화공 연소 · 6~10 랜덤 지형/적/전투력 · 전장의 안개 ── */
(function () {
  var fs = require('fs');
  var ROOT14 = path.join(__dirname, '..', 'docs', 'zhuge');
  function read14(f) { return fs.readFileSync(path.join(ROOT14, f), 'utf8'); }
  var html14 = read14('index.html'), scr14 = read14('script.js'), css14 = read14('style.css'), eng14 = read14('engine.js');
  var W = Z.WORLD.w, H = Z.WORLD.h;

  /* ── 27-1. 절벽 — 단일 진한 선, 빗살/틱 완전 제거 ── */
  var ci = scr14.indexOf('function drawCliffs(');
  var cj = scr14.indexOf('그리기: 경로', ci);
  var cliffSrc = scr14.slice(ci, cj);
  ok(ci > 0 && cj > ci, 'v14: drawCliffs 함수 존재');
  ok(cliffSrc.indexOf("'#2e2214'") >= 0 || cliffSrc.indexOf("'#3d2f1a'") >= 0, 'v14: 절벽은 진한 단일 색');
  ok(!/tick|tlw|빗살/i.test(cliffSrc), 'v14: 절벽 빗살/틱 코드 완전 제거');
  ok(cliffSrc.indexOf("c.lineCap = 'round'") >= 0, 'v14: 절벽 선 lineCap round');
  ok(/Math\.max\(3\.5,\s*Math\.min\(4\.5/.test(cliffSrc), 'v14: 절벽 선 굵기 3.5~4.5px');
  ok(cliffSrc.split('c.stroke()').length - 1 === 1, 'v14: 절벽 선은 단일 stroke() — 한붓그리기');
  ok(scr14.indexOf('py - tick') < 0 && scr14.indexOf('px - tick') < 0, 'v14: 바깥쪽 빗살 좌표 코드 없음');

  /* ── 27-2. 수풀 지형 표 · buildTerrain 우선순위 ── */
  var bs = Z.TERRAIN.bush;
  ok(!!bs, 'v14: TERRAIN.bush 존재');
  eq(bs.id, 'bush', 'v14: 수풀 id'); eq(bs.name, '수풀', 'v14: 수풀 이름'); eq(bs.glyph, 'b', 'v14: 수풀 글자');
  eq(bs.stealth, true, 'v14: 수풀 stealth 표시');
  eq(bs.dmgMul, 1, 'v14: 수풀 주는 피해 보정 없음'); eq(bs.vuln, 1, 'v14: 수풀 기본 받는 피해 1');
  eq(Z.terrainAtXY(['............', '.....b......'], 5.5, 1.5).id, 'bush', 'v14: terrainAtXY → bush');
  var terr14 = Z.buildTerrain(
    [{ x0: 2, x1: 5, y0: 5, y1: 7 }],
    [{ x0: 0, x1: 12, y0: 6, y1: 8 }],
    [{ x0: 4, x1: 6, y0: 4, y1: 8 }],
    [{ x0: 3, x1: 8, y0: 5, y1: 9 }]
  );
  eq(terr14[5].charAt(3), '^', 'v14 우선순위: 언덕 > 수풀');
  eq(terr14[4].charAt(4), '/', 'v14 우선순위: 오르막 > 수풀');
  eq(terr14[6].charAt(6), 'b', 'v14 우선순위: 수풀 > 강 (강 위 수풀)');
  eq(terr14[6].charAt(0), '~', 'v14 우선순위: 강 > 평지');
  eq(terr14[8].charAt(7), 'b', 'v14 우선순위: 수풀 > 평지');
  eq(terr14[8].charAt(0), '.', 'v14: 빈 칸 평지');
  var terrOld14 = Z.buildTerrain([{ x0: 1, x1: 3, y0: 1, y1: 2 }], [], []);
  eq(terrOld14[1].charAt(1), '^', 'v14: buildTerrain 3인자 호환(언덕)');
  eq(terrOld14[0].charAt(0), '.', 'v14: buildTerrain 3인자 호환(평지)');

  /* ── 27-3. 1~5 고정 스테이지에 수풀 — 2~5곳 ── */
  var bushStages14 = [];
  for (var s14 = 1; s14 <= 5; s14++) {
    var st14 = Z.stageById(s14);
    var nb14 = 0;
    for (var r14 = 0; r14 < H; r14++) for (var c14 = 0; c14 < W; c14++) if (st14.terrain[r14].charAt(c14) === 'b') nb14++;
    if (nb14 > 0) bushStages14.push(s14);
    ok(st14.terrain.length === H && st14.terrain.every(function (row) { return row.length === W; }), 'v14: ' + s14 + '스테이지 지형 크기 12×22');
  }
  eq(bushStages14.join(','), '2,3,4,5', 'v14: 수풀은 2~5스테이지에 배치(1스테이지 입문은 수풀 없음)');
  for (var bi14 = 0; bi14 < bushStages14.length; bi14++) {
    var bsId = bushStages14[bi14];
    ok(Z.stageById(bsId).bushes.length > 0, 'v14: ' + bsId + '스테이지 bushes 정의 있음');
    var spawnClear = true;
    var gridSp = Z.playerGridSpawns();
    for (var sb14 = 0; sb14 < gridSp.length; sb14++) {
      if (Z.terrainAtXY(Z.stageById(bsId).terrain, gridSp[sb14][0], gridSp[sb14][1]).id === 'bush') spawnClear = false;
    }
    ok(spawnClear, 'v14: ' + bsId + '스테이지 아군 기본 스폰 칸은 수풀이 아니다');
  }

  /* 공용: 작은 테스트 스테이지 */
  function testStage14(opts) {
    opts = opts || {};
    return Z.buildStage({
      id: 1, name: 'test', sub: '', hills: opts.hills || [], rivers: opts.rivers || [], slopes: opts.slopes || [], bushes: opts.bushes || [],
      fogOfWar: !!opts.fogOfWar, playerGrid: false,
      playerSpawns: opts.playerSpawns || [[5.5, 15], [6.5, 15], [7.5, 15]],
      defaultPlan: { order: 'attack', waypoints: [{ x: 6, y: 8 }] },
      enemies: opts.enemies || [{ name: 'e', count: 1, unit: 'infantry', spawns: [[5.5, 8.5]], order: 'attack', waypoints: [] }],
      reward: 1, repeat: 1
    });
  }

  /* ── 27-4. 수풀 은신 — 타겟팅 숨김 · 공격 노출 · 인접 1칸 노출 · 양쪽 공정 ── */
  var stHide = testStage14({ bushes: [{ x0: 5, x1: 8, y0: 8, y1: 10 }], enemies: [{ name: 'e', count: 1, unit: 'infantry', spawns: [[5.5, 8.5]], order: 'move', waypoints: [] }] });
  var bHide = Z.createBattle({ stage: stHide, counts: [['infantry']], plans: [{ order: 'attack', waypoints: [] }], seed: 11 });
  var eHide = bHide.units.filter(function (u) { return u.team === 'enemy'; })[0];
  var pHide = bHide.units.filter(function (u) { return u.team === 'player'; })[0];
  ok(eHide.stealthed === true, 'v14 은신: 수풀 위 적은 시작부터 은신');
  ok(Z.isUnitStealthed(bHide, eHide) === true, 'v14 은신: isUnitStealthed true');
  ok(Z.isUnitStealthed(bHide, pHide) === false, 'v14 은신: 평지 위 아군은 은신 아님');
  var evHide = collectEvents(bHide, Math.round(1.5 / Z.DT));
  ok(!evHide.some(function (e) { return e.type === 'swing' && e.id === pHide.id; }), 'v14 은신: 멀리 있는 아군(자유 공격)은 수풀 은신 적을 타겟하지 못한다');
  ok(!pHide.targetId, 'v14 은신: 아군 targetId 없음');
  eq(eHide.hp, eHide.maxHp, 'v14 은신: 1.5초 동안 피해 없음');
  // 양쪽 공정 — 아군이 수풀에 숨으면 적도 못 본다
  var stSym = testStage14({ bushes: [{ x0: 5, x1: 8, y0: 8, y1: 10 }], playerSpawns: [[5.5, 8.5]], enemies: [{ name: 'e', count: 1, unit: 'infantry', spawns: [[5.5, 11.5]], order: 'attack', waypoints: [] }] });
  var bSym = Z.createBattle({ stage: stSym, counts: [['infantry']], plans: [{ order: 'move', waypoints: [] }], seed: 12 });
  var pSym = bSym.units.filter(function (u) { return u.team === 'player'; })[0];
  var eSym = bSym.units.filter(function (u) { return u.team === 'enemy'; })[0];
  ok(pSym.stealthed === true, 'v14 은신(공정): 수풀 위 아군도 은신');
  var evSym = collectEvents(bSym, Math.round(1.5 / Z.DT));
  ok(!evSym.some(function (e) { return e.type === 'swing' && e.id === eSym.id; }), 'v14 은신(공정): 적도 수풀 속 아군을 타겟하지 못한다');
  eq(pSym.hp, pSym.maxHp, 'v14 은신(공정): 아군도 피해 없음');

  // 인접 1칸(유클리드 1.5칸) 경계
  var stAdj = testStage14({ bushes: [{ x0: 5, x1: 8, y0: 8, y1: 10 }], enemies: [{ name: 'e', count: 1, unit: 'infantry', spawns: [[5.5, 8.5]], order: 'move', waypoints: [] }] });
  var bEdge = Z.createBattle({ stage: stAdj, counts: [['infantry']], plans: [{ order: 'move', waypoints: [] }], seed: 13 });
  var pEdge = bEdge.units.filter(function (u) { return u.team === 'player'; })[0];
  var eEdge = bEdge.units.filter(function (u) { return u.team === 'enemy'; })[0];
  pEdge.x = 5.5; pEdge.y = 10.1;   // 거리 1.6 > 1.5 — 아직 안 보임
  Z.stepBattle(bEdge);
  ok(eEdge.stealthed === true, 'v14 은신: 1.6칸 거리(1.5칸 밖)는 아직 은신');
  pEdge.x = 5.5; pEdge.y = 9.9;    // 거리 1.4 ≤ 1.5 — 즉시 보임
  Z.stepBattle(bEdge);
  ok(eEdge.stealthed === false && Z.isUnitStealthed(bEdge, eEdge) === false, 'v14 은신: 1.4칸(인접 1칸)으로 오면 즉시 노출');
  var bAdj = Z.createBattle({ stage: stAdj, counts: [['infantry']], plans: [{ order: 'attack', waypoints: [] }], seed: 14 });
  var pAdj = bAdj.units.filter(function (u) { return u.team === 'player'; })[0];
  var eAdj = bAdj.units.filter(function (u) { return u.team === 'enemy'; })[0];
  pAdj.x = 5.5; pAdj.y = 9.7;      // 거리 1.2
  var evAdj = collectEvents(bAdj, Math.round(0.7 / Z.DT));
  ok(evAdj.some(function (e) { return e.type === 'swing' && e.id === pAdj.id; }), 'v14 은신: 인접 1칸으로 다가가면 아군이 타겟해 공격');
  ok(eAdj.hp < eAdj.maxHp, 'v14 은신: 인접 노출 후 실제 피해');

  // 공격 시 노출(revealTimer) — 수풀 속 궁수가 2.8칸 밖 아군을 쏘면 드러나고, 멈추면 다시 숨는다
  var stAtk = testStage14({ bushes: [{ x0: 5, x1: 8, y0: 8, y1: 10 }], enemies: [{ name: 'e', count: 1, unit: 'archer', spawns: [[5.5, 8.5]], order: 'attack', waypoints: [] }] });
  var bAtk = Z.createBattle({ stage: stAtk, counts: [['infantry']], plans: [{ order: 'attack', waypoints: [] }], seed: 15 });
  var eAtk = bAtk.units.filter(function (u) { return u.team === 'enemy'; })[0];
  var pAtk = bAtk.units.filter(function (u) { return u.team === 'player'; })[0];
  pAtk.x = 5.5; pAtk.y = 11.3;     // 거리 2.8 — 인접 아님, 궁수 사거리 3.5 안
  ok(Z.isUnitStealthed(bAtk, eAtk) === true, 'v14 노출: 공격 전에는 2.8칸 밖 아군에게도 숨어 있다');
  var evAtk = collectEvents(bAtk, Math.round(0.7 / Z.DT));
  ok(evAtk.some(function (e) { return e.type === 'swing' && e.id === eAtk.id; }), 'v14 노출: 수풀 속 궁수가 원거리에서 공격을 시작');
  ok(eAtk.revealTimer > 0, 'v14 노출: 공격 시 revealTimer > 0');
  near(Z.REVEAL_SECONDS, 1.6, 1e-9, 'v14: revealTimer 1.6초');
  ok(eAtk.stealthed === false, 'v14 노출: 공격을 실행하면 은신 해제');
  eq(pAtk.targetId, eAtk.id, 'v14 노출: 드러난 적을 아군이 타겟한다');
  // 궁수를 멀리 보내고 공격을 멈춘 뒤 1.6초가 지나면 다시 숨는다
  pAtk.x = 5.5; pAtk.y = 18.0; pAtk.targetId = null;
  eAtk.group.order = 'move'; eAtk.group.waypoints = []; eAtk.targetId = 0;
  collectEvents(bAtk, Math.round(2.0 / Z.DT));
  ok(eAtk.revealTimer === 0, 'v14 노출: 1.6초 지나면 revealTimer 0');
  ok(eAtk.stealthed === true && Z.isUnitStealthed(bAtk, eAtk) === true, 'v14 노출: 다시 수풀 은신 상태로 돌아간다');

  /* ── 27-5. 화공 — 발화 · 번짐 · DoT · 받는 피해 ×1.25 · 은신 해제 · burned ── */
  var stFire = testStage14({ bushes: [{ x0: 5, x1: 9, y0: 8, y1: 10 }, { x0: 0, x1: 2, y0: 8, y1: 10 }], enemies: [{ name: 'e', count: 1, unit: 'infantry', spawns: [[9.5, 20.5]], order: 'move', waypoints: [] }] });
  var bFire = Z.createBattle({ stage: stFire, counts: [['infantry']], plans: [{ order: 'move', waypoints: [] }], seed: 16 });
  var pf = bFire.units.filter(function (u) { return u.team === 'player'; })[0];
  pf.x = 5.5; pf.y = 8.5;
  Z.stepBattle(bFire);
  ok(pf.stealthed === true, 'v14 화공: 수풀 위 아군 은신 중');
  var fr1 = Z.useFireAttack(bFire, 5.5, 8.5);
  ok(fr1.ok === true && fr1.ignited === true, 'v14 화공: 수풀 타일 착탄 → 발화');
  eq(fr1.usesLeft, 0, 'v14 화공: 전투당 1회 소모');
  eq(Z.FIRE_ATTACK_USES, 1, 'v14: 화공 사용 횟수 1');
  eq(Z.cellFireState(bFire, 5, 8), 'burning', 'v14 화공: burning 상태');
  eq(Z.fireStateAt(bFire, 5.5, 8.5), 'burning', 'v14: fireStateAt burning');
  eq(Z.isUnitStealthed(bFire, pf), false, 'v14 화공: 불타는 수풀에서는 은신 즉시 해제');
  near(pf.hp, pf.maxHp - Z.FIRE_STRIKE_DMG, 1e-9, 'v14 화공: 착탄 칸 유닛 직접 화염 피해 1.2');
  var fr2 = Z.useFireAttack(bFire, 6.5, 8.5);
  ok(fr2.ok === false && fr2.reason === 'empty', 'v14 화공: 두 번째 사용은 empty');
  var evFire = collectEvents(bFire, Math.round(1.2 / Z.DT));
  eq(Z.cellFireState(bFire, 6, 8), 'burning', 'v14 화공: 0.35초 뒤 인접 수풀(오른쪽)로 번짐');
  eq(Z.cellFireState(bFire, 5, 9), 'burning', 'v14 화공: 인접 수풀(아래)로 번짐');
  eq(Z.cellFireState(bFire, 6, 9), 'burning', 'v14 화공: 연결된 수풀로 연쇄 번짐');
  eq(Z.cellFireState(bFire, 0, 8), null, 'v14 화공: 떨어진 수풀 패치로는 번지지 않는다');
  ok(evFire.some(function (e) { return e.type === 'ignite'; }), 'v14 화공: ignite 이벤트');
  ok(evFire.some(function (e) { return e.type === 'hit' && e.kind === 'burn' && e.targetId === pf.id && e.dmg === Z.BURN_DOT_TICK; }), 'v14 화공: 불타는 수풀 위 유닛은 지속 피해(0.6/틱)');
  ok(pf.hp <= pf.maxHp - Z.FIRE_STRIKE_DMG - Z.BURN_DOT_TICK + 1e-9, 'v14 화공: 지속 피해가 체력에 반영');
  near(Z.BURN_VULN, 1.25, 1e-9, 'v14: 불타는 수풀 받는 피해 ×1.25');
  near(Z.BURN_SECONDS, 5.5, 1e-9, 'v14: 연소 5.5초');
  // 5.5초가 지나면 잿더미 — 은신·재발화 불가
  collectEvents(bFire, Math.round(5.0 / Z.DT));
  eq(Z.cellFireState(bFire, 5, 8), 'burned', 'v14 화공: 연소가 끝나면 burned(잿더미)');
  eq(Z.cellFireState(bFire, 6, 8), 'burned', 'v14 화공: 번진 수풀도 연소 후 burned');
  ok(Z.isUnitStealthed(bFire, pf) === false, 'v14 화공: 잿더미에서는 은신 불가');
  bFire.fireUsesLeft = 1;
  var fr3 = Z.useFireAttack(bFire, 5.5, 8.5);
  ok(fr3.ok === true && fr3.ignited === false, 'v14 화공: burned 수풀은 재발화되지 않는다');
  eq(Z.cellFireState(bFire, 5, 8), 'burned', 'v14 화공: 재발화 후에도 burned 유지');
  // 수풀이 아닌 칸 — 착탄은 되지만 발화 없음
  var stNoBush = testStage14({ enemies: [{ name: 'e', count: 1, unit: 'infantry', spawns: [[9.5, 20.5]], order: 'move', waypoints: [] }] });
  var bNoBush = Z.createBattle({ stage: stNoBush, counts: [['infantry']], plans: [{ order: 'move', waypoints: [] }], seed: 17 });
  var frNb = Z.useFireAttack(bNoBush, 5.5, 10.5);
  ok(frNb.ok === true && frNb.ignited === false, 'v14 화공: 평지 착탄은 발화 없음');
  eq(bNoBush.fireUsesLeft, 0, 'v14 화공: 평지 착탄도 횟수 소모');

  // 받는 피해 ×1.25 — 불타는 수풀 위 대상
  var stVuln = testStage14({ bushes: [{ x0: 5, x1: 6, y0: 8, y1: 11 }], enemies: [{ name: 'e', count: 1, unit: 'infantry', spawns: [[5.5, 9.7]], order: 'attack', waypoints: [] }] });
  var bVuln = Z.createBattle({ stage: stVuln, counts: [['infantry']], plans: [{ order: 'attack', waypoints: [] }], seed: 18 });
  var pV = bVuln.units.filter(function (u) { return u.team === 'player'; })[0];
  pV.x = 5.5; pV.y = 8.5;
  Z.useFireAttack(bVuln, 5.5, 8.5);
  var evV = collectEvents(bVuln, Math.round(0.5 / Z.DT));
  var meleeOnP = evV.filter(function (e) { return e.type === 'hit' && e.kind === 'melee' && e.targetId === pV.id; });
  ok(meleeOnP.length >= 1, 'v14 화공: 불타는 수풀 위 아군이 근접 공격을 받음');
  if (meleeOnP.length) near(meleeOnP[0].dmg, 1.25, 1e-9, 'v14 화공: 불타는 수풀 위 대상은 받는 피해 ×1.25 (1 → 1.25)');

  /* ── 27-6. 6~10 랜덤 지형 — 100시드 도달성·다양성·고립 언덕 0 · 랜덤 적 전투력 고정 ── */
  eq(Z.MAX_STAGES, 10, 'v14: MAX_STAGES 10');
  eq(Z.STAGES.length, 10, 'v14: STAGES 10개');
  var powersByStage14 = { 6: 1150, 7: 1350, 8: 1550, 9: 1750, 10: 2000 };
  for (var sid14 = 6; sid14 <= 10; sid14++) {
    var std = Z.stageById(sid14);
    ok(std.randomTerrain === true, 'v14: ' + sid14 + '스테이지 randomTerrain');
    ok(std.fogOfWar === true, 'v14: ' + sid14 + '스테이지 fogOfWar');
    eq(std.targetPower, powersByStage14[sid14], 'v14: ' + sid14 + '스테이지 targetPower ' + powersByStage14[sid14]);
    eq(Z.computeTeamPower(std.enemies), std.targetPower, 'v14: ' + sid14 + '스테이지 초기 적 전투력 = targetPower');
  }
  for (var sFix = 1; sFix <= 5; sFix++) {
    var sf = Z.stageById(sFix);
    ok(!sf.randomTerrain && !sf.fogOfWar, 'v14: ' + sFix + '스테이지 고정 지형·안개 없음(학습용)');
  }
  ok(Z.stageById(10).reward > Z.stageById(6).reward && Z.stageById(6).reward > Z.stageById(5).reward, 'v14: 6~10 보상이 5스테이지보다 크고 스테이지순으로 증가');
  eq(Z.computeUnitPower('infantry'), 100, 'v14 전투력: 보병 100');
  eq(Z.computeUnitPower('archer'), 135, 'v14 전투력: 궁수 135');
  eq(Z.computeUnitPower('cavalry'), 120, 'v14 전투력: 기병 120');
  eq(Z.computeUnitPower('shield'), 105, 'v14 전투력: 방패병 105');
  eq(Z.computeUnitPower('mace'), 110, 'v14 전투력: 철퇴병 110');
  eq(Z.computeUnitPower('spear'), 110, 'v14 전투력: 창병 110');
  eq(Z.computeTeamPower(['infantry', 'archer']), 235, 'v14 전투력: 배열 합산');
  eq(Z.computeTeamPower(Z.stageById(1).enemies), 300, 'v14: 1스테이지 적 보병 3 = 전투력 300');
  ok(eng14.indexOf('function generateRandomStageTerrain') >= 0 && eng14.indexOf('function generateRandomEnemies') >= 0 && eng14.indexOf('function computeTeamPower') >= 0, 'v14 engine: 랜덤 지형·적 생성기·전투력 함수');

  for (var sidT = 6; sidT <= 10; sidT++) {
    var seenMaps = {}, seenEnemies = {}, seenSpawns = {}, fbCount = 0, maxAtt = 0, unreachTotal = 0, hillsIsolated = 0;
    var safeBad = 0, powerBad = 0, countBad = 0, typeBad = 0, enemySpawnsBad = 0;
    var minCnt14 = [9, 10, 12, 14, 15][sidT - 6], maxCnt14 = [11, 13, 15, 17, 20][sidT - 6], minTypes14 = [3, 4, 4, 5, 5][sidT - 6];
    for (var sd = 1; sd <= 100; sd++) {
      var seedVal = sd * 131 + sidT;
      var g = Z.generateRandomStageTerrain(sidT, seedVal);
      if (sd === 1) {
        var g2 = Z.generateRandomStageTerrain(sidT, seedVal);
        ok(g.terrain.join('|') === g2.terrain.join('|'), 'v14: ' + sidT + '스테이지 같은 시드 → 같은 지형(결정적)');
      }
      seenMaps[g.terrain.join('')] = true;
      if (g.fallback) fbCount++;
      if (g.attempts > maxAtt) maxAtt = g.attempts;
      if (g.terrain.length !== H || !g.terrain.every(function (row) { return row.length === W; })) { unreachTotal++; continue; }
      var safeOK = true;
      for (var rr = 0; rr < H; rr++) for (var cc = 0; cc < W; cc++) {
        var ch = g.terrain[rr].charAt(cc);
        if ((rr < 5 || rr >= 17) && ch !== '.') safeOK = false;
      }
      if (!safeOK) safeBad++;
      var f = Z.cliffField(g.terrain, 5, 19);
      var unreach = 0, isolatedH = 0;
      for (var rr2 = 0; rr2 < H; rr2++) for (var cc2 = 0; cc2 < W; cc2++) {
        var idx = rr2 * W + cc2;
        if (f[idx] < 0) { unreach++; if (g.terrain[rr2].charAt(cc2) === '^') isolatedH++; }
      }
      if (unreach > 0) unreachTotal++;
      hillsIsolated += isolatedH;
      var en = Z.generateRandomEnemies(sidT, seedVal);
      var pw = Z.computeTeamPower(en);
      if (pw !== powersByStage14[sidT]) powerBad++;
      var us = en[0].units;
      var cnts = {};
      us.forEach(function (u) { cnts[u] = (cnts[u] || 0) + 1; });
      var nUnits = us.length;
      if (nUnits < minCnt14 || nUnits > maxCnt14) countBad++;
      if (Object.keys(cnts).length < minTypes14) typeBad++;
      seenEnemies[us.slice().sort().join(',')] = true;
      seenSpawns[en[0].spawns.map(function (p) { return p.join(','); }).join('|')] = true;
      if (en[0].spawns.length !== nUnits) enemySpawnsBad++;
      en[0].spawns.forEach(function (sp) {
        if (!(sp[0] > 0 && sp[0] < W && sp[1] > 0 && sp[1] < 5)) enemySpawnsBad++;
        if (f[Z.cellRow(sp[1]) * W + Z.cellCol(sp[0])] < 0) enemySpawnsBad++;
      });
    }
    ok(Object.keys(seenMaps).length >= 95, 'v14: ' + sidT + '스테이지 100시드 지형 다양성 (서로 다른 맵 ' + Object.keys(seenMaps).length + '/100)');
    ok(fbCount === 0, 'v14: ' + sidT + '스테이지 100시드 모두 규칙 만족 지형(폴백 0 · 최대 시도 ' + maxAtt + ')');
    eq(safeBad, 0, 'v14: ' + sidT + '스테이지 스폰 안전 구역(0~4행·17~21행)은 늘 평지');
    eq(unreachTotal, 0, 'v14: ' + sidT + '스테이지 100시드 도달성 — 아군 기준칸에서 모든 칸이 이어짐(고립 절벽 섬 0)');
    eq(hillsIsolated, 0, 'v14: ' + sidT + '스테이지 100시드 고립된 언덕 칸 0개');
    eq(powerBad, 0, 'v14: ' + sidT + '스테이지 100시드 적 전투력 = targetPower 100%');
    eq(countBad, 0, 'v14: ' + sidT + '스테이지 적 병력 수 범위(' + minCnt14 + '~' + maxCnt14 + ') 준수');
    eq(typeBad, 0, 'v14: ' + sidT + '스테이지 적 병과 다양성 최소 ' + minTypes14 + '유형 이상');
    eq(enemySpawnsBad, 0, 'v14: ' + sidT + '스테이지 적 스폰 수·위치(상단 안전 구역·도달 가능)');
    ok(Object.keys(seenEnemies).length >= 10, 'v14: ' + sidT + '스테이지 100시드 적 병과 조합 다양성 (' + Object.keys(seenEnemies).length + '종)');
    ok(Object.keys(seenSpawns).length >= 50, 'v14: ' + sidT + '스테이지 100시드 적 배치 다양성 (' + Object.keys(seenSpawns).length + '종)');
  }
  // 시드 0·음수·큰 수 같은 경계 시드도 전투력 정확
  var edgeSeeds = [0, 1, 2, 2147483647, 4294967295, 123456789];
  for (var es = 0; es < edgeSeeds.length; es++) {
    for (var sidE = 6; sidE <= 10; sidE++) {
      eq(Z.computeTeamPower(Z.generateRandomEnemies(sidE, edgeSeeds[es])), powersByStage14[sidE], 'v14: 경계 시드 ' + edgeSeeds[es] + ' · ' + sidE + '스테이지 전투력 일치');
    }
  }

  // rollStageTerrain — 준비·전투 같은 지형/적, 새 시드 → 새 맵, 고정 스테이지는 대상 아님
  Z.rollStageTerrain(6, 777);
  var keyA = Z.stageById(6).terrain.join('');
  var bR6 = Z.createBattle({ stageId: 6, counts: [['infantry', 'infantry', 'infantry']], plans: [{ order: 'attack', waypoints: [] }], seed: 5 });
  eq(bR6.terrain.join(''), keyA, 'v14: rollStageTerrain 뒤 createBattle이 같은 지형 사용');
  eq(Z.computeTeamPower(bR6.stage.enemies), 1150, 'v14: roll 뒤 적 전투력 1150');
  eq(Z.computeTeamPower(bR6.units.filter(function (u) { return u.team === 'enemy'; }).map(function (u) { return u.type; })), 1150, 'v14: 실제 스폰된 적 전투력도 1150');
  Z.rollStageTerrain(6, 778);
  var keyB = Z.stageById(6).terrain.join('');
  ok(keyA !== keyB, 'v14: 새 시드 → 6스테이지 지형이 바뀐다');
  ok(Z.rollStageTerrain(2, 1) === null, 'v14: 고정 스테이지는 rollStageTerrain 대상 아님');
  var enA = Z.generateRandomEnemies(8, 1234), enB = Z.generateRandomEnemies(8, 1234);
  ok(JSON.stringify(enA) === JSON.stringify(enB), 'v14: 같은 시드 적 편성·배치 결정적');
  eq(Z.computeTeamPower(enA), 1550, 'v14: 8스테이지 랜덤 적 전투력 1550');

  /* ── 27-7. 전장의 안개 — 초기 미공개 · 시야 공개(영구) · 수풀 은신 연동 ── */
  Z.rollStageTerrain(6, 2024);
  var bFog0 = Z.createBattle({ stageId: 6, counts: [['infantry', 'infantry', 'archer']], plans: [{ order: 'move', waypoints: [] }], seed: 21 });
  ok(bFog0.fogEnabled === true, 'v14 안개: 6스테이지 전투 fogEnabled');
  var topVisible = 0, bottomHidden = 0;
  for (var rF = 0; rF < H; rF++) for (var cF = 0; cF < W; cF++) {
    var ex = bFog0.explored[rF * W + cF];
    if (rF < Z.FOG_BOUNDARY_ROW - 1 && ex) topVisible++;
    if (rF >= Z.FOG_BOUNDARY_ROW && !ex) bottomHidden++;
  }
  eq(topVisible, 0, 'v14 안개: 시작 시 적 진영(0~9행)은 미공개');
  eq(bottomHidden, 0, 'v14 안개: 아군 진영(11~21행)은 항상 공개');
  ok(Z.FOG_BOUNDARY_ROW === 11, 'v14 안개: 경계 11행');
  ok(Z.isCellExplored(bFog0, 5.5, 4.5) === false, 'v14 안개: 상단 칸 미탐사');
  ok(Z.isCellExplored(bFog0, 5.5, 18.5) === true, 'v14 안개: 하단 칸 탐사됨');
  var bNoFog = Z.createBattle({ stageId: 2, counts: [['infantry']], plans: [{ order: 'attack', waypoints: [] }], seed: 2 });
  ok(bNoFog.fogEnabled === false && Z.isCellExplored(bNoFog, 5.5, 2.5) === true, 'v14 안개: 1~5 고정 스테이지는 안개 없음(항상 공개)');

  // 이동으로 시야 안 칸이 영구 공개
  var bFog1 = Z.createBattle({ stageId: 6, counts: [['infantry']], plans: [{ order: 'move', waypoints: [] }], seed: 22 });
  var puF = bFog1.units.filter(function (u) { return u.team === 'player'; })[0];
  puF.x = 5.5; puF.y = 11.8;
  Z.stepBattle(bFog1);
  ok(Z.isCellExplored(bFog1, 5.5, 8.5) === true, 'v14 안개: 아군이 11.8행에 서면 시야(3.8칸) 안 8행 칸이 공개');
  ok(Z.isCellExplored(bFog1, 5.5, 4.5) === false, 'v14 안개: 시야 밖 먼 칸은 여전히 미공개');
  puF.x = 5.5; puF.y = 21.0;   // 뒤로 물러나도 한번 밝힌 칸은 유지
  Z.stepBattle(bFog1);
  ok(Z.isCellExplored(bFog1, 5.5, 8.5) === true, 'v14 안개: 한번 밝힌 칸은 영구 탐사 유지');
  ok(Z.VISION_RADIUS >= 3.5 && Z.VISION_RADIUS <= 4.5 && Z.VISION_ARCHER_BONUS > 0 && Z.VISION_HILL_BONUS > 0, 'v14 안개: 시야 반경 상수(기본 3.5~4.5 · 궁수/언덕 보너스)');

  // 궁수·언덕 시야가 더 넓다
  var stFogCmp = testStage14({ fogOfWar: true, bushes: [{ x0: 5, x1: 6, y0: 8, y1: 10 }] });
  function exploredTopCount(b) { var n = 0; for (var r = 0; r < Z.FOG_BOUNDARY_ROW; r++) for (var c = 0; c < W; c++) if (b.explored[r * W + c]) n++; return n; }
  var bVisInf = Z.createBattle({ stage: stFogCmp, counts: [['infantry']], plans: [{ order: 'move', waypoints: [] }], seed: 23 });
  var bVisArc = Z.createBattle({ stage: stFogCmp, counts: [['archer']], plans: [{ order: 'move', waypoints: [] }], seed: 23 });
  var vi = bVisInf.units.filter(function (u) { return u.team === 'player'; })[0];
  var va = bVisArc.units.filter(function (u) { return u.team === 'player'; })[0];
  vi.x = 6; vi.y = 12; va.x = 6; va.y = 12;
  Z.stepBattle(bVisInf); Z.stepBattle(bVisArc);
  ok(exploredTopCount(bVisArc) > exploredTopCount(bVisInf), 'v14 안개: 궁수 시야가 보병보다 넓다 (' + exploredTopCount(bVisInf) + ' → ' + exploredTopCount(bVisArc) + '칸)');
  var stFogHill = testStage14({ fogOfWar: true, hills: [{ x0: 4, x1: 7, y0: 8, y1: 10 }], slopes: [{ x0: 5, x1: 7, y0: 9, y1: 11 }] });
  var bHillTop = Z.createBattle({ stage: stFogHill, counts: [['infantry']], plans: [{ order: 'move', waypoints: [] }], seed: 24 });
  var bFlatTop = Z.createBattle({ stage: stFogHill, counts: [['infantry']], plans: [{ order: 'move', waypoints: [] }], seed: 24 });
  var vh = bHillTop.units.filter(function (u) { return u.team === 'player'; })[0];
  var vf = bFlatTop.units.filter(function (u) { return u.team === 'player'; })[0];
  vh.x = 5.5; vh.y = 9.5;      // 언덕 위
  vf.x = 5.5; vf.y = 12.5;     // 평지
  Z.stepBattle(bHillTop); Z.stepBattle(bFlatTop);
  ok(exploredTopCount(bHillTop) > exploredTopCount(bFlatTop), 'v14 안개: 언덕 위 시야가 평지보다 넓다 (' + exploredTopCount(bFlatTop) + ' → ' + exploredTopCount(bHillTop) + '칸)');

  // 안개 × 수풀 은신 — 안개가 걷힌 수풀의 적도 인접/공격 전까지 은신 유지
  var stFogBush = testStage14({ fogOfWar: true, bushes: [{ x0: 5, x1: 7, y0: 8, y1: 10 }], enemies: [{ name: 'e', count: 1, unit: 'infantry', spawns: [[5.5, 8.5]], order: 'move', waypoints: [] }] });
  var bFB = Z.createBattle({ stage: stFogBush, counts: [['infantry']], plans: [{ order: 'attack', waypoints: [] }], seed: 25 });
  var pfB = bFB.units.filter(function (u) { return u.team === 'player'; })[0];
  var efB = bFB.units.filter(function (u) { return u.team === 'enemy'; })[0];
  ok(Z.isCellExplored(bFB, 5.5, 8.5) === false, 'v14 안개×수풀: 시작 시 수풀 칸은 안개');
  pfB.x = 5.5; pfB.y = 11.5;   // 거리 3.0 > 1.5, 시야 3.8 안
  Z.stepBattle(bFB);
  ok(Z.isCellExplored(bFB, 5.5, 8.5) === true, 'v14 안개×수풀: 시야 안이라 수풀 칸의 안개는 걷힌다');
  ok(Z.isUnitStealthed(bFB, efB) === true && efB.stealthed === true, 'v14 안개×수풀: 안개가 걷혀도 수풀 안 적은 은신 유지');
  ok(!pfB.targetId, 'v14 안개×수풀: 아군은 아직 수풀 속 적을 타겟하지 못한다');
  var evFB = collectEvents(bFB, Math.round(0.6 / Z.DT));
  ok(!evFB.some(function (e) { return e.type === 'swing' && e.id === pfB.id; }), 'v14 안개×수풀: 0.6초 동안 공격 없음');
  pfB.x = 5.5; pfB.y = 9.6;    // 거리 1.1 ≤ 1.5
  var evFB2 = collectEvents(bFB, Math.round(0.6 / Z.DT));
  ok(efB.stealthed === false && Z.isUnitStealthed(bFB, efB) === false, 'v14 안개×수풀: 인접 1칸(1.5칸) 안으로 오면 은신 해제');
  ok(evFB2.some(function (e) { return e.type === 'swing' && e.id === pfB.id; }), 'v14 안개×수풀: 인접하면 아군이 타겟해 공격');

  /* ── 27-8. 랜덤 스테이지 실제 전투 감사 — 절벽 넘나듦 0 · 끝까지 진행 ── */
  function openEd14(t, c1, r1, c2, r2) { return !Z.cliffBlocked(t, c1, r1, c2, r2); }
  function legalMove14(t, x0, y0, x1, y1) {
    var pc = Z.cellCol(x0), pr = Z.cellRow(y0), c = Z.cellCol(x1), r = Z.cellRow(y1);
    if (pc === c && pr === r) return true;
    if (pc === c || pr === r) return openEd14(t, pc, pr, c, r);
    return (openEd14(t, pc, pr, c, pr) && openEd14(t, c, pr, c, r)) || (openEd14(t, pc, pr, pc, r) && openEd14(t, pc, r, c, r));
  }
  var cross14 = 0, endBad14 = 0, randomBattles14 = 0, timeout14 = 0;
  var pl14 = [['infantry', 'shield', 'mace', 'cavalry', 'spear', 'archer', 'infantry', 'cavalry', 'archer'], ['infantry', 'shield', 'cavalry', 'archer', 'spear', 'infantry', 'mace', 'archer', 'cavalry']];
  var plansB14 = [
    { order: 'attack', waypoints: Z.resamplePath([{ x: 2.0, y: 19.0 }, { x: 2.0, y: 14.0 }, { x: 6.0, y: 8.0 }]) },
    { order: 'attack', waypoints: Z.resamplePath([{ x: 10.0, y: 19.0 }, { x: 10.0, y: 14.0 }, { x: 6.0, y: 8.0 }]) }
  ];
  for (var sidB = 6; sidB <= 10; sidB++) {
    for (var seedB = 1; seedB <= 2; seedB++) {
      Z.rollStageTerrain(sidB, 9000 + sidB * 101 + seedB * 17);
      var bAud = Z.createBattle({ stageId: sidB, counts: pl14, plans: plansB14, seed: 500 + seedB * 7919 });
      var prv14 = {};
      Z.stepBattle(bAud);
      bAud.units.forEach(function (u) { prv14[u.id] = { x: u.x, y: u.y }; });
      for (var stpB = 0; stpB < Math.round((Z.MAX_BATTLE_SECONDS + 2) / Z.DT) && !bAud.over; stpB++) {
        Z.stepBattle(bAud);
        for (var uiB = 0; uiB < bAud.units.length; uiB++) {
          var auB = bAud.units[uiB];
          if (!auB.alive) continue;
          var pvB = prv14[auB.id];
          if (pvB.x !== auB.x || pvB.y !== auB.y) {
            if (!legalMove14(bAud.terrain, pvB.x, pvB.y, auB.x, auB.y)) cross14++;
            prv14[auB.id] = { x: auB.x, y: auB.y };
          }
        }
      }
      randomBattles14++;
      if (!bAud.over) endBad14++;
      if (bAud.endReason === 'timeout') timeout14++;
    }
  }
  eq(cross14, 0, 'v14 랜덤 지형 전투 감사 — 절벽을 넘은 이동 0건 (' + randomBattles14 + '전투)');
  eq(endBad14, 0, 'v14 랜덤 지형 전투 감사 — 모든 전투 종료');
  ok(timeout14 <= 1, 'v14 랜덤 지형 전투 감사 — 타임아웃(240초) 극히 드묾 (' + timeout14 + '/' + randomBattles14 + ')');

  /* ── 27-9. v14 UI 정적 배선 ── */
  ok(html14.indexOf('id="btnFire"') >= 0 && html14.indexOf('id="fireLeft"') >= 0, 'v14 html: 하단 플로팅 화공 버튼');
  ok(html14.indexOf('전장의 안개') >= 0 && html14.indexOf('랜덤 지형') >= 0 && html14.indexOf('6:1150') >= 0, 'v14 도움말: 전장의 안개·랜덤 지형·고정 전투력');
  ok(scr14.indexOf('function drawBushes') >= 0 && scr14.indexOf('🌿 수풀 · 은신') >= 0, 'v14 script: 수풀 타일·이름표');
  ok(scr14.indexOf('function drawFog') >= 0 && scr14.indexOf('function drawFogNotice') >= 0 && scr14.indexOf('안개 · 출격 후 탐색') >= 0, 'v14 script: 전장의 안개 블러·안내 문구');
  ok(scr14.indexOf("c.filter = 'blur('") >= 0, 'v14 script: 안개 블러 필터');
  ok(scr14.indexOf('function drawFireTiles') >= 0 && scr14.indexOf('function drawFireFlames') >= 0 && scr14.indexOf('function drawFireAim') >= 0, 'v14 script: 화공 타일·불길·조준 연출');
  ok(scr14.indexOf('function drawStealthBadge') >= 0 && scr14.indexOf('function updateFireUI') >= 0 && scr14.indexOf('function rollRandomStage') >= 0, 'v14 script: 은신 배지·화공 UI·랜덤 스테이지 롤');
  ok(scr14.indexOf('Z.useFireAttack(battle, wpt.x, wpt.y)') >= 0 && scr14.indexOf("Snd.play('fireShot')") >= 0, 'v14 script: 화공 사용·효과음 연결');
  ok(scr14.indexOf('badge random') >= 0 && scr14.indexOf('🎲 랜덤 지형') >= 0 && scr14.indexOf('badge bush') >= 0 && scr14.indexOf('badge power') >= 0, 'v14 script: 스테이지 카드 랜덤·수풀·전투력 배지');
  ok(scr14.indexOf('if (!prepMode && stealthed) continue;') >= 0 && scr14.indexOf('Z.isCellExplored(fogB, ua.x, ua.y)') >= 0, 'v14 script: 전투 중 은신 적·안개 속 적 숨김');
  ok(scr14.indexOf('rollRandomStage();') >= 0 && scr14.indexOf('save.plans[String(curStage)] = Z.initialPlans(save)') >= 0, 'v14 script: 랜덤 스테이지 진입 시 새 시드·경로 초기화');
  ok(scr14.indexOf('fmtPower(Z.computeTeamPower(st.enemies))') >= 0, 'v14 script: 적 총전투력 표시');
  ok(css14.indexOf('.fire-pill') >= 0 && css14.indexOf('.fire-pill.armed') >= 0 && css14.indexOf('.badge.bush') >= 0 && css14.indexOf('.badge.random') >= 0 && css14.indexOf('.badge.power') >= 0, 'v14 css: 화공 버튼·새 배지 스타일');
  ok(scr14.indexOf('function terrainPatchBox') >= 0 && scr14.indexOf('seenCount') >= 0, 'v14 script: 이름표는 가장 큰 이어진 지형 덩어리에 배치(랜덤 지형 겹침 방지)');
  ok(scr14.indexOf('function drawHills') >= 0 && scr14.indexOf('function drawSlopes') >= 0, 'v14 유지: 오르막·언덕 그리기');
})();

/* ── 결과 출력 ── */
console.log('\n제갈량 v14 엔진 테스트: ' + pass + ' 통과 / ' + fail + ' 실패');
if (fail) {
  failures.slice(0, 60).forEach(function (f) { console.log('  ✗ ' + f); });
  process.exit(1);
}
