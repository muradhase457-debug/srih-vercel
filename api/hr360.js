// SRIH - Vercel Function: PRAN-RFL HR-360 (new cloudhr portal) proxy
// ID/Password are never stored or logged. The staff id ALWAYS comes from the HR-360 login result,
// never from the browser, so one person can only ever see / apply for their OWN data.

const BASE = "https://cloudhr.prangroup.com/hris/api/v1";
// Same app-level credentials the official HR-360 web app itself sends with every request
const APP_AUTH = "Basic " + Buffer.from("auth:12Pran@123456$").toString("base64");
const LOGO_URL = "https://cloudhr.prangroup.com/assets/company_logo-CeORKSYv.png";

const ACTIONS = ["balance", "leaveApply", "iom", "iomApply", "payslip", "card"];
const LEAVE_TYPES = { "2": "Casual Leave", "3": "Sick Leave", "5": "Earned Leave" };

class UserError extends Error { constructor(m, code) { super(m); this.code = code || 400; } }

async function api(path, body, ms = 25000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(BASE + path, {
      method: "POST", signal: ac.signal,
      headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: APP_AUTH },
      body: JSON.stringify(body),
    });
    const txt = await r.text();
    let j; try { j = JSON.parse(txt); } catch (e) { throw new UserError("HR-360 sent an unexpected reply (HTTP " + r.status + ")", 502); }
    return j;
  } catch (e) {
    if (e instanceof UserError) throw e;
    if (e && e.name === "AbortError") throw new UserError("HR-360 server took too long to answer. Please try again.", 504);
    throw new UserError("Could not reach HR-360: " + (e && e.cause && e.cause.code ? e.cause.code : e.message), 502);
  } finally { clearTimeout(t); }
}
const ok = j => j && (String(j.SuccessCode) === "2000" || String(j.succesS_CODE) === "2000");
const msg = (j, d) => (j && (j.SuccessMessage || j.succesS_MESSAGE)) || d;

async function login(id, pass) {
  const j = await api("/Login/login", { UserName: id, Password: pass, FirebaseTokenId: "" });
  const u = j && (j.user || j.User);
  if (!u || !u.token) throw new UserError(msg(j, "Login failed: wrong ID or password"), 401);
  const staff = String(u.staff_id || u.STAFF_ID || u.staffId || id).trim();
  return {
    staff, name: u.name || u.NAME || u.employeename || "",
    scycle_id: String(u.scycle_id ?? ""), li_days: String(u.li_days ?? "0"),
  };
}

// ---------- helpers ----------
const pad = n => String(n).padStart(2, "0");
function isoToParts(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  return { d, dmy: pad(+m[3]) + "/" + pad(+m[2]) + "/" + m[1] };
}
function dayCount(a, b) { return Math.round((b - a) / 864e5) + 1; }   // same rule as the HR-360 form (calendar days, inclusive)
// "09:00 AM" only
function cleanTime(t) {
  const m = /^(0?[1-9]|1[0-2]):([0-5]\d)\s*(AM|PM)$/i.exec(String(t || "").trim());
  return m ? pad(+m[1]) + ":" + m[2] + " " + m[3].toUpperCase() : null;
}
// "2026-11-12T00:00:00" or "12/11/2026"  ->  "12/11/2026"
function fmtDate(v) {
  const t = String(v == null ? "" : v).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  return m ? m[3] + "/" + m[2] + "/" + m[1] : t;
}
const stName = x => String(x.status_name || x.statusname || "").trim();
const cleanText = (s, max) => String(s || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

// Only images from the company's own hosts, small ones only; any problem => null
async function fetchImage(url, max = 400000) {
  try {
    if (!url) return null;
    const u = new URL(url, "https://cloudhr.prangroup.com/");
    if (!/(^|\.)prangroup\.com$/i.test(u.hostname) || u.protocol !== "https:") return null;
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 6000);
    try {
      const r = await fetch(u.href, { signal: ac.signal, redirect: "manual" });
      const ct = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (!r.ok || !/^image\/(jpeg|png|webp|gif)$/.test(ct)) return null;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 100 || buf.length > max) return null;
      return "data:" + ct + ";base64," + buf.toString("base64");
    } finally { clearTimeout(t); }
  } catch (e) { return null; }
}

// ---------- actions ----------
async function doBalance(me) {
  const [h, r] = await Promise.all([
    api("/Leave/getLeaveHistory", { staff_id: me.staff }),
    api("/Approval/GetLeaveIomRestriction", { staff_id: me.staff }).catch(() => null),
  ]);
  if (!ok(h)) throw new UserError(msg(h, "Could not load leave data"), 502);
  const rs = r && ok(r) && Array.isArray(r.data) ? r.data[0] || {} : {};
  return {
    casual: h.casual ?? "0", sick: h.sick ?? "0", earn: h.earn ?? "0", carried: h.carried ?? "0", total: h.total_balance ?? "0",
    totCasual: h.tot_casual ?? "0", totSick: h.tot_sick ?? "0", totEarn: h.tot_earn ?? "0",
    firstApprover: h.first_approver || "", finalApprover: h.final_approver || "",
    back: Number(rs.fromc || 0) || 0,
    history: (Array.isArray(h.data) ? h.data : []).slice(0, 60).map(x => ({
      id: x.id, from: fmtDate(x.fdate), to: fmtDate(x.todate), start: x.starttime, end: x.endtime, half: x.halfday === 1,
      days: x.totaldays, type: x.typename, reason: x.reason, address: x.addresswhenleave, status: x.status, statusName: stName(x),
    })),
  };
}

async function doLeaveApply(me, b) {
  const s = isoToParts(b.start), e = isoToParts(b.end);
  if (!s || !e) throw new UserError("Please pick valid dates");
  if (e.d < s.d) throw new UserError("End date cannot be before start date");
  if (!LEAVE_TYPES[String(b.type)]) throw new UserError("Please choose a leave type");
  const half = b.half === true || b.half === 1;
  if (half && s.dmy !== e.dmy) throw new UserError("Half day is only for a single day");
  const days = half ? 0.5 : dayCount(s.d, e.d);
  if (days > 60) throw new UserError("Too many days in one application");
  if (String(b.type) === "3" && days > 1) throw new UserError("Sick leave for more than 1 day needs a document. Please apply on the HR-360 site for this.");
  let inT = "000000", outT = "000000";
  if (half) {
    inT = cleanTime(b.inTime); outT = cleanTime(b.outTime);
    if (!inT || !outT) throw new UserError("Half day needs in/out time like 09:00 AM");
  }
  const rs = await api("/Approval/GetLeaveIomRestriction", { staff_id: me.staff }).catch(() => null);
  const row = rs && ok(rs) && Array.isArray(rs.data) ? rs.data[0] || {} : {};
  const payload = {
    staff_id: me.staff, start_date: s.dmy, end_date: e.dmy, leave_type_id: String(b.type), li_days: me.li_days || "0",
    is_half_day: half ? 1 : 0, leave_days: String(days), reason: cleanText(b.reason, 250), created_by: me.staff,
    leave_location: cleanText(b.address, 250), in_time: inT, out_time: outT, doc: "",
    first_app: "", first_token_id: "", final_app: "", final_token_id: "", tsysdate: row.tsysdate || "",
  };
  const j = await api("/Leave/SaveLeaveApplication", payload);
  if (!ok(j)) throw new UserError(msg(j, "HR-360 did not accept the leave application"), 422);
  return { saved: true, message: msg(j, "Leave application saved"), days };
}

async function doIom(me) {
  const h = await api("/IOM/getIOMHistory", { staff_id: me.staff });
  if (!ok(h)) throw new UserError(msg(h, "Could not load IOM data"), 502);
  return {
    balance: h.balance ?? "0", firstApprover: h.first_approver || "", finalApprover: h.final_approver || "",
    history: (Array.isArray(h.data) ? h.data : []).slice(0, 60).map(x => ({
      id: x.id, from: fmtDate(x.fdate), to: fmtDate(x.tdate || x.todate), start: x.starttime, end: x.endtime, days: x.totaldays, reason: x.reason,
      status: x.status, statusName: stName(x),
    })),
  };
}

async function doIomApply(me, b) {
  const s = isoToParts(b.start), e = isoToParts(b.end);
  if (!s || !e) throw new UserError("Please pick valid dates");
  if (e.d < s.d) throw new UserError("End date cannot be before start date");
  const st = cleanTime(b.inTime), en = cleanTime(b.outTime);
  if (!st || !en) throw new UserError("Start / end time needed, like 09:00 AM");
  const reason = cleanText(b.reason, 250);
  if (!reason) throw new UserError("Please write a reason");
  const days = dayCount(s.d, e.d);
  if (days > 31) throw new UserError("Too many days in one application");
  const payload = {
    staff_id: me.staff, start_date: s.dmy, end_date: e.dmy, li_days: me.li_days || "0", iom_days: String(days),
    reason, in_time: st, out_time: en, created_by: me.staff,
    first_app: "", first_token_id: "", final_app: "", final_token_id: "",
  };
  const j = await api("/IOM/SaveIOM", payload);
  if (!ok(j)) throw new UserError(msg(j, "HR-360 did not accept the IOM application"), 422);
  return { saved: true, message: msg(j, "IOM application saved"), days };
}

async function doPayslip(me, b) {
  const mo = parseInt(b.month, 10), yr = parseInt(b.year, 10);
  if (!(mo >= 1 && mo <= 12) || !(yr >= 2020 && yr <= 2100)) throw new UserError("Pick a valid month and year");
  if (!me.scycle_id) throw new UserError("Salary cycle not found for this ID", 502);
  const j = await api("/AllowanceDeduction/GetAllowanceDeduction", { staff_id: me.staff, cycle_id: me.scycle_id, month: String(mo), year: String(yr) });
  let a = j && (j.data || j);
  if (typeof a === "string") { try { a = JSON.parse(a); } catch (e) { throw new UserError("HR-360 sent an unreadable salary reply", 502); } }
  if (!a || String(a.SuccessCode) !== "2000") throw new UserError(msg(a || j, "No Allowance/Deduction data for this month"), 404);
  const items = Array.isArray(a.allowans) ? a.allowans : [];
  const map = x => ({ name: x.name || "N/A", amount: parseFloat(x.amount) || 0 });
  // The official HR-360 page shows isdeduction===1 rows in the ALLOWANCE table. Follow it, then double-check against the totals.
  let allow = items.filter(x => x.isdeduction === 1).map(map), ded = items.filter(x => x.isdeduction === 0).map(map);
  const totA = parseFloat(a.total_addamount) || 0, totD = parseFloat(a.total_dedamount) || 0;
  const sum = l => l.reduce((t, x) => t + x.amount, 0), near = (x, y) => Math.abs(x - y) < 0.01;
  if (!near(sum(allow), totA) && near(sum(ded), totA) && near(sum(allow), totD)) { const t = allow; allow = ded; ded = t; }
  return {
    name: a.employeename || me.name, designation: a.designationname || "", department: a.departmentname || "",
    attendance: a.attendance || "", month: mo, year: yr,
    allowance: allow, deduction: ded, totalAllowance: totA, totalDeduction: totD,
    net: a.x_netpay || "0", bank: a.x_bankpay || "0", cash: a.x_cashpay || "0", words: a.total_in_word || "",
  };
}

async function doCard(me) {
  const j = await api("/EmployeeProfile/getEmployeeProfile", { staff_id: me.staff });
  const p = ok(j) && Array.isArray(j.data) ? j.data[0] : null;
  if (!p) throw new UserError(msg(j, "Could not load your profile"), 502);
  const [photo, logo] = await Promise.all([fetchImage(p.IMAGEURL), fetchImage(LOGO_URL)]);
  return {
    name: p.EMPLOYEENAME || "", designation: p.DESIGNATIONNAME || "", department: p.DEPARTMENTNAME || "",
    staffId: p.STAFFID || me.staff, barcode: p.BERCODE || "", nid: p.NID || "", blood: p.BLOODGROUP || "",
    photo, logo,
  };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const b = req.body || {};
  const { id, pass, action } = b;
  if (!id || !pass) return res.status(400).json({ error: "Enter your ID and password" });
  if (!ACTIONS.includes(action)) return res.status(400).json({ error: "Unknown action" });
  try {
    const me = await login(String(id).trim(), String(pass));
    let data;
    if (action === "balance") data = await doBalance(me);
    else if (action === "leaveApply") data = await doLeaveApply(me, b);
    else if (action === "iom") data = await doIom(me);
    else if (action === "iomApply") data = await doIomApply(me, b);
    else if (action === "payslip") data = await doPayslip(me, b);
    else data = await doCard(me);
    return res.status(200).json(data);
  } catch (e) {
    const code = e instanceof UserError ? e.code : 502;
    return res.status(code).json({ error: e instanceof UserError ? e.message : "HR-360 error: " + e.message });
  }
};
