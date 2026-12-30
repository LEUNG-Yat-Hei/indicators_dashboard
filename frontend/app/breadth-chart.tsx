"use client";

import { Highcharts, StockChart } from "@highcharts/react/Stock";
import type { ChartOptions } from "@highcharts/react/Stock";
import { LineSeries } from "@highcharts/react/series/Line";
import { Accessibility } from "@highcharts/react/modules/Accessibility";
import type { Chart } from "highcharts";
import { useState } from "react";
import { seriesColors } from "./series-colors";
import { paintZoneLabels } from "./chart-labels";
import { zonePlotBands, zonePlotLines } from "./zones";
import VisibleRange from "./visible-range";

type BreadthChartProps = {
  data: [number, number | null, number | null, number | null][];
  prices: [number, number][];
};

const breadthSeries = [
  { id: "breadth20", label: "20 日 WMA", color: seriesColors.breadth20, dash: "solid" },
  { id: "breadth50", label: "50 日 WMA", color: seriesColors.breadth50, dash: "dashed" },
  { id: "breadth200", label: "200 日 WMA", color: seriesColors.breadth200, dash: "dotted" },
  { id: "hsiPrice", label: "恒生指数", color: seriesColors.breadthPrice, dash: "solid" },
] as const;

function separateEndLabels(chart: Chart) {
  const labels = Array.from(chart.container.querySelectorAll<SVGGElement>(".highcharts-data-label"))
    .map((element) => {
      const matrix = element.transform.baseVal.consolidate()?.matrix;
      return matrix ? { element, x: matrix.e, y: matrix.f, height: element.getBBox().height } : null;
    })
    .filter((label) => label !== null)
    .sort((a, b) => a.y - b.y);

  // Keep endpoint labels readable when the series converge.
  for (let i = 0; i < labels.length; i++) {
    labels[i].y = Math.max(0, labels[i].y, i > 0 ? labels[i - 1].y + labels[i - 1].height + 2 : 0);
  }
  for (let i = labels.length - 1; i >= 0; i--) {
    labels[i].y = Math.min(labels[i].y, chart.plotHeight - labels[i].height, i < labels.length - 1 ? labels[i + 1].y - labels[i].height - 2 : Infinity);
    labels[i].element.setAttribute("transform", `translate(${labels[i].x},${labels[i].y})`);
  }
}

const options: ChartOptions = {
  chart: {
    animation: false,
    alignTicks: false,
    backgroundColor: "transparent",
    zooming: { type: "x" },
    events: { render() { separateEndLabels(this); paintZoneLabels(this); } },
    style: { fontFamily: 'Arial, "PingFang SC", "Microsoft YaHei", sans-serif', fontSize: "18px" },
  },
  title: { text: undefined },
  time: { timezone: "UTC" },
  lang: {
    locale: "zh-CN",
    resetZoom: "重置缩放",
    accessibility: {
      chartContainerLabel: "恒指市场宽度走势",
      graphicContainerLabel: "市场宽度交互走势图",
      defaultChartTitle: "恒指市场宽度走势",
      screenReaderSection: { endOfChartMarker: "交互图表结束。" },
    },
  },
  rangeSelector: { enabled: false },
  navigator: { enabled: false },
  scrollbar: { enabled: false },
  xAxis: {
    type: "datetime",
    crosshair: true,
    ordinal: false,
    tickPixelInterval: 120,
    dateTimeLabelFormats: { day: "%m.%d", month: "%Y.%m", year: "%Y" },
    labels: { rotation: 0, style: { color: "#000000" } },
  },
  yAxis: [
    {
      min: 0,
      max: 100,
      tickPositions: [0, 30, 40, 50, 85, 100],
      showLastLabel: true,
      title: { text: "比例（%）" },
      labels: { format: "{value}%", style: { color: "#000000" } },
      gridLineColor: "#e2e4e8",
      opposite: false,
      plotBands: zonePlotBands("breadth"),
      plotLines: zonePlotLines("breadth"),
    },
    {
      title: { text: "恒指（点）", style: { color: seriesColors.breadthPrice } },
      labels: { format: "{value:,.0f}", style: { color: seriesColors.breadthPrice } },
      opposite: true,
      gridLineWidth: 0,
      showLastLabel: true,
    },
  ],
  legend: { enabled: false },
  tooltip: {
    shared: true,
    split: false,
    animation: false,
    formatter() {
      const points = this.points ?? [this];
      return `<b>${Highcharts.dateFormat("%Y-%m-%d", this.x)}</b><br/>${points.flatMap((point) => {
        if (typeof point.y !== "number") return [];
        const price = point.series.options.id === "hsiPrice";
        const value = price ? `${Highcharts.numberFormat(point.y, 2)} 点` : `${Highcharts.numberFormat(point.y, 2)}%`;
        return [`<span style="color:${point.series.color}">●</span> ${point.series.name}: <b>${value}</b>`];
      }).join("<br/>")}`;
    },
  },
  plotOptions: {
    series: {
      animation: false, dataGrouping: { enabled: false }, marker: { enabled: false }, connectNulls: false,
      dataLabels: {
        enabled: true,
        align: "right",
        x: -5,
        allowOverlap: true,
        style: { fontSize: "13px", textOutline: "2px white" },
        formatter() {
          const points = this.series.points;
          if (!points) return undefined;
          const { min, max } = this.series.xAxis.getExtremes();
          const last = points.filter((point) => point.x >= min && point.x <= max && typeof point.y === "number").at(-1);
          if (this !== last || typeof this.y !== "number") return undefined;
          return this.series.options.id === "hsiPrice"
            ? `恒指 ${Highcharts.numberFormat(this.y, 2)}`
            : `${this.series.name.split(" ")[0]}日 ${Highcharts.numberFormat(this.y, 2)}%`;
        },
      },
    },
  },
};

export default function BreadthChart({ data, prices }: BreadthChartProps) {
  const [chart, setChart] = useState<Chart | null>(null);
  const [visible, setVisible] = useState({ breadth20: true, breadth50: true, breadth200: true, hsiPrice: true });

  return (
    <>
    {chart && <VisibleRange chart={chart} />}
    <div className="breadth-chart-controls">
      <span>显示：</span>
      <div className="breadth-legend" role="group" aria-label="选择要显示的宽度线与恒指价格">
        {breadthSeries.map(({ id, label, color, dash }) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={visible[id]}
              disabled={!chart}
              onChange={(event) => {
                if (!chart) throw new Error("Chart is not ready");
                const series = chart.series.find((item) => item.options.id === id);
                if (!series) throw new Error(`Missing ${label} chart series`);
                const checked = event.target.checked;
                series.setVisible(checked);
                chart.tooltip.hide(0);
                setVisible((current) => ({ ...current, [id]: checked }));
              }}
            />
            <i style={{ color, borderTopStyle: dash }} aria-hidden="true" />
            {label}
          </label>
        ))}
      </div>
    </div>
    <div className="chart-shell" aria-busy={!chart}>
      {!chart && <div className="chart-loading-message" role="status">正在加载市场宽度图表…</div>}
      <StockChart options={options} callback={setChart} containerProps={{ className: `breadth-chart${chart ? "" : " stock-chart-loading"}` }}>
        <Accessibility
          description="恒指成份股收盘价高于 20、50 及 200 日加权移动平均线的比例，按日期显示。橙色线为恒指收盘价，使用右侧独立刻度，便于与蓝色宽度线区分。只为警戒区间着色：30% 以下为超卖，85% 以上为超买。并非买卖信号。末端数字仅在宽度进入警戒区间时改色。"
          point={{ dateFormat: "%Y年%m月%d日", valueDecimals: 2, valueSuffix: "%" }}
          series={{ pointDescriptionEnabledThreshold: 500 }}
        />
        <LineSeries name="20 日 WMA" data={data.map(([date, value]) => [date, value])} color={seriesColors.breadth20} options={{ id: "breadth20", lineWidth: 2, dataLabels: { y: -12, style: { color: seriesColors.breadth20 } } }} />
        <LineSeries name="50 日 WMA" data={data.map(([date, , value]) => [date, value])} color={seriesColors.breadth50} options={{ id: "breadth50", lineWidth: 2, dashStyle: "ShortDash", dataLabels: { y: 0, style: { color: seriesColors.breadth50 } } }} />
        <LineSeries name="200 日 WMA" data={data.map(([date, , , value]) => [date, value])} color={seriesColors.breadth200} options={{ id: "breadth200", lineWidth: 2, dashStyle: "ShortDot", dataLabels: { y: 12, style: { color: seriesColors.breadth200 } } }} />
        <LineSeries name="恒生指数" data={prices} color={seriesColors.breadthPrice} options={{ id: "hsiPrice", yAxis: 1, lineWidth: 2.25, zIndex: 3, dataLabels: { y: -14, style: { color: seriesColors.breadthPrice } }, tooltip: { valueSuffix: " 点" }, accessibility: { point: { valueSuffix: " 点" } } }} />
      </StockChart>
    </div>
    </>
  );
}
