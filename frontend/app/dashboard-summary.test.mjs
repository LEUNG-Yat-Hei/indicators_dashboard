import { strict as assert } from "node:assert";
import { test } from "node:test";
import { formatAiText, sessionFlags } from "./dashboard-summary.ts";

test("flags missing and provisional sessions only for matching analysis dates", () => {
  const snapshot = { status: "ok", as_of_hsi_date: "2026-12-30", session_quality: {
    provisional_price_dates: ["2026-12-30"], missing_sessions: ["2026-12-29"],
  } };
  assert.deepEqual(sessionFlags(snapshot, "2026-12-30", "2026-12-28"), {
    verified: true, provisional: true, missing: ["2026-12-29"], missingBetween: ["2026-12-29"],
  });
  assert.equal(sessionFlags(snapshot, "2026-12-31", "2026-12-30").verified, false);
  assert.equal(sessionFlags(null, "2026-12-30", "2026-12-28").verified, false);
});

test("rounds only AI figures with units, not dates or other decimals", () => {
  assert.equal(formatAiText("2026-12-30：+364.8594点，-1.3828%；版本1.2345；session_quality"),
    "2026-12-30：+364.86点，-1.38%；版本1.2345；交易日数据质量");
});
