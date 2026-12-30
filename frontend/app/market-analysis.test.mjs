import { strict as assert } from "node:assert";
import { test } from "node:test";
import { parseMarketAnalysis } from "./market-analysis.ts";

const unavailable = {
  version: 1, generated_at: "2026-12-30T01:00:00Z", status: "disabled", issue: null,
  as_of_hsi_date: null, session_quality: null, source_dates: null, analysis: null,
};
const snapshot = {
  ...unavailable, status: "ok", as_of_hsi_date: "2026-12-30",
  session_quality: {
    last_completed_session: "2026-12-29", missing_sessions: ["2026-12-29"],
    provisional_price_dates: ["2026-12-30"], half_day_sessions: ["2026-12-24"],
    latest_session_missing: true,
  },
  source_dates: { technical: "2026-12-30", breadth: "2026-12-29", ah_premium: null, volatility: "2026-12-30" },
  analysis: {
    executive_summary: "模拟摘要", supporting_evidence: ["支持"], counter_evidence: ["反对"], data_limitations: ["限制"],
  },
};

test("parses available commentary and explicit unavailable states", () => {
  assert.equal(parseMarketAnalysis(snapshot).session_quality.missing_sessions[0], "2026-12-29");
  assert.equal(parseMarketAnalysis(unavailable).status, "disabled");
  assert.equal(parseMarketAnalysis({ ...unavailable, status: "error", issue: "analysis_failed" }).analysis, null);
});

test("rejects malformed or contradictory snapshots", () => {
  for (const invalid of [
    { ...snapshot, as_of_hsi_date: "2026-02-30" },
    { ...snapshot, source_dates: {} },
    { ...snapshot, analysis: { ...snapshot.analysis, supporting_evidence: [] } },
    { ...snapshot, status: "error" },
  ]) assert.throws(() => parseMarketAnalysis(invalid));
});
