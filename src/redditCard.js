const CACHED = { cacheTtl: 604800, cacheEverything: true };

export const redditCard = async (sub, id, get = fetch) => {
  if (!/^\w{2,24}$/.test(sub || "") || !/^[a-z0-9]{4,10}$/.test(id || ""))
    return null;
  const signal = AbortSignal.timeout(5000);
  const post = `https://www.reddit.com/r/${sub}/comments/${id}/`;
  const info = await get(
    `https://www.reddit.com/oembed?url=${encodeURIComponent(post)}`,
    {
      headers: {
        "user-agent": "metasearch/1.0 (+https://search.tiago.zip/about)",
      },
      cf: CACHED,
      signal,
    },
  )
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  const name = info?.author_name;
  if (!/^[\w-]{2,24}$/.test(name || "")) return null;
  const card = await get(`https://share.redd.it/preview/user/${name}`, {
    cf: CACHED,
    signal,
  }).catch(() => null);
  return card?.ok && card.headers.get("content-type")?.startsWith("image/jpeg")
    ? card
    : null;
};
