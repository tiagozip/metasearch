const linear = (rows) =>
  Object.fromEntries(
    rows.map(([id, factor, symbol, name, ...aliases]) => [
      id,
      { symbol, name, aliases, up: (n) => n * factor, down: (n) => n / factor },
    ]),
  );

export const UNITS = {
  length: linear([
    ["mm", 0.001, "mm", "millimeters", "millimetre", "millimeter"],
    ["cm", 0.01, "cm", "centimeters", "centimetre", "centimeter"],
    ["m", 1, "m", "meters", "metre", "meter"],
    ["km", 1000, "km", "kilometers", "kilometre", "kilometer", "kms"],
    ["in", 0.0254, "in", "inches", "inch", '"'],
    ["ft", 0.3048, "ft", "feet", "foot", "'"],
    ["yd", 0.9144, "yd", "yards", "yard"],
    ["mi", 1609.344, "mi", "miles", "mile"],
    ["nmi", 1852, "nmi", "nautical miles", "nautical mile"],
  ]),
  weight: linear([
    ["mg", 1e-6, "mg", "milligrams", "milligram"],
    ["g", 0.001, "g", "grams", "gram", "gr"],
    ["kg", 1, "kg", "kilograms", "kilogram", "kilo", "kgs"],
    ["t", 1000, "t", "tonnes", "tonne", "metric ton"],
    ["oz", 0.028349523125, "oz", "ounces", "ounce"],
    ["lb", 0.45359237, "lb", "pounds", "pound", "lbs"],
    ["st", 6.35029318, "st", "stone", "stones"],
    ["ton", 907.18474, "ton", "US tons", "us ton", "short ton"],
  ]),
  temperature: {
    c: {
      symbol: "°C",
      name: "celsius",
      aliases: ["°c", "centigrade", "degrees celsius", "degrees c"],
      up: (n) => n,
      down: (n) => n,
    },
    f: {
      symbol: "°F",
      name: "fahrenheit",
      aliases: ["°f", "degrees fahrenheit", "degrees f", "farenheit"],
      up: (n) => ((n - 32) * 5) / 9,
      down: (n) => (n * 9) / 5 + 32,
    },
    k: {
      symbol: "K",
      name: "kelvin",
      aliases: ["kelvins"],
      up: (n) => n - 273.15,
      down: (n) => n + 273.15,
    },
  },
  volume: linear([
    ["ml", 0.001, "ml", "milliliters", "millilitre", "milliliter"],
    ["l", 1, "l", "liters", "litre", "liter"],
    ["tsp", 0.00492892159375, "tsp", "teaspoons", "teaspoon"],
    ["tbsp", 0.01478676478125, "tbsp", "tablespoons", "tablespoon"],
    ["floz", 0.0295735295625, "fl oz", "fluid ounces", "fluid ounce"],
    ["cup", 0.2365882365, "cup", "cups"],
    ["pt", 0.473176473, "pt", "pints", "pint"],
    ["qt", 0.946352946, "qt", "quarts", "quart"],
    ["gal", 3.785411784, "gal", "gallons", "gallon"],
    ["m3", 1000, "m³", "cubic meters", "cubic meter", "cubic metre"],
  ]),
  area: linear([
    ["sqm", 1, "m²", "square meters", "m2", "square meter", "square metre"],
    ["sqkm", 1e6, "km²", "square kilometers", "km2", "square kilometer"],
    ["sqft", 0.09290304, "ft²", "square feet", "ft2", "square foot", "sq ft"],
    ["sqyd", 0.83612736, "yd²", "square yards", "square yard"],
    ["sqmi", 2589988.110336, "mi²", "square miles", "square mile", "sq mi"],
    ["acre", 4046.8564224, "ac", "acres"],
    ["ha", 10000, "ha", "hectares", "hectare"],
  ]),
  speed: linear([
    ["kmh", 1 / 3.6, "km/h", "kilometers per hour", "kph", "kmph"],
    ["mph", 0.44704, "mph", "miles per hour", "mile per hour"],
    ["mps", 1, "m/s", "meters per second", "metres per second"],
    ["kn", 0.514444444444, "kn", "knots", "knot"],
  ]),
  time: linear([
    ["ms", 0.001, "ms", "milliseconds", "millisecond"],
    ["s", 1, "s", "seconds", "second", "sec", "secs"],
    ["min", 60, "min", "minutes", "minute", "mins"],
    ["h", 3600, "h", "hours", "hour", "hr", "hrs"],
    ["day", 86400, "d", "days"],
    ["week", 604800, "wk", "weeks"],
    ["month", 2629746, "mo", "months"],
    ["year", 31556952, "yr", "years"],
  ]),
  data: linear([
    ["bit", 0.125, "bit", "bits"],
    ["byte", 1, "B", "bytes"],
    ["kb", 1e3, "KB", "kilobytes", "kilobyte"],
    ["mb", 1e6, "MB", "megabytes", "megabyte"],
    ["gb", 1e9, "GB", "gigabytes", "gigabyte", "gigs"],
    ["tb", 1e12, "TB", "terabytes", "terabyte"],
    ["pb", 1e15, "PB", "petabytes", "petabyte"],
    ["kib", 1024, "KiB", "kibibytes", "kibibyte"],
    ["mib", 1024 ** 2, "MiB", "mebibytes", "mebibyte"],
    ["gib", 1024 ** 3, "GiB", "gibibytes", "gibibyte"],
    ["tib", 1024 ** 4, "TiB", "tebibytes", "tebibyte"],
  ]),
};

const LOOKUP = new Map(
  Object.entries(UNITS).flatMap(([kind, units]) =>
    Object.entries(units).flatMap(([id, u]) =>
      [id, u.symbol, u.name, ...u.aliases].map((word) => [
        word.toLowerCase(),
        { kind, id },
      ]),
    ),
  ),
);

export const findUnit = (word) =>
  LOOKUP.get(word.trim().toLowerCase().replace(/\s+/g, " "));

export const convertUnits = (kind, n, from, to) =>
  UNITS[kind][to].down(UNITS[kind][from].up(n));

export const formatUnits = (n) => {
  const abs = Math.abs(n);
  if (abs && (abs < 1e-6 || abs >= 1e15))
    return n.toExponential(4).replace(/\.?0+e/, "e");
  return n.toLocaleString(
    "en-US",
    abs >= 1000
      ? { maximumFractionDigits: 2 }
      : abs >= 1
        ? { maximumFractionDigits: 4 }
        : { maximumSignificantDigits: 5 },
  );
};

const amountOf = (raw) => {
  const text = raw.replace(/,(?=\d{3}\b)/g, "").trim();
  if (!text || /^(?:an?|one)$/.test(text)) return 1;
  const parts = text.match(/^(?:(-?\d+)\s+)?(\d+)\/(\d+)$/);
  if (parts) return Number(parts[1] || 0) + parts[2] / parts[3];
  return Number(text);
};

const measure = (raw) => {
  const s = raw.trim();
  const height = s.match(
    /^(\d+)\s*(?:'|ft|feet|foot)\s*(\d+(?:\.\d+)?)\s*(?:"|''|in|inch|inches)?$/,
  );
  if (height)
    return { kind: "length", id: "ft", amount: +height[1] + height[2] / 12 };
  const m = s.match(
    /^((?:an?|one)(?=\s)|-?[\d.,]+(?:\s+\d+\/\d+)?(?:\/\d+)?)?\s*(\D.*)$/,
  );
  const unit = m && findUnit(m[2]);
  const amount = unit ? amountOf(m[1] || "") : Number.NaN;
  return Number.isFinite(amount) ? { ...unit, amount } : null;
};

export const parseUnitQuery = (query) => {
  const q = query
    .trim()
    .toLowerCase()
    .replace(/[’′]/g, "'")
    .replace(/[”″]/g, '"')
    .replace(/\s*\?+$/, "")
    .replace(/^(?:convert|what(?:'s| is))\s+/, "");
  if (q.length > 60) return null;
  const pair = (left, right) => {
    const from = measure(left);
    const to = findUnit(right);
    return from && to && from.kind === to.kind && from.id !== to.id
      ? { kind: from.kind, amount: from.amount, from: from.id, to: to.id }
      : null;
  };
  const counted = q.match(
    /^(?:how many\s+)?(.+?)\s+(?:(?:are\s+)?(?:there\s+)?in|make(?:s)?(?:\s+up)?)\s+((?:an?|one|[\d.,]+)\s*.+)$/,
  );
  const hit = counted && pair(counted[2], counted[1]);
  if (hit) return hit;
  for (const m of q.matchAll(/\s(?:to|in|into|as|=)(?=\s)/g)) {
    const found = pair(q.slice(0, m.index), q.slice(m.index + m[0].length));
    if (found) return found;
  }
  return null;
};
