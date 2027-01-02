import {
  burnEngineCookie,
  engineCookie,
  saveEngineCookie,
} from "./braveClearance.js";
import {
  assemble,
  decode,
  favicon,
  host,
  startExtras,
  strongOnly,
  text,
} from "./extras.js";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0";
const HEADERS = {
  "User-Agent": UA,
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.5",
  "sec-fetch-dest": "document",
  "sec-fetch-mode": "navigate",
  "sec-fetch-site": "none",
};
const COOKIE_TTL_MS = 28 * 24 * 60 * 60 * 1000;

let stashedCookies = [];

const getSetCookies = (resp) => {
  const list = resp.headers.getSetCookie
    ? resp.headers.getSetCookie()
    : [resp.headers.get("set-cookie")].filter(Boolean);
  return list.map((c) => c.split(";")[0]).filter(Boolean);
};

export const parseMojeek = (html) => {
  const ul =
    html.match(/<ul class="results-standard"[^>]*>([\s\S]*?)<\/ul>/i)?.[1] ||
    "";
  const items = ul.split(/<li[^>]*>/i).slice(1);
  const results = [];
  for (const item of items) {
    const link = item.match(
      /<h2>\s*<a[^>]*class="title"[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i,
    );
    if (!link) continue;
    const url = decode(link[1]);
    if (!/^https?:\/\//.test(url)) continue;
    const h = host(url);
    const snippet = item.match(/<p class="s">([\s\S]*?)<\/p>/i)?.[1] || "";
    const description = strongOnly(snippet);
    results.push({
      title: text(link[2]) || h,
      url,
      description,
      snippet: description,
      age: null,
      meta_url: { hostname: h, favicon: favicon(h) },
      profile: { name: h, img: null },
      thumbnail: null,
      deep_results: null,
      cluster: null,
    });
  }
  return {
    results,
    more: /rel="next"|>Next<\/a>/i.test(html),
  };
};

export async function getMojeekChallenge() {
  const resp = await fetch("https://www.mojeek.com/captcha/challenge", {
    headers: {
      ...HEADERS,
      accept: "application/json,*/*",
      referer: "https://www.mojeek.com/search?q=search",
    },
    signal: AbortSignal.timeout(6000),
  }).catch(() => null);
  if (!resp?.ok) return null;
  stashedCookies = getSetCookies(resp);
  const challenge = await resp.json().catch(() => null);
  if (!challenge?.parameters?.nonce || !challenge?.parameters?.salt)
    return null;
  return { engine: "mojeek", kind: "altcha", challenge };
}

export async function redeemMojeek(db, body) {
  const { payload } = body || {};
  if (
    typeof payload !== "string" ||
    payload.length < 20 ||
    payload.length > 4096
  )
    return { status: 400, error: "invalid solution" };

  const fd = new FormData();
  fd.append("altcha", payload);
  const resp = await fetch("https://www.mojeek.com/captcha/verify", {
    method: "POST",
    headers: {
      "User-Agent": UA,
      "X-Requested-With": "XMLHttpRequest",
      origin: "https://www.mojeek.com",
      referer: "https://www.mojeek.com/search?q=search",
      ...(stashedCookies.length ? { Cookie: stashedCookies.join("; ") } : {}),
    },
    body: fd,
    signal: AbortSignal.timeout(6000),
  }).catch(() => null);
  if (!resp) return { status: 502, error: "mojeek redeem failed" };

  const data = await resp.json().catch(() => null);
  const cookies = [...stashedCookies, ...getSetCookies(resp)];
  const chllg = cookies.find((c) => c.startsWith("chllg="));
  if (!resp.ok || !data?.ok || !data?.verified || !chllg)
    return {
      status: 422,
      error: data?.error || "mojeek rejected the solution",
    };

  stashedCookies = [];
  await saveEngineCookie(db, "mojeek", chllg, COOKIE_TTL_MS);
  return { status: 200, ok: true };
}

export default async function searchMojeek(
  query,
  page = 0,
  { safe } = {},
  db = null,
) {
  const params = new URLSearchParams({ q: query });
  if (page > 0) params.set("s", String(page * 10 + 1));
  if (safe === "strict") params.set("safe", "1");
  const extras = page === 0 ? startExtras(query) : null;
  const cookie = await engineCookie(db, "mojeek");
  const resp = await fetch(`https://www.mojeek.com/search?${params}`, {
    headers: cookie ? { ...HEADERS, Cookie: cookie } : HEADERS,
    signal: AbortSignal.timeout(6000),
  });
  const html = await resp.text();
  if (
    /<title>\s*Captcha\s*<\/title>/i.test(html) ||
    html.includes("/js/page_specific/altcha.js")
  ) {
    if (cookie) await burnEngineCookie(db, "mojeek", cookie);
    throw Object.assign(new Error("mojeek pow required"), {
      status: 429,
      blocked: true,
      pow: db ? "mojeek" : false,
    });
  }
  if (!resp.ok)
    throw Object.assign(new Error(`mojeek http ${resp.status}`), {
      status: resp.status,
      blocked: resp.status === 429 || resp.status === 403,
    });
  const { results, more } = parseMojeek(html);
  if (!results.length)
    throw Object.assign(new Error("mojeek returned no results"), {
      blocked: true,
    });
  return assemble(query, results, more, extras);
}
