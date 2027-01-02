const TOKEN_COOKIE = "__Secure-token#brave-search-captcha";
const SESSION_COOKIE = "__Secure-session#brave-search-captcha";
const LOW_WATER = 60;

let challenge = null;
let session = null;

export const stashChallenge = (set) => {
  if (set?.set_token) challenge = { set, at: Date.now() };
};

export const takeChallenge = (maxAgeMs) => {
  const fresh = challenge && Date.now() - challenge.at < maxAgeMs;
  const set = fresh ? challenge.set : null;
  challenge = null;
  return set;
};

export const stashSession = (value, ttlMs = 55_000) => {
  if (value) session = { value, expiresAt: Date.now() + ttlMs };
};

export const getSession = () => {
  if (!session) return null;
  if (Date.now() >= session.expiresAt) {
    session = null;
    return null;
  }
  return `${SESSION_COOKIE}=${session.value}`;
};

export const clearSession = () => {
  session = null;
};

export const clearanceCookie = async (db) => {
  const row = await db
    .prepare(
      "SELECT value FROM brave_clearance WHERE kind = 'token' AND expires_at > ? ORDER BY random() LIMIT 1",
    )
    .bind(Date.now())
    .first();
  return row
    ? { cookie: `${TOKEN_COOKIE}=${row.value}`, token: row.value }
    : null;
};

export const burnToken = async (db, value) => {
  await db
    .prepare("DELETE FROM brave_clearance WHERE kind = 'token' AND value = ?")
    .bind(value)
    .run();
};

export const tokensLeft = async (db) => {
  const row = await db
    .prepare(
      "SELECT count(*) AS n FROM brave_clearance WHERE kind = 'token' AND expires_at > ?",
    )
    .bind(Date.now())
    .first();
  return row?.n ?? 0;
};

export const tokensLow = async (db) => (await tokensLeft(db)) < LOW_WATER;

export const engineCookie = async (db, kind) => {
  if (!db) return null;
  const row = await db
    .prepare(
      "SELECT value FROM brave_clearance WHERE kind = ? AND expires_at > ? ORDER BY expires_at DESC LIMIT 1",
    )
    .bind(kind, Date.now())
    .first();
  return row?.value || null;
};

export const saveEngineCookie = async (db, kind, value, ttlMs) => {
  if (!db || !value) return;
  const now = Date.now();
  await db.batch([
    db.prepare("DELETE FROM brave_clearance WHERE kind = ?").bind(kind),
    db
      .prepare(
        "INSERT INTO brave_clearance (kind, value, expires_at) VALUES (?, ?, ?)",
      )
      .bind(kind, value, now + ttlMs),
  ]);
};

export const burnEngineCookie = async (db, kind, value) => {
  if (!db || !value) return;
  await db
    .prepare("DELETE FROM brave_clearance WHERE kind = ? AND value = ?")
    .bind(kind, value)
    .run();
};
