const BOT =
  /\bi am a bot\b|performed automatically|contact the moderators|^your (post|submission) (has been|was)\b|must use the .{1,40} flair/i;

const key = (text) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .slice(0, 60);

export const pickReply = (post, reply) => {
  if (!reply || BOT.test(reply)) return "";
  return post && key(post) === key(reply) ? "" : reply;
};

const compact = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export const threadStats = ({ num_votes = 0, num_answers = 0 } = {}) =>
  [
    ["votes", num_votes, num_votes === 1 ? "vote" : "votes"],
    ["replies", num_answers, num_answers === 1 ? "reply" : "replies"],
  ]
    .filter(([, count]) => count > 0)
    .map(([kind, count, unit]) => ({
      kind,
      text: compact.format(count),
      label: `${compact.format(count)} ${unit}`,
    }));

const hash = (text) => {
  let h = 2166136261;
  for (const char of text) h = Math.imul(h ^ char.codePointAt(0), 16777619);
  return h >>> 0;
};

export const avatarUrl = (url, kind) => {
  const seed = hash(url);
  const other = kind === "answerer" ? 1 + (Math.floor(seed / 8) % 7) : 0;
  const reddit = /^https?:\/\/([\w-]+\.)*reddit\.com\//i.test(url);
  const source = reddit
    ? `https://www.redditstatic.com/avatars/defaults/v2/avatar_default_${(seed + other) % 8}.png`
    : `https://www.gravatar.com/avatar/${hash(kind + url)
        .toString(16)
        .padStart(8, "0")
        .repeat(4)}?d=identicon&f=y&s=96`;
  return `https://external-content.duckduckgo.com/iu/?u=${encodeURIComponent(source)}&f=1`;
};

const CARD = 1120;
const CENTERS = [829, ...Array.from({ length: 8 }, (_, n) => 736 - n * 48)];

export const findAvatar = ({ data, width }) => {
  const at = (x, y) => {
    const i = (y * width + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const rowHasName = (y) => {
    for (let x = 222; x < 700; x += 2)
      if (Math.min(...at(x, y)) > 225) return true;
    return false;
  };
  let y = 940;
  while (y > 400 && !rowHasName(y)) y--;
  if (y <= 400) return null;
  const middle = y + 10;
  const cy = CENTERS.reduce((best, c) =>
    Math.abs(c - middle) < Math.abs(best - middle) ? c : best,
  );
  let edge = 0;
  for (let step = 0; step < 24; step++) {
    const angle = (step / 24) * 2 * Math.PI;
    const px = at(
      Math.round(112 + Math.cos(angle) * 70),
      Math.round(cy + Math.sin(angle) * 70),
    );
    if (Math.max(...px) > 32) edge++;
  }
  return edge > 16
    ? { x: 34, y: cy - 78, size: 156, round: true }
    : { x: 46, y: cy - 108, size: 124, round: false };
};

const clearBackground = (image) => {
  const { data, width, height } = image;
  const stack = [];
  const visit = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 4;
    if (!data[i + 3]) return;
    for (let c = 0; c < 3; c++) if (Math.abs(data[i + c] - 8) > 7) return;
    data[i + 3] = 0;
    stack.push(x, y);
  };
  for (let n = 0; n < width; n++) {
    visit(n, 0);
    visit(0, n);
    visit(width - 1, n);
  }
  while (stack.length) {
    const y = stack.pop();
    const x = stack.pop();
    visit(x + 1, y);
    visit(x - 1, y);
    visit(x, y + 1);
    visit(x, y - 1);
  }
  return image;
};

export const redditPfp = async (url) => {
  const [, sub, id] =
    url.match(/reddit\.com\/r\/(\w+)\/comments\/([a-z0-9]+)/i) || [];
  if (!id) return null;
  const res = await fetch(`/pfp/${sub}/${id.toLowerCase()}`);
  if (!res.ok) return null;
  const card = await createImageBitmap(await res.blob());
  if (card.width !== CARD || card.height !== CARD) return null;
  const full = new OffscreenCanvas(CARD, CARD).getContext("2d", {
    willReadFrequently: true,
  });
  full.drawImage(card, 0, 0);
  const box = findAvatar(full.getImageData(0, 0, CARD, CARD));
  if (!box) return null;
  const face = new OffscreenCanvas(box.size, box.size);
  const pixels = full.getImageData(box.x, box.y, box.size, box.size);
  face
    .getContext("2d")
    .putImageData(box.round ? pixels : clearBackground(pixels), 0, 0);
  const canvas = document.createElement("canvas");
  canvas.className = box.round ? "pfp-round" : "pfp-cutout";
  canvas.width = 72;
  canvas.height = 72;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  if (box.round) {
    ctx.arc(36, 36, 36, 0, 2 * Math.PI);
    ctx.clip();
  }
  ctx.drawImage(face, 0, 0, 72, 72);
  return canvas;
};

const svg = (body, size, width) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ICONS = {
  votes: svg(
    '<path d="M9 20v-8H5.414a1 1 0 0 1-.707-1.707l6.586-6.586a1 1 0 0 1 1.414 0l6.586 6.586A1 1 0 0 1 18.586 12H15v8a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1z"/>',
    18,
    1.75,
  ),
  replies: svg(
    '<path d="M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5l-5 3v-3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z"/>',
    18,
    1.75,
  ),
};
