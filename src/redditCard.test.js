import { expect, test } from "bun:test";
import { redditCard } from "./redditCard.js";

const jpeg = () =>
  new Response("x", { headers: { "content-type": "image/jpeg" } });

test("finds the author and fetches their card", async () => {
  const urls = [];
  const card = await redditCard("rust", "15lr1do", async (url) => {
    urls.push(url);
    return url.includes("oembed")
      ? Response.json({ author_name: "Some-One" })
      : jpeg();
  });
  expect(card.ok).toBe(true);
  expect(urls[1]).toBe("https://share.redd.it/preview/user/Some-One");
});

test("never fetches for bad ids or odd author names", async () => {
  let calls = 0;
  const get = async () => {
    calls++;
    return Response.json({ author_name: "../../evil" });
  };
  expect(await redditCard("a/b", "15lr1do", get)).toBeNull();
  expect(await redditCard("rust", "../x", get)).toBeNull();
  expect(calls).toBe(0);
  expect(await redditCard("rust", "15lr1do", get)).toBeNull();
  expect(calls).toBe(1);
});

test("gives up quietly when reddit fails", async () => {
  const get = async () => {
    throw new Error("down");
  };
  expect(await redditCard("rust", "15lr1do", get)).toBeNull();
});
