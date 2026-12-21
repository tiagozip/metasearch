import { expect, test } from "bun:test";
import { targetUrl } from "../../public/web/target.js";
import { siteOf } from "./domain.js";
import { parseArcgis, parsePhoton, rerankByQueryContext } from "./maps.js";
import { ddgRegion } from "./regions.js";
import { fmtDate } from "./wiki.js";

test("wikidata dates keep ancient years and eras", () => {
  expect(fmtDate("-0044-03-15T00:00:00Z", 11)).toBe("15 March 44 BC");
  expect(fmtDate("+0014-08-19T00:00:00Z", 11)).toBe("19 August 14");
  expect(fmtDate("-0100-07-00T00:00:00Z", 9)).toBe("100 BC");
  expect(fmtDate("+1955-02-24T00:00:00Z", 11)).toBe("24 February 1955");
  expect(fmtDate("+1976-04-00T00:00:00Z", 10)).toContain("1976");
});

test("wikidata decades and centuries aren't shown as exact years", () => {
  expect(fmtDate("+1965-00-00T00:00:00Z", 8)).toBe("1960s");
  expect(fmtDate("-0500-00-00T00:00:00Z", 7)).toBe("5th century BC");
  expect(fmtDate("+1201-00-00T00:00:00Z", 7)).toBe("13th century");
  expect(fmtDate("+2001-00-00T00:00:00Z", 7)).toBe("21st century");
});

test("siteOf groups by site, not by public suffix", () => {
  expect(siteOf("www.bbc.co.uk")).toBe("bbc.co.uk");
  expect(siteOf("news.bbc.co.uk")).toBe("bbc.co.uk");
  expect(siteOf("tiago.github.io")).toBe("tiago.github.io");
  expect(siteOf("en.wikipedia.org")).toBe("wikipedia.org");
});

test("ddgRegion maps country codes to duckduckgo regions", () => {
  expect(ddgRegion("gb")).toBe("uk-en");
  expect(ddgRegion("de")).toBe("de-de");
  expect(ddgRegion("zz")).toBe("wt-wt");
  expect(ddgRegion()).toBe("wt-wt");
});

test("parsePhoton names places and drops duplicates", () => {
  const cafe = {
    properties: {
      name: "Starbucks",
      housenumber: "79",
      street: "Rua de Santa Justa",
      city: "Lisbon",
      country: "Portugal",
    },
    geometry: { coordinates: [-9.13, 38.71] },
  };
  const house = {
    properties: { housenumber: "5", street: "Main St", city: "Reno" },
    geometry: { coordinates: [-119.8, 39.5] },
  };
  expect(parsePhoton({ features: [cafe, cafe, house] })).toEqual([
    {
      name: "Starbucks",
      place: "79 Rua de Santa Justa, Lisbon, Portugal",
      coords: [-9.13, 38.71],
    },
    { name: "5 Main St", place: "Reno", coords: [-119.8, 39.5] },
  ]);
  expect(parsePhoton(null)).toEqual([]);
});

test("targetUrl recovers the address behind a cloaked link", () => {
  const cloaked = (hostname, display_url, original) => ({
    url: "/go/v1/token",
    display_url,
    meta_url: { hostname },
    thumbnail: { original },
  });
  expect(
    targetUrl(cloaked("finance.yahoo.com", "finance.yahoo.com › quote › AAPL")),
  ).toBe("https://finance.yahoo.com/quote/AAPL");
  expect(
    targetUrl(
      cloaked(
        "www.youtube.com",
        "youtube.com › watch",
        "https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg",
      ),
    ),
  ).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  expect(targetUrl({ url: "https://example.com/a" })).toBe(
    "https://example.com/a",
  );
});

test("parseArcgis names businesses and addresses", () => {
  const location = { x: -9.14, y: 38.72 };
  expect(
    parseArcgis({
      candidates: [
        {
          address: "Lisboa",
          location,
          attributes: { PlaceName: "", LongLabel: "Lisboa, PRT" },
        },
        {
          address: "Cafe",
          location,
          attributes: { PlaceName: "Cafe", Place_addr: "Rua A, Lisboa" },
        },
      ],
    }),
  ).toEqual([
    { name: "Lisboa", place: "Lisboa, PRT", coords: [-9.14, 38.72] },
    { name: "Cafe", place: "Rua A, Lisboa", coords: [-9.14, 38.72] },
  ]);
  expect(parseArcgis(null)).toEqual([]);
});

test("places named exactly like the search come first", () => {
  const metro = { name: "Lisbonne - Monceau", place: "Rue de Lisbonne, Paris" };
  const city = { name: "Lisbon", place: "Portugal" };
  expect(rerankByQueryContext([metro, city], "lisbon")).toEqual([city, metro]);
});
