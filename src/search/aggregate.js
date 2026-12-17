// Merge web results from several engines into one ranked list, following
// SearXNG's ResultContainer (searx/results.py and searx/result_types/_base.py,
// read from the master branch, not from memory):
//
//   * two results are the same when template, netloc, path, query and
//     fragment match (MainResult.__hash__). Here the match is on host + path
//     + identifying query, see resultKey for why it is looser.
//   * each engine's results are numbered from 1; a merged result keeps every
//     position it was seen at (`positions`).
//   * score = product of the engine weights of every engine that returned it
//     x number of positions x sum(1 / position)   (calculate_score)
//   * merging keeps the longer title and the longer content, fills fields the
//     origin lacks (defaults_from), unions the engines and upgrades http to
//     https (merge_two_main_results).
//   * sort by score, descending; ties keep arrival order.
//
// Differences from SearXNG: engines are merged in a fixed order (brave first)
// instead of response order, so the "origin" entry is deterministic; and
// engine weights default to 1 like SearXNG's `weight` setting.

const WEIGHT = {};
const TRACKING = /^(utm_|fbclid$|gclid$|msclkid$|ref$|ref_src$|mc_)/i;

const unquote = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

const cloaked = (r) =>
  typeof r?.url === "string" && r.url.startsWith("/go/v1/");

// SearXNG hashes the real URL. Brave links are cloaked ("/go/v1/<token>"), so
// the only trace of the real address is display_url ("host › seg › seg");
// real links from the other engines are reduced to the same host + path
// segments form. www and tracking parameters are ignored, but a query string
// that identifies the page is kept, so it only matches a link carrying it.
export function resultKey(r) {
  if (typeof r?.url !== "string") return null;
  let host;
  let segs;
  let query = "";
  if (cloaked(r)) {
    const parts = String(r.display_url || "")
      .split("›")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length) return null;
    host = parts[0].replace(/^https?:\/\//, "");
    segs = parts.slice(1);
  } else {
    let u;
    try {
      u = new URL(r.url);
    } catch {
      return null;
    }
    host = u.hostname;
    segs = u.pathname.split("/").filter(Boolean);
    const kept = [...u.searchParams].filter(([k]) => !TRACKING.test(k));
    if (kept.length) query = `?${new URLSearchParams(kept)}`;
  }
  host = host.toLowerCase().replace(/^www\./, "");
  return `${host}/${segs.map((s) => unquote(s).toLowerCase()).join("/")}${query}`;
}

// Second chance when the URL keys disagree: the same host and the same
// title, seen by two different engines. Needed because Brave's breadcrumb for
// some sites is made of page titles ("docker engine › install") rather than
// of the real path segments.
function titleKey(r) {
  const host = resultKey(r)?.split("/")[0];
  const title = String(r.title || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
  return host && title.length >= 12 ? `${host}|${title}` : null;
}

export function calculateScore(engines, positions) {
  let weight = 1;
  for (const e of engines) weight *= WEIGHT[e] ?? 1;
  weight *= positions.length;
  return positions.reduce((sum, p) => sum + weight / p, 0);
}

const text = (r) => r.description || r.snippet || "";
const empty = (v) =>
  v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length);

function absorb(origin, other, engine) {
  if (other.title && other.title.length > (origin.result.title || "").length)
    origin.result.title = other.title;
  if (text(other).length > text(origin.result).length) {
    origin.result.description = text(other);
    origin.result.snippet = text(other);
    origin.html = engine === "brave";
  }
  for (const [k, v] of Object.entries(other)) {
    if (k !== "url" && empty(origin.result[k]) && !empty(v))
      origin.result[k] = v;
  }
  const url = origin.result.url;
  if (
    !cloaked(origin.result) &&
    /^http:/.test(url) &&
    /^https:/.test(other.url || "")
  )
    origin.result.url = `https:${url.slice(5)}`;
}

export function mergeRuns(runs) {
  const byKey = new Map();
  const byTitle = new Map();
  const entries = [];
  for (const { engine, data } of runs) {
    const web = data?.results?.web?.results || [];
    let position = 0;
    for (const r of web) {
      if (!r?.url) continue;
      position++;
      const key = resultKey(r);
      const tkey = titleKey(r);
      let hit = key ? byKey.get(key) : null;
      if (!hit && tkey) {
        const alt = byTitle.get(tkey);
        if (alt && !alt.engines.includes(engine)) hit = alt;
      }
      // A cloaked brave key is lossy (breadcrumbs, no query), so two results
      // of the same engine are never merged on it.
      const lossy = cloaked(r) || (hit && cloaked(hit.result));
      if (!hit || (hit.engines.includes(engine) && lossy)) {
        const entry = {
          result: { ...r },
          engines: [engine],
          positions: [position],
          html: engine === "brave",
          order: entries.length,
        };
        entries.push(entry);
        if (key && !hit) byKey.set(key, entry);
        if (tkey && !byTitle.has(tkey)) byTitle.set(tkey, entry);
        continue;
      }
      if (!hit.engines.includes(engine)) hit.engines.push(engine);
      hit.positions.push(position);
      absorb(hit, r, engine);
    }
  }
  for (const e of entries) e.score = calculateScore(e.engines, e.positions);
  entries.sort((a, b) => b.score - a.score || a.order - b.order);
  return entries.map(({ result, engines, html, score }) => ({
    ...result,
    engines,
    desc_html: html,
    score,
  }));
}

// Brave's "mixed" list says where web/news/faq blocks go. The web slots are
// consumed one by one, so after merging it must hold exactly as many.
export function rebuildMixed(mixed, webCount) {
  if (!Array.isArray(mixed) || !mixed.length) return [];
  const slots = mixed.filter((m) => m?.type === "web").length;
  if (slots >= webCount) return mixed;
  return [
    ...mixed,
    ...Array.from({ length: webCount - slots }, () => ({ type: "web" })),
  ];
}
