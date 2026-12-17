import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { isChallenge, parseDdgHtml } from "./ddg.js";

const fixture = readFileSync(
  new URL("./fixtures/ddg.html", import.meta.url),
  "utf8",
);

test("parses title, direct url and snippet from the html endpoint", () => {
  const results = parseDdgHtml(fixture);
  expect(results.length).toBe(3);
  for (const r of results) {
    expect(r.title.length).toBeGreaterThan(0);
    expect(r.url).toMatch(/^https?:\/\//);
    expect(r.snippet.length).toBeGreaterThan(0);
    expect(r.snippet).not.toContain("<");
  }
  expect(results[0].url).toContain("wikipedia.org");
});

test("skips ads and non-http links", () => {
  const html =
    '<div class="result results_links result--ad"><a class="result__a" href="https://ad.example/">Ad</a></div>' +
    '<div class="result results_links"><a class="result__a" href="javascript:x">Bad</a></div>';
  expect(parseDdgHtml(html)).toEqual([]);
});

test("skips duckduckgo's sponsored-link redirector", () => {
  const html =
    '<div class="result results_links"><a class="result__a" href="https://duckduckgo.com/y.js?ad_domain=x">Sponsored</a></div>';
  expect(parseDdgHtml(html)).toEqual([]);
});

test("recognises the captcha page", () => {
  expect(
    isChallenge(
      '<form id="challenge-form" action="//duckduckgo.com/anomaly.js">',
    ),
  ).toBe(true);
  expect(isChallenge(fixture)).toBe(false);
});
