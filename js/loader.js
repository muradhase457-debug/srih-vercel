/* Loader designs. window.loaderHtml(tab) returns the HTML of one random, tab-fitting loader. */
(function () {
  "use strict";
  const gear = (n, ro, ri, hole) => {
    let d = "", st = Math.PI * 2 / n;
    for (let i = 0; i < n; i++) {
      const a = i * st, p = [[ri, a - st * .3], [ro, a - st * .17], [ro, a + st * .17], [ri, a + st * .3]];
      p.forEach((q, j) => { d += (i + j ? "L" : "M") + (q[0] * Math.cos(q[1])).toFixed(1) + " " + (q[0] * Math.sin(q[1])).toFixed(1); });
    }
    return d + "ZM" + hole + " 0A" + hole + " " + hole + " 0 1 0 -" + hole + " 0A" + hole + " " + hole + " 0 1 0 " + hole + " 0Z";
  };
  const dots = '<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>';
  const arch = r => `<path d="M${45 - r} 100V52A${r} ${r} 0 0 1 ${45 + r} 52V100"/>`;
  const ridges = [10, 19, 28, 37].map(arch).join("");
  const D = {
    vial:  () => '<div class="lo lo-vial"><div class="glass"><div class="liq"><s></s></div><i></i><i></i><i></i></div></div>',
    flip:  () => '<div class="lo lo-flip"><div class="cal"><div class="pg">31</div>' + [26, 27, 28, 29, 30].map(n => `<div class="pg">${n}</div>`).join("") + "</div></div>",
    scan:  () => `<div class="lo lo-scan"><svg viewBox="0 0 90 104"><g class="base">${ridges}</g><g class="lit">${ridges}</g></svg><u class="beam"></u></div>`,
    bars:  () => '<div class="lo lo-bars"><div class="code">' + [2, 4, 2, 6, 3, 2, 5, 3, 2, 4, 6, 2, 3, 5, 2, 4, 3, 2].map((w, i) => `<i style="--w:${w};--i:${i}"></i>`).join("") + '</div><u class="laser"></u></div>',
    gears: () => `<div class="lo lo-gear"><svg viewBox="0 0 132 100"><g transform="translate(46 50)"><path class="ga" d="${gear(10, 31, 24, 8)}"/></g><g transform="translate(94 40) rotate(18)"><path class="gb" d="${gear(8, 22, 16, 6)}"/></g></svg></div>`,
    orbit: () => '<div class="lo lo-orbit"><i class="rg2 r3"><b></b></i><i class="rg2 r2"><b></b></i><i class="rg2 r1"><b></b></i><i class="core"></i></div>',
    clock: () => '<div class="lo lo-clock"><svg viewBox="0 0 100 100"><circle class="trk" cx="50" cy="50" r="42"/><circle class="arc" cx="50" cy="50" r="42"/>' +
      Array.from({ length: 12 }, (_, i) => `<line class="tk" x1="50" y1="${i % 3 ? 14 : 12}" x2="50" y2="${i % 3 ? 17 : 20}" transform="rotate(${i * 30} 50 50)"/>`).join("") +
      '<line class="h2" x1="50" y1="50" x2="50" y2="30"/><line class="h1" x1="50" y1="50" x2="50" y2="20"/><circle class="pin" cx="50" cy="50" r="4"/></svg></div>'
  };
  const TAB = {
    attendance: [["vial", "flip", "scan", "clock"], "Loading your attendance", "Collecting punches for this cycle"],
    balance:    [["orbit", "flip"], "Checking your leave balance", "Talking to HR-360"],
    payslip:    [["gears", "orbit"], "Opening your payslip", "Adding up allowances and deductions"],
    purchase:   [["bars", "orbit"], "Fetching canteen orders", "Counting every item"],
    trend:      [["vial", "clock"], "Building your trend", "Comparing the last few months"],
    limit:      [["gears", "bars"], "Reading your order limit", "Checking store access"],
    iom:        [["clock", "scan"], "Loading IOM records", "Talking to HR-360"],
    profile:    [["scan", "orbit"], "Opening your profile", "Reading your saved details"],
    card:       [["bars", "scan"], "Printing your digital card", "Preparing the barcode"]
  };
  const last = {};
  window.loaderHtml = function (tab, force) {
    const t = TAB[tab] || [Object.keys(D), "Loading", "Please wait"];
    let k, tries = 0;
    do { k = t[0][Math.floor(Math.random() * t[0].length)]; } while (k === last[tab] && t[0].length > 1 && ++tries < 6);
    if (force && D[force]) k = force;
    last[tab] = k;
    let cyc = "", ghost = "";
    if (tab === "attendance") {
      const m = +(document.getElementById("month") || {}).value, y = +(document.getElementById("year") || {}).value, M = typeof MONTHS !== "undefined" ? MONTHS : [];
      if (m && y && M.length) { const s = new Date(y, m - 2, 26), e = new Date(y, m - 1, 25); cyc = `<div class="cyc">${M[s.getMonth()].slice(0, 3)} 26 → ${M[e.getMonth()].slice(0, 3)} 25</div>`; }
      ghost = '<div class="ghost" aria-hidden="true">' + Array.from({ length: 28 }, (_, i) => `<i style="--i:${(i % 7) + Math.floor(i / 7)}"></i>`).join("") + "</div>";
    }
    return `<div class="card ldr-card rise"><div class="ldr" role="status" aria-live="polite" aria-label="${t[1]}">${D[k]()}<div class="cap"><b>${t[1]}</b><span>${t[2]}${dots}</span></div>${cyc}${ghost}</div></div>`;
  };
})();
