import { expect, test } from "bun:test";
import {
  calculateScore,
  mergeRuns,
  rebuildMixed,
  resultKey,
} from "./aggregate.js";

const web = (...items) => ({ results: { web: { results: items } } });
const r = (url, extra = {}) => ({ title: url, url, ...extra });

test("resultKey matches a cloaked brave link to the same real link", () => {
  const cloaked = { url: "/go/v1/abc", display_url: "example.com › a › b" };
  expect(resultKey(cloaked)).toBe(resultKey(r("https://www.example.com/a/b/")));
});

test("resultKey drops tracking params but keeps identifying ones", () => {
  expect(resultKey(r("https://x.com/p?utm_source=a"))).toBe("x.com/p");
  expect(resultKey(r("https://x.com/watch?v=1"))).toBe("x.com/watch?v=1");
});

test("a result found by two engines outranks one found by a single engine", () => {
  const out = mergeRuns([
    {
      engine: "brave",
      data: web(r("https://a.com/"), r("https://shared.com/")),
    },
    {
      engine: "startpage",
      data: web(r("https://b.com/"), r("https://shared.com/")),
    },
  ]);
  expect(out[0].url).toBe("https://shared.com/");
  expect(out[0].engines).toEqual(["brave", "startpage"]);
  expect(out.map((x) => x.url)).toEqual([
    "https://shared.com/",
    "https://a.com/",
    "https://b.com/",
  ]);
});

test("two cloaked results of one engine are never merged on a lossy key", () => {
  const cloakedLink = (token) => ({
    title: token,
    url: `/go/v1/${token}`,
    display_url: "youtube.com › watch",
  });
  const out = mergeRuns([
    { engine: "brave", data: web(cloakedLink("aaa"), cloakedLink("bbb")) },
  ]);
  expect(out).toHaveLength(2);
});

test("the first engine's entry is kept and an empty snippet is filled", () => {
  const out = mergeRuns([
    {
      engine: "brave",
      data: web(r("https://a.com/", { description: "", age: "1d" })),
    },
    {
      engine: "kagi",
      data: web(r("https://a.com/", { snippet: "from kagi" })),
    },
  ]);
  expect(out).toHaveLength(1);
  expect(out[0].age).toBe("1d");
  expect(out[0].description).toBe("from kagi");
});

test("rebuildMixed pads web slots but leaves an empty layout empty", () => {
  const mixed = [{ type: "web" }, { type: "news" }, { type: "web" }];
  expect(rebuildMixed(mixed, 5).filter((m) => m.type === "web")).toHaveLength(
    5,
  );
  expect(rebuildMixed(mixed, 1)).toBe(mixed);
  expect(rebuildMixed([], 5)).toEqual([]);
});

test("score is weight x occurrences x sum of 1/position, as in SearXNG", () => {
  expect(calculateScore(["brave"], [1])).toBe(1);
  expect(calculateScore(["brave"], [4])).toBe(0.25);
  // two engines, positions 1 and 3: 1 * 2 * (1/1 + 1/3)
  expect(calculateScore(["brave", "kagi"], [1, 3])).toBeCloseTo(
    2 * (1 + 1 / 3),
  );
});

test("a duplicate keeps the longer title and content and fills gaps", () => {
  const out = mergeRuns([
    {
      engine: "kagi",
      data: web(r("https://a.com/x", { title: "Short", snippet: "tiny" })),
    },
    {
      engine: "startpage",
      data: web(
        r("https://www.a.com/x/", {
          title: "A much longer title",
          snippet: "a much longer snippet",
          age: "2d",
        }),
      ),
    },
  ]);
  expect(out).toHaveLength(1);
  expect(out[0].title).toBe("A much longer title");
  expect(out[0].description).toBe("a much longer snippet");
  expect(out[0].age).toBe("2d");
});

test("http is upgraded to https when another engine saw https", () => {
  const out = mergeRuns([
    { engine: "kagi", data: web(r("http://a.com/x")) },
    { engine: "startpage", data: web(r("https://a.com/x")) },
  ]);
  expect(out[0].url).toBe("https://a.com/x");
});

test("only a result that came from brave is flagged as html", () => {
  const out = mergeRuns([
    {
      engine: "brave",
      data: web(r("https://a.com/", { description: "<b>x</b>" })),
    },
    {
      engine: "startpage",
      data: web(r("https://b.com/", { snippet: "plain" })),
    },
  ]);
  expect(out.find((x) => x.url === "https://a.com/").desc_html).toBe(true);
  expect(out.find((x) => x.url === "https://b.com/").desc_html).toBe(false);
});

test("same host and same title from two engines match even when the keys differ", () => {
  const out = mergeRuns([
    {
      engine: "brave",
      data: web({
        title: "Install Docker Engine on Ubuntu | Docker Docs",
        url: "/go/v1/tok",
        display_url: "docs.docker.com › engine › install",
      }),
    },
    {
      engine: "startpage",
      data: web(
        r("https://docs.docker.com/desktop/setup/install/linux/ubuntu/", {
          title: "Install Docker Engine on Ubuntu | Docker Docs",
        }),
      ),
    },
  ]);
  expect(out).toHaveLength(1);
  expect(out[0].engines).toEqual(["brave", "startpage"]);
});

test("same title on different hosts is not merged", () => {
  const t = "How to install Docker on Ubuntu 24.04";
  const out = mergeRuns([
    { engine: "brave", data: web(r("https://a.com/x", { title: t })) },
    { engine: "startpage", data: web(r("https://b.com/y", { title: t })) },
  ]);
  expect(out).toHaveLength(2);
});

test("paths that differ only in case are different pages", () => {
  expect(resultKey({ url: "https://example.com/Manual" })).not.toBe(
    resultKey({ url: "https://example.com/manual" }),
  );
  expect(resultKey({ url: "https://EXAMPLE.com/a" })).toBe(
    resultKey({ url: "https://example.com/a" }),
  );
});
