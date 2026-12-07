/* ============================================================================
   approval.js  -  the ONE place that decides what an HR-360 status text means.

   WHY THIS FILE EXISTS
   An old bug treated "1st Approved" as fully approved (any text containing
   "approv" counted as done), so Leave / IOM history showed Final approver and
   Approved with green ticks while the Final approver had not approved yet.

   RULES (do not break these)
   1. Never test a status with a raw  /approv/  anywhere else in the app.
      Always call Approval.parse(). tests/approval.test.js fails if someone does.
   2. "final" is returned ONLY when the text clearly says fully / final / plain
      "Approved". Anything unknown is "unknown" and is NEVER shown as approved.
   3. "1st Approved" means: Applied done, First approver done, Final approver
      still waiting, Approved not reached.

   Works in the browser (window.Approval) and in Node (module.exports) so the
   tests can run it.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Approval = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const B = "(?:^|[^a-z0-9])";                       // word start
  const ORD1 = B + "(?:1st|1 st|first|level 1)";      // first approver wording
  const ORD2 = B + "(?:final|2nd|2 nd|second|level 2)"; // final approver wording
  const DONE = "(?: level)? ?(?:approved|approval (?:done|complete|completed|given))";

  const RE = {
    reject: /reject|cancel|den(?:y|ied)|declin|revok|withdraw|disapprov/,
    notYet: /not (?:yet )?approv|unapprov|un approv/,
    pend: /pend|wait|await|in progress|submitted|applied/,
    first: new RegExp(ORD1 + " ?" + DONE + "|approved by (?:the )?(?:1st|first)|recommended"),
    final: new RegExp(ORD2 + " ?" + DONE + "|fully approv|approved by (?:the )?final"),
    anyFirst: new RegExp(ORD1),
    anyFinal: new RegExp(ORD2),
    plain: /(?:^|[^a-z0-9])approved(?:[^a-z0-9]|$)/,
    // ANY numbered / ranked wording (1st, 3rd, level 3, stage 2, third ...) means the text is about ONE level, not "everything"
    anyOrd: /\d ?(?:st|nd|rd|th)(?:[^a-z]|$)|first|second|third|fourth|level \d|stage \d|step \d|\bl\d\b/,
  };

  const norm = v => String(v == null ? "" : v).toLowerCase().replace(/[_\-]+/g, " ").replace(/\s+/g, " ").trim();

  // How each stage looks on the 4-step line: Applied -> First approver -> Final approver -> Approved
  // done    = how many steps from the left are finished (ticked)
  // current = index of the step that is waiting right now (-1 = none)
  const STAGES = {
    pending:  { done: 1, current: 1,  chip: "c-a", caption: "Waiting for First approver" },
    first:    { done: 2, current: 2,  chip: "c-a", caption: "1st approved \u00b7 Waiting for Final approver" },
    final:    { done: 4, current: -1, chip: "c-g", caption: "Fully approved" },
    unknown:  { done: 1, current: -1, chip: "c-a", caption: "" },
    rejected: { done: 0, current: -1, chip: "c-r", caption: "" },
  };

  function stageOf(t) {
    if (!t) return "unknown";
    if (t === "0") return "pending";                       // code 0 = pending (the only numeric code known for sure)
    if (RE.reject.test(t)) return "rejected";
    if (RE.notYet.test(t)) return "pending";
    if (RE.final.test(t)) return "final";
    if (RE.first.test(t)) return "first";                 // "1st Approved", also "1st Approved, Final pending"
    if (RE.pend.test(t)) return RE.anyFinal.test(t) ? "first" : "pending"; // "Pending for Final approval" => first is done
    if (RE.plain.test(t) && !RE.anyOrd.test(t) && !RE.anyFinal.test(t)) return "final"; // plain "Approved" only
    return "unknown";                                      // never guess "approved"
  }

  function parse(status) {
    const raw = String(status == null ? "" : status).trim();
    const stage = stageOf(norm(raw));
    const S = STAGES[stage];
    return {
      stage, raw,
      done: S.done, current: S.current, chip: S.chip,
      caption: stage === "unknown" && raw ? "Status: " + raw + " (not confirmed as fully approved)" : S.caption,
      isFinal: stage === "final",          // the ONLY thing that may be called "approved"
      isPartial: stage === "first",        // approved by 1st approver only
      isRejected: stage === "rejected",
    };
  }

  const chip = status => parse(status).chip;
  const isFinal = status => parse(status).isFinal;

  // "72121-Sheikh Harun-rflexport21@prangroup.com" -> { id:"72121", name:"Sheikh Harun", email:"rflexport21@prangroup.com" }
  function person(s) {
    s = String(s == null ? "" : s).trim();
    const out = { id: "", name: "", email: "" };
    if (!s) return out;
    const at = s.indexOf("@");
    if (at > 0) {
      const dash = s.lastIndexOf("-", at);
      out.email = (dash >= 0 ? s.slice(dash + 1) : s).trim();
      s = dash >= 0 ? s.slice(0, dash).trim() : "";
    }
    const m = /^(\d+)\s*-\s*/.exec(s);
    if (m) { out.id = m[1]; s = s.slice(m[0].length); }
    out.name = s.trim();
    return out;
  }

  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function who(p) {
    if (!p.name && !p.id && !p.email) return "";
    const tip = [p.id, p.name, p.email].filter(Boolean).join(" \u00b7 ");
    return `<small title="${esc(tip)}">${esc(p.name || p.email || p.id)}</small>${p.id && p.name ? `<em>${esc(p.id)}</em>` : ""}`;
  }

  // The approval line shown under every Leave / IOM history card
  function render(status, firstApprover, finalApprover) {
    const a = parse(status);
    if (a.isRejected) return "";
    const L = [["Applied", ""], ["First approver", who(person(firstApprover))], ["Final approver", who(person(finalApprover))], ["Approved", ""]];
    const cls = i => (i < a.done ? "d" : i === a.current ? "c" : "");
    const label = a.caption || "Approval progress";
    const p = Math.max(0, a.done - 1);   // the line only reaches the LAST FINISHED step
    return `<div class="stp s-${a.stage}" style="--p:${p}" role="img" aria-label="${esc(label)}"><i></i>${L.map((x, i) => `<span class="${cls(i)}">${x[0]}${x[1]}</span>`).join("")}</div>` +
      (a.caption ? `<div class="stn s-${a.stage}">${esc(a.caption)}</div>` : "");
  }

  return { parse, chip, isFinal, person, render, _stageOf: stageOf };
});
