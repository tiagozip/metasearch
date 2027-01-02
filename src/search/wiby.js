import {
  assemble,
  favicon,
  host,
  pickBrowserHeaders,
  startExtras,
  strongOnly,
  text,
} from "./extras.js";

export const parseWiby = (items) => {
  if (!Array.isArray(items)) return { results: [], more: false };
  const results = [];
  for (const item of items) {
    const url = typeof item?.URL === "string" ? item.URL.trim() : "";
    if (!/^https?:\/\//.test(url)) continue;
    const h = host(url);
    const description = strongOnly(String(item.Snippet || ""));
    results.push({
      title: text(String(item.Title || "")) || h,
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
  return { results, more: results.length >= 12 };
};

export default async function searchWiby(query, page = 0) {
  const params = new URLSearchParams({ q: query });
  if (page > 0) params.set("p", String(page + 1));
  const extras = page === 0 ? startExtras(query) : null;
  const res = await fetch(`https://wiby.me/json/?${params}`, {
    headers: pickBrowserHeaders({ accept: "application/json,*/*" }),
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok)
    throw Object.assign(new Error(`wiby http ${res.status}`), {
      status: res.status,
      blocked: res.status === 429 || res.status === 403,
    });
  const data = await res.json().catch(() => null);
  const { results, more } = parseWiby(data);
  if (!results.length)
    throw Object.assign(new Error("wiby returned no results"), {
      blocked: false,
    });
  return assemble(query, results, more, extras);
}
