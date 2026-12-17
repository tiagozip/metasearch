import { expect, test } from "bun:test";
import ddgAnswer from "./ddgAnswer.js";

const reply =
  (body, ok = true) =>
  async () => ({ ok, text: async () => JSON.stringify(body) });

test("maps an Instant Answer into the infobox shape the page reads", async () => {
  globalThis.fetch = reply({
    Heading: "Rust (programming language)",
    Entity: "programming language",
    AbstractText: "Rust is a language.",
    AbstractURL: "https://en.wikipedia.org/wiki/Rust_(programming_language)",
    Infobox: {
      content: [
        { data_type: "string", label: "Platform", value: "Cross-platform" },
        { data_type: "twitter_profile", label: "X", value: "rustlang" },
      ],
    },
  });
  const box = await ddgAnswer("rust");
  const info = box.results[0];
  expect(info.title).toBe("Rust (programming language)");
  expect(info.long_desc).toBe("Rust is a language.");
  expect(info.attributes).toEqual([["Platform", "Cross-platform"]]);
  // the page calls .length on these, so they must exist
  expect(info.ratings).toEqual([]);
  expect(info.profiles).toEqual([]);
  expect(info.images).toEqual([]);
});

test("returns null when there is no abstract, on http errors and for empty queries", async () => {
  globalThis.fetch = reply({ Heading: "", AbstractText: "" });
  expect(await ddgAnswer("asdf")).toBeNull();
  globalThis.fetch = reply({}, false);
  expect(await ddgAnswer("rust")).toBeNull();
  expect(await ddgAnswer("")).toBeNull();
});

test("a non-http abstract url is dropped", async () => {
  globalThis.fetch = reply({
    Heading: "X",
    AbstractText: "y",
    AbstractURL: "javascript:alert(1)",
  });
  expect((await ddgAnswer("x")).results[0].url).toBeNull();
});
