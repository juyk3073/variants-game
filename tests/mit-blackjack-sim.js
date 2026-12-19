/* MIT BLACKJACK — 4 · 6 · 8덱 난이도 검증 시뮬레이터
 * 실행: node tests/mit-blackjack-sim.js [판수] [시드]
 *
 *  · 규칙: S17 · DAS · 늦은 항복 · 블랙잭 3:2 · 컷 카드 75%
 *  · 플레이: Hi-Lo + 트루 카운트 기반 베팅 스프레드 (1·2·4·8유닛)
 *  · 측정: 기본전략 하우스 엣지, 라운드 시작 트루 카운트 분포, 고카운트 빈도, 스프레드 기대값
 *  · 판수가 커도 메모리를 쓰지 않도록 누적 통계로 계산한다.
 */
'use strict';

var path = require('path');
var MITB = require(path.join(__dirname, '..', 'docs', 'mit-blackjack', 'engine.js'));

var DEFAULT_SPREAD = function (tc) {
  if (tc <= 1) return 1;
  if (tc === 2) return 2;
  if (tc === 3) return 4;
  return 8;
};

function chooseAction(r) {
  var h = r.currentHand();
  var acts = r.availableActions();
  var hv = MITB.handValue(h.cards);
  var a = MITB.basicStrategy(h.cards, r.upValue, {
    canDouble: acts.indexOf('double') >= 0,
    canSplit: acts.indexOf('split') >= 0,
    canSurrender: acts.indexOf('surrender') >= 0
  });
  if (acts.indexOf(a) < 0) a = hv.total >= 12 ? 'stand' : 'hit';
  if (acts.indexOf(a) < 0) a = 'hit';
  return a;
}

/* 한 판을 기본전략으로 끝까지 플레이한다 */
function playRound(shoe, betUnits, tc) {
  var r = new MITB.Round({ shoe: shoe, bet: betUnits });
  var guard = 0;
  while (r.phase !== 'settled') {
    if (guard++ > 60) throw new Error('round stalled at ' + r.phase);
    if (r.phase === 'insurance') { r.takeInsurance(tc >= 3); continue; }
    if (r.phase === 'play') { r.act(chooseAction(r)); continue; }
  }
  return r;
}

function run(decks, hands, seed, spreadFn) {
  spreadFn = spreadFn || DEFAULT_SPREAD;
  var rng = MITB.makeRng(seed);
  var shoe = new MITB.Shoe(decks, { rng: rng, penetration: 0.75 });

  var n = 0, sTC = 0, sTC2 = 0, n2 = 0, n3 = 0, n4 = 0, nNeg = 0;
  var sUnit = 0, sUnit2 = 0, sSpread = 0, sSpread2 = 0, sBet = 0;
  var bj = 0, dBJ = 0, splits = 0, doubles = 0, surrenders = 0, insurance = 0;
  var shuffled = 0, rInShoe = 0, sHandsPerShoe = 0, shoesDone = 0;

  for (var i = 0; i < hands; i++) {
    if (shoe.cutReached()) {
      shoe.build(); shuffled++;
      sHandsPerShoe += rInShoe; shoesDone++;
      rInShoe = 0;
    }
    var tc = shoe.trueCount();
    var bet = spreadFn(tc);
    var r = playRound(shoe, bet, tc);

    n++; sTC += tc; sTC2 += tc * tc;
    if (tc >= 2) n2++; if (tc >= 3) n3++; if (tc >= 4) n4++; if (tc <= -1) nNeg++;
    var u = r.net / r.baseBet;
    sUnit += u; sUnit2 += u * u;
    sSpread += r.net; sSpread2 += r.net * r.net;
    sBet += bet;
    if (r.hands[0].blackjack) bj++;
    if (r.dealerBJ) dBJ++;
    if (r.splitCount) splits++;
    for (var k = 0; k < r.hands.length; k++) {
      if (r.hands[k].doubled) { doubles++; break; }
    }
    for (var m = 0; m < r.hands.length; m++) {
      if (r.hands[m].surrendered) { surrenders++; break; }
    }
    if (r.insuranceBet) insurance++;
    rInShoe++;
  }
  sHandsPerShoe += rInShoe; shoesDone++;

  function sdOf(s, s2) {
    var mean = s / n;
    var varr = (s2 - n * mean * mean) / (n - 1);
    return Math.sqrt(Math.max(0, varr));
  }
  var sdUnit = sdOf(sUnit, sUnit2);
  var sdSpread = sdOf(sSpread, sSpread2);
  var meanUnit = sUnit / n;
  var meanSpread = sSpread / n;

  return {
    decks: decks,
    hands: n,
    shuffles: shuffled,
    handsPerShoe: sHandsPerShoe / shoesDone,
    tcMean: sTC / n,
    tcSd: sdOf(sTC, sTC2),
    tc2: (n2 / n) * 100,
    tc3: (n3 / n) * 100,
    tc4: (n4 / n) * 100,
    tcNeg1: (nNeg / n) * 100,
    edge: -meanUnit * 100,
    edgeSE: (sdUnit / Math.sqrt(n)) * 100,
    spreadEV: meanSpread * 100,
    spreadSE: (sdSpread / Math.sqrt(n)) * 100,
    avgBet: sBet / n,
    bjRate: (bj / n) * 100,
    dealerBJRate: (dBJ / n) * 100,
    splitRate: (splits / n) * 100,
    doubleRate: (doubles / n) * 100,
    surrenderRate: (surrenders / n) * 100,
    insuranceRate: (insurance / n) * 100
  };
}

function fixed2(x) { return (Math.round(x * 100) / 100).toFixed(2); }

function report(rows) {
  console.log('');
  console.log('덱    판수        기본전략 하우스 엣지     TC평균  TC표준편차   TC≥+2    TC≥+3    TC≥+4    평균베팅  100판 기대(스프레드)');
  rows.forEach(function (r) {
    console.log(
      String(r.decks) + '덱 ' +
      String(r.hands).padStart(9) + '   ' +
      ('-' + fixed2(r.edge) + '% ±' + fixed2(r.edgeSE * 1.96)).padStart(10) + '      ' +
      fixed2(r.tcMean).padStart(6) + '   ' +
      fixed2(r.tcSd).padStart(6) + '    ' +
      (fixed2(r.tc2) + '%').padStart(7) + ' ' +
      (fixed2(r.tc3) + '%').padStart(7) + ' ' +
      (fixed2(r.tc4) + '%').padStart(7) + '   ' +
      fixed2(r.avgBet).padStart(5) + '   ' +
      (fixed2(r.spreadEV) + ' ±' + fixed2(r.spreadSE * 1.96)).padStart(12) + ' 유닛'
    );
  });
  console.log('');
  console.log('슈당 판수: ' + rows.map(function (r) { return r.decks + '덱 ' + fixed2(r.handsPerShoe) + '판'; }).join(' · '));
  console.log('블랙잭 ' + fixed2(rows[0].bjRate) + '% · 딜러 BJ ' + fixed2(rows[0].dealerBJRate) + '% · 스플릿 ' + fixed2(rows[0].splitRate) +
    '% · 더블 ' + fixed2(rows[0].doubleRate) + '% · 항복 ' + fixed2(rows[0].surrenderRate) + '%');
}

module.exports = { run: run, DEFAULT_SPREAD: DEFAULT_SPREAD, playRound: playRound, chooseAction: chooseAction };

if (require.main === module) {
  var hands = parseInt(process.argv[2], 10) || 5000000;
  var seed = parseInt(process.argv[3], 10) || 19940129;
  var rows = [4, 6, 8].map(function (d) { return run(d, hands, seed + d); });
  report(rows);
  var out = path.join(__dirname, 'mit-blackjack-sim-result.json');
  require('fs').writeFileSync(out, JSON.stringify({ hands: hands, seed: seed, rows: rows }, null, 2));
  console.log('결과 저장: ' + out);
}
