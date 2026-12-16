/* 안개 체스 브라우저 자가검증 하네스 ( ?selftest=full | preview | layout 일 때만 로드 ) */
(function () {
  "use strict";
  var params = new URLSearchParams(location.search);
  var mode = params.get("selftest") || "full";
  var result = { mode: mode, done: false, pass: 0, fails: [], steps: [] };
  window.__selftestResult = result;

  function ok(cond, name) {
    if (cond) result.pass++;
    else result.fails.push(name);
    result.steps.push((cond ? "PASS " : "FAIL ") + name);
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function app() { return window.FogChessApp; }
  function cv() { return document.getElementById("board"); }
  function $id(id) { return document.getElementById(id); }
  function txt(id) { var e = $id(id); return e ? e.textContent : ""; }

  function center(name) {
    var g = app().getGeometry();
    var row = 8 - Number(name[1]), col = "abcdefgh".indexOf(name[0]);
    if (g.flipped) { row = 7 - row; col = 7 - col; }
    var r = cv().getBoundingClientRect();
    return { x: r.left + g.margin + col * g.cell + g.cell / 2, y: r.top + g.margin + row * g.cell + g.cell / 2 };
  }

  function fire(type, x, y, opts) {
    opts = opts || {};
    var init = {
      bubbles: true, cancelable: true, clientX: x, clientY: y,
      pointerId: opts.pointerId || 77, pointerType: opts.pointerType || "mouse",
      isPrimary: true, button: 0,
      buttons: (type === "pointerup" || type === "pointercancel") ? 0 : 1
    };
    cv().dispatchEvent(new PointerEvent(type, init));
  }

  async function drag(fromName, toName, opts) {
    opts = opts || {};
    var a = center(fromName);
    var b = (toName === "OUT" || !toName) ? (opts.to || { x: a.x - 100, y: a.y - 100 }) : center(toName);
    fire("pointerdown", a.x, a.y, opts);
    await sleep(25);
    var steps = 5;
    for (var i = 1; i <= steps; i++) {
      var t = i / steps;
      fire("pointermove", a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, opts);
      await sleep(16);
    }
    if (opts.hold) return { from: a, to: b };
    if (opts.cancel) fire("pointercancel", b.x, b.y, opts);
    else fire("pointerup", b.x, b.y, opts);
    await sleep(70);
    return { from: a, to: b };
  }

  async function clickId(id) {
    var el = $id(id);
    if (el) el.click();
    await sleep(70);
  }

  async function dismiss() {
    await clickId("curtain-btn");
    await sleep(380);
  }

  function visAt(name) {
    var v = app().getVisibility();
    return v[8 - Number(name[1])]["abcdefgh".indexOf(name[0])];
  }

  async function runFull() {
    var chip0 = document.querySelector('#time-chips .chip[data-time="0"]');
    if (chip0) chip0.click();
    await sleep(40);
    await clickId("btn-offline");
    await sleep(250);
    await clickId("curtain-btn");
    await sleep(300);

    // 1) 합법 드래그 e2 → e4 (드래그 중 상태 포함)
    var a = center("e2"), b = center("e4");
    fire("pointerdown", a.x, a.y);
    await sleep(25);
    fire("pointermove", a.x + 3, a.y - 30);
    await sleep(25);
    fire("pointermove", b.x, b.y);
    await sleep(60);
    var mid = app().getDrag();
    ok(mid && mid.active === true && mid.from && mid.from.r === 6 && mid.from.c === 4, "드래그 중 active + from=e2");
    ok(cv().classList.contains("dragging"), "드래그 중 canvas.dragging 클래스");
    fire("pointerup", b.x, b.y);
    await sleep(260);
    ok(app().getState().indexOf("/4P3/8/PPPP1PPP/") >= 0, "드래그 e2→e4 반영: " + app().getState());
    ok(app().getHistory().length === 1, "history 1수");
    ok($id("curtain").hidden === false, "이동 후 가림막 표시");

    // 흑 차례 시야: 백 첫 수(e2·e4) 공개
    await dismiss();
    ok(visAt("e2") === true && visAt("e4") === true, "흑 첫 턴: e2·e4 공개(백 첫 수)");

    // 2) 흑 e7→e6 (드래그)
    await drag("e7", "e6");
    await sleep(180);
    ok(app().getHistory().length === 2, "흑 e7→e6 후 history 2");
    await dismiss();

    // 3) 백 e4→e5
    await drag("e4", "e5");
    await sleep(180);
    await dismiss();

    // 4) 흑 d7→d5
    await drag("d7", "d5");
    await sleep(180);
    await dismiss();

    // 흰 시야: 막힌 폰(e5) 앞 칸 e6 공개
    var st = app().engine.fromFen(app().getState());
    var legal = app().engine.legalMoves(st);
    var hasE5E6 = legal.some(function (m) { return m.from.r === 3 && m.from.c === 4 && m.to.r === 2 && m.to.c === 4; });
    ok(!hasE5E6, "e5 폰은 e6(흑 폰)으로 합법 이동 불가");
    ok(st.board[2][4] === "bP", "e6에 흑 폰 존재");
    ok(visAt("e6") === true, "막힌 폰 앞 칸 e6 시야 공개");

    // 5) 불법 드래그 e5→e6 → 제자리
    var before = app().getState();
    await drag("e5", "e6");
    await sleep(260);
    ok(app().getState() === before, "불법 칸 드롭 시 상태 불변");
    var sel = app().getSelection();
    ok(sel && sel.r === 3 && sel.c === 4, "불법 드롭 후 선택 e5 유지");

    // 6) 보드 밖 드롭 → 제자리
    var r = cv().getBoundingClientRect();
    await drag("e5", "OUT", { to: { x: r.left + 4, y: r.top + 4 } });
    await sleep(260);
    ok(app().getState() === before, "보드 밖 드롭 시 상태 불변");

    // 7) pointercancel → 이동 없음 (g1→f3)
    await drag("g1", "f3", { cancel: true });
    await sleep(240);
    ok(app().getState() === before, "pointercancel 시 이동 없음");
    sel = app().getSelection();
    ok(sel && sel.r === 7 && sel.c === 6, "pointercancel 후 선택 g1 유지");

    // 8) 터치 포인터 드래그 g1→f3
    await drag("g1", "f3", { pointerType: "touch", pointerId: 88 });
    await sleep(260);
    ok(app().getHistory().length === 5, "터치 드래그 g1→f3 적용(history 5)");

    // 9) 음소거 토글
    var snd = app().getSound();
    ok(snd.on === true && snd.ctx !== null, "오디오 객체 준비됨(" + snd.ctx + ")");
    var sb = $id("btn-sound");
    sb.click(); await sleep(50);
    ok(app().getSound().on === false && sb.classList.contains("muted") && sb.getAttribute("aria-pressed") === "false", "음소거 버튼 → off");
    sb.click(); await sleep(50);
    ok(app().getSound().on === true && sb.getAttribute("aria-pressed") === "true", "음소거 버튼 → on");

    // 10) 새 게임 리셋 → 포획 시나리오 1.e4 d5 2.exd5
    await clickId("btn-new-offline");
    await sleep(180);
    ok(app().getHistory().length === 0 && app().getState() === app().engine.START_FEN, "새 게임 초기화");
    await clickId("curtain-btn"); await sleep(220);
    await drag("e2", "e4"); await sleep(160); await dismiss();
    await drag("d7", "d5"); await sleep(160); await dismiss();
    await drag("e4", "d5"); await sleep(240);
    var lm = app().getLastMove();
    ok(app().getHistory().length === 3 && lm && lm.captured === "bP", "e4xd5 포획 성립");
    await dismiss();

    var toastEl = $id("capture-toast");
    ok(toastEl.hidden === false && toastEl.classList.contains("show"), "포획 토스트 표시");
    ok(txt("capture-toast-text").indexOf("잡았어요") >= 0, "토스트 문구: " + txt("capture-toast-text"));
    var st2 = app().engine.fromFen(app().getState());
    var plain = app().engine.visibility(st2, "b");
    ok(plain[4][4] === false, "포획 공개 전(기존 규칙)엔 e4 안개");
    ok(visAt("e4") === true, "포획 후 흑 시야: 공격자 출발칸 e4 공개");
    ok(visAt("d5") === true, "포획 후 흑 시야: 잡힌 칸 d5 공개");

    result.done = true;
  }

  async function runPreview() {
    var chip0 = document.querySelector('#time-chips .chip[data-time="0"]');
    if (chip0) chip0.click();
    await sleep(30);
    await clickId("btn-offline");
    await sleep(250);
    await clickId("curtain-btn");
    await sleep(300);
    var a = center("e2"), b = center("e4");
    fire("pointerdown", a.x, a.y);
    await sleep(30);
    fire("pointermove", a.x + 4, a.y - 40);
    await sleep(60);
    fire("pointermove", b.x + 8, b.y + 6);
    await sleep(120);
    result.preview = { drag: app().getDrag(), sel: app().getSelection() };
    result.done = true;
    // pointerup 하지 않고 드래그 상태 유지 (스크린샷용)
  }

  async function runLayout() {
    var url = location.pathname + "?embed=1&v=" + Date.now();
    var ifr = document.createElement("iframe");
    ifr.style.cssText = "position:fixed;left:0;top:0;width:360px;height:640px;border:0;z-index:9999;background:#fff;box-shadow:0 0 0 2px #333";
    ifr.src = url;
    document.body.appendChild(ifr);
    await new Promise(function (res) { ifr.onload = function () { setTimeout(res, 500); }; });
    var doc = ifr.contentDocument, win = ifr.contentWindow;
    function metrics(tag) {
      var se = doc.scrollingElement || doc.documentElement;
      result.steps.push(tag + ": scrollH=" + se.scrollHeight + ", innerH=" + win.innerHeight + ", cardH=" + (doc.getElementById("card").offsetHeight));
      ok(se.scrollHeight <= win.innerHeight + 1, tag + " 360x640 세로 스크롤 없음 (" + se.scrollHeight + "<=" + win.innerHeight + ")");
    }
    metrics("setup");
    doc.getElementById("btn-offline").click();
    await sleep(250);
    metrics("curtain");
    doc.getElementById("curtain-btn").click();
    await sleep(350);
    metrics("game-white");
    var br = doc.getElementById("board").getBoundingClientRect();
    result.steps.push("board " + br.width + "x" + br.height);
    ok(br.width <= 360 && br.height <= 640 && br.width >= 200, "보드가 360x640 안에 맞게 조정");

    // 360x640에서 클릭 이동으로 Fool's Mate까지 → 결과 바가 떠도 스크롤 없는지
    function icenter(name) {
      var g = win.FogChessApp.getGeometry();
      var row = 8 - Number(name[1]), col = "abcdefgh".indexOf(name[0]);
      if (g.flipped) { row = 7 - row; col = 7 - col; }
      var r = doc.getElementById("board").getBoundingClientRect();
      return { x: r.left + g.margin + col * g.cell + g.cell / 2, y: r.top + g.margin + row * g.cell + g.cell / 2 };
    }
    function itap(name) {
      var p = icenter(name);
      var c = doc.getElementById("board");
      var PE = win.PointerEvent;
      c.dispatchEvent(new PE("pointerdown", { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, pointerId: 5, pointerType: "mouse", button: 0, buttons: 1 }));
      c.dispatchEvent(new PE("pointerup", { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, pointerId: 5, pointerType: "mouse", button: 0, buttons: 0 }));
    }
    async function imove(from, to) {
      itap(from); await sleep(20); itap(to); await sleep(120);
      if (!doc.getElementById("curtain").hidden) { doc.getElementById("curtain-btn").click(); await sleep(120); }
    }
    await imove("f2", "f3");
    await imove("e7", "e5");
    await imove("g2", "g4");
    await imove("d8", "h4");
    await sleep(350);
    ok(doc.getElementById("result-bar").hidden === false, "Fool's Mate 결과 바 표시");
    ok(doc.getElementById("result-title").textContent === "체크메이트", "체크메이트 제목");
    metrics("result-bar");
    doc.getElementById("btn-exit").click();
    await sleep(200);
    doc.getElementById("btn-online").click();
    await sleep(250);
    metrics("online-lobby");
    result.done = true;
  }

  async function runCaptureView() {
    var chip0 = document.querySelector('#time-chips .chip[data-time="0"]');
    if (chip0) chip0.click();
    await sleep(20);
    await clickId("btn-offline"); await sleep(220);
    await clickId("curtain-btn"); await sleep(220);
    await drag("e2", "e4"); await sleep(120); await dismiss();
    await drag("d7", "d5"); await sleep(120); await dismiss();
    await drag("e4", "d5"); await sleep(180); await dismiss();
    result.done = true;
  }

  window.addEventListener("load", function () {
    setTimeout(function () {
      var fn = mode === "preview" ? runPreview : (mode === "layout" ? runLayout : (mode === "captureview" ? runCaptureView : runFull));
      Promise.resolve().then(fn).catch(function (err) {
        result.error = String(err && err.stack ? err.stack : err);
        result.done = true;
      });
    }, 350);
  });
})();
