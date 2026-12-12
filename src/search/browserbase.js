import { emptyResults } from "./shape.js";

export default async function searchBrowserbase(query, page = 0) {
  if (page > 0)
    return { more_results_available: false, results: emptyResults() };
  const res = await fetch("https://browserbase-demo.com/api/search", {
    method: "POST",
    headers: {
      accept: "*/*",
      "content-type": "application/json",
      referer: "https://browserbase-demo.com/",
    },
    body: JSON.stringify({ query, numResults: 20 }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok)
    throw Object.assign(new Error(`browserbase http ${res.status}`), {
      blocked: res.status === 429,
    });
  const items = (await res.json()).results || [];
  return {
    more_results_available: false,
    results: {
      ...emptyResults(),
      web: {
        results: items
          .filter((r) => /^https?:\/\//.test(r.url || ""))
          .map((r) => {
            let host = "";
            try {
              host = new URL(r.url).hostname.replace(/^www\./, "");
            } catch {}
            return {
              title: r.title || host,
              url: r.url,
              snippet: "",
              description: "",
              age: r.publishedDate?.slice(0, 10) || null,
              meta_url: host
                ? {
                    hostname: host,
                    favicon: `https://icons.duckduckgo.com/ip3/${host}.ico`,
                  }
                : null,
              profile: host ? { name: host, img: null } : null,
              thumbnail: null,
              deep_results: null,
              cluster: null,
            };
          }),
      },
    },
  };
}
