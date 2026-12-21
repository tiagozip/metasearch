const SECONDS = { h: 3600, m: 60, s: 1 };

export const parseDuration = (raw) => {
  const s = raw.trim().toLowerCase();
  const clock = s.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);
  if (clock)
    return Number(clock[1] || 0) * 3600 + clock[2] * 60 + Number(clock[3]);
  const part =
    /(\d+(?:\.\d+)?|an?|one)\s*-?\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?![a-z])/g;
  let total = 0;
  const rest = s.replace(part, (_, n, unit) => {
    total += (Number(n) || 1) * SECONDS[unit[0]];
    return "";
  });
  return total && /^(?:\s|,|and)*$/.test(rest) ? Math.round(total) : null;
};

export const parseTimerQuery = (query) => {
  const q = query
    .trim()
    .toLowerCase()
    .replace(/^(?:set|start)\s+(?:an?\s+)?/, "")
    .replace(/^(?:online|countdown)\s+(?=timer)/, "");
  if (q === "timer") return { seconds: 300, auto: false };
  const raw =
    q.match(/^(.+?)\s+(?:countdown\s+)?timer$/)?.[1] ??
    q.match(/^(?:timer|countdown)\s+(?:for\s+)?(.+)$/)?.[1];
  const seconds = raw ? parseDuration(raw) : null;
  return seconds && seconds < 360000 ? { seconds, auto: true } : null;
};

export const formatDuration = (seconds) => {
  const pad = (n) => String(n).padStart(2, "0");
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${h ? `${h}:${pad(m)}` : m}:${pad(seconds % 60)}`;
};
