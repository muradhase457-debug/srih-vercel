// Run:  node tests/wallpaper.test.js
// Locks in: the wallpaper function only talks to Pinterest hosts and only returns i.pinimg.com pictures.
const assert = require("assert");
const fn = require("../api/wallpaper.js");
const T = fn._t;

let pass = 0, fail = 0;
const t = async (name, f) => { try { await f(); pass++; } catch (e) { fail++; console.error("FAIL: " + name + "\n  " + e.message); process.exitCode = 1; } };

// ---- fake network ----
let calls = [];
function fakeFetch(map) {
  return async (url) => {
    calls.push(String(url));
    const hit = map[url];
    if (!hit) throw new Error("unexpected fetch: " + url);
    const body = hit.body || "";
    return {
      status: hit.status || 200,
      headers: { get: k => (hit.headers || {})[k.toLowerCase()] || null },
      text: async () => body,
      body: null,
    };
  };
}
const PIN_HTML = '<html><head><meta property="og:title" content="x"><meta content="https://i.pinimg.com/736x/ab/cd/ef/abcdef123.jpg" property="og:image"></head><body></body></html>';
const run = async (u) => { let out; await fn({ method: "GET", headers: {}, query: { u } }, { setHeader() {}, status(c) { return { json(b) { out = { code: c, body: b }; } }; } }); return out; };

(async () => {
  await t("direct pinimg link -> 3 sizes, no network", async () => {
    calls = []; global.fetch = fakeFetch({});
    const r = await T.resolve("https://i.pinimg.com/564x/ab/cd/ef/abcdef123.jpg");
    assert.strictEqual(r.image, "https://i.pinimg.com/originals/ab/cd/ef/abcdef123.jpg");
    assert.strictEqual(r.mid, "https://i.pinimg.com/736x/ab/cd/ef/abcdef123.jpg");
    assert.strictEqual(calls.length, 0);
  });

  await t("pin page -> og:image (attributes in any order) -> originals", async () => {
    calls = []; global.fetch = fakeFetch({ "https://www.pinterest.com/pin/1234567890123/": { body: PIN_HTML } });
    const r = await T.resolve("https://www.pinterest.com/pin/1234567890123/");
    assert.strictEqual(r.image, "https://i.pinimg.com/originals/ab/cd/ef/abcdef123.jpg");
  });

  await t("slug--id style pin link and country subdomain", async () => {
    calls = []; global.fetch = fakeFetch({ "https://www.pinterest.com/pin/1234567890123/": { body: PIN_HTML } });
    await T.resolve("https://bd.pinterest.com/pin/cool-wallpaper--1234567890123/");
    assert.deepStrictEqual(calls, ["https://www.pinterest.com/pin/1234567890123/"]);
  });

  await t("pin.it short link: follows redirect, then fetches ONLY the clean canonical pin", async () => {
    calls = [];
    global.fetch = fakeFetch({
      "https://pin.it/4abcXyz": { status: 302, headers: { location: "https://www.pinterest.com/pin/1234567890123/sent/?invite_code=zz&sfo=1" } },
      "https://www.pinterest.com/pin/1234567890123/": { body: PIN_HTML },
    });
    const r = await T.resolve("Check out this Pin! https://pin.it/4abcXyz");
    assert.ok(r.image.startsWith("https://i.pinimg.com/originals/"));
    assert.deepStrictEqual(calls, ["https://pin.it/4abcXyz", "https://www.pinterest.com/pin/1234567890123/"]);
  });

  await t("SSRF: pin.it redirecting to another host is refused", async () => {
    global.fetch = fakeFetch({ "https://pin.it/evil": { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } } });
    await assert.rejects(() => T.resolve("https://pin.it/evil"), /Only Pinterest/);
  });

  for (const bad of [
    "https://evil.com/pin/1234567890123/",
    "https://pinterest.com.evil.com/pin/1234567890123/",
    "https://evilpinterest.com/pin/1234567890123/",
    "https://pinterest.com@evil.com/pin/1234567890123/",
    "https://user:pw@www.pinterest.com/pin/1234567890123/",
    "http://127.0.0.1/pin/1234567890123/",
    "https://i.pinimg.com.evil.com/originals/ab/x.jpg",
    "https://pinterest.xyz/pin/1234567890123/",
  ]) {
    await t("blocked: " + bad, async () => { calls = []; global.fetch = fakeFetch({}); await assert.rejects(() => T.resolve(bad)); assert.strictEqual(calls.length, 0); });
  }

  await t("og:image pointing outside pinimg is ignored", async () => {
    global.fetch = fakeFetch({ "https://www.pinterest.com/pin/1234567890123/": { body: '<head><meta property="og:image" content="https://evil.com/x.jpg"></head>' } });
    await assert.rejects(() => T.resolve("https://www.pinterest.com/pin/1234567890123/"), /Could not find the picture/);
  });

  await t("private/deleted pin (404) gives a friendly error", async () => {
    global.fetch = fakeFetch({ "https://www.pinterest.com/pin/1234567890123/": { status: 404 } });
    await assert.rejects(() => T.resolve("https://www.pinterest.com/pin/1234567890123/"), /private or deleted/);
  });

  await t("board / profile links (no pin id) are not accepted", async () => {
    global.fetch = fakeFetch({ "https://www.pinterest.com/someone/boards/": { status: 200, body: "" } });
    await assert.rejects(() => T.resolve("https://www.pinterest.com/someone/boards/"), /single Pinterest pin/);
  });

  await t("handler: JSON shape, 405 for POST, error codes", async () => {
    global.fetch = fakeFetch({});
    const ok = await run("https://i.pinimg.com/736x/ab/cd/ef/abcdef123.jpg");
    assert.strictEqual(ok.code, 200); assert.strictEqual(ok.body.ok, true);
    const bad = await run("hello");
    assert.strictEqual(bad.code, 400); assert.strictEqual(bad.body.ok, false);
    let out; await fn({ method: "POST", headers: {} }, { setHeader() {}, status(c) { return { json(b) { out = c; } }; } });
    assert.strictEqual(out, 405);
  });

  console.log(fail ? `${fail} failed, ${pass} passed` : `all ${pass} wallpaper tests passed`);
})();
