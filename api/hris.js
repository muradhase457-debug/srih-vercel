// SRIH - Vercel Function: PRAN-RFL HRIS proxy (view-only pages; never applies or saves anything)
// ID/Password are never stored or logged.

const BASE = "http://hris.prangroup.com:8686";
const LOGIN_URL = BASE + "/Login.aspx";
const PAGES = {
  attendance: BASE + "/Pages/Portal/Attendance.aspx",
  payslip: BASE + "/Pages/Portal/Payslip.aspx",
  purchase: BASE + "/Pages/Payroll/PurchaseDetails.aspx",
  balance: BASE + "/Pages/Portal/QLvApplication.aspx",
  iom: BASE + "/Pages/Portal/QPersonalIOM.aspx",
  order: BASE + "/Pages/ProductPurchase/ProductOrder.aspx",
  profile: BASE + "/Pages/Portal/ProfileUpdate.aspx",
};
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];

const UA = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

// ---------- helpers ----------
const dec = s => String(s || "").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const text = h => dec(String(h || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ")).replace(/\s+/g, " ").trim();
function attr(tag, name) {
  const m = tag.match(new RegExp("\\s" + name + '\\s*=\\s*"([^"]*)"', "i")) || tag.match(new RegExp("\\s" + name + "\\s*=\\s*'([^']*)'", "i"));
  return m ? dec(m[1]) : "";
}
function allInputs(html) {
  return (html.match(/<input[^>]*>/gi) || []).map(t => ({
    type: (attr(t, "type") || "text").toLowerCase(), name: attr(t, "name"), value: attr(t, "value"), checked: /\schecked/i.test(t),
  }));
}
function allSelects(html) {
  return [...html.matchAll(/<select([^>]*)>([\s\S]*?)<\/select>/gi)].map(m => ({
    name: attr(m[1], "name"),
    options: [...m[2].matchAll(/<option([^>]*)>([\s\S]*?)<\/option>/gi)].map(o => ({
      value: attr(o[1], "value"), text: text(o[2]), selected: /\sselected/i.test(o[1]),
    })),
  }));
}
// all form fields (except buttons/submit) - needed for an ASP.NET postback
function formFields(html) {
  const f = {};
  for (const i of allInputs(html)) {
    if (!i.name) continue;
    if (["button", "submit", "image", "file", "reset"].includes(i.type)) continue;
    if ((i.type === "checkbox" || i.type === "radio") && !i.checked) continue;
    f[i.name] = i.value;
  }
  for (const s of allSelects(html)) {
    if (!s.name || !s.options.length) continue;
    const sel = s.options.find(o => o.selected) || s.options[0];
    f[s.name] = sel.value;
  }
  for (const k of Object.keys(f)) if (k.startsWith("ctl00$Header$")) delete f[k];
  return f;
}
function setSelect(html, nameEnd, fields, wantText, wantValue) {
  const s = allSelects(html).find(x => x.name && x.name.endsWith(nameEnd));
  if (!s) return false;
  const o = s.options.find(o => (wantText && o.text.toLowerCase() === String(wantText).toLowerCase()) || (wantValue != null && o.value === String(wantValue)));
  if (!o) return false;
  fields[s.name] = o.value;
  return true;
}
function updateJar(res, jar) {
  const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const c of list) { const kv = c.split(";")[0]; const i = kv.indexOf("="); jar[kv.slice(0, i).trim()] = kv.slice(i + 1); }
}
const cookieHeader = jar => Object.entries(jar).map(([k, v]) => k + "=" + v).join("; ");

// HRIS sometimes cannot open a connection quickly (connect timeout). Fixes:
//  - GET (safe to repeat): if the first connection is slow to open, start a 2nd (after 3s) and 3rd (after 6s) one; the first answer wins.
//  - POST: only retried when the connection could not even be opened (so nothing is ever sent twice).
const CONNECT_ERR = ["UND_ERR_CONNECT_TIMEOUT", "ECONNREFUSED", "EAI_AGAIN", "ETIMEDOUT"];
const retryable = e => CONNECT_ERR.includes(e && e.cause && e.cause.code);
function hedgedGet(url, opts) {
  return new Promise((resolve, reject) => {
    const ctrls = []; let done = false, started = 0, failed = 0, timer = null, lastErr;
    const stop = keep => { done = true; clearTimeout(timer); ctrls.forEach(c => { if (c !== keep) { try { c.abort(); } catch (_) {} } }); };
    const launch = () => {
      if (done || started >= 3) return;
      started++;
      const ac = new AbortController(); ctrls.push(ac);
      fetch(url, { ...opts, signal: ac.signal }).then(r => {
        if (done) { try { r.body && r.body.cancel(); } catch (_) {} return; }
        stop(ac); resolve(r);
      }).catch(e => {
        if (done) return;
        lastErr = e; failed++;
        if (!retryable(e)) { stop(null); return reject(e); }
        if (failed >= started) { if (started < 3) launch(); else { stop(null); reject(lastErr); } }
      });
      if (started < 3) timer = setTimeout(launch, 3000);
    };
    launch();
  });
}
async function fx(url, opts) {
  const isGet = !opts || !opts.method || String(opts.method).toUpperCase() === "GET";
  if (isGet) return hedgedGet(url, opts);
  let last;
  for (let i = 0; i < 2; i++) {
    try { return await fetch(url, opts); }
    catch (e) { last = e; if (!retryable(e)) throw e; }
  }
  throw last;
}
async function get(url, jar) {
  const r = await fx(url, { headers: { ...UA, Cookie: cookieHeader(jar) }, redirect: "manual" });
  updateJar(r, jar);
  return r;
}
async function post(url, jar, fields) {
  const r = await fx(url, {
    method: "POST", redirect: "manual",
    headers: { ...UA, "Content-Type": "application/x-www-form-urlencoded", Cookie: cookieHeader(jar), Referer: url },
    body: new URLSearchParams(fields),
  });
  updateJar(r, jar);
  return r;
}

class UserError extends Error { constructor(m, code) { super(m); this.code = code || 400; } }

async function login(id, pass) {
  const jar = {};
  const r1 = await get(LOGIN_URL, jar);
  const h1 = await r1.text();
  const ins = allInputs(h1);
  const userField = ins.find(i => i.type === "text" && i.name);
  const passField = ins.find(i => i.type === "password" && i.name);
  const btn = ins.find(i => (i.type === "submit" || i.type === "button" || i.type === "image") && i.name);
  if (!userField || !passField) throw new UserError("Could not find the HRIS login form (status " + r1.status + ")", 502);
  const f = {};
  for (const i of ins) if (i.type === "hidden" && i.name) f[i.name] = i.value;
  f[userField.name] = id; f[passField.name] = pass;
  if (btn) f[btn.name] = btn.value || "Login";
  const r2 = await post(LOGIN_URL, jar, f);
  const h2 = r2.status === 200 ? await r2.text() : "";
  if (r2.status === 200 && /type\s*=\s*["']?password/i.test(h2)) throw new UserError("Login failed: wrong ID or password", 401);
  return jar;
}

// select year/month, then press Show
async function showMonth(url, jar, year, month, extra = {}) {
  const r = await get(url, jar);
  if (r.status >= 300 && r.status < 400) throw new UserError("Login did not complete (redirected)", 401);
  const h = await r.text();
  const f = formFields(h);
  setSelect(h, "ddlYear", f, String(year));
  setSelect(h, "ddlSmonth", f, MONTHS[Number(month) - 1]);
  for (const [k, v] of Object.entries(extra)) setSelect(h, k, f, null, v);
  const show = allInputs(h).find(i => i.type === "submit" && /btnShow$/.test(i.name));
  if (show) f[show.name] = show.value;
  const r2 = await post(url, jar, f);
  return { html: await r2.text(), page: h };
}

// ---------- parsers ----------
function parseAttendance(html) {
  const t = text(html);
  const pick = re => { const m = t.match(re); return m ? m[1].trim() : ""; };
  const summary = {
    staffId: pick(/StaffID:\s*([A-Za-z0-9]+)/i),
    name: pick(/Name:\s*(.+?)\s+Total Days/i),
    totalDays: pick(/Total Days:\s*(\d+)/i),
    payableDays: pick(/Payable Days:\s*(\d+)/i),
    lateMinutes: pick(/Late Minit:\s*(\d*)/i),
    present: pick(/Present:\s*(\d+)/i),
    late: pick(/Late:\s*(\d+)/i),
    absent: pick(/Absent:\s*(\d+)/i),
    leaveWithPay: pick(/Leave With Pay:\s*(\d+)/i),
    leaveWithoutPay: pick(/Leave Without Pay:\s*(\d+)/i),
    holiday: pick(/Holiday:\s*(\d+)/i),
  };
  const rows = [];
  for (const tr of html.match(/<tr[\s\S]*?<\/tr>/gi) || []) {
    const c = [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(m => text(m[1]));
    if (c.length >= 5 && /^\d{2}\/\d{2}\/\d{4}$/.test(c[0])) rows.push({ date: c[0], day: c[1], inTime: c[2], outTime: c[3], status: c[4], type: c[5] || "", remarks: c[6] || "" });
  }
  return { summary, rows };
}

function parsePayslip(html) {
  const t = text(html);
  const grab = re => { const m = t.match(re); return m ? m[1].trim() : ""; };
  const rowsOf = key => {
    const out = [];
    for (const tr of html.match(/<tr[^>]*id="[^"]*"[^>]*>[\s\S]*?<\/tr>/gi) || []) {
      if (!new RegExp(key, "i").test(tr.slice(0, 200))) continue;
      const c = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(m => text(m[1]));
      if (c.length >= 2 && c[0]) out.push({ name: c[0], amount: c[1] });
    }
    return out;
  };
  const num = s => parseFloat(String(s || "0").replace(/,/g, "")) || 0;
  const allowance = rowsOf("rptAllowance"), deduction = rowsOf("rptDeduction");
  const totalAllowance = grab(/Total Allowance\s*([\d.,]+)/i) || String(allowance.reduce((a, r) => a + num(r.amount), 0));
  const totalDeduction = grab(/Total Deduction\s*([\d.,]+)/i) || String(deduction.reduce((a, r) => a + num(r.amount), 0));
  return {
    company: grab(/^(.+?)\s+Allowance & Deduction for the month/i),
    title: grab(/(Allowance & Deduction for the month of [A-Za-z]+-\d{4})/i),
    department: grab(/Department\s*:\s*(.+?)\s+StaffID/i),
    staffId: grab(/StaffID\s+([A-Za-z0-9]+)/i),
    name: grab(/Name\s+(.+?)\s+Attendance/i),
    attendance: grab(/Attendance\s+(\d+)/i),
    allowance, deduction, totalAllowance, totalDeduction,
    net: (num(totalAllowance) - num(totalDeduction)).toFixed(2),
    // the lines HRIS prints in words under Total Allowance (same order as on HRIS)
    words: [...html.matchAll(/<span[^>]*id="[^"]*rpt_lbl(?:bpay|cpay|ptxt)_\d+"[^>]*>([\s\S]*?)<\/span>/gi)].map(m => text(m[1])).filter(Boolean),
  };
}

function parsePurchase(html) {
  const items = []; let group = "";
  for (const tr of html.match(/<tr[\s\S]*?<\/tr>/gi) || []) {
    const th = tr.match(/<th[^>]*colspan[^>]*>([\s\S]*?)<\/th>/i);
    if (th) { group = text(th[1]); continue; }
    const c = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(m => text(m[1]));
    if (c.length >= 7 && /^\d{2}\/\d{2}\/\d{4}/.test(c[3])) items.push({ group, trn: c[0], item: c[2], date: c[3], rate: c[4], qty: c[5], amount: c[6] });
  }
  const total = items.reduce((a, r) => a + (parseFloat(r.amount) || 0), 0);
  return { items, total };
}

function parseBalance(html) {
  const lbl = id => { const m = html.match(new RegExp('id="' + id + '"[^>]*>([\\s\\S]*?)</(?:span|div|label)>', "i")); return m ? text(m[1]) : ""; };
  return {
    balance: lbl("cphMain_lblBalance"),
    entitled: lbl("cphMain_lblEligible"),
    firstApprover: lbl("cphMain_lblFirstApprover"),
    finalApprover: lbl("cphMain_lblFinalApprover"),
  };
}


// ---------- SAFETY: postbacks only for read-only buttons ----------
// This site never presses Save / Delete / Edit / Apply buttons.
const SAFE_TARGETS = new Set(["ctl00$cphMain$btnShow", "ctl00$cphMain$btnView"]);
async function readOnlyPostback(url, jar, html, target) {
  if (!SAFE_TARGETS.has(target)) throw new UserError("Blocked: only read-only buttons are allowed", 403);
  const f = formFields(html);
  f["__EVENTTARGET"] = target;
  f["__EVENTARGUMENT"] = "";
  const r = await post(url, jar, f);
  return await r.text();
}

// Product Order page: read the LIMIT only (GET only - never presses a button or places an order)
function parseLimit(html) {
  const lbl = id => { const m = html.match(new RegExp('id="' + id + '"[^>]*>([\\s\\S]*?)</(?:span|div|label)>', "i")); return m ? text(m[1]) : ""; };
  const st = allSelects(html).find(x => x.name && x.name.endsWith("ddlStore"));
  return {
    limit: lbl("cphMain_lblpLinit"),
    total: lbl("cphMain_lblTotal"),
    staffId: lbl("cphMain_lblStaffID"),
    name: lbl("cphMain_lblName"),
    stores: st ? st.options.filter(o => o.text && o.value !== "0").map(o => ({ value: o.value, name: o.text })) : [],
  };
}

// Leave / IOM history table (header row + rows that start with a date)
function parseHistory(html) {
  let headers = [];
  const rows = [];
  for (const tr of html.match(/<tr[\s\S]*?<\/tr>/gi) || []) {
    const th = [...tr.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)].map(m => text(m[1]));
    if (th.length >= 4 && th.some(x => /date/i.test(x))) { headers = th; continue; }
    const c = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(m => text(m[1]));
    if (c.length >= 4 && /^\d{2}\/\d{2}\/\d{4}$/.test(c[0])) rows.push(c);
  }
  // Drop the Action column (edit/delete)
  const ai = headers.findIndex(h => /^action$/i.test(h));
  if (ai >= 0) { headers = headers.filter((_, i) => i !== ai); for (let i = 0; i < rows.length; i++) rows[i] = rows[i].filter((_, j) => j !== ai); }
  return { headers, rows: rows.slice(0, 60) };
}

// Days after today in Bangladesh (HRIS counts not-yet-happened days as Absent)
function dhakaToday() { const d = new Date(Date.now() + 6 * 3600 * 1000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }
function countFutureAbsent(rows) {
  const t = dhakaToday();
  return rows.filter(r => {
    const m = r.date.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    return m && Date.UTC(+m[3], +m[2] - 1, +m[1]) > t && /^absent/i.test(r.status);
  }).length;
}

// Profile photo -> data URI (only from the HRIS host, small images only; null on any problem)
async function fetchPhoto(src, jar) {
  try {
    if (!src) return { url: "", data: null };
    const u = new URL(src, BASE + "/Pages/Portal/");
    if (!/^hris\.prangroup\.com$/i.test(u.hostname) || !/^https?:$/.test(u.protocol)) return { url: "", data: null };
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 4000);
    let data = null;
    try {
      const r = await fetch(u.href, { headers: { ...UA, Cookie: cookieHeader(jar) }, signal: ac.signal, redirect: "manual" });
      const ct = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (r.ok && /^image\/(jpeg|png|webp|gif)$/.test(ct)) {
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > 100 && buf.length <= 250000) data = "data:" + ct + ";base64," + buf.toString("base64");
      }
    } finally { clearTimeout(t); }
    return { url: u.href, data };
  } catch (e) { return { url: "", data: null }; }
}

// ---------- session reuse ----------
// After one login the browser keeps the HRIS session cookie in memory and sends it back, so the next tabs skip the login.
function cleanSess(x) {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const out = {}; let n = 0;
  for (const [k, v] of Object.entries(x)) {
    if (++n > 12) break;
    if (/^[A-Za-z0-9_.\-]{1,64}$/.test(k) && typeof v === "string" && v.length <= 2000 && !/[;\r\n]/.test(v)) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

// ---------- Profile (view only: ONE page read, nothing is ever saved or changed) ----------
const PROFILE_PHOTO_OK = /^\.\.\/\.\.\/Content\/Employee\/(?:Emp|Father|Mother|Signature)\/(?:[A-Za-z0-9_\-]+\/)?[A-Za-z0-9_\-]+\.(?:jpe?g|png|gif|webp)$/i;
const PROFILE_TAB_KEYS = { personal: "personal", contact: "contact", parents: "parents", photo: "photo", "job description": "job", education: "education", event: "event" };

// label + control pairs inside one chunk of HTML -> [{ l, v }]
function profFields(chunk) {
  const out = []; let cur = null;
  const re = /<label([^>]*)>([\s\S]*?)<\/label>|<input([^>]*)>|<select([^>]*)>([\s\S]*?)<\/select>|<textarea([^>]*)>([\s\S]*?)<\/textarea>/gi;
  let m;
  while ((m = re.exec(chunk))) {
    let val = "";
    if (m[1] !== undefined) {                       // <label>: only the big field labels start a new field
      if (/class\s*=\s*"[^"]*col-/i.test(m[1])) { cur = { l: text(m[2]).replace(/\*+/g, "").replace(/([a-z])([A-Z])/g, "$1 $2").trim(), v: "" }; out.push(cur); }
      continue;
    }
    if (m[3] !== undefined) {                       // <input>
      const tag = "<input" + m[3] + ">";
      const type = (attr(tag, "type") || "text").toLowerCase();
      if (["hidden", "submit", "button", "file", "image", "reset", "password"].includes(type)) continue;
      if (type === "radio") {
        if (!/\schecked/i.test(tag)) continue;
        const id = attr(tag, "id");
        const lb = id ? chunk.match(new RegExp('<label[^>]*for="' + id.replace(/[^A-Za-z0-9_\-]/g, "") + '"[^>]*>([\\s\\S]*?)</label>', "i")) : null;
        val = lb ? text(lb[1]) : attr(tag, "value");
      } else if (type === "checkbox") {
        val = /\schecked/i.test(tag) ? "Yes" : "No";
      } else val = attr(tag, "value");
    } else if (m[4] !== undefined) {                // <select>: only the option HRIS really has selected
      const opts = [...m[5].matchAll(/<option([^>]*)>([\s\S]*?)<\/option>/gi)];
      const sel = opts.find(o => /\sselected/i.test(o[1]));
      val = sel ? text(sel[2]) : "";
    } else if (m[6] !== undefined) val = text(m[7]); // <textarea>
    val = String(val || "").trim();
    if (cur && val) cur.v = cur.v ? cur.v + " \u00b7 " + val : val;
  }
  return out;
}

// split a pane by its box titles (Official Contact, Present Address, Father ...)
function profGroups(pane) {
  const parts = pane.split(/<h3[^>]*class="box-title"[^>]*>/i);
  if (parts.length === 1) { const f = profFields(pane); return f.length ? [{ title: "", fields: f }] : []; }
  const groups = [];
  const head = profFields(parts[0]); if (head.length) groups.push({ title: "", fields: head });
  for (let i = 1; i < parts.length; i++) {
    const m = parts[i].match(/^([\s\S]*?)<\/h3>/);
    const f = profFields(m ? parts[i].slice(m[0].length) : parts[i]);
    if (f.length) groups.push({ title: m ? text(m[1]) : "", fields: f });
  }
  return groups;
}

// real data tables (education list, saved events ...). Radio-button tables have no "table" class, so they are skipped.
function profTables(pane) {
  const out = [];
  for (const t of pane.match(/<table[^>]*class="[^"]*\btable\b[^"]*"[^>]*>[\s\S]*?<\/table>/gi) || []) {
    let headers = []; const rows = [];
    for (const tr of t.match(/<tr[\s\S]*?<\/tr>/gi) || []) {
      const th = [...tr.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)].map(x => text(x[1]));
      if (th.length) { headers = th; continue; }
      const c = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(x => text(x[1]));
      if (c.length && c.some(Boolean)) rows.push(c);
    }
    if (headers.length || rows.length) out.push({ headers, rows: rows.slice(0, 60) });
  }
  return out;
}

function parseProfile(html) {
  const i0 = html.indexOf("bhoechie-tab-container");
  if (i0 < 0) return null;
  const body = html.slice(i0);
  const names = [...body.matchAll(/<a[^>]*class="list-group-item[^"]*"[^>]*>([\s\S]*?)<\/a>/gi)].map(m => text(m[1]));
  const starts = []; const re = /<div class="bhoechie-tab-content/g; let m;
  while ((m = re.exec(body))) starts.push(m.index);
  if (!starts.length) return null;
  const endAt = body.search(/<footer|<\/section>/i);
  const end = endAt > 0 ? endAt : body.length;
  const tabs = []; const photoSrcs = [];
  starts.forEach((s, i) => {
    const pane = body.slice(s, i + 1 < starts.length ? starts[i + 1] : end);
    const name = names[i] || ("Section " + (i + 1));
    const key = PROFILE_TAB_KEYS[name.toLowerCase()] || ("s" + i);
    if (key === "photo") {
      const labels = { Employee: "Employee", Father: "Father", Mother: "Mother", Nominee: "Signature" };
      for (const im of pane.matchAll(/<img[^>]*?\sid="img(\w+)"[^>]*?\ssrc="([^"]*)"/gi)) {
        const src = dec(im[2]).trim();
        if (PROFILE_PHOTO_OK.test(src)) photoSrcs.push({ label: labels[im[1]] || im[1], src });
      }
      tabs.push({ key, name, groups: [], tables: [] });
      return;
    }
    tabs.push({ key, name, groups: profGroups(pane), tables: profTables(pane) });
  });
  const pick = id => { const x = html.match(new RegExp('id="' + id + '"[^>]*>([^<]*)<', "i")); return x ? text(x[1]) : ""; };
  return { staffId: pick("cphMain_tbxStaffID"), name: pick("cphMain_tbxName"), tabs, photoSrcs: photoSrcs.slice(0, 4) };
}

// ---------- Last 10 day Punch (read-only) ----------
// The main HRIS Attendance page has a "last 10 days Punch" button that shows a table: Date | Day | Time | TerminalID | CardNo | Attendance.
// Here we find that control on the page, press ONLY one whose label says "Punch", and read the table that comes back.
// Nothing is saved, applied or changed. If the list cannot be found, the website falls back to the In/Out times of the Attendance sheet.
const pad2 = n => String(n).padStart(2, "0");
function isoDate(s) {
  s = String(s || "").trim();
  let m = s.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
  if (m) return m[1] + "-" + pad2(m[2]) + "-" + pad2(m[3]);
  m = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
  if (m) return m[3] + "-" + pad2(m[2]) + "-" + pad2(m[1]);
  return "";
}
function timeMins(t) {
  const m = /(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP]M)?/i.exec(t || "");
  if (!m) return 0;
  let h = +m[1];
  if (m[3]) h = h % 12 + (/p/i.test(m[3]) ? 12 : 0);
  return h * 60 + +m[2];
}
// Reads ONLY a table whose header row has "TerminalID" - so the normal Attendance sheet can never be mistaken for it.
function parsePunch(html) {
  const out = [];
  let map = null, width = 0;
  for (const tr of String(html || "").match(/<tr[\s\S]*?<\/tr>/gi) || []) {
    const c = [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(m => text(m[1]));
    if (c.length < 3) continue;
    if (c.some(x => /terminal/i.test(x)) && c.some(x => /date|time/i.test(x))) {      // header of the punch table
      const ix = (re, d) => { const i = c.findIndex(x => re.test(x)); return i < 0 ? d : i; };
      map = { date: ix(/date/i, 0), day: ix(/^day/i, 1), time: ix(/^(punch\s*)?time/i, 2), terminal: ix(/terminal/i, 3), card: ix(/card/i, 4), att: ix(/attend/i, 5) };
      width = c.length;
      continue;
    }
    if (c.some(x => /^date$/i.test(x)) && c.some(x => /^day$/i.test(x))) { map = null; continue; }   // header of some other table
    if (!map || c.length !== width) continue;
    const d = isoDate(c[map.date]);
    if (!d || !/\d{1,2}:\d{2}/.test(c[map.time] || "")) continue;
    out.push({ date: d, day: c[map.day] || "", time: c[map.time], terminal: c[map.terminal] || "", card: c[map.card] || "", attendance: c[map.att] || "" });
  }
  return out;
}
// Only same-site .aspx / .ashx pages are ever opened, and only with GET
function safeUrl(rel) {
  try {
    const u = new URL(String(rel || "").trim(), PAGES.attendance);
    if (u.origin !== new URL(BASE).origin || !/\.(aspx|ashx)$/i.test(u.pathname)) return "";
    if (u.pathname.toLowerCase() === new URL(PAGES.attendance).pathname.toLowerCase()) return "";
    u.hash = "";
    return u.href;
  } catch (e) { return ""; }
}
function oneTarget(label, tag, isButtonEl) {
  const href = attr(tag, "href"), click = attr(tag, "onclick"), name = attr(tag, "name");
  const type = (attr(tag, "type") || (isButtonEl ? "submit" : "")).toLowerCase();
  const dp = (href + " " + click).match(/__doPostBack\(\s*['"]([^'"]+)['"]/i);
  if (dp) return { kind: "postback", name: dp[1], label };
  if ((type === "submit" || type === "image") && name) return { kind: type === "image" ? "image" : "submit", name, value: attr(tag, "value") || label, label };
  const urls = [href, ...[...click.matchAll(/['"]([^'"]+\.(?:aspx|ashx)[^'"]*)['"]/gi)].map(m => m[1])];
  for (const u of urls) { const s = safeUrl(u); if (s) return { kind: "get", url: s, label }; }
  return null;
}
const PUNCH_BAD = /apply|save|delete|remove|update|edit|submit|request|approve|reject|cancel|correction|manual/i;
// Controls on the Attendance page that mention "Punch": the "last 10 days Punch" one first, then "Check Your Punch Terminal", then others
function punchTargets(html) {
  html = String(html || "");
  const out = [], seen = new Set();
  const add = (t, rank) => {
    if (!t || PUNCH_BAD.test(t.label)) return;
    const k = t.kind + "|" + (t.name || t.url);
    if (seen.has(k)) return; seen.add(k);
    t.rank = rank != null ? rank : /last\s*10|10\s*day/i.test(t.label) ? 0 : /terminal/i.test(t.label) ? 1 : 2;
    out.push(t);
  };
  for (const tag of html.match(/<input[^>]*>/gi) || []) {
    const label = attr(tag, "value") || attr(tag, "title");
    if (/punch/i.test(label)) add(oneTarget(label, tag, false));
  }
  for (const m of html.matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    const label = text(m[3]) || attr("<x " + m[2], "title");
    if (/punch/i.test(label)) add(oneTarget(label, "<" + m[1] + " " + m[2], m[1].toLowerCase() === "button"));
  }
  for (const m of html.matchAll(/["'(]([^"'()\s<>]*punch[^"'()\s<>]*?\.(?:aspx|ashx)(?:\?[^"'()\s<>]*)?)["')]/gi)) {
    const u = safeUrl(m[1]);
    if (u) add({ kind: "get", url: u, label: "link " + u.split("/").pop().split("?")[0] }, 3);
  }
  return out.sort((a, b) => a.rank - b.rank).slice(0, 4);
}
async function pressPunch(jar, pageHtml, t) {
  const f = formFields(pageHtml);
  if (t.kind === "submit") f[t.name] = t.value;
  else if (t.kind === "image") { f[t.name + ".x"] = "5"; f[t.name + ".y"] = "5"; }
  else { f["__EVENTTARGET"] = t.name; f["__EVENTARGUMENT"] = ""; }
  const r = await post(PAGES.attendance, jar, f);
  return await r.text();
}
async function runPunch(jar) {
  const r = await get(PAGES.attendance, jar);
  if (r.status >= 300 && r.status < 400) throw new UserError("Login did not complete (redirected)", 401);
  const h = await r.text();
  const tried = [];
  let rows = parsePunch(h);                                  // 1) the list may already be inside the page
  if (rows.length) tried.push("page table: " + rows.length);
  else {
    const list = punchTargets(h);                            // 2) press the Punch control (read-only)
    if (!list.length) tried.push("no Punch button found");
    for (const t of list) {
      try {
        let body;
        if (t.kind === "get") { const g = await get(t.url, jar); body = g.status >= 300 && g.status < 400 ? "" : await g.text(); }
        else body = await pressPunch(jar, h, t);
        rows = parsePunch(body);
        tried.push(t.label + ": " + rows.length);
      } catch (e) { tried.push(t.label + ": error"); }
      if (rows.length) break;
    }
  }
  const byKey = new Map();
  for (const p of rows) { const k = [p.date, p.time, p.terminal].join("|"); const e = byKey.get(k); if (e) e.count++; else byKey.set(k, { ...p, count: 1 }); }
  let list = [...byKey.values()].sort((a, b) => a.date === b.date ? timeMins(b.time) - timeMins(a.time) : (a.date < b.date ? 1 : -1));
  const days = new Set([...new Set(list.map(p => p.date))].slice(0, 14));
  list = list.filter(p => days.has(p.date));
  return { punches: list, source: list.length ? "hris" : "none", tried };
}

const PAGE_LIST = ["attendance", "punch", "payslip", "purchase", "balance", "trend", "iom", "limit", "photo", "profile", "profilephotos"];

async function runPage(page, jar, { yr, mo, subhead, srcs }) {
  if (page === "attendance") {
    const { html } = await showMonth(PAGES.attendance, jar, yr, mo);
    const d = parseAttendance(html);
    if (!d.rows.length) throw new UserError("Could not find attendance data", 502);
    d.futureAbsent = countFutureAbsent(d.rows);
    return d;
  }

  if (page === "punch") return await runPunch(jar);

  if (page === "photo") {   // the logged-in user's own profile photo; loaded in the background, never blocks the data
    const r = await get(PAGES.attendance, jar);
    if (r.status >= 300 && r.status < 400) throw new UserError("Login did not complete (redirected)", 401);
    const h = await r.text();
    const im = h.match(/id="Header_imgProfile2"[^>]*src="([^"]+)"/i) || h.match(/src="([^"]+)"[^>]*id="Header_imgProfile2"/i);
    const ph = await fetchPhoto(im ? im[1] : "", jar);
    return { photo: ph.data, photoUrl: ph.url };
  }

  if (page === "payslip") {
    const { html } = await showMonth(PAGES.payslip, jar, yr, mo);
    const d = parsePayslip(html);
    if (!d.allowance.length && !d.deduction.length) throw new UserError("No Allowance/Deduction data for this month", 404);
    return d;
  }

  if (page === "purchase") {
    const tries = subhead ? [String(subhead)] : ["73", "74"];
    let result = null, subheads = [];
    for (const sh of tries) {
      const { html, page: p0 } = await showMonth(PAGES.purchase, jar, yr, mo, { ddlSubHead: sh });
      const sel = allSelects(p0).find(s => s.name && s.name.endsWith("ddlSubHead"));
      if (sel) subheads = sel.options.filter(o => o.value !== "0").map(o => ({ value: o.value, name: o.text }));
      const d = parsePurchase(html);
      if (d.items.length || !result) result = d;
      if (d.items.length) { result.subhead = sh; break; }
    }
    result.subheads = subheads;
    return result;
  }

  if (page === "trend") {
    // last 4 months attendance summary
    const out = [];
    const base = new Date(Number(yr), Number(mo) - 1, 1);
    for (let i = 0; i < 4; i++) {
      const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
      const m = d.getMonth() + 1, y = d.getFullYear();
      try {
        const { html } = await showMonth(PAGES.attendance, jar, y, m);
        const a = parseAttendance(html);
        const s = a.summary;
        out.push({ label: MONTHS[m - 1].slice(0, 3) + " " + y, ok: a.rows.length > 0,
          present: +s.present || 0, absent: +s.absent || 0, late: +s.late || 0, lateMinutes: +s.lateMinutes || 0,
          holiday: +s.holiday || 0, leave: (+s.leaveWithPay || 0) + (+s.leaveWithoutPay || 0), future: countFutureAbsent(a.rows) });
      } catch (e) {
        if (e instanceof UserError && e.code === 401) throw e;   // session problem: let the caller log in again
        out.push({ label: MONTHS[m - 1].slice(0, 3) + " " + y, ok: false, present: 0, absent: 0, late: 0, lateMinutes: 0, holiday: 0, leave: 0, future: 0 });
      }
    }
    return { months: out };
  }

  if (page === "balance") {
    const r = await get(PAGES.balance, jar);
    if (r.status >= 300 && r.status < 400) throw new UserError("Login did not complete (redirected)", 401);
    const h = await r.text();
    const d = parseBalance(await readOnlyPostback(PAGES.balance, jar, h, "ctl00$cphMain$btnView"));
    try {
      d.history = parseHistory(await readOnlyPostback(PAGES.balance, jar, h, "ctl00$cphMain$btnShow"));
    } catch (e) { d.history = { headers: [], rows: [] }; }
    return d;
  }

  if (page === "limit") {
    const r = await get(PAGES.order, jar);
    if (r.status >= 300 && r.status < 400) throw new UserError("Login did not complete (redirected)", 401);
    const d = parseLimit(await r.text());
    if (!d.limit) throw new UserError("Could not find the Product Order limit", 502);
    return d;
  }

  if (page === "profile") {   // read-only: one GET of the profile page
    const r = await get(PAGES.profile, jar);
    if (r.status >= 300 && r.status < 400) throw new UserError("Login did not complete (redirected)", 401);
    const d = parseProfile(await r.text());
    if (!d) throw new UserError("Could not read the profile page (HRIS page format may have changed)", 502);
    return d;
  }

  if (page === "profilephotos") {   // loaded only when the person taps "Load photos"; the path list is checked strictly
    const list = (Array.isArray(srcs) ? srcs : []).slice(0, 4)
      .filter(x => x && typeof x.src === "string" && PROFILE_PHOTO_OK.test(x.src))
      .map(x => ({ label: String(x.label || "").replace(/[^A-Za-z ]/g, "").slice(0, 20), src: x.src }));
    const got = await Promise.all(list.map(async x => ({ label: x.label, data: (await fetchPhoto(x.src, jar)).data })));
    return { photos: got };
  }

  if (page === "iom") {
    const r = await get(PAGES.iom, jar);
    if (r.status >= 300 && r.status < 400) throw new UserError("Login did not complete (redirected)", 401);
    const h = await r.text();
    return parseHistory(await readOnlyPostback(PAGES.iom, jar, h, "ctl00$cphMain$btnShow"));
  }
  throw new UserError("Unknown page", 400);
}

// ---------- handler ----------
module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const { id, pass, page, month, year, subhead, sess, srcs } = req.body || {};
  if (!id || !pass) return res.status(400).json({ error: "Enter your ID and password" });
  if (!PAGE_LIST.includes(page)) return res.status(400).json({ error: "Unknown page" });

  try {
    const p = { yr: year || new Date().getFullYear(), mo: month || (new Date().getMonth() + 1), subhead, srcs };
    let jar = cleanSess(sess), data = null;
    if (jar) {   // saved session: no login needed; if it expired, fall back to a normal login
      try { data = await runPage(page, jar, p); }
      catch (e) { if (e instanceof UserError && (e.code === 401 || e.code === 502)) { jar = null; data = null; } else throw e; }
    }
    if (!data) { jar = await login(id, pass); data = await runPage(page, jar, p); }
    data.sess = jar;
    return res.status(200).json(data);
  } catch (e) {
    const code = e instanceof UserError ? e.code : 502;
    const ec = e && e.cause && e.cause.code;
    const msg = e instanceof UserError ? e.message
      : (ec === "UND_ERR_CONNECT_TIMEOUT" || ec === "ETIMEDOUT" || ec === "ECONNREFUSED")
        ? "The HRIS server is not reachable right now (timeout). Please try again in a little while. [" + ec + "]"
        : "Could not reach HRIS: " + (ec ? ec : e.message);
    return res.status(code).json({ error: msg });
  }
};
