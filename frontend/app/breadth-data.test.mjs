import { strict as assert } from "node:assert";
import { test } from "node:test";
import { parseBreadthData } from "./breadth-data.ts";

const row = { Date: "2026-12-24", Breadth20: 75.79, Breadth50: 54.74, Breadth200: 42.11, Close: 22593.49 };
const payload = {
  meta: {
    source_url: "https://f10.org/index/hsi/",
    definition: "% of HSI constituents closing above 20/50/200-day WMA",
    data_as_of: row.Date,
  },
  data: [row],
};

test("sorts breadth dates and preserves missing values", () => {
  const older = { ...row, Date: "2026-12-23", Breadth50: null };
  assert.deepEqual(parseBreadthData({ ...payload, data: [row, older] }), [
    { date: older.Date, breadth20: older.Breadth20, breadth50: null, breadth200: older.Breadth200 },
    { date: row.Date, breadth20: row.Breadth20, breadth50: row.Breadth50, breadth200: row.Breadth200 },
  ]);
});

test("rejects invalid values, duplicate dates and inconsistent metadata", () => {
  for (const invalid of [
    { ...payload, data: [{ ...row, Breadth20: 101 }] },
    { ...payload, data: [{ ...row, Breadth50: "54.74" }] },
    { ...payload, data: [row, row] },
    { ...payload, data: [{ ...row, Date: "2026-02-30" }] },
    { ...payload, meta: { ...payload.meta, data_as_of: "2026-12-23" } },
    { ...payload, meta: { ...payload.meta, definition: "other indicator" } },
    { ...payload, meta: { ...payload.meta, source_url: "https://example.com/" } },
  ]) {
    assert.throws(() => parseBreadthData(invalid));
  }
});
