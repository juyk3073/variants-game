/* ============================================================================
   안개 체스 (Fog of War Chess)
   - 엔진부는 DOM 없이 순수 함수로 동작합니다(Node/브라우저 공용, 테스트 가능).
   - UI부는 document가 있을 때만 실행됩니다.
   ============================================================================ */

/* ============================== 1. ENGINE ============================== */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FogChess = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var WHITE = "w";
  var BLACK = "b";
  var START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

  var KNIGHT_DELTAS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  var KING_DELTAS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  var DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  var ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  var PROMOS = ["Q", "R", "B", "N"];

  function inside(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }
  function colorOf(p) { return p ? p[0] : null; }
  function typeOf(p) { return p ? p[1] : null; }
  function opponent(c) { return c === WHITE ? BLACK : WHITE; }
  function pawnDir(c) { return c === WHITE ? -1 : 1; }
  function sq(r, c) { return { r: r, c: c }; }
  function sameSq(a, b) { return !!a && !!b && a.r === b.r && a.c === b.c; }
  function squareName(r, c) { return FILES_CHARS[c] + (8 - r); }
  var FILES_CHARS = "abcdefgh";

  /* ---------- FEN ---------- */
  function fromFen(fen) {
    var parts = String(fen).trim().split(/\s+/);
    var rows = parts[0].split("/");
    var board = rows.map(function (row) {
      var out = [];
      for (var i = 0; i < row.length; i++) {
        var ch = row[i];
        if (ch >= "1" && ch <= "8") {
          for (var k = 0; k < Number(ch); k++) out.push(null);
        } else {
          var upper = ch.toUpperCase();
          out.push((ch === upper ? WHITE : BLACK) + upper);
        }
      }
      return out;
    });
    var castStr = parts[2] || "-";
    return {
      board: board,
      turn: parts[1] === "b" ? BLACK : WHITE,
      castling: {
        wK: castStr.indexOf("K") >= 0,
        wQ: castStr.indexOf("Q") >= 0,
        bK: castStr.indexOf("k") >= 0,
        bQ: castStr.indexOf("q") >= 0
      },
      ep: (parts[3] && parts[3] !== "-")
        ? { r: 8 - Number(parts[3][1]), c: FILES_CHARS.indexOf(parts[3][0]) }
        : null,
      halfmove: Number(parts[4] || 0),
      fullmove: Number(parts[5] || 1)
    };
  }

  function toFen(s) {
    var rows = [];
    for (var r = 0; r < 8; r++) {
      var row = "", empty = 0;
      for (var c = 0; c < 8; c++) {
        var p = s.board[r][c];
        if (!p) { empty++; continue; }
        if (empty) { row += empty; empty = 0; }
        row += colorOf(p) === WHITE ? typeOf(p) : typeOf(p).toLowerCase();
      }
      if (empty) row += empty;
      rows.push(row);
    }
    var cast = (s.castling.wK ? "K" : "") + (s.castling.wQ ? "Q" : "") +
               (s.castling.bK ? "k" : "") + (s.castling.bQ ? "q" : "");
    var ep = s.ep ? FILES_CHARS[s.ep.c] + (8 - s.ep.r) : "-";
    return rows.join("/") + " " + s.turn + " " + (cast || "-") + " " + ep + " " +
           s.halfmove + " " + s.fullmove;
  }

  function initialState() { return fromFen(START_FEN); }

  function clone(s) {
    return {
      board: s.board.map(function (row) { return row.slice(); }),
      turn: s.turn,
      castling: { wK: !!s.castling.wK, wQ: !!s.castling.wQ, bK: !!s.castling.bK, bQ: !!s.castling.bQ },
      ep: s.ep ? { r: s.ep.r, c: s.ep.c } : null,
      halfmove: s.halfmove | 0,
      fullmove: s.fullmove | 0
    };
  }

  /* ---------- 공격 판정 ---------- */
  function isAttacked(s, r, c, by) {
    var b = s.board, i, d, nr, nc, p;
    if (by !== WHITE && by !== BLACK) return false;

    // 폰 (by 색의 폰은 자기 진행 방향 대각선을 공격)
    d = pawnDir(by);
    var pr = r - d;
    if (inside(pr, c - 1) && b[pr][c - 1] === by + "P") return true;
    if (inside(pr, c + 1) && b[pr][c + 1] === by + "P") return true;

    // 나이트
    for (i = 0; i < KNIGHT_DELTAS.length; i++) {
      nr = r + KNIGHT_DELTAS[i][0]; nc = c + KNIGHT_DELTAS[i][1];
      if (inside(nr, nc) && b[nr][nc] === by + "N") return true;
    }

    // 킹
    for (i = 0; i < KING_DELTAS.length; i++) {
      nr = r + KING_DELTAS[i][0]; nc = c + KING_DELTAS[i][1];
      if (inside(nr, nc) && b[nr][nc] === by + "K") return true;
    }

    // 비숍/퀸 (대각)
    for (i = 0; i < DIAG.length; i++) {
      nr = r + DIAG[i][0]; nc = c + DIAG[i][1];
      while (inside(nr, nc)) {
        p = b[nr][nc];
        if (p) {
          if (p === by + "B" || p === by + "Q") return true;
          break;
        }
        nr += DIAG[i][0]; nc += DIAG[i][1];
      }
    }

    // 룩/퀸 (직선)
    for (i = 0; i < ORTHO.length; i++) {
      nr = r + ORTHO[i][0]; nc = c + ORTHO[i][1];
      while (inside(nr, nc)) {
        p = b[nr][nc];
        if (p) {
          if (p === by + "R" || p === by + "Q") return true;
          break;
        }
        nr += ORTHO[i][0]; nc += ORTHO[i][1];
      }
    }
    return false;
  }

  /* 공격하고 있는 기물들의 좌표 목록 */
  function attackers(s, r, c, by) {
    var b = s.board, list = [], i, d, nr, nc, p;
    if (by !== WHITE && by !== BLACK) return list;

    d = pawnDir(by);
    var pr = r - d;
    if (inside(pr, c - 1) && b[pr][c - 1] === by + "P") list.push(sq(pr, c - 1));
    if (inside(pr, c + 1) && b[pr][c + 1] === by + "P") list.push(sq(pr, c + 1));

    for (i = 0; i < KNIGHT_DELTAS.length; i++) {
      nr = r + KNIGHT_DELTAS[i][0]; nc = c + KNIGHT_DELTAS[i][1];
      if (inside(nr, nc) && b[nr][nc] === by + "N") list.push(sq(nr, nc));
    }
    for (i = 0; i < KING_DELTAS.length; i++) {
      nr = r + KING_DELTAS[i][0]; nc = c + KING_DELTAS[i][1];
      if (inside(nr, nc) && b[nr][nc] === by + "K") list.push(sq(nr, nc));
    }
    for (i = 0; i < DIAG.length; i++) {
      nr = r + DIAG[i][0]; nc = c + DIAG[i][1];
      while (inside(nr, nc)) {
        p = b[nr][nc];
        if (p) {
          if (p === by + "B" || p === by + "Q") list.push(sq(nr, nc));
          break;
        }
        nr += DIAG[i][0]; nc += DIAG[i][1];
      }
    }
    for (i = 0; i < ORTHO.length; i++) {
      nr = r + ORTHO[i][0]; nc = c + ORTHO[i][1];
      while (inside(nr, nc)) {
        p = b[nr][nc];
        if (p) {
          if (p === by + "R" || p === by + "Q") list.push(sq(nr, nc));
          break;
        }
        nr += ORTHO[i][0]; nc += ORTHO[i][1];
      }
    }
    return list;
  }

  /* ---------- 수 생성 ---------- */
  function mk(s, fr, fc, tr, tc, extra) {
    var m = {
      from: sq(fr, fc),
      to: sq(tr, tc),
      piece: s.board[fr][fc],
      captured: s.board[tr][tc] || null,
      promo: null,
      castle: null,
      ep: false,
      double: false
    };
    if (extra) {
      for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) m[k] = extra[k];
    }
    return m;
  }

  function pushPawn(s, fr, fc, tr, tc, color, lastRow, moves) {
    if (tr === lastRow) {
      for (var i = 0; i < PROMOS.length; i++) {
        moves.push(mk(s, fr, fc, tr, tc, { promo: PROMOS[i] }));
      }
    } else {
      moves.push(mk(s, fr, fc, tr, tc));
    }
  }

  function genPawn(s, r, c, color, moves) {
    var b = s.board;
    var dir = pawnDir(color);
    var startRow = color === WHITE ? 6 : 1;
    var lastRow = color === WHITE ? 0 : 7;
    var r1 = r + dir;

    if (inside(r1, c) && !b[r1][c]) {
      pushPawn(s, r, c, r1, c, color, lastRow, moves);
      var r2 = r + 2 * dir;
      if (r === startRow && inside(r2, c) && !b[r2][c]) {
        moves.push(mk(s, r, c, r2, c, { double: true }));
      }
    }

    for (var k = -1; k <= 1; k += 2) {
      var nc = c + k;
      if (!inside(r1, nc)) continue;
      var target = b[r1][nc];
      if (target && colorOf(target) !== color) {
        pushPawn(s, r, c, r1, nc, color, lastRow, moves);
      } else if (!target && s.ep && s.ep.r === r1 && s.ep.c === nc) {
        moves.push(mk(s, r, c, r1, nc, { ep: true, captured: opponent(color) + "P" }));
      }
    }
  }

  function genCastle(s, r, c, color, moves) {
    var homeRow = color === WHITE ? 7 : 0;
    if (r !== homeRow || c !== 4) return;
    var b = s.board;
    if (b[homeRow][4] !== color + "K") return;

    var enemy = opponent(color);
    var kSide = color === WHITE ? s.castling.wK : s.castling.bK;
    var qSide = color === WHITE ? s.castling.wQ : s.castling.bQ;

    if (kSide && !b[homeRow][5] && !b[homeRow][6] && b[homeRow][7] === color + "R") {
      if (!isAttacked(s, homeRow, 4, enemy) && !isAttacked(s, homeRow, 5, enemy)) {
        moves.push(mk(s, homeRow, 4, homeRow, 6, { castle: "K" }));
      }
    }
    if (qSide && !b[homeRow][3] && !b[homeRow][2] && !b[homeRow][1] && b[homeRow][0] === color + "R") {
      if (!isAttacked(s, homeRow, 4, enemy) && !isAttacked(s, homeRow, 3, enemy)) {
        moves.push(mk(s, homeRow, 4, homeRow, 2, { castle: "Q" }));
      }
    }
  }

  function pseudoMoves(s, color) {
    var b = s.board, moves = [], r, c, i, p, t, nr, nc, q, dirs;

    for (r = 0; r < 8; r++) {
      for (c = 0; c < 8; c++) {
        p = b[r][c];
        if (!p || colorOf(p) !== color) continue;
        t = typeOf(p);

        if (t === "P") {
          genPawn(s, r, c, color, moves);
        } else if (t === "N") {
          for (i = 0; i < KNIGHT_DELTAS.length; i++) {
            nr = r + KNIGHT_DELTAS[i][0]; nc = c + KNIGHT_DELTAS[i][1];
            if (!inside(nr, nc)) continue;
            q = b[nr][nc];
            if (q && colorOf(q) === color) continue;
            moves.push(mk(s, r, c, nr, nc));
          }
        } else if (t === "K") {
          for (i = 0; i < KING_DELTAS.length; i++) {
            nr = r + KING_DELTAS[i][0]; nc = c + KING_DELTAS[i][1];
            if (!inside(nr, nc)) continue;
            q = b[nr][nc];
            if (q && colorOf(q) === color) continue;
            moves.push(mk(s, r, c, nr, nc));
          }
          genCastle(s, r, c, color, moves);
        } else if (t === "B" || t === "R" || t === "Q") {
          dirs = t === "B" ? DIAG : (t === "R" ? ORTHO : DIAG.concat(ORTHO));
          for (i = 0; i < dirs.length; i++) {
            nr = r + dirs[i][0]; nc = c + dirs[i][1];
            while (inside(nr, nc)) {
              q = b[nr][nc];
              if (q) {
                if (colorOf(q) !== color) moves.push(mk(s, r, c, nr, nc));
                break;
              }
              moves.push(mk(s, r, c, nr, nc));
              nr += dirs[i][0]; nc += dirs[i][1];
            }
          }
        }
      }
    }
    return moves;
  }

  /* ---------- 수 적용 ---------- */
  function applyMove(s, m) {
    var n = clone(s);
    var b = n.board;
    var fr = m.from.r, fc = m.from.c, tr = m.to.r, tc = m.to.c;
    var piece = b[fr][fc];
    if (!piece) return n;

    var color = colorOf(piece);
    var captured = m.ep ? b[fr][tc] : b[tr][tc];

    b[fr][fc] = null;
    if (m.ep) b[fr][tc] = null;

    var placed = piece;
    if (typeOf(piece) === "P" && (tr === 0 || tr === 7)) {
      placed = color + (m.promo || "Q");
    }
    b[tr][tc] = placed;

    if (m.castle === "K") {
      b[tr][5] = b[tr][7];
      b[tr][7] = null;
    } else if (m.castle === "Q") {
      b[tr][3] = b[tr][0];
      b[tr][0] = null;
    }

    if (typeOf(piece) === "K") {
      if (color === WHITE) { n.castling.wK = false; n.castling.wQ = false; }
      else { n.castling.bK = false; n.castling.bQ = false; }
    }
    function clearRookRight(rr, cc) {
      if (rr === 7 && cc === 0) n.castling.wQ = false;
      else if (rr === 7 && cc === 7) n.castling.wK = false;
      else if (rr === 0 && cc === 0) n.castling.bQ = false;
      else if (rr === 0 && cc === 7) n.castling.bK = false;
    }
    if (typeOf(piece) === "R") clearRookRight(fr, fc);
    if (captured && typeOf(captured) === "R") clearRookRight(m.ep ? fr : tr, tc);

    n.ep = null;
    if (typeOf(piece) === "P" && Math.abs(tr - fr) === 2) {
      n.ep = { r: (fr + tr) / 2, c: fc };
    }

    n.halfmove = (typeOf(piece) === "P" || captured) ? 0 : s.halfmove + 1;
    n.turn = opponent(color);
    n.fullmove = color === BLACK ? s.fullmove + 1 : s.fullmove;
    return n;
  }

  function findKing(board, color) {
    var target = color + "K";
    for (var r = 0; r < 8; r++) {
      for (var c = 0; c < 8; c++) {
        if (board[r][c] === target) return sq(r, c);
      }
    }
    return null;
  }

  function inCheck(s, color) {
    var k = findKing(s.board, color);
    if (!k) return false;
    return isAttacked(s, k.r, k.c, opponent(color));
  }

  function legalMoves(s, color) {
    color = color || s.turn;
    var pseudo = pseudoMoves(s, color);
    var out = [];
    var enemy = opponent(color);
    for (var i = 0; i < pseudo.length; i++) {
      var n = applyMove(s, pseudo[i]);
      var k = findKing(n.board, color);
      if (!k || !isAttacked(n, k.r, k.c, enemy)) out.push(pseudo[i]);
    }
    return out;
  }

  /* 좌표로 수를 찾아 적용. 불법수면 null */
  function play(s, from, to, promo) {
    var all = legalMoves(s, s.turn), cands = [], i;
    for (i = 0; i < all.length; i++) {
      if (sameSq(all[i].from, from) && sameSq(all[i].to, to)) cands.push(all[i]);
    }
    if (!cands.length) return null;
    var move = cands[0];
    if (cands.length > 1) {
      var want = (promo || "Q").toUpperCase();
      for (i = 0; i < cands.length; i++) {
        if (cands[i].promo === want) { move = cands[i]; break; }
      }
    }
    return { state: applyMove(s, move), move: move };
  }

  /* ---------- 종국 판정 ---------- */
  function insufficientMaterial(s) {
    var minors = { w: 0, b: 0 };
    var bishops = { w: [], b: [] };
    for (var r = 0; r < 8; r++) {
      for (var c = 0; c < 8; c++) {
        var p = s.board[r][c];
        if (!p) continue;
        var col = colorOf(p), t = typeOf(p);
        if (t === "K") continue;
        if (t === "P" || t === "R" || t === "Q") return false;
        minors[col]++;
        if (t === "B") bishops[col].push((r + c) % 2);
      }
    }
    if (minors.w === 0 && minors.b === 0) return true;
    if (minors.w <= 1 && minors.b === 0) return true;
    if (minors.b <= 1 && minors.w === 0) return true;
    if (minors.w === 1 && minors.b === 1 &&
        bishops.w.length === 1 && bishops.b.length === 1 &&
        bishops.w[0] === bishops.b[0]) return true;
    return false;
  }

  function status(s) {
    var check = inCheck(s, s.turn);
    var moves = legalMoves(s, s.turn);
    if (!moves.length) {
      if (check) return { over: true, inCheck: true, result: { type: "checkmate", winner: opponent(s.turn) } };
      return { over: true, inCheck: false, result: { type: "stalemate", winner: null } };
    }
    if (s.halfmove >= 100) {
      return { over: true, inCheck: check, result: { type: "fifty", winner: null } };
    }
    if (insufficientMaterial(s)) {
      return { over: true, inCheck: check, result: { type: "material", winner: null } };
    }
    return { over: false, inCheck: check, result: null };
  }

  /* ---------- 불완전정보(시야) ----------
     (1) 내 기물이 있는 칸
     (2) 내가 둘 수 있는 모든 합법수: 출발칸 + 도착칸(빈 칸·잡을 수 있는 상대 기물 칸)
     (3) 내가 체크 당했을 때: 체크를 건 상대 공격 기물이 있는 칸
     (4) 내 폰의 정면 바로 앞 1칸 (상대 기물로 막혀 있어도 항상 보임)
     (5) 백의 첫 수 직후(history 1수): 흑에게도 백이 둔 출발칸·도착칸 공개
     (6) 직전 수에서 상대가 내 기물을 잡았다면: 상대가 출발한 칸 + 내 기물이 잡힌 칸 공개
     나머지는 전부 안개.
     opts.moves: 지금까지 둔 수 목록(각 항목 {from,to,piece,captured,...}) — 선택.
  ------------------------------------------------------------------ */
  function emptyGrid(value) {
    var g = [];
    for (var r = 0; r < 8; r++) {
      var row = [];
      for (var c = 0; c < 8; c++) row.push(value);
      g.push(row);
    }
    return g;
  }

  function visibility(s, color, opts) {
    var vis = emptyGrid(false), r, c, i;
    var b = s.board;

    for (r = 0; r < 8; r++) {
      for (c = 0; c < 8; c++) {
        var p = b[r][c];
        if (p && colorOf(p) === color) {
          vis[r][c] = true;
          // 내 폰 정면 바로 앞 1칸은 막혀 있어도 항상 시야에 보인다.
          if (typeOf(p) === "P") {
            var frontR = r + pawnDir(color);
            if (inside(frontR, c)) vis[frontR][c] = true;
          }
        }
      }
    }

    var moves = legalMoves(s, color);
    for (i = 0; i < moves.length; i++) {
      vis[moves[i].from.r][moves[i].from.c] = true;
      vis[moves[i].to.r][moves[i].to.c] = true;
    }

    var king = findKing(b, color);
    if (king && isAttacked(s, king.r, king.c, opponent(color))) {
      var atk = attackers(s, king.r, king.c, opponent(color));
      for (i = 0; i < atk.length; i++) vis[atk[i].r][atk[i].c] = true;
    }

    var hist = opts && opts.moves ? opts.moves : null;
    var ply = hist ? hist.length : (opts && typeof opts.ply === "number" ? opts.ply : 0);
    var last = hist && hist.length ? hist[hist.length - 1]
      : (opts && opts.lastMove ? opts.lastMove : null);

    // 백의 첫 수 직후 흑의 첫 턴: 백이 둔 출발칸과 도착칸(도착한 백 기물 포함)을 흑도 본다.
    if (ply === 1 && color === BLACK && last && last.from && last.to) {
      vis[last.from.r][last.from.c] = true;
      vis[last.to.r][last.to.c] = true;
    }

    // 직전 수에서 상대가 내 기물을 잡았다면: 공격자 출발칸 + 내 기물이 잡힌 칸을 내 이번 턴 동안 공개.
    if (last && last.captured && colorOf(last.captured) === color && last.from && last.to) {
      vis[last.from.r][last.from.c] = true;
      vis[last.to.r][last.to.c] = true;
    }
    return vis;
  }

  return {
    WHITE: WHITE,
    BLACK: BLACK,
    START_FEN: START_FEN,
    PROMOS: PROMOS,
    fromFen: fromFen,
    toFen: toFen,
    initialState: initialState,
    clone: clone,
    colorOf: colorOf,
    typeOf: typeOf,
    squareName: squareName,
    sameSq: sameSq,
    isAttacked: isAttacked,
    attackers: attackers,
    pseudoMoves: pseudoMoves,
    legalMoves: legalMoves,
    applyMove: applyMove,
    play: play,
    findKing: findKing,
    inCheck: inCheck,
    status: status,
    insufficientMaterial: insufficientMaterial,
    visibility: visibility,
    emptyGrid: emptyGrid
  };
});


/* ================================ 2. UI ================================ */
(function () {
  "use strict";
  if (typeof document === "undefined") return;

  var FC = window.FogChess;
  if (!FC) return;

  /* ---------------- Firebase ---------------- */
  var firebaseConfig = {
    apiKey: "AIzaSyAHNKhcpbH8flSOFgMgS6nyXh2SDz6eDYI",
    authDomain: "online-variants-game.firebaseapp.com",
    databaseURL: "https://online-variants-game-default-rtdb.firebaseio.com",
    projectId: "online-variants-game",
    storageBucket: "online-variants-game.firebasestorage.app",
    messagingSenderId: "695410580350",
    appId: "1:695410580350:web:9fddab1529b2ec3605312f"
  };

  var hasFirebase = typeof firebase !== "undefined" && firebase && firebase.database;
  var auth = null, db = null, serverOffset = 0;

  if (hasFirebase) {
    try {
      if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
      auth = firebase.auth();
      db = firebase.database();
    } catch (err) {
      hasFirebase = false;
    }
  }

  var authPromise = null;
  function ensureAuth() {
    if (!hasFirebase) return Promise.reject(new Error("no-firebase"));
    if (auth.currentUser) return Promise.resolve(auth.currentUser);
    if (!authPromise) {
      authPromise = auth.signInAnonymously().catch(function (err) {
        authPromise = null;
        throw err;
      });
    }
    return authPromise;
  }

  if (hasFirebase) {
    ensureAuth().catch(function () {});
    db.ref(".info/serverTimeOffset").on("value", function (snap) {
      serverOffset = snap.val() || 0;
    });
  }

  function serverNow() { return Date.now() + serverOffset; }

  /* ---------------- consts ---------------- */
  var PIECE_NAME = { K: "킹", Q: "퀸", R: "룩", B: "비숍", N: "나이트", P: "폰" };
  var VALUE = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
  var CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  var THEME = {
    frameTop: "#382c21",
    frameBottom: "#201913",
    light: "#f3e8d2",
    dark: "#bf9264",
    fogA: "#171613",
    fogB: "#121110",
    dot: "rgba(52, 36, 18, 0.36)",
    ring: "#e06a3c",
    selectFill: "rgba(255, 214, 160, 0.26)",
    selectStroke: "rgba(255, 176, 104, 0.95)",
    lastFrom: "rgba(255, 206, 130, 0.20)",
    lastTo: "rgba(255, 178, 96, 0.34)",
    hoverFill: "rgba(255, 232, 180, 0.28)"
  };

  /* ---------------- piece art (pure vector, 45x45 viewBox) -------------
     Lichess의 cburnett 기물(Colin M.L. Burnett, CC BY-SA 3.0 / GPL / BSD)의
     비율과 패스를 바탕으로 색과 디테일만 이 게임의 팔레트에 맞게 다시 잡았습니다.
     r: body(면) · ink(외곽선) · lit(흑 기물 내부 하이라이트) · sheen · dot · eye  */
  var PC_COLORS = {
    w: { top: "#fffefb", mid: "#fcf6ec", bottom: "#efe4d2", edge: "#2a211b", detail: "#2a211b" },
    b: { top: "#453c33", mid: "#332d27", bottom: "#241f1b", edge: "#17130f", detail: "#e8dfd3" }
  };

  var PIECE_ART = {
    K: {
      ty: 0,
      w: [
        { r: "ink", d: "M22.5 11.63V6M20 8h5", cap: "round", join: "miter" },
        { r: "body", d: "M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5", cap: "butt", join: "miter" },
        { r: "body", d: "M12.5 37c5.5 3.5 14.5 3.5 20 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-2.5-7.5-12-10.5-16-4-3 6 6 10.5 6 10.5v7" },
        { r: "ink", d: "M12.5 30c5.5-3 14.5-3 20 0m-20 3.5c5.5-3 14.5-3 20 0m-20 3.5c5.5-3 14.5-3 20 0" }
      ],
      b: [
        { r: "ink", d: "M22.5 11.63V6", join: "miter" },
        { r: "body", d: "M22.5 25C22.5 25 27 17.5 25.5 14.5C25.5 14.5 24.5 12 22.5 12C20.5 12 19.5 14.5 19.5 14.5C18 17.5 22.5 25 22.5 25", cap: "butt", join: "miter" },
        { r: "body", d: "M12.5 37C18 40.5 27 40.5 32.5 37L32.5 30C32.5 30 41.5 25.5 38.5 19.5C34.5 13 25 16 22.5 23.5L22.5 27L22.5 23.5C20 16 10.5 13 6.5 19.5C3.5 25.5 12.5 30 12.5 30L12.5 37" },
        { r: "ink", d: "M20 8L25 8", join: "miter" },
        { r: "lit", d: "M32 29.5C32 29.5 40.5 25.5 38.03 19.85C34.15 14 25 18 22.5 24.5L22.5 26.6L22.5 24.5C20 18 10.85 14 6.97 19.85C4.5 25.5 13 29.5 13 29.5", w: 1.2 },
        { r: "lit", d: "M12.5 30C18 27 27 27 32.5 30M12.5 33.5C18 30.5 27 30.5 32.5 33.5M12.5 37C18 34 27 34 32.5 37", w: 1.2 }
      ]
    },
    Q: {
      ty: 0,
      w: [
        { r: "body", d: "M9 26C17.5 24.5 30 24.5 36 26L38.5 13.5L31 25L30.7 10.9L25.5 24.5L22.5 10L19.5 24.5L14.3 10.9L14 25L6.5 13.5L9 26z", cap: "butt" },
        { r: "body", d: "M9 26C9 28 10.5 28 11.5 30C12.5 31.5 12.5 31 12 33.5C10.5 34.5 11 36 11 36C9.5 37.5 11 38.5 11 38.5C17.5 39.5 27.5 39.5 34 38.5C34 38.5 35.5 37.5 34 36C34 36 34.5 34.5 33 33.5C32.5 31 32.5 31.5 33.5 30C34.5 28 36 28 36 26C27.5 24.5 17.5 24.5 9 26z" },
        { r: "ink", d: "M11.5 30C15 29 30 29 33.5 30", w: 1.4 },
        { r: "ink", d: "M12 33.5C18 32.5 27 32.5 33 33.5", w: 1.4 },
        { r: "dot", cx: 6, cy: 12, rad: 2 },
        { r: "dot", cx: 14, cy: 9, rad: 2 },
        { r: "dot", cx: 22.5, cy: 8, rad: 2 },
        { r: "dot", cx: 31, cy: 9, rad: 2 },
        { r: "dot", cx: 39, cy: 12, rad: 2 }
      ],
      b: [
        { r: "body", d: "M9 26C17.5 24.5 30 24.5 36 26L38.5 13.5L31 25L30.7 10.9L25.5 24.5L22.5 10L19.5 24.5L14.3 10.9L14 25L6.5 13.5L9 26z", cap: "butt" },
        { r: "body", d: "M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 0.5 3.5-1.5 1-1 2.5-1 2.5-1.5 1.5 0 2.5 0 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 0.5-1.5-1-2.5-0.5-2.5-0.5-2 0.5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" },
        { r: "ink", d: "M11.5 30C15 29 30 29 33.5 30", w: 1.2 },
        { r: "ink", d: "M12 33.5c6-1 15-1 21 0", w: 1.2 },
        { r: "dot", cx: 6, cy: 12, rad: 2 },
        { r: "dot", cx: 14, cy: 9, rad: 2 },
        { r: "dot", cx: 22.5, cy: 8, rad: 2 },
        { r: "dot", cx: 31, cy: 9, rad: 2 },
        { r: "dot", cx: 39, cy: 12, rad: 2 },
        { r: "ink", d: "M11 38.5A35 35 1 0 0 34 38.5", cap: "butt" },
        { r: "lit", d: "M11 29A35 35 1 0 1 34 29", w: 1.2 },
        { r: "lit", d: "M12.5 31.5L32.5 31.5", w: 1.2 },
        { r: "lit", d: "M11.5 34.5A35 35 1 0 0 33.5 34.5", w: 1.2 },
        { r: "lit", d: "M10.5 37.5A35 35 1 0 0 34.5 37.5", w: 1.2 }
      ]
    },
    R: {
      ty: 0.3,
      w: [
        { r: "body", d: "M9 39L36 39L36 36L9 36L9 39z", cap: "butt" },
        { r: "body", d: "M12 36L12 32L33 32L33 36L12 36z", cap: "butt" },
        { r: "body", d: "M11 14L11 9L15 9L15 11L20 11L20 9L25 9L25 11L30 11L30 9L34 9L34 14", cap: "butt" },
        { r: "body", d: "M34 14L31 17L14 17L11 14" },
        { r: "body", d: "M31 17L31 29.5L14 29.5L14 17", cap: "butt", join: "miter" },
        { r: "body", d: "M31 29.5L32.5 32L12.5 32L14 29.5" },
        { r: "ink", d: "M11 14L34 14", join: "miter" }
      ],
      b: [
        { r: "body", d: "M9 39L36 39L36 36L9 36L9 39z", cap: "butt" },
        { r: "body", d: "M12.5 32L14 29.5L31 29.5L32.5 32L12.5 32z", cap: "butt" },
        { r: "body", d: "M12 36L12 32L33 32L33 36L12 36z", cap: "butt" },
        { r: "body", d: "M14 29.5L14 16.5L31 16.5L31 29.5L14 29.5z", cap: "butt", join: "miter" },
        { r: "body", d: "M14 16.5L11 14L34 14L31 16.5L14 16.5z", cap: "butt" },
        { r: "body", d: "M11 14L11 9L15 9L15 11L20 11L20 9L25 9L25 11L30 11L30 9L34 9L34 14L11 14z", cap: "butt" },
        { r: "lit", d: "M12 35.5L33 35.5", w: 1 },
        { r: "lit", d: "M13 31.5L32 31.5", w: 1 },
        { r: "lit", d: "M14 29.5L31 29.5", w: 1 },
        { r: "lit", d: "M14 16.5L31 16.5", w: 1 },
        { r: "lit", d: "M11 14L34 14", w: 1 }
      ]
    },
    B: {
      ty: 0.6,
      w: [
        { r: "body", d: "M9 36C12.39 35.03 19.11 36.43 22.5 34C25.89 36.43 32.61 35.03 36 36C36 36 37.65 36.54 39 38C38.32 38.97 37.35 38.99 36 38.5C32.61 37.53 25.89 38.96 22.5 37.5C19.11 38.96 12.39 37.53 9 38.5C7.65 38.99 6.68 38.97 6 38C7.35 36.54 9 36 9 36z", cap: "butt" },
        { r: "body", d: "M15 32C17.5 34.5 27.5 34.5 30 32C30.5 30.5 30 30 30 30C30 27.5 27.5 26 27.5 26C33 24.5 33.5 14.5 22.5 10.5C11.5 14.5 12 24.5 17.5 26C17.5 26 15 27.5 15 30C15 30 14.5 30.5 15 32z" },
        { r: "body", d: "M25 8A2.5 2.5 0 1 1 20 8A2.5 2.5 0 1 1 25 8z" },
        { r: "ink", d: "M17.5 26L27.5 26M15 30L30 30M22.5 15.5L22.5 20.5M20 18L25 18", join: "miter", w: 1.35 }
      ],
      b: [
        { r: "body", d: "M9 36C12.39 35.03 19.11 36.43 22.5 34C25.89 36.43 32.61 35.03 36 36C36 36 37.65 36.54 39 38C38.32 38.97 37.35 38.99 36 38.5C32.61 37.53 25.89 38.96 22.5 37.5C19.11 38.96 12.39 37.53 9 38.5C7.65 38.99 6.68 38.97 6 38C7.35 36.54 9 36 9 36z", cap: "butt" },
        { r: "body", d: "M15 32C17.5 34.5 27.5 34.5 30 32C30.5 30.5 30 30 30 30C30 27.5 27.5 26 27.5 26C33 24.5 33.5 14.5 22.5 10.5C11.5 14.5 12 24.5 17.5 26C17.5 26 15 27.5 15 30C15 30 14.5 30.5 15 32z" },
        { r: "body", d: "M25 8A2.5 2.5 0 1 1 20 8A2.5 2.5 0 1 1 25 8z" },
        { r: "lit", d: "M17.5 26L27.5 26M15 30L30 30M22.5 15.5L22.5 20.5M20 18L25 18", join: "miter", w: 1.2 }
      ]
    },
    N: {
      ty: 0.3,
      w: [
        { r: "body", d: "M22 10C32.5 11 38.5 18 38 39L15 39C15 30 25 32.5 23 18" },
        { r: "body", d: "M24 18C24.38 20.91 18.45 25.37 16 27C13 29 13.18 31.34 11 31C9.958 30.06 12.41 27.96 11 28C10 28 11.19 29.23 10 30C9 30 5.997 31 6 26C6 24 12 14 12 14C12 14 13.89 12.1 14 10.5C13.27 9.506 13.5 8.5 13.5 7.5C14.5 6.5 16.5 10 16.5 10L18.5 10C18.5 10 19.28 8.008 21 7C22 7 22 10 22 10" },
        { r: "eye", d: "M9.5 25.5A0.5 0.5 0 1 1 8.5 25.5A0.5 0.5 0 1 1 9.5 25.5z" },
        { r: "eye", d: "M15 15.5A0.5 1.5 0 1 1 14 15.5A0.5 1.5 0 1 1 15 15.5z", m: [0.866, 0.5, -0.5, 0.866, 9.693, -5.173] }
      ],
      b: [
        { r: "body", d: "M22 10C32.5 11 38.5 18 38 39L15 39C15 30 25 32.5 23 18" },
        { r: "body", d: "M24 18C24.38 20.91 18.45 25.37 16 27C13 29 13.18 31.34 11 31C9.958 30.06 12.41 27.96 11 28C10 28 11.19 29.23 10 30C9 30 5.997 31 6 26C6 24 12 14 12 14C12 14 13.89 12.1 14 10.5C13.27 9.506 13.5 8.5 13.5 7.5C14.5 6.5 16.5 10 16.5 10L18.5 10C18.5 10 19.28 8.008 21 7C22 7 22 10 22 10" },
        { r: "eye", d: "M9.5 25.5A0.5 0.5 0 1 1 8.5 25.5A0.5 0.5 0 1 1 9.5 25.5z" },
        { r: "eye", d: "M15 15.5A0.5 1.5 0 1 1 14 15.5A0.5 1.5 0 1 1 15 15.5z", m: [0.866, 0.5, -0.5, 0.866, 9.693, -5.173] },
        { r: "sheen", d: "M24.55 10.4L24.1 11.85L24.6 12C27.75 13 30.25 14.49 32.5 18.75C34.75 23.01 35.75 29.06 35.25 39L35.2 39.5L37.45 39.5L37.5 39C38 28.94 36.62 22.15 34.25 17.66C31.88 13.17 28.46 11.02 25.06 10.5L24.55 10.4z" }
      ]
    },
    P: {
      ty: 0.2,
      w: [
        { r: "body", d: "M22.5 9c-2.21 0-4 1.79-4 4 0 0.89 0.29 1.71 0.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03 0.94 3.84 2.41 5.03C15.41 27.09 11 31.58 11 39.5H34C34 31.58 29.59 27.09 26.59 26.03C28.06 24.84 29 23.03 29 21C29 18.59 27.67 16.5 25.72 15.38C26.21 14.71 26.5 13.89 26.5 13c0-2.21-1.79-4-4-4z", join: "miter" }
      ],
      b: [
        { r: "body", d: "M22.5 9c-2.21 0-4 1.79-4 4 0 0.89 0.29 1.71 0.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03 0.94 3.84 2.41 5.03C15.41 27.09 11 31.58 11 39.5H34C34 31.58 29.59 27.09 26.59 26.03C28.06 24.84 29 23.03 29 21C29 18.59 27.67 16.5 25.72 15.38C26.21 14.71 26.5 13.89 26.5 13c0-2.21-1.79-4-4-4z", join: "miter" }
      ]
    }
  };

  function pieceArt(piece) {
    var byType = PIECE_ART[FC.typeOf(piece)];
    if (!byType) return null;
    return FC.colorOf(piece) === "w" ? byType.w : byType.b;
  }

  function pieceTy(piece) {
    var byType = PIECE_ART[FC.typeOf(piece)];
    return byType ? (byType.ty || 0) : 0;
  }

  // DOM에서 쓰는 같은 패스의 SVG 마크업 (프로모션 버튼·포획 기물·토스트)
  function pieceSvgMarkup(piece, cls) {
    var paths = pieceArt(piece);
    if (!paths) return "";
    var white = FC.colorOf(piece) === "w";
    var col = white ? PC_COLORS.w : PC_COLORS.b;
    var ty = pieceTy(piece);
    var out = ['<svg class="piece-svg ' + (cls || "") + (white ? " pc-w" : " pc-b") + '" viewBox="0 0 45 45" aria-hidden="true" focusable="false">'];
    if (ty) out.push('<g transform="translate(0 ' + ty + ')">');
    for (var i = 0; i < paths.length; i++) {
      var p = paths[i];
      var extra = p.m ? ' transform="matrix(' + p.m.join(" ") + ')"' : "";
      if (p.r === "body") {
        out.push('<path d="' + p.d + '" fill="' + col.mid + '" stroke="' + col.edge + '" stroke-width="' +
          (p.w || 1.5) + '" stroke-linecap="' + (p.cap || "round") + '" stroke-linejoin="' + (p.join || "round") +
          '" fill-rule="evenodd"' + extra + '/>');
      } else if (p.r === "ink" || p.r === "lit") {
        var sc = p.r === "lit" ? col.detail : col.edge;
        out.push('<path d="' + p.d + '" fill="none" stroke="' + sc + '" stroke-width="' + (p.w || 1.5) +
          '" stroke-linecap="' + (p.cap || "round") + '" stroke-linejoin="' + (p.join || "round") + '"' + extra + '/>');
      } else if (p.r === "sheen") {
        out.push('<path d="' + p.d + '" fill="' + col.detail + '" stroke="none"' + extra + '/>');
      } else if (p.r === "dot") {
        out.push('<circle cx="' + p.cx + '" cy="' + p.cy + '" r="' + p.rad + '" fill="' + col.mid +
          '" stroke="' + col.edge + '" stroke-width="1.5"/>');
      } else if (p.r === "eye") {
        out.push('<path d="' + p.d + '" fill="' + (white ? col.edge : col.detail) + '" stroke="' + (white ? col.edge : col.detail) + '"' + extra + '/>');
      }
    }
    if (ty) out.push("</g>");
    out.push("</svg>");
    return out.join("");
  }

  /* ---------------- DOM ---------------- */
  function $(id) { return document.getElementById(id); }

  var card = $("card");
  var setupSec = $("setup");
  var gameSec = $("game");
  var boardWrap = $("board-wrap");
  var canvas = $("board");
  var ctx = canvas.getContext("2d");

  var btnOffline = $("btn-offline");
  var btnOnline = $("btn-online");
  var timeChips = Array.prototype.slice.call(document.querySelectorAll("#time-chips .chip"));

  var btnExit = $("btn-exit");
  var btnResign = $("btn-resign");
  var btnSound = $("btn-sound");
  var roomCodeBox = $("room-code-box");
  var roomCodeText = $("room-code-text");
  var btnCopyCode = $("btn-copy-code");

  var resultBar = $("result-bar");
  var resultMark = $("result-mark");
  var resultTitle = $("result-title");
  var resultSub = $("result-sub");
  var btnAgain = $("btn-again");
  var btnLeave = $("btn-leave");

  var lobby = $("lobby");
  var btnCreateRoom = $("btn-create-room");
  var btnJoinRoom = $("btn-join-room");
  var roomCodeInput = $("room-code-input");
  var roomMsg = $("room-msg");

  var offlineBar = $("offline-bar");
  var btnNewOffline = $("btn-new-offline");

  var hintEl = $("hint");
  var curtain = $("curtain");
  var curtainDisc = $("curtain-disc");
  var curtainTitle = $("curtain-title");
  var curtainSub = $("curtain-sub");
  var curtainBtn = $("curtain-btn");

  var promoModal = $("promo-modal");
  var promoButtons = Array.prototype.slice.call(document.querySelectorAll(".promo-btn"));

  var toastEl = $("capture-toast");
  var toastIcon = $("capture-toast-icon");
  var toastText = $("capture-toast-text");

  var UI = {};
  ["top", "bottom"].forEach(function (pos) {
    UI[pos] = {
      strip: $("strip-" + pos),
      disc: $("disc-" + pos),
      name: $("name-" + pos),
      wins: $("wins-" + pos),
      badge: $("badge-" + pos),
      captured: $("captured-" + pos),
      adv: $("adv-" + pos),
      clock: $("clock-" + pos)
    };
  });

  /* ---------------- sound (Web Audio, 파일 없음) ---------------- */
  var audioCtx = null, audioMaster = null, noiseBuf = null;
  var soundOn = true;
  try { soundOn = window.localStorage.getItem("fogChessSound") !== "off"; } catch (err) {}
  /* v7: 화면 꺼짐·앱 전환·백그라운드에서 소리를 멈추고 돌아오면 이어서 재생한다.
   *  사용자의 soundOn 설정은 건드리지 않는다. */
  var pageActive = !(typeof document !== "undefined" && document.hidden);

  function ensureAudio() {
    if (!soundOn || !pageActive) return null;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) {
      try {
        audioCtx = new AC();
        audioMaster = audioCtx.createGain();
        audioMaster.gain.value = pageActive ? 0.5 : 0;
        audioMaster.connect(audioCtx.destination);
      } catch (err) { audioCtx = null; return null; }
    }
    if (audioCtx.state === "suspended") {
      try { audioCtx.resume(); } catch (err) {}
    }
    return audioCtx;
  }

  function suspendAudio() {
    if (!pageActive) return;
    pageActive = false;
    if (!audioCtx) return;
    try {
      if (audioMaster) {
        if (audioMaster.gain.cancelScheduledValues) audioMaster.gain.cancelScheduledValues(audioCtx.currentTime);
        audioMaster.gain.setValueAtTime(0, audioCtx.currentTime);
        audioMaster.gain.value = 0;
      }
    } catch (err) { try { audioMaster.gain.value = 0; } catch (err2) {} }
    try { if (audioCtx.suspend) audioCtx.suspend(); } catch (err) {}
  }
  function resumeAudio() {
    if (typeof document !== "undefined" && document.hidden) return;
    if (pageActive) return;
    pageActive = true;
    if (!audioCtx) return;
    try {
      if (audioMaster) {
        if (audioMaster.gain.cancelScheduledValues) audioMaster.gain.cancelScheduledValues(audioCtx.currentTime);
        audioMaster.gain.setValueAtTime(0.5, audioCtx.currentTime);
        audioMaster.gain.value = 0.5;
      }
    } catch (err) { try { audioMaster.gain.value = 0.5; } catch (err2) {} }
    try { if (audioCtx.state === "suspended") audioCtx.resume(); } catch (err) {}
  }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) suspendAudio(); else resumeAudio();
  });
  window.addEventListener("pagehide", suspendAudio);
  window.addEventListener("pageshow", function () { if (!document.hidden) resumeAudio(); });
  window.addEventListener("blur", suspendAudio);
  window.addEventListener("focus", function () { if (!document.hidden) resumeAudio(); });

  // 브라우저 자동재생 정책: 첫 클릭/터치/키 입력에서 AudioContext를 깨운다.
  function unlockAudio() { if (soundOn) ensureAudio(); }
  ["pointerdown", "mousedown", "touchstart", "keydown"].forEach(function (ev) {
    window.addEventListener(ev, unlockAudio, { passive: true, capture: true });
  });

  function noiseSource(c) {
    if (!noiseBuf) {
      var len = Math.floor(c.sampleRate * 0.5);
      noiseBuf = c.createBuffer(1, len, c.sampleRate);
      var data = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    var src = c.createBufferSource();
    src.buffer = noiseBuf;
    return src;
  }

  function playTap(c, when, opt) {
    opt = opt || {};
    var gain = opt.gain === undefined ? 0.5 : opt.gain;
    var freq = opt.freq || 1500;
    var dur = opt.dur || 0.07;

    var src = noiseSource(c);
    var bp = c.createBiquadFilter();
    bp.type = "bandpass"; bp.frequency.value = freq; bp.Q.value = 0.9;
    var ng = c.createGain();
    ng.gain.setValueAtTime(0.0001, when);
    ng.gain.exponentialRampToValueAtTime(gain, when + 0.004);
    ng.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(bp); bp.connect(ng); ng.connect(audioMaster);
    src.start(when); src.stop(when + dur + 0.03);

    var osc = c.createOscillator();
    var og = c.createGain();
    var f0 = opt.thump || 190;
    osc.type = "sine";
    osc.frequency.setValueAtTime(f0, when);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, f0 * 0.45), when + dur * 1.1);
    og.gain.setValueAtTime(0.0001, when);
    og.gain.exponentialRampToValueAtTime(gain * 0.7, when + 0.005);
    og.gain.exponentialRampToValueAtTime(0.0001, when + dur * 1.35);
    osc.connect(og); og.connect(audioMaster);
    osc.start(when); osc.stop(when + dur * 1.5 + 0.03);
  }

  function playNote(c, when, freq, dur, opt) {
    opt = opt || {};
    var osc = c.createOscillator();
    osc.type = opt.type || "sine";
    osc.frequency.setValueAtTime(freq, when);
    if (opt.toFreq) osc.frequency.exponentialRampToValueAtTime(opt.toFreq, when + dur);
    var g = c.createGain();
    var peak = opt.gain === undefined ? 0.18 : opt.gain;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(peak, when + (opt.attack || 0.012));
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(g); g.connect(audioMaster);
    osc.start(when); osc.stop(when + dur + 0.04);
  }

  function playSound(name) {
    if (!soundOn) return;
    var c = ensureAudio();
    if (!c || c.state === "closed") return;
    var t = c.currentTime + 0.01;

    if (name === "move") {
      // 나무 말을 보드에 놓는 짧고 경쾌한 '탁'
      playTap(c, t, { freq: 1600, gain: 0.42, thump: 185, dur: 0.055 });
    } else if (name === "capture") {
      playTap(c, t, { freq: 980, gain: 0.66, thump: 140, dur: 0.11 });
      playTap(c, t + 0.05, { freq: 2400, gain: 0.3, thump: 92, dur: 0.06 });
      playNote(c, t + 0.012, 330, 0.17, { type: "triangle", gain: 0.11, toFreq: 220 });
    } else if (name === "check") {
      playNote(c, t, 784, 0.22, { type: "triangle", gain: 0.2 });
      playNote(c, t + 0.13, 988, 0.34, { type: "triangle", gain: 0.2 });
      playNote(c, t + 0.13, 523.25, 0.3, { type: "sine", gain: 0.09 });
    } else if (name === "start") {
      [392, 523.25, 659.25, 783.99].forEach(function (f, i) {
        playNote(c, t + i * 0.075, f, 0.3, { type: "triangle", gain: 0.13 });
      });
    } else if (name === "win") {
      [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
        playNote(c, t + i * 0.085, f, 0.44, { type: "triangle", gain: 0.16 });
        playNote(c, t + i * 0.085, f / 2, 0.38, { type: "sine", gain: 0.07 });
      });
      playNote(c, t + 0.36, 1318.5, 0.5, { type: "sine", gain: 0.09 });
    } else if (name === "lose") {
      [392, 329.63, 261.63, 220].forEach(function (f, i) {
        playNote(c, t + i * 0.1, f, 0.42, { type: "sine", gain: 0.15 });
        playNote(c, t + i * 0.1, f / 2, 0.36, { type: "triangle", gain: 0.055 });
      });
    } else if (name === "draw") {
      playNote(c, t, 440, 0.34, { type: "sine", gain: 0.15 });
      playNote(c, t + 0.17, 440, 0.46, { type: "sine", gain: 0.13 });
    } else if (name === "toggle") {
      playNote(c, t, 660, 0.12, { type: "triangle", gain: 0.13 });
    }
  }

  function syncSoundButton() {
    if (!btnSound) return;
    btnSound.classList.toggle("muted", !soundOn);
    btnSound.setAttribute("aria-pressed", soundOn ? "true" : "false");
    btnSound.setAttribute("aria-label", soundOn ? "소리 끄기" : "소리 켜기");
    btnSound.title = soundOn ? "소리 끄기" : "소리 켜기";
  }

  if (btnSound) {
    btnSound.addEventListener("click", function () {
      soundOn = !soundOn;
      try { window.localStorage.setItem("fogChessSound", soundOn ? "on" : "off"); } catch (err) {}
      syncSoundButton();
      if (soundOn) { ensureAudio(); playSound("toggle"); }
    });
  }
  syncSoundButton();

  /* ---------------- state ---------------- */
  var mode = null;                 // 'offline' | 'online' | null
  var timeLimit = 60;              // 0 = 무제한
  var state = FC.initialState();
  var flipped = false;             // true면 흑이 아래
  var myColor = "w";
  var selection = null;            // {r,c}
  var over = null;                 // {type, winner}
  var revealAll = false;
  var lastMove = null;             // move object {from,to,captured,piece,...}
  var moveHistory = [];            // 지금까지 둔 수 (시야 규칙에 사용)
  var capturedBy = { w: [], b: [] };
  var wins = { w: 0, b: 0 };
  var pendingPromo = null;         // {from,to}

  var size = 0, margin = 0, cell = 0;
  var curtainVisible = false;
  var offlineDeadline = null;

  var roomRef = null, roomId = null, mySeat = null, roomData = null;
  var roomStatus = null;
  var appliedKey = "";
  var appliedRound = -1;
  var turnStartedAt = null;
  var timeoutWritten = false;
  var opponentLeftShown = false;
  var lastRound = -1;

  // 애니메이션 / 드래그 / 안개 / 토스트
  var anims = [];                  // {kind:'move'|'capture'|'return', ...}
  var dragInfo = null;
  var hoverTarget = null;
  var pendingOfflineMove = null;
  var fog = null, fogReady = false;
  var lastMoveAt = 0, captureAt = 0;
  var toastTimer = null, toastHideTimer = null;
  var rafId = 0, lastTs = 0;
  var spriteCache = {}, spriteKey = "";

  var isMine = function (p) { return !!p && FC.colorOf(p) === myColor; };

  function nowMs() {
    return (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
  }

  /* ---------------- layout ---------------- */
  function layout() {
    if (gameSec.hidden) return;
    var cs = window.getComputedStyle(card);
    var innerW = card.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);

    // 보드를 잠시 작게 만들어 "보드를 뺀 나머지 높이(chrome)"를 정확히 잰다.
    canvas.style.width = "40px";
    canvas.style.height = "40px";
    var chrome = card.offsetHeight - boardWrap.offsetHeight;

    // 페이지 바깥 여백까지 빼야 360x640 iframe에서 결과 바·로비가 떠도 세로 스크롤이 생기지 않는다.
    var pageEl = card.parentElement;
    var pcs = pageEl ? window.getComputedStyle(pageEl) : null;
    var pagePad = pcs ? (parseFloat(pcs.paddingTop) || 0) + (parseFloat(pcs.paddingBottom) || 0) : 0;
    var availH = (window.innerHeight || 760) - pagePad - chrome - 2;
    var floor = 180;
    var target = Math.floor(Math.min(innerW, Math.max(floor, availH), 540));
    if (!isFinite(target) || target < floor) target = Math.min(innerW, 540);

    size = target;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    canvas.style.width = size + "px";
    canvas.style.height = size + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    margin = Math.round(size * 0.042);
    cell = (size - margin * 2) / 8;
    render();
    ensureLoop();
  }

  function relayoutSoon() {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(function () { layout(); });
    else layout();
  }

  /* ---------------- geometry ---------------- */
  function disp(r, c) { return flipped ? { r: 7 - r, c: 7 - c } : { r: r, c: c }; }
  function undisp(dr, dc) { return flipped ? { r: 7 - dr, c: 7 - dc } : { r: dr, c: dc }; }

  function cellRect(dr, dc) {
    return { x: margin + dc * cell, y: margin + dr * cell, w: cell, h: cell };
  }

  function squareCenter(r, c) {
    var d = disp(r, c);
    var rect = cellRect(d.r, d.c);
    return { x: rect.x + cell / 2, y: rect.y + cell / 2 };
  }

  function pointToCell(x, y) {
    var dc = Math.floor((x - margin) / cell);
    var dr = Math.floor((y - margin) / cell);
    if (dr < 0 || dr > 7 || dc < 0 || dc > 7) return null;
    return undisp(dr, dc);
  }

  /* ---------------- view helpers ---------------- */
  function viewColor() {
    if (mode === "online") return myColor;
    return state.turn;
  }

  function isLive() {
    if (over) return false;
    if (mode === "offline") return !curtainVisible;
    return roomStatus === "playing";
  }

  function canMove() {
    if (!mode || over) return false;
    if (mode === "offline") return !curtainVisible;
    if (roomStatus !== "playing") return false;
    if (state.turn !== myColor) return false;
    if (remainingMs(myColor) !== null && remainingMs(myColor) <= 0) return false;
    return true;
  }

  function computeVisibility(color) {
    if (revealAll) return FC.emptyGrid(true);
    return FC.visibility(state, color, { moves: moveHistory });
  }

  function targetsFrom(sel) {
    if (!sel || !canMove()) return [];
    var color = state.turn;
    var src = state.board[sel.r][sel.c];
    if (!src || FC.colorOf(src) !== color) return [];
    var moves = FC.legalMoves(state, color);
    return moves.filter(function (m) {
      return m.from.r === sel.r && m.from.c === sel.c;
    });
  }

  /* ---------------- chess clock ---------------- */
  function remainingMs(color) {
    if (timeLimit === 0) return null;
    if (over) return null;
    if (color !== state.turn) return null;
    if (mode === "offline") {
      if (!offlineDeadline) return null;
      return Math.max(0, offlineDeadline - Date.now());
    }
    if (roomStatus !== "playing" || !turnStartedAt) return null;
    return Math.max(0, timeLimit * 1000 - (serverNow() - turnStartedAt));
  }

  function fmtClock(ms) {
    if (timeLimit === 0) return "∞";
    if (ms === null) return fmtClockFull();
    var t = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(t / 60);
    var s = t % 60;
    return m + ":" + (s < 10 ? "0" + s : s);
  }

  function fmtClockFull() {
    if (timeLimit === 0) return "∞";
    var m = Math.floor(timeLimit / 60);
    var s = timeLimit % 60;
    return m + ":" + (s < 10 ? "0" + s : s);
  }

  /* ---------------- animation loop / fog ---------------- */
  function ensureLoop() {
    if (rafId) return;
    if (typeof requestAnimationFrame !== "function") return;
    lastTs = 0;
    rafId = requestAnimationFrame(frame);
  }

  function requestRender() {
    if (typeof requestAnimationFrame !== "function") { render(); return; }
    ensureLoop();
  }

  function frame(ts) {
    rafId = 0;
    if (!mode || gameSec.hidden) { lastTs = 0; return; }
    var dt = lastTs ? Math.min(0.05, Math.max(0, (ts - lastTs) / 1000)) : 0.016;
    lastTs = ts;
    updateFog(dt);
    render(ts);
    rafId = requestAnimationFrame(frame);
  }

  function updateFog(dt) {
    if (!size) return;
    // 오프라인 가림막 뒤에서는 안개 전환을 잠시 멈춰 두어, 가림막을 걷을 때 페이드가 보이게 한다.
    if (mode === "offline" && curtainVisible && fogReady) return;
    var vis = computeVisibility(viewColor());
    if (!fogReady || !fog) {
      fog = [];
      for (var r = 0; r < 8; r++) {
        var row = [];
        for (var c = 0; c < 8; c++) row.push(vis[r][c] ? 0 : 1);
        fog.push(row);
      }
      fogReady = true;
      return;
    }
    var k = 1 - Math.exp(-dt * 16);
    for (var rr = 0; rr < 8; rr++) {
      for (var cc = 0; cc < 8; cc++) {
        var target = vis[rr][cc] ? 0 : 1;
        var cur = fog[rr][cc];
        if (cur !== target) {
          cur += (target - cur) * k;
          if (Math.abs(target - cur) < 0.01) cur = target;
          fog[rr][cc] = cur;
        }
      }
    }
  }

  /* ---------------- drawing helpers ---------------- */
  function sqKey(r, c) { return r + "," + c; }
  function easeOutCubic(p) { var q = 1 - p; return 1 - q * q * q; }

  function roundRectPath(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // 기물 스프라이트(입체감 있는 토큰)를 한 번 그려 캐시한다.
  function currentSpriteKey() {
    return Math.round(cell * 100) + ":" + (window.devicePixelRatio || 1);
  }

  // 기물을 순수 벡터 패스로 그린다 (토큰 원판 없음). 기물 높이가 칸의 약 82%.
  function paintPiece(g, cx, cy, piece, cellPx) {
    var white = FC.colorOf(piece) === "w";
    var paths = pieceArt(piece);
    var col = white ? PC_COLORS.w : PC_COLORS.b;
    if (!paths) return;

    // 은은한 바닥 그림자 (타원형 라디얼 그라데이션)
    var sy = cy + cellPx * 0.395;
    var sg = g.createRadialGradient(cx, sy, 0, cx, sy, cellPx * 0.34);
    sg.addColorStop(0, white ? "rgba(74, 48, 18, 0.34)" : "rgba(32, 18, 4, 0.44)");
    sg.addColorStop(0.55, white ? "rgba(74, 48, 18, 0.16)" : "rgba(32, 18, 4, 0.22)");
    sg.addColorStop(1, "rgba(40, 24, 6, 0)");
    g.save();
    g.translate(cx, sy);
    g.scale(1, 0.26);
    g.translate(-cx, -sy);
    g.beginPath();
    g.arc(cx, sy, cellPx * 0.34, 0, Math.PI * 2);
    g.fillStyle = sg;
    g.fill();
    g.restore();

    var s = (cellPx * 1.11) / 45;
    g.save();
    g.translate(cx - 22.5 * s, cy - (22.75 + pieceTy(piece)) * s);
    g.scale(s, s);
    g.lineJoin = "round";
    g.lineCap = "round";
    g.miterLimit = 4;

    var bodyGrad = g.createLinearGradient(13, 4, 32, 41);
    bodyGrad.addColorStop(0, col.top);
    bodyGrad.addColorStop(0.58, col.mid);
    bodyGrad.addColorStop(1, col.bottom);

    for (var i = 0; i < paths.length; i++) {
      var p = paths[i];
      if (p.r === "dot") {
        g.beginPath();
        g.arc(p.cx, p.cy, p.rad, 0, Math.PI * 2);
        g.fillStyle = bodyGrad;
        g.fill();
        g.lineWidth = 1.5;
        g.strokeStyle = col.edge;
        g.stroke();
        continue;
      }
      var path = new Path2D(p.d);
      g.lineWidth = p.w || 1.5;
      g.lineCap = p.cap || "round";
      g.lineJoin = p.join || "round";
      g.save();
      if (p.m) g.transform(p.m[0], p.m[1], p.m[2], p.m[3], p.m[4], p.m[5]);
      if (p.r === "body") {
        g.fillStyle = bodyGrad;
        g.fill(path, "evenodd");
        g.strokeStyle = col.edge;
        g.stroke(path);
      } else if (p.r === "ink" || p.r === "lit") {
        g.strokeStyle = p.r === "lit" ? col.detail : col.edge;
        g.stroke(path);
      } else if (p.r === "sheen") {
        g.fillStyle = col.detail;
        g.fill(path, "evenodd");
      } else if (p.r === "eye") {
        g.fillStyle = white ? col.edge : col.detail;
        g.strokeStyle = white ? col.edge : col.detail;
        g.lineWidth = 1;
        g.fill(path, "evenodd");
        g.stroke(path);
      }
      g.restore();
    }
    g.restore();
  }

  function getSprite(piece) {
    var key = currentSpriteKey();
    if (spriteKey !== key) { spriteCache = {}; spriteKey = key; }
    if (spriteCache[piece]) return spriteCache[piece];

    var ss = Math.max(2, Math.ceil(window.devicePixelRatio || 1));
    var box = cell * 1.2;
    var cv = document.createElement("canvas");
    cv.width = Math.ceil(box * ss);
    cv.height = Math.ceil(box * ss);
    var g = cv.getContext("2d");
    g.setTransform(ss, 0, 0, ss, 0, 0);
    paintPiece(g, box / 2, box / 2, piece, cell);
    var sp = { canvas: cv, box: box };
    spriteCache[piece] = sp;
    return sp;
  }

  function drawPieceAt(cx, cy, piece, scale, alpha, lifted) {
    if (!piece) return;
    scale = scale === undefined ? 1 : scale;
    alpha = alpha === undefined ? 1 : alpha;
    if (alpha <= 0.01) return;
    var sp = getSprite(piece);
    var w = sp.box * scale, h = sp.box * scale;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (lifted) {
      ctx.shadowColor = "rgba(20, 10, 0, 0.35)";
      ctx.shadowBlur = cell * 0.16;
      ctx.shadowOffsetY = cell * 0.07;
    }
    ctx.drawImage(sp.canvas, cx - w / 2, cy - h / 2, w, h);
    ctx.restore();
  }

  function highlightTile(sqPos, vis, color, gap, rad) {
    if (!sqPos || !vis[sqPos.r][sqPos.c]) return;
    var d = disp(sqPos.r, sqPos.c);
    var rect = cellRect(d.r, d.c);
    ctx.fillStyle = color;
    roundRectPath(rect.x + gap, rect.y + gap, rect.w - gap * 2, rect.h - gap * 2, rad);
    ctx.fill();
  }

  function drawRevealPulse(sqPos, t, phase, gap, rad) {
    if (!sqPos) return;
    if (fog && fog[sqPos.r][sqPos.c] > 0.5) return;
    var d = disp(sqPos.r, sqPos.c);
    var rect = cellRect(d.r, d.c);
    var p = 0.5 + 0.5 * Math.sin(t / 300 + phase * 1.3);
    ctx.save();
    ctx.lineWidth = Math.max(2, cell * 0.065);
    ctx.strokeStyle = "rgba(255, 198, 108, " + (0.55 + 0.4 * p).toFixed(3) + ")";
    ctx.shadowColor = "rgba(255, 180, 80, 0.8)";
    ctx.shadowBlur = cell * 0.18;
    roundRectPath(rect.x + gap * 1.5, rect.y + gap * 1.5, rect.w - gap * 3, rect.h - gap * 3, rad);
    ctx.stroke();
    ctx.restore();
  }

  /* ---------------- render ---------------- */
  function render(ts) {
    if (!size) return;
    var t = typeof ts === "number" ? ts : nowMs();
    var view = viewColor();
    var vis = computeVisibility(view);

    if (!fogReady) updateFog(0);

    var targets = targetsFrom(selection);
    var dests = {};
    var keys = [];
    for (var ti = 0; ti < targets.length; ti++) {
      var dk = sqKey(targets[ti].to.r, targets[ti].to.c);
      if (!dests[dk]) { dests[dk] = targets[ti]; keys.push(dk); }
    }

    if (anims.length) {
      anims = anims.filter(function (a) { return t < a.start + a.dur; });
    }

    ctx.clearRect(0, 0, size, size);

    // 보드 프레임
    var fg = ctx.createLinearGradient(0, 0, 0, size);
    fg.addColorStop(0, THEME.frameTop);
    fg.addColorStop(1, THEME.frameBottom);
    ctx.fillStyle = fg;
    roundRectPath(0, 0, size, size, Math.max(10, size * 0.04));
    ctx.fill();

    var gap = Math.max(1, cell * 0.03);
    var rad = Math.max(3, cell * 0.16);
    var dr, dc, r, c, pos, rect;

    // 타일
    for (dr = 0; dr < 8; dr++) {
      for (dc = 0; dc < 8; dc++) {
        pos = undisp(dr, dc);
        rect = cellRect(dr, dc);
        ctx.fillStyle = (pos.r + pos.c) % 2 === 0 ? THEME.light : THEME.dark;
        roundRectPath(rect.x + gap, rect.y + gap, rect.w - gap * 2, rect.h - gap * 2, rad);
        ctx.fill();
      }
    }

    // 마지막 수 / 선택 칸 바탕
    if (lastMove) {
      highlightTile(lastMove.from, vis, THEME.lastFrom, gap, rad);
      highlightTile(lastMove.to, vis, THEME.lastTo, gap, rad);
    }
    if (selection) highlightTile(selection, vis, THEME.selectFill, gap, rad);

    // 정적 기물
    var skip = {};
    for (var ai = 0; ai < anims.length; ai++) {
      var an = anims[ai];
      if (an.kind === "move" || an.kind === "return") skip[sqKey(an.to.r, an.to.c)] = true;
    }
    for (r = 0; r < 8; r++) {
      for (c = 0; c < 8; c++) {
        var p = state.board[r][c];
        if (!p) continue;
        if (skip[sqKey(r, c)]) continue;
        if (fog && fog[r][c] > 0.985) continue;
        var ctr = squareCenter(r, c);
        drawPieceAt(ctr.x, ctr.y, p, 1, 1, false);
      }
    }

    // 안개 페이드 오버레이
    if (fog) {
      for (dr = 0; dr < 8; dr++) {
        for (dc = 0; dc < 8; dc++) {
          pos = undisp(dr, dc);
          var a = fog[pos.r][pos.c];
          if (a <= 0.004) continue;
          rect = cellRect(dr, dc);
          ctx.globalAlpha = a;
          ctx.fillStyle = (pos.r + pos.c) % 2 === 0 ? THEME.fogA : THEME.fogB;
          roundRectPath(rect.x + gap, rect.y + gap, rect.w - gap * 2, rect.h - gap * 2, rad);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    // 선택 칸 글로우 테두리
    if (selection) {
      var ds = disp(selection.r, selection.c);
      var srect = cellRect(ds.r, ds.c);
      ctx.save();
      ctx.shadowColor = "rgba(255, 168, 96, 0.75)";
      ctx.shadowBlur = cell * 0.18;
      ctx.lineWidth = Math.max(2, cell * 0.06);
      ctx.strokeStyle = THEME.selectStroke;
      roundRectPath(srect.x + gap * 1.5, srect.y + gap * 1.5, srect.w - gap * 3, srect.h - gap * 3, rad);
      ctx.stroke();
      ctx.restore();
    }

    // 드래그 중 합법 칸 강조
    if (dragInfo && dragInfo.active) {
      for (var ki = 0; ki < keys.length; ki++) {
        var tm = dests[keys[ki]];
        highlightTile(tm.to, vis, THEME.hoverFill, gap, rad);
      }
      if (hoverTarget) {
        var dh = disp(hoverTarget.r, hoverTarget.c);
        var rh = cellRect(dh.r, dh.c);
        ctx.save();
        ctx.shadowColor = "rgba(255, 220, 150, 0.85)";
        ctx.shadowBlur = cell * 0.2;
        ctx.lineWidth = Math.max(2, cell * 0.07);
        ctx.strokeStyle = "rgba(255, 240, 205, 0.95)";
        roundRectPath(rh.x + gap * 1.5, rh.y + gap * 1.5, rh.w - gap * 3, rh.h - gap * 3, rad);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 합법수 표시 (점 / 잡기 링)
    for (var di = 0; di < keys.length; di++) {
      var m = dests[keys[di]];
      var tr = m.to.r, tc = m.to.c;
      var d = disp(tr, tc);
      rect = cellRect(d.r, d.c);
      var cx = rect.x + cell / 2, cy = rect.y + cell / 2;
      if (!state.board[tr][tc]) {
        var pulse = 1 + 0.07 * Math.sin(t / 340 + tr + tc);
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(3, cell * 0.125) * pulse, 0, Math.PI * 2);
        ctx.fillStyle = THEME.dot;
        ctx.fill();
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, cell * 0.40, 0, Math.PI * 2);
        ctx.lineWidth = Math.max(2.2, cell * 0.075);
        ctx.strokeStyle = THEME.ring;
        ctx.shadowColor = "rgba(224, 106, 60, 0.7)";
        ctx.shadowBlur = cell * 0.16;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 체크 펄스
    if (!over && FC.inCheck(state, view)) {
      var king = FC.findKing(state.board, view);
      if (king) {
        var dk = disp(king.r, king.c);
        rect = cellRect(dk.r, dk.c);
        var kcx = rect.x + cell / 2, kcy = rect.y + cell / 2;
        var kp = 0.55 + 0.45 * Math.sin(t / 230);
        var kg = ctx.createRadialGradient(kcx, kcy, cell * 0.08, kcx, kcy, cell * 0.74);
        kg.addColorStop(0, "rgba(236, 68, 54, " + (0.62 * kp).toFixed(3) + ")");
        kg.addColorStop(0.62, "rgba(236, 68, 54, " + (0.22 * kp).toFixed(3) + ")");
        kg.addColorStop(1, "rgba(236, 68, 54, 0)");
        ctx.fillStyle = kg;
        roundRectPath(rect.x + gap, rect.y + gap, rect.w - gap * 2, rect.h - gap * 2, rad);
        ctx.fill();
        ctx.save();
        ctx.lineWidth = Math.max(1.5, cell * 0.045);
        ctx.strokeStyle = "rgba(255, 120, 104, " + (0.55 + 0.4 * kp).toFixed(3) + ")";
        roundRectPath(rect.x + gap * 1.5, rect.y + gap * 1.5, rect.w - gap * 3, rect.h - gap * 3, rad);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 직전 수 도착 펄스
    if (lastMove && lastMoveAt) {
      var age = t - lastMoveAt;
      if (age >= 0 && age < 520) {
        var pa = 1 - age / 520;
        var dl = disp(lastMove.to.r, lastMove.to.c);
        var rl = cellRect(dl.r, dl.c);
        ctx.save();
        ctx.lineWidth = Math.max(1.5, cell * 0.05);
        ctx.strokeStyle = "rgba(255, 190, 110, " + (0.65 * pa).toFixed(3) + ")";
        var grow = (1 - pa) * cell * 0.22;
        roundRectPath(rl.x + gap + grow, rl.y + gap + grow, rl.w - (gap + grow) * 2, rl.h - (gap + grow) * 2, rad);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 포획 공개 칸(공격자 출발칸 · 내 기물이 잡힌 칸) 펄스
    var lastHist = moveHistory.length ? moveHistory[moveHistory.length - 1] : null;
    if (lastHist && lastHist.captured && FC.colorOf(lastHist.captured) === view) {
      drawRevealPulse(lastHist.from, t, 0, gap, rad);
      drawRevealPulse(lastHist.to, t, 1, gap, rad);
    }
    if (captureAt && lastHist && lastHist.to) {
      var cage = t - captureAt;
      if (cage >= 0 && cage < 720) {
        var cp = cage / 720;
        var cdd = disp(lastHist.to.r, lastHist.to.c);
        var crr = cellRect(cdd.r, cdd.c);
        ctx.save();
        ctx.lineWidth = Math.max(1.5, cell * 0.05) * (1 - cp * 0.5);
        ctx.strokeStyle = "rgba(255, 176, 84, " + (0.75 * (1 - cp)).toFixed(3) + ")";
        ctx.beginPath();
        ctx.arc(crr.x + cell / 2, crr.y + cell / 2, cell * (0.28 + cp * 0.55), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 이동·포획·복귀 애니메이션 기물
    for (var aj = 0; aj < anims.length; aj++) {
      var a2 = anims[aj];
      var raw = Math.max(0, Math.min(1, (t - a2.start) / a2.dur));
      if (a2.kind === "capture") {
        var capC = squareCenter(a2.to.r, a2.to.c);
        drawPieceAt(capC.x, capC.y, a2.piece, 1 - raw * 0.32, 1 - raw, false);
      } else if (a2.kind === "move") {
        var fC = squareCenter(a2.from.r, a2.from.c);
        var tC = squareCenter(a2.to.r, a2.to.c);
        var e = easeOutCubic(raw);
        drawPieceAt(fC.x + (tC.x - fC.x) * e, fC.y + (tC.y - fC.y) * e, a2.piece,
          1 + 0.12 * Math.sin(Math.PI * raw), 1, raw > 0.15 && raw < 0.9);
      } else if (a2.kind === "return") {
        var tC2 = squareCenter(a2.to.r, a2.to.c);
        var e2 = easeOutCubic(raw);
        drawPieceAt(a2.x + (tC2.x - a2.x) * e2, a2.y + (tC2.y - a2.y) * e2, a2.piece,
          1.08 - 0.08 * e2, 1, true);
      }
    }

    // 드래그 중인 기물 (포인터를 따라감)
    if (dragInfo && dragInfo.active && dragInfo.piece) {
      drawPieceAt(dragInfo.x, dragInfo.y, dragInfo.piece, 1.16, 1, true);
    }

    // 좌표 라벨
    ctx.font = Math.max(8, Math.round(size * 0.023)) + 'px "Noto Sans KR", sans-serif';
    ctx.fillStyle = "rgba(246, 236, 214, 0.55)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (var i = 0; i < 8; i++) {
      var filePos = undisp(7, i);
      ctx.fillText("abcdefgh"[filePos.c], margin + i * cell + cell / 2, size - margin / 2);
      var rankPos = undisp(i, 0);
      ctx.fillText(String(8 - rankPos.r), margin / 2, margin + i * cell + cell / 2);
    }
  }

  /* ---------------- strips / hint ---------------- */
  function colorName(c) { return c === "w" ? "백" : "흑"; }

  function sideName(c) {
    if (mode !== "online") return colorName(c);
    if (!roomStatus || roomStatus === "waiting") return colorName(c);
    return c === myColor ? "나" : "상대";
  }

  function materialScore(color) {
    var total = 0;
    for (var r = 0; r < 8; r++) {
      for (var c = 0; c < 8; c++) {
        var p = state.board[r][c];
        if (p && FC.colorOf(p) === color) total += VALUE[FC.typeOf(p)] || 0;
      }
    }
    return total;
  }

  function updateStrips() {
    var top, bottom;
    if (mode === "online") {
      top = myColor === "w" ? "b" : "w";
      bottom = myColor;
    } else {
      top = "b";
      bottom = "w";
    }

    var diff = materialScore("w") - materialScore("b");

    paintStrip(UI.top, top, diff);
    paintStrip(UI.bottom, bottom, diff);
  }

  function paintStrip(el, color, diff) {
    el.disc.className = "disc " + color;

    var label;
    if (mode === "online") {
      label = roomStatus === "playing" ? sideName(color) + " (" + colorName(color) + ")" : colorName(color);
    } else {
      label = colorName(color) + " 플레이어";
    }
    el.name.textContent = label;

    el.wins.textContent = wins[color] ? wins[color] + "승" : "";

    var checked = !over && isLive() && FC.inCheck(state, color);
    el.badge.hidden = !checked;

    var caps = capturedBy[color] || [];
    el.captured.innerHTML = caps.map(function (p) {
      return '<span class="cap cap-' + FC.colorOf(p) + '">' + pieceSvgMarkup(p) + "</span>";
    }).join("");

    var adv = 0;
    if (diff > 0 && color === "w") adv = diff;
    if (diff < 0 && color === "b") adv = -diff;
    el.adv.textContent = adv ? "+" + adv : "";

    el.strip.classList.toggle("active", !over && isLive() && state.turn === color);

    var ms = remainingMs(color);
    el.clock.textContent = ms === null ? (timeLimit === 0 ? "∞" : fmtClockFull()) : fmtClock(ms);
    el.clock.classList.remove("warn", "bad");
    if (ms !== null && timeLimit > 0) {
      var ratio = ms / (timeLimit * 1000);
      if (ratio <= 0.2) el.clock.classList.add("bad");
      else if (ratio <= 0.4) el.clock.classList.add("warn");
    }
  }

  function updateHint() {
    var msg = "", strong = false;

    if (over) {
      strong = true;
      msg = resultLine(over);
    } else if (mode === "offline") {
      if (curtainVisible) msg = "턴을 넘기는 중입니다.";
      else {
        msg = colorName(state.turn) + " 차례 — 기물을 클릭하거나 드래그하세요.";
        strong = true;
        if (FC.inCheck(state, state.turn)) msg = "체크! " + colorName(state.turn) + " 킹을 지켜야 합니다.";
      }
    } else if (mode === "online") {
      if (roomStatus !== "playing") {
        msg = roomId ? "상대를 기다리는 중입니다. 방 코드를 공유하세요." : "방을 만들거나 상대의 코드를 입력하세요.";
      } else if (state.turn === myColor) {
        msg = "당신의 차례입니다 (" + colorName(myColor) + ") — 클릭 또는 드래그로 이동";
        strong = true;
        if (FC.inCheck(state, myColor)) msg = "체크! 킹을 지켜야 합니다.";
        else if (remainingMs(myColor) !== null && remainingMs(myColor) <= 0) msg = "시간이 초과되었습니다. 상대가 종료를 처리합니다.";
      } else {
        msg = "상대(" + colorName(myColor === "w" ? "b" : "w") + ")가 두는 중...";
      }
    }
    hintEl.textContent = msg;
    hintEl.classList.toggle("strong", strong);
  }

  function resultLine(res) {
    if (!res) return "";
    var who = res.winner ? sideName(res.winner) + " 승리" : "무승부";
    switch (res.type) {
      case "checkmate": return "체크메이트 — " + who;
      case "stalemate": return "스테일메이트 — 무승부";
      case "fifty": return "50수 규칙 — 무승부";
      case "material": return "기물 부족 — 무승부";
      case "timeout": return "시간 초과 — " + who;
      case "resign": return "기권 — " + who;
      case "left": return "상대가 나갔습니다 — " + who;
      default: return who;
    }
  }

  function resultHeadline(res) {
    switch (res.type) {
      case "checkmate": return { title: "체크메이트", mark: "♚" };
      case "stalemate": return { title: "스테일메이트", mark: "≡" };
      case "fifty": return { title: "50수 규칙", mark: "≡" };
      case "material": return { title: "기물 부족", mark: "≡" };
      case "timeout": return { title: "시간 초과", mark: "⏱" };
      case "resign": return { title: "기권", mark: "⚑" };
      case "left": return { title: "상대 나감", mark: "⚑" };
      default: return { title: "게임 종료", mark: "♚" };
    }
  }

  /* ---------------- capture toast ---------------- */
  function josa(word, withBatchim, without) {
    if (!word) return "";
    var code = word.charCodeAt(word.length - 1);
    var has = (code - 0xAC00) % 28 !== 0;
    return word + (has ? withBatchim : without);
  }

  function hideToast() {
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    if (toastHideTimer) { clearTimeout(toastHideTimer); toastHideTimer = null; }
    if (toastEl) {
      toastEl.classList.remove("show");
      toastEl.hidden = true;
    }
  }

  function showCaptureToast(move) {
    if (!toastEl || !move || !move.captured) return;
    var byColor = FC.colorOf(move.piece);
    var victimColor = FC.colorOf(move.captured);
    var byName = PIECE_NAME[FC.typeOf(move.piece)] || "기물";
    var vicName = PIECE_NAME[FC.typeOf(move.captured)] || "기물";
    var text = colorName(byColor) + " " + josa(byName, "이", "가") + " " +
      colorName(victimColor) + " " + josa(vicName, "을", "를") + " 잡았어요";

    toastIcon.innerHTML = pieceSvgMarkup(move.captured);
    toastIcon.className = "capture-toast-icon " + victimColor;
    toastText.textContent = text;

    toastEl.hidden = false;
    toastEl.classList.remove("show");
    void toastEl.offsetWidth;
    toastEl.classList.add("show");

    if (toastTimer) clearTimeout(toastTimer);
    if (toastHideTimer) clearTimeout(toastHideTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove("show");
      toastHideTimer = setTimeout(function () { toastEl.hidden = true; }, 340);
    }, 3000);
  }

  /* ---------------- animations ---------------- */
  function startMoveAnim(move) {
    if (!move) return;
    var t = nowMs();
    var placed = move.piece;
    if (move.promo && move.piece) placed = FC.colorOf(move.piece) + move.promo;

    if (move.captured) {
      var capSq = move.ep ? { r: move.from.r, c: move.to.c } : { r: move.to.r, c: move.to.c };
      anims.push({ kind: "capture", piece: move.captured, to: capSq, start: t, dur: 230 });
    }
    anims.push({ kind: "move", piece: placed, from: move.from, to: move.to, start: t, dur: 215 });

    if (move.castle === "K" || move.castle === "Q") {
      var home = move.from.r;
      var rookPiece = (move.piece ? FC.colorOf(move.piece) : "w") + "R";
      if (move.castle === "K") anims.push({ kind: "move", piece: rookPiece, from: { r: home, c: 7 }, to: { r: home, c: 5 }, start: t + 18, dur: 215 });
      else anims.push({ kind: "move", piece: rookPiece, from: { r: home, c: 0 }, to: { r: home, c: 3 }, start: t + 18, dur: 215 });
    }
  }

  function onMoveShown(move) {
    if (!move) return;
    lastMoveAt = nowMs();
    startMoveAnim(move);
    if (move.captured) {
      captureAt = nowMs();
      showCaptureToast(move);
    }
    requestRender();
  }

  function resetBoardExtras() {
    moveHistory = [];
    anims = [];
    dragInfo = null;
    hoverTarget = null;
    pendingOfflineMove = null;
    fog = null;
    fogReady = false;
    lastMoveAt = 0;
    captureAt = 0;
    hideToast();
    if (canvas) canvas.classList.remove("dragging");
  }

  /* ---------------- game flow ---------------- */
  function newOfflineGame() {
    mode = "offline";
    state = FC.initialState();
    flipped = false;
    selection = null;
    over = null;
    revealAll = false;
    lastMove = null;
    capturedBy = { w: [], b: [] };
    pendingPromo = null;
    offlineDeadline = null;
    resetBoardExtras();
    hideResult();
    promoModal.hidden = true;

    gameSec.hidden = false;
    setupSec.hidden = true;
    lobby.hidden = true;
    roomCodeBox.hidden = true;
    offlineBar.hidden = false;
    btnResign.hidden = true;
    btnAgain.textContent = "다시하기";

    layout();
    updateStrips();
    updateHint();
    showCurtain(state.turn);
    playSound("start");
  }

  function enterOfflineMode() {
    if (!mode) resetScores();
    newOfflineGame();
  }

  function enterOnlineMode() {
    mode = "online";
    resetScores();
    state = FC.initialState();
    flipped = false;
    myColor = "w";
    selection = null;
    over = null;
    revealAll = false;
    lastMove = null;
    capturedBy = { w: [], b: [] };
    pendingPromo = null;
    roomStatus = null;
    roomId = null;
    mySeat = null;
    appliedKey = "";
    appliedRound = -1;
    lastRound = -1;
    turnStartedAt = null;
    timeoutWritten = false;
    opponentLeftShown = false;
    resetBoardExtras();
    detachRoom(true);

    gameSec.hidden = false;
    setupSec.hidden = true;
    lobby.hidden = false;
    offlineBar.hidden = true;
    roomCodeBox.hidden = true;
    btnResign.hidden = true;
    btnAgain.textContent = "재대결";
    hideResult();
    promoModal.hidden = true;
    setRoomMsg("방을 만들거나 상대의 코드를 입력하세요.");

    if (!hasFirebase) {
      setRoomMsg("온라인 기능을 불러오지 못했습니다. 새로고침 후 다시 시도하세요.");
    }

    layout();
    updateStrips();
    updateHint();
  }

  function backToMenu() {
    detachRoom(false);
    mode = null;
    over = null;
    state = FC.initialState();
    selection = null;
    hideResult();
    resetBoardExtras();
    curtain.hidden = true;
    curtainVisible = false;
    promoModal.hidden = true;
    gameSec.hidden = true;
    setupSec.hidden = false;
    canvas.style.width = "";
    canvas.style.height = "";
    layout();
    render();
  }

  function resetScores() { wins = { w: 0, b: 0 }; }

  function finishGame(res) {
    if (over && over.type === res.type && over.winner === res.winner) return;
    var wasOver = !!over;
    over = res;
    revealAll = true;
    selection = null;
    pendingPromo = null;
    promoModal.hidden = true;
    offlineDeadline = null;
    if (curtainVisible) { curtain.hidden = true; curtainVisible = false; }
    if (res.winner && res.type !== "left") wins[res.winner] = (wins[res.winner] || 0) + 1;

    var head = resultHeadline(res);
    if (res.type === "checkmate" && res.winner) {
      resultMark.innerHTML = pieceSvgMarkup(res.winner + "K");
      resultMark.className = "result-mark with-piece";
    } else {
      resultMark.textContent = head.mark;
      resultMark.className = "result-mark";
    }
    resultTitle.textContent = head.title;
    resultSub.textContent = resultLine(res);
    resultBar.hidden = false;

    if (!wasOver) {
      (function () {
        var snd;
        if (!res.winner) snd = "draw";
        else if (mode === "online") snd = res.winner === myColor ? "win" : "lose";
        else snd = "win";
        setTimeout(function () { playSound(snd); }, 180);
      })();
    }

    layout();
    updateStrips();
    updateHint();
    requestRender();
  }

  function hideResult() {
    if (!resultBar.hidden) {
      resultBar.hidden = true;
      if (!gameSec.hidden) relayoutSoon();
    } else {
      resultBar.hidden = true;
    }
  }

  /* ---------------- movement ---------------- */
  function playMoveSound(move, st) {
    if (!move) return;
    playSound(move.captured ? "capture" : "move");
    if (st && st.over) return;
    if (FC.inCheck(state, state.turn)) {
      setTimeout(function () { playSound("check"); }, 150);
    }
  }

  function tryMove(from, to) {
    if (!canMove()) return false;
    var moves = FC.legalMoves(state, state.turn).filter(function (m) {
      return m.from.r === from.r && m.from.c === from.c && m.to.r === to.r && m.to.c === to.c;
    });
    if (!moves.length) return false;
    if (moves.length > 1 && moves[0].promo) {
      pendingPromo = { from: from, to: to };
      showPromoArt(state.turn);
      promoModal.hidden = false;
      return true;
    }
    commitMove(from, to, moves[0].promo);
    return true;
  }

  function commitMove(from, to, promo) {
    var res = FC.play(state, from, to, promo);
    if (!res) return;
    var move = res.move;

    if (move.captured) {
      capturedBy[FC.colorOf(move.piece)].push(move.captured);
    }
    state = res.state;
    moveHistory.push(move);
    lastMove = move;
    selection = null;
    pendingPromo = null;
    promoModal.hidden = true;

    var st = FC.status(state);

    if (mode === "offline") {
      playMoveSound(move, st);
      if (st.over) {
        onMoveShown(move);
        updateStrips();
        finishGame(st.result);
      } else {
        pendingOfflineMove = move;
        render();
        updateStrips();
        showCurtain(state.turn);
        updateHint();
      }
      return;
    }

    // online: 서버에 수를 기록(관측자가 다시 재생)
    var index = appliedMoveCount();
    if (roomRef) {
      var payload = { f: [from.r, from.c], t: [to.r, to.c], p: promo || null };
      var upd = {};
      upd["moves/" + index] = payload;
      upd["moveCount"] = index + 1;
      upd["turnStartedAt"] = firebase.database.ServerValue.TIMESTAMP;
      if (st.over) upd["result"] = { type: st.result.type, winner: st.result.winner || null };
      roomRef.update(upd);
    }
    predictedMoves = index + 1;

    playMoveSound(move, st);
    onMoveShown(move);
    if (st.over) finishGame(st.result);
    else { updateStrips(); updateHint(); }
  }

  var predictedMoves = 0;
  function appliedMoveCount() { return predictedMoves; }

  /* ---------------- curtain (offline) ---------------- */
  function showCurtain(color) {
    curtainVisible = true;
    offlineDeadline = null;
    curtainDisc.className = "curtain-disc " + color;
    curtainTitle.textContent = colorName(color) + " 차례입니다";
    curtainSub.textContent = "보드를 " + colorName(color) + " 플레이어에게 넘겨 주세요. 준비되면 아래 버튼을 누르세요.";
    curtain.hidden = false;
    selection = null;
    dragInfo = null;
    hoverTarget = null;
    if (canvas) canvas.classList.remove("dragging");
  }

  function dismissCurtain() {
    curtain.hidden = true;
    curtainVisible = false;
    if (timeLimit > 0) offlineDeadline = Date.now() + timeLimit * 1000;
    if (pendingOfflineMove) {
      var mv = pendingOfflineMove;
      pendingOfflineMove = null;
      onMoveShown(mv);
    }
    updateStrips();
    updateHint();
    requestRender();
  }

  /* ---------------- clock tick ---------------- */
  function tick() {
    if (!mode) return;
    updateStrips();

    if (over) return;
    if (timeLimit === 0) return;
    if (mode === "offline") {
      if (curtainVisible) return;
      var rem = remainingMs(state.turn);
      if (rem !== null && rem <= 0) {
        finishGame({ type: "timeout", winner: state.turn === "w" ? "b" : "w" });
      }
      return;
    }

    // online
    if (roomStatus !== "playing" || !turnStartedAt) return;
    var remOpp = timeLimit * 1000 - (serverNow() - turnStartedAt);
    if (remOpp <= 0 && state.turn !== myColor && !over && !timeoutWritten) {
      timeoutWritten = true;
      if (roomRef) {
        roomRef.update({ result: { type: "timeout", winner: myColor, by: "time" } });
      }
    }
  }

  /* ---------------- pointer / drag & drop ---------------- */
  function pointFromEvent(e) {
    var rect = canvas.getBoundingClientRect();
    var scale = size / rect.width;
    return { x: (e.clientX - rect.left) * scale, y: (e.clientY - rect.top) * scale };
  }

  function handleTapAt(pos) {
    if (!canMove()) return;
    if (!pos) {
      if (selection) selection = null;
      return;
    }

    var vis = computeVisibility(state.turn);
    if (!vis[pos.r][pos.c]) {
      if (selection) selection = null;
      return;
    }

    var piece = state.board[pos.r][pos.c];

    if (selection) {
      var isTarget = FC.legalMoves(state, state.turn).some(function (m) {
        return m.from.r === selection.r && m.from.c === selection.c &&
               m.to.r === pos.r && m.to.c === pos.c;
      });
      if (isTarget) { tryMove(selection, pos); return; }
      if (selection.r === pos.r && selection.c === pos.c) { selection = null; return; }
    }

    if (piece && FC.colorOf(piece) === state.turn) {
      selection = pos;
      return;
    }

    if (selection) selection = null;
  }

  function targetAt(from, pos) {
    if (!pos || !from) return false;
    var list = targetsFrom(from);
    for (var i = 0; i < list.length; i++) {
      if (list[i].to.r === pos.r && list[i].to.c === pos.c) return true;
    }
    return false;
  }

  function onPointerDown(e) {
    if (!mode) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (dragInfo) return;
    e.preventDefault();

    var pt = pointFromEvent(e);
    var pos = pointToCell(pt.x, pt.y);
    var own = false;
    if (pos && canMove()) {
      var piece = state.board[pos.r][pos.c];
      if (piece && FC.colorOf(piece) === state.turn) {
        var vis = computeVisibility(state.turn);
        own = !!vis[pos.r][pos.c];
      }
    }

    dragInfo = {
      pointerId: e.pointerId,
      start: pos,
      startClientX: e.clientX,
      startClientY: e.clientY,
      x: pt.x, y: pt.y,
      active: false,
      canDrag: own,
      piece: own ? state.board[pos.r][pos.c] : null,
      from: own ? pos : null
    };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  }

  function onPointerMove(e) {
    if (!dragInfo || e.pointerId !== dragInfo.pointerId) return;
    var pt = pointFromEvent(e);
    dragInfo.x = pt.x;
    dragInfo.y = pt.y;

    if (!dragInfo.active && dragInfo.canDrag) {
      var dx = e.clientX - dragInfo.startClientX;
      var dy = e.clientY - dragInfo.startClientY;
      if (Math.sqrt(dx * dx + dy * dy) > 8) {
        dragInfo.active = true;
        selection = dragInfo.from;
        canvas.classList.add("dragging");
        if (navigator.vibrate) { try { navigator.vibrate(8); } catch (err) {} }
      }
    }

    if (dragInfo.active) {
      e.preventDefault();
      var pos = pointToCell(pt.x, pt.y);
      hoverTarget = targetAt(dragInfo.from, pos) ? pos : null;
      requestRender();
    }
  }

  function onPointerUp(e) {
    if (!dragInfo || e.pointerId !== dragInfo.pointerId) return;
    var info = dragInfo;
    dragInfo = null;
    hoverTarget = null;
    try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
    canvas.classList.remove("dragging");

    if (info.active) {
      var pt = pointFromEvent(e);
      var pos = pointToCell(pt.x, pt.y);
      if (targetAt(info.from, pos)) {
        tryMove(info.from, pos);
      } else {
        // 불법 칸/보드 밖 → 제자리로 부드럽게 돌아온다.
        anims.push({ kind: "return", piece: info.piece, to: info.from, x: pt.x, y: pt.y, start: nowMs(), dur: 180 });
        selection = info.from;
        requestRender();
      }
      return;
    }

    handleTapAt(info.start);
    requestRender();
  }

  function onPointerCancel(e) {
    if (!dragInfo || e.pointerId !== dragInfo.pointerId) return;
    var info = dragInfo;
    dragInfo = null;
    hoverTarget = null;
    canvas.classList.remove("dragging");
    if (info.active) {
      anims.push({ kind: "return", piece: info.piece, to: info.from, x: info.x, y: info.y, start: nowMs(), dur: 180 });
      selection = info.from;
      requestRender();
    }
  }

  /* ---------------- promotion modal ---------------- */
  function showPromoArt(color) {
    for (var i = 0; i < promoButtons.length; i++) {
      var btn = promoButtons[i];
      var slot = btn.querySelector(".promo-art");
      if (!slot) continue;
      var promo = btn.getAttribute("data-promo");
      slot.innerHTML = pieceSvgMarkup((color || "w") + promo);
    }
  }

  promoButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (!pendingPromo) return;
      var promo = btn.getAttribute("data-promo");
      var target = { from: pendingPromo.from, to: pendingPromo.to };
      pendingPromo = null;
      commitMove(target.from, target.to, promo);
    });
  });

  /* ================= Firebase room ================= */
  function randomCode() {
    var s = "C";
    for (var i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return s;
  }

  function setRoomMsg(text) { roomMsg.textContent = text; }

  function detachRoom(silent) {
    if (roomRef && mySeat) {
      var key = mySeat === "host" ? "hostConnected" : "guestConnected";
      try {
        roomRef.child(key).onDisconnect().cancel();
        roomRef.child(key).set(false);
      } catch (err) {}
    }
    if (roomRef) { try { roomRef.off(); } catch (err) {} }
    roomRef = null;
    roomData = null;
    roomStatus = null;
    roomId = null;
    mySeat = null;
    appliedKey = "";
    appliedRound = -1;
    predictedMoves = 0;
    turnStartedAt = null;
    if (!silent) {
      roomCodeBox.hidden = true;
    }
  }

  function createRoom() {
    if (!hasFirebase) return;
    setRoomMsg("방을 만드는 중...");
    ensureAuth().then(function () {
      var code = randomCode();
      roomId = code;
      mySeat = "host";
      myColor = "w";
      flipped = false;
      appliedKey = "";
      appliedRound = -1;
      predictedMoves = 0;
      lastRound = -1;
      timeoutWritten = false;
      opponentLeftShown = false;
      roomRef = db.ref("rooms/" + code);

      roomRef.set({
        game: "fog-chess",
        createdAt: Date.now(),
        status: "waiting",
        round: 0,
        moveCount: 0,
        moves: null,
        timeLimit: timeLimit,
        turnStartedAt: null,
        result: null,
        hostConnected: true,
        guestConnected: null,
        hostRematch: false,
        guestRematch: false
      }).then(function () {
        roomRef.child("hostConnected").onDisconnect().set(false);
        roomCodeBox.hidden = false;
        roomCodeText.textContent = code;
        lobby.hidden = true;
        layout();
        setRoomMsg("방이 만들어졌습니다. 코드를 공유하세요.");
        listenToRoom();
        gameSec.hidden = false;
        updateStrips();
        updateHint();
      }).catch(function (err) {
        setRoomMsg("방을 만들지 못했습니다: " + (err && err.message ? err.message : "알 수 없는 오류"));
      });
    }).catch(function () {
      setRoomMsg("서버 인증에 실패했습니다. 잠시 후 다시 시도하세요.");
    });
  }

  function joinRoom() {
    if (!hasFirebase) return;
    var code = (roomCodeInput.value || "").trim().toUpperCase();
    if (!code) { setRoomMsg("방 코드를 입력하세요."); return; }
    setRoomMsg("입장하는 중...");

    ensureAuth().then(function () {
      var probe = db.ref("rooms/" + code);
      probe.once("value").then(function (snap) {
        var data = snap.val();
        if (!data) {
          setRoomMsg("존재하지 않는 방 코드입니다.");
          return;
        }
        if (data.game !== "fog-chess") {
          setRoomMsg("체스 방 코드가 아닙니다.");
          return;
        }
        if (data.guestConnected) {
          setRoomMsg("이미 상대가 입장한 방입니다.");
          return;
        }
        roomId = code;
        mySeat = "guest";
        appliedKey = "";
        appliedRound = -1;
        predictedMoves = 0;
        lastRound = -1;
        timeoutWritten = false;
        opponentLeftShown = false;
        roomRef = db.ref("rooms/" + code);
        var upd = { status: "playing", guestConnected: true };
        if (!data.turnStartedAt) upd.turnStartedAt = firebase.database.ServerValue.TIMESTAMP;
        roomRef.update(upd).then(function () {
          roomRef.child("guestConnected").onDisconnect().set(false);
          roomCodeBox.hidden = false;
          roomCodeText.textContent = code;
          roomCodeInput.value = "";
          lobby.hidden = true;
          layout();
          setRoomMsg("방에 입장했습니다!");
          listenToRoom();
        });
      }).catch(function (err) {
        setRoomMsg("방을 확인하지 못했습니다: " + (err && err.message ? err.message : "오류"));
      });
    }).catch(function () {
      setRoomMsg("서버 인증에 실패했습니다. 잠시 후 다시 시도하세요.");
    });
  }

  function readMoves(raw) {
    if (!raw) return [];
    var arr;
    if (Array.isArray(raw)) arr = raw.slice();
    else {
      arr = Object.keys(raw).sort(function (a, b) { return Number(a) - Number(b); }).map(function (k) { return raw[k]; });
    }
    return arr.filter(Boolean);
  }

  function replayMoves(moves) {
    var s = FC.initialState();
    var caps = { w: [], b: [] };
    var hist = [];
    for (var i = 0; i < moves.length; i++) {
      var raw = moves[i];
      if (!raw || !raw.f || !raw.t) break;
      var res = FC.play(s, { r: raw.f[0], c: raw.f[1] }, { r: raw.t[0], c: raw.t[1] }, raw.p || null);
      if (!res) break;
      if (res.move.captured) {
        caps[FC.colorOf(res.move.piece)].push(res.move.captured);
      }
      hist.push(res.move);
      s = res.state;
    }
    state = s;
    capturedBy = caps;
    moveHistory = hist;
    lastMove = hist.length ? hist[hist.length - 1] : null;
    predictedMoves = moves.length;
    return hist;
  }

  function listenToRoom() {
    if (!roomRef) return;
    roomRef.on("value", function (snap) {
      var data = snap.val();
      if (!data) return;
      if (data.game && data.game !== "fog-chess") return;
      roomData = data;
      applyRoomData(data);
    });
  }

  function applyRoomData(data) {
    if (roomId) lobby.hidden = true;
    var round = data.round || 0;
    var hostColor = round % 2 === 0 ? "w" : "b";
    var prevStatus = roomStatus;
    var newRound = false;

    if (round !== lastRound) {
      var hadRound = lastRound !== -1;
      lastRound = round;
      appliedRound = -1;
      if (over || hadRound) {
        over = null;
        revealAll = false;
        selection = null;
        hideResult();
        timeoutWritten = false;
        lastMove = null;
        moveHistory = [];
        anims = [];
        fog = null;
        fogReady = false;
        lastMoveAt = 0;
        captureAt = 0;
        hideToast();
        layout();
      }
      if (hadRound) newRound = true;
      opponentLeftShown = false;
    }
    myColor = mySeat === "host" ? hostColor : (hostColor === "w" ? "b" : "w");
    flipped = myColor === "b";

    if (typeof data.timeLimit === "number") timeLimit = data.timeLimit;
    roomStatus = data.status || "waiting";
    turnStartedAt = data.turnStartedAt || null;

    var moves = readMoves(data.moves);
    var key = round + ":" + moves.length;
    if (key !== appliedKey) {
      var sameRound = appliedRound === round;
      var prevCount = sameRound ? moveHistory.length : 0;
      appliedKey = key;
      appliedRound = round;
      var hist = replayMoves(moves);
      if (hist.length > 0 && (!sameRound || hist.length > prevCount)) {
        var latest = hist[hist.length - 1];
        playMoveSound(latest, FC.status(state));
        onMoveShown(latest);
      } else if (hist.length === 0) {
        anims = [];
        lastMoveAt = 0;
        captureAt = 0;
        hideToast();
      }
      if (selection && !state.board[selection.r][selection.c]) selection = null;
    }

    if (data.result) {
      if (!over || over.type !== data.result.type || over.winner !== (data.result.winner || null)) {
        var res = { type: data.result.type || "checkmate", winner: data.result.winner || null };
        res.round = round;
        finishGame(res);
      }
    }

    // 상대 접속 종료 감지
    var oppKey = mySeat === "host" ? "guestConnected" : "hostConnected";
    if (roomStatus === "playing" && data[oppKey] === false && !data.result && !opponentLeftShown) {
      opponentLeftShown = true;
      var leftRes = { type: "left", winner: myColor };
      leftRes.round = round;
      finishGame(leftRes);
    }

    // 양쪽 재대결 요청 → 방장이 판을 초기화
    if (mySeat === "host" && data.hostRematch && data.guestRematch) {
      roomRef.update({
        moves: null,
        moveCount: 0,
        result: null,
        round: round + 1,
        turnStartedAt: firebase.database.ServerValue.TIMESTAMP,
        hostRematch: false,
        guestRematch: false
      });
      return;
    }

    // 클라이언트가 결과를 놓친 경우(상대가 기록 전에 끊김) → 종국 상태를 직접 기록
    if (!data.result && roomStatus === "playing" && state.turn) {
      var st = FC.status(state);
      if (st.over) {
        roomRef.update({ result: { type: st.result.type, winner: st.result.winner || null } });
      }
    }

    btnResign.hidden = !(roomStatus === "playing" && !over);
    if (roomStatus === "playing") setRoomMsg("대전 중입니다.");

    if (roomStatus === "playing" && (prevStatus !== "playing" || newRound)) {
      playSound("start");
    }

    updateStrips();
    updateHint();
    render();
    ensureLoop();
  }

  /* ---------------- buttons ---------------- */
  btnOffline.addEventListener("click", enterOfflineMode);
  btnOnline.addEventListener("click", enterOnlineMode);
  btnExit.addEventListener("click", backToMenu);

  timeChips.forEach(function (chip) {
    chip.addEventListener("click", function () {
      timeChips.forEach(function (c) { c.classList.remove("active"); });
      chip.classList.add("active");
      timeLimit = Number(chip.getAttribute("data-time"));
    });
  });

  btnCreateRoom.addEventListener("click", createRoom);
  btnJoinRoom.addEventListener("click", joinRoom);
  roomCodeInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") joinRoom();
  });

  btnCopyCode.addEventListener("click", function () {
    if (!roomId) return;
    var text = roomId;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { setRoomMsg("방 코드를 복사했습니다."); },
        function () { setRoomMsg("방 코드: " + text); });
    } else {
      setRoomMsg("방 코드: " + text);
    }
  });

  btnResign.addEventListener("click", function () {
    if (!roomRef || !roomStatus || roomStatus !== "playing" || over) return;
    if (!window.confirm("기권하시겠습니까? 상대의 승리로 기록됩니다.")) return;
    var winner = myColor === "w" ? "b" : "w";
    roomRef.update({ result: { type: "resign", winner: winner } });
  });

  btnAgain.addEventListener("click", function () {
    if (mode === "offline") {
      hideResult();
      newOfflineGame();
      return;
    }
    if (!roomRef) return;
    if (!roomData) return;
    var oppKey = mySeat === "host" ? "guestConnected" : "hostConnected";
    if (roomData[oppKey] === false) {
      setRoomMsg("상대가 나가서 재대결할 수 없습니다. 새 방을 만들어 주세요.");
      return;
    }
    var key = mySeat === "host" ? "hostRematch" : "guestRematch";
    var upd = {};
    upd[key] = true;
    roomRef.update(upd);
    resultSub.textContent = "재대결 요청을 보냈습니다. 상대를 기다리는 중...";
  });

  btnLeave.addEventListener("click", backToMenu);

  btnNewOffline.addEventListener("click", function () {
    hideResult();
    newOfflineGame();
  });

  curtainBtn.addEventListener("click", dismissCurtain);

  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  canvas.addEventListener("pointermove", onPointerMove, { passive: false });
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });

  window.addEventListener("resize", function () { if (mode) layout(); });
  window.addEventListener("orientationchange", function () { setTimeout(function () { if (mode) layout(); }, 250); });

  /* ---------------- boot ---------------- */
  function boot() {
    layout();
    showPromoArt("w");
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        spriteCache = {};
        render();
        try {
          document.fonts.load('16px "Noto Sans Symbols 2"').then(function () {
            spriteCache = {};
            render();
          }).catch(function () {});
        } catch (err) {}
      });
    }
  }

  // 디버그/검증용 읽기 전용 핸들
  window.FogChessApp = {
    getState: function () { return FC.toFen(state); },
    getVisibility: function () { return computeVisibility(viewColor()); },
    getMode: function () { return mode; },
    getResult: function () { return over; },
    getRoom: function () { return { id: roomId, seat: mySeat, color: myColor, status: roomStatus }; },
    getHistory: function () { return moveHistory.slice(); },
    getLastMove: function () {
      if (!lastMove) return null;
      return { from: lastMove.from, to: lastMove.to, captured: lastMove.captured || null, piece: lastMove.piece || null };
    },
    getSelection: function () { return selection ? { r: selection.r, c: selection.c } : null; },
    getGeometry: function () { return { size: size, margin: margin, cell: cell, flipped: flipped }; },
    getSound: function () { return { on: soundOn, ctx: audioCtx ? audioCtx.state : null, pageActive: pageActive, gain: audioMaster ? audioMaster.gain.value : null }; },
    getDrag: function () { return dragInfo ? { active: dragInfo.active, from: dragInfo.from } : null; },
    engine: FC
  };

  boot();
  setInterval(tick, 250);
})();
