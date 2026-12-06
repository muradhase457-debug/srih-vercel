/* Pull-chain lamp: day / night toggle.
   - drag the bulb down and let go (or tap / press Enter or Space) to flip the theme
   - rope physics: stretchy cord + pendulum swing with damping, runs only while moving
   - theme change: circular reveal growing out of the bulb (View Transitions),
     with a colour cross-fade fallback for browsers that do not have it */
(function () {
  "use strict";
  var root = document.documentElement;
  var lamp = document.getElementById("plamp");
  var hit = document.getElementById("plampHit");
  var bulb = document.getElementById("plampBulb");
  var cA = document.getElementById("plampCordA");
  var cB = document.getElementById("plampCordB");
  if (!lamp || !hit || !bulb || !cA || !cB) return;

  var mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var mqDark = window.matchMedia("(prefers-color-scheme: dark)");

  /* ---------- geometry (px, relative to the lamp box) ---------- */
  var AX = 48, AY = -6;          // where the cord is fixed (just above the screen)
  var REST = 82;                 // cord length at rest
  var HIT_W = 26, HIT_T = 6;     // grab box offset from the bulb origin
  var GLASS_Y = 31;              // centre of the glass, below the bulb origin

  /* ---------- physics ---------- */
  var G = 2400, K = 700, L0 = REST - G / K;
  var CR = 11, CT = 1.6;         // radial / sideways damping
  var MAXP = 62, MAXX = 32, ARM = 24;

  var p = { x: 0, y: REST }, v = { x: 0, y: 0 };
  var tgt = { x: 0, y: REST }, grab = { x: 0, y: 0 };
  var mode = "idle";             // idle | drag | tween
  var raf = 0, last = 0;
  var dragId = null, armed = false, moved = 0, startT = 0, sx = 0, sy = 0;
  var tw = null;

  function render() {
    var bx = AX + p.x, by = AY + p.y;
    var ang = -Math.atan2(p.x, p.y) * 57.29578;
    var d = "M" + AX + " " + AY + "L" + bx.toFixed(2) + " " + by.toFixed(2);
    cA.setAttribute("d", d);
    cB.setAttribute("d", d);
    bulb.setAttribute("transform", "translate(" + bx.toFixed(2) + " " + by.toFixed(2) + ") rotate(" + ang.toFixed(2) + ")");
    hit.style.transform = "translate(" + (bx - HIT_W).toFixed(1) + "px," + (by - HIT_T).toFixed(1) + "px)";
  }

  function physics(dt) {
    var n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n;
    for (var i = 0; i < n; i++) {
      var r = Math.sqrt(p.x * p.x + p.y * p.y) || 1e-6;
      var ux = p.x / r, uy = p.y / r;
      var vr = v.x * ux + v.y * uy;
      var tx = v.x - vr * ux, ty = v.y - vr * uy;
      var f = -K * (r - L0) - CR * vr;
      v.x += (f * ux - CT * tx) * h;
      v.y += (G + f * uy - CT * ty) * h;
      p.x += v.x * h;
      p.y += v.y * h;
    }
  }

  function followStep(dt) {
    var k = 1 - Math.exp(-dt * 38);
    var nx = p.x + (tgt.x - p.x) * k, ny = p.y + (tgt.y - p.y) * k;
    if (dt > 0) {
      v.x = v.x * 0.6 + ((nx - p.x) / dt) * 0.4;
      v.y = v.y * 0.6 + ((ny - p.y) / dt) * 0.4;
    }
    p.x = nx; p.y = ny;
    var pull = p.y - REST;
    if (!armed && pull >= ARM) { armed = true; buzz(10); }
    else if (armed && pull < ARM - 6) armed = false;
  }

  function tweenStep(t) {
    var u = Math.min(1, (t - tw.t0) / tw.ms);
    var e = 1 - Math.pow(1 - u, 3);
    var ny = REST + tw.depth * e;
    var dt = Math.max(1e-3, (t - tw.prev) / 1000);
    v.x = 0; v.y = (ny - p.y) / dt; p.x = 0; p.y = ny; tw.prev = t;
    if (u >= 1) {
      var fire = tw.fire; tw = null; mode = "idle"; v.y = 0;
      if (fire) toggle();
    }
  }

  function settled() {
    var dx = p.x, dy = p.y - REST;
    return v.x * v.x + v.y * v.y < 4 && dx * dx + dy * dy < 0.09;
  }

  function frame(t) {
    raf = 0;
    var dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
    last = t;
    if (mode === "drag") followStep(dt);
    else if (mode === "tween") tweenStep(t);
    else physics(dt);
    render();
    if (mode === "idle" && settled()) {
      p.x = 0; p.y = REST; v.x = 0; v.y = 0; render();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function kick() {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

  function pullAnim(depth, ms, fire) {
    if (mode === "tween" || mode === "drag") return;
    tw = { t0: performance.now(), prev: performance.now(), ms: ms, depth: depth, fire: fire };
    mode = "tween";
    kick();
  }

  /* ---------- pointer / keyboard ---------- */
  hit.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (mode === "tween") return;
    e.preventDefault();
    try { hit.setPointerCapture(e.pointerId); } catch (_) {}
    var r = lamp.getBoundingClientRect();
    grab.x = (e.clientX - r.left) - (AX + p.x);
    grab.y = (e.clientY - r.top) - (AY + p.y);
    dragId = e.pointerId;
    mode = "drag"; armed = false; moved = 0;
    startT = e.timeStamp; sx = e.clientX; sy = e.clientY;
    tgt.x = p.x; tgt.y = p.y;
    hit.classList.add("grab");
    kick();
  });

  hit.addEventListener("pointermove", function (e) {
    if (e.pointerId !== dragId) return;
    var r = lamp.getBoundingClientRect();
    var relx = (e.clientX - r.left) - grab.x - AX;
    var rely = (e.clientY - r.top) - grab.y - AY;
    var dy = rely - REST;
    var ey = dy > 0 ? MAXP * (1 - Math.exp(-dy / MAXP)) : -8 * (1 - Math.exp(dy / 8));
    var ex = MAXX * Math.tanh(relx / MAXX);
    tgt.x = ex; tgt.y = REST + ey;
    var m = Math.hypot(e.clientX - sx, e.clientY - sy);
    if (m > moved) moved = m;
  });

  function release(e, cancelled) {
    if (e.pointerId !== dragId) return;
    dragId = null;
    hit.classList.remove("grab");
    try { hit.releasePointerCapture(e.pointerId); } catch (_) {}
    var tap = !cancelled && moved < 6 && (e.timeStamp - startT) < 500;
    var fire = !cancelled && armed;
    var sp = Math.hypot(v.x, v.y);
    if (sp > 2200) { v.x *= 2200 / sp; v.y *= 2200 / sp; }
    mode = "idle";
    if (tap) { pullAnim(36, 170, true); return; }
    if (fire) toggle();
    kick();
  }
  hit.addEventListener("pointerup", function (e) { release(e, false); });
  hit.addEventListener("pointercancel", function (e) { release(e, true); });
  hit.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  hit.addEventListener("dragstart", function (e) { e.preventDefault(); });

  hit.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
      e.preventDefault();
      if (!e.repeat) pullAnim(36, 170, true);
    }
  });

  /* ---------- theme ---------- */
  var META = { light: "#c3ccd3", dark: "#0a2229" };
  function isDark() {
    var t = root.dataset.theme;
    return t ? t === "dark" : mqDark.matches;
  }
  function paint() {
    var d = isDark();
    hit.setAttribute("aria-checked", d ? "true" : "false");
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) metas[i].setAttribute("content", d ? META.dark : META.light);
  }
  function apply(next) {
    root.dataset.theme = next;
    try { localStorage.setItem("srih_theme", next); } catch (e) {}
    paint();
    lamp.classList.remove("f-on", "f-off");
    void lamp.offsetWidth;
    lamp.classList.add(next === "dark" ? "f-off" : "f-on");
    setTimeout(function () { lamp.classList.remove("f-on", "f-off"); }, 900);
  }

  var vt = null, fadeTimer = 0, queued = false;
  function fadeSwap(next) {
    root.classList.add("tfade");
    requestAnimationFrame(function () {
      apply(next);
      clearTimeout(fadeTimer);
      fadeTimer = setTimeout(function () { root.classList.remove("tfade"); }, 900);
    });
  }

  function toggle() {
    /* a reveal is still growing: remember the pull and play it right after,
       so two quick pulls never overlap two transitions */
    if (vt) { queued = !queued; return; }

    var next = isDark() ? "light" : "dark";
    var r = lamp.getBoundingClientRect();
    var ox = r.left + AX + p.x, oy = r.top + AY + p.y + GLASS_Y;

    if (mqReduce.matches) { apply(next); return; }

    if (typeof document.startViewTransition === "function") {
      var t = null;
      try {
        root.classList.add("vt");
        t = document.startViewTransition(function () { apply(next); });
      } catch (err) {
        root.classList.remove("vt");
        t = null;
      }
      if (t) {
        vt = t;
        var done = function () {
          if (vt !== t) return;
          vt = null;
          root.classList.remove("vt");
          if (queued) { queued = false; toggle(); }
        };
        t.ready.then(function () {
          var rad = Math.hypot(Math.max(ox, innerWidth - ox), Math.max(oy, innerHeight - oy));
          root.animate(
            { clipPath: ["circle(0px at " + ox + "px " + oy + "px)", "circle(" + rad + "px at " + ox + "px " + oy + "px)"] },
            { duration: 1000, easing: "cubic-bezier(.3,.7,.15,1)", pseudoElement: "::view-transition-new(root)" }
          );
        }).catch(function () {});
        t.finished.then(done, done);
        return;
      }
    }
    fadeSwap(next);
  }

  /* follow the system theme while the visitor has not chosen one */
  var onSys = function () { if (!root.dataset.theme) paint(); };
  if (mqDark.addEventListener) mqDark.addEventListener("change", onSys);
  else if (mqDark.addListener) mqDark.addListener(onSys);

  render();
  paint();

  /* one small tug the very first time, so people notice the cord */
  try {
    if (!localStorage.getItem("srih_lamp_hint") && !mqReduce.matches) {
      var go = function () {
        setTimeout(function () {
          pullAnim(16, 200, false);
          try { localStorage.setItem("srih_lamp_hint", "1"); } catch (e) {}
        }, 2200);
      };
      if (document.readyState === "complete") go(); else addEventListener("load", go);
    }
  } catch (e) {}
})();
