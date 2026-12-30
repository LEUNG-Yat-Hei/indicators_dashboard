import { strict as assert } from "node:assert";
import { test } from "node:test";
import { oneMonthBefore, rangeStart } from "./chart-range.ts";

test("one-month range uses calendar months and clamps month-end dates", () => {
  for (const [end, start] of [
    ["2026-12-24", "2026-11-24"],
    ["2026-01-15", "2025-12-15"],
    ["2026-03-31", "2026-02-28"],
    ["2024-03-31", "2024-02-29"],
  ]) {
    assert.equal(new Date(oneMonthBefore(Date.parse(end))).toISOString().slice(0, 10), start);
  }
});

test("range presets use calendar years and clamp to available data", () => {
  const end = Date.parse("2024-02-29");
  assert.equal(new Date(rangeStart(end, Date.parse("2020-01-01"), "1y")).toISOString().slice(0, 10), "2023-02-28");
  assert.equal(rangeStart(end, Date.parse("2023-12-01"), "5y"), Date.parse("2023-12-01"));
  assert.equal(rangeStart(end, Date.parse("2020-01-01"), "all"), Date.parse("2020-01-01"));
});
