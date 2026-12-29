"use client";

import { Highcharts, StockChart } from "@highcharts/react/Stock";
import type { ChartOptions } from "@highcharts/react/Stock";
import { LineSeries } from "@highcharts/react/series/Line";
import { Accessibility } from "@highcharts/react/modules/Accessibility";
import type { Chart } from "highcharts";
import { useState } from "react";
import { seriesColors, thresholdBandColors, thresholdColors } from "./series-colors";
import VisibleRange from "./visible-range";
import { lineWidthForRange } from "./chart-range";

function updateLineWidth(chart: Chart, min: number, max: number) {
  const series = chart.series.find((item) => item.options.id === "hsahp");
  if (!series || series.options.type !== "line") return;
  const width = lineWidthForRange(min, max);
  if (series.options.lineWidth !== width) series.update({ type: "line", lineWidth: width });
}

const options: ChartOptions = {
  chart: {
    animation: false,
    backgroundColor: "transparent",
    events: {
      load() {
        const { min, max } = this.xAxis[0];
        if (min !== undefined && max !== undefined) updateLineWidth(this, min, max);
      },
    },
    style: { fontFamily: 'Arial, "PingFang SC", "Microsoft YaHei", sans-serif' },
  },
  title: { text: undefined },
  time: { timezone: "UTC" },
  lang: {
    locale: "zh-CN",
    accessibility: {
      chartContainerLabel: "AH 股溢价指数走势",
      graphicContainerLabel: "AH 股溢价指数交互走势图",
      defaultChartTitle: "AH 股溢价指数走势",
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
      { type: "year", count: 3, text: "3年", title: "查看近三年" },
      { type: "all", text: "全部", title: "查看全部区间" },
    ],
    buttonTheme: {
      fill: "#f1f2f5",
      stroke: "#d0d5df",
      "stroke-width": 1,
      r: 2,
      style: { color: "#000000", fontSize: "12px" },
      states: {
        select: { fill: "#012551", stroke: "#ffbd1a", "stroke-width": 2, style: { color: "#ffffff", fontWeight: "bold" } },
      },
    },
    labelStyle: { color: "#000000" },
  },
  xAxis: {
    type: "datetime",
    crosshair: true,
    labels: { style: { color: "#000000" } },
    events: { afterSetExtremes(event) { updateLineWidth(this.chart, event.min, event.max); } },
  },
  yAxis: {
    title: { text: "指数（点）" },
    labels: { format: "{value:,.0f}", style: { color: "#000000" } },
    opposite: false,
    gridLineColor: "#e2e4e8",
    softMin: 100,
    softMax: 100,
    plotBands: [
      { from: 0, to: 100, color: thresholdBandColors.red },
      { from: 100, to: 120, color: thresholdBandColors.redLight },
      { from: 150, to: 160, color: thresholdBandColors.greenLight },
      { from: 160, to: Number.MAX_VALUE, color: thresholdBandColors.green },
    ],
    plotLines: [
      { value: 100, color: thresholdColors.red, width: 1.5, zIndex: 2 },
      { value: 120, color: thresholdColors.redLight, width: 1.5, dashStyle: "Dash", zIndex: 2 },
      { value: 150, color: thresholdColors.greenLight, width: 1.5, dashStyle: "Dash", zIndex: 2 },
      { value: 160, color: thresholdColors.green, width: 1.5, zIndex: 2 },
    ],
  },
  tooltip: {
    split: false,
    animation: false,
    formatter() {
      if (typeof this.y !== "number") return false;
      return `<b>${Highcharts.dateFormat("%Y.%m.%d", this.x)}</b><br/>AH 股溢价指数: <b>${Highcharts.numberFormat(this.y, 2)} 点</b>`;
    },
  },
  navigator: {
    height: 28,
    series: { color: seriesColors.hsahp, lineColor: seriesColors.hsahp, dataGrouping: { enabled: false } },
  },
  plotOptions: { series: { animation: false, dataGrouping: { enabled: false }, connectNulls: false } },
};

export default function HsahpChart({ data }: { data: [number, number | null][] }) {
  const [chart, setChart] = useState<Chart | null>(null);

  return (
    <>
      {chart && <VisibleRange chart={chart} />}
      <div className="chart-shell" aria-busy={!chart}>
        {!chart && <div className="chart-loading-message" role="status">正在加载 AH 股溢价图表…</div>}
        <StockChart options={options} callback={setChart} containerProps={{ className: `hsahp-chart${chart ? "" : " stock-chart-loading"}` }}>
          <Accessibility
            description="恒生沪深港通中国 AH 股溢价指数，100 点代表平价。背景色带标示低于 100 点红色、100 至 120 点浅红色、150 至 160 点浅绿色及高于 160 点绿色；120 至 150 点为无色参考区间。这些区间并非买卖信号。可使用时间范围按钮或导航器查看不同区间。"
            point={{ dateFormat: "%Y年%m月%d日", valueDecimals: 2, valueSuffix: " 点" }}
            series={{ pointDescriptionEnabledThreshold: 500 }}
          />
          <LineSeries name="AH 股溢价指数" data={data} color={seriesColors.hsahp} options={{ id: "hsahp", lineWidth: 2, showInNavigator: true }} />
        </StockChart>
      </div>
    </>
  );
}
