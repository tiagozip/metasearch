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
const COOKIE_TTL_MS = 4.5 * 60 * 1000;
const CHALLENGE_MAX_AGE_MS = 120 * 1000;

let stashed = null;

const getSetCookies = (resp) => {
  const list = resp.headers.getSetCookie
    ? resp.headers.getSetCookie()
    : [resp.headers.get("set-cookie")].filter(Boolean);
  return list.map((c) => c.split(";")[0]).filter(Boolean);
};

const parseAnubis = (html) => {
  const raw = html.match(
    /<script[^>]*id="anubis_challenge"[^>]*>([\s\S]*?)<\/script>/i,
  )?.[1];
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const ch = parsed?.challenge;
    if (!ch?.id || !ch?.randomData) return null;
    return {
      id: ch.id,
      randomData: ch.randomData,
      difficulty: Number(ch.difficulty || parsed?.rules?.difficulty || 4),
    };
  } catch {
    return null;
  }
};

export const parseStartpage = (html) => {
  const clean = html.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "");
  const blocks = clean.split(/<div class="result /).slice(1);
  const results = [];
  const seen = new Set();
  for (const block of blocks) {
    const link = block.match(
      /<a[^>]*class="[^"]*result-title[^"]*"[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i,
    );
    if (!link) continue;
    const url = decode(link[1]);
    if (!/^https?:\/\//.test(url) || seen.has(url)) continue;
    seen.add(url);
    const h = host(url);
    const descMatch = block.match(
      /<p[^>]*class="[^"]*description[^"]*"[^>]*>([\s\S]*?)<\/p>/i,
    );
    const description = strongOnly(
      (descMatch?.[1] || "").replace(/<(\/?)b>/gi, "<$1strong>"),
    );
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
  return { results, more: false };
};

export async function getStartpageChallenge() {
  if (stashed && Date.now() - stashed.at < CHALLENGE_MAX_AGE_MS) {
    const { id, randomData, difficulty } = stashed;
    return { engine: "startpage", kind: "anubis", id, randomData, difficulty };
  }
  const resp = await fetch("https://www.startpage.com/sp/search?query=search", {
    headers: HEADERS,
    signal: AbortSignal.timeout(6000),
  }).catch(() => null);
  if (!resp) return null;
  const cookies = getSetCookies(resp);
  const ch = parseAnubis(await resp.text());
  if (!ch) return null;
  stashed = { ...ch, cookies, at: Date.now() };
  return { engine: "startpage", kind: "anubis", ...ch };
}

export async function redeemStartpage(db, body) {
  const { id, response, nonce, elapsedTime } = body || {};
  if (
    typeof id !== "string" ||
    typeof response !== "string" ||
    !/^[0-9a-f]{64}$/i.test(response) ||
    !Number.isInteger(nonce) ||
    nonce < 0
  )
    return { status: 400, error: "invalid solution" };

  const preCookies = stashed && stashed.id === id ? stashed.cookies : [];
  const passUrl = new URL(
    "https://www.startpage.com/.within.website/x/cmd/anubis/api/pass-challenge",
  );
  passUrl.searchParams.set("id", id);
  passUrl.searchParams.set("response", response);
  passUrl.searchParams.set("nonce", String(nonce));
  passUrl.searchParams.set("redir", "/sp/search?query=search");
  passUrl.searchParams.set(
    "elapsedTime",
    String(Math.max(10, Math.round(Number(elapsedTime) || 50))),
  );

  const resp = await fetch(passUrl, {
    headers: {
      ...HEADERS,
      ...(preCookies.length ? { Cookie: preCookies.join("; ") } : {}),
      referer: "https://www.startpage.com/sp/search?query=search",
    },
    redirect: "manual",
    signal: AbortSignal.timeout(6000),
  }).catch(() => null);
  if (!resp) return { status: 502, error: "startpage redeem failed" };

  const cookies = [...preCookies, ...getSetCookies(resp)];
  const auth = cookies.find((c) => c.startsWith("spchal-auth="));
  if (!auth)
    return {
      status: 422,
      error: `startpage rejected the solution (${resp.status})`,
    };

  stashed = null;
  await saveEngineCookie(db, "startpage", cookies.join("; "), COOKIE_TTL_MS);
  return { status: 200, ok: true };
}

export default async function searchStartpage(query, page = 0, db = null) {
  if (page > 0) return assemble(query, [], false, null);
  const extras = startExtras(query);
  const cookie = await engineCookie(db, "startpage");
  const url = `https://www.startpage.com/sp/search?query=${encodeURIComponent(query)}`;
  const resp = await fetch(url, {
    headers: cookie ? { ...HEADERS, Cookie: cookie } : HEADERS,
    signal: AbortSignal.timeout(7000),
  });
  const html = await resp.text();
  const anubis = parseAnubis(html);
  if (anubis) {
    if (cookie) await burnEngineCookie(db, "startpage", cookie);
    stashed = { ...anubis, cookies: getSetCookies(resp), at: Date.now() };
    throw Object.assign(new Error("startpage pow required"), {
      status: 429,
      blocked: true,
      pow: db ? "startpage" : false,
    });
  }
  if (!resp.ok)
    throw Object.assign(new Error(`startpage http ${resp.status}`), {
      status: resp.status,
      blocked: resp.status === 429 || resp.status === 403,
    });
  const { results, more } = parseStartpage(html);
  if (!results.length)
    throw Object.assign(new Error("startpage returned no results"), {
      blocked: true,
    });
  return assemble(query, results, more, extras);
}
