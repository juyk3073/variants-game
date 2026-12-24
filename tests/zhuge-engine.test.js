/* 제갈량(ZHUGE) v1 — 엔진 단위·시뮬레이션 테스트
 * 실행: node tests/zhuge-engine.test.js
 *
 *  지형(언덕 +10%/+10%/+10%) · 점진적 비용 · 어택땅/무브/홀드 60초 → 자유 공격
 *  교착 방지(양측 홀드 → 60초 만료 → 전투 종료) · 5개 스테이지 클리어 가능 · 무한 루프 없음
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

/* ── 1. 데이터 표 ── */
(function () {
  eq(Z.TERRAIN.flat.dmgMul, 1, '바닥 피해 배율 1');
  eq(Z.TERRAIN.hill.dmgMul, 1.1, '언덕 피해 +10%');
  eq(Z.TERRAIN.hill.eva, 0.1, '언덕 회피 +10%');
  eq(Z.TERRAIN.hill.rangeMul, 1.1, '언덕 사거리 +10%');
  var inf = Z.UNIT_TYPES.infantry;
  eq(inf.hp, 10, '보병 HP 10');
  eq(inf.atk, 1, '보병 공격력 1');
  eq(inf.moveSpeed, 1, '보병 이동속도 1');
  eq(inf.attackSpeed, 1, '보병 공격속도 1');
  eq(inf.range, 1, '보병 사거리 1');
  eq(Z.STAGES.length, 5, '스테이지 5개');
  eq(Z.HOLD_SECONDS, 60, '홀드 최대 60초');
})();

/* ── 2. 점진적 비용 ── */
(function () {
  var s = [Z.soldierCost(0), Z.soldierCost(1), Z.soldierCost(2), Z.soldierCost(3), Z.soldierCost(4), Z.soldierCost(5)];
  ok(JSON.stringify(s) === JSON.stringify([10, 13, 17, 22, 29, 37]), '보병 비용 10→13→17→22→29→37 (' + s.join(',') + ')');
  var c = [Z.capCost(0), Z.capCost(1), Z.capCost(2), Z.capCost(3)];
  ok(JSON.stringify(c) === JSON.stringify([20, 32, 51, 82]), '정원 비용 20→32→51→82 (' + c.join(',') + ')');
  var g = [Z.groupCost(0), Z.groupCost(1), Z.groupCost(2)];
  ok(JSON.stringify(g) === JSON.stringify([50, 80, 128]), '그룹 비용 50→80→128 (' + g.join(',') + ')');
  for (var i = 1; i < 12; i++) {
    ok(Z.soldierCost(i) > Z.soldierCost(i - 1), '보병 비용 단조 증가 #' + i);
    ok(Z.capCost(i) > Z.capCost(i - 1), '정원 비용 단조 증가 #' + i);
  }
  eq(Z.soldierCost(0), Math.round(10 * Math.pow(1.3, 0)), '보병 공식 10×1.3^n');
  eq(Z.capCost(2), Math.round(20 * Math.pow(1.6, 2)), '정원 공식 20×1.6^n');
  eq(Z.groupCost(1), Math.round(50 * Math.pow(1.6, 1)), '그룹 공식 50×1.6^n');
})();

/* ── 3. 세이브·경제 ── */
(function () {
  var save = Z.newSave();
  eq(save.gold, Z.START_GOLD, '시작 자금');
  eq(Z.unitCount(save), 3, '시작 보병 3명');
  eq(Z.groupCount(save), 1, '시작 그룹 1개');
  eq(save.groupCaps[0], 3, '시작 그룹 정원 3');
  eq(Z.groupCounts(save)[0], 3, '처음 3명은 그룹 1에 배치');

  // 정원이 꽉 차서 병사 구매 불가
  eq(Z.buySoldier(save).ok, false, '정원 초과 시 보병 구매 불가');
  // 정원 +1 (20원)
  var r1 = Z.buyCap(save, 0);
  ok(r1.ok && r1.cost === 20, '정원 +1 20원');
  eq(save.gold, Z.START_GOLD - 20, '정원 업그레이드 후 자금');
  save.gold += 10;
  // 보병 구매 10원
  var r2 = Z.buySoldier(save);
  ok(r2.ok && r2.cost === 10, '첫 보병 10원');
  eq(Z.unitCount(save), 4, '보병 4명');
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

  // 그룹 수 +1 (50원)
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
})();

/* ── 4. 지형 판정 ── */
(function () {
  var st = Z.stageById(2);
  eq(Z.terrainAtXY(st.terrain, 7.5, 4.5).id, 'hill', '2스테이지 능선 위 = 언덕');
  eq(Z.terrainAtXY(st.terrain, 7.5, 7.0).id, 'flat', '2스테이지 능선 아래 = 바닥');
  eq(Z.terrainAtXY(st.terrain, -5, 50).id, 'flat', '맵 밖 좌표는 바닥으로 보정');
  // 1스테이지는 전부 바닥
  for (var y = 0; y < 10; y++) for (var x = 0; x < 16; x++) {
    if (Z.terrainAtXY(Z.stageById(1).terrain, x + 0.5, y + 0.5).id !== 'flat') { ok(false, '1스테이지는 전부 바닥'); return; }
  }
  ok(true, '1스테이지는 전부 바닥');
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
  var hillHit = null, flatHit = null;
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

  // 회피 10%: 언덕 위 대상을 4,000번 공격했을 때 빗나감 비율 ≈ 10%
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

/* ── 6. 어택땅 · 무브 · 홀드 → 자유 공격 ── */
(function () {
  function flatStage() {
    return Z.buildStage({
      id: 94, name: 'orders', hills: [],
      playerSpawns: [[1.5, 5.0]],
      enemies: [{ name: 'e', count: 1, spawns: [[13.5, 5.0]], order: 'hold', hold: true, waypoints: [] }]
    });
  }
  // 6-1. 어택땅: 경로 중 적을 만나면 멈춰 싸운다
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

  // 6-2. 무브: 적을 무시하고 목적지까지 지나쳐 간다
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

  // 6-3. 무브 + 홀드: 도착 후 60초 홀드 → 자유 공격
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

  // 6-4. 홀드는 사거리 안의 적만 때린다(추격하지 않는다)
  var st4 = Z.buildStage({
    id: 96, name: 'hold-range', hills: [],
    playerSpawns: [[3.0, 5.0]],
    enemies: [{ name: 'e', count: 1, spawns: [[10.0, 5.0]], order: 'hold', hold: true, waypoints: [] }]
  });
  var b4 = Z.createBattle({ stage: st4, counts: [1], plans: [plan('hold', true, [])], seed: 4 });
  for (var m = 0; m < 60 * 5; m++) Z.stepBattle(b4);
  eq(b4.units[0].x, 3.0, '홀드 중에는 제자리 유지');
  eq(b4.units[1].hp, 10, '홀드 중 사거리 밖 적은 공격하지 않음');
})();

/* ── 7. 교착 방지: 양측 홀드 → 60초 만료 → 반드시 끝난다 ── */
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

/* ── 8. 전투 중 개입 없음 — 같은 시드면 결과가 같다 ── */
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

/* ── 9. 5개 스테이지 클리어 가능(헤드리스 시뮬레이션) ── */
(function () {
  // 자연 진행: 보상으로 병사·정원·그룹을 사면서 5개 스테이지를 순서대로 클리어
  function spendAll(save) {
    var guard = 0;
    while (guard++ < 100) {
      if (Z.canBuySoldier(save)) { Z.buySoldier(save); continue; }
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
  var save = Z.newSave();
  var tactic = {
    1: [plan('attack', false, [[12.6, 5.0]])],
    2: [plan('move', true, [[7.5, 4.5]])],
    3: [plan('move', false, [[4.0, 4.5], [6.5, 4.5]])],
    4: [plan('attack', false, [[9.2, 3.5]]), plan('attack', false, [[9.2, 3.5]])],
    5: [plan('move', true, [[7.0, 4.5]]), plan('move', true, [[7.0, 4.5]])]
  };
  var rates = {};
  for (var sid = 1; sid <= 5; sid++) {
    spendAll(save);
    var counts = Z.groupCounts(save);
    var plans = tactic[sid].slice(0, counts.length);
    if (plans.length < counts.length) {
      while (plans.length < counts.length) plans.push(plans[plans.length - 1]);
    }
    rates[sid] = runStage(sid, counts, plans, 100, 40);
    ok(rates[sid] >= 0.85, '스테이지 ' + sid + ' 자연 진행 승률 ≥ 85% (' + Math.round(rates[sid] * 100) + '%, 병력 ' + Z.unitCount(save) + '명 ' + JSON.stringify(counts) + ')');
    Z.grantReward(save, sid);
  }
  ok(rates[1] >= 0.95, '스테이지 1은 기본 경로로 편안한 승리 (' + Math.round(rates[1] * 100) + '%)');

  // 업그레이드 없이(3명) 2~5 스테이지는 어렵다 — 보상·업그레이드 보상이 의미 있다
  var noUp = runStage(4, [3], [plan('attack', false, [[9.2, 3.5]])], 7, 30);
  ok(noUp <= 0.2, '업그레이드 없이 4스테이지는 어렵다 (' + Math.round(noUp * 100) + '%)');
  var noHold5 = runStage(5, [5, 3], [plan('attack', false, [[13.5, 7.6]]), plan('attack', false, [[13.5, 7.6]])], 7, 30);
  ok(noHold5 <= 0.2, '5스테이지는 무브+홀드 없이 정면 돌파로는 어렵다 (' + Math.round(noHold5 * 100) + '%)');
  var hill5 = runStage(5, [5, 3], [plan('move', true, [[7.0, 4.5]]), plan('move', true, [[7.0, 4.5]])], 7, 30);
  ok(hill5 >= 0.85, '5스테이지는 능선 무브+홀드로 이긴다 (' + Math.round(hill5 * 100) + '%)');
  var hill2 = runStage(2, [4], [plan('move', true, [[7.5, 4.5]])], 11, 30);
  ok(hill2 >= 0.8, '2스테이지는 능선 무브+홀드로 이긴다 (' + Math.round(hill2 * 100) + '%)');

  // 모든 시뮬레이션이 시간 제한 안에 끝난다(무한 루프 없음)
  var worst = 0;
  for (var t = 0; t < 40; t++) {
    var b = Z.createBattle({ stageId: 5, counts: [5, 3], plans: [plan('move', true, [[7.0, 4.5]]), plan('move', true, [[7.0, 4.5]])], seed: 900 + t });
    Z.runBattle(b);
    ok(b.over, '시드 ' + (900 + t) + ' 전투 종료');
    if (b.time > worst) worst = b.time;
  }
  ok(worst < Z.MAX_BATTLE_SECONDS, '모든 전투가 최대 시간(240초) 안에 종료 (최장 ' + worst.toFixed(1) + '초)');
})();

/* ── 결과 출력 ── */
console.log('\n제갈량 엔진 테스트: ' + pass + ' 통과 / ' + fail + ' 실패');
if (fail) {
  failures.slice(0, 40).forEach(function (f) { console.log('  ✗ ' + f); });
  process.exit(1);
}
