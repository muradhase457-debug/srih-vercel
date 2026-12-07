/* Tab designs + "Customize Tab Design" (Profile tab).
   3 categories (from the reference pictures), 8 ornate frames each.
   Pick one category -> every tab changes at once (tab 1..9 get frame 1..8, then 1 again).
   Optionally pick ONE frame to use on all tabs. The choice is saved on this device (localStorage). */
(function () {
  "use strict";
  var KEY = "srih_tabdesign2", BASE = "/img/tabs/";
  var CATS = [
    { id: "royal",  name: "Royal Galaxy",   note: "Gold frames with a galaxy inside",         ar: [3.797, 4.196, 4.255, 4.348, 4.478, 4.444, 4.167, 4.196] },
    { id: "gems",   name: "Gem Collection", note: "Sun, nebula, pearl, ruby, jade, silver, panther, opal", ar: [2.913, 3.947, 3.571, 4.11, 4.11, 3.614, 4.196, 3.727] },
    { id: "meadow", name: "Meadow Glass",   note: "Grass and flower frames with clear glass",  ar: [3.125, 3.947, 4.11, 4.225, 4.082, 4.11, 4.167, 3.409] }
  ];
  var TABN = ["attendance", "balance", "payslip", "purchase", "trend", "limit", "iom", "profile", "card"];
  var cat = CATS[0].id, frame = "mix";   // frame: "mix" or 0..7
  var find = function (id) { for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i]; return null; };
  try {
    var s = JSON.parse(localStorage.getItem(KEY) || "{}");
    if (find(s.cat)) cat = s.cat;
    if (s.frame === "mix" || (s.frame >= 0 && s.frame <= 7 && s.frame === (s.frame | 0))) frame = s.frame;
  } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ cat: cat, frame: frame })); } catch (e) {} }
  var src = function (c, i) { return BASE + c + "-" + (i + 1) + ".webp"; };

  function decorate(b, idx) {
    var c = find(cat), i = frame === "mix" ? idx % 8 : frame;
    var tx = b.querySelector(".ttx");
    var label = tx ? tx.textContent : b.textContent.trim();
    b.dataset.d = c.id;
    b.style.setProperty("--img", "url(" + src(c.id, i) + ")");
    b.style.setProperty("--ar", c.ar[i]);
    b.innerHTML = '<i class="tbg"></i><i class="tsh"></i><span class="ttx"></span>';
    b.querySelector(".ttx").textContent = label;
  }
  function tabBtn(t) { return document.querySelector('#tabs .tab[data-t="' + t + '"]'); }
  function applyAll() { TABN.forEach(function (t, n) { var b = tabBtn(t); if (b) decorate(b, n); }); }
  function preload() { var c = find(cat); for (var i = 0; i < 8; i++) { var im = new Image(); im.src = src(c.id, i); } }
  preload(); applyAll();

  /* ---------- Profile -> Customize Tab Design ---------- */
  window.tcMount = function (host) {
    if (!host) return;
    var old = host.querySelector("#tcPick"); if (old) old.remove();
    var card = document.createElement("div"); card.className = "card tcpick"; card.id = "tcPick";
    var strip = function (c) { var h = ""; for (var i = 0; i < 8; i++) h += '<img alt="" loading="lazy" src="' + src(c.id, i) + '">'; return h; };
    card.innerHTML = '<div class="name">🎨 Customize Tab Design</div><div class="sub">Choose a category. All tabs change at once. It is saved on this phone.</div>' +
      "<h4>Category</h4><div class=\"tccats\" role=\"radiogroup\" aria-label=\"Tab design category\">" + CATS.map(function (c) {
        return '<button type="button" class="tccat" data-c="' + c.id + '" role="radio"><b>' + c.name + "</b><small>" + c.note + '</small><div class="tcstrip">' + strip(c) + '</div><span class="tcmark" aria-hidden="true">✓</span></button>';
      }).join("") + "</div>" +
      '<h4>Frame style</h4><div class="tcfr" id="tcFr" role="radiogroup" aria-label="Frame style"></div>' +
      '<button type="button" class="link tcreset">↺ Reset to default design</button>';
    host.appendChild(card);
    var fr = card.querySelector("#tcFr");
    var mark = function () {
      card.querySelectorAll(".tccat").forEach(function (b) { var on = b.dataset.c === cat; b.classList.toggle("sel", on); b.setAttribute("aria-checked", on); });
      var c = find(cat), h = '<button type="button" data-f="mix" role="radio">Mixed</button>';
      for (var i = 0; i < 8; i++) h += '<button type="button" data-f="' + i + '" role="radio" aria-label="Frame ' + (i + 1) + '"><img alt="" src="' + src(c.id, i) + '"></button>';
      fr.innerHTML = h;
      fr.querySelectorAll("button").forEach(function (b) {
        var on = String(frame) === b.dataset.f; b.classList.toggle("sel", on); b.setAttribute("aria-checked", on);
        b.onclick = function () { frame = b.dataset.f === "mix" ? "mix" : +b.dataset.f; save(); applyAll(); mark(); };
      });
    };
    card.querySelectorAll(".tccat").forEach(function (b) {
      b.onclick = function () { cat = b.dataset.c; save(); preload(); applyAll(); mark(); };
    });
    card.querySelector(".tcreset").onclick = function () { cat = CATS[0].id; frame = "mix"; save(); preload(); applyAll(); mark(); };
    mark();
  };
})();
