import { strict as assert } from "node:assert";
import { test } from "node:test";
import { oneMonthBefore } from "./chart-range.ts";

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
