import { parseQuery } from "../query.js";
import { mergeRuns, rebuildMixed } from "./aggregate.js";
import searchBrowserbase from "./browserbase.js";
import searchDdg from "./ddg.js";
import ddgAnswer from "./ddgAnswer.js";
import searchExa from "./exa.js";
import searchImages, { IMG_LAYOUTS, IMG_SIZES } from "./images.js";
import searchKagiWeb from "./kagi.js";
import searchMixed from "./mixed.js";
import searchNews from "./news.js";
import { emptyResults } from "./shape.js";
import searchStartpage from "./startpage.js";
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

const AGGREGATE_TIMEOUT_MS = 10000;

const withTimeout = (promise, ms) => {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("timed out")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

// Brave carries the non-web blocks (infobox, news, faq, ...) and the layout
// list, so it is the base when present; the merged web list replaces its own.
const combineRuns = (runs) => {
  const base = runs.find((r) => r.eng === "brave") || runs[0];
  const merged = mergeRuns(runs.map((r) => ({ engine: r.eng, data: r.data })));
  const results = { ...base.data.results };
  if (!results.infobox?.results?.length) {
    const other = runs.find((r) => r.data.results?.infobox?.results?.length);
    if (other) results.infobox = other.data.results.infobox;
  }
  results.web = { ...(base.data.results?.web || {}), results: merged };
  results.mixed = rebuildMixed(results.mixed, merged.length);
  return {
    ...base.data,
    more_results_available: runs.some((r) => r.data.more_results_available),
    results,
  };
};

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
  ddgRelay,
  interactive = false,
  safe,
  time,
  region,
  size,
  layout,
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
  // "all" as the first entry asks for every engine at once (web tab only);
  // any other list keeps the old try-in-order-and-fall-back behaviour.
  const aggregate = engines[0] === "all" && webTab;
  const order = engines.filter(
    (e, i, a) => e !== "all" && a.indexOf(e) === i && (webTab || e === "brave"),
  );
  if (!order.length) order.push("brave");
  const attempts = order.length > 1 ? 1 : 2;

  const t0 = Date.now();
  const warm = page === 0 && tab === "web" && q ? warmEntity(q) : null;
  const answer =
    aggregate && page === 0 && q
      ? ddgAnswer(parsed.query || q).catch(() => null)
      : null;
  let data;
  let used = order[0];
  const errors = [];
  let powRequired = false;
  let enginesUsed;
  const attemptOne = async (eng) => {
    let attempt;
    if (tab === "images")
      attempt = await searchImages(q, page, {
        attempts,
        clearance,
        safe: filters.safe,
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
    else if (eng === "duckduckgo") attempt = await searchDdg(q, page, ddgRelay);
    else if (eng === "startpage") attempt = await searchStartpage(q, page);
    else if (eng === "browserbase") attempt = await searchBrowserbase(q, page);
    else
      attempt = await searchMixed(q, page, {
        attempts,
        clearance,
        ...filters,
      });
    return attempt;
  };

  if (aggregate) {
    // only brave takes the safesearch, time and region filters; merging in
    // results from engines that ignore them would let unfiltered hits through
    const filtered =
      filters.time ||
      filters.region ||
      (filters.safe && filters.safe !== "moderate");
    const settled = await Promise.all(
      order
        .filter((e) => e !== "browserbase" && (e === "brave" || !filtered))
        .map((eng) =>
          withTimeout(attemptOne(eng), AGGREGATE_TIMEOUT_MS).then(
            (result) => ({ eng, result }),
            (error) => ({ eng, error }),
          ),
        ),
    );
    const runs = [];
    for (const { eng, result, error } of settled) {
      if (result && hasAnything(result, tab)) runs.push({ eng, data: result });
      else
        errors.push({
          engine: eng,
          error: error || new Error("returned no results"),
        });
    }
    if (!runs.length && order.includes("browserbase")) {
      try {
        const result = await withTimeout(
          attemptOne("browserbase"),
          AGGREGATE_TIMEOUT_MS,
        );
        if (hasAnything(result, tab))
          runs.push({ eng: "browserbase", data: result });
      } catch (error) {
        errors.push({ engine: "browserbase", error });
      }
    }
    if (runs.length) {
      data = combineRuns(runs);
      enginesUsed = runs.map((r) => r.eng);
      used = "all";
    } else if (interactive && errors.some((e) => e.error?.pow)) {
      powRequired = true;
    }
  } else {
    for (const eng of order) {
      try {
        const attempt = await attemptOne(eng);
        const ok = hasAnything(attempt, tab);
        if (ok || !data) {
          data = attempt;
          used = eng;
        }
        if (ok) break;
      } catch (e) {
        errors.push({ engine: eng, error: e });
        if (interactive && e?.pow && !data) {
          powRequired = true;
          break;
        }
      }
    }
  }

  let answerFrom;
  if (answer && data && !data.results?.infobox?.results?.length) {
    const box = await answer;
    if (box) {
      data.results.infobox = box;
      answerFrom = "duckduckgo";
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
  await Promise.race([
    Promise.all([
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
    ]),
    new Promise((r) => setTimeout(r, 1000)),
  ]);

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
    const depth = (r) => (r.meta_url?.path || "").length;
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
      const d = host(r).split(".").slice(-2).join(".");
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
    ...(enginesUsed
      ? {
          engines_used: enginesUsed,
          engines_failed: errors.map((e) => ({
            engine: e.engine,
            reason: e.error?.blocked
              ? "is rate limited"
              : String(e.error?.message || e.error),
          })),
        }
      : {}),
    ...(answerFrom ? { answer_from: answerFrom } : {}),
    ...(!aggregate && used !== order[0]
      ? {
          fallback_from: order[0],
          fallback_reason: errors.find((e) => e.engine === order[0])?.error
            ?.blocked
            ? "is rate limited"
            : "didn't answer",
        }
      : {}),
    ...(powRequired ? { pow_required: true } : {}),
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
