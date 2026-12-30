"use client";

import { Highcharts, StockChart } from "@highcharts/react/Stock";
import type { ChartOptions } from "@highcharts/react/Stock";
import { LineSeries } from "@highcharts/react/series/Line";
import { Accessibility } from "@highcharts/react/modules/Accessibility";
import type { Chart } from "highcharts";
import { useState } from "react";
import { seriesColors } from "./series-colors";
import VisibleRange from "./visible-range";
import { paintZoneLabels, visibleEndLabel } from "./chart-labels";
import { zonePlotBands, zonePlotLines } from "./zones";

const options: ChartOptions = {
  chart: {
    animation: false,
    alignTicks: false,
    backgroundColor: "transparent",
    events: { render() { paintZoneLabels(this); } },
    style: { fontFamily: 'Arial, "PingFang SC", "Microsoft YaHei", sans-serif', fontSize: "18px" },
  },
  title: { text: undefined },
  time: { timezone: "UTC" },
  lang: {
    locale: "zh-CN",
    accessibility: {
      chartContainerLabel: "恒生指数与恒指波幅指数走势",
      graphicContainerLabel: "恒生指数与恒指波幅指数交互走势图",
      defaultChartTitle: "恒生指数与恒指波幅指数走势",
      rangeSelector: { dropdownLabel: "选择时间范围" },
      navigator: { groupLabel: "时间范围导航", handleLabel: "调整时间范围" },
      screenReaderSection: { endOfChartMarker: "交互图表结束。" },
    },
  },
  rangeSelector: { enabled: false },
  xAxis: {
    type: "datetime",
    ordinal: false,
    crosshair: true,
    labels: { style: { color: "#000000" } },
  },
  yAxis: [
    {
      title: { text: "波幅指数（点）", style: { color: seriesColors.volatility } },
      labels: { format: "{value:,.0f}", style: { color: seriesColors.volatility } },
      opposite: false,
      gridLineColor: "#e2e4e8",
      offset: 0,
      softMin: 10,
      softMax: 45,
      plotBands: zonePlotBands("vhsi"),
      plotLines: zonePlotLines("vhsi"),
    },
    {
      title: { text: "恒指（点）", style: { color: seriesColors.breadthPrice } },
      labels: { format: "{value:,.0f}", style: { color: seriesColors.breadthPrice } },
      opposite: true,
      gridLineWidth: 0,
      offset: 0,
    },
  ],
  tooltip: {
    shared: true,
    split: false,
    animation: false,
    formatter() {
      const points = this.points ?? [this];
      const rows = points.flatMap((point) => typeof point.y === "number"
        ? [`<span style="color:${point.series.color}">●</span> ${point.series.name}: <b>${Highcharts.numberFormat(point.y, 2)} 点</b>`]
        : []);
      return `<b>${Highcharts.dateFormat("%Y-%m-%d", this.x)}</b><br/>${rows.join("<br/>")}`;
    },
  },
  navigator: { enabled: false },
  scrollbar: { enabled: false },
  plotOptions: { series: { animation: false, dataGrouping: { enabled: false }, connectNulls: false,
    dataLabels: { enabled: true, align: "right", x: -5, formatter: visibleEndLabel, style: { fontSize: "13px", textOutline: "2px white" } } } },
};

export default function VolatilityChart({ data }: { data: [number, number | null, number | null][] }) {
  const [chart, setChart] = useState<Chart | null>(null);

  return (
    <>
      <div className="volatility-legend" aria-label="图例">
        <span><i style={{ borderTopColor: seriesColors.volatility }} />恒指波幅指数</span>
        <span><i style={{ borderTopColor: seriesColors.breadthPrice }} />恒生指数</span>
      </div>
      {chart && <VisibleRange chart={chart} />}
      <div className="chart-shell" aria-busy={!chart}>
        {!chart && <div className="chart-loading-message" role="status">正在加载恒指波幅图表…</div>}
        <StockChart options={options} callback={setChart} containerProps={{ className: `volatility-chart${chart ? "" : " stock-chart-loading"}` }}>
          <Accessibility
            description="恒生指数日收盘价与恒指波幅指数日收盘值画在同一图上。橙色恒指线使用右侧点数刻度，蓝色波幅线使用左侧点数刻度。40 点以上为压力（绿），17 点以下为平静（红）。17 至 40 不填色。末端数字仅在波幅进入警戒区间时改色，并非买卖信号。缺失数据以间断显示。"
            point={{ dateFormat: "%Y年%m月%d日", valueDecimals: 2, valueSuffix: " 点" }}
            series={{ pointDescriptionEnabledThreshold: 500 }}
          />
          <LineSeries name="恒指波幅指数" data={data.map(([date, , value]) => [date, value])} color={seriesColors.volatility} options={{ id: "volatility", lineWidth: 2, showInNavigator: false, zIndex: 2, dataLabels: { y: 14, style: { color: seriesColors.volatility } } }} />
          <LineSeries name="恒生指数" data={data.map(([date, value]) => [date, value])} color={seriesColors.breadthPrice} options={{ id: "volatility-hsi", yAxis: 1, lineWidth: 2.25, showInNavigator: true, zIndex: 3, dataLabels: { y: -14, style: { color: seriesColors.breadthPrice } } }} />
        </StockChart>
      </div>
    </>
  );
}
