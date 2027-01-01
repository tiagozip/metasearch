import {
  burnToken,
  clearanceCookie,
  clearSession,
  getSession,
  stashChallenge,
  stashSession,
  tokensLow,
} from "./braveClearance.js";
import { braveChallenge, isBraveJson } from "./braveData.js";

const TIMEOUT_MS = 7000;
const MAX_CLEARANCES = 5;
const BASE_COOKIE = "theme=dark; country=all; useLocation=0";
const HTML_ACCEPT =
  "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";

const firefox = (platform, version) => ({
  "User-Agent": `Mozilla/5.0 (${platform}; rv:${version}.0) Gecko/20100101 Firefox/${version}.0`,
  "accept-language": "en-US,en;q=0.5",
  "sec-gpc": "1",
});
const safari = (version) => ({
  "User-Agent": `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${version} Safari/605.1.15`,
  "accept-language": "en-US,en;q=0.9",
});
const BROWSERS = [
  firefox("Macintosh; Intel Mac OS X 10.15", 148),
  firefox("Macintosh; Intel Mac OS X 10.15", 147),
  firefox("Macintosh; Intel Mac OS X 10.15", 146),
  firefox("Windows NT 10.0; Win64; x64", 148),
  firefox("Windows NT 10.0; Win64; x64", 147),
  firefox("X11; Linux x86_64", 148),
  firefox("X11; Ubuntu; Linux x86_64", 147),
  safari("18.6"),
  safari("18.5"),
  safari("18.4"),
];

const dataUrl = (raw) => {
  const u = new URL(raw);
  u.pathname = `${u.pathname.replace(/\/$/, "")}/__data.json`;
  u.searchParams.set("x-sveltekit-invalidated", "01");
  return u.href;
};

const isBlockPage = (bodyText) =>
  bodyText.length < 20000 &&
  !isBraveJson(bodyText) &&
  /captcha|challenge|unusual traffic|access denied|request has been refused/i.test(
    bodyText,
  );

const buildHeaders = (rawUrl, options, browser, asData) => {
  const headers = {
    ...browser,
    Cookie: [
      BASE_COOKIE.replace("country=all", `country=${options.region || "all"}`),
      options.safe && `safesearch=${options.safe}`,
    ]
      .filter(Boolean)
      .join("; "),
    accept: HTML_ACCEPT,
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "same-origin",
    "sec-fetch-user": "?1",
    "upgrade-insecure-requests": "1",
    "cache-control": "max-age=0",
    ...options.headers,
    ...(asData
      ? {
          accept: "*/*",
          referer: rawUrl,
          "sec-fetch-dest": "empty",
          "sec-fetch-mode": "cors",
        }
      : {}),
  };
  if (headers["sec-fetch-mode"] !== "navigate" || !headers["sec-gpc"]) {
    delete headers["sec-fetch-user"];
    delete headers["cache-control"];
    delete headers["upgrade-insecure-requests"];
  }
  return headers;
};

const captureSession = async (resp, db, clearance) => {
  const sc = resp.headers.get("set-cookie") || "";
  const sess = sc.match(/__Secure-session#brave-search-captcha=([^;]+)/)?.[1];
  if (sess) stashSession(sess);
  if (
    clearance &&
    db &&
    (sess || /__Secure-token#brave-search-captcha=;\s*Max-Age=0/i.test(sc))
  ) {
    await burnToken(db, clearance.token);
  }
};

const braveFetch = async (rawUrl, options = {}) => {
  const method = options.method || "GET";
  const attempts = options.attempts || 2;
  const { db, tokens = true } = options.clearance || {};

  let lastErr;
  let asData = Boolean(options.data);
  let clearance = !asData && db && tokens ? await clearanceCookie(db) : null;
  let cleared = 0;
  let tries = 0;
  while (tries < attempts) {
    if (tries && !clearance)
      await new Promise((r) => setTimeout(r, 250 * tries));
    const browser = BROWSERS[Math.floor(Math.random() * BROWSERS.length)];
    const headers = buildHeaders(rawUrl, options, browser, asData);
    const sessionCookie = !clearance ? getSession() : null;
    const extraCookie = clearance?.cookie || sessionCookie;
    const url = asData ? dataUrl(rawUrl) : rawUrl;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
    try {
      const resp = await fetch(url, {
        method,
        headers: extraCookie
          ? { ...headers, Cookie: `${headers.Cookie}; ${extraCookie}` }
          : headers,
        body: options.body,
        redirect: options.redirect ?? "follow",
        signal: ac.signal,
      });
      const bodyText = await resp.text();
      const blocked =
        resp.status === 403 ||
        resp.status === 429 ||
        (options.sniffBlockPage &&
          resp.status === 200 &&
          isBlockPage(bodyText));
      if (blocked) {
        if (sessionCookie) clearSession();
        let challenge = resp.status === 429 ? braveChallenge(bodyText) : null;
        if (clearance && db) await burnToken(db, clearance.token);

        if (resp.status === 429 && db && tokens && cleared < MAX_CLEARANCES) {
          const next = await clearanceCookie(db);
          if (next) {
            if (challenge) stashChallenge(challenge);
            clearance = next;
            asData = false;
            cleared++;
            continue;
          }
        }
        clearance = null;

        if (resp.status === 429 && !challenge && asData && method === "GET") {
          const probeHeaders = buildHeaders(rawUrl, options, browser, false);
          const probe = await fetch(rawUrl, {
            method: "GET",
            headers: probeHeaders,
            redirect: options.redirect ?? "follow",
            signal: ac.signal,
          }).catch(() => null);
          if (probe) {
            const probeText = await probe.text();
            if (
              probe.ok &&
              (!options.sniffBlockPage || !isBlockPage(probeText))
            ) {
              return {
                ok: probe.ok,
                status: probe.status,
                headers: Object.fromEntries(probe.headers),
                powLow: false,
                text: async () => probeText,
                json: async () => JSON.parse(probeText),
              };
            }
            if (probe.status === 429) challenge = braveChallenge(probeText);
          }
        }
        if (challenge) stashChallenge(challenge);
        const pow = Boolean(
          db && tokens && cleared < MAX_CLEARANCES && challenge,
        );
        lastErr = Object.assign(
          new Error(
            `brave ${resp.status}${resp.status === 200 ? " (blocked)" : ""}`,
          ),
          {
            status: resp.status,
            blocked: true,
            pow,
          },
        );
        if (pow) break;
        tries++;
        continue;
      }
      if (resp.status >= 500) {
        lastErr = Object.assign(new Error(`brave ${resp.status}`), {
          status: resp.status,
        });
        tries++;
        continue;
      }
      await captureSession(resp, db, clearance);
      return {
        ok: resp.ok,
        status: resp.status,
        headers: Object.fromEntries(resp.headers),
        powLow: Boolean(db && clearance && (await tokensLow(db))),
        text: async () => bodyText,
        json: async () => JSON.parse(bodyText),
      };
    } catch (e) {
      lastErr =
        e?.name === "AbortError"
          ? Object.assign(new Error("brave timed out"), { timeout: true })
          : e;
      tries++;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
};

export default braveFetch;
