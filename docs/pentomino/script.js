/* 펜토미노 — script.js · 화면·입력·상태·저장 (v24)
 *  · v24 3보드 레벨 통일: 8×8h 도 6×10·5×12 와 똑같이 Lv.1~8 + 컬렉션 Lv.9(실제 12 · 12조각 빈 판) ·
 *      최대 별 27×3 = 81 · ach_stars_90 → ach_stars_81 (ach_stars_108 · ach_stars_90 수령 기록 이어 받기) ·
 *      Lv.10 퀘스트/업적 → Lv.8 기준(monthly_lv8_3 · ach_lv8_clear) — 월간 'Lv.8 이상 3회 클리어' · 업적 'Lv.8 이상 첫 클리어' ·
 *      옛 8×8h Lv.9~11 클리어 기록은 별 합계에서 제외(저장은 그대로) · 8×8h 도움말 Lv.9 컬렉션 · getState·version 24.
 *  · v23 직사각형 우선 출제(selectRegionCandidate) — 빈칸(Lv.1~6)·고정 도형(Lv.7~8)을 바운딩 박스에 꽉 찬 직사각형에 가깝게.
 *  · v21 상점 힌트 3종을 볼륨 바(슬라이더)로 수량 조절해 한 번에 여러 개 구매:
 *      각 행에 <input type="range" class="qty-slider"> (min 1 · max Math.max(1, Math.min(99, Math.floor(gems / unitPrice))),
 *      보석이 단가보다 적으면 slider.disabled · value 1 · 구매 버튼 disabled). 슬라이더를 움직이면 `×N · N개 · 💎 합계`와
 *      버튼 `💎 합계 구매`가 실시간으로 갱신된다. 구매 시 qty 검증(1 <= qty · gems >= qty * unitPrice) → gems -= qty * price ·
 *      wallet[kind] += qty · 저장(writeQuestState) · 효과음 · 토스트 '후보 (30초) N개를 구매했어요!' · 각 행 max 재계산 · 수량 1로 초기화.
 *      getState·version 21.  v22: 보드별 레벨 목록(6×10·5×12 Lv.1~8 + 컬렉션 Lv.9 · 8×8h Lv.1~12) · 별 최대 90 · ach_stars_90.  v24: 3보드 Lv.1~9 통일 · 별 최대 81 · ach_stars_81.
 *  · v20 정답 1개는 클리어 전이면 트레이가 비어 있어도(모든 조각이 보드에 얹힘·겹침 · 미클리어) 항상 활성:
 *      updateHud 의 btnHint.disabled = cleared (이전 pc >= missing.length 로 비활성) · doHint 초입의 remaining.length 조기 return 제거.
 *      solvable 이면 solution 키(얹힘 등 아직 확정 안 된 조각)를 순환하고, unsolvable 이면 originalHintOrder 원본 기준 첫 조각을
 *      최상단 고스트(z-index 40)로 표시 + 힌트 1개 차감 + '지금 배치로는 풀 수 없어요 — 원본 기준 X 조각 자리예요' 토스트.
 *      getState·version 20.
 *  · v19 테스트 광고 1초(AD_SECONDS = 1) · 광고 완료 → 보석 지급 창(모달): 0초에 1회만 지급(gems += 20 · ad.count += 1 · 저장 · 효과음),
 *      같은 모달에 `💎 +20 보석 지급 완료!` · `보유 💎 N` · `확인` 버튼(확인 · 배경 탭 · Esc 로 닫기 · 확인 눌러도 중복 지급 없음).
 *      업적 확장(기존 6 + 신규 8 = 14): 별 누적 10/36/72/81 (💎 +20/+40/+80/+150 · 3보드 합산 최대 81개) ·
 *      컬렉션 100개(💎 +80 · 3보드 합산) · 8×8 구멍 65/65(💎 +100) · 5×12 1,010/1,010(💎 +200) · 6×10 2,339/2,339(💎 +300).
 *      진행도는 기존 보드별 저장(pentomino.save.v1 · .5x12 · .8x8h)에서 별 개수 · 컬렉션 수를 계산 · getState·version 19.
 *      정답 1개 고스트: 고정·바닥·얹힘·선택 조각 등 모든 보드 조각 위(z-index 40 · 반투명 채움 + 뚜렷한 점선 테두리 ·
 *      pieceLayer 맨 끝) · unsolvable 이어도 원본 해답(puzzle.solution) 기준으로 아직 제자리에 놓이지 않은 첫 조각을
 *      hintPiece 로 골라 1개 차감 후 고스트 표시(다시 누르면 다음 조각 순환 · 토스트 '지금 배치로는 풀 수 없어요 — 원본 기준 X 조각 자리예요').
 *  · v18 보석(💎) · 상점 · 퀘스트 · `후보` 30초 타이머 — 3보드 공통 저장 `pentomino.quests.v1` (보드별 저장 키는 그대로):
 *      { gems(초기 1000), wallet{candidates:100, solve:100, hint:100}, ad{day, count}, daily{day, progress, claimed},
 *        monthly{month, progress, claimed}, ach{claimed} }. 설정 상수(AD_REWARD_GEMS · AD_DAILY_LIMIT · AD_SECONDS ·
 *      HINT_PRICES · CANDIDATE_SECONDS)는 상단에 모아 둠.
 *      보조 3버튼은 보유량 1개씩 차감: 후보 = 30초 카운트다운(자동 OFF · 수동 OFF 환불 없음), 풀 수 있나? = E.canSolve
 *      (timeout 미차감), 정답 1개 = solveFromCurrent(unsolvable 미차감). 0개면 흐림 처리 + 상점 안내 토스트.
 *      상점 시트: 💎 보유량 · 광고 보고 💎 +20 (하루 5회 · 3초 모의 광고 모달) · 힌트 구매(후보 10 · 풀 수 있나? 20 · 정답 1개 40).
 *      퀘스트 시트: 일간 2 (Lv.4 이상 💎+5 · Lv.7 이상 💎+10) · 월간 3 (Lv.7 이상 5회 💎+20 · Lv.8 이상 3회 💎+40 ·
 *      노힌트 Lv.7 이상 3회 💎+40) · 업적 6 (첫 클리어 10 · 3보드 클리어 20 · Lv.8 첫 클리어 40 · 컬렉션 수집 1/10/50 → 40/40/80).
 *      업적은 기존 보드별 저장 진행으로 자동 인식 · 받기를 눌러야 gems 증가 · 날짜/월 바뀌면 일간·월간·광고 초기화.
 *      레벨 화면: 💎 배지 · 퀘스트(미수령 빨간 점) · 상점 버튼 / 게임 메뉴(…): 퀘스트 · 상점 행 / getState·version 18.
 *  · v17 Lv.1 튜토리얼 배너 이전/다음 — '이전' 버튼(tutPrev)으로 한 단계 뒤로(1단계에서는 비활성),
 *      '다음' 버튼(tutNext)으로 한 단계 앞으로(4단계에서는 비활성 — 다음으로 배너가 닫히지 않고 × 로만 닫힘).
 *      단계 이동 시 문구·도트·카운트 즉시 갱신 · 튕김 힌트(tutHint) 숨김 · 실제 조작 자동 진행은 그대로.
 *  · v16 정답 1개 = 현재 배치 기준 — doHint 가 E.solveFromCurrent(puzzle, placements, { maxNodes: SOLVE_MAX_NODES }) 로
 *      지금 배치에서 실제로 완성되는 해답 1개를 구해 hintSolution = { sig, status, solution } 에 캐시하고,
 *      solvable 이면 그 해답의 남은 조각 자리만 고스트로 표시한다. unsolvable 이면 고스트 없이 안내 토스트,
 *      timeout 이면 기존처럼 puzzle.solution 원본 해답 기준으로 표시(+안내). 배치·리셋·레벨 변경 시 캐시 무효화.
 *  · v16 트레이 윗부분 잘림 방지 — refitTrayIfNeeded 에서 fitTrayScale 로도 안 들어가면 fitLayout 으로 보드(cs)를 줄여
 *      트레이 공간 확보(layoutBusy 재귀 가드 · fitLayout cs 하한 26→20 · 상태 줄 변화 시 layoutPending 으로 한 번 더 맞춤) ·
 *      .tray safe center + overflow-y: auto 안전장치.
 *  · v14 보조기능 3버튼 — 자릿수 보조기능 삭제(트레이 자릿수 배지 · 자릿수 상태 값 · 도움말 문구) →
 *      보조 바는 후보 · 풀 수 있나?(무제한) · 정답 1개 한 줄 배치. 트레이 동적 확대(fitTrayScale)·슬롯 전체+18px 빈틈
 *      터치 인식·선택 테두리 여유 패딩(.tray 12px)은 v13 그대로.
 *  · v13 트레이(아래 보관 영역): 슬롯 상자 전체 터치 인식 확대(최소 44px · tcs 비례 패딩 · 바로 바깥 18px 빈틈까지
 *      가장 가까운 슬롯으로 잡는다 — 보드 위 셀 단위 히트 판정은 그대로) · 보드별 트레이 동적 스케일(fitTrayScale:
 *      트레이 영역·남은 조각 수에 맞춰 상한 보드 한 칸×0.9 · 하한 비율 0.34 · 이분 탐색) ·
 *      들어가는지 판정 때 트레이 패딩을 빼고 슬롯 실제 사각형으로 확인.
 *  · v12 보조기능 — 후보 · 풀 수 있나?(무제한 · 라벨 '(3)' 카운터 제거) · 정답 1개(기존 힌트 버튼을 보조 바로 옮기고
 *      컨트롤 행의 중복 힌트 버튼 삭제): 흑백 카운터 · ? 찍기/복귀/지우기 체크포인트는 삭제.
 *      후보: 연결선 그룹 병합 후 후보 3개 이하 그룹만 알파벳 표시 (1개 강조 · 0개 빨간 ✕) (E.connectionCandidates)
 *      풀 수 있나?: 노드 상한 백트래킹으로 풀 수 있는지만 응답 (해답 비공개 · 횟수 제한 없음) (E.canSolve)
 *      정답 1개(힌트 버튼): 남은 조각 하나의 해답 자리 고스트 표시 (doHint)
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

  /* ── v18 보석 · 상점 · 퀘스트 설정 (숫자만 바꾸면 밸런스 조정) ─────────── */
  var QUEST_KEY = 'pentomino.quests.v1';      // 3보드 공통 저장 키 — 보드별 저장 키(pentomino.save.v1*)는 그대로
  var AD_REWARD_GEMS = 20;                    // 광고 1회 보상 💎 (테스트용 20 · 추후 5로 줄일 예정)
  var AD_DAILY_LIMIT = 5;                     // 하루 광고 최대 횟수
  var AD_SECONDS = 1;                         // 모의 광고 재생 시간(초) — 테스트용 1초
  var HINT_PRICES = { candidates: 10, solve: 20, hint: 40 };   // 힌트 1개당 가격(💎)
  var CANDIDATE_SECONDS = 30;                 // 후보 힌트 유지 시간(초)
  var HINT_KINDS = ['candidates', 'solve', 'hint'];
  var HINT_LABELS = { candidates: '후보 (30초)', solve: '풀 수 있나?', hint: '정답 1개' };
  var QUEST_INITIAL_GEMS = 1000;              // 테스트용 초기 보석
  var QUEST_INITIAL_WALLET = { candidates: 100, solve: 100, hint: 100 };   // 테스트용 초기 보유량
  var QUEST_DEFS = [
    { id: 'daily_lv4', group: 'daily', title: 'Lv.4 이상 1회 클리어', target: 1, reward: 5 },
    { id: 'daily_lv7', group: 'daily', title: 'Lv.7 이상 1회 클리어', target: 1, reward: 10 },
    { id: 'monthly_lv7_5', group: 'monthly', title: 'Lv.7 이상 5회 클리어', target: 5, reward: 20 },
    { id: 'monthly_lv8_3', group: 'monthly', title: 'Lv.8 이상 3회 클리어', target: 3, reward: 40 },
    { id: 'monthly_nohint_lv7_3', group: 'monthly', title: '노힌트 Lv.7 이상 3회 클리어', target: 3, reward: 40 },
    { id: 'ach_first_clear', group: 'ach', title: '첫 클리어', target: 1, reward: 10 },
    { id: 'ach_all_boards', group: 'ach', title: '3개 보드 모두 1회 이상 클리어', target: 3, reward: 20 },
    { id: 'ach_lv8_clear', group: 'ach', title: 'Lv.8 이상 첫 클리어', target: 1, reward: 40 },
    { id: 'ach_lv12_1', group: 'ach', title: '컬렉션 고유 해답 1개 수집', target: 1, reward: 40 },
    { id: 'ach_lv12_10', group: 'ach', title: '컬렉션 고유 해답 10개 수집', target: 10, reward: 40 },
    { id: 'ach_lv12_50', group: 'ach', title: '컬렉션 고유 해답 50개 수집', target: 50, reward: 80 },
    { id: 'ach_stars_10', group: 'ach', title: '누적 별 10개 달성', target: 10, reward: 20 },
    { id: 'ach_stars_36', group: 'ach', title: '누적 별 36개 달성', target: 36, reward: 40 },
    { id: 'ach_stars_72', group: 'ach', title: '누적 별 72개 달성', target: 72, reward: 80 },
    { id: 'ach_stars_81', group: 'ach', title: '전체 별 81개 완전 정복', target: 81, reward: 150 },
    { id: 'ach_coll_100', group: 'ach', title: '컬렉션 고유 해답 100개 수집', target: 100, reward: 80 },
    { id: 'ach_coll_65_8x8h', group: 'ach', title: '8×8 가운데 구멍 컬렉션 완전 정복', target: 65, reward: 100 },
    { id: 'ach_coll_1010_5x12', group: 'ach', title: '5×12 세로 컬렉션 완전 정복', target: 1010, reward: 200 },
    { id: 'ach_coll_2339_6x10', group: 'ach', title: '6×10 클래식 컬렉션 완전 정복', target: 2339, reward: 300 }
  ];
  var QUEST_GROUPS = ['daily', 'monthly', 'ach']; 
  var QUEST_GROUP_LABELS = { daily: '일간', monthly: '월간', ach: '업적' };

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
  var tutBanner = $('tutBanner'), tutDots = $('tutDots'), tutCount = $('tutCount'), tutGoal = $('tutGoal'), tutText = $('tutText'), tutHint = $('tutHint'), tutPrev = $('tutPrev'), tutNext = $('tutNext'), tutClose = $('tutClose');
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
  /* v11 보조기능 DOM (v14: 후보 · 풀 수 있나? · 정답 1개 3개 — 자릿수 삭제) */
  var helperLayer = $('helperLayer'), helperStatus = $('helperStatus');
  var btnHelpCand = $('btnHelpCand'), btnHelpSolve = $('btnHelpSolve');
  /* v18 보석 · 상점 · 퀘스트 DOM */
  var levelsGemsNum = $('levelsGemsNum'), levelsQuests = $('levelsQuests'), levelsQuestBadge = $('levelsQuestBadge'), levelsStore = $('levelsStore');
  var levelsStars = $('levelsStars'), levelsStarsNum = $('levelsStarsNum');
  var menuQuests = $('menuQuests'), menuQuestBadge = $('menuQuestBadge'), menuStore = $('menuStore');
  var storeSheet = $('storeSheet'), storeClose = $('storeClose'), storeCloseBtn = $('storeCloseBtn'), storeGems = $('storeGems'), storeWallet = $('storeWallet');
  var btnWatchAd = $('btnWatchAd'), adCount = $('adCount');
  var buyBtns = Array.prototype.slice.call(document.querySelectorAll('.buy-btn'));
  /* v21 볼륨 바(수량 슬라이더) · 실시간 합계 · 구매 버튼을 종류별로 모아 둔다 */
  var qtySliders = {}, qtySums = {}, buyBtnsByKind = {};
  HINT_KINDS.forEach(function (k) {
    qtySliders[k] = $('qty-' + k);
    qtySums[k] = $('sum-' + k);
  });
  buyBtns.forEach(function (btn) { buyBtnsByKind[btn.getAttribute('data-kind')] = btn; });
  var questSheet = $('questSheet'), questClose = $('questClose'), questCloseBtn = $('questCloseBtn'), questList = $('questList'), questTabs = $('questTabs'), questGems = $('questGems');
  var qtabBadges = { daily: $('qtabDailyBadge'), monthly: $('qtabMonthlyBadge'), ach: $('qtabAchBadge') };
  var adModal = $('adModal'), adLine = $('adLine'), adCountdown = $('adCountdown');
  var adWatch = $('adWatch'), adReward = $('adReward'), adRewardTitle = $('adRewardTitle'), adRewardOwned = $('adRewardOwned'), adRewardOk = $('adRewardOk');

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
  function loadSave(key) {
    key = key || activeSaveKey;
    var s = { v: 3, cleared: {}, clearedCounts: {}, best: {}, puzzleIds: {}, nextPuzzleIds: {}, lv12Solutions: [], lv12Meta: {} };
    try {
      var raw = window.localStorage && window.localStorage.getItem(key);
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
    achSummaryCache = null;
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

  /* ── v22 보드별 레벨 표시 매핑 ─────────────────────────────
   *  level 변수는 지금까지처럼 '실제 레벨 = 빠진 조각 수'(1..12 · 저장 키도 실제 레벨 그대로).
   *  화면에 보이는 번호만 보드별 목록의 순번이다 — v24: 3보드 모두 실제 12 = 표시 Lv.9(컬렉션). */
  function displayLevelOf(lv) {
    if (B && B.displayOf) { var d = B.displayOf(lv); if (d) return d; }
    return lv;
  }
  function boardLevelList() {
    if (B && B.levels) return B.levels();
    var a = []; for (var i = 1; i <= E.MAX_LEVEL; i++) a.push(i); return a;
  }
  function boardMaxStars() {
    if (B && B.maxStars) return B.maxStars();
    return boardLevelList().length * 3;
  }
  function boardStarTotal() {
    var sum = 0, list = boardLevelList();
    for (var i = 0; i < list.length; i++) {
      var lv = list[i];
      sum += E.starsForLevel(lv, lv === 12 ? lv12Count() : clearedCountOf(lv));
    }
    return sum;
  }
  function updateBoardStarsLabel() {
    if (!levelsStarsNum) return;
    var total = boardStarTotal(), max = boardMaxStars();
    levelsStarsNum.textContent = total + ' / ' + max;
    if (levelsStars) levelsStars.setAttribute('aria-label', '이 보드 별 합계 ' + total + ' / ' + max);
  }

  /* ── v18 보석 · 상점 · 퀘스트 저장 (3보드 공통 · pentomino.quests.v1) ────
   *  daily  : { day:'YYYY-MM-DD', progress:{daily_lv4,daily_lv7}, claimed:{} }  (매일 0시 초기화)
   *  monthly: { month:'YYYY-MM', progress:{monthly_lv7_5,monthly_lv8_3,monthly_nohint_lv7_3}, claimed:{} } (매월 1일 초기화)
   *  ach    : { claimed:{} }  — 업적 달성 여부는 기존 보드별 저장(클리어 보드 수 · 최고 클리어 레벨 · Lv.12 수집 수)으로 매번 계산
   *  ad     : { day, count }  — 하루 최대 AD_DAILY_LIMIT 회   ·   보상은 전부 gems 로 통일 */
  function freshQuestState() {
    var d = todayISO();
    return {
      gems: QUEST_INITIAL_GEMS,
      wallet: { candidates: QUEST_INITIAL_WALLET.candidates, solve: QUEST_INITIAL_WALLET.solve, hint: QUEST_INITIAL_WALLET.hint },
      ad: { day: d, count: 0 },
      daily: { day: d, progress: { daily_lv4: 0, daily_lv7: 0 }, claimed: {} },
      monthly: { month: d.slice(0, 7), progress: { monthly_lv7_5: 0, monthly_lv8_3: 0, monthly_nohint_lv7_3: 0 }, claimed: {} },
      ach: { claimed: {} }
    };
  }
  function questCount(v, max) {
    var n = Math.floor(Number(v));
    if (!isFinite(n) || n < 0) n = 0;
    if (max !== undefined && n > max) n = max;
    return n;
  }
  function questDefsIn(group) { return QUEST_DEFS.filter(function (q) { return q.group === group; }); }
  function loadQuestState() {
    var d = freshQuestState();
    try {
      var raw = window.localStorage && window.localStorage.getItem(QUEST_KEY);
      if (!raw) return d;
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return d;
      if (o.gems !== undefined && o.gems !== null) d.gems = questCount(o.gems, 999999999);
      if (o.wallet && typeof o.wallet === 'object') HINT_KINDS.forEach(function (k) { if (o.wallet[k] !== undefined && o.wallet[k] !== null) d.wallet[k] = questCount(o.wallet[k], 999999); });
      if (o.ad && typeof o.ad === 'object') {
        if (typeof o.ad.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.ad.day)) d.ad.day = o.ad.day;
        d.ad.count = questCount(o.ad.count, AD_DAILY_LIMIT);
      }
      if (o.daily && typeof o.daily === 'object' && typeof o.daily.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.daily.day)) {
        d.daily.day = o.daily.day;
        var dp = o.daily.progress || {}, dc = o.daily.claimed || {};
        questDefsIn('daily').forEach(function (q) {
          d.daily.progress[q.id] = questCount(dp[q.id], q.target);
          if (dc[q.id]) d.daily.claimed[q.id] = 1;
        });
      }
      if (o.monthly && typeof o.monthly === 'object' && typeof o.monthly.month === 'string' && /^\d{4}-\d{2}$/.test(o.monthly.month)) {
        d.monthly.month = o.monthly.month;
        var mp = o.monthly.progress || {}, mc = o.monthly.claimed || {};
        questDefsIn('monthly').forEach(function (q) {
          /* v24: monthly_lv10_3 → monthly_lv8_3 으로 id 가 바뀌었다 — 같은 달의 옛 진행 기록을 이어 받는다 */
          var raw = (q.id === 'monthly_lv8_3' && mp.monthly_lv8_3 === undefined) ? mp.monthly_lv10_3 : mp[q.id];
          d.monthly.progress[q.id] = questCount(raw, q.target);
          if (mc[q.id] || (q.id === 'monthly_lv8_3' && mc.monthly_lv10_3)) d.monthly.claimed[q.id] = 1;
        });
      }
      if (o.ach && typeof o.ach === 'object' && o.ach.claimed && typeof o.ach.claimed === 'object') {
        questDefsIn('ach').forEach(function (q) { if (o.ach.claimed[q.id]) d.ach.claimed[q.id] = 1; });
        /* v24: 별 업적이 90 → 81 이 되면서 id 가 ach_stars_90 → ach_stars_81 로 바뀐다.
         *      예전에 '전체 별 108개'(v22 이전) · '전체 별 90개'(v22~v23) 완전 정복을 이미 수령했으면
         *      새 81개 업적 수령으로 이어 준다.
         *      v24: Lv.10 퀘스트/업적이 Lv.8 기준으로 바뀌면서 ach_lv10_clear → ach_lv8_clear 도 이어 받는다. */
        if ((o.ach.claimed.ach_stars_108 || o.ach.claimed.ach_stars_90) && !d.ach.claimed.ach_stars_81) d.ach.claimed.ach_stars_81 = 1;
        if (o.ach.claimed.ach_lv10_clear && !d.ach.claimed.ach_lv8_clear) d.ach.claimed.ach_lv8_clear = 1;
      }
    } catch (e) {}
    return d;
  }
  function writeQuestState() {
    try { window.localStorage.setItem(QUEST_KEY, JSON.stringify(quests)); } catch (e) {}
  }
  /* 날짜(YYYY-MM-DD) · 월(YYYY-MM)이 바뀌면 일간 · 월간 · 광고 횟수를 초기화한다 (업적은 영구) */
  function rolloverQuestState() {
    var d = todayISO(), m = d.slice(0, 7), changed = false;
    if (quests.daily.day !== d) { quests.daily = { day: d, progress: { daily_lv4: 0, daily_lv7: 0 }, claimed: {} }; changed = true; }
    if (quests.monthly.month !== m) { quests.monthly = { month: m, progress: { monthly_lv7_5: 0, monthly_lv8_3: 0, monthly_nohint_lv7_3: 0 }, claimed: {} }; changed = true; }
    if (quests.ad.day !== d) { quests.ad = { day: d, count: 0 }; changed = true; }
    if (changed) writeQuestState();
    return changed;
  }
  /* 보드 3개의 기존 저장을 읽어 업적 진행도(별 개수 · 컬렉션 수 포함)를 판단한다 (3보드 공통 업적 · 영구 1회성)
   * v24: totalStars = 3보드 × 9레벨(Lv.1~8 + 컬렉션 실제 12) 별 합(최대 27×3 = 81) · lv12ByBoard = 보드별 컬렉션 고유 해답 수(2,339 / 1,010 / 65)
   *      보드별 저장이 바뀔 때(writeSave · 보드 전환)만 캐시를 비운다. */
  var achSummaryCache = null;
  /* v19: 다른 보드 저장은 활성 보드 기준 검증(E.isValidBoardString · E.canonicalSolutionKey)을 거치지 않고
   *      그 보드 인스턴스의 규칙으로 읽는다 — 8×8h 구멍 키('.')가 활성 보드 6×10 에서 걸러지지 않게. */
  function loadSaveRawFor(id) {
    var out = { clearedCounts: {}, lv12Solutions: [] };
    try {
      var raw = window.localStorage && window.localStorage.getItem(saveKeyFor(id));
      if (!raw) return out;
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return out;
      var k;
      if (o.clearedCounts) for (k in o.clearedCounts) {
        if (!Object.prototype.hasOwnProperty.call(o.clearedCounts, k)) continue;
        var lv0 = parseInt(k, 10), cnt = Math.floor(Number(o.clearedCounts[k]));
        if (lv0 >= 1 && lv0 <= E.MAX_LEVEL && isFinite(cnt) && cnt > 0) out.clearedCounts[lv0] = Math.min(999999, cnt);
      }
      if (o.cleared) for (k in o.cleared) {
        var lv1 = parseInt(k, 10);
        if (o.cleared[k] && lv1 >= 1 && lv1 <= E.MAX_LEVEL && !out.clearedCounts[lv1]) out.clearedCounts[lv1] = 1;
      }
      if (Array.isArray(o.lv12Solutions)) {
        var Bd = E.getBoard(id), seen = {};
        for (var i = 0; i < o.lv12Solutions.length; i++) {
          var key = o.lv12Solutions[i];
          if (!Bd || !Bd.isValidBoardString(key)) continue;
          if (Bd.canonicalSolutionKey(key) !== key) continue;
          if (seen[key]) continue;
          seen[key] = 1;
          out.lv12Solutions.push(key);
        }
      }
    } catch (e) {}
    return out;
  }
  function boardSummaryAll() {
    if (achSummaryCache) return achSummaryCache;
    var ids = ['6x10', '5x12', '8x8h'], totalClears = 0, boardsCleared = 0, maxLevelCleared = 0, lv12Collected = 0, totalStars = 0;
    var lv12ByBoard = { '6x10': 0, '5x12': 0, '8x8h': 0 };
    ids.forEach(function (id) {
      var Bd = E.getBoard(id);
      var lvls = Bd.levels();             // v22/v24: 그 보드에 실제로 있는 레벨만 집계(3보드 모두 옛 9·10·11 기록 제외)
      var s = (id === boardId) ? save : loadSaveRawFor(id);
      var any = 0;
      lvls.forEach(function (lv) {
        var c = s.clearedCounts[lv] || 0;
        if (c > 0) {
          totalClears += c; any += c;
          var dn = Bd.displayOf(lv);      // 화면 표시 레벨 기준(3보드 모두 실제 12 는 표시 Lv.9)
          if (dn > maxLevelCleared) maxLevelCleared = dn;
        }
      });
      if (any > 0) boardsCleared++;
      var lv12n = s.lv12Solutions ? s.lv12Solutions.length : 0;
      lv12Collected += lv12n;
      lv12ByBoard[id] = lv12n;
      if (lv12n > 0) {
        var d12 = Bd.displayOf(12);   // 3보드 모두 실제 12 → 표시 Lv.9
        if (d12 > maxLevelCleared) maxLevelCleared = d12;
      }
      lvls.forEach(function (l) {
        totalStars += E.starsForLevel(l, l === 12 ? lv12n : (s.clearedCounts[l] || 0));
      });
    });
    achSummaryCache = { totalClears: totalClears, boardsCleared: boardsCleared, maxLevelCleared: maxLevelCleared, lv12Collected: lv12Collected, totalStars: totalStars, lv12ByBoard: lv12ByBoard };
    return achSummaryCache;
  }
  /* 업적 14개 진행도 — 기존 6개 + 별 4개(10/36/72/81) + 컬렉션 4개(100 · 8×8h 65 · 5×12 1,010 · 6×10 2,339)
   * v24: 3보드 모두 컬렉션 레벨이 Lv.9(실제 12)로 같아 합산 업적은 '컬렉션 고유 해답'으로 표기.
   *      Lv.8 이상 첫 클리어(ach_lv8_clear) — 최고 일반 레벨 Lv.8 기준(3보드 공통). */
  function achProgressAll() {
    var s = boardSummaryAll();
    return {
      ach_first_clear: Math.min(1, s.totalClears),
      ach_all_boards: Math.min(3, s.boardsCleared),
      ach_lv8_clear: s.maxLevelCleared >= 8 ? 1 : 0,
      ach_lv12_1: Math.min(1, s.lv12Collected),
      ach_lv12_10: Math.min(10, s.lv12Collected),
      ach_lv12_50: Math.min(50, s.lv12Collected),
      ach_stars_10: Math.min(10, s.totalStars),
      ach_stars_36: Math.min(36, s.totalStars),
      ach_stars_72: Math.min(72, s.totalStars),
      ach_stars_81: Math.min(81, s.totalStars),
      ach_coll_100: Math.min(100, s.lv12Collected),
      ach_coll_65_8x8h: Math.min(65, s.lv12ByBoard['8x8h']),
      ach_coll_1010_5x12: Math.min(1010, s.lv12ByBoard['5x12']),
      ach_coll_2339_6x10: Math.min(2339, s.lv12ByBoard['6x10'])
    };
  }
  function achAchieved() {
    var p = achProgressAll(), out = {};
    QUEST_DEFS.forEach(function (q) { if (q.group === 'ach') out[q.id] = p[q.id] >= q.target; });
    return out;
  }
  function questById(id) {
    for (var i = 0; i < QUEST_DEFS.length; i++) if (QUEST_DEFS[i].id === id) return QUEST_DEFS[i];
    return null;
  }
  function questProgress(q) {
    if (q.group === 'ach') return achProgressAll()[q.id] || 0;
    var bucket = q.group === 'daily' ? quests.daily : quests.monthly;
    return Math.max(0, Math.min(q.target, Number(bucket.progress[q.id]) || 0));
  }
  function questClaimed(q) {
    if (q.group === 'ach') return !!quests.ach.claimed[q.id];
    var bucket = q.group === 'daily' ? quests.daily : quests.monthly;
    return !!bucket.claimed[q.id];
  }
  function questStatus(q) {
    if (questClaimed(q)) return 'claimed';
    return questProgress(q) >= q.target ? 'ready' : 'active';
  }
  function claimableCount(group) {
    var n = 0;
    QUEST_DEFS.forEach(function (q) {
      if (group && q.group !== group) return;
      if (questStatus(q) === 'ready') n++;
    });
    return n;
  }
  function recordQuestClear(lv, noHint) {
    rolloverQuestState();
    /* v24: 퀘스트의 'Lv.N 이상' 은 화면 표시 레벨 기준 — 3보드 모두 실제 12(컬렉션)는 표시 Lv.9.
     *      Lv.9~11 이 없어져 최고 일반 레벨 Lv.8 이상 기준의 월간 퀘스트(monthly_lv8_3)로 바꿨다. */
    var dlv = displayLevelOf(lv);
    if (dlv >= 4) quests.daily.progress.daily_lv4 = Math.min(1, (quests.daily.progress.daily_lv4 || 0) + 1);
    if (dlv >= 7) quests.daily.progress.daily_lv7 = Math.min(1, (quests.daily.progress.daily_lv7 || 0) + 1);
    if (dlv >= 7) quests.monthly.progress.monthly_lv7_5 = Math.min(5, (quests.monthly.progress.monthly_lv7_5 || 0) + 1);
    if (dlv >= 8) quests.monthly.progress.monthly_lv8_3 = Math.min(3, (quests.monthly.progress.monthly_lv8_3 || 0) + 1);
    if (dlv >= 7 && noHint) quests.monthly.progress.monthly_nohint_lv7_3 = Math.min(3, (quests.monthly.progress.monthly_nohint_lv7_3 || 0) + 1);
    writeQuestState();
  }
  function claimQuest(id) {
    var q = questById(id);
    if (!q) return false;
    rolloverQuestState();
    if (questStatus(q) !== 'ready') return false;
    if (q.group === 'ach') quests.ach.claimed[id] = 1;
    else if (q.group === 'daily') quests.daily.claimed[id] = 1;
    else quests.monthly.claimed[id] = 1;
    quests.gems = questCount(quests.gems + q.reward, 999999999);
    writeQuestState();
    Snd.play('star');
    toast('💎 +' + q.reward + ' 받았어요');
    updateQuestUi();
    emitState();
    return true;
  }
  function questsSnapshot() {
    var items = QUEST_DEFS.map(function (q) {
      return { id: q.id, group: q.group, title: q.title, target: q.target, reward: q.reward, progress: questProgress(q), status: questStatus(q) };
    });
    return {
      gems: quests.gems,
      wallet: { candidates: quests.wallet.candidates, solve: quests.wallet.solve, hint: quests.wallet.hint },
      ad: { day: quests.ad.day, count: quests.ad.count, limit: AD_DAILY_LIMIT, reward: AD_REWARD_GEMS },
      daily: { day: quests.daily.day, progress: shallowCopy(quests.daily.progress), claimed: shallowCopy(quests.daily.claimed) },
      monthly: { month: quests.monthly.month, progress: shallowCopy(quests.monthly.progress), claimed: shallowCopy(quests.monthly.claimed) },
      ach: { claimed: shallowCopy(quests.ach.claimed), achieved: achAchieved(), progress: achProgressAll() },
      claimable: claimableCount(),
      items: items
    };
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var save = loadSave();
  var quests = loadQuestState();
  rolloverQuestState();
  writeQuestState();
  var screen = 'levels';
  var puzzle = null;
  var level = 1, puzzleId = 0;
  var placements = {};       // 내가 보드에 놓은 조각 { piece: {o,x,y} }
  var trayO = {};            // 트레이 조각의 현재 방향 { piece: o }
  var selected = null;       // 선택된 조각 (문자) — 트레이 조각이거나 보드에 놓인 조각
  var undoStack = [];
  var hintPiece = null;
  var hintsUsed = 0;
  /* v16: 정답 1개 캐시 — 현재 배치(helperSignature) 기준 해답 { sig, status, solution } */
  var hintSolution = { sig: '', status: null, solution: null };
  /* v18: 이 판에서 보조기능을 한 번이라도 썼는지 (노힌트 월간 퀘스트 판정) */
  var helperUsedThisPuzzle = false;
  /* v18: 후보 30초 타이머 · 모의 광고 타이머 · 퀘스트 탭 */
  var candEndAt = 0, candTimerId = 0, candRemain = 0;
  var adEndAt = 0, adTimerId = 0, adPhase = 'idle';   // v19: idle | counting | reward
  var questTab = 'daily';
  var cleared = false;
  var sheetOpen = false;
  var popPiece = null;
  var cs = 56, tcs = 15;     // 보드 칸 px · 트레이 칸 px
  /* v12: 트레이(아래 보관 영역) — 슬롯 전체를 터치 인식 범위로 넓히고, 트레이 영역·남은 조각 수에 맞춰 큼직하게 스케일 */
  var TRAY_MAX_RATIO = 0.9;       // 트레이 칸(tcs) 상한 = 보드 한 칸(cs) × 0.9
  var TRAY_MIN_RATIO = 0.34;      // 보드를 이만큼 줄여서라도 트레이 조각이 보드 칸의 34% 이상은 되게
  var TRAY_MIN_TCS = 12;          // 이보다 작아지면 보드 칸을 줄여 트레이 공간을 더 준다
  var TRAY_SLOT_GRAB_GAP = 18;    // 슬롯 바로 바깥(트레이 빈틈)을 눌러도 이 거리(px) 안이면 가장 가까운 슬롯을 잡는다
  var snapEl = null;
  var drag = null;
  var swipe = null;          // { pointerId, startX, startY, lastX, lastY, fired } — 선택 조각 좌우 스와이프 뒤집기 추적
  var clearTimer = 0, toastTimer = 0;
  /* v7: Lv.1 인터랙티브 튜토리얼 상태 — step 0..3 행동 단계, 4 = 완료 */
  var tutorial = { step: 0, visible: false, done: false, target: null, hintTimer: 0 };
  /* v11 보조기능 상태 (v14: 후보 · 풀 수 있나? 무제한 + 정답 1개 — 자릿수 삭제) */
  var SOLVE_MAX_NODES = 80000;  // 백트래킹 노드 상한 (초과 시 timeout → 판이 너무 비어 있어요)
  var helpState = { candidates: false };
  var solveState = { key: null, result: null };   // result: { sig, status, text }
  var helpCache = { sig: '', conn: null };
  var layoutBusy = false, layoutPending = false;   // v16: fitLayout 재귀 가드 · 도중에 트레이 상태가 바뀌면 한 번 더 맞춤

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

  /* 트레이 슬롯 위 점은 슬롯 상자 전체를 인정한다 (v12: 아래 보관 영역만 인식 범위 확대).
   * 작은 조각의 빈 모서리·그림 바깥 여백·패딩 어디를 눌러도 바로 잡힌다 — 보드 위 조각의
   * 엄격한 셀 단위 판정(hitTestBoardPiece → engine.pickPieceAtCell)은 그대로 바꾸지 않는다. */
  function hitTestTraySlot(slot, clientX, clientY) {
    if (!slot) return null;
    var piece = slot.getAttribute('data-piece');
    if (!piece || placements[piece]) return null;
    return piece;
  }

  /* v12: 슬롯 바로 바깥(트레이 빈틈)을 눌러도 가장 가까운 슬롯을 잡는다 — 트레이 상자 안에서만, 슬롯 경계와 18px 이내 */
  function nearestTraySlotAt(clientX, clientY) {
    if (!tray || !trayInner) return null;
    var tb = tray.getBoundingClientRect();
    if (clientX < tb.left || clientX > tb.right || clientY < tb.top || clientY > tb.bottom) return null;
    var slots = trayInner.querySelectorAll('.tray-slot'), best = null, bd = 1e9;
    for (var i = 0; i < slots.length; i++) {
      var r = slots[i].getBoundingClientRect();
      var dx = Math.max(r.left - clientX, 0, clientX - r.right);
      var dy = Math.max(r.top - clientY, 0, clientY - r.bottom);
      var d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = slots[i]; }
    }
    return (best && bd <= TRAY_SLOT_GRAB_GAP * TRAY_SLOT_GRAB_GAP) ? best : null;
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
    /* v17: 1단계에서는 이전 비활성 · 마지막 4단계에서는 다음 비활성(× 로만 닫힘) */
    tutPrev.disabled = step <= 0;
    tutNext.disabled = step >= TUT_STEPS.length - 1;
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
  /* v17: 이전 단계로 한 단계 이동 — 문구·도트·카운트 즉시 갱신, 튕김 힌트는 지운다 */
  function tutorialSetStep(toStep) {
    if (!tutorialActive()) return;
    if (toStep < 0) toStep = 0;
    if (toStep > TUT_DONE_STEP - 1) toStep = TUT_DONE_STEP - 1;
    if (toStep === tutorial.step) return;
    tutorial.step = toStep;
    hideTutHint();
    renderTutorial();
    if (!tutBanner.hidden) {
      tutText.classList.remove('flash');
      void tutText.offsetWidth;
      tutText.classList.add('flash');
    }
    emitState();
  }
  function tutorialStepPrev() { tutorialSetStep(tutorial.step - 1); }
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
    /* v19: 정답 1개 고스트는 원래 놓인(틀린 자리 포함) 조각 위에도 겹쳐 보여야 하므로 placements 여부와 무관하게 맨 끝에 그린다.
     *      CSS .piece.ghost.hint z-index 40 으로 모든 보드 조각(고정 1 · 바닥 3 · 얹힘 6 · 선택 12) 위에 표시. */
    if (hintPiece) {
      var hc = hintCellsFor(hintPiece);
      if (hc) {
        var hb = bboxOfCells(hc);
        html += pieceMarkup(hintPiece, hb.rel, hb.w, hb.h, cs, {
          cls: 'ghost hint', noLabel: true,
          style: 'left:' + hb.minX * cs + 'px;top:' + hb.minY * cs + 'px;--wv:0ms;'
        });
      }
    }
    pieceLayer.innerHTML = html;
    snapEl = null;
  }

  function renderTray() {
    if (!puzzle) return;
    var html = '';
    puzzle.missing.forEach(function (p) {
      if (placements[p]) return;
      var o = trayO[p];
      var or = E.orientation(p, o);
      var cls = 'tray-slot' + (selected === p ? ' selected' : '') +
        ((tutorialActive() && tutorial.visible && p === tutorial.target) ? ' tut-target' : '') +
        ((drag && drag.moved && drag.source === 'tray' && drag.piece === p) ? ' dragging' : '');
      /* v16: 슬롯 크기를 현재 방향 (w,h) 가 아니라 회전해도 안 바뀌는 정사각형 dim=max(w,h) 로 고정 —
       * 조각을 돌려도 줄바꿈·위치가 튀지 않는다. 조각 SVG 는 그 정사각형 중앙에 놓인다. */
      var dim = Math.max(or.w, or.h);
      var boxPx = dim * tcs;
      html += '<button type="button" class="' + cls + '" data-piece="' + p + '" data-dim="' + dim + '" aria-label="' + p + ' 조각' +
        (selected === p ? ' (선택됨)' : '') + '">' +
        '<span class="tray-art" style="width:' + boxPx + 'px;height:' + boxPx + 'px;">' +
        pieceMarkup(p, or.cells, or.w, or.h, tcs, { gloss: true }) + '</span></button>';
    });
    trayInner.innerHTML = html;
  }

  function applyBoardSize() {
    screenGame.style.setProperty('--cs', cs + 'px');
    screenGame.style.setProperty('--cs-x', (cs * E.COLS) + 'px');
    screenGame.style.setProperty('--cs-y', (cs * E.ROWS) + 'px');
    screenGame.style.setProperty('--tcs', tcs + 'px');
    renderBoardHoles();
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

  /* v13→v14: tcs 로 트레이를 그려 보고 — 슬롯 상자가 트레이 내용 영역(패딩 제외) 안에 다 들어가는지
   * 실제 사각형으로 정확히 판정 (scrollHeight 반올림으로 1px 넘치는 경우까지). v14: 자릿수 배지가 없어져 슬롯만 본다. */
  function trayFitsAt(t) {
    tcs = t;
    screenGame.style.setProperty('--tcs', tcs + 'px');
    renderTray();
    if (tray.scrollTop) tray.scrollTop = 0;   // v16: overflow-y auto 스크롤 위치와 무관하게 판정
    var ts = window.getComputedStyle(tray);
    var padL = parseFloat(ts.paddingLeft) || 0, padR = parseFloat(ts.paddingRight) || 0;
    var padT = parseFloat(ts.paddingTop) || 0, padB = parseFloat(ts.paddingBottom) || 0;
    var tr = tray.getBoundingClientRect();
    var l = tr.left + padL, r = tr.right - padR, tp = tr.top + padT, bt = tr.bottom - padB;
    var slots = trayInner.querySelectorAll('.tray-slot'), i, sr;
    if (!slots.length) return true;
    /* v16: 선택된 슬롯의 translateY(-2px) 같은 transform 은 레이아웃을 바꾸지 않으므로
     * offset 기반 레이아웃 사각형으로 판정 — 회전·선택 상태여도 트레이 크기가 바뀌지 않는다. */
    var ir = trayInner.getBoundingClientRect();
    for (i = 0; i < slots.length; i++) {
      var slLeft = ir.left + (slots[i].offsetLeft - trayInner.offsetLeft);
      var slTop = ir.top + (slots[i].offsetTop - trayInner.offsetTop);
      sr = { left: slLeft, top: slTop, right: slLeft + slots[i].offsetWidth, bottom: slTop + slots[i].offsetHeight };
      if (sr.left < l + 0.5 || sr.right > r - 0.5 || sr.top < tp + 0.5 || sr.bottom > bt - 0.5) return false;
    }
    return true;
  }
  /* v12: 남은 조각 모양·개수와 트레이 영역(보드별로 다름)에 맞는 가장 큰 트레이 칸 tcs 를 고른다.
   * 상한은 보드 한 칸의 0.9배(cs × TRAY_MAX_RATIO), 맞을 때까지 이분 탐색으로 줄인다. */
  function fitTrayScale() {
    var hi = Math.max(TRAY_MIN_TCS, Math.min(66, Math.floor(cs * TRAY_MAX_RATIO)));
    if (trayFitsAt(hi)) { renderTray(); return; }
    if (!trayFitsAt(TRAY_MIN_TCS)) { renderTray(); return; }
    var a = TRAY_MIN_TCS, b = hi;
    while (a < b) {
      var mid = (a + b + 1) >> 1;
      if (trayFitsAt(mid)) a = mid; else b = mid - 1;
    }
    tcs = a;
    renderTray();
  }
  /* 남은 조각·방향이 바뀔 때마다 트레이 조각 크기를 다시 맞춘다 (드래그 중에는 건드리지 않는다) */
  function refitTrayIfNeeded() {
    if (!puzzle || screen !== 'game' || drag || cleared) return;
    if (layoutBusy) { layoutPending = true; return; }
    var prev = tcs;
    fitTrayScale();
    if (prev !== tcs) screenGame.style.setProperty('--tcs', tcs + 'px');
    /* v16: 최소 크기(TRAY_MIN_TCS)로도 안 들어가면 보드(cs) 자체를 줄여 트레이 공간을 확보한다 */
    if (!trayFitsAt(tcs)) fitLayout();
  }
  /* 화면에 맞게 보드 칸 크기(cs)와 트레이 칸 크기(tcs)를 정한다.
   * v12: 보드를 줄여서라도 트레이에 적어도 보드 칸의 34%(최소 TRAY_MIN_TCS) 크기 조각이 들어가게 하고,
   *      그 다음 그 트레이 공간에 맞는 가장 큰 tcs 를 고른다(남은 조각이 적을수록·트레이가 넓을수록 커진다).
   * v16: cs 하한 26→20 · 상태 줄 등으로 트레이 높이가 바뀌면(layoutPending) 한 번 더 줄여 맞춘다. */
  function fitLayout() {
    if (!puzzle || screen !== 'game') return;
    if (layoutBusy) { layoutPending = true; return; }
    layoutBusy = true;
    try {
      var vw = appEl.clientWidth || window.innerWidth;
      var maxCs = Math.min(66, Math.floor((Math.min(vw, 480) - 22) / E.COLS));
      cs = Math.max(24, maxCs);
      for (var pass = 0; pass < 4; pass++) {
        layoutPending = false;
        for (var iter = 0; iter < 46; iter++) {
          applyBoardSize();
          if (trayFitsAt(Math.max(TRAY_MIN_TCS, Math.round(cs * TRAY_MIN_RATIO)))) break;
          if (cs <= 20) break;
          cs -= 1;
        }
        applyBoardSize();
        fitTrayScale();
        applyBoardSize();
        renderBoardPieces(drag && drag.moved && drag.source === 'board' ? drag.piece : null);
        refreshHelpers();
        if ((!layoutPending && trayFitsAt(tcs)) || cs <= 20) break;
        cs -= 1;
      }
    } finally {
      layoutBusy = false;
    }
  }

  /* ── HUD ──────────────────────────────────────────────── */
  function updateHud() {
    if (!puzzle) return;
    var pc = E.placedCount(placements);
    var floating = E.floatingPieces(puzzle, placements);
    lvNum.textContent = displayLevelOf(puzzle.level);
    tbPlaced.textContent = pc;
    tbTotal.textContent = puzzle.missing.length;
    tbSub.title = '레벨 ' + displayLevelOf(puzzle.level) + ' · ' + puzzle.missing.length + '조각 중 ' + pc + '개 놓음' + (floating.length ? ' · 위에 얹힘 ' + floating.length : '');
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
    btnHint.disabled = cleared;   // v20: 클리어 전에는 트레이가 비어도 항상 활성
    var active = activePiece();
    btnRotate.classList.toggle('lit', !!active);
    btnFlip.classList.toggle('lit', !!active);
    btnRemove.classList.toggle('lit', !!(selected && placements[selected]));
    updateTimerDisplay();
    refreshHelpers();
    refitTrayIfNeeded();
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
    var hintCellsNow = (hintPiece && hintCellsFor(hintPiece)) ? hintCellsFor(hintPiece).slice() : null;
    return {
      version: 24,
      screen: screen,
      gems: quests.gems,
      wallet: { candidates: quests.wallet.candidates, solve: quests.wallet.solve, hint: quests.wallet.hint },
      ad: { day: quests.ad.day, count: quests.ad.count, limit: AD_DAILY_LIMIT, reward: AD_REWARD_GEMS },
      quests: questsSnapshot(),
      boardId: boardId,
      boardLabel: B ? B.label : '',
      boardCols: E.COLS,
      boardRows: E.ROWS,
      boardCells: E.CELLS,
      trayCell: tcs,
      boardBlocked: E.BLOCKED,
      boardTotal: LV12_TOTAL,
      level: level,
      displayLevel: displayLevelOf(level),
      boardLevels: boardLevelList(),
      boardMaxStars: boardMaxStars(),
      boardStars: boardStarTotal(),
      nextLevel: (B && B.nextLevel) ? B.nextLevel(level) : null,
      nextDisplayLevel: (B && B.nextLevel && B.nextLevel(level)) ? displayLevelOf(B.nextLevel(level)) : null,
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
      hintCells: hintCellsNow,
      hintStatus: (hintSolution && hintSolution.sig === helperSignature()) ? hintSolution.status : null,
      helpers: {
        candidates: helpState.candidates,
        candidatesRemaining: candRemaining(),
        candidatesSeconds: CANDIDATE_SECONDS,
        solveStatus: (solveState.result && puzzle && solveState.result.sig === helperSignature()) ? solveState.result.status : null,
        usedThisPuzzle: helperUsedThisPuzzle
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
      note: '12조각 · 6×10 · 60칸 · Lv.1 튜토리얼 (1회 ★★★)<br>Lv.2~3 3회 · 4~6 5회 · 7~8 10회 클리어 ★★★<br>Lv.9 — 모양 컬렉션 2,339개 (1개 ★ · 10개 ★★ · 50개 ★★★)',
      helpBoard: '12개의 펜토미노 조각을 <b>6×10</b> 보드에 빈칸 없이 채우면 완성입니다.',
      helpColl: '<b>Lv.9 컬렉션</b> — 6×10 보드의 고유 모양은 모두 <b>2,339개</b>. Lv.9(12조각 전부 빠진 빈 판)를 완성해 <b>새 모양</b>을 찾을 때마다 발견 순서(#1, #2…)와 날짜가 <b>컬렉션</b>에 자동 등록되고, 처음 찾으면 축하가 울려요. 별은 1개 ★ · 10개 ★★ · 50개 ★★★, 2,339개를 다 모으면 <b>완전 정복</b>! 상단 <b>컬렉션</b> 버튼(레벨 선택 화면의 <b>컬렉션</b> 버튼에서도 열려요)에서 모은 모양을 썸네일로 보고, 썸네일을 탭하면 크게 확대해서 볼 수 있어요.',
      collSub: '6×10 보드의 서로 다른 모양 (회전·반전 대칭은 같은 모양으로 셉니다) · Lv.9를 완성하면 자동 등록',
      emptyText: 'Lv.9를 완성하면 나만의 모양이 컬렉션에 등록돼요!',
      detailSub: '12조각이 6×10 보드 60칸을 빈틈없이 채운 모양이에요 · 조각 글자와 색으로 구분'
    },
    '5x12': {
      hero: '빠진 조각 수가 레벨 · 5×12 세로',
      note: '12조각 · 5×12 · 60칸 · Lv.1 튜토리얼 (1회 ★★★)<br>Lv.2~3 3회 · 4~6 5회 · 7~8 10회 클리어 ★★★<br>Lv.9 — 모양 컬렉션 1,010개 (1개 ★ · 10개 ★★ · 50개 ★★★)',
      helpBoard: '12개의 펜토미노 조각을 <b>5×12</b> 보드에 빈칸 없이 채우면 완성입니다.',
      helpColl: '<b>Lv.9 컬렉션</b> — 5×12 보드의 고유 모양은 모두 <b>1,010개</b>. Lv.9(12조각 전부 빠진 빈 판)를 완성해 <b>새 모양</b>을 찾을 때마다 발견 순서(#1, #2…)와 날짜가 <b>컬렉션</b>에 자동 등록되고, 처음 찾으면 축하가 울려요. 별은 1개 ★ · 10개 ★★ · 50개 ★★★, 1,010개를 다 모으면 <b>완전 정복</b>! 상단 <b>컬렉션</b> 버튼(레벨 선택 화면의 <b>컬렉션</b> 버튼에서도 열려요)에서 모은 모양을 썸네일로 보고, 썸네일을 탭하면 크게 확대해서 볼 수 있어요.',
      collSub: '5×12 보드의 서로 다른 모양 (회전·반전 대칭은 같은 모양으로 셉니다) · Lv.9를 완성하면 자동 등록',
      emptyText: 'Lv.9를 완성하면 나만의 모양이 컬렉션에 등록돼요!',
      detailSub: '12조각이 5×12 보드 60칸을 빈틈없이 채운 모양이에요 · 조각 글자와 색으로 구분'
    },
    '8x8h': {
      hero: '빠진 조각 수가 레벨 · 8×8 가운데 2×2 구멍',
      note: '12조각 · 8×8 가운데 2×2 구멍 · 60칸 · Lv.1 튜토리얼 (1회 ★★★)<br>Lv.2~3 3회 · 4~6 5회 · 7~8 10회 클리어 ★★★<br>Lv.9 — 모양 컬렉션 65개 (1개 ★ · 10개 ★★ · 50개 ★★★)',
      helpBoard: '12개의 펜토미노 조각을 <b>8×8 가운데 2×2 구멍</b> 보드에 빈칸 없이 채우면 완성입니다. 중앙 4칸은 막힌 구멍이라 조각을 놓을 수 없어요.',
      helpColl: '<b>Lv.9 컬렉션</b> — 8×8 가운데 2×2 구멍 보드의 고유 모양은 모두 <b>65개</b>. Lv.9(12조각 전부 빠진 빈 판)를 완성해 <b>새 모양</b>을 찾을 때마다 발견 순서(#1, #2…)와 날짜가 <b>컬렉션</b>에 자동 등록되고, 처음 찾으면 축하가 울려요. 별은 1개 ★ · 10개 ★★ · 50개 ★★★, 65개를 다 모으면 <b>완전 정복</b>! 상단 <b>컬렉션</b> 버튼(레벨 선택 화면의 <b>컬렉션</b> 버튼에서도 열려요)에서 모은 모양을 썸네일로 보고, 썸네일을 탭하면 크게 확대해서 볼 수 있어요.',
      collSub: '8×8 가운데 2×2 구멍 보드의 서로 다른 모양 (회전·반전 8대칭은 같은 모양으로 셉니다) · Lv.9를 완성하면 자동 등록',
      emptyText: 'Lv.9를 완성하면 나만의 모양이 컬렉션에 등록돼요!',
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
    if (collectionEmpty && ui.emptyText) collectionEmpty.textContent = ui.emptyText;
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
    achSummaryCache = null;
    puzzle = null; level = 1; puzzleId = 0;
    placements = {}; trayO = {}; selected = null; undoStack = []; hintPiece = null; hintsUsed = 0; cleared = false;
    stopCandidateHint(false, true);
    helperUsedThisPuzzle = false;
    invalidateHintSolution();
    solveState = { key: null, result: null };
    helpCache = { sig: '', conn: null };
    hideMenu(); hideHelp(); hideCollection(); hideClearOverlay(); hideStore(); hideQuests(); hideAdModal();
    showScreen('levels');
    syncBoardUi();
    updateBoardUrl();
    updateQuestUi();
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
    var display = displayLevelOf(lv);      // v22/v24: 카드에 보이는 번호(3보드 모두 실제 12 → Lv.9)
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
        aria: 'Lv.' + display + ' · 컬렉션 · 모은 모양 ' + count + ' / ' + LV12_TOTAL + ' · 별 ' + stars + '개 (★★★ ' + req + '개)',
        cls: ' challenge' + (count >= LV12_TOTAL ? ' perfect' : '')
      };
    }
    if (lv === 1) {
      return {
        stars: stars, count: count, req: 1,
        sub: '튜토리얼',
        prog: count > 0 ? '완료' : '0/1',
        reqText: '★★★ 1회',
        aria: 'Lv.' + display + ' · 튜토리얼 · 1회 클리어하면 별 3개 · 완료 ' + count + '회 · 별 ' + stars + '개',
        cls: ' tutorial'
      };
    }
    return {
      stars: stars, count: count, req: req,
      sub: lv + '조각',
      prog: count + '/' + req,
      reqText: '★★★ ' + req + '회',
      aria: 'Lv.' + display + ' · ' + lv + '조각 · ' + req + '회 클리어하면 별 3개 · 완료 ' + count + '회 · 별 ' + stars + '개',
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
    var levelsHere = boardLevelList();      // v24: 3보드 모두 9개(Lv.1~8 + 컬렉션 Lv.9)
    for (var li = 0; li < levelsHere.length; li++) {
      var lv = levelsHere[li];
      var display = displayLevelOf(lv);
      var info = levelCardInfo(lv);
      var done = info.stars > 0;
      var best = save.best[lv];
      html += '<button type="button" class="level-tile' + (done ? ' cleared' : '') + (info.stars >= 3 ? ' star3' : '') + info.cls + '" data-level="' + lv + '" data-display="' + display + '" data-count="' + info.count + '" data-stars="' + info.stars + '" data-req="' + info.req + '" aria-label="' + info.aria + '">' +
        '<span class="lt-head"><span class="lt-num">Lv.' + display + '</span>' + (best ? '<span class="lt-best">' + fmtTime(best) + '</span>' : '') + '</span>' +
        '<span class="lt-stars' + (info.stars >= 3 ? ' full' : '') + '" aria-hidden="true">' + starsMarkup(info.stars) + '</span>' +
        '<span class="lt-foot"><span class="lt-sub">' + info.sub + '</span><span class="lt-prog">' + info.prog + '</span></span>' +
        '<span class="lt-req">' + info.reqText + '</span>' +
        (done ? '<span class="lt-check" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>' : '') +
        '</button>';
    }
    levelGrid.innerHTML = html;
    updateBoardStarsLabel();
    updateQuestUi();
  }

  /* ── 레벨 시작 · 퍼즐 로드 ───────────────────────────── */
  /* v5.1: startLevel(lv) 은 이 레벨에서 "다음에 열 퍼즐"인 save.nextPuzzleIds[lv] 를 연다.
   *   · 클리어하지 않고 나갔다 돌아오면 nextPuzzleIds[lv] 는 그대로 → 방금 풀던 퍼즐 그대로.
   *   · 클리어하면 onClear 에서 nextPuzzleIds[lv] = 다음 번호(+1, 48개면 0으로 순환) → 다시 들어가면 새 퍼즐.
   *   · v7: 수동 '다른 퍼즐' 건너뛰기 제거 — 퍼즐을 풀어야만 다음 퍼즐 번호로 자동 전진한다(pid 는 외부/테스트 제어용 훅). */
  function startLevel(lv, pid) {
    /* v22: 보드에 없는 옛 레벨(6×10·5×12 의 9·10·11)이 상태·URL 등에서 들어오면 안전하게 8 로 폴백 */
    level = (B && B.resolveLevel) ? B.resolveLevel(lv) : E.clampLevel(lv);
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
    stopCandidateHint(false, true);
    helperUsedThisPuzzle = false;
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
    invalidateHintSolution();
    solveState = { key: puzzle.key, result: null };
    helpCache = { sig: '', conn: null };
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
    stopCandidateHint(false, true);
    helperUsedThisPuzzle = false;
    placements = {};
    trayO = E.initialTrayOrients(puzzle);
    selected = null;
    undoStack = [];
    hintPiece = null;
    hintsUsed = 0;
    cleared = false;
    popPiece = null;
    invalidateHintSolution();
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
    stopCandidateHint(false, true);
    hideMenu(); hideHelp(); hideCollection(); hideClearOverlay(); hideStore(); hideQuests();
    if (drag) { cancelDrag(); }
    if (swipe) cancelSwipe();
    cleared = false;
    showScreen('levels');
    emitState();
  }

  /* ── 시트(메뉴·도움말·컬렉션·상점·퀘스트) ─────────────────── */
  function updateSheetState() {
    sheetOpen = !menuSheet.hidden || !helpSheet.hidden || !collectionSheet.hidden || !collectionDetail.hidden ||
      !storeSheet.hidden || !questSheet.hidden || !adModal.hidden;
    syncTimer();
  }
  function openMenu() {
    if (screen !== 'game' || !puzzle) return;
    menuTitle.textContent = (B && B.short ? B.short + ' · ' : '') + 'Lv.' + displayLevelOf(level) + ' · 퍼즐 ' + (puzzleId + 1);
    renderSoundLabels();
    menuSheet.hidden = false;
    updateSheetState();
  }
  function hideMenu() { if (!menuSheet.hidden) { menuSheet.hidden = true; updateSheetState(); } }
  function openHelp() { helpSheet.hidden = false; updateSheetState(); }
  function hideHelp() { if (!helpSheet.hidden) { helpSheet.hidden = true; updateSheetState(); } }

  /* ── v18 보석 · 상점 · 퀘스트 UI ─────────────────────────── */
  function fmtGems(n) { return Number(n).toLocaleString('en-US'); }
  function ownedText() {
    return '후보 ' + quests.wallet.candidates + ' · 풀 수 있나? ' + quests.wallet.solve + ' · 정답 1개 ' + quests.wallet.hint;
  }
  /* 보석 배지 · 퀘스트 빨간 점 · 열려 있는 상점/퀘스트 시트 · 보조 버튼 라벨을 한 번에 갱신 */
  function updateQuestUi() {
    rolloverQuestState();
    if (levelsGemsNum) levelsGemsNum.textContent = fmtGems(quests.gems);
    updateBoardStarsLabel();
    var total = claimableCount();
    if (levelsQuestBadge) levelsQuestBadge.hidden = total <= 0;
    if (menuQuestBadge) menuQuestBadge.hidden = total <= 0;
    QUEST_GROUPS.forEach(function (g) {
      var b = qtabBadges[g];
      if (b) b.hidden = claimableCount(g) <= 0;
    });
    if (questGems) questGems.textContent = '💎 ' + fmtGems(quests.gems);
    if (storeSheet && !storeSheet.hidden) renderStore();
    if (questSheet && !questSheet.hidden) renderQuestList();
    updateHelperControls();
  }
  function renderStore() {
    if (storeGems) storeGems.textContent = '💎 ' + fmtGems(quests.gems);
    if (storeWallet) storeWallet.textContent = ownedText();
    var used = Math.max(0, Math.min(AD_DAILY_LIMIT, quests.ad.count || 0));
    if (adCount) adCount.textContent = '오늘 ' + used + '/' + AD_DAILY_LIMIT + '회';
    if (btnWatchAd) {
      if (used >= AD_DAILY_LIMIT) {
        btnWatchAd.textContent = '내일 다시 받기';
        btnWatchAd.setAttribute('aria-disabled', 'true');
        btnWatchAd.classList.add('is-off');
      } else {
        btnWatchAd.textContent = '광고 보고 💎 +' + AD_REWARD_GEMS;
        btnWatchAd.setAttribute('aria-disabled', 'false');
        btnWatchAd.classList.remove('is-off');
      }
    }
    buyBtns.forEach(function (btn) {
      var kind = btn.getAttribute('data-kind');
      renderStoreRow(kind);
    });
  }
  /* v21 행 하나(수량 슬라이더 · 합계 · 버튼)를 현재 보석 기준으로 갱신.
   * resetQty=true 이면 수량을 1로 되돌린다(구매 직후 · 보석 부족). */
  function renderStoreRow(kind, resetQty) {
    var price = HINT_PRICES[kind];
    if (price === undefined) return;
    var slider = qtySliders[kind], sum = qtySums[kind], btn = buyBtnsByKind[kind];
    var max = Math.max(1, Math.min(99, Math.floor(quests.gems / price)));
    var can = quests.gems >= price;
    var qty = 1;
    if (slider) {
      slider.min = '1';
      slider.max = String(max);
      if (resetQty || !can) {
        slider.value = '1';
      } else {
        qty = parseInt(slider.value, 10);
        if (!(qty >= 1)) qty = 1;
        if (qty > max) qty = max;
        slider.value = String(qty);
      }
      slider.disabled = !can;
      syncSliderFill(slider);
    }
    var total = qty * price;
    if (sum) sum.textContent = '×' + qty + ' · ' + qty + '개 · 💎 ' + total;
    if (btn) {
      btn.textContent = '💎 ' + total + ' 구매';
      btn.disabled = !can;
      btn.setAttribute('aria-disabled', can ? 'false' : 'true');
      btn.classList.toggle('is-off', !can);
    }
    var priceEl = document.getElementById('price-' + kind);
    if (priceEl) priceEl.textContent = '💎 ' + price;
    var ownEl = document.getElementById('own-' + kind);
    if (ownEl) ownEl.textContent = '보유 ' + quests.wallet[kind];
  }
  /* 슬라이더 채워진 부분(--fill)을 thumb 위치에 맞춰 갱신 — 골드/앰버 볼륨 바 */
  function syncSliderFill(slider) {
    var min = Number(slider.min) || 1, max = Number(slider.max) || 1, val = Number(slider.value) || 1;
    var pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    slider.style.setProperty('--fill', pct + '%');
  }
  function openStore() {
    rolloverQuestState();
    hideMenu();
    renderStore();
    storeSheet.hidden = false;
    updateSheetState();
  }
  function hideStore() {
    if (!storeSheet || storeSheet.hidden) return;
    storeSheet.hidden = true;
    updateSheetState();
  }
  /* v21 힌트 여러 개 한 번에 구매 — 슬라이더 수량(qty) 검증 후 한꺼번에 차감 · 지급 */
  function buyHint(kind) {
    var price = HINT_PRICES[kind];
    if (price === undefined) return;
    rolloverQuestState();
    var slider = qtySliders[kind];
    var qty = slider ? parseInt(slider.value, 10) : 1;
    if (!(qty >= 1) || quests.gems < qty * price) {
      Snd.play('invalid');
      toast('보석이 부족해요');
      return;
    }
    var total = qty * price;
    quests.gems -= total;
    quests.wallet[kind] = questCount((quests.wallet[kind] || 0) + qty, 999999);
    writeQuestState();
    Snd.play('select');
    toast(HINT_LABELS[kind] + ' ' + qty + '개를 구매했어요!');
    HINT_KINDS.forEach(function (k) { renderStoreRow(k, k === kind); });
    updateQuestUi();
    renderStore();
    emitState();
  }
  /* v19 모의 광고: AD_SECONDS 초 카운트다운 → 0초에 1회만 보석 지급 → 같은 모달에 보석 지급 완료 창(확인) */
  function hideAdModal() {
    window.clearInterval(adTimerId); adTimerId = 0; adEndAt = 0; adPhase = 'idle';
    if (adModal && !adModal.hidden) adModal.hidden = true;
    if (adWatch) adWatch.hidden = false;
    if (adReward) adReward.hidden = true;
  }
  function startAd() {
    rolloverQuestState();
    if ((quests.ad.count || 0) >= AD_DAILY_LIMIT) {
      toast('오늘은 ' + AD_DAILY_LIMIT + '번 다 받았어요 — 내일 다시 받아요');
      return;
    }
    if (!adModal || !adModal.hidden) return;
    adPhase = 'counting';
    if (adWatch) adWatch.hidden = false;
    if (adReward) adReward.hidden = true;
    adEndAt = performance.now() + AD_SECONDS * 1000;
    if (adLine) adLine.textContent = '테스트 광고 · ' + AD_SECONDS + '초 후 보석 지급';
    if (adCountdown) adCountdown.textContent = String(AD_SECONDS);
    adModal.hidden = false;
    updateSheetState();
    window.clearInterval(adTimerId);
    adTimerId = window.setInterval(tickAd, 100);
  }
  function tickAd() {
    if (adPhase !== 'counting') return;
    var rem = Math.max(0, Math.ceil((adEndAt - performance.now()) / 1000));
    if (adCountdown && adCountdown.textContent !== String(rem)) adCountdown.textContent = String(rem);
    if (rem <= 0) finishAd();
  }
  /* 0초 도달 시 1회만 보석 지급 → 같은 모달에 `💎 +20 보석 지급 완료!` · `보유 💎 N` · `확인` 버튼 표시.
   * 확인 클릭 · 배경 탭은 hideAdModal() 로 닫기만 한다(보석은 이미 지급 · 재지급 없음). */
  function finishAd() {
    if (adPhase !== 'counting') return;
    adPhase = 'reward';
    window.clearInterval(adTimerId); adTimerId = 0; adEndAt = 0;
    if (!adModal || adModal.hidden) { adPhase = 'idle'; return; }
    quests.ad.day = todayISO();
    quests.ad.count = Math.min(AD_DAILY_LIMIT, (quests.ad.count || 0) + 1);
    quests.gems = questCount(quests.gems + AD_REWARD_GEMS, 999999999);
    writeQuestState();
    Snd.play('star');
    if (adRewardTitle) adRewardTitle.textContent = '💎 +' + AD_REWARD_GEMS + ' 보석 지급 완료!';
    if (adRewardOwned) adRewardOwned.textContent = '보유 💎 ' + fmtGems(quests.gems);
    if (adWatch) adWatch.hidden = true;
    if (adReward) adReward.hidden = false;
    updateQuestUi();
    if (storeSheet && !storeSheet.hidden) renderStore();
    updateSheetState();
    emitState();
  }
  /* 퀘스트 시트: 일간 / 월간 / 업적 탭 */
  function openQuests(tab) {
    rolloverQuestState();
    hideMenu();
    questTab = (tab && QUEST_GROUPS.indexOf(tab) >= 0) ? tab : 'daily';
    renderQuestList();
    questSheet.hidden = false;
    updateQuestUi();
    updateSheetState();
  }
  function hideQuests() {
    if (!questSheet || questSheet.hidden) return;
    questSheet.hidden = true;
    updateSheetState();
  }
  function renderQuestList() {
    if (!questList) return;
    var tabs = questTabs ? questTabs.querySelectorAll('.quest-tab') : [];
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-tab') === questTab;
      tabs[i].classList.toggle('active', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    if (questGems) questGems.textContent = '💎 ' + fmtGems(quests.gems);
    var html = '';
    questDefsIn(questTab).forEach(function (q) {
      var prog = questProgress(q), st = questStatus(q);
      var sub = '진행 ' + prog + '/' + q.target + ' · 보상 💎 +' + q.reward;
      html += '<div class="quest-item ' + st + '" data-quest="' + q.id + '">' +
        '<div class="qi-main"><div class="qi-title">' + q.title + '</div><div class="qi-sub">' + sub + '</div></div>' +
        (st === 'ready' ? '<button type="button" class="claim-btn" data-claim="' + q.id + '">받기</button>' :
          (st === 'claimed' ? '<span class="q-done">받음</span>' : '<span class="q-prog">' + prog + '/' + q.target + '</span>')) +
        '</div>';
    });
    questList.innerHTML = html;
  }
  function onQuestListClick(e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-claim]') : null;
    if (!btn) return;
    claimQuest(btn.getAttribute('data-claim'));
  }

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
    invalidateHintSolution();
    selected = null;
    popPiece = null;
    if (hintPiece && placements[hintPiece]) hintPiece = null;
    Snd.play('undo');
    renderBoardPieces();
    renderTray();
    updateHud();
    emitState();
  }

  function invalidateHintSolution() {
    hintSolution = { sig: '', status: null, solution: null };
  }
  /* v16→v19: 정답 1개 고스트가 쓸 칸 — 현재 sig 의 캐시만 믿는다.
   *    solvable 이면 현재 배치 기준 해답의 조각 칸 · timeout · unsolvable 이면 원본 해답(puzzle.solution) 기준 1조각 · 그 외 null */
  function hintCellsFor(piece) {
    if (!puzzle || !piece) return null;
    var sig = helperSignature();
    if (!hintSolution || hintSolution.sig !== sig) return null;
    if (hintSolution.status === 'solvable') {
      var s = hintSolution.solution && hintSolution.solution[piece];
      return s && s.cells ? s.cells : null;
    }
    if (hintSolution.status === 'timeout' || hintSolution.status === 'unsolvable') return E.solutionCellsOf(puzzle, piece);
    return null;
  }
  /* v19: 원본 해답 기준 — 아직 제자리에 놓이지 않은 조각 순서(틀린 자리에 놓인 조각도 대상). 이미 해답 자리면 제외. */
  function originalHintOrder() {
    var order = [];
    if (!puzzle) return order;
    puzzle.missing.forEach(function (p) {
      var sp = E.solutionPlacementOf(puzzle, p);
      var pl = placements[p];
      if (pl && sp && pl.o === sp.o && pl.x === sp.x && pl.y === sp.y) return;
      order.push(p);
    });
    return order;
  }

  function doHint() {
    if (cleared || !puzzle) return;
    var remaining = puzzle.missing.filter(function (p) { return !placements[p]; });
    /* v20: remaining.length === 0 이어도(트레이가 비어도) 클리어 전이면 계속 진행 — solvable 이면 solution 키 · unsolvable 이면 원본 기준 */
    if (quests.wallet.hint <= 0) {
      Snd.play('invalid');
      toast('정답 1개 힌트가 없어요 — 상점에서 구매해 보세요');
      return;
    }
    var sig = helperSignature();
    /* v16: 지금 배치에서 실제로 완성되는 해답 1개를 구해 캐시한다 (풀 수 있나? 와 같은 엔진·규칙) */
    if (!hintSolution || hintSolution.sig !== sig) {
      var res = E.solveFromCurrent(puzzle, placements, { maxNodes: SOLVE_MAX_NODES });
      hintSolution = { sig: sig, status: res.status, solution: res.solution || null };
    }
    var hs = hintSolution;
    /* v19: unsolvable 이어도 원본 해답(puzzle.solution) 기준으로 아직 제자리에 놓이지 않은 첫 조각 1개를 보여 준다(힌트 1개 차감 · 다시 누르면 순환) */
    if (hs.status === 'unsolvable') {
      var orderU = originalHintOrder();
      if (!orderU.length) { hintPiece = null; renderBoardPieces(); updateHud(); emitState(); return; }
      var idxU = orderU.indexOf(hintPiece);
      var nextU = orderU[(idxU + 1) % orderU.length];
      quests.wallet.hint -= 1;
      writeQuestState();
      helperUsedThisPuzzle = true;
      hintPiece = nextU;
      hintsUsed++;
      Snd.play('hint');
      renderBoardPieces();
      updateHud();
      toast('지금 배치로는 풀 수 없어요 — 원본 기준 ' + nextU + ' 조각 자리예요');
      updateQuestUi();
      emitState();
      return;
    }
    if (hs.status === 'timeout' || !hs.solution) {
      /* 판이 너무 빈 경우 · v20 트레이가 비어 있으면 원본 해답 기준 순서로 순환 */
      var orderT = remaining.length ? remaining : originalHintOrder();
      if (!orderT.length) { hintPiece = null; renderBoardPieces(); updateHud(); emitState(); return; }
      quests.wallet.hint -= 1;
      writeQuestState();
      helperUsedThisPuzzle = true;
      var idxT = orderT.indexOf(hintPiece);
      var nextT = orderT[(idxT + 1) % orderT.length];
      hintPiece = nextT;
      hintsUsed++;
      Snd.play('hint');
      renderBoardPieces();
      updateHud();
      toast('판이 너무 비어 있어요 — 원본 해답 기준 표시');
      updateQuestUi();
      emitState();
      return;
    }
    /* solvable: 해답에 있는 남은 조각만 순환 — v20: 트레이가 비어 있으면 해답의 키(얹힘 등 아직 확정 안 된 조각)를 순환 */
    var order = remaining.filter(function (p) { return !!hs.solution[p]; });
    if (!order.length) order = Object.keys(hs.solution).filter(function (p) { return !!hs.solution[p]; });
    if (!order.length) { hintPiece = null; renderBoardPieces(); updateHud(); emitState(); return; }
    var idx = order.indexOf(hintPiece);
    var next = order[(idx + 1) % order.length];
    quests.wallet.hint -= 1;
    writeQuestState();
    helperUsedThisPuzzle = true;
    hintPiece = next;
    hintsUsed++;
    Snd.play('hint');
    renderBoardPieces();
    updateHud();
    toast('정답 1개: ' + next + ' 조각 자리');
    updateQuestUi();
    emitState();
  }

  /* ── 놓기 · 집기 · 완성 ──────────────────────────────── */
  function afterBoardChange(placedPiece, floating) {
    invalidateHintSolution();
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
    invalidateHintSolution();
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
    var noHintClear = !helperUsedThisPuzzle;   // v18: 이 판에서 보조기능을 한 번도 안 썼나 (노힌트 월간 퀘스트)
    stopCandidateHint(false, true);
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
    /* v18: 클리어 퀘스트 진행 (일간 · 월간 · 업적 자동 인식) */
    recordQuestClear(level, noHintClear);
    updateQuestUi();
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
        var clearDisplay = displayLevelOf(level);
        clearTitle.textContent = level === 1 ? '튜토리얼 완료!' : 'Lv.' + clearDisplay + ' 완성!';
        clearSub.textContent = 'Lv.' + clearDisplay + ' · ' + level + '조각 · ' + count + '번째 클리어' + (puzzleId > 0 ? ' · 퍼즐 ' + (puzzleId + 1) : '');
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
    if (!clearOverlay.hidden || !menuSheet.hidden || !helpSheet.hidden || !collectionSheet.hidden || !collectionDetail.hidden ||
      !storeSheet.hidden || !questSheet.hidden || !adModal.hidden) return;
    var t = e.target;
    if (!t || !t.closest) return;
    var slot = t.closest('.tray-slot');
    if (!slot) slot = nearestTraySlotAt(e.clientX, e.clientY);   // v12: 슬롯 바로 바깥 빈틈도 가장 가까운 슬롯으로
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

  /* ── v11/v12/v14 보조기능 — 후보 · 풀 수 있나?(무제한) · 정답 1개 ── */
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
    if (helpCache.sig !== sig) { helpCache.sig = sig; helpCache.conn = null; }
    if (helpState.candidates && !helpCache.conn) helpCache.conn = E.connectionCandidates(puzzle, placements);
    return helpCache;
  }
  function helperCellStyle(cell) {
    var x = cell % E.COLS, y = Math.floor(cell / E.COLS);
    return 'left:' + (x * cs) + 'px;top:' + (y * cs) + 'px;width:' + cs + 'px;height:' + cs + 'px;';
  }
  /* 보드 위 읽기 전용 레이어: 후보 알파벳 */
  function renderHelperOverlay() {
    if (!helperLayer) return;
    if (screen !== 'game' || !puzzle) { helperLayer.innerHTML = ''; return; }
    var cache = ensureHelperCache();
    var html = '';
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
  }
  /* ── v18 후보 30초 카운트다운 타이머 ───────────────────── */
  function candRemaining() {
    if (!helpState.candidates) return 0;
    return Math.max(0, Math.ceil((candEndAt - performance.now()) / 1000));
  }
  /* 후보 힌트 끄기 — 타이머 정리. manual=true 면 사용자가 직접 껐을 때(환불 없음), silent 면 레벨 이동·리셋·클리어 등 안내 없이 정리 */
  function stopCandidateHint(manual, silent) {
    window.clearInterval(candTimerId); candTimerId = 0; candEndAt = 0; candRemain = 0;
    if (!helpState.candidates) return;
    helpState.candidates = false;
    if (!silent) toast(manual ? '후보 힌트를 껐어요' : '후보 30초가 끝났어요');
    renderTray();
    refreshHelpers();
    emitState();
  }
  function startCandidateHint() {
    candEndAt = performance.now() + CANDIDATE_SECONDS * 1000;
    candRemain = CANDIDATE_SECONDS;
    helpState.candidates = true;
    helperUsedThisPuzzle = true;
    window.clearInterval(candTimerId);
    candTimerId = window.setInterval(tickCandidateTimer, 200);
    renderTray();
    refreshHelpers();
    emitState();
  }
  function tickCandidateTimer() {
    if (!helpState.candidates) { window.clearInterval(candTimerId); candTimerId = 0; return; }
    var rem = candRemaining();
    if (rem <= 0) { stopCandidateHint(false, false); return; }
    if (rem !== candRemain) { candRemain = rem; updateHelperControls(); }
  }
  /* 후보 버튼: 꺼져 있으면 보유량 1개 차감 후 30초 시작 · 켜져 있으면 수동 OFF(환불 없음) */
  function onCandidatesClick() {
    if (screen !== 'game' || !puzzle || cleared) return;
    if (helpState.candidates) { stopCandidateHint(true, false); return; }
    if (quests.wallet.candidates <= 0) {
      Snd.play('invalid');
      toast('후보 힌트가 없어요 — 상점에서 구매해 보세요');
      return;
    }
    quests.wallet.candidates -= 1;
    writeQuestState();
    Snd.play('select');
    startCandidateHint();
    updateQuestUi();
    emitState();
  }
  function updateHelperControls() {
    if (btnHelpCand) {
      btnHelpCand.setAttribute('aria-pressed', helpState.candidates ? 'true' : 'false');
      /* v18: 꺼져 있으면 보유량(후보 100), 켜져 있으면 남은 초(후보 30s) */
      btnHelpCand.textContent = helpState.candidates ? ('후보 ' + candRemaining() + 's') : ('후보 ' + quests.wallet.candidates);
      btnHelpCand.classList.toggle('helper-empty', !helpState.candidates && quests.wallet.candidates <= 0);
      btnHelpCand.setAttribute('aria-disabled', (!helpState.candidates && quests.wallet.candidates <= 0) ? 'true' : 'false');
    }
    var sig = helperSignature();
    var resultActive = !!(solveState.result && puzzle && solveState.result.sig === sig);
    if (btnHelpSolve) {
      btnHelpSolve.textContent = '풀 수 있나? ' + quests.wallet.solve;
      btnHelpSolve.setAttribute('aria-pressed', resultActive ? 'true' : 'false');
      btnHelpSolve.disabled = !puzzle || cleared;
      btnHelpSolve.classList.toggle('helper-empty', quests.wallet.solve <= 0);
      btnHelpSolve.setAttribute('aria-disabled', quests.wallet.solve <= 0 ? 'true' : 'false');
    }
    if (btnHint) {
      btnHint.textContent = '정답 1개 ' + quests.wallet.hint;
      btnHint.classList.toggle('helper-empty', quests.wallet.hint <= 0);
      btnHint.setAttribute('aria-disabled', quests.wallet.hint <= 0 ? 'true' : 'false');
    }
    var msgs = [];
    if (resultActive) msgs.push(solveState.result.text);
    var cache = helpCache, fl = 0;
    if (helpState.candidates && cache.conn) fl = Math.max(fl, cache.conn.floating.length);
    if (fl > 0) msgs.push('겹쳐 놓은 조각 ' + fl + '개는 계산에서 뺐어요');
    var prevHidden = helperStatus ? helperStatus.hidden : true;
    if (helperStatus) { helperStatus.textContent = msgs.join(' · '); helperStatus.hidden = !msgs.length; }
    if (helperStatus && prevHidden !== helperStatus.hidden) refitTrayIfNeeded();   // v13: 상태 줄이 생기고 사라질 때 트레이 높이가 바뀐다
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
    if (kind !== 'candidates') return;
    onCandidatesClick();
  }
  function runSolvableCheck() {
    if (screen !== 'game' || !puzzle || cleared) return;
    if (quests.wallet.solve <= 0) {
      Snd.play('invalid');
      toast('풀 수 있나? 힌트가 없어요 — 상점에서 구매해 보세요');
      return;
    }
    if (solveState.key !== puzzle.key) { solveState.key = puzzle.key; solveState.result = null; }
    /* v18: 1개 차감 후 E.canSolve — timeout(판이 너무 비어 답 못 하는 경우)은 미차감 */
    var res = E.canSolve(puzzle, placements, { maxNodes: SOLVE_MAX_NODES });
    var sig = helperSignature();
    if (res.status === 'timeout') {
      solveState.result = { sig: sig, status: 'timeout', text: '판이 너무 비어 있어요 — 조각을 더 놓고 다시 물어보세요' };
      Snd.play('select');
      toast(solveState.result.text);
      refreshHelpers();
      emitState();
      return;
    }
    quests.wallet.solve -= 1;
    writeQuestState();
    helperUsedThisPuzzle = true;
    if (res.status === 'solvable') solveState.result = { sig: sig, status: 'solvable', text: '아직 풀 수 있어요 ✓' };
    else solveState.result = { sig: sig, status: 'unsolvable', text: '지금 배치로는 풀 수 없어요 ✕' };
    Snd.play(res.status === 'solvable' ? 'place' : 'invalid');
    toast(solveState.result.text);
    updateQuestUi();
    refreshHelpers();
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
  tutPrev.addEventListener('click', tutorialStepPrev);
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
  /* v11 보조기능 버튼 (v14: 후보 · 풀 수 있나? · 정답 1개 3버튼) */
  if (btnHelpCand) btnHelpCand.addEventListener('click', function () { toggleHelper('candidates'); });
  if (btnHelpSolve) btnHelpSolve.addEventListener('click', runSolvableCheck);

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

  /* v18 보석 · 상점 · 퀘스트 배선 */
  levelsQuests.addEventListener('click', function () { openQuests('daily'); });
  levelsStore.addEventListener('click', openStore);
  menuQuests.addEventListener('click', function () { hideMenu(); openQuests('daily'); });
  menuStore.addEventListener('click', function () { hideMenu(); openStore(); });
  storeClose.addEventListener('click', hideStore);
  storeCloseBtn.addEventListener('click', hideStore);
  storeSheet.addEventListener('click', function (e) { if (e.target === storeSheet) hideStore(); });
  btnWatchAd.addEventListener('click', startAd);
  adRewardOk.addEventListener('click', hideAdModal);
  adModal.addEventListener('click', function (e) { if (e.target === adModal && adPhase === 'reward') hideAdModal(); });
  buyBtns.forEach(function (btn) {
    btn.addEventListener('click', function () { buyHint(btn.getAttribute('data-kind')); });
  });
  /* v21 볼륨 바를 움직이면 그 행의 수량 · 합계 · 버튼 금액을 실시간 갱신 */
  HINT_KINDS.forEach(function (kind) {
    var slider = qtySliders[kind];
    if (!slider) return;
    slider.addEventListener('input', function () { renderStoreRow(kind); });
  });
  questClose.addEventListener('click', hideQuests);
  questCloseBtn.addEventListener('click', hideQuests);
  questSheet.addEventListener('click', function (e) { if (e.target === questSheet) hideQuests(); });
  questTabs.addEventListener('click', function (e) {
    var tab = e.target && e.target.closest ? e.target.closest('.quest-tab') : null;
    if (!tab) return;
    questTab = tab.getAttribute('data-tab');
    renderQuestList();
  });
  questList.addEventListener('click', onQuestListClick);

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
      if (!adModal.hidden) { if (adPhase === 'reward') hideAdModal(); return; }
      if (!questSheet.hidden) { hideQuests(); return; }
      if (!storeSheet.hidden) { hideStore(); return; }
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
    if (!menuSheet.hidden || !helpSheet.hidden || !collectionSheet.hidden || !collectionDetail.hidden ||
      !storeSheet.hidden || !questSheet.hidden || !adModal.hidden) return;
    var k = (e.key || '').toLowerCase();
    if (k === 'r') { e.preventDefault(); doRotate(); }
    else if (k === 'f') { e.preventDefault(); doFlip(); }
    else if (k === 'x' || k === 'backspace' || k === 'delete') { e.preventDefault(); doRemove(); }
    else if (k === 'u' || k === 'z') { e.preventDefault(); doUndo(); }
    else if (k === 'h') { e.preventDefault(); doHint(); }
  });

  /* ── 공개 상태 (향후 온라인 대전 연동용) ─────────────── */
  window.PentominoGame = {
    version: 24,
    getState: getState,
    getLevelList: function () { return boardLevelList(); },
    displayLevelOf: displayLevelOf,
    getQuests: function () { return questsSnapshot(); },
    openStore: openStore,
    openQuests: openQuests,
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
      return { conn: E.connectionCandidates(puzzle, placements) };
    },
    canSolveNow: function (opts) { return E.canSolve(puzzle, placements, opts); },
    getHelpers: function () { return { candidates: helpState.candidates, candidatesRemaining: candRemaining(), wallet: { candidates: quests.wallet.candidates, solve: quests.wallet.solve, hint: quests.wallet.hint } }; }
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
    updateQuestUi();
    showScreen('levels');
  }
  init();
})();
