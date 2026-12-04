import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const pkg = process.argv[2];
if (!pkg) {
  console.error(
    "usage: npm pack simple-icons && tar xzf simple-icons-*.tgz && node scripts/build-logos.js package",
  );
  process.exit(1);
}

const SHARDS = 256;
const norm = (s) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\+/g, "plus")
    .replace(/[^a-z0-9]/g, "");
const shardOf = (slug) => {
  let x = 0;
  for (const c of slug) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return (x % SHARDS).toString(16).padStart(2, "0");
};

const data = JSON.parse(
  readFileSync(join(pkg, "data/simple-icons.json"), "utf8"),
);
const { version } = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
const icons = (Array.isArray(data) ? data : data.icons).map((i) => ({
  ...i,
  path: readFileSync(join(pkg, "icons", `${i.slug}.svg`), "utf8").match(
    / d="([^"]+)"/,
  )[1],
}));

icons.push({
  slug: "microsoft",
  title: "Microsoft",
  hex: "5E5E5E",
  svg: '<rect x="1" y="1" width="10.5" height="10.5" fill="#F25022"/><rect x="12.5" y="1" width="10.5" height="10.5" fill="#7FBA00"/><rect x="1" y="12.5" width="10.5" height="10.5" fill="#00A4EF"/><rect x="12.5" y="12.5" width="10.5" height="10.5" fill="#FFB900"/>',
});

const index = {};
const add = (k, slug) => {
  const key = norm(k);
  if (key && !(key in index)) index[key] = slug;
};
for (const i of icons) add(i.slug, i.slug);
for (const i of icons) {
  add(i.title, i.slug);
  for (const a of i.aliases?.aka || []) add(a, i.slug);
  for (const a of Object.values(i.aliases?.loc || {})) add(a, i.slug);
}

const out = new URL("../public/assets/logos/", import.meta.url);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const shards = {};
for (const i of icons) {
  const s = shardOf(i.slug);
  shards[s] ??= {};
  shards[s][i.slug] = i.svg
    ? [i.title, i.hex, "", i.svg]
    : [i.title, i.hex, i.path];
}
for (const [s, v] of Object.entries(shards))
  writeFileSync(new URL(`${s}.json`, out), JSON.stringify(v));
writeFileSync(
  new URL("index.json", out),
  JSON.stringify({ v: version, n: SHARDS, i: index }),
);
console.log(
  `wrote ${icons.length} logos, ${Object.keys(index).length} keys, ${Object.keys(shards).length} shards`,
);
