/* Tab designs + "Customize Tab Color" (Profile tab).
   2 designs (from the two pictures): "clay" (white clay block) and "glass" (clear glass block + paper plane).
   Each tab can use either one. The choice is saved on this device (localStorage). */
(function () {
  "use strict";
  var KEY = "srih_tabdesign";
  var DESIGNS = [
    { id: "clay",  name: "Clay 3D" },
    { id: "glass", name: "Glass 3D" }
  ];
  var TABN = [["attendance", "Attendance"], ["balance", "Leave"], ["payslip", "Salary"], ["purchase", "Canteen"], ["trend", "Trend"], ["limit", "Limit"], ["iom", "IOM"], ["profile", "Profile"], ["card", "Card"]];
  var DEF = { attendance: "clay", balance: "glass", payslip: "clay", purchase: "glass", trend: "clay", limit: "glass", iom: "clay", profile: "glass", card: "clay" };
  var valid = function (v) { for (var i = 0; i < DESIGNS.length; i++) if (DESIGNS[i].id === v) return true; return false; };
  var map = (function () {
    var m = {}, k; for (k in DEF) m[k] = DEF[k];
    try { var s = JSON.parse(localStorage.getItem(KEY) || "{}"); for (k in s) if (k in DEF && valid(s[k])) m[k] = s[k]; } catch (e) {}
    return m;
  })();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(map)); } catch (e) {} }

  /* the white paper plane on the glass block */
  var PLANE = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><polygon points="1.5,12.5 23,2.5 10,15" fill="#f6fafa"/><polygon points="10,15 23,2.5 11.5,22.5" fill="#cddbdb"/><polygon points="10,15 11.5,22.5 8.2,17.8" fill="#a9dbe5"/><polygon points="10,15 23,2.5 12.5,13.6" fill="#e3eeee"/></svg>';

  function decorate(b, id) {
    if (!valid(id)) id = "clay";
    var tx = b.querySelector(".ttx");
    if (!tx) { tx = document.createElement("span"); tx.className = "ttx"; tx.textContent = b.textContent.replace(/^[^\w]+/, "").trim(); b.textContent = ""; b.appendChild(tx); }
    Array.prototype.forEach.call(b.querySelectorAll(".tbg,.tsh,.tic"), function (n) { n.remove(); });
    b.dataset.d = id;
    b.insertAdjacentHTML("afterbegin", '<i class="tbg"></i><i class="tsh"></i>' + (id === "glass" ? '<span class="tic">' + PLANE + "</span>" : ""));
    var ic = b.querySelector(".tic"); if (ic) b.insertBefore(ic, tx);
  }
  function tabBtn(t) { return document.querySelector('#tabs .tab[data-t="' + t + '"]'); }
  function applyAll() { TABN.forEach(function (x) { var b = tabBtn(x[0]); if (b) decorate(b, map[x[0]]); }); }
  applyAll();

  /* ---------- Profile -> Customize Tab Color ---------- */
  window.tcMount = function (host) {
    if (!host) return;
    var old = host.querySelector("#tcPick"); if (old) old.remove();
    var card = document.createElement("div"); card.className = "card tcpick"; card.id = "tcPick";
    var prev = function (id, label) { return '<button type="button" class="tb tbm" data-p="' + id + '" aria-label="' + label + '"><span class="ttx">' + label + "</span></button>"; };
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
