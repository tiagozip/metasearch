const SIGNATURES = [
  [/^\x89PNG/, "image/png"],
  [/^\xff\xd8\xff/, "image/jpeg"],
  [/^GIF8/, "image/gif"],
  [/^RIFF.{4}WEBP/s, "image/webp"],
  [/^.{4}ftypavi[fs]/s, "image/avif"],
  [/^BM/, "image/bmp"],
];

export const HEAD_MAX = 512 * 1024;

export const readMeta = (bytes, size) => {
  const head = String.fromCharCode(...bytes.subarray(0, 16));
  const type = SIGNATURES.find(([re]) => re.test(head))?.[1];
  if (!type) return null;
  let info = {};
  try {
    info = findExif(bytes, type);
  } catch {}
  return { type, size: size || null, ...info };
};

const TAGS = {
  271: "make",
  272: "model",
  305: "software",
  306: "modified",
  315: "artist",
  33432: "copyright",
  33434: "exposure",
  33437: "aperture",
  34855: "iso",
  36867: "taken",
  37386: "focal",
  41989: "focal35",
  42036: "lens",
  40962: "width",
  40963: "height",
};

const parseTiff = (view, start) => {
  const little = view.getUint16(start) === 0x4949;
  const u16 = (o) => view.getUint16(start + o, little);
  const u32 = (o) => view.getUint32(start + o, little);
  const out = {};
  const sizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
  const readIfd = (offset, depth) => {
    if (depth > 2 || start + offset + 2 > view.byteLength) return;
    const count = u16(offset);
    for (let i = 0; i < count; i++) {
      const e = offset + 2 + i * 12;
      if (start + e + 12 > view.byteLength) return;
      const tag = u16(e);
      const type = u16(e + 2);
      const n = u32(e + 4);
      const size = (sizes[type] || 1) * n;
      const at = size > 4 ? u32(e + 8) : e + 8;
      if (start + at + size > view.byteLength) continue;
      if (tag === 0x8769) {
        readIfd(u32(e + 8), depth + 1);
        continue;
      }
      if (tag === 0x8825) {
        out.gps = true;
        continue;
      }
      const name = TAGS[tag];
      if (!name) continue;
      if (type === 2) {
        let s = "";
        for (let j = 0; j < n - 1; j++)
          s += String.fromCharCode(view.getUint8(start + at + j));
        s = s.replace(/\0+$/, "").trim();
        if (s) out[name] = s;
      } else if (type === 3) out[name] = u16(at);
      else if (type === 4) out[name] = u32(at);
      else if (type === 5 || type === 10) {
        const num = u32(at);
        const den = u32(at + 4);
        if (den) out[name] = [num, den];
      }
    }
  };
  readIfd(u32(4), 0);
  return out;
};

export const findExif = (bytes, type) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (o, n) => String.fromCharCode(...bytes.subarray(o, o + n));
  const info = {};
  if (type === "image/jpeg") {
    let o = 2;
    while (o + 4 < bytes.length && bytes[o] === 0xff) {
      const marker = bytes[o + 1];
      const len = view.getUint16(o + 2);
      if (marker === 0xe1 && ascii(o + 4, 6) === "Exif\0\0")
        Object.assign(info, parseTiff(view, o + 10));
      if (marker === 0xe2 && ascii(o + 4, 11) === "ICC_PROFILE")
        info.icc = true;
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        ![0xc4, 0xc8, 0xcc].includes(marker)
      ) {
        info.progressive = marker === 0xc2;
        info.pixelHeight = view.getUint16(o + 5);
        info.pixelWidth = view.getUint16(o + 7);
        info.channels = bytes[o + 9];
        break;
      }
      if (marker === 0xda) break;
      o += 2 + len;
    }
  } else if (type === "image/png") {
    let o = 8;
    while (o + 8 < bytes.length) {
      const len = view.getUint32(o);
      const name = ascii(o + 4, 4);
      if (name === "IHDR") {
        info.pixelWidth = view.getUint32(o + 8);
        info.pixelHeight = view.getUint32(o + 12);
        info.bitDepth = bytes[o + 16];
        info.alpha = [4, 6].includes(bytes[o + 17]);
      }
      if (name === "eXIf") Object.assign(info, parseTiff(view, o + 8));
      if (name === "iCCP") info.icc = true;
      if (name === "acTL") info.animated = true;
      if (name === "IDAT") break;
      o += 12 + len;
    }
  } else if (type === "image/webp") {
    let o = 12;
    while (o + 8 < bytes.length) {
      const name = ascii(o, 4);
      const len = view.getUint32(o + 4, true);
      if (name === "EXIF") {
        const s = ascii(o + 8, 6) === "Exif\0\0" ? o + 14 : o + 8;
        Object.assign(info, parseTiff(view, s));
      }
      if (name === "ICCP") info.icc = true;
      if (name === "ANIM") info.animated = true;
      if (name === "VP8L") info.lossless = true;
      if (name === "VP8X") info.alpha = !!(bytes[o + 8] & 0x10);
      o += 8 + len + (len & 1);
    }
  } else if (type === "image/gif") {
    info.pixelWidth = view.getUint16(6, true);
    info.pixelHeight = view.getUint16(8, true);
    let frames = 0;
    for (let i = 13; i < bytes.length - 1 && frames < 2; i++)
      if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9) frames++;
    info.animated = frames > 1;
  }
  return info;
};
