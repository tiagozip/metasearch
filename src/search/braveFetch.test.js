import { afterEach, describe, expect, test } from "bun:test";
import { takeChallenge } from "./braveClearance.js";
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
});

describe("braveFetch", () => {
  test("probes HTML on __data.json 429 and forwards PoW wall when challenge is present", async () => {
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

  test("burns rejected clearance token on __data.json 429 and retries with next token", async () => {
    const seenCookies = [];
    globalThis.fetch = async (_url, opts) => {
      const cookie = opts.headers.Cookie || "";
      seenCookies.push(cookie);
      if (cookie.includes("bad-tok"))
        return new Response("<html>Request refused</html>", { status: 429 });
      return new Response('{"type":"data","nodes":[]}', { status: 200 });
    };

    const db = fakeDb(["bad-tok", "good-tok"]);
    const resp = await braveFetch(
      "https://search.brave.com/search?q=test&source=web",
      { data: true, attempts: 1, clearance: { db } },
    );
    expect(resp.status).toBe(200);
    expect(db.tokens).toEqual(["good-tok"]);
    expect(seenCookies).toHaveLength(2);
    expect(seenCookies[0]).toContain("bad-tok");
    expect(seenCookies[1]).toContain("good-tok");
  });
});
