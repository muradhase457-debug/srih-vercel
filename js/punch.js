/* Last 10 day Punch: opens from the Attendance tab. Uses call() / esc() / cache from app.js. Read-only.
   Speed: the list is fetched in the background as soon as Attendance is on screen, so tapping the button shows it at once. */
(function () {
  "use strict";
  const DAYS = 10;   // today + the 10 days before it: the same window the HRIS "last 10 days" list covers
  const MON = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
  const WD = ["SUN","MON","TUE","WED","THU","FRI","SAT"];
  const reduce = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  let box = null, lastFocus = null, token = 0, gen = 0, res = null, resAt = 0, inflight = null, warmT = 0;

  const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const mins = t => { const m = /(\d{1,2}):(\d{2})\s*([AP]M)?/i.exec(t || ""); if (!m) return 0; let h = +m[1]; if (m[3]) h = h % 12 + (/p/i.test(m[3]) ? 12 : 0); return h * 60 + +m[2]; };
  const kind = t => { const m = mins(t); return m < 11 * 60 ? "in" : m >= 15 * 60 ? "out" : "mid"; };
  const fmt = m => { const h = Math.floor(m / 60); return ((h + 11) % 12 + 1) + ":" + String(m % 60).padStart(2, "0") + (h >= 12 ? " PM" : " AM"); };
  const fresh = () => !!res && Date.now() - resAt < (res.source === "hris" ? 180000 : 30000);

  // ---------- data ----------
  // Backup when the HRIS punch list is not available: first and last punch of every day, taken from the Attendance sheet
  async function sheetPunches() {
    const n = new Date(), need = new Map(), out = [];
    for (let i = 0; i <= DAYS; i++) { const d = new Date(n.getFullYear(), n.getMonth(), n.getDate() - i); need.set((d.getMonth() + 1) + "-" + d.getFullYear(), [d.getMonth() + 1, d.getFullYear()]); }
    const from = iso(new Date(n.getFullYear(), n.getMonth(), n.getDate() - DAYS));
    for (const [k, mv] of need) {
      let d = typeof cache !== "undefined" ? cache["attendance|" + k] : null;
      if (!d) { d = await call("attendance", { month: String(mv[0]), year: String(mv[1]) }); if (typeof cache !== "undefined") cache["attendance|" + k] = d; }
      for (const r of (d && d.rows) || []) {
        const p = String(r.date || "").split("/");
        if (p.length !== 3) continue;
        const di = p[2] + "-" + p[1].padStart(2, "0") + "-" + p[0].padStart(2, "0");
        if (di < from) continue;
        const seen = new Set();
        [r.inTime, r.outTime].forEach(t => { if (t && /\d{1,2}:\d{2}/.test(t) && !seen.has(t)) { seen.add(t); out.push({ date: di, time: t, terminal: "", count: 1 }); } });
      }
    }
    return out;
  }

  // One shared request: the background fetch and a tap on the button never run twice at the same time
  function fetchPunches(force) {
    if (!force && fresh()) return Promise.resolve(res);
    if (inflight) return inflight;
    const my = gen;
    const p = (async () => {
      const n = new Date();
      let d = null, err = null;
      try { d = await call("punch", { month: String(n.getMonth() + 1), year: String(n.getFullYear()) }); } catch (e) { err = e; }
      if (my !== gen) return null;
      let out;
      if (d && d.source === "hris" && Array.isArray(d.punches) && d.punches.length) out = { punches: d.punches, source: "hris", tried: d.tried };
      else {
        let sp;
        try { sp = await sheetPunches(); } catch (e2) { if (my !== gen) return null; throw err || e2; }
        if (my !== gen) return null;
        out = { punches: sp, source: "sheet", tried: (d && d.tried) || (err ? [String(err.message || err).slice(0, 90)] : []) };
      }
      res = out; resAt = Date.now();
      return out;
    })();
    inflight = p;
    const clear = () => { if (inflight === p) inflight = null; };
    p.then(clear, clear);
    return p;
  }
  window.punchWarm = function () {   // called by app.js when the Attendance tab is shown
    if (fresh() || inflight || warmT) return;
    warmT = setTimeout(() => { warmT = 0; fetchPunches(false).catch(() => {}); }, 700);
  };

  // ---------- screen ----------
  function windowDays(punches) {
    const n = new Date(), t0 = new Date(n.getFullYear(), n.getMonth(), n.getDate());
    let back = DAYS;
    (punches || []).forEach(p => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.date || "");
      if (!m) return;
      const diff = Math.round((t0 - new Date(+m[1], +m[2] - 1, +m[3])) / 864e5);
      if (diff > back && diff <= DAYS + 4) back = diff;
    });
    const out = [];
    for (let i = 0; i <= back; i++) { const d = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - i); out.push({ d, iso: iso(d) }); }
    return out;
  }

  function shell() {
    const o = document.createElement("div");
    o.className = "pov"; o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true"); o.setAttribute("aria-label", "Last 10 day punch history");
    o.innerHTML = '<div class="pbox"><div class="pclock" id="pclock"><i class="led"></i><div><b id="pt1">Punch terminal</b><span id="pt2">Reading your punches</span></div><button class="pclose" type="button" aria-label="Close">✕</button></div><div class="pslot"></div><div class="pticket" id="pticket"></div></div>';
    return o;
  }
  function close() {
    if (!box) return;
    const b = box; box = null; token++;
    document.removeEventListener("keydown", onKey, true);
    const fin = () => { b.remove(); document.documentElement.style.overflow = ""; if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) {} } };
    if (reduce()) return fin();
    b.classList.add("out"); setTimeout(fin, 260);
  }
  function onKey(e) {
    if (!box) return;
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "Tab") {
      const f = box.querySelectorAll("button"); if (!f.length) return;
      const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
  }
  function setClock(cls, t1, t2) {
    if (!box) return;
    const c = box.querySelector("#pclock"); c.classList.remove("done", "bad"); if (cls) c.classList.add(cls);
    box.classList.toggle("done", cls === "done" || cls === "bad");
    box.querySelector("#pt1").textContent = t1; box.querySelector("#pt2").textContent = t2;
  }
  function showLoading() {
    const t = box && box.querySelector("#pticket"); if (!t) return;
    t.innerHTML = '<div class="pmsg">Reading terminal<i class="pdots"></i></div>';
  }
  function fail(msg) {
    if (!box) return;
    setClock("bad", "No signal", "The punch terminal did not answer");
    const t = box.querySelector("#pticket");
    t.innerHTML = '<div class="pmsg bad">' + esc(msg) + '</div><button class="pretry" type="button">Try again</button>';
    const r = t.querySelector(".pretry"); r.onclick = () => load(true); r.focus({ preventScroll: true });
  }

  function draw(result) {
    if (!box) return;
    const byDay = {};
    (result.punches || []).forEach(p => { (byDay[p.date] = byDay[p.date] || []).push(p); });
    const days = windowDays(result.punches), todayIso = days[0].iso;
    let total = 0, daysIn = 0, first = null;
    const rows = days.map((x, i) => {
      const list = (byDay[x.iso] || []).slice().sort((a, b) => mins(a.time) - mins(b.time));
      total += list.length;
      if (list.length) { daysIn++; const f = mins(list[0].time); if (first == null || f < first) first = f; }
      const stamps = list.length ? list.map((p, k) => {
        const rot = ((i * 7 + k * 5) % 7) - 3;
        const sub = [p.terminal ? "T " + p.terminal : "", p.count > 1 ? "×" + p.count : ""].filter(Boolean).join(" · ");
        return '<span class="pst ' + kind(p.time) + '" style="--k:' + k + ';--rot:' + rot + 'deg">' + esc(p.time) + (sub ? "<small>" + esc(sub) + "</small>" : "") + "</span>";
      }).join("") : '<span class="pnone">' + (x.iso === todayIso ? "No punch yet" : "No punch") + "</span>";
      const lbl = x.iso === todayIso ? "TODAY" : MON[x.d.getMonth()] + " · " + WD[x.d.getDay()];
      return '<div class="pday' + (x.iso === todayIso ? " today" : "") + '" style="--i:' + i + '"><div class="pdate"><b>' + String(x.d.getDate()).padStart(2, "0") + "</b><span>" + lbl + '</span></div><div class="pstamps">' + stamps + "</div></div>";
    }).join("");
    const note = result.source === "sheet"
      ? '<div class="pnote">The terminal list is not available right now. These are the first and last punch of each day from your attendance sheet. <button class="pretry2" type="button">Try again</button>' + ((result.tried && result.tried.length) ? "<small>" + esc(result.tried.join(" · ")) + "</small>" : "") + "</div>" : "";
    const t = box.querySelector("#pticket");
    t.innerHTML = '<div class="pchips"><span>' + daysIn + " day" + (daysIn === 1 ? "" : "s") + ' punched</span><span>' + total + ' punches</span><span>Earliest in ' + (first == null ? "–" : fmt(first)) + "</span></div>" + note + rows + '<div class="pend" style="--n:' + days.length + '">— end of the list —</div>';
    const rb = t.querySelector(".pretry2"); if (rb) rb.onclick = () => load(true);
    setClock(null, "Printing history", "Stamping your punches");
    const wait = reduce() ? 0 : Math.round((0.5 + days.length * 0.07 + 0.55) * 1000), my = token;
    setTimeout(() => { if (box && my === token) { setClock("done", "Last " + DAYS + " days", total + " punches · " + daysIn + " day" + (daysIn === 1 ? "" : "s")); try { navigator.vibrate && navigator.vibrate(10); } catch (e) {} } }, wait);
  }

  async function load(force) {
    const my = ++token;
    setClock(null, "Punch terminal", "Reading your punches");
    if (force || !fresh()) showLoading();
    try {
      const out = await fetchPunches(force);
      if (my !== token || !box || !out) return;
      draw(out);
    } catch (e) {
      if (my !== token || !box) return;
      fail(e && e.message === "Failed to fetch" ? "Can't reach the server. Please check your internet connection." : (e && e.message) || "Something went wrong");
    }
  }

  function open(btn) {
    if (box) return;
    lastFocus = btn || document.activeElement;
    box = shell(); document.body.appendChild(box);
    document.documentElement.style.overflow = "hidden";
    box.addEventListener("click", e => {
      if (e.target === box) return close();
      if (e.target.closest && e.target.closest("#pticket") && !box.classList.contains("fast")) box.classList.add("fast");   // tap the ticket = skip the animation
    });
    box.querySelector(".pclose").onclick = close;
    box.querySelector(".pclose").focus({ preventScroll: true });
    document.addEventListener("keydown", onKey, true);
    load(false);
  }

  document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("#punchBtn"); if (b) open(b); });
  document.addEventListener("pointerdown", e => { if (e.target.closest && e.target.closest("#punchBtn") && !fresh() && !inflight) fetchPunches(false).catch(() => {}); }, true);
  const lo = document.getElementById("logout");
  if (lo) lo.addEventListener("click", () => { gen++; res = null; inflight = null; clearTimeout(warmT); warmT = 0; close(); });
})();
