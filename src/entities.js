const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export const decodeEntities = (s) =>
  String(s ?? "").replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, ref) => {
    if (ref[0] !== "#") return NAMED[ref.toLowerCase()] ?? match;
    const code = /^#x/i.test(ref)
      ? Number.parseInt(ref.slice(2), 16)
      : Number(ref.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
