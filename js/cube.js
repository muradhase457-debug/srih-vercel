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
})();
