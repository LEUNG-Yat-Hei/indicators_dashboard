import { strict as assert } from "node:assert";
import { test } from "node:test";
import { alignVolatilityData, parseVolatilityData } from "./volatility-data.ts";

const row = { Date: "2026-12-28", Close: 19.47 };
const payload = {
  meta: {
    ticker: "^HSIL",
    source_url: "https://finance.yahoo.com/quote/%5EHSIL/",
    count: 1,
    data_as_of: row.Date,
    date_range: [row.Date, row.Date],
  },
  data: [row],
};

test("sorts and aligns each series without filling missing dates", () => {
  const older = { Date: "2026-12-24", Close: 18 };
  const volatility = parseVolatilityData({
    meta: { ...payload.meta, count: 2, date_range: [older.Date, row.Date] },
    data: [row, older],
  });
  assert.deepEqual(alignVolatilityData([
    { date: "2026-12-25", close: 25000 },
    { date: row.Date, close: 25100 },
    { date: "2026-12-29", close: 25200 },
  ], volatility), [
    [Date.parse("2026-12-24T00:00:00Z"), null, 18],
    [Date.parse("2026-12-25T00:00:00Z"), 25000, null],
    [Date.parse("2026-12-28T00:00:00Z"), 25100, 19.47],
    [Date.parse("2026-12-29T00:00:00Z"), 25200, null],
  ]);
});

test("rejects malformed, duplicate and inconsistent volatility data", () => {
  for (const invalid of [
    { ...payload, data: [] },
    { ...payload, data: [row, row], meta: { ...payload.meta, count: 2 } },
    { ...payload, data: [{ ...row, Date: "2026-02-30" }] },
    { ...payload, data: [{ ...row, Close: null }] },
    { ...payload, data: [{ ...row, Close: 0 }] },
    { ...payload, meta: { ...payload.meta, ticker: "^HSI" } },
    { ...payload, meta: { ...payload.meta, count: 2 } },
    { ...payload, meta: { ...payload.meta, data_as_of: "2026-12-27" } },
    { ...payload, meta: { ...payload.meta, date_range: ["2026-12-01", row.Date] } },
  ]) assert.throws(() => parseVolatilityData(invalid));
});
