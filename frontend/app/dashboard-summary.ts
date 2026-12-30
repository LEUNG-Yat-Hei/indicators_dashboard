import type { MarketAnalysisSnapshot } from "./market-analysis.ts";

export function sessionFlags(snapshot: MarketAnalysisSnapshot | null, latestDate: string, previousDate: string | null) {
  const quality = snapshot?.status === "ok" && snapshot.as_of_hsi_date === latestDate ? snapshot.session_quality : null;
  return {
    verified: quality !== null,
    provisional: quality?.provisional_price_dates.includes(latestDate) ?? false,
    missing: quality?.missing_sessions ?? [],
    missingBetween: previousDate && quality ? quality.missing_sessions.filter((day) => day > previousDate && day < latestDate) : [],
  };
}

export function formatAiText(text: string): string {
  return text.replaceAll("session_quality", "交易日数据质量")
    .replace(/(^|[^\d.,])([+-]?\d[\d,]*\.\d{3,})(?=\s*(?:%|点|个百分点))/g, (_match, prefix: string, value: string) => {
      const number = Number(value.replaceAll(",", ""));
      return `${prefix}${value.startsWith("+") ? "+" : ""}${number.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    });
}
