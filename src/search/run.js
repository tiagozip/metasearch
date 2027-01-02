import { parseQuery } from "../query.js";
import searchBing from "./bing.js";
import searchBrowserbase from "./browserbase.js";
import searchDdg from "./ddg.js";
import { siteOf } from "./domain.js";
import searchExa from "./exa.js";
import searchImages, { IMG_LAYOUTS, IMG_SIZES } from "./images.js";
import searchKagiWeb from "./kagi.js";
import searchMixed from "./mixed.js";
import searchMojeek from "./mojeek.js";
import searchNaver from "./naver.js";
import searchNews from "./news.js";
import searchSeznam from "./seznam.js";
import { emptyResults } from "./shape.js";
import searchStartpage from "./startpage.js";
import searchWiby from "./wiby.js";
import { enrichEntity, warmEntity, wikiFile } from "./wiki.js";

function firstWeb(data) {
  const web = data?.results?.web?.results || [];
  const r = web.find((x) => x?.url && x?.title);
  if (!r) return;
  return {
    title: r.title,
    url: r.url,
    snippet: r.description || r.snippet || "",
  };
}

const hasAnything = (data, tab) => {
  const r = data?.results;
  if (!r) return false;
  if (tab === "images" || tab === "news") return Boolean(r.length);
  return Boolean(
    r.web?.results?.length ||
      r.news?.results?.length ||
      r.videos?.results?.length ||
      r.infobox?.results?.length ||
      r.discussions?.results?.length ||
      r.rich?.length,
  );
};

export async function runSearch({
  query,
  type = "web",
  page = 0,
  engines = ["brave"],
  lens,
  db,
  clearance,
  relaySecret,
  interactive = false,
  safe,
  time,
  region,
  size,
  layout,
  defer,
  split = false,
  patience = split ? 40 : 600,
} = {}) {
  const filters = {
    safe: ["off", "moderate", "strict"].includes(safe) ? safe : undefined,
    time: ["pd", "pw", "pm", "py"].includes(time) ? time : undefined,
    region: /^[a-z]{2}$/.test(region || "") ? region : undefined,
  };
  const parsed = parseQuery(query, { lens });
  if (parsed.redirectUrl) {
    return { query, type, page, redirect: parsed.redirectUrl, parsed };
  }

  const tab = parsed.tab || type || "web";
  const q = parsed.engineQuery || parsed.query || "";
  const webTab = tab !== "images" && tab !== "news" && tab !== "maps";
  const order = engines.filter(
    (e, i, a) => a.indexOf(e) === i && (webTab || e === "brave"),
  );
  if (!order.length) order.push("brave");
  const attempts = order.length > 1 ? 1 : 2;

  const t0 = Date.now();
  const warm = page === 0 && tab === "web" && q ? warmEntity(q) : null;
  let data;
  let used = order[0];
  const errors = [];
  let powRequired = false;
  for (const eng of order) {
    try {
      let attempt;
      if (tab === "images")
        attempt = await searchImages(q, page, {
          attempts,
          clearance,
          safe: filters.safe,
          region: filters.region,
          size: IMG_SIZES.includes(size) ? size : undefined,
          layout: IMG_LAYOUTS.includes(layout) ? layout : undefined,
        });
      else if (tab === "news")
        attempt = await searchNews(q, page, {
          attempts,
          clearance,
          ...filters,
        });
      else if (eng === "kagi") attempt = await searchKagiWeb(q, page, db);
      else if (eng === "exa") attempt = await searchExa(q, page, relaySecret);
      else if (eng === "bing") attempt = await searchBing(q, page, filters);
      else if (eng === "duckduckgo")
        attempt = await searchDdg(q, page, filters);
      else if (eng === "seznam") attempt = await searchSeznam(q, page);
      else if (eng === "naver") attempt = await searchNaver(q, page);
      else if (eng === "wiby") attempt = await searchWiby(q, page);
      else if (eng === "startpage")
        attempt = await searchStartpage(q, page, db);
      else if (eng === "mojeek")
        attempt = await searchMojeek(q, page, filters, db);
      else if (eng === "browserbase")
        attempt = await searchBrowserbase(q, page);
      else
        attempt = await searchMixed(q, page, {
          attempts,
          clearance,
          ...filters,
        });
      const ok = hasAnything(attempt, tab);
      if (ok || !data) {
        data = attempt;
        used = eng;
      }
      if (ok) break;
    } catch (e) {
      errors.push({ engine: eng, error: e });
      if (interactive && e?.pow && !data) {
        powRequired = e.pow === true ? "brave" : e.pow;
        break;
      }
    }
  }
  const failed = !data;
  if (!data) data = { more_results_available: false, results: emptyResults() };
  const took = Date.now() - t0;

  const web = data?.results?.web?.results;
  if (Array.isArray(web)) {
    data.results.web.results = web.map((r) => ({
      ...r,
      snippet: r.snippet || r.description || "",
      description: r.description || r.snippet || "",
    }));
  }

  const lead = page === 0 && tab === "web" ? web?.[0] : null;
  const t1 = Date.now();
  const enriching = Promise.all([
    page === 0 && data?.results?.infobox
      ? enrichEntity(data.results.infobox, warm)
      : null,
    lead
      ? wikiFile(lead)
          .then((file) => {
            if (file) data.results.file = file;
          })
          .catch(() => {})
      : null,
  ]);
  let settled = false;
  enriching.then(
    () => {
      settled = true;
    },
    () => {
      settled = true;
    },
  );
  defer?.(enriching.catch(() => {}));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await Promise.race([enriching, wait(patience)]);
  const box = data?.results?.infobox?.results?.[0];
  let late;
  if (split && box && !settled) {
    box.pending = true;
    late = Promise.race([enriching.catch(() => {}), wait(4000)]).then(() => ({
      extract: box.extract,
      facts: box.facts,
      site: box.site,
      sidebar: box.sidebar,
    }));
  }

  const enrich = Date.now() - t1;
  const ranked = data?.results?.web?.results;
  if (page === 0 && Array.isArray(ranked) && ranked.length) {
    const domain = (u) => {
      try {
        return new URL(u).hostname.replace(/^www\./, "");
      } catch {
        return "";
      }
    };
    const host = (r) =>
      (r.meta_url?.hostname || domain(r.url)).replace(/^www\./, "");
    const depth = (r) =>
      r.display_url
        ? r.display_url.split(" › ").slice(1).join("/").length
        : URL.canParse(r.url)
          ? new URL(r.url).pathname.length - 1
          : 0;
    const site = domain(data.results.infobox?.results?.[0]?.site || "");
    let official = -1;
    if (site)
      for (let i = 0; i < Math.min(20, ranked.length); i++) {
        if (host(ranked[i]) !== site) continue;
        if (official < 0 || depth(ranked[i]) < depth(ranked[official]))
          official = i;
      }
    if (official > 0) ranked.unshift(...ranked.splice(official, 1));
    const seen = {};
    const head = [];
    const tail = [];
    for (const r of ranked) {
      const d = siteOf(host(r));
      seen[d] = (seen[d] || 0) + 1;
      (seen[d] > 2 && head.length < 10 ? tail : head).push(r);
    }
    data.results.web.results = [...head, ...tail];
  }

  const first_result = parsed.firstResult ? firstWeb(data) : undefined;
  const outType = tab === "videos" ? "web" : tab;

  return {
    query: parsed.query,
    type: outType,
    page,
    engine: used,
    took,
    timing: { engine: took, enrich },
    late,
    ...(used !== order[0]
      ? {
          fallback_from: order[0],
          fallback_reason: errors.find((e) => e.engine === order[0])?.error
            ?.blocked
            ? "is rate limited"
            : "didn't answer",
        }
      : {}),
    ...(powRequired ? { pow_required: powRequired } : {}),
    ...(failed
      ? {
          search_error: errors
            .map((e) => `${e.engine}: ${String(e.error?.message || e.error)}`)
            .join("; "),
        }
      : {}),
    parsed,
    ...(first_result ? { first_result } : {}),
    ...data,
  };
}
