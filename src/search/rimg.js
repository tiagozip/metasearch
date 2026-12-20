import { env } from "cloudflare:workers";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
export const HEADERS = {
  "user-agent": UA,
  "accept-language": "en-US,en;q=0.9",
};
const TIMEOUT = 12000;
const LIMIT = 40;

const unescapeHtml = (s) =>
  s
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");

const absolute = (u) => (u?.startsWith("//") ? `https:${u}` : u || "");

const hostOf = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

const GENERIC = new Set([
  "wiki",
  "thread",
  "gallery",
  "post",
  "posts",
  "status",
  "image",
  "images",
  "photo",
  "photos",
  "index",
  "view",
  "html",
]);

const slugTitle = (u) => {
  try {
    const seg = decodeURIComponent(new URL(u).pathname)
      .split("/")
      .map((p) =>
        p
          .replace(/\.(?:html?|php|aspx?)$/i, "")
          .replace(/[-_+]+/g, " ")
          .replace(/(?:\s\d{5,})+$/, "")
          .trim(),
      )
      .filter((p) => p && !GENERIC.has(p.toLowerCase()))
      .findLast((p) => /\p{L}{3,}.* \p{L}{2,}|^\p{L}{4,}$/u.test(p));
    return seg ? seg[0].toUpperCase() + seg.slice(1) : "";
  } catch {
    return "";
  }
};

const withTimeout = (url, init = {}) =>
  fetch(url, {
    ...init,
    headers: { ...HEADERS, ...init.headers },
    signal: AbortSignal.timeout(TIMEOUT),
  });

const IMAGE_TYPES = [
  [/^\x89PNG/, "image/png"],
  [/^\xff\xd8\xff/, "image/jpeg"],
  [/^GIF8/, "image/gif"],
  [/^RIFF.{4}WEBP/s, "image/webp"],
  [/^.{4}ftypavi[fs]/s, "image/avif"],
  [/^BM/, "image/bmp"],
];

export const sniffImage = (bytes) => {
  const head = String.fromCharCode(...new Uint8Array(bytes.slice(0, 16)));
  return IMAGE_TYPES.find(([re]) => re.test(head))?.[1];
};

export const IMAGE_MAX = 8 * 1024 * 1024;

export const fetchImage = async (url, resize) => {
  const res = await fetch(url, {
    headers: {
      ...HEADERS,
      accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8",
    },
    cf: {
      cacheTtl: 3600,
      cacheEverything: true,
      ...(resize && {
        image: {
          width: 1600,
          height: 1600,
          fit: "scale-down",
          format: "jpeg",
          quality: 82,
        },
      }),
    },
    signal: AbortSignal.timeout(10000),
  }).catch((e) => {
    throw e?.name === "TimeoutError"
      ? e
      : new Error("couldn't reach the image url");
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`the image url answered http ${res.status}`);
  }
  if (Number(res.headers.get("content-length")) > IMAGE_MAX) {
    await res.body?.cancel();
    throw new Error("the image is over 8 MB");
  }
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    size += r.value.byteLength;
    if (size > IMAGE_MAX) {
      await reader.cancel();
      throw new Error("the image is over 8 MB");
    }
    chunks.push(r.value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  const type = sniffImage(bytes);
  if (!type)
    throw new Error("that url isn't a png, jpeg, webp, gif, avif or bmp image");
  return { bytes: bytes.buffer, type };
};

const fileForm = (field, image) => {
  const form = new FormData();
  form.append(
    field,
    new Blob([image.bytes], { type: image.type }),
    `image.${image.type.split("/")[1] || "jpg"}`,
  );
  return form;
};

const yandex = async ({ url, image }) => {
  let page = `https://yandex.com/images/search?rpt=imageview&url=${encodeURIComponent(url || "")}`;
  if (image) {
    const request = encodeURIComponent(
      JSON.stringify({
        blocks: [{ block: "b-page_type_search-by-image__link" }],
      }),
    );
    let cbirId;
    for (let attempt = 0; attempt < 3 && !cbirId; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 400 * attempt));
      const up = await withTimeout(
        `https://yandex.com/images/search?rpt=imageview&format=json&request=${request}`,
        { method: "POST", body: fileForm("upfile", image) },
      );
      const text = await up.text();
      if (/showcaptcha|smartcaptcha/i.test(text)) throw new Error("captcha");
      try {
        cbirId = JSON.parse(text).blocks?.[0]?.params?.cbirId;
      } catch {}
    }
    if (!cbirId) throw new Error("upload rejected");
    page = `https://yandex.com/images/search?rpt=imageview&cbir_id=${encodeURIComponent(cbirId)}`;
  }

  const html = await (await withTimeout(page)).text();
  if (/showcaptcha|smartcaptcha/i.test(html)) throw new Error("captcha");
  const blob = [...html.matchAll(/data-state="([^"]+)"/g)]
    .map((m) => m[1])
    .find((s) => s.includes("initialState") && s.includes("cbir"));
  if (!blob) throw new Error("no results state");
  const st = JSON.parse(unescapeHtml(blob)).initialState;
  const text = st.cbirOcr?.plainText?.trim();

  return {
    link: page,
    pages: (st.cbirSites?.sites || []).slice(0, LIMIT).map((s) => ({
      title: s.title,
      url: s.url,
      domain: s.domain || hostOf(s.url),
      description: s.description,
      thumb: absolute(s.thumb?.url),
      image: s.originalImage?.url,
      width: s.originalImage?.width,
      height: s.originalImage?.height,
    })),
    similar: (st.cbirSimilar?.thumbs || []).slice(0, LIMIT).map((t) => {
      const target = new URLSearchParams(t.linkUrl?.split("?")[1] || "").get(
        "img_url",
      );
      return {
        title: t.title,
        thumb: absolute(t.imageUrl),
        url: target || absolute(t.imageUrl),
        width: t.width,
        height: t.height,
      };
    }),
    tags: (st.cbirTags?.tags || [])
      .map((t) => t.text)
      .filter((t) => t && !/[Ѐ-ӿ]/.test(t)),
    ...(text && { text }),
  };
};

const tineye = async ({ url, image, publicUrl }) => {
  const relay = env.RIMG_RELAY_SECRET;
  const api = relay
    ? "https://rimgrelay.tiago.zip/tineye?sort=score&order=desc"
    : "https://tineye.com/api/v1/result_json/?sort=score&order=desc";
  const headers = relay ? { "x-rimg-relay-secret": relay } : {};
  const resp = await withTimeout(api, {
    method: "POST",
    headers,
    body: fileForm("image", image),
  });
  const d = await resp.json().catch(() => ({}));
  if (d.suggestions?.key === "NO_SIGNATURE_ERROR")
    throw new Error("the image is too simple for tineye to match");
  if (resp.status === 429)
    throw new Error("tineye is rate limiting searches, try again later");
  if (!resp.ok)
    throw new Error(d.suggestions?.description?.[0] || `http ${resp.status}`);
  const seen = new Set();
  const source = url || publicUrl;
  return {
    link: source
      ? `https://tineye.com/search?url=${encodeURIComponent(source)}`
      : "https://tineye.com/",
    total: d.num_matches ?? 0,
    pages: (d.matches || [])
      .map((m) => {
        const b = m.backlinks?.[0] || {};
        return {
          title: slugTitle(b.backlink) || b.image_name || m.domain,
          url: b.backlink || b.url,
          domain: m.domain || hostOf(b.backlink),
          thumb: m.image_url,
          image: b.url,
          width: m.width,
          height: m.height,
          date: b.crawl_date,
        };
      })
      .filter((p) => p.url && !seen.has(p.url) && seen.add(p.url))
      .slice(0, LIMIT),
    similar: [],
    tags: [],
    ...(d.query?.width && {
      source: { width: d.query.width, height: d.query.height },
    }),
  };
};

const BING = "https://www.bing.com";
const BING_MAX = 700_000;

const bingSession = () => {
  const jar = new Map();
  const relay = env.RIMG_RELAY_SECRET;
  return async (path, init = {}) => {
    const target = new URL(path, BING);
    const res = await withTimeout(
      relay
        ? `https://rimgrelay.tiago.zip/bing?u=${encodeURIComponent(target)}`
        : target,
      {
        ...init,
        redirect: "manual",
        headers: {
          "user-agent": `${UA} Edg/130.0.0.0`,
          cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
          ...init.headers,
          ...(relay && { "x-rimg-relay-secret": relay }),
        },
      },
    );
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const eq = pair.indexOf("=");
      jar.set(pair.slice(0, eq), pair.slice(eq + 1));
    }
    return res;
  };
};

const bingSignature = (html) => {
  const raw = html.match(/ignature="v2s\|([^|"]+)\|([^"]+)"/);
  const init = html.match(/SignatureUtils\.init\("([^"]+)",\s*(\d+)\)/);
  if (!raw || !init) return "";
  const [, key, offset] = init;
  const bytes = atob(raw[1]);
  let out = "";
  for (let i = 0; i < bytes.length; i++)
    out += String.fromCharCode(
      (bytes.charCodeAt(i) ^ key.charCodeAt(i % key.length)) - Number(offset),
    );
  return `v2u|${out}|${raw[2]}`;
};

const bingItem = (v) => ({
  title: v.name,
  url: v.hostPageUrl || v.contentUrl,
  domain: hostOf(v.hostPageUrl || v.contentUrl),
  thumb: v.thumbnailUrl,
  image: v.contentUrl,
  width: v.width,
  height: v.height,
  date: v.datePublished?.slice(0, 10),
});

const bing = async ({ url, image, publicUrl }) => {
  const small =
    image.bytes.byteLength <= BING_MAX
      ? image
      : url && (await fetchImage(url, true).catch(() => null));
  let bin = "";
  if (small?.bytes.byteLength <= BING_MAX) {
    const bytes = new Uint8Array(small.bytes);
    for (let i = 0; i < bytes.length; i += 0x8000)
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    bin = btoa(bin);
  } else if (!url && !publicUrl) {
    throw new Error("image too large for bing");
  }
  let go;
  let page;
  let bcid;
  let api;
  let signature;
  for (let attempt = 0; attempt < 6 && !signature; attempt++) {
    go = bingSession();
    let landing;
    if (bin) {
      const form = new FormData();
      form.append("imgurl", "");
      form.append("cbir", "sbi");
      form.append("imageBin", bin);
      const up = await go(
        "/images/kblob?iss=sbi&FORM=SBIWEB&sbisrc=ImgPicker",
        { method: "POST", body: form },
      );
      if (!up.ok) throw new Error(`upload rejected (${up.status})`);
      landing = (await up.json().catch(() => null))?.redirectUrl;
    } else {
      const res = await go(
        `/images/search?view=detailv2&iss=sbi&FORM=SBIHMP&sbisrc=UrlPaste&q=imgurl:${encodeURIComponent(url || publicUrl)}&idpbck=1`,
      );
      landing = res.headers.get("location");
    }
    page = new URL(landing || "/", BING);
    bcid = page.searchParams.get("bcid");
    if (!bcid) throw new Error("bing couldn't read the image");
    const html = await (
      await go(page, { headers: { accept: "text/html" } })
    ).text();
    api = html.match(/data-knowledge-api-url="([^"]+)"/)?.[1];
    signature = api && bingSignature(html);
  }
  if (!signature) throw new Error("bing changed its page");
  const form = new FormData();
  form.append(
    "knowledgeRequest",
    JSON.stringify({
      imageInfo: { imageInsightsToken: `bcid_${bcid}`, source: "Url" },
      knowledgeRequest: {
        invokedSkills: ["SimilarImages", "PagesIncluding"],
        index: 1,
      },
    }),
  );
  const res = await go(unescapeHtml(api), {
    method: "POST",
    body: form,
    headers: {
      accept: "application/json",
      "x-image-knowledge-signature": signature,
    },
  });
  if (!res.ok) throw new Error(`http ${res.status}`);
  const actions = ((await res.json()).tags || []).flatMap(
    (t) => t.actions || [],
  );
  const action = (type) => actions.find((a) => a.actionType === type)?.data;
  const pages = (action("PagesIncluding")?.value || []).map(bingItem);
  const guess = page.searchParams.get("q");
  page.searchParams.delete("fq");
  page.searchParams.set("vsa", "3");
  return {
    link: page.href,
    total: pages.length,
    pages: pages.filter((p) => p.url).slice(0, LIMIT),
    similar: (action("VisualSearch")?.value || [])
      .map(bingItem)
      .filter((s) => s.thumb)
      .slice(0, LIMIT),
    tags: guess ? [guess] : [],
    ...(guess && { guess }),
  };
};

const ENGINES = { yandex, bing, tineye };

export const rimgEngines = Object.keys(ENGINES);

export async function reverseImage(engine, input) {
  const run = ENGINES[engine];
  if (!run) return { engine, ok: false, error: "unknown engine" };
  const started = Date.now();
  try {
    const out = await run(input);
    return { engine, ok: true, ms: Date.now() - started, ...out };
  } catch (e) {
    return {
      engine,
      ok: false,
      ms: Date.now() - started,
      error: e?.name === "TimeoutError" ? "timed out" : e?.message || "failed",
    };
  }
}
