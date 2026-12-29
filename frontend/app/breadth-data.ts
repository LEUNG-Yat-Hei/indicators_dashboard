export type BreadthRecord = {
  date: string;
  breadth20: number | null;
  breadth50: number | null;
  breadth200: number | null;
};

export function isValidDate(date: string): boolean {
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 10) === date;
}

function isBreadthValue(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100);
}

export function parseBreadthData(json: unknown): BreadthRecord[] {
  if (!json || typeof json !== "object" || !("data" in json) || !Array.isArray(json.data) || json.data.length === 0 ||
      !("meta" in json) || !json.meta || typeof json.meta !== "object" ||
      !("data_as_of" in json.meta) || typeof json.meta.data_as_of !== "string" || !isValidDate(json.meta.data_as_of) ||
      !("source_url" in json.meta) || json.meta.source_url !== "https://f10.org/index/hsi/" ||
      !("definition" in json.meta) || json.meta.definition !== "% of HSI constituents closing above 20/50/200-day WMA") {
    throw new Error("Invalid or empty HSI breadth JSON");
  }

  const dates = new Set<string>();
  const records = json.data.map((row: unknown, index: number): BreadthRecord => {
    if (!row || typeof row !== "object" || !("Date" in row) || typeof row.Date !== "string" || !isValidDate(row.Date) ||
        !("Breadth20" in row) || !("Breadth50" in row) || !("Breadth200" in row) ||
        !isBreadthValue(row.Breadth20) || !isBreadthValue(row.Breadth50) || !isBreadthValue(row.Breadth200) ||
        dates.has(row.Date)) {
      throw new Error(`Invalid HSI breadth JSON row ${index + 1}`);
    }
    dates.add(row.Date);
    return { date: row.Date, breadth20: row.Breadth20, breadth50: row.Breadth50, breadth200: row.Breadth200 };
  }).sort((a, b) => a.date.localeCompare(b.date));
  if (records[records.length - 1].date !== json.meta.data_as_of) {
    throw new Error("HSI breadth data_as_of does not match latest row");
  }
  return records;
}
