import {
  assemble,
  decode,
  favicon,
  HEADERS,
  host,
  offTopic,
  startExtras,
  strongOnly,
  TIME,
  text,
} from "./extras.js";

export const realUrl = (href) => {
  const raw = decode(href);
  if (!raw.includes("bing.com/ck/a")) return raw;
  const u = new URL(raw).searchParams.get("u") || "";
  if (!u.startsWith("a1")) return raw;
  const b64 = u.slice(2).replace(/-/g, "+").replace(/_/g, "/");
  try {
    return new TextDecoder().decode(
      Uint8Array.from(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)), (c) =>
        c.charCodeAt(0),
      ),
    );
  } catch {
    return raw;
  }
};

export const parseBing = (html) => {
  const blocks = html.split(/<li class="b_algo"/).slice(1);
  const results = [];
  for (const raw of blocks) {
    const block = raw.split(/<li class="b_(?:pag|ans|msg)/)[0];
    const h2 = block.match(
      /<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/,
    );
    if (!h2) continue;
    const url = realUrl(h2[1]);
    if (!/^https?:\/\//.test(url)) continue;
    const h = host(url);
    const caption =
      block.match(/<p class="b_lineclamp[^"]*"[^>]*>([\s\S]*?)<\/p>/)?.[1] ||
      "";
    const age = text(
      caption.match(/<span class="news_dt">([\s\S]*?)<\/span>/)?.[1] || "",
    );
    const body = caption
      .replace(
        /<span class="news_dt">[\s\S]*?<\/span>(?:&nbsp;)?(?:&#0183;)?(?:&#32;)?/,
        "",
      )
      .replace(/<a class="b_algoReadMore"[\s\S]*?<\/a>/, "");
    const site =
      text(block.match(/<div class="tptt">([\s\S]*?)<\/div>/)?.[1] || "") || h;
    const icon = block.match(
      /data-src="(\/\/th\.bing\.com\/th\/id\/ODLS[^"]+)"/,
    )?.[1];
    const description = strongOnly(body);
    results.push({
      title: text(h2[2]) || h,
      url,
      description,
      snippet: description,
      age: age || null,
      meta_url: {
        hostname: h,
        favicon: icon ? `https:${decode(icon)}` : favicon(h),
      },
      profile: { name: site, img: null },
      thumbnail: null,
      deep_results: null,
      cluster: null,
    });
  }
  return {
    results,
    more: /class="sb_pagN|title="Next page"/.test(html),
  };
};

export default async function searchBing(
  query,
  page = 0,
  { safe, time, region } = {},
) {
  const params = new URLSearchParams({ q: query, setlang: "en" });
  params.set("cc", region && region !== "all" ? region.toUpperCase() : "US");
  if (page > 0) params.set("first", String(page * 10 + 1));
  params.set(
    "adlt",
    safe === "strict" ? "strict" : safe === "off" ? "off" : "moderate",
  );
  if (TIME[time]) {
    const day = Math.floor(Date.now() / 864e5);
    params.set("filters", `ex1:"ez5_${day - TIME[time]}_${day}"`);
  }
  const extras = page === 0 ? startExtras(query, params.get("cc")) : null;
  const res = await fetch(`https://www.bing.com/search?${params}`, {
    headers: HEADERS,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok)
    throw Object.assign(new Error(`bing http ${res.status}`), {
      status: res.status,
      blocked: res.status === 429 || res.status === 403,
    });
  const { results, more } = parseBing(await res.text());
  if (offTopic(query, results))
    throw Object.assign(new Error("bing served unrelated results"), {
      blocked: true,
    });
  return assemble(query, results, more, extras);
}
