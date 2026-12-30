"use client";

import { Highcharts } from "@highcharts/react/Stock";
import type { Chart } from "highcharts";
import { useEffect, useRef, useState } from "react";
import { formatVisibleRange, rangeStart, type RangePreset } from "./chart-range";

export default function VisibleRange({ chart }: { chart: Chart }) {
  const [range, setRange] = useState(() => formatVisibleRange(chart));
  const [active, setActive] = useState<RangePreset | null>("1y");
  const selected = useRef<RangePreset>("1y");

  useEffect(() => {
    const apply = () => {
      const { dataMin, dataMax } = chart.xAxis[0].getExtremes();
      if (Number.isFinite(dataMin) && Number.isFinite(dataMax)) {
        chart.xAxis[0].setExtremes(rangeStart(dataMax, dataMin, "1y"), dataMax, true, false);
      }
    };
    const removeListener = Highcharts.addEvent(chart.xAxis[0], "afterSetExtremes", () => {
      setRange(formatVisibleRange(chart));
      const { min, max, dataMin, dataMax } = chart.xAxis[0].getExtremes();
      const expected = rangeStart(dataMax, dataMin, selected.current);
      setActive(Math.abs(min - expected) < 86400000 && Math.abs(max - dataMax) < 86400000 ? selected.current : null);
    });
    apply();
    return () => { removeListener(); };
  }, [chart]);

  return <div className="breadth-range">
    <span>当前显示 <strong>{range}</strong></span>
    {([["1m", "1个月"], ["1y", "1年"], ["5y", "5年"], ["all", "全部"]] as const).map(([preset, label]) =>
      <button key={preset} type="button" aria-pressed={active === preset} onClick={() => {
        selected.current = preset;
        const { dataMin, dataMax } = chart.xAxis[0].getExtremes();
        chart.xAxis[0].setExtremes(rangeStart(dataMax, dataMin, preset), dataMax, true, false);
        setActive(preset);
      }}>{label}</button>)}
  </div>;
}
