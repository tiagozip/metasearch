import { afterEach, describe, expect, test } from "bun:test";
import { clearSession, getSession, takeChallenge } from "./braveClearance.js";
import braveFetch from "./braveFetch.js";

const origFetch = globalThis.fetch;

const fakeDb = (initialTokens = []) => {
  const tokens = [...initialTokens];
  return {
    tokens,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes("SELECT value"))
                return tokens.length ? { value: tokens[0] } : null;
              if (sql.includes("count(*)")) return { n: tokens.length };
              return null;
            },
            async run() {
              if (sql.includes("DELETE FROM brave_clearance")) {
                const idx = tokens.indexOf(args[0]);
                if (idx >= 0) tokens.splice(idx, 1);
              }
              return { success: true };
            },
          };
        },
      };
    },
  };
};

const challengeHtml = `<html><script>kit.start(app, el, { data: [{ type: "data", data: { challengeSet: { set_token: "abcdef12", tokens: ["01234567"], zero_count: 1, solution_limit: 100, hash_function_params: { iterations: 2, memory_size: 512, hash_length: 32, parallelism: 1 } } } }] })</script></html>`;

afterEach(() => {
  globalThis.fetch = origFetch;
  takeChallenge(60_000);
  clearSession();
});

describe("braveFetch", () => {
  test("probes HTML on __data.json 429 and forwards PoW wall when no tokens remain", async () => {
    const urls = [];
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      if (String(url).includes("__data.json"))
        return new Response("<html>Request refused</html>", { status: 429 });
      return new Response(challengeHtml, { status: 429 });
    };

    const db = fakeDb([]);
    let caught = null;
    try {
      await braveFetch("https://search.brave.com/search?q=test&source=web", {
        data: true,
        attempts: 2,
        clearance: { db },
      });
    } catch (e) {
      caught = e;
    }

    expect(caught?.status).toBe(429);
    expect(caught?.blocked).toBe(true);
    expect(caught?.pow).toBe(true);
    expect(urls).toEqual([
      "https://search.brave.com/search/__data.json?q=test&source=web&x-sveltekit-invalidated=01",
      "https://search.brave.com/search?q=test&source=web",
    ]);
    expect(takeChallenge(60_000)?.set_token).toBe("abcdef12");
  });

  test("redeems clearance token on HTML when __data.json 429s, burns spent token, and caches session", async () => {
    const calls = [];
    globalThis.fetch = async (url, opts) => {
      calls.push({ url: String(url), cookie: opts.headers.Cookie || "" });
      if (String(url).includes("__data.json"))
        return new Response("<html>Request refused</html>", { status: 429 });
      if ((opts.headers.Cookie || "").includes("good-tok")) {
        return new Response("<html>ok serp</html>", {
          status: 200,
          headers: {
            "set-cookie":
              "__Secure-token#brave-search-captcha=; Max-Age=0, __Secure-session#brave-search-captcha=sess123; Max-Age=60",
          },
        });
      }
      return new Response(challengeHtml, { status: 429 });
    };

    const db = fakeDb(["bad-tok", "good-tok"]);
    const resp = await braveFetch(
      "https://search.brave.com/search?q=test&source=web",
      { data: true, attempts: 1, clearance: { db } },
    );
    expect(resp.status).toBe(200);
    expect(await resp.text()).toBe("<html>ok serp</html>");
    expect(db.tokens).toEqual([]);
    expect(getSession()).toBe("__Secure-session#brave-search-captcha=sess123");
    expect(calls[0].url).toContain("__data.json");
    expect(calls[0].cookie).not.toContain("__Secure-token");
    expect(calls[1].url).toBe(
      "https://search.brave.com/search?q=test&source=web",
    );
    expect(calls[1].cookie).toContain("bad-tok");
    expect(calls[2].url).toBe(
      "https://search.brave.com/search?q=test&source=web",
    );
    expect(calls[2].cookie).toContain("good-tok");
  });

  test("returns HTML directly if __data.json 429s but HTML probe succeeds", async () => {
    globalThis.fetch = async (url) => {
      if (String(url).includes("__data.json"))
        return new Response("<html>Request refused</html>", { status: 429 });
      return new Response("<html>ok serp</html>", { status: 200 });
    };

    const resp = await braveFetch(
      "https://search.brave.com/search?q=test&source=web",
      { data: true, attempts: 1 },
    );
    expect(resp.status).toBe(200);
    expect(await resp.text()).toBe("<html>ok serp</html>");
  });
});
