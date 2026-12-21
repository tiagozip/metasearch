import bangs from "./bangs-data.json";

export default function checkBang(string) {
  if (!string.includes("!")) return;

  const tokens = string.split(" ");
  const at = tokens.findIndex(
    (t) => t[0] === "!" && Object.hasOwn(bangs, t.slice(1).toLowerCase()),
  );
  if (at < 0) return;

  const query = tokens.toSpliced(at, 1).join(" ").trim();
  return bangs[tokens[at].slice(1).toLowerCase()].replaceAll("%s", () =>
    encodeURIComponent(query),
  );
}
