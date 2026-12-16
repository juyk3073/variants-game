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
     나머지는 전부 안개.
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

  function visibility(s, color) {
    var vis = emptyGrid(false), r, c, i;
    var b = s.board;

    for (r = 0; r < 8; r++) {
      for (c = 0; c < 8; c++) {
        if (b[r][c] && colorOf(b[r][c]) === color) vis[r][c] = true;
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
  var GLYPH = { K: "♚", Q: "♛", R: "♜", B: "♝", N: "♞", P: "♟" };
  var VALUE = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
  var CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  var THEME = {
    frame: "#2b2118",
    light: "#e8d6b0",
    dark: "#b3854e",
    fogA: "#111111",
    fogB: "#161616",
    grid: "rgba(70, 48, 26, 0.28)",
    gridFog: "rgba(255, 255, 255, 0.045)",
    label: "rgba(246, 236, 214, 0.5)",
    select: "rgba(168, 71, 31, 0.30)",
    dot: "rgba(40, 32, 18, 0.42)",
    ring: "rgba(168, 71, 31, 0.9)",
    lastFrom: "rgba(168, 71, 31, 0.14)",
    lastTo: "rgba(168, 71, 31, 0.30)",
    check: "rgba(214, 48, 38, 0.55)"
  };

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

  /* ---------------- state ---------------- */
  var mode = null;                 // 'offline' | 'online' | null
  var timeLimit = 60;              // 0 = 무제한
  var state = FC.initialState();
  var flipped = false;             // true면 흑이 아래
  var myColor = "w";
  var selection = null;            // {r,c}
  var over = null;                 // {type, winner}
  var revealAll = false;
  var lastMove = null;             // {from,to}
  var capturedBy = { w: [], b: [] };
  var wins = { w: 0, b: 0 };
  var pendingPromo = null;         // {from,to}

  var size = 0, margin = 0, cell = 0;
  var curtainVisible = false;
  var offlineDeadline = null;

  var roomRef = null, roomId = null, mySeat = null, roomData = null;
  var roomStatus = null;
  var appliedKey = "";
  var turnStartedAt = null;
  var timeoutWritten = false;
  var opponentLeftShown = false;
  var lastRound = -1;

  // 온라인 대전 상태
  var isMine = function (p) { return !!p && FC.colorOf(p) === myColor; };

  /* ---------------- layout ---------------- */
  function layout() {
    if (gameSec.hidden) return;
    var cs = window.getComputedStyle(card);
    var innerW = card.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);

    // 보드를 잠시 작게 만들어 "보드를 뺀 나머지 높이(chrome)"를 정확히 잰다.
    canvas.style.width = "40px";
    canvas.style.height = "40px";
    var chrome = card.offsetHeight - boardWrap.offsetHeight;

    var availH = (window.innerHeight || 760) - chrome - 6;
    var target = Math.floor(Math.min(innerW, Math.max(220, availH), 540));
    if (!isFinite(target) || target < 180) target = Math.min(innerW, 540);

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
  }

  /* ---------------- geometry ---------------- */
  function disp(r, c) { return flipped ? { r: 7 - r, c: 7 - c } : { r: r, c: c }; }
  function undisp(dr, dc) { return flipped ? { r: 7 - dr, c: 7 - dc } : { r: dr, c: dc }; }

  function cellRect(dr, dc) {
    return { x: margin + dc * cell, y: margin + dr * cell, w: cell, h: cell };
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
    return FC.visibility(state, color);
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

  /* ---------------- render ---------------- */
  function render() {
    if (!size) return;
    var view = viewColor();
    var vis = computeVisibility(view);
    var targets = targetsFrom(selection);
    var destMap = {};
    for (var t = 0; t < targets.length; t++) {
      var key = targets[t].to.r + "," + targets[t].to.c;
      destMap[key] = targets[t];
    }

    ctx.clearRect(0, 0, size, size);

    // 보드 프레임
    ctx.fillStyle = THEME.frame;
    roundRect(0, 0, size, size, 10);
    ctx.fill();

    var dr, dc, r, c, rect, isLight;

    // 사각형
    for (dr = 0; dr < 8; dr++) {
      for (dc = 0; dc < 8; dc++) {
        var pos = undisp(dr, dc);
        rect = cellRect(dr, dc);
        isLight = (pos.r + pos.c) % 2 === 0;
        ctx.fillStyle = isLight ? THEME.light : THEME.dark;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
    }

    // 마지막 수 표시 (보이는 칸만)
    if (lastMove) {
      if (vis[lastMove.from.r][lastMove.from.c]) {
        rect = cellRect(disp(lastMove.from.r, lastMove.from.c).r, disp(lastMove.from.r, lastMove.from.c).c);
        ctx.fillStyle = THEME.lastFrom;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
      if (vis[lastMove.to.r][lastMove.to.c]) {
        rect = cellRect(disp(lastMove.to.r, lastMove.to.c).r, disp(lastMove.to.r, lastMove.to.c).c);
        ctx.fillStyle = THEME.lastTo;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
    }

    // 선택 칸
    if (selection) {
      var dsel = disp(selection.r, selection.c);
      rect = cellRect(dsel.r, dsel.c);
      ctx.fillStyle = THEME.select;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    }

    // 체크 표시 (내 킹)
    if (!over && FC.inCheck(state, view)) {
      var king = FC.findKing(state.board, view);
      if (king) {
        var dk = disp(king.r, king.c);
        rect = cellRect(dk.r, dk.c);
        var grad = ctx.createRadialGradient(
          rect.x + cell / 2, rect.y + cell / 2, cell * 0.1,
          rect.x + cell / 2, rect.y + cell / 2, cell * 0.62
        );
        grad.addColorStop(0, THEME.check);
        grad.addColorStop(1, "rgba(214,48,38,0)");
        ctx.fillStyle = grad;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
    }

    // 합법수 표시
    for (var dk2 in destMap) {
      if (!Object.prototype.hasOwnProperty.call(destMap, dk2)) continue;
      var parts = dk2.split(",");
      var tr = Number(parts[0]), tc = Number(parts[1]);
      var d = disp(tr, tc);
      rect = cellRect(d.r, d.c);
      var cx = rect.x + cell / 2, cy = rect.y + cell / 2;
      if (!state.board[tr][tc]) {
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(2.5, cell * 0.13), 0, Math.PI * 2);
        ctx.fillStyle = THEME.dot;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.lineWidth = Math.max(2, cell * 0.07);
        ctx.strokeStyle = THEME.ring;
        ctx.arc(cx, cy, cell * 0.41, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 기물 (보이는 칸만)
    for (r = 0; r < 8; r++) {
      for (c = 0; c < 8; c++) {
        var p = state.board[r][c];
        if (!p) continue;
        if (!vis[r][c]) continue;
        drawPiece(r, c, p);
      }
    }

    // 안개
    for (dr = 0; dr < 8; dr++) {
      for (dc = 0; dc < 8; dc++) {
        var pos2 = undisp(dr, dc);
        if (vis[pos2.r][pos2.c]) continue;
        rect = cellRect(dr, dc);
        ctx.fillStyle = (pos2.r + pos2.c) % 2 === 0 ? THEME.fogA : THEME.fogB;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
    }

    // 격자
    ctx.lineWidth = 1;
    for (dr = 0; dr < 8; dr++) {
      for (dc = 0; dc < 8; dc++) {
        var pos3 = undisp(dr, dc);
        rect = cellRect(dr, dc);
        ctx.strokeStyle = vis[pos3.r][pos3.c] ? THEME.grid : THEME.gridFog;
        ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
      }
    }

    // 좌표 라벨
    ctx.font = Math.max(8, Math.round(size * 0.022)) + 'px "Noto Sans KR", sans-serif';
    ctx.fillStyle = THEME.label;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (var i = 0; i < 8; i++) {
      var filePos = undisp(7, i);
      ctx.fillText("abcdefgh"[filePos.c], margin + i * cell + cell / 2, size - margin / 2);
      var rankPos = undisp(i, 0);
      ctx.fillText(String(8 - rankPos.r), margin / 2, margin + i * cell + cell / 2);
    }
  }

  function roundRect(x, y, w, h, r) {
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

  function drawPiece(r, c, piece) {
    var d = disp(r, c);
    var rect = cellRect(d.r, d.c);
    var cx = rect.x + cell / 2;
    var cy = rect.y + cell / 2 + cell * 0.02;
    var white = FC.colorOf(piece) === "w";
    var glyph = GLYPH[FC.typeOf(piece)] || "?";

    ctx.font = Math.round(cell * 0.84) + 'px "Noto Sans Symbols 2", "Segoe UI Symbol", "DejaVu Sans", serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = "rgba(0,0,0,0.26)";
    ctx.fillText(glyph, cx + cell * 0.025, cy + cell * 0.045);

    ctx.fillStyle = white ? "#fdf8ec" : "#221a12";
    ctx.fillText(glyph, cx, cy);

    ctx.lineWidth = Math.max(1, cell * 0.035);
    ctx.strokeStyle = white ? "rgba(58, 40, 20, 0.75)" : "rgba(238, 226, 200, 0.5)";
    ctx.strokeText(glyph, cx, cy);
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
      return '<span class="cap-' + FC.colorOf(p) + '">' + (GLYPH[FC.typeOf(p)] || "") + "</span>";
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
        msg = colorName(state.turn) + " 차례 — 기물을 선택하세요.";
        strong = true;
        if (FC.inCheck(state, state.turn)) msg = "체크! " + colorName(state.turn) + " 킹을 지켜야 합니다.";
      }
    } else if (mode === "online") {
      if (roomStatus !== "playing") {
        msg = roomId ? "상대를 기다리는 중입니다. 방 코드를 공유하세요." : "방을 만들거나 상대의 코드를 입력하세요.";
      } else if (state.turn === myColor) {
        msg = "당신의 차례입니다 (" + colorName(myColor) + ") — 기물을 선택하세요.";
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
    lastRound = -1;
    turnStartedAt = null;
    timeoutWritten = false;
    opponentLeftShown = false;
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
    curtain.hidden = true;
    curtainVisible = false;
    promoModal.hidden = true;
    gameSec.hidden = true;
    setupSec.hidden = false;
    layout();
  }

  function resetScores() { wins = { w: 0, b: 0 }; }

  function finishGame(res) {
    if (over && over.type === res.type && over.winner === res.winner) return;
    over = res;
    revealAll = true;
    selection = null;
    offlineDeadline = null;
    if (curtainVisible) { curtain.hidden = true; curtainVisible = false; }
    if (res.winner && res.type !== "left") wins[res.winner] = (wins[res.winner] || 0) + 1;

    var head = resultHeadline(res);
    resultMark.textContent = head.mark;
    resultTitle.textContent = head.title;
    resultSub.textContent = resultLine(res);
    resultBar.hidden = false;

    updateStrips();
    updateHint();
    render();
  }

  function hideResult() { resultBar.hidden = true; }

  /* ---------------- movement ---------------- */
  function selectCell(cellPos) {
    selection = cellPos;
    render();
  }

  function tryMove(from, to) {
    if (!canMove()) return false;
    var moves = FC.legalMoves(state, state.turn).filter(function (m) {
      return m.from.r === from.r && m.from.c === from.c && m.to.r === to.r && m.to.c === to.c;
    });
    if (!moves.length) return false;
    if (moves.length > 1 && moves[0].promo) {
      pendingPromo = { from: from, to: to };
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
    lastMove = { from: move.from, to: move.to };
    selection = null;
    pendingPromo = null;
    promoModal.hidden = true;

    var st = FC.status(state);

    if (mode === "offline") {
      render();
      updateStrips();
      if (st.over) {
        finishGame(st.result);
      } else {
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

    if (st.over) finishGame(st.result);
    else { render(); updateStrips(); updateHint(); }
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
  }

  function dismissCurtain() {
    curtain.hidden = true;
    curtainVisible = false;
    if (timeLimit > 0) offlineDeadline = Date.now() + timeLimit * 1000;
    render();
    updateStrips();
    updateHint();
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

  /* ---------------- pointer ---------------- */
  function pointFromEvent(e) {
    var rect = canvas.getBoundingClientRect();
    var scale = size / rect.width;
    return { x: (e.clientX - rect.left) * scale, y: (e.clientY - rect.top) * scale };
  }

  function handleTap(e) {
    if (!mode) return;
    e.preventDefault();
    if (!canMove()) return;
    var pt = pointFromEvent(e);
    var pos = pointToCell(pt.x, pt.y);
    if (!pos) return;

    var vis = computeVisibility(state.turn);
    if (!vis[pos.r][pos.c]) return; // 안개 칸은 조작 불가

    var piece = state.board[pos.r][pos.c];

    if (selection) {
      var isTarget = FC.legalMoves(state, state.turn).some(function (m) {
        return m.from.r === selection.r && m.from.c === selection.c &&
               m.to.r === pos.r && m.to.c === pos.c;
      });
      if (isTarget) { tryMove(selection, pos); return; }
    }

    if (piece && FC.colorOf(piece) === state.turn) {
      if (selection && selection.r === pos.r && selection.c === pos.c) {
        selection = null;
        render();
      } else {
        selectCell(pos);
      }
      return;
    }

    if (selection) { selection = null; render(); }
  }

  /* ---------------- promotion modal ---------------- */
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
    var last = null;
    for (var i = 0; i < moves.length; i++) {
      var raw = moves[i];
      if (!raw || !raw.f || !raw.t) break;
      var res = FC.play(s, { r: raw.f[0], c: raw.f[1] }, { r: raw.t[0], c: raw.t[1] }, raw.p || null);
      if (!res) break;
      if (res.move.captured) {
        caps[FC.colorOf(res.move.piece)].push(res.move.captured);
      }
      last = { from: res.move.from, to: res.move.to };
      s = res.state;
    }
    state = s;
    capturedBy = caps;
    lastMove = last;
    predictedMoves = moves.length;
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

    if (round !== lastRound) {
      lastRound = round;
      if (over) {
        over = null;
        revealAll = false;
        selection = null;
        hideResult();
        timeoutWritten = false;
      }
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
      appliedKey = key;
      replayMoves(moves);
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

    updateStrips();
    updateHint();
    render();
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

  canvas.addEventListener("pointerdown", handleTap, { passive: false });
  canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });

  window.addEventListener("resize", function () { if (mode) layout(); });
  window.addEventListener("orientationchange", function () { setTimeout(function () { if (mode) layout(); }, 250); });

  /* ---------------- boot ---------------- */
  function boot() {
    layout();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        render();
        try {
          document.fonts.load('16px "Noto Sans Symbols 2"').then(function () { render(); }).catch(function () {});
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
    engine: FC
  };

  boot();
  setInterval(tick, 250);
})();
