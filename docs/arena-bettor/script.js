/* 언더그라운드 투기장 베터 (Underground Arena Bettor) — 프로토타입
 * 오프라인 솔로 자산분배 게임.
 * 엔진(순수 로직) + UI. Node에서 require할 수 있도록 DOM 코드는 boot() 뒤에 둔다.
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
  var HOUSE_RETURN = 0.93;   // 배당 총합이 1을 넘도록 두는 하우스 몫
  var TEMP_TRUE = 0.40;      // 실제 승부 확률의 온도
  var TEMP_CROWD = 0.46;     // 대중 추정의 온도
  var MIX = 0.18;            // 균등분포 섞기(업셋 여지)
  var CROWD_ENV = 0.30;       // 대중이 읽어내는 환경 상성의 비율(나머지가 플레이어의 몫)
  var MIN_CLAMP = 1.05;
  var MAX_CLAMP = 14;

  var DIFFICULTIES = [
    {
      id: 'easy', label: '쉬움', name: '신사 협정',
      chips: 1200, debt: 1050, rate: 0.04, interest: 'simple', intel: 30,
      blurb: '빚은 가볍고 이자는 단리(원금 기준)다. 판을 읽는 연습용.'
    },
    {
      id: 'normal', label: '보통', name: '지하 기본값',
      chips: 1100, debt: 1150, rate: 0.055, interest: 'compound', intel: 45,
      blurb: '라운드마다 빚이 복리로 불어난다. 정석적인 승부.'
    },
    {
      id: 'hell', label: '지옥', name: '청산인의 밤',
      chips: 800, debt: 1400, rate: 0.075, interest: 'compound', intel: 60,
      blurb: '시작부터 빚이 크고 이자도 살벌하다. 역배를 노려야 한다.'
    }
  ];

  /* ---------------------------------------------------------------- 환경 */

  var ENV_POOL = [
    { id: 'mud', name: '진흙 트랙', desc: '바닥이 질퍽한 진흙으로 덮였다. 무거운 것은 가라앉는다.' },
    { id: 'rain', name: '폭우', desc: '천장이 새어 빗물이 쏟아진다. 물은 회로로 스며든다.' },
    { id: 'blackout', name: '정전', desc: '조명이 꺼졌다. 남은 빛은 관중석 담배불뿐이다.' },
    { id: 'magnet', name: '자기장 폭풍', desc: '전자기 폭풍이 기체 회로를 흔든다.' },
    { id: 'noise', name: '광란의 함성', desc: '관중이 미친 듯이 고함을 지른다. 지시가 묻힌다.' },
    { id: 'heat', name: '지열', desc: '바닥 틈으로 뜨거운 김이 올라온다.' },
    { id: 'cage', name: '철창 경기장', desc: '경기장이 4미터 철창으로 좁아졌다.' },
    { id: 'fog', name: '독무', desc: '푸른 연무가 깔린다. 보이지 않는 쪽이 먼저 죽는다.' },
    { id: 'sand', name: '모래 폭풍', desc: '모래가 사방으로 튄다. 관절과 눈에 들어간다.' }
  ];

  var ENV_BY_ID = {};
  ENV_POOL.forEach(function (e) { ENV_BY_ID[e.id] = e; });

  var TRAIT_TEXT = {
    mud: {
      strong: [
        '발바닥에 진흙용 스파이크가 박혀 있다. 질퍽한 바닥을 오히려 딛고 선다.',
        '진흙판에서 세 번 이긴 전적이 있다.',
        '몸을 낮게 깔고 미끄러지는 진흙 전법을 쓴다.'
      ],
      weak: [
        '무거운 금속 다리다. 진흙에 발이 빠지면 스스로 못 뺀다.',
        '진흙이 관절부에 끼면 속도가 죽는다는 기록이 있다.',
        '장비가 무거워 지반이 무르면 중심을 잃는다.'
      ]
    },
    rain: {
      strong: [
        '빗물을 냉각수로 바꾸는 장치가 달려 있다. 폭우에 오히려 안정적이다.',
        '폭우 속 야외 경기 전적이 좋다.',
        '방수 외피에 미끄럼 방지 홈이 새겨져 있다.'
      ],
      weak: [
        '전자 회로가 노출돼 있다. 물이 닿으면 출력이 떨어진다.',
        '비 오는 날 두 번 연속 무너졌다.',
        '발화 장치가 습기에 약하다.'
      ]
    },
    blackout: {
      strong: [
        '열 감지로만 움직인다. 불이 꺼져도 보는 데 문제가 없다.',
        '암흑 경기 전문이다. 정전을 반긴다.',
        '야간 시야 장치가 기본 장착이다.'
      ],
      weak: [
        '시야 보정이 조명에 의존한다. 어두워지면 헛손질이 는다.',
        '정전된 경기에서 실수를 연발한 기록이 있다.',
        '발광 표식 없이는 자기 위치를 못 잡는다.'
      ]
    },
    magnet: {
      strong: [
        '자기장을 흡수해 동력으로 쓰는 기체다.',
        '전자기 폭풍 속에서 오히려 출력이 올라간 전적이 있다.',
        '차폐 코일이 몸 전체를 감싸고 있다.'
      ],
      weak: [
        '회로가 섬세하다. 자기장이 흔들리면 균형을 잃는다.',
        '전자기 간섭에 두 번 패배했다.',
        '제어 장치가 외부 신호에 민감하다.'
      ]
    },
    noise: {
      strong: [
        '함성 소리에 맞춰 리듬을 타는 투기꾼이다. 관중이 몰릴수록 세진다.',
        '소음 속에서도 지시를 읽는 수신기를 갖고 있다.',
        '관중의 환호를 연료로 쓰는 타입이다.'
      ],
      weak: [
        '청각에 의존한다. 함성이 크면 지시를 놓친다.',
        '소음이 심한 경기에서 집중력을 잃은 적이 있다.',
        '귀에 붙은 센서가 고음에 반응해 흔들린다.'
      ]
    },
    heat: {
      strong: [
        '열을 견디는 세라믹 장갑이다. 지열은 문제가 안 된다.',
        '고온 경기에서 강했다.',
        '몸에서 열을 빼내는 배기구가 여러 개다.'
      ],
      weak: [
        '냉각 장치가 약하다. 열이 오르면 출력이 떨어진다.',
        '고온 경기에서 두 번 기권한 전적이 있다.',
        '연료가 열에 민감하다.'
      ]
    },
    cage: {
      strong: [
        '좁은 공간에서 몸싸움을 거는 데 특화됐다.',
        '철창 경기 전적이 압도적이다.',
        '몸을 접어 들어가는 유연한 구조다.'
      ],
      weak: [
        '긴 사거리를 쓰는 타입이다. 좁히면 힘을 못 쓴다.',
        '철창에 갇히면 도주 본능이 앞선다는 기록이 있다.',
        '부피가 커서 좁은 경기장에서 걸린다.'
      ]
    },
    fog: {
      strong: [
        '냄새로 상대를 찾는다. 안개는 장애물이 아니다.',
        '독무 경기에서 여러 번 살아남았다.',
        '호흡 필터가 이중으로 달려 있다.'
      ],
      weak: [
        '시야가 생명인 저격형이다. 안개가 끼면 무력해진다.',
        '독무 경기에서 기권한 적이 있다.',
        '폐 보호 장치가 없다.'
      ]
    },
    sand: {
      strong: [
        '모래를 걸러내는 여과 장치가 달려 있다.',
        '모래 폭풍 속 강행 돌파 전적이 있다.',
        '마찰을 이기는 거친 바퀴를 쓴다.'
      ],
      weak: [
        '정밀 부품이 많다. 모래가 들어가면 관절이 뻑뻑해진다.',
        '모래 폭풍 경기에서 장비를 잃었다.',
        '눈이 약해 모래바람에 눈을 못 뜬다.'
      ]
    }
  };

  var FILLER = [
    '경기 전 의식은 늘 같다. 왼손 장갑을 두 번 두드린다.',
    '최근 세 경기에서 특별한 기록이 없다.',
    '팀 의료진이 어깨 상태를 신경 쓰고 있다.',
    '관중석의 특정 자리를 자주 쳐다본다.',
    '이번 주 훈련량이 평소보다 적다.',
    '경기장 입구에서 유난히 오래 기다리는 편이다.',
    '계약서에 재경기 조항이 걸려 있다.',
    '인터뷰에서 상대를 한 번도 언급하지 않았다.',
    '장비 브랜드가 최근에 바뀌었다.',
    '체중계 앞에서 오래 머무는 습관이 있다.'
  ];

  var ARCHETYPES = [
    { id: 'mudfighter', role: '진흙 격투가', strong: ['mud', 'heat'], weak: ['magnet', 'noise'] },
    { id: 'juggernaut', role: '중장갑 기체', strong: ['cage', 'noise'], weak: ['mud', 'sand'] },
    { id: 'runner', role: '사이버 러너', strong: ['blackout', 'fog'], weak: ['rain', 'cage'] },
    { id: 'steam', role: '증기 기관', strong: ['rain', 'heat'], weak: ['blackout', 'magnet'] },
    { id: 'drone', role: '드론 조종사', strong: ['blackout', 'sand'], weak: ['noise', 'rain'] },
    { id: 'pyro', role: '화염 술사', strong: ['heat', 'fog'], weak: ['rain', 'cage'] },
    { id: 'veteran', role: '노장 투사', strong: ['cage', 'noise'], weak: ['heat', 'fog'] },
    { id: 'hacker', role: '전자 해커', strong: ['magnet', 'blackout'], weak: ['sand', 'mud'] },
    { id: 'beast', role: '사육된 괴수', strong: ['mud', 'fog'], weak: ['magnet', 'noise'] },
    { id: 'rookie', role: '무명 신인', strong: ['noise', 'sand'], weak: ['cage', 'magnet'] }
  ];

  var NAMES = [
    '블러드해머', '코크스', '회색 늑대', '제로', '철니', '미스터 8', '붉은 사슬',
    '카르멘', '팬텀', '구더기 왕', '솔트', '무쇠발', '밤까마귀', '쇠파리',
    '백골', '도살자', '깜빡이', '역병', '클링', '사막의 송곳니', '성난 사슬',
    '휴', '레드 제로', '야수', '바늘', '검은 정강이', '톱니'
  ];

  var RECORDS = [
    { min: 0.30, lines: ['전적 14승 2패. 기본기만으로 상위권이다.', '전적 11승 3패. 이번 시즌 최고의 폼.'] },
    { min: 0.12, lines: ['전적 9승 5패. 무난한 실력자다.', '전적 8승 5패. 크게 흔들리지 않는다.'] },
    { min: -0.12, lines: ['전적 6승 6패. 물음표가 붙은 선수다.', '전적 7승 7패. 무엇이 나올지 모른다.'] },
    { min: -0.30, lines: ['전적 4승 8패. 최근 흐름이 나쁘다.', '전적 5승 9패. 기복이 크다.'] },
    { min: -Infinity, lines: ['전적 1승 11패. 이 자리에 어울리지 않는다는 말이 돈다.', '전적 2승 12패. 대체 선수로 올라왔다.'] }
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

  /* -------------------------------------------------------------- 단서 생성 */

  function trait(tag, w, rng) {
    var bank = TRAIT_TEXT[tag];
    var text = w > 0 ? pick(rng, bank.strong) : pick(rng, bank.weak);
    return { tags: [tag], w: round3(w), text: text, kind: 'base' };
  }

  function synergyText(rng, a, b) {
    var an = ENV_BY_ID[a].name, bn = ENV_BY_ID[b].name;
    return pick(rng, [
      an + '와 ' + bn + '가 동시에 깔리면 오히려 몸이 뜬다. 둘이 겹친 판에서 두 번 이겼다.',
      an + '와 ' + bn + '가 겹친 조건에서만 꺼내는 비장의 수가 있다.',
      '훈련 기록에 ' + an + '+' + bn + ' 조합의 성적이 유독 좋게 찍혀 있다.',
      an + ' 속에서 ' + bn + '까지 겹치면 이 자의 진짜 실력이 나온다는 평이 있다.'
    ]);
  }

  function trapText(rng, tag) {
    var n = ENV_BY_ID[tag].name;
    return pick(rng, [
      '정보원은 ' + n + '에서 강하다고 했지만, 원본 기록에는 ' + n + '에서 두 번 무너진 전적이 있다.',
      '지하 도박판에 떠도는 소문은 ' + n + '에 강하다는 것이지만, 기록 보관소에는 반대 증거가 남아 있다.',
      n + ' 강점이라는 말은 소문일 뿐, 실제 전적은 ' + n + '에서 무너진 쪽이다.'
    ]);
  }

  function emptyRumorText(rng, tag) {
    var n = ENV_BY_ID[tag].name;
    return pick(rng, [
      '정보원은 ' + n + '에서 강하다고 했지만 원본 기록은 비어 있다. 근거 없는 소문이다.',
      n + ' 강점설의 출처를 캐 보니 아무 기록도 없다. 값을 받고 퍼뜨린 말이다.'
    ]);
  }

  function specialClue(rng, envIds, usedTags) {
    var free = envIds.filter(function (t) { return usedTags.indexOf(t) < 0; });
    var r = rng();
    if (envIds.length === 2 && r < 0.36) {
      return {
        tags: [envIds[0], envIds[1]], w: 0.8, kind: 'synergy',
        text: synergyText(rng, envIds[0], envIds[1])
      };
    }
    if (free.length && r < 0.74) {
      var tag = pick(rng, free);
      var pos = rng() < 0.55;
      return {
        tags: [tag], w: pos ? 0.65 : -0.6, kind: 'reveal',
        text: pos ? pick(rng, TRAIT_TEXT[tag].strong) : pick(rng, TRAIT_TEXT[tag].weak)
      };
    }
    if (free.length) {
      var t2 = pick(rng, free);
      return {
        tags: [t2], w: -0.4, claimed: 0.5, claimedTags: [t2], kind: 'trap',
        text: trapText(rng, t2)
      };
    }
    // 이미 모든 환경 태그가 쓰인 경우: 근거 없는 소문 (실효 없음)
    var t3 = pick(rng, envIds);
    return {
      tags: [t3], w: 0, claimed: 0.5, claimedTags: [t3], kind: 'trap',
      text: emptyRumorText(rng, t3)
    };
  }

  /* ---------------------------------------------------------- 라운드 생성 */

  function scoreOf(c, envIds) {
    var s = c.base, traits = c.traits || [];
    for (var i = 0; i < traits.length; i++) {
      var tr = traits[i], ok = true;
      for (var k = 0; k < tr.tags.length; k++) {
        if (envIds.indexOf(tr.tags[k]) < 0) { ok = false; break; }
      }
      if (ok) s += tr.w;
    }
    return s;
  }

  function envScoreOf(c, envIds) {
    var s = 0, traits = c.traits || [];
    for (var i = 0; i < traits.length; i++) {
      var tr = traits[i], ok = true;
      for (var k = 0; k < tr.tags.length; k++) {
        if (envIds.indexOf(tr.tags[k]) < 0) { ok = false; break; }
      }
      if (ok) s += tr.w;
    }
    return s;
  }

  // 대중은 기본기와 명성, 그리고 눈에 띄는 상성의 절반쯤만 읽는다.
  function crowdScoreOf(c, envIds) {
    var s = c.base * 0.9 + c.fame * 0.7 + envScoreOf(c, envIds || []) * CROWD_ENV;
    if (c.hidden && c.hidden.kind === 'trap' && c.hidden.claimed) s += 0.35;
    return s;
  }

  function recordFor(base, rng) {
    for (var i = 0; i < RECORDS.length; i++) {
      if (base >= RECORDS[i].min) return pick(rng, RECORDS[i].lines);
    }
    return RECORDS[RECORDS.length - 1].lines[0];
  }

  function fameLabel(fame) {
    if (fame >= 0.24) return '명성: 전설';
    if (fame >= 0.08) return '명성: 인기';
    if (fame > -0.12) return '명성: 무명';
    return '명성: 잊힌 자';
  }

  function generateRound(seed, index) {
    var rng = makeRng(seed + '|round|' + index);
    var envCount = rng() < 0.38 ? 2 : 1;
    var env = pickMany(rng, ENV_POOL, envCount);
    var envIds = env.map(function (e) { return e.id; });
    var count = rng() < 0.45 ? 4 : 3;
    var archetypes = pickMany(rng, ARCHETYPES, count);
    var names = pickMany(rng, NAMES, count);

    var contenders = [];
    for (var i = 0; i < count; i++) {
      var a = archetypes[i];
      var base = round3(rand(rng, -0.45, 0.45));
      var fame = round3(rand(rng, -0.4, 0.4));
      var pool = [];

      for (var k = 0; k < envIds.length; k++) {
        var tag = envIds[k];
        if (a.strong.indexOf(tag) >= 0) pool.push(trait(tag, 0.6, rng));
        else if (a.weak.indexOf(tag) >= 0) pool.push(trait(tag, -0.5, rng));
        else if (rng() < 0.45) pool.push(trait(tag, rng() < 0.5 ? 0.24 : -0.2, rng));
      }
      if (!pool.length) {
        var t0 = pick(rng, envIds);
        pool.push(trait(t0, rng() < 0.55 ? 0.22 : -0.2, rng));
      }
      shuffle(rng, pool);

      var clues, hidden, used = [];
      if (pool.length >= 2) {
        clues = [pool[0]];
        hidden = pool[1];
        used = pool[0].tags.slice();
      } else {
        clues = [pool[0]];
        used = pool[0].tags.slice();
        hidden = specialClue(rng, envIds, used);
      }
      clues.push({ tags: [], w: 0, text: pick(rng, FILLER), kind: 'filler' });
      shuffle(rng, clues);
      hidden.kind = hidden.kind === 'base' ? 'reveal' : hidden.kind;

      var c = {
        id: 'c' + (i + 1),
        name: names[i],
        role: a.role,
        base: base,
        fame: fame,
        fameLabel: fameLabel(fame),
        record: recordFor(base, rng),
        clues: clues,
        hidden: {
          text: hidden.text, kind: hidden.kind, tags: hidden.tags,
          w: hidden.w, claimed: hidden.claimed || 0, revealed: false
        },
        traits: clues.concat([hidden]),
        odds: 1,
        crowdQ: 0,
        p: 0
      };
      contenders.push(c);
    }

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
      env: env.map(function (e) { return { id: e.id, name: e.name, desc: e.desc }; }),
      contenders: contenders,
      totalStake: 0,
      payout: 0,
      interest: 0,
      resolved: false,
      results: null,
      winnerId: winner
    };
  }

  /* ----------------------------------------------------------- 게임 상태 */

  function getDifficulty(id) {
    for (var i = 0; i < DIFFICULTIES.length; i++) {
      if (DIFFICULTIES[i].id === id) return DIFFICULTIES[i];
    }
    return DIFFICULTIES[1];
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function todayKey(date) {
    var d = date || new Date();
    // KST(UTC+9) 기준 날짜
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
        id: c.id, name: c.name, role: c.role, odds: c.odds,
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

  /* ------------------------------------------------------------ 리더보드 */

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

  /* ---------------------------------------------------- 공개용 라운드 뷰 */

  // 실제 승률(p), 대중 추정(q), 승자, 히든 단서의 정체는 절대 내보내지 않는다.
  function publicRound(round) {
    if (!round) return null;
    return {
      index: round.index,
      env: round.env.map(function (e) { return { id: e.id, name: e.name, desc: e.desc }; }),
      contenders: round.contenders.map(function (c) {
        return {
          id: c.id,
          name: c.name,
          role: c.role,
          odds: c.odds,
          record: c.record,
          fameLabel: c.fameLabel,
          clues: c.clues.map(function (cl) { return cl.text; }),
          hidden: {
            revealed: c.hidden.revealed,
            text: c.hidden.revealed ? c.hidden.text : null,
            kind: c.hidden.revealed ? c.hidden.kind : null
          }
        };
      })
    };
  }

  var Engine = {
    ROUNDS: ROUNDS,
    DIFFICULTIES: DIFFICULTIES,
    ENV_POOL: ENV_POOL,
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
    function rateText(d) {
      var pct = (d.rate * 100).toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
      return pct + '% ' + (d.interest === 'simple' ? '단리' : '복리');
    }
    function projectedDebt(d) {
      var debt = d.debt;
      for (var i = 0; i < ROUNDS - 1; i++) {
        debt += Math.round((d.interest === 'compound' ? debt : d.debt) * d.rate);
      }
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
          '<span class="diff-top"><b>' + d.label + '</b><em>' + esc(d.name) + '</em></span>' +
          '<span class="diff-stats">' +
            '<span><i>시작 칩</i><b>' + fmt(d.chips) + '</b></span>' +
            '<span><i>빚</i><b>' + fmt(d.debt) + '</b></span>' +
            '<span><i>이자/라운드</i><b>' + rateText(d) + '</b></span>' +
            '<span><i>첩보비</i><b>' + d.intel + '</b></span>' +
          '</span>' +
          '<span class="diff-blurb">' + esc(d.blurb) +
            ' 10라운드 뒤 빚은 약 ' + fmt(projectedDebt(d)) + '칩.</span>' +
          '</button></li>';
      }).join('');

      viewEl.innerHTML =
        '<section class="hero">' +
          '<p class="kicker">10 ROUNDS · SOLO · NO MINIMUM BET</p>' +
          '<h2>빚을 지고 들어온다.<br><em>10라운드</em> 안에 갚으면 나간다.</h2>' +
          '<p class="lede">최소 참가비는 없다. 한 라운드에 한 칩도 걸지 않고 관망해도 된다. ' +
            '다만 빚은 기다려 주지 않는다. 라운드가 넘어갈 때마다 이자가 붙고, ' +
            '마지막에 남는 게 없으면 청산 실패다.</p>' +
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
          '<div class="panel-head"><h3>난이도</h3><p>빚 규모 · 이자율</p></div>' +
          '<ul class="diff-list">' + diffs + '</ul>' +
        '</div>' +

        '<div class="panel">' +
          '<div class="panel-head"><h3>규칙</h3><p>한 판 3~4분</p></div>' +
          '<ol class="rules">' +
            '<li>매 라운드 경기장 환경 1~2개와 선수별 기본 단서 2개가 공개된다.</li>' +
            '<li>칩을 내면 그 선수의 히든 단서가 열린다. 반전도, 함정도, 시너지도 있다.</li>' +
            '<li>배당은 대중의 인기로 정해진다. 실제 승률은 어디에도 표시되지 않는다.</li>' +
            '<li>10라운드 뒤 칩에서 빚을 갚는다. 남는 게 있으면 청산 성공.</li>' +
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
        intel = '<p class="intel-open"><i>히든 첩보</i>' + esc(c.hidden.text) + '</p>';
      } else {
        intel = '<button type="button" class="intel" data-intel="' + c.id + '"' +
          (g.chips < g.difficulty.intel ? ' disabled' : '') + '>히든 첩보 열기' +
          '<span>' + g.difficulty.intel + '칩</span></button>';
      }
      var fill = g.chips > 0 ? Math.min(100, (bet / g.chips) * 100) : 0;
      return '<li class="cf' + (bet > 0 ? ' has-bet' : '') + '" data-id="' + c.id + '">' +
        '<div class="cf-head">' +
          '<div class="cf-name"><b>' + esc(c.name) + '</b><span>' + esc(c.role) + '</span></div>' +
          '<div class="cf-odds"><i>배당</i><b>×' + c.odds.toFixed(2) + '</b></div>' +
        '</div>' +
        '<p class="cf-meta">' + esc(c.record) + ' · ' + esc(c.fameLabel) + '</p>' +
        '<ul class="clues">' + c.clues.map(function (cl) {
          return '<li>' + esc(cl) + '</li>';
        }).join('') + '</ul>' +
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
      var env = r.env.map(function (e) {
        return '<li><b>' + esc(e.name) + '</b><span>' + esc(e.desc) + '</span></li>';
      }).join('');

      viewEl.innerHTML =
        '<section class="view-play">' +
          '<div class="hud">' +
            '<div><i>ROUND</i><b>' + g.round + '<u>/' + ROUNDS + '</u></b></div>' +
            '<div><i>칩</i><b>' + fmt(g.chips) + '</b></div>' +
            '<div><i>빚</i><b>' + fmt(g.debt) + '</b></div>' +
            '<div><i>순자산</i><b class="' + cls(net) + '">' + sign(net) + '</b></div>' +
          '</div>' +
          '<div class="panel">' +
            '<div class="panel-head"><h3>경기장 환경</h3><p>' + r.env.length + '개</p></div>' +
            '<ul class="env-list">' + env + '</ul>' +
            '<p class="env-tip"><b>대중은 명성과 전적만 본다.</b> 환경 상성은 절반만 읽고, ' +
              '나머지는 단서로 직접 찾아야 한다.</p>' +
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
          (r.interest ? '<div><span>이자 (' + rateText(g.difficulty) + ')</span><b class="neg">' + sign(-r.interest) + '</b></div>' : '') +
          '<div class="total"><span>보유 칩</span><b>' + fmt(g.chips) + '</b></div>' +
          '<div class="total"><span>빚</span><b>' + fmt(g.debt) + '</b></div>' +
        '</div>';

      var bankrupt = g.status !== 'playing';
      var lastRound = g.round >= ROUNDS;
      var nextLabel = bankrupt ? '최종 정산' : (lastRound ? '최종 정산' : '다음 라운드 (' + (g.round + 1) + '/' + ROUNDS + ')');

      var repay = '';
      if (!bankrupt && g.chips > 0 && g.debt > 0) {
        repay = '<div class="repay">' +
            '<input type="number" id="repay-amt" inputmode="numeric" min="0" max="' + g.chips + '" placeholder="상환할 칩">' +
            '<button type="button" data-repay="one">상환</button>' +
            '<button type="button" data-repay="all">전액</button>' +
          '</div>' +
          '<p class="note">지금 갚으면 다음 라운드 이자가 그만큼 줄어든다. ' +
            '보유 <b>' + fmt(g.chips) + '</b>칩 · 빚 <b>' + fmt(g.debt) + '</b>.</p>';
      }

      modalEl.innerHTML = '<div class="modal" role="dialog" aria-modal="true">' +
        '<p class="kicker">ROUND ' + g.round + ' / ' + ROUNDS + ' · 결과</p>' +
        '<h2>' + esc(winner.name) + ' 승 <small>×' + winner.odds.toFixed(2) + '</small></h2>' +
        '<p class="sub">' + esc(sub) + (bankrupt ? ' 칩이 바닥나 판이 끝났다.' : '') + '</p>' +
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
        ? '칩이 바닥났다. 빚만 남은 채 문이 닫혔다.'
        : '10라운드가 끝났다.';
      var rankLine;
      if (app.savedRank <= 0) rankLine = '';
      else if (scores.length <= 1) rankLine = '이 기기에 첫 기록으로 남았다.';
      else rankLine = '이 기기 기록 ' + scores.length + '건 중 ' + app.savedRank + '위다.';
      viewEl.innerHTML =
        '<section class="view-final">' +
          '<div class="verdict ' + (s.cleared ? 'is-clear' : 'is-fail') + '">' +
            '<p class="kicker">FINAL SETTLEMENT · ' + esc(getDifficulty(g.difficulty.id).label) + '</p>' +
            '<h2>' + (s.cleared ? '청산 성공' : '청산 실패') + '</h2>' +
            '<p class="sub">' + esc(reason) + '</p>' +
            '<div class="net"><i>순이익 · 칩 - 빚</i>' +
              '<b class="' + cls(s.profit) + '">' + sign(s.profit) + '</b></div>' +
          '</div>' +
          '<div class="panel">' +
            '<div class="panel-head"><h3>정산</h3><p>' + s.rounds + '라운드</p></div>' +
            '<div class="ledger">' +
              '<div><span>시작 칩</span><b>' + fmt(g.startChips) + '</b></div>' +
              '<div><span>최종 칩</span><b>' + fmt(g.chips) + '</b></div>' +
              '<div><span>남은 빚</span><b class="' + (g.debt ? 'neg' : 'zero') + '">' + fmt(g.debt) + '</b></div>' +
              '<div><span>총 이자</span><b>' + fmt(g.totalInterest) + '</b></div>' +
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
