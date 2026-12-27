import { expect, test } from "bun:test";
import {
  canLead,
  createGuess,
  isWhole,
  pauseFor,
} from "../public/assets/lead.js";

const known = ["lisbon tram 28", "lisbon weather"];

test("only whole known words count as finished", () => {
  expect(isWhole("lisbon", known)).toBe(true);
  expect(isWhole("Lisbon tram 28", known)).toBe(true);
  expect(isWhole("lisbon tr", known)).toBe(false);
  expect(isWhole("lisbon", [])).toBe(false);
});

test("the pause follows the typist and stays in bounds", () => {
  expect(pauseFor([200, 200, 200], "lisbon weather", known)).toBe(300);
  expect(pauseFor([40, 40, 40], "lisbon weather", known)).toBe(160);
  expect(pauseFor([900, 900, 900], "lisbon weather", known)).toBe(600);
  expect(pauseFor([], "lisbon weather", known)).toBe(360);
});

test("a first word that usually continues waits longer", () => {
  expect(pauseFor([200, 200, 200], "lisbon", known)).toBeCloseTo(440);
  expect(pauseFor([40, 40, 40], "lisbon", known)).toBe(320);
  expect(pauseFor([200, 200, 200], "gmail", ["gmail"])).toBe(300);
});

test("half a known word never starts, unknown text waits", () => {
  expect(pauseFor([200], "lisbon tr", known)).toBe(Infinity);
  expect(pauseFor([200], "zzqx", known)).toBe(700);
  expect(pauseFor([200], "zzqx", [])).toBe(700);
});

test("bangs and lucky searches never start early", () => {
  expect(canLead("!g cats")).toBe(false);
  expect(canLead("cats !")).toBe(false);
  expect(canLead("\\cats")).toBe(false);
  expect(canLead("c")).toBe(false);
  expect(canLead("cats")).toBe(true);
});

test("a guess needs the same top suggestion three letters in a row", () => {
  const guess = createGuess();
  const list = ["mount everest", "mount etna"];
  expect(guess("moun", ["mountain", "mount everest"])).toBeUndefined();
  expect(guess("mount", list)).toBeUndefined();
  expect(guess("mount", list)).toBeUndefined();
  expect(guess("mount e", list)).toBeUndefined();
  expect(guess("mount ev", list)).toBe("mount everest");
  expect(guess("mount x", list)).toBeUndefined();
});

test("a guess never repeats the typed text", () => {
  const guess = createGuess();
  for (const text of ["pyth", "pytho", "python", "python "])
    expect(guess(text, [text.trim()])).toBeUndefined();
});
