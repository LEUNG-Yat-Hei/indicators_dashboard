import { isValidDate } from "./breadth-data.ts";

export type DailyRecord = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type IndicatorRecord = {
  date: string;
  close: number;
  rsi7: number;
  rsi14: number;
  rsi30: number;
  bias60: number;
  bias120: number;
  macd: number;
  macdSignal: number;
  macdHist: number;
};

const MACD_METHOD = "EMA(12) - EMA(26); signal = EMA(9) of MACD; histogram = MACD - signal; SMA-seeded EMA";

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isRsiValue(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0 && value <= 100;
}

function hasPeriods(value: unknown, expected: number[]): boolean {
  return Array.isArray(value) && value.length === expected.length &&
    value.every((period, index) => period === expected[index]);
}

function isMacdSpec(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const spec = value as Record<string, unknown>;
  return spec.fast === 12 && spec.slow === 26 && spec.signal === 9;
}

export function parseDailyData(json: unknown): DailyRecord[] {
  if (!Array.isArray(json) || json.length === 0) {
    throw new Error("Invalid or empty HSI daily JSON");
  }
  const dates = new Set<string>();
  return json.map((row: unknown, index: number): DailyRecord => {
    if (!row || typeof row !== "object" || !("Date" in row) || typeof row.Date !== "string" ||
        !isValidDate(row.Date) || dates.has(row.Date) ||
        !("Open" in row) || !isFiniteNumber(row.Open) || row.Open <= 0 ||
        !("High" in row) || !isFiniteNumber(row.High) || row.High <= 0 ||
        !("Low" in row) || !isFiniteNumber(row.Low) || row.Low <= 0 ||
        !("Close" in row) || !isFiniteNumber(row.Close) || row.Close <= 0 ||
        !("Volume" in row) || !isFiniteNumber(row.Volume) || row.Volume < 0) {
      throw new Error(`Invalid HSI daily JSON row ${index + 1}`);
    }
    dates.add(row.Date);
    return { date: row.Date, open: row.Open, high: row.High, low: row.Low, close: row.Close, volume: row.Volume };
  }).sort((a, b) => a.date.localeCompare(b.date));
}

export function parseIndicatorData(json: unknown): IndicatorRecord[] {
  if (!json || typeof json !== "object" || !("data" in json) || !Array.isArray(json.data) || json.data.length === 0 ||
      !("meta" in json) || !json.meta || typeof json.meta !== "object" ||
      !("symbol" in json.meta) || json.meta.symbol !== "^HSI" ||
      !("count" in json.meta) || json.meta.count !== json.data.length ||
      !("date_range" in json.meta) || !Array.isArray(json.meta.date_range) || json.meta.date_range.length !== 2 ||
      !("indicators" in json.meta) || !json.meta.indicators || typeof json.meta.indicators !== "object" ||
      !("RSI" in json.meta.indicators) || !hasPeriods(json.meta.indicators.RSI, [7, 14, 30]) ||
      !("BIAS" in json.meta.indicators) || !hasPeriods(json.meta.indicators.BIAS, [60, 120]) ||
      !("MACD" in json.meta.indicators) || !isMacdSpec(json.meta.indicators.MACD) ||
      !("methods" in json.meta) || !json.meta.methods || typeof json.meta.methods !== "object" ||
      !("RSI" in json.meta.methods) || json.meta.methods.RSI !== "Wilder" ||
      !("BIAS" in json.meta.methods) || json.meta.methods.BIAS !== "(Close - MA) / MA * 100" ||
      !("MACD" in json.meta.methods) || json.meta.methods.MACD !== MACD_METHOD) {
    throw new Error("Invalid or empty HSI indicators JSON");
  }
  const dates = new Set<string>();
  const records = json.data.map((row: unknown, index: number): IndicatorRecord => {
    if (!row || typeof row !== "object" || !("Date" in row) || typeof row.Date !== "string" ||
        !isValidDate(row.Date) || dates.has(row.Date) ||
        !("Close" in row) || !isFiniteNumber(row.Close) || row.Close <= 0 ||
        !("RSI7" in row) || !isRsiValue(row.RSI7) ||
        !("RSI14" in row) || !isRsiValue(row.RSI14) ||
        !("RSI30" in row) || !isRsiValue(row.RSI30) ||
        !("BIAS60" in row) || !isFiniteNumber(row.BIAS60) ||
        !("BIAS120" in row) || !isFiniteNumber(row.BIAS120) ||
        !("MACD" in row) || !isFiniteNumber(row.MACD) ||
        !("MACDSignal" in row) || !isFiniteNumber(row.MACDSignal) ||
        !("MACDHist" in row) || !isFiniteNumber(row.MACDHist)) {
      throw new Error(`Invalid HSI indicators JSON row ${index + 1}`);
    }
    dates.add(row.Date);
    return {
      date: row.Date, close: row.Close, rsi7: row.RSI7, rsi14: row.RSI14, rsi30: row.RSI30,
      bias60: row.BIAS60, bias120: row.BIAS120, macd: row.MACD, macdSignal: row.MACDSignal, macdHist: row.MACDHist,
    };
  }).sort((a, b) => a.date.localeCompare(b.date));
  if (json.meta.date_range[0] !== records[0].date || json.meta.date_range[1] !== records[records.length - 1].date) {
    throw new Error("HSI indicators date_range does not match records");
  }
  return records;
}

export function validateIndicatorPrices(prices: DailyRecord[], indicators: IndicatorRecord[]): void {
  const pricesByDate = new Map(prices.map((record) => [record.date, record.close]));
  for (const record of indicators) {
    const price = pricesByDate.get(record.date);
    if (price === undefined || Math.abs(price - record.close) > 0.00501) {
      throw new Error(`HSI indicators do not match daily price for ${record.date}`);
    }
  }
}
