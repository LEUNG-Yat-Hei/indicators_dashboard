import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseDailyData, parseIndicatorData, validateIndicatorPrices } from "./price-data.ts";
import { parseVolatilityData } from "./volatility-data.ts";

const daily = { Date: "2026-12-29", Open: 100, High: 110, Low: 90, Close: 105, Volume: 0 };
const indicator = {
  Date: daily.Date, Close: 105, RSI7: 55, RSI14: 50, RSI30: 45, BIAS60: -1.5, BIAS120: 2.5,
  MACD: 12.5, MACDSignal: 8.25, MACDHist: 4.25,
};
const macdMethod = "EMA(12) - EMA(26); signal = EMA(9) of MACD; histogram = MACD - signal; SMA-seeded EMA";
const indicators = {
  meta: {
    symbol: "^HSI", count: 1, date_range: [daily.Date, daily.Date],
    indicators: { RSI: [7, 14, 30], BIAS: [60, 120], MACD: { fast: 12, slow: 26, signal: 9 } },
    methods: { RSI: "Wilder", BIAS: "(Close - MA) / MA * 100", MACD: macdMethod },
  },
  data: [indicator],
};

test("parses and sorts daily price records without losing zero volume", () => {
  const older = { ...daily, Date: "2026-12-28", Close: 100 };
  assert.deepEqual(parseDailyData([daily, older]), [
    { date: older.Date, open: 100, high: 110, low: 90, close: 100, volume: 0 },
    { date: daily.Date, open: 100, high: 110, low: 90, close: 105, volume: 0 },
  ]);
});

test("rejects malformed, duplicate or invalid daily records", () => {
  for (const invalid of [[], [daily, daily], [{ ...daily, Date: "2026-02-30" }],
    [{ ...daily, Close: null }], [{ ...daily, Open: "100" }], [{ ...daily, Volume: -1 }]]) {
    assert.throws(() => parseDailyData(invalid));
  }
});

test("parses the indicator JSON and validates its metadata", () => {
  assert.deepEqual(parseIndicatorData(indicators), [{
    date: daily.Date, close: 105, rsi7: 55, rsi14: 50, rsi30: 45, bias60: -1.5, bias120: 2.5,
    macd: 12.5, macdSignal: 8.25, macdHist: 4.25,
  }]);
  for (const invalid of [
    { ...indicators, data: [] },
    { ...indicators, data: [{ ...indicator, RSI7: 101 }] },
    { ...indicators, data: [{ ...indicator, BIAS60: null }] },
    { ...indicators, data: [{ ...indicator, MACDHist: null }] },
    { ...indicators, meta: { ...indicators.meta, count: 2 } },
    { ...indicators, meta: { ...indicators.meta, date_range: ["2026-12-28", daily.Date] } },
    { ...indicators, meta: { ...indicators.meta, indicators: { RSI: [7, 14], BIAS: [60, 120], MACD: indicators.meta.indicators.MACD } } },
    { ...indicators, meta: { ...indicators.meta, indicators: { RSI: ["7", 14, 30], BIAS: [60, 120], MACD: indicators.meta.indicators.MACD } } },
    { ...indicators, meta: { ...indicators.meta, indicators: { ...indicators.meta.indicators, MACD: { fast: 12, slow: 26, signal: 8 } } } },
    { ...indicators, meta: { ...indicators.meta, methods: { ...indicators.meta.methods, RSI: "other" } } },
    { ...indicators, meta: { ...indicators.meta, methods: { ...indicators.meta.methods, MACD: "other" } } },
  ]) {
    assert.throws(() => parseIndicatorData(invalid));
  }
  assert.throws(() => parseIndicatorData({
    meta: { ...indicators.meta, count: 2 },
    data: [indicator, indicator],
  }));
});

test("validates indicator prices against daily closes within rounding tolerance", () => {
  const prices = parseDailyData([{ ...daily, Close: 105.0049 }]);
  const rows = parseIndicatorData(indicators);
  assert.doesNotThrow(() => validateIndicatorPrices(prices, rows));
  assert.throws(() => validateIndicatorPrices(parseDailyData([{ ...daily, Close: 105.01 }]), rows));
  assert.throws(() => validateIndicatorPrices(parseDailyData([{ ...daily, Date: "2026-12-28" }]), rows));
});

test("repository market datasets are valid and indicators match prices", () => {
  const load = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}`, import.meta.url), "utf8"));
  const prices = parseDailyData(load("hsi_20y_daily.json"));
  const indicators = parseIndicatorData(load("hsi_indicators.json"));
  validateIndicatorPrices(prices, indicators);
  assert.ok(parseVolatilityData(load("hsi_volatility.json")).length > 0);
});
