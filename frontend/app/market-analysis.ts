import { isValidDate } from "./breadth-data.ts";

type Analysis = {
  executive_summary: string;
  supporting_evidence: string[];
  counter_evidence: string[];
  data_limitations: string[];
};

export type MarketAnalysisSnapshot = {
  generated_at: string;
  status: "ok" | "disabled" | "error";
  issue: "invalid_setting" | "invalid_datasets" | "missing_configuration" | "analysis_failed" | null;
  as_of_hsi_date: string | null;
  session_quality: {
    last_completed_session: string;
    missing_sessions: string[];
    provisional_price_dates: string[];
    half_day_sessions: string[];
    latest_session_missing: boolean;
  } | null;
  source_dates: Record<"technical" | "breadth" | "ah_premium" | "volatility", string | null> | null;
  analysis: Analysis | null;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && isValidDate(value);
}

function isDateList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isDate);
}

function isNullableDate(value: unknown): value is string | null {
  return value === null || isDate(value);
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 &&
    value.every((item) => typeof item === "string" && item.trim().length > 0);
}

function isIssue(value: unknown): value is NonNullable<MarketAnalysisSnapshot["issue"]> {
  return value === "invalid_setting" || value === "invalid_datasets" ||
    value === "missing_configuration" || value === "analysis_failed";
}

export function parseMarketAnalysis(value: unknown): MarketAnalysisSnapshot {
  if (!isObject(value) || value.version !== 1 || typeof value.generated_at !== "string" ||
      !Number.isFinite(Date.parse(value.generated_at)) ||
      (value.status !== "ok" && value.status !== "disabled" && value.status !== "error") ||
      (value.status === "error" ? !isIssue(value.issue) : value.issue !== null)) {
    throw new Error("Invalid market analysis status");
  }
  if (value.status !== "ok") {
    if (value.analysis !== null || value.as_of_hsi_date !== null || value.session_quality !== null || value.source_dates !== null) {
      throw new Error("Unexpected data in unavailable analysis");
    }
    const issue = isIssue(value.issue) ? value.issue : null;
    return { generated_at: value.generated_at, status: value.status, issue, as_of_hsi_date: null,
      session_quality: null, source_dates: null, analysis: null };
  }
  const quality = value.session_quality;
  const dates = value.source_dates;
  const analysis = value.analysis;
  if (!isDate(value.as_of_hsi_date) || !isObject(quality) ||
      !isDate(quality.last_completed_session) || !isDateList(quality.missing_sessions) ||
      !isDateList(quality.provisional_price_dates) || !isDateList(quality.half_day_sessions) ||
      typeof quality.latest_session_missing !== "boolean" || !isObject(dates) ||
      !isNullableDate(dates.technical) || !isNullableDate(dates.breadth) ||
      !isNullableDate(dates.ah_premium) || !isNullableDate(dates.volatility) ||
      !isObject(analysis) || typeof analysis.executive_summary !== "string" || !analysis.executive_summary.trim() ||
      !isTextList(analysis.supporting_evidence) || !isTextList(analysis.counter_evidence) ||
      !isTextList(analysis.data_limitations)) {
    throw new Error("Invalid market analysis content");
  }
  return {
    generated_at: value.generated_at,
    status: value.status,
    issue: null,
    as_of_hsi_date: value.as_of_hsi_date,
    session_quality: {
      last_completed_session: quality.last_completed_session,
      missing_sessions: quality.missing_sessions,
      provisional_price_dates: quality.provisional_price_dates,
      half_day_sessions: quality.half_day_sessions,
      latest_session_missing: quality.latest_session_missing,
    },
    source_dates: {
      technical: dates.technical,
      breadth: dates.breadth,
      ah_premium: dates.ah_premium,
      volatility: dates.volatility,
    },
    analysis: {
      executive_summary: analysis.executive_summary,
      supporting_evidence: analysis.supporting_evidence,
      counter_evidence: analysis.counter_evidence,
      data_limitations: analysis.data_limitations,
    },
  };
}
