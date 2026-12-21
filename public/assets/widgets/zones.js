const TZ_ALIAS = {
  utc: "UTC",
  gmt: "UTC",
  z: "UTC",
  zulu: "UTC",
  "greenwich mean time": "UTC",
  pst: "America/Los_Angeles",
  pdt: "America/Los_Angeles",
  pt: "America/Los_Angeles",
  mst: "America/Denver",
  mdt: "America/Denver",
  mt: "America/Denver",
  cst: "America/Chicago",
  cdt: "America/Chicago",
  ct: "America/Chicago",
  est: "America/New_York",
  edt: "America/New_York",
  et: "America/New_York",
  akst: "America/Anchorage",
  hst: "Pacific/Honolulu",
  bst: "Europe/London",
  cet: "Europe/Paris",
  cest: "Europe/Paris",
  eet: "Europe/Athens",
  eest: "Europe/Athens",
  wet: "Europe/Lisbon",
  msk: "Europe/Moscow",
  ist: "Asia/Kolkata",
  gst: "Asia/Dubai",
  pkt: "Asia/Karachi",
  ict: "Asia/Bangkok",
  sgt: "Asia/Singapore",
  hkt: "Asia/Hong_Kong",
  jst: "Asia/Tokyo",
  kst: "Asia/Seoul",
  aest: "Australia/Sydney",
  aedt: "Australia/Sydney",
  aet: "Australia/Sydney",
  awst: "Australia/Perth",
  acst: "Australia/Adelaide",
  acdt: "Australia/Adelaide",
  nzst: "Pacific/Auckland",
  nzdt: "Pacific/Auckland",
  brt: "America/Sao_Paulo",
  art: "America/Argentina/Buenos_Aires",
  wat: "Africa/Lagos",
  cat: "Africa/Harare",
  eat: "Africa/Nairobi",
  sast: "Africa/Johannesburg",
  japan: "Asia/Tokyo",
  uk: "Europe/London",
  gb: "Europe/London",
  england: "Europe/London",
  britain: "Europe/London",
  "great britain": "Europe/London",
  "united kingdom": "Europe/London",
  scotland: "Europe/London",
  wales: "Europe/London",
  usa: "America/New_York",
  us: "America/New_York",
  america: "America/New_York",
  "united states": "America/New_York",
  states: "America/New_York",
  canada: "America/Toronto",
  mexico: "America/Mexico_City",
  brazil: "America/Sao_Paulo",
  argentina: "America/Argentina/Buenos_Aires",
  chile: "America/Santiago",
  colombia: "America/Bogota",
  peru: "America/Lima",
  venezuela: "America/Caracas",
  cuba: "America/Havana",
  france: "Europe/Paris",
  germany: "Europe/Berlin",
  spain: "Europe/Madrid",
  italy: "Europe/Rome",
  portugal: "Europe/Lisbon",
  netherlands: "Europe/Amsterdam",
  holland: "Europe/Amsterdam",
  belgium: "Europe/Brussels",
  switzerland: "Europe/Zurich",
  austria: "Europe/Vienna",
  poland: "Europe/Warsaw",
  czechia: "Europe/Prague",
  "czech republic": "Europe/Prague",
  hungary: "Europe/Budapest",
  romania: "Europe/Bucharest",
  greece: "Europe/Athens",
  sweden: "Europe/Stockholm",
  norway: "Europe/Oslo",
  denmark: "Europe/Copenhagen",
  finland: "Europe/Helsinki",
  iceland: "Atlantic/Reykjavik",
  ireland: "Europe/Dublin",
  russia: "Europe/Moscow",
  ukraine: "Europe/Kyiv",
  kiev: "Europe/Kyiv",
  kyiv: "Europe/Kyiv",
  turkey: "Europe/Istanbul",
  israel: "Asia/Jerusalem",
  uae: "Asia/Dubai",
  emirates: "Asia/Dubai",
  "abu dhabi": "Asia/Dubai",
  "saudi arabia": "Asia/Riyadh",
  saudi: "Asia/Riyadh",
  doha: "Asia/Qatar",
  india: "Asia/Kolkata",
  pakistan: "Asia/Karachi",
  bangladesh: "Asia/Dhaka",
  nepal: "Asia/Kathmandu",
  "sri lanka": "Asia/Colombo",
  china: "Asia/Shanghai",
  beijing: "Asia/Shanghai",
  shenzhen: "Asia/Shanghai",
  guangzhou: "Asia/Shanghai",
  chengdu: "Asia/Shanghai",
  taiwan: "Asia/Taipei",
  korea: "Asia/Seoul",
  "south korea": "Asia/Seoul",
  "north korea": "Asia/Pyongyang",
  busan: "Asia/Seoul",
  vietnam: "Asia/Ho_Chi_Minh",
  saigon: "Asia/Ho_Chi_Minh",
  hanoi: "Asia/Ho_Chi_Minh",
  "ho chi minh": "Asia/Ho_Chi_Minh",
  "ho chi minh city": "Asia/Ho_Chi_Minh",
  thailand: "Asia/Bangkok",
  malaysia: "Asia/Kuala_Lumpur",
  indonesia: "Asia/Jakarta",
  bali: "Asia/Makassar",
  philippines: "Asia/Manila",
  iran: "Asia/Tehran",
  iraq: "Asia/Baghdad",
  australia: "Australia/Sydney",
  canberra: "Australia/Sydney",
  "gold coast": "Australia/Brisbane",
  tasmania: "Australia/Hobart",
  "new zealand": "Pacific/Auckland",
  nz: "Pacific/Auckland",
  wellington: "Pacific/Auckland",
  christchurch: "Pacific/Auckland",
  "south africa": "Africa/Johannesburg",
  "cape town": "Africa/Johannesburg",
  durban: "Africa/Johannesburg",
  pretoria: "Africa/Johannesburg",
  egypt: "Africa/Cairo",
  nigeria: "Africa/Lagos",
  kenya: "Africa/Nairobi",
  morocco: "Africa/Casablanca",
  nyc: "America/New_York",
  ny: "America/New_York",
  "new york city": "America/New_York",
  manhattan: "America/New_York",
  brooklyn: "America/New_York",
  boston: "America/New_York",
  philadelphia: "America/New_York",
  philly: "America/New_York",
  atlanta: "America/New_York",
  miami: "America/New_York",
  orlando: "America/New_York",
  washington: "America/New_York",
  "washington dc": "America/New_York",
  dc: "America/New_York",
  florida: "America/New_York",
  dallas: "America/Chicago",
  houston: "America/Chicago",
  austin: "America/Chicago",
  "san antonio": "America/Chicago",
  minneapolis: "America/Chicago",
  "new orleans": "America/Chicago",
  "kansas city": "America/Chicago",
  milwaukee: "America/Chicago",
  nashville: "America/Chicago",
  memphis: "America/Chicago",
  "st louis": "America/Chicago",
  texas: "America/Chicago",
  illinois: "America/Chicago",
  "salt lake city": "America/Denver",
  albuquerque: "America/Denver",
  la: "America/Los_Angeles",
  "l.a.": "America/Los_Angeles",
  sf: "America/Los_Angeles",
  "san francisco": "America/Los_Angeles",
  "san diego": "America/Los_Angeles",
  "san jose": "America/Los_Angeles",
  seattle: "America/Los_Angeles",
  portland: "America/Los_Angeles",
  "las vegas": "America/Los_Angeles",
  vegas: "America/Los_Angeles",
  sacramento: "America/Los_Angeles",
  oakland: "America/Los_Angeles",
  "silicon valley": "America/Los_Angeles",
  "palo alto": "America/Los_Angeles",
  cupertino: "America/Los_Angeles",
  california: "America/Los_Angeles",
  cali: "America/Los_Angeles",
  nevada: "America/Los_Angeles",
  oregon: "America/Los_Angeles",
  hawaii: "Pacific/Honolulu",
  alaska: "America/Anchorage",
  ottawa: "America/Toronto",
  calgary: "America/Edmonton",
  munich: "Europe/Berlin",
  frankfurt: "Europe/Berlin",
  hamburg: "Europe/Berlin",
  cologne: "Europe/Berlin",
  barcelona: "Europe/Madrid",
  valencia: "Europe/Madrid",
  milan: "Europe/Rome",
  milano: "Europe/Rome",
  venice: "Europe/Rome",
  florence: "Europe/Rome",
  naples: "Europe/Rome",
  lyon: "Europe/Paris",
  marseille: "Europe/Paris",
  nice: "Europe/Paris",
  geneva: "Europe/Zurich",
  bern: "Europe/Zurich",
  basel: "Europe/Zurich",
  manchester: "Europe/London",
  liverpool: "Europe/London",
  birmingham: "Europe/London",
  glasgow: "Europe/London",
  edinburgh: "Europe/London",
  leeds: "Europe/London",
  bristol: "Europe/London",
  cardiff: "Europe/London",
  belfast: "Europe/London",
  "st petersburg": "Europe/Moscow",
  "saint petersburg": "Europe/Moscow",
  osaka: "Asia/Tokyo",
  kyoto: "Asia/Tokyo",
  nagoya: "Asia/Tokyo",
  yokohama: "Asia/Tokyo",
  sapporo: "Asia/Tokyo",
  mumbai: "Asia/Kolkata",
  bombay: "Asia/Kolkata",
  delhi: "Asia/Kolkata",
  "new delhi": "Asia/Kolkata",
  bangalore: "Asia/Kolkata",
  bengaluru: "Asia/Kolkata",
  chennai: "Asia/Kolkata",
  hyderabad: "Asia/Kolkata",
  pune: "Asia/Kolkata",
  calcutta: "Asia/Kolkata",
  jeddah: "Asia/Riyadh",
  "tel aviv": "Asia/Jerusalem",
  rio: "America/Sao_Paulo",
  "rio de janeiro": "America/Sao_Paulo",
  brasilia: "America/Sao_Paulo",
};

const valid = (z) => {
  if (!z) return null;
  try {
    new Intl.DateTimeFormat("en", { timeZone: z }).format();
    return z;
  } catch {
    return null;
  }
};

let zoneNames;

export const resolveZone = (raw) => {
  const p = raw
    .replace(/[.,]+$/, "")
    .replace(/^the\s+/, "")
    .replace(/\s+(?:time|timezone|time zone)$/, "")
    .trim();
  if (!p) return null;
  if (TZ_ALIAS[p]) return valid(TZ_ALIAS[p]);
  const off = p.match(/^(?:utc|gmt)\s*([+-])\s*(\d{1,2})(?::?00)?$/);
  if (off) {
    const hrs = +off[2];
    if (hrs > 14) return null;
    if (!hrs) return "UTC";
    return valid(`Etc/GMT${off[1] === "+" ? "-" : "+"}${hrs}`);
  }
  if (!zoneNames) {
    zoneNames = new Map();
    for (const z of Intl.supportedValuesOf?.("timeZone") || []) {
      const segs = z.toLowerCase().replaceAll("_", " ").split("/");
      const last = segs.at(-1);
      if (!zoneNames.has(last)) zoneNames.set(last, z);
      const full = segs.join(" ");
      if (!zoneNames.has(full)) zoneNames.set(full, z);
    }
  }
  const hit =
    zoneNames.get(p) ||
    (p.includes(",") ? zoneNames.get(p.split(",")[0].trim()) : null);
  if (hit) return hit;
  if (p.length < 4) return null;
  for (const [k, z] of zoneNames) if (k.startsWith(`${p} `)) return z;
  return null;
};

export const offsetAt = (zone, ms) => {
  const parts = {};
  for (const { type, value } of new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(ms))
    parts[type] = Number(value);
  const wall = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
  );
  return wall - Math.floor(ms / 60000) * 60000;
};

export const shiftClock = (minutes, from, to, now = Date.now()) => {
  const today = Math.floor((now + offsetAt(from, now)) / 86400000) * 86400000;
  const wall = today + minutes * 60000;
  let utc = wall - offsetAt(from, now);
  utc = wall - offsetAt(from, utc);
  const there = utc + offsetAt(to, utc);
  return {
    minutes: Math.floor((there % 86400000) / 60000),
    days: Math.floor(there / 86400000) - Math.floor(wall / 86400000),
    ahead: (offsetAt(to, utc) - offsetAt(from, utc)) / 60000,
  };
};

export const parseZoneQuery = (query) => {
  const q = query
    .trim()
    .toLowerCase()
    .replace(/[?.]+$/, "")
    .replace(/^(?:convert|what(?:'s| is)|what time is)\s+/, "")
    .replace(/\s+(?:time)(?=\s+(?:to|in)\s|$)/g, "");
  if (q.length > 70) return null;
  const m = q.match(
    /^(?:(noon|midnight)|(\d{1,2})(?::(\d{2}))?\s*(am|pm)?)?\s*(?:\bin\s+)?(.+?)\s+(?:to|in|into)\s+(.+)$/,
  );
  if (!m) return null;
  const [, word, hour, minute = "0", half, left, right] = m;
  const from = resolveZone(left);
  const to = resolveZone(right);
  if (!from || !to || from === to) return null;
  const names = { fromName: left.trim(), toName: right.trim() };
  if (word) return { from, to, minutes: word === "noon" ? 720 : 0, ...names };
  if (!hour) return { from, to, minutes: null, ...names };
  if (Number(minute) > 59 || Number(hour) > (half ? 12 : 23)) return null;
  const h = half
    ? (Number(hour) % 12) + (half === "pm" ? 12 : 0)
    : Number(hour);
  return { from, to, minutes: h * 60 + Number(minute), ...names };
};
