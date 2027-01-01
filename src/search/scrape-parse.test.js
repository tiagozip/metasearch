import { describe, expect, test } from "bun:test";
import { parseBing, parseBingRss, realUrl } from "./bing.js";
import { parseDdg } from "./ddg.js";
import { infoboxRows, offTopic, parseNewsRss, parseYouTube } from "./extras.js";

const bingBlock = (url, title, body) =>
  `<li class="b_algo" data-id><div class="b_tpcn"><div class="tptt">Example</div></div><h2><a href="https://www.bing.com/ck/a?!&amp;&amp;p=x&amp;u=a1${btoa(url).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")}&amp;ntb=1">${title}</a></h2><div class="b_caption"><p class="b_lineclamp2"><span class="news_dt">5 days ago</span>&nbsp;&#0183;&#32;${body}</p></div></li>`;

describe("bing", () => {
  test("decodes ck/a redirect urls", () => {
    expect(
      realUrl(
        `https://www.bing.com/ck/a?u=a1${btoa("https://example.com/a?b=1").replace(/=+$/, "")}`,
      ),
    ).toBe("https://example.com/a?b=1");
  });

  test("parses results with age and bold terms", () => {
    const { results, more } = parseBing(
      `${bingBlock("https://example.com/", "Hello &amp; world", "a <strong>bread</strong> recipe")}<li class="b_pag"><a class="sb_pagN" href="#">Next</a></li>`,
    );
    expect(more).toBe(true);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      title: "Hello & world",
      url: "https://example.com/",
      age: "5 days ago",
      description: "a <strong>bread</strong> recipe",
      profile: { name: "Example" },
    });
  });

  test("parses bing rss fallback items", () => {
    const { results, more } = parseBingRss(
      `<rss><channel><item><title>TypeScript &amp; Docs</title><link>https://www.typescriptlang.org/</link><description>Typed JS</description></item></channel></rss>`,
    );
    expect(more).toBe(false);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      title: "TypeScript & Docs",
      url: "https://www.typescriptlang.org/",
      description: "Typed JS",
    });
  });

  test("flags poisoned pages", () => {
    const r = (title) => ({ title, description: "", url: "https://x.org/" });
    const junk = ["Global Risks Report", "Ericsson", "Billy Mawasha", "Voting"];
    const good = [
      "How to Bake Bread",
      "Bread recipe",
      "Baking bread 101",
      "Sourdough bread",
    ];
    expect(offTopic("how to bake bread", junk.map(r))).toBe(true);
    expect(offTopic("how to bake bread", good.map(r))).toBe(false);
    expect(offTopic("radiohead", junk.slice(0, 2).map(r))).toBe(false);
  });
});

describe("duckduckgo", () => {
  const html = `<div class="result results_links"><h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fen.wikipedia.org%2Fwiki%2FRadiohead&amp;rut=1">Radiohead - Wikipedia</a></h2><a class="result__snippet" href="#"><b>Radiohead&#x27;s</b> experimental approach</a></div><div class="result result--ad"><a class="result__a" href="https://duckduckgo.com/y.js?ad=1">Ad</a></div><input type="submit" class='btn btn--alt' value="Next" />`;
  const lite = `<a rel="nofollow" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.radiohead.com%2F&amp;rut=2" class='result-link'>RADIOHEAD.COM</a></td></tr><tr><td class='result-snippet'> shows in <b>Japan</b> </td>`;

  test("parses the html endpoint and skips ads", () => {
    const { results, more } = parseDdg(html);
    expect(more).toBe(true);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      title: "Radiohead - Wikipedia",
      url: "https://en.wikipedia.org/wiki/Radiohead",
      description: "<strong>Radiohead's</strong> experimental approach",
    });
  });

  test("parses the lite endpoint", () => {
    const { results } = parseDdg(lite);
    expect(results[0]).toMatchObject({
      url: "https://www.radiohead.com/",
      description: "shows in <strong>Japan</strong>",
    });
  });
});

describe("extras", () => {
  test("reads wikipedia infobox rows", () => {
    const rows = infoboxRows(
      `<table class="infobox vcard"><tr><th colspan="2" class="infobox-header">Background information</th></tr><tr><th scope="row" class="infobox-label">Origin</th><td class="infobox-data"><a href="/wiki/Abingdon-on-Thames" title="x">Abingdon</a>, England<sup class="reference">[1]</sup></td></tr><tr><th class="infobox-label">Genres</th><td class="infobox-data"><ul><li>Art rock</li><li>alternative</li></ul></td></tr><tr><th class="infobox-header">Empty</th></tr></table>`,
    );
    expect(rows).toEqual([
      ["<span><strong>Background information</strong></span>", null],
      [
        "Origin",
        "<a href='https://en.wikipedia.org/wiki/Abingdon-on-Thames'>Abingdon</a>, England",
      ],
      ["Genres", "Art rock<br>alternative"],
    ]);
  });

  test("reads youtube videos", () => {
    const data = {
      contents: [
        {
          videoRenderer: {
            videoId: "abc",
            title: { runs: [{ text: "Creep" }] },
            lengthText: { simpleText: "3:56" },
            ownerText: { runs: [{ text: "Radiohead" }] },
            publishedTimeText: { simpleText: "15 years ago" },
          },
        },
      ],
    };
    const [v] = parseYouTube(
      `<script>var ytInitialData = ${JSON.stringify(data)};</script>`,
    );
    expect(v).toMatchObject({
      title: "Creep",
      url: "https://www.youtube.com/watch?v=abc",
      age: "15 years ago",
      video: { duration: "3:56", creator: "Radiohead" },
    });
  });

  test("reads bing news rss", () => {
    const date = new Date(Date.now() - 2 * 3600e3).toUTCString();
    const [n] = parseNewsRss(
      `<item><title>Big news</title><link>http://www.bing.com/news/apiclick.aspx?url=https%3a%2f%2fexample.com%2fstory&amp;c=1</link><description>text</description><pubDate>${date}</pubDate><News:Source>Example</News:Source></item>`,
    );
    expect(n).toMatchObject({
      title: "Big news",
      url: "https://example.com/story",
      age: "2 hours ago",
      profile: { name: "Example" },
    });
  });
});
