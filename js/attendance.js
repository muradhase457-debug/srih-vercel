/* Attendance v3 view. Loaded after app.js and uses its globals ($, esc, MONTHS, cred, cache, call, tab, photoUrl, countUp, switchTab).
   Read-only. A month here is the company cycle: the 26th of the previous month up to the 25th of the selected month.
   HRIS answers per month, so the neighbouring month is fetched when the cycle is not fully covered, and the rows are merged by date. */
(function () {
  "use strict";
  const WEEK_START = 6;                       // 6 = week starts on Saturday (use 0 for Sunday, 1 for Monday)
  const TARGET = 720;
  const CYCLE_START = 26, CYCLE_END = 25;     // company cycle: 26th of last month to 25th of this month
  // 12h = a full vial (TARGET above, in minutes)
  const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const WDF = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const KIND = {
    ok:   { v: "--green", chip: "On-time" },
    late: { v: "--amber", chip: "Late" },
    ab:   { v: "--red",   chip: "Absent" },
    lv:   { v: "--blue",  chip: "Leave" },
    off:  { v: "--teal",  chip: "Off / Holiday" },
    none: { v: "--muted", chip: "" },
    up:   { v: "--muted", chip: "" }
  };
  const CHIP_ORDER = ["ok", "late", "ab", "lv", "off"];
  const wide = () => window.innerWidth >= 980;

  let sel = null;                             // { k: "11-2026", day: 27 }  remembered while you stay on the same month
  let view = "cal";
  try { view = localStorage.getItem("srih_axview") === "list" ? "list" : "cal"; } catch (e) {}
  let filter = null;

  const toMin = t => { const m = /(\d{1,2}):(\d{2})\s*([AP]M)?/i.exec(t || ""); if (!m) return null; let h = +m[1]; if (m[3]) h = h % 12 + (/p/i.test(m[3]) ? 12 : 0); return h * 60 + +m[2]; };
  const fmt = m => { m = Math.round(m); const h = Math.floor(m / 60) % 24; return String((h + 11) % 12 + 1).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0") + " " + (h >= 12 ? "PM" : "AM"); };
  const short = t => { const m = toMin(t); if (m == null) return ""; const h = Math.floor(m / 60); return ((h + 11) % 12 + 1) + ":" + String(m % 60).padStart(2, "0"); };
  const hm = w => Math.floor(w / 60) + "h " + (w % 60) + "m";
  const kindOf = st => { st = String(st || "").toLowerCase(); return /absent/.test(st) ? "ab" : /late/.test(st) ? "late" : /^present/.test(st) ? "ok" : /leave/.test(st) ? "lv" : /off|holiday/.test(st) ? "off" : null; };

  // ---------- cycle + data ----------
  const MON3 = n => (typeof MONTHS !== "undefined" ? MONTHS[n] : "").slice(0, 3);
  const pad = n => String(n).padStart(2, "0");
  const dkey = dt => pad(dt.getDate()) + "/" + pad(dt.getMonth() + 1) + "/" + dt.getFullYear();
  const cycleRange = (m, y) => ({ start: new Date(y, m - 2, CYCLE_START), end: new Date(y, m - 1, CYCLE_END) });
  const cycleOf = dt => dt.getDate() >= CYCLE_START ? new Date(dt.getFullYear(), dt.getMonth() + 1, 1) : dt;
  const stampOf = r => { const p = String(r.date || "").split("/"); return p.length === 3 ? new Date(+p[2], +p[1] - 1, +p[0]).getTime() : null; };

  // Collects every row of the cycle. Uses the month HRIS already returned, and fetches a neighbour only when needed.
  async function gather(d0, m, y, onFetch) {
    const { start, end } = cycleRange(m, y), pool = {};
    let fetched = false;
    const add = dd => ((dd && dd.rows) || []).forEach(r => { pool[r.date] = r; });
    const span = () => { const ts = Object.values(pool).map(stampOf).filter(v => v != null); return ts.length ? [Math.min(...ts), Math.max(...ts)] : [null, null]; };
    const month = async (mm, yy) => {
      const ck = "attendance|" + mm + "-" + yy;
      if (cache[ck]) return cache[ck];
      if (onFetch) onFetch();
      const dd = await call("attendance", { month: String(mm), year: String(yy) });
      cache[ck] = dd; fetched = true; return dd;
    };
    add(d0);
    let [lo, hi] = span();
    if (lo == null || lo > start.getTime()) { const pm = new Date(y, m - 2, 1); try { add(await month(pm.getMonth() + 1, pm.getFullYear())); } catch (e) { if (lo == null) throw e; } }
    [lo, hi] = span();
    const t = new Date(), t0 = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    if ((hi == null || hi < end.getTime()) && end <= t0) { const nm = new Date(y, m, 1); try { add(await month(nm.getMonth() + 1, nm.getFullYear())); } catch (e) {} }
    return { pool, fetched };
  }

  function build(pool, m, y) {
    const { start, end } = cycleRange(m, y);
    const t = new Date(), t0 = new Date(t.getFullYear(), t.getMonth(), t.getDate()), nowMin = t.getHours() * 60 + t.getMinutes();
    const off = (start.getDay() - WEEK_START + 7) % 7, days = [];
    for (let dt = new Date(start), i = 0; dt <= end; dt = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + 1), i++) {
      const r = pool[dkey(dt)] || null;
      const fut = dt > t0, today = +dt === +t0, wd = dt.getDay();
      const a = r ? toMin(r.inTime) : null; let b = r ? toMin(r.outTime) : null;
      let kind = fut ? "up" : !r ? "none" : (kindOf(r.status) || (a != null ? "ok" : "none"));
      if (!fut && a != null && (kind === "none")) kind = "ok";
      let w = 0, live = false;
      if (!fut && a != null) {
        if (today && (b == null || b <= a)) { live = true; w = Math.max(0, nowMin - a); b = nowMin; }
        else if (b != null && b > a) w = b - a;
      }
      const j = off + i, lwp = !!r && /without|unpaid|lwp/i.test((r.status || "") + " " + (r.type || ""));
      days.push({ i, dt, r, day: dt.getDate(), kind, fut, today, wd, a, b, w, live, lwp, col: j % 7, row: Math.floor(j / 7),
        edge: i === 0 || dt.getDate() === 1,
        futAbs: fut && !!r && kindOf(r.status) === "ab",
        label: fut ? "Upcoming" : r ? (r.status || "—") : "No record" });
    }
    return { m, y, start, end, off, n: days.length, days };
  }

  function stats(D) {
    const done = D.days.filter(x => !x.fut && !x.live && x.a != null && x.w > 0);
    const avg = f => done.length ? done.reduce((s, x) => s + f(x), 0) / done.length : null;
    let best = 0, run = 0;
    D.days.forEach(x => { if (x.fut) return; if (x.a != null) { run++; best = Math.max(best, run); } else if (x.kind === "ab" || x.kind === "none") run = 0; });
    const count = {}; CHIP_ORDER.forEach(k => count[k] = 0);
    D.days.forEach(x => { if (count[x.kind] != null) count[x.kind]++; });
    return { n: done.length, avgIn: avg(x => x.a), avgOut: avg(x => x.b), avgW: avg(x => x.w), best, count,
      futAbs: D.days.filter(x => x.futAbs).length };
  }

  // ---------- pieces ----------
  const avatarSrc = (d, s) => {
    const ok = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+\/=]+$/;
    return (cred && cred.photo) ? cred.photo : (d.photo && ok.test(d.photo)) ? d.photo : photoUrl(s.staffId || (cred && cred.id));
  };
  const avatar = (d, s) => `<div class="av" style="background:url(${avatarSrc(d, s)}) center/cover no-repeat,var(--hero) -94px -75px/244px no-repeat"></div>`;
  // photo + name row: the chosen profile frame (js/pframe.js). Falls back to the old plain row if that file is missing.
  const idRow = (d, s, D, C0, exact, lateMin) => window.pfRow
    ? `<div class="card rise o1 pfcard">${window.pfRow({ photo: avatarSrc(d, s), name: s.name || "My Attendance",
        lines: [["Staff ID", s.staffId || "-"], ["Cycle days", D.n], ["Payable", exact && s.payableDays ? s.payableDays : ""], ["Late Min", lateMin || ""]], ring: ring(C0) })}</div>`
    : `<div class="card rise o1"><div class="axid"><div class="me">${avatar(d, s)}<div><div class="name">${esc(s.name || "My Attendance")}</div><div class="sub">Staff ID: ${esc(s.staffId || "-")} • Cycle days: ${D.n}${exact && s.payableDays ? " • Payable: " + esc(s.payableDays) : ""}${lateMin ? " • Late Min: " + esc(lateMin) : ""}</div></div></div>${ring(C0)}</div></div>`;

  function ring(C0) {
    const seg = [[C0.ok, "--green"], [C0.late, "--amber"], [C0.lv, "--blue"], [C0.ab, "--red"], [C0.off, "--teal"]].filter(x => x[0] > 0);
    const tot = seg.reduce((a, x) => a + x[0], 0) || 1, C = 2 * Math.PI * 54, g = seg.length > 1 ? 9 : 0, P = C0.ok + C0.late;
    let acc = 0;
    const arcs = seg.map(x => { const l = C * x[0] / tot, o = acc * 360 / tot - 90; acc += x[0]; return `<circle cx="70" cy="70" r="54" fill="none" stroke-width="14" stroke-linecap="round" stroke="var(${x[1]})" stroke-dasharray="0 ${C}" data-d="${Math.max(l - g, .1)} ${C}" transform="rotate(${o} 70 70)"/>`; }).join("");
    return `<div class="axr rg" role="img" aria-label="${P} days present"><svg viewBox="0 0 140 140"><circle cx="70" cy="70" r="54" fill="none" stroke="rgba(127,150,160,.25)" stroke-width="14"/>${arcs}</svg><div class="rc"><b>${P}</b><span>present</span></div></div>`;
  }

  function cellHtml(x, D) {
    const c = KIND[x.kind].v, work = x.a != null && x.kind !== "ab";
    const flat = !work, h = work ? (x.w > 0 ? 40 + 60 * Math.min(1, x.w / TARGET) : 45) : 0;
    const txt = work ? short(x.r.inTime) : x.kind === "ab" ? "✕" : x.kind === "off" ? "Off" : x.kind === "lv" ? "Leave" : x.kind === "none" ? "–" : "";
    const t2 = work && x.b != null && !x.live ? short(fmt(x.b)) : work && x.live ? "now" : "";
    const dim = filter && x.kind !== filter ? " dim" : "";
    const cls = ["rb", "v", flat ? "flat" : "", x.kind, x.today ? "today" : "", x.live ? "live" : "", x.fut ? "up" : "", dim.trim(), sel && sel.i === x.i ? "sel" : ""].filter(Boolean).join(" ");
    const al = `${x.day} ${MONTHS[x.dt.getMonth()]}, ${x.label}` + (x.a != null ? `, in ${x.r.inTime}${x.r.outTime ? ", out " + x.r.outTime : ""}` : "");
    const dl = (x.col * 0.075 + x.row * 0.035).toFixed(2);
    return `<button type="button" class="${cls}" data-day="${x.i}" role="gridcell" aria-label="${esc(al)}" style="--c:var(${c});--h:${h}%;--dl:${dl}s"><span class="n">${x.day}${x.edge ? `<small>${MON3(x.dt.getMonth())}</small>` : ""}</span>${flat ? "" : '<span class="lq"></span>'}<span class="t">${esc(txt)}</span>${t2 ? `<span class="t2">${esc(t2)}</span>` : ""}</button>`;
  }

  function rowHtml(x, D, i) {
    const c = KIND[x.kind].v, dim = filter && x.kind !== filter ? " dim" : "";
    const mid = x.a != null ? `${esc(x.r.inTime)} → ${esc(x.live ? "now" : x.r.outTime || "–")}${x.w ? `<small>${hm(x.w)} worked</small>` : ""}` : `—<small>${esc(x.label)}</small>`;
    return `<button type="button" class="rb li${sel && sel.i === x.i ? " sel" : ""}${dim}" data-day="${x.i}" style="--c:var(${c});--dl:${Math.min(i * .025, .9).toFixed(2)}s"><span class="d">${x.day}<small>${WD[x.wd]}${x.edge ? " " + MON3(x.dt.getMonth()) : ""}</small></span><span class="m">${mid}</span><span class="pl2">${esc(x.label)}</span></button>`;
  }

  function bodyHtml(D) {
    if (view === "list") return `<div class="lst" id="axList">${D.days.map((x, i) => rowHtml(x, D, i)).join("")}</div>`;
    const hdr = Array.from({ length: 7 }, (_, i) => `<span>${WD[(WEEK_START + i) % 7]}</span>`).join("");
    const blanks = '<span class="blank"></span>'.repeat(D.off);
    return `<div class="wd" aria-hidden="true">${hdr}</div><div class="gridv" id="axGrid" role="grid" aria-label="${MONTHS[D.m - 1]} ${D.y} cycle">${blanks}${D.days.map(x => cellHtml(x, D)).join("")}</div>`;
  }

  function detailHtml(x, D, S) {
    const c = KIND[x.kind].v, head = `<div class="dh" style="--c:var(${c})"><div class="big2">${x.day}</div><div class="dd"><b>${WDF[x.wd]}</b><span>${MONTHS[x.dt.getMonth()]} ${x.dt.getFullYear()}${x.today ? " · Today" : ""}</span></div><span class="pl2">${esc(x.label)}</span></div>`;
    let body = "";
    if (x.fut) body = `<p class="dmsg">This day hasn't come yet.</p>`;
    else if (x.a != null && x.kind !== "ab") {
      const end = x.b != null && x.b > x.a ? x.b : null, left = x.a / 14.4, width = end ? Math.max(1.2, (end - x.a) / 14.4) : 1.2;
      const track = end ? `<div class="trk" style="--c:var(${c})"><u class="${x.live ? "live" : ""}" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%"></u></div><div class="tks"><span>12a</span><span>6a</span><span>12p</span><span>6p</span><span>12a</span></div>` : "";
      let cmp = "";
      if (S.avgIn != null && S.n >= 3 && !x.live) {
        const df = Math.round(x.a - S.avgIn);
        cmp = Math.abs(df) <= 2 ? "Right on your usual arrival time." : `${Math.abs(df)} min ${df < 0 ? "earlier" : "later"} than your average arrival (${fmt(S.avgIn)}).`;
      }
      body = `${track}<div class="io"><div><small>In</small>${esc(x.r.inTime)}</div><span>→</span><div><small>Out</small>${x.live ? "Still in" : esc(x.r.outTime || "–")}</div></div>` +
        (x.w ? `<div class="dur" style="color:var(--${c.slice(2)})">${hm(x.w)} ${x.live ? "so far" : "worked"}</div>` : "") + (cmp ? `<div class="cmp">${esc(cmp)}</div>` : "");
    }
    else if (x.kind === "ab") body = `<p class="dmsg">No punch was recorded on this day.</p>`;
    else if (x.kind === "off") body = `<p class="dmsg">Weekly off or holiday. Nothing to record.</p>`;
    else if (x.kind === "lv") body = `<p class="dmsg">You were on leave${x.lwp ? " (without pay)" : ""}.</p>`;
    else body = `<p class="dmsg">No record found for this day.</p>`;
    const touch = window.matchMedia && matchMedia("(hover:none)").matches;
    const nav = `<div class="dn"><button type="button" class="rb nav" data-step="-1" aria-label="Previous day">‹</button><span class="hint">${touch ? "Swipe to change day" : "Use ← → keys to change day"}</span><button type="button" class="rb nav" data-step="1" aria-label="Next day">›</button></div>`;
    return head + body + nav;
  }

  function insightsHtml(S, C0, lateMin) {
    const items = [];
    if (S.n) items.push(["Avg arrival", fmt(S.avgIn)], ["Avg leave", fmt(S.avgOut)], ["Avg day", hm(Math.round(S.avgW))]);
    if (S.best) items.push(["Best streak", S.best + (S.best === 1 ? " day" : " days")]);
    const lm = C0.late > 0 ? `<div class="warn">⏰ Late ${esc(C0.late)} time(s) this cycle${lateMin ? " (" + esc(lateMin) + " min total)" : ""}</div>` : "";
    const fa = S.futAbs > 0 ? `<div class="note2">ℹ️ HRIS marks ${esc(S.futAbs)} upcoming day(s) as absent by default. They have not happened yet, so they are not counted.</div>` : "";
    if (!items.length && !lm && !fa) return "";
    return `<div class="card rise o5" style="--d:.24s">${items.length ? `<h3>This cycle</h3><div class="ins" style="margin-top:0">${items.map(i => `<div>${i[0]}<b>${esc(i[1])}</b></div>`).join("")}</div>` : ""}${lm}${fa}</div>`;
  }

  // ---------- main ----------
  let token = 0;
  window.axRender = async function (d) {
    const my = ++token, m0 = +$("month").value, y0 = +$("year").value;
    let g;
    try {
      g = await gather(d, m0, y0, () => { if (my === token && tab === "attendance") $("out").innerHTML = window.loaderHtml ? window.loaderHtml("attendance") : '<div class="loading">Loading...</div>'; });
    } catch (e) {
      if (my === token && tab === "attendance") { $("out").innerHTML = ""; showErr($("err"), e.message); }
      return;
    }
    if (my !== token || tab !== "attendance") return;
    draw(d, g, m0, y0);
  };

  function draw(d, g, m0, y0) {
    const s = d.summary || {}, D = build(g.pool, m0, y0), S = stats(D), k = D.m + "-" + D.y;
    filter = null;
    const C0 = { ok: 0, late: 0, ab: 0, lv: 0, off: 0 };
    D.days.forEach(x => { if (x.fut) return; if (x.kind === "ok") C0.ok++; else if (x.kind === "late") C0.late++; else if (x.kind === "ab") C0.ab++; else if (x.kind === "lv") C0.lv++; else if (x.kind === "off") C0.off++; });
    const exact = !g.fetched && +s.totalDays === D.n;                 // HRIS summary is only used when it describes exactly this cycle
    const lateMin = exact ? s.lateMinutes : "";
    if (!sel || sel.k !== k) {
      const t = new Date(), t0 = new Date(t.getFullYear(), t.getMonth(), t.getDate());
      let i = 0;
      if (t0 >= D.start && t0 <= D.end) i = Math.round((t0 - D.start) / 864e5);
      else if (t0 > D.end) i = D.n - 1;
      sel = { k, i: Math.min(i, D.n - 1) };
    }
    const cur = D.days[sel.i] || D.days[0];
    const yr = new Date().getFullYear(), ys = []; for (let i = Math.min(yr - 4, D.y); i <= Math.max(yr + 1, D.y); i++) ys.push(i);
    const chips = CHIP_ORDER.filter(q => S.count[q] > 0).map(q => `<button type="button" class="rb chip2" data-f="${q}" aria-pressed="false" style="--c:var(${KIND[q].v})"><i></i>${KIND[q].chip} <b>${S.count[q]}</b></button>`).join("");
    const rng = `${MON3(D.start.getMonth())} ${D.start.getDate()}, ${D.start.getFullYear()} → ${MON3(D.end.getMonth())} ${D.end.getDate()}, ${D.end.getFullYear()}`;

    $("out").innerHTML = `<div class="ax${view === "list" ? " listmode" : ""}" id="ax">
      <div class="side">
        ${idRow(d, s, D, C0, exact, lateMin)}
        <button class="pbtn rise o2" id="punchBtn" type="button" style="--d:.06s"><span class="pi" aria-hidden="true"></span><span>Last 10 day Punch<small>Tap to see your punch terminal history</small></span><span class="pgo" aria-hidden="true">›</span></button>
        <div class="card rise o4 det" id="axDet" style="--d:.18s">${detailHtml(cur, D, S)}</div>
        ${insightsHtml(S, C0, lateMin)}
      </div>
      <div class="main"><div class="card rise o3" style="--d:.1s">
        <div class="ch"><button type="button" class="rb nav" data-nav="-1" aria-label="Previous cycle">‹</button>
          <div class="ttl"><select class="sel" id="axM" aria-label="Month">${MONTHS.map((n, i) => `<option value="${i + 1}"${i + 1 === D.m ? " selected" : ""}>${n}</option>`).join("")}</select><select class="sel" id="axY" aria-label="Year">${ys.map(v => `<option${v === D.y ? " selected" : ""}>${v}</option>`).join("")}</select></div>
          <button type="button" class="rb nav" data-nav="1" aria-label="Next cycle">›</button></div>
        <div class="rng"><b>${rng}</b><span>${D.n} days</span></div>
        <div class="tools"><div class="seg" role="group" aria-label="View"><button type="button" class="rb${view === "cal" ? " on" : ""}" data-view="cal">Calendar</button><button type="button" class="rb${view === "list" ? " on" : ""}" data-view="list">List</button></div><button type="button" class="rb tdy" data-today>Today</button></div>
        <div class="chips">${chips}</div>
        <div id="axBody">${bodyHtml(D)}</div>
      </div></div></div>`;

    const root = $("ax"), det = $("axDet"), body = $("axBody");
    const play = () => requestAnimationFrame(() => requestAnimationFrame(() => { const gr = $("axGrid"); if (gr) gr.classList.add("go"); }));
    const cells = () => body.querySelectorAll("[data-day]");

    function pick(i, how) {
      if (i < 0 || i >= D.n) return;
      sel = { k, i };
      cells().forEach(el => { const on = +el.dataset.day === i; el.classList.toggle("sel", on); el.setAttribute("aria-selected", on); if (on && how === "key") el.focus({ preventScroll: false }); });
      det.innerHTML = detailHtml(D.days[i], D, S);
      if (how === "tap" && !wide() && view === "cal") { const r = det.getBoundingClientRect(); if (r.bottom > innerHeight - 8 || r.top < 0) det.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
    }
    function redraw() {
      body.innerHTML = bodyHtml(D);
      root.classList.toggle("listmode", view === "list");
      root.querySelectorAll("[data-view]").forEach(b => b.classList.toggle("on", b.dataset.view === view));
      play();
    }
    function applyFilter() {
      root.querySelectorAll("[data-f]").forEach(b => { const on = b.dataset.f === filter; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
      cells().forEach(el => el.classList.toggle("dim", !!filter && D.days[+el.dataset.day].kind !== filter));
    }
    function go(m, y) { $("month").value = String(m); $("year").value = String(y); switchTab("attendance"); }

    root.addEventListener("click", e => {
      const t = e.target.closest && e.target.closest("[data-day],[data-f],[data-view],[data-nav],[data-today],[data-step]");
      if (!t) return;
      if (t.dataset.day) return pick(+t.dataset.day, "tap");
      if (t.dataset.f) { filter = filter === t.dataset.f ? null : t.dataset.f; return applyFilter(); }
      if (t.dataset.view) { view = t.dataset.view; try { localStorage.setItem("srih_axview", view); } catch (er) {} return redraw(); }
      if (t.dataset.nav) { const n = new Date(D.y, D.m - 1 + +t.dataset.nav, 1); return go(n.getMonth() + 1, n.getFullYear()); }
      if (t.dataset.step) return pick(sel.i + +t.dataset.step, "step");
      if (t.hasAttribute("data-today")) {
        const n = new Date(), c = cycleOf(n);
        if (c.getMonth() + 1 !== D.m || c.getFullYear() !== D.y) { sel = null; return go(c.getMonth() + 1, c.getFullYear()); }
        return pick(Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - D.start) / 864e5), "tap");
      }
    });
    $("axM").onchange = $("axY").onchange = () => { sel = null; go($("axM").value, $("axY").value); };

    root.addEventListener("keydown", e => {
      const t = e.target.closest && e.target.closest("[data-day]");
      if (!t) return;
      const i = +t.dataset.day, listv = view === "list";
      const map = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: listv ? 1 : 7, ArrowUp: listv ? -1 : -7 };
      if (e.key in map) { e.preventDefault(); pick(Math.min(D.n - 1, Math.max(0, i + map[e.key])), "key"); }
      else if (e.key === "Home") { e.preventDefault(); pick(0, "key"); }
      else if (e.key === "End") { e.preventDefault(); pick(D.n - 1, "key"); }
    });

    let sx = null, sy = 0;
    det.addEventListener("touchstart", e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    det.addEventListener("touchend", e => {
      if (sx == null) return;
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) pick(sel.i + (dx < 0 ? 1 : -1), "step");
    }, { passive: true });

    play();
    setTimeout(() => { document.querySelectorAll("#out .axr circle[data-d]").forEach(c => c.setAttribute("stroke-dasharray", c.dataset.d)); }, 380);
    countUp("#out .axr b");
    if (window.punchWarm) window.punchWarm();
  }
})();
