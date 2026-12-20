import { HEAD_MAX, readMeta } from "../../public/images/exif.js";
import { HEADERS } from "./rimg.js";

export const imageMeta = async (url) => {
  const res = await fetch(url, {
    headers: {
      ...HEADERS,
      accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8",
    },
    cf: { cacheTtl: 3600, cacheEverything: true },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`the image answered http ${res.status}`);
  }
  const reader = res.body.getReader();
  const chunks = [];
  let read = 0;
  let done = false;
  while (read < HEAD_MAX) {
    const r = await reader.read();
    if (r.done) {
      done = true;
      break;
    }
    chunks.push(r.value);
    read += r.value.byteLength;
  }
  if (!done) await reader.cancel();
  const bytes = new Uint8Array(read);
  let o = 0;
  for (const c of chunks) {
    bytes.set(c, o);
    o += c.byteLength;
  }
  const meta = readMeta(
    bytes,
    done ? read : Number(res.headers.get("content-length")),
  );
  if (!meta) throw new Error("that url isn't an image");
  return meta;
};
