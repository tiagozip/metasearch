import { expect, test } from "bun:test";
import sha256Hex from "./sha256.js";

const enc = new TextEncoder();
const reference = async (s) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s))),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");

test("matches crypto.subtle for lengths around every padding boundary", async () => {
  for (const n of [0, 1, 54, 55, 56, 57, 63, 64, 65, 119, 120, 128, 200]) {
    const s = "a".repeat(n);
    expect(sha256Hex(enc.encode(s))).toBe(await reference(s));
  }
});

test("matches crypto.subtle for a challenge-shaped input", async () => {
  const s = `${"0cb9efa98438834d".repeat(8)}38785`;
  expect(sha256Hex(enc.encode(s))).toBe(await reference(s));
});
