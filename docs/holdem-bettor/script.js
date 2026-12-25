/* 1인용 홀덤 — 사기라며? 그럼 혼자 해 봐 (5세트 빚 상환) v28
 * v28: 세트당 빚 증가율 +20% → +30% (REPAY_GROWTH = 1.30). 총 빚은 v25/v27 확정값 그대로
 *        (쉬움 2,400 · 보통 9,600 · 어려움 21,600 · 매우 어려움 48,600칩 = 600 × N²).
 *        총 빚을 5세트에 등비 1.3배로 배분(5칩 단위 반올림 · 5세트 잔차 보정):
 *          쉬움(2쌍)        265 → 345 → 450 → 585 → 755 (총 2,400)
 *          보통(4쌍)        1,060 → 1,380 → 1,795 → 2,330 → 3,035 (총 9,600)
 *          어려움(6쌍)      2,390 → 3,105 → 4,035 → 5,250 → 6,820 (총 21,600)
 *          매우 어려움(9쌍) 5,375 → 6,985 → 9,085 → 11,805 → 15,350 (총 48,600)
 *        오프닝 4컷 대사·도장도 "세트마다 30%씩 붙는다" / +30%로 갱신.
 *        v27 배율(×0.95 · 0.95/0.779/0.646) · v26 스토리 구조 · 컷신 내비게이션 · 엔딩 도감 · 5세트 규칙은 그대로. 캐시 ?v=28.
 * v27: 전체 배율 ×0.95 — 단계 계수를 기본 ×1.00/×0.82/×0.68 에서 ×0.95/×0.779/×0.646 으로 조정.
 *        · 1차: 쉬움(2쌍) ×1.90 · 보통(4쌍) ×3.80 · 어려움(6쌍) ×5.70 · 매우 어려움(9쌍) ×8.55
 *          (평균 핸드 기대값 = 1/N × ×0.95N = 0.95 < 1, 좋은 패만 +EV)
 *        · 2차: K=4 ×3.11 · K=6 ×4.67 · K=3 ×2.33 (0.82 × 0.95 = 0.779)
 *        · 3차: K=4 ×2.58 · K=6 ×3.87 · K=3 ×1.93 (0.68 × 0.95 = 0.646)
 *        · 정수 1/10000 계수 STAGE_FACTOR_BP = [0, 9500, 7790, 6460], odds = floor(K × BP / 100) / 100 —
 *          소수 둘째 자리 내림, 부동소수 오차 없음.
 *        · 총 빚은 ×0.95 조정 전 기준 1차 배율 N(×1.00)으로 고정한 maxOneWin(1,000 × N = 2,000/4,000/6,000/9,000칩)으로
 *          계산해 v25 확정값 그대로 — 쉬움 2,400 · 보통 9,600 · 어려움 21,600 · 매우 어려움 48,600칩 (600 × N²).
 *        · v26 스토리 대사·컷신 내비게이션·엔딩 도감·5세트 규칙은 그대로. 캐시 ?v=27.
 * v26: 스토리 대사 전면 개편 — 사용자 확정 대사로 오프닝 4컷 · 완주 5컷(6→5) · 일반 파산 3컷 · 막판 파산 4컷,
 *        엔딩 도감 한 줄 소개(ENDING_DEFS · PROLOGUE_DEF)도 같은 대사로 맞춤.
 *        규칙·수치·컷신 이전/다음 내비게이션·엔딩 도감 저장은 그대로. 캐시 ?v=26.
 * v25: 총 빚 비율을 모든 난이도 60%로 통일 — 총 빚 = round(1승 최대금액 × max(0.60 × N, 1.2)) = 600 × N².
 *        쉬움 2,400(유지) · 보통 9,600 · 어려움 21,600 · 매우 어려움 48,600칩.
 *        상환표(v25, 5세트 +20%):
 *          쉬움(2쌍)        325 → 385 → 465 → 555 → 670 (총 2,400)
 *          보통(4쌍)        1,290 → 1,550 → 1,860 → 2,230 → 2,670 (총 9,600)
 *          어려움(6쌍)      2,905 → 3,485 → 4,180 → 5,015 → 6,015 (총 21,600)
 *          매우 어려움(9쌍) 6,530 → 7,835 → 9,405 → 11,285 → 13,545 (총 48,600)
 *        그 외 v24 기능(컷신 이전/다음·엔딩 도감·4~5세트 막판 파산)과 v22 규칙은 그대로. 캐시 ?v=25.
 * v24: ① 스토리 컷신 양방향 넘기기 — '이전' 버튼 · ←(ArrowLeft) · 좌측 30% 탭/클릭 · 오른쪽 스와이프 = 이전 컷,
 *        '다음' 버튼 · →/Enter/Space · 우측 탭/클릭 · 왼쪽 스와이프 = 다음 컷, 첫 컷에서는 '이전' 비활성(숨김).
 *        빠르게 넘겨도 되돌아갈 수 있고, 엔딩 마지막 컷은 씬 클릭으로 닫히지 않는다(다시 도전 / 첫 화면으로만).
 *     ② 총 세트 수 10 → 5 (모든 난이도). 5게임 = 1세트, 세트마다 +20%.
 *        세트 수가 절반이 되어 v22의 총 빚을 그대로 두면 완주율이 붕괴(C+ 17/13/7/3%)하므로,
 *        총 빚 = round(1승 최대금액 × max(0.4×N, 1.2)) — 2,400 / 6,400 / 14,400 / 32,400칩으로 조정.
 *        0.4×N: 10세트의 40% 수준(시뮬레이션에서 v22 10세트 C/C+ 완주율과 거의 같게 나옴),
 *        1.2 하한: 총 빚 > 1승 최대금액(첫 판 1차 올인 1승 후 무베팅 존버 0% 조건)을 지키기 위한 쉬움 보정.
 *        막판 파산 엔딩 기준 = 4~5세트(1~3세트는 일반 파산).
 *     ③ 엔딩 도감(localStorage holdemBettor.endingsUnlocked.v1) — 시작 화면 '엔딩 도감 0/3' 버튼.
 *        해금한 엔딩은 다시 보기(이전/다음 내비게이션 그대로), 미해금은 잠김 + 해금 조건만 표시.
 *        엔딩 재시청은 게임 상태를 건드리지 않고 도감으로 돌아온다. 프롤로그는 항상 열림.
 *     ④ 캐시 ?v=24.
 * v23: 이름 개명(→ 1인용 홀덤) + 오프닝 스토리 4컷 + 엔딩 3종 컷신.
 *     ① 제목 '1인용 홀덤', 태그라인 '사기라며? 그럼 혼자 해 봐' — 시작 화면·HUD 브랜드·도움말·index.html.
 *     ② 오프닝 4컷(빈털터리 → 적반하장 → 채권자의 제안 → 마감 조건): 첫 방문 시 자동 재생
 *        (localStorage holdemBettor.storySeen.v1), 시작 화면의 '프롤로그 스토리 보기' 버튼으로 언제든 재시청.
 *     ③ 엔딩 3종 — 완주(청산 후, MIT 블랙잭 연결 후일담 6컷) · 일반 파산(1~3세트, 3컷) ·
 *        막판 파산(4~5세트, 4컷). 파산은 마지막 판 리버 결과를 먼저 확인한 뒤 '결과 확인' 버튼을
 *        눌렀을 때 엔딩으로 전환된다. 모든 엔딩 마지막 컷에 '다시 도전' / '첫 화면으로' 버튼.
 *     ④ 컷신 오버레이(#story): 클릭·탭·Enter·Space 로 다음 컷, 우측 상단 '건너뛰기'(엔딩은 마지막 컷으로),
 *        부드러운 페이드 전환, 컷마다 미니멀 SVG 일러스트(빚 장부·카드 덱·꺼지는 조명·철문·새벽 등).
 *     ⑤ v22 규칙·수학은 그대로 보존한다(아래 v22 이하 기록 참고).
 * v22: 옵션 C (옵션 A + 옵션 B 동시 적용) — 진짜 홀덤식 '1차 진입 → 2·3차 레이즈' + 단계 계수 격차 확대.
 *     A. 2·3차(플랍·턴) 추가 베팅은 **1차(프리플랍)에 베팅해 진입한 핸드에만** 허용한다.
 *        · 2·3차에서 어떤 핸드 i에 베팅하려면 g.hands[i].bets[0] > 0 (1차 베팅) 이어야 한다.
 *        · 1차에 베팅하지 않은 핸드는 살아 있어도(승률 > 0) canBetHand === false — 버튼 비활성 + '1차 미진입' 뱃지.
 *        · 1차에 베팅한 핸드가 2·3차에 탈락(승률 0)하면 기존대로 베팅 불가.
 *        · 1차에 베팅한 핸드가 0개면 2·3차에 베팅할 핸드가 없어 버튼이 모두 비활성되고
 *          안내 문구와 함께 진행 버튼(턴 공개 → / 리버 · 정산 →)으로 바로 넘어간다.
 *        · g.stageAlive(K)·stageOdds는 기존과 동일하게 '살아 있는 전체 핸드 수 K' 기준 —
 *          1차 미진입 핸드도 K에 포함된다(배율 왜곡 없음).
 *     B. 단계 계수 격차 확대 — STAGE_FACTOR = [0, 1.00, 0.82, 0.68]
 *        · 1차(프리플랍): K = N, ×1.00 → 쉬움 ×2.00 · 보통 ×4.00 · 어려움 ×6.00 · 매우 어려움 ×9.00
 *        · 2차(플랍): 생존 K, ×0.82 → K=4 ×3.28 · K=6 ×4.92 · K=3 ×2.46
 *        · 3차(턴): 생존 K, ×0.68 → K=4 ×2.72 · K=6 ×4.08 · K=3 ×2.04
 *        · odds = Math.floor(K × STAGE_FACTOR_PCT × 100) / 100 시 소수 둘째 자리 내림(정수 백분율) — 하한 없음, 모든 K·단계에서 배율 < K (양방 불가).
 *     C. 확정 빚 공식 유지(사용자 확정) — 1차 계수가 1.00이 되어도 50% 핸드 한도(maxBetHands = floor(n/2)) 때문에 전 핸드 분산(무위험 양방) 불가.
 *        · maxOneWin = 시작 칩 1,000 × 1차 배율 = 2,000 / 4,000 / 6,000 / 9,000칩
 *        · 총 빚 = maxOneWin × N = 4,000 / 16,000 / 36,000 / 81,000칩 (세트마다 +20%, 5칩 단위 반올림 + 10세트 잔차 보정)
 *     D. UI — 2·3차 생존 핸드 중 1차 미진입 핸드는 차분한 '1차 미진입' 뱃지(.notentered)로 구분하고,
 *        해당 카드를 탭하면 하단 공통 베팅 바 버튼이 비활성화되며 '1차에 베팅한 핸드만 2·3차 추가 베팅 가능' 안내를 띄운다.
 *        시작 화면·도움말에 옵션 A 규칙, 단계 계수 ×1.00/×0.82/×0.68, 새 빚 총액·1~10세트 상환표를 반영. 캐시 ?v=22.
 *     E. 검증 — tests/holdem-balance-sim.js · documents/holdem-bettor/balance-sim-v22.txt.
 * v21: 생존 핸드 수 K 기반 유동 공통 배율 — 배율 = 내림(K × 단계 계수).
 *     ① 같은 단계의 모든 살아 있는 핸드(K개)에 똑같은 배율 하나가 붙되, 그 배율이
 *        난이도 고정값이 아니라 '살아 있는 핸드 수 K × 단계 계수'로 매 단계 유동적으로
 *        바뀐다. 탈락한 핸드는 K에서 빠지므로 핸드가 죽을수록 배율도 즉시 내려간다.
 *        단계 계수 STAGE_FACTOR = [0, 0.96, 0.86, 0.78] (1차 · 2차 · 3차 공통).
 *          · 1차(프리플랍): K = N, 계수 0.96 → 쉬움 ×1.92 · 보통 ×3.84 · 어려움 ×5.76 · 매우 어려움 ×8.64
 *          · 2차(플랍): 계수 0.86 → K=6이면 ×5.16, K=3이면 ×2.58
 *          · 3차(턴): 계수 0.78 → K=3이면 ×2.34 (v20 고정 ×3.90이면 3핸드 1/3씩 걸어
 *            +30% 확정이던 양방 필승법이 0.78배(손실)로 원천 차단된다)
 *        소수 둘째 자리 처리는 내림(Math.floor(K × 정수계수) / 100) — 반올림으로
 *        K × 배율 > K가 되어 양방이 열리는 일까지 막는다. 하한·상한 없음.
 *     ② v20의 난이도×단계 고정 배율 FIXED_ODDS는 없앴다. 1차는 승률 계산 없이
 *        K=N × 0.96, 2·3차는 남은 커뮤니티 카드 전수 조사로 승률을 구해 '탈락(승률 0)'과
 *        '승리 확정(생존 핸드 1개)' 판정에만 쓴다(배율 산출에는 미사용, 확률·승률 비노출).
 *     ③ 1핸드만 생존(K = 1)이면 기존과 같이 승리 확정(배율 null) + 자동 리버 정산.
 *        한 판 베팅 핸드 한도 maxBetHands(n) = floor(n/2)도 그대로 유지한다.
 *     ④ v21 빚 상환표 — 사용자 확정 공식: 1승 최대금액 × N(쌍 수)을 총 빚으로 하고
 *        세트마다 +20%씩 등비 배분(1승 최대 1,920/3,840/5,760/8,640 → 총 빚 3,840/15,360/34,560/77,760칩).
 *        tests/holdem-balance-sim.js · documents/holdem-bettor/balance-sim-v21.txt 참고.
 *     ⑤ UI — HUD 배지 '공통 배율 ×2.34 (3핸드)'처럼 K에 따라 유동적으로 바뀌는 배율을
 *        보여 주고, 시작 화면·도움말에 '생존 핸드 수 × 단계 계수'와 K별 예시 배율표를 안내.
 * v20: 배당을 '난이도 × 단계 공통 고정 배율'로 전면 개편 + 난이도별 빚 상환표.
 *     ① 핸드별 승률 기반 개별 배율(oddsFor 동적 계산)을 없앴다. 같은 단계의 모든
 *        살아 있는 핸드에 똑같은 고정 배율 FIXED_ODDS[difficulty][stage]이 붙는다.
 *        단계별 배율은 '살아 있는 평균 핸드의 기대값(EV = 평균 승률 × 배율)'이
 *        0.95~1.00 근처가 되도록 정했다 — 같은 단계의 평균적인 핸드는 살짝 -EV,
 *        좋은 패(+EV 빈틈)를 고르면 확실히 +EV가 되는 구조다.
 *        · 1차(프리플랍): 평균 승률 1/N → 배율 ≈ 0.95~0.98 × N
 *          쉬움 1.95 · 보통 3.90 · 어려움 5.75 · 매우 어려움 8.55
 *        · 2차(플랍): 생존 핸드 평균 승률의 역수 × 0.95~0.98
 *          쉬움 1.90 · 보통 3.80 · 어려움 5.65 · 매우 어려움 8.20
 *        · 3차(턴): 생존 핸드 평균 승률의 역수 × 0.95~0.98
 *          쉬움 1.80 · 보통 3.00 · 어려움 3.90 · 매우 어려움 4.85
 *     ② 프리플랍 몬테카를로(9,000표본) 계산을 게임 흐름에서 제거했다 — 1차는 모든
 *        핸드가 베팅 가능하므로 승률 계산 자체가 필요 없다. 플랍·턴도 배율 산출에는
 *        승률을 쓰지 않고, 남은 커뮤니티 카드 전수 조사(플랍 C(43~45,2), 턴 30~44)로
 *        정확한 승률을 구해 '탈락(승률 0)'과 '승리 확정(생존 핸드 1개)' 판정에만
 *        사용한다. 확률·승률 숫자는 여전히 화면에 노출하지 않는다.
 *     ③ 50% 핸드 수 제한(maxBetHands = floor(n/2): 쉬움 1·보통 2·어려움 3·매우 어려움 4)과
 *        1핸드 생존 시 '승리 확정' 자동 리버 정산은 그대로 유지한다.
 *     ④ 난이도별 빚 상환표(REPAY_BASE = 쉬움 135·보통 800·어려움 2,000·매우 어려움 3,800,
 *        성장률 1.20) — 10세트 총액 3,505 / 20,765 / 51,910 / 98,635칩으로 각 난이도의
 *        '시작 칩 × 1차 고정 배율'(1회 올인 승리 시 최대 칩 1,950 / 3,900 / 5,750 / 8,550칩)을
 *        충분히 넘어, '첫 판 1차 올인 1승 후 10세트 무베팅 존버'가 수학적으로 불가능(0%)하다.
 *     ⑤ UI — HUD 단계 줄에 그 단계의 공통 고정 배율(예: 고정 배율 ×3.85)을 표시하고,
 *        시작 화면·도움말에 난이도별 고정 배율표와 난이도별 10세트 빚 총액을 안내한다.
 * v19: 양방(전 핸드 더치) 필승법 차단 2종 + 밸런스 재튜닝.
 *     ① 방법 A — 1차 반환 계수 ODDS_RETURN[1] = 0.95 (< 1.0). 2차 0.68 · 3차 0.44.
 *     같은 승률에 비례해 여러 핸드에 나눠 거는 더치(분산) 베팅의 기대수익이 1차부터
 *     항상 음수(원금 미만)가 된다. 하한 1.50·1.38·1.22, 상한 32·9·4.5, 간격 0.75·0.80.
 *     ② 방법 B — 한 판(1·2·3차 전체)에 베팅할 수 있는 서로 다른 핸드 수를
 *     maxBetHands(n) = floor(n/2)로 제한(2쌍 1 · 4쌍 2 · 6쌍 3 · 9쌍 4 = 9쌍의 44.4%).
 *     이미 이번 판에 베팅한 핸드는 추가 베팅 가능, 베팅이 0인 새 핸드는 상한 도달 시
 *     placeBet·placeRatioBet·allIn 모두 엔진에서 차단한다. 초기화로 판 베팅 합계가
 *     0이 된 핸드는 슬롯이 비워져 다른 핸드를 다시 고를 수 있다.
 *     ③ 10세트 빚 상환 밸런스 재튜닝 — REPAY_BASE 70 · GROWTH 1.15
 *     (70→80→95→105→120→140→160→185→215→245 · 총 1,415).
 *     ④ UI — HUD에 '베팅 핸드 N/M' 카운터, 상한 도달 뒤 아직 베팅하지 않은 핸드를
 *     고르면 하단 비율·올인 버튼을 비활성화하고 '이번 판 최대 N핸드까지 베팅 가능' 안내.
 *     시작 화면 규칙·도움말에 50% 한도와 새 배당 구조(0.95/0.68/0.44) 반영.
 * v18: 난이도 표시 이름 변경 — 2쌍 쉬움 · 4쌍 보통 · 6쌍 어려움 · 9쌍 매우 어려움.
 *     내부 키(easy · normal4 · normal · hell)와 쌍 수·밸런스는 그대로 유지한다.
 * v17: ① 승부 확정 조기 종료 — 플랍(2차)·턴(3차)에서 승률이 살아 있는 핸드가 정확히
 *     1개뿐(나머지 전부 탈락)이면 이미 승부가 끝난 상태로 본다(g.decidedEarly).
 *     살아남은 핸드에는 배율을 표시하지 않고 '승리 확정' 뱃지만 보여 주며 추가 베팅을
 *     엔진·UI 모두에서 차단한다. 남은 커뮤니티 카드(턴→리버 또는 리버)를 자동 공개해
 *     곧바로 리버 정산 화면으로 넘어가고, 이후 흐름은 기존 '결과 확인 →' 그대로다.
 *     ② 4쌍 난이도 추가 — 2·4·6·9쌍(쉬움·보통·어려움·매우 어려움). 4쌍은 2열×2줄
 *     그리드(.hands.n-4)로 배치한다.
 *     ③ 카드별 베팅 버튼 제거 — 카드를 눌러 선택(g.selectedHandIndex)하고 하단 공통
 *     베팅 바(.bet-row: H# 선택됨 + +1%·+10%·+50%·올인·초기화)로 베팅한다.
 *     탈락한 핸드는 선택할 수 없고, 선택한 핸드가 탈락하면 살아 있는 첫 핸드로 자동 이동.
 * v16: 사운드 추가 — Web Audio API 효과음(칩 딸깍·카드 플립/착지·쇼다운 스웰·리버 정산·
 *     세트 상환/청산/파산 징글·UI 클릭) + assets/bgm.mp3(40초 포커 라운지 재즈 루프,
 *     HTMLAudio loop, volume 0.22 페이드인). 브라우저 자동재생 정책을 따라 첫 사용자
 *     조작(테이블에 앉기 등) 때 AudioContext.resume()과 함께 BGM을 시작한다.
 *     시작 화면과 HUD 상단에 소리 토글(스피커 아이콘)을 두고 설정을 localStorage
 *     (holdemBettor.sound.v1)에 저장한다. AudioContext가 없는 헤드리스 환경에서도
 *     모든 사운드 호출이 오류 없이 no-op으로 동작한다.
 * v15: 비율 베팅 기준을 현재 보유 칩이 아니라 각 단계 베팅 전 칩(g.stageStartChips)으로 변경.
 *     게임 시작(1차)과 플랍·턴 진입 시점의 보유 칩을 저장하고, 버튼(+1% · +10% · +50%)은
 *     Math.ceil(단계 시작 칩 × 비율 / 100)만큼씩 남은 칩 한도 내에서 베팅한다.
 *     예) 1000칩에서 +10%는 100칩씩 10번 → 전액, +50%는 2번 → 전액, 104칩 +10%는 11칩씩
 *     (10번째에 5칩) → 전액. 핸드 탭(+1%)도 같은 기준.
 * v14: 카드 무늬 색 2색/4색 설정 — 시작 화면과 게임 중 HUD에서 전환, localStorage에 저장.
 *     2색(기본) ♠♣ 검정 · ♥♦ 빨강 / 4색 ♠ 검정 · ♥ 빨강 · ♦ 노랑 · ♣ 파랑(초록색 금지).
 *     카드마다 무늬 클래스 suit-s/suit-h/suit-d/suit-c를 붙이고, 색은
 *     #holdem-app[data-suit-colors="2|4"] 아래 CSS가 정한다.
 * 표준 52장 덱, 2·4·6·9쌍 핸드 + 커뮤니티 5장.
 * 1차(프리플랍) → 플랍(2차) → 턴(3차) → 리버 정산. 단계별 배당은 1차 ≫ 2차 ≫ 3차.
 * v13: 베팅 버튼을 비율(+1% · +10% · +50%)과 올인으로 교체 — 최소 1칩을 보장하고
 *     보유 0칩이면 비활성. (v15부터 기준은 클릭 시점 보유 칩이 아니라 단계 시작 칩.)
 *     올인 쇼다운에 연출을 더했다 — 보드 골드 스포트라이트(.board.showdown-active),
 *     배너 빛 스윕, 카드 3D 플립+쉬머+착지 팝(플랍 순차, 턴·리버는 골드 스파크),
 *     베팅한 핸드 긴장감 글로우(.tension), 리버 승자 확정 플래시(.win-flash).
 *     템포: 1차 올인 2.6초(2×1.3초), 2차 올인 1.3초.
 * v13.2: 리버 정산 화면 통합 — 상단엔 '리버 정산 · 승자 족보' 제목과 베팅/회수/손익 3칸
 *     요약만 두고(중복 미니 커뮤니티·핸드 행 제거), 핸드별 최종 족보·적중 뱃지·회수·
 *     단계별 정산(1차 50 ×2.12 (÷2) → 106)은 핸드 그리드 카드 안에 바로 보여 준다.
 *     어려움 6쌍은 모바일에서도 3열×2줄(n-6) 컴팩트 그리드.
 * v11: 올인 쇼다운 — 베팅으로 보유 칩이 0이 된 상태(올인)에서 진행 버튼을 누르면
 *     플랍 → 턴 → 리버를 쇼다운 배너와 함께 자동으로 이어서 공개한다(1차·2차 올인
 *     모두). 진행 중에는 버튼을 비활성화해 중복 클릭을 막고, 리버 정산 뒤에는
 *     v10 그대로 결과를 먼저 보여 준 뒤 결과 확인 버튼에서 회복·파산을 확정한다.
 * v10: "파산 후에도 게임이 계속 이어지는" 버그 수정. v9에서 칩 0일 때 세트 정산으로
 *     건너뛰던 길을 없애고 리버 결과를 먼저 보게 바꾸면서, 리버 결과 확인 버튼
 *     (nextGame)이 칩 0인 플레이어에게도 다음 게임을 새로 딜해 버렸다. 이제
 *     nextGame에서 파산을 확정한다 — 세트 마지막 게임이면 상환액보다 적을 때
 *     ('repay'), 세트 중간이면 보유 칩이 0이라 다음 게임에 베팅할 수 없을 때
 *     ('broke') status='bankrupt'로 끝내고 새 게임을 딜하지 않는다. 파산 확인
 *     버튼 뒤에는 어떤 동작(advance·bet·next·repay)도 상태를 되돌리지 못한다.
 * v9: 난이도별 쌍 수를 쉬움 2쌍 · 어려움 6쌍 · 매우 어려움 9쌍으로 변경(2쌍은 하한/계수로
 *     1차 ~2.3 / 2차 ~1.4 / 3차 ~1.05 배, 9쌍은 1차 상한을 32배로 넓혀 약한 핸드
 *     변별력 확보). 리버 정산 뒤에는 플레이어가 하단 버튼(결과 확인 / 세트 정산
 *     확인)을 직접 눌러야 다음 게임·상환·파산 모달로 넘어가고, 파산 모달에는
 *     마지막 판 요약(승자 족보·총 배팅/회수·부족 금액)을 표시한다.
 * v2: 승률(%) 화면에서 완전 삭제(배당률만 노출), 리버 결과를 모달 대신 테이블
 *     패널로 바꿔 커뮤니티·핸드·최종 족보·단계별 정산을 천천히 보게 함.
 * 5게임 = 1세트, 5세트 상환.
 * 엔진(순수 로직) + UI. Node에서 require할 수 있도록 DOM 코드는 boot() 안에 둔다.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HoldemEngine = api;
  if (typeof document !== 'undefined' && document.getElementById('holdem-app')) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { api.boot(); });
    } else {
      api.boot();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ 상수 */
  var SETS = 5;               // 총 세트 수 (v24: 10 → 5)
  var GAMES_PER_SET = 5;      // 한 세트 = 5게임

  var START_CHIPS = 1000;     // 시작 칩
  /* v25 빚 공식 — 총 빚을 모든 난이도에서 v22 10세트 총 빚의 60%로 통일했다.
   *   1승 최대금액(maxOneWin) = 시작 칩 1,000 × 1차 배율 = 1,000 × (N × 1.00)
   *     쉬움 2,000 · 보통 4,000 · 어려움 6,000 · 매우 어려움 9,000칩
   *   총 빚 = round(1승 최대금액 × max(TOTAL_DEBT_RATIO × N, TOTAL_DEBT_MIN_MULT)) = 600 × N²
   *     TOTAL_DEBT_RATIO = 0.60 (v25: 모든 난이도 v22 10세트 총 빚의 60%)
   *     TOTAL_DEBT_MIN_MULT = 1.2 (쉬움 0.60 × 2 = 1.2와 동일 — 총 빚 > 1승 최대금액 유지)
   *     쉬움 2,400 · 보통 9,600 · 어려움 21,600 · 매우 어려움 48,600칩
   *   이 총 빚을 5세트에 세트마다 +30%(REPAY_GROWTH = 1.30)씩 커지게 등비 배분:
   *     base = 총 빚 / Σ_{i=0}^{4} 1.3^i (≈ 9.0431)
   *     세트별 = round(base × 1.3^(세트-1) / 5) × 5, 5세트에 잔차를 더해 합계 = 총 빚.
   *   결과 상환표(v28):
   *     쉬움(2쌍)        265 → 345 → 450 → 585 → 755       (총 2,400)
   *     보통(4쌍)        1,060 → 1,380 → 1,795 → 2,330 → 3,035 (총 9,600)
   *     어려움(6쌍)      2,390 → 3,105 → 4,035 → 5,250 → 6,820 (총 21,600)
   *     매우 어려움(9쌍) 5,375 → 6,985 → 9,085 → 11,805 → 15,350 (총 48,600)
   *   총 빚 > 1승 최대금액이므로 '첫 판 1차 올인 1승 후 무베팅 존버'는 0%.
   *   clear rate: tests/holdem-balance-sim.js 실행 결과 참고. */
  var TOTAL_DEBT_RATIO = 0.60;      // v25: 총 빚 = 1승 최대금액 × N × 0.60 (모든 난이도 통일)
  var TOTAL_DEBT_MIN_MULT = 1.2;    // v24: 총 빚 > 1승 최대금액 하한 (원-샷 올인 승리로 전액 상환 불가)
  var REPAY_GROWTH = 1.30;    // v28: 세트마다 상환액 증가율 +30% (난이도 공통)

  /* v17: 쉬움 2쌍 · 보통 4쌍 · 어려움 6쌍 · 매우 어려움 9쌍 (normal 키는 기존 6쌍 호환 유지) */
  var DIFFICULTIES = {
    easy:    { key: 'easy',    hands: 2, label: '쉬움', note: '2쌍 · 초보용' },
    normal4: { key: 'normal4', hands: 4, label: '보통', note: '4쌍 · 중간' },
    normal:  { key: 'normal',  hands: 6, label: '어려움', note: '6쌍 · 표준' },
    hell:    { key: 'hell',    hands: 9, label: '매우 어려움', note: '9쌍 · 고난도' }
  };
  var DIFFICULTY_KEYS = ['easy', 'normal4', 'normal', 'hell'];

  var STAGES = [
    null,
    { key: 'preflop', no: 1, short: '1차', name: '1차 · 프리플랍', hint: '핸드 2장만 보고 베팅 · 계수 0.95' },
    { key: 'flop',    no: 2, short: '2차', name: '2차 · 플랍',    hint: '커뮤니티 3장 공개 · 계수 0.779' },
    { key: 'turn',    no: 3, short: '3차', name: '3차 · 턴',      hint: '커뮤니티 4장 공개 · 계수 0.646' }
  ];

  /* v22: 생존 핸드 수 K 기반 유동 공통 배율 — 옵션 B(단계 계수 격차 확대).
   *  - 그 단계에서 살아 있는 핸드 수 K(탈락 핸드 제외 — 1차 미진입 핸드도 K에 포함) × 단계 계수를
   *    소수 둘째 자리 내림한 값이 살아 있는 모든 핸드에 똑같이 붙는다.
   *  - v27: 전체 배율 ×0.95 — 기본 계수 [0, 1.00, 0.82, 0.68] × 0.95 = [0, 0.95, 0.779, 0.646].
   *    · 1차(프리플랍): K = N, 계수 0.95 — 평균 핸드(승률 1/N)의 기대값 0.95 (< 1), 좋은 패만 +EV.
   *      쉬움 ×1.90 · 보통 ×3.80 · 어려움 ×5.70 · 매우 어려움 ×8.55
   *      (계수 0.95여도 한 판 베팅 핸드 상한 maxBetHands = floor(n/2) 때문에 전 핸드 분산(양방) 불가.)
   *    · 2차(플랍): 계수 0.779 — K=4 ×3.11 · K=6 ×4.67 · K=3 ×2.33 (생존 K가 줄면 더 내려감).
   *    · 3차(턴): 계수 0.646 — K=4 ×2.58 · K=6 ×3.87 · K=3 ×1.93. K개에 1/K씩 나눠 걸어도 0.646배(손실).
   *  - 하한(ODDS_FLOOR) 없음. K=2여도 2 × 0.646 = 1.29 > 1 이라 살아 있는 핸드는 베팅 가능하지만,
   *    두 핸드에 1/2씩 걸면 회수율 0.646로 손실이다.
   *  - 승률(%)은 화면에 절대 노출하지 않는다. 배율만 보고 판단한다. */
  var PAYOUT_SCALE = 0.95;                          // v27: 전체 배율 ×0.95
  var BASE_STAGE_FACTOR = [0, 1.00, 0.82, 0.68];    // v22 기본 단계 계수 (×0.95 조정 전)
  var STAGE_FACTOR = [0, 0.95, 0.779, 0.646];       // v27: 1차 · 2차 · 3차 공통 단계 계수 (BASE × 0.95)
  var STAGE_FACTOR_BP = [0, 9500, 7790, 6460];      // 1/10000 정수 계수 — 내림 계산에 사용(부동소수 오차 방지)

  /* v20: 승률은 게임 흐름에서 몬테카를로로 구하지 않는다(1차는 계산 자체를 안 하고,
   * 플랍·턴은 전수 조사). winProbs의 기본 표본 수는 테스트·밸런스 시뮬레이터가
   * 프리플랍 승률을 참고할 때만 쓰인다. */
  var PREFLOP_SAMPLES = 2500;   // 시뮬레이터·테스트용 프리플랍 몬테카를로 기본 표본
  var MAX_EXACT = 20000;        // 이 조합 수 이하면 전수 조사(플랍·턴)

  /* v11/v13: 올인 쇼다운에서 플랍·턴을 보여 주고 다음 카드를 열기까지의 간격(ms).
   * v13 템포: 1차 올인은 플랍 →(1.3초)→ 턴 →(1.3초)→ 리버 = 약 2.6초,
   * 2차(플랍) 올인은 턴 →(1.3초)→ 리버 = 약 1.3초에 정산까지 이른다. */
  var SHOWDOWN_STEP_MS = 1300;

  /* v13: 비율 베팅 버튼(+1% · +10% · +50%). 올인은 별도로 g.chips 전액. */
  var BET_RATIOS = [1, 10, 50];

  /* ------------------------------------------------------------------ 난수 */
  function mulberry32(a) {
    a = a | 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashSeed(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /* ------------------------------------------------------------------ 카드 */
  var RANK_TEXT = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  var SUIT_TEXT = ['\u2660', '\u2665', '\u2666', '\u2663']; // ♠ ♥ ♦ ♣
  var SUIT_KEYS = ['s', 'h', 'd', 'c'];
  var SUIT_CLASSES = ['suit-s', 'suit-h', 'suit-d', 'suit-c'];

  /* ------------------------------------------------- v14: 무늬 색 설정 */
  /* 2색(기본): ♠♣ 검정 · ♥♦ 빨강 / 4색: ♠ 검정 · ♥ 빨강 · ♦ 노랑 · ♣ 파랑.
   * 초록색은 어느 모드에서도 무늬 색으로 쓰지 않는다. */
  var COLOR_MODE_KEY = 'holdemBettor.suitColors.v1';
  var COLOR_MODES = ['2', '4'];
  var colorMode = '2';

  function normalizeColorMode(m) { return String(m) === '4' ? '4' : '2'; }
  function getColorMode() { return colorMode; }
  function setColorMode(m) { colorMode = normalizeColorMode(m); return colorMode; }
  function loadColorMode() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return '2';
      return normalizeColorMode(window.localStorage.getItem(COLOR_MODE_KEY));
    } catch (e) { return '2'; }
  }
  function saveColorMode(m) {
    var v = normalizeColorMode(m);
    try {
      if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(COLOR_MODE_KEY, v);
    } catch (e) {}
    return v;
  }
  function colorModeDesc(m) {
    return normalizeColorMode(m) === '4'
      ? '4색 · ♠ 검정 · ♥ 빨강 · ♦ 노랑 · ♣ 파랑'
      : '2색 · ♠♣ 검정 · ♥♦ 빨강';
  }
  /* 2색/4색 세그먼트 토글 — 시작 화면과 HUD가 같은 마크업을 쓴다. */
  function colorToggleHtml(m, opts) {
    var cur = normalizeColorMode(m);
    opts = opts || {};
    return '<div class="seg' + (opts.hud ? ' hud-seg' : '') + '" role="group" aria-label="카드 무늬 색 설정">' +
      COLOR_MODES.map(function (v) {
        var on = v === cur;
        return '<button type="button" class="seg-btn' + (on ? ' on' : '') + '" data-colors-set="' + v +
          '" aria-pressed="' + (on ? 'true' : 'false') + '">' + v + '색</button>';
      }).join('') + '</div>';
  }

  /* ------------------------------------------------- v16: 사운드 설정 */
  /* 효과음은 Web Audio API로 즉석 합성(부드러운 필터·엔벨로프)하고, 배경음악은
   * assets/bgm.mp3(약 40초 포커 라운지 재즈 루프)를 HTMLAudio로 낮은 볼륨(0.22)에
   * 깔아 준다. 브라우저 자동재생 정책 때문에 AudioContext.resume()과 BGM은 첫 사용자
   * 조작(테이블에 앉기 등) 때 unlock()으로 시작한다. 소리 설정은 localStorage에
   * 저장되며, 헤드리스(jsdom·Node, AudioContext 없음) 환경에서는 모든 함수가
   * 오류 없이 조용히 아무 것도 하지 않는다. */
  var SOUND_KEY = 'holdemBettor.sound.v1';
  var SOUND_MODES = ['on', 'off'];
  var BGM_SRC = 'assets/bgm.mp3';
  var BGM_VOLUME = 0.22;
  var soundMode = 'on';

  function normalizeSoundMode(m) { return String(m) === 'off' ? 'off' : 'on'; }
  function getSoundMode() { return soundMode; }
  function setSoundMode(m) { soundMode = normalizeSoundMode(m); return soundMode; }
  function loadSoundMode() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return 'on';
      return normalizeSoundMode(window.localStorage.getItem(SOUND_KEY));
    } catch (e) { return 'on'; }
  }
  function saveSoundMode(m) {
    var v = normalizeSoundMode(m);
    try {
      if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(SOUND_KEY, v);
    } catch (e) {}
    return v;
  }
  function soundModeDesc(m) {
    return normalizeSoundMode(m) === 'off'
      ? '소리 꺼짐 · 효과음과 배경음악을 재생하지 않습니다'
      : '소리 켜짐 · 효과음 + 은은한 배경음악';
  }
  /* 스피커 아이콘 — HUD에서는 아이콘만(컴팩트), 시작 화면에서는 아이콘+켜짐/꺼짐 글자. */
  function soundIconSvg() {
    return '<svg class="snd-ico" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">' +
      '<path d="M4 9.4h3.3L12 5.5v13L7.3 14.6H4z" fill="currentColor"/>' +
      '<path class="snd-on" d="M15.1 8.7c1.5 1.2 1.5 5.4 0 6.6M17.7 6.3c3 2.6 3 8.8 0 11.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>' +
      '<path class="snd-off" d="M15.6 9.4l4.8 5.2M20.4 9.4l-4.8 5.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '</svg>';
  }
  function soundToggleHtml(m, opts) {
    var on = normalizeSoundMode(m) !== 'off';
    opts = opts || {};
    var label = on ? '소리 끄기' : '소리 켜기';
    var title = on ? '소리 켜짐 · 누르면 끄기' : '소리 꺼짐 · 누르면 켜기';
    if (opts.hud) {
      return '<button type="button" class="tool sound-btn ' + (on ? 'on' : 'off') + '" data-sound-toggle="1"' +
        ' aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + label + '" title="' + title + '">' +
        soundIconSvg() + '</button>';
    }
    return '<button type="button" class="sound-switch ' + (on ? 'on' : 'off') + '" data-sound-toggle="1"' +
      ' aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + label + '" title="' + title + '">' +
      soundIconSvg() + '<span class="snd-txt">' + (on ? '켜짐' : '꺼짐') + '</span></button>';
  }

  /* ------------------------------------------------- v16: 오디오 엔진 */
  /* 모든 함수는 AudioContext가 없으면(헤드리스) 안전하게 no-op. */
  var AudioFx = (function () {
    var ctx = null;
    var sfxBus = null;
    var noiseBuf = null;
    var bgmEl = null;
    var bgmTimer = null;
    var unlocked = false;
    /* v29: 화면 꺼짐·앱 전환·백그라운드에서 BGM·효과음을 멈추고 돌아오면 이어서 재생한다.
     *  사용자의 soundMode(on/off) 설정은 건드리지 않는다. */
    var pageActive = !(typeof document !== 'undefined' && document.hidden);
    var bgmWasPlaying = false;

    function audioCtor() {
      if (typeof window === 'undefined') return null;
      return window.AudioContext || window.webkitAudioContext || null;
    }
    function supported() { return !!audioCtor(); }
    /* 소리가 켜져 있고 AudioContext가 만들어진 뒤에만 소리를 낸다. */
    function active() { return soundMode === 'on' && !!ctx && pageActive; }

    function ensureCtx() {
      if (ctx) return ctx;
      var C = audioCtor();
      if (!C) return null;
      try {
        ctx = new C();
        sfxBus = ctx.createGain();
        sfxBus.gain.value = 0.9;
        sfxBus.connect(ctx.destination);
        noiseBuf = null;
      } catch (e) { ctx = null; sfxBus = null; }
      return ctx;
    }

    function getNoise() {
      if (!ctx) return null;
      if (noiseBuf) return noiseBuf;
      try {
        var len = Math.floor(ctx.sampleRate * 1.0);
        var buf = ctx.createBuffer(1, len, ctx.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        noiseBuf = buf;
      } catch (e) { noiseBuf = null; }
      return noiseBuf;
    }

    /* 단일 톤 — 어택·유지·릴리즈 엔벨로프 + 선택적 로우패스 필터. */
    function tone(o) {
      if (!active()) return;
      try {
        var t0 = ctx.currentTime + (o.delay || 0);
        var atk = o.attack != null ? o.attack : 0.006;
        var hold = o.dur != null ? o.dur : 0.12;
        var rel = o.release != null ? o.release : 0.08;
        var peak = o.gain != null ? o.gain : 0.1;
        var end = o.freqEnd ? Math.max(1, o.freqEnd) : 0;
        var osc = ctx.createOscillator();
        osc.type = o.type || 'sine';
        osc.frequency.setValueAtTime(o.freq, t0);
        if (end) osc.frequency.exponentialRampToValueAtTime(end, t0 + atk + hold);
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + atk);
        g.gain.setValueAtTime(peak, t0 + atk + hold);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + atk + hold + rel);
        var out = g;
        if (o.filter) {
          var f = ctx.createBiquadFilter();
          f.type = o.filter.type || 'lowpass';
          f.frequency.setValueAtTime(o.filter.freq || 800, t0);
          f.Q.value = o.filter.q != null ? o.filter.q : 0.7;
          g.connect(f);
          out = f;
        }
        osc.connect(g);
        out.connect(sfxBus);
        osc.start(t0);
        osc.stop(t0 + atk + hold + rel + 0.03);
      } catch (e) {}
    }

    /* 필터를 씌운 노이즈 버스트 — 칩 딸깍, 카드가 스치는 소리 등. */
    function noiseHit(o) {
      if (!active()) return;
      try {
        var buf = getNoise();
        if (!buf) return;
        var t0 = ctx.currentTime + (o.delay || 0);
        var atk = o.attack != null ? o.attack : 0.002;
        var hold = o.dur != null ? o.dur : 0.03;
        var rel = o.release != null ? o.release : 0.02;
        var peak = o.gain != null ? o.gain : 0.08;
        var src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        var f = ctx.createBiquadFilter();
        f.type = o.type || 'bandpass';
        f.frequency.setValueAtTime(o.freq || 2400, t0);
        if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t0 + atk + hold);
        f.Q.value = o.q != null ? o.q : 1;
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + atk);
        g.gain.setValueAtTime(peak, t0 + atk + hold);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + atk + hold + rel);
        src.connect(f); f.connect(g); g.connect(sfxBus);
        src.start(t0);
        src.stop(t0 + atk + hold + rel + 0.03);
      } catch (e) {}
    }

    /* --- 효과음 레시피 --- */
    function chipClink(delay, freq, vol) {
      noiseHit({ delay: delay, dur: 0.022, gain: 0.075 * vol, type: 'bandpass', freq: freq, q: 6 });
      tone({ delay: delay, freq: freq * 0.96, type: 'triangle', dur: 0.026, gain: 0.045 * vol, attack: 0.001, release: 0.03 });
      tone({ delay: delay, freq: 640, type: 'sine', dur: 0.02, gain: 0.04 * vol, attack: 0.001, release: 0.025 });
    }

    /* 베팅: +1% 1칩, +10% 2칩, +50% 4칩 딸깍 쌓기 / 올인은 묵직한 칩 더미 + 낮은 울림. */
    function bet(pct) {
      if (!active()) return;
      var heavy = pct === 'allin';
      var n = heavy ? 5 : (pct >= 50 ? 4 : (pct >= 10 ? 2 : 1));
      var d = 0;
      if (heavy) {
        tone({ freq: 155, freqEnd: 60, type: 'sine', dur: 0.16, gain: 0.3, attack: 0.004, release: 0.12 });
        noiseHit({ dur: 0.1, gain: 0.09, type: 'lowpass', freq: 650, q: 0.8 });
        d = 0.035;
      }
      for (var i = 0; i < n; i++) {
        var f = 2050 + i * 230 + Math.floor(Math.random() * 260);
        chipClink(d, f, i === 0 ? 1 : 0.72);
        d += heavy ? 0.032 : 0.055;
      }
      if (heavy) tone({ delay: d + 0.03, freq: 90, freqEnd: 55, type: 'sine', dur: 0.2, gain: 0.18, attack: 0.01, release: 0.14 });
    }
    function allIn() { bet('allin'); }

    /* 버튼·초기화: 가벼운 UI 클릭. */
    function click() {
      if (!active()) return;
      noiseHit({ dur: 0.018, gain: 0.04, type: 'highpass', freq: 2600, q: 0.7 });
      tone({ freq: 720, freqEnd: 430, type: 'sine', dur: 0.035, gain: 0.055, attack: 0.002, release: 0.03 });
    }

    /* 카드 플립/착지 — 스치는 노이즈 + 낮은 착지음. tense=쇼다운 턴·리버의 긴장감 있는 착지. */
    function card(tense, base) {
      if (!active()) return;
      base = base || 0;
      noiseHit({ delay: base, dur: 0.075, gain: 0.07, type: 'bandpass', freq: 2400, freqEnd: 900, q: 1.4, attack: 0.02, release: 0.03 });
      tone({ delay: base + 0.062, freq: 185, freqEnd: 92, type: 'sine', dur: 0.055, gain: tense ? 0.21 : 0.13, attack: 0.004, release: 0.07 });
      if (tense) {
        tone({ delay: base + 0.065, freq: 540, freqEnd: 400, type: 'triangle', dur: 0.2, gain: 0.055, attack: 0.02, release: 0.26, filter: { type: 'lowpass', freq: 1400 } });
        noiseHit({ delay: base + 0.085, dur: 0.03, gain: 0.045, type: 'bandpass', freq: 1700, q: 2 });
      } else {
        noiseHit({ delay: base + 0.062, dur: 0.025, gain: 0.035, type: 'bandpass', freq: 1500, q: 2 });
      }
    }
    function cards(n, opts) {
      opts = opts || {};
      var count = Math.max(1, Math.min(5, Number(n) || 1));
      for (var i = 0; i < count; i++) card(!!opts.tense, i * 0.13);
    }

    /* 쇼다운 시작: 은은하게 부풀었다 잦아드는 긴장감 스웰. */
    function showdownStart() {
      if (!active()) return;
      tone({ freq: 146.83, type: 'triangle', dur: 0.42, gain: 0.1, attack: 0.32, release: 0.5, filter: { type: 'lowpass', freq: 750 } });
      tone({ freq: 220, type: 'sine', dur: 0.4, gain: 0.07, attack: 0.38, release: 0.5 });
      noiseHit({ dur: 0.42, gain: 0.05, type: 'bandpass', freq: 380, freqEnd: 1500, q: 0.8, attack: 0.36, release: 0.35 });
    }

    /* 리버 정산: 적중(회수 > 0)은 밝은 화음, 미적중/패배는 차분한 하강음. */
    function settle(hit) {
      if (!active()) return;
      var base = 0.24;
      if (hit) {
        var notes = [523.25, 659.25, 783.99, 1046.5];
        for (var i = 0; i < notes.length; i++) {
          tone({ delay: base + i * 0.075, freq: notes[i], type: 'triangle', dur: 0.16, gain: 0.1, attack: 0.012, release: 0.55 });
          tone({ delay: base + i * 0.075, freq: notes[i] * 2, type: 'sine', dur: 0.1, gain: 0.032, attack: 0.012, release: 0.45 });
        }
        tone({ delay: base, freq: 261.63, type: 'sine', dur: 0.45, gain: 0.075, attack: 0.1, release: 0.6 });
        tone({ delay: base, freq: 392.0, type: 'sine', dur: 0.45, gain: 0.05, attack: 0.12, release: 0.6 });
      } else {
        var seq = [[392.0, 0], [311.13, 0.17], [261.63, 0.36]];
        for (var k = 0; k < seq.length; k++) {
          tone({ delay: base + seq[k][1], freq: seq[k][0], type: 'triangle', dur: 0.15, gain: 0.085, attack: 0.02, release: 0.36, filter: { type: 'lowpass', freq: 1200 } });
          tone({ delay: base + seq[k][1], freq: seq[k][0] / 2, type: 'sine', dur: 0.16, gain: 0.055, attack: 0.03, release: 0.36 });
        }
      }
    }

    /* 세트 상환 성공: 밝은 상행 아르페지오(도-미-솔-도). */
    function setRepaid() {
      if (!active()) return;
      var seq = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < seq.length; i++) {
        tone({ delay: i * 0.085, freq: seq[i], type: 'triangle', dur: 0.13, gain: 0.115, attack: 0.006, release: 0.34 });
        tone({ delay: i * 0.085, freq: seq[i] * 2, type: 'sine', dur: 0.09, gain: 0.035, attack: 0.006, release: 0.3 });
      }
      tone({ freq: 130.81, type: 'sine', dur: 0.34, gain: 0.07, attack: 0.03, release: 0.3 });
    }

    /* 10세트 최종 청산: 더 길고 환한 팡파르 + 메이저 코드 잔향. */
    function cleared() {
      if (!active()) return;
      var seq = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0];
      for (var i = 0; i < seq.length; i++) {
        tone({ delay: i * 0.11, freq: seq[i], type: 'triangle', dur: 0.16, gain: 0.115, attack: 0.006, release: 0.5 });
        tone({ delay: i * 0.11, freq: seq[i] * 2, type: 'sine', dur: 0.12, gain: 0.035, attack: 0.006, release: 0.45 });
      }
      var chord = [261.63, 329.63, 392.0];
      for (var j = 0; j < chord.length; j++) {
        tone({ delay: 0.72, freq: chord[j], type: 'sine', dur: 0.7, gain: 0.06, attack: 0.08, release: 0.9 });
        tone({ delay: 0.72, freq: chord[j] * 2, type: 'triangle', dur: 0.6, gain: 0.03, attack: 0.08, release: 0.8 });
      }
    }

    /* 파산: 낮게 내려앉는 짧은 멜로디 징글. */
    function bankrupt() {
      if (!active()) return;
      var seq = [[392.0, 0], [329.63, 0.22], [261.63, 0.44], [196.0, 0.68], [130.81, 0.98]];
      for (var i = 0; i < seq.length; i++) {
        tone({ delay: seq[i][1], freq: seq[i][0], type: 'triangle', dur: 0.22, gain: 0.105, attack: 0.015, release: 0.4, filter: { type: 'lowpass', freq: 900 } });
        tone({ delay: seq[i][1], freq: seq[i][0] / 2, type: 'sine', dur: 0.24, gain: 0.07, attack: 0.02, release: 0.42 });
      }
      noiseHit({ dur: 0.5, gain: 0.03, type: 'lowpass', freq: 300, q: 0.6, attack: 0.4, release: 0.5 });
    }

    /* --- 배경음악 (HTMLAudio, loop, volume 0.22 페이드인) --- */
    function ensureBgm() {
      if (bgmEl) return bgmEl;
      if (typeof window === 'undefined' || typeof window.Audio !== 'function') return null;
      try {
        bgmEl = new window.Audio(BGM_SRC);
        bgmEl.loop = true;
        bgmEl.preload = 'auto';
        bgmEl.volume = 0;
      } catch (e) { bgmEl = null; }
      return bgmEl;
    }
    function fadeBgm(target, ms, done) {
      if (!bgmEl) { if (done) done(); return; }
      if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
      var from = Number(bgmEl.volume) || 0;
      if (!ms) {
        try { bgmEl.volume = target; } catch (e) {}
        if (done) done();
        return;
      }
      var t0 = Date.now();
      bgmTimer = setInterval(function () {
        var k = Math.min(1, (Date.now() - t0) / ms);
        var e = 1 - Math.pow(1 - k, 2);
        try { bgmEl.volume = Math.max(0, Math.min(1, from + (target - from) * e)); } catch (err) {}
        if (k >= 1) {
          clearInterval(bgmTimer);
          bgmTimer = null;
          if (done) done();
        }
      }, 40);
    }
    function startBgm() {
      if (soundMode !== 'on' || !pageActive || !ensureCtx()) return;
      var el = ensureBgm();
      if (!el) return;
      try {
        if (el.paused) {
          el.volume = 0;
          var p = el.play();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        }
        if (!bgmTimer && Math.abs((Number(el.volume) || 0) - BGM_VOLUME) > 0.005) fadeBgm(BGM_VOLUME, 1600);
      } catch (e) {}
    }
    function stopBgm(ms) {
      if (!bgmEl) return;
      fadeBgm(0, ms == null ? 180 : ms, function () {
        try { if (bgmEl && bgmEl.volume <= 0.001) bgmEl.pause(); } catch (e) {}
      });
    }

    /* 화면 꺼짐·앱 전환·백그라운드: BGM 정지·효과음 음소거·AudioContext suspend. */
    function suspendAudio() {
      if (!pageActive) return;
      pageActive = false;
      if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
      bgmWasPlaying = !!(bgmEl && !bgmEl.paused);
      if (bgmWasPlaying) { try { bgmEl.pause(); } catch (e) {} }
      if (!ctx) return;
      try {
        if (sfxBus && sfxBus.gain) {
          if (sfxBus.gain.cancelScheduledValues) sfxBus.gain.cancelScheduledValues(ctx.currentTime);
          sfxBus.gain.setValueAtTime(0, ctx.currentTime);
          sfxBus.gain.value = 0;
        }
      } catch (e) { try { sfxBus.gain.value = 0; } catch (e2) {} }
      try { if (ctx.suspend) ctx.suspend(); } catch (e) {}
    }
    /* 화면으로 돌아오면: 소리 설정이 켜져 있을 때만 AudioContext와 BGM을 이어서 재생. */
    function resumeAudio() {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (pageActive) return;
      pageActive = true;
      if (ctx) {
        try {
          if (sfxBus && sfxBus.gain) {
            if (sfxBus.gain.cancelScheduledValues) sfxBus.gain.cancelScheduledValues(ctx.currentTime);
            sfxBus.gain.setValueAtTime(0.9, ctx.currentTime);
            sfxBus.gain.value = 0.9;
          }
        } catch (e) { try { sfxBus.gain.value = 0.9; } catch (e2) {} }
        try { if (ctx.state === 'suspended' && ctx.resume) ctx.resume(); } catch (e) {}
      }
      var was = bgmWasPlaying;
      bgmWasPlaying = false;
      if (was && soundMode === 'on' && unlocked) startBgm();
    }
    function onVisibilityChange() {
      if (typeof document !== 'undefined' && document.hidden) suspendAudio(); else resumeAudio();
    }
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('pagehide', suspendAudio);
      window.addEventListener('pageshow', function () { if (!document.hidden) resumeAudio(); });
      window.addEventListener('blur', suspendAudio);
      window.addEventListener('focus', function () { if (!document.hidden) resumeAudio(); });
    }

    /* 첫 사용자 조작(테이블에 앉기 등)에서 AudioContext.resume() + BGM 페이드인. */
    function unlock() {
      if (!pageActive) return false;
      var c = ensureCtx();
      if (!c) return false;
      try { if (c.state === 'suspended' && c.resume) c.resume(); } catch (e) {}
      unlocked = true;
      if (soundMode === 'on') startBgm();
      return true;
    }
    /* 소리 토글 — 끄면 BGM을 짧게 페이드아웃하고 멈춘다. 켜면 (이미 조작한 뒤라면) 이어서 재생. */
    function setEnabled(on) {
      if (on) {
        if (!unlocked || !pageActive) return;
        var c = ensureCtx();
        if (!c) return;
        try { if (c.state === 'suspended' && c.resume) c.resume(); } catch (e) {}
        startBgm();
      } else {
        stopBgm(160);
      }
    }
    function isBgmPlaying() { return !!(bgmEl && !bgmEl.paused); }

    return {
      supported: supported,
      unlock: unlock,
      setEnabled: setEnabled,
      isBgmPlaying: isBgmPlaying,
      isPageActive: function () { return pageActive; },
      getState: function () {
        return {
          pageActive: pageActive, ctx: ctx ? ctx.state : null, unlocked: unlocked,
          bgmPlaying: isBgmPlaying(), bgmWasPlaying: bgmWasPlaying,
          sfxGain: sfxBus ? sfxBus.gain.value : null
        };
      },
      bet: bet,
      allIn: allIn,
      click: click,
      card: card,
      cards: cards,
      showdownStart: showdownStart,
      settle: settle,
      setRepaid: setRepaid,
      cleared: cleared,
      bankrupt: bankrupt
    };
  })();

  function cardRank(c) { return (c >> 2) + 2; }
  function cardSuit(c) { return c & 3; }
  function cardText(c) {
    var s = c & 3;
    return {
      rank: RANK_TEXT[c >> 2],
      suit: SUIT_TEXT[s],
      suitKey: SUIT_KEYS[s],
      suitClass: SUIT_CLASSES[s],
      red: s === 1 || s === 2
    };
  }
  function cardCode(c) { return RANK_TEXT[c >> 2] + 'shdc'.charAt(c & 3); }

  function newDeck() {
    var d = [];
    for (var c = 0; c < 52; c++) d.push(c);
    return d;
  }

  function shuffle(deck, rng) {
    var a = deck.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* -------------------------------------------------------------- 족보 판정 */
  /* 점수 = 카테고리*16^5 + 킥커… (카테고리: 0 하이카드 … 8 스트레이트 플러시) */
  var CAT_NAMES = ['하이카드', '원 페어', '투 페어', '트립스', '스트레이트',
    '플러시', '풀 하우스', '포카드', '스트레이트 플러시'];

  function score(cat, k1, k2, k3, k4, k5) {
    return cat * 1048576 +
      (k1 || 0) * 65536 + (k2 || 0) * 4096 + (k3 || 0) * 256 + (k4 || 0) * 16 + (k5 || 0);
  }

  function straightHigh(present) {
    for (var hi = 14; hi >= 5; hi--) {
      var ok = true;
      for (var k = 0; k < 5; k++) {
        var r = hi - k;
        var has = (r === 1) ? !!present[14] : !!present[r];
        if (!has) { ok = false; break; }
      }
      if (ok) return hi;
    }
    return 0;
  }

  /* 5~7장을 받아 최고 5장 조합의 점수를 돌려준다. */
  function evaluate(cards) {
    var cnt = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    var suitRanks = [[], [], [], []];
    var present = [];
    var i, r, s;

    for (i = 0; i < cards.length; i++) {
      r = (cards[i] >> 2) + 2;
      s = cards[i] & 3;
      cnt[r]++;
      suitRanks[s].push(r);
      present[r] = true;
    }

    /* 플러시 후보 */
    var flushRanks = null;
    for (s = 0; s < 4; s++) {
      if (suitRanks[s].length >= 5) {
        flushRanks = suitRanks[s].slice().sort(function (a, b) { return b - a; });
      }
    }

    /* 스트레이트 플러시 */
    if (flushRanks) {
      var fp = [];
      for (i = 0; i < flushRanks.length; i++) fp[flushRanks[i]] = true;
      var sfh = straightHigh(fp);
      if (sfh) return score(8, sfh);
    }

    /* 그룹 분류 */
    var quads = [], trips = [], pairs = [];
    for (r = 14; r >= 2; r--) {
      if (cnt[r] === 4) quads.push(r);
      else if (cnt[r] === 3) trips.push(r);
      else if (cnt[r] === 2) pairs.push(r);
    }

    /* 포카드 */
    if (quads.length) {
      var kick = 0;
      for (r = 14; r >= 2; r--) { if (r !== quads[0] && cnt[r] > 0) { kick = r; break; } }
      return score(7, quads[0], kick);
    }

    /* 풀 하우스 (트립스 2개면 높은 트립스 + 다른 트립스) */
    if (trips.length && (trips.length > 1 || pairs.length)) {
      var top = trips[0];
      var pair = trips.length > 1 ? trips[1] : pairs[0];
      return score(6, top, pair);
    }

    /* 플러시 */
    if (flushRanks) {
      return score(5, flushRanks[0], flushRanks[1], flushRanks[2], flushRanks[3], flushRanks[4]);
    }

    /* 스트레이트 */
    var sh = straightHigh(present);
    if (sh) return score(4, sh);

    /* 트립스 */
    if (trips.length) {
      var kk = [], rr;
      for (rr = 14; rr >= 2 && kk.length < 2; rr--) {
        if (rr !== trips[0] && cnt[rr] > 0) kk.push(rr);
      }
      return score(3, trips[0], kk[0], kk[1]);
    }

    /* 투 페어 */
    if (pairs.length >= 2) {
      var kx = 0;
      for (r = 14; r >= 2; r--) {
        if (r !== pairs[0] && r !== pairs[1] && cnt[r] > 0) { kx = r; break; }
      }
      return score(2, pairs[0], pairs[1], kx);
    }

    /* 원 페어 */
    if (pairs.length === 1) {
      var ky = [], r2;
      for (r2 = 14; r2 >= 2 && ky.length < 3; r2--) {
        if (r2 !== pairs[0] && cnt[r2] > 0) ky.push(r2);
      }
      return score(1, pairs[0], ky[0], ky[1], ky[2]);
    }

    /* 하이카드 */
    var high = [];
    for (r = 14; r >= 2 && high.length < 5; r--) if (cnt[r] > 0) high.push(r);
    return score(0, high[0], high[1], high[2], high[3], high[4]);
  }

  function catOf(sc) { return Math.floor(sc / 1048576); }

  function handLabel(sc) {
    var cat = catOf(sc);
    if (cat === 8) {
      var hi = Math.floor((sc % 1048576) / 65536);
      if (hi === 14) return '로열 플러시';
    }
    return CAT_NAMES[cat];
  }

  function rankText(r) { return RANK_TEXT[(r | 0) - 2] || ''; }

  /* 결과 화면용 자세한 족보 이름 — 'A 원 페어', 'Q-하이 스트레이트' 처럼
   * 어떤 조합으로 이겼는지 바로 보이게 만든다. */
  function handLabelFull(sc) {
    var cat = catOf(sc);
    var rest = sc % 1048576;
    var k1 = Math.floor(rest / 65536);
    var k2 = Math.floor((rest % 65536) / 4096);
    if (cat === 8) return k1 === 14 ? '로열 플러시' : rankText(k1) + '-하이 스트레이트 플러시';
    if (cat === 7) return rankText(k1) + ' 포카드';
    if (cat === 6) return rankText(k1) + ' 풀 하우스';
    if (cat === 5) return rankText(k1) + '-하이 플러시';
    if (cat === 4) return rankText(k1) + '-하이 스트레이트';
    if (cat === 3) return rankText(k1) + ' 트립스';
    if (cat === 2) return rankText(k1) + '·' + rankText(k2) + ' 투 페어';
    if (cat === 1) return rankText(k1) + ' 원 페어';
    return rankText(k1) + '-하이';
  }

  /* -------------------------------------------------------- 승률(전수/MC) */
  function nCk(n, k) {
    if (k < 0 || k > n) return 0;
    var v = 1;
    for (var i = 0; i < k; i++) v = v * (n - i) / (i + 1);
    return Math.round(v);
  }

  function tally(handCards, board, counts) {
    var n = handCards.length;
    var best = -1, i, sc, k = 0;
    var scores = new Array(n);
    var seven = [0, 0, 0, 0, 0, 0, 0];

    for (i = 0; i < n; i++) {
      seven[0] = handCards[i][0];
      seven[1] = handCards[i][1];
      seven[2] = board[0]; seven[3] = board[1]; seven[4] = board[2];
      seven[5] = board[3]; seven[6] = board[4];
      sc = evaluate(seven);
      scores[i] = sc;
      if (sc > best) { best = sc; k = 1; }
      else if (sc === best) k++;
    }
    var share = 1 / k;
    for (i = 0; i < n; i++) if (scores[i] === best) counts[i] += share;
  }

  /* handCards: [[c,c], …], community: 공개된 커뮤니티, pool: 아직 모르는 카드 전부 */
  function winProbs(handCards, community, pool, opts) {
    opts = opts || {};
    var n = handCards.length;
    var counts = new Array(n);
    var i;
    for (i = 0; i < n; i++) counts[i] = 0;

    var toCome = 5 - community.length;
    var board = community.slice();
    while (board.length < 5) board.push(0);

    if (toCome === 0) {
      var full = community.slice();
      tally(handCards, full, counts);
      var one = new Array(n);
      for (i = 0; i < n; i++) one[i] = counts[i];
      return one;
    }

    var combos = nCk(pool.length, toCome);
    if (combos <= (opts.maxExact || MAX_EXACT)) {
      var start = community.length;
      var end = 5;
      (function rec(pos, from) {
        if (pos === end) { tally(handCards, board, counts); return; }
        var last = pool.length - (end - pos);
        for (var k = from; k <= last; k++) {
          board[pos] = pool[k];
          rec(pos + 1, k + 1);
        }
      })(start, 0);
      var exact = new Array(n);
      for (i = 0; i < n; i++) exact[i] = counts[i] / combos;
      return exact;
    }

    /* 몬테카를로 */
    var rng = opts.rng || mulberry32(20260101);
    var samples = opts.samples || PREFLOP_SAMPLES;
    var work = pool.slice();
    for (var s = 0; s < samples; s++) {
      /* 비복원 추출: 앞쪽 toCome 장만 섞는다 */
      var m = work.length;
      for (var j = 0; j < toCome; j++) {
        var p = j + Math.floor(rng() * (m - j));
        var t = work[j]; work[j] = work[p]; work[p] = t;
      }
      for (var b = 0; b < toCome; b++) board[community.length + b] = work[b];
      tally(handCards, board, counts);
    }
    var out = new Array(n);
    for (i = 0; i < n; i++) out[i] = counts[i] / samples;
    return out;
  }

  /* ------------------------------------------------------------------ 배당 */
  /* v21: 생존 핸드 수 K 기반 유동 공통 배율.
   *   odds = Math.floor(K × 단계 계수 × 100) / 100  (정수 백분율로 계산해 부동소수 오차·반올림 없음)
   *   - stage: 1~3 / aliveCount(K): 그 단계에서 살아 있는(탈락 제외) 핸드 수.
   *   - K = 1(승리 확정)이나 범위 밖은 0을 돌려준다 — 승리 확정 핸드는 updateStage가 null로 표시.
   *   - K × 계수가 소수 둘째 자리에서 내려가므로 K × 배율 ≤ K × 계수 < K (계수 < 1) → 양방 불가능. */
  function stageOdds(stage, aliveCount) {
    stage = stage | 0;
    if (stage < 1 || stage > 3) return 0;
    var k = Math.floor(Number(aliveCount) || 0);
    if (k <= 1) return 0;
    return Math.floor(k * STAGE_FACTOR_BP[stage] / 100) / 100;
  }

  /* K별 예시 배율 (1차 / 2차 / 3차) — K = 2·3·4·6·9. */
  function oddsTableForK(k) {
    return [1, 2, 3].map(function (s) { return stageOdds(s, k); });
  }

  /* ---------------------------------------------------------------- 상환액 */
  /* v21 확정 빚 공식 — 자세한 설명은 START_CHIPS 아래 주석 참고. */
  function geomSum(sets, growth) {
    if (growth === 1) return sets;
    return (Math.pow(growth, sets) - 1) / (growth - 1);
  }

  /* 1승 최대금액(빚 기준액) = 시작 칩 × 기준 1차 배율 N — v27: ×0.95 조정 전 기준(×1.00)으로 고정.
     1,000 × N = 2,000 / 4,000 / 6,000 / 9,000칩. 이 기준으로 총 빚을 계산해 v25 확정값
     (2,400 / 9,600 / 21,600 / 48,600칩 = 600 × N²)을 그대로 유지한다. */
  function maxOneWin(difficulty) {
    var d = DIFFICULTIES[difficulty] ? difficulty : 'normal';
    return START_CHIPS * DIFFICULTIES[d].hands;
  }

  /* v25: 총 빚 = round(1승 최대금액 × max(0.60 × N, 1.2)) — 2,400 / 9,600 / 21,600 / 48,600칩 */
  function targetTotalDebt(difficulty) {
    var d = DIFFICULTIES[difficulty] ? difficulty : 'normal';
    var mult = Math.max(TOTAL_DEBT_RATIO * DIFFICULTIES[d].hands, TOTAL_DEBT_MIN_MULT);
    return Math.round(maxOneWin(d) * mult);
  }

  /* 등비 배분의 첫 세트 기준액 = 총 빚 / Σ 1.3^i */
  function repayBaseFor(difficulty) {
    return targetTotalDebt(difficulty) / geomSum(SETS, REPAY_GROWTH);
  }

  function repaymentSchedule(difficulty) {
    var d = DIFFICULTIES[difficulty] ? difficulty : 'normal';
    var base = repayBaseFor(d);
    var out = [], sum = 0;
    for (var i = 1; i <= SETS; i++) {
      var v = Math.round((base * Math.pow(REPAY_GROWTH, i - 1)) / 5) * 5;
      out.push(v);
      sum += v;
    }
    /* 마지막 세트에 잔차를 더해 5세트 합계 = targetTotalDebt (정확히 일치) */
    out[SETS - 1] += targetTotalDebt(d) - sum;
    return out;
  }

  function repaymentForSet(setIndex, difficulty) {
    var d = DIFFICULTIES[difficulty] ? difficulty : 'normal';
    if (setIndex < 1) setIndex = 1;
    if (setIndex > SETS) setIndex = SETS;
    return repaymentSchedule(d)[setIndex - 1];
  }

  function totalDebt(difficulty) {
    return targetTotalDebt(difficulty);
  }

  /* 밸런스 실험용(시뮬레이터·테스트에서만 사용) */
  function configure(o) {
    o = o || {};
    if (o.repayGrowth != null) REPAY_GROWTH = o.repayGrowth;
    if (o.stageFactor) {
      for (var s = 1; s <= 3; s++) {
        if (o.stageFactor[s] != null) {
          STAGE_FACTOR[s] = Number(o.stageFactor[s]);
          STAGE_FACTOR_BP[s] = Math.round(STAGE_FACTOR[s] * 10000);
        }
      }
    }
    return {
      growth: REPAY_GROWTH,
      stageFactor: STAGE_FACTOR.slice(),
      schedule: JSON.parse(JSON.stringify({
        easy: repaymentSchedule('easy'), normal4: repaymentSchedule('normal4'),
        normal: repaymentSchedule('normal'), hell: repaymentSchedule('hell')
      }))
    };
  }

  /* ------------------------------------------------------------------ 게임 */
  function createGame(opts) {
    opts = opts || {};
    var diffKey = DIFFICULTIES[opts.difficulty] ? opts.difficulty : 'normal';
    var seed = (opts.seed == null)
      ? ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0)
      : opts.seed;

    var g = {
      difficulty: diffKey,
      handsCount: DIFFICULTIES[diffKey].hands,
      seed: seed,
      samples: opts.samples || PREFLOP_SAMPLES,
      rng: mulberry32(hashSeed(String(seed))),
      chips: START_CHIPS,
      startChips: START_CHIPS,
      stageStartChips: START_CHIPS,   /* v15: 이번 단계 베팅 전 보유 칩(비율 기준) */
      setIndex: 1,
      gameIndex: 1,
      paidTotal: 0,
      stage: 1,
      hands: [],
      community: [],
      revealed: 0,
      remaining: [],
      payout: 0,
      winners: [],
      status: 'playing',      /* playing | setcleared | bankrupt | cleared */
      bankruptReason: null,   /* null | 'repay' (세트 상환 실패) | 'broke' (칩 0, 다음 게임 베팅 불가) */
      decidedEarly: false,    /* v17: 플랍·턴에서 살아 있는 핸드가 1개뿐인 승부 확정 상태 */
      decidedWinner: -1,      /* v17: 승부 확정 시 살아남은 핸드 인덱스 */
      selectedHandIndex: 0,   /* v17: 하단 공통 베팅 바가 베팅할 선택된 핸드 */
      stageAlive: 0,          /* v21: 현재 단계에서 살아 있는 핸드 수 K */
      stageOdds: 0,           /* v21: 현재 단계 공통 배율 (승부 확정·리버 정산은 0) */
      log: [],
      setLog: []
    };
    deal(g);
    return g;
  }

  function deal(g) {
    var deck = shuffle(newDeck(), g.rng);
    var i = 0, h;
    g.hands = [];
    for (h = 0; h < g.handsCount; h++) {
      g.hands.push({
        cards: [deck[i++], deck[i++]],
        prob: 0,
        odds: [0, 0, 0],
        bets: [0, 0, 0],
        ret: 0,
        score: 0,
        label: '',
        winner: false
      });
    }
    g.community = [deck[i++], deck[i++], deck[i++], deck[i++], deck[i++]];
    g.remaining = deck.slice(i);
    g.revealed = 0;
    g.stage = 1;
    g.stageStartChips = g.chips;   /* v15: 1차(프리플랍) 베팅 전 칩 */
    g.payout = 0;
    g.winners = [];
    g.status = 'playing';
    g.bankruptReason = null;
    g.bestStake = 0;
    g.selectedHandIndex = 0;
    g.stageAlive = 0;
    g.stageOdds = 0;
    updateStage(g);
  }

  /* 현재 공개 상태를 갱신한다.
   * v21: 배율은 생존 핸드 수 K × 단계 계수를 소수 둘째 자리까지 내림한 공통 배율.
   *   - 1차(프리플랍): 승률 계산 없이 K = N(= 전체 핸드 수) × 1.00. 전 핸드 베팅 가능.
   *   - 2차(플랍)·3차(턴): 남은 커뮤니티 카드를 전수 조사한 정확한 승률을
   *     '탈락(승률 0)'과 '승리 확정(생존 핸드 1개)' 판정에만 사용한다(배율 산출에는
   *     쓰지 않는다). 탈락 핸드는 배율 0, 생존 핸드는 모두 K × 단계 계수(내림).
   *     K = 1이면 승부 확정 — 살아남은 핸드는 null(배율 없음), 나머지는 0. */
  function updateStage(g) {
    var stage = g.stage;
    var revealed = stage === 1 ? 0 : (stage === 2 ? 3 : 4);
    g.revealed = revealed;

    if (stage === 1) {
      var k1 = g.hands.length;
      var common1 = stageOdds(1, k1);
      g.stageAlive = k1;
      g.stageOdds = common1;
      g.decidedEarly = false;
      g.decidedWinner = -1;
      for (var i1 = 0; i1 < g.hands.length; i1++) {
        g.hands[i1].prob = 0;
        g.hands[i1].odds[0] = common1;
      }
      return;
    }

    var comm = g.community.slice(0, revealed);
    var pool = g.remaining.concat(g.community.slice(revealed));
    var handCards = g.hands.map(function (h) { return h.cards; });
    var probs = winProbs(handCards, comm, pool, { maxExact: MAX_EXACT });

    /* v17: 승부 확정 판정 — 플랍(2차)·턴(3차)에서 생존(승률 > 0) 핸드가 정확히
     * 1개뿐이면 이미 승부가 끝난 상태다. 살아남은 핸드는 배율 없음(null), 추가 베팅 차단. */
    var aliveCount = 0, aliveIdx = -1;
    for (var a = 0; a < g.hands.length; a++) {
      if (probs[a] > 0) { aliveCount++; aliveIdx = a; }
    }
    var decided = (stage === 2 || stage === 3) && aliveCount === 1;
    g.decidedEarly = decided;
    g.decidedWinner = decided ? aliveIdx : -1;
    g.stageAlive = aliveCount;
    var common = decided ? 0 : stageOdds(stage, aliveCount);
    g.stageOdds = common;

    for (var i = 0; i < g.hands.length; i++) {
      var hand = g.hands[i];
      hand.prob = probs[i];
      if (decided && i === aliveIdx) {
        hand.odds[stage - 1] = null;   /* v17: 승리 확정 핸드는 배율 미표시 */
        continue;
      }
      /* v21: 탈락(승률 0)만 0, 살아 있는 핸드는 전부 K × 단계 계수 공통 배율 */
      hand.odds[stage - 1] = probs[i] > 0 ? common : 0;
    }

    /* v17: 선택한 핸드가 이번 단계에서 탈락했으면 살아 있는 핸드로 옮겼다.
     * v22: 2·3차에서는 1차에 베팅해 진입한 살아 있는 핸드를 먼저 선택하고,
     *      없으면 살아 있는 첫 번째 핸드(1차 미진입 핸드 — 탭하면 안내 표시)로 옮긴다. */
    if (stage >= 1 && stage <= 3 && !handSelectable(g, g.selectedHandIndex)) {
      var pick2 = -1;
      if (stage >= 2 && !decided) {
        for (var s1 = 0; s1 < g.hands.length; s1++) {
          if (stage1Entered(g.hands[s1]) && handSelectable(g, s1)) { pick2 = s1; break; }
        }
      }
      if (pick2 < 0) {
        for (var s2 = 0; s2 < g.hands.length; s2++) {
          if (handSelectable(g, s2)) { pick2 = s2; break; }
        }
      }
      if (pick2 >= 0) g.selectedHandIndex = pick2;
    }
  }

  /* v17: 베팅할 핸드를 고를 수 있는지 — 살아 있는(배율 > 0) 핸드만 선택 가능하다.
   * 승부 확정 상태에서는 살아남은 1개 핸드만 선택 대상이다. 리버 정산 뒤에는 선택 없음. */
  function handSelectable(g, index) {
    if (!g || g.stage < 1 || g.stage > 3) return false;
    var h = g.hands[index];
    if (!h) return false;
    if (g.decidedEarly) return index === g.decidedWinner;
    return (h.odds[g.stage - 1] || 0) > 0;
  }

  /* v17: 카드/탭 선택 — 탈락한 핸드·리버 정산·범위 밖 인덱스는 거부한다. */
  function selectHand(g, index) {
    if (!g || g.status !== 'playing' || g.stage < 1 || g.stage > 3) return false;
    index = Number(index);
    if (!(index >= 0) || index % 1 !== 0 || index >= g.hands.length) return false;
    if (!handSelectable(g, index)) return false;
    g.selectedHandIndex = index;
    return true;
  }

  /* v17: 승부가 확정된 단계에서는 추가 베팅·초기화·쇼다운 예약을 모두 막는다. */
  function stageOpen(g) { return g.status === 'playing' && g.stage >= 1 && g.stage <= 3 && !g.decidedEarly; }

  /* v19: 한 판(1·2·3차 전체)에 베팅할 수 있는 핸드 수 상한 = 전체 핸드 수의 50% 이하.
   *   2쌍→1 · 4쌍→2 · 6쌍→3 · 9쌍→4 (4/9 = 44.4%). 전 핸드 더치(분산) 베팅을 막는다. */
  function maxBetHands(n) {
    n = Number(n) || 0;
    return Math.floor(n / 2);
  }

  /* 이번 판(모든 단계 합산)에 베팅이 1칩 이상 들어간 서로 다른 핸드 수. */
  function betHandCount(g) {
    var c = 0;
    if (!g || !g.hands) return 0;
    for (var i = 0; i < g.hands.length; i++) {
      var b = g.hands[i].bets;
      if ((b[0] + b[1] + b[2]) > 0) c++;
    }
    return c;
  }

  function handHasBet(h) {
    return !!h && (h.bets[0] + h.bets[1] + h.bets[2]) > 0;
  }

  /* v22 옵션 A: 1차(프리플랍)에 베팅해 진입한 핸드인지 — bets[0] > 0.
   * 2·3차(플랍·턴) 추가 베팅은 1차 진입 핸드에만 허용한다. */
  function stage1Entered(h) {
    return !!h && h.bets[0] > 0;
  }

  /* 이번 판에 1차 베팅으로 진입한 서로 다른 핸드 수. */
  function stage1HandCount(g) {
    var c = 0;
    if (!g || !g.hands) return c;
    for (var i = 0; i < g.hands.length; i++) {
      if (g.hands[i].bets[0] > 0) c++;
    }
    return c;
  }

  /* v22 옵션 A: 2·3차에서 지금 추가 베팅이 가능한(1차 진입 + 생존) 핸드 수. */
  function bettableHandCount(g) {
    if (!g || !g.hands || g.stage < 1 || g.stage > 3 || g.decidedEarly) return 0;
    var c = 0;
    for (var i = 0; i < g.hands.length; i++) {
      if (canBetHand(g, i)) c++;
    }
    return c;
  }

  /* v19/v22: 이 핸드에 지금 베팅할 수 있는지.
   *  - 승부 확정·탈락(승률 0)·배율 1 이하 핸드는 불가.
   *  - v22 옵션 A: 2·3차(플랍·턴)에는 1차(프리플랍)에 베팅해 진입한 핸드(bets[0] > 0)만 추가 베팅 가능.
   *    1차 미진입 핸드는 살아 있어도 불가(버튼 비활성 + '1차 미진입' 뱃지).
   *  - 이미 이번 판에 베팅이 있는 핸드는 상한과 무관하게 추가 베팅 허용.
   *  - 베팅이 0인 새 핸드는 베팅 중인 핸드 수가 maxBetHands 미만일 때만 허용.
   *    (초기화로 판 베팅 합계가 0이 된 핸드는 슬롯이 비워져 다시 선택 가능) */
  function canBetHand(g, index) {
    if (!stageOpen(g) || g.decidedEarly) return false;
    var h = g.hands[index];
    if (!h) return false;
    if (!(h.odds[g.stage - 1] > 1)) return false;
    if (g.stage >= 2 && !stage1Entered(h)) return false;   /* v22 옵션 A */
    if (handHasBet(h)) return true;
    return betHandCount(g) < maxBetHands(g.hands.length);
  }

  function totalStake(g) {
    var s = 0;
    for (var i = 0; i < g.hands.length; i++) {
      s += g.hands[i].bets[0] + g.hands[i].bets[1] + g.hands[i].bets[2];
    }
    return s;
  }

  function stageStake(g, stage) {
    var s = 0;
    for (var i = 0; i < g.hands.length; i++) s += g.hands[i].bets[stage - 1];
    return s;
  }

  function placeBet(g, index, amount) {
    if (!stageOpen(g) || g.decidedEarly) return 0;
    var hand = g.hands[index];
    if (!hand) return 0;
    if (!(hand.odds[g.stage - 1] > 1)) return 0;   /* 승률 0%·확정(1.00배·null) 핸드는 베팅 불가 */
    /* v19: 이번 판 베팅 핸드 상한(maxBetHands) — 새 핸드 차단, 기존 핸드 추가 베팅 허용
     * v22 옵션 A: 2·3차는 1차 진입 핸드만 (canBetHand 안에서 함께 검사) */
    if (!canBetHand(g, index)) return 0;
    amount = Math.floor(Number(amount) || 0);
    if (amount <= 0) return 0;
    if (amount > g.chips) amount = g.chips;
    if (amount <= 0) return 0;
    g.chips -= amount;
    hand.bets[g.stage - 1] += amount;
    return amount;
  }

  /* 이번 단계에 건 베팅만 되돌린다. */
  function clearStageBets(g) {
    if (!stageOpen(g)) return 0;
    var refund = 0;
    for (var i = 0; i < g.hands.length; i++) {
      refund += g.hands[i].bets[g.stage - 1];
      g.hands[i].bets[g.stage - 1] = 0;
    }
    g.chips += refund;
    return refund;
  }

  function allIn(g, index) {
    if (!stageOpen(g)) return 0;
    return placeBet(g, index, g.chips);
  }

  /* v15: 단계 베팅 전 칩(baseChips) 기준 비율 베팅 금액.
   *  - 단위 금액 = Math.ceil(baseChips × pct / 100) (최소 1칩)
   *  - 실제 베팅액 = Math.min(남은 칩(remainingChips), 단위 금액)
   *  예) base 1000 +10% → 100칩씩 10번이면 전액(0칩), +50% → 2번이면 전액,
   *      base 104 +10% → ceil(10.4)=11칩씩 9번 + 마지막 5칩 = 10번이면 전액.
   * 남은 칩이 0 이하면 0(버튼 비활성). */
  function ratioBetAmount(baseChips, remainingChips, pct) {
    baseChips = Math.floor(Number(baseChips) || 0);
    remainingChips = Math.floor(Number(remainingChips) || 0);
    pct = Number(pct) || 0;
    if (remainingChips <= 0) return 0;
    if (baseChips <= 0 || pct <= 0) return 0;
    if (pct >= 100) return remainingChips;
    var unit = Math.ceil(baseChips * pct / 100);
    if (unit < 1) unit = 1;
    if (unit > remainingChips) unit = remainingChips;
    return unit;
  }

  /* v15: 이번 단계 베팅 전 칩(stageStartChips) 기준으로 비율 베팅을 건다. */
  function placeRatioBet(g, index, pct) {
    if (!stageOpen(g) || g.decidedEarly) return 0;
    return placeBet(g, index, ratioBetAmount(g.stageStartChips, g.chips, pct));
  }

  /* 단계 진행: 1차 → 플랍 → 2차 → 턴 → 3차 → 리버 정산 */
  function advance(g) {
    if (g.status !== 'playing') return null;
    if (g.stage === 1) {
      g.stageStartChips = g.chips;   /* v15: 2차(플랍) 베팅 전 칩 */
      g.stage = 2;
      updateStage(g);
      return 'flop';
    }
    if (g.stage === 2) {
      g.stageStartChips = g.chips;   /* v15: 3차(턴) 베팅 전 칩 */
      g.stage = 3;
      updateStage(g);
      return 'turn';
    }
    if (g.stage === 3) {
      g.revealed = 5;
      showdown(g);
      return 'river';
    }
    return null;
  }

  /* v11: 올인(베팅 후 보유 칩 0) 상태에서 진행 버튼 하나로 자동 공개할
   * 남은 단계 목록. 베팅 여력이 있거나 이미 리버면 null.
   *   1차 올인 → ['flop', 'turn', 'river']
   *   2차 올인 → ['turn', 'river']
   *   3차 올인 → ['river'] (다음이 바로 리버라 기존 흐름과 같다) */
  function showdownSteps(g) {
    if (g.status !== 'playing' || g.stage < 1 || g.stage > 3) return null;
    if (!(g.chips <= 0 || g.decidedEarly)) return null;
    if (g.stage === 1) return ['flop', 'turn', 'river'];
    if (g.stage === 2) return ['turn', 'river'];
    if (g.stage === 3) return ['river'];
    return null;
  }

  /* v17: 승부 확정(살아 있는 핸드 1개) 상태에서 자동으로 공개할 남은 단계.
   *   플랍에서 확정 → ['turn', 'river'] / 턴에서 확정 → ['river'] */
  function decidedSteps(g) {
    if (!g || g.status !== 'playing' || !g.decidedEarly) return null;
    if (g.stage === 2) return ['turn', 'river'];
    if (g.stage === 3) return ['river'];
    return null;
  }

  function isDecided(g) { return !!(g && g.decidedEarly); }

  function showdown(g) {
    var i, h, best = -1;
    var seven = [];

    for (i = 0; i < g.hands.length; i++) {
      h = g.hands[i];
      seven = [h.cards[0], h.cards[1], g.community[0], g.community[1], g.community[2],
        g.community[3], g.community[4]];
      h.score = evaluate(seven);
      h.label = handLabel(h.score);
      if (h.score > best) best = h.score;
    }
    g.winners = [];
    for (i = 0; i < g.hands.length; i++) {
      if (g.hands[i].score === best) g.winners.push(i);
    }
    var share = 1 / g.winners.length;
    var payout = 0;
    for (i = 0; i < g.hands.length; i++) {
      h = g.hands[i];
      var ret = h.bets[0] * h.odds[0] + h.bets[1] * h.odds[1] + h.bets[2] * h.odds[2];
      var isWin = g.winners.indexOf(i) >= 0;
      h.winner = isWin;
      h.ret = isWin ? ret * share : 0;
      payout += h.ret;
    }
    g.payout = Math.round(payout);
    g.chips += g.payout;
    g.stage = 4;
    g.revealed = 5;
    /* v17: 리버 정산에 이르렀으면 승부 확정 대기 상태는 끝난다. */
    g.decidedEarly = false;
    g.decidedWinner = -1;

    g.log.push({
      set: g.setIndex, game: g.gameIndex,
      stake: totalStake(g), payout: g.payout,
      winnerLabel: g.hands[g.winners[0]] ? g.hands[g.winners[0]].label : '',
      winnerFull: g.hands[g.winners[0]] ? handLabelFull(g.hands[g.winners[0]].score) : '',
      winners: g.winners.length
    });
  }

  /* 베팅 없이도 게임을 이어 갈 수 있는가. placeBet은 가진 칩만큼(amount > chips)으로
   * 깎아 베팅하므로 칩이 1 이상이면 어떤 핸드에든 베팅할 수 있고, 칩이 0이면
   * 어떤 핸드에도 한 칩도 걸 수 없어 다음 게임을 진행할 수 없다. */
  function isBroke(g) { return g.chips <= 0; }

  /* 정산 뒤 다음 게임으로. 5게임을 마쳤으면 세트 정산 상태로.
   * v10: 리버 결과 확인 버튼(이 함수 호출) 시점에 파산을 확정한다.
   *  - 세트 마지막 게임: 상환액보다 적으면 파산('repay'), 충분하면 setcleared.
   *  - 세트 중간 게임: 칩이 0이라 다음 게임에 베팅할 수 없으면 파산('broke').
   * 파산·청산이 확정된 뒤에는 status가 playing이 아니므로 새 게임을 딜하지 않는다. */
  function nextGame(g) {
    if (g.status !== 'playing' || g.stage !== 4) return null;
    if (g.gameIndex >= GAMES_PER_SET) {
      if (g.chips < setNeed(g)) {
        g.status = 'bankrupt';
        g.bankruptReason = 'repay';
        return 'bankrupt';
      }
      g.status = 'setcleared';
      return 'setcleared';
    }
    if (isBroke(g)) {
      g.status = 'bankrupt';
      g.bankruptReason = 'broke';
      return 'bankrupt';
    }
    g.gameIndex += 1;
    deal(g);
    return 'next';
  }

  function setNeed(g) { return repaymentForSet(g.setIndex, g.difficulty); }

  /* 세트 상환. 칩이 모자라면 파산. */
  function repaySet(g) {
    if (g.status !== 'setcleared') return null;
    var need = setNeed(g);
    if (g.chips < need) {
      g.status = 'bankrupt';
      g.bankruptReason = 'repay';
      return { status: 'bankrupt', need: need, chips: g.chips };
    }
    g.chips -= need;
    g.paidTotal += need;
    g.setLog.push({ set: g.setIndex, paid: need, chips: g.chips });
    if (g.setIndex >= SETS) {
      g.status = 'cleared';
      g.finalChips = g.chips;
      return { status: 'cleared', need: need, chips: g.chips, final: g.chips };
    }
    g.setIndex += 1;
    g.gameIndex = 1;
    deal(g);
    return { status: 'paid', need: need, chips: g.chips, set: g.setIndex };
  }

  /* ------------------------------------------------------------------ 상태 */
  function snapshot(g) {
    var hands = g.hands.map(function (h) {
      return {
        cards: h.cards.slice(),
        /* 승률(prob)은 스냅샷에도 담지 않는다 — 화면 어디에도 새지 않게. */
        odds: h.odds.slice(),
        bets: h.bets.slice(),
        /* v22: 1차에 베팅해 진입한 핸드인지 */
        entered: h.bets[0] > 0,
        ret: h.ret,
        score: h.score,
        label: h.label,
        winner: h.winner
      };
    });
    var last = g.log.length ? g.log[g.log.length - 1] : null;
    return {
      difficulty: g.difficulty,
      handsCount: g.handsCount,
      chips: g.chips,
      stageStartChips: g.stageStartChips,
      setIndex: g.setIndex,
      gameIndex: g.gameIndex,
      gamesPerSet: GAMES_PER_SET,
      sets: SETS,
      need: setNeed(g),
      stage: g.stage,
      revealed: g.revealed,
      community: g.community.slice(),
      hands: hands,
      stake: totalStake(g),
      payout: g.payout,
      winners: g.winners.slice(),
      status: g.status,
      bankruptReason: g.bankruptReason || null,
      decidedEarly: !!g.decidedEarly,
      decidedWinner: g.decidedEarly ? g.decidedWinner : null,
      selectedHandIndex: g.selectedHandIndex | 0,
      /* v19: 이번 판 베팅 핸드 수와 상한(전체 핸드의 50%) */
      betHands: betHandCount(g),
      maxBetHands: maxBetHands(g.hands.length),
      /* v22 옵션 A: 1차 진입 핸드 수 / 지금 추가 베팅 가능한 핸드 수 */
      stage1Hands: stage1HandCount(g),
      bettableHands: bettableHandCount(g),
      paidTotal: g.paidTotal,
      totalDebt: totalDebt(g.difficulty),
      /* v21: 현재 단계의 생존 핸드 수 K와 공통 배율 = 내림(K × 단계 계수)
       * (승부 확정·리버 정산은 0) */
      stageAlive: (g.stage >= 1 && g.stage <= 3) ? (g.stageAlive || 0) : 0,
      stageOdds: (g.stage >= 1 && g.stage <= 3) ? (g.stageOdds || 0) : 0,
      stageFactor: STAGE_FACTOR.slice(),
      /* 방금 끝난 마지막 판 요약 — 파산 모달의 맥락 표시용. */
      lastGame: last ? {
        set: last.set, game: last.game,
        stake: last.stake, payout: last.payout,
        winnerLabel: last.winnerLabel, winnerFull: last.winnerFull,
        winners: last.winners
      } : null
    };
  }

  /* ======================================================================
   * 화면 조각 — 순수 함수(스냅샷만 받는다). 테스트에서 그대로 호출해
   * "확률(%)이 새지 않는지"를 검증한다.
   * ==================================================================== */
  function cardHtml(c, cls) {
    var t = cardText(c);
    return '<span class="pcard ' + t.suitClass + (cls ? ' ' + cls : '') + '">' +
      '<b>' + t.rank + '</b><i>' + t.suit + '</i></span>';
  }

  function backHtml(cls) {
    return '<span class="pcard back' + (cls ? ' ' + cls : '') + '"></span>';
  }

  function oddsText(o) {
    o = Math.round((Number(o) || 0) * 100) / 100;
    return '×' + o.toFixed(2);
  }

  /* 한 핸드의 단계별 베팅·배당·회수. 동률 나눔(share)과 반올림까지 반영해
   * 세 단계 회수의 합이 핸드 회수(h.ret)와 정확히 맞도록 마지막 단계에서 보정. */
  function stageReturns(h) {
    var raw = 0, i, out = [], rounded = [0, 0, 0], sum = 0, last = -1;
    /* v17: 승부 확정 단계의 배율은 null — 베팅이 0이라 계산에는 0으로 반영한다. */
    var o = [h.odds[0] || 0, h.odds[1] || 0, h.odds[2] || 0];
    for (i = 0; i < 3; i++) raw += h.bets[i] * o[i];
    var share = (h.winner && raw > 0) ? h.ret / raw : 0;
    for (i = 0; i < 3; i++) {
      out.push({ bet: h.bets[i], odds: o[i], ret: h.bets[i] * o[i] * share });
      if (h.bets[i] > 0) last = i;
    }
    for (i = 0; i < 3; i++) { rounded[i] = Math.round(out[i].ret); sum += rounded[i]; }
    if (h.ret > 0 && last >= 0 && sum !== Math.round(h.ret)) {
      rounded[last] += Math.round(h.ret) - sum;
    }
    for (i = 0; i < 3; i++) out[i].ret = rounded[i];
    return out;
  }

  function signed(n) {
    n = Math.round(Number(n) || 0);
    return (n > 0 ? '+' : (n < 0 ? '-' : '')) + fmt(Math.abs(n));
  }

  /* --------------------------------------------------------------- HUD */
  function hudHtml(s, diff, colors, sound) {
    var st = s.stage <= 3 ? STAGES[s.stage] : { name: '리버 · 정산', hint: '커뮤니티 5장 공개' };
    var chipFlash = diff && diff.chips ? ' class="flash"' : '';
    var stageCls = diff && diff.stage ? ' stage-change' : '';
    /* v19: 이번 판 베팅 핸드 수 현황 — 베팅 단계(1·2·3차)에만 표시 */
    var capHands = s.maxBetHands != null ? s.maxBetHands : maxBetHands(s.hands.length);
    var count = 0;
    for (var bi = 0; bi < s.hands.length; bi++) {
      var bb = s.hands[bi].bets;
      if ((bb[0] + bb[1] + bb[2]) > 0) count++;
    }
    var countHtml = '';
    if (s.stage >= 1 && s.stage <= 3) {
      countHtml = '<span class="bet-count' + (count >= capHands ? ' full' : '') + '" data-bet-count="' +
        count + '/' + capHands + '"><i>베팅 핸드</i> <b>' + count + '</b>/' + capHands + '</span>';
    }
    /* v21/v22: 생존 핸드 수 K에 따라 유동적으로 바뀌는 공통 배율 배지 — '공통 배율 ×1.93 (3핸드)' */
    var oddsBadge = '';
    if (s.stage >= 1 && s.stage <= 3) {
      var so = s.stageOdds != null ? s.stageOdds : 0;
      var sa = s.stageAlive != null ? s.stageAlive : 0;
      if (so > 0 && sa >= 2) {
        oddsBadge = '<span class="stage-odds" data-stage-odds="' + so + '" data-stage-alive="' + sa +
          '"><i>공통 배율</i> <b>' + oddsText(so) + '</b> <em>(' + sa + '핸드)</em></span>';
      }
    }
    return [
      '<div class="hud-top">',
      '<span class="brand">1인용 홀덤</span>',
      '<div class="hud-tools">',
      colorToggleHtml(colors || colorMode, { hud: true }),
      soundToggleHtml(sound === undefined ? soundMode : sound, { hud: true }),
      '<button type="button" class="tool" data-act="help">규칙</button>',
      '<button type="button" class="tool" data-act="quit">나가기</button>',
      '</div>',
      '</div>',
      '<div class="hud-grid">',
      '<div class="stat"><span>세트</span><b>' + s.setIndex + '<i>/' + s.sets + '</i></b></div>',
      '<div class="stat"><span>게임</span><b>' + s.gameIndex + '<i>/' + s.gamesPerSet + '</i></b></div>',
      '<div class="stat"><span>상환 목표</span><b>' + fmt(s.need) + '</b></div>',
      '<div class="stat gold"><span>보유 칩</span><b' + chipFlash + '>' + fmt(s.chips) + '</b></div>',
      '</div>',
      '<div class="hud-stage' + stageCls + '"><span class="stage-badge">' + st.name + '</span>' +
      oddsBadge + '<span class="stage-hint">' + st.hint + '</span>' + countHtml + '</div>'
    ].join('');
  }

  /* --------------------------------------------------------- 보드/핸드 */
  /* v13: 쇼다운 플립 카드 — 앞면/뒷면을 3D로 뒤집는다(뒤는 CSS가 rotateY(180deg)).
   * 턴·리버에는 골드 스파크(.spark)가 함께 터진다. */
  function flipCardHtml(c) {
    var t = cardText(c);
    return '<span class="flip3d">' +
      '<span class="pcard back flip-back"></span>' +
      '<span class="pcard flip-front ' + t.suitClass + '"><b>' + t.rank + '</b><i>' + t.suit + '</i></span>' +
      '</span><span class="spark"></span>';
  }

  /* fx = { showdown: 쇼다운 진행 중(스포트라이트), river: 리버 공개 프레임 }.
   * showdown/river 프레임에서 새로 열린 카드는 3D 플립으로 등장한다. */
  function boardHtml(s, revealFrom, fx) {
    fx = fx || {};
    var sdActive = !!fx.showdown || !!fx.river;
    var flip = sdActive;
    var slots = '';
    for (var i = 0; i < 5; i++) {
      if (i < s.revealed) {
        var isNew = revealFrom != null && i >= revealFrom;
        if (isNew && flip) {
          var kind = i <= 2 ? 'sd-flop' : (i === 3 ? 'sd-turn' : 'sd-river');
          var fd = (i <= 2 && i > revealFrom) ? ((i - revealFrom) * 120) : 0;
          slots += '<span class="slot on reveal sd ' + kind + '" style="--d:' + fd + 'ms">' +
            flipCardHtml(s.community[i]) + '</span>';
        } else {
          var d = isNew ? ((i - revealFrom) * 75) : 0;
          slots += '<span class="slot on' + (isNew ? ' reveal' : '') + '"' +
            (isNew ? ' style="--d:' + d + 'ms"' : '') + '>' + cardHtml(s.community[i]) + '</span>';
        }
      } else {
        slots += '<span class="slot">' + backHtml() + '</span>';
      }
    }
    var best = 0;
    for (var h = 0; h < s.hands.length; h++) {
      var hh = s.hands[h];
      var v = hh.bets[0] * hh.odds[0] + hh.bets[1] * hh.odds[1] + hh.bets[2] * hh.odds[2];
      if (v > best) best = v;
    }
    var foot;
    if (s.stage === 4) {
      var profit = s.payout - s.stake;
      foot = '<span>베팅 <b>' + fmt(s.stake) + '</b></span>' +
        '<span>회수 <b class="gold-t">' + fmt(s.payout) + '</b> · 손익 <b class="' +
        (profit >= 0 ? 'ok' : 'bad') + '">' + signed(profit) + '</b></span>';
    } else {
      foot = '<span>이번 판 베팅 <b>' + fmt(s.stake) + '</b></span>' +
        '<span>최대 회수 <b class="gold-t">' + fmt(best) + '</b></span>';
    }
    return '<section class="board' + (sdActive ? ' showdown-active' : '') +
      (fx.river ? ' river-reveal' : '') + '">' +
      '<div class="slots">' + slots + '</div>' +
      '<div class="board-foot">' + foot + '</div>' +
      '</section>';
  }

  function handHtml(s, h, i, diff, lock, fx) {
    fx = fx || {};
    var open = s.stage <= 3;
    var cur = Math.min(s.stage, 3);
    var rawOdds = h.odds[cur - 1];
    var odds = rawOdds || 0;
    /* v17: 승부 확정 상태 — 살아남은 1개 핸드는 '승리 확정' 뱃지(배율 없음),
     * 나머지는 탈락. 카드 안에는 베팅 버튼을 두지 않고(하단 공통 바에서 베팅),
     * 살아 있는 핸드는 탭해서 선택한다(금빛 테두리·선택 표시). */
    var decidedGame = open && !!s.decidedEarly;
    var decidedWinner = decidedGame && s.decidedWinner === i;
    var dead = open && !decidedWinner && odds <= 0;
    var sealed = open && !decidedWinner && odds > 0 && odds <= 1;
    /* v22 옵션 A: 2·3차에서 살아 있지만 1차에 베팅하지 않은 핸드 — '1차 미진입' 뱃지,
     * 탭해서 선택하면 하단 바 버튼이 비활성화되고 안내가 뜬다(선택은 가능). */
    var notEntered = open && !decidedGame && !decidedWinner && !dead && !sealed &&
      s.stage >= 2 && !(h.bets[0] > 0);
    var selectable = open && !decidedGame && !dead && !sealed;
    var selected = selectable && s.selectedHandIndex === i;
    var locked = h.bets[0] * (h.odds[0] || 0) + h.bets[1] * (h.odds[1] || 0) + h.bets[2] * (h.odds[2] || 0);
    var staked = h.bets[0] + h.bets[1] + h.bets[2] > 0;
    var d = diff && diff.hands ? diff.hands[i] : null;
    var betChanged = !!(d && d.bet);
    var oddsChanged = !!(d && d.odds);

    var cls = 'hand';
    if (dead || sealed) cls += ' dead';
    if (notEntered) cls += ' notentered';
    if (decidedWinner) cls += ' decided-win';
    if (selectable) cls += ' selectable';
    if (selected) cls += ' selected';
    if (s.stage === 4) cls += h.winner ? ' won' : (staked ? ' lost' : '');
    if (staked) cls += ' staked';
    if (betChanged) cls += ' did-bet';
    /* v13: 쇼다운 중 베팅한 핸드에 은은한 글로우 테두리, 리버에서 승자 확정 플래시. */
    if (staked && fx.tension) cls += ' tension';
    if (fx.river && s.stage === 4) {
      if (h.winner) cls += ' win-flash';
      else if (staked) cls += ' lose-flash';
    }

    var top;
    var body;

    if (s.stage === 4) {
      /* v13.2: 리버 정산을 핸드 카드 안에 통합 — 최종 족보 배지(위) + 적중 뱃지·회수 + 단계별 정산.
       * 예: [적중 · ÷2 나눔] 회수 106 / 1차 50 ×2.12 (÷2) → 106 */
      top = '<span class="hodds final' + (h.winner ? ' win' : '') + '">' + handLabelFull(h.score) + '</span>';
      var rs = stageReturns(h), used = 0;
      for (var k = 0; k < 3; k++) if (rs[k].bet > 0) used += rs[k].bet;
      var splitN = s.winners.length;
      var split = splitN > 1;
      var tag = h.winner
        ? '<span class="tag">' + (split ? '적중 · ÷' + splitN + ' 나눔' : '적중') + '</span>'
        : '';
      var retTxt = h.ret > 0 ? '회수 ' + fmt(h.ret) : (used > 0 ? '회수 0' : '—');
      body = '<div class="hres' + (h.winner ? ' win' : '') + '">' + (tag ? tag + ' ' : '') +
        '<span class="rret">' + retTxt + '</span></div>';
      if (used > 0) {
        var stageLines = '';
        for (var s4 = 0; s4 < 3; s4++) {
          var r4 = rs[s4];
          if (r4.bet <= 0) continue;
          stageLines += '<div class="hs ' + (h.winner ? 'hit' : 'miss') + '"><i>' + STAGES[s4 + 1].short + '</i> ' +
            '<span class="hbet">' + fmt(r4.bet) + ' ' + oddsText(r4.odds) +
            (split && h.winner ? ' (÷' + splitN + ')' : '') + '</span> ' +
            '<b>→ ' + (h.winner ? fmt(r4.ret) : '0') + '</b></div>';
        }
        body += '<div class="hstages">' + stageLines + '</div>';
      } else {
        body += '<div class="hstages"><span class="hbet none">베팅 없음</span></div>';
      }
    } else {
      var topLabel = decidedWinner ? '승리 확정' : (dead ? '탈락' : (notEntered ? '1차 미진입' : oddsText(odds)));
      top = '<span class="hodds' + (open ? '' : ' dim') + (decidedWinner ? ' decided' : '') +
        (notEntered ? ' notentered' : '') + (oddsChanged ? ' flash' : '') + '">' + topLabel + '</span>';
      var betParts = [];
      for (var st = 0; st < 3; st++) {
        if (h.bets[st] > 0) {
          betParts.push('<span class="bp' + (betChanged ? ' flash' : '') + '"><i>' + STAGES[st + 1].short + '</i>' + fmt(h.bets[st]) + '</span>');
        }
      }
      var betLine = betParts.length ? betParts.join('') : '<span class="bp none">베팅 없음</span>';
      var retPrefix = decidedWinner ? '확정 회수' : '적중 시';
      var sub;
      if (notEntered) {
        /* v22: 1차 미진입 생존 핸드 — 추가 베팅 불가 안내(차분한 회색) */
        sub = '<div class="hret hnoentry">추가 베팅 불가</div>';
      } else {
        sub = '<div class="hret' + (betChanged ? ' flash' : '') + '">' + (locked > 0 ? retPrefix + ' <b>' + fmt(locked) + '</b>' : retPrefix + ' <b>—</b>') + '</div>';
      }
      /* v17: 카드별 베팅 버튼 제거 — 카드는 선택·표시만 하고 베팅은 하단 공통 바에서 한다. */
      body = sub + '<div class="hbets">' + betLine + '</div>';
    }

    return '<div class="' + cls + '" data-i="' + i + '" data-tap="' + i + '"' +
      (selected ? ' data-selected="1"' : '') + ' style="--i:' + i + '">' +
      '<div class="hand-top"><span class="hid">H' + (i + 1) + '</span>' + top + '</div>' +
      '<div class="pcards">' + cardHtml(h.cards[0]) + cardHtml(h.cards[1]) + '</div>' +
      body +
      '</div>';
  }

  function handsHtml(s, opts) {
    opts = opts || {};
    var n = s.hands.length;
    /* v13.1: 6쌍(어려움)도 3열×2줄(n-6) — 9쌍(n-9)과 같은 3열 컴팩트 그리드
     * v17: 4쌍(보통)은 데스크톱·모바일 모두 2열×2줄(n-4) */
    var cls = 'hands' + (n >= 9 ? ' n-9' : (n === 6 ? ' n-6' : (n === 4 ? ' n-4' : (n <= 2 ? ' n-2' : '')))) +
      (opts.showdown ? ' locked' : '') + (opts.enterHands ? ' enter' : '');
    var fx = {
      tension: !!(opts.showdown || opts.riverFx) && s.stage <= 3,
      river: !!opts.riverFx && s.stage === 4
    };
    var out = '';
    for (var i = 0; i < n; i++) out += handHtml(s, s.hands[i], i, opts.diff, !!opts.showdown, fx);
    return '<section class="' + cls + '">' + out + '</section>';
  }

  /* ------------------------------------------------------ 리버 정산 요약 */
  /* v13.2: 정산 화면 통합. 보드 커뮤니티 5장 바로 아래에는 '리버 정산 + 승자 족보'
   * 제목과 3칸 요약(베팅/회수/손익)만 컴팩트하게 둔다. 핸드별 최종 족보·적중·회수·
   * 단계별 정산은 아래 핸드 그리드 카드 안에 통합되어 중복이 없다. */
  function resultHtml(s) {
    var winLabel = s.winners.length ? handLabelFull(s.hands[s.winners[0]].score) : '—';
    var profit = s.payout - s.stake;
    return '<section class="result">' +
      '<div class="result-head">' +
      '<p class="m-kicker">리버 정산</p>' +
      '<h2 class="result-title">' + (s.winners.length > 1 ? '스플릿 · ' : '') + winLabel + '</h2>' +
      '<div class="result-money">' +
      '<div><span>베팅</span><b>' + fmt(s.stake) + '</b></div>' +
      '<div><span>회수</span><b class="gold-t">' + fmt(s.payout) + '</b></div>' +
      '<div><span>손익</span><b class="' + (profit >= 0 ? 'ok' : 'bad') + '">' + signed(profit) + '</b></div>' +
      '</div>' +
      '</div>' +
      '</section>';
  }

  /* -------------------------------------------- 세트 정산 · 파산 모달 내용 */
  /* 마지막 판 요약 한 줄 — 승자 족보 · 총 배팅 · 회수 · (파산 시) 부족 금액. */
  function lastGameLineHtml(s, withShort) {
    var last = s.lastGame;
    if (!last) return '';
    var win = esc(last.winnerFull || last.winnerLabel || '—');
    if (last.winners > 1) win = '스플릿 · ' + win;
    return '<p class="m-last"><span class="m-last-tag">마지막 ' + last.game + '게임</span> ' +
      '<b>' + win + '</b> 승리 · 총 배팅 <b>' + fmt(last.stake) + '</b> · 회수 <b>' + fmt(last.payout) + '</b>' +
      (withShort ? ' · <b class="bad">' + fmt(Math.max(0, s.need - s.chips)) + '칩 부족</b>' : '') +
      '</p>';
  }

  function settleHtml(s) {
    if (s.chips < s.need) return bankruptHtml(s);
    return '<p class="m-kicker">' + s.setIndex + '세트 종료</p>' +
      '<h2 class="m-title">빚 상환</h2>' +
      '<div class="m-money">' +
      '<div><span>상환액</span><b>' + fmt(s.need) + '</b></div>' +
      '<div><span>보유</span><b class="gold-t">' + fmt(s.chips) + '</b></div>' +
      '<div><span>남는 칩</span><b>' + fmt(s.chips - s.need) + '</b></div>' +
      '</div>' +
      lastGameLineHtml(s, false) +
      '<p class="m-note">상환하면 초과분은 다음 세트로 넘어갑니다. ' +
      (s.setIndex < s.sets ? '다음은 ' + fmt(repaymentForSet(s.setIndex + 1, s.difficulty)) + '칩.' : '마지막 세트입니다.') + '</p>' +
      '<button type="button" class="btn primary big" data-act="repay">' + fmt(s.need) + ' 상환하고 ' +
      (s.setIndex < s.sets ? (s.setIndex + 1) + '세트 시작' : '청산') + '</button>';
  }

  /* 파산 모달. reason 'broke'는 세트 중간에 칩이 0이 되어 다음 게임에 베팅할 수 없는
   * 경우, 'repay'는 세트 정산에서 상환액을 못 채운 경우다. 둘 다 마지막 판 결과
   * 확인 뒤에만 뜨고, 버튼은 '다시 시작'(새 게임) 하나뿐이다. */
  function bankruptHtml(s) {
    var short = Math.max(0, s.need - s.chips);
    var broke = s.bankruptReason === 'broke';
    var lastLine = lastGameLineHtml(s, true);
    if (!lastLine) lastLine = '<p class="m-last"><b class="bad">' + fmt(short) + '칩 부족</b></p>';
    var kicker = broke ? (s.setIndex + '세트 · ' + s.gameIndex + '게임') : (s.setIndex + '세트');
    var note = broke
      ? '남은 칩이 없어 다음 게임에 베팅할 수 없습니다. 마지막 판까지의 결과를 확인했습니다. 갚은 빚 ' + fmt(s.paidTotal) +
        ' · 여기서 빚이 끝납니다. 다시 앉을 수는 있습니다.'
      : '마지막 판까지의 결과를 확인했습니다. 갚은 빚 ' + fmt(s.paidTotal) +
        ' · 여기서 빚이 끝납니다. 다시 앉을 수는 있습니다.';
    return '<p class="m-kicker">' + kicker + '</p>' +
      '<h2 class="m-title bad">파산</h2>' +
      '<div class="m-money">' +
      '<div><span>보유</span><b class="bad">' + fmt(s.chips) + '</b></div>' +
      '<div><span>상환액</span><b>' + fmt(s.need) + '</b></div>' +
      '<div><span>부족</span><b class="bad">' + fmt(short) + '</b></div>' +
      '</div>' +
      lastLine +
      '<p class="m-note">' + note + '</p>' +
      '<button type="button" class="btn primary big" data-act="restart">다시 시작</button>';
  }

  /* ----------------------------------------------------------- v11 쇼다운 */
  /* 올인 쇼다운 진행 중 테이블 위에 뜨는 상태 배너. show = { phase: 'flop' | 'turn', kind }.
   * v17: kind === 'decided' — 승부 확정(1핸드 생존) 자동 종료 배너. */
  function showdownBannerHtml(show) {
    if (!show) return '';
    if (show.kind === 'decided') {
      return '<div class="showdown-banner decided-banner" role="status" aria-live="polite">' +
        '<b>승부 확정</b>' +
        '<span>승부 확정 · 리버 정산으로 이동</span>' +
        '</div>';
    }
    var turn = show.phase === 'turn';
    return '<div class="showdown-banner" role="status" aria-live="polite">' +
      '<b>쇼다운 진행 중</b>' +
      '<span>' + (turn ? '턴 공개 · 리버 자동 공개' : '플랍 공개 · 턴 · 리버 자동 공개') + '</span>' +
      '</div>';
  }

  /* --------------------------------------------------------------- 바 */
  function barHtml(s, opts) {
    opts = opts || {};
    var show = opts.showdown || null;
    if (s.status === 'bankrupt' || s.status === 'cleared') {
      return '<div class="bar-info"><span>' + (s.status === 'cleared' ? '청산 완료' : '파산') + '</span>' +
        '<span>보유 <b>' + fmt(s.chips) + '</b></span></div>' +
        '<div class="bar-btns"><button type="button" class="btn primary" data-act="restart">다시 시작</button></div>';
    }
    var stageLabel = s.stage === 1 ? '플랍 3장 공개' : (s.stage === 2 ? '턴 공개' : '리버 · 정산');
    if (s.stage === 4) {
      var winTxt = s.winners.length > 1 ? '스플릿 · ' : '';
      winTxt += s.winners.length ? handLabelFull(s.hands[s.winners[0]].score) : '정산';
      /* 리버 결과는 플레이어가 직접 버튼을 눌러야 다음 게임·세트 정산으로 넘어간다. */
      var nextLabel = s.gameIndex >= s.gamesPerSet ? '세트 정산 확인' : '결과 확인';
      return '<div class="bar-info"><span>결과 <b>' + winTxt + '</b></span>' +
        '<span>회수 <b class="gold-t">' + fmt(s.payout) + '</b> · 보유 <b>' + fmt(s.chips) + '</b></span></div>' +
        '<div class="bar-btns"><button type="button" class="btn primary" data-act="next">' +
        nextLabel + ' →</button></div>';
    }
    var stageStakeVal = 0;
    for (var i = 0; i < s.hands.length; i++) {
      if (s.stage >= 1 && s.stage <= 3) stageStakeVal += s.hands[i].bets[s.stage - 1];
    }
    var noChips = s.chips <= 0;
    var info, label = stageLabel;
    if (show) {
      /* v11: 올인 쇼다운 자동 공개 중 — 버튼을 비활성화하고 진행 상태를 보여 준다.
       * v17: 승부 확정 자동 종료도 같은 잠금 흐름을 쓴다. */
      if (show.kind === 'decided') {
        info = '<div class="bar-info"><span class="warn">승부 확정</span>' +
          '<span>남은 커뮤니티 공개 후 리버 정산으로 이동</span></div>';
        label = '리버 정산으로 이동 중…';
      } else {
        var turn = show.phase === 'turn';
        info = '<div class="bar-info"><span class="warn">쇼다운 진행 중</span>' +
          '<span>' + (turn ? '턴 공개 · 리버 자동 공개' : '플랍 공개 · 턴 · 리버 자동 공개') + '</span></div>';
        label = '쇼다운 공개 중…';
      }
    } else if (s.decidedEarly) {
      /* v17: 승부 확정 배너가 따로 없을 때도 진행 버튼을 잠근다. */
      info = '<div class="bar-info"><span class="warn">승부 확정</span>' +
        '<span>남은 커뮤니티 공개 후 리버 정산으로 이동</span></div>';
      label = '리버 정산으로 이동 중…';
    } else if (noChips) {
      /* 칩이 0이면 진행 버튼 한 번으로 리버까지 자동 쇼다운한다.
       * 리버 정산 결과를 확인한 뒤 nextGame에서 회복 또는 파산으로 확정된다. */
      info = '<div class="bar-info"><span class="warn">보유 칩 없음</span>' +
        '<span>추가 베팅 불가 · ' + (s.stage === 3 ? '리버 정산 확인으로 진행' : '쇼다운으로 리버까지 자동 공개') + '</span></div>';
      label = s.stage === 3 ? '쇼다운 · 리버 정산' : '쇼다운 · 리버까지 공개';
    } else {
      info = '<div class="bar-info"><span>이번 단계 베팅 <b>' + fmt(stageStakeVal) + '</b> · 판 베팅 <b>' + fmt(s.stake) + '</b></span>' +
        '<span>보유 <b class="gold-t">' + fmt(s.chips) + '</b></span></div>';
    }
    var locked = !!(show || s.decidedEarly);
    var dis = locked ? ' disabled' : '';
    /* v17: 하단 공통 베팅 바 — 카드를 눌러 고른 핸드(selectedHandIndex)에
     * +1% · +10% · +50% · 올인으로 베팅하고 초기화로 이번 단계 베팅을 되돌린다.
     * 승부 확정·쇼다운 자동 공개 중에는 숨기고, 보유 칩이 0이면 비율·올인 버튼을
     * 비활성화한다(이번 단계에 건 베팅이 있으면 초기화로 되돌릴 수 있게 남긴다). */
    var betRow = '';
    if (!locked && (!noChips || stageStakeVal > 0)) {
      var sel = s.selectedHandIndex == null ? 0 : s.selectedHandIndex;
      var capHands = s.maxBetHands != null ? s.maxBetHands : maxBetHands(s.hands.length);
      var usedHands = 0, enteredHands = 0, aliveEntered = 0;
      for (var uh = 0; uh < s.hands.length; uh++) {
        var ub = s.hands[uh].bets;
        if ((ub[0] + ub[1] + ub[2]) > 0) usedHands++;
        if (ub[0] > 0) {
          enteredHands++;
          if (!s.decidedEarly && ((s.hands[uh].odds[s.stage - 1] || 0) > 1)) aliveEntered++;
        }
      }
      var selHand = s.hands[sel] || null;
      var selBets = selHand ? (selHand.bets[0] + selHand.bets[1] + selHand.bets[2]) : 0;
      var selOdds = selHand ? (selHand.odds[s.stage - 1] || 0) : 0;
      /* v22 옵션 A: 2·3차에서 1차에 베팅하지 않은 살아 있는 핸드를 고른 상태 — 버튼 비활성 + 안내 */
      var selNotEntered = s.stage >= 2 && !s.decidedEarly && !!selHand && selOdds > 1 && !(selHand.bets[0] > 0);
      /* v19: 상한 도달 상태에서 아직 이번 판에 베팅하지 않은 핸드를 고르면
       * 비율·올인 버튼을 비활성화하고 한도 안내를 띄운다.
       * 이미 베팅한 핸드를 고르면 상한과 무관하게 추가 베팅할 수 있다. */
      var capBlocked = usedHands >= capHands && selBets <= 0;
      var boardBlocked = capBlocked || selNotEntered;
      var betDis = (noChips || boardBlocked) ? ' disabled' : '';
      var clearDis = stageStakeVal > 0 ? '' : ' disabled';
      var rowCls = 'bet-row' + (selNotEntered ? ' noentry' : '') + (capBlocked && !selNotEntered ? ' capped' : '');
      betRow = '<div class="' + rowCls + '">' +
        '<span class="bet-target" aria-live="polite"><i>H' + (sel + 1) + '</i> 선택됨</span>' +
        '<button type="button" class="btn bet-btn" data-pct="1"' + betDis + '>+1%</button>' +
        '<button type="button" class="btn bet-btn" data-pct="10"' + betDis + '>+10%</button>' +
        '<button type="button" class="btn bet-btn" data-pct="50"' + betDis + '>+50%</button>' +
        '<button type="button" class="btn bet-btn all" data-bet="-1"' + betDis + '>올인</button>' +
        '<button type="button" class="btn ghost bet-clear" data-act="clear"' + clearDis + '>초기화</button>' +
        '</div>';
      if (selNotEntered) {
        var noEntryNote = '1차에 베팅한 핸드만 2·3차 추가 베팅 가능';
        if (enteredHands === 0) noEntryNote += ' · 1차 베팅 없음 — 진행 버튼으로 넘어가세요';
        else if (aliveEntered === 0) noEntryNote += ' · 진입 핸드 모두 탈락 — 진행 버튼으로 넘어가세요';
        betRow += '<div class="bet-cap-note noentry-note" role="status">' + noEntryNote + '</div>';
      } else if (capBlocked) {
        betRow += '<div class="bet-cap-note" role="status">이번 판 최대 ' + capHands + '핸드까지 베팅 가능</div>';
      }
    }
    return betRow + info +
      '<div class="bar-btns">' +
      '<button type="button" class="btn primary" data-act="advance"' + dis + '>' + label + ' →</button>' +
      '</div>';
  }

  function playHtml(s, opts) {
    opts = opts || {};
    var show = opts.showdown || null;
    return showdownBannerHtml(show) +
      boardHtml(s, opts.revealFrom, { showdown: !!show, river: !!opts.riverFx }) +
      (s.stage === 4 ? resultHtml(s) : '') + handsHtml(s, opts);
  }

  /* ======================================================================
   * v23 스토리 컷신 — 오프닝 4컷 + 엔딩 3종(완주 / 일반 파산 / 막판 파산)
   *   한 컷 = 미니멀 SVG 일러스트 + 짧은 제목 + 1~2줄 대사(또는 내레이션).
   *   여기 있는 함수는 모두 순수 렌더 함수라 테스트에서 그대로 호출한다.
   *   오버레이(#story) 제어는 boot() 안에서 한다.
   * ==================================================================== */
  var TITLE = '1인용 홀덤';
  var TAGLINE = '사기라며? 그럼 혼자 해 봐';
  var STORY_SEEN_KEY = 'holdemBettor.storySeen.v1';
  var STORY_MIT_URL = '../mit-blackjack/?v=12';

  function loadStorySeen() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return false;
      return window.localStorage.getItem(STORY_SEEN_KEY) === '1';
    } catch (e) { return false; }
  }
  function saveStorySeen() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(STORY_SEEN_KEY, '1');
    } catch (e) {}
    return true;
  }

  /* v24: 파산 엔딩 분기 — 1~3세트는 일반 파산, 4~5세트는 막판 파산(마지막 고비) */
  function endingChapterForBankrupt(setIndex) {
    return (Number(setIndex) || 1) >= 4 ? 'late' : 'bankrupt';
  }

  /* ---------------------------------------------------------- v23 컷 데이터 */
  var STORY = {
    opening: {
      id: 'opening', kicker: '1인용 홀덤 · 프롤로그',
      cuts: [
        {
          art: 'broke', title: '빈털터리', speaker: '내레이션',
          line: '“돈 벌 수 있다”며 큰소리치고 빌린 돈으로 올인했다.',
          sub: '손에 남은 건 빈 지갑과 밀린 빚뿐이다.'
        },
        {
          art: 'slam', title: '적반하장', speaker: '주인공',
          line: '“이건 사기야! 확률상 이건 말도 안 돼!”',
          sub: '테이블을 내리치며 잃은 돈을 남 탓하기 시작했다.'
        },
        {
          art: 'deal', title: '채권자의 제안', speaker: '채권자',
          line: '“그럼 네가 직접 패를 돌리며 증명해 봐.”',
          sub: '직접 카드를 나누고 이길 패를 골라 거는 1인용 홀덤.'
        },
        {
          art: 'debt', title: '마감 조건', speaker: '채권자',
          line: '“5세트. 세트마다 30%씩 붙는다. 이 정도도 못 넘기면 다 변명인 줄 알아.”',
          sub: '사기라며 우긴 대가. 이제 실력으로 보여 줄 차례다.',
          debt: true, cta: '시작하기 →'
        }
      ]
    },
    cleared: {
      id: 'cleared', kicker: '5세트 완주 · 엔딩',
      cuts: [
        {
          art: 'casino-question', title: '소문', speaker: '채권자',
          line: '“MIT 출신이라는 소문이 있던데, 진짜였나.”'
        },
        {
          art: 'mit', title: '백오프', speaker: '채권자',
          line: '“카지노에서 쫓겨나서 못 들어간다더니.”'
        },
        {
          art: 'idea', title: '거래', speaker: '채권자',
          line: '“그럼 사람을 붙여 주지. 네가 신입들을 직접 가르쳐 봐. 그걸로 빚을 갚아. 마지막 기회야.”'
        },
        {
          art: 'walk-away', title: '퇴장', speaker: '내레이션',
          line: '채권자가 어둠 속으로 물러난다. 이 판은 증명일 뿐, 진짜 거래는 이제부터다.'
        },
        {
          art: 'dawn', title: '새벽', speaker: '내레이션',
          line: '새벽. 주인공이 낡은 카드 덱을 쥔 채 신입 앞에 선다.',
          sub: '이제는 가르치는 쪽이다. 다음 무대는 정식 카지노.',
          summary: true, mit: true, final: true
        }
      ]
    },
    bankrupt: {
      id: 'bankrupt', kicker: '파산 · 엔딩',
      cuts: [
        {
          art: 'lights-out', title: '소등', speaker: '내레이션',
          line: '테이블 조명이 하나씩 꺼진다.',
          sub: '변명할 틈도 없이 판이 끝났다.'
        },
        {
          art: 'creditor-cold', title: '한마디', speaker: '채권자',
          line: '“소문만 거창했네. 결국 이 정도 실력이었어.”'
        },
        {
          art: 'steel-door', title: '후일담', speaker: '내레이션',
          line: '주인공은 채권자 일행에게 끌려가고, 지하 철문이 쿵— 닫힌다.',
          final: true
        }
      ]
    },
    late: {
      id: 'late', kicker: '막판 파산 · 엔딩',
      cuts: [
        {
          art: 'lights-out', title: '소등', speaker: '내레이션',
          line: '테이블 조명이 하나씩 꺼진다.',
          sub: '4~5세트 — 손끝까지 왔던 마지막 고비.'
        },
        {
          art: 'creditor-cold', title: '한마디', speaker: '채권자',
          line: '“거기까지 가고도 못 넘었네. 결국 안 되는 건 안 되는 거야.”'
        },
        {
          art: 'dragged', title: '끌려가며', speaker: '주인공',
          line: '“한 판만… 거의 다 왔었는데…”'
        },
        {
          art: 'empty-table', title: '후일담', speaker: '내레이션',
          line: '빈 테이블 위 마지막 패와 빚 장부만 남긴 채, 불이 꺼지고 철문이 닫힌다.',
          final: true
        }
      ]
    }
  };

  function storyChapter(id) { return STORY[id] || null; }

  /* ======================================================================
   * v24 엔딩 도감 — 해금한 엔딩을 localStorage 에 저장하고 다시 본다.
   *   저장 값: JSON 배열. ID는 'cleared' · 'bankrupt_normal' · 'bankrupt_late'.
   *   프롤로그('opening')는 저장 대상이 아니고 항상 열려 있다.
   * ==================================================================== */
  var ENDINGS_KEY = 'holdemBettor.endingsUnlocked.v1';
  var ENDING_IDS = ['cleared', 'bankrupt_normal', 'bankrupt_late'];
  var ENDING_DEFS = [
    {
      id: 'cleared', chapter: 'cleared', label: '완주 엔딩', tag: '5세트 완주',
      sub: '“그럼 사람을 붙여 주지. 네가 신입들을 직접 가르쳐 봐.”', hint: '5세트 완주 시 해금'
    },
    {
      id: 'bankrupt_normal', chapter: 'bankrupt', label: '일반 파산 엔딩', tag: '파산 · 1~3세트',
      sub: '“소문만 거창했네. 결국 이 정도 실력이었어.”', hint: '1~3세트 파산 시 해금'
    },
    {
      id: 'bankrupt_late', chapter: 'late', label: '막판 파산 엔딩', tag: '막판 파산 · 4~5세트',
      sub: '“한 판만… 거의 다 왔었는데…”', hint: '4~5세트 파산 시 해금'
    }
  ];
  var PROLOGUE_DEF = {
    id: 'opening', chapter: 'opening', label: '프롤로그', tag: '항상 열림',
    sub: '“그럼 네가 직접 패를 돌리며 증명해 봐.”'
  };

  /* 챕터 → 저장 ID */
  function endingIdForChapter(chapter) {
    if (chapter === 'cleared') return 'cleared';
    if (chapter === 'bankrupt') return 'bankrupt_normal';
    if (chapter === 'late') return 'bankrupt_late';
    return null;
  }
  function endingDef(id) {
    for (var i = 0; i < ENDING_DEFS.length; i++) if (ENDING_DEFS[i].id === id) return ENDING_DEFS[i];
    return null;
  }
  /* 저장소에서 해금 목록을 읽는다 — 알려진 ID만, 정의된 순서대로, 중복 없이. */
  function normalizeUnlocked(list) {
    if (!Array.isArray(list)) return [];
    return ENDING_IDS.filter(function (id) { return list.indexOf(id) >= 0; });
  }
  function loadUnlockedEndings() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return [];
      var raw = window.localStorage.getItem(ENDINGS_KEY);
      return raw ? normalizeUnlocked(JSON.parse(raw)) : [];
    } catch (e) { return []; }
  }
  function saveUnlockedEndings(list) {
    var clean = normalizeUnlocked(list);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(ENDINGS_KEY, JSON.stringify(clean));
      }
    } catch (e) {}
    return clean;
  }
  /* 엔딩이 실제로 화면에 뜰 때 호출한다. 이미 해금된 엔딩이면 저장을 되풀지 않는다. */
  function unlockEnding(id) {
    var list = loadUnlockedEndings();
    if (ENDING_IDS.indexOf(id) < 0) return list;
    if (list.indexOf(id) >= 0) return list;
    list.push(id);
    return saveUnlockedEndings(list);
  }
  function endingCountText(unlocked) {
    var list = normalizeUnlocked(unlocked);
    return list.length + '/' + ENDING_IDS.length;
  }

  /* 엔딩 도감 모달 내용(순수 HTML). unlocked = 해금된 ID 배열. */
  function endingsModalHtml(unlocked) {
    var list = normalizeUnlocked(unlocked);
    function row(def, open) {
      if (open) {
        return '<button type="button" class="ending-card on" data-ending="' + def.id + '">' +
          '<span class="ending-info">' +
            '<span class="ending-head"><b>' + esc(def.label) + '</b><i>' + esc(def.tag) + '</i></span>' +
            '<small>' + esc(def.sub) + '</small>' +
          '</span>' +
          '<span class="ending-go">다시 보기</span>' +
        '</button>';
      }
      return '<div class="ending-card locked" aria-disabled="true" data-locked="' + def.id + '">' +
        '<span class="ending-info">' +
          '<span class="ending-head"><b>???</b><i>잠김</i></span>' +
          '<small>' + esc(def.hint) + '</small>' +
        '</span>' +
        '<span class="ending-lock">미해금</span>' +
      '</div>';
    }
    var rows = row(PROLOGUE_DEF, true);
    for (var i = 0; i < ENDING_DEFS.length; i++) {
      rows += row(ENDING_DEFS[i], list.indexOf(ENDING_DEFS[i].id) >= 0);
    }
    return '<p class="m-kicker">ENDING COLLECTION</p>' +
      '<h2 class="m-title">엔딩 도감 <span class="ending-count" data-ending-count>' + endingCountText(list) + '</span></h2>' +
      '<p class="m-note">한 번 본 엔딩은 여기에서 다시 볼 수 있습니다. 잠긴 엔딩은 조건을 채우면 열립니다.</p>' +
      '<div class="ending-list">' + rows + '</div>' +
      '<button type="button" class="btn ghost big" data-act="close">닫기</button>';
  }

  /* ------------------------------------------------- v23 컷 일러스트 (SVG) */
  var STORY_ART_DEFS = '<defs>' +
    '<radialGradient id="sa-glow" cx="50%" cy="50%" r="50%">' +
      '<stop offset="0%" stop-color="#f0d79f" stop-opacity=".5"/>' +
      '<stop offset="50%" stop-color="#d9b46b" stop-opacity=".14"/>' +
      '<stop offset="100%" stop-color="#d9b46b" stop-opacity="0"/>' +
    '</radialGradient>' +
    '<linearGradient id="sa-sil" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#132a23"/><stop offset="100%" stop-color="#040b09"/>' +
    '</linearGradient>' +
    '<linearGradient id="sa-dawn" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#0c1c33"/><stop offset="70%" stop-color="#1a2b44"/><stop offset="100%" stop-color="#3a2f3a"/>' +
    '</linearGradient>' +
  '</defs>';

  var STORY_ART = {
    /* 1. 빈털터리 — 빈 지갑과 굴러간 칩 */
    'broke':
      '<ellipse cx="180" cy="120" rx="150" ry="82" fill="url(#sa-glow)" opacity=".45"/>' +
      '<path d="M18 180 Q180 206 342 180" fill="none" stroke="#d9b46b" stroke-opacity=".22" stroke-width="1.5"/>' +
      '<ellipse cx="180" cy="186" rx="128" ry="16" fill="#020705" opacity=".65"/>' +
      '<g transform="rotate(-6 180 140)">' +
        '<rect x="112" y="116" width="136" height="70" rx="9" fill="#0d251d" stroke="#d9b46b" stroke-opacity=".55" stroke-width="1.6"/>' +
        '<path d="M112 124 L180 158 L248 124" fill="none" stroke="#d9b46b" stroke-opacity=".5" stroke-width="1.6"/>' +
        '<path d="M120 120 L180 88 L240 120" fill="#081a14" stroke="#d9b46b" stroke-opacity=".33" stroke-width="1.6"/>' +
        '<rect x="156" y="140" width="48" height="26" rx="5" fill="#020705" stroke="#d9b46b" stroke-opacity=".3"/>' +
        '<path d="M164 153 H196" stroke="#d9b46b" stroke-opacity=".35" stroke-width="1.4" stroke-dasharray="3 4"/>' +
      '</g>' +
      '<g transform="rotate(16 84 188)">' +
        '<rect x="66" y="174" width="40" height="26" rx="4" fill="#0b241c" stroke="#d9b46b" stroke-opacity=".45"/>' +
      '</g>' +
      '<g fill="#d9b46b" fill-opacity=".16" stroke="#d9b46b" stroke-opacity=".55">' +
        '<ellipse cx="270" cy="198" rx="17" ry="6"/>' +
        '<ellipse cx="272" cy="188" rx="17" ry="6"/>' +
        '<ellipse cx="298" cy="204" rx="14" ry="5"/>' +
      '</g>' +
      '<g transform="rotate(24 300 170)">' +
        '<rect x="286" y="152" width="26" height="38" rx="4" fill="#0b241c" stroke="#d9b46b" stroke-opacity=".5"/>' +
      '</g>',
    /* 2. 적반하장 — 테이블을 내리치는 주먹 */
    'slam':
      '<ellipse cx="180" cy="110" rx="150" ry="82" fill="url(#sa-glow)" opacity=".4"/>' +
      '<path d="M0 172 H360" stroke="#d9b46b" stroke-opacity=".32" stroke-width="1.5"/>' +
      '<ellipse cx="186" cy="176" rx="130" ry="10" fill="#020705" opacity=".6"/>' +
      '<g stroke="#f0d79f" stroke-linecap="round" fill="none" opacity=".85">' +
        '<path d="M186 162 L128 120" stroke-width="2.4"/>' +
        '<path d="M186 162 L244 120" stroke-width="2.4"/>' +
        '<path d="M186 162 L92 150" stroke-width="1.8"/>' +
        '<path d="M186 162 L280 150" stroke-width="1.8"/>' +
        '<path d="M186 162 L120 178" stroke-width="1.6" opacity=".7"/>' +
        '<path d="M186 162 L252 178" stroke-width="1.6" opacity=".7"/>' +
        '<path d="M186 162 L186 108" stroke-width="2"/>' +
      '</g>' +
      '<circle cx="186" cy="162" r="34" fill="url(#sa-glow)"/>' +
      '<path d="M360 44 L232 138 L212 112 L360 6 Z" fill="#0c1f1a" stroke="#d9b46b" stroke-opacity=".32" stroke-width="1.4"/>' +
      '<rect x="168" y="140" width="70" height="36" rx="15" fill="#0a1713" stroke="#d9b46b" stroke-opacity=".55" stroke-width="1.6"/>' +
      '<path d="M186 146 V166 M203 144 V168 M220 146 V166" stroke="#d9b46b" stroke-opacity=".4" stroke-width="1.4"/>' +
      '<g fill="#d9b46b" fill-opacity=".18" stroke="#d9b46b" stroke-opacity=".55">' +
        '<ellipse cx="112" cy="118" rx="14" ry="5" transform="rotate(-24 112 118)"/>' +
        '<ellipse cx="258" cy="104" rx="14" ry="5" transform="rotate(22 258 104)"/>' +
        '<ellipse cx="148" cy="76" rx="12" ry="4" transform="rotate(-38 148 76)"/>' +
      '</g>' +
      '<g transform="rotate(-28 300 86)">' +
        '<rect x="286" y="64" width="26" height="38" rx="4" fill="#0b241c" stroke="#d9b46b" stroke-opacity=".55"/>' +
      '</g>' +
      '<g transform="rotate(34 68 90)">' +
        '<rect x="54" y="68" width="26" height="38" rx="4" fill="#0b241c" stroke="#d9b46b" stroke-opacity=".55"/>' +
      '</g>',
    /* 3. 채권자의 제안 — 채권자 실루엣과 덱, 나눠지는 카드 */
    'deal':
      '<ellipse cx="180" cy="120" rx="150" ry="82" fill="url(#sa-glow)" opacity=".36"/>' +
      '<g fill="url(#sa-sil)" stroke="#d9b46b" stroke-opacity=".28" stroke-width="1.2">' +
        '<ellipse cx="86" cy="76" rx="25" ry="29"/>' +
        '<path d="M40 62 H132 L114 48 H58 Z"/>' +
        '<path d="M58 44 H114 L104 20 H68 Z"/>' +
        '<path d="M24 220 Q26 118 86 106 Q146 118 148 220 Z"/>' +
      '</g>' +
      '<path d="M40 62 H132" stroke="#d9b46b" stroke-opacity=".5" stroke-width="1.6"/>' +
      '<path d="M140 180 H346" stroke="#d9b46b" stroke-opacity=".3" stroke-width="1.5"/>' +
      '<ellipse cx="250" cy="184" rx="108" ry="10" fill="#020705" opacity=".55"/>' +
      '<g transform="translate(196 128)">' +
        '<rect x="8" y="8" width="38" height="54" rx="5" fill="#0a1f18" stroke="#d9b46b" stroke-opacity=".35"/>' +
        '<rect x="4" y="4" width="38" height="54" rx="5" fill="#0d251d" stroke="#d9b46b" stroke-opacity=".45"/>' +
        '<rect x="0" y="0" width="38" height="54" rx="5" fill="#123026" stroke="#d9b46b" stroke-opacity=".65" stroke-width="1.5"/>' +
        '<path d="M8 12 H30 M8 22 H30 M8 32 H30 M8 42 H22" stroke="#d9b46b" stroke-opacity=".3" stroke-width="1.4"/>' +
      '</g>' +
      '<g transform="translate(256 150) rotate(-12)">' +
        '<rect width="30" height="42" rx="4" fill="#e9e4d6"/>' +
        '<text x="6" y="15" font-size="11" font-family="monospace" font-weight="700" fill="#16201c">A</text>' +
      '</g>' +
      '<g transform="translate(284 154) rotate(8)">' +
        '<rect width="30" height="42" rx="4" fill="#e9e4d6"/>' +
        '<text x="6" y="15" font-size="11" font-family="monospace" font-weight="700" fill="#c0392b">K</text>' +
      '</g>' +
      '<g transform="translate(312 152) rotate(22)">' +
        '<rect width="30" height="42" rx="4" fill="#e9e4d6"/>' +
        '<text x="6" y="15" font-size="11" font-family="monospace" font-weight="700" fill="#16201c">Q</text>' +
      '</g>',
    /* 4. 마감 조건 — 빚 장부와 +30% 도장 */
    'debt':
      '<ellipse cx="180" cy="100" rx="145" ry="78" fill="url(#sa-glow)" opacity=".4"/>' +
      '<path d="M180 0 V26" stroke="#d9b46b" stroke-opacity=".45" stroke-width="1.6"/>' +
      '<path d="M158 46 L180 24 L202 46 Z" fill="#0d251d" stroke="#d9b46b" stroke-opacity=".6" stroke-width="1.5"/>' +
      '<ellipse cx="180" cy="50" rx="9" ry="5" fill="#f0d79f" opacity=".85"/>' +
      '<g transform="rotate(-4 180 136)">' +
        '<rect x="92" y="70" width="176" height="118" rx="8" fill="#0d221b" stroke="#d9b46b" stroke-opacity=".55" stroke-width="1.6"/>' +
        '<path d="M108 92 H252 M108 110 H252 M108 128 H252 M108 146 H220 M108 164 H236" stroke="#d9b46b" stroke-opacity=".28" stroke-width="1.5"/>' +
        '<path d="M92 70 V188" stroke="#d9b46b" stroke-opacity=".45" stroke-width="2"/>' +
        '<g transform="rotate(-14 232 156)">' +
          '<rect x="196" y="140" width="72" height="30" rx="4" fill="none" stroke="#d94f45" stroke-opacity=".9" stroke-width="2"/>' +
          '<text x="232" y="161" text-anchor="middle" font-size="14" font-weight="800" font-family="monospace" fill="#d94f45">+30%</text>' +
        '</g>' +
      '</g>',
    /* 완주 1. 인정 — 채권자와 확인 도장 찍힌 장부 */
    'creditor-ack':
      '<ellipse cx="180" cy="116" rx="150" ry="82" fill="url(#sa-glow)" opacity=".38"/>' +
      '<g fill="url(#sa-sil)" stroke="#d9b46b" stroke-opacity=".3" stroke-width="1.2">' +
        '<ellipse cx="236" cy="76" rx="24" ry="28"/>' +
        '<path d="M192 64 H280 L262 50 H210 Z"/>' +
        '<path d="M210 46 H262 L252 22 H220 Z"/>' +
        '<path d="M176 220 Q178 120 236 108 Q294 120 296 220 Z"/>' +
      '</g>' +
      '<path d="M192 64 H280" stroke="#d9b46b" stroke-opacity=".5" stroke-width="1.6"/>' +
      '<g transform="rotate(5 110 150)">' +
        '<rect x="42" y="106" width="136" height="92" rx="8" fill="#0d221b" stroke="#d9b46b" stroke-opacity=".55" stroke-width="1.6"/>' +
        '<path d="M58 130 H162 M58 150 H162 M58 170 H128" stroke="#d9b46b" stroke-opacity=".3" stroke-width="1.5"/>' +
        '<path d="M118 176 L134 190 L168 150" fill="none" stroke="#54d08a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</g>',
    /* 완주 2. 의문 — 멀리 보이는 정식 카지노를 바라보는 뒷모습 */
    'casino-question':
      '<ellipse cx="180" cy="120" rx="150" ry="82" fill="url(#sa-glow)" opacity=".28"/>' +
      '<rect x="104" y="86" width="196" height="70" rx="6" fill="#0b1d18" stroke="#d9b46b" stroke-opacity=".5" stroke-width="1.5"/>' +
      '<rect x="98" y="74" width="208" height="18" rx="4" fill="#123026" stroke="#d9b46b" stroke-opacity=".65" stroke-width="1.5"/>' +
      '<g fill="#f0d79f">' +
        '<circle cx="114" cy="83" r="2.6"/><circle cx="134" cy="83" r="2.6"/><circle cx="154" cy="83" r="2.6"/>' +
        '<circle cx="174" cy="83" r="2.6"/><circle cx="194" cy="83" r="2.6"/><circle cx="214" cy="83" r="2.6"/>' +
        '<circle cx="234" cy="83" r="2.6"/><circle cx="254" cy="83" r="2.6"/><circle cx="274" cy="83" r="2.6"/>' +
        '<circle cx="294" cy="83" r="2.6"/>' +
      '</g>' +
      '<rect x="124" y="112" width="26" height="44" fill="#f0d79f" fill-opacity=".18" stroke="#d9b46b" stroke-opacity=".45"/>' +
      '<rect x="166" y="112" width="26" height="44" fill="#f0d79f" fill-opacity=".12" stroke="#d9b46b" stroke-opacity=".35"/>' +
      '<rect x="208" y="112" width="26" height="44" fill="#f0d79f" fill-opacity=".16" stroke="#d9b46b" stroke-opacity=".4"/>' +
      '<rect x="250" y="112" width="26" height="44" fill="#f0d79f" fill-opacity=".1" stroke="#d9b46b" stroke-opacity=".32"/>' +
      '<path d="M0 176 H360" stroke="#d9b46b" stroke-opacity=".25"/>' +
      '<g fill="#040b09">' +
        '<circle cx="68" cy="130" r="17"/>' +
        '<path d="M32 220 Q34 160 68 152 Q102 160 104 220 Z"/>' +
      '</g>' +
      '<text x="300" y="56" font-size="40" font-weight="900" font-family="monospace" fill="#d9b46b" fill-opacity=".55">?</text>',
    /* 완주 3. 반전 — MIT 돔, 21 카드, BACKOFF 도장 */
    'mit':
      '<ellipse cx="180" cy="112" rx="150" ry="82" fill="url(#sa-glow)" opacity=".36"/>' +
      '<g fill="none" stroke="#d9b46b" stroke-opacity=".4" stroke-width="1.5">' +
        '<path d="M96 92 Q180 24 264 92"/>' +
        '<path d="M96 92 H264"/>' +
        '<path d="M120 92 V150 M150 92 V150 M180 92 V150 M210 92 V150 M240 92 V150"/>' +
        '<path d="M84 150 H276"/>' +
      '</g>' +
      '<g transform="rotate(-8 150 128)">' +
        '<rect x="114" y="96" width="62" height="86" rx="7" fill="#f4f0e4" stroke="#0a2018" stroke-opacity=".5"/>' +
        '<text x="124" y="122" font-size="20" font-weight="800" font-family="monospace" fill="#16201c">A</text>' +
        '<text x="146" y="168" font-size="28" fill="#16201c">♠</text>' +
      '</g>' +
      '<g transform="rotate(6 210 128)">' +
        '<rect x="178" y="96" width="62" height="86" rx="7" fill="#f4f0e4" stroke="#0a2018" stroke-opacity=".5"/>' +
        '<text x="188" y="122" font-size="20" font-weight="800" font-family="monospace" fill="#c0392b">K</text>' +
        '<text x="210" y="168" font-size="28" fill="#c0392b">♥</text>' +
      '</g>' +
      '<g transform="rotate(-12 180 150)">' +
        '<rect x="104" y="132" width="152" height="36" rx="5" fill="#0b1714" fill-opacity=".55" stroke="#d94f45" stroke-width="2.4"/>' +
        '<text x="180" y="157" text-anchor="middle" font-size="17" font-weight="800" font-family="monospace" letter-spacing="2" fill="#d94f45">BACKOFF</text>' +
      '</g>',
    /* 완주 4. 채권자의 계산 — 신입을 가리키는 채권자 */
    'idea':
      '<ellipse cx="180" cy="116" rx="150" ry="80" fill="url(#sa-glow)" opacity=".34"/>' +
      '<g fill="url(#sa-sil)" stroke="#d9b46b" stroke-opacity=".3" stroke-width="1.2">' +
        '<ellipse cx="96" cy="72" rx="24" ry="28"/>' +
        '<path d="M52 60 H140 L122 46 H70 Z"/>' +
        '<path d="M70 42 H122 L112 20 H80 Z"/>' +
        '<path d="M34 220 Q36 118 96 106 Q156 118 158 220 Z"/>' +
      '</g>' +
      '<path d="M150 132 L236 112 L234 100 L152 116 Z" fill="#0c1f1a" stroke="#d9b46b" stroke-opacity=".45" stroke-width="1.2"/>' +
      '<circle cx="240" cy="106" r="5" fill="#0c1f1a" stroke="#d9b46b" stroke-opacity=".5"/>' +
      '<g fill="#050d0b" stroke="#d9b46b" stroke-opacity=".38" stroke-width="1.2">' +
        '<circle cx="286" cy="124" r="17"/>' +
        '<path d="M250 220 Q252 158 286 150 Q320 158 322 220 Z"/>' +
      '</g>' +
      '<path d="M0 186 H360" stroke="#d9b46b" stroke-opacity=".22"/>',
    /* 완주 5. 퇴장 — 문밖으로 물러나는 채권자의 뒷모습 */
    'walk-away':
      '<ellipse cx="180" cy="112" rx="150" ry="82" fill="url(#sa-glow)" opacity=".3"/>' +
      '<rect x="122" y="26" width="116" height="166" rx="4" fill="#1a2b23" stroke="#d9b46b" stroke-opacity=".5" stroke-width="1.6"/>' +
      '<rect x="130" y="34" width="100" height="158" fill="url(#sa-glow)" opacity=".8"/>' +
      '<g fill="#040b09">' +
        '<circle cx="180" cy="94" r="17"/>' +
        '<path d="M148 192 Q150 124 180 116 Q210 124 212 192 Z"/>' +
        '<rect x="166" y="180" width="12" height="26" rx="3"/>' +
        '<rect x="184" y="180" width="12" height="26" rx="3"/>' +
      '</g>' +
      '<path d="M0 194 H360" stroke="#d9b46b" stroke-opacity=".25"/>',
    /* 완주 6. 새벽 — 덱을 쥔 주인공과 신입 */
    'dawn':
      '<rect x="6" y="6" width="348" height="208" rx="16" fill="url(#sa-dawn)" opacity=".62" stroke="#d9b46b" stroke-opacity=".22"/>' +
      '<rect x="168" y="26" width="112" height="112" rx="4" fill="#16294a" stroke="#d9b46b" stroke-opacity=".5" stroke-width="1.5"/>' +
      '<circle cx="224" cy="106" r="19" fill="#f0d79f" fill-opacity=".5"/>' +
      '<path d="M224 26 V138 M168 82 H280" stroke="#d9b46b" stroke-opacity=".35" stroke-width="1.5"/>' +
      '<ellipse cx="224" cy="112" rx="86" ry="68" fill="url(#sa-glow)" opacity=".55"/>' +
      '<path d="M6 192 H354" stroke="#d9b46b" stroke-opacity=".28" stroke-width="1.5"/>' +
      '<g fill="#040b09">' +
        '<circle cx="116" cy="94" r="19"/>' +
        '<path d="M74 214 Q78 134 116 122 Q154 134 158 214 Z"/>' +
      '</g>' +
      '<path d="M146 150 L180 140 L182 152 L148 164 Z" fill="#040b09"/>' +
      '<g transform="rotate(-14 192 140)">' +
        '<rect x="176" y="126" width="28" height="40" rx="4" fill="#123026" stroke="#d9b46b" stroke-opacity=".75" stroke-width="1.5"/>' +
        '<path d="M184 134 H196 M184 142 H196 M184 150 H192" stroke="#d9b46b" stroke-opacity=".45" stroke-width="1.3"/>' +
      '</g>' +
      '<g fill="#050d0b" stroke="#d9b46b" stroke-opacity=".34" stroke-width="1.2">' +
        '<circle cx="304" cy="130" r="15"/>' +
        '<path d="M274 214 Q276 166 304 160 Q332 166 334 214 Z"/>' +
      '</g>',
    /* 파산 1. 소등 — 하나씩 꺼지는 테이블 조명 */
    'lights-out':
      '<ellipse cx="180" cy="120" rx="150" ry="82" fill="url(#sa-glow)" opacity=".2"/>' +
      '<path d="M70 0 V34 M180 0 V22 M290 0 V34" stroke="#d9b46b" stroke-opacity=".4" stroke-width="1.5"/>' +
      '<g class="art-lamp" style="--d:.05s">' +
        '<circle cx="70" cy="72" r="44" fill="url(#sa-glow)"/>' +
        '<path d="M46 56 L70 28 L94 56 Z" fill="#0d251d" stroke="#d9b46b" stroke-opacity=".55" stroke-width="1.5"/>' +
        '<ellipse cx="70" cy="60" rx="10" ry="5" fill="#f0d79f"/>' +
      '</g>' +
      '<g class="art-lamp" style="--d:.45s">' +
        '<circle cx="180" cy="60" r="44" fill="url(#sa-glow)"/>' +
        '<path d="M156 44 L180 16 L204 44 Z" fill="#0d251d" stroke="#d9b46b" stroke-opacity=".55" stroke-width="1.5"/>' +
        '<ellipse cx="180" cy="48" rx="10" ry="5" fill="#f0d79f"/>' +
      '</g>' +
      '<g class="art-lamp" style="--d:.85s">' +
        '<circle cx="290" cy="72" r="44" fill="url(#sa-glow)"/>' +
        '<path d="M266 56 L290 28 L314 56 Z" fill="#0d251d" stroke="#d9b46b" stroke-opacity=".55" stroke-width="1.5"/>' +
        '<ellipse cx="290" cy="60" rx="10" ry="5" fill="#f0d79f"/>' +
      '</g>' +
      '<path d="M28 170 H332" stroke="#d9b46b" stroke-opacity=".35" stroke-width="1.6"/>' +
      '<path d="M60 170 L40 214 M300 170 L320 214" stroke="#d9b46b" stroke-opacity=".22" stroke-width="1.5"/>' +
      '<ellipse cx="180" cy="172" rx="110" ry="9" fill="#020705" opacity=".6"/>' +
      '<g opacity=".5">' +
        '<rect x="140" y="158" width="24" height="14" rx="2" fill="#0b241c" stroke="#d9b46b" stroke-opacity=".5" transform="rotate(-8 152 165)"/>' +
        '<rect x="196" y="158" width="24" height="14" rx="2" fill="#0b241c" stroke="#d9b46b" stroke-opacity=".5" transform="rotate(7 208 165)"/>' +
      '</g>',
    /* 파산 2. 한마디 — 희미한 불빛 아래 채권자 */
    'creditor-cold':
      '<ellipse cx="180" cy="110" rx="150" ry="82" fill="url(#sa-glow)" opacity=".22"/>' +
      '<g fill="url(#sa-sil)" stroke="#d9b46b" stroke-opacity=".35" stroke-width="1.2">' +
        '<ellipse cx="180" cy="74" rx="28" ry="32"/>' +
        '<path d="M126 60 H234 L212 44 H148 Z"/>' +
        '<path d="M148 40 H212 L200 14 H160 Z"/>' +
        '<path d="M104 220 Q108 126 180 112 Q252 126 256 220 Z"/>' +
      '</g>' +
      '<path d="M126 60 H234" stroke="#d9b46b" stroke-opacity=".55" stroke-width="1.8"/>' +
      '<path d="M164 84 H196" stroke="#d9b46b" stroke-opacity=".5" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M0 196 H360" stroke="#d9b46b" stroke-opacity=".22"/>',
    /* 파산 3. 후일담 — 끌려가는 실루엣과 지하 철문 */
    'steel-door':
      '<ellipse cx="180" cy="120" rx="150" ry="82" fill="url(#sa-glow)" opacity=".26"/>' +
      '<path d="M0 26 L96 56 V196 L0 220 Z" fill="#08150f" stroke="#d9b46b" stroke-opacity=".22"/>' +
      '<path d="M360 26 L264 56 V196 L360 220 Z" fill="#08150f" stroke="#d9b46b" stroke-opacity=".22"/>' +
      '<rect x="120" y="42" width="120" height="164" rx="4" fill="#132720" stroke="#d9b46b" stroke-opacity=".55" stroke-width="1.8"/>' +
      '<path d="M120 74 H240 M120 170 H240" stroke="#d9b46b" stroke-opacity=".3" stroke-width="1.4"/>' +
      '<circle cx="224" cy="128" r="5" fill="none" stroke="#d9b46b" stroke-opacity=".7" stroke-width="1.8"/>' +
      '<rect x="132" y="52" width="96" height="14" rx="3" fill="#1d3c31"/>' +
      '<circle cx="180" cy="34" r="7" fill="#d94f45" opacity=".85"/>' +
      '<ellipse cx="180" cy="34" rx="26" ry="20" fill="#d94f45" opacity=".14"/>' +
      '<g fill="#040b09">' +
        '<circle cx="146" cy="120" r="14"/>' +
        '<path d="M116 196 Q118 148 146 140 Q172 148 174 196 Z"/>' +
        '<circle cx="196" cy="132" r="13"/>' +
        '<path d="M170 200 Q176 158 204 154 Q232 162 232 200 Z"/>' +
      '</g>' +
      '<path d="M166 152 L186 148" stroke="#040b09" stroke-width="7" stroke-linecap="round"/>' +
      '<path d="M180 42 L180 206" stroke="#d9b46b" stroke-opacity=".32" stroke-width="1.6" stroke-dasharray="10 8"/>' +
      '<path d="M0 206 H360" stroke="#d9b46b" stroke-opacity=".25"/>',
    /* 막판 파산 3. 끌려가며 — 손을 뻗은 채 끌려가는 주인공 */
    'dragged':
      '<ellipse cx="180" cy="112" rx="150" ry="82" fill="url(#sa-glow)" opacity=".24"/>' +
      '<path d="M0 196 H360" stroke="#d9b46b" stroke-opacity=".22"/>' +
      '<g fill="#040b09">' +
        '<circle cx="236" cy="102" r="17"/>' +
        '<path d="M198 206 Q200 138 236 128 Q272 138 274 206 Z"/>' +
      '</g>' +
      '<g fill="#050d0b" stroke="#d9b46b" stroke-opacity=".3" stroke-width="1.2">' +
        '<circle cx="140" cy="120" r="16"/>' +
        '<path d="M104 206 Q108 150 140 140 Q168 148 174 178 L182 206 Z"/>' +
      '</g>' +
      '<path d="M118 152 L66 122 L72 112 L126 136 Z" fill="#050d0b" stroke="#d9b46b" stroke-opacity=".35" stroke-width="1.2"/>' +
      '<path d="M62 118 L50 110 M62 118 L52 124 M62 118 L50 130" stroke="#d9b46b" stroke-opacity=".45" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M214 146 L176 142" stroke="#040b09" stroke-width="9" stroke-linecap="round"/>' +
      '<g opacity=".7">' +
        '<rect x="70" y="164" width="22" height="30" rx="3" fill="#e9e4d6" transform="rotate(-20 81 179)"/>' +
        '<rect x="96" y="186" width="22" height="30" rx="3" fill="#e9e4d6" transform="rotate(16 107 201)"/>' +
      '</g>',
    /* 막판 파산 4. 후일담 — 주인 없는 테이블, 마지막 패와 빚 장부, 닫히는 철문 */
    'empty-table':
      '<ellipse cx="180" cy="112" rx="150" ry="80" fill="url(#sa-glow)" opacity=".16"/>' +
      '<path d="M180 0 V16" stroke="#d9b46b" stroke-opacity=".35" stroke-width="1.5"/>' +
      '<path d="M160 34 L180 16 L200 34 Z" fill="#0d251d" stroke="#d9b46b" stroke-opacity=".4"/>' +
      '<g opacity=".95">' +
        '<rect x="136" y="34" width="88" height="116" rx="3" fill="#0a1813" stroke="#d9b46b" stroke-opacity=".42" stroke-width="1.6"/>' +
        '<path d="M180 34 V150" stroke="#d9b46b" stroke-opacity=".45" stroke-width="1.6"/>' +
        '<path d="M144 50 H170 M190 50 H216" stroke="#d9b46b" stroke-opacity=".3" stroke-width="1.4"/>' +
        '<circle cx="194" cy="100" r="3.5" fill="none" stroke="#d9b46b" stroke-opacity=".6" stroke-width="1.4"/>' +
      '</g>' +
      '<ellipse cx="180" cy="150" rx="126" ry="42" fill="#0c241c" stroke="#d9b46b" stroke-opacity=".45" stroke-width="1.6"/>' +
      '<path d="M86 186 L70 216 M274 186 L290 216" stroke="#d9b46b" stroke-opacity=".22" stroke-width="1.5"/>' +
      '<g transform="rotate(-10 150 142)">' +
        '<rect x="134" y="124" width="30" height="40" rx="4" fill="#e9e4d6"/>' +
        '<text x="139" y="140" font-size="11" font-weight="700" font-family="monospace" fill="#c0392b">A</text>' +
        '<text x="146" y="158" font-size="14" fill="#c0392b">♥</text>' +
      '</g>' +
      '<g transform="rotate(8 190 146)">' +
        '<rect x="176" y="128" width="30" height="40" rx="4" fill="#e9e4d6"/>' +
        '<text x="181" y="144" font-size="11" font-weight="700" font-family="monospace" fill="#16201c">K</text>' +
        '<text x="188" y="162" font-size="14" fill="#16201c">♠</text>' +
      '</g>' +
      '<g transform="rotate(-5 250 154)">' +
        '<rect x="226" y="132" width="52" height="44" rx="4" fill="#0d221b" stroke="#d9b46b" stroke-opacity=".55"/>' +
        '<path d="M234 144 H270 M234 154 H270 M234 164 H256" stroke="#d9b46b" stroke-opacity=".35" stroke-width="1.4"/>' +
      '</g>'
  };

  function storyArtHtml(name) {
    var body = STORY_ART[name] || STORY_ART.broke;
    return '<svg class="story-svg" viewBox="0 0 360 220" role="img" aria-hidden="true" focusable="false">' +
      STORY_ART_DEFS + body + '</svg>';
  }

  /* 컷 하나의 순수 HTML — storyRoot(#story)에 그대로 들어간다.
   * info(선택): { difficulty, chips, paidTotal } — 완주 엔딩 마지막 컷 요약에 쓴다.
   * opts(선택): { replay: true } — 엔딩 도감에서 다시 볼 때(마지막 컷에 '엔딩 도감으로' 버튼).
   * v24: 하단에 '← 이전' + '다음 →' 두 버튼. 첫 컷에서는 '이전' 버튼을 비활성(복사 숨김)해 둔다. */
  function storySceneHtml(chapterId, index, info, opts) {
    opts = opts || {};
    var replay = !!opts.replay;
    var ch = STORY[chapterId];
    if (!ch) return '';
    var total = ch.cuts.length;
    var i = Math.max(0, Math.min(total - 1, Number(index) | 0));
    var cut = ch.cuts[i];
    var dots = '';
    for (var d = 0; d < total; d++) dots += '<i' + (d === i ? ' class="on"' : '') + '></i>';
    var speakerCls = cut.speaker === '주인공' ? ' hero' : (cut.speaker === '채권자' ? ' creditor' : '');
    var speaker = cut.speaker ? '<span class="story-speaker' + speakerCls + '">' + esc(cut.speaker) + '</span>' : '';
    var detail = '';
    if (cut.debt) {
      detail = '<div class="story-debt">' + DIFFICULTY_KEYS.map(function (k) {
        var dc = DIFFICULTIES[k];
        return '<span><i>' + dc.label + ' · ' + dc.hands + '쌍</i><b>' + fmt(totalDebt(k)) + '칩</b></span>';
      }).join('') + '</div>';
    }
    var summary = '';
    if (cut.summary && info) {
      summary = '<div class="story-summary">' +
        '<div><span>최종 보유</span><b>' + fmt(info.chips) + '</b></div>' +
        '<div><span>갚은 빚</span><b>' + fmt(info.paidTotal) + '</b></div>' +
        '<div><span>난이도</span><b>' + esc(info.difficulty || '—') + '</b></div>' +
        '</div>';
    }
    var mit = cut.mit ? '<a class="story-mit" href="' + STORY_MIT_URL + '">MIT 블랙잭 →</a>' : '';
    var actions = '';
    if (cut.final) {
      if (replay) {
        actions = '<div class="story-actions single">' +
          '<button type="button" class="btn primary" data-story="back">엔딩 도감으로</button>' +
          '</div>';
      } else {
        actions = '<div class="story-actions">' +
          '<button type="button" class="btn primary" data-story="retry">다시 도전</button>' +
          '<button type="button" class="btn ghost" data-story="home">첫 화면으로</button>' +
          '</div>';
      }
    }
    var prevBtn = '<button type="button" class="story-prev" data-story="prev"' +
      (i === 0 ? ' disabled aria-disabled="true"' : '') + '>← 이전</button>';
    var foot;
    if (cut.final) {
      foot = '<div class="story-foot">' +
        '<div class="story-nav">' + prevBtn + '</div>' +
        '<div class="story-dots" aria-hidden="true">' + dots + '</div>' +
        '</div>';
    } else {
      var nextLabel = (replay && cut.cta) ? '도감으로 →' : (cut.cta || '다음 →');
      foot = '<div class="story-foot">' +
        '<div class="story-nav">' + prevBtn +
          '<button type="button" class="story-next" data-story="next">' + esc(nextLabel) + '</button>' +
        '</div>' +
        '<span class="story-hint">탭 · Enter · → 다음 · ← 이전</span>' +
        '<div class="story-dots" aria-hidden="true">' + dots + '</div>' +
        '</div>';
    }
    var skipLabel = chapterId === 'opening' ? '건너뛰기 ▶' : '엔딩 건너뛰기 ▶';
    return '<div class="story-stage" data-chapter="' + chapterId + '">' +
      '<div class="story-top">' +
        '<span class="story-kicker">' + esc(ch.kicker) + '</span>' +
        '<button type="button" class="story-skip" data-story="skip">' + skipLabel + '</button>' +
      '</div>' +
      '<div class="story-scene" data-cut="' + i + '">' +
        '<div class="story-art">' + storyArtHtml(cut.art) + '</div>' +
        '<div class="story-meta"><span class="story-count">' + (i + 1) + ' / ' + total + '</span>' + speaker + '</div>' +
        '<h2 class="story-title">' + esc(cut.title) + '</h2>' +
        '<p class="story-line">' + esc(cut.line) + '</p>' +
        (cut.sub ? '<p class="story-sub">' + esc(cut.sub) + '</p>' : '') +
        detail + summary + mit + actions +
      '</div>' +
      foot +
      '</div>';
  }

  /* ======================================================================
   * UI
   * ==================================================================== */
  var LB_KEY = 'holdemBettor.lb.v1';

  function fmt(n) {
    n = Math.round(Number(n) || 0);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }

  /* v21: 시작 화면·도움말에 들어가는 단계 계수 / K별 예시 배율 / 5세트 빚 요약 */
  function fmtFactorVal(f) {
    var s = Number(f).toFixed(3);
    return s.slice(-1) === '0' ? s.slice(0, -1) : s;   /* 0.950 → 0.95 · 0.779 · 0.646 */
  }
  function fmtFactorTable() {
    return '1차(프리플랍) ×' + fmtFactorVal(STAGE_FACTOR[1]) + ' · 2차(플랍) ×' + fmtFactorVal(STAGE_FACTOR[2]) +
      ' · 3차(턴) ×' + fmtFactorVal(STAGE_FACTOR[3]);
  }
  function fmtOddsExampleTable() {
    return [2, 3, 4, 6, 9].map(function (k) {
      var o = oddsTableForK(k);
      return 'K=' + k + ' ×' + o[0].toFixed(2) + ' · ×' + o[1].toFixed(2) + ' · ×' + o[2].toFixed(2);
    }).join(' / ');
  }
  function fmtDebtTable() {
    return DIFFICULTY_KEYS.map(function (k) {
      var d = DIFFICULTIES[k];
      return d.label + '(' + d.hands + '쌍) 총 ' + fmt(totalDebt(k)) + '칩 (' + fmt(repaymentForSet(1, k)) + '→' + fmt(repaymentForSet(SETS, k)) + ')';
    }).join(' / ');
  }
  /* v24: 난이도별 1~5세트 상환액 전체 */
  function fmtDebtScheduleTable() {
    return DIFFICULTY_KEYS.map(function (k) {
      var d = DIFFICULTIES[k];
      return d.label + '(' + d.hands + '쌍) ' + repaymentSchedule(k).map(fmt).join(' → ') + ' (총 ' + fmt(totalDebt(k)) + '칩)';
    }).join(' / ');
  }

  function loadBoard() {
    try {
      var raw = window.localStorage.getItem(LB_KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function saveBoard(list) {
    try { window.localStorage.setItem(LB_KEY, JSON.stringify(list.slice(0, 10))); } catch (e) {}
  }

  function addRecord(chips, difficulty) {
    var list = loadBoard();
    list.push({
      chips: Math.round(chips),
      difficulty: difficulty,
      date: new Date().toISOString().slice(0, 10)
    });
    list.sort(function (a, b) { return b.chips - a.chips; });
    saveBoard(list);
    return list;
  }

  function boot() {
    var app = document.getElementById('holdem-app');
    if (!app) return;

    var hud = document.getElementById('hud');
    var view = document.getElementById('view');
    var bar = document.getElementById('bar');
    var modal = document.getElementById('modal');
    var storyRoot = document.getElementById('story');

    var S = { game: null, difficulty: 'normal', betting: 10, showdown: null, showdownTimer: null, endingInfo: null };
    /* v23: 스토리 컷신 오버레이 상태 */
    var Story = { open: false, chapter: null, index: 0, busy: false, onDone: null, timer: null, replay: false, dir: 'fwd', swipeAt: 0 };
    /* v14: 저장된 무늬 색 모드(2색/4색)를 불러와 #holdem-app의 data-suit-colors로 알린다. */
    setColorMode(loadColorMode());
    /* v16: 저장된 소리 설정(on/off)을 불러온다. BGM은 첫 사용자 조작 때 unlock()으로 시작. */
    setSoundMode(loadSoundMode());

    /* 토글·설명·카드 색을 현재 모드에 바로 맞춘다 — 게임 상태를 건드리지 않으므로
     * 게임 중에 눌러도 베팅·진행 중인 화면 그대로 카드 색만 즉시 바뀐다. */
    function applyColorUi() {
      app.setAttribute('data-suit-colors', colorMode);
      var btns = app.querySelectorAll('[data-colors-set]');
      for (var i = 0; i < btns.length; i++) {
        var on = btns[i].getAttribute('data-colors-set') === colorMode;
        btns[i].classList.toggle('on', on);
        btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      var descs = app.querySelectorAll('[data-color-desc]');
      for (var j = 0; j < descs.length; j++) descs[j].textContent = colorModeDesc(colorMode);
    }

    function changeColorMode(m) {
      setColorMode(m);
      saveColorMode(colorMode);
      applyColorUi();
    }

    /* v16: 소리 토글 상태를 화면 전체(시작 화면 안내문 + HUD 버튼)에 바로 반영한다. */
    function applySoundUi() {
      var on = soundMode === 'on';
      var btns = app.querySelectorAll('[data-sound-toggle]');
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('on', on);
        btns[i].classList.toggle('off', !on);
        btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
        btns[i].setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기');
        btns[i].setAttribute('title', on ? '소리 켜짐 · 누르면 끄기' : '소리 꺼짐 · 누르면 켜기');
        var txt = btns[i].querySelector('.snd-txt');
        if (txt) txt.textContent = on ? '켜짐' : '꺼짐';
      }
      var descs = app.querySelectorAll('[data-sound-desc]');
      for (var j = 0; j < descs.length; j++) descs[j].textContent = soundModeDesc(soundMode);
    }

    function toggleSound() {
      setSoundMode(soundMode === 'on' ? 'off' : 'on');
      saveSoundMode(soundMode);
      if (soundMode === 'on') {
        AudioFx.unlock();
        AudioFx.click();
      } else {
        AudioFx.setEnabled(false);
      }
      applySoundUi();
    }

    /* 리버 정산 효과음 — 카드 착지 뒤 살짝 늦게 울리도록 예약한다. */
    function playSettle(g) {
      if (!g || g.stage !== 4) return;
      if (soundMode !== 'on') return;
      window.setTimeout(function () { AudioFx.settle(g.payout > 0); }, 300);
    }

    /* 화면 조각·렌더 함수는 모듈 스코프(위쪽)에 있다 — 테스트에서 직접 호출한다. */

    /* ------------------------------------------------------------ 시작 화면 */
    function diffCards(sel) {
      return DIFFICULTY_KEYS.map(function (k) {
        var d = DIFFICULTIES[k];
        var on = k === sel ? ' on' : '';
        return '<button type="button" class="diff' + on + '" data-diff="' + k + '">' +
          '<b>' + d.label + '</b><span>' + d.note + '</span></button>';
      }).join('');
    }

    function boardRowsHtml() {
      var lb = loadBoard();
      if (!lb.length) return '<p class="lb-empty">아직 기록이 없습니다. 첫 청산을 노려보세요.</p>';
      return '<ol class="lb">' + lb.slice(0, 5).map(function (r, i) {
        var d = DIFFICULTIES[r.difficulty] || DIFFICULTIES.normal;
        return '<li><span class="rank">' + (i + 1) + '</span>' +
          '<span class="who">' + d.label + ' · ' + esc(r.date || '') + '</span>' +
          '<b>' + fmt(r.chips) + '</b></li>';
      }).join('') + '</ol>';
    }

    function renderStart() {
      cancelShowdown();
      S.game = null;
      S.prev = null;
      hud.hidden = true;
      bar.hidden = true;
      closeModal();
      view.innerHTML = [
        '<section class="start">',
        '<p class="kicker">52-CARD · SOLO HOLD\'EM</p>',
        '<h1 class="title">1인용 홀덤<em>“사기라며? 그럼 혼자 해 봐”</em></h1>',
        '<p class="lead">채권자의 제안으로 시작된 혼자만의 홀덤 — 한 덱에서 고른 난이도의 핸드를 나눠 받습니다 — <b>쉬움 2쌍 · 보통 4쌍 · 어려움 6쌍 · 매우 어려움 9쌍</b>. ' +
        '이길 것 같은 쌍에 배팅하고(한 판에 <b>전체 핸드의 50% 이하</b>), 2·3차에는 <b>1차에 베팅한 핸드에만</b> 추가 베팅합니다. 같은 단계의 <b>살아 있는 모든 핸드에 생존 핸드 수(K) × 단계 계수</b> 공통 배율이 붙으며, 리버에서 정산. ' +
        '<b>5게임이 1세트</b>, 세트마다 빚을 갚아 <b>5세트</b>를 버티면 청산입니다.</p>',
        '<div class="diffs">' + diffCards(S.difficulty) + '</div>',
        '<div class="color-setting">',
        '<div class="color-info">',
        '<span class="color-title">카드 무늬 색 ' +
        '<span class="suit-preview" aria-hidden="true"><i class="suit-s">\u2660</i><i class="suit-h">\u2665</i>' +
        '<i class="suit-d">\u2666</i><i class="suit-c">\u2663</i></span></span>',
        '<small data-color-desc>' + colorModeDesc(colorMode) + '</small>',
        '</div>',
        colorToggleHtml(colorMode),
        '</div>',
        '<div class="color-setting sound-setting">',
        '<div class="color-info">',
        '<span class="color-title">사운드</span>',
        '<small data-sound-desc>' + soundModeDesc(soundMode) + '</small>',
        '</div>',
        soundToggleHtml(soundMode),
        '</div>',
        '<button type="button" class="btn primary big" data-act="start">테이블에 앉기</button>',
        '<button type="button" class="story-open" data-act="story"><span class="so-play" aria-hidden="true">▶</span> 프롤로그 스토리 보기</button>',
        '<button type="button" class="story-open endings-open" data-act="endings">엔딩 도감 <span class="so-count" data-endings-count>' + endingCountText(loadUnlockedEndings()) + '</span></button>',
        '<ul class="rules">',
        '<li><b>난이도</b> 쉬움 2쌍 · 보통 4쌍 · 어려움 6쌍 · 매우 어려움 9쌍</li>',
        '<li><b>공통 배율</b> 그 단계에서 <b>살아 있는 핸드 수(K) × 단계 계수</b>를 소수 둘째 자리까지 <b>내림</b>한 배율이 살아 있는 모든 핸드에 똑같이 붙습니다(1차 미진입 핸드도 K에 포함). <b>탈락한 핸드는 K에서 빠지므로</b> 핸드가 죽을수록 배율도 바로 내려갑니다. 2·3차는 남은 핸드에 똑같이 1/K씩 나눠 걸어도 원금에 못 미치게(<1) 설계되어 양방(전 핸드 분산)으로 확정 이익을 낼 수 없습니다. 상단 HUD에 <b>공통 배율 ×N.NN (K핸드)</b>가 표시됩니다</li>',
        '<li><b>단계 계수 (1차 · 2차 · 3차)</b> ' + fmtFactorTable() + ' (기본 ×1.00/×0.82/×0.68에 전체 ×0.95 적용) — 예) 어려움 6쌍 1차 ×5.70 → 플랍 4핸드 생존 2차 ×3.11 → 턴 3핸드 생존 3차 ×1.93</li>',
        '<li><b>K별 예시 배율 (1차 · 2차 · 3차)</b> ' + fmtOddsExampleTable() + '</li>',
        '<li><b>1차 · 프리플랍</b> 핸드 2장만 보고 배팅 — 모든 핸드 생존(K = 쌍 수)이라 ×0.95 × K, 가장 높은 배율. 한 판 베팅 핸드 한도(50%) 안에서 1차에 진입한 핸드만 2·3차 추가 베팅 대상이 됩니다</li>',
        '<li><b>2차 · 플랍</b> 커뮤니티 3장 공개 — 승률이 0인 핸드는 <b>탈락</b>(베팅 불가 · K에서 제외), 살아 있는 K개 핸드는 모두 ×0.779 × K 공통 배율. 추가 베팅은 <b>1차에 베팅한 핸드만</b> 가능</li>',
        '<li><b>3차 · 턴</b> 커뮤니티 4장 공개 — 탈락 핸드를 뺀 K개 핸드에 ×0.646 × K 공통 배율. 추가 베팅은 <b>1차에 베팅한 핸드만</b> 가능</li>',
        '<li><b>2·3차 추가 베팅 (1차 진입 핸드만)</b> 2·3차에는 <b>1차(프리플랍)에 베팅해 진입한 핸드에만</b> 추가 베팅할 수 있습니다. 1차에 베팅하지 않은 핸드는 살아 있어도 <b>1차 미진입</b> 뱃지가 붙고 추가 베팅이 막힙니다(생존 핸드 수 K에는 그대로 포함). 카드를 탭하면 하단 버튼이 비활성화되며 <b>1차에 베팅한 핸드만 2·3차 추가 베팅 가능</b> 안내가 뜨고, 1차에 베팅한 핸드가 없으면 베팅 없이 진행 버튼으로 넘어갑니다</li>',
        '<li><b>베팅 핸드 한도</b> 한 판(1·2·3차 전체)에서 전체 핸드의 <b>50% 이하</b>까지만 베팅할 수 있습니다 — 쉬움 1 · 보통 2 · 어려움 3 · 매우 어려움 4개 핸드. 이미 이번 판에 베팅한 핸드에는 추가 베팅할 수 있고, 초기화로 그 핸드의 판 베팅 합계가 0이 되면 다른 핸드를 고를 수 있습니다</li>',
        '<li><b>리버</b> 5장째 공개 후 테이블에서 족보·단계별 정산을 확인하고 <b>결과 확인</b> 버튼으로 넘어갑니다</li>',
        '<li><b>베팅 버튼</b> 카드 쌍을 눌러 <b>선택</b>한 뒤(금빛 테두리) 하단 공통 버튼 +1% · +10% · +50% · 올인으로 베팅합니다 — 각 단계 베팅 전 칩 기준(최소 1칩, 1000칩이면 10·100·500칩 · +10% 10번이면 전액). 초기화는 이번 단계 베팅을 되돌립니다. 상한에 도달한 채 아직 베팅하지 않은 핸드를 고르면 버튼이 비활성화되고 <b>이번 판 최대 N핸드까지 베팅 가능</b> 안내가 뜨며, 상단에 <b>베팅 핸드 N/M</b>이 표시됩니다</li>',
        '<li><b>올인 쇼다운</b> 베팅으로 보유 칩이 0이 되면 진행 버튼 한 번으로 플랍·턴·리버가 자동 공개됩니다</li>',
        '<li><b>승부 확정</b> 플랍·턴에서 살아 있는 핸드가 1개뿐이면 배율 없이 <b>승리 확정</b>으로 표시하고 추가 베팅 없이 남은 카드를 자동 공개해 리버 정산으로 넘어갑니다</li>',
        '<li><b>동률</b> 은 이긴 핸드끼리 똑같이 나눕니다(스플릿)</li>',
        '<li><b>빚 계산</b> <b>총 빚 = 1승 최대금액 × max(0.6 × N, 1.2)</b> (N = 쌍 수: 쉬움 2 · 보통 4 · 어려움 6 · 매우 어려움 9). 빚 기준액(1승 최대금액, ×0.95 조정 전 기준 1차 배율 N × 시작 칩 1,000) = 쉬움 2,000 · 보통 4,000 · 어려움 6,000 · 매우 어려움 9,000칩 → 총 빚 = 쉬움 2,400 · 보통 9,600 · 어려움 21,600 · 매우 어려움 48,600칩. 이 총 빚을 5세트에 세트마다 <b>30%씩</b> 커지게 나눕니다(등비 1.3배, 5칩 단위 반올림·5세트 잔차 보정)</li>',
        '<li><b>난이도별 5세트 빚 상환액</b> ' + fmtDebtTable() + ' — 1~5세트: ' + fmtDebtScheduleTable() + '. 5세트를 모두 갚으면 청산입니다</li>',
        '<li><b>파산</b> 세트 중간에 보유 칩이 0이 되거나 세트 상환액을 못 채우면 <b>리버 결과를 확인한 뒤</b> 파산으로 끝납니다 — 1~3세트는 일반 파산 엔딩, 4~5세트는 막판 파산 엔딩</li>',
        '<li><b>엔딩</b> 5세트를 모두 갚으면 완주 엔딩(후일담은 MIT 블랙잭으로 이어집니다), 파산하면 파산 엔딩이 이어집니다. 스토리는 첫 방문 시 자동 재생되고, <b>프롤로그 스토리 보기</b> 버튼으로 언제든 다시 볼 수 있습니다. 한 번 본 엔딩은 시작 화면의 <b>엔딩 도감</b>에서 다시 볼 수 있습니다</li>',
        '</ul>',
        '<p class="tip"><b>확률은 안 보여줍니다</b> — 내 핸드 2장·커뮤니티·공통 배율만 보고 직접 판단하세요. ' +
        '같은 단계의 살아 있는 핸드는 모두 같은 배율이니, <b>평균보다 강한 패</b>(페어·높은 수티드·높은 카드, 플랍·턴의 메이드·강한 드로우)를 골라 기대값 1을 넘는 빈틈에 들어가세요. ' +
        '1차(프리플랍)에 좋은 패로 진입한 핸드에만 2·3차 추가 베팅이 열리고, 배율은 생존 핸드 수(K)가 줄면 함께 내려가며, 2·3차는 1/K씩 나눠 걸어도 손실이라 양방이 통하지 않습니다. ' +
        '한 판에 전체 핸드의 50%까지만 걸 수 있고, 첫 판 올인 1승만으로는 5세트 빚을 다 갚을 수 없습니다.</p>',
        '<div class="lb-wrap"><h2>이 기기 최고 기록</h2>' + boardRowsHtml() + '</div>',
        '<p class="foot">오프라인 솔로 · 기록은 이 브라우저에만 저장됩니다</p>',
        '</section>'
      ].join('');
      applyColorUi();
      applySoundUi();
    }

    /* 직전 스냅샷과 비교해 바뀐 칸을 표시 — 칩·베팅·배당 하이라이트용. */
    function diffSnap(prev, cur) {
      if (!prev) return null;
      if (prev.setIndex !== cur.setIndex || prev.gameIndex !== cur.gameIndex || prev.hands.length !== cur.hands.length) return null;
      var d = { chips: prev.chips !== cur.chips, stage: prev.stage !== cur.stage, hands: {} };
      for (var i = 0; i < cur.hands.length; i++) {
        var a = prev.hands[i], b = cur.hands[i];
        var bet = JSON.stringify(a.bets) !== JSON.stringify(b.bets);
        var odds = JSON.stringify(a.odds) !== JSON.stringify(b.odds);
        if (bet || odds) d.hands[i] = { bet: bet, odds: odds };
      }
      return d;
    }

    function renderPlay(opts) {
      var g = S.game;
      if (!g) return renderStart();
      opts = opts || {};
      var s = snapshot(g);
      var diff = diffSnap(S.prev, s);
      if (diff && !diff.chips && !diff.stage && !Object.keys(diff.hands).length) diff = null;
      /* v11: 쇼다운 자동 공개 중이면 배너·바에 진행 상태를 표시하고 버튼을 잠근다.
       * v17: 승부 확정 자동 종료(kind: 'decided')도 같은 잠금 흐름을 쓴다. */
      var show = S.showdown ? { phase: S.showdown.phase, kind: S.showdown.kind || 'showdown' } : null;
      hud.hidden = false;
      bar.hidden = false;
      hud.innerHTML = hudHtml(s, diff, colorMode);
      view.innerHTML = playHtml(s, {
        revealFrom: opts.revealFrom,
        enterHands: opts.enterHands,
        diff: diff,
        showdown: show,
        riverFx: !!opts.riverFx
      });
      bar.innerHTML = barHtml(s, { showdown: show });
      applyColorUi();
      applySoundUi();
      S.prev = s;
    }

    /* ------------------------------------------------------------- 모달 */
    var modalTimer = null;

    function openModal(html, cls) {
      if (modalTimer) { clearTimeout(modalTimer); modalTimer = null; }
      modal.hidden = false;
      modal.className = 'modal-root' + (cls ? ' ' + cls : '');
      modal.innerHTML = '<div class="sheet">' + html + '</div>';
    }

    function closeModal(immediate) {
      if (modal.hidden) { modal.innerHTML = ''; return; }
      if (immediate === true) {
        if (modalTimer) { clearTimeout(modalTimer); modalTimer = null; }
        modal.hidden = true;
        modal.className = 'modal-root';
        modal.innerHTML = '';
        return;
      }
      /* 닫힘은 fade + slide-down 뒤에 숨긴다. 그 사이 다시 열리면 openModal이 타이머를 취소. */
      modal.classList.remove('closing');
      void modal.offsetWidth;
      modal.classList.add('closing');
      if (modalTimer) clearTimeout(modalTimer);
      modalTimer = setTimeout(function () {
        modal.hidden = true;
        modal.className = 'modal-root';
        modal.innerHTML = '';
        modalTimer = null;
      }, 190);
    }

    function showSettle() {
      var g = S.game;
      if (!g) return;
      /* 칩이 모자라면 바로 파산 모달로 — 마지막 판 요약이 함께 보인다. */
      openModal(settleHtml(snapshot(g)));
    }

    /* ------------------------------------------------- v23/v24 스토리 컷신 오버레이 */
    function renderStoryCut() {
      if (!Story.open || !storyRoot) return;
      storyRoot.innerHTML = storySceneHtml(Story.chapter, Story.index, S.endingInfo, { replay: Story.replay });
      if (Story.dir === 'back') {
        var sc = storyRoot.querySelector('.story-scene');
        if (sc) sc.classList.add('dir-back');
      }
    }

    /* 페이드 아웃 → 컷 교체 → 페이드 인 (dir: 'fwd' 다음 · 'back' 이전) */
    function storySwapTo(index, dir) {
      if (!Story.open) return;
      Story.busy = true;
      Story.dir = dir === 'back' ? 'back' : 'fwd';
      var scene = storyRoot.querySelector('.story-scene');
      if (scene) {
        scene.classList.add('leaving');
        if (Story.dir === 'back') scene.classList.add('dir-back');
      }
      window.setTimeout(function () {
        if (!Story.open) { Story.busy = false; return; }
        Story.index = index;
        renderStoryCut();
        Story.busy = false;
      }, 150);
    }

    function openStory(chapter, onDone, info, opts) {
      if (!storyRoot || !storyChapter(chapter)) return;
      opts = opts || {};
      if (Story.timer) { clearTimeout(Story.timer); Story.timer = null; }
      Story.open = true;
      Story.chapter = chapter;
      Story.index = 0;
      Story.busy = false;
      Story.onDone = onDone || null;
      Story.replay = !!opts.replay;
      Story.dir = 'fwd';
      if (info !== undefined) S.endingInfo = info || null;
      storyRoot.hidden = false;
      storyRoot.className = 'story-root';
      storyRoot.scrollTop = 0;
      renderStoryCut();
    }

    /* 오버레이 닫기 — 오프닝이면 '봤음' 플래그를 저장한다. */
    function closeStory(immediate) {
      if (!storyRoot || !Story.open) return;
      var done = Story.onDone;
      var chapter = Story.chapter;
      Story.open = false;
      Story.onDone = null;
      Story.replay = false;
      if (chapter === 'opening') saveStorySeen();
      function finish() {
        storyRoot.hidden = true;
        storyRoot.className = 'story-root';
        storyRoot.innerHTML = '';
        Story.busy = false;
        Story.chapter = null;
        if (typeof done === 'function') done(chapter);
      }
      if (immediate) { finish(); return; }
      Story.busy = true;
      storyRoot.classList.add('closing');
      Story.timer = window.setTimeout(function () { Story.timer = null; finish(); }, 260);
    }

    /* 다음 컷.
     *  - 오프닝 마지막 컷: 닫는다(도감에서 재시청 중이면 onDone 이 도감을 다시 연다).
     *  - 엔딩 마지막 컷: 도감 재시청이면 닫아서 도감으로, 게임 중 엔딩이면 아무것도 하지 않는다
     *    (빠르게 클릭해도 엔딩이 닫히지 않게 — 다시 도전 / 첫 화면으로 버튼만). */
    function storyNext() {
      if (!Story.open || Story.busy) return;
      var ch = storyChapter(Story.chapter);
      if (!ch) return;
      if (Story.index >= ch.cuts.length - 1) {
        if (Story.chapter === 'opening' || Story.replay) { closeStory(false); return; }
        return;
      }
      AudioFx.click();
      storySwapTo(Story.index + 1, 'fwd');
    }

    /* v24: 이전 컷 — 첫 컷에서는 아무 일도 하지 않는다. */
    function storyPrev() {
      if (!Story.open || Story.busy) return;
      var ch = storyChapter(Story.chapter);
      if (!ch) return;
      if (Story.index <= 0) return;
      AudioFx.click();
      storySwapTo(Story.index - 1, 'back');
    }

    /* 건너뛰기 — 오프닝은 바로 닫고, 엔딩은 마지막 컷으로 점프 */
    function storySkip() {
      if (!Story.open || Story.busy) return;
      var ch = storyChapter(Story.chapter);
      if (!ch) return;
      if (Story.chapter === 'opening') { closeStory(false); return; }
      if (Story.index >= ch.cuts.length - 1) return;
      AudioFx.click();
      storySwapTo(ch.cuts.length - 1, 'fwd');
    }

    function storyRetry() {
      var diff = S.difficulty;
      closeStory(true);
      cancelShowdown();
      closeModal(true);
      S.game = createGame({ difficulty: diff });
      renderPlay({ enterHands: true });
      try { window.scrollTo(0, 0); } catch (e) {}
    }

    function storyHome() {
      closeStory(true);
      renderStart();
      try { window.scrollTo(0, 0); } catch (e) {}
    }

    /* v24: 엔딩 도감 재시청 — 엔딩 도감 모달을 그대로 둔 아래(뒤) 층으로 오버레이만 연다 */
    function storyBackToList() {
      if (Story.replay) { closeStory(false); return; }
      storySkip();
    }

    function renderEndingsModal() {
      openModal(endingsModalHtml(loadUnlockedEndings()));
    }
    function openEndingsModal() {
      renderEndingsModal();
    }
    /* 도감에서 다시 보기 — 게임 상태(S.game·칩)를 건드리지 않는다. 끝나면 도감으로 돌아온다.
     * 이전 판 요약(S.endingInfo)은 비워서 지난 기록이 재시청 컷에 묻어 나오지 않게 한다. */
    function openStoryReplay(chapter) {
      if (!storyChapter(chapter)) return;
      openStory(chapter, function () { renderEndingsModal(); }, null, { replay: true });
    }

    /* 엔딩 시작 — 파산은 마지막 판 리버 결과(결과 확인 버튼)를 본 뒤에만 부른다.
     * v24: 엔딩이 실제로 화면에 뜰 때 도감 해금을 저장한다. */
    function playEnding(chapter, g) {
      var id = endingIdForChapter(chapter);
      if (id) unlockEnding(id);
      var info = {
        difficulty: DIFFICULTIES[g.difficulty].label,
        chips: g.chips,
        paidTotal: g.paidTotal
      };
      openStory(chapter, null, info);
    }

    function showHelp() {
      openModal('<p class="m-kicker">게임 방법</p><h2 class="m-title">1인용 홀덤</h2>' +
        '<ol class="m-list">' +
        '<li>한 덱을 섞어 <b>2쌍(쉬움) · 4쌍(보통) · 6쌍(어려움) · 9쌍(매우 어려움)</b> 중 고른 난이도의 핸드를 나눠 받습니다. 커뮤니티 5장은 뒤집힌 채 대기합니다.</li>' +
        '<li>승률(%)은 어디에도 표시되지 않습니다. 핸드 2장·커뮤니티·배당률만 보고 판단합니다.</li>' +
        '<li><b>공통 배율 (생존 핸드 수 × 단계 계수)</b> — 그 단계에서 살아 있는 핸드 수 K(탈락 핸드 제외 — 1차 미진입 핸드도 K에 포함) × 단계 계수를 소수 둘째 자리까지 내림한 배율이 살아 있는 모든 핸드에 똑같이 붙습니다. 단계 계수는 ' + fmtFactorTable() + '입니다. 예: 어려움 6쌍 1차 ×5.70, 플랍에서 4핸드 생존 시 2차 ×3.11, 턴에서 3핸드 생존 시 3차 ×1.93. 2·3차는 K개에 똑같이 1/K씩 나눠 걸어도 회수율이 계수(0.779·0.646)에 그쳐 양방으로 확정 이익을 낼 수 없습니다. HUD에 <b>공통 배율 ×N.NN (K핸드)</b>가 표시됩니다. K별 예시: ' + fmtOddsExampleTable() + '.</li>' +
        '<li><b>2·3차 추가 베팅 — 1차 진입 핸드만</b> — 2·3차(플랍·턴)에는 <b>1차(프리플랍)에 베팅해 진입한 핸드에만</b> 추가 베팅할 수 있습니다. 1차에 베팅하지 않은 핸드는 살아 있어도(승률 > 0) <b>1차 미진입</b> 뱃지가 붙고 추가 베팅이 막힙니다(생존 핸드 수 K에는 그대로 포함). 해당 카드를 탭하면 하단 비율·올인 버튼이 비활성화되고 <b>1차에 베팅한 핸드만 2·3차 추가 베팅 가능</b> 안내가 뜹니다. 1차에 베팅한 핸드가 0개이거나 모두 탈락하면 베팅 없이 진행 버튼(턴 공개 → / 리버 · 정산 →)으로 바로 넘어갑니다. 1차에 베팅한 핸드가 2·3차에 탈락(승률 0)하면 기존대로 추가 베팅이 막힙니다.</li>' +
        '<li><b>베팅 핸드 한도</b> — 한 판(1·2·3차 전체)에서 서로 다른 핸드 <b>전체의 50% 이하</b>까지만 베팅할 수 있습니다(쉬움 1 · 보통 2 · 어려움 3 · 매우 어려움 4개). 이미 이번 판에 베팅한 핸드에는 추가 베팅할 수 있고, 베팅이 0인 새 핸드는 상한에 도달하면 베팅이 거절됩니다. 상한에 도달한 채 아직 베팅하지 않은 핸드를 고르면 하단 비율·올인 버튼이 비활성화되고 <b>이번 판 최대 N핸드까지 베팅 가능</b> 안내가 뜹니다. 초기화로 그 핸드의 판 베팅 합계가 0이 되면 다른 핸드를 고를 수 있습니다. 상단 HUD에 <b>베팅 핸드 N/M</b>이 표시됩니다.</li>' +
        '<li><b>베팅 버튼</b> — 카드 쌍을 눌러 베팅할 핸드를 고른 뒤(금빛 테두리) 하단 공통 바의 +1% · +10% · +50% · 올인으로 베팅합니다. 금액은 각 단계 베팅 전 칩 기준입니다. 1000칩이면 +1% 10칩, +10% 100칩, +50% 500칩이고 1칩 미만으로 떨어지지 않습니다. +10%는 10번 누르면 전액(100%)이 투자됩니다. 보유 칩이 0이면 비활성. 초기화는 이번 단계에 건 베팅을 되돌립니다. 탈락한 핸드는 선택할 수 없고, 선택한 핸드가 탈락하면 살아 있는 첫 핸드로 자동 이동합니다.</li>' +
        '<li><b>플랍</b> 3장이 열리면 <b>2차 베팅</b> — 남은 카드를 전수 조사해 승률이 0인 핸드는 <b>탈락</b>(선택·베팅 불가, K에서 제외)이 되고, 살아 있는 K개 핸드에는 모두 ×0.779 × K 공통 배율이 붙습니다. 추가 베팅은 <b>1차에 베팅한 핸드만</b> 가능합니다. 이미 건 칩은 1차 배율로 고정.</li>' +
        '<li><b>턴</b> 4장째가 열리면 <b>3차 베팅</b> — 탈락 핸드를 뺀 K개 핸드에는 모두 ×0.646 × K 공통 배율. 추가 베팅은 <b>1차에 베팅한 핸드만</b> 가능하고, 살아 있는 핸드가 1개뿐이면 승부 확정으로 자동 종료됩니다.</li>' +
        '<li><b>올인 쇼다운</b> 베팅으로 보유 칩이 0이 된 상태에서 진행 버튼을 누르면 플랍·턴·리버가 자동으로 이어서 열리고 바로 리버 정산까지 갑니다. 진행 중에는 버튼이 잠깁니다.</li>' +
        '<li><b>승부 확정</b> 플랍·턴에서 살아 있는 핸드가 1개뿐이면 이미 승부가 끝난 상태입니다. 그 핸드는 배율 없이 <b>승리 확정</b>으로 표시되고 추가 베팅이 막히며, 남은 커뮤니티 카드를 자동으로 공개한 뒤 리버 정산으로 넘어갑니다.</li>' +
        '<li><b>리버</b> 정산 — 테이블에 커뮤니티 5장·모든 핸드의 최종 족보·단계별 베팅/배당/회수가 남습니다. 아래 <b>결과 확인</b> 버튼을 눌러야 다음 게임으로, 5번째 게임이면 <b>세트 정산 확인</b> 버튼으로 상환·파산 모달이 뜹니다.</li>' +
        '<li>회수 = Σ(단계별 베팅 × 그 단계의 공통 배율). 이긴 핸드가 여럿이면 똑같이 나눠 갖습니다(스플릿).</li>' +
        '<li><b>5게임 = 1세트</b>. 세트마다 빚을 갚습니다. <b>총 빚 = 1승 최대금액 × max(0.6 × N, 1.2)</b> — 빚 기준액(1승 최대금액, ×0.95 조정 전 기준 1차 배율 N × 시작 칩 1,000) = 쉬움 2,000 · 보통 4,000 · 어려움 6,000 · 매우 어려움 9,000칩, N = 쌍 수(2·4·6·9) → 총 빚 쉬움 2,400 · 보통 9,600 · 어려움 21,600 · 매우 어려움 48,600칩. 세트마다 <b>30%씩</b> 커지게 5세트에 나눕니다 — ' + fmtDebtScheduleTable() + '. 세트가 끝날 때 상환액을 내고, 모자라면 파산. 세트 중간이라도 보유 칩이 0이 되어 다음 게임에 베팅할 수 없으면 리버 결과 확인 후 파산으로 끝납니다. 파산은 마지막 판 결과를 먼저 보고 <b>결과 확인</b>을 누를 때 엔딩으로 전환됩니다(1~3세트 일반 파산 · 4~5세트 막판 파산). 5세트를 넘기면 완주 엔딩. 모든 엔딩 마지막 컷에 <b>다시 도전</b> / <b>첫 화면으로</b> 버튼이 있습니다.</li>' +
        '<li><b>스토리</b> 첫 방문에는 오프닝(4컷)이 자동으로 재생됩니다. 컷은 클릭·탭·Enter·Space·→ 로 다음, <b>← 이전</b> 버튼·← 키·화면 왼쪽 탭·오른쪽으로 스와이프로 이전 컷을 볼 수 있고, 우측 상단 <b>건너뛰기</b>로 바로 지나갈 수 있습니다. 다시 보려면 시작 화면의 <b>프롤로그 스토리 보기</b> 버튼을, 한 번 본 엔딩은 <b>엔딩 도감</b>에서 다시 보세요.</li>' +
        '</ol>' +
        '<button type="button" class="btn ghost big" data-act="close">닫기</button>');
    }

    /* ------------------------------------------------------------ 동작 */
    function doBet(i, amount) {
      var g = S.game;
      if (!g || g.status !== 'playing' || S.showdown || g.decidedEarly) return;
      var paid = amount === -1 ? allIn(g, i) : placeBet(g, i, amount);
      /* v16: 베팅 효과음 — 실제로 칩이 빠졌을 때만. 올인은 묵직한 칩 더미 소리. */
      if (paid > 0) {
        if (amount === -1) AudioFx.allIn();
        else AudioFx.bet(amount);
      }
      renderPlay();
    }

    /* v15: 비율 버튼(+1% · +10% · +50%) — 각 단계 베팅 전 칩(stageStartChips) 기준으로 베팅한다.
     * v17: 하단 공통 베팅 바가 현재 선택된 핸드(g.selectedHandIndex)에 건다. */
    function doRatioBet(i, pct) {
      var g = S.game;
      if (!g || g.status !== 'playing' || S.showdown || g.decidedEarly) return;
      var paid = placeRatioBet(g, i, pct);
      if (paid > 0) AudioFx.bet(pct);
      renderPlay();
    }

    /* v17: 카드/탭 선택 — 탈락한 핸드·승부 확정·진행 중에는 무시한다. */
    function doSelect(i) {
      var g = S.game;
      if (!g || g.status !== 'playing' || S.showdown || g.decidedEarly || g.stage > 3) return;
      if (!selectHand(g, i)) return;
      AudioFx.click();
      renderPlay();
    }

    /* v11: 자동 쇼다운 예약을 끄고 잠금을 푼다. 시작 화면·새 게임으로 갈 때 항상 호출. */
    function cancelShowdown() {
      if (S.showdownTimer) { clearTimeout(S.showdownTimer); S.showdownTimer = null; }
      S.showdown = null;
    }

    /* 한 단계를 공개하고, 리버가 아니면 SHOWDOWN_STEP_MS 뒤 다음 단계를 잇는다. */
    function runShowdownStep() {
      var g = S.game;
      var sh = S.showdown;
      if (!g || !sh) return;
      if (sh.index >= sh.steps.length) { cancelShowdown(); renderPlay(); return; }
      var before = g.revealed;
      var step = advance(g);
      if (!step) { cancelShowdown(); renderPlay(); return; }
      /* v16: 쇼다운 카드 효과음 — 플랍은 착-착-착, 턴·리버는 긴장감 있는 착지음. */
      if (step === 'flop') AudioFx.cards(3);
      else if (step === 'turn') AudioFx.card(true);
      /* v17: 턴에서 승부가 확정되면 배너도 승부 확정 안내로 바꾼다. */
      if (g.decidedEarly) sh.kind = 'decided';
      if (step === 'river') {
        AudioFx.card(true);
        playSettle(g);
        /* 리버 정산 화면에서는 잠금을 풀고 결과 확인 버튼을 기다린다 (v10과 같은 지점).
         * v13: 리버 공개 프레임에 3D 플립·승자 확정 플래시(riverFx)를 넘긴다. */
        S.showdown = null;
        S.showdownTimer = null;
        renderPlay({ revealFrom: g.revealed > before ? before : null, riverFx: true });
        try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
        return;
      }
      sh.phase = step;
      renderPlay({ revealFrom: g.revealed > before ? before : null });
      S.showdownTimer = setTimeout(function () {
        S.showdownTimer = null;
        runShowdownStep();
      }, SHOWDOWN_STEP_MS);
    }

    function startShowdown(steps, kind) {
      cancelShowdown();
      S.showdown = { steps: steps.slice(), index: 0, phase: steps[0], kind: kind || 'showdown' };
      /* v16: 쇼다운 시작 — 은은한 긴장감 스웰. */
      AudioFx.showdownStart();
      runShowdownStep();
    }

    /* v17: 승부 확정(살아 있는 핸드 1개)을 만나면 곧바로 '승부 확정' 배너를 띄우고
     * 남은 커뮤니티 카드(턴 → 리버, 또는 리버)를 SHOWDOWN_STEP_MS 간격으로 자동 공개해
     * 리버 정산 화면으로 이동한다. 방금 공개된 카드(플랍·턴)는 쇼다운 연출로 그린다. */
    function beginDecidedAuto(before) {
      var g = S.game;
      if (!g) return;
      var steps = decidedSteps(g);
      if (!steps || !steps.length) { renderPlay(); return; }
      if (S.showdownTimer) { clearTimeout(S.showdownTimer); S.showdownTimer = null; }
      S.showdown = { steps: steps.slice(), index: 0, phase: steps[0], kind: 'decided' };
      AudioFx.showdownStart();
      renderPlay({ revealFrom: g.revealed > before ? before : null });
      S.showdownTimer = setTimeout(function () {
        S.showdownTimer = null;
        runShowdownStep();
      }, SHOWDOWN_STEP_MS);
    }

    /* 버튼 한 번의 수동 진행 (일반 진행 또는 3차 올인 → 리버). */
    function revealStep() {
      var g = S.game;
      var before = g.revealed;
      var step = advance(g);
      /* v16: 카드 공개 효과음 — 플랍 3장 착-착-착, 턴·리버는 부드러운 착지음, 리버 뒤 정산음. */
      if (step === 'flop') AudioFx.cards(3);
      else if (step === 'turn' || step === 'river') AudioFx.card(false);
      if (step === 'river') playSettle(g);
      /* v17: 플랍·턴 공개 직후 살아 있는 핸드가 1개뿐이면 승부 확정 —
       * 추가 베팅 없이 남은 카드를 자동 공개해 리버 정산으로 이동한다. */
      if (step !== 'river' && g.status === 'playing' && g.decidedEarly) {
        beginDecidedAuto(before);
        return;
      }
      /* 새로 공개된 커뮤니티 카드만 순차 등장(revealFrom). v13: 리버는 플립·승자 플래시 */
      renderPlay({ revealFrom: g.revealed > before ? before : null, riverFx: step === 'river' });
      if (step === 'river') {
        /* 리버 결과는 모달로 덮지 않는다 — 테이블 위 패널에서 천천히 본 뒤
         * 아래 결과 확인 버튼을 눌러야 세트 정산·파산 모달로 넘어간다. */
        try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
      }
    }

    function doAdvance() {
      var g = S.game;
      if (!g || g.status !== 'playing' || g.stage > 3) return;
      /* 쇼다운 자동 공개 중 중복 클릭은 무시한다. */
      if (S.showdown) return;
      /* v17: 승부 확정 상태면 남은 카드를 자동 공개해 리버 정산으로 보낸다. */
      if (g.decidedEarly) {
        var ds = decidedSteps(g);
        if (ds && ds.length) { startShowdown(ds, 'decided'); return; }
      }
      var steps = showdownSteps(g);
      /* v11: 올인 상태에서 1차·2차면 남은 단계를 자동으로 쭉 공개한다.
       * 3차 올인은 다음이 바로 리버라 기존 수동 진행과 같다. */
      if (steps && steps.length > 1) { startShowdown(steps); return; }
      revealStep();
    }

    function doNext() {
      var g = S.game;
      if (!g || g.status !== 'playing' || g.stage !== 4 || S.showdown) return;
      closeModal();
      var r = nextGame(g);
      /* v10/v23: 파산이면 다음 게임을 딜하지 않는다. v23부터는 파산 모달 대신
       * 마지막 판 리버 결과를 본 뒤 '결과 확인'을 누른 이 시점에 파산 엔딩이 이어진다. */
      if (r === 'bankrupt') {
        AudioFx.bankrupt();
        renderPlay();
        playEnding(endingChapterForBankrupt(g.setIndex), g);
        return;
      }
      if (r === 'setcleared') {
        renderPlay();
        if (g.chips < setNeed(g)) {
          AudioFx.bankrupt();
          playEnding(endingChapterForBankrupt(g.setIndex), g);
          return;
        }
        showSettle();
        return;
      }
      if (r === 'next') { AudioFx.click(); renderPlay({ enterHands: true }); }
    }

    function doRepay() {
      var g = S.game;
      if (!g) return;
      var res = repaySet(g);
      if (!res) return;
      if (res.status === 'bankrupt') {
        AudioFx.bankrupt(); closeModal(true); renderPlay();
        playEnding(endingChapterForBankrupt(g.setIndex), g);
        return;
      }
      /* v24: 5세트 상환 완료 → 기록 저장 후 완주 엔딩(6컷, MIT 블랙잭 연결 후일담) */
      if (res.status === 'cleared') {
        AudioFx.cleared(); closeModal(true); renderPlay();
        addRecord(g.chips, g.difficulty);
        playEnding('cleared', g);
        return;
      }
      /* v16: 세트 상환 성공 — 짧은 상행 징글. */
      AudioFx.setRepaid();
      closeModal();
      renderPlay({ enterHands: true });
    }

    function askQuit() {
      openModal('<p class="m-kicker">확인</p><h2 class="m-title">테이블에서 나갈까요?</h2>' +
        '<p class="m-note">이번 판은 기록되지 않습니다.</p>' +
        '<div class="m-row">' +
        '<button type="button" class="btn ghost" data-act="close">계속하기</button>' +
        '<button type="button" class="btn danger" data-act="quit-yes">나가기</button>' +
        '</div>');
    }

    /* ------------------------------------------------------------ 이벤트 */
    view.addEventListener('click', function (e) {
      /* v16: 첫 사용자 조작에서 AudioContext.resume() + BGM 페이드인 시작. */
      AudioFx.unlock();
      var snd = e.target.closest('[data-sound-toggle]');
      if (snd) { toggleSound(); return; }
      var colorBtn = e.target.closest('[data-colors-set]');
      if (colorBtn) { changeColorMode(colorBtn.getAttribute('data-colors-set')); AudioFx.click(); return; }
      /* v17: 핸드 카드를 누르면 베팅할 핸드를 선택한다(이전의 +1% 베팅 아님). */
      var hand = e.target.closest('.hand[data-i]');
      if (hand) { doSelect(Number(hand.getAttribute('data-i'))); return; }
      var act = e.target.closest('[data-act]');
      if (act) {
        var a = act.getAttribute('data-act');
        if (a === 'start') {
          AudioFx.click();
          cancelShowdown();
          S.game = createGame({ difficulty: S.difficulty });
          renderPlay({ enterHands: true });
          return;
        }
        if (a === 'diff') S.difficulty = act.getAttribute('data-diff');
        if (a === 'story') { AudioFx.click(); openStory('opening', null); return; }
        if (a === 'endings') { AudioFx.click(); openEndingsModal(); return; }
        if (a === 'restart') { AudioFx.click(); closeModal(); renderStart(); }      }
      var diff = e.target.closest('[data-diff]');
      if (diff) { AudioFx.click(); S.difficulty = diff.getAttribute('data-diff'); renderStart(); }
    });

    hud.addEventListener('click', function (e) {
      AudioFx.unlock();
      var snd = e.target.closest('[data-sound-toggle]');
      if (snd) { toggleSound(); return; }
      var colorBtn = e.target.closest('[data-colors-set]');
      if (colorBtn) { changeColorMode(colorBtn.getAttribute('data-colors-set')); AudioFx.click(); return; }
      var act = e.target.closest('[data-act]');
      if (!act) return;
      var a = act.getAttribute('data-act');
      if (a === 'help') { AudioFx.click(); showHelp(); }
      if (a === 'quit') { AudioFx.click(); askQuit(); }
    });

    bar.addEventListener('click', function (e) {
      AudioFx.unlock();
      /* v17: 하단 공통 베팅 바 — 선택된 핸드(g.selectedHandIndex)에 베팅한다. */
      var pctBtn = e.target.closest('[data-pct]');
      if (pctBtn) {
        doRatioBet(S.game ? S.game.selectedHandIndex : 0, Number(pctBtn.getAttribute('data-pct')));
        return;
      }
      var betBtn = e.target.closest('[data-bet]');
      if (betBtn) {
        doBet(S.game ? S.game.selectedHandIndex : 0, Number(betBtn.getAttribute('data-bet')));
        return;
      }
      var act = e.target.closest('[data-act]');
      if (!act) return;
      var a = act.getAttribute('data-act');
      if (a === 'advance') doAdvance();
      if (a === 'clear') {
        if (S.showdown || !S.game || S.game.decidedEarly) return;
        AudioFx.click(); clearStageBets(S.game); renderPlay();
      }
      if (a === 'next') { AudioFx.click(); doNext(); }
      if (a === 'restart') { AudioFx.click(); renderStart(); }
    });

    modal.addEventListener('click', function (e) {
      AudioFx.unlock();
      /* v24: 엔딩 도감 — 해금된 엔딩만 다시 보기, 잠긴 엔딩은 무시한다. */
      var ec = e.target.closest('[data-ending]');
      if (ec) {
        var eid = ec.getAttribute('data-ending');
        if (eid === 'opening') { AudioFx.click(); openStoryReplay('opening'); return; }
        var unlocked = loadUnlockedEndings();
        if (unlocked.indexOf(eid) < 0) return;
        var def = endingDef(eid);
        if (!def) return;
        AudioFx.click();
        openStoryReplay(def.chapter);
        return;
      }
      var act = e.target.closest('[data-act]');
      if (!act) return;
      var a = act.getAttribute('data-act');
      if (a === 'next') { AudioFx.click(); doNext(); }
      else if (a === 'repay') doRepay();
      else if (a === 'restart') { AudioFx.click(); closeModal(); renderStart(); }
      else if (a === 'close') { AudioFx.click(); closeModal(); }
      else if (a === 'quit-yes') { AudioFx.click(); closeModal(); renderStart(); }
    });

    /* v23/v24: 스토리 컷신 — 버튼은 각자 동작하고, 씬 왼쪽 30%는 이전 컷 · 나머지는 다음 컷.
     * (좌표 없는 합성 클릭(element.click())은 다음 컷으로 본다.) */
    var STORY_PREV_ZONE = 0.30;
    storyRoot.addEventListener('click', function (e) {
      AudioFx.unlock();
      if (Story.swipeAt && Date.now() - Story.swipeAt < 450) { Story.swipeAt = 0; return; }
      var el = e.target.closest('[data-story]');
      if (el) {
        if (el.disabled) return;
        var a = el.getAttribute('data-story');
        if (a === 'skip') { storySkip(); return; }
        if (a === 'next') { storyNext(); return; }
        if (a === 'prev') { storyPrev(); return; }
        if (a === 'retry') { AudioFx.click(); storyRetry(); return; }
        if (a === 'home') { AudioFx.click(); storyHome(); return; }
        if (a === 'back') { AudioFx.click(); storyBackToList(); return; }
        return;
      }
      if (e.target.closest('a')) return;   /* MIT 블랙잭 링크 */
      var hasPoint = typeof e.clientX === 'number' && (e.clientX !== 0 || e.clientY !== 0);
      if (hasPoint) {
        var w = storyRoot.clientWidth || window.innerWidth || 0;
        if (w > 0 && e.clientX < w * STORY_PREV_ZONE) {
          if (Story.index > 0) storyPrev();   /* 첫 컷 왼쪽 탭은 무시 */
          return;
        }
      }
      storyNext();
    });

    /* v24: 모바일 스와이프 — 오른쪽으로 밀면 이전 컷, 왼쪽으로 밀면 다음 컷. */
    var storyTouch = null;
    storyRoot.addEventListener('touchstart', function (e) {
      if (!e.touches || e.touches.length !== 1) { storyTouch = null; return; }
      storyTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }, { passive: true });
    storyRoot.addEventListener('touchend', function (e) {
      if (!storyTouch || !e.changedTouches || !e.changedTouches.length) { storyTouch = null; return; }
      var t = e.changedTouches[0];
      var dx = t.clientX - storyTouch.x, dy = t.clientY - storyTouch.y;
      storyTouch = null;
      if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        Story.swipeAt = Date.now();
        if (dx > 0) storyPrev(); else storyNext();
      }
    }, { passive: true });

    /* v24: ← 이전 컷 · →/Enter/Space 다음 컷 · Esc 건너뛰기 */
    document.addEventListener('keydown', function (e) {
      if (!Story.open) return;
      if (e.key === 'Escape') { e.preventDefault(); storySkip(); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); storyPrev(); return; }
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar' || e.key === 'ArrowRight') {
        if (e.key !== 'ArrowRight') {
          var tag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : '';
          if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT') return;   /* 포커스된 버튼은 기본 동작에 맡긴다 */
        }
        e.preventDefault();
        storyNext();
      }
    });

    renderStart();
    /* v23: 첫 방문이면 오프닝 스토리를 자동으로 보여 준다. 한 번 본 뒤에는 스토리 버튼으로만 재생. */
    if (!loadStorySeen()) openStory('opening', null);
  }

  var api = {
    SETS: SETS,
    GAMES_PER_SET: GAMES_PER_SET,
    START_CHIPS: START_CHIPS,
    DIFFICULTIES: DIFFICULTIES,
    DIFFICULTY_KEYS: DIFFICULTY_KEYS,
    STAGES: STAGES,
    PAYOUT_SCALE: PAYOUT_SCALE,
    BASE_STAGE_FACTOR: BASE_STAGE_FACTOR,
    STAGE_FACTOR: STAGE_FACTOR,
    STAGE_FACTOR_BP: STAGE_FACTOR_BP,
    REPAY_GROWTH: REPAY_GROWTH,
    TOTAL_DEBT_RATIO: TOTAL_DEBT_RATIO,
    TOTAL_DEBT_MIN_MULT: TOTAL_DEBT_MIN_MULT,
    PREFLOP_SAMPLES: PREFLOP_SAMPLES,
    MAX_EXACT: MAX_EXACT,
    SHOWDOWN_STEP_MS: SHOWDOWN_STEP_MS,
    BET_RATIOS: BET_RATIOS,
    COLOR_MODE_KEY: COLOR_MODE_KEY,
    COLOR_MODES: COLOR_MODES,
    SUIT_KEYS: SUIT_KEYS,
    SUIT_CLASSES: SUIT_CLASSES,

    mulberry32: mulberry32,
    hashSeed: hashSeed,
    newDeck: newDeck,
    shuffle: shuffle,
    cardText: cardText,
    cardCode: cardCode,
    cardRank: cardRank,
    cardSuit: cardSuit,

    normalizeColorMode: normalizeColorMode,
    getColorMode: getColorMode,
    setColorMode: setColorMode,
    loadColorMode: loadColorMode,
    saveColorMode: saveColorMode,
    colorModeDesc: colorModeDesc,
    colorToggleHtml: colorToggleHtml,

    /* v16: 사운드 설정·효과음 API */
    SOUND_KEY: SOUND_KEY,
    SOUND_MODES: SOUND_MODES,
    BGM_SRC: BGM_SRC,
    BGM_VOLUME: BGM_VOLUME,
    normalizeSoundMode: normalizeSoundMode,
    getSoundMode: getSoundMode,
    setSoundMode: setSoundMode,
    loadSoundMode: loadSoundMode,
    saveSoundMode: saveSoundMode,
    soundModeDesc: soundModeDesc,
    soundIconSvg: soundIconSvg,
    soundToggleHtml: soundToggleHtml,
    sfx: AudioFx,

    evaluate: evaluate,
    catOf: catOf,
    handLabel: handLabel,
    handLabelFull: handLabelFull,
    CAT_NAMES: CAT_NAMES,
    winProbs: winProbs,
    nCk: nCk,

    stageOdds: stageOdds,
    oddsTableForK: oddsTableForK,
    fmtFactorTable: fmtFactorTable,
    fmtOddsExampleTable: fmtOddsExampleTable,
    fmtDebtTable: fmtDebtTable,
    fmtDebtScheduleTable: fmtDebtScheduleTable,
    repaymentForSet: repaymentForSet,
    repaymentSchedule: repaymentSchedule,
    totalDebt: totalDebt,
    maxOneWin: maxOneWin,
    targetTotalDebt: targetTotalDebt,
    repayBaseFor: repayBaseFor,
    geomSum: geomSum,
    configure: configure,

    /* v23: 이름·스토리 컷신 */
    TITLE: TITLE,
    TAGLINE: TAGLINE,
    STORY: STORY,
    STORY_SEEN_KEY: STORY_SEEN_KEY,
    STORY_MIT_URL: STORY_MIT_URL,
    storyChapter: storyChapter,
    endingChapterForBankrupt: endingChapterForBankrupt,
    loadStorySeen: loadStorySeen,
    saveStorySeen: saveStorySeen,
    storyArtHtml: storyArtHtml,
    storySceneHtml: storySceneHtml,

    /* v24: 엔딩 도감 */
    ENDINGS_KEY: ENDINGS_KEY,
    ENDING_IDS: ENDING_IDS,
    ENDING_DEFS: ENDING_DEFS,
    PROLOGUE_DEF: PROLOGUE_DEF,
    endingIdForChapter: endingIdForChapter,
    endingDef: endingDef,
    normalizeUnlocked: normalizeUnlocked,
    loadUnlockedEndings: loadUnlockedEndings,
    saveUnlockedEndings: saveUnlockedEndings,
    unlockEnding: unlockEnding,
    endingCountText: endingCountText,
    endingsModalHtml: endingsModalHtml,

    maxBetHands: maxBetHands,
    betHandCount: betHandCount,
    canBetHand: canBetHand,
    stage1Entered: stage1Entered,
    stage1HandCount: stage1HandCount,
    bettableHandCount: bettableHandCount,

    createGame: createGame,
    deal: deal,
    placeBet: placeBet,
    allIn: allIn,
    ratioBetAmount: ratioBetAmount,
    placeRatioBet: placeRatioBet,
    clearStageBets: clearStageBets,
    advance: advance,
    showdownSteps: showdownSteps,
    decidedSteps: decidedSteps,
    isDecided: isDecided,
    handSelectable: handSelectable,
    selectHand: selectHand,
    refresh: updateStage,
    nextGame: nextGame,
    repaySet: repaySet,
    stageNeed: setNeed,
    totalStake: totalStake,
    stageStake: stageStake,
    snapshot: snapshot,

    /* 화면 조각(순수 함수) — 테스트에서 렌더 결과를 직접 검사한다. */
    render: {
      hud: hudHtml,
      colorToggle: colorToggleHtml,
      soundToggle: soundToggleHtml,
      board: boardHtml,
      hand: handHtml,
      hands: handsHtml,
      bar: barHtml,
      result: resultHtml,
      play: playHtml,
      settle: settleHtml,
      bankrupt: bankruptHtml,
      showdownBanner: showdownBannerHtml,
      stageReturns: stageReturns,
      storyScene: storySceneHtml,
      storyArt: storyArtHtml
    },
    fmt: fmt,
    esc: esc,

    boot: boot
  };

  return api;
});
