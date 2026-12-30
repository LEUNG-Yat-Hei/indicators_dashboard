import type { Chart, Point, SVGElement as HighchartsSvg } from "highcharts";
import { alertInk, type ScaleId } from "./zones.ts";

const scaleBySeries: Record<string, ScaleId> = {
  breadth20: "breadth",
  breadth50: "breadth",
  breadth200: "breadth",
  rsi7: "rsi",
  rsi14: "rsi",
  rsi30: "rsi",
  bias60: "bias",
  bias120: "bias",
  volatility: "vhsi",
  hsahp: "hsahp",
};

function paint(label: HighchartsSvg, ink: string) {
  label.css({ color: ink });
  const node = label.element;
  if (!(node instanceof Element)) return;
  if (node instanceof SVGElement && node.tagName === "text") node.setAttribute("fill", ink);
  for (const text of node.querySelectorAll("text, tspan")) text.setAttribute("fill", ink);
}

export function paintZoneLabels(chart: Chart) {
  for (const series of chart.series) {
    const scale = series.options.id ? scaleBySeries[series.options.id] : undefined;
    // A series hidden with setVisible has no points while the chart is redrawing.
    if (!scale || !series.visible || !series.points) continue;
    const { min, max } = series.xAxis.getExtremes();
    let last: Point | undefined;
    for (let index = series.points.length - 1; index >= 0; index -= 1) {
      const point = series.points[index];
      if (point.x >= min && point.x <= max && typeof point.y === "number") {
        last = point;
        break;
      }
    }
    const label = (last as (Point & { dataLabel?: HighchartsSvg }) | undefined)?.dataLabel;
    if (!last || typeof last.y !== "number" || !label) continue;
    paint(label, alertInk(scale, last.y, String(series.color ?? "#000000")));
  }
}

export function visibleEndLabel(this: Point): string | undefined {
  if (!this.series.points) return undefined;
  const { min, max } = this.series.xAxis.getExtremes();
  for (let index = this.series.points.length - 1; index >= 0; index--) {
    const point = this.series.points[index];
    if (point.x >= min && point.x <= max && typeof point.y === "number") {
      if (point !== this || typeof this.y !== "number") return undefined;
      const suffix = this.series.name.startsWith("BIAS") ? "%" : "";
      return `${this.series.name} ${this.y.toFixed(2)}${suffix}`;
    }
  }
  return undefined;
}
