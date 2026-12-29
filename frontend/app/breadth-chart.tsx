"use client";

import { Highcharts, StockChart } from "@highcharts/react/Stock";
import type { ChartOptions } from "@highcharts/react/Stock";
import { LineSeries } from "@highcharts/react/series/Line";
import { Accessibility } from "@highcharts/react/modules/Accessibility";
import type { Chart } from "highcharts";
import { useEffect, useState } from "react";
import { seriesColors, thresholdBandColors, thresholdColors } from "./series-colors";
import { formatVisibleRange, oneMonthBefore } from "./chart-range";

type BreadthChartProps = {
  data: [number, number | null, number | null, number | null][];
};

const breadthSeries = [
  { id: "breadth20", label: "20 日 WMA", color: seriesColors.breadth20, dash: "solid" },
  { id: "breadth50", label: "50 日 WMA", color: seriesColors.breadth50, dash: "dashed" },
  { id: "breadth200", label: "200 日 WMA", color: seriesColors.breadth200, dash: "dotted" },
] as const;

function separateEndLabels(chart: Chart) {
  const labels = Array.from(chart.container.querySelectorAll<SVGGElement>(".highcharts-data-label"))
    .map((element) => {
      const matrix = element.transform.baseVal.consolidate()?.matrix;
      return matrix ? { element, x: matrix.e, y: matrix.f, height: element.getBBox().height } : null;
    })
    .filter((label) => label !== null)
    .sort((a, b) => a.y - b.y);

  // Keep the three endpoint labels readable when the series converge.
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
    backgroundColor: "transparent",
    zooming: { type: "x" },
    events: { render() { separateEndLabels(this); } },
    style: { fontFamily: 'Arial, "PingFang SC", "Microsoft YaHei", sans-serif' },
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
  yAxis: {
    min: 0,
    max: 100,
    tickPositions: [0, 20, 30, 50, 70, 80, 100],
    showLastLabel: true,
    title: { text: "比例（%）" },
    labels: { format: "{value}%", style: { color: "#000000" } },
    gridLineColor: "#e2e4e8",
    opposite: false,
    plotBands: [
      { from: 0, to: 20, color: thresholdBandColors.red },
      { from: 20, to: 30, color: thresholdBandColors.redLight },
      { from: 70, to: 80, color: thresholdBandColors.greenLight },
      { from: 80, to: 100, color: thresholdBandColors.green },
    ],
    plotLines: [
      { value: 20, color: thresholdColors.red, width: 1.5, zIndex: 2 },
      { value: 30, color: thresholdColors.redLight, width: 1.5, dashStyle: "Dash", zIndex: 2 },
      { value: 50, color: "#012551", width: 1.5, zIndex: 2 },
      { value: 70, color: thresholdColors.greenLight, width: 1.5, dashStyle: "Dash", zIndex: 2 },
      { value: 80, color: thresholdColors.green, width: 1.5, zIndex: 2 },
    ],
  },
  legend: { enabled: false },
  tooltip: {
    shared: true,
    split: false,
    animation: false,
    formatter() {
      const points = this.points ?? [this];
      return `<b>${Highcharts.dateFormat("%Y.%m.%d", this.x)}</b><br/>${points.flatMap((point) =>
        typeof point.y === "number" ? [`<span style="color:${point.series.color}">●</span> ${point.series.name}: <b>${Highcharts.numberFormat(point.y, 2)}%</b>`] : [],
      ).join("<br/>")}`;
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
        style: { fontSize: "11px", textOutline: "2px white" },
        formatter() {
          const { min, max } = this.series.xAxis.getExtremes();
          const last = this.series.points.filter((point) => point.x >= min && point.x <= max && typeof point.y === "number").at(-1);
          return this === last && typeof this.y === "number" ? `${this.series.name.split(" ")[0]}日 ${Highcharts.numberFormat(this.y, 2)}%` : undefined;
        },
      },
    },
  },
};

function isFullRange(chart: Chart) {
  const { min, max, dataMin, dataMax } = chart.xAxis[0].getExtremes();
  return min <= dataMin && max >= dataMax;
}

function BreadthRange({ chart, latestDate }: { chart: Chart; latestDate: number }) {
  const [range, setRange] = useState(() => formatVisibleRange(chart));
  const [fullRange, setFullRange] = useState(() => isFullRange(chart));
  useEffect(() => {
    const removeListener = Highcharts.addEvent(chart.xAxis[0], "afterSetExtremes", () => {
      setRange(formatVisibleRange(chart));
      setFullRange(isFullRange(chart));
    });
    return () => { removeListener(); };
  }, [chart]);
  return (
    <div className="breadth-range">
      <span>当前显示 <strong>{range}</strong>（最新指标为数据截止日数值）</span>
      <button type="button" onClick={() => chart.xAxis[0].setExtremes(oneMonthBefore(latestDate), latestDate)}>显示最近1个月</button>
      <button type="button" aria-pressed={fullRange} onClick={() => chart.zoomOut()}>显示全部宽度数据</button>
    </div>
  );
}

export default function BreadthChart({ data }: BreadthChartProps) {
  const [chart, setChart] = useState<Chart | null>(null);
  const [visible, setVisible] = useState({ breadth20: true, breadth50: true, breadth200: true });

  return (
    <>
    {chart && <BreadthRange chart={chart} latestDate={data[data.length - 1][0]} />}
    <div className="breadth-chart-controls">
      <span>显示 WMA：</span>
      <div className="breadth-legend" role="group" aria-label="选择要显示的加权移动平均线">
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
          description="恒指成份股收盘价高于 20、50 及 200 日加权移动平均线的比例，按日期显示。背景色带标示 0–20% 红色、20–30% 浅红色、70–80% 浅绿色及 80–100% 绿色区间。"
          point={{ dateFormat: "%Y年%m月%d日", valueDecimals: 2, valueSuffix: "%" }}
          series={{ pointDescriptionEnabledThreshold: 500 }}
        />
        <LineSeries name="20 日 WMA" data={data.map(([date, value]) => [date, value])} color={seriesColors.breadth20} options={{ id: "breadth20", lineWidth: 2, dataLabels: { y: -12, style: { color: seriesColors.breadth20 } } }} />
        <LineSeries name="50 日 WMA" data={data.map(([date, , value]) => [date, value])} color={seriesColors.breadth50} options={{ id: "breadth50", lineWidth: 2, dashStyle: "ShortDash", dataLabels: { y: 0, style: { color: seriesColors.breadth50 } } }} />
        <LineSeries name="200 日 WMA" data={data.map(([date, , , value]) => [date, value])} color={seriesColors.breadth200} options={{ id: "breadth200", lineWidth: 2, dashStyle: "ShortDot", dataLabels: { y: 12, style: { color: seriesColors.breadth200 } } }} />
      </StockChart>
    </div>
    </>
  );
}
