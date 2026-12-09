"use strict";
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const PORT = +process.env.PORT || 8080;
const FILE = process.env.DATA_FILE || path.join(__dirname, "state.json");
const PIN = process.env.STAFF_PIN || "";
const SV = { g: 1, p: 1, a: 1 }, MAXW = 200, MIN = 6e4;
const tok = () => crypto.randomBytes(9).toString("base64url");
const seed = () => {
  const n = Date.now();
  return { next: 46, serving: 41, served: 86, waits: [9, 8, 10],
    tickets: [["g", 8], ["p", 6], ["g", 4], ["a", 1]].map((x, i) => ({ no: 42 + i, tok: tok(), s: x[0], at: n - x[1] * MIN, st: "waiting" })) };
};
let S; try { S = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { S = seed(); }
function save() {
  S.tickets = S.tickets.filter(t => t.st === "waiting" || Date.now() - (t.ct || t.at) < 864e5);
  try { fs.writeFileSync(FILE + ".tmp", JSON.stringify(S)); fs.renameSync(FILE + ".tmp", FILE); } catch (e) { console.error("save failed", e.message); }
}
const waiting = () => S.tickets.filter(t => t.st === "waiting").sort((a, b) => a.at - b.at);
const avg = () => { const w = S.waits.slice(-20); return Math.round(w.reduce((a, b) => a + b, 0) / w.length); };
function callT(t) { t.st = "called"; t.ct = Date.now(); S.serving = t.no; S.served++; S.waits.push(Math.floor((t.ct - t.at) / MIN)); }

const hits = new Map(); setInterval(() => hits.clear(), 6e5).unref();
const recent = (k, ms) => (hits.get(k) || []).filter(x => Date.now() - x < ms);
function hit(k, ms) { const a = recent(k, ms); a.push(Date.now()); hits.set(k, a); return a.length; }

const send = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };
const body = req => new Promise((ok, no) => {
  let d = ""; req.on("data", c => { d += c; if (d.length > 2048) { no(new Error("big")); req.destroy(); } });
  req.on("end", () => { try { ok(d ? JSON.parse(d) : {}); } catch (e) { no(e); } });
});
const pages = { "/": "index.html", "/staff": "staff.html" };
const SEC = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY" };

http.createServer(async (req, res) => {
  try {
    const p = new URL(req.url, "http://x").pathname;
    const ip = req.headers["fly-client-ip"] || req.socket.remoteAddress;
    if (req.method === "GET" && p === "/healthz") { res.writeHead(200); return res.end("ok"); }
    if (req.method === "GET" && pages[p]) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...SEC });
      return res.end(fs.readFileSync(path.join(__dirname, "public", pages[p])));
    }
    if (!p.startsWith("/api/")) return send(res, 404, { error: "not found" });

    if (req.method === "POST" && p === "/api/join") {
      if (hit("j" + ip, 10 * MIN) > 10) return send(res, 429, { error: "Too many tickets from this device. Try again later." });
      const b = await body(req);
      if (!SV[b.s]) return send(res, 400, { error: "Pick a service" });
      if (waiting().length >= MAXW) return send(res, 503, { error: "The queue is full right now" });
      const t = { no: S.next++, tok: tok(), s: b.s, at: Date.now(), st: "waiting" };
      S.tickets.push(t); save();
      return send(res, 201, { tok: t.tok, no: t.no });
    }
    const m = p.match(/^\/api\/t\/([\w-]{6,20})(\/leave)?$/);
    if (m) {
      const t = S.tickets.find(x => x.tok === m[1]);
      if (!t) return send(res, 404, { error: "not found" });
      if (m[2]) { if (req.method !== "POST") return send(res, 405, {}); if (t.st === "waiting") { t.st = "left"; save(); } }
      return send(res, 200, { no: t.no, s: t.s, st: t.st, ahead: t.st === "waiting" ? waiting().indexOf(t) : -1 });
    }
    if (p.startsWith("/api/staff/")) {
      if (!PIN) return send(res, 403, { error: "Staff access is off. Set the STAFF_PIN secret." });
      if (recent("f" + ip, MIN).length >= 5) return send(res, 429, { error: "Too many wrong PINs. Wait a minute." });
      const given = String(req.headers["x-staff-pin"] || "");
      if (given.length !== PIN.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(PIN))) { hit("f" + ip, MIN); return send(res, 401, { error: "Wrong PIN" }); }
      if (req.method === "GET" && p === "/api/staff/state") {
        const q = waiting();
        return send(res, 200, { now: Date.now(), serving: S.serving, served: S.served, avg: avg(), total: q.length,
          waiting: q.slice(0, 5).map(t => ({ no: t.no, s: t.s, at: t.at, src: t.src || "" })) });
      }
      if (req.method !== "POST") return send(res, 405, {});
      const b = await body(req);
      if (p === "/api/staff/next") { const t = waiting()[0]; if (t) { callT(t); save(); } return send(res, 200, { ok: 1 }); }
      if (p === "/api/staff/call") { const t = waiting().find(x => x.no === b.no); if (t) { callT(t); save(); } return send(res, 200, { ok: 1 }); }
      if (p === "/api/staff/walkin") {
        if (waiting().length < MAXW) { const k = Object.keys(SV); S.tickets.push({ no: S.next++, tok: tok(), s: k[Math.random() * 3 | 0], at: Date.now(), st: "waiting", src: "walk" }); save(); }
        return send(res, 200, { ok: 1 });
      }
      if (p === "/api/staff/reset") { S = seed(); save(); return send(res, 200, { ok: 1 }); }
    }
    send(res, 404, { error: "not found" });
  } catch (e) { if (!res.headersSent) send(res, 400, { error: "bad request" }); }
}).listen(PORT, "0.0.0.0", () => console.log("Smart Queue listening on " + PORT));
