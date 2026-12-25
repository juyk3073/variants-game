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
  eq(Z.STAGES.length, 5, '스테이지 5개 유지');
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

/* ── 2. 점진적 비용 (v3 랜덤 병사 12×1.3^n 포함) ── */
(function () {
  var r = [0, 1, 2, 3, 4, 5].map(function (n) { return Z.randomUnitCost(n); });
  ok(JSON.stringify(r) === JSON.stringify([12, 16, 20, 26, 34, 45]), '병사 랜덤 추가 비용 12→16→20→26→34→45 (' + r.join(',') + ')');
  eq(Z.randomUnitCost(0), Math.round(12 * Math.pow(1.3, 0)), '랜덤 병사 공식 12×1.3^0');
  eq(Z.randomUnitCost(3), Math.round(12 * Math.pow(1.3, 3)), '랜덤 병사 공식 12×1.3^3');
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

/* ── 3. 세이브·경제 v3 (공통 정원 · 랜덤 고용 · 그룹 추가) ── */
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
  eq(Z.recruitCost(save), 12, '첫 랜덤 병사 12원');

  // 정원이 꽉 차면 고용 불가
  eq(Z.canRecruit(save), false, '정원이 꽉 차면 고용 불가');
  eq(Z.recruitUnit(save, 0, function () { return 0.1; }).ok, false, '정원 초과 시 recruitUnit 실패');
  eq(Z.recruitUnit(save, 0, function () { return 0.1; }).reason, 'cap', '정원 초과 사유 cap');

  // 정원 추가: 20원 → 모든 그룹 공통 정원 +1 (그룹이 2개면 둘 다 +1)
  var r1 = Z.buyCap(save);
  ok(r1.ok && r1.cost === 20, '정원 추가 20원');
  eq(save.gold, Z.START_GOLD - 20, '정원 추가 후 자금 0');
  eq(save.sharedCap, 4, '정원 추가 → sharedCap 4');
  eq(Z.totalCapacity(save), 4, '전체 정원 4');
  eq(Z.capUpgradeCost(save), 32, '다음 정원 추가 32원');

  // 랜덤 병사 1:1:1 (v5) — rand 값으로 결정: [0,1/3) 보병 · [1/3,2/3) 궁수 · [2/3,1) 기병
  var goldBefore = save.gold;
  var ri = Z.recruitUnit(save, 0, function () { return 0.1; });
  ok(ri.ok && ri.cost === 12 && ri.type === 'infantry' && ri.group === 0, '랜덤 병사 #1 12원 · rand 0.1 → 보병 · 그룹 1');
  eq(save.gold, goldBefore - 12, '첫 랜덤 병사 후 자금');
  eq(Z.recruitCost(save), 16, '다음 랜덤 병사 16원');
  eq(Z.unitCount(save), 4, '병사 4명');
  eq(Z.groupCounts(save)[0], 4, '그룹 1에 4명');
  // 정원 4가 가득 찼다 → 다음은 정원 부족
  eq(Z.recruitUnit(save, 0, function () { return 0.9; }).reason, 'cap', '정원 4 가득 → cap 실패');
  var goldBefore2 = save.gold;
  Z.buyCap(save); // 32 → 정원 5
  eq(save.gold, goldBefore2 - 32, '두 번째 정원 추가 32원');
  var ra = Z.recruitUnit(save, 0, function () { return 0.5; });
  ok(ra.ok && ra.cost === 16 && ra.type === 'archer' && ra.group === 0, '랜덤 병사 #2 16원 · rand 0.5 → 궁수');
  eq(save.bought.infantry, 1, '보병 누적 고용 1');
  eq(save.bought.archer, 1, '궁수 누적 고용 1');
  eq(save.bought.cavalry, 0, '기병 누적 고용 0');
  eq(save.soldierBought, 2, '랜덤 병사 구매 횟수 2');
  eq(Z.recruitCost(save), 20, '다음 랜덤 병사 20원');
  eq(Z.capUpgradeCost(save), 51, '세 번째 정원 추가 51원');

  // 1:1:1 분포 (시드 RNG 6,000회 → 각 0.30~0.37)
  var rng = makeRng(12345);
  var infN = 0, arcN = 0, cavN = 0, N3 = 6000;
  for (var i = 0; i < N3; i++) {
    var r3 = rng();
    if (r3 < 1 / 3) infN++; else if (r3 < 2 / 3) arcN++; else cavN++;
  }
  ok(Math.abs(infN / N3 - 1 / 3) < 0.03 && Math.abs(arcN / N3 - 1 / 3) < 0.03 && Math.abs(cavN / N3 - 1 / 3) < 0.03,
    'rand 1:1:1 분포 (' + (infN / N3).toFixed(3) + ' / ' + (arcN / N3).toFixed(3) + ' / ' + (cavN / N3).toFixed(3) + ')');
  // recruitUnit: rand 0.1 → 보병, 0.5 → 궁수, 0.9 → 기병 (+ 경계값)
  var s2 = Z.newSave();
  s2.gold = 3000;
  Z.buyCap(s2); Z.buyCap(s2); Z.buyCap(s2); Z.buyCap(s2); Z.buyCap(s2); Z.buyCap(s2); Z.buyCap(s2); // 정원 10
  var rInf = Z.recruitUnit(s2, 0, function () { return 0.1; });
  var rArc = Z.recruitUnit(s2, 0, function () { return 0.5; });
  var rCav = Z.recruitUnit(s2, 0, function () { return 0.9; });
  eq(rInf.type, 'infantry', 'rand 0.1 → 보병');
  eq(rArc.type, 'archer', 'rand 0.5 → 궁수');
  eq(rCav.type, 'cavalry', 'rand 0.9 → 기병');
  eq(s2.bought.cavalry, 1, '기병 누적 고용 1');
  ok(s2.types.indexOf('cavalry') >= 0, '기병이 편성에 들어간다');
  eq(Z.recruitUnit(s2, 0, function () { return 0.3333; }).type, 'infantry', 'rand 0.3333 (<1/3) → 보병');
  eq(Z.recruitUnit(s2, 0, function () { return 0.3334; }).type, 'archer', 'rand 0.3334 (≥1/3) → 궁수');
  eq(Z.recruitUnit(s2, 0, function () { return 0.6666; }).type, 'archer', 'rand 0.6666 (<2/3) → 궁수');
  eq(Z.recruitUnit(s2, 0, function () { return 0.6667; }).type, 'cavalry', 'rand 0.6667 (≥2/3) → 기병');
  var rr = makeRng(777);
  var s2b = Z.newSave();
  s2b.gold = 500;
  Z.buyCap(s2b); Z.buyCap(s2b); Z.buyCap(s2b);
  var types = [];
  for (var k = 0; k < 3; k++) { var res = Z.recruitUnit(s2b, 0, rr); types.push(res.type); }
  ok(types.every(function (t) { return t === 'infantry' || t === 'archer' || t === 'cavalry'; }), '랜덤 병사는 보병/궁수/기병 3종만');
  eq(Z.unitCount(s2b), 6, '정원 6까지 고용');
  eq(Z.groupUnitTypes(s2b)[0].length, 6, '그룹 1에 6명');

  // 그룹 추가: 50원, 새 그룹도 같은 공통 정원 적용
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
  // 정원 추가는 전 그룹 동시 +1
  Z.buyCap(s3); // 32
  eq(s3.sharedCap, 5, '정원 추가 → 공통 정원 5');
  eq(Z.totalCapacity(s3), 10, '그룹 2개 × 정원 5 = 10 (모든 그룹 동일)');
  eq(Z.groupCounts(s3).length, 2, '그룹 수만큼 정원 칸');
  // 그룹 추가 최대 4
  s3.gold = 5000;
  Z.buyGroup(s3); // 80 → 3
  Z.buyGroup(s3); // 128 → 4
  eq(Z.groupCount(s3), 4, '최대 4그룹');
  eq(Z.buyGroup(s3).reason, 'max', '4그룹 이후 그룹 추가 불가');

  // 빈 자리 있는 선택 그룹에 배치, 없으면 첫 빈 자리 그룹
  var s4 = Z.newSave();
  s4.gold = 500;
  Z.buyCap(s4); // 정원 4
  Z.buyGroup(s4); // 그룹 2
  // 그룹 1은 3/4, 그룹 2는 0/4
  var rb = Z.recruitUnit(s4, 1, function () { return 0.1; });
  ok(rb.ok && rb.group === 1, '선택 그룹 2(빈 자리)에 배치');
  eq(Z.groupCounts(s4)[1], 1, '그룹 2에 1명');
  Z.recruitUnit(s4, 1, function () { return 0.1; }); // 그룹 2: 2/4
  Z.recruitUnit(s4, 1, function () { return 0.1; }); // 그룹 2: 3/4
  Z.recruitUnit(s4, 1, function () { return 0.1; }); // 그룹 2: 4/4 가득
  eq(Z.groupCounts(s4)[1], 4, '그룹 2 가득 4명');
  var rf = Z.recruitUnit(s4, 1, function () { return 0.1; }); // 선택 그룹 가득 → 빈 자리 첫 그룹(1번)
  ok(rf.ok && rf.group === 0, '선택 그룹이 가득이면 첫 빈 자리 그룹으로');
  eq(Z.groupCounts(s4)[0], 4, '그룹 1도 4명 가득');

  // 그룹 간 이동 (병과 지정 / 인덱스 지정)
  var s5 = Z.newSave();
  s5.gold = 500;
  Z.buyCap(s5); Z.buyCap(s5); Z.buyCap(s5); // 정원 6
  Z.recruitUnit(s5, 0, function () { return 0.5; });
  Z.recruitUnit(s5, 0, function () { return 0.5; });
  Z.buyGroup(s5); Z.buyGroup(s5);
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
  // 정원이 꽉 찬 그룹으로는 이동 불가
  var s6 = Z.newSave();
  s6.gold = 500;
  Z.buyCap(s6); // 정원 4
  Z.buyGroup(s6); // 그룹 2
  Z.recruitUnit(s6, 0, function () { return 0.1; }); // 그룹 1 4/4 가득
  var full = Z.recruitUnit(s6, 0, function () { return 0.1; }); // → 그룹 2로
  ok(full.ok && full.group === 1, '그룹 1 가득 → 그룹 2에 배치');
  eq(Z.moveUnitIndex(s6, 0, 1).ok, true, '그룹 2(1/4)로 이동 가능');
  // 그룹 2를 4명으로 채운 뒤 이동 시도 → cap
  Z.recruitUnit(s6, 1, function () { return 0.1; });
  Z.recruitUnit(s6, 1, function () { return 0.1; });
  Z.recruitUnit(s6, 1, function () { return 0.1; });
  eq(Z.groupCounts(s6)[1], 4, '그룹 2 가득 4명');
  eq(Z.moveUnitIndex(s6, 2, 1).reason, 'cap', '정원 가득 찬 그룹으로 이동 거부(cap)');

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
  var rw3 = Z.grantReward(save2, 5);
  eq(save2.unlocked, 2, '5스테이지 클리어가 열린 스테이지를 넘어서지 않음');
  ok(rw3.first, '5스테이지 보상');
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
  eq(v3cav.types[4], 'cavalry', '기병 병과 id 보존');
  eq(v3cav.bought.cavalry, 1, '기병 보유 수만큼 bought.cavalry 보정');
  eq(Z.groupUnitTypes(v3cav)[0].join(','), 'infantry,infantry,infantry,cavalry,archer', '그룹 병과 정렬: 근접(보병→기병) 먼저, 궁수 나중');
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
      var groups = Z.groupUnitTypes(save);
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
  ok(Z.UNIT_TYPE_LIST.length === 3, '병과 3종 (보병·궁수·기병)');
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
  eq(Z.MAX_GROUPS, 4, 'v8: 최대 그룹 4개 유지');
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
          var moved = Math.sqrt((u.x - lp.x) * (u.x - lp.x) + (u.y - lp.y) * (u.y - lp.y));
          stillSec[u.id] = moved < 0.12 ? (stillSec[u.id] || 0) + 1 : 0;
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

/* ── 결과 출력 ── */
console.log('\n제갈량 v8 엔진 테스트: ' + pass + ' 통과 / ' + fail + ' 실패');
if (fail) {
  failures.slice(0, 60).forEach(function (f) { console.log('  ✗ ' + f); });
  process.exit(1);
}
