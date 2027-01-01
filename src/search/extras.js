import { decodeEntities } from "../entities.js";
import { emptyResults } from "./shape.js";

export const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0";
export const HEADERS = {
  "User-Agent": UA,
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.5",
  "sec-fetch-dest": "document",
  "sec-fetch-mode": "navigate",
  "sec-fetch-site": "none",
  "sec-fetch-user": "?1",
  "upgrade-insecure-requests": "1",
};

const BROWSER_PROFILES = [
  {
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0",
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "accept-language": "en-US,en;q=0.5",
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
    "sec-fetch-user": "?1",
    "upgrade-insecure-requests": "1",
  },
  {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:147.0) Gecko/20100101 Firefox/147.0",
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "accept-language": "en-US,en;q=0.5",
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
    "sec-fetch-user": "?1",
    "upgrade-insecure-requests": "1",
  },
  {
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Safari/605.1.15",
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "accept-language": "en-US,en;q=0.9",
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
  },
  {
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36",
    accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
    "accept-language": "en-US,en;q=0.9",
    "sec-ch-ua":
      '"Chromium";v="136", "Google Chrome";v="136", "Not.A/Brand";v="99"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"macOS"',
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
    "sec-fetch-user": "?1",
    "upgrade-insecure-requests": "1",
  },
  {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36",
    accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
    "accept-language": "en-US,en;q=0.9",
    "sec-ch-ua":
      '"Chromium";v="136", "Google Chrome";v="136", "Not.A/Brand";v="99"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
    "sec-fetch-user": "?1",
    "upgrade-insecure-requests": "1",
  },
  {
    "User-Agent":
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1",
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "accept-language": "en-US,en;q=0.9",
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
  },
];

export const pickBrowserHeaders = (extra = {}) => ({
  ...BROWSER_PROFILES[Math.floor(Math.random() * BROWSER_PROFILES.length)],
  ...extra,
});
const WIKI_UA = "metasearch/1.0 (https://search.tiago.zip)";
const EXTRA_MS = 3500;
const FORUMS =
  /(^|\.)(reddit\.com|stackoverflow\.com|stackexchange\.com|superuser\.com|serverfault\.com|askubuntu\.com|quora\.com|news\.ycombinator\.com|lemmy\.world)$/;
export const TIME = { pd: 1, pw: 7, pm: 30, py: 365 };

export const decode = decodeEntities;

export const escapeHtml = (s) =>
  s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );

export const text = (html = "") =>
  decode(html.replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();

export const strongOnly = (html = "") =>
  html
    .split(/(<\/?strong>)/i)
    .map((part) =>
      /^<\/?strong>$/i.test(part)
        ? part.toLowerCase()
        : escapeHtml(decode(part.replace(/<[^>]*>/g, ""))),
    )
    .join("")
    .replace(/\s+/g, " ")
    .trim();

export const host = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

export const favicon = (h) => `https://icons.duckduckgo.com/ip3/${h}.ico`;

export const withTimeout = (promise) =>
  Promise.race([
    promise,
    new Promise((r) => setTimeout(() => r(null), EXTRA_MS)),
  ]).catch(() => null);

const norm = (s) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z0-9]+/g, "");

const covers = (title, query) => {
  const t = norm(title);
  const q = norm(query);
  return Boolean(t) && q.includes(t) && t.length >= q.length * 0.6;
};

const wikiJson = (url) =>
  fetch(url, {
    headers: { "User-Agent": WIKI_UA },
    signal: AbortSignal.timeout(EXTRA_MS),
  }).then((r) => (r.ok ? r.json() : null));

const wikiSummary = (title) =>
  wikiJson(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replaceAll(" ", "_"))}`,
  ).then((s) => (s?.type === "standard" ? s : null));

const cleanCell = (html) => {
  const links = [];
  return html
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<sup[\s\S]*?<\/sup>/g, "")
    .replace(
      /<a [^>]*href="(\/wiki\/[^"#]+)[^"]*"[^>]*>([\s\S]*?)<\/a>/g,
      (_, href, label) => {
        const t = text(label);
        if (!t) return "";
        links.push(
          `<a href='https://en.wikipedia.org${href}'>${escapeHtml(t)}</a>`,
        );
        return `@@link${links.length - 1}@@`;
      },
    )
    .split(/<li[^>]*>|<br\s*\/?>/)
    .map((part) =>
      escapeHtml(text(part)).replace(/@@link(\d+)@@/g, (_, i) => links[i]),
    )
    .filter(Boolean)
    .join("<br>");
};

export const infoboxRows = (html) => {
  const table = html.match(/<table class="infobox[\s\S]*?<\/table>/)?.[0];
  if (!table) return [];
  const rows = [];
  for (const [, row] of table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const header = row.match(
      /<th[^>]*class="infobox-header[^"]*"[^>]*>([\s\S]*?)<\/th>/,
    );
    if (header) {
      const label = text(header[1]);
      if (label)
        rows.push([`<span><strong>${escapeHtml(label)}</strong></span>`, null]);
      continue;
    }
    const label = row.match(
      /<th[^>]*class="infobox-label[^"]*"[^>]*>([\s\S]*?)<\/th>/,
    );
    const data = row.match(
      /<td[^>]*class="infobox-data[^"]*"[^>]*>([\s\S]*?)<\/td>/,
    );
    if (!label || !data) continue;
    const value = cleanCell(data[1]);
    if (value) rows.push([text(label[1]), value]);
  }
  while (rows.length && rows.at(-1)[1] === null) rows.pop();
  return rows;
};

const buildInfobox = async (query, web) => {
  const wikiHit = web
    .slice(0, 6)
    .map(
      (r) => r.url.match(/^https:\/\/en\.wikipedia\.org\/wiki\/([^?#]+)/)?.[1],
    )
    .find(Boolean);
  const hit = wikiHit ? await wikiSummary(decodeURIComponent(wikiHit)) : null;
  const summary =
    hit && covers(hit.title, query)
      ? hit
      : await wikiSummary(query).then((s) =>
          s && covers(s.title, query) ? s : null,
        );
  if (!summary) return null;
  const parsed = await wikiJson(
    `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(summary.title)}&prop=text&section=0&format=json&formatversion=2&redirects=1&disableeditsection=1&disablelimitreport=1`,
  ).catch(() => null);
  const url =
    summary.content_urls?.desktop?.page ||
    `https://en.wikipedia.org/wiki/${encodeURIComponent(summary.title)}`;
  const image = summary.originalimage?.source || summary.thumbnail?.source;
  return {
    type: "infobox",
    title: summary.title,
    description: summary.description || "",
    long_desc: summary.extract || "",
    url,
    images: image
      ? [
          {
            src: summary.thumbnail?.source || image,
            original: image,
            alt: summary.title,
            logo: false,
          },
        ]
      : [],
    attributes: parsed?.parse?.text ? infoboxRows(parsed.parse.text) : [],
    profiles: [
      {
        name: "Wikipedia",
        long_name: "en.wikipedia.org",
        url,
        img: favicon("en.wikipedia.org"),
      },
    ],
    ratings: [],
  };
};

export const parseYouTube = (html) => {
  const raw = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/)?.[1];
  if (!raw) return [];
  const out = [];
  const walk = (node) => {
    if (out.length >= 8 || !node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const n of node) walk(n);
      return;
    }
    const v = node.videoRenderer;
    if (v?.videoId) {
      const id = v.videoId;
      const thumb = {
        src: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        original: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      };
      out.push({
        title: (v.title?.runs || []).map((r) => r.text).join(""),
        url: `https://www.youtube.com/watch?v=${id}`,
        age: v.publishedTimeText?.simpleText?.replace(/^Streamed /, "") || null,
        meta_url: {
          hostname: "www.youtube.com",
          favicon: favicon("youtube.com"),
        },
        profile: { name: "YouTube" },
        thumbnail: thumb,
        video: {
          duration: v.lengthText?.simpleText || null,
          creator: v.ownerText?.runs?.[0]?.text || null,
          thumbnail: thumb,
        },
      });
      return;
    }
    for (const value of Object.values(node)) walk(value);
  };
  try {
    walk(JSON.parse(raw));
  } catch {
    return [];
  }
  return out.filter((v) => v.title);
};

const relAge = (date) => {
  const mins = Math.round((Date.now() - date.getTime()) / 60000);
  if (Number.isNaN(mins)) return null;
  if (mins < 2) return "1 minute ago";
  if (mins < 60) return `${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
};

export const parseNewsRss = (xml) =>
  [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
    .map(([, item]) => {
      const tag = (name) =>
        decode(
          item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1] || "",
        );
      const link = tag("link");
      let url = link;
      try {
        url = new URL(link).searchParams.get("url") || link;
      } catch {}
      const date = new Date(tag("pubDate"));
      const h = host(url);
      const image = tag("News:Image");
      return {
        title: text(tag("title")),
        url,
        description: text(tag("description")),
        age: relAge(date),
        published: date.getTime(),
        meta_url: { hostname: h, favicon: favicon(h) },
        profile: { name: text(tag("News:Source")) || h, img: favicon(h) },
        thumbnail: image
          ? { src: `${image.replace(/^http:/, "https:")}&w=300&h=200&c=14` }
          : null,
      };
    })
    .filter((n) => n.title && /^https?:\/\//.test(n.url));

const forumName = (r) => {
  const h = r.meta_url.hostname;
  const sub = r.url.match(/reddit\.com\/(r\/[^/]+)/)?.[1];
  return sub || h;
};

const STOP = new Set([
  "the",
  "and",
  "for",
  "how",
  "what",
  "who",
  "why",
  "with",
  "from",
  "are",
  "was",
  "you",
  "your",
  "can",
  "does",
  "into",
  "about",
  "this",
  "that",
  "vs",
]);

export const offTopic = (query, results) => {
  const words = query
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => (w.length >= 3 || /^\d+$/.test(w)) && !STOP.has(w));
  if (!words.length || results.length < 3) return false;
  const coverage =
    results.reduce((sum, r) => {
      const hay = `${r.title} ${text(r.description)} ${r.url}`
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "");
      return sum + words.filter((w) => hay.includes(w)).length / words.length;
    }, 0) / results.length;
  return coverage < 0.5;
};

export const startExtras = (query, cc = "US") => ({
  youtube: withTimeout(
    fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en&gl=US`,
      { headers: { ...HEADERS, Cookie: "CONSENT=YES+1; SOCS=CAI" } },
    ).then((r) => (r.ok ? r.text() : null)),
  ),
  news: withTimeout(
    fetch(
      `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=en&cc=${cc}`,
      { headers: HEADERS },
    ).then((r) => (r.ok ? r.text() : null)),
  ),
});

export const assemble = async (query, results, more, extras) => {
  const out = { ...emptyResults() };

  const forums = results.filter((r) => FORUMS.test(r.meta_url.hostname));
  const web =
    forums.length >= 2 && results.length - forums.length >= 5
      ? results.filter((r) => !forums.includes(r))
      : results;
  out.web = { results: web };
  if (web !== results)
    out.discussions = {
      results: forums.map((r) => ({
        title: r.title,
        url: r.url,
        age: r.age,
        data: { forum_name: forumName(r), question: text(r.description) },
      })),
    };

  if (extras) {
    const [infobox, ytHtml, rss] = await Promise.all([
      withTimeout(buildInfobox(query, results)),
      extras.youtube,
      extras.news,
    ]);
    if (infobox) out.infobox = { results: [infobox] };

    const wantsVideos =
      infobox ||
      results.some((r) => r.meta_url.hostname.endsWith("youtube.com")) ||
      /\b(video|trailer|song|music|tutorial|how to|live|official|album|lyrics|review)\b/i.test(
        query,
      );
    const videos = wantsVideos && ytHtml ? parseYouTube(ytHtml) : [];
    if (videos.length >= 2) out.videos = { results: videos };

    const week = Date.now() - 7 * 864e5;
    const news = rss ? parseNewsRss(rss).filter((n) => n.published > week) : [];
    if (news.length >= 3) out.news = { results: news.slice(0, 8) };
  }

  const mixed = web.map((_, index) => ({ type: "web", index, all: false }));
  if (out.news)
    mixed.splice(Math.min(1, mixed.length), 0, { type: "news", all: true });
  if (out.discussions)
    mixed.splice(Math.min(4, mixed.length), 0, {
      type: "discussions",
      all: true,
    });
  if (out.videos) mixed.push({ type: "videos", all: true });
  out.mixed = mixed;

  return { more_results_available: more, results: out };
};
