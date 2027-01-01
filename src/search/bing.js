import {
  assemble,
  decode,
  favicon,
  host,
  offTopic,
  pickBrowserHeaders,
  startExtras,
  strongOnly,
  TIME,
  text,
} from "./extras.js";

const ADLT_COOKIE = { strict: "STRICT", off: "OFF", moderate: "DEMOTE" };

const randomHex = (bytes = 16) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) =>
    b.toString(16).padStart(2, "0"),
  )
    .join("")
    .toUpperCase();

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

export const parseBingRss = (xml) => {
  const results = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const tag = (name) =>
      decode(
        item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1] || "",
      );
    const url = realUrl(tag("link").trim());
    if (!/^https?:\/\//.test(url)) continue;
    const h = host(url);
    const description = strongOnly(tag("description"));
    results.push({
      title: text(tag("title")) || h,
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
  return { results, more: results.length >= 8 };
};

export default async function searchBing(
  query,
  page = 0,
  { safe, time, region } = {},
) {
  const cc = region && region !== "all" ? region.toUpperCase() : "US";
  const adlt =
    safe === "strict" ? "strict" : safe === "off" ? "off" : "moderate";
  const params = new URLSearchParams({
    q: query,
    form: page > 0 ? "PERE" : "QBLH",
    setlang: "en",
    cc,
    adlt,
  });
  if (page > 0) params.set("first", String(page * 10 + 1));
  if (TIME[time]) {
    const day = Math.floor(Date.now() / 864e5);
    params.set("filters", `ex1:"ez5_${day - TIME[time]}_${day}"`);
  }
  const extras = page === 0 ? startExtras(query, cc) : null;
  let lastStatus = 0;
  let poisoned = false;

  for (let attempt = 0; attempt < 2; attempt++) {
    const cookie = `MUID=${randomHex()}; SRCHHPGUSR=SRCHLANG=en&ADLT=${ADLT_COOKIE[adlt]}&NRSLT=10; _EDGE_S=mkt=en-${cc.toLowerCase()}`;
    const res = await fetch(`https://www.bing.com/search?${params}`, {
      headers: pickBrowserHeaders({
        referer: "https://www.bing.com/",
        "sec-fetch-site": "same-origin",
        Cookie: cookie,
      }),
      signal: AbortSignal.timeout(6000),
    }).catch(() => null);
    lastStatus = res?.status || lastStatus;
    if (!res?.ok) continue;
    const { results, more } = parseBing(await res.text());
    if (!results.length) continue;
    if (offTopic(query, results)) {
      poisoned = true;
      continue;
    }
    return assemble(query, results, more, extras);
  }

  if (page === 0) {
    const rssParams = new URLSearchParams({
      q: query,
      format: "rss",
      setlang: "en",
      cc,
    });
    const res = await fetch(`https://www.bing.com/search?${rssParams}`, {
      headers: pickBrowserHeaders({
        accept: "application/rss+xml,application/xml;q=0.9,*/*;q=0.8",
      }),
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    if (res?.ok) {
      const { results, more } = parseBingRss(await res.text());
      if (results.length && !offTopic(query, results))
        return assemble(query, results, more, extras);
    }
  }

  if (poisoned)
    throw Object.assign(new Error("bing served unrelated results"), {
      blocked: true,
    });
  throw Object.assign(new Error(`bing http ${lastStatus}`), {
    status: lastStatus,
    blocked: lastStatus === 429 || lastStatus === 403 || lastStatus === 0,
  });
}
