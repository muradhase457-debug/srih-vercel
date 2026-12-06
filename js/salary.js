/* Salary Detector. Opens from the Attendance tab (button under "Last 10 day Punch").
   Pick a From month and a To month, tap Calculate, and every month is checked: payslip <-> attendance <-> IOM / leave history.
   Read-only. Uses app.js globals ($, esc, MONTHS, cache, call, key). Nothing is saved or sent anywhere except the normal read requests.
   The company's salary rules are NOT guessed: only numbers and dates that can be compared directly are compared. */
(function () {
  "use strict";
  const reduce = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const pad = n => String(n).padStart(2, "0");
  const pd = s => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(s || "")); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; };
  const dk = d => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  const dm = d => pad(d.getDate()) + "/" + pad(d.getMonth() + 1);
  const num = v => { const x = parseFloat(String(v == null ? "" : v).replace(/,/g, "")); return isNaN(x) ? null : x; };
  const money = n => "BDT " + (+n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
  const today0 = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); };
  const cycleRange = (m, y) => ({ start: new Date(y, m - 2, 26), end: new Date(y, m - 1, 25) });   // company cycle: 26th -> 25th

  let box = null, lastFocus = null, run = 0;

  // ---------- data ----------
  async function sheet(m, y) {
    const { start, end } = cycleRange(m, y), pool = {};
    const add = d => ((d && d.rows) || []).forEach(r => { pool[r.date] = r; });
    const get = async (mm, yy) => {
      const ck = "attendance|" + mm + "-" + yy;
      if (cache[ck]) return cache[ck];
      const d = await call("attendance", { month: String(mm), year: String(yy) });
      cache[ck] = d; return d;
    };
    const d0 = await get(m, y); add(d0);
    const span = () => Object.keys(pool).map(pd).filter(Boolean).map(Number);
    let t = span();
    if (!t.length || Math.min(...t) > +start) { const p = new Date(y, m - 2, 1); try { add(await get(p.getMonth() + 1, p.getFullYear())); } catch (e) {} }
    t = span();
    if ((!t.length || Math.max(...t) < +end) && end <= today0()) { const n = new Date(y, m, 1); try { add(await get(n.getMonth() + 1, n.getFullYear())); } catch (e) {} }
    const rows = Object.values(pool).filter(r => { const d = pd(r.date); return d && d >= start && d <= end; }).sort((a, b) => pd(a.date) - pd(b.date));
    const n = Math.round((end - start) / 864e5) + 1, s = d0.summary || {};
    return { rows, summary: s, exact: +s.totalDays === n, n, start, end };
  }
  async function cached(page) {
    const ck = page + "|" + key();
    if (cache[ck]) return cache[ck];
    const d = await call(page); cache[ck] = d; return d;
  }
  async function loadApps() {
    const out = { list: [], map: {}, ok: true };
    const [b, i] = await Promise.all([cached("balance").catch(() => null), cached("iom").catch(() => null)]);
    if (!b && !i) out.ok = false;
    const push = (rows, kind) => (rows || []).forEach(r => {
      const from = pd(r.from), to = pd(r.to) || from; if (!from) return;
      const st = String(r.statusName || r.status || "");
      const rejected = /reject|cancel|den|declin/i.test(st);
      const approved = !rejected && /approv/i.test(st) && !/pending|not\s*approv|un-?approv/i.test(st);
      out.list.push({ kind, from, to, approved, rejected, pending: !approved && !rejected });
    });
    push(b && b.history, "Leave"); push(i && i.history, "IOM");
    out.list.forEach(a => {
      if (a.rejected) return;
      for (let d = new Date(a.from), n = 0; d <= a.to && n < 62; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), n++) {
        const k = dk(d), e = out.map[k] || (out.map[k] = { a: [], p: [] });
        (a.approved ? e.a : e.p).push(a);
      }
    });
    return out;
  }

  // ---------- the checks ----------
  const dedSum = (pay, re) => pay ? (pay.deduction || []).filter(x => re.test(x.name || "")).reduce((t, x) => t + (+x.amount || 0), 0) : null;
  function build(m, y, sh, pay, apps) {
    const s = sh.summary, T = today0(), out = [];
    const rows = sh.rows.filter(r => { const d = pd(r.date); return d && d <= T; });
    const late = rows.filter(r => /late/i.test(r.status)), absent = rows.filter(r => /absent/i.test(r.status));
    const cov = r => apps.map[dk(pd(r.date))] || { a: [], p: [] };
    const dates = l => l.map(r => dm(pd(r.date))).join(", ");
    const kinds = l => [...new Set(l.flatMap(r => cov(r).a.map(a => a.kind)))].join(" / ");

    // 1. payable days
    const pm = pay ? String(pay.attendance || "").match(/\d+(\.\d+)?/) : null, pa = pm ? num(pm[0]) : null, pb = sh.exact ? num(s.payableDays) : null;
    if (pa != null && pb != null) out.push(pa === pb
      ? { st: "ok", t: "Payable days", aL: "Payslip", aV: pa + " days", bL: "Attendance", bV: pb + " days", n: "Both sides count the same number of days." }
      : { st: "bad", t: "Payable days", aL: "Payslip", aV: pa + " days", bL: "Attendance", bV: pb + " days", n: "Attendance shows " + plural(Math.abs(pb - pa), "day") + (pb > pa ? " more" : " fewer") + " than the payslip counted." });
    else out.push({ st: "na", t: "Payable days", n: !pay ? "No payslip found for this month yet." : pa == null ? "The payslip does not show attendance days." : "HRIS summary does not describe this exact cycle, so days cannot be compared." });

    // 2. late vs approved IOM / leave, late deduction
    const lateDed = dedSum(pay, /late|delay/i);
    const lateCov = late.filter(r => cov(r).a.length), latePend = late.filter(r => !cov(r).a.length && cov(r).p.length);
    let st = "ok", n = late.length ? "Late days have no approved IOM or leave over them." : "No late days in this cycle.";
    if (lateCov.length) { st = "bad"; n = kinds(lateCov) + " approved for " + dates(lateCov) + ", but the day is still counted Late."; }
    else if (pay && !late.length && lateDed > 0) { st = "bad"; n = "The payslip has a late deduction, but attendance shows no late day."; }
    else if (latePend.length) { st = "warn"; n = "IOM / leave for " + dates(latePend) + " is still waiting for approval."; }
    out.push({ st, t: "Late days", aL: "Attendance", aV: plural(late.length, "day"), bL: "Late deduction", bV: pay ? (lateDed > 0 ? money(lateDed) : "None") : "-", n });

    // 3. absent / unpaid leave
    const lwp = sh.exact ? (+s.leaveWithoutPay || 0) : 0, absDed = dedSum(pay, /absent|lwp|without|unpaid/i);
    const absCov = absent.filter(r => cov(r).a.length), absPend = absent.filter(r => !cov(r).a.length && cov(r).p.length);
    st = "ok"; n = absent.length ? "No approved IOM or leave covers these days." : "No absent days in this cycle.";
    if (absCov.length) { st = "bad"; n = kinds(absCov) + " approved for " + dates(absCov) + ", but the day is counted Absent."; }
    else if (pay && !absent.length && !lwp && absDed > 0) { st = "bad"; n = "The payslip has an absent / unpaid deduction, but attendance shows none."; }
    else if (absPend.length) { st = "warn"; n = "IOM / leave for " + dates(absPend) + " is still waiting for approval."; }
    out.push({ st, t: "Absent and unpaid leave", aL: "Attendance", aV: plural(absent.length, "day") + (lwp ? " + " + lwp + " unpaid" : ""), bL: "Deduction", bV: pay ? (absDed > 0 ? money(absDed) : "None") : "-", n });

    // 4. net pay arithmetic
    const net = pay ? num(pay.net) : null;
    if (pay && net != null) {
      const calc = (+pay.totalAllowance || 0) - (+pay.totalDeduction || 0), okk = Math.abs(calc - net) <= 1;
      out.push({ st: okk ? "ok" : "bad", t: "Net pay", aL: "Allowance - Deduction", aV: money(calc), bL: "Net pay on payslip", bV: money(net), n: okk ? "Total allowance minus total deduction equals the net pay." : "The numbers do not add up (difference " + money(Math.abs(calc - net)) + "). It may be an advance or adjustment. Ask HR." });
    } else out.push({ st: "na", t: "Net pay", n: "No payslip found for this month yet." });

    // 5. applications still waiting inside the cycle
    const wait = apps.list.filter(a => a.pending && a.to >= sh.start && a.from <= sh.end);
    out.push({ st: wait.length ? "warn" : "ok", t: "Applications waiting", aL: "Pending", aV: String(wait.length), n: wait.length ? wait.map(a => a.kind + " " + dm(a.from) + (+a.to !== +a.from ? "-" + dm(a.to) : "")).join(", ") + " not approved yet. It may not be in this salary." : (apps.ok ? "No leave or IOM is waiting in this cycle." : "Leave / IOM history could not be loaded.") });
    return out;
  }
  function hrText(label, cks) {
    const bad = cks.filter(c => c.st === "bad");
    return "Subject: Please check my " + label + " salary\n\nDear Sir / Madam,\n\nWhile comparing my " + label + " payslip with my HRIS attendance, IOM and leave records, I found:\n\n" +
      bad.map((c, i) => (i + 1) + ") " + c.t + ": " + c.n + (c.aV ? " (" + c.aL + ": " + c.aV + (c.bV ? "; " + c.bL + ": " + c.bV : "") + ")" : "")).join("\n") +
      "\n\nPlease check and let me know. I can share any document if needed.\n\nThank you.";
  }

  // ---------- screens ----------
  const ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/><path d="M8 10.5l1.8 1.8L13 9"/></svg>';
  function shell() {
    const o = document.createElement("div");
    o.className = "sdv"; o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true"); o.setAttribute("aria-label", "Salary Detector");
    o.innerHTML = '<div class="sdbox"><div class="sdtop"><span class="sdlogo">' + ICON + '</span><div><b>Salary Detector</b><span id="sdSub">Payslip vs attendance, IOM and leave</span></div><button class="sdx" type="button" aria-label="Close">✕</button></div><div id="sdBody"></div></div>';
    return o;
  }
  const $b = () => box && box.querySelector("#sdBody");
  const sub = t => { const e = box && box.querySelector("#sdSub"); if (e) e.textContent = t; };

  function picker(err) {
    const now = new Date(), cyc = now.getDate() >= 26 ? new Date(now.getFullYear(), now.getMonth() + 1, 1) : now;
    const def = new Date(cyc.getFullYear(), cyc.getMonth() - 1, 1);
    const ys = []; for (let i = now.getFullYear() - 4; i <= now.getFullYear() + 1; i++) ys.push(i);
    const mo = (id, sel) => '<select id="' + id + '" aria-label="Month">' + MONTHS.map((n, i) => '<option value="' + (i + 1) + '"' + (i === sel ? " selected" : "") + ">" + n + "</option>").join("") + "</select>";
    const yr = (id, sel) => '<select id="' + id + '" aria-label="Year">' + ys.map(v => "<option" + (v === sel ? " selected" : "") + ">" + v + "</option>").join("") + "</select>";
    sub("Payslip vs attendance, IOM and leave");
    $b().innerHTML = '<div class="sdpick"><div class="sdorb"><i></i><i></i><b>' + ICON + '</b></div>' +
      '<h3>Which months do you want to check?</h3><p>Pick the first and last month. Every month in between is checked too (up to 12).</p>' +
      '<div class="sdrow"><label>From</label><div>' + mo("sdFm", def.getMonth()) + yr("sdFy", def.getFullYear()) + '</div></div>' +
      '<div class="sdrow"><label>To</label><div>' + mo("sdTm", def.getMonth()) + yr("sdTy", def.getFullYear()) + '</div></div>' +
      '<div class="sderr" id="sdErr" role="alert">' + esc(err || "") + '</div>' +
      '<button class="sdgo" id="sdCalc" type="button">Calculate</button>' +
      '<p class="sdfine">Only numbers and dates that can be compared directly are checked. Your company salary rules are never guessed. Nothing is saved.</p></div>';
    $b().querySelector("#sdCalc").onclick = start;
  }

  function loading(txt, i, n) {
    $b().innerHTML = '<div class="sdload"><div class="aura sm"><i class="a1"></i><i class="a2"></i><i class="a3"></i><b class="core"></b></div><h3 id="sdLt">' + esc(txt) + '</h3><div class="sdbar"><i style="width:' + Math.round(i / n * 100) + '%"></i></div><p>Month ' + Math.min(i + 1, n) + ' of ' + n + '</p></div>';
  }

  async function start() {
    const g = id => +box.querySelector("#" + id).value;
    const a = new Date(g("sdFy"), g("sdFm") - 1, 1), b = new Date(g("sdTy"), g("sdTm") - 1, 1);
    if (b < a) return picker("The To month must be the same as or after the From month.");
    const list = []; for (let d = new Date(a); d <= b; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) list.push([d.getMonth() + 1, d.getFullYear()]);
    if (list.length > 12) return picker("Please pick 12 months or fewer.");
    const my = ++run, results = [];
    loading("Getting ready", 0, list.length); sub("Reading your records");
    let apps; try { apps = await loadApps(); } catch (e) { apps = { list: [], map: {}, ok: false }; }
    for (let i = 0; i < list.length; i++) {
      if (my !== run || !box) return;
      const [m, y] = list[i], label = MONTHS[m - 1] + " " + y;
      loading("Reading " + label, i, list.length);
      let sh = null, pay = null, err = "";
      try {
        const [s, p] = await Promise.all([sheet(m, y), (async () => { const ck = "payslip|" + m + "-" + y; if (cache[ck]) return cache[ck]; try { const d = await call("payslip", { month: String(m), year: String(y) }); cache[ck] = d; return d; } catch (e) { return null; } })()]);
        sh = s; pay = p;
      } catch (e) { err = e && e.message === "Failed to fetch" ? "Can't reach the server." : (e && e.message) || "Could not read this month."; }
      if (my !== run || !box) return;
      results.push({ m, y, label, err, pay, cks: sh ? build(m, y, sh, pay, apps) : [] });
    }
    show(results);
  }

  function show(res) {
    let ok = 0, bad = 0, warn = 0;
    res.forEach(r => r.cks.forEach(c => { if (c.st === "ok") ok++; else if (c.st === "bad") bad++; else if (c.st === "warn") warn++; }));
    const tot = ok + bad + warn, pct = tot ? ok / tot : 0;
    const tone = bad ? "bad" : warn ? "warn" : "good";
    const head = !tot ? "Nothing to compare" : bad ? plural(bad, "thing") + " to check" : warn ? "Looks fine, " + plural(warn, "note") : "Everything matches";
    const sentence = !tot ? "No readable data was found for these months." : bad ? "Show the red items to HR. The message button writes it for you." : warn ? "Some applications are still waiting for approval." : "Payslip, attendance, IOM and leave agree with each other.";
    const C = 2 * Math.PI * 52;
    const cards = res.map((r, i) => {
      const nb = r.cks.filter(c => c.st === "bad").length, nw = r.cks.filter(c => c.st === "warn").length;
      const cnt = r.cks.filter(c => c.st !== "na").length;
      const pill = r.err || !cnt ? '<span class="sdpill na">No data</span>' : nb ? '<span class="sdpill bad">' + nb + " to check</span>" : nw ? '<span class="sdpill warn">' + nw + " note" + (nw > 1 ? "s" : "") + "</span>" : '<span class="sdpill good">All match</span>';
      const net = r.pay && num(r.pay.net) != null ? '<span class="sdnet">Net ' + esc(money(num(r.pay.net))) + "</span>" : "";
      const body = r.err ? '<p class="sdn">' + esc(r.err) + "</p>" : r.cks.map((c, j) => {
        const vals = c.aV ? '<div class="sdvs"><div><small>' + esc(c.aL) + "</small><b>" + esc(c.aV) + "</b></div>" + (c.bV ? '<div class="sdvs-m ' + c.st + '"></div><div><small>' + esc(c.bL) + "</small><b>" + esc(c.bV) + "</b></div>" : "") + "</div>" : "";
        return '<div class="ck ' + c.st + '" style="--j:' + j + '"><span class="ckd" aria-hidden="true">' + (c.st === "ok" ? "✓" : c.st === "bad" ? "✕" : c.st === "warn" ? "!" : "–") + '</span><div><b>' + esc(c.t) + "</b>" + vals + '<p class="sdn">' + esc(c.n) + "</p></div></div>";
      }).join("") + (nb ? '<button class="sdhr" type="button" data-hr="' + i + '">Copy message for HR</button><textarea class="sdta" id="sdta' + i + '" readonly hidden aria-label="Message for HR"></textarea><span class="sdcp" id="sdcp' + i + '" aria-live="polite"></span>' : "");
      return '<details class="mc ' + (nb ? "bad" : nw ? "warn" : "good") + '" style="--i:' + i + '"' + (nb || nw || i === 0 ? " open" : "") + "><summary><div><b>" + esc(r.label) + "</b>" + net + "</div>" + pill + '<span class="sdch" aria-hidden="true">›</span></summary><div class="mcb">' + body + "</div></details>";
    }).join("");
    sub(res.length === 1 ? res[0].label : res[0].label + " to " + res[res.length - 1].label);
    $b().innerHTML = '<div class="sdres ' + tone + '"><div class="sdhero"><div class="aura ' + tone + '"><i class="a1"></i><i class="a2"></i><i class="a3"></i><b class="core"></b>' +
      '<svg class="scr" viewBox="0 0 120 120" aria-hidden="true"><circle class="bg" cx="60" cy="60" r="52"/><circle class="arc" cx="60" cy="60" r="52" style="--len:' + (C * pct).toFixed(1) + ";--c:" + C.toFixed(1) + '"/></svg>' +
      '<div class="scn"><b id="sdN" data-to="' + ok + '">0</b><span>of ' + tot + " matched</span></div></div>" +
      '<h3 class="sdh">' + esc(head) + "</h3><p class=\"sdp\">" + esc(sentence) + '</p></div><div class="mcs">' + cards + '</div><button class="sdagain" id="sdAgain" type="button">Check other months</button>' +
      '<p class="sdfine">Only numbers and dates that can be compared directly are checked. Whether a deduction follows company rules is for HR to decide.</p></div>';
    box.classList.remove("burst"); void box.offsetWidth; box.classList.add("burst");
    countTo($b().querySelector("#sdN"));
    $b().querySelector("#sdAgain").onclick = () => { run++; picker(); };
    $b().querySelectorAll("[data-hr]").forEach(btn => btn.onclick = async () => {
      const i = +btn.dataset.hr, txt = hrText(res[i].label, res[i].cks), ta = $b().querySelector("#sdta" + i), cp = $b().querySelector("#sdcp" + i);
      try { await navigator.clipboard.writeText(txt); cp.textContent = "Copied. Paste it in your message to HR."; }
      catch (e) { ta.hidden = false; ta.value = txt; ta.focus(); ta.select(); cp.textContent = "Select and copy this text."; }
    });
  }
  function countTo(el) {
    if (!el) return; const to = +el.dataset.to || 0;
    if (reduce() || !to) { el.textContent = to; return; }
    const t0 = performance.now() + 700;
    (function f(n) { const p = Math.max(0, Math.min(1, (n - t0) / 900)); el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(f); })(performance.now());
  }

  function close() {
    if (!box) return;
    const b = box; box = null; run++;
    document.removeEventListener("keydown", onKey, true);
    const fin = () => { b.remove(); document.documentElement.style.overflow = ""; if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) {} } };
    if (reduce()) return fin();
    b.classList.add("out"); setTimeout(fin, 240);
  }
  function onKey(e) { if (box && e.key === "Escape") { e.preventDefault(); close(); } }
  function open(btn) {
    if (box) return;
    lastFocus = btn || document.activeElement;
    box = shell(); document.body.appendChild(box);
    document.documentElement.style.overflow = "hidden";
    box.addEventListener("click", e => { if (e.target === box) close(); });
    box.querySelector(".sdx").onclick = close;
    document.addEventListener("keydown", onKey, true);
    picker();
  }
  document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("#salBtn"); if (b) open(b); });
  const lo = document.getElementById("logout");
  if (lo) lo.addEventListener("click", close);
})();
