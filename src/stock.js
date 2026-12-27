const UNITS = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 };

const amount = (value) => {
  const [, digits, unit] =
    String(value ?? "")
      .replaceAll(",", "")
      .match(/^(-?[\d.]+)([KMBT%]?)$/) || [];
  const n = Number.parseFloat(digits);
  return Number.isFinite(n) ? n * (UNITS[unit] ?? 1) : undefined;
};

const earningsDate = (value, now) => {
  const [, month, day, year, estimated] =
    String(value ?? "").match(/^(\d{2})\/(\d{2})\/(\d{4})(\(est\))?$/) || [];
  if (!year) return;
  const date = Date.UTC(year, month - 1, day);
  if (date + 86400000 < now) return;
  const text = new Date(date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  return estimated ? `${text} est.` : text;
};

export const stockUrl = (symbol) =>
  /^[A-Z]{1,5}(-[A-Z])?$/i.test(symbol)
    ? `https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${symbol.toUpperCase().replace("-", ".")}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json&events=1`
    : null;

export const stockDetails = (body, now = Date.now()) => {
  const quote = body?.FormattedQuoteResult?.FormattedQuote?.[0];
  if (quote?.code !== 0) return null;
  return {
    marketCap: amount(quote.mktcapView),
    yield: amount(quote.dividendyield),
    avgVolume: amount(quote.tendayavgvol),
    earnings: earningsDate(quote.EventData?.next_earnings_date, now),
  };
};
