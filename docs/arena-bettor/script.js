/* 언더그라운드 투기장 베터 (Underground Arena Bettor) — v2
 * 오프라인 솔로 자산분배 게임.
 * 엔진(순수 로직) + UI. Node에서 require할 수 있도록 DOM 코드는 boot() 뒤에 둔다.
 *
 * v2 변경
 *  - 사채 이자(복리)로 빚이 라운드마다 10~22%씩 불어난다.
 *  - 선수 특징/단서 풀 66종(환경 상성 36 · 컨디션 10 · 장비 8 · 심리 6 · 함정 6)을
 *    라운드마다 겹치지 않게 뽑는다.
 *  - 히든 첩보는 캐릭터마다 다른 종류(반전/시너지/함정/부상/비장의 수/버릇)로 생성되고,
 *    같은 라운드 안에서 종류·문장·대상 환경이 겹치지 않는다.
 *  - 경기장 환경 이미지 9종 + 캐릭터 초상화 10종을 assets/에서 불러온다.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ArenaEngine = api;
  if (typeof document !== 'undefined' && document.getElementById('arena-app')) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { api.boot(); });
    } else {
      api.boot();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var ROUNDS = 10;
  var HOUSE_RETURN = 0.94;   // 배당 총합이 1을 넘도록 두는 하우스 몫
  var TEMP_TRUE = 0.40;      // 실제 승부 확률의 온도
  var TEMP_CROWD = 0.46;     // 대중 추정의 온도
  var MIX = 0.18;            // 균등분포 섞기(업셋 여지)
  var CROWD_ENV = 0.34;      // 대중이 읽어내는 환경 상성의 비율(나머지가 플레이어의 몫)
  var MIN_CLAMP = 1.05;
  var MAX_CLAMP = 14;

  /* ------------------------------------------------------------- 난이도 */

  var DIFFICULTIES = [
    {
      id: 'easy', label: '쉬움', name: '동네 사채',
      chips: 1200, debt: 3300, rate: 0.11, interest: 'compound', intel: 40,
      blurb: '라운드마다 11% 복리. 갚지 않고 버티면 빚이 2.6배로 분다.'
    },
    {
      id: 'normal', label: '보통', name: '일수 사채',
      chips: 1200, debt: 3600, rate: 0.16, interest: 'compound', intel: 50,
      blurb: '라운드마다 16% 복리. 미룬 이자가 다음 빚 위에 또 붙는다.'
    },
    {
      id: 'hell', label: '지옥', name: '청산인의 밤',
      chips: 1100, debt: 3800, rate: 0.23, interest: 'compound', intel: 65,
      blurb: '라운드마다 23% 복리. 두 번만 놓치면 빚이 1.5배. 연체는 곧 끝.'
    }
  ];

  // 이자는 난이도와 무관하게 전부 복리다(사채 일수). 단리 난이도는 없다.

  /* --------------------------------------------------------------- 환경 */

  var ENV_POOL = [
    { id: 'mud', name: '진흙 트랙', img: 'assets/env-mud.webp', badges: ['발목', '중량'],
      desc: '발이 빠진다. 무거운 쪽부터 주저앉는다.' },
    { id: 'rain', name: '폭우', img: 'assets/env-rain.webp', badges: ['누수', '감전'],
      desc: '천장이 새어 판 위로 물이 쏟아진다.' },
    { id: 'blackout', name: '정전', img: 'assets/env-blackout.webp', badges: ['암전', '비상등'],
      desc: '조명이 죽었다. 남은 빛은 라이터뿐.' },
    { id: 'magnet', name: '자기장 폭풍', img: 'assets/env-magnet.webp', badges: ['전자기', '회로'],
      desc: '전자기 폭풍이 회로를 흔든다.' },
    { id: 'noise', name: '광란의 함성', img: 'assets/env-noise.webp', badges: ['소음', '지시불통'],
      desc: '함성이 지시를 삼킨다.' },
    { id: 'heat', name: '지열', img: 'assets/env-heat.webp', badges: ['고온', '증기'],
      desc: '바닥 틈에서 뜨거운 김이 오른다.' },
    { id: 'cage', name: '철창', img: 'assets/env-cage.webp', badges: ['협소', '밀착'],
      desc: '4미터 철창. 도망칠 공간이 없다.' },
    { id: 'fog', name: '독무', img: 'assets/env-fog.webp', badges: ['시야', '독성'],
      desc: '푸른 연무. 보이지 않는 쪽이 먼저 죽는다.' },
    { id: 'sand', name: '모래 폭풍', img: 'assets/env-sand.webp', badges: ['모래', '관절'],
      desc: '모래가 눈과 관절로 파고든다.' }
  ];

  var ENV_BY_ID = {};
  ENV_POOL.forEach(function (e) { ENV_BY_ID[e.id] = e; });

  /* ------------------------------------------------- 선수 특징/단서 풀 66종 */

  function T(id, cat, tags, w, badge, short, claim) {
    return { id: id, cat: cat, tags: tags || [], w: w, badge: badge, short: short, claim: claim || 0 };
  }

  var ENV_TRAITS = [
    // 진흙
    T('mud-up1', 'env', ['mud'], 0.62, '진흙 스파이크', '발바닥 스파이크로 진흙을 딛고 선다.'),
    T('mud-up2', 'env', ['mud'], 0.55, '진흙 3연승', '진흙판 3연승. 이 판을 기다렸다.'),
    T('mud-dn1', 'env', ['mud'], -0.55, '무거운 다리', '무거운 금속 다리. 진흙에 빠지면 못 뺀다.'),
    T('mud-dn2', 'env', ['mud'], -0.48, '관절 마찰', '진흙이 관절에 끼면 속도가 죽는다.'),
    // 폭우
    T('rain-up1', 'env', ['rain'], 0.62, '냉각수 전환', '빗물을 냉각수로 바꾼다. 폭우가 약이다.'),
    T('rain-up2', 'env', ['rain'], 0.52, '방수 외피', '홈 파인 방수 외피. 물 위에서 안 미끄러진다.'),
    T('rain-dn1', 'env', ['rain'], -0.58, '노출 회로', '회로가 노출됐다. 물이 닿으면 출력이 준다.'),
    T('rain-dn2', 'env', ['rain'], -0.50, '습기 약한 발화', '발화 장치가 습기에 약하다.'),
    // 정전
    T('blackout-up1', 'env', ['blackout'], 0.62, '열감지 시야', '열로만 본다. 불이 꺼져도 문제없다.'),
    T('blackout-up2', 'env', ['blackout'], 0.54, '암흑 전문', '암흑 경기 전문. 정전을 반긴다.'),
    T('blackout-dn1', 'env', ['blackout'], -0.55, '조명 의존', '시야 보정이 조명에 묶여 있다.'),
    T('blackout-dn2', 'env', ['blackout'], -0.46, '발광 표식 의존', '표식이 없으면 제 위치를 못 잡는다.'),
    // 자기장
    T('magnet-up1', 'env', ['magnet'], 0.62, '자기장 흡수', '자기장을 동력으로 쓴다. 폭풍이 연료다.'),
    T('magnet-up2', 'env', ['magnet'], 0.52, '차폐 코일', '온몸을 코일이 감싸 간섭을 막는다.'),
    T('magnet-dn1', 'env', ['magnet'], -0.56, '섬세 회로', '회로가 섬세하다. 자기장에 균형을 잃는다.'),
    T('magnet-dn2', 'env', ['magnet'], -0.46, '외부 신호 민감', '제어 장치가 외부 신호에 반응한다.'),
    // 함성
    T('noise-up1', 'env', ['noise'], 0.62, '함성 연료', '관중의 환호를 연료로 쓴다.'),
    T('noise-up2', 'env', ['noise'], 0.52, '소음 수신기', '소음 속 지시를 읽는 수신기를 달았다.'),
    T('noise-dn1', 'env', ['noise'], -0.55, '청각 의존', '청각에 의존한다. 함성에 지시를 놓친다.'),
    T('noise-dn2', 'env', ['noise'], -0.46, '고음 센서', '귀의 센서가 고음에 흔들린다.'),
    // 지열
    T('heat-up1', 'env', ['heat'], 0.62, '세라믹 장갑', '세라믹 장갑. 지열은 문제가 안 된다.'),
    T('heat-up2', 'env', ['heat'], 0.52, '다중 배기구', '열을 빼내는 배기구가 여럿이다.'),
    T('heat-dn1', 'env', ['heat'], -0.58, '약한 냉각', '냉각이 약하다. 열이 오르면 출력이 준다.'),
    T('heat-dn2', 'env', ['heat'], -0.48, '열 민감 연료', '연료가 열에 민감하다.'),
    // 철창
    T('cage-up1', 'env', ['cage'], 0.62, '밀착 특화', '좁은 판에서 몸싸움을 거는 타입.'),
    T('cage-up2', 'env', ['cage'], 0.52, '접이식 몸체', '몸을 접어 들어가는 유연한 구조.'),
    T('cage-dn1', 'env', ['cage'], -0.55, '긴 사거리', '긴 사거리형. 좁히면 힘을 못 쓴다.'),
    T('cage-dn2', 'env', ['cage'], -0.46, '거구', '부피가 커서 좁은 판에 걸린다.'),
    // 독무
    T('fog-up1', 'env', ['fog'], 0.62, '냄새 추적', '냄새로 상대를 찾는다. 안개는 장애물이 아니다.'),
    T('fog-up2', 'env', ['fog'], 0.52, '이중 호흡 필터', '호흡 필터가 이중이다. 독무를 견딘다.'),
    T('fog-dn1', 'env', ['fog'], -0.58, '시야 의존 저격', '시야가 생명인 저격형. 안개에 무력하다.'),
    T('fog-dn2', 'env', ['fog'], -0.50, '폐 보호 없음', '폐 보호 장치가 없다.'),
    // 모래
    T('sand-up1', 'env', ['sand'], 0.62, '모래 여과', '모래를 걸러내는 여과 장치가 있다.'),
    T('sand-up2', 'env', ['sand'], 0.52, '거친 바퀴', '거친 바퀴로 모래 마찰을 이긴다.'),
    T('sand-dn1', 'env', ['sand'], -0.55, '정밀 부품', '정밀 부품이 많다. 모래에 뻑뻑해진다.'),
    T('sand-dn2', 'env', ['sand'], -0.46, '약한 눈', '모래바람에 눈을 못 뜬다.'),
    T('mud-up3', 'env', ['mud'], 0.50, '진흙 보행 훈련', '진흙 보행 훈련을 6개월 했다.'),
    T('mud-dn3', 'env', ['mud'], -0.44, '발목 이력', '발목이 진흙에서 자주 접힌다.'),
    T('rain-up3', 'env', ['rain'], 0.50, '방수 호흡관', '호흡관을 물 밖으로 빼 둔다.'),
    T('rain-dn3', 'env', ['rain'], -0.46, '감전 이력', '젖은 판에서 두 번 감전됐다.'),
    T('blackout-up3', 'env', ['blackout'], 0.50, '적외선 렌즈', '적외선 렌즈가 눈에 박혀 있다.'),
    T('blackout-dn3', 'env', ['blackout'], -0.44, '암전 공포', '어두워지면 손이 떨린다.'),
    T('magnet-up3', 'env', ['magnet'], 0.50, '접지 장갑', '접지 장갑으로 전하를 흘린다.'),
    T('magnet-dn3', 'env', ['magnet'], -0.44, '자기 이식체', '몸에 박은 자석이 폭풍에 끌린다.'),
    T('noise-up3', 'env', ['noise'], 0.50, '귀마개 개조', '귀를 막는 개조. 함성은 안 들린다.'),
    T('noise-dn3', 'env', ['noise'], -0.44, '귀울림', '경기 뒤 귀울림이 남아 있다.'),
    T('heat-up3', 'env', ['heat'], 0.52, '열 차단 슈트', '열 차단 슈트를 입고 나온다.'),
    T('heat-dn3', 'env', ['heat'], -0.44, '탈수 기질', '땀을 흘리면 급격히 약해진다.'),
    T('cage-up3', 'env', ['cage'], 0.52, '바닥 고정구', '바닥을 붙잡는 고정구가 있다.'),
    T('cage-dn3', 'env', ['cage'], -0.46, '폐소 공포', '철창이 닫히면 숨이 가빠진다.'),
    T('fog-up3', 'env', ['fog'], 0.50, '독성 내성', '독성에 내성이 있다.'),
    T('fog-dn3', 'env', ['fog'], -0.44, '시야 의존 추적', '연무가 끼면 추적을 놓친다.'),
    T('sand-up3', 'env', ['sand'], 0.50, '바람막이 마스크', '바람막이 마스크가 얼굴을 덮는다.'),
    T('sand-dn3', 'env', ['sand'], -0.44, '건조한 눈', '안구가 건조해 모래에 약하다.')
  ];

  var COND_TRAITS = [
    T('cond-win', 'cond', [], 0.18, '3연승', '최근 3연승. 손이 뜨겁다.'),
    T('cond-loss', 'cond', [], -0.18, '3연패', '최근 3연패. 손이 식었다.'),
    T('cond-nosleep', 'cond', [], -0.15, '수면 부족', '이틀째 잠을 못 잤다. 반응이 늦다.'),
    T('cond-cut', 'cond', [], -0.16, '감량 직후', '감량 직후. 힘이 빠져 있다.'),
    T('cond-peak', 'cond', [], 0.16, '전성기 체중', '전성기 체중으로 맞췄다.'),
    T('cond-shoulder', 'cond', [], -0.20, '어깨 부상', '어깨가 좋지 않다. 왼팔이 짧다.'),
    T('cond-healed', 'cond', [], 0.14, '회복 완료', '부상에서 완전히 돌아왔다.'),
    T('cond-camp', 'cond', [], 0.12, '합숙 훈련', '한 달 합숙을 마치고 나왔다.'),
    T('cond-layoff', 'cond', [], -0.15, '6개월 공백', '반년 공백. 감각이 죽었다.'),
    T('cond-maintain', 'cond', [], 0.10, '체중 유지', '무리 없이 체중을 유지했다.')
  ];

  var GEAR_TRAITS = [
    T('gear-balance', 'gear', [], 0.12, '무게중심 개조', '무게중심을 배로 옮겼다. 잘 안 넘어진다.'),
    T('gear-spring', 'gear', [], 0.10, '판 스프링', '관절에 판 스프링. 튀는 힘이 좋다.'),
    T('gear-blade', 'gear', [], 0.10, '숨은 칼날', '장갑 안쪽에 숨은 칼날이 있다.'),
    T('gear-knockoff', 'gear', [], -0.12, '짝퉁 장비', '계약 장비가 짝퉁이다. 축이 휜다.'),
    T('gear-seal', 'gear', ['rain'], 0.50, '방수 개조', '회로를 방수로 개조했다.'),
    T('gear-goggle', 'gear', ['sand'], 0.48, '방진 고글', '방진 고글로 모래를 막는다.'),
    T('gear-insulate', 'gear', ['magnet'], 0.48, '절연 테이프', '회로를 절연 테이프로 감았다.'),
    T('gear-stud', 'gear', ['mud'], 0.48, '진흙 스터드', '발에 스터드가 박혀 있다.')
  ];

  var PSY_TRAITS = [
    T('psy-ritual', 'psy', [], 0.06, '루틴', '경기 전 루틴이 흔들리지 않는다.'),
    T('psy-showman', 'psy', [], -0.10, '쇼맨', '관중 앞에서 과시하다 빈틈을 준다.'),
    T('psy-cold', 'psy', [], 0.10, '냉정', '함성에도 표정이 안 바뀐다.'),
    T('psy-rush', 'psy', [], -0.10, '조급증', '초반에 몰아치다 체력이 빈다.'),
    T('psy-coach', 'psy', [], 0.05, '모서리 지시', '모서리에서 지시를 정확히 받는다.'),
    T('psy-loner', 'psy', [], 0.08, '고독한 타입', '혼자 싸우는 데 익숙하다.')
  ];

  // 함정: 소문은 강하다는데 실제 기록은 반대. 히든 첩보에서만 드러난다.
  var TRAP_TRAITS = [
    T('trap-mud', 'trap', ['mud'], -0.45, '진흙 강자설', '정보원은 진흙 강자라지만 원본 기록엔 2패가 찍혀 있다.', 0.45),
    T('trap-rain', 'trap', ['rain'], -0.45, '폭우 강자설', '폭우 강자설의 출처는 도박판 소문뿐이다.', 0.45),
    T('trap-cage', 'trap', ['cage'], -0.45, '철창 강자설', '철창 강자라지만 철창전 3연패 기록이 있다.', 0.45),
    T('trap-heat', 'trap', ['heat'], -0.45, '지열 강자설', '지열에 강하다는 말과 달리 두 번 기권했다.', 0.45),
    T('trap-noise', 'trap', ['noise'], -0.45, '함성 강자설', '함성에 강하다는 소문은 값을 받고 퍼진 말이다.', 0.45),
    T('trap-fog', 'trap', ['fog'], -0.45, '독무 강자설', '독무 강자설과 달리 독무전 기록은 비어 있다.', 0.45)
  ];

  var TRAIT_POOL = ENV_TRAITS.concat(COND_TRAITS, GEAR_TRAITS, PSY_TRAITS, TRAP_TRAITS);
  var TRAIT_BY_ID = {};
  TRAIT_POOL.forEach(function (t) { TRAIT_BY_ID[t.id] = t; });

  var HIDDEN_KINDS = ['ace', 'injury', 'reversal', 'trap', 'synergy', 'tell', 'bribe', 'second'];
  var HIDDEN_LABEL = {
    ace: '비장의 수', injury: '부상', reversal: '반전',
    trap: '함정', synergy: '시너지', tell: '버릇',
    bribe: '승부조작', second: '세컨드'
  };
  var ENV_HIDDEN = { ace: 1, injury: 1, reversal: 1, trap: 1, synergy: 1 };

  /* ------------------------------------------------------------- 캐릭터 */

  var ARCHETYPES = [
    { id: 'mudfighter', role: '진흙 격투가', portrait: 'assets/portrait-mudfighter.webp',
      strong: ['mud', 'cage'], weak: ['magnet', 'noise'] },
    { id: 'juggernaut', role: '중장갑 기체', portrait: 'assets/portrait-juggernaut.webp',
      strong: ['cage', 'heat'], weak: ['mud', 'sand'] },
    { id: 'runner', role: '사이버 러너', portrait: 'assets/portrait-runner.webp',
      strong: ['blackout', 'fog'], weak: ['rain', 'cage'] },
    { id: 'steam', role: '증기 기관', portrait: 'assets/portrait-steam.webp',
      strong: ['rain', 'heat'], weak: ['blackout', 'magnet'] },
    { id: 'drone', role: '드론 조종사', portrait: 'assets/portrait-drone.webp',
      strong: ['blackout', 'sand'], weak: ['noise', 'rain'] },
    { id: 'pyro', role: '화염 술사', portrait: 'assets/portrait-pyro.webp',
      strong: ['heat', 'fog'], weak: ['rain', 'cage'] },
    { id: 'veteran', role: '노장 투사', portrait: 'assets/portrait-veteran.webp',
      strong: ['cage', 'noise'], weak: ['heat', 'fog'] },
    { id: 'hacker', role: '전자 해커', portrait: 'assets/portrait-hacker.webp',
      strong: ['magnet', 'blackout'], weak: ['sand', 'mud'] },
    { id: 'beast', role: '사육된 괴수', portrait: 'assets/portrait-beast.webp',
      strong: ['mud', 'fog'], weak: ['magnet', 'noise'] },
    { id: 'rookie', role: '무명 신인', portrait: 'assets/portrait-rookie.webp',
      strong: ['noise', 'sand'], weak: ['cage', 'magnet'] }
  ];

  var NAMES = [
    '블러드해머', '코크스', '회색 늑대', '제로', '철니', '미스터 8', '붉은 사슬',
    '카르멘', '팬텀', '구더기 왕', '솔트', '무쇠발', '밤까마귀', '쇠파리',
    '백골', '도살자', '깜빡이', '역병', '클링', '사막의 송곳니', '성난 사슬',
    '휴', '레드 제로', '야수', '바늘', '검은 정강이', '톱니',
    '녹슨 이빨', '라스트 콜', '유리 눈', '폐철', '담배불', '수은', '늪지',
    '할리', '곰발', '백색 소음', '진홍', '너클', '저울'
  ];

  var RECORDS = [
    { min: 0.30, badge: '전적 14승 2패', lines: ['기본기만으로 상위권이다.', '이번 시즌 최고의 폼.'] },
    { min: 0.12, badge: '전적 9승 5패', lines: ['무난한 실력자다.', '크게 흔들리지 않는다.'] },
    { min: -0.12, badge: '전적 6승 6패', lines: ['물음표가 붙은 선수다.', '무엇이 나올지 모른다.'] },
    { min: -0.30, badge: '전적 4승 8패', lines: ['최근 흐름이 나쁘다.', '기복이 크다.'] },
    { min: -Infinity, badge: '전적 1승 11패', lines: ['이 자리에 어울리지 않는다는 말이 돈다.', '대체 선수로 올라왔다.'] }
  ];

  /* ------------------------------------------------------------------ RNG */

  function hashSeed(str) {
    var h = 1779033703 ^ String(str).length;
    for (var i = 0; i < String(str).length; i++) {
      h = Math.imul(h ^ String(str).charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }

  function makeRng(seedStr) {
    var a = hashSeed(seedStr);
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rand(rng, lo, hi) { return lo + (hi - lo) * rng(); }
  function pick(rng, arr) { return arr[Math.floor(rng() * arr.length) % arr.length]; }
  function round3(n) { return Math.round(n * 1000) / 1000; }

  function pickMany(rng, arr, n) {
    var copy = arr.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = copy[i]; copy[i] = copy[j]; copy[j] = tmp;
    }
    return copy.slice(0, n);
  }

  function shuffle(rng, arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  /* ------------------------------------------------------------ 확률/배당 */

  function softMix(scores, temp, mix) {
    var mx = -Infinity, i;
    for (i = 0; i < scores.length; i++) if (scores[i] > mx) mx = scores[i];
    var ex = [], sum = 0;
    for (i = 0; i < scores.length; i++) {
      var v = Math.exp((scores[i] - mx) / temp);
      ex.push(v); sum += v;
    }
    var n = scores.length, out = [];
    for (i = 0; i < n; i++) out.push((1 - mix) * (ex[i] / sum) + mix / n);
    return out;
  }

  function oddsFromCrowd(q) {
    var raw = HOUSE_RETURN / q;
    if (raw < MIN_CLAMP) raw = MIN_CLAMP;
    if (raw > MAX_CLAMP) raw = MAX_CLAMP;
    return Math.round(raw * 100) / 100;
  }

  /* -------------------------------------------------------------- 특징 선택 */

  function cloneTrait(t, w) {
    return { id: t.id, cat: t.cat, tags: t.tags.slice(), w: round3(w), badge: t.badge, short: t.short, claim: t.claim || 0 };
  }

  function allTagsIn(tags, envIds) {
    for (var i = 0; i < tags.length; i++) if (envIds.indexOf(tags[i]) < 0) return false;
    return true;
  }

  function takeEnvTrait(rng, tag, dir, used) {
    var cands = TRAIT_POOL.filter(function (t) {
      return t.cat === 'env' && t.tags.length === 1 && t.tags[0] === tag &&
        (dir > 0 ? t.w > 0 : t.w < 0) && !used[t.id];
    });
    var scale = 1;
    if (!cands.length) {
      // 같은 방향 특징이 동났으면 반대 방향이라도 이 환경의 특징을 붙여 준다(약하게).
      cands = TRAIT_POOL.filter(function (t) {
        return t.cat === 'env' && t.tags.length === 1 && t.tags[0] === tag && !used[t.id];
      });
      scale = 0.45;
    }
    if (!cands.length) return null;
    var t = pick(rng, cands);
    used[t.id] = 1;
    return cloneTrait(t, t.w * scale);
  }

  // 컨디션·장비·심리 (공개 정보). 장비는 이번 환경에 맞는 것만.
  function takeSideTrait(rng, envIds, used) {
    var cands = TRAIT_POOL.filter(function (t) {
      if (t.cat !== 'cond' && t.cat !== 'gear' && t.cat !== 'psy') return false;
      if (used[t.id]) return false;
      return allTagsIn(t.tags, envIds);
    });
    if (!cands.length) return null;
    var gearFirst = cands.filter(function (t) { return t.cat === 'gear' && t.tags.length; });
    var t = (gearFirst.length && rng() < 0.45) ? pick(rng, gearFirst) : pick(rng, cands);
    used[t.id] = 1;
    return cloneTrait(t, t.w);
  }

  function traitPoints(traits, envIds) {
    var s = 0;
    for (var i = 0; i < traits.length; i++) {
      if (allTagsIn(traits[i].tags, envIds)) s += traits[i].w;
    }
    return s;
  }

  /* -------------------------------------------------------- 히든 첩보 생성 */

  function hiddenTagPool(c, envIds, dir) {
    var list = [];
    c.clues.forEach(function (t) {
      if (t.tags.length === 1 && envIds.indexOf(t.tags[0]) >= 0) {
        if (dir > 0 && t.w > 0) list.push(t.tags[0]);
        if (dir < 0 && t.w < 0) list.push(t.tags[0]);
      }
    });
    return list;
  }

  function chooseTag(cands, envIds, rng, usedTags) {
    var free = cands.filter(function (t) { return usedTags.indexOf(t) < 0; });
    if (free.length) return pick(rng, free);
    if (cands.length) return pick(rng, cands);
    var envFree = envIds.filter(function (t) { return usedTags.indexOf(t) < 0; });
    return envFree.length ? pick(rng, envFree) : pick(rng, envIds);
  }

  function uniq(list) {
    var out = [];
    list.forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
    return out;
  }

  // 이름 뒤 조사: '역병은' / '톱니는'
  function josa(word, pair) {
    var parts = pair.split('/');
    var w = String(word);
    var ch = w.charCodeAt(w.length - 1);
    if (ch < 0xAC00 || ch > 0xD7A3) return parts[1];
    return (ch - 0xAC00) % 28 ? parts[0] : parts[1];
  }

  // 이 캐릭터가 눈에 띄게 강한 환경 / 약한 환경
  function visibleTagPool(c, envIds, dir) {
    var list = [];
    c.clues.forEach(function (t) {
      if (t.tags.length === 1 && envIds.indexOf(t.tags[0]) >= 0) {
        if (dir > 0 && t.w > 0) list.push(t.tags[0]);
        if (dir < 0 && t.w < 0) list.push(t.tags[0]);
      }
    });
    return list;
  }

  function buildHidden(kind, c, envIds, rng, used) {
    var usedPos = (used && used.pos) || [];
    var usedNeg = (used && used.neg) || [];
    var n = c.name;
    var jn = n + josa(n, '은/는');
    var ups = visibleTagPool(c, envIds, 1);
    var downs = visibleTagPool(c, envIds, -1);
    var hiddenTalent = envIds.filter(function (tg) { return ups.indexOf(tg) < 0; });

    if (kind === 'ace') {
      // 겉으로 드러나지 않은 환경에서 꺼내는 비장의 수
      var upCands = uniq(hiddenTalent.concat(ups).concat(envIds));
      var upTag = chooseTag(upCands, envIds, rng, usedPos);
      var upName = ENV_BY_ID[upTag].name;
      return {
        kind: 'ace', tags: [upTag], w: 0.6, claimed: 0,
        text: pick(rng, [
          jn + ' ' + upName + '에서만 꺼내는 비장의 수가 있다. 그 판에선 한 급 위로 뛴다.',
          n + '의 진짜 카드는 ' + upName + '용이다. 관중은 아직 못 봤다.',
          jn + ' ' + upName + ' 전용 숨은 기술을 하나 감추고 있다. 오늘 꺼낸다.'
        ])
      };
    }

    if (kind === 'injury') {
      // 눈에 띄게 강한 환경에서 통증이 오른다 = 인기마의 숨은 구멍
      var dnTag = chooseTag(uniq(ups.concat(envIds)), envIds, rng, usedNeg);
      var dnName = ENV_BY_ID[dnTag].name;
      return {
        kind: 'injury', tags: [dnTag], w: -0.6, claimed: 0,
        text: pick(rng, [
          jn + ' ' + dnName + '에서 통증이 올라온다. 기록보다 한 급 아래로 봐야 한다.',
          jn + ' ' + dnName + '에서 오래 버티지 못한다. 의료 기록에 그렇게 남아 있다.',
          n + '의 ' + dnName + ' 성적은 통증 억제제 위에서 나온 것이다. 오늘은 금지됐다.'
        ])
      };
    }

    if (kind === 'reversal') {
      // 공개된 약점이 사실은 연출: 실제 점수는 약점 + 1.05
      if (!downs.length) return null;
      var revTag = chooseTag(downs, envIds, rng, usedPos);
      var revName = ENV_BY_ID[revTag].name;
      return {
        kind: 'reversal', tags: [revTag], w: 1.05, claimed: 0,
        text: pick(rng, [
          n + '의 ' + revName + ' 약점은 연출이다. 실제로는 ' + revName + '에서 강하다.',
          jn + ' ' + revName + '에서 일부러 진 적이 있다. 판을 키우려고 짠 것이다.',
          n + '의 ' + revName + ' 기록은 사기다. 진짜 상성은 반대다.'
        ])
      };
    }

    if (kind === 'trap') {
      // 소문은 강하다는데 실제로는 약하다: 대중만 속는다
      var trTag = chooseTag(uniq(ups.concat(envIds)), envIds, rng, usedNeg);
      var trName = ENV_BY_ID[trTag].name;
      return {
        kind: 'trap', tags: [trTag], w: -0.52, claimed: 0.5,
        text: pick(rng, [
          trName + ' 강자설은 소문이다. ' + n + '의 원본 기록엔 ' + trName + ' 2패가 찍혀 있다. 대중은 소문을 믿는다.',
          jn + ' ' + trName + ' 강자가 아니다. 정보원이 값을 받고 퍼뜨린 말이다.',
          n + '의 ' + trName + ' 강점은 지어낸 것이다. 배당은 그 소문에 맞춰 짜여 있다.'
        ])
      };
    }

    if (kind === 'synergy') {
      if (envIds.length < 2) return null;
      var a = envIds[0], b = envIds[1];
      var an = ENV_BY_ID[a].name, bn = ENV_BY_ID[b].name;
      return {
        kind: 'synergy', tags: [a, b], w: 0.85, claimed: 0,
        text: pick(rng, [
          an + '과 ' + bn + '가 겹치면 ' + n + '의 몸이 뜬다. 이 조합은 아무도 본 적 없다.',
          jn + ' ' + an + ' 위에 ' + bn + '까지 깔릴 때만 나오는 수를 갖고 있다.',
          an + ' 속에 ' + bn + '가 겹치면 ' + n + '의 진짜 실력이 나온다.'
        ])
      };
    }

    // tell: 심리·버릇. 환경과 무관하게 실제 점수를 깎는다.
    if (kind === 'bribe') {
      return {
        kind: 'bribe', tags: [], w: -0.45, claimed: 0,
        text: pick(rng, [
          n + '의 코너에 어젯밤 낯선 남자가 다녀갔다. 오늘은 이기지 않는다는 말이 돈다.',
          n + '의 이름이 승부조작 명단에 올라 있다. 대중은 아직 모른다.',
          n + '의 스폰서가 상대편과 같은 사람이다. 이 판엔 각본이 있다는 소문이 있다.'
        ])
      };
    }

    if (kind === 'second') {
      return {
        kind: 'second', tags: [], w: 0.4, claimed: 0,
        text: pick(rng, [
          n + '의 코너에 20년 경력 세컨드가 새로 붙었다. 지시가 정확해진다.',
          n + '의 옛 코치가 돌아왔다. 드러난 약점을 메웠다는 말이 있다.',
          jn + ' 이 판을 위해 3주째 상대 영상만 봤다. 준비가 다르다.'
        ])
      };
    }

    return {
      kind: 'tell', tags: [], w: -0.34, claimed: 0,
      text: pick(rng, [
        jn + ' 3라운드마다 오른쪽으로만 피한다. 상대 진영이 그 버릇을 안다.',
        jn + ' 큰 소리가 나면 0.5초 굳는다. 관중석에서 그걸 노린다.',
        jn + ' 상대가 물러서면 반드시 따라 들어간다. 카운터가 준비돼 있다.',
        jn + ' 첫 교전에서 손을 먼저 내민다. 그 틈을 안다.'
      ])
    };
  }

  function canBuildHidden(kind, c, envIds) {
    if (kind === 'reversal') return visibleTagPool(c, envIds, -1).length > 0;
    if (kind === 'synergy') return envIds.length >= 2;
    return true;
  }
  function buildableCount(c, envIds) {
    var n = 0;
    for (var i = 0; i < HIDDEN_KINDS.length; i++) if (canBuildHidden(HIDDEN_KINDS[i], c, envIds)) n++;
    return n;
  }

  function recordFor(base, rng) {
    for (var i = 0; i < RECORDS.length; i++) {
      if (base >= RECORDS[i].min) {
        return { badge: RECORDS[i].badge, line: pick(rng, RECORDS[i].lines) };
      }
    }
    var last = RECORDS[RECORDS.length - 1];
    return { badge: last.badge, line: last.lines[0] };
  }

  function fameLabel(fame) {
    if (fame >= 0.24) return '명성: 전설';
    if (fame >= 0.08) return '명성: 인기';
    if (fame > -0.12) return '명성: 무명';
    return '명성: 잊힌 자';
  }

  /* ---------------------------------------------------------- 라운드 생성 */

  function scoreOf(c, envIds) {
    return c.base + traitPoints(c.traits || [], envIds);
  }

  function envScoreOf(c, envIds) {
    return traitPoints(c.traits || [], envIds);
  }

  // 대중은 공개된 기본기·명성·컨디션은 다 읽지만, 환경 상성은 일부만 읽는다.
  function crowdScoreOf(c, envIds) {
    var s = c.base * 0.9 + c.fame * 0.7;
    var clues = c.clues || [];
    for (var i = 0; i < clues.length; i++) {
      var t = clues[i];
      if (!allTagsIn(t.tags, envIds || [])) continue;
      s += t.tags.length ? t.w * CROWD_ENV : t.w;
    }
    if (c.hidden && c.hidden.kind === 'trap' && c.hidden.claimed) s += 0.35;
    return s;
  }

  function generateRound(seed, index) {
    var rng = makeRng(seed + '|round|' + index);
    var envCount = rng() < 0.38 ? 2 : 1;
    var env = pickMany(rng, ENV_POOL, envCount);
    var envIds = env.map(function (e) { return e.id; });
    var count = rng() < 0.45 ? 4 : 3;
    var archetypes = pickMany(rng, ARCHETYPES, count);
    var names = pickMany(rng, NAMES, count);

    var usedTrait = {};        // 이번 라운드에서 이미 쓴 특징 id
    var kindOrder = shuffle(rng, HIDDEN_KINDS.slice());   // 라운드마다 첩보 종류 순서를 섞는다
    var contenders = [];

    for (var i = 0; i < count; i++) {
      var a = archetypes[i];
      var base = round3(rand(rng, -0.45, 0.45));
      var fame = round3(rand(rng, -0.4, 0.4));
      var clues = [];

      for (var k = 0; k < envIds.length; k++) {
        var tag = envIds[k];
        var dir = a.strong.indexOf(tag) >= 0 ? 1 : (a.weak.indexOf(tag) >= 0 ? -1 : 0);
        var t = null;
        if (dir === 1) t = takeEnvTrait(rng, tag, 1, usedTrait);
        else if (dir === -1) t = takeEnvTrait(rng, tag, -1, usedTrait);
        else if (rng() < 0.45) {
          t = takeEnvTrait(rng, tag, rng() < 0.5 ? 1 : -1, usedTrait);
          if (t) t.w = round3(t.w * 0.42);   // 상성 밖 환경은 약하게
        }
        if (t) clues.push(t);
      }
      if (!clues.length) {
        var t0 = takeEnvTrait(rng, pick(rng, envIds), rng() < 0.55 ? 1 : -1, usedTrait);
        if (t0) clues.push(t0);
      }
      var side = takeSideTrait(rng, envIds, usedTrait);
      if (side && clues.length < 3) clues.push(side);
      // 공개 특징은 최소 2개: 모자라면 컨디션·심리로 채운다
      while (clues.length < 2) {
        var fill = takeSideTrait(rng, envIds, usedTrait);
        if (!fill) break;
        clues.push(fill);
      }
      if (clues.length < 2) {
        var spare = pick(rng, COND_TRAITS);
        clues.push(cloneTrait(spare, spare.w));
      }
      shuffle(rng, clues);

      var rec = recordFor(base, rng);

      var c = {
        id: 'c' + (i + 1),
        name: names[i],
        role: a.role,
        portrait: a.portrait,
        base: base,
        fame: fame,
        fameLabel: fameLabel(fame),
        record: rec.badge,
        recordLine: rec.line,
        clues: clues,
        hidden: null,
        traits: null,
        odds: 1,
        crowdQ: 0,
        p: 0
      };

      contenders.push(c);
    }

    /* 히든 첩보: 같은 라운드 안에서 종류가 절대 겹치지 않게 배정한다.
       선택지가 적은 캐릭터부터, 자기 스탯으로 만들 수 있는 종류 중 아직 안 쓴 것을 받는다. */
    var kindTaken = {};
    var hiddenUsed = { pos: [], neg: [] };
    var hiddenEnvCount = 0;
    var order = contenders.map(function (_, idx) { return idx; }).sort(function (x, y) {
      return buildableCount(contenders[x], envIds) - buildableCount(contenders[y], envIds) || x - y;
    });

    order.forEach(function (idx) {
      var c = contenders[idx];
      var hidden = null;
      var envSlots = envIds.length + 1;   // 환경에 걸린 첩보는 이만큼만
      for (var s = 0; s < HIDDEN_KINDS.length; s++) {
        var kind = kindOrder[(idx + s) % kindOrder.length];
        if (kindTaken[kind] || !canBuildHidden(kind, c, envIds)) continue;
        if (ENV_HIDDEN[kind] && hiddenEnvCount >= envSlots) continue;
        var cand = buildHidden(kind, c, envIds, rng, hiddenUsed);
        if (!cand) continue;
        // 같은 라운드에서 같은 환경·같은 방향의 첩보는 쓰지 않는다
        var same = cand.w > 0 ? hiddenUsed.pos : hiddenUsed.neg;
        var clash = cand.tags.some(function (tg) { return same.indexOf(tg) >= 0; });
        if (clash) continue;
        hidden = cand;
        kindTaken[kind] = 1;
        break;
      }
      if (!hidden) {
        // 안전망: 아직 안 쓴 환경 무관 종류로 이 캐릭터만의 문장
        var spareKind = ['tell', 'bribe', 'second'].filter(function (k) { return !kindTaken[k]; })[0] || 'tell';
        hidden = buildHidden(spareKind, c, envIds, rng, hiddenUsed);
        if (!hidden || hidden.tags.length) {
          hidden = {
            kind: 'tell', tags: [], w: -0.3, claimed: 0,
            text: c.name + josa(c.name, '은/는') + ' ' + c.role + ' 출신답게 코너에서만 손을 푼다. 그 밖에선 힘을 아낀다.'
          };
        }
        kindTaken[hidden.kind] = 1;
      }
      if (hidden.tags.length) {
        if (hidden.w > 0) hiddenUsed.pos = hiddenUsed.pos.concat(hidden.tags);
        else hiddenUsed.neg = hiddenUsed.neg.concat(hidden.tags);
        hiddenEnvCount++;
      }
      c.hidden = {
        text: hidden.text, kind: hidden.kind, tags: hidden.tags,
        w: hidden.w, claimed: hidden.claimed || 0, revealed: false
      };
      c.traits = c.clues.concat([{
        id: 'hidden:' + hidden.kind, cat: hidden.kind, tags: hidden.tags,
        w: hidden.w, badge: HIDDEN_LABEL[hidden.kind], short: hidden.text
      }]);
    });

    var trueScores = contenders.map(function (c) { return scoreOf(c, envIds); });
    var crowdScores = contenders.map(function (c) { return crowdScoreOf(c, envIds); });
    var p = softMix(trueScores, TEMP_TRUE, MIX);
    var q = softMix(crowdScores, TEMP_CROWD, MIX);

    for (var j = 0; j < contenders.length; j++) {
      contenders[j].p = p[j];
      contenders[j].crowdQ = q[j];
      contenders[j].odds = oddsFromCrowd(q[j]);
    }

    // 승자는 베팅과 무관하게 라운드 생성 시점에 시드로 고정된다.
    var rng2 = makeRng(seed + '|result|' + index);
    var u = rng2(), acc = 0, winner = contenders[0].id;
    for (var m = 0; m < contenders.length; m++) {
      acc += p[m];
      if (u <= acc) { winner = contenders[m].id; break; }
    }

    return {
      index: index,
      env: env.map(function (e) {
        return { id: e.id, name: e.name, img: e.img, badges: e.badges.slice(), desc: e.desc };
      }),
      contenders: contenders,
      totalStake: 0,
      payout: 0,
      interest: 0,
      resolved: false,
      results: null,
      winnerId: winner
    };
  }

  /* ------------------------------------------------------------- 게임 상태 */

  function getDifficulty(id) {
    for (var i = 0; i < DIFFICULTIES.length; i++) {
      if (DIFFICULTIES[i].id === id) return DIFFICULTIES[i];
    }
    return DIFFICULTIES[1];
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function todayKey(date) {
    var d = date || new Date();
    var kst = new Date(d.getTime() + 9 * 3600 * 1000);
    return kst.getUTCFullYear() + '-' + pad2(kst.getUTCMonth() + 1) + '-' + pad2(kst.getUTCDate());
  }

  function createGame(opts) {
    opts = opts || {};
    var mode = opts.mode === 'daily' ? 'daily' : 'free';
    var diff = getDifficulty(opts.difficulty);
    var dateKey = opts.dateKey || todayKey();
    var seed = mode === 'daily'
      ? 'daily:' + dateKey
      : 'free:' + (opts.seed != null ? String(opts.seed) : String(Math.floor(Math.random() * 1e12)));

    var game = {
      mode: mode,
      difficulty: diff,
      seed: seed,
      dateKey: mode === 'daily' ? dateKey : null,
      round: 1,
      chips: diff.chips,
      debt: diff.debt,
      startDebt: diff.debt,
      startChips: diff.chips,
      totalInterest: 0,
      totalStaked: 0,
      totalPayout: 0,
      history: [],
      status: 'playing',
      endReason: null,
      profit: null,
      roundState: null
    };
    game.roundState = generateRound(seed, 1);
    return game;
  }

  function buyIntel(game, contenderId) {
    var r = game.roundState;
    if (!r || r.resolved) return { ok: false, reason: '라운드가 진행 중이 아닙니다.' };
    var c = findContender(r, contenderId);
    if (!c) return { ok: false, reason: '선수를 찾을 수 없습니다.' };
    if (c.hidden.revealed) return { ok: false, reason: '이미 해금한 첩보입니다.' };
    var cost = game.difficulty.intel;
    if (game.chips < cost) return { ok: false, reason: '칩이 부족합니다.' };
    game.chips -= cost;
    c.hidden.revealed = true;
    return { ok: true, cost: cost, clue: c.hidden.text, kind: c.hidden.kind };
  }

  function findContender(round, id) {
    for (var i = 0; i < round.contenders.length; i++) {
      if (round.contenders[i].id === id) return round.contenders[i];
    }
    return null;
  }

  function totalBets(bets) {
    var t = 0;
    for (var k in bets) if (Object.prototype.hasOwnProperty.call(bets, k)) t += (+bets[k] || 0);
    return t;
  }

  function accrueInterest(game) {
    var rate = game.difficulty.rate;
    var base = game.difficulty.interest === 'compound' ? game.debt : game.startDebt;
    var add = Math.round(base * rate);
    game.debt += add;
    game.totalInterest += add;
    return add;
  }

  function resolveRound(game, bets) {
    var r = game.roundState;
    if (!r) throw new Error('라운드가 없습니다.');
    if (r.resolved) throw new Error('이미 끝난 라운드입니다.');
    bets = bets || {};
    var stake = totalBets(bets);
    if (stake < 0) throw new Error('베팅 금액이 음수입니다.');
    if (stake > game.chips) throw new Error('배분한 칩이 보유 칩을 넘습니다.');

    var results = r.contenders.map(function (c) {
      var s = Math.max(0, Math.round(+bets[c.id] || 0));
      var won = c.id === r.winnerId;
      var payout = won ? Math.round(s * c.odds) : 0;
      return {
        id: c.id, name: c.name, role: c.role, portrait: c.portrait, odds: c.odds,
        stake: s, won: won, payout: payout, delta: payout - s
      };
    });
    var payoutSum = results.reduce(function (a, x) { return a + x.payout; }, 0);

    game.chips += payoutSum - stake;
    game.totalStaked += stake;
    game.totalPayout += payoutSum;

    var interest = 0;
    if (game.round < ROUNDS) interest = accrueInterest(game);

    r.resolved = true;
    r.results = results;
    r.totalStake = stake;
    r.payout = payoutSum;
    r.interest = interest;

    game.history.push({
      round: game.round,
      winnerId: r.winnerId,
      winnerName: (findContender(r, r.winnerId) || {}).name || '',
      stake: stake,
      payout: payoutSum,
      interest: interest,
      chips: game.chips,
      debt: game.debt
    });

    if (game.chips <= 0) {
      endGame(game, 'bankrupt');
      return { results: results, interest: interest, bankrupt: true };
    }
    return { results: results, interest: interest, bankrupt: false };
  }

  function repayDebt(game, amount) {
    var amt = Math.floor(+amount || 0);
    if (amt <= 0) return 0;
    if (amt > game.chips) amt = Math.floor(game.chips);
    if (amt > game.debt) amt = Math.floor(game.debt);
    if (amt <= 0) return 0;
    game.chips -= amt;
    game.debt -= amt;
    return amt;
  }

  function nextRound(game) {
    if (game.status !== 'playing') return null;
    if (game.round >= ROUNDS) { endGame(game, 'cleared-rounds'); return null; }
    game.round += 1;
    game.roundState = generateRound(game.seed, game.round);
    return game.roundState;
  }

  function endGame(game, reason) {
    if (game.status === 'settled') return game;
    game.status = 'settled';
    game.endReason = reason || 'rounds';
    game.profit = game.chips - game.debt;
    game.cleared = game.profit >= 0;
    return game;
  }

  function settle(game) {
    if (game.status !== 'settled') endGame(game, 'rounds');
    return {
      cleared: game.cleared,
      profit: game.profit,
      chips: game.chips,
      debt: game.debt,
      interest: game.totalInterest,
      staked: game.totalStaked,
      payout: game.totalPayout,
      reason: game.endReason,
      rounds: game.history.length
    };
  }

  /* -------------------------------------------------------------- 리더보드 */

  var LB_KEY = 'arena-bettor:leaderboard:v1';
  var memoryStore = null;

  function defaultStorage() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        var probe = '__arena_probe__';
        localStorage.setItem(probe, '1');
        localStorage.removeItem(probe);
        return localStorage;
      }
    } catch (e) { /* iframe/사생활 보호 모드 */ }
    if (!memoryStore) {
      memoryStore = {
        _d: {},
        getItem: function (k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
        setItem: function (k, v) { this._d[k] = String(v); },
        removeItem: function (k) { delete this._d[k]; }
      };
    }
    return memoryStore;
  }

  function loadScores(storage) {
    var st = storage || defaultStorage();
    try {
      var raw = st.getItem(LB_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (e) { return e && typeof e.profit === 'number'; });
    } catch (e) { return []; }
  }

  function saveScore(game, storage) {
    var st = storage || defaultStorage();
    var entry = {
      id: 'e' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36),
      profit: game.profit,
      chips: game.chips,
      debt: game.debt,
      cleared: !!game.cleared,
      difficulty: game.difficulty.id,
      mode: game.mode,
      dateKey: game.dateKey,
      at: new Date().toISOString()
    };
    var list = loadScores(st);
    list.push(entry);
    list.sort(function (a, b) { return b.profit - a.profit; });
    list = list.slice(0, 20);
    try { st.setItem(LB_KEY, JSON.stringify(list)); } catch (e) { /* 무시 */ }
    var rank = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === entry.id) { rank = i + 1; break; }
    }
    return { entry: entry, rank: rank, list: list };
  }

  function clearScores(storage) {
    var st = storage || defaultStorage();
    try { st.removeItem(LB_KEY); } catch (e) { /* 무시 */ }
  }

  /* ------------------------------------------------------ 공개용 라운드 뷰 */

  // 실제 승률(p), 대중 추정(q), 승자, 히든 단서의 정체는 절대 내보내지 않는다.
  function publicRound(round) {
    if (!round) return null;
    return {
      index: round.index,
      env: round.env.map(function (e) {
        return { id: e.id, name: e.name, img: e.img, badges: e.badges.slice(), desc: e.desc };
      }),
      contenders: round.contenders.map(function (c) {
        var badges = c.clues.map(function (t) {
          return { label: t.badge, dir: t.w > 0 ? 1 : (t.w < 0 ? -1 : 0) };
        });
        badges.push({ label: c.record, dir: 0 });
        badges.push({ label: c.fameLabel, dir: 0 });
        var top = c.clues.slice().sort(function (a, b) { return Math.abs(b.w) - Math.abs(a.w); })[0];
        return {
          id: c.id,
          name: c.name,
          role: c.role,
          portrait: c.portrait,
          odds: c.odds,
          record: c.record,
          recordLine: c.recordLine,
          fameLabel: c.fameLabel,
          badges: badges,
          summary: top ? top.short : c.recordLine,
          clues: c.clues.map(function (t) { return t.short; }),
          hidden: {
            revealed: c.hidden.revealed,
            text: c.hidden.revealed ? c.hidden.text : null,
            kind: c.hidden.revealed ? c.hidden.kind : null,
            kindLabel: c.hidden.revealed ? HIDDEN_LABEL[c.hidden.kind] : null
          }
        };
      })
    };
  }

  var Engine = {
    ROUNDS: ROUNDS,
    DIFFICULTIES: DIFFICULTIES,
    ENV_POOL: ENV_POOL,
    ENV_BY_ID: ENV_BY_ID,
    TRAIT_POOL: TRAIT_POOL,
    TRAIT_BY_ID: TRAIT_BY_ID,
    ARCHETYPES: ARCHETYPES,
    HIDDEN_KINDS: HIDDEN_KINDS,
    HIDDEN_LABEL: HIDDEN_LABEL,
    getDifficulty: getDifficulty,
    todayKey: todayKey,
    createGame: createGame,
    generateRound: generateRound,
    publicRound: publicRound,
    buyIntel: buyIntel,
    resolveRound: resolveRound,
    repayDebt: repayDebt,
    nextRound: nextRound,
    settle: settle,
    endGame: endGame,
    accrueInterest: accrueInterest,
    totalBets: totalBets,
    findContender: findContender,
    loadScores: loadScores,
    saveScore: saveScore,
    clearScores: clearScores,
    makeRng: makeRng,
    softMix: softMix,
    oddsFromCrowd: oddsFromCrowd,
    scoreOf: scoreOf,
    envScoreOf: envScoreOf,
    crowdScoreOf: crowdScoreOf
  };

  /* UI는 boot()에서 정의한다(아래). Node에서는 실행되지 않는다. */
  Engine.boot = boot;

  return Engine;

  /* ================================================================ UI === */

  function boot() {
    var app = {
      screen: 'start',
      mode: 'daily',
      difficulty: 'normal',
      game: null,
      bets: {},
      savedRank: 0
    };

    var viewEl = document.getElementById('view');
    var modalEl = document.getElementById('modal');
    var flashEl = document.getElementById('flash');
    var quitBtn = document.getElementById('btn-quit');
    var flashTimer = null;

    /* ------------------------------------------------------- 작은 도구들 */

    function esc(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
      });
    }
    function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
    function sign(n) {
      var v = Math.round(n);
      if (v > 0) return '+' + v.toLocaleString('en-US');
      if (v < 0) return '-' + Math.abs(v).toLocaleString('en-US');
      return '0';
    }
    function cls(n) { return n > 0 ? 'pos' : (n < 0 ? 'neg' : 'zero'); }
    function rateText(d) { return Math.round(d.rate * 100) + '% 복리'; }
    function projectedDebt(d) {
      var debt = d.debt;
      for (var i = 0; i < ROUNDS - 1; i++) debt += Math.round(debt * d.rate);
      return debt;
    }
    function closestIn(root, e, sel) {
      var el = e.target;
      while (el && el !== root && el.nodeType === 1) {
        if (el.matches && el.matches(sel)) return el;
        el = el.parentElement;
      }
      return null;
    }
    function flash(msg) {
      flashEl.textContent = msg;
      flashEl.hidden = false;
      clearTimeout(flashTimer);
      flashTimer = setTimeout(function () { flashEl.hidden = true; }, 2400);
    }
    function scrollTop() {
      try { window.scrollTo(0, 0); } catch (e) { /* 무시 */ }
    }
    function face(src, sz) {
      return '<img class="face' + (sz ? ' ' + sz : '') + '" src="' + esc(src) + '" alt="" ' +
        'width="56" height="56" loading="lazy" decoding="async">';
    }
    function tagHtml(label, dir) {
      var c = dir > 0 ? 'up' : (dir < 0 ? 'down' : 'flat');
      var mark = dir > 0 ? '▲' : (dir < 0 ? '▼' : '');
      return '<i class="tag ' + c + '">' + esc(label) + (mark ? '<u>' + mark + '</u>' : '') + '</i>';
    }

    /* ------------------------------------------------------------ 시작 화면 */

    function lbRows(scores, limit, highlightAt) {
      if (!scores.length) {
        return '<li class="lb-empty">아직 기록이 없다. 한 판을 끝내면 여기에 남는다.</li>';
      }
      return scores.slice(0, limit).map(function (s, i) {
        var d = getDifficulty(s.difficulty);
        var mode = s.mode === 'daily' ? '데일리' : '자유';
        var when = s.dateKey ? s.dateKey : '';
        var mine = highlightAt && s.at === highlightAt ? ' style="background:rgba(240,192,74,.06)"' : '';
        return '<li' + mine + '>' +
          '<span class="lb-rank">' + pad2(i + 1) + '</span>' +
          '<span class="lb-who">' + esc(d.label) + ' · ' + mode +
            (when ? '<small>' + esc(when) + '</small>' : '') + '</span>' +
          '<span class="lb-profit ' + cls(s.profit) + '">' + sign(s.profit) + '</span>' +
          '</li>';
      }).join('');
    }
    function pad2(n) { return (n < 10 ? '0' : '') + n; }

    function renderStart() {
      var dateKey = Engine.todayKey();
      var scores = Engine.loadScores();
      var diffs = DIFFICULTIES.map(function (d) {
        var on = app.difficulty === d.id ? ' is-on' : '';
        return '<li><button type="button" class="diff-card' + on + '" data-diff="' + d.id + '">' +
          '<span class="diff-top"><b>' + d.label + '</b><em>' + esc(d.name) + '</em>' +
            '<u>일수 ' + rateText(d) + '</u></span>' +
          '<span class="diff-stats">' +
            '<span><i>시작 칩</i><b>' + fmt(d.chips) + '</b></span>' +
            '<span><i>빚</i><b>' + fmt(d.debt) + '</b></span>' +
            '<span><i>라운드 이자</i><b>' + Math.round(d.rate * 100) + '%</b></span>' +
            '<span><i>첩보비</i><b>' + d.intel + '</b></span>' +
          '</span>' +
          '<span class="diff-blurb">' + esc(d.blurb) +
            ' 상환 없이 버티면 10라운드 뒤 빚 <b>약 ' + fmt(projectedDebt(d)) + '칩</b>.</span>' +
          '</button></li>';
      }).join('');

      viewEl.innerHTML =
        '<section class="hero">' +
          '<div class="hero-bg" style="background-image:url(\'assets/hero.webp\')"></div>' +
          '<div class="hero-inner">' +
            '<p class="kicker">10 ROUNDS · SOLO · LOAN SHARK ARENA</p>' +
            '<h2>빚을 지고 들어온다.<br><em>10라운드</em> 안에 갚으면 나간다.</h2>' +
            '<p class="lede">참가비는 없다. 판을 읽고 칩을 걸어 빚을 갚으면 나간다. ' +
              '이자는 복리로 불고, 라운드마다 11~23%가 얹힌다. 버티면 빚이 먼저 너를 잡는다.</p>' +
            '<ul class="hero-stats">' +
              '<li><i>이자</i><b>복리</b></li>' +
              '<li><i>상환</i><b>라운드마다</b></li>' +
              '<li><i>연체</i><b>칩 0</b></li>' +
            '</ul>' +
          '</div>' +
        '</section>' +

        '<div class="panel">' +
          '<div class="panel-head"><h3>판</h3><p>' + dateKey + ' 기준</p></div>' +
          '<div class="seg">' +
            '<button type="button" class="seg-btn' + (app.mode === 'daily' ? ' is-on' : '') + '" data-mode="daily">' +
              '오늘의 투기장<span class="seg-sub">오늘 날짜로 고정된 판</span></button>' +
            '<button type="button" class="seg-btn' + (app.mode === 'free' ? ' is-on' : '') + '" data-mode="free">' +
              '자유 플레이<span class="seg-sub">매번 새로 섞이는 판</span></button>' +
          '</div>' +
        '</div>' +

        '<div class="panel">' +
          '<div class="panel-head"><h3>사채 조건</h3><p>빚 규모 · 일수</p></div>' +
          '<ul class="diff-list">' + diffs + '</ul>' +
        '</div>' +

        '<div class="panel">' +
          '<div class="panel-head"><h3>규칙</h3><p>한 판 3~4분</p></div>' +
          '<ol class="rules">' +
            '<li>경기장 환경 1~2개와 선수마다 특징 태그 2~3개가 공개된다.</li>' +
            '<li>칩을 내면 그 선수의 히든 첩보가 열린다. 반전·함정·부상·비장의 수가 있다.</li>' +
            '<li>배당은 대중의 인기로 정해진다. 실제 승률은 어디에도 표시되지 않는다.</li>' +
            '<li>라운드가 끝나면 빚에 이자가 붙는다. 일부라도 갚으면 다음 이자가 줄어든다.</li>' +
            '<li>10라운드 뒤 칩에서 빚을 갚는다. 남는 게 있으면 청산 성공, 칩이 0이면 연체다.</li>' +
          '</ol>' +
        '</div>' +

        '<div class="panel">' +
          '<div class="panel-head"><h3>명예의 전당</h3><p>이 기기에만</p></div>' +
          '<ul class="lb">' + lbRows(scores, 5) + '</ul>' +
        '</div>' +

        '<div class="startbar">' +
          '<button type="button" class="cta" id="btn-enter">투기장 입장' +
            '<span>빚 ' + fmt(getDifficulty(app.difficulty).debt) + ' 지고 시작</span></button>' +
        '</div>';
      quitBtn.hidden = true;
    }

    /* ------------------------------------------------------------ 경기 화면 */

    function betOf(id) { return app.bets[id] || 0; }
    function betSum() {
      var t = 0;
      for (var k in app.bets) if (Object.prototype.hasOwnProperty.call(app.bets, k)) t += app.bets[k];
      return t;
    }

    function contenderCard(c, g) {
      var bet = betOf(c.id);
      var intel;
      if (c.hidden.revealed) {
        intel = '<div class="intel-open"><i>히든 첩보 · ' + esc(c.hidden.kindLabel) + '</i>' +
          esc(c.hidden.text) + '</div>';
      } else {
        intel = '<button type="button" class="intel" data-intel="' + c.id + '"' +
          (g.chips < g.difficulty.intel ? ' disabled' : '') + '>히든 첩보 열기' +
          '<span>' + g.difficulty.intel + '칩</span></button>';
      }
      var tags = c.badges.map(function (b) { return tagHtml(b.label, b.dir); }).join('');
      var fill = g.chips > 0 ? Math.min(100, (bet / g.chips) * 100) : 0;
      return '<li class="cf' + (bet > 0 ? ' has-bet' : '') + '" data-id="' + c.id + '">' +
        '<div class="cf-top">' +
          face(c.portrait, 'cf-face') +
          '<div class="cf-id">' +
            '<b>' + esc(c.name) + '</b>' +
            '<span>' + esc(c.role) + '</span>' +
          '</div>' +
          '<div class="cf-odds"><i>배당</i><b>×' + c.odds.toFixed(2) + '</b></div>' +
        '</div>' +
        '<div class="cf-badges">' + tags + '</div>' +
        '<p class="cf-sum">' + esc(c.summary) + '</p>' +
        intel +
        '<div class="bet">' +
          '<div class="bet-line">' +
            '<input class="bet-range" type="range" min="0" max="' + g.chips + '" step="1" value="' + bet +
              '" style="--fill:' + fill + '%" data-range="' + c.id + '" aria-label="' + esc(c.name) + ' 베팅 칩">' +
            '<div class="bet-num">' +
              '<input class="bet-input" type="number" min="0" max="' + g.chips + '" value="' + bet +
                '" inputmode="numeric" data-input="' + c.id + '" aria-label="' + esc(c.name) + ' 베팅 직접 입력">' +
              '<span>칩</span>' +
            '</div>' +
          '</div>' +
          '<div class="bet-btns">' +
            '<button type="button" data-set="0" data-id="' + c.id + '">0</button>' +
            '<button type="button" data-pct="10" data-id="' + c.id + '">+10%</button>' +
            '<button type="button" data-pct="50" data-id="' + c.id + '">+50%</button>' +
            '<button type="button" data-max="1" data-id="' + c.id + '">MAX</button>' +
          '</div>' +
        '</div>' +
      '</li>';
    }

    function renderPlay() {
      var g = app.game;
      var r = publicRound(g.roundState);   // 확률·승자·내부 수치는 여기서 빠진다
      var net = g.chips - g.debt;
      var nextInt = Math.round(g.debt * g.difficulty.rate);
      var env = r.env.map(function (e) {
        return '<li class="env">' +
          '<img class="env-img" src="' + esc(e.img) + '" alt="" width="96" height="54" loading="lazy" decoding="async">' +
          '<div class="env-body">' +
            '<div class="env-top"><b>' + esc(e.name) + '</b>' +
              '<span class="env-badges">' + e.badges.map(function (b) { return '<i>' + esc(b) + '</i>'; }).join('') + '</span>' +
            '</div>' +
            '<p>' + esc(e.desc) + '</p>' +
          '</div>' +
        '</li>';
      }).join('');

      viewEl.innerHTML =
        '<section class="view-play">' +
          '<div class="hud">' +
            '<div><i>ROUND</i><b>' + g.round + '<u>/' + ROUNDS + '</u></b></div>' +
            '<div><i>칩</i><b>' + fmt(g.chips) + '</b></div>' +
            '<div><i>빚</i><b>' + fmt(g.debt) + '</b></div>' +
            '<div><i>순자산</i><b class="' + cls(net) + '">' + sign(net) + '</b></div>' +
          '</div>' +
          '<div class="debt-strip">' +
            '<span class="ds-left"><i>일수</i>' + esc(g.difficulty.name) + ' · ' + rateText(g.difficulty) + '</span>' +
            '<span class="ds-right">다음 이자 <b>+' + fmt(nextInt) + '</b></span>' +
          '</div>' +
          '<div class="panel env-panel">' +
            '<div class="panel-head"><h3>경기장 환경</h3><p>' + r.env.length + '개</p></div>' +
            '<ul class="env-list">' + env + '</ul>' +
            '<p class="env-tip"><b>대중은 명성과 전적만 본다.</b> 환경 상성은 절반만 읽는다. ' +
              '나머지는 태그와 첩보로 직접 찾아야 한다.</p>' +
          '</div>' +
          '<ul class="board">' + r.contenders.map(function (c) { return contenderCard(c, g); }).join('') + '</ul>' +
          '<div class="betbar">' +
            '<div class="betbar-sum">배분 <b id="sum-stake">' + fmt(betSum()) + '</b>' +
              ' / <b>' + fmt(g.chips) + '</b><span id="sum-left"></span></div>' +
            '<button type="button" class="cta" id="btn-run">경기 시작</button>' +
          '</div>' +
        '</section>';
      quitBtn.hidden = false;
      syncTotals();
    }

    function syncOne(id) {
      var card = viewEl.querySelector('.cf[data-id="' + id + '"]');
      if (!card) return;
      var g = app.game;
      var v = betOf(id);
      var range = card.querySelector('.bet-range');
      var input = card.querySelector('.bet-input');
      var fill = g.chips > 0 ? Math.min(100, (v / g.chips) * 100) : 0;
      if (range) { range.value = v; range.style.setProperty('--fill', fill + '%'); }
      if (input && document.activeElement !== input) input.value = v;
      card.classList.toggle('has-bet', v > 0);
    }

    function syncTotals() {
      var g = app.game;
      if (!g) return;
      var sum = betSum();
      var s = viewEl.querySelector('#sum-stake');
      var l = viewEl.querySelector('#sum-left');
      if (s) s.textContent = fmt(sum);
      if (l) l.textContent = sum === 0 ? '· 관망' : '· 남은 ' + fmt(Math.max(0, g.chips - sum));
      var btn = viewEl.querySelector('#btn-run');
      if (btn) btn.disabled = sum > g.chips;
    }

    function setBet(id, val) {
      var g = app.game;
      if (!g) return;
      var v = Math.max(0, Math.floor(val || 0));
      var others = 0;
      for (var k in app.bets) if (k !== id && Object.prototype.hasOwnProperty.call(app.bets, k)) others += app.bets[k];
      var room = Math.max(0, g.chips - others);
      if (v > room) v = room;
      app.bets[id] = v;
    }

    /* -------------------------------------------------------------- 결과창 */

    function renderResult() {
      var g = app.game;
      var r = g.roundState;
      var res = r.results;
      var winner = res.filter(function (x) { return x.won; })[0];
      var staked = res.reduce(function (a, x) { return a + x.stake; }, 0);
      var paid = res.reduce(function (a, x) { return a + x.payout; }, 0);
      var delta = paid - staked;
      var rows = res.map(function (x) {
        var mid = x.stake > 0
          ? '×' + x.odds.toFixed(2) + ' · ' + fmt(x.stake) + ' → ' + fmt(x.payout)
          : '×' + x.odds.toFixed(2) + ' · 관망';
        return '<li class="' + (x.won ? 'is-win' : '') + '">' +
          face(x.portrait, 'row-face') +
          '<span class="r-name"><b>' + esc(x.name) + '</b>' + esc(x.role) + '</span>' +
          '<span class="r-mid">' + mid + '</span>' +
          '<span class="r-delta ' + cls(x.delta) + '">' + (x.stake > 0 ? sign(x.delta) : '—') + '</span>' +
          '</li>';
      }).join('');

      var sub;
      if (staked === 0) sub = '관망한 라운드다. 칩은 그대로, 빚만 불었다.';
      else if (delta > 0) sub = '배당을 받아 ' + fmt(delta) + '칩을 벌었다.';
      else if (delta < 0) sub = fmt(Math.abs(delta)) + '칩을 잃었다.';
      else sub = '본전이다.';

      var ledger =
        '<div class="ledger">' +
          '<div><span>베팅</span><b>' + (staked ? sign(-staked) : '0') + '</b></div>' +
          '<div><span>회수</span><b class="' + (paid ? 'pos' : 'zero') + '">' + (paid ? sign(paid) : '0') + '</b></div>' +
          (r.interest ? '<div><span>이자 (일수 ' + Math.round(g.difficulty.rate * 100) + '% 복리)</span><b class="neg">' + sign(-r.interest) + '</b></div>' : '') +
          '<div class="total"><span>보유 칩</span><b>' + fmt(g.chips) + '</b></div>' +
          '<div class="total"><span>빚</span><b class="' + (g.debt > g.chips ? 'neg' : '') + '">' + fmt(g.debt) + '</b></div>' +
        '</div>';

      var bankrupt = g.status !== 'playing';
      var lastRound = g.round >= ROUNDS;
      var nextLabel = (bankrupt || lastRound) ? '최종 정산' : '다음 라운드 (' + (g.round + 1) + '/' + ROUNDS + ')';

      var repay = '';
      if (!bankrupt && g.chips > 0 && g.debt > 0) {
        repay = '<div class="repay">' +
            '<input type="number" id="repay-amt" inputmode="numeric" min="0" max="' + g.chips + '" placeholder="상환할 칩">' +
            '<button type="button" data-repay="one">상환</button>' +
            '<button type="button" data-repay="all">전액</button>' +
          '</div>' +
          '<p class="note">지금 갚으면 다음 일수 이자가 그만큼 줄어든다. ' +
            '보유 <b>' + fmt(g.chips) + '</b>칩 · 빚 <b>' + fmt(g.debt) + '</b>.</p>';
      }

      modalEl.innerHTML = '<div class="modal" role="dialog" aria-modal="true">' +
        '<p class="kicker">ROUND ' + g.round + ' / ' + ROUNDS + ' · 결과</p>' +
        '<h2>' + face(winner.portrait, 'win-face') + '<span>' + esc(winner.name) + ' 승 <small>×' + winner.odds.toFixed(2) + '</small></span></h2>' +
        '<p class="sub">' + esc(sub) + (bankrupt ? ' 칩이 바닥나 연체로 끝났다.' : '') + '</p>' +
        '<ul class="rows">' + rows + '</ul>' +
        ledger + repay +
        '<button type="button" class="cta" id="btn-next">' + nextLabel + '</button>' +
      '</div>';
      modalEl.hidden = false;

      var inp = modalEl.querySelector('#repay-amt');
      if (inp) inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); doRepay('one'); }
      });
    }

    function doRepay(kind) {
      var g = app.game;
      if (!g) return;
      var amt;
      if (kind === 'all') amt = g.chips;
      else {
        var inp = modalEl.querySelector('#repay-amt');
        amt = parseInt(inp ? inp.value : '0', 10) || 0;
      }
      if (amt <= 0) { flash('상환할 칩을 입력하세요.'); return; }
      var paid = repayDebt(g, amt);
      if (!paid) { flash('상환할 수 없습니다.'); return; }
      renderResult();
      flash(fmt(paid) + '칩을 갚았다.');
    }

    /* ------------------------------------------------------------ 최종 정산 */

    function renderFinal() {
      var g = app.game;
      var s = settle(g);
      var scores = loadScores();
      var reason = g.endReason === 'bankrupt'
        ? '칩이 바닥났다. 빚만 남은 채 문이 닫혔다. 연체 처리.'
        : '10라운드가 끝났다. 일수 정산한다.';
      var rankLine;
      if (app.savedRank <= 0) rankLine = '';
      else if (scores.length <= 1) rankLine = '이 기기에 첫 기록으로 남았다.';
      else rankLine = '이 기기 기록 ' + scores.length + '건 중 ' + app.savedRank + '위다.';
      viewEl.innerHTML =
        '<section class="view-final">' +
          '<div class="verdict ' + (s.cleared ? 'is-clear' : 'is-fail') + '">' +
            '<p class="kicker">FINAL SETTLEMENT · ' + esc(getDifficulty(g.difficulty.id).label) + '</p>' +
            '<h2>' + (s.cleared ? '빚 청산' : '연체') + '</h2>' +
            '<p class="sub">' + esc(reason) + '</p>' +
            '<div class="net"><i>순이익 · 칩 − 빚</i>' +
              '<b class="' + cls(s.profit) + '">' + sign(s.profit) + '</b></div>' +
          '</div>' +
          '<div class="panel">' +
            '<div class="panel-head"><h3>정산</h3><p>' + s.rounds + '라운드</p></div>' +
            '<div class="ledger">' +
              '<div><span>시작 칩</span><b>' + fmt(g.startChips) + '</b></div>' +
              '<div><span>최종 칩</span><b>' + fmt(g.chips) + '</b></div>' +
              '<div><span>남은 빚</span><b class="' + (g.debt ? 'neg' : 'zero') + '">' + fmt(g.debt) + '</b></div>' +
              '<div><span>붙은 이자</span><b>' + fmt(g.totalInterest) + '</b></div>' +
              '<div><span>총 베팅 · 회수</span><b>' + fmt(g.totalStaked) + ' · ' + fmt(g.totalPayout) + '</b></div>' +
              '<div class="total"><span>순이익</span><b class="' + cls(s.profit) + '">' + sign(s.profit) + '</b></div>' +
            '</div>' +
          '</div>' +
          '<div class="panel">' +
            '<div class="panel-head"><h3>명예의 전당</h3><p>이 기기에만</p></div>' +
            '<ul class="lb">' + lbRows(scores, 8, g._savedAt) + '</ul>' +
            (rankLine ? '<p class="note" style="margin-top:8px">' + esc(rankLine) + '</p>' : '') +
          '</div>' +
          '<div class="finalbar">' +
            '<button type="button" class="cta" data-again="1">같은 조건으로 다시</button>' +
            '<button type="button" class="ghost" data-home="1">시작 화면</button>' +
          '</div>' +
        '</section>';
      quitBtn.hidden = true;
    }

    /* ---------------------------------------------------------------- 흐름 */

    function enterArena() {
      app.game = createGame({ mode: app.mode, difficulty: app.difficulty });
      app.bets = {};
      app.screen = 'play';
      renderPlay();
      scrollTop();
    }

    function openIntel(id) {
      var g = app.game;
      if (!g) return;
      var before = g.chips;
      var res = buyIntel(g, id);
      if (!res.ok) { flash(res.reason || '첩보를 열 수 없습니다.'); return; }
      renderPlay();
      flash('첩보를 열었다. -' + fmt(before - g.chips) + '칩');
    }

    function runRound() {
      var g = app.game;
      if (!g || g.status !== 'playing') return;
      try {
        resolveRound(g, app.bets);
      } catch (err) {
        flash(err.message || '진행할 수 없습니다.');
        return;
      }
      app.bets = {};
      renderResult();
    }

    function nextStep() {
      var g = app.game;
      modalEl.hidden = true;
      modalEl.innerHTML = '';
      if (g.status !== 'playing' || g.round >= ROUNDS) { finishGame(); return; }
      nextRound(g);
      app.bets = {};
      renderPlay();
      scrollTop();
    }

    function finishGame() {
      var g = app.game;
      settle(g);
      if (!g._savedAt) {
        var out = saveScore(g);
        app.savedRank = out.rank;
        g._savedAt = out.entry.at;
      }
      app.screen = 'final';
      renderFinal();
      scrollTop();
    }

    /* -------------------------------------------------------------- 이벤트 */

    viewEl.addEventListener('click', function (e) {
      var b;
      if ((b = closestIn(viewEl, e, '[data-mode]'))) { app.mode = b.getAttribute('data-mode'); renderStart(); return; }
      if ((b = closestIn(viewEl, e, '[data-diff]'))) { app.difficulty = b.getAttribute('data-diff'); renderStart(); return; }
      if ((b = closestIn(viewEl, e, '#btn-enter'))) { enterArena(); return; }
      if ((b = closestIn(viewEl, e, '[data-intel]'))) { openIntel(b.getAttribute('data-intel')); return; }
      if ((b = closestIn(viewEl, e, '#btn-run'))) { runRound(); return; }
      if ((b = closestIn(viewEl, e, '[data-id][data-set]'))) {
        setBet(b.getAttribute('data-id'), parseInt(b.getAttribute('data-set'), 10) || 0);
        syncOne(b.getAttribute('data-id')); syncTotals(); return;
      }
      if ((b = closestIn(viewEl, e, '[data-id][data-pct]'))) {
        var id = b.getAttribute('data-id');
        var pct = parseInt(b.getAttribute('data-pct'), 10) / 100;
        setBet(id, betOf(id) + Math.floor(app.game.chips * pct));
        syncOne(id); syncTotals(); return;
      }
      if ((b = closestIn(viewEl, e, '[data-id][data-max]'))) {
        setBet(b.getAttribute('data-id'), app.game.chips);
        syncOne(b.getAttribute('data-id')); syncTotals(); return;
      }
      if ((b = closestIn(viewEl, e, '[data-again]'))) { enterArena(); return; }
      if ((b = closestIn(viewEl, e, '[data-home]'))) { app.game = null; app.bets = {}; renderStart(); scrollTop(); return; }
    });

    viewEl.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || !t.classList) return;
      var id = t.getAttribute('data-range') || t.getAttribute('data-input');
      if (!id) return;
      setBet(id, parseInt(t.value, 10) || 0);
      var card = viewEl.querySelector('.cf[data-id="' + id + '"]');
      if (card) {
        var range = card.querySelector('.bet-range');
        var input = card.querySelector('.bet-input');
        var v = betOf(id);
        var fill = app.game.chips > 0 ? Math.min(100, (v / app.game.chips) * 100) : 0;
        if (range && range !== t) range.value = v;
        if (range) range.style.setProperty('--fill', fill + '%');
        if (input && input !== t) input.value = v;
        card.classList.toggle('has-bet', v > 0);
      }
      syncTotals();
    });

    viewEl.addEventListener('change', function (e) {
      var t = e.target;
      if (t && t.classList && t.classList.contains('bet-input')) {
        var id = t.getAttribute('data-input');
        t.value = betOf(id);
      }
    });

    modalEl.addEventListener('click', function (e) {
      var b;
      if ((b = closestIn(modalEl, e, '#btn-next'))) { nextStep(); return; }
      if ((b = closestIn(modalEl, e, '[data-repay]'))) { doRepay(b.getAttribute('data-repay')); return; }
    });

    quitBtn.addEventListener('click', function () {
      if (!app.game) { renderStart(); return; }
      var ok = true;
      try { ok = window.confirm('판을 접고 시작 화면으로 돌아갈까요? 이 판은 기록되지 않습니다.'); } catch (err) { ok = true; }
      if (!ok) return;
      app.game = null;
      app.bets = {};
      renderStart();
      scrollTop();
    });

    renderStart();
  }

});
