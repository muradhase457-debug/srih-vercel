/* Tab designs + "Customize Tab Color" (Profile tab).
   6 designs: Subscribe, Join Club, Try Free (pills) and Next, Continue, Explore More (pill + arrow knob).
   Each tab can use any design. The choice is saved on this device (localStorage). */
(function () {
  "use strict";
  var KEY = "srih_tabdesign";
  var DESIGNS = [
    { id: "sub",  name: "Subscribe",    note: "Neon violet" },
    { id: "club", name: "Join Club",    note: "Light glass" },
    { id: "gold", name: "Try Free",     note: "Black & gold" },
    { id: "next", name: "Next",         note: "Mint comet" },
    { id: "cont", name: "Continue",     note: "Liquid blue" },
    { id: "expl", name: "Explore More", note: "Pink flare" }
  ];
  var KNOB = { next: 1, cont: 1, expl: 1 };
  var TABN = [["attendance", "Attendance"], ["balance", "Leave"], ["payslip", "Salary"], ["purchase", "Canteen"], ["trend", "Trend"], ["limit", "Limit"], ["iom", "IOM"], ["profile", "Profile"], ["card", "Card"]];
  var DEF = { attendance: "sub", balance: "club", payslip: "gold", purchase: "next", trend: "cont", limit: "expl", iom: "sub", profile: "club", card: "gold" };
  var valid = function (v) { for (var i = 0; i < DESIGNS.length; i++) if (DESIGNS[i].id === v) return true; return false; };
  var map = (function () {
    var m = {}, k; for (k in DEF) m[k] = DEF[k];
    try { var s = JSON.parse(localStorage.getItem(KEY) || "{}"); for (k in s) if (k in DEF && valid(s[k])) m[k] = s[k]; } catch (e) {}
    return m;
  })();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(map)); } catch (e) {} }
  var uid = 0;

  /* gradients used by the little crown / arrow icons */
  (function () {
    var s = document.createElement("div");
    s.setAttribute("aria-hidden", "true");
    s.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    s.innerHTML = '<svg width="0" height="0"><defs>' +
      '<linearGradient id="tcCrown" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#a21fe0"/><stop offset="1" stop-color="#1f4cf0"/></linearGradient>' +
      '<linearGradient id="tcGold" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#f4c14a"/><stop offset="1" stop-color="#fff2a6"/></linearGradient></defs></svg>';
    document.body.appendChild(s);
  })();

  var ICON = {
    club: '<svg viewBox="0 0 24 24" fill="none" stroke="url(#tcCrown)" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"><path d="M3.2 19.2L2.4 8l5.6 3.8L12 4l4 7.8L21.6 8l-.8 11.2z"/></svg>',
    gold: '<svg viewBox="0 0 24 24" fill="none" stroke="url(#tcGold)" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"><path d="M3 11.2L21.4 2.6 12.8 21 10.8 13.2z"/></svg>'
  };

  /* ---------- silhouette of the knob designs: body + big round end with smooth neck ---------- */
  function sil(W, H, o) {
    var cy = H / 2, hb = o.hb, R = o.R, pad = 1.5, xl = hb + pad, cx = W - R - pad;
    var xm = xl + (cx - xl) * o.m, t = cy - hb + o.w, b = cy + hb - o.w, f = function (n) { return +n.toFixed(2); };
    return "M" + f(xl) + " " + f(cy - hb) +
      " C" + f(xl + (xm - xl) * .55) + " " + f(cy - hb) + " " + f(xm - (xm - xl) * .45) + " " + f(t) + " " + f(xm) + " " + f(t) +
      " C" + f(xm + (cx - xm) * .5) + " " + f(t) + " " + f(cx - (cx - xm) * .55) + " " + f(cy - R) + " " + f(cx) + " " + f(cy - R) +
      " A" + R + " " + R + " 0 0 1 " + f(cx) + " " + f(cy + R) +
      " C" + f(cx - (cx - xm) * .55) + " " + f(cy + R) + " " + f(xm + (cx - xm) * .5) + " " + f(b) + " " + f(xm) + " " + f(b) +
      " C" + f(xm - (xm - xl) * .45) + " " + f(b) + " " + f(xl + (xm - xl) * .55) + " " + f(cy + hb) + " " + f(xl) + " " + f(cy + hb) +
      " A" + hb + " " + hb + " 0 0 1 " + f(xl) + " " + f(cy - hb) + "Z";
  }
  function wrap(W, H, u, inner) {
    return '<svg class="tsvg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '" aria-hidden="true" focusable="false">' +
      '<defs><filter id="b9' + u + '" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="9"/></filter>' +
      '<filter id="b1' + u + '" x="-10%" y="-50%" width="120%" height="200%"><feGaussianBlur stdDeviation=".7"/></filter>' +
      '<filter id="b2' + u + '" x="-10%" y="-80%" width="120%" height="260%"><feGaussianBlur stdDeviation="1.6"/></filter>' + inner.defs + '</defs>' + inner.body + '</svg>';
  }
  var ARW = function (col, w) { return '<g class="arw"><path d="M-8 0H8.5M3 -6.6L9.4 0L3 6.6" fill="none" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"/></g>'; };

  function build(id, W, H) {
    var u = ++uid, cy = H / 2, d, R, cx, s;
    if (id === "next") {
      R = 29; d = sil(W, H, { hb: 24, R: R, w: 0, m: .5 }); cx = W - R - 1.5; s = Math.max(.35, Math.min(1, (W - 112) / 140));
      var st = [[-19, 74, 3, .75], [-13, 108, 3.6, .95], [-7, 140, 4, 1], [-1, 168, 4.4, 1], [5, 136, 4, 1], [11, 106, 3.6, .95], [17, 70, 3, .75]].map(function (r) {
        var L = r[1] * s; return '<rect x="' + (cx - L) + '" y="' + (cy + r[0] - r[2] / 2) + '" width="' + (L + 6) + '" height="' + r[2] + '" rx="' + r[2] / 2 + '" fill="url(#st' + u + ')" opacity="' + r[3] + '"/>';
      }).join("");
      return wrap(W, H, u, {
        defs: '<linearGradient id="bd' + u + '" x1="0" x2="1"><stop offset="0" stop-color="#030a09"/><stop offset=".55" stop-color="#05120e"/><stop offset=".82" stop-color="#0b3a2b"/><stop offset="1" stop-color="#17b97a"/></linearGradient>' +
          '<linearGradient id="rm' + u + '" x1="0" x2="1"><stop offset="0" stop-color="#25e8b0"/><stop offset=".5" stop-color="#17b58a" stop-opacity=".9"/><stop offset="1" stop-color="#5dffc4"/></linearGradient>' +
          '<radialGradient id="nk' + u + '" cx="' + cx + '" cy="' + cy + '" r="' + (R + 46) + '" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#34f4ac"/><stop offset=".42" stop-color="#1fd68c" stop-opacity=".9"/><stop offset=".68" stop-color="#14b87a" stop-opacity=".22"/><stop offset="1" stop-color="#0a8a5a" stop-opacity="0"/></radialGradient>' +
          '<linearGradient id="st' + u + '" x1="0" x2="1"><stop offset="0" stop-color="#6ff5cf" stop-opacity="0"/><stop offset=".5" stop-color="#9ffbe0" stop-opacity=".9"/><stop offset="1" stop-color="#f4fffa"/></linearGradient>' +
          '<radialGradient id="rg' + u + '" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#3cf2ad"/><stop offset="1" stop-color="#0fb575"/></radialGradient>' +
          '<radialGradient id="cr' + u + '" cx=".42" cy=".36" r=".75"><stop offset="0" stop-color="#e2fff6"/><stop offset=".7" stop-color="#97f4d9"/><stop offset="1" stop-color="#6fe8c8"/></radialGradient>' +
          '<clipPath id="cp' + u + '"><path d="' + d + '"/></clipPath>',
        body: '<path d="' + d + '" fill="#18e49a" filter="url(#b9' + u + ')" style="opacity:calc(var(--gl) * .75)"/>' +
          '<path d="' + d + '" fill="url(#bd' + u + ')"/>' +
          '<g clip-path="url(#cp' + u + ')"><rect width="' + W + '" height="' + H + '" fill="url(#nk' + u + ')"/><g class="trail" filter="url(#b1' + u + ')">' + st + '</g></g>' +
          '<path d="' + d + '" fill="none" stroke="url(#rm' + u + ')" stroke-width="1.7"/>' +
          '<circle cx="' + cx + '" cy="' + cy + '" r="' + (R - 1) + '" fill="url(#rg' + u + ')"/>' +
          '<circle cx="' + cx + '" cy="' + cy + '" r="' + (R - 8.5) + '" fill="url(#cr' + u + ')" stroke="rgba(255,255,255,.95)" stroke-width="1.6"/>' +
          '<g transform="translate(' + cx + " " + cy + ')">' + ARW("#04100d", 3.5) + '</g>'
      });
    }
    if (id === "cont") {
      R = 28; d = sil(W, H, { hb: 24, R: R, w: 3.4, m: .5 }); cx = W - R - 1.5;
      return wrap(W, H, u, {
        defs: '<linearGradient id="bd' + u + '" x1="0" x2="1"><stop offset="0" stop-color="#0a3cf0"/><stop offset=".45" stop-color="#0a50ff"/><stop offset=".8" stop-color="#1590ff"/><stop offset="1" stop-color="#2ec6ff"/></linearGradient>' +
          '<linearGradient id="gl' + u + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a9e6ff" stop-opacity=".75"/><stop offset=".36" stop-color="#7fd0ff" stop-opacity="0"/><stop offset=".64" stop-color="#7fd0ff" stop-opacity="0"/><stop offset="1" stop-color="#8fe0ff" stop-opacity=".6"/></linearGradient>' +
          '<linearGradient id="rm' + u + '" x1="0" x2="1"><stop offset="0" stop-color="#8fe3ff"/><stop offset=".5" stop-color="#ffffff"/><stop offset="1" stop-color="#9ae9ff"/></linearGradient>' +
          '<radialGradient id="kc' + u + '" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#5fdcff" stop-opacity=".7"/><stop offset="1" stop-color="#0a5cff" stop-opacity=".12"/></radialGradient>' +
          '<clipPath id="cp' + u + '"><path d="' + d + '"/></clipPath>',
        body: '<path d="' + d + '" fill="#1f7dff" filter="url(#b9' + u + ')" style="opacity:calc(var(--gl) * .85)"/>' +
          '<path d="' + d + '" fill="url(#bd' + u + ')"/>' +
          '<g clip-path="url(#cp' + u + ')"><rect width="' + W + '" height="' + H + '" fill="url(#gl' + u + ')"/>' +
          '<path d="' + d + '" fill="none" stroke="#9fe2ff" stroke-width="5" opacity=".5" filter="url(#b2' + u + ')"/>' +
          '<ellipse cx="' + (W * .36) + '" cy="' + (cy - 15) + '" rx="' + (W * .22) + '" ry="6" fill="#fff" opacity=".22" filter="url(#b2' + u + ')"/></g>' +
          '<path d="' + d + '" fill="none" stroke="url(#rm' + u + ')" stroke-width="1.8"/>' +
          '<circle cx="' + cx + '" cy="' + cy + '" r="' + (R - 5) + '" fill="url(#kc' + u + ')" stroke="rgba(255,255,255,.96)" stroke-width="1.9"/>' +
          '<g transform="translate(' + cx + " " + cy + ')">' + ARW("#fff", 2.7) + '</g>'
      });
    }
    /* expl */
    R = 28; d = sil(W, H, { hb: 24, R: R, w: 3.4, m: .52 }); cx = W - R - 1.5;
    return wrap(W, H, u, {
      defs: '<linearGradient id="bd' + u + '" x1="0" x2="1"><stop offset="0" stop-color="#07073a"/><stop offset=".38" stop-color="#140a58"/><stop offset=".66" stop-color="#3d0f8e"/><stop offset=".88" stop-color="#b81ba0"/><stop offset="1" stop-color="#ff3cb4"/></linearGradient>' +
        '<linearGradient id="rm' + u + '" x1="0" x2="1"><stop offset="0" stop-color="#3b2cff"/><stop offset=".42" stop-color="#7b2cff"/><stop offset=".78" stop-color="#ff3fc0"/><stop offset="1" stop-color="#ffb070"/></linearGradient>' +
        '<linearGradient id="or' + u + '" x1="0" x2="1"><stop offset=".4" stop-color="#ff7a3a" stop-opacity="0"/><stop offset=".75" stop-color="#ff7a3a" stop-opacity=".9"/><stop offset="1" stop-color="#ffb066"/></linearGradient>' +
        '<radialGradient id="kc' + u + '" cx=".38" cy=".34" r=".85"><stop offset="0" stop-color="#ff7de6"/><stop offset=".55" stop-color="#d23cff"/><stop offset="1" stop-color="#8a2cff"/></radialGradient>' +
        '<clipPath id="cp' + u + '"><path d="' + d + '"/></clipPath>',
      body: '<path d="' + d + '" fill="#ff3fc0" filter="url(#b9' + u + ')" style="opacity:calc(var(--gl) * .8)"/>' +
        '<path d="' + d + '" fill="url(#bd' + u + ')"/>' +
        '<g clip-path="url(#cp' + u + ')"><path d="' + d + '" fill="none" stroke="url(#or' + u + ')" stroke-width="7" filter="url(#b2' + u + ')"/>' +
        '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (R + 14) + '" ry="' + (R + 4) + '" fill="#ff4fcf" opacity=".42" filter="url(#b9' + u + ')"/></g>' +
        '<path d="' + d + '" fill="none" stroke="url(#rm' + u + ')" stroke-width="1.8"/>' +
        '<circle cx="' + cx + '" cy="' + cy + '" r="' + (R - 4) + '" fill="url(#kc' + u + ')" stroke="rgba(255,238,224,.96)" stroke-width="2"/>' +
        '<ellipse cx="' + (cx - 5) + '" cy="' + (cy - 11) + '" rx="10" ry="4.2" fill="#fff" opacity=".35" transform="rotate(-18 ' + (cx - 5) + " " + (cy - 11) + ')"/>' +
        '<g transform="translate(' + cx + " " + cy + ')">' + ARW("#fff", 3) + '</g>'
    });
  }

  /* ---------- put a design on one button ---------- */
  var ro = window.ResizeObserver ? new ResizeObserver(function (list) {
    list.forEach(function (e) { var b = e.target; if (b.dataset.k && b.offsetWidth && b._bw !== b.offsetWidth) paintKnob(b); });
  }) : null;
  function paintKnob(b) {
    var old = b.querySelector(".tsvg"); if (old) old.remove();
    var W = b.offsetWidth, H = b.offsetHeight; if (!W) return;
    b._bw = W;
    b.insertAdjacentHTML("afterbegin", build(b.dataset.d, W, H));
  }
  function decorate(b, id) {
    if (!valid(id)) id = "sub";
    var tx = b.querySelector(".ttx");
    if (!tx) { tx = document.createElement("span"); tx.className = "ttx"; tx.textContent = b.textContent.replace(/^[^\w]+/, "").trim(); b.textContent = ""; b.appendChild(tx); }
    Array.prototype.forEach.call(b.querySelectorAll(".tg,.tbg,.tsh,.tsvg,.tic"), function (n) { n.remove(); });
    b.dataset.d = id; b._bw = 0;
    if (KNOB[id]) {
      b.dataset.k = "1";
      if (b.offsetWidth) paintKnob(b);
      if (ro && !b._ro) { b._ro = 1; ro.observe(b); }
    } else {
      delete b.dataset.k;
      b.insertAdjacentHTML("afterbegin", '<i class="tg"></i><i class="tbg"></i><i class="tsh"></i>' + (ICON[id] ? '<span class="tic">' + ICON[id] + "</span>" : ""));
      if (ICON[id]) b.insertBefore(b.querySelector(".tic"), tx);
    }
    if (ro && !b._ro) { b._ro = 1; ro.observe(b); }
  }
  function tabBtn(t) { return document.querySelector('#tabs .tab[data-t="' + t + '"]'); }
  function applyAll() { TABN.forEach(function (x) { var b = tabBtn(x[0]); if (b) decorate(b, map[x[0]]); }); }
  applyAll();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { document.querySelectorAll("#tabs .tab[data-k]").forEach(function (b) { if (b.offsetWidth !== b._bw) paintKnob(b); }); });

  /* ---------- Profile -> Customize Tab Color ---------- */
  window.tcMount = function (host) {
    if (!host) return;
    var old = host.querySelector("#tcPick"); if (old) old.remove();
    var card = document.createElement("div"); card.className = "card tcpick"; card.id = "tcPick";
    var prev = function (id, label, cls) { return '<button type="button" class="tb tbm' + (cls || "") + '" data-p="' + id + '" aria-label="' + label + '"><span class="ttx">' + label + "</span></button>"; };
    card.innerHTML = '<div class="name">🎨 Customize Tab Color</div><div class="sub">Choose a design for every tab. Tap a design to use it. It is saved on this phone.</div>' +
      '<h4>All tabs at once</h4><div class="tcs tcall" role="group" aria-label="Apply one design to all tabs">' + DESIGNS.map(function (x) { return prev(x.id, x.name); }).join("") + "</div>" +
      '<h4>Each tab on its own</h4>' + TABN.map(function (x) {
        return '<div class="tcrow" data-t="' + x[0] + '"><div class="tcl">' + x[1] + '</div><div class="tcs" role="radiogroup" aria-label="' + x[1] + ' tab design">' +
          DESIGNS.map(function (d) { return prev(d.id, x[1]); }).join("") + "</div></div>";
      }).join("") + '<button type="button" class="link tcreset">↺ Reset to default designs</button>';
    host.appendChild(card);
    var mark = function () {
      card.querySelectorAll(".tcrow").forEach(function (r) {
        r.querySelectorAll(".tb").forEach(function (b) {
          var on = b.dataset.p === map[r.dataset.t];
          b.classList.toggle("sel", on); b.setAttribute("role", "radio"); b.setAttribute("aria-checked", on);
          var ck = b.querySelector(".tck"); if (on && !ck) b.insertAdjacentHTML("beforeend", '<b class="tck" aria-hidden="true">✓</b>'); if (!on && ck) ck.remove();
        });
      });
    };
    card.querySelectorAll(".tb").forEach(function (b) { decorate(b, b.dataset.p); });
    mark();
    card.querySelectorAll(".tcrow .tb").forEach(function (b) {
      b.onclick = function () { var t = b.closest(".tcrow").dataset.t; map[t] = b.dataset.p; save(); var tb = tabBtn(t); if (tb) decorate(tb, map[t]); mark(); };
    });
    card.querySelectorAll(".tcall .tb").forEach(function (b) {
      b.onclick = function () { TABN.forEach(function (x) { map[x[0]] = b.dataset.p; }); save(); applyAll(); mark(); };
    });
    card.querySelector(".tcreset").onclick = function () { for (var k in DEF) map[k] = DEF[k]; save(); applyAll(); mark(); };
  };
})();
