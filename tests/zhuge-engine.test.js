/* 제갈량(ZHUGE) v2 — 엔진 단위·시뮬레이션 테스트
 * 실행: node tests/zhuge-engine.test.js
 *
 *  v1 기존: 지형(언덕 +10%) · 점진적 비용 · 어택땅/무브/홀드 60초 → 자유 공격 · 교착 방지 · 5스테이지
 *  v2 추가: 궁수(사거리·화살 투사체·비용) · 강 지형(모든 능력 -10%: 피해·이속·공속·사거리·피격 +10%)
 *           · 진형(앞줄 보병 · 뒷줄 궁수) · 5스테이지 밸런스(보병만 vs 궁수·지형 활용) · 세이브 마이그레이션(v1→v2)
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
function runStage(stageId, counts, plans, seed, runs) {
  var wins = 0, i, b;
  runs = runs || 60;
  for (i = 1; i <= runs; i++) {
    b = Z.createBattle({ stageId: stageId, counts: counts, plans: plans, seed: seed + i * 7919 });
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

/* ── 1. 데이터 표 (지형·병과) ── */
(function () {
  eq(Z.TERRAIN.flat.dmgMul, 1, '바닥 피해 배율 1');
  eq(Z.TERRAIN.hill.dmgMul, 1.1, '언덕 피해 +10%');
  eq(Z.TERRAIN.hill.eva, 0.1, '언덕 회피 +10%');
  eq(Z.TERRAIN.hill.rangeMul, 1.1, '언덕 사거리 +10%');
  // 강: 모든 것 -10% 디버프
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
  // 궁수 (v2 신규 · 밸런스 시뮬레이션 후 조정된 최종 스탯)
  var arc = Z.UNIT_TYPES.archer;
  ok(!!arc, '궁수 병과가 UNIT_TYPES에 있다');
  eq(arc.hp, 6, '궁수 HP 6');
  eq(arc.atk, 1.4, '궁수 공격력 1.4 (초안 1.2 → 시뮬 후 조정)');
  eq(arc.moveSpeed, 1, '궁수 이동속도 1');
  eq(arc.attackSpeed, 1.0, '궁수 공격속도 1.0 (초안 0.8 → 시뮬 후 조정)');
  eq(arc.range, 3.5, '궁수 사거리 3.5');
  eq(arc.aggro, 4.2, '궁수 어그로 4.2');
  eq(arc.ranged, true, '궁수는 원거리');
  eq(arc.baseCost, 15, '궁수 기본 비용 15');
  ok(Object.keys(Z.UNIT_TYPES).length >= 2, '병과 표 구조(향후 확장 가능)');
  eq(Z.STAGES.length, 5, '스테이지 5개');
  eq(Z.HOLD_SECONDS, 60, '홀드 최대 60초');
})();

/* ── 2. 점진적 비용 ── */
(function () {
  var s = [Z.soldierCost(0), Z.soldierCost(1), Z.soldierCost(2), Z.soldierCost(3), Z.soldierCost(4), Z.soldierCost(5)];
  ok(JSON.stringify(s) === JSON.stringify([10, 13, 17, 22, 29, 37]), '보병 비용 10→13→17→22→29→37 (' + s.join(',') + ')');
  var a = [Z.archerCost(0), Z.archerCost(1), Z.archerCost(2), Z.archerCost(3), Z.archerCost(4), Z.archerCost(5)];
  ok(JSON.stringify(a) === JSON.stringify([15, 20, 25, 33, 43, 56]), '궁수 비용 15→20→25→33→43→56 (' + a.join(',') + ')');
  eq(Z.archerCost(0), Math.round(15 * Math.pow(1.3, 0)), '궁수 공식 15×1.3^n');
  eq(Z.archerCost(4), Math.round(15 * Math.pow(1.3, 4)), '궁수 5번째 비용 15×1.3^4');
  var c = [Z.capCost(0), Z.capCost(1), Z.capCost(2), Z.capCost(3)];
  ok(JSON.stringify(c) === JSON.stringify([20, 32, 51, 82]), '정원 비용 20→32→51→82 (' + c.join(',') + ')');
  var g = [Z.groupCost(0), Z.groupCost(1), Z.groupCost(2)];
  ok(JSON.stringify(g) === JSON.stringify([50, 80, 128]), '그룹 비용 50→80→128 (' + g.join(',') + ')');
  for (var i = 1; i < 12; i++) {
    ok(Z.soldierCost(i) > Z.soldierCost(i - 1), '보병 비용 단조 증가 #' + i);
    ok(Z.archerCost(i) > Z.archerCost(i - 1), '궁수 비용 단조 증가 #' + i);
    ok(Z.capCost(i) > Z.capCost(i - 1), '정원 비용 단조 증가 #' + i);
  }
  eq(Z.soldierCost(0), Math.round(10 * Math.pow(1.3, 0)), '보병 공식 10×1.3^n');
  eq(Z.capCost(2), Math.round(20 * Math.pow(1.6, 2)), '정원 공식 20×1.6^n');
  eq(Z.groupCost(1), Math.round(50 * Math.pow(1.6, 1)), '그룹 공식 50×1.6^n');
})();

/* ── 3. 세이브·경제 ── */
(function () {
  var save = Z.newSave();
  eq(save.v, 2, '새 세이브 버전 2');
  eq(save.gold, Z.START_GOLD, '시작 자금');
  eq(Z.unitCount(save), 3, '시작 병사 3명');
  eq(Z.groupCount(save), 1, '시작 그룹 1개');
  eq(save.groupCaps[0], 3, '시작 그룹 정원 3');
  eq(Z.groupCounts(save)[0], 3, '처음 3명은 그룹 1에 배치');
  eq(Z.groupUnitTypes(save)[0].filter(function (t) { return t === 'infantry'; }).length, 3, '시작 편성은 보병 3명');

  // 정원이 꽉 차서 병사 구매 불가
  eq(Z.buySoldier(save).ok, false, '정원 초과 시 보병 구매 불가');
  eq(Z.buyUnit(save, 'archer').ok, false, '정원 초과 시 궁수 구매 불가');
  // 정원 +1 (20원)
  var r1 = Z.buyCap(save, 0);
  ok(r1.ok && r1.cost === 20, '정원 +1 20원');
  eq(save.gold, Z.START_GOLD - 20, '정원 업그레이드 후 자금');
  save.gold += 10;
  // 보병 구매 10원
  var r2 = Z.buySoldier(save);
  ok(r2.ok && r2.cost === 10, '첫 보병 10원');
  eq(Z.unitCount(save), 4, '보병 4명');
  eq(Z.groupCounts(save)[0], 4, '그룹 1에 4명');
  // 다음 정원 업그레이드는 32원
  eq(Z.capUpgradeCost(save), 32, '다음 정원 업그레이드 32원');
  save.gold += 200;
  Z.buyCap(save, 0); // 32 → 정원 5
  var r3 = Z.buySoldier(save); // 13 → 5명
  ok(r3.ok && r3.cost === 13, '두 번째 구매 보병 13원');
  eq(Z.capUpgradeCost(save), 51, '세 번째 정원 업그레이드 51원');
  Z.buyCap(save, 0); // 51 → 정원 6
  var r4 = Z.buySoldier(save); // 17 → 6명
  ok(r4.ok && r4.cost === 17, '세 번째 구매 보병 17원');
  eq(Z.unitCount(save), 6, '보병 6명');

  // 궁수 고용: 보병 비용과 별도로 오르고, 자리가 없으면 정원 부족
  var s2 = Z.newSave();
  s2.gold = 200;
  ok(Z.buyUnit(s2, 'archer').ok === false, '정원이 꽉 차면 궁수도 고용 불가');
  Z.buyCap(s2, 0); // 20 → 정원 4
  var ra = Z.buyUnit(s2, 'archer');
  ok(ra.ok && ra.cost === 15, '첫 궁수 15원');
  eq(ra.group, 0, '궁수는 자리가 있는 그룹 1에 배치');
  eq(Z.groupUnitTypes(s2)[0].length, 4, '그룹 1 정원 4');
  eq(Z.groupUnitTypes(s2)[0][3], 'archer', '마지막 병사가 궁수');
  eq(Z.currentUnitCost(s2, 'archer'), 20, '두 번째 궁수 20원');
  eq(Z.currentUnitCost(s2, 'infantry'), 10, '궁수를 사도 보병 첫 비용은 그대로 10원');
  eq(s2.bought.infantry, 0, '보병 구매 수 0 유지');
  Z.buyCap(s2, 0); // 32 → 정원 5
  var rb = Z.buyUnit(s2, 'archer');
  ok(rb.ok && rb.cost === 20, '두 번째 궁수 20원');
  eq(Z.groupTypeCounts(s2)[0].archer, 2, '그룹 1 궁수 2명');
  eq(Z.groupTypeCounts(s2)[0].infantry, 3, '그룹 1 보병 3명');
  ok(Z.canBuyUnit(s2, 'infantry') === false || s2.gold >= 10, '고용 가능 판정 일관성');

  // 그룹 수 +1 (50원) + 병과별 그룹 이동
  save.gold += 60;
  var r5 = Z.buyGroup(save);
  ok(r5.ok && r5.cost === 50, '그룹 수 +1 50원');
  eq(Z.groupCount(save), 2, '그룹 2개');
  eq(save.groupCaps[1], 3, '새 그룹 정원 3');
  eq(Z.groupUpgradeCost(save), 80, '다음 그룹 업그레이드 80원');
  var mv = Z.moveUnit(save, 0, 1);
  ok(mv.ok, '그룹 간 병사 이동');
  eq(Z.groupCounts(save)[1], 1, '그룹 2에 1명');
  eq(Z.moveUnit(save, 1, 1).ok, false, '같은 그룹으로 이동 무시');
  var s3 = Z.newSave();
  s3.gold = 500;
  Z.buyCap(s3, 0); Z.buyCap(s3, 0); Z.buyCap(s3, 0); // 정원 6
  Z.buyUnit(s3, 'archer'); Z.buyUnit(s3, 'archer');
  Z.buyGroup(s3); Z.buyGroup(s3);
  var mva = Z.moveUnit(s3, 0, 1, 'archer');
  ok(mva.ok && mva.type === 'archer', '병과 지정 이동: 궁수만 옮김');
  eq(Z.groupTypeCounts(s3)[1].archer, 1, '그룹 2 궁수 1명');
  eq(Z.groupTypeCounts(s3)[1].infantry, 0, '그룹 2 보병 0명');
  eq(Z.groupTypeCounts(s3)[0].infantry, 3, '그룹 1 보병 3명 유지');
  eq(Z.groupTypeCounts(s3)[0].archer, 1, '그룹 1 궁수 1명 남음');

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
  // 반복 파밍 방지: 첫 보상이 반복 보상보다 훨씬 큼
  for (var i = 1; i <= 5; i++) {
    ok(Z.stageById(i).repeat <= 10 && Z.stageById(i).reward >= 40, 'S' + i + ' 보상표(첫 40~100 · 반복 10)');
  }
  // 세이브 → 편성 변환
  var plans = Z.plansForStage(save2, 1);
  eq(plans.length, 1, '스테이지 계획 수 = 그룹 수');
  ok(plans[0].waypoints.length > 0, '기본 경로가 있다');
  // 그룹 2의 기본 계획은 그룹 1과 겹치지 않게 살짝 뒤로 물러선다
  var savePlans = Z.newSave();
  savePlans.gold = 500;
  savePlans.groupCaps = [3, 3];
  var pp = Z.plansForStage(savePlans, 5);
  eq(pp.length, 2, '두 그룹 기본 계획');
  ok(pp[1].waypoints[0].x < pp[0].waypoints[0].x, '그룹 2 기본 목적지는 그룹 1보다 뒤 (' + pp[1].waypoints[0].x + ' < ' + pp[0].waypoints[0].x + ')');
  ok(pp[1].hold === true && pp[1].order === 'move', '5스테이지 기본 계획은 무브+홀드');
})();

/* ── 4. 지형 판정 (언덕·강·우선순위) ── */
(function () {
  var st = Z.stageById(2);
  eq(Z.terrainAtXY(st.terrain, 7.5, 4.5).id, 'hill', '2스테이지 능선 위 = 언덕');
  eq(Z.terrainAtXY(st.terrain, 7.5, 7.0).id, 'flat', '2스테이지 능선 아래 = 바닥');
  eq(Z.terrainAtXY(st.terrain, -5, 50).id, 'flat', '맵 밖 좌표는 바닥으로 보정');
  // 1스테이지는 전부 평지
  for (var y = 0; y < 10; y++) for (var x = 0; x < 16; x++) {
    if (Z.terrainAtXY(Z.stageById(1).terrain, x + 0.5, y + 0.5).id !== 'flat') { ok(false, '1스테이지는 전부 평지'); return; }
  }
  ok(true, '1스테이지는 전부 평지');

  // 강은 최소 2개 스테이지에 있다
  function countTerrain(terrain, id) {
    var n = 0;
    for (var r = 0; r < Z.WORLD.h; r++) for (var c = 0; c < Z.WORLD.w; c++) {
      if (Z.terrainAtXY(terrain, c + 0.5, r + 0.5).id === id) n++;
    }
    return n;
  }
  var riverStages = [];
  for (var s = 1; s <= 5; s++) {
    if (countTerrain(Z.stageById(s).terrain, 'river') > 0) riverStages.push(s);
  }
  ok(riverStages.length >= 2, '강이 있는 스테이지 최소 2개 (' + riverStages.join(',') + ')');
  ok(riverStages.indexOf(3) >= 0 && riverStages.indexOf(5) >= 0, '3·5스테이지에 강');
  eq(Z.terrainAtXY(Z.stageById(5).terrain, 8.5, 5.0).id, 'river', '5스테이지 중앙 강 = river');
  eq(Z.terrainAtXY(Z.stageById(5).terrain, 5.5, 4.5).id, 'hill', '5스테이지 강둑 언덕 = hill');
  eq(Z.terrainAtXY(Z.stageById(3).terrain, 7.5, 4.0).id, 'river', '3스테이지 강가 = river');
  eq(Z.terrainAtXY(Z.stageById(3).terrain, 4.5, 4.5).id, 'hill', '3스테이지 왼쪽 언덕 = hill');
  // 겹침 우선순위: hill > river > flat
  var terr = Z.buildTerrain([{ x0: 4, x1: 7, y0: 4, y1: 5 }], [{ x0: 5, x1: 9, y0: 4, y1: 6 }]);
  eq(terr[4].charAt(5), '^', '언덕·강 겹침 → 언덕 우선');
  eq(terr[4].charAt(7), '~', '언덕 밖 강 → 강');
  eq(terr[5].charAt(5), '~', '아래 칸 강 → 강');
  eq(terr[4].charAt(4), '^', '강 밖 언덕 → 언덕');
  eq(terr[0].charAt(0), '.', '둘 다 아님 → 평지');
})();

/* ── 5. 전투: 언덕 보너스 (피해 1.1 · 사거리 1.1 · 회피 10%) ── */
(function () {
  // 언덕 위 1명이 바닥의 적 1명과 싸울 때: 첫 일격 피해가 1.1
  var st = Z.buildStage({
    id: 90, name: 'hill-duel', hills: [{ x0: 5, x1: 9, y0: 4, y1: 6 }],
    playerSpawns: [[7.5, 4.5]],
    enemies: [{ name: 'e', count: 1, spawns: [[7.5, 5.4]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b = Z.createBattle({ stage: st, counts: [1], plans: [plan('hold', true, [])], seed: 5 });
  // 'hold' 로 시작하면 바로 홀드 상태
  eq(b.groups[0].order, 'hold', '경로 없는 홀드 그룹은 처음부터 홀드');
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

  // 사거리 +10%: 언덕 유닛(사거리 1.1)은 거리 1.05의 적을 때릴 수 있다.
  var st2 = Z.buildStage({
    id: 91, name: 'range', hills: [{ x0: 5, x1: 9, y0: 4, y1: 6 }],
    playerSpawns: [[7.5, 4.5]],
    enemies: [{ name: 'e', count: 1, spawns: [[7.5, 5.55]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b2 = Z.createBattle({ stage: st2, counts: [1], plans: [plan('hold', true, [])], seed: 3 });
  var rangeHit = false;
  for (var j = 0; j < 60 * 2; j++) {
    Z.stepBattle(b2);
    if (b2.events.some(function (ev) { return ev.type === 'hit' && ev.id === 1; })) rangeHit = true;
  }
  ok(rangeHit, '언덕 유닛은 1.05 거리의 적을 때린다(사거리 1.1)');

  // 같은 거리에서 바닥 유닛은 못 때린다
  var st3 = Z.buildStage({
    id: 92, name: 'range-flat', hills: [],
    playerSpawns: [[7.5, 3.5]],
    enemies: [{ name: 'e', count: 1, spawns: [[7.5, 4.55]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b3 = Z.createBattle({ stage: st3, counts: [1], plans: [plan('hold', true, [])], seed: 3 });
  var flatRangeHit = false;
  for (var m = 0; m < 60 * 2; m++) {
    Z.stepBattle(b3);
    if (b3.events.some(function (ev) { return ev.type === 'hit' && ev.id === 1; })) flatRangeHit = true;
  }
  ok(!flatRangeHit, '바닥 유닛(사거리 1.0)은 1.05 거리의 적을 못 때린다');

  // 회피 10%: 언덕 위 대상을 4,000틱 공격했을 때 빗나감 비율 ≈ 10%
  var st4 = Z.buildStage({
    id: 93, name: 'eva', hills: [{ x0: 5, x1: 9, y0: 4, y1: 6 }],
    playerSpawns: [[7.5, 4.55]],   // 언덕 위 대상
    enemies: [{ name: 'e', count: 1, spawns: [[7.5, 3.75]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b4 = Z.createBattle({ stage: st4, counts: [1], plans: [plan('hold', true, [])], seed: 77 });
  var hits = 0, misses = 0;
  for (var t = 0; t < 60 * 4200 && !b4.over; t++) {
    Z.stepBattle(b4);
    // 회피율 측정용: 맞아도 계속 살아 있게 되돌린다
    for (var q = 0; q < b4.events.length; q++) {
      var ev2 = b4.events[q];
      if (ev2.id !== 2) continue; // 바닥 쪽 공격자(2번)의 공격만 센다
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
  // 6-1. 사거리 3.3의 적에게 활을 쏘아 화살이 날아가 맞는다 (사거리 3.5)
  var st = Z.buildStage({
    id: 110, name: 'archer-shot', hills: [],
    playerSpawns: [[3.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[6.3, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b = Z.createBattle({ stage: st, counts: [['archer']], plans: [plan('hold', true, [])], seed: 3 });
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
  if (sawHit) eq(sawHit.dmg, 1.4, '궁수 화살 피해 1.4');
  if (sawShoot && sawHit) {
    ok(sawHit.t > sawShoot.t, '화살은 발사 뒤 비행 시간을 거쳐 명중 (' + (sawHit.t - sawShoot.t).toFixed(2) + '초 비행)');
    ok(sawHit.t - sawShoot.t > 0.1, '화살 비행 시간이 있다(즉시 타격 아님)');
  }
  eq(b.units[0].ranged, true, '궁수 유닛은 ranged');
  eq(b.units[0].maxHp, 6, '궁수 HP 6');
  eq(b.units[0].range, 3.5, '궁수 사거리 3.5');

  // 6-2. 사거리 밖(3.6)의 적은 쏘지 않는다
  var stOut = Z.buildStage({
    id: 111, name: 'archer-out', hills: [],
    playerSpawns: [[3.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[6.6, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bOut = Z.createBattle({ stage: stOut, counts: [['archer']], plans: [plan('hold', true, [])], seed: 3 });
  var shotOut = false;
  var evOut = collectEvents(bOut, 60 * 3, function (evs) { return evs.some(function (e) { return e.type === 'shoot'; }); });
  shotOut = evOut.some(function (e) { return e.type === 'shoot'; });
  ok(!shotOut, '궁수는 사거리 3.5 밖(3.6)의 적을 쏘지 않는다');
  eq(bOut.units[1].hp, 10, '사거리 밖 적은 피해 없음');

  // 6-3. 보병은 화살을 쏘지 않는다(근접 hit)
  var stInf = Z.buildStage({
    id: 112, name: 'inf-melee', hills: [],
    playerSpawns: [[3.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[3.9, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bInf = Z.createBattle({ stage: stInf, counts: [1], plans: [plan('hold', true, [])], seed: 3 });
  var evInf = collectEvents(bInf, 60 * 3, function (evs) { return evs.some(function (e) { return e.type === 'hit'; }); });
  ok(!evInf.some(function (e) { return e.type === 'shoot'; }), '보병은 화살 투사체를 쏘지 않는다');
  ok(evInf.some(function (e) { return e.type === 'hit' && e.kind === 'melee' && e.dmg === 1; }), '보병은 근접 피해 1');
  eq(bInf.projectiles.length, 0, '보병 전투에는 투사체가 없다');

  // 6-4. 궁수 고용 비용 (점진적 15×1.3^n)
  var s = Z.newSave();
  s.gold = 100;
  eq(Z.canBuyUnit(s, 'archer'), false, '정원이 꽉 차면 궁수 고용 불가');
  Z.buyCap(s, 0); // 정원 4
  eq(Z.currentUnitCost(s, 'archer'), 15, '궁수 첫 비용 15원');
  var r1 = Z.buyUnit(s, 'archer');
  ok(r1.ok && r1.cost === 15, '궁수 고용 15원');
  eq(Z.currentUnitCost(s, 'archer'), 20, '궁수 다음 비용 20원');
  Z.buyCap(s, 0); Z.buyCap(s, 0); // 정원 6
  var r2 = Z.buyUnit(s, 'archer');
  ok(r2.ok && r2.cost === 20, '두 번째 궁수 20원');
  eq(Z.unitCount(s), 5, '병사 5명(보병 3 + 궁수 2)');
  eq(Z.groupTypeCounts(s)[0].archer, 2, '그룹 1 궁수 2명');
  // 궁수는 보병보다 체력이 낮다
  ok(Z.UNIT_TYPES.archer.hp < Z.UNIT_TYPES.infantry.hp, '궁수는 보병보다 체력이 낮다');
  ok(Z.UNIT_TYPES.archer.range > Z.UNIT_TYPES.infantry.range, '궁수는 보병보다 사거리가 길다');
})();

/* ── 7. 강 지형: 모든 것 -10% 디버프 ── */
(function () {
  // 7-1. 강 위에서 주는 피해 ×0.9 (강 공격자 → 평지 대상)
  var stA = Z.buildStage({
    id: 120, name: 'river-attacker', hills: [], rivers: [{ x0: 3, x1: 4, y0: 0, y1: 10 }],
    playerSpawns: [[3.5, 5.0]],                        // 강 위(col 3)
    enemies: [{ name: 'e', count: 1, spawns: [[4.2, 5.0]], order: 'hold', hold: true, waypoints: [] }] // 평지(col 4)
  });
  eq(Z.terrainAtXY(stA.terrain, 3.5, 5.0).id, 'river', '공격자 위치 = 강');
  eq(Z.terrainAtXY(stA.terrain, 4.2, 5.0).id, 'flat', '대상 위치 = 평지');
  var bA = Z.createBattle({ stage: stA, counts: [1], plans: [plan('hold', true, [])], seed: 3 });
  var hitA = null;
  for (var i = 0; i < 60 * 3 && !hitA; i++) {
    Z.stepBattle(bA);
    hitA = bA.events.find(function (e) { return e.type === 'hit' && e.id === 1; });
  }
  ok(!!hitA, '강 위 공격자가 때린다');
  if (hitA) near(hitA.dmg, 0.9, 1e-9, '강 위 유닛이 주는 피해 0.9 (-10%)');

  // 7-2. 강 위에서 받는 피해 ×1.1 (평지 공격자 → 강 대상)
  var stB = Z.buildStage({
    id: 121, name: 'river-target', hills: [], rivers: [{ x0: 4, x1: 5, y0: 0, y1: 10 }],
    playerSpawns: [[1.5, 5.0]],                        // 평지
    enemies: [{ name: 'e', count: 1, spawns: [[4.5, 5.0]], order: 'hold', hold: true, waypoints: [] }] // 강 위(col 4)
  });
  // 공격자는 사거리 0.65 앞(3.85 → col 3 평지)에 멈춘다
  var bB = Z.createBattle({ stage: stB, counts: [1], plans: [plan('attack', false, [[5.0, 5.0]])], seed: 3 });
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

  // 7-2b. 강 대 강: 0.9 × 1.1 = 0.99
  var stC = Z.buildStage({
    id: 122, name: 'river-both', hills: [], rivers: [{ x0: 3, x1: 6, y0: 0, y1: 10 }],
    playerSpawns: [[3.2, 5.0]], enemies: [{ name: 'e', count: 1, spawns: [[3.9, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bC = Z.createBattle({ stage: stC, counts: [1], plans: [plan('hold', true, [])], seed: 3 });
  var hitC = null;
  for (var k = 0; k < 60 * 3 && !hitC; k++) {
    Z.stepBattle(bC);
    hitC = bC.events.find(function (e) { return e.type === 'hit' && e.id === 1; });
  }
  ok(!!hitC, '강 대 강 교전');
  if (hitC) near(hitC.dmg, 0.99, 1e-9, '강 위→강 위 피해 = 1 × 0.9 × 1.1 = 0.99');

  // 7-3. 이동 속도 ×0.9: 강 위 1초 이동 = 0.9칸 (평지 1.0칸)
  var stM = Z.buildStage({
    id: 123, name: 'river-move', hills: [], rivers: [{ x0: 2, x1: 9, y0: 0, y1: 10 }],
    playerSpawns: [[2.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[14.0, 9.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bM = Z.createBattle({ stage: stM, counts: [1], plans: [plan('move', false, [[4.0, 5.0]])], seed: 1 });
  for (var m = 0; m < 60; m++) Z.stepBattle(bM);
  near(bM.units[0].x - 2.0, 0.9, 0.02, '강 위 이동 속도 0.9칸/초');
  var stM2 = Z.buildStage({
    id: 124, name: 'flat-move', hills: [], rivers: [],
    playerSpawns: [[2.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[14.0, 9.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bM2 = Z.createBattle({ stage: stM2, counts: [1], plans: [plan('move', false, [[4.0, 5.0]])], seed: 1 });
  for (var m2 = 0; m2 < 60; m2++) Z.stepBattle(bM2);
  near(bM2.units[0].x - 2.0, 1.0, 0.02, '평지 이동 속도 1.0칸/초');

  // 7-4. 공격 속도 ×0.9: 공격 간격 1 / (1 × 0.9) = 1.111초 (평지 1.0초)
  var stS = Z.buildStage({
    id: 125, name: 'river-speed', hills: [], rivers: [{ x0: 3, x1: 6, y0: 0, y1: 10 }],
    playerSpawns: [[3.5, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[4.2, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bS = Z.createBattle({ stage: stS, counts: [1], plans: [plan('hold', true, [])], seed: 3 });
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
  if (swingTimes.length >= 3) {
    var interval = swingTimes[2] - swingTimes[1];
    near(interval, 1 / 0.9, 0.02, '강 위 공격 간격 1.111초 (공속 ×0.9)');
  }
  // 평지에서의 공격 간격 1.0초
  var stS2 = Z.buildStage({
    id: 126, name: 'flat-speed', hills: [], rivers: [],
    playerSpawns: [[3.5, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[4.2, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var bS2 = Z.createBattle({ stage: stS2, counts: [1], plans: [plan('hold', true, [])], seed: 3 });
  var sw2 = [];
  for (var s2 = 0; s2 < 60 * 5; s2++) {
    Z.stepBattle(bS2);
    for (var q2 = 0; q2 < bS2.events.length; q2++) if (bS2.events[q2].type === 'swing' && bS2.events[q2].id === 1) sw2.push(bS2.events[q2].t);
    bS2.events.length = 0;
    for (var ru2 = 0; ru2 < bS2.units.length; ru2++) { bS2.units[ru2].hp = 10; bS2.units[ru2].alive = true; }
  }
  if (sw2.length >= 3) near(sw2[2] - sw2[1], 1.0, 0.02, '평지 공격 간격 1.0초');
  else ok(false, '평지 공격 표본 충분(' + sw2.length + ')');

  // 7-5. 사거리 ×0.9: 강 위 궁수 사거리 3.15 → 거리 3.3의 적을 못 쏜다
  var stR = Z.buildStage({
    id: 127, name: 'river-range', hills: [], rivers: [{ x0: 2, x1: 5, y0: 0, y1: 10 }],
    playerSpawns: [[3.0, 5.0]],                         // 강 위(col 3)
    enemies: [{ name: 'e', count: 1, spawns: [[6.3, 5.0]], order: 'hold', hold: true, waypoints: [] }] // 거리 3.3
  });
  var bR = Z.createBattle({ stage: stR, counts: [['archer']], plans: [plan('hold', true, [])], seed: 3 });
  var evR = collectEvents(bR, 60 * 3, function (evs) { return evs.some(function (e) { return e.type === 'shoot'; }); });
  ok(!evR.some(function (e) { return e.type === 'shoot'; }), '강 위 궁수(사거리 3.15)는 거리 3.3의 적을 못 쏜다');
  // 같은 궁수가 평지에서는 거리 3.3의 적을 쏜다(테스트 6-1)
  // 거리 3.1이면 강 위에서도 쏜다
  var stR2 = Z.buildStage({
    id: 128, name: 'river-range-in', hills: [], rivers: [{ x0: 2, x1: 5, y0: 0, y1: 10 }],
    playerSpawns: [[3.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[6.1, 5.0]], order: 'hold', hold: true, waypoints: [] }] // 거리 3.1
  });
  var bR2 = Z.createBattle({ stage: stR2, counts: [['archer']], plans: [plan('hold', true, [])], seed: 3 });
  var evR2 = collectEvents(bR2, 60 * 2, function (evs) { return evs.some(function (e) { return e.type === 'shoot'; }); });
  ok(evR2.some(function (e) { return e.type === 'shoot'; }), '강 위 궁수는 거리 3.1의 적은 쏜다');
})();

/* ── 8. 어택땅 · 무브 · 홀드 → 자유 공격 ── */
(function () {
  function flatStage() {
    return Z.buildStage({
      id: 94, name: 'orders', hills: [],
      playerSpawns: [[1.5, 5.0]],
      enemies: [{ name: 'e', count: 1, spawns: [[13.5, 5.0]], order: 'hold', hold: true, waypoints: [] }]
    });
  }
  // 8-1. 어택땅: 경로 중 적을 만나면 멈춰 싸운다
  var b = Z.createBattle({ stage: flatStage(), counts: [1], plans: [plan('attack', false, [[15.4, 5.0]])], seed: 2 });
  var foughtEarly = false;
  for (var i = 0; i < 60 * 20; i++) {
    Z.stepBattle(b);
    if (b.events.some(function (e) { return e.type === 'hit'; })) { foughtEarly = true; break; }
  }
  ok(foughtEarly, '어택땅: 경로 도중 적과 교전');
  ok(b.units[0].x < 13.4 && !b.groups[0].arrived, '어택땅: 목적지(15.4)에 닿기 전에 교전이 시작됨 (x=' + b.units[0].x.toFixed(1) + ')');
  // 적을 처치한 뒤에는 경로를 재개해 목적지(자유 공격)로 향한다
  Z.runBattle(b, 30);
  eq(b.winner, 'player', '어택땅: 교전 승리');

  // 8-2. 무브: 적을 무시하고 목적지까지 지나쳐 간다
  var b2 = Z.createBattle({ stage: flatStage(), counts: [1], plans: [plan('move', false, [[14.8, 5.0]])], seed: 2 });
  var passedEnemy = false, hitDuringMove = false;
  for (var j = 0; j < 60 * 30 && !b2.groups[0].arrived; j++) {
    Z.stepBattle(b2);
    if (b2.units[0].x > 13.6) passedEnemy = true;
    if (b2.events.some(function (e) { return e.type === 'hit' && e.id === 1; })) hitDuringMove = true;
  }
  ok(passedEnemy && b2.units[1].alive && b2.units[1].hp === 10 && !hitDuringMove, '무브: 싸우지 않고 적을 지나쳐 목적지로');
  eq(b2.units[0].group.arrived, true, '무브: 목적지 도착');
  eq(b2.groups[0].order, 'free', '무브(홀드 X): 도착 즉시 자유 공격');
  Z.stepBattle(b2); Z.stepBattle(b2);
  ok(b2.units[0].targetId != null, '자유 공격: 적을 추격');

  // 8-3. 무브 + 홀드: 도착 후 60초 홀드 → 자유 공격
  var st3 = Z.buildStage({
    id: 95, name: 'hold', hills: [],
    playerSpawns: [[1.5, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[6.5, 1.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b3 = Z.createBattle({ stage: st3, counts: [1], plans: [plan('move', true, [[7.0, 8.0]])], seed: 4 });
  var arriveT = null, holdEndT = null;
  for (var k = 0; k < 60 * 90 && !b3.over; k++) {
    Z.stepBattle(b3);
    var g = b3.groups[0];
    if (arriveT === null && g.order === 'hold') { arriveT = b3.time; ok(g.holdLeft > 59 && g.holdLeft <= 60, '홀드 시작 시 타이머 60초'); }
    if (arriveT !== null && holdEndT === null && g.order === 'free') { holdEndT = b3.time; }
  }
  ok(arriveT !== null, '무브+홀드: 도착 후 홀드 상태 진입');
  ok(holdEndT !== null, '무브+홀드: 60초 뒤 자유 공격 전환');
  if (arriveT !== null && holdEndT !== null) near(holdEndT - arriveT, 60, 0.1, '홀드 유지 시간 = 60초');
  eq(b3.winner, 'player', '홀드 만료 뒤 자유 공격으로 적을 처치');

  // 8-4. 홀드는 사거리 안의 적만 때린다(추격하지 않는다)
  var st4 = Z.buildStage({
    id: 96, name: 'hold-range', hills: [],
    playerSpawns: [[3.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[10.0, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b4 = Z.createBattle({ stage: st4, counts: [1], plans: [plan('hold', true, [])], seed: 4 });
  for (var m = 0; m < 60 * 5; m++) Z.stepBattle(b4);
  eq(b4.units[0].x, 3.0, '홀드 중에는 제자리 유지');
  eq(b4.units[1].hp, 10, '홀드 중 사거리 밖 적은 공격하지 않음');

  // 8-5. 홀드 궁수는 사거리 3.5 안의 적만 쏜다
  var st5 = Z.buildStage({
    id: 98, name: 'hold-archer', hills: [],
    playerSpawns: [[3.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[7.0, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b5 = Z.createBattle({ stage: st5, counts: [['archer']], plans: [plan('hold', true, [])], seed: 4 });
  for (var m5 = 0; m5 < 60 * 4; m5++) Z.stepBattle(b5);
  eq(b5.units[0].x, 3.0, '홀드 궁수는 제자리 유지');
  eq(b5.units[1].hp, 10, '홀드 궁수는 사거리 3.5 밖(4.0) 적을 쏘지 않음');
})();

/* ── 9. 교착 방지: 양측 홀드 → 60초 만료 → 반드시 끝난다 ── */
(function () {
  var st = Z.buildStage({
    id: 97, name: 'stalemate', hills: [],
    playerSpawns: [[4.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[12.0, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b = Z.createBattle({ stage: st, counts: [1], plans: [plan('hold', true, [])], seed: 9 });
  var switched = [];
  for (var i = 0; i < 60 * 90 && !b.over; i++) {
    Z.stepBattle(b);
    for (var k = 0; k < b.events.length; k++) {
      var e = b.events[k];
      if (e.type === 'order' && e.order === 'free' && e.reason === 'hold-expired') switched.push(e);
    }
    b.events.length = 0;
  }
  eq(switched.length, 2, '양측 모두 홀드 만료로 자유 공격 전환');
  if (switched.length === 2) {
    near(switched[0].t, 60, 0.05, '첫 홀드 만료 60초');
    near(switched[1].t, 60, 0.05, '두 번째 홀드 만료 60초');
  }
  ok(b.over, '교착 없이 전투 종료');
  ok(b.time < 75, '만료 후 곧바로 교전이 붙는다 (' + b.time.toFixed(1) + 's)');
  ok(b.winner === 'player' || b.winner === 'enemy', '승자 결정');

  // 시간 초과 강제 종료 규칙(최대 240초)도 존재
  eq(Z.MAX_BATTLE_SECONDS, 240, '최대 전투 시간 240초');
  eq(Z.SUDDEN_DEATH_SECONDS, 150, '150초 이후 자동 자유 공격');
})();

/* ── 10. 전투 중 개입 없음 — 같은 시드면 결과가 같다 ── */
(function () {
  var a = Z.createBattle({ stageId: 2, counts: [4], plans: [plan('attack', false, [[7.5, 4.5]])], seed: 4242 });
  var c = Z.createBattle({ stageId: 2, counts: [4], plans: [plan('attack', false, [[7.5, 4.5]])], seed: 4242 });
  Z.runBattle(a); Z.runBattle(c);
  eq(a.winner, c.winner, '같은 시드 → 같은 승부');
  eq(a.time, c.time, '같은 시드 → 같은 종료 시각');
  ok(a.time < Z.MAX_BATTLE_SECONDS, '일반 전투는 시간 제한 전에 끝남');
  // 전투 중에는 유닛에게 명령을 바꿀 수 있는 API 자체가 없다(계획은 생성 시 고정)
  ok(typeof a.setOrder === 'undefined', '전투 중 명령 변경 API 없음');
})();

/* ── 11. 진형: 앞줄 보병 · 뒷줄 궁수 ── */
(function () {
  var st = Z.buildStage({
    id: 130, name: 'formation', hills: [], rivers: [],
    playerSpawns: [[2.0, 4.0], [2.0, 5.0], [2.0, 6.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[13.0, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b = Z.createBattle({ stage: st, counts: [['infantry', 'archer', 'infantry']], plans: [plan('attack', false, [[10.0, 5.0]])], seed: 1 });
  var infs = b.units.filter(function (u) { return u.team === 'player' && u.type === 'infantry'; });
  var arcs = b.units.filter(function (u) { return u.team === 'player' && u.type === 'archer'; });
  eq(infs.length, 2, '보병 2명');
  eq(arcs.length, 1, '궁수 1명');
  ok(infs.every(function (u) { return u.slotLayer === 0; }), '보병은 앞줄(layer 0)');
  ok(arcs.every(function (u) { return u.slotLayer === 1; }), '궁수는 뒷줄(layer 1)');
  var infX = Math.max.apply(null, infs.map(function (u) { return u.slotX; }));
  ok(arcs[0].slotX < infX - 0.5, '적을 바라볼 때 궁수 자리가 보병 앞줄보다 뒤 (궁수 ' + arcs[0].slotX.toFixed(2) + ' < 보병 ' + infX.toFixed(2) + ')');
  near(infX - arcs[0].slotX, Z.FORMATION_ROW, 0.05, '앞줄·뒷줄 간격 = ' + Z.FORMATION_ROW);
  var ys = infs.map(function (u) { return u.slotY; }).sort(function (a, c) { return a - c; });
  near(ys[1] - ys[0], Z.FORMATION_SPACING, 0.05, '앞줄 보병 좌우 간격 = ' + Z.FORMATION_SPACING);
  near((ys[0] + ys[1]) / 2, 5.0, 0.01, '앞줄은 목적지 높이에 가운데 정렬');
  near(arcs[0].slotY, 5.0, 0.01, '궁수 1명은 뒷줄 가운데');

  // 반대 방향(오른쪽 → 왼쪽)에서는 궁수 자리가 오른쪽(뒤)이어야 한다
  var st2 = Z.buildStage({
    id: 131, name: 'formation-left', hills: [], rivers: [],
    playerSpawns: [[14.0, 4.6], [14.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[3.0, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b2 = Z.createBattle({ stage: st2, counts: [['infantry', 'archer']], plans: [plan('attack', false, [[6.0, 5.0]])], seed: 1 });
  var inf2 = b2.units.find(function (u) { return u.team === 'player' && u.type === 'infantry'; });
  var arc2 = b2.units.find(function (u) { return u.team === 'player' && u.type === 'archer'; });
  ok(arc2.slotX > inf2.slotX + 0.5, '왼쪽으로 향할 때도 궁수가 뒷줄 (' + arc2.slotX.toFixed(2) + ' > ' + inf2.slotX.toFixed(2) + ')');

  // 궁수만 있는 그룹은 목적지 자리(앞줄)에 선다
  var b3 = Z.createBattle({ stage: st, counts: [['archer', 'archer']], plans: [plan('attack', false, [[10.0, 5.0]])], seed: 1 });
  var a3 = b3.units.filter(function (u) { return u.team === 'player'; });
  ok(a3.every(function (u) { return Math.abs(u.slotX - 10.0) < 0.01; }), '궁수만 있는 그룹은 목적지에 바로 선다');

  // 실제 전투에서도 보병이 먼저 맞고 궁수가 뒤에서 쏜다 (S3 언덕 홀드)
  var b4 = Z.createBattle({ stageId: 3, counts: [['infantry', 'infantry', 'infantry', 'infantry', 'archer']], plans: [plan('move', true, [[5.6, 4.5]])], seed: 21 });
  Z.runBattle(b4);
  eq(b4.winner, 'player', '3스테이지 4보1궁 언덕 홀드 승리');
})();

/* ── 12. 세이브 마이그레이션 (v1 → v2) ── */
(function () {
  // v1 세이브: 보병만 있고 types/bought가 없다
  var v1 = {
    v: 1, gold: 77, purchased: 2, capUps: 1, groupUps: 0,
    groupCaps: [4], assign: [0, 0, 0, 0, 0], unlocked: 3,
    cleared: [true, true, false, false, false], stage: 2,
    plans: { '1': [{ order: 'attack', hold: false, waypoints: [{ x: 12.6, y: 5.0 }] }] }
  };
  var m = Z.migrateSave(v1);
  eq(m.v, 2, 'v1 → v2 버전 올림');
  eq(m.gold, 77, '자금 보존');
  eq(m.types.length, 5, '구매한 보병 2명 + 시작 3명 = 5명');
  ok(m.types.every(function (t) { return t === 'infantry'; }), 'v1의 병사는 전부 보병으로 변환');
  eq(m.bought.infantry, 2, '보병 구매 수 2 보존');
  eq(m.bought.archer, 0, '궁수 구매 수 0');
  eq(m.assign.join(','), '0,0,0,0,0', '소속 그룹 보존');
  eq(m.groupCaps.join(','), '4', '그룹 정원 보존');
  eq(m.capUps, 1, '정원 업그레이드 횟수 보존');
  eq(m.unlocked, 3, '열린 스테이지 보존');
  eq(m.cleared[0] && m.cleared[1] && !m.cleared[2], true, '클리어 기록 보존');
  eq(m.stage, 2, '현재 스테이지 보존');
  eq(m.plans['1'][0].waypoints[0].x, 12.6, '작전 계획 보존');
  eq(Z.unitCount(m), 5, '병사 수 5');
  // 마이그레이션 세이브로도 고용·전투가 그대로 된다
  m.gold += 200;
  ok(Z.buyCap(m, 0).ok, '마이그레이션 세이브로 정원 강화 #1'); // 32 → 정원 5
  ok(Z.buyCap(m, 0).ok, '마이그레이션 세이브로 정원 강화 #2'); // 51 → 정원 6
  ok(Z.buyUnit(m, 'archer').ok, '마이그레이션 세이브로 궁수 고용');
  eq(Z.groupTypeCounts(m)[0].archer, 1, '마이그레이션 세이브 병영: 궁수 1명 고용됨');

  // v2 세이브 왕복 보존
  var s = Z.newSave();
  s.gold = 150;
  Z.buyCap(s, 0); Z.buyCap(s, 0);
  Z.buyUnit(s, 'archer'); Z.buyUnit(s, 'archer');
  Z.buyGroup(s);
  Z.moveUnit(s, 0, 1, 'archer');
  s.cleared[0] = true; s.unlocked = 2; s.stage = 2;
  s.plans['2'] = [{ order: 'move', hold: true, waypoints: [{ x: 7.5, y: 4.5 }] }];
  var round = Z.migrateSave(JSON.parse(JSON.stringify(s)));
  eq(round.v, 2, 'v2 왕복 버전');
  eq(round.gold, s.gold, 'v2 왕복 자금');
  eq(round.types.join(','), s.types.join(','), 'v2 왕복 병과 목록');
  eq(round.assign.join(','), s.assign.join(','), 'v2 왕복 소속 그룹');
  eq(round.bought.archer, 2, 'v2 왕복 궁수 구매 수');
  eq(round.groupCaps.join(','), s.groupCaps.join(','), 'v2 왕복 정원');
  eq(round.plans['2'][0].hold, true, 'v2 왕복 작전 계획');
  eq(Z.unitCount(round), Z.unitCount(s), 'v2 왕복 병사 수');

  // 깨진 세이브는 기본값으로 안전하게
  var bad = [null, undefined, 'x', 42, {}, { v: 99, gold: 999 }, { v: 1, gold: 'abc', purchased: -5 }];
  bad.forEach(function (raw, idx) {
    var r = Z.migrateSave(raw);
    ok(r && r.v === 2 && Array.isArray(r.types) && r.types.length >= Z.START_UNITS, '손상 세이브 ' + idx + ' → 안전한 v2 기본값');
    ok(isFinite(r.gold) && r.gold >= 0, '손상 세이브 ' + idx + ' 자금 유효');
    ok(r.groupCaps.length >= 1 && r.assign.length === r.types.length, '손상 세이브 ' + idx + ' 편성 유효');
  });
  eq(Z.migrateSave({ v: 1, gold: 50 }).gold, 50, 'v1 최소 세이브 자금 보존');
  eq(Z.migrateSave({ v: 1, gold: 50 }).types.length, 3, 'v1 최소 세이브 시작 3명');

  // 정원이 넘게 들어 있는 v1 세이브 → 자리가 있는 그룹으로 재배치
  var over = Z.migrateSave({ v: 1, gold: 10, purchased: 3, groupCaps: [3, 3], assign: [0, 0, 0, 0, 0, 0], unlocked: 1, cleared: [] });
  eq(Z.groupCounts(over).join(','), '3,3', '정원 초과 소속은 빈 그룹으로 재배치');
  ok(over.assign.length === 6, '병사 수 유지(6)');
  // 잘못된 병과·음수 구매 수 정리
  var weird = Z.migrateSave({ v: 2, gold: 30, types: ['infantry', 'dragon', 'archer'], bought: { infantry: -3, archer: 'x' }, groupCaps: [5], assign: [0, 9, -1] });
  eq(weird.types.join(','), 'infantry,infantry,archer', '알 수 없는 병과는 보병으로');
  ok(weird.bought.infantry >= 0 && weird.bought.archer >= 0, '음수·문자 구매 수 정리');
  ok(weird.assign.every(function (g) { return g >= 0 && g < weird.groupCaps.length; }), '범위 밖 소속 그룹 정리');
  eq(weird.bought.archer, 1, '시작 지급분(궁수 1)을 뺀 구매 수 보정');
})();

/* ── 13. 5개 스테이지 밸런스 (헤드리스 시뮬레이션) ── */
(function () {
  // 13-1. 자연 진행(궁수를 섞어 고용): 5개 스테이지를 순서대로 클리어
  function spendAll(save, archerRatio) {
    var guard = 0;
    while (guard++ < 200) {
      var archers = save.types.filter(function (t) { return t === 'archer'; }).length;
      var wantArcher = archers < Math.round((save.types.length + 1) * archerRatio);
      if (Z.unitCount(save) < Z.totalCapacity(save)) {
        var tid = wantArcher ? 'archer' : 'infantry';
        if (Z.canBuyUnit(save, tid)) { Z.buyUnit(save, tid, 0); continue; }
        var other = tid === 'archer' ? 'infantry' : 'archer';
        if (Z.canBuyUnit(save, other)) { Z.buyUnit(save, other, 0); continue; }
      }
      var cc = Z.capUpgradeCost(save), gc = Z.groupUpgradeCost(save), groups = Z.groupCount(save);
      if (groups < 2 && save.gold >= gc && (save.gold < cc || cc > gc * 0.8)) { Z.buyGroup(save); continue; }
      if (save.gold >= cc) {
        var counts = Z.groupCounts(save), gi = 0;
        for (var i = 1; i < counts.length; i++) if (counts[i] > counts[gi]) gi = i;
        Z.buyCap(save, gi); continue;
      }
      if (groups < 2 && save.gold >= gc) { Z.buyGroup(save); continue; }
      break;
    }
  }
  var tactic = {
    1: plan('attack', false, [[12.6, 5.0]]),
    2: plan('move', true, [[7.5, 4.5]]),
    3: plan('move', true, [[5.6, 4.5]]),
    4: plan('attack', false, [[9.2, 3.5]]),
    5: plan('move', true, [[6.0, 4.5]])
  };
  var save = Z.newSave();
  var rates = {};
  for (var sid = 1; sid <= 5; sid++) {
    spendAll(save, 0.3);
    var groups = Z.groupUnitTypes(save);
    var plans = Z.plansForStage(save, sid);
    plans[0] = tactic[sid];
    rates[sid] = runStage(sid, groups, plans, 100, 60);
    ok(rates[sid] >= 0.85, '스테이지 ' + sid + ' 자연 진행 승률 ≥ 85% (' + Math.round(rates[sid] * 100) + '%, 병력 ' + Z.unitCount(save) + '명 ' + JSON.stringify(Z.groupCounts(save)) + ')');
    Z.grantReward(save, sid);
  }
  ok(rates[1] >= 0.95, '스테이지 1은 기본 경로로 편안한 승리 (' + Math.round(rates[1] * 100) + '%)');

  // 13-2. 1스테이지: 시작 편성(보병 3) + 기본 경로
  var s1 = runStage(1, [['infantry', 'infantry', 'infantry']], [plan('attack', false, [[12.6, 5.0]])], 7, 60);
  ok(s1 >= 0.95, '1스테이지 시작 보병 3명 기본 경로 ≥ 95% (' + Math.round(s1 * 100) + '%)');

  // 13-3. 2스테이지: 언덕 무브+홀드
  var hill2 = runStage(2, [['infantry', 'infantry', 'infantry', 'infantry']], [plan('move', true, [[7.5, 4.5]])], 7, 60);
  ok(hill2 >= 0.85, '2스테이지 4보병 능선 무브+홀드 ≥ 85% (' + Math.round(hill2 * 100) + '%)');
  var hill2a = runStage(2, [['infantry', 'infantry', 'infantry', 'archer']], [plan('move', true, [[7.5, 4.5]])], 7, 60);
  ok(hill2a >= 0.85, '2스테이지 3보1궁 능선 무브+홀드 ≥ 85% (' + Math.round(hill2a * 100) + '%)');

  // 13-4. 3스테이지(강): 언덕+궁수 홀드는 이기고, 정면 돌파는 어렵다
  var s3hill = runStage(3, [['infantry', 'infantry', 'infantry', 'infantry', 'archer']], [plan('move', true, [[5.6, 4.5]])], 7, 60);
  ok(s3hill >= 0.85, '3스테이지 4보1궁 언덕 홀드(강 건너 적) ≥ 85% (' + Math.round(s3hill * 100) + '%)');
  var s3front = runStage(3, [['infantry', 'infantry', 'infantry', 'infantry', 'archer']], [plan('attack', false, [[11.5, 6.0]])], 7, 60);
  ok(s3front <= 0.5, '3스테이지 정면 돌파는 어렵다 ≤ 50% (' + Math.round(s3front * 100) + '%)');
  var s3infFront = runStage(3, [['infantry', 'infantry', 'infantry', 'infantry', 'infantry']], [plan('attack', false, [[11.5, 6.0]])], 7, 60);
  ok(s3infFront <= 0.2, '3스테이지 보병만 정면 돌파는 어렵다 ≤ 20% (' + Math.round(s3infFront * 100) + '%)');
  var s3infHill = runStage(3, [['infantry', 'infantry', 'infantry', 'infantry', 'infantry']], [plan('move', true, [[5.6, 4.5]])], 7, 60);
  ok(s3infHill >= 0.8, '3스테이지 보병만이라도 언덕 홀드로는 이긴다 ≥ 80% (' + Math.round(s3infHill * 100) + '%)');

  // 13-5. 4스테이지: 어린 병력으로는 어렵고, 궁수를 섞은 8명이면 이긴다
  var noUp4 = runStage(4, [['infantry', 'infantry', 'infantry']], [plan('attack', false, [[9.2, 3.5]])], 7, 30);
  ok(noUp4 <= 0.2, '4스테이지는 시작 병력(3명)으로 어렵다 ≤ 20% (' + Math.round(noUp4 * 100) + '%)');
  var s4few = runStage(4, [['infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'archer']], [plan('attack', false, [[9.2, 3.5]])], 7, 60);
  ok(s4few <= 0.2, '4스테이지 5보1궁은 어렵다 ≤ 20% (' + Math.round(s4few * 100) + '%)');
  var s4mix = runStage(4, [['infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'archer', 'archer']], [plan('attack', false, [[9.2, 3.5]])], 7, 60);
  ok(s4mix >= 0.85, '4스테이지 6보2궁 공격 ≥ 85% (' + Math.round(s4mix * 100) + '%)');

  // 13-6. 5스테이지(강+언덕): 궁수+언덕 홀드로 이기고, 정면/보병만은 어렵다
  var s5mix = runStage(5, [['infantry', 'infantry', 'infantry', 'infantry', 'archer', 'archer']], [plan('move', true, [[6.0, 4.5]])], 7, 60);
  ok(s5mix >= 0.85, '5스테이지 4보2궁 언덕 홀드(강 위 적 궁수) ≥ 85% (' + Math.round(s5mix * 100) + '%)');
  var s5front = runStage(5, [['infantry', 'infantry', 'infantry', 'infantry', 'archer', 'archer']], [plan('attack', false, [[13.5, 5.4]])], 7, 60);
  ok(s5front <= 0.3, '5스테이지 정면 돌파는 어렵다 ≤ 30% (' + Math.round(s5front * 100) + '%)');
  var s5inf = runStage(5, [['infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry', 'infantry']], [plan('move', true, [[6.0, 4.5]])], 7, 60);
  ok(s5inf <= 0.2, '5스테이지는 보병만으로는 어렵다(궁수 필요) ≤ 20% (' + Math.round(s5inf * 100) + '%)');

  // 13-7. 모든 시뮬레이션이 시간 제한 안에 끝난다(무한 루프 없음)
  var worst = 0;
  for (var t = 0; t < 40; t++) {
    var b = Z.createBattle({ stageId: 5, counts: [['infantry', 'infantry', 'infantry', 'infantry', 'archer', 'archer']], plans: [plan('move', true, [[6.0, 4.5]])], seed: 900 + t });
    Z.runBattle(b);
    ok(b.over, '시드 ' + (900 + t) + ' 전투 종료');
    if (b.time > worst) worst = b.time;
  }
  ok(worst < Z.MAX_BATTLE_SECONDS, '모든 전투가 최대 시간(240초) 안에 종료 (최장 ' + worst.toFixed(1) + '초)');
})();

/* ── 결과 출력 ── */
console.log('\n제갈량 v2 엔진 테스트: ' + pass + ' 통과 / ' + fail + ' 실패');
if (fail) {
  failures.slice(0, 40).forEach(function (f) { console.log('  ✗ ' + f); });
  process.exit(1);
}
