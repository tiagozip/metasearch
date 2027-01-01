import { expect, test } from "bun:test";
import { shapePlaces, shapeRecipes } from "./cards.js";
import { openSearch, shapeSuggestions, suggest } from "./suggest.js";

const after = (ms, value) => new Promise((r) => setTimeout(() => r(value), ms));

test("places and recipes keep only what the cards show", () => {
  const places = shapePlaces({
    results: Array.from({ length: 95 }, () => ({
      title: "Forno",
      pictures: { results: ["x".repeat(5000)] },
      postal_address: { displayAddress: "Lisboa" },
      opening_hours: { current_day: [{ opens: "12:00", closes: "14:45" }] },
      coordinates: { lat: 1, lng: 2 },
    })),
  });
  expect(places.results).toHaveLength(12);
  expect(places.results[0].hours).toEqual([["12:00", "14:45"]]);
  expect(JSON.stringify(places).length).toBeLessThan(4000);
  expect(shapePlaces(null)).toBeNull();
  const recipes = shapeRecipes([
    { title: "a", url: "https://a", instructions: ["x"] },
  ]);
  expect(recipes.results[0].instructions).toBeUndefined();
});

test("suggest uses the backup when the primary fails or stalls", async () => {
  const backup = async () => [{ query: "b" }];
  const fail = async () => {
    throw new Error("429");
  };
  expect(await suggest("q", { primary: fail, backup })).toEqual([
    { query: "b" },
  ]);
  const started = Date.now();
  const stalled = await suggest("q", {
    primary: () => after(5000, [{ query: "late" }]),
    backup,
  });
  expect(stalled).toEqual([{ query: "b" }]);
  expect(Date.now() - started).toBeLessThan(2200);
});

test("suggest skips the backup when the primary is quick", async () => {
  let asked = false;
  const out = await suggest("q", {
    primary: async () => [{ query: "a" }, { query: "a" }],
    backup: async () => {
      asked = true;
      return [];
    },
  });
  expect(out).toEqual([{ query: "a" }]);
  expect(asked).toBe(false);
});

test("opensearch format lines up queries and descriptions", () => {
  const list = shapeSuggestions([
    "li",
    ["lima", { q: "liverpool", is_entity: true, desc: "club" }],
  ]);
  expect(openSearch("li", list)).toEqual([
    "li",
    ["lima", "liverpool"],
    ["", "club"],
    [],
  ]);
});
