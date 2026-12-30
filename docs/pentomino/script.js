/* 펜토미노 — script.js · 화면·입력·상태·저장 (v12)
 *  · v12: '풀 수 있나?' 횟수 제한 해제 — 일단 무제한(버튼 라벨 '(3)' 카운터 제거 · 차감 없음 · 노드 상한 80,000 안전장치 유지)
 *      흑백 뱃지 잘림 수정 — 뱃지 z-index 를 후보 칸(.cand-cell) 위로 올리고 보드 좌우·상하 경계 안으로 클램핑(clampParityBadges)
 *  · v11 보조기능 5종 — 보드 아래 보조 바(흑백 · 후보 · 자리수 · 풀 수 있나? · ? 찍기/복귀/지우기):
 *      흑백: 체커판 (r+c)%2 + 막힌 빈칸 구역별 흑·백 수 뱃지 · 불가능 ⚠️ · X 필수 강조 (E.checkerboardParity)
 *      후보: 연결선 그룹 병합 후 후보 3개 이하 그룹만 알파벳 표시 (1개 강조 · 0개 빨간 ✕) (E.connectionCandidates)
 *      자리수: 트레이 남은 조각마다 놓을 수 있는 자리 수 배지 (0 빨강 · 1 강조) (E.piecePlacementCounts)
 *      풀 수 있나?: 노드 상한 백트래킹으로 풀 수 있는지만 응답 (해답 비공개 · 횟수 제한 없음) (E.canSolve)
 *      ? 찍기: 현재 placements·trayO 를 퍼즐별로 localStorage 에 찍어 두고 복귀로 한 번에 복원
 *      모든 계산은 고정 조각 + 바닥에 정상적으로 놓인 조각만 점유로 센다(얹힌 floating 조각은 제외 + 안내).
 *  · v10 보드 3종: `?board=6x10`(클래식) · `?board=5x12`(세로 5열×12행) · `?board=8x8h`(8×8 가운데 2×2 구멍).
 *          레벨 화면 위쪽 탭(.board-tab) 한 번으로 보드 전환 — URL(board 쿼리)도 함께 바뀌고 새로고침·직통 링크가 그대로 재현된다.
 *          보드마다 해답 모음(PENTOMINO_SOLUTIONS · _5X12 · _8X8H) · 컬렉션 총계(2,339 / 1,010 / 65) ·
 *          저장 키(pentomino.save.v1 그대로가 6×10, 5×12·8×8h 는 pentomino.save.v1.5x12 · pentomino.save.v1.8x8h)가 따로다.
 *          기존 6×10 저장(pentomino.save.v1)은 손대지 않고 100% 호환된다.
 *          8×8h 중앙 구멍 4칸(.hole-cell)은 어둡게 표시되고 히트 테스트(pickPieceAtCell)가 항상 null · 배치·클리어 제외.
 *  · v7 Lv.1 인터랙티브 튜토리얼: Lv.1 에서만 상단 컴팩트 배너(보드를 가리지 않는 흐름 안) —
 *          ① 조각 탭 선택 → ② 재탭 회전 → ③ 좌우 스와이프(또는 뒤집기 버튼) 뒤집기 → ④ 끌어서 빈칸에 완성.
 *          실제 행동을 감지해 자동으로 다음 단계로 넘어가고, 작은 '다음' 버튼으로도 넘길 수 있다.
 *          대상 조각에 은은한 하이라이트 펄스(tut-target, 조작 락 없음) · 고정 조각 위에 얹히면 힌트 한 줄.
 *          × 로 닫아도 상단 ? 버튼(또는 Lv.1 재진입)으로 다시 보기. Lv.2~12 에서는 절대 뜨지 않는다.
 *  · v7 퍼즐 진행: 플레이 중 수동 '다른 퍼즐' 건너뛰기 버튼·메뉴 항목 제거 — 퍼즐을 풀어야만 onClear 가 nextPuzzleIds[level] 을 전진시키고,
 *          클리어 화면의 '다음 퍼즐' 은 그 자동 전진된 새 퍼즐을 바로 연다(레벨 목록 버튼만 함께).
 *  · v7 Lv.12 컬렉션: 이전 명칭을 '컬렉션' 으로 통일. 발견 순서(#N) · 등록 날짜(lv12Meta, YYYY-MM-DD)를 lv12Solutions 와 함께 저장(하위 호환).
 *          진행률 바(N / 2,339 · X.X%) · 썸네일 탭 → 큰 6×10 확대 보기 · 레벨 선택 화면에서도 '컬렉션 (N / 2,339)' 버튼으로 진입.
 *  · 레벨 선택(12개) → 퍼즐 화면(보드 6×10 + 컨트롤 5개 + 트레이)
 *  · v6 히트 테스트: 보드 위 조각은 DOM pointer-events: none — 보드 전체 pointerdown 좌표 (clientX, clientY)를
 *          boardCellFromPoint 로 (col,row) 로 바꿔 hitTestBoardPiece → engine.pickPieceAtCell(정확한 5칸 점유 셀 판정).
 *          조각 svg/div 의 직사각형 바운딩 박스(빈 모서리·scale 확대 영역)는 더 이상 클릭/터치를 가로채지 않는다.
 *          우선순위: floating(위 층) → placed(바닥) → null(빈칸·고정 빗금·보드 밖). 트레이 조각도 실제 점유 칸 판정.
 *  · v6 선택 기반 조작: 드래그(이동)는 이미 selected 된 조각 위에서 시작한 터치에서만 허용.
 *          선택되지 않은 조각(또는 빈 곳) 위에서 좌우 스와이프(|Δx|≥48px, |Δx|>|Δy|×1.4) → 그 조각은 건드리지 않고
 *          현재 선택된 조각만 좌우 뒤집기. 짧은 탭(이동 < 10px) → 그 조각으로 선택 전환(회전 없음).
 *          선택된 조각을 다시 탭 → 90° 회전, 선택된 조각을 끌면 이동(보드↔트레이).
 *          (v5 이전: 선택 안 된 조각도 누르면 바로 집혀 드래그되면서 스와이프 뒤집기 시 다른 조각이 꺼내지던 버그 수정)
 *  · v5 위에 얹기: 보드 안 어디에 놓아도 트레이로 돌아가지 않는다(engine.placeAny).
 *          고정 조각·다른 조각과 겹치면 위 층(floating)에 얹히고(z-index·입체 그림자·scale 1.04·밝은 테두리),
 *          겹침이 없으면 바닥(placed)에 쏙 들어간다. 얹힌 조각은 항상 먼저 집힌다(DOM 뒤·z-index 높음).
 *          클리어는 12조각 모두 placed(floating 0 + 겹침 0칸)로 60칸을 정확히 덮을 때만(engine.isComplete).
 *  · v5 탭/스와이프: 한 번 탭 = 선택만(회전 안 함). 선택된 조각을 한 번 더 탭 = 시계 90° 회전(180ms).
 *          선택된 상태로 조각이 아닌 화면 빈 곳을 왼쪽↔오른쪽으로 쓱(|Δx| ≥ 48px, |Δx| > |Δy|·1.4) = 좌우 뒤집기(양방향).
 *          드래그 시작 시 자동 선택. 보드 조각을 회전·뒤집어 겹치면 자동으로 floating 으로 올라가고, 겹침이 없어지면 내려앉는다.
 *  · v5 별: 레벨별 누적 기준(engine.starsForLevel) — Lv.1 튜토리얼 1회 ★★★, 2~3 1·2·3회, 4~6 1·3·5회, 7~9 1·5·10회, 10~11 1·10·20회.
 *          Lv.12 컬렉션: 4대칭 정규화 키(canonicalKeyFromPlacements)를 save.lv12Solutions 에 영구 저장,
 *          고유 모양 2,339개 중 N개(★1 · ★★10 · ★★★50). 상단 컬렉션 버튼에서 미니 썸네일 그리드로 본다.
 *  · 저장(localStorage 'pentomino.save.v1'): 클리어 여부 · 누적 클리어 횟수 · 레벨별 최고 시간 · 레벨별 퍼즐 번호 · lv12Solutions[]
 *  · 향후 온라인 1:1 스피드 대결 연동을 위해 window.PentominoGame.getState() 로
 *    { level, puzzleId, placedCount, totalToPlace, placements, floating, selected, lv12Count, starThreshold, stars ... } 를 읽을 수 있다.
 */
(function () {
  'use strict';

  var E = window.PentominoEngine;
  var Snd = window.PentominoSound;

  var SAVE_KEY = 'pentomino.save.v1';
  /* v10: 보드 3종 URL 라우팅 (?board=6x10 | 5x12 | 8x8h) — 보드마다 해답 모음·저장 키·컬렉션 총계가 따로다. */
  var BOARD_BANK_VARS = { '6x10': 'PENTOMINO_SOLUTIONS', '5x12': 'PENTOMINO_SOLUTIONS_5X12', '8x8h': 'PENTOMINO_SOLUTIONS_8X8H' };
  function boardFromUrl() {
    try {
      var q = new URLSearchParams(window.location.search);
      var n = E.normalizeBoardId(q.get('board'));
      if (n) return n;
    } catch (e) {}
    return '6x10';
  }
  function bankForBoard(id) { return window[BOARD_BANK_VARS[id]] || window.PENTOMINO_SOLUTIONS; }
  function saveKeyFor(id) { return id === '6x10' ? SAVE_KEY : SAVE_KEY + '.' + id; }
  var boardId = boardFromUrl();
  E.setActiveBoard(boardId);
  var B = E.getBoard(boardId);
  var SOL = bankForBoard(boardId);
  var activeSaveKey = saveKeyFor(boardId);
  var TAP_DIST = 7;          // 선택된 조각 드래그 시작 최소 이동 px
  var TAP_MAX_DIST = 10;     // v6: 짧은 탭(선택 전환)으로 인정하는 최대 이동 px — 이보다 움직이면 선택 안 바뀜
  var DRAG_LIFT_RATIO = 1.15;
  var ANIM_MS = 180;         // 회전·뒤집기 전환 시간 (CSS cubic-bezier(0.22, 1, 0.36, 1))
  var ANIM_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
  var SWIPE_MIN_X = 48;      // 좌우(좌→우·우→좌) 스와이프 뒤집기 최소 가로 이동 px (|dx| ≥ 48)
  var SWIPE_SLOPE = 1.4;     // 가로 이동이 세로 이동의 1.4배를 넘어야 함
  var LV12_TOTAL = E.LV12_TOTAL || 2339;
  /* v7: Lv.1 튜토리얼 4단계 문구 */
  var TUT_GOAL = '목표: 조각으로 빈칸 5칸을 채우세요!';
  var TUT_FLOAT_HINT = '겹치면 위에 얹혀요. 빈칸으로 옮기면 쏙!';
  var TUT_STEPS = [
    '① 조각을 한 번 탭해서 선택하세요',
    '② 선택된 조각을 한 번 더 탭하면 회전해요',
    '③ 화면을 좌우로 밀면 뒤집혀요 (다른 조각 위도 OK)',
    '④ 선택된 조각을 끌어 빈칸에 넣으면 완성!'
  ];
  var TUT_DONE_STEP = TUT_STEPS.length;   // 4 — 클리어(튜토리얼 완료)

  var PIECE_COLORS = {
    F: '#d2536b', I: '#e08a3c', L: '#e3bd45', N: '#9aa83f', P: '#57a05f', T: '#3fa4a0',
    U: '#3f7fd0', V: '#6a64c8', W: '#9a62c0', X: '#cf5fa6', Y: '#a5653f', Z: '#4c87a8'
  };

  /* ── DOM ─────────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  var appEl = $('app');
  var screenLevels = $('screenLevels'), screenGame = $('screenGame');
  var levelGrid = $('levelGrid'), heroMark = $('heroMark');
  var heroSub = $('heroSub'), levelsNote = $('levelsNote'), boardTabs = $('boardTabs');
  var boardHoles = $('boardHoles');
  var collectionSub = $('collectionSub'), collectionDetailSub = $('collectionDetailSub');
  var menuBoards = $('menuBoards'), helpBoardLine = $('helpBoardLine'), helpCollLine = $('helpCollLine');
  var btnHowto = $('btnHowto'), levelsSfx = $('levelsSfx'), levelsBgm = $('levelsBgm');
  var btnBack = $('btnBack'), lvNum = $('lvNum'), tbPlaced = $('tbPlaced'), tbTotal = $('tbTotal'), timerEl = $('timer');
  var btnMenu = $('btnMenu'), stage = $('stage'), board = $('board'), pieceLayer = $('pieceLayer'), toastEl = $('toast');
  var btnTopHelp = $('btnTopHelp');
  var levelsCollection = $('levelsCollection');
  var tutBanner = $('tutBanner'), tutDots = $('tutDots'), tutCount = $('tutCount'), tutGoal = $('tutGoal'), tutText = $('tutText'), tutHint = $('tutHint'), tutNext = $('tutNext'), tutClose = $('tutClose');
  var btnCollection = $('btnCollection'), collBadge = $('collBadge');
  var collectionSheet = $('collectionSheet'), collectionGrid = $('collectionGrid'), collectionCount = $('collectionCount'), collectionEmpty = $('collectionEmpty'), collectionClose = $('collectionClose');
  var collectionProgress = $('collectionProgress'), collectionProgressFill = $('collectionProgressFill');
  var collectionDetail = $('collectionDetail'), collDetailTitle = $('collectionDetailTitle'), collDetailDate = $('collectionDetailDate'), collDetailBoard = $('collectionDetailBoard'), collectionDetailClose = $('collectionDetailClose');
  var btnRotate = $('btnRotate'), btnFlip = $('btnFlip'), btnRemove = $('btnRemove'), btnUndo = $('btnUndo'), btnHint = $('btnHint');
  var tray = $('tray'), trayInner = $('trayInner'), dragLayer = $('dragLayer');
  var clearOverlay = $('clearOverlay'), clearTitle = $('clearTitle'), clearSub = $('clearSub'), clearBadge = $('clearBadge');
  var clearStars = $('clearStars'), clearStarMsg = $('clearStarMsg');
  var clearTime = $('clearTime'), clearHints = $('clearHints'), clearBest = $('clearBest');
  var clearNext = $('clearNext'), clearLevels = $('clearLevels'), clearCollection = $('clearCollection');
  var menuSheet = $('menuSheet'), menuTitle = $('menuTitle'), menuReset = $('menuReset');
  var menuHelp = $('menuHelp'), menuSfx = $('menuSfx'), menuBgm = $('menuBgm'), menuLevels = $('menuLevels');
  var helpSheet = $('helpSheet'), helpClose = $('helpClose');
  /* v11 보조기능 DOM */
  var boardChecker = $('boardChecker'), helperLayer = $('helperLayer'), helperStatus = $('helperStatus');
  var btnHelpParity = $('btnHelpParity'), btnHelpCand = $('btnHelpCand'), btnHelpCounts = $('btnHelpCounts'), btnHelpSolve = $('btnHelpSolve');
  var btnCheckMark = $('btnCheckMark'), btnCheckRestore = $('btnCheckRestore'), btnCheckClear = $('btnCheckClear');

  /* ── 색 밝기 → 어두운 글자 여부 ──────────────────────── */
  function relLum(hex) {
    var r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
    function lin(v) { return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }
  var DARK_LABEL = {};
  E.PIECES.forEach(function (p) { if (relLum(PIECE_COLORS[p]) > 0.26) DARK_LABEL[p] = 1; });

  /* ── 저장 ─────────────────────────────────────────────── */
  /* v5 저장 형식: clearedCounts[level] 누적 클리어 횟수 + lv12Solutions[60글자 정규화 키] (Lv.12 컬렉션, 순서 = 찾은 순서).
   * v7: lv12Meta[key] = { n: 발견 순서(1부터), date: 'YYYY-MM-DD' } — lv12Solutions 만 있는 예전 저장도 그대로 읽는다(날짜 '').
   * 예전 v1 의 cleared[level]=true 는 clearedCounts[level]=1 로 옮겨 준다(기존 기록 호환). */
  function loadSave() {
    var s = { v: 3, cleared: {}, clearedCounts: {}, best: {}, puzzleIds: {}, nextPuzzleIds: {}, lv12Solutions: [], lv12Meta: {} };
    try {
      var raw = window.localStorage && window.localStorage.getItem(activeSaveKey);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          var k;
          if (o.clearedCounts) for (k in o.clearedCounts) {
            var lv0 = parseInt(k, 10);
            var cnt = Math.floor(Number(o.clearedCounts[k]));
            if (lv0 >= 1 && lv0 <= E.MAX_LEVEL && isFinite(cnt) && cnt > 0) s.clearedCounts[lv0] = Math.min(999999, cnt);
          }
          if (o.cleared) for (k in o.cleared) {
            var lv1 = parseInt(k, 10);
            if (o.cleared[k] && lv1 >= 1 && lv1 <= E.MAX_LEVEL && !s.clearedCounts[lv1]) s.clearedCounts[lv1] = 1;
          }
          if (o.best) for (k in o.best) {
            var lv2 = parseInt(k, 10);
            if (lv2 >= 1 && lv2 <= E.MAX_LEVEL && isFinite(o.best[k]) && o.best[k] > 0) s.best[lv2] = Math.round(o.best[k]);
          }
          if (o.puzzleIds) for (k in o.puzzleIds) {
            var lv3 = parseInt(k, 10);
            if (lv3 >= 1 && lv3 <= E.MAX_LEVEL && isFinite(o.puzzleIds[k]) && o.puzzleIds[k] >= 0) s.puzzleIds[lv3] = Math.floor(o.puzzleIds[k]);
          }
          if (o.nextPuzzleIds) for (k in o.nextPuzzleIds) {
            var lv4 = parseInt(k, 10);
            if (lv4 >= 1 && lv4 <= E.MAX_LEVEL && isFinite(o.nextPuzzleIds[k]) && o.nextPuzzleIds[k] >= 0) s.nextPuzzleIds[lv4] = Math.floor(o.nextPuzzleIds[k]);
          }
          if (Array.isArray(o.lv12Solutions)) {
            var seen = {};
            for (var i = 0; i < o.lv12Solutions.length; i++) {
              var key = o.lv12Solutions[i];
              if (!E.isValidBoardString(key)) continue;          // 보드 격자 길이·구멍 '.'·12조각 글자 검사
              if (E.canonicalSolutionKey(key) !== key) continue;   // 정규화 키만 남긴다
              if (seen[key]) continue;
              seen[key] = 1;
              s.lv12Solutions.push(key);
            }
            /* v7: lv12Meta — 발견 순서 n(배열 순서 = 1..N) · 등록 날짜 YYYY-MM-DD. 없으면 날짜 '' 로 호환 */
            var metaIn = (o.lv12Meta && typeof o.lv12Meta === 'object') ? o.lv12Meta : {};
            for (var mi = 0; mi < s.lv12Solutions.length; mi++) {
              var mk = s.lv12Solutions[mi];
              var mm = metaIn[mk];
              var mdate = '';
              if (mm && typeof mm === 'object' && typeof mm.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(mm.date)) mdate = mm.date;
              s.lv12Meta[mk] = { n: mi + 1, date: mdate };
            }
          }
        }
      }
    } catch (e) { /* 저장소를 못 쓰는 환경 무시 */ }
    for (var lv in s.clearedCounts) s.cleared[lv] = true;
    /* 예전 저장(puzzleIds 만 있음) → nextPuzzleIds 가 없으면 puzzleIds 로 채운다 */
    for (var lp in s.puzzleIds) {
      if (s.puzzleIds.hasOwnProperty(lp) && !s.nextPuzzleIds.hasOwnProperty(lp)) s.nextPuzzleIds[lp] = s.puzzleIds[lp];
    }
    return s;
  }
  function writeSave() {
    try { window.localStorage.setItem(activeSaveKey, JSON.stringify(save)); } catch (e) {}
  }
  function clearedCountOf(lv) { return save.clearedCounts[lv] || 0; }
  function lv12Count() { return save.lv12Solutions.length; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  /* v7: 등록 날짜(로컬 기준 YYYY-MM-DD) */
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  /* 레벨 진행 수: Lv.12 는 모은 고유 해답 수, 나머지는 누적 클리어 횟수 */
  function progressCountOf(lv) { return lv === 12 ? lv12Count() : clearedCountOf(lv); }
  function starsOf(lv) { return E.starsForLevel(lv, progressCountOf(lv)); }

  /* ── 상태 ─────────────────────────────────────────────── */
  var save = loadSave();
  var screen = 'levels';
  var puzzle = null;
  var level = 1, puzzleId = 0;
  var placements = {};       // 내가 보드에 놓은 조각 { piece: {o,x,y} }
  var trayO = {};            // 트레이 조각의 현재 방향 { piece: o }
  var selected = null;       // 선택된 조각 (문자) — 트레이 조각이거나 보드에 놓인 조각
  var undoStack = [];
  var hintPiece = null;
  var hintsUsed = 0;
  var cleared = false;
  var sheetOpen = false;
  var popPiece = null;
  var cs = 56, tcs = 15;     // 보드 칸 px · 트레이 칸 px
  var snapEl = null;
  var drag = null;
  var swipe = null;          // { pointerId, startX, startY, lastX, lastY, fired } — 선택 조각 좌우 스와이프 뒤집기 추적
  var clearTimer = 0, toastTimer = 0;
  /* v7: Lv.1 인터랙티브 튜토리얼 상태 — step 0..3 행동 단계, 4 = 완료 */
  var tutorial = { step: 0, visible: false, done: false, target: null, hintTimer: 0 };
  /* v11 보조기능 상태 (v12: '풀 수 있나?' 횟수 제한 없음 — 일단 무제한) */
  var SOLVE_MAX_NODES = 80000;  // 백트래킹 노드 상한 (초과 시 timeout → 판이 너무 비어 있어요)
  var helpState = { parity: false, candidates: false, counts: false };
  var solveState = { key: null, result: null };   // result: { sig, status, text }
  var helpCache = { sig: '', parity: null, conn: null, counts: null };
  var checkpoint = null;        // { key: puzzle.key, placements, trayO }
  var CHECKPOINT_KEY = 'pentomino.checkpoint.v1';
  function checkpointStorageKey() { return boardId === '6x10' ? CHECKPOINT_KEY : CHECKPOINT_KEY + '.' + boardId; }

  /* ── 타이머 ───────────────────────────────────────────── */
  var timerAccum = 0, timerSince = 0, timerOn = false, pageSuspended = false;
  function timerNow() { return timerAccum + (timerOn ? (performance.now() - timerSince) : 0); }
  function syncTimer() {
    var run = screen === 'game' && !cleared && !sheetOpen && !document.hidden && !pageSuspended && !!puzzle;
    if (run && !timerOn) { timerSince = performance.now(); timerOn = true; }
    else if (!run && timerOn) { timerAccum += performance.now() - timerSince; timerOn = false; }
  }
  function timerReset() { timerAccum = 0; timerSince = performance.now(); timerOn = false; syncTimer(); }
  function fmtTime(ms) {
    var s = Math.floor(Math.max(0, ms) / 1000);
    var m = Math.floor(s / 60); s = s % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function updateTimerDisplay() { timerEl.textContent = fmtTime(timerNow()); }
  window.setInterval(function () { if (screen === 'game' && timerOn) updateTimerDisplay(); }, 200);

  /* ── SVG 조각 그리기 ──────────────────────────────────── */
  var pathCache = {};
  function f3(n) { return (Math.round(n * 1000) / 1000).toString(); }

  /* 다각형 합집합 외곽선(둥근 모서리) SVG path — 셀 좌표(정수, 바운딩박스 최소 0) */
  function polyominoPath(cells) {
    var ck = '';
    for (var i = 0; i < cells.length; i++) ck += cells[i][0] + ',' + cells[i][1] + ';';
    if (pathCache[ck]) return pathCache[ck];
    var set = {};
    for (i = 0; i < cells.length; i++) set[cells[i][0] + ',' + cells[i][1]] = 1;
    function has(x, y) { return set[x + ',' + y] === 1; }
    var out = {};
    for (i = 0; i < cells.length; i++) {
      var x = cells[i][0], y = cells[i][1];
      if (!has(x, y - 1)) out[x + ',' + y] = [x + 1, y];
      if (!has(x + 1, y)) out[(x + 1) + ',' + y] = [x + 1, y + 1];
      if (!has(x, y + 1)) out[(x + 1) + ',' + (y + 1)] = [x, y + 1];
      if (!has(x - 1, y)) out[x + ',' + (y + 1)] = [x, y];
    }
    var startKey = null;
    for (var k in out) { startKey = k; break; }
    var sk = startKey.split(',');
    var sx0 = +sk[0], sy0 = +sk[1], cx = sx0, cy = sy0;
    var pts = [], guard = 0;
    do {
      pts.push([cx, cy]);
      var nx = out[cx + ',' + cy];
      cx = nx[0]; cy = nx[1];
      guard++;
    } while (!(cx === sx0 && cy === sy0) && guard < 200);
    var n = pts.length;
    var R = 0.18, RC = 0.07;
    var d = '';
    for (i = 0; i < n; i++) {
      var p = pts[(i + n - 1) % n], c = pts[i], q = pts[(i + 1) % n];
      var inx = Math.sign(c[0] - p[0]), iny = Math.sign(c[1] - p[1]);
      var outx = Math.sign(q[0] - c[0]), outy = Math.sign(q[1] - c[1]);
      var cross = inx * outy - iny * outx;
      var convex = cross > 0;
      var r = convex ? R : RC;
      var ex = c[0] - inx * r, ey = c[1] - iny * r;
      var ox = c[0] + outx * r, oy = c[1] + outy * r;
      d += (i === 0 ? 'M' : 'L') + f3(ex) + ' ' + f3(ey);
      d += 'A' + r + ' ' + r + ' 0 0 ' + (convex ? 1 : 0) + ' ' + f3(ox) + ' ' + f3(oy);
    }
    d += 'Z';
    pathCache[ck] = d;
    return d;
  }

  function labelCell(cells) {
    var cx = 0, cy = 0, i;
    for (i = 0; i < cells.length; i++) { cx += cells[i][0] + 0.5; cy += cells[i][1] + 0.5; }
    cx /= cells.length; cy /= cells.length;
    var best = cells[0], bd = Infinity;
    for (i = 0; i < cells.length; i++) {
      var dx = cells[i][0] + 0.5 - cx, dy = cells[i][1] + 0.5 - cy;
      var dd = dx * dx + dy * dy;
      if (dd < bd) { bd = dd; best = cells[i]; }
    }
    return [best[0] + 0.5, best[1] + 0.5];
  }

  /* pieceMarkup(piece, relCells, w, h, px, opts) → <svg class="piece …"> 문자열 */
  function pieceMarkup(piece, relCells, w, h, px, opts) {
    opts = opts || {};
    var d = polyominoPath(relCells);
    var lc = labelCell(relCells);
    var cls = 'piece' + (opts.cls ? ' ' + opts.cls : '');
    var style = 'width:' + (w * px) + 'px;height:' + (h * px) + 'px;' + (opts.style || '');
    var html = '<svg class="' + cls + '" data-piece="' + piece + '" viewBox="0 0 ' + w + ' ' + h + '"' +
      ' width="' + (w * px) + '" height="' + (h * px) + '" style="' + style + '" aria-hidden="true">' +
      '<path class="shape" d="' + d + '"/>';
    if (opts.hatch) html += '<path class="hatch" d="' + d + '"/>';
    if (opts.gloss) html += '<path class="gloss" d="' + d + '"/>';
    if (!opts.noLabel) {
      html += '<text class="plabel' + (DARK_LABEL[piece] ? ' dark' : '') + '" x="' + lc[0] + '" y="' + lc[1] + '"' +
        ' font-size="0.46" text-anchor="middle" dominant-baseline="central">' + piece + '</text>';
    }
    html += '</svg>';
    return html;
  }

  function bboxOfCells(cells) {
    var minX = 99, minY = 99, maxX = -1, maxY = -1, i;
    for (i = 0; i < cells.length; i++) {
      var x = cells[i] % E.COLS, y = Math.floor(cells[i] / E.COLS);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    var rel = [];
    for (i = 0; i < cells.length; i++) rel.push([cells[i] % E.COLS - minX, Math.floor(cells[i] / E.COLS) - minY]);
    return { minX: minX, minY: minY, w: maxX - minX + 1, h: maxY - minY + 1, rel: rel };
  }

  /* ── 보드 히트 테스트 (v6) ─────────────────────────────
   * 보드 안 조각 DOM 은 CSS `.piece-layer .piece { pointer-events: none; }` 이라 이벤트를 받지 않는다.
   * 보드 전체(보드 밖 포함 화면 Game)의 pointerdown 좌표를 그대로 받아, boardEl 의 getBoundingClientRect()
   * 기준 정확한 그리드 칸 (col,row) 을 구하고 engine.pickPieceAtCell 로 실제 5칸 점유 셀 판정만 한다. */
  function boardCellFromPoint(clientX, clientY) {
    if (!board) return null;
    var r = board.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    var x = clientX - r.left, y = clientY - r.top;
    if (x < 0 || y < 0 || x >= r.width || y >= r.height) return null;
    var col = Math.floor(x / (r.width / E.COLS));
    var row = Math.floor(y / (r.height / E.ROWS));
    if (col < 0 || col >= E.COLS || row < 0 || row >= E.ROWS) return null;
    return { col: col, row: row };
  }

  /* 보드 위 (clientX, clientY) 에 실제로 놓인 조각 — floating 우선 · placed 다음 · 빈칸/고정/보드 밖은 null */
  function hitTestBoardPiece(clientX, clientY) {
    if (!puzzle) return null;
    var rc = boardCellFromPoint(clientX, clientY);
    if (!rc) return null;
    return E.pickPieceAtCell({ puzzle: puzzle, placements: placements, selected: selected }, rc.col, rc.row);
  }

  /* 트레이 슬롯 위 점이 그 조각의 실제 점유 칸인가 — svg 바운딩 박스의 빈 모서리는 조각이 아니다.
   * 슬롯 여백(버튼 패딩)은 조각 버튼 영역이므로 인정한다. */
  function hitTestTraySlot(slot, clientX, clientY) {
    if (!slot) return null;
    var piece = slot.getAttribute('data-piece');
    if (!piece || placements[piece]) return null;
    var or = E.orientation(piece, trayO[piece]);
    if (!or) return null;
    var svg = slot.querySelector('svg');
    if (!svg) return piece;
    var r = measurePieceEl(svg);
    if (!r || !r.width || !r.height) return piece;
    var x = clientX - r.left, y = clientY - r.top;
    if (x < 0 || y < 0 || x >= r.width || y >= r.height) return piece;   // 슬롯 여백 → 조각 버튼으로 인정
    var col = Math.floor(x / (r.width / or.w));
    var row = Math.floor(y / (r.height / or.h));
    for (var i = 0; i < or.cells.length; i++) {
      if (or.cells[i][0] === col && or.cells[i][1] === row) return piece;
    }
    return null;   // svg 직사각형 안의 빈 모서리 → 조각 아님
  }

  /* ── Lv.1 인터랙티브 튜토리얼 (v7) ────────────────────────
   * Lv.1 에서만 배너 표시(level === 1). 실제 행동(선택 → 재탭 회전 → 좌우 스와이프/뒤집기 → 빈칸에 놓아 완성)을
   * 감지해 자동으로 다음 단계로 넘어가고, 작은 '다음' 버튼으로도 넘길 수 있다. 조작을 막는 강제 락은 없다.
   * 대상 조각은 은은한 하이라이트 펄스(tut-target)로 표시한다. */
  function tutorialActive() { return level === 1 && !!puzzle && !tutorial.done; }
  function tutorialTargetPiece() { return (puzzle && puzzle.missing && puzzle.missing.length === 1) ? puzzle.missing[0] : null; }
  function hideTutHint() {
    window.clearTimeout(tutorial.hintTimer); tutorial.hintTimer = 0;
    if (tutHint) { tutHint.hidden = true; tutHint.classList.remove('show'); }
  }
  function tutShowFloatingHint() {
    if (!tutorialActive() || !tutHint) return;
    tutHint.textContent = TUT_FLOAT_HINT;
    tutHint.hidden = false;
    tutHint.classList.remove('show');
    void tutHint.offsetWidth;
    tutHint.classList.add('show');
    window.clearTimeout(tutorial.hintTimer);
    tutorial.hintTimer = window.setTimeout(function () { tutHint.hidden = true; tutHint.classList.remove('show'); tutorial.hintTimer = 0; }, 2600);
  }
  function renderTutorial() {
    var show = level === 1 && tutorial.visible && !tutorial.done;
    tutBanner.hidden = !show;
    if (!show) return;
    var step = Math.max(0, Math.min(TUT_DONE_STEP - 1, tutorial.step));
    var i, dh = '';
    for (i = 0; i < TUT_STEPS.length; i++) {
      var filled = i <= step;
      dh += '<span class="tut-dot' + (filled ? ' on' : '') + (i === step ? ' cur' : '') + '">' + (filled ? '●' : '○') + '</span>';
    }
    tutDots.innerHTML = dh;
    tutCount.textContent = (step + 1) + '/' + TUT_STEPS.length;
    tutGoal.textContent = TUT_GOAL;
    tutText.textContent = TUT_STEPS[step];
  }
  function tutorialReset() {
    window.clearTimeout(tutorial.hintTimer); tutorial.hintTimer = 0;
    tutorial.step = 0; tutorial.done = false; tutorial.target = tutorialTargetPiece();
    tutorial.visible = level === 1 && !!puzzle;
    hideTutHint();
    renderTutorial();
  }
  function tutorialAdvance(toStep) {
    if (!tutorialActive()) return;
    if (toStep <= tutorial.step) return;
    if (toStep > TUT_DONE_STEP - 1) toStep = TUT_DONE_STEP - 1;
    tutorial.step = toStep;
    renderTutorial();
    if (!tutBanner.hidden) {
      tutText.classList.remove('flash');
      void tutText.offsetWidth;
      tutText.classList.add('flash');
    }
    emitState();
  }
  function tutorialStepNext() { tutorialAdvance(tutorial.step + 1); }
  function tutorialOnSelect(piece) { if (tutorialActive() && piece && piece === tutorial.target) tutorialAdvance(1); }
  function tutorialAfterTransform(animKind) {
    if (!tutorialActive()) return;
    if (animKind === 'rot') tutorialAdvance(Math.max(tutorial.step, 2));
    else if (animKind === 'flip') tutorialAdvance(3);
  }
  function tutorialOnClear() {
    if (level !== 1) return;
    tutorial.done = true;
    tutorial.step = TUT_DONE_STEP;
    tutorial.visible = false;
    hideTutHint();
    renderTutorial();
  }
  /* 상단 ? 버튼: Lv.1 에서 배너를 닫았으면 배너를 다시 켜고, 그 밖에는 규칙 도움말을 연다 (v7) */
  function onTopHelp() {
    if (screen === 'game' && level === 1 && !tutorial.done && !tutorial.visible) {
      tutorial.visible = true;
      hideTutHint();
      renderTutorial();
      renderTray();
      renderBoardPieces();
      Snd.play('select');
      emitState();
      return;
    }
    openHelp();
  }

  /* ── 보드 · 트레이 렌더 ──────────────────────────────── */
  function waveDelay(bb) {
    var d = (bb.minX + (E.ROWS - 1 - bb.minY)) * 26;
    return Math.max(0, Math.min(560, d));
  }

  function renderBoardPieces(excludePiece) {
    if (!puzzle) return;
    var html = '';
    puzzle.locked.forEach(function (lp) {
      var bb = bboxOfCells(lp.cells);
      html += pieceMarkup(lp.piece, bb.rel, bb.w, bb.h, cs, {
        cls: 'locked', hatch: true,
        style: 'left:' + bb.minX * cs + 'px;top:' + bb.minY * cs + 'px;--wv:' + waveDelay(bb) + 'ms;'
      });
    });
    E.PIECES.forEach(function (p) {
      var pl = placements[p];
      if (!pl || p === excludePiece) return;
      var cells = E.cellsToBoard(p, pl.o, pl.x, pl.y);
      if (!cells) return;
      var floating = E.isFloating(puzzle, placements, p);
      var bb = bboxOfCells(cells);
      html += pieceMarkup(p, bb.rel, bb.w, bb.h, cs, {
        cls: 'placed' + (floating ? ' floating' : '') + (selected === p ? ' selected' : '') + (popPiece === p ? ' pop' : '') +
          ((tutorialActive() && tutorial.visible && p === tutorial.target) ? ' tut-target' : ''), gloss: true,
        style: 'left:' + bb.minX * cs + 'px;top:' + bb.minY * cs + 'px;--wv:' + waveDelay(bb) + 'ms;'
      });
    });
    if (hintPiece && !placements[hintPiece]) {
      var hc = E.solutionCellsOf(puzzle, hintPiece);
      if (hc) {
        var hb = bboxOfCells(hc);
        html += pieceMarkup(hintPiece, hb.rel, hb.w, hb.h, cs, {
          cls: 'ghost hint', noLabel: true,
          style: 'left:' + hb.minX * cs + 'px;top:' + hb.minY * cs + 'px;'
        });
      }
    }
    pieceLayer.innerHTML = html;
    snapEl = null;
  }

  function renderTray() {
    if (!puzzle) return;
    var cnts = null;
    if (helpState.counts) { try { cnts = ensureHelperCache().counts; } catch (e) { cnts = null; } }
    var html = '';
    puzzle.missing.forEach(function (p) {
      if (placements[p]) return;
      var o = trayO[p];
      var or = E.orientation(p, o);
      var cnt = (cnts && cnts.counts && typeof cnts.counts[p] === 'number') ? cnts.counts[p] : null;
      var cls = 'tray-slot' + (selected === p ? ' selected' : '') +
        ((tutorialActive() && tutorial.visible && p === tutorial.target) ? ' tut-target' : '') +
        ((drag && drag.moved && drag.source === 'tray' && drag.piece === p) ? ' dragging' : '') +
        (cnt === 0 ? ' rc-zero' : (cnt === 1 ? ' rc-one' : ''));
      var html2 = '';
      if (cnt !== null) {
        var bcls = 'rc-badge' + (cnt === 0 ? ' rc-0' : (cnt === 1 ? ' rc-1' : ' rc-n'));
        html2 = '<span class="' + bcls + '" aria-hidden="true">' + cnt + '</span>';
      }
      html += '<button type="button" class="' + cls + '" data-piece="' + p + '" aria-label="' + p + ' 조각' +
        (selected === p ? ' (선택됨)' : '') + (cnt !== null ? (' · 남은 자리 ' + cnt) : '') + '">' +
        pieceMarkup(p, or.cells, or.w, or.h, tcs, { gloss: true }) + html2 + '</button>';
    });
    trayInner.innerHTML = html;
  }

  function applyBoardSize() {
    screenGame.style.setProperty('--cs', cs + 'px');
    screenGame.style.setProperty('--cs-x', (cs * E.COLS) + 'px');
    screenGame.style.setProperty('--cs-y', (cs * E.ROWS) + 'px');
    renderBoardHoles();
    renderBoardChecker();
  }

  /* v11: 흑백 토글용 체커판 — (r+c)%2 짝수 칸만 살짝 어둡게 (인접 칸이 서로 다른 색) */
  function renderBoardChecker() {
    if (!boardChecker) return;
    var html = '';
    for (var r = 0; r < E.ROWS; r++) {
      for (var c = 0; c < E.COLS; c++) {
        if (B && B.isBlockedCell(r * E.COLS + c)) continue;
        if ((r + c) % 2 !== 0) continue;
        html += '<div class="chk-cell" style="left:' + (c * cs) + 'px;top:' + (r * cs) + 'px;width:' + cs + 'px;height:' + cs + 'px;"></div>';
      }
    }
    boardChecker.innerHTML = html;
  }

  /* v10: 8×8h 중앙 2×2 구멍 칸을 어두운 빈 공간/벽으로 그린다 (6×10·5×12 는 구멍 없음) */
  function renderBoardHoles() {
    if (!boardHoles) return;
    var html = '';
    E.BLOCKED.forEach(function (c) {
      var hx = c % E.COLS, hy = Math.floor(c / E.COLS);
      html += '<div class="hole-cell" style="left:' + (hx * cs) + 'px;top:' + (hy * cs) + 'px;width:' + cs + 'px;height:' + cs + 'px;"></div>';
    });
    boardHoles.innerHTML = html;
  }

  /* 화면에 맞게 보드 칸 크기(cs)와 트레이 칸 크기(tcs)를 정한다 (넘치면 cs를 줄이며 재시도) */
  function fitLayout() {
    if (!puzzle || screen !== 'game') return;
    var vw = appEl.clientWidth || window.innerWidth;
    var maxCs = Math.min(66, Math.floor((Math.min(vw, 480) - 22) / E.COLS));
    cs = Math.max(24, maxCs);
    for (var iter = 0; iter < 46; iter++) {
      tcs = Math.max(10, Math.min(17, Math.round(cs * 0.27)));
      applyBoardSize();
      renderTray();
      if (trayInner.scrollHeight <= tray.clientHeight + 1 || cs <= 26) break;
      cs -= 1;
    }
    tcs = Math.max(10, Math.min(17, Math.round(cs * 0.27)));
    applyBoardSize();
    renderTray();
    renderBoardPieces(drag && drag.moved && drag.source === 'board' ? drag.piece : null);
    refreshHelpers();
  }

  /* ── HUD ──────────────────────────────────────────────── */
  function updateHud() {
    if (!puzzle) return;
    var pc = E.placedCount(placements);
    var floating = E.floatingPieces(puzzle, placements);
    lvNum.textContent = puzzle.level;
    tbPlaced.textContent = pc;
    tbTotal.textContent = puzzle.missing.length;
    tbSub.title = '레벨 ' + puzzle.level + ' · ' + puzzle.missing.length + '조각 중 ' + pc + '개 놓음' + (floating.length ? ' · 위에 얹힘 ' + floating.length : '');
    /* v5→v7: Lv.12 컬렉션 버튼 (모은 모양 수 배지) */
    var isLv12 = puzzle.level === 12;
    btnCollection.hidden = !isLv12;
    if (isLv12) {
      var n12 = lv12Count();
      collBadge.textContent = String(n12);
      btnCollection.setAttribute('aria-label', '컬렉션 (' + n12 + ' / ' + LV12_TOTAL.toLocaleString('en-US') + ')');
    }
    btnUndo.disabled = cleared || undoStack.length === 0;
    btnRotate.disabled = cleared;
    btnFlip.disabled = cleared;
    btnRemove.disabled = cleared || !(selected && placements[selected]);
    btnHint.disabled = cleared || pc >= puzzle.missing.length;
    var active = activePiece();
    btnRotate.classList.toggle('lit', !!active);
    btnFlip.classList.toggle('lit', !!active);
    btnRemove.classList.toggle('lit', !!(selected && placements[selected]));
    updateTimerDisplay();
    refreshHelpers();
  }
  function activePiece() { return drag ? drag.piece : selected; }

  function emitState() {
    try {
      document.dispatchEvent(new CustomEvent('pentomino:state', { detail: getState() }));
    } catch (e) {}
  }

  function getState() {
    var remaining = puzzle ? puzzle.missing.filter(function (p) { return !placements[p]; }) : [];
    var trayRem = {};
    remaining.forEach(function (p) { trayRem[p] = trayO[p]; });
    var count = progressCountOf(level);
    var starThreshold = E.starThresholdsForLevel(level);
    var floating = puzzle ? E.floatingPieces(puzzle, placements) : [];
    return {
      version: 12,
      screen: screen,
      boardId: boardId,
      boardLabel: B ? B.label : '',
      boardCols: E.COLS,
      boardRows: E.ROWS,
      boardCells: E.CELLS,
      boardBlocked: E.BLOCKED,
      boardTotal: LV12_TOTAL,
      level: level,
      puzzleId: puzzleId,
      puzzleKey: puzzle ? puzzle.key : null,
      nextPuzzleId: save.nextPuzzleIds[level],
      placedCount: E.placedCount(placements),
      totalToPlace: puzzle ? puzzle.missing.length : level,
      placedPieces: Object.keys(placements),
      placements: E.clonePlacements(placements),
      floating: floating,
      floatingCount: floating.length,
      remainingPieces: remaining,
      trayOrients: trayRem,
      selected: selected,
      selectedOnBoard: !!(selected && placements[selected]),
      selectedFloating: !!(selected && placements[selected] && floating.indexOf(selected) >= 0),
      overlapCells: puzzle ? E.getOverlapCells(puzzle, placements) : [],
      clearedCount: clearedCountOf(level),
      progressCount: count,
      lv12Count: lv12Count(),
      lv12Total: LV12_TOTAL,
      lv12Solutions: save.lv12Solutions.slice(),
      lv12Meta: JSON.parse(JSON.stringify(save.lv12Meta)),
      lv12Entries: save.lv12Solutions.map(function (k, i) {
        var m = save.lv12Meta[k] || {};
        return { n: i + 1, key: k, date: m.date || '' };
      }),
      tutorial: {
        level: level,
        visible: level === 1 && tutorial.visible && !tutorial.done,
        step: tutorial.step,
        stepNumber: Math.min(tutorial.step + 1, TUT_STEPS.length),
        totalSteps: TUT_STEPS.length,
        done: tutorial.done,
        targetPiece: level === 1 ? tutorial.target : null,
        text: (level === 1 && tutorial.step >= 0 && tutorial.step < TUT_STEPS.length) ? TUT_STEPS[tutorial.step] : ''
      },
      starThreshold: starThreshold,
      nextStarThreshold: E.nextStarThresholdForLevel(level, count),
      stars: starsOf(level),
      elapsedMs: Math.round(timerNow()),
      timerRunning: timerOn,
      hintsUsed: hintsUsed,
      hintPiece: hintPiece,
      helpers: {
        parity: helpState.parity,
        candidates: helpState.candidates,
        counts: helpState.counts,
        solveUnlimited: true,
        solveStatus: (solveState.result && puzzle && solveState.result.sig === helperSignature()) ? solveState.result.status : null,
        checkpoint: !!(checkpoint && puzzle && checkpoint.key === puzzle.key)
      },
      cleared: cleared
    };
  }
  function shallowCopy(o) { var r = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; return r; }

  /* ── 토스트 ───────────────────────────────────────────── */
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastEl.classList.remove('show'); }, 1500);
  }

  /* ── 화면 전환 ────────────────────────────────────────── */
  function showScreen(name) {
    screen = name;
    if (name === 'levels') {
      screenGame.hidden = true;
      screenLevels.hidden = false;
      renderLevelGrid();
      renderSoundLabels();
    } else {
      screenLevels.hidden = true;
      screenGame.hidden = false;
    }
    syncTimer();
    refreshHelpers();
  }

  /* ── 보드 3종 UI (v10) ────────────────────────────────── */
  var BOARD_UI = {
    '6x10': {
      hero: '빠진 조각 수가 레벨 · 6×10 클래식',
      note: '12조각 · 6×10 · 60칸 · Lv.1 튜토리얼 (1회 ★★★)<br>Lv.2~3 3회 · 4~6 5회 · 7~9 10회 · 10~11 20회 클리어 ★★★<br>Lv.12 — 모양 컬렉션 2,339개 (1개 ★ · 10개 ★★ · 50개 ★★★)',
      helpBoard: '12개의 펜토미노 조각을 <b>6×10</b> 보드에 빈칸 없이 채우면 완성입니다.',
      helpColl: '<b>Lv.12 컬렉션</b> — 6×10 보드의 고유 모양은 모두 <b>2,339개</b>. Lv.12를 완성해 <b>새 모양</b>을 찾을 때마다 발견 순서(#1, #2…)와 날짜가 <b>컬렉션</b>에 자동 등록되고, 처음 찾으면 축하가 울려요. 별은 1개 ★ · 10개 ★★ · 50개 ★★★, 2,339개를 다 모으면 <b>완전 정복</b>! 상단 <b>컬렉션</b> 버튼(레벨 선택 화면의 <b>컬렉션</b> 버튼에서도 열려요)에서 모은 모양을 썸네일로 보고, 썸네일을 탭하면 크게 확대해서 볼 수 있어요.',
      collSub: '6×10 보드의 서로 다른 모양 (회전·반전 대칭은 같은 모양으로 셉니다) · Lv.12를 완성하면 자동 등록',
      detailSub: '12조각이 6×10 보드 60칸을 빈틈없이 채운 모양이에요 · 조각 글자와 색으로 구분'
    },
    '5x12': {
      hero: '빠진 조각 수가 레벨 · 5×12 세로',
      note: '12조각 · 5×12 · 60칸 · Lv.1 튜토리얼 (1회 ★★★)<br>Lv.2~3 3회 · 4~6 5회 · 7~9 10회 · 10~11 20회 클리어 ★★★<br>Lv.12 — 모양 컬렉션 1,010개 (1개 ★ · 10개 ★★ · 50개 ★★★)',
      helpBoard: '12개의 펜토미노 조각을 <b>5×12</b> 보드에 빈칸 없이 채우면 완성입니다.',
      helpColl: '<b>Lv.12 컬렉션</b> — 5×12 보드의 고유 모양은 모두 <b>1,010개</b>. Lv.12를 완성해 <b>새 모양</b>을 찾을 때마다 발견 순서(#1, #2…)와 날짜가 <b>컬렉션</b>에 자동 등록되고, 처음 찾으면 축하가 울려요. 별은 1개 ★ · 10개 ★★ · 50개 ★★★, 1,010개를 다 모으면 <b>완전 정복</b>! 상단 <b>컬렉션</b> 버튼(레벨 선택 화면의 <b>컬렉션</b> 버튼에서도 열려요)에서 모은 모양을 썸네일로 보고, 썸네일을 탭하면 크게 확대해서 볼 수 있어요.',
      collSub: '5×12 보드의 서로 다른 모양 (회전·반전 대칭은 같은 모양으로 셉니다) · Lv.12를 완성하면 자동 등록',
      detailSub: '12조각이 5×12 보드 60칸을 빈틈없이 채운 모양이에요 · 조각 글자와 색으로 구분'
    },
    '8x8h': {
      hero: '빠진 조각 수가 레벨 · 8×8 가운데 2×2 구멍',
      note: '12조각 · 8×8 가운데 2×2 구멍 · 60칸 · Lv.1 튜토리얼 (1회 ★★★)<br>Lv.2~3 3회 · 4~6 5회 · 7~9 10회 · 10~11 20회 클리어 ★★★<br>Lv.12 — 모양 컬렉션 65개 (1개 ★ · 10개 ★★ · 50개 ★★★)',
      helpBoard: '12개의 펜토미노 조각을 <b>8×8 가운데 2×2 구멍</b> 보드에 빈칸 없이 채우면 완성입니다. 중앙 4칸은 막힌 구멍이라 조각을 놓을 수 없어요.',
      helpColl: '<b>Lv.12 컬렉션</b> — 8×8 가운데 2×2 구멍 보드의 고유 모양은 모두 <b>65개</b>. Lv.12를 완성해 <b>새 모양</b>을 찾을 때마다 발견 순서(#1, #2…)와 날짜가 <b>컬렉션</b>에 자동 등록되고, 처음 찾으면 축하가 울려요. 별은 1개 ★ · 10개 ★★ · 50개 ★★★, 65개를 다 모으면 <b>완전 정복</b>! 상단 <b>컬렉션</b> 버튼(레벨 선택 화면의 <b>컬렉션</b> 버튼에서도 열려요)에서 모은 모양을 썸네일로 보고, 썸네일을 탭하면 크게 확대해서 볼 수 있어요.',
      collSub: '8×8 가운데 2×2 구멍 보드의 서로 다른 모양 (회전·반전 8대칭은 같은 모양으로 셉니다) · Lv.12를 완성하면 자동 등록',
      detailSub: '12조각이 8×8 보드의 구멍 4칸을 뺀 60칸을 빈틈없이 채운 모양이에요 · 조각 글자와 색으로 구분'
    }
  };

  function syncBoardUi() {
    var ui = BOARD_UI[boardId] || BOARD_UI['6x10'];
    if (heroSub) heroSub.textContent = ui.hero;
    if (levelsNote) levelsNote.innerHTML = ui.note;
    if (helpBoardLine) helpBoardLine.innerHTML = ui.helpBoard;
    if (helpCollLine) helpCollLine.innerHTML = ui.helpColl;
    if (collectionSub) collectionSub.textContent = ui.collSub;
    if (collectionDetailSub) collectionDetailSub.textContent = ui.detailSub;
    if (boardTabs) {
      var tabs = boardTabs.querySelectorAll('.board-tab');
      for (var i = 0; i < tabs.length; i++) {
        var on = tabs[i].getAttribute('data-board') === boardId;
        tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
        tabs[i].classList.toggle('active', on);
      }
    }
  }

  function updateBoardUrl() {
    try {
      var u = new URL(window.location.href);
      u.searchParams.set('board', boardId);
      window.history.replaceState(null, '', u.toString());
    } catch (e) {}
  }

  /* v10: 보드 전환 — 해답 모음·컬렉션 총계·저장 키·엔진 활성 보드를 바꾸고 레벨 화면으로 간다. */
  function switchBoard(nextId) {
    var n = E.normalizeBoardId(nextId);
    if (!n || n === boardId) return;
    if (drag) cancelDrag();
    if (swipe) cancelSwipe();
    boardId = n;
    E.setActiveBoard(boardId);
    B = E.getBoard(boardId);
    SOL = bankForBoard(boardId);
    LV12_TOTAL = E.LV12_TOTAL;
    activeSaveKey = saveKeyFor(boardId);
    save = loadSave();
    puzzle = null; level = 1; puzzleId = 0;
    placements = {}; trayO = {}; selected = null; undoStack = []; hintPiece = null; hintsUsed = 0; cleared = false;
    solveState = { key: null, result: null };
    helpCache = { sig: '', parity: null, conn: null, counts: null };
    loadCheckpoint();
    hideMenu(); hideHelp(); hideCollection(); hideClearOverlay();
    showScreen('levels');
    syncBoardUi();
    updateBoardUrl();
    Snd.play('select');
    emitState();
  }

  function renderSoundLabels() {
    var sfx = Snd.isSfxOn(), bgm = Snd.isBgmOn();
    var sfxTxt = sfx ? '♪ 효과음 켜짐' : '♪ 효과음 꺼짐';
    var bgmTxt = bgm ? '♫ 배경음 켜짐' : '♫ 배경음 꺼짐';
    if (levelsSfx) { levelsSfx.textContent = sfxTxt; levelsSfx.setAttribute('aria-pressed', sfx ? 'true' : 'false'); }
    if (levelsBgm) { levelsBgm.textContent = bgmTxt; levelsBgm.setAttribute('aria-pressed', bgm ? 'true' : 'false'); }
    if (menuSfx) { menuSfx.textContent = sfxTxt; menuSfx.setAttribute('aria-pressed', sfx ? 'true' : 'false'); }
    if (menuBgm) { menuBgm.textContent = bgmTxt; menuBgm.setAttribute('aria-pressed', bgm ? 'true' : 'false'); }
  }
  function toggleSfxSound() {
    Snd.unlock();
    Snd.setSfx(!Snd.isSfxOn());
    renderSoundLabels();
    if (Snd.isSfxOn()) Snd.play('select');
  }
  function toggleBgmSound() {
    Snd.unlock();
    Snd.setBgm(!Snd.isBgmOn());
    renderSoundLabels();
    if (Snd.isSfxOn()) Snd.play('select');
  }
  /* 예전 단일 토글(호환) */
  function toggleSound() { toggleSfxSound(); }

  function starsMarkup(stars) {
    var h = '';
    for (var i = 0; i < 3; i++) h += '<i class="st' + (i < stars ? ' on' : '') + '">★</i>';
    return h;
  }
  /* v5 레벨 카드: 레벨별 별 기준 (★★★까지 필요한 횟수/해답 수) 과 진행 표시 */
  function levelCardInfo(lv) {
    var stars = starsOf(lv);
    var count = progressCountOf(lv);
    var req = E.threeStarThreshold(lv);
    if (lv === 12) {
      var totalStr = LV12_TOTAL.toLocaleString('en-US');
      return {
        stars: stars, count: count, req: req,
        sub: count >= LV12_TOTAL ? '완전 정복' : '컬렉션 · ' + LV12_TOTAL.toLocaleString('en-US') + '개',
        prog: count.toLocaleString('en-US') + ' / ' + totalStr,
        reqText: '★★★ ' + req + '개',
        aria: 'Lv.12 · 컬렉션 · 모은 모양 ' + count + ' / ' + LV12_TOTAL + ' · 별 ' + stars + '개 (★★★ ' + req + '개)',
        cls: ' challenge' + (count >= LV12_TOTAL ? ' perfect' : '')
      };
    }
    if (lv === 1) {
      return {
        stars: stars, count: count, req: 1,
        sub: '튜토리얼',
        prog: count > 0 ? '완료' : '0/1',
        reqText: '★★★ 1회',
        aria: 'Lv.1 · 튜토리얼 · 1회 클리어하면 별 3개 · 완료 ' + count + '회 · 별 ' + stars + '개',
        cls: ' tutorial'
      };
    }
    return {
      stars: stars, count: count, req: req,
      sub: lv + '조각',
      prog: count + '/' + req,
      reqText: '★★★ ' + req + '회',
      aria: 'Lv.' + lv + ' · ' + lv + '조각 · ' + req + '회 클리어하면 별 3개 · 완료 ' + count + '회 · 별 ' + stars + '개',
      cls: ''
    };
  }

  /* v7: 레벨 선택 화면의 컬렉션 버튼 문구 — 컬렉션 (N / 2,339) */
  function updateLevelsCollectionLabel() {
    if (!levelsCollection) return;
    levelsCollection.textContent = '컬렉션 (' + lv12Count().toLocaleString('en-US') + ' / ' + LV12_TOTAL.toLocaleString('en-US') + ')';
    levelsCollection.setAttribute('aria-label', '컬렉션 열기 (' + lv12Count().toLocaleString('en-US') + ' / ' + LV12_TOTAL.toLocaleString('en-US') + ')');
  }

  function renderLevelGrid() {
    updateLevelsCollectionLabel();
    var html = '';
    for (var lv = 1; lv <= E.MAX_LEVEL; lv++) {
      var info = levelCardInfo(lv);
      var done = info.stars > 0;
      var best = save.best[lv];
      html += '<button type="button" class="level-tile' + (done ? ' cleared' : '') + (info.stars >= 3 ? ' star3' : '') + info.cls + '" data-level="' + lv + '" data-count="' + info.count + '" data-stars="' + info.stars + '" data-req="' + info.req + '" aria-label="' + info.aria + '">' +
        '<span class="lt-head"><span class="lt-num">Lv.' + lv + '</span>' + (best ? '<span class="lt-best">' + fmtTime(best) + '</span>' : '') + '</span>' +
        '<span class="lt-stars' + (info.stars >= 3 ? ' full' : '') + '" aria-hidden="true">' + starsMarkup(info.stars) + '</span>' +
        '<span class="lt-foot"><span class="lt-sub">' + info.sub + '</span><span class="lt-prog">' + info.prog + '</span></span>' +
        '<span class="lt-req">' + info.reqText + '</span>' +
        (done ? '<span class="lt-check" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>' : '') +
        '</button>';
    }
    levelGrid.innerHTML = html;
  }

  /* ── 레벨 시작 · 퍼즐 로드 ───────────────────────────── */
  /* v5.1: startLevel(lv) 은 이 레벨에서 "다음에 열 퍼즐"인 save.nextPuzzleIds[lv] 를 연다.
   *   · 클리어하지 않고 나갔다 돌아오면 nextPuzzleIds[lv] 는 그대로 → 방금 풀던 퍼즐 그대로.
   *   · 클리어하면 onClear 에서 nextPuzzleIds[lv] = 다음 번호(+1, 48개면 0으로 순환) → 다시 들어가면 새 퍼즐.
   *   · v7: 수동 '다른 퍼즐' 건너뛰기 제거 — 퍼즐을 풀어야만 다음 퍼즐 번호로 자동 전진한다(pid 는 외부/테스트 제어용 훅). */
  function startLevel(lv, pid) {
    level = E.clampLevel(lv);
    var bankLen = (SOL && SOL.length) ? SOL.length : 48;
    var nextSaved = save.nextPuzzleIds[level];
    var saved = save.puzzleIds[level];
    var base = (isFinite(nextSaved) && nextSaved >= 0) ? nextSaved : ((isFinite(saved) && saved >= 0) ? saved : 0);
    puzzleId = (pid === undefined || pid === null) ? base : Math.max(0, Math.floor(pid));
    puzzleId = ((puzzleId % bankLen) + bankLen) % bankLen;
    save.puzzleIds[level] = puzzleId;
    save.nextPuzzleIds[level] = puzzleId;
    writeSave();
    hideMenu(); hideHelp(); hideCollection(); hideClearOverlay();
    showScreen('game');
    loadPuzzle();
  }

  function loadPuzzle() {
    puzzle = E.generatePuzzle(level, puzzleId, SOL);
    placements = {};
    trayO = E.initialTrayOrients(puzzle);
    selected = null;
    undoStack = [];
    hintPiece = null;
    hintsUsed = 0;
    cleared = false;
    popPiece = null;
    drag = null;
    solveState = { key: puzzle.key, result: null };
    helpCache = { sig: '', parity: null, conn: null, counts: null };
    loadCheckpoint();
    if (swipe) cancelSwipe();
    dragLayer.hidden = true; dragLayer.innerHTML = '';
    board.classList.remove('clearing');
    hideCollection();
    hideClearOverlay();
    tutorialReset();
    timerReset();
    fitLayout();
    updateHud();
    emitState();
  }

  function doReset() {
    if (!puzzle) return;
    placements = {};
    trayO = E.initialTrayOrients(puzzle);
    selected = null;
    undoStack = [];
    hintPiece = null;
    hintsUsed = 0;
    cleared = false;
    popPiece = null;
    solveState.key = puzzle.key;
    solveState.result = null;
    if (swipe) cancelSwipe();
    board.classList.remove('clearing');
    hideClearOverlay();
    tutorialReset();
    timerReset();
    fitLayout();
    updateHud();
    emitState();
  }

  function goLevels() {
    timerReset();
    hideMenu(); hideHelp(); hideCollection(); hideClearOverlay();
    if (drag) { cancelDrag(); }
    if (swipe) cancelSwipe();
    cleared = false;
    showScreen('levels');
    emitState();
  }

  /* ── 시트(메뉴·도움말·컬렉션) ───────────────────────────── */
  function updateSheetState() {
    sheetOpen = !menuSheet.hidden || !helpSheet.hidden || !collectionSheet.hidden || !collectionDetail.hidden;
    syncTimer();
  }
  function openMenu() {
    if (screen !== 'game' || !puzzle) return;
    menuTitle.textContent = (B && B.short ? B.short + ' · ' : '') + 'Lv.' + level + ' · 퍼즐 ' + (puzzleId + 1);
    renderSoundLabels();
    menuSheet.hidden = false;
    updateSheetState();
  }
  function hideMenu() { if (!menuSheet.hidden) { menuSheet.hidden = true; updateSheetState(); } }
  function openHelp() { helpSheet.hidden = false; updateSheetState(); }
  function hideHelp() { if (!helpSheet.hidden) { helpSheet.hidden = true; updateSheetState(); } }

  /* ── 선택 · 회전 · 뒤집기 — v5 탭(선택 → 재탭 회전) · 스와이프 뒤집기 ───── */
  function recordOf(piece) {
    if (placements[piece]) return placements[piece].o;
    if (Object.prototype.hasOwnProperty.call(trayO, piece)) return trayO[piece];
    return null;
  }

  /* 요소의 변환을 잠시 뗀 레이아웃 기준 사각형 — 진행 중인 회전/뒤집기 애니메이션에 영향받지 않는다 */
  function measurePieceEl(el) {
    if (!el) return null;
    var t = el.style.transform, tr = el.style.transition, to = el.style.transformOrigin;
    el.style.transition = 'none';
    el.style.transform = 'none';
    var r = el.getBoundingClientRect();
    el.style.transform = t; el.style.transition = tr; el.style.transformOrigin = to;
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }

  /* FLIP 전환: 새 방향 모양에서 출발해 이전 모양으로 보이게 시작하고, 180ms 동안 제자리로.
   *   rot  : 새 모양을 -90° 돌렸던 자리(= 이전 모양)에서 0°로 → 시계 +90° 정방향 회전
   *   flip : 새 모양을 좌우 반전(scaleX(-1))해서 0°로 → 좌우 뒤집기
   * position 은 translate(dx,dy) 로 이전 중심 → 새 중심을 함께 부드럽게 옮긴다. */
  function animatePieceTransform(el, kind, oldRect) {
    if (!el || !oldRect) return;
    var nb = el.getBoundingClientRect();
    var dx = (oldRect.left + oldRect.width / 2) - (nb.left + nb.width / 2);
    var dy = (oldRect.top + oldRect.height / 2) - (nb.top + nb.height / 2);
    var r0 = kind === 'rot' ? 'rotate(-90deg)' : 'rotate(0deg)';
    var f0 = kind === 'rot' ? 'scaleX(1)' : 'scaleX(-1)';
    var from = 'translate(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px) ' + r0 + ' ' + f0;
    var to = 'translate(0px,0px) rotate(0deg) scaleX(1)';
    el.style.transition = 'none';
    el.style.transformOrigin = '50% 50%';
    el.style.transform = from;
    el.getBoundingClientRect(); // 강제 reflow
    el.style.transition = 'transform ' + ANIM_MS + 'ms ' + ANIM_EASE;
    el.style.transform = to;
    window.setTimeout(function () {
      if (!el.parentNode) return;
      el.style.transition = '';
      el.style.transform = '';
      el.style.transformOrigin = '';
    }, ANIM_MS + 60);
  }

  function selectPiece(p) {
    if (cleared || !p || !puzzle) return;
    if (selected === p) return;
    selected = p;
    Snd.play('select');
    tutorialOnSelect(p);   // v7: Lv.1 튜토리얼 ① 선택 감지 → ② 회전 단계
    renderTray();
    renderBoardPieces();
    updateHud();
    emitState();
  }

  /* 방향 변경 적용 — 트레이 조각은 trayO, 보드 조각은 placements 를 바꾸고 FLIP 애니메이션을 트는다.
   * v5: 보드 조각은 clampToBoard 한 새 방향으로 항상 적용한다. 다른 조각·고정 조각과 겹치면 자동으로
   *     floating(위에 얹힘), 겹침이 없으면 placed(바닥)로 내려앉는다 — 층은 engine.isFloating 계산. */
  function applyOrientationChange(piece, source, newO, animKind) {
    var curO = recordOf(piece);
    if (curO === null) return false;
    if (newO === curO) {
      // 모양이 그대로인 방향 전환(예: X 조각, 대칭 방향) — 소리만
      selected = piece;
      Snd.play(animKind === 'rot' ? 'rotate' : 'flip');
      tutorialAfterTransform(animKind);
      renderTray();
      renderBoardPieces();
      updateHud();
      emitState();
      return true;
    }
    if (source === 'board' && placements[piece]) {
      var pl = placements[piece];
      var c = E.clampToBoard(piece, newO, pl.x, pl.y);
      if (!c) return false;
      var wasFloating = E.isFloating(puzzle, placements, piece);
      var oldBoardRect = measurePieceEl(pieceLayer.querySelector('.piece.placed[data-piece="' + piece + '"]'));
      pushUndo();
      var reoriented = E.placeAny(puzzle, placements, piece, newO, c.x, c.y);
      if (!reoriented) return false;
      placements = reoriented;
      selected = piece;
      popPiece = null;
      var nowFloating = E.isFloating(puzzle, placements, piece);
      renderBoardPieces();
      animatePieceTransform(pieceLayer.querySelector('.piece.placed[data-piece="' + piece + '"]'), animKind, oldBoardRect);
      Snd.play(animKind === 'rot' ? 'rotate' : 'flip');
      tutorialAfterTransform(animKind);
      updateHud();
      emitState();
      if (nowFloating && !wasFloating) { if (level === 1 && tutorialActive()) tutShowFloatingHint(); else toast('겹쳐서 위에 얹혔어요'); }
      else if (!nowFloating && wasFloating) toast('빈칸에 쏙 들어갔어요');
      if (!cleared && E.isComplete(puzzle, placements)) onClear();
      return true;
    }
    var oldTrayRect = measurePieceEl(trayInner.querySelector('.tray-slot[data-piece="' + piece + '"] .piece'));
    trayO[piece] = newO;
    selected = piece;
    renderTray();
    animatePieceTransform(trayInner.querySelector('.tray-slot[data-piece="' + piece + '"] .piece'), animKind, oldTrayRect);
    Snd.play(animKind === 'rot' ? 'rotate' : 'flip');
    tutorialAfterTransform(animKind);
    updateHud();
    emitState();
    return true;
  }

  /* v5 탭: 아직 선택되지 않은 조각을 한 번 탭 → 선택만(회전 안 함).
   *        이미 선택된 조각을 한 번 더 탭 → 시계 방향 90° 회전(180ms FLIP).
   * 뒤집기: 선택된 상태에서 조각이 아닌 화면 빈 곳을 왼쪽↔오른쪽 스와이프(또는 뒤집기 버튼). */
  function tapPiece(piece, source) {
    if (cleared || !puzzle || !piece) return;
    if (source === 'board' && !placements[piece]) return;
    if (source === 'tray' && (placements[piece] || recordOf(piece) === null)) return;
    if (selected === piece) {
      var curO = recordOf(piece);
      if (curO === null) return;
      applyOrientationChange(piece, source, E.rotateOrientation(piece, curO), 'rot');
      return;
    }
    selectPiece(piece);
  }

  function transformActive(kind) {
    if (cleared || !puzzle) return;
    if (drag) {
      drag.o = kind === 'rot' ? E.rotateOrientation(drag.piece, drag.o) : E.flipOrientation(drag.piece, drag.o);
      Snd.play(kind === 'rot' ? 'rotate' : 'flip');
      if (drag.moved) {
        var orN = E.orientation(drag.piece, drag.o);
        drag.grabX = (orN.w * cs) / 2;
        drag.grabY = (orN.h * cs) / 2;
        buildDragPiece();
        updateDragVisual();
      }
      return;
    }
    if (!selected) {
      toast('조각을 먼저 탭해 고르세요');
      return;
    }
    var curO = recordOf(selected);
    if (curO === null) return;
    var newO = kind === 'rot' ? E.rotateOrientation(selected, curO) : E.flipOrientation(selected, curO);
    applyOrientationChange(selected, placements[selected] ? 'board' : 'tray', newO, kind);
  }

  function doRotate() { transformActive('rot'); }
  function doFlip() { transformActive('flip'); }

  /* 보드에 놓인 선택 조각을 트레이로 빼기 */
  function doRemove() {
    if (cleared || !puzzle) return;
    if (!selected || !placements[selected]) {
      toast('보드에서 뺄 조각을 먼저 탭해 고르세요');
      return;
    }
    pickUpFromBoard(selected);
  }

  /* ── 되돌리기 · 힌트 ─────────────────────────────────── */
  function pushUndo() {
    undoStack.push({ placements: E.clonePlacements(placements), trayO: shallowCopy(trayO) });
    if (undoStack.length > 300) undoStack.shift();
  }

  function doUndo() {
    if (cleared || !undoStack.length) return;
    var snap = undoStack.pop();
    placements = snap.placements;
    trayO = snap.trayO;
    selected = null;
    popPiece = null;
    if (hintPiece && placements[hintPiece]) hintPiece = null;
    Snd.play('undo');
    renderBoardPieces();
    renderTray();
    updateHud();
    emitState();
  }

  function doHint() {
    if (cleared || !puzzle) return;
    var remaining = puzzle.missing.filter(function (p) { return !placements[p]; });
    if (!remaining.length) return;
    var idx = remaining.indexOf(hintPiece);
    var next = remaining[(idx + 1) % remaining.length];
    hintPiece = next;
    hintsUsed++;
    Snd.play('hint');
    renderBoardPieces();
    updateHud();
    toast('힌트: ' + next + ' 조각 자리');
    emitState();
  }

  /* ── 놓기 · 집기 · 완성 ──────────────────────────────── */
  function afterBoardChange(placedPiece, floating) {
    if (hintPiece && placements[hintPiece]) hintPiece = null;
    popPiece = placedPiece || null;
    renderBoardPieces();
    renderTray();
    updateHud();
    emitState();
    if (popPiece) {
      window.setTimeout(function () {
        var el = pieceLayer.querySelector('.piece.placed.pop');
        if (el) el.classList.remove('pop');
      }, 280);
    }
    if (floating) {
      if (level === 1 && tutorialActive()) tutShowFloatingHint();   // v7: Lv.1 고정 조각 위에 얹힘 → 짧은 힌트
      else toast('위에 얹었어요 — 빈칸으로 옮기면 쏙 들어가요');
    }
    if (!cleared && E.isComplete(puzzle, placements)) onClear();
  }

  function pickUpFromBoard(piece) {
    var pl = placements[piece];
    if (!pl) return;
    pushUndo();
    placements = E.removeSettled(puzzle, placements, piece);
    trayO[piece] = pl.o;
    selected = piece;
    popPiece = null;
    if (hintPiece && placements[hintPiece]) hintPiece = null;
    Snd.play('remove');
    renderBoardPieces();
    renderTray();
    updateHud();
    emitState();
  }

  function onClear() {
    cleared = true;
    selected = null;
    hintPiece = null;
    if (swipe) cancelSwipe();
    tutorialOnClear();   // v7: Lv.1 클리어 → 튜토리얼 완료(배너 숨김)
    renderBoardPieces();
    syncTimer();
    var ms = Math.round(timerAccum);
    var prev = save.best[level];
    var isNew = !prev || ms < prev;
    /* 누적 클리어 횟수 (v5: 별은 레벨별 기준·Lv.12는 모은 해답 수) */
    var prevStars = starsOf(level);
    var prevCount = clearedCountOf(level);
    var count = prevCount + 1;
    save.clearedCounts[level] = count;
    save.cleared[level] = true;
    if (isNew) save.best[level] = ms;
    /* v5.1: 방금 깬 퍼즐은 끝 — 클리어 즉시 이 레벨의 다음 퍼즐 번호로 전진·저장한다.
     *   레벨 목록에서 다시 들어가든 · 새로고침 후 들어가든 · 다음 퍼즐을 누르든 항상 새 퍼즐이 열린다. */
    var bankLen = (SOL && SOL.length) ? SOL.length : 48;
    save.nextPuzzleIds[level] = E.nextPuzzleIdOnClear(puzzleId, bankLen);

    /* Lv.12 컬렉션: 4대칭 정규화 키를 lv12Solutions 에 영구 저장 + v7 발견 순서·등록 날짜(lv12Meta) */
    if (checkpoint && checkpoint.key === puzzle.key) { checkpoint = null; persistCheckpoint(); }
    var isLv12 = level === 12;
    var lv12New = false;
    if (isLv12) {
      var key = E.canonicalKeyFromPlacements(placements);
      if (key && save.lv12Solutions.indexOf(key) < 0) {
        save.lv12Solutions.push(key);
        save.lv12Meta[key] = { n: save.lv12Solutions.length, date: todayISO() };
        lv12New = true;
      }
    }
    writeSave();
    if (isLv12 && lv12New) {
      var regN = save.lv12Solutions.length.toLocaleString('en-US');
      var regTotal = LV12_TOTAL.toLocaleString('en-US');
      toast('새 모양을 컬렉션에 등록했어요! (' + regN + ' / ' + regTotal + ')');
    }
    var stars = starsOf(level);
    var newStar = stars > prevStars;
    var nextT = E.nextStarThresholdForLevel(level, progressCountOf(level));
    updateHud();
    board.classList.add('clearing');
    Snd.play('clear');
    emitState();
    window.clearTimeout(clearTimer);
    clearTimer = window.setTimeout(function () {
      var i, sh = '';
      if (isLv12) {
        var totalStr = LV12_TOTAL.toLocaleString('en-US');
        var n12 = lv12Count();
        var nStr = n12.toLocaleString('en-US');
        var perfect = n12 >= LV12_TOTAL;
        clearTitle.textContent = lv12New ? '컬렉션에 등록!' : '이미 등록된 모양';
        clearSub.textContent = lv12New
          ? '새 모양을 컬렉션에 등록했어요! (' + nStr + ' / ' + totalStr + ')'
          : '이미 컬렉션에 있는 모양이에요 (' + nStr + ' / ' + totalStr + ')';
        clearSub.classList.toggle('solution-new', lv12New);
        for (i = 0; i < 3; i++) {
          sh += '<span class="cs-star' + (i < stars ? ' on' : '') + (newStar && i === stars - 1 ? ' new' : '') + '" data-i="' + i + '">★</span>';
        }
        clearStars.innerHTML = sh;
        clearStars.setAttribute('aria-label', '별 ' + stars + '개 (최대 3개)');
        clearStars.setAttribute('data-stars', String(stars));
        clearStars.classList.toggle('new-star', newStar || perfect);
        if (perfect) clearStarMsg.textContent = '완전 정복! ' + nStr + ' / ' + totalStr + ' ★★★';
        else if (newStar) clearStarMsg.textContent = stars >= 3 ? '별 3개 최대 달성! ★★★' : '새 별 획득! ★ ' + stars + '개 · 다음 별까지 ' + (nextT - n12) + '개';
        else if (nextT === null) clearStarMsg.textContent = '최대 별 달성! ★★★';
        else clearStarMsg.textContent = '다음 별까지 ' + (nextT - n12) + '개';
        clearStarMsg.classList.toggle('new', newStar || perfect);
        clearBadge.textContent = lv12New ? '새 모양' : '중복';
        clearBadge.hidden = !lv12New;
        clearCollection.hidden = false;
      } else {
        clearTitle.textContent = level === 1 ? '튜토리얼 완료!' : 'Lv.' + level + ' 완성!';
        clearSub.textContent = 'Lv.' + level + ' · ' + level + '조각 · ' + count + '번째 클리어' + (puzzleId > 0 ? ' · 퍼즐 ' + (puzzleId + 1) : '');
        clearSub.classList.remove('solution-new');
        /* 별 3칸 — 이번에 새로 얻은 별은 반짝 강조 */
        for (i = 0; i < 3; i++) {
          sh += '<span class="cs-star' + (i < stars ? ' on' : '') + (newStar && i === stars - 1 ? ' new' : '') + '" data-i="' + i + '">★</span>';
        }
        clearStars.innerHTML = sh;
        clearStars.setAttribute('aria-label', '별 ' + stars + '개 (최대 3개)');
        clearStars.setAttribute('data-stars', String(stars));
        clearStars.classList.toggle('new-star', newStar);
        if (newStar) {
          clearStarMsg.textContent = stars >= 3 ? '별 3개 최대 달성! ★★★' : '새 별 획득! ★ ' + stars + '개 · 다음 별까지 ' + (nextT - count) + '번';
        } else if (nextT === null) {
          clearStarMsg.textContent = '최대 별 달성! ★★★ (누적 ' + count + '회)';
        } else {
          clearStarMsg.textContent = '다음 별까지 ' + (nextT - count) + '번';
        }
        clearStarMsg.classList.toggle('new', newStar);
        clearBadge.textContent = '새 기록';
        clearBadge.hidden = !isNew;
        clearCollection.hidden = true;
      }
      clearTime.textContent = fmtTime(ms);
      clearHints.textContent = String(hintsUsed);
      clearBest.textContent = fmtTime(save.best[level]);
      if (newStar || (isLv12 && lv12New)) {
        window.setTimeout(function () { Snd.play('star'); }, 620);
      }
      clearNext.hidden = false;
      clearNext.textContent = '다음 퍼즐';
      clearOverlay.hidden = false;
    }, 950);
  }

  function hideClearOverlay() {
    window.clearTimeout(clearTimer);
    if (!clearOverlay.hidden) clearOverlay.hidden = true;
  }

  /* ── 스냅 미리보기 고스트 ────────────────────────────── */
  function clearSnapGhost() {
    if (snapEl && snapEl.parentNode) snapEl.parentNode.removeChild(snapEl);
    snapEl = null;
  }
  /* state: 'ok' = 빈칸(바닥에 쏙 들어감), 'float' = 다른 조각·고정 조각 위(그 자리 위에 얹힘) */
  function setSnapGhost(piece, o, tx, ty, state) {
    clearSnapGhost();
    var or = E.orientation(piece, o);
    var abs = [];
    for (var i = 0; i < or.cells.length; i++) {
      var x = tx + or.cells[i][0], y = ty + or.cells[i][1];
      if (x >= 0 && x < E.COLS && y >= 0 && y < E.ROWS) abs.push(y * E.COLS + x);
    }
    if (!abs.length) return;
    var bb = bboxOfCells(abs);
    var isFloat = state === 'float';
    var holder = document.createElement('div');
    holder.innerHTML = pieceMarkup(piece, bb.rel, bb.w, bb.h, cs, {
      cls: 'snap ' + (isFloat ? 'float' : 'ok'), noLabel: true,
      gloss: !isFloat, style: 'left:' + bb.minX * cs + 'px;top:' + bb.minY * cs + 'px;'
    });
    snapEl = holder.firstChild;
    pieceLayer.appendChild(snapEl);
  }

  /* ── 드래그 앤 드롭 (포인터 이벤트) ──────────────────── */
  /* v6 선택 기반 조작:
   *   ① selected === 그 조각 위에서 시작한 터치 → 드래그 후보(움직이면 이동, 안 움직이면 탭=회전).
   *   ② 빈 곳 · 다른(비선택) 조각 위에서 시작한 터치 → 절대 집지 않는다.
   *      좌우 스와이프면 현재 선택된 조각만 뒤집기, 짧은 탭(<10px)이면 그 조각으로 선택 전환. */
  function onPointerDown(e) {
    if (screen !== 'game' || cleared || !puzzle) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (drag || swipe) return;
    if (!clearOverlay.hidden || !menuSheet.hidden || !helpSheet.hidden || !collectionSheet.hidden || !collectionDetail.hidden) return;
    var t = e.target;
    if (!t || !t.closest) return;
    var slot = t.closest('.tray-slot');
    var hit = null;          // { piece, source: 'board' | 'tray' } — 실제 점유 셀 판정으로 맞은 조각
    var onTrayArea = false;
    if (slot) {
      onTrayArea = true;
      var tp = hitTestTraySlot(slot, e.clientX, e.clientY);
      if (tp) hit = { piece: tp, source: 'tray' };
    } else {
      var bp = hitTestBoardPiece(e.clientX, e.clientY);
      if (bp) hit = { piece: bp, source: 'board' };
    }

    /* ① 선택된 조각 위에서 시작한 터치만 드래그(이동) 후보 */
    if (hit && hit.piece === selected) {
      Snd.unlock();
      if (hit.source === 'tray') {
        var piece = hit.piece;
        var sRect = measurePieceEl(slot.querySelector('svg')) || slot.querySelector('svg').getBoundingClientRect();
        var scale = cs / tcs;
        drag = {
          piece: piece, source: 'tray', o: trayO[piece],
          pointerId: e.pointerId, pointerType: e.pointerType,
          startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY,
          grabX: (e.clientX - sRect.left) * scale, grabY: (e.clientY - sRect.top) * scale,
          moved: false, target: null, valid: false, overBoard: false, center: null,
          lift: e.pointerType === 'touch' ? Math.round(cs * DRAG_LIFT_RATIO) : 0,
          slotEl: slot, orig: null, svg: null
        };
      } else {
        var pp = hit.piece;
        var pl = placements[pp];
        if (!pl) return;
        var cells = E.cellsToBoard(pp, pl.o, pl.x, pl.y);
        if (!cells) return;
        var bb = bboxOfCells(cells);
        var bRect = board.getBoundingClientRect();
        var cellW = bRect.width / E.COLS, cellH = bRect.height / E.ROWS;
        var pLeft = bRect.left + bb.minX * cellW, pTop = bRect.top + bb.minY * cellH;
        drag = {
          piece: pp, source: 'board', o: pl.o,
          pointerId: e.pointerId, pointerType: e.pointerType,
          startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY,
          grabX: e.clientX - pLeft, grabY: e.clientY - pTop,
          moved: false, target: null, valid: false, overBoard: false, center: null,
          lift: e.pointerType === 'touch' ? Math.round(cs * DRAG_LIFT_RATIO) : 0,
          slotEl: null, orig: { o: pl.o, x: pl.x, y: pl.y }, svg: null
        };
      }
      e.preventDefault();
      window.addEventListener('pointermove', onPointerMove, { passive: false });
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
      return;
    }

    /* ② 나머지(빈칸 · 비선택 조각 · 트레이 빈 모서리) → 드래그 없음.
     *   버튼·시트 등 UI 조각은 무시하고, 화면 빈 곳/조각 위에서만 스와이프·짧은 탭 추적. */
    if (!hit) {
      if (!onTrayArea && t.closest('button, .ctl, .sheet-backdrop, .overlay, .coll-card, .clear-card')) return;
      if (!selected) return;
    }
    Snd.unlock();
    swipe = {
      pointerId: e.pointerId, startX: e.clientX, startY: e.clientY,
      lastX: e.clientX, lastY: e.clientY, fired: false, moved: false,
      hitPiece: hit ? hit.piece : null, hitSource: hit ? hit.source : null
    };
    window.addEventListener('pointermove', onSwipeMove, { passive: false });
    window.addEventListener('pointerup', onSwipeUp);
    window.addEventListener('pointercancel', onSwipeCancel);
  }

  function removeDragListeners() {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
  }

  /* v5: 선택된 조각이 있을 때 조각이 아닌 화면 빈 곳을 왼쪽↔오른쪽으로 쓱 밀면 좌우 뒤집기
   * v6: 스와이프는 빈 곳뿐 아니라 다른 조각(비선택)·트레이 빈 모서리 위에서 시작해도 동작한다.
   *     선택된 조각만 뒤집고, 손가락을 댄 다른 조각은 절대 집거나 옮기지 않는다.
   * v7: 좌→우뿐 아니라 우→좌 스와이프도 뒤집기(양방향) — 조건: |Δx| ≥ 48px 이고 |Δx| > |Δy| × 1.4 (세로 이동은 무시) */
  function swipeQualifies(dx, dy) {
    return Math.abs(dx) >= SWIPE_MIN_X && Math.abs(dx) > Math.abs(dy) * SWIPE_SLOPE;
  }
  function fireSwipeFlip() {
    if (!selected || cleared || !puzzle) return false;
    var curO = recordOf(selected);
    if (curO === null) return false;
    var newO = E.flipOrientation(selected, curO);
    applyOrientationChange(selected, placements[selected] ? 'board' : 'tray', newO, 'flip');
    toast('뒤집기');
    return true;
  }
  function onSwipeMove(e) {
    if (!swipe || e.pointerId !== swipe.pointerId) return;
    swipe.lastX = e.clientX; swipe.lastY = e.clientY;
    if (e.cancelable) e.preventDefault();
    var dx = swipe.lastX - swipe.startX, dy = swipe.lastY - swipe.startY;
    if (!swipe.moved && dx * dx + dy * dy >= TAP_MAX_DIST * TAP_MAX_DIST) swipe.moved = true;
    if (!swipe.fired && swipeQualifies(dx, dy)) {
      swipe.fired = true;
      fireSwipeFlip();   // 선택된 조각이 있을 때만 뒤집기 — 시작한 다른 조각은 건드리지 않음
    }
  }
  function onSwipeUp(e) {
    if (!swipe || e.pointerId !== swipe.pointerId) return;
    var s = swipe;
    swipe = null;
    removeSwipeListeners();
    if (!s.fired && swipeQualifies(e.clientX - s.startX, e.clientY - s.startY)) {
      fireSwipeFlip();
      return;
    }
    /* v6: 짧은 탭(이동 < 10px)이면 그 조각으로 선택 전환만 — 회전·이동 없음 */
    var tdx = e.clientX - s.startX, tdy = e.clientY - s.startY;
    if (!s.fired && !s.moved && s.hitPiece && tdx * tdx + tdy * tdy < TAP_MAX_DIST * TAP_MAX_DIST) {
      selectPiece(s.hitPiece);
    }
  }
  function onSwipeCancel(e) {
    if (!swipe || e.pointerId !== swipe.pointerId) return;
    cancelSwipe();
  }
  function removeSwipeListeners() {
    window.removeEventListener('pointermove', onSwipeMove);
    window.removeEventListener('pointerup', onSwipeUp);
    window.removeEventListener('pointercancel', onSwipeCancel);
  }
  function cancelSwipe() {
    removeSwipeListeners();
    swipe = null;
  }

  function buildDragPiece() {
    var or = E.orientation(drag.piece, drag.o);
    dragLayer.innerHTML = pieceMarkup(drag.piece, or.cells, or.w, or.h, cs, { cls: 'drag-piece', gloss: true });
    drag.svg = dragLayer.firstChild;
    if (drag.svg) {
      var b = board.getBoundingClientRect();
      drag.svg.style.left = (b.left - 2000) + 'px';
      drag.svg.style.top = (b.top - 2000) + 'px';
    }
  }

  function beginDragVisual() {
    drag.moved = true;
    selected = drag.piece;   // v6: 드래그는 이미 선택된 조각에서만 시작 (selected === drag.piece)
    if (drag.source === 'tray') {
      if (drag.slotEl) drag.slotEl.classList.remove('selected');
      if (drag.slotEl) drag.slotEl.classList.add('dragging');
      updateHud();
    } else {
      renderBoardPieces(drag.piece);
      renderTray();
      updateHud();
    }
    buildDragPiece();
    dragLayer.hidden = false;
    Snd.play('pick');
  }

  function updateDragVisual() {
    if (!drag || !drag.moved) return;
    var b = board.getBoundingClientRect();
    var or = E.orientation(drag.piece, drag.o);
    var floatLeft = drag.lastX - drag.grabX;
    var floatTop = drag.lastY - drag.grabY - drag.lift;
    if (drag.svg) { drag.svg.style.left = floatLeft + 'px'; drag.svg.style.top = floatTop + 'px'; }
    var ccx = floatLeft + or.w * cs / 2, ccy = floatTop + or.h * cs / 2;
    drag.center = { x: ccx, y: ccy };
    var overBoard = ccx > b.left - cs * 0.55 && ccx < b.right + cs * 0.55 &&
                    ccy > b.top - cs * 0.55 && ccy < b.bottom + cs * 0.55;
    drag.overBoard = overBoard;
    var txRaw = Math.round((floatLeft - b.left) / cs);
    var tyRaw = Math.round((floatTop - b.top) / cs);
    var cl = E.clampToBoard(drag.piece, drag.o, txRaw, tyRaw);
    var tx = cl ? cl.x : txRaw, ty = cl ? cl.y : tyRaw;
    /* v5: 겹치는 칸이 있으면 그 자리 위에 얹힘(floating), 없으면 빈칸에 쏙(placed) */
    var overlap = E.getPieceOverlapCells(puzzle, placements, drag.piece, drag.o, tx, ty);
    var willFloat = overlap.length > 0;
    drag.target = { x: tx, y: ty, o: drag.o, overlap: overlap.length, floating: willFloat, valid: !!cl };
    drag.valid = !!cl;
    if (overBoard) setSnapGhost(drag.piece, drag.o, tx, ty, willFloat ? 'float' : 'ok');
    else clearSnapGhost();
    if (drag.svg) drag.svg.classList.toggle('float', overBoard && willFloat);
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    drag.lastX = e.clientX; drag.lastY = e.clientY;
    if (!drag.moved) {
      var dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
      if (dx * dx + dy * dy < TAP_DIST * TAP_DIST) return;
      beginDragVisual();
    }
    if (e.cancelable) e.preventDefault();
    updateDragVisual();
  }

  function cleanupDragVisual() {
    if (snapEl && snapEl.parentNode) snapEl.parentNode.removeChild(snapEl);
    snapEl = null;
    dragLayer.hidden = true;
    dragLayer.innerHTML = '';
  }

  function cancelDrag() {
    removeDragListeners();
    if (!drag) return;
    var d = drag;
    drag = null;
    cleanupDragVisual();
    if (d.source === 'tray' && d.slotEl) d.slotEl.classList.remove('dragging');
    renderTray();
    renderBoardPieces();
    updateHud();
  }

  function onPointerCancel(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    cancelDrag();
  }

  function onPointerUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    removeDragListeners();
    var d = drag;
    if (!d.moved) {
      drag = null;
      /* v5: 드래그가 아닌 탭 — 선택돼 있지 않으면 선택만, 이미 선택된 조각이면 90° 회전 */
      tapPiece(d.piece, d.source);
      return;
    }
    finishDrag(d);
  }

  function finishDrag(d) {
    drag = null;
    cleanupDragVisual();
    var b = board.getBoundingClientRect();
    var target = d.target;
    var attempted = d.moved && d.overBoard;
    var pieceBelowBoard = d.center && d.center.y > b.bottom + cs * 0.15;

    if (attempted && target && target.valid) {
      if (d.source === 'board' && d.orig && target.x === d.orig.x && target.y === d.orig.y && d.o === d.orig.o) {
        // 제자리로 돌아옴 — 변화 없음
        selected = d.piece;
        Snd.play('drop');
        renderBoardPieces();
        renderTray();
        updateHud();
        emitState();
        return;
      }
      /* v5: 보드 안이면 어디에나 내려놓는다 — 빈칸이면 바닥에 쏙, 겹치면 그 자리 위에 얹힘(floating) */
      var next = E.placeAny(puzzle, placements, d.piece, d.o, target.x, target.y);
      if (next) {
        pushUndo();
        placements = next;
        trayO[d.piece] = d.o;
        selected = d.piece;
        var floating = E.isFloating(puzzle, placements, d.piece);
        if (floating) Snd.play('drop'); else Snd.play('place');
        afterBoardChange(d.piece, floating);
        return;
      }
    }

    // 보드에서 끌어낸 조각을 보드 아래(트레이 쪽)로 내려놓음 → 트레이로 즉시 복귀
    if (d.source === 'board' && pieceBelowBoard) {
      pushUndo();
      placements = E.removeSettled(puzzle, placements, d.piece);
      trayO[d.piece] = d.o;
      selected = d.piece;
      Snd.play('remove');
      renderBoardPieces();
      renderTray();
      updateHud();
      emitState();
      return;
    }
    // 그 외(허공·제자리 근처) — 트레이에서 끌었으면 그 방향을 유지한 채 트레이로 돌아간다
    if (d.source === 'tray') trayO[d.piece] = d.o;
    selected = d.piece;
    Snd.play('drop');
    renderBoardPieces();
    renderTray();
    updateHud();
    emitState();
  }

  /* ── Lv.12 컬렉션 (v5 → v7) ────────────────────────────────
   *   save.lv12Solutions 에 모인 정규화 키(60글자)를 6×10 미니 썸네일 캔버스로 그린다.
   *   v7: 진행률 바(N / 2,339 · X.X%) · #N + 등록 날짜(lv12Meta) · 썸네일 탭 → 큰 6×10 확대 보기.
   *   레벨 선택 화면의 '컬렉션 (N / 2,339)' 버튼에서도 열 수 있고, Lv.12 상단 버튼·클리어 화면에서도 열린다. */
  function drawCollectionThumb(canvas, key) {
    var ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return;
    var S = 12;
    canvas.width = E.COLS * S; canvas.height = E.ROWS * S;
    canvas.style.aspectRatio = E.COLS + ' / ' + E.ROWS;
    for (var y = 0; y < E.ROWS; y++) {
      for (var x = 0; x < E.COLS; x++) {
        var idx = y * E.COLS + x;
        if (E.isBlockedCell(idx)) {
          ctx.fillStyle = '#241c13';
          ctx.fillRect(x * S, y * S, S, S);
          continue;
        }
        var ch = key.charAt(idx);
        ctx.fillStyle = PIECE_COLORS[ch] || '#888';
        ctx.fillRect(x * S, y * S, S, S);
        ctx.strokeStyle = 'rgba(20, 14, 4, .32)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x * S + 0.5, y * S + 0.5, S - 1, S - 1);
      }
    }
  }
  function collectionPercent(n) { return Math.max(0, Math.min(100, (n / LV12_TOTAL) * 100)); }
  function renderCollection() {
    var list = save.lv12Solutions;
    var n = list.length;
    var totalStr = LV12_TOTAL.toLocaleString('en-US');
    var nStr = n.toLocaleString('en-US');
    var pct = collectionPercent(n);
    var pctStr = pct.toFixed(1) + '%';
    collectionCount.textContent = nStr + ' / ' + totalStr + ' · ' + pctStr;
    collectionProgress.setAttribute('aria-valuemax', String(LV12_TOTAL));
    collectionProgress.setAttribute('aria-valuenow', String(n));
    collectionProgress.setAttribute('aria-valuetext', nStr + ' / ' + totalStr + ' · ' + pctStr);
    collectionProgressFill.style.width = (n > 0 ? Math.max(pct, 0.6) : 0).toFixed(2) + '%';
    collectionEmpty.hidden = n > 0;
    collectionGrid.innerHTML = '';
    if (!n) return;
    var frag = document.createDocumentFragment();
    for (var i = 0; i < n; i++) {
      var key = list[i];
      var meta = save.lv12Meta[key] || { n: i + 1, date: '' };
      var date = meta.date || '';
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'coll-item';
      item.setAttribute('data-key', key);
      item.setAttribute('data-index', String(i));
      item.setAttribute('data-n', String(i + 1));
      item.setAttribute('aria-label', '#' + (i + 1) + (date ? ' · ' + date : '') + ' · 모양 확대 보기');
      var cv = document.createElement('canvas');
      cv.className = 'coll-thumb';
      drawCollectionThumb(cv, key);
      item.appendChild(cv);
      var idx = document.createElement('span');
      idx.className = 'coll-idx';
      idx.textContent = '#' + (i + 1);
      item.appendChild(idx);
      if (date) {
        var dt = document.createElement('span');
        dt.className = 'coll-date';
        dt.textContent = date;
        item.appendChild(dt);
      }
      frag.appendChild(item);
    }
    collectionGrid.appendChild(frag);
  }
  /* v7: 썸네일 확대 보기 — 보드 문자열 키를 조각별 5칸으로 묶어 큰 보드에 글자·색으로 그린다 (v10: 보드별 크기·구멍) */
  function drawCollectionDetail(key) {
    var idx = save.lv12Solutions.indexOf(key);
    var meta = save.lv12Meta[key] || {};
    collDetailTitle.textContent = '#' + (idx >= 0 ? idx + 1 : '?');
    collDetailDate.textContent = meta.date ? meta.date + ' 등록' : '';
    var vw = appEl.clientWidth || window.innerWidth || 390;
    var vh = window.innerHeight || 800;
    var dcs = Math.floor(Math.min((vw - 72) / E.COLS, (vh - 320) / E.ROWS));
    dcs = Math.max(20, Math.min(42, dcs));
    var groups = {};
    for (var i = 0; i < key.length; i++) {
      var ch = key.charAt(i);
      if (ch === '.' || E.PIECES.indexOf(ch) < 0) continue;
      if (!groups[ch]) groups[ch] = [];
      groups[ch].push(i);
    }
    var html = '';
    E.PIECES.forEach(function (p) {
      var cells = groups[p];
      if (!cells || cells.length !== 5) return;
      var bb = bboxOfCells(cells);
      html += pieceMarkup(p, bb.rel, bb.w, bb.h, dcs, {
        cls: 'detail-piece', gloss: true,
        style: 'left:' + bb.minX * dcs + 'px;top:' + bb.minY * dcs + 'px;'
      });
    });
    E.BLOCKED.forEach(function (c) {
      var hx = c % E.COLS, hy = Math.floor(c / E.COLS);
      html += '<div class="coll-hole" style="left:' + (hx * dcs) + 'px;top:' + (hy * dcs) + 'px;width:' + dcs + 'px;height:' + dcs + 'px;"></div>';
    });
    collDetailBoard.innerHTML = html;
    collDetailBoard.style.width = (E.COLS * dcs) + 'px';
    collDetailBoard.style.height = (E.ROWS * dcs) + 'px';
    collDetailBoard.style.setProperty('--dcs', dcs + 'px');
    collDetailBoard.setAttribute('aria-label', (B.short || '') + ' 모양 확대 보기');
  }
  function openCollectionDetail(key) {
    if (!key || save.lv12Solutions.indexOf(key) < 0) return;
    drawCollectionDetail(key);
    collectionDetail.hidden = false;
    updateSheetState();
  }
  function hideCollectionDetail() {
    if (collectionDetail.hidden) return;
    collectionDetail.hidden = true;
    updateSheetState();
  }
  function openCollection() {
    if (screen === 'game' && !puzzle) return;
    if (drag) cancelDrag();
    if (swipe) cancelSwipe();
    collectionDetail.hidden = true;
    renderCollection();
    collectionSheet.hidden = false;
    updateSheetState();
  }
  function hideCollection() {
    if (!collectionDetail.hidden) collectionDetail.hidden = true;
    if (collectionSheet.hidden) return;
    collectionSheet.hidden = true;
    updateSheetState();
  }

  /* ── v11 보조기능 — 흑백 카운터 · 연결선 후보 · 자리수 · 풀 수 있나? · ? 체크포인트 ── */
  function helperSignature() {
    if (!puzzle) return '';
    var parts = [];
    for (var i = 0; i < E.PIECES.length; i++) {
      var p = E.PIECES[i], pl = placements[p];
      if (pl) parts.push(p + ':' + pl.o + ',' + pl.x + ',' + pl.y + (E.isFloating(puzzle, placements, p) ? 'f' : ''));
    }
    return boardId + '|' + puzzle.key + '|' + parts.join(';');
  }
  /* 현재 판의 분석 결과 캐시 — 배치가 바뀌면(시그니처 변경) 다시 계산 */
  function ensureHelperCache() {
    var sig = helperSignature();
    if (helpCache.sig !== sig) { helpCache.sig = sig; helpCache.parity = null; helpCache.conn = null; helpCache.counts = null; }
    if (helpState.parity && !helpCache.parity) helpCache.parity = E.checkerboardParity(puzzle, placements);
    if (helpState.candidates && !helpCache.conn) helpCache.conn = E.connectionCandidates(puzzle, placements);
    if (helpState.counts && !helpCache.counts) helpCache.counts = E.piecePlacementCounts(puzzle, placements);
    return helpCache;
  }
  function helperCellStyle(cell) {
    var x = cell % E.COLS, y = Math.floor(cell / E.COLS);
    return 'left:' + (x * cs) + 'px;top:' + (y * cs) + 'px;width:' + cs + 'px;height:' + cs + 'px;';
  }
  /* v12: 흑백 뱃지를 보드 좌우·상하 경계 안으로 클램핑 — 보드(overflow: hidden) 밖으로 삐져나가 잘리지 않게 */
  function clampParityBadges() {
    if (!helperLayer) return;
    var badges = helperLayer.querySelectorAll('.parity-badge');
    var boardW = E.COLS * cs, boardH = E.ROWS * cs, margin = 2;
    for (var i = 0; i < badges.length; i++) {
      var el = badges[i];
      var w = el.offsetWidth, h = el.offsetHeight;
      var cx = parseFloat(el.style.left), cy = parseFloat(el.style.top);
      if (!isFinite(cx) || !isFinite(cy)) continue;
      var minX = w / 2 + margin, maxX = boardW - w / 2 - margin;
      var minY = h / 2 + margin, maxY = boardH - h / 2 - margin;
      var nx = minX > maxX ? boardW / 2 : Math.min(Math.max(cx, minX), maxX);
      var ny = minY > maxY ? boardH / 2 : Math.min(Math.max(cy, minY), maxY);
      if (nx !== cx) el.style.left = nx + 'px';
      if (ny !== cy) el.style.top = ny + 'px';
    }
  }
  /* 보드 위 읽기 전용 레이어: 흑백 뱃지·불가능/X 필수 칠, 후보 알파벳 */
  function renderHelperOverlay() {
    if (!helperLayer) return;
    if (screen !== 'game' || !puzzle) { helperLayer.innerHTML = ''; return; }
    var cache = ensureHelperCache();
    var html = '';
    if (helpState.parity && cache.parity) {
      cache.parity.components.forEach(function (comp) {
        var i;
        if (comp.impossible || comp.xRequired) {
          var ccls = 'helper-cell' + (comp.impossible ? ' parity-bad' : ' parity-xreq');
          for (i = 0; i < comp.cells.length; i++) html += '<div class="' + ccls + '" style="' + helperCellStyle(comp.cells[i]) + '"></div>';
        }
        var cx = 0, cy = 0;
        for (i = 0; i < comp.cells.length; i++) { cx += comp.cells[i] % E.COLS; cy += Math.floor(comp.cells[i] / E.COLS); }
        cx /= comp.cells.length; cy /= comp.cells.length;
        var best = comp.cells[0], bd = Infinity;
        for (i = 0; i < comp.cells.length; i++) {
          var bx = comp.cells[i] % E.COLS, by = Math.floor(comp.cells[i] / E.COLS);
          var dd = (bx - cx) * (bx - cx) + (by - cy) * (by - cy);
          if (dd < bd) { bd = dd; best = comp.cells[i]; }
        }
        var label = '흑 ' + comp.black + ' · 백 ' + comp.white;
        if (comp.impossible) label += ' ⚠️';
        else if (comp.xRequired) label += ' · X 필수';
        var bcls = 'parity-badge' + (comp.impossible ? ' bad' : (comp.xRequired ? ' xreq' : ''));
        var bx2 = best % E.COLS, by2 = Math.floor(best / E.COLS);
        html += '<div class="' + bcls + '" style="left:' + ((bx2 + 0.5) * cs) + 'px;top:' + ((by2 + 1) * cs - 8) + 'px;">' + label + '</div>';
      });
    }
    if (helpState.candidates && cache.conn) {
      cache.conn.groups.forEach(function (g) {
        if (g.size > 5) {
          var cx = 0, cy = 0, i;
          for (i = 0; i < g.cells.length; i++) { cx += g.cells[i] % E.COLS; cy += Math.floor(g.cells[i] / E.COLS); }
          cx /= g.cells.length; cy /= g.cells.length;
          html += '<div class="cand-badge" style="left:' + ((cx + 0.5) * cs) + 'px;top:' + ((cy + 0.5) * cs) + 'px;">후보 없음 ✕</div>';
          return;
        }
        if (g.candidates.length > 3) return;
        var text = g.candidates.length === 0 ? '✕' : g.candidates.join('');
        var cls = g.candidates.length === 1 ? ' one' : (g.candidates.length === 0 ? ' zero' : ' multi');
        for (var j = 0; j < g.cells.length; j++) {
          html += '<div class="helper-cell cand-cell' + cls + '" style="' + helperCellStyle(g.cells[j]) + '"><span>' + text + '</span></div>';
        }
      });
    }
    helperLayer.innerHTML = html;
    clampParityBadges();
  }
  function updateHelperControls() {
    if (btnHelpParity) btnHelpParity.setAttribute('aria-pressed', helpState.parity ? 'true' : 'false');
    if (btnHelpCand) btnHelpCand.setAttribute('aria-pressed', helpState.candidates ? 'true' : 'false');
    if (btnHelpCounts) btnHelpCounts.setAttribute('aria-pressed', helpState.counts ? 'true' : 'false');
    var sig = helperSignature();
    var resultActive = !!(solveState.result && puzzle && solveState.result.sig === sig);
    if (btnHelpSolve) {
      btnHelpSolve.textContent = '풀 수 있나?';
      btnHelpSolve.setAttribute('aria-pressed', resultActive ? 'true' : 'false');
      btnHelpSolve.disabled = !puzzle || cleared;
    }
    var hasCp = !!(checkpoint && puzzle && checkpoint.key === puzzle.key);
    if (btnCheckRestore) btnCheckRestore.disabled = !hasCp || cleared;
    if (btnCheckClear) btnCheckClear.hidden = !hasCp;
    if (board) board.classList.toggle('show-checker', !!helpState.parity);
    var msgs = [];
    if (resultActive) msgs.push(solveState.result.text);
    var cache = helpCache, fl = 0;
    if (helpState.parity && cache.parity) fl = Math.max(fl, cache.parity.floating.length);
    if (helpState.candidates && cache.conn) fl = Math.max(fl, cache.conn.floating.length);
    if (helpState.counts && cache.counts) fl = Math.max(fl, cache.counts.floating.length);
    if (fl > 0) msgs.push('겹쳐 놓은 조각 ' + fl + '개는 계산에서 뺐어요');
    if (helperStatus) { helperStatus.textContent = msgs.join(' · '); helperStatus.hidden = !msgs.length; }
  }
  function refreshHelpers() {
    if (!puzzle) {
      if (helperLayer) helperLayer.innerHTML = '';
      updateHelperControls();
      return;
    }
    renderHelperOverlay();
    updateHelperControls();
  }
  function toggleHelper(kind) {
    if (screen !== 'game' || !puzzle) return;
    helpState[kind] = !helpState[kind];
    Snd.play('select');
    renderTray();
    refreshHelpers();
    emitState();
  }
  function runSolvableCheck() {
    if (screen !== 'game' || !puzzle || cleared) return;
    if (solveState.key !== puzzle.key) { solveState.key = puzzle.key; solveState.result = null; }
    /* v12: 횟수 제한 없음(무제한) — 누를 때마다 그때 배치로 다시 계산해 결과만 보여 준다 */
    var res = E.canSolve(puzzle, placements, { maxNodes: SOLVE_MAX_NODES });
    var sig = helperSignature();
    if (res.status === 'timeout') solveState.result = { sig: sig, status: 'timeout', text: '판이 너무 비어 있어요 — 조각을 더 놓고 다시 물어보세요' };
    else if (res.status === 'solvable') solveState.result = { sig: sig, status: 'solvable', text: '아직 풀 수 있어요 ✓' };
    else solveState.result = { sig: sig, status: 'unsolvable', text: '지금 배치로는 풀 수 없어요 ✕' };
    Snd.play(res.status === 'solvable' ? 'place' : (res.status === 'unsolvable' ? 'invalid' : 'select'));
    toast(solveState.result.text);
    refreshHelpers();
    emitState();
  }
  /* ? 체크포인트 — 보드별 저장 키에 퍼즐 키까지 함께 저장(다른 퍼즐에선 비활성) */
  function loadCheckpoint() {
    checkpoint = null;
    try {
      var raw = window.localStorage && window.localStorage.getItem(checkpointStorageKey());
      if (!raw) return;
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object' || typeof o.key !== 'string') return;
      if (!o.placements || typeof o.placements !== 'object' || !o.trayO || typeof o.trayO !== 'object') return;
      var pl = {}, tr = {}, i;
      for (i = 0; i < E.PIECES.length; i++) {
        var p = E.PIECES[i], src = o.placements[p];
        if (!src || typeof src !== 'object') continue;
        var oo = Math.floor(Number(src.o)), x = Math.floor(Number(src.x)), y = Math.floor(Number(src.y));
        if (!(oo >= 0 && oo < E.orientationCount(p)) || !isFinite(x) || !isFinite(y)) continue;
        var rec = { o: oo, x: x, y: y };
        if (typeof src.floating === 'boolean') rec.floating = src.floating;
        pl[p] = rec;
      }
      for (i = 0; i < E.PIECES.length; i++) {
        var p2 = E.PIECES[i], to = o.trayO[p2];
        if (to === undefined) continue;
        var o2 = Math.floor(Number(to));
        if (o2 >= 0 && o2 < E.orientationCount(p2)) tr[p2] = o2;
      }
      checkpoint = { key: o.key, placements: pl, trayO: tr };
    } catch (e) { checkpoint = null; }
  }
  function persistCheckpoint() {
    try {
      if (!window.localStorage) return;
      if (checkpoint) window.localStorage.setItem(checkpointStorageKey(), JSON.stringify(checkpoint));
      else window.localStorage.removeItem(checkpointStorageKey());
    } catch (e) {}
  }
  function markCheckpoint() {
    if (screen !== 'game' || !puzzle || cleared) return;
    checkpoint = { key: puzzle.key, placements: E.clonePlacements(placements), trayO: shallowCopy(trayO) };
    persistCheckpoint();
    Snd.play('place');
    toast('찍어 뒀어요 — 복귀로 돌아가요');
    updateHelperControls();
    emitState();
  }
  function restoreCheckpoint() {
    if (screen !== 'game' || !puzzle || cleared) return;
    if (!checkpoint || checkpoint.key !== puzzle.key) return;
    pushUndo();
    placements = E.clonePlacements(checkpoint.placements);
    trayO = shallowCopy(checkpoint.trayO);
    selected = null; hintPiece = null; popPiece = null; cleared = false;
    if (swipe) cancelSwipe();
    Snd.play('undo');
    renderBoardPieces();
    renderTray();
    updateHud();
    emitState();
    toast('찍어 둔 지점으로 돌아왔어요');
  }
  function clearCheckpoint() {
    if (!checkpoint) return;
    checkpoint = null;
    persistCheckpoint();
    Snd.play('remove');
    toast('찍기 지점을 지웠어요');
    updateHelperControls();
    emitState();
  }

  /* ── 이벤트 연결 ─────────────────────────────────────── */
  levelGrid.addEventListener('click', function (e) {
    var tile = e.target && e.target.closest ? e.target.closest('.level-tile') : null;
    if (!tile) return;
    var lv = parseInt(tile.getAttribute('data-level'), 10);
    if (lv) startLevel(lv);
  });
  btnHowto.addEventListener('click', openHelp);
  levelsCollection.addEventListener('click', openCollection);
  btnTopHelp.addEventListener('click', onTopHelp);
  tutNext.addEventListener('click', tutorialStepNext);
  tutClose.addEventListener('click', function () { tutorial.visible = false; hideTutHint(); renderTutorial(); renderTray(); renderBoardPieces(); emitState(); });
  levelsSfx.addEventListener('click', toggleSfxSound);
  levelsBgm.addEventListener('click', toggleBgmSound);
  btnBack.addEventListener('click', goLevels);
  btnMenu.addEventListener('click', openMenu);
  btnCollection.addEventListener('click', openCollection);
  collectionClose.addEventListener('click', hideCollection);
  collectionSheet.addEventListener('click', function (e) { if (e.target === collectionSheet) hideCollection(); });
  collectionGrid.addEventListener('click', function (e) {
    var item = e.target && e.target.closest ? e.target.closest('.coll-item') : null;
    if (!item) return;
    openCollectionDetail(item.getAttribute('data-key'));
  });
  collectionDetailClose.addEventListener('click', hideCollectionDetail);
  collectionDetail.addEventListener('click', function (e) { if (e.target === collectionDetail) hideCollectionDetail(); });
  btnRotate.addEventListener('click', doRotate);
  btnFlip.addEventListener('click', doFlip);
  btnRemove.addEventListener('click', doRemove);
  btnUndo.addEventListener('click', doUndo);
  btnHint.addEventListener('click', doHint);
  /* v11 보조기능 버튼 */
  if (btnHelpParity) btnHelpParity.addEventListener('click', function () { toggleHelper('parity'); });
  if (btnHelpCand) btnHelpCand.addEventListener('click', function () { toggleHelper('candidates'); });
  if (btnHelpCounts) btnHelpCounts.addEventListener('click', function () { toggleHelper('counts'); });
  if (btnHelpSolve) btnHelpSolve.addEventListener('click', runSolvableCheck);
  if (btnCheckMark) btnCheckMark.addEventListener('click', markCheckpoint);
  if (btnCheckRestore) btnCheckRestore.addEventListener('click', restoreCheckpoint);
  if (btnCheckClear) btnCheckClear.addEventListener('click', clearCheckpoint);

  /* v7: 클리어 화면의 '다음 퍼즐' — 방금 클리어해서 자동 전진된 nextPuzzleIds[level] 의 새 퍼즐을 바로 연다.
   *     플레이 중 수동으로 퍼즐을 건너뛰는 '다른 퍼즐' 버튼·메뉴 항목·함수는 없다. */
  clearNext.addEventListener('click', function () { startLevel(level); });
  clearCollection.addEventListener('click', openCollection);
  clearLevels.addEventListener('click', goLevels);

  menuReset.addEventListener('click', function () { hideMenu(); doReset(); toast('처음 상태로 되돌렸어요'); });
  menuHelp.addEventListener('click', function () { hideMenu(); openHelp(); });
  menuSfx.addEventListener('click', toggleSfxSound);
  menuBgm.addEventListener('click', toggleBgmSound);
  menuLevels.addEventListener('click', function () { hideMenu(); goLevels(); });
  menuBoards.addEventListener('click', function () { hideMenu(); goLevels(); });
  boardTabs.addEventListener('click', function (e) {
    var tab = e.target && e.target.closest ? e.target.closest('.board-tab') : null;
    if (!tab) return;
    switchBoard(tab.getAttribute('data-board'));
  });
  window.addEventListener('popstate', function () {
    var id = boardFromUrl();
    if (id !== boardId) switchBoard(id);
  });
  menuSheet.addEventListener('click', function (e) { if (e.target === menuSheet) hideMenu(); });
  helpClose.addEventListener('click', hideHelp);
  helpSheet.addEventListener('click', function (e) { if (e.target === helpSheet) hideHelp(); });

  trayInner.addEventListener('click', function (e) {
    if (e.detail !== 0) return; // 키보드(Enter/Space)로 누른 경우만
    var slot = e.target && e.target.closest ? e.target.closest('.tray-slot') : null;
    if (slot) tapPiece(slot.getAttribute('data-piece'), 'tray');
  });

  screenGame.addEventListener('pointerdown', onPointerDown, { passive: false });
  screenGame.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  document.addEventListener('visibilitychange', function () { syncTimer(); });
  window.addEventListener('pagehide', function () { pageSuspended = true; if (drag) cancelDrag(); if (swipe) cancelSwipe(); syncTimer(); });
  window.addEventListener('pageshow', function () { pageSuspended = false; syncTimer(); });

  var resizeRaf = 0;
  window.addEventListener('resize', function () {
    if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
    resizeRaf = window.requestAnimationFrame(function () {
      resizeRaf = 0;
      if (drag) cancelDrag();
      if (swipe) cancelSwipe();
      if (screen === 'game' && puzzle) fitLayout();
    });
  });
  window.addEventListener('orientationchange', function () {
    window.setTimeout(function () {
      if (drag) cancelDrag();
      if (swipe) cancelSwipe();
      if (screen === 'game' && puzzle) fitLayout();
    }, 120);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!collectionDetail.hidden) { hideCollectionDetail(); return; }
      if (!collectionSheet.hidden) { hideCollection(); return; }
      if (!helpSheet.hidden) { hideHelp(); return; }
      if (!menuSheet.hidden) { hideMenu(); return; }
      if (drag) { cancelDrag(); return; }
      if (swipe) { cancelSwipe(); return; }
      if (screen === 'game' && selected) { selected = null; renderTray(); renderBoardPieces(); updateHud(); emitState(); }
      return;
    }
    if (screen !== 'game' || cleared || !clearOverlay.hidden) return;
    if (!menuSheet.hidden || !helpSheet.hidden || !collectionSheet.hidden || !collectionDetail.hidden) return;
    var k = (e.key || '').toLowerCase();
    if (k === 'r') { e.preventDefault(); doRotate(); }
    else if (k === 'f') { e.preventDefault(); doFlip(); }
    else if (k === 'x' || k === 'backspace' || k === 'delete') { e.preventDefault(); doRemove(); }
    else if (k === 'u' || k === 'z') { e.preventDefault(); doUndo(); }
    else if (k === 'h') { e.preventDefault(); doHint(); }
  });

  /* ── 공개 상태 (향후 온라인 대전 연동용) ─────────────── */
  window.PentominoGame = {
    version: 12,
    getState: getState,
    getBoardId: function () { return boardId; },
    switchBoard: switchBoard,
    getPuzzle: function () { return puzzle; },
    createPuzzle: function (lv, pid) { return E.generatePuzzle(lv, pid, SOL); },
    getSave: function () { return JSON.parse(JSON.stringify(save)); },
    startLevel: startLevel,
    openCollection: openCollection,
    openCollectionDetail: openCollectionDetail,
    hitTestBoardPiece: hitTestBoardPiece,
    boardCellFromPoint: boardCellFromPoint,
    pickPieceAtCell: function (col, row) { return E.pickPieceAtCell({ puzzle: puzzle, placements: placements, selected: selected }, col, row); },
    helperAnalysis: function () {
      return { parity: E.checkerboardParity(puzzle, placements), conn: E.connectionCandidates(puzzle, placements), counts: E.piecePlacementCounts(puzzle, placements) };
    },
    canSolveNow: function (opts) { return E.canSolve(puzzle, placements, opts); },
    getHelpers: function () { return { parity: helpState.parity, candidates: helpState.candidates, counts: helpState.counts, solveUnlimited: true, checkpoint: !!(checkpoint && puzzle && checkpoint.key === puzzle.key) }; }
  };

  /* ── 초기화 ──────────────────────────────────────────── */
  function init() {
    // 히어로 마크: 앰버 X 조각
    try {
      var xo = E.orientation('X', 0);
      heroMark.innerHTML = pieceMarkup('X', xo.cells, xo.w, xo.h, 21, { gloss: true, noLabel: true, style: '--c:#ecb94a;' });
    } catch (e) {}
    Snd.onChange(renderSoundLabels);
    renderSoundLabels();
    syncBoardUi();
    showScreen('levels');
  }
  init();
})();
