const MAX_TYPED = 3;
const MAX_TOTAL = 6;
const MAX_GUESSES = 1;
const GUESS_CHARS = 4;
const GUESS_STREAK = 3;
const UNKNOWN_MS = 700;
const CHOICE_MS = 80;

const loaderOn = () => {
  try {
    return localStorage.getItem("ms-loadbar") !== "0";
  } catch {
    return true;
  }
};

export const isWhole = (text, known) => {
  const t = text.trim().toLowerCase();
  return known.some((k) => k === t || k.startsWith(`${t} `));
};

export const pauseFor = (gaps, text, known) => {
  if (!isWhole(text, known)) {
    const t = text.trim().toLowerCase();
    return known.some((k) => k.startsWith(t)) ? Infinity : UNKNOWN_MS;
  }
  const sorted = gaps.slice(-8).sort((a, b) => a - b);
  const rhythm = sorted[sorted.length >> 1] ?? 240;
  if (!text.trim().includes(" ") && known.some((k) => k.includes(" ")))
    return Math.min(700, Math.max(320, rhythm * 2.2));
  return Math.min(600, Math.max(160, rhythm * 1.5));
};

export const canLead = (text) =>
  text.trim().length > 1 && !text.includes("!") && !text.startsWith("\\");

export const createGuess = () => {
  let top = "";
  let seen = "";
  let streak = 0;
  return (text, known) => {
    const t = text.trimStart();
    const next = known.find((k) => k !== t.trimEnd());
    if (!next?.startsWith(t)) {
      streak = 0;
      top = "";
      return;
    }
    if (next !== top) streak = 0;
    top = next;
    if (t !== seen) streak++;
    seen = t;
    if (t.length >= GUESS_CHARS && streak >= GUESS_STREAK) return next;
  };
};

export const createLead = (form, input, known) => {
  const asked = new Map();
  const guess = createGuess();
  let guesses = 0;
  let held = "";
  const gaps = [];
  let spent = 0;
  let timer = 0;
  let choice = 0;
  let typedAt = 0;
  let current;
  let rules;

  const urlFor = (value) => {
    const url = new URL(form.action, location.href);
    const data = new FormData(form);
    if (value !== undefined) data.set(input.name, value);
    if (data.get("type") === "maps") return;
    url.search = new URLSearchParams(data);
    return url.href;
  };

  const start = (value, limit = MAX_TOTAL) => {
    if (!canLead(value) || navigator.connection?.saveData) return;
    const url = urlFor(value);
    if (!url || url === location.href || asked.has(url)) return;
    if (spent >= limit) return;
    spent++;
    if (HTMLScriptElement.supports?.("speculationrules")) {
      rules?.remove();
      rules = document.createElement("script");
      rules.type = "speculationrules";
      rules.textContent = JSON.stringify({
        prefetch: [{ source: "list", urls: [url], eagerness: "immediate" }],
      });
      document.head.append(rules);
      asked.set(url, { done: true });
      return true;
    }
    current?.abort();
    const own = new AbortController();
    current = own;
    const entry = { done: false };
    asked.set(url, entry);
    entry.ready = fetch(url, {
      redirect: "manual",
      signal: own.signal,
      headers: { "x-lead": "1" },
    })
      .then((r) => r.text())
      .catch(() => asked.delete(url))
      .finally(() => {
        entry.done = true;
      });
    return true;
  };

  const consider = () => {
    clearTimeout(timer);
    if (!typedAt) return;
    const { value } = input;
    const next = guess(value, known());
    if (next && guesses < MAX_GUESSES && start(next, MAX_TYPED)) guesses++;
    const rest = typedAt + pauseFor(gaps, value, known()) - performance.now();
    if (rest === Infinity) return;
    if (rest > 0) timer = setTimeout(consider, rest);
    else if (value === value.trimEnd()) start(value, MAX_TYPED);
  };

  const stop = () => {
    clearTimeout(timer);
    clearTimeout(choice);
    typedAt = 0;
  };

  form.addEventListener("submit", (e) => {
    stop();
    const url = urlFor();
    const entry = asked.get(url);
    if (!entry || entry.done || e.defaultPrevented) return;
    e.preventDefault();
    if (held === url) return;
    held = url;
    const slow = setTimeout(() => {
      if (loaderOn()) form.classList.add("lead-wait");
    }, 1000);
    entry.ready.then(() => {
      clearTimeout(slow);
      form.classList.remove("lead-wait");
      if (held === url) location.assign(url);
    });
  });
  addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    asked.clear();
    spent = 0;
    guesses = 0;
    held = "";
  });

  const button = form.querySelector("button[type=submit]");
  button?.addEventListener("pointerdown", () => start(input.value));

  return {
    consider,
    start,
    stop,
    typed(e) {
      const now = performance.now();
      held = "";
      if (typedAt && now - typedAt < 1500) gaps.push(now - typedAt);
      clearTimeout(choice);
      typedAt = now;
      if (e.inputType === "insertFromPaste") start(input.value);
      else if (!e.isComposing) consider();
    },
    choose(value) {
      stop();
      choice = setTimeout(start, CHOICE_MS, value);
    },
  };
};
