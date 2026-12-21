export const targetUrl = (r) => {
  const host = r.meta_url?.hostname;
  if (!r.url?.startsWith("/go/") || !host) return r.url;
  const video = /(?:^|\.)youtube\.com$/.test(host)
    ? r.thumbnail?.original?.match(/\/vi(?:_webp)?\/([\w-]{11})\//)?.[1]
    : null;
  const path = (r.display_url || "").split(" › ").slice(1).join("/");
  if (video && path === "watch")
    return `https://www.youtube.com/watch?v=${video}`;
  return `https://${host}/${path}`;
};
