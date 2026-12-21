import { expect, test } from "bun:test";
import {
  formatDuration,
  parseTimerQuery,
} from "../public/assets/widgets/durations.js";
import {
  convertUnits,
  formatUnits,
  parseUnitQuery,
} from "../public/assets/widgets/units.js";
import { parseZoneQuery, shiftClock } from "../public/assets/widgets/zones.js";

const converted = (q) => {
  const p = parseUnitQuery(q);
  return (
    p && `${formatUnits(convertUnits(p.kind, p.amount, p.from, p.to))} ${p.to}`
  );
};

test("unit queries convert however they're phrased", () => {
  expect(converted("10 km to miles")).toBe("6.2137 mi");
  expect(converted("convert 180c to f")).toBe("356 f");
  expect(converted("-40 °F in celsius")).toBe("-40 c");
  expect(converted("5'11\" in cm")).toBe("180.34 cm");
  expect(converted("5 ft 11 in to cm")).toBe("180.34 cm");
  expect(converted("10 in to cm")).toBe("25.4 cm");
  expect(converted("1/2 cup to ml")).toBe("118.2941 ml");
  expect(converted("1 1/2 cups in ml")).toBe("354.8824 ml");
  expect(converted("1,000 lbs to kg")).toBe("453.5924 kg");
  expect(converted("km to miles")).toBe("0.62137 mi");
  expect(converted("how many feet in a mile?")).toBe("5,280 ft");
  expect(converted("seconds in a day")).toBe("86,400 s");
  expect(converted("1 gb to mb")).toBe("1,000 mb");
});

test("ordinary searches aren't unit queries", () => {
  for (const q of [
    "how to get to miles",
    "10 km to kg",
    "days in october",
    "100 usd to eur",
    "miles davis",
    "road to hell",
    "255 in binary",
  ])
    expect(parseUnitQuery(q)).toBe(null);
});

test("timer queries read durations", () => {
  const seconds = (q) => parseTimerQuery(q)?.seconds;
  expect(seconds("5 minute timer")).toBe(300);
  expect(seconds("set a timer for 1 hour and 30 minutes")).toBe(5400);
  expect(seconds("timer 1h30m")).toBe(5400);
  expect(seconds("90 sec countdown timer")).toBe(90);
  expect(seconds("timer 2:30")).toBe(150);
  expect(parseTimerQuery("timer")).toEqual({ seconds: 300, auto: false });
  expect(parseTimerQuery("egg timer")).toBe(null);
  expect(parseTimerQuery("countdown to christmas")).toBe(null);
  expect(formatDuration(3909)).toBe("1:05:09");
  expect(formatDuration(65)).toBe("1:05");
});

test("time zone queries convert across days", () => {
  const winter = Date.UTC(2026, 11, 21, 12);
  const p = parseZoneQuery("3pm est to cet");
  expect(p.minutes).toBe(900);
  expect(shiftClock(p.minutes, p.from, p.to, winter)).toEqual({
    minutes: 1260,
    days: 0,
    ahead: 360,
  });
  const t = parseZoneQuery("8:30 pm in new york to tokyo time");
  expect(shiftClock(t.minutes, t.from, t.to, winter)).toEqual({
    minutes: 630,
    days: 1,
    ahead: 840,
  });
  expect(parseZoneQuery("est to cet").minutes).toBe(null);
  expect(parseZoneQuery("12am utc to pst").minutes).toBe(0);
  expect(parseZoneQuery("25:00 utc to pst")).toBe(null);
  expect(parseZoneQuery("flights to london")).toBe(null);
  expect(parseZoneQuery("things to do in paris")).toBe(null);
});
