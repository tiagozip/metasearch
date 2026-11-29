import { expect, test } from "bun:test";
import markCloaked, { absolutize, destinationOf } from "./uncloak.js";

test("destinationOf reads the real link from brave's redirect page", () => {
  const html =
    '<p>sending you to <strong class="host svelte-1">x.com</strong>: <a class="destination svelte-12edz7s" href="https://www.merriam-webster.com/dictionary/hi?a=1&amp;b=2">https://www.merriam-webster.com/dictionary/hi</a></p>';
  expect(destinationOf(html)).toBe(
    "https://www.merriam-webster.com/dictionary/hi?a=1&b=2",
  );
});

test("destinationOf rejects non-http destinations and missing links", () => {
  expect(
    destinationOf('<a class="destination" href="javascript:alert(1)">'),
  ).toBe(null);
  expect(destinationOf("<p>nothing here</p>")).toBe(null);
});

test("markCloaked labels cloaked links and leaves normal ones alone", () => {
  const data = markCloaked({
    results: [
      {
        url: "/go/v1/abcdefghijklmnopqrstuv",
        meta_url: {
          hostname: "www.merriam-webster.com",
          path: "› dictionary  › hi",
        },
        cluster: [{ url: "/go/v1/zyxwvutsrqponmlkjihgfe" }],
      },
      { url: "https://example.com/a", meta_url: { hostname: "example.com" } },
    ],
  });
  const [cloaked, plain] = data.results;
  expect(cloaked.display_url).toBe("merriam-webster.com › dictionary › hi");
  expect(cloaked.cluster[0].display_url).toBe(
    "merriam-webster.com › dictionary › hi",
  );
  expect(cloaked.meta_url.path).toBe(undefined);
  expect(plain.display_url).toBe(undefined);
});

test("absolutize points cloaked links at our own domain", () => {
  const out = absolutize(
    {
      results: [
        { url: "/go/v1/abcdefghijklmnopqrstuv" },
        { url: "https://a.com" },
      ],
    },
    "https://search.tiago.zip",
  );
  expect(out.results[0].url).toBe(
    "https://search.tiago.zip/go/v1/abcdefghijklmnopqrstuv",
  );
  expect(out.results[1].url).toBe("https://a.com");
});
