import { strict as assert } from "node:assert";
import { test } from "node:test";
import { describeSourceStatus, parseScrapeStatus } from "./scrape-status.ts";

const ok = { state: "ok", data_as_of: "2026-12-28", issue: null };
const payload = {
  started_at: "2026-12-30T01:00:00+00:00",
  sources: {
    price: ok,
    technical: ok,
    breadth: ok,
    ah_premium: ok,
    volatility: {
      state: "warning", data_as_of: "2026-12-28",
      issue: "incomplete_latest", unavailable_date: "2026-12-29",
    },
  },
};

test("reports incomplete latest observations without changing the observation date", () => {
  const status = parseScrapeStatus(payload);
  assert.equal(status.sources.volatility.data_as_of, "2026-12-28");
  assert.match(describeSourceStatus(status.sources.volatility), /2026-12-29/);
});

test("rejects missing and malformed status information", () => {
  for (const invalid of [
    { ...payload, sources: {} },
    { ...payload, started_at: "invalid" },
    { ...payload, sources: { ...payload.sources, price: { ...ok, data_as_of: "2026-02-30" } } },
    { ...payload, sources: { ...payload.sources, volatility: { state: "warning", data_as_of: "2026-12-28", issue: "incomplete_latest" } } },
  ]) assert.throws(() => parseScrapeStatus(invalid));
});
