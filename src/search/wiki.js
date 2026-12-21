const UA = { "user-agent": "metasearch/1.0 (+https://search.tiago.zip/about)" };
const TIMEOUT_MS = 5000;

const FACTS = [
  ["P569", "Born"],
  ["P570", "Died"],
  ["P102", "Political party"],
  ["P26", "Spouse"],
  ["P1971", "Children"],
  ["P69", "Education"],
  ["P106", "Occupation"],
  ["P571", "Founded"],
  ["P112", "Founded by"],
  ["P159", "Headquarters"],
  ["P169", "CEO"],
  ["P36", "Capital"],
  ["P1082", "Population"],
];

const getJson = async (url) => {
  const res = await fetch(url, {
    headers: UA,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cf: { cacheTtl: 86400, cacheEverything: true },
  });
  if (!res.ok) throw new Error(`wiki ${res.status}`);
  return res.json();
};

export const fmtDate = (time, precision) => {
  const m = /^([+-]?)0*(\d+)-(\d\d)-(\d\d)/.exec(time || "");
  if (!m) return "";
  const year = Number(m[2]);
  const era = m[1] === "-" ? " BC" : "";
  if (precision === 7) {
    const century = Math.ceil(year / 100);
    const teen = century % 100 > 10 && century % 100 < 14;
    const suffix = (!teen && ["", "st", "nd", "rd"][century % 10]) || "th";
    return `${century}${suffix} century${era}`;
  }
  if (precision < 7) return "";
  if (precision === 8) return `${Math.floor(year / 10) * 10}s${era}`;
  if (precision === 9) return `${year}${era}`;
  const d = new Date(0);
  d.setUTCFullYear(year, Number(m[3]) - 1, Number(m[4]));
  const date = d.toLocaleDateString("en-GB", {
    day: precision >= 11 ? "numeric" : undefined,
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return `${date}${era}`;
};

const yearsBetween = (a, b) => {
  const pa = /^[+-]?(\d+)-(\d\d)-(\d\d)/.exec(a || "");
  if (!pa) return null;
  const end = b ? new Date(b.replace(/^\+/, "")) : new Date();
  let age = end.getUTCFullYear() - +pa[1];
  const md = (end.getUTCMonth() + 1) * 100 + end.getUTCDate();
  if (md < +pa[2] * 100 + +pa[3]) age--;
  return age >= 0 && age < 130 ? age : null;
};

const compute = async (lang, rawTitle) => {
  const info = {};
  let complete = false;
  const title = encodeURIComponent(decodeURIComponent(rawTitle));
  try {
    const [summary, ent] = await Promise.all([
      getJson(
        `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${title}`,
      ),
      getJson(
        `https://www.wikidata.org/w/api.php?action=wbgetentities&sites=${lang}wiki&titles=${title}&normalize=1&redirects=yes&props=claims&format=json`,
      ),
    ]);
    if (summary.extract) info.extract = summary.extract;
    const claims =
      Object.values(ent.entities || {}).find((e) => e.claims)?.claims || {};
    if (claims.P625 || claims.P159 || claims.P452) info.sidebar = true;
    const best = (p) => {
      const all = (claims[p] || []).filter((c) => c.mainsnak?.datavalue);
      const pref = all.filter((c) => c.rank === "preferred");
      const live = (pref.length ? pref : all).filter(
        (c) => c.rank !== "deprecated",
      );
      const current = live.filter((c) => !c.qualifiers?.P582);
      const start = (c) =>
        c.qualifiers?.P580?.[0]?.datavalue?.value?.time?.replace(/^\+/, "") ||
        "";
      return (current.length ? current : live).sort((a, b) =>
        start(b).localeCompare(start(a)),
      );
    };

    const site = best("P856")[0]?.mainsnak.datavalue.value;
    if (typeof site === "string") info.site = site;

    const ids = new Set();
    const picked = [];
    for (const [p, label] of FACTS) {
      const list = best(p).slice(0, { P106: 2, P102: 1, P26: 1 }[p] || 3);
      if (!list.length) continue;
      picked.push([p, label, list]);
      for (const c of list) {
        const v = c.mainsnak.datavalue.value;
        if (v?.id) ids.add(v.id);
        const place = c.qualifiers?.P276?.[0]?.datavalue?.value?.id;
        if (place) ids.add(place);
      }
    }
    const birthPlace = best("P19")[0]?.mainsnak.datavalue.value.id;
    if (birthPlace) ids.add(birthPlace);

    const labels = {};
    if (ids.size) {
      const lab = await getJson(
        `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${[...ids].slice(0, 50).join("|")}&props=labels&languages=${lang}|en&format=json`,
      );
      for (const [id, e] of Object.entries(lab.entities || {}))
        labels[id] = e.labels?.[lang]?.value || e.labels?.en?.value;
    }

    const born = best("P569")[0]?.mainsnak.datavalue.value;
    const died = best("P570")[0]?.mainsnak.datavalue.value;
    const facts = [];
    for (const [p, label, list] of picked) {
      const values = list
        .map((c) => {
          const v = c.mainsnak.datavalue.value;
          if (v?.id) return labels[v.id];
          if (v?.time) return fmtDate(v.time, v.precision);
          if (v?.amount) return Number(v.amount).toLocaleString("en-US");
          return typeof v === "string" ? v : "";
        })
        .filter(Boolean);
      if (!values.length) continue;
      const lower = /^[a-z]/.test(values[0]);
      let value = new Intl.ListFormat("en", { type: "conjunction" }).format(
        lower
          ? values.map((v, i) => (i ? v : v[0].toUpperCase() + v.slice(1)))
          : values,
      );
      if (value.length > 60 && values.length > 1) value = values[0];
      if (p === "P569" && birthPlace && labels[birthPlace])
        value += ` in ${labels[birthPlace]}`;
      facts.push([label, value]);
      if (p === "P569" && !died) {
        const age = yearsBetween(born?.time);
        if (age !== null) facts.push(["Age", `${age} years`]);
      }
    }
    if (facts.length) info.facts = facts;
    complete = true;
  } catch {}
  return { info, complete };
};

const memo = new Map();
const key = (lang, title) =>
  `${lang}:${decodeURIComponent(title).replaceAll(" ", "_")}`;
const cacheUrl = (k) =>
  `https://wiki-cache.metasearch.internal/v1/${encodeURIComponent(k)}`;
const remember = (k, { info, complete }) => {
  if (memo.size > 500) memo.clear();
  if (complete && (info.facts || info.extract)) {
    memo.set(k, info);
    globalThis.caches?.default
      ?.put(
        cacheUrl(k),
        new Response(JSON.stringify(info), {
          headers: { "cache-control": "public, max-age=86400" },
        }),
      )
      .catch(() => {});
  }
  return info;
};
const recall = async (k) => {
  if (memo.has(k)) return memo.get(k);
  const hit = await globalThis.caches?.default
    ?.match(cacheUrl(k))
    .catch(() => null);
  if (!hit) return null;
  const info = await hit.json().catch(() => null);
  if (info) memo.set(k, info);
  return info;
};

export function warmEntity(query, lang = "en") {
  const q = query.trim();
  if (!q || q.length > 120) return null;
  return getJson(
    `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=1&srprop=&srinfo=&format=json&formatversion=2`,
  )
    .then(async (s) => {
      const found = s.query?.search?.[0]?.title;
      if (!found) return null;
      const title = encodeURIComponent(found.replaceAll(" ", "_"));
      const k = key(lang, title);
      const known = await recall(k);
      if (known) return { k, info: Promise.resolve(known) };
      return {
        k,
        info: compute(lang, title).then((found) => remember(k, found)),
      };
    })
    .catch(() => null);
}

export async function enrichEntity(infobox, warm) {
  const info = infobox?.results?.[0];
  const m = /^https?:\/\/([a-z-]+)\.wikipedia\.org\/wiki\/([^?#]+)/.exec(
    info?.url || "",
  );
  if (!m) return;
  const [, lang, title] = m;
  const k = key(lang, title);
  const known = await recall(k);
  if (known) return Object.assign(info, known);
  const w = await warm;
  const found =
    w?.k === k ? await w.info : remember(k, await compute(lang, title));
  Object.assign(info, found);
}

const FILE_EXT = /\.(?:svg|png|jpe?g|gif|webp|tiff?)$/i;

export async function wikiFile(result) {
  const host = result?.meta_url?.hostname || "";
  if (
    !/^(?:[a-z-]+\.(?:m\.)?wikipedia\.org|commons\.(?:m\.)?wikimedia\.org)$/.test(
      host,
    )
  )
    return null;
  const fromTitle = /^File:(.+?)(?: [-–|] .*)?$/.exec(result.title || "")?.[1];
  const fromPath = /File:([^›]+)$/.exec(result.display_url || "")?.[1]?.trim();
  const name = [fromTitle, fromPath?.replaceAll("_", " ")].find((n) =>
    FILE_EXT.test(n || ""),
  );
  if (!name) return null;
  const api = host.replace(".m.", ".");
  const res = await getJson(
    `https://${api}/w/api.php?action=query&titles=${encodeURIComponent(`File:${name}`)}&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1600&format=json&formatversion=2`,
  );
  const info = res.query?.pages?.[0]?.imageinfo?.[0];
  const clean = (u) => {
    try {
      const url = new URL(u);
      return /^(?:upload|thumb)\.wikimedia\.org$/.test(url.hostname)
        ? `${url.origin}${url.pathname}`
        : null;
    } catch {
      return null;
    }
  };
  const url = clean(info?.url);
  if (!url) return null;
  return {
    name,
    url,
    thumb: clean(info.thumburl) || url,
    mime: info.mime,
    width: info.width,
    height: info.height,
    size: info.size,
  };
}
