/* Profile frames. The photo + name row uses a picture frame.
   Default = the blue porcelain frame. Profile -> "Choose Profile Frame" switches it.
   The choice is remembered on this device (localStorage), the same way Choose Background works. */
(function () {
  var KEY = "srih_pframe";
  var FR = [
    { id: "blue", name: "Blue Porcelain", note: "Default", img: "/img/frames/blue.webp?v=2" },
    { id: "red", name: "Royal Crown", note: "Red and gold", img: "/img/frames/red.webp" }
  ];
  function find(id) { for (var i = 0; i < FR.length; i++) if (FR[i].id === id) return FR[i]; return null; }
  function saved() { try { return find(localStorage.getItem(KEY)); } catch (e) { return null; } }
  var cur = saved() || FR[0];

  // warm the cache so switching is instant
  FR.forEach(function (f) { var im = new Image(); im.src = f.img; });

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function cssUrl(u) { return String(u).replace(/["'()\s\\]/g, function (c) { return encodeURIComponent(c); }); }
  function nameCls(n) { n = String(n || "").length; return n <= 11 ? "" : n <= 15 ? " m" : n <= 22 ? " s" : " xs"; }

  /* The name is cut into single letters so each one can shine and bob in turn (CSS .pfn .pl). */
  var SEG = (window.Intl && Intl.Segmenter) ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
  function letters(str) { return SEG ? Array.from(SEG.segment(str), function (x) { return x.segment; }) : Array.from(str); }
  function nameHtml(name) {
    var n = String(name == null ? "" : name).replace(/\s+/g, " ").trim();
    if (n.length > 36) n = n.slice(0, 35) + "\u2026";
    var i = 0;
    return n.split(" ").map(function (w) {
      return '<span class="pw">' + letters(w).map(function (c) { return '<span class="pl" style="--i:' + (i++) + '">' + esc(c) + "</span>"; }).join("") + "</span>";
    }).join(" ");
  }

  /* Builds the whole row.
     o.photo = picture address (optional, it can be filled in later by the page)
     o.name  = person name
     o.lines = [["Staff ID","S163754"],["Cycle days",30], ...]
     o.ring  = ready-made ring html (optional) */
  window.pfRow = function (o) {
    o = o || {};
    var lines = (o.lines || []).filter(function (x) { return x && x[1] != null && x[1] !== ""; }).map(function (x) {
      return "<span><i>" + esc(x[0]) + ":</i> " + esc(x[1]) + "</span>";
    }).join("");
    var ph = o.photo ? ' style="background:url(' + cssUrl(o.photo) + ') center/cover no-repeat,var(--hero) -94px -75px/244px no-repeat"' : "";
    return '<div class="pfr' + (o.ring ? " hasring" : "") + '" data-pf="' + cur.id + '">' +
      '<div class="pfr-fr">' +
      '<div class="av"' + ph + '></div>' +
      '<img class="pfr-img" src="' + cur.img + '" alt="" draggable="false" decoding="async">' +
      '<div class="pfr-shine" aria-hidden="true"></div>' +
      '<i class="pfr-sp" aria-hidden="true"></i><i class="pfr-sp" aria-hidden="true"></i><i class="pfr-sp" aria-hidden="true"></i><i class="pfr-sp" aria-hidden="true"></i>' +
      '<div class="pfr-bar"><div class="pfn' + nameCls(o.name) + '" role="img" aria-label="' + esc(o.name) + '">' + nameHtml(o.name) + '</div></div>' +
      '</div>' +
      '<div class="pfr-foot"><div class="pfs">' + lines + '</div>' + (o.ring || "") + '</div>' +
      '</div>';
  };

  function applyAll() {
    document.querySelectorAll(".pfr").forEach(function (el) {
      el.dataset.pf = cur.id;
      var im = el.querySelector(".pfr-img"); if (im) im.src = cur.img;
      el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop");
    });
  }

  function choose(id) {
    var f = find(id); if (!f || f === cur) return;
    cur = f;
    try { localStorage.setItem(KEY, f.id); } catch (e) { }
    applyAll();
  }

  /* ---- Profile tab: "Choose Profile Frame" card ---- */
  window.pfMount = function (host) {
    if (!host) return;
    var old = host.querySelector("#pfPick"); if (old) old.remove();
    var card = document.createElement("div"); card.className = "card pfpick"; card.id = "pfPick";
    function paint() {
      card.innerHTML = '<div class="name">🖼️ Choose Profile Frame</div>' +
        '<div class="sub">Pick the frame around your photo and name. It is saved on this phone.</div>' +
        '<div class="pfg" role="radiogroup" aria-label="Choose Profile Frame">' +
        FR.map(function (f) {
          var on = f === cur;
          return '<button type="button" class="pft' + (on ? " on" : "") + '" role="radio" aria-checked="' + on + '" data-id="' + f.id + '">' +
            '<span class="pfpv"><img src="' + f.img + '" alt="">' + (on ? '<b class="pfck" aria-hidden="true">✓</b>' : "") + '</span>' +
            '<span class="pfnm">' + esc(f.name) + '</span><small>' + esc(f.note) + '</small></button>';
        }).join("") + '</div>';
      card.querySelectorAll(".pft").forEach(function (b) { b.onclick = function () { choose(b.dataset.id); paint(); }; });
    }
    paint(); host.appendChild(card);
  };
})();
