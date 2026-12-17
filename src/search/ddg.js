import { emptyResults } from "./shape.js";

// DuckDuckGo web results come through a small relay that fetches the
// html.duckduckgo.com page over Tor and hands the HTML back unchanged (see
// relay/ddg-relay.mjs). DuckDuckGo shows an image captcha to datacenter and
// Cloudflare addresses, and does not to Tor exits (12 of 12 sampled exits
// returned results). Parsing stays here, covered by a fixture test, so the
// relay needs no change when the markup does.

const ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
  "#x27": "'",
};

const decode = (s) =>
  s.replace(/&(amp|lt|gt|quot|#39|#x27);/g, (_, e) => ENTITIES[e]);

const text = (html) =>
  decode(html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ")).trim();

export const isChallenge = (html) =>
  /anomaly-modal|challenge-form|anomaly\.js/.test(html);

export function parseDdgHtml(html) {
  const out = [];
  for (const block of html.split('<div class="result results_links').slice(1)) {
    if (/result--ad/.test(block.slice(0, 200))) continue;
    const link = block.match(
      /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/,
    );
    if (!link) continue;
    const url = decode(link[1]);
    if (!/^https?:\/\//.test(url)) continue;
    // sponsored links go through this redirector (ddgs filters it the same way)
    if (url.startsWith("https://duckduckgo.com/y.js?")) continue;
    const title = text(link[2]);
    if (!title) continue;
    const snippet = text(
      block.match(/<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/)?.[1] ??
        "",
    );
    out.push({ title, url, snippet });
  }
  return out;
}

const shape = (items) => ({
  more_results_available: false,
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

export default async function searchDdg(query, page = 0, relay) {
  if (!relay?.url || !relay?.secret)
    throw new Error("ddg relay not configured");
  if (page > 0)
    return { more_results_available: false, results: emptyResults() };
  const res = await fetch(relay.url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-relay-secret": relay.secret,
    },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok)
    throw Object.assign(new Error(`ddg relay http ${res.status}`), {
      blocked: res.status === 429,
    });
  const html = await res.text();
  if (isChallenge(html))
    throw Object.assign(new Error("ddg returned a challenge"), {
      blocked: true,
    });
  const items = parseDdgHtml(html);
  if (!items.length) throw new Error("ddg returned no results");
  return shape(items);
}
