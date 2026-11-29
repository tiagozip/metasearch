const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const TOOL = {
  name: "search",
  description:
    "Search the web, images or news. Returns titles, urls and snippets. Use page to get more results.",
  inputSchema: {
    type: "object",
    properties: {
      query: { type: "string" },
      type: { type: "string", enum: ["web", "images", "news"] },
      page: { type: "integer", minimum: 0 },
    },
    required: ["query"],
  },
  annotations: { readOnlyHint: true, openWorldHint: true },
};

const clip = (text, max) => {
  const flat = String(text || "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

export const formatResults = (data) => {
  const list = Array.isArray(data.results)
    ? data.results
    : (data.results?.web?.results ?? []);
  const lines = list.map((r, i) => {
    const meta = [r.age, r.source, r.meta_url?.hostname]
      .filter(Boolean)
      .join(" · ");
    const link = data.type === "images" ? (r.properties?.url ?? r.url) : r.url;
    return [
      `${i + 1}. ${clip(r.title, 200)}`,
      link,
      meta,
      clip(r.description, 400),
      data.type === "images" && r.url !== link ? `page: ${r.url}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  });
  const head = `${data.type} results for "${data.query}", page ${data.page}`;
  if (!lines.length) return `${head}: nothing found`;
  const tail = data.more_results_available
    ? `more results available, call again with page ${data.page + 1}`
    : "no more results";
  return `${head}\n\n${lines.join("\n\n")}\n\n${tail}`;
};

const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => ({
  jsonrpc: "2.0",
  id,
  error: { code, message },
});

export const handleMessage = async (msg, search) => {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") {
    return fail(null, -32600, "invalid request");
  }
  const { id, method, params } = msg;
  if (id === undefined) return null;

  if (method === "initialize") {
    const asked = params?.protocolVersion;
    return ok(id, {
      protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
      capabilities: { tools: {} },
      serverInfo: { name: "metasearch", version: "1.0.0" },
    });
  }
  if (method === "ping") return ok(id, {});
  if (method === "tools/list") return ok(id, { tools: [TOOL] });
  if (method !== "tools/call") return fail(id, -32601, "method not found");
  if (params?.name !== TOOL.name) return fail(id, -32602, "unknown tool");

  const args = params.arguments ?? {};
  const { status, body } = await search({
    query: args.query,
    type: args.type,
    page: args.page,
  });
  if (status >= 400) {
    return ok(id, {
      isError: true,
      content: [{ type: "text", text: body.error || "search failed" }],
    });
  }
  return ok(id, { content: [{ type: "text", text: formatResults(body) }] });
};
