import { isValidDate } from "./breadth-data.ts";

export type HsahpRecord = { date: string; hsahp: number };

export function parseHsahpData(json: unknown): HsahpRecord[] {
  if (!json || typeof json !== "object" || !("data" in json) || !Array.isArray(json.data) || json.data.length === 0 ||
      !("meta" in json) || !json.meta || typeof json.meta !== "object" ||
      !("data_as_of" in json.meta) || typeof json.meta.data_as_of !== "string" || !isValidDate(json.meta.data_as_of) ||
      !("source_url" in json.meta) || json.meta.source_url !== "https://www.hsi.com.hk/en-hk/indexes/all-indexes/") {
    throw new Error("Invalid or empty HSAHP JSON");
  }
  const dates = new Set<string>();
  const records = json.data.map((row: unknown, index: number): HsahpRecord => {
    if (!row || typeof row !== "object" || !("Date" in row) || typeof row.Date !== "string" ||
        !isValidDate(row.Date) || dates.has(row.Date) || !("Close" in row) ||
        typeof row.Close !== "number" || !Number.isFinite(row.Close) || row.Close <= 0) {
      throw new Error(`Invalid HSAHP JSON row ${index + 1}`);
    }
    dates.add(row.Date);
    return { date: row.Date, hsahp: row.Close };
  }).sort((a, b) => a.date.localeCompare(b.date));
  if (records[records.length - 1].date !== json.meta.data_as_of) {
    throw new Error("HSAHP data_as_of does not match latest row");
  }
  return records;
}

export function alignHsahpData(records: HsahpRecord[], priceDates: string[]): [number, number | null][] {
  const values = new Map(records.map((record) => [record.date, record.hsahp]));
  const first = records[0].date;
  const last = records[records.length - 1].date;
  const dates = new Set([...priceDates.filter((date) => date >= first && date <= last), ...values.keys()]);
  return Array.from(dates).sort().map((date) => [Date.parse(`${date}T00:00:00Z`), values.get(date) ?? null]);
}
