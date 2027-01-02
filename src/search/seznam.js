import {
  assemble,
  decode,
  favicon,
  host,
  pickBrowserHeaders,
  startExtras,
  strongOnly,
  text,
} from "./extras.js";

export const parseSeznam = (html) => {
  const parts = html.split(/(?=<h3[^>]*>\s*<a[^>]*data-e-a="heading")/);
  const results = [];
  const seen = new Set();
  for (const part of parts.slice(1)) {
    const head = part.match(
      /<a[^>]*data-e-a="heading"[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/,
    );
    if (!head) continue;
    const url = decode(head[1]);
    if (!/^https?:\/\//.test(url) || seen.has(url)) continue;
    seen.add(url);
    const h = host(url);
    const snippetMatch = part.match(
      /data-e-a="reference"[\s\S]*?<div[^>]*data-n-id="[^"]+"[^>]*>[\s\S]*?<span>([\s\S]*?)<\/span>/,
    );
    const rawSnippet = (snippetMatch?.[1] || "").replace(
      /<(\/?)b(?:\s[^>]*)?>/gi,
      "<$1strong>",
    );
    const description = strongOnly(rawSnippet);
    results.push({
      title: text(head[2]) || h,
      url,
      description,
      snippet: description,
      age: null,
      meta_url: { hostname: h, favicon: favicon(h) },
      profile: { name: h, img: null },
      thumbnail: null,
      deep_results: null,
      cluster: null,
    });
  }
  return {
    results,
    more: /from=\d+/.test(html) || results.length >= 10,
  };
};

export default async function searchSeznam(query, page = 0) {
  const params = new URLSearchParams({ q: query, count: "10" });
  if (page > 0) params.set("from", String(page * 10));
  const extras = page === 0 ? startExtras(query) : null;
  const res = await fetch(`https://search.seznam.cz/?${params}`, {
    headers: pickBrowserHeaders(),
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok)
    throw Object.assign(new Error(`seznam http ${res.status}`), {
      status: res.status,
      blocked: res.status === 429 || res.status === 403,
    });
  const { results, more } = parseSeznam(await res.text());
  if (!results.length)
    throw Object.assign(new Error("seznam returned no results"), {
      blocked: true,
    });
  return assemble(query, results, more, extras);
}
