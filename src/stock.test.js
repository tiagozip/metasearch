import { expect, test } from "bun:test";
import { stockDetails, stockUrl } from "./stock.js";

const body = (quote) => ({
  FormattedQuoteResult: { FormattedQuote: [{ code: 0, ...quote }] },
});
const now = Date.UTC(2026, 11, 27);

test("reads a stock", () => {
  expect(
    stockDetails(
      body({
        mktcapView: "5.023T",
        dividendyield: "0.31%",
        tendayavgvol: "52.85M",
        EventData: { next_earnings_date: "01/27/2027(est)" },
      }),
      now,
    ),
  ).toEqual({
    marketCap: 5.023e12,
    yield: 0.31,
    avgVolume: 52.85e6,
    earnings: "Jan 27, 2027 est.",
  });
});

test("leaves out what a fund does not have", () => {
  const fund = stockDetails(body({ dividendyield: "1.13%" }), now);
  expect(fund.yield).toBe(1.13);
  expect(fund.marketCap).toBeUndefined();
  expect(fund.earnings).toBeUndefined();
});

test("drops past earnings dates and unknown symbols", () => {
  const past = { EventData: { next_earnings_date: "11/02/2026" } };
  expect(stockDetails(body(past), now).earnings).toBeUndefined();
  expect(stockDetails(body({ code: 1 }), now)).toBeNull();
  expect(stockDetails(null, now)).toBeNull();
});

test("only asks about us symbols", () => {
  expect(stockUrl("brk-b")).toContain("symbols=BRK.B&");
  expect(stockUrl("SAP.DE")).toBeNull();
  expect(stockUrl("^GSPC")).toBeNull();
});
