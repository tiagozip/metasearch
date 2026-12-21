const SECOND_LEVEL = /^(?:ac|co|com|edu|gob|gouv|gov|go|ne|net|or|org)$/;
const SHARED_HOSTS = new Set([
  "blogspot.com",
  "fandom.com",
  "github.io",
  "gitlab.io",
  "medium.com",
  "netlify.app",
  "pages.dev",
  "substack.com",
  "tumblr.com",
  "vercel.app",
  "wordpress.com",
  "workers.dev",
]);

export const siteOf = (hostname) => {
  const labels = hostname
    .toLowerCase()
    .replace(/^www\./, "")
    .split(".");
  const base = labels.slice(-2);
  const shared =
    SHARED_HOSTS.has(base.join(".")) ||
    (base[1]?.length === 2 && SECOND_LEVEL.test(base[0]));
  return labels.slice(shared ? -3 : -2).join(".");
};
