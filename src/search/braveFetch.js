import {
  burnToken,
  clearanceCookie,
  stashChallenge,
  tokensLow,
} from "./braveClearance.js";
import { braveChallenge, isBraveJson } from "./braveData.js";

const TIMEOUT_MS = 7000;
const MAX_CLEARANCES = 5;
const BASE_COOKIE = "theme=dark; country=all; useLocation=0";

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
  firefox("Macintosh; Intel Mac OS X 10.15", 133),
  firefox("Macintosh; Intel Mac OS X 10.15", 132),
  firefox("Windows NT 10.0; Win64; x64", 133),
  firefox("Windows NT 10.0; Win64; x64", 132),
  firefox("X11; Linux x86_64", 133),
  firefox("X11; Ubuntu; Linux x86_64", 133),
  safari("18.1"),
  safari("18.0"),
  safari("17.6"),
];

const dataUrl = (raw) => {
  const u = new URL(raw);
  u.pathname = `${u.pathname.replace(/\/$/, "")}/__data.json`;
  u.searchParams.set("x-sveltekit-invalidated", "01");
  return u.href;
};

const braveFetch = async (rawUrl, options = {}) => {
  const url = options.data ? dataUrl(rawUrl) : rawUrl;
  const method = options.method || "GET";
  const attempts = options.attempts || 2;
  const { db, tokens = true } = options.clearance || {};
  const headers = {
    ...BROWSERS[Math.floor(Math.random() * BROWSERS.length)],
    Cookie: [
      BASE_COOKIE.replace("country=all", `country=${options.region || "all"}`),
      options.safe && `safesearch=${options.safe}`,
    ]
      .filter(Boolean)
      .join("; "),
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "same-origin",
    "sec-fetch-user": "?1",
    "cache-control": "max-age=0",
    ...options.headers,
    ...(options.data
      ? { accept: "*/*", "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" }
      : {}),
  };
  if (headers["sec-fetch-mode"] !== "navigate" || !headers["sec-gpc"]) {
    delete headers["sec-fetch-user"];
    delete headers["cache-control"];
  }

  let lastErr;
  let clearance = db && tokens ? await clearanceCookie(db) : null;
  let cleared = 0;
  let tries = 0;
  while (tries < attempts) {
    if (tries && !clearance)
      await new Promise((r) => setTimeout(r, 250 * tries));
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
    try {
      const resp = await fetch(url, {
        method,
        headers: clearance
          ? { ...headers, Cookie: `${headers.Cookie}; ${clearance.cookie}` }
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
          bodyText.length < 20000 &&
          !isBraveJson(bodyText) &&
          /captcha|challenge|unusual traffic|access denied/i.test(bodyText));
      if (blocked) {
        const challenge = resp.status === 429 && braveChallenge(bodyText);
        if (challenge) stashChallenge(challenge);
        if (challenge && clearance) await burnToken(db, clearance.token);
        clearance =
          challenge && db && tokens && cleared < MAX_CLEARANCES
            ? await clearanceCookie(db)
            : null;
        lastErr = Object.assign(
          new Error(
            `brave ${resp.status}${resp.status === 200 ? " (blocked)" : ""}`,
          ),
          {
            status: resp.status,
            blocked: true,
            pow: Boolean(db && tokens && !clearance && challenge),
          },
        );
        if (clearance) {
          cleared++;
          continue;
        }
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
      return {
        ok: resp.ok,
        status: resp.status,
        headers: Object.fromEntries(resp.headers),
        powLow: Boolean(clearance && (await tokensLow(db))),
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
