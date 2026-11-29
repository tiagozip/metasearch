import { expect, test } from "bun:test";
import { formatResults, handleMessage } from "./mcp.js";

const fake = async () => ({
  status: 200,
  body: {
    query: "cats",
    type: "web",
    page: 0,
    more_results_available: true,
    results: {
      web: {
        results: [
          {
            title: "Cats",
            url: "https://example.com/cats",
            description: "<strong>all</strong> about cats",
            age: "1 day ago",
            meta_url: { hostname: "example.com" },
          },
        ],
      },
    },
  },
});

test("initialize echoes a supported version", async () => {
  const res = await handleMessage(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-03-26" },
    },
    fake,
  );
  expect(res.result.protocolVersion).toBe("2025-03-26");
  expect(res.result.serverInfo.name).toBe("metasearch");
});

test("notifications get no response", async () => {
  expect(
    await handleMessage(
      { jsonrpc: "2.0", method: "notifications/initialized" },
      fake,
    ),
  ).toBeNull();
});

test("tools/list returns the search tool", async () => {
  const res = await handleMessage(
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    fake,
  );
  expect(res.result.tools.map((t) => t.name)).toEqual(["search"]);
});

test("tools/call formats results", async () => {
  const res = await handleMessage(
    {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "search", arguments: { query: "cats" } },
    },
    fake,
  );
  const text = res.result.content[0].text;
  expect(text).toContain("1. Cats");
  expect(text).toContain("https://example.com/cats");
  expect(text).toContain("all about cats");
  expect(text).toContain("page 1");
});

test("search errors become tool errors", async () => {
  const res = await handleMessage(
    {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "search", arguments: {} },
    },
    async () => ({
      status: 400,
      body: { error: "missing required field: query" },
    }),
  );
  expect(res.result.isError).toBe(true);
});

test("unknown method and tool", async () => {
  expect(
    (await handleMessage({ jsonrpc: "2.0", id: 5, method: "nope" }, fake)).error
      .code,
  ).toBe(-32601);
  expect(
    (
      await handleMessage(
        { jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "x" } },
        fake,
      )
    ).error.code,
  ).toBe(-32602);
});

test("image results link the full image", () => {
  const text = formatResults({
    query: "q",
    type: "images",
    page: 0,
    results: [
      {
        title: "t",
        url: "https://p.com",
        properties: { url: "https://i.com/a.png" },
      },
    ],
  });
  expect(text).toContain("https://i.com/a.png");
  expect(text).toContain("page: https://p.com");
  expect(text).toContain("no more results");
});
