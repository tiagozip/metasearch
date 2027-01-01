import braveFetch from "./braveFetch.js";

const MAX_ITEMS = 10;
const BACKUP_AFTER_MS = 600;
const BUDGET_MS = 1600;
const WIKI_UA = "metasearch/1.0 (https://search.tiago.zip)";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const shapeSuggestions = (data) => {
  const list = Array.isArray(data?.[1]) ? data[1] : [];
  const out = [];
  for (const item of list) {
    if (out.length >= MAX_ITEMS) break;
    if (typeof item === "string") out.push({ query: item });
    if (typeof item?.q !== "string") continue;
    if (!item.is_entity) {
      out.push({ query: item.q });
      continue;
    }
    out.push({
      query: item.q,
      entity: true,
      ...(item.name ? { name: String(item.name) } : {}),
      ...(item.desc ? { desc: String(item.desc) } : {}),
      ...(item.category ? { category: String(item.category) } : {}),
      ...(typeof item.img === "string" && item.img.startsWith("https://")
        ? { img: item.img }
        : {}),
    });
  }
  return out;
};

const fromBrave = async (q) => {
  const resp = await braveFetch(
    `https://search.brave.com/api/suggest?q=${encodeURIComponent(q)}&rich=true`,
    {
      attempts: 1,
      headers: {
        accept: "*/*",
        referer: "https://search.brave.com/",
        "sec-fetch-dest": "empty",
        "sec-fetch-mode": "cors",
        "sec-fetch-site": "same-origin",
      },
    },
  );
  return resp.ok ? shapeSuggestions(await resp.json()) : [];
};

const fromDdg = async (q) => {
  const res = await fetch(
    `https://duckduckgo.com/ac/?q=${encodeURIComponent(q)}&type=list`,
    {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0",
        accept: "application/json,*/*",
        referer: "https://duckduckgo.com/",
      },
      signal: AbortSignal.timeout(BUDGET_MS),
    },
  );
  return res.ok ? shapeSuggestions(await res.json()) : [];
};

const fromWikipedia = async (q) => {
  const ddg = await fromDdg(q).catch(() => []);
  if (ddg.length) return ddg;
  const params = new URLSearchParams({
    action: "opensearch",
    format: "json",
    limit: "8",
    search: q,
  });
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, {
    headers: { "User-Agent": WIKI_UA },
    signal: AbortSignal.timeout(BUDGET_MS),
  });
  if (!res.ok) return [];
  return shapeSuggestions(await res.json()).map(({ query }) => ({
    query: query.replace(/ \([^)]*\)$/, "").toLowerCase(),
  }));
};

export const suggest = async (
  q,
  { primary = fromBrave, backup = fromWikipedia } = {},
) => {
  const settle = (promise) => promise.catch(() => []);
  const first = settle(primary(q));
  const second = Promise.race([
    first.then((list) => !list.length),
    wait(BACKUP_AFTER_MS).then(() => true),
  ]).then((needed) => (needed ? settle(backup(q)) : []));
  const best = first.then((list) => (list.length ? list : second));
  const found = await Promise.race([best, wait(BUDGET_MS)]);
  const list = found || (await Promise.race([second, wait(BUDGET_MS / 4)]));
  const seen = new Set();
  return (list || []).filter(
    ({ query }) => !seen.has(query) && seen.add(query),
  );
};

export const openSearch = (q, list) => [
  q,
  list.map((s) => s.query),
  list.map((s) => s.desc || ""),
  [],
];
