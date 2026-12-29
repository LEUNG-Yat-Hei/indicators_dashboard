import { strict as assert } from "node:assert";
import { test } from "node:test";
import { parseHsahpData, alignHsahpData } from "./hsahp-data.ts";

const row = { Date: "2026-12-28", Close: 134.7 };
const payload = {
  meta: {
    source_url: "https://www.hsi.com.hk/en-hk/indexes/all-indexes/",
    data_as_of: row.Date,
  },
  data: [row],
};

test("sorts data and preserves AH-only dates and missing price-day values", () => {
  const older = { Date: "2026-12-24", Close: 135 };
  const rows = parseHsahpData({ ...payload, data: [row, older] });
  assert.deepEqual(rows, [{ date: older.Date, hsahp: older.Close }, { date: row.Date, hsahp: row.Close }]);
  assert.deepEqual(alignHsahpData(rows, ["2026-12-01", "2026-12-25", row.Date, "2027-01-02"]), [
    [Date.parse("2026-12-24T00:00:00Z"), 135],
    [Date.parse("2026-12-25T00:00:00Z"), null],
    [Date.parse("2026-12-28T00:00:00Z"), 134.7],
  ]);
});

test("rejects malformed, duplicate or inconsistent observations", () => {
  for (const invalid of [
    { ...payload, data: [] },
    { ...payload, data: [row, row] },
    { ...payload, data: [{ ...row, Date: "2026-02-30" }] },
    { ...payload, data: [{ ...row, Close: null }] },
    { ...payload, data: [{ ...row, Close: 0 }] },
    { ...payload, meta: { ...payload.meta, data_as_of: "2026-12-24" } },
    { ...payload, meta: { ...payload.meta, source_url: "https://example.com/" } },
  ]) {
    assert.throws(() => parseHsahpData(invalid));
  }
});
