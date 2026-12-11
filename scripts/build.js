import { createHash } from "node:crypto";
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { build } from "esbuild";
import { rolldown } from "rolldown";

const out = "public/assets";
const scripts = {
  "web.js": ["public/web/index.js", "iife"],
  "images.js": ["public/images/index.js", "iife"],
  "news.js": ["public/news/index.js", "iife"],
  "maps.js": ["public/maps/index.js", "iife"],
  "widgets.js": ["public/assets/widgets.js", "es"],
  "omnibox.js": ["public/assets/omnibox.js", "es"],
};

const bundleJs = async ([input, format]) => {
  const bundle = await rolldown({
    input,
    external: [/^\/s\//],
    logLevel: "silent",
  });
  const { output } = await bundle.generate({ format, minify: true });
  await bundle.close();
  return output[0].code;
};

const bundleCss = async (entry) => {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    write: false,
    external: ["/s/*"],
    logLevel: "error",
  });
  return result.outputFiles[0].contents;
};

const hashed = (name, code) => {
  const hash = createHash("sha256").update(code).digest("hex").slice(0, 12);
  const [base, ext] = name.split(".");
  return `page-${base}.${hash}.${ext}`;
};

const rimg = await bundleJs(["public/assets/rimg.js", "es"]);
const rimgFile = hashed("rimg.js", rimg);

const built = [
  ["rimg.js", rimg],
  ...(await Promise.all([
    bundleCss("public/search.css").then((code) => ["search.css", code]),
    ...Object.entries(scripts).map(async ([name, entry]) => [
      name,
      (await bundleJs(entry)).replaceAll("/s/rimg.js", `/s/${rimgFile}`),
    ]),
  ])),
];

const manifest = {};
for (const [name, code] of built) {
  const file = hashed(name, code);
  manifest[name] = file;
  if (!existsSync(`${out}/${file}`)) writeFileSync(`${out}/${file}`, code);
}

const keep = new Set([...Object.values(manifest), "page-manifest.json"]);
const week = Date.now() - 7 * 86400000;
for (const f of readdirSync(out))
  if (
    f.startsWith("page-") &&
    !keep.has(f) &&
    statSync(`${out}/${f}`).mtimeMs < week
  )
    rmSync(`${out}/${f}`);

const json = JSON.stringify(manifest);
const path = `${out}/page-manifest.json`;
if (!existsSync(path) || readFileSync(path, "utf8") !== json)
  writeFileSync(path, json);
