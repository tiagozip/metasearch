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

const cleanNaver = (html) =>
  html
    .replace(/<span[^>]*>새 창 열림<\/span>/g, "")
    .replace(/<(\/?)mark(?:\s[^>]*)?>/gi, "<$1strong>");

export const parseNaver = (html) => {
  const byUrl = new Map();
  const re =
    /<a[^>]*href="(https?:\/\/[^"]+)"[^>]*data-heatmap-target="\.link"[^>]*>([\s\S]*?)<\/a>/g;
  for (const [, rawUrl, inner] of html.matchAll(re)) {
    const url = decode(rawUrl);
    if (!/^https?:\/\//.test(url)) continue;
    const isTitle = /sds-comps-text-type-headline/.test(inner);
    const isBody = /sds-comps-text-type-body1/.test(inner);
    if (!isTitle && !isBody) continue;
    let entry = byUrl.get(url);
    if (!entry) {
      const h = host(url);
      entry = {
        title: "",
        url,
        description: "",
        snippet: "",
        age: null,
        meta_url: { hostname: h, favicon: favicon(h) },
        profile: { name: h, img: null },
        thumbnail: null,
        deep_results: null,
        cluster: null,
      };
      byUrl.set(url, entry);
    }
    if (isTitle && !entry.title) entry.title = text(cleanNaver(inner));
    if (isBody && !entry.description) {
      const desc = strongOnly(cleanNaver(inner));
      entry.description = desc;
      entry.snippet = desc;
    }
  }
  const results = [...byUrl.values()].filter((r) => r.title);
  return {
    results,
    more: false,
  };
};

export default async function searchNaver(query, page = 0) {
  if (page > 0) return assemble(query, [], false, null);
  const params = new URLSearchParams({ where: "web", query });
  const extras = page === 0 ? startExtras(query) : null;
  const res = await fetch(`https://search.naver.com/search.naver?${params}`, {
    headers: pickBrowserHeaders(),
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok)
    throw Object.assign(new Error(`naver http ${res.status}`), {
      status: res.status,
      blocked: res.status === 429 || res.status === 403,
    });
  const { results, more } = parseNaver(await res.text());
  if (!results.length)
    throw Object.assign(new Error("naver returned no results"), {
      blocked: true,
    });
  return assemble(query, results, more, extras);
}
