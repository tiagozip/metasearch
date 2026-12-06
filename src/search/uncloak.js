import braveFetch from "./braveFetch.js";

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };

export const TOKEN = /^[A-Za-z0-9_-]{16,1024}$/;

export const destinationOf = (html) => {
  const m = html.match(/class="destination[^"]*"\s+href="([^"]+)"/);
  if (!m) return null;
  const url = m[1].replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ENTITIES[e]);
  return /^https?:\/\//.test(url) ? url : null;
};

export const displayOf = (meta) => {
  if (!meta?.hostname) return "";
  const crumbs = (meta.path ?? "")
    .split("›")
    .map((c) => c.trim())
    .filter(Boolean);
  return [meta.hostname.replace(/^www\./, ""), ...crumbs].join(" › ");
};

const isCloaked = (v) => typeof v === "string" && v.startsWith("/go/v1/");

export default function markCloaked(node, meta = null) {
  if (Array.isArray(node)) {
    for (const item of node) markCloaked(item, meta);
    return node;
  }
  if (!node || typeof node !== "object") return node;
  const own = node.meta_url?.hostname ? node.meta_url : meta;
  for (const [key, value] of Object.entries(node)) {
    if (isCloaked(value)) {
      if (key === "url" && !node.display_url) node.display_url = displayOf(own);
    } else markCloaked(value, own);
  }
  if (node.meta_url) delete node.meta_url.path;
  return node;
}

export const absolutize = (node, origin) => {
  if (Array.isArray(node)) return node.map((n) => absolutize(n, origin));
  if (!node || typeof node !== "object") return node;
  for (const [key, value] of Object.entries(node)) {
    if (isCloaked(value)) node[key] = `${origin}${value}`;
    else absolutize(value, origin);
  }
  return node;
};

const encoder = new TextEncoder();

const linkKey = (secret) =>
  crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );

export async function signCloaked(node, secret) {
  const key = await linkKey(secret);
  const walk = async (n) => {
    if (!n || typeof n !== "object") return;
    for (const [k, v] of Object.entries(n)) {
      if (!isCloaked(v)) {
        await walk(v);
        continue;
      }
      const token = v.slice(7).split(".")[0];
      const sig = await crypto.subtle.sign(
        "HMAC",
        key,
        encoder.encode(`go/v1:${token}`),
      );
      const b64 = btoa(String.fromCharCode(...new Uint8Array(sig)));
      n[k] =
        `/go/v1/${token}.${b64.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")}`;
    }
  };
  await walk(node);
  return node;
}

export async function verifyLink(param, secret) {
  const [token, sig, extra] = String(param).split(".");
  if (
    extra !== undefined ||
    !TOKEN.test(token) ||
    !/^[A-Za-z0-9_-]{43}$/.test(sig ?? "")
  )
    return null;
  const bytes = Uint8Array.from(
    atob(`${sig.replaceAll("-", "+").replaceAll("_", "/")}=`),
    (c) => c.charCodeAt(0),
  );
  const ok = await crypto.subtle.verify(
    "HMAC",
    await linkKey(secret),
    bytes,
    encoder.encode(`go/v1:${token}`),
  );
  return ok ? token : null;
}

export async function resolveToken(token, options = {}) {
  const resp = await braveFetch(`https://search.brave.com/go/v1/${token}`, {
    attempts: 1,
    redirect: "manual",
    clearance: options.clearance,
  });
  const location = resp.headers.location;
  if (/^https?:\/\//.test(location ?? "")) return location;
  return destinationOf(await resp.text());
}
