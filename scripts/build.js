import { createHash } from "node:crypto";
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { build, transform } from "esbuild";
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

const templates = {
  "home.html": "public/index.html",
  "web.html": "public/web/index.html",
  "images.html": "public/images/index.html",
  "news.html": "public/news/index.html",
  "maps.html": "public/maps/index.html",
};

const minifyHtml = async (html) => {
  const kept = [];
  const keep = (text) => `\uE000${kept.push(text) - 1}\uE000`;
  const blocks = [];
  html.replace(
    /(<script\b[^>]*>)([\s\S]*?)(<\/script>)|(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi,
    (...m) => {
      blocks.push(m);
      return "";
    },
  );
  const done = await Promise.all(
    blocks.map(async (m) => {
      const [whole, sOpen, sCode, sClose, cOpen, cCode, cClose] = m;
      if (sOpen) {
        if (!sCode.trim() || /\btype="(?!module")[^"]*"/.test(sOpen))
          return [whole, whole];
        const { code } = await transform(sCode, {
          loader: "js",
          minify: true,
          charset: "utf8",
        });
        return [whole, `${sOpen}${code.trim()}${sClose}`];
      }
      const { code } = await transform(cCode, {
        loader: "css",
        minify: true,
        charset: "utf8",
      });
      return [whole, `${cOpen}${code.trim()}${cClose}`];
    }),
  );
  let i = 0;
  return html
    .replace(
      /<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>/gi,
      () => keep(done[i++][1]),
    )
    .replace(/<!--(?!\[if)[\s\S]*?-->/g, "")
    .replace(/\s+/g, " ")
    .replace(/> </g, (m, at, str) => {
      const before = str.slice(Math.max(0, at - 40), at);
      return /<\/?(?:a|span|b|strong|em|i|code|label|button|img|svg|abbr|small|kbd|time)\b[^<]*$/i.test(
        before,
      )
        ? m
        : "><";
    })
    .replace(/\uE000(\d+)\uE000/g, (_, n) => kept[n])
    .trim();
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

const pages = await Promise.all(
  Object.entries(templates).map(async ([name, src]) => [
    name,
    await minifyHtml(readFileSync(src, "utf8")),
  ]),
);
for (const [name, html] of pages) {
  const file = `page-${name}`;
  manifest[name] = file;
  const path = `${out}/${file}`;
  if (!existsSync(path) || readFileSync(path, "utf8") !== html)
    writeFileSync(path, html);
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
