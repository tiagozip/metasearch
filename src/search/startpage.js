import sha256Hex from "./sha256.js";
import { emptyResults } from "./shape.js";

const BASE = "https://www.startpage.com";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";
const TIMEOUT_MS = 8000;
const PASS_TTL_MS = 10 * 60 * 1000;
const MAX_NONCE = 4_000_000;
const CHALLENGE_RE =
  /id="anubis_challenge" type="application\/json">([\s\S]*?)<\/script>/;
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };

// The pass is bound to the egress IP, so it is kept per isolate only,
// never in D1 where another colo's isolate would pick it up.
let pass = null;

const decode = (s) =>
  s
    .replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ENTITIES[e])
    .replaceAll("&nbsp;", " ");

const text = (html) =>
  decode(
    html
      .replace(/<!--.*?-->/gs, "")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " "),
  ).trim();

const cookiesOf = (resp) =>
  resp.headers.getSetCookie().map((c) => c.split(";")[0]);

function solve({ randomData }, difficulty) {
  const zeros = "0".repeat(difficulty);
  const enc = new TextEncoder();
  for (let nonce = 0; nonce < MAX_NONCE; nonce++) {
    const hash = sha256Hex(enc.encode(randomData + nonce));
    if (hash.startsWith(zeros)) return { hash, nonce };
  }
  throw new Error("startpage challenge unsolved");
}

async function get(path, cookie, options = {}) {
  return fetch(BASE + path, {
    headers: { "user-agent": UA, ...(cookie && { cookie }) },
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...options,
  });
}

async function clear(html, seed, target) {
  const parsed = JSON.parse(html.match(CHALLENGE_RE)?.[1] ?? "null");
  if (!parsed?.challenge || parsed.rules?.algorithm !== "fast")
    throw Object.assign(new Error("startpage challenge not supported"), {
      blocked: true,
    });
  const started = Date.now();
  const { hash, nonce } = solve(parsed.challenge, parsed.rules.difficulty);
  const qs = new URLSearchParams({
    id: parsed.challenge.id,
    response: hash,
    nonce: String(nonce),
    redir: target,
    elapsedTime: String(Date.now() - started),
  });
  const resp = await get(
    `/.within.website/x/cmd/anubis/api/pass-challenge?${qs}`,
    seed.join("; "),
  );
  const cookies = [...seed, ...cookiesOf(resp)];
  if (resp.status !== 302 || cookies.length <= seed.length)
    throw Object.assign(new Error(`startpage pass ${resp.status}`), {
      blocked: true,
    });
  return cookies.join("; ");
}

export function parseStartpageHtml(html) {
  const out = [];
  for (const block of html.split('<div class="result css-').slice(1)) {
    const link = block.match(
      /class="result-title result-link[^"]*"\s+href="([^"]+)"[^>]*>\s*<h2[^>]*>([\s\S]*?)<\/h2>/,
    );
    if (!link) continue;
    const url = decode(link[1]);
    if (!/^https?:\/\//.test(url)) continue;
    const title = text(link[2]);
    if (!title) continue;
    const snippet = text(
      block.match(/<p class="description[^"]*"[^>]*>([\s\S]*?)<\/p>/)?.[1] ??
        "",
    );
    out.push({ title, url, snippet });
  }
  return out;
}

const shape = (items, more) => ({
  more_results_available: more,
  results: {
    ...emptyResults(),
    web: {
      results: items.map((r) => {
        let host = "";
        try {
          host = new URL(r.url).hostname.replace(/^www\./, "");
        } catch {}
        return {
          title: r.title,
          url: r.url,
          snippet: r.snippet,
          description: r.snippet,
          age: null,
          meta_url: host
            ? {
                hostname: host,
                favicon: `https://icons.duckduckgo.com/ip3/${host}.ico`,
              }
            : null,
          profile: host ? { name: host, img: null } : null,
          thumbnail: null,
          deep_results: null,
          cluster: null,
        };
      }),
    },
  },
});

export default async function searchStartpage(query, page = 0) {
  const params = new URLSearchParams({ q: query });
  if (page > 0) params.set("page", String(page + 1));
  const target = `/do/search?${params}`;

  let html;
  for (let round = 0; round < 2; round++) {
    const cookie = pass && pass.until > Date.now() ? pass.cookie : null;
    const resp = await get(target, cookie);
    html = await resp.text();
    if (resp.status === 429 || resp.status === 403)
      throw Object.assign(new Error(`startpage ${resp.status}`), {
        blocked: true,
      });
    if (!CHALLENGE_RE.test(html)) break;
    pass = null;
    if (round === 1)
      throw Object.assign(new Error("startpage challenge looped"), {
        blocked: true,
      });
    pass = {
      cookie: await clear(html, cookiesOf(resp), target),
      until: Date.now() + PASS_TTL_MS,
    };
  }

  const items = parseStartpageHtml(html);
  if (!items.length) throw new Error("startpage returned no results");
  return shape(items, items.length >= 8);
}
