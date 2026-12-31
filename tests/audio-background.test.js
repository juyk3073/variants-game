/* 화면 꺼짐·앱 전환·백그라운드에서 게임 소리 자동 정지/복귀 — 정적 배선 검사
 * 실행: node tests/audio-background.test.js
 *
 *  대상: 제갈량(v14)·안개 체스(v7)·1인용 홀덤(v29)·MIT 블랙잭(v13)·펜토미노(v5)
 *  · visibilitychange·pagehide·blur → 일시정지 / pageshow·focus·visibilitychange(표시) → 재개
 *  · AudioContext suspend + 마스터 게인 0 · 재개 시 게인 복원 · 사용자 음소거 설정 불변
 *  · 소리가 없는 게임(육목·투기장 베터·나선 시뮬레이터)은 건드리지 않음
 */
'use strict';

var fs = require('fs');
var path = require('path');
var ROOT = path.join(__dirname, '..', 'docs');

var pass = 0, fail = 0, failures = [];
function ok(cond, label) {
  if (cond) pass++;
  else { fail++; failures.push(label); }
}
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }

function hasAll(src, needles, label) {
  needles.forEach(function (n) { ok(src.indexOf(n) >= 0, label + ': ' + n); });
}

function checkCommon(name, file, htmlFile, version) {
  var src = read(file);
  var html = read(htmlFile);
  hasAll(src, [
    'visibilitychange', 'pagehide', 'pageshow', 'blur', 'focus', 'suspend', 'resume'
  ], name);
  ok(html.indexOf('?v=' + version) >= 0, name + ' index.html ?v=' + version);
}

/* 제갈량 */
checkCommon('zhuge', 'zhuge/sound.js', 'zhuge/index.html', 14);
var zh = read('zhuge/sound.js');
hasAll(zh, [
  "root.document.addEventListener('visibilitychange', onVisibilityChange);",
  "root.addEventListener('pagehide', suspendAudio);",
  "root.addEventListener('pageshow'", "root.addEventListener('blur', suspendAudio);", "root.addEventListener('focus'",
  'master.gain.value = 0', 'master.gain.value = 1', 'master.gain.setValueAtTime(0, ctx.currentTime)', 'master.gain.setValueAtTime(1, ctx.currentTime)',
  'if (!ctx || !unlocked || !pageActive) return;', 'if (!settings.sfxOn || !pageActive) return;',
  'isPageActive: function () { return pageActive; }',
  'if (root.document && root.document.hidden) return;',
  'if (settings.bgmOn && currentTrack && unlocked && pageActive) startScheduler()',
  "root.addEventListener('pointerdown', unlock, true);",
  "case 'shieldHit':", "case 'maceHit':", "case 'spearHit':", "case 'merge':",
  "case 'fireShot':", "case 'fireIgnite':", "case 'fireCrackle':"
], 'zhuge');

/* 안개 체스 */
checkCommon('fog-chess', 'fog-chess/script.js', 'fog-chess/index.html', 7);
var fc = read('fog-chess/script.js');
hasAll(fc, [
  'document.addEventListener("visibilitychange"', 'if (document.hidden) suspendAudio(); else resumeAudio();',
  'window.addEventListener("pagehide", suspendAudio);', 'window.addEventListener("pageshow"',
  'window.addEventListener("blur", suspendAudio);', 'window.addEventListener("focus"',
  'audioMaster.gain.value = 0', 'audioMaster.gain.value = 0.5', 'audioMaster.gain.setValueAtTime(0, audioCtx.currentTime)',
  'if (!soundOn || !pageActive) return null;',
  'localStorage.setItem("fogChessSound"', 'pageActive: pageActive'
], 'fog-chess');

/* 1인용 홀덤 */
checkCommon('holdem-bettor', 'holdem-bettor/script.js', 'holdem-bettor/index.html', 29);
var hm = read('holdem-bettor/script.js');
hasAll(hm, [
  "document.addEventListener('visibilitychange', onVisibilityChange);",
  "window.addEventListener('pagehide', suspendAudio);", "window.addEventListener('pageshow'",
  "window.addEventListener('blur', suspendAudio);", "window.addEventListener('focus'",
  'sfxBus.gain.value = 0', 'sfxBus.gain.value = 0.9', 'bgmWasPlaying = !!(bgmEl && !bgmEl.paused);',
  "if (was && soundMode === 'on' && unlocked) startBgm();",
  "if (soundMode !== 'on' || !pageActive || !ensureCtx()) return;",
  "SOUND_KEY = 'holdemBettor.sound.v1'", 'saveSoundMode'
], 'holdem-bettor');
ok(!/pageActive[^\n]*saveSoundMode|saveSoundMode[^\n]*pageActive/.test(hm), 'holdem-bettor: 백그라운드 처리가 소리 설정을 저장하지 않음');

/* MIT 블랙잭 */
checkCommon('mit-blackjack', 'mit-blackjack/script.js', 'mit-blackjack/index.html', 13);
var mt = read('mit-blackjack/script.js');
hasAll(mt, [
  "document.addEventListener('visibilitychange', function () {",
  "window.addEventListener('pagehide', handleBackgroundPause);", "window.addEventListener('pageshow'",
  "window.addEventListener('blur', handleBackgroundPause);",
  "window.addEventListener('focus', function () { if (!document.hidden) handleBackgroundResume(); });",
  'this.master.gain.value = 0', 'this.master.gain.value = 0.7', 'this.bgmWasSuspended = this.bgmOn;',
  'if (was && settings.bgm && settings.sound && this.on) this.bgmStart();',
  'try { iv.pause(); } catch (e) {}', 'try { ev.pause(); } catch (e) {}',
  'if (iv && cinemaIsOpen() && !iv.ended) tryPlayIntro();',
  'if (ev && endingIsOpen() && ending.open && !ev.ended) tryPlayEnding();'
], 'mit-blackjack');
ok(!/handleBackgroundPause[^\n]*saveSettings|saveSettings[^\n]*handleBackgroundPause/.test(mt), 'mit-blackjack: 백그라운드 처리가 설정을 저장하지 않음');

/* 펜토미노 (v14 — 효과음 + BGM 스케줄러, 보드 3종) */
checkCommon('pentomino', 'pentomino/sound.js', 'pentomino/index.html', 18);
var pn = read('pentomino/sound.js');
hasAll(pn, [
  "root.document.addEventListener('visibilitychange', onVisibilityChange);",
  "root.addEventListener('pagehide', suspendAudio);", "root.addEventListener('pageshow'",
  "root.addEventListener('blur', suspendAudio);", "root.addEventListener('focus'",
  "root.addEventListener('pointerdown', unlock, true);", "root.addEventListener('keydown', unlock, true);",
  'master.gain.setValueAtTime(0, ctx.currentTime)', 'master.gain.setValueAtTime(1, ctx.currentTime)',
  'if (!sfxEnabled || !unlocked || !pageActive) return;', "if (ctx.state === 'running') ctx.suspend();",
  'isPageActive: function () { return pageActive; }', "if (root.document && root.document.hidden) return;",
  "'pentomino.sound.v1'", "'pentomino.sound.v2'",
  'select:', 'pick:', 'place:', 'invalid:', 'rotate:', 'flip:', 'undo:', 'hint:', 'drop:', 'clear:', 'remove:', 'overlap:', 'star:'
], 'pentomino');
/* BGM 자동 정지 배선: 백그라운드 진입 시 스케줄러 정지 + gain 0 + suspend, 복귀 시 켜 둔 경우에만 재시작 */
hasAll(pn, [
  'var BGM_BPM', 'BGM_MELODY', 'BGM_CHORDS', 'bgmPluck', 'bgmPad', 'scheduleBgmStep', 'scheduleBgm',
  'function startBgm', 'function stopBgm', 'if (bgmTimer) { root.clearInterval(bgmTimer); bgmTimer = null; }',
  'bgmTimer = root.setInterval(scheduleBgm, 100)',
  'if (!was && bgmEnabled && pageActive) startBgm();',
  'if (bgmEnabled && unlocked && pageActive) startBgm();',
  'if (!ctx || !bgmEnabled || !unlocked || !pageActive) return;',
  'if (sfxBus) sfxBus.gain.setValueAtTime(sfxEnabled ? 1 : 0, ctx.currentTime);',
  'if (bgmBus) bgmBus.gain.setValueAtTime(bgmEnabled ? 1 : 0, ctx.currentTime);',
  'isBgmRunning: isBgmRunning', 'isBgmOn: function', 'setBgm: setBgm', 'toggleBgm: toggleBgm'
], 'pentomino BGM');
ok(/function suspendAudio\(\) \{[\s\S]*?stopBgm\(\);[\s\S]*?master\.gain\.setValueAtTime\(0, ctx\.currentTime\);[\s\S]*?ctx\.suspend\(\);[\s\S]*?\}/.test(pn), 'pentomino: suspendAudio — BGM 스케줄러 정지 + master 0 + suspend');
ok(/function resumeAudio\(\) \{[\s\S]*?master\.gain\.setValueAtTime\(1, ctx\.currentTime\);[\s\S]*?if \(bgmEnabled && unlocked && pageActive\) startBgm\(\);[\s\S]*?\}/.test(pn), 'pentomino: resumeAudio — master 1 복원 + 켜 둔 BGM 이면 스케줄러 재시작');
ok(!/suspendAudio[^\n]*persist|pageActive[^\n]*persist\(/.test(pn), 'pentomino: 백그라운드 처리가 소리 설정을 저장하지 않음');
ok(!/localStorage[^\n]*(bgmTimer|pageActive)/.test(pn), 'pentomino: BGM 재생 상태를 저장하지 않음');
var pnHtml = read('pentomino/index.html');
hasAll(pnHtml, ['id="levelsSfx"', 'id="levelsBgm"', 'id="menuSfx"', 'id="menuBgm"', 'id="btnRemove"', 'id="btnCollection"', 'id="collectionSheet"', 'id="clearCollection"'], 'pentomino v5 UI');

/* 소리 없는 게임은 그대로 */
['index.html', 'script.js'].forEach(function (f) {
  ok(!/AudioContext|<audio|new Audio\(/.test(read(f)), 'docs/' + f + ': 오디오 없음(변경 대상 아님)');
});
ok(!/AudioContext|<audio|new Audio\(/.test(read('arena-bettor/script.js')), 'arena-bettor: 오디오 없음(변경 대상 아님)');
ok(!/AudioContext|<audio|new Audio\(/.test(read('spiral-sim/index.html')), 'spiral-sim: 오디오 없음(변경 대상 아님)');
ok(read('arena-bettor/index.html').indexOf('?v=8') >= 0, 'arena-bettor: 캐시 v=8 유지(미변경)');

if (fail) {
  console.log('\nFAILURES:');
  failures.forEach(function (f) { console.log('  - ' + f); });
}
console.log('\n' + (fail ? 'FAIL' : 'ALL PASS') + ' — 통과 ' + pass + ' / 실패 ' + fail);
process.exit(fail ? 1 : 0);
