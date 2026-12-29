import { isValidDate } from "./breadth-data.ts";
import type { DailyRecord } from "./price-data.ts";

export type VolatilityRecord = { date: string; close: number };

export function parseVolatilityData(json: unknown): VolatilityRecord[] {
  if (!json || typeof json !== "object" || !("data" in json) || !Array.isArray(json.data) || json.data.length === 0 ||
      !("meta" in json) || !json.meta || typeof json.meta !== "object" ||
      !("ticker" in json.meta) || json.meta.ticker !== "^HSIL" ||
      !("source_url" in json.meta) || json.meta.source_url !== "https://finance.yahoo.com/quote/%5EHSIL/" ||
      !("count" in json.meta) || json.meta.count !== json.data.length ||
      !("data_as_of" in json.meta) || typeof json.meta.data_as_of !== "string" ||
      !("date_range" in json.meta) || !Array.isArray(json.meta.date_range) || json.meta.date_range.length !== 2) {
    throw new Error("Invalid or empty HSI volatility JSON");
  }
  const dates = new Set<string>();
  const records = json.data.map((row: unknown, index: number): VolatilityRecord => {
    if (!row || typeof row !== "object" || !("Date" in row) || typeof row.Date !== "string" ||
        !isValidDate(row.Date) || dates.has(row.Date) || !("Close" in row) ||
        typeof row.Close !== "number" || !Number.isFinite(row.Close) || row.Close <= 0) {
      throw new Error(`Invalid HSI volatility JSON row ${index + 1}`);
    }
    dates.add(row.Date);
    return { date: row.Date, close: row.Close };
  }).sort((a, b) => a.date.localeCompare(b.date));
  if (json.meta.date_range[0] !== records[0].date ||
      json.meta.date_range[1] !== records[records.length - 1].date ||
      json.meta.data_as_of !== records[records.length - 1].date) {
    throw new Error("HSI volatility metadata does not match records");
  }
  return records;
}

export function alignVolatilityData(prices: DailyRecord[], volatility: VolatilityRecord[]): [number, number | null, number | null][] {
  const pricesByDate = new Map(prices.map((row) => [row.date, row.close]));
  const volatilityByDate = new Map(volatility.map((row) => [row.date, row.close]));
  return Array.from(new Set([...pricesByDate.keys(), ...volatilityByDate.keys()])).sort().map((date) => [
    Date.parse(`${date}T00:00:00Z`), pricesByDate.get(date) ?? null, volatilityByDate.get(date) ?? null,
  ]);
}
