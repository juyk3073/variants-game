/* MIT BLACKJACK v11 — 결말 영상 3종 (목표 달성 · 백오프 · 파산) 연동
 * 단위 테스트 + 정적 UI 검증
 * 실행: node tests/mit-blackjack-v11.test.js
 *
 *  · 엔진 ENDING_VIDEOS: goal(ending-win) · backoff(ending-backoff) · broke(ending-broke) · leave 없음
 *  · 2구간 한글 자막 (0~3.0초 / 3.0~6.0초) 정확한 문구 · endingCueIndex 경계
 *  · 영상·포스터 파일 존재 · ?v=11 캐시 쿼리 통일 · mp4 faststart(moov < mdat)
 *  · 기록 1회 저장: recordSession 중복 호출해도 mitb.records.v1 에 1건만 (vm 실행)
 *  · fallback(오류 → 즉시 정산) · 정산 연동(다시 보기 버튼 · 스킵/종료 → showEnd) · BP 연습 제외
 */
'use strict';

var fs = require('fs');
var path = require('path');
var vm = require('vm');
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

/* ── 1. 3종 결말 영상 매핑 ─────────────────────────────── */
(function () {
  eq(typeof MITB.ENDING_VIDEOS, 'object', '엔진: ENDING_VIDEOS 객체');
  eq(typeof MITB.endingVideoFor, 'function', '엔진: endingVideoFor 함수');
  eq(typeof MITB.endingCueIndex, 'function', '엔진: endingCueIndex 함수');
  eq(MITB.ENDING_CUE_SPLIT, 3.0, '엔진: 자막 전환 시각 3.0초');

  var keys = Object.keys(MITB.ENDING_VIDEOS).sort().join(',');
  eq(keys, 'backoff,broke,goal', '엔진: 결말 영상 3종 키 (goal·backoff·broke)');

  var expected = {
    goal: { src: 'assets/ending-win.mp4?v=11', poster: 'assets/ending-win-poster.jpg?v=11', label: '목표 달성',
      cues: ['목표 금액 달성 — 카지노는 끝내 눈치채지 못했다.', '가방을 챙겨, 조용히 라스베이거스를 빠져나왔다.'] },
    backoff: { src: 'assets/ending-backoff.mp4?v=11', poster: 'assets/ending-backoff-poster.jpg?v=11', label: '백오프',
      cues: ['피트보스가 어깨에 손을 얹었다. 너무 눈에 띄었다.', '이 카지노의 출입은 오늘로 끝이다.'] },
    broke: { src: 'assets/ending-broke.mp4?v=11', poster: 'assets/ending-broke-poster.jpg?v=11', label: '파산',
      cues: ['마지막 칩마저 테이블 건너편으로 사라졌다.', '새벽의 스트립, 다음 기회를 기약하며 돌아섰다.'] }
  };

  Object.keys(expected).forEach(function (r) {
    var got = MITB.endingVideoFor(r);
    var exp = expected[r];
    ok(!!got, r + ': 매핑 존재');
    eq(got.src, exp.src, r + ': 영상 경로 + 캐시 v=11');
    eq(got.poster, exp.poster, r + ': 포스터 경로 + 캐시 v=11');
    eq(got.label, exp.label, r + ': 라벨');
    ok(Array.isArray(got.cues) && got.cues.length === 2, r + ': 자막 2구간');
    eq(got.cues[0], exp.cues[0], r + ': 0~3.0초 자막');
    eq(got.cues[1], exp.cues[1], r + ': 3.0~6.0초 자막');
    ok(got.cues[0] !== got.cues[1], r + ': 자막 2구간 서로 다름');
    ok(got.src.indexOf('?v=11') >= 0 && got.poster.indexOf('?v=11') >= 0, r + ': 에셋 캐시 쿼리 v=11');
    ok(fs.existsSync(path.join(BASE, got.src.replace(/\?.*$/, ''))), r + ': 영상 파일 존재');
    ok(fs.existsSync(path.join(BASE, got.poster.replace(/\?.*$/, ''))), r + ': 포스터 파일 존재');
  });

  /* 직접 퇴장(leave)·알 수 없는 사유·빈 값 → 영상 없음 */
  eq(MITB.endingVideoFor('leave'), null, 'leave(카지노 떠나기): 영상 없음');
  eq(MITB.endingVideoFor(''), null, '빈 사유: 영상 없음');
  eq(MITB.endingVideoFor(undefined), null, 'undefined: 영상 없음');
  eq(MITB.endingVideoFor('nope'), null, '알 수 없는 사유: 영상 없음');

  /* 2구간 자막 판정 경계: 0~3.0초=0, 3.0~6.0초=1 */
  eq(MITB.endingCueIndex(0), 0, '자막: 0.0초 = 1번째 구간');
  eq(MITB.endingCueIndex(1.5), 0, '자막: 1.5초 = 1번째 구간');
  eq(MITB.endingCueIndex(2.99), 0, '자막: 2.99초 = 1번째 구간');
  eq(MITB.endingCueIndex(3.0), 1, '자막: 3.0초 = 2번째 구간');
  eq(MITB.endingCueIndex(4.5), 1, '자막: 4.5초 = 2번째 구간');
  eq(MITB.endingCueIndex(6.04), 1, '자막: 6.04초 = 2번째 구간');
  eq(MITB.endingCueIndex(NaN), 0, '자막: NaN = 1번째 구간');
})();

/* ── 2. 영상·포스터 파일 (720×1280 · 6초 · faststart · JPEG) ── */
(function () {
  var files = {
    goal: ['ending-win.mp4', 'ending-win-poster.jpg'],
    backoff: ['ending-backoff.mp4', 'ending-backoff-poster.jpg'],
    broke: ['ending-broke.mp4', 'ending-broke-poster.jpg']
  };
  Object.keys(files).forEach(function (r) {
    var vp = path.join(BASE, 'assets', files[r][0]);
    var pp = path.join(BASE, 'assets', files[r][1]);
    ok(fs.existsSync(vp), r + ': mp4 존재');
    ok(fs.existsSync(pp), r + ': poster 존재');
    if (fs.existsSync(vp)) {
      var buf = fs.readFileSync(vp);
      ok(buf.length > 1000000, r + ': mp4 용량 > 1MB (' + buf.length + ')');
      eq(buf.slice(4, 8).toString('ascii'), 'ftyp', r + ': mp4 ftyp 헤더');
      var moov = buf.indexOf('moov');
      var mdat = buf.indexOf('mdat');
      ok(moov >= 0 && mdat >= 0 && moov < mdat, r + ': faststart (moov가 mdat 앞)');
    }
    if (fs.existsSync(pp)) {
      var jb = fs.readFileSync(pp);
      eq(jb.slice(0, 3).toString('hex'), 'ffd8ff', r + ': poster JPEG 매직');
      ok(jb.length > 10000, r + ': poster 크기 > 10KB (' + jb.length + ')');
    }
  });
})();

/* ── 3. 기록 1회 저장 — script.js recordSession 을 실제로 실행 (vm) ── */
(function () {
  ok(js.indexOf('if (G.sessionRecord) return G.sessionRecord;') >= 0, 'script.js: recordSession 세션 가드');
  ok(js.indexOf("var RECORDS_STORE = 'mitb.records.v1'") >= 0, 'script.js: 기록 저장소 mitb.records.v1 유지');

  var start = js.indexOf('function loadRecords()');
  var end = js.indexOf('/* 카지노 떠나기:');
  ok(start >= 0 && end > start, 'script.js: 기록 함수 블록 추출 가능');
  var block = js.slice(start, end);

  var store = {};
  var sandbox = {
    M: MITB,
    RECORDS_STORE: 'mitb.records.v1',
    G: {
      mode: 'real', decks: 6, peakHeat: 0, sessionRecord: null,
      table: {
        startBankroll: 20000, goal: 40000, bankroll: 40000, rounds: 12,
        heat: 37, backedOff: false, goalReached: true, bankrupt: false
      }
    },
    localStorage: {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function (k, v) { store[k] = String(v); }
    }
  };
  vm.runInNewContext(block, sandbox);
  eq(typeof sandbox.recordSession, 'function', 'vm: recordSession 추출 실행');

  var a = sandbox.recordSession('goal');
  var b = sandbox.recordSession('goal');
  sandbox.recordSession('goal');
  var saved = JSON.parse(store['mitb.records.v1']);
  eq(saved.length, 1, '기록 1회 저장: 목표 달성 후 여러 번 불러도 mitb.records.v1 1건');
  ok(a === b && a === sandbox.G.sessionRecord, '기록 1회 저장: 같은 세션 레코드 객체 반환');
  eq(saved[0].reason, 'goal', '기록 reason goal');
  eq(saved[0].goal, 40000, '기록 goal $40,000');
  eq(saved[0].finalBankroll, 40000, '기록 finalBankroll $40,000');

  /* 새 세션(가드 초기화)에서 백오프 → 두 번째 세션 1건 추가 */
  sandbox.G.sessionRecord = null;
  sandbox.G.table = {
    startBankroll: 20000, goal: 50000, bankroll: 20000, rounds: 3,
    heat: 100, backedOff: true, goalReached: false, bankrupt: false
  };
  sandbox.G.decks = 8;
  sandbox.recordSession('backoff');
  sandbox.recordSession('backoff');
  saved = JSON.parse(store['mitb.records.v1']);
  eq(saved.length, 2, '기록 1회 저장: 새 세션 백오프도 정확히 1건 추가');
  eq(saved[1].reason, 'backoff', '기록 reason backoff');
  eq(saved[1].goal, 50000, '기록 goal $50,000');
  eq(saved[1].peakHeat, 100, '기록 peakHeat 100');

  /* 결말 영상 시작·종료·건너뛰기 함수는 recordSession 을 다시 부르지 않는다 */
  var se = js.slice(js.indexOf('function startEnding(reason)'), js.indexOf('function closeEndingAndShowSettlement(instant)'));
  ok(se.length > 100, 'script.js: startEnding 블록 추출');
  eq(se.indexOf('recordSession('), -1, 'startEnding 은 기록을 다시 저장하지 않음');
  var ce = js.slice(js.indexOf('function closeEndingAndShowSettlement(instant)'), js.indexOf('/* ── 이벤트 연결'));
  ok(ce.indexOf('showEnd(') >= 0, 'closeEndingAndShowSettlement → showEnd(정산) 전환');
  eq(ce.indexOf('recordSession('), -1, 'closeEndingAndShowSettlement 는 기록을 다시 저장하지 않음');
})();

/* ── 4. 정적 UI · 연동 검증 ────────────────────────────── */
(function () {
  /* 캐시 쿼리 v=11 통일 */
  ['style.css?v=11', 'engine.js?v=11', 'script.js?v=11', 'intro.mp4?v=11', 'intro-poster.jpg?v=11'].forEach(function (q) {
    ok(html.indexOf(q) >= 0, 'index.html: ' + q);
  });
  eq(html.indexOf('?v=10'), -1, 'index.html: v=10 캐시 쿼리 없음');
  eq(html.indexOf('?v=9'), -1, 'index.html: v=9 캐시 쿼리 없음');

  /* 결말 오버레이 DOM */
  ok(html.indexOf('id="endingOverlay"') >= 0, 'index.html: #endingOverlay 존재');
  ok(/id="endingVideo"[^>]*playsinline[^>]*muted/.test(html), 'index.html: #endingVideo muted playsinline 자동재생');
  ok(html.indexOf('id="endingPause"') >= 0 && html.indexOf('>일시정지<') >= 0, 'index.html: 일시정지/재생 버튼');
  ok(html.indexOf('id="endingSound"') >= 0 && html.indexOf('>소리 켜기<') >= 0, 'index.html: 소리 켜기/끄기 버튼');
  ok(html.indexOf('id="endingSkip"') >= 0 && html.indexOf('건너뛰기 → 정산') >= 0, 'index.html: 건너뛰기 → 정산 버튼');
  ok(html.indexOf('id="endingCues"') >= 0 && html.indexOf('id="endingCue0"') >= 0 && html.indexOf('id="endingCue1"') >= 0, 'index.html: 2구간 자막 오버레이 요소');
  ok(html.indexOf('id="endReplay"') >= 0 && html.indexOf('>결말 영상 다시 보기<') >= 0, 'index.html: 정산 화면 결말 영상 다시 보기 버튼');
  ok(/id="endOverlay"[\s\S]*id="endReplay"[\s\S]*id="endHome"[\s\S]*id="endAgain"/.test(html), 'index.html: 다시 보기 버튼은 정산 화면 안에 위치');
  ok(/id="endingOverlay"[\s\S]*id="endingVideo"[\s\S]*id="endingSkip"[\s\S]*id="endingCues"/.test(html), 'index.html: 결말 오버레이 구조');
  ok(html.indexOf('id="endingOverlay"') > html.indexOf('id="endOverlay"'), 'index.html: 결말 오버레이가 정산 화면 뒤(위 z 순서)');

  /* script.js: 재생·컨트롤·정산 연동 */
  ok(js.indexOf('M.endingVideoFor(reason)') >= 0 || js.indexOf('M.endingVideoFor(rec.reason)') >= 0, 'script.js: 엔진 endingVideoFor 사용');
  ok(js.indexOf('M.endingCueIndex(v.currentTime || 0)') >= 0, 'script.js: endingCueIndex 로 자막 전환');
  ok(js.indexOf("$('endingCue0').textContent = info.cues[0]") >= 0 && js.indexOf("$('endingCue1').textContent = info.cues[1]") >= 0, 'script.js: 결말 자막 2구간 주입');
  ok(js.indexOf('function setEndingSoundLabel()') >= 0 && js.indexOf("b.textContent = muted ? '소리 켜기' : '소리 끄기'") >= 0, 'script.js: 소리 켜기/끄기 라벨');
  ok(js.indexOf('function toggleEndingPause()') >= 0 && js.indexOf('function toggleEndingSound()') >= 0, 'script.js: 일시정지/재생 · 소리 토글');
  ok(js.indexOf("$('endingSkip').addEventListener('click'") >= 0, 'script.js: 건너뛰기 클릭 연결');
  ok(js.indexOf("$('endingSkip').addEventListener('click', function () { Snd.chip(); closeEndingAndShowSettlement(false); });") >= 0, 'script.js: 건너뛰기 → 정산 전환');
  ok(js.indexOf("$('endReplay').addEventListener('click'") >= 0 && js.indexOf('startEnding(rec.reason)') >= 0, 'script.js: 결말 영상 다시 보기 → 재생');
  ok(js.indexOf('v.addEventListener(\'ended\'') >= 0 && js.indexOf('closeEndingAndShowSettlement(false);') >= 0, 'script.js: 영상 종료 → 정산 전환');
  ok(js.indexOf('/* v11: 영상 로드 실패 시 에러 없이 즉시 기존 정산 화면으로 fallback */') >= 0 &&
     js.indexOf("v.addEventListener('error', function () {\n        if (endingIsOpen() && ending.open) closeEndingAndShowSettlement(true);") >= 0, 'script.js: 로드 실패 → 즉시 정산 fallback (instant)');
  ok(js.indexOf('function resetEnding()') >= 0 && js.indexOf('resetEnding();') >= 0, 'script.js: 모드 선택/새 게임 시 결말 상태 초기화');
  ok(js.indexOf('v.muted = true;') >= 0 && js.indexOf('tryPlayEnding()') >= 0, 'script.js: muted 자동재생 우선');

  /* showEnd: 다시 보기 버튼 노출 조건 */
  ok(js.indexOf('M.endingVideoFor(rec.reason)') >= 0 && js.indexOf("replayBtn.style.display = canReplay ? '' : 'none'") >= 0, 'script.js: 정산 화면 다시 보기 버튼 노출/숨김');
  ok(js.indexOf("replayBtn.textContent = '결말 영상 다시 보기'") >= 0, 'script.js: 다시 보기 버튼 문구');

  /* 적용 대상: BP 실전 goal/backoff/broke + 솔로 backoff/broke */
  var realSettle = js.slice(js.indexOf('function realSettleView(r, t)'), js.indexOf('/* ── v6: 빅 플레이어 편'));
  ok(realSettle.indexOf('recordSession(t.backedOff ? \'backoff\' : t.goalReached ? \'goal\' : \'broke\');') >= 0,
    'BP 실전: 목표 달성·백오프·파산 시 기록 저장 (v8 호환)');
  ok(realSettle.indexOf('startEnding(t.backedOff ? \'backoff\' : t.goalReached ? \'goal\' : \'broke\');') >= 0,
    'BP 실전: 목표 달성·백오프·파산 시 결말 영상 시작');

  var hop = js.slice(js.indexOf('function realNextSpotter(reason)'), js.indexOf('function realLeaveTable()'));
  ok(hop.indexOf("if (!startEnding('backoff')) showEnd();") >= 0, 'BP 실전: 잦은 이동 백오프 → 결말 영상(실패 시 정산)');

  var soloSettle = js.slice(js.indexOf('function settleView()'), js.indexOf('function realSetup(decks)'));
  ok(soloSettle.indexOf('startEnding(t.backedOff ? \'backoff\' : t.goalReached ? \'goal\' : \'broke\');') >= 0,
    '솔로 플레이: 백오프·파산 결말 영상 재생');
  ok(js.indexOf("if (G.mode !== 'real' && G.mode !== 'solo') return false;") >= 0, 'startEnding: BP 연습은 영상 재생 제외');

  var exitBlock = js.slice(js.indexOf('function handleCasinoExit()'), js.indexOf('function showEnd(reasonOverride)'));
  eq(exitBlock.indexOf('startEnding'), -1, '카지노 떠나기(직접 퇴장): 결말 영상 없이 기존 정산 화면');

  /* 기존 기능 보존 */
  ok(js.indexOf('goal: M.bpGoalForDecks(decks)') >= 0 && html.indexOf('목표 $30,000') >= 0, '보존: v10 난이도별 목표');
  ok(html.indexOf('data-mode="solo"') >= 0 && js.indexOf('goal: Infinity') >= 0, '보존: 솔로 플레이 무제한');
  ok(MITB.HOP_BASE_0_1 === 4, '보존: v9 이동 감시 +4%');
  ok(html.indexOf('id="cinemaOverlay"') >= 0 && html.indexOf('id="introVideo"') >= 0, '보존: 오프닝 영상/나레이션');
  ok(js.indexOf('data-act="bptable"') >= 0 && js.indexOf('data-act="leave"') >= 0, '보존: 연습 BP 하단 바 · 실전 테이블 빠지기 유지');
  ok(js.indexOf('일단 방치') === -1, '보존: 일단 방치 표기 없음');

  /* CSS */
  ok(css.indexOf('.ending.show { animation: endingIn') >= 0, 'CSS: 결말 오버레이 부드러운 페이드 인');
  ok(css.indexOf('.ending.show.closing') >= 0, 'CSS: 결말 오버레이 페이드 아웃 전환');
  ok(css.indexOf('.ending-cue {') >= 0 && css.indexOf('.ending-cue.on {') >= 0, 'CSS: 2구간 자막 오버레이 스타일');
  ok(css.indexOf('.end-replay {') >= 0, 'CSS: 정산 화면 다시 보기 버튼 스타일');
  ok(css.indexOf('font-family: var(--serif)') >= 0, 'CSS: 세리프(영화 엔딩 톤) 자막');
})();

/* ── 결과 ─────────────────────────────────────────── */
console.log('');
if (fail) {
  console.log('실패 ' + fail + '건:');
  failures.forEach(function (f) { console.log('  ✗ ' + f); });
}
console.log((fail ? 'FAIL' : 'ALL PASS') + ' — 통과 ' + pass + ' / 실패 ' + fail);
process.exit(fail ? 1 : 0);
