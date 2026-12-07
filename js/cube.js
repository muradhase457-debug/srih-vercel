/* Cube videos: make sure they play (also the ones the loader inserts later), pause when the tab is hidden,
   and stay still (poster only) for people who asked their phone for less motion. */
(function () {
  "use strict";
  var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  function start(v) {
    v.muted = true; v.defaultMuted = true; v.setAttribute("playsinline", "");
    if (still) { v.removeAttribute("autoplay"); v.pause(); return; }
    var p = v.play(); if (p && p.catch) p.catch(function () { /* will retry on the first touch */ });
  }
  function scan(root) { (root.querySelectorAll ? root.querySelectorAll("video.cv") : []).forEach(start); }
  new MutationObserver(function (list) {
    list.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) { if (n.matches && n.matches("video.cv")) start(n); else scan(n); } }); });
  }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("visibilitychange", function () {
    document.querySelectorAll("video.cv").forEach(function (v) { if (document.hidden) v.pause(); else if (!still) start(v); });
  });
  ["touchstart", "pointerdown", "click"].forEach(function (e) { addEventListener(e, function () { scan(document); }, { passive: true, once: true }); });
  if (document.readyState !== "loading") scan(document); else document.addEventListener("DOMContentLoaded", function () { scan(document); });

  /* ---- app-entry splash: the cube video plays only while the app opens.
     Hide once the page is fully loaded (min 1s so it is actually seen); never get stuck. ---- */
  var sp = document.getElementById("splash");
  function hideSplash() {
    if (!sp || sp.classList.contains("done")) return;
    sp.classList.add("done");
    var v = sp.querySelector("video"); if (v) v.pause();
    setTimeout(function () { if (sp && sp.parentNode) sp.parentNode.removeChild(sp); sp = null; }, 700);
  }
  if (sp) {
    if (still) { hideSplash(); }
    else {
      var t0 = Date.now();
      var onLoad = function () {
        var wait = Math.max(0, 1000 - (Date.now() - t0));
        setTimeout(hideSplash, wait);
      };
      if (document.readyState === "complete") onLoad();
      else window.addEventListener("load", onLoad);
      setTimeout(hideSplash, 7000);
    }
  }
})();
