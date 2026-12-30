import { isValidDate } from "./breadth-data.ts";

export const sourceLabels = {
  price: "恒生指数价格",
  technical: "RSI / BIAS",
  breadth: "市场宽度",
  ah_premium: "AH 股溢价指数",
  volatility: "恒指波幅指数",
} as const;

type SourceKey = keyof typeof sourceLabels;
type State = "ok" | "warning" | "error" | "pending";
type Issue = "update_failed" | "invalid_output" | "older_output" | "incomplete_latest" | "missing_prices" | "upstream_stale";

export type SourceStatus = {
  state: State;
  data_as_of: string | null;
  issue: Issue | null;
  unavailable_date?: string;
};
export type ScrapeStatus = {
  started_at: string;
  sources: Record<SourceKey, SourceStatus>;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseScrapeStatus(value: unknown): ScrapeStatus {
  if (!isObject(value) || typeof value.started_at !== "string" ||
      !Number.isFinite(Date.parse(value.started_at)) || !isObject(value.sources)) {
    throw new Error("Invalid scrape status");
  }
  const sources = {} as Record<SourceKey, SourceStatus>;
  for (const key of Object.keys(sourceLabels) as SourceKey[]) {
    const entry = value.sources[key];
    if (!isObject(entry) ||
        (entry.state !== "ok" && entry.state !== "warning" && entry.state !== "error" && entry.state !== "pending") ||
        (entry.data_as_of !== null && (typeof entry.data_as_of !== "string" || !isValidDate(entry.data_as_of))) ||
        (entry.issue !== null && entry.issue !== "update_failed" && entry.issue !== "invalid_output" &&
         entry.issue !== "older_output" && entry.issue !== "incomplete_latest" && entry.issue !== "missing_prices" &&
         entry.issue !== "upstream_stale") ||
        (entry.unavailable_date !== undefined &&
         (typeof entry.unavailable_date !== "string" || !isValidDate(entry.unavailable_date))) ||
        ((entry.state === "ok" || entry.state === "warning") && entry.data_as_of === null) ||
        ((entry.state === "ok" || entry.state === "pending") && entry.issue !== null) ||
        ((entry.state === "warning" || entry.state === "error") && entry.issue === null) ||
        (entry.issue === "incomplete_latest" && typeof entry.unavailable_date !== "string")) {
      throw new Error(`Invalid scrape status for ${key}`);
    }
    sources[key] = {
      state: entry.state,
      data_as_of: entry.data_as_of,
      issue: entry.issue,
      ...(typeof entry.unavailable_date === "string" ? { unavailable_date: entry.unavailable_date } : {}),
    };
  }
  return { started_at: value.started_at, sources };
}

export function describeSourceStatus(status: SourceStatus): string {
  if (status.state === "pending") return "更新尚未完成";
  if (status.state === "error") return "更新失败，暂无可用数据";
  if (status.issue === "incomplete_latest") return `${status.unavailable_date} 数据不完整，使用之前的完整数据`;
  if (status.issue === "older_output") return "新数据较旧，沿用已保存数据";
  if (status.issue === "invalid_output") return "新数据未通过验证，沿用已保存数据";
  if (status.issue === "upstream_stale") return "使用已保存的价格数据计算";
  if (status.state === "warning") return "更新失败，沿用已保存数据";
  return "更新完成";
}
