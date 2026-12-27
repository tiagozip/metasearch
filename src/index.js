import { env, waitUntil } from "cloudflare:workers";
import { Elysia, t } from "elysia";
import { CloudflareAdapter } from "elysia/adapter/cloudflare-worker";
import { jwtVerify, SignJWT } from "jose";
import { ImageResponse } from "takumi-js/response";
import brandIcons from "../public/assets/widgets/brand-icons.js";
import { coloCity } from "./colos.js";
import { decodeEntities } from "./entities.js";
import { decode } from "./galileo.js";
import { handleMessage } from "./mcp.js";
import { cfgScript, cookieSafe, parseCfg, parseLens, TIMES } from "./prefs.js";
import { LENSES, resolveSearchPage } from "./query.js";
import braveFetch from "./search/braveFetch.js";
import { getChallenge, redeem } from "./search/bravePow.js";
import { IMG_LAYOUTS, IMG_SIZES } from "./search/images.js";
import { imageMeta } from "./search/imgmeta.js";
import * as maps from "./search/maps.js";
import {
  fetchImage,
  IMAGE_MAX,
  reverseImage,
  rimgEngines,
  sniffImage,
} from "./search/rimg.js";
import { runSearch as runRawSearch } from "./search/run.js";
import {
  absolutize,
  resolveToken,
  signCloaked,
  verifyLink,
} from "./search/uncloak.js";
import * as templates from "./templates.js";
import {
  enrichTranslation,
  isValidLang,
  translateBatch,
  transliterate,
} from "./translate.js";

const CACHE = {
  short: "public, max-age=300",
  med: "public, max-age=3600",
  day: "public, max-age=86400",
  forever: "public, max-age=5184000",
  immutable: "public, max-age=31536000, immutable",
  revalidate: "public, no-cache",
  tts: "public, max-age=120",
};

const getSecret = () => new TextEncoder().encode(env.JWT_SECRET);

const runSearch = async (opts) =>
  signCloaked(
    await runRawSearch({ defer: waitUntil, ...opts }),
    env.JWT_SECRET,
  );

const kagiEnabled = () => env.KAGI_ENABLED === "true" && Boolean(env.KAGI_DB);

const exaEnabled = () => Boolean(env.RIMG_RELAY_SECRET);

const enginesOn = () => [
  "brave",
  ...(kagiEnabled() ? ["kagi"] : []),
  ...(exaEnabled() ? ["exa"] : []),
  "bing",
  "duckduckgo",
  "browserbase",
];

const engineOrder = (primary) => [
  ...new Set([
    enginesOn().includes(primary) ? primary : "brave",
    "brave",
    ...(kagiEnabled() || (env.KAGI_FALLBACK === "true" && env.KAGI_DB)
      ? ["kagi"]
      : []),
    ...(exaEnabled() ? ["exa"] : []),
    "bing",
    "duckduckgo",
    "browserbase",
  ]),
];

const braveClearance = () => (env.KAGI_DB ? { db: env.KAGI_DB } : undefined);

const limited = async (limiter, request) => {
  if (!limiter) return false;
  const ip = request.headers.get("cf-connecting-ip") || "anon";
  const key = (() => {
    if (!ip.includes(":") || ip.includes(".")) return ip;
    const [head, tail] = ip.split("::");
    const front = head ? head.split(":") : [];
    const back = tail ? tail.split(":") : [];
    const groups =
      tail === undefined
        ? front
        : [
            ...front,
            ...Array(8 - front.length - back.length).fill("0"),
            ...back,
          ];
    return `${groups
      .slice(0, 4)
      .map((g) => Number.parseInt(g || "0", 16).toString(16))
      .join(":")}::/64`;
  })();
  const { success } = await limiter.limit({ key });
  return !success;
};

const readPlaceToken = (body, headers) => {
  if (headers["x-galileo-hint"] !== "73G8yHKfX2bZqNwDLe6g2NYnyeHJXTFV")
    return null;
  try {
    const [lng, name, lat] = JSON.parse(decode(body[0]));
    const bytes = Uint8Array.from(
      atob(name.split("").reverse().join("")),
      (c) => c.charCodeAt(0),
    );
    return {
      q: new TextDecoder().decode(bytes).trim(),
      lat: Number(lat),
      lng: Number(lng),
    };
  } catch {
    return null;
  }
};

const apiSearch = async (payload, origin) => {
  const query =
    typeof payload.query === "string"
      ? payload.query.replaceAll("\n", " ").trim()
      : "";
  if (!query) {
    return { status: 400, body: { error: "missing required field: query" } };
  }

  const type = (payload.type || "web").toString().toLowerCase();
  const allowed = ["web", "images", "news"];
  if (!allowed.includes(type)) {
    return {
      status: 400,
      body: {
        error: `invalid type "${type}" (allowed: ${allowed.join(", ")})`,
      },
    };
  }

  const reqEngine = (payload.engine || env.SEARCH_ENGINE || "brave")
    .toString()
    .toLowerCase();
  if (
    !["brave", "kagi", "exa", "bing", "duckduckgo", "browserbase"].includes(
      reqEngine,
    )
  ) {
    return {
      status: 400,
      body: {
        error: `invalid engine "${reqEngine}" (allowed: ${enginesOn().join(", ")})`,
      },
    };
  }
  const engine = enginesOn().includes(reqEngine) ? reqEngine : "brave";

  const page = Math.floor(Number(payload.page ?? 0));
  if (!Number.isFinite(page) || page < 0) {
    return {
      status: 400,
      body: { error: "page must be a non-negative integer" },
    };
  }

  let data;
  try {
    const search = (engines) =>
      runSearch({
        query,
        type,
        page,
        engines,
        lens: payload.lens,
        db: env.KAGI_DB,
        relaySecret: env.RIMG_RELAY_SECRET,
        clearance: braveClearance(),
      });
    data = await search(engineOrder(engine));
    if (data.search_error) {
      const retry = await search(["brave"]);
      if (!retry.search_error) data = retry;
    }
  } catch (e) {
    return {
      status: 502,
      body: { error: "search failed", detail: String(e?.message || e) },
    };
  }

  return {
    status: data.search_error ? 502 : 200,
    body: absolutize({ query, type, page, engine, ...data }, origin),
  };
};

const pickEngine = (cookieHeader) => {
  const picked =
    /(?:^|;\s*)engine=(brave|kagi|exa|bing|duckduckgo|browserbase)\b/.exec(
      cookieHeader || "",
    )?.[1] || (env.SEARCH_ENGINE || "brave").toString().toLowerCase();
  return enginesOn().includes(picked) ? picked : "brave";
};

const sign = async (payload, expiry) => {
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiry || "1h")
    .sign(getSecret());
};

const searchPayload = async (payload, cookie, split = false, early = false) => {
  let results;

  if (payload.t === "maps") {
    results = { initialQuery: payload.s || null };
  } else if (payload.t === "images") {
    results = await runSearch({
      query: payload.s,
      type: "images",
      engines: engineOrder(pickEngine(cookie)),
      safe: payload.ss || cookieSafe(cookie),
      time: payload.f,
      region: payload.r,
      size: payload.z,
      layout: payload.o,
      db: env.KAGI_DB,
      relaySecret: env.RIMG_RELAY_SECRET,
      clearance: braveClearance(),
      interactive: true,
    });
  } else if (payload.t === "news") {
    results = await runSearch({
      query: payload.s,
      type: "news",
      engines: engineOrder(pickEngine(cookie)),
      safe: payload.ss || cookieSafe(cookie),
      time: payload.f,
      region: payload.r,
      db: env.KAGI_DB,
      relaySecret: env.RIMG_RELAY_SECRET,
      clearance: braveClearance(),
      interactive: true,
    });
  } else if (
    /^(?:img:(?:[0-9a-f]{24}|https?:\/\/\S+)|https?:\/\/\S+\.(?:jpe?g|png|webp|gif|avif|bmp)(?:[?#]\S*)?)$/i.test(
      payload.s || "",
    )
  ) {
    results = {
      engine: "brave",
      results: {},
      more_results_available: false,
    };
  } else {
    results = await runSearch({
      query: payload.s,
      type: "web",
      engines: engineOrder(payload.e || pickEngine(cookie)),
      lens: payload.l,
      safe: payload.ss || cookieSafe(cookie),
      time: payload.f,
      region: payload.r,
      db: env.KAGI_DB,
      relaySecret: env.RIMG_RELAY_SECRET,
      clearance: braveClearance(),
      interactive: true,
      split,
      ...(early ? { patience: 250, defer: waitUntil } : {}),
    });
  }

  const lead = results?.results?.infobox?.results?.[0];
  if (lead?.profiles?.length) {
    const keys = lead.profiles.map((p) =>
      (p.name || p.long_name || "")
        .toLowerCase()
        .replace(/^twitter$/, "x")
        .replace(/[^a-z0-9]/g, ""),
    );
    lead.brand_icons = Object.fromEntries(
      [...keys, "world"]
        .filter((k) => brandIcons[k])
        .map((k) => [k, brandIcons[k]]),
    );
  }
  const { timing, late } = results;
  delete results.timing;
  delete results.late;

  const data = {
    pk: await sign(
      {
        q: payload.s,
        p: 1,
        t: payload.t,
        e: results.engine,
        ...(payload.l ? { l: payload.l } : {}),
        ...(payload.ss ? { ss: payload.ss } : {}),
        ...(payload.f ? { f: payload.f } : {}),
        ...(payload.r ? { r: payload.r } : {}),
        ...(payload.z ? { z: payload.z } : {}),
        ...(payload.o ? { o: payload.o } : {}),
      },
      "2h",
    ),
    cl: await sign(
      {
        v: payload.s,
        _: crypto.randomUUID().split("-")[0],
      },
      "6h",
    ),
    data: results,
    engines: enginesOn(),
  };
  return { data, timing, late, error: Boolean(results?.search_error) };
};

export default new Elysia({ adapter: CloudflareAdapter })
  .get("/og", async ({ query, request, set }) => {
    if (await limited(env.API_LIMIT, request)) {
      set.status = 429;
      return "slow down";
    }
    const q =
      (query?.q || "").toString().replaceAll("\n", " ").trim().slice(0, 120) ||
      "search";

    let web = [];
    let failed = false;
    try {
      const data = await runSearch({
        query: q,
        engines: engineOrder("brave"),
        db: env.KAGI_DB,
        relaySecret: env.RIMG_RELAY_SECRET,
        clearance: braveClearance(),
      });
      web = data?.results?.web?.results || [];
      failed = Boolean(data?.search_error);
    } catch {
      failed = true;
    }

    const strip = (s) =>
      (s || "")
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#0?39;|&apos;/g, "'")
        .replace(/[^ -ɏ‐-‧‰-⁞₠-₿]/g, "")
        .replace(/[([{]\s*[,;:]?\s*[)\]}]/g, "")
        .replace(/\s+([,.;:!?])/g, "$1")
        .replace(/([,;:])(?:\s*[,;:])+/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
    const clip = (s, n) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
    const box = (style, children) => ({
      type: "div",
      props: { style, children },
    });
    const magnifier = (stroke, size) => ({
      type: "svg",
      props: {
        width: size,
        height: size,
        viewBox: "0 0 24 24",
        fill: "none",
        children: [
          {
            type: "circle",
            props: {
              cx: "11",
              cy: "11",
              r: "7.25",
              stroke,
              strokeWidth: "2.25",
            },
          },
          {
            type: "path",
            props: {
              d: "M16.5 16.5L21 21",
              stroke,
              strokeWidth: "2.25",
              strokeLinecap: "round",
            },
          },
        ],
      },
    });
    const C = {
      bg: "#1f1e2e",
      text: "#cdd6f4",
      blue: "#89b4fa",
      desc: "#bac2de",
      sub: "#a6adc8",
      muted: "#7f849c",
      surf: "#313244",
    };

    const sliced = web.slice(0, 4);
    const favicons = await Promise.all(
      sliced.map(async (r) => {
        const src = r.meta_url?.favicon || r.profile?.img || "";
        if (!src) return null;
        try {
          const u = src.startsWith("//") ? `https:${src}` : src;
          const resp = await fetch(u, {
            cf: { cacheTtl: 86400, cacheEverything: true },
          });
          if (!resp.ok) return null;
          const ct = (resp.headers.get("content-type") || "").toLowerCase();
          if (!/(png|jpe?g|gif|webp)/.test(ct)) return null;
          const buf = await resp.arrayBuffer();
          if (!buf.byteLength || buf.byteLength > 80000) return null;
          const bytes = new Uint8Array(buf);
          let bin = "";
          for (let j = 0; j < bytes.length; j += 8192)
            bin += String.fromCharCode(...bytes.subarray(j, j + 8192));
          return `data:${ct};base64,${btoa(bin)}`;
        } catch {
          return null;
        }
      }),
    );

    const tile = ["#89b4fa", "#a6e3a1", "#f9e2af", "#fab387"];
    const favEl = (fav, label, i) =>
      fav
        ? {
            type: "img",
            props: {
              src: fav,
              width: 26,
              height: 26,
              style: {
                width: "26px",
                height: "26px",
                borderRadius: "5px",
                objectFit: "cover",
              },
            },
          }
        : box(
            {
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: "26px",
              height: "26px",
              borderRadius: "5px",
              background: tile[i % tile.length],
              color: "#1e1e2e",
              fontSize: "16px",
              fontWeight: 700,
            },
            (label || "?").slice(0, 1).toUpperCase(),
          );

    const results = sliced.map((r, i) => {
      let host = "";
      let urlPath = "";
      try {
        const parsed = new URL(r.url);
        host = parsed.hostname.replace(/^www\./, "");
        urlPath = (host + parsed.pathname).replace(/\/$/, "");
      } catch {}
      const siteName = strip(r.profile?.name || r.meta_url?.hostname || host);
      const source = [
        favEl(favicons[i], siteName || host, i),
        box(
          {
            display: "flex",
            fontSize: "19px",
            color: C.sub,
            marginLeft: "9px",
          },
          clip(siteName, 28),
        ),
      ];
      if (urlPath && urlPath !== siteName) {
        source.push(
          box(
            {
              display: "flex",
              fontSize: "19px",
              color: C.muted,
              marginLeft: "9px",
            },
            clip(urlPath, 40),
          ),
        );
      }
      return box(
        { display: "flex", flexDirection: "column", padding: "18px 0" },
        [
          box(
            { display: "flex", alignItems: "center", marginBottom: "6px" },
            source,
          ),
          box(
            {
              display: "flex",
              fontSize: "27px",
              color: C.blue,
              lineHeight: 1.35,
              marginBottom: "7px",
            },
            clip(strip(r.title), 64),
          ),
          box(
            {
              display: "flex",
              fontSize: "20px",
              color: C.desc,
              lineHeight: 1.45,
            },
            clip(strip(r.description), 150),
          ),
        ],
      );
    });

    const tab = (label, active) =>
      box(
        {
          display: "flex",
          fontSize: "21px",
          padding: "9px 16px 11px",
          color: active ? C.blue : C.sub,
          borderBottom: active ? "3px solid #89b4fa" : "3px solid transparent",
        },
        label,
      );

    const tree = box(
      {
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: C.bg,
        color: C.text,
        padding: "44px 60px",
        position: "relative",
      },
      [
        box(
          {
            display: "flex",
            alignItems: "center",
            height: "58px",
            background: C.surf,
            border: "1px solid #7f849c78",
            borderRadius: "9px",
            padding: "0 10px 0 18px",
          },
          [
            box(
              { display: "flex", flexGrow: 1, fontSize: "23px", color: C.text },
              clip(q, 52),
            ),
            box(
              {
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "40px",
                height: "40px",
              },
              [magnifier(C.text, 23)],
            ),
          ],
        ),
        box(
          {
            display: "flex",
            marginTop: "16px",
            borderBottom: "1px solid #313244",
          },
          [tab("web", true), tab("images"), tab("news"), tab("maps")],
        ),
        box(
          { display: "flex", flexDirection: "column", marginTop: "4px" },
          results.length
            ? results
            : [
                box(
                  {
                    display: "flex",
                    padding: "40px 0",
                    fontSize: "22px",
                    color: C.muted,
                  },
                  "no results",
                ),
              ],
        ),
        box(
          {
            position: "absolute",
            left: "0px",
            right: "0px",
            bottom: "0px",
            height: "110px",
            display: "flex",
            background: "linear-gradient(to bottom, rgba(31,30,46,0), #1f1e2e)",
          },
          "",
        ),
      ],
    );

    return new ImageResponse(tree, {
      width: 1200,
      height: 630,
      headers: { "cache-control": failed ? "no-store" : CACHE.day },
    });
  })
  .get("/about", async () => {
    const resp = await env.ASSETS.fetch(
      new Request("https://assets/about.html"),
    );
    return new Response(resp.body, resp);
  })
  .get("/bangs", async () => {
    const resp = await env.ASSETS.fetch(
      new Request("https://assets/bangs.html"),
    );
    return new Response(resp.body, resp);
  })
  .get("/api", async () => {
    const resp = await env.ASSETS.fetch(new Request("https://assets/api.html"));
    return new Response(resp.body, resp);
  })
  .options("/api", ({ set }) => {
    set.status = 204;
    set.headers["access-control-allow-origin"] = "*";
    set.headers["access-control-allow-methods"] = "POST, OPTIONS";
    set.headers["access-control-allow-headers"] = "content-type";
    set.headers["access-control-max-age"] = "86400";
    return null;
  })
  .post("/api", async ({ body, set, request }) => {
    set.headers["content-type"] = "application/json";
    set.headers["access-control-allow-origin"] = "*";
    set.headers["cache-control"] = "no-store";

    if (await limited(env.API_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }

    let payload = body;
    if (typeof payload === "string") {
      try {
        payload = JSON.parse(payload);
      } catch {
        set.status = 400;
        return { error: "request body must be valid JSON" };
      }
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      set.status = 400;
      return { error: "request body must be a JSON object" };
    }

    const { status, body: result } = await apiSearch(
      payload,
      new URL(request.url).origin,
    );
    set.status = status;
    return result;
  })
  .options("/mcp", ({ set }) => {
    set.status = 204;
    set.headers["access-control-allow-origin"] = "*";
    set.headers["access-control-allow-methods"] = "POST, OPTIONS";
    set.headers["access-control-allow-headers"] =
      "content-type, mcp-protocol-version, mcp-session-id, accept";
    set.headers["access-control-max-age"] = "86400";
    return null;
  })
  .get("/mcp", ({ set }) => {
    set.status = 405;
    set.headers.allow = "POST";
    return null;
  })
  .post("/mcp", async ({ body, set, request }) => {
    set.headers["content-type"] = "application/json";
    set.headers["access-control-allow-origin"] = "*";
    set.headers["cache-control"] = "no-store";

    if (await limited(env.API_LIMIT, request)) {
      set.status = 429;
      return {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32000, message: "slow down" },
      };
    }

    let payload = body;
    if (typeof payload === "string") {
      try {
        payload = JSON.parse(payload);
      } catch {
        set.status = 400;
        return {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "parse error" },
        };
      }
    }

    if (Array.isArray(payload) && payload.length > 5) {
      set.status = 400;
      return {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "batch too large" },
      };
    }

    const origin = new URL(request.url).origin;
    const run = (msg) => handleMessage(msg, (args) => apiSearch(args, origin));
    const out = Array.isArray(payload)
      ? (await Promise.all(payload.map(run))).filter(Boolean)
      : await run(payload);
    if (!out || out.length === 0) {
      set.status = 202;
      return null;
    }
    return out;
  })
  .get("/suggest", async ({ query, set, request }) => {
    if (await limited(env.THUMB_LIMIT, request)) {
      set.status = 429;
      return { suggestions: [] };
    }
    const q = (query?.q || "").toString().replaceAll("\n", " ").trim();

    set.headers["content-type"] = "application/json";

    if (!q || q.length > 100) {
      set.headers["cache-control"] = CACHE.short;
      return { suggestions: [] };
    }

    let data;
    try {
      const resp = await braveFetch(
        `https://search.brave.com/api/suggest?q=${encodeURIComponent(q)}&rich=true`,
        {
          headers: {
            accept: "*/*",
            referer: "https://search.brave.com/",
            "sec-fetch-dest": "empty",
            "sec-fetch-mode": "cors",
            "sec-fetch-site": "same-origin",
          },
        },
      );
      if (!resp.ok) throw new Error(`upstream ${resp.status}`);
      data = await resp.json();
    } catch {
      set.headers["cache-control"] = "no-store";
      return { suggestions: [] };
    }

    const list = Array.isArray(data?.[1]) ? data[1] : [];
    const suggestions = [];
    for (const item of list) {
      if (typeof item === "string") {
        suggestions.push({ query: item });
      } else if (item && typeof item.q === "string") {
        const out = { query: item.q };
        if (item.is_entity) {
          out.entity = true;
          if (item.name) out.name = String(item.name);
          if (item.desc) out.desc = String(item.desc);
          if (item.category) out.category = String(item.category);
          if (typeof item.img === "string" && item.img.startsWith("https://"))
            out.img = item.img;
        }
        suggestions.push(out);
      }
      if (suggestions.length >= 10) break;
    }

    set.headers["cache-control"] = CACHE.tts;
    return { suggestions };
  })
  .get(
    "/translate",
    () =>
      new Response(null, {
        status: 301,
        headers: { location: "/?q=translate" },
      }),
  )
  .post("/translate", async ({ body, set, request }) => {
    set.headers["content-type"] = "application/json";
    set.headers["cache-control"] = "no-store";
    if (await limited(env.API_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }

    let payload = body;
    if (typeof payload === "string") {
      try {
        payload = JSON.parse(payload);
      } catch {
        set.status = 400;
        return { error: "request body must be valid JSON" };
      }
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      set.status = 400;
      return { error: "request body must be a JSON object" };
    }

    const { targetLang, sourceLang } = payload;
    if (!isValidLang(targetLang)) {
      set.status = 400;
      return { error: "missing or invalid targetLang" };
    }
    if (sourceLang != null && !isValidLang(sourceLang, true)) {
      set.status = 400;
      return { error: "invalid sourceLang" };
    }

    const text = payload.text;
    if (typeof text !== "string" || !text.trim()) {
      set.status = 400;
      return { error: "missing required field: text" };
    }
    if (text.length > 5000) {
      set.status = 413;
      return { error: "text too long (max 5000 chars)" };
    }

    const [main, extras] = await Promise.allSettled([
      translateBatch([text], sourceLang, targetLang),
      text.length <= 1500
        ? enrichTranslation(text, sourceLang, targetLang)
        : Promise.reject(new Error("skipped")),
    ]);

    if (main.status === "rejected") {
      set.status = 502;
      return {
        error: "translation failed",
        detail: String(main.reason?.message || main.reason),
      };
    }

    const translatedText = main.value.texts[0] ?? "";
    const e = extras.status === "fulfilled" ? extras.value : null;
    const alternatives = [
      ...new Set(
        (e?.alternatives || []).filter(
          (a) => a.trim() && a.trim() !== translatedText.trim(),
        ),
      ),
    ].slice(0, 3);

    let translit = e?.transliteration || "";
    if (translit && e.gtxTranslation !== translatedText.trim())
      translit = await transliterate(translatedText, targetLang).catch(
        () => "",
      );

    return {
      translatedText,
      detectedLang: main.value.detected[0] || e?.detected || sourceLang || null,
      ...(translit && { transliteration: translit }),
      ...(e?.srcTransliteration && {
        srcTransliteration: e.srcTransliteration,
      }),
      ...(alternatives.length && { alternatives }),
      ...(e?.didYouMean && { didYouMean: e.didYouMean }),
    };
  })
  .get("/tts", async ({ query, set, request }) => {
    if (await limited(env.META_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }
    const text = (query?.q || "").trim();
    const lang = query?.tl || "";
    if (!text || text.length > 200) {
      set.status = 400;
      return { error: "q is required (max 200 chars)" };
    }
    if (!isValidLang(lang)) {
      set.status = 400;
      return { error: "invalid tl" };
    }

    let resp;
    try {
      resp = await fetch(
        `https://translate.googleapis.com/translate_tts?client=gtx&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(text)}`,
        { cf: { cacheTtl: 86400, cacheEverything: true } },
      );
    } catch {
      set.status = 502;
      return { error: "tts fetch failed" };
    }
    if (!resp.ok) {
      set.status = 502;
      return { error: "tts failed", status: resp.status };
    }
    return new Response(resp.body, {
      headers: {
        "content-type": "audio/mpeg",
        "cache-control": CACHE.day,
      },
    });
  })
  .get("/dict/:word", async ({ set, params, request }) => {
    if (await limited(env.META_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }
    let word = "";
    try {
      word = decodeURIComponent(params.word || "").trim();
    } catch {}
    if (!/^[a-z'’ -]{1,40}$/i.test(word)) {
      set.status = 400;
      return { error: "invalid word" };
    }

    let resp;
    try {
      resp = await fetch(
        `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`,
        { cf: { cacheTtl: 86400, cacheEverything: true } },
      );
    } catch {
      set.status = 502;
      return { error: "dictionary fetch failed" };
    }

    if (resp.status === 404) {
      set.status = 404;
      set.headers["cache-control"] = CACHE.day;
      return { error: "no definition found" };
    }
    if (!resp.ok) {
      set.status = 502;
      return { error: "dictionary fetch failed" };
    }
    return new Response(resp.body, {
      headers: {
        "content-type": "application/json",
        "cache-control": CACHE.day,
      },
    });
  })
  .get("/wx", async ({ set, query, request }) => {
    if (await limited(env.API_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }
    const lat = Number(query?.lat);
    const lon = Number(query?.lon);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180
    ) {
      set.status = 400;
      return { error: "invalid coordinates" };
    }

    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({
      latitude: lat.toFixed(2),
      longitude: lon.toFixed(2),
      current:
        "temperature_2m,relative_humidity_2m,weather_code,is_day,wind_speed_10m,wind_direction_10m",
      hourly:
        "temperature_2m,precipitation_probability,relative_humidity_2m,weather_code,is_day,wind_speed_10m,wind_gusts_10m,wind_direction_10m",
      daily: "weather_code,temperature_2m_max,temperature_2m_min",
      timezone: "auto",
      forecast_days: "7",
    });

    let resp;
    try {
      resp = await fetch(url, {
        cf: { cacheTtl: 1800, cacheEverything: true },
      });
    } catch {
      set.status = 502;
      return { error: "weather fetch failed" };
    }
    if (!resp.ok) {
      set.status = 502;
      return { error: "weather upstream error" };
    }

    const { current: c, hourly: h, daily: d, timezone } = await resp.json();
    const round = (n) => Math.round(n * 10) / 10;
    return new Response(
      JSON.stringify({
        tz: timezone,
        now: {
          t: c.time,
          temp: round(c.temperature_2m),
          hum: c.relative_humidity_2m,
          code: c.weather_code,
          day: c.is_day === 1,
          wind: round(c.wind_speed_10m),
          dir: c.wind_direction_10m,
        },
        hours: h.time.map((t, i) => ({
          t,
          temp: round(h.temperature_2m[i]),
          pop: h.precipitation_probability[i] ?? 0,
          hum: h.relative_humidity_2m[i],
          code: h.weather_code[i],
          day: h.is_day[i] === 1,
          wind: round(h.wind_speed_10m[i]),
          gust: round(h.wind_gusts_10m[i]),
          dir: h.wind_direction_10m[i],
        })),
        days: d.time.map((t, i) => ({
          t,
          code: d.weather_code[i],
          hi: round(d.temperature_2m_max[i]),
          lo: round(d.temperature_2m_min[i]),
        })),
      }),
      {
        headers: {
          "content-type": "application/json",
          "cache-control": "public, max-age=1800",
        },
      },
    );
  })
  .post(
    "/rimg/up",
    async ({ request, set }) => {
      set.headers["cache-control"] = "no-store";
      if (await limited(env.RIMG_LIMIT, request)) {
        set.status = 429;
        return { error: "slow down" };
      }
      const declared = Number(request.headers.get("content-length"));
      if (!(declared > 0) || declared > IMAGE_MAX || !request.body) {
        set.status = 413;
        return { error: "images can be up to 8 MB" };
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of request.body) {
        size += chunk.byteLength;
        if (size > IMAGE_MAX) {
          set.status = 413;
          return { error: "images can be up to 8 MB" };
        }
        chunks.push(chunk);
      }
      if (!size) {
        set.status = 413;
        return { error: "images can be up to 8 MB" };
      }
      const bytes = new Uint8Array(size);
      let at = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, at);
        at += chunk.byteLength;
      }
      const type = sniffImage(bytes);
      if (!type) {
        set.status = 415;
        return { error: "send a png, jpeg, webp, gif, avif or bmp image" };
      }
      const id = [
        ...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      ]
        .slice(0, 12)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      await caches.default.put(
        new Request(`https://rimg.cache/${id}`),
        new Response(bytes, {
          headers: {
            "content-type": type,
            "cache-control": "public, max-age=7200",
          },
        }),
      );
      return { id };
    },
    { parse: "none" },
  )
  .get("/rimg/img/:id", async ({ params, set }) => {
    if (!/^[0-9a-f]{24}$/.test(params.id || "")) {
      set.status = 400;
      return { error: "bad id" };
    }
    const hit = await caches.default.match(
      new Request(`https://rimg.cache/${params.id}`),
    );
    if (!hit) {
      set.status = 404;
      return { error: "image expired" };
    }
    return new Response(hit.body, {
      headers: {
        "content-type": hit.headers.get("content-type") || "image/jpeg",
        "cache-control": "private, max-age=3600",
        "x-content-type-options": "nosniff",
      },
    });
  })
  .get("/wf", async ({ query, set, request }) => {
    if (await limited(env.THUMB_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }
    let target;
    try {
      target = new URL(String(query?.u || ""));
    } catch {}
    if (
      target?.protocol !== "https:" ||
      !/^(?:upload|thumb)\.wikimedia\.org$/.test(target.hostname) ||
      target.search
    ) {
      set.status = 400;
      return { error: "bad file url" };
    }
    const res = await fetch(target, {
      headers: {
        "user-agent": "metasearch/1.0 (+https://search.tiago.zip/about)",
      },
      cf: { cacheTtl: 86400, cacheEverything: true },
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    const type = res?.headers.get("content-type") || "";
    if (
      res?.status !== 200 ||
      !/^image\/(?:png|jpeg|gif|webp|svg\+xml|tiff)(?:;|$)/i.test(type)
    ) {
      set.status = 404;
      set.headers["cache-control"] = "public, max-age=3600";
      return { error: "no file" };
    }
    return new Response(res.body, {
      headers: {
        "content-type": type,
        "cache-control": "public, max-age=86400",
        "x-content-type-options": "nosniff",
        "content-security-policy":
          "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    });
  })
  .get("/vthumb", async ({ query, set, request }) => {
    if (await limited(env.THUMB_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }
    let page;
    try {
      page = new URL(String(query?.u || ""));
    } catch {}
    if (page?.protocol !== "https:" || page.href.length > 2048) {
      set.status = 400;
      return { error: "bad video url" };
    }
    const fail = () => {
      set.status = 404;
      set.headers["cache-control"] = "public, max-age=3600";
      return { error: "no thumbnail" };
    };
    const html = await fetch(page, {
      headers: { "user-agent": "facebookexternalhit/1.1" },
      cf: { cacheTtl: 86400, cacheEverything: true },
      signal: AbortSignal.timeout(6000),
    })
      .then(async (r) => {
        if (!r.ok || !r.body) return "";
        const decoder = new TextDecoder();
        let head = "";
        for await (const chunk of r.body) {
          head += decoder.decode(chunk, { stream: true });
          if (head.length > 1_500_000) break;
        }
        return head;
      })
      .catch(() => "");
    const meta = (name) =>
      html.match(
        new RegExp(
          `<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)`,
          "i",
        ),
      )?.[1] ||
      html.match(
        new RegExp(
          `<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name}["']`,
          "i",
        ),
      )?.[1];
    const img = (meta("og:image") || meta("twitter:image"))?.replaceAll(
      "&amp;",
      "&",
    );
    let target;
    try {
      target = new URL(img);
    } catch {}
    if (target?.protocol !== "https:") return fail();
    const res = await fetch(target, {
      cf: { cacheTtl: 86400, cacheEverything: true },
      signal: AbortSignal.timeout(6000),
    }).catch(() => null);
    const type = res?.headers.get("content-type") || "";
    if (
      res?.status !== 200 ||
      !/^image\/(?:png|jpeg|gif|webp|avif)(?:;|$)/i.test(type)
    )
      return fail();
    return new Response(res.body, {
      headers: {
        "content-type": type,
        "cache-control": "public, max-age=86400",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
      },
    });
  })
  .get("/rimg/t", async ({ query, set, request }) => {
    if (await limited(env.THUMB_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }
    let target;
    try {
      target = new URL(String(query?.u || ""));
    } catch {}
    if (
      target?.protocol !== "https:" ||
      !/(?:^|\.)(?:yandex\.net|tineye\.com|bing\.net|bing\.com)$/.test(
        target.hostname,
      )
    ) {
      set.status = 400;
      return { error: "bad thumbnail url" };
    }
    const res = await fetch(target, {
      headers: {
        "user-agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
      },
      cf: { cacheTtl: 86400, cacheEverything: true },
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    const type = res?.headers.get("content-type") || "";
    const length = Number(res?.headers.get("content-length"));
    if (
      res?.status !== 200 ||
      !/^image\/(?:png|jpeg|gif|webp|avif)(?:;|$)/i.test(type) ||
      !(length > 0) ||
      length > 4 * 1024 * 1024
    ) {
      set.status = 502;
      return { error: "thumbnail unavailable" };
    }
    return new Response(res.body, {
      headers: {
        "content-type": type,
        "cache-control": "public, max-age=86400",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
      },
    });
  })
  .get("/rimg/fav", async ({ query, set, request }) => {
    if (await limited(env.THUMB_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }
    const domain = String(query?.d || "").toLowerCase();
    if (domain.length > 253 || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain)) {
      set.status = 400;
      return { error: "bad domain" };
    }
    const icon = async (d) => {
      const r = await fetch(`https://icons.duckduckgo.com/ip3/${d}.ico`, {
        cf: { cacheTtl: 86400, cacheEverything: true },
        redirect: "manual",
        signal: AbortSignal.timeout(6000),
      }).catch(() => null);
      if (
        r?.status === 200 &&
        /^image\//i.test(r.headers.get("content-type") || "")
      )
        return r;
      await r?.body?.cancel();
      return null;
    };
    const labels = domain.split(".");
    const res =
      (await icon(domain)) ??
      (labels.length > 2 ? await icon(labels.slice(-2).join(".")) : null);
    const type = res?.headers.get("content-type") || "";
    if (!res) {
      return new Response(null, {
        status: 404,
        headers: { "cache-control": "public, max-age=3600" },
      });
    }
    return new Response(res.body, {
      headers: {
        "content-type": type,
        "cache-control": "public, max-age=86400",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
      },
    });
  })
  .get("/imgmeta", async ({ query, set, request }) => {
    const url = String(query?.url || "");
    if (!/^https?:\/\/\S+$/.test(url) || url.length > 2048) {
      set.status = 400;
      return { error: "pass an image url" };
    }
    if (await limited(env.META_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }
    try {
      const meta = await imageMeta(url);
      set.headers["cache-control"] = "public, max-age=86400";
      return meta;
    } catch (e) {
      set.status = 422;
      set.headers["cache-control"] = "no-store";
      return {
        error:
          e?.name === "TimeoutError"
            ? "the image took too long to answer"
            : e?.message || "couldn't read the image",
      };
    }
  })
  .get("/rimg", async ({ query, set, request }) => {
    const engine = String(query?.engine || "");
    if (!rimgEngines.includes(engine)) {
      set.status = 400;
      return { error: `engine must be one of ${rimgEngines.join(", ")}` };
    }
    if (await limited(env.RIMG_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }
    const id = String(query?.id || "");
    const url = String(query?.url || "");
    let input;
    if (/^[0-9a-f]{24}$/.test(id)) {
      const hit = await caches.default.match(
        new Request(`https://rimg.cache/${id}`),
      );
      if (!hit) {
        set.status = 404;
        return { error: "image expired, upload it again" };
      }
      input = {
        image: {
          bytes: await hit.arrayBuffer(),
          type: hit.headers.get("content-type") || "image/jpeg",
        },
        publicUrl: new URL(`/rimg/img/${id}`, request.url).href,
      };
    } else if (/^https?:\/\/\S+$/.test(url) && url.length < 2048) {
      const started = Date.now();
      const image = await fetchImage(url).catch((e) => ({
        error:
          e?.name === "TimeoutError"
            ? "the image url took too long to answer"
            : e?.message || "couldn't fetch the image url",
      }));
      if (image.error) {
        set.status = 422;
        set.headers["cache-control"] = "no-store";
        return { engine, ok: false, ms: Date.now() - started, ...image };
      }
      input = { url, image };
    } else {
      set.status = 400;
      return { error: "pass an image url or an uploaded image id" };
    }
    const result = await reverseImage(engine, input);
    set.headers["cache-control"] = result.ok
      ? "private, max-age=1800"
      : "no-store";
    return result;
  })
  .get("/geo", async ({ set, query, request }) => {
    const name = (query?.q || "").trim().slice(0, 80);
    const headers = { "cache-control": "private, max-age=600" };
    if (!name) {
      const cf = request.cf;
      const lat = Number(cf?.latitude);
      const lon = Number(cf?.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        set.status = 404;
        return { error: "location unknown" };
      }
      set.headers = { ...set.headers, ...headers };
      return {
        name: cf.city || null,
        state: cf.region || null,
        country: cf.country
          ? new Intl.DisplayNames(["en"], { type: "region" }).of(cf.country)
          : null,
        lat,
        lon,
      };
    }

    if (await limited(env.API_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.search = new URLSearchParams({ name, count: "1", language: "en" });
    let place;
    try {
      const resp = await fetch(url, {
        cf: { cacheTtl: 86400, cacheEverything: true },
      });
      place = resp.ok ? (await resp.json()).results?.[0] : null;
    } catch {
      set.status = 502;
      return { error: "geocoding failed" };
    }
    if (!place) {
      set.status = 404;
      return { error: "place not found" };
    }
    set.headers = { ...set.headers, "cache-control": "public, max-age=86400" };
    return {
      name: place.name,
      state: place.admin1 || null,
      country: place.country || null,
      lat: place.latitude,
      lon: place.longitude,
    };
  })
  .get("/fx/:base", async ({ set, params, request }) => {
    if (await limited(env.META_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }
    const base = (params.base || "").toUpperCase();
    if (!/^[A-Z]{3}$/.test(base)) {
      set.status = 400;
      return { error: "invalid base currency" };
    }

    let resp;
    try {
      resp = await fetch(`https://open.er-api.com/v6/latest/${base}`, {
        cf: { cacheTtl: 3600, cacheEverything: true },
      });
    } catch {
      set.status = 502;
      return { error: "fx fetch failed" };
    }

    if (!resp.ok) {
      set.status = 502;
      return { error: "fx upstream error" };
    }

    const data = await resp.json();
    if (data.result !== "success" || !data.rates) {
      set.status = 502;
      return { error: "fx unavailable" };
    }

    return new Response(
      JSON.stringify({
        base: data.base_code,
        rates: data.rates,
        updated: data.time_last_update_unix,
      }),
      {
        headers: {
          "content-type": "application/json",
          "cache-control": CACHE.med,
        },
      },
    );
  })
  .get("/s/flags/:file", async ({ set, params, request }) => {
    if (!/^[a-z-]{2,8}\.svg$/.test(params.file)) {
      set.status = 404;
      return "no";
    }
    const resp = await env.ASSETS.fetch(
      new Request(`https://assets/assets/flags/${params.file}`, {
        headers: request.headers,
      }),
    );
    const out = new Response(resp.body, resp);
    if (resp.ok || resp.status === 304) {
      out.headers.set("cache-control", CACHE.forever);
    }
    return out;
  })
  .get("/s/logos/:file", async ({ set, params, request }) => {
    if (!/^(?:[0-9a-f]{2}|index)\.json$/.test(params.file)) {
      set.status = 404;
      return "no";
    }
    const resp = await env.ASSETS.fetch(
      new Request(`https://assets/assets/logos/${params.file}`, {
        headers: request.headers,
      }),
    );
    const out = new Response(resp.body, resp);
    if (resp.ok || resp.status === 304) {
      out.headers.set("cache-control", CACHE.day);
    }
    return out;
  })
  .get("/", async ({ query, set, redirect, request }) => {
    const q = query?.q?.replaceAll?.("\n", " ")?.trim();
    const type = query?.type;
    const cfg = parseCfg(query?.cfg);
    const withCfg = (html) =>
      cfg
        ? html.replace(
            /<meta charset="UTF-8" \/>/i,
            (m) => `${m}${cfgScript(cfg)}`,
          )
        : html;
    const lens =
      typeof query?.lens === "string" && Object.hasOwn(LENSES, query.lens)
        ? query.lens
        : parseLens(query?.cl) || undefined;
    const engine = pickEngine(request.headers.get("cookie"));
    const safe = cookieSafe(request.headers.get("cookie"));
    const time = TIMES.includes(query?.tf) ? query.tf : undefined;
    const region = /^[a-z]{2}$/.test(query?.rg || "") ? query.rg : undefined;
    const isize = IMG_SIZES.includes(query?.size) ? query.size : undefined;
    const ilayout = IMG_LAYOUTS.includes(query?.layout)
      ? query.layout
      : undefined;

    set.headers["content-type"] = "text/html";
    set.headers.Link = `</s/fonts/inter-var-v4.woff2>; rel="preload"; as="font"; crossorigin`;

    const ua = request.headers.get("user-agent") || "";
    const isUnfurler =
      /discordbot|twitterbot|slackbot|telegrambot|whatsapp|facebookexternalhit|linkedinbot|pinterest|redditbot|embedly|quora link preview|vkshare|skypeuripreview|nuzzel|bitlybot|flipboard|tumblr|mastodon|misskey|bluesky|iframely|gptbot|oai-searchbot/i.test(
        ua,
      );
    if (q && isUnfurler) {
      const origin = new URL(request.url).origin;
      const enc = encodeURIComponent(q);
      const esc = (s) =>
        s
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;")
          .replaceAll('"', "&quot;");
      const eq = esc(q);
      const img = `${origin}/og?q=${enc}`;
      set.headers["cache-control"] = CACHE.short;
      return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${eq} · search.tiago.zip</title>
<meta name="description" content="search the web without AI slop.">
<meta property="og:type" content="website">
<meta property="og:site_name" content="search.tiago.zip">
<meta property="og:title" content="${eq}">
<meta property="og:description" content="search the web without AI slop.">
<meta property="og:image" content="${img}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:url" content="${origin}/?q=${enc}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${eq}">
<meta name="twitter:description" content="search the web without AI slop.">
<meta name="twitter:image" content="${img}">
<meta name="theme-color" content="#1e1e2e">
</head><body>search results for ${eq}</body></html>`;
    }

    if (!q && type !== "maps") {
      set.headers["cache-control"] = cfg ? "no-store" : CACHE.day;
      const html = await templates.home();
      return withCfg(
        html.replace("%%colo%%", () => coloCity(request.cf?.colo)),
      );
    }

    const { pageType, redirectUrl, firstResult } = resolveSearchPage(q, type);
    if (q && redirectUrl) {
      return redirect(redirectUrl);
    }
    if (q && firstResult && !(await limited(env.API_LIMIT, request))) {
      try {
        const data = await runSearch({
          query: q,
          type: pageType || "web",
          engines: engineOrder(engine),
          lens,
          safe,
          time,
          region,
          db: env.KAGI_DB,
          relaySecret: env.RIMG_RELAY_SECRET,
          clearance: braveClearance(),
        });
        if (data.first_result?.url) return redirect(data.first_result.url);
      } catch {}
    }

    let template;
    if (pageType === "maps") {
      template = await templates.maps();
    } else if (pageType === "images") {
      template = await templates.images();
    } else if (pageType === "news") {
      template = await templates.news();
    } else {
      template = await templates.web();
    }

    set.headers["cache-control"] = cfg ? "no-store" : CACHE.short;

    const qSafe = q || "";
    const pageTitle = qSafe
      ? qSafe.replaceAll("<", "&lt;").replaceAll(">", "&gt;")
      : pageType === "maps"
        ? "maps"
        : "search";

    const html = template
      .replace("%%pageTitle%%", () => pageTitle)
      .replace("%%timeSet%%", time ? " set" : "")
      .replace(
        "%%timeLabel%%",
        { pd: "past day", pw: "past week", pm: "past month", py: "past year" }[
          time
        ] || "any time",
      )
      .replaceAll("%%inputValue%%", () =>
        qSafe
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;")
          .replaceAll('"', "&quot;"),
      )
      .replaceAll("%%inputValueEncoded%%", () => encodeURIComponent(qSafe))
      .replaceAll("&pass", "")
      .replace(/<input[^>]*name="pass"[^>]*>/g, "");

    const payload = {
      s: qSafe,
      t: pageType || type,
      e: engine,
      ...(lens ? { l: lens } : {}),
      ...(safe ? { ss: safe } : {}),
      ...(time ? { f: time } : {}),
      ...(region ? { r: region } : {}),
      ...(isize ? { z: isize } : {}),
      ...(ilayout ? { o: ilayout } : {}),
    };
    const [shell, rest] = withCfg(html).split("%%data%%");
    const [page, tail] = rest.split("%%late%%");
    const json = (v) =>
      JSON.stringify(v)
        .replaceAll("<", "\\u003c")
        .replaceAll("\u2028", "\\u2028")
        .replaceAll("\u2029", "\\u2029");
    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();
    const encoder = new TextEncoder();
    const put = (text) => writer.write(encoder.encode(text));
    const cookie = request.headers.get("cookie");
    const slowDown = await limited(env.API_LIMIT, request);
    const streaming = (async () => {
      try {
        await put(shell);
        let out;
        if (slowDown)
          out = {
            data: {
              data: { results: {}, search_error: "slow down" },
              engines: enginesOn(),
            },
          };
        else
          out = await searchPayload(
            payload,
            cookie,
            !request.headers.has("x-lead"),
            request.headers.has("x-lead"),
          ).catch((e) => ({
            data: {
              data: {
                results: {},
                search_error: String(e?.message || e),
              },
              engines: enginesOn(),
            },
          }));
        if (out.timing) out.data.timing = out.timing;
        await put(
          `<script>self.__ms=${json(out.data)};self.__msRun?.()</script>${page}`,
        );
        if (out.late)
          await put(
            `<script>self.__msFill?.(${json(await out.late)})</script>`,
          );
        await put(tail);
      } catch {
      } finally {
        await writer.close().catch(() => {});
      }
    })();
    waitUntil(streaming);
    return new Response(readable, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": cfg || slowDown ? "no-store" : "private, max-age=300",
        vary: "cookie",
        link: `</s/fonts/inter-var-v4.woff2>; rel="preload"; as="font"; crossorigin`,
        "x-content-type-options": "nosniff",
        ...(new URL(request.url).hostname === "localhost"
          ? { "content-encoding": "identity" }
          : {}),
      },
    });
  })
  .get("/p", ({ request }) => {
    const colo = request.cf?.colo;
    return { colo };
  })
  .get("/g", async ({ query, set, request }) => {
    if (await limited(env.API_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }
    const u = query?.u;
    if (!u) {
      set.status = 400;
      return { error: "missing url" };
    }

    let parsed;
    try {
      parsed = new URL(u);
    } catch {
      set.status = 400;
      return { error: "bad url" };
    }

    const host = parsed.hostname.replace(/^www\./, "");
    const path = parsed.pathname.replace(/\/$/, "");
    if (host !== "genius.com" || !/^\/[A-Za-z0-9_%-]+-lyrics$/.test(path)) {
      set.status = 400;
      return { error: "not a genius lyrics url" };
    }

    let resp;
    try {
      resp = await fetch(`https://genius.com${path}`, {
        headers: {
          "user-agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9",
          "accept-language": "en-US,en;q=0.9",
        },
        cf: { cacheTtl: 86400, cacheEverything: true },
      });
    } catch {
      set.status = 502;
      return { error: "fetch failed" };
    }

    if (!resp.ok) {
      set.status = 502;
      return { error: "fetch failed", status: resp.status };
    }

    const state = {
      ogTitle: "",
      ogImage: "",
      docTitle: "",
      sections: [],
      idx: -1,
      skipDepth: 0,
    };

    const rewriter = new HTMLRewriter()
      .on('meta[property="og:title"]', {
        element(el) {
          state.ogTitle = el.getAttribute("content") || "";
        },
      })
      .on('meta[property="og:image"]', {
        element(el) {
          state.ogImage = el.getAttribute("content") || state.ogImage;
        },
      })
      .on("title", {
        text(t) {
          state.docTitle += t.text;
        },
      })
      .on('[data-lyrics-container="true"]', {
        element(el) {
          state.sections.push("");
          state.idx = state.sections.length - 1;
          el.onEndTag(() => {
            state.idx = -1;
          });
        },
        text(t) {
          if (state.idx >= 0 && state.skipDepth === 0)
            state.sections[state.idx] += t.text;
        },
      })
      .on('[data-lyrics-container="true"] br', {
        element() {
          if (state.idx >= 0 && state.skipDepth === 0)
            state.sections[state.idx] += "\n";
        },
      })
      .on(
        '[data-lyrics-container="true"] [data-exclude-from-selection="true"]',
        {
          element(el) {
            state.skipDepth++;
            el.onEndTag(() => {
              state.skipDepth--;
            });
          },
        },
      );

    await rewriter.transform(resp).text();

    const lyrics = decodeEntities(state.sections.join("\n\n"))
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    let title = "";
    let artist = "";
    const cleaned = decodeEntities(state.docTitle)
      .replace(/\s*\|\s*Genius.*$/i, "")
      .replace(/\s*Lyrics?\s*$/i, "")
      .trim();
    for (const s of [decodeEntities(state.ogTitle), cleaned]) {
      if (!s) continue;
      const m = s.match(/^(.+?)\s+[–—-]\s+(.+)$/);
      if (m) {
        artist = m[1].trim();
        title = m[2].replace(/\s*Lyrics?\s*$/i, "").trim();
        break;
      }
    }
    if (!title) title = state.ogTitle || cleaned;

    if (!lyrics) {
      set.status = 404;
      return { error: "no lyrics" };
    }

    set.headers["cache-control"] = CACHE.day;
    return { title, artist, image: state.ogImage, lyrics };
  })
  .get("/q", async ({ query, set, request }) => {
    if (await limited(env.API_LIMIT, request)) {
      set.status = 429;
      return { error: "rate limited" };
    }
    const ranges = {
      "1d": ["5m", true, 30],
      "5d": ["15m", false, 60],
      "1mo": ["60m", false, 300],
      "6mo": ["1d", false, 900],
      ytd: ["1d", false, 900],
      "1y": ["1d", false, 900],
      "5y": ["1wk", false, 3600],
      max: ["1mo", false, 3600],
    };
    const range = ranges[query?.r] ? query.r : "1d";
    const [interval, prePost, ttl] = ranges[range];
    const yahoo = (path) =>
      fetch(`https://query1.finance.yahoo.com${path}`, {
        headers: {
          "user-agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          accept: "application/json",
        },
        cf: { cacheTtl: ttl, cacheEverything: true },
      });

    let symbol = query?.s || "";
    const name = (query?.n || "").replace(/[^a-z0-9 -]/gi, "").slice(0, 40);
    if (!symbol && name) {
      try {
        const r = await yahoo(
          `/v1/finance/search?q=${encodeURIComponent(name.replaceAll("-", " "))}&quotesCount=6&newsCount=0`,
        );
        const quotes = (await r.json())?.quotes || [];
        symbol =
          quotes.find(
            (q) =>
              q.quoteType === "CRYPTOCURRENCY" && q.symbol.endsWith("-USD"),
          )?.symbol || "";
      } catch {}
    }
    if (!/^\^?[A-Z0-9.=-]{1,20}$/i.test(symbol)) {
      set.status = 400;
      return { error: "bad symbol" };
    }

    const rolling = range === "1d" && /(-[A-Z]{3,4}|=X)$/i.test(symbol);
    const span = (() => {
      if (!rolling) return `range=${range}`;
      const now = Math.floor(Date.now() / 60000) * 60;
      return `period1=${now - 86400}&period2=${now}`;
    })();

    let body;
    try {
      const r = await yahoo(
        `/v8/finance/chart/${encodeURIComponent(symbol)}?${span}&interval=${interval}&includePrePost=${prePost}`,
      );
      if (!r.ok) {
        set.status = r.status === 404 ? 404 : 502;
        return { error: "quote failed" };
      }
      body = await r.json();
    } catch {
      set.status = 502;
      return { error: "quote failed" };
    }

    const res = body?.chart?.result?.[0];
    const m = res?.meta;
    if (!m?.regularMarketPrice) {
      set.status = 404;
      return { error: "no quote" };
    }
    const close = res.indicators?.quote?.[0]?.close || [];
    const open = res.indicators?.quote?.[0]?.open || [];
    const vol = res.indicators?.quote?.[0]?.volume || [];
    const points = (res.timestamp || [])
      .map((t, i) => [t, close[i], vol[i] || 0])
      .filter(([, c]) => c != null);
    if (points.at(-1)?.[0] < m.regularMarketTime && range !== "max")
      points.push([m.regularMarketTime, m.regularMarketPrice, 0]);

    const p = {
      pre: m.tradingPeriods?.pre?.[0]?.[0] ?? m.currentTradingPeriod?.pre,
      regular:
        m.tradingPeriods?.regular?.[0]?.[0] ?? m.currentTradingPeriod?.regular,
      post: m.tradingPeriods?.post?.[0]?.[0] ?? m.currentTradingPeriod?.post,
    };
    const sessioned = range === "1d" && !rolling && p.regular;
    const regularOpen = sessioned
      ? open[
          (res.timestamp || []).findIndex(
            (t, i) => t >= p.regular.start && open[i] != null,
          )
        ]
      : undefined;

    set.headers["cache-control"] = `public, max-age=${ttl}`;
    return {
      symbol: m.symbol,
      name: (m.longName || m.shortName || m.symbol).replace(
        /^(.+) [A-Z]{3}$/,
        rolling && m.instrumentType === "CRYPTOCURRENCY" ? "$1" : "$&",
      ),
      exchange: m.fullExchangeName || m.exchangeName,
      type: m.instrumentType,
      currency: m.currency,
      decimals: m.priceHint ?? 2,
      price: m.regularMarketPrice,
      prevClose: rolling
        ? points[0]?.[1]
        : (m.previousClose ?? m.chartPreviousClose),
      time: m.regularMarketTime,
      tz: m.exchangeTimezoneName,
      open: regularOpen,
      dayHigh: m.regularMarketDayHigh,
      dayLow: m.regularMarketDayLow,
      yearHigh: m.fiftyTwoWeekHigh,
      yearLow: m.fiftyTwoWeekLow,
      volume: m.regularMarketVolume,
      session: sessioned
        ? {
            start: p.pre?.start ?? p.regular.start,
            open: p.regular.start,
            close: p.regular.end,
            end: p.post?.end ?? p.regular.end,
          }
        : null,
      range,
      rolling,
      points,
    };
  })
  .get("/qx", async ({ query, set, request }) => {
    const symbol = query?.s || "";
    if (!/^\^?[A-Z0-9.=-]{1,20}$/i.test(symbol)) {
      set.status = 400;
      return { error: "bad symbol" };
    }
    if (await limited(env.API_LIMIT, request)) {
      set.status = 429;
      return { error: "rate limited" };
    }
    const extra = await (async () => {
      const json = (url) =>
        fetch(url, {
          headers: {
            "user-agent":
              "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            accept: "application/json",
          },
          signal: AbortSignal.timeout(8000),
          cf: { cacheTtl: 3600, cacheEverything: true },
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
      const num = (v) => {
        const n = Number.parseFloat(String(v ?? "").replace(/[$,%]/g, ""));
        return Number.isFinite(n) ? n : undefined;
      };
      if (/-USD$/i.test(symbol)) {
        const base = symbol.split("-")[0].toLowerCase();
        const list = await json(
          `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&symbols=${base}`,
        );
        const c = Array.isArray(list)
          ? list.sort((a, b) => (b.market_cap || 0) - (a.market_cap || 0))[0]
          : null;
        if (c)
          return {
            marketCap: c.market_cap,
            rank: c.market_cap_rank,
            supply: c.circulating_supply,
            ath: c.ath,
          };
        const slug = (query?.n || "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
        if (!slug) return null;
        const id = `${base}-${slug}`;
        const t = await json(`https://api.coinpaprika.com/v1/tickers/${id}`);
        const usd = t?.quotes?.USD;
        return usd
          ? {
              marketCap: usd.market_cap,
              rank: t.rank,
              supply: t.total_supply,
              ath: usd.ath_price,
            }
          : null;
      }
      if (!/^[A-Z]{1,5}$/i.test(symbol)) return null;
      const sym = symbol.toUpperCase();
      const summaryOf = (cls) =>
        json(
          `https://api.nasdaq.com/api/quote/${sym}/summary?assetclass=${cls}`,
        );
      const [stocks, info] = await Promise.all([
        summaryOf("stocks"),
        json(`https://api.nasdaq.com/api/quote/${sym}/info?assetclass=stocks`),
      ]);
      const summary = stocks?.data?.summaryData
        ? stocks
        : await summaryOf("etf");
      const d = summary?.data?.summaryData || {};
      const earnings = info?.data?.notifications
        ?.flatMap((n) => n.eventTypes || [])
        .find((e) => e.eventName === "Earnings Date")
        ?.message?.split(":")
        .slice(1)
        .join(":")
        .trim();
      return {
        marketCap: num(d.MarketCap?.value),
        yield: num(d.Yield?.value),
        dividend: num(d.AnnualizedDividend?.value),
        target: num(d.OneYrTarget?.value),
        sector: d.Sector?.value,
        industry: d.Industry?.value,
        avgVolume: num(d.AverageVolume?.value ?? d.FiftyDayAvgDailyVol?.value),
        earnings: earnings || undefined,
      };
    })();
    set.headers["cache-control"] = extra?.marketCap ? CACHE.med : "no-store";
    return extra || {};
  })
  .get("/ql", async ({ query, set, request }) => {
    const symbol = query?.s || "";
    if (!/^\^?[A-Z0-9.=-]{1,20}$/i.test(symbol)) {
      set.status = 400;
      return "bad symbol";
    }
    if (await limited(env.API_LIMIT, request)) {
      set.status = 429;
      return "rate limited";
    }
    const coin = /-[A-Z]{3,4}$/i.test(symbol);
    const grab = async (url) => {
      const res = await fetch(url, {
        headers: { "user-agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(6000),
        cf: { cacheTtl: 604800, cacheEverything: true },
      }).catch(() => null);
      return res?.ok &&
        /^image\/(?:png|jpeg|gif|webp|avif|x-icon|vnd\.microsoft\.icon)(?:;|$)/i.test(
          res.headers.get("content-type") || "",
        )
        ? res
        : null;
    };
    const domainOf = async () => {
      const profile = await fetch(
        `https://api.nasdaq.com/api/company/${encodeURIComponent(symbol.toUpperCase())}/company-profile`,
        {
          headers: { "user-agent": "Mozilla/5.0", accept: "application/json" },
          signal: AbortSignal.timeout(6000),
          cf: { cacheTtl: 604800, cacheEverything: true },
        },
      )
        .then((x) => (x.ok ? x.json() : null))
        .catch(() => null);
      try {
        return new URL(profile?.data?.CompanyUrl?.value).hostname;
      } catch {
        return null;
      }
    };
    const r = coin
      ? await grab(
          `https://assets.coincap.io/assets/icons/${symbol.split("-")[0].toLowerCase()}@2x.png`,
        )
      : ((await grab(
          `https://assets.parqet.com/logos/symbol/${encodeURIComponent(symbol.toUpperCase())}?format=png&size=128`,
        )) ??
        (await domainOf().then((domain) =>
          domain
            ? grab(
                `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${domain}&size=128`,
              )
            : null,
        )));
    const type = r?.headers.get("content-type") || "";
    if (!r) {
      set.status = 404;
      set.headers["cache-control"] = CACHE.day;
      return "no logo";
    }
    return new Response(r.body, {
      headers: {
        "content-type": type,
        "cache-control": CACHE.forever,
        "x-content-type-options": "nosniff",
      },
    });
  })
  .get("/p/:q", async ({ set, params, headers, request }) => {
    let payload;
    try {
      ({ payload } = await jwtVerify(params?.q || "", getSecret()));
    } catch {
      set.status = 401;
      set.headers["content-type"] = "application/javascript";
      set.headers["cache-control"] = "no-store";
      return "location.reload()";
    }

    if (await limited(env.API_LIMIT, request)) {
      set.status = 429;
      set.headers["content-type"] = "application/javascript";
      set.headers["cache-control"] = "no-store";
      return "";
    }

    set.headers["content-type"] = "application/javascript";
    set.headers.Vary = "Accept-Encoding";
    const { data, timing, error } = await searchPayload(
      payload,
      headers?.cookie,
    );
    set.headers["cache-control"] = error ? "no-store" : CACHE.day;
    if (timing)
      set.headers["server-timing"] = Object.entries(timing)
        .map(([k, v]) => `${k};dur=${v}`)
        .join(", ");
    return `self.__ms=${JSON.stringify(data)};`;
  })
  .post(
    "/p",
    async ({ set, headers, body, request }) => {
      if (await limited(env.API_LIMIT, request)) {
        set.status = 429;
        return ["slow down"];
      }

      const secret = getSecret();
      let payload;
      try {
        ({ payload } = await jwtVerify(body, secret));
      } catch {
        set.status = 401;
        return ["expired token"];
      }

      if (!payload.q || !payload.p) {
        return ["missing q or p"];
      }

      if (
        !headers["x-galileo-hash"] ||
        !headers["x-galileo-jwt"] ||
        headers["x-galileo-hash"] !==
          [...`${payload.q}${body}`]
            .reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0)
            .toString(16)
      ) {
        return ["invalid hash"];
      }

      const page = payload.p || 1;
      const q = payload.q;
      const isImages = payload.t === "images";
      const isNews = payload.t === "news";

      let Cl;
      try {
        Cl = await jwtVerify(headers["x-galileo-jwt"], secret);
      } catch {
        set.status = 401;
        return ["expired token"];
      }

      if (Cl.payload.v !== q) {
        return ["invalid v"];
      }

      if (page < 0 || page > 100) {
        return [];
      }

      set.headers["content-type"] = "application/json";
      set.headers["cache-control"] = CACHE.short;

      const results = await runSearch({
        query: q,
        type: isImages ? "images" : isNews ? "news" : "web",
        page,
        engines: payload.e
          ? [payload.e]
          : engineOrder(pickEngine(headers?.cookie)),
        lens: payload.l,
        safe: payload.ss || cookieSafe(headers?.cookie),
        time: payload.f,
        region: payload.r,
        size: payload.z,
        layout: payload.o,
        db: env.KAGI_DB,
        relaySecret: env.RIMG_RELAY_SECRET,
        clearance: braveClearance(),
        interactive: true,
      });

      if (results?.more_results_available) {
        set.headers["x-galileo-upk"] = await sign(
          {
            q: q,
            p: page + 1,
            e: results.engine,
            ...(payload.l ? { l: payload.l } : {}),
            ...(payload.ss ? { ss: payload.ss } : {}),
            ...(payload.f ? { f: payload.f } : {}),
            ...(payload.r ? { r: payload.r } : {}),
            ...(payload.z ? { z: payload.z } : {}),
            ...(payload.o ? { o: payload.o } : {}),
            ...(isImages ? { t: "images" } : isNews ? { t: "news" } : {}),
          },
          "2h",
        );
      }

      if (results?.search_error) set.headers["cache-control"] = "no-store";

      return results;
    },
    {
      body: t.String(),
    },
  )
  .get("/pow/challenge", async ({ request, set }) => {
    set.headers["cache-control"] = "no-store";
    if (!env.KAGI_DB) return { needed: false };
    if (await limited(env.POW_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }
    const challenge = await getChallenge();
    return challenge ? { needed: true, ...challenge } : { needed: false };
  })
  .post("/pow/redeem", async ({ request, set, body }) => {
    set.headers["cache-control"] = "no-store";
    if (!env.KAGI_DB) {
      set.status = 404;
      return { error: "token pool is not configured" };
    }
    if (await limited(env.POW_LIMIT, request)) {
      set.status = 429;
      return { error: "slow down" };
    }
    const { status, ...result } = await redeem(env.KAGI_DB, body);
    set.status = status;
    return result;
  })
  .post("/m", async ({ body, set, headers, request }) => {
    set.headers["cache-control"] = "no-store";
    if (await limited(env.API_LIMIT, request)) {
      set.status = 429;
      return { suggestions: [] };
    }
    const place = readPlaceToken(body, headers);
    if (!place?.q) return { suggestions: [] };

    const found = await maps.placeSearch(place.q, place.lat, place.lng);
    if (!found) {
      set.status = 502;
      return { suggestions: [] };
    }
    return { suggestions: found.map((s) => [s.coords, s.name, s.place]) };
  })
  .post("/d", async ({ body, set, headers, request }) => {
    if (await limited(env.API_LIMIT, request)) {
      set.status = 429;
      return { name: "", lat: 0, lng: 0, place: null };
    }
    const place = readPlaceToken(body, headers);
    if (!place) return { name: "", lat: 0, lng: 0, place: null };
    const { q, lat, lng } = place;

    set.headers["cache-control"] = CACHE.short;
    if (!q || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return { name: q || "", lat: lat || 0, lng: lng || 0, place: null };
    }
    return await maps.enrichPlace(q, lat, lng);
  })
  .get("/go/v1/:token", async ({ params, set, redirect, request }) => {
    set.headers["cache-control"] = "no-store";
    set.headers["referrer-policy"] = "no-referrer";
    const token = env.JWT_SECRET
      ? await verifyLink(params.token, env.JWT_SECRET)
      : null;
    if (!token) {
      set.status = 400;
      return "bad link";
    }
    if (await limited(env.API_LIMIT, request)) {
      set.status = 429;
      return "slow down";
    }
    try {
      const url = await resolveToken(token, {
        clearance: braveClearance(),
      });
      if (url) return redirect(url, 302);
    } catch {}
    set.status = 502;
    return "couldn't open this link, try again";
  })
  .get("/s/*", async ({ params, request, set }) => {
    const file = params["*"];
    if (!/^[\w@.-]+(?:\/[\w@.-]+){0,2}$/.test(file) || file.includes("..")) {
      set.status = 404;
      return "not found";
    }

    const resp = await env.ASSETS.fetch(
      new Request(`https://assets/assets/${file}`, {
        headers: request.headers,
      }),
    );
    const out = new Response(resp.body, resp);
    if (!resp.ok && resp.status !== 304) return out;
    out.headers.set(
      "cache-control",
      /^(page-[\w-]+\.[0-9a-f]{12}\.(js|css)|undyne\/(undyne-[\d.]+-light\.onnx|vocab\.txt|ort-wasm-simd-threaded\.(wasm|mjs)|ort\.wasm\.min\.mjs)|fonts\/inter-var-v4\.woff2)$/.test(
        file,
      )
        ? CACHE.immutable
        : /\.(webp|png|svg|ico|gif|jpg)$/.test(file)
          ? CACHE.day
          : CACHE.revalidate,
    );
    return out;
  })
  .all("/*", async () => {
    const resp = await env.ASSETS.fetch(new Request("https://assets/404.html"));
    return new Response(resp.body, { status: 404, headers: resp.headers });
  })
  .compile();
