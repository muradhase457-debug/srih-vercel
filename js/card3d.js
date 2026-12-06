/* 3D glass cards: the glossy corner follows the finger / mouse (only a CSS variable changes, so it is cheap) */
(function () {
  var raf = 0, last = null;
  function apply() {
    raf = 0; if (!last) return;
    var t = last.t, card = t.closest && t.closest(".card"); if (!card) return;
    var r = card.getBoundingClientRect(); if (!r.width || !r.height) return;
    var x = Math.max(0, Math.min(100, (last.x - r.left) / r.width * 100)), y = Math.max(0, Math.min(100, (last.y - r.top) / r.height * 100));
    card.style.setProperty("--lx", x.toFixed(0) + "%"); card.style.setProperty("--ly", y.toFixed(0) + "%");
  }
  function mv(e) {
    var p = e.touches ? e.touches[0] : e; if (!p) return;
    last = { t: e.target, x: p.clientX, y: p.clientY };
    if (!raf) raf = requestAnimationFrame(apply);
  }
  document.addEventListener("pointermove", mv, { passive: true });
  document.addEventListener("touchstart", mv, { passive: true });
})();
