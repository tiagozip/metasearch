const LOCK_KEY = "ms-pow-at";
const LOCK_MS = 60 * 1000;

const hexToBytes = (hex) =>
  Uint8Array.from(hex.match(/.{2}/g).map((b) => parseInt(b, 16)));

const bytesToHex = (buf) =>
  Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");

const solveBrave = async (challenge, onProgress) => {
  const { set_token, tokens, zero_count, params, solution_limit } = challenge;
  const count = Math.max(
    1,
    Math.min(6, (navigator.hardwareConcurrency || 2) - 1),
  );
  const started = performance.now();
  const solutions = {};
  let done = 0;

  const results = await Promise.all(
    Array.from({ length: count }, (_, i) => {
      const share = tokens.filter((_, j) => j % count === i);
      if (!share.length) return true;
      return new Promise((resolve) => {
        const worker = new Worker("/s/pow/pow-worker.js");
        let left = share.length;
        const finish = (ok) => {
          worker.terminate();
          resolve(ok);
        };
        worker.onmessage = ({ data }) => {
          if (!data.salt) return finish(false);
          solutions[data.token] = data.salt;
          onProgress?.(++done / tokens.length);
          if (--left === 0) finish(true);
        };
        worker.onerror = () => finish(false);
        worker.postMessage({
          tokens: share,
          zeroCount: zero_count,
          params,
          limit: solution_limit,
        });
      });
    }),
  );
  if (results.includes(false)) return null;
  return {
    engine: "brave",
    set_token,
    solutions,
    taken_time: Math.round(performance.now() - started),
  };
};

const solveAnubis = async (challenge, onProgress) => {
  const { id, randomData, difficulty = 4 } = challenge;
  const prefix = "0".repeat(difficulty);
  const enc = new TextEncoder();
  const started = performance.now();
  let nonce = 0;
  while (nonce < 5_000_000) {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      enc.encode(`${randomData}${nonce}`),
    );
    const hash = bytesToHex(new Uint8Array(digest));
    if (hash.startsWith(prefix)) {
      onProgress?.(1);
      return {
        engine: "startpage",
        id,
        response: hash,
        nonce,
        elapsedTime: Math.max(10, Math.round(performance.now() - started)),
      };
    }
    nonce++;
    if (nonce % 4000 === 0) {
      onProgress?.(Math.min(0.92, nonce / 120_000));
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  return null;
};

const solveAltcha = async (data, onProgress) => {
  const ch = data.challenge;
  const {
    algorithm,
    cost,
    keyLength = 32,
    keyPrefix,
    nonce,
    salt,
  } = ch.parameters;
  const hashName =
    algorithm === "PBKDF2/SHA-512"
      ? "SHA-512"
      : algorithm === "PBKDF2/SHA-384"
        ? "SHA-384"
        : "SHA-256";
  const nonceBuf = hexToBytes(nonce);
  const saltBuf = hexToBytes(salt);
  const pwBuf = new Uint8Array(nonceBuf.length + 4);
  pwBuf.set(nonceBuf, 0);
  const dv = new DataView(pwBuf.buffer);
  const started = performance.now();
  let counter = 0;
  while (counter < 100_000) {
    dv.setUint32(nonceBuf.length, counter, false);
    const key = await crypto.subtle.importKey("raw", pwBuf, "PBKDF2", false, [
      "deriveBits",
    ]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: saltBuf, iterations: cost, hash: hashName },
      key,
      keyLength * 8,
    );
    const derivedKey = bytesToHex(new Uint8Array(bits));
    if (derivedKey.startsWith(keyPrefix)) {
      onProgress?.(1);
      const time = Math.floor((performance.now() - started) * 10) / 10;
      const payload = btoa(
        JSON.stringify({
          challenge: ch,
          solution: { counter, derivedKey, time },
        }),
      );
      return { engine: "mojeek", payload };
    }
    counter++;
    if (counter % 20 === 0) {
      onProgress?.(Math.min(0.92, counter / 600));
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  return null;
};

const solve = async (engine, onProgress) => {
  const target = typeof engine === "string" && engine ? engine : "brave";
  const challenge = await fetch(
    `/pow/challenge?engine=${encodeURIComponent(target)}`,
    { cache: "no-store" },
  )
    .then((r) => r.json())
    .catch(() => null);
  if (!challenge) return false;
  if (!challenge.needed) return true;

  const body =
    challenge.kind === "anubis"
      ? await solveAnubis(challenge, onProgress)
      : challenge.kind === "altcha"
        ? await solveAltcha(challenge, onProgress)
        : await solveBrave(challenge, onProgress);
  if (!body) return false;

  const resp = await fetch("/pow/redeem", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  return Boolean(resp?.ok);
};

export const refill = async ({ force = false, engine = "brave" } = {}) => {
  try {
    const last = Number(localStorage.getItem(LOCK_KEY));
    if (!force && Date.now() - last < LOCK_MS) return false;
    localStorage.setItem(LOCK_KEY, String(Date.now()));
  } catch {}
  return solve(engine);
};

export const refillWhenIdle = () => {
  const run = () => refill().catch(() => {});
  if ("requestIdleCallback" in window)
    requestIdleCallback(run, { timeout: 5000 });
  else setTimeout(run, 1500);
};

export const solveCaptcha = async (engine = "brave") => {
  const target = typeof engine === "string" && engine ? engine : "brave";
  document.body.innerHTML = `<div class="captcha-loader"><h1>${target} wants your browser to do a quick proof of work, one moment…</h1><div class="progress-bar" role="progressbar" aria-label="proof of work progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="progress"></div></div></div>`;
  const loader = document.querySelector(".captcha-loader");
  const bar = loader.querySelector(".progress-bar");
  const fill = loader.querySelector(".progress");

  const ok = await solve(target, (ratio) => {
    fill.style.transform = `scaleX(${ratio})`;
    bar.setAttribute("aria-valuenow", String(Math.round(ratio * 100)));
  }).catch(() => false);

  if (ok) {
    fill.style.transform = "scaleX(1)";
    return;
  }
  loader.classList.add("failed");
  loader.querySelector("h1").textContent =
    `${target} didn't accept the proof of work, reload the page to try again`;
  return new Promise(() => {});
};
