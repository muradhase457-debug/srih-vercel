/* Loader. window.loaderHtml(tab) returns the HTML of the loading card: the glass-cube video + a caption for that tab. */
(function () {
  "use strict";
  const dots = '<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>';
  const TAB = {
    attendance: ["Loading your attendance", "Collecting punches for this cycle"],
    balance:    ["Checking your leave balance", "Talking to HR-360"],
    payslip:    ["Opening your payslip", "Adding up allowances and deductions"],
    purchase:   ["Fetching canteen orders", "Counting every item"],
    trend:      ["Building your trend", "Comparing the last few months"],
    limit:      ["Reading your order limit", "Checking store access"],
    iom:        ["Loading IOM records", "Talking to HR-360"],
    profile:    ["Opening your profile", "Reading your saved details"],
    card:       ["Printing your digital card", "Preparing the barcode"]
  };
  window.loaderHtml = function (tab) {
    const t = TAB[tab] || ["Loading", "Please wait"];
    let cyc = "", ghost = "";
    if (tab === "attendance") {
      const m = +(document.getElementById("month") || {}).value, y = +(document.getElementById("year") || {}).value, M = typeof MONTHS !== "undefined" ? MONTHS : [];
      if (m && y && M.length) { const s = new Date(y, m - 2, 26), e = new Date(y, m - 1, 25); cyc = `<div class="cyc">${M[s.getMonth()].slice(0, 3)} 26 → ${M[e.getMonth()].slice(0, 3)} 25</div>`; }
      ghost = '<div class="ghost" aria-hidden="true">' + Array.from({ length: 28 }, (_, i) => `<i style="--i:${(i % 7) + Math.floor(i / 7)}"></i>`).join("") + "</div>";
    }
    const cube = '<div class="lo lo-cube" aria-hidden="true"><video class="cv" poster="/video/cube-poster.webp" muted loop autoplay playsinline preload="auto" disablepictureinpicture><source src="/video/cube-loader.webm" type="video/webm"><source src="/video/cube-loader.mp4" type="video/mp4"></video></div>';
    return `<div class="card ldr-card rise"><div class="ldr" role="status" aria-live="polite" aria-label="${t[0]}">${cube}<div class="cap"><b>${t[0]}</b><span>${t[1]}${dots}</span></div>${cyc}${ghost}</div></div>`;
  };
})();
