"use client";

import { Highcharts, StockChart } from "@highcharts/react/Stock";
import { LineSeries } from "@highcharts/react/series/Line";
import { ColumnSeries } from "@highcharts/react/series/Column";
import { Accessibility } from "@highcharts/react/modules/Accessibility";
import type { ChartOptions } from "@highcharts/react/Stock";
import type { Chart, SVGElement } from "highcharts";
import { useEffect, useMemo, useRef, useState } from "react";
import { seriesColors } from "./series-colors";
import VisibleRange from "./visible-range";
import { lineWidthForRange } from "./chart-range";
import { paintZoneLabels, visibleEndLabel } from "./chart-labels";
import { implicationZoneTag, type ImplicationView, type ImplicationZone } from "./indicator-implications";
import ImplicationPanel from "./implication-panel";
import { technicalPaneLayout } from "./pane-layout";
import { alertInk, zonePlotBands, zonePlotLines } from "./zones";

export type IndicatorPoint = {
  x: number;
  rsi7: number | null;
  rsi14: number | null;
  rsi30: number | null;
  bias60: number | null;
  bias120: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHist: number | null;
};

type LatestIndicators = Record<"rsi7" | "rsi14" | "rsi30" | "bias60" | "bias120" | "macd" | "macdSignal" | "macdHist", number>;

type PriceChartProps = {
  data: [number, number][];
  indicatorData: IndicatorPoint[];
  indicatorStart: number;
  latest: LatestIndicators;
  implicationZones?: ImplicationZone[];
  implication?: ImplicationView | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

Highcharts.setOptions({
  lang: { rangeSelectorZoom: "时间范围" },
});

const seriesStyles = [
  { id: "price", color: seriesColors.price, suffix: " 点" },
  { id: "rsi7", color: seriesColors.rsi7, suffix: "" },
  { id: "rsi14", color: seriesColors.rsi14, suffix: "" },
  { id: "rsi30", color: seriesColors.rsi30, suffix: "" },
  { id: "macd", color: seriesColors.macd, suffix: "" },
  { id: "macdSignal", color: seriesColors.macdSignal, suffix: "" },
  { id: "macdHist", color: seriesColors.macdUp, suffix: "" },
  { id: "bias60", color: seriesColors.bias60, suffix: "%" },
  { id: "bias120", color: seriesColors.bias120, suffix: "%" },
] as const;

const pricePane = { top: 0, height: 36 } as const;
// Indexed with the indicator y-axes: RSI, BIAS, MACD. MACD sits between RSI and BIAS.
const indicatorPanes = [
  { top: 38, height: 18 },
  { top: 82, height: 18 },
  { top: 58, height: 22 },
] as const;
const missingBands = new WeakMap<Chart, { rect: SVGElement; label: SVGElement }[]>();

function updateIndicatorCoverage(chart: Chart, indicatorStart: number) {
  let bands = missingBands.get(chart);
  if (!bands) {
    const group = chart.renderer.g("missing-indicators").attr({ zIndex: 2, "aria-hidden": "true" }).css({ pointerEvents: "none" }).add();
    bands = indicatorPanes.map(() => ({
      rect: chart.renderer.rect().attr({ fill: "#f1f2f5" }).add(group),
      label: chart.renderer.text("指标数据未覆盖", 0, 0).css({ color: "#000000", fontSize: "14px" }).add(group),
    }));
    missingBands.set(chart, bands);
  }

  const left = chart.plotLeft;
  const right = left + chart.plotWidth;
  const end = Math.max(left, Math.min(right, chart.xAxis[0].toPixels(indicatorStart)));
  const axes = [chart.yAxis[1], chart.yAxis[2], chart.yAxis[3]];
  bands.forEach((band, index) => {
    const axis = paneBox(axes[index]);
    const width = end - left;
    if (!axis) return;
    band.rect.attr({ x: left, y: axis.top, width, height: axis.height, visibility: width > 0 ? "visible" : "hidden" });
    band.label.attr({ x: left + 6, y: axis.top + 16, visibility: width >= 100 ? "visible" : "hidden" });
  });
}

function paneBox(axis: unknown) {
  if (!axis || typeof axis !== "object") return null;
  const box = axis as { top?: unknown; height?: unknown };
  if (typeof box.top !== "number" || typeof box.height !== "number") return null;
  return { top: box.top, height: box.height };
}

function updateLineWidths(chart: Chart, min: number, max: number) {
  const years = (max - min) / (365.25 * 24 * 60 * 60 * 1000);
  const widths = years <= 2 ? [2, 1.5, 1.75, 2] : years <= 10 ? [1.5, 1.25, 1.5, 1.75] : [1, 0.75, 1, 1.25];
  let changed = false;

  for (const series of chart.series) {
    const id = series.options.id;
    const width = id === "price" || id === "bias60" || id === "bias120" || id === "macd" || id === "macdSignal"
      ? lineWidthForRange(min, max)
      : id === "rsi7"
        ? widths[1]
        : id === "rsi14"
          ? widths[2]
          : id === "rsi30"
            ? widths[3]
            : undefined;

    if (width !== undefined && series.options.type === "line" && series.options.lineWidth !== width) {
      series.update({ type: "line", lineWidth: width }, false);
      changed = true;
    }
  }

  if (changed) chart.redraw(false);
}

const options: ChartOptions = {
  chart: {
    animation: false,
    alignTicks: false,
    backgroundColor: "transparent",
    events: {
      load() {
        const { min, max } = this.xAxis[0];
        if (min !== undefined && max !== undefined) updateLineWidths(this, min, max);
      },
    },
    style: {
      fontFamily: 'Arial, "PingFang SC", "Microsoft YaHei", sans-serif',
      fontSize: "18px",
    },
  },
  title: { text: undefined },
  time: { timezone: "UTC" },
  lang: {
    locale: "zh-CN",
    accessibility: {
      chartContainerLabel: "恒生指数日收盘价、RSI、BIAS 与 MACD 走势",
      graphicContainerLabel: "交互走势图",
      defaultChartTitle: "恒生指数日收盘价、RSI、BIAS 与 MACD 走势",
      rangeSelector: { dropdownLabel: "选择时间范围" },
      navigator: {
        groupLabel: "时间范围导航",
        handleLabel: "调整时间范围",
      },
      screenReaderSection: { endOfChartMarker: "交互图表结束。" },
    },
  },
  rangeSelector: { enabled: false },
  xAxis: {
    type: "datetime",
    ordinal: false,
    crosshair: true,
    labels: { style: { color: "#000000" } },
    events: {
      afterSetExtremes(event) {
        updateLineWidths(this.chart, event.min, event.max);
      },
    },
  },
  yAxis: [
    {
      title: { text: "点" },
      labels: { format: "{value:,.0f}", style: { color: "#000000" } },
      gridLineColor: "#e2e4e8",
      opposite: false,
      offset: 0,
      top: `${pricePane.top}%`,
      height: `${pricePane.height}%`,
    },
    {
      title: { text: "RSI" },
      labels: { style: { color: "#000000" } },
      gridLineColor: "#e2e4e8",
      opposite: false,
      offset: 0,
      top: `${indicatorPanes[0].top}%`,
      height: `${indicatorPanes[0].height}%`,
      min: 0,
      max: 100,
      tickPositions: [0, 30, 40, 50, 70, 100],
      plotBands: zonePlotBands("rsi"),
      plotLines: zonePlotLines("rsi"),
    },
    {
      title: { text: "BIAS (%)" },
      labels: { format: "{value}%", style: { color: "#000000" } },
      gridLineColor: "#e2e4e8",
      opposite: false,
      offset: 0,
      top: `${indicatorPanes[1].top}%`,
      height: `${indicatorPanes[1].height}%`,
      softMin: 0,
      softMax: 0,
      startOnTick: false,
      endOnTick: false,
      tickPixelInterval: 40,
      plotBands: zonePlotBands("bias"),
      plotLines: zonePlotLines("bias"),
    },
    {
      title: { text: "MACD" },
      labels: { style: { color: "#000000" } },
      gridLineColor: "#e2e4e8",
      opposite: false,
      offset: 0,
      top: `${indicatorPanes[2].top}%`,
      height: `${indicatorPanes[2].height}%`,
      softMin: 0,
      softMax: 0,
      startOnTick: false,
      endOnTick: false,
      tickPixelInterval: 36,
      plotLines: [{ value: 0, color: "#334155", width: 1, dashStyle: "ShortDash", zIndex: 2 }],
    },
  ],
  tooltip: {
    shared: true,
    split: false,
    animation: false,
    formatter() {
      const points = this.points ?? [this];
      return formatSharedTooltip(points, Number(this.x), []);
    },
    positioner(labelWidth, labelHeight) {
      const chart = this.chart;
      const bounds = chart.container.getBoundingClientRect();
      const visibleTop = Math.max(0, 8 - bounds.top);
      const visibleBottom = Math.min(chart.chartHeight, window.innerHeight - bounds.top - 8);
      return {
        x: Math.max(chart.plotLeft, chart.plotLeft + chart.plotWidth - labelWidth - 8),
        y: Math.max(0, Math.min(Math.max(chart.plotTop + 8, visibleTop), visibleBottom - labelHeight)),
      };
    },
  },
  navigator: { enabled: false },
  scrollbar: { enabled: false },
  plotOptions: {
    series: {
      animation: false,
      dataGrouping: { enabled: false },
      dataLabels: { enabled: true, align: "right", x: -5, allowOverlap: false, formatter: visibleEndLabel,
        style: { fontSize: "13px", textOutline: "2px white" } },
    },
  },
};

const indicatorGroups = [
  {
    name: "RSI",
    legend: "显示 RSI 周期",
    scale: "rsi" as const,
    items: [
      { id: "rsi7" as const, label: "RSI（7）", swatch: "rsi7-swatch", color: seriesColors.rsi7 },
      { id: "rsi14" as const, label: "RSI（14）", swatch: "rsi14-swatch", color: seriesColors.rsi14 },
      { id: "rsi30" as const, label: "RSI（30）", swatch: "rsi30-swatch", color: seriesColors.rsi30 },
    ],
  },
  {
    name: "MACD",
    legend: "MACD（12, 26, 9）",
    scale: null,
    items: [
      { id: "macd" as const, label: "MACD", swatch: "macd-swatch", color: seriesColors.macd },
      { id: "macdSignal" as const, label: "信号线", swatch: "macdSignal-swatch", color: seriesColors.macdSignal },
      { id: "macdHist" as const, label: "柱状", swatch: "macdHist-swatch", color: seriesColors.macdUp },
    ],
  },
  {
    name: "BIAS",
    legend: "显示 BIAS 周期",
    scale: "bias" as const,
    items: [
      { id: "bias60" as const, label: "BIAS（60）", swatch: "bias60-swatch", color: seriesColors.bias60 },
      { id: "bias120" as const, label: "BIAS（120）", swatch: "bias120-swatch", color: seriesColors.bias120 },
    ],
  },
];

function readingInk(scale: "rsi" | "bias" | null, id: string, value: number, fallback: string) {
  if (id === "macdHist") {
    if (value > 0) return seriesColors.macdUp;
    if (value < 0) return seriesColors.macdDown;
    return "#334155";
  }
  return scale ? alertInk(scale, value, fallback) : fallback;
}

function seriesPoints(rows: IndicatorPoint[], key: keyof Omit<IndicatorPoint, "x">): [number, number | null][] {
  return rows.map((row) => [row.x, row[key]]);
}

function IndicatorControls({ chart, latest }: { chart: Chart | null; latest: PriceChartProps["latest"] }) {
  const [visible, setVisible] = useState({
    rsi7: true, rsi14: true, rsi30: true, bias60: true, bias120: true, macd: true, macdSignal: true, macdHist: true,
  });

  return (
    <div className="indicator-controls">
      <span className="legend-heading">图例 / 显示指标</span>
      <span className="price-legend"><i className="price-swatch" aria-hidden="true" />日收盘价</span>
      {indicatorGroups.map((group) => (
          <fieldset key={group.name}>
            <legend>{group.legend}</legend>
            {group.items.map(({ id, label, swatch, color }) => (
              <label key={id}>
                <input
                  type="checkbox"
                  aria-label={group.name === "MACD" ? `MACD ${label}` : label}
                  checked={visible[id]}
                  disabled={!chart}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    if (!chart) throw new Error("Chart is not ready");
                    const series = chart.series.find((item) => item.options.id === id);
                    if (!series) throw new Error(`Missing ${label} chart series`);
                    series.setVisible(checked);
                    chart.tooltip.hide(0);
                    setVisible((current) => ({ ...current, [id]: checked }));
                  }}
                />
                <i className={swatch} style={{ color }} aria-hidden="true" />
                {label}
                <strong style={{ color: readingInk(group.scale, id, latest[id], color) }}>{Highcharts.numberFormat(latest[id], 2)}{group.name === "BIAS" ? "%" : ""}</strong>
              </label>
            ))}
          </fieldset>
      ))}
    </div>
  );
}

function formatSharedTooltip(points: { series: { name: string; options: { id?: string } }; y?: number | null; color?: unknown }[], x: number, zones: ImplicationZone[]) {
  const rows = seriesStyles.flatMap(({ id, color, suffix }) => {
    const point = points.find((item) => item.series.options.id === id);
    if (!point || typeof point.y !== "number") return [];
    const ink = id === "macdHist" && point.color ? String(point.color) : color;
    const zone = implicationZoneTag(zones, id, point.y);
    return [`<span style="color:${ink}">●</span> ${point.series.name}: <b>${Highcharts.numberFormat(point.y, 2)}${suffix}</b>${zone ? ` · ${zone}` : ""}`];
  });
  return `<b>${Highcharts.dateFormat("%Y-%m-%d", x)}</b><br/>${rows.join("<br/>")}`;
}

function placeRsiSlot(chart: Chart, slot: HTMLElement | null) {
  const axis = paneBox(chart.yAxis[1]);
  if (!slot || !axis) return;
  const host = (chart as Chart & { renderTo?: unknown }).renderTo;
  const offset = host instanceof HTMLElement ? host.offsetTop : 0;
  slot.style.top = `${offset + axis.top + axis.height + 4}px`;
}

export default function PriceChart({ data, indicatorData, indicatorStart, latest, implicationZones = [], implication = null }: PriceChartProps) {
  const [chart, setChart] = useState<Chart | null>(null);
  const [basis, setBasis] = useState(860);
  const [slotHeight, setSlotHeight] = useState(150);
  const basisRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const rsiFamily = implication?.families.some((family) => family.id === "rsi") ? implication : null;
  const layout = useMemo(
    () => (rsiFamily ? technicalPaneLayout(basis, slotHeight) : null),
    [basis, rsiFamily, slotHeight],
  );
  useEffect(() => {
    const element = basisRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const next = Math.round(element.getBoundingClientRect().height);
      if (next > 0) setBasis((current) => (current === next ? current : next));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const element = slotRef.current;
    if (!element) return;
    let timer = 0;
    const observer = new ResizeObserver(() => {
      const next = Math.ceil(element.getBoundingClientRect().height);
      window.clearTimeout(timer);
      // The disclosure height is animating. Wait until it settles, then move the panes once.
      timer = window.setTimeout(() => {
        setSlotHeight((current) => (Math.abs(current - next) <= 1 ? current : next));
      }, 40);
    });
    observer.observe(element);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [rsiFamily]);
  const chartOptions = useMemo<ChartOptions>(() => {
    const yAxes = Array.isArray(options.yAxis) ? options.yAxis : [];
    const panes = layout ? [layout.price, layout.rsi, layout.bias, layout.macd] : null;
    return {
      ...options,
      chart: {
        ...options.chart,
        ...(layout ? { height: layout.chartHeight, marginTop: layout.marginTop, marginBottom: layout.marginBottom } : {}),
        events: {
          ...options.chart?.events,
          render() {
            updateIndicatorCoverage(this, indicatorStart);
            paintZoneLabels(this);
            placeRsiSlot(this, slotRef.current);
          },
        },
      },
      yAxis: panes ? yAxes.map((axis, index) => ({ ...axis, ...panes[index] })) : options.yAxis,
      tooltip: {
        ...options.tooltip,
        formatter() {
          const points = this.points ?? [this];
          return formatSharedTooltip(points, Number(this.x), implicationZones);
        },
      },
    };
  }, [indicatorStart, implicationZones, layout]);

  return (
    <>
      <IndicatorControls chart={chart} latest={latest} />
      {chart && <VisibleRange chart={chart} />}
      <div className="chart-shell" aria-busy={!chart}>
        <div ref={basisRef} className="stock-chart technical-basis" aria-hidden="true" />
        {!chart && <div className="chart-loading-message" role="status">正在加载图表…</div>}
        <StockChart options={chartOptions} callback={setChart} containerProps={{ className: `stock-chart${chart ? "" : " stock-chart-loading"}`, style: layout ? { height: layout.chartHeight } : undefined }}>
          <Accessibility
            description="恒生指数日收盘价、RSI（7、14、30）、BIAS（60、120）及 MACD（12、26、9）。RSI 与 BIAS 只为警戒区间着色。MACD 为 12 日指数移动平均减去 26 日指数移动平均，信号线为其 9 日指数移动平均，柱状为两者之差。柱状红色为正、绿色为负，并附有数值，不是买卖信号。四个图共用时间轴。"
            screenReaderSection={{
              beforeChartFormat: "<p>恒生指数日收盘价、RSI（7、14、30）、BIAS（60、120）及 MACD（12、26、9），共用时间轴。RSI 与 BIAS 只为警戒区间着色：RSI 70 及以上为过热，30 以下为超卖；BIAS +10% 以上为拉伸，-10% 以下为深低于趋势。有利与中性不填色。MACD 不设警戒填色。柱状红色表示 MACD 高于信号线，绿色表示低于信号线，数值同时标出，并非买卖信号。</p>",
            }}
            point={{ dateFormat: "%Y年%m月%d日", valueDecimals: 2 }}
            series={{ pointDescriptionEnabledThreshold: 500 }}
          />
          <LineSeries
            name="日收盘价"
            data={data}
            color={seriesStyles[0].color}
            options={{ id: "price", lineWidth: 1, showInNavigator: true, tooltip: { valueSuffix: " 点" }, accessibility: { point: { valueSuffix: " 点" } } }}
          />
          <LineSeries
            name="RSI（7）"
            data={seriesPoints(indicatorData, "rsi7")}
            color={seriesStyles[1].color}
            options={{ id: "rsi7", yAxis: 1, showInNavigator: false, connectNulls: false, lineWidth: 0.75, dashStyle: "ShortDash" }}
          />
          <LineSeries
            name="RSI（14）"
            data={seriesPoints(indicatorData, "rsi14")}
            color={seriesStyles[2].color}
            options={{ id: "rsi14", yAxis: 1, showInNavigator: false, connectNulls: false, lineWidth: 1 }}
          />
          <LineSeries
            name="RSI（30）"
            data={seriesPoints(indicatorData, "rsi30")}
            color={seriesStyles[3].color}
            options={{ id: "rsi30", yAxis: 1, showInNavigator: false, connectNulls: false, lineWidth: 1.25, dashStyle: "ShortDot" }}
          />
          <LineSeries
            name="BIAS（60）"
            data={seriesPoints(indicatorData, "bias60")}
            color={seriesStyles[4].color}
            options={{ id: "bias60", yAxis: 2, showInNavigator: false, connectNulls: false, lineWidth: 1, tooltip: { valueSuffix: "%" }, accessibility: { point: { valueSuffix: "%" } } }}
          />
          <LineSeries
            name="BIAS（120）"
            data={seriesPoints(indicatorData, "bias120")}
            color={seriesStyles[5].color}
            options={{ id: "bias120", yAxis: 2, showInNavigator: false, connectNulls: false, lineWidth: 1, dashStyle: "ShortDash", tooltip: { valueSuffix: "%" }, accessibility: { point: { valueSuffix: "%" } } }}
          />
          <ColumnSeries
            name="柱状"
            data={seriesPoints(indicatorData, "macdHist")}
            color={seriesColors.macdUp}
            options={{
              id: "macdHist", yAxis: 3, showInNavigator: false, zIndex: 1,
              negativeColor: seriesColors.macdDown, threshold: 0,
              pointRange: DAY_MS, pointPadding: 0.15, groupPadding: 0, borderWidth: 0, maxPointWidth: 8,
              dataLabels: { enabled: false },
              accessibility: { description: "MACD 柱状，正值为红，负值为绿" },
            }}
          />
          <LineSeries
            name="MACD"
            data={seriesPoints(indicatorData, "macd")}
            color={seriesColors.macd}
            options={{ id: "macd", yAxis: 3, showInNavigator: false, connectNulls: false, lineWidth: 1.25, zIndex: 3 }}
          />
          <LineSeries
            name="信号线"
            data={seriesPoints(indicatorData, "macdSignal")}
            color={seriesColors.macdSignal}
            options={{ id: "macdSignal", yAxis: 3, showInNavigator: false, connectNulls: false, lineWidth: 1.25, dashStyle: "ShortDash", zIndex: 3 }}
          />
        </StockChart>
        {rsiFamily && (
          <div ref={slotRef} className="pane-slot">
            <ImplicationPanel view={rsiFamily} familyId="rsi" />
          </div>
        )}
      </div>
      {implication?.families.some((family) => family.id === "bias") && <ImplicationPanel view={implication} familyId="bias" />}
    </>
  );
}
