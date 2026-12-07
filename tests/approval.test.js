// Run:  node tests/approval.test.js
// Locks in the rule: "1st Approved" is NOT final approval. Fails loudly if the bug ever comes back.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const Approval = require("../js/approval.js");

let pass = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { console.error("FAIL: " + name + "\n  " + e.message); process.exitCode = 1; } };

// ---- 1. status text -> stage (every wording we know, plus nasty ones) ----
const CASES = [
  // text                              stage
  ["Pending",                          "pending"],
  ["pending",                          "pending"],
  ["Applied",                          "pending"],
  ["Submitted",                        "pending"],
  ["0",                                "pending"],
  [0,                                  "pending"],
  ["Not Approved",                     "pending"],
  ["Un-approved",                      "pending"],
  ["Pending 1st Approval",             "pending"],
  ["1st Approved",                     "first"],   // <-- the bug from the video
  ["1st approved",                     "first"],
  ["1ST APPROVED",                     "first"],
  ["First Approved",                   "first"],
  ["1st-Approved",                     "first"],
  ["1 st Approved",                    "first"],
  ["Level 1 Approved",                 "first"],
  ["Approved by 1st approver",         "first"],
  ["Recommended",                      "first"],
  ["1st Approved, Final Pending",      "first"],
  ["1st Approved - Pending Final Approval", "first"],
  ["Pending for Final Approval",       "first"],
  ["Final Approval Pending",           "first"],
  ["Approved",                         "final"],
  ["approved",                         "final"],
  ["Final Approved",                   "final"],
  ["2nd Approved",                     "final"],
  ["Second Approved",                  "final"],
  ["Fully Approved",                   "final"],
  ["Approved by Final approver",       "final"],
  ["Rejected",                         "rejected"],
  ["Cancelled",                        "rejected"],
  ["Canceled",                         "rejected"],
  ["Denied",                           "rejected"],
  ["Disapproved",                      "rejected"],
  ["1st Rejected",                     "rejected"],
  ["Final Rejected",                   "rejected"],
  // unknown wording must NEVER become "final"
  ["",                                 "unknown"],
  [null,                               "unknown"],
  [undefined,                          "unknown"],
  ["Status 1",                         "unknown"],
  ["1",                                "unknown"],
  ["Status 2",                         "unknown"],
  ["Approval stage 3",                 "unknown"],
  ["3rd Approved",                     "unknown"],
  ["Approving",                        "unknown"],
];
CASES.forEach(([text, want]) => t(`stage of ${JSON.stringify(text)} is ${want}`, () => assert.strictEqual(Approval.parse(text).stage, want)));

// ---- 2. the safety rules in plain words ----
t("only 'final' counts as approved", () => {
  CASES.forEach(([text]) => { const a = Approval.parse(text); assert.strictEqual(a.isFinal, a.stage === "final"); });
});
t("'1st Approved' is never final and keeps Final approver waiting", () => {
  const a = Approval.parse("1st Approved");
  assert.strictEqual(a.isFinal, false);
  assert.strictEqual(a.isPartial, true);
  assert.strictEqual(a.done, 2);        // Applied + First approver ticked
  assert.strictEqual(a.current, 2);     // Final approver is the waiting step
  assert.strictEqual(a.chip, "c-a");    // amber, not green
});
t("only a fully approved status gets a green badge", () => {
  CASES.forEach(([text]) => { const a = Approval.parse(text); assert.strictEqual(a.chip === "c-g", a.stage === "final"); });
});

// ---- 3. what is actually drawn on screen ----
const spans = html => [...html.matchAll(/<span class="([^"]*)">([^<]*)/g)].map(m => ({ cls: m[1], name: m[2] }));
const FA = "72121-Sheikh Harun-rflexport21@prangroup.com", FIN = "14945-Md.Ashraful Islam-rfl22@rflgroupbd.com";
t("1st Approved draws: Applied ticked, First ticked, Final WAITING, Approved EMPTY", () => {
  const s = spans(Approval.render("1st Approved", FA, FIN));
  assert.deepStrictEqual(s.map(x => x.name), ["Applied", "First approver", "Final approver", "Approved"]);
  assert.deepStrictEqual(s.map(x => x.cls), ["d", "d", "c", ""]);
});
t("Pending draws: Applied ticked, First WAITING, rest empty", () => {
  assert.deepStrictEqual(spans(Approval.render("Pending", FA, FIN)).map(x => x.cls), ["d", "c", "", ""]);
});
t("Approved draws all four ticked, nothing waiting", () => {
  assert.deepStrictEqual(spans(Approval.render("Approved", FA, FIN)).map(x => x.cls), ["d", "d", "d", "d"]);
  assert.deepStrictEqual(spans(Approval.render("Final Approved", FA, FIN)).map(x => x.cls), ["d", "d", "d", "d"]);
});
t("unknown status never draws Final/Approved ticked", () => {
  ["", "Status 1", "3rd Approved", "xyz"].forEach(x => assert.deepStrictEqual(spans(Approval.render(x, FA, FIN)).map(y => y.cls), ["d", "", "", ""]));
});
t("rejected draws no approval line", () => assert.strictEqual(Approval.render("Rejected", FA, FIN), ""));
t("1st Approved shows an explicit sentence", () => assert.ok(/1st approved .* Waiting for Final approver/.test(Approval.render("1st Approved", FA, FIN))));
t("line only reaches the last finished step", () => {
  assert.ok(Approval.render("Pending", FA, FIN).includes("--p:0"));
  assert.ok(Approval.render("1st Approved", FA, FIN).includes("--p:1"));
  assert.ok(Approval.render("Approved", FA, FIN).includes("--p:3"));
});

// ---- 4. approver names ----
t("approver text is split into id / name / email", () => {
  assert.deepStrictEqual(Approval.person(FA), { id: "72121", name: "Sheikh Harun", email: "rflexport21@prangroup.com" });
  assert.deepStrictEqual(Approval.person(FIN), { id: "14945", name: "Md.Ashraful Islam", email: "rfl22@rflgroupbd.com" });
  assert.deepStrictEqual(Approval.person(""), { id: "", name: "", email: "" });
  assert.strictEqual(Approval.person("Just A Name").name, "Just A Name");
});
t("approver text is HTML-escaped", () => assert.ok(!/<script/i.test(Approval.render("Pending", "<script>alert(1)</script>", ""))));

// ---- 5. guard: nobody may test an approval status with a raw regex outside approval.js ----
// (the original bug was exactly this:  /approv/.test(status)  )
t("no raw /approv/ regex outside js/approval.js", () => {
  const dir = path.join(__dirname, "..", "js");
  const RAW = /(^|[=(!&|,:?\s])\/(?![\/*])[^\/\n]*approv[^\/\n]*\/[a-z]*/m;
  const bad = [];
  fs.readdirSync(dir).filter(f => f.endsWith(".js") && f !== "approval.js").forEach(f => {
    fs.readFileSync(path.join(dir, f), "utf8").split("\n").forEach((line, i) => { if (RAW.test(line)) bad.push(`js/${f}:${i + 1}  ${line.trim().slice(0, 90)}`); });
  });
  assert.deepStrictEqual(bad, [], "Use Approval.parse() instead of a raw regex:\n  " + bad.join("\n  "));
});
t("index.html loads approval.js before app.js and salary.js", () => {
  const h = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const a = h.indexOf("/js/approval.js"), b = h.indexOf("/js/app.js"), c = h.indexOf("/js/salary.js");
  assert.ok(a > 0 && a < b && a < c, "approval.js must be loaded first");
});

console.log(process.exitCode ? "\nSOME TESTS FAILED" : `\nAll ${pass} approval tests passed`);
