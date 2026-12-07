// SRIH - Vercel Function: Pinterest link -> picture address (for "My Wallpapers" in Profile)
// GET /api/wallpaper?u=<pinterest pin link | pin.it short link | i.pinimg.com picture link>
// Returns { ok:true, image, mid, thumb }  (image = biggest size, mid = medium fallback, thumb = small preview)
// SAFETY: it only ever talks to Pinterest's own hosts (allow-list below) and only ever returns an i.pinimg.com address,
// so it cannot be used to reach anything else. Nothing is stored or logged.

const PIN_HOSTS = /(^|\.)pinterest\.(com|co\.uk|com\.au|ca|de|fr|es|it|jp|at|ch|dk|se|nz|ie|pt|ph|mx|cl|co\.kr|ru)$/;
const IMG_HOST = /^([a-z0-9-]+\.)*pinimg\.com$/;
const UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36";

class UserError extends Error { constructor(m, code) { super(m); this.code = code || 400; } }

// ---------- tiny per-instance rate limit (30 requests / minute / IP) ----------
const hits = new Map();
function limited(ip) {
  const now = Date.now(), win = 60000;
  const a = (hits.get(ip) || []).filter(t => now - t < win);
  a.push(now); hits.set(ip, a);
  if (hits.size > 500) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > win) hits.delete(k);
  return a.length > 30;
}

// ---------- link helpers ----------
function parse(raw) {
  const m = String(raw || "").match(/https?:\/\/[^\s<>"']+/i);   // the Pinterest app shares "Check out this Pin! https://pin.it/xxxx"
  if (!m) throw new UserError("Paste a Pinterest link (it starts with https://)");
  let u; try { u = new URL(m[0]); } catch (e) { throw new UserError("That link does not look right"); }
  if (u.username || u.password) throw new UserError("That link is not allowed");
  u.protocol = "https:";
  return u;
}
const isPinHost = h => PIN_HOSTS.test(h) || h === "pin.it";
const pinId = p => { const m = /\/pin\/(?:[^/]*--)?(\d{5,})/.exec(p); return m ? m[1] : null; };

// i.pinimg.com/<size>/ab/cd/ef/name.jpg  ->  other sizes of the SAME picture
function sizes(src) {
  let u; try { u = new URL(src); } catch (e) { return null; }
  if (u.protocol !== "https:" || !IMG_HOST.test(u.hostname) || u.username || u.password) return null;
  const m = /^\/([^/]+)(\/.+\.(?:jpe?g|png|webp|gif))$/i.exec(u.pathname);
  if (!m) return null;
  const at = s => "https://" + u.hostname + "/" + s + m[2];
  return { image: at("originals"), mid: at("736x"), thumb: at("474x") };
}

async function get(url, ms) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms || 6000);
  try {
    return await fetch(url, {
      redirect: "manual", signal: ac.signal,
      headers: { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml", "Accept-Language": "en-US,en;q=0.8" },
    });
  } catch (e) {
    throw new UserError(e && e.name === "AbortError" ? "Pinterest took too long to answer. Please try again." : "Could not reach Pinterest right now.", 502);
  } finally { clearTimeout(t); }
}

// follow redirects by hand, and refuse to leave Pinterest's own hosts
async function resolvePin(u) {
  for (let hop = 0; hop < 4; hop++) {
    const id = pinId(u.pathname);
    if (id && PIN_HOSTS.test(u.hostname)) return id;
    if (!isPinHost(u.hostname)) throw new UserError("Only Pinterest links work here");
    const r = await get(u.href);
    const loc = r.headers && r.headers.get && r.headers.get("location");
    if (!(r.status >= 300 && r.status < 400 && loc)) break;
    let n; try { n = new URL(loc, u); } catch (e) { break; }
    if (n.protocol !== "https:" || !isPinHost(n.hostname) || n.username || n.password) throw new UserError("Only Pinterest links work here");
    u = n;
  }
  throw new UserError("That does not look like a single Pinterest pin link");
}

// only the <head> is needed (the share-preview tags live there)
async function readHead(r, cap) {
  if (!r.body || !r.body.getReader) return (await r.text()).slice(0, cap);
  const rd = r.body.getReader(), dec = new TextDecoder();
  let out = "";
  try {
    while (out.length < cap) {
      const { done, value } = await rd.read();
      if (done) break;
      out += dec.decode(value, { stream: true });
      if (/<\/head>/i.test(out)) break;
    }
  } finally { try { await rd.cancel(); } catch (e) {} }
  return out;
}

function ogImage(html) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const want of ["og:image", "twitter:image"]) {
    for (const t of tags) {
      const k = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(t);
      if (!k || k[1].toLowerCase() !== want) continue;
      const c = /content\s*=\s*["']([^"']+)["']/i.exec(t);
      if (c) return c[1].replace(/&amp;/g, "&");
    }
  }
  return null;
}

async function resolve(raw) {
  const u = parse(raw);
  if (IMG_HOST.test(u.hostname)) {                 // already a picture link
    const s = sizes(u.href);
    if (!s) throw new UserError("That picture link is not one I can use");
    return s;
  }
  if (!isPinHost(u.hostname)) throw new UserError("Only Pinterest links work here");
  const id = await resolvePin(u);
  const r = await get("https://www.pinterest.com/pin/" + id + "/", 7000);   // always the clean canonical pin address
  if (r.status !== 200) throw new UserError("Pinterest would not show that pin (it may be private or deleted).", 404);
  const img = ogImage(await readHead(r, 600000));
  const s = img && sizes(img);
  if (!s) throw new UserError("Could not find the picture in that pin. Long-press the picture on Pinterest, choose Save, then use From gallery.", 404);
  return s;
}

const handler = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "GET only" });
  try {
    const ip = String((req.headers && req.headers["x-forwarded-for"]) || "x").split(",")[0].trim();
    if (limited(ip)) throw new UserError("Too many tries. Wait a minute and try again.", 429);
    const q = req.query && req.query.u;
    const s = await resolve(Array.isArray(q) ? q[0] : q);
    res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
    return res.status(200).json({ ok: true, image: s.image, mid: s.mid, thumb: s.thumb });
  } catch (e) {
    const known = e instanceof UserError;
    return res.status(known ? e.code : 500).json({ ok: false, error: known ? e.message : "Something went wrong. Please try again." });
  }
};

module.exports = handler;
module.exports._t = { parse, sizes, ogImage, resolve, pinId };
