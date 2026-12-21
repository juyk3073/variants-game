/* MIT BLACKJACK v12 — 결말 영상 4종(3컷 후일담 15초) + 백오프 원금 보존/미달 2분기
 * 단위 테스트 + 자산 메타데이터(ffprobe) + 정적 UI 검증
 * 실행: node tests/mit-blackjack-v12.test.js
 *
 *  · endingVideoFor(reason, bankroll, startBankroll) 분기
 *      goal → goal · broke → broke · leave → null
 *      backoff → bankroll >= startBankroll ? backoff_saved : backoff_work
 *      금액 미전달/비숫자 → backoff_saved (v11 호환 기본값)
 *  · endingCueIndex(t, video) — 영상별 cueTimes(0·5·10) 경계에서 정확히 컷 전환
 *  · 4종 영상: 720×1280 · 24fps · 15초 · h264 yuv420p · aac 48k stereo · faststart · ?v=12
 *  · script.js 모든 정산 경로(솔로·BP 실전·수동 이동 백오프·다시 보기)가 bankroll/startBankroll 전달
 */
'use strict';

var fs = require('fs');
var path = require('path');
var cp = require('child_process');
var MITB = require(path.join(__dirname, '..', 'docs', 'mit-blackjack', 'engine.js'));

var pass = 0, fail = 0, failures = [];
function ok(cond, label) {
  if (cond) pass++;
  else { fail++; failures.push(label); }
}
function eq(a, b, label) { ok(a === b, label + ' (기대 ' + b + ', 실제 ' + a + ')'); }

var BASE = path.join(__dirname, '..', 'docs', 'mit-blackjack');
var html = fs.readFileSync(path.join(BASE, 'index.html'), 'utf8');
var js = fs.readFileSync(path.join(BASE, 'script.js'), 'utf8');
var css = fs.readFileSync(path.join(BASE, 'style.css'), 'utf8');
var engineSrc = fs.readFileSync(path.join(BASE, 'engine.js'), 'utf8');

/* ── 1. ENDING_VIDEOS 4종 데이터 (최종 문구 정확 일치) ───────────── */
(function () {
  var keys = Object.keys(MITB.ENDING_VIDEOS).sort().join(',');
  eq(keys, 'backoff_saved,backoff_work,broke,goal', 'v12: ENDING_VIDEOS 4종 키');

  var expected = {
    goal: {
      label: '목표 달성', status: '팀 정산 · 영앤리치 캠퍼스',
      src: 'assets/ending-win.mp4?v=12', poster: 'assets/ending-win-poster.jpg?v=12',
      cues: [
        '목표 금액 달성. 팀원들과 웃으며 몫을 정산했다.',
        '그날 밤, 샴페인과 함께 지폐가 흩날리는 파티가 열렸다.',
        "다시 돌아온 캠퍼스. 이번엔 '영앤리치'로 학교를 다닌다."
      ]
    },
    backoff_saved: {
      label: '백오프 · 원금 보존', status: '원금 보존 · 학교 복귀',
      src: 'assets/ending-backoff-saved.mp4?v=12', poster: 'assets/ending-backoff-saved-poster.jpg?v=12',
      cues: [
        '카지노 블랙리스트에 얼굴이 올라갔다. 나만 팀에서 쫓겨났다.',
        '다행히 원금은 지켰다. 투자자들에게 돈을 그대로 돌려주었다.',
        '카지노를 떠나, 다시 학교로 돌아와 조용히 공부를 시작했다.'
      ]
    },
    backoff_work: {
      label: '백오프 · 원금 미달', status: '원금 미달 · 알바 엔딩',
      src: 'assets/ending-backoff-work.mp4?v=12', poster: 'assets/ending-backoff-work-poster.jpg?v=12',
      cues: [
        '카지노 블랙리스트에 올라, 팀에도 더는 낄 수 없었다.',
        '남은 돈은 원금에 한참 못 미쳤다.',
        '빈 원금을 채우기 위해, 오늘 밤도 앞치마를 매고 알바를 뛴다.'
      ]
    },
    broke: {
      label: '파산', status: '팀 붕괴 · 고향행',
      src: 'assets/ending-broke.mp4?v=12', poster: 'assets/ending-broke-poster.jpg?v=12',
      cues: [
        '모든 돈을 잃었다. 팀은 그날로 무너졌고, 투자자들은 등을 돌렸다.',
        '내 투자금도, 학비도, 기숙사비도 남지 않았다.',
        '빈 손으로 짐을 싸, 고향행 버스에 몸을 실었다.'
      ]
    }
  };

  Object.keys(expected).forEach(function (k) {
    var v = MITB.ENDING_VIDEOS[k], e = expected[k];
    ok(!!v, k + ': 영상 정의 존재');
    eq(v.key, k, k + ': key');
    eq(v.label, e.label, k + ': label');
    eq(v.status, e.status, k + ': 정산 상태 1줄');
    eq(v.src, e.src, k + ': 영상 경로 v=12');
    eq(v.poster, e.poster, k + ': 포스터 경로 v=12');
    ok(Array.isArray(v.cueTimes) && v.cueTimes.length === 3 && v.cueTimes[0] === 0 && v.cueTimes[1] === 5.0 && v.cueTimes[2] === 10.0, k + ': cueTimes [0, 5.0, 10.0]');
    ok(Array.isArray(v.cues) && v.cues.length === 3, k + ': 자막 3구간');
    for (var i = 0; i < 3; i++) eq(v.cues[i], e.cues[i], k + ': 자막 ' + (i + 1) + ' 문구');
  });
  /* 백오프 자막 1구간은 블랙리스트, 목표·파산 자막 1구간은 각 서사 시작을 명시 */
  ok(MITB.ENDING_VIDEOS.backoff_saved.cues[0].indexOf('블랙리스트') >= 0, 'backoff_saved 자막1: 블랙리스트 문구');
  ok(MITB.ENDING_VIDEOS.backoff_work.cues[0].indexOf('블랙리스트') >= 0, 'backoff_work 자막1: 블랙리스트 문구');
  ok(MITB.ENDING_VIDEOS.goal.cues[0].indexOf('목표 금액 달성') >= 0, 'goal 자막1: 팀 정산 시작');
  ok(MITB.ENDING_VIDEOS.goal.cues[1].indexOf('파티') >= 0, 'goal 자막2: 돈 뿌리는 파티');
  ok(MITB.ENDING_VIDEOS.goal.cues[2].indexOf('영앤리치') >= 0, 'goal 자막3: 영앤리치 캠퍼스');
  ok(MITB.ENDING_VIDEOS.broke.cues[0].indexOf('팀은 그날로 무너졌고') >= 0, 'broke 자막1: 팀 붕괴·투자자 이탈');
  ok(MITB.ENDING_VIDEOS.broke.cues[2].indexOf('고향행') >= 0, 'broke 자막3: 고향행 버스');
})();

/* ── 2. endingVideoFor 분기 — 백오프 원금 보존 vs 미달 ─────────── */
(function () {
  var V = MITB.ENDING_VIDEOS;
  var f = MITB.endingVideoFor;

  /* 기본 매핑 */
  eq(f('goal', 0, 20000), V.goal, 'goal → goal (금액 무관)');
  eq(f('goal'), V.goal, 'goal 단독 → goal');
  eq(f('broke', 0, 20000), V.broke, 'broke → broke');
  eq(f('broke'), V.broke, 'broke 단독 → broke');
  eq(f('leave', 30000, 20000), null, 'leave → 영상 없음');
  eq(f('', 30000, 20000), null, '빈 사유 → null');
  eq(f(null), null, 'null → null');
  eq(f(undefined), null, 'undefined → null');
  eq(f('nope', 1, 2), null, '알 수 없는 사유 → null');

  /* 백오프 2분기: bankroll >= startBankroll → 원금 보존(학교 복귀) */
  eq(f('backoff', 20000, 20000), V.backoff_saved, 'backoff: bankroll === startBankroll → 원금 보존');
  eq(f('backoff', 20001, 20000), V.backoff_saved, 'backoff: bankroll > startBankroll → 원금 보존');
  eq(f('backoff', 0, 0), V.backoff_saved, 'backoff: 0 === 0 → 원금 보존');
  eq(f('backoff', 25000.5, 20000), V.backoff_saved, 'backoff: 소수 금액 초과 → 원금 보존');
  eq(MITB.backoffVideoKey(20000, 20000), 'backoff_saved', 'backoffVideoKey: 동일 금액 → backoff_saved');
  eq(MITB.backoffVideoKey(21000, 20000), 'backoff_saved', 'backoffVideoKey: 초과 → backoff_saved');

  /* 백오프 2분기: bankroll < startBankroll → 원금 미달(알바 엔딩) */
  eq(f('backoff', 19999, 20000), V.backoff_work, 'backoff: bankroll < startBankroll → 원금 미달');
  eq(f('backoff', 19999.99, 20000), V.backoff_work, 'backoff: 1센트 미달도 원금 미달');
  eq(f('backoff', 0, 20000), V.backoff_work, 'backoff: 전액 손실 → 원금 미달');
  eq(MITB.backoffVideoKey(19999, 20000), 'backoff_work', 'backoffVideoKey: 미달 → backoff_work');
  eq(MITB.backoffVideoKey(0, 20000), 'backoff_work', 'backoffVideoKey: 0 → backoff_work');

  /* 숫자 문자열 허용 */
  eq(f('backoff', '25000', '20000'), V.backoff_saved, 'backoff: 문자열 금액 초과 → 원금 보존');
  eq(f('backoff', '19999', '20000'), V.backoff_work, 'backoff: 문자열 금액 미달 → 원금 미달');
  eq(f('backoff', '20000', '20000'), V.backoff_saved, 'backoff: 문자열 금액 동일 → 원금 보존');

  /* 금액 미전달·비숫자 → v11 호환 기본값 backoff_saved */
  eq(f('backoff'), V.backoff_saved, 'backoff(금액 없음) → 기본 backoff_saved');
  eq(f('backoff', undefined, undefined), V.backoff_saved, 'backoff(undefined) → 기본 backoff_saved');
  eq(f('backoff', 15000), V.backoff_saved, 'backoff(startBankroll 없음) → 기본 backoff_saved');
  eq(f('backoff', null, null), V.backoff_saved, 'backoff(null) → 기본 backoff_saved');
  eq(f('backoff', 'abc', 20000), V.backoff_saved, 'backoff(비숫자) → 기본 backoff_saved');
  eq(f('backoff', 15000, ''), V.backoff_saved, 'backoff(빈 시작금액) → 기본 backoff_saved');

  /* 사유를 직접 지정해도 동작 */
  eq(f('backoff_saved', 1000, 20000), V.backoff_saved, 'backoff_saved 직접 → 원금 보존');
  eq(f('backoff_work', 99999, 20000), V.backoff_work, 'backoff_work 직접 → 원금 미달');
})();

/* ── 3. endingCueIndex — 영상별 가변 구간(컷 전환 5·10초) ───────── */
(function () {
  var V = MITB.ENDING_VIDEOS;
  var idx = MITB.endingCueIndex;
  ['goal', 'backoff_saved', 'backoff_work', 'broke'].forEach(function (k) {
    var v = V[k];
    eq(idx(0, v), 0, k + ': 0.0초 = 1구간');
    eq(idx(2.5, v), 0, k + ': 2.5초 = 1구간');
    eq(idx(4.999, v), 0, k + ': 4.999초 = 1구간');
    eq(idx(5.0, v), 1, k + ': 5.0초 = 2구간 (컷1→2)');
    eq(idx(7.5, v), 1, k + ': 7.5초 = 2구간');
    eq(idx(9.999, v), 1, k + ': 9.999초 = 2구간');
    eq(idx(10.0, v), 2, k + ': 10.0초 = 3구간 (컷2→3)');
    eq(idx(12.5, v), 2, k + ': 12.5초 = 3구간');
    eq(idx(14.99, v), 2, k + ': 14.99초 = 3구간');
    eq(idx(20, v), 2, k + ': 20초(범위 밖) = 3구간 유지');
    eq(idx(-3, v), 0, k + ': 음수 = 1구간');
    eq(idx(NaN, v), 0, k + ': NaN = 1구간');
    eq(idx(undefined, v), 0, k + ': undefined = 1구간');
    eq(idx('5.1', v), 1, k + ': 문자열 5.1초 = 2구간');
  });

  /* v11 호환: 영상 인자 없음 / cueTimes 없는 2자막 영상 → 3.0초 경계 */
  eq(idx(2.99), 0, '기본(video 없음): 2.99초 = 1구간');
  eq(idx(3.0), 1, '기본(video 없음): 3.0초 = 2구간');
  eq(idx(6.04), 1, '기본(video 없음): 6.04초 = 2구간 유지');
  var legacy = { cues: ['a', 'b'] };
  eq(idx(2.9, legacy), 0, 'cueTimes 없는 2자막: 2.9초 = 1구간');
  eq(idx(3.1, legacy), 1, 'cueTimes 없는 2자막: 3.1초 = 2구간');
  eq(idx(9.9, legacy), 1, 'cueTimes 없는 2자막: 뒤로 넘어가도 2구간 유지');
  var custom = { cues: ['a', 'b'], cueTimes: [0, 6.0] };
  eq(idx(5.9, custom), 0, '커스텀 cueTimes: 5.9초 = 1구간');
  eq(idx(6.0, custom), 1, '커스텀 cueTimes: 6.0초 = 2구간');
})();

/* ── 4. 자산 파일 메타데이터 (ffprobe) ─────────────────────────── */
(function () {
  var assets = [
    ['ending-win.mp4', 'ending-win-poster.jpg'],
    ['ending-backoff-saved.mp4', 'ending-backoff-saved-poster.jpg'],
    ['ending-backoff-work.mp4', 'ending-backoff-work-poster.jpg'],
    ['ending-broke.mp4', 'ending-broke-poster.jpg']
  ];
  function probe(file, args) {
    try { return cp.execFileSync('ffprobe', ['-v', 'error'].concat(args, [file]), { encoding: 'utf8' }).trim(); }
    catch (e) { return ''; }
  }
  assets.forEach(function (pair) {
    var vp = path.join(BASE, 'assets', pair[0]);
    var pp = path.join(BASE, 'assets', pair[1]);
    ok(fs.existsSync(vp), pair[0] + ': 존재');
    ok(fs.existsSync(pp), pair[1] + ': 존재');
    if (fs.existsSync(vp)) {
      var buf = fs.readFileSync(vp);
      ok(buf.length > 2000000, pair[0] + ': 용량 > 2MB (' + buf.length + ')');
      eq(buf.slice(4, 8).toString('ascii'), 'ftyp', pair[0] + ': ftyp 헤더');
      ok(buf.indexOf('moov') >= 0 && buf.indexOf('moov') < buf.indexOf('mdat'), pair[0] + ': faststart(moov < mdat)');
      var v = probe(vp, ['-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,pix_fmt,r_frame_rate,nb_frames,duration', '-of', 'default=nw=1']).split('\n').join(' ');
      ok(v.indexOf('codec_name=h264') >= 0, pair[0] + ': h264');
      ok(v.indexOf('width=720') >= 0 && v.indexOf('height=1280') >= 0, pair[0] + ': 720×1280 세로');
      ok(v.indexOf('pix_fmt=yuv420p') >= 0, pair[0] + ': yuv420p');
      ok(v.indexOf('r_frame_rate=24/1') >= 0, pair[0] + ': 24fps');
      ok(v.indexOf('nb_frames=360') >= 0, pair[0] + ': 360프레임 = 15초');
      ok(/duration=15\.0+/.test(v), pair[0] + ': 영상 길이 15.0초');
      var a = probe(vp, ['-select_streams', 'a:0', '-show_entries', 'stream=codec_name,sample_rate,channels,duration', '-of', 'default=nw=1']).split('\n').join(' ');
      ok(a.indexOf('codec_name=aac') >= 0, pair[0] + ': AAC 오디오');
      ok(a.indexOf('sample_rate=48000') >= 0 && a.indexOf('channels=2') >= 0, pair[0] + ': 48kHz 스테레오');
    }
    if (fs.existsSync(pp)) {
      var jb = fs.readFileSync(pp);
      eq(jb.slice(0, 3).toString('hex'), 'ffd8ff', pair[1] + ': JPEG 매직');
      var p = probe(pp, ['-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'default=nw=1']);
      ok(p.indexOf('width=720') >= 0 && p.indexOf('height=1280') >= 0, pair[1] + ': 포스터 720×1280');
    }
  });
})();

/* ── 5. script.js 모든 정산·다시보기 경로가 금액 전달 ─────────────── */
(function () {
  /* startEnding 시그니처 + 금액 보완 + ending.info 저장 */
  ok(js.indexOf('function startEnding(reason, bankroll, startBankroll)') >= 0, 'script.js: startEnding(reason, bankroll, startBankroll)');
  ok(js.indexOf('var info = M.endingVideoFor(reason, bankroll, startBankroll);') >= 0, 'script.js: endingVideoFor 에 bankroll·startBankroll 전달');
  ok(js.indexOf('ending.info = info;') >= 0, 'script.js: 재생 중인 영상 정보(ending.info) 저장');
  ok(js.indexOf('ending.info = null;') >= 0, 'script.js: resetEnding 에서 ending.info 초기화');
  ok(js.indexOf('M.endingCueIndex(v.currentTime || 0, ending.info)') >= 0, 'script.js: cue 판정에 현재 영상 인자 전달');
  ok(js.indexOf("ov.setAttribute('data-video', info.key || reason)") >= 0, 'script.js: 오버레이 data-video 설정');
  ok(js.indexOf('var cueEls = $(\'endingCues\').querySelectorAll(\'.ending-cue\');') >= 0, 'script.js: 자막 요소 가변 주입');
  ok(js.indexOf('el.style.display = i < info.cues.length ? \'\' : \'none\';') >= 0, 'script.js: 남는 자막 요소 숨김');

  /* 솔로 settleView */
  var solo = js.slice(js.indexOf('function settleView()'), js.indexOf('function realSetup(decks)'));
  ok(solo.indexOf("startEnding(t.backedOff ? 'backoff' : t.goalReached ? 'goal' : 'broke', t.bankroll, t.startBankroll);") >= 0,
    '솔로 settleView: startEnding(사유, t.bankroll, t.startBankroll)');

  /* BP 실전 realSettleView */
  var real = js.slice(js.indexOf('function realSettleView(r, t)'), js.indexOf('/* ── v6: 빅 플레이어 편'));
  ok(real.indexOf("startEnding(t.backedOff ? 'backoff' : t.goalReached ? 'goal' : 'broke', t.bankroll, t.startBankroll);") >= 0,
    'BP realSettleView: startEnding(사유, t.bankroll, t.startBankroll)');

  /* 수동 이동 백오프 realNextSpotter */
  var hop = js.slice(js.indexOf('function realNextSpotter(reason)'), js.indexOf('function realLeaveTable()'));
  ok(hop.indexOf("if (!startEnding('backoff', G.table.bankroll, G.table.startBankroll)) showEnd();") >= 0,
    '수동 이동 백오프: startEnding(\'backoff\', G.table.bankroll, G.table.startBankroll)');

  /* 다시 보기 #endReplay */
  var replay = js.slice(js.indexOf("$('endReplay').addEventListener('click'"), js.indexOf('/* v11: 영상 로드 실패 시 에러 없이 즉시 기존 정산 화면으로 fallback */'));
  ok(replay.indexOf('startEnding(rec.reason, rec.finalBankroll, rec.startBankroll);') >= 0,
    '다시 보기: startEnding(rec.reason, rec.finalBankroll, rec.startBankroll)');

  /* showEnd: 다시 보기 가능 판정 + 백오프 1줄 상태 */
  var showEndBlock = js.slice(js.indexOf('function showEnd(reasonOverride)'), js.indexOf('function box(k, v, cls, wide)'));
  ok(showEndBlock.indexOf("M.endingVideoFor('backoff', rec.finalBankroll, rec.startBankroll)") >= 0,
    'showEnd: 백오프 상태를 원금 보존/미달로 판정');
  ok(showEndBlock.indexOf('outcomeText = bInfo ? (bInfo.status || bInfo.label) : \'\';') >= 0,
    'showEnd: 상태 문구 = 영상 status');
  ok(showEndBlock.indexOf("M.endingVideoFor(rec.reason, rec.finalBankroll, rec.startBankroll)") >= 0,
    'showEnd: 다시 보기 가능 여부도 원금 분기와 동일 판정');

  /* 카지노 떠나기(leave)는 영상 없음 유지 */
  var exitBlock = js.slice(js.indexOf('function handleCasinoExit()'), js.indexOf('function showEnd(reasonOverride)'));
  eq(exitBlock.indexOf('startEnding'), -1, '카지노 떠나기: startEnding 호출 없음');

  /* index.html v12 자산·구조 */
  ['style.css?v=12', 'engine.js?v=12', 'script.js?v=12', 'intro.mp4?v=12', 'intro-poster.jpg?v=12'].forEach(function (q) {
    ok(html.indexOf(q) >= 0, 'index.html: ' + q);
  });
  eq(html.indexOf('?v=11'), -1, 'index.html: ?v=11 잔존 없음');
  ok(html.indexOf('id="endingCue2"') >= 0 && html.indexOf('id="endOutcome"') >= 0, 'index.html: 3번째 자막 요소 · 백오프 상태 요소');
  eq(html.indexOf('ending-backoff.mp4'), -1, 'index.html: 구 v11 ending-backoff.mp4 참조 없음');
  eq(engineSrc.indexOf('ending-backoff.mp4'), -1, 'engine.js: 구 v11 ending-backoff.mp4 참조 없음');
  ok(engineSrc.indexOf('ending-backoff-saved.mp4?v=12') >= 0 && engineSrc.indexOf('ending-backoff-work.mp4?v=12') >= 0, 'engine.js: 백오프 2분기 영상 참조');
  ok(css.indexOf('.end-outcome {') >= 0, 'style.css: .end-outcome 스타일');
})();

/* ── 결과 ─────────────────────────────────────────── */
console.log('');
if (fail) {
  console.log('실패 ' + fail + '건:');
  failures.forEach(function (f) { console.log('  ✗ ' + f); });
}
console.log((fail ? 'FAIL' : 'ALL PASS') + ' — 통과 ' + pass + ' / 실패 ' + fail);
process.exit(fail ? 1 : 0);
