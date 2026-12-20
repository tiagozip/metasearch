import { env } from "cloudflare:workers";

const cache = {};

async function readAsset(path) {
  let resp = await env.ASSETS.fetch(new Request(`https://assets${path}`));
  if (resp.status >= 300 && resp.status < 400) {
    const location = resp.headers.get("location");
    if (location) {
      resp = await env.ASSETS.fetch(
        new Request(new URL(location, `https://assets${path}`)),
      );
    }
  }
  return resp.text();
}

async function load(key, path, fn) {
  if (cache[key]) return cache[key];
  let html = await readAsset(path);
  if (fn) html = await fn(html);
  cache[key] = html;
  return html;
}

let manifest;
const injectPage = async (html) => {
  manifest ??= JSON.parse(await readAsset("/assets/page-manifest.json"));
  return html.replace(
    /\/s\/@page\/([\w.]+)/g,
    (_, name) => `/s/${manifest[name]}`,
  );
};

export const home = () => load("home", `/assets/page-home.html`, injectPage);
export const web = () => load("web", `/assets/page-web.html`, injectPage);
export const images = () =>
  load("images", `/assets/page-images.html`, injectPage);
export const news = () => load("news", `/assets/page-news.html`, injectPage);
export const maps = () => load("maps", `/assets/page-maps.html`, injectPage);
