// DuckDuckGo's official Instant Answer API. It is free and needs no key, but
// it never returns a list of web results: only an entity summary (title,
// abstract, source link, and the key/value facts shown in a Wikipedia
// infobox). That makes it a source of infobox data, not a search engine.

const ENDPOINT = "https://api.duckduckgo.com/";
const TIMEOUT_MS = 4000;

export default async function ddgAnswer(query) {
  if (!query) return null;
  const params = new URLSearchParams({
    q: query,
    format: "json",
    no_html: "1",
    skip_disambig: "1",
    t: "metasearch",
  });
  const res = await fetch(`${ENDPOINT}?${params}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    // entity facts barely change; one cached copy per query for an hour
    cf: { cacheTtl: 3600, cacheEverything: true },
  });
  if (!res.ok) return null;
  // served as application/x-javascript, so res.json() is not safe to rely on
  const j = JSON.parse(await res.text());
  if (!j?.Heading || !j.AbstractText) return null;

  const attributes = (j.Infobox?.content || [])
    .filter((c) => c?.data_type === "string" && c.label && c.value)
    .map((c) => [String(c.label), String(c.value)]);

  return {
    results: [
      {
        title: j.Heading,
        description: j.Entity || j.AbstractSource || "",
        long_desc: j.AbstractText,
        url: /^https?:\/\//.test(j.AbstractURL || "") ? j.AbstractURL : null,
        attributes,
        // the same empty collections Brave's infobox always carries, because
        // the page reads their length
        profiles: [],
        ratings: [],
        images: [],
        source: "duckduckgo",
      },
    ],
  };
}
