"use client";

import { Highcharts, StockChart } from "@highcharts/react/Stock";
import type { ChartOptions } from "@highcharts/react/Stock";
import { LineSeries } from "@highcharts/react/series/Line";
import { Accessibility } from "@highcharts/react/modules/Accessibility";
import type { Chart } from "highcharts";
import { useState } from "react";
import { seriesColors } from "./series-colors";
import VisibleRange from "./visible-range";
import { lineWidthForRange } from "./chart-range";
import { paintZoneLabels, visibleEndLabel } from "./chart-labels";
import { zonePlotBands, zonePlotLines } from "./zones";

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
      render() { paintZoneLabels(this); },
    },
    style: { fontFamily: 'Arial, "PingFang SC", "Microsoft YaHei", sans-serif', fontSize: "18px" },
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
  rangeSelector: { enabled: false },
  xAxis: {
    type: "datetime",
    ordinal: false,
    crosshair: true,
    labels: { style: { color: "#000000" } },
    events: { afterSetExtremes(event) { updateLineWidth(this.chart, event.min, event.max); } },
  },
  yAxis: {
    title: { text: "指数（点）" },
    labels: { format: "{value:,.0f}", style: { color: "#000000" } },
    opposite: false,
    gridLineColor: "#e2e4e8",
    softMin: 110,
    softMax: 155,
    plotBands: zonePlotBands("hsahp"),
    plotLines: zonePlotLines("hsahp"),
  },
  tooltip: {
    split: false,
    animation: false,
    formatter() {
      if (typeof this.y !== "number") return false;
      return `<b>${Highcharts.dateFormat("%Y-%m-%d", this.x)}</b><br/>AH 股溢价指数: <b>${Highcharts.numberFormat(this.y, 2)} 点</b>`;
    },
  },
  navigator: { enabled: false },
  scrollbar: { enabled: false },
  plotOptions: { series: { animation: false, dataGrouping: { enabled: false }, connectNulls: false,
    dataLabels: { enabled: true, align: "right", x: -5, formatter: visibleEndLabel, style: { fontSize: "13px", textOutline: "2px white" } } } },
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
            description="恒生沪深港通中国 AH 股溢价指数。100 点代表平价。只为警戒区间着色：115 以下或 150 以上为谨慎。中性区间不填色。溢价不作红绿方向着色，并非买卖信号。"
            point={{ dateFormat: "%Y年%m月%d日", valueDecimals: 2, valueSuffix: " 点" }}
            series={{ pointDescriptionEnabledThreshold: 500 }}
          />
          <LineSeries name="AH 股溢价指数" data={data} color={seriesColors.hsahp} options={{ id: "hsahp", lineWidth: 2, showInNavigator: true }} />
        </StockChart>
      </div>
    </>
  );
}
