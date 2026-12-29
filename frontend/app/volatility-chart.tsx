"use client";

import { Highcharts, StockChart } from "@highcharts/react/Stock";
import type { ChartOptions } from "@highcharts/react/Stock";
import { LineSeries } from "@highcharts/react/series/Line";
import { Accessibility } from "@highcharts/react/modules/Accessibility";
import type { Chart } from "highcharts";
import { useState } from "react";
import { seriesColors, thresholdBandColors, thresholdColors } from "./series-colors";
import VisibleRange from "./visible-range";

const options: ChartOptions = {
  chart: {
    animation: false,
    alignTicks: false,
    backgroundColor: "transparent",
    style: { fontFamily: 'Arial, "PingFang SC", "Microsoft YaHei", sans-serif' },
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
  rangeSelector: {
    selected: 1,
    inputEnabled: false,
    buttons: [
      { type: "month", count: 1, text: "1个月", title: "查看近一个月" },
      { type: "year", count: 1, text: "1年", title: "查看近一年" },
      { type: "year", count: 5, text: "5年", title: "查看近五年" },
      { type: "all", text: "全部", title: "查看全部区间" },
    ],
    buttonTheme: {
      fill: "#f1f2f5", stroke: "#d0d5df", "stroke-width": 1, r: 2,
      style: { color: "#000000", fontSize: "12px" },
      states: { select: { fill: "#012551", stroke: "#ffbd1a", "stroke-width": 2, style: { color: "#ffffff", fontWeight: "bold" } } },
    },
    labelStyle: { color: "#000000" },
  },
  xAxis: {
    type: "datetime",
    ordinal: false,
    crosshair: true,
    labels: { style: { color: "#000000" } },
  },
  yAxis: [
    { title: { text: "恒指（点）" }, labels: { format: "{value:,.0f}", style: { color: "#000000" } }, opposite: false, gridLineColor: "#e2e4e8", top: "0%", height: "46%", offset: 0 },
    {
      title: { text: "波幅指数（点）" }, labels: { format: "{value:,.0f}", style: { color: "#000000" } },
      opposite: false, gridLineColor: "#e2e4e8", top: "54%", height: "46%", offset: 0, type: "linear",
      plotBands: [
        { from: 0, to: 18, color: thresholdBandColors.red },
        { from: 25, to: Number.MAX_SAFE_INTEGER, color: thresholdBandColors.green },
      ],
      plotLines: [
        { value: 18, color: thresholdColors.red, width: 1.5, zIndex: 2, label: { text: "18", align: "right", x: -4 } },
        { value: 25, color: thresholdColors.green, width: 1.5, zIndex: 2, label: { text: "25", align: "right", x: -4 } },
      ],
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
      return `<b>${Highcharts.dateFormat("%Y.%m.%d", this.x)}</b><br/>${rows.join("<br/>")}`;
    },
  },
  navigator: { height: 28, series: { color: seriesColors.price, lineColor: seriesColors.price, dataGrouping: { enabled: false } } },
  plotOptions: { series: { animation: false, dataGrouping: { enabled: false }, connectNulls: false } },
};

export default function VolatilityChart({ data }: { data: [number, number | null, number | null][] }) {
  const [chart, setChart] = useState<Chart | null>(null);

  return (
    <>
      <div className="volatility-legend" aria-label="图例">上：恒生指数日收盘价　／　下：恒指波幅指数日收盘值</div>
      {chart && <VisibleRange chart={chart} />}
      <div className="chart-shell" aria-busy={!chart}>
        {!chart && <div className="chart-loading-message" role="status">正在加载恒指波幅图表…</div>}
        <StockChart options={options} callback={setChart} containerProps={{ className: `volatility-chart${chart ? "" : " stock-chart-loading"}` }}>
          <Accessibility
            description="上方为恒生指数日收盘价，下方为恒指波幅指数日收盘值，两图共用日期轴、时间范围及导航器。波幅指数 18 点及以下为红色色带，25 点及以上为绿色色带；两者是参考水平，并非买卖信号。缺失数据以间断显示。"
            point={{ dateFormat: "%Y年%m月%d日", valueDecimals: 2, valueSuffix: " 点" }}
            series={{ pointDescriptionEnabledThreshold: 500 }}
          />
          <LineSeries name="恒生指数" data={data.map(([date, value]) => [date, value])} color={seriesColors.price} options={{ id: "volatility-hsi", lineWidth: 1.5, showInNavigator: true }} />
          <LineSeries name="恒指波幅指数" data={data.map(([date, , value]) => [date, value])} color={seriesColors.volatility} options={{ id: "volatility", yAxis: 1, lineWidth: 1.5, showInNavigator: false }} />
        </StockChart>
      </div>
    </>
  );
}
