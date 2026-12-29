import type { Chart } from "highcharts";

export function oneMonthBefore(timestamp: number): number {
  const date = new Date(timestamp);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - 1);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.getTime();
}

export function lineWidthForRange(min: number, max: number): number {
  const years = (max - min) / (365.25 * 24 * 60 * 60 * 1000);
  return years <= 2 ? 2 : years <= 10 ? 1.5 : 1;
}

export function formatVisibleRange(chart: Chart): string {
  const { min, max, dataMin, dataMax } = chart.xAxis[0].getExtremes();
  if (![min, max, dataMin, dataMax].every(Number.isFinite)) return "—";
  const date = (value: number) => new Date(value).toISOString().slice(0, 10).replaceAll("-", ".");
  return `${date(Math.max(min, dataMin))} — ${date(Math.min(max, dataMax))}`;
}
