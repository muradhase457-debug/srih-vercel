/* Salary Detector. Opens from the Salary tab (button at the bottom of the page, away from Show / Logout).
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
      // Only a FULLY approved application (Final approver done) may count as approved. "1st Approved" is still waiting.
      const ap = Approval.parse(r.statusName || r.status || "");
      const rejected = ap.isRejected, approved = ap.isFinal;
      out.list.push({ kind, from, to, approved, rejected, partial: ap.isPartial, pending: !approved && !rejected });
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
  // Only real, directly comparable facts are flagged. Anything that cannot be compared is simply left out of the result.
  const dedSum = (pay, re) => pay ? (pay.deduction || []).filter(x => re.test(x.name || "")).reduce((t, x) => t + (+x.amount || 0), 0) : null;
  function build(m, y, sh, pay, apps) {
    const s = sh.summary, T = today0(), out = [];
    const rows = sh.rows.filter(r => { const d = pd(r.date); return d && d <= T; });
    const late = rows.filter(r => /late/i.test(r.status)), absent = rows.filter(r => /absent/i.test(r.status));
    const cov = r => apps.map[dk(pd(r.date))] || { a: [], p: [] };
    const dates = l => l.map(r => dm(pd(r.date))).join(", ");
    const kinds = l => [...new Set(l.flatMap(r => cov(r).a.map(a => a.kind)))].join(" / ");
    const add = (st, t, n, v) => out.push({ st, t, n, v: v || "" });
    // wording for applications that are not fully approved: say "Final approval" when the 1st approver has already approved
    const waitFor = l => { const ps = l.flatMap(r => cov(r).p); return ps.length && ps.every(a => a.partial) ? "Final approval (1st approver has approved)" : ps.some(a => a.partial) ? "approval (some only have 1st approval)" : "approval"; };

    // 1. payable days (only when HRIS describes this exact cycle)
    const pm = pay ? String(pay.attendance || "").match(/\d+(\.\d+)?/) : null, pa = pm ? num(pm[0]) : null, pb = sh.exact ? num(s.payableDays) : null;
    if (pa != null && pb != null) {
      if (pa === pb) add("ok", "Payable days");
      else add("bad", "Payable days", "Attendance shows " + plural(Math.abs(pb - pa), "day") + (pb > pa ? " more" : " fewer") + " than the payslip counted.", "Payslip " + pa + " days, attendance " + pb + " days");
    }

    // 2. late days vs approved IOM / leave, and late deduction
    const lateDed = dedSum(pay, /late|delay/i);
    const lateCov = late.filter(r => cov(r).a.length), latePend = late.filter(r => !cov(r).a.length && cov(r).p.length);
    if (lateCov.length) add("bad", "Late days", kinds(lateCov) + " is approved for " + dates(lateCov) + ", but the day is still counted Late.");
    else if (pay && !late.length && lateDed > 0) add("bad", "Late deduction", "The payslip has a late deduction, but attendance shows no late day.", "Deducted " + money(lateDed));
    else if (latePend.length) add("warn", "Late days", "IOM / leave for " + dates(latePend) + " is still waiting for " + waitFor(latePend) + ".");
    else add("ok", "Late days");

    // 3. absent days vs approved IOM / leave, and absent deduction
    const lwp = sh.exact ? (+s.leaveWithoutPay || 0) : 0, absDed = dedSum(pay, /absent|lwp|without|unpaid/i);
    const absCov = absent.filter(r => cov(r).a.length), absPend = absent.filter(r => !cov(r).a.length && cov(r).p.length);
    if (absCov.length) add("bad", "Absent days", kinds(absCov) + " is approved for " + dates(absCov) + ", but the day is counted Absent.");
    else if (pay && !absent.length && !lwp && absDed > 0) add("bad", "Absent deduction", "The payslip has an absent / unpaid deduction, but attendance shows none.", "Deducted " + money(absDed));
    else if (absPend.length) add("warn", "Absent days", "IOM / leave for " + dates(absPend) + " is still waiting for " + waitFor(absPend) + ".");
    else add("ok", "Absent days");

    // 4. net pay must equal bank pay + cash pay on the same payslip.
    //    (The payslip list holds only add-ons such as OT, not the basic pay, so "allowance - deduction" can never be used here.)
    const net = pay ? num(pay.net) : null, paid = pay ? (num(pay.bank) || 0) + (num(pay.cash) || 0) : 0;
    if (pay && net != null && paid > 0) {
      if (Math.abs(net - paid) <= 1) add("ok", "Net pay");
      else add("bad", "Net pay", "Net pay is not the same as bank pay plus cash pay on the payslip.", "Net " + money(net) + ", bank + cash " + money(paid));
    }

    // 5. applications still waiting inside the cycle
    const wait = apps.list.filter(a => a.pending && a.to >= sh.start && a.from <= sh.end);
    if (wait.length) add("warn", "Waiting for approval", wait.map(a => a.kind + " " + dm(a.from) + (+a.to !== +a.from ? "-" + dm(a.to) : "") + (a.partial ? " (1st approved, Final pending)" : "")).join(", ") + " not fully approved yet. It may not be in this salary.");
    else add("ok", "Waiting for approval");
    return out;
  }
  function hrText(res) {
    const bad = res.filter(r => r.cks.some(c => c.st === "bad"));
    const label = res.length === 1 ? res[0].label : res[0].label + " to " + res[res.length - 1].label;
    return "Subject: Please check my salary (" + label + ")\n\nDear Sir / Madam,\n\nWhile comparing my payslip with my HRIS attendance, IOM and leave records, I found:\n\n" +
      bad.map(r => r.label + "\n" + r.cks.filter(c => c.st === "bad").map((c, i) => "  " + (i + 1) + ") " + c.t + ": " + c.n + (c.v ? " (" + c.v + ")" : "")).join("\n")).join("\n\n") +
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
    const T = res.length, st = r => r.err || !r.cks.length ? "na" : r.cks.some(c => c.st === "bad") ? "bad" : r.cks.some(c => c.st === "warn") ? "warn" : "good";
    const nGood = res.filter(r => st(r) === "good").length;
    let bad = 0, warn = 0;
    res.forEach(r => r.cks.forEach(c => { if (c.st === "bad") bad++; else if (c.st === "warn") warn++; }));
    const readable = res.filter(r => st(r) !== "na").length;
    const tone = bad ? "bad" : warn ? "warn" : readable ? "good" : "warn";
    const head = !readable ? "Nothing to compare" : bad ? plural(bad, "thing") + " to check" : warn ? "Looks fine, " + plural(warn, "note") : "Everything matches";
    const sentence = !readable ? "No readable data was found for these months." : bad ? "Open a red month to see it. The button below writes the message for HR." : warn ? "Some applications are still waiting for approval." : "Payslip, attendance, IOM and leave agree.";
    const C = 2 * Math.PI * 52, pct = T ? nGood / T : 0;
    const cards = res.map((r, i) => {
      const s = st(r), issues = r.cks.filter(c => c.st === "bad" || c.st === "warn");
      const nb = issues.filter(c => c.st === "bad").length, nw = issues.length - nb;
      const pill = s === "na" ? '<span class="sdpill na">' + (r.err ? "No data" : "No payslip") + "</span>" : nb ? '<span class="sdpill bad">' + nb + " to check</span>" : nw ? '<span class="sdpill warn">' + nw + " note" + (nw > 1 ? "s" : "") + "</span>" : '<span class="sdpill good">✓ Matches</span>';
      const net = r.pay && num(r.pay.net) != null ? '<span class="sdnet">Net ' + esc(money(num(r.pay.net))) + "</span>" : "";
      const top = "<div><b>" + esc(r.label) + "</b>" + net + "</div>" + pill;
      if (r.err || !issues.length) return '<div class="mc ' + s + '" style="--i:' + i + '"><div class="mcs-top">' + top + '</div>' + (r.err ? '<p class="sdn pad">' + esc(r.err) + "</p>" : "") + "</div>";
      const body = issues.map(c => '<div class="ck ' + c.st + '"><span class="ckd" aria-hidden="true">' + (c.st === "bad" ? "✕" : "!") + '</span><div><b>' + esc(c.t) + '</b><p class="sdn">' + esc(c.n) + "</p>" + (c.v ? '<p class="sdv2">' + esc(c.v) + "</p>" : "") + "</div></div>").join("");
      return '<details class="mc ' + s + '" style="--i:' + i + '"><summary>' + top + '<span class="sdch" aria-hidden="true">›</span></summary><div class="mcb">' + body + "</div></details>";
    }).join("");
    sub(T === 1 ? res[0].label : res[0].label + " to " + res[T - 1].label);
    $b().innerHTML = '<div class="sdres ' + tone + '"><div class="sdhero"><div class="aura ' + tone + '"><i class="a1"></i><i class="a2"></i><i class="a3"></i><b class="core"></b>' +
      '<svg class="scr" viewBox="0 0 120 120" aria-hidden="true"><circle class="bg" cx="60" cy="60" r="52"/><circle class="arc" cx="60" cy="60" r="52" style="--len:' + (C * pct).toFixed(1) + ";--c:" + C.toFixed(1) + '"/></svg>' +
      '<div class="scn"><b id="sdN" data-to="' + nGood + '">0</b><span>of ' + T + " OK</span></div></div>" +
      '<h3 class="sdh">' + esc(head) + "</h3><p class=\"sdp\">" + esc(sentence) + '</p></div><div class="mcs">' + cards + "</div>" +
      (bad ? '<button class="sdhr" id="sdHr" type="button">Copy message for HR</button><textarea class="sdta" id="sdTa" readonly hidden aria-label="Message for HR"></textarea><span class="sdcp" id="sdCp" aria-live="polite"></span>' : "") +
      '<button class="sdagain" id="sdAgain" type="button">Check other months</button>' +
      '<p class="sdfine">Only numbers and dates that can be compared directly are checked. HR decides if a deduction follows company rules.</p></div>';
    box.classList.remove("burst"); void box.offsetWidth; box.classList.add("burst");
    countTo($b().querySelector("#sdN"));
    $b().querySelector("#sdAgain").onclick = () => { run++; picker(); };
    const hb = $b().querySelector("#sdHr");
    if (hb) hb.onclick = async () => {
      const txt = hrText(res), ta = $b().querySelector("#sdTa"), cp = $b().querySelector("#sdCp");
      try { await navigator.clipboard.writeText(txt); cp.textContent = "Copied. Paste it in your message to HR."; }
      catch (e) { ta.hidden = false; ta.value = txt; ta.focus(); ta.select(); cp.textContent = "Select and copy this text."; }
    };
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
