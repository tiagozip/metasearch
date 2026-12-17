// Fetches DuckDuckGo's html results over Tor and returns the HTML unchanged.
// Run it on any machine that has `tor` and `curl` (node >= 18 or bun):
//
//   RELAY_SECRET=<long random string> node relay/ddg-relay.mjs
//
// then, for the worker:
//   wrangler secret put DDG_RELAY_URL      # e.g. https://ddg-relay.example.com/ddg
//   wrangler secret put DDG_RELAY_SECRET   # the same string as RELAY_SECRET
//
// It only ever contacts html.duckduckgo.com and only for a search query, so it
// is not an open proxy. Put it behind TLS (a reverse proxy or a tunnel).

import { execFile } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

const SECRET = process.env.RELAY_SECRET;
const PORT = Number(process.env.PORT || 8788);
const TOR = process.env.TOR_SOCKS || "127.0.0.1:9050";
const TRIES = 3;

if (!SECRET || SECRET.length < 16) {
  console.error("RELAY_SECRET must be set (16+ characters)");
  process.exit(1);
}

const same = (a, b) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// a fresh SOCKS username makes Tor use a new circuit, hence a new exit
const fetchViaTor = (query) =>
  new Promise((resolve, reject) => {
    const proxy = `socks5h://${randomBytes(6).toString("hex")}:x@${TOR}`;
    execFile(
      "curl",
      [
        "-sS",
        "-m",
        "25",
        "-x",
        proxy,
        "-A",
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
        // only `q`: adding l=us-en (as other scrapers do) gets the request a
        // captcha even from Tor exits (0 of 10 passed, against 10 of 10 with q only)
        "--data-urlencode",
        `q=${query}`,
        "https://html.duckduckgo.com/html/",
      ],
      { maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    );
  });

const blocked = (html) => /anomaly-modal|challenge-form|anomaly\.js/.test(html);

createServer(async (req, res) => {
  const end = (code, body = "", type = "text/plain") => {
    res.writeHead(code, { "content-type": type });
    res.end(body);
  };
  if (req.method !== "POST" || req.url !== "/ddg") return end(404);
  if (!same(String(req.headers["x-relay-secret"] || ""), SECRET))
    return end(401);
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) return end(413);
  }
  let query;
  try {
    query = String(JSON.parse(raw).query || "").trim();
  } catch {
    return end(400);
  }
  if (!query || query.length > 500) return end(400);
  for (let i = 0; i < TRIES; i++) {
    try {
      const html = await fetchViaTor(query);
      if (!blocked(html) && html.includes("result__a"))
        return end(200, html, "text/html; charset=utf-8");
    } catch {}
  }
  end(502);
}).listen(PORT, "127.0.0.1", () =>
  console.log(`ddg relay on 127.0.0.1:${PORT} via ${TOR}`),
);
