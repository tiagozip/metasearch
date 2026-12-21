import { expect, test } from "bun:test";
import { decodeEntities } from "./entities.js";

test("decodes named, decimal and hex entities", () => {
  expect(decodeEntities("a &amp; b &#x27;c&#39; &#128512;&nbsp;d")).toBe(
    "a & b 'c' 😀 d",
  );
});

test("decodes once and survives bad input", () => {
  expect(decodeEntities("&amp;lt;b&amp;gt;")).toBe("&lt;b&gt;");
  expect(decodeEntities("&#99999999; &bogus;")).toBe("&#99999999; &bogus;");
  expect(decodeEntities(null)).toBe("");
});
