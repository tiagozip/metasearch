import { expect, mock, test } from "bun:test";

const calls = [];
const page = (url) => ({
  more_results_available: false,
  results: { web: { results: [{ title: url, url }] }, mixed: [] },
});
let startpageFails = false;

mock.module("./mixed.js", () => ({
  default: async () => {
    calls.push("brave");
    return page("https://brave-only.com/");
  },
}));
mock.module("./startpage.js", () => ({
  default: async () => {
    calls.push("startpage");
    if (startpageFails)
      throw Object.assign(new Error("startpage 429"), { blocked: true });
    return page("https://startpage-only.com/");
  },
}));
// stub the network, not ./ddgAnswer.js: bun keeps module mocks for the whole
// run, which would break ddgAnswer.test.js when both files run together
globalThis.fetch = async () => ({
  ok: true,
  text: async () =>
    JSON.stringify({
      Heading: "Answer",
      AbstractText: "An answer.",
      AbstractURL: "https://example.com/answer",
    }),
});

const { runSearch } = await import("./run.js");

test("all queries every engine and merges their results", async () => {
  const out = await runSearch({
    query: "rice",
    engines: ["all", "brave", "startpage"],
  });
  expect(calls.sort()).toEqual(["brave", "startpage"]);
  expect(out.engine).toBe("all");
  expect(out.engines_used).toEqual(["brave", "startpage"]);
  expect(out.results.web.results.map((x) => x.url)).toEqual([
    "https://brave-only.com/",
    "https://startpage-only.com/",
  ]);
  expect(out.fallback_from).toBeUndefined();
});

test("one engine failing still returns the others and reports why", async () => {
  startpageFails = true;
  const out = await runSearch({
    query: "rice",
    engines: ["all", "brave", "startpage"],
  });
  expect(out.results.web.results).toHaveLength(1);
  expect(out.engines_used).toEqual(["brave"]);
  expect(out.engines_failed).toEqual([
    { engine: "startpage", reason: "is rate limited" },
  ]);
  expect(out.search_error).toBeUndefined();
});

test("the duckduckgo answer fills an empty infobox on page 0 only", async () => {
  const first = await runSearch({ query: "rice", engines: ["all", "brave"] });
  expect(first.results.infobox.results[0].source).toBe("duckduckgo");
  expect(first.answer_from).toBe("duckduckgo");
  const second = await runSearch({
    query: "rice",
    page: 1,
    engines: ["all", "brave"],
  });
  expect(second.answer_from).toBeUndefined();
});

test("a plain engine list still behaves as fallback, not aggregation", async () => {
  calls.length = 0;
  const out = await runSearch({
    query: "rice",
    engines: ["brave", "startpage"],
  });
  expect(calls).toEqual(["brave"]);
  expect(out.engine).toBe("brave");
  expect(out.answer_from).toBeUndefined();
});

test("active filters leave out the engines that cannot honor them", async () => {
  startpageFails = false;
  calls.length = 0;
  const out = await runSearch({
    query: "rice",
    engines: ["all", "brave", "startpage"],
    safe: "strict",
  });
  expect(calls).toEqual(["brave"]);
  expect(out.engines_used).toEqual(["brave"]);
  expect(out.engines_failed).toEqual([]);
  calls.length = 0;
  await runSearch({
    query: "rice",
    engines: ["all", "brave", "startpage"],
    time: "pw",
  });
  expect(calls).toEqual(["brave"]);
});
